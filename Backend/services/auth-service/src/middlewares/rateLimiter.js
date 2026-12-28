/**
 * rateLimiter.js
 * Atomic distributed Redis fixed-window rate limiter using a tested Lua script
 * that repairs missing TTLs (-1) and avoids INCR/EXPIRE split-brain races.
 */

const { getRedis, isAvailable } = require('../../../../shared/redisClient');
const { rateLimitKey } = require('../../../../shared/redisKeys');
const metrics = require('../../../../shared/metrics');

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

const buildIdentifier = (req, scopeAccount = false) => {
  const ip = resolveClientIp(req);
  if (!scopeAccount) return ip;
  const acct = String(req.body?.emailId || req.body?.email || '').trim().toLowerCase();
  return acct ? `${ip}:${acct}` : ip;
};

const createRateLimiter = ({
  windowMs = 15 * 60 * 1000,
  max = 10,
  message = 'Too many requests. Please try again later.',
  scopeAccount = false,
  identify = null,
  failClosedWhenRedisDown = String(process.env.RATE_LIMIT_FAIL_CLOSED || 'false').toLowerCase() === 'true',
  redisOverride = null
} = {}) => {
  const inMemoryHits = new Map();
  const windowSeconds = Math.max(1, Math.ceil(windowMs / 1000));

  const interval = setInterval(() => {
    const now = Date.now();
    for (const [key, record] of inMemoryHits.entries()) {
      if (now - record.startTime > windowMs) {
        inMemoryHits.delete(key);
      }
    }
  }, 5 * 60 * 1000);
  if (interval.unref) interval.unref();

  return async (req, res, next) => {
    const scope = `${req.baseUrl || ''}${req.path || ''}` || 'auth';
    const identifier = identify ? identify(req) : buildIdentifier(req, scopeAccount);
    const key = rateLimitKey(scope, identifier);
    const redis = redisOverride || getRedis();
    const canUseRedis = Boolean(redisOverride || (isAvailable() && redis));

    // 1. Primary: Atomic Redis Lua fixed-window counter
    if (canUseRedis && redis) {
      try {
        const result = await redis.eval(ATOMIC_FIXED_WINDOW_LUA, 1, key, String(windowSeconds));
        const current = Number(Array.isArray(result) ? result[0] : result);
        const ttl = Number(Array.isArray(result) ? result[1] : windowSeconds);

        if (current > max) {
          metrics.incCounter('rate_limit_blocked');
          const retryAfterSeconds = ttl > 0 ? ttl : windowSeconds;
          res.setHeader('Retry-After', String(retryAfterSeconds));
          return res.status(429).json({
            success: false,
            code: 'RATE_LIMIT_EXCEEDED',
            message,
            retryAfterSeconds
          });
        }
        return next();
      } catch (redisErr) {
        metrics.incCounter('rate_limit_redis_errors');
      }
    }

    // 2. Strict fail-closed mode when Redis enforcement is mandatory and offline
    if (failClosedWhenRedisDown && String(process.env.NODE_ENV || '').toLowerCase() === 'production') {
      metrics.incCounter('rate_limit_unavailable_503');
      res.setHeader('Retry-After', '15');
      return res.status(503).json({
        success: false,
        code: 'RATE_LIMIT_UNAVAILABLE',
        message: 'Security rate-limit store temporarily unavailable. Please retry shortly.'
      });
    }

    // 3. Bounded per-process degraded fallback (counts fallback usage explicitly)
    metrics.incCounter('rate_limit_memory_fallback');
    const now = Date.now();
    let record = inMemoryHits.get(key);

    if (!record || now - record.startTime > windowMs) {
      if (!record && inMemoryHits.size >= MAX_MEMORY_ENTRIES) {
        const oldestKey = inMemoryHits.keys().next().value;
        if (oldestKey) inMemoryHits.delete(oldestKey);
      }
      record = { count: 1, startTime: now };
      inMemoryHits.set(key, record);
      return next();
    }

    record.count += 1;
    if (record.count > max) {
      metrics.incCounter('rate_limit_blocked');
      const retryAfterSeconds = Math.max(1, Math.ceil((record.startTime + windowMs - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSeconds));
      return res.status(429).json({
        success: false,
        code: 'RATE_LIMIT_EXCEEDED',
        message,
        retryAfterSeconds
      });
    }

    return next();
  };
};

module.exports = {
  ATOMIC_FIXED_WINDOW_LUA,
  createRateLimiter,
  // A shared office IP may have many editors open. Each verified session gets
  // its own refresh budget. Missing/invalid cookies still share an IP limit.
  refreshLimiter: createRateLimiter({
    windowMs: 15 * 60 * 1000,
    max: 15,
    identify(req) {
      const token = req.cookies?.refreshToken;
      const claims = token && require('../utils/jwtHelper').verifyRefreshToken(token);
      return claims?.sessionId ? 'session:' + claims.sessionId : 'ip:' + resolveClientIp(req);
    }
  }),
  authLimiter: createRateLimiter({
    windowMs: 15 * 60 * 1000,
    max: 15,
    scopeAccount: true,
    message: 'Too many login or refresh attempts. Please try again after 15 minutes.'
  }),
  otpLimiter: createRateLimiter({
    windowMs: 10 * 60 * 1000,
    max: 5,
    scopeAccount: true,
    message: 'Too many OTP requests. Please wait 10 minutes before requesting another code.'
  }),
  otpVerifyLimiter: createRateLimiter({
    windowMs: 15 * 60 * 1000,
    max: 10,
    scopeAccount: true,
    message: 'Too many failed verification attempts. Please try again later.'
  })
};
