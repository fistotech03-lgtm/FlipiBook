const jwt = require('jsonwebtoken');
const {
  JWT_ISSUER,
  JWT_AUDIENCE,
  ACCESS_TOKEN_TTL_SEC,
  SESSION_MAX_AGE_MS,
  REVOCATION_TTL_SEC,
  loadPublicKey,
  loadPrivateKey,
  hashToken,
  signAccessToken,
  signRefreshToken,
  verifyAccessToken,
  verifyRefreshToken
} = require('../../../../shared/utils/jwtContract');

// Load RSA keys on auth-service startup (only auth-service possesses privateKey)
const privateKey = loadPrivateKey();
const publicKey = loadPublicKey();

if (!privateKey || !publicKey) {
  throw new Error(
    '[JWT Helper] RSA keys are missing! Ensure RSA_PRIVATE_KEY and RSA_PUBLIC_KEY are set in environment variables or placed in the certs directory.'
  );
}

const generateToken = (payload, opts = {}) => {
  return signAccessToken(payload, { ...opts, privateKeyOverride: privateKey });
};

const generateRefreshToken = (payload, opts = {}) => {
  return signRefreshToken(payload, { ...opts, privateKeyOverride: privateKey }).token;
};

const generateRefreshTokenWithMeta = (payload, opts = {}) => {
  return signRefreshToken(payload, { ...opts, privateKeyOverride: privateKey });
};

const verifyToken = (token, opts = {}) => {
  return verifyAccessToken(token, { ...opts, publicKeyOverride: publicKey });
};

const verifyRefresh = (token, opts = {}) => {
  return verifyRefreshToken(token, { ...opts, publicKeyOverride: publicKey });
};

/**
 * Decode token payload without signature verification (audit/diagnostics only, never for authorization).
 */
const decodeToken = (token) => {
  if (!token) return null;
  try {
    return jwt.decode(token);
  } catch (_) {
    return null;
  }
};

module.exports = {
  JWT_ISSUER,
  JWT_AUDIENCE,
  ACCESS_TOKEN_TTL_SEC,
  SESSION_MAX_AGE_MS,
  REVOCATION_TTL_SEC,
  generateToken,
  generateRefreshToken,
  generateRefreshTokenWithMeta,
  verifyToken,
  verifyAccessToken: verifyToken,
  verifyRefreshToken: verifyRefresh,
  decodeToken,
  hashToken,
  publicKey,
  privateKey
};
