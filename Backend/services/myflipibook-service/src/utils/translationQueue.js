const crypto = require('crypto');
const os = require('os');
const mongoose = require('mongoose');
const { getRedis, isAvailable: isRedisAvailable } = require('../../../../shared/redisClient');
const {
  translationGlobalSetKey,
  translationUserSetKey,
  translationJobKey
} = require('../../../../shared/redisKeys');
const {
  buildInputSignature,
  createOrGetIdempotentJob,
  claimNextRunnableJob,
  renewJobLease,
  saveCheckpointFenced,
  completeJobFenced,
  failJobFenced,
  cancelJob: cancelDurableJob,
  manualRetryJob
} = require('../../../../shared/utils/durableJobStore');
const metrics = require('../../../../shared/metrics');

const MAX_CONCURRENT_JOBS = Math.max(1, Number(process.env.MAX_CONCURRENT_TRANSLATION_JOBS) || 4);
const MAX_QUEUE_SIZE = Math.max(20, Number(process.env.MAX_TRANSLATION_QUEUE_SIZE) || 250);
const MAX_ACTIVE_JOBS_PER_USER = Math.max(1, Number(process.env.MAX_ACTIVE_JOBS_PER_USER) || 3);
const LEASE_TTL_MS = Math.max(60000, (Number(process.env.TRANSLATION_LEASE_SEC) || 600) * 1000);
const DURABLE_CLAIM_LEASE_MS = Math.max(60000, Number(process.env.TRANSLATION_CLAIM_LEASE_MS) || 120000);
const LEASE_RENEW_INTERVAL_MS = Math.max(15000, Math.floor(Math.min(LEASE_TTL_MS, DURABLE_CLAIM_LEASE_MS) / 4));
const SWEEP_INTERVAL_MS = Math.max(2000, Number(process.env.TRANSLATION_SWEEP_MS) || 5000);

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

const INSTANCE_ID = Math.random().toString(36).slice(2) + Date.now().toString(36);
const WORKER_ID = `${os.hostname()}:${process.pid}:${INSTANCE_ID}`;

const localQueue = [];
const localUserJobs = new Map();
const localGlobalJobs = new Map();
const inFlightPromises = new Set();

let collectionOverride = null;
let translationWorkerHandler = null;
let sweepTimer = null;
let isDraining = false;
let isSweeping = false;

const setCollectionOverride = (col) => {
  collectionOverride = col;
};

const getTranslationJobsCollection = () => {
  if (collectionOverride) return collectionOverride;
  if (mongoose.connection && mongoose.connection.readyState === 1 && mongoose.connection.db) {
    return mongoose.connection.db.collection('translationjobs');
  }
  return null;
};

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

async function renewTranslationLease(userKey, jobId, attemptVersion = null) {
  if (!jobId) return true;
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
  const col = getTranslationJobsCollection();
  if (col && attemptVersion) {
    return renewJobLease(col, {
      jobId: jId,
      workerId: WORKER_ID,
      attemptVersion,
      leaseMs: DURABLE_CLAIM_LEASE_MS
    });
  }
  return true;
}

async function cacheTranslationJob(job) {
  if (!job?.jobId) return;
  if (isRedisAvailable()) {
    try {
      await getRedis().set(translationJobKey(job.jobId), JSON.stringify(job), 'EX', 3600);
    } catch (_) {}
  }
}

async function createDurableTranslationJob({
  jobId,
  ownerId,
  operationId = null,
  inputSignature = null,
  jobFields = {}
}) {
  const col = getTranslationJobsCollection();
  const effectiveOpId = operationId || `trans:${jobId}`;
  const sig = inputSignature || buildInputSignature({
    ownerId: String(ownerId || ''),
    sourceVId: jobFields.sourceVId || '',
    tgt_lang: jobFields.tgt_lang || '',
    newBookName: jobFields.newBookName || ''
  });

  const result = await createOrGetIdempotentJob(col, {
    jobId: String(jobId),
    ownerId: String(ownerId || ''),
    operationId: effectiveOpId,
    inputSignature: sig,
    jobFields: {
      ...jobFields,
      status: 'queued',
      completedPages: jobFields.completedPages || {}
    },
    maxAttempts: 4
  });

  await cacheTranslationJob(result.job);
  if (!result.deduplicated) {
    setImmediate(() => {
      sweepAndClaimTranslationJobs().catch(() => {});
    });
  }
  return result;
}

async function getDurableTranslationJob(jobId) {
  if (!jobId) return null;
  const col = getTranslationJobsCollection();
  if (col) {
    try {
      const doc = await col.findOne({ jobId: String(jobId) });
      if (doc) {
        await cacheTranslationJob(doc);
        return doc;
      }
    } catch (_) {}
  }
  if (isRedisAvailable()) {
    try {
      const raw = await getRedis().get(translationJobKey(jobId));
      if (raw) return JSON.parse(raw);
    } catch (_) {}
  }
  return null;
}

async function checkpointTranslationJob(jobId, workerId, attemptVersion, setFields = {}, pageCheckpoint = null) {
  const col = getTranslationJobsCollection();
  const updated = await saveCheckpointFenced(col, {
    jobId,
    workerId: workerId || WORKER_ID,
    attemptVersion,
    setFields,
    pageCheckpoint,
    leaseMs: DURABLE_CLAIM_LEASE_MS
  });
  await cacheTranslationJob(updated);
  return updated;
}

async function completeTranslationJob(jobId, workerId, attemptVersion, setFields = {}) {
  const col = getTranslationJobsCollection();
  const completed = await completeJobFenced(col, {
    jobId,
    workerId: workerId || WORKER_ID,
    attemptVersion,
    setFields
  });
  await cacheTranslationJob(completed);
  return completed;
}

async function failTranslationJob(jobId, workerId, attemptVersion, errorMessage, retryable = true) {
  const col = getTranslationJobsCollection();
  const failed = await failJobFenced(col, {
    jobId,
    workerId: workerId || WORKER_ID,
    attemptVersion,
    errorMessage,
    retryable
  });
  if (failed) {
    await cacheTranslationJob(failed);
  }
  return failed;
}

async function cancelTranslationJob(jobId, ownerId = null) {
  const col = getTranslationJobsCollection();
  const cancelled = await cancelDurableJob(col, { jobId, ownerId });
  if (cancelled) {
    await cacheTranslationJob(cancelled);
    if (cancelled.userQuotaKey) {
      await releaseUserQuota(cancelled.userQuotaKey, jobId);
    }
  }
  return cancelled;
}

async function retryTranslationJob(jobId, ownerId = null) {
  const col = getTranslationJobsCollection();
  const retried = await manualRetryJob(col, { jobId, ownerId });
  if (retried) {
    await cacheTranslationJob(retried);
    setImmediate(() => {
      sweepAndClaimTranslationJobs().catch(() => {});
    });
  }
  return retried;
}

function runClaimedTranslationJob(claimedJob) {
  if (!translationWorkerHandler || !claimedJob) return null;

  const jobId = claimedJob.jobId;
  const userKey = claimedJob.userQuotaKey || claimedJob.ownerId || null;

  const p = (async () => {
    const slot = await acquireGlobalSlot(jobId);
    if (!slot.acquired) {
      // Release claim back to queued briefly without burning an attempt if global concurrency is saturated
      const col = getTranslationJobsCollection();
      if (col) {
        await col.updateOne(
          { jobId, workerId: claimedJob.workerId, attemptVersion: claimedJob.attemptVersion, status: 'in_progress' },
          {
            $set: {
              status: 'queued',
              workerId: null,
              leaseExpiresAt: null,
              nextRunAt: new Date(Date.now() + 1000)
            }
          }
        ).catch(() => {});
      }
      return;
    }

    const renewTimer = setInterval(() => {
      renewTranslationLease(userKey, jobId, claimedJob.attemptVersion).catch(() => {});
    }, LEASE_RENEW_INTERVAL_MS);
    if (renewTimer.unref) renewTimer.unref();

    try {
      await translationWorkerHandler(claimedJob, {
        workerId: claimedJob.workerId,
        attemptVersion: claimedJob.attemptVersion
      });
    } catch (err) {
      metrics.incCounter('translation_job_failures');
      console.error('[TranslationQueue] Worker error:', err);
    } finally {
      clearInterval(renewTimer);
      await releaseGlobalSlot(slot.viaRedis, jobId);
      if (userKey) {
        await releaseUserQuota(userKey, jobId).catch(() => {});
      }
      if (!isDraining) {
        setImmediate(() => {
          sweepAndClaimTranslationJobs().catch(() => {});
        });
      }
    }
  })();

  inFlightPromises.add(p);
  p.finally(() => inFlightPromises.delete(p));
  return p;
}

async function sweepAndClaimTranslationJobs() {
  if (isDraining || isSweeping || !translationWorkerHandler) return null;
  const col = getTranslationJobsCollection();
  if (!col) return null;

  isSweeping = true;
  try {
    cleanupExpiredLocalLeases(localGlobalJobs);
    if (inFlightPromises.size >= MAX_CONCURRENT_JOBS) return null;

    const claimed = await claimNextRunnableJob(col, {
      workerId: WORKER_ID,
      claimStatus: 'in_progress',
      activeStatuses: ['in_progress', 'processing'],
      leaseMs: DURABLE_CLAIM_LEASE_MS
    });
    if (!claimed) return null;

    await cacheTranslationJob(claimed);
    runClaimedTranslationJob(claimed);
    return claimed;
  } finally {
    isSweeping = false;
  }
}

function registerTranslationWorker(handlerFn) {
  translationWorkerHandler = handlerFn;
  if (!sweepTimer && !isDraining) {
    sweepTimer = setInterval(() => {
      sweepAndClaimTranslationJobs().catch((err) => {
        console.warn('[TranslationQueue] Recovery sweep warning:', err.message);
      });
    }, SWEEP_INTERVAL_MS);
    if (sweepTimer.unref) sweepTimer.unref();

    setImmediate(() => {
      sweepAndClaimTranslationJobs().catch(() => {});
    });
  }
}

let drainScheduled = false;
async function drainQueue() {
  if (drainScheduled) return;
  drainScheduled = true;
  try {
    metrics.setGauge('translation_queue_depth', localQueue.length);
    while (localQueue.length > 0 && !isDraining) {
      const item = localQueue[0];
      const slot = await acquireGlobalSlot(item.jobId);
      if (!slot.acquired) {
        setTimeout(() => drainQueue(), 500);
        break;
      }
      localQueue.shift();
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
  return localQueue.length < MAX_QUEUE_SIZE && inFlightPromises.size < MAX_QUEUE_SIZE;
}

function shouldStartQueued() {
  cleanupExpiredLocalLeases(localGlobalJobs);
  return localQueue.length > 0 || inFlightPromises.size >= MAX_CONCURRENT_JOBS || localGlobalJobs.size >= MAX_CONCURRENT_JOBS;
}

function enqueueTranslationJob(taskFn, { jobId = crypto.randomUUID(), userKey = null } = {}) {
  localQueue.push({ taskFn, jobId: String(jobId), userKey });
  metrics.setGauge('translation_queue_depth', localQueue.length);
  drainQueue();
}

async function waitForTranslationDrain(timeoutMs = 10000) {
  isDraining = true;
  if (sweepTimer) {
    clearInterval(sweepTimer);
    sweepTimer = null;
  }
  if (inFlightPromises.size === 0) return;
  await Promise.race([
    Promise.allSettled(Array.from(inFlightPromises)),
    new Promise((resolve) => setTimeout(resolve, timeoutMs))
  ]);
}

module.exports = {
  WORKER_ID,
  MAX_CONCURRENT_JOBS,
  MAX_QUEUE_SIZE,
  MAX_ACTIVE_JOBS_PER_USER,
  LEASE_TTL_MS,
  DURABLE_CLAIM_LEASE_MS,
  ACQUIRE_LEASE_LUA,
  RENEW_LEASE_LUA,
  setCollectionOverride,
  createDurableTranslationJob,
  getDurableTranslationJob,
  checkpointTranslationJob,
  completeTranslationJob,
  failTranslationJob,
  cancelTranslationJob,
  retryTranslationJob,
  sweepAndClaimTranslationJobs,
  registerTranslationWorker,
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
