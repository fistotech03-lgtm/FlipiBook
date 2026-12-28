const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
require('dotenv').config({ path: path.resolve(__dirname, '../../../.env') });
require('dotenv').config({ path: path.resolve(process.cwd(), '.env') });
const express = require('express');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const connectDB = require('./config/db');
const myflipibookRoutes = require('./routes/myflipibookRoutes');
const userSettingRoutes = require('./routes/userSettingRoutes');
const exploreRoutes = require('./routes/exploreRoutes');
const shelfRoutes = require('./routes/shelfRoutes');
const profileRoutes = require('./routes/profileRoutes');
const analyticsRoutes = require('./analytics_tracking/analyticsRoutes');

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', true);
const PORT = process.env.MYFLIPIBOOK_PORT || process.env.PORT || 5002;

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

app.use(cors({
  origin: (origin, callback) => {
    if (isAllowedOrigin(origin)) {
      return callback(null, true);
    }
    return callback(null, false);
  },
  credentials: true
}));

app.use(cookieParser());
app.use(express.json({ limit: '250mb' }));
app.use(express.urlencoded({ limit: '250mb', extended: true }));

const fs = require('fs');
const { getStorageRoot } = require('./utils/storageHelper');

// Health check & readiness endpoints
app.get('/health', (req, res) => {
  res.status(200).json({ status: 'UP', service: 'myflipibook-service' });
});

app.get('/health/ready', async (req, res) => {
  const mongoose = require('mongoose');
  const dbReady = mongoose.connection?.readyState === 1;
  const storageOk = fs.existsSync(getStorageRoot());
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
    service: 'myflipibook-service',
    dependencies: {
      mongodb: dbReady ? 'ready' : 'unavailable',
      storage: storageOk ? 'ready' : 'unavailable',
      redis: redisOk ? 'ready' : 'degraded'
    }
  });
});

// Customer files are served through the gateway's storage access checks.

// Service routes (Both /api/myflipibook and /api/flipbook, plus root fallback for full compatibility)
app.use('/api/analytics', analyticsRoutes);
app.use('/analytics', analyticsRoutes);
app.use('/api/myflipibook', myflipibookRoutes);
app.use('/api/flipbook', myflipibookRoutes);
app.use('/api/usersetting', userSettingRoutes);
app.use('/usersetting', userSettingRoutes);
app.use('/api/explore', exploreRoutes);
app.use('/explore', exploreRoutes);
app.use('/api/shelf', shelfRoutes);
app.use('/shelf', shelfRoutes);
app.use('/api/profile', shelfRoutes);
app.use('/profile', shelfRoutes);
app.use('/', userSettingRoutes);
app.use('/', myflipibookRoutes);

// Global Error Handler
app.use((err, req, res, next) => {
  if (err.type === 'request.aborted' || err.message === 'Request aborted' || err.message === 'request aborted' || req.aborted) {
    return res.status(499).end();
  }
  console.error('[FLIPBOOK Error]:', err.message);
  res.status(err.status || 500).json({ success: false, message: err.message });
});

// Fallback 404
app.use((req, res) => {
  res.status(404).json({ success: false, message: 'Route not found on myflipibook-service' });
});

const server = app.listen(PORT, '0.0.0.0', () => {
  console.log(`[MyFlipibook Service] Running on port ${PORT} (reloaded: ${Date.now()})`);
});

let draining = false;
const shutdown = async (sig) => {
  if (draining) return;
  draining = true;
  console.log(`[MyFlipibook Service] Received ${sig}, draining translation workers & server...`);
  try {
    const { waitForTranslationDrain } = require('./utils/translationQueue');
    await waitForTranslationDrain(15000);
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
