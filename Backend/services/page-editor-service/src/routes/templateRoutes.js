const express = require('express');
const router = express.Router();
const templateController = require('../controllers/templateController');
const { uploadAsset } = require('../middlewares/uploadMiddleware');
const { requireModule } = require('../../../../shared/middlewares/adminAccess');

router.get('/admin/all', requireModule('Template Management'), templateController.getAllAdminTemplates);
router.post('/upload', requireModule('Template Management'), uploadAsset.array('files', 100), templateController.uploadTemplate);
router.patch('/:id/publish', requireModule('Template Management'), templateController.togglePublishTemplate);
router.delete('/:id', requireModule('Template Management'), templateController.deleteTemplate);

router.get('/books', templateController.getBookTemplates);
router.get('/popups', templateController.getPopupTemplates);
router.get('/:id', templateController.getTemplateById);

module.exports = router;
