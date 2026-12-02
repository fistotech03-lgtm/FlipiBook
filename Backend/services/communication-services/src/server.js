const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
require('dotenv').config({ path: path.resolve(__dirname, '../../../.env') });
require('dotenv').config({ path: path.resolve(process.cwd(), '.env') });

const express = require('express');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const connectDB = require('./config/db');
const ticketRoutes = require('./routes/ticketRoutes');
const forumRoutes = require('./routes/forumRoutes');
const forumAdminRoutes = require('./routes/forumAdminRoutes');

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', true);
const PORT = process.env.COMMUNICATION_SERVICE_PORT || process.env.PORT || 5011;

const allowedOrigins = [
  'http://localhost:5173',
  'http://localhost:5174',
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

app.get('/health', (req, res) => {
  res.status(200).json({ status: 'UP', service: 'communication-services', port: PORT });
});

// Support Ticket Routes
app.use('/api/tickets', ticketRoutes);
app.use('/tickets', ticketRoutes);

// Forum Routes
app.use('/api/forum', forumRoutes);
app.use('/forum', forumRoutes);
app.use('/api/admin/forum', forumAdminRoutes);
app.use('/api/user/forum', forumRoutes);

app.use((req, res) => {
  res.status(404).json({ success: false, message: 'Route not found on communication-services' });
});

app.use((err, req, res, next) => {
  console.error('[Communication Service] Unhandled error:', err);
  res.status(500).json({
    success: false,
    message: err.message || 'Internal Server Error'
  });
});

const startServer = async () => {
  try {
    await connectDB();
    app.listen(PORT, '0.0.0.0', () => {
      console.log(`[Communication Service] Running on port ${PORT}`);
    });
  } catch (err) {
    console.error('[Communication Service] Fatal startup error:', err);
    process.exit(1);
  }
};

startServer();

module.exports = app;
