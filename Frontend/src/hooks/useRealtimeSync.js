import { useEffect, useRef, useCallback } from 'react';
import axios from 'axios';
import { useAuth, useEntitlements } from '../store/hooks';
import { useSocketPlanSync } from '../socket';

/**
 * Global real-time sync hook:
 * 1. Subscribes to API Gateway SSE stream (/api/realtime/events) with zero notification-service dependency.
 * 2. Revalidates on window focus / tab visibility change (throttled) as a fallback.
 * 3. Automatically logs out the client if the backend returns 401 SESSION_REVOKED.
 */
export const useRealtimeSync = () => {
  const { user, isAuthenticated, logout } = useAuth();
  const { status: subscriptionStatus, retryAttempt, refreshEntitlements } = useEntitlements();
  const backendUrl = import.meta.env.VITE_BACKEND_URL || '';

  const authKey = user?.userId || user?._id || user?.id || user?.emailId || user?.email || '';
  useSocketPlanSync({
    isAuthenticated,
    authKey,
    subscriptionStatus,
    retryAttempt,
    refreshEntitlements,
  });

  const lastSyncRef = useRef(0);
  const userRef = useRef(user);
  userRef.current = user;
  const logoutRef = useRef(logout);
  logoutRef.current = logout;

  const syncStorageAndEntitlements = useCallback(async () => {
    if (!userRef.current) return;
    try {
      refreshEntitlements();
      window.dispatchEvent(new CustomEvent('flipibook_storage_updated'));
    } catch (_) {}
  }, [refreshEntitlements]);

  useEffect(() => {
    let es = null;
    try {
      es = new EventSource(`${backendUrl}/api/realtime/events`, { withCredentials: true });
      es.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data || '{}');
          const resource = data?.resource;
          if (!resource || resource === 'connected') return;

          // Typing indicator pings: separate event so screens don't refetch data on every keystroke
          if (resource === 'typing') {
            window.dispatchEvent(new CustomEvent('flipibook:typing', { detail: data }));
            return;
          }

          if (resource === 'plan' || resource === 'storage' || resource === 'user') {
            syncStorageAndEntitlements();
          }

          window.dispatchEvent(new CustomEvent('flipibook:sync', { detail: data }));
        } catch (_) {}
      };
    } catch (_) {}

    const handleFocusOrVisible = () => {
      if (document.visibilityState === 'hidden') return;
      const now = Date.now();
      if (now - lastSyncRef.current < 10000) return;
      lastSyncRef.current = now;
      syncStorageAndEntitlements();
      window.dispatchEvent(new CustomEvent('flipibook:sync', { detail: { resource: 'focus', ts: now } }));
    };

    window.addEventListener('focus', handleFocusOrVisible);
    document.addEventListener('visibilitychange', handleFocusOrVisible);

    const interceptorId = axios.interceptors.response.use(
      (res) => res,
      (err) => {
        if (err?.response?.status === 401 && err?.response?.data?.code === 'SESSION_REVOKED' && userRef.current) {
          try {
            logoutRef.current?.();
          } catch (_) {}
        }
        return Promise.reject(err);
      }
    );

    return () => {
      if (es) es.close();
      window.removeEventListener('focus', handleFocusOrVisible);
      document.removeEventListener('visibilitychange', handleFocusOrVisible);
      axios.interceptors.response.eject(interceptorId);
    };
  }, [backendUrl, syncStorageAndEntitlements]);
};

export function RealtimeSyncGate() {
  useRealtimeSync();
  return null;
}

export default useRealtimeSync;
