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

const parseShelfTemplatesLimit = (val) => {
  if (val === undefined || val === null || val === '') return -1;
  if (typeof val === 'object') return val.type === 'check' ? -1 : 1;
  const s = String(val).trim().toLowerCase();
  if (!s || s === 'none' || s === '-' || s === 'default') return 1;
  if (s.includes('all') || s.includes('unlimited') || s === '-1') return -1;
  const matches = s.match(/\d+/g);
  return matches && matches.length > 0 ? Number(matches[matches.length - 1]) : 1;
};

const parseBookPlaceholdersLimit = (val, planName) => {
  if (val === undefined || val === null || val === '') return -1;
  if (typeof val === 'object') return val.type === 'check' ? -1 : 4;
  const s = String(val).trim().toLowerCase();
  if (!s || s === 'none' || s === '-' || s === 'default') return 4;
  if (s.includes('unlimited') || s === '-1') return -1;
  if (s.includes('plan-based') || s.includes('plan based')) {
    return String(planName || '').toLowerCase().includes('gold') ? 16 : 8;
  }
  const matches = s.match(/\d+/g);
  return matches && matches.length > 0 ? Number(matches[matches.length - 1]) : 4;
};

export const shuffleArray = (items) => {
  if (!Array.isArray(items)) return [];
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
};

export const getPlanTierRank = (tier) => {
  const s = String(tier || 'Free').trim().toLowerCase();
  if (s.includes('diamond')) return 3;
  if (s.includes('gold')) return 2;
  if (s.includes('silver')) return 1;
  return 0;
};

const parseMaxTemplatesLimit = (val) => {
  if (val === undefined || val === null || val === '') return -1;
  if (typeof val === 'object') return val.type === 'check' ? -1 : 5;
  const s = String(val).trim().toLowerCase();
  if (!s || s === 'none' || s === '-') return 5;
  if (s.includes('unlimited') || s === '-1') return -1;
  const matches = s.match(/\d+/g);
  return matches && matches.length > 0 ? Number(matches[matches.length - 1]) : 5;
};

const parsePdfExportTier = (val) => {
  if (val === undefined || val === null || val === '') return '2k-4k';
  if (typeof val === 'object') return val.type === 'check' ? '2k-4k' : 'none';
  const s = String(val).trim().toLowerCase();
  if (!s || s === 'none' || s === '-' || s === 'false' || s === '0') return 'none';
  if (s.includes('4k') || s.includes('2k') || s.includes('ultra') || s.includes('unlimited')) return '2k-4k';
  if (s.includes('1080')) return '1080p';
  if (s.includes('720')) return '720p';
  return '720p';
};

const parseMultimediaAccess = (val) => {
  if (val === undefined || val === null) return { canUseIconsAndGifs: true, canUseVideosAndAudio: true };
  if (typeof val === 'object') {
    const full = val.type === 'check';
    return { canUseIconsAndGifs: full, canUseVideosAndAudio: full };
  }
  const s = String(val).trim().toLowerCase();
  if (!s || s === 'none' || s === '-' || s === 'images only') {
    return { canUseIconsAndGifs: false, canUseVideosAndAudio: false };
  }
  if (s.includes('gif') || s.includes('icon')) {
    return { canUseIconsAndGifs: true, canUseVideosAndAudio: s.includes('video') };
  }
  return { canUseIconsAndGifs: true, canUseVideosAndAudio: true };
};

const parseTieredMode = (val, defaultLabel = 'default', midLabel = 'plan-based') => {
  if (val === undefined || val === null) return 'full';
  if (typeof val === 'object') return val.type === 'check' ? 'full' : 'none';
  const s = String(val).trim().toLowerCase();
  if (!s || s === 'none' || s === '-' || s === 'false' || s === '0') return 'none';
  if (s.includes('full') || s.includes('all') || s.includes('unlimited') || s === 'true') return 'full';
  if (s.includes(defaultLabel)) return 'default';
  if (s.includes(midLabel) || s.includes('custom')) return 'plan-based';
  return 'full';
};

const parseMaxSlideshows = (val) => {
  if (val === undefined || val === null) return -1;
  if (typeof val === 'object') return val.type === 'check' ? -1 : 0;
  const s = String(val).trim().toLowerCase();
  if (!s || s === 'none' || s === '-' || s === 'false' || s === '0') return 0;
  if (s.includes('unlimited') || s === '-1') return -1;
  const m = s.match(/\d+/g);
  return m && m.length > 0 ? Number(m[m.length - 1]) : -1;
};

const parseSharingMode = (val) => {
  if (val === undefined || val === null) return 'full';
  if (typeof val === 'object') return val.type === 'check' ? 'full' : 'none';
  const s = String(val).trim().toLowerCase();
  if (!s || s === 'none' || s === '-' || s === 'false' || s === '0') return 'none';
  if (s.includes('qr') || s.includes('full') || s.includes('all') || s === 'true') return 'full';
  if (s.includes('direct') || s.includes('link')) return 'direct-link';
  return 'full';
};

const parseThemesAndAnimationMode = (val, planName) => {
  if (val === undefined || val === null) return 'full';
  if (typeof val === 'object') return val.type === 'check' ? 'full' : 'default';
  const s = String(val).trim().toLowerCase();
  if (!s || s === 'none' || s === '-' || s === 'false' || s === '0' || s.includes('default')) return 'default';
  if (s.includes('full') || s.includes('all') || s.includes('unlimited') || s === 'true') return 'full';
  if (s.includes('plan-based') || s.includes('plan based')) {
    return String(planName || '').toLowerCase().includes('gold') ? 'gold' : 'silver';
  }
  return 'full';
};

const parseMaxLeadFields = (val) => {
  if (val === undefined || val === null) return -1;
  if (typeof val === 'object') return val.type === 'check' ? -1 : 0;
  const s = String(val).trim().toLowerCase();
  if (!s || s === 'none' || s === '-' || s === 'false' || s === '0') return 0;
  if (s.includes('unlimited') || s === '-1' || s === 'true' || s === 'full' || s === 'all') return -1;
  const m = s.match(/\d+/g);
  return m && m.length > 0 ? Number(m[m.length - 1]) : -1;
};

const parseMaxLayoutsLimit = (val) => {
  if (val === undefined || val === null || val === '') return -1;
  if (typeof val === 'object') return val.type === 'check' ? -1 : 1;
  const s = String(val).trim().toLowerCase();
  if (!s || s === 'none' || s === '-' || s === 'false' || s === '0' || s.includes('default')) return 1;
  if (s.includes('all') || s.includes('unlimited') || s === '-1' || s === 'true') return -1;
  const m = s.match(/\d+/g);
  return m && m.length > 0 ? Number(m[m.length - 1]) : 1;
};

const parseLeadDataExportMode = (val) => {
  if (val === undefined || val === null) return 'full';
  if (typeof val === 'object') return val.type === 'check' ? 'full' : 'none';
  const s = String(val).trim().toLowerCase();
  if (!s || s === 'none' || s === '-' || s === 'false' || s === '0') return 'none';
  if (s.includes('view') && (s.includes('export') || s.includes('download'))) return 'export';
  if (s.includes('view only') || s === 'view') return 'view';
  return 'full';
};

const parseTrackingMode = (val) => {
  if (val === undefined || val === null) return 'full';
  if (typeof val === 'object') return val.type === 'check' ? 'full' : 'none';
  const s = String(val).trim().toLowerCase();
  if (!s || s === 'none' || s === '-' || s === 'false' || s === '0') return 'none';
  if (s.includes('geo') && !s.includes('device')) return 'geo';
  return 'full';
};

const parseVisibilityMode = (val) => {
  if (val === undefined || val === null) return 'all';
  if (typeof val === 'object') return val.type === 'check' ? 'all' : 'none';
  const s = String(val).trim().toLowerCase();
  if (!s || s === 'none' || s === '-' || s === 'false' || s === '0') return 'none';
  if (s.includes('public') && s.includes('private') && !s.includes('protected')) return 'public-private';
  return 'all';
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
      canShareShelf: true,
      maxShelfTemplates: -1,
      canCustomizeShelfPresets: true,
      maxBookPlaceholders: -1,
      userPlanRank: 3,
      maxAvailableTemplates: -1,
      canAccessTemplateTier: () => true,
      pdfExportTier: '2k-4k',
      canUseIconsAndGifs: true,
      canUseVideosAndAudio: true,
      canEmbedMediaUrl: true,
      gridMaskingMode: 'full',
      buttonsMode: 'full',
      typographyMode: 'full',
      canUseAudioElements: true,
      tablesMode: 'full',
      maxSlideshows: -1,
      qrCodeMode: 'full',
      hotspotsMode: 'full',
      popupTemplatesMode: 'full',
      animationsMode: 'full',
      canCustomizeLogo: true,
      canUseCustomWatermarkPages: true,
      canRemoveLayoutWatermark: true,
      sharingMode: 'full',
      themesAndAnimationMode: 'full',
      maxLayouts: -1,
      maxLeadFields: -1,
      canViewTotalViews: true,
      canViewAvgTimePerPage: true,
      canUseLeadCaptureForms: true,
      leadDataExportMode: 'full',
      trackingMode: 'full',
      visibilityMode: 'all',
      canUseImageGalleryPopups: true,
      canUsePageFlipEffects: true,
      canCustomizeEditorControls: true,
      getElementLockInfo: () => ({ isLocked: false }),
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
      canShareShelf: false,
      maxShelfTemplates: 1,
      canCustomizeShelfPresets: false,
      maxBookPlaceholders: 0,
      userPlanRank: 0,
      maxAvailableTemplates: 5,
      canAccessTemplateTier: (tier) => getPlanTierRank(tier) === 0,
      pdfExportTier: 'none',
      canUseIconsAndGifs: false,
      canUseVideosAndAudio: false,
      canEmbedMediaUrl: false,
      gridMaskingMode: 'default',
      buttonsMode: 'default',
      typographyMode: 'default',
      canUseAudioElements: false,
      tablesMode: 'default',
      maxSlideshows: 0,
      qrCodeMode: 'none',
      hotspotsMode: 'none',
      popupTemplatesMode: 'none',
      animationsMode: 'none',
      canCustomizeLogo: false,
      canUseCustomWatermarkPages: false,
      canRemoveLayoutWatermark: false,
      sharingMode: 'none',
      themesAndAnimationMode: 'default',
      maxLayouts: 1,
      maxLeadFields: 0,
      canViewTotalViews: false,
      canViewAvgTimePerPage: false,
      canUseLeadCaptureForms: false,
      leadDataExportMode: 'none',
      trackingMode: 'none',
      visibilityMode: 'none',
      canUseImageGalleryPopups: false,
      canUsePageFlipEffects: false,
      canCustomizeEditorControls: false,
      getElementLockInfo: () => ({
        isLocked: true,
        requiredPlan: 'Silver',
        featureLabel: 'Interactive Editor & Multimedia',
        message: 'Your subscription is inactive. Please upgrade or renew to use this element.',
      }),
    };
  }

  const cv = entitlements?.comparisonValues || {};
  const features = entitlements?.features || {};
  const limits = entitlements?.limits || {};
  const userPlanRank = getPlanTierRank(planName);

  const selectedTextVal = isMatrixEnabled(cv.selectedTextTranslation);
  const entireBookVal = isMatrixEnabled(cv.translateAllPages ?? cv.entireBookTranslation);
  const leadGenVal = isMatrixEnabled(cv.leadsfromcustomer ?? cv.leadCaptureForms);
  const batchVal = isMatrixEnabled(cv.batchFlipbookCreation);
  const autoLinkVal = isMatrixEnabled(cv.autoLinkDetection);
  const publishVal = isPublishEnabled(cv.previewPublishing);
  const scratchVal = isPublishEnabled(cv.createFromScratch);
  const shareShelfVal = isMatrixEnabled(cv.sharedShelf);
  const customShelfPresetsVal = isMatrixEnabled(cv.customizableShelfPresets);
  const { canConvertWord, canConvertPpt } = parseFileConversionAccess(cv.fileConversion);
  const { canUseIconsAndGifs, canUseVideosAndAudio } = parseMultimediaAccess(cv.multimediaElements);
  const embedUrlVal = isMatrixEnabled(cv.urlMediaEmbed);
  const canEmbedMediaUrl = embedUrlVal !== undefined ? embedUrlVal : Boolean(features.urlMediaEmbed);
  const gridMaskingMode = parseTieredMode(cv.gridMasking);
  const buttonsMode = parseTieredMode(cv.buttons);
  const typographyMode = parseTieredMode(cv.typographyTitles);
  const audioElVal = isMatrixEnabled(cv.audioElements);
  const canUseAudioElements = audioElVal !== undefined ? audioElVal : true;
  const tablesMode = parseTieredMode(cv.tables);
  const maxSlideshows = parseMaxSlideshows(cv.slideshow);
  const qrCodeMode = parseTieredMode(cv.qrCode);
  const hotspotsMode = parseTieredMode(cv.intractionhotsports);
  const popupTemplatesMode = parseTieredMode(cv.customPopupTemplates);
  const animationsMode = parseTieredMode(cv.animations);
  const customLogoVal = isMatrixEnabled(cv.customLogo);
  const canCustomizeLogo = customLogoVal !== undefined ? customLogoVal : Boolean(features.customBranding);
  const customWatermarkPagesVal = isMatrixEnabled(cv.customWatermarkPages);
  const canUseCustomWatermarkPages = customWatermarkPagesVal !== undefined ? customWatermarkPagesVal : userPlanRank >= 2;
  const removeLayoutWatermarkVal = isMatrixEnabled(cv.removeLayoutWatermark);
  const canRemoveLayoutWatermark = removeLayoutWatermarkVal !== undefined ? removeLayoutWatermarkVal : Boolean(features.removeWatermark);
  const sharingMode = cv.sharingOptions !== undefined ? parseSharingMode(cv.sharingOptions) : (userPlanRank >= 3 ? 'full' : userPlanRank >= 1 ? 'direct-link' : 'none');
  const themesAndAnimationMode = parseThemesAndAnimationMode(cv.themesandanimation, planName);
  const maxLayouts = cv.layoutDesign !== undefined
    ? parseMaxLayoutsLimit(cv.layoutDesign)
    : (userPlanRank >= 3 ? -1 : userPlanRank === 2 ? 5 : userPlanRank === 1 ? 3 : 1);
  const maxLeadFields = cv.customLeadForms !== undefined
    ? parseMaxLeadFields(cv.customLeadForms)
    : (userPlanRank >= 2 ? -1 : userPlanRank === 1 ? 6 : 0);
  const imageGalleryVal = isMatrixEnabled(cv.imageGalleryPopups);
  const canUseImageGalleryPopups = imageGalleryVal !== undefined ? imageGalleryVal : true;
  const pageFlipVal = isMatrixEnabled(cv.pageFlipEffects);
  const canUsePageFlipEffects = pageFlipVal !== undefined ? pageFlipVal : true;
  const editorControlsVal = isMatrixEnabled(cv.editorControls);
  const canCustomizeEditorControls = editorControlsVal !== undefined ? editorControlsVal : true;
  const totalViewsVal = isMatrixEnabled(cv.totalViews);
  const canViewTotalViews = totalViewsVal !== undefined ? totalViewsVal : Boolean(features.analytics);
  const avgTimeVal = isMatrixEnabled(cv.avgTimePerPage);
  const canViewAvgTimePerPage = avgTimeVal !== undefined ? avgTimeVal : Boolean(features.analytics);
  const leadFormsVal = isMatrixEnabled(cv.leadCaptureForms ?? cv.leadsfromcustomer);
  const canUseLeadCaptureForms = leadFormsVal !== undefined ? leadFormsVal : Boolean(features.leadForm);
  const leadDataExportMode = cv.leadDataExport !== undefined
    ? parseLeadDataExportMode(cv.leadDataExport)
    : (userPlanRank >= 3 ? 'full' : userPlanRank === 2 ? 'export' : userPlanRank === 1 ? 'view' : 'none');
  const trackingMode = cv.geolocationDeviceTracking !== undefined
    ? parseTrackingMode(cv.geolocationDeviceTracking)
    : (userPlanRank >= 3 ? 'full' : userPlanRank === 2 ? 'geo' : 'none');
  const visibilityMode = cv.visiblity !== undefined
    ? parseVisibilityMode(cv.visiblity)
    : (userPlanRank >= 2 ? 'all' : userPlanRank === 1 ? 'public-private' : 'none');

  const getElementLockInfo = (item, idx = 0) => {
    const cat = item?.category;
    if (cat === 'embeds' && !canEmbedMediaUrl) {
      return {
        isLocked: true,
        requiredPlan: 'Gold',
        featureLabel: 'Embed Image, Video, and Audio URL',
        message: `3rd-Party & URL embeds are included on Gold and Diamond plans (current plan: ${planName}).`,
      };
    }
    if (cat === 'audio' && !canUseAudioElements) {
      return {
        isLocked: true,
        requiredPlan: 'Silver',
        featureLabel: 'Audio Elements',
        message: `Audio Elements are included on Silver and above (current plan: ${planName}).`,
      };
    }
    if (cat === 'slideshow') {
      if (maxSlideshows === 0) {
        return {
          isLocked: true,
          requiredPlan: 'Silver',
          featureLabel: 'Slideshow',
          message: `Slideshow elements are included on Silver and above (current plan: ${planName}).`,
        };
      }
      if (maxSlideshows > 0 && idx >= 1) {
        return {
          isLocked: true,
          requiredPlan: 'Gold',
          featureLabel: 'Advanced Slideshow Effects',
          message: `Advanced slideshow effects are included on Gold and Diamond plans (current plan: ${planName}).`,
        };
      }
    }
    if (cat === 'qr-code') {
      if (qrCodeMode === 'none') {
        return {
          isLocked: true,
          requiredPlan: 'Gold',
          featureLabel: 'QR Code',
          message: `QR Code elements are included on Gold and Diamond plans (current plan: ${planName}).`,
        };
      }
      if (qrCodeMode === 'plan-based' && idx >= 3) {
        return {
          isLocked: true,
          requiredPlan: 'Diamond',
          featureLabel: 'QR Code',
          message: `Premium QR Code frames are included on the Diamond plan (current plan: ${planName}).`,
        };
      }
    }
    if (cat === 'masking') {
      if (gridMaskingMode === 'default' && idx >= 6) {
        return {
          isLocked: true,
          requiredPlan: 'Silver',
          featureLabel: 'Grid Masking',
          message: `Expanded Grid Masking presets are included on Silver and above (current plan: ${planName}).`,
        };
      }
      if (gridMaskingMode === 'plan-based' && idx >= 20) {
        return {
          isLocked: true,
          requiredPlan: 'Diamond',
          featureLabel: 'Grid Masking',
          message: `Full Grid Masking library is included on the Diamond plan (current plan: ${planName}).`,
        };
      }
    }
    if (cat === 'buttons' && buttonsMode === 'default' && idx >= 4) {
      return {
        isLocked: true,
        requiredPlan: 'Silver',
        featureLabel: 'Buttons',
        message: `All interactive button styles are included on Silver and above (current plan: ${planName}).`,
      };
    }
    if (cat === 'text') {
      if (typographyMode === 'default' && idx >= 6) {
        return {
          isLocked: true,
          requiredPlan: 'Silver',
          featureLabel: 'Typography & Titles',
          message: `Custom typography & titles are included on Silver and above (current plan: ${planName}).`,
        };
      }
      if (typographyMode === 'plan-based' && idx >= 18) {
        return {
          isLocked: true,
          requiredPlan: 'Diamond',
          featureLabel: 'Typography & Titles',
          message: `The full Typography & Titles library is included on the Diamond plan (current plan: ${planName}).`,
        };
      }
    }
    if (cat === 'tables' && tablesMode === 'default' && idx >= 2) {
      return {
        isLocked: true,
        requiredPlan: 'Silver',
        featureLabel: 'Tables',
        message: `All table presets are included on Silver and above (current plan: ${planName}).`,
      };
    }
    return { isLocked: false };
  };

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
    canShareShelf:
      shareShelfVal !== undefined ? shareShelfVal : false,
    maxShelfTemplates: parseShelfTemplatesLimit(cv.numShelfTemplates),
    canCustomizeShelfPresets:
      customShelfPresetsVal !== undefined ? customShelfPresetsVal : false,
    maxBookPlaceholders: parseBookPlaceholdersLimit(cv.numBookPlaceholders, planName),
    userPlanRank,
    maxAvailableTemplates: parseMaxTemplatesLimit(limits.maxTemplates ?? cv.availableTemplates),
    canAccessTemplateTier: (tier) => userPlanRank >= getPlanTierRank(tier),
    pdfExportTier: parsePdfExportTier(limits.pdfExportQuality ?? cv.highQualityPdfExport),
    canUseIconsAndGifs,
    canUseVideosAndAudio,
    canEmbedMediaUrl,
    gridMaskingMode,
    buttonsMode,
    typographyMode,
    canUseAudioElements,
    tablesMode,
    maxSlideshows,
    qrCodeMode,
    hotspotsMode,
    popupTemplatesMode,
    animationsMode,
    canCustomizeLogo,
    canUseCustomWatermarkPages,
    canRemoveLayoutWatermark,
    sharingMode,
    themesAndAnimationMode,
    maxLayouts,
    maxLeadFields,
    canViewTotalViews,
    canViewAvgTimePerPage,
    canUseLeadCaptureForms,
    leadDataExportMode,
    trackingMode,
    visibilityMode,
    canUseImageGalleryPopups,
    canUsePageFlipEffects,
    canCustomizeEditorControls,
    getElementLockInfo,
  };
};

/**
 * Returns true if automatic PDF link detection (`autoLinkDetection`) is enabled
 * for the active subscription / admin pricing matrix.
 */
export const canAutoDetectPdfLinks = (entitlements) =>
  Boolean(getFeaturePlanAccess(entitlements)?.canUseAutoLinkDetection);
