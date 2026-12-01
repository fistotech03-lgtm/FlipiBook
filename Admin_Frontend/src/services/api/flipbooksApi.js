import api from '../apiClient';

export const getFlipbooks = async (params = {}) => {
  const res = await api.get('/api/admin/flipbooks', { params });
  return res.data;
};

export const getFlipbookDetails = async (id) => {
  const res = await api.get(`/api/admin/flipbooks/${id}`);
  return res.data;
};

export const moderateFlipbook = async (id, updateFields) => {
  const res = await api.patch(`/api/admin/flipbooks/${id}/moderate`, updateFields);
  return res.data;
};

export const deleteFlipbook = async (id) => {
  const res = await api.delete(`/api/admin/flipbooks/${id}`);
  return res.data;
};
