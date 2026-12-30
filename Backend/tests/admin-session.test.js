const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const { logs, add, addRole, superAdmin, call, login } = require('./helpers/adminHarness');
const shared = require('./helpers/adminHarness');
const { createAttemptLimiter } = require('../shared/utils/attemptLimiter');

const HOUR = 60 * 60 * 1000;
const me = (cookie) => call('GET', '/auth/me', { cookie }).then((res) => res.status);
let lastIp = 0;
const newIp = () => `198.51.100.${(lastIp += 1)}`;
const signIn = async (row, password = 'Old@12345') => (await login(row, password, { ip: newIp() })).cookie;

describe('sessions', () => {
  let root;
  let rootCookie;
  let row;
  beforeEach(async () => {
    addRole('Editor');
    root = await superAdmin();
    row = await add();
    rootCookie = await signIn(root);
  });

  it('last 12 hours and are not returned in the reply', async () => {
    const res = await login(row, 'Old@12345', { ip: newIp() });
    assert.equal(res.body.token, undefined);
    assert.ok(!res.text.includes(res.cookie.split('=')[1]));
    const { exp, iat } = jwt.decode(res.cookie.split('=')[1]);
    assert.equal(exp - iat, 12 * 3600);

    assert.equal(await me(res.cookie), 200);
    logs.at(-1).loginTime = new Date(Date.now() - 12 * HOUR - 1000);
    assert.equal(await me(res.cookie), 401);
  });

  it('end on logout, even for a copied cookie', async () => {
    const cookie = await signIn(row);
    assert.equal((await call('POST', '/auth/logout', { cookie })).status, 200);
    assert.equal(await me(cookie), 401);
  });

  it('are refused without a session record', async () => {
    const sign = (claims) => `adminSessionToken=${jwt.sign({ userId: root.userId, email: root.email, isSuperAdmin: true, ...claims }, process.env.ADMIN_JWT_SECRET)}`;
    assert.equal(await me(sign({})), 401);
    assert.equal(await me(sign({ sessionId: 'unknown' })), 401);
    assert.equal(await me(sign({ sessionId: { $ne: '' } })), 401);
  });

  it('sign-in fails, without a cookie, when the session cannot be saved', async () => {
    shared.failLogs = true;
    const res = await login(row, 'Old@12345', { ip: newIp() });
    assert.equal(res.status, 500);
    assert.equal(res.cookie, undefined);
    assert.ok(!res.text.includes('database offline'));
  });

  it('end everywhere when Super Admin resets, deactivates, changes the role of or deletes someone', async () => {
    const url = `/management-users/${row._id}`;
    const change = (method, path, body) => call(method, path, { cookie: rootCookie, body });
    for (const [label, run] of [
      ['reset', () => change('PATCH', `${url}/password`, { password: 'Old@12345' })],
      ['role', () => change('PUT', url, { designation: 'Editor' })],
      ['deactivate', () => change('PUT', url, { status: 'De-Active' })],
      ['delete', () => change('DELETE', url)]
    ]) {
      const cookies = [await signIn(row), await signIn(row)];
      const res = await run();
      assert.equal(res.status, 200, `${label} ${res.text}`);
      assert.deepEqual(await Promise.all(cookies.map(me)), [401, 401], label);
      assert.equal(logs.filter((log) => log.status === 'ACTIVE' && String(log.userObjectId) === String(row._id)).length, 0, label);
      row.status = 'Active';
    }
    assert.equal(await me(rootCookie), 200);
  });

  it('continue when only the name or permissions change', async () => {
    const cookie = await signIn(row);
    await call('PUT', `/management-users/${row._id}`, { cookie: rootCookie, body: { name: 'New', designation: row.designation, status: 'Active' } });
    assert.equal(row.name, 'New');
    assert.equal(await me(cookie), 200);
  });

  it('end on other devices when someone changes their own password', async () => {
    const [here, elsewhere] = [await signIn(row), await signIn(row)];
    const body = { currentPassword: 'Old@12345', newPassword: 'New@12345' };
    assert.equal((await call('POST', '/auth/change-password', { cookie: here, body })).status, 200);
    assert.equal(await me(here), 200);
    assert.equal(await me(elsewhere), 401);
  });
});

describe('failed sign-ins', () => {
  it('get the same reply whatever was wrong, and are recorded', async () => {
    const active = await add();
    const inactive = await add({ status: 'De-Active' });
    const replies = [
      await login(active, 'wrong', { ip: newIp() }),
      await login(inactive, 'Old@12345', { ip: newIp() }),
      await login({ userId: 'nobody-typed-secret' }, 'wrong', { ip: newIp() })
    ];
    for (const res of replies) {
      assert.equal(res.status, 401);
      assert.equal(res.text, replies[0].text);
    }
    assert.deepEqual(logs.map((log) => [log.eventType, log.status, log.userId]),
      [active, inactive, { userId: '' }].map((r) => ['FAILED_LOGIN', 'FAILED', r.userId]));
    assert.doesNotMatch(JSON.stringify(logs), /nobody-typed-secret/);
  });

  it('lock an account after 5, from any address and with its ID or email', async () => {
    const row = await add();
    const guesses = [row.userId, row.email, row.userId.toLowerCase(), row.email.toUpperCase(), row.userId];
    for (const userId of guesses) assert.equal((await login({ userId }, 'wrong', { ip: newIp() })).status, 401);
    const res = await login(row, 'Old@12345', { ip: newIp() });
    assert.equal(res.status, 429);
    assert.match(res.body.message, /15 minutes/);
    assert.equal((await login(await add(), 'Old@12345', { ip: newIp() })).status, 200);
  });

  it('lets no more than 5 guesses through when they are sent together', async () => {
    const row = await add();
    const results = await Promise.all(Array.from({ length: 12 }, () => login(row, 'wrong', { ip: newIp() })));
    assert.equal(results.filter((res) => res.status === 401).length, 5);
  });

  it('are forgotten after a successful sign-in', async () => {
    const row = await add();
    for (let round = 0; round < 2; round += 1) {
      for (let i = 0; i < 4; i += 1) assert.equal((await login(row, 'wrong', { ip: newIp() })).status, 401);
      assert.equal((await login(row, 'Old@12345', { ip: newIp() })).status, 200);
    }
  });

  it('block an address after 20, while successful sign-ins do not count', async () => {
    const row = await add();
    const ip = newIp();
    for (let i = 0; i < 3; i += 1) assert.equal((await login(row, 'Old@12345', { ip })).status, 200);
    const guess = (i) => login({ userId: `nobody${i}` }, 'wrong', { ip });
    const results = await Promise.all(Array.from({ length: 20 }, (_, i) => guess(i)));
    assert.ok(results.every((res) => res.status === 401));
    assert.equal((await guess(99)).status, 429);
    assert.equal((await login(row, 'Old@12345', { ip })).status, 429);
  });

  it('count again once the time is over', async () => {
    const limiter = createAttemptLimiter({ scope: 'test', max: 1, windowMs: 40 });
    assert.equal((await limiter.consume('a')).allowed, true);
    assert.equal((await limiter.consume('a')).allowed, false);
    await new Promise((resolve) => setTimeout(resolve, 60));
    assert.equal((await limiter.consume('a')).allowed, true);
  });
});

describe('gateway', () => {
  it('checks admin sessions with the auth service, using its real endpoint', async (t) => {
    process.env.GATEWAY_INTERNAL_SECRET = 'test_gateway_internal_hmac_secret_32_chars_67890';
    const { checkInternalAdminSessionStatus } = require('../services/auth-service/src/controllers/sessionController');
    const { resolveGatewayIdentity } = require('../api-gateway/src/middlewares/gatewayAuthMiddleware');
    const row = await add();
    const cookie = await signIn(row);
    const identify = () => resolveGatewayIdentity({ headers: { cookie } });

    let secret;
    t.mock.method(global, 'fetch', async (url, options) => {
      const res = { statusCode: 200, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; } };
      const sessionId = decodeURIComponent(String(url).split('/admin-session-status/')[1]);
      await checkInternalAdminSessionStatus({ params: { sessionId }, headers: secret ? { 'x-gateway-internal-secret': secret } : options.headers }, res);
      return { ok: res.statusCode === 200, status: res.statusCode, json: async () => res.body };
    });

    const identity = await identify();
    assert.equal(identity.authenticated, true);
    assert.equal(identity.isAdminSession, true);
    assert.equal(identity.email, row.email);

    secret = 'wrong';
    assert.equal((await identify()).unavailable, true);
    secret = undefined;
    row.status = 'De-Active';
    assert.equal((await identify()).revoked, true);
    row.status = 'Active';
    logs.at(-1).status = 'REVOKED';
    assert.equal((await identify()).revoked, true);
  });
});
