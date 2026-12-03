const express = require('express');
const router = express.Router();
const templateController = require('../controllers/templateController');
const { uploadAsset } = require('../middlewares/uploadMiddleware');
const { authenticateAdmin } = require('../middlewares/authMiddleware');

router.get('/admin/all', authenticateAdmin, templateController.getAllAdminTemplates);
router.post('/upload', authenticateAdmin, uploadAsset.array('files', 100), templateController.uploadTemplate);
router.patch('/:id/publish', authenticateAdmin, templateController.togglePublishTemplate);
router.delete('/:id', authenticateAdmin, templateController.deleteTemplate);

router.get('/books', templateController.getBookTemplates);
router.get('/popups', templateController.getPopupTemplates);
router.get('/:id', templateController.getTemplateById);

module.exports = router;
