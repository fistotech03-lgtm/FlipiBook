const mongoose = require('mongoose');
const { AdminRole, AdminUser } = require('../models');
const {
  formatPermissionsToAccess,
  buildAdminUserQuery
} = require('./adminUserController');

// ── ADMIN ROLES & PERMISSIONS CONTROLLER ──────────────────────────────────────

// GET /api/admin/roles
const getRoles = async (req, res) => {
  try {
    const roles = await AdminRole.find().sort({ createdAt: 1 }).lean();
    return res.status(200).json({ success: true, roles });
  } catch (err) {
    console.error('[getRoles error]:', err);
    return res.status(500).json({ success: false, message: err.message });
  }
};

// POST /api/admin/roles
const createRole = async (req, res) => {
  try {
    const { Role, roleName, roleId } = req.body;
    const targetRole = (Role || roleName || '').trim();
    if (!targetRole) {
      return res.status(400).json({ success: false, message: 'Role Name is required' });
    }

    // Auto-generate unique roleId (e.g. R_ID01, R_ID02) if not passed
    let effectiveRoleId = (roleId || '').trim();
    if (!effectiveRoleId) {
      const count = await AdminRole.countDocuments();
      effectiveRoleId = `R_ID${String(count + 1).padStart(2, '0')}`;
    }

    const newRole = await AdminRole.create({
      roleId: effectiveRoleId,
      Role: targetRole,
      createdDate: new Date()
    });

    return res.status(201).json({ success: true, role: newRole });
  } catch (err) {
    console.error('[createRole error]:', err);
    return res.status(500).json({ success: false, message: err.message });
  }
};

// PUT /api/admin/roles/permissions
// Update permissions for a role or specific user
const updateRolePermissions = async (req, res) => {
  try {
    const { targetKey, permissions, applyTo, appliedPersonId, appliedPersonName } = req.body;
    if (!targetKey) {
      return res.status(400).json({ success: false, message: 'Target key is required' });
    }

    const accessList = formatPermissionsToAccess(permissions);

    // Identify if the target refers to super_admin
    const isSuperAdminTarget =
      String(targetKey).toLowerCase() === 'super_admin' ||
      String(targetKey).toLowerCase() === 'super admin' ||
      String(targetKey).toLowerCase() === 'admin' ||
      String(targetKey).toLowerCase() === 'super administrator' ||
      String(targetKey).toLowerCase() === 'fist-o' ||
      String(applyTo || '').toLowerCase() === 'super_admin' ||
      String(applyTo || '').toLowerCase() === 'super admin' ||
      String(applyTo || '').toLowerCase() === 'admin' ||
      String(applyTo || '').toLowerCase() === 'fist-o' ||
      String(applyTo || '').toLowerCase() === 'super administrator' ||
      String(appliedPersonName || '').toLowerCase() === 'super_admin' ||
      String(appliedPersonName || '').toLowerCase() === 'fist-o';

    if (isSuperAdminTarget) {
      // Also update or ensure super_admin entry exists in AdminRole
      await AdminRole.findOneAndUpdate(
        { Role: 'super_admin' },
        {
          $set: {
            Role: 'super_admin',
            createdDate: new Date()
          }
        },
        { upsert: true, new: true }
      ).catch(() => { });

      const adminUser = await AdminUser.findOne({
        $or: [
          { role: { $regex: /^super_admin$/i } },
          { userid: { $regex: /^admin$/i } },
          { name: { $regex: /super_admin|super administrator|fist-o/i } },
          { e_mailid: 'admin@flipibook.com' }
        ]
      });

      if (adminUser) {
        adminUser.Access = accessList;
        adminUser.markModified('Access');
        await adminUser.save();
        return res.status(200).json({ success: true, user: adminUser });
      }
    }

    // 1. If an individual person was selected (or targetKey is a specific User ID or personId)
    const specificUserId = appliedPersonId || (targetKey && (targetKey.startsWith('FLIP_') || targetKey === 'Admin') ? targetKey : null);
    const userMatch = await AdminUser.findOne(buildAdminUserQuery(specificUserId || targetKey));

    if (userMatch) {
      // Update individual user's Access in AdminUser
      userMatch.Access = accessList;
      userMatch.markModified('Access');
      await userMatch.save();

      return res.status(200).json({ success: true, user: userMatch });
    }

    // 2. Otherwise update or create general role document
    const cleanTarget = targetKey.replace(/^All\s+/i, '').trim();
    const updatedRole = await AdminRole.findOneAndUpdate(
      { Role: cleanTarget },
      {
        $set: {
          Role: cleanTarget,
          createdDate: new Date()
        }
      },
      { upsert: true, new: true }
    );

    // Sync all members under this designation (match by role name, designation string, or roleId)
    if (updatedRole) {
      const roleIdStr = updatedRole._id ? updatedRole._id.toString() : '';
      await AdminUser.updateMany(
        {
          $or: [
            { designation: cleanTarget },
            { designation: new RegExp(`^${cleanTarget}$`, 'i') },
            ...(roleIdStr ? [{ designation: roleIdStr }] : [])
          ]
        },
        { $set: { Access: accessList } }
      ).catch(() => { });
    }

    return res.status(200).json({ success: true, role: updatedRole });
  } catch (err) {
    console.error('[updateRolePermissions error]:', err);
    return res.status(500).json({ success: false, message: err.message });
  }
};

module.exports = {
  getRoles,
  createRole,
  updateRolePermissions
};
