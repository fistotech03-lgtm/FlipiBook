/**
 * decodeDataUriToBlob — Phase 7: turn a data: URI into a Blob without blocking the main thread.
 *
 * Base64 decoding of multi-MB images (atob + per-byte loop) used to run on the main thread during
 * save, freezing the editor. It now runs in a Web Worker and the bytes come back as a transferred
 * ArrayBuffer. Falls back to the same decode on the main thread if workers are unavailable.
 */

const decodeOnMainThread = (dataUri) => {
  const commaIdx = dataUri.indexOf(',');
  if (commaIdx === -1) throw new Error('Invalid data URI');
  const header = dataUri.substring(0, commaIdx);
  const mime = header.split(';')[0].replace(/^data:/i, '').trim() || 'image/png';
  if (/;base64/i.test(header)) {
    const bin = atob(dataUri.substring(commaIdx + 1).replace(/\s+/g, ''));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type: mime });
  }
  const raw = dataUri.substring(commaIdx + 1);
  let text;
  try { text = decodeURIComponent(raw); } catch { text = decodeURI(raw); }
  return new Blob([text], { type: mime });
};

let worker = null;
let workerFailed = false;
let nextId = 1;
const waiting = new Map(); // id -> { resolve, reject }

const getWorker = () => {
  if (workerFailed || typeof Worker === 'undefined') return null;
  if (worker) return worker;
  try {
    worker = new Worker(new URL('./dataUriWorker.js', import.meta.url), { type: 'module' });
    worker.onmessage = (e) => {
      const { id, buffer, mime, error } = e.data || {};
      const w = waiting.get(id);
      if (!w) return;
      waiting.delete(id);
      if (error) w.reject(new Error(error));
      else w.resolve(new Blob([buffer], { type: mime }));
    };
    worker.onerror = () => {
      // Worker crashed / blocked by CSP: fail over to main-thread decoding for everything pending
      workerFailed = true;
      try { worker.terminate(); } catch { /* ignore */ }
      worker = null;
      waiting.forEach((w) => w.fallback());
      waiting.clear();
    };
    return worker;
  } catch {
    workerFailed = true;
    return null;
  }
};

export const decodeDataUriToBlob = (dataUri) => {
  if (typeof dataUri !== 'string' || !dataUri.startsWith('data:')) {
    return Promise.reject(new Error('Not a data URI'));
  }
  const w = getWorker();
  if (!w) {
    try { return Promise.resolve(decodeOnMainThread(dataUri)); } catch (err) { return Promise.reject(err); }
  }
  return new Promise((resolve, reject) => {
    const id = nextId++;
    const fallback = () => {
      try { resolve(decodeOnMainThread(dataUri)); } catch (err) { reject(err); }
    };
    waiting.set(id, { resolve, reject, fallback });
    try {
      w.postMessage({ id, dataUri });
    } catch {
      waiting.delete(id);
      fallback();
    }
  });
};
