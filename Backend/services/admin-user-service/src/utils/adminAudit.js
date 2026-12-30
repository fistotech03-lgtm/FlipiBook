const AdminAudit = require('../models/AdminAudit');
const { formatAccessToPermissions } = require('../config/adminmodules');
const { resolveClientIp } = require('../../../../shared/utils/attemptLimiter');

const enabledModules = (access) =>
  formatAccessToPermissions(access).filter((module) => module.enabled).map((module) => module.name);

const describeStaff = (staff) => ({
  name: staff.name,
  email: staff.email,
  designation: staff.designation,
  status: staff.status,
  modules: enabledModules(staff.Access)
});

const describeRole = (role) => ({ name: role.Role, modules: enabledModules(role.Access) });

/** Saves one change. With both `before` and `after`, only the fields that differ are kept. */
const recordAudit = async (req, { action, targetType, target, before = null, after = null }) => {
  try {
    const keys = Object.keys(after || before || {});
    const kept = before && after
      ? keys.filter((key) => JSON.stringify(before[key]) !== JSON.stringify(after[key]))
      : keys;
    if (before && after && kept.length === 0) return;
    const pick = (values) => values && Object.fromEntries(kept.map((key) => [key, values[key]]));

    await AdminAudit.create({
      actor: { id: req.admin.id, userId: req.admin.userId, name: req.admin.name },
      action,
      targetType,
      targetId: String(target._id),
      targetName: target.name || target.Role || '',
      before: pick(before),
      after: pick(after),
      ipAddress: resolveClientIp(req)
    });
  } catch (error) {
    // The change itself is already saved, so it is not reported as failed
    console.error(`[AdminAudit] ${action} was not recorded:`, error.message);
  }
};

module.exports = { describeStaff, describeRole, recordAudit };
