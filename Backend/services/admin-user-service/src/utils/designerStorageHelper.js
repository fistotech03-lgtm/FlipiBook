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
 * Ensure `<storagePath>/correction_refs/` directory exists for Admin correction reference files.
 */
const ensureCorrectionRefsDir = (relStoragePath) => {
  const templateAbsDir = resolveDesignerAbsPath(relStoragePath);
  const correctionRefsDir = path.join(templateAbsDir, 'correction_refs');
  ensureDir(templateAbsDir);
  ensureDir(correctionRefsDir);
  return { templateAbsDir, correctionRefsDir };
};

/**
 * Remove `<storagePath>/correction_refs/` directory (e.g. when template is approved).
 */
const removeCorrectionRefsDir = async (relStoragePath) => {
  try {
    const templateAbsDir = resolveDesignerAbsPath(relStoragePath);
    const correctionRefsDir = path.join(templateAbsDir, 'correction_refs');
    if (fs.existsSync(correctionRefsDir)) {
      await fs.promises.rm(correctionRefsDir, { recursive: true, force: true });
    }
  } catch (err) {
    console.warn('[DesignerStorageHelper] removeCorrectionRefsDir warning:', err.message);
  }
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
 * Decode common XML/HTML attribute entities inside an inline SVG attribute string.
 */
const decodeXmlAttrEntities = (str = '') =>
  String(str)
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(parseInt(dec, 10)));

const mimeToExtension = (mime = '') => {
  const m = String(mime || '').toLowerCase();
  if (m.includes('png')) return '.png';
  if (m.includes('jpeg') || m.includes('jpg')) return '.jpg';
  if (m.includes('gif')) return '.gif';
  if (m.includes('webp')) return '.webp';
  if (m.includes('svg')) return '.svg';
  if (m.includes('mp4')) return '.mp4';
  if (m.includes('webm')) return '.webm';
  if (m.includes('mpeg') || m.includes('mp3')) return '.mp3';
  if (m.includes('wav')) return '.wav';
  if (m.includes('pdf')) return '.pdf';
  return '.bin';
};

/**
 * Build an O(1) lookup index (`"${subfolder}/${fileName}".toLowerCase() -> absFilePath`)
 * across published templates and designer popupTemplates so fallback asset resolution
 * never walks directories repeatedly per asset.
 */
const buildFallbackAssetIndex = () => {
  const index = new Map();
  const scanTemplateAssetsDir = (tplDir) => {
    const assetsDir = path.join(tplDir, 'assets');
    if (!fs.existsSync(assetsDir)) return;
    for (const sub of ['Image', 'gif', 'video', 'audio', '3D_Model', 'download']) {
      const subDir = path.join(assetsDir, sub);
      if (!fs.existsSync(subDir)) continue;
      let files = [];
      try { files = fs.readdirSync(subDir); } catch (_) { continue; }
      for (const f of files) {
        const key = `${sub}/${f}`.toLowerCase();
        if (!index.has(key)) {
          index.set(key, path.join(subDir, f));
        }
      }
    }
  };

  for (const typeSeg of ['popupTemplates', 'bookTemplates']) {
    const rootDir = path.join(storageRoot, 'templates', typeSeg);
    if (!fs.existsSync(rootDir)) continue;
    let dirs = [];
    try { dirs = fs.readdirSync(rootDir); } catch (_) { continue; }
    for (const d of dirs) {
      scanTemplateAssetsDir(path.join(rootDir, d));
    }
  }

  if (fs.existsSync(designerStorageRoot)) {
    try {
      const userDirs = fs.readdirSync(designerStorageRoot);
      for (const uDir of userDirs) {
        const popRoot = path.join(designerStorageRoot, uDir, 'popupTemplates');
        if (!fs.existsSync(popRoot)) continue;
        const folderDirs = fs.readdirSync(popRoot);
        for (const fDir of folderDirs) {
          const fPath = path.join(popRoot, fDir);
          if (!fs.statSync(fPath).isDirectory()) continue;
          const tplDirs = fs.readdirSync(fPath);
          for (const tDir of tplDirs) {
            scanTemplateAssetsDir(path.join(fPath, tDir));
          }
        }
      }
    } catch (_) {}
  }

  return index;
};

/**
 * Process base64 data URIs and normalize asset URLs inside a designer popup SVG
 * to relative `../assets/<subfolder>/<file>` paths, saving extracted files into
 * `<relStoragePath>/assets/<subfolder>/` and recording them in `extractedAssets`.
 */
const processDesignerPopupAssets = ({
  htmlContent,
  pageVId,
  relStoragePath,
  extractedAssets = [],
  savedBase64Map = new Map(),
  fallbackAssetIndex = null
}) => {
  if (!htmlContent || typeof htmlContent !== 'string') return htmlContent;

  const { templateAbsDir } = initDesignerTemplateStorage(relStoragePath);
  const normStorage = String(relStoragePath || '').replace(/\\/g, '/').replace(/^\/+/, '');
  let processed = htmlContent;

  // 1. Extract inline base64 data URIs
  const base64Regex = /data:((?:image|video|audio|application)\/[a-zA-Z0-9.+_-]+);base64,([A-Za-z0-9+/=]+)/g;
  processed = processed.replace(base64Regex, (match, mime, base64Data) => {
    if (savedBase64Map.has(match)) {
      return savedBase64Map.get(match);
    }
    try {
      const buffer = Buffer.from(base64Data, 'base64');
      const ext = mimeToExtension(mime);
      const subfolder = resolveAssetSubfolder('', mime, `file${ext}`);
      const targetDir = path.join(templateAbsDir, 'assets', subfolder);
      ensureDir(targetDir);

      const hash = require('crypto').createHash('md5').update(buffer).digest('hex').slice(0, 10);
      const filename = `svg_embedded_${hash}${ext}`;
      const filePath = path.join(targetDir, filename);
      if (!fs.existsSync(filePath)) {
        fs.writeFileSync(filePath, buffer);
      }
      const stat = fs.statSync(filePath);
      const relUrl = `../assets/${subfolder}/${filename}`;
      const storageUrl = `/storage/${normStorage}/assets/${subfolder}/${filename}`;

      extractedAssets.push({
        originalName: filename,
        filename,
        subfolder,
        page_v_id: pageVId || 'popup',
        url: storageUrl,
        mimetype: mime,
        size: stat.size
      });

      savedBase64Map.set(match, relUrl);
      return relUrl;
    } catch (err) {
      console.warn('[DesignerStorageHelper] Failed to extract base64 from popup SVG:', err.message);
      return match;
    }
  });

  // 2. Copy any published template assets (/storage/templates/{bookTemplates|popupTemplates}/<folder>/assets/<subfolder>/<file>)
  const tplAssetRegex = /(?:https?:\/\/[^/"'\s]+)?\/(?:storage|uploads)\/templates\/(bookTemplates|popupTemplates)\/([^/"'\s]+)\/assets\/(Image|gif|video|audio|3D_Model|download)\/([^"&'<>)\s,]+)/gi;
  processed = processed.replace(tplAssetRegex, (match, typeSeg, rawTplFolder, subfolder, rawFileName) => {
    if (savedBase64Map.has(match)) {
      return savedBase64Map.get(match);
    }
    const tplFolder = decodeURIComponent(rawTplFolder);
    const fileName = decodeURIComponent(rawFileName);
    const candidates = [
      path.join(storageRoot, 'templates', typeSeg, tplFolder, 'assets', subfolder, fileName),
      path.join(storageRoot, 'templates', typeSeg, rawTplFolder, 'assets', subfolder, rawFileName)
    ];
    const srcFile = candidates.find((p) => fs.existsSync(p));
    if (!srcFile) return match;

    const targetDir = path.join(templateAbsDir, 'assets', subfolder);
    ensureDir(targetDir);
    const destName =
      fileName.startsWith('asset_') || fileName.startsWith('svg_embedded_')
        ? fileName
        : `asset_${fileName}`;
    const destPath = path.join(targetDir, destName);
    try {
      if (!fs.existsSync(destPath)) {
        fs.copyFileSync(srcFile, destPath);
      }
      const stat = fs.statSync(destPath);
      const relUrl = `../assets/${subfolder}/${destName}`;
      const storageUrl = `/storage/${normStorage}/assets/${subfolder}/${destName}`;
      extractedAssets.push({
        originalName: fileName,
        filename: destName,
        subfolder,
        page_v_id: pageVId || 'popup',
        url: storageUrl,
        mimetype: '',
        size: stat.size
      });
      savedBase64Map.set(match, relUrl);
      return relUrl;
    } catch (err) {
      console.warn('[DesignerStorageHelper] Failed to copy template asset for popup SVG:', err.message);
      return match;
    }
  });

  // 3. Normalize /storage/<designerPath>/assets/... to relative ../assets/...
  //    If the asset comes from a DIFFERENT designer template (e.g. an approved popup template),
  //    copy it into this template's assets/ folder first so it stays self-contained.
  if (normStorage) {
    const otherDesignerAssetRegex = /(?:https?:\/\/[^/"'\s]+)?\/storage\/(adminAssets\/designerTemplates\/[^"')]+?)\/assets\/(Image|gif|video|audio|3D_Model|download)\/([^"&'<>)\s,]+)/gi;
    processed = processed.replace(otherDesignerAssetRegex, (match, rawOtherRel, subfolder, rawFileName) => {
      const otherRel = decodeURIComponent(rawOtherRel).replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
      if (otherRel.toLowerCase() === normStorage.toLowerCase()) {
        return `../assets/${subfolder}/${rawFileName}`;
      }
      if (savedBase64Map.has(match)) {
        return savedBase64Map.get(match);
      }
      const fileName = decodeURIComponent(rawFileName);
      try {
        const srcAbsDir = resolveDesignerAbsPath(otherRel);
        const srcFile = path.join(srcAbsDir, 'assets', subfolder, fileName);
        if (!fs.existsSync(srcFile)) return match;

        const targetDir = path.join(templateAbsDir, 'assets', subfolder);
        ensureDir(targetDir);
        const destName =
          fileName.startsWith('asset_') || fileName.startsWith('svg_embedded_')
            ? fileName
            : `asset_${fileName}`;
        const destPath = path.join(targetDir, destName);
        if (!fs.existsSync(destPath)) {
          fs.copyFileSync(srcFile, destPath);
        }
        const stat = fs.statSync(destPath);
        const relUrl = `../assets/${subfolder}/${destName}`;
        const storageUrl = `/storage/${normStorage}/assets/${subfolder}/${destName}`;
        extractedAssets.push({
          originalName: fileName,
          filename: destName,
          subfolder,
          page_v_id: pageVId || 'popup',
          url: storageUrl,
          mimetype: '',
          size: stat.size
        });
        savedBase64Map.set(match, relUrl);
        return relUrl;
      } catch (err) {
        console.warn('[DesignerStorageHelper] Failed to copy designer popup asset:', err.message);
        return match;
      }
    });

    const escaped = normStorage.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const escapedEnc = encodeURI(normStorage).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    processed = processed
      .replace(new RegExp(`(?:https?:\\/\\/[^/"'\\s]+)?\\/storage\\/(?:${escaped}|${escapedEnc})\\/assets\\/`, 'gi'), '../assets/')
      .replace(/(?:\.\.\/|\.\/)+assets\//g, '../assets/');
  }

  // 4. Fallback for relative ../assets/<subfolder>/<fileName> missing from templateAbsDir/assets/
  const relAssetRegex = /\.\.\/assets\/(Image|gif|video|audio|3D_Model|download)\/([^"&'<>)\s,]+)/gi;
  processed.replace(relAssetRegex, (match, subfolder, rawFileName) => {
    const fileName = decodeURIComponent(rawFileName);
    const destPath = path.join(templateAbsDir, 'assets', subfolder, fileName);
    if (savedBase64Map.has(match)) return match;

    if (fs.existsSync(destPath)) {
      try {
        const stat = fs.statSync(destPath);
        extractedAssets.push({
          originalName: fileName,
          filename: fileName,
          subfolder,
          page_v_id: pageVId || 'popup',
          url: `/storage/${normStorage}/assets/${subfolder}/${fileName}`,
          mimetype: '',
          size: stat.size
        });
        savedBase64Map.set(match, match);
      } catch (_) {}
      return match;
    }

    // O(1) lookup from pre-built fallback index (lazily built once if needed)
    const activeIndex = fallbackAssetIndex?.map || (fallbackAssetIndex
      ? (fallbackAssetIndex.map = buildFallbackAssetIndex())
      : buildFallbackAssetIndex());
    const candidate = activeIndex.get(`${subfolder}/${fileName}`.toLowerCase());
    if (candidate && fs.existsSync(candidate)) {
      try {
        ensureDir(path.dirname(destPath));
        fs.copyFileSync(candidate, destPath);
        const stat = fs.statSync(destPath);
        extractedAssets.push({
          originalName: fileName,
          filename: fileName,
          subfolder,
          page_v_id: pageVId || 'popup',
          url: `/storage/${normStorage}/assets/${subfolder}/${fileName}`,
          mimetype: '',
          size: stat.size
        });
        savedBase64Map.set(match, match);
      } catch (_) {}
    }

    return match;
  });

  return processed;
};

/**
 * Extract inline `data-interaction-popup-custom-html` SVG attributes from a designer template
 * page SVG, process any assets inside each popup, write `<storagePath>/pages/pop/<file>.svg`,
 * and replace the inline attribute with `data-interaction-popup-src="/storage/.../pages/pop/<file>.svg"`.
 */
const extractAndSaveDesignerPopupSvgs = ({
  svgContent,
  pageVId,
  pageNumber,
  relStoragePath,
  extractedAssets = [],
  savedBase64Map = new Map(),
  fallbackAssetIndex = null
}) => {
  if (!svgContent || typeof svgContent !== 'string') return svgContent;
  if (!svgContent.includes('data-interaction-popup-custom-html')) {
    return svgContent;
  }

  const { pagesDir } = initDesignerTemplateStorage(relStoragePath);
  const popDir = path.join(pagesDir, 'pop');
  ensureDir(popDir);

  const normStorage = String(relStoragePath || '').replace(/\\/g, '/').replace(/^\/+/, '');
  const safePageKey = String(pageVId || `page_${pageNumber || 1}`).replace(/[^a-zA-Z0-9_-]/g, '_');
  let popIdx = 0;

  return svgContent.replace(
    /<([a-zA-Z0-9:_-]+)\b([^>]*\bdata-interaction-popup-custom-html=(["'])([\s\S]*?)\3[^>]*)>/gi,
    (fullTag, tagName, attrs, quote, rawPopupHtml) => {
      const decodedPopupSvg = decodeXmlAttrEntities(rawPopupHtml).trim();
      if (!decodedPopupSvg) return fullTag;

      popIdx += 1;
      const idMatch = attrs.match(/\bid=(["'])([^"']+)\1/i);
      const safeElId = idMatch ? idMatch[2].replace(/[^a-zA-Z0-9_-]/g, '_') : `el_${popIdx}`;
      const popFileName = `pop_${safePageKey}_${safeElId}.svg`;

      let processedPopupSvg = processDesignerPopupAssets({
        htmlContent: decodedPopupSvg,
        pageVId: pageVId || `page_${pageNumber || 1}`,
        relStoragePath,
        extractedAssets,
        savedBase64Map,
        fallbackAssetIndex
      });
      processedPopupSvg = extractSvgContent(processedPopupSvg);

      fs.writeFileSync(path.join(popDir, popFileName), processedPopupSvg, 'utf8');

      const popupPublicSrc = `/storage/${normStorage}/pages/pop/${popFileName}`;
      let cleanedAttrs = attrs
        .replace(/\s*\bdata-interaction-popup-custom-html=(["'])[\s\S]*?\1/gi, '')
        .replace(/\s*\bdata-interaction-popup-src=(["'])[\s\S]*?\1/gi, '');

      const isSelfClosing = cleanedAttrs.trimEnd().endsWith('/');
      if (isSelfClosing) {
        cleanedAttrs = cleanedAttrs.replace(/\/\s*$/, '');
        return `<${tagName}${cleanedAttrs} data-interaction-popup-src="${popupPublicSrc}" />`;
      }
      return `<${tagName}${cleanedAttrs} data-interaction-popup-src="${popupPublicSrc}">`;
    }
  );
};

/**
 * Write Page 1.svg, Page 2.svg, ... into <storagePath>/pages/,
 * remove stale Page N.svg and orphaned pages/pop/*.svg files,
 * and return concatenated lowercase SVG content of all active pages + popups.
 */
const writeTemplatePagesToDisk = async (relStoragePath, pagesData = []) => {
  const { pagesDir } = initDesignerTemplateStorage(relStoragePath);
  const expectedFiles = new Set();
  let parentPageSvgs = '';

  for (let i = 0; i < pagesData.length; i++) {
    const fileName = `Page ${i + 1}.svg`;
    expectedFiles.add(fileName);
    const content = typeof pagesData[i]?.html === 'string' ? pagesData[i].html : '';
    parentPageSvgs += ' ' + content.toLowerCase();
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

  let allReferencedSvgs = parentPageSvgs;
  const popDir = path.join(pagesDir, 'pop');
  if (fs.existsSync(popDir)) {
    try {
      const popFiles = await fs.promises.readdir(popDir);
      for (const pf of popFiles) {
        if (!pf.toLowerCase().endsWith('.svg')) continue;
        const popFilePath = path.join(popDir, pf);
        if (!parentPageSvgs.includes(pf.toLowerCase())) {
          await fs.promises.rm(popFilePath, { force: true }).catch(() => {});
        } else {
          const popContent = await fs.promises.readFile(popFilePath, 'utf8').catch(() => '');
          allReferencedSvgs += ' ' + popContent.toLowerCase();
        }
      }
    } catch (_) {}
  }

  const referencedAssetNames = new Set();
  const assetNameRegex = /assets\/(?:Image|gif|video|audio|3D_Model|download)\/([^"&'<>)\s,?]+)/gi;
  let match;
  while ((match = assetNameRegex.exec(allReferencedSvgs)) !== null) {
    if (match[1]) {
      try {
        referencedAssetNames.add(decodeURIComponent(match[1]).toLowerCase());
      } catch {
        referencedAssetNames.add(match[1].toLowerCase());
      }
    }
  }

  return { allReferencedSvgs, referencedAssetNames };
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
  thumbnailUrl = '',
  corrections = null
}) => {
  const normOld = String(oldRelPath || '').replace(/\\/g, '/').replace(/^\/+/, '');
  const normNew = String(newRelPath || '').replace(/\\/g, '/').replace(/^\/+/, '');

  if (!normOld || !normNew || normOld === normNew) {
    return {
      storagePath: normNew || normOld,
      pagesData,
      thumbnailUrl,
      corrections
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

  const updatedCorrections = Array.isArray(corrections)
    ? corrections.map((c) => {
        const plain = typeof c?.toObject === 'function' ? c.toObject() : c;
        if (!plain || !Array.isArray(plain.references)) return plain;
        return {
          ...plain,
          references: plain.references.map((r) => ({
            ...r,
            url:
              typeof r?.url === 'string' && r.url.includes(oldPrefix)
                ? r.url.split(oldPrefix).join(newPrefix)
                : r?.url
          }))
        };
      })
    : corrections;

  return {
    storagePath: normNew,
    pagesData: updatedPages,
    thumbnailUrl: updatedThumbnail,
    corrections: updatedCorrections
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
 * Rewrite Designer popup SVG paths (/storage/<designerPath>/pages/pop/<file>.svg)
 * to the published template library popup base URL.
 */
const rewriteTemplatePopupSrcUrls = (svgContent, designerStoragePath, publishedPopupBaseUrl) => {
  if (!svgContent || !publishedPopupBaseUrl) return svgContent;
  const base = publishedPopupBaseUrl.endsWith('/') ? publishedPopupBaseUrl : `${publishedPopupBaseUrl}/`;
  let out = String(svgContent);
  if (designerStoragePath) {
    const norm = String(designerStoragePath).trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
    if (norm) {
      const escaped = norm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const escapedEnc = encodeURI(norm).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      out = out.replace(
        new RegExp(`(?:https?:\\/\\/[^/"'\\s]+)?\\/storage\\/(?:${escaped}|${escapedEnc})\\/pages\\/pop\\/`, 'gi'),
        base
      );
    }
  }
  return out;
};

/**
 * Copy final-approved Designer template pages (including pages/pop/) and assets into
 * `<storageRoot>/templates/bookTemplates/<folderName>/` or
 * `<storageRoot>/templates/popupTemplates/<folderName>/`.
 */
const publishDesignerTemplateToLibraryStorage = async (doc) => {
  const cleanType = doc?.templateType === 'popup' ? 'popup' : 'book';
  const typeSeg = cleanType === 'popup' ? 'popupTemplates' : 'bookTemplates';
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
  let designerPopDir = null;
  try {
    const absDesignerDir = resolveDesignerAbsPath(designerRelPath);
    const candidateAssets = path.join(absDesignerDir, 'assets');
    if (fs.existsSync(candidateAssets)) {
      designerAssetsDir = candidateAssets;
    }
    const candidatePop = path.join(absDesignerDir, 'pages', 'pop');
    if (fs.existsSync(candidatePop)) {
      designerPopDir = candidatePop;
    }
  } catch {
    designerAssetsDir = null;
    designerPopDir = null;
  }

  const destRelPath = `templates/${typeSeg}/${folderName}`;
  const templateDir = path.join(storageRoot, 'templates', typeSeg, folderName);
  const pagesDir = path.join(templateDir, 'pages');
  const destAssetsDir = path.join(templateDir, 'assets');
  await fs.promises.mkdir(pagesDir, { recursive: true });
  await fs.promises.mkdir(destAssetsDir, { recursive: true });

  let assetsSize = 0;
  if (designerAssetsDir) {
    await fs.promises.cp(designerAssetsDir, destAssetsDir, { recursive: true, force: true });
    assetsSize = await getDirByteSize(destAssetsDir);
  }

  const publishedAssetBaseUrl = `/storage/templates/${typeSeg}/${encodeURIComponent(folderName)}/assets/`;
  const publishedPopupBaseUrl = `/storage/templates/${typeSeg}/${encodeURIComponent(folderName)}/pages/pop/`;

  // Copy and rewrite pages/pop/*.svg
  const destPopDir = path.join(pagesDir, 'pop');
  if (designerPopDir) {
    const popFiles = await fs.promises.readdir(designerPopDir).catch(() => []);
    const svgPopFiles = popFiles.filter((f) => f.toLowerCase().endsWith('.svg'));
    if (svgPopFiles.length > 0) {
      await fs.promises.mkdir(destPopDir, { recursive: true });
      for (const pf of svgPopFiles) {
        const rawPop = await fs.promises.readFile(path.join(designerPopDir, pf), 'utf8').catch(() => '');
        const rewrittenPop = rewriteTemplateAssetUrls(rawPop, designerRelPath, publishedAssetBaseUrl);
        const destPopPath = path.join(destPopDir, pf);
        await fs.promises.writeFile(destPopPath, rewrittenPop, 'utf8');
        const st = await fs.promises.stat(destPopPath).catch(() => null);
        if (st) assetsSize += st.size;
      }
    }
  } else if (fs.existsSync(destPopDir)) {
    await fs.promises.rm(destPopDir, { recursive: true, force: true }).catch(() => {});
  }

  const sourcePages = cleanType === 'popup'
    ? [pagesData[0] || { html: '' }]
    : (pagesData.length > 0 ? pagesData : [{ html: '' }]);
  const pages = [];
  let totalSize = assetsSize;

  for (let i = 0; i < sourcePages.length; i++) {
    const fileName = `Page ${i + 1}.svg`;
    const destPath = path.join(pagesDir, fileName);
    const rawSvg = extractSvgContent(sourcePages[i]?.html, width, height);
    let svgContent = rewriteTemplateAssetUrls(rawSvg, designerRelPath, publishedAssetBaseUrl);
    svgContent = rewriteTemplatePopupSrcUrls(svgContent, designerRelPath, publishedPopupBaseUrl);
    await fs.promises.writeFile(destPath, svgContent, 'utf8');
    const stat = await fs.promises.stat(destPath).catch(() => null);
    const size = stat ? stat.size : Buffer.byteLength(svgContent, 'utf8');
    totalSize += size;
    pages.push({
      pageNumber: i + 1,
      fileName,
      size,
      url: `/storage/templates/${typeSeg}/${encodeURIComponent(folderName)}/pages/${encodeURIComponent(fileName)}`
    });
  }

  return {
    slug,
    type: cleanType,
    folder: folderName,
    storagePath: destRelPath,
    pages,
    pagesCount: pages.length,
    totalSize,
    thumbnail: pages[0]?.url || '',
    isMultiPageBook: cleanType !== 'popup' && pages.length > 1,
    publishedAssetBaseUrl,
    designerRelPath
  };
};

/**
 * Remove only the published copy under `<storageRoot>/templates/{bookTemplates|popupTemplates}/<Template Title>/`
 * while keeping the Designer's source files under `adminAssets/designerTemplates/` untouched.
 */
const removePublishedTemplateFromLibraryStorage = async (doc, publishedStoragePath = '') => {
  const normPub = String(publishedStoragePath || '')
    .trim()
    .replace(/\\/g, '/')
    .replace(/^\/+/, '');
  if (normPub && normPub.startsWith('templates/')) {
    const exactAbsDir = path.resolve(storageRoot, normPub);
    if (exactAbsDir.startsWith(path.join(storageRoot, 'templates') + path.sep) && fs.existsSync(exactAbsDir)) {
      await fs.promises.rm(exactAbsDir, { recursive: true, force: true });
      return normPub;
    }
  }

  const cleanType = doc?.templateType === 'popup' ? 'popup' : 'book';
  const typeSeg = cleanType === 'popup' ? 'popupTemplates' : 'bookTemplates';
  const slug = String(doc?.templateCode || doc?.bookVId || doc?._id || 'template')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
  const folderName = sanitizeBookFolderName(doc?.title || doc?.templateCode || slug, slug);

  const publishedAbsDir = path.join(storageRoot, 'templates', typeSeg, folderName);
  if (fs.existsSync(publishedAbsDir)) {
    await fs.promises.rm(publishedAbsDir, { recursive: true, force: true });
  }
  return `templates/${typeSeg}/${folderName}`;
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
  ensureCorrectionRefsDir,
  removeCorrectionRefsDir,
  resolveAssetSubfolder,
  extractAndSaveDesignerPopupSvgs,
  writeTemplatePagesToDisk,
  copyTemplateStorage,
  renameTemplateStorage,
  deleteTemplateStorage,
  ensureDesignerFolderDir,
  renameDesignerFolderDir,
  deleteDesignerFolderDir,
  publishDesignerTemplateToLibraryStorage,
  removePublishedTemplateFromLibraryStorage
};
