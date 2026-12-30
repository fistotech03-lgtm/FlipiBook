const { AdminRole, AdminUser } = require('../models');
const { normalizeAccess } = require('../config/adminmodules');
const { isPrimarySuperAdmin, isSuperAdminStaff } = require('../../../../shared/middlewares/adminAccess');
const { endStaffSessions } = require('../../../../shared/utils/adminSessions');
const { getPasswordError } = require('../../../../shared/utils/adminPassword');
const { nextStaffId } = require('../../../../shared/utils/staffIds');
const { signalAccessChange } = require('../utils/accessSignal');
const { describeStaff, recordAudit } = require('../utils/adminAudit');
const { findRole, findStaffRole, isSameAccess } = require('../utils/adminRoles');
const {
  InputError,
  EMAIL_IN_USE,
  parseName,
  parseEmail,
  parseStatus,
  parseId,
  parseAccess,
  isDuplicateKey,
  handleRoute
} = require('../utils/adminInput');

const SUPER_ADMIN_ROLE_MESSAGE = 'The Super Admin designation cannot be assigned';
const MAX_ID_ATTEMPTS = 5;

const forbidden = (message) => new InputError(message, { status: 403 });

const isOwnAccount = (req, target) => String(req.admin.id) === String(target._id);

const lower = (value) => String(value || '').trim().toLowerCase();

const findStaff = async (req) => {
  const user = await AdminUser.findById(parseId(req.params.id, 'staff'));
  if (!user) throw new InputError('User not found', { status: 404 });
  return user;
};

/** The role chosen in the form. It must exist, and can never be Super Admin. */
const parseRole = async ({ roleId, designation }) => {
  const role = (await findRole(designation)) || (await findRole(roleId));
  if (isSuperAdminStaff({ designation: role?.Role || designation })) throw forbidden(SUPER_ADMIN_ROLE_MESSAGE);
  if (!role) throw new InputError('Select a designation from the Role Access list.', { field: 'designation' });
  return role;
};

const parseFreeEmail = async (value, ownId = null) => {
  const email = parseEmail(value);
  if (isSuperAdminStaff({ email })) throw forbidden('This email is reserved for the Super Admin account');
  const others = await AdminUser.find({ email }).select('_id').lean();
  if (others.some((other) => String(other._id) !== String(ownId))) {
    throw new InputError(EMAIL_IN_USE, { status: 409, field: 'email' });
  }
  return email;
};

/** Permissions sent with the request, or null when there are none. */
const parseRequestedAccess = ({ Access, permissions }) => {
  const list = permissions ?? Access;
  return list === undefined || list === null ? null : parseAccess(list);
};

// GET /api/admin/management-users
const getAdminUsers = handleRoute('getAdminUsers', async (req, res) => {
  const filter = req.admin.isSuperAdmin ? {} : { _id: req.admin.id };
  const [users, roles] = await Promise.all([
    AdminUser.find(filter).sort({ createddate: 1, _id: 1 }).lean(),
    AdminRole.find().lean()
  ]);
  // Older records may hold a role ID as the designation
  const roleNames = new Map(roles.flatMap((role) => [[String(role._id), role.Role], [role.roleId, role.Role]]));

  return res.status(200).json({
    success: true,
    users: users.map((user) => ({
      ...user,
      designation: roleNames.get(String(user.designation || '').trim()) || user.designation,
      isSuperAdmin: isSuperAdminStaff(user)
    }))
  });
});

// Two people can be added at the same moment, so a taken staff ID is tried again with the next number
const createWithStaffId = async (fields) => {
  for (let attempt = 1; ; attempt += 1) {
    const staff = await AdminUser.find({}).select('userId').lean();
    const userId = nextStaffId(fields.designation, staff.map((person) => person.userId));
    try {
      return await AdminUser.create({ ...fields, userId });
    } catch (error) {
      if (!isDuplicateKey(error, 'userId') || attempt >= MAX_ID_ATTEMPTS) throw error;
    }
  }
};

// POST /api/admin/management-users
const createAdminUser = handleRoute('createAdminUser', async (req, res) => {
  const { password, status } = req.body;
  const name = parseName(req.body.name);
  const role = await parseRole(req.body);
  const email = await parseFreeEmail(req.body.email);
  const passwordError = getPasswordError(password);
  if (passwordError) throw new InputError(passwordError, { field: 'password' });

  const roleAccess = normalizeAccess(role.Access);
  const access = parseRequestedAccess(req.body) || roleAccess;
  const user = await createWithStaffId({
    name,
    email,
    password,
    mustChangePassword: true,
    isSuperAdmin: false,
    designation: role.Role,
    roleId: String(role._id),
    status: status === undefined ? 'Active' : parseStatus(status),
    Access: access,
    customAccess: !isSameAccess(access, roleAccess),
    createddate: new Date()
  });

  await recordAudit(req, { action: 'staff.created', targetType: 'staff', target: user, after: describeStaff(user) });
  return res.status(201).json({ success: true, user });
});

/** The fields this request really changes. The form sends unchanged values back as well. */
const readChanges = async (req, user) => {
  const { name, email, designation, roleId, status } = req.body;
  const currentRole = await findStaffRole(user);
  const currentNames = [user.designation, currentRole?.Role].map(lower);

  const changes = {};
  if (name !== undefined && name !== user.name) changes.name = name;
  if (email !== undefined && lower(email) !== lower(user.email)) changes.email = email;
  if (status !== undefined && status !== (user.status || 'Active')) changes.status = status;
  const access = parseRequestedAccess(req.body);
  if (access) changes.access = access;

  const nextRoleName = designation || (roleId && ((await findRole(roleId))?.Role || roleId));
  if (nextRoleName && !currentNames.includes(lower(nextRoleName))) changes.role = { roleId, designation };
  return { changes, currentRole };
};

const refuseUnlessAllowed = (req, user, changes) => {
  if (!req.admin.isSuperAdmin) {
    if (!isOwnAccount(req, user)) throw forbidden('Access denied: cannot modify another user');
    if ('email' in changes || changes.role || 'status' in changes || changes.access) {
      throw forbidden('Access denied: you can change only your own name');
    }
  }
  const isProtected = isPrimarySuperAdmin(user) || isOwnAccount(req, user);
  if (isProtected && (changes.role || 'status' in changes || changes.access)) {
    throw forbidden('Super Admin designation, status and permissions cannot be changed');
  }
};

// PUT /api/admin/management-users/:id
const updateAdminUser = handleRoute('updateAdminUser', async (req, res) => {
  const user = await findStaff(req);
  const { changes, currentRole } = await readChanges(req, user);
  refuseUnlessAllowed(req, user, changes);
  if (req.body.password) {
    throw new InputError('Use Reset password to change a password', { field: 'password' });
  }

  const before = describeStaff(user);
  if ('name' in changes) user.name = parseName(changes.name);
  if ('status' in changes) user.status = parseStatus(changes.status);

  let role = currentRole;
  if (changes.role) {
    role = await parseRole(changes.role);
    user.designation = role.Role;
    user.isSuperAdmin = false;
    user.Access = normalizeAccess(role.Access);
    user.customAccess = false;
  }
  if (role && !isSuperAdminStaff(user)) user.roleId = String(role._id);
  if (changes.access) {
    if (isSuperAdminStaff(user)) throw forbidden('Super Admin permissions cannot be changed');
    user.Access = changes.access;
    user.customAccess = !isSameAccess(changes.access, role?.Access);
  }
  if ('email' in changes) user.email = await parseFreeEmail(changes.email, user._id);

  await user.save({ validateModifiedOnly: true });
  if (changes.role || user.status === 'De-Active') await endStaffSessions(user._id);

  await recordAudit(req, { action: 'staff.updated', targetType: 'staff', target: user, before, after: describeStaff(user) });
  signalAccessChange(res, [user]);
  return res.status(200).json({ success: true, message: 'User updated successfully', user });
});

// PATCH /api/admin/management-users/:id/password
// Super Admin gives another person a temporary password. Own passwords go through /auth/change-password.
const updateAdminUserPassword = handleRoute('updateAdminUserPassword', async (req, res) => {
  const { password } = req.body;
  const passwordError = getPasswordError(password);
  if (passwordError) throw new InputError(passwordError, { field: 'password' });

  const user = await findStaff(req);
  if (isOwnAccount(req, user)) throw forbidden('Use Change password for your own account');
  if (isPrimarySuperAdmin(user)) throw forbidden('Super Admin password cannot be reset by another user');

  user.password = password;
  user.mustChangePassword = true;
  await user.save({ validateModifiedOnly: true });
  await endStaffSessions(user._id);

  await recordAudit(req, { action: 'staff.password_reset', targetType: 'staff', target: user });
  return res.status(200).json({ success: true, message: 'Temporary password set' });
});

// DELETE /api/admin/management-users/:id
const deleteAdminUser = handleRoute('deleteAdminUser', async (req, res) => {
  const user = await findStaff(req);
  if (isPrimarySuperAdmin(user)) throw forbidden('Super Admin account cannot be deleted');
  if (isOwnAccount(req, user)) throw forbidden('You cannot delete your own account');

  await AdminUser.deleteOne({ _id: user._id });
  await endStaffSessions(user._id);

  await recordAudit(req, { action: 'staff.deleted', targetType: 'staff', target: user, before: describeStaff(user) });
  return res.status(200).json({ success: true, message: 'User deleted successfully' });
});

module.exports = {
  getAdminUsers,
  createAdminUser,
  updateAdminUser,
  updateAdminUserPassword,
  deleteAdminUser
};
