const crypto = require('crypto');
const { getRedis, isAvailable: isRedisAvailable } = require('../../../../shared/redisClient');
const {
  translationGlobalSetKey,
  translationUserSetKey
} = require('../../../../shared/redisKeys');
const metrics = require('../../../../shared/metrics');

const MAX_CONCURRENT_JOBS = Math.max(1, Number(process.env.MAX_CONCURRENT_TRANSLATION_JOBS) || 4);
const MAX_QUEUE_SIZE = Math.max(20, Number(process.env.MAX_TRANSLATION_QUEUE_SIZE) || 250);
const MAX_ACTIVE_JOBS_PER_USER = Math.max(1, Number(process.env.MAX_ACTIVE_JOBS_PER_USER) || 3);
const LEASE_TTL_MS = Math.max(60000, (Number(process.env.TRANSLATION_LEASE_SEC) || 600) * 1000);
const LEASE_RENEW_INTERVAL_MS = Math.max(15000, Math.floor(LEASE_TTL_MS / 5));

// Atomic ZSET lease acquisition Lua script:
// Reclaims expired leases first, then checks active cardinality < limit before adding member=jobId.
const ACQUIRE_LEASE_LUA = `
local key = KEYS[1]
local now = tonumber(ARGV[1])
local expiresAt = tonumber(ARGV[2])
local maxLimit = tonumber(ARGV[3])
local member = ARGV[4]
local keyTtlSec = tonumber(ARGV[5])

redis.call('ZREMRANGEBYSCORE', key, '-inf', now)
local existingScore = redis.call('ZSCORE', key, member)
if existingScore then
  redis.call('ZADD', key, expiresAt, member)
  redis.call('EXPIRE', key, keyTtlSec)
  return 1
end

local count = redis.call('ZCARD', key)
if count >= maxLimit then
  return 0
end

redis.call('ZADD', key, expiresAt, member)
redis.call('EXPIRE', key, keyTtlSec)
return 1
`;

// Atomic lease renewal (only extends if member is still held)
const RENEW_LEASE_LUA = `
local key = KEYS[1]
local expiresAt = tonumber(ARGV[1])
local member = ARGV[2]
local keyTtlSec = tonumber(ARGV[3])
local score = redis.call('ZSCORE', key, member)
if score then
  redis.call('ZADD', key, expiresAt, member)
  redis.call('EXPIRE', key, keyTtlSec)
  return 1
end
return 0
`;

const localQueue = [];
const localUserJobs = new Map(); // userKey -> Map<jobId, expiresAtMs>
const localGlobalJobs = new Map(); // jobId -> expiresAtMs
const inFlightPromises = new Set();

const cleanupExpiredLocalLeases = (map, now = Date.now()) => {
  for (const [k, exp] of map.entries()) {
    if (exp <= now) map.delete(k);
  }
};

async function acquireZsetLease(key, jobId, maxLimit) {
  const redis = getRedis();
  if (!isRedisAvailable() || !redis) return null;
  try {
    const now = Date.now();
    const expiresAt = now + LEASE_TTL_MS;
    const keyTtlSec = Math.ceil((LEASE_TTL_MS * 2) / 1000);
    const res = await redis.eval(
      ACQUIRE_LEASE_LUA,
      1,
      key,
      String(now),
      String(expiresAt),
      String(maxLimit),
      String(jobId),
      String(keyTtlSec)
    );
    return Number(res) === 1;
  } catch (_) {
    return null;
  }
}

async function renewZsetLease(key, jobId) {
  const redis = getRedis();
  if (!isRedisAvailable() || !redis) return false;
  try {
    const expiresAt = Date.now() + LEASE_TTL_MS;
    const keyTtlSec = Math.ceil((LEASE_TTL_MS * 2) / 1000);
    const res = await redis.eval(
      RENEW_LEASE_LUA,
      1,
      key,
      String(expiresAt),
      String(jobId),
      String(keyTtlSec)
    );
    return Number(res) === 1;
  } catch (_) {
    return false;
  }
}

async function releaseZsetLease(key, jobId) {
  const redis = getRedis();
  if (!isRedisAvailable() || !redis) return false;
  try {
    await redis.zrem(key, String(jobId));
    return true;
  } catch (_) {
    return false;
  }
}

async function acquireUserQuota(userKey, jobId = crypto.randomUUID()) {
  if (!userKey) return true;
  const uKey = String(userKey);
  const jId = String(jobId);

  const redisResult = await acquireZsetLease(
    translationUserSetKey(uKey),
    jId,
    MAX_ACTIVE_JOBS_PER_USER
  );
  if (redisResult !== null) {
    return redisResult;
  }

  let userSet = localUserJobs.get(uKey);
  if (!userSet) {
    userSet = new Map();
    localUserJobs.set(uKey, userSet);
  }
  cleanupExpiredLocalLeases(userSet);
  if (userSet.has(jId)) {
    userSet.set(jId, Date.now() + LEASE_TTL_MS);
    return true;
  }
  if (userSet.size >= MAX_ACTIVE_JOBS_PER_USER) {
    return false;
  }
  userSet.set(jId, Date.now() + LEASE_TTL_MS);
  return true;
}

async function releaseUserQuota(userKey, jobId = null) {
  if (!userKey) return;
  const uKey = String(userKey);
  const jId = jobId ? String(jobId) : null;

  if (jId) {
    await releaseZsetLease(translationUserSetKey(uKey), jId);
    const userSet = localUserJobs.get(uKey);
    if (userSet) {
      userSet.delete(jId);
      if (userSet.size === 0) localUserJobs.delete(uKey);
    }
    return;
  }

  // Legacy fallback if caller didn't pass jobId
  const userSet = localUserJobs.get(uKey);
  if (userSet) {
    const first = userSet.keys().next().value;
    if (first) userSet.delete(first);
    if (userSet.size === 0) localUserJobs.delete(uKey);
  }
}

async function acquireGlobalSlot(jobId = crypto.randomUUID()) {
  const jId = String(jobId);
  const redisResult = await acquireZsetLease(
    translationGlobalSetKey(),
    jId,
    MAX_CONCURRENT_JOBS
  );
  if (redisResult !== null) {
    return { acquired: redisResult, viaRedis: true, jobId: jId };
  }

  cleanupExpiredLocalLeases(localGlobalJobs);
  if (localGlobalJobs.has(jId) || localGlobalJobs.size < MAX_CONCURRENT_JOBS) {
    localGlobalJobs.set(jId, Date.now() + LEASE_TTL_MS);
    return { acquired: true, viaRedis: false, jobId: jId };
  }
  return { acquired: false, viaRedis: false, jobId: jId };
}

async function releaseGlobalSlot(viaRedis, jobId) {
  const jId = String(jobId || '');
  if (!jId) return;
  if (viaRedis) {
    await releaseZsetLease(translationGlobalSetKey(), jId);
  }
  localGlobalJobs.delete(jId);
}

async function renewTranslationLease(userKey, jobId) {
  if (!jobId) return;
  const jId = String(jobId);
  const renewedGlobal = await renewZsetLease(translationGlobalSetKey(), jId);
  if (!renewedGlobal && localGlobalJobs.has(jId)) {
    localGlobalJobs.set(jId, Date.now() + LEASE_TTL_MS);
  }
  if (userKey) {
    const uKey = String(userKey);
    const renewedUser = await renewZsetLease(translationUserSetKey(uKey), jId);
    if (!renewedUser) {
      const userSet = localUserJobs.get(uKey);
      if (userSet?.has(jId)) userSet.set(jId, Date.now() + LEASE_TTL_MS);
    }
  }
}

let drainScheduled = false;

async function drainQueue() {
  if (drainScheduled) return;
  drainScheduled = true;
  try {
    metrics.setGauge('translation_queue_depth', localQueue.length);
    while (localQueue.length > 0) {
      const item = localQueue[0];
      const slot = await acquireGlobalSlot(item.jobId);
      if (!slot.acquired) {
        setTimeout(() => {
          drainQueue();
        }, 500);
        break;
      }

      localQueue.shift();
      metrics.setGauge('translation_queue_depth', localQueue.length);

      // Renew per-job leases periodically so long jobs (> 600s) are never reclaimed prematurely
      const renewTimer = setInterval(() => {
        renewTranslationLease(item.userKey, item.jobId).catch(() => {});
      }, LEASE_RENEW_INTERVAL_MS);
      if (renewTimer.unref) renewTimer.unref();

      const execPromise = Promise.resolve()
        .then(() => item.taskFn())
        .catch((err) => {
          metrics.incCounter('translation_job_failures');
          console.error('[TranslationQueue] Worker error:', err);
        })
        .finally(async () => {
          clearInterval(renewTimer);
          await releaseGlobalSlot(slot.viaRedis, item.jobId);
          drainQueue();
        });

      inFlightPromises.add(execPromise);
      execPromise.finally(() => inFlightPromises.delete(execPromise));
    }
  } finally {
    drainScheduled = false;
  }
}

function canAcceptTranslationJob() {
  return localQueue.length < MAX_QUEUE_SIZE;
}

function shouldStartQueued() {
  cleanupExpiredLocalLeases(localGlobalJobs);
  return localQueue.length > 0 || localGlobalJobs.size >= MAX_CONCURRENT_JOBS;
}

function enqueueTranslationJob(taskFn, { jobId = crypto.randomUUID(), userKey = null } = {}) {
  localQueue.push({ taskFn, jobId: String(jobId), userKey });
  metrics.setGauge('translation_queue_depth', localQueue.length);
  drainQueue();
}

async function waitForTranslationDrain(timeoutMs = 10000) {
  if (inFlightPromises.size === 0) return;
  await Promise.race([
    Promise.allSettled(Array.from(inFlightPromises)),
    new Promise((resolve) => setTimeout(resolve, timeoutMs))
  ]);
}

module.exports = {
  MAX_CONCURRENT_JOBS,
  MAX_QUEUE_SIZE,
  MAX_ACTIVE_JOBS_PER_USER,
  LEASE_TTL_MS,
  ACQUIRE_LEASE_LUA,
  RENEW_LEASE_LUA,
  canAcceptTranslationJob,
  shouldStartQueued,
  enqueueTranslationJob,
  acquireUserQuota,
  releaseUserQuota,
  acquireGlobalSlot,
  releaseGlobalSlot,
  renewTranslationLease,
  waitForTranslationDrain
};
