const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
require('dotenv').config({ path: path.resolve(__dirname, '../../../.env') });
require('dotenv').config({ path: path.resolve(process.cwd(), '.env') });
const express = require('express');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const mongoose = require('mongoose');
global.mongoose = mongoose;
const connectDB = require('./config/db');
const authRoutes = require('./routes/authRoutes');

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', true);
const PORT = process.env.AUTH_PORT || process.env.PORT || 5001;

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
  if (!origin) return true; // Internal docker network, curl, server-to-server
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
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Health & Readiness endpoints
app.get('/health', (req, res) => {
  res.status(200).json({ status: 'UP', service: 'auth-service' });
});

app.get('/health/ready', async (req, res) => {
  const dbReady = mongoose.connection?.readyState === 1;
  let redisOk = true;
  try {
    const { isReady } = require('../../../shared/redisClient');
    if (process.env.REDIS_URL || process.env.REDIS_URL_FILE) {
      redisOk = await isReady(800);
    }
  } catch (_) {}
  return res.status(dbReady ? 200 : 503).json({
    status: dbReady ? (redisOk ? 'READY' : 'DEGRADED') : 'UNAVAILABLE',
    service: 'auth-service',
    dependencies: {
      mongodb: dbReady ? 'ready' : 'unavailable',
      redis: redisOk ? 'ready' : 'degraded'
    }
  });
});

// Routes
app.use('/api/auth', authRoutes);

// Fallback 404
app.use((req, res) => {
  res.status(404).json({ success: false, message: 'Route not found on auth-service' });
});

const server = app.listen(PORT, '0.0.0.0', () => {
  console.log(`[Auth Service] Running on port ${PORT}`);
});

connectDB();

let draining = false;
const shutdown = async (sig) => {
  if (draining) return;
  draining = true;
  console.log(`[Auth Service] Received ${sig}, draining connections...`);
  try {
    const { quitGracefully } = require('../../../shared/redisClient');
    await quitGracefully(2000);
  } catch (_) {}
  await new Promise((resolve) => {
    server.close(() => resolve());
    setTimeout(resolve, 4000);
  });
  await mongoose.disconnect().catch(() => {});
  process.exit(0);
};
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

module.exports = app;
