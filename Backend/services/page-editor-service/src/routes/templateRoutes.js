const express = require('express');
const router = express.Router();
const templateController = require('../controllers/templateController');
const { uploadAsset } = require('../middlewares/uploadMiddleware');

router.get('/admin/all', templateController.getAllAdminTemplates);
router.post('/upload', uploadAsset.array('files', 100), templateController.uploadTemplate);
router.patch('/:id/publish', templateController.togglePublishTemplate);
router.delete('/:id', templateController.deleteTemplate);

router.get('/books', templateController.getBookTemplates);
router.get('/popups', templateController.getPopupTemplates);
router.get('/:id', templateController.getTemplateById);

module.exports = router;
