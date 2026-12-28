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
  deliverSignupCode,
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

const signup = async (req, res) => {
  return sendSignupOtp(req, res);
};

/**
 * 1b. Send OTP for Account Creation
 */
const sendSignupOtp = async (req, res) => {
  try {
    const { name, emailId, password } = req.body;

    if (!emailId || !password) {
      return res
        .status(400)
        .json({ success: false, message: "Email and password are required" });
    }

    if (password.length < 6) {
      return res
        .status(400)
        .json({
          success: false,
          message: "Password must be at least 6 characters",
        });
    }

    const cleanEmail = emailId.trim().toLowerCase();
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(cleanEmail)) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid email address" });
    }

    // Check if user already exists
    const existingUser = await User.findOne({ emailId: cleanEmail });
    if (existingUser) {
      return res
        .status(400)
        .json({
          success: false,
          message: "User with this email already exists",
        });
    }

    // Hash password
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    // Generate 6-digit OTP
    const otp = crypto.randomInt(100000, 1000000).toString();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes

    // Upsert into SignupOtp with SHA-256 hashed OTP
    await SignupOtp.findOneAndUpdate(
      { emailId: cleanEmail },
      {
        name: name ? name.trim() : "",
        emailId: cleanEmail,
        password: hashedPassword,
        otp: hashOtp(otp),
        expiresAt,
      },
      { upsert: true, returnDocument: "after", setDefaultsOnInsert: true },
    );

    // Send signup verification email (plaintext to recipient)
    await deliverSignupCode(cleanEmail, otp, name ? name.trim() : "", expiresAt);

    return res.status(200).json({
      success: true,
      message: "Verification code sent to your email",
    });
  } catch (error) {
    console.error("[Send Signup OTP] Request failed");
    return res
      .status(500)
      .json({
        success: false,
        message: "Failed to send verification code",
      });
  }
};

/**
 * 1c. Verify Signup OTP & Create Account
 */
const verifySignupOtp = async (req, res) => {
  try {
    const { emailId, otp } = req.body;

    if (!emailId || !otp) {
      return res
        .status(400)
        .json({ success: false, message: "Email and OTP are required" });
    }

    const cleanEmail = emailId.trim().toLowerCase();
    const cleanOtp = String(otp).trim();

    // Check if user already registered
    const existingUser = await User.findOne({ emailId: cleanEmail });
    if (existingUser) {
      return res
        .status(400)
        .json({
          success: false,
          message: "User with this email already exists",
        });
    }

    const pendingSignup = await SignupOtp.findOne({ emailId: cleanEmail });
    if (!pendingSignup) {
      return res.status(400).json({
        success: false,
        message:
          "No pending registration found or code expired. Please sign up again.",
      });
    }

    if (pendingSignup.expiresAt < new Date()) {
      await SignupOtp.deleteOne({ _id: pendingSignup._id });
      return res.status(400).json({
        success: false,
        message: "Verification code has expired. Please request a new one.",
      });
    }

    // Verify SHA-256 hashed OTP using timing-safe comparison
    if (!safeCompare(pendingSignup.otp, hashOtp(cleanOtp))) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid verification code" });
    }

    const consumed = await SignupOtp.deleteOne({
      _id: pendingSignup._id, otp: pendingSignup.otp, expiresAt: { $gt: new Date() }
    });
    if (consumed.deletedCount !== 1) {
      return res.status(400).json({ success: false, message: "Invalid or expired code" });
    }

    // Create user
    const user = new User({
      name: pendingSignup.name || "",
      emailId: cleanEmail,
      password: pendingSignup.password,
      termsAcceptedAt: new Date(),
      termsAcceptedVersion: "v1",
    });

    await user.save();

    // Create user storage workspace
    try {
      createUserWorkspace(user);
    } catch (wsErr) {
      console.warn("[Workspace Creation Warning]:", wsErr.message);
    }


    // Capture Device, IP & Create Login Log
    const ipAddress = getClientIp(req);
    const userAgent = req.headers["user-agent"] || "";
    const parsed = parseUserAgent(userAgent);
    const browser = req.body?.browser || parsed.browser;
    const operatingSystem = req.body?.operatingSystem || parsed.operatingSystem;
    const deviceType = req.body?.deviceType || parsed.deviceType;
    const location = resolveLocation(req, ipAddress);
    const clientDeviceId = resolveClientDeviceId(req, browser);

    await issueLoginSession({
      req,
      res,
      user,
      loginMethod: "EMAIL_PASSWORD",
      eventType: "NEW_DEVICE_LOGIN",
      ipAddress,
      userAgent,
      browser,
      operatingSystem,
      deviceType,
      location,
      clientDeviceId,
      logErrorTag: "[Verify Signup LoginLog Error]",
    });

    return res.status(201).json({
      success: true,
      message: "Account verified and created successfully",
      user: {
        userID: user.userID || "",
        name: user.name,
        picture: user.picture,
        pictureCrop: user.pictureCrop ?? null,
        avatarBgColor: await getProfileAvatarColor(user.emailId || user.email),
        emailId: user.emailId,
        email: user.emailId,
      },
    });
  } catch (error) {
    console.error("[Verify Signup OTP Error]:", error);
    const statusCode = error?.statusCode === 503 ? 503 : 500;
    return res
      .status(statusCode)
      .json({
        success: false,
        code: error?.code || undefined,
        message: statusCode === 503
          ? "Session storage temporarily unavailable. Please try again."
          : (error.message || "Server error during verification"),
      });
  }
};

/**
 * 1d. Resend Signup OTP
 */
const resendSignupOtp = async (req, res) => {
  try {
    const { emailId } = req.body;

    if (!emailId) {
      return res
        .status(400)
        .json({ success: false, message: "Email is required" });
    }

    const cleanEmail = emailId.trim().toLowerCase();

    const pendingSignup = await SignupOtp.findOne({ emailId: cleanEmail });
    if (!pendingSignup) {
      return res.status(400).json({
        success: false,
        message:
          "Registration session expired. Please enter your details again.",
      });
    }

    const otp = crypto.randomInt(100000, 1000000).toString();
    pendingSignup.otp = hashOtp(otp);
    pendingSignup.expiresAt = new Date(Date.now() + 10 * 60 * 1000);
    await pendingSignup.save();

    await deliverSignupCode(cleanEmail, otp, pendingSignup.name || "", pendingSignup.expiresAt);

    return res.status(200).json({
      success: true,
      message: "New verification code sent to your email",
    });
  } catch (error) {
    console.error("[Resend Signup OTP] Request failed");
    return res
      .status(500)
      .json({
        success: false,
        message: "Failed to resend code",
      });
  }
};

/**
 * 2. User Login
 */

module.exports = { signup, sendSignupOtp, verifySignupOtp, resendSignupOtp };