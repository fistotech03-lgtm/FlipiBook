const fs = require('fs');
const path = require('path');

const storageRoot = process.env.STORAGE_PATH
  ? path.resolve(process.env.STORAGE_PATH)
  : path.resolve(__dirname, '../../../../storage');

const designerStorageRoot = path.join(storageRoot, 'adminAssets', 'designerTemplates');

const ASSET_SUBFOLDERS = Object.freeze([
  'Image',
  'gif',
  'video',
  'audio',
  'download'
]);

const RESERVED_TOP_FOLDERS = new Set([
  'clientassets',
  'booktemplates',
  'popuptemplates',
  'aigeneration',
  'tickets',
  'temp_uploads',
  'temp_chunks'
]);

const CLIENT_USER_ID_RE = /^(?:flipi\d+|[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/i;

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
 * Build storagePath relative to `Backend/storage` under adminAssets/designerTemplates:
 *   adminAssets/designerTemplates/<userId>/{bookTemplates|popupTemplates}/<folderName>/<Template Title>
 */
const buildDesignerStorageRelPath = (userId, titleOrFallback, type = 'book', folderName = 'default') => {
  const userSeg = sanitizeSegment(userId, 'ADMIN');
  const typeSeg = String(type || 'book').toLowerCase() === 'popup' ? 'popupTemplates' : 'bookTemplates';
  const folderSeg = sanitizeBookFolderName(folderName, 'default');
  const tplSeg = sanitizeBookFolderName(titleOrFallback, 'Untitled_Template');
  return `adminAssets/designerTemplates/${userSeg}/${typeSeg}/${folderSeg}/${tplSeg}`;
};

/**
 * Allocate a collision-free storagePath under
 *   adminAssets/designerTemplates/<userId>/{bookTemplates|popupTemplates}/<folderName>/<Template Title>
 */
const allocateDesignerStorageRelPath = (userId, titleOrFallback, existingRelPaths = [], type = 'book', folderName = 'default') => {
  const userSeg = sanitizeSegment(userId, 'ADMIN');
  const typeSeg = String(type || 'book').toLowerCase() === 'popup' ? 'popupTemplates' : 'bookTemplates';
  const folderSeg = sanitizeBookFolderName(folderName, 'default');
  const baseName = sanitizeBookFolderName(titleOrFallback, 'Untitled_Template');
  const existingSet = new Set(
    (Array.isArray(existingRelPaths) ? existingRelPaths : [])
      .filter(Boolean)
      .map((p) => String(p).replace(/\\/g, '/').replace(/^\/+/, '').toLowerCase())
  );

  for (let i = 0; i < 500; i++) {
    const candidateName = i === 0 ? baseName : `${baseName} (${i})`;
    const relPath = `adminAssets/designerTemplates/${userSeg}/${typeSeg}/${folderSeg}/${candidateName}`;
    const absPath = path.resolve(storageRoot, relPath);
    if (!existingSet.has(relPath.toLowerCase()) && !fs.existsSync(absPath)) {
      return relPath;
    }
  }

  return `adminAssets/designerTemplates/${userSeg}/${typeSeg}/${folderSeg}/${baseName}_${Date.now()}`;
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
  if (RESERVED_TOP_FOLDERS.has(topSeg) || CLIENT_USER_ID_RE.test(topSeg)) {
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
  const tplType = String(doc?.templateType || doc?.type || '').toLowerCase().includes('pop') ? 'popup' : 'book';
  const folderName = doc?.folderName || 'default';
  return buildDesignerStorageRelPath(userId, tplFolder, tplType, folderName);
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

/**
 * Extract clean SVG markup from a page's html/svg string.
 */
const extractSvgContent = (rawHtml, width = 210, height = 297) => {
  const text = String(rawHtml || '').trim();
  const svgMatch = text.match(/<svg[\s\S]*?<\/svg>/i);
  if (svgMatch) return svgMatch[0];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${Number(width) || 210} ${Number(height) || 297}" width="${Number(width) || 210}" height="${Number(height) || 297}"></svg>`;
};

/**
 * Recursively compute byte size of a directory.
 */
const getDirByteSize = async (dirPath) => {
  if (!dirPath || !fs.existsSync(dirPath)) return 0;
  let total = 0;
  const entries = await fs.promises.readdir(dirPath, { withFileTypes: true }).catch(() => []);
  for (const entry of entries) {
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      total += await getDirByteSize(full);
    } else if (entry.isFile()) {
      const st = await fs.promises.stat(full).catch(() => null);
      if (st) total += st.size;
    }
  }
  return total;
};

/**
 * Rewrite Designer asset URLs (relative ../assets/... or /storage/<designerPath>/assets/...)
 * to the published template library asset base URL.
 */
const rewriteTemplateAssetUrls = (svgContent, designerStoragePath, publishedAssetBaseUrl) => {
  if (!svgContent || !publishedAssetBaseUrl) return svgContent;
  const base = publishedAssetBaseUrl.endsWith('/') ? publishedAssetBaseUrl : `${publishedAssetBaseUrl}/`;
  let out = String(svgContent)
    .replace(/https?:\/\/[^/'"\s)]+(?=\/lib\/Fonts\/)/gi, '')
    .replace(
      /(src|href|xlink:href)=(['"])\.\.\/assets\/(Image|video|gif|audio|3D_Model|download)\//gi,
      `$1=$2${base}$3/`
    )
    .replace(
      /(src|href|xlink:href)=(['"])\/?assets\/(Image|video|gif|audio|3D_Model|download)\//gi,
      `$1=$2${base}$3/`
    )
    .replace(
      /(url\(\s*['"]?)\.\.\/assets\/(Image|video|gif|audio|3D_Model|download)\//gi,
      `$1${base}$2/`
    );

  if (designerStoragePath) {
    const norm = String(designerStoragePath).trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
    if (norm) {
      const escaped = norm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      out = out.replace(new RegExp(`/storage/${escaped}/assets/`, 'gi'), base);
      out = out.replace(new RegExp(`/storage/${encodeURI(norm).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/assets/`, 'gi'), base);
    }
  }
  return out;
};

/**
 * Copy final-approved Designer template pages and assets into
 * `<storageRoot>/templates/bookTemplates/<folderName>/` or
 * `<storageRoot>/templates/popupTemplates/<fileName>.svg`.
 */
const publishDesignerTemplateToLibraryStorage = async (doc) => {
  const cleanType = doc?.templateType === 'popup' ? 'popup' : 'book';
  const slug = String(doc?.templateCode || doc?.bookVId || doc?._id || 'template')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
  const folderName = sanitizeBookFolderName(doc?.title || doc?.templateCode || slug, slug);
  const pagesData = Array.isArray(doc?.pagesData) ? doc.pagesData : [];
  const width = Number(doc?.editorWidth) || 210;
  const height = Number(doc?.editorHeight) || 297;

  const ownerUserId = doc?.createdBy?.userId || doc?.createdBy?.email || 'ADMIN';
  const designerRelPath = resolveTemplateStorageRelPath(doc, ownerUserId);
  let designerAssetsDir = null;
  try {
    const absDesignerDir = resolveDesignerAbsPath(designerRelPath);
    const candidateAssets = path.join(absDesignerDir, 'assets');
    if (fs.existsSync(candidateAssets)) {
      designerAssetsDir = candidateAssets;
    }
  } catch {
    designerAssetsDir = null;
  }

  if (cleanType === 'popup') {
    const popupDir = path.join(storageRoot, 'popupTemplates');
    await fs.promises.mkdir(popupDir, { recursive: true });
    const fileName = `${slug || folderName}.svg`;
    const destPath = path.join(popupDir, fileName);

    const destAssetsDir = path.join(popupDir, 'assets', slug || folderName);
    let assetsSize = 0;
    if (designerAssetsDir) {
      await fs.promises.mkdir(destAssetsDir, { recursive: true });
      await fs.promises.cp(designerAssetsDir, destAssetsDir, { recursive: true, force: true });
      assetsSize = await getDirByteSize(destAssetsDir);
    }

    const publishedAssetBaseUrl = `/storage/popupTemplates/assets/${encodeURIComponent(slug || folderName)}/`;
    const rawSvg = extractSvgContent(pagesData[0]?.html, width, height);
    const svgContent = rewriteTemplateAssetUrls(rawSvg, designerRelPath, publishedAssetBaseUrl);
    await fs.promises.writeFile(destPath, svgContent, 'utf8');
    const stat = await fs.promises.stat(destPath).catch(() => null);
    const size = stat ? stat.size : Buffer.byteLength(svgContent, 'utf8');
    const url = `/storage/popupTemplates/${encodeURIComponent(fileName)}`;

    // Move semantics: remove draft folder under adminAssets/designerTemplates/ after publishing
    if (designerRelPath && designerRelPath.startsWith('adminAssets/designerTemplates/')) {
      try {
        const absDesignerDir = resolveDesignerAbsPath(designerRelPath);
        if (fs.existsSync(absDesignerDir)) {
          await fs.promises.rm(absDesignerDir, { recursive: true, force: true });
        }
      } catch (_) {}
    }

    return {
      slug,
      type: 'popup',
      folder: folderName,
      storagePath: `popupTemplates/${fileName}`,
      pages: [{ pageNumber: 1, fileName, size, url }],
      pagesCount: 1,
      totalSize: size + assetsSize,
      thumbnail: url,
      isMultiPageBook: false
    };
  }

  const bookDir = path.join(storageRoot, 'bookTemplates', folderName);
  await fs.promises.mkdir(bookDir, { recursive: true });

  const destAssetsDir = path.join(bookDir, 'assets');
  let assetsSize = 0;
  if (designerAssetsDir) {
    await fs.promises.mkdir(destAssetsDir, { recursive: true });
    await fs.promises.cp(designerAssetsDir, destAssetsDir, { recursive: true, force: true });
    assetsSize = await getDirByteSize(destAssetsDir);
  }

  const publishedAssetBaseUrl = `/storage/bookTemplates/${encodeURIComponent(folderName)}/assets/`;
  const sourcePages = pagesData.length > 0 ? pagesData : [{ html: '' }];
  const pages = [];
  let totalSize = assetsSize;

  for (let i = 0; i < sourcePages.length; i++) {
    const fileName = `page-${i + 1}.svg`;
    const destPath = path.join(bookDir, fileName);
    const rawSvg = extractSvgContent(sourcePages[i]?.html, width, height);
    const svgContent = rewriteTemplateAssetUrls(rawSvg, designerRelPath, publishedAssetBaseUrl);
    await fs.promises.writeFile(destPath, svgContent, 'utf8');
    const stat = await fs.promises.stat(destPath).catch(() => null);
    const size = stat ? stat.size : Buffer.byteLength(svgContent, 'utf8');
    totalSize += size;
    pages.push({
      pageNumber: i + 1,
      fileName,
      size,
      url: `/storage/bookTemplates/${encodeURIComponent(folderName)}/${encodeURIComponent(fileName)}`
    });
  }

  // Move semantics: remove draft folder under adminAssets/designerTemplates/ after publishing
  if (designerRelPath && designerRelPath.startsWith('adminAssets/designerTemplates/')) {
    try {
      const absDesignerDir = resolveDesignerAbsPath(designerRelPath);
      if (fs.existsSync(absDesignerDir)) {
        await fs.promises.rm(absDesignerDir, { recursive: true, force: true });
      }
    } catch (_) {}
  }

  return {
    slug,
    type: 'book',
    folder: folderName,
    storagePath: `bookTemplates/${folderName}`,
    pages,
    pagesCount: pages.length,
    totalSize,
    thumbnail: pages[0]?.url || '',
    isMultiPageBook: pages.length > 1
  };
};

const getDesignerFolderRelPath = (userId, templateType = 'book', folderName = 'default') => {
  const userSeg = sanitizeSegment(userId, 'ADMIN');
  const typeSeg = String(templateType || 'book').toLowerCase().includes('pop') ? 'popupTemplates' : 'bookTemplates';
  const folderSeg = sanitizeBookFolderName(folderName, 'default');
  return `adminAssets/designerTemplates/${userSeg}/${typeSeg}/${folderSeg}`;
};

const ensureDesignerFolderDir = (userId, templateType = 'book', folderName = 'default') => {
  try {
    const rel = getDesignerFolderRelPath(userId, templateType, folderName);
    const abs = resolveDesignerAbsPath(rel);
    fs.mkdirSync(abs, { recursive: true });
    return rel;
  } catch (err) {
    console.warn('[DesignerStorageHelper] ensureDesignerFolderDir error:', err.message);
    return null;
  }
};

const renameDesignerFolderDir = async (userId, templateType = 'book', oldFolderName, newFolderName) => {
  try {
    const oldAbs = resolveDesignerAbsPath(getDesignerFolderRelPath(userId, templateType, oldFolderName));
    const newAbs = resolveDesignerAbsPath(getDesignerFolderRelPath(userId, templateType, newFolderName));
    if (oldAbs !== newAbs && fs.existsSync(oldAbs) && !fs.existsSync(newAbs)) {
      await fs.promises.mkdir(path.dirname(newAbs), { recursive: true });
      await fs.promises.rename(oldAbs, newAbs);
    } else {
      await fs.promises.mkdir(newAbs, { recursive: true });
    }
  } catch (err) {
    console.warn('[DesignerStorageHelper] renameDesignerFolderDir error:', err.message);
  }
};

const deleteDesignerFolderDir = async (userId, templateType = 'book', folderName) => {
  try {
    const abs = resolveDesignerAbsPath(getDesignerFolderRelPath(userId, templateType, folderName));
    if (fs.existsSync(abs)) {
      await fs.promises.rm(abs, { recursive: true, force: true });
    }
  } catch (err) {
    console.warn('[DesignerStorageHelper] deleteDesignerFolderDir error:', err.message);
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
  deleteTemplateStorage,
  ensureDesignerFolderDir,
  renameDesignerFolderDir,
  deleteDesignerFolderDir,
  publishDesignerTemplateToLibraryStorage
};
