const express = require('express');
const router = express.Router();
const customPlanController = require('../controllers/customPlanController');
const {
  authenticateUser,
  optionalAuthenticateUser
} = require('../middlewares/authMiddleware');
const { requireModule } = require('../../../../shared/middlewares/adminAccess');

// Public submission (attaches verified user identity when signed in)
router.post('/', optionalAuthenticateUser, customPlanController.submitCustomPlanRequest);

// Authenticated user's own requests
router.get('/my', authenticateUser, customPlanController.getMyCustomPlanRequests);

// Admin overview & status updates
router.get('/admin/all', requireModule('Custom Plan Requests'), customPlanController.getAdminCustomPlanRequests);
router.patch('/admin/:requestId', requireModule('Custom Plan Requests'), customPlanController.updateAdminCustomPlanRequest);

module.exports = router;
