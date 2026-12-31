const {
  verifyAccessToken,
  verifyAdminToken,
  attachTrustedGatewayIdentity
} = require('../utils/jwtContract');
const { getRedis, isAvailable } = require('../redisClient');
const { revokedSessionKey, legacyRevokedSessionKey } = require('../redisKeys');

const isSessionRevokedInRedis = async (sessionId) => {
  const redis = getRedis();
  if (!isAvailable() || !redis || !sessionId) return false;
  try {
    const [nsVal, legVal] = await Promise.all([
      redis.get(revokedSessionKey(sessionId)),
      redis.get(legacyRevokedSessionKey(sessionId))
    ]);
    return nsVal === '1' || legVal === '1';
  } catch (_) {
    return false;
  }
};

const extractAccessToken = (req) => {
  return (
    req.cookies?.token ||
    req.cookies?.accessToken ||
    req.cookies?.access_token ||
    (req.headers.authorization?.startsWith('Bearer ')
      ? req.headers.authorization.split(' ')[1]
      : null)
  );
};

// Signed gateway requests have already passed this check. Direct customer
// requests must also have an active session, even when Redis is unavailable.
async function resolveDirectSession(decoded) {
  if (!decoded?.sessionId || !decoded.userId || await isSessionRevokedInRedis(decoded.sessionId)) return null;
  const LoginLog = require('../../services/auth-service/src/models/loginLog');
  const session = await LoginLog.findOne({
    sessionId: decoded.sessionId, userId: decoded.userId, status: 'ACTIVE',
    isRevoked: { $ne: true }, absoluteExpiresAt: { $gt: new Date() }
  }).read('primary').select('userId userObjectId emailId').lean();
  if (!session) return null;
  return { ...decoded, id: String(session.userObjectId || ''), _id: session.userObjectId,
    userID: session.userId, emailId: session.emailId };
}

const createServiceAuthMiddleware = ({
  serviceName = 'FlipiBook Service',
  unauthMessage = null,
  resolveUser = null,
  allowAdminSession = false,
  getAdminSessionFn = null
} = {}) => {
  const parseAuthToken = (req) => {
    const token = extractAccessToken(req);
    return verifyAccessToken(token);
  };

  const authenticateUser = async (req, res, next) => {
    // 1. Trust HMAC-verified API Gateway identity first
    if (attachTrustedGatewayIdentity(req)) {
      if (resolveUser) {
        try {
          await resolveUser(req);
        } catch (_) {}
      }
      return next();
    }

    // 2. Direct RS256 access token verification (rejects refresh tokens & unsigned/invalid JWTs)
    const decoded = parseAuthToken(req);
    if (decoded && decoded.sessionId && (decoded.userId || decoded.id || decoded._id || decoded.emailId || decoded.sub)) {
      const verified = await resolveDirectSession(decoded).catch(() => null);
      if (!verified) {
        return res.status(401).json({
          success: false,
          code: 'SESSION_REVOKED',
          message: 'Session has been revoked or logged out. Please sign in again.'
        });
      }

      req.user = verified;
      if (resolveUser) {
        try {
          await resolveUser(req);
        } catch (_) {}
      }
      return next();
    }

    // 3. Optional verified admin cookie fallback (for services supporting Admin Portal directly)
    if (allowAdminSession) {
      const adminSession = getAdminSessionFn
        ? getAdminSessionFn(req)
        : verifyAdminToken(req.cookies?.adminSessionToken);
      // Gateway admin identities were already accepted in step 1, so this is a direct request
      const { findActiveSession } = require('../utils/adminSessions');
      if (adminSession && (await findActiveSession(adminSession.sessionId).catch(() => null))) {
        req.user = { ...adminSession, isAdminSession: true };
        return next();
      }
    }

    return res.status(401).json({
      success: false,
      code: 'AUTHENTICATION_REQUIRED',
      message: unauthMessage || `Authentication required. Please sign in to access ${serviceName}.`
    });
  };

  const optionalAuth = async (req, res, next) => {
    if (attachTrustedGatewayIdentity(req)) {
      if (resolveUser) {
        try {
          await resolveUser(req);
        } catch (_) {}
      }
      return next();
    }

    const decoded = parseAuthToken(req);
    if (decoded && decoded.sessionId && (decoded.userId || decoded.id || decoded._id || decoded.emailId || decoded.sub)) {
      const verified = await resolveDirectSession(decoded).catch(() => null);
      if (verified) {
        req.user = verified;
        if (resolveUser) {
          try {
            await resolveUser(req);
          } catch (_) {}
        }
      }
    }

    return next();
  };

  return {
    parseAuthToken,
    authenticateUser,
    optionalAuth,
    isSessionRevokedInRedis
  };
};

module.exports = {
  resolveDirectSession,
  createServiceAuthMiddleware,
  isSessionRevokedInRedis,
  extractAccessToken
};
