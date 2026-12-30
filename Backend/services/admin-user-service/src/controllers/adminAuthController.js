const crypto = require('crypto');
const { AdminUser } = require('../models');
const AdminLog = require('../models/AdminLog');
const { isSuperAdminStaff } = require('../../../../shared/middlewares/adminAccess');
const { isPasswordHash, getPasswordError, simulatePasswordCheck } = require('../../../../shared/utils/adminPassword');
const { ADMIN_SESSION_MS, endStaffSessions } = require('../../../../shared/utils/adminSessions');
const { createAttemptLimiter, resolveClientIp } = require('../../../../shared/utils/attemptLimiter');
const { useSecureCookies } = require('../../../../shared/utils/securityConfig');
const { describeClient } = require('../utils/clientInfo');
const {
  generateAdminSessionId,
  signAdminSessionToken,
  verifyAdminSessionToken
} = require('../utils/adminSessionHelper');
const {
  formatAccessToPermissions,
  getDefaultPermissions
} = require('../config/adminmodules');

const ATTEMPT_WINDOW_MS = 15 * 60 * 1000;
const accountAttempts = createAttemptLimiter({ scope: 'admin-login-account', max: 5, windowMs: ATTEMPT_WINDOW_MS });
const ipAttempts = createAttemptLimiter({ scope: 'admin-login-ip', max: 20, windowMs: ATTEMPT_WINDOW_MS });

const refuseTooManyAttempts = (res, retryAfterSeconds) => {
  const minutes = Math.ceil(retryAfterSeconds / 60);
  res.setHeader('Retry-After', String(retryAfterSeconds));
  return res.status(429).json({
    success: false,
    code: 'TOO_MANY_ATTEMPTS',
    message: `Too many failed sign-in attempts. Please try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`
  });
};

/** Finds staff by the ID or email they typed, with the password loaded. */
const findStaffByLogin = (login) =>
  AdminUser.findOne({
    $or: [{ userId: login.toUpperCase() }, { userId: login }, { email: login.toLowerCase() }]
  }).select('+password');

const isActiveStaff = (staff) => !staff?.status || staff.status.toLowerCase() === 'active';

// The typed ID is not saved for unknown accounts: people sometimes type a password there
const recordFailedLogin = (req, user) =>
  AdminLog.create({
    userId: user?.userId || '',
    ...(user ? { userObjectId: user._id } : {}),
    ...describeClient(req),
    status: 'FAILED',
    eventType: 'FAILED_LOGIN'
  }).catch((error) => console.warn('[Admin Auth] Failed sign-in was not recorded:', error.message));

/**
 * POST /api/admin/auth/login
 * Standalone Admin / Staff Authentication
 */
const adminLogin = async (req, res) => {
  try {
    const { userId, email, emailId, password } = req.body;
    const identifier = String(userId || email || emailId || '').trim();
    const cleanPassword = String(password || '').trim();

    if (!identifier || !cleanPassword) {
      return res.status(400).json({
        success: false,
        message: 'User ID / Email and Password are required.'
      });
    }

    const clientIp = resolveClientIp(req);
    const ipLimit = await ipAttempts.consume(clientIp);
    if (!ipLimit.allowed) return refuseTooManyAttempts(res, ipLimit.retryAfterSeconds);

    const user = await findStaffByLogin(identifier);

    // One count per account, whether its ID or email was typed
    const accountKey = user ? `staff:${user._id}` : `unknown:${identifier.toLowerCase()}`;
    const accountLimit = await accountAttempts.consume(accountKey);
    if (!accountLimit.allowed) return refuseTooManyAttempts(res, accountLimit.retryAfterSeconds);

    const isMatch = user ? await user.comparePassword(cleanPassword) : await simulatePasswordCheck(cleanPassword);
    if (!isMatch || !isActiveStaff(user)) {
      await recordFailedLogin(req, user);
      // Same reply for a wrong ID, a wrong password and an inactive account
      return res.status(401).json({ success: false, message: 'Invalid User ID or Password.' });
    }
    await Promise.all([accountAttempts.reset(accountKey), ipAttempts.refund(clientIp)]);

    // Accounts saved before hashing, or with a password below today's rules, are upgraded here
    if (!isPasswordHash(user.password) || (!user.mustChangePassword && getPasswordError(cleanPassword))) {
      user.password = cleanPassword;
      user.markModified('password'); // same text as before, but it still has to be hashed
      user.mustChangePassword = true;
      await user.save({ validateModifiedOnly: true });
    }

    // Determine if Super Admin
    const isSuper = isSuperAdminStaff(user);

    // Format permissions
    const permissions = isSuper
      ? getDefaultPermissions(true)
      : formatAccessToPermissions(user.Access);

    const sessionId = generateAdminSessionId(user.userId);
    const token = signAdminSessionToken({
      sessionId,
      userId: user.userId,
      email: user.email,
      name: user.name,
      role: isSuper ? 'Super Admin' : (user.designation || 'Staff'),
      isSuperAdmin: isSuper
    });

    const isSecure = useSecureCookies(req);
    const cookieOptions = {
      httpOnly: true,
      secure: isSecure,
      sameSite: 'lax',
      maxAge: ADMIN_SESSION_MS,
      path: '/'
    };

    const incomingDeviceId = String(req.body?.deviceId || req.headers['x-device-id'] || '').trim();
    const deviceId = incomingDeviceId || `dev_${crypto.randomBytes(8).toString('hex')}`;

    const [knownDevice, earlierLogin] = await Promise.all([
      AdminLog.findOne({ userObjectId: user._id, deviceId }).select('_id').lean(),
      AdminLog.findOne({ userObjectId: user._id, status: { $ne: 'FAILED' } }).select('_id').lean()
    ]);

    // Replace an older session on the same device
    await AdminLog.updateMany(
      { userObjectId: user._id, deviceId, status: 'ACTIVE' },
      { $set: { status: 'LOGGED_OUT', logoutTime: new Date() } }
    );
    // Every request is checked against this record, so sign-in fails if it cannot be saved
    await AdminLog.create({
      sessionId,
      userId: user.userId || 'Admin',
      userObjectId: user._id,
      deviceId,
      ...describeClient(req),
      loginTime: new Date(),
      lastActiveTime: new Date(),
      status: 'ACTIVE',
      eventType: earlierLogin && !knownDevice ? 'NEW_DEVICE_LOGIN' : 'SUCCESSFUL_LOGIN'
    });

    res.cookie('token', token, cookieOptions);
    res.cookie('adminSessionToken', token, cookieOptions);

    const adminData = {
      id: user._id,
      userId: user.userId,
      name: user.name,
      email: user.email,
      emailId: user.email,
      designation: user.designation || (isSuper ? 'Super Admin' : 'Staff'),
      role: isSuper ? 'Super Admin' : (user.designation || 'Staff'),
      roleId: user.roleId || '',
      isSuperAdmin: isSuper,
      mustChangePassword: Boolean(user.mustChangePassword),
      status: user.status,
      permissions,
      Access: user.Access
    };

    return res.status(200).json({
      success: true,
      message: 'Login successful',
      deviceId,
      user: adminData
    });
  } catch (error) {
    console.error('[Admin Auth Login Error]:', error);
    return res.status(500).json({
      success: false,
      message: 'Unable to sign in right now. Please try again.'
    });
  }
};

/**
 * POST /api/admin/auth/logout
 */
const adminLogout = async (req, res) => {
  const cookieOpts = {
    httpOnly: true,
    secure: useSecureCookies(req),
    sameSite: 'lax',
    path: '/'
  };
  res.clearCookie('token', cookieOpts);
  res.clearCookie('adminSessionToken', cookieOpts);

  try {
    const decoded = verifyAdminSessionToken(req.cookies?.adminSessionToken || req.cookies?.token);
    if (decoded?.sessionId) {
      await AdminLog.updateMany(
        { sessionId: decoded.sessionId, status: 'ACTIVE' },
        { $set: { status: 'LOGGED_OUT', logoutTime: new Date() } }
      );
    }
    return res.status(200).json({ success: true, message: 'Logged out successfully' });
  } catch (error) {
    console.error('[Admin Logout Error]:', error);
    return res.status(500).json({ success: false, message: 'Unable to end the session on the server.' });
  }
};

/**
 * GET /api/admin/auth/me
 */
const adminMe = async (req, res) => {
  try {
    const staff = req.adminStaffRecord;
    const isSuper = req.admin.isSuperAdmin;
    const role = isSuper ? 'Super Admin' : staff.designation || 'Staff';
    const userPayload = {
      id: staff._id,
      userId: staff.userId,
      name: staff.name || 'Administrator',
      email: staff.email,
      emailId: staff.email,
      designation: staff.designation || role,
      role,
      roleId: staff.roleId || '',
      isSuperAdmin: isSuper,
      mustChangePassword: Boolean(staff.mustChangePassword),
      status: staff.status || 'Active',
      permissions: isSuper ? getDefaultPermissions(true) : formatAccessToPermissions(staff.Access),
      Access: staff.Access || []
    };

    let deviceId = '';
    if (req.admin.sessionId) {
      const sessionLog = await AdminLog.findOne({ sessionId: req.admin.sessionId })
        .select('deviceId')
        .lean()
        .catch(() => null);
      deviceId = sessionLog?.deviceId || '';
    }

    return res.status(200).json({ success: true, deviceId, user: userPayload });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Unable to check your session. Please try again.' });
  }
};

/**
 * POST /api/admin/auth/change-password
 * Signed-in staff replace their own password
 */
const changeOwnPassword = async (req, res) => {
  try {
    const currentPassword = String(req.body?.currentPassword || '').trim();
    const { newPassword } = req.body || {};
    const badRequest = (message) => res.status(400).json({ success: false, message });

    const user = await AdminUser.findById(req.admin.id).select('+password');
    if (!user || !(await user.comparePassword(currentPassword))) {
      return badRequest('Current password is incorrect.');
    }
    const passwordError = getPasswordError(newPassword);
    if (passwordError) return badRequest(passwordError);
    if (newPassword === currentPassword) {
      return badRequest('New password must be different from the current password.');
    }

    user.password = newPassword;
    user.mustChangePassword = false;
    await user.save({ validateModifiedOnly: true });
    await endStaffSessions(user._id, { exceptSessionId: req.admin.sessionId });
    return res.status(200).json({ success: true, message: 'Password changed successfully' });
  } catch (error) {
    console.error('[Admin Change Password Error]:', error);
    return res.status(500).json({ success: false, message: 'Unable to change password. Please try again.' });
  }
};

module.exports = {
  accountAttempts,
  findStaffByLogin,
  isActiveStaff,
  adminLogin,
  adminLogout,
  adminMe,
  changeOwnPassword
};
