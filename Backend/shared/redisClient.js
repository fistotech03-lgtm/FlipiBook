const Redis = require('ioredis');
const { getRedisUrl, getRedisTlsOptions } = require('./utils/securityConfig');
const metrics = require('./metrics');

let redisClient = null;
let isConnected = false;
let hasLoggedFailure = false;
const activeSubscribers = new Set();

/**
 * Initialize resilient Redis command client per process with bounded command timeout and jittered backoff.
 */
const initRedis = () => {
  if (redisClient) return redisClient;

  const redisUrl = getRedisUrl();
  if (!redisUrl) {
    if (!hasLoggedFailure) {
      console.log('[Redis] No REDIS_URL configured. Operating in degraded/local fallback mode.');
      hasLoggedFailure = true;
    }
    return null;
  }

  try {
    const tls = getRedisTlsOptions(redisUrl);
    const commandTimeout = Math.max(500, Number(process.env.REDIS_COMMAND_TIMEOUT_MS) || 2000);

    redisClient = new Redis(redisUrl, {
      ...(tls ? { tls } : {}),
      maxRetriesPerRequest: 1,
      connectTimeout: 3000,
      commandTimeout,
      enableOfflineQueue: false,
      retryStrategy(times) {
        const base = Math.min(10000, 250 * Math.pow(1.6, times));
        const jitter = 0.8 + Math.random() * 0.4;
        return Math.min(Math.round(base * jitter), 10000);
      }
    });

    redisClient.on('connect', () => {
      hasLoggedFailure = false;
    });

    redisClient.on('ready', () => {
      isConnected = true;
      hasLoggedFailure = false;
      metrics.setGauge('redis_connected', 1);
      console.log('[Redis] Connected and ready.');
    });

    redisClient.on('error', (err) => {
      isConnected = false;
      metrics.setGauge('redis_connected', 0);
      metrics.incCounter('redis_errors');
      if (!hasLoggedFailure) {
        console.warn('[Redis] Connection warning:', err.message);
        hasLoggedFailure = true;
      }
    });

    redisClient.on('close', () => {
      isConnected = false;
      metrics.setGauge('redis_connected', 0);
    });

    redisClient.on('end', () => {
      isConnected = false;
      metrics.setGauge('redis_connected', 0);
    });
  } catch (err) {
    console.warn('[Redis] Initialization error:', err.message);
    redisClient = null;
    isConnected = false;
  }

  return redisClient;
};

/**
 * Get the shared command client instance (initialize lazily on first call).
 */
const getRedis = () => {
  if (!redisClient) return initRedis();
  return redisClient;
};

/**
 * Returns true only when Redis command client is connected and status === 'ready'.
 */
const isAvailable = () => Boolean(redisClient && isConnected && redisClient.status === 'ready');

/**
 * Verify Redis responsiveness with a bounded PING for readiness checks.
 */
const isReady = async (timeoutMs = 1000) => {
  const client = getRedis();
  if (!client || client.status !== 'ready') return false;
  try {
    const res = await Promise.race([
      client.ping(),
      new Promise((_, reject) => setTimeout(() => reject(new Error('PING timeout')), timeoutMs))
    ]);
    return res === 'PONG';
  } catch (_) {
    return false;
  }
};

/**
 * Create a dedicated Pub/Sub subscriber client and track it for graceful shutdown.
 */
const createSubscriber = () => {
  const base = getRedis();
  if (!base || typeof base.duplicate !== 'function') return null;
  const sub = base.duplicate({
    maxRetriesPerRequest: null,
    enableOfflineQueue: true
  });
  activeSubscribers.add(sub);
  sub.on('end', () => activeSubscribers.delete(sub));
  return sub;
};

/**
 * Cleanly drain and close subscribers and primary Redis connection on SIGTERM/SIGINT.
 */
const quitGracefully = async (timeoutMs = 2000) => {
  const closeOne = async (client) => {
    if (!client) return;
    try {
      await Promise.race([
        client.quit(),
        new Promise((resolve) => setTimeout(resolve, timeoutMs))
      ]);
    } catch (_) {
      try {
        client.disconnect();
      } catch (_) {}
    }
  };

  const subs = Array.from(activeSubscribers);
  activeSubscribers.clear();
  await Promise.all(subs.map(closeOne));

  if (redisClient) {
    const current = redisClient;
    redisClient = null;
    isConnected = false;
    await closeOne(current);
  }
};

module.exports = {
  initRedis,
  getRedis,
  isAvailable,
  isReady,
  createSubscriber,
  quitGracefully
};
