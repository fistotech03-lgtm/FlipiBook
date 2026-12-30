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
const { findSessionStaff, isSuperAdminStaff } = require("../../../../shared/middlewares/adminAccess");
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
  isSecureConnection,
  verifyGoogleIdentity,
  resolveClientDeviceId,
  setAuthCookies,
  clearAuthCookies,
  issueLoginSession,
  getUserIdentityQueries,
} = require("../utils/authHelpers");

const getLoginLogs = async (req, res) => {
  try {
    const { limit = 50 } = req.query;

    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: "Authentication required",
      });
    }

    const { userQueries } = await getUserIdentityQueries(req.user);
    if (!userQueries.length) return res.status(401).json({ success: false, message: "User identity unknown" });
    const query = { $or: userQueries };

    const logs = await LoginLog.find(query)
      .sort({ loginTime: -1 })
      .limit(Math.min(Math.max(1, Number(limit) || 50), 100))
      .select("sessionId browser operatingSystem deviceType location ipAddress loginTime logoutTime lastActiveAt status eventType loginMethod");

    return res.status(200).json({
      success: true,
      count: logs.length,
      data: logs,
    });
  } catch (error) {
    console.error("[Get Login Logs Error]:", error);
    return res
      .status(500)
      .json({
        success: false,
        message: error.message || "Failed to fetch login logs",
      });
  }
};

/**
 * 8. Verify Session (Read-Only Current Authenticated User Context)
 * Strictly validates access token + Redis negative cache + authoritative MongoDB LoginLog primary.
 * Never mutates LoginLog or rotates/mints tokens on GET; returns needsRefresh: true when renewal is needed.
 */
const verifySession = async (req, res) => {
  try {
    const accessToken =
      getCookie(req, "token") ||
      (req.headers.authorization?.startsWith("Bearer ")
        ? req.headers.authorization.split(" ")[1]
        : null);
    const refreshToken = getCookie(req, "refreshToken");
    const hasRefreshCookie = Boolean(refreshToken);

    if (!accessToken) {
      if (hasRefreshCookie) {
        return res.status(200).json({
          success: true,
          isAuthenticated: false,
          needsRefresh: true,
          user: null,
          message: "Access token missing; refresh required",
        });
      }
      return res.status(200).json({
        success: true,
        isAuthenticated: false,
        needsRefresh: false,
        user: null,
        message: "No active session",
      });
    }

    const decodedAccess = verifyAccessToken(accessToken);
    const hasSubject = Boolean(decodedAccess?.id || decodedAccess?.userId || decodedAccess?.sub);
    if (!decodedAccess || !hasSubject || !decodedAccess.sessionId) {
      if (hasRefreshCookie) {
        return res.status(200).json({
          success: true,
          isAuthenticated: false,
          needsRefresh: true,
          user: null,
          message: "Access token expired; refresh required",
        });
      }
      clearAuthCookies(res, req);
      return res.status(200).json({
        success: true,
        isAuthenticated: false,
        needsRefresh: false,
        user: null,
        message: "Session has expired",
      });
    }

    const sessionIdStr = String(decodedAccess.sessionId);

    // 1. Fast Redis negative-cache check
    if (await isSessionRevokedInRedis(sessionIdStr)) {
      clearAuthCookies(res, req);
      return res.status(200).json({
        success: true,
        isAuthenticated: false,
        needsRefresh: false,
        user: null,
        message: "Session has been revoked or logged out",
      });
    }

    // 2. Authoritative MongoDB primary check (Redis miss never authorizes revoked sessions)
    let sessionDoc;
    try {
      const sessionQuery = mongoose.Types.ObjectId.isValid(sessionIdStr)
        ? { $or: [{ sessionId: sessionIdStr }, { _id: sessionIdStr }] }
        : { sessionId: sessionIdStr };
      sessionDoc = await LoginLog.findOne(sessionQuery).read("primary").lean();
    } catch (sessionErr) {
      console.error("[Verify Session] Authoritative session store unavailable:", sessionErr.message);
      return res.status(503).json({
        success: false,
        code: "SESSION_STORE_UNAVAILABLE",
        message: "Session store temporarily unavailable. Please retry.",
      });
    }

    const now = new Date();
    if (
      !sessionDoc ||
      sessionDoc.status !== "ACTIVE" ||
      sessionDoc.isRevoked === true ||
      (sessionDoc.absoluteExpiresAt && new Date(sessionDoc.absoluteExpiresAt) <= now)
    ) {
      await markSessionRevokedInRedis(sessionIdStr).catch(() => {});
      clearAuthCookies(res, req);
      return res.status(200).json({
        success: true,
        isAuthenticated: false,
        needsRefresh: false,
        user: null,
        message: "Session has been revoked or expired",
      });
    }

    // 3. Retrieve user details by ID (from token or authoritative LoginLog session record)
    const targetUserId = decodedAccess.id || sessionDoc.userObjectId || null;
    let user = targetUserId ? await getCachedUserProfile(String(targetUserId)) : null;
    if (!user && targetUserId && mongoose.Types.ObjectId.isValid(targetUserId)) {
      user = await User.findById(targetUserId)
        .select("name picture pictureCrop emailId userID isActive isDeleted")
        .lean();
      if (user) {
        setCachedUserProfile(String(user._id), user);
      }
    }
    if (!user && decodedAccess.userId) {
      user = await User.findOne({ userID: decodedAccess.userId })
        .select("name picture pictureCrop emailId userID isActive isDeleted")
        .lean();
      if (user) {
        setCachedUserProfile(String(user._id), user);
      }
    }

    if (!user || user.isDeleted || user.isActive === false) {
      clearAuthCookies(res, req);
      return res.status(200).json({
        success: true,
        isAuthenticated: false,
        needsRefresh: false,
        user: null,
        message: "User account is inactive or no longer exists",
      });
    }

    // Ensure CSRF double-submit cookie is present without rotating auth tokens
    if (!req.cookies?.[CSRF_COOKIE_NAME]) {
      res.cookie(CSRF_COOKIE_NAME, generateCsrfToken(), {
        httpOnly: false,
        secure: isSecureConnection(req),
        sameSite: "lax",
        path: "/",
        maxAge: SESSION_MAX_AGE_MS,
      });
    }

    try {
      createUserWorkspace(user);
    } catch (wsErr) {
      console.warn("[Workspace Creation Warning on Verify Session]:", wsErr.message);
    }

    return res.status(200).json({
      success: true,
      isAuthenticated: true,
      needsRefresh: false,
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
    console.error("[Verify Session Error]:", error);
    return res.status(500).json({
      success: false,
      message: "Server error verifying session",
    });
  }
};

/**
 * 8b. Refresh Session (POST /api/auth/refresh)
 * Rotates refresh token atomically inside MongoDB transaction with strict replay detection.
 */
const refreshSession = async (req, res) => {
  try {
    const refreshToken = getCookie(req, "refreshToken");
    if (!refreshToken) {
      return res.status(401).json({
        success: false,
        code: "REFRESH_TOKEN_MISSING",
        message: "Refresh token required. Please sign in.",
      });
    }

    const userAgent = req.headers["user-agent"] || "";
    const parsed = parseUserAgent(userAgent);
    const deviceInfo = `${parsed.browser} on ${parsed.operatingSystem}`;
    const ipAddress = getClientIp(req);

    const result = await rotateRefreshSession({
      refreshToken,
      ipAddress,
      deviceInfo,
    });

    if (!result.ok) {
      if (result.clearCookies) {
        clearAuthCookies(res, req);
      }
      return res.status(result.status || 401).json({
        success: false,
        code: result.code || "REFRESH_FAILED",
        message: result.message || "Unable to refresh session.",
      });
    }

    setAuthCookies(
      res,
      result.accessToken,
      result.refreshToken,
      req,
      result.user,
      result.deviceId,
      result.absoluteExpiresAt
    );

    return res.status(200).json({
      success: true,
      isAuthenticated: true,
      expiresAt: result.expiresAt,
      absoluteExpiresAt: result.absoluteExpiresAt,
      user: {
        userID: result.user.userID || "",
        name: result.user.name,
        picture: result.user.picture,
        pictureCrop: result.user.pictureCrop ?? null,
        avatarBgColor: await getProfileAvatarColor(result.user.emailId),
        emailId: result.user.emailId,
        email: result.user.emailId,
      },
    });
  } catch (error) {
    console.error("[Refresh Session Error]:", error);
    return res.status(503).json({
      success: false,
      code: "SESSION_STORE_UNAVAILABLE",
      message: "Session refresh temporarily unavailable.",
    });
  }
};

/**
 * 8c. Issue Double-Submit CSRF Token Cookie (GET /api/auth/csrf)
 */
const issueCsrfToken = async (req, res) => {
  const existing = req.cookies?.[CSRF_COOKIE_NAME];
  const token = existing && /^[a-f0-9]{32,96}$/i.test(existing)
    ? existing
    : generateCsrfToken();

  res.cookie(CSRF_COOKIE_NAME, token, {
    httpOnly: false,
    secure: isSecureConnection(req),
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_MAX_AGE_MS,
  });

  return res.status(200).json({
    success: true,
    csrfToken: token,
  });
};

/**
 * 9. Get Active Sessions for Current Account
 */
const getActiveSessions = async (req, res) => {
  try {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: "Authentication required",
      });
    }

    const { userQueries, userId, emailId, userObjectId } = await getUserIdentityQueries(req.user);

    if (userQueries.length === 0) {
      return res.status(400).json({ success: false, message: "User identity unknown" });
    }

    // 1. Identify the caller environment
    const userAgent = req.headers["user-agent"] || "";
    const parsed = parseUserAgent(userAgent);
    const callerBrowser = req.headers["x-client-browser"] || parsed.browser;
    const callerOS = req.headers["x-client-os"] || parsed.operatingSystem;
    const callerDeviceId = req.user.deviceId || req.cookies?.flipibook_device_id || null;
    const callerSessionId = req.user.sessionId ? String(req.user.sessionId) : null;

    // 2. Fetch all ACTIVE sessions for this user (safely matches isRevoked: false, null, or undefined)
    const sessions = await LoginLog.find({
      $or: userQueries,
      status: { $in: ["ACTIVE", "active"] },
      isRevoked: { $ne: true },
    })
      .sort({ lastActiveAt: -1 })
      .limit(20)
      .lean();

    // 3. Identify the caller's session strictly by sessionId (never deviceId)
    let callerSessionFound = callerSessionId
      ? sessions.find((s) => s.sessionId === callerSessionId || s._id?.toString() === callerSessionId)
      : null;

    if (callerSessionFound) {
      // Touch lastActiveAt throttled (every 30s) and auto-update IP/location if previously loopback
      try {
        const detectedIp = getClientIp(req);
        const updates = {};
        if (
          detectedIp &&
          isIPv4(detectedIp) &&
          !isPrivateOrLoopbackIp(detectedIp) &&
          (!isIPv4(callerSessionFound.ipAddress) || callerSessionFound.ipAddress === "127.0.0.1" || isPrivateOrLoopbackIp(callerSessionFound.ipAddress))
        ) {
          callerSessionFound.ipAddress = detectedIp;
          updates.ipAddress = detectedIp;
        }

        const clientLoc = req.headers["x-client-location"] || (req.body?.location ? req.body.location : null);
        if (clientLoc && (!callerSessionFound.location || callerSessionFound.location === "Unknown Location" || callerSessionFound.location === "Coimbatore, India")) {
          callerSessionFound.location = clientLoc;
          updates.location = clientLoc;
        }

        const lastActiveTime = callerSessionFound.lastActiveAt ? new Date(callerSessionFound.lastActiveAt).getTime() : 0;
        if (Date.now() - lastActiveTime > 30000) {
          callerSessionFound.lastActiveAt = new Date();
          updates.lastActiveAt = new Date();
        }

        if (Object.keys(updates).length > 0) {
          await LoginLog.updateOne(
            { _id: callerSessionFound._id },
            { $set: updates }
          );
        }
      } catch (touchErr) {
        // ignore
      }
    }

    // 4. Map sessions and mark isCurrent strictly by sessionId
    const mappedSessions = sessions.map((sess) => {
      const isCurrent = Boolean(
        callerSessionId &&
        (sess.sessionId === callerSessionId || sess._id?.toString() === callerSessionId)
      );

      return {
        id: sess._id,
        sessionId: sess.sessionId || sess._id.toString(),
        deviceId: sess.deviceId,
        browser: sess.browser || "Unknown Browser",
        operatingSystem: sess.operatingSystem || "Unknown OS",
        deviceType: sess.deviceType || "desktop",
        ipAddress: sess.ipAddress || "127.0.0.1",
        location: sess.location || "Unknown Location",
        lastActiveAt: sess.lastActiveAt || sess.loginTime || sess.createdAt,
        loginTime: sess.loginTime || sess.createdAt,
        isCurrent,
        loginMethod: sess.loginMethod,
      };
    });

    return res.status(200).json({
      success: true,
      sessions: mappedSessions,
    });
  } catch (error) {
    console.error("[Get Active Sessions Error]:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to retrieve active sessions",
    });
  }
};

/**
 * 10. Revoke a Specific Session
 */
const revokeSession = async (req, res) => {
  try {
    if (!req.user) {
      return res.status(401).json({ success: false, message: "Authentication required" });
    }

    const { sessionId } = req.body;
    if (!sessionId) {
      return res.status(400).json({ success: false, message: "Session ID is required" });
    }

    const { userQueries } = await getUserIdentityQueries(req.user);
    if (userQueries.length === 0) {
      return res.status(400).json({ success: false, message: "User identity unknown" });
    }

    const sessionQuery = [
      { sessionId: String(sessionId) },
      mongoose.Types.ObjectId.isValid(sessionId) ? { _id: sessionId } : null,
    ].filter(Boolean);

    const targetSession = await LoginLog.findOne({
      $and: [
        { $or: sessionQuery },
        { $or: userQueries },
      ],
    });

    if (!targetSession) {
      return res.status(404).json({
        success: false,
        message: "Session not found or already terminated",
      });
    }

    targetSession.status = "REVOKED";
    targetSession.isRevoked = true;
    targetSession.revokedAt = new Date();
    targetSession.revokedReason = "USER_REVOKED";
    targetSession.logoutTime = new Date();
    await targetSession.save();

    // Revoke matching RefreshToken in DB (both status + isRevoked)
    const revokeTokenSessionIds = [String(sessionId), targetSession.sessionId].filter(Boolean);
    await RefreshToken.updateMany(
      { sessionId: { $in: revokeTokenSessionIds } },
      { $set: { status: "REVOKED", isRevoked: true, revokedAt: new Date(), revokedReason: "USER_REVOKED" } }
    ).catch(() => {});

    // Instantly blacklist revoked session in Redis
    if (targetSession.sessionId) {
      await markSessionRevokedInRedis(targetSession.sessionId);
    }

    return res.status(200).json({
      success: true,
      message: "Session successfully logged out and revoked",
    });
  } catch (error) {
    console.error("[Revoke Session Error]:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to revoke session",
    });
  }
};

/**
 * 11. Revoke All Other Sessions Except Current
 */
const revokeOtherSessions = async (req, res) => {
  try {
    if (!req.user) {
      return res.status(401).json({ success: false, message: "Authentication required" });
    }

    const currentSessionId = req.user.sessionId ? String(req.user.sessionId) : null;

    const { userQueries } = await getUserIdentityQueries(req.user);
    if (userQueries.length === 0) {
      return res.status(400).json({ success: false, message: "User identity unknown" });
    }

    const filter = {
      $or: userQueries,
      status: { $in: ["ACTIVE", "active"] },
      isRevoked: { $ne: true },
    };

    const excludeQueries = [
      currentSessionId ? { sessionId: currentSessionId } : null,
      currentSessionId && mongoose.Types.ObjectId.isValid(currentSessionId) ? { _id: currentSessionId } : null,
    ].filter(Boolean);

    if (excludeQueries.length > 0) {
      filter.$nor = excludeQueries;
    }

    // Revoke in DB first, then publish Redis markers
    const sessionsToRevoke = await LoginLog.find(filter).select("sessionId").lean();
    const now = new Date();

    const result = await LoginLog.updateMany(filter, {
      $set: {
        status: "REVOKED",
        isRevoked: true,
        revokedAt: now,
        revokedReason: "USER_REVOKE_OTHERS",
        logoutTime: now,
      },
    });

    for (const s of sessionsToRevoke) {
      if (s.sessionId) {
        await markSessionRevokedInRedis(s.sessionId).catch(() => {});
      }
    }

    // Revoke all other RefreshTokens in DB
    try {
      const userRefQuery = userQueries
        .map((q) => (q.userObjectId ? { userId: q.userObjectId } : q.userId ? { userCanonicalId: q.userId } : null))
        .filter(Boolean);
      if (userRefQuery.length > 0) {
        const tokenRevokeFilter = {
          $or: userRefQuery,
        };
        if (currentSessionId) {
          tokenRevokeFilter.sessionId = { $ne: String(currentSessionId) };
        }
        await RefreshToken.updateMany(tokenRevokeFilter, {
          $set: { status: "REVOKED", isRevoked: true, revokedAt: now, revokedReason: "USER_REVOKE_OTHERS" },
        });
      }
    } catch (_) {}

    return res.status(200).json({
      success: true,
      message: `Successfully logged out ${result.modifiedCount} other device(s)`,
      revokedCount: result.modifiedCount,
    });
  } catch (error) {
    console.error("[Revoke Other Sessions Error]:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to revoke other sessions",
    });
  }
};

/**
 * 12. Get Recent Login Activities History
 */
const getRecentActivities = async (req, res) => {
  try {
    if (!req.user) {
      return res.status(401).json({ success: false, message: "Authentication required" });
    }

    const { limit = 20 } = req.query;
    const { userQueries, userId, emailId, userObjectId } = await getUserIdentityQueries(req.user);

    if (userQueries.length === 0) {
      return res.status(400).json({ success: false, message: "User identity unknown" });
    }

    let logs = await LoginLog.find({
      $or: userQueries,
    })
      .sort({ createdAt: -1 })
      .limit(Math.min(Math.max(1, Number(limit) || 20), 50))
      .lean();

    const currentSessionId = req.user.sessionId ? String(req.user.sessionId) : null;
    const detectedPublicIp = req.headers["x-client-ip"] || getClientIp(req);

    const activities = logs.map((log) => {
      const isCurrent = Boolean(
        currentSessionId && (log.sessionId === currentSessionId || log._id?.toString() === currentSessionId)
      );

      let effectiveIp = log.ipAddress || "127.0.0.1";
      if (
        isCurrent &&
        detectedPublicIp &&
        isIPv4(detectedPublicIp) &&
        !isPrivateOrLoopbackIp(detectedPublicIp) &&
        (!isIPv4(effectiveIp) || effectiveIp === "127.0.0.1" || isPrivateOrLoopbackIp(effectiveIp))
      ) {
        effectiveIp = detectedPublicIp;
      }

      return {
        id: log._id,
        sessionId: log.sessionId,
        device: `${log.browser || "Browser"} on ${log.operatingSystem || "Device"}`,
        browser: log.browser || "Unknown",
        operatingSystem: log.operatingSystem || "Unknown",
        deviceType: log.deviceType || "desktop",
        location: log.location || "Unknown Location",
        date: log.createdAt || log.loginTime,
        ipAddress: effectiveIp,
        status: log.status,
        eventType: log.eventType || "SUCCESSFUL_LOGIN",
        isCurrent,
        loginMethod: log.loginMethod,
      };
    });

    return res.status(200).json({
      success: true,
      activities,
    });
  } catch (error) {
    console.error("[Get Recent Activities Error]:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to retrieve login activities",
    });
  }
};

/** Only the gateway knows the internal secret. Sends the refusal and returns true for anyone else. */
const refuseUnlessInternal = (req, res) => {
  const expectedSecret = getGatewayInternalSecret();
  const providedSecret = req.headers["x-gateway-internal-secret"];
  if (!expectedSecret || !providedSecret) {
    res.status(403).json({ success: false, code: "FORBIDDEN", message: "Internal secret required" });
    return true;
  }
  const bufA = Buffer.from(String(expectedSecret));
  const bufB = Buffer.from(String(providedSecret));
  if (bufA.length !== bufB.length || !crypto.timingSafeEqual(bufA, bufB)) {
    res.status(403).json({ success: false, code: "FORBIDDEN", message: "Invalid internal secret" });
    return true;
  }
  return false;
};

/**
 * Internal Auth Session Status Verification (GET /api/auth/internal/session-status/:sessionId)
 * Protected by HMAC/shared internal secret; queries authoritative MongoDB primary LoginLog.
 */
const checkInternalSessionStatus = async (req, res) => {
  try {
    if (refuseUnlessInternal(req, res)) return undefined;

    const rawSessionId = String(req.params.sessionId || "").trim();
    if (!rawSessionId) {
      return res.status(400).json({ active: false, reason: "MISSING_SESSION_ID" });
    }

    const sessionQuery = mongoose.Types.ObjectId.isValid(rawSessionId)
      ? { $or: [{ sessionId: rawSessionId }, { _id: rawSessionId }] }
      : { sessionId: rawSessionId };

    const sessionDoc = await LoginLog.findOne(sessionQuery)
      .read("primary")
      .select("sessionId status isRevoked absoluteExpiresAt userId userObjectId emailId revokedReason")
      .lean();

    const now = new Date();
    if (!sessionDoc) {
      return res.status(200).json({ active: false, reason: "SESSION_NOT_FOUND" });
    }
    if (sessionDoc.status !== "ACTIVE" || sessionDoc.isRevoked === true) {
      await markSessionRevokedInRedis(sessionDoc.sessionId || rawSessionId).catch(() => {});
      return res.status(200).json({
        active: false,
        reason: sessionDoc.revokedReason || "SESSION_REVOKED",
      });
    }
    if (sessionDoc.absoluteExpiresAt && new Date(sessionDoc.absoluteExpiresAt) <= now) {
      return res.status(200).json({ active: false, reason: "SESSION_EXPIRED" });
    }

    return res.status(200).json({
      active: true,
      sessionId: sessionDoc.sessionId,
      userId: sessionDoc.userId,
      objectId: sessionDoc.userObjectId,
      email: sessionDoc.emailId,
    });
  } catch (error) {
    console.error("[Internal Session Status Error]:", error.message);
    return res.status(503).json({
      active: false,
      code: "SESSION_STORE_UNAVAILABLE",
      message: "Session store unavailable",
    });
  }
};

/**
 * Internal Admin Session Status Verification (GET /api/auth/internal/admin-session-status/:sessionId)
 */
const checkInternalAdminSessionStatus = async (req, res) => {
  try {
    if (refuseUnlessInternal(req, res)) return undefined;

    const { staff, denial } = await findSessionStaff(String(req.params.sessionId || "").trim());
    if (denial) return res.status(200).json({ active: false, reason: denial.body.code });
    return res.status(200).json({
      active: true,
      userId: staff.userId,
      email: staff.email,
      isSuperAdmin: isSuperAdminStaff(staff),
    });
  } catch (error) {
    console.error("[Internal Admin Session Status Error]:", error.message);
    return res.status(503).json({ active: false, code: "SESSION_STORE_UNAVAILABLE" });
  }
};

module.exports = {
  checkInternalAdminSessionStatus,
  getLoginLogs,
  verifySession,
  refreshSession,
  issueCsrfToken,
  getActiveSessions,
  revokeSession,
  revokeOtherSessions,
  getRecentActivities,
  checkInternalSessionStatus,
};
