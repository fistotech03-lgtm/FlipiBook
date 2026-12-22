import axios from 'axios';

export const CSRF_COOKIE_NAME = 'flipibook_csrf';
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

/**
 * Verify whether a target URL belongs to this FlipiBook frontend origin or configured backend origin.
 * Never attach FlipiBook credentials or X-CSRF-Token headers to arbitrary external URLs.
 */
export const isTrustedApiDestination = (url, backendUrl = '') => {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;

  // Relative same-origin path (reject protocol-relative '//evil.com')
  if (trimmed.startsWith('/')) {
    return !trimmed.startsWith('//');
  }

  const baseOrigin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'http://localhost';

  try {
    const target = new URL(trimmed, baseOrigin);
    if (target.origin === baseOrigin) return true;

    const configuredBackend = (
      backendUrl ||
      (typeof import.meta !== 'undefined' && import.meta.env?.VITE_BACKEND_URL) ||
      ''
    ).trim();

    if (configuredBackend) {
      try {
        const allowedBackend = new URL(configuredBackend, baseOrigin);
        if (target.origin === allowedBackend.origin) return true;
      } catch {
        // Ignore malformed VITE_BACKEND_URL
      }
    }

    // Same root FlipiBook domain in deployed environments (e.g., testing.flipibook.com <-> api.flipibook.com)
    if (
      typeof window !== 'undefined' &&
      /(^|\.)flipibook\.com$/i.test(window.location.hostname) &&
      /(^|\.)flipibook\.com$/i.test(target.hostname)
    ) {
      return true;
    }

    return false;
  } catch {
    return false;
  }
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

// Dedicated raw Axios client so refresh/csrf calls never recurse through interceptors
const rawClient = axios.create({
  withCredentials: true,
  timeout: 10000,
});

export const ensureCsrfToken = async (backendUrl = '') => {
  let csrf = getCookieValue(CSRF_COOKIE_NAME);
  if (csrf) return csrf;
  const resolvedBackend =
    (backendUrl !== undefined && backendUrl !== null
      ? backendUrl
      : (typeof import.meta !== 'undefined' && import.meta.env?.VITE_BACKEND_URL) || '') || '';
  try {
    const res = await rawClient.get(`${resolvedBackend}/api/auth/csrf`);
    csrf = res?.data?.csrfToken || getCookieValue(CSRF_COOKIE_NAME);
  } catch {
    // Proceed; server will respond accurately
  }
  return csrf || '';
};

const performRefreshRequest = async (backendUrl) => {
  const csrfToken = await ensureCsrfToken(backendUrl);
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
export const refreshSessionSingleFlight = async (
  backendUrl = (typeof import.meta !== 'undefined' && import.meta.env?.VITE_BACKEND_URL) || ''
) => {
  getAuthChannel();

  if (inFlightRefreshPromise) {
    return inFlightRefreshPromise;
  }

  const startedAt = Date.now();

  const runWithCrossTabLock = async () => {
    if (typeof navigator !== 'undefined' && navigator.locks?.request) {
      return navigator.locks.request(LOCK_NAME, async () => {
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

const isMutatingMethod = (method = 'GET') => {
  const m = String(method || 'GET').toUpperCase();
  return m === 'POST' || m === 'PUT' || m === 'PATCH' || m === 'DELETE';
};

/**
 * Shared CSRF-aware fetch wrapper for all native fetch() calls (JSON, FormData, keepalive).
 * Only attaches credentials and X-CSRF-Token when targeting a trusted FlipiBook API destination.
 * Optionally coordinates one single-flight refresh + safe retry on 401 TOKEN_EXPIRED.
 */
export const apiFetch = async (
  url,
  options = {},
  {
    backendUrl = (typeof import.meta !== 'undefined' && import.meta.env?.VITE_BACKEND_URL) || '',
    retryOnAuth = true,
  } = {}
) => {
  const trusted = isTrustedApiDestination(String(url || ''), backendUrl);
  const method = String(options.method || 'GET').toUpperCase();
  const headers = new Headers(options.headers || {});

  const buildFetchOptions = async () => {
    const nextOpts = { ...options, method, headers: new Headers(headers) };
    if (trusted) {
      if (!nextOpts.credentials) nextOpts.credentials = 'include';
      if (isMutatingMethod(method)) {
        // Note: on keepalive exit unload we must stay synchronous (avoid async /csrf GET if cookie already exists)
        const csrf = options.keepalive
          ? (getCookieValue(CSRF_COOKIE_NAME) || '')
          : await ensureCsrfToken(backendUrl);
        if (csrf && !nextOpts.headers.has('X-CSRF-Token') && !nextOpts.headers.has('x-csrf-token')) {
          nextOpts.headers.set('X-CSRF-Token', csrf);
        }
      }
    }
    return nextOpts;
  };

  let res = await fetch(url, await buildFetchOptions());

  if (
    trusted &&
    retryOnAuth &&
    !options.keepalive &&
    res.status === 401 &&
    !NON_REFRESHABLE_URL_PATTERNS.some((rx) => rx.test(String(url)))
  ) {
    let errCode = null;
    try {
      const clone = res.clone();
      const body = await clone.json();
      errCode = body?.code || null;
    } catch {
      errCode = null;
    }

    if (
      (!errCode || errCode === 'TOKEN_EXPIRED' || errCode === 'AUTHENTICATION_REQUIRED' || errCode === 'INVALID_ACCESS_TOKEN') &&
      !NON_RETRYABLE_ERROR_CODES.has(errCode) &&
      !/\/api\/payment\/checkout\//i.test(String(url))
    ) {
      try {
        await refreshSessionSingleFlight(backendUrl);
        res = await fetch(url, await buildFetchOptions());
      } catch {
        // Fall through returning original 401 response
      }
    }
  }

  return res;
};

const attachedClients = new WeakSet();

/**
 * Attach trusted-destination credential guard, CSRF header injection, and single-flight
 * 401 refresh + safe retry interceptors to an Axios instance (or default axios).
 */
export const attachAuthInterceptors = (
  axiosInstance,
  backendUrl = (typeof import.meta !== 'undefined' && import.meta.env?.VITE_BACKEND_URL) || ''
) => {
  if (!axiosInstance || attachedClients.has(axiosInstance)) return axiosInstance;
  attachedClients.add(axiosInstance);
  getAuthChannel();

  axiosInstance.interceptors.request.use(async (config) => {
    const resolvedTarget = config.baseURL && !/^https?:\/\//i.test(String(config.url || ''))
      ? `${String(config.baseURL).replace(/\/+$/, '')}/${String(config.url || '').replace(/^\/+/, '')}`
      : String(config.url || '');

    const trusted = isTrustedApiDestination(resolvedTarget, backendUrl || config.baseURL || '');
    if (!trusted) {
      // Explicitly prevent leaking cookies or FlipiBook CSRF token to unrelated third-party URLs
      config.withCredentials = false;
      return config;
    }

    config.withCredentials = true;
    const method = (config.method || 'GET').toUpperCase();
    if (isMutatingMethod(method)) {
      const csrf = await ensureCsrfToken(backendUrl || config.baseURL || '');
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
        NON_REFRESHABLE_URL_PATTERNS.some((rx) => rx.test(requestUrl)) ||
        !isTrustedApiDestination(requestUrl, backendUrl || originalConfig.baseURL || '')
      ) {
        return Promise.reject(error);
      }

      if (code && code !== 'TOKEN_EXPIRED' && code !== 'AUTHENTICATION_REQUIRED' && code !== 'INVALID_ACCESS_TOKEN') {
        return Promise.reject(error);
      }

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
