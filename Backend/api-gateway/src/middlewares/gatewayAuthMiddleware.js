const { getRedis, isAvailable } = require('../../../shared/redisClient');
const { revokedSessionKey, legacyRevokedSessionKey, subGuardKey } = require('../../../shared/redisKeys');
const {
  verifyAccessToken,
  verifyAdminToken: verifyAdminJwtContract
} = require('../../../shared/utils/jwtContract');
const {
  isProduction,
  getGatewayInternalSecret,
  stripUntrustedIdentityHeaders,
  signGatewayIdentity,
  GATEWAY_IDENTITY_HEADERS
} = require('../../../shared/utils/securityConfig');
const metrics = require('../../../shared/metrics');

const PAYMENT_SERVICE_URL = process.env.PAYMENT_SERVICE_URL || 'http://127.0.0.1:5007';
const AUTH_SERVICE_URL = process.env.AUTH_SERVICE_URL || 'http://127.0.0.1:5001';

// Checks whether a non-GET request is a content/editor/upload mutation that needs an active plan.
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

// Build signed gateway headers for internal service-to-service calls (subscription guard, etc.)
const buildSignedInternalHeaders = (identity, req = null) => {
  const headers = { 'x-gateway-authenticated': '1' };
  if (identity.isAdminSession) headers['x-gateway-admin'] = '1';
  if (identity.objectId) headers['x-user-object-id'] = identity.objectId;
  if (identity.userId) headers['x-user-id'] = String(identity.userId);
  if (identity.email) headers['x-user-email'] = identity.email;
  if (identity.role) headers['x-user-role'] = String(identity.role);
  if (identity.sessionId) headers['x-session-id'] = String(identity.sessionId);

  const signed = signGatewayIdentity(identity);
  if (signed) {
    headers['x-gateway-ts'] = signed.ts;
    headers['x-gateway-sig'] = signed.sig;
  }

  if (req?.headers?.cookie) headers.cookie = req.headers.cookie;
  if (req?.headers?.authorization) headers.authorization = req.headers.authorization;
  return headers;
};

// Fetches the user's subscription guard state from Redis cache (15s TTL) or payment-services.
// Keyed strictly by stable internal objectId when available so admin & payment invalidations match.
// Parallel page saves and chunk uploads share pending reads only. Never cache an
// affirmative session decision after the read finishes or combine editor writes.
const sessionReads = new Map();
const planReads = new Map();
function sharePending(reads, key, read) {
  if (!key) return read();
  if (!reads.has(key)) {
    const pending = Promise.resolve().then(read).finally(() => reads.delete(key));
    reads.set(key, pending);
  }
  return reads.get(key);
}

const fetchSubscriptionGuard = async (identity, req) => {
  const canonicalId = identity.objectId || identity.userId || identity.email;
  const cacheKey = canonicalId ? subGuardKey(canonicalId) : null;

  const redis = getRedis();
  if (cacheKey && isAvailable() && redis) {
    try {
      const cached = await redis.get(cacheKey);
      if (cached) {
        metrics.incCounter('sub_guard_cache_hit');
        return JSON.parse(cached);
      }
      metrics.incCounter('sub_guard_cache_miss');
    } catch (_) {}
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 1500);

  try {
    const headers = buildSignedInternalHeaders(identity, req);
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

// Parses the raw Cookie header into a key/value map without touching the request body stream.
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

// Verifies standard user ACCESS JWTs (never refresh tokens) with RS256 and issuer/audience contract.
const verifyRsaToken = (token) => {
  return verifyAccessToken(token);
};

// Verifies admin session JWTs signed with HS256 using ADMIN_JWT_SECRET.
const verifyAdminToken = (token) => {
  return verifyAdminJwtContract(token);
};

// Checks Redis negative-cache markers for revoked sessions.
const isSessionRevokedInRedis = async (sessionId) => {
  if (!sessionId) return false;
  const redis = getRedis();
  if (!isAvailable() || !redis) return false;
  try {
    const [nsVal, legVal] = await Promise.all([
      redis.get(revokedSessionKey(sessionId)),
      redis.get(legacyRevokedSessionKey(sessionId))
    ]);
    return nsVal === '1' || legVal === '1';
  } catch {
    return false;
  }
};

// Authoritative MongoDB primary check via auth-service internal endpoint.
// Missing Redis revocation keys never grant trust on their own.
const checkAuthoritativeSession = async (sessionId, endpoint = 'session-status') => {
  if (!sessionId) return { active: false, reason: 'MISSING_SESSION_ID' };

  const internalSecret = getGatewayInternalSecret();
  if (!internalSecret) {
    if (isProduction()) {
      return { unavailable: true, reason: 'GATEWAY_INTERNAL_SECRET_MISSING' };
    }
    // Non-production convenience only when internal secret is unset
    return { active: true, unverifiedFallback: true };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 1500);
  const started = Date.now();

  try {
    const resp = await fetch(
      `${AUTH_SERVICE_URL}/api/auth/internal/${endpoint}/${encodeURIComponent(String(sessionId))}`,
      {
        method: 'GET',
        headers: { 'x-gateway-internal-secret': internalSecret },
        signal: controller.signal
      }
    );
    metrics.observeLatency('gateway_session_status_check', Date.now() - started);

    if (resp.status === 503) {
      return { unavailable: true, reason: 'SESSION_STORE_UNAVAILABLE' };
    }
    if (!resp.ok) {
      return { unavailable: true, reason: `SESSION_STATUS_HTTP_${resp.status}` };
    }
    const data = await resp.json();
    return {
      active: Boolean(data?.active),
      userId: data?.userId, objectId: data?.objectId, email: data?.email,
      ...(typeof data?.isSuperAdmin === 'boolean' ? { isSuperAdmin: data.isSuperAdmin } : {}),
      reason: data?.reason || null
    };
  } catch {
    return { unavailable: true, reason: 'AUTH_SERVICE_UNREACHABLE' };
  } finally {
    clearTimeout(timer);
  }
};

// A signed admin token is not enough: the session must still be open and its owner active.
const checkAdminSession = (sessionId) =>
  sharePending(sessionReads, sessionId && `admin:${sessionId}`, () =>
    checkAuthoritativeSession(sessionId, 'admin-session-status')
  );

// Explicit allowlist of public endpoints.
const isPublicApiRequest = (req) => {
  const method = (req.method || 'GET').toUpperCase();
  const rawPath = req.path || req.originalUrl?.split('?')[0] || '';

  if (method === 'OPTIONS') return true;
  if (method === 'POST' && /^\/api\/(flipbook|customized-editor)\/public\/get\/[^/]+$/i.test(rawPath)) return true;
  if (!rawPath.startsWith('/api/')) return true;

  // Never treat internal endpoints as public
  if (rawPath.startsWith('/api/auth/internal/')) return false;

  if (rawPath.startsWith('/api/auth/')) return true;
  if (rawPath === '/api/realtime/events' && method === 'GET') return true;
  if (rawPath.startsWith('/api/admin/auth/')) return true;

  if (rawPath === '/api/payment/checkout/config' && method === 'GET') return true;
  if (rawPath === '/api/payment/checkout/webhook' && method === 'POST') return true;
  if (rawPath === '/api/payment/plans' && method === 'GET') return true;
  if (rawPath === '/api/payment/custom-plan-requests' && method === 'POST') return true;
  if (
    /^\/api\/payment\/plans\/[^/]+$/i.test(rawPath) &&
    rawPath !== '/api/payment/plans/seed' &&
    method === 'GET'
  ) {
    return true;
  }

  if (
    method === 'GET' &&
    /^\/api\/flipbook\/(public|preview-image|preview-card|customized-settings|customized_settings|background-assets|inline-svgs|resolve-map-url)(\/|$|\?)/i.test(
      rawPath
    )
  ) {
    return true;
  }
  if (
    method === 'POST' &&
    /^\/api\/flipbook\/(verify-credential|submit-lead)(\/|$|\?)/i.test(
      rawPath
    )
  ) {
    return true;
  }
  if (method === 'GET' && /^\/api\/(customized-editor|page-editor)\/public(\/|$)/i.test(rawPath)) return true;

  if (/^\/api\/analytics\//i.test(rawPath)) return true;

  if (
    method === 'GET' &&
    /^\/api\/flipbook\/books\/[a-f0-9]{24}\/(view-stats|ratings)$/i.test(rawPath)
  ) {
    return true;
  }
  if (
    method === 'POST' &&
    /^\/api\/flipbook\/books\/[a-f0-9]{24}\/record-view$/i.test(rawPath)
  ) {
    return true;
  }

  if (rawPath === '/api/flipbook/view-flipbook' || rawPath === '/api/flipbook/public-view') return true;

  if (
    method === 'GET' &&
    /^\/api\/(threed-models|3d-models|textures|presets)(\/|$)/i.test(rawPath)
  ) {
    return true;
  }
  if (
    method === 'GET' &&
    /^\/api\/(app|myflipibook)\/(templates|presets)(\/|$)/i.test(rawPath)
  ) {
    return true;
  }
  if (
    method === 'GET' &&
    /^\/api\/templates(\/|$)/i.test(rawPath)
  ) {
    return true;
  }
  if (
    method === 'GET' &&
    /^\/api\/flipbook\/books\/[^/]+\/pages(\/|$)/i.test(rawPath) &&
    req.query?.public === 'true'
  ) {
    return true;
  }

  if (rawPath === '/api/users/check-email' || rawPath === '/api/user/check-email') return true;
  if (method === 'GET' && /^\/api\/users?\/(by-id|by-email|search)(\/|$)/i.test(rawPath)) return true;
  if (method === 'GET' && /^\/api\/forum(\/|$)/i.test(rawPath)) return true;

  if (
    method === 'GET' &&
    /^\/api\/page-editor\/(map-geocode|map-tile|pixabay|ai-image\/status)(\/|$)/i.test(rawPath)
  ) {
    return true;
  }

  return false;
};

// Extracts and verifies user ACCESS JWT (RS256) or admin JWT (HS256), checks Redis negative cache
// AND authoritative MongoDB primary session state. Never uses refresh tokens on protected routes.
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

  if (!decoded && cookies.adminSessionToken) {
    const adminDecoded = verifyAdminToken(cookies.adminSessionToken);
    if (adminDecoded && (adminDecoded.email || adminDecoded.emailId || adminDecoded.userId)) {
      decoded = adminDecoded;
      isAdminSession = true;
    }
  }

  if (!decoded || (!decoded.userId && !decoded.id && !decoded._id && !decoded.emailId && !decoded.email && !decoded.sub)) {
    return {
      authenticated: false,
      hasRefreshCookie: Boolean(cookies.refreshToken),
      hadAccessToken: Boolean(accessToken)
    };
  }

  let authStatus;
  if (!isAdminSession && !decoded.sessionId) return { authenticated: false };
  if (!isAdminSession) {
    if (await isSessionRevokedInRedis(decoded.sessionId)) {
      return { authenticated: false, revoked: true };
    }
    authStatus = await sharePending(sessionReads, decoded.sessionId, () => checkAuthoritativeSession(decoded.sessionId));
    if (authStatus.unavailable) {
      return { authenticated: false, unavailable: true };
    }
    if (!authStatus.active || (authStatus.userId && ![authStatus.userId, authStatus.objectId].includes(decoded.userID || decoded.userId))) {
      return { authenticated: false, revoked: true };
    }
  }

  if (isAdminSession) {
    authStatus = await checkAdminSession(decoded.sessionId);
    if (authStatus.unavailable) return { authenticated: false, unavailable: true };
    if (!authStatus.active) return { authenticated: false, revoked: true };
  }

  const rawObjectId = authStatus?.objectId || decoded.id || decoded._id || null;
  const email = (authStatus?.email || decoded.emailId || decoded.email || '').toString().trim().toLowerCase() || null;

  return {
    authenticated: true,
    revoked: false,
    unavailable: false,
    isAdminSession,
    objectId: rawObjectId && /^[0-9a-fA-F]{24}$/.test(String(rawObjectId)) ? String(rawObjectId) : null,
    userId: (isAdminSession && authStatus.userId) || decoded.userID || decoded.userId || null,
    email,
    role: decoded.role || (isAdminSession ? 'admin' : 'user'),
    sessionId: decoded.sessionId || null
  };
};

// Main API Gateway auth middleware: strips ALL client-spoofed trust headers, verifies access identity,
// rejects revoked/unauthenticated private calls with 401 (or 503 on store outage), and enforces guards.
const gatewayAuthMiddleware = async (req, res, next) => {
  stripUntrustedIdentityHeaders(req.headers);

  const rawPath = (req.path || req.originalUrl?.split('?')[0] || '').toLowerCase();
  if (rawPath.startsWith('/api/auth/internal/')) {
    return res.status(403).json({
      success: false,
      code: 'FORBIDDEN',
      message: 'Internal authentication endpoints are not externally accessible.'
    });
  }

  const isPublic = isPublicApiRequest(req);
  const identity = await resolveGatewayIdentity(req);

  if (identity?.unavailable) {
    if (!isPublic) {
      return res.status(503).json({
        success: false,
        code: 'SESSION_STORE_UNAVAILABLE',
        message: 'Authentication service temporarily unavailable. Please retry.'
      });
    }
    return next();
  }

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

  if (identity?.authenticated) {
    req.gatewayUser = identity;

    // Enforce account suspension and expired-plan mutation blocks before downstream services
    if (!isPublic && !identity.isAdminSession) {
      const shouldCheckGuard =
        !rawPath.startsWith('/api/auth/') &&
        (requiresActivePlanForWrite(req) || !rawPath.startsWith('/api/payment/'));

      if (shouldCheckGuard) {
        const guard = await sharePending(planReads, identity.sessionId, () => fetchSubscriptionGuard(identity, req));
        if (!guard) {
          if (requiresActivePlanForWrite(req)) {
            return res.status(503).json({
              success: false,
              code: 'SUBSCRIPTION_CHECK_UNAVAILABLE',
              message: 'Unable to verify subscription status. Please retry shortly.'
            });
          }
        } else {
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
    const code = identity?.hadAccessToken || identity?.hasRefreshCookie
      ? 'TOKEN_EXPIRED'
      : 'AUTHENTICATION_REQUIRED';
    return res.status(401).json({
      success: false,
      code,
      message:
        code === 'TOKEN_EXPIRED'
          ? 'Access token expired or missing. Please refresh your session.'
          : 'Authentication required before accessing this endpoint.'
    });
  }

  return next();
};

// Proxy hook that strips spoofable headers and attaches HMAC-signed verified gateway identity headers.
const injectGatewayAuthHeaders = (proxyReq, req) => {
  for (const h of GATEWAY_IDENTITY_HEADERS) {
    try {
      proxyReq.removeHeader(h);
    } catch (_) {}
  }

  if (!req.gatewayUser?.authenticated) return;
  const { objectId, userId, email, role, isAdminSession, sessionId } = req.gatewayUser;

  proxyReq.setHeader('x-gateway-authenticated', '1');
  if (isAdminSession) proxyReq.setHeader('x-gateway-admin', '1');
  if (objectId) proxyReq.setHeader('x-user-object-id', objectId);
  if (userId) proxyReq.setHeader('x-user-id', String(userId));
  if (email) proxyReq.setHeader('x-user-email', email);
  if (role) proxyReq.setHeader('x-user-role', String(role));
  if (sessionId) proxyReq.setHeader('x-session-id', String(sessionId));

  const signed = signGatewayIdentity(req.gatewayUser);
  if (signed) {
    proxyReq.setHeader('x-gateway-ts', signed.ts);
    proxyReq.setHeader('x-gateway-sig', signed.sig);
  }
};

module.exports = {
  gatewayAuthMiddleware,
  injectGatewayAuthHeaders,
  isPublicApiRequest,
  resolveGatewayIdentity,
  isSessionRevokedInRedis,
  checkAuthoritativeSession,
  checkAdminSession,
  parseCookies,
  verifyRsaToken,
  verifyAdminToken
};
