import api from '../apiClient';

export const getUsers = async (params = {}) => {
  const res = await api.get('/api/admin/users', { params });
  return res.data;
};

export const getUserDetails = async (id) => {
  const res = await api.get(`/api/admin/users/${id}`);
  return res.data;
};

export const updateUserRole = async (id, role) => {
  const res = await api.patch(`/api/admin/users/${id}/role`, { role });
  return res.data;
};

export const updateUserStatus = async (id, status, reason = '') => {
  const res = await api.patch(`/api/admin/users/${id}/status`, { status, reason });
  return res.data;
};

export const deleteUser = async (id) => {
  const res = await api.delete(`/api/admin/users/${id}`);
  return res.data;
};

export const updateUserSubscription = async (id, payload) => {
  const res = await api.patch(`/api/admin/users/${id}/subscription`, payload);
  return res.data;
};

export const refundUserTransaction = async (id, txId, payload = {}) => {
  const res = await api.post(`/api/admin/users/${id}/transactions/${txId}/refund`, payload);
  return res.data;
};
