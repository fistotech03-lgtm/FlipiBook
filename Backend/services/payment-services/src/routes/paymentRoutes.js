const express = require('express');
const router = express.Router();
const planRoutes = require('./planRoutes');
const subscriptionRoutes = require('./subscriptionRoutes');
const checkoutRoutes = require('./checkoutRoutes');
const customPlanRoutes = require('./customPlanRoutes');

// Mount sub-routes
router.use('/plans', planRoutes);
router.use('/subscription', subscriptionRoutes);
router.use('/checkout', checkoutRoutes);
router.use('/custom-plan-requests', customPlanRoutes);

module.exports = router;
