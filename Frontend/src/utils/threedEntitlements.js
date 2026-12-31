/**
 * Parses 3D Editor Studio plan entitlements from live server entitlements
 * (limits + comparisonValues synced from Admin User Pricing).
 */
export const parseMax3dModels = (raw) => {
  if (raw === undefined || raw === null || raw === '') return 0;
  const str = String(raw).trim().toLowerCase();
  if (str.includes('unlimited') || str === '-1') return -1;
  if (str.includes('default') || str.includes('preset') || str === '0') return 0;
  const matches = str.match(/\d+/g);
  if (!matches || matches.length === 0) return 0;
  return Number(matches[matches.length - 1]);
};

export const parse3dUploadSizeBytes = (raw) => {
  if (!raw || (typeof raw === 'object' && raw.type === 'dash')) return 0;
  if (typeof raw === 'object' && raw.type === 'check') return -1;
  const str = String(raw).trim().toLowerCase();
  if (!str || str === 'none' || str === '0') return 0;
  if (str.includes('unlimited') || str === '-1') return -1;
  const numMatch = str.match(/[\d.]+/);
  if (!numMatch) return 0;
  const val = parseFloat(numMatch[0]);
  if (Number.isNaN(val)) return 0;
  if (str.includes('gb')) return Math.round(val * 1024 * 1024 * 1024);
  if (str.includes('kb')) return Math.round(val * 1024);
  return Math.round(val * 1024 * 1024);
};

const isMatrixEnabled = (val) => {
  if (!val) return false;
  if (typeof val === 'object') return val.type === 'check';
  const s = String(val).trim().toLowerCase();
  return Boolean(s && s !== 'none' && s !== 'false' && s !== '0' && s !== '-');
};

export const get3dPlanAccess = (entitlements) => {
  const isLoaded = Boolean(entitlements?.isLoaded);
  const planName = entitlements?.planName || 'Bronze';
  const isBlocked = Boolean(entitlements?.isBlocked || entitlements?.isExpired || entitlements?.isAccountBlocked);

  // Fail-open before entitlements finish initial load; fail-closed once loaded & blocked
  if (!isLoaded) {
    return {
      isLoaded: false,
      planName,
      max3dModels: -1,
      maxFreePresets: -1,
      maxUploadSizeBytes: -1,
      canUploadModels: true,
      materialMode: 'full',
      canCustomizeMaterial: true,
      canUploadCustomTexture: true,
      canEditLighting: true,
      canUseRealisticShadows: true,
      exportMode: 'full',
      canExportRender: true,
      canExportModel: true,
      canUseArPlacement: true,
      canCustomizeArRotationZoom: true,
      canUseInteractiveArHotspots: true,
      canUseArRealTimeShadow: true,
      canUseArOcclusion: true
    };
  }

  if (isBlocked) {
    return {
      isLoaded: true,
      planName,
      max3dModels: 0,
      maxFreePresets: 0,
      maxUploadSizeBytes: 0,
      canUploadModels: false,
      materialMode: 'none',
      canCustomizeMaterial: false,
      canUploadCustomTexture: false,
      canEditLighting: false,
      canUseRealisticShadows: false,
      exportMode: 'none',
      canExportRender: false,
      canExportModel: false,
      canUseArPlacement: false,
      canCustomizeArRotationZoom: false,
      canUseInteractiveArHotspots: false,
      canUseArRealTimeShadow: false,
      canUseArOcclusion: false
    };
  }

  const limits = entitlements?.limits || {};
  const cv = entitlements?.comparisonValues || {};

  const max3dModels = parseMax3dModels(limits.max3dModels ?? cv.num3dModelUploads);
  const maxUploadSizeBytes = parse3dUploadSizeBytes(cv.modelUploadSize);
  const canUploadModels = max3dModels !== 0 && maxUploadSizeBytes !== 0;

  // Material Customization: dash -> 'none', 'Plan-based' -> 'plan-based', check -> 'full'
  const matVal = cv.materialCustomization3d;
  let materialMode = 'none';
  if (matVal && typeof matVal === 'object' && matVal.type === 'check') {
    materialMode = 'full';
  } else if (typeof matVal === 'string' && matVal.trim() && matVal.trim().toLowerCase() !== 'none') {
    materialMode = 'plan-based';
  }

  // Export Mode: dash -> 'none', 'Render export only' -> 'render-only', check -> 'full'
  const expVal = cv.modelRenderExport;
  let exportMode = 'none';
  if (expVal && typeof expVal === 'object' && expVal.type === 'check') {
    exportMode = 'full';
  } else if (typeof expVal === 'string') {
    const low = expVal.trim().toLowerCase();
    if (low.includes('render')) exportMode = 'render-only';
    else if (low && low !== 'none') exportMode = 'full';
  }

  return {
    isLoaded: true,
    planName,
    max3dModels,
    maxFreePresets: max3dModels === 0 ? 1 : -1,
    maxUploadSizeBytes,
    canUploadModels,
    materialMode,
    canCustomizeMaterial: materialMode !== 'none',
    canUploadCustomTexture: isMatrixEnabled(cv.customTextureUpload),
    canEditLighting: isMatrixEnabled(cv.lightingEnvironment),
    canUseRealisticShadows: isMatrixEnabled(cv.realisticShadowRendering),
    exportMode,
    canExportRender: exportMode === 'render-only' || exportMode === 'full',
    canExportModel: exportMode === 'full',
    canUseArPlacement: isMatrixEnabled(cv.qrArAccess),
    canCustomizeArRotationZoom: isMatrixEnabled(cv.rotationZoomAr),
    canUseInteractiveArHotspots: isMatrixEnabled(cv.interactiveArHotspots),
    canUseArRealTimeShadow: isMatrixEnabled(cv.realTimeShadow),
    canUseArOcclusion: isMatrixEnabled(cv.arOcclusion)
  };
};

/**
 * Handles 3D file upload size limit exceeded consistently across all 3D upload pages.
 * On the highest tier (Diamond / Enterprise / Custom), invokes `showLimitMessage` with
 * the file-size limit message instead of prompting to upgrade to a lower/non-existent plan.
 */
export const handle3dUploadSizeExceeded = (plan3d, fileSizeBytes = 0, showLimitMessage) => {
  const maxMb = Math.round((plan3d?.maxUploadSizeBytes || 0) / (1024 * 1024));
  const planName = String(plan3d?.planName || 'Free');
  const lower = planName.toLowerCase();
  const isDiamondOrHigher = lower.includes('diamond') || lower.includes('enterprise') || lower.includes('custom');
  const isGold = lower.includes('gold');
  const fileMbText = fileSizeBytes > 0 ? ` (${(fileSizeBytes / (1024 * 1024)).toFixed(1)} MB)` : '';

  if (isDiamondOrHigher) {
    const msg = `File${fileMbText} exceeds the maximum upload limit of ${maxMb} MB for the ${planName} plan.`;
    if (typeof showLimitMessage === 'function') {
      showLimitMessage(msg);
    }
    return;
  }

  const nextPlan = isGold ? 'Diamond' : 'Gold';
  window.dispatchEvent(
    new CustomEvent('entitlement-upgrade-prompt', {
      detail: {
        featureLabel: '3D Upload Size Limit',
        requiredPlan: nextPlan,
        message: `This file${fileMbText} exceeds your ${planName} plan upload limit of ${maxMb} MB. Upgrade to ${nextPlan} for larger 3D models.`,
      },
    })
  );
};
