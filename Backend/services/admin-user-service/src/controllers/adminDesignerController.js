const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const crypto = require('crypto');
const DesignerTemplate = require('../models/DesignerTemplate');
const DesignerFolder = require('../models/DesignerFolder');
const DesignerTemplateAsset = require('../models/DesignerTemplateAsset');
const DesignerCorrectionAsset = require('../models/DesignerCorrectionAsset');
const Template = require('../../../../shared/models/Template');
const TemplateAsset = require('../../../../shared/models/TemplateAsset');
const {
  sanitizeSegment,
  allocateDesignerStorageRelPath,
  resolveTemplateStorageRelPath,
  resolveDesignerAbsPath,
  initDesignerTemplateStorage,
  ensureCorrectionRefsDir,
  removeCorrectionRefsDir,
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
} = require('../utils/designerStorageHelper');

const mapSubfolderToAssetCategory = (subfolder = 'Image') => {
  const low = String(subfolder || '').toLowerCase();
  if (low === 'gif') return 'gif';
  if (low === 'video') return 'video';
  if (low === 'audio') return 'audio';
  if (low === 'download') return 'download';
  return 'images';
};

/**
 * Atomically append a template asset record into DesignerTemplateAsset (safe against concurrent uploads).
 */
const appendDesignerTemplateAsset = async ({
  bookVId,
  category,
  item,
  templateDoc = null,
  actor = {}
}) => {
  const pushUpdate = { $push: { [`assets.${category}`]: item } };
  const setOnInsert = {
    bookVId,
    templateId: templateDoc?._id || null,
    templateType: normalizeFolderTemplateType(templateDoc?.templateType || templateDoc?.type),
    templateTitle: templateDoc?.title || '',
    folderId: templateDoc?.folderId || null,
    folder_v_id: templateDoc?.folder_v_id || null,
    ownerUserId: templateDoc?.createdBy?.userId || actor.userId || '',
    ownerEmail: templateDoc?.createdBy?.email || actor.email || ''
  };

  try {
    return await DesignerTemplateAsset.findOneAndUpdate(
      { bookVId },
      { ...pushUpdate, $setOnInsert: setOnInsert },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
  } catch (err) {
    if (err?.code === 11000) {
      return await DesignerTemplateAsset.findOneAndUpdate(
        { bookVId },
        pushUpdate,
        { new: true }
      );
    }
    throw err;
  }
};

const syncTemplateAssetUrls = async ({
  bookVId,
  oldRelPath,
  newRelPath,
  templateTitle,
  folderId,
  folder_v_id
}) => {
  try {
    const assetDoc = await DesignerTemplateAsset.findOne({ bookVId });
    if (!assetDoc) return;

    const normOld = String(oldRelPath || '').replace(/\\/g, '/').replace(/^\/+/, '');
    const normNew = String(newRelPath || '').replace(/\\/g, '/').replace(/^\/+/, '');
    if (normOld && normNew && normOld !== normNew && assetDoc.assets) {
      const oldPrefix = `/storage/${normOld}/`;
      const newPrefix = `/storage/${normNew}/`;
      for (const cat of ['images', 'gif', 'video', 'audio', 'download']) {
        if (Array.isArray(assetDoc.assets[cat])) {
          assetDoc.assets[cat].forEach((item) => {
            if (typeof item.url === 'string' && item.url.includes(oldPrefix)) {
              item.url = item.url.split(oldPrefix).join(newPrefix);
            }
          });
        }
      }
      assetDoc.markModified('assets');
    }

    if (templateTitle !== undefined) assetDoc.templateTitle = templateTitle;
    if (folderId !== undefined) assetDoc.folderId = folderId;
    if (folder_v_id !== undefined) assetDoc.folder_v_id = folder_v_id;
    await assetDoc.save();

    const corrAssetDoc = await DesignerCorrectionAsset.findOne({ bookVId });
    if (corrAssetDoc) {
      if (normOld && normNew && normOld !== normNew && Array.isArray(corrAssetDoc.references)) {
        const oldPrefix = `/storage/${normOld}/`;
        const newPrefix = `/storage/${normNew}/`;
        corrAssetDoc.references.forEach((item) => {
          if (typeof item.url === 'string' && item.url.includes(oldPrefix)) {
            item.url = item.url.split(oldPrefix).join(newPrefix);
          }
        });
        corrAssetDoc.markModified('references');
      }
      if (templateTitle !== undefined) corrAssetDoc.templateTitle = templateTitle;
      await corrAssetDoc.save().catch(() => {});
    }
  } catch (err) {
    console.warn('[AdminDesignerController] syncTemplateAssetUrls warning:', err.message);
  }
};

const formatDisplayDate = (dateValue) => {
  if (!dateValue) return '';
  const date = new Date(dateValue);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  });
};

const getActor = (req) => ({
  adminId: String(req.admin?.id || ''),
  userId: String(req.admin?.userID || ''),
  name: String(req.admin?.name || 'Administrator'),
  email: String(req.admin?.emailId || '').toLowerCase()
});

const buildIdOrVIdQuery = (idOrVId) => {
  const clean = String(idOrVId || '').trim();
  if (mongoose.Types.ObjectId.isValid(clean)) {
    return { $or: [{ _id: clean }, { bookVId: clean }] };
  }
  return { bookVId: clean };
};

const generateBookVId = () => crypto.randomBytes(8).toString('hex');

const computeNextTemplateCode = async () => {
  const docs = await DesignerTemplate.find({}, 'templateCode').lean();
  const maxNum = docs.reduce((max, item) => {
    const m = String(item.templateCode || '').trim().match(/^DESIG-TP(\d+)$/i);
    return m ? Math.max(max, parseInt(m[1], 10)) : max;
  }, 0);
  return `DESIG-TP${String(maxNum + 1).padStart(2, '0')}`;
};

const formatTemplate = (doc, { includePages = false } = {}) => {
  if (!doc) return null;
  const obj = typeof doc.toObject === 'function' ? doc.toObject() : doc;
  const formatted = {
    id: String(obj._id),
    _id: String(obj._id),
    bookVId: obj.bookVId,
    templateCode: obj.templateCode,
    title: obj.title,
    templateType: obj.templateType || 'book',
    category: obj.category || 'Product Based',
    description: obj.description || '',
    pages: Number(obj.pages) || 20,
    pageSize: obj.pageSize || 'A4 (210 × 297 mm)',
    orientation: obj.orientation || 'Portrait',
    accentColor: obj.accentColor || '#EC5137',
    thumbnailUrl:
      obj.thumbnailUrl ||
      (obj.storagePath
        ? `/storage/${String(obj.storagePath).replace(/\\/g, '/').replace(/^\/+/, '')}/pages/Page 1.svg`
        : ''),
    storagePath: obj.storagePath || '',
    activePageIndex: Number(obj.activePageIndex) || 0,
    editorWidth: Number(obj.editorWidth) || 210,
    editorHeight: Number(obj.editorHeight) || 297,
    status: obj.status || 'Draft',
    rejectionNote: obj.rejectionNote || '',
    hasCorrections: Boolean(obj.hasCorrections),
    correctionResubmitted: Boolean(obj.correctionResubmitted),
    editedAfterApproval: Boolean(obj.editedAfterApproval),
    correctionNote: obj.correctionNote || '',
    corrections: Array.isArray(obj.corrections) ? obj.corrections : [],
    downloads: Number(obj.downloads) || 0,
    createdBy: obj.createdBy || null,
    submittedAt: obj.submittedAt || null,
    adminApprovedBy: obj.adminApprovedBy || null,
    adminApprovedAt: obj.adminApprovedAt || null,
    superAdminApprovedBy: obj.superAdminApprovedBy || null,
    superAdminApprovedAt: obj.superAdminApprovedAt || null,
    reviewedBy: obj.reviewedBy || null,
    reviewedAt: obj.reviewedAt || null,
    approvedAt: obj.approvedAt || null,
    isPublished: Boolean(obj.isPublished),
    publishedAt: obj.publishedAt || null,
    folderId: obj.folderId || null,
    folder_v_id: obj.folder_v_id || obj.folderId || null,
    folderName: obj.folderName || '',
    createdAt: obj.createdAt,
    updatedAt: obj.updatedAt,
    createdLabel: formatDisplayDate(obj.createdAt),
    updatedLabel: formatDisplayDate(obj.updatedAt),
    approvedLabel: obj.approvedAt ? formatDisplayDate(obj.approvedAt) : ''
  };

  if (includePages) {
    formatted.pagesData = Array.isArray(obj.pagesData) ? obj.pagesData : [];
  }

  return formatted;
};

/**
 * GET /api/admin/designer/templates
 */
const listTemplates = async (req, res) => {
  try {
    const { status, hasCorrections, category, search, mineOnly, scope } = req.query;
    const filter = {};

    if (status && status !== 'all') {
      filter.status = status;
    }

    const perms = Array.isArray(req.admin?.permissions) ? req.admin.permissions : [];
    const hasDesignerPerm = perms.some(
      (p) => p?.enabled && String(p.name || '').toLowerCase().trim() === 'designer'
    );
    const isManagementView =
      !req.admin?.isSuperAdmin &&
      mineOnly !== 'true' &&
      (scope === 'management' || !hasDesignerPerm);

    // Non-Super Admin reviewers (Admin) can view templates submitted for review, forwarded, approved, rejected, or in correction
    if (isManagementView) {
      const allowedAdminStatuses = ['Under Review', 'Admin Approved', 'Approved', 'Rejected'];
      if (status && allowedAdminStatuses.includes(status)) {
        filter.status = status;
      } else {
        filter.$and = filter.$and || [];
        filter.$and.push({
          $or: [
            { status: { $in: allowedAdminStatuses } },
            { hasCorrections: true }
          ]
        });
      }
    }

    if (hasCorrections === 'true') {
      filter.hasCorrections = true;
    } else if (hasCorrections === 'false') {
      filter.hasCorrections = false;
    }

    if (category && category !== 'all') {
      filter.category = category;
    }

    if (req.query.folderId) {
      filter.folderId = String(req.query.folderId).trim();
    }

    if (mineOnly === 'true' || (!req.admin?.isSuperAdmin && !isManagementView)) {
      const actor = getActor(req);
      const mineOr = [];
      if (actor.email) mineOr.push({ 'createdBy.email': actor.email });
      if (actor.userId) mineOr.push({ 'createdBy.userId': actor.userId });
      if (mineOr.length > 0) {
        filter.$and = filter.$and || [];
        filter.$and.push({ $or: mineOr });
      } else if (!req.admin?.isSuperAdmin) {
        return res.json({ success: true, total: 0, templates: [], nextTemplateCode: await computeNextTemplateCode() });
      }
    }

    if (search && String(search).trim()) {
      const q = String(search).trim();
      filter.$and = filter.$and || [];
      filter.$and.push({
        $or: [
          { title: { $regex: q, $options: 'i' } },
          { templateCode: { $regex: q, $options: 'i' } },
          { category: { $regex: q, $options: 'i' } },
          { bookVId: { $regex: q, $options: 'i' } }
        ]
      });
    }

    const [docs, nextTemplateCode] = await Promise.all([
      DesignerTemplate.find(filter)
        .select('-pagesData')
        .sort({ createdAt: -1 })
        .lean(),
      scope === 'management' ? Promise.resolve(null) : computeNextTemplateCode()
    ]);

    return res.json({
      success: true,
      total: docs.length,
      ...(nextTemplateCode ? { nextTemplateCode } : {}),
      templates: docs.map((d) => formatTemplate(d))
    });
  } catch (error) {
    console.error('[AdminDesignerController] listTemplates error:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to fetch designer templates',
      error: error.message
    });
  }
};

/**
 * GET /api/admin/designer/templates/next-code
 */
const getNextTemplateCode = async (req, res) => {
  try {
    const nextTemplateCode = await computeNextTemplateCode();
    return res.json({ success: true, nextTemplateCode });
  } catch (error) {
    console.error('[AdminDesignerController] getNextTemplateCode error:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to generate next template code',
      error: error.message
    });
  }
};

/**
 * POST /api/admin/designer/templates
 */
const createTemplate = async (req, res) => {
  try {
    const payload = req.body || {};
    const title = String(payload.title || '').trim();

    if (!title) {
      return res.status(400).json({
        success: false,
        message: 'Template title is required.'
      });
    }

    const templateCode = payload.templateCode
      ? String(payload.templateCode).trim().toUpperCase()
      : await computeNextTemplateCode();

    const bookVId = payload.bookVId
      ? sanitizeSegment(payload.bookVId)
      : generateBookVId();

    const folderTypeKey = String(payload.templateType || payload.type || '').toLowerCase().includes('pop')
      ? 'popup'
      : 'book';

    let folderId = payload.folderId ? String(payload.folderId).trim() : null;
    let folder_v_id = null;
    let folderName = '';
    if (folderId) {
      const folderDoc = await DesignerFolder.findById(folderId).lean().catch(() => null);
      if (folderDoc && (folderDoc.templateType || 'book') === folderTypeKey) {
        folderName = folderDoc.name;
        folder_v_id = folderDoc.fol_v_id || String(folderDoc._id);
      } else {
        folderId = null;
      }
    }
    if (!folderId) {
      const defaultFolder = await ensureDefaultFolderForActor(req, folderTypeKey);
      if (defaultFolder) {
        folderId = String(defaultFolder._id);
        folder_v_id = defaultFolder.fol_v_id || String(defaultFolder._id);
        folderName = defaultFolder.name;
      }
    }

    const orientation = payload.orientation === 'Landscape' ? 'Landscape' : 'Portrait';
    const actor = getActor(req);
    const existingPaths = await DesignerTemplate.distinct('storagePath');
    const storagePath = allocateDesignerStorageRelPath(
      actor.userId || actor.email || 'ADMIN',
      title,
      existingPaths,
      folderTypeKey,
      folderName || 'default'
    );
    initDesignerTemplateStorage(storagePath);

    const templateType = payload.templateType === 'popup' ? 'popup' : 'book';
    const resolvedDims = resolveEditorDimensions(payload.pageSize, orientation);
    const created = await DesignerTemplate.create({
      bookVId,
      templateCode,
      title,
      templateType,
      category: payload.category || 'Product Based',
      description: String(payload.description || '').trim(),
      pages: templateType === 'popup' ? 1 : Math.max(4, Number(payload.pages) || 20),
      pageSize: payload.pageSize || 'A4 (210 × 297 mm)',
      orientation,
      accentColor: payload.accentColor || '#EC5137',
      thumbnailUrl: payload.thumbnailUrl || '',
      storagePath,
      editorWidth: Number(payload.editorWidth) || resolvedDims.width,
      editorHeight: Number(payload.editorHeight) || resolvedDims.height,
      status: 'Draft',
      hasCorrections: false,
      correctionNote: '',
      downloads: 0,
      createdBy: actor,
      folderId,
      folder_v_id,
      folderName
    });

    return res.status(201).json({
      success: true,
      message: 'Template draft created successfully.',
      template: formatTemplate(created, { includePages: true })
    });
  } catch (error) {
    if (error?.code === 11000) {
      return res.status(409).json({
        success: false,
        message: 'A template with this templateCode or bookVId already exists.'
      });
    }
    console.error('[AdminDesignerController] createTemplate error:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to create designer template',
      error: error.message
    });
  }
};

/**
 * GET /api/admin/designer/templates/:idOrVId
 */
const getTemplateById = async (req, res) => {
  try {
    const doc = await DesignerTemplate.findOne(buildIdOrVIdQuery(req.params.idOrVId)).lean();
    if (!doc) {
      return res.status(404).json({
        success: false,
        message: 'Designer template not found.'
      });
    }

    if (!req.admin?.isSuperAdmin) {
      const actor = getActor(req);
      const isCreator =
        (actor.email && doc.createdBy?.email === actor.email) ||
        (actor.userId && doc.createdBy?.userId === actor.userId);
      const isVisibleToAdmin =
        doc.status === 'Under Review' ||
        doc.status === 'Admin Approved' ||
        doc.status === 'Approved' ||
        doc.status === 'Rejected' ||
        Boolean(doc.hasCorrections);
      if (!isCreator && !isVisibleToAdmin) {
        return res.status(403).json({
          success: false,
          message: 'This template has not been submitted for review yet.'
        });
      }
    }

    return res.json({
      success: true,
      template: formatTemplate(doc, { includePages: true })
    });
  } catch (error) {
    console.error('[AdminDesignerController] getTemplateById error:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to fetch designer template',
      error: error.message
    });
  }
};

/**
 * PATCH /api/admin/designer/templates/:idOrVId
 */
const updateTemplate = async (req, res) => {
  try {
    const doc = await DesignerTemplate.findOne(buildIdOrVIdQuery(req.params.idOrVId));
    if (!doc) {
      return res.status(404).json({
        success: false,
        message: 'Designer template not found.'
      });
    }

    const payload = req.body || {};
    const previousTitle = doc.title;
    const ownerUserId =
      doc.createdBy?.userId || req.admin?.userID || req.admin?.emailId || 'ADMIN';
    const oldRelStoragePath = resolveTemplateStorageRelPath(doc, ownerUserId);

    const updatableFields = [
      'title',
      'templateType',
      'category',
      'description',
      'pageSize',
      'orientation',
      'accentColor',
      'thumbnailUrl',
      'editorWidth',
      'editorHeight'
    ];

    updatableFields.forEach((field) => {
      if (payload[field] !== undefined) {
        doc[field] = typeof payload[field] === 'string' ? payload[field].trim() : payload[field];
      }
    });

    if (payload.pages !== undefined) {
      doc.pages = Math.max(1, Number(payload.pages) || doc.pages);
    }

    if (payload.templateCode !== undefined && String(payload.templateCode).trim()) {
      doc.templateCode = String(payload.templateCode).trim().toUpperCase();
    }

    if (payload.status === 'Under Review') {
      doc.status = 'Under Review';
      doc.hasCorrections = false;
      doc.submittedAt = new Date();
    } else if (payload.status === 'Draft') {
      doc.status = 'Draft';
    }

    let relStoragePath = oldRelStoragePath;
    if (payload.title !== undefined && doc.title && doc.title !== previousTitle) {
      const existingPaths = await DesignerTemplate.find({ _id: { $ne: doc._id } }).distinct('storagePath');
      const docFolderType = String(doc.templateType || doc.type || '').toLowerCase().includes('pop') ? 'popup' : 'book';
      const targetRelPath = allocateDesignerStorageRelPath(
        ownerUserId,
        doc.title,
        existingPaths,
        docFolderType,
        doc.folderName || 'default'
      );
      if (targetRelPath && targetRelPath !== oldRelStoragePath) {
        const renamed = await renameTemplateStorage({
          oldRelPath: oldRelStoragePath,
          newRelPath: targetRelPath,
          pagesData: doc.pagesData,
          thumbnailUrl: doc.thumbnailUrl
        });
        relStoragePath = renamed.storagePath;
        doc.pagesData = renamed.pagesData;
        doc.thumbnailUrl = renamed.thumbnailUrl;
        doc.storagePath = relStoragePath;
        await syncTemplateAssetUrls({
          bookVId: doc.bookVId,
          oldRelPath: oldRelStoragePath,
          newRelPath: relStoragePath,
          templateTitle: doc.title
        });
      }
    } else if (payload.title !== undefined && doc.title && doc.title !== previousTitle) {
      await DesignerTemplateAsset.updateOne(
        { bookVId: doc.bookVId },
        { $set: { templateTitle: doc.title } }
      ).catch(() => {});
    }

    if (!doc.storagePath) {
      doc.storagePath = relStoragePath;
    }

    const normStorage = String(relStoragePath || '').replace(/\\/g, '/').replace(/^\/+/, '');
    if (
      normStorage &&
      Array.isArray(doc.pagesData) &&
      doc.pagesData[0]?.html?.trim() &&
      (!doc.thumbnailUrl || doc.thumbnailUrl.endsWith('/pages/Page 1.svg'))
    ) {
      doc.thumbnailUrl = `/storage/${normStorage}/pages/Page 1.svg`;
    }

    const extractedAssets = [];
    const savedBase64Map = new Map();
    doc.pagesData = doc.pagesData.map((p, index) => ({
      ...p,
      html: extractAndSaveDesignerPopupSvgs({
        svgContent: p.html,
        pageVId: p.v_id || p.id,
        pageNumber: index + 1,
        relStoragePath,
        extractedAssets,
        savedBase64Map
      })
    }));

    const { allReferencedSvgs } = await writeTemplatePagesToDisk(relStoragePath, doc.pagesData);

    // Sync popup-extracted assets to DesignerTemplateAsset and clean up orphaned popup assets
    try {
      const actor = getActor(req);
      let assetDoc = await DesignerTemplateAsset.findOne({ bookVId: doc.bookVId });
      const existingNames = new Set();
      if (assetDoc?.assets) {
        for (const cat of ['images', 'gif', 'video', 'audio', 'download']) {
          for (const item of assetDoc.assets[cat] || []) {
            if (item?.filename) existingNames.add(String(item.filename).toLowerCase());
          }
        }
      }

      for (const extItem of extractedAssets) {
        const lowerName = String(extItem.filename || '').toLowerCase();
        if (!lowerName || existingNames.has(lowerName)) continue;
        existingNames.add(lowerName);
        const category = mapSubfolderToAssetCategory(extItem.subfolder);
        await appendDesignerTemplateAsset({
          bookVId: doc.bookVId,
          category,
          item: {
            file_v_id: crypto.randomBytes(6).toString('hex'),
            originalName: extItem.originalName,
            filename: extItem.filename,
            subfolder: extItem.subfolder,
            page_v_id: extItem.page_v_id || 'popup',
            url: extItem.url,
            mimetype: extItem.mimetype || '',
            size: extItem.size || 0,
            timestamp: new Date()
          },
          templateDoc: doc,
          actor
        });
      }

      if (allReferencedSvgs) {
        assetDoc = await DesignerTemplateAsset.findOne({ bookVId: doc.bookVId });
        if (assetDoc?.assets) {
          let modified = false;
          const templateAbsDir = resolveDesignerAbsPath(relStoragePath);
          for (const cat of ['images', 'gif', 'video', 'audio', 'download']) {
            const list = Array.isArray(assetDoc.assets[cat]) ? assetDoc.assets[cat] : [];
            const kept = [];
            for (const item of list) {
              const fn = String(item?.filename || '');
              const isPopupOrEmbedded =
                (item?.page_v_id && item.page_v_id !== 'global') ||
                fn.startsWith('svg_embedded_') ||
                fn.startsWith('asset_');
              if (isPopupOrEmbedded && fn && !allReferencedSvgs.includes(fn.toLowerCase())) {
                modified = true;
                const sub = item.subfolder || 'Image';
                const physPath = path.join(templateAbsDir, 'assets', sub, fn);
                await fs.promises.rm(physPath, { force: true }).catch(() => {});
              } else {
                kept.push(item);
              }
            }
            if (kept.length !== list.length) {
              assetDoc.assets[cat] = kept;
            }
          }
          if (modified) {
            assetDoc.markModified('assets');
            await assetDoc.save().catch(() => {});
          }
        }
      }
    } catch (assetSyncErr) {
      console.warn('[AdminDesignerController] popup asset sync warning:', assetSyncErr.message);
    }

    await doc.save();

    return res.json({
      success: true,
      message: 'Template updated successfully.',
      template: formatTemplate(doc)
    });
  } catch (error) {
    if (error?.code === 11000) {
      return res.status(409).json({
        success: false,
        message: 'Template code already in use.'
      });
    }
    console.error('[AdminDesignerController] updateTemplate error:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to update designer template',
      error: error.message
    });
  }
};

/**
 * POST /api/admin/designer/templates/:idOrVId/duplicate
 */
const duplicateTemplate = async (req, res) => {
  try {
    const source = await DesignerTemplate.findOne(buildIdOrVIdQuery(req.params.idOrVId)).lean();
    if (!source) {
      return res.status(404).json({
        success: false,
        message: 'Source template not found.'
      });
    }

    const nextCode = await computeNextTemplateCode();
    const newBookVId = generateBookVId();
    const actor = getActor(req);

    const srcStoragePath = resolveTemplateStorageRelPath(
      source,
      source.createdBy?.userId || 'ADMIN'
    );
    const existingPaths = await DesignerTemplate.distinct('storagePath');
    const copyTitle = `${source.title} (Copy)`;
    const srcFolderType = String(source.templateType || source.type || '').toLowerCase().includes('pop') ? 'popup' : 'book';
    const destStoragePath = allocateDesignerStorageRelPath(
      actor.userId || actor.email || 'ADMIN',
      copyTitle,
      existingPaths,
      srcFolderType,
      source.folderName || 'default'
    );

    const rawClonedPages = Array.isArray(source.pagesData)
      ? source.pagesData.map((p, idx) => ({
          ...p,
          v_id: `page_${idx + 1}_${newBookVId}`
        }))
      : [];

    const clonedPages = await copyTemplateStorage(
      srcStoragePath,
      destStoragePath,
      rawClonedPages
    );

    const copy = await DesignerTemplate.create({
      bookVId: newBookVId,
      templateCode: nextCode,
      title: `${source.title} (Copy)`,
      category: source.category,
      description: source.description,
      pages: source.pages,
      pageSize: source.pageSize,
      orientation: source.orientation,
      accentColor: source.accentColor,
      thumbnailUrl: source.thumbnailUrl,
      storagePath: destStoragePath,
      pagesData: clonedPages,
      activePageIndex: 0,
      editorWidth: source.editorWidth,
      editorHeight: source.editorHeight,
      status: 'Draft',
      hasCorrections: false,
      correctionNote: '',
      downloads: 0,
      createdBy: actor,
      folderId: source.folderId || null,
      folder_v_id: source.folder_v_id || null,
      folderName: source.folderName || ''
    });

    const sourceAssetDoc = await DesignerTemplateAsset.findOne({ bookVId: source.bookVId }).lean().catch(() => null);
    if (sourceAssetDoc?.assets) {
      const oldPrefix = `/storage/${String(srcStoragePath).replace(/\\/g, '/').replace(/^\/+/, '')}/`;
      const newPrefix = `/storage/${String(destStoragePath).replace(/\\/g, '/').replace(/^\/+/, '')}/`;
      const clonedAssets = {};
      for (const cat of ['images', 'gif', 'video', 'audio', 'download']) {
        clonedAssets[cat] = Array.isArray(sourceAssetDoc.assets[cat])
          ? sourceAssetDoc.assets[cat].map((item) => ({
              ...item,
              _id: undefined,
              file_v_id: crypto.randomBytes(6).toString('hex'),
              url: typeof item.url === 'string' ? item.url.split(oldPrefix).join(newPrefix) : item.url
            }))
          : [];
      }
      await DesignerTemplateAsset.create({
        bookVId: newBookVId,
        templateId: copy._id,
        templateType: normalizeFolderTemplateType(copy.templateType || copy.type),
        templateTitle: copy.title,
        folderId: copy.folderId || null,
        folder_v_id: copy.folder_v_id || null,
        ownerUserId: actor.userId || '',
        ownerEmail: actor.email || '',
        assets: clonedAssets
      }).catch(() => {});
    }

    return res.status(201).json({
      success: true,
      message: 'Template duplicated as Draft.',
      template: formatTemplate(copy)
    });
  } catch (error) {
    console.error('[AdminDesignerController] duplicateTemplate error:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to duplicate designer template',
      error: error.message
    });
  }
};

/**
 * DELETE /api/admin/designer/templates/:idOrVId
 */
const deleteTemplate = async (req, res) => {
  try {
    const query = buildIdOrVIdQuery(req.params.idOrVId);
    const existing = await DesignerTemplate.findOne(query).lean();
    if (!existing) {
      return res.status(404).json({
        success: false,
        message: 'Designer template not found.'
      });
    }

    const hasTemplateManagement =
      Array.isArray(req.admin?.permissions) &&
      req.admin.permissions.some(
        (p) => p.enabled && String(p.name || '').toLowerCase().trim() === 'template management'
      );
    const canDeleteReviewedTemplate = Boolean(req.admin?.isSuperAdmin || hasTemplateManagement);

    const isCreatorDeletable =
      existing.status === 'Rejected' ||
      (existing.status === 'Draft' && !existing.hasCorrections);

    if (!canDeleteReviewedTemplate && !isCreatorDeletable) {
      return res.status(403).json({
        success: false,
        message: 'Access denied: Only Admin or Super Admin can delete submitted, correction-pending, or approved templates.'
      });
    }

    const doc = await DesignerTemplate.findOneAndDelete({ _id: existing._id }).lean();
    if (!doc) {
      return res.status(404).json({
        success: false,
        message: 'Designer template not found.'
      });
    }

    await deleteTemplateStorage(doc.storagePath, doc.bookVId, doc);
    await DesignerTemplateAsset.deleteOne({ bookVId: doc.bookVId }).catch(() => {});
    await DesignerCorrectionAsset.deleteOne({ bookVId: doc.bookVId }).catch(() => {});

    return res.json({
      success: true,
      message: 'Designer template deleted.',
      deletedId: String(doc._id),
      bookVId: doc.bookVId
    });
  } catch (error) {
    console.error('[AdminDesignerController] deleteTemplate error:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to delete designer template',
      error: error.message
    });
  }
};

/**
 * PUT /api/admin/designer/templates/:bookVId/pages
 */
const saveTemplatePages = async (req, res) => {
  try {
    const doc = await DesignerTemplate.findOne(buildIdOrVIdQuery(req.params.bookVId));
    if (!doc) {
      return res.status(404).json({
        success: false,
        message: 'Designer template not found.'
      });
    }

    const {
      pages,
      pagesData,
      activePageIndex,
      pageName,
      width,
      height,
      thumbnailUrl
    } = req.body || {};

    const rawIncomingPages = Array.isArray(pagesData) ? pagesData : Array.isArray(pages) ? pages : null;
    if (!rawIncomingPages) {
      return res.status(400).json({
        success: false,
        message: 'pagesData (or pages) array is required.'
      });
    }

    const incomingPages = doc.templateType === 'popup'
      ? rawIncomingPages.slice(0, 1)
      : rawIncomingPages;

    doc.pagesData = incomingPages.map((p, index) => ({
      id: String(p?.id || p?.v_id || `page_${index + 1}_${doc.bookVId}`),
      v_id: String(p?.v_id || p?.id || `page_${index + 1}_${doc.bookVId}`),
      name: String(p?.name || `Page ${index + 1}`),
      html: typeof p?.html === 'string' ? p.html : '',
      layers: Array.isArray(p?.layers) ? p.layers : []
    }));

    if (incomingPages.length > 0) {
      doc.pages = incomingPages.length;
    }

    if (activePageIndex !== undefined) {
      doc.activePageIndex = Math.max(0, Number(activePageIndex) || 0);
    }
    if (width !== undefined && Number(width) > 0) {
      doc.editorWidth = Number(width);
    }
    if (height !== undefined && Number(height) > 0) {
      doc.editorHeight = Number(height);
    }
    const previousTitle = doc.title;
    const ownerUserId =
      doc.createdBy?.userId || req.admin?.userID || req.admin?.emailId || 'ADMIN';
    const oldRelStoragePath = resolveTemplateStorageRelPath(doc, ownerUserId);

    const nextTitle = typeof pageName === 'string' ? pageName.trim() : '';
    if (nextTitle && (!doc.title || (nextTitle !== doc.title && nextTitle !== 'Untitled Template'))) {
      doc.title = nextTitle;
    }
    if (typeof thumbnailUrl === 'string' && thumbnailUrl.trim()) {
      doc.thumbnailUrl = thumbnailUrl.trim();
    }

    if (doc.status === 'Approved') {
      doc.editedAfterApproval = true;
    }

    let relStoragePath = oldRelStoragePath;
    if (doc.title && doc.title !== previousTitle) {
      const existingPaths = await DesignerTemplate.find({ _id: { $ne: doc._id } }).distinct('storagePath');
      const docFolderType = normalizeFolderTemplateType(doc.templateType || doc.type);
      const targetRelPath = allocateDesignerStorageRelPath(
        ownerUserId,
        doc.title,
        existingPaths,
        docFolderType,
        doc.folderName || 'default'
      );
      if (targetRelPath && targetRelPath !== oldRelStoragePath) {
        const renamed = await renameTemplateStorage({
          oldRelPath: oldRelStoragePath,
          newRelPath: targetRelPath,
          pagesData: doc.pagesData,
          thumbnailUrl: doc.thumbnailUrl
        });
        relStoragePath = renamed.storagePath;
        doc.pagesData = renamed.pagesData;
        doc.thumbnailUrl = renamed.thumbnailUrl;
        doc.storagePath = relStoragePath;
        await syncTemplateAssetUrls({
          bookVId: doc.bookVId,
          oldRelPath: oldRelStoragePath,
          newRelPath: relStoragePath,
          templateTitle: doc.title
        });
      }
    } else if (doc.title && doc.title !== previousTitle) {
      await DesignerTemplateAsset.updateOne(
        { bookVId: doc.bookVId },
        { $set: { templateTitle: doc.title } }
      ).catch(() => {});
    }
    if (!doc.storagePath) {
      doc.storagePath = relStoragePath;
    }

    const normStorage = String(relStoragePath || '').replace(/\\/g, '/').replace(/^\/+/, '');
    if (
      normStorage &&
      Array.isArray(doc.pagesData) &&
      doc.pagesData[0]?.html?.trim() &&
      (!doc.thumbnailUrl || doc.thumbnailUrl.endsWith('/pages/Page 1.svg'))
    ) {
      doc.thumbnailUrl = `/storage/${normStorage}/pages/Page 1.svg`;
    }

    const extractedAssets = [];
    const savedBase64Map = new Map();
    doc.pagesData = doc.pagesData.map((p, index) => ({
      ...p,
      html: extractAndSaveDesignerPopupSvgs({
        svgContent: p.html,
        pageVId: p.v_id || p.id,
        pageNumber: index + 1,
        relStoragePath,
        extractedAssets,
        savedBase64Map
      })
    }));

    const { allReferencedSvgs } = await writeTemplatePagesToDisk(relStoragePath, doc.pagesData);

    // Sync popup-extracted assets to DesignerTemplateAsset and clean up orphaned popup assets
    try {
      const actor = getActor(req);
      let assetDoc = await DesignerTemplateAsset.findOne({ bookVId: doc.bookVId });
      const existingNames = new Set();
      if (assetDoc?.assets) {
        for (const cat of ['images', 'gif', 'video', 'audio', 'download']) {
          for (const item of assetDoc.assets[cat] || []) {
            if (item?.filename) existingNames.add(String(item.filename).toLowerCase());
          }
        }
      }

      for (const extItem of extractedAssets) {
        const lowerName = String(extItem.filename || '').toLowerCase();
        if (!lowerName || existingNames.has(lowerName)) continue;
        existingNames.add(lowerName);
        const category = mapSubfolderToAssetCategory(extItem.subfolder);
        await appendDesignerTemplateAsset({
          bookVId: doc.bookVId,
          category,
          item: {
            file_v_id: crypto.randomBytes(6).toString('hex'),
            originalName: extItem.originalName,
            filename: extItem.filename,
            subfolder: extItem.subfolder,
            page_v_id: extItem.page_v_id || 'popup',
            url: extItem.url,
            mimetype: extItem.mimetype || '',
            size: extItem.size || 0,
            timestamp: new Date()
          },
          templateDoc: doc,
          actor
        });
      }

      if (allReferencedSvgs) {
        assetDoc = await DesignerTemplateAsset.findOne({ bookVId: doc.bookVId });
        if (assetDoc?.assets) {
          let modified = false;
          const templateAbsDir = resolveDesignerAbsPath(relStoragePath);
          for (const cat of ['images', 'gif', 'video', 'audio', 'download']) {
            const list = Array.isArray(assetDoc.assets[cat]) ? assetDoc.assets[cat] : [];
            const kept = [];
            for (const item of list) {
              const fn = String(item?.filename || '');
              const isPopupOrEmbedded =
                (item?.page_v_id && item.page_v_id !== 'global') ||
                fn.startsWith('svg_embedded_') ||
                fn.startsWith('asset_');
              if (isPopupOrEmbedded && fn && !allReferencedSvgs.includes(fn.toLowerCase())) {
                modified = true;
                const sub = item.subfolder || 'Image';
                const physPath = path.join(templateAbsDir, 'assets', sub, fn);
                await fs.promises.rm(physPath, { force: true }).catch(() => {});
              } else {
                kept.push(item);
              }
            }
            if (kept.length !== list.length) {
              assetDoc.assets[cat] = kept;
            }
          }
          if (modified) {
            assetDoc.markModified('assets');
            await assetDoc.save().catch(() => {});
          }
        }
      }
    } catch (assetSyncErr) {
      console.warn('[AdminDesignerController] popup asset sync warning:', assetSyncErr.message);
    }

    await doc.save();

    return res.json({
      success: true,
      message: 'Template pages saved.',
      pagesCount: doc.pages,
      template: formatTemplate(doc)
    });
  } catch (error) {
    console.error('[AdminDesignerController] saveTemplatePages error:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to save template pages',
      error: error.message
    });
  }
};

/**
 * POST /api/admin/designer/templates/:bookVId/assets
 */
const uploadTemplateAssets = async (req, res) => {
  try {
    const files = Array.isArray(req.files)
      ? req.files
      : req.file
        ? [req.file]
        : [];

    if (files.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'No asset file provided.'
      });
    }

    const relStoragePath =
      req._designerStorageRelPath ||
      resolveTemplateStorageRelPath(
        { bookVId: sanitizeSegment(req.params.bookVId) },
        req.admin?.userID || req.admin?.emailId || 'ADMIN'
      );

    if (req._designerTemplateDoc && !req._designerTemplateDoc.storagePath) {
      await DesignerTemplate.updateOne(
        { _id: req._designerTemplateDoc._id },
        { $set: { storagePath: relStoragePath } }
      ).catch(() => {});
    }

    const actor = getActor(req);
    const tplDoc =
      req._designerTemplateDoc ||
      (await DesignerTemplate.findOne({ bookVId: sanitizeSegment(req.params.bookVId) }).lean().catch(() => null));
    const targetBookVId = tplDoc?.bookVId || sanitizeSegment(req.params.bookVId);

    const uploaded = [];
    for (const file of files) {
      const subfolder = file._designerAssetSubfolder || 'Image';
      const url = `/storage/${relStoragePath}/assets/${subfolder}/${file.filename}`;
      const category = mapSubfolderToAssetCategory(subfolder);
      const savedDoc = await appendDesignerTemplateAsset({
        bookVId: targetBookVId,
        category,
        item: {
          file_v_id: crypto.randomBytes(6).toString('hex'),
          originalName: file.originalname,
          filename: file.filename,
          subfolder,
          page_v_id: req.body?.page_v_id || 'global',
          url,
          mimetype: file.mimetype,
          size: file.size,
          timestamp: new Date()
        },
        templateDoc: tplDoc,
        actor
      });
      const catArr = savedDoc?.assets?.[category] || [];
      const savedItem = catArr[catArr.length - 1];
      uploaded.push({
        file_v_id: savedItem?.file_v_id || '',
        url,
        filename: file.filename,
        originalName: file.originalname,
        mimetype: file.mimetype,
        size: file.size,
        subfolder
      });
    }

    return res.status(201).json({
      success: true,
      url: uploaded[0].url,
      file: uploaded[0],
      files: uploaded
    });
  } catch (error) {
    console.error('[AdminDesignerController] uploadTemplateAssets error:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to upload template asset',
      error: error.message
    });
  }
};

/**
 * GET /api/admin/designer/templates/:bookVId/assets
 */
const listTemplateAssets = async (req, res) => {
  try {
    const bookVId = sanitizeSegment(req.params.bookVId);
    const assetDoc = await DesignerTemplateAsset.findOne({ bookVId }).lean();
    return res.json({
      success: true,
      bookVId,
      assets: assetDoc?.assets || { images: [], gif: [], video: [], audio: [], download: [] }
    });
  } catch (error) {
    console.error('[AdminDesignerController] listTemplateAssets error:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to fetch template assets',
      error: error.message
    });
  }
};

/**
 * DELETE /api/admin/designer/templates/:bookVId/assets/:fileName
 */
const deleteTemplateAsset = async (req, res) => {
  try {
    const bookVId = sanitizeSegment(req.params.bookVId);
    const target = String(req.params.fileName || '').trim();
    if (!target) {
      return res.status(400).json({ success: false, message: 'Asset identifier is required.' });
    }

    const assetDoc = await DesignerTemplateAsset.findOne({ bookVId });
    if (!assetDoc) {
      return res.status(404).json({ success: false, message: 'Template asset record not found.' });
    }

    let removedItem = null;
    for (const cat of ['images', 'gif', 'video', 'audio', 'download']) {
      const list = Array.isArray(assetDoc.assets?.[cat]) ? assetDoc.assets[cat] : [];
      const idx = list.findIndex((i) => i.filename === target || i.file_v_id === target);
      if (idx !== -1) {
        removedItem = list[idx];
        list.splice(idx, 1);
        assetDoc.markModified('assets');
        break;
      }
    }

    if (!removedItem) {
      return res.status(404).json({ success: false, message: 'Asset not found.' });
    }

    await assetDoc.save();

    const tplDoc = await DesignerTemplate.findOne({ bookVId }).lean().catch(() => null);
    if (tplDoc) {
      const rel = resolveTemplateStorageRelPath(tplDoc, tplDoc.createdBy?.userId || 'ADMIN');
      const absFile = path.join(resolveDesignerAbsPath(rel), 'assets', removedItem.subfolder || 'Image', removedItem.filename);
      if (fs.existsSync(absFile)) {
        await fs.promises.unlink(absFile).catch(() => {});
      }
    }

    return res.json({
      success: true,
      message: 'Template asset deleted.',
      filename: removedItem.filename
    });
  } catch (error) {
    console.error('[AdminDesignerController] deleteTemplateAsset error:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to delete template asset',
      error: error.message
    });
  }
};

/**
 * POST /api/admin/designer/templates/:idOrVId/submit
 */
const submitTemplateForReview = async (req, res) => {
  try {
    const doc = await DesignerTemplate.findOne(buildIdOrVIdQuery(req.params.idOrVId));
    if (!doc) {
      return res.status(404).json({
        success: false,
        message: 'Designer template not found.'
      });
    }

    const isCorrectionSubmission =
      Boolean(req.body?.isCorrectionSubmission) ||
      Boolean(doc.hasCorrections) ||
      (Array.isArray(doc.corrections) && doc.corrections.some((c) => c && c.status === 'Pending'));

    doc.status = 'Under Review';
    doc.adminApprovedBy = undefined;
    doc.adminApprovedAt = null;
    doc.superAdminApprovedBy = undefined;
    doc.superAdminApprovedAt = null;
    doc.approvedAt = null;
    doc.hasCorrections = false;
    doc.correctionResubmitted = isCorrectionSubmission;
    doc.editedAfterApproval = false;
    doc.rejectionNote = '';
    doc.submittedAt = new Date();

    if (isCorrectionSubmission && Array.isArray(doc.corrections) && doc.corrections.length > 0) {
      doc.corrections = doc.corrections.map((c) => ({
        ...(typeof c.toObject === 'function' ? c.toObject() : c),
        status: c?.status === 'Resolved' ? 'Resolved' : 'Completed'
      }));
    }
    const relStoragePath = resolveTemplateStorageRelPath(
      doc,
      req.admin?.userID || req.admin?.emailId || 'ADMIN'
    );
    if (!doc.storagePath) {
      doc.storagePath = relStoragePath;
    }

    const normStorage = String(relStoragePath || '').replace(/\\/g, '/').replace(/^\/+/, '');
    if (
      normStorage &&
      Array.isArray(doc.pagesData) &&
      doc.pagesData[0]?.html?.trim() &&
      (!doc.thumbnailUrl || doc.thumbnailUrl.endsWith('/pages/Page 1.svg'))
    ) {
      doc.thumbnailUrl = `/storage/${normStorage}/pages/Page 1.svg`;
    }

    const extractedAssets = [];
    const savedBase64Map = new Map();
    doc.pagesData = doc.pagesData.map((p, index) => ({
      ...p,
      html: extractAndSaveDesignerPopupSvgs({
        svgContent: p.html,
        pageVId: p.v_id || p.id,
        pageNumber: index + 1,
        relStoragePath,
        extractedAssets,
        savedBase64Map
      })
    }));

    const { allReferencedSvgs } = await writeTemplatePagesToDisk(relStoragePath, doc.pagesData);

    // Sync popup-extracted assets to DesignerTemplateAsset and clean up orphaned popup assets
    try {
      const actor = getActor(req);
      let assetDoc = await DesignerTemplateAsset.findOne({ bookVId: doc.bookVId });
      const existingNames = new Set();
      if (assetDoc?.assets) {
        for (const cat of ['images', 'gif', 'video', 'audio', 'download']) {
          for (const item of assetDoc.assets[cat] || []) {
            if (item?.filename) existingNames.add(String(item.filename).toLowerCase());
          }
        }
      }

      for (const extItem of extractedAssets) {
        const lowerName = String(extItem.filename || '').toLowerCase();
        if (!lowerName || existingNames.has(lowerName)) continue;
        existingNames.add(lowerName);
        const category = mapSubfolderToAssetCategory(extItem.subfolder);
        await appendDesignerTemplateAsset({
          bookVId: doc.bookVId,
          category,
          item: {
            file_v_id: crypto.randomBytes(6).toString('hex'),
            originalName: extItem.originalName,
            filename: extItem.filename,
            subfolder: extItem.subfolder,
            page_v_id: extItem.page_v_id || 'popup',
            url: extItem.url,
            mimetype: extItem.mimetype || '',
            size: extItem.size || 0,
            timestamp: new Date()
          },
          templateDoc: doc,
          actor
        });
      }

      if (allReferencedSvgs) {
        assetDoc = await DesignerTemplateAsset.findOne({ bookVId: doc.bookVId });
        if (assetDoc?.assets) {
          let modified = false;
          const templateAbsDir = resolveDesignerAbsPath(relStoragePath);
          for (const cat of ['images', 'gif', 'video', 'audio', 'download']) {
            const list = Array.isArray(assetDoc.assets[cat]) ? assetDoc.assets[cat] : [];
            const kept = [];
            for (const item of list) {
              const fn = String(item?.filename || '');
              const isPopupOrEmbedded =
                (item?.page_v_id && item.page_v_id !== 'global') ||
                fn.startsWith('svg_embedded_') ||
                fn.startsWith('asset_');
              if (isPopupOrEmbedded && fn && !allReferencedSvgs.includes(fn.toLowerCase())) {
                modified = true;
                const sub = item.subfolder || 'Image';
                const physPath = path.join(templateAbsDir, 'assets', sub, fn);
                await fs.promises.rm(physPath, { force: true }).catch(() => {});
              } else {
                kept.push(item);
              }
            }
            if (kept.length !== list.length) {
              assetDoc.assets[cat] = kept;
            }
          }
          if (modified) {
            assetDoc.markModified('assets');
            await assetDoc.save().catch(() => {});
          }
        }
      }
    } catch (assetSyncErr) {
      console.warn('[AdminDesignerController] popup asset sync warning:', assetSyncErr.message);
    }

    await doc.save();

    return res.json({
      success: true,
      message: 'Template submitted for review.',
      template: formatTemplate(doc)
    });
  } catch (error) {
    console.error('[AdminDesignerController] submitTemplateForReview error:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to submit template for review',
      error: error.message
    });
  }
};

/**
 * POST /api/admin/designer/templates/:idOrVId/revoke-submit
 */
const revokeSubmission = async (req, res) => {
  try {
    const doc = await DesignerTemplate.findOne(buildIdOrVIdQuery(req.params.idOrVId));
    if (!doc) {
      return res.status(404).json({
        success: false,
        message: 'Designer template not found.'
      });
    }

    const actor = getActor(req);
    const isOwner =
      (actor.userId && doc.createdBy?.userId && String(doc.createdBy.userId) === actor.userId) ||
      (actor.email && doc.createdBy?.email && String(doc.createdBy.email).toLowerCase() === actor.email);
    if (!req.admin?.isSuperAdmin && !isOwner) {
      return res.status(403).json({
        success: false,
        message: 'You can only revoke your own submitted template.'
      });
    }

    if (doc.status !== 'Under Review') {
      return res.status(400).json({
        success: false,
        message: 'Only templates currently Under Review can be revoked.'
      });
    }

    doc.status = 'Draft';
    doc.submittedAt = null;
    doc.correctionResubmitted = false;
    await doc.save();

    return res.json({
      success: true,
      message: 'Submission revoked. Template moved back to Draft.',
      template: formatTemplate(doc)
    });
  } catch (error) {
    console.error('[AdminDesignerController] revokeSubmission error:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to revoke template submission',
      error: error.message
    });
  }
};

/**
 * POST /api/admin/designer/templates/:idOrVId/correction
 */
const sendTemplateToCorrection = async (req, res) => {
  try {
    const doc = await DesignerTemplate.findOne(buildIdOrVIdQuery(req.params.idOrVId));
    if (!doc) {
      return res.status(404).json({
        success: false,
        message: 'Designer template not found.'
      });
    }

    if (doc.isPublished) {
      return res.status(400).json({
        success: false,
        message: 'Template is published. Please contact Super Admin to unpublish it before adding corrections.'
      });
    }

    const rawNote = String(req.body?.correctionNote || '').trim();
    const incomingCorrections = Array.isArray(req.body?.corrections)
      ? req.body.corrections
          .filter((item) => item && (String(item.text || '').trim() || item.annotation || (item.references && item.references.length > 0)))
          .map((item, idx) => ({
            id: String(item.id || `corr-${Date.now()}-${idx}`),
            label: String(item.label || String.fromCharCode(65 + idx)),
            text: String(item.text || '').trim(),
            status:
              item.status === 'Resolved'
                ? 'Resolved'
                : item.status === 'Completed'
                ? 'Completed'
                : 'Pending',
            pageIndex: Number.isFinite(Number(item.pageIndex)) ? Number(item.pageIndex) : 0,
            pageLabel: String(item.pageLabel || ''),
            references: Array.isArray(item.references)
              ? item.references.map((r) => ({
                  name: String(r?.name || ''),
                  url: String(r?.url || ''),
                  type: String(r?.type || '')
                }))
              : [],
            annotation: item.annotation || null,
            createdAt: item.createdAt ? new Date(item.createdAt) : new Date()
          }))
      : null;

    if (incomingCorrections !== null) {
      doc.corrections = incomingCorrections;
    }

    const summaryFromItems =
      Array.isArray(incomingCorrections) && incomingCorrections.length > 0
        ? incomingCorrections
            .map((c, idx) => `[${c.label || idx + 1}] ${c.text || 'Visual correction marked'}`)
            .join('\n')
        : '';

    doc.status = 'Draft';
    doc.hasCorrections = true;
    doc.correctionResubmitted = false;
    doc.correctionNote = rawNote || summaryFromItems || 'Marked for layout and design corrections.';
    doc.reviewedBy = getActor(req);
    doc.reviewedAt = new Date();
    const relStoragePath = resolveTemplateStorageRelPath(
      doc,
      req.admin?.userID || req.admin?.emailId || 'ADMIN'
    );
    if (!doc.storagePath) {
      doc.storagePath = relStoragePath;
    }

    const normStorage = String(relStoragePath || '').replace(/\\/g, '/').replace(/^\/+/, '');
    if (
      normStorage &&
      Array.isArray(doc.pagesData) &&
      doc.pagesData[0]?.html?.trim() &&
      (!doc.thumbnailUrl || doc.thumbnailUrl.endsWith('/pages/Page 1.svg'))
    ) {
      doc.thumbnailUrl = `/storage/${normStorage}/pages/Page 1.svg`;
    }

    const extractedAssets = [];
    const savedBase64Map = new Map();
    doc.pagesData = doc.pagesData.map((p, index) => ({
      ...p,
      html: extractAndSaveDesignerPopupSvgs({
        svgContent: p.html,
        pageVId: p.v_id || p.id,
        pageNumber: index + 1,
        relStoragePath,
        extractedAssets,
        savedBase64Map
      })
    }));

    const { allReferencedSvgs } = await writeTemplatePagesToDisk(relStoragePath, doc.pagesData);

    // Sync popup-extracted assets to DesignerTemplateAsset and clean up orphaned popup assets
    try {
      const actor = getActor(req);
      let assetDoc = await DesignerTemplateAsset.findOne({ bookVId: doc.bookVId });
      const existingNames = new Set();
      if (assetDoc?.assets) {
        for (const cat of ['images', 'gif', 'video', 'audio', 'download']) {
          for (const item of assetDoc.assets[cat] || []) {
            if (item?.filename) existingNames.add(String(item.filename).toLowerCase());
          }
        }
      }

      for (const extItem of extractedAssets) {
        const lowerName = String(extItem.filename || '').toLowerCase();
        if (!lowerName || existingNames.has(lowerName)) continue;
        existingNames.add(lowerName);
        const category = mapSubfolderToAssetCategory(extItem.subfolder);
        await appendDesignerTemplateAsset({
          bookVId: doc.bookVId,
          category,
          item: {
            file_v_id: crypto.randomBytes(6).toString('hex'),
            originalName: extItem.originalName,
            filename: extItem.filename,
            subfolder: extItem.subfolder,
            page_v_id: extItem.page_v_id || 'popup',
            url: extItem.url,
            mimetype: extItem.mimetype || '',
            size: extItem.size || 0,
            timestamp: new Date()
          },
          templateDoc: doc,
          actor
        });
      }

      if (allReferencedSvgs) {
        assetDoc = await DesignerTemplateAsset.findOne({ bookVId: doc.bookVId });
        if (assetDoc?.assets) {
          let modified = false;
          const templateAbsDir = resolveDesignerAbsPath(relStoragePath);
          for (const cat of ['images', 'gif', 'video', 'audio', 'download']) {
            const list = Array.isArray(assetDoc.assets[cat]) ? assetDoc.assets[cat] : [];
            const kept = [];
            for (const item of list) {
              const fn = String(item?.filename || '');
              const isPopupOrEmbedded =
                (item?.page_v_id && item.page_v_id !== 'global') ||
                fn.startsWith('svg_embedded_') ||
                fn.startsWith('asset_');
              if (isPopupOrEmbedded && fn && !allReferencedSvgs.includes(fn.toLowerCase())) {
                modified = true;
                const sub = item.subfolder || 'Image';
                const physPath = path.join(templateAbsDir, 'assets', sub, fn);
                await fs.promises.rm(physPath, { force: true }).catch(() => {});
              } else {
                kept.push(item);
              }
            }
            if (kept.length !== list.length) {
              assetDoc.assets[cat] = kept;
            }
          }
          if (modified) {
            assetDoc.markModified('assets');
            await assetDoc.save().catch(() => {});
          }
        }
      }
    } catch (assetSyncErr) {
      console.warn('[AdminDesignerController] popup asset sync warning:', assetSyncErr.message);
    }

    await doc.save();

    // Reconcile correction_refs/ and DesignerCorrectionAsset against active corrections[].references[]
    try {
      const referencedUrls = new Set();
      const referencedFiles = new Set();
      for (const corr of Array.isArray(doc.corrections) ? doc.corrections : []) {
        for (const ref of Array.isArray(corr?.references) ? corr.references : []) {
          if (typeof ref?.url === 'string' && ref.url.trim()) {
            referencedUrls.add(ref.url.trim());
            const cleanUrl = ref.url.split('?')[0];
            const base = path.basename(cleanUrl);
            if (base) referencedFiles.add(base.toLowerCase());
          }
        }
      }
      const { correctionRefsDir } = ensureCorrectionRefsDir(relStoragePath);
      if (fs.existsSync(correctionRefsDir)) {
        const diskFiles = await fs.promises.readdir(correctionRefsDir).catch(() => []);
        for (const df of diskFiles) {
          if (!referencedFiles.has(df.toLowerCase())) {
            await fs.promises.rm(path.join(correctionRefsDir, df), { force: true }).catch(() => {});
          }
        }
      }
      const corrAssetDoc = await DesignerCorrectionAsset.findOne({ bookVId: doc.bookVId });
      if (corrAssetDoc) {
        const prevLen = corrAssetDoc.references.length;
        corrAssetDoc.references = corrAssetDoc.references.filter(
          (r) => referencedUrls.has(r.url) || referencedFiles.has(String(r.filename || '').toLowerCase())
        );
        if (corrAssetDoc.references.length !== prevLen) {
          corrAssetDoc.markModified('references');
          await corrAssetDoc.save().catch(() => {});
        }
      }
    } catch (corrSyncErr) {
      console.warn('[AdminDesignerController] correction_refs sync warning:', corrSyncErr.message);
    }

    let formattedTemplate = null;
    try {
      formattedTemplate = formatTemplate(doc);
    } catch (fmtErr) {
      console.warn('[AdminDesignerController] formatTemplate warning after correction:', fmtErr?.message);
      formattedTemplate = {
        id: String(doc._id),
        _id: String(doc._id),
        bookVId: doc.bookVId,
        status: doc.status,
        hasCorrections: doc.hasCorrections,
        correctionNote: doc.correctionNote,
        corrections: Array.isArray(doc.corrections) ? doc.corrections : []
      };
    }

    return res.json({
      success: true,
      message: 'Template sent back for corrections.',
      template: formattedTemplate
    });
  } catch (error) {
    console.error('[AdminDesignerController] sendTemplateToCorrection error:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to mark template for correction',
      error: error.message
    });
  }
};

/**
 * POST /api/admin/designer/templates/:idOrVId/approve
 */
const approveTemplate = async (req, res) => {
  try {
    if (!req.admin?.isSuperAdmin) {
      return res.status(403).json({
        success: false,
        message: 'Only Super Admin can approve submitted templates.'
      });
    }

    const doc = await DesignerTemplate.findOne(buildIdOrVIdQuery(req.params.idOrVId));
    if (!doc) {
      return res.status(404).json({
        success: false,
        message: 'Designer template not found.'
      });
    }

    if (doc.status !== 'Admin Approved') {
      return res.status(400).json({
        success: false,
        message: 'Template must be approved by Admin before Super Admin final approval.'
      });
    }

    const now = new Date();
    doc.status = 'Approved';
    doc.hasCorrections = false;
    doc.correctionResubmitted = false;
    doc.editedAfterApproval = false;
    doc.correctionNote = '';
    doc.rejectionNote = '';
    if (Array.isArray(doc.corrections) && doc.corrections.length > 0) {
      doc.corrections = doc.corrections.map((c) => ({
        ...(typeof c.toObject === 'function' ? c.toObject() : c),
        status: 'Resolved'
      }));
    }
    doc.superAdminApprovedBy = getActor(req);
    doc.superAdminApprovedAt = now;
    doc.reviewedBy = getActor(req);
    doc.reviewedAt = now;
    doc.approvedAt = now;
    doc.isPublished = false;
    const relStoragePath = resolveTemplateStorageRelPath(
      doc,
      req.admin?.userID || req.admin?.emailId || 'ADMIN'
    );
    if (!doc.storagePath) {
      doc.storagePath = relStoragePath;
    }

    const normStorage = String(relStoragePath || '').replace(/\\/g, '/').replace(/^\/+/, '');
    if (
      normStorage &&
      Array.isArray(doc.pagesData) &&
      doc.pagesData[0]?.html?.trim() &&
      (!doc.thumbnailUrl || doc.thumbnailUrl.endsWith('/pages/Page 1.svg'))
    ) {
      doc.thumbnailUrl = `/storage/${normStorage}/pages/Page 1.svg`;
    }

    const extractedAssets = [];
    const savedBase64Map = new Map();
    doc.pagesData = doc.pagesData.map((p, index) => ({
      ...p,
      html: extractAndSaveDesignerPopupSvgs({
        svgContent: p.html,
        pageVId: p.v_id || p.id,
        pageNumber: index + 1,
        relStoragePath,
        extractedAssets,
        savedBase64Map
      })
    }));

    const { allReferencedSvgs } = await writeTemplatePagesToDisk(relStoragePath, doc.pagesData);

    // Sync popup-extracted assets to DesignerTemplateAsset and clean up orphaned popup assets
    try {
      const actor = getActor(req);
      let assetDoc = await DesignerTemplateAsset.findOne({ bookVId: doc.bookVId });
      const existingNames = new Set();
      if (assetDoc?.assets) {
        for (const cat of ['images', 'gif', 'video', 'audio', 'download']) {
          for (const item of assetDoc.assets[cat] || []) {
            if (item?.filename) existingNames.add(String(item.filename).toLowerCase());
          }
        }
      }

      for (const extItem of extractedAssets) {
        const lowerName = String(extItem.filename || '').toLowerCase();
        if (!lowerName || existingNames.has(lowerName)) continue;
        existingNames.add(lowerName);
        const category = mapSubfolderToAssetCategory(extItem.subfolder);
        await appendDesignerTemplateAsset({
          bookVId: doc.bookVId,
          category,
          item: {
            file_v_id: crypto.randomBytes(6).toString('hex'),
            originalName: extItem.originalName,
            filename: extItem.filename,
            subfolder: extItem.subfolder,
            page_v_id: extItem.page_v_id || 'popup',
            url: extItem.url,
            mimetype: extItem.mimetype || '',
            size: extItem.size || 0,
            timestamp: new Date()
          },
          templateDoc: doc,
          actor
        });
      }

      if (allReferencedSvgs) {
        assetDoc = await DesignerTemplateAsset.findOne({ bookVId: doc.bookVId });
        if (assetDoc?.assets) {
          let modified = false;
          const templateAbsDir = resolveDesignerAbsPath(relStoragePath);
          for (const cat of ['images', 'gif', 'video', 'audio', 'download']) {
            const list = Array.isArray(assetDoc.assets[cat]) ? assetDoc.assets[cat] : [];
            const kept = [];
            for (const item of list) {
              const fn = String(item?.filename || '');
              const isPopupOrEmbedded =
                (item?.page_v_id && item.page_v_id !== 'global') ||
                fn.startsWith('svg_embedded_') ||
                fn.startsWith('asset_');
              if (isPopupOrEmbedded && fn && !allReferencedSvgs.includes(fn.toLowerCase())) {
                modified = true;
                const sub = item.subfolder || 'Image';
                const physPath = path.join(templateAbsDir, 'assets', sub, fn);
                await fs.promises.rm(physPath, { force: true }).catch(() => {});
              } else {
                kept.push(item);
              }
            }
            if (kept.length !== list.length) {
              assetDoc.assets[cat] = kept;
            }
          }
          if (modified) {
            assetDoc.markModified('assets');
            await assetDoc.save().catch(() => {});
          }
        }
      }
    } catch (assetSyncErr) {
      console.warn('[AdminDesignerController] popup asset sync warning:', assetSyncErr.message);
    }

    await doc.save();

    // Remove correction_refs/ and DesignerCorrectionAsset when template is approved by Super Admin
    await removeCorrectionRefsDir(relStoragePath);
    await DesignerCorrectionAsset.deleteOne({ bookVId: doc.bookVId }).catch(() => {});

    let formattedTemplate = null;
    try {
      formattedTemplate = formatTemplate(doc);
    } catch (fmtErr) {
      console.warn('[AdminDesignerController] formatTemplate warning after approve:', fmtErr?.message);
      formattedTemplate = { id: String(doc._id), _id: String(doc._id), bookVId: doc.bookVId, status: doc.status, isPublished: false };
    }

    return res.json({
      success: true,
      message: 'Template approved. Ready to publish.',
      template: formattedTemplate
    });
  } catch (error) {
    console.error('[AdminDesignerController] approveTemplate error:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to approve template',
      error: error.message
    });
  }
};

/**
 * PATCH /api/admin/designer/templates/:idOrVId/publish
 */
const togglePublishTemplate = async (req, res) => {
  try {
    if (!req.admin?.isSuperAdmin) {
      return res.status(403).json({
        success: false,
        message: 'Only Super Admin can publish or unpublish templates.'
      });
    }

    const doc = await DesignerTemplate.findOne(buildIdOrVIdQuery(req.params.idOrVId));
    if (!doc) {
      return res.status(404).json({
        success: false,
        message: 'Designer template not found.'
      });
    }

    if (doc.status !== 'Approved') {
      return res.status(400).json({
        success: false,
        message: 'Template must be approved before publishing.'
      });
    }

    const nextPublish = Boolean(req.body?.isPublished);
    const now = new Date();
    const assetCategories = ['images', 'gif', 'video', 'audio', 'download'];

    if (nextPublish) {
      const relStoragePath = resolveTemplateStorageRelPath(
        doc,
        req.admin?.userID || req.admin?.emailId || 'ADMIN'
      );
      if (!doc.storagePath) {
        doc.storagePath = relStoragePath;
      }
      await writeTemplatePagesToDisk(relStoragePath, doc.pagesData);

      const publishedMeta = await publishDesignerTemplateToLibraryStorage(doc);
      const isLandscape = doc.orientation === 'Landscape';
      const templateDoc = await Template.findOneAndUpdate(
        { $or: [{ bookVId: doc.bookVId }, { slug: publishedMeta.slug }] },
        {
          $set: {
            name: doc.title,
            bookVId: doc.bookVId,
            slug: publishedMeta.slug,
            type: publishedMeta.type,
            folder: publishedMeta.folder,
            storagePath: publishedMeta.storagePath,
            category: doc.category || 'Business',
            badge: doc.category || '',
            formatId: 'corporate',
            formatLabel: String(doc.pageSize || 'A4').split(' ')[0] || 'A4',
            dim: `${String(doc.pageSize || 'A4').split(' ')[0] || 'A4'} (${isLandscape ? 'Landscape' : 'Portrait'})`,
            width: Number(doc.editorWidth) || 210,
            height: Number(doc.editorHeight) || 297,
            description: doc.description || '',
            pagesCount: publishedMeta.pagesCount,
            pages: publishedMeta.pages,
            totalSize: publishedMeta.totalSize,
            thumbnail: publishedMeta.thumbnail || doc.thumbnailUrl,
            isMultiPageBook: publishedMeta.isMultiPageBook,
            isActive: true,
            isPublished: true
          }
        },
        { upsert: true, new: true }
      );

      // Copy DesignerTemplateAsset -> TemplateAsset (templateassets collection), keeping DesignerTemplateAsset intact
      const draftAssetDoc = await DesignerTemplateAsset.findOne({ bookVId: doc.bookVId }).lean().catch(() => null);
      if (draftAssetDoc?.assets) {
        const oldAssetPrefix = `/storage/${String(publishedMeta.designerRelPath || relStoragePath).replace(/\\/g, '/').replace(/^\/+/, '')}/assets/`;
        const newAssetPrefix = publishedMeta.publishedAssetBaseUrl;
        const copiedAssets = {};
        for (const cat of assetCategories) {
          copiedAssets[cat] = Array.isArray(draftAssetDoc.assets[cat])
            ? draftAssetDoc.assets[cat].map((item) => ({
                ...item,
                url: typeof item.url === 'string' ? item.url.split(oldAssetPrefix).join(newAssetPrefix) : item.url
              }))
            : [];
        }
        await TemplateAsset.findOneAndUpdate(
          { bookVId: doc.bookVId },
          {
            $set: {
              templateId: templateDoc?._id || null,
              bookVId: doc.bookVId,
              slug: publishedMeta.slug,
              templateType: publishedMeta.type,
              templateTitle: doc.title,
              assets: copiedAssets
            }
          },
          { upsert: true, new: true }
        );
      }

      doc.isPublished = true;
      doc.publishedAt = now;
      await doc.save();
    } else {
      await removePublishedTemplateFromLibraryStorage(doc);
      const slug = String(doc?.templateCode || doc?.bookVId || doc?._id || 'template')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '');

      await Template.updateMany(
        { $or: [{ bookVId: doc.bookVId }, { slug }] },
        { $set: { isPublished: false, isActive: false } }
      ).catch(() => {});

      await TemplateAsset.deleteOne({ bookVId: doc.bookVId }).catch(() => {});

      doc.isPublished = false;
      await doc.save();
    }

    let formattedTemplate = null;
    try {
      formattedTemplate = formatTemplate(doc);
    } catch (fmtErr) {
      console.warn('[AdminDesignerController] formatTemplate warning after publish toggle:', fmtErr?.message);
      formattedTemplate = {
        id: String(doc._id),
        _id: String(doc._id),
        bookVId: doc.bookVId,
        status: doc.status,
        isPublished: Boolean(doc.isPublished)
      };
    }

    return res.json({
      success: true,
      message: nextPublish ? 'Template published to library.' : 'Template unpublished.',
      template: formattedTemplate
    });
  } catch (error) {
    console.error('[AdminDesignerController] togglePublishTemplate error:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to update publish status',
      error: error.message
    });
  }
};

/**
 * POST /api/admin/designer/templates/:idOrVId/admin-approve
 */
const adminApproveTemplate = async (req, res) => {
  try {
    const doc = await DesignerTemplate.findOne(buildIdOrVIdQuery(req.params.idOrVId));
    if (!doc) {
      return res.status(404).json({
        success: false,
        message: 'Designer template not found.'
      });
    }

    if (doc.status !== 'Under Review') {
      return res.status(400).json({
        success: false,
        message: 'Only templates Under Review can be approved by Admin.'
      });
    }

    const now = new Date();
    doc.status = 'Admin Approved';
    doc.hasCorrections = false;
    doc.correctionResubmitted = false;
    doc.correctionNote = '';
    doc.rejectionNote = '';
    doc.adminApprovedBy = getActor(req);
    doc.adminApprovedAt = now;
    const relStoragePath = resolveTemplateStorageRelPath(
      doc,
      req.admin?.userID || req.admin?.emailId || 'ADMIN'
    );
    if (!doc.storagePath) {
      doc.storagePath = relStoragePath;
    }

    const normStorage = String(relStoragePath || '').replace(/\\/g, '/').replace(/^\/+/, '');
    if (
      normStorage &&
      Array.isArray(doc.pagesData) &&
      doc.pagesData[0]?.html?.trim() &&
      (!doc.thumbnailUrl || doc.thumbnailUrl.endsWith('/pages/Page 1.svg'))
    ) {
      doc.thumbnailUrl = `/storage/${normStorage}/pages/Page 1.svg`;
    }

    const extractedAssets = [];
    const savedBase64Map = new Map();
    doc.pagesData = doc.pagesData.map((p, index) => ({
      ...p,
      html: extractAndSaveDesignerPopupSvgs({
        svgContent: p.html,
        pageVId: p.v_id || p.id,
        pageNumber: index + 1,
        relStoragePath,
        extractedAssets,
        savedBase64Map
      })
    }));

    const { allReferencedSvgs } = await writeTemplatePagesToDisk(relStoragePath, doc.pagesData);

    // Sync popup-extracted assets to DesignerTemplateAsset and clean up orphaned popup assets
    try {
      const actor = getActor(req);
      let assetDoc = await DesignerTemplateAsset.findOne({ bookVId: doc.bookVId });
      const existingNames = new Set();
      if (assetDoc?.assets) {
        for (const cat of ['images', 'gif', 'video', 'audio', 'download']) {
          for (const item of assetDoc.assets[cat] || []) {
            if (item?.filename) existingNames.add(String(item.filename).toLowerCase());
          }
        }
      }

      for (const extItem of extractedAssets) {
        const lowerName = String(extItem.filename || '').toLowerCase();
        if (!lowerName || existingNames.has(lowerName)) continue;
        existingNames.add(lowerName);
        const category = mapSubfolderToAssetCategory(extItem.subfolder);
        await appendDesignerTemplateAsset({
          bookVId: doc.bookVId,
          category,
          item: {
            file_v_id: crypto.randomBytes(6).toString('hex'),
            originalName: extItem.originalName,
            filename: extItem.filename,
            subfolder: extItem.subfolder,
            page_v_id: extItem.page_v_id || 'popup',
            url: extItem.url,
            mimetype: extItem.mimetype || '',
            size: extItem.size || 0,
            timestamp: new Date()
          },
          templateDoc: doc,
          actor
        });
      }

      if (allReferencedSvgs) {
        assetDoc = await DesignerTemplateAsset.findOne({ bookVId: doc.bookVId });
        if (assetDoc?.assets) {
          let modified = false;
          const templateAbsDir = resolveDesignerAbsPath(relStoragePath);
          for (const cat of ['images', 'gif', 'video', 'audio', 'download']) {
            const list = Array.isArray(assetDoc.assets[cat]) ? assetDoc.assets[cat] : [];
            const kept = [];
            for (const item of list) {
              const fn = String(item?.filename || '');
              const isPopupOrEmbedded =
                (item?.page_v_id && item.page_v_id !== 'global') ||
                fn.startsWith('svg_embedded_') ||
                fn.startsWith('asset_');
              if (isPopupOrEmbedded && fn && !allReferencedSvgs.includes(fn.toLowerCase())) {
                modified = true;
                const sub = item.subfolder || 'Image';
                const physPath = path.join(templateAbsDir, 'assets', sub, fn);
                await fs.promises.rm(physPath, { force: true }).catch(() => {});
              } else {
                kept.push(item);
              }
            }
            if (kept.length !== list.length) {
              assetDoc.assets[cat] = kept;
            }
          }
          if (modified) {
            assetDoc.markModified('assets');
            await assetDoc.save().catch(() => {});
          }
        }
      }
    } catch (assetSyncErr) {
      console.warn('[AdminDesignerController] popup asset sync warning:', assetSyncErr.message);
    }

    await doc.save();

    let formattedTemplate = null;
    try {
      formattedTemplate = formatTemplate(doc);
    } catch (fmtErr) {
      console.warn('[AdminDesignerController] formatTemplate warning after adminApprove:', fmtErr?.message);
      formattedTemplate = { id: String(doc._id), _id: String(doc._id), bookVId: doc.bookVId, status: doc.status };
    }

    return res.json({
      success: true,
      message: 'Template approved by Admin and sent to Super Admin for final approval.',
      template: formattedTemplate
    });
  } catch (error) {
    console.error('[AdminDesignerController] adminApproveTemplate error:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to approve template',
      error: error.message
    });
  }
};

/**
 * POST /api/admin/designer/templates/:idOrVId/reject
 */
const rejectTemplate = async (req, res) => {
  try {
    if (!req.admin?.isSuperAdmin) {
      return res.status(403).json({
        success: false,
        message: 'Only Super Admin can reject submitted templates.'
      });
    }

    const reason = String(req.body?.reason || req.body?.rejectionNote || '').trim();
    if (!reason) {
      return res.status(400).json({
        success: false,
        message: 'Please provide a reason for rejecting this template.'
      });
    }

    const actor = getActor(req);
    const now = new Date();
    const doc = await DesignerTemplate.findOneAndUpdate(
      buildIdOrVIdQuery(req.params.idOrVId),
      {
        $set: {
          status: 'Rejected',
          hasCorrections: false,
          correctionResubmitted: false,
          rejectionNote: reason,
          reviewedBy: actor,
          reviewedAt: now
        }
      },
      { new: true, lean: true }
    );
    if (!doc) {
      return res.status(404).json({
        success: false,
        message: 'Designer template not found.'
      });
    }

    let formattedTemplate = null;
    try {
      formattedTemplate = formatTemplate(doc);
    } catch (fmtErr) {
      console.warn('[AdminDesignerController] formatTemplate warning after reject:', fmtErr?.message);
      formattedTemplate = {
        id: String(doc._id),
        _id: String(doc._id),
        bookVId: doc.bookVId,
        status: doc.status,
        rejectionNote: doc.rejectionNote,
        reviewedBy: doc.reviewedBy,
        reviewedAt: doc.reviewedAt
      };
    }

    return res.json({
      success: true,
      message: 'Template rejected.',
      template: formattedTemplate
    });
  } catch (error) {
    console.error('[AdminDesignerController] rejectTemplate error:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to reject template',
      error: error.message
    });
  }
};

// ── DESIGNER FOLDERS ──────────────────────────────────────────────────────────

const buildFolderOwnerFilter = (req) => {
  const actor = getActor(req);
  const orConds = [];
  if (actor.userId) orConds.push({ ownerUserId: actor.userId });
  if (actor.email) orConds.push({ ownerEmail: actor.email });
  return orConds.length > 0 ? { $or: orConds } : { _id: null };
};

const RESERVED_FOLDER_NAMES = new Set(['recent', 'all templates']);

const normalizeFolderTemplateType = (raw) =>
  String(raw || '').toLowerCase().includes('pop') ? 'popup' : 'book';

const PAGE_SIZE_DIMENSIONS = {
  a3: { width: 297, height: 420 },
  a4: { width: 210, height: 297 },
  a5: { width: 148, height: 210 },
  letter: { width: 216, height: 279 },
  'us letter': { width: 216, height: 279 },
  legal: { width: 216, height: 356 },
  dl: { width: 99, height: 210 },
  square: { width: 210, height: 210 }
};

const resolveEditorDimensions = (pageSize = '', orientation = 'Portrait') => {
  const raw = String(pageSize || '').toLowerCase();
  let base = PAGE_SIZE_DIMENSIONS.a4;
  for (const [key, dims] of Object.entries(PAGE_SIZE_DIMENSIONS)) {
    if (raw.startsWith(key)) {
      base = dims;
      break;
    }
  }
  const isLandscape = String(orientation || '').toLowerCase() === 'landscape';
  if (base.width === base.height) return base;
  return isLandscape
    ? { width: base.height, height: base.width }
    : { width: base.width, height: base.height };
};

const formatFolderDto = (f) => ({
  id: String(f._id),
  _id: String(f._id),
  fol_v_id: f.fol_v_id || String(f._id),
  name: f.name,
  templateType: normalizeFolderTemplateType(f.templateType),
  isDefault: Boolean(f.isDefault) || /^my flipbooks?$/i.test(String(f.name || '').trim()),
  ownerUserId: f.ownerUserId || '',
  ownerEmail: f.ownerEmail || '',
  createdAt: f.createdAt
});

const ensureDefaultFolderForActor = async (req, templateType = 'book') => {
  const actor = getActor(req);
  if (!actor.userId && !actor.email) return null;
  const folderType = normalizeFolderTemplateType(templateType);
  const ownerFilter = buildFolderOwnerFilter(req);
  const typeFilter = folderType === 'popup'
    ? { templateType: 'popup' }
    : { $or: [{ templateType: 'book' }, { templateType: { $exists: false } }] };

  let defaultFolder = await DesignerFolder.findOne({
    $and: [
      ownerFilter,
      typeFilter,
      { $or: [{ isDefault: true }, { name: /^my flipbooks?$/i }] }
    ]
  }).lean();
  if (!defaultFolder) {
    const created = await DesignerFolder.create({
      fol_v_id: crypto.randomBytes(6).toString('hex'),
      name: 'My Flipbooks',
      templateType: folderType,
      isDefault: true,
      ownerUserId: actor.userId || '',
      ownerEmail: actor.email || ''
    });
    defaultFolder = created.toObject();
  } else {
    const updates = {};
    if (!defaultFolder.isDefault) updates.isDefault = true;
    if (!defaultFolder.templateType) updates.templateType = folderType;
    if (!defaultFolder.fol_v_id) updates.fol_v_id = crypto.randomBytes(6).toString('hex');
    if (Object.keys(updates).length > 0) {
      await DesignerFolder.updateOne({ _id: defaultFolder._id }, { $set: updates });
      Object.assign(defaultFolder, updates);
    }
  }
  ensureDesignerFolderDir(actor.userId || actor.email || 'ADMIN', folderType, defaultFolder.name);
  return defaultFolder;
};

const listFolders = async (req, res) => {
  try {
    const [defaultBookFolder, defaultPopupFolder] = await Promise.all([
      ensureDefaultFolderForActor(req, 'book'),
      ensureDefaultFolderForActor(req, 'popup')
    ]);

    const actor = getActor(req);
    const ownerOr = [];
    if (actor.userId) ownerOr.push({ 'createdBy.userId': actor.userId });
    if (actor.email) ownerOr.push({ 'createdBy.email': actor.email });

    const assignOrphans = async (defaultFolder, isPopup) => {
      if (!defaultFolder) return;
      const tplFilter = {
        $and: [
          { $or: [{ folderId: null }, { folderId: '' }, { folderId: { $exists: false } }] },
          isPopup
            ? { templateType: 'popup' }
            : { $or: [{ templateType: 'book' }, { templateType: { $exists: false } }] }
        ]
      };
      if (!req.admin?.isSuperAdmin && ownerOr.length > 0) {
        tplFilter.$and.push({ $or: ownerOr });
      }
      await DesignerTemplate.updateMany(tplFilter, {
        $set: {
          folderId: String(defaultFolder._id),
          folder_v_id: defaultFolder.fol_v_id || String(defaultFolder._id),
          folderName: defaultFolder.name
        }
      });
    };

    await Promise.all([
      assignOrphans(defaultBookFolder, false),
      assignOrphans(defaultPopupFolder, true)
    ]);

    const queryFilter = { ...buildFolderOwnerFilter(req) };
    if (req.query?.type) {
      const qType = normalizeFolderTemplateType(req.query.type);
      if (qType === 'popup') {
        queryFilter.templateType = 'popup';
      } else {
        queryFilter.$and = [
          ...(queryFilter.$and || []),
          { $or: [{ templateType: 'book' }, { templateType: { $exists: false } }] }
        ];
      }
    }

    const folders = await DesignerFolder.find(queryFilter)
      .sort({ isDefault: -1, createdAt: 1 })
      .lean();

    // Backfill fol_v_id on legacy folders and sync folder_v_id onto their templates
    for (const f of folders) {
      if (!f.fol_v_id) {
        const nextFolVId = crypto.randomBytes(6).toString('hex');
        f.fol_v_id = nextFolVId;
        await DesignerFolder.updateOne({ _id: f._id }, { $set: { fol_v_id: nextFolVId } });
      }
      await DesignerTemplate.updateMany(
        {
          folderId: String(f._id),
          $or: [{ folder_v_id: null }, { folder_v_id: '' }, { folder_v_id: { $exists: false } }]
        },
        { $set: { folder_v_id: f.fol_v_id } }
      );
    }

    return res.json({
      success: true,
      folders: folders.map(formatFolderDto)
    });
  } catch (error) {
    console.error('[AdminDesignerController] listFolders error:', error);
    return res.status(500).json({ success: false, message: 'Failed to load folders' });
  }
};

const createFolder = async (req, res) => {
  try {
    const name = String(req.body?.name || '').trim();
    const templateType = normalizeFolderTemplateType(req.body?.templateType || req.body?.type);
    if (!name) {
      return res.status(400).json({ success: false, message: 'Folder name is required.' });
    }
    if (RESERVED_FOLDER_NAMES.has(name.toLowerCase())) {
      return res.status(400).json({ success: false, message: `"${name}" is a reserved folder name.` });
    }
    const actor = getActor(req);
    const ownerFilter = buildFolderOwnerFilter(req);
    const typeFilter = templateType === 'popup'
      ? { templateType: 'popup' }
      : { $or: [{ templateType: 'book' }, { templateType: { $exists: false } }] };
    const dup = await DesignerFolder.findOne({
      $and: [
        ownerFilter,
        typeFilter,
        { name: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') }
      ]
    }).lean();
    if (dup) {
      return res.status(409).json({ success: false, message: `Folder "${name}" already exists.` });
    }
    const created = await DesignerFolder.create({
      fol_v_id: crypto.randomBytes(6).toString('hex'),
      name,
      templateType,
      isDefault: false,
      ownerUserId: actor.userId || '',
      ownerEmail: actor.email || ''
    });
    ensureDesignerFolderDir(actor.userId || actor.email || 'ADMIN', templateType, name);
    return res.status(201).json({
      success: true,
      folder: formatFolderDto(created)
    });
  } catch (error) {
    console.error('[AdminDesignerController] createFolder error:', error);
    return res.status(500).json({ success: false, message: 'Failed to create folder' });
  }
};

const renameFolder = async (req, res) => {
  try {
    const name = String(req.body?.name || '').trim();
    if (!name) {
      return res.status(400).json({ success: false, message: 'Folder name is required.' });
    }
    if (RESERVED_FOLDER_NAMES.has(name.toLowerCase())) {
      return res.status(400).json({ success: false, message: `"${name}" is a reserved folder name.` });
    }
    const ownerFilter = buildFolderOwnerFilter(req);
    const folder = await DesignerFolder.findOne({
      _id: req.params.folderId,
      ...ownerFilter
    });
    if (!folder) {
      return res.status(404).json({ success: false, message: 'Folder not found.' });
    }
    const folderType = normalizeFolderTemplateType(folder.templateType);
    const typeFilter = folderType === 'popup'
      ? { templateType: 'popup' }
      : { $or: [{ templateType: 'book' }, { templateType: { $exists: false } }] };
    const dup = await DesignerFolder.findOne({
      $and: [
        ownerFilter,
        typeFilter,
        { _id: { $ne: folder._id } },
        { name: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') }
      ]
    }).lean();
    if (dup) {
      return res.status(409).json({ success: false, message: `Folder "${name}" already exists.` });
    }
    const oldFolderName = folder.name;
    folder.name = name;
    await folder.save();

    const templatesInFolder = await DesignerTemplate.find({ folderId: String(folder._id) });
    const actor = getActor(req);
    await renameDesignerFolderDir(
      folder.ownerUserId || actor.userId || actor.email || 'ADMIN',
      folderType,
      oldFolderName,
      name
    );
    for (const tpl of templatesInFolder) {
      tpl.folderName = name;
      const oldRel = resolveTemplateStorageRelPath(tpl, tpl.createdBy?.userId || 'ADMIN');
      const existingPaths = await DesignerTemplate.find({ _id: { $ne: tpl._id } }).distinct('storagePath');
      const targetRel = allocateDesignerStorageRelPath(
        tpl.createdBy?.userId || 'ADMIN',
        tpl.title,
        existingPaths,
        normalizeFolderTemplateType(tpl.templateType || tpl.type),
        name
      );
      if (targetRel && targetRel !== oldRel) {
        const moved = await renameTemplateStorage({
          oldRelPath: oldRel,
          newRelPath: targetRel,
          pagesData: tpl.pagesData,
          thumbnailUrl: tpl.thumbnailUrl
        });
        tpl.storagePath = moved.storagePath;
        tpl.pagesData = moved.pagesData;
        tpl.thumbnailUrl = moved.thumbnailUrl;
        await syncTemplateAssetUrls({
          bookVId: tpl.bookVId,
          oldRelPath: oldRel,
          newRelPath: moved.storagePath,
          folderId: String(folder._id),
          folder_v_id: folder.fol_v_id || String(folder._id)
        });
      }
      await tpl.save();
    }

    return res.json({
      success: true,
      folder: formatFolderDto(folder)
    });
  } catch (error) {
    console.error('[AdminDesignerController] renameFolder error:', error);
    return res.status(500).json({ success: false, message: 'Failed to rename folder' });
  }
};

const deleteFolder = async (req, res) => {
  try {
    const folder = await DesignerFolder.findOne({
      _id: req.params.folderId,
      ...buildFolderOwnerFilter(req)
    }).lean();
    if (!folder) {
      return res.status(404).json({ success: false, message: 'Folder not found.' });
    }
    if (folder.isDefault || /^my flipbooks?$/i.test(String(folder.name || '').trim())) {
      return res.status(403).json({ success: false, message: 'Default folder cannot be deleted.' });
    }

    const folderIdStr = String(folder._id);
    const templatesInFolder = await DesignerTemplate.find({ folderId: folderIdStr }).lean();
    if (templatesInFolder.length > 0) {
      const deletedBookVIds = templatesInFolder.map((tpl) => tpl.bookVId).filter(Boolean);
      await DesignerTemplate.deleteMany({ folderId: folderIdStr });
      if (deletedBookVIds.length > 0) {
        await DesignerTemplateAsset.deleteMany({ bookVId: { $in: deletedBookVIds } }).catch(() => {});
      }
      await Promise.allSettled(
        templatesInFolder.map((tpl) => deleteTemplateStorage(tpl.storagePath, tpl.bookVId, tpl))
      );
    }

    await DesignerFolder.deleteOne({ _id: folder._id });
    await deleteDesignerFolderDir(
      folder.ownerUserId || getActor(req).userId || 'ADMIN',
      normalizeFolderTemplateType(folder.templateType),
      folder.name
    );
    return res.json({
      success: true,
      message: 'Folder and its templates deleted.',
      deletedTemplatesCount: templatesInFolder.length
    });
  } catch (error) {
    console.error('[AdminDesignerController] deleteFolder error:', error);
    return res.status(500).json({ success: false, message: 'Failed to delete folder' });
  }
};

const moveTemplateToFolder = async (req, res) => {
  try {
    const doc = await DesignerTemplate.findOne(buildIdOrVIdQuery(req.params.idOrVId));
    if (!doc) {
      return res.status(404).json({ success: false, message: 'Template not found.' });
    }
    const docType = normalizeFolderTemplateType(doc.templateType || doc.type);
    const rawFolderId = req.body?.folderId ? String(req.body.folderId).trim() : null;
    let folderName = '';
    let folder_v_id = null;
    if (rawFolderId) {
      const folderDoc = await DesignerFolder.findById(rawFolderId).lean();
      if (!folderDoc) {
        return res.status(404).json({ success: false, message: 'Target folder not found.' });
      }
      if (normalizeFolderTemplateType(folderDoc.templateType) !== docType) {
        return res.status(400).json({ success: false, message: 'Target folder does not match template type.' });
      }
      folderName = folderDoc.name;
      folder_v_id = folderDoc.fol_v_id || String(folderDoc._id);
    }
    doc.folderId = rawFolderId;
    doc.folder_v_id = folder_v_id;
    doc.folderName = folderName;

    const oldRel = resolveTemplateStorageRelPath(doc, doc.createdBy?.userId || 'ADMIN');
    const existingPaths = await DesignerTemplate.find({ _id: { $ne: doc._id } }).distinct('storagePath');
    const targetRel = allocateDesignerStorageRelPath(
      doc.createdBy?.userId || 'ADMIN',
      doc.title,
      existingPaths,
      docType,
      folderName || 'default'
    );
    if (targetRel && targetRel !== oldRel) {
      const moved = await renameTemplateStorage({
        oldRelPath: oldRel,
        newRelPath: targetRel,
        pagesData: doc.pagesData,
        thumbnailUrl: doc.thumbnailUrl
      });
      doc.storagePath = moved.storagePath;
      doc.pagesData = moved.pagesData;
      doc.thumbnailUrl = moved.thumbnailUrl;
      await syncTemplateAssetUrls({
        bookVId: doc.bookVId,
        oldRelPath: oldRel,
        newRelPath: moved.storagePath,
        folderId: rawFolderId,
        folder_v_id
      });
    } else {
      await DesignerTemplateAsset.updateOne(
        { bookVId: doc.bookVId },
        { $set: { folderId: rawFolderId, folder_v_id } }
      ).catch(() => {});
    }

    await doc.save();
    return res.json({ success: true, template: formatTemplate(doc) });
  } catch (error) {
    console.error('[AdminDesignerController] moveTemplateToFolder error:', error);
    return res.status(500).json({ success: false, message: 'Failed to move template' });
  }
};

/**
 * POST /api/admin/designer/templates/:idOrVId/reopen-correction
 * Super Admin moves an Approved (unpublished) template back to Correction Pending
 * so Admin can add and send corrections to the Designer.
 */
const reopenTemplateForCorrection = async (req, res) => {
  try {
    if (!req.admin?.isSuperAdmin) {
      return res.status(403).json({
        success: false,
        message: 'Only Super Admin can move an approved template to correction.'
      });
    }

    const doc = await DesignerTemplate.findOne(buildIdOrVIdQuery(req.params.idOrVId));
    if (!doc) {
      return res.status(404).json({
        success: false,
        message: 'Designer template not found.'
      });
    }

    if (doc.isPublished) {
      return res.status(400).json({
        success: false,
        message: 'Unpublish template first before sending to correction.'
      });
    }

    if (doc.status !== 'Approved') {
      return res.status(400).json({
        success: false,
        message: 'Only approved templates can be moved to correction.'
      });
    }

    doc.status = 'Draft';
    doc.hasCorrections = true;
    doc.correctionResubmitted = false;
    doc.reviewedBy = getActor(req);
    doc.reviewedAt = new Date();
    await doc.save();

    return res.json({
      success: true,
      message: 'Template moved to correction. Admin can now add corrections for the designer.',
      template: formatTemplate(doc)
    });
  } catch (error) {
    console.error('[AdminDesignerController] reopenTemplateForCorrection error:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to move template to correction',
      error: error.message
    });
  }
};

/**
 * POST /api/admin/designer/templates/:bookVId/correction-references
 */
const uploadCorrectionReferenceAssets = async (req, res) => {
  try {
    const files = Array.isArray(req.files)
      ? req.files
      : req.file
        ? [req.file]
        : [];

    if (files.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'No correction reference file provided.'
      });
    }

    const relStoragePath =
      req._designerStorageRelPath ||
      resolveTemplateStorageRelPath(
        { bookVId: sanitizeSegment(req.params.bookVId) },
        req.admin?.userID || req.admin?.emailId || 'ADMIN'
      );

    const actor = getActor(req);
    const tplDoc =
      req._designerTemplateDoc ||
      (await DesignerTemplate.findOne({ bookVId: sanitizeSegment(req.params.bookVId) }).lean().catch(() => null));
    const targetBookVId = tplDoc?.bookVId || sanitizeSegment(req.params.bookVId);
    const normStorage = String(relStoragePath || '').replace(/\\/g, '/').replace(/^\/+/, '');

    const items = files.map((file) => ({
      file_v_id: crypto.randomBytes(6).toString('hex'),
      correctionId: String(req.body?.correctionId || ''),
      originalName: file.originalname,
      filename: file.filename,
      url: `/storage/${normStorage}/correction_refs/${file.filename}`,
      mimetype: file.mimetype || '',
      size: file.size || 0,
      uploadedBy: {
        userId: actor.userId || '',
        email: actor.email || '',
        name: actor.name || ''
      },
      createdAt: new Date()
    }));

    const setOnInsert = {
      bookVId: targetBookVId,
      templateId: tplDoc?._id || null,
      templateType: normalizeFolderTemplateType(tplDoc?.templateType || tplDoc?.type),
      templateTitle: tplDoc?.title || '',
      ownerUserId: tplDoc?.createdBy?.userId || actor.userId || '',
      ownerEmail: tplDoc?.createdBy?.email || actor.email || ''
    };

    try {
      await DesignerCorrectionAsset.findOneAndUpdate(
        { bookVId: targetBookVId },
        { $push: { references: { $each: items } }, $setOnInsert: setOnInsert },
        { upsert: true, new: true, setDefaultsOnInsert: true }
      );
    } catch (err) {
      if (err?.code === 11000) {
        await DesignerCorrectionAsset.findOneAndUpdate(
          { bookVId: targetBookVId },
          { $push: { references: { $each: items } } },
          { new: true }
        );
      } else {
        throw err;
      }
    }

    return res.status(201).json({
      success: true,
      url: items[0].url,
      file: items[0],
      files: items
    });
  } catch (error) {
    console.error('[AdminDesignerController] uploadCorrectionReferenceAssets error:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to upload correction reference asset',
      error: error.message
    });
  }
};

/**
 * GET /api/admin/designer/templates/:bookVId/correction-references
 */
const listCorrectionReferenceAssets = async (req, res) => {
  try {
    const bookVId = sanitizeSegment(req.params.bookVId);
    const doc = await DesignerCorrectionAsset.findOne({ bookVId }).lean();
    return res.json({
      success: true,
      bookVId,
      references: Array.isArray(doc?.references) ? doc.references : []
    });
  } catch (error) {
    console.error('[AdminDesignerController] listCorrectionReferenceAssets error:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to fetch correction reference assets',
      error: error.message
    });
  }
};

/**
 * DELETE /api/admin/designer/templates/:bookVId/correction-references/:fileName
 */
const deleteCorrectionReferenceAsset = async (req, res) => {
  try {
    const rawParam = sanitizeSegment(req.params.bookVId);
    const fileName = path.basename(String(req.params.fileName || '').trim());
    if (!fileName) {
      return res.status(400).json({ success: false, message: 'fileName is required.' });
    }

    const doc = await DesignerTemplate.findOne(buildIdOrVIdQuery(rawParam)).lean();
    const bookVId = doc?.bookVId || rawParam;
    const relStoragePath = resolveTemplateStorageRelPath(
      doc || { bookVId },
      req.admin?.userID || req.admin?.emailId || 'ADMIN'
    );
    const { correctionRefsDir } = ensureCorrectionRefsDir(relStoragePath);
    const filePath = path.join(correctionRefsDir, fileName);
    if (fs.existsSync(filePath)) {
      await fs.promises.rm(filePath, { force: true }).catch(() => {});
    }

    await DesignerCorrectionAsset.updateOne(
      { bookVId },
      { $pull: { references: { filename: fileName } } }
    ).catch(() => {});

    return res.json({ success: true, message: 'Correction reference deleted.', fileName });
  } catch (error) {
    console.error('[AdminDesignerController] deleteCorrectionReferenceAsset error:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to delete correction reference asset',
      error: error.message
    });
  }
};

module.exports = {
  listFolders,
  createFolder,
  renameFolder,
  deleteFolder,
  moveTemplateToFolder,
  listTemplates,
  getNextTemplateCode,
  createTemplate,
  getTemplateById,
  updateTemplate,
  duplicateTemplate,
  deleteTemplate,
  saveTemplatePages,
  uploadTemplateAssets,
  listTemplateAssets,
  deleteTemplateAsset,
  uploadCorrectionReferenceAssets,
  listCorrectionReferenceAssets,
  deleteCorrectionReferenceAsset,
  submitTemplateForReview,
  revokeSubmission,
  sendTemplateToCorrection,
  reopenTemplateForCorrection,
  approveTemplate,
  togglePublishTemplate,
  adminApproveTemplate,
  rejectTemplate
};
