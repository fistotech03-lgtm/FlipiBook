/**
 * One live connection per browser. The tab that holds the lock opens the stream and passes every
 * message to the other tabs; when that tab closes, the browser gives the lock to the next one.
 */
const STREAM_URL = '/api/realtime/events?app=admin';
const MAX_RETRY_MS = 30000;
const OFFLINE_POLL_MS = 60000;

const listeners = new Set();
let isLeader = false;

/** Messages: { resource: 'resync' } after every (re)connect, plus the staff signals of the gateway. */
export const subscribeAdminLive = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** Ask the screens of this tab to load the current data again. */
export const requestAdminLiveSync = () => emit({ resource: 'resync' });

export const isAdminLiveLeader = () => isLeader;

const emit = (message) => {
  listeners.forEach((listener) => {
    try {
      listener(message);
    } catch (err) {
      console.warn('[AdminLive] listener failed:', err);
    }
  });
};

export const startAdminLive = (userKey) => {
  const locks = typeof navigator !== 'undefined' ? navigator.locks : null;
  const canShare = Boolean(locks) && typeof BroadcastChannel !== 'undefined';
  const name = `flipibook-admin-live:${userKey}`;
  const channel = canShare ? new BroadcastChannel(name) : null;
  const abort = new AbortController();
  let stopped = false;
  let source = null;
  let retries = 0;
  let retryTimer = null;
  let releaseLock = null;

  const publish = (message) => {
    emit(message);
    channel?.postMessage(message);
  };

  const connect = () => {
    if (stopped) return;
    source = new EventSource(STREAM_URL, { withCredentials: true });
    source.onmessage = (event) => {
      let data = null;
      try {
        data = JSON.parse(event.data || '{}');
      } catch {
        return;
      }
      if (data?.resource === 'connected') {
        retries = 0;
        publish({ resource: 'resync' }); // fetch what was missed while there was no connection
      } else if (
        data?.resource === 'session_revoked' ||
        data?.resource === 'admin_access' ||
        data?.resource === 'designer_template' ||
        data?.resource === 'admin_notifications' ||
        data?.resource === 'custom_plan_request'
      ) {
        publish(data);
      }
    };
    source.onerror = () => {
      // The browser reconnects on its own unless the server answered with an error
      if (stopped || source.readyState !== EventSource.CLOSED) return;
      const delay = Math.min(MAX_RETRY_MS, 1000 * 2 ** retries) * (0.75 + Math.random() * 0.5);
      retries += 1;
      clearTimeout(retryTimer);
      retryTimer = setTimeout(connect, delay);
    };
  };

  const lead = () => {
    isLeader = true;
    connect();
  };

  if (canShare) {
    channel.onmessage = (event) => emit(event.data);
    locks
      .request(name, { signal: abort.signal }, () => {
        if (stopped) return undefined;
        lead();
        return new Promise((resolve) => {
          releaseLock = resolve;
        });
      })
      .catch(() => {}); // aborted by stop()
  } else {
    lead();
  }

  // While the stream is down, screens still catch up once a minute
  const pollTimer = setInterval(() => {
    if (isLeader && source?.readyState !== EventSource.OPEN) publish({ resource: 'resync' });
  }, OFFLINE_POLL_MS);

  return () => {
    stopped = true;
    if (source) {
      source.close();
      isLeader = false;
    }
    clearTimeout(retryTimer);
    clearInterval(pollTimer);
    abort.abort();
    releaseLock?.();
    channel?.close();
  };
};
