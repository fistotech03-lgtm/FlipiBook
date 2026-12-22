import axios from 'axios';

const CSRF_COOKIE_NAME = 'flipibook_csrf';
const AUTH_CHANNEL_NAME = 'flipibook_auth_sync';
const LOCK_NAME = 'flipibook_auth_refresh_lock';

let inFlightRefreshPromise = null;
let lastRefreshedAt = 0;
let authChannel = null;

const getAuthChannel = () => {
  if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') {
    return null;
  }
  if (!authChannel) {
    authChannel = new BroadcastChannel(AUTH_CHANNEL_NAME);
    authChannel.onmessage = (event) => {
      const msg = event?.data;
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'REFRESH_SUCCEEDED' && typeof msg.refreshedAt === 'number') {
        lastRefreshedAt = Math.max(lastRefreshedAt, msg.refreshedAt);
      } else if (msg.type === 'SESSION_ENDED') {
        lastRefreshedAt = 0;
      }
    };
  }
  return authChannel;
};

export const getCookieValue = (name) => {
  if (typeof document === 'undefined' || !document.cookie) return null;
  const pairs = document.cookie.split(';');
  for (const pair of pairs) {
    const idx = pair.indexOf('=');
    if (idx === -1) continue;
    const key = pair.slice(0, idx).trim();
    if (key === name) {
      const raw = pair.slice(idx + 1).trim();
      try {
        return decodeURIComponent(raw);
      } catch {
        return raw;
      }
    }
  }
  return null;
};

const broadcastStatus = (type, extra = {}) => {
  try {
    const ch = getAuthChannel();
    if (ch) {
      ch.postMessage({ type, ...extra });
    }
  } catch {
    // Ignore BroadcastChannel errors
  }
};

// Dedicated raw Axios client so refresh calls never recurse through interceptors
const rawClient = axios.create({
  withCredentials: true,
  timeout: 10000,
});

const ensureCsrfHeader = async (backendUrl) => {
  let csrf = getCookieValue(CSRF_COOKIE_NAME);
  if (!csrf) {
    try {
      const res = await rawClient.get(`${backendUrl}/api/auth/csrf`);
      csrf = res?.data?.csrfToken || getCookieValue(CSRF_COOKIE_NAME);
    } catch {
      // Proceed; server will respond accurately
    }
  }
  return csrf || '';
};

const performRefreshRequest = async (backendUrl) => {
  const csrfToken = await ensureCsrfHeader(backendUrl);
  const headers = csrfToken ? { 'X-CSRF-Token': csrfToken } : {};
  const res = await rawClient.post(`${backendUrl}/api/auth/refresh`, {}, { headers });
  lastRefreshedAt = Date.now();
  broadcastStatus('REFRESH_SUCCEEDED', { refreshedAt: lastRefreshedAt });
  return res.data;
};

/**
 * Coordinates one in-flight POST /api/auth/refresh across parallel API calls in this tab
 * and across browser tabs using Web Locks + status-only BroadcastChannel messages.
 * Never persists or broadcasts raw tokens.
 */
export const refreshSessionSingleFlight = async (backendUrl = import.meta.env.VITE_BACKEND_URL || '') => {
  getAuthChannel();

  if (inFlightRefreshPromise) {
    return inFlightRefreshPromise;
  }

  const startedAt = Date.now();

  const runWithCrossTabLock = async () => {
    if (typeof navigator !== 'undefined' && navigator.locks?.request) {
      return navigator.locks.request(LOCK_NAME, async () => {
        // Re-check if another tab already completed a refresh while we waited for the lock
        if (lastRefreshedAt > startedAt - 2000) {
          return { success: true, isAuthenticated: true, coordinatedFromSiblingTab: true };
        }
        return performRefreshRequest(backendUrl);
      });
    }
    return performRefreshRequest(backendUrl);
  };

  inFlightRefreshPromise = runWithCrossTabLock()
    .catch((err) => {
      const status = err?.response?.status;
      const code = err?.response?.data?.code;
      if (status === 401 || code === 'REFRESH_TOKEN_REPLAY' || code === 'SESSION_REVOKED') {
        broadcastStatus('SESSION_ENDED');
      }
      throw err;
    })
    .finally(() => {
      inFlightRefreshPromise = null;
    });

  return inFlightRefreshPromise;
};

const NON_REFRESHABLE_URL_PATTERNS = [
  /\/api\/auth\/refresh/i,
  /\/api\/auth\/login/i,
  /\/api\/auth\/google-login/i,
  /\/api\/auth\/logout/i,
  /\/api\/auth\/verify/i,
  /\/api\/auth\/signup/i,
];

const NON_RETRYABLE_ERROR_CODES = new Set([
  'SESSION_REVOKED',
  'REFRESH_TOKEN_REPLAY',
  'INVALID_REFRESH_TOKEN',
  'REFRESH_TOKEN_MISSING',
  'REFRESH_TOKEN_UNKNOWN',
  'SESSION_NOT_FOUND',
  'SESSION_EXPIRED',
  'ACCOUNT_DISABLED',
  'CSRF_TOKEN_INVALID',
  'CSRF_ORIGIN_DENIED',
]);

const attachedClients = new WeakSet();

/**
 * Attach CSRF header injection and single-flight 401 refresh + safe retry interceptors
 * to an Axios instance (or default axios).
 */
export const attachAuthInterceptors = (
  axiosInstance,
  backendUrl = import.meta.env.VITE_BACKEND_URL || ''
) => {
  if (!axiosInstance || attachedClients.has(axiosInstance)) return axiosInstance;
  attachedClients.add(axiosInstance);
  getAuthChannel();

  axiosInstance.interceptors.request.use((config) => {
    const method = (config.method || 'GET').toUpperCase();
    config.withCredentials = true;
    if (method === 'POST' || method === 'PUT' || method === 'PATCH' || method === 'DELETE') {
      const csrf = getCookieValue(CSRF_COOKIE_NAME);
      if (csrf) {
        config.headers = config.headers || {};
        if (!config.headers['X-CSRF-Token'] && !config.headers['x-csrf-token']) {
          config.headers['X-CSRF-Token'] = csrf;
        }
      }
    }
    return config;
  });

  axiosInstance.interceptors.response.use(
    (response) => response,
    async (error) => {
      const originalConfig = error?.config;
      const status = error?.response?.status;
      const code = error?.response?.data?.code;
      const requestUrl = String(originalConfig?.url || '');

      if (
        !originalConfig ||
        status !== 401 ||
        originalConfig._authRetried ||
        originalConfig._skipAuthRefresh ||
        NON_RETRYABLE_ERROR_CODES.has(code) ||
        NON_REFRESHABLE_URL_PATTERNS.some((rx) => rx.test(requestUrl))
      ) {
        return Promise.reject(error);
      }

      // Only refresh on explicit access-token expiry / missing access credential
      if (code && code !== 'TOKEN_EXPIRED' && code !== 'AUTHENTICATION_REQUIRED' && code !== 'INVALID_ACCESS_TOKEN') {
        return Promise.reject(error);
      }

      // Prevent blindly retrying un-keyed payment checkout creation mutations
      const method = (originalConfig.method || 'GET').toUpperCase();
      if (
        method !== 'GET' &&
        method !== 'HEAD' &&
        /\/api\/payment\/checkout\//i.test(requestUrl) &&
        !originalConfig.headers?.['Idempotency-Key']
      ) {
        return Promise.reject(error);
      }

      originalConfig._authRetried = true;
      try {
        await refreshSessionSingleFlight(backendUrl);
        return axiosInstance(originalConfig);
      } catch (refreshErr) {
        return Promise.reject(refreshErr || error);
      }
    }
  );

  return axiosInstance;
};

export const notifySessionEndedAcrossTabs = () => {
  lastRefreshedAt = 0;
  broadcastStatus('SESSION_ENDED');
};
