const { createServiceAuthMiddleware } = require('../../../../shared/middlewares/createServiceAuthMiddleware');
const { verifyAccessToken, verifyAdminToken, attachTrustedGatewayIdentity } = require('../../../../shared/utils/jwtContract');
const User = require('../../../../shared/models/User');
const AdminUser = require('../../../../shared/models/AdminUser');

const { authenticateUser, optionalAuth } = createServiceAuthMiddleware({
  serviceName: '3D Editor',
  unauthMessage: 'Authentication required. Please sign in to access 3D Editor.'
});

const authenticateAdmin = async (req, res, next) => {
  try {
    let decoded = null;
    if (attachTrustedGatewayIdentity(req) && req.user?.isAdminSession) {
      decoded = req.user;
    }

    const adminDecoded = verifyAdminToken(req.cookies?.adminSessionToken);
    if (!decoded && adminDecoded) {
      decoded = adminDecoded;
    }

    if (!decoded) {
      const token =
        req.cookies?.token ||
        req.cookies?.accessToken ||
        (req.headers.authorization?.startsWith('Bearer ')
          ? req.headers.authorization.split(' ')[1]
          : null);
      decoded = verifyAccessToken(token);
    }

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
