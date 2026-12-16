import { io } from 'socket.io-client';

const BACKEND_URL = (import.meta.env.VITE_BACKEND_URL || '').trim().replace(/\/+$/, '');

let socketInstance = null;
let activeAuthKey = null;
let connectionStatus = 'disconnected'; // 'disconnected' | 'connecting' | 'connected' | 'reconnecting'
const statusListeners = new Set();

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
      socketInstance.connect();
    }
    return socketInstance;
  }

  if (socketInstance) {
    socketInstance.removeAllListeners();
    socketInstance.disconnect();
    socketInstance = null;
  }

  activeAuthKey = authKey;
  notifyStatus('connecting');

  socketInstance = io(BACKEND_URL || undefined, {
    path: '/socket.io',
    withCredentials: true,
    transports: ['polling', 'websocket'],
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

  socketInstance.io.on('reconnect_attempt', () => {
    notifyStatus('reconnecting');
  });

  socketInstance.io.on('reconnect', () => {
    notifyStatus('connected');
  });

  return socketInstance;
};

/**
 * Disconnects and clears the singleton Socket.IO client (e.g. on logout).
 */
export const disconnectSocket = () => {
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
