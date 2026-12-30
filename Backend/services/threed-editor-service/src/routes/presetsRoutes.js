const express = require('express');
const presetsController = require('../controllers/presetsController');
const { requireModule } = require('../../../../shared/middlewares/adminAccess');

const router = express.Router();

router.get('/hdri', presetsController.getHdriPresets);
router.get('/materials', presetsController.getMaterialPresets);
router.get('/models', presetsController.getPresetModels);
router.get('/models/:id', presetsController.getPresetModelById);
router.post('/models', requireModule('3D Editor Assets'), presetsController.addPresetModel);
router.put('/models/:id', requireModule('3D Editor Assets'), presetsController.updatePresetModel);
router.delete('/models/:id', requireModule('3D Editor Assets'), presetsController.deletePresetModel);

module.exports = router;
