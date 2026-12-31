const express = require('express');
const { resolveGatewayIdentity, parseCookies, verifyAdminToken, checkAdminSession } = require('./gatewayAuthMiddleware');
const { getRedis, isAvailable, createSubscriber } = require('../../../shared/redisClient');
const { realtimeChannel } = require('../../../shared/redisKeys');
const metrics = require('../../../shared/metrics');
const { EVERYONE, parseStaffEvent } = require('../../../shared/utils/staffEvents');

const USER_SCOPED_RESOURCES = new Set(['storage', 'user']);

// SSE client response -> identity ({ isAdmin, userId, email, sessionId })
const realtimeClients = new Map();
// Admin staff key (user id or email) -> their open connections, so one person is found without a scan
const staffClients = new Map();
let sharedHeartbeatTimer = null;
let redisSubscriber = null;
let pubSubInitialized = false;

// Single shared 25s keep-alive ping across all connected SSE clients
const ensureSharedHeartbeat = () => {
  if (sharedHeartbeatTimer || realtimeClients.size === 0) return;
  sharedHeartbeatTimer = setInterval(() => {
    if (realtimeClients.size === 0) {
      clearInterval(sharedHeartbeatTimer);
      sharedHeartbeatTimer = null;
      return;
    }
    for (const clientRes of realtimeClients.keys()) {
      try {
        clientRes.write(': ping\n\n');
      } catch (_) {
        removeClient(clientRes);
      }
    }
  }, 25000);
  if (sharedHeartbeatTimer.unref) sharedHeartbeatTimer.unref();
};

const getStaffClientKeys = (ident) =>
  ident?.isAdmin
    ? [String(ident.userId || '').trim().toUpperCase(), ident.email].filter(Boolean)
    : [];

const addClient = (res, ident) => {
  realtimeClients.set(res, ident);
  for (const key of getStaffClientKeys(ident)) {
    if (!staffClients.has(key)) staffClients.set(key, new Set());
    staffClients.get(key).add(res);
  }
};

const removeClient = (res) => {
  for (const key of getStaffClientKeys(realtimeClients.get(res))) {
    const connections = staffClients.get(key);
    connections?.delete(res);
    if (connections?.size === 0) staffClients.delete(key);
  }
  realtimeClients.delete(res);
  metrics.setGauge('sse_connected_clients', realtimeClients.size);
  if (realtimeClients.size === 0 && sharedHeartbeatTimer) {
    clearInterval(sharedHeartbeatTimer);
    sharedHeartbeatTimer = null;
  }
};

// Staff signal: only the people it is for receive it, and only their own `notify` flag
const dispatchStaffEvent = ({ to, notify, ...signal }) => {
  const collect = (keys) => {
    const found = new Set();
    for (const key of keys === EVERYONE ? staffClients.keys() : keys || []) {
      for (const clientRes of staffClients.get(key) || []) found.add(clientRes);
    }
    return found;
  };
  const notified = collect(notify);
  for (const clientRes of new Set([...collect(to), ...notified])) {
    try {
      clientRes.write(`data: ${JSON.stringify({ ...signal, notify: notified.has(clientRes) })}\n\n`);
    } catch (_) {
      removeClient(clientRes);
    }
  }
};

// Deliver sync, typing, or session revocation events to matching SSE clients on THIS gateway instance
const dispatchLocalEvent = (event) => {
  if (!event || realtimeClients.size === 0) return;

  if (event.type === 'session_revoked' && event.sessionId) {
    const targetSid = String(event.sessionId);
    for (const [clientRes, ident] of realtimeClients.entries()) {
      if (ident?.sessionId && String(ident.sessionId) === targetSid) {
        try {
          clientRes.write(`data: ${JSON.stringify({ resource: 'session_revoked', ts: Date.now() })}\n\n`);
          clientRes.end();
        } catch (_) {}
        removeClient(clientRes);
      }
    }
    return;
  }

  if (event.type === 'staff') {
    dispatchStaffEvent(event.event || {});
    return;
  }

  if (event.type === 'typing') {
    const payload = `data: ${JSON.stringify({
      resource: 'typing',
      kind: event.kind,
      id: String(event.id),
      typing: event.typing !== false,
      fromAdmin: Boolean(event.fromAdmin),
      ts: event.ts || Date.now()
    })}\n\n`;

    const targetId = String(event.toUserID || '').trim();
    const targetEmail = String(event.toEmail || '').trim().toLowerCase();
    for (const [clientRes, ident] of realtimeClients.entries()) {
      if (!ident) continue;
      const deliver = event.fromAdmin
        ? !ident.isAdmin && ((targetId && ident.userId === targetId) || (!targetId && targetEmail && ident.email === targetEmail))
        : ident.isAdmin;
      if (!deliver) continue;
      try {
        clientRes.write(payload);
      } catch (_) {
        removeClient(clientRes);
      }
    }
    return;
  }

  const { resource, targetUserId, targetEmail, ts } = event;
  if (!resource) return;
  const payload = `data: ${JSON.stringify({ resource, ts: ts || Date.now() })}\n\n`;
  const isUserScoped = USER_SCOPED_RESOURCES.has(resource) && (targetUserId || targetEmail);

  for (const [clientRes, ident] of realtimeClients.entries()) {
    if (isUserScoped) {
      if (!ident) continue;
      const matchesUser =
        (targetUserId && ident.userId && ident.userId === targetUserId) ||
        (targetEmail && ident.email && ident.email === targetEmail);
      if (!matchesUser) continue;
    }
    try {
      clientRes.write(payload);
    } catch (_) {
      removeClient(clientRes);
    }
  }
};

// Publish across all gateway instances via environment-scoped Redis Pub/Sub
const publishRealtimeEvent = (event) => {
  const redis = getRedis();
  const channel = realtimeChannel();
  if (isAvailable() && redis) {
    redis.publish(channel, JSON.stringify(event)).catch(() => {
      metrics.incCounter('redis_pubsub_publish_failures');
      dispatchLocalEvent(event);
    });
    return;
  }
  dispatchLocalEvent(event);
};

// Subscribe once to environment-scoped Redis Pub/Sub channel (avoids duplicate listeners on reconnect)
const initRedisPubSub = () => {
  if (pubSubInitialized) return;
  const channel = realtimeChannel();
  const sub = createSubscriber();
  if (!sub) return;

  pubSubInitialized = true;
  redisSubscriber = sub;

  const subscribeChannel = () => {
    sub.subscribe(channel).catch((err) => {
      console.warn('[RealtimeSync] Redis subscribe failed:', err.message);
    });
  };

  sub.on('error', (err) => {
    metrics.incCounter('redis_subscriber_errors');
    console.warn('[RealtimeSync] Redis subscriber warning:', err.message);
  });

  // Subscribe cleanly when ready / reconnected
  sub.on('ready', subscribeChannel);
  if (sub.status === 'ready') {
    subscribeChannel();
  }

  sub.on('message', (incomingChannel, message) => {
    if (incomingChannel !== channel) return;
    try {
      const parsed = JSON.parse(message);
      dispatchLocalEvent(parsed);
    } catch (_) {}
  });
};

const broadcastRealtimeSync = (resource, target = {}) => {
  if (!resource) return;
  publishRealtimeEvent({
    type: 'sync',
    resource,
    targetUserId: target.userId ? String(target.userId).trim() : null,
    targetEmail: target.email ? String(target.email).trim().toLowerCase() : null,
    ts: Date.now()
  });
};

const publishStaffEvent = (header) => {
  const event = parseStaffEvent(header);
  if (event) publishRealtimeEvent({ type: 'staff', event: { ...event, ts: Date.now() } });
};

const publishSessionRevokedEvent = (sessionId) => {
  if (!sessionId) return;
  publishRealtimeEvent({
    type: 'session_revoked',
    sessionId: String(sessionId),
    ts: Date.now()
  });
};

const resolveRealtimeResource = (reqPath = '') => {
  const p = String(reqPath).toLowerCase();
  if (p.startsWith('/api/payment/custom-plan-requests')) return 'custom_plan_request';
  if (p.startsWith('/api/payment/plans') || p.startsWith('/api/payment/subscription')) return 'plan';
  if (p.startsWith('/api/templates')) return 'template';
  if (p.startsWith('/api/3d-models') || p.startsWith('/api/textures') || p.startsWith('/api/presets')) return 'assets3d';
  if (p.startsWith('/api/tickets')) return 'ticket';
  if (p.startsWith('/api/forum')) return 'forum';
  if (p.startsWith('/api/admin') || p.startsWith('/api/user')) return 'user';
  if (
    p.startsWith('/api/flipbook') ||
    p.startsWith('/api/myflipibook') ||
    p.startsWith('/api/usersetting') ||
    p.startsWith('/api/page-editor') ||
    p.startsWith('/api/customized-editor')
  ) {
    return 'storage';
  }
  return null;
};

async function resolveRealtimeIdentity(req) {
  const wantsAdmin = String(req.query?.app || '') === 'admin';
  if (wantsAdmin) {
    const cookies = parseCookies(req.headers.cookie);
    const admin = verifyAdminToken(cookies.adminSessionToken);
    if (admin) {
      const status = await checkAdminSession(admin.sessionId);
      if (!status.active) return { revoked: !status.unavailable, unavailable: Boolean(status.unavailable) };
      return {
        isAdmin: true,
        userId: String(admin.userId || ''),
        email: String(admin.email || '').toLowerCase(),
        sessionId: admin.sessionId ? String(admin.sessionId) : null
      };
    }
    return null;
  }
  const identity = await resolveGatewayIdentity(req).catch(() => null);
  if (!identity || !identity.authenticated || identity.revoked || identity.unavailable || identity.isAdminSession) {
    return {
      revoked: Boolean(identity?.revoked),
      unavailable: Boolean(identity?.unavailable)
    };
  }
  return {
    isAdmin: false,
    userId: String(identity.userId || ''),
    email: String(identity.email || '').toLowerCase(),
    sessionId: identity.sessionId ? String(identity.sessionId) : null
  };
}

const closeAllRealtimeClients = () => {
  for (const clientRes of realtimeClients.keys()) {
    try {
      clientRes.end();
    } catch (_) {}
  }
  realtimeClients.clear();
  staffClients.clear();
  metrics.setGauge('sse_connected_clients', 0);
  if (sharedHeartbeatTimer) {
    clearInterval(sharedHeartbeatTimer);
    sharedHeartbeatTimer = null;
  }
};

const mountRealtimeSync = (app) => {
  initRedisPubSub();

  app.get('/api/realtime/events', async (req, res) => {
    const identity = await resolveRealtimeIdentity(req);
    if (identity?.revoked) {
      return res.status(401).json({ success: false, code: 'SESSION_REVOKED', message: 'Session revoked' });
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    if (typeof res.flushHeaders === 'function') res.flushHeaders();

    const normalizedIdent = identity && identity.userId !== undefined ? identity : null;
    res.write(`data: ${JSON.stringify({ resource: 'connected', ts: Date.now() })}\n\n`);
    addClient(res, normalizedIdent);
    metrics.setGauge('sse_connected_clients', realtimeClients.size);
    ensureSharedHeartbeat();

    req.on('close', () => {
      removeClient(res);
    });
  });

  app.post('/api/realtime/typing', express.json({ limit: '2kb' }), async (req, res) => {
    const sender = await resolveRealtimeIdentity(req);
    if (!sender || sender.revoked || sender.userId === undefined) {
      return res.status(401).json({ success: false });
    }

    const { kind, id, typing, toUserID, toEmail } = req.body || {};
    if (!['ticket', 'forum'].includes(kind) || !id) return res.status(400).json({ success: false });

    publishRealtimeEvent({
      type: 'typing',
      kind,
      id: String(id),
      typing: typing !== false,
      fromAdmin: sender.isAdmin,
      toUserID,
      toEmail,
      ts: Date.now()
    });
    res.json({ success: true });
  });

  app.use('/api', (req, res, next) => {
    const method = (req.method || 'GET').toUpperCase();
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
      res.on('finish', () => {
        if (res.statusCode >= 200 && res.statusCode < 400) {
          const resource = resolveRealtimeResource(req.originalUrl || req.path);
          if (resource) {
            broadcastRealtimeSync(resource, {
              userId: req.gatewayUser?.userId || null,
              email: req.gatewayUser?.email || null
            });
          }
        }
      });
    }
    next();
  });
};

module.exports = {
  mountRealtimeSync,
  closeAllRealtimeClients,
  publishStaffEvent,
  publishSessionRevokedEvent,
  broadcastRealtimeSync
};
