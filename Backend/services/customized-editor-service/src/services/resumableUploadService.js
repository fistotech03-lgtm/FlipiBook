const { validateUpload } = require('../../../../shared/utils/uploadValidation');
const configuredLimit = Number(process.env.MAX_DOCUMENT_UPLOAD_BYTES);
const MAX_UPLOAD = Number.isSafeInteger(configuredLimit) && configuredLimit > 0 ? configuredLimit : 1024 ** 3;
const MAX_CHUNK = 25 * 1024 ** 2;
const fs = require('fs');
const path = require('path');
const os = require('os');
const mongoose = require('mongoose');
const { nanoid } = require('nanoid');
const queueManager = require('./queueService');
const { createStoreError } = require('../../../../shared/utils/durableJobStore');

const storageRoot = process.env.STORAGE_PATH
  ? path.resolve(process.env.STORAGE_PATH)
  : path.resolve(__dirname, '../../../../storage');

const TEMP_CHUNKS_DIR = path.join(storageRoot, 'temp_chunks');
const TEMP_UPLOADS_DIR = path.join(storageRoot, 'temp_uploads');

try {
  fs.mkdirSync(TEMP_CHUNKS_DIR, { recursive: true });
  fs.mkdirSync(TEMP_UPLOADS_DIR, { recursive: true });
} catch (_) {}

const ASSEMBLY_LEASE_MS = Math.max(30000, Number(process.env.UPLOAD_ASSEMBLY_LEASE_MS) || 60000);
const UPLOAD_SESSION_TTL_MS = 24 * 60 * 60 * 1000;

let sessionCollectionOverride = null;
const setSessionCollectionOverride = (col) => {
  sessionCollectionOverride = col;
};

const getUploadSessionsCollection = () => {
  if (sessionCollectionOverride) return sessionCollectionOverride;
  if (mongoose.connection && mongoose.connection.readyState === 1 && mongoose.connection.db) {
    return mongoose.connection.db.collection('uploadsessions');
  }
  return null;
};

const partFileName = (chunkIndex) => `${String(chunkIndex).padStart(6, '0')}.part`;

const sanitizeUploadId = (raw) => {
  const clean = String(raw || '').replace(/[^a-zA-Z0-9_-]/g, '');
  return clean || `up_${nanoid(12)}`;
};

/**
 * Record/verify shared upload session ownership & state in MongoDB (multi-replica authoritative).
 */
async function ensureUploadSession({
  uploadId,
  ownerId,
  fileName,
  totalChunks,
  chunkSize,
  totalSize = 0,
  bookId,
  folderName = 'default',
  bookName = null,
  title = null,
  jobId = null
}) {
  if (!ownerId || !Number.isSafeInteger(totalChunks) || totalChunks < 1 || totalChunks > 10000 ||
      !Number.isSafeInteger(chunkSize) || chunkSize <= 0 || chunkSize > MAX_CHUNK ||
      !Number.isSafeInteger(totalSize) || totalSize < 0 || totalSize > MAX_UPLOAD ||
      (totalChunks - 1) * chunkSize >= MAX_UPLOAD) {
    throw createStoreError('Invalid upload size or chunk count', 413, 'UPLOAD_LIMIT');
  }
  const col = getUploadSessionsCollection();
  if (!col) {
    throw createStoreError('Upload coordination store unavailable.', 503, 'UPLOAD_STORE_UNAVAILABLE');
  }

  const now = new Date();
  const expiresAt = new Date(now.getTime() + UPLOAD_SESSION_TTL_MS);

  const existing = await col.findOne({ uploadId });
  if (existing) {
    if (!existing.ownerId || String(existing.ownerId) !== String(ownerId)) {
      throw createStoreError('Upload session belongs to another user.', 403, 'FORBIDDEN');
    }
    if (
      Number(existing.totalChunks) !== totalChunks || Number(existing.chunkSize) !== chunkSize ||
      Number(existing.totalSize) !== totalSize || existing.fileName !== fileName
    ) {
      throw createStoreError('Upload session parameters mismatch (totalChunks).', 409, 'UPLOAD_INPUT_MISMATCH');
    }
    return existing;
  }

  const doc = {
    uploadId,
    ownerId: String(ownerId || ''),
    fileName: fileName || 'document.pdf',
    totalChunks: Number(totalChunks) || 1,
    chunkSize: Number(chunkSize) || 2 * 1024 * 1024,
    totalSize: Number(totalSize) || 0,
    bookId: String(bookId || ''),
    folderName: folderName || 'default',
    bookName: bookName || title || fileName || 'My Flipbook',
    title: title || fileName || 'My Flipbook',
    requestedJobId: jobId || `job_${uploadId.replace(/^up_/, '')}`,
    receivedChunks: [],
    chunkSizes: {},
    status: 'UPLOADING',
    assemblyOwner: null,
    assemblyLeaseUntil: null,
    assembledFilePath: null,
    extractionJobId: null,
    createdAt: now,
    updatedAt: now,
    expiresAt
  };

  try {
    await col.insertOne(doc);
    return doc;
  } catch (err) {
    if (err && err.code === 11000) {
      const raced = await col.findOne({ uploadId });
      if (raced) {
        if (!raced.ownerId || String(raced.ownerId) !== String(ownerId)) {
          throw createStoreError('Upload session belongs to another user.', 403, 'FORBIDDEN');
        }
        if (raced.totalChunks !== totalChunks || raced.chunkSize !== chunkSize ||
            raced.totalSize !== totalSize || raced.fileName !== fileName) {
          throw createStoreError('Upload parameters changed', 409, 'UPLOAD_INPUT_MISMATCH');
        }
        return raced;
      }
    }
    throw createStoreError(`Failed initializing upload session: ${err.message}`, 503, 'UPLOAD_STORE_UNAVAILABLE');
  }
}

/**
 * Shared atomic assembly across 3+ backend replicas.
 * Verifies every required chunk index [0..totalChunks-1], validates final size,
 * atomically publishes temp -> final file, creates durable extraction job once, and ONLY THEN deletes chunks.
 */
async function tryAssembleAndEnqueue(uploadId, instanceOwner, queueMgr = queueManager) {
  const col = getUploadSessionsCollection();
  if (!col) {
    throw createStoreError('Upload coordination store unavailable.', 503, 'UPLOAD_STORE_UNAVAILABLE');
  }

  let session = await col.findOne({ uploadId });
  if (!session) return { isComplete: false, state: 'NotFound' };

  // Reconcile if already assembled previously (e.g., stopped between assembly and job creation)
  if (session.status === 'ASSEMBLED' || session.status === 'COMPLETED') {
    if (session.extractionJobId) {
      return {
        isComplete: true,
        state: 'Complete',
        uploadId: session.uploadId,
        bookId: session.bookId,
        jobId: session.extractionJobId,
        filePath: session.assembledFilePath,
        completedChunks: session.receivedChunks || []
      };
    }
    if (session.assembledFilePath && fs.existsSync(session.assembledFilePath)) {
      const created = await queueMgr.createJob({
        jobId: session.requestedJobId || `job_${nanoid(12)}`,
        uploadId: session.uploadId,
        operationId: `upload:${session.uploadId}`,
        userId: session.ownerId,
        bookId: session.bookId,
        folderName: session.folderName,
        bookName: session.bookName,
        title: session.title,
        filePath: session.assembledFilePath,
        fileName: session.fileName,
        fileSize: session.totalSize || fs.statSync(session.assembledFilePath).size
      });
      await col.updateOne(
        { uploadId },
        { $set: { status: 'COMPLETED', extractionJobId: created.jobId, updatedAt: new Date() } }
      );
      const uploadDir = path.join(TEMP_CHUNKS_DIR, uploadId);
      fs.promises.rm(uploadDir, { recursive: true, force: true }).catch(() => {});
      return {
        isComplete: true,
        state: 'Complete',
        uploadId: session.uploadId,
        bookId: session.bookId,
        jobId: created.jobId,
        filePath: session.assembledFilePath,
        completedChunks: session.receivedChunks || []
      };
    }
  }

  const totalChunks = Number(session.totalChunks) || 1;
  const receivedSet = new Set(Array.isArray(session.receivedChunks) ? session.receivedChunks.map(Number) : []);
  if (receivedSet.size < totalChunks) {
    return {
      isComplete: false,
      state: 'WaitingMoreData',
      completedChunks: Array.from(receivedSet).sort((a, b) => a - b)
    };
  }
  for (let i = 0; i < totalChunks; i++) {
    if (!receivedSet.has(i)) {
      return {
        isComplete: false,
        state: 'WaitingMoreData',
        completedChunks: Array.from(receivedSet).sort((a, b) => a - b)
      };
    }
  }

  // Atomic cross-replica assembly claim
  const now = new Date();
  const ownerToken = instanceOwner || `${os.hostname()}:${process.pid}:${nanoid(6)}`;
  const claimRes = await col.findOneAndUpdate(
    {
      uploadId,
      status: { $in: ['UPLOADING', 'ASSEMBLING'] },
      $or: [
        { status: 'UPLOADING' },
        { assemblyLeaseUntil: { $lte: now } },
        { assemblyLeaseUntil: null }
      ]
    },
    {
      $set: {
        status: 'ASSEMBLING',
        assemblyOwner: ownerToken,
        assemblyLeaseUntil: new Date(now.getTime() + ASSEMBLY_LEASE_MS),
        updatedAt: now
      }
    },
    { returnDocument: 'after' }
  );

  const claimed = claimRes && claimRes.value !== undefined ? claimRes.value : claimRes;
  if (!claimed) {
    // Another replica holds active assembly lease; fetch current state
    const latest = await col.findOne({ uploadId });
    if (latest?.extractionJobId) {
      return {
        isComplete: true,
        state: 'Complete',
        uploadId,
        bookId: latest.bookId,
        jobId: latest.extractionJobId,
        completedChunks: latest.receivedChunks || []
      };
    }
    return {
      isComplete: false,
      state: 'Assembling',
      completedChunks: Array.from(receivedSet).sort((a, b) => a - b)
    };
  }

  const uploadDir = path.join(TEMP_CHUNKS_DIR, uploadId);
  const ext = path.extname(session.fileName || '') || '.pdf';
  const finalFilePath = path.join(TEMP_UPLOADS_DIR, `${uploadId}${ext}`);
  const assemblingPath = `${finalFilePath}.assembling.${nanoid(6)}`;

  try {
    // Verify all parts exist cleanly on disk before concatenation
    for (let i = 0; i < totalChunks; i++) {
      const partPath = path.join(uploadDir, partFileName(i));
      const stat = await fs.promises.stat(partPath).catch(() => null);
      if (!stat || !stat.isFile() || stat.size === 0) {
        await col.updateOne(
          { uploadId, assemblyOwner: ownerToken },
          {
            $set: { status: 'UPLOADING', assemblyOwner: null, assemblyLeaseUntil: null, updatedAt: new Date() },
            $pull: { receivedChunks: i }
          }
        );
        throw createStoreError(`Missing or corrupt chunk ${i}; re-upload chunk to continue.`, 409, 'MISSING_CHUNK_PART');
      }
    }

    const finalStream = fs.createWriteStream(assemblingPath);
    for (let i = 0; i < totalChunks; i++) {
      const partPath = path.join(uploadDir, partFileName(i));
      await new Promise((resolvePart, rejectPart) => {
        const rs = fs.createReadStream(partPath);
        rs.on('error', rejectPart);
        rs.on('end', resolvePart);
        rs.pipe(finalStream, { end: false });
      });
    }
    await new Promise((resolve, reject) => {
      finalStream.end(resolve);
      finalStream.on('error', reject);
    });

    const assembledStat = await fs.promises.stat(assemblingPath);
    if (session.totalSize > 0 && assembledStat.size !== Number(session.totalSize)) {
      throw createStoreError(
        `Assembled byte mismatch (expected ${session.totalSize}, got ${assembledStat.size})`,
        409,
        'ASSEMBLED_SIZE_MISMATCH'
      );
    }

    if (assembledStat.size > MAX_UPLOAD) throw createStoreError('Document too large', 413, 'UPLOAD_LIMIT');
    await validateUpload({ path: assemblingPath, originalname: session.fileName, size: assembledStat.size }, 'document');
    await fs.promises.rename(assemblingPath, finalFilePath);

    await col.updateOne(
      { uploadId, assemblyOwner: ownerToken },
      {
        $set: {
          status: 'ASSEMBLED',
          assembledFilePath: finalFilePath,
          totalSize: assembledStat.size,
          updatedAt: new Date()
        }
      }
    );

    const createdJob = await queueMgr.createJob({
      jobId: session.requestedJobId || `job_${nanoid(12)}`,
      uploadId,
      operationId: `upload:${uploadId}`,
      userId: session.ownerId,
      bookId: session.bookId,
      folderName: session.folderName,
      bookName: session.bookName,
      title: session.title,
      filePath: finalFilePath,
      fileName: session.fileName,
      fileSize: assembledStat.size
    });

    await col.updateOne(
      { uploadId },
      {
        $set: {
          status: 'COMPLETED',
          extractionJobId: createdJob.jobId,
          assemblyOwner: null,
          assemblyLeaseUntil: null,
          updatedAt: new Date()
        }
      }
    );

    // Delay chunk deletion until durable assembled state + extraction job exist
    fs.promises.rm(uploadDir, { recursive: true, force: true }).catch(() => {});

    return {
      isComplete: true,
      state: 'Complete',
      uploadId,
      bookId: session.bookId,
      jobId: createdJob.jobId,
      filePath: finalFilePath,
      fileName: session.fileName,
      fileSize: assembledStat.size,
      completedChunks: Array.from(receivedSet).sort((a, b) => a - b),
      progress: 100
    };
  } catch (err) {
    await fs.promises.unlink(assemblingPath).catch(() => {});
    if (err?.code !== 'MISSING_CHUNK_PART') {
      await col.updateOne(
        { uploadId, assemblyOwner: ownerToken },
        { $set: { status: 'UPLOADING', assemblyOwner: null, assemblyLeaseUntil: null, updatedAt: new Date() } }
      ).catch(() => {});
    }
    throw err;
  }
}

/**
 * Atomically record one validated chunk part in disk + MongoDB and trigger multi-replica assembly when complete.
 */
async function recordValidatedChunk({
  uploadId,
  ownerId,
  chunkIndex,
  totalChunks,
  chunkSize = 2 * 1024 * 1024,
  totalSize = 0,
  fileName = 'document.pdf',
  bookId,
  folderName = 'default',
  bookName = null,
  title = null,
  jobId = null,
  tmpPartPath,
  writtenBytes
}, queueMgr = queueManager) {
  const safeUploadId = sanitizeUploadId(uploadId);
  if (chunkIndex < 0 || chunkIndex >= totalChunks) {
    throw createStoreError(`Invalid chunkIndex ${chunkIndex} (totalChunks=${totalChunks})`, 400, 'INVALID_CHUNK_INDEX');
  }
  if (writtenBytes > Math.min(MAX_CHUNK, chunkSize) || chunkIndex * chunkSize + writtenBytes > MAX_UPLOAD) {
    throw createStoreError('Chunk too large', 413, 'UPLOAD_LIMIT');
  }
  if (!writtenBytes || writtenBytes <= 0) {
    throw createStoreError(`Empty chunk ${chunkIndex} rejected`, 400, 'EMPTY_CHUNK');
  }

  await ensureUploadSession({
    uploadId: safeUploadId,
    ownerId,
    fileName,
    totalChunks,
    chunkSize,
    totalSize,
    bookId,
    folderName,
    bookName,
    title,
    jobId
  });

  const uploadDir = path.join(TEMP_CHUNKS_DIR, safeUploadId);
  await fs.promises.mkdir(uploadDir, { recursive: true });
  const finalPartPath = path.join(uploadDir, partFileName(chunkIndex));
  await fs.promises.rename(tmpPartPath, finalPartPath);

  const col = getUploadSessionsCollection();
  const res = await col.findOneAndUpdate(
    { uploadId: safeUploadId, ownerId: String(ownerId || '') },
    {
      $addToSet: { receivedChunks: Number(chunkIndex) },
      $set: {
        [`chunkSizes.${chunkIndex}`]: Number(writtenBytes),
        updatedAt: new Date()
      }
    },
    { returnDocument: 'after' }
  );
  const updated = res && res.value !== undefined ? res.value : res;
  if (!updated) {
    throw createStoreError('Upload session not found or unauthorized', 403, 'FORBIDDEN');
  }

  const received = Array.isArray(updated.receivedChunks) ? updated.receivedChunks.sort((a, b) => a - b) : [];
  const progress = Math.min(100, Math.round((received.length / totalChunks) * 100));

  if (received.length >= totalChunks) {
    const assembled = await tryAssembleAndEnqueue(safeUploadId, null, queueMgr);
    if (assembled.isComplete) {
      return assembled;
    }
  }

  return {
    isComplete: false,
    state: 'WaitingMoreData',
    uploadId: safeUploadId,
    bookId: updated.bookId,
    chunkIndex: Number(chunkIndex),
    completedChunks: received,
    progress
  };
}

/**
 * Legacy-compatible Multer buffer chunk entrypoint delegating to shared atomic coordinator.
 */
async function handleChunkUpload({
  uploadId,
  ownerId = '',
  chunkIndex,
  totalChunks,
  fileName,
  chunkBuffer,
  chunkSize = 2 * 1024 * 1024,
  totalSize = 0,
  bookId = '',
  folderName = 'default',
  bookName = null,
  title = null,
  jobId = null
}, queueMgr = queueManager) {
  const safeId = sanitizeUploadId(uploadId);
  const uploadDir = path.join(TEMP_CHUNKS_DIR, safeId);
  await fs.promises.mkdir(uploadDir, { recursive: true });

  const tmpPath = path.join(uploadDir, `${partFileName(chunkIndex)}.tmp.${nanoid(6)}`);
  await fs.promises.writeFile(tmpPath, chunkBuffer);

  try {
    return await recordValidatedChunk({
      uploadId: safeId,
      ownerId,
      chunkIndex,
      totalChunks,
      chunkSize,
      totalSize,
      fileName,
      bookId,
      folderName,
      bookName,
      title,
      jobId,
      tmpPartPath: tmpPath,
      writtenBytes: chunkBuffer.length
    }, queueMgr);
  } catch (err) {
    await fs.promises.unlink(tmpPath).catch(() => {});
    throw err;
  }
}

async function getUploadSessionStatus(uploadId, ownerId, queueMgr = queueManager) {
  const col = getUploadSessionsCollection();
  if (!col) {
    throw createStoreError('Upload coordination store unavailable.', 503, 'UPLOAD_STORE_UNAVAILABLE');
  }
  const session = await col.findOne({ uploadId: sanitizeUploadId(uploadId) });
  if (!session) return null;
  if (!ownerId || !session.ownerId || String(session.ownerId) !== String(ownerId)) {
    throw createStoreError('Not authorized to view this upload.', 403, 'FORBIDDEN');
  }

  let job = null;
  if (session.extractionJobId) {
    job = await queueMgr.getJob(session.extractionJobId);
  }
  return {
    uploadId: session.uploadId,
    bookId: session.bookId,
    fileName: session.fileName,
    totalSize: session.totalSize,
    totalChunks: session.totalChunks,
    chunkSize: session.chunkSize,
    receivedChunks: Array.isArray(session.receivedChunks) ? session.receivedChunks.sort((a, b) => a - b) : [],
    status: session.status,
    extractionJobId: session.extractionJobId || null,
    job
  };
}

async function cancelUploadSession(uploadId, ownerId, queueMgr = queueManager) {
  const safeId = sanitizeUploadId(uploadId);
  const col = getUploadSessionsCollection();
  if (!col) {
    throw createStoreError('Upload coordination store unavailable.', 503, 'UPLOAD_STORE_UNAVAILABLE');
  }
  const session = await col.findOne({ uploadId: safeId });
  if (!session) return null;
  if (!ownerId || !session.ownerId || String(session.ownerId) !== String(ownerId)) {
    throw createStoreError('Not authorized to cancel this upload.', 403, 'FORBIDDEN');
  }

  if (session.extractionJobId) {
    await queueMgr.cancelJob(session.extractionJobId, ownerId).catch(() => {});
  }
  await col.updateOne(
    { uploadId: safeId },
    { $set: { status: 'CANCELLED', updatedAt: new Date() } }
  );
  await fs.promises.rm(path.join(TEMP_CHUNKS_DIR, safeId), { recursive: true, force: true }).catch(() => {});
  if (session.assembledFilePath) {
    await fs.promises.unlink(session.assembledFilePath).catch(() => {});
  }
  return { uploadId: safeId, status: 'CANCELLED' };
}

module.exports = {
  handleChunkUpload,
  recordValidatedChunk,
  tryAssembleAndEnqueue,
  ensureUploadSession,
  getUploadSessionStatus,
  cancelUploadSession,
  setSessionCollectionOverride,
  sanitizeUploadId,
  partFileName,
  TEMP_UPLOADS_DIR,
  TEMP_CHUNKS_DIR
};
