const crypto = require('crypto');

const TERMINAL_STATUSES = new Set(['completed', 'cancelled', 'failed']);

/**
 * Shared MongoDB-authoritative durable job store with:
 * - Fail-fast write confirmation (never masks DB unavailability)
 * - Owner-scoped idempotent operationId deduplication
 * - Atomic cross-replica lease claims with workerId + attemptVersion fencing
 * - Per-page checkpoint persistence and TTL protection for active jobs
 */

const createStoreError = (message, statusCode = 503, code = 'JOB_STORE_UNAVAILABLE') => {
  const err = new Error(message);
  err.statusCode = statusCode;
  err.code = code;
  return err;
};

const assertCollection = (collection) => {
  if (!collection || typeof collection.findOne !== 'function' || typeof collection.updateOne !== 'function') {
    throw createStoreError('Durable job database is not connected.', 503, 'JOB_STORE_UNAVAILABLE');
  }
};

/**
 * Persist a brand-new job durably or return an existing idempotent match for the same owner & input.
 * Rejects mismatched owner or incompatible input parameters for the same operationId.
 */
async function createOrGetIdempotentJob(collection, {
  jobId,
  ownerId,
  operationId = null,
  inputSignature = null,
  jobFields = {},
  maxAttempts = 5
}) {
  assertCollection(collection);

  if (!jobId) {
    throw createStoreError('jobId is required', 400, 'INVALID_JOB_ID');
  }

  const now = new Date();
  const cleanOwner = String(ownerId || '');
  const cleanOpId = operationId ? String(operationId).trim() : null;

  if (cleanOpId) {
    let existing = null;
    try {
      existing = await collection.findOne({ operationId: cleanOpId });
    } catch (err) {
      throw createStoreError(`Failed checking existing job: ${err.message}`, 503, 'JOB_STORE_UNAVAILABLE');
    }

    if (existing) {
      if (existing.ownerId && cleanOwner && String(existing.ownerId) !== cleanOwner) {
        throw createStoreError('Operation ID belongs to a different user.', 409, 'OPERATION_OWNER_MISMATCH');
      }
      if (
        inputSignature &&
        existing.inputSignature &&
        existing.inputSignature !== inputSignature
      ) {
        throw createStoreError(
          'Operation ID already exists for different input parameters.',
          409,
          'OPERATION_INPUT_MISMATCH'
        );
      }
      return { job: existing, deduplicated: true };
    }
  }

  const doc = {
    ...jobFields,
    jobId: String(jobId),
    ownerId: cleanOwner,
    operationId: cleanOpId,
    inputSignature: inputSignature || null,
    status: jobFields.status || 'queued',
    attemptVersion: 1,
    attempts: Number(jobFields.attempts) || 0,
    maxAttempts: Number(jobFields.maxAttempts) || maxAttempts,
    workerId: null,
    leaseExpiresAt: null,
    nextRunAt: jobFields.nextRunAt || now,
    completedPages: jobFields.completedPages || {},
    ttlDeleteAt: null, // Active jobs never expire via TTL
    createdAt: jobFields.createdAt || now,
    updatedAt: now
  };

  try {
    await collection.insertOne(doc);
    return { job: doc, deduplicated: false };
  } catch (err) {
    // Handle concurrent duplicate insert race on unique operationId / jobId cleanly
    if (err && err.code === 11000) {
      const lookup = cleanOpId
        ? { $or: [{ operationId: cleanOpId }, { jobId: String(jobId) }] }
        : { jobId: String(jobId) };
      const existing = await collection.findOne(lookup);
      if (existing) {
        if (existing.ownerId && cleanOwner && String(existing.ownerId) !== cleanOwner) {
          throw createStoreError('Operation ID belongs to a different user.', 409, 'OPERATION_OWNER_MISMATCH');
        }
        if (inputSignature && existing.inputSignature && existing.inputSignature !== inputSignature) {
          throw createStoreError('Incompatible duplicate job submission.', 409, 'OPERATION_INPUT_MISMATCH');
        }
        return { job: existing, deduplicated: true };
      }
    }
    throw createStoreError(`Failed persisting durable job: ${err.message}`, 503, 'JOB_STORE_UNAVAILABLE');
  }
}

/**
 * Atomically claim one queued or expired-lease interrupted job.
 * Increments attemptVersion so any stale previous worker is fenced out.
 */
async function claimNextRunnableJob(collection, {
  workerId,
  claimStatus = 'in_progress',
  activeStatuses = ['in_progress', 'extracting', 'processing'],
  leaseMs = 90000,
  targetJobId = null
}) {
  assertCollection(collection);
  const now = new Date();
  const leaseExpiresAt = new Date(now.getTime() + leaseMs);

  const eligibilityFilter = {
    $and: [
      ...(targetJobId ? [{ jobId: String(targetJobId) }] : []),
      {
        $or: [
          { status: 'queued', $or: [{ nextRunAt: { $lte: now } }, { nextRunAt: null }, { nextRunAt: { $exists: false } }] },
          { status: { $in: activeStatuses }, leaseExpiresAt: { $lte: now } },
          { status: { $in: activeStatuses }, leaseExpiresAt: { $exists: false } }
        ]
      }
    ]
  };

  const result = await collection.findOneAndUpdate(
    eligibilityFilter,
    {
      $set: {
        status: claimStatus,
        workerId: String(workerId),
        lockedAt: now,
        leaseExpiresAt,
        updatedAt: now,
        ttlDeleteAt: null
      },
      $inc: { attemptVersion: 1 }
    },
    {
      sort: { createdAt: 1 },
      returnDocument: 'after'
    }
  );

  // Compatible with both MongoDB driver v4 ({ value }) and v5/v6 (direct doc)
  return result && result.value !== undefined ? result.value : result;
}

/**
 * Renew worker lease while processing; returns false if claim was lost/fenced.
 */
async function renewJobLease(collection, {
  jobId,
  workerId,
  attemptVersion,
  leaseMs = 90000
}) {
  assertCollection(collection);
  const now = new Date();
  const res = await collection.updateOne(
    {
      jobId: String(jobId),
      workerId: String(workerId),
      attemptVersion: Number(attemptVersion),
      status: { $nin: Array.from(TERMINAL_STATUSES) }
    },
    {
      $set: {
        leaseExpiresAt: new Date(now.getTime() + leaseMs),
        updatedAt: now
      }
    }
  );
  return (res?.matchedCount || 0) === 1;
}

/**
 * Save progress or per-page checkpoint guarded strictly by workerId + attemptVersion.
 * Throws WORKER_FENCED if a newer claim took over.
 */
async function saveCheckpointFenced(collection, {
  jobId,
  workerId,
  attemptVersion,
  setFields = {},
  pageCheckpoint = null,
  leaseMs = 90000
}) {
  assertCollection(collection);
  const now = new Date();
  const $set = {
    ...setFields,
    updatedAt: now,
    ttlDeleteAt: null
  };
  if (leaseMs) {
    $set.leaseExpiresAt = new Date(now.getTime() + leaseMs);
  }
  if (pageCheckpoint && pageCheckpoint.pageNumber !== undefined) {
    $set[`completedPages.${String(pageCheckpoint.pageNumber)}`] = {
      ...pageCheckpoint,
      savedAt: now.toISOString()
    };
  }

  const res = await collection.findOneAndUpdate(
    {
      jobId: String(jobId),
      workerId: String(workerId),
      attemptVersion: Number(attemptVersion),
      status: { $nin: ['completed', 'cancelled'] }
    },
    { $set },
    { returnDocument: 'after' }
  );

  const doc = res && res.value !== undefined ? res.value : res;
  if (!doc) {
    throw createStoreError(
      `Worker lease/version fenced for job ${jobId} (attemptVersion=${attemptVersion})`,
      409,
      'WORKER_FENCED'
    );
  }
  return doc;
}

/**
 * Finalize job completion guarded by workerId + attemptVersion.
 * Sets terminal retention TTL only after all outputs & metadata succeeded.
 */
async function completeJobFenced(collection, {
  jobId,
  workerId,
  attemptVersion,
  setFields = {},
  retentionDays = 7
}) {
  assertCollection(collection);
  const now = new Date();
  const ttlDeleteAt = new Date(now.getTime() + retentionDays * 24 * 60 * 60 * 1000);

  const res = await collection.findOneAndUpdate(
    {
      jobId: String(jobId),
      workerId: String(workerId),
      attemptVersion: Number(attemptVersion),
      status: { $nin: ['cancelled', 'completed'] }
    },
    {
      $set: {
        ...setFields,
        status: 'completed',
        workerId: null,
        leaseExpiresAt: null,
        completedAt: now,
        updatedAt: now,
        ttlDeleteAt
      }
    },
    { returnDocument: 'after' }
  );

  const doc = res && res.value !== undefined ? res.value : res;
  if (!doc) {
    throw createStoreError(`Cannot complete fenced/cancelled job ${jobId}`, 409, 'WORKER_FENCED');
  }
  return doc;
}

/**
 * Record retryable backoff or terminal failure guarded by workerId + attemptVersion.
 */
async function failJobFenced(collection, {
  jobId,
  workerId,
  attemptVersion,
  errorMessage,
  retryable = true,
  baseBackoffMs = 3000,
  retentionDays = 7
}) {
  assertCollection(collection);
  const now = new Date();

  const current = await collection.findOne({
    jobId: String(jobId),
    workerId: String(workerId),
    attemptVersion: Number(attemptVersion)
  });

  if (!current || current.status === 'cancelled' || current.status === 'completed') {
    return current || null;
  }

  const nextAttempts = (Number(current.attempts) || 0) + 1;
  const maxAttempts = Number(current.maxAttempts) || 5;
  const shouldRetry = Boolean(retryable) && nextAttempts < maxAttempts;

  const update = shouldRetry
    ? {
        $set: {
          status: 'queued',
          attempts: nextAttempts,
          workerId: null,
          leaseExpiresAt: null,
          nextRunAt: new Date(now.getTime() + Math.min(60000, baseBackoffMs * Math.pow(2, nextAttempts - 1))),
          lastError: String(errorMessage || 'Temporary worker error'),
          updatedAt: now,
          ttlDeleteAt: null
        }
      }
    : {
        $set: {
          status: 'failed',
          attempts: nextAttempts,
          workerId: null,
          leaseExpiresAt: null,
          error: String(errorMessage || 'Job failed'),
          lastError: String(errorMessage || 'Job failed'),
          failedAt: now,
          updatedAt: now,
          ttlDeleteAt: new Date(now.getTime() + retentionDays * 24 * 60 * 60 * 1000)
        }
      };

  const res = await collection.findOneAndUpdate(
    {
      jobId: String(jobId),
      workerId: String(workerId),
      attemptVersion: Number(attemptVersion),
      status: { $nin: ['cancelled', 'completed'] }
    },
    update,
    { returnDocument: 'after' }
  );

  return res && res.value !== undefined ? res.value : res;
}

/**
 * Mark an active/queued job cancelled (never revived).
 */
async function cancelJob(collection, { jobId, ownerId = null }) {
  assertCollection(collection);
  const now = new Date();
  const filter = {
    jobId: String(jobId),
    status: { $nin: ['completed', 'cancelled'] }
  };
  if (ownerId) filter.ownerId = String(ownerId);

  const res = await collection.findOneAndUpdate(
    filter,
    {
      $set: {
        status: 'cancelled',
        workerId: null,
        leaseExpiresAt: null,
        cancelledAt: now,
        updatedAt: now,
        ttlDeleteAt: new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000)
      },
      $inc: { attemptVersion: 1 }
    },
    { returnDocument: 'after' }
  );
  return res && res.value !== undefined ? res.value : res;
}

/**
 * Manually re-queue a failed job if the owner requests a retry.
 */
async function manualRetryJob(collection, { jobId, ownerId = null }) {
  assertCollection(collection);
  const now = new Date();
  const filter = {
    jobId: String(jobId),
    status: 'failed'
  };
  if (ownerId) filter.ownerId = String(ownerId);

  const res = await collection.findOneAndUpdate(
    filter,
    {
      $set: {
        status: 'queued',
        attempts: 0,
        workerId: null,
        leaseExpiresAt: null,
        nextRunAt: now,
        error: null,
        ttlDeleteAt: null,
        updatedAt: now
      },
      $inc: { attemptVersion: 1 }
    },
    { returnDocument: 'after' }
  );
  return res && res.value !== undefined ? res.value : res;
}

function buildInputSignature(parts) {
  return crypto
    .createHash('sha256')
    .update(JSON.stringify(parts))
    .digest('hex');
}

module.exports = {
  createStoreError,
  buildInputSignature,
  createOrGetIdempotentJob,
  claimNextRunnableJob,
  renewJobLease,
  saveCheckpointFenced,
  completeJobFenced,
  failJobFenced,
  cancelJob,
  manualRetryJob
};
