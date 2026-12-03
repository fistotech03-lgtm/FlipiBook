const express = require('express');
const presetsController = require('../controllers/presetsController');
const { authenticateAdmin } = require('../middlewares/authMiddleware');

const router = express.Router();

router.get('/hdri', presetsController.getHdriPresets);
router.get('/materials', presetsController.getMaterialPresets);
router.get('/models', presetsController.getPresetModels);
router.get('/models/:id', presetsController.getPresetModelById);
router.post('/models', authenticateAdmin, presetsController.addPresetModel);
router.put('/models/:id', authenticateAdmin, presetsController.updatePresetModel);
router.delete('/models/:id', authenticateAdmin, presetsController.deletePresetModel);

module.exports = router;
