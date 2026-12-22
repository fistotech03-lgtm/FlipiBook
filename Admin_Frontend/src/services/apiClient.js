import axios from 'axios';
import { getStoredAdminDeviceId } from '../utils/adminDeviceStorage';

const CSRF_COOKIE_NAME = 'flipibook_csrf';

export const readCookie = (name) => {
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

export const isTrustedAdminApiUrl = (url = '') => {
  const trimmed = String(url || '').trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/')) return !trimmed.startsWith('//');
  try {
    const base = typeof window !== 'undefined' ? window.location.origin : 'http://localhost';
    const target = new URL(trimmed, base);
    if (target.origin === base) return true;
    const configured = (import.meta?.env?.VITE_BACKEND_URL || '').trim();
    if (configured && target.origin === new URL(configured, base).origin) return true;
    return false;
  } catch {
    return false;
  }
};

export const adminFetch = async (url, options = {}) => {
  const trusted = isTrustedAdminApiUrl(url);
  const method = String(options.method || 'GET').toUpperCase();
  const headers = new Headers(options.headers || {});
  const nextOpts = { ...options, method, headers };

  if (trusted) {
    if (!nextOpts.credentials) nextOpts.credentials = 'include';
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
      let csrf = readCookie(CSRF_COOKIE_NAME);
      if (!csrf && !options.keepalive) {
        try {
          const r = await fetch('/api/auth/csrf', { credentials: 'include' });
          const d = await r.json().catch(() => null);
          csrf = d?.csrfToken || readCookie(CSRF_COOKIE_NAME);
        } catch {}
      }
      if (csrf && !headers.has('X-CSRF-Token')) {
        headers.set('X-CSRF-Token', csrf);
      }
    }
  }

  return fetch(url, nextOpts);
};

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

// Interceptor to inject deviceId and double-submit CSRF header only on trusted API URLs
api.interceptors.request.use(async (config) => {
  const trusted = isTrustedAdminApiUrl(config.url);
  if (!trusted) {
    config.withCredentials = false;
    return config;
  }

  config.withCredentials = true;
  if (currentAdminEmail) {
    config.headers['x-user-email'] = currentAdminEmail;
  }
  const deviceId = await getStoredAdminDeviceId();
  if (deviceId) {
    config.headers['x-device-id'] = deviceId;
  }
  const method = (config.method || 'GET').toUpperCase();
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
    let csrfToken = readCookie(CSRF_COOKIE_NAME);
    if (!csrfToken) {
      try {
        const res = await axios.get('/api/auth/csrf', { withCredentials: true });
        csrfToken = res?.data?.csrfToken || readCookie(CSRF_COOKIE_NAME);
      } catch {}
    }
    if (csrfToken && !config.headers['X-CSRF-Token'] && !config.headers['x-csrf-token']) {
      config.headers['X-CSRF-Token'] = csrfToken;
    }
  }
  return config;
});

export default api;
