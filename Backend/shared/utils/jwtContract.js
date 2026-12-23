const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const {
  readSecretEnv,
  parsePemKey,
  getAdminJwtSecret,
  verifyGatewayIdentityHeaders
} = require('./securityConfig');

const JWT_ISSUER = process.env.JWT_ISSUER || 'flipibook-auth';
const JWT_AUDIENCE = process.env.JWT_AUDIENCE || 'flipibook-api';
const SESSION_MAX_AGE_DAYS = Math.max(1, Number(process.env.SESSION_MAX_AGE_DAYS) || 7);
const SESSION_MAX_AGE_MS = SESSION_MAX_AGE_DAYS * 24 * 60 * 60 * 1000;
const LEGACY_ACCESS_MAX_SEC = Math.max(900, Number(process.env.LEGACY_ACCESS_TOKEN_MAX_SEC) || 3600);
const REVOCATION_TTL_SEC = LEGACY_ACCESS_MAX_SEC + 120; // Covers remaining 1h legacy access tokens + skew

const parseDurationSeconds = (raw, fallbackSec) => {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) return Math.floor(raw);
  const str = String(raw || '').trim().toLowerCase();
  const match = str.match(/^(\d+)\s*(s|m|h|d)?$/);
  if (!match) return fallbackSec;
  const val = Number(match[1]);
  const unit = match[2] || 's';
  const mult = unit === 'd' ? 86400 : unit === 'h' ? 3600 : unit === 'm' ? 60 : 1;
  return Math.max(60, val * mult);
};

const ACCESS_TOKEN_TTL_SEC = parseDurationSeconds(process.env.ACCESS_TOKEN_TTL || '15m', 15 * 60);

let cachedPublicKey = null;
let cachedPrivateKey = null;

const resolvePublicKeyCandidates = () => [
  path.resolve(__dirname, '../../services/auth-service/certs/public.pem'),
  path.resolve(process.cwd(), 'services/auth-service/certs/public.pem'),
  path.resolve(process.cwd(), 'Backend/services/auth-service/certs/public.pem')
];

const loadPublicKey = ({ forceReload = false } = {}) => {
  if (cachedPublicKey && !forceReload) return cachedPublicKey;
  let pub = parsePemKey(readSecretEnv('RSA_PUBLIC_KEY'));
  if (!pub) {
    for (const candidate of resolvePublicKeyCandidates()) {
      try {
        if (fs.existsSync(candidate)) {
          pub = fs.readFileSync(candidate, 'utf8');
          break;
        }
      } catch (_) {}
    }
  }
  cachedPublicKey = pub || null;
  return cachedPublicKey;
};

/**
 * Only auth-service should load or possess the RSA private signing key.
 */
const loadPrivateKey = ({ forceReload = false } = {}) => {
  if (cachedPrivateKey && !forceReload) return cachedPrivateKey;
  let priv = parsePemKey(readSecretEnv('RSA_PRIVATE_KEY'));
  if (!priv) {
    const candidates = [
      path.resolve(__dirname, '../../services/auth-service/certs/private.pem'),
      path.resolve(process.cwd(), 'services/auth-service/certs/private.pem'),
      path.resolve(process.cwd(), 'Backend/services/auth-service/certs/private.pem')
    ];
    for (const candidate of candidates) {
      try {
        if (fs.existsSync(candidate)) {
          priv = fs.readFileSync(candidate, 'utf8');
          break;
        }
      } catch (_) {}
    }
  }
  cachedPrivateKey = priv || null;
  return cachedPrivateKey;
};

const hashToken = (token) => {
  if (!token) return '';
  return crypto.createHash('sha256').update(String(token)).digest('hex');
};

const capExpiresInSeconds = (desiredSec, absoluteExpiresAt = null) => {
  if (!absoluteExpiresAt) return desiredSec;
  const deadlineMs = new Date(absoluteExpiresAt).getTime();
  if (!Number.isFinite(deadlineMs)) return desiredSec;
  const remainingSec = Math.floor((deadlineMs - Date.now()) / 1000);
  if (remainingSec <= 0) {
    throw new Error('Session absolute expiry exceeded');
  }
  return Math.min(desiredSec, remainingSec);
};

const buildSubject = (payload = {}) => {
  const raw = payload.sub || payload.userId || payload.userID || payload.id || payload._id || payload.emailId;
  return raw ? String(raw) : undefined;
};

const signAccessToken = (payload = {}, { absoluteExpiresAt = null, privateKeyOverride = null } = {}) => {
  const priv = privateKeyOverride || loadPrivateKey();
  if (!priv) throw new Error('[JWTContract] RSA private key unavailable for access token signing.');

  const ttlSec = capExpiresInSeconds(ACCESS_TOKEN_TTL_SEC, absoluteExpiresAt);
  const jti = crypto.randomUUID();
  const sub = buildSubject(payload);

  const claims = {
    ...payload,
    type: 'access',
    jti,
    ...(sub ? { sub } : {})
  };
  delete claims.exp;
  delete claims.iat;
  delete claims.iss;
  delete claims.aud;

  return jwt.sign(claims, priv, {
    algorithm: 'RS256',
    issuer: JWT_ISSUER,
    audience: JWT_AUDIENCE,
    expiresIn: ttlSec
  });
};

const signRefreshToken = (payload = {}, { absoluteExpiresAt = null, jti = null, privateKeyOverride = null } = {}) => {
  const priv = privateKeyOverride || loadPrivateKey();
  if (!priv) throw new Error('[JWTContract] RSA private key unavailable for refresh token signing.');

  const sessionMaxSec = Math.floor(SESSION_MAX_AGE_MS / 1000);
  const ttlSec = capExpiresInSeconds(sessionMaxSec, absoluteExpiresAt);
  const tokenJti = jti || crypto.randomUUID();
  const sub = buildSubject(payload);
  const familyId = payload.familyId || payload.sessionId || null;

  const claims = {
    ...payload,
    type: 'refresh',
    jti: tokenJti,
    ...(familyId ? { familyId } : {}),
    ...(sub ? { sub } : {})
  };
  delete claims.exp;
  delete claims.iat;
  delete claims.iss;
  delete claims.aud;

  return {
    token: jwt.sign(claims, priv, {
      algorithm: 'RS256',
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
      expiresIn: ttlSec
    }),
    jti: tokenJti,
    expiresAt: new Date(Date.now() + ttlSec * 1000)
  };
};

const verifyRsaWithContract = (token, { expectedType, allowLegacyClaims, ignoreExpiration = false, publicKeyOverride = null } = {}) => {
  if (!token || typeof token !== 'string') return null;
  const pub = publicKeyOverride || loadPublicKey();
  if (!pub) return null;

  const legacyAllowed =
    allowLegacyClaims !== undefined
      ? Boolean(allowLegacyClaims)
      : String(process.env.ALLOW_LEGACY_JWT_CLAIMS || 'false').toLowerCase() === 'true';

  let decoded = null;
  try {
    decoded = jwt.verify(token, pub, {
      algorithms: ['RS256'],
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
      ignoreExpiration
    });
  } catch (err) {
    if (legacyAllowed && (err?.message?.includes('jwt issuer invalid') || err?.message?.includes('jwt audience invalid'))) {
      try {
        decoded = jwt.verify(token, pub, { algorithms: ['RS256'], ignoreExpiration });
      } catch (_) {
        return null;
      }
    } else {
      return null;
    }
  }

  if (!decoded || typeof decoded !== 'object') return null;

  if (expectedType === 'access') {
    if (decoded.type === 'refresh') return null;
    if (decoded.type && decoded.type !== 'access') return null;
  } else if (expectedType === 'refresh') {
    if (decoded.type !== 'refresh') return null;
  }

  if (!decoded.sub && !decoded.userId && !decoded.userID && !decoded.id && !decoded._id && !decoded.emailId) {
    return null;
  }

  return decoded;
};

const verifyAccessToken = (token, opts = {}) => {
  return verifyRsaWithContract(token, { ...opts, expectedType: 'access' });
};

const verifyRefreshToken = (token, opts = {}) => {
  return verifyRsaWithContract(token, { ...opts, expectedType: 'refresh' });
};

const verifyAdminToken = (token) => {
  if (!token || typeof token !== 'string') return null;
  const secret = getAdminJwtSecret();
  if (!secret) return null;
  try {
    return jwt.verify(token, secret, { algorithms: ['HS256'] });
  } catch (_) {
    return null;
  }
};

/**
 * Safely attach trusted API Gateway identity ONLY after HMAC verification + timestamp window check.
 */
const attachTrustedGatewayIdentity = (req) => {
  const verified = verifyGatewayIdentityHeaders(req.headers);
  if (!verified) return false;

  req.user = {
    ...(req.user || {}),
    userID: verified.userId && !/^[0-9a-fA-F]{24}$/.test(verified.userId) ? verified.userId : req.user?.userID,
    userId: req.user?.userId || verified.userId || verified.objectId,
    id: req.user?.id || verified.objectId,
    _id: req.user?._id || verified.objectId,
    emailId: req.user?.emailId || verified.email,
    role: req.user?.role || verified.role,
    sessionId: req.user?.sessionId || verified.sessionId,
    isAdminSession: verified.isAdminSession
  };
  return true;
};

module.exports = {
  JWT_ISSUER,
  JWT_AUDIENCE,
  ACCESS_TOKEN_TTL_SEC,
  SESSION_MAX_AGE_DAYS,
  SESSION_MAX_AGE_MS,
  REVOCATION_TTL_SEC,
  loadPublicKey,
  loadPrivateKey,
  hashToken,
  capExpiresInSeconds,
  signAccessToken,
  signRefreshToken,
  verifyAccessToken,
  verifyRefreshToken,
  verifyAdminToken,
  attachTrustedGatewayIdentity
};
