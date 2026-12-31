const express = require('express');
const router = express.Router();
const adminDesignerController = require('../controllers/adminDesignerController');
const {
  requireDesignerAccess,
  requireReviewerAccess,
  requireSuperAdminAccess
} = require('../middlewares/designerPermissionMiddleware');
const {
  uploadDesignerAsset,
  uploadCorrectionReference
} = require('../middlewares/designerUploadMiddleware');

// Folder Management
router.get('/folders', requireDesignerAccess, adminDesignerController.listFolders);
router.post('/folders', requireDesignerAccess, adminDesignerController.createFolder);
router.patch('/folders/:folderId', requireDesignerAccess, adminDesignerController.renameFolder);
router.delete('/folders/:folderId', requireDesignerAccess, adminDesignerController.deleteFolder);
router.post('/templates/:idOrVId/move', requireDesignerAccess, adminDesignerController.requireTemplateOwner, adminDesignerController.moveTemplateToFolder);

// Metadata & CRUD
router.get('/templates', requireDesignerAccess, adminDesignerController.listTemplates);
router.get('/templates/next-code', requireDesignerAccess, adminDesignerController.getNextTemplateCode);
router.get('/templates/categories', requireDesignerAccess, adminDesignerController.listTemplateCategories);
router.post('/templates', requireDesignerAccess, adminDesignerController.createTemplate);
router.get('/templates/:idOrVId', requireDesignerAccess, adminDesignerController.getTemplateById);
router.patch('/templates/:idOrVId', requireDesignerAccess, adminDesignerController.updateTemplate);
router.post('/templates/:idOrVId/duplicate', requireDesignerAccess, adminDesignerController.requireTemplateOwner, adminDesignerController.duplicateTemplate);
router.delete('/templates/:idOrVId', requireDesignerAccess, adminDesignerController.deleteTemplate);

// Page Editor Content & Assets
router.put('/templates/:bookVId/pages', requireDesignerAccess, adminDesignerController.requireTemplateOwner, adminDesignerController.saveTemplatePages);
router.get('/templates/:bookVId/assets', requireDesignerAccess, adminDesignerController.listTemplateAssets);
router.post(
  '/templates/:bookVId/assets',
  requireDesignerAccess,
  adminDesignerController.requireTemplateOwner,
  uploadDesignerAsset.any(),
  adminDesignerController.uploadTemplateAssets
);
router.delete('/templates/:bookVId/assets/:fileName', requireDesignerAccess, adminDesignerController.requireTemplateOwner, adminDesignerController.deleteTemplateAsset);

// Correction Reference Assets
router.get(
  '/templates/:bookVId/correction-references',
  requireDesignerAccess,
  adminDesignerController.listCorrectionReferenceAssets
);
router.post(
  '/templates/:bookVId/correction-references',
  requireReviewerAccess,
  uploadCorrectionReference.any(),
  adminDesignerController.uploadCorrectionReferenceAssets
);
router.delete(
  '/templates/:bookVId/correction-references/:fileName',
  requireReviewerAccess,
  adminDesignerController.deleteCorrectionReferenceAsset
);

// Review Workflow
router.post('/templates/:idOrVId/submit', requireDesignerAccess, adminDesignerController.submitTemplateForReview);
router.post('/templates/:idOrVId/revoke-submit', requireDesignerAccess, adminDesignerController.revokeSubmission);
router.patch('/templates/:idOrVId/corrections/:correctionId', requireDesignerAccess, adminDesignerController.updateCorrectionStatus);
router.post('/templates/:idOrVId/correction', requireReviewerAccess, adminDesignerController.sendTemplateToCorrection);
router.post('/templates/:idOrVId/reopen-correction', requireSuperAdminAccess, adminDesignerController.reopenTemplateForCorrection);
router.post('/templates/:idOrVId/approve', requireSuperAdminAccess, adminDesignerController.approveTemplate);
router.patch('/templates/:idOrVId/publish', requireSuperAdminAccess, adminDesignerController.togglePublishTemplate);
router.post('/templates/:idOrVId/admin-approve', requireReviewerAccess, adminDesignerController.adminApproveTemplate);
router.post('/templates/:idOrVId/reject', requireSuperAdminAccess, adminDesignerController.rejectTemplate);

module.exports = router;
