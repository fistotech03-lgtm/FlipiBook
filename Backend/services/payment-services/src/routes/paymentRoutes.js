const express = require('express');
const router = express.Router();
const planRoutes = require('./planRoutes');
const subscriptionRoutes = require('./subscriptionRoutes');
const checkoutRoutes = require('./checkoutRoutes');

// Mount sub-routes
router.use('/plans', planRoutes);
router.use('/subscription', subscriptionRoutes);
router.use('/checkout', checkoutRoutes);

module.exports = router;
