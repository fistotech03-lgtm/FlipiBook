const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
require('dotenv').config({ path: path.resolve(__dirname, '../../../.env') });
require('dotenv').config({ path: path.resolve(process.cwd(), '.env') });
const express = require('express');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const connectDB = require('./config/db');
const paymentRoutes = require('./routes/paymentRoutes');
const { expireOverdueSubscriptions } = require('../../../shared/utils/subscriptionState');

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', true);
const PORT = process.env.PAYMENT_SERVICE_PORT || process.env.PAYMENT_PORT || process.env.PORT || 5007;

// Connect to MongoDB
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
app.use(
  express.json({
    limit: '10mb',
    verify: (req, res, buf) => {
      if (req.originalUrl && req.originalUrl.includes('/webhook')) {
        req.rawBody = buf.toString('utf8');
      }
    }
  })
);
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Health check endpoint
app.get('/health', (req, res) => {
  res.status(200).json({ status: 'UP', service: 'payment-services', port: PORT });
});

// Mount routes
app.use('/api/payment', paymentRoutes);
app.use('/', paymentRoutes);

// Global Error Handler
app.use((err, req, res, next) => {
  console.error('[Payment Service] Unhandled Error:', err);
  res.status(500).json({
    success: false,
    message: err.message || 'Internal payment service error'
  });
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`[Payment Service] Running on port ${PORT}`);

  // Run initial expiration sweep 10s after boot and every 15 minutes thereafter
  setTimeout(() => {
    expireOverdueSubscriptions().catch((err) =>
      console.warn('[Payment Service] Startup expiry sweep error:', err.message)
    );
  }, 10000);

  setInterval(() => {
    expireOverdueSubscriptions().catch((err) =>
      console.warn('[Payment Service] Scheduled expiry sweep error:', err.message)
    );
  }, 15 * 60 * 1000);
});

module.exports = app;
