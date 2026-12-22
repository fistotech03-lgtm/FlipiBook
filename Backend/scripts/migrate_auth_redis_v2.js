#!/usr/bin/env node
/**
 * Additive, idempotent migration & preflight script for FlipiBook Auth/Redis v2 restructuring.
 * Usage:
 *   node Backend/scripts/migrate_auth_redis_v2.js --dry-run
 *   node Backend/scripts/migrate_auth_redis_v2.js --apply
 */

const path = require('path');
const crypto = require('crypto');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const mongoose = require('mongoose');
const { SESSION_MAX_AGE_MS } = require('../shared/utils/jwtContract');

const args = new Set(process.argv.slice(2));
const applyChanges = args.has('--apply');
const dryRun = !applyChanges || args.has('--dry-run');

async function run() {
  if (args.has('--help') || args.has('-h')) {
    console.log('FlipiBook Auth & Redis v2 Migration');
    console.log('Options:');
    console.log('  --dry-run   Inspect preflight counts, duplicates, and indexes without modifying data (default)');
    console.log('  --apply     Execute additive backfills and ensure non-destructive indexes');
    process.exit(0);
  }

  const mongoUri = process.env.MONGO_URI || process.env.MONGODB_URI;
  if (!mongoUri) {
    console.error('[Migration] MONGO_URI / MONGODB_URI is required.');
    process.exit(1);
  }

  console.log(`[Migration] Mode: ${applyChanges && !dryRun ? 'APPLY' : 'DRY-RUN'}`);
  await mongoose.connect(mongoUri);
  const db = mongoose.connection.db;
  const now = new Date();

  const refreshCol = db.collection('refreshtokens');
  const loginLogCol = db.collection('loginlogs');
  const transJobsCol = db.collection('translationjobs');
  const extractJobsCol = db.collection('extractionjobs');
  const uploadSessionsCol = db.collection('uploadsessions');

  // 1. Preflight checks
  const [
    dupTokenHashes,
    dupJtis,
    dupSessionIds,
    legacyTokensMissingStatus,
    legacyLogsMissingDeadline,
    expiredActiveLogs,
    totalRefreshTokens,
    totalActiveSessions
  ] = await Promise.all([
    refreshCol.aggregate([
      { $group: { _id: '$tokenHash', count: { $sum: 1 } } },
      { $match: { count: { $gt: 1 } } },
      { $count: 'duplicates' }
    ]).toArray(),
    refreshCol.aggregate([
      { $match: { jti: { $type: 'string', $ne: '' } } },
      { $group: { _id: '$jti', count: { $sum: 1 } } },
      { $match: { count: { $gt: 1 } } },
      { $count: 'duplicates' }
    ]).toArray(),
    loginLogCol.aggregate([
      { $match: { sessionId: { $type: 'string', $ne: '' } } },
      { $group: { _id: '$sessionId', count: { $sum: 1 } } },
      { $match: { count: { $gt: 1 } } },
      { $count: 'duplicates' }
    ]).toArray(),
    refreshCol.countDocuments({ status: { $exists: false } }),
    loginLogCol.countDocuments({ status: { $in: ['ACTIVE', 'active'] }, absoluteExpiresAt: { $exists: false } }),
    loginLogCol.countDocuments({
      status: { $in: ['ACTIVE', 'active'] },
      $or: [
        { absoluteExpiresAt: { $lte: now } },
        { loginTime: { $lte: new Date(now.getTime() - SESSION_MAX_AGE_MS) } }
      ]
    }),
    refreshCol.countDocuments({}),
    loginLogCol.countDocuments({ status: { $in: ['ACTIVE', 'active'] }, isRevoked: { $ne: true } })
  ]);

  const preflight = {
    totalRefreshTokens,
    totalActiveSessions,
    duplicateTokenHashes: dupTokenHashes[0]?.duplicates || 0,
    duplicateJtis: dupJtis[0]?.duplicates || 0,
    duplicateSessionIds: dupSessionIds[0]?.duplicates || 0,
    legacyTokensMissingStatus,
    legacyLogsMissingDeadline,
    expiredActiveLogs
  };

  console.log('[Migration] Preflight report:', JSON.stringify(preflight, null, 2));

  if (preflight.duplicateTokenHashes > 0 || preflight.duplicateJtis > 0 || preflight.duplicateSessionIds > 0) {
    console.warn('[Migration] WARNING: Duplicate identifiers found. Resolve duplicates before creating unique indexes.');
  }

  if (!applyChanges || dryRun) {
    console.log('[Migration] Dry-run completed cleanly. Zero writes executed.');
    await mongoose.disconnect();
    return;
  }

  // 2. Additive idempotent backfills
  if (legacyTokensMissingStatus > 0) {
    await refreshCol.updateMany(
      { status: { $exists: false }, isRevoked: true },
      { $set: { status: 'REVOKED' } }
    );
    await refreshCol.updateMany(
      { status: { $exists: false }, isRevoked: { $ne: true } },
      { $set: { status: 'ACTIVE' } }
    );
    await refreshCol.updateMany(
      { familyId: { $exists: false }, sessionId: { $exists: true } },
      [{ $set: { familyId: '$sessionId' } }]
    );
  }

  if (legacyLogsMissingDeadline > 0) {
    const cursor = loginLogCol.find({
      status: { $in: ['ACTIVE', 'active'] },
      absoluteExpiresAt: { $exists: false }
    });
    for await (const doc of cursor) {
      const baseTime = doc.loginTime ? new Date(doc.loginTime).getTime() : (doc.createdAt ? new Date(doc.createdAt).getTime() : now.getTime());
      const deadline = new Date(baseTime + SESSION_MAX_AGE_MS);
      const patch = { absoluteExpiresAt: deadline };
      if (!doc.sessionId) {
        patch.sessionId = doc._id ? String(doc._id) : crypto.randomUUID();
      }
      await loginLogCol.updateOne({ _id: doc._id }, { $set: patch });
    }
  }

  if (expiredActiveLogs > 0) {
    await loginLogCol.updateMany(
      {
        status: { $in: ['ACTIVE', 'active'] },
        $or: [
          { absoluteExpiresAt: { $lte: now } },
          { loginTime: { $lte: new Date(now.getTime() - SESSION_MAX_AGE_MS) } }
        ]
      },
      { $set: { status: 'EXPIRED', revokedReason: 'MIGRATION_EXPIRED_SESSION' } }
    );
  }

  // 3. Ensure additive indexes
  await refreshCol.createIndex({ sessionId: 1, status: 1 });
  await refreshCol.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
  if (preflight.duplicateTokenHashes === 0) {
    await refreshCol.createIndex({ tokenHash: 1 }, { unique: true });
  }
  if (preflight.duplicateJtis === 0) {
    await refreshCol.createIndex({ jti: 1 }, { unique: true, partialFilterExpression: { jti: { $type: 'string' } } });
  }
  // Drop legacy expiresAt TTL index on job collections so active jobs are never deleted mid-flight
  for (const jobCol of [transJobsCol, extractJobsCol]) {
    try {
      await jobCol.dropIndex('expiresAt_1');
    } catch (_) {}
  }

  await transJobsCol.createIndex({ jobId: 1 }, { unique: true });
  await transJobsCol.createIndex({ status: 1, leaseExpiresAt: 1, nextRunAt: 1 });
  await transJobsCol.createIndex({ operationId: 1 }, { unique: true, partialFilterExpression: { operationId: { $type: 'string' } } });
  await transJobsCol.createIndex({ ttlDeleteAt: 1 }, { expireAfterSeconds: 0 });

  await extractJobsCol.createIndex({ jobId: 1 }, { unique: true });
  await extractJobsCol.createIndex({ status: 1, leaseExpiresAt: 1, nextRunAt: 1 });
  await extractJobsCol.createIndex({ operationId: 1 }, { unique: true, partialFilterExpression: { operationId: { $type: 'string' } } });
  await extractJobsCol.createIndex({ ttlDeleteAt: 1 }, { expireAfterSeconds: 0 });

  await uploadSessionsCol.createIndex({ uploadId: 1 }, { unique: true });
  await uploadSessionsCol.createIndex({ ownerId: 1, status: 1 });
  await uploadSessionsCol.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });

  console.log('[Migration] Additive backfills & indexes applied successfully.');
  await mongoose.disconnect();
}

run().catch((err) => {
  console.error('[Migration] Error:', err.message);
  process.exit(1);
});
