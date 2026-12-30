const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const { getAdminJwtSecret } = require('../../../../shared/utils/securityConfig');
const { ADMIN_SESSION_HOURS } = require('../../../../shared/utils/adminSessions');
const { verifyAdminToken } = require('../../../../shared/utils/jwtContract');

/**
 * Generate a unique Admin Session ID combining userId and randomHex.
 */
const generateAdminSessionId = (userId = '') => {
  const cleanUserId = String(userId || 'admin')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '');
  const randomHex = crypto.randomBytes(8).toString('hex');
  return `sess_${cleanUserId || 'admin'}_${randomHex}`;
};

/**
 * Sign Admin Session Token strictly using HS256 algorithm and configured secret.
 */
const signAdminSessionToken = (payload, expiresIn = `${ADMIN_SESSION_HOURS}h`) => {
  const secret = getAdminJwtSecret({ required: true });
  return jwt.sign(payload, secret, {
    algorithm: 'HS256',
    expiresIn
  });
};

/**
 * Verify Admin Session Token strictly using HS256 algorithm.
 */
const verifyAdminSessionToken = (token) => {
  return verifyAdminToken(token);
};

module.exports = {
  generateAdminSessionId,
  signAdminSessionToken,
  verifyAdminSessionToken
};
