const test = require('node:test');
const assert = require('node:assert/strict');
const { generateKeyPairSync } = require('node:crypto');
const { once } = require('node:events');
const express = require('express');
const { requireSecureTransport, securityHeadersMiddleware, transportAllowed } =
  require('../api-gateway/src/config/gatewayConfig');
const { useSecureCookies } = require('../shared/utils/securityConfig');

process.env.NODE_ENV = 'production';
delete process.env.ALLOW_HTTP_PREVIEW;
delete process.env.COOKIE_SECURE;

test('production rejects HTTP before processing bodies and preserves trusted HTTPS requests', async t => {
  const app = express();
  app.set('trust proxy', 'loopback, linklocal, uniquelocal');
  app.use(requireSecureTransport, securityHeadersMiddleware);
  app.get('/health/ready', (req, res) => res.sendStatus(200));
  app.post('/api/auth/login', express.json(), (req, res) => res.json(req.body));
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const base = 'http://127.0.0.1:' + server.address().port;
  const login = proto => fetch(base + '/api/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-proto': proto },
    body: JSON.stringify({ sample: 'ordinary JSON' })
  });
  assert.equal((await fetch(base + '/health/ready')).status, 200);
  assert.equal((await fetch(base + '/api/admin/health')).status, 403);
  assert.equal((await login('http')).status, 403);
  assert.equal((await login('https, http')).status, 403);
  const response = await login('https');
  assert.equal(response.status, 200);
  assert.match(response.headers.get('strict-transport-security'), /max-age=31536000/);
  assert.deepEqual(await response.json(), { sample: 'ordinary JSON' });
  app.set('trust proxy', false);
  assert.equal((await login('https')).status, 403);
});

test('upgrade policy accepts TLS or a trusted TLS proxy, and keeps local development usable', () => {
  const req = { socket: {}, headers: { 'x-forwarded-proto': 'https' } };
  assert.equal(transportAllowed(req, () => false), false);
  assert.equal(transportAllowed(req, () => true), true);
  req.socket.encrypted = true;
  assert.equal(transportAllowed(req, () => false), true);
  process.env.NODE_ENV = 'development';
  try {
    assert.equal(transportAllowed({ socket: {}, headers: {} }), true);
    assert.equal(useSecureCookies({ headers: {} }), false);
    assert.equal(useSecureCookies({ headers: { 'x-forwarded-proto': 'https,http' } }), true);
  } finally {
    process.env.NODE_ENV = 'production';
  }
});

test('production session and CSRF cookies stay Secure across an internal HTTP hop', async () => {
  const pair = generateKeyPairSync('rsa', { modulusLength: 2048 });
  process.env.RSA_PRIVATE_KEY = pair.privateKey.export({ type: 'pkcs8', format: 'pem' });
  process.env.RSA_PUBLIC_KEY = pair.publicKey.export({ type: 'spki', format: 'pem' });
  const { setAuthCookies } = require('../services/auth-service/src/utils/networkCookieHelpers');
  const { issueCsrfToken } = require('../services/auth-service/src/controllers/sessionController');
  const req = { headers: { 'x-forwarded-proto': 'http', origin: 'http://example.test' } };
  const cookies = [];
  const res = {
    cookie(name, value, options) { cookies.push({ name, ...options }); },
    status() { return this; },
    json() {}
  };
  setAuthCookies(res, 'example', 'example', req);
  await issueCsrfToken(req, res);
  assert.equal(cookies.filter(item => item.name === 'flipibook_csrf').length, 2);
  assert.ok(cookies.every(item => item.secure && item.maxAge > 0));
});
