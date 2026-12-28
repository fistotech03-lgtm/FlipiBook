const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const { nanoid } = require('nanoid');
const {
  handleChunkUpload,
  recordValidatedChunk,
  ensureUploadSession,
  getUploadSessionStatus,
  cancelUploadSession,
  sanitizeUploadId,
  partFileName,
  TEMP_UPLOADS_DIR,
  TEMP_CHUNKS_DIR
} = require('../services/resumableUploadService');
const queueManager = require('../services/queueService');
const { getAuthUser } = require('../utils/userHelper');
require('../services/documentExtractor'); // Register worker:start listener

const storageRoot = process.env.STORAGE_PATH
  ? path.resolve(process.env.STORAGE_PATH)
  : path.resolve(__dirname, '../../../../storage');

// The upload namespace always comes from the verified session.
async function resolveAuthoritativeUserId(req) {
  const { objectId, customUserId } = getAuthUser(req);
  if (customUserId && /^[\w-]+$/.test(customUserId)) return customUserId;
  if (objectId) {
    const user = await mongoose.connection.db.collection('users').findOne({ _id: objectId }, { projection: { userID: 1 } });
    if (user?.userID && /^[\w-]+$/.test(user.userID)) return user.userID;
  }
  throw Object.assign(new Error('Authentication required'), { statusCode: 401 });
}

// Share only in-flight reads. The owner is checked independently for each response.
const jobReads = new Map();
const progressFields = ['jobId', 'uploadId', 'bookId', 'folderName', 'bookName', 'fileName', 'fileSize', 'title',
  'totalPages', 'availablePages', 'initialPagesReady', 'progress', 'stage', 'status', 'pages', 'completedPages',
  'createdAt', 'updatedAt', 'manifest', 'result', 'attempt', 'maxAttempts', 'retryAt', 'deduplicated'];
function publicProgress(job) {
  const info = Object.fromEntries(progressFields.filter(key => key in job).map(key => [key, job[key]]));
  if (job.error || job.lastError) info.error = 'Extraction could not finish. Please check the document or retry.';
  return info;
}

function readJob(jobId) {
  if (!jobReads.has(jobId)) {
    jobReads.set(jobId, queueManager.getJob(jobId).finally(() => jobReads.delete(jobId)));
  }
  return jobReads.get(jobId);
}

/**
 * Direct High-Speed Upload for documents up to 80MB
 * Eliminates multi-chunk roundtrip overhead (completes in <5s)
 * POST /api/customized-editor/upload-document
 */
exports.uploadDocument = async (req, res) => {
  try {
    const file = req.file;
    if (!file) {
      return res.status(400).json({ success: false, message: 'No file provided' });
    }

    const {
      bookId = nanoid(16),
      title,
      folderName,
      bookName,
      jobId: clientJobId,
      operationId
    } = req.body;
    const userId = await resolveAuthoritativeUserId(req);

    const originalName = file.originalname || 'document.pdf';
    // file.path is already written directly to disk by multer diskStorage (0MB RAM heap allocation)
    let finalFilePath = file.path;
    if (!finalFilePath && file.buffer) {
      const ext = path.extname(originalName) || '.pdf';
      finalFilePath = path.join(TEMP_UPLOADS_DIR, `direct_${nanoid(12)}_${Date.now()}${ext}`);
      await fs.promises.writeFile(finalFilePath, file.buffer);
    }

    const fileSize = file.size || (fs.existsSync(finalFilePath) ? fs.statSync(finalFilePath).size : 0);
    const jobId = clientJobId || `job_${nanoid(12)}`;
    const createdJob = await queueManager.createJob({
      jobId,
      operationId: operationId || `direct:${userId}:${bookId}:${originalName}:${fileSize}`,
      userId,
      bookId,
      folderName: folderName || 'default',
      bookName: bookName || title || originalName || 'My Flipbook',
      title: title || originalName || 'My Flipbook',
      filePath: finalFilePath,
      fileName: originalName,
      fileSize
    });

    res.setHeader('Retry-After', '3');
    return res.status(202).json({
      success: true,
      isComplete: true,
      uploadComplete: true,
      jobAccepted: true,
      status: createdJob.status || 'queued',
      deduplicated: Boolean(createdJob.deduplicated),
      jobId: createdJob.jobId,
      bookId: createdJob.bookId || bookId,
      progress: createdJob.progress || 0
    });
  } catch (err) {
    console.error('[Upload Document Error]:', err);
    return res.status(err?.statusCode || 500).json({
      success: false,
      code: err?.code || 'UPLOAD_JOB_ERROR',
      message: err.message
    });
  }
};

/**
 * Handles chunked upload from frontend for very large files (>80MB)
 * POST /api/customized-editor/upload-chunk
 */
exports.uploadChunk = async (req, res) => {
  try {
    const chunkFile = req.file;
    if (!chunkFile) {
      return res.status(400).json({ success: false, message: 'No chunk data provided' });
    }

    const {
      uploadId,
      chunkIndex,
      totalChunks,
      chunkSize,
      totalSize,
      fileName,
      bookId = nanoid(16),
      title,
      folderName,
      bookName,
      jobId: clientJobId
    } = req.body;
    const userId = await resolveAuthoritativeUserId(req);

    const parsedIndex = parseInt(chunkIndex, 10) || 0;
    const parsedTotal = parseInt(totalChunks, 10) || 1;
    const parsedChunkSize = parseInt(chunkSize, 10) || (2 * 1024 * 1024);
    const parsedTotalSize = parseInt(totalSize, 10) || 0;

    const result = await handleChunkUpload({
      uploadId: uploadId || `up_${nanoid(10)}`,
      ownerId: userId,
      chunkIndex: parsedIndex,
      totalChunks: parsedTotal,
      chunkSize: parsedChunkSize,
      totalSize: parsedTotalSize,
      fileName: fileName || chunkFile.originalname || 'document.pdf',
      chunkBuffer: chunkFile.buffer,
      bookId,
      folderName: folderName || 'default',
      bookName: bookName || title || fileName || 'My Flipbook',
      title: title || fileName || 'My Flipbook',
      jobId: clientJobId
    });

    if (result.isComplete) {
      res.setHeader('Retry-After', '3');
      return res.status(202).json({
        success: true,
        isComplete: true,
        uploadComplete: true,
        jobAccepted: true,
        uploadId: result.uploadId,
        jobId: result.jobId,
        bookId: result.bookId || bookId,
        completedChunks: result.completedChunks || [],
        progress: 100
      });
    }

    return res.json({
      success: true,
      isComplete: false,
      uploadId: result.uploadId,
      bookId: result.bookId || bookId,
      completedChunks: result.completedChunks || [],
      progress: result.progress
    });
  } catch (err) {
    console.error('[Upload Chunk Error]:', err);
    return res.status(err?.statusCode || 500).json({
      success: false,
      code: err?.code || 'UPLOAD_CHUNK_ERROR',
      message: err.message
    });
  }
};

/**
 * Pure Binary Zero-Copy Chunk Streaming (Multi-Replica Safe)
 * Validates owner + chunk index, streams to .part.tmp -> atomic rename, coordinates assembly in MongoDB.
 * POST /api/customized-editor/upload-chunk-binary
 */
exports.uploadChunkBinary = async (req, res) => {
  let fileStream = null;
  let tmpPartPath = null;
  let requestAborted = false;
  let writtenBytes = 0;

  try {
    const uploadId = sanitizeUploadId(req.headers['x-upload-id'] || `up_${nanoid(12)}`);
    const chunkIndex = parseInt(req.headers['x-chunk-index'], 10);
    const totalChunks = parseInt(req.headers['x-total-chunks'], 10) || 1;
    const chunkSize = parseInt(req.headers['x-chunk-size'], 10) || (2 * 1024 * 1024);
    const totalSize = parseInt(req.headers['x-total-size'], 10) || 0;
    const fileName = decodeURIComponent(req.headers['x-file-name'] || 'document.pdf');
    const bookId = req.headers['x-book-id'] || nanoid(16);
    const userId = await resolveAuthoritativeUserId(req);
    const title = decodeURIComponent(req.headers['x-title'] || fileName);
    const folderName = req.headers['x-folder-name'] ? decodeURIComponent(req.headers['x-folder-name']) : 'default';
    const bookName = req.headers['x-book-name'] ? decodeURIComponent(req.headers['x-book-name']) : (title || fileName);
    const clientJobId = req.headers['x-job-id'];

    if (!Number.isInteger(chunkIndex) || chunkIndex < 0 || chunkIndex >= totalChunks) {
      return res.status(400).json({ success: false, message: 'Invalid chunk index' });
    }

    await ensureUploadSession({
      uploadId,
      ownerId: userId,
      fileName,
      totalChunks,
      chunkSize,
      totalSize,
      bookId,
      folderName,
      bookName,
      title,
      jobId: clientJobId
    });

    const uploadDir = path.join(TEMP_CHUNKS_DIR, uploadId);
    await fs.promises.mkdir(uploadDir, { recursive: true });

    tmpPartPath = path.join(uploadDir, `${partFileName(chunkIndex)}.tmp.${nanoid(6)}`);
    fileStream = fs.createWriteStream(tmpPartPath);

    req.on('data', (chunk) => {
      writtenBytes += chunk.length;
      if (writtenBytes > chunkSize && !requestAborted) {
        requestAborted = true;
        req.unpipe(fileStream);
        fileStream.destroy();
        fs.promises.unlink(tmpPartPath).catch(() => {});
        if (!res.headersSent) res.status(413).json({ success: false, message: 'Chunk too large' });
      }
    });

    req.on('aborted', () => {
      requestAborted = true;
      try { fileStream?.destroy(); } catch (_) {}
      if (tmpPartPath) fs.promises.unlink(tmpPartPath).catch(() => {});
    });

    req.on('error', (err) => {
      requestAborted = true;
      console.error('[Binary Upload] Request stream error on chunk', chunkIndex, err.message);
      try { fileStream?.destroy(); } catch (_) {}
      if (tmpPartPath) fs.promises.unlink(tmpPartPath).catch(() => {});
      if (!res.headersSent) res.status(500).json({ success: false, message: 'Request stream aborted' });
    });

    fileStream.on('error', (err) => {
      console.error('[Binary Upload] File stream error on chunk', chunkIndex, err.message);
      if (tmpPartPath) fs.promises.unlink(tmpPartPath).catch(() => {});
      if (!res.headersSent) res.status(500).json({ success: false, message: err.message });
    });

    fileStream.on('finish', async () => {
      if (requestAborted || req.aborted) {
        if (tmpPartPath) await fs.promises.unlink(tmpPartPath).catch(() => {});
        return;
      }

      try {
        const result = await recordValidatedChunk({
          uploadId,
          ownerId: userId,
          chunkIndex,
          totalChunks,
          chunkSize,
          totalSize,
          fileName,
          bookId,
          folderName,
          bookName,
          title,
          jobId: clientJobId,
          tmpPartPath,
          writtenBytes
        });

        if (!res.headersSent) {
          if (result.isComplete) {
            res.setHeader('Retry-After', '3');
            return res.status(202).json({
              success: true,
              isComplete: true,
              uploadComplete: true,
              jobAccepted: true,
              state: 'Complete',
              uploadId: result.uploadId,
              bookId: result.bookId || bookId,
              jobId: result.jobId,
              completedChunks: result.completedChunks || [],
              progress: 100
            });
          }
          return res.json({
            success: true,
            isComplete: false,
            state: result.state || 'WaitingMoreData',
            uploadId: result.uploadId,
            bookId: result.bookId || bookId,
            chunkIndex,
            completedChunks: result.completedChunks || [],
            progress: result.progress
          });
        }
      } catch (finishErr) {
        if (tmpPartPath) await fs.promises.unlink(tmpPartPath).catch(() => {});
        console.error('[Binary Upload] Finish processing error on chunk', chunkIndex, finishErr.message);
        if (!res.headersSent) {
          return res.status(finishErr?.statusCode || 500).json({
            success: false,
            code: finishErr?.code || 'BINARY_UPLOAD_ERROR',
            message: finishErr.message
          });
        }
      }
    });

    req.pipe(fileStream);
  } catch (err) {
    if (tmpPartPath) await fs.promises.unlink(tmpPartPath).catch(() => {});
    console.error('[Binary Upload Setup Error]:', err.message);
    if (!res.headersSent) {
      res.status(err?.statusCode || 500).json({
        success: false,
        code: err?.code || 'BINARY_UPLOAD_SETUP_ERROR',
        message: err.message
      });
    }
  }
};

exports.getUploadStatus = async (req, res) => {
  try {
    const userId = await resolveAuthoritativeUserId(req);
    const status = await getUploadSessionStatus(req.params.uploadId, userId);
    if (!status) {
      return res.status(404).json({ success: false, message: 'Upload session not found or expired' });
    }
    return res.json({ success: true, ...status });
  } catch (err) {
    return res.status(err?.statusCode || 500).json({
      success: false,
      code: err?.code || 'UPLOAD_STATUS_ERROR',
      message: err.message
    });
  }
};

exports.cancelUpload = async (req, res) => {
  try {
    const userId = await resolveAuthoritativeUserId(req);
    const result = await cancelUploadSession(req.params.uploadId, userId);
    if (!result) {
      return res.status(404).json({ success: false, message: 'Upload session not found' });
    }
    return res.json({ success: true, ...result });
  } catch (err) {
    return res.status(err?.statusCode || 500).json({
      success: false,
      code: err?.code || 'UPLOAD_CANCEL_ERROR',
      message: err.message
    });
  }
};

exports.cancelExtractionJob = async (req, res) => {
  try {
    const userId = await resolveAuthoritativeUserId(req);
    const cancelled = await queueManager.cancelJob(req.params.jobId, userId);
    if (!cancelled) {
      return res.status(404).json({ success: false, message: 'Job not found or already finished' });
    }
    return res.json({ success: true, job: publicProgress(cancelled) });
  } catch (err) {
    return res.status(err?.statusCode || 500).json({ success: false, message: err.message });
  }
};

exports.retryExtractionJob = async (req, res) => {
  try {
    const userId = await resolveAuthoritativeUserId(req);
    const retried = await queueManager.retryJob(req.params.jobId, userId);
    if (!retried) {
      return res.status(404).json({ success: false, message: 'Failed job not found for manual retry' });
    }
    return res.json({ success: true, job: publicProgress(retried) });
  } catch (err) {
    return res.status(err?.statusCode || 500).json({ success: false, message: err.message });
  }
};

/**
 * Server-Sent Events (SSE) Real-Time Progress Stream
 * GET /api/customized-editor/extract-stream/:jobId
 */
exports.extractStream = async (req, res) => {
  const { jobId } = req.params;
  const job = await readJob(jobId);

  if (!job) {
    return res.status(404).json({ success: false, message: 'Job not found' });
  }
  const requesterId = await resolveAuthoritativeUserId(req).catch(() => null);
  if (!requesterId || !job.ownerId || String(job.ownerId) !== String(requesterId)) {
    return res.status(403).json({ success: false, message: 'Forbidden' });
  }

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no'); // Disable Nginx / Traefik proxy buffering for live SSE progress
  res.flushHeaders?.();

  // Send initial state immediately
  res.write(`data: ${JSON.stringify(publicProgress(job))}\n\n`);

  if (job.status === 'completed' || job.status === 'failed') {
    return res.end();
  }

  // 15-second SSE keep-alive heartbeat (prevents Nginx/Cloudflare/AWS 60s idle drop for 1,000+ users)
  const heartbeat = setInterval(() => {
    if (!res.writableEnded) {
      res.write(': keepalive\n\n');
    }
  }, 15000);

  let cleanedUp = false;
  const cleanup = () => {
    if (cleanedUp) return;
    cleanedUp = true;
    clearInterval(heartbeat);
    queueManager.off(`job:update:${jobId}`, updateListener);
  };

  const updateListener = (updatedJob) => {
    if (res.writableEnded || (updatedJob.ownerId && updatedJob.ownerId !== requesterId)) {
      cleanup();
      return;
    }
    res.write(`data: ${JSON.stringify(publicProgress(updatedJob))}\n\n`);
    if (updatedJob.status === 'completed' || updatedJob.status === 'failed') {
      cleanup();
      res.end();
    }
  };

  queueManager.on(`job:update:${jobId}`, updateListener);

  req.on('close', cleanup);
  res.on('finish', cleanup);
  res.on('error', cleanup);
};

/**
 * Polling fallback for job status
 * GET /api/customized-editor/job-status/:jobId
 */
exports.getJobStatus = async (req, res) => {
  const { jobId } = req.params;
  const job = await readJob(jobId);
  if (!job) {
    return res.status(404).json({ success: false, message: 'Job not found' });
  }
  const requesterId = await resolveAuthoritativeUserId(req).catch(() => null);
  if (!requesterId || !job.ownerId || String(job.ownerId) !== String(requesterId)) {
    return res.status(403).json({ success: false, message: 'Forbidden' });
  }
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Retry-After', '3');
  return res.json({ success: true, job: publicProgress(job) });
};

const CLIENT_ASSETS_DIR = 'clientAssets';
const DEFAULT_BOOKS_FOLDER = 'My flipibooks';

function normalizeBookFolderName(rawFolder) {
  let val = Array.isArray(rawFolder) ? rawFolder.flat(Infinity).find(Boolean) : rawFolder;
  if (!val || typeof val !== 'string') return DEFAULT_BOOKS_FOLDER;
  const trimmed = val.trim();
  const lower = trimmed.toLowerCase();
  if (
    !trimmed ||
    lower === 'default' ||
    lower === 'fol_default' ||
    lower === 'my flipbooks' ||
    lower === 'my flipibooks' ||
    lower === 'my_flipbooks'
  ) {
    return DEFAULT_BOOKS_FOLDER;
  }
  return trimmed;
}

/**
 * Resolves the physical directory structure for a flipbook:
 * Stored at: /storage/clientAssets/:userId/books/:folderName/:bookName/
 * With pages at: /storage/clientAssets/:userId/books/:folderName/:bookName/pages/
 * And webp images at: /storage/clientAssets/:userId/books/:folderName/:bookName/pages/webp_page/
 */
async function resolveBookStoragePath({ userId, bookId, folderName, bookName }) {
  let fName = folderName;
  let bName = bookName;

  // 1. If folder or bookName missing, query MongoDB
  if (!fName || !bName) {
    try {
      const mongoose = require('mongoose');
      if (mongoose.connection && mongoose.connection.db) {
        const bookDoc = await mongoose.connection.db.collection('flipbooks').findOne({ v_id: bookId, userID: userId });
        if (bookDoc) {
          if (!bName) bName = bookDoc.flipbookName || bookDoc.realName || bookDoc.title;
          if (!fName) {
            let rawF = bookDoc.folder || bookDoc.folderName;
            if ((!rawF || (Array.isArray(rawF) && rawF.length === 0)) && bookDoc.folder_id && bookDoc.folder_id !== 'fol_default' && bookDoc.folder_id !== 'default') {
              const ufDoc = await mongoose.connection.db.collection('userfolders').findOne({ userID: userId });
              const matched = ufDoc?.folders?.find(f => f && (f.fol_v_id === bookDoc.folder_id || String(f._id) === String(bookDoc.folder_id)));
              if (matched?.name) rawF = matched.name;
            }
            fName = normalizeBookFolderName(rawF);
          }
        }
      }
    } catch (_) {}
  }

  // 2. Normalize folder: "My Flipbooks" / "default" / empty / "fol_default" maps to "My flipibooks"
  fName = normalizeBookFolderName(fName);

  // 3. Fallback for bookName if completely unknown
  if (!bName) {
    bName = bookId;
  } else {
    bName = String(bName).trim();
  }

  if ([userId, bookId, fName, bName].some(s => typeof s !== 'string' || !s || /^[.]+$|[/\\\0]/.test(s))) {
    throw Object.assign(new Error('Invalid book path'), { statusCode: 400 });
  }
  const bookDir = path.join(storageRoot, CLIENT_ASSETS_DIR, userId, 'books', fName, bName);
  const pagesDir = path.join(bookDir, 'pages');
  const webpPagesDir = path.join(pagesDir, 'webp_page');
  const baseUrl = `/storage/${CLIENT_ASSETS_DIR}/${userId}/books/${fName}/${bName}/pages/webp_page/`;

  return {
    folderName: fName,
    bookName: bName,
    bookDir,
    pagesDir,
    webpPagesDir,
    baseUrl
  };
}

/**
 * Lightweight manifest descriptor for 10,000+ page books (< 25 KB JSON)
 * GET /api/customized-editor/manifest/:userId/:bookId
 */
exports.getBookManifest = async (req, res) => {
  const { userId, bookId } = req.params;
  if (userId !== await resolveAuthoritativeUserId(req)) return res.status(403).json({ success: false, message: 'Forbidden' });
  const { folderName, bookName } = req.query;

  let manifestPath = null;
  const resolved = await resolveBookStoragePath({ userId, bookId, folderName, bookName });
  const directPath = path.join(resolved.bookDir, 'manifest.json');

  if (fs.existsSync(directPath)) {
    manifestPath = directPath;
  } else {
    const candidatePaths = [
      path.join(storageRoot, CLIENT_ASSETS_DIR, userId, 'books', DEFAULT_BOOKS_FOLDER, bookId, 'manifest.json'),
      path.join(storageRoot, CLIENT_ASSETS_DIR, userId, 'books', 'default', bookId, 'manifest.json'),
      path.join(storageRoot, CLIENT_ASSETS_DIR, userId, 'books', bookId, 'manifest.json'),
      path.join(storageRoot, userId, 'books', resolved.folderName, resolved.bookName, 'manifest.json'),
      path.join(storageRoot, userId, 'books', 'default', bookId, 'manifest.json'),
      path.join(storageRoot, userId, 'books', bookId, 'manifest.json')
    ];
    for (const cp of candidatePaths) {
      if (fs.existsSync(cp)) {
        manifestPath = cp;
        break;
      }
    }
  }

  if (!manifestPath || !fs.existsSync(manifestPath)) {
    return res.status(404).json({ success: false, message: 'Manifest not found' });
  }

  try {
    const raw = await fs.promises.readFile(manifestPath, 'utf8');
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Cache-Control', 'private, no-store');
    return res.send(raw);
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

/**
 * Direct Client-Edge Page Image Sync
 * Saves client-extracted WebP image directly to /storage/:userId/books/:folderName/:bookName/pages/webp_page/:pageNumber.webp
 * POST /api/customized-editor/upload-page-image
 */
exports.uploadPageImage = async (req, res) => {
  try {
    const file = req.file;
    if (!file) {
      return res.status(400).json({ success: false, message: 'No image file provided' });
    }
    const {
      bookId,
      pageNumber,
      width,
      height,
      folderName,
      bookName
    } = req.body;

    if (!bookId || !Number.isSafeInteger(Number(pageNumber)) || Number(pageNumber) < 1) {
      return res.status(400).json({ success: false, message: 'Missing bookId or pageNumber' });
    }

    const userId = await resolveAuthoritativeUserId(req);

    const { webpPagesDir, baseUrl } = await resolveBookStoragePath({
      userId,
      bookId,
      folderName,
      bookName
    });

    await fs.promises.mkdir(webpPagesDir, { recursive: true });

    const targetFile = path.join(webpPagesDir, `${pageNumber}.webp`);
    if (file.path) {
      try {
        await fs.promises.rename(file.path, targetFile);
      } catch (renameErr) {
        if (renameErr.code === 'EXDEV') {
          await fs.promises.copyFile(file.path, targetFile);
          await fs.promises.unlink(file.path).catch(() => {});
        } else {
          throw renameErr;
        }
      }
    } else if (file.buffer) {
      await fs.promises.writeFile(targetFile, file.buffer);
    }

    const webpUrl = `${baseUrl}${pageNumber}.webp`;
    return res.status(200).json({
      success: true,
      userId,
      url: webpUrl,
      imageUrl: webpUrl,
      pageNumber: Number(pageNumber),
      width: Number(width) || 210,
      height: Number(height) || 297
    });
  } catch (error) {
    console.error('[UploadPageImage] Error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Finalizes client edge extraction: writes manifest.json on disk inside the book directory
 * POST /api/customized-editor/finalize-edge-book
 */
exports.finalizeEdgeBook = async (req, res) => {
  try {
    const {
      bookId,
      totalPages,
      width = 210,
      height = 297,
      aspectRatio = 0.7071,
      folderName,
      bookName
    } = req.body;

    if (!bookId || !Number.isSafeInteger(Number(totalPages)) || Number(totalPages) < 1 || Number(totalPages) > 100000) {
      return res.status(400).json({ success: false, message: 'Missing bookId or totalPages' });
    }

    const userId = await resolveAuthoritativeUserId(req);

    const { folderName: resFolder, bookName: resBook, bookDir, webpPagesDir, baseUrl } = await resolveBookStoragePath({
      userId,
      bookId,
      folderName,
      bookName
    });

    await fs.promises.mkdir(bookDir, { recursive: true });
    await fs.promises.mkdir(webpPagesDir, { recursive: true });

    const total = Number(totalPages);
    const { enforcePageCountQuota } = require('../../../../shared/middlewares/entitlementGuard');
    const quota = await enforcePageCountQuota(req, total);
    if (!quota.allowed) return res.status(quota.status).json(quota.body);
    const pages = Array.from({ length: total }, (_, i) => ({
      pageNumber: i + 1,
      image: `${i + 1}.webp`,
      thumb: `${i + 1}.webp`,
      width: Number(width),
      height: Number(height),
      hasInteractive: false
    }));

    const manifest = {
      bookId,
      userId,
      folderName: resFolder,
      bookName: resBook,
      totalPages: total,
      width: Number(width),
      height: Number(height),
      aspectRatio: Number(aspectRatio),
      baseUrl,
      pages
    };

    await fs.promises.writeFile(
      path.join(bookDir, 'manifest.json'),
      JSON.stringify(manifest, null, 2)
    );

    return res.status(200).json({ success: true, manifest });
  } catch (error) {
    console.error('[FinalizeEdgeBook] Error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};


