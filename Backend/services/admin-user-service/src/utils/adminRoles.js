const { AdminRole } = require('../models');
const Counter = require('../../../../shared/models/Counter');
const { formatAccessToPermissions } = require('../config/adminmodules');
const { formatRoleId, highestRoleNumber, ROLE_ID_COUNTER } = require('../../../../shared/utils/staffIds');

const exactly = (value) => new RegExp(`^${String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i');

const findRoleByName = async (name) => {
  const clean = String(name || '').trim();
  return clean ? AdminRole.findOne({ Role: exactly(clean) }).lean() : null;
};

/** The role a request points at, by database ID or by name in any letter case. */
const findRole = async (idOrName) => {
  const value = String(idOrName || '').trim();
  const byId = /^[0-9a-f]{24}$/i.test(value) ? await AdminRole.findOne({ _id: value }).lean() : null;
  return byId || findRoleByName(value);
};

/** The role a staff member holds now, or null. */
const findStaffRole = async ({ roleId, designation }) =>
  (roleId && (await findRole(roleId))) || findRole(designation);

/** Staff holding a role. Older records may hold only its name, or its ID as the designation. */
const roleMembers = (role) => ({
  isSuperAdmin: { $ne: true },
  $or: [{ roleId: String(role._id) }, { designation: exactly(role.Role) }, { designation: String(role._id) }]
});

const isSameAccess = (a, b) => {
  const flags = (access) => formatAccessToPermissions(access).map((module) => module.enabled).join();
  return flags(a) === flags(b);
};

/** A role ID that has never been used, even when roles were deleted. */
const generateRoleId = async () => {
  const roles = await AdminRole.find().lean();
  const highest = highestRoleNumber(roles.map((role) => role.roleId));
  await Counter.updateOne({ _id: ROLE_ID_COUNTER }, { $max: { seq: highest } }, { upsert: true });
  const counter = await Counter.findOneAndUpdate(
    { _id: ROLE_ID_COUNTER },
    { $inc: { seq: 1 } },
    { returnDocument: 'after' }
  );
  return formatRoleId(counter.seq);
};

module.exports = { findRole, findStaffRole, findRoleByName, roleMembers, isSameAccess, generateRoleId };
