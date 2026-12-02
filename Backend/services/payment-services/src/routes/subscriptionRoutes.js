const express = require('express');
const router = express.Router();
const { authenticateUser, requireAdmin } = require('../middlewares/authMiddleware');
const subscriptionController = require('../controllers/subscriptionController');

router.post('/sweep-expired', requireAdmin, subscriptionController.sweepExpiredSubscriptions);

router.use(authenticateUser);

router.get('/my-subscription', subscriptionController.getMySubscription);
router.get('/entitlements', subscriptionController.getMyEntitlements);
router.get('/guard-check', subscriptionController.getGuardStatus);
router.post('/subscribe', subscriptionController.subscribePlan);
router.post('/toggle-auto-renew', subscriptionController.toggleAutoRenew);
router.post('/cancel', subscriptionController.cancelSubscription);

module.exports = router;
