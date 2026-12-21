const mongoose = require('mongoose');
const crypto = require('crypto');
const DesignerTemplate = require('../models/DesignerTemplate');
const DesignerFolder = require('../models/DesignerFolder');
const Template = require('../../../../shared/models/Template');
const {
  sanitizeSegment,
  allocateDesignerStorageRelPath,
  resolveTemplateStorageRelPath,
  initDesignerTemplateStorage,
  writeTemplatePagesToDisk,
  copyTemplateStorage,
  renameTemplateStorage,
  deleteTemplateStorage,
  publishDesignerTemplateToLibraryStorage
} = require('../utils/designerStorageHelper');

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
    thumbnailUrl: obj.thumbnailUrl || '',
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
    folderId: obj.folderId || null,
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
      computeNextTemplateCode()
    ]);

    return res.json({
      success: true,
      total: docs.length,
      nextTemplateCode,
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

    const orientation = payload.orientation === 'Landscape' ? 'Landscape' : 'Portrait';
    const actor = getActor(req);
    const existingPaths = await DesignerTemplate.distinct('storagePath');
    const storagePath = allocateDesignerStorageRelPath(
      actor.userId || actor.email || 'ADMIN',
      title,
      existingPaths
    );
    initDesignerTemplateStorage(storagePath);

    let folderId = payload.folderId ? String(payload.folderId).trim() : null;
    let folderName = '';
    if (folderId) {
      const folderDoc = await DesignerFolder.findById(folderId).lean().catch(() => null);
      if (folderDoc) {
        folderName = folderDoc.name;
      } else {
        folderId = null;
      }
    }
    if (!folderId) {
      const defaultFolder = await ensureDefaultFolderForActor(req);
      if (defaultFolder) {
        folderId = String(defaultFolder._id);
        folderName = defaultFolder.name;
      }
    }

    const templateType = payload.templateType === 'popup' ? 'popup' : 'book';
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
      editorWidth: Number(payload.editorWidth) || (orientation === 'Landscape' ? 297 : 210),
      editorHeight: Number(payload.editorHeight) || (orientation === 'Landscape' ? 210 : 297),
      status: 'Draft',
      hasCorrections: false,
      correctionNote: '',
      downloads: 0,
      createdBy: actor,
      folderId,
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
      const targetRelPath = allocateDesignerStorageRelPath(ownerUserId, doc.title, existingPaths);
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
      }
    }

    if (!doc.storagePath) {
      doc.storagePath = relStoragePath;
    }

    await writeTemplatePagesToDisk(relStoragePath, doc.pagesData);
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
    const destStoragePath = allocateDesignerStorageRelPath(
      actor.userId || actor.email || 'ADMIN',
      copyTitle,
      existingPaths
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
      createdBy: actor
    });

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

    const relStoragePath = resolveTemplateStorageRelPath(
      doc,
      req.admin?.userID || req.admin?.emailId || 'ADMIN'
    );
    if (!doc.storagePath) {
      doc.storagePath = relStoragePath;
    }

    await writeTemplatePagesToDisk(relStoragePath, doc.pagesData);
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

    const uploaded = files.map((file) => {
      const subfolder = file._designerAssetSubfolder || 'Image';
      return {
        url: `/storage/${relStoragePath}/assets/${subfolder}/${file.filename}`,
        filename: file.filename,
        originalName: file.originalname,
        mimetype: file.mimetype,
        size: file.size,
        subfolder
      };
    });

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

    await writeTemplatePagesToDisk(relStoragePath, doc.pagesData);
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

    await writeTemplatePagesToDisk(relStoragePath, doc.pagesData);
    await doc.save();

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
    const relStoragePath = resolveTemplateStorageRelPath(
      doc,
      req.admin?.userID || req.admin?.emailId || 'ADMIN'
    );
    if (!doc.storagePath) {
      doc.storagePath = relStoragePath;
    }

    await writeTemplatePagesToDisk(relStoragePath, doc.pagesData);
    await doc.save();

    // Copy final-approved template into <storageRoot>/templates/{bookTemplates,popupTemplates} and upsert Template library record
    try {
      const publishedMeta = await publishDesignerTemplateToLibraryStorage(doc);
      const isLandscape = doc.orientation === 'Landscape';
      await Template.findOneAndUpdate(
        { slug: publishedMeta.slug },
        {
          $set: {
            name: doc.title,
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
            thumbnail: doc.thumbnailUrl || publishedMeta.thumbnail,
            isMultiPageBook: publishedMeta.isMultiPageBook,
            isActive: true,
            isPublished: true
          }
        },
        { upsert: true, new: true }
      );
    } catch (pubErr) {
      console.error('[AdminDesignerController] Library template sync warning:', pubErr);
    }

    let formattedTemplate = null;
    try {
      formattedTemplate = formatTemplate(doc);
    } catch (fmtErr) {
      console.warn('[AdminDesignerController] formatTemplate warning after approve:', fmtErr?.message);
      formattedTemplate = { id: String(doc._id), _id: String(doc._id), bookVId: doc.bookVId, status: doc.status };
    }

    return res.json({
      success: true,
      message: 'Template approved and published.',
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

    await writeTemplatePagesToDisk(relStoragePath, doc.pagesData);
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
  if (req.admin?.isSuperAdmin) return {};
  const actor = getActor(req);
  const orConds = [];
  if (actor.userId) orConds.push({ ownerUserId: actor.userId });
  if (actor.email) orConds.push({ ownerEmail: actor.email });
  return orConds.length > 0 ? { $or: orConds } : { _id: null };
};

const RESERVED_FOLDER_NAMES = new Set(['recent', 'all templates']);

const formatFolderDto = (f) => ({
  id: String(f._id),
  _id: String(f._id),
  name: f.name,
  isDefault: Boolean(f.isDefault) || /^my flipbooks?$/i.test(String(f.name || '').trim()),
  ownerUserId: f.ownerUserId || '',
  ownerEmail: f.ownerEmail || '',
  createdAt: f.createdAt
});

const ensureDefaultFolderForActor = async (req) => {
  const actor = getActor(req);
  if (!actor.userId && !actor.email) return null;
  const ownerFilter = buildFolderOwnerFilter(req);
  let defaultFolder = await DesignerFolder.findOne({
    ...ownerFilter,
    $or: [{ isDefault: true }, { name: /^my flipbooks?$/i }]
  }).lean();
  if (!defaultFolder) {
    const created = await DesignerFolder.create({
      name: 'My Flipbooks',
      isDefault: true,
      ownerUserId: actor.userId || '',
      ownerEmail: actor.email || ''
    });
    defaultFolder = created.toObject();
  } else if (!defaultFolder.isDefault) {
    await DesignerFolder.updateOne({ _id: defaultFolder._id }, { $set: { isDefault: true } });
    defaultFolder.isDefault = true;
  }
  return defaultFolder;
};

const listFolders = async (req, res) => {
  try {
    const defaultFolder = await ensureDefaultFolderForActor(req);
    if (defaultFolder) {
      const actor = getActor(req);
      const ownerOr = [];
      if (actor.userId) ownerOr.push({ 'createdBy.userId': actor.userId });
      if (actor.email) ownerOr.push({ 'createdBy.email': actor.email });
      const tplFilter = {
        $or: [{ folderId: null }, { folderId: '' }, { folderId: { $exists: false } }]
      };
      if (!req.admin?.isSuperAdmin && ownerOr.length > 0) {
        tplFilter.$and = [{ $or: ownerOr }];
      }
      await DesignerTemplate.updateMany(tplFilter, {
        $set: { folderId: String(defaultFolder._id), folderName: defaultFolder.name }
      });
    }
    const folders = await DesignerFolder.find(buildFolderOwnerFilter(req))
      .sort({ isDefault: -1, createdAt: 1 })
      .lean();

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
    if (!name) {
      return res.status(400).json({ success: false, message: 'Folder name is required.' });
    }
    if (RESERVED_FOLDER_NAMES.has(name.toLowerCase())) {
      return res.status(400).json({ success: false, message: `"${name}" is a reserved folder name.` });
    }
    const actor = getActor(req);
    const ownerFilter = buildFolderOwnerFilter(req);
    const dup = await DesignerFolder.findOne({
      ...ownerFilter,
      name: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i')
    }).lean();
    if (dup) {
      return res.status(409).json({ success: false, message: `Folder "${name}" already exists.` });
    }
    const created = await DesignerFolder.create({
      name,
      isDefault: false,
      ownerUserId: actor.userId || '',
      ownerEmail: actor.email || ''
    });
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
    const dup = await DesignerFolder.findOne({
      ...ownerFilter,
      _id: { $ne: folder._id },
      name: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i')
    }).lean();
    if (dup) {
      return res.status(409).json({ success: false, message: `Folder "${name}" already exists.` });
    }
    folder.name = name;
    await folder.save();
    await DesignerTemplate.updateMany(
      { folderId: String(folder._id) },
      { $set: { folderName: name } }
    );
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
      await DesignerTemplate.deleteMany({ folderId: folderIdStr });
      await Promise.allSettled(
        templatesInFolder.map((tpl) => deleteTemplateStorage(tpl.storagePath, tpl.bookVId, tpl))
      );
    }

    await DesignerFolder.deleteOne({ _id: folder._id });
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
    const rawFolderId = req.body?.folderId ? String(req.body.folderId).trim() : null;
    let folderName = '';
    if (rawFolderId) {
      const folderDoc = await DesignerFolder.findById(rawFolderId).lean();
      if (!folderDoc) {
        return res.status(404).json({ success: false, message: 'Target folder not found.' });
      }
      folderName = folderDoc.name;
    }
    doc.folderId = rawFolderId;
    doc.folderName = folderName;
    await doc.save();
    return res.json({ success: true, template: formatTemplate(doc) });
  } catch (error) {
    console.error('[AdminDesignerController] moveTemplateToFolder error:', error);
    return res.status(500).json({ success: false, message: 'Failed to move template' });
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
  submitTemplateForReview,
  revokeSubmission,
  sendTemplateToCorrection,
  approveTemplate,
  adminApproveTemplate,
  rejectTemplate
};
