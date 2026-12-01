import api from '../apiClient';

export const getDashboardOverview = async () => {
  const res = await api.get('/api/admin/dashboard/overview');
  return res.data;
};

export const getMicroservicesHealth = async () => {
  const res = await api.get('/api/admin/dashboard/services-health');
  return res.data;
};

export const getAuditLogs = async (params = {}) => {
  const res = await api.get('/api/admin/dashboard/logs', { params });
  return res.data;
};
