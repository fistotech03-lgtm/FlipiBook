const path = require('path');
const fs = require('fs');
const express = require('express');
const { resolveGatewayIdentity } = require('./gatewayAuthMiddleware');

// Root directory for user uploads and generated flipbook assets
const storageRoot = process.env.STORAGE_PATH
  ? path.resolve(process.env.STORAGE_PATH)
  : path.resolve(__dirname, '../../../storage');

const resolvedStorageRoot = path.resolve(storageRoot);

// Safely resolve a path inside storageRoot (prevents directory traversal)
const safeJoinStorage = (...segments) => {
  const candidate = path.resolve(resolvedStorageRoot, ...segments);
  return candidate.startsWith(resolvedStorageRoot + path.sep) ? candidate : null;
};

const isFileAsync = async (filePath) => {
  if (!filePath) return false;
  const stat = await fs.promises.stat(filePath).catch(() => null);
  return Boolean(stat && stat.isFile());
};

const isDirAsync = async (dirPath) => {
  if (!dirPath) return false;
  const stat = await fs.promises.stat(dirPath).catch(() => null);
  return Boolean(stat && stat.isDirectory());
};

// Send a static file with 1-day cache and CORS/range headers (strictly same-origin/same-site via cors())
const sendStaticFile = (res, filePath) => {
  const allowedOrigin = res.getHeader('Access-Control-Allow-Origin');
  return res.sendFile(filePath, {
    maxAge: '1d',
    headers: {
      ...(allowedOrigin ? { 'Access-Control-Allow-Origin': allowedOrigin } : {}),
      'Access-Control-Expose-Headers': 'Content-Length, Content-Range, ETag, Accept-Ranges'
    }
  });
};

// Resolve /storage and /uploads requests strictly within the owning user's folder (never across other users)
const storageStaticMiddleware = async (req, res, next) => {
  const relPath = decodeURIComponent(req.path.replace(/^\/+/, ''));

  // Normalize legacy casing, environment prefixes, and renamed folders
  const baseRelPaths = [
    relPath,
    relPath.replace(/^(?:testing|production)[/\\]/i, ''),
    relPath.replace(/\/images?\//gi, '/Image/').replace(/\/videos?\//gi, '/video/').replace(/\/gifs?\//gi, '/gif/'),
    relPath.replace(/^(?:testing|production)[/\\]/i, '').replace(/\/images?\//gi, '/Image/').replace(/\/videos?\//gi, '/video/').replace(/\/gifs?\//gi, '/gif/'),
    relPath.replace(/\/Gallery\//g, '/gallery/').replace(/\/Images\//g, '/images/').replace(/\/Videos\//g, '/videos/').replace(/\/Profile\//g, '/profile/').replace(/\/Company_logo\//g, '/company_logo/').replace(/\/CustomizationGallery\//g, '/customizationGallery/').replace(/\/3DGallery\//g, '/3dGallery/'),
    relPath.replace(/\/gallery\//g, '/Gallery/').replace(/\/images\//g, '/Images/').replace(/\/videos\//g, '/Videos/').replace(/\/profile\//g, '/Profile/').replace(/\/company_logo\//g, '/Company_logo/').replace(/\/customizationGallery\//g, '/CustomizationGallery/').replace(/\/3dGallery\//g, '/3DGallery/'),
    relPath.replace(/\/(?:Profile|profile)\//g, '/userdetails/profile/').replace(/\/(?:Company_logo|company_logo)\//g, '/userdetails/company_logo/')
  ];

  const candidateRelPaths = [];
  for (const p of baseRelPaths) {
    candidateRelPaths.push(p);
    if (!/^clientAssets[/\\]/i.test(p)) {
      candidateRelPaths.push(`clientAssets/${p}`);
    }
    if (p.includes('/default/')) {
      const renamed = p.replace(/\/default\//g, '/My flipibooks/');
      candidateRelPaths.push(renamed);
      if (!/^clientAssets[/\\]/i.test(renamed)) {
        candidateRelPaths.push(`clientAssets/${renamed}`);
      }
    }
  }

  // 1. Direct path & My_Flipbooks -> books fallback
  for (const candRel of new Set(candidateRelPaths)) {
    const directPath = safeJoinStorage(candRel);
    if (await isFileAsync(directPath)) return sendStaticFile(res, directPath);

    if (candRel.includes('My_Flipbooks')) {
      const booksDirectPath = safeJoinStorage(candRel.replace('My_Flipbooks', 'books'));
      if (await isFileAsync(booksDirectPath)) return sendStaticFile(res, booksDirectPath);
    }
  }

  // Determine the single owning user folder (from URL prefix or authenticated caller — never scan other users)
  const strippedRel = relPath.replace(/^(?:testing|production)[/\\]/i, '').replace(/^clientAssets[/\\]/i, '');
  const parts = strippedRel.split(/[/\\]/).filter(Boolean);
  let scopedUserFolder =
    parts[0] && (/^FLIPI[A-Z0-9_-]+$/i.test(parts[0]) || /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(parts[0]))
      ? parts[0]
      : null;
  if (!scopedUserFolder) {
    try {
      const identity = await resolveGatewayIdentity(req);
      if (identity && !identity.revoked && identity.userId) {
        scopedUserFolder = String(identity.userId);
      }
    } catch (_) {}
  }

  if (!scopedUserFolder) {
    return next();
  }

  // 2. Scoped user-folder fallback (only when URL omitted the user folder prefix)
  if (parts[0]?.toLowerCase() !== scopedUserFolder.toLowerCase()) {
    const scopedClientDirect = safeJoinStorage('clientAssets', scopedUserFolder, strippedRel);
    if (await isFileAsync(scopedClientDirect)) return sendStaticFile(res, scopedClientDirect);
    const scopedDirect = safeJoinStorage(scopedUserFolder, strippedRel);
    if (await isFileAsync(scopedDirect)) return sendStaticFile(res, scopedDirect);
  }

  // 3. Fast-stream waiter for book pages currently being generated within the user's own folder
  const bookPageMatch = strippedRel.match(/books[/\\](?:[^/\\]+[/\\])?([^/\\]+)[/\\]pages[/\\](?:webp_page[/\\])?(\d+)\.(webp|json)$/i);
  if (bookPageMatch) {
    const [, bookId, pageNum, ext] = bookPageMatch;
    const fileName = `${pageNum}.${ext}`;

    try {
      const candidatePagesDirs = [
        safeJoinStorage('clientAssets', scopedUserFolder, 'books', 'My flipibooks', bookId, 'pages', 'webp_page'),
        safeJoinStorage('clientAssets', scopedUserFolder, 'books', bookId, 'pages', 'webp_page'),
        safeJoinStorage('clientAssets', scopedUserFolder, 'books', 'default', bookId, 'pages', 'webp_page'),
        safeJoinStorage('clientAssets', scopedUserFolder, 'books', 'My flipibooks', bookId, 'pages'),
        safeJoinStorage('clientAssets', scopedUserFolder, 'books', bookId, 'pages'),
        safeJoinStorage(scopedUserFolder, 'books', bookId, 'pages', 'webp_page'),
        safeJoinStorage(scopedUserFolder, 'books', 'default', bookId, 'pages', 'webp_page'),
        safeJoinStorage(scopedUserFolder, 'books', bookId, 'pages'),
        safeJoinStorage(scopedUserFolder, 'books', 'default', bookId, 'pages')
      ].filter(Boolean);

      let targetPagesDir = null;
      for (const pDir of candidatePagesDirs) {
        if (await isDirAsync(pDir)) {
          targetPagesDir = pDir;
          break;
        }
      }

      if (targetPagesDir) {
        const targetFilePath = path.join(targetPagesDir, fileName);
        const startTime = Date.now();
        while (Date.now() - startTime < 1500) {
          if (await isFileAsync(targetFilePath)) return sendStaticFile(res, targetFilePath);
          await new Promise(r => setTimeout(r, 150));
        }
        if (await isFileAsync(targetFilePath)) return sendStaticFile(res, targetFilePath);

        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        return res.status(404).json({ error: 'Page asset still generating', pageNum, inProgress: true });
      }
    } catch (e) {}
  }

  // 4. Scoped fallback scan for relative ../assets/ requests inside the user's own books folder only
  const assetMatch = strippedRel.match(/assets[/\\](Image|video|gif|audio|3D_Model|download)[/\\]([^/\\]+)$/i);
  if (assetMatch) {
    const assetFile = assetMatch[2].toLowerCase();
    const scanForFileAsync = async (dir, depth = 0) => {
      if (depth > 6) return null;
      try {
        const entries = await fs.promises.readdir(dir, { withFileTypes: true });
        for (const ent of entries) {
          const full = path.join(dir, ent.name);
          if (ent.isFile() && ent.name.toLowerCase() === assetFile) return full;
          if (ent.isDirectory()) {
            const found = await scanForFileAsync(full, depth + 1);
            if (found) return found;
          }
        }
      } catch (e) {}
      return null;
    };

    const userBooksDirs = [
      safeJoinStorage('clientAssets', scopedUserFolder, 'books'),
      safeJoinStorage(scopedUserFolder, 'books')
    ].filter(Boolean);
    for (const userBooksDir of userBooksDirs) {
      if (await isDirAsync(userBooksDir)) {
        const found = await scanForFileAsync(userBooksDir);
        if (found) return sendStaticFile(res, found);
      }
    }
  }

  next();
};

// Shared express.static options with range headers (CORS origin strictly controlled by cors() middleware)
const staticConfig = {
  maxAge: '1d',
  setHeaders: (res) => {
    res.setHeader('Access-Control-Expose-Headers', 'Content-Length, Content-Range, ETag, Accept-Ranges');
  }
};

const mountStorageRoutes = (app) => {
  app.use('/storage', storageStaticMiddleware);
  app.use('/storage', express.static(storageRoot, staticConfig));
  app.use('/uploads', storageStaticMiddleware);
  app.use('/uploads', express.static(storageRoot, staticConfig));

  app.use(['/storage', '/uploads'], (req, res) => {
    res.status(404).json({ success: false, message: `Asset not found: ${req.path}` });
  });
};

module.exports = { mountStorageRoutes };
