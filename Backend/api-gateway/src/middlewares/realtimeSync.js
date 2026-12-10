const express = require('express');
const { resolveGatewayIdentity, parseCookies, verifyAdminToken } = require('./gatewayAuthMiddleware');

// SSE server side events client response -> identity ({ isAdmin, userId, email } or null for anonymous)
const realtimeClients = new Map();

const broadcastRealtimeSync = (resource) => {
  if (!resource || realtimeClients.size === 0) return;
  const payload = `data: ${JSON.stringify({ resource, ts: Date.now() })}\n\n`;
  for (const clientRes of realtimeClients.keys()) {
    try {
      clientRes.write(payload);
    } catch (_) {
      realtimeClients.delete(clientRes);
    }
  }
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
  app.get('/api/realtime/events', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    if (typeof res.flushHeaders === 'function') res.flushHeaders();

    res.write(`data: ${JSON.stringify({ resource: 'connected', ts: Date.now() })}\n\n`);
    realtimeClients.set(res, null);
    resolveRealtimeIdentity(req)
      .then((identity) => { if (realtimeClients.has(res)) realtimeClients.set(res, identity); })
      .catch(() => {});

    const heartbeat = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch (_) {
        clearInterval(heartbeat);
        realtimeClients.delete(res);
      }
    }, 25000);

    req.on('close', () => {
      clearInterval(heartbeat);
      realtimeClients.delete(res);
    });
  });

  app.post('/api/realtime/typing', express.json({ limit: '2kb' }), async (req, res) => {
    const sender = await resolveRealtimeIdentity(req);
    if (!sender) return res.status(401).json({ success: false });

    const { kind, id, typing, toUserID, toEmail } = req.body || {};
    if (!['ticket', 'forum'].includes(kind) || !id) return res.status(400).json({ success: false });

    const payload = `data: ${JSON.stringify({
      resource: 'typing',
      kind,
      id: String(id),
      typing: typing !== false,
      fromAdmin: sender.isAdmin,
      ts: Date.now()
    })}\n\n`;

    const targetId = String(toUserID || '').trim();
    const targetEmail = String(toEmail || '').trim().toLowerCase();
    for (const [clientRes, ident] of realtimeClients.entries()) {
      if (!ident) continue;
      const deliver = sender.isAdmin
        ? !ident.isAdmin && ((targetId && ident.userId === targetId) || (!targetId && targetEmail && ident.email === targetEmail))
        : ident.isAdmin;
      if (!deliver) continue;
      try { clientRes.write(payload); } catch (_) { realtimeClients.delete(clientRes); }
    }
    res.json({ success: true });
  });

  app.use('/api', (req, res, next) => {
    const method = (req.method || 'GET').toUpperCase();
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
      res.on('finish', () => {
        if (res.statusCode >= 200 && res.statusCode < 400) {
          const resource = resolveRealtimeResource(req.originalUrl || req.path);
          if (resource) {
            broadcastRealtimeSync(resource);
          }
        }
      });
    }
    next();
  });
};

module.exports = { mountRealtimeSync };
