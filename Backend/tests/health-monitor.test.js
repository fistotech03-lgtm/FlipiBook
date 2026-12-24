const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { randomBytes } = require('node:crypto');
const express = require('express');
const jwt = require('jsonwebtoken');
const { createHealthMonitor, probe } = require('../api-gateway/src/services/healthMonitor');
const { mountHealthRoutes } = require('../api-gateway/src/routes/healthRoutes');
const { emailPort } = require('../shared/emailClient');
const { SERVICES } = require('../api-gateway/src/config/gatewayConfig');
const { createEmailServer } = require('../services/email-service/src/server');

async function listen(t, server) {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  return 'http://127.0.0.1:' + server.address().port;
}

test('parallel checks cover all 12 services plus SMTP and Redis, and share a snapshot', async () => {
  const seen = [];
  const monitor = createHealthMonitor({
    check: async url => { seen.push(url); return 'ready'; },
    redisEnabled: true, ping: async () => true
  });
  const [a, b] = await Promise.all([monitor.read(), monitor.read()]);
  assert.equal(a, b);
  assert.equal(a.status, 'READY');
  assert.equal(new Set(seen).size, 13);
  assert.deepEqual(Object.keys(a.dependencies).sort(), [
    'adminUser','app','auth','communication','customizedEditor','email','myflipibook',
    'notification','pageEditor','payment','pdfEditor','redis','smtp','threedEditor'
  ]);
  assert.ok(a.dependencies.email.latencyMs >= 0);
  assert.ok(seen.includes(`http://127.0.0.1:${emailPort()}/health/ready`));
});

test('repeated failures warn once, recover and reset the counter', async t => {
  const warn = t.mock.method(console, 'warn', () => {});
  const info = t.mock.method(console, 'info', () => {});
  let failed = true;
  const monitor = createHealthMonitor({ redisEnabled: false, check: async url => {
    if (failed && url.endsWith(`:${emailPort()}/health/ready`)) throw new Error('offline');
    return 'ready';
  } });
  for (let i = 1; i <= 4; i++) {
    const result = await monitor.refresh();
    assert.equal(result.status, 'DEGRADED');
    assert.equal(result.dependencies.email.consecutiveFailures, i);
  }
  assert.equal(warn.mock.callCount(), 1);
  failed = false;
  const result = await monitor.refresh();
  assert.equal(result.dependencies.email.consecutiveFailures, 0);
  assert.equal(result.status, 'READY');
  assert.equal(info.mock.callCount(), 1);
});

test('public health is minimal, strict mode and critical outages return 503, admin details require signed super admin', async t => {
  process.env.ADMIN_JWT_SECRET = randomBytes(32).toString('hex');
  const app = express();
  let draining = false;
  let critical = false;
  const monitor = createHealthMonitor({
    redisEnabled: true, ping: async () => false,
    check: async url => critical && url === SERVICES.AUTH + '/health/ready' ? 'unavailable' : 'ready'
  });
  mountHealthRoutes(app, monitor, () => draining);
  const base = await listen(t, require('node:http').createServer(app));
  const get = (path, cookie = '') => fetch(base + path, { headers: { cookie } });
  const normal = await get('/health/ready');
  assert.equal(normal.status, 200);
  const body = await normal.json();
  assert.equal(body.status, 'DEGRADED');
  assert.deepEqual(Object.keys(body).sort(), ['degraded', 'service', 'status', 'timestamp']);
  assert.equal((await get('/health/ready?strict=true')).status, 503);
  assert.equal((await get('/health/instance').then(r => r.json())).instance, undefined);
  const admin = '/api/admin/health';
  const cookie = isSuperAdmin => 'adminSessionToken=' + jwt.sign(
    { userId: 'admin', sessionId: 'test', isSuperAdmin }, process.env.ADMIN_JWT_SECRET, { expiresIn: 60 });
  assert.equal((await get(admin)).status, 401);
  assert.equal((await get(admin, 'adminSessionToken=invalid')).status, 401);
  assert.equal((await get(admin, cookie(false))).status, 403);
  const details = await get(admin, cookie(true)).then(r => r.json());
  assert.equal(details.dependencies.redis.status, 'unavailable');
  assert.ok(details.metrics.latencyMs.health_auth);
  critical = true;
  await monitor.refresh();
  const down = await get('/health/ready');
  assert.equal(down.status, 503);
  assert.equal((await down.json()).status, 'UNAVAILABLE');
  draining = true;
  assert.equal((await get('/health/ready').then(r => r.json())).status, 'DRAINING');
  assert.equal((await get('/health')).status, 200);
});

for (const online of [true, false]) {
  test('SMTP probe caches provider ' + (online ? 'success' : 'failure') + ' without sending mail', async t => {
    let calls = 0;
    const delivery = {
      async verify() {
        calls++;
        if (!online) throw new Error('private details');
        return true;
      },
      send: () => assert.fail('Unexpected SMTP send'), close() {}
    };
    const base = await listen(t, createEmailServer({ keys: {}, delivery }));
    assert.equal(await probe(base + '/health/ready', 'email'), 'ready');
    const result = await probe(base + '/health/smtp');
    assert.equal(result.status, online ? 'ready' : 'unavailable');
    assert.equal(result.consecutiveFailures, online ? 0 : 1);
    assert.ok(result.checkedAt);
    assert.ok(result.latencyMs >= 0);
    assert.doesNotMatch(await fetch(base + '/health/smtp').then(r => r.text()), /private details/);
    assert.equal(calls, 1);
  });
}
