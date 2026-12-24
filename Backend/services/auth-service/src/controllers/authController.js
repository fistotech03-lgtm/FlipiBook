const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const mongoose = require("mongoose");
const User = require("../../../../shared/models/User");
const Profile = require("../../../../shared/models/Profile");

// The user's saved avatar colour lives on their Profile; include it in auth responses so
// every screen (navbars, modals) renders the same real colour. '' = not chosen.
const getProfileAvatarColor = async (email) => {
  if (!email) return "";
  try {
    const p = await Profile.findOne({ emailId: String(email).toLowerCase() }).select("avatarBgColor").lean();
    const c = String(p?.avatarBgColor || "").trim();
    return c && !["#e8d4c8", "#ffffff", "transparent"].includes(c.toLowerCase()) ? c : "";
  } catch (_) {
    return "";
  }
};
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
  rotateRefreshSession
} = require("../services/sessionRotationService");

/**
 * Fast Redis session blacklisting & profile caching helpers
 */
const isSessionRevokedInRedis = async (sessionId) => {
  const redis = getRedis();
  if (!isAvailable() || !redis || !sessionId) return false;
  try {
    const [nsVal, legVal] = await Promise.all([
      redis.get(revokedSessionKey(sessionId)),
      redis.get(legacyRevokedSessionKey(sessionId))
    ]);
    return nsVal === "1" || legVal === "1";
  } catch (_) {
    return false;
  }
};

const markSessionRevokedInRedis = async (sessionId, ttlSeconds = REVOCATION_TTL_SEC) => {
  return publishSessionRevocation(sessionId, ttlSeconds);
};

/**
 * Resolve user's live maxDevices limit from UserSubscription -> Plan (default 1)
 */
const resolveUserMaxDevices = async (user) => {
  try {
    const db = mongoose.connection?.db;
    if (!db || !user) return { maxDevices: 1, planName: "Bronze" };

    const subConds = [];
    if (user._id) subConds.push({ userObjectID: user._id });
    if (user.userID) subConds.push({ userID: user.userID });
    if (user.emailId) subConds.push({ emailId: user.emailId.toLowerCase() });

    const userSubFilter = subConds.length
      ? (subConds.length === 1 ? subConds[0] : { $or: subConds })
      : null;

    // Prefer active/trialing subscription first so cancelled/expired records don't shadow an active plan
    let sub = userSubFilter
      ? await db.collection("usersubscriptions").findOne(
          { $and: [userSubFilter, { status: { $in: ["active", "trialing"] } }] },
          { sort: { updatedAt: -1, createdAt: -1 } }
        )
      : null;

    if (!sub && userSubFilter) {
      sub = await db.collection("usersubscriptions").findOne(
        userSubFilter,
        { sort: { updatedAt: -1, createdAt: -1 } }
      );
    }

    let planDoc = null;
    const candidatePlanId = sub?.planId || user.planId;
    const candidatePlanName = sub?.planName || user.planName || user.plan || user.tier;

    if (candidatePlanId) {
      planDoc = await db.collection("plans").findOne({ planId: candidatePlanId });
    }
    if (!planDoc && candidatePlanName) {
      planDoc = await db.collection("plans").findOne({
        $or: [
          { name: new RegExp(`^${String(candidatePlanName).trim()}$`, "i") },
          { tierKey: new RegExp(`^${String(candidatePlanName).trim()}$`, "i") }
        ]
      });
    }
    if (!planDoc) {
      planDoc = await db.collection("plans").findOne(
        { $or: [{ tierKey: "free" }, { tier: 1 }] },
        { sort: { sortOrder: 1 } }
      );
    }

    const maxDevices = Math.max(1, Number(planDoc?.limits?.maxDevices ?? sub?.limitsSnapshot?.maxDevices ?? 1));
    const planName = planDoc?.name || candidatePlanName || "Bronze";
    return { maxDevices, planName };
  } catch (err) {
    console.warn("[Device Limit] Error resolving maxDevices:", err.message);
    return { maxDevices: 1, planName: "Bronze" };
  }
};

/**
 * Revoke a list of sessionIds across LoginLog, RefreshToken, and Redis
 */
const revokeSessionsEverywhere = async (sessionIds = []) => {
  const cleanIds = sessionIds.filter(Boolean).map(String);
  if (cleanIds.length === 0) return;

  await Promise.all([
    LoginLog.updateMany(
      { sessionId: { $in: cleanIds } },
      { $set: { status: "REVOKED", isRevoked: true, revokedAt: new Date() } }
    ).catch(() => {}),
    RefreshToken.updateMany(
      { sessionId: { $in: cleanIds } },
      { $set: { isRevoked: true, revokedAt: new Date() } }
    ).catch(() => {}),
    ...cleanIds.map((sid) => markSessionRevokedInRedis(sid))
  ]);
};

/**
 * Enforce plan maxDevices limit on login.
 * Returns { allowed: true } or sends HTTP 403/400 response and returns { allowed: false }.
 */
const enforceDeviceLimitForLogin = async ({ req, res, user, clientDeviceId }) => {
  const { maxDevices, planName } = await resolveUserMaxDevices(user);
  const { replaceSessionId, logoutAllOtp, deviceOtp } = req.body || {};

  const userMatchOr = [
    ...(user.userID ? [{ userId: user.userID }] : []),
    ...(user._id ? [{ userObjectId: user._id }] : []),
    ...(user.emailId ? [{ emailId: user.emailId.toLowerCase() }] : [])
  ];

  // Auto-expire stale ACTIVE sessions older than the 7-day refresh token window
  const staleCutoff = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  if (userMatchOr.length > 0) {
    await LoginLog.updateMany(
      {
        status: "ACTIVE",
        isRevoked: { $ne: true },
        $and: [
          { $or: userMatchOr },
          {
            $or: [
              { lastActiveAt: { $lt: staleCutoff } },
              { lastActiveAt: { $exists: false }, loginTime: { $lt: staleCutoff } }
            ]
          }
        ]
      },
      { $set: { status: "EXPIRED" } }
    ).catch(() => {});
  }

  const rawActiveLogs = await LoginLog.find({
    $or: userMatchOr,
    deviceId: { $ne: clientDeviceId },
    status: "ACTIVE",
    isRevoked: { $ne: true }
  })
    .sort({ lastActiveAt: -1, loginTime: -1 })
    .lean();

  // Filter out sessions whose RefreshToken is explicitly revoked or expired
  const now = new Date();
  const sessionIds = rawActiveLogs.map((l) => l.sessionId).filter(Boolean);
  const deadSessionSet = new Set();
  if (sessionIds.length > 0) {
    const tokenDocs = await RefreshToken.find(
      { sessionId: { $in: sessionIds } },
      "sessionId isRevoked expiresAt"
    ).lean();
    for (const t of tokenDocs) {
      if (t.isRevoked || (t.expiresAt && new Date(t.expiresAt) < now)) {
        deadSessionSet.add(String(t.sessionId));
      }
    }
    if (deadSessionSet.size > 0) {
      await LoginLog.updateMany(
        { sessionId: { $in: Array.from(deadSessionSet) }, status: "ACTIVE" },
        { $set: { status: "EXPIRED", isRevoked: true, revokedAt: now } }
      ).catch(() => {});
    }
  }

  const activeLogs = rawActiveLogs.filter((l) => !l.sessionId || !deadSessionSet.has(String(l.sessionId)));

  // Deduplicate by deviceId (keep most recent session per distinct device)
  const deviceMap = new Map();
  for (const log of activeLogs) {
    const key = log.deviceId || log.sessionId;
    if (!deviceMap.has(key)) {
      deviceMap.set(key, log);
    }
  }
  const otherDevices = Array.from(deviceMap.values());

  if (otherDevices.length < maxDevices) {
    return { allowed: true };
  }

  // Require & verify Email OTP for either signing out a single device or logging out all devices
  const submittedOtp = String(logoutAllOtp || deviceOtp || "").trim();
  if (submittedOtp !== "" || replaceSessionId) {
    if (!submittedOtp) {
      res.status(400).json({
        success: false,
        code: "DEVICE_OTP_REQUIRED",
        message: "Email OTP verification is required to sign out an active device."
      });
      return { allowed: false };
    }

    // Consume a matching, unexpired code once, including under concurrent logins.
    const consumed = /^\d{6}$/.test(submittedOtp) && await mongoose.connection.db.collection("users").updateOne(
      { _id: user._id, deviceLogoutOtp: hashOtp(submittedOtp), deviceLogoutOtpExpiry: { $gt: new Date() } },
      { $unset: { deviceLogoutOtp: "", deviceLogoutOtpExpiry: "" } }
    );
    if (consumed?.modifiedCount !== 1) {
      res.status(400).json({
        success: false,
        code: "INVALID_DEVICE_OTP",
        message: "Invalid or expired verification OTP. Please check your email and try again."
      });
      return { allowed: false };
    }

    if (replaceSessionId) {
      const targetLog = activeLogs.find((l) => String(l.sessionId) === String(replaceSessionId));
      if (targetLog) {
        const sameDeviceSessionIds = activeLogs
          .filter((l) => (l.deviceId && targetLog.deviceId ? l.deviceId === targetLog.deviceId : l.sessionId === targetLog.sessionId))
          .map((l) => l.sessionId);

        await revokeSessionsEverywhere(sameDeviceSessionIds);
        const remaining = otherDevices.filter((d) => String(d.sessionId) !== String(replaceSessionId) && d.deviceId !== targetLog.deviceId);
        if (remaining.length < maxDevices) {
          return { allowed: true };
        }
        otherDevices.splice(0, otherDevices.length, ...remaining);
      }
    } else {
      await revokeSessionsEverywhere(activeLogs.map((l) => l.sessionId));
      return { allowed: true };
    }
  }

  res.status(403).json({
    success: false,
    code: "DEVICE_LIMIT_REACHED",
    message: `You have reached your ${planName} plan limit of ${maxDevices} active ${maxDevices === 1 ? "device" : "devices"}. Sign out a device or log out all devices via Email OTP.`,
    emailId: user.emailId,
    planName,
    maxDevices,
    activeDevices: otherDevices.map((d) => ({
      sessionId: d.sessionId,
      deviceId: d.deviceId,
      browser: d.browser || "Browser",
      operatingSystem: d.operatingSystem || "Unknown OS",
      deviceType: d.deviceType || "desktop",
      location: d.location || "Unknown Location",
      lastActiveAt: d.lastActiveAt || d.loginTime
    }))
  });
  return { allowed: false };
};

/**
 * POST /api/auth/device-limit/send-otp
 * Sends a 6-digit email OTP before logging out all active devices
 */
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

const getCachedUserProfile = async (userId) => {
  const redis = getRedis();
  if (!isAvailable() || !redis || !userId) return null;
  try {
    const raw = await redis.get(`user:profile:${userId}`);
    return raw ? JSON.parse(raw) : null;
  } catch (_) {
    return null;
  }
};

const setCachedUserProfile = async (userId, userDoc, ttlSeconds = 300) => {
  const redis = getRedis();
  if (!isAvailable() || !redis || !userId || !userDoc) return;
  try {
    const payload = {
      _id: userDoc._id ? String(userDoc._id) : undefined,
      name: userDoc.name || "",
      picture: userDoc.picture || "",
      pictureCrop: userDoc.pictureCrop ?? null,
      emailId: userDoc.emailId || "",
      userID: userDoc.userID || ""
    };
    await redis.set(`user:profile:${userId}`, JSON.stringify(payload), "EX", ttlSeconds);
  } catch (_) {}
};

const purgeCachedUserProfile = async (userId) => {
  const redis = getRedis();
  if (!isAvailable() || !redis || !userId) return;
  try {
    await redis.del(`user:profile:${userId}`);
  } catch (_) {}
};

/**
 * Hash raw Refresh Token using SHA-256 before database storage
 */
const hashToken = (token) => {
  if (!token) return null;
  return crypto.createHash("sha256").update(String(token)).digest("hex");
};

/**
 * Securely store refresh token hash in DB with 7-day TTL index
 */
const storeRefreshTokenInDB = async ({
  user,
  refreshToken,
  jti = null,
  sessionId,
  deviceId,
  deviceInfo,
  ipAddress,
  expiresAt = null,
  req = null
}) => {
  if (!user || !refreshToken) {
    throw new Error("Cannot store refresh token without user and token");
  }
  const tokenHash = hashToken(refreshToken);
  const effectiveExpiresAt = expiresAt || new Date(Date.now() + SESSION_MAX_AGE_MS);

  let resolvedDeviceInfo = deviceInfo;
  let resolvedIp = ipAddress;
  if (req) {
    if (!resolvedIp) resolvedIp = getClientIp(req);
    if (!resolvedDeviceInfo) {
      const userAgent = req.headers["user-agent"] || "";
      const parsed = parseUserAgent(userAgent);
      const b = req.body?.browser || req.headers["x-client-browser"] || parsed.browser || "Browser";
      const os = req.body?.operatingSystem || req.headers["x-client-os"] || parsed.operatingSystem || "OS";
      resolvedDeviceInfo = `${b} on ${os}`;
    }
  }

  return RefreshToken.create({
    userId: user._id,
    userCanonicalId: user.userID || user.userId,
    emailId: (user.emailId || user.email || "").trim().toLowerCase(),
    sessionId: sessionId ? String(sessionId) : undefined,
    familyId: sessionId ? String(sessionId) : undefined,
    jti: jti || undefined,
    tokenHash,
    status: "ACTIVE",
    deviceId: deviceId || undefined,
    deviceInfo: resolvedDeviceInfo || "Desktop / Mobile",
    ipAddress: resolvedIp || undefined,
    isRevoked: false,
    expiresAt: effectiveExpiresAt,
  });
};

/**
 * Hash 6-digit OTP using SHA-256 before database storage
 */
const hashOtp = (otp) => {
  if (!otp) return "";
  return crypto.createHash("sha256").update(String(otp).trim()).digest("hex");
};

// Invalidate only the challenge that failed delivery. A concurrent resend may already have replaced it.
async function deliverSignupCode(emailId, otp, name, expiresAt) {
  try {
    await sendSignupOtpEmail(emailId, otp, name);
  } catch (error) {
    await SignupOtp.updateOne(
      { emailId, otp: hashOtp(otp), expiresAt },
      { $set: { expiresAt: new Date(0) } }
    );
    throw error;
  }
}

async function issuePasswordCode(user, purpose) {
  const otp = crypto.randomInt(100000, 1000000).toString();
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
  const code = hashOtp(otp);
  user.otp = { code, expiresAt };
  await user.save();
  try {
    await sendOtpEmail(user.emailId, otp, purpose);
  } catch (error) {
    await User.updateOne(
      { _id: user._id, "otp.code": code, "otp.expiresAt": expiresAt },
      { $unset: { otp: "" } }
    );
    throw error;
  }
}

/**
 * Constant-time string comparison to prevent timing attacks
 */
const safeCompare = (a, b) => {
  if (!a || !b || typeof a !== "string" || typeof b !== "string") return false;
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
};

/**
 * Check if an IP address is a private, loopback, or internal Docker bridge address
 */
const isPrivateOrLoopbackIp = (ip) => {
  if (!ip) return true;
  const clean = ip.replace(/^::ffff:/, "").trim();
  return (
    clean === "127.0.0.1" ||
    clean === "::1" ||
    clean === "localhost" ||
    clean === "unknown" ||
    clean.startsWith("10.") ||
    clean.startsWith("192.168.") ||
    clean.startsWith("fc00:") ||
    clean.startsWith("fe80:") ||
    /^172\.(1[6-9]|2[0-9]|3[0-1])\./.test(clean)
  );
};

const normalizeIp = (ip) => {
  if (!ip) return "";
  let clean = String(ip).trim();
  if (clean.startsWith("::ffff:")) {
    clean = clean.substring(7);
  }
  if (clean === "::1") {
    clean = "127.0.0.1";
  }
  return clean;
};

const isIPv4 = (ip) => {
  if (!ip || typeof ip !== "string") return false;
  const parts = String(ip).trim().split(".");
  if (parts.length !== 4) return false;
  return parts.every((p) => /^\d{1,3}$/.test(p) && Number(p) >= 0 && Number(p) <= 255);
};

/**
 * Extract client IP address accurately from request across multiple proxy hops.
 * Prioritizes real routable public IPs over internal Docker / loopback IPs.
 */
const getClientIp = (req) => {
  const candidates = [];

  // 1. Explicit client reported IP in header or body
  if (req.headers?.["x-client-ip"]) {
    candidates.push(req.headers["x-client-ip"]);
  }
  if (req.body?.ipAddress) {
    candidates.push(req.body.ipAddress);
  }

  // 2. Cloudflare direct client header
  if (req.headers?.["cf-connecting-ip"]) {
    candidates.push(req.headers["cf-connecting-ip"]);
  }

  // 3. X-Real-IP (set by Nginx / Traefik / Dokploy)
  if (req.headers?.["x-real-ip"]) {
    candidates.push(req.headers["x-real-ip"]);
  }

  // 4. X-Forwarded-For header (can contain a comma-separated list of IPs)
  const xForwardedFor = req.headers?.["x-forwarded-for"];
  if (xForwardedFor) {
    const ips = String(xForwardedFor)
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);
    candidates.push(...ips);
  }

  // 5. Express / socket remote address
  if (req.ip) candidates.push(req.ip);
  if (req.socket?.remoteAddress) candidates.push(req.socket.remoteAddress);

  // Normalize all candidate IPs
  const normalizedList = candidates
    .map(normalizeIp)
    .filter((ip) => Boolean(ip) && ip !== "unknown");

  // 1. Highest priority: public routable IPv4 address
  const publicIpv4 = normalizedList.find((ip) => isIPv4(ip) && !isPrivateOrLoopbackIp(ip));
  if (publicIpv4) {
    return publicIpv4;
  }

  // 2. Secondary priority: any public routable IP
  const publicIp = normalizedList.find((ip) => !isPrivateOrLoopbackIp(ip));
  if (publicIp) {
    return publicIp;
  }

  // 3. Fallback: private IPv4 (e.g. 192.168.x.x, 10.x.x.x, or 127.0.0.1)
  const privateIpv4 = normalizedList.find((ip) => isIPv4(ip));
  if (privateIpv4) {
    return privateIpv4;
  }

  // 4. Default loopback IPv4
  return "127.0.0.1";
};

/**
 * Helper to reliably extract cookies from req.cookies or raw req.headers.cookie
 */
const getCookie = (req, name) => {
  if (req.cookies?.[name]) return req.cookies[name];
  const raw = req.headers?.cookie;
  if (!raw) return null;
  const match = raw.match(new RegExp(`(?:^|;\\s*)${name}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : null;
};

/**
 * Verify Google token directly against Google's OAuth2 endpoints.
 * Supports Google OAuth2 access_token and Google ID token (credential).
 * Ensures email is cryptographically verified by Google before granting access.
 */
const verifyGoogleIdentity = async ({ accessToken, credential }) => {
  try {
    // 1. Verify via Google OAuth2 access token
    if (accessToken) {
      const gRes = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (gRes.ok) {
        const data = await gRes.json();
        if (data?.email && (data.email_verified === true || data.email_verified === "true")) {
          return {
            email: data.email,
            name: data.name || "",
            picture: data.picture || "",
            sub: data.sub,
          };
        }
      }
    }

    // 2. Verify via Google ID token (credential)
    if (credential) {
      const gRes = await fetch(
        `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`
      );
      if (gRes.ok) {
        const data = await gRes.json();
        if (data?.email && (data.email_verified === true || data.email_verified === "true")) {
          return {
            email: data.email,
            name: data.name || "",
            picture: data.picture || "",
            sub: data.sub,
          };
        }
      }
    }

    return null;
  } catch (err) {
    console.error("[Google Verification Error]:", err.message);
    return null;
  }
};


/**
 * Helper to determine if current connection is HTTPS / Secure
 * If the connection is plain HTTP (e.g. preview sslip.io or localhost), cookies must NOT have secure=true
 * otherwise modern browsers will reject and drop the cookie.
 */
const isSecureConnection = (req) => {
  // If connection is explicitly HTTP (not HTTPS), cookies MUST NOT have secure: true,
  // otherwise browsers (Chrome/Firefox/Safari) will drop the cookie immediately.
  const forwardedProto = req?.headers?.["x-forwarded-proto"];
  const origin = req?.headers?.origin;
  const referer = req?.headers?.referer;

  if (forwardedProto === "http" || origin?.startsWith("http:") || referer?.startsWith("http:")) {
    return false;
  }

  // 1. If connection is explicitly HTTPS (via TLS terminating reverse proxy like Nginx, Dokploy/Traefik, Cloudflare)
  if (
    req?.secure ||
    forwardedProto?.includes("https") ||
    origin?.startsWith("https:") ||
    referer?.startsWith("https:")
  ) {
    return true;
  }

  // 2. If configured CLIENT_URL in docker-compose is HTTPS (testing / production environments)
  if (process.env.CLIENT_URL?.startsWith("https:")) {
    return true;
  }

  return false;
};

const DEVICE_COOKIE_MAX_AGE = 365 * 24 * 60 * 60 * 1000; // 1 year

/**
 * Resolves the authoritative client device ID from the server-managed HttpOnly cookie
 * (never trusting client-editable localStorage/headers when assigning a device ID).
 */
const resolveClientDeviceId = (req, browser = "device") => {
  const cookieDeviceId = String(req?.cookies?.flipibook_device_id || "").trim();
  if (cookieDeviceId && /^dev_[a-z0-9_-]{8,64}$/i.test(cookieDeviceId)) {
    return cookieDeviceId;
  }
  const slug = String(browser || "device").toLowerCase().replace(/[^a-z0-9]/g, "") || "device";
  return `dev_${slug}_${crypto.randomBytes(10).toString("hex")}`;
};

/**
 * Helper to securely attach HttpOnly cookies for Access Token and Refresh Token (7 days),
 * an HttpOnly device identifier cookie, and a non-sensitive cookie indicator for client UI routing
 */
const setAuthCookies = (
  res,
  accessToken,
  refreshToken = null,
  req = null,
  user = null,
  deviceId = null,
  absoluteExpiresAt = null
) => {
  const isSecure = isSecureConnection(req);
  const nowMs = Date.now();
  const remainingSessionMs = absoluteExpiresAt
    ? Math.max(1000, new Date(absoluteExpiresAt).getTime() - nowMs)
    : SESSION_MAX_AGE_MS;
  const accessMaxAgeMs = Math.min(ACCESS_TOKEN_TTL_SEC * 1000, remainingSessionMs);

  const baseCookieOptions = {
    httpOnly: true,
    secure: isSecure,
    sameSite: "lax",
    path: "/",
  };

  // 1. HttpOnly Access Token cookie (15m default, capped at absolute session deadline)
  if (accessToken) {
    res.cookie("token", accessToken, { ...baseCookieOptions, maxAge: accessMaxAgeMs });
  }

  // 2. HttpOnly Refresh Token cookie (scoped strictly to /api/auth so it never travels to other services)
  if (refreshToken) {
    res.cookie("refreshToken", refreshToken, {
      ...baseCookieOptions,
      path: "/api/auth",
      maxAge: remainingSessionMs,
    });
  }

  // 2b. HttpOnly persistent device identifier cookie
  const effectiveDeviceId = deviceId || req?.cookies?.flipibook_device_id || null;
  if (effectiveDeviceId) {
    res.cookie("flipibook_device_id", effectiveDeviceId, {
      ...baseCookieOptions,
      maxAge: DEVICE_COOKIE_MAX_AGE,
    });
  }

  // 3. Double-submit CSRF cookie (readable by same-origin JS for X-CSRF-Token header)
  const existingCsrf = req?.cookies?.[CSRF_COOKIE_NAME];
  const csrfValue = existingCsrf && /^[a-f0-9]{32,96}$/i.test(existingCsrf)
    ? existingCsrf
    : generateCsrfToken();
  res.cookie(CSRF_COOKIE_NAME, csrfValue, {
    ...baseCookieOptions,
    httpOnly: false,
    maxAge: remainingSessionMs,
  });

  // 4. Non-sensitive client indicator (zero credentials, zero user IDs)
  res.cookie("flipibook_logged_in", "true", {
    ...baseCookieOptions,
    httpOnly: false,
    maxAge: remainingSessionMs,
  });

  // 5. Non-sensitive client user display info for instant UI hydration without localStorage
  if (user) {
    const safeUserData = {
      name: user.name || "",
      picture: user.picture || "",
      pictureCrop: user.pictureCrop ?? null,
    };
    res.cookie("flipibook_user", encodeURIComponent(JSON.stringify(safeUserData)), {
      ...baseCookieOptions,
      httpOnly: false,
      maxAge: remainingSessionMs,
    });
  }
};

const clearAuthCookies = (res, req = null) => {
  const isSecure = isSecureConnection(req);
  const cookieOpts = {
    httpOnly: true,
    secure: isSecure,
    sameSite: "lax",
    path: "/",
  };
  res.clearCookie("token", cookieOpts);
  res.clearCookie("refreshToken", { ...cookieOpts, path: "/api/auth" });
  res.clearCookie("refreshToken", cookieOpts);
  res.clearCookie(CSRF_COOKIE_NAME, { ...cookieOpts, httpOnly: false });
  res.clearCookie("flipibook_logged_in", { ...cookieOpts, httpOnly: false });
  res.clearCookie("flipibook_user", { ...cookieOpts, httpOnly: false });
};

/**
 * Shared helper to issue a brand-new login session (LoginLog + RefreshToken + RS256 tokens + cookies).
 * Preserves MongoDB ObjectId for _id while generating a distinct cryptographically random UUIDv4 sessionId.
 */
const issueLoginSession = async ({
  req,
  res,
  user,
  loginMethod = "EMAIL_PASSWORD",
  eventType = "SUCCESSFUL_LOGIN",
  ipAddress,
  userAgent,
  browser,
  operatingSystem,
  deviceType,
  location,
  clientDeviceId,
  logErrorTag = "[Login Log Error]",
  deps = {}
}) => {
  const sessionObjectId = new mongoose.Types.ObjectId();
  const sessionId = crypto.randomUUID();
  const now = new Date();
  const absoluteExpiresAt = new Date(now.getTime() + SESSION_MAX_AGE_MS);

  const tokenPayload = {
    userId: user.userID || String(user._id),
    sessionId,
    deviceId: clientDeviceId,
  };

  const signAccessFn = deps.generateToken || generateToken;
  const signRefreshFn = deps.generateRefreshTokenWithMeta || generateRefreshTokenWithMeta;
  const persistFn = deps.persistLoginSessionWithRefresh || persistLoginSessionWithRefresh;

  const token = signAccessFn(tokenPayload, { absoluteExpiresAt });
  const refreshMeta = signRefreshFn(tokenPayload, { absoluteExpiresAt });
  const refreshToken = refreshMeta.token;
  const refreshHash = hashToken(refreshToken);

  const resolvedIp = ipAddress || (req ? getClientIp(req) : "127.0.0.1");
  const resolvedDeviceInfo = `${browser || "Browser"} on ${operatingSystem || "OS"}`;

  // Commit both LoginLog & hashed RefreshToken in one transaction BEFORE setting any auth cookies
  try {
    await persistFn({
      loginLogData: {
        _id: sessionObjectId,
        userId: user.userID || String(user._id),
        userObjectId: user._id,
        emailId: (user.emailId || "").trim().toLowerCase(),
        sessionId,
        deviceId: clientDeviceId,
        ipAddress: resolvedIp,
        userAgent,
        browser,
        operatingSystem,
        deviceType,
        location,
        loginTime: now,
        lastActiveAt: now,
        absoluteExpiresAt,
        currentRefreshJti: refreshMeta.jti,
        currentTokenHash: refreshHash,
        status: "ACTIVE",
        isRevoked: false,
        eventType,
        loginMethod,
      },
      refreshTokenData: {
        userId: user._id,
        userCanonicalId: user.userID || user.userId,
        emailId: (user.emailId || user.email || "").trim().toLowerCase(),
        sessionId,
        familyId: sessionId,
        jti: refreshMeta.jti,
        tokenHash: refreshHash,
        status: "ACTIVE",
        deviceId: clientDeviceId,
        deviceInfo: resolvedDeviceInfo,
        ipAddress: resolvedIp,
        isRevoked: false,
        expiresAt: refreshMeta.expiresAt,
      },
      deps: deps.rotationDeps || {},
    });
  } catch (err) {
    console.error(`${logErrorTag}:`, err.message);
    throw err;
  }

  setAuthCookies(res, token, refreshToken, req, user, clientDeviceId, absoluteExpiresAt);
  return { sessionId, token, refreshToken, absoluteExpiresAt };
};

/**
 * 1. User Signup - Strictly requires email OTP verification
 */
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

    // Clean up pending OTP record
    await SignupOtp.deleteOne({ _id: pendingSignup._id });

    // Capture Device, IP & Create Login Log
    const ipAddress = getClientIp(req);
    const userAgent = req.headers["user-agent"] || "";
    const parsed = parseUserAgent(userAgent);
    const browser = req.body?.browser || parsed.browser;
    const operatingSystem = req.body?.operatingSystem || parsed.operatingSystem;
    const deviceType = req.body?.deviceType || parsed.deviceType;
    const location = resolveLocation(req, ipAddress);
    const clientDeviceId = resolveClientDeviceId(req, browser);

    const { token } = await issueLoginSession({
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
      token,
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
        if (s.sessionId) markSessionRevokedInRedis(s.sessionId);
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
    const verifiedName = googleProfile.name || req.body.name || "";
    const verifiedPicture = googleProfile.picture || req.body.picture || "";

    let user = await User.findOne({ emailId: cleanEmail });
    const isNewUser = !user;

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
        if (s.sessionId) markSessionRevokedInRedis(s.sessionId);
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
    user.password = await bcrypt.hash(password, salt);

    user.otp = {
      code: null,
      expiresAt: null,
    };

    await user.save();

    // Revoke all refresh tokens on password change
    await RefreshToken.updateMany(
      { userId: user._id },
      { $set: { status: "REVOKED", isRevoked: true, revokedAt: new Date(), revokedReason: "PASSWORD_UPDATED" } }
    ).catch(() => {});

    // Revoke any existing active sessions in Redis & DB upon password change/reset
    try {
      const activeSessions = await LoginLog.find({ userObjectId: user._id, status: "ACTIVE" }).select("sessionId");
      for (const s of activeSessions) {
        if (s.sessionId) markSessionRevokedInRedis(s.sessionId);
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
    user.password = await bcrypt.hash(newPassword, salt);

    // Clear OTP
    user.otp = {
      code: null,
      expiresAt: null,
    };

    await user.save();

    // Revoke all refresh tokens on password change
    await RefreshToken.updateMany(
      { userId: user._id },
      { $set: { status: "REVOKED", isRevoked: true, revokedAt: new Date(), revokedReason: "PASSWORD_UPDATED" } }
    ).catch(() => {});

    // Revoke any existing active sessions in Redis & DB upon password change/reset
    try {
      const activeSessions = await LoginLog.find({ userObjectId: user._id, status: "ACTIVE" }).select("sessionId");
      for (const s of activeSessions) {
        if (s.sessionId) markSessionRevokedInRedis(s.sessionId);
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
const getUserIdentityQueries = async (user) => {
  if (!user) return { userQueries: [], dbUser: null, userId: '', emailId: '', userObjectId: null };
  const rawId = user.id || user._id;
  const rawUserId = user.userId || user.userID;
  const rawEmail = (user.emailId || user.email || '').trim().toLowerCase();

  let dbUser = null;
  if (rawId && mongoose.Types.ObjectId.isValid(rawId)) {
    try {
      dbUser = await User.findById(rawId).select('_id userID emailId');
    } catch (_) {}
  }
  if (!dbUser && rawEmail) {
    try {
      dbUser = await User.findOne({ emailId: rawEmail }).select('_id userID emailId');
    } catch (_) {}
  }
  if (!dbUser && rawUserId) {
    try {
      dbUser = await User.findOne({ userID: rawUserId }).select('_id userID emailId');
    } catch (_) {}
  }

  const queries = [];
  const seenUserIds = new Set();
  const seenEmails = new Set();
  const seenObjIds = new Set();

  const addUserId = (uid) => {
    if (uid && !seenUserIds.has(uid)) {
      seenUserIds.add(uid);
      queries.push({ userId: uid });
    }
  };

  const addEmail = (em) => {
    if (em) {
      const lower = em.trim().toLowerCase();
      if (!seenEmails.has(lower)) {
        seenEmails.add(lower);
        queries.push({ emailId: lower });
      }
    }
  };

  const addObjId = (oid) => {
    if (oid && mongoose.Types.ObjectId.isValid(oid)) {
      const s = String(oid);
      if (!seenObjIds.has(s)) {
        seenObjIds.add(s);
        try {
          queries.push({ userObjectId: new mongoose.Types.ObjectId(s) });
        } catch (_) {}
      }
    }
  };

  if (rawUserId) addUserId(rawUserId);
  if (dbUser?.userID) addUserId(dbUser.userID);

  if (rawEmail) addEmail(rawEmail);
  if (dbUser?.emailId) addEmail(dbUser.emailId);

  if (rawId) addObjId(rawId);
  if (dbUser?._id) addObjId(dbUser._id);

  const finalUserId = dbUser?.userID || rawUserId || (rawId ? String(rawId) : null);
  const finalEmailId = dbUser?.emailId?.toLowerCase() || rawEmail;
  const finalUserObjectId = dbUser?._id || (rawId && mongoose.Types.ObjectId.isValid(rawId) ? new mongoose.Types.ObjectId(rawId) : undefined);

  return {
    userQueries: queries,
    dbUser,
    userId: finalUserId,
    emailId: finalEmailId,
    userObjectId: finalUserObjectId,
  };
};

/**
 * 7. Get Login Logs History
 */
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
    const query = userQueries.length > 0 ? { $or: userQueries } : {};

    const logs = await LoginLog.find(query)
      .sort({ loginTime: -1 })
      .limit(Math.min(Math.max(1, Number(limit) || 50), 100))
      .select("-__v");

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

/**
 * Internal Auth Session Status Verification (GET /api/auth/internal/session-status/:sessionId)
 * Protected by HMAC/shared internal secret; queries authoritative MongoDB primary LoginLog.
 */
const checkInternalSessionStatus = async (req, res) => {
  try {
    const expectedSecret = getGatewayInternalSecret();
    const providedSecret = req.headers["x-gateway-internal-secret"];
    if (!expectedSecret || !providedSecret) {
      return res.status(403).json({ success: false, code: "FORBIDDEN", message: "Internal secret required" });
    }
    const bufA = Buffer.from(String(expectedSecret));
    const bufB = Buffer.from(String(providedSecret));
    if (bufA.length !== bufB.length || !crypto.timingSafeEqual(bufA, bufB)) {
      return res.status(403).json({ success: false, code: "FORBIDDEN", message: "Invalid internal secret" });
    }

    const rawSessionId = String(req.params.sessionId || "").trim();
    if (!rawSessionId) {
      return res.status(400).json({ active: false, reason: "MISSING_SESSION_ID" });
    }

    const sessionQuery = mongoose.Types.ObjectId.isValid(rawSessionId)
      ? { $or: [{ sessionId: rawSessionId }, { _id: rawSessionId }] }
      : { sessionId: rawSessionId };

    const sessionDoc = await LoginLog.findOne(sessionQuery)
      .read("primary")
      .select("sessionId status isRevoked absoluteExpiresAt userId userObjectId revokedReason")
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

module.exports = {
  signup,
  sendSignupOtp,
  verifySignupOtp,
  resendSignupOtp,
  login,
  googleLogin,
  forgotPassword,
  resetPassword,
  sendAddPasswordOtp,
  setPasswordWithOtp,
  logout,
  getLoginLogs,
  verifySession,
  refreshSession,
  issueCsrfToken,
  checkInternalSessionStatus,
  getActiveSessions,
  revokeSession,
  revokeOtherSessions,
  getRecentActivities,
  sendDeviceLogoutOtp,
  issueLoginSession,
};