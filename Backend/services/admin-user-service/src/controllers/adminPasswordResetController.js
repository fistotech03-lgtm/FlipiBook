const crypto = require('crypto');
const { AdminUser } = require('../models');
const AdminPasswordReset = require('../models/AdminPasswordReset');
const { accountAttempts, findStaffByLogin, isActiveStaff } = require('./adminAuthController');
const { InputError, handleRoute } = require('../utils/adminInput');
const { recordAudit } = require('../utils/adminAudit');
const { sendEmail } = require('../../../../shared/emailClient');
const { getPasswordError } = require('../../../../shared/utils/adminPassword');
const { endStaffSessions } = require('../../../../shared/utils/adminSessions');
const { createAttemptLimiter, resolveClientIp } = require('../../../../shared/utils/attemptLimiter');
const { getAdminJwtSecret } = require('../../../../shared/utils/securityConfig');

const MINUTE = 60 * 1000;
const CODE_LIFETIME_MS = 10 * MINUTE;
const MAX_CODE_ATTEMPTS = 5;

const requestsByIp = createAttemptLimiter({ scope: 'admin-reset-ip', max: 10, windowMs: 15 * MINUTE });
const requestsByLogin = createAttemptLimiter({ scope: 'admin-reset-login', max: 3, windowMs: 15 * MINUTE });
const codesByStaff = createAttemptLimiter({ scope: 'admin-reset-staff', max: 5, windowMs: 60 * MINUTE });
const guessesByIp = createAttemptLimiter({ scope: 'admin-reset-guess-ip', max: 20, windowMs: 15 * MINUTE });

const refuseWhenOver = async (res, limiter, key) => {
  const { allowed, retryAfterSeconds } = await limiter.consume(key);
  if (allowed) return;
  const minutes = Math.ceil(retryAfterSeconds / 60);
  res.setHeader('Retry-After', String(retryAfterSeconds));
  throw new InputError(`Too many attempts. Please try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`, {
    status: 429,
    code: 'TOO_MANY_ATTEMPTS'
  });
};

const parseLogin = (value) => {
  const login = typeof value === 'string' ? value.trim() : '';
  if (!login || login.length > 254) throw new InputError('Enter your User ID or email.', { field: 'userId' });
  return login;
};

// Keyed, so a copy of the database is not enough to work out a six-digit code
const hashCode = (staffId, code) =>
  crypto.createHmac('sha256', getAdminJwtSecret({ required: true })).update(`reset:${staffId}:${code}`).digest('hex');

const isSameHash = (a, b) => crypto.timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));

const sendCode = async (staff) => {
  const code = String(crypto.randomInt(100000, 1000000));
  await AdminPasswordReset.findOneAndUpdate(
    { staffId: staff._id },
    { $set: { codeHash: hashCode(staff._id, code), attempts: 0, expiresAt: new Date(Date.now() + CODE_LIFETIME_MS) } },
    { upsert: true }
  );
  await sendEmail('admin', { type: 'admin-password-reset', to: staff.email, otp: code });
};

const sendCodeToLogin = async (login) => {
  const staff = await findStaffByLogin(login);
  if (!staff?.email || !isActiveStaff(staff)) return;
  if ((await codesByStaff.consume(String(staff._id))).allowed) await sendCode(staff);
};

// POST /api/admin/auth/forgot-password
const forgotPassword = handleRoute('forgotPassword', async (req, res) => {
  const login = parseLogin(req.body?.userId);
  await refuseWhenOver(res, requestsByIp, resolveClientIp(req));
  await refuseWhenOver(res, requestsByLogin, login);

  // Not awaited: the reply and its timing must not show whether the account exists
  sendCodeToLogin(login).catch((error) => console.error('[Admin Password Reset] Code was not sent:', error.message));
  return res.status(200).json({
    success: true,
    message: 'If this account exists, a 6-digit code has been sent to its email. It is valid for 10 minutes.'
  });
});

/** Uses up one attempt, then the code itself. Two requests can never both succeed with one code. */
const useCode = async (staff, code) => {
  const reset = await AdminPasswordReset.findOneAndUpdate(
    { staffId: staff._id, expiresAt: { $gt: new Date() }, attempts: { $lt: MAX_CODE_ATTEMPTS } },
    { $inc: { attempts: 1 } }
  );
  if (!reset || !isSameHash(reset.codeHash, hashCode(staff._id, code))) return false;
  const { deletedCount } = await AdminPasswordReset.deleteOne({ staffId: staff._id, codeHash: reset.codeHash });
  return deletedCount === 1;
};

const readNewPassword = (body) => {
  const code = typeof body?.code === 'string' ? body.code.trim() : '';
  if (!/^\d{6}$/.test(code)) throw new InputError('Enter the 6-digit code from the email.', { field: 'code' });
  const passwordError = getPasswordError(body.newPassword);
  if (passwordError) throw new InputError(passwordError, { field: 'newPassword' });
  return { code, newPassword: body.newPassword };
};

const refuseCode = () => {
  throw new InputError('This code is wrong or has expired. Check it, or request a new one.', { field: 'code' });
};

const saveNewPassword = async (staff, newPassword, sessionOptions) => {
  staff.password = newPassword;
  staff.markModified('password');
  staff.mustChangePassword = false;
  await staff.save({ validateModifiedOnly: true });
  await endStaffSessions(staff._id, sessionOptions);
};

// POST /api/admin/auth/reset-password
const resetPassword = handleRoute('resetPassword', async (req, res) => {
  const login = parseLogin(req.body?.userId);
  const { code, newPassword } = readNewPassword(req.body);
  await refuseWhenOver(res, guessesByIp, resolveClientIp(req));

  const staff = await findStaffByLogin(login);
  if (!staff || !isActiveStaff(staff) || !(await useCode(staff, code))) refuseCode();

  await saveNewPassword(staff, newPassword);
  await accountAttempts.reset(`staff:${staff._id}`); // earlier wrong passwords no longer block sign-in

  req.admin = { id: staff._id, userId: staff.userId, name: staff.name };
  await recordAudit(req, { action: 'staff.password_reset_by_email', targetType: 'staff', target: staff });
  return res.status(200).json({ success: true, message: 'Password changed. Sign in with your new password.' });
});

// POST /api/admin/auth/password-code
// Signed-in staff get a code at their own email. Unlike above, a failure is reported.
const sendOwnCode = handleRoute('sendOwnCode', async (req, res) => {
  const staff = req.adminStaffRecord;
  if (!staff.email) throw new InputError('Your account has no email. Please contact Super Admin.');
  await refuseWhenOver(res, codesByStaff, String(staff._id));
  try {
    await sendCode(staff);
  } catch (error) {
    console.error('[Admin Password Code] Code was not sent:', error.message);
    throw new InputError('The code could not be sent. Please try again later.', { status: 502 });
  }
  return res.status(200).json({ success: true, message: 'A 6-digit code was sent to your email.' });
});

// POST /api/admin/auth/change-password-with-code
const changeOwnPasswordWithCode = handleRoute('changeOwnPasswordWithCode', async (req, res) => {
  const { code, newPassword } = readNewPassword(req.body);
  await refuseWhenOver(res, guessesByIp, resolveClientIp(req));
  if (!(await useCode(req.adminStaffRecord, code))) refuseCode();

  const staff = await AdminUser.findById(req.admin.id).select('+password');
  await saveNewPassword(staff, newPassword, { exceptSessionId: req.admin.sessionId });
  return res.status(200).json({ success: true, message: 'Password changed successfully' });
});

module.exports = { forgotPassword, resetPassword, sendOwnCode, changeOwnPasswordWithCode };
