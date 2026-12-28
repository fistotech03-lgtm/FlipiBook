const express = require('express');
const router = express.Router();
const customPlanController = require('../controllers/customPlanController');
const {
  authenticateUser,
  optionalAuthenticateUser,
  requireAdmin
} = require('../middlewares/authMiddleware');

// Public submission (attaches verified user identity when signed in)
router.post('/', optionalAuthenticateUser, customPlanController.submitCustomPlanRequest);

// Authenticated user's own requests
router.get('/my', authenticateUser, customPlanController.getMyCustomPlanRequests);

// Admin overview & status updates
router.get('/admin/all', requireAdmin, customPlanController.getAdminCustomPlanRequests);
router.patch('/admin/:requestId', requireAdmin, customPlanController.updateAdminCustomPlanRequest);

module.exports = router;
