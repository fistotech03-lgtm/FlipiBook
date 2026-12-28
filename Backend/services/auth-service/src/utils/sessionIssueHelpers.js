const { parseUserAgent } = require("./deviceParser");
const crypto = require("crypto");
const mongoose = require("mongoose");
const User = require("../../../../shared/models/User");
const Profile = require("../../../../shared/models/Profile");
const RefreshToken = require("../../../../shared/models/RefreshToken");
const {
  SESSION_MAX_AGE_MS,
  generateToken,
  generateRefreshTokenWithMeta,
} = require("./jwtHelper");
const { persistLoginSessionWithRefresh } = require("../services/sessionRotationService");
const { getClientIp, setAuthCookies } = require("./networkCookieHelpers");
const { hashToken } = require("./otpSecurityHelpers");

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

module.exports = {
  getProfileAvatarColor,
  storeRefreshTokenInDB,
  issueLoginSession,
  getUserIdentityQueries,
};
