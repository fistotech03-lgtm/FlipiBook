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

const sendDeviceLogoutOtp = async (req, res) => {
  try {
    const emailId = String(req.body?.emailId || "").trim().toLowerCase();
    if (!emailId) {
      return res.status(400).json({ success: false, message: "Email is required." });
    }

    const user = await User.findOne({ emailId }).lean();
    if (!user) {
      return res.status(404).json({ success: false, message: "Account not found." });
    }

    const otp = crypto.randomInt(100000, 1000000).toString();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

    const users = mongoose.connection.db.collection("users");
    const saved = await users.updateOne(
      { _id: user._id },
      { $set: { deviceLogoutOtp: hashOtp(otp), deviceLogoutOtpExpiry: expiresAt } }
    );
    if (!saved.matchedCount) throw new Error("Device verification unavailable");

    try {
      await sendOtpEmail(user.emailId, otp, "device-logout");
    } catch (error) {
      await users.updateOne(
        { _id: user._id, deviceLogoutOtp: hashOtp(otp), deviceLogoutOtpExpiry: expiresAt },
        { $unset: { deviceLogoutOtp: "", deviceLogoutOtpExpiry: "" } }
      );
      throw error;
    }

    return res.status(200).json({
      success: true,
      message: `Verification OTP sent to ${user.emailId}`
    });
  } catch (err) {
    console.error("[Send Device Logout OTP] Request failed");
    return res.status(500).json({
      success: false,
      message: "Failed to send verification OTP. Please try again."
    });
  }
};


const login = async (req, res) => {
  try {
    const { emailId, password } = req.body;

    if (!emailId || !password) {
      return res
        .status(400)
        .json({ success: false, message: "Email and password are required" });
    }

    const cleanEmail = emailId.trim().toLowerCase();

    // Find user
    const user = await User.findOne({ emailId: cleanEmail });
    if (!user) {
      return res.status(401).json({
        success: false,
        code: "INVALID_CREDENTIALS",
        message: "Invalid email or password.",
      });
    }

    // Compare password
    if (!user.password) {
      return res.status(400).json({
        success: false,
        code: "GOOGLE_ACCOUNT",
        message: "This account was registered with Google Sign-In and does not have a password. Please sign in with Google.",
      });
    }

    // Capture Device, IP & Geo Location
    const ipAddress = getClientIp(req);
    const userAgent = req.headers["user-agent"] || "";
    const parsed = parseUserAgent(userAgent);
    const browser = req.body?.browser || parsed.browser;
    const operatingSystem = req.body?.operatingSystem || parsed.operatingSystem;
    const deviceType = req.body?.deviceType || parsed.deviceType;
    const location = resolveLocation(req, ipAddress);
    const clientDeviceId = resolveClientDeviceId(req, browser);

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      // Record failed login attempt in audit history
      try {
        await LoginLog.create({
          userId: user.userID || String(user._id),
          userObjectId: user._id,
          emailId: user.emailId,
          sessionId: crypto.randomUUID(),
          deviceId: clientDeviceId,
          ipAddress,
          userAgent,
          browser,
          operatingSystem,
          deviceType,
          location,
          loginTime: new Date(),
          lastActiveAt: new Date(),
          status: "EXPIRED",
          isRevoked: true,
          eventType: "FAILED_LOGIN",
          loginMethod: "EMAIL_PASSWORD",
        });
      } catch (failedLogErr) {
        console.warn("[Failed Login Log Warning]:", failedLogErr.message);
      }

      return res
        .status(400)
        .json({
          success: false,
          message: "Invalid password. Please try again.",
        });
    }

    // Determine if this is a newly seen device for this account
    let eventType = "SUCCESSFUL_LOGIN";
    try {
      const prevDeviceLog = await LoginLog.findOne({
        $or: [
          { userId: user.userID },
          { userObjectId: user._id },
          { emailId: user.emailId.toLowerCase() }
        ],
        deviceId: clientDeviceId
      });
      if (!prevDeviceLog) {
        eventType = "NEW_DEVICE_LOGIN";
      }
    } catch (checkErr) {
      console.warn("[Device Check Warning]:", checkErr.message);
    }

    // Enforce plan maxDevices limit before issuing a new session
    const deviceCheck = await enforceDeviceLimitForLogin({ req, res, user, clientDeviceId });
    if (!deviceCheck.allowed) return;

    // Close any previous active session on this exact same device for this user
    try {
      const stale = await LoginLog.find({
        $or: [
          { userId: user.userID },
          { userObjectId: user._id },
          { emailId: user.emailId.toLowerCase() }
        ],
        deviceId: clientDeviceId,
        status: "ACTIVE"
      }).select("sessionId");
      for (const s of stale) {
        if (s.sessionId) await markSessionRevokedInRedis(s.sessionId);
      }
      await LoginLog.updateMany(
        {
          $or: [
            { userId: user.userID },
            { userObjectId: user._id },
            { emailId: user.emailId.toLowerCase() }
          ],
          deviceId: clientDeviceId,
          status: "ACTIVE"
        },
        {
          $set: {
            status: "LOGGED_OUT",
            logoutTime: new Date(),
            revokedReason: "REPLACED_ON_DEVICE"
          }
        }
      );
      await RefreshToken.updateMany(
        { userId: user._id, deviceId: clientDeviceId, status: "ACTIVE" },
        { $set: { status: "REVOKED", isRevoked: true, revokedAt: new Date(), revokedReason: "REPLACED_ON_DEVICE" } }
      );
    } catch (staleErr) {
      console.warn("[Stale Session Cleanup Warning]:", staleErr.message);
    }

    await issueLoginSession({
      req,
      res,
      user,
      loginMethod: "EMAIL_PASSWORD",
      eventType,
      ipAddress,
      userAgent,
      browser,
      operatingSystem,
      deviceType,
      location,
      clientDeviceId,
      logErrorTag: "[Login Log Error]",
    });

    // Ensure user storage workspace & subfolders exist
    try {
      createUserWorkspace(user);
    } catch (wsErr) {
      console.warn("[Workspace Creation Warning on Login]:", wsErr.message);
    }

    return res.status(200).json({
      success: true,
      message: "Login successful",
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
    console.error("[Login Error]:", error);
    const statusCode = error?.statusCode === 503 ? 503 : 500;
    return res
      .status(statusCode)
      .json({
        success: false,
        code: error?.code || undefined,
        message: statusCode === 503
          ? "Session storage temporarily unavailable. Please retry sign in."
          : (error.message || "Server error during login"),
      });
  }
};

/**
 * 3. Google OAuth Login / Signup
 */
const googleLogin = async (req, res) => {
  try {
    const { accessToken, credential, mode } = req.body;

    if (!accessToken && !credential) {
      return res.status(400).json({
        success: false,
        message: "Google verification token is required",
      });
    }

    // Verify token directly with Google's servers
    const googleProfile = await verifyGoogleIdentity({ accessToken, credential });

    if (!googleProfile || !googleProfile.email) {
      return res.status(401).json({
        success: false,
        message: "Invalid or expired Google authentication token. Please sign in again.",
      });
    }

    // Strictly trust Google's verified email
    const cleanEmail = googleProfile.email.trim().toLowerCase();
    const verifiedName = googleProfile.name || "";
    const verifiedPicture = googleProfile.picture || "";

    let user = await User.findOne({ emailId: cleanEmail }).select('+googleSubject');
    const isNewUser = !user;
    if (user?.googleSubject && user.googleSubject !== googleProfile.sub) {
      return res.status(401).json({ success: false, message: 'Google account does not match this user' });
    }

    // From an explicit Sign Up flow: never log into an existing account
    if (mode === "signup" && user) {
      return res.status(409).json({
        success: false,
        code: "ACCOUNT_EXISTS",
        message: "An account with this email already exists. Please sign in.",
      });
    }

    if (!user) {
      // Unified Google login/signup: create account automatically on first sign-in
      user = new User({
        name: verifiedName,
        googleSubject: googleProfile.sub,
        emailId: cleanEmail,
        password: "",
        picture: verifiedPicture,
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
    } else if (
      verifiedPicture &&
      user.picture !== verifiedPicture &&
      // Only refresh Google-sourced avatars; never replace a custom uploaded one
      (!user.picture || /googleusercontent\.com/i.test(user.picture))
    ) {
      user.picture = verifiedPicture;
      user.pictureCrop = null; // framing belonged to the previous image
      if (verifiedName && !user.name) user.name = verifiedName;
      await user.save();
    }

    if (!isNewUser && !user.googleSubject) {
      const linked = await User.updateOne({ _id: user._id, $or: [{ googleSubject: null }, { googleSubject: googleProfile.sub }] },
        { $set: { googleSubject: googleProfile.sub } });
      if (!linked.matchedCount) return res.status(401).json({ success: false, message: 'Google account mismatch' });
    }

    // Log the Google Sign-in event with device tracking
    const ipAddress = getClientIp(req);
    const userAgent = req.headers["user-agent"] || "";
    const parsed = parseUserAgent(userAgent);
    const browser = req.body?.browser || parsed.browser;
    const operatingSystem = req.body?.operatingSystem || parsed.operatingSystem;
    const deviceType = req.body?.deviceType || parsed.deviceType;
    const location = resolveLocation(req, ipAddress);
    const clientDeviceId = resolveClientDeviceId(req, browser);

    // Determine if this is a newly seen device for this account
    let eventType = "SUCCESSFUL_LOGIN";
    try {
      const prevDeviceLog = await LoginLog.findOne({
        $or: [
          { userId: user.userID },
          { userObjectId: user._id },
          { emailId: user.emailId.toLowerCase() }
        ],
        deviceId: clientDeviceId
      });
      if (!prevDeviceLog) {
        eventType = "NEW_DEVICE_LOGIN";
      }
    } catch (checkErr) {
      console.warn("[Google Device Check Warning]:", checkErr.message);
    }

    // Enforce plan maxDevices limit before issuing a new session
    const deviceCheck = await enforceDeviceLimitForLogin({ req, res, user, clientDeviceId });
    if (!deviceCheck.allowed) return;

    // Close any previous active session on this exact same device for this user
    try {
      const stale = await LoginLog.find({
        $or: [
          { userId: user.userID },
          { userObjectId: user._id },
          { emailId: user.emailId.toLowerCase() }
        ],
        deviceId: clientDeviceId,
        status: "ACTIVE"
      }).select("sessionId");
      for (const s of stale) {
        if (s.sessionId) await markSessionRevokedInRedis(s.sessionId);
      }
      await LoginLog.updateMany(
        {
          $or: [
            { userId: user.userID },
            { userObjectId: user._id },
            { emailId: user.emailId.toLowerCase() }
          ],
          deviceId: clientDeviceId,
          status: "ACTIVE"
        },
        {
          $set: {
            status: "LOGGED_OUT",
            logoutTime: new Date(),
            revokedReason: "REPLACED_ON_DEVICE"
          }
        }
      );
      await RefreshToken.updateMany(
        { userId: user._id, deviceId: clientDeviceId, status: "ACTIVE" },
        { $set: { status: "REVOKED", isRevoked: true, revokedAt: new Date(), revokedReason: "REPLACED_ON_DEVICE" } }
      );
    } catch (staleErr) {
      console.warn("[Google Stale Session Cleanup Warning]:", staleErr.message);
    }

    const { token } = await issueLoginSession({
      req,
      res,
      user,
      loginMethod: "GOOGLE",
      eventType,
      ipAddress,
      userAgent,
      browser,
      operatingSystem,
      deviceType,
      location,
      clientDeviceId,
      logErrorTag: "[Google Login Log Error]",
    });

    // Ensure user storage workspace & subfolders exist
    try {
      createUserWorkspace(user);
    } catch (wsErr) {
      console.warn("[Workspace Creation Warning on Login]:", wsErr.message);
    }

    return res.status(200).json({
      success: true,
      isNewUser,
      message: isNewUser ? "Welcome! Account created with Google." : "Google login successful",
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
    if (error?.code === "GOOGLE_CLIENT_NOT_CONFIGURED" || error?.code === "GOOGLE_VERIFICATION_UNAVAILABLE") {
      console.error("[Google Login]", error.code);
      return res.status(503).json({
        success: false,
        code: error.code,
        message: error.code === "GOOGLE_CLIENT_NOT_CONFIGURED"
          ? "Google sign-in is not configured on this server."
          : "Google sign-in is temporarily unavailable. Please try again shortly.",
      });
    }
    console.error("[Google Login Error]:", error);
    const statusCode = error?.statusCode === 503 ? 503 : 500;
    return res
      .status(statusCode)
      .json({
        success: false,
        code: error?.code || undefined,
        message: statusCode === 503
          ? "Session storage temporarily unavailable. Please retry Google sign in."
          : (error.message || "Server error during Google auth"),
      });
  }
};

/**
 * 4. Forgot Password - Generate & Send OTP
 */

const logout = async (req, res) => {
  try {
    const accessToken =
      getCookie(req, "token") ||
      (req.headers.authorization?.startsWith("Bearer ")
        ? req.headers.authorization.split(" ")[1]
        : null);
    const refreshToken = getCookie(req, "refreshToken");

    // Strictly verify RS256 signature (allowing expired tokens on logout, never trusting unverified decodeToken or body.sessionId)
    const decoded =
      verifyAccessToken(accessToken, { ignoreExpiration: true, allowLegacyClaims: true }) ||
      verifyRefreshToken(refreshToken, { ignoreExpiration: true, allowLegacyClaims: true });

    let updatedCount = 0;

    if (!decoded) {
      clearAuthCookies(res, req);
      return res.status(200).json({
        success: true,
        message: "Logged out successfully",
        sessionsUpdated: 0,
      });
    }

    const targetSessionId = decoded.sessionId ? String(decoded.sessionId) : null;
    if (decoded.id) {
      purgeCachedUserProfile(decoded.id);
    }

    try {
      const now = new Date();
      if (refreshToken) {
        const rHash = hashToken(refreshToken);
        await RefreshToken.updateMany(
          { tokenHash: rHash },
          { $set: { status: "REVOKED", isRevoked: true, revokedAt: now, revokedReason: "USER_LOGOUT" } }
        );
      }
      if (targetSessionId) {
        await RefreshToken.updateMany(
          { sessionId: targetSessionId },
          { $set: { status: "REVOKED", isRevoked: true, revokedAt: now, revokedReason: "USER_LOGOUT" } }
        );

        const sessionMatches = [
          { sessionId: targetSessionId },
          mongoose.Types.ObjectId.isValid(targetSessionId) ? { _id: targetSessionId } : null,
        ].filter(Boolean);

        const orClauses = [
          decoded.id && mongoose.Types.ObjectId.isValid(decoded.id)
            ? { userObjectId: decoded.id }
            : null,
          decoded.userId ? { userId: decoded.userId } : null,
          decoded.emailId ? { emailId: decoded.emailId.toLowerCase() } : null,
        ].filter(Boolean);

        if (orClauses.length > 0) {
          const resSession = await LoginLog.updateMany(
            {
              $or: orClauses,
              $and: [{ $or: sessionMatches }],
              status: { $in: ["ACTIVE", "active"] },
            },
            {
              $set: {
                logoutTime: now,
                revokedAt: now,
                status: "LOGGED_OUT",
                isRevoked: true,
                revokedReason: "USER_LOGOUT",
              },
            }
          );
          updatedCount = resSession.modifiedCount;
        }
      }
    } catch (logErr) {
      console.warn('[Logout] Non-critical error updating session log:', logErr.message);
    }

    if (targetSessionId) {
      await markSessionRevokedInRedis(targetSessionId, REVOCATION_TTL_SEC);
    }

    console.log(`[Logout] Successfully marked ${updatedCount} session(s) as LOGGED_OUT for:`, decoded?.emailId || decoded?.userId || "session");

    clearAuthCookies(res, req);

    return res.status(200).json({
      success: true,
      message: "Logged out successfully",
    });
  } catch (error) {
    console.error("[Logout Error]:", error);
    clearAuthCookies(res, req);
    return res.status(200).json({
      success: true,
      message: "Logged out successfully",
    });
  }
};

/**
 * Helper to build comprehensive user queries and identify user details for sessions/audit
 */

module.exports = { sendDeviceLogoutOtp, login, googleLogin, logout };
