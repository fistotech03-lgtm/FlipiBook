const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');

const keys = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
process.env.RSA_PRIVATE_KEY = keys.privateKey.export({ type: 'pkcs8', format: 'pem' });
process.env.RSA_PUBLIC_KEY = keys.publicKey.export({ type: 'spki', format: 'pem' });
process.env.GATEWAY_INTERNAL_SECRET = crypto.randomBytes(32).toString('hex');
process.env.NODE_ENV = 'test';
const auth = require('../services/auth-service/src/utils/jwtHelper');
const { ownedBook } = require('../shared/utils/bookAccess');
const { editorSettings, viewerSettings } = require('../shared/utils/viewerSettings');
const { grantReader, canRead } = require('../shared/utils/readerGrant');
const { validateUpload } = require('../shared/utils/uploadValidation');
const { refreshLimiter } = require('../services/auth-service/src/middlewares/rateLimiter');
const { resolveGatewayIdentity } = require('../api-gateway/src/middlewares/gatewayAuthMiddleware');
const { requireComparisonFeature } = require('../shared/middlewares/entitlementGuard');
const subscriptions = require('../services/payment-services/src/controllers/subscriptionController');
const txModel = require('../shared/models/PaymentTransaction');
const planModel = require('../shared/models/Plan');
const subModel = require('../shared/models/UserSubscription');

function response() {
  return {
    statusCode: 200, headers: {},
    setHeader(key, value) { this.headers[key] = value; },
    status(num) { this.statusCode = num; return this; },
    json(body) { this.body = body; return this; }
  };
}

test('private book queries always require verified identity and a scalar identifier', () => {
  const req = { user: { userID: 'A' }, body: { userID: 'B', emailId: 'other@example.test' } };
  assert.deepEqual(ownedBook(req, { v_id: 'xyz' }).$and[0], { $or: [{ userID: 'A' }] });
  assert.deepEqual(ownedBook({ body: req.body }, { v_id: 'xyz' }), { _id: null });
  assert.deepEqual(ownedBook(req, { v_id: {} }), { _id: null });
  assert.equal(subscriptions.getAuthUser(req).emailId, null);
});

test('viewer and editor responses remove secrets, retaining editor invitation management', () => {
  const settings = { userEmail: 'owner', Visibility: { access: 'password', shareId: 'shared',
    inviteOnly: { emails: ['hidden'] }, password: 'hash', accessKey: 'hidden', otp: 'hidden' },
    Branding: { title: 'Title', nested: { accessKey: 'hidden' } }, leadForm: { enabled: true, leadNotification: 'hidden' } };
  const publicDoc = viewerSettings(settings);
  assert.deepEqual(publicDoc.Visibility, { access: 'password', shareId: 'shared', hasPassword: true });
  assert.equal(publicDoc.Branding.title, 'Title');
  assert.doesNotMatch(JSON.stringify(publicDoc), /hidden|owner|hash/);
  assert.ok(editorSettings(settings).Visibility.inviteOnly);
  assert.equal(editorSettings(settings).Visibility.accessKey, undefined);
  assert.equal(settings.Visibility.password, 'hash');
});

test('reader cookie is limited to a single book and excludes source documents', () => {
  const req = { headers: {} };
  grantReader(req, { cookie(key, val, opts) {
    assert.equal(opts.httpOnly, true);
    req.headers.cookie = key + '=' + val;
  } }, '/storage/A/books/default/Atlas/', ['A']);
  assert.equal(canRead(req, 'clientAssets/A/books/default/Atlas/pages/1.webp'), true);
  assert.equal(canRead(req, 'A/books/default/Other/pages/1.webp'), false);
  assert.equal(canRead(req, 'A/books/default/Atlas/source.pdf'), false);
  assert.equal(canRead(req, 'B/books/default/Atlas/pages/1.webp'), false);
  req.headers.cookie += 'x';
  assert.equal(canRead(req, 'A/books/default/Atlas/pages/1.webp'), false);
});

test('two editors behind one IP get separate refresh budgets', async () => {
  const tokens = ['one', 'two'].map(sessionId => auth.generateRefreshToken({ userId: 'A', sessionId, deviceId: 'd' }));
  async function run(token) {
    const res = response();
    await refreshLimiter({ path: '/refresh', ip: '192.0.2.1', headers: {}, cookies: { refreshToken: token } }, res, () => {});
    return res;
  }
  for (let i = 0; i < 15; i++) assert.equal((await run(tokens[0])).statusCode, 200);
  const limited = await run(tokens[0]);
  assert.equal(limited.statusCode, 429);
  assert.ok(Number(limited.headers['Retry-After']) > 0);
  assert.equal((await run(tokens[1])).statusCode, 200);
});

test('concurrent editor reads share one session lookup and recheck revocation on the next request', async t => {
  let calls = 0;
  const token = auth.generateToken({ userId: 'A', sessionId: 'busy', deviceId: 'd' });
  const req = { headers: { authorization: 'Bearer ' + token } };
  t.mock.method(global, 'fetch', async () => {
    calls++;
    return { ok: true, json: async () => ({ active: calls === 1, userId: 'A', email: 'owner@example.test' }) };
  });
  const results = await Promise.all(Array.from({ length: 40 }, () => resolveGatewayIdentity(req)));
  assert.equal(calls, 1);
  assert.ok(results.every(identity => identity.authenticated && identity.email === 'owner@example.test'));
  assert.equal((await resolveGatewayIdentity(req)).revoked, true);
  assert.equal(calls, 2);
});

test('file content validation accepts PDF and blocks mislabeled files', async () => {
  const buffer = Buffer.from('%PDF-1.7\n1 0 obj\n<<>>\nendobj\n%%EOF');
  await validateUpload({ originalname: 'test.pdf', buffer }, 'document');
  await assert.rejects(validateUpload({ originalname: 'test.png', buffer }, 'asset'), { statusCode: 415 });
  await assert.rejects(validateUpload({ originalname: 'test.pdf', buffer: Buffer.from('text') }, 'document'), { statusCode: 415 });
});

test('revocation with offline Redis and failed signup delivery complete the cleanup path', async t => {
  const mail = require('../services/auth-service/src/utils/emailService');
  t.mock.method(mail, 'sendSignupOtpEmail', async () => { throw new Error('delivery unavailable'); });
  const otp = require('../services/auth-service/src/utils/otpSecurityHelpers');
  const signup = require('../services/auth-service/src/models/signupOtp');
  const expire = t.mock.method(signup, 'updateOne', async () => ({}));
  const expiresAt = new Date();
  await assert.rejects(otp.deliverSignupCode('a@example.test', '123456', 'A', expiresAt), /delivery unavailable/);
  assert.equal(expire.mock.calls[0].arguments[0].otp, otp.hashOtp('123456'));
  assert.equal(expire.mock.calls[0].arguments[0].expiresAt, expiresAt);
  const cache = require('../services/auth-service/src/utils/redisAuthCache');
  assert.equal(await cache.markSessionRevokedInRedis('offline'), false);
});

test('Google identity requires verified email and matching audience', async t => {
  t.after(() => { delete process.env.GOOGLE_CLIENT_ID; });
  process.env.GOOGLE_CLIENT_ID = 'client';
  const otp = require('../services/auth-service/src/utils/otpSecurityHelpers');
  const data = { sub: 'sub', email: 'a@example.test', email_verified: true, aud: 'client' };
  const client = { verifyIdToken: async () => ({ getPayload: () => data }) };
  const check = () => otp.verifyGoogleIdentity({ credential: 'test' }, client);
  assert.equal((await check()).sub, 'sub');
  data.aud = 'other';
  assert.equal(await check(), null);
  data.aud = 'client';
  data.email_verified = false;
  assert.equal(await check(), null);
});

test('Google login reports a missing client ID separately from an invalid token', async t => {
  const { googleLogin } = require('../services/auth-service/src/controllers/loginController');
  const env = { ...process.env };
  t.after(() => { Object.assign(process.env, env); });
  delete process.env.GOOGLE_CLIENT_ID;
  delete process.env.VITE_GOOGLE_CLIENT_ID;
  const result = await googleLogin({ body: { accessToken: 'example' } }, response());
  assert.equal(result.statusCode, 503);
  assert.equal(result.body.code, 'GOOGLE_CLIENT_NOT_CONFIGURED');
});

test('browser Google access tokens require a matching client, expiry and verified Google account', async t => {
  const { verifyGoogleIdentity } = require('../services/auth-service/src/utils/otpSecurityHelpers');
  process.env.GOOGLE_CLIENT_ID = 'web-client';
  t.after(() => { delete process.env.GOOGLE_CLIENT_ID; });
  const info = { azp: 'web-client', sub: '123', expiry_date: Date.now() + 60000 };
  const profile = { sub: '123', email: 'reader@example.test', email_verified: true };
  const client = { getTokenInfo: async () => info };
  const check = () => verifyGoogleIdentity({ accessToken: 'example' }, client);
  const lookup = t.mock.method(global, 'fetch', async () => ({ ok: true, json: async () => profile }));
  assert.equal((await check()).email, profile.email);
  info.azp = 'other-client';
  assert.equal(await check(), null);
  info.azp = 'web-client';
  info.expiry_date = Date.now() - 1;
  assert.equal(await check(), null);
  assert.equal(lookup.mock.callCount(), 1);
  info.expiry_date = Date.now() + 60000;
  profile.sub = 'other';
  assert.equal(await check(), null);
  profile.sub = '123';
  profile.email_verified = false;
  assert.equal(await check(), null);
  client.getTokenInfo = async () => { throw Object.assign(new Error(), { response: { status: 400 } }); };
  assert.equal(await check(), null);
  client.getTokenInfo = async () => { throw new Error('offline'); };
  await assert.rejects(check(), { code: 'GOOGLE_VERIFICATION_UNAVAILABLE' });
});

test('a failed plan lookup blocks the feature', async t => {
  t.mock.method(subModel, 'findOne', () => { throw new Error('test database offline'); });
  const res = response();
  await requireComparisonFeature('previewPublishing')({ user: { userID: 'A' } }, res, () => assert.fail('allowed'));
  assert.equal(res.statusCode, 503);
});

test('only matching captured payments activate, retries and duplicate webhooks are safe', async t => {
  process.env.RAZORPAY_KEY_ID = 'rzp_test_example';
  process.env.RAZORPAY_KEY_SECRET = 'example';
  process.env.RAZORPAY_WEBHOOK_SECRET = 'events';
  let attempts = 0;
  t.mock.method(subscriptions, 'activateSubscriptionForUser', async data => {
    attempts++;
    assert.equal(data.plan.planId, 'gold');
    if (attempts === 1) throw new Error('transient database failure');
    return { planId: 'gold' };
  });
  const checkout = require('../services/payment-services/src/controllers/razorpayController');
  const plan = { planId: 'gold', name: 'Gold', tier: 3, price: 100, billingCycle: 'monthly' };
  assert.throws(() => checkout.computePlanOrderAmount(plan, 'lifetime'));
  assert.throws(() => checkout.computePlanOrderAmount({ ...plan, price: 0 }, 'monthly'));
  assert.equal(checkout.computePlanOrderAmount(plan, 'monthly').amountPaise, 11800);
  const tx = { _id: 'tx', userID: 'A', planId: 'gold', billingCycle: 'monthly', amount: 118, currency: 'INR',
    status: 'pending', gatewayOrderId: 'order_example', paymentGateway: 'razorpay', metadata: { amountPaise: 11800, mode: 'test' } };
  const payment = { id: 'pay_example', status: 'captured', captured: true, amount: 11800, currency: 'INR', order_id: tx.gatewayOrderId };
  const sign = (input, secret) => crypto.createHmac('sha256', secret).update(input).digest('hex');
  const req = { user: { userID: 'A' }, body: { razorpay_order_id: tx.gatewayOrderId, razorpay_payment_id: payment.id,
    razorpay_signature: sign('order_example|pay_example', 'example'), planId: 'other' } };
  t.mock.method(txModel, 'findOne', async q => (!q.userID || q.userID === tx.userID) && q.gatewayOrderId === tx.gatewayOrderId ? tx : null);
  t.mock.method(txModel, 'findOneAndUpdate', async (q, update) => {
    if (update.$set.status) Object.assign(tx, update.$set);
    return tx;
  });
  const release = t.mock.method(txModel, 'updateOne', async () => ({}));
  t.mock.method(planModel, 'findOne', async () => plan);
  t.mock.method(subModel, 'findOne', async () => ({ planId: 'gold' }));
  t.mock.method(global, 'fetch', async () => ({ ok: true, json: async () => payment }));
  const confirm = () => checkout.verifyRazorpayPayment(req, response());
  req.user.userID = 'B';
  assert.equal((await confirm()).statusCode, 404);
  req.user.userID = 'A';
  for (const [field, badValue] of Object.entries({ captured: false, amount: 100, currency: 'USD', order_id: 'other', id: 'pay_other' })) {
    const original = payment[field];
    payment[field] = badValue;
    assert.equal((await confirm()).statusCode, 409);
    payment[field] = original;
  }
  assert.equal(attempts, 0);
  assert.equal((await confirm()).statusCode, 503);
  assert.equal(release.mock.callCount(), 1);
  const done = await confirm();
  assert.equal(done.statusCode, 200);
  assert.equal(done.body.transaction.metadata, undefined);
  assert.equal((await confirm()).body.idempotentReplay, true);
  const body = { event: 'payment.captured', payload: { payment: { entity: payment } } };
  const rawBody = JSON.stringify(body);
  const headers = { 'x-razorpay-signature': sign(rawBody, 'events') };
  assert.equal((await checkout.handleRazorpayWebhook({ body, headers, rawBody }, response())).statusCode, 200);
  assert.equal((await checkout.handleRazorpayWebhook({ body, headers }, response())).statusCode, 400);
  assert.equal(attempts, 2);
  t.after(() => { process.env.NODE_ENV = 'test'; });
  process.env.NODE_ENV = 'production';
  assert.equal((await confirm()).statusCode, 503);
  assert.equal((await checkout.verifySandboxPayment(req, response())).statusCode, 403);
});

test('multiple PDF progress requests share one read but each checks its own identity', async t => {
  const queue = require('../services/customized-editor-service/src/services/queueService');
  t.after(() => queue.close());
  const controller = require('../services/customized-editor-service/src/controllers/resumableController');
  const reads = t.mock.method(queue, 'getJob', async jobId => ({
    jobId, ownerId: 'A', status: 'running', progress: 20, filePath: '/private/source'
  }));
  const get = userID => controller.getJobStatus({ params: { jobId: 'test' }, user: { userID } }, response());
  const results = await Promise.all([...Array.from({ length: 20 }, () => get('A')), get('B')]);
  assert.equal(reads.mock.callCount(), 1);
  assert.equal(results.pop().statusCode, 403);
  for (const result of results) {
    assert.equal(result.body.job.progress, 20);
    assert.equal(result.body.job.filePath, undefined);
    assert.equal(result.headers['Retry-After'], '3');
  }
});

test('book metadata updates require a matching owner and stop before changing settings', async t => {
  const info = require('../services/customized-editor-service/src/services/bookInfoService');
  const books = require('../shared/models/Flipbook');
  const settings = require('../shared/models/CustomizedSettings');
  t.mock.method(books, 'findOne', async query => {
    assert.deepEqual(query.$and[0], { $or: [{ userID: 'owner' }] });
    return null;
  });
  const write = t.mock.method(settings, 'findOneAndUpdate', async () => {});
  await assert.rejects(info.saveBookInfo({ v_id: 'book', userID: 'other' }, { customUserId: 'owner' }), /not found/);
  assert.equal(write.mock.callCount(), 0);
});

test('gateway preserves refresh cookie scope and identifies the service returning a 429', async t => {
  const http = require('node:http');
  const express = require('express');
  const { SERVICES } = require('../api-gateway/src/config/gatewayConfig');
  const { mountAuthProxy } = require('../api-gateway/src/routes/proxyRoutes');
  async function listen(handler) {
    const server = http.createServer(handler);
    await new Promise((resolve, reject) => server.on('error', reject).listen(0, '127.0.0.1', resolve));
    t.after(() => { server.closeAllConnections(); server.close(); });
    return 'http://127.0.0.1:' + server.address().port;
  }
  const previous = SERVICES.AUTH;
  t.after(() => { SERVICES.AUTH = previous; });
  SERVICES.AUTH = await listen((req, res) => {
    res.writeHead(429, { 'Retry-After': '12', 'Set-Cookie': 'refreshToken=demo; Path=/api/auth; HttpOnly' });
    res.end();
  });
  const app = express();
  mountAuthProxy(app);
  const server = await listen(app);
  const result = await fetch(server + '/api/auth/refresh', { method: 'POST' });
  assert.equal(result.status, 429);
  assert.equal(result.headers.get('retry-after'), '12');
  assert.match(result.headers.get('set-cookie'), /Path=\/api\/auth;/);
  assert.equal(result.headers.get('x-flipibook-rate-limit-source'), 'auth-service');
});

test('a public background grant only covers the selected gallery file', () => {
  const { signViewerMedia } = require('../shared/utils/readerGrant');
  const source = { image: '/storage/clientAssets/A/gallery/images/picture.png', private: '/storage/B/gallery/images/other.png' };
  const signed = signViewerMedia(source, ['A']);
  assert.equal(signed.private, source.private);
  const req = { query: { fb_media: new URL(signed.image, 'https://example.test').searchParams.get('fb_media') } };
  assert.equal(canRead(req, 'A/gallery/images/picture.png'), true);
  assert.equal(canRead(req, 'A/gallery/images/other.png'), false);
});

test('storage gateway serves the granted page but keeps source files and pending chunks private', async t => {
  const fs = require('node:fs/promises');
  const path = require('node:path');
  const http = require('node:http');
  const express = require('express');
  const root = await fs.mkdtemp(path.join(require('node:os').tmpdir(), 'fb-storage-test-'));
  const previous = process.env.STORAGE_PATH;
  process.env.STORAGE_PATH = await fs.realpath(root);
  t.after(async () => {
    if (previous) process.env.STORAGE_PATH = previous;
    else delete process.env.STORAGE_PATH;
    await fs.rm(root, { recursive: true, force: true });
  });
  const page = 'A/books/default/Atlas/pages/1.webp';
  const source = 'A/books/default/Atlas/source.pdf';
  const chunk = 'temp_chunks/part/01.part';
  for (const relative of [page, source, chunk]) {
    const file = path.join(root, relative);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, 'demo');
  }
  const app = express();
  require('../api-gateway/src/middlewares/storageMiddleware').mountStorageRoutes(app);
  const server = http.createServer(app);
  await new Promise((resolve, reject) => server.on('error', reject).listen(0, '127.0.0.1', resolve));
  t.after(() => { server.closeAllConnections(); server.close(); });
  const headers = {};
  const read = file => fetch('http://127.0.0.1:' + server.address().port + '/storage/' + file, { headers });
  assert.equal((await read(page)).status, 404);
  grantReader({ headers }, { cookie(key, value) { headers.cookie = key + '=' + value; } }, '/storage/A/books/default/Atlas/', ['A']);
  assert.equal((await read(page)).status, 200);
  assert.equal((await read(source)).status, 404);
  assert.equal((await read(chunk)).status, 404);
});

test('a private publication needs the signed-in owner and never falls back to book ID alone', async t => {
  const books = require('../shared/models/Flipbook');
  const { publishBook } = require('../services/myflipibook-service/src/controllers/bookController');
  const lookup = t.mock.method(books, 'findOne', async () => null);
  const result = await publishBook({ user: { userID: 'customerA' }, body: { v_id: 'other', userID: 'customerB' } }, response());
  assert.equal(result.statusCode, 404);
  assert.equal(lookup.mock.callCount(), 1);
  assert.deepEqual(lookup.mock.calls[0].arguments[0], { userID: 'customerA', v_id: 'other' });
});
