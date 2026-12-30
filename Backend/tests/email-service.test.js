const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { once } = require('node:events');
const { createEmailServer } = require('../services/email-service/src/server');
const { sendEmail, signRequest, EMAIL_PATH, MAX_BYTES } = require('../shared/emailClient');
const { createChildEnvironment } = require('../scripts/emailEnvironment');
const { sendOtpEmail, sendSignupOtpEmail } = require('../services/auth-service/src/utils/emailService');
const { leadMessages } = require('../services/email-service/src/templates/lead');

process.env.NODE_ENV = 'test';
const auth = randomUUID();
const editor = randomUUID();
const admin = randomUUID();
const keys = { auth, editor, admin };

async function setup(t, delivery) {
  const sent = [];
  const server = createEmailServer({
    keys,
    delivery: delivery === null ? null : { send: delivery || (async message => sent.push(message)), close() {} }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const port = server.address().port;
  process.env.EMAIL_SERVICE_PORT = String(port);
  process.env.EMAIL_AUTH_SECRET = auth;
  process.env.EMAIL_EDITOR_SECRET = editor;
  process.env.EMAIL_ADMIN_SECRET = admin;
  return { sent, url: 'http://127.0.0.1:' + port };
}

const sample = {
  type: 'lead', ownerEmail: 'owner@example.org', flipbookName: 'Winter <Sale>',
  leadId: 'abc', submittedAt: new Date().toISOString(), viewerName: 'J & J',
  viewerEmail: 'visitor@example.org', leadData: {
    '<Note>': '<script>alert(1)</script>', products: [{ name: ['<img>'], image: 'javascript:alert(1)' }]
  }
};

test('cluster restricts SMTP configuration and gives each caller only its own secret', () => {
  process.env.EMAIL_APP_PASSWORD = 'test-stub';
  process.env.MONGO_URI = 'test-only';
  const env = createChildEnvironment();
  assert.equal(env('EMAIL').EMAIL_APP_PASSWORD, 'test-stub');
  assert.equal(env('EMAIL').MONGO_URI, undefined);
  for (const service of ['GATEWAY', 'AUTH', 'CUSTOM_ED']) assert.equal(env(service).EMAIL_APP_PASSWORD, '');
  assert.equal(env('AUTH').EMAIL_AUTH_SECRET, env('EMAIL').EMAIL_AUTH_SECRET);
  assert.equal(env('CUSTOM_ED').EMAIL_EDITOR_SECRET, env('EMAIL').EMAIL_EDITOR_SECRET);
  assert.notEqual(env('AUTH').EMAIL_AUTH_SECRET, env('CUSTOM_ED').EMAIL_EDITOR_SECRET);
  assert.equal(env('AUTH').EMAIL_EDITOR_SECRET, '');
  assert.equal(env('CUSTOM_ED').EMAIL_AUTH_SECRET, '');
  assert.equal(env('GATEWAY').EMAIL_AUTH_SECRET, '');
  assert.equal(env('GATEWAY').EMAIL_EDITOR_SECRET, '');
  assert.equal(env('ADMIN_USER').EMAIL_ADMIN_SECRET, env('EMAIL').EMAIL_ADMIN_SECRET);
  for (const service of ['GATEWAY', 'AUTH', 'CUSTOM_ED']) assert.equal(env(service).EMAIL_ADMIN_SECRET, '');
  delete process.env.MONGO_URI;
});

test('all OTP purposes use the private API and escape names in HTML', async t => {
  const { sent, url } = await setup(t);
  assert.equal((await fetch(url + '/health/ready')).status, 200);
  await sendSignupOtpEmail('user@example.org', '123456', '<b>A & B</b>');
  await sendOtpEmail('user@example.org', '234567');
  await sendOtpEmail('user@example.org', '345678', 'add-password');
  await sendOtpEmail('user@example.org', '456789', 'device-logout');
  await sendEmail('editor', { type: 'visibility', to: 'user@example.org', otp: '5678' });
  assert.match(sent[0].html, /&lt;b&gt;A &amp; B&lt;\/b&gt;/);
  assert.match(sent[0].text, /123456/);
  assert.deepEqual(sent.map(m => m.subject), [
    'Verify your Flipbook account', 'Flipbook Password Reset Code',
    'Add a password to your Flipbook account', 'Confirm device sign-out for Flipbook',
    'Flipbook visibility verification code'
  ]);
  assert.match(sent[4].html, /5678/);
});

test('the admin service can send only admin reset codes, and nobody else can', async t => {
  const { sent } = await setup(t);
  const code = { type: 'admin-password-reset', to: 'staff@example.org', otp: '123456' };
  await sendEmail('admin', code);
  assert.equal(sent[0].subject, 'FlipiBook Admin Password Reset Code');
  assert.match(sent[0].text, /123456/);
  await assert.rejects(sendEmail('auth', code));
  await assert.rejects(sendEmail('admin', { ...code, type: 'password-reset' }));
});

test('rejects unsigned, altered, expired, replayed and out-of-scope mail requests', async t => {
  const { sent, url } = await setup(t);
  const body = JSON.stringify({ type: 'signup', to: 'user@example.org', otp: '123456' });
  const request = (timestamp = String(Date.now())) => {
    const nonce = randomUUID();
    return {
      method: 'POST', body,
      headers: {
        'content-type': 'application/json',
        'x-email-caller': 'auth', 'x-email-timestamp': timestamp, 'x-email-nonce': nonce,
        'x-email-signature': signRequest(auth, 'auth', timestamp, nonce, body)
      }
    };
  };
  const post = async options => (await fetch(url + EMAIL_PATH, options)).status;
  const valid = request();
  assert.equal(await post({ ...valid, headers: { 'content-type': 'application/json' } }), 401);
  assert.equal(await post({ ...valid, body: body.replace('123456', '123457') }), 401);
  assert.equal(await post(request(String(Date.now() - 60000))), 401);
  assert.equal(await post({ ...valid, body: 'x'.repeat(MAX_BYTES + 1) }), 413);
  assert.equal(await post(valid), 204);
  assert.equal(await post(valid), 401);
  await assert.rejects(sendEmail('editor', JSON.parse(body)));
  await assert.rejects(sendEmail('auth', sample));
  await assert.rejects(sendEmail('auth', { type: 'raw', html: '<b>test</b>' }));
  await assert.rejects(sendOtpEmail('to@example.org,other@example.org', '123456'));
  await assert.rejects(sendOtpEmail('to@example.org\r\nBcc: other@example.org', '123456'));
  await assert.rejects(sendOtpEmail('to@example.org', '1'));
  assert.equal(sent.length, 1);
});

test('lead rendering honors saved recipients, deduplicates CC, escapes content and supports placeholders', async t => {
  const { sent } = await setup(t);
  await sendEmail('editor', { ...sample, notification: {
    primaryRecipient: 'Team@example.org', additionalRecipients: ['team@example.org', 'cc@example.org'],
    subject: '{flipbookName} #{leadId}', viewerSubject: 'Thanks {name} for {flipbookname}',
    viewerMessage: 'Hello <b>{name}</b>'
  } });
  assert.equal(sent[0].to, 'team@example.org');
  assert.deepEqual(sent[0].cc, ['cc@example.org']);
  assert.equal(sent[0].subject, 'Winter <Sale> #abc');
  assert.equal(sent[1].to, sample.viewerEmail);
  assert.equal(sent[1].subject, 'Thanks J & J for Winter <Sale>');
  assert.match(sent[1].html, /Hello &lt;b&gt;J &amp; J&lt;\/b&gt;/);
  assert.doesNotMatch(sent[0].html, /<script>|javascript:|<img>/);
  assert.equal(leadMessages({ ...sample, notification: { enabled: false } }).length, 0);
  assert.equal(leadMessages({ ...sample, notification: { sendToViewer: false } }).length, 1);
  assert.equal(leadMessages(sample)[0].to, sample.ownerEmail);
  assert.throws(() => leadMessages({ ...sample, notification: { subject: 'Subject\nBcc: evil' } }));
  assert.throws(() => leadMessages({ ...sample, notification: { primaryRecipient: 'a@x.com,b@x.com' } }));
});

test('limits OTP sends per address and keeps failures generic', async t => {
  const { sent } = await setup(t);
  for (let i = 0; i < 5; i++) await sendOtpEmail('user@example.org', '123456');
  await assert.rejects(sendOtpEmail('USER@example.org', '123456'), /Unable to send email/);
  assert.equal(sent.length, 5);
});

test('missing credentials and SMTP errors never produce success or expose provider details', async t => {
  const { url } = await setup(t, null);
  assert.equal((await fetch(url + '/health')).status, 200);
  assert.equal((await fetch(url + '/health/ready')).status, 503);
  await assert.rejects(sendOtpEmail('user@example.org', '123456'));
  await setup(t, async () => { throw new Error('test-provider-sensitive'); });
  await assert.rejects(sendOtpEmail('user@example.org', '123456'), {
    message: 'Unable to send email. Please try again later.'
  });
});

function response() {
  return {
    status(code) { this.code = code; return this; },
    json(body) { this.body = body; return this; }
  };
}

test('public lead submissions use the stored form, ignore forged notification settings, and return before SMTP', async t => {
  const { submitLead } = require('../services/customized-editor-service/src/controllers/customizedEditorController');
  const Flipbook = require('../shared/models/Flipbook');
  const Lead = require('../shared/models/Lead');
  const Settings = require('../shared/models/CustomizedSettings');
  const settings = new Settings({
    v_id: 'book123', userID: 'F1', userEmail: 'owner@example.org',
    leadForm: {
      enabled: true,
      fields: [{ type: 'name', label: 'Full name' }, { type: 'email', label: 'Contact' }],
      leadNotification: { primaryRecipient: 'sales@example.org', subject: 'New {flipbookName}' }
    }
  });
  const guard = require('../shared/middlewares/entitlementGuard');
  const ownerPlan = { features: { leadForm: true }, flags: {} };
  t.mock.method(guard, 'resolveEntitlementsForRequest', async ({ user }) => {
    assert.equal(user.userID, 'F1');
    return ownerPlan;
  });
  const book = { v_id: settings.v_id, userID: 'F1', flipbookName: 'Book', isPublished: true };
  const { promise: releasing, resolve: release } = Promise.withResolvers();
  const { promise: submitted, resolve: received } = Promise.withResolvers();
  const mail = [];
  await setup(t, async message => {
    mail.push(message);
    if (mail.length === 2) received();
    await releasing;
  });
  t.after(release);
  t.mock.method(Flipbook, 'findOne', async () => book);
  t.mock.method(Flipbook, 'updateOne', async () => ({}));
  t.mock.method(Settings, 'findOne', () => ({ select: async () => settings }));
  t.mock.method(Lead, 'create', async data => ({ ...data, leadId: 'abc' }));
  const fetchOriginal = global.fetch;
  t.mock.method(global, 'fetch', (url, opts) => {
    if (url.endsWith('/api/notifications/internal/lead-submitted')) return Promise.resolve({ ok: true });
    return fetchOriginal(url, opts);
  });
  const result = await submitLead({
    body: {
      v_id: book.v_id,
      userEmail: 'forged@example.org',
      leadNotification: { primaryRecipient: 'forged@example.org', subject: 'Forged' },
      leadData: { 'Full name': 'Reader', Contact: 'real@example.org', Other: 'forged@example.org' },
      rawLeadData: { email: 'forged@example.org' }
    },
    headers: {}
  }, response());
  assert.equal(result.code, 200);
  assert.equal(result.body.leadId, 'abc');
  await Promise.race([submitted, require('node:timers/promises').setTimeout(2000, null, { ref: false })]);
  release();
  assert.deepEqual(mail.map(message => message.to), ['sales@example.org', 'real@example.org']);
  assert.equal(mail[0].subject, 'New Book');
  ownerPlan.features.leadForm = false;
  const denied = await submitLead({ body: { v_id: book.v_id, leadData: { Contact: 'other@example.org' } }, headers: {} }, response());
  assert.equal(denied.code, 403);
  assert.equal(Lead.create.mock.callCount(), 1);
});

test('visibility verification checks ownership, expires challenges, and consumes a delivered code only once', async t => {
  const { sendVisibilityOtp, verifyVisibilityOtp } =
    require('../services/customized-editor-service/src/controllers/visibilityOtpController');
  const Flipbook = require('../shared/models/Flipbook');
  const Challenge = require('../services/customized-editor-service/src/models/visibilityOtp');
  const { sent } = await setup(t);
  const req = { user: { userID: 'F1', emailId: 'owner@example.org' }, body: { v_id: 'book123', emailId: 'fake@example.org' } };
  let saved;
  t.mock.method(Flipbook, 'findOne', filter => {
    assert.deepEqual(filter, { userID: 'F1', v_id: 'book123' });
    return { select: () => ({ lean: async () => ({ _id: 'book-id' }) }) };
  });
  t.mock.method(Challenge, 'updateOne', async (filter, update) => {
    saved = { _id: filter._id, ...update.$set };
  });
  t.mock.method(Challenge, 'findOneAndUpdate', async (filter, update) => {
    assert.equal(filter.attempts.$lt, 5);
    assert.equal(update.$inc.attempts, 1);
    if (saved && saved.expiresAt > filter.expiresAt.$gt) return saved;
  });
  t.mock.method(Challenge, 'deleteOne', async filter => {
    if (saved && saved.hash === filter.hash && filter._id === saved._id) {
      saved = null;
      return { deletedCount: 1 };
    }
    return { deletedCount: 0 };
  });
  assert.equal((await sendVisibilityOtp(req, response())).code, 403);
  assert.equal(sent.length, 0);
  req.body.emailId = req.user.emailId;
  assert.equal((await sendVisibilityOtp(req, response())).code, 200);
  assert.equal(sent[0].to, req.user.emailId);
  const code = sent[0].text.match(/code is: (\d{4})\b/)[1];
  assert.notEqual(saved.hash, code);
  assert(saved.expiresAt.getTime() > Date.now() + 590000);
  req.body.otp = code;
  const results = await Promise.all([verifyVisibilityOtp(req, response()), verifyVisibilityOtp(req, response())]);
  assert.deepEqual(results.map(r => r.code).sort(), [200, 400]);
  assert.equal((await verifyVisibilityOtp(req, response())).code, 400);
  assert.equal((await sendVisibilityOtp(req, response())).code, 200);
  saved.expiresAt = new Date(0);
  req.body.otp = sent[1].text.match(/code is: (\d{4})\b/)[1];
  assert.equal((await verifyVisibilityOtp(req, response())).code, 400);
});

test('gateway requires a session for visibility OTPs and keeps public lead submissions available', () => {
  const { isPublicApiRequest } = require('../api-gateway/src/middlewares/gatewayAuthMiddleware');
  for (const action of ['send-visibility-otp', 'verify-visibility-otp']) {
    assert.equal(isPublicApiRequest({ method: 'POST', path: '/api/flipbook/' + action }), false);
  }
  assert.equal(isPublicApiRequest({ method: 'POST', path: '/api/flipbook/submit-lead' }), true);
});

test('auth fails safely and invalidates only the undelivered password code', async t => {
  const { forgotPassword } = require('../services/auth-service/src/controllers/authController');
  const User = require('../shared/models/User');
  const user = { _id: 'id', emailId: 'person@example.org', password: 'existing', save: async () => {} };
  t.mock.method(User, 'findOne', async () => user);
  const cleanup = t.mock.method(User, 'updateOne', async () => ({}));
  await setup(t, null);
  const result = await forgotPassword({ body: { emailId: user.emailId } }, response());
  assert.equal(result.code, 500);
  assert.equal(result.body.message, 'Failed to send OTP');
  assert.equal(cleanup.mock.callCount(), 1);
  assert.deepEqual(cleanup.mock.calls[0].arguments, [
    { _id: user._id, 'otp.code': user.otp.code, 'otp.expiresAt': user.otp.expiresAt },
    { $unset: { otp: '' } }
  ]);
});
