const { checkUpload } = require('../../../../shared/utils/uploadValidation');
const express = require('express');
const router = express.Router();
const assetController = require('../controllers/assetController');
const { authenticateUser } = require('../middlewares/authMiddleware');
const { uploadAsset, upload3DModel } = require('../middlewares/uploadMiddleware');

// Page Editor asset management routes (strictly authenticated)
router.post('/upload-asset', authenticateUser, uploadAsset.single('file'), checkUpload('asset'), assetController.uploadAsset);
router.post('/upload-3d-model', authenticateUser, upload3DModel.single('model'), checkUpload('model'), assetController.upload3DModel);
router.post('/delete-asset', authenticateUser, assetController.deleteAsset);
router.delete('/delete-asset', authenticateUser, assetController.deleteAsset);
router.get('/get-gallery-assets', authenticateUser, assetController.getGalleryAssets);
router.post('/rename-gallery-asset', authenticateUser, assetController.renameGalleryAsset);
router.post('/delete-gallery-asset', authenticateUser, assetController.deleteGalleryAsset);
router.post('/use-gallery-asset', authenticateUser, assetController.useGalleryAsset);

module.exports = router;
