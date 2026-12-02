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
  const sandboxFallback = process.env.PAYMENT_SANDBOX_FALLBACK !== 'false';
  const configured = Boolean(keyId && keySecret);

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
  if (Number(plan.price) === 0 || plan.billingCycle === 'free') {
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

  const monthlyRate = Number(plan.pricing?.monthlyPrice ?? plan.price);
  const subtotalAmount =
    cycle === 'yearly'
      ? Number(plan.pricing?.annualTotalPrice ?? monthlyRate * 12)
      : monthlyRate;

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
    if (!userObjectID && !userID && !emailId) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required. Please sign in to continue checkout.'
      });
    }

    const { planId, billingCycle = 'monthly', idempotencyKey: bodyIdemKey } = req.body || {};
    const idempotencyKey = (req.headers['idempotency-key'] || bodyIdemKey || '').toString().trim() || null;

    if (!planId) {
      return res.status(400).json({ success: false, message: 'planId is required' });
    }

    const plan = await Plan.findOne({ planId: String(planId).trim(), isActive: true });
    if (!plan) {
      return res.status(404).json({ success: false, message: 'Plan not found' });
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

    // Check Idempotency Key to prevent duplicate orders on double clicks
    if (idempotencyKey) {
      const existingOrder = await PaymentTransaction.findOne({
        idempotencyKey,
        status: { $in: ['pending', 'success'] }
      }).lean();
      if (existingOrder && existingOrder.gatewayOrderId) {
        return res.status(200).json({
          success: true,
          idempotentReplay: true,
          mode: existingOrder.paymentGateway === 'sandbox' ? 'sandbox' : 'test',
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
    const { keyId, keySecret, configured, sandboxEnabled, mode } = getRazorpayConfig();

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
    console.error('[Razorpay Controller] createRazorpayOrder error:', error);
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
exports.verifySandboxPayment = async (req, res) => {
  try {
    const { userObjectID, userID, emailId } = getAuthUser(req);
    if (!userObjectID && !userID && !emailId) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }

    const { configured, sandboxEnabled } = getRazorpayConfig();
    if (configured || !sandboxEnabled) {
      return res.status(403).json({
        success: false,
        message: 'Sandbox checkout verification is disabled when live gateway mode is active.'
      });
    }

    const { orderId, transactionId, paymentMethod = 'UPI (Sandbox)' } = req.body || {};
    if (!orderId && !transactionId) {
      return res.status(400).json({
        success: false,
        message: 'orderId or transactionId is required'
      });
    }

    const txQuery = {
      paymentGateway: 'sandbox',
      ...(orderId ? { gatewayOrderId: orderId } : { _id: transactionId })
    };

    const existingTx = await PaymentTransaction.findOne(txQuery);
    if (!existingTx) {
      return res.status(404).json({ success: false, message: 'Sandbox order not found' });
    }

    // Verify ownership of the transaction
    const ownerMatches =
      (userObjectID && existingTx.userObjectID && String(existingTx.userObjectID) === String(userObjectID)) ||
      (userID && existingTx.userID && existingTx.userID === userID) ||
      (emailId && existingTx.emailId && existingTx.emailId === emailId);

    if (!ownerMatches) {
      return res.status(403).json({ success: false, message: 'Forbidden: Order belongs to another user' });
    }

    const plan = await Plan.findOne({ planId: existingTx.planId });
    if (!plan) {
      return res.status(404).json({ success: false, message: `Plan '${existingTx.planId}' not found` });
    }

    if (existingTx.status !== 'success') {
      existingTx.status = 'success';
      existingTx.paymentMethod = String(paymentMethod || 'UPI (Sandbox)');
      existingTx.gatewayTransactionId =
        existingTx.gatewayTransactionId || `pay_sbx_${crypto.randomBytes(6).toString('hex')}`;
      existingTx.invoiceNumber = existingTx.invoiceNumber || generateInvoiceNumber(plan.name);
      existingTx.metadata = {
        ...(existingTx.metadata || {}),
        sandboxVerifiedAt: new Date().toISOString()
      };
      await existingTx.save();
    }

    const subscription = await activateSubscriptionForUser({
      userObjectID: existingTx.userObjectID || userObjectID,
      userID: existingTx.userID || userID,
      emailId: existingTx.emailId || emailId,
      plan,
      billingCycle: existingTx.billingCycle,
      gatewayInfo: {
        provider: 'sandbox',
        customerId: null,
        subscriptionId: existingTx.gatewayTransactionId,
        method: existingTx.paymentMethod
      },
      transactionRef: existingTx._id,
      amount: existingTx.amount,
      currency: existingTx.currency,
      actorRole: 'user',
      actorEmail: existingTx.emailId || emailId,
      eventType: 'SANDBOX_PURCHASED',
      reason: `Sandbox checkout completed via ${existingTx.paymentMethod}`,
      ipAddress: req.headers['x-real-ip'] || req.ip
    });

    return res.status(200).json({
      success: true,
      sandboxMode: true,
      message: `${plan.name} plan purchased & activated (Invoice ${existingTx.invoiceNumber})!`,
      transaction: existingTx,
      subscription
    });
  } catch (error) {
    console.error('[Razorpay Controller] verifySandboxPayment error:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to complete sandbox purchase'
    });
  }
};

/**
 * POST /api/payment/checkout/verify-payment
 * Verifies live/test Razorpay HMAC-SHA256 payment signature and activates subscription.
 */
exports.verifyRazorpayPayment = async (req, res) => {
  try {
    const { userObjectID, userID, emailId } = getAuthUser(req);
    if (!userObjectID && !userID && !emailId) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }

    const { keySecret, configured } = getRazorpayConfig();
    if (!configured) {
      return res.status(503).json({
        success: false,
        code: 'RAZORPAY_NOT_CONFIGURED',
        message: 'Razorpay credentials are not configured yet'
      });
    }

    const {
      razorpay_order_id: orderId,
      razorpay_payment_id: paymentId,
      razorpay_signature: signature,
      planId,
      billingCycle,
      paymentMethod
    } = req.body || {};

    if (!orderId || !paymentId || !signature) {
      return res.status(400).json({
        success: false,
        message: 'Missing razorpay_order_id, razorpay_payment_id, or razorpay_signature'
      });
    }

    const isValid = verifyHmacSha256(`${orderId}|${paymentId}`, signature, keySecret);
    const existingTx = await PaymentTransaction.findOne({ gatewayOrderId: orderId });

    if (!isValid) {
      if (existingTx && existingTx.status === 'pending') {
        existingTx.status = 'failed';
        existingTx.gatewayTransactionId = paymentId;
        existingTx.metadata = {
          ...existingTx.metadata,
          verificationFailedAt: new Date().toISOString()
        };
        await existingTx.save();

        await SubscriptionEvent.create({
          ...(existingTx.userObjectID ? { userObjectID: existingTx.userObjectID } : {}),
          ...(existingTx.emailId ? { emailId: existingTx.emailId } : {}),
          transactionRef: existingTx._id,
          eventType: 'PAYMENT_FAILED',
          actorRole: 'system',
          fromPlanId: existingTx.planId,
          toPlanId: existingTx.planId,
          amount: existingTx.amount,
          currency: existingTx.currency,
          reason: 'Invalid Razorpay payment signature',
          ipAddress: req.headers['x-real-ip'] || req.ip
        }).catch(() => {});
      }
      return res.status(400).json({
        success: false,
        code: 'INVALID_SIGNATURE',
        message: 'Payment signature verification failed'
      });
    }

    const resolvedPlanId = String(existingTx?.planId || planId || '').trim();
    const plan = await Plan.findOne({ planId: resolvedPlanId });
    if (!plan) {
      return res.status(404).json({
        success: false,
        message: 'Plan not found for verified order'
      });
    }

    const resolvedCycle = normalizeBillingCycle(
      existingTx?.billingCycle || billingCycle,
      'monthly'
    );
    const breakdown = computePlanOrderAmount(plan, resolvedCycle);
    const invoiceNumber = existingTx?.invoiceNumber || generateInvoiceNumber(plan.name);

    const transaction = existingTx
      ? await PaymentTransaction.findOneAndUpdate(
          { _id: existingTx._id },
          {
            $set: {
              status: 'success',
              gatewayTransactionId: paymentId,
              gatewaySignature: signature,
              invoiceNumber,
              ...(paymentMethod ? { paymentMethod } : {}),
              metadata: {
                ...(existingTx.metadata || {}),
                verifiedAt: new Date().toISOString()
              }
            }
          },
          { returnDocument: 'after' }
        )
      : await PaymentTransaction.create({
          ...(userObjectID ? { userObjectID } : {}),
          ...(userID ? { userID } : {}),
          ...(emailId ? { emailId } : {}),
          planId: plan.planId,
          planName: plan.name,
          billingCycle: resolvedCycle,
          subtotalAmount: breakdown.subtotalAmount,
          discountAmount: breakdown.discountAmount,
          gstRate: breakdown.gstRate,
          gstAmount: breakdown.gstAmount,
          amount: breakdown.amountINR,
          currency: breakdown.currency,
          status: 'success',
          paymentGateway: 'razorpay',
          paymentMethod: paymentMethod || 'Razorpay',
          gatewayOrderId: orderId,
          gatewayTransactionId: paymentId,
          gatewaySignature: signature,
          invoiceNumber
        });

    const subscription = await activateSubscriptionForUser({
      userObjectID: transaction.userObjectID || userObjectID,
      userID: transaction.userID || userID,
      emailId: transaction.emailId || emailId,
      plan,
      billingCycle: resolvedCycle,
      gatewayInfo: {
        provider: 'razorpay',
        customerId: null,
        subscriptionId: paymentId,
        method: transaction.paymentMethod || 'Razorpay'
      },
      transactionRef: transaction._id,
      amount: transaction.amount,
      currency: transaction.currency,
      actorRole: 'user',
      actorEmail: transaction.emailId || emailId,
      ipAddress: req.headers['x-real-ip'] || req.ip
    });

    return res.status(200).json({
      success: true,
      message: `Payment verified and ${plan.name} plan activated!`,
      transaction,
      subscription
    });
  } catch (error) {
    console.error('[Razorpay Controller] verifyRazorpayPayment error:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to verify Razorpay payment'
    });
  }
};

/**
 * POST /api/payment/checkout/webhook
 */
exports.handleRazorpayWebhook = async (req, res) => {
  try {
    const { webhookSecret, webhookConfigured } = getRazorpayConfig();
    if (!webhookConfigured) {
      return res.status(503).json({
        success: false,
        code: 'RAZORPAY_WEBHOOK_NOT_CONFIGURED',
        message: 'RAZORPAY_WEBHOOK_SECRET is not configured yet'
      });
    }

    const signature = req.headers['x-razorpay-signature'];
    const rawPayload = req.rawBody || JSON.stringify(req.body || {});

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

    if (!orderId) {
      return res.status(200).json({ success: true, ignored: true, event });
    }

    const transaction = await PaymentTransaction.findOne({ gatewayOrderId: orderId });
    if (!transaction) {
      return res.status(200).json({ success: true, unhandledOrder: orderId, event });
    }

    if (event === 'payment.captured' || event === 'order.paid') {
      if (transaction.status !== 'success') {
        transaction.status = 'success';
        transaction.gatewayTransactionId = paymentId || transaction.gatewayTransactionId;
        transaction.paymentMethod = paymentEntity?.method || transaction.paymentMethod || 'Razorpay';
        transaction.invoiceNumber = transaction.invoiceNumber || generateInvoiceNumber(transaction.planId);
        transaction.metadata = {
          ...(transaction.metadata || {}),
          webhookEvent: event,
          webhookProcessedAt: new Date().toISOString()
        };
        await transaction.save();

        const plan = await Plan.findOne({ planId: transaction.planId });
        if (plan) {
          await activateSubscriptionForUser({
            userObjectID: transaction.userObjectID,
            userID: transaction.userID,
            emailId: transaction.emailId,
            plan,
            billingCycle: transaction.billingCycle,
            gatewayInfo: {
              provider: 'razorpay',
              customerId: null,
              subscriptionId: paymentId,
              method: transaction.paymentMethod
            },
            transactionRef: transaction._id,
            amount: transaction.amount,
            currency: transaction.currency,
            actorRole: 'webhook',
            reason: `Webhook confirmed (${event})`
          });
        }
      }
    } else if (event === 'payment.failed') {
      if (transaction.status === 'pending') {
        transaction.status = 'failed';
        transaction.gatewayTransactionId = paymentId || transaction.gatewayTransactionId;
        transaction.metadata = {
          ...(transaction.metadata || {}),
          webhookEvent: event,
          failureReason: paymentEntity?.error_description || paymentEntity?.error_reason || 'Payment failed'
        };
        await transaction.save();
      }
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
    if (emailId) conds.push({ emailId });

    if (conds.length === 0) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }

    const query = conds.length === 1 ? conds[0] : { $or: conds };
    const transactions = await PaymentTransaction.find(query)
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
