/**
 * Single server-side authority for Admin Portal access, shared by every service.
 * Identity comes only from a verified admin session (never a customer token). The session and
 * staff records are read on each request, so sign-outs, status and module changes apply immediately.
 */
const AdminUser = require('../models/AdminUser');
const { ADMIN_MODULES, formatAccessToPermissions } = require('../utils/adminmodules');
const { findActiveSession, recordActivity } = require('../utils/adminSessions');
const { verifyAdminToken } = require('../utils/jwtContract');
const { verifyGatewayIdentityHeaders } = require('../utils/securityConfig');

const SUPER_ADMIN_USER_ID = 'FLIP_ADMIN01';
const SUPER_ADMIN_EMAIL = 'adminflipibook2026@gmail.com';
const MODULE_NAMES = new Set(ADMIN_MODULES.map((mod) => mod.name));

const lower = (val) => String(val || '').trim().toLowerCase();

const isSuperAdminRoleName = (name) => lower(name).replace(/[\s_-]+/g, '') === 'superadmin';

// Before the data migration a record has no isSuperAdmin value, and its ID, email or designation decides
const hasSuperAdminIdentity = (staff) =>
  lower(staff?.userId) === SUPER_ADMIN_USER_ID.toLowerCase() || lower(staff?.email) === SUPER_ADMIN_EMAIL;

const isSuperAdminStaff = (staff) =>
  typeof staff?.isSuperAdmin === 'boolean'
    ? staff.isSuperAdmin
    : hasSuperAdminIdentity(staff) || isSuperAdminRoleName(staff?.designation);

/** The built-in Super Admin account, which can never be demoted, deactivated or deleted. */
const isPrimarySuperAdmin = (staff) => isSuperAdminStaff(staff) && hasSuperAdminIdentity(staff);

/** Verified admin session (admin cookie or HMAC-signed gateway admin identity), or null. */
const getAdminIdentity = (req) => {
  const session = verifyAdminToken(req.cookies?.adminSessionToken);
  if (session) return session;
  const gateway = verifyGatewayIdentityHeaders(req.headers);
  return gateway?.isAdminSession ? gateway : null;
};

const deny = (status, code, message) => ({ status, body: { success: false, code, message } });

/** The active staff member who owns a session, as { staff, session }, or { denial } explaining why not. */
const findSessionStaff = async (sessionId) => {
  const session = await findActiveSession(sessionId);
  if (!session) {
    return { denial: deny(401, 'ADMIN_SESSION_ENDED', 'Your session has ended. Please sign in again.') };
  }
  const staff = session.userObjectId ? await AdminUser.findById(session.userObjectId).lean() : null;
  if (!staff) {
    return { denial: deny(401, 'ADMIN_ACCOUNT_NOT_FOUND', 'Admin account not found. Please sign in again.') };
  }
  if (staff.status && lower(staff.status) !== 'active') {
    return {
      denial: deny(401, 'ADMIN_ACCOUNT_INACTIVE', 'Your admin account is inactive. Please contact Super Admin.')
    };
  }
  return { staff, session };
};

/** Attaches req.admin and req.adminStaffRecord. Returns a denial, or null when access is allowed. */
const authorizeStaff = async (req) => {
  if (req.adminStaffRecord) return null;

  const identity = getAdminIdentity(req);
  if (!identity) {
    return deny(401, 'ADMIN_AUTH_REQUIRED', 'Authentication required: Admin credentials missing or invalid.');
  }
  const { staff, session, denial } = await findSessionStaff(identity.sessionId);
  if (denial) return denial;
  recordActivity(session);

  const isSuperAdmin = isSuperAdminStaff(staff);
  req.adminStaffRecord = staff;
  req.admin = {
    id: staff._id,
    adminStaffId: staff._id,
    userID: staff.userId,
    userId: staff.userId,
    emailId: staff.email,
    name: staff.name || 'Administrator',
    role: staff.designation || 'Staff',
    isSuperAdmin,
    sessionId: identity.sessionId,
    ...(isSuperAdmin ? {} : { permissions: formatAccessToPermissions(staff.Access) })
  };
  return null;
};

const canAccessModule = (admin, ...modules) =>
  Boolean(admin?.isSuperAdmin) ||
  Boolean(admin?.permissions?.some((perm) => perm.enabled && modules.includes(perm.name)));

const createGuard = (...checks) => async (req, res, next) => {
  try {
    let denial = await authorizeStaff(req);
    for (const check of checks) denial = denial || check(req);
    if (denial) return res.status(denial.status).json(denial.body);
  } catch (error) {
    console.error('[AdminAccess] Permission check failed:', error);
    return res.status(500).json({ success: false, message: 'Internal authorization error' });
  }
  return next();
};

const requireActiveStaff = createGuard();

const requireSuperAdmin = createGuard((req) =>
  req.admin.isSuperAdmin
    ? null
    : deny(403, 'SUPER_ADMIN_REQUIRED', 'Access denied: Only Super Admin can perform this action.')
);

/** Allows Super Admin, or staff with at least one of the given modules switched on. */
const requireModule = (...modules) => {
  const unknown = modules.filter((name) => !MODULE_NAMES.has(name));
  if (modules.length === 0 || unknown.length > 0) {
    throw new Error(`[AdminAccess] Unknown admin module: ${unknown.join(', ') || '(none given)'}`);
  }
  return createGuard((req) =>
    canAccessModule(req.admin, ...modules)
      ? null
      : deny(403, 'MODULE_ACCESS_DENIED', `Access denied: Requires access to ${modules.join(' or ')}.`)
  );
};

/** True when the request carries an active admin session holding one of the modules. */
const hasModuleAccess = async (req, ...modules) =>
  !(await authorizeStaff(req)) && canAccessModule(req.admin, ...modules);

module.exports = {
  isSuperAdminRoleName,
  isPrimarySuperAdmin,
  isSuperAdminStaff,
  findSessionStaff,
  requireActiveStaff,
  requireSuperAdmin,
  requireModule,
  hasModuleAccess
};
