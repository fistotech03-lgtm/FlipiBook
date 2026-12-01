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

const resolveSocketUser = (socket) => {
  const cookies = parseCookies(socket.handshake.headers?.cookie || '');
  const authHeader = socket.handshake.headers?.authorization || '';
  const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.split(' ')[1] : null;
  const token =
    cookies.token ||
    cookies.accessToken ||
    socket.handshake.auth?.token ||
    bearerToken;
  const refreshToken = cookies.refreshToken;

  let decoded = token ? verifyToken(token) : null;
  if ((!decoded || (!decoded.emailId && !decoded.email)) && refreshToken) {
    decoded = verifyToken(refreshToken);
  }
  return decoded;
};

const initSocket = (httpServer, isAllowedOrigin) => {
  ioInstance = new Server(httpServer, {
    path: '/socket.io',
    cors: {
      origin: (origin, callback) => callback(null, isAllowedOrigin(origin)),
      credentials: true
    }
  });

  ioInstance.use((socket, next) => {
    const decoded = resolveSocketUser(socket);
    const email = String(decoded?.emailId || decoded?.email || '').trim().toLowerCase();
    if (!email) {
      return next(new Error('Unauthorized'));
    }
    socket.user = decoded;
    socket.userEmail = email;
    return next();
  });

  ioInstance.on('connection', (socket) => {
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
