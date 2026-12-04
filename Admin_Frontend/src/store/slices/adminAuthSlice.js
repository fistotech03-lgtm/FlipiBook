import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import axios from 'axios';
import { setApiAdminEmail } from '../../services/apiClient';

const defaultFullPermissions = [
  { id: 'dashboard', name: 'Dashboard', enabled: true },
  { id: 'threed_editor_assets', name: '3D Editor Assets', enabled: true },
  { id: 'user_management', name: 'User Management', enabled: true },
  { id: 'template_management', name: 'Template Management', enabled: true },
  { id: 'management_role_access', name: 'Management - Role Access', enabled: true },
  { id: 'management_user', name: 'Management - User', enabled: true }
];

export const checkIsSuperAdmin = (userData, identifier = '') => {
  if (!userData) return false;
  return Boolean(
        String(userData.designation || '').toLowerCase().includes('super')||
        userData.isSuperAdmin ||
        String(userData.role || '').toLowerCase().includes('super_admin')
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
      const res = await axios.post(
        '/api/admin/auth/login',
        {
          userId: cleanId,
          email: cleanId,
          emailId: cleanId,
          password
        },
        { withCredentials: true }
      );

      if (res.data?.success) {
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
    } catch (_) {}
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

export default adminAuthSlice.reducer;
