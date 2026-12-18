const mongoose = require('mongoose');
const { AdminRole, AdminUser } = require('../models');
const {
  formatPermissionsToAccess,
  getDefaultAccessList
} = require('../config/adminmodules');

const isActorSuperAdmin = (req) => {
  const actorId = String(req.admin?.userID || req.admin?.userId || '').trim().toUpperCase();
  const actorEmail = String(req.admin?.emailId || req.admin?.email || '').trim().toLowerCase();
  return Boolean(
    req.admin?.isSuperAdmin ||
    actorId === 'FLIP_ADMIN01' ||
    actorEmail === 'adminflipibook2026@gmail.com'
  );
};

// Helper to build a unified MongoDB query matcher for AdminUser (by userId, userid, _id, name, or email)
const buildAdminUserQuery = (identifier, extraConditions = {}) => {
  if (!identifier) return extraConditions;
  const cleanId = String(identifier).trim();
  const lowerId = cleanId.toLowerCase();

  const isObjectId = mongoose.Types.ObjectId.isValid(cleanId);
  const idOrConditions = [
    { userid: cleanId },
    { userId: cleanId },
    { name: cleanId },
    { e_mailid: lowerId },
    { email: lowerId }
  ];
  if (isObjectId) {
    idOrConditions.push({ _id: cleanId });
  }

  return {
    $or: idOrConditions,
    ...extraConditions
  };
};

// GET /api/admin/management-users
const getAdminUsers = async (req, res) => {
  try {
    // Auto-normalize existing documents and fix missing/duplicate IDs:
    try {
      const allUsers = await AdminUser.find({});
      const seenUserIds = new Set();
      let maxNum = 0;

      // First pass: find the highest numeric sequence in FLIP_ADxxxx
      for (const u of allUsers) {
        const uid = u.userId || u.userid;
        if (uid && typeof uid === 'string') {
          const match = uid.match(/\d+$/);
          if (match) {
            const n = parseInt(match[0], 10);
            if (n > maxNum) maxNum = n;
          }
        }
      }

      // Second pass: fix missing IDs, duplicates, and missing emails
      for (const u of allUsers) {
        let uid = (u.userId || u.userid || '').trim();
        const uEmail = (u.email || u.e_mailid || '').trim();

        // If no userId or already seen duplicate, assign a unique one
        if (!uid || seenUserIds.has(uid.toUpperCase())) {
          maxNum += 1;
          uid = `FLIP_AD${String(maxNum).padStart(4, '0')}`;
        }
        seenUserIds.add(uid.toUpperCase());

        const updateFields = { userId: uid };
        if (uEmail) {
          updateFields.email = uEmail;
        } else {
          // If completely missing email from raw DB insertion, assign placeholder
          updateFields.email = `${uid.toLowerCase()}@flipibook.com`;
        }

        // Ensure default Access exists if not present
        if (!u.Access || !Array.isArray(u.Access) || u.Access.length === 0) {
          updateFields.Access = getDefaultAccessList(false);
        }

        await AdminUser.collection.updateOne(
          { _id: u._id },
          {
            $set: updateFields,
            $unset: {
              userid: "",
              e_mailid: "",
              isDeleted: ""
            }
          }
        );
      }
    } catch (normErr) {
      console.warn('[AdminUserController getAdminUsers normalize error]:', normErr.message);
    }

    let users = [];
    try {
      if (isActorSuperAdmin(req)) {
        users = await AdminUser.find({}).sort({ createdAt: 1 }).lean();
      } else {
        const actorId = String(req.admin?.userID || req.admin?.userId || '').trim();
        users = actorId
          ? await AdminUser.find(buildAdminUserQuery(actorId)).lean()
          : [];
      }
    } catch (dbErr) {
      console.error('[AdminUserController getAdminUsers DB query error]:', dbErr.message);
    }

    // Resolve ObjectId designations to Role names if applicable
    let allRoles = [];
    try {
      allRoles = await AdminRole.find().lean();
    } catch (_) { }
    const roleMap = new Map();
    allRoles.forEach((r) => {
      if (r._id) roleMap.set(r._id.toString(), r.Role || r.roleName || '');
      if (r.roleId) roleMap.set(r.roleId.toString(), r.Role || r.roleName || '');
    });

    const populatedUsers = users.map((u) => {
      const desigStr = String(u.designation || '').trim();
      const matchedRoleName = roleMap.get(desigStr);
      return {
        ...u,
        designation: matchedRoleName || u.designation
      };
    });

    return res.status(200).json({ success: true, users: populatedUsers });
  } catch (err) {
    console.error('[AdminUserController getAdminUsers error]:', err);
    return res.status(500).json({ success: false, message: err.message });
  }
};

// Helper to build dynamic role-based User ID prefix: FLIPI_<FIRST4> (e.g., UIUX -> FLIPI_UIUX)
const buildRoleUserIdPrefix = (roleName) => {
  const code = String(roleName || 'USER')
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase()
    .slice(0, 4) || 'USER';
  return `FLIPI_${code}`;
};

// Helper to resolve designation text (handles ObjectId/roleId references)
const resolveDesignationName = async (designation, roleId) => {
  const raw = String(designation || roleId || '').trim();
  if (!raw) return '';
  try {
    const query = mongoose.Types.ObjectId.isValid(raw)
      ? { $or: [{ _id: raw }, { roleId: raw }, { Role: raw }] }
      : { $or: [{ roleId: raw }, { Role: raw }] };
    const matched = await AdminRole.findOne(query).lean();
    if (matched) return String(matched.Role || matched.roleName || raw).trim();
  } catch (_) {}
  return raw;
};

// Helper to generate next sequential staff userId: FLIPI_<FIRST4>0001 (e.g., FLIPI_UIUX0001)
const generateNextStaffUserId = async (designation, roleId = '') => {
  const resolvedName = await resolveDesignationName(designation, roleId);
  const prefix = buildRoleUserIdPrefix(resolvedName);
  const padLen = 4;
  const escapedPrefix = prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`^${escapedPrefix}(\\d+)$`, 'i');

  const allStaff = await AdminUser.find({
    $or: [{ userId: regex }, { userid: regex }]
  }).select('userId userid').lean();

  let maxNum = 0;
  allStaff.forEach((doc) => {
    const idVal = String(doc.userId || doc.userid || '').trim();
    const match = idVal.match(regex);
    if (match) {
      const n = parseInt(match[1], 10);
      if (n > maxNum) maxNum = n;
    }
  });

  return `${prefix}${String(maxNum + 1).padStart(padLen, '0')}`;
};

// POST /api/admin/management-users
const createAdminUser = async (req, res) => {
  try {
    const { name, email, designation, roleId, password, status, Access, permissions } = req.body;
    if (!name || !name.trim()) {
      return res.status(400).json({ success: false, message: 'Full name is required' });
    }

    const resolvedDesignation = await resolveDesignationName(designation, roleId);
    const generatedUserId = await generateNextStaffUserId(resolvedDesignation, roleId);
    const cleanEmail = (email || req.body.e_mailid || `admin_${Date.now()}@flipibook.com`).trim().toLowerCase();
    const effectivePassword = String(password || '').trim() || 'Admin@123';
    let roleDefaultAccess = null;
    if (resolvedDesignation) {
      const escapedRole = resolvedDesignation.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const roleDoc = await AdminRole.findOne({ Role: new RegExp(`^${escapedRole}$`, 'i') }).lean();
      if (roleDoc && Array.isArray(roleDoc.Access) && roleDoc.Access.length > 0) {
        roleDefaultAccess = roleDoc.Access;
      }
    }
    const defaultAccessList = roleDefaultAccess || getDefaultAccessList(false);

    const effectiveAccess = Array.isArray(Access) && Access.length > 0
      ? Access
      : (Array.isArray(permissions) && permissions.length > 0 ? formatPermissionsToAccess(permissions) : defaultAccessList);

    const newUser = await AdminUser.create({
      userId: generatedUserId,
      name: name.trim(),
      designation: resolvedDesignation || String(designation || '').trim(),
      roleId: String(roleId || '').trim(),
      email: cleanEmail,
      password: effectivePassword,
      createddate: new Date(),
      status: status || 'Active',
      Access: effectiveAccess
    });

    return res.status(201).json({ success: true, user: newUser });
  } catch (err) {
    console.error('[AdminUserController createAdminUser error]:', err);
    return res.status(500).json({ success: false, message: err.message });
  }
};

// PUT /api/admin/management-users/:id
const updateAdminUser = async (req, res) => {
  try {
    const { id } = req.params;
    const { name, email, e_mailid, designation, roleId, password, status, Access, permissions } = req.body;

    const user = await AdminUser.findOne(buildAdminUserQuery(id));
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    if (!isActorSuperAdmin(req)) {
      const actorId = String(req.admin?.userID || req.admin?.userId || '').trim().toLowerCase();
      const targetId = String(user.userId || '').trim().toLowerCase();
      if (!actorId || actorId !== targetId) {
        return res.status(403).json({ success: false, message: 'Access denied: cannot modify another user' });
      }
    }

    if (password && password.trim()) {
      user.password = password.trim();
    }

    if (name) user.name = name.trim();
    if (email || e_mailid) {
      user.email = (email || e_mailid).trim().toLowerCase();
    }
    const prevDesignation = String(user.designation || '').trim().toLowerCase();
    const resolvedDesignation = (designation || roleId)
      ? await resolveDesignationName(designation, roleId)
      : '';
    if (resolvedDesignation) user.designation = resolvedDesignation;
    if (roleId !== undefined) user.roleId = String(roleId || '').trim();
    if (status) user.status = status;
    if (Array.isArray(Access) && Access.length > 0) {
      user.Access = Access;
      user.markModified('Access');
    } else if (Array.isArray(permissions)) {
      user.Access = formatPermissionsToAccess(permissions);
      user.markModified('Access');
    } else if (resolvedDesignation && resolvedDesignation.toLowerCase() !== prevDesignation) {
      const escapedRole = resolvedDesignation.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const roleDoc = await AdminRole.findOne({ Role: new RegExp(`^${escapedRole}$`, 'i') }).lean();
      if (roleDoc && Array.isArray(roleDoc.Access) && roleDoc.Access.length > 0) {
        user.Access = roleDoc.Access;
        user.markModified('Access');
      }
    }

    await user.save();
    return res.status(200).json({ success: true, message: 'User updated successfully', user });
  } catch (err) {
    console.error('[AdminUserController updateAdminUser error]:', err);
    return res.status(500).json({ success: false, message: err.message });
  }
};

// PATCH /api/admin/management-users/:id/password
const updateAdminUserPassword = async (req, res) => {
  try {
    const { id } = req.params;
    const { password } = req.body;
    if (!password || !password.trim()) {
      return res.status(400).json({ success: false, message: 'Password is required' });
    }

    const user = await AdminUser.findOne(buildAdminUserQuery(id));
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    if (!isActorSuperAdmin(req)) {
      const actorId = String(req.admin?.userID || req.admin?.userId || '').trim().toLowerCase();
      const targetId = String(user.userId || '').trim().toLowerCase();
      if (!actorId || actorId !== targetId) {
        return res.status(403).json({ success: false, message: 'Access denied: cannot modify another user' });
      }
    }

    user.password = password.trim();
    await user.save();

    return res.status(200).json({ success: true, message: 'Password updated successfully' });
  } catch (err) {
    console.error('[AdminUserController updateAdminUserPassword error]:', err);
    return res.status(500).json({ success: false, message: err.message });
  }
};

// DELETE /api/admin/management-users/:id
const deleteAdminUser = async (req, res) => {
  try {
    const { id } = req.params;
    const query = buildAdminUserQuery(id);
    const target = await AdminUser.findOne(query).lean();
    if (!target) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    const isSuperAdmin =
      String(target.userId || '').trim().toUpperCase() === 'FLIP_ADMIN01' ||
      /^super[\s_]*admin$/i.test(String(target.designation || '').trim()) ||
      /^super[\s_]*admin$/i.test(String(target.role || '').trim()) ||
      String(target.email || '').trim().toLowerCase() === 'adminflipibook2026@gmail.com';

    if (isSuperAdmin) {
      return res.status(403).json({
        success: false,
        message: 'Super Admin account cannot be deleted'
      });
    }

    await AdminUser.findOneAndDelete(query);
    return res.status(200).json({ success: true, message: 'User deleted successfully' });
  } catch (err) {
    console.error('[AdminUserController deleteAdminUser error]:', err);
    return res.status(500).json({ success: false, message: err.message });
  }
};

module.exports = {
  getAdminUsers,
  createAdminUser,
  updateAdminUser,
  updateAdminUserPassword,
  deleteAdminUser,
  buildAdminUserQuery,
  formatPermissionsToAccess
};
