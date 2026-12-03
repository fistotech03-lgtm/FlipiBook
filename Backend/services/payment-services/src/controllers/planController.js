const mongoose = require('mongoose');
const Plan = require('../models/plan');
const UserSubscription = require('../models/userSubscription');
const PaymentTransaction = require('../models/paymentTransaction');
const SubscriptionEvent = require('../models/subscriptionEvent');
const User = require('../../../../shared/models/User');

const LEGACY_PLAN_IDS = ['starter', 'enterprise'];
const isOpaquePlanId = (id) => typeof id === 'string' && /^pln_[a-f0-9]{16,}$/.test(id);
const PLAN_CONFIG_COLLECTION = 'plan_configs';
const COMPARISON_CONFIG_KEY = 'comparison_sections';

/**
 * Build comparison sections purely from DB schema + DB plan documents
 */
const buildComparisonFromDb = (sectionsSchema, plans) => {
  const orderedPlans = [...plans].sort((a, b) => (a.sortOrder || a.tier) - (b.sortOrder || b.tier));
  return (sectionsSchema || []).map((section) => ({
    title: section.title,
    rows: (section.rows || []).map((row) => ({
      key: row.key,
      label: row.label,
      values: orderedPlans.map((plan) => {
        const val = plan?.comparisonValues?.[row.key];
        return val !== undefined ? val : { type: 'dash' };
      })
    }))
  }));
};

/**
 * Seed/sync plans from defaultPlans.js (bin/seed config) into MongoDB.
 * Only invoked on explicit /seed or if DB has zero plans/comparison config.
 */
const syncDefaultPlans = async (force = false) => {
  const {
    CURRENT_PLAN_SCHEMA_VERSION,
    COMPARISON_SECTIONS_SCHEMA,
    DEFAULT_PLANS
  } = require('../config/defaultPlans');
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

    // Store comparison sections schema in MongoDB so runtime reads never depend on defaultPlans.js
    if (mongoose.connection?.db) {
      const strippedSections = COMPARISON_SECTIONS_SCHEMA.map((section) => ({
        title: section.title,
        rows: (section.rows || []).map((r) => ({ key: r.key, label: r.label }))
      }));
      await mongoose.connection.db.collection(PLAN_CONFIG_COLLECTION).updateOne(
        { key: COMPARISON_CONFIG_KEY },
        {
          $set: {
            key: COMPARISON_CONFIG_KEY,
            schemaVersion: CURRENT_PLAN_SCHEMA_VERSION,
            sections: strippedSections,
            updatedAt: new Date()
          }
        },
        { upsert: true }
      );
    }
  }

  return Plan.find({ isActive: true }).sort({ sortOrder: 1, tier: 1 }).lean();
};

/**
 * GET /api/payment/plans
 * Reads plans & comparison matrix directly from MongoDB.
 */
exports.getPlans = async (req, res) => {
  try {
    let plans = await Plan.find({ isActive: true }).sort({ sortOrder: 1, tier: 1 }).lean();
    let configDoc = mongoose.connection?.db
      ? await mongoose.connection.db.collection(PLAN_CONFIG_COLLECTION).findOne({ key: COMPARISON_CONFIG_KEY })
      : null;

    if (plans.length === 0 || !configDoc?.sections?.length) {
      plans = await syncDefaultPlans(true);
      configDoc = mongoose.connection?.db
        ? await mongoose.connection.db.collection(PLAN_CONFIG_COLLECTION).findOne({ key: COMPARISON_CONFIG_KEY })
        : null;
    }

    const comparisonSections = buildComparisonFromDb(configDoc?.sections || [], plans);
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
    const planId = String(req.params.planId || '').trim();
    const plan = await Plan.findOne({ planId, isActive: true }).lean();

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
    const configDoc = mongoose.connection?.db
      ? await mongoose.connection.db.collection(PLAN_CONFIG_COLLECTION).findOne({ key: COMPARISON_CONFIG_KEY })
      : null;
    const comparisonSections = buildComparisonFromDb(configDoc?.sections || [], plans);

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
