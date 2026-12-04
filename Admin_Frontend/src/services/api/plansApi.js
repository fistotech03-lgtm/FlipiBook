import api from '../apiClient';

export const getAdminPlans = async () => {
  const res = await api.get('/api/payment/plans/admin/all');
  return res.data;
};

export const updateAdminPlan = async (planId, payload) => {
  const res = await api.put(`/api/payment/plans/${planId}`, payload);
  return res.data;
};
