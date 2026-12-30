const { getRedis, isAvailable } = require('../redisClient');
const { rateLimitKey } = require('../redisKeys');

// Atomic increment + initial EXPIRE + self-healing TTL repair when ttl == -1
const ATOMIC_FIXED_WINDOW_LUA = `
local current = redis.call('INCR', KEYS[1])
local ttl = redis.call('TTL', KEYS[1])
if current == 1 or ttl < 0 then
  redis.call('EXPIRE', KEYS[1], tonumber(ARGV[1]))
  ttl = tonumber(ARGV[1])
end
return { current, ttl }
`;

// Undo one attempt, without creating a counter that never expires
const REFUND_LUA = `
if tonumber(redis.call('GET', KEYS[1]) or '0') > 0 then
  return redis.call('DECR', KEYS[1])
end
return 0
`;

const MAX_MEMORY_ENTRIES = 5000;

const resolveClientIp = (req) => {
  const cfIp = req.headers?.['cf-connecting-ip'];
  if (cfIp) return String(cfIp).trim();
  const realIp = req.headers?.['x-real-ip'];
  if (realIp) return String(realIp).trim();
  const xff = req.headers?.['x-forwarded-for'];
  if (xff) {
    const first = String(xff).split(',')[0].trim();
    if (first) return first;
  }
  return req.ip || req.socket?.remoteAddress || '127.0.0.1';
};

/**
 * Limits failed attempts. Every attempt is counted before it is checked, so parallel guesses
 * cannot slip through, and the caller gives it back with refund() or reset() on success.
 * Uses Redis, or this process's memory while Redis is unavailable.
 */
const createAttemptLimiter = ({ scope, max, windowMs }) => {
  const windowSeconds = Math.ceil(windowMs / 1000);
  const memory = new Map();
  const onRedis = async (run) => {
    const redis = getRedis();
    if (!redis || !isAvailable()) return null;
    return run(redis).catch(() => null);
  };

  const countInMemory = (key) => {
    const now = Date.now();
    let record = memory.get(key);
    if (!record || now >= record.expiresAt) {
      memory.delete(key);
      if (memory.size >= MAX_MEMORY_ENTRIES) memory.delete(memory.keys().next().value);
      record = { count: 0, expiresAt: now + windowMs };
      memory.set(key, record);
    }
    record.count += 1;
    return [record.count, Math.ceil((record.expiresAt - now) / 1000)];
  };

  return {
    async consume(identifier) {
      const key = rateLimitKey(scope, identifier);
      const [count, ttl] =
        (await onRedis((redis) => redis.eval(ATOMIC_FIXED_WINDOW_LUA, 1, key, String(windowSeconds)))) ||
        countInMemory(key);
      return { allowed: Number(count) <= max, retryAfterSeconds: Math.max(1, Number(ttl)) };
    },
    async refund(identifier) {
      const key = rateLimitKey(scope, identifier);
      const record = memory.get(key);
      if (record?.count > 0) record.count -= 1;
      await onRedis((redis) => redis.eval(REFUND_LUA, 1, key));
    },
    async reset(identifier) {
      const key = rateLimitKey(scope, identifier);
      memory.delete(key);
      await onRedis((redis) => redis.del(key));
    }
  };
};

module.exports = { ATOMIC_FIXED_WINDOW_LUA, resolveClientIp, createAttemptLimiter };
