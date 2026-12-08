const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const storageRoot = process.env.STORAGE_PATH
  ? path.resolve(process.env.STORAGE_PATH)
  : path.resolve(__dirname, '../../../../storage');

const designerStorageRoot = path.join(storageRoot, 'designer_templates');

const ensureDir = (dirPath) => {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
};

ensureDir(designerStorageRoot);

const sanitizeBookVId = (rawVId) => {
  const cleaned = String(rawVId || '').trim().replace(/[^a-zA-Z0-9_-]/g, '');
  return cleaned || 'default';
};

const diskStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    const bookVId = sanitizeBookVId(req.params.bookVId || req.params.idOrVId);
    req._designerBookVId = bookVId;
    const dest = path.join(designerStorageRoot, bookVId, 'assets');
    ensureDir(dest);
    cb(null, dest);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const base = path
      .basename(file.originalname || 'asset', ext)
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 50) || 'asset';
    const unique = crypto.randomBytes(4).toString('hex');
    cb(null, `${base}_${Date.now()}_${unique}${ext}`);
  }
});

const uploadDesignerAsset = multer({
  storage: diskStorage,
  limits: {
    fileSize: 100 * 1024 * 1024 // 100 MB per asset
  }
});

module.exports = {
  designerStorageRoot,
  sanitizeBookVId,
  uploadDesignerAsset
};
