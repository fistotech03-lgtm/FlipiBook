const express = require('express');
const router = express.Router();
const planController = require('../controllers/planController');
const { requireAdmin } = require('../middlewares/authMiddleware');

// Public routes for viewing plans on Pricing page
router.get('/', planController.getPlans);

// Privileged admin-only plan management & seed/reset routes
router.get('/admin/all', requireAdmin, planController.getAdminPlans);
router.put('/:planId', requireAdmin, planController.updatePlanAdmin);
router.get('/seed', requireAdmin, planController.seedPlans);
router.post('/seed', requireAdmin, planController.seedPlans);

// Single plan detail lookup
router.get('/:planId', planController.getPlanById);

module.exports = router;
