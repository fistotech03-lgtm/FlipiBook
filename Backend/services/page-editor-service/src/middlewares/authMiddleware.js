const jwt = require('jsonwebtoken');
const { verifyToken } = require('../utils/jwtHelper');
const User = require('../../../../shared/models/User');
const AdminUser = require('../../../admin-user-service/src/models/AdminUser');

const ADMIN_JWT_SECRET =
  process.env.ADMIN_JWT_SECRET ||
  process.env.JWT_SECRET ||
  'flipibook_admin_hs256_secure_key_2026';

const attachGatewayHeadersToUser = (req) => {
  if (req.headers['x-gateway-authenticated'] !== '1') return false;
  const xUserId = req.headers['x-user-id'];
  const xObjectId = req.headers['x-user-object-id'];
  const xEmail = req.headers['x-user-email'];
  if (!xUserId && !xObjectId && !xEmail) return false;

  req.user = {
    ...(req.user || {}),
    userID: (xUserId && !/^[0-9a-fA-F]{24}$/.test(xUserId)) ? xUserId : req.user?.userID,
    userId: req.user?.userId || xUserId || xObjectId,
    id: req.user?.id || xObjectId,
    _id: req.user?._id || xObjectId,
    emailId: req.user?.emailId || xEmail
  };
  return true;
};

/**
 * Middleware to authenticate requests via HttpOnly cookie, Bearer token, or trusted Gateway headers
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
    attachGatewayHeadersToUser(req);
    return next();
  }

  if (attachGatewayHeadersToUser(req)) {
    return next();
  }

  return res.status(401).json({
    success: false,
    message: 'Authentication required. Please sign in to edit pages.'
  });
};

/**
 * Optional authentication: attaches req.user if valid token or Gateway identity is present, otherwise proceeds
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
  }
  attachGatewayHeadersToUser(req);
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
