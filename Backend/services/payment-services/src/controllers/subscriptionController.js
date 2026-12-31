const mongoose = require('mongoose');
const UserSubscription = require('../models/userSubscription');
const Plan = require('../models/plan');
const SubscriptionEvent = require('../models/subscriptionEvent');
const User = require('../../../../shared/models/User');
const Flipbook = require('../../../../shared/models/Flipbook');
const {
  syncSubscriptionExpiry,
  expireOverdueSubscriptions,
  computeSubscriptionFlags
} = require('../../../../shared/utils/subscriptionState');
const { getRedis, isAvailable } = require('../../../../shared/redisClient');
const { subGuardKey } = require('../../../../shared/redisKeys');
const { syncDefaultPlans } = require('./planController');
const { DEFAULT_PLANS } = require('../config/defaultPlans');

const isPlanFree = (planOrSub) =>
  Number(planOrSub?.price) === 0 ||
  planOrSub?.billingCycle === 'free' ||
  Number(planOrSub?.tier) === 1;

const findDefaultFreePlan = async () => {
  await syncDefaultPlans(false);
  return Plan.findOne({ price: 0, billingCycle: 'free', isActive: true }).lean();
};

const clearSubscriptionGuardCache = async ({ userObjectID, userID, emailId }) => {
  const redis = getRedis();
  if (!isAvailable() || !redis) return;
  try {
    const keys = [];
    if (userObjectID) {
      keys.push(subGuardKey(String(userObjectID)), `sub:guard:${String(userObjectID)}`);
    }
    if (userID) {
      keys.push(subGuardKey(String(userID)), `sub:guard:${String(userID)}`);
    }
    if (emailId) {
      keys.push(subGuardKey(String(emailId).toLowerCase()), `sub:guard:${String(emailId).toLowerCase()}`);
    }
    if (keys.length > 0) await redis.del(...keys);
  } catch (_) {}
};

/**
 * Extracts and normalizes user credentials from auth token or gateway headers
 */
const getAuthUser = (req) => {
  const user = req.user || {};
  let userObjectID = null;

  const candidates = [user.id, user._id, user.userId];
  for (const cand of candidates) {
    if (cand && typeof cand === 'string' && /^[0-9a-fA-F]{24}$/.test(cand)) {
      userObjectID = new mongoose.Types.ObjectId(cand);
      break;
    } else if (cand && typeof cand === 'object' && mongoose.Types.ObjectId.isValid(cand)) {
      userObjectID = cand;
      break;
    }
  }

  const userID = (user.userID || (user.userId && !/^[0-9a-fA-F]{24}$/.test(String(user.userId)) ? user.userId : '') || '').toString().trim();
  const emailId = (
    user.emailId ||
    user.email ||
    ''
  ).toString().trim().toLowerCase();

  return { userObjectID, userID: userID || null, emailId: emailId || null };
};

const normalizeBillingCycle = (cycle, fallback = 'monthly') => {
  if (!cycle) return fallback;
  const val = String(cycle).trim().toLowerCase();
  if (val === 'annual' || val === 'yearly') return 'yearly';
  if (val === 'monthly' || val === 'free' || val === 'lifetime') return val;
  return fallback;
};

const calculateEndDate = (cycle) => {
  if (cycle === 'free' || cycle === 'lifetime') return null;
  const now = new Date();
  if (cycle === 'yearly') {
    now.setFullYear(now.getFullYear() + 1);
    return now;
  }
  now.setMonth(now.getMonth() + 1);
  return now;
};

const buildUserQuery = ({ userObjectID, userID, emailId }) => {
  const conds = [];
  if (userObjectID) conds.push({ userObjectID });
  if (userID) conds.push({ userID });
  if (emailId) conds.push({ emailId });
  if (conds.length === 0) return null;
  return conds.length === 1 ? conds[0] : { $or: conds };
};

/**
 * Keeps denormalized User summary fields synchronized with active subscription
 */
const syncUserPlanSummary = async ({ userObjectID, userID, emailId, plan, subscriptionStatus = 'active' }) => {
  const conds = [];
  if (userObjectID) conds.push({ _id: userObjectID });
  if (userID) conds.push({ userID });
  if (emailId) conds.push({ emailId });
  if (conds.length === 0) return null;

  const query = conds.length === 1 ? conds[0] : { $or: conds };
  return User.findOneAndUpdate(
    query,
    {
      $set: {
        planId: plan.planId,
        plan: plan.name,
        subscriptionStatus,
        storageLimit: plan.storage?.maxStorage || 100 * 1024 * 1024
      }
    },
    { returnDocument: 'after' }
  ).catch((err) => {
    console.warn('[SubscriptionController] User sync skipped:', err.message);
    return null;
  });
};

/**
 * Determines semantic transition event type
 */
const resolveTransitionEventType = ({ previousSub, newPlan, explicitEventType }) => {
  if (explicitEventType) return explicitEventType;
  if (!previousSub) {
    return isPlanFree(newPlan) ? 'FREE_ACTIVATED' : 'PURCHASED';
  }
  const prevTier = Number(previousSub.tier || 1);
  const nextTier = Number(newPlan.tier || 1);
  if (nextTier > prevTier) return 'UPGRADED';
  if (nextTier < prevTier) return 'DOWNGRADED';
  if (previousSub.planId === newPlan.planId) {
    return isPlanFree(newPlan) ? 'FREE_ACTIVATED' : 'RENEWED';
  }
  return 'PURCHASED';
};

/**
 * Enterprise helper: activates/upgrades a subscription, snapshots entitlements,
 * syncs the User document, and appends an immutable SubscriptionEvent ledger record.
 */
const activateSubscriptionForUser = async ({
  userObjectID,
  userID,
  emailId,
  plan,
  billingCycle,
  gatewayInfo,
  transactionRef = null,
  amount = 0,
  currency = 'INR',
  actorRole = 'user',
  actorEmail = null,
  eventType = null,
  reason = '',
  ipAddress = null,
  autoRenew = null,
  bonusStorage = null
}) => {
  const query = buildUserQuery({ userObjectID, userID, emailId });
  if (!query) {
    throw new Error('Cannot activate subscription without user identity');
  }

  // Hydrate missing userObjectID/userID/emailId from Users collection for clean indexing
  if (!userObjectID || !userID || !emailId) {
    const userConds = [];
    if (userObjectID) userConds.push({ _id: userObjectID });
    if (userID) userConds.push({ userID });
    if (emailId) userConds.push({ emailId });
    if (userConds.length > 0) {
      const dbUser = await User.findOne(userConds.length === 1 ? userConds[0] : { $or: userConds })
        .select('_id userID emailId')
        .lean()
        .catch(() => null);
      if (dbUser) {
        userObjectID = userObjectID || dbUser._id;
        userID = userID || dbUser.userID || null;
        emailId = emailId || dbUser.emailId || null;
      }
    }
  }

  const previousSub = await UserSubscription.findOne(query).lean();
  const freeTarget = plan.billingCycle === 'free' && Number(plan.price) === 0 && Number(plan.tier) === 1;
  if (!freeTarget && (!transactionRef || !['monthly', 'yearly'].includes(billingCycle))) {
    throw new Error('A verified purchase is required for paid access');
  }
  const cycle = freeTarget
    ? 'free'
    : normalizeBillingCycle(billingCycle, plan.billingCycle || 'monthly');
  const endDate = calculateEndDate(cycle);

  const setFields = {
    ...(userObjectID ? { userObjectID } : {}),
    ...(userID ? { userID } : {}),
    ...(emailId ? { emailId } : {}),
    planId: plan.planId,
    planRef: plan._id || null,
    planName: plan.name,
    tier: Number(plan.tier || 1),
    'storageQuota.maxStorage': plan.storage?.maxStorage || 100 * 1024 * 1024,
    'storageQuota.formattedStorage': plan.storage?.formattedStorage || '100 MB',
    'storageQuota.isUnlimited': Boolean(plan.storage?.isUnlimited),
    limitsSnapshot: plan.limits || {},
    featuresSnapshot: plan.features || {},
    status: 'active',
    billingCycle: cycle,
    startDate: new Date(),
    endDate,
    cancelAtPeriodEnd: false,
    canceledAt: null,
    cancelReason: '',
    autoRenew: autoRenew !== null ? Boolean(autoRenew) : !freeTarget
  };

  if (typeof bonusStorage === 'number' && bonusStorage >= 0) {
    setFields['storageQuota.bonusStorage'] = bonusStorage;
  }

  if (transactionRef) {
    setFields.lastTransactionRef = transactionRef;
  }

  if (gatewayInfo) {
    setFields.paymentGateway = gatewayInfo;
  }

  const target = buildUserQuery({ userObjectID, userID, emailId });
  // Persist the receipt and the entitlement in one document write, even on standalone MongoDB.
  const subscription = await UserSubscription.findOneAndUpdate(
    transactionRef && previousSub ? { _id: previousSub._id, appliedPayments: { $ne: transactionRef }, lastTransactionRef: { $ne: transactionRef } } : target,
    { $set: setFields, ...(transactionRef ? { $addToSet: { appliedPayments: transactionRef } } : {}) },
    { returnDocument: 'after', upsert: !previousSub || !transactionRef }
  );
  if (!subscription) {
    const applied = await UserSubscription.findOne({ _id: previousSub._id, $or: [{ appliedPayments: transactionRef }, { lastTransactionRef: transactionRef }] });
    if (!applied) throw new Error('Subscription changed during payment');
    await clearSubscriptionGuardCache({ userObjectID, userID, emailId });
    return applied;
  }

  // Sync User collection summary
  await syncUserPlanSummary({
    userObjectID,
    userID,
    emailId,
    plan,
    subscriptionStatus: 'active'
  });

  await clearSubscriptionGuardCache({ userObjectID, userID, emailId });

  // Append immutable subscription event audit log
  const resolvedEventType = resolveTransitionEventType({
    previousSub,
    newPlan: plan,
    explicitEventType: eventType
  });

  await SubscriptionEvent.create({
    ...(userObjectID ? { userObjectID } : {}),
    ...(userID ? { userID } : {}),
    ...(emailId ? { emailId } : {}),
    subscriptionRef: subscription._id,
    transactionRef: transactionRef || null,
    eventType: resolvedEventType,
    actorRole,
    actorEmail: actorEmail || emailId || null,
    fromPlanId: previousSub?.planId || null,
    toPlanId: plan.planId,
    billingCycle: cycle,
    amount,
    currency,
    reason,
    ipAddress,
    metadata: {
      previousPlanName: previousSub?.planName || null,
      newPlanName: plan.name,
      gatewayProvider: gatewayInfo?.provider || 'free'
    }
  }).catch((err) => {
    console.warn('[SubscriptionController] Event log failed:', err.message);
  });

  return subscription;
};

/**
 * GET /api/payment/subscription/my-subscription
 * Get current user plan, storage quota, entitlements, and status
 */
const getMySubscription = async (req, res) => {
  try {
    const { userObjectID, userID, emailId } = getAuthUser(req);
    const query = buildUserQuery({ userObjectID, userID, emailId });

    if (!query) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }

    let subscription = await UserSubscription.findOne(query);

    if (!subscription) {
      const freePlan = await findDefaultFreePlan();
      if (!freePlan) {
        return res.status(500).json({ success: false, message: 'Default plan catalog unavailable' });
      }

      subscription = await activateSubscriptionForUser({
        userObjectID,
        userID,
        emailId,
        plan: freePlan,
        billingCycle: 'free',
        gatewayInfo: { provider: 'free', customerId: null, subscriptionId: null },
        actorRole: 'system',
        eventType: 'FREE_ACTIVATED',
        reason: 'Default Bronze plan initialized'
      });
    } else {
      subscription = await syncSubscriptionExpiry(subscription);
    }

    const userConds = [];
    if (userObjectID) userConds.push({ _id: userObjectID });
    if (userID) userConds.push({ userID });
    if (emailId) userConds.push({ emailId });
    const dbUser = userConds.length
      ? await User.findOne(userConds.length === 1 ? userConds[0] : { $or: userConds })
          .select('status isActive')
          .lean()
          .catch(() => null)
      : null;

    const flags = computeSubscriptionFlags(subscription, dbUser);

    const planDoc =
      (await Plan.findOne({ planId: subscription.planId }).lean()) ||
      DEFAULT_PLANS.find((p) => p.tier === subscription.tier) ||
      null;

    const formattedEndDate = subscription.endDate
      ? new Date(subscription.endDate).toLocaleDateString('en-IN', {
          day: '2-digit',
          month: 'short',
          year: 'numeric'
        })
      : null;

    const expiredMessage = flags.isAccountBlocked
      ? 'Your account has been suspended or blocked. Please contact support for assistance.'
      : flags.isExpired
      ? `Your ${subscription.planName || 'paid'} plan expired on ${formattedEndDate || 'the end of your billing period'}. Please renew or switch to Bronze (Free) to continue editing and publishing.`
      : subscription.status === 'canceled'
      ? `Your ${subscription.planName || 'subscription'} was canceled. Reactivate or select a plan to restore full access.`
      : flags.isExpiringSoon
      ? `Your ${subscription.planName} plan expires in ${flags.daysRemaining} day${flags.daysRemaining === 1 ? '' : 's'} (${formattedEndDate}).`
      : null;

    res.status(200).json({
      success: true,
      subscription: {
        _id: subscription._id,
        userObjectID: subscription.userObjectID,
        userID: subscription.userID,
        emailId: subscription.emailId,
        planId: subscription.planId,
        planName: subscription.planName,
        tier: subscription.tier || planDoc?.tier || 1,
        storageQuota: subscription.storageQuota,
        limits: subscription.limitsSnapshot && Object.keys(subscription.limitsSnapshot).length > 0
          ? subscription.limitsSnapshot
          : planDoc?.limits || {},
        features: subscription.featuresSnapshot && Object.keys(subscription.featuresSnapshot).length > 0
          ? subscription.featuresSnapshot
          : planDoc?.features || {},
        status: subscription.status,
        billingCycle: subscription.billingCycle,
        autoRenew: Boolean(subscription.autoRenew),
        cancelAtPeriodEnd: Boolean(subscription.cancelAtPeriodEnd),
        canceledAt: subscription.canceledAt || null,
        paymentGateway: subscription.paymentGateway,
        startDate: subscription.startDate,
        endDate: subscription.endDate,
        isExpired: flags.isExpired,
        isBlocked: flags.isBlocked,
        isAccountBlocked: flags.isAccountBlocked,
        daysRemaining: flags.daysRemaining,
        isExpiringSoon: flags.isExpiringSoon,
        expiredMessage
      }
    });
  } catch (error) {
    console.error('[Subscription Controller] Error fetching subscription:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch user subscription'
    });
  }
};

/**
 * GET /api/payment/subscription/entitlements
 * Returns authoritative quotas, usage, and feature flags for the authenticated user
 */
const getMyEntitlements = async (req, res) => {
  try {
    const { userObjectID, userID, emailId } = getAuthUser(req);
    const query = buildUserQuery({ userObjectID, userID, emailId });
    if (!query) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }

    const userConds = [];
    if (userObjectID) userConds.push({ _id: userObjectID });
    if (userID) userConds.push({ userID });
    if (emailId) userConds.push({ emailId });

    const bookConds = [];
    if (userObjectID) bookConds.push({ userObjectID });
    if (userID) bookConds.push({ userID });
    if (emailId) bookConds.push({ userEmail: emailId });

    const [rawSubscription, dbUser, activeFlipbooksCount] = await Promise.all([
      UserSubscription.findOne(query),
      userConds.length
        ? User.findOne(userConds.length === 1 ? userConds[0] : { $or: userConds })
            .select('status isActive')
            .lean()
            .catch(() => null)
        : Promise.resolve(null),
      bookConds.length
        ? Flipbook.countDocuments({
            $or: bookConds,
            isDeleted: { $ne: true }
          }).catch(() => 0)
        : Promise.resolve(0)
    ]);

    let subscription = rawSubscription;
    if (subscription) {
      subscription = await syncSubscriptionExpiry(subscription);
    }
    const subPlain = subscription?.toObject ? subscription.toObject() : subscription;
    const planDoc = subPlain?.planId
      ? await Plan.findOne({ planId: subPlain.planId }).lean()
      : await findDefaultFreePlan();

    const flags = computeSubscriptionFlags(subPlain, dbUser);
    const isBlockedAccess = flags.isBlocked || ['canceled', 'past_due'].includes(subPlain?.status);
    const formattedEndDate = subPlain?.endDate
      ? new Date(subPlain.endDate).toLocaleDateString('en-IN', {
          day: '2-digit',
          month: 'short',
          year: 'numeric'
        })
      : null;
    const planLabel = subPlain?.planName || planDoc?.name || 'Bronze';
    const expiredMessage = flags.isAccountBlocked
      ? 'Your account has been suspended or blocked. Please contact support for assistance.'
      : flags.isExpired
      ? `Your ${planLabel} plan expired on ${formattedEndDate || 'the end of your billing period'}. Please renew or switch to Bronze (Free) to continue editing and publishing.`
      : subPlain?.status === 'canceled'
      ? `Your ${planLabel} subscription was canceled. Reactivate or select a plan to restore full access.`
      : flags.isExpiringSoon
      ? `Your ${planLabel} plan expires in ${flags.daysRemaining} day${flags.daysRemaining === 1 ? '' : 's'} (${formattedEndDate}).`
      : null;

    const maxStorage = isBlockedAccess
      ? 0
      : Number(
          (planDoc?.storage?.maxStorage ?? subPlain?.storageQuota?.maxStorage ?? 100 * 1024 * 1024) +
            (subPlain?.storageQuota?.bonusStorage || 0)
        );
    const limits =
      planDoc?.limits && Object.keys(planDoc.limits).length > 0
        ? { ...(subPlain?.limitsSnapshot || {}), ...planDoc.limits }
        : subPlain?.limitsSnapshot || {};
    const features =
      planDoc?.features && Object.keys(planDoc.features).length > 0
        ? { ...(subPlain?.featuresSnapshot || {}), ...planDoc.features }
        : subPlain?.featuresSnapshot || {};

    res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.status(200).json({
      success: true,
      entitlements: {
        planId: subPlain?.planId || planDoc?.planId || null,
        planName: subPlain?.planName || planDoc?.name || 'Bronze',
        tier: subPlain?.tier || planDoc?.tier || 1,
        status: subPlain?.status || 'active',
        billingCycle: subPlain?.billingCycle || 'free',
        autoRenew: Boolean(subPlain?.autoRenew),
        endDate: subPlain?.endDate || null,
        isExpired: flags.isExpired,
        isBlocked: flags.isBlocked,
        isAccountBlocked: flags.isAccountBlocked,
        daysRemaining: flags.daysRemaining,
        isExpiringSoon: flags.isExpiringSoon,
        expiredMessage,
        maxStorage,
        bonusStorage: subPlain?.storageQuota?.bonusStorage || 0,
        formattedStorage: isBlockedAccess
          ? '0 MB (Expired)'
          : planDoc?.storage?.formattedStorage || subPlain?.storageQuota?.formattedStorage || '100 MB',
        isUnlimitedStorage: !isBlockedAccess && Boolean(planDoc?.storage?.isUnlimited ?? subPlain?.storageQuota?.isUnlimited),
        usage: {
          flipbooksCreated: activeFlipbooksCount,
          maxFlipbooks: isBlockedAccess ? 0 : (limits.maxFlipbooks ?? 1),
          canCreateFlipbook:
            !isBlockedAccess &&
            (Number(limits.maxFlipbooks) === -1 || activeFlipbooksCount < Number(limits.maxFlipbooks || 1))
        },
        limits,
        features,
        comparisonValues: planDoc?.comparisonValues || {}
      }
    });
  } catch (error) {
    console.error('[Subscription Controller] Error fetching entitlements:', error);
    res.status(500).json({ success: false, message: 'Failed to load entitlements' });
  }
};

/**
 * POST /api/payment/subscription/subscribe
 * Subscribe / downgrade to Free plan (paid upgrades use checkout/create-order -> verify)
 */
const subscribePlan = async (req, res) => {
  try {
    const { userObjectID, userID, emailId } = getAuthUser(req);
    const { planId, billingCycle } = req.body || {};

    if (!userObjectID && !userID && !emailId) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }

    const plan = planId
      ? await Plan.findOne({ planId: String(planId).trim(), isActive: true })
      : await findDefaultFreePlan();

    if (!plan) {
      return res.status(404).json({ success: false, message: 'Plan not found' });
    }

    if (plan.billingCycle !== 'free' || Number(plan.price) !== 0 || Number(plan.tier) !== 1) {
      return res.status(400).json({
        success: false,
        code: 'PAYMENT_REQUIRED',
        message: 'Paid plans must be purchased via /api/payment/checkout/create-order'
      });
    }

    const subscription = await activateSubscriptionForUser({
      userObjectID,
      userID,
      emailId,
      plan,
      billingCycle,
      gatewayInfo: {
        provider: 'free',
        customerId: null,
        subscriptionId: null
      },
      actorRole: 'user',
      actorEmail: emailId,
      eventType: 'FREE_ACTIVATED',
      reason: 'Switched to Bronze Free plan',
      ipAddress: req.headers['x-real-ip'] || req.ip
    });

    res.status(200).json({
      success: true,
      message: `Successfully activated ${plan.name} plan`,
      subscription
    });
  } catch (error) {
    console.error('[Subscription Controller] Error subscribing to plan:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update subscription'
    });
  }
};

/**
 * POST /api/payment/subscription/toggle-auto-renew
 * Persists auto-renewal toggle in MongoDB + records audit event
 */
const toggleAutoRenew = async (req, res) => {
  try {
    const { userObjectID, userID, emailId } = getAuthUser(req);
    const query = buildUserQuery({ userObjectID, userID, emailId });
    if (!query) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }

    const currentSub = await UserSubscription.findOne(query);
    if (!currentSub) {
      return res.status(404).json({ success: false, message: 'Subscription not found' });
    }

    const nextValue =
      typeof req.body?.autoRenew === 'boolean' ? req.body.autoRenew : !currentSub.autoRenew;

    currentSub.autoRenew = nextValue;
    if (nextValue) {
      currentSub.cancelAtPeriodEnd = false;
    }
    await currentSub.save();

    await SubscriptionEvent.create({
      ...(currentSub.userObjectID ? { userObjectID: currentSub.userObjectID } : {}),
      ...(currentSub.userID ? { userID: currentSub.userID } : {}),
      ...(currentSub.emailId ? { emailId: currentSub.emailId } : {}),
      subscriptionRef: currentSub._id,
      eventType: 'AUTO_RENEW_TOGGLED',
      actorRole: 'user',
      actorEmail: emailId,
      fromPlanId: currentSub.planId,
      toPlanId: currentSub.planId,
      billingCycle: currentSub.billingCycle,
      reason: nextValue ? 'Auto-renewal enabled by user' : 'Auto-renewal disabled by user',
      ipAddress: req.headers['x-real-ip'] || req.ip
    }).catch(() => {});

    return res.status(200).json({
      success: true,
      autoRenew: currentSub.autoRenew,
      subscription: currentSub,
      message: nextValue ? 'Auto-renewal enabled' : 'Auto-renewal disabled'
    });
  } catch (error) {
    console.error('[Subscription Controller] toggleAutoRenew error:', error);
    return res.status(500).json({ success: false, message: 'Failed to toggle auto-renewal' });
  }
};

/**
 * POST /api/payment/subscription/cancel
 * Cancels paid renewal at period end (or immediately if downgradeToFree=true)
 */
const cancelSubscription = async (req, res) => {
  try {
    const { userObjectID, userID, emailId } = getAuthUser(req);
    const query = buildUserQuery({ userObjectID, userID, emailId });
    if (!query) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }

    const currentSub = await UserSubscription.findOne(query);
    if (!currentSub) {
      return res.status(404).json({ success: false, message: 'No active subscription found' });
    }

    const { immediateDowngrade = false, reason = 'User requested cancellation' } = req.body || {};

    if (immediateDowngrade) {
      const freePlan = await findDefaultFreePlan();

      const downgraded = await activateSubscriptionForUser({
        userObjectID,
        userID,
        emailId,
        plan: freePlan,
        billingCycle: 'free',
        gatewayInfo: { provider: 'free', customerId: null, subscriptionId: null },
        actorRole: 'user',
        actorEmail: emailId,
        eventType: 'CANCELED',
        reason,
        ipAddress: req.headers['x-real-ip'] || req.ip
      });

      return res.status(200).json({
        success: true,
        message: 'Subscription downgraded to Bronze (Free) immediately.',
        subscription: downgraded
      });
    }

    currentSub.autoRenew = false;
    currentSub.cancelAtPeriodEnd = true;
    currentSub.canceledAt = new Date();
    currentSub.cancelReason = reason;
    await currentSub.save();

    await SubscriptionEvent.create({
      ...(currentSub.userObjectID ? { userObjectID: currentSub.userObjectID } : {}),
      ...(currentSub.userID ? { userID: currentSub.userID } : {}),
      ...(currentSub.emailId ? { emailId: currentSub.emailId } : {}),
      subscriptionRef: currentSub._id,
      eventType: 'CANCELED',
      actorRole: 'user',
      actorEmail: emailId,
      fromPlanId: currentSub.planId,
      toPlanId: currentSub.planId,
      billingCycle: currentSub.billingCycle,
      reason,
      ipAddress: req.headers['x-real-ip'] || req.ip
    }).catch(() => {});

    await clearSubscriptionGuardCache({
      userObjectID: currentSub.userObjectID,
      userID: currentSub.userID,
      emailId: currentSub.emailId
    });

    return res.status(200).json({
      success: true,
      message: 'Subscription scheduled to cancel at the end of your current billing period.',
      subscription: currentSub
    });
  } catch (error) {
    console.error('[Subscription Controller] cancelSubscription error:', error);
    return res.status(500).json({ success: false, message: 'Failed to cancel subscription' });
  }
};

/**
 * GET /api/payment/subscription/guard-check
 * Fast authorization + plan expiration + account block status check used by API Gateway
 * before forwarding protected mutations/editor requests.
 */
const getGuardStatus = async (req, res) => {
  try {
    const { userObjectID, userID, emailId } = getAuthUser(req);
    const query = buildUserQuery({ userObjectID, userID, emailId });

    if (!query) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }

    const userConds = [];
    if (userObjectID) userConds.push({ _id: userObjectID });
    if (userID) userConds.push({ userID });
    if (emailId) userConds.push({ emailId });

    const [dbUser, rawSub] = await Promise.all([
      userConds.length
        ? User.findOne(userConds.length === 1 ? userConds[0] : { $or: userConds })
            .select('_id status isActive planId plan subscriptionStatus')
            .lean()
        : null,
      UserSubscription.findOne(query)
    ]);

    const subscription = rawSub ? await syncSubscriptionExpiry(rawSub) : null;
    const flags = computeSubscriptionFlags(subscription, dbUser);

    const guardPayload = {
      allowed: !flags.isBlocked,
      isAccountBlocked: flags.isAccountBlocked,
      isExpired: flags.isExpired,
      isBlocked: flags.isBlocked,
      planId: subscription?.planId || dbUser?.planId || null,
      planName: subscription?.planName || dbUser?.plan || 'Bronze',
      status: subscription?.status || dbUser?.subscriptionStatus || 'active',
      endDate: subscription?.endDate || null,
      daysRemaining: flags.daysRemaining,
      code: flags.isAccountBlocked
        ? 'ACCOUNT_BLOCKED'
        : flags.isExpired
        ? 'PLAN_EXPIRED'
        : flags.isBlocked
        ? 'SUBSCRIPTION_BLOCKED'
        : null,
      message: flags.isAccountBlocked
        ? 'Your account has been suspended or blocked. Please contact support.'
        : flags.isExpired
        ? `Your ${subscription?.planName || 'paid'} plan has expired. Please renew or switch to Bronze (Free) to continue editing and publishing.`
        : flags.isBlocked
        ? `Your ${subscription?.planName || 'subscription'} is currently inactive (${subscription?.status}). Please renew your plan.`
        : null
    };

    return res.status(200).json({ success: true, guard: guardPayload });
  } catch (error) {
    console.error('[Subscription Controller] getGuardStatus error:', error);
    return res.status(500).json({ success: false, message: 'Failed to inspect subscription status' });
  }
};

/**
 * POST /api/payment/subscription/sweep-expired
 * Admin endpoint to immediately transition all overdue subscriptions to 'expired'
 */
const sweepExpiredSubscriptions = async (req, res) => {
  try {
    const expiredCount = await expireOverdueSubscriptions();
    return res.status(200).json({
      success: true,
      expiredCount,
      message: `Processed expiration sweep (${expiredCount} overdue subscription(s) marked expired)`
    });
  } catch (error) {
    console.error('[Subscription Controller] sweepExpiredSubscriptions error:', error);
    return res.status(500).json({ success: false, message: 'Failed to sweep expired subscriptions' });
  }
};

module.exports = {
  getAuthUser,
  normalizeBillingCycle,
  buildUserQuery,
  syncUserPlanSummary,
  clearSubscriptionGuardCache,
  activateSubscriptionForUser,
  getMySubscription,
  getMyEntitlements,
  getGuardStatus,
  sweepExpiredSubscriptions,
  subscribePlan,
  toggleAutoRenew,
  cancelSubscription
};
