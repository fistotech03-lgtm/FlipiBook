const express = require('express');
const router = express.Router();
const templateController = require('../controllers/templateController');

router.get('/books', templateController.getBookTemplates);
router.get('/popups', templateController.getPopupTemplates);
router.get('/:id', templateController.getTemplateById);

module.exports = router;
