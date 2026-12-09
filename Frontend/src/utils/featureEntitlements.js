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

const isPublishEnabled = (val) => {
  if (val === undefined || val === null) return undefined;
  if (typeof val === 'boolean') return val;
  if (typeof val === 'object') return val.type === 'check';
  const s = String(val).trim().toLowerCase();
  if (!s || s === 'none' || s === 'false' || s === '0' || s === '-' || s.includes('no publishing') || s.includes('design only')) {
    return false;
  }
  return true;
};

const parseFileConversionAccess = (val) => {
  if (val === undefined || val === null) return { canConvertWord: true, canConvertPpt: true };
  if (typeof val === 'object') {
    const allowed = val.type === 'check';
    return { canConvertWord: allowed, canConvertPpt: allowed };
  }
  const s = String(val).trim().toLowerCase();
  if (!s || s === 'none' || s === '-' || s === 'pdf only') {
    return { canConvertWord: false, canConvertPpt: false };
  }
  const hasAll = s.includes('all') || s.includes('unlimited');
  const canConvertWord = hasAll || s.includes('word') || s.includes('doc');
  const canConvertPpt = hasAll || s.includes('powerpoint') || s.includes('ppt');
  return { canConvertWord, canConvertPpt };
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
      canConvertWord: true,
      canConvertPpt: true,
      canBatchConvert: true,
      canUseAutoLinkDetection: true,
      canPublishFlipbooks: true,
      canPublishFromScratch: true,
    };
  }

  if (isBlocked) {
    return {
      isLoaded: true,
      planName,
      canUseSelectedTextTranslation: false,
      canUseEntireBookTranslation: false,
      canUseLeadGeneration: false,
      canConvertWord: false,
      canConvertPpt: false,
      canBatchConvert: false,
      canUseAutoLinkDetection: false,
      canPublishFlipbooks: false,
      canPublishFromScratch: false,
    };
  }

  const cv = entitlements?.comparisonValues || {};
  const features = entitlements?.features || {};

  const selectedTextVal = isMatrixEnabled(cv.selectedTextTranslation);
  const entireBookVal = isMatrixEnabled(cv.translateAllPages ?? cv.entireBookTranslation);
  const leadGenVal = isMatrixEnabled(cv.leadsfromcustomer ?? cv.leadCaptureForms);
  const batchVal = isMatrixEnabled(cv.batchFlipbookCreation);
  const autoLinkVal = isMatrixEnabled(cv.autoLinkDetection);
  const publishVal = isPublishEnabled(cv.previewPublishing);
  const scratchVal = isPublishEnabled(cv.createFromScratch);
  const { canConvertWord, canConvertPpt } = parseFileConversionAccess(cv.fileConversion);

  return {
    isLoaded: true,
    planName,
    canUseSelectedTextTranslation:
      selectedTextVal !== undefined ? selectedTextVal : Boolean(features.languageOptions),
    canUseEntireBookTranslation:
      entireBookVal !== undefined ? entireBookVal : Boolean(features.languageOptions),
    canUseLeadGeneration:
      leadGenVal !== undefined ? leadGenVal : Boolean(features.leadForm),
    canConvertWord,
    canConvertPpt,
    canBatchConvert:
      batchVal !== undefined ? batchVal : Boolean(features.batchConvert),
    canUseAutoLinkDetection:
      autoLinkVal !== undefined ? autoLinkVal : Boolean(features.autoLinkDetection),
    canPublishFlipbooks:
      publishVal !== undefined ? publishVal : Boolean(features.publishingSupport),
    canPublishFromScratch:
      scratchVal !== undefined ? scratchVal : Boolean(features.publishingSupport),
  };
};
