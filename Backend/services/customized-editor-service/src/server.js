const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
require('dotenv').config({ path: path.resolve(__dirname, '../../../.env') });
require('dotenv').config({ path: path.resolve(process.cwd(), '.env') });
const express = require('express');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const connectDB = require('./config/db');
const customizedEditorRoutes = require('./routes/customizedEditorRoutes');
require('./services/documentExtractor'); // Register worker:start listener

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', true);
const PORT = process.env.CUSTOMIZED_EDITOR_PORT || process.env.PORT || 5005;

// Connect to MongoDB Database
connectDB();

// Middleware
const allowedOrigins = [
  'http://localhost:5173',
  'http://localhost:3000',
  'http://localhost:8000',
  'https://testing.flipibook.com',
  'https://flipibook.com',
  process.env.CLIENT_URL
].filter(Boolean);

const isAllowedOrigin = (origin) => {
  if (!origin) return true;
  if (allowedOrigins.includes(origin)) return true;
  if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return true;
  if (/^https:\/\/([a-zA-Z0-9-]+\.)*flipibook\.com$/.test(origin)) return true;
  return false;
};

app.use(
  cors({
    origin: (origin, callback) => {
      if (isAllowedOrigin(origin)) {
        return callback(null, true);
      }
      return callback(null, false);
    },
    credentials: true
  })
);

app.use(cookieParser());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// Health check & readiness endpoints
app.get('/health', (req, res) => {
  res.status(200).json({ status: 'UP', service: 'customized-editor-service' });
});

app.get('/health/ready', async (req, res) => {
  const mongoose = require('mongoose');
  const fs = require('fs');
  const dbReady = mongoose.connection?.readyState === 1;
  const storageRoot = process.env.STORAGE_PATH || path.resolve(__dirname, '../../../storage');
  const storageOk = fs.existsSync(storageRoot);
  let redisOk = true;
  try {
    const { isReady } = require('../../../shared/redisClient');
    if (process.env.REDIS_URL || process.env.REDIS_URL_FILE) {
      redisOk = await isReady(800);
    }
  } catch (_) {}

  const ok = dbReady && storageOk;
  return res.status(ok ? 200 : 503).json({
    status: ok ? (redisOk ? 'READY' : 'DEGRADED') : 'UNAVAILABLE',
    service: 'customized-editor-service',
    dependencies: {
      mongodb: dbReady ? 'ready' : 'unavailable',
      storage: storageOk ? 'ready' : 'unavailable',
      redis: redisOk ? 'ready' : 'degraded'
    }
  });
});

// Service routes - support /api/customized-editor
app.use('/api/customized-editor', customizedEditorRoutes);
app.use('/', customizedEditorRoutes);

// Global Error Handler
app.use((err, req, res, next) => {
  if (err.type === 'request.aborted' || err.message === 'Request aborted' || err.message === 'request aborted' || req.aborted) {
    return res.status(499).end();
  }
  console.error('[CUSTOM_ED Error]:', err.message);
  res.status(err.status || 500).json({ success: false, message: err.message });
});

// Fallback 404
app.use((req, res) => {
  res.status(404).json({ success: false, message: 'Route not found on customized-editor-service' });
});

// Process-Level Crash Protection (ensures service never dies from uncaught stream exceptions)
process.on('uncaughtException', (err) => {
  console.error('[CRITICAL] Uncaught exception in customized-editor-service:', err);
});
process.on('unhandledRejection', (reason, promise) => {
  console.error('[CRITICAL] Unhandled rejection in customized-editor-service:', reason);
});

const server = app.listen(PORT, '0.0.0.0', () => {
  console.log(`[Customized Editor Service] Running on port ${PORT} (active: ${Date.now()})`);
});

let draining = false;
const shutdown = async (sig) => {
  if (draining) return;
  draining = true;
  console.log(`[Customized Editor Service] Received ${sig}, draining queue & server...`);
  try {
    const queueManager = require('./services/queueService');
    await queueManager.close();
  } catch (_) {}
  try {
    const { quitGracefully } = require('../../../shared/redisClient');
    await quitGracefully(2000);
  } catch (_) {}
  await new Promise((resolve) => {
    server.close(() => resolve());
    setTimeout(resolve, 4000);
  });
  process.exit(0);
};
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

module.exports = app;
