import { io } from 'socket.io-client';
import {
  CSRF_COOKIE_NAME,
  ensureCsrfToken,
  getCookieValue,
  isTrustedApiDestination,
} from '../utils/auth/tokenRefreshCoordinator';

const BACKEND_URL = (import.meta.env.VITE_BACKEND_URL || '').trim().replace(/\/+$/, '');
const SOCKET_TARGET = BACKEND_URL || '/socket.io';

let socketInstance = null;
let activeAuthKey = null;
let connectionAttemptId = 0;
let connectionStatus = 'disconnected'; // 'disconnected' | 'connecting' | 'connected' | 'reconnecting'
const statusListeners = new Set();

const canAttachCsrfHeader = () => isTrustedApiDestination(SOCKET_TARGET, BACKEND_URL);

const updateCsrfHeaders = (headersObj, token) => {
  if (!headersObj) return;
  const resolved = token ?? getCookieValue(CSRF_COOKIE_NAME);
  if (canAttachCsrfHeader() && resolved) {
    headersObj['X-CSRF-Token'] = resolved;
  } else {
    delete headersObj['X-CSRF-Token'];
  }
};

const connectWithCsrf = (socket, headersObj, attemptId) => {
  if (!canAttachCsrfHeader()) {
    socket.connect();
    return;
  }

  const existingToken = getCookieValue(CSRF_COOKIE_NAME);
  if (existingToken) {
    updateCsrfHeaders(headersObj, existingToken);
    socket.connect();
    return;
  }

  ensureCsrfToken(BACKEND_URL)
    .then((token) => {
      if (attemptId !== connectionAttemptId || socketInstance !== socket) {
        return;
      }
      updateCsrfHeaders(headersObj, token);
      if (!socket.connected) {
        socket.connect();
      }
    })
    .catch(() => {
      if (attemptId !== connectionAttemptId || socketInstance !== socket) {
        return;
      }
      updateCsrfHeaders(headersObj);
      if (!socket.connected) {
        socket.connect();
      }
    });
};

const notifyStatus = (nextStatus) => {
  connectionStatus = nextStatus;
  statusListeners.forEach((cb) => {
    try {
      cb(nextStatus);
    } catch {
      /* ignore listener errors */
    }
  });
};

/**
 * Returns the shared singleton Socket.IO client, creating or reconnecting it
 * when `authKey` changes.
 */
export const connectSocket = (authKey) => {
  if (!authKey) {
    disconnectSocket();
    return null;
  }

  if (socketInstance && activeAuthKey === authKey) {
    if (!socketInstance.connected && !socketInstance.active) {
      connectionAttemptId += 1;
      const attemptId = connectionAttemptId;
      const headersObj =
        socketInstance.io?.opts?.extraHeaders ||
        socketInstance.io?.opts?.transportOptions?.polling?.extraHeaders;
      connectWithCsrf(socketInstance, headersObj, attemptId);
    }
    return socketInstance;
  }

  if (socketInstance) {
    socketInstance.removeAllListeners();
    socketInstance.disconnect();
    socketInstance = null;
  }

  connectionAttemptId += 1;
  const attemptId = connectionAttemptId;
  activeAuthKey = authKey;
  notifyStatus('connecting');

  const csrfHeaders = {};
  updateCsrfHeaders(csrfHeaders);

  socketInstance = io(BACKEND_URL || undefined, {
    path: '/socket.io',
    autoConnect: false,
    withCredentials: true,
    transports: ['polling', 'websocket'],
    extraHeaders: csrfHeaders,
    transportOptions: {
      polling: {
        extraHeaders: csrfHeaders,
      },
    },
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1500,
    reconnectionDelayMax: 15000,
    timeout: 20000,
  });

  socketInstance.on('connect', () => {
    notifyStatus('connected');
  });

  socketInstance.on('disconnect', () => {
    if (activeAuthKey) {
      notifyStatus('reconnecting');
    } else {
      notifyStatus('disconnected');
    }
  });

  socketInstance.on('connect_error', () => {
    updateCsrfHeaders(csrfHeaders);
    if (canAttachCsrfHeader() && !csrfHeaders['X-CSRF-Token']) {
      ensureCsrfToken(BACKEND_URL)
        .then((token) => updateCsrfHeaders(csrfHeaders, token))
        .catch(() => {});
    }
  });

  socketInstance.io.on('reconnect_attempt', () => {
    updateCsrfHeaders(csrfHeaders);
    notifyStatus('reconnecting');
  });

  socketInstance.io.on('reconnect', () => {
    notifyStatus('connected');
  });

  connectWithCsrf(socketInstance, csrfHeaders, attemptId);

  return socketInstance;
};

/**
 * Disconnects and clears the singleton Socket.IO client (e.g. on logout).
 */
export const disconnectSocket = () => {
  connectionAttemptId += 1;
  activeAuthKey = null;
  if (socketInstance) {
    socketInstance.removeAllListeners();
    socketInstance.disconnect();
    socketInstance = null;
  }
  notifyStatus('disconnected');
};

/**
 * Returns the current Socket.IO instance (if connected/initialized).
 */
export const getSocket = () => socketInstance;

/**
 * Returns current socket connection state.
 */
export const getSocketStatus = () => connectionStatus;

/**
 * Subscribes to socket connection status changes. Returns an unsubscribe fn.
 */
export const onSocketStatusChange = (listener) => {
  if (typeof listener !== 'function') return () => {};
  statusListeners.add(listener);
  return () => {
    statusListeners.delete(listener);
  };
};
