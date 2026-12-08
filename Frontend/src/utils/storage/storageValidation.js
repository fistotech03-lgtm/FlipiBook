import flipbookApi from '../../api/flipbookApi';

const DEFAULT_FREE_STORAGE_BYTES = 100 * 1024 * 1024; // 100 MB (Bronze default)

/**
 * Format bytes into clean binary MB / GB display string (e.g. '100 MB', '500 MB', '1 GB', '5 GB', '25 GB', '70 GB')
 */
export const formatStorageSize = (bytes) => {
  if (!bytes || isNaN(bytes) || bytes <= 0) return '0 MB';
  const mb = bytes / (1024 * 1024);
  if (mb < 0.1) return '< 0.1 MB';
  if (mb >= 1024) {
    const gb = mb / 1024;
    return Number.isInteger(gb) ? `${gb} GB` : `${parseFloat(gb.toFixed(2))} GB`;
  }
  // Exact to two decimals (e.g. 29.96 MB); trailing zeros dropped (100 MB, 30.2 MB)
  return `${parseFloat(mb.toFixed(2))} MB`;
};

// Backwards-compatible export used across existing components
export const formatStorageMB = formatStorageSize;

/**
 * Validates actual storage space occupied on the server against the user's quota.
 * Always fetches the live up-to-date calculation from the backend when emailId is provided.
 *
 * @param {string} emailId - The user's email address
 * @param {number} incomingBytes - Total size of the file(s) being uploaded
 * @param {object} [fallbackStorage] - Cached storage object { used, total }
 * @param {'book' | 'media'} [storageType='book'] - Which independent storage pool to validate
 */
export const validateStorageBeforeUpload = async (
  emailId,
  incomingBytes = 0,
  fallbackStorage = null,
  storageType = 'book'
) => {
  let storage = fallbackStorage;
  let planName = 'Bronze';

  let isUnlimited = false;

  if (emailId && emailId !== 'No Email' && emailId !== 'guest@example.com') {
    try {
      const res = await flipbookApi.getStorageSettings();
      if (res?.data) {
        const data = res.data;
        planName = data.planName || planName;
        isUnlimited = storageType === 'book' && Boolean(data.isUnlimitedStorage);

        const bookStorage = {
          used: typeof data.usedStorage === 'number' ? data.usedStorage : 0,
          total: typeof data.maxStorage === 'number' ? data.maxStorage : DEFAULT_FREE_STORAGE_BYTES,
        };
        const mediaStorage = {
          used: typeof data.usedMediaStorage === 'number' ? data.usedMediaStorage : 0,
          total: typeof data.maxMediaStorage === 'number' ? data.maxMediaStorage : DEFAULT_FREE_STORAGE_BYTES,
        };

        storage = storageType === 'media' ? mediaStorage : bookStorage;
      }
    } catch (err) {
      console.warn('[StorageValidation] Could not fetch live storage, using fallback:', err);
    }
  }

  const effectiveUsed = storage && typeof storage.used === 'number' ? storage.used : 0;
  const effectiveTotal = storage && typeof storage.total === 'number' && storage.total >= 0
    ? storage.total
    : DEFAULT_FREE_STORAGE_BYTES;
  const available = isUnlimited ? Infinity : Math.max(0, effectiveTotal - effectiveUsed);
  const exceeds = isUnlimited ? false : (effectiveTotal <= 0 || effectiveUsed >= effectiveTotal || effectiveUsed + incomingBytes > effectiveTotal);
  const isFull = isUnlimited ? false : (effectiveTotal <= 0 || effectiveUsed >= effectiveTotal);
  const percent = isUnlimited ? 0 : (effectiveTotal > 0 ? Math.min(100, Math.round((effectiveUsed / effectiveTotal) * 100)) : 100);

  return {
    exceeds,
    isFull,
    isUnlimited,
    used: effectiveUsed,
    total: effectiveTotal,
    available,
    incomingBytes,
    percent,
    storageType,
    planName
  };
};
