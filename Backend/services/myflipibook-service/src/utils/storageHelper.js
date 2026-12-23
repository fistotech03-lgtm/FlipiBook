const fs = require('fs');
const path = require('path');

const CLIENT_ASSETS_DIR = 'clientAssets';
const DEFAULT_BOOKS_FOLDER = 'My flipibooks';

/**
 * Resolve root storage path:
 * 1. process.env.STORAGE_PATH (e.g. /app/storage in Docker)
 * 2. Fallback to local Backend/storage directory
 */
const getStorageRoot = () => {
  if (process.env.STORAGE_PATH) {
    return path.resolve(process.env.STORAGE_PATH);
  }
  const localDefault = path.resolve(__dirname, '../../../../storage');
  if (!fs.existsSync(localDefault)) {
    try {
      fs.mkdirSync(localDefault, { recursive: true });
    } catch (e) {}
  }
  return localDefault;
};

/**
 * Resolve canonical user books root: <storageRoot>/clientAssets/<userFolder>/books
 */
const getUserBooksRoot = (userFolder) => {
  return path.join(getStorageRoot(), CLIENT_ASSETS_DIR, String(userFolder), 'books');
};

/**
 * Recursively calculate directory size in bytes, safely ignoring hidden system files
 */
const getDirSize = (dirPath) => {
  let size = 0;
  try {
    if (!fs.existsSync(dirPath)) return 0;
    const entries = fs.readdirSync(dirPath, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.name === '.DS_Store' || entry.name === 'Thumbs.db' || entry.name.startsWith('._')) continue;
      const fullPath = path.join(dirPath, entry.name);
      if (entry.isDirectory()) {
        size += getDirSize(fullPath);
      } else {
        const stats = fs.statSync(fullPath);
        size += stats.size;
      }
    }
  } catch (err) {
    return 0;
  }
  return size;
};

/**
 * Safely parse size to integer bytes (supports numbers or strings like "36.8 MB", "500 KB", "1024")
 */
const parseSizeToBytes = (val) => {
  if (typeof val === 'number' && !isNaN(val)) return Math.max(0, Math.round(val));
  if (typeof val === 'string') {
    const trimmed = val.trim();
    const match = trimmed.match(/^([\d.]+)\s*(B|KB|MB|GB|TB)?$/i);
    if (match) {
      const num = parseFloat(match[1]);
      if (isNaN(num)) return 0;
      const unit = (match[2] || 'B').toUpperCase();
      const mult = { B: 1, KB: 1024, MB: 1024 * 1024, GB: 1024 * 1024 * 1024, TB: 1024 * 1024 * 1024 * 1024 };
      return Math.round(num * (mult[unit] || 1));
    }
  }
  return 0;
};

/**
 * Scan all media items in a gallery document to calculate total bytes
 */
const calculateGallerySize = (galleryDoc) => {
  if (!galleryDoc) return 0;
  let total = 0;

  const processItem = (item) => {
    if (!item) return;
    const size = parseSizeToBytes(item.size || item.fileSize || item.file_size || 0);
    total += size;
  };

  const scan = (obj) => {
    if (!obj || typeof obj !== 'object') return;
    if (Array.isArray(obj)) {
      for (const item of obj) {
        if (item && typeof item === 'object') {
          if (item.size !== undefined || item.fileSize !== undefined || item.url || item.filePath || item.originalName) {
            processItem(item);
          } else {
            scan(item);
          }
        }
      }
    } else {
      for (const key of Object.keys(obj)) {
        if (['_id', 'userObjectID', 'userID', '__v', 'createdAt', 'updatedAt'].includes(key)) continue;
        scan(obj[key]);
      }
    }
  };

  scan(galleryDoc.toObject ? galleryDoc.toObject() : galleryDoc);
  return total;
};

/**
 * Scan all flipbook asset items to calculate total bytes
 */
const calculateFlipbookAssetsSize = (assetDocs = []) => {
  if (!Array.isArray(assetDocs)) return 0;
  let total = 0;
  for (const doc of assetDocs) {
    if (!doc) continue;
    let hasGroupedAssets = false;
    if (doc.assets && typeof doc.assets === 'object') {
      const assets = doc.assets;
      ['images', 'video', 'gif', 'audio', 'threed', '3d', 'models'].forEach(type => {
        if (Array.isArray(assets[type])) {
          hasGroupedAssets = true;
          for (const item of assets[type]) {
            total += parseSizeToBytes(item?.size || item?.fileSize || 0);
          }
        }
      });
    }
    if (!hasGroupedAssets && (doc.assetType || doc.url || doc.fileName || doc.size || doc.fileSize)) {
      total += parseSizeToBytes(doc.size || doc.fileSize || 0);
    }
  }
  return total;
};

/**
 * Calculate user's separated storage usage in bytes:
 * - usedBookStorage: Flipbook main files, SVG pages, flipbookAssets, and non-gallery workspace files
 * - usedMediaStorage: User Gallery media assets (UserGallery + gallery disk directory) + the user's 3D editor models (ThreedModel)
 */
/**
 * The user's own 3D models (3D editor: created from a preset or uploaded) — ThreedModel records.
 * They belong to the Media Gallery quota (category '3d'). Size comes from the record,
 * falling back to the file on disk.
 */
const getUserThreedModels = async (emailId) => {
  if (!emailId) return [];
  try {
    const ThreedModel = require('../../../../shared/models/ThreedModel');
    const emails = Array.from(new Set([String(emailId), String(emailId).toLowerCase()]));
    const docs = await ThreedModel.find({
      $or: [{ userEmail: { $in: emails } }, { emailId: { $in: emails } }]
    })
      .select('modelId name displayName url size createdAt updatedAt')
      .lean();

    const storageRoot = getStorageRoot();
    const seen = new Set();
    const models = [];
    for (const m of docs) {
      const key = m.url || m.modelId;
      if (!key || seen.has(key)) continue;
      seen.add(key);
      let bytes = parseSizeToBytes(m.size || 0);
      if (!bytes && typeof m.url === 'string') {
        const rel = m.url.replace(/^https?:\/\/[^/]+/i, '').split(/[?#]/)[0].replace(/^\/?(storage|uploads)\//, '');
        try {
          const filePath = path.join(storageRoot, decodeURIComponent(rel));
          if (filePath.startsWith(storageRoot) && fs.existsSync(filePath)) bytes = fs.statSync(filePath).size;
        } catch (_) {}
      }
      models.push({ ...m, bytes });
    }
    return models;
  } catch (e) {
    console.warn('[Storage Helper] Warning querying 3D models:', e.message);
    return [];
  }
};

const calculateUserStorageBreakdown = async (userId, emailId, userBooks = [], userObjectId = null) => {
  try {
    const storageRoot = getStorageRoot();
    let totalDiskSize = 0;
    let galleryDiskSize = 0;
    const GALLERY_DIR_NAMES = ['gallery', 'Gallery', 'media-gallery', 'My Gallery'];

    // 1. Measure physical files on disk for this user, isolating gallery directories
    const userDirs = new Set([
      userId ? path.join(storageRoot, String(userId)) : null,
      userId ? path.join(storageRoot, 'flipbooks', String(userId)) : null,
      emailId ? path.join(storageRoot, emailId.replace(/[@.]/g, '_')) : null,
      emailId ? path.join(storageRoot, 'flipbooks', emailId.replace(/[@.]/g, '_')) : null,
      userObjectId ? path.join(storageRoot, String(userObjectId)) : null
    ]);

    let hasGalleryDirOnDisk = false;
    const seenUserDirs = new Set();
    const seenGalleryDirs = new Set();

    for (const dir of userDirs) {
      if (dir && fs.existsSync(dir)) {
        let realUserDir = dir;
        try { realUserDir = fs.realpathSync.native(dir); } catch (_) {}
        if (seenUserDirs.has(realUserDir)) continue;
        seenUserDirs.add(realUserDir);

        totalDiskSize += getDirSize(realUserDir);
        for (const gName of GALLERY_DIR_NAMES) {
          const gPath = path.join(realUserDir, gName);
          if (fs.existsSync(gPath)) {
            let realGPath = gPath;
            try { realGPath = fs.realpathSync.native(gPath); } catch (_) {}
            if (seenGalleryDirs.has(realGPath)) continue;
            seenGalleryDirs.add(realGPath);

            hasGalleryDirOnDisk = true;
            galleryDiskSize += getDirSize(realGPath);
          }
        }
      }
    }
    const bookDiskSize = Math.max(0, totalDiskSize - galleryDiskSize);

    // 2. Calculate Total Flipbooks & Pages Size from DB
    let booksSize = 0;
    if (Array.isArray(userBooks)) {
      for (const book of userBooks) {
        const pagesSum = Array.isArray(book.pages)
          ? book.pages.reduce((acc, p) => acc + parseSizeToBytes(p?.size), 0)
          : 0;
        const mainFileSize = parseSizeToBytes(book.fileSize || book.size || book.sizeBytes);
        booksSize += Math.max(mainFileSize, pagesSum);
      }
    }

    // 3. Calculate Flipbook Resources (FlipbookAsset + InteractionThreedModel)
    let flipbookAssetsSize = 0;
    try {
      const FlipbookAsset = require('../../../../shared/models/FlipbookAsset');
      const InteractionThreedModel = require('../../../../shared/models/InteractionThreedModel');
      const bookVIds = Array.isArray(userBooks)
        ? userBooks.map((b) => String(b.v_id || b.book_v_id || '')).filter(Boolean)
        : [];

      const assetConds = [];
      if (userObjectId) assetConds.push({ userObjectID: userObjectId });
      if (userId) assetConds.push({ userID: String(userId) });
      if (emailId) assetConds.push({ userEmail: String(emailId).toLowerCase() });
      if (bookVIds.length > 0) {
        assetConds.push({ flipbook_v_id: { $in: bookVIds } });
        assetConds.push({ book_v_id: { $in: bookVIds } });
      }

      const counted3DModelsByBook = new Map();
      if (assetConds.length > 0) {
        const assets = await FlipbookAsset.find({ $or: assetConds }).lean();
        const activeBookSet = new Set(bookVIds);
        const filteredAssets = bookVIds.length > 0
          ? assets.filter((doc) => {
              const bId = String(doc.flipbook_v_id || doc.book_v_id || doc.v_id || '');
              return !bId || activeBookSet.has(bId);
            })
          : assets;

        flipbookAssetsSize = calculateFlipbookAssetsSize(filteredAssets);

        for (const doc of filteredAssets) {
          const bId = String(doc.flipbook_v_id || doc.book_v_id || doc.v_id || '');
          if (!bId) continue;
          if (doc.assetType === '3D_Model' || /\.glb$|\.gltf$/i.test(String(doc.fileName || doc.url || ''))) {
            if (!counted3DModelsByBook.has(bId)) counted3DModelsByBook.set(bId, new Set());
            if (doc.fileName) counted3DModelsByBook.get(bId).add(String(doc.fileName));
            if (doc.url) counted3DModelsByBook.get(bId).add(String(doc.url));
          }
        }
      }

      if (bookVIds.length > 0) {
        const interactionModels = await InteractionThreedModel.find({
          flipbook_v_id: { $in: bookVIds }
        })
          .select('flipbook_v_id fileName url size')
          .lean()
          .catch(() => []);

        for (const im of interactionModels) {
          const bId = String(im.flipbook_v_id || '');
          if (!bId) continue;
          const seen3d = counted3DModelsByBook.get(bId);
          if (seen3d && ((im.fileName && seen3d.has(String(im.fileName))) || (im.url && seen3d.has(String(im.url))))) {
            continue;
          }
          flipbookAssetsSize += parseSizeToBytes(im.size || 0);
        }
      }
    } catch (e) {
      console.warn('[Storage Helper] Warning querying flipbookAssets:', e.message);
    }

    // 4. Calculate User Gallery Usages (userGallery)
    let gallerySize = 0;
    try {
      const UserGallery = require('../../../../shared/models/UserGallery');
      const galleryConds = [];
      if (userObjectId) galleryConds.push({ userObjectID: userObjectId });
      if (userId) galleryConds.push({ userID: String(userId) });
      if (galleryConds.length > 0) {
        const galleries = await UserGallery.find({ $or: galleryConds }).lean();
        for (const g of galleries) {
          gallerySize += calculateGallerySize(g);
        }
      }
    } catch (e) {
      console.warn('[Storage Helper] Warning querying userGallery:', e.message);
    }

    // Use active DB book + embedded asset sizes so orphaned/duplicate files on disk don't inflate quota
    const dbBookTotal = booksSize + flipbookAssetsSize;
    const usedBookStorage = dbBookTotal > 0 ? dbBookTotal : (Array.isArray(userBooks) && userBooks.length > 0 ? bookDiskSize : 0);
    const threedModels = await getUserThreedModels(emailId);
    const threedModelsSize = threedModels.reduce((acc, m) => acc + m.bytes, 0);
    const usedMediaStorage =
      (hasGalleryDirOnDisk ? galleryDiskSize : Math.max(galleryDiskSize, gallerySize)) + threedModelsSize;

    return { usedBookStorage, usedMediaStorage };
  } catch (err) {
    console.error('[Storage Helper] Error calculating storage:', err);
    return { usedBookStorage: 0, usedMediaStorage: 0 };
  }
};

const calculateUserStorage = async (userId, emailId, userBooks = [], userObjectId = null) => {
  const { usedBookStorage } = await calculateUserStorageBreakdown(userId, emailId, userBooks, userObjectId);
  return usedBookStorage;
};

/**
 * Delete a user's book directory from disk
 */
const deleteBookStorage = (userId, emailId, folderName, bookName, book = null) => {
  // Execute non-blocking in background so API caller never waits on disk I/O
  setImmediate(async () => {
    try {
      const storageRoot = getStorageRoot();
      const userFolders = [
        book?.userID,
        book?.userId ? String(book.userId) : null,
        userId ? String(userId) : null,
        emailId ? emailId.replace(/[@.]/g, '_') : null,
        book?.userEmail ? book.userEmail.replace(/[@.]/g, '_') : null
      ].filter(Boolean);

      const targetFolders = [
        folderName,
        DEFAULT_BOOKS_FOLDER,
        'default',
        ...(book && Array.isArray(book.folderName) ? book.folderName : (book?.folderName ? [book.folderName] : []))
      ].filter(Boolean);

      const bookNames = [
        bookName,
        book?.flipbookName,
        book ? `${book.flipbookName}_${book.v_id}` : null,
        book?.v_id
      ].filter(Boolean);

      const dirsToDelete = new Set();

      userFolders.forEach(uf => {
        targetFolders.forEach(tf => {
          bookNames.forEach(bn => {
            dirsToDelete.add(path.join(storageRoot, CLIENT_ASSETS_DIR, uf, 'books', tf, bn));
            dirsToDelete.add(path.join(storageRoot, uf, 'books', tf, bn));
            dirsToDelete.add(path.join(storageRoot, uf, tf, bn));
            dirsToDelete.add(path.join(storageRoot, 'flipbooks', uf, tf, bn));
          });
        });
        // Also inspect subdirectories in books directly (canonical clientAssets + legacy root)
        [path.join(storageRoot, CLIENT_ASSETS_DIR, uf, 'books'), path.join(storageRoot, uf, 'books')].forEach(userSubDir => {
          if (fs.existsSync(userSubDir)) {
            try {
              const subdirs = fs.readdirSync(userSubDir);
              subdirs.forEach(sd => {
                bookNames.forEach(bn => {
                  dirsToDelete.add(path.join(userSubDir, sd, bn));
                });
              });
            } catch (e) {}
          }
        });
      });

      for (const d of dirsToDelete) {
        if (fs.existsSync(d)) {
          console.log(`[Storage Helper] Deleting disk folder: ${d}`);
          await fs.promises.rm(d, { recursive: true, force: true }).catch(() => {});
        }
      }
    } catch (err) {
      console.warn('[Storage Helper] Warning deleting book directory:', err.message);
    }
  });
};

/**
 * Delete a user's folder directory from disk
 */
const deleteFolderStorage = (userId, emailId, folderName) => {
  // Execute non-blocking in background so API caller never waits on disk I/O
  setImmediate(async () => {
    try {
      const storageRoot = getStorageRoot();
      const dirs = [];
      if (userId) {
        dirs.push(
          path.join(storageRoot, CLIENT_ASSETS_DIR, String(userId), 'books', folderName),
          path.join(storageRoot, String(userId), 'books', folderName),
          path.join(storageRoot, String(userId), folderName),
          path.join(storageRoot, 'flipbooks', String(userId), folderName)
        );
      }
      if (emailId) {
        const sanitizedEmail = emailId.replace(/[@.]/g, '_');
        dirs.push(
          path.join(storageRoot, CLIENT_ASSETS_DIR, sanitizedEmail, 'books', folderName),
          path.join(storageRoot, sanitizedEmail, 'books', folderName),
          path.join(storageRoot, sanitizedEmail, folderName),
          path.join(storageRoot, 'flipbooks', sanitizedEmail, folderName)
        );
      }
      for (const d of dirs) {
        if (fs.existsSync(d)) {
          await fs.promises.rm(d, { recursive: true, force: true }).catch(() => {});
        }
      }
    } catch (err) {
      console.warn('[Storage Helper] Warning deleting folder directory:', err.message);
    }
  });
};

/**
 * Initialize subfolders for a specific flipbook directory on disk:
 * - assets/audio
 * - assets/download
 * - assets/gif
 * - assets/Image
 * - assets/video
 * - transparentSheet
 * - pages
 */
const initFlipbookStorage = (bookDir) => {
  try {
    if (!fs.existsSync(bookDir)) {
      fs.mkdirSync(bookDir, { recursive: true });
    }

    const assetsDir = path.join(bookDir, 'assets');
    const assetSubdirs = ['audio', 'download', 'gif', 'Image', 'video', '3D_Model'];
    assetSubdirs.forEach((sub) => {
      const p = path.join(assetsDir, sub);
      if (!fs.existsSync(p)) fs.mkdirSync(p, { recursive: true });
    });

    const transparentSheetDir = path.join(bookDir, 'transparentSheet');
    if (!fs.existsSync(transparentSheetDir)) {
      fs.mkdirSync(transparentSheetDir, { recursive: true });
    }

    const pagesDir = path.join(bookDir, 'pages');
    if (!fs.existsSync(pagesDir)) {
      fs.mkdirSync(pagesDir, { recursive: true });
    }

    const webpPagesDir = path.join(pagesDir, 'webp_page');
    if (!fs.existsSync(webpPagesDir)) {
      fs.mkdirSync(webpPagesDir, { recursive: true });
    }

    const popPagesDir = path.join(pagesDir, 'pop');
    if (!fs.existsSync(popPagesDir)) {
      fs.mkdirSync(popPagesDir, { recursive: true });
    }

    return { bookDir, assetsDir, customAssetsDir: transparentSheetDir, transparentSheetDir, pagesDir, webpPagesDir, popPagesDir };
  } catch (err) {
    console.error('[Storage Helper] Error initializing flipbook storage:', err.message);
    return null;
  }
};

const WORKSPACE_FOLDERS = [
  'gallery',
  'gallery/images',
  'gallery/videos',
  'gallery/gifs',
  'gallery/3dGallery',
  'gallery/3dGallery/models',
  'gallery/3dGallery/texture',
  'gallery/3dGallery/snapshot',
  'books',
  'userdetails',
  'userdetails/profile',
  'userdetails/company_logo'
];

const ensureDirPerms = (p) => {
  if (!fs.existsSync(p)) {
    try { fs.mkdirSync(p, { recursive: true, mode: 0o777 }); } catch (e) {}
  }
  try { fs.chmodSync(p, 0o777); } catch (e) {}
};

/**
 * Ensure user's physical workspace folders exist on disk for both customUserId and email
 */
const ensureUserWorkspace = (userId, emailId, folderName = null) => {
  try {
    const storageRoot = getStorageRoot();
    ensureDirPerms(storageRoot);

    const dirName = userId ? String(userId) : (emailId ? emailId.trim().toLowerCase().replace(/[@.]/g, '_') : null);
    if (!dirName) return null;

    const userDir = path.join(storageRoot, 'clientAssets', dirName);
    ensureDirPerms(userDir);

    for (const wf of WORKSPACE_FOLDERS) {
      const fp = path.join(userDir, wf);
      ensureDirPerms(fp);
    }

    const defaultBooks = path.join(userDir, 'books', DEFAULT_BOOKS_FOLDER);
    if (!folderName || folderName === DEFAULT_BOOKS_FOLDER) {
      ensureDirPerms(defaultBooks);
    }

    if (folderName) {
      const customF = path.join(userDir, 'books', folderName);
      ensureDirPerms(customF);
    }

    // Clean up any legacy books/fol_* or books/default directories and merge books into books/My flipibooks
    const booksDir = path.join(userDir, 'books');
    if (fs.existsSync(booksDir)) {
      try {
        const subdirs = fs.readdirSync(booksDir);
        for (const sd of subdirs) {
          if (sd.startsWith('fol_') || sd === 'default') {
            const strayFolPath = path.join(booksDir, sd);
            if (fs.statSync(strayFolPath).isDirectory()) {
              const bookItems = fs.readdirSync(strayFolPath);
              for (const b of bookItems) {
                if (b === '.DS_Store') continue;
                const srcBook = path.join(strayFolPath, b);
                const destBook = path.join(defaultBooks, b);
                if (!fs.existsSync(destBook)) {
                  fs.renameSync(srcBook, destBook);
                }
              }
              try {
                fs.rmSync(strayFolPath, { recursive: true, force: true });
              } catch (_) {}
            }
          }
        }
      } catch (_) {}
    }

    return userDir;
  } catch (err) {
    console.error('[Storage Helper] Error ensuring user workspace:', err.message);
    return null;
  }
};

module.exports = {
  CLIENT_ASSETS_DIR,
  DEFAULT_BOOKS_FOLDER,
  getStorageRoot,
  getUserBooksRoot,
  getDirSize,
  parseSizeToBytes,
  calculateGallerySize,
  calculateFlipbookAssetsSize,
  calculateUserStorage,
  calculateUserStorageBreakdown,
  getUserThreedModels,
  deleteBookStorage,
  deleteFolderStorage,
  initFlipbookStorage,
  ensureUserWorkspace
};
