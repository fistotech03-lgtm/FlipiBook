const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const User = require('../../../../shared/models/User');
const RefreshToken = require('../../../../shared/models/RefreshToken');
const AdminUser = require('../../../../shared/models/AdminUser');
const { getRedis, isAvailable } = require('../../../../shared/redisClient');
const { verifyToken } = require('../utils/jwtHelper');

const ADMIN_JWT_SECRET =
  process.env.ADMIN_JWT_SECRET ||
  process.env.JWT_SECRET ||
  'flipibook_admin_hs256_secure_key_2026';

const verifyAdminSessionToken = (token) => {
  if (!token) return null;
  try {
    return jwt.verify(token, ADMIN_JWT_SECRET, { algorithms: ['HS256'] });
  } catch {
    return null;
  }
};

const isSessionRevokedInRedis = async (sessionId) => {
  const redis = getRedis();
  if (!isAvailable() || !redis || !sessionId) return false;
  try {
    const val = await redis.get(`revoked:session:${sessionId}`);
    return val === '1';
  } catch {
    return false;
  }
};

/**
 * Defense-in-depth user authentication middleware matching auth-service parity:
 * - Verifies RS256 token or DB-backed RefreshToken
 * - Checks Redis session blacklist
 * - Supports trusted API Gateway pre-authenticated identity headers
 * - Hydrates canonical userObjectID, userID, emailId from MongoDB Users collection
 */
const authenticateUser = async (req, res, next) => {
  try {
    const token =
      req.cookies?.token ||
      req.cookies?.accessToken ||
      req.cookies?.access_token ||
      (req.headers.authorization?.startsWith('Bearer ')
        ? req.headers.authorization.split(' ')[1]
        : null);
    const refreshToken = req.cookies?.refreshToken;

    let decoded = verifyToken(token);

    if ((!decoded || (!decoded.userId && !decoded.id && !decoded.emailId)) && refreshToken) {
      const decodedRefresh = verifyToken(refreshToken);
      if (decodedRefresh) {
        const tokenHash = crypto.createHash('sha256').update(String(refreshToken)).digest('hex');
        const dbToken = await RefreshToken.findOne({ tokenHash, isRevoked: false }).lean();
        if (dbToken) {
          decoded = decodedRefresh;
        }
      }
    }

    // Trusted internal API Gateway fallback (gateway stripped client spoofs before injecting)
    if (!decoded && req.headers['x-gateway-authenticated'] === '1') {
      const gwEmail = req.headers['x-user-email'];
      const gwId = req.headers['x-user-object-id'] || req.headers['x-user-id'];
      if (gwEmail || gwId) {
        decoded = {
          id: req.headers['x-user-object-id'] || undefined,
          userId: req.headers['x-user-id'] || undefined,
          emailId: gwEmail ? String(gwEmail).trim().toLowerCase() : undefined,
          role: req.headers['x-user-role'] || 'user',
          sessionId: req.headers['x-session-id'] || undefined
        };
      }
    }

    if (!decoded || (!decoded.userId && !decoded.id && !decoded._id && !decoded.emailId && !decoded.email)) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required. Please sign in to access payment services.'
      });
    }

    if (decoded.sessionId && (await isSessionRevokedInRedis(decoded.sessionId))) {
      return res.status(401).json({
        success: false,
        message: 'Session has been revoked or logged out. Please sign in again.'
      });
    }

    // Normalize canonical emailId / userID / MongoDB _id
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

    req.user = decoded;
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

    const adminDecoded = verifyAdminSessionToken(req.cookies?.adminSessionToken);
    const decoded = verifyToken(token) || adminDecoded;
    const cleanEmail = (
      decoded?.emailId ||
      decoded?.email ||
      req.headers['x-user-email'] ||
      req.headers['x-admin-email'] ||
      ''
    )
      .toString()
      .trim()
      .toLowerCase();
    const resolvedUserId = decoded?.userId || decoded?.adminId || decoded?.id || req.headers['x-user-id'] || null;

    if (!decoded && !cleanEmail && !resolvedUserId) {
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
      req.headers['x-gateway-admin'] === '1' ||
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
  requireAdmin
};
