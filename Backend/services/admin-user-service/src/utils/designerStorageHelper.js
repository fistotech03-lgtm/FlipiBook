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
  'download',
  '3D_Model'
]);

const ensureDir = (dirPath) => {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
};

ensureDir(designerStorageRoot);

const sanitizeSegment = (raw, fallback = 'default') => {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '');
  return cleaned || fallback;
};

/**
 * Build storagePath relative to `Backend/storage`:
 *   designer_templates/<userId>/<templateCode>
 */
const buildDesignerStorageRelPath = (userId, templateCodeOrVId) => {
  const userSeg = sanitizeSegment(userId, 'ADMIN');
  const tplSeg = sanitizeSegment(templateCodeOrVId, 'template');
  return `designer_templates/${userSeg}/${tplSeg}`;
};

/**
 * Resolve full absolute path inside designerStorageRoot safely.
 */
const resolveDesignerAbsPath = (relStoragePath) => {
  const normalized = String(relStoragePath || '')
    .replace(/\\/g, '/')
    .replace(/^\/+/, '');
  const abs = path.resolve(storageRoot, normalized);
  if (!abs.startsWith(designerStorageRoot)) {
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

  // Backward compatibility: if legacy <bookVId> folder already exists, keep using it
  if (doc?.bookVId) {
    const legacyVId = sanitizeSegment(doc.bookVId);
    const legacyAbs = path.join(designerStorageRoot, legacyVId);
    if (fs.existsSync(legacyAbs)) {
      return `designer_templates/${legacyVId}`;
    }
  }

  const userId = doc?.createdBy?.userId || fallbackUserId || 'ADMIN';
  const tplFolder = doc?.templateCode || doc?.bookVId || 'template';
  return buildDesignerStorageRelPath(userId, tplFolder);
};

/**
 * Create Page-Editor-only folders for a Designer template:
 *   - pages/
 *   - assets/{Image, gif, video, audio, download, 3D_Model}/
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
    hint === '3d' ||
    hint === '3d_model' ||
    hint === 'model' ||
    ['.glb', '.gltf', '.obj', '.fbx'].includes(ext)
  ) {
    return '3D_Model';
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
 * Remove a template's storage folder (and any legacy <bookVId> folder if separate).
 */
const deleteTemplateStorage = async (relStoragePath, bookVId = '') => {
  const candidates = new Set();
  if (relStoragePath) {
    try {
      candidates.add(resolveDesignerAbsPath(relStoragePath));
    } catch (_) {}
  }
  if (bookVId) {
    const legacyAbs = path.join(designerStorageRoot, sanitizeSegment(bookVId));
    if (legacyAbs.startsWith(designerStorageRoot)) {
      candidates.add(legacyAbs);
    }
  }

  for (const dir of candidates) {
    await fs.promises.rm(dir, { recursive: true, force: true }).catch(() => {});
  }
};

module.exports = {
  storageRoot,
  designerStorageRoot,
  ASSET_SUBFOLDERS,
  sanitizeSegment,
  buildDesignerStorageRelPath,
  resolveTemplateStorageRelPath,
  initDesignerTemplateStorage,
  resolveAssetSubfolder,
  writeTemplatePagesToDisk,
  copyTemplateStorage,
  deleteTemplateStorage
};
