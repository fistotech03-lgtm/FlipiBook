const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');
const { getStorageRoot } = require('./storageHelper');

let cachedCwebpPath = undefined;
function getCwebpPath() {
  if (cachedCwebpPath !== undefined) return cachedCwebpPath;
  const candidates = ['/opt/homebrew/bin/cwebp', '/usr/local/bin/cwebp', '/usr/bin/cwebp', 'cwebp'];
  for (const bin of candidates) {
    try {
      execFileSync(bin, ['-version'], { stdio: 'ignore' });
      cachedCwebpPath = bin;
      return bin;
    } catch (_) {}
  }
  cachedCwebpPath = null;
  return null;
}

/**
 * Compresses raster PNG/JPG buffers (>30 KB) into visually lossless WebP using cwebp.
 * Falls back safely to the original buffer if cwebp is not available or output is larger.
 */
function compressRasterToWebP(buffer, ext) {
  const lowerExt = String(ext || '').toLowerCase();
  if (!['png', 'jpg', 'jpeg'].includes(lowerExt) || !buffer || buffer.length < 30 * 1024) {
    return { buffer, ext: lowerExt };
  }
  const cwebp = getCwebpPath();
  if (!cwebp) {
    return { buffer, ext: lowerExt };
  }
  const tmpId = crypto.randomBytes(6).toString('hex');
  const tmpIn = path.join(os.tmpdir(), `flipi_in_${tmpId}.${lowerExt}`);
  const tmpOut = path.join(os.tmpdir(), `flipi_out_${tmpId}.webp`);
  try {
    fs.writeFileSync(tmpIn, buffer);
    execFileSync(cwebp, ['-q', '82', '-mt', '-quiet', tmpIn, '-o', tmpOut], { timeout: 15000 });
    if (fs.existsSync(tmpOut)) {
      const webpBuf = fs.readFileSync(tmpOut);
      if (webpBuf.length > 0 && webpBuf.length < buffer.length) {
        return { buffer: webpBuf, ext: 'webp' };
      }
    }
  } catch (_) {
    // Fallback to original buffer
  } finally {
    try { if (fs.existsSync(tmpIn)) fs.unlinkSync(tmpIn); } catch (_) {}
    try { if (fs.existsSync(tmpOut)) fs.unlinkSync(tmpOut); } catch (_) {}
  }
  return { buffer, ext: lowerExt };
}

/**
 * Detects any gallery asset URLs used in page SVG/HTML or interactions,
 * copies them to the flipbook's own assets folder on disk,
 * creates new FlipbookAsset records (isGallery: false),
 * and replaces the gallery URLs with relative paths (./assets/...) or flipbook asset URLs.
 */
const processAndCopyGalleryAssets = ({
  htmlContent,
  pageVId,
  wsBookDir,
  flipbook_v_id,
  flipbookName,
  folderName,
  userEmail,
  userFolder,
  newFlipbookAssets = [],
  savedGalleryMap = new Map()
}) => {
  if (!htmlContent || typeof htmlContent !== 'string') return '';

  const storageRoot = getStorageRoot ? getStorageRoot() : path.resolve(process.env.STORAGE_PATH || path.join(__dirname, '../../../../storage'));
  // Regex to match any gallery asset URL:
  // e.g. /storage/FLIPI0001/Images/xxx.png or http://localhost:8000/storage/FLIPI0001/Images/xxx.png
  const galleryRegex = /(?:https?:\/\/[^\/"'\s]+)?\/(?:storage|uploads)\/([a-zA-Z0-9_.-]+)\/(Images|Videos|gifs|audio|3D_Models|Gallery\/(?:Images|Videos|gifs|audio|3D_Models))\/([^"&'<>)\s,]+)/gi;

  let processed = htmlContent.replace(galleryRegex, (match, galleryUserFolder, gallerySub, fileName) => {
    if (savedGalleryMap.has(match)) {
      return savedGalleryMap.get(match);
    }
    if (savedGalleryMap.has(fileName)) {
      return savedGalleryMap.get(fileName);
    }

    let subfolder = 'Image';
    const subLower = gallerySub.toLowerCase();
    if (subLower.includes('video')) subfolder = 'video';
    else if (subLower.includes('gif')) subfolder = 'gif';
    else if (subLower.includes('audio')) subfolder = 'audio';
    else if (subLower.includes('3d')) subfolder = '3D_Model';

    const cleanSub = gallerySub.split('/').pop();
    const candidateDirs = Array.from(new Set([galleryUserFolder, userFolder, userEmail?.replace(/[@.]/g, '_')].filter(Boolean)));
    let srcFile = null;

    for (const uDir of candidateDirs) {
      const p0 = path.join(storageRoot, 'clientAssets', uDir, 'gallery', cleanSub.toLowerCase(), fileName);
      const p1 = path.join(storageRoot, uDir, cleanSub, fileName);
      const p2 = path.join(storageRoot, uDir, 'Gallery', cleanSub, fileName);
      if (fs.existsSync(p0)) {
        srcFile = p0;
        break;
      }
      if (fs.existsSync(p1)) {
        srcFile = p1;
        break;
      }
      if (fs.existsSync(p2)) {
        srcFile = p2;
        break;
      }
    }

    if (!srcFile) {
      return match;
    }

    const targetDir = path.join(wsBookDir, 'assets', subfolder);
    if (!fs.existsSync(targetDir)) {
      fs.mkdirSync(targetDir, { recursive: true });
    }

    const assetFileName = fileName.startsWith('asset_') ? fileName : `asset_${fileName}`;
    const destPath = path.join(targetDir, assetFileName);

    try {
      fs.copyFileSync(srcFile, destPath);
      const fileSize = fs.statSync(destPath).size;

      const relativePath = `../assets/${subfolder}/${assetFileName}`;

      newFlipbookAssets.push({
        book_v_id: flipbook_v_id,
        assetType: subfolder,
        convertedName: assetFileName,
        originalName: fileName,
        page_v_id: pageVId || 'global',
        url: relativePath,
        size: fileSize
      });

      savedGalleryMap.set(match, relativePath);
      savedGalleryMap.set(fileName, relativePath);
      return relativePath;
    } catch (err) {
      console.warn('[Asset Helper] Failed to copy gallery asset to flipbook assets folder:', err.message);
      return match;
    }
  });

  // Copy any published template assets (/storage/templates/{bookTemplates|popupTemplates}/<folder>/assets/<subfolder>/<file>)
  // into the client's own book assets folder so client books remain independent of template unpublishing.
  const tplAssetRegex = /(?:https?:\/\/[^\/"'\s]+)?\/(?:storage|uploads)\/templates\/(bookTemplates|popupTemplates)\/([^\/"'\s]+)\/assets\/(Image|gif|video|audio|3D_Model|download)\/([^"&'<>)\s,]+)/gi;
  processed = processed.replace(tplAssetRegex, (match, typeSeg, rawTplFolder, subfolder, rawFileName) => {
    if (savedGalleryMap.has(match)) {
      return savedGalleryMap.get(match);
    }
    const tplFolder = decodeURIComponent(rawTplFolder);
    const fileName = decodeURIComponent(rawFileName);
    const candidates = [
      path.join(storageRoot, 'templates', typeSeg, tplFolder, 'assets', subfolder, fileName),
      path.join(storageRoot, 'templates', typeSeg, rawTplFolder, 'assets', subfolder, rawFileName),
    ];
    const srcFile = candidates.find((p) => fs.existsSync(p));
    if (!srcFile) return match;

    const targetDir = path.join(wsBookDir, 'assets', subfolder);
    if (!fs.existsSync(targetDir)) {
      fs.mkdirSync(targetDir, { recursive: true });
    }

    const assetFileName =
      fileName.startsWith('asset_') || fileName.startsWith('svg_embedded_')
        ? fileName
        : `asset_${fileName}`;
    const destPath = path.join(targetDir, assetFileName);
    try {
      if (!fs.existsSync(destPath)) {
        fs.copyFileSync(srcFile, destPath);
      }
      const fileSize = fs.statSync(destPath).size;
      const relativePath = `../assets/${subfolder}/${assetFileName}`;

      newFlipbookAssets.push({
        book_v_id: flipbook_v_id,
        assetType: subfolder,
        convertedName: assetFileName,
        originalName: fileName,
        page_v_id: pageVId || 'global',
        url: relativePath,
        size: fileSize,
      });

      savedGalleryMap.set(match, relativePath);
      return relativePath;
    } catch (err) {
      console.warn('[Asset Helper] Failed to copy template asset to flipbook assets folder:', err.message);
      return match;
    }
  });

  // Fallback: if HTML already has ../assets/<subfolder>/<fileName> missing from wsBookDir/assets/,
  // check published templates/<type>/<folder>/assets/<subfolder>/<fileName> and copy it over.
  // Also record already-copied relative assets so FlipbookAsset DB stays in sync.
  const relTemplateAssetRegex = /\.\.\/assets\/(Image|gif|video|audio|3D_Model|download)\/([^"&'<>)\s,]+)/gi;
  processed.replace(relTemplateAssetRegex, (match, subfolder, rawFileName) => {
    const fileName = decodeURIComponent(rawFileName);
    const destPath = path.join(wsBookDir, 'assets', subfolder, fileName);
    if (savedGalleryMap.has(match)) return match;

    if (fs.existsSync(destPath)) {
      try {
        const fileSize = fs.statSync(destPath).size;
        newFlipbookAssets.push({
          book_v_id: flipbook_v_id,
          assetType: subfolder,
          convertedName: fileName,
          originalName: fileName,
          page_v_id: pageVId || 'global',
          url: match,
          size: fileSize,
        });
        savedGalleryMap.set(match, match);
      } catch (_) {}
      return match;
    }

    for (const typeSeg of ['bookTemplates', 'popupTemplates']) {
      const typeDir = path.join(storageRoot, 'templates', typeSeg);
      if (!fs.existsSync(typeDir)) continue;
      let tplDirs = [];
      try { tplDirs = fs.readdirSync(typeDir); } catch (_) { continue; }
      for (const td of tplDirs) {
        const candidate = path.join(typeDir, td, 'assets', subfolder, fileName);
        if (fs.existsSync(candidate)) {
          try {
            fs.mkdirSync(path.dirname(destPath), { recursive: true });
            fs.copyFileSync(candidate, destPath);
            const fileSize = fs.statSync(destPath).size;
            newFlipbookAssets.push({
              book_v_id: flipbook_v_id,
              assetType: subfolder,
              convertedName: fileName,
              originalName: fileName,
              page_v_id: pageVId || 'global',
              url: match,
              size: fileSize,
            });
            savedGalleryMap.set(match, match);
          } catch (_) {}
          return match;
        }
      }
    }
    return match;
  });

  return processed;
};

/**
 * Normalizes all absolute and full storage flipbook asset URLs to relative paths (../assets/<subfolder>/<filename>)
 * Handles production domains (e.g. https://testing.flipibook.com/...), localhost, /storage/..., /uploads/...,
 * ./assets/..., and JSON-escaped URLs.
 */
const normalizeToRelativeAssetPaths = (html) => {
  if (!html || typeof html !== 'string') return html;

  // 0. Auto-heal any corrupted asset URLs (strip dangling base64 tails)
  let cleanHtml = html.replace(/(assets\/(?:Image|video|gif|audio|3D_Model|download)\/[A-Za-z0-9_.-]+)(?:[\s/]+[A-Za-z0-9+/=_%-]+)+(?=["'])/g, "$1");

  // 1. Matches any absolute or root-relative URL pointing to a flipbook asset (strict filename [A-Za-z0-9_.-]+)
  const assetRegex = /(?:https?:\/\/[^\/"'\s]+(?:\/(?:storage|uploads)(?:\/[^\/"'\s]+)*|\/assets)?|\/(?:storage|uploads)(?:\/[^\/"'\s]+)*)\/assets\/(Image|video|gif|audio|3D_Model|download)\/([A-Za-z0-9_.-]+)/gi;
  let res = cleanHtml.replace(assetRegex, '../assets/$1/$2');

  // 2. Also handle JSON-escaped backslash versions (e.g. https:\/\/testing.flipibook.com\/...)
  const escapedAssetRegex = /(?:https?:\\\/\\\/[^\\/"'\s]+(?:\\?\/(?:storage|uploads)(?:\\?\/[^\\/"'\s]+)*|\\?\/assets)?|\\?\/(?:storage|uploads)(?:\\?\/[^\\/"'\s]+)*)\\?\/assets\\?\/(Image|video|gif|audio|3D_Model|download)\\?\/([^"&'<>)\s,\\]+)/gi;
  res = res.replace(escapedAssetRegex, '../assets/$1/$2');

  // 3. Ensure any /assets/... without leading dot becomes ../assets/...
  res = res.replace(/(["'\s(])\/assets\/(Image|video|gif|audio|3D_Model|download)\/([A-Za-z0-9_.-]+)/gi, '$1../assets/$2/$3');

  // 4. Ensure any bare assets/... becomes ../assets/...
  res = res.replace(/(["'\s(])assets\/(Image|video|gif|audio|3D_Model|download)\/([A-Za-z0-9_.-]+)/gi, '$1../assets/$2/$3');

  // 5. Convert legacy ./assets/ to ../assets/
  res = res.replace(/(["'\s(])\.\/assets\/(Image|video|gif|audio|3D_Model|download)\/([A-Za-z0-9_.-]+)/gi, '$1../assets/$2/$3');

  // 6. Clean up any accidental double-dot-slashes (../../assets/ or ././assets/ -> ../assets/)
  res = res.replace(/(?:\.\.\/|\.\/)+assets\//g, '../assets/');

  return res;
};

/**
 * Extracts base64 assets from page SVG/HTML, saves them to flipbook assets folder on disk,
 * and tracks new FlipbookAsset model records to be saved in MongoDB.
 * Also detects and copies any Gallery assets into the flipbook's own assets folder.
 */
const processAndSaveBase64Assets = ({
  htmlContent,
  pageVId,
  wsBookDir,
  flipbook_v_id,
  flipbookName,
  folderName,
  userEmail,
  userFolder,
  newFlipbookAssets = [],
  savedBase64Map = new Map(),
  savedGalleryMap = new Map(),
  skipBase64Extraction = false
}) => {
  if (!htmlContent || typeof htmlContent !== 'string') return '';
  if (skipBase64Extraction) return normalizeToRelativeAssetPaths(htmlContent);

  // Protect PDF Background elements from being extracted into separate asset files.
  const pdfBgPlaceholders = new Map();
  let contentToProcess = htmlContent;

  // 1. Protect explicitly marked PDF Background comments
  contentToProcess = contentToProcess.replace(/<!--\s*FLIPBOOK_PDF_BG_START\s*-->[\s\S]*?<!--\s*FLIPBOOK_PDF_BG_END\s*-->/gi, (match) => {
    const phKey = `__PDF_BG_PH_${crypto.randomBytes(6).toString('hex')}__`;
    pdfBgPlaceholders.set(phKey, match);
    return phKey;
  });

  // 2. Protect entire <g data-name="PDF Background" ...> ... </g> groups (including nested <g> tags)
  const pdfBgGroupRegex = /<g\b[^>]*data-(?:name=["'](?:PDF Background|pdf background)["']|type=["']pdf-vector-layer["'])[^>]*>/gi;
  let gMatch;
  while ((gMatch = pdfBgGroupRegex.exec(contentToProcess)) !== null) {
    const startIdx = gMatch.index;
    let depth = 1;
    let currIdx = startIdx + gMatch[0].length;
    let endIdx = -1;
    while (currIdx < contentToProcess.length) {
      if (contentToProcess.startsWith('<g', currIdx) && (contentToProcess[currIdx + 2] === ' ' || contentToProcess[currIdx + 2] === '>')) {
        depth++;
        currIdx += 2;
      } else if (contentToProcess.startsWith('</g>', currIdx)) {
        depth--;
        if (depth === 0) {
          endIdx = currIdx + 4;
          break;
        }
        currIdx += 4;
      } else {
        currIdx++;
      }
    }

    if (endIdx !== -1) {
      const fullGroup = contentToProcess.substring(startIdx, endIdx);
      const phKey = `__PDF_BG_GROUP_PH_${crypto.randomBytes(6).toString('hex')}__`;
      pdfBgPlaceholders.set(phKey, fullGroup);
      contentToProcess = contentToProcess.substring(0, startIdx) + phKey + contentToProcess.substring(endIdx);
      pdfBgGroupRegex.lastIndex = startIdx + phKey.length;
    } else {
      break;
    }
  }

  // 3. Also protect standalone <image ... data-name="PDF Background"> tags
  const pdfBgTagRegex = /<image\b[^>]*data-name=["'](?:PDF Background|pdf background)["'][^>]*\/?>/gi;
  contentToProcess = contentToProcess.replace(pdfBgTagRegex, (tagMatch) => {
    const phKey = `__PDF_BG_IMAGE_PH_${crypto.randomBytes(6).toString('hex')}__`;
    pdfBgPlaceholders.set(phKey, tagMatch);
    return phKey;
  });

  // Match all base64 data URIs: data:image/png;base64,... etc. safely up to closing delimiter
  const base64Regex = /data:([a-zA-Z0-9.+_-]+\/[a-zA-Z0-9.+_-]+);base64,([A-Za-z0-9+/=\s]+?)(?=["'&<>)])/g;
  let processedHtml = contentToProcess.replace(base64Regex, (match, mimeType, rawBase64) => {
    const base64Data = rawBase64.replace(/\s+/g, '');
    if (savedBase64Map.has(base64Data)) {
      return savedBase64Map.get(base64Data);
    }

    let isDownload = false;
    let actualMimeType = mimeType;
    if (mimeType.startsWith('download-')) {
      isDownload = true;
      actualMimeType = mimeType.replace('download-', '');
    }

    const parts = actualMimeType ? actualMimeType.split('/') : ['unknown', 'bin'];
    const type = parts[0] || 'unknown';
    const ext = parts[1] || 'bin';
    let subfolder = type;
    let normalizedExt = ext;

    if (isDownload) {
      subfolder = 'download';
    } else {
      if (type === 'image') subfolder = 'Image';
      else if (type === 'audio') subfolder = 'audio';
      else if (type === 'video') subfolder = 'video';
      else if (type === 'model' || ['glb', 'gltf', 'obj', 'stl'].includes(ext)) subfolder = '3D_Model';
      else subfolder = 'download';
    }

    if (!isDownload && ext === 'gif') subfolder = 'gif';
    if (normalizedExt.includes('+')) normalizedExt = normalizedExt.split('+')[0];

    const contentHash = crypto.createHash('md5').update(base64Data).digest('hex').slice(0, 16);

    try {
      const rawBuffer = Buffer.from(base64Data, 'base64');
      const { buffer, ext: finalExt } =
        subfolder === 'Image' ? compressRasterToWebP(rawBuffer, normalizedExt) : { buffer: rawBuffer, ext: normalizedExt };
      const assetFileName = `asset_${contentHash}.${finalExt}`;
      const relativePath = `../assets/${subfolder}/${assetFileName}`;
      const targetDir = path.join(wsBookDir, 'assets', subfolder);
      if (!fs.existsSync(targetDir)) {
        fs.mkdirSync(targetDir, { recursive: true });
      }

      const filePath = path.join(targetDir, assetFileName);
      if (!fs.existsSync(filePath)) {
        fs.writeFileSync(filePath, buffer);
      }

      newFlipbookAssets.push({
        book_v_id: flipbook_v_id,
        assetType: subfolder,
        convertedName: assetFileName,
        originalName: assetFileName,
        page_v_id: pageVId || 'global',
        url: relativePath,
        size: buffer.length
      });

      savedBase64Map.set(base64Data, relativePath);
      return relativePath;
    } catch (err) {
      console.error('[Base64 Helper] Error saving base64 asset:', err.message);
      return match;
    }
  });

  // 3. Process and copy any Gallery asset URLs into the flipbook's own assets folder
  processedHtml = processAndCopyGalleryAssets({
    htmlContent: processedHtml,
    pageVId,
    wsBookDir,
    flipbook_v_id,
    flipbookName,
    folderName,
    userEmail,
    userFolder,
    newFlipbookAssets,
    savedGalleryMap
  });

  // 4. Normalize any absolute or full flipbook storage URLs to clean relative paths (./assets/<subfolder>/<filename>)
  processedHtml = normalizeToRelativeAssetPaths(processedHtml);

  // Restore protected PDF Background groups/tags with their original base64 content intact
  if (pdfBgPlaceholders.size > 0) {
    pdfBgPlaceholders.forEach((origTag, phKey) => {
      processedHtml = processedHtml.split(phKey).join(origTag);
    });
  }

  return processedHtml;
};

module.exports = {
  processAndSaveBase64Assets,
  processAndCopyGalleryAssets,
  normalizeToRelativeAssetPaths
};
