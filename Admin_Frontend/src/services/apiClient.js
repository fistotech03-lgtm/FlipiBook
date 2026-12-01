import axios from 'axios';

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

// Interceptor to inject active admin email if stored in memory/session
api.interceptors.request.use((config) => {
  if (currentAdminEmail) {
    config.headers['x-user-email'] = currentAdminEmail;
  }
  return config;
});

export default api;
