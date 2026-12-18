const User = require('../../../../shared/models/User');
const AdminUser = require('../models/AdminUser');
const { verifyToken } = require('../utils/jwtHelper');
const { verifyAdminSessionToken } = require('../utils/adminSessionHelper');

/**
 * Middleware: Verify Admin Access
 */
const verifyAdmin = async (req, res, next) => {
  try {
    const token =
      req.cookies?.token ||
      req.cookies?.accessToken ||
      (req.headers.authorization?.startsWith('Bearer ')
        ? req.headers.authorization.split(' ')[1]
        : null);

    // Check for HS256 admin session token in HttpOnly cookies
    const adminSessionToken = req.cookies?.adminSessionToken;
    const adminSessionDecoded = verifyAdminSessionToken(adminSessionToken);

    // Prefer dedicated Admin session cookie over shared `token` cookie (which Frontend user auth also uses on localhost)
    let decoded = adminSessionDecoded || verifyToken(token);
    let email = decoded?.emailId || decoded?.email;
    const tokenUserId = decoded?.userId ? String(decoded.userId).trim() : '';

    // Header fallback (from API gateway or admin-frontend)
    if (!email) {
      email = req.headers['x-user-email'] || req.headers['x-admin-email'] || req.query?.adminEmail;
    }

    if (!email && !tokenUserId) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required: Admin credentials missing.'
      });
    }

    const cleanEmail = email ? String(email).trim().toLowerCase() : '';
    let user = cleanEmail
      ? await User.findOne({ $or: [{ emailId: cleanEmail }, { email: cleanEmail }] })
      : null;

    const staffOr = [];
    if (cleanEmail) staffOr.push({ email: cleanEmail });
    if (tokenUserId) {
      staffOr.push({ userId: tokenUserId.toUpperCase() }, { userId: tokenUserId });
    } else if (email) {
      staffOr.push({ userId: String(email).trim().toUpperCase() }, { userId: String(email).trim() });
    }

    const adminStaff = staffOr.length > 0
      ? await AdminUser.findOne({ $or: staffOr })
      : null;

    if (!user && !adminStaff) {
      return res.status(403).json({
        success: false,
        message: 'Access denied: Admin user not found.'
      });
    }

    if (user && user.role !== 'admin' && user.role !== 'moderator' && user.role !== 'staff' && !user.isAdmin && !adminStaff) {
      return res.status(403).json({
        success: false,
        message: 'Access denied: Administrator privileges required.'
      });
    }

    req.admin = {
      id: adminStaff?._id || user?._id,
      adminStaffId: adminStaff?._id || null,
      userID: adminStaff?.userId || user?.userID || tokenUserId,
      emailId: adminStaff?.email || user?.emailId || cleanEmail,
      name: adminStaff?.name || user?.name || 'Administrator',
      role: adminStaff?.designation || user?.role || 'admin',
      isSuperAdmin: Boolean(adminSessionDecoded?.isSuperAdmin),
      sessionId: adminSessionDecoded?.sessionId || decoded?.sessionId || ''
    };

    next();
  } catch (error) {
    console.error('[AdminAuthMiddleware] Error:', error);
    res.status(500).json({ success: false, message: 'Internal authorization error', error: error.message });
  }
};

module.exports = {
  verifyAdmin
};
