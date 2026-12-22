import { useCallback, useEffect, useRef, useState } from 'react';
import { adminFetch } from '../services/apiClient';

const SEND_EVERY_MS = 2500; // throttle "typing" pings
const SHOW_FOR_MS = 5000; // hide the bubble if no ping arrives

/**
 * Typing indicator for a ticket / forum conversation (admin side).
 * Pings go to the conversation owner only (toUserID, or toEmail for legacy records);
 * isOtherTyping is true while that user is typing.
 */
export const useTypingIndicator = ({ kind, id, toUserID = '', toEmail = '' }) => {
  const [isOtherTyping, setIsOtherTyping] = useState(false);
  const lastSentRef = useRef(0);
  const activeRef = useRef(false);
  const hideTimerRef = useRef(null);

  const send = useCallback(
    (typing) => {
      if (!kind || !id) return;
      adminFetch('/api/realtime/typing?app=admin', {
        method: 'POST',
        credentials: 'include',
        keepalive: !typing,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind, id, typing, toUserID, toEmail })
      }).catch(() => {});
    },
    [kind, id, toUserID, toEmail]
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
    if (!kind || !id) return undefined;
    let es = null;
    try {
      es = new EventSource('/api/realtime/events?app=admin', { withCredentials: true });
      es.onmessage = (event) => {
        try {
          const d = JSON.parse(event.data || '{}');
          if (d.resource !== 'typing' || d.kind !== kind || String(d.id) !== String(id)) return;
          clearTimeout(hideTimerRef.current);
          if (d.typing) {
            setIsOtherTyping(true);
            hideTimerRef.current = setTimeout(() => setIsOtherTyping(false), SHOW_FOR_MS);
          } else {
            setIsOtherTyping(false);
          }
        } catch (_) {}
      };
    } catch (_) {}
    return () => {
      if (es) es.close();
      clearTimeout(hideTimerRef.current);
    };
  }, [kind, id]);

  useEffect(() => () => stopTyping(), [stopTyping]);

  return { isOtherTyping, notifyTyping, stopTyping, hideTyping: () => setIsOtherTyping(false) };
};

export default useTypingIndicator;
