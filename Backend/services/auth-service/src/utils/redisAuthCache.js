const { publishSessionRevocation } = require("../services/sessionRotationService");
const { REVOCATION_TTL_SEC } = require("./jwtHelper");
const { getRedis, isAvailable } = require("../../../../shared/redisClient");
const { revokedSessionKey, legacyRevokedSessionKey } = require("../../../../shared/redisKeys");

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

module.exports = {
  isSessionRevokedInRedis,
  markSessionRevokedInRedis,
  getCachedUserProfile,
  setCachedUserProfile,
  purgeCachedUserProfile,
};
