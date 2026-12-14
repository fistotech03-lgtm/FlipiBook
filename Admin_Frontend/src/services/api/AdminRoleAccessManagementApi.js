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

export const updateAdminRole = async (id, roleData) => {
  const res = await api.put(`/api/admin/roles/${id}`, roleData);
  return res.data;
};

export const deleteAdminRole = async (id) => {
  const res = await api.delete(`/api/admin/roles/${id}`);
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
