// Core dependencies and environment configuration (local -> Backend/.env -> cwd)
const path = require('path');
const os = require('os');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });
require('dotenv').config({ path: path.resolve(process.cwd(), '.env') });

const express = require('express');
const { PORT, SERVICES, securityHeadersMiddleware, corsMiddleware } = require('./config/gatewayConfig');
const { gatewayAuthMiddleware } = require('./middlewares/gatewayAuthMiddleware');
const { mountStorageRoutes } = require('./middlewares/storageMiddleware');
const { mountRealtimeSync } = require('./middlewares/realtimeSync');
const { mountAuthProxy, mountProtectedProxies } = require('./routes/proxyRoutes');

// Express app initialization and reverse-proxy trust setting
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 'loopback, linklocal, uniquelocal');

 // 1. Security headers & CORS
app.use(securityHeadersMiddleware);
app.use(corsMiddleware);

// 2. Static storage assets (/storage, /uploads)
mountStorageRoutes(app);

// 3. Gateway health endpoints
app.get('/health', (req, res) => {
  res.status(200).json({ status: 'UP', service: 'api-gateway', timestamp: new Date().toISOString() });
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

// 8. Server startup & process error handlers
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

process.on('uncaughtException', (err) => {
  console.error('[CRITICAL] Uncaught exception in api-gateway:', err);
});
process.on('unhandledRejection', (reason) => {
  console.error('[CRITICAL] Unhandled rejection in api-gateway:', reason);
});

module.exports = app;
