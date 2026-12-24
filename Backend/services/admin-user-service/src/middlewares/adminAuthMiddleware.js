const User = require('../../../../shared/models/User');
const AdminUser = require('../models/AdminUser');
const { verifyToken } = require('../utils/jwtHelper');
const { verifyAdminSessionToken } = require('../utils/adminSessionHelper');
const { verifyGatewayIdentityHeaders } = require('../../../../shared/utils/securityConfig');

/**
 * Middleware: Verify Admin Access
 * Strictly relies on verified HS256 admin session token, RS256 access token, or HMAC-signed gateway admin identity.
 * Never trusts raw client headers (x-admin-email, x-user-email) or req.query.adminEmail.
 */
const verifyAdmin = async (req, res, next) => {
  try {
    const token =
      req.cookies?.token ||
      req.cookies?.accessToken ||
      (req.headers.authorization?.startsWith('Bearer ')
        ? req.headers.authorization.split(' ')[1]
        : null);

    const gwIdentity = verifyGatewayIdentityHeaders(req.headers);
    const adminSessionToken = req.cookies?.adminSessionToken;
    const adminSessionDecoded = verifyAdminSessionToken(adminSessionToken);

    let decoded =
      adminSessionDecoded ||
      (gwIdentity?.isAdminSession ? gwIdentity : null) ||
      verifyToken(token);

    const email = decoded?.emailId || decoded?.email;
    const tokenUserId = decoded?.userId ? String(decoded.userId).trim() : '';

    if (!email && !tokenUserId) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required: Admin credentials missing or invalid.'
      });
    }

    const cleanEmail = email ? String(email).trim().toLowerCase() : '';
    const staffOr = [];
    if (cleanEmail) staffOr.push({ email: cleanEmail });
    if (tokenUserId) {
      staffOr.push({ userId: tokenUserId.toUpperCase() }, { userId: tokenUserId });
    }

    const [user, adminStaff] = await Promise.all([
      cleanEmail
        ? User.findOne({ $or: [{ emailId: cleanEmail }, { email: cleanEmail }] }).lean()
        : null,
      staffOr.length > 0 ? AdminUser.findOne({ $or: staffOr }).lean() : null
    ]);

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

    // Read again by the permission checks of this same request
    req.adminStaffRecord = adminStaff;

    return next();
  } catch (error) {
    console.error('[AdminAuthMiddleware] Error:', error);
    return res.status(500).json({ success: false, message: 'Internal authorization error' });
  }
};

module.exports = {
  verifyAdmin
};
