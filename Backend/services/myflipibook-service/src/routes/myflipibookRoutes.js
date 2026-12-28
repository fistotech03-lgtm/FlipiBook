const express = require('express');
const router = express.Router();
const { authenticateUser, optionalAuth } = require('../middlewares/authMiddleware');
const { requireFeature, requireComparisonFeature } = require('../../../../shared/middlewares/entitlementGuard');
const folderController = require('../controllers/folderController');
const bookController = require('../controllers/bookController');

// Editor previews require ownership. Public shares use the reader routes.
router.get('/preview/:v_id', authenticateUser, bookController.previewBook);
router.get('/get', authenticateUser, bookController.getBook);

// All other flipbook, gallery, publish, and folder routes require authentication
router.use(authenticateUser);

router.post(
  '/publish',
  requireComparisonFeature('previewPublishing', {
    requiredPlanName: 'Silver',
    featureLabel: 'Flipbook Publishing',
    fallbackFeatureKey: 'publishingSupport'
  }),
  bookController.publishBook
);
router.get('/get-gallery-assets', bookController.getGalleryAssets);
router.post('/use-gallery-asset', bookController.useGalleryAsset);

// --- Folder Management ---
router.get('/folders', folderController.getFolders);
router.post('/folder/create', folderController.createFolder);
router.post('/folder/rename', folderController.renameFolder);
router.post('/folder/reorder', folderController.reorderFolders);
router.delete('/folder', folderController.deleteFolder);

// --- Flipbook CRUD & Actions ---
router.get('/list', bookController.getBooks);
router.get('/favorites', bookController.getFavoriteBooks);
router.post('/favorite', bookController.toggleFavorite);
router.post('/trash', bookController.trashBook);
router.post('/restore', bookController.restoreBook);
router.post('/empty-trash', bookController.emptyTrash);
router.post('/rename', bookController.renameBook);
router.post('/move', bookController.moveBook);
router.delete('/delete/:v_id', bookController.deleteBookPermanently);
router.delete('/delete', bookController.deleteBookPermanently);
router.post('/remove-recent', bookController.removeRecent);
router.post('/unpublish', bookController.unpublishBook);
router.post('/save', bookController.saveBook);
router.post('/save/chunk', bookController.saveChunk);
router.post('/save-pages-batch', bookController.savePagesBatch);
router.post('/rename-page', bookController.renamePage);
router.post('/delete-page', bookController.deletePage);
router.post('/update-settings', bookController.updateSettings);

// --- Book Translation & Cloning ---
router.post(
  '/translate-clone',
  requireComparisonFeature(['translateAllPages', 'entireBookTranslation'], {
    requiredPlanName: 'Gold',
    featureLabel: 'Entire Book Translation',
    fallbackFeatureKey: 'languageOptions'
  }),
  bookController.translateCloneBook
);
router.get('/translation-status/:jobId', bookController.getTranslationStatus);
router.post('/translation-cancel/:jobId', bookController.cancelTranslation);
router.post('/translation-retry/:jobId', bookController.retryTranslation);
router.post(
  '/translate-text',
  requireComparisonFeature('selectedTextTranslation', {
    requiredPlanName: 'Gold',
    featureLabel: 'Selected Text Translation',
    fallbackFeatureKey: 'languageOptions'
  }),
  bookController.translateTextSnippet
);

module.exports = router;
