const mongoose = require('mongoose');
const { AdminRole, AdminUser } = require('../models');

// Helper to convert permissions array [ { id, name, enabled } ]
// into user's requested Access format: [ { "dashboard": 1 }, { "user_management": 0 }, ... ]
const formatPermissionsToAccess = (permissions) => {
  if (!Array.isArray(permissions)) return [];
  return permissions.map((p) => {
    const key = p.name || p.id;
    const val = p.enabled ? 1 : 0;
    return { [key]: val };
  });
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
          updateFields.Access = [
            { "Dashboard": 0 },
            { "3D Editor Assets": 0 },
            { "User Management": 0 },
            { "Template Management": 0 },
            { "Management - Role Access": 0 },
            { "Management - User": 0 }
          ];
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
      users = await AdminUser.find({}).sort({ createdAt: 1 }).lean();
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

// POST /api/admin/management-users
const createAdminUser = async (req, res) => {
  try {
    const { name, email, designation, password, status, Access, permissions } = req.body;
    if (!name || !name.trim()) {
      return res.status(400).json({ success: false, message: 'Full name is required' });
    }

    // Auto-generate userId (staff users start from FLIP_AD0001) using highest sequence
    const allStaff = await AdminUser.find({
      $or: [{ userId: /^FLIP_AD\d+/i }, { userid: /^FLIP_AD\d+/i }]
    }).select('userId userid').lean();

    let maxNum = 0;
    allStaff.forEach((doc) => {
      const idVal = doc.userId || doc.userid;
      if (idVal) {
        const match = idVal.match(/\d+$/);
        if (match) {
          const n = parseInt(match[0], 10);
          if (n > maxNum) maxNum = n;
        }
      }
    });

    const generatedUserId = `FLIP_AD${String(maxNum + 1).padStart(4, '0')}`;
    const cleanEmail = (email || req.body.e_mailid || `admin_${Date.now()}@flipibook.com`).trim().toLowerCase();
    const effectivePassword = String(password || '').trim() || 'Admin@123';
    const defaultAccessList = [
      { "Dashboard": 0 },
      { "3D Editor Assets": 0 },
      { "User Management": 0 },
      { "Template Management": 0 },
      { "Management - Role Access": 0 },
      { "Management - User": 0 }
    ];

    const effectiveAccess = Array.isArray(Access) && Access.length > 0
      ? Access
      : (Array.isArray(permissions) && permissions.length > 0 ? formatPermissionsToAccess(permissions) : defaultAccessList);

    const newUser = await AdminUser.create({
      userId: generatedUserId,
      name: name.trim(),
      designation: (designation || "").trim(),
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
    const { name, email, e_mailid, designation, password, status, Access, permissions } = req.body;

    const user = await AdminUser.findOne(buildAdminUserQuery(id));
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    if (password && password.trim()) {
      user.password = password.trim();
    }

    if (name) user.name = name.trim();
    if (e_mailid || email) {
      user.e_mailid = (e_mailid || email).trim().toLowerCase();
    }
    if (designation) user.designation = designation.trim();
    if (status) user.status = status;
    if (Access || permissions) {
      user.Access = Access || formatPermissionsToAccess(permissions);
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
    await AdminUser.findOneAndDelete(buildAdminUserQuery(id));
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
