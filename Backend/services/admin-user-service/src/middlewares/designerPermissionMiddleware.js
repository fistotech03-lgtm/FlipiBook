const AdminUser = require('../models/AdminUser');
const { formatAccessToPermissions } = require('../config/adminmodules');

const normalizeRoleKey = (val) => String(val || '').toLowerCase().replace(/[\s_-]+/g, '');

const checkSuperAdmin = (reqAdmin, adminStaff) => {
  const userId = String(adminStaff?.userId || reqAdmin?.userID || '').toUpperCase();
  const email = String(adminStaff?.email || reqAdmin?.emailId || '').toLowerCase();
  const designationKey = normalizeRoleKey(adminStaff?.designation || reqAdmin?.role);

  return (
    userId === 'FLIP_ADMIN01' ||
    email === 'adminflipibook2026@gmail.com' ||
    designationKey === 'superadmin'
  );
};

const resolveAdminContext = async (req) => {
  if (!req.admin) {
    return { status: 401, message: 'Authentication required: Admin context missing.' };
  }

  const cleanEmail = String(req.admin.emailId || '').trim().toLowerCase();
  const cleanUserId = String(req.admin.userID || '').trim().toUpperCase();

  const orFilters = [];
  if (cleanEmail) orFilters.push({ email: cleanEmail });
  if (cleanUserId) orFilters.push({ userId: cleanUserId });

  const adminStaff =
    req.adminStaffRecord ||
    (orFilters.length > 0 ? await AdminUser.findOne({ $or: orFilters }).lean() : null);

  if (adminStaff && adminStaff.status && adminStaff.status.toLowerCase() !== 'active') {
    return { status: 403, message: 'Access denied: Admin account is inactive.' };
  }

  const isSuperAdmin = checkSuperAdmin(req.admin, adminStaff);
  req.admin.isSuperAdmin = isSuperAdmin;

  return { adminStaff, isSuperAdmin };
};

/**
 * Middleware factory to enforce module-level permission from `AdminUser.Access`.
 * Super Admins bypass module checks.
 * @param {...string} allowedModules
 */
const requireModuleAccess = (...allowedModules) => {
  const requiredSet = new Set(allowedModules.map((m) => String(m).toLowerCase().trim()));

  return async (req, res, next) => {
    try {
      const ctx = await resolveAdminContext(req);
      if (ctx.status) {
        return res.status(ctx.status).json({
          success: false,
          message: ctx.message
        });
      }

      const { adminStaff, isSuperAdmin } = ctx;
      if (isSuperAdmin) {
        return next();
      }

      if (!adminStaff) {
        // Legacy fallback: allow if authenticated User record explicitly holds admin role
        if (normalizeRoleKey(req.admin.role) === 'admin') {
          return next();
        }
        return res.status(403).json({
          success: false,
          message: 'Access denied: Insufficient permissions for Designer module.'
        });
      }

      const permissions = formatAccessToPermissions(adminStaff.Access);
      const hasAccess = permissions.some(
        (perm) => perm.enabled && requiredSet.has(String(perm.name).toLowerCase().trim())
      );

      if (!hasAccess) {
        return res.status(403).json({
          success: false,
          message: `Access denied: Requires access to ${allowedModules.join(' or ')}.`
        });
      }

      req.admin.permissions = permissions;
      return next();
    } catch (error) {
      console.error('[DesignerPermissionMiddleware] Error:', error);
      return res.status(500).json({
        success: false,
        message: 'Internal permission verification error',
        error: error.message
      });
    }
  };
};

const requireDesignerAccess = requireModuleAccess('Designer', 'Template Management');
const requireReviewerAccess = requireModuleAccess('Template Management');

const requireSuperAdminAccess = async (req, res, next) => {
  try {
    const ctx = await resolveAdminContext(req);
    if (ctx.status) {
      return res.status(ctx.status).json({
        success: false,
        message: ctx.message
      });
    }
    if (!ctx.isSuperAdmin) {
      return res.status(403).json({
        success: false,
        message: 'Access denied: Only Super Admin can perform this action.'
      });
    }
    return next();
  } catch (error) {
    console.error('[DesignerPermissionMiddleware] SuperAdmin check error:', error);
    return res.status(500).json({
      success: false,
      message: 'Internal permission verification error',
      error: error.message
    });
  }
};

module.exports = {
  checkSuperAdmin,
  requireModuleAccess,
  requireDesignerAccess,
  requireReviewerAccess,
  requireSuperAdminAccess
};
