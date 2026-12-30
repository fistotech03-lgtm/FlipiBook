// Core dependencies and environment configuration (local -> Backend/.env -> cwd)
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });
require('dotenv').config({ path: path.resolve(process.cwd(), '.env') });

const express = require('express');
const {
  PORT, SERVICES, isAllowedOrigin, securityHeadersMiddleware, corsMiddleware,
  requireSecureTransport, transportAllowed
} = require('./config/gatewayConfig');
const { gatewayAuthMiddleware } = require('./middlewares/gatewayAuthMiddleware');
const { mountStorageRoutes } = require('./middlewares/storageMiddleware');
const { mountRealtimeSync, closeAllRealtimeClients } = require('./middlewares/realtimeSync');
const { mountAuthProxy, mountProtectedProxies } = require('./routes/proxyRoutes');
const { createCsrfMiddleware } = require('../../shared/middlewares/csrfMiddleware');
const { getRedis, quitGracefully: quitRedisGracefully } = require('../../shared/redisClient');
const { createHealthMonitor } = require('./services/healthMonitor');
const { mountHealthRoutes } = require('./routes/healthRoutes');

// Express app initialization and reverse-proxy trust setting
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 'loopback, linklocal, uniquelocal');

// 1. Security headers & CORS
app.use(requireSecureTransport);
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
    '/api/admin/auth/login',
    '/api/admin/auth/forgot-password',
    '/api/admin/auth/reset-password'
  ]
}));

// 2. Static storage assets (/storage, /uploads)
mountStorageRoutes(app);

// 3. Health checks run independently of ordinary gateway requests.
let isShuttingDown = false;
const healthMonitor = createHealthMonitor();
mountHealthRoutes(app, healthMonitor, () => isShuttingDown);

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
  healthMonitor.start();
  console.log(`[API Gateway] Running on http://localhost:${PORT}`);
  Object.entries(SERVICES).forEach(([name, url]) => {
    console.log(`[API Gateway] ${name} -> ${url}`);
  });
});

server.on('upgrade', (req, socket, head) => {
  if (!transportAllowed(req, app.get('trust proxy fn'))) {
    return socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
  }
  if (req.url && req.url.startsWith('/socket.io')) {
    socketProxy.upgrade(req, socket, head);
  }
});

const gracefulShutdown = async (signal) => {
  if (isShuttingDown) return;
  isShuttingDown = true;
  healthMonitor.stop();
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
