/**
 * adminDeviceStorage.js
 * Stores and retrieves the Admin Portal device ID in local IndexedDB
 * so returning logins reuse the same deviceId for AdminLog tracking.
 */

const DB_NAME = 'flipibook_admin_db';
const DB_VERSION = 2;
const STORE_NAME = 'admin_device';
const DEVICE_RECORD_KEY = 'admin_device_id';

let cachedDeviceId = null;

const detectBrowserSlug = () => {
  if (typeof navigator === 'undefined') return 'browser';
  const ua = navigator.userAgent.toLowerCase();
  if (/edg\//.test(ua)) return 'edge';
  if (/opr\/|opera/.test(ua)) return 'opera';
  if (/chrome|crios/.test(ua)) return 'chrome';
  if (/firefox|fxios/.test(ua)) return 'firefox';
  if (/safari/.test(ua) && !/chrome|crios/.test(ua)) return 'safari';
  return 'device';
};

export const detectAdminDeviceMeta = () => {
  let browser = 'Unknown Browser';
  let operatingSystem = 'Unknown OS';
  let deviceType = 'desktop';

  if (typeof navigator !== 'undefined') {
    const ua = navigator.userAgent.toLowerCase();

    if (/windows nt 10\.0/.test(ua)) operatingSystem = 'Windows 11/10';
    else if (/windows/.test(ua)) operatingSystem = 'Windows';
    else if (/macintosh|mac os x/.test(ua)) operatingSystem = 'macOS';
    else if (/android/.test(ua)) operatingSystem = 'Android';
    else if (/linux/.test(ua)) operatingSystem = 'Linux';

    if (/edg\//.test(ua)) browser = 'Edge';
    else if (/opr\/|opera/.test(ua)) browser = 'Opera';
    else if (/chrome|crios/.test(ua)) browser = 'Chrome';
    else if (/firefox|fxios/.test(ua)) browser = 'Firefox';
    else if (/safari/.test(ua) && !/chrome|crios/.test(ua)) browser = 'Safari';

    if (/mobile|iphone|ipod|android.*mobile/.test(ua)) deviceType = 'mobile';
    else if (/ipad|tablet|android(?!.*mobile)/.test(ua)) deviceType = 'tablet';
  }

  return { browser, operatingSystem, deviceType };
};

export const generateAdminDeviceId = () => {
  const slug = detectBrowserSlug();
  try {
    if (typeof crypto !== 'undefined') {
      if (typeof crypto.randomUUID === 'function') {
        return `dev_${slug}_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
      }
      if (typeof crypto.getRandomValues === 'function') {
        const bytes = new Uint8Array(8);
        crypto.getRandomValues(bytes);
        const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
        return `dev_${slug}_${hex}`;
      }
    }
  } catch {}

  const fallback = Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-6);
  return `dev_${slug}_${fallback}`;
};

const openAdminDeviceDb = () =>
  new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !window.indexedDB) {
      reject(new Error('IndexedDB is not supported in this environment'));
      return;
    }

    const request = window.indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = event.target.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };

    request.onsuccess = (event) => resolve(event.target.result);
    request.onerror = (event) => reject(event.target.error || new Error('Failed to open IndexedDB'));
  });

/**
 * Read the full device record stored in IndexedDB, or null if none exists.
 */
export const getStoredAdminDeviceRecord = async () => {
  let db;
  try {
    db = await openAdminDeviceDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(DEVICE_RECORD_KEY);

      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  } finally {
    if (db) db.close();
  }
};

/**
 * Read the persisted admin deviceId from IndexedDB.
 */
export const getStoredAdminDeviceId = async ({ forceRefresh = false } = {}) => {
  if (!forceRefresh && cachedDeviceId) return cachedDeviceId;

  const record = await getStoredAdminDeviceRecord();
  const deviceId = typeof record?.deviceId === 'string' ? record.deviceId.trim() : '';
  if (deviceId) {
    cachedDeviceId = deviceId;
    return deviceId;
  }
  if (forceRefresh) {
    cachedDeviceId = null;
  }
  return null;
};

/**
 * Persist or update the admin deviceId in IndexedDB.
 */
export const saveAdminDeviceId = async (deviceId) => {
  const cleanId = String(deviceId || '').trim();
  if (!cleanId) return null;

  cachedDeviceId = cleanId;
  const now = new Date().toISOString();
  const meta = detectAdminDeviceMeta();

  let db;
  try {
    const existing = await getStoredAdminDeviceRecord();
    db = await openAdminDeviceDb();

    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const record = {
        id: DEVICE_RECORD_KEY,
        deviceId: cleanId,
        ...meta,
        createdAt: existing?.deviceId === cleanId && existing?.createdAt ? existing.createdAt : now,
        updatedAt: now,
        lastLoginAt: now
      };
      const req = store.put(record);

      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch (err) {
    console.warn('[adminDeviceStorage] Failed to persist deviceId in IndexedDB:', err);
  } finally {
    if (db) db.close();
  }

  return cleanId;
};

export const getCachedAdminDeviceId = () => cachedDeviceId;
