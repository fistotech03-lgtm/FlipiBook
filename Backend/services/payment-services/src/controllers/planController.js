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
const formatMaxPagesLabel = (raw) => {
  if (raw === undefined || raw === null || raw === '') return 'Unlimited';
  const str = String(raw).trim();
  if (!str || str.toLowerCase().includes('unlimited') || str === '-1') return 'Unlimited';
  const matches = str.match(/\d+/g);
  if (!matches || matches.length === 0) return str;
  const maxNum = Number(matches[matches.length - 1]);
  return maxNum < 0 ? 'Unlimited' : `Up to ${maxNum}`;
};

const buildComparisonFromDb = (sectionsSchema, plans) => {
  const orderedPlans = [...plans].sort((a, b) => (a.sortOrder || a.tier) - (b.sortOrder || b.tier));
  return (sectionsSchema || []).map((section) => ({
    title: section.title,
    rows: (section.rows || []).map((row) => ({
      key: row.key,
      label: row.label,
      values: orderedPlans.map((plan) => {
        if (row.key === 'MediaGallery' && plan?.limits?.formattedMediaStorage) {
          return plan.limits.formattedMediaStorage;
        }
        if (row.key === 'bookAssets' && plan?.storage?.formattedStorage) {
          return plan.storage.formattedStorage;
        }
        if (row.key === 'numFlipbooks' && plan?.limits?.maxFlipbooks !== undefined) {
          return plan.limits.maxFlipbooks < 0 ? 'Unlimited' : (plan.limits.maxFlipbooksLabel || String(plan.limits.maxFlipbooks));
        }
        if (row.key === 'maxPagesPerBook' && plan?.limits?.maxPagesPerBook !== undefined) {
          return formatMaxPagesLabel(plan.limits.maxPagesPerBook);
        }
        if (row.key === 'numDevices' && plan?.limits?.maxDevices !== undefined) {
          return String(plan.limits.maxDevices);
        }
        if (row.key === 'num3dModelUploads' && plan?.limits?.max3dModels) {
          return plan.limits.max3dModels;
        }
        if (row.key === 'availableTemplates' && plan?.limits?.maxTemplates) {
          return plan.limits.maxTemplates;
        }
        if (row.key === 'highQualityPdfExport' && plan?.limits?.pdfExportQuality !== undefined) {
          const q = String(plan.limits.pdfExportQuality || '').trim();
          return !q || q.toLowerCase() === 'none' ? { type: 'dash' } : q;
        }
        const featureRowMap = {
          batchFlipbookCreation: 'batchConvert',
          autoLinkDetection: 'autoLinkDetection',
          urlMediaEmbed: 'urlMediaEmbed',
          customLogo: 'customBranding',
          removeLayoutWatermark: 'removeWatermark',
          leadsfromcustomer: 'leadForm',
          leadCaptureForms: 'leadForm',
          totalViews: 'analytics',
          avgTimePerPage: 'analytics',
          priorityTicketSupport: 'prioritySupport',
          privateEmailSharing: 'privateEmailSharing',
          qrArAccess: 'arPlacement',
          rotationZoomAr: 'arRotationZoom',
          interactiveArHotspots: 'arHotspots',
          arOcclusion: 'arOcclusion',
          selectedTextTranslation: 'languageOptions'
        };
        const mappedFeat = featureRowMap[row.key];
        if (mappedFeat && plan?.features && typeof plan.features[mappedFeat] === 'boolean') {
          return plan.features[mappedFeat] ? { type: 'check' } : { type: 'dash' };
        }
        const val = plan?.comparisonValues?.[row.key];
        if (val !== undefined && val !== null) return val;
        const { COMPARISON_SECTIONS_SCHEMA } = require('../config/defaultPlans');
        const schemaSec = COMPARISON_SECTIONS_SCHEMA.find((s) => s.title === section.title);
        const schemaRow = schemaSec?.rows?.find((r) => r.key === row.key);
        return schemaRow?.values?.[planIdx] ?? { type: 'dash' };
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
const syncComparisonSectionsSchema = async () => {
  const {
    CURRENT_PLAN_SCHEMA_VERSION,
    COMPARISON_SECTIONS_SCHEMA,
    buildPlanComparisonValues
  } = require('../config/defaultPlans');
  if (!mongoose.connection?.db) return null;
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

  // Backfill any newly added comparisonValues keys onto existing plans without overwriting Admin edits
  const existingPlans = await Plan.find({}).select('+tierKey').sort({ sortOrder: 1, tier: 1 });
  const tierIdxMap = { free: 0, basic: 1, premium: 2, pro: 3 };
  for (let i = 0; i < existingPlans.length; i += 1) {
    const p = existingPlans[i];
    const idx = tierIdxMap[p.tierKey] ?? Math.max(0, Math.min(3, (p.tier || i + 1) - 1));
    const defaultsForTier = buildPlanComparisonValues(idx);
    const currentCv = p.comparisonValues || {};
    let changed = false;
    const nextCv = { ...currentCv };
    Object.entries(defaultsForTier).forEach(([k, v]) => {
      if (nextCv[k] === undefined || (k === 'layoutDesign' && nextCv[k] === 'All')) {
        nextCv[k] = v;
        changed = true;
      }
    });
    if (changed) {
      await Plan.updateOne({ _id: p._id }, { $set: { comparisonValues: nextCv } });
    }
  }

  return mongoose.connection.db.collection(PLAN_CONFIG_COLLECTION).findOne({ key: COMPARISON_CONFIG_KEY });
};

exports.getPlans = async (req, res) => {
  try {
    const { CURRENT_PLAN_SCHEMA_VERSION } = require('../config/defaultPlans');
    let plans = await Plan.find({ isActive: true }).sort({ sortOrder: 1, tier: 1 }).lean();
    let configDoc = mongoose.connection?.db
      ? await mongoose.connection.db.collection(PLAN_CONFIG_COLLECTION).findOne({ key: COMPARISON_CONFIG_KEY })
      : null;

    if (plans.length === 0) {
      plans = await syncDefaultPlans(true);
      configDoc = mongoose.connection?.db
        ? await mongoose.connection.db.collection(PLAN_CONFIG_COLLECTION).findOne({ key: COMPARISON_CONFIG_KEY })
        : null;
    } else if (!configDoc?.sections?.length || (configDoc.schemaVersion || 1) < CURRENT_PLAN_SCHEMA_VERSION) {
      configDoc = (await syncComparisonSectionsSchema()) || configDoc;
      plans = await Plan.find({ isActive: true }).sort({ sortOrder: 1, tier: 1 }).lean();
    }

    const comparisonSections = buildComparisonFromDb(configDoc?.sections || [], plans);
    const maxAnnualSavings = plans.reduce(
      (max, p) => Math.max(max, Number(p?.pricing?.annualSavings || 0)),
      0
    );

    res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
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

    res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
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

    res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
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

/**
 * Helper to format bytes into human-readable storage label (e.g., "100 MB", "2 GB", "Unlimited")
 */
const formatBytesLabel = (bytes, isUnlimited = false) => {
  if (isUnlimited) return 'Unlimited';
  const b = Math.max(0, Number(bytes) || 0);
  const GB = 1024 * 1024 * 1024;
  const MB = 1024 * 1024;
  if (b >= GB) {
    const val = b / GB;
    return `${Number.isInteger(val) ? val : val.toFixed(1)} GB`;
  }
  const mbVal = b / MB;
  return `${Number.isInteger(mbVal) ? mbVal : mbVal.toFixed(1)} MB`;
};

/**
 * GET /api/payment/plans/admin/all
 * Admin-only endpoint returning all plans (including inactive) for User Pricing management
 */
exports.getAdminPlans = async (req, res) => {
  try {
    const { CURRENT_PLAN_SCHEMA_VERSION } = require('../config/defaultPlans');
    let plans = await Plan.find({}).sort({ sortOrder: 1, tier: 1 }).lean();
    let configDoc = mongoose.connection?.db
      ? await mongoose.connection.db.collection(PLAN_CONFIG_COLLECTION).findOne({ key: COMPARISON_CONFIG_KEY })
      : null;

    if (plans.length === 0) {
      await syncDefaultPlans(true);
      plans = await Plan.find({}).sort({ sortOrder: 1, tier: 1 }).lean();
      configDoc = mongoose.connection?.db
        ? await mongoose.connection.db.collection(PLAN_CONFIG_COLLECTION).findOne({ key: COMPARISON_CONFIG_KEY })
        : null;
    } else if (!configDoc?.sections?.length || (configDoc.schemaVersion || 1) < CURRENT_PLAN_SCHEMA_VERSION) {
      configDoc = (await syncComparisonSectionsSchema()) || configDoc;
      plans = await Plan.find({}).sort({ sortOrder: 1, tier: 1 }).lean();
    }

    const rawSections = configDoc?.sections?.length ? configDoc.sections : COMPARISON_SECTIONS_SCHEMA;
    const comparisonSections = rawSections.map((section) => ({
      title: section.title,
      rows: (section.rows || []).map((row) => ({
        key: row.key,
        label: row.label
      }))
    }));

    res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.status(200).json({
      success: true,
      count: plans.length,
      plans,
      comparisonSections
    });
  } catch (error) {
    console.error('[Plan Controller] Error fetching admin plans:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch plans for admin'
    });
  }
};

/**
 * PUT /api/payment/plans/:planId
 * Admin-only endpoint to update a plan's Book Assets storage, Media Gallery storage, pricing, and limits
 */
exports.updatePlanAdmin = async (req, res) => {
  try {
    const planId = String(req.params.planId || '').trim();
    if (!planId) {
      return res.status(400).json({ success: false, message: 'planId is required' });
    }

    const plan = await Plan.findOne({ planId });
    if (!plan) {
      return res.status(404).json({ success: false, message: 'Plan not found' });
    }

    const body = req.body || {};

    // 1. Update Book Assets Storage
    if (body.storage && typeof body.storage === 'object') {
      const isUnlimited = Boolean(body.storage.isUnlimited);
      plan.storage = plan.storage || {};
      plan.storage.isUnlimited = isUnlimited;

      if (body.storage.maxStorage !== undefined) {
        const nextBytes = Math.max(0, Math.round(Number(body.storage.maxStorage) || 0));
        plan.storage.maxStorage = nextBytes;
        plan.storage.formattedStorage =
          body.storage.formattedStorage || formatBytesLabel(nextBytes, isUnlimited);
      } else if (body.storage.formattedStorage) {
        plan.storage.formattedStorage = String(body.storage.formattedStorage).trim();
      }
      plan.markModified('storage');
    }

    // 2. Update Media Gallery Storage & Limits
    if (body.limits && typeof body.limits === 'object') {
      plan.limits = plan.limits || {};
      if (body.limits.maxMediaStorage !== undefined) {
        const nextMediaBytes = Math.max(0, Math.round(Number(body.limits.maxMediaStorage) || 0));
        plan.limits.maxMediaStorage = nextMediaBytes;
        plan.limits.formattedMediaStorage =
          body.limits.formattedMediaStorage || formatBytesLabel(nextMediaBytes, false);
      }
      if (body.limits.maxFlipbooks !== undefined) {
        const maxFb = Number(body.limits.maxFlipbooks);
        if (!Number.isNaN(maxFb)) {
          plan.limits.maxFlipbooks = maxFb;
          plan.limits.maxFlipbooksLabel =
            body.limits.maxFlipbooksLabel !== undefined
              ? String(body.limits.maxFlipbooksLabel)
              : (maxFb < 0 ? 'Unlimited' : String(maxFb));
        }
      }
      if (body.limits.maxPagesPerBook !== undefined) {
        const rawPages = body.limits.maxPagesPerBook;
        const numPages = Number(rawPages);
        if (rawPages !== '' && rawPages !== null && !Number.isNaN(numPages)) {
          plan.limits.maxPagesPerBook = numPages < 0 ? 'Unlimited' : `Up to ${Math.round(numPages)}`;
        } else {
          plan.limits.maxPagesPerBook = formatMaxPagesLabel(rawPages);
        }
      }
      if (body.limits.maxDevices !== undefined) {
        const maxDev = Number(body.limits.maxDevices);
        if (!Number.isNaN(maxDev)) {
          plan.limits.maxDevices = Math.max(1, Math.round(maxDev));
        }
      }
      ['maxTemplates', 'max3dModels', 'maxQrCodes', 'pdfExportQuality'].forEach((k) => {
        if (body.limits[k] !== undefined) {
          plan.limits[k] = String(body.limits[k]).trim();
        }
      });
      plan.markModified('limits');
    }

    // 2.5 Update Card Display & Highlights
    ['name', 'subtitleName', 'description', 'buttonText', 'highlightsTitle'].forEach((field) => {
      if (body[field] !== undefined && typeof body[field] === 'string') {
        const val = body[field].trim();
        if (field === 'name' && !val) return;
        plan[field] = val;
      }
    });
    if (Array.isArray(body.highlights)) {
      plan.highlights = body.highlights.map((h) => String(h || '').trim()).filter(Boolean);
      plan.markModified('highlights');
    }

    // 2.6 Update Feature Access Booleans
    if (body.features && typeof body.features === 'object') {
      plan.features = plan.features || {};
      Object.entries(body.features).forEach(([key, val]) => {
        if (typeof val === 'boolean') {
          plan.features[key] = val;
        }
      });
      plan.markModified('features');
    }

    // 3. Update Pricing (free plan always stays 0)
    if (body.pricing && typeof body.pricing === 'object') {
      plan.pricing = plan.pricing || {};
      const isFree = plan.billingCycle === 'free' || Number(plan.tier) === 1;
      if (isFree) {
        plan.price = 0;
        plan.pricing.monthlyPrice = 0;
        plan.pricing.annualMonthlyPrice = 0;
        plan.pricing.annualTotalPrice = 0;
        plan.pricing.annualSavings = 0;
        plan.pricing.discountPercent = 0;
      } else {
        if (body.pricing.monthlyPrice !== undefined && !Number.isNaN(Number(body.pricing.monthlyPrice))) {
          const monthly = Math.max(0, Number(body.pricing.monthlyPrice));
          plan.pricing.monthlyPrice = monthly;
          if (plan.billingCycle === 'monthly') {
            plan.price = monthly;
          }
        }
        if (body.pricing.annualMonthlyPrice !== undefined && !Number.isNaN(Number(body.pricing.annualMonthlyPrice))) {
          const annMonthly = Math.max(0, Number(body.pricing.annualMonthlyPrice));
          plan.pricing.annualMonthlyPrice = annMonthly;
          plan.pricing.annualTotalPrice = annMonthly * 12;
        }
        const m = Number(plan.pricing.monthlyPrice || 0);
        const a = Number(plan.pricing.annualMonthlyPrice || 0);
        plan.pricing.annualSavings = Math.max(0, (m - a) * 12);
        plan.pricing.discountPercent = m > 0 ? Math.max(0, Math.round(((m - a) / m) * 100)) : 0;
      }
      plan.markModified('pricing');
    }

    if (typeof body.isActive === 'boolean') {
      plan.isActive = body.isActive;
    }
    if (typeof body.isPopular === 'boolean') {
      plan.isPopular = body.isPopular;
    }

    // Merge admin comparisonValues edits (if any), then keep General & Storage rows synced
    const sanitizedComparison = {};
    if (body.comparisonValues && typeof body.comparisonValues === 'object') {
      Object.entries(body.comparisonValues).forEach(([rowKey, val]) => {
        if (val && typeof val === 'object' && (val.type === 'check' || val.type === 'dash')) {
          sanitizedComparison[rowKey] = { type: val.type };
        } else if (val !== undefined && val !== null) {
          sanitizedComparison[rowKey] = String(val).trim() || { type: 'dash' };
        }
      });
    }

    const f = plan.features || {};
    const boolCell = (flag) => (flag ? { type: 'check' } : { type: 'dash' });
    const pdfQ = String(plan.limits?.pdfExportQuality || '').trim();

    plan.comparisonValues = {
      ...(plan.comparisonValues || {}),
      ...sanitizedComparison,
      bookAssets: plan.storage?.formattedStorage || formatBytesLabel(plan.storage?.maxStorage, plan.storage?.isUnlimited),
      MediaGallery: plan.limits?.formattedMediaStorage || formatBytesLabel(plan.limits?.maxMediaStorage, false),
      numFlipbooks: plan.limits?.maxFlipbooksLabel || String(plan.limits?.maxFlipbooks ?? 1),
      maxPagesPerBook: formatMaxPagesLabel(plan.limits?.maxPagesPerBook || '12'),
      numDevices: String(plan.limits?.maxDevices ?? 1),
      ...(plan.limits?.max3dModels ? { num3dModelUploads: plan.limits.max3dModels } : {}),
      ...(plan.limits?.maxTemplates ? { availableTemplates: plan.limits.maxTemplates } : {}),
      ...(plan.limits?.pdfExportQuality !== undefined
        ? { highQualityPdfExport: !pdfQ || pdfQ.toLowerCase() === 'none' ? { type: 'dash' } : pdfQ }
        : {}),
      ...(typeof f.batchConvert === 'boolean' ? { batchFlipbookCreation: boolCell(f.batchConvert) } : {}),
      ...(typeof f.autoLinkDetection === 'boolean' ? { autoLinkDetection: boolCell(f.autoLinkDetection) } : {}),
      ...(typeof f.urlMediaEmbed === 'boolean' ? { urlMediaEmbed: boolCell(f.urlMediaEmbed) } : {}),
      ...(typeof f.customBranding === 'boolean' ? { customLogo: boolCell(f.customBranding) } : {}),
      ...(typeof f.removeWatermark === 'boolean' ? { removeLayoutWatermark: boolCell(f.removeWatermark) } : {}),
      ...(typeof f.leadForm === 'boolean'
        ? { leadsfromcustomer: boolCell(f.leadForm), leadCaptureForms: boolCell(f.leadForm) }
        : {}),
      ...(typeof f.analytics === 'boolean'
        ? { totalViews: boolCell(f.analytics), avgTimePerPage: boolCell(f.analytics) }
        : {}),
      ...(typeof f.prioritySupport === 'boolean' ? { priorityTicketSupport: boolCell(f.prioritySupport) } : {}),
      ...(typeof f.privateEmailSharing === 'boolean' ? { privateEmailSharing: boolCell(f.privateEmailSharing) } : {}),
      ...(typeof f.arPlacement === 'boolean' ? { qrArAccess: boolCell(f.arPlacement) } : {}),
      ...(typeof f.arRotationZoom === 'boolean' ? { rotationZoomAr: boolCell(f.arRotationZoom) } : {}),
      ...(typeof f.arHotspots === 'boolean' ? { interactiveArHotspots: boolCell(f.arHotspots) } : {}),
      ...(typeof f.arOcclusion === 'boolean' ? { arOcclusion: boolCell(f.arOcclusion) } : {}),
      ...(typeof f.languageOptions === 'boolean' ? { selectedTextTranslation: boolCell(f.languageOptions) } : {})
    };
    plan.markModified('comparisonValues');

    await plan.save();

    res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.status(200).json({
      success: true,
      message: `${plan.name} plan updated successfully`,
      plan: plan.toObject()
    });
  } catch (error) {
    console.error('[Plan Controller] Error updating plan:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update plan'
    });
  }
};
