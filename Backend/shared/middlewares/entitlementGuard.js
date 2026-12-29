const mongoose = global.mongoose || require('mongoose');
const Plan = require('../models/Plan');
const UserSubscription = require('../models/UserSubscription');
const User = require('../models/User');
const Flipbook = require('../models/Flipbook');
const { syncSubscriptionExpiry, computeSubscriptionFlags } = require('../utils/subscriptionState');

// Plan feature & flipbook-count restrictions enabled
const HOLD_PLAN_RESTRICTIONS = false;

const FEATURE_REQUIRED_PLAN_MAP = {
  publishingSupport: 'Silver',
  autoLinkDetection: 'Silver',
  websiteEmbed: 'Silver',
  passwordProtection: 'Silver',
  leadForm: 'Silver',
  analytics: 'Silver',
  downloadPdf: 'Silver',
  arPlacement: 'Silver',
  prioritySupport: 'Silver',
  batchConvert: 'Gold',
  removeWatermark: 'Gold',
  languageOptions: 'Gold',
  urlMediaEmbed: 'Gold',
  privateEmailSharing: 'Gold',
  arRotationZoom: 'Gold',
  qrArAccess: 'Diamond',
  arHotspots: 'Diamond',
  arOcclusion: 'Diamond'
};

const extractIdentity = (req) => {
  const user = req.user || {};
  let userObjectID = null;

  const candidates = [
    user.id,
    user._id,
    user.userId,
    user.userObjectID
  ];
  for (const cand of candidates) {
    if (cand && typeof cand === 'string' && /^[0-9a-fA-F]{24}$/.test(cand)) {
      userObjectID = new mongoose.Types.ObjectId(cand);
      break;
    } else if (cand && typeof cand === 'object' && mongoose.Types.ObjectId.isValid(cand)) {
      userObjectID = cand;
      break;
    }
  }

  const rawUserId = user.userID || (!/^[0-9a-fA-F]{24}$/.test(String(user.userId || '')) ? user.userId : '') || '';
  const userID = String(rawUserId || '').trim() || null;
  const emailId = String(user.emailId || user.email || '')
    .trim()
    .toLowerCase() || null;

  return { userObjectID, userID, emailId };
};

/**
 * Resolves live authoritative subscription, plan, expiry flags, limits, and features from MongoDB.
 */
const resolveEntitlementsForRequest = async (req) => {
  const { userObjectID, userID, emailId } = extractIdentity(req);
  if (!userObjectID && !userID && !emailId) {
    return null;
  }

  const subConds = [];
  if (userObjectID) subConds.push({ userObjectID });
  if (userID) subConds.push({ userID });
  if (emailId) subConds.push({ emailId });
  const subQuery = subConds.length === 1 ? subConds[0] : { $or: subConds };

  const userConds = [];
  if (userObjectID) userConds.push({ _id: userObjectID });
  if (userID) userConds.push({ userID });
  if (emailId) userConds.push({ emailId });
  const userQuery = userConds.length === 1 ? userConds[0] : { $or: userConds };

  const [rawSub, dbUser] = await Promise.all([
    UserSubscription.findOne(subQuery),
    User.findOne(userQuery).select('_id status isActive planId plan subscriptionStatus').lean()
  ]);

  const subscription = rawSub ? await syncSubscriptionExpiry(rawSub) : null;
  const subPlain = subscription?.toObject ? subscription.toObject() : subscription;
  const flags = computeSubscriptionFlags(subPlain, dbUser);

  const planDoc = subPlain?.planId
    ? await Plan.findOne({ planId: subPlain.planId }).lean()
    : dbUser?.planId
      ? await Plan.findOne({ planId: dbUser.planId }).lean()
      : await Plan.findOne({ price: 0, billingCycle: 'free', isActive: true }).lean();

  const limits =
    planDoc?.limits && Object.keys(planDoc.limits).length > 0
      ? { ...(subPlain?.limitsSnapshot || {}), ...planDoc.limits }
      : subPlain?.limitsSnapshot || { maxFlipbooks: 1 };

  const features =
    planDoc?.features && Object.keys(planDoc.features).length > 0
      ? { ...(subPlain?.featuresSnapshot || {}), ...planDoc.features }
      : subPlain?.featuresSnapshot || {};

  return {
    identity: { userObjectID, userID, emailId },
    subscription: subPlain,
    planDoc,
    flags,
    planId: subPlain?.planId || planDoc?.planId || null,
    planName: subPlain?.planName || planDoc?.name || dbUser?.plan || 'Bronze',
    limits,
    features,
    comparisonValues: planDoc?.comparisonValues || {}
  };
};

/**
 * Middleware enforcing a boolean plan feature gate (e.g. 'publishingSupport', 'languageOptions', 'leadForm').
 */
const requireFeature = (featureKey, { requiredPlanName, featureLabel } = {}) => {
  return async (req, res, next) => {
    try {
      if (HOLD_PLAN_RESTRICTIONS) {
        return next();
      }
      const ctx = await resolveEntitlementsForRequest(req);
      if (!ctx) {
        return res.status(401).json({
          success: false,
          message: 'Authentication required'
        });
      }

      if (ctx.flags.isAccountBlocked) {
        return res.status(403).json({
          success: false,
          code: 'ACCOUNT_BLOCKED',
          blocked: true,
          message: 'Your account has been suspended or blocked. Please contact support.'
        });
      }

      if (ctx.flags.isBlocked) {
        return res.status(403).json({
          success: false,
          code: ctx.flags.isExpired ? 'PLAN_EXPIRED' : 'SUBSCRIPTION_BLOCKED',
          expired: ctx.flags.isExpired,
          blocked: true,
          planId: ctx.planId,
          planName: ctx.planName,
          endDate: ctx.subscription?.endDate || null,
          message: `Your ${ctx.planName} plan has expired. Please renew or switch to Bronze (Free) to continue.`
        });
      }

      if (ctx.features?.[featureKey] !== true) {
        const targetTier = requiredPlanName || FEATURE_REQUIRED_PLAN_MAP[featureKey] || 'Silver';
        const label = featureLabel || featureKey;
        return res.status(403).json({
          success: false,
          code: 'FEATURE_LOCKED',
          feature: featureKey,
          requiredPlan: targetTier,
          currentPlan: ctx.planName,
          upgradeRequired: true,
          message: `${label} is included on the ${targetTier} plan and above. Please upgrade from ${ctx.planName}.`
        });
      }

      req.entitlements = ctx;
      return next();
    } catch (err) {
      console.error(`[EntitlementGuard] requireFeature(${featureKey}) error:`, err);
      return res.status(500).json({
        success: false,
        message: 'Failed to verify subscription feature entitlement'
      });
    }
  };
};

const parseMaxPagesLimit = (raw) => {
  if (raw === undefined || raw === null || raw === '') return -1;
  const str = String(raw).trim();
  if (str.toLowerCase().includes('unlimited') || str === '-1') return -1;
  const matches = str.match(/\d+/g);
  if (!matches || matches.length === 0) return -1;
  return Number(matches[matches.length - 1]);
};

/**
 * Server-side flipbook creation quota check (only called when creating a new flipbook).
 */
const enforceFlipbookCreationQuota = async (req, fallbackBookQuery = null) => {
  const ctx = await resolveEntitlementsForRequest(req);
  if (!ctx) {
    return {
      allowed: false,
      status: 401,
      body: { success: false, message: 'Authentication required' }
    };
  }

  if (ctx.flags.isAccountBlocked || ctx.flags.isBlocked) {
    return {
      allowed: false,
      status: 403,
      body: {
        success: false,
        code: ctx.flags.isAccountBlocked ? 'ACCOUNT_BLOCKED' : 'PLAN_EXPIRED',
        expired: ctx.flags.isExpired,
        blocked: true,
        planName: ctx.planName,
        endDate: ctx.subscription?.endDate || null,
        message: ctx.flags.isAccountBlocked
          ? 'Your account has been suspended.'
          : `Your ${ctx.planName} plan has expired. Please renew or switch to Bronze (Free).`
      }
    };
  }

  const maxFlipbooks = Number(ctx.limits?.maxFlipbooks ?? 1);
  if (maxFlipbooks === -1) {
    return { allowed: true, ctx };
  }

  const { userObjectID, userID, emailId } = ctx.identity;
  const bookConds = [];
  if (userObjectID) bookConds.push({ userObjectID });
  if (userID) bookConds.push({ userID });
  if (emailId) bookConds.push({ userEmail: emailId });

  const query =
    bookConds.length > 0
      ? { $or: bookConds, isDeleted: { $ne: true } }
      : { ...(fallbackBookQuery || {}), isDeleted: { $ne: true } };

  const currentCount = await Flipbook.countDocuments(query);
  if (currentCount >= maxFlipbooks) {
    return {
      allowed: false,
      status: 403,
      body: {
        success: false,
        code: 'FLIPBOOK_LIMIT_REACHED',
        upgradeRequired: true,
        currentCount,
        maxFlipbooks,
        currentPlan: ctx.planName,
        message: `You have reached your ${ctx.planName} plan limit of ${maxFlipbooks} flipbook${maxFlipbooks === 1 ? '' : 's'}. Upgrade your plan to create more.`
      }
    };
  }

  return { allowed: true, ctx, currentCount, maxFlipbooks };
};

/**
 * Server-side pages-per-flipbook quota check against live Plan.limits.maxPagesPerBook.
 */
const enforcePageCountQuota = async (req, targetPageCount = 0) => {
  const ctx = await resolveEntitlementsForRequest(req);
  if (!ctx) {
    return {
      allowed: false,
      status: 401,
      body: { success: false, message: 'Authentication required' }
    };
  }

  if (ctx.flags.isAccountBlocked || ctx.flags.isBlocked) {
    return {
      allowed: false,
      status: 403,
      body: {
        success: false,
        code: ctx.flags.isAccountBlocked ? 'ACCOUNT_BLOCKED' : 'PLAN_EXPIRED',
        expired: ctx.flags.isExpired,
        blocked: true,
        planName: ctx.planName,
        endDate: ctx.subscription?.endDate || null,
        message: ctx.flags.isAccountBlocked
          ? 'Your account has been suspended.'
          : `Your ${ctx.planName} plan has expired. Please renew or switch to Bronze (Free).`
      }
    };
  }

  const maxPages = parseMaxPagesLimit(ctx.limits?.maxPagesPerBook);
  if (maxPages === -1) {
    return { allowed: true, ctx, maxPages: -1 };
  }

  if (Number(targetPageCount) > maxPages) {
    return {
      allowed: false,
      status: 403,
      body: {
        success: false,
        code: 'PAGE_LIMIT_REACHED',
        upgradeRequired: true,
        maxPages,
        requestedPages: Number(targetPageCount),
        currentPlan: ctx.planName,
        message: `Your ${ctx.planName} plan allows up to ${maxPages} pages per flipbook. Upgrade your plan to add more pages.`
      }
    };
  }

  return { allowed: true, ctx, maxPages };
};

const parseMax3dModels = (raw) => {
  if (raw === undefined || raw === null || raw === '') return 0;
  const str = String(raw).trim().toLowerCase();
  if (str.includes('unlimited') || str === '-1') return -1;
  if (str.includes('default') || str.includes('preset') || str === '0') return 0;
  const matches = str.match(/\d+/g);
  if (!matches || matches.length === 0) return 0;
  return Number(matches[matches.length - 1]);
};

const parseUploadSizeBytes = (raw) => {
  if (!raw || (typeof raw === 'object' && raw.type === 'dash')) return 0;
  if (typeof raw === 'object' && raw.type === 'check') return -1; // unlimited
  const str = String(raw).trim().toLowerCase();
  if (!str || str === 'none' || str === '0') return 0;
  if (str.includes('unlimited') || str === '-1') return -1;
  const numMatch = str.match(/[\d.]+/);
  if (!numMatch) return 0;
  const val = parseFloat(numMatch[0]);
  if (Number.isNaN(val)) return 0;
  if (str.includes('gb')) return Math.round(val * 1024 * 1024 * 1024);
  if (str.includes('kb')) return Math.round(val * 1024);
  return Math.round(val * 1024 * 1024); // default MB
};

const isComparisonFeatureEnabled = (val) => {
  if (!val) return false;
  if (typeof val === 'object') return val.type === 'check';
  const s = String(val).trim().toLowerCase();
  return Boolean(s && s !== 'none' && s !== 'false' && s !== '0' && s !== '-');
};

/**
 * Server-side 3D model upload count & file-size quota check.
 */
const enforce3dModelQuota = async (req, incomingFileBytes = 0) => {
  const ctx = await resolveEntitlementsForRequest(req);
  if (!ctx) {
    return { allowed: false, status: 401, body: { success: false, message: 'Authentication required' } };
  }
  if (ctx.flags.isAccountBlocked || ctx.flags.isBlocked) {
    return {
      allowed: false,
      status: 403,
      body: {
        success: false,
        code: ctx.flags.isAccountBlocked ? 'ACCOUNT_BLOCKED' : 'PLAN_EXPIRED',
        blocked: true,
        planName: ctx.planName,
        message: ctx.flags.isAccountBlocked ? 'Your account has been suspended.' : `Your ${ctx.planName} plan has expired.`
      }
    };
  }

  const maxModels = parseMax3dModels(ctx.limits?.max3dModels ?? ctx.comparisonValues?.num3dModelUploads);
  const maxBytes = parseUploadSizeBytes(ctx.comparisonValues?.modelUploadSize);

  if (maxModels === 0 || maxBytes === 0) {
    return {
      allowed: false,
      status: 403,
      body: {
        success: false,
        code: 'MODEL_UPLOAD_LOCKED',
        upgradeRequired: true,
        currentPlan: ctx.planName,
        message: `3D model uploads are not included in your ${ctx.planName} plan (Default presets only). Upgrade to Silver or above to upload custom 3D models.`
      }
    };
  }

  if (maxBytes > 0 && Number(incomingFileBytes) > maxBytes) {
    const mbLabel = Math.round(maxBytes / (1024 * 1024));
    return {
      allowed: false,
      status: 403,
      body: {
        success: false,
        code: 'MODEL_SIZE_LIMIT_REACHED',
        upgradeRequired: true,
        maxBytes,
        currentPlan: ctx.planName,
        message: `File exceeds the upload limit of ${mbLabel} MB per 3D model.`
      }
    };
  }

  if (maxModels !== -1) {
    const { userObjectID, userID, emailId } = ctx.identity;
    const conds = [];
    if (userObjectID) conds.push({ userObjectID });
    if (userID) conds.push({ userID });
    if (emailId) conds.push({ userEmail: emailId });
    const ThreedModel = require('../models/ThreedModel');
    const currentCount = conds.length ? await ThreedModel.countDocuments({ $or: conds }) : 0;
    if (currentCount >= maxModels) {
      return {
        allowed: false,
        status: 403,
        body: {
          success: false,
          code: 'MODEL_LIMIT_REACHED',
          upgradeRequired: true,
          currentCount,
          maxModels,
          currentPlan: ctx.planName,
          message: `You have reached your ${ctx.planName} plan limit of ${maxModels} uploaded 3D model${maxModels === 1 ? '' : 's'}. Upgrade your plan to upload more.`
        }
      };
    }
  }

  return { allowed: true, ctx };
};

/**
 * Server-side 3D comparison-matrix feature check (e.g. 'customTextureUpload').
 */
const enforce3dComparisonFeature = async (req, comparisonKey, featureLabel) => {
  const ctx = await resolveEntitlementsForRequest(req);
  if (!ctx) {
    return { allowed: false, status: 401, body: { success: false, message: 'Authentication required' } };
  }
  if (ctx.flags.isAccountBlocked || ctx.flags.isBlocked) {
    return {
      allowed: false,
      status: 403,
      body: {
        success: false,
        code: ctx.flags.isAccountBlocked ? 'ACCOUNT_BLOCKED' : 'PLAN_EXPIRED',
        blocked: true,
        planName: ctx.planName,
        message: `Your ${ctx.planName} plan has expired.`
      }
    };
  }
  const val = ctx.comparisonValues?.[comparisonKey];
  if (!isComparisonFeatureEnabled(val)) {
    return {
      allowed: false,
      status: 403,
      body: {
        success: false,
        code: 'FEATURE_LOCKED',
        feature: comparisonKey,
        upgradeRequired: true,
        currentPlan: ctx.planName,
        message: `${featureLabel || comparisonKey} is not available on your ${ctx.planName} plan. Please upgrade to unlock.`
      }
    };
  }
  return { allowed: true, ctx };
};

/**
 * Express middleware: enforces a live comparisonValues key (or fallback feature boolean)
 * regardless of HOLD_PLAN_RESTRICTIONS.
 */
const requireComparisonFeature = (comparisonKeys, { requiredPlanName = 'Gold', featureLabel = '', fallbackFeatureKey = null } = {}) => {
  const keys = Array.isArray(comparisonKeys) ? comparisonKeys : [comparisonKeys];
  return async (req, res, next) => {
    try {
      const ctx = await resolveEntitlementsForRequest(req);
      if (!ctx) {
        return res.status(401).json({ success: false, message: 'Authentication required' });
      }
      if (ctx.flags.isAccountBlocked || ctx.flags.isBlocked) {
        return res.status(403).json({
          success: false,
          code: ctx.flags.isAccountBlocked ? 'ACCOUNT_BLOCKED' : 'PLAN_EXPIRED',
          blocked: true,
          planName: ctx.planName,
          message: `Your ${ctx.planName} plan has expired.`
        });
      }

      let enabled = undefined;
      for (const k of keys) {
        if (ctx.comparisonValues && ctx.comparisonValues[k] !== undefined) {
          enabled = isComparisonFeatureEnabled(ctx.comparisonValues[k]);
          break;
        }
      }
      if (enabled === undefined && fallbackFeatureKey) {
        enabled = Boolean(ctx.features?.[fallbackFeatureKey]);
      }

      if (!enabled) {
        return res.status(403).json({
          success: false,
          code: 'FEATURE_LOCKED',
          feature: keys[0],
          upgradeRequired: true,
          requiredPlanName,
          currentPlan: ctx.planName,
          message: `${featureLabel || keys[0]} requires the ${requiredPlanName} plan or higher (current plan: ${ctx.planName}).`
        });
      }
      req.entitlements = ctx;
      return next();
    } catch (err) {
      console.error('[EntitlementGuard] Comparison feature check error:', err.message);
      return res.status(503).json({ success: false, code: 'PLAN_CHECK_UNAVAILABLE', message: 'Could not verify plan. Try again shortly.' });
    }
  };
};

module.exports = {
  resolveEntitlementsForRequest,
  requireFeature,
  requireComparisonFeature,
  enforceFlipbookCreationQuota,
  enforcePageCountQuota,
  enforce3dModelQuota,
  enforce3dComparisonFeature,
  parseMaxPagesLimit,
  FEATURE_REQUIRED_PLAN_MAP
};
