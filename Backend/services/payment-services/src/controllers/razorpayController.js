const crypto = require('crypto');
const Plan = require('../models/plan');
const PaymentTransaction = require('../models/paymentTransaction');
const SubscriptionEvent = require('../models/subscriptionEvent');
const {
  getAuthUser,
  normalizeBillingCycle,
  activateSubscriptionForUser
} = require('./subscriptionController');

const RAZORPAY_API_BASE = 'https://api.razorpay.com/v1';
const GST_RATE_PERCENT = 18;

/**
 * Reads Razorpay credentials dynamically from environment variables.
 * When merchant keys aren't added yet, sandbox fallback remains active so
 * teams can test end-to-end checkout, GST invoicing, quota provisioning,
 * and admin user management before going live.
 */
const getRazorpayConfig = () => {
  const keyId = (process.env.RAZORPAY_KEY_ID || '').trim();
  const keySecret = (process.env.RAZORPAY_KEY_SECRET || '').trim();
  const webhookSecret = (process.env.RAZORPAY_WEBHOOK_SECRET || '').trim();
  const production = require('../../../../shared/utils/securityConfig').isProduction();
  const sandboxFallback = production
    ? process.env.PAYMENT_SANDBOX_FALLBACK === 'true'
    : process.env.PAYMENT_SANDBOX_FALLBACK !== 'false';
  const configured = Boolean(keyId && keySecret && (!production || (keyId.startsWith('rzp_live_') && webhookSecret)));

  return {
    keyId,
    keySecret,
    webhookSecret,
    configured,
    sandboxEnabled: !configured && sandboxFallback,
    webhookConfigured: Boolean(webhookSecret),
    mode: configured
      ? keyId.startsWith('rzp_live_')
        ? 'live'
        : 'test'
      : sandboxFallback
      ? 'sandbox'
      : 'unconfigured'
  };
};

/**
 * Constant-time HMAC-SHA256 verification helper
 */
const verifyHmacSha256 = (payload, expectedSignature, secret) => {
  if (!payload || !expectedSignature || !secret) return false;
  const computed = crypto
    .createHmac('sha256', secret)
    .update(payload)
    .digest('hex');

  const computedBuf = Buffer.from(computed, 'utf8');
  const signatureBuf = Buffer.from(String(expectedSignature), 'utf8');
  if (computedBuf.length !== signatureBuf.length) return false;
  return crypto.timingSafeEqual(computedBuf, signatureBuf);
};

/**
 * Authoritative server-side amount calculation in INR & paise (including annual savings & 18% GST)
 */
const computePlanOrderAmount = (plan, billingCycle, { includeGst = true } = {}) => {
  const cycle = normalizeBillingCycle(billingCycle, 'monthly');
  if (Number(plan.price) === 0 && plan.billingCycle === 'free' && Number(plan.tier ?? 1) === 1) {
    return {
      cycle: 'free',
      subtotalAmount: 0,
      discountAmount: 0,
      gstRate: 0,
      gstAmount: 0,
      amountINR: 0,
      amountPaise: 0,
      currency: plan.currency || 'INR'
    };
  }

  if (!['yearly', 'monthly'].includes(normalizeBillingCycle(billingCycle, null)) ||
      !(Number(plan.price) > 0) || plan.billingCycle === 'free' || Number(plan.tier) === 1) {
    throw new Error('Invalid paid plan or billing cycle');
  }
  const monthlyRate = Number(plan.pricing?.monthlyPrice ?? plan.price);
  const subtotalAmount =
    cycle === 'yearly'
      ? Number(plan.pricing?.annualTotalPrice ?? monthlyRate * 12)
      : monthlyRate;

  if (!(monthlyRate > 0 && subtotalAmount > 0) || !Number.isSafeInteger(Math.round(subtotalAmount * 100)) ||
      Math.round(subtotalAmount * 100) < 1 || (plan.currency || 'INR').toUpperCase() !== 'INR') {
    throw new Error('Invalid plan price or currency');
  }
  const fullAnnualAmount = cycle === 'yearly' ? monthlyRate * 12 : monthlyRate;
  const discountAmount = Math.max(0, fullAnnualAmount - subtotalAmount);
  const gstAmount = includeGst ? Math.round((subtotalAmount * GST_RATE_PERCENT) / 100) : 0;
  const amountINR = subtotalAmount + gstAmount;

  return {
    cycle,
    subtotalAmount,
    discountAmount,
    gstRate: includeGst ? GST_RATE_PERCENT : 0,
    gstAmount,
    amountINR,
    amountPaise: Math.round(amountINR * 100),
    currency: (plan.currency || 'INR').toUpperCase()
  };
};

const generateInvoiceNumber = (planNameOrId) => {
  const year = new Date().getFullYear();
  const code = String(planNameOrId || 'PLN').replace(/[^a-zA-Z0-9]/g, '').slice(0, 3).toUpperCase() || 'PLN';
  const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `INV-${year}-${code}-${suffix}`;
};

const createRazorpayRemoteOrder = async ({ keyId, keySecret, amountPaise, currency, receipt, notes }) => {
  const authHeader = `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`;

  const response = await fetch(`${RAZORPAY_API_BASE}/orders`, {
    method: 'POST',
    signal: AbortSignal.timeout(15000), redirect: 'error',
    headers: {
      Authorization: authHeader,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      amount: amountPaise,
      currency,
      receipt,
      payment_capture: 1,
      notes
    })
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const msg = data?.error?.description || data?.error?.reason || 'Razorpay order creation failed';
    const err = new Error(msg);
    err.statusCode = response.status;
    err.gatewayError = data?.error || null;
    throw err;
  }

  return data;
};

/**
 * GET /api/payment/checkout/config
 */
exports.getCheckoutConfig = async (req, res) => {
  const { keyId, configured, sandboxEnabled, webhookConfigured, mode } = getRazorpayConfig();

  res.status(200).json({
    success: true,
    gateway: configured ? 'razorpay' : sandboxEnabled ? 'sandbox' : 'razorpay',
    configured,
    sandboxEnabled,
    webhookConfigured,
    mode,
    gstRate: GST_RATE_PERCENT,
    currency: 'INR',
    currencySymbol: '₹',
    keyId: configured ? keyId : null
  });
};

/**
 * POST /api/payment/checkout/create-order
 * Validates DB plan pricing, honors Idempotency-Key, activates free plans directly,
 * and creates either a live Razorpay Order OR a Sandbox Test Order until merchant keys arrive.
 */
exports.createRazorpayOrder = async (req, res) => {
  try {
    const { userObjectID, userID, emailId } = getAuthUser(req);
    if (!userObjectID && !userID) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required. Please sign in to continue checkout.'
      });
    }

    const { planId, billingCycle = 'monthly', idempotencyKey: bodyIdemKey } = req.body || {};
    const requestKey = (req.headers['idempotency-key'] || bodyIdemKey || '').toString().trim() || null;

    if (!planId) {
      return res.status(400).json({ success: false, message: 'planId is required' });
    }

    const plan = await Plan.findOne({ planId: String(planId).trim(), isActive: true });
    if (!plan) {
      return res.status(404).json({ success: false, message: 'Plan not found' });
    }

    if (plan.billingCycle !== 'free' && !['monthly', 'yearly'].includes(normalizeBillingCycle(billingCycle, null))) {
      return res.status(400).json({ success: false, message: 'Invalid billing period' });
    }
    const {
      cycle,
      subtotalAmount,
      discountAmount,
      gstRate,
      gstAmount,
      amountINR,
      amountPaise,
      currency
    } = computePlanOrderAmount(plan, billingCycle);

    // Free Bronze plan activates directly without payment
    if (amountPaise <= 0) {
      const subscription = await activateSubscriptionForUser({
        userObjectID,
        userID,
        emailId,
        plan,
        billingCycle: 'free',
        gatewayInfo: {
          provider: 'free',
          customerId: null,
          subscriptionId: null
        },
        actorRole: 'user',
        actorEmail: emailId,
        eventType: 'FREE_ACTIVATED',
        reason: 'Bronze Free plan activated from Pricing page',
        ipAddress: req.headers['x-real-ip'] || req.ip
      });

      return res.status(200).json({
        success: true,
        freeActivation: true,
        mode: 'free',
        message: `${plan.name} (Free) plan activated successfully`,
        subscription
      });
    }

    const { keyId, keySecret, configured, sandboxEnabled, mode } = getRazorpayConfig();
    const idempotencyKey = requestKey && crypto.createHash('sha256')
      .update(JSON.stringify([userID || userObjectID, plan.planId, cycle, mode, requestKey])).digest('hex');
    // Check Idempotency Key to prevent duplicate orders on double clicks
    if (idempotencyKey) {
      const existingOrder = await PaymentTransaction.findOne({
        idempotencyKey, ...customerScope(req), planId: plan.planId, billingCycle: cycle,
        status: { $in: ['pending', 'success'] }
      }).lean();
      if (existingOrder && existingOrder.gatewayOrderId && (configured || sandboxEnabled)) {
        return res.status(200).json({
          success: true,
          idempotentReplay: true,
          mode,
          sandboxMode: existingOrder.paymentGateway === 'sandbox',
          transactionId: existingOrder._id,
          billingCycle: existingOrder.billingCycle,
          pricingBreakdown: {
            subtotalAmount: existingOrder.subtotalAmount,
            discountAmount: existingOrder.discountAmount,
            gstRate: existingOrder.gstRate,
            gstAmount: existingOrder.gstAmount,
            amountINR: existingOrder.amount,
            amountPaise: Math.round(existingOrder.amount * 100),
            currency: existingOrder.currency
          },
          plan: {
            planId: plan.planId,
            name: plan.name,
            description: plan.description,
            currency,
            amount: existingOrder.amount,
            amountPaise: Math.round(existingOrder.amount * 100)
          },
          order: {
            id: existingOrder.gatewayOrderId,
            amount: Math.round(existingOrder.amount * 100),
            currency: existingOrder.currency,
            receipt: existingOrder.metadata?.receipt || null,
            status: existingOrder.status === 'success' ? 'paid' : 'created'
          }
        });
      }
    }

    const receipt = `rcpt_${plan.planId}_${Date.now()}`.slice(0, 40);
    if (!configured && !sandboxEnabled) {
      return res.status(503).json({
        success: false,
        code: 'RAZORPAY_NOT_CONFIGURED',
        configured: false,
        message: 'Razorpay merchant kit is not configured yet.',
        orderPreview: {
          planId: plan.planId,
          planName: plan.name,
          billingCycle: cycle,
          subtotalAmount,
          discountAmount,
          gstRate,
          gstAmount,
          currency,
          amount: amountINR,
          amountPaise,
          receipt
        }
      });
    }

    const transaction = await PaymentTransaction.create({
      ...(userObjectID ? { userObjectID } : {}),
      ...(userID ? { userID } : {}),
      ...(emailId ? { emailId } : {}),
      planId: plan.planId,
      planName: plan.name,
      billingCycle: cycle,
      subtotalAmount,
      discountAmount,
      gstRate,
      gstAmount,
      amount: amountINR,
      currency,
      status: 'pending',
      paymentGateway: configured ? 'razorpay' : 'sandbox',
      ...(idempotencyKey ? { idempotencyKey } : {}),
      metadata: {
        receipt,
        amountPaise,
        mode
      }
    });

    // Sandbox test-order path before Razorpay merchant kit is configured
    if (!configured && sandboxEnabled) {
      const sandboxOrderId = `order_sbx_${crypto.randomBytes(6).toString('hex')}`;
      transaction.gatewayOrderId = sandboxOrderId;
      transaction.metadata = {
        ...transaction.metadata,
        sandboxOrderCreatedAt: new Date().toISOString()
      };
      await transaction.save();

      return res.status(200).json({
        success: true,
        configured: false,
        sandboxMode: true,
        mode: 'sandbox',
        transactionId: transaction._id,
        billingCycle: cycle,
        pricingBreakdown: {
          subtotalAmount,
          discountAmount,
          gstRate,
          gstAmount,
          amountINR,
          amountPaise,
          currency
        },
        plan: {
          planId: plan.planId,
          name: plan.name,
          description: plan.description,
          currency,
          amount: amountINR,
          amountPaise,
          storageFormatted: plan.storage?.formattedStorage
        },
        order: {
          id: sandboxOrderId,
          amount: amountPaise,
          currency,
          receipt,
          status: 'created'
        },
        prefill: {
          email: emailId || req.user?.email || '',
          name: req.user?.name || req.user?.displayName || ''
        }
      });
    }

    // Live / Test Razorpay Orders API path when keys are present
    try {
      const razorpayOrder = await createRazorpayRemoteOrder({
        keyId,
        keySecret,
        amountPaise,
        currency,
        receipt,
        notes: {
          planId: plan.planId,
          planName: plan.name,
          billingCycle: cycle,
          emailId: emailId || '',
          userID: userID || '',
          transactionId: String(transaction._id)
        }
      });

      if (!razorpayOrder.id || razorpayOrder.amount !== amountPaise || razorpayOrder.currency !== currency) {
        throw new Error('Provider order did not match checkout');
      }
      transaction.gatewayOrderId = razorpayOrder.id;
      transaction.metadata = {
        ...transaction.metadata,
        razorpayOrderStatus: razorpayOrder.status
      };
      await transaction.save();

      return res.status(200).json({
        success: true,
        configured: true,
        sandboxMode: false,
        mode,
        keyId,
        transactionId: transaction._id,
        billingCycle: cycle,
        pricingBreakdown: {
          subtotalAmount,
          discountAmount,
          gstRate,
          gstAmount,
          amountINR,
          amountPaise,
          currency
        },
        plan: {
          planId: plan.planId,
          name: plan.name,
          description: plan.description,
          currency,
          amount: amountINR,
          amountPaise
        },
        order: {
          id: razorpayOrder.id,
          amount: razorpayOrder.amount,
          currency: razorpayOrder.currency,
          receipt: razorpayOrder.receipt,
          status: razorpayOrder.status
        },
        prefill: {
          email: emailId || req.user?.email || '',
          name: req.user?.name || req.user?.displayName || ''
        }
      });
    } catch (gatewayErr) {
      transaction.status = 'failed';
      transaction.metadata = {
        ...transaction.metadata,
        error: gatewayErr.message,
        gatewayError: gatewayErr.gatewayError || null
      };
      await transaction.save();

      return res.status(gatewayErr.statusCode && gatewayErr.statusCode >= 400 ? 502 : 500).json({
        success: false,
        code: 'RAZORPAY_ORDER_FAILED',
        message: gatewayErr.message || 'Unable to create Razorpay order'
      });
    }
  } catch (error) {
    if (error.code === 11000) return reject(res, 409, 'Order already submitted');
    console.error('[Razorpay Controller] createRazorpayOrder error:', error.message);
    return res.status(500).json({
      success: false,
      message: 'Failed to initiate checkout'
    });
  }
};

/**
 * POST /api/payment/checkout/verify-sandbox
 * Completes a verified sandbox purchase when live Razorpay keys are not yet attached,
 * creating full GST invoice records, UserSubscription quotas, User summary sync, and audit logs.
 */
const customerScope = (req) => {
  const { userID, userObjectID } = getAuthUser(req);
  if (userID) return { userID };
  return userObjectID ? { userObjectID } : null;
};

const receiptFields = '_id planId planName billingCycle subtotalAmount discountAmount gstRate gstAmount amount currency status paymentGateway paymentMethod gatewayOrderId gatewayTransactionId invoiceNumber createdAt updatedAt';
const receiptFor = (tx) => Object.fromEntries(receiptFields.split(' ').map(key => [key, tx[key]]));

const captureMatches = (tx, payment) =>
  typeof payment?.id === 'string' && /^pay_[a-zA-Z0-9]+$/.test(payment.id) &&
  payment.order_id === tx.gatewayOrderId && payment.status === 'captured' && payment.captured === true &&
  payment.currency === 'INR' && tx.currency === payment.currency &&
  Number.isSafeInteger(payment.amount) && payment.amount > 0 &&
  payment.amount === Math.round(tx.amount * 100) && payment.amount === tx.metadata?.amountPaise;

const reject = (res, status, message) => res.status(status).json({ success: false, message });

async function completePurchase(tx, paymentId, method, res, webhook = false) {
  const sandboxMode = tx.paymentGateway === 'sandbox';
  if ((!tx.userID && !tx.userObjectID) || !['monthly', 'yearly'].includes(tx.billingCycle) || !(tx.amount > 0)) {
    return reject(res, 409, 'Invalid saved checkout');
  }
  if (tx.status === 'success') {
    if (tx.gatewayTransactionId !== paymentId) return reject(res, 409, 'Payment mismatch');
    if (webhook) return res.status(200).json({ success: true, received: true });
    const subscription = await require('../models/userSubscription').findOne({ lastTransactionRef: tx._id });
    return res.status(200).json({ success: true, idempotentReplay: true, sandboxMode, transaction: receiptFor(tx), subscription });
  }
  const plan = await Plan.findOne({ planId: tx.planId, isActive: true });
  if (!plan || !(plan.price > 0) || plan.billingCycle === 'free' || !(plan.tier > 1)) {
    return reject(res, 409, 'Purchased plan unavailable');
  }
  // A callback and webhook may arrive together. A crashed worker's claim expires.
  const claim = crypto.randomUUID();
  const locked = await PaymentTransaction.findOneAndUpdate({
    _id: tx._id, status: { $in: ['pending', 'failed'] },
    $or: [{ 'metadata.claimUntil': { $exists: false } }, { 'metadata.claimUntil': { $lt: Date.now() } }]
  }, { $set: { 'metadata.claim': claim, 'metadata.claimUntil': Date.now() + 90000 } }, { returnDocument: 'after' });
  if (!locked) {
    res.setHeader('Retry-After', '3');
    return reject(res, 409, 'Payment is already being processed or closed');
  }
  const scope = { _id: tx._id, 'metadata.claim': claim, status: { $in: ['pending', 'failed'] } };
  const release = { 'metadata.claim': 1, 'metadata.claimUntil': 1 };
  try {
    const subscription = await activateSubscriptionForUser({
      userObjectID: tx.userObjectID, userID: tx.userID, emailId: tx.emailId, plan,
      billingCycle: tx.billingCycle, transactionRef: tx._id, amount: tx.amount, currency: tx.currency,
      actorRole: webhook ? 'webhook' : 'user', eventType: sandboxMode ? 'SANDBOX_PURCHASED' : null,
      gatewayInfo: { provider: tx.paymentGateway, subscriptionId: paymentId, method }
    });
    const completed = await PaymentTransaction.findOneAndUpdate(scope, {
      $set: { status: 'success', gatewayTransactionId: paymentId, paymentMethod: method,
        invoiceNumber: tx.invoiceNumber || generateInvoiceNumber(plan.name) },
      $unset: release
    }, { returnDocument: 'after' });
    if (!completed) throw new Error('Checkout claim changed');
    if (webhook) return res.status(200).json({ success: true, received: true });
    return res.status(200).json({ success: true, sandboxMode, message: 'Payment verified and plan activated',
      transaction: receiptFor(completed), subscription });
  } catch (err) {
    await PaymentTransaction.updateOne(scope, { $unset: release });
    throw err;
  }
}

exports.verifySandboxPayment = async (req, res) => {
  try {
    if (!getRazorpayConfig().sandboxEnabled) return reject(res, 403, 'Sandbox disabled');
    const scope = customerScope(req);
    if (!scope) return reject(res, 401, 'Authentication required');
    const { orderId, transactionId } = req.body || {};
    if (typeof (orderId || transactionId) !== 'string') return reject(res, 400, 'Invalid order');
    const tx = await PaymentTransaction.findOne({ ...scope, paymentGateway: 'sandbox',
      ...(orderId ? { gatewayOrderId: orderId } : { _id: transactionId }) });
    if (!tx || !tx.gatewayOrderId) return reject(res, 404, 'Order not found');
    return await completePurchase(tx, tx.gatewayTransactionId || 'pay_sbx_' + String(tx._id), 'Sandbox', res);
  } catch {
    return reject(res, 503, 'Could not confirm sandbox purchase');
  }
};

exports.verifyRazorpayPayment = async (req, res) => {
  try {
    const scope = customerScope(req);
    if (!scope) return reject(res, 401, 'Authentication required');
    const { keyId, keySecret, configured, mode } = getRazorpayConfig();
    if (!configured) return reject(res, 503, 'Checkout unavailable');
    const { razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: signature } = req.body || {};
    if (![orderId, paymentId, signature].every(v => typeof v === 'string' && v.length > 0 && v.length <= 128) ||
        !/^pay_[a-zA-Z0-9]+$/.test(paymentId)) return reject(res, 400, 'Invalid payment details');
    const tx = await PaymentTransaction.findOne({ ...scope, gatewayOrderId: orderId, paymentGateway: 'razorpay', 'metadata.mode': mode });
    if (!tx) return reject(res, 404, 'Order not found');
    if (!verifyHmacSha256(tx.gatewayOrderId + '|' + paymentId, signature, keySecret)) {
      return reject(res, 400, 'Invalid payment signature');
    }
    const reply = await fetch(RAZORPAY_API_BASE + '/payments/' + paymentId, {
      headers: { Authorization: 'Basic ' + Buffer.from(keyId + ':' + keySecret).toString('base64') },
      signal: AbortSignal.timeout(10000), redirect: 'error'
    });
    if (!reply.ok) return reject(res, 502, 'Payment confirmation unavailable');
    const payment = await reply.json();
    if (payment.id !== paymentId || !captureMatches(tx, payment)) return reject(res, 409, 'Matching payment capture required');
    return await completePurchase(tx, paymentId, payment.method || 'Razorpay', res);
  } catch {
    return reject(res, 503, 'Payment confirmation unavailable');
  }
};

exports.handleRazorpayWebhook = async (req, res) => {
  try {
    const { webhookSecret, webhookConfigured, configured, mode } = getRazorpayConfig();
    if (!configured || !webhookConfigured) {
      return res.status(503).json({
        success: false,
        code: 'RAZORPAY_WEBHOOK_NOT_CONFIGURED',
        message: 'RAZORPAY_WEBHOOK_SECRET is not configured yet'
      });
    }

    const signature = req.headers['x-razorpay-signature'];
    const rawPayload = req.rawBody;

    if (!verifyHmacSha256(rawPayload, signature, webhookSecret)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid Razorpay webhook signature'
      });
    }

    const event = req.body?.event;
    const paymentEntity = req.body?.payload?.payment?.entity;
    const orderEntity = req.body?.payload?.order?.entity;
    const orderId = paymentEntity?.order_id || orderEntity?.id;
    const paymentId = paymentEntity?.id || null;

    if (typeof orderId !== 'string' || !orderId) {
      return res.status(200).json({ success: true, ignored: true, event });
    }

    const transaction = await PaymentTransaction.findOne({ gatewayOrderId: orderId, paymentGateway: 'razorpay', 'metadata.mode': mode });
    if (!transaction) {
      return res.status(200).json({ success: true, unhandledOrder: orderId, event });
    }

    if (event === 'payment.captured' || event === 'order.paid') {
      if (!captureMatches(transaction, paymentEntity)) return reject(res, 409, 'Matching payment capture required');
      return await completePurchase(transaction, paymentId, paymentEntity.method || 'Razorpay', res, true);
    } else if (event === 'payment.failed') {
      await PaymentTransaction.updateOne({ _id: transaction._id, status: 'pending', 'metadata.claim': { $exists: false } },
        { $set: { status: 'failed', 'metadata.webhookEvent': event } });
    } else if (event === 'refund.processed') {
      transaction.status = 'refunded';
      transaction.refundInfo = {
        status: 'completed',
        refundId: req.body?.payload?.refund?.entity?.id || null,
        refundAmount: transaction.amount,
        refundReason: 'Webhook refund processed',
        refundMethod: transaction.paymentMethod || 'Original Source',
        refundedBy: 'webhook',
        refundedAt: new Date()
      };
      transaction.metadata = {
        ...(transaction.metadata || {}),
        webhookEvent: event,
        refundedAt: new Date().toISOString()
      };
      await transaction.save();

      await SubscriptionEvent.create({
        ...(transaction.userObjectID ? { userObjectID: transaction.userObjectID } : {}),
        ...(transaction.emailId ? { emailId: transaction.emailId } : {}),
        transactionRef: transaction._id,
        eventType: 'REFUNDED',
        actorRole: 'webhook',
        fromPlanId: transaction.planId,
        toPlanId: transaction.planId,
        amount: transaction.amount,
        currency: transaction.currency,
        reason: 'Razorpay refund processed'
      }).catch(() => {});
    }

    return res.status(200).json({ success: true, received: true, event });
  } catch (error) {
    console.error('[Razorpay Controller] webhook error:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to process Razorpay webhook'
    });
  }
};

/**
 * GET /api/payment/checkout/transactions
 */
exports.getMyTransactions = async (req, res) => {
  try {
    const { userObjectID, userID, emailId } = getAuthUser(req);
    const conds = [];
    if (userObjectID) conds.push({ userObjectID });
    if (userID) conds.push({ userID });


    if (conds.length === 0) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }

    const query = conds.length === 1 ? conds[0] : { $or: conds };
    const transactions = await PaymentTransaction.find(query).select(receiptFields)
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();

    return res.status(200).json({
      success: true,
      count: transactions.length,
      transactions
    });
  } catch (error) {
    console.error('[Razorpay Controller] getMyTransactions error:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to fetch transaction history'
    });
  }
};

exports.verifyHmacSha256 = verifyHmacSha256;
exports.computePlanOrderAmount = computePlanOrderAmount;
exports.GST_RATE_PERCENT = GST_RATE_PERCENT;
