const Plan = require('../models/plan');
const UserSubscription = require('../models/userSubscription');
const PaymentTransaction = require('../models/paymentTransaction');
const SubscriptionEvent = require('../models/subscriptionEvent');
const User = require('../../../../shared/models/User');
const {
  CURRENT_PLAN_SCHEMA_VERSION,
  DEFAULT_PLANS,
  buildComparisonSectionsFromPlans
} = require('../config/defaultPlans');

const LEGACY_PLAN_IDS = ['starter', 'enterprise'];
const isOpaquePlanId = (id) => typeof id === 'string' && /^pln_[a-f0-9]{16,}$/.test(id);

/**
 * Ensures MongoDB has v3 INR plans seeded with cryptographically non-guessable
 * opaque planIds ('pln_...'), migrating any legacy ('free'|'basic'|'premium'|'pro') IDs cleanly.
 */
const syncDefaultPlans = async (force = false) => {
  const existingPlans = await Plan.find({}).select('+tierKey').sort({ sortOrder: 1, tier: 1 });
  const expectedTierKeys = DEFAULT_PLANS.map((p) => p.tierKey);

  const needsSync =
    force ||
    existingPlans.length === 0 ||
    existingPlans.some((p) => LEGACY_PLAN_IDS.includes(p.planId)) ||
    expectedTierKeys.some((key) => {
      const match = existingPlans.find((p) => p.tierKey === key || p.planId === key);
      return (
        !match ||
        (match.schemaVersion || 1) < CURRENT_PLAN_SCHEMA_VERSION ||
        !isOpaquePlanId(match.planId) ||
        match.tierKey !== key
      );
    });

  if (needsSync) {
    await Plan.deleteMany({ planId: { $in: LEGACY_PLAN_IDS } });

    for (const planData of DEFAULT_PLANS) {
      const existing = await Plan.findOne({
        $or: [{ tierKey: planData.tierKey }, { planId: planData.tierKey }]
      }).select('+tierKey');

      const oldPlanId = existing?.planId;
      const resolvedOpaqueId =
        existing && isOpaquePlanId(existing.planId)
          ? existing.planId
          : Plan.generateOpaquePlanId();

      if (existing) {
        await Plan.findOneAndUpdate(
          { _id: existing._id },
          { $set: { ...planData, planId: resolvedOpaqueId } },
          { returnDocument: 'after' }
        );
      } else {
        await Plan.create({ ...planData, planId: resolvedOpaqueId });
      }

      // Migrate legacy predictable planIds on existing subscriptions/users/transactions
      if (oldPlanId && oldPlanId !== resolvedOpaqueId) {
        await Promise.all([
          UserSubscription.updateMany({ planId: oldPlanId }, { $set: { planId: resolvedOpaqueId } }),
          PaymentTransaction.updateMany({ planId: oldPlanId }, { $set: { planId: resolvedOpaqueId } }),
          SubscriptionEvent.updateMany({ fromPlanId: oldPlanId }, { $set: { fromPlanId: resolvedOpaqueId } }),
          SubscriptionEvent.updateMany({ toPlanId: oldPlanId }, { $set: { toPlanId: resolvedOpaqueId } }),
          User.updateMany({ planId: oldPlanId }, { $set: { planId: resolvedOpaqueId } })
        ]).catch((err) => {
          console.warn('[Plan Controller] Legacy planId migration warning:', err.message);
        });
      }
    }
  }

  return Plan.find({ isActive: true }).sort({ sortOrder: 1, tier: 1 });
};

/**
 * GET /api/payment/plans
 */
exports.getPlans = async (req, res) => {
  try {
    const plans = await syncDefaultPlans(false);
    const comparisonSections = buildComparisonSectionsFromPlans(plans);
    const maxAnnualSavings = plans.reduce(
      (max, p) => Math.max(max, Number(p?.pricing?.annualSavings || 0)),
      0
    );

    res.status(200).json({
      success: true,
      count: plans.length,
      currency: 'INR',
      currencySymbol: '₹',
      maxAnnualSavings,
      plans,
      comparisonSections
    });
  } catch (error) {
    console.error('[Plan Controller] Error fetching plans:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch subscription plans'
    });
  }
};

/**
 * GET /api/payment/plans/:planId
 * Strict opaque planId lookup (predictable slugs rejected with 404)
 */
exports.getPlanById = async (req, res) => {
  try {
    await syncDefaultPlans(false);
    const planId = String(req.params.planId || '').trim();
    const plan = await Plan.findOne({ planId, isActive: true });

    if (!plan) {
      return res.status(404).json({
        success: false,
        message: 'Plan not found'
      });
    }

    res.status(200).json({
      success: true,
      plan
    });
  } catch (error) {
    console.error('[Plan Controller] Error fetching plan:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch plan details'
    });
  }
};

/**
 * POST /api/payment/plans/seed
 */
exports.seedPlans = async (req, res) => {
  try {
    const plans = await syncDefaultPlans(true);
    const comparisonSections = buildComparisonSectionsFromPlans(plans);

    res.status(200).json({
      success: true,
      message: 'Plans synced cleanly with opaque non-guessable IDs',
      count: plans.length,
      plans,
      comparisonSections
    });
  } catch (error) {
    console.error('[Plan Controller] Error seeding plans:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to seed plans'
    });
  }
};

exports.syncDefaultPlans = syncDefaultPlans;
