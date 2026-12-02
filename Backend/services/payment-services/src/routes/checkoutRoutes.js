const express = require('express');
const router = express.Router();
const { authenticateUser } = require('../middlewares/authMiddleware');
const {
  getCheckoutConfig,
  createRazorpayOrder,
  verifyRazorpayPayment,
  verifySandboxPayment,
  handleRazorpayWebhook,
  getMyTransactions
} = require('../controllers/razorpayController');

// Public checkout readiness & webhook endpoint
router.get('/config', getCheckoutConfig);
router.post('/webhook', handleRazorpayWebhook);

// Authenticated Razorpay / Sandbox checkout & transaction endpoints
router.post('/create-order', authenticateUser, createRazorpayOrder);
router.post('/verify-payment', authenticateUser, verifyRazorpayPayment);
router.post('/verify-sandbox', authenticateUser, verifySandboxPayment);
router.get('/transactions', authenticateUser, getMyTransactions);

module.exports = router;
