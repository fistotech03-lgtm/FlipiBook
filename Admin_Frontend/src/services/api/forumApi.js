import api from '../apiClient';

export const getForumDiscussions = async (params = {}) => {
  const res = await api.get('/api/admin/forum/discussions', { params });
  return res.data;
};

export const getForumStats = async () => {
  const res = await api.get('/api/admin/forum/stats');
  return res.data;
};

export const replyToDiscussion = async (id, payload) => {
  const res = await api.post(`/api/admin/forum/discussions/${id}/reply`, payload);
  return res.data;
};

export const updateDiscussionStatus = async (id, status) => {
  const res = await api.patch(`/api/admin/forum/discussions/${id}/status`, { status });
  return res.data;
};

export const toggleDiscussionFlags = async (id, flags) => {
  const res = await api.patch(`/api/admin/forum/discussions/${id}/flags`, flags);
  return res.data;
};

export const deleteDiscussion = async (id) => {
  const res = await api.delete(`/api/admin/forum/discussions/${id}`);
  return res.data;
};
