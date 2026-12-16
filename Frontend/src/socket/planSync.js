import { useEffect, useRef } from 'react';
import { connectSocket, disconnectSocket, onSocketStatusChange } from './socketClient';

/**
 * Keeps the user's verified plan synced across slow/dropped networks:
 * - Connects the shared socket when authenticated.
 * - Retries failed/slow entitlement checks with exponential backoff without dropping the user to Free.
 * - Re-syncs immediately when the browser comes back online or the socket reconnects.
 */
export const useSocketPlanSync = ({
  isAuthenticated,
  authKey,
  subscriptionStatus,
  retryAttempt = 0,
  refreshEntitlements,
}) => {
  const refreshRef = useRef(refreshEntitlements);
  refreshRef.current = refreshEntitlements;

  const prevStatusRef = useRef('disconnected');

  // Manage shared socket lifecycle & listen for reconnect / server plan pushes
  useEffect(() => {
    if (!isAuthenticated || !authKey) {
      disconnectSocket();
      return;
    }

    const socket = connectSocket(authKey);
    const handlePlanPush = () => {
      refreshRef.current?.();
    };

    if (socket) {
      socket.on('entitlements:updated', handlePlanPush);
      socket.on('subscription:updated', handlePlanPush);
    }

    const unsubStatus = onSocketStatusChange((nextStatus) => {
      const wasDown = prevStatusRef.current === 'reconnecting' || prevStatusRef.current === 'disconnected';
      prevStatusRef.current = nextStatus;
      if (nextStatus === 'connected' && wasDown) {
        refreshRef.current?.();
      }
    });

    const handleOnline = () => {
      connectSocket(authKey);
      refreshRef.current?.();
    };
    window.addEventListener('online', handleOnline);

    return () => {
      if (socket) {
        socket.off('entitlements:updated', handlePlanPush);
        socket.off('subscription:updated', handlePlanPush);
      }
      unsubStatus();
      window.removeEventListener('online', handleOnline);
    };
  }, [isAuthenticated, authKey]);

  // Exponential backoff retry whenever entitlements are in 'retrying' state
  useEffect(() => {
    if (!isAuthenticated || subscriptionStatus !== 'retrying') return;
    const delayMs = Math.min(30000, 2000 * Math.pow(2, Math.min(retryAttempt, 4)));
    const timer = setTimeout(() => {
      if (typeof navigator === 'undefined' || navigator.onLine !== false) {
        refreshRef.current?.();
      }
    }, delayMs);
    return () => clearTimeout(timer);
  }, [isAuthenticated, subscriptionStatus, retryAttempt]);
};
