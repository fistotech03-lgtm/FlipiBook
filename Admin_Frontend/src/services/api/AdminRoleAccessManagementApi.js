import api from '../apiClient';

// ── Admin Roles & Permissions ──────────────────────────────────────────────
export const getAdminRoles = async () => {
  const res = await api.get('/api/admin/roles');
  return res.data;
};

export const createAdminRole = async (roleData) => {
  const res = await api.post('/api/admin/roles', roleData);
  return res.data;
};

export const updateAdminRolePermissions = async (targetKey, permissions, extraData = {}) => {
  const res = await api.put('/api/admin/roles/permissions', {
    targetKey,
    permissions,
    ...extraData
  });
  return res.data;
};
