const { checkUpload } = require('../../../../shared/utils/uploadValidation');
const express = require('express');
const multer = require('multer');
const path = require('path');
const os = require('os');
const threedModelController = require('../controllers/threedModelController');
const { getStorageRoot } = require('../utils/storageHelper');
const { authenticateUser, optionalAuth } = require('../middlewares/authMiddleware');

const router = express.Router();

// Converted model asset read & public model metadata read (used by 3D viewer / share page)
router.get('/converted/:filename', optionalAuth, threedModelController.getConvertedFile);
router.get('/get-model/:modelId', optionalAuth, threedModelController.getModelById);

// All 3D model mutations and user model operations require authentication
router.use(authenticateUser);

const upload = multer({
  dest: path.join(os.tmpdir(), 'threed_uploads'),
  limits: { fileSize: 500 * 1024 * 1024 }
});

// Models Listing
router.get('/get-models', threedModelController.getModels);

// Chunked and Direct Uploads
router.post('/upload-chunk', upload.single('chunk'), threedModelController.uploadChunk);
router.post('/cancel-upload', threedModelController.cancelUpload);
router.post('/convert-model', upload.single('model'), checkUpload('model'), threedModelController.convertModel);

// Save Settings, Hotspots and Sessions
router.post('/save-settings', threedModelController.saveSettings);
router.post('/save-hotspots', threedModelController.saveHotspots);
router.post('/save-session', threedModelController.saveSession);
router.get('/get-session', threedModelController.getSession);

// Renaming
router.post('/rename-model', threedModelController.renameModel);
router.post('/rename-label', threedModelController.renameLabel);

// Deletion
router.delete('/delete-model/:emailId/:modelId', threedModelController.deleteModel);
router.delete('/delete-model/:modelId', threedModelController.deleteModel);
router.post('/delete-multiple-models', threedModelController.deleteMultipleModels);

module.exports = router;
