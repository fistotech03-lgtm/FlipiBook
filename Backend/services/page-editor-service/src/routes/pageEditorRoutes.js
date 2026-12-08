const express = require('express');
const router = express.Router();
const pageEditorController = require('../controllers/pageEditorController');
const { authenticateUser } = require('../middlewares/authMiddleware');
const pageRoutes = require('./pageRoutes');
const assetRoutes = require('./assetRoutes');

// Public status / health endpoint
router.get('/status', pageEditorController.getServiceStatus);

// Public route to resolve map URLs (expand shortlinks like maps.app.goo.gl)
router.get('/resolve-map-url', pageEditorController.resolveMapUrl);
router.get('/map-geocode', pageEditorController.geocodeMapQuery);
router.get('/map-tile', pageEditorController.getMapTile);
router.get('/pixabay', pageEditorController.searchPixabay);

// AI Image Generation, Correction & Day-by-Day History routes (proxies to FLUX.2-klein-4B microservice)
router.get('/ai-image/status', pageEditorController.getAiImageStatus);
router.get('/ai-image/history', authenticateUser, pageEditorController.getAiImageHistory);
router.post('/ai-image/generate', authenticateUser, pageEditorController.generateAiImage);
router.post('/ai-image/edit', authenticateUser, pageEditorController.editAiImage);

// Protected routes (requires authenticated user)
router.get('/data', authenticateUser, pageEditorController.getPageData);
router.get('/recent-elements', authenticateUser, pageEditorController.getRecentElements);
router.post('/recent-elements', authenticateUser, pageEditorController.saveRecentElement);
router.delete('/recent-elements', authenticateUser, pageEditorController.clearRecentElements);

// Sub-routes for page operations and asset operations (all strictly auth-checked)
router.use('/', pageRoutes);
router.use('/', assetRoutes);

module.exports = router;
