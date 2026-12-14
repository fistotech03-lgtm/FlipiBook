import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import axios from 'axios';
import { setApiAdminEmail } from '../../services/apiClient';
import {
  getStoredAdminDeviceId,
  saveAdminDeviceId,
  generateAdminDeviceId
} from '../../utils/adminDeviceStorage';

const defaultFullPermissions = [
  { name: 'Dashboard', description: 'Analytics, statistics, and system overview', enabled: true },
  { name: '3D Editor Assets', description: 'Manage 3D assets, models, materials, and canvas editor files', enabled: true },
  { name: 'User Management', description: 'User accounts, credential controls, and access', enabled: true },
  { name: 'User Pricing', description: 'Subscription plans, pricing tiers, and feature limits', enabled: true },
  { name: 'Template Management', description: 'Document templates and design presets', enabled: true },
  { name: 'Forum & Feedback', description: 'Community discussions, posts, and user feedback moderation', enabled: true },
  { name: 'Support Tickets', description: 'Customer support tickets, inquiries, and issue resolution', enabled: true },
  { name: 'Designer', description: 'Designer workspace, template creation, and submission portal', enabled: true },
  { name: 'Management - Role Access', description: 'Role access control, designation privileges, and permissions matrix', enabled: true },
  { name: 'Management - User', description: 'Internal staff and management users, account credentials, and roles', enabled: true }
];

const normalizeSuperAdminKey = (val) => String(val || '').toLowerCase().replace(/[\s_]+/g, '');

export const checkIsSuperAdmin = (userData, identifier = '') => {
  if (!userData) return false;
  return Boolean(
    userData.isSuperAdmin ||
    normalizeSuperAdminKey(userData.designation) === 'superadmin' ||
    normalizeSuperAdminKey(userData.role) === 'superadmin'
  );
};

export const normalizeAdminUser = (userData, identifier = '') => {
  if (!userData) return null;
  const isSuper = checkIsSuperAdmin(userData, identifier);
  const permissions = isSuper
    ? defaultFullPermissions
    : (Array.isArray(userData.permissions) ? userData.permissions : []);

  return {
    name: userData.name || (isSuper ? 'Super Administrator' : 'Staff Member'),
    email: userData.emailId || userData.email || identifier || '',
    userId: userData.userID || userData.userId || identifier || '',
    designation: isSuper ? 'Super Admin' : (userData.designation || 'Staff'),
    role: isSuper ? 'Super Admin' : (userData.role || 'Staff'),
    roleId: userData.roleId || '',
    isSuperAdmin: isSuper,
    permissions: permissions,
    avatar: userData.picture || (userData.avatar && !userData.avatar.includes('images.unsplash.com') && userData.avatar !== '/relicon.svg' && userData.avatar !== '/Logo/relicon.svg' ? userData.avatar : '/Logo/flipibook.svg'),
    initials: (userData.name || 'Admin').slice(0, 2).toUpperCase()
  };
};

// Async Thunk: Verify session against backend (/me)
export const verifyCurrentSession = createAsyncThunk(
  'adminAuth/verifySession',
  async (_, { rejectWithValue }) => {
    try {
      const res = await axios.get('/api/admin/auth/me', { withCredentials: true });
      if (res.data?.success && res.data.user) {
        if (res.data.deviceId) {
          const existing = await getStoredAdminDeviceId();
          if (!existing) {
            await saveAdminDeviceId(res.data.deviceId);
          }
        }
        return normalizeAdminUser(res.data.user);
      }
      return rejectWithValue('No active session');
    } catch (err) {
      return rejectWithValue(err.response?.data?.message || 'Session verification failed');
    }
  }
);

// Async Thunk: Admin Login
export const loginAdmin = createAsyncThunk(
  'adminAuth/login',
  async ({ userIdOrEmail, password }, { rejectWithValue }) => {
    const cleanId = String(userIdOrEmail || '').trim();
    try {
      const existingDeviceId = await getStoredAdminDeviceId({ forceRefresh: true });
      const payload = {
        userId: cleanId,
        email: cleanId,
        emailId: cleanId,
        password
      };
      if (existingDeviceId) {
        payload.deviceId = existingDeviceId;
      }

      const headers = existingDeviceId ? { 'x-device-id': existingDeviceId } : undefined;
      const res = await axios.post('/api/admin/auth/login', payload, {
        withCredentials: true,
        headers
      });

      if (res.data?.success) {
        const persistedDeviceId = res.data.deviceId || existingDeviceId || generateAdminDeviceId();
        await saveAdminDeviceId(persistedDeviceId);
        return normalizeAdminUser(res.data.user || {}, cleanId);
      }
      return rejectWithValue(res.data?.message || 'Login failed');
    } catch (err) {
      return rejectWithValue(err.response?.data?.message || 'Invalid credentials');
    }
  }
);

// Async Thunk: Admin Logout
export const logoutAdmin = createAsyncThunk(
  'adminAuth/logout',
  async () => {
    try {
      await axios.post('/api/admin/auth/logout', {}, { withCredentials: true });
    } catch (_) { }
    return null;
  }
);

const initialState = {
  adminUser: null,
  isValidatingSession: true,
  isLoading: false,
  error: null,
};

const adminAuthSlice = createSlice({
  name: 'adminAuth',
  initialState,
  reducers: {
    setAdminUser: (state, action) => {
      state.adminUser = action.payload;
      setApiAdminEmail(action.payload?.email);
    },
    updateAdminPermissions: (state, action) => {
      if (state.adminUser) {
        state.adminUser.permissions = action.payload;
      }
    },
    updateAdminRole: (state, action) => {
      if (state.adminUser) {
        state.adminUser.role = action.payload.role;
        state.adminUser.roleId = action.payload.roleId;
        state.adminUser.designation = action.payload.role;
      }
    },
  },
  extraReducers: (builder) => {
    builder
      // Verify Session
      .addCase(verifyCurrentSession.pending, (state) => {
        state.isValidatingSession = true;
      })
      .addCase(verifyCurrentSession.fulfilled, (state, action) => {
        state.isValidatingSession = false;
        state.adminUser = action.payload;
        setApiAdminEmail(action.payload?.email);
      })
      .addCase(verifyCurrentSession.rejected, (state) => {
        state.isValidatingSession = false;
        state.adminUser = null;
        setApiAdminEmail(null);
      })
      // Login
      .addCase(loginAdmin.pending, (state) => {
        state.isLoading = true;
        state.error = null;
      })
      .addCase(loginAdmin.fulfilled, (state, action) => {
        state.isLoading = false;
        state.adminUser = action.payload;
        setApiAdminEmail(action.payload?.email);
      })
      .addCase(loginAdmin.rejected, (state, action) => {
        state.isLoading = false;
        state.error = action.payload;
      })
      // Logout
      .addCase(logoutAdmin.pending, (state) => {
        state.adminUser = null;
        setApiAdminEmail(null);
      })
      .addCase(logoutAdmin.fulfilled, (state) => {
        state.adminUser = null;
        setApiAdminEmail(null);
      });
  }
});

export const { setAdminUser, updateAdminPermissions, updateAdminRole } = adminAuthSlice.actions;

// Selectors
export const selectAdminUser = (state) => state.adminAuth.adminUser;
export const selectIsValidatingSession = (state) => state.adminAuth.isValidatingSession;
export const selectAdminRole = (state) => state.adminAuth.adminUser?.role;
export const selectIsSuperAdmin = (state) => Boolean(state.adminAuth.adminUser?.isSuperAdmin);
export const selectAdminPermissions = (state) => state.adminAuth.adminUser?.permissions || [];

export const isDesignerOnlyUser = (adminUser) => {
  if (!adminUser || adminUser.isSuperAdmin) return false;
  const roleKey = normalizeSuperAdminKey(adminUser.role);
  const designationKey = normalizeSuperAdminKey(adminUser.designation);
  if (roleKey === 'superadmin' || designationKey === 'superadmin') return false;

  const perms = Array.isArray(adminUser.permissions) ? adminUser.permissions : [];
  const enabledNames = perms
    .filter((p) => p && p.enabled)
    .map((p) => String(p.name || p.id || '').toLowerCase().trim());

  const hasDesigner = enabledNames.includes('designer');
  const hasOtherAdminModules = enabledNames.some((name) => name !== 'designer');
  const isDesignerRole = roleKey === 'designer' || designationKey === 'designer';

  return (hasDesigner || isDesignerRole) && !hasOtherAdminModules;
};

export const hasAdminModulePermission = (adminUser, moduleKey) => {
  if (!adminUser) return false;
  if (checkIsSuperAdmin(adminUser)) return true;

  const permMap = Array.isArray(adminUser.permissions)
    ? adminUser.permissions.reduce((acc, p) => {
        const key = String(p?.name || p?.id || '').toLowerCase().trim();
        if (key) acc[key] = Boolean(p.enabled);
        return acc;
      }, {})
    : {};

  const normalizedKey = String(moduleKey || '').toLowerCase().trim();
  if (normalizedKey === 'management') {
    return (
      permMap['management'] !== false &&
      (permMap['management - role access'] !== false || permMap['management - user'] !== false)
    );
  }

  return permMap[normalizedKey] !== false;
};

const ADMIN_MODULE_ROUTES = [
  { key: 'dashboard', path: '/' },
  { key: '3d editor assets', path: '/3d-editor-assets' },
  { key: 'user management', path: '/users' },
  { key: 'user pricing', path: '/user-pricing' },
  { key: 'template management', path: '/templates' },
  { key: 'forum & feedback', path: '/forum' },
  { key: 'support tickets', path: '/tickets' },
  { key: 'designer', path: '/designer/my-templates' },
  { key: 'management - role access', path: '/management/role-access' },
  { key: 'management - user', path: '/management/users' },
];

export const getDefaultAdminRoute = (adminUser) => {
  if (!adminUser) return '/login';
  if (isDesignerOnlyUser(adminUser)) return '/designer/my-templates';
  const firstAllowed = ADMIN_MODULE_ROUTES.find((item) =>
    hasAdminModulePermission(adminUser, item.key)
  );
  return firstAllowed ? firstAllowed.path : null;
};

export default adminAuthSlice.reducer;
