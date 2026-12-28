const { Server } = require('socket.io');
const { verifyToken } = require('../../../app-service/src/utils/jwtHelper');

let ioInstance = null;

const parseCookies = (cookieHeader = '') => {
  const cookies = {};
  if (!cookieHeader || typeof cookieHeader !== 'string') return cookies;
  cookieHeader.split(';').forEach((part) => {
    const idx = part.indexOf('=');
    if (idx === -1) return;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (!key) return;
    try {
      cookies[key] = decodeURIComponent(val);
    } catch {
      cookies[key] = val;
    }
  });
  return cookies;
};

const { resolveDirectSession } = require('../../../../shared/middlewares/createServiceAuthMiddleware');

const resolveSocketUser = async (socket) => {
  const cookies = parseCookies(socket.handshake.headers?.cookie || '');
  const authHeader = socket.handshake.headers?.authorization || '';
  const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.split(' ')[1] : null;
  const token =
    cookies.token ||
    cookies.accessToken ||
    socket.handshake.auth?.token ||
    bearerToken;
  const decoded = token && verifyToken(token);
  if (!decoded?.sessionId || !decoded.userId || !decoded.exp) return null;
  return resolveDirectSession(decoded);
};

const initSocket = (httpServer, isAllowedOrigin) => {
  ioInstance = new Server(httpServer, {
    path: '/socket.io',
    cors: {
      origin: (origin, callback) => callback(null, isAllowedOrigin(origin)),
      credentials: true
    }
  });

  ioInstance.use(async (socket, next) => {
    const decoded = await resolveSocketUser(socket).catch(() => null);
    const email = String(decoded?.emailId || decoded?.email || '').trim().toLowerCase();
    if (!email) {
      return next(new Error('Unauthorized'));
    }
    socket.user = decoded;
    socket.userEmail = email;
    return next();
  });

  ioInstance.on('connection', (socket) => {
    const expiry = setTimeout(() => socket.disconnect(true), Math.max(0, socket.user.exp * 1000 - Date.now()));
    const recheck = setInterval(async () => {
      const current = await resolveSocketUser(socket).catch(() => null);
      if (current?.emailId?.toLowerCase() !== socket.userEmail) socket.disconnect(true);
    }, 60000);
    socket.once('disconnect', () => { clearInterval(recheck); clearTimeout(expiry); });
    if (socket.userEmail) {
      socket.join(`user:${socket.userEmail}`);
    }
  });

  return ioInstance;
};

const emitToUser = (email, event, payload) => {
  if (!ioInstance || !email) return;
  const clean = String(email).trim().toLowerCase();
  if (!clean) return;
  ioInstance.to(`user:${clean}`).emit(event, payload);
};

module.exports = { initSocket, emitToUser };
