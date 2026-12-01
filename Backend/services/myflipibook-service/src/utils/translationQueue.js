const { getRedis, isAvailable: isRedisAvailable } = require('../../../../shared/redisClient');

const MAX_CONCURRENT_JOBS = Math.max(1, Number(process.env.MAX_CONCURRENT_TRANSLATION_JOBS) || 4);
const MAX_QUEUE_SIZE = Math.max(20, Number(process.env.MAX_TRANSLATION_QUEUE_SIZE) || 250);
const MAX_ACTIVE_JOBS_PER_USER = Math.max(1, Number(process.env.MAX_ACTIVE_JOBS_PER_USER) || 3);
const SLOT_KEY = 'flipibook:trans:active_slots';
const USER_QUOTA_PREFIX = 'flipibook:trans:user:';
const SLOT_TTL_SEC = 600; // Safety lease so crashed replicas never leak slots

const localQueue = [];
const localUserCounts = new Map();
let localActiveCount = 0;

async function acquireUserQuota(userKey) {
  if (!userKey) return true;
  const k = String(userKey);
  if (isRedisAvailable()) {
    try {
      const redis = getRedis();
      const rk = `${USER_QUOTA_PREFIX}${k}`;
      const cnt = await redis.incr(rk);
      if (cnt === 1) await redis.expire(rk, SLOT_TTL_SEC);
      if (cnt <= MAX_ACTIVE_JOBS_PER_USER) return true;
      await redis.decr(rk);
      return false;
    } catch (_) {}
  }
  const cur = localUserCounts.get(k) || 0;
  if (cur >= MAX_ACTIVE_JOBS_PER_USER) return false;
  localUserCounts.set(k, cur + 1);
  return true;
}

async function releaseUserQuota(userKey) {
  if (!userKey) return;
  const k = String(userKey);
  if (isRedisAvailable()) {
    try {
      const redis = getRedis();
      const rk = `${USER_QUOTA_PREFIX}${k}`;
      const val = await redis.decr(rk);
      if (val <= 0) await redis.del(rk);
      return;
    } catch (_) {}
  }
  const cur = localUserCounts.get(k) || 0;
  if (cur <= 1) localUserCounts.delete(k);
  else localUserCounts.set(k, cur - 1);
}

/**
 * Try to acquire a global concurrency slot in Redis (shared across all Node replicas).
 * Falls back to local process counting if Redis is unavailable.
 */
async function acquireGlobalSlot() {
  if (!isRedisAvailable()) {
    if (localActiveCount < MAX_CONCURRENT_JOBS) {
      localActiveCount++;
      return { acquired: true, viaRedis: false };
    }
    return { acquired: false, viaRedis: false };
  }

  try {
    const redis = getRedis();
    const count = await redis.incr(SLOT_KEY);
    if (count === 1) {
      await redis.expire(SLOT_KEY, SLOT_TTL_SEC);
    }
    if (count <= MAX_CONCURRENT_JOBS) {
      return { acquired: true, viaRedis: true };
    }
    await redis.decr(SLOT_KEY);
    return { acquired: false, viaRedis: true };
  } catch (_) {
    if (localActiveCount < MAX_CONCURRENT_JOBS) {
      localActiveCount++;
      return { acquired: true, viaRedis: false };
    }
    return { acquired: false, viaRedis: false };
  }
}

async function releaseGlobalSlot(viaRedis) {
  if (viaRedis && isRedisAvailable()) {
    try {
      const redis = getRedis();
      const val = await redis.decr(SLOT_KEY);
      if (val < 0) await redis.set(SLOT_KEY, '0', 'EX', SLOT_TTL_SEC);
      return;
    } catch (_) {
      // Fallback below
    }
  }
  localActiveCount = Math.max(0, localActiveCount - 1);
}

let drainScheduled = false;

async function drainQueue() {
  if (drainScheduled) return;
  drainScheduled = true;
  try {
    while (localQueue.length > 0) {
      const slot = await acquireGlobalSlot();
      if (!slot.acquired) {
        // Retry shortly when another replica or local worker frees a global slot
        setTimeout(() => {
          drainQueue();
        }, 500);
        break;
      }

      const nextTask = localQueue.shift();
      Promise.resolve()
        .then(() => nextTask())
        .catch((err) => console.error('[TranslationQueue] Worker error:', err))
        .finally(async () => {
          await releaseGlobalSlot(slot.viaRedis);
          drainQueue();
        });
    }
  } finally {
    drainScheduled = false;
  }
}

function canAcceptTranslationJob() {
  return localQueue.length < MAX_QUEUE_SIZE;
}

function shouldStartQueued() {
  return localQueue.length > 0 || localActiveCount >= MAX_CONCURRENT_JOBS;
}

function enqueueTranslationJob(taskFn) {
  localQueue.push(taskFn);
  drainQueue();
}

module.exports = {
  MAX_CONCURRENT_JOBS,
  MAX_QUEUE_SIZE,
  MAX_ACTIVE_JOBS_PER_USER,
  canAcceptTranslationJob,
  shouldStartQueued,
  enqueueTranslationJob,
  acquireUserQuota,
  releaseUserQuota,
};
