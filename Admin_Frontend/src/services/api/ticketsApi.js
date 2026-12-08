import api from '../apiClient';

export const getAdminTickets = async (params = {}) => {
  const res = await api.get('/api/tickets', { params: { ...params, isAdmin: 'true' } });
  return res.data;
};

export const getAdminTicketById = async (id) => {
  const res = await api.get(`/api/tickets/${id}`, { params: { isAdmin: 'true' } });
  return res.data;
};

export const replyToTicket = async (id, payload) => {
  const res = await api.post(`/api/tickets/${id}/messages`, {
    ...payload,
    sender: 'admin'
  }, { params: { isAdmin: 'true' } });
  return res.data;
};

export const updateTicketStatus = async (id, status) => {
  const res = await api.patch(`/api/tickets/${id}/status`, { status }, { params: { isAdmin: 'true' } });
  return res.data;
};
