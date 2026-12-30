const os = require('node:os');
const metrics = require('../../../shared/metrics');
const { parseCookies, verifyAdminToken, checkAdminSession } = require('../middlewares/gatewayAuthMiddleware');

async function requireHealthAdmin(req, res, next) {
  const token = parseCookies(req.headers.cookie || '').adminSessionToken;
  const session = verifyAdminToken(token);
  if (!session?.sessionId || !session.userId) return res.sendStatus(401);
  const status = await checkAdminSession(session.sessionId);
  // This page must still open during an outage, so an unreachable auth service falls back to the signed token
  if (!status.active && !status.unavailable) return res.sendStatus(401);
  if ((status.isSuperAdmin ?? session.isSuperAdmin) !== true) return res.sendStatus(403);
  next();
}

function mountHealthRoutes(app, monitor, isShuttingDown) {
  const service = 'api-gateway';
  const live = (req, res) => res.set('Cache-Control', 'no-store').json({
    status: 'UP', service, timestamp: new Date().toISOString()
  });
  app.get(['/health', '/health/instance'], live);

  app.get('/health/ready', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const result = isShuttingDown() ? null : await monitor.read();
    if (!result || isShuttingDown()) {
      return res.status(503).json({ status: 'DRAINING', service, timestamp: new Date().toISOString() });
    }
    const { status, degraded, timestamp } = result;
    const unavailable = status === 'UNAVAILABLE' || (degraded && req.query.strict === 'true');
    return res.status(unavailable ? 503 : 200).json({ status, service, degraded, timestamp });
  });

  app.get('/api/admin/health', requireHealthAdmin, async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const snapshot = await monitor.read();
    res.json({
      ...snapshot, service, instance: os.hostname(), metrics: metrics.snapshot(),
      status: isShuttingDown() ? 'DRAINING' : snapshot.status
    });
  });
}

module.exports = { mountHealthRoutes };
