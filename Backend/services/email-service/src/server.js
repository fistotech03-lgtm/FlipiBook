const http = require('node:http');
const path = require('node:path');
const { timingSafeEqual } = require('node:crypto');
const { buffer } = require('node:stream/consumers');
const { signRequest, callerKey, emailPort, EMAIL_PATH, MAX_BYTES } = require('../../../shared/emailClient');
const { monitorSmtp } = require('./smtpHealth');
const { createDelivery } = require('./transport');
const { otpMessage } = require('./templates/otp');
const { leadMessages } = require('./templates/lead');

const TYPES = {
  auth: new Set(['signup', 'password-reset', 'add-password', 'device-logout']),
  editor: new Set(['visibility', 'lead']),
  admin: new Set(['admin-password-reset'])
};
const SKEW = 30000;

function createEmailServer({ keys, delivery }) {
  const nonces = new Map();
  const quotas = new Map();
  const pending = { lead: 0, otp: 0 };

  function authenticate(headers, body) {
    const caller = headers['x-email-caller'];
    const timestamp = headers['x-email-timestamp'];
    const nonce = headers['x-email-nonce'];
    const signature = headers['x-email-signature'];
    if (!Object.hasOwn(TYPES, caller) || !keys[caller] || !/^\d{13}$/.test(timestamp) ||
        Math.abs(Date.now() - Number(timestamp)) > SKEW ||
        !/^[0-9a-f-]{36}$/.test(nonce) || !/^[0-9a-f]{64}$/.test(signature)) return null;

    const expected = signRequest(keys[caller], caller, timestamp, nonce, body);
    if (!timingSafeEqual(Buffer.from(signature), Buffer.from(expected)) || nonces.has(nonce)) return null;
    // Insertion order is expiry order. Never evict a still-valid nonce to admit a new request.
    for (const [id, expiry] of nonces) {
      if (expiry >= Date.now()) break;
      nonces.delete(id);
    }
    if (nonces.size >= 10000) return null;
    nonces.set(nonce, Date.now() + 2 * SKEW);
    return caller;
  }

  // Bound abuse and memory per local mail process, independently of public route limits.
  function allow(key, max) {
    const now = Date.now();
    const entry = quotas.get(key);
    if (entry && entry.until > now) return ++entry.count <= max;
    if (quotas.size >= 10000) {
      for (const [id, item] of quotas) if (item.until <= now) quotas.delete(id);
      if (quotas.size >= 10000) return false;
    }
    quotas.set(key, { count: 1, until: now + 600000 });
    return true;
  }

  async function handle(req, res) {
    const finish = status => res.writeHead(status, { 'cache-control': 'no-store' }).end();
    if (req.method === 'GET' && req.url === '/health') return finish(200);
    if (req.method === 'GET' && req.url === '/health/ready') return finish(delivery ? 200 : 503);
    if (req.method === 'GET' && req.url === '/health/smtp') {
      const state = smtpHealth();
      return res.writeHead(state.status === 'READY' ? 200 : 503, {
        'content-type': 'application/json', 'cache-control': 'no-store'
      }).end(JSON.stringify(state));
    }
    if (req.method !== 'POST' || req.url !== EMAIL_PATH) return finish(404);
    if (req.headers['content-type'] !== 'application/json') return finish(415);
    const size = Number(req.headers['content-length']);
    if (!Number.isInteger(size) || size <= 0 || size > MAX_BYTES) return finish(413);

    const body = await buffer(req);
    const caller = authenticate(req.headers, body);
    if (!caller) return finish(401);
    if (!delivery) return finish(503);

    let input, messages;
    try {
      input = JSON.parse(body);
      if (!TYPES[caller].has(input?.type)) return finish(403);
      messages = input.type === 'lead' ? leadMessages(input) : [otpMessage(input)];
    } catch {
      return finish(400);
    }

    // Bound both SMTP pools including queued messages. Never retry an uncertain submission.
    const lead = input.type === 'lead';
    const pool = lead ? 'lead' : 'otp';
    if (pending[pool] + messages.length > (lead ? 20 : 6)) return finish(503);
    if (!allow(pool, lead ? 1000 : 2000)) return finish(429);
    const results = await Promise.allSettled(messages.map(async (message, index) => {
      const group = lead ? (index === 0 ? 'owner' : 'viewer') : 'otp';
      const limit = group === 'owner' ? 100 : 5;
      if (![message.to, ...(message.cc || [])].every(to => allow(group + ':' + to.toLowerCase(), limit))) {
        return 429;
      }
      pending[pool]++;
      try {
        await delivery.send(message, pool);
        return 204;
      } finally {
        pending[pool]--;
      }
    }));
    if (results.some(result => result.status === 'rejected')) {
      console.error('[Email] SMTP delivery failed for', input.type);
      return finish(502);
    }
    return finish(results.some(result => result.value === 429) ? 429 : 204);
  }

  const server = http.createServer({ requestTimeout: 10000, headersTimeout: 5000 }, (req, res) => {
    handle(req, res).catch(() => res.destroy());
  });
  const smtpHealth = monitorSmtp(server, delivery);
  server.maxConnections = 100;
  server.on('close', () => delivery?.close());
  return server;
}

function start() {
  if (!process.env.EMAIL_SUPERVISED) {
    require('dotenv').config({ path: [path.resolve(__dirname, '../.env'), path.resolve(__dirname, '../../../.env')] });
  }
  const keys = { auth: callerKey('auth'), editor: callerKey('editor') };
  try {
    keys.admin = callerKey('admin');
  } catch {
    console.warn('[Email] EMAIL_ADMIN_SECRET is not set. Admin password reset emails are disabled.');
  }
  const secrets = Object.values(keys);
  if (new Set(secrets).size !== secrets.length) throw new Error('Email client secrets must be distinct');
  let delivery;
  try {
    delivery = createDelivery();
  } catch {
    console.error('[Email] Invalid SMTP configuration. Delivery disabled until restart.');
  }
  const server = createEmailServer({ keys, delivery });
  server.listen(emailPort(), '127.0.0.1', () => console.log('[Email] Listening on loopback'));
  function shutdown() {
    server.close();
    setTimeout(() => process.exit(1), 22000).unref();
  }
  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
}

if (require.main === module) start();

module.exports = { createEmailServer };
