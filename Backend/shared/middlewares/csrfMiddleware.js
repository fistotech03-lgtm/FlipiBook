const crypto = require('crypto');

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const CSRF_COOKIE_NAME = 'flipibook_csrf';
const CSRF_HEADER_NAME = 'x-csrf-token';

const defaultIsAllowedOrigin = (origin) => {
  if (!origin) return true;
  if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return true;
  if (/^https:\/\/([a-zA-Z0-9-]+\.)*flipibook\.com$/.test(origin)) return true;
  if (/^https?:\/\/([a-zA-Z0-9-]+\.)*sslip\.io(:\d+)?$/.test(origin)) return true;
  const envOrigins = [
    process.env.CLIENT_URL,
    process.env.ADMIN_URL,
    process.env.APP_URL,
    ...(String(process.env.ALLOWED_ORIGINS || '').split(','))
  ]
    .map((s) => String(s || '').trim())
    .filter(Boolean);
  if (envOrigins.includes(origin)) return true;
  return false;
};

const parseCookies = (cookieHeader = '') => {
  const cookies = {};
  if (!cookieHeader || typeof cookieHeader !== 'string') return cookies;
  for (const pair of cookieHeader.split(';')) {
    const idx = pair.indexOf('=');
    if (idx === -1) continue;
    const k = pair.slice(0, idx).trim();
    const v = pair.slice(idx + 1).trim();
    if (!k) continue;
    try {
      cookies[k] = decodeURIComponent(v);
    } catch (_) {
      cookies[k] = v;
    }
  }
  return cookies;
};

const generateCsrfToken = () => crypto.randomBytes(24).toString('hex');

const timingSafeMatch = (a, b) => {
  if (!a || !b) return false;
  const bufA = Buffer.from(String(a));
  const bufB = Buffer.from(String(b));
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
};

/**
 * Create Express CSRF & trusted-origin protection middleware for cookie-authenticated mutations.
 * Exempts machine-to-machine webhooks and unauthenticated public beacons/auth handshakes.
 */
const createCsrfMiddleware = ({ isAllowedOrigin = defaultIsAllowedOrigin, exemptPaths = [] } = {}) => {
  return (req, res, next) => {
    const method = (req.method || 'GET').toUpperCase();
    if (!MUTATING_METHODS.has(method)) return next();

    const rawPath = (req.originalUrl ? req.originalUrl.split('?')[0] : req.path || '').toLowerCase();
    if (
      rawPath === '/api/payment/checkout/webhook' ||
      rawPath.startsWith('/api/analytics/') ||
      exemptPaths.some((p) => (p instanceof RegExp ? p.test(rawPath) : rawPath.startsWith(p)))
    ) {
      return next();
    }

    // 1. Validate Origin / Referer on all browser-sent mutating requests
    const origin = req.headers.origin;
    let checkOrigin = origin;
    if (!checkOrigin && req.headers.referer) {
      try {
        checkOrigin = new URL(req.headers.referer).origin;
      } catch (_) {
        return res.status(403).json({
          success: false,
          code: 'CSRF_ORIGIN_DENIED',
          message: 'Invalid request referer.'
        });
      }
    }

    if (checkOrigin && !isAllowedOrigin(checkOrigin)) {
      return res.status(403).json({
        success: false,
        code: 'CSRF_ORIGIN_DENIED',
        message: 'Cross-site request origin rejected.'
      });
    }

    // 2. Enforce double-submit CSRF token when cookie authentication is present
    const cookies = req.cookies || parseCookies(req.headers.cookie);
    const hasAuthCookie = Boolean(cookies.token || cookies.refreshToken || cookies.adminSessionToken);
    const isStrictAuthStateMutation =
      rawPath === '/api/auth/refresh' ||
      rawPath === '/api/auth/logout' ||
      rawPath === '/api/admin/auth/logout' ||
      rawPath === '/api/auth/sessions/revoke' ||
      rawPath === '/api/auth/sessions/revoke-others';

    // Non-cookie Bearer clients without auth cookies bypass double-submit check
    if (!hasAuthCookie) {
      return next();
    }

    const csrfCookie = cookies[CSRF_COOKIE_NAME];
    const csrfHeader = req.headers[CSRF_HEADER_NAME] || req.headers['x-xsrf-token'];

    // For strict auth state mutations (/refresh, /logout, /sessions/revoke*) OR whenever flipibook_csrf cookie is issued,
    // require matching double-submit token.
    if (csrfCookie || isStrictAuthStateMutation) {
      if (!timingSafeMatch(csrfCookie, csrfHeader)) {
        return res.status(403).json({
          success: false,
          code: 'CSRF_TOKEN_INVALID',
          message: 'Missing or invalid CSRF token.'
        });
      }
    }

    return next();
  };
};

module.exports = {
  CSRF_COOKIE_NAME,
  CSRF_HEADER_NAME,
  generateCsrfToken,
  createCsrfMiddleware
};
