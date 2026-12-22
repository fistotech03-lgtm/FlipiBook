const path = require('path');
const { EventEmitter } = require('events');
const mongoose = require('mongoose');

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

class ExtractionQueueManager extends EventEmitter {
  constructor() {
    super();
    this.instanceId = Math.random().toString(36).slice(2) + Date.now().toString(36);
    this.redis = initRedis();
    this.subRedis = null;
    this.subInitialized = false;
    this.inMemoryJobs = new Map();
    this.activeWorkers = 0;
    this.maxConcurrentWorkers = 1;
    this.pendingQueue = [];

    this.setupRedisSubscriber();
  }

  /**
   * Set up dedicated environment-scoped Redis subscriber for cross-instance Pub/Sub sync
   */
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
          super.emit(`job:update:${jobId}`, jobData);
        }
        super.emit(channel, jobData);
        super.emit('job:updated', jobData);
      } catch (_) {}
    });
  }

  setLocalJob(jobId, jobData) {
    if (!this.inMemoryJobs.has(jobId) && this.inMemoryJobs.size >= MAX_LOCAL_JOBS) {
      const oldestKey = this.inMemoryJobs.keys().next().value;
      if (oldestKey) this.inMemoryJobs.delete(oldestKey);
    }
    this.inMemoryJobs.set(jobId, jobData);
  }

  async persistJobDurable(jobData) {
    try {
      const db = mongoose.connection?.db;
      if (db && jobData?.jobId) {
        await db.collection('extractionjobs').updateOne(
          { jobId: jobData.jobId },
          {
            $set: {
              ...jobData,
              updatedAt: Date.now(),
              expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
            }
          },
          { upsert: true }
        );
      }
    } catch (err) {
      console.warn('[QueueManager] Durable MongoDB persist warning:', err.message);
    }
  }

  /**
   * Persist durable job record BEFORE queuing worker so reconnects & restarts never lose accepted jobs.
   */
  async createJob(jobData) {
    const { jobId, userId, bookId, filePath, fileName, totalPages } = jobData;
    const initialJob = {
      jobId,
      userId,
      bookId,
      filePath,
      fileName,
      totalPages: totalPages || 0,
      availablePages: 0,
      initialPagesReady: false,
      progress: 0,
      stage: 'queued',
      status: 'queued',
      pages: [],
      error: null,
      createdAt: Date.now(),
      updatedAt: Date.now()
    };

    await this.persistJobDurable(initialJob);

    if (this.redis && isRedisAvailable()) {
      try {
        await this.redis.set(getJobKey(jobId), JSON.stringify(initialJob), 'EX', 86400);
      } catch (_) {}
    }
    this.setLocalJob(jobId, initialJob);

    this.pendingQueue.push(jobId);
    this.emit('job:created', initialJob);
    this.processNext();
    return initialJob;
  }

  /**
   * Restore job progress from Redis, local cache, or durable MongoDB collection after SSE reconnect.
   */
  async getJob(jobId) {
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

    const local = this.inMemoryJobs.get(jobId);
    if (local) return local;

    try {
      const db = mongoose.connection?.db;
      if (db) {
        const doc = await db.collection('extractionjobs').findOne({ jobId });
        if (doc) {
          this.setLocalJob(jobId, doc);
          return doc;
        }
      }
    } catch (_) {}

    return null;
  }

  /**
   * Update durable job state, Redis cache, and notify SSE listeners on scoped Pub/Sub channel.
   */
  async updateJob(jobId, updates) {
    const job = await this.getJob(jobId);
    if (!job) return null;

    const merged = { ...job, ...updates, updatedAt: Date.now() };
    this.setLocalJob(jobId, merged);

    await this.persistJobDurable(merged);

    if (this.redis && isRedisAvailable()) {
      try {
        await this.redis.set(getJobKey(jobId), JSON.stringify(merged), 'EX', 86400);
        await this.redis.publish(getJobChannel(jobId), JSON.stringify({
          instanceId: this.instanceId,
          data: merged
        }));
      } catch (_) {}
    }

    this.emit(`job:update:${jobId}`, merged);
    this.emit('job:updated', merged);
    return merged;
  }

  async processNext() {
    if (this.activeWorkers >= this.maxConcurrentWorkers || this.pendingQueue.length === 0) {
      return;
    }

    const jobId = this.pendingQueue.shift();
    const job = await this.getJob(jobId);
    if (!job || job.status === 'completed' || job.status === 'failed') {
      return this.processNext();
    }

    this.activeWorkers++;
    this.emit('worker:start', job);
  }

  releaseWorker() {
    this.activeWorkers = Math.max(0, this.activeWorkers - 1);
    this.processNext();
  }

  async close() {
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

module.exports = queueManager;
