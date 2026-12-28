const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFile } = require('child_process');
const { promisify } = require('util');
const queueManager = require('./queueService');

const execFileAsync = promisify(execFile);

const storageRoot = process.env.STORAGE_PATH
  ? path.resolve(process.env.STORAGE_PATH)
  : path.resolve(__dirname, '../../../../storage');

// High-speed RAM disk directory: /dev/shm on Linux VPS (100% RAM tmpfs, zero SSD wear)
const RAM_DISK_DIR = fs.existsSync('/dev/shm') ? '/dev/shm' : os.tmpdir();

const CANDIDATE_CWEBP = [
  '/opt/homebrew/bin/cwebp',
  '/usr/local/bin/cwebp',
  '/usr/bin/cwebp'
];

let cachedCwebp = null;
function getCwebp() {
  if (cachedCwebp) return cachedCwebp;

  if (process.env.CWEBP_PATH && fs.existsSync(process.env.CWEBP_PATH)) {
    cachedCwebp = process.env.CWEBP_PATH;
    return cachedCwebp;
  }

  try {
    const cwebpBin = require('cwebp-bin');
    const binPath = typeof cwebpBin === 'string' ? cwebpBin : (cwebpBin && cwebpBin.default);
    if (binPath && fs.existsSync(binPath)) {
      cachedCwebp = binPath;
      return cachedCwebp;
    }
  } catch (e) {}

  for (const c of CANDIDATE_CWEBP) {
    try {
      if (fs.existsSync(c)) {
        cachedCwebp = c;
        return c;
      }
    } catch (e) {}
  }
  return 'cwebp';
}

const { pathToFileURL } = require('url');

let mupdfModule = null;
async function getMuPdf() {
  if (!mupdfModule) {
    try {
      mupdfModule = await import('mupdf');
      return mupdfModule;
    } catch (_) {}

    const candidatePaths = [
      path.resolve(__dirname, '../../../../node_modules/mupdf/dist/mupdf.js'),
      path.resolve(__dirname, '../../node_modules/mupdf/dist/mupdf.js')
    ];

    for (const cPath of candidatePaths) {
      if (fs.existsSync(cPath)) {
        try {
          mupdfModule = await import(pathToFileURL(cPath).href);
          return mupdfModule;
        } catch (_) {}
      }
    }

    try {
      const resolved = require.resolve('mupdf/dist/mupdf.js');
      mupdfModule = await import(pathToFileURL(resolved).href);
      return mupdfModule;
    } catch (finalErr) {
      throw new Error(`Failed to load MuPDF module: ${finalErr.message}`);
    }
  }
  return mupdfModule;
}

/**
 * Convert a PNG buffer directly to WebP using Google cwebp binary
 * Uses RAM-disk /dev/shm for zero physical SSD disk wear and ultra-low latency
 */
async function bufferToWebP(pngBuffer, outPath, quality = 85, resizeWidth = 0) {
  const cwebp = getCwebp();
  const randId = Math.random().toString(36).substring(2, 9) + Date.now().toString(36);
  const tempPng = path.join(RAM_DISK_DIR, `flip_tmp_${randId}.png`);
  const tmpOut = `${outPath}.tmp.${randId}`;

  await fs.promises.writeFile(tempPng, pngBuffer);

  const args = ['-q', String(quality), '-mt'];
  if (resizeWidth > 0) {
    args.push('-resize', String(resizeWidth), '0');
  }
  args.push(tempPng, '-o', tmpOut);

  try {
    await execFileAsync(cwebp, args, { timeout: 30000 });
    await fs.promises.rename(tmpOut, outPath);
  } catch (err) {
    await fs.promises.unlink(tmpOut).catch(() => {});
    throw err;
  } finally {
    await fs.promises.unlink(tempPng).catch(() => {});
  }
}

const TLD_LIST =
  'com|org|net|io|co|in|ai|dev|app|edu|gov|info|biz|me|us|uk|ca|au|de|fr|jp|tv|xyz|tech|online|site|store|cloud|shop|pro|club|design|studio|agency|media|digital|live|news|blog|gg|ly|to|cc|so|fm|sh|vc|co\\.uk|co\\.in|com\\.au|org\\.uk|ac\\.uk';

const URL_REGEX = new RegExp(
  `\\b((?:https?:\\/\\/|www\\.)[^\\s<>"')\\]]+|mailto:[^\\s<>"')\\]]+|[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\\.[a-zA-Z]{2,}|(?:[a-zA-Z0-9-]+\\.)+(?:${TLD_LIST})(?:\\/[^\\s<>"')\\]]*)?)\\b`,
  'gi'
);
const EMAIL_ONLY_RE = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
const BARE_DOMAIN_RE = new RegExp(
  `^(?:[a-zA-Z0-9-]+\\.)+(?:${TLD_LIST})(?:\\/[^\\s<>"')\\]]*)?$`,
  'i'
);

function normalizeDetectedUrl(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const cleaned = raw.trim().replace(/[.,;:!?)]+$/, '');
  if (!cleaned) return null;
  const lower = cleaned.toLowerCase();
  if (lower.startsWith('javascript:') || lower.startsWith('data:') || lower.startsWith('vbscript:')) {
    return null;
  }
  if (lower.startsWith('http://') || lower.startsWith('https://') || lower.startsWith('mailto:') || lower.startsWith('tel:')) {
    return cleaned;
  }
  if (lower.startsWith('www.')) {
    return `https://${cleaned}`;
  }
  if (EMAIL_ONLY_RE.test(cleaned)) {
    return `mailto:${cleaned}`;
  }
  if (BARE_DOMAIN_RE.test(cleaned)) {
    return `https://${cleaned}`;
  }
  return null;
}

function escapeXmlAttr(val) {
  return String(val || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function rectsOverlap(a, b) {
  const overlapX = Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x));
  const overlapY = Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));
  const area = overlapX * overlapY;
  const minArea = Math.min(a.width * a.height, b.width * b.height);
  return minArea > 0 && area / minArea > 0.45;
}

function clampRectMm(x, y, width, height, pageW, pageH) {
  const rx = Math.max(0, Math.min(pageW, x));
  const ry = Math.max(0, Math.min(pageH, y));
  const rw = Math.max(0, Math.min(pageW - rx, width));
  const rh = Math.max(0, Math.min(pageH - ry, height));
  if (rw < 0.8 || rh < 0.8) return null;
  return {
    x: Number(rx.toFixed(2)),
    y: Number(ry.toFixed(2)),
    width: Number(rw.toFixed(2)),
    height: Number(rh.toFixed(2)),
  };
}

/**
 * Extracts external PDF /Link annotations + plain-text URLs using MuPDF.
 */
function extractPageLinksFromMuPdf(page, bounds, widthMm, heightMm, textJsonStr) {
  const results = [];
  const ptToMm = 25.4 / 72;
  const bx0 = bounds[0] || 0;
  const by0 = bounds[1] || 0;

  // 1. Explicit external PDF links
  try {
    const rawLinks = page.getLinks ? page.getLinks() : [];
    for (const lnk of rawLinks || []) {
      const isExt = typeof lnk.isExternal === 'function' ? lnk.isExternal() : true;
      if (!isExt) continue;
      const uri = typeof lnk.getURI === 'function' ? lnk.getURI() : lnk.uri;
      const url = normalizeDetectedUrl(uri);
      if (!url) continue;
      const lb = typeof lnk.getBounds === 'function' ? lnk.getBounds() : null;
      if (!Array.isArray(lb) || lb.length < 4) continue;

      const rect = clampRectMm(
        (lb[0] - bx0) * ptToMm,
        (lb[1] - by0) * ptToMm,
        (lb[2] - lb[0]) * ptToMm,
        (lb[3] - lb[1]) * ptToMm,
        widthMm,
        heightMm
      );
      if (rect) results.push({ url, ...rect });
    }
  } catch (_) {}

  // 2. Plain-text URLs / emails from MuPDF structured text JSON
  try {
    const parsed = JSON.parse(textJsonStr || '{"blocks":[]}');
    for (const block of parsed?.blocks || []) {
      for (const line of block?.lines || []) {
        const text = line?.text;
        const bbox = line?.bbox;
        if (!text || text.length < 4 || !bbox || !(bbox.w > 0) || !(bbox.h > 0)) continue;

        URL_REGEX.lastIndex = 0;
        let match;
        while ((match = URL_REGEX.exec(text)) !== null) {
          const url = normalizeDetectedUrl(match[0]);
          if (!url) continue;
          const startFrac = match.index / text.length;
          const endFrac = (match.index + match[0].length) / text.length;

          const rect = clampRectMm(
            ((bbox.x + startFrac * bbox.w) - bx0) * ptToMm,
            (bbox.y - by0) * ptToMm,
            ((endFrac - startFrac) * bbox.w) * ptToMm,
            bbox.h * ptToMm,
            widthMm,
            heightMm
          );
          if (rect && !results.some((existing) => rectsOverlap(existing, rect))) {
            results.push({ url, ...rect });
          }
        }
      }
    }
  } catch (_) {}

  return results;
}

/**
 * Extracts a single page using MuPDF:
 * - High-Res WebP (2400px Retina quality)
 * - Thumbnail WebP (240px thumbnail)
 * - Vector Structured Text JSON
 */
async function extractSinglePage(doc, pageIndex, outDir, mupdf) {
  const pageNum = pageIndex + 1;
  const page = doc.loadPage(pageIndex);
  const bounds = page.getBounds(); // [x0, y0, x1, y1]
  const widthPt = bounds[2] - bounds[0];
  const heightPt = bounds[3] - bounds[1];

  const ptToMm = 25.4 / 72;
  const widthMm = Math.round(widthPt * ptToMm * 10) / 10;
  const heightMm = Math.round(heightPt * ptToMm * 10) / 10;

  // 1. Vector Structured Text JSON
  let textJsonStr = '{"blocks":[]}';
  try {
    textJsonStr = page.toStructuredText().asJSON();
  } catch (e) {}
  const textJsonPath = path.join(outDir, `${pageNum}_text.json`);
  await fs.promises.writeFile(textJsonPath, textJsonStr);

  // 2. High-Res 2400px Render Scale
  const maxPt = Math.max(widthPt, heightPt);
  const targetPixels = 2400;
  const highScale = maxPt > 0 ? Math.max(1.5, Math.min(3.5, targetPixels / maxPt)) : 2.5;

  const highPix = page.toPixmap(mupdf.Matrix.scale(highScale, highScale), mupdf.ColorSpace.DeviceRGB, false, true);
  const highPngBytes = highPix.asPNG();
  const webpPath = path.join(outDir, `${pageNum}.webp`);

  // 3. Thumbnail 240px Render Scale
  const thumbScale = maxPt > 0 ? 240 / maxPt : 0.3;
  const thumbPix = page.toPixmap(mupdf.Matrix.scale(thumbScale, thumbScale), mupdf.ColorSpace.DeviceRGB, false, true);
  const thumbPngBytes = thumbPix.asPNG();
  const thumbPath = path.join(outDir, `${pageNum}_thumb.webp`);

  // Run high-res and thumbnail encodings concurrently with multi-threading
  await Promise.all([
    bufferToWebP(highPngBytes, webpPath, 85),
    bufferToWebP(thumbPngBytes, thumbPath, 75)
  ]);

  // 4. Extract external PDF links & plain-text URLs
  const links = extractPageLinksFromMuPdf(page, bounds, widthMm, heightMm, textJsonStr);

  return {
    pageNumber: pageNum,
    image: `${pageNum}.webp`,
    thumb: `${pageNum}_thumb.webp`,
    text: `${pageNum}_text.json`,
    width: widthMm,
    height: heightMm,
    links,
    hasInteractive: links.length > 0
  };
}

/**
 * Verify whether an already-extracted page on disk is valid and matches checkpoint records.
 */
async function verifySavedPageOutput(pageNumber, webpPagesDir, completedPages = {}) {
  const webpPath = path.join(webpPagesDir, `${pageNumber}.webp`);
  const thumbPath = path.join(webpPagesDir, `${pageNumber}_thumb.webp`);
  const textPath = path.join(webpPagesDir, `${pageNumber}_text.json`);
  try {
    const [webpStat, thumbStat] = await Promise.all([
      fs.promises.stat(webpPath),
      fs.promises.stat(thumbPath).catch(() => null)
    ]);
    if (!webpStat || !webpStat.isFile() || webpStat.size <= 0) {
      return null;
    }
    const ck = completedPages?.[String(pageNumber)];
    if (ck && ck.size && Number(ck.size) !== webpStat.size) {
      return null;
    }
    return {
      pageNumber,
      image: `${pageNumber}.webp`,
      thumb: thumbStat && thumbStat.size > 0 ? `${pageNumber}_thumb.webp` : `${pageNumber}.webp`,
      text: fs.existsSync(textPath) ? `${pageNumber}_text.json` : null,
      width: ck?.width || null,
      height: ck?.height || null,
      links: Array.isArray(ck?.links) ? ck.links : [],
      hasInteractive: Boolean(Array.isArray(ck?.links) && ck.links.length > 0),
      size: webpStat.size
    };
  } catch (_) {
    return null;
  }
}

/**
 * Main Extraction Worker with Per-Page Recovery Verification, Lease Renewal & Fenced Checkpoints
 */
async function processExtractionJob(job) {
  const { jobId, userId, bookId, filePath, folderName, bookName, workerId, attemptVersion } = job;
  const completedPages = job.completedPages || {};

  const leaseTimer = workerId && attemptVersion
    ? setInterval(() => {
        queueManager.renewLease(jobId, workerId, attemptVersion).catch(() => {});
      }, 25000)
    : null;
  if (leaseTimer && leaseTimer.unref) leaseTimer.unref();

  try {
    if (!filePath || !fs.existsSync(filePath)) {
      const missingErr = new Error('Source uploaded PDF file is missing on storage; please re-upload.');
      missingErr.retryable = false;
      throw missingErr;
    }

    const CLIENT_ASSETS_DIR = 'clientAssets';
    const DEFAULT_BOOKS_FOLDER = 'My flipibooks';
    const normalizeFolder = (rawVal) => {
      const val = Array.isArray(rawVal) ? rawVal.flat(Infinity).find(Boolean) : rawVal;
      if (!val || typeof val !== 'string') return DEFAULT_BOOKS_FOLDER;
      const trimmed = val.trim();
      const lower = trimmed.toLowerCase();
      if (!trimmed || lower === 'default' || lower === 'fol_default' || lower === 'my flipbooks' || lower === 'my flipibooks' || lower === 'my_flipbooks') {
        return DEFAULT_BOOKS_FOLDER;
      }
      return trimmed;
    };

    let fName = folderName;
    let bName = bookName;
    if (!fName || !bName) {
      try {
        const mongoose = require('mongoose');
        if (mongoose.connection && mongoose.connection.db) {
          const bookDoc = await mongoose.connection.db.collection('flipbooks').findOne({ v_id: bookId, userID: userId });
          if (bookDoc) {
            if (!bName) bName = bookDoc.flipbookName || bookDoc.realName || bookDoc.title;
            if (!fName) {
              let rawF = bookDoc.folder || bookDoc.folderName;
              if ((!rawF || (Array.isArray(rawF) && rawF.length === 0)) && bookDoc.folder_id && bookDoc.folder_id !== 'fol_default' && bookDoc.folder_id !== 'default') {
                const ufDoc = await mongoose.connection.db.collection('userfolders').findOne({ userID: userId });
                const matched = ufDoc?.folders?.find(f => f && (f.fol_v_id === bookDoc.folder_id || String(f._id) === String(bookDoc.folder_id)));
                if (matched?.name) rawF = matched.name;
              }
              fName = normalizeFolder(rawF);
            }
          }
        }
      } catch (_) {}
    }
    fName = normalizeFolder(fName);
    if (!bName) bName = bookId;

    if ([userId, bookId, fName, bName].some(s => typeof s !== 'string' || !s || /^[.]+$|[/\\\0]/.test(s))) {
      throw Object.assign(new Error('Invalid document path'), { retryable: false });
    }
    const bookDir = path.join(storageRoot, CLIENT_ASSETS_DIR, userId, 'books', fName, bName);
    const pagesDir = path.join(bookDir, 'pages');
    const webpPagesDir = path.join(pagesDir, 'webp_page');
    await fs.promises.mkdir(webpPagesDir, { recursive: true });
    const baseUrl = `/storage/${CLIENT_ASSETS_DIR}/${userId}/books/${fName}/${bName}/pages/webp_page/`;

    const mupdf = await getMuPdf();
    const pdfBytes = await fs.promises.readFile(filePath);
    const doc = mupdf.Document.openDocument(new Uint8Array(pdfBytes), 'application/pdf');
    const totalPages = doc.countPages();

    if (totalPages === 0) {
      const emptyErr = new Error('PDF document contains zero pages');
      emptyErr.retryable = false;
      throw emptyErr;
    }

    const { enforcePageCountQuota } = require('../../../../shared/middlewares/entitlementGuard');
    const quota = await enforcePageCountQuota({ user: { userID: userId } }, totalPages);
    if (!quota.allowed) {
      throw Object.assign(new Error(quota.body.message), { retryable: false });
    }
    const firstPage = doc.loadPage(0);
    const firstBounds = firstPage.getBounds();
    const ptToMm = 25.4 / 72;
    const widthMm = Math.round((firstBounds[2] - firstBounds[0]) * ptToMm * 10) / 10;
    const heightMm = Math.round((firstBounds[3] - firstBounds[1]) * ptToMm * 10) / 10;
    const aspectRatio = parseFloat((widthMm / heightMm).toFixed(4));

    const saveStage = async (setFields, pageCp = null) => {
      if (workerId && attemptVersion) {
        return queueManager.checkpointJob(jobId, workerId, attemptVersion, setFields, pageCp);
      }
      return queueManager.updateJob(jobId, setFields);
    };

    await saveStage({
      totalPages,
      width: widthMm || 210,
      height: heightMm || 297,
      aspectRatio: aspectRatio || 0.7071,
      stage: 'extracting_initial',
      status: 'extracting'
    });

    const allPages = new Array(totalPages);
    const pendingIndices = [];
    let extractedCount = 0;

    // 1. Recovery verification: inspect each page [1..totalPages] on disk, skip valid outputs & queue missing/damaged
    for (let p = 0; p < totalPages; p++) {
      const pageNum = p + 1;
      const verified = await verifySavedPageOutput(pageNum, webpPagesDir, completedPages);
      if (verified) {
        allPages[p] = {
          ...verified,
          width: verified.width || widthMm || 210,
          height: verified.height || heightMm || 297
        };
        extractedCount++;
      } else {
        pendingIndices.push(p);
      }
    }

    if (extractedCount > 0) {
      await saveStage({
        availablePages: extractedCount,
        totalPages,
        progress: Math.round((extractedCount / totalPages) * 100),
        pages: allPages.filter(Boolean)
      });
    }

    // 2. Phase 1: Ensure pages 1..4 extract first when missing so initial viewer loads rapidly
    const initialPending = pendingIndices.filter((idx) => idx < 4);
    const remainingPending = pendingIndices.filter((idx) => idx >= 4);

    for (const p of initialPending) {
      const pageInfo = await extractSinglePage(doc, p, webpPagesDir, mupdf);
      const stat = await fs.promises.stat(path.join(webpPagesDir, `${pageInfo.pageNumber}.webp`));
      allPages[p] = pageInfo;
      extractedCount++;

      const progress = Math.round((extractedCount / totalPages) * 100);
      await saveStage(
        {
          availablePages: extractedCount,
          totalPages,
          progress,
          stage: 'extracting',
          pages: allPages.filter(Boolean)
        },
        {
          pageNumber: pageInfo.pageNumber,
          outputFile: pageInfo.image,
          size: stat.size,
          width: pageInfo.width,
          height: pageInfo.height,
          links: pageInfo.links,
          version: attemptVersion || 1
        }
      );
    }

    await saveStage({
      availablePages: extractedCount,
      totalPages,
      initialPagesReady: true,
      stage: remainingPending.length > 0 ? 'streaming_remaining' : 'finalizing',
      progress: Math.round((extractedCount / totalPages) * 100),
      pages: allPages.filter(Boolean)
    });

    // 3. Phase 2: Multi-Core Parallel Pool ONLY for missing/damaged remaining pages
    if (remainingPending.length > 0) {
      const cpuCount = os.cpus().length || 4;
      const PAGE_CONCURRENCY = Math.max(2, Math.min(8, Math.floor(cpuCount * 0.8) || 4));
      let nextQueueIndex = 0;
      let lastDbSyncTime = Date.now();

      const runPageWorker = async () => {
        while (nextQueueIndex < remainingPending.length) {
          const currentIndex = nextQueueIndex++;
          const pageIdx = remainingPending[currentIndex];

          const pageInfo = await extractSinglePage(doc, pageIdx, webpPagesDir, mupdf);
          const stat = await fs.promises.stat(path.join(webpPagesDir, `${pageInfo.pageNumber}.webp`));
          allPages[pageIdx] = pageInfo;
          extractedCount++;

          const progress = Math.round((extractedCount / totalPages) * 100);
          await saveStage(
            {
              availablePages: extractedCount,
              totalPages,
              progress,
              stage: 'streaming_remaining'
            },
            {
              pageNumber: pageInfo.pageNumber,
              outputFile: pageInfo.image,
              size: stat.size,
              width: pageInfo.width,
              height: pageInfo.height,
              links: pageInfo.links,
              version: attemptVersion || 1
            }
          );

          const now = Date.now();
          if (extractedCount % 5 === 0 || extractedCount === totalPages || (now - lastDbSyncTime > 2000)) {
            lastDbSyncTime = now;
            try {
              const mongoose = require('mongoose');
              if (mongoose.connection && mongoose.connection.db) {
                const currentPagesFormatted = allPages.filter(Boolean).map(ap => {
                  const webpUrl = `${baseUrl}${ap.pageNumber}.webp`;
                  const pw = ap.width || widthMm || 210;
                  const ph = ap.height || heightMm || 297;
                  const linkNodes = Array.isArray(ap.links) && ap.links.length > 0
                    ? `<g data-name="PDF Links" data-type="pdf-link-layer" data-locked="true">${ap.links
                        .map((l) => {
                          const safeUrl = escapeXmlAttr(l.url);
                          return `<rect x="${l.x}" y="${l.y}" width="${l.width}" height="${l.height}" fill="transparent" data-locked="true" data-pdf-link="true" data-interaction="open-link" data-interaction-value="${safeUrl}" data-interaction-link-behavior="new" style="cursor: pointer; pointer-events: all;"><title>${safeUrl}</title></rect>`;
                        })
                        .join('')}</g>`
                    : '';
                  const svgContent = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${pw} ${ph}" width="100%" height="100%" style="overflow: visible"><g id="g-page-${ap.pageNumber}" data-name="Page ${ap.pageNumber}"><image id="img-page-${ap.pageNumber}" x="0" y="0" width="${pw}" height="${ph}" href="${webpUrl}" preserveAspectRatio="none" style="image-rendering: -webkit-optimize-contrast; image-rendering: high-quality;" />${linkNodes}</g></svg>`;
                  return {
                    id: ap.pageNumber,
                    pageNumber: ap.pageNumber,
                    name: `Page ${ap.pageNumber}`,
                    fileName: `Page ${ap.pageNumber}.svg`,
                    imageUrl: webpUrl,
                    content: svgContent,
                    html: svgContent,
                    isPlaceholder: false
                  };
                });
                await mongoose.connection.db.collection('flipbooks').updateOne(
                  { v_id: bookId, userID: userId },
                  { $set: { pages: currentPagesFormatted, pagesCount: totalPages } }
                );
              }
            } catch (_) {}
          }
        }
      };

      const workerCount = Math.min(PAGE_CONCURRENCY, remainingPending.length);
      const workers = Array.from({ length: workerCount }, () => runPageWorker());
      await Promise.all(workers);
    }

    const finalPages = allPages.filter(Boolean);
    if (finalPages.length !== totalPages) {
      throw new Error(`Incomplete extraction: expected ${totalPages} pages, got ${finalPages.length}`);
    }

    // 4. Write manifest atomically (.tmp -> rename)
    const manifest = {
      bookId,
      userId,
      folderName: fName,
      bookName: bName,
      totalPages,
      width: widthMm,
      height: heightMm,
      aspectRatio,
      baseUrl,
      pages: finalPages
    };

    const manifestPath = path.join(bookDir, 'manifest.json');
    const manifestTmp = `${manifestPath}.tmp.${attemptVersion || 1}`;
    await fs.promises.writeFile(manifestTmp, JSON.stringify(manifest, null, 2));
    await fs.promises.rename(manifestTmp, manifestPath);

    // 5. Commit final book metadata to MongoDB BEFORE marking completed or deleting input PDF!
    const mongoose = require('mongoose');
    if (mongoose.connection && mongoose.connection.readyState === 1 && mongoose.connection.db) {
      const formattedDbPages = finalPages.map(p => {
        const pw = p.width || widthMm || 210;
        const ph = p.height || heightMm || 297;
        const linkAnchors = Array.isArray(p.links) && p.links.length > 0
          ? p.links
              .map((l) => {
                const safeUrl = escapeXmlAttr(l.url);
                const leftPct = ((l.x / pw) * 100).toFixed(2);
                const topPct = ((l.y / ph) * 100).toFixed(2);
                const wPct = ((l.width / pw) * 100).toFixed(2);
                const hPct = ((l.height / ph) * 100).toFixed(2);
                return `<a href="${safeUrl}" target="_blank" rel="noopener noreferrer" title="${safeUrl}" data-pdf-link="true" data-interaction="open-link" data-interaction-value="${safeUrl}" data-interaction-link-behavior="new" style="position:absolute;left:${leftPct}%;top:${topPct}%;width:${wPct}%;height:${hPct}%;cursor:pointer;z-index:2;display:block;"></a>`;
              })
              .join('')
          : '';
        const html = `<div style="position:relative;width:100%;height:100%;"><img src="${manifest.baseUrl}${p.pageNumber}.webp" style="width:100%;height:100%;object-fit:contain;display:block;" alt="Page ${p.pageNumber}" />${linkAnchors}</div>`;
        return {
          id: p.pageNumber,
          pageNumber: p.pageNumber,
          name: `Page ${p.pageNumber}`,
          fileName: `${p.pageNumber}.webp`,
          imageUrl: `${manifest.baseUrl}${p.pageNumber}.webp`,
          content: html,
          html,
          isPlaceholder: false
        };
      });

      // Update existing flipbooks doc if already created; for brand-new uploads the frontend
      // calls /api/flipbook/save immediately after extraction completes, so matchedCount === 0 is expected.
      const dbRes = await mongoose.connection.db.collection('flipbooks').updateOne(
        { v_id: bookId, userID: userId },
        {
          $set: {
            pages: formattedDbPages,
            pagesCount: totalPages,
            'meta.pages': totalPages,
            'meta.pageCount': totalPages,
            'meta.pagesCount': totalPages
          }
        }
      );
      if (!dbRes || !dbRes.matchedCount) {
        console.log(`[Extraction Job ${jobId}] Flipbook ${bookId} not yet in MongoDB; manifest & WebP pages saved on disk for post-extraction save.`);
      }
    }

    // 6. Final fenced completion BEFORE cleaning up temporary input PDF
    if (workerId && attemptVersion) {
      await queueManager.completeJob(jobId, workerId, attemptVersion, {
        progress: 100,
        availablePages: totalPages,
        stage: 'completed',
        pages: finalPages,
        manifest
      });
    } else {
      await queueManager.updateJob(jobId, {
        status: 'completed',
        stage: 'completed',
        progress: 100,
        pages: finalPages,
        manifest
      });
    }

    // Safe cleanup ONLY after confirmed DB & manifest completion
    await fs.promises.unlink(filePath).catch(() => {});
  } catch (err) {
    if (err && err.code === 'WORKER_FENCED') {
      console.warn(`[Extraction Job ${jobId}] Fenced stale worker (${workerId}):`, err.message);
      return;
    }
    console.error(`[Extraction Job ${jobId} Error]:`, err);
    const retryable = err?.retryable !== false;
    if (workerId && attemptVersion) {
      await queueManager.failJob(jobId, workerId, attemptVersion, err.message || 'Extraction failed', retryable).catch(() => {});
    } else {
      await queueManager.updateJob(jobId, {
        status: 'failed',
        stage: 'error',
        error: err.message || 'Extraction failed'
      }).catch(() => {});
    }
  } finally {
    if (leaseTimer) clearInterval(leaseTimer);
    queueManager.releaseWorker();
  }
}

queueManager.on('worker:start', (job) => {
  processExtractionJob(job);
});

module.exports = {
  processExtractionJob,
  verifySavedPageOutput,
  extractSinglePage,
  RAM_DISK_DIR
};
