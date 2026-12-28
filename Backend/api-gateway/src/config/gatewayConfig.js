const cors = require('cors');
const { requiresHttps } = require('../../../shared/utils/securityConfig');

const PORT = process.env.GATEWAY_PORT || process.env.PORT || 8000;

// Downstream microservice base URLs
const SERVICES = {
  AUTH: process.env.AUTH_SERVICE_URL || 'http://127.0.0.1:5001',
  MYFLIPIBOOK: process.env.MYFLIPIBOOK_SERVICE_URL || 'http://127.0.0.1:5002',
  PAGE_EDITOR: process.env.PAGE_EDITOR_SERVICE_URL || 'http://127.0.0.1:5003',
  PDF_EDITOR: process.env.PDF_EDITOR_SERVICE_URL || 'http://127.0.0.1:5004',
  CUSTOMIZED_EDITOR: process.env.CUSTOMIZED_EDITOR_SERVICE_URL || 'http://127.0.0.1:5005',
  THREED_EDITOR: process.env.THREED_EDITOR_SERVICE_URL || 'http://127.0.0.1:5006',
  PAYMENT: process.env.PAYMENT_SERVICE_URL || 'http://127.0.0.1:5007',
  APP: process.env.APP_SERVICE_URL || 'http://127.0.0.1:5008',
  ADMIN_USER: process.env.ADMIN_USER_SERVICE_URL || 'http://127.0.0.1:5009',
  NOTIFICATION: process.env.NOTIFICATION_SERVICE_URL || 'http://127.0.0.1:5010',
  COMMUNICATION: process.env.COMMUNICATION_SERVICE_URL || 'http://127.0.0.1:5011'
};

// Static allowlist of frontend and gateway origins
const allowedOrigins = [
  'http://localhost:5173',
  'http://localhost:5174',
  'http://localhost:3000',
  'http://localhost:8000',
  'https://testing.flipibook.com',
  'https://flipibook.com',
  process.env.CLIENT_URL,
  process.env.ADMIN_URL,
  process.env.APP_URL,
  ...(String(process.env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()))
].filter(Boolean);

// Allow listed origins, local loopback ports, and *.flipibook.com / *.sslip.io subdomains
const isAllowedOrigin = (origin) => {
  if (!origin) return true; // Server-to-server, curl, health probes
  if (allowedOrigins.includes(origin)) return true;
  if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return true;
  if (/^https:\/\/([a-zA-Z0-9-]+\.)*flipibook\.com$/.test(origin)) return true;
  if (/^https?:\/\/([a-zA-Z0-9-]+\.)*sslip\.io(:\d+)?$/.test(origin)) return true;
  return false;
};

// Use the same trusted ingress boundary for Express and raw WebSocket upgrades.
const transportAllowed = (req, trustProxy) =>
  !requiresHttps() || Boolean(req.socket.encrypted) ||
  (req.headers['x-forwarded-proto'] === 'https' && trustProxy(req.socket.remoteAddress, 0));

const requireSecureTransport = (req, res, next) => {
  if (transportAllowed(req, req.app.get('trust proxy fn'))) return next();
  if ((req.method === 'GET' || req.method === 'HEAD') &&
      ['/health', '/health/ready', '/health/instance'].includes(req.path)) return next();
  return res.status(403).json({ success: false, code: 'HTTPS_REQUIRED', message: 'HTTPS required.' });
};

// Apply security response headers before any route or proxy runs
const securityHeadersMiddleware = (req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');  //Helps prevent certain XSS attacks
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');  //Protect clickjacking attacks
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');  //Improve security by controlling referrer header
  if (req.secure) res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');  //Isolate window while allowing Google OAuth popups
  res.setHeader('Cross-Origin-Resource-Policy', 'same-site');  //Allow cross-origin loading for /storage, /uploads, /textures, /hdri
  res.setHeader('Origin-Agent-Cluster', '?1');  //Enable origin-keyed agent clustering
  res.setHeader('X-DNS-Prefetch-Control', 'off');  //Disable speculative DNS prefetching
  res.setHeader('X-Download-Options', 'noopen');  //Prevent IE/legacy clients from executing downloads in site context
  res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');  //Block Flash/PDF cross-domain policy files
  res.setHeader('Permissions-Policy', 'geolocation=(), microphone=(), camera=(self)');  //Restrict unused hardware APIs while keeping same-origin AR camera
  next();
};

const corsMiddleware = cors({
  origin: (origin, callback) => callback(null, isAllowedOrigin(origin)),
  credentials: true,
  exposedHeaders: ['Content-Length', 'Content-Range', 'ETag', 'Accept-Ranges', 'Retry-After', 'X-FlipiBook-Rate-Limit-Source']
});

module.exports = {
  PORT,
  SERVICES,
  isAllowedOrigin,
  transportAllowed,
  requireSecureTransport,
  securityHeadersMiddleware,
  corsMiddleware
};
