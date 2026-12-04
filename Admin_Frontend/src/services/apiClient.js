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

// Interceptor to inject active admin email and IndexedDB deviceId
api.interceptors.request.use(async (config) => {
  if (currentAdminEmail) {
    config.headers['x-user-email'] = currentAdminEmail;
  }
  const deviceId = await getStoredAdminDeviceId();
  if (deviceId) {
    config.headers['x-device-id'] = deviceId;
  }
  return config;
});

export default api;
