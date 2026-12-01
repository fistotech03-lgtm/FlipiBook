import api from '../apiClient';

export const getAdminProfile = async () => {
  const res = await api.get('/api/auth/verify');
  return res.data;
};
