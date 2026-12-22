const fs = require('fs');
const path = require('path');
const jwt = require('jsonwebtoken');
const { getRedis, isAvailable } = require('../../../shared/redisClient');

// Normalizes PEM keys from environment variables by converting escaped newlines
// or decoding base64-encoded PEM strings into raw UTF-8 certificate text.
const parseKey = (keyString) => {
  if (!keyString) return null;
  const trimmed = keyString.trim();
  if (trimmed.startsWith('-----BEGIN')) {
    return trimmed.replace(/\\n/g, '\n');
  }
  try {
    const decoded = Buffer.from(trimmed, 'base64').toString('utf8');
    if (decoded.includes('-----BEGIN')) return decoded;
  } catch {}
  return trimmed.replace(/\\n/g, '\n');
};

// Loads the RS256 public key from RSA_PUBLIC_KEY env var or falls back to
// auth-service's local certs/public.pem file for JWT signature verification.
const loadRsaPublicKey = () => {
  let pub = parseKey(process.env.RSA_PUBLIC_KEY);
  if (!pub) {
    const candidates = [
      path.resolve(__dirname, '../../../services/auth-service/certs/public.pem'),
      path.resolve(process.cwd(), 'services/auth-service/certs/public.pem'),
      path.resolve(__dirname, '../../../../Backend/services/auth-service/certs/public.pem')
    ];
    for (const p of candidates) {
      try {
        if (fs.existsSync(p)) {
          pub = fs.readFileSync(p, 'utf8');
          break;
        }
      } catch (_) {}
    }
  }
  return pub;
};

let cachedPublicKey = loadRsaPublicKey();

const ADMIN_JWT_SECRET =
  process.env.ADMIN_JWT_SECRET ||
  process.env.JWT_SECRET ||
  'flipibook_admin_hs256_secure_key_2026';

const PAYMENT_SERVICE_URL = process.env.PAYMENT_SERVICE_URL || 'http://127.0.0.1:5007';

// Checks whether a non-GET request is a content/editor/upload mutation that needs an active plan.
// Auth, payment, ticket, admin, analytics, and read-only routes always bypass this write check.
const requiresActivePlanForWrite = (req) => {
  const method = (req.method || 'GET').toUpperCase();
  const rawPath = (req.path || req.originalUrl?.split('?')[0] || '').toLowerCase();

  if (['GET', 'HEAD', 'OPTIONS'].includes(method)) return false;
  if (
    rawPath.startsWith('/api/auth/') ||
    rawPath.startsWith('/api/payment/') ||
    rawPath.startsWith('/api/tickets/') ||
    rawPath.startsWith('/api/admin/') ||
    rawPath.startsWith('/api/analytics/') ||
    rawPath === '/api/flipbook/favorite'
  ) {
    return false;
  }

  return /^\/api\/(flipbook|myflipibook|page-editor|pdf-editor|customized-editor|3d-models|textures|presets|shelf|usersetting)\b/i.test(
    rawPath
  );
};

// Fetches the user's subscription guard state from Redis cache (15s TTL) or payment-services.
// Uses a 1.5s abort timeout and fails open (returns null) if payment-services is unreachable.
const fetchSubscriptionGuard = async (identity, req) => {
  const cacheKey =
    identity.objectId || identity.userId || identity.email
      ? `sub:guard:${identity.objectId || identity.userId || identity.email}`
      : null;

  const redis = getRedis();
  if (cacheKey && isAvailable() && redis) {
    try {
      const cached = await redis.get(cacheKey);
      if (cached) return JSON.parse(cached);
    } catch (_) {}
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 1500);

  try {
    const headers = { 'x-gateway-authenticated': '1' };
    if (identity.objectId) headers['x-user-object-id'] = identity.objectId;
    if (identity.userId) headers['x-user-id'] = String(identity.userId);
    if (identity.email) headers['x-user-email'] = identity.email;
    if (identity.role) headers['x-user-role'] = String(identity.role);
    if (req.headers.cookie) headers.cookie = req.headers.cookie;
    if (req.headers.authorization) headers.authorization = req.headers.authorization;

    const resp = await fetch(`${PAYMENT_SERVICE_URL}/api/payment/subscription/guard-check`, {
      method: 'GET',
      headers,
      signal: controller.signal
    });

    if (!resp.ok) return null;
    const data = await resp.json();
    const guard = data?.guard || null;

    if (guard && cacheKey && isAvailable() && redis) {
      await redis.set(cacheKey, JSON.stringify(guard), 'EX', 15).catch(() => {});
    }

    return guard;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
};

// Parses the raw Cookie header into a key/value map without touching the request body stream,
// keeping the incoming request intact for downstream HTTP proxying.
const parseCookies = (cookieHeader = '') => {
  const cookies = {};
  if (!cookieHeader || typeof cookieHeader !== 'string') return cookies;
  const pairs = cookieHeader.split(';');
  for (const pair of pairs) {
    const idx = pair.indexOf('=');
    if (idx === -1) continue;
    const key = pair.slice(0, idx).trim();
    const val = pair.slice(idx + 1).trim();
    if (!key) continue;
    try {
      cookies[key] = decodeURIComponent(val);
    } catch {
      cookies[key] = val;
    }
  }
  return cookies;
};

// Verifies standard user access/refresh JWTs signed with the RS256 public key.
// Returns the decoded payload on success or null if missing, expired, or invalid.
const verifyRsaToken = (token) => {
  if (!token) return null;
  const key = cachedPublicKey || (cachedPublicKey = loadRsaPublicKey());
  if (!key) return null;
  try {
    return jwt.verify(token, key, { algorithms: ['RS256'] });
  } catch {
    return null;
  }
};

// Verifies admin session JWTs signed with HS256 using ADMIN_JWT_SECRET.
// Returns the decoded admin payload on success or null if verification fails.
const verifyAdminToken = (token) => {
  if (!token) return null;
  try {
    return jwt.verify(token, ADMIN_JWT_SECRET, { algorithms: ['HS256'] });
  } catch {
    return null;
  }
};

// Checks Redis to see if a sessionId was explicitly revoked (e.g. logout or remote sign-out).
// Returns false safely when Redis is unavailable so valid sessions are not locked out.
const isSessionRevoked = async (sessionId) => {
  if (!sessionId) return false;
  const redis = getRedis();
  if (!isAvailable() || !redis) return false;
  try {
    const val = await redis.get(`revoked:session:${sessionId}`);
    return val === '1';
  } catch {
    return false;
  }
};

// Explicit allowlist of public endpoints (auth handshakes, public viewers, webhooks, plans, beacons).
// Any /api/* route not matched here must pass authentication before reaching downstream services.
const isPublicApiRequest = (req) => {
  const method = (req.method || 'GET').toUpperCase();
  const rawPath = req.path || req.originalUrl?.split('?')[0] || '';

  if (method === 'OPTIONS') return true;

  // Non-API routes (health, static storage/uploads, HDRI/textures, crawlers, WebSocket handshake)
  if (!rawPath.startsWith('/api/')) return true;

  // Auth service endpoints (auth-service manages per-route auth on /logs, /sessions, /recent-activity)
  if (rawPath.startsWith('/api/auth/')) return true;
  if (rawPath === '/api/realtime/events' && method === 'GET') return true;

  // Admin auth endpoints (login/logout)
  if (rawPath.startsWith('/api/admin/auth/')) return true;

  // Payment public endpoints (Pricing page catalog, gateway status, Razorpay webhook)
  if (rawPath === '/api/payment/checkout/config' && method === 'GET') return true;
  if (rawPath === '/api/payment/checkout/webhook' && method === 'POST') return true;
  if (rawPath === '/api/payment/plans' && method === 'GET') return true;
  if (
    /^\/api\/payment\/plans\/[^/]+$/i.test(rawPath) &&
    rawPath !== '/api/payment/plans/seed' &&
    method === 'GET'
  ) {
    return true;
  }

  // Public templates catalog read (admin upload/publish/delete remain protected)
  if (method === 'GET' && /^\/api\/templates\/(books|popups)(\/|$)/i.test(rawPath)) return true;
  if (
    method === 'GET' &&
    /^\/api\/templates\/[^/]+$/i.test(rawPath) &&
    !rawPath.startsWith('/api/templates/admin')
  ) {
    return true;
  }

  // Public flipbook / customized editor / viewer routes
  if (
    /^\/api\/(flipbook|customized-editor)\/(public|preview|preview-image|preview-card|get|customized-settings|customized_settings|submit-lead|verify-credential|send-visibility-otp|verify-visibility-otp|translation-status|get-gallery-assets)(\/|$)/i.test(
      rawPath
    )
  ) {
    return true;
  }

  // Public Explore & Public Bookshelf pages
  if (method === 'GET' && /^\/api\/explore\/(published|creator|top-creators)(\/|$)/i.test(rawPath)) {
    return true;
  }
  if (method === 'GET' && /^\/api\/shelf\/(public|public-shelf)(\/|$)/i.test(rawPath)) {
    return true;
  }

  // Public 3D AR View model metadata lookup
  if (method === 'GET' && /^\/api\/3d-models\/get-model(\/|$)/i.test(rawPath)) {
    return true;
  }

  // Public viewer analytics tracking beacons (book/user GET reports remain authenticated)
  if (
    method === 'POST' &&
    /^\/api\/analytics\/(session-start|record-download|record-share|lead-form-event|heartbeat|page-flip|page-dwell|track)(\/|$)/i.test(
      rawPath
    )
  ) {
    return true;
  }

  // Public user lookup / registration check & read-only forum browsing
  if (rawPath === '/api/users/check-email' || rawPath === '/api/user/check-email') return true;
  if (method === 'GET' && /^\/api\/users?\/(by-id|by-email|search)(\/|$)/i.test(rawPath)) return true;
  if (method === 'GET' && /^\/api\/forum(\/|$)/i.test(rawPath)) return true;

  // Map tiles, public Pixabay helper & AI image readiness status
  if (
    method === 'GET' &&
    /^\/api\/page-editor\/(map-geocode|map-tile|pixabay|ai-image\/status)(\/|$)/i.test(rawPath)
  ) {
    return true;
  }

  return false;
};

// Extracts and verifies user (RS256) or admin (HS256) JWTs from Authorization header or cookies,
// checks Redis session revocation, and returns a normalized identity object.
const resolveGatewayIdentity = async (req) => {
  const cookies = parseCookies(req.headers.cookie);
  const bearerToken = req.headers.authorization?.startsWith('Bearer ')
    ? req.headers.authorization.split(' ')[1]
    : null;

  const accessToken =
    bearerToken ||
    cookies.token ||
    cookies.accessToken ||
    cookies.access_token ||
    null;

  let decoded = verifyRsaToken(accessToken);
  let isAdminSession = false;

  if (!decoded && cookies.refreshToken) {
    decoded = verifyRsaToken(cookies.refreshToken);
  }

  if (!decoded && cookies.adminSessionToken) {
    const adminDecoded = verifyAdminToken(cookies.adminSessionToken);
    if (adminDecoded && (adminDecoded.email || adminDecoded.emailId || adminDecoded.userId)) {
      decoded = adminDecoded;
      isAdminSession = true;
    }
  }

  if (!decoded || (!decoded.userId && !decoded.id && !decoded._id && !decoded.emailId && !decoded.email)) {
    return null;
  }

  if (decoded.sessionId && (await isSessionRevoked(decoded.sessionId))) {
    return { revoked: true };
  }

  const rawObjectId = decoded.id || decoded._id || null;
  const email = (decoded.emailId || decoded.email || '').toString().trim().toLowerCase() || null;

  return {
    revoked: false,
    isAdminSession,
    objectId: rawObjectId && /^[0-9a-fA-F]{24}$/.test(String(rawObjectId)) ? String(rawObjectId) : null,
    userId: decoded.userID || decoded.userId || null,
    email,
    role: decoded.role || (isAdminSession ? 'admin' : 'user'),
    sessionId: decoded.sessionId || null
  };
};

// Main API Gateway auth middleware: strips client-spoofed trust headers, verifies identity,
// rejects revoked/unauthenticated private calls with 401, and enforces account/plan guards with 403.
const gatewayAuthMiddleware = async (req, res, next) => {
  // Always strip client-supplied internal trust headers to prevent header spoofing
  delete req.headers['x-gateway-authenticated'];
  delete req.headers['x-gateway-admin'];
  delete req.headers['x-user-object-id'];

  const isPublic = isPublicApiRequest(req);
  const identity = await resolveGatewayIdentity(req);

  if (identity?.revoked) {
    if (!isPublic) {
      return res.status(401).json({
        success: false,
        code: 'SESSION_REVOKED',
        message: 'Session has been revoked or logged out. Please sign in again.'
      });
    }
    return next();
  }

  if (identity) {
    req.gatewayUser = identity;

    // Enforce account suspension and expired-plan mutation blocks before downstream services
    if (!isPublic && !identity.isAdminSession) {
      const rawPath = (req.path || req.originalUrl?.split('?')[0] || '').toLowerCase();
      const shouldCheckGuard =
        !rawPath.startsWith('/api/auth/') &&
        (requiresActivePlanForWrite(req) || !rawPath.startsWith('/api/payment/'));

      if (shouldCheckGuard) {
        const guard = await fetchSubscriptionGuard(identity, req);
        if (guard) {
          if (guard.isAccountBlocked) {
            return res.status(403).json({
              success: false,
              code: 'ACCOUNT_BLOCKED',
              blocked: true,
              message: guard.message || 'Your account has been suspended or blocked. Please contact support.'
            });
          }
          if (!guard.allowed && requiresActivePlanForWrite(req)) {
            return res.status(403).json({
              success: false,
              code: guard.code || 'PLAN_EXPIRED',
              expired: Boolean(guard.isExpired),
              blocked: true,
              planId: guard.planId,
              planName: guard.planName,
              endDate: guard.endDate,
              message:
                guard.message ||
                'Your plan has expired. Please renew or switch to Bronze (Free) to continue editing and publishing.'
            });
          }
        }
      }
    }

    return next();
  }

  if (!isPublic) {
    return res.status(401).json({
      success: false,
      code: 'AUTHENTICATION_REQUIRED',
      message: 'Authentication required before accessing this endpoint.'
    });
  }

  return next();
};

// Proxy hook that attaches verified gateway identity headers (x-gateway-authenticated,
// x-user-*, x-session-id) onto outgoing proxy requests to downstream microservices.
const injectGatewayAuthHeaders = (proxyReq, req) => {
  if (!req.gatewayUser) return;
  const { objectId, userId, email, role, isAdminSession, sessionId } = req.gatewayUser;

  proxyReq.setHeader('x-gateway-authenticated', '1');
  if (isAdminSession) proxyReq.setHeader('x-gateway-admin', '1');
  if (objectId) proxyReq.setHeader('x-user-object-id', objectId);
  if (userId) proxyReq.setHeader('x-user-id', String(userId));
  if (email) proxyReq.setHeader('x-user-email', email);
  if (role) proxyReq.setHeader('x-user-role', String(role));
  if (sessionId) proxyReq.setHeader('x-session-id', String(sessionId));
};

module.exports = {
  gatewayAuthMiddleware,
  injectGatewayAuthHeaders,
  isPublicApiRequest,
  resolveGatewayIdentity,
  parseCookies,
  verifyAdminToken
};
