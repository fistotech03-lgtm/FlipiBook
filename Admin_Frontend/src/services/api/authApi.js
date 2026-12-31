import api from '../apiClient';
import { getPublicClientIpAndLocation, isIPv4, isLocalOrPrivateIp } from '../../utils/publicNetworkInfo';

export const getAdminProfile = async () => {
  const res = await api.get('/api/auth/verify');
  return res.data;
};

export const changeOwnPassword = async (currentPassword, newPassword) => {
  const res = await api.post('/api/admin/auth/change-password', { currentPassword, newPassword });
  return res.data;
};

// Asks for a reset code by email. The reply is the same whether or not the account exists.
export const requestPasswordCode = async (userId) => {
  const res = await api.post('/api/admin/auth/forgot-password', { userId });
  return res.data;
};

export const resetPasswordWithCode = async (userId, code, newPassword) => {
  const res = await api.post('/api/admin/auth/reset-password', { userId, code, newPassword });
  return res.data;
};

const enrichCurrentRecord = (record, netInfo) => {
  if (!record?.isCurrent || !netInfo?.ip || !isIPv4(netInfo.ip)) return record;
  const needsIp = !isIPv4(record.ipAddress) || isLocalOrPrivateIp(record.ipAddress);
  const needsLocation = !record.location || record.location === 'Local Network' || record.location === 'Unknown Location';
  if (!needsIp && !needsLocation) return record;
  return {
    ...record,
    ipAddress: needsIp ? netInfo.ip : record.ipAddress,
    location: needsLocation && netInfo.location && netInfo.location !== 'Unknown Location' ? netInfo.location : record.location,
  };
};

export const getOwnSessions = async () => {
  const netInfo = await getPublicClientIpAndLocation().catch(() => null);
  const headers = netInfo?.ip ? { 'x-client-ip': netInfo.ip } : undefined;
  const res = await api.get('/api/admin/auth/sessions', { headers });
  if (Array.isArray(res.data?.sessions)) {
    return {
      ...res.data,
      sessions: res.data.sessions.map((s) => enrichCurrentRecord(s, netInfo)),
    };
  }
  return res.data;
};

export const getOwnActivity = async () => {
  const netInfo = await getPublicClientIpAndLocation().catch(() => null);
  const headers = netInfo?.ip ? { 'x-client-ip': netInfo.ip } : undefined;
  const res = await api.get('/api/admin/auth/activity', { headers });
  if (Array.isArray(res.data?.activities)) {
    return {
      ...res.data,
      activities: res.data.activities.map((a) => enrichCurrentRecord(a, netInfo)),
    };
  }
  return res.data;
};

export const endOwnSession = async (id) => {
  const res = await api.post('/api/admin/auth/sessions/end', { id });
  return res.data;
};

export const endOtherSessions = async () => {
  const res = await api.post('/api/admin/auth/sessions/end-others');
  return res.data;
};

// Signed-in staff: a code at their own email, then the new password with it.
export const sendOwnPasswordCode = async () => {
  const res = await api.post('/api/admin/auth/password-code');
  return res.data;
};

export const changeOwnPasswordWithCode = async (code, newPassword) => {
  const res = await api.post('/api/admin/auth/change-password-with-code', { code, newPassword });
  return res.data;
};
