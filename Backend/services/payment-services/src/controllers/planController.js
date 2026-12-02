const Plan = require('../models/plan');
const {
  CURRENT_PLAN_SCHEMA_VERSION,
  DEFAULT_PLANS,
  buildComparisonSectionsFromPlans
} = require('../config/defaultPlans');

const LEGACY_PLAN_IDS = ['starter', 'enterprise'];

/**
 * Ensures MongoDB has up-to-date v2 INR plans seeded (Bronze, Silver, Gold, Diamond)
 * and cleans up deprecated placeholder plans ('starter', 'enterprise').
 */
const syncDefaultPlans = async (force = false) => {
  const existingPlans = await Plan.find({}).sort({ sortOrder: 1, tier: 1 });
  const expectedIds = DEFAULT_PLANS.map((p) => p.planId);

  const needsSync =
    force ||
    existingPlans.length === 0 ||
    existingPlans.some((p) => LEGACY_PLAN_IDS.includes(p.planId)) ||
    expectedIds.some((id) => {
      const match = existingPlans.find((p) => p.planId === id);
      return !match || (match.schemaVersion || 1) < CURRENT_PLAN_SCHEMA_VERSION;
    });

  if (needsSync) {
    await Plan.deleteMany({ planId: { $in: LEGACY_PLAN_IDS } });
    for (const planData of DEFAULT_PLANS) {
      await Plan.findOneAndUpdate(
        { planId: planData.planId },
        { $set: planData },
        { upsert: true, returnDocument: 'after' }
      );
    }
  }

  return Plan.find({ isActive: true }).sort({ sortOrder: 1, tier: 1 });
};

/**
 * GET /api/payment/plans
 * List all available plans + structured comparison matrix from database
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
 * Get details for a specific plan
 */
exports.getPlanById = async (req, res) => {
  try {
    await syncDefaultPlans(false);
    const { planId } = req.params;
    const plan = await Plan.findOne({ planId: planId.toLowerCase(), isActive: true });

    if (!plan) {
      return res.status(404).json({
        success: false,
        message: `Plan '${planId}' not found`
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
 * Force seed / reset default INR plans & comparison matrix
 */
exports.seedPlans = async (req, res) => {
  try {
    const plans = await syncDefaultPlans(true);
    const comparisonSections = buildComparisonSectionsFromPlans(plans);

    res.status(200).json({
      success: true,
      message: 'Default INR plans seeded successfully',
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
