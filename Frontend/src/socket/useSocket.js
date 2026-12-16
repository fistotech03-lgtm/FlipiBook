import { useEffect, useState } from 'react';
import {
  connectSocket,
  disconnectSocket,
  getSocket,
  getSocketStatus,
  onSocketStatusChange,
} from './socketClient';

/**
 * Manages the shared socket lifecycle for the currently authenticated user.
 */
export const useSocketConnection = (authKey) => {
  const [status, setStatus] = useState(() => getSocketStatus());

  useEffect(() => {
    const unsub = onSocketStatusChange(setStatus);
    if (authKey) {
      connectSocket(authKey);
    } else {
      disconnectSocket();
    }
    return unsub;
  }, [authKey]);

  return { socket: getSocket(), status };
};

/**
 * Subscribes a React component to an event on the shared Socket.IO client.
 */
export const useSocketEvent = (eventName, handler, enabled = true) => {
  useEffect(() => {
    if (!enabled || !eventName || typeof handler !== 'function') return;
    const socket = getSocket();
    if (!socket) return;

    socket.on(eventName, handler);
    return () => {
      socket.off(eventName, handler);
    };
  }, [eventName, handler, enabled]);
};
