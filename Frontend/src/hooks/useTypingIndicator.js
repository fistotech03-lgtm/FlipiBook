import { useCallback, useEffect, useRef, useState } from 'react';
import { apiFetch } from '../utils/auth/tokenRefreshCoordinator';

const SEND_EVERY_MS = 2500; // throttle "typing" pings
const SHOW_FOR_MS = 5000; // hide the bubble if no ping arrives

/**
 * Typing indicator for a ticket / forum conversation (user side).
 * - notifyTyping(): call on every keystroke (throttled ping to the gateway)
 * - stopTyping(): call on send / clear / blur
 * - isOtherTyping: true while the other party (admin) is typing
 * The gateway delivers user pings to admins only, and admin pings to the owner only.
 */
export const useTypingIndicator = ({ kind, id, toUserID = '', toEmail = '' }) => {
  const backendUrl = import.meta.env.VITE_BACKEND_URL || '';
  const [isOtherTyping, setIsOtherTyping] = useState(false);
  const lastSentRef = useRef(0);
  const activeRef = useRef(false);
  const hideTimerRef = useRef(null);

  const send = useCallback(
    (typing) => {
      if (!kind || !id) return;
      apiFetch(`${backendUrl}/api/realtime/typing`, {
        method: 'POST',
        credentials: 'include',
        keepalive: !typing,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind, id, typing, toUserID, toEmail })
      }, { backendUrl, retryOnAuth: false }).catch(() => {});
    },
    [backendUrl, kind, id, toUserID, toEmail]
  );

  const notifyTyping = useCallback(() => {
    activeRef.current = true;
    const now = Date.now();
    if (now - lastSentRef.current < SEND_EVERY_MS) return;
    lastSentRef.current = now;
    send(true);
  }, [send]);

  const stopTyping = useCallback(() => {
    if (!activeRef.current) return;
    activeRef.current = false;
    lastSentRef.current = 0;
    send(false);
  }, [send]);

  useEffect(() => {
    setIsOtherTyping(false);
    const onTyping = (event) => {
      const d = event.detail || {};
      if (d.kind !== kind || String(d.id) !== String(id)) return;
      clearTimeout(hideTimerRef.current);
      if (d.typing) {
        setIsOtherTyping(true);
        hideTimerRef.current = setTimeout(() => setIsOtherTyping(false), SHOW_FOR_MS);
      } else {
        setIsOtherTyping(false);
      }
    };
    window.addEventListener('flipibook:typing', onTyping);
    return () => {
      window.removeEventListener('flipibook:typing', onTyping);
      clearTimeout(hideTimerRef.current);
    };
  }, [kind, id]);

  // Tell the other side we stopped when leaving the conversation
  useEffect(() => () => stopTyping(), [stopTyping]);

  return { isOtherTyping, notifyTyping, stopTyping, hideTyping: () => setIsOtherTyping(false) };
};

export default useTypingIndicator;
