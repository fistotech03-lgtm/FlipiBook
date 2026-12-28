const { createProxyMiddleware } = require('http-proxy-middleware');
const { SERVICES } = require('../config/gatewayConfig');
const { injectGatewayAuthHeaders } = require('../middlewares/gatewayAuthMiddleware');
const { publishStaffEvent } = require('../middlewares/realtimeSync');
const { STAFF_EVENT_HEADER } = require('../../../shared/utils/staffEvents');
const { stripUntrustedIdentityHeaders } = require('../../../shared/utils/securityConfig');

// Forward original client IP headers and verified gateway identity headers downstream
const forwardClientContext = (proxyReq, req) => {
  // Express resolves req.ip through the configured trusted proxy chain.
  const clientIp = req.ip || req.socket?.remoteAddress;
  proxyReq.removeHeader('cf-connecting-ip');
  if (clientIp) {
    proxyReq.setHeader('x-client-ip', clientIp);
    proxyReq.setHeader('x-real-ip', clientIp);
    proxyReq.setHeader('x-forwarded-for', clientIp);
  }

  injectGatewayAuthHeaders(proxyReq, req);
};

// Build a standardized http-proxy-middleware instance with IP/auth forwarding and 502 error handling
const createServiceProxy = ({ target, serviceName, unavailableMessage, timeout, pathRewrite, ignoreAbortErrors = false, onProxyRes }) => {
  const config = {
    target,
    changeOrigin: true,
    xfwd: true,
    cookieDomainRewrite: '',
    // Preserve the auth service's refresh cookie path.
    on: {
      proxyReq: forwardClientContext,
      error: (err, req, res) => {
        if (ignoreAbortErrors && (req.aborted || err.code === 'ECONNRESET' || err.message === 'socket hang up')) {
          return;
        }
        console.error(`[API Gateway] Proxy error to ${serviceName} (${req.originalUrl.split('?')[0]}):`, err.message);
        if (!res.headersSent) {
          res.status(502).json({ success: false, message: unavailableMessage });
        }
      }
    }
  };

  config.on.proxyRes = (proxyRes, req, res) => {
    if (proxyRes.statusCode === 429) {
      proxyRes.headers['x-flipibook-rate-limit-source'] = serviceName;
      proxyRes.headers['cache-control'] = 'no-store';
    }
    return onProxyRes?.(proxyRes, req, res);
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

// Specialized /api/flipbook sub-route matchers
const isPdfConversionRoute = (pathname) =>
  /^\/api\/flipbook\/(convert-pdf-inkscape|convert-office-to-pdf|inspect-document|export-vector-pdf|inkscape-status|office-status|check-inkscape|check-libreoffice)(\/|$|\?)/i.test(pathname);

const isPageEditorRoute = (pathname) =>
  /^\/api\/flipbook\/(save-page|save-pages-batch|get-page|rename-page|delete-page|upload-asset|upload-3d-model|delete-asset|get-gallery-assets|rename-gallery-asset|delete-gallery-asset|use-gallery-asset|inline-svgs|resolve-map-url)(\/|$|\?)/i.test(pathname);

const isCustomizedEditorRoute = (pathname) =>
  /^\/api\/flipbook\/(public|preview-image|preview-card|update-settings|reset-settings|branding|background|book-appearance|appearance|transparent-sheet|upload-customized-asset|delete-customized-asset|background-assets|copy-theme-asset|submit-lead|get-leads|leads|verify-credential|send-visibility-otp|verify-visibility-otp|customized-settings|customized_settings)(\/|$|\?)/i.test(pathname);

// Mount /api/auth BEFORE gatewayAuthMiddleware so login/signup/refresh work unauthenticated.
// Always strip client-spoofed identity headers and block external /api/auth/internal access.
const mountAuthProxy = (app) => {
  app.use('/api/auth', (req, res, next) => {
    stripUntrustedIdentityHeaders(req.headers);
    const subPath = (req.path || '').toLowerCase();
    if (subPath.startsWith('/internal/') || subPath === '/internal') {
      return res.status(403).json({
        success: false,
        code: 'FORBIDDEN',
        message: 'Internal authentication endpoints are not externally accessible.'
      });
    }
    return next();
  }, createServiceProxy({
    target: `${SERVICES.AUTH}/api/auth`,
    serviceName: 'auth-service',
    unavailableMessage: 'Auth Service unavailable. Please ensure auth service is running.'
  }));
};

// Mount all protected microservice proxies AFTER gatewayAuthMiddleware; returns socketProxy for WS upgrades
const mountProtectedProxies = (app) => {
  const pdfConversionProxy = createServiceProxy({
    target: SERVICES.PDF_EDITOR,
    serviceName: 'pdf-editor-service',
    unavailableMessage: 'PDF Editor Service unavailable. Please ensure pdf-editor-service is running.',
    timeout: 300000
  });

  const pageEditorProxy = createServiceProxy({
    target: SERVICES.PAGE_EDITOR,
    serviceName: 'page-editor-service',
    unavailableMessage: 'Page Editor Service unavailable. Please ensure page editor service is running.',
    timeout: 300000
  });

  const customizedEditorProxy = createServiceProxy({
    target: SERVICES.CUSTOMIZED_EDITOR,
    serviceName: 'customized-editor-service',
    unavailableMessage: 'Customized Editor Service unavailable. Please ensure customized-editor-service is running.',
    timeout: 300000,
    pathRewrite: (p) => p.replace(/^\/api\/flipbook/, '/api/customized-editor')
  });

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
    if (req.path === '/api/myflipibook/update-settings') {
      req.url = req.url.replace('/api/myflipibook/', '/api/customized-editor/');
      return customizedEditorProxy(req, res, next);
    }
    if (isCustomizedEditorRoute(req.path) || isCustomizedEditorRoute(req.originalUrl)) return customizedEditorProxy(req, res, next);
    next();
  });

  // MyFlipibook Service (port 5002)
  app.use('/api/analytics', createServiceProxy({
    target: `${SERVICES.MYFLIPIBOOK}/api/analytics`,
    serviceName: 'myflipibook-service',
    unavailableMessage: 'Analytics Service unavailable.',
    timeout: 300000
  }));

  app.use('/api/flipbook', createServiceProxy({
    target: `${SERVICES.MYFLIPIBOOK}/api/flipbook`,
    serviceName: 'myflipibook-service',
    unavailableMessage: 'MyFlipibook Service unavailable. Please ensure myflipibook service is running.',
    timeout: 300000
  }));

  app.use('/api/myflipibook', createServiceProxy({
    target: `${SERVICES.MYFLIPIBOOK}/api/myflipibook`,
    serviceName: 'myflipibook-service',
    unavailableMessage: 'MyFlipibook Service unavailable. Please ensure myflipibook service is running.',
    timeout: 300000
  }));

  app.use('/api/usersetting', createServiceProxy({
    target: `${SERVICES.MYFLIPIBOOK}/api/usersetting`,
    serviceName: 'myflipibook-service',
    unavailableMessage: 'MyFlipibook Service unavailable. Please ensure myflipibook service is running.'
  }));

  app.use('/api/explore', createServiceProxy({
    target: `${SERVICES.MYFLIPIBOOK}/api/explore`,
    serviceName: 'myflipibook-service',
    unavailableMessage: 'Explore Service unavailable. Please ensure myflipibook service is running.',
    timeout: 300000
  }));

  ['/my-shelf-books', '/add-to-shelf', '/remove-from-shelf', '/delete-shelf', '/update-shelf-order', '/update-shelf-design'].forEach((shelfEndpoint) => {
    app.use(`/api/profile${shelfEndpoint}`, createServiceProxy({
      target: `${SERVICES.MYFLIPIBOOK}/api/profile${shelfEndpoint}`,
      serviceName: 'myflipibook-service',
      unavailableMessage: 'Bookshelf Service unavailable. Please ensure myflipibook service is running.',
      timeout: 300000
    }));
  });

  app.use('/api/shelf', createProxyMiddleware({
    target: `${SERVICES.MYFLIPIBOOK}/api/shelf`,
    changeOrigin: true,
    xfwd: true,
    timeout: 300000,
    proxyTimeout: 300000,
    cookieDomainRewrite: '',
    cookiePathRewrite: '/'
  }));

  // Page Editor Service (port 5003)
  app.use('/api/page-editor', createServiceProxy({
    target: `${SERVICES.PAGE_EDITOR}/api/page-editor`,
    serviceName: 'page-editor-service',
    unavailableMessage: 'Page Editor Service unavailable. Please ensure page editor service is running.',
    timeout: 600000
  }));

  app.use('/api/templates', createServiceProxy({
    target: `${SERVICES.PAGE_EDITOR}/api/templates`,
    serviceName: 'page-editor-service',
    unavailableMessage: 'Template Service unavailable. Please ensure page-editor-service is running.',
    timeout: 300000
  }));

  // PDF Editor Service (port 5004)
  app.use('/api/pdf-editor', createServiceProxy({
    target: `${SERVICES.PDF_EDITOR}/api/pdf-editor`,
    serviceName: 'pdf-editor-service',
    unavailableMessage: 'PDF Editor Service unavailable. Please ensure pdf editor service is running.'
  }));

  // Customized Editor Service (port 5005)
  app.use('/api/customized-editor', createServiceProxy({
    target: `${SERVICES.CUSTOMIZED_EDITOR}/api/customized-editor`,
    serviceName: 'customized-editor-service',
    unavailableMessage: 'Customized Editor Service unavailable. Please ensure customized-editor-service is running.',
    timeout: 300000,
    ignoreAbortErrors: true
  }));

  // 3D Editor Service (port 5006)
  app.use('/api/3d-models', createServiceProxy({
    target: `${SERVICES.THREED_EDITOR}/api/3d-models`,
    serviceName: 'threed-editor-service',
    unavailableMessage: '3D Editor Service unavailable. Please ensure threed-editor-service is running.',
    timeout: 300000
  }));

  app.use('/api/textures', createServiceProxy({
    target: `${SERVICES.THREED_EDITOR}/api/textures`,
    serviceName: 'threed-editor-service',
    unavailableMessage: '3D Editor Service unavailable. Please ensure threed-editor-service is running.',
    timeout: 300000
  }));

  app.use('/api/presets', createServiceProxy({
    target: `${SERVICES.THREED_EDITOR}/api/presets`,
    serviceName: 'threed-editor-service',
    unavailableMessage: '3D Editor Service unavailable. Please ensure threed-editor-service is running.',
    timeout: 300000
  }));

  app.use('/hdri', createProxyMiddleware({
    target: `${SERVICES.THREED_EDITOR}/hdri`,
    changeOrigin: true,
    xfwd: true,
    cookieDomainRewrite: '',
    cookiePathRewrite: '/'
  }));

  app.use('/textures', createProxyMiddleware({
    target: `${SERVICES.THREED_EDITOR}/textures`,
    changeOrigin: true,
    xfwd: true,
    cookieDomainRewrite: '',
    cookiePathRewrite: '/'
  }));

  // Payment Service (port 5007)
  app.use('/api/payment', createServiceProxy({
    target: `${SERVICES.PAYMENT}/api/payment`,
    serviceName: 'payment-services',
    unavailableMessage: 'Payment Service unavailable. Please ensure payment service is running.'
  }));

  // App Service (port 5008)
  app.use('/api/profile', createServiceProxy({
    target: `${SERVICES.APP}/api/profile`,
    serviceName: 'app-service',
    unavailableMessage: 'Profile Service unavailable. Please ensure app-service is running.',
    timeout: 300000
  }));

  app.use('/api/user', createServiceProxy({
    target: `${SERVICES.APP}/api/user`,
    serviceName: 'app-service',
    unavailableMessage: 'User Service unavailable. Please ensure app-service is running.'
  }));

  app.use('/api/users', createServiceProxy({
    target: `${SERVICES.APP}/api/users`,
    serviceName: 'app-service',
    unavailableMessage: 'User Service unavailable. Please ensure app-service is running.'
  }));

  // Communication Service (port 5011)
  app.use('/api/forum', createServiceProxy({
    target: `${SERVICES.COMMUNICATION}/api/forum`,
    serviceName: 'communication-services',
    unavailableMessage: 'Forum Service unavailable. Please ensure communication-services is running.'
  }));

  app.use('/api/tickets', createServiceProxy({
    target: `${SERVICES.COMMUNICATION}/api/tickets`,
    serviceName: 'communication-services',
    unavailableMessage: 'Support Ticket Service unavailable. Please ensure communication-services is running.'
  }));

  // Admin User Service (port 5009)
  app.use('/api/admin', createServiceProxy({
    target: `${SERVICES.ADMIN_USER}/api/admin`,
    serviceName: 'admin-user-service',
    unavailableMessage: 'Admin Service unavailable. Please ensure admin-user-service is running.',
    // The live signal is for the gateway only: it never reaches the browser as a header
    onProxyRes: (proxyRes) => {
      const staffEvent = proxyRes.headers[STAFF_EVENT_HEADER];
      if (!staffEvent) return;
      delete proxyRes.headers[STAFF_EVENT_HEADER];
      publishStaffEvent(staffEvent);
    }
  }));

  // Notification Service (port 5010) + Socket.IO WebSocket channel
  app.use('/api/notifications', createServiceProxy({
    target: `${SERVICES.NOTIFICATION}/api/notifications`,
    serviceName: 'notification-service',
    unavailableMessage: 'Notification Service unavailable. Please ensure notification-service is running.'
  }));

  const socketProxy = createProxyMiddleware({
    target: SERVICES.NOTIFICATION,
    pathFilter: '/socket.io',
    changeOrigin: true,
    // server.js validates transport before invoking .upgrade() explicitly.
    ws: false,
    xfwd: true,
    cookieDomainRewrite: '',
    cookiePathRewrite: '/'
  });
  app.use(socketProxy);

  return socketProxy;
};

module.exports = { mountAuthProxy, mountProtectedProxies };
