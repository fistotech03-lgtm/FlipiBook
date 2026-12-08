/**
 * Parses plan entitlements for AI Language Translation and Lead Generation
 * directly from live server entitlements (comparisonValues + features).
 */

const isMatrixEnabled = (val) => {
  if (val === undefined || val === null) return undefined;
  if (typeof val === 'boolean') return val;
  if (typeof val === 'object') return val.type === 'check';
  const s = String(val).trim().toLowerCase();
  if (!s || s === 'none' || s === 'false' || s === '0' || s === '-') return false;
  return true;
};

export const getFeaturePlanAccess = (entitlements) => {
  const isLoaded = Boolean(entitlements?.isLoaded);
  const planName = entitlements?.planName || 'Bronze';
  const isBlocked = Boolean(
    entitlements?.isBlocked || entitlements?.isExpired || entitlements?.isAccountBlocked
  );

  // Fail-open while entitlements are still loading; fail-closed if blocked/expired
  if (!isLoaded) {
    return {
      isLoaded: false,
      planName,
      canUseSelectedTextTranslation: true,
      canUseEntireBookTranslation: true,
      canUseLeadGeneration: true,
    };
  }

  if (isBlocked) {
    return {
      isLoaded: true,
      planName,
      canUseSelectedTextTranslation: false,
      canUseEntireBookTranslation: false,
      canUseLeadGeneration: false,
    };
  }

  const cv = entitlements?.comparisonValues || {};
  const features = entitlements?.features || {};

  const selectedTextVal = isMatrixEnabled(cv.selectedTextTranslation);
  const entireBookVal = isMatrixEnabled(cv.translateAllPages ?? cv.entireBookTranslation);
  const leadGenVal = isMatrixEnabled(cv.leadsfromcustomer ?? cv.leadCaptureForms);

  return {
    isLoaded: true,
    planName,
    canUseSelectedTextTranslation:
      selectedTextVal !== undefined ? selectedTextVal : Boolean(features.languageOptions),
    canUseEntireBookTranslation:
      entireBookVal !== undefined ? entireBookVal : Boolean(features.languageOptions),
    canUseLeadGeneration:
      leadGenVal !== undefined ? leadGenVal : Boolean(features.leadForm),
  };
};
