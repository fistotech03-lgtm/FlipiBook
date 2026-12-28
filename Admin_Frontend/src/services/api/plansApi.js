import api from '../apiClient';

export const getAdminPlans = async () => {
  const res = await api.get('/api/payment/plans/admin/all');
  return res.data;
};

export const updateAdminPlan = async (planId, payload) => {
  const res = await api.put(`/api/payment/plans/${planId}`, payload);
  return res.data;
};

export const getAdminCustomPlanRequests = async (params = {}) => {
  const res = await api.get('/api/payment/custom-plan-requests/admin/all', { params });
  return res.data;
};

export const updateAdminCustomPlanRequest = async (requestId, payload) => {
  const res = await api.patch(`/api/payment/custom-plan-requests/admin/${encodeURIComponent(requestId)}`, payload);
  return res.data;
};
