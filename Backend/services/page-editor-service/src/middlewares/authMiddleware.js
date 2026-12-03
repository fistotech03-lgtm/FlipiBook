const jwt = require('jsonwebtoken');
const { verifyToken } = require('../utils/jwtHelper');
const { resolveAuthUser } = require('../utils/userHelper');
const User = require('../../../../shared/models/User');
const AdminUser = require('../../../admin-user-service/src/models/AdminUser');

const ADMIN_JWT_SECRET =
  process.env.ADMIN_JWT_SECRET ||
  process.env.JWT_SECRET ||
  'flipibook_admin_hs256_secure_key_2026';

/**
 * Middleware to authenticate requests via HttpOnly cookie or Bearer token
 * Strictly enforces authentication first before allowing page editor operations.
 */
const authenticateUser = async (req, res, next) => {
  const token =
    req.cookies?.token ||
    (req.headers.authorization?.startsWith('Bearer ')
      ? req.headers.authorization.split(' ')[1]
      : null);
  const refreshToken = req.cookies?.refreshToken;

  let decoded = verifyToken(token);

  // If access token is expired or missing, check refresh token
  if ((!decoded || (!decoded.userId && !decoded.id && !decoded.emailId)) && refreshToken) {
    decoded = verifyToken(refreshToken);
  }

  if (decoded && (decoded.userId || decoded.id || decoded.emailId)) {
    req.user = decoded;
    try {
      await resolveAuthUser(req);
    } catch (_) {}
    return next();
  }

  return res.status(401).json({
    success: false,
    message: 'Authentication required. Please sign in to edit pages.'
  });
};

/**
 * Optional authentication: attaches req.user if valid token present, otherwise proceeds
 */
const optionalAuth = async (req, res, next) => {
  const token =
    req.cookies?.token ||
    (req.headers.authorization?.startsWith('Bearer ')
      ? req.headers.authorization.split(' ')[1]
      : null);
  const refreshToken = req.cookies?.refreshToken;

  let decoded = verifyToken(token);
  if ((!decoded || (!decoded.userId && !decoded.id && !decoded.emailId)) && refreshToken) {
    decoded = verifyToken(refreshToken);
  }

  if (decoded && (decoded.userId || decoded.id || decoded.emailId)) {
    req.user = decoded;
    try {
      await resolveAuthUser(req);
    } catch (_) {}
  }
  next();
};

/**
 * Middleware: Verify Admin Access (supports adminSessionToken HS256 cookie or admin user JWT)
 */
const authenticateAdmin = async (req, res, next) => {
  try {
    const adminSessionToken = req.cookies?.adminSessionToken;
    let adminDecoded = null;
    if (adminSessionToken) {
      try {
        adminDecoded = jwt.verify(adminSessionToken, ADMIN_JWT_SECRET, { algorithms: ['HS256'] });
      } catch (_) {
        adminDecoded = null;
      }
    }

    const token =
      req.cookies?.token ||
      req.cookies?.accessToken ||
      (req.headers.authorization?.startsWith('Bearer ')
        ? req.headers.authorization.split(' ')[1]
        : null);
    const decoded = verifyToken(token) || adminDecoded;

    if (!decoded) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required: Admin credentials missing or expired.'
      });
    }

    const email = String(decoded.emailId || decoded.email || '').trim().toLowerCase();
    if (!email) {
      return res.status(401).json({ success: false, message: 'Invalid admin token.' });
    }

    const [user, adminStaff] = await Promise.all([
      User.findOne({ $or: [{ emailId: email }, { email }] }).lean(),
      AdminUser.findOne({ $or: [{ email }, { userId: decoded.userId || email }] }).lean()
    ]);

    const hasAdminRole =
      Boolean(adminStaff) ||
      Boolean(user && (user.isAdmin || ['admin', 'moderator', 'staff'].includes(user.role)));

    if (!hasAdminRole) {
      return res.status(403).json({
        success: false,
        message: 'Access denied: Administrator privileges required.'
      });
    }

    req.admin = decoded;
    return next();
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Admin authentication error' });
  }
};

module.exports = {
  authenticateUser,
  optionalAuth,
  authenticateAdmin
};
