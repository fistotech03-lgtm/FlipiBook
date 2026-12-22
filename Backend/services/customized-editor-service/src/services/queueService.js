const path = require('path');
const os = require('os');
const { EventEmitter } = require('events');
const mongoose = require('mongoose');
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

let redisMod = {};
try {
  redisMod = require(path.resolve(__dirname, '../../../../shared/redisClient'));
} catch (_) {
  try {
    redisMod = require(path.resolve(__dirname, '../../../shared/redisClient'));
  } catch (_) {}
}

let redisKeys = {};
try {
  redisKeys = require(path.resolve(__dirname, '../../../../shared/redisKeys'));
} catch (_) {
  try {
    redisKeys = require(path.resolve(__dirname, '../../../shared/redisKeys'));
  } catch (_) {}
}

const initRedis = redisMod.initRedis || (() => null);
const isRedisAvailable = redisMod.isAvailable || (() => false);
const createSubscriber = redisMod.createSubscriber || (() => null);
const getJobKey = redisKeys.extractionJobKey || ((jobId) => `extract:job:${jobId}`);
const getJobChannel = redisKeys.jobUpdateChannel || ((jobId) => `ch:job:update:${jobId}`);
const getJobPattern = redisKeys.jobUpdatePattern || (() => 'ch:job:update:*');

const MAX_LOCAL_JOBS = 200;
const EXTRACTION_LEASE_MS = Math.max(30000, Number(process.env.EXTRACTION_LEASE_MS) || 90000);
const SWEEP_INTERVAL_MS = Math.max(1500, Number(process.env.EXTRACTION_SWEEP_MS) || 5000);

class ExtractionQueueManager extends EventEmitter {
  constructor() {
    super();
    this.instanceId = Math.random().toString(36).slice(2) + Date.now().toString(36);
    this.workerId = `${os.hostname()}:${process.pid}:${this.instanceId}`;
    this.redis = initRedis();
    this.subRedis = null;
    this.subInitialized = false;
    this.inMemoryJobs = new Map();
    this.activeWorkers = 0;
    this.maxConcurrentWorkers = Math.max(1, Number(process.env.MAX_EXTRACTION_WORKERS) || 1);
    this.collectionOverride = null;
    this.sweepTimer = null;
    this.isDraining = false;
    this.isSweeping = false;

    this.setupRedisSubscriber();
  }

  /**
   * Inject a custom collection (used in isolated tests)
   */
  setCollectionOverride(col) {
    this.collectionOverride = col;
  }

  getJobsCollection() {
    if (this.collectionOverride) return this.collectionOverride;
    if (mongoose.connection && mongoose.connection.readyState === 1 && mongoose.connection.db) {
      return mongoose.connection.db.collection('extractionjobs');
    }
    return null;
  }

  setupRedisSubscriber() {
    if (this.subInitialized) return;
    const sub = createSubscriber() || (this.redis && typeof this.redis.duplicate === 'function' ? this.redis.duplicate() : null);
    if (!sub) return;

    this.subInitialized = true;
    this.subRedis = sub;
    sub.on('error', () => {});

    const pattern = getJobPattern();
    const subscribeToUpdates = () => {
      sub.psubscribe(pattern, (err) => {
        if (err) {
          console.warn('[QueueManager] Redis psubscribe error:', err.message);
        }
      });
    };

    sub.on('ready', subscribeToUpdates);
    if (sub.status === 'ready') {
      subscribeToUpdates();
    }

    sub.on('pmessage', (inPattern, channel, message) => {
      try {
        const payload = JSON.parse(message);
        if (payload && payload.instanceId === this.instanceId) {
          return;
        }
        const jobData = payload && payload.data ? payload.data : payload;
        const jobId = jobData?.jobId;
        if (jobId) {
          this.setLocalJob(jobId, jobData);
          super.emit(`job:update:${jobId}`, jobData);
        }
        super.emit(channel, jobData);
        super.emit('job:updated', jobData);
      } catch (_) {}
    });
  }

  startRecoveryLoop() {
    if (this.sweepTimer || this.isDraining) return;
    this.sweepTimer = setInterval(() => {
      this.sweepAndClaim().catch((err) => {
        console.warn('[QueueManager] Recovery sweep warning:', err.message);
      });
    }, SWEEP_INTERVAL_MS);
    if (this.sweepTimer.unref) this.sweepTimer.unref();

    // Run an immediate startup recovery pass shortly after DB connects
    setImmediate(() => {
      this.sweepAndClaim().catch(() => {});
    });
  }

  setLocalJob(jobId, jobData) {
    if (!jobId || !jobData) return;
    const existing = this.inMemoryJobs.get(jobId);
    if (
      existing &&
      typeof existing.attemptVersion === 'number' &&
      typeof jobData.attemptVersion === 'number' &&
      existing.attemptVersion > jobData.attemptVersion
    ) {
      return;
    }
    if (!this.inMemoryJobs.has(jobId) && this.inMemoryJobs.size >= MAX_LOCAL_JOBS) {
      const oldestKey = this.inMemoryJobs.keys().next().value;
      if (oldestKey) this.inMemoryJobs.delete(oldestKey);
    }
    this.inMemoryJobs.set(jobId, jobData);
  }

  async publishJobUpdate(jobData) {
    if (!jobData?.jobId) return;
    this.setLocalJob(jobData.jobId, jobData);

    if (this.redis && isRedisAvailable()) {
      try {
        await this.redis.set(getJobKey(jobData.jobId), JSON.stringify(jobData), 'EX', 86400);
        await this.redis.publish(
          getJobChannel(jobData.jobId),
          JSON.stringify({ instanceId: this.instanceId, data: jobData })
        );
      } catch (_) {}
    }

    this.emit(`job:update:${jobData.jobId}`, jobData);
    this.emit('job:updated', jobData);
  }

  /**
   * Persist durable job BEFORE returning acceptance.
   * Throws HTTP 503 if MongoDB is unavailable or write fails; deduplicates by owner & operationId.
   */
  async createJob(jobData) {
    const col = this.getJobsCollection();
    const {
      jobId,
      uploadId = null,
      operationId = null,
      userId,
      bookId,
      filePath,
      fileName,
      fileSize = 0,
      folderName = 'default',
      bookName = null,
      title = null,
      totalPages = 0
    } = jobData;

    const cleanFolder = folderName || 'default';
    const cleanBookName = bookName || title || fileName || 'My Flipbook';
    const effectiveOpId = operationId || (uploadId ? `upload:${uploadId}` : `job:${jobId}`);
    const inputSignature = buildInputSignature({
      userId: String(userId || ''),
      bookId: String(bookId || ''),
      folderName: cleanFolder,
      bookName: cleanBookName,
      fileName: fileName || '',
      fileSize: Number(fileSize) || 0
    });

    const nowMs = Date.now();
    const initialFields = {
      jobId: String(jobId),
      uploadId: uploadId || null,
      userId: String(userId || ''),
      ownerId: String(userId || ''),
      bookId: String(bookId || ''),
      folderName: cleanFolder,
      bookName: cleanBookName,
      title: title || cleanBookName,
      filePath,
      fileName,
      fileSize: Number(fileSize) || 0,
      totalPages: Number(totalPages) || 0,
      availablePages: 0,
      initialPagesReady: false,
      progress: 0,
      stage: 'queued',
      status: 'queued',
      pages: [],
      completedPages: {},
      error: null,
      lastError: null,
      createdAt: new Date(nowMs),
      updatedAt: new Date(nowMs)
    };

    const { job, deduplicated } = await createOrGetIdempotentJob(col, {
      jobId: String(jobId),
      ownerId: String(userId || ''),
      operationId: effectiveOpId,
      inputSignature,
      jobFields: initialFields,
      maxAttempts: 5
    });

    await this.publishJobUpdate(job);
    if (!deduplicated) {
      this.emit('job:created', job);
    }

    // Trigger worker claim loop after durable commit succeeds
    setImmediate(() => {
      this.sweepAndClaim().catch(() => {});
    });

    return { ...job, deduplicated };
  }

  /**
   * Read latest authoritative job state from MongoDB (falling back to Redis/local only cleanly).
   */
  async getJob(jobId) {
    if (!jobId) return null;
    const col = this.getJobsCollection();
    if (col) {
      try {
        const doc = await col.findOne({ jobId: String(jobId) });
        if (doc) {
          this.setLocalJob(jobId, doc);
          return doc;
        }
      } catch (_) {}
    }

    if (this.redis && isRedisAvailable()) {
      try {
        const raw = await this.redis.get(getJobKey(jobId));
        if (raw) {
          const parsed = JSON.parse(raw);
          this.setLocalJob(jobId, parsed);
          return parsed;
        }
      } catch (_) {}
    }

    return this.inMemoryJobs.get(jobId) || null;
  }

  async renewLease(jobId, workerId, attemptVersion) {
    const col = this.getJobsCollection();
    if (!col) return false;
    return renewJobLease(col, {
      jobId,
      workerId: workerId || this.workerId,
      attemptVersion,
      leaseMs: EXTRACTION_LEASE_MS
    });
  }

  /**
   * Version-fenced checkpoint update + optional per-page completion record.
   */
  async checkpointJob(jobId, workerId, attemptVersion, setFields = {}, pageCheckpoint = null) {
    const col = this.getJobsCollection();
    const updated = await saveCheckpointFenced(col, {
      jobId,
      workerId: workerId || this.workerId,
      attemptVersion,
      setFields,
      pageCheckpoint,
      leaseMs: EXTRACTION_LEASE_MS
    });
    await this.publishJobUpdate(updated);
    return updated;
  }

  async completeJob(jobId, workerId, attemptVersion, setFields = {}) {
    const col = this.getJobsCollection();
    const completed = await completeJobFenced(col, {
      jobId,
      workerId: workerId || this.workerId,
      attemptVersion,
      setFields
    });
    await this.publishJobUpdate(completed);
    return completed;
  }

  async failJob(jobId, workerId, attemptVersion, errorMessage, retryable = true) {
    const col = this.getJobsCollection();
    const failedDoc = await failJobFenced(col, {
      jobId,
      workerId: workerId || this.workerId,
      attemptVersion,
      errorMessage,
      retryable
    });
    if (failedDoc) {
      await this.publishJobUpdate(failedDoc);
    }
    return failedDoc;
  }

  async cancelJob(jobId, ownerId = null) {
    const col = this.getJobsCollection();
    const cancelled = await cancelDurableJob(col, { jobId, ownerId });
    if (cancelled) {
      await this.publishJobUpdate(cancelled);
    }
    return cancelled;
  }

  async retryJob(jobId, ownerId = null) {
    const col = this.getJobsCollection();
    const retried = await manualRetryJob(col, { jobId, ownerId });
    if (retried) {
      await this.publishJobUpdate(retried);
      setImmediate(() => this.sweepAndClaim().catch(() => {}));
    }
    return retried;
  }

  /**
   * Un-fenced helper for legacy callers when no worker lease context exists.
   */
  async updateJob(jobId, updates) {
    const col = this.getJobsCollection();
    const now = new Date();
    if (col) {
      const res = await col.findOneAndUpdate(
        { jobId: String(jobId) },
        { $set: { ...updates, updatedAt: now } },
        { returnDocument: 'after' }
      );
      const doc = res && res.value !== undefined ? res.value : res;
      if (doc) {
        await this.publishJobUpdate(doc);
        return doc;
      }
    }
    return null;
  }

  /**
   * Sweep MongoDB for queued or expired-lease interrupted extraction jobs and claim one atomically.
   */
  async sweepAndClaim() {
    if (this.isDraining || this.isSweeping) return null;
    if (this.activeWorkers >= this.maxConcurrentWorkers) return null;

    const col = this.getJobsCollection();
    if (!col) return null;

    this.isSweeping = true;
    try {
      while (!this.isDraining && this.activeWorkers < this.maxConcurrentWorkers) {
        const claimed = await claimNextRunnableJob(col, {
          workerId: this.workerId,
          claimStatus: 'extracting',
          activeStatuses: ['extracting', 'extracting_initial', 'streaming_remaining', 'in_progress', 'processing'],
          leaseMs: EXTRACTION_LEASE_MS
        });

        if (!claimed) break;

        this.activeWorkers += 1;
        await this.publishJobUpdate(claimed);

        if (this.listenerCount('worker:start') > 0) {
          this.emit('worker:start', claimed);
        } else {
          this.activeWorkers = Math.max(0, this.activeWorkers - 1);
          break;
        }
        return claimed;
      }
      return null;
    } finally {
      this.isSweeping = false;
    }
  }

  processNext() {
    return this.sweepAndClaim();
  }

  releaseWorker() {
    this.activeWorkers = Math.max(0, this.activeWorkers - 1);
    if (!this.isDraining) {
      setImmediate(() => {
        this.sweepAndClaim().catch(() => {});
      });
    }
  }

  async close() {
    this.isDraining = true;
    if (this.sweepTimer) {
      clearInterval(this.sweepTimer);
      this.sweepTimer = null;
    }
    if (this.subRedis) {
      try {
        await this.subRedis.quit();
      } catch (_) {
        try { this.subRedis.disconnect(); } catch (_) {}
      }
      this.subRedis = null;
    }
  }
}

const queueManager = new ExtractionQueueManager();
queueManager.startRecoveryLoop();

module.exports = queueManager;
module.exports.ExtractionQueueManager = ExtractionQueueManager;
