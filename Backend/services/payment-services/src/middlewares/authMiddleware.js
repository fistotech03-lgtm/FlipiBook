const mongoose = require('mongoose');
const User = require('../../../../shared/models/User');
const AdminUser = require('../../../../shared/models/AdminUser');
const { verifyToken } = require('../utils/jwtHelper');
const { verifyAdminToken, attachTrustedGatewayIdentity } = require('../../../../shared/utils/jwtContract');
const { verifyGatewayIdentityHeaders } = require('../../../../shared/utils/securityConfig');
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
    decoded = verifyToken(token);
  }

  if (!decoded || (!decoded.userId && !decoded.id && !decoded._id && !decoded.emailId && !decoded.email && !decoded.sub)) {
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
      decoded = await resolveDirectSession(verifyToken(token));
    }

    if (!decoded || !decoded.sessionId || (!decoded.userId && !decoded.id && !decoded._id && !decoded.emailId && !decoded.email && !decoded.sub)) {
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

/**
 * Admin authorization middleware for privileged payment management routes (e.g. /plans/seed)
 */
const requireAdmin = async (req, res, next) => {
  try {
    const token =
      req.cookies?.token ||
      req.cookies?.accessToken ||
      (req.headers.authorization?.startsWith('Bearer ')
        ? req.headers.authorization.split(' ')[1]
        : null);

    const gwIdentity = verifyGatewayIdentityHeaders(req.headers);
    const adminDecoded = verifyAdminToken(req.cookies?.adminSessionToken);
    const decoded =
      adminDecoded ||
      (gwIdentity?.isAdminSession ? gwIdentity : null) ||
      verifyToken(token);

    const cleanEmail = (decoded?.emailId || decoded?.email || '').toString().trim().toLowerCase();
    const resolvedUserId = decoded?.userId || decoded?.adminId || decoded?.id || null;

    if (!decoded || (!cleanEmail && !resolvedUserId)) {
      return res.status(401).json({
        success: false,
        message: 'Administrator authentication required.'
      });
    }

    const adminOrConds = [];
    if (cleanEmail) adminOrConds.push({ email: cleanEmail });
    if (resolvedUserId) {
      adminOrConds.push({ userId: String(resolvedUserId) });
      if (mongoose.Types.ObjectId.isValid(String(resolvedUserId))) {
        adminOrConds.push({ _id: new mongoose.Types.ObjectId(String(resolvedUserId)) });
      }
    }

    let adminStaff = null;
    if (adminOrConds.length > 0) {
      const adminFilter = adminOrConds.length === 1 ? adminOrConds[0] : { $or: adminOrConds };
      try {
        adminStaff = await AdminUser.findOne(adminFilter).lean();
      } catch (modelErr) {
        if (mongoose.connection?.db) {
          adminStaff = await mongoose.connection.db.collection('adminusers').findOne(adminFilter);
        }
      }
    }

    const user = cleanEmail ? await User.findOne({ emailId: cleanEmail }).select('role isAdmin').lean() : null;
    const hasAdminRole =
      Boolean(adminStaff) ||
      Boolean(adminDecoded) ||
      Boolean(gwIdentity?.isAdminSession) ||
      decoded?.isSuperAdmin === true ||
      decoded?.isAdmin === true ||
      user?.isAdmin === true ||
      ['admin', 'moderator', 'staff', 'superadmin', 'super admin'].includes(
        String(user?.role || decoded?.role || '').toLowerCase()
      );

    if (!hasAdminRole) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: Administrator privileges required.'
      });
    }

    req.admin = {
      emailId: cleanEmail || adminStaff?.email,
      userId: decoded?.userId || adminStaff?.userId,
      role: adminStaff?.designation || user?.role || 'admin'
    };

    return next();
  } catch (err) {
    console.error('[Payment RequireAdmin] Error:', err);
    return res.status(500).json({ success: false, message: 'Admin authorization failed.' });
  }
};

module.exports = {
  authenticateUser,
  optionalAuthenticateUser,
  requireAdmin
};
