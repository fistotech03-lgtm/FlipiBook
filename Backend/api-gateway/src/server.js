// Core dependencies and environment configuration (local -> Backend/.env -> cwd)
const path = require('path');
const os = require('os');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });
require('dotenv').config({ path: path.resolve(process.cwd(), '.env') });

const express = require('express');
const { PORT, SERVICES, isAllowedOrigin, securityHeadersMiddleware, corsMiddleware } = require('./config/gatewayConfig');
const { gatewayAuthMiddleware } = require('./middlewares/gatewayAuthMiddleware');
const { mountStorageRoutes } = require('./middlewares/storageMiddleware');
const { mountRealtimeSync, closeAllRealtimeClients } = require('./middlewares/realtimeSync');
const { mountAuthProxy, mountProtectedProxies } = require('./routes/proxyRoutes');
const { createCsrfMiddleware } = require('../../shared/middlewares/csrfMiddleware');
const { getRedis, isReady: isRedisReady, quitGracefully: quitRedisGracefully } = require('../../shared/redisClient');
const metrics = require('../../shared/metrics');

// Express app initialization and reverse-proxy trust setting
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 'loopback, linklocal, uniquelocal');

 // 1. Security headers & CORS
app.use(securityHeadersMiddleware);
app.use(corsMiddleware);

// 1b. Trusted-origin & double-submit CSRF enforcement on cookie-authenticated mutations
app.use(createCsrfMiddleware({
  isAllowedOrigin,
  exemptPaths: [
    '/api/auth/login',
    '/api/auth/google-login',
    '/api/auth/signup',
    '/api/auth/signup-otp',
    '/api/auth/verify-signup-otp',
    '/api/auth/resend-signup-otp',
    '/api/auth/forgot-password',
    '/api/auth/reset-password',
    '/api/auth/device-limit/send-otp',
    '/api/admin/auth/login'
  ]
}));

// 2. Static storage assets (/storage, /uploads)
mountStorageRoutes(app);

// 3. Gateway liveness & readiness endpoints
app.get('/health', (req, res) => {
  res.status(200).json({ status: 'UP', service: 'api-gateway', timestamp: new Date().toISOString() });
});

app.get('/health/ready', async (req, res) => {
  if (isShuttingDown) {
    return res.status(503).json({
      status: 'DRAINING',
      service: 'api-gateway',
      instance: os.hostname(),
      timestamp: new Date().toISOString()
    });
  }

  const redisConfigured = Boolean(process.env.REDIS_URL || process.env.REDIS_URL_FILE);
  const redisUp = redisConfigured ? await isRedisReady(1000) : false;
  const redisDegraded = redisConfigured && !redisUp;

  // Probe critical downstream services so Traefik / Swarm routes only when workers & auth are ready
  const probeService = async (url, pathSuffix = '/health') => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 800);
    try {
      const r = await fetch(`${url}${pathSuffix}`, { signal: controller.signal });
      return r.ok ? 'ready' : 'unavailable';
    } catch (_) {
      return 'unavailable';
    } finally {
      clearTimeout(timer);
    }
  };

  const [authStatus, flipbookStatus, customEdStatus, paymentStatus] = await Promise.all([
    probeService(SERVICES.AUTH, '/health/ready'),
    probeService(SERVICES.MYFLIPIBOOK, '/health/ready'),
    probeService(SERVICES.CUSTOMIZED_EDITOR, '/health/ready'),
    probeService(SERVICES.PAYMENT, '/health')
  ]);

  const criticalDown = [authStatus, flipbookStatus, customEdStatus].some((s) => s !== 'ready');
  const degraded = redisDegraded || paymentStatus !== 'ready';

  const body = {
    status: criticalDown ? 'UNAVAILABLE' : (degraded ? 'DEGRADED' : 'READY'),
    service: 'api-gateway',
    instance: os.hostname(),
    degraded,
    dependencies: {
      redis: !redisConfigured ? 'disabled' : (redisUp ? 'ready' : 'unavailable'),
      auth: authStatus,
      myflipibook: flipbookStatus,
      customizedEditor: customEdStatus,
      payment: paymentStatus
    },
    metrics: metrics.snapshot(),
    timestamp: new Date().toISOString()
  };

  if (criticalDown || (degraded && String(req.query?.strict || '') === 'true')) {
    return res.status(503).json(body);
  }
  return res.status(200).json(body);
});

app.get('/health/instance', (req, res) => {
  res.status(200).json({ status: 'UP', service: 'api-gateway', instance: os.hostname(), timestamp: new Date().toISOString() });
});

// 4. Realtime live-sync SSE & typing stream
mountRealtimeSync(app);

// 5. Auth proxy (mounted before gatewayAuthMiddleware for login/signup/refresh)
mountAuthProxy(app);

// 6. Centralized JWT / Admin-session authentication & plan guard
app.use(gatewayAuthMiddleware);

// 7. Protected microservice & WebSocket proxies
const socketProxy = mountProtectedProxies(app);

// 8. Server startup & graceful shutdown draining
getRedis();

const server = app.listen(PORT, '0.0.0.0', () => {
  console.log(`[API Gateway] Running on http://localhost:${PORT}`);
  Object.entries(SERVICES).forEach(([name, url]) => {
    console.log(`[API Gateway] ${name} -> ${url}`);
  });
});

server.on('upgrade', (req, socket, head) => {
  if (req.url && req.url.startsWith('/socket.io')) {
    socketProxy.upgrade(req, socket, head);
  }
});

let isShuttingDown = false;
const gracefulShutdown = async (signal) => {
  if (isShuttingDown) return;
  isShuttingDown = true;
  console.log(`[API Gateway] Received ${signal}. Draining HTTP, SSE, and Redis connections...`);

  closeAllRealtimeClients();

  const closeServerPromise = new Promise((resolve) => {
    server.close(() => resolve());
    setTimeout(resolve, 4000);
  });

  await Promise.all([closeServerPromise, quitRedisGracefully(2500)]);
  console.log('[API Gateway] Shutdown complete.');
  process.exit(0);
};

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

process.on('uncaughtException', (err) => {
  console.error('[CRITICAL] Uncaught exception in api-gateway:', err);
});
process.on('unhandledRejection', (reason) => {
  console.error('[CRITICAL] Unhandled rejection in api-gateway:', reason);
});

module.exports = app;
