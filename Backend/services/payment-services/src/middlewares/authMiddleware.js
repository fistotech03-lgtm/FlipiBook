const mongoose = require('mongoose');
const User = require('../../../../shared/models/User');
const { verifyToken } = require('../utils/jwtHelper');
const { attachTrustedGatewayIdentity } = require('../../../../shared/utils/jwtContract');
const { resolveDirectSession, isSessionRevokedInRedis } = require('../../../../shared/middlewares/createServiceAuthMiddleware');

/**
 * Defense-in-depth user authentication middleware for payment-services:
 * - Trusts API Gateway headers only with valid HMAC signature
 * - Verifies RS256 access tokens (rejects refresh tokens & unsigned/invalid JWTs)
 * - Checks Redis session blacklist
 * - Hydrates canonical userObjectID, userID, emailId from MongoDB Users collection
 */
/**
 * Resolves and hydrates the current authenticated user if a valid token/gateway identity exists.
 * Returns `{ status: 'ok', user }` or `{ status: 'missing' | 'revoked' }`.
 */
const resolvePaymentUser = async (req) => {
  let decoded = null;
  if (attachTrustedGatewayIdentity(req)) {
    decoded = req.user;
  } else {
    const token =
      req.cookies?.token ||
      req.cookies?.accessToken ||
      req.cookies?.access_token ||
      (req.headers.authorization?.startsWith('Bearer ')
        ? req.headers.authorization.split(' ')[1]
        : null);
    const verified = verifyToken(token);
    if (!verified || !verified.sessionId) {
      return { status: 'missing', user: null };
    }
    decoded = await resolveDirectSession(verified);
    if (!decoded) {
      return { status: 'revoked', user: null };
    }
  }

  if (
    !decoded ||
    !decoded.sessionId ||
    (!decoded.userId && !decoded.id && !decoded._id && !decoded.emailId && !decoded.email && !decoded.sub)
  ) {
    return { status: 'missing', user: null };
  }

  if (decoded.sessionId && (await isSessionRevokedInRedis(decoded.sessionId))) {
    return { status: 'revoked', user: null };
  }

  decoded.emailId = (decoded.emailId || decoded.email || '').toString().trim().toLowerCase() || undefined;
  const rawId = decoded.id || decoded._id || null;

  if (!decoded.userId || !decoded.emailId || !rawId) {
    try {
      let dbUser = null;
      if (rawId && mongoose.Types.ObjectId.isValid(rawId)) {
        dbUser = await User.findById(rawId).select('_id userID emailId name').lean();
      } else if (decoded.emailId) {
        dbUser = await User.findOne({ emailId: decoded.emailId }).select('_id userID emailId name').lean();
      } else if (decoded.userId) {
        dbUser = await User.findOne({ userID: decoded.userId }).select('_id userID emailId name').lean();
      }

      if (dbUser) {
        decoded.id = decoded.id || String(dbUser._id);
        decoded.userID = decoded.userID || dbUser.userID || undefined;
        decoded.userId = decoded.userId || dbUser.userID || String(dbUser._id);
        decoded.emailId = decoded.emailId || dbUser.emailId;
        decoded.name = decoded.name || dbUser.name;
      }
    } catch (_) {}
  }

  return { status: 'ok', user: decoded };
};

const authenticateUser = async (req, res, next) => {
  try {
    const resolved = await resolvePaymentUser(req);

    if (resolved.status === 'missing') {
      return res.status(401).json({
        success: false,
        message: 'Authentication required. Please sign in to access payment services.'
      });
    }

    if (resolved.status === 'revoked') {
      return res.status(401).json({
        success: false,
        message: 'Session has been revoked or logged out. Please sign in again.'
      });
    }

    req.user = resolved.user;
    return next();
  } catch (err) {
    console.error('[Payment AuthMiddleware] Error:', err);
    return res.status(500).json({
      success: false,
      message: 'Authentication error in payment service.'
    });
  }
};

/**
 * Optional authentication middleware: attaches `req.user` when signed in,
 * but allows unauthenticated requests to proceed.
 */
const optionalAuthenticateUser = async (req, res, next) => {
  try {
    const resolved = await resolvePaymentUser(req);
    req.user = resolved.status === 'ok' ? resolved.user : null;
    return next();
  } catch (err) {
    console.warn('[Payment OptionalAuthMiddleware] Non-fatal error:', err.message);
    req.user = null;
    return next();
  }
};

module.exports = {
  authenticateUser,
  optionalAuthenticateUser
};
