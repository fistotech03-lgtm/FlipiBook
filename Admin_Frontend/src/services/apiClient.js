import axios from 'axios';
import { getStoredAdminDeviceId } from '../utils/adminDeviceStorage';

const api = axios.create({
  baseURL: '',
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json'
  }
});

let currentAdminEmail = null;

export const setApiAdminEmail = (email) => {
  currentAdminEmail = email || null;
};

const readCookie = (name) => {
  if (typeof document === 'undefined' || !document.cookie) return null;
  for (const pair of document.cookie.split(';')) {
    const idx = pair.indexOf('=');
    if (idx === -1) continue;
    if (pair.slice(0, idx).trim() === name) {
      try {
        return decodeURIComponent(pair.slice(idx + 1).trim());
      } catch {
        return pair.slice(idx + 1).trim();
      }
    }
  }
  return null;
};

// Interceptor to inject active admin email, IndexedDB deviceId, and double-submit CSRF header
api.interceptors.request.use(async (config) => {
  if (currentAdminEmail) {
    config.headers['x-user-email'] = currentAdminEmail;
  }
  const deviceId = await getStoredAdminDeviceId();
  if (deviceId) {
    config.headers['x-device-id'] = deviceId;
  }
  const method = (config.method || 'GET').toUpperCase();
  if (method === 'POST' || method === 'PUT' || method === 'PATCH' || method === 'DELETE') {
    const csrfToken = readCookie('flipibook_csrf');
    if (csrfToken && !config.headers['X-CSRF-Token'] && !config.headers['x-csrf-token']) {
      config.headers['X-CSRF-Token'] = csrfToken;
    }
  }
  return config;
});

export default api;
