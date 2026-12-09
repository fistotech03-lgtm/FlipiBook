const fs = require('fs');
const path = require('path');

const storageRoot = process.env.STORAGE_PATH
  ? path.resolve(process.env.STORAGE_PATH)
  : path.resolve(__dirname, '../../../../storage');

const designerStorageRoot = path.join(storageRoot, 'designer_templates');

const ASSET_SUBFOLDERS = Object.freeze([
  'Image',
  'gif',
  'video',
  'audio',
  'download'
]);

const RESERVED_TOP_FOLDERS = new Set([
  'templates',
  '3d_assets',
  'temp_uploads',
  'temp_chunks'
]);

const ensureDir = (dirPath) => {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
};

ensureDir(storageRoot);

const sanitizeSegment = (raw, fallback = 'default') => {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '');
  return cleaned || fallback;
};

const sanitizeBookFolderName = (raw, fallback = 'Untitled_Template') => {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9 _()-]/g, '')
    .replace(/\.+/g, '')
    .trim();
  return cleaned || fallback;
};

/**
 * Build storagePath relative to `Backend/storage` matching Frontend:
 *   <userId>/books/default/<Template Title>
 */
const buildDesignerStorageRelPath = (userId, titleOrFallback) => {
  const userSeg = sanitizeSegment(userId, 'ADMIN');
  const tplSeg = sanitizeBookFolderName(titleOrFallback, 'Untitled_Template');
  return `${userSeg}/books/default/${tplSeg}`;
};

/**
 * Allocate a collision-free storagePath under `<userId>/books/default/<Template Title>`
 * (appending ` (1)`, ` (2)`, ... like Frontend if the folder or DB storagePath already exists).
 */
const allocateDesignerStorageRelPath = (userId, titleOrFallback, existingRelPaths = []) => {
  const userSeg = sanitizeSegment(userId, 'ADMIN');
  const baseName = sanitizeBookFolderName(titleOrFallback, 'Untitled_Template');
  const existingSet = new Set(
    (Array.isArray(existingRelPaths) ? existingRelPaths : [])
      .filter(Boolean)
      .map((p) => String(p).replace(/\\/g, '/').replace(/^\/+/, '').toLowerCase())
  );

  for (let i = 0; i < 500; i++) {
    const candidateName = i === 0 ? baseName : `${baseName} (${i})`;
    const relPath = `${userSeg}/books/default/${candidateName}`;
    const absPath = path.resolve(storageRoot, relPath);
    if (!existingSet.has(relPath.toLowerCase()) && !fs.existsSync(absPath)) {
      return relPath;
    }
  }

  return `${userSeg}/books/default/${baseName}_${Date.now()}`;
};

/**
 * Resolve full absolute path inside `Backend/storage` safely,
 * blocking reserved Frontend / system top-level directories.
 */
const resolveDesignerAbsPath = (relStoragePath) => {
  const normalized = String(relStoragePath || '')
    .replace(/\\/g, '/')
    .replace(/^\/+/, '');
  const parts = normalized.split('/').filter(Boolean);
  if (parts.length < 2 || parts.some((p) => p === '.' || p === '..')) {
    throw new Error('Invalid designer template storage path');
  }

  const topSeg = parts[0].toLowerCase();
  if (RESERVED_TOP_FOLDERS.has(topSeg) || /^flipi\d+/i.test(topSeg)) {
    throw new Error('Access to reserved frontend storage directory is not allowed');
  }

  const abs = path.resolve(storageRoot, normalized);
  if (!abs.startsWith(storageRoot + path.sep)) {
    throw new Error('Invalid designer template storage path');
  }
  return abs;
};

/**
 * Resolve existing or default storagePath for a DesignerTemplate document.
 */
const resolveTemplateStorageRelPath = (doc, fallbackUserId = 'ADMIN') => {
  if (doc?.storagePath && String(doc.storagePath).trim()) {
    return String(doc.storagePath).trim().replace(/\\/g, '/').replace(/^\/+/, '');
  }

  // Backward compatibility: if legacy designer_templates/<bookVId> folder already exists
  if (doc?.bookVId) {
    const legacyVId = sanitizeSegment(doc.bookVId);
    const legacyAbs = path.join(designerStorageRoot, legacyVId);
    if (fs.existsSync(legacyAbs)) {
      return `designer_templates/${legacyVId}`;
    }
  }

  const userId = doc?.createdBy?.userId || fallbackUserId || 'ADMIN';
  const tplFolder = doc?.title || doc?.templateCode || doc?.bookVId || 'Untitled_Template';
  return buildDesignerStorageRelPath(userId, tplFolder);
};

/**
 * Create Page-Editor-only folders for a Designer template:
 *   - pages/
 *   - assets/{Image, gif, video, audio, download}/
 */
const initDesignerTemplateStorage = (relStoragePath) => {
  const templateAbsDir = resolveDesignerAbsPath(relStoragePath);
  const pagesDir = path.join(templateAbsDir, 'pages');
  const assetsDir = path.join(templateAbsDir, 'assets');

  ensureDir(templateAbsDir);
  ensureDir(pagesDir);
  ensureDir(assetsDir);

  ASSET_SUBFOLDERS.forEach((sub) => {
    ensureDir(path.join(assetsDir, sub));
  });

  return { templateAbsDir, pagesDir, assetsDir };
};

/**
 * Map type hint / mimetype / extension to the Page Editor asset subfolder.
 */
const resolveAssetSubfolder = (typeHint = '', mimetype = '', originalname = '') => {
  const hint = String(typeHint || '').trim().toLowerCase();
  const mime = String(mimetype || '').trim().toLowerCase();
  const ext = path.extname(String(originalname || '')).toLowerCase();

  if (hint === 'gif' || mime === 'image/gif' || ext === '.gif') {
    return 'gif';
  }
  if (
    hint === 'video' ||
    mime.startsWith('video/') ||
    ['.mp4', '.webm', '.mov', '.mkv', '.avi', '.m4v'].includes(ext)
  ) {
    return 'video';
  }
  if (
    hint === 'audio' ||
    mime.startsWith('audio/') ||
    ['.mp3', '.wav', '.ogg', '.m4a', '.aac', '.flac'].includes(ext)
  ) {
    return 'audio';
  }
  if (
    hint === 'download' ||
    mime === 'application/pdf' ||
    mime === 'application/zip' ||
    ['.pdf', '.zip', '.rar', '.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx', '.txt'].includes(ext)
  ) {
    return 'download';
  }
  return 'Image';
};

/**
 * Write Page 1.svg, Page 2.svg, ... into <storagePath>/pages/
 * and remove stale Page N.svg files beyond current page count.
 */
const writeTemplatePagesToDisk = async (relStoragePath, pagesData = []) => {
  const { pagesDir } = initDesignerTemplateStorage(relStoragePath);
  const expectedFiles = new Set();

  for (let i = 0; i < pagesData.length; i++) {
    const fileName = `Page ${i + 1}.svg`;
    expectedFiles.add(fileName);
    const content = typeof pagesData[i]?.html === 'string' ? pagesData[i].html : '';
    await fs.promises.writeFile(path.join(pagesDir, fileName), content, 'utf8');
  }

  try {
    const existing = await fs.promises.readdir(pagesDir);
    await Promise.all(
      existing
        .filter((f) => f.toLowerCase().endsWith('.svg') && !expectedFiles.has(f))
        .map((f) => fs.promises.rm(path.join(pagesDir, f), { force: true }).catch(() => {}))
    );
  } catch (_) {}
};

/**
 * Copy pages/ and assets/ when duplicating a template, and return rewritten pagesData.
 */
const copyTemplateStorage = async (srcRelPath, destRelPath, pagesData = []) => {
  const { templateAbsDir: destAbs } = initDesignerTemplateStorage(destRelPath);

  if (srcRelPath) {
    try {
      const srcAbs = resolveDesignerAbsPath(srcRelPath);
      if (fs.existsSync(srcAbs)) {
        for (const sub of ['pages', 'assets']) {
          const srcSub = path.join(srcAbs, sub);
          const destSub = path.join(destAbs, sub);
          if (fs.existsSync(srcSub)) {
            await fs.promises.cp(srcSub, destSub, { recursive: true, force: true });
          }
        }
      }
    } catch (err) {
      console.warn('[DesignerStorageHelper] copyTemplateStorage warning:', err.message);
    }
  }

  if (!Array.isArray(pagesData) || !srcRelPath) {
    return pagesData;
  }

  const normalizedSrc = String(srcRelPath).replace(/\\/g, '/').replace(/^\/+/, '');
  const normalizedDest = String(destRelPath).replace(/\\/g, '/').replace(/^\/+/, '');

  return pagesData.map((p) => ({
    ...p,
    html:
      typeof p.html === 'string'
        ? p.html.split(`/storage/${normalizedSrc}/`).join(`/storage/${normalizedDest}/`)
        : p.html
  }));
};

/**
 * Rename a template's physical storage folder when its title changes
 * and rewrite stored /storage/<oldRelPath>/ asset URLs inside pagesData & thumbnailUrl.
 */
const renameTemplateStorage = async ({
  oldRelPath,
  newRelPath,
  pagesData = [],
  thumbnailUrl = ''
}) => {
  const normOld = String(oldRelPath || '').replace(/\\/g, '/').replace(/^\/+/, '');
  const normNew = String(newRelPath || '').replace(/\\/g, '/').replace(/^\/+/, '');

  if (!normOld || !normNew || normOld === normNew) {
    return {
      storagePath: normNew || normOld,
      pagesData,
      thumbnailUrl
    };
  }

  const oldAbs = resolveDesignerAbsPath(normOld);
  const newAbs = resolveDesignerAbsPath(normNew);

  if (fs.existsSync(oldAbs) && !fs.existsSync(newAbs)) {
    ensureDir(path.dirname(newAbs));
    try {
      await fs.promises.rename(oldAbs, newAbs);
    } catch (renameErr) {
      await fs.promises.cp(oldAbs, newAbs, { recursive: true, force: true });
      await fs.promises.rm(oldAbs, { recursive: true, force: true }).catch(() => {});
    }
  } else {
    initDesignerTemplateStorage(normNew);
  }

  const oldPrefix = `/storage/${normOld}/`;
  const newPrefix = `/storage/${normNew}/`;

  const updatedPages = Array.isArray(pagesData)
    ? pagesData.map((p) => ({
        ...p,
        html: typeof p?.html === 'string' ? p.html.split(oldPrefix).join(newPrefix) : p?.html
      }))
    : pagesData;

  const updatedThumbnail =
    typeof thumbnailUrl === 'string' && thumbnailUrl.includes(oldPrefix)
      ? thumbnailUrl.split(oldPrefix).join(newPrefix)
      : thumbnailUrl;

  return {
    storagePath: normNew,
    pagesData: updatedPages,
    thumbnailUrl: updatedThumbnail
  };
};

/**
 * Remove a template's storage folder (and any legacy designer_templates/<bookVId> folder).
 */
const deleteTemplateStorage = async (relStoragePath, bookVId = '', doc = null) => {
  const candidates = new Set();
  const effectiveRelPath = relStoragePath || (doc ? resolveTemplateStorageRelPath(doc) : '');
  if (effectiveRelPath) {
    try {
      candidates.add(resolveDesignerAbsPath(effectiveRelPath));
    } catch (_) {}
  }
  if (bookVId) {
    const legacyAbs = path.join(designerStorageRoot, sanitizeSegment(bookVId));
    if (legacyAbs.startsWith(designerStorageRoot + path.sep)) {
      candidates.add(legacyAbs);
    }
  }

  for (const dir of candidates) {
    try {
      await fs.promises.rm(dir, {
        recursive: true,
        force: true,
        maxRetries: 5,
        retryDelay: 150
      });
    } catch (err) {
      console.warn('[DesignerStorageHelper] deleteTemplateStorage warning:', dir, err.message);
    }
  }
};

module.exports = {
  storageRoot,
  designerStorageRoot,
  ASSET_SUBFOLDERS,
  sanitizeSegment,
  sanitizeBookFolderName,
  buildDesignerStorageRelPath,
  allocateDesignerStorageRelPath,
  resolveTemplateStorageRelPath,
  initDesignerTemplateStorage,
  resolveAssetSubfolder,
  writeTemplatePagesToDisk,
  copyTemplateStorage,
  renameTemplateStorage,
  deleteTemplateStorage
};
