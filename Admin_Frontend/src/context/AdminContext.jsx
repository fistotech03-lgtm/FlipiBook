import React, { createContext, useContext, useEffect, useRef } from 'react';
import { useSelector, useDispatch } from 'react-redux';
import { useToast } from '@shared/ui';
import { SESSION_PROBLEM_EVENT } from '../services/apiClient';
import { subscribeAdminLive } from '../services/adminLive';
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

const SESSION_RECHECK_MS = 5000;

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

  // Checking the session again brings up the login screen when the session has ended.
  // Several requests often fail together, so only the first one within a few seconds counts.
  const lastCheckRef = useRef(0);
  useEffect(() => {
    const checkSession = () => {
      if (Date.now() - lastCheckRef.current < SESSION_RECHECK_MS) return;
      lastCheckRef.current = Date.now();
      dispatch(verifyCurrentSession());
    };
    window.addEventListener(SESSION_PROBLEM_EVENT, checkSession);
    const unsubscribe = subscribeAdminLive((message) => {
      // This person's access changed or their session ended: always check, even right after another check
      if (['admin_access', 'session_revoked'].includes(message?.resource)) dispatch(verifyCurrentSession());
      // 'resync' follows every reconnect, when a change may have been missed
      if (message?.resource === 'resync') checkSession();
    });
    return () => {
      window.removeEventListener(SESSION_PROBLEM_EVENT, checkSession);
      unsubscribe();
    };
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

  const refreshSession = () => dispatch(verifyCurrentSession());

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
        refreshSession,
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
