const multer = require('multer');
const path = require('path');
const crypto = require('crypto');
const mongoose = require('mongoose');
const DesignerTemplate = require('../models/DesignerTemplate');
const {
  designerStorageRoot,
  sanitizeSegment,
  resolveTemplateStorageRelPath,
  initDesignerTemplateStorage,
  resolveAssetSubfolder
} = require('../utils/designerStorageHelper');

const lookupTemplateByParam = async (rawIdOrVId) => {
  const clean = String(rawIdOrVId || '').trim();
  if (!clean) return null;
  const query = mongoose.Types.ObjectId.isValid(clean)
    ? { $or: [{ _id: clean }, { bookVId: clean }] }
    : { bookVId: clean };
  return DesignerTemplate.findOne(query).select('bookVId templateCode title templateType folderName storagePath createdBy').lean();
};

const diskStorage = multer.diskStorage({
  destination: async (req, file, cb) => {
    try {
      const rawParam = req.params.bookVId || req.params.idOrVId;

      if (!req._designerStorageRelPath) {
        const doc = await lookupTemplateByParam(rawParam);
        const fallbackUserId = req.admin?.userID || req.admin?.emailId || 'ADMIN';
        req._designerTemplateDoc = doc;
        req._designerBookVId = doc?.bookVId || sanitizeSegment(rawParam);
        req._designerStorageRelPath = resolveTemplateStorageRelPath(
          doc || { bookVId: req._designerBookVId },
          fallbackUserId
        );
      }

      const { assetsDir } = initDesignerTemplateStorage(req._designerStorageRelPath);
      const subfolder = resolveAssetSubfolder(
        req.query?.type || req.body?.type || req.body?.assetType,
        file.mimetype,
        file.originalname
      );
      file._designerAssetSubfolder = subfolder;

      cb(null, path.join(assetsDir, subfolder));
    } catch (err) {
      cb(err);
    }
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const base =
      path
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
  uploadDesignerAsset
};
