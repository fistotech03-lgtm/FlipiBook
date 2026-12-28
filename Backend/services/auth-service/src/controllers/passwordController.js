const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const mongoose = require("mongoose");
const User = require("../../../../shared/models/User");
const RefreshToken = require("../../../../shared/models/RefreshToken");
const LoginLog = require("../models/loginLog");
const SignupOtp = require("../models/signupOtp");
const {
  SESSION_MAX_AGE_MS,
  ACCESS_TOKEN_TTL_SEC,
  REVOCATION_TTL_SEC,
  generateToken,
  generateRefreshToken,
  generateRefreshTokenWithMeta,
  verifyToken,
  verifyAccessToken,
  verifyRefreshToken,
  decodeToken,
} = require("../utils/jwtHelper");
const { sendOtpEmail, sendSignupOtpEmail } = require("../utils/emailService");
const { createUserWorkspace } = require("../utils/workspaceHelper");
const { parseUserAgent, resolveLocation } = require("../utils/deviceParser");
const { getRedis, isAvailable } = require("../../../../shared/redisClient");
const { revokedSessionKey, legacyRevokedSessionKey } = require("../../../../shared/redisKeys");
const { CSRF_COOKIE_NAME, generateCsrfToken } = require("../../../../shared/middlewares/csrfMiddleware");
const { getGatewayInternalSecret } = require("../../../../shared/utils/securityConfig");
const {
  publishSessionRevocation,
  persistLoginSessionWithRefresh,
  rotateRefreshSession,
} = require("../services/sessionRotationService");
const {
  getProfileAvatarColor,
  isSessionRevokedInRedis,
  markSessionRevokedInRedis,
  resolveUserMaxDevices,
  revokeSessionsEverywhere,
  enforceDeviceLimitForLogin,
  getCachedUserProfile,
  setCachedUserProfile,
  purgeCachedUserProfile,
  hashToken,
  storeRefreshTokenInDB,
  hashOtp,
  issuePasswordCode,
  safeCompare,
  getClientIp,
  getCookie,
  verifyGoogleIdentity,
  resolveClientDeviceId,
  setAuthCookies,
  clearAuthCookies,
  issueLoginSession,
  getUserIdentityQueries,
} = require("../utils/authHelpers");

const forgotPassword = async (req, res) => {
  try {
    const { emailId } = req.body;

    if (!emailId) {
      return res
        .status(400)
        .json({ success: false, message: "Email is required" });
    }

    const cleanEmail = emailId.trim().toLowerCase();
    const user = await User.findOne({ emailId: cleanEmail });

    if (!user) {
      return res
        .status(404)
        .json({ success: false, message: "No account found with this email" });
    }

    // Google-only / passwordless accounts cannot use Forgot Password
    if (!user.password) {
      return res.status(400).json({
        success: false,
        code: "GOOGLE_ACCOUNT",
        message: "This account was registered with Google Sign-In and does not use a password. Please sign in with Google.",
      });
    }

    await issuePasswordCode(user, "password-reset");

    return res.status(200).json({
      success: true,
      message: "OTP has been sent to your email successfully",
    });
  } catch (error) {
    console.error("[Forgot Password] Request failed");
    return res
      .status(500)
      .json({ success: false, message: "Failed to send OTP" });
  }
};

/**
 * 4b. Send OTP to Add Password for Google or passwordless accounts
 * POST /api/auth/send-add-password-otp
 */
const sendAddPasswordOtp = async (req, res) => {
  try {
    const emailId = req.user?.emailId || req.user?.email || req.body?.emailId;

    if (!emailId) {
      return res
        .status(400)
        .json({ success: false, message: "Email is required" });
    }

    const cleanEmail = emailId.trim().toLowerCase();
    const user = await User.findOne({ emailId: cleanEmail });

    if (!user) {
      return res
        .status(404)
        .json({ success: false, message: "No account found with this email" });
    }

    await issuePasswordCode(user, "add-password");

    return res.status(200).json({
      success: true,
      message: "Verification code sent to your email to add password",
    });
  } catch (error) {
    console.error("[Send Add Password OTP] Request failed");
    return res
      .status(500)
      .json({ success: false, message: "Failed to send OTP" });
  }
};

/**
 * 4c. Set Initial Password with OTP
 * POST /api/auth/set-password-otp
 */
const setPasswordWithOtp = async (req, res) => {
  try {
    const emailId = req.user?.emailId || req.user?.email || req.body?.emailId;
    const { otp, password } = req.body;

    if (!emailId || !otp || !password) {
      return res.status(400).json({
        success: false,
        message: "Email, OTP, and new password are required",
      });
    }

    if (password.length < 6) {
      return res.status(400).json({
        success: false,
        message: "Password must be at least 6 characters long",
      });
    }

    const cleanEmail = emailId.trim().toLowerCase();
    const user = await User.findOne({ emailId: cleanEmail });

    if (!user) {
      return res
        .status(404)
        .json({ success: false, message: "User not found" });
    }

    if (!user.otp || !user.otp.code) {
      return res.status(400).json({
        success: false,
        message: "No OTP requested or code has already been used",
      });
    }

    if (new Date() > new Date(user.otp.expiresAt)) {
      return res.status(400).json({
        success: false,
        message: "OTP has expired. Please request a new one.",
      });
    }

    if (!safeCompare(user.otp.code, hashOtp(otp))) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid OTP code" });
    }

    const salt = await bcrypt.genSalt(10);
    const nextHash = await bcrypt.hash(password, salt);
    const updated = await User.findOneAndUpdate(
      { _id: user._id, "otp.code": user.otp.code, "otp.expiresAt": { $gt: new Date() } },
      { $set: { password: nextHash }, $unset: { otp: "" } },
      { returnDocument: "after" }
    );
    if (!updated) return res.status(400).json({ success: false, message: "Invalid or expired OTP" });

    // Revoke all refresh tokens on password change
    await RefreshToken.updateMany(
      { userId: user._id },
      { $set: { status: "REVOKED", isRevoked: true, revokedAt: new Date(), revokedReason: "PASSWORD_UPDATED" } }
    ).catch(() => {});

    // Revoke any existing active sessions in Redis & DB upon password change/reset
    try {
      const activeSessions = await LoginLog.find({ userObjectId: user._id, status: "ACTIVE" }).select("sessionId");
      for (const s of activeSessions) {
        if (s.sessionId) await markSessionRevokedInRedis(s.sessionId);
      }
      await LoginLog.updateMany(
        { userObjectId: user._id, status: "ACTIVE" },
        { $set: { status: "REVOKED", isRevoked: true, revokedAt: new Date(), logoutTime: new Date(), revokedReason: "PASSWORD_UPDATED" } }
      );
      purgeCachedUserProfile(user._id);
    } catch (_) {}

    return res.status(200).json({
      success: true,
      message: "Password has been added successfully",
    });
  } catch (error) {
    console.error("[Set Password With OTP Error]:", error);
    return res.status(500).json({
      success: false,
      message: error.message || "Failed to set password",
    });
  }
};

/**
 * 5. Reset Password with OTP verification
 */
const resetPassword = async (req, res) => {
  try {
    const { emailId, otp, newPassword } = req.body;

    if (!emailId || !otp || !newPassword) {
      return res
        .status(400)
        .json({
          success: false,
          message: "Email, OTP, and new password are required",
        });
    }

    const cleanEmail = emailId.trim().toLowerCase();
    const user = await User.findOne({ emailId: cleanEmail });

    if (!user) {
      return res
        .status(404)
        .json({ success: false, message: "User not found" });
    }

    // Google-only / passwordless accounts cannot use Reset Password
    if (!user.password) {
      return res.status(400).json({
        success: false,
        code: "GOOGLE_ACCOUNT",
        message: "This account was registered with Google Sign-In and does not use a password. Please sign in with Google.",
      });
    }

    if (!user.otp || !user.otp.code) {
      return res
        .status(400)
        .json({
          success: false,
          message: "No OTP requested or OTP has already been used",
        });
    }

    // Check expiration
    if (new Date() > new Date(user.otp.expiresAt)) {
      return res
        .status(400)
        .json({
          success: false,
          message: "OTP has expired. Please request a new one.",
        });
    }

    // Verify SHA-256 hashed OTP code using timing-safe comparison
    if (!safeCompare(user.otp.code, hashOtp(otp))) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid OTP code" });
    }

    // Hash new password
    const salt = await bcrypt.genSalt(10);
    const nextHash = await bcrypt.hash(newPassword, salt);
    const updated = await User.findOneAndUpdate(
      { _id: user._id, "otp.code": user.otp.code, "otp.expiresAt": { $gt: new Date() } },
      { $set: { password: nextHash }, $unset: { otp: "" } },
      { returnDocument: "after" }
    );
    if (!updated) return res.status(400).json({ success: false, message: "Invalid or expired OTP" });

    // Revoke all refresh tokens on password change
    await RefreshToken.updateMany(
      { userId: user._id },
      { $set: { status: "REVOKED", isRevoked: true, revokedAt: new Date(), revokedReason: "PASSWORD_UPDATED" } }
    ).catch(() => {});

    // Revoke any existing active sessions in Redis & DB upon password change/reset
    try {
      const activeSessions = await LoginLog.find({ userObjectId: user._id, status: "ACTIVE" }).select("sessionId");
      for (const s of activeSessions) {
        if (s.sessionId) await markSessionRevokedInRedis(s.sessionId);
      }
      await LoginLog.updateMany(
        { userObjectId: user._id, status: "ACTIVE" },
        { $set: { status: "REVOKED", isRevoked: true, revokedAt: new Date(), logoutTime: new Date(), revokedReason: "PASSWORD_UPDATED" } }
      );
      purgeCachedUserProfile(user._id);
    } catch (_) {}

    return res.status(200).json({
      success: true,
      message:
        "Password updated successfully! Please sign in with your new password.",
    });
  } catch (error) {
    console.error("[Reset Password Error]:", error);
    return res
      .status(500)
      .json({
        success: false,
        message: error.message || "Failed to reset password",
      });
  }
};

/**
 * 6. Sign Out / Logout - Track Logout Timestamp & Status
 */

module.exports = { forgotPassword, sendAddPasswordOtp, setPasswordWithOtp, resetPassword };