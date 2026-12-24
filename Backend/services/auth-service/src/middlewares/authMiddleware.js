const mongoose = require('mongoose');
const User = require('../../../../shared/models/User');
const LoginLog = require('../models/loginLog');
const { verifyAccessToken } = require('../utils/jwtHelper');
const { getRedis, isAvailable } = require('../../../../shared/redisClient');
const { revokedSessionKey, legacyRevokedSessionKey } = require('../../../../shared/redisKeys');
const { attachTrustedGatewayIdentity } = require('../../../../shared/utils/jwtContract');

/**
 * Check if a session has been blacklisted / revoked in Redis
 */
const isSessionRevokedInRedis = async (sessionId) => {
  const redis = getRedis();
  if (!isAvailable() || !redis || !sessionId) return false;
  try {
    const [nsVal, legVal] = await Promise.all([
      redis.get(revokedSessionKey(sessionId)),
      redis.get(legacyRevokedSessionKey(sessionId)),
    ]);
    return nsVal === '1' || legVal === '1';
  } catch (_) {
    return false;
  }
};

/**
 * Middleware to authenticate protected auth-service requests via:
 * 1) Verified HMAC-signed gateway identity headers, OR
 * 2) Direct RS256 access JWT + authoritative LoginLog session verification.
 * Never trusts refresh tokens, decoded JWT claims, or unverified x-user-* headers.
 */
const authenticateUser = async (req, res, next) => {
  try {
    // 1. Trust HMAC-verified gateway context only when gateway signature is valid
    if (attachTrustedGatewayIdentity(req)) {
      return next();
    }

    // 2. Direct / local RS256 access token check
    const token =
      req.cookies?.token ||
      req.cookies?.accessToken ||
      req.cookies?.access_token ||
      (req.headers.authorization?.startsWith('Bearer ')
        ? req.headers.authorization.split(' ')[1]
        : null);

    if (!token) {
      return res.status(401).json({
        success: false,
        code: 'AUTHENTICATION_REQUIRED',
        message: 'Authentication required. Please sign in.'
      });
    }

    const decoded = verifyAccessToken(token);
    if (!decoded || (!decoded.userId && !decoded.id && !decoded.sub) || !decoded.sessionId) {
      return res.status(401).json({
        success: false,
        code: 'INVALID_ACCESS_TOKEN',
        message: 'Access token invalid or expired. Please refresh or sign in again.'
      });
    }

    const sessionIdStr = String(decoded.sessionId);

    // 3. Redis revocation marker check
    if (await isSessionRevokedInRedis(sessionIdStr)) {
      return res.status(401).json({
        success: false,
        code: 'SESSION_REVOKED',
        message: 'Session has been revoked or logged out. Please sign in again.'
      });
    }

    // 4. Authoritative MongoDB primary check (never bypass revocation if Redis misses)
    let sessionDoc;
    try {
      const sessionQuery = mongoose.Types.ObjectId.isValid(sessionIdStr)
        ? { $or: [{ sessionId: sessionIdStr }, { _id: sessionIdStr }] }
        : { sessionId: sessionIdStr };
      sessionDoc = await LoginLog.findOne(sessionQuery)
        .read('primary')
        .select('status isRevoked absoluteExpiresAt')
        .lean();
    } catch (dbErr) {
      console.error('[Auth Middleware] Session store unavailable:', dbErr.message);
      return res.status(503).json({
        success: false,
        code: 'SESSION_STORE_UNAVAILABLE',
        message: 'Authentication store temporarily unavailable. Please retry.'
      });
    }

    if (
      !sessionDoc ||
      sessionDoc.status !== 'ACTIVE' ||
      sessionDoc.isRevoked === true ||
      (sessionDoc.absoluteExpiresAt && new Date(sessionDoc.absoluteExpiresAt) <= new Date())
    ) {
      return res.status(401).json({
        success: false,
        code: 'SESSION_REVOKED',
        message: 'Session has expired or been revoked. Please sign in again.'
      });
    }

    // 5. Hydrate canonical userId & emailId if absent
    if (!decoded.userId || !decoded.emailId) {
      const rawId = decoded.id || decoded._id || decoded.sub;
      let dbUser = null;
      if (rawId && mongoose.Types.ObjectId.isValid(rawId)) {
        dbUser = await User.findById(rawId).select('_id userID emailId isActive isDeleted').lean();
      } else if (decoded.emailId) {
        dbUser = await User.findOne({ emailId: String(decoded.emailId).toLowerCase() })
          .select('_id userID emailId isActive isDeleted')
          .lean();
      } else if (decoded.userId) {
        dbUser = await User.findOne({ userID: decoded.userId })
          .select('_id userID emailId isActive isDeleted')
          .lean();
      }
      if (!dbUser || dbUser.isDeleted || dbUser.isActive === false) {
        return res.status(401).json({
          success: false,
          code: 'ACCOUNT_DISABLED',
          message: 'Account is inactive or no longer exists.'
        });
      }
      decoded.userId = decoded.userId || dbUser.userID || String(dbUser._id);
      decoded.emailId = decoded.emailId || dbUser.emailId;
      decoded.id = decoded.id || dbUser._id;
    }

    req.user = decoded;
    return next();
  } catch (err) {
    console.error('[Auth Middleware Error]:', err);
    return res.status(500).json({
      success: false,
      message: 'Authentication error in authMiddleware'
    });
  }
};

module.exports = { authenticateUser };
