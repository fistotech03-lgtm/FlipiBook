import React, { createContext, useContext, useState, useEffect } from 'react';
import { useSelector, useDispatch } from 'react-redux';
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
  const adminUser = useSelector(selectAdminUser);
  const isValidatingSession = useSelector(selectIsValidatingSession);

  const [toasts, setToasts] = useState([]);

  // Validate active session against Backend on mount via Redux Thunk
  useEffect(() => {
    dispatch(verifyCurrentSession());
  }, [dispatch]);

  const showToast = (message, type = 'info') => {
    const id = Date.now() + Math.random().toString(36).substring(2, 6);
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4000);
  };

  const removeToast = (id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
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

  const logout = () => {
    dispatch(logoutAdmin());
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
    const matched = adminUser.permissions.find((p) => p && (p.id === moduleKey || p.name === moduleKey));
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
        updatePermissions,
        updateRole
      }}
    >
      {children}

      {/* Global Toast Notifications Container */}
      <div className="fixed bottom-6 right-6 z-50 flex flex-col gap-2 pointer-events-none">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`pointer-events-auto px-4 py-3 rounded-xl shadow-2xl border text-sm font-medium flex items-center gap-3 transition-all transform animate-in fade-in slide-in-from-bottom-3 duration-200 ${
              toast.type === 'success'
                ? 'bg-emerald-950/90 border-emerald-500/40 text-emerald-200'
                : toast.type === 'error'
                  ? 'bg-red-950/90 border-red-500/40 text-red-200'
                  : 'bg-stone-900/90 border-stone-700 text-stone-200'
            }`}
          >
            <span>{toast.message}</span>
            <button
              onClick={() => removeToast(toast.id)}
              className="text-stone-400 hover:text-white cursor-pointer ml-2 text-xs"
            >
              ✕
            </button>
          </div>
        ))}
      </div>
    </AdminContext.Provider>
  );
};
