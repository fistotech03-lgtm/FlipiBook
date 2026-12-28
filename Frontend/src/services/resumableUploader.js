/**
 * High-Scale Resumable Uploader & Extraction Monitor
 * - Pure Binary Streaming (application/octet-stream) + Multi-Replica Resume via IndexedDB & /upload-status
 * - CSRF-aware requests + single-flight 401 refresh retry
 * - Bounded jittered backoff polling & SSE reconnect recovery across server restarts
 */

import {
  ensureCsrfToken,
  isTrustedApiDestination,
  refreshSessionSingleFlight,
  apiFetch
} from '../utils/auth/tokenRefreshCoordinator';
import {
  buildFileSignature,
  saveUploadDraft,
  getResumableDraftForFile,
  clearUploadDraft,
  assertReselectedFileMatchesDraft
} from '../utils/storage/uploadResumeDb';

const CHUNK_SIZE = 2 * 1024 * 1024; // 2MB chunks

const jitterDelay = (baseMs) => {
  const jitter = 0.8 + Math.random() * 0.4;
  return Math.round(baseMs * jitter);
};

export async function uploadAndExtractDocument({
  file,
  bookId,
  userId = 'FLIPI0001',
  title,
  folderName = 'My flipibooks',
  bookName = null,
  backendUrl = '',
  onProgress,
  onInitialReady,
  onComplete,
  onError,
  signal = null
}) {
  if (signal?.aborted) {
    const err = new Error('Upload cancelled');
    err.name = 'AbortError';
    if (onError) onError(err);
    throw err;
  }

  const totalSize = file.size;
  const fileSignature = buildFileSignature(file);
  const resolvedBackend = backendUrl || import.meta.env.VITE_BACKEND_URL || '';
  const uploadEndpoint = `${resolvedBackend}/api/customized-editor/upload-chunk-binary`;
  const trustedUploadTarget = isTrustedApiDestination(uploadEndpoint, resolvedBackend);

  const activeXhrs = new Set();
  const onAbort = () => {
    activeXhrs.forEach((x) => {
      try { x.abort(); } catch (_) {}
    });
  };
  if (signal) {
    signal.addEventListener('abort', onAbort);
  }

  try {
    if (trustedUploadTarget) {
      await ensureCsrfToken(resolvedBackend);
    }

    // 1. Check IndexedDB for an existing matching resumable upload for THIS user & file signature
    let uploadId = `up_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
    let resolvedBookId = bookId || (Math.random().toString(36).substring(2, 10) + Math.random().toString(36).substring(2, 10));
    let clientJobId = `job_${uploadId.replace(/^up_/, '')}`;
    let confirmedChunkSet = new Set();
    let skipUploadToJobId = null;

    const existingDraft = await getResumableDraftForFile(userId, file);
    if (existingDraft?.uploadId) {
      try {
        const stRes = await apiFetch(
          `${resolvedBackend}/api/customized-editor/upload-status/${encodeURIComponent(existingDraft.uploadId)}`,
          { credentials: 'include' },
          { backendUrl: resolvedBackend }
        );
        if (stRes.ok) {
          const stData = await stRes.json();
          if (stData?.status === 'CANCELLED') {
            await clearUploadDraft(userId, fileSignature);
          } else {
            uploadId = existingDraft.uploadId;
            resolvedBookId = stData.bookId || existingDraft.bookId || resolvedBookId;
            clientJobId = existingDraft.jobId || clientJobId;
            if (Array.isArray(stData.receivedChunks)) {
              confirmedChunkSet = new Set(stData.receivedChunks.map(Number));
            }
            if (stData.extractionJobId) {
              skipUploadToJobId = stData.extractionJobId;
            }
          }
        } else if (stRes.status === 404) {
          await clearUploadDraft(userId, fileSignature);
        }
      } catch {
        // Server restarting temporarily: preserve draft uploadId so retries converge
        uploadId = existingDraft.uploadId;
        resolvedBookId = existingDraft.bookId || resolvedBookId;
        clientJobId = existingDraft.jobId || clientJobId;
      }
    }

    let jobId = skipUploadToJobId || clientJobId;
    const totalChunks = totalSize <= CHUNK_SIZE ? 1 : Math.ceil(totalSize / CHUNK_SIZE);

    if (!skipUploadToJobId) {
      await saveUploadDraft(userId, {
        uploadId,
        jobId: clientJobId,
        ownerId: userId,
        bookId: resolvedBookId,
        folderName: folderName || 'My flipibooks',
        bookName: bookName || title || file.name,
        title: title || file.name,
        fileName: file.name,
        fileSize: totalSize,
        lastModified: file.lastModified || 0,
        fileSignature,
        chunkSize: CHUNK_SIZE,
        totalChunks,
        confirmedParts: Array.from(confirmedChunkSet),
        status: 'UPLOADING'
      });

      const sendChunkXhr = async ({ blob, chunkIndex, chunkSizeBytes, onUploadProgress }) => {
        let authRetried = false;
        while (true) {
          const csrf = trustedUploadTarget ? await ensureCsrfToken(resolvedBackend) : '';
          try {
            return await new Promise((resolve, reject) => {
              if (signal?.aborted) {
                const err = new Error('Upload cancelled');
                err.name = 'AbortError';
                return reject(err);
              }
              const xhr = new XMLHttpRequest();
              activeXhrs.add(xhr);
              xhr.withCredentials = Boolean(trustedUploadTarget);
              xhr.timeout = 35000;
              xhr.open('POST', uploadEndpoint);
              xhr.setRequestHeader('Content-Type', 'application/octet-stream');
              if (trustedUploadTarget && csrf) {
                xhr.setRequestHeader('X-CSRF-Token', csrf);
              }
              xhr.setRequestHeader('X-Upload-Id', uploadId);
              xhr.setRequestHeader('X-Chunk-Index', String(chunkIndex));
              xhr.setRequestHeader('X-Total-Chunks', String(totalChunks));
              xhr.setRequestHeader('X-Chunk-Size', String(chunkSizeBytes));
              xhr.setRequestHeader('X-Total-Size', String(totalSize));
              xhr.setRequestHeader('X-File-Name', encodeURIComponent(file.name));
              xhr.setRequestHeader('X-User-Id', userId);
              xhr.setRequestHeader('X-Book-Id', resolvedBookId);
              xhr.setRequestHeader('X-Folder-Name', encodeURIComponent(folderName || 'My flipibooks'));
              xhr.setRequestHeader('X-Book-Name', encodeURIComponent(bookName || title || file.name));
              xhr.setRequestHeader('X-Title', encodeURIComponent(title || file.name));
              xhr.setRequestHeader('X-Job-Id', clientJobId);

              xhr.upload.onprogress = (evt) => {
                if (!signal?.aborted && onUploadProgress) onUploadProgress(evt);
              };

              xhr.onload = () => {
                activeXhrs.delete(xhr);
                if (signal?.aborted) {
                  const err = new Error('Upload cancelled');
                  err.name = 'AbortError';
                  return reject(err);
                }
                if (xhr.status >= 200 && xhr.status < 300) {
                  try {
                    resolve(JSON.parse(xhr.responseText));
                  } catch {
                    reject(new Error('Invalid upload response from server'));
                  }
                } else {
                  let errCode = null;
                  let errMsg = null;
                  try {
                    const parsed = JSON.parse(xhr.responseText);
                    errCode = parsed?.code || null;
                    errMsg = parsed?.message || null;
                  } catch {}
                  const err = new Error(errMsg || `Chunk ${chunkIndex + 1} upload failed with status ${xhr.status}`);
                  err.status = xhr.status;
                  err.code = errCode;
                  reject(err);
                }
              };

              xhr.ontimeout = () => {
                activeXhrs.delete(xhr);
                const err = new Error(`Chunk ${chunkIndex + 1} upload timed out after 35s`);
                err.isTransient = true;
                reject(err);
              };
              xhr.onerror = () => {
                activeXhrs.delete(xhr);
                if (signal?.aborted) {
                  const err = new Error('Upload cancelled');
                  err.name = 'AbortError';
                  return reject(err);
                }
                const err = new Error(`Network error on chunk ${chunkIndex + 1}`);
                err.isTransient = true;
                reject(err);
              };
              xhr.send(blob);
            });
          } catch (err) {
            if (
              !authRetried &&
              trustedUploadTarget &&
              err?.status === 401 &&
              (!err.code || err.code === 'TOKEN_EXPIRED' || err.code === 'AUTHENTICATION_REQUIRED' || err.code === 'INVALID_ACCESS_TOKEN')
            ) {
              authRetried = true;
              await refreshSessionSingleFlight(resolvedBackend);
              continue;
            }
            throw err;
          }
        }
      };

      if (totalSize <= CHUNK_SIZE) {
        const uploadResult = await sendChunkXhr({
          blob: file,
          chunkIndex: 0,
          chunkSizeBytes: totalSize,
          onUploadProgress: (evt) => {
            if (evt.lengthComputable && onProgress) {
              const rawPct = Math.round((evt.loaded / evt.total) * 100);
              onProgress({
                stage: 'uploading',
                engine: 'vps',
                percent: rawPct,
                loadedBytes: evt.loaded,
                totalBytes: evt.total,
                message: `Uploading document: ${(evt.loaded / (1024 * 1024)).toFixed(1)} MB / ${(evt.total / (1024 * 1024)).toFixed(1)} MB (${rawPct}%)`
              });
            }
          }
        });

        if (uploadResult?.jobId) jobId = uploadResult.jobId;
        if (uploadResult?.bookId) resolvedBookId = uploadResult.bookId;
      } else {
        const concurrency = Math.min(2, totalChunks);
        const chunkProgressBytes = new Array(totalChunks).fill(0);

        // Pre-seed already confirmed byte counts so resumed uploads continue from e.g. 300 MB / 500 MB
        for (const confirmedIdx of confirmedChunkSet) {
          if (confirmedIdx >= 0 && confirmedIdx < totalChunks) {
            const start = confirmedIdx * CHUNK_SIZE;
            const end = Math.min(start + CHUNK_SIZE, totalSize);
            chunkProgressBytes[confirmedIdx] = end - start;
          }
        }

        const updateAggregatedProgress = () => {
          const totalUploadedBytes = chunkProgressBytes.reduce((a, b) => a + b, 0);
          const overallRatio = Math.min(1, totalUploadedBytes / totalSize);
          const rawPct = Math.round(overallRatio * 100);
          if (onProgress) {
            onProgress({
              stage: 'uploading',
              engine: 'vps',
              percent: rawPct,
              loadedBytes: totalUploadedBytes,
              totalBytes: totalSize,
              message: `Uploading document: ${(totalUploadedBytes / (1024 * 1024)).toFixed(1)} MB / ${(totalSize / (1024 * 1024)).toFixed(1)} MB (${rawPct}%)`
            });
          }
        };

        if (confirmedChunkSet.size > 0) {
          updateAggregatedProgress();
        }

        const missingChunkIndices = [];
        for (let i = 0; i < totalChunks; i++) {
          if (!confirmedChunkSet.has(i)) {
            missingChunkIndices.push(i);
          }
        }

        const uploadSingleChunkWithRetry = async (chunkIndex, maxRetries = 4) => {
          let attempt = 0;
          while (attempt <= maxRetries) {
            try {
              const start = chunkIndex * CHUNK_SIZE;
              const end = Math.min(start + CHUNK_SIZE, totalSize);
              const chunkBlob = file.slice(start, end);
              const resData = await sendChunkXhr({
                blob: chunkBlob,
                chunkIndex,
                chunkSizeBytes: CHUNK_SIZE,
                onUploadProgress: (evt) => {
                  if (evt.lengthComputable) {
                    chunkProgressBytes[chunkIndex] = evt.loaded;
                    updateAggregatedProgress();
                  }
                }
              });
              chunkProgressBytes[chunkIndex] = chunkBlob.size;
              confirmedChunkSet.add(chunkIndex);
              updateAggregatedProgress();
              await saveUploadDraft(userId, {
                uploadId,
                jobId: resData?.jobId || clientJobId,
                ownerId: userId,
                bookId: resolvedBookId,
                folderName: folderName || 'My flipibooks',
                bookName: bookName || title || file.name,
                title: title || file.name,
                fileName: file.name,
                fileSize: totalSize,
                lastModified: file.lastModified || 0,
                fileSignature,
                chunkSize: CHUNK_SIZE,
                totalChunks,
                confirmedParts: Array.from(confirmedChunkSet),
                status: resData?.isComplete ? 'ASSEMBLED' : 'UPLOADING'
              });
              return resData;
            } catch (err) {
              if (err?.name === 'AbortError' || err?.status === 401 || err?.status === 403 || err?.status === 409) {
                throw err;
              }
              attempt++;
              if (attempt > maxRetries) throw err;
              if (onProgress) {
                onProgress({
                  stage: 'reconnecting',
                  engine: 'vps',
                  percent: Math.round((chunkProgressBytes.reduce((a, b) => a + b, 0) / totalSize) * 100),
                  message: 'Reconnecting…'
                });
              }
              await new Promise((r) => setTimeout(r, jitterDelay(Math.min(10000, 1000 * Math.pow(2, attempt - 1)))));
            }
          }
        };

        let queuePos = 0;
        let finalJobId = null;
        const runLane = async () => {
          while (queuePos < missingChunkIndices.length) {
            const chunkIdx = missingChunkIndices[queuePos++];
            const res = await uploadSingleChunkWithRetry(chunkIdx);
            if (res?.isComplete && res?.jobId) {
              finalJobId = res.jobId;
            }
          }
        };

        const lanes = Array.from({ length: Math.min(concurrency, Math.max(1, missingChunkIndices.length)) }, () => runLane());
        await Promise.all(lanes);
        if (finalJobId) jobId = finalJobId;
      }
    }

    if (!jobId) {
      throw new Error('Failed to retrieve accepted extraction Job ID from server');
    }

    await saveUploadDraft(userId, {
      uploadId,
      jobId,
      ownerId: userId,
      bookId: resolvedBookId,
      folderName: folderName || 'default',
      bookName: bookName || title || file.name,
      title: title || file.name,
      fileName: file.name,
      fileSize: totalSize,
      lastModified: file.lastModified || 0,
      fileSignature,
      chunkSize: CHUNK_SIZE,
      totalChunks,
      confirmedParts: Array.from({ length: totalChunks }, (_, i) => i),
      status: 'ACCEPTED'
    });

    if (onProgress) {
      onProgress({
        stage: 'extracting',
        engine: 'vps',
        percent: 0,
        current: 0,
        total: file._pageCount || 1,
        message: 'Upload complete! Processing document...'
      });
    }

    // 2. Durable SSE Stream + Bounded Backoff Jitter Reconciliation
    let pollTimer = null;
    let eventSource = null;
    let finished = false;
    let pollDelayMs = 1500;
    let sseReconnectTimer = null;

    const cleanup = () => {
      finished = true;
      if (pollTimer) {
        clearTimeout(pollTimer);
        pollTimer = null;
      }
      if (sseReconnectTimer) {
        clearTimeout(sseReconnectTimer);
        sseReconnectTimer = null;
      }
      if (eventSource) {
        try { eventSource.close(); } catch (_) {}
        eventSource = null;
      }
      if (signal) {
        signal.removeEventListener('abort', onMonitorAbort);
      }
    };

    const onMonitorAbort = () => {
      cleanup();
      apiFetch(
        `${resolvedBackend}/api/customized-editor/upload-cancel/${encodeURIComponent(uploadId)}`,
        { method: 'DELETE', credentials: 'include' },
        { backendUrl: resolvedBackend, retryOnAuth: false }
      ).catch(() => {});
      clearUploadDraft(userId, fileSignature).catch(() => {});
    };

    if (signal) {
      signal.addEventListener('abort', onMonitorAbort);
    }

    const handleJobUpdate = (job) => {
      if (!job || finished) return;

      const total = job.totalPages || file._pageCount || 1;
      const available = job.availablePages !== undefined && job.availablePages !== null ? job.availablePages : 0;
      const progressVal = job.progress || (total ? Math.round((available / total) * 100) : 0);

      if (onProgress) {
        onProgress({
          stage: 'extracting',
          engine: 'vps',
          percent: progressVal,
          current: available,
          total,
          message: `Extracting page ${available} of ${total}...`
        });
      }

      if (job.status === 'completed' || (total > 0 && available >= total && job.pages?.length >= total && job.manifest)) {
        cleanup();
        clearUploadDraft(userId, fileSignature).catch(() => {});
        if (onComplete) {
          onComplete({
            bookId: resolvedBookId,
            userId: job.userId || userId,
            totalPages: job.totalPages || job.manifest?.totalPages || total,
            initialPages: job.pages || job.manifest?.pages,
            width: job.width || job.manifest?.width,
            height: job.height || job.manifest?.height,
            aspectRatio: job.aspectRatio || job.manifest?.aspectRatio,
            manifest: job.manifest
          });
        }
      } else if (job.status === 'failed' || job.status === 'cancelled') {
        cleanup();
        clearUploadDraft(userId, fileSignature).catch(() => {});
        if (onError) onError(new Error(job.error || 'Server extraction failed'));
      }
    };

    const connectSse = () => {
      if (finished) return;
      try {
        if (eventSource) {
          try { eventSource.close(); } catch (_) {}
        }
        eventSource = new EventSource(`${resolvedBackend}/api/customized-editor/extract-stream/${encodeURIComponent(jobId)}`, {
          withCredentials: true
        });
        eventSource.onmessage = (event) => {
          pollDelayMs = 1500;
          try {
            handleJobUpdate(JSON.parse(event.data));
          } catch {}
        };
        eventSource.onerror = () => {
          if (finished) return;
          if (onProgress) {
            onProgress({ stage: 'reconnecting', engine: 'vps', message: 'Reconnecting…' });
          }
          try { eventSource.close(); } catch (_) {}
          sseReconnectTimer = setTimeout(connectSse, jitterDelay(3000));
        };
      } catch {}
    };

    connectSse();

    const schedulePoll = (delay) => {
      if (finished) return;
      pollTimer = setTimeout(async () => {
        if (finished) return;
        try {
          const res = await apiFetch(
            `${resolvedBackend}/api/customized-editor/job-status/${encodeURIComponent(jobId)}`,
            { credentials: 'include' },
            { backendUrl: resolvedBackend }
          );

          if (res.ok) {
            pollDelayMs = 1500;
            const data = await res.json();
            if (data.job) {
              handleJobUpdate(data.job);
            }
          } else if (res.status === 401 || res.status === 403) {
            cleanup();
            if (onError) onError(new Error('Session expired. Please sign in again to check upload status.'));
            return;
          } else if (res.status === 404) {
            cleanup();
            clearUploadDraft(userId, fileSignature).catch(() => {});
            if (onError) onError(new Error('Upload paused or expired. Select the same file to continue.'));
            return;
          } else if (res.status >= 500) {
            pollDelayMs = Math.min(15000, Math.round(pollDelayMs * 1.5));
            if (onProgress) {
              onProgress({ stage: 'reconnecting', engine: 'vps', message: 'Reconnecting…' });
            }
          }
        } catch {
          pollDelayMs = Math.min(15000, Math.round(pollDelayMs * 1.5));
          if (onProgress) {
            onProgress({ stage: 'reconnecting', engine: 'vps', message: 'Reconnecting…' });
          }
        }
        if (!finished) {
          schedulePoll(jitterDelay(pollDelayMs));
        }
      }, delay);
    };

    schedulePoll(1000);
  } catch (err) {
    if (err?.status === 403 || err?.name === 'AbortError') {
      await clearUploadDraft(userId, fileSignature).catch(() => {});
    }
    if (onError) onError(err);
    else throw err;
  }
}

export function extractDocumentViaServer(file, options = {}) {
  return new Promise((resolve, reject) => {
    let resolved = false;
    const handleReady = (data) => {
      if (resolved) return;
      resolved = true;
      resolve(data);
    };

    let resolvedUserId = options.userId;
    if (!resolvedUserId && typeof window !== 'undefined') {
      try {
        const raw = localStorage.getItem('user');
        if (raw) {
          const parsed = JSON.parse(raw);
          resolvedUserId = parsed.userID || parsed.userId || parsed.id;
        }
      } catch {}
    }

    uploadAndExtractDocument({
      file,
      bookId: options.bookId,
      userId: resolvedUserId || 'FLIPI0001',
      title: options.title,
      folderName: options.folderName || 'default',
      bookName: options.bookName || options.title || file.name,
      backendUrl: options.backendUrl || '',
      onProgress: options.onProgress,
      onInitialReady: options.onInitialReady,
      onComplete: handleReady,
      onError: (err) => {
        if (!resolved) {
          resolved = true;
          reject(err);
        }
      },
      signal: options.signal
    });
  });
}

export async function resumeUploadWithSelectedFile(file, options = {}) {
  await assertReselectedFileMatchesDraft(options.userId || 'FLIPI0001', file);
  return extractDocumentViaServer(file, options);
}
