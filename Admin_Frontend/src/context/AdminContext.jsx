import React, { createContext, useContext, useEffect } from 'react';
import { useSelector, useDispatch } from 'react-redux';
import { useToast } from '../components/CustomToast';
import {
  verifyCurrentSession,
  loginAdmin,
  logoutAdmin,
  setAdminUser as setReduxAdminUser,
  updateAdminPermissions as updateReduxPermissions,
  updateAdminRole as updateReduxRole,
  selectAdminUser,
  selectIsValidatingSession
} from '../store/slices/adminAuthSlice';

const AdminContext = createContext(null);

export const useAdmin = () => {
  const ctx = useContext(AdminContext);
  if (!ctx) throw new Error('useAdmin must be used within an AdminProvider');
  return ctx;
};

export const AdminProvider = ({ children }) => {
  const dispatch = useDispatch();
  const toast = useToast();
  const adminUser = useSelector(selectAdminUser);
  const isValidatingSession = useSelector(selectIsValidatingSession);

  // Validate active session against Backend on mount via Redux Thunk
  useEffect(() => {
    dispatch(verifyCurrentSession());
  }, [dispatch]);

  const showToast = (message, type = 'info', options = {}) => {
    toast.showToast(message, type, options);
  };

  const login = async (userIdOrEmail, password) => {
    try {
      const resultAction = await dispatch(loginAdmin({ userIdOrEmail, password }));
      if (loginAdmin.fulfilled.match(resultAction)) {
        const user = resultAction.payload;
        showToast(`Welcome back, ${user.name}!`, 'success');
        return { success: true, user };
      } else {
        return { success: false, message: resultAction.payload || 'Login failed' };
      }
    } catch (err) {
      throw err;
    }
  };

  const logout = async () => {
    await dispatch(logoutAdmin());
  };

  const setAdminUser = (user) => {
    dispatch(setReduxAdminUser(user));
  };

  const updatePermissions = (permissions) => {
    dispatch(updateReduxPermissions(permissions));
  };

  const updateRole = (roleData) => {
    dispatch(updateReduxRole(roleData));
  };

  const hasPermission = (moduleKey) => {
    if (!adminUser) return false;
    if (adminUser.isSuperAdmin) return true;
    if (!Array.isArray(adminUser.permissions)) return false;
    const normalizedKey = String(moduleKey || '').toLowerCase().trim();
    const matched = adminUser.permissions.find((p) => {
      if (!p) return false;
      const pName = String(p.name || '').toLowerCase().trim();
      const pId = String(p.id || '').toLowerCase().trim();
      return pName === normalizedKey || pId === normalizedKey;
    });
    return Boolean(matched?.enabled);
  };

  return (
    <AdminContext.Provider
      value={{
        adminUser,
        setAdminUser,
        isValidatingSession,
        login,
        logout,
        hasPermission,
        showToast,
        toast,
        updatePermissions,
        updateRole
      }}
    >
      {children}
    </AdminContext.Provider>
  );
};
