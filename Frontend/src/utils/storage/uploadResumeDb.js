/**
 * Per-user IndexedDB persistence for resumable chunked uploads.
 * Prevents mixing drafts across different accounts and verifies file identity before resume.
 */

const UPLOAD_DB_NAME = 'FlipibookUploadDrafts';
const UPLOAD_STORE_NAME = 'drafts';
const DRAFT_TTL_MS = 24 * 60 * 60 * 1000;

const openUploadDb = () => {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      return reject(new Error('IndexedDB unavailable'));
    }
    const req = indexedDB.open(UPLOAD_DB_NAME, 1);
    req.onupgradeneeded = (evt) => {
      const db = evt.target.result;
      if (!db.objectStoreNames.contains(UPLOAD_STORE_NAME)) {
        const store = db.createObjectStore(UPLOAD_STORE_NAME, { keyPath: 'storageKey' });
        store.createIndex('ownerId', 'ownerId', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed opening UploadDrafts DB'));
  });
};

export const buildFileSignature = (file) => {
  if (!file) return '';
  return `${file.name}::${file.size}::${file.lastModified || 0}`;
};

const draftStorageKey = (ownerId, fileSignature) => `${String(ownerId || 'anon')}::${fileSignature}`;

export async function saveUploadDraft(ownerId, draft) {
  if (!ownerId || !draft?.fileSignature) return;
  const db = await openUploadDb().catch(() => null);
  if (!db) return;

  const storageKey = draftStorageKey(ownerId, draft.fileSignature);
  const now = Date.now();
  const record = {
    ...draft,
    storageKey,
    ownerId: String(ownerId),
    confirmedParts: Array.isArray(draft.confirmedParts) ? Array.from(new Set(draft.confirmedParts)).sort((a, b) => a - b) : [],
    updatedAt: now,
    expiresAt: draft.expiresAt || (now + DRAFT_TTL_MS)
  };

  return new Promise((resolve) => {
    try {
      const tx = db.transaction([UPLOAD_STORE_NAME], 'readwrite');
      tx.objectStore(UPLOAD_STORE_NAME).put(record);
      tx.oncomplete = () => resolve(record);
      tx.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function getResumableDraftForFile(ownerId, file) {
  const sig = buildFileSignature(file);
  if (!ownerId || !sig) return null;
  const db = await openUploadDb().catch(() => null);
  if (!db) return null;

  const storageKey = draftStorageKey(ownerId, sig);
  return new Promise((resolve) => {
    try {
      const tx = db.transaction([UPLOAD_STORE_NAME], 'readwrite');
      const store = tx.objectStore(UPLOAD_STORE_NAME);
      const req = store.get(storageKey);
      req.onsuccess = () => {
        const rec = req.result;
        if (!rec) return resolve(null);
        if (rec.expiresAt && rec.expiresAt <= Date.now()) {
          store.delete(storageKey);
          return resolve(null);
        }
        if (String(rec.ownerId) !== String(ownerId) || rec.fileSignature !== sig) {
          return resolve(null);
        }
        resolve(rec);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function getLatestUploadDraftForUser(ownerId) {
  if (!ownerId) return null;
  const db = await openUploadDb().catch(() => null);
  if (!db) return null;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction([UPLOAD_STORE_NAME], 'readwrite');
      const store = tx.objectStore(UPLOAD_STORE_NAME);
      const idx = store.index('ownerId');
      const req = idx.getAll(String(ownerId));
      req.onsuccess = () => {
        const all = Array.isArray(req.result) ? req.result : [];
        const now = Date.now();
        let latest = null;
        for (const rec of all) {
          if (rec.expiresAt && rec.expiresAt <= now) {
            store.delete(rec.storageKey);
            continue;
          }
          if (!latest || (rec.updatedAt || 0) > (latest.updatedAt || 0)) {
            latest = rec;
          }
        }
        resolve(latest);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function clearUploadDraft(ownerId, fileSignature) {
  if (!ownerId || !fileSignature) return;
  const db = await openUploadDb().catch(() => null);
  if (!db) return;

  const storageKey = draftStorageKey(ownerId, fileSignature);
  return new Promise((resolve) => {
    try {
      const tx = db.transaction([UPLOAD_STORE_NAME], 'readwrite');
      tx.objectStore(UPLOAD_STORE_NAME).delete(storageKey);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function assertReselectedFileMatchesDraft(ownerId, file) {
  const latest = await getLatestUploadDraftForUser(ownerId);
  if (!latest) return null;
  const sig = buildFileSignature(file);
  if (latest.fileSignature !== sig) {
    throw new Error(
      `Selected file "${file.name}" does not match the paused upload "${latest.fileName}". Select the exact same file to continue.`
    );
  }
  return latest;
}
