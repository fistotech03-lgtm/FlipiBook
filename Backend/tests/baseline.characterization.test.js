const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');

// Generate ephemeral test RSA keypair in-memory before loading jwt modules
const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
process.env.RSA_PRIVATE_KEY = privateKey.export({ type: 'pkcs8', format: 'pem' });
process.env.RSA_PUBLIC_KEY = publicKey.export({ type: 'spki', format: 'pem' });
process.env.NODE_ENV = 'test';

const { generateToken, generateRefreshToken, verifyToken, verifyAccessToken, verifyRefreshToken } = require('../services/auth-service/src/utils/jwtHelper');
const { isPublicApiRequest, parseCookies } = require('../api-gateway/src/middlewares/gatewayAuthMiddleware');
const redisClient = require('../shared/redisClient');

test('baseline: auth jwtHelper signs and verifies RS256 tokens with strict type separation', () => {
  const access = generateToken({ id: '6767f4a29c1e8b3d4f0a12b3', userId: 'FLIPI0001', emailId: 'test@example.com' });
  const refresh = generateRefreshToken({ id: '6767f4a29c1e8b3d4f0a12b3', userId: 'FLIPI0001' });

  const decodedAccess = verifyAccessToken(access);
  const decodedRefresh = verifyRefreshToken(refresh);

  assert.equal(decodedAccess.userId, 'FLIPI0001');
  assert.equal(verifyToken(refresh), null); // Access verifier must reject refresh tokens
  assert.equal(decodedRefresh.type, 'refresh');
  assert.equal(verifyToken('invalid.jwt.token'), null);
});

test('baseline: gateway isPublicApiRequest allowlist preserves public vs private split', () => {
  assert.equal(isPublicApiRequest({ method: 'GET', path: '/api/auth/verify' }), true);
  assert.equal(isPublicApiRequest({ method: 'GET', path: '/api/payment/plans' }), true);
  assert.equal(isPublicApiRequest({ method: 'GET', path: '/api/templates/books' }), true);
  assert.equal(isPublicApiRequest({ method: 'GET', path: '/api/flipbook/list' }), false);
  assert.equal(isPublicApiRequest({ method: 'POST', path: '/api/flipbook/save-page' }), false);
});

test('baseline: parseCookies parses Cookie headers accurately', () => {
  const cookies = parseCookies('token=abc123; flipibook_logged_in=true; empty=');
  assert.equal(cookies.token, 'abc123');
  assert.equal(cookies.flipibook_logged_in, 'true');
  assert.equal(cookies.empty, '');
});

test('baseline: redisClient operates gracefully without REDIS_URL', () => {
  assert.equal(redisClient.isAvailable(), false);
  assert.equal(redisClient.getRedis(), null);
});
