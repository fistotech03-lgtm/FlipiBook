const express = require('express');
const router = express.Router();
const { authenticateUser } = require('../middlewares/authMiddleware');
const { requireModule } = require('../../../../shared/middlewares/adminAccess');
const subscriptionController = require('../controllers/subscriptionController');

router.post('/sweep-expired', requireModule('User Pricing'), subscriptionController.sweepExpiredSubscriptions);

router.use(authenticateUser);

router.get('/my-subscription', subscriptionController.getMySubscription);
router.get('/entitlements', subscriptionController.getMyEntitlements);
router.get('/guard-check', subscriptionController.getGuardStatus);
router.post('/subscribe', subscriptionController.subscribePlan);
router.post('/toggle-auto-renew', subscriptionController.toggleAutoRenew);
router.post('/cancel', subscriptionController.cancelSubscription);

module.exports = router;
