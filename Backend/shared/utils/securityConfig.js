const fs = require('fs');
const crypto = require('crypto');

const warnedKeys = new Set();

const warnOnce = (key, message) => {
  if (warnedKeys.has(key)) return;
  warnedKeys.add(key);
  console.warn(message);
};

const  isProduction = () => String(process.env.NODE_ENV || '').toLowerCase() === 'production';

// HTTP is available for local development and explicitly enabled, isolated previews.
const requiresHttps = () => isProduction() && process.env.ALLOW_HTTP_PREVIEW !== 'true';

// A downstream HTTP hop or a client-supplied Origin must never weaken a production cookie.
const useSecureCookies = (req) =>
  requiresHttps() || process.env.COOKIE_SECURE === 'true' || Boolean(req?.secure) ||
  req?.headers?.['x-forwarded-proto']?.split(',')[0].trim() === 'https';

/**
 * Read a secret from ENV or Docker Swarm secret file (`<VAR>_FILE`).
 * Never logs or exposes secret values.
 */
const readSecretEnv = (varName) => {
  const direct = process.env[varName];
  if (direct && String(direct).trim()) {
    return String(direct).trim();
  }
  const filePath = process.env[`${varName}_FILE`];
  if (filePath && String(filePath).trim()) {
    try {
      const content = fs.readFileSync(String(filePath).trim(), 'utf8').trim();
      if (content) return content;
    } catch (err) {
      warnOnce(`file:${varName}`, `[SecurityConfig] Failed reading ${varName}_FILE: ${err.message}`);
    }
  }
  return null;
};

/**
 * Normalize PEM key text (raw PEM, escaped \n, or base64-encoded PEM).
 */
const parsePemKey = (keyString) => {
  if (!keyString) return null;
  const trimmed = String(keyString).trim();
  if (trimmed.startsWith('-----BEGIN')) {
    return trimmed.replace(/\\n/g, '\n');
  }
  try {
    const decoded = Buffer.from(trimmed, 'base64').toString('utf8');
    if (decoded.includes('-----BEGIN')) return decoded;
  } catch (_) {}
  return trimmed.replace(/\\n/g, '\n');
};

/**
 * Resolve Redis connection URL from environment or Docker secret without hardcoded credentials.
 */
const getRedisUrl = () => {
  const url = readSecretEnv('REDIS_URL');
  if (!url) {
    if (isProduction() && String(process.env.ALLOW_MEMORY_FALLBACK || '').toLowerCase() !== 'true') {
      warnOnce('redis:missing', '[SecurityConfig] REDIS_URL is not configured in production environment.');
    }
    return null;
  }
  return url;
};

/**
 * Resolve Redis TLS options when rediss:// or REDIS_TLS=true is configured.
 */
const getRedisTlsOptions = (redisUrl) => {
  const wantsTls =
    (redisUrl && String(redisUrl).toLowerCase().startsWith('rediss://')) ||
    String(process.env.REDIS_TLS || '').toLowerCase() === 'true';
  if (!wantsTls) return undefined;

  const ca = parsePemKey(readSecretEnv('REDIS_TLS_CA'));
  const cert = parsePemKey(readSecretEnv('REDIS_TLS_CERT'));
  const key = parsePemKey(readSecretEnv('REDIS_TLS_KEY'));
  return {
    rejectUnauthorized: String(process.env.REDIS_TLS_REJECT_UNAUTHORIZED || 'true').toLowerCase() !== 'false',
    ...(ca ? { ca } : {}),
    ...(cert ? { cert } : {}),
    ...(key ? { key } : {})
  };
};

/**
 * Admin HS256 secret (zero hardcoded fallback). Fails fast in production.
 */
const getAdminJwtSecret = ({ required = false } = {}) => {
  const secret = readSecretEnv('ADMIN_JWT_SECRET') || readSecretEnv('JWT_SECRET');
  if (!secret) {
    if (isProduction() || required) {
      throw new Error('[SecurityConfig] ADMIN_JWT_SECRET environment variable (or ADMIN_JWT_SECRET_FILE) is required.');
    }
    warnOnce('admin:secret', '[SecurityConfig] ADMIN_JWT_SECRET is not set; admin HS256 session tokens will be rejected.');
    return null;
  }
  return secret;
};

/**
 * Shared internal secret used by API Gateway to HMAC-sign forwarded identity headers.
 */
const getGatewayInternalSecret = () => {
  const secret = readSecretEnv('GATEWAY_INTERNAL_SECRET');
  if (!secret) {
    if (isProduction()) {
      throw new Error('[SecurityConfig] GATEWAY_INTERNAL_SECRET environment variable (or _FILE) is required in production.');
    }
    warnOnce('gateway:secret', '[SecurityConfig] GATEWAY_INTERNAL_SECRET is not set; internal header HMAC verification unavailable.');
    return null;
  }
  return secret;
};

const GATEWAY_IDENTITY_HEADERS = Object.freeze([
  'x-gateway-authenticated',
  'x-gateway-admin',
  'x-gateway-ts',
  'x-gateway-sig',
  'x-user-object-id',
  'x-user-id',
  'x-user-email',
  'x-client-email',
  'x-admin-email',
  'x-user-role',
  'x-session-id'
]);

const stripUntrustedIdentityHeaders = (headers = {}) => {
  for (const h of GATEWAY_IDENTITY_HEADERS) {
    delete headers[h];
  }
};

const buildGatewaySignaturePayload = ({ ts, isAdminSession, objectId, userId, email, role, sessionId }) => {
  return [
    String(ts || ''),
    isAdminSession ? '1' : '0',
    String(objectId || ''),
    String(userId || ''),
    String(email || '').toLowerCase(),
    String(role || ''),
    String(sessionId || '')
  ].join('|');
};

const signGatewayIdentity = (identity, ts = Date.now()) => {
  const secret = getGatewayInternalSecret();
  if (!secret || !identity) return null;
  const payload = buildGatewaySignaturePayload({
    ts,
    isAdminSession: Boolean(identity.isAdminSession),
    objectId: identity.objectId,
    userId: identity.userId,
    email: identity.email,
    role: identity.role,
    sessionId: identity.sessionId
  });
  const sig = crypto.createHmac('sha256', secret).update(payload).digest('hex');
  return { ts: String(ts), sig };
};

const verifyGatewayIdentityHeaders = (headers = {}, maxSkewMs = 60000) => {
  if (headers['x-gateway-authenticated'] !== '1') return null;

  const secret = getGatewayInternalSecret();
  if (!secret) {
    return null;
  }

  const ts = String(headers['x-gateway-ts'] || '');
  const sig = String(headers['x-gateway-sig'] || '');
  if (!ts || !sig || !/^[0-9]+$/.test(ts) || !/^[0-9a-f]{64}$/i.test(sig)) {
    return null;
  }

  const age = Math.abs(Date.now() - Number(ts));
  if (!Number.isFinite(age) || age > maxSkewMs) {
    return null;
  }

  const expectedPayload = buildGatewaySignaturePayload({
    ts,
    isAdminSession: headers['x-gateway-admin'] === '1',
    objectId: headers['x-user-object-id'] || '',
    userId: headers['x-user-id'] || '',
    email: headers['x-user-email'] || '',
    role: headers['x-user-role'] || '',
    sessionId: headers['x-session-id'] || ''
  });
  const expectedSig = crypto.createHmac('sha256', secret).update(expectedPayload).digest('hex');

  const sigBuf = Buffer.from(sig, 'hex');
  const expBuf = Buffer.from(expectedSig, 'hex');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  return {
    isAdminSession: headers['x-gateway-admin'] === '1',
    objectId: headers['x-user-object-id'] || null,
    userId: headers['x-user-id'] || null,
    email: headers['x-user-email'] ? String(headers['x-user-email']).trim().toLowerCase() : null,
    role: headers['x-user-role'] || (headers['x-gateway-admin'] === '1' ? 'admin' : 'user'),
    sessionId: headers['x-session-id'] || null
  };
};

module.exports = {
  isProduction,
  requiresHttps,
  useSecureCookies,
  readSecretEnv,
  parsePemKey,
  getRedisUrl,
  getRedisTlsOptions,
  getAdminJwtSecret,
  getGatewayInternalSecret,
  GATEWAY_IDENTITY_HEADERS,
  stripUntrustedIdentityHeaders,
  signGatewayIdentity,
  verifyGatewayIdentityHeaders
};
