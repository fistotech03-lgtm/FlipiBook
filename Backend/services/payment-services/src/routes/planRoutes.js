const express = require('express');
const router = express.Router();
const planController = require('../controllers/planController');
const { requireModule } = require('../../../../shared/middlewares/adminAccess');

// Public routes for viewing plans on Pricing page
router.get('/', planController.getPlans);

// Privileged admin-only plan management & seed/reset routes
router.get('/admin/all', requireModule('User Pricing', 'User Management'), planController.getAdminPlans);
router.put('/:planId', requireModule('User Pricing'), planController.updatePlanAdmin);
router.get('/seed', requireModule('User Pricing'), planController.seedPlans);
router.post('/seed', requireModule('User Pricing'), planController.seedPlans);

// Single plan detail lookup
router.get('/:planId', planController.getPlanById);

module.exports = router;
