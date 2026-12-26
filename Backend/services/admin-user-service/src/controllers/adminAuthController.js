const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const { AdminUser, AdminRole } = require('../models');
const AdminLog = require('../models/AdminLog');
const { useSecureCookies } = require('../../../../shared/utils/securityConfig');
const {
  generateAdminSessionId,
  signAdminSessionToken,
  verifyAdminSessionToken
} = require('../utils/adminSessionHelper');
const {
  formatAccessToPermissions,
  getDefaultPermissions
} = require('../config/adminmodules');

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

    const lowerId = identifier.toLowerCase();
    const user = await AdminUser.findOne({
      $or: [
        { userId: identifier.toUpperCase() },
        { userId: identifier },
        { email: lowerId },
        { name: identifier }
      ]
    });

    if (!user) {
      return res.status(404).json({
        success: false,
        code: 'USER_NOT_FOUND',
        message: 'This account does not exist. Please check your credentials.'
      });
    }

    if (user.status && user.status.toLowerCase() !== 'active') {
      return res.status(403).json({
        success: false,
        message: 'Your admin account is inactive or suspended. Please contact Super Admin.'
      });
    }

    // Compare password (plain text or bcrypt hash)
    let isMatch = false;
    if (typeof user.comparePassword === 'function') {
      isMatch = await user.comparePassword(cleanPassword);
    } else if (user.password === cleanPassword) {
      isMatch = true;
    } else if (user.password && user.password.startsWith('$2b$')) {
      isMatch = await bcrypt.compare(cleanPassword, user.password);
    }

    if (!isMatch) {
      return res.status(401).json({
        success: false,
        message: 'Invalid User ID or Password.'
      });
    }

    // Determine if Super Admin
    const isSuper =
      String(user.userId || '').toUpperCase() === 'FLIP_ADMIN01' ||
      String(user.email || '').toLowerCase() === 'adminflipibook2026@gmail.com';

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
      maxAge: 7 * 24 * 60 * 60 * 1000,
      path: '/'
    };

    res.cookie('token', token, cookieOptions);
    res.cookie('adminSessionToken', token, cookieOptions);

    const incomingDeviceId = String(req.body?.deviceId || req.headers['x-device-id'] || '').trim();
    const deviceId = incomingDeviceId || `dev_${crypto.randomBytes(8).toString('hex')}`;

    // Record session into AdminLog collection
    try {
      const rawUa = req.headers['user-agent'] || '';
      const ua = rawUa.toLowerCase();
      let operatingSystem = 'Unknown OS';
      if (/windows nt 10\.0/.test(ua)) operatingSystem = 'Windows 11/10';
      else if (/windows/.test(ua)) operatingSystem = 'Windows';
      else if (/macintosh|mac os x/.test(ua)) operatingSystem = 'macOS';
      else if (/android/.test(ua)) operatingSystem = 'Android';
      else if (/linux/.test(ua)) operatingSystem = 'Linux';

      let browser = 'Unknown Browser';
      if (/edg\//.test(ua)) browser = 'Edge';
      else if (/chrome|crios/.test(ua)) browser = 'Chrome';
      else if (/firefox|fxios/.test(ua)) browser = 'Firefox';
      else if (/safari/.test(ua)) browser = 'Safari';

      let deviceType = 'desktop';
      if (/mobile|iphone|ipod|android.*mobile/.test(ua)) deviceType = 'mobile';
      else if (/ipad|tablet/.test(ua)) deviceType = 'tablet';

      const ipAddress =
        req.headers['cf-connecting-ip'] ||
        req.headers['x-forwarded-for']?.split(',')[0]?.trim() ||
        req.ip ||
        req.socket?.remoteAddress ||
        '127.0.0.1';

      // Invalidate any older active sessions for this device and user
      await AdminLog.updateMany(
        {
          $or: [{ userId: user.userId }, { userObjectId: user._id }],
          deviceId,
          status: 'ACTIVE'
        },
        {
          $set: {
            status: 'LOGGED_OUT',
            logoutTime: new Date()
          }
        }
      ).catch(() => { });

      await AdminLog.create({
        sessionId,
        userId: user.userId || 'Admin',
        userObjectId: user._id,
        deviceId,
        ipAddress,
        userAgent: rawUa,
        browser,
        operatingSystem,
        deviceType,
        location: req.headers['cf-ipcountry'] ? `Country: ${req.headers['cf-ipcountry']}` : 'Local Network',
        loginTime: new Date(),
        lastActiveTime: new Date(),
        status: 'ACTIVE',
        isRevoked: false,
        eventType: 'SUCCESSFUL_LOGIN'
      });
    } catch (logErr) {
      console.warn('[AdminLog Creation Warning]:', logErr.message);
    }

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
      status: user.status,
      permissions,
      Access: user.Access
    };

    return res.status(200).json({
      success: true,
      message: 'Login successful',
      token,
      deviceId,
      user: adminData
    });
  } catch (error) {
    console.error('[Admin Auth Login Error]:', error);
    return res.status(500).json({
      success: false,
      message: error.message || 'Server error during login'
    });
  }
};

/**
 * POST /api/admin/auth/logout
 */
const adminLogout = async (req, res) => {
  try {
    const token = req.cookies?.adminSessionToken || req.cookies?.token;
    if (token) {
      const decoded = verifyAdminSessionToken(token);
      if (decoded && decoded.sessionId) {
        await AdminLog.updateMany(
          { sessionId: decoded.sessionId, status: 'ACTIVE' },
          { $set: { status: 'LOGGED_OUT', logoutTime: new Date() } }
        ).catch(() => { });
      }
    }

    const isSecure = useSecureCookies(req);
    const cookieOpts = {
      httpOnly: true,
      secure: isSecure,
      sameSite: 'lax',
      path: '/'
    };
    res.clearCookie('token', cookieOpts);
    res.clearCookie('adminSessionToken', cookieOpts);
    return res.status(200).json({ success: true, message: 'Logged out successfully' });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * GET /api/admin/auth/me
 */
const adminMe = async (req, res) => {
  try {
    const adminUser = req.admin;
    if (!adminUser) {
      return res.status(401).json({ success: false, message: 'Not authenticated' });
    }

    const cleanUserId = String(adminUser.userID || adminUser.userId || '').trim();
    const cleanEmail = String(adminUser.emailId || adminUser.email || '').trim().toLowerCase();
    const cleanId = cleanUserId || cleanEmail;

    const orConds = [];
    const candidateObjectId = adminUser.adminStaffId || adminUser.id;
    if (candidateObjectId && mongoose.Types.ObjectId.isValid(candidateObjectId)) {
      orConds.push({ _id: candidateObjectId });
    }
    if (cleanUserId) {
      orConds.push({ userId: cleanUserId.toUpperCase() }, { userId: cleanUserId });
    }
    if (cleanEmail) {
      orConds.push({ email: cleanEmail });
    }

    const userDoc = orConds.length > 0 ? await AdminUser.findOne({ $or: orConds }) : null;

    const isSuper =
      Boolean(adminUser.isSuperAdmin) ||
      String(userDoc?.userId || cleanUserId).toUpperCase() === 'FLIP_ADMIN01' ||
      String(userDoc?.email || cleanEmail).toLowerCase() === 'adminflipibook2026@gmail.com';

    let effectiveAccess = Array.isArray(userDoc?.Access) ? userDoc.Access : [];
    if (!isSuper && effectiveAccess.length === 0 && userDoc) {
      const roleConds = [];
      if (userDoc.roleId && mongoose.Types.ObjectId.isValid(userDoc.roleId)) {
        roleConds.push({ _id: userDoc.roleId });
      }
      if (userDoc.designation) {
        roleConds.push({
          roleName: new RegExp(`^${String(userDoc.designation).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i')
        });
      }
      if (roleConds.length > 0) {
        const roleDoc = await AdminRole.findOne({ $or: roleConds }).lean();
        if (Array.isArray(roleDoc?.Access) && roleDoc.Access.length > 0) {
          effectiveAccess = roleDoc.Access;
        }
      }
    }

    const permissions = isSuper
      ? getDefaultPermissions(true)
      : formatAccessToPermissions(effectiveAccess);

    const userPayload = {
      id: userDoc?._id || adminUser.id,
      userId: userDoc?.userId || cleanUserId || cleanId,
      name: userDoc?.name || adminUser.name || 'Administrator',
      email: userDoc?.email || cleanEmail || cleanId,
      emailId: userDoc?.email || cleanEmail || cleanId,
      designation: userDoc?.designation || (isSuper ? 'Super Admin' : 'Staff'),
      role: isSuper ? 'Super Admin' : (userDoc?.designation || adminUser.role || 'Staff'),
      roleId: userDoc?.roleId || '',
      isSuperAdmin: isSuper,
      status: userDoc?.status || 'Active',
      permissions,
      Access: effectiveAccess
    };

    let deviceId = '';
    if (adminUser.sessionId) {
      const sessionLog = await AdminLog.findOne({ sessionId: adminUser.sessionId })
        .select('deviceId')
        .lean()
        .catch(() => null);
      deviceId = sessionLog?.deviceId || '';
    }

    return res.status(200).json({ success: true, deviceId, user: userPayload });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

module.exports = {
  adminLogin,
  adminLogout,
  adminMe
};
