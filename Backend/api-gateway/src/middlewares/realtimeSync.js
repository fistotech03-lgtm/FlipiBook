const express = require('express');
const { resolveGatewayIdentity, parseCookies, verifyAdminToken } = require('./gatewayAuthMiddleware');
const { getRedis, isAvailable } = require('../../../shared/redisClient');

const REALTIME_CHANNEL = 'flipibook:realtime:events';
const USER_SCOPED_RESOURCES = new Set(['storage', 'user']);

// SSE client response -> identity ({ isAdmin, userId, email } or null for anonymous)
const realtimeClients = new Map();
let sharedHeartbeatTimer = null;
let redisSubscriber = null;

// Single shared 25s keep-alive ping across all connected SSE clients (avoids 10k separate timers)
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
        realtimeClients.delete(clientRes);
      }
    }
  }, 25000);
};

const removeClient = (res) => {
  realtimeClients.delete(res);
  if (realtimeClients.size === 0 && sharedHeartbeatTimer) {
    clearInterval(sharedHeartbeatTimer);
    sharedHeartbeatTimer = null;
  }
};

// Deliver a sync or typing event to matching SSE clients connected to THIS gateway instance
const dispatchLocalEvent = (event) => {
  if (!event || realtimeClients.size === 0) return;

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

// Publish across all gateway instances via Redis Pub/Sub when available, otherwise dispatch locally
const publishRealtimeEvent = (event) => {
  const redis = getRedis();
  if (isAvailable() && redis) {
    redis.publish(REALTIME_CHANNEL, JSON.stringify(event)).catch(() => {
      dispatchLocalEvent(event);
    });
    return;
  }
  dispatchLocalEvent(event);
};

// Subscribe once to Redis Pub/Sub so multi-instance VPS gateways share SSE & typing events
const initRedisPubSub = () => {
  if (redisSubscriber) return;
  const baseRedis = getRedis();
  if (!baseRedis || typeof baseRedis.duplicate !== 'function') return;

  try {
    redisSubscriber = baseRedis.duplicate();
    redisSubscriber.on('error', (err) => {
      console.warn('[RealtimeSync] Redis subscriber warning:', err.message);
    });
    redisSubscriber.subscribe(REALTIME_CHANNEL).catch((err) => {
      console.warn('[RealtimeSync] Redis subscribe failed, using local delivery:', err.message);
    });
    redisSubscriber.on('message', (channel, message) => {
      if (channel !== REALTIME_CHANNEL) return;
      try {
        const parsed = JSON.parse(message);
        dispatchLocalEvent(parsed);
      } catch (_) {}
    });
  } catch (err) {
    console.warn('[RealtimeSync] Failed to start Redis Pub/Sub:', err.message);
  }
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

const resolveRealtimeResource = (reqPath = '') => {
  const p = String(reqPath).toLowerCase();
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
    if (admin) return { isAdmin: true, userId: String(admin.userId || ''), email: String(admin.email || '').toLowerCase() };
    return null;
  }
  const identity = await resolveGatewayIdentity(req).catch(() => null);
  if (!identity || identity.revoked || identity.isAdminSession) return null;
  return { isAdmin: false, userId: String(identity.userId || ''), email: String(identity.email || '').toLowerCase() };
}

const mountRealtimeSync = (app) => {
  initRedisPubSub();

  app.get('/api/realtime/events', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    if (typeof res.flushHeaders === 'function') res.flushHeaders();

    res.write(`data: ${JSON.stringify({ resource: 'connected', ts: Date.now() })}\n\n`);
    realtimeClients.set(res, null);
    ensureSharedHeartbeat();

    resolveRealtimeIdentity(req)
      .then((identity) => { if (realtimeClients.has(res)) realtimeClients.set(res, identity); })
      .catch(() => {});

    req.on('close', () => {
      removeClient(res);
    });
  });

  app.post('/api/realtime/typing', express.json({ limit: '2kb' }), async (req, res) => {
    const sender = await resolveRealtimeIdentity(req);
    if (!sender) return res.status(401).json({ success: false });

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

module.exports = { mountRealtimeSync };
