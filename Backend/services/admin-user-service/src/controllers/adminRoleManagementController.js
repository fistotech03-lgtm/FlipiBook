const { AdminRole, AdminUser } = require('../models');
const { isSuperAdminRoleName, isSuperAdminStaff } = require('../../../../shared/middlewares/adminAccess');
const { signalAccessChange } = require('../utils/accessSignal');
const { describeRole, describeStaff, recordAudit } = require('../utils/adminAudit');
const { findRole, findStaffRole, findRoleByName, roleMembers, isSameAccess, generateRoleId } = require('../utils/adminRoles');
const { InputError, parseRoleName, parseId, parseAccess, handleRoute } = require('../utils/adminInput');

const refuseSuperAdminName = (name, message = 'Super Admin role cannot be created or modified') => {
  if (isSuperAdminRoleName(name)) throw new InputError(message, { status: 403 });
};

const loadRole = async (req) => {
  const role = await AdminRole.findOne({ _id: parseId(req.params.id, 'role') }).lean();
  if (!role) throw new InputError('Role not found', { status: 404 });
  refuseSuperAdminName(role.Role);
  return role;
};

const refuseTakenName = async (name, ownId = null) => {
  const existing = await findRoleByName(name);
  if (existing && String(existing._id) !== String(ownId)) {
    throw new InputError(`Role "${existing.Role}" already exists`, { status: 409, field: 'Role' });
  }
};

const listMembers = (role) => AdminUser.find(roleMembers(role)).select('userId email').lean();

// GET /api/admin/roles
const getRoles = handleRoute('getRoles', async (req, res) => {
  if (!req.admin.isSuperAdmin) {
    const own = await findStaffRole(req.adminStaffRecord);
    return res.status(200).json({ success: true, roles: own ? [own] : [] });
  }
  const roles = await AdminRole.find().sort({ createdDate: 1, _id: 1 }).lean();
  return res.status(200).json({ success: true, roles });
});

// POST /api/admin/roles
const createRole = handleRoute('createRole', async (req, res) => {
  const requestedName = req.body.Role || req.body.roleName;
  refuseSuperAdminName(requestedName);
  const name = parseRoleName(requestedName);
  const access = parseAccess(req.body.permissions ?? req.body.Access ?? []);
  await refuseTakenName(name);

  const role = await AdminRole.create({
    roleId: await generateRoleId(),
    Role: name,
    Access: access,
    createdDate: new Date()
  });
  await recordAudit(req, { action: 'role.created', targetType: 'role', target: role, after: describeRole(role) });
  return res.status(201).json({ success: true, role });
});

const updatePersonPermissions = async (req, res, access) => {
  const user = await AdminUser.findById(parseId(req.body.appliedPersonId, 'staff'));
  if (!user) throw new InputError('User not found', { status: 404 });
  if (isSuperAdminStaff(user)) throw new InputError('Super Admin permissions cannot be changed', { status: 403 });

  const role = await findStaffRole(user);
  const before = describeStaff(user);
  user.Access = access;
  user.customAccess = !isSameAccess(access, role?.Access);
  await user.save({ validateModifiedOnly: true });

  await recordAudit(req, {
    action: 'staff.permissions_changed', targetType: 'staff', target: user, before, after: describeStaff(user)
  });
  signalAccessChange(res, [user]);
  return res.status(200).json({ success: true, user });
};

// PUT /api/admin/roles/permissions
// Sets the modules of one person (appliedPersonId), or of a role and everyone who holds it (targetKey)
const updateRolePermissions = handleRoute('updateRolePermissions', async (req, res) => {
  const access = parseAccess(req.body.permissions);
  if (req.body.appliedPersonId) return updatePersonPermissions(req, res, access);

  refuseSuperAdminName(req.body.targetKey, 'Super Admin permissions cannot be changed');
  const role = await findRole(req.body.targetKey);
  if (!role) throw new InputError('Role not found. Create it with "Add Roles" first.', { status: 404 });
  refuseSuperAdminName(role.Role, 'Super Admin permissions cannot be changed');

  if (req.body.overwriteCustom !== true) {
    const custom = await AdminUser.find({ ...roleMembers(role), customAccess: true }).select('name').lean();
    if (custom.length > 0) {
      throw new InputError(
        `This also replaces the custom access of ${custom.map((person) => person.name).join(', ')}.`,
        { status: 409, code: 'CUSTOM_ACCESS_OVERWRITE' }
      );
    }
  }

  await AdminRole.updateOne({ _id: role._id }, { $set: { Access: access } });
  await AdminUser.updateMany(roleMembers(role), {
    $set: { Access: access, customAccess: false, roleId: String(role._id), designation: role.Role }
  });

  const updated = { ...role, Access: access };
  await recordAudit(req, {
    action: 'role.permissions_changed', targetType: 'role', target: role,
    before: describeRole(role), after: describeRole(updated)
  });
  signalAccessChange(res, await listMembers(updated));
  return res.status(200).json({ success: true, role: updated });
});

// PUT /api/admin/roles/:id
const updateRole = handleRoute('updateRole', async (req, res) => {
  const role = await loadRole(req);
  const requestedName = req.body.Role || req.body.roleName;
  refuseSuperAdminName(requestedName);
  const name = parseRoleName(requestedName);
  await refuseTakenName(name, role._id);

  await AdminRole.updateOne({ _id: role._id }, { $set: { Role: name } });
  await AdminUser.updateMany(roleMembers(role), { $set: { designation: name, roleId: String(role._id) } });

  const updated = { ...role, Role: name };
  await recordAudit(req, {
    action: 'role.renamed', targetType: 'role', target: updated,
    before: describeRole(role), after: describeRole(updated)
  });
  signalAccessChange(res, await listMembers(updated));
  return res.status(200).json({ success: true, role: updated });
});

// DELETE /api/admin/roles/:id
const deleteRole = handleRoute('deleteRole', async (req, res) => {
  const role = await loadRole(req);
  const assignedCount = await AdminUser.countDocuments(roleMembers(role));
  if (assignedCount > 0) {
    throw new InputError(`Cannot delete "${role.Role}" while ${assignedCount} user(s) are assigned to it.`, { status: 409 });
  }

  await AdminRole.deleteOne({ _id: role._id });
  await recordAudit(req, { action: 'role.deleted', targetType: 'role', target: role, before: describeRole(role) });
  return res.status(200).json({ success: true, message: 'Role deleted successfully' });
});

module.exports = { getRoles, createRole, updateRole, deleteRole, updateRolePermissions };
