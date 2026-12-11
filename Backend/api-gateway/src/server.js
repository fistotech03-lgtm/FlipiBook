// Core dependencies and environment configuration (local -> Backend/.env -> cwd)
const path = require('path');
const fs = require('fs');
const os = require('os');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });
require('dotenv').config({ path: path.resolve(process.cwd(), '.env') });

const express = require('express');
const cors = require('cors');
const { createProxyMiddleware } = require('http-proxy-middleware');
const { gatewayAuthMiddleware, injectGatewayAuthHeaders, resolveGatewayIdentity, parseCookies, verifyAdminToken } = require('./middlewares/gatewayAuthMiddleware');

// Express app initialization and reverse-proxy trust setting
const app = express();
app.disable('x-powered-by');  //Hide framework information
app.set('trust proxy', 'loopback, linklocal, uniquelocal');  //Handle reverse proxy information

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');  //Helps prevent certain XSS attacks
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');  //Protect clickjacking attacks
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');  //Improve security by controlling referrer header
  res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');  //Enforce HTTPS
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');  //Isolate window while allowing Google OAuth popups
  res.setHeader('Cross-Origin-Resource-Policy', 'same-site');  //Allow cross-origin loading for /storage, /uploads, /textures, /hdri
  res.setHeader('Origin-Agent-Cluster', '?1');  //Enable origin-keyed agent clustering
  res.setHeader('X-DNS-Prefetch-Control', 'off');  //Disable speculative DNS prefetching
  res.setHeader('X-Download-Options', 'noopen');  //Prevent IE/legacy clients from executing downloads in site context
  res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');  //Block Flash/PDF cross-domain policy files
  res.setHeader('Permissions-Policy', 'geolocation=(), microphone=(), camera=(self)');  //Restrict unused hardware APIs while keeping same-origin AR camera
  next();
});

// Gateway port and downstream microservice base URLs
const PORT = process.env.GATEWAY_PORT || process.env.PORT || 8000;
const AUTH_SERVICE_URL = process.env.AUTH_SERVICE_URL || 'http://127.0.0.1:5001';
const MYFLIPIBOOK_SERVICE_URL = process.env.MYFLIPIBOOK_SERVICE_URL || 'http://127.0.0.1:5002';
const PAGE_EDITOR_SERVICE_URL = process.env.PAGE_EDITOR_SERVICE_URL || 'http://127.0.0.1:5003';
const PDF_EDITOR_SERVICE_URL = process.env.PDF_EDITOR_SERVICE_URL || 'http://127.0.0.1:5004';
const CUSTOMIZED_EDITOR_SERVICE_URL = process.env.CUSTOMIZED_EDITOR_SERVICE_URL || 'http://127.0.0.1:5005';
const THREED_EDITOR_SERVICE_URL = process.env.THREED_EDITOR_SERVICE_URL || 'http://127.0.0.1:5006';
const PAYMENT_SERVICE_URL = process.env.PAYMENT_SERVICE_URL || 'http://127.0.0.1:5007';
const APP_SERVICE_URL = process.env.APP_SERVICE_URL || 'http://127.0.0.1:5008';
const ADMIN_USER_SERVICE_URL = process.env.ADMIN_USER_SERVICE_URL || 'http://127.0.0.1:5009';
const NOTIFICATION_SERVICE_URL = process.env.NOTIFICATION_SERVICE_URL || 'http://127.0.0.1:5010';
const COMMUNICATION_SERVICE_URL = process.env.COMMUNICATION_SERVICE_URL || 'http://127.0.0.1:5011';

// ============================================================================
// 1. CORS & ORIGIN VALIDATION
// ============================================================================

// Static allowlist of frontend and gateway origins
const allowedOrigins = [
  'http://localhost:5173',
  'http://localhost:5174',
  'http://localhost:3000',
  'http://localhost:8000',
  'https://testing.flipibook.com',
  'https://flipibook.com',
  process.env.CLIENT_URL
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

// Apply CORS middleware with credentials and range/etag headers exposed
app.use(cors({
  origin: (origin, callback) => callback(null, isAllowedOrigin(origin)),
  credentials: true,
  exposedHeaders: ['Content-Length', 'Content-Range', 'ETag', 'Accept-Ranges']
}));

// ============================================================================
// 2. STATIC STORAGE, ASSET FALLBACKS & TEMPLATE BOOKS
// ============================================================================

// Root directory for user uploads and generated flipbook assets
const storageRoot = process.env.STORAGE_PATH
  ? path.resolve(process.env.STORAGE_PATH)
  : path.resolve(__dirname, '../../storage');

// Send a static file with 1-day cache and CORS/range headers (strictly same-origin/same-site via cors())
const sendStaticFile = (res, filePath) => {
  const allowedOrigin = res.getHeader('Access-Control-Allow-Origin');
  return res.sendFile(filePath, {
    maxAge: '1d',
    headers: {
      ...(allowedOrigin ? { 'Access-Control-Allow-Origin': allowedOrigin } : {}),
      'Access-Control-Expose-Headers': 'Content-Length, Content-Range, ETag, Accept-Ranges'
    }
  });
};

// Safely resolve a path inside storageRoot (prevents directory traversal)
const resolvedStorageRoot = path.resolve(storageRoot);
const safeJoinStorage = (...segments) => {
  const candidate = path.resolve(resolvedStorageRoot, ...segments);
  return candidate.startsWith(resolvedStorageRoot + path.sep) ? candidate : null;
};

// Check if a file exists asynchronously
const isFileAsync = async (filePath) => {
  if (!filePath) return false;
  const stat = await fs.promises.stat(filePath).catch(() => null);
  return Boolean(stat && stat.isFile());
};

// Check if a directory exists asynchronously
const isDirAsync = async (dirPath) => {
  if (!dirPath) return false;
  const stat = await fs.promises.stat(dirPath).catch(() => null);
  return Boolean(stat && stat.isDirectory());
};

// Resolve /storage and /uploads requests strictly within the owning user's folder (never across other users)
const storageStaticMiddleware = async (req, res, next) => {
  const relPath = decodeURIComponent(req.path.replace(/^\/+/, ''));

  // Normalize legacy casing, environment prefixes, and renamed folders
  const candidateRelPaths = [
    relPath,
    relPath.replace(/^(?:testing|production)[/\\]/i, ''),
    relPath.replace(/\/images?\//gi, '/Image/').replace(/\/videos?\//gi, '/video/').replace(/\/gifs?\//gi, '/gif/'),
    relPath.replace(/^(?:testing|production)[/\\]/i, '').replace(/\/images?\//gi, '/Image/').replace(/\/videos?\//gi, '/video/').replace(/\/gifs?\//gi, '/gif/'),
    relPath.replace(/\/Gallery\//g, '/gallery/').replace(/\/Images\//g, '/images/').replace(/\/Videos\//g, '/videos/').replace(/\/Profile\//g, '/profile/').replace(/\/Company_logo\//g, '/company_logo/').replace(/\/CustomizationGallery\//g, '/customizationGallery/').replace(/\/3DGallery\//g, '/3dGallery/'),
    relPath.replace(/\/gallery\//g, '/Gallery/').replace(/\/images\//g, '/Images/').replace(/\/videos\//g, '/Videos/').replace(/\/profile\//g, '/Profile/').replace(/\/company_logo\//g, '/Company_logo/').replace(/\/customizationGallery\//g, '/CustomizationGallery/').replace(/\/3dGallery\//g, '/3DGallery/'),
    relPath.replace(/\/(?:Profile|profile)\//g, '/userdetails/profile/').replace(/\/(?:Company_logo|company_logo)\//g, '/userdetails/company_logo/')
  ];

  // 1. Direct path & My_Flipbooks -> books fallback
  for (const candRel of new Set(candidateRelPaths)) {
    const directPath = safeJoinStorage(candRel);
    if (await isFileAsync(directPath)) return sendStaticFile(res, directPath);

    if (candRel.includes('My_Flipbooks')) {
      const booksDirectPath = safeJoinStorage(candRel.replace('My_Flipbooks', 'books'));
      if (await isFileAsync(booksDirectPath)) return sendStaticFile(res, booksDirectPath);
    }
  }

  // Determine the single owning user folder (from URL prefix or authenticated caller — never scan other users)
  const strippedRel = relPath.replace(/^(?:testing|production)[/\\]/i, '');
  const parts = strippedRel.split(/[/\\]/).filter(Boolean);
  let scopedUserFolder = parts[0] && /^FLIPI[A-Z0-9_-]+$/i.test(parts[0]) ? parts[0] : null;
  if (!scopedUserFolder) {
    try {
      const identity = await resolveGatewayIdentity(req);
      if (identity && !identity.revoked && identity.userId) {
        scopedUserFolder = String(identity.userId);
      }
    } catch (_) {}
  }

  // 2. Scoped user-folder fallback (only when URL omitted the user folder prefix)
  if (scopedUserFolder && parts[0]?.toLowerCase() !== scopedUserFolder.toLowerCase()) {
    const scopedDirect = safeJoinStorage(scopedUserFolder, strippedRel);
    if (await isFileAsync(scopedDirect)) return sendStaticFile(res, scopedDirect);
  }

  // 3. Fast-stream waiter for book pages currently being generated within the user's own folder
  const bookPageMatch = scopedUserFolder ? strippedRel.match(/books[/\\](?:[^/\\]+[/\\])?([^/\\]+)[/\\]pages[/\\](?:webp_page[/\\])?(\d+)\.(webp|json)$/i) : null;
  if (bookPageMatch) {
    const [, bookId, pageNum, ext] = bookPageMatch;
    const fileName = `${pageNum}.${ext}`;

    try {
      const candidatePagesDirs = [
        safeJoinStorage(scopedUserFolder, 'books', bookId, 'pages', 'webp_page'),
        safeJoinStorage(scopedUserFolder, 'books', 'default', bookId, 'pages', 'webp_page'),
        safeJoinStorage(scopedUserFolder, 'books', bookId, 'pages'),
        safeJoinStorage(scopedUserFolder, 'books', 'default', bookId, 'pages')
      ].filter(Boolean);

      let targetPagesDir = null;
      for (const pDir of candidatePagesDirs) {
        if (await isDirAsync(pDir)) {
          targetPagesDir = pDir;
          break;
        }
      }

      if (targetPagesDir) {
        const targetFilePath = path.join(targetPagesDir, fileName);
        const startTime = Date.now();
        while (Date.now() - startTime < 1500) {
          if (await isFileAsync(targetFilePath)) return sendStaticFile(res, targetFilePath);
          await new Promise(r => setTimeout(r, 150));
        }
        if (await isFileAsync(targetFilePath)) return sendStaticFile(res, targetFilePath);

        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        return res.status(404).json({ error: 'Page asset still generating', pageNum, inProgress: true });
      }
    } catch (e) {}
  }

  // 4. Scoped fallback scan for relative ../assets/ requests inside the user's own books folder only
  const assetMatch = strippedRel.match(/assets[/\\](Image|video|gif|audio|3D_Model|download)[/\\]([^/\\]+)$/i);
  if (assetMatch) {
    const assetFile = assetMatch[2].toLowerCase();
    const scanForFileAsync = async (dir, depth = 0) => {
      if (depth > 6) return null;
      try {
        const entries = await fs.promises.readdir(dir, { withFileTypes: true });
        for (const ent of entries) {
          const full = path.join(dir, ent.name);
          if (ent.isFile() && ent.name.toLowerCase() === assetFile) return full;
          if (ent.isDirectory()) {
            const found = await scanForFileAsync(full, depth + 1);
            if (found) return found;
          }
        }
      } catch (e) {}
      return null;
    };

    if (scopedUserFolder) {
      const userBooksDir = safeJoinStorage(scopedUserFolder, 'books');
      if (await isDirAsync(userBooksDir)) {
        const found = await scanForFileAsync(userBooksDir);
        if (found) return sendStaticFile(res, found);
      }

      // Also check <userFolder>/3D_Models/<filename> for 3D_Model assets
      if (assetMatch[1].toLowerCase() === '3d_model') {
        const direct3d = safeJoinStorage(scopedUserFolder, '3D_Models', assetMatch[2]);
        if (await isFileAsync(direct3d)) return sendStaticFile(res, direct3d);
      }
    }

    // If scopedUserFolder is missing or does not exist on disk (e.g. sanitized email), check FLIPI* userID folders
    const scopedDir = scopedUserFolder ? safeJoinStorage(scopedUserFolder) : null;
    if (!scopedDir || !(await isDirAsync(scopedDir))) {
      try {
        const rootEntries = await fs.promises.readdir(resolvedStorageRoot, { withFileTypes: true });
        for (const ent of rootEntries) {
          if (!ent.isDirectory() || !/^FLIPI/i.test(ent.name)) continue;
          if (assetMatch[1].toLowerCase() === '3d_model') {
            const candidate3d = safeJoinStorage(ent.name, '3D_Models', assetMatch[2]);
            if (await isFileAsync(candidate3d)) return sendStaticFile(res, candidate3d);
          }
          const candidateBooks = safeJoinStorage(ent.name, 'books');
          if (await isDirAsync(candidateBooks)) {
            const found = await scanForFileAsync(candidateBooks);
            if (found) return sendStaticFile(res, found);
          }
        }
      } catch (e) {}
    }
  }

  next();
};

// Shared express.static options with range headers (CORS origin strictly controlled by cors() middleware)
const staticConfig = {
  maxAge: '1d',
  setHeaders: (res) => {
    res.setHeader('Access-Control-Expose-Headers', 'Content-Length, Content-Range, ETag, Accept-Ranges');
  }
};

// Mount storage and uploads static directories
app.use('/storage', storageStaticMiddleware);
app.use('/storage', express.static(storageRoot, staticConfig));
app.use('/uploads', storageStaticMiddleware);
app.use('/uploads', express.static(storageRoot, staticConfig));

// Return 404 JSON for unmatched /storage or /uploads paths
app.use(['/storage', '/uploads'], (req, res) => {
  res.status(404).json({ success: false, message: `Asset not found: ${req.path}` });
});

// ============================================================================
// 3. GATEWAY HEALTH ENDPOINTS
// ============================================================================

// Basic gateway liveness check
app.get('/health', (req, res) => {
  res.status(200).json({
    status: 'UP',
    service: 'api-gateway',
    timestamp: new Date().toISOString()
  });
});

// Instance hostname check for load-balanced deployments
app.get('/health/instance', (req, res) => {
  res.status(200).json({
    status: 'UP',
    service: 'api-gateway',
    instance: os.hostname(),
    timestamp: new Date().toISOString()
  });
});

// ============================================================================
// 3.5 REALTIME LIVE-SYNC SSE STREAM (No notification-service dependency)
// ============================================================================
// SSE client response -> identity ({ isAdmin, userId, email } or null for anonymous)
const realtimeClients = new Map();

const broadcastRealtimeSync = (resource) => {
  if (!resource || realtimeClients.size === 0) return;
  const payload = `data: ${JSON.stringify({ resource, ts: Date.now() })}\n\n`;
  for (const clientRes of realtimeClients.keys()) {
    try {
      clientRes.write(payload);
    } catch (_) {
      realtimeClients.delete(clientRes);
    }
  }
};

const resolveRealtimeResource = (reqPath = '') => {
  const p = String(reqPath).toLowerCase();
  if (p.startsWith('/api/payment/plans') || p.startsWith('/api/payment/subscription')) return 'plan';
  if (p.startsWith('/api/templates')) return 'template';
  if (p.startsWith('/api/3d-models') || p.startsWith('/api/textures') || p.startsWith('/api/presets')) return 'assets3d';
  if (p.startsWith('/api/tickets')) return 'ticket';
  if (p.startsWith('/api/forum')) return 'forum';
  if (p.startsWith('/api/admin') || p.startsWith('/api/user')) return 'user';
  if (
    p.startsWith('/api/flipbook') ||
    p.startsWith('/api/myflipibook') ||
    p.startsWith('/api/usersetting') ||
    p.startsWith('/api/page-editor') ||
    p.startsWith('/api/customized-editor')
  ) {
    return 'storage';
  }
  return null;
};

app.get('/api/realtime/events', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  if (typeof res.flushHeaders === 'function') res.flushHeaders();

  res.write(`data: ${JSON.stringify({ resource: 'connected', ts: Date.now() })}\n\n`);
  realtimeClients.set(res, null);
  // Remember who is connected so targeted events (typing) reach only the right party
  resolveRealtimeIdentity(req)
    .then((identity) => { if (realtimeClients.has(res)) realtimeClients.set(res, identity); })
    .catch(() => {});

  const heartbeat = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch (_) {
      clearInterval(heartbeat);
      realtimeClients.delete(res);
    }
  }, 25000);

  req.on('close', () => {
    clearInterval(heartbeat);
    realtimeClients.delete(res);
  });
});

// ---------------------------------------------------------------------------
// Typing indicator (tickets + forum): "X is typing" delivered only to the other party.
//   User typing  -> admin sessions only.
//   Admin typing -> the ticket/post owner only (toUserID, or toEmail for legacy records).
// Payload carries no message content, just { kind, id, typing, fromAdmin }.
// ---------------------------------------------------------------------------
async function resolveRealtimeIdentity(req) {
  const wantsAdmin = String(req.query?.app || '') === 'admin';
  if (wantsAdmin) {
    const cookies = parseCookies(req.headers.cookie);
    const admin = verifyAdminToken(cookies.adminSessionToken);
    if (admin) return { isAdmin: true, userId: String(admin.userId || ''), email: String(admin.email || '').toLowerCase() };
    return null;
  }
  const identity = await resolveGatewayIdentity(req).catch(() => null);
  if (!identity || identity.revoked || identity.isAdminSession) return null;
  return { isAdmin: false, userId: String(identity.userId || ''), email: String(identity.email || '').toLowerCase() };
}

app.post('/api/realtime/typing', express.json({ limit: '2kb' }), async (req, res) => {
  const sender = await resolveRealtimeIdentity(req);
  if (!sender) return res.status(401).json({ success: false });

  const { kind, id, typing, toUserID, toEmail } = req.body || {};
  if (!['ticket', 'forum'].includes(kind) || !id) return res.status(400).json({ success: false });

  const payload = `data: ${JSON.stringify({
    resource: 'typing',
    kind,
    id: String(id),
    typing: typing !== false,
    fromAdmin: sender.isAdmin,
    ts: Date.now()
  })}\n\n`;

  const targetId = String(toUserID || '').trim();
  const targetEmail = String(toEmail || '').trim().toLowerCase();
  for (const [clientRes, ident] of realtimeClients.entries()) {
    if (!ident) continue;
    const deliver = sender.isAdmin
      ? !ident.isAdmin && ((targetId && ident.userId === targetId) || (!targetId && targetEmail && ident.email === targetEmail))
      : ident.isAdmin;
    if (!deliver) continue;
    try { clientRes.write(payload); } catch (_) { realtimeClients.delete(clientRes); }
  }
  res.json({ success: true });
});

app.use('/api', (req, res, next) => {
  const method = (req.method || 'GET').toUpperCase();
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
    res.on('finish', () => {
      if (res.statusCode >= 200 && res.statusCode < 400) {
        const resource = resolveRealtimeResource(req.originalUrl || req.path);
        if (resource) {
          broadcastRealtimeSync(resource);
        }
      }
    });
  }
  next();
});

// ============================================================================
// 4. PROXY HELPER & SHARED MIDDLEWARE FACTORY
// ============================================================================

// Forward original client IP headers and verified gateway identity headers downstream
const forwardClientContext = (proxyReq, req) => {
  const clientIp =
    req.headers['cf-connecting-ip'] ||
    req.headers['x-real-ip'] ||
    (req.headers['x-forwarded-for'] ? req.headers['x-forwarded-for'].split(',')[0].trim() : null) ||
    req.socket?.remoteAddress ||
    req.ip;

  if (clientIp) {
    proxyReq.setHeader('x-client-ip', clientIp);
    proxyReq.setHeader('x-real-ip', clientIp);
  }

  injectGatewayAuthHeaders(proxyReq, req);
};

// Build a standardized http-proxy-middleware instance with IP/auth forwarding and 502 error handling
const createServiceProxy = ({ target, serviceName, unavailableMessage, timeout, pathRewrite, ignoreAbortErrors = false }) => {
  const config = {
    target,
    changeOrigin: true,
    xfwd: true,
    cookieDomainRewrite: '',
    cookiePathRewrite: '/',
    on: {
      proxyReq: forwardClientContext,
      error: (err, req, res) => {
        if (ignoreAbortErrors && (req.aborted || err.code === 'ECONNRESET' || err.message === 'socket hang up')) {
          return;
        }
        console.error(`[API Gateway] Proxy error to ${serviceName} (${req.originalUrl}):`, err.message);
        if (!res.headersSent) {
          res.status(502).json({ success: false, message: unavailableMessage });
        }
      }
    }
  };

  if (timeout) {
    config.timeout = timeout;
    config.proxyTimeout = timeout;
  }
  if (pathRewrite) {
    config.pathRewrite = pathRewrite;
  }

  return createProxyMiddleware(config);
};

// ============================================================================
// 5. MICROSERVICE PROXY ROUTES
// ============================================================================

// Auth Service (port 5001) - login, register, tokens, OTP, and OAuth
app.use('/api/auth', createServiceProxy({
  target: `${AUTH_SERVICE_URL}/api/auth`,
  serviceName: 'auth-service',
  unavailableMessage: 'Auth Service unavailable. Please ensure auth service is running.'
}));

// Specialized /api/flipbook sub-route interceptors (evaluated before general /api/flipbook proxy)
const isPdfConversionRoute = (pathname) =>
  /^\/api\/flipbook\/(convert-pdf-inkscape|convert-office-to-pdf|inspect-document|export-vector-pdf|inkscape-status|office-status|check-inkscape|check-libreoffice)(\/|$|\?)/i.test(pathname);

const isPageEditorRoute = (pathname) =>
  /^\/api\/flipbook\/(save-page|save-pages-batch|get-page|rename-page|delete-page|upload-asset|upload-3d-model|delete-asset|get-gallery-assets|rename-gallery-asset|delete-gallery-asset|use-gallery-asset|inline-svgs|resolve-map-url)(\/|$|\?)/i.test(pathname);

const isCustomizedEditorRoute = (pathname) =>
  /^\/api\/flipbook\/(public|preview-image|preview-card|update-settings|reset-settings|branding|background|book-appearance|appearance|transparent-sheet|upload-customized-asset|delete-customized-asset|background-assets|copy-theme-asset|submit-lead|get-leads|leads|verify-credential|send-visibility-otp|verify-visibility-otp|customized-settings|customized_settings)(\/|$|\?)/i.test(pathname);

const pdfConversionProxy = createServiceProxy({
  target: PDF_EDITOR_SERVICE_URL,
  serviceName: 'pdf-editor-service',
  unavailableMessage: 'PDF Editor Service unavailable. Please ensure pdf-editor-service is running.',
  timeout: 300000
});

const pageEditorProxy = createServiceProxy({
  target: PAGE_EDITOR_SERVICE_URL,
  serviceName: 'page-editor-service',
  unavailableMessage: 'Page Editor Service unavailable. Please ensure page editor service is running.',
  timeout: 300000
});

const customizedEditorProxy = createServiceProxy({
  target: CUSTOMIZED_EDITOR_SERVICE_URL,
  serviceName: 'customized-editor-service',
  unavailableMessage: 'Customized Editor Service unavailable. Please ensure customized-editor-service is running.',
  timeout: 300000,
  pathRewrite: (p) => p.replace(/^\/api\/flipbook/, '/api/customized-editor')
});

// Enforce centralized JWT / Admin-session authentication before protected API proxies
app.use(gatewayAuthMiddleware);

// Route crawler /share/* previews and /api/flipbook editor sub-routes to their owning services
app.use((req, res, next) => {
  const shareMatch = req.path.match(/^\/share(?:=([^\/]+)|\/([^\/]+))?\/([a-zA-Z0-9_-]+)/i);
  if (shareMatch) {
    const shareId = shareMatch[3] || shareMatch[2] || shareMatch[1];
    const userAgent = String(req.headers['user-agent'] || '').toLowerCase();
    const isBot = /facebookexternalhit|whatsapp|twitterbot|linkedinbot|telegrambot|slackbot|discordbot|googlebot|bingbot|applebot|embedly|skypeuripreview|quora link preview|pinterest/i.test(userAgent);
    if (isBot && shareId) {
      req.url = `/api/customized-editor/preview-card/${shareId}`;
      return customizedEditorProxy(req, res, next);
    }
  }

  if (isPdfConversionRoute(req.path) || isPdfConversionRoute(req.originalUrl)) return pdfConversionProxy(req, res, next);
  if (isPageEditorRoute(req.path) || isPageEditorRoute(req.originalUrl)) return pageEditorProxy(req, res, next);
  if (isCustomizedEditorRoute(req.path) || isCustomizedEditorRoute(req.originalUrl)) return customizedEditorProxy(req, res, next);
  next();
});

// MyFlipibook Service (port 5002) - flipbooks, analytics, user settings, explore, and bookshelves
app.use('/api/analytics', createServiceProxy({
  target: `${MYFLIPIBOOK_SERVICE_URL}/api/analytics`,
  serviceName: 'myflipibook-service',
  unavailableMessage: 'Analytics Service unavailable.',
  timeout: 300000
}));

app.use('/api/flipbook', createServiceProxy({
  target: `${MYFLIPIBOOK_SERVICE_URL}/api/flipbook`,
  serviceName: 'myflipibook-service',
  unavailableMessage: 'MyFlipibook Service unavailable. Please ensure myflipibook service is running.',
  timeout: 300000
}));

app.use('/api/myflipibook', createServiceProxy({
  target: `${MYFLIPIBOOK_SERVICE_URL}/api/myflipibook`,
  serviceName: 'myflipibook-service',
  unavailableMessage: 'MyFlipibook Service unavailable. Please ensure myflipibook service is running.',
  timeout: 300000
}));

app.use('/api/usersetting', createServiceProxy({
  target: `${MYFLIPIBOOK_SERVICE_URL}/api/usersetting`,
  serviceName: 'myflipibook-service',
  unavailableMessage: 'MyFlipibook Service unavailable. Please ensure myflipibook service is running.'
}));

app.use('/api/explore', createServiceProxy({
  target: `${MYFLIPIBOOK_SERVICE_URL}/api/explore`,
  serviceName: 'myflipibook-service',
  unavailableMessage: 'Explore Service unavailable. Please ensure myflipibook service is running.',
  timeout: 300000
}));

// Bookshelf endpoints mounted under /api/profile/* -> MyFlipibook Service
['/my-shelf-books', '/add-to-shelf', '/remove-from-shelf', '/delete-shelf', '/update-shelf-order', '/update-shelf-design'].forEach((shelfEndpoint) => {
  app.use(`/api/profile${shelfEndpoint}`, createServiceProxy({
    target: `${MYFLIPIBOOK_SERVICE_URL}/api/profile${shelfEndpoint}`,
    serviceName: 'myflipibook-service',
    unavailableMessage: 'Bookshelf Service unavailable. Please ensure myflipibook service is running.',
    timeout: 300000
  }));
});

app.use('/api/shelf', createProxyMiddleware({
  target: `${MYFLIPIBOOK_SERVICE_URL}/api/shelf`,
  changeOrigin: true,
  xfwd: true,
  timeout: 300000,
  proxyTimeout: 300000,
  cookieDomainRewrite: '',
  cookiePathRewrite: '/'
}));

// Page Editor Service (port 5003) - direct page editor endpoints
app.use('/api/page-editor', createServiceProxy({
  target: `${PAGE_EDITOR_SERVICE_URL}/api/page-editor`,
  serviceName: 'page-editor-service',
  unavailableMessage: 'Page Editor Service unavailable. Please ensure page editor service is running.',
  timeout: 600000
}));

// PDF Editor Service (port 5004) - direct PDF conversion endpoints
app.use('/api/pdf-editor', createServiceProxy({
  target: `${PDF_EDITOR_SERVICE_URL}/api/pdf-editor`,
  serviceName: 'pdf-editor-service',
  unavailableMessage: 'PDF Editor Service unavailable. Please ensure pdf editor service is running.'
}));

// Customized Editor Service (port 5005) - viewer customization, branding, and leads
app.use('/api/customized-editor', createServiceProxy({
  target: `${CUSTOMIZED_EDITOR_SERVICE_URL}/api/customized-editor`,
  serviceName: 'customized-editor-service',
  unavailableMessage: 'Customized Editor Service unavailable. Please ensure customized-editor-service is running.',
  timeout: 300000,
  ignoreAbortErrors: true
}));

// 3D Editor Service (port 5006) - 3D models, textures, presets, and static HDRI/texture assets
app.use('/api/3d-models', createServiceProxy({
  target: `${THREED_EDITOR_SERVICE_URL}/api/3d-models`,
  serviceName: 'threed-editor-service',
  unavailableMessage: '3D Editor Service unavailable. Please ensure threed-editor-service is running.',
  timeout: 300000
}));

app.use('/api/textures', createServiceProxy({
  target: `${THREED_EDITOR_SERVICE_URL}/api/textures`,
  serviceName: 'threed-editor-service',
  unavailableMessage: '3D Editor Service unavailable. Please ensure threed-editor-service is running.',
  timeout: 300000
}));

app.use('/api/presets', createServiceProxy({
  target: `${THREED_EDITOR_SERVICE_URL}/api/presets`,
  serviceName: 'threed-editor-service',
  unavailableMessage: '3D Editor Service unavailable. Please ensure threed-editor-service is running.',
  timeout: 300000
}));

// Proxy template API requests to page-editor-service (backed by MongoDB `templates` collection + storage/templates)
app.use('/api/templates', createServiceProxy({
  target: `${PAGE_EDITOR_SERVICE_URL}/api/templates`,
  serviceName: 'page-editor-service',
  unavailableMessage: 'Template Service unavailable. Please ensure page-editor-service is running.',
  timeout: 300000
}));

app.use('/hdri', createProxyMiddleware({
  target: `${THREED_EDITOR_SERVICE_URL}/hdri`,
  changeOrigin: true,
  xfwd: true,
  cookieDomainRewrite: '',
  cookiePathRewrite: '/'
}));

app.use('/textures', createProxyMiddleware({
  target: `${THREED_EDITOR_SERVICE_URL}/textures`,
  changeOrigin: true,
  xfwd: true,
  cookieDomainRewrite: '',
  cookiePathRewrite: '/'
}));

// Payment Service (port 5007) - plans, subscriptions, and payment webhooks
app.use('/api/payment', createServiceProxy({
  target: `${PAYMENT_SERVICE_URL}/api/payment`,
  serviceName: 'payment-services',
  unavailableMessage: 'Payment Service unavailable. Please ensure payment service is running.'
}));

// App Service (port 5008) - user profiles, accounts, community forum, and support tickets
app.use('/api/profile', createServiceProxy({
  target: `${APP_SERVICE_URL}/api/profile`,
  serviceName: 'app-service',
  unavailableMessage: 'Profile Service unavailable. Please ensure app-service is running.',
  timeout: 300000
}));

app.use('/api/user', createServiceProxy({
  target: `${APP_SERVICE_URL}/api/user`,
  serviceName: 'app-service',
  unavailableMessage: 'User Service unavailable. Please ensure app-service is running.'
}));

app.use('/api/users', createServiceProxy({
  target: `${APP_SERVICE_URL}/api/users`,
  serviceName: 'app-service',
  unavailableMessage: 'User Service unavailable. Please ensure app-service is running.'
}));

// Communication Service (port 5011) - community forum and support tickets
app.use('/api/forum', createServiceProxy({
  target: `${COMMUNICATION_SERVICE_URL}/api/forum`,
  serviceName: 'communication-services',
  unavailableMessage: 'Forum Service unavailable. Please ensure communication-services is running.'
}));

app.use('/api/tickets', createServiceProxy({
  target: `${COMMUNICATION_SERVICE_URL}/api/tickets`,
  serviceName: 'communication-services',
  unavailableMessage: 'Support Ticket Service unavailable. Please ensure communication-services is running.'
}));

// Admin User Service (port 5009) - admin dashboard, moderation, and analytics
app.use('/api/admin', createServiceProxy({
  target: `${ADMIN_USER_SERVICE_URL}/api/admin`,
  serviceName: 'admin-user-service',
  unavailableMessage: 'Admin Service unavailable. Please ensure admin-user-service is running.'
}));

// Notification Service (port 5010) - user notifications & Socket.IO real-time channel
app.use('/api/notifications', createServiceProxy({
  target: `${NOTIFICATION_SERVICE_URL}/api/notifications`,
  serviceName: 'notification-service',
  unavailableMessage: 'Notification Service unavailable. Please ensure notification-service is running.'
}));

const socketProxy = createProxyMiddleware({
  target: NOTIFICATION_SERVICE_URL,
  pathFilter: '/socket.io',
  changeOrigin: true,
  ws: true,
  xfwd: true,
  cookieDomainRewrite: '',
  cookiePathRewrite: '/'
});
app.use(socketProxy);

// ============================================================================
// 6. SERVER STARTUP & PROCESS ERROR HANDLERS
// ============================================================================

// Start HTTP gateway and log active route mappings
const server = app.listen(PORT, '0.0.0.0', () => {
  console.log(`[API Gateway] Running on http://localhost:${PORT}`);
  console.log(`[API Gateway] Routing /api/auth -> ${AUTH_SERVICE_URL}`);
  console.log(`[API Gateway] Routing /api/flipbook -> ${MYFLIPIBOOK_SERVICE_URL}`);
  console.log(`[API Gateway] Routing /api/myflipibook -> ${MYFLIPIBOOK_SERVICE_URL}`);
  console.log(`[API Gateway] Routing /api/usersetting -> ${MYFLIPIBOOK_SERVICE_URL}`);
  console.log(`[API Gateway] Routing /api/page-editor -> ${PAGE_EDITOR_SERVICE_URL}`);
  console.log(`[API Gateway] Routing /api/pdf-editor -> ${PDF_EDITOR_SERVICE_URL}`);
  console.log(`[API Gateway] Routing /api/customized-editor -> ${CUSTOMIZED_EDITOR_SERVICE_URL}`);
  console.log(`[API Gateway] Routing /api/3d-models -> ${THREED_EDITOR_SERVICE_URL}`);
  console.log(`[API Gateway] Routing /api/textures -> ${THREED_EDITOR_SERVICE_URL}`);
  console.log(`[API Gateway] Routing /api/presets -> ${THREED_EDITOR_SERVICE_URL}`);
  console.log(`[API Gateway] Routing /hdri -> ${THREED_EDITOR_SERVICE_URL}`);
  console.log(`[API Gateway] Routing /textures -> ${THREED_EDITOR_SERVICE_URL}`);
  console.log(`[API Gateway] Routing /api/payment -> ${PAYMENT_SERVICE_URL}`);
  console.log(`[API Gateway] Routing /api/user -> ${APP_SERVICE_URL}`);
  console.log(`[API Gateway] Routing /api/forum -> ${COMMUNICATION_SERVICE_URL}`);
  console.log(`[API Gateway] Routing /api/tickets -> ${COMMUNICATION_SERVICE_URL}`);
  console.log(`[API Gateway] Routing /api/admin -> ${ADMIN_USER_SERVICE_URL}`);
  console.log(`[API Gateway] Routing /api/notifications -> ${NOTIFICATION_SERVICE_URL}`);
});

server.on('upgrade', (req, socket, head) => {
  if (req.url && req.url.startsWith('/socket.io')) {
    socketProxy.upgrade(req, socket, head);
  }
});

// Log uncaught process-level errors without crashing silently
process.on('uncaughtException', (err) => {
  console.error('[CRITICAL] Uncaught exception in api-gateway:', err);
});
process.on('unhandledRejection', (reason) => {
  console.error('[CRITICAL] Unhandled rejection in api-gateway:', reason);
});

module.exports = app;
