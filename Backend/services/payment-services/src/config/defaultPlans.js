const MB = 1024 * 1024;
const GB = 1024 * 1024 * 1024;
const TB = 1024 * GB;

const CHECK = { type: 'check' };
const DASH = { type: 'dash' };

const CURRENT_PLAN_SCHEMA_VERSION = 16;

// Row-wise comparison table: values = [Bronze, Silver, Gold, Diamond]
const COMPARISON_SECTIONS_SCHEMA = [
  {
    title: 'General & Storage',
    rows: [
      { key: 'MediaGallery', label: 'Media Gallery', values: ['100 MB', '500 MB', '1 GB', '5 GB'] },
      { key: 'bookAssets', label: 'Book Assets', values: ['100 MB', '5 GB', '25 GB', '70 GB'] },
      { key: 'numFlipbooks', label: 'Number of Flipbooks', values: ['1', '5', '25', '50'] },
      { key: 'maxPagesPerBook', label: 'Maximum Pages per Flipbook', values: ['12 pages', '40–60 pages', '100–150 pages', 'Unlimited'] },
      { key: 'numDevices', label: 'Number of Devices', values: ['1', '2', '2', '5'] }
    ]
  },
  {
    title: '3D Editor Studio',
    rows: [
      { key: 'num3dModelUploads', label: 'Number of 3D Model Uploads', values: ['Default presets', '3 models', '10 models', '25 models'] },
      { key: 'modelUploadSize', label: 'Upload Size limit', values: [DASH, '20 MB', '100 MB', '200 MB'] },
      { key: 'materialCustomization3d', label: '3D Material Customization', values: [DASH, 'Plan-based', 'Plan-based', CHECK] },
      { key: 'customTextureUpload', label: 'Custom Texture Upload', values: [DASH, DASH, CHECK, CHECK] },
      { key: 'lightingEnvironment', label: 'Lighting and Environment Settings', values: [DASH, DASH, CHECK, CHECK] },
      { key: 'realisticShadowRendering', label: 'Realistic Shadow Rendering', values: [DASH, DASH, CHECK, CHECK] },
      { key: 'modelRenderExport', label: '3D Model and Render Export and Save (PNG, JPG, PDF, GLB, GIF)', values: [DASH, DASH, 'Render export only', CHECK] }
    ]
  },
  {
    title: 'Augmented Reality (AR)',
    rows: [
      { key: 'qrArAccess', label: 'AR-3D Model Placement', values: [DASH, DASH, DASH, CHECK] },
      { key: 'rotationZoomAr', label: '3D Rotation and Zoom Customization', values: [DASH, DASH, DASH, CHECK] },
      { key: 'interactiveArHotspots', label: 'Interactive AR Hotspots', values: [DASH, DASH, DASH, CHECK] },
      { key: 'realTimeShadow', label: 'Real-Time Shadow', values: [DASH, DASH, DASH, CHECK] },
      { key: 'arOcclusion', label: 'AR Occlusion (Compatible Mobile Devices Only)', values: [DASH, DASH, DASH, CHECK] }
    ]
  },
  {
    title: 'AI Language Translation',
    rows: [
      { key: 'selectedTextTranslation', label: 'Selected Text Translation', values: [DASH, CHECK, CHECK, CHECK] },
      { key: 'translateAllPages', label: 'Entire Book Translation', values: [DASH, DASH, CHECK, CHECK] }
    ]
  },
  {
    title: 'Lead Generation',
    rows: [
      { key: 'leadsfromcustomer', label: 'Leads from Customers', values: [DASH, CHECK, CHECK, CHECK] }
    ]
  },
  {
    title: 'My Shelf - Digital Bookshelf',
    rows: [
      { key: 'sharedShelf', label: 'Shelf Share', values: [DASH, CHECK, CHECK, CHECK] },
      { key: 'numShelfTemplates', label: 'Number of Shelf Templates', values: ['Default', '2', '4', 'All templates'] },
      { key: 'customizableShelfPresets', label: 'Customizable shelf presets', values: [DASH, DASH, CHECK, CHECK] },
      { key: 'numBookPlaceholders', label: 'Number of Book placeholders in Templates', values: ['Default', 'Plan-based', 'Plan-based', 'Unlimited'] }
    ]
  },
  {
    title: 'Book Creation & Publishing',
    rows: [
      { key: 'fileConversion', label: 'PDF, Word, and PowerPoint File Conversion', values: ['PDF only', 'PDF & Word', 'All formats', 'All formats'] },
      { key: 'batchFlipbookCreation', label: 'Multiple File convert to flipbook', values: [DASH, DASH, CHECK, CHECK] },
      { key: 'autoLinkDetection', label: 'Automatic Link Detection in PDF Files', values: [DASH, CHECK, CHECK, CHECK] },
      { key: 'previewPublishing', label: 'Preview and Publish Flipbooks', values: ['Design only (no publishing)', CHECK, CHECK, CHECK] },
      { key: 'createFromScratch', label: 'Create Flipbooks from Scratch', values: ['Design only (no publishing)', CHECK, CHECK, CHECK] }
    ]
  },
  {
    title: 'Flipibook Template',
    rows: [
      { key: 'highQualityPdfExport', label: 'High-Quality Export (JPG, PNG, WEBP, PDF and SVG)', values: [DASH, '720p', '1080p', '2K–4K'] },
      { key: 'availableTemplates', label: 'Number of Available Templates', values: ['5', '30+', '50+', '100+'] }
    ]
  },
  {
    title: 'Interactive Editor & Multimedia',
    rows: [
      { key: 'multimediaElements', label: 'Multimedia Assets (Videos, Images, GIFs, Icons, Audio)', values: ['Images only', 'Images, GIFs & icons', CHECK, CHECK] },
      { key: 'urlMediaEmbed', label: 'Embed Image, Video, and Audio URL', values: [DASH, DASH, CHECK, CHECK] },
      { key: 'shapes', label: 'Shapes', values: [CHECK, CHECK, CHECK, CHECK] },
      { key: 'gridMasking', label: 'Grid Masking', values: ['Default', 'Plan-based', 'Plan-based', CHECK] },
      { key: 'buttons', label: 'Buttons', values: ['Default', CHECK, CHECK, CHECK] },
      { key: 'typographyTitles', label: 'Typography & Titles', values: ['Default', 'Custom typography', 'Custom typography', 'Full library'] },
      { key: 'audioElements', label: 'Audio Elements', values: [DASH, CHECK, CHECK, CHECK] },
      { key: 'tables', label: 'Tables', values: ['Default', CHECK, CHECK, CHECK] },
      { key: 'slideshow', label: 'Slideshow', values: [DASH, '1 slideshow', CHECK, CHECK] },
      { key: 'map', label: 'Map', values: [CHECK, CHECK, CHECK, CHECK] },
      { key: 'qrCode', label: 'QR Code', values: [DASH, DASH, 'Plan-based', CHECK] }
    ]
  },
  {
    title: 'Interaction and Animation',
    rows: [
      { key: 'intractionhotsports', label: 'Hotspots Interaction', values: [DASH, 'Default', 'Plan-based', CHECK] },
      { key: 'socialmediaintraction', label: 'Social Media Interaction', values: [CHECK, CHECK, CHECK, CHECK] },
      { key: 'customPopupTemplates', label: 'Customizable Pop-up Templates', values: [DASH, 'Default', 'Plan-based', CHECK] },
      { key: 'animations', label: 'Animations and Special Effects', values: [DASH, 'Plan-based', 'Plan-based', CHECK] }
    ]
  },
  {
    title: 'Branding & Sharing',
    rows: [
      { key: 'customLogo', label: 'Logo Customization', values: [CHECK, CHECK, CHECK, CHECK] },
      { key: 'customWatermarkPages', label: 'Custom Branding Watermark Inside Pages', values: [DASH, DASH, CHECK, CHECK] },
      { key: 'removeLayoutWatermark', label: 'Remove Flipbook Watermark from Layout', values: [DASH, DASH, CHECK, CHECK] },
      { key: 'sharingOptions', label: 'Sharing with QR Code and Direct Link', values: [DASH, 'Direct link', 'Direct link', CHECK] }
    ]
  },
  {
    title: 'Layout & Design Customization',
    rows: [
      { key: 'layoutDesign', label: 'Layout Design', values: ['Default', '3', '5', CHECK] },
      { key: 'themesandanimation', label: 'Theme colors and background animation', values: ['Default', 'Plan-based', 'Plan-based', CHECK] },
      { key: 'customLeadForms', label: 'Customizable Lead Capture Forms', values: [DASH, 'Up to 6 fields', CHECK, CHECK] },
      { key: 'imageGalleryPopups', label: 'Image Gallery Pop-ups', values: [CHECK, CHECK, CHECK, CHECK] },
      { key: 'pageFlipEffects', label: 'Page Flip Effects (Hard Cover, Soft Cover)', values: [CHECK, CHECK, CHECK, CHECK] },
      { key: 'editorControls', label: 'Customizable Auto-Turn, Thumbnail, Navigation, and Zoom Settings', values: [CHECK, CHECK, CHECK, CHECK] }
    ]
  },
  {
    title: 'Analytics, Marketing & Sales',
    rows: [
      { key: 'totalViews', label: 'Total Flipbook Views', values: [DASH, CHECK, CHECK, CHECK] },
      { key: 'avgTimePerPage', label: 'Average Time Spent per Page', values: [DASH, CHECK, CHECK, CHECK] },
      { key: 'leadCaptureForms', label: 'Lead Capture Forms', values: [DASH, CHECK, CHECK, CHECK] },
      { key: 'leadDataExport', label: 'Lead Data Export and Email Sharing', values: [DASH, 'View only', 'View & export', CHECK] },
      { key: 'geolocationDeviceTracking', label: 'Geolocation and Device Tracking', values: [DASH, DASH, 'Geolocation only', CHECK] }
    ]
  },
  {
    title: 'Security, Privacy & Compliance',
    rows: [
      { key: 'visiblity', label: 'Visibility Controls (Public, Private, Protected)', values: [DASH, 'Public & Private', CHECK, CHECK] },
    ]
  },
  {
    title: 'Support & Professional Services',
    rows: [
      { key: 'privateEmailSharing', label: 'Private Sharing with Specific Email Addresses', values: [DASH, DASH, CHECK, CHECK] },
      { key: 'flipbookDeactivation', label: 'Flipbook Deactivation', values: [CHECK, CHECK, CHECK, CHECK] },
      { key: 'chatSupport', label: 'Chat Support', values: [CHECK, CHECK, CHECK, CHECK] },
      { key: 'priorityTicketSupport', label: 'Priority Ticket Support', values: [DASH, CHECK, CHECK, CHECK] },
      { key: 'dedicatedTechSupport', label: 'Dedicated Technical Support', values: [DASH, 'Email', 'Email & phone', 'Email & phone'] },
      { key: 'notifications', label: 'Notifications', values: ['In-app', 'In-app', 'Email & in-app', 'Email & in-app'] }
    ]
  }
];

const buildPlanComparisonValues = (planIndex) => {
  const map = {};
  COMPARISON_SECTIONS_SCHEMA.forEach((section) => {
    section.rows.forEach((row) => {
      map[row.key] = row.values?.[planIndex] ?? DASH;
    });
  });
  return map;
};

const DEFAULT_PLANS = [
  {
    schemaVersion: CURRENT_PLAN_SCHEMA_VERSION,
    tierKey: 'free',
    name: 'Bronze',
    subtitleName: '(Free)',
    description: 'Everything you need to explore and design your first interactive digital flipbook.',
    icon: 'fa6-solid:medal',
    iconColor: '#cd7f32',
    buttonText: 'Get Started Free',
    highlightsTitle: 'Everything you need to get started',
    highlights: [
      '1 flipbook · 100 MB book assets · 1 device',
      '12 pages / book · 100 MB media gallery',
      '5 starter templates & PDF design mode',
      'Default buttons, tables, shapes & maps',
      'Page flip effects & image gallery pop-ups',
      'Default 3D presets & digital bookshelf',
      'Social media sharing & chat support'
    ],
    tier: 1,
    price: 0,
    currency: 'INR',
    billingCycle: 'free',
    pricing: {
      currencySymbol: '₹',
      monthlyPrice: 0,
      annualMonthlyPrice: 0,
      annualTotalPrice: 0,
      annualSavings: 0,
      discountPercent: 0,
      billingIntervalLabel: '/ forever'
    },
    storage: {
      maxStorage: 100 * MB,
      formattedStorage: '100 MB',
      isUnlimited: false
    },
    limits: {
      maxFlipbooks: 1,
      maxFlipbooksLabel: '1',
      maxPagesPerBook: '12 pages',
      maxMediaStorage: 100 * MB,
      formattedMediaStorage: '100 MB',
      maxDevices: 1,
      maxTemplates: '5',
      max3dModels: 'Default presets',
      maxQrCodes: '0',
      pdfExportQuality: 'None'
    },
    features: {
      customBranding: true,
      passwordProtection: false,
      leadForm: false,
      customDomain: false,
      analytics: false,
      downloadPdf: false,
      removeWatermark: false,
      prioritySupport: false,
      batchConvert: false,
      autoLinkDetection: false,
      publishingSupport: false,
      websiteEmbed: false,
      languageOptions: false,
      urlMediaEmbed: false,
      privateEmailSharing: false,
      arPlacement: false,
      arRotationZoom: false,
      qrArAccess: false,
      arHotspots: false,
      arOcclusion: false
    },
    comparisonValues: buildPlanComparisonValues(0),
    isActive: true,
    isPopular: false,
    sortOrder: 1
  },
  {
    schemaVersion: CURRENT_PLAN_SCHEMA_VERSION,
    tierKey: 'basic',
    name: 'Silver',
    subtitleName: '',
    description: 'Ideal for growing creators with custom branding, website embedding, and 3D previews.',
    icon: 'fa6-solid:medal',
    iconColor: '#94a3b8',
    buttonText: 'Choose Silver',
    highlightsTitle: 'Everything in Bronze, plus',
    highlights: [
      '5 flipbooks · 5 GB book assets · 2 devices',
      '40–60 pages / book · 500 MB media gallery',
      'Preview & publish · PDF & Word conversion',
      '30+ templates & 720p high-quality PDF export',
      'Remove layout watermark & custom logo',
      'Selected text AI translation & 6-field lead form',
      '3 custom 3D models (20 MB upload limit)'
    ],
    tier: 2,
    price: 1999,
    currency: 'INR',
    billingCycle: 'monthly',
    pricing: {
      currencySymbol: '₹',
      monthlyPrice: 1999,
      annualMonthlyPrice: 1958,
      annualTotalPrice: 23500,
      annualSavings: 488,
      discountPercent: 2,
      billingIntervalLabel: '/ month'
    },
    storage: {
      maxStorage: 5 * GB,
      formattedStorage: '5 GB',
      isUnlimited: false
    },
    limits: {
      maxFlipbooks: 5,
      maxFlipbooksLabel: '5',
      maxPagesPerBook: '40–60 pages',
      maxMediaStorage: 500 * MB,
      formattedMediaStorage: '500 MB',
      maxDevices: 2,
      maxTemplates: '30+',
      max3dModels: '3 models',
      maxQrCodes: '0',
      pdfExportQuality: '720p'
    },
    features: {
      customBranding: true,
      passwordProtection: true,
      leadForm: true,
      customDomain: false,
      analytics: true,
      downloadPdf: true,
      removeWatermark: false,
      prioritySupport: true,
      batchConvert: false,
      autoLinkDetection: true,
      publishingSupport: true,
      websiteEmbed: true,
      languageOptions: false,
      urlMediaEmbed: false,
      privateEmailSharing: false,
      arPlacement: true,
      arRotationZoom: false,
      qrArAccess: false,
      arHotspots: false,
      arOcclusion: false
    },
    comparisonValues: buildPlanComparisonValues(1),
    isActive: true,
    isPopular: false,
    sortOrder: 2
  },
  {
    schemaVersion: CURRENT_PLAN_SCHEMA_VERSION,
    tierKey: 'premium',
    name: 'Gold',
    subtitleName: '',
    description: 'Engage customers and capture leads with batch publishing, white-label branding, and AR.',
    icon: 'fa6-solid:medal',
    iconColor: '#eab308',
    buttonText: 'Choose Gold',
    highlightsTitle: 'Everything in Silver, plus',
    highlights: [
      '25 flipbooks · 25 GB book assets · 2 devices',
      '100–150 pages / book · 1 GB media gallery',
      'Batch conversion (PDF/Word/PPT) & 1080p export',
      'Entire book AI translation & 50+ templates',
      'Custom page watermarks & 4 shelf templates',
      'Lead export, geolocation & private email sharing',
      '10 3D models (100 MB), custom textures & lighting'
    ],
    tier: 3,
    price: 3999,
    currency: 'INR',
    billingCycle: 'monthly',
    pricing: {
      currencySymbol: '₹',
      monthlyPrice: 3999,
      annualMonthlyPrice: 3917,
      annualTotalPrice: 47000,
      annualSavings: 988,
      discountPercent: 2,
      billingIntervalLabel: '/ month'
    },
    storage: {
      maxStorage: 25 * GB,
      formattedStorage: '25 GB',
      isUnlimited: false
    },
    limits: {
      maxFlipbooks: 25,
      maxFlipbooksLabel: '25',
      maxPagesPerBook: '100–150 pages',
      maxMediaStorage: 1 * GB,
      formattedMediaStorage: '1 GB',
      maxDevices: 2,
      maxTemplates: '50+',
      max3dModels: '10 models',
      maxQrCodes: 'Up to 2',
      pdfExportQuality: '1080p'
    },
    features: {
      customBranding: true,
      passwordProtection: true,
      leadForm: true,
      customDomain: false,
      analytics: true,
      downloadPdf: true,
      removeWatermark: true,
      prioritySupport: true,
      batchConvert: true,
      autoLinkDetection: true,
      publishingSupport: true,
      websiteEmbed: true,
      languageOptions: true,
      urlMediaEmbed: true,
      privateEmailSharing: true,
      arPlacement: true,
      arRotationZoom: true,
      qrArAccess: false,
      arHotspots: false,
      arOcclusion: false
    },
    comparisonValues: buildPlanComparisonValues(2),
    isActive: true,
    isPopular: true,
    sortOrder: 3
  },
  {
    schemaVersion: CURRENT_PLAN_SCHEMA_VERSION,
    tierKey: 'pro',
    name: 'Diamond',
    subtitleName: '',
    description: 'Scale your team with 50 flipbooks, unlimited pages, 2K–4K exports, and full 3D & AR capabilities.',
    icon: 'fa6-solid:gem',
    iconColor: '#38bdf8',
    buttonText: 'Choose Diamond',
    highlightsTitle: 'Everything in Gold, plus',
    highlights: [
      '50 flipbooks · 70 GB book assets · 5 devices',
      'Unlimited pages / book · 5 GB media gallery',
      '100+ templates & 2K–4K high-quality PDF export',
      '25 3D models (200 MB), custom textures & GLB export',
      'Full AR suite: placement, hotspots & occlusion',
      'All shelf templates, unlimited placeholders & QR share',
      'Geolocation & device analytics · Email & phone support'
    ],
    tier: 4,
    price: 8999,
    currency: 'INR',
    billingCycle: 'monthly',
    pricing: {
      currencySymbol: '₹',
      monthlyPrice: 8999,
      annualMonthlyPrice: 8833,
      annualTotalPrice: 106000,
      annualSavings: 1988,
      discountPercent: 2,
      billingIntervalLabel: '/ month'
    },
    storage: {
      maxStorage: 70 * GB,
      formattedStorage: '70 GB',
      isUnlimited: false
    },
    limits: {
      maxFlipbooks: 50,
      maxFlipbooksLabel: '50',
      maxPagesPerBook: 'Unlimited',
      maxMediaStorage: 5 * GB,
      formattedMediaStorage: '5 GB',
      maxDevices: 5,
      maxTemplates: '100+',
      max3dModels: '25 models',
      maxQrCodes: 'Unlimited',
      pdfExportQuality: '2K–4K'
    },
    features: {
      customBranding: true,
      passwordProtection: true,
      leadForm: true,
      customDomain: true,
      analytics: true,
      downloadPdf: true,
      removeWatermark: true,
      prioritySupport: true,
      batchConvert: true,
      autoLinkDetection: true,
      publishingSupport: true,
      websiteEmbed: true,
      languageOptions: true,
      urlMediaEmbed: true,
      privateEmailSharing: true,
      arPlacement: true,
      arRotationZoom: true,
      qrArAccess: true,
      arHotspots: true,
      arOcclusion: true
    },
    comparisonValues: buildPlanComparisonValues(3),
    isActive: true,
    isPopular: false,
    sortOrder: 4
  }
];

const buildComparisonSectionsFromPlans = (plans) => {
  const orderedPlans = [...plans].sort((a, b) => (a.sortOrder || a.tier) - (b.sortOrder || b.tier));
  return COMPARISON_SECTIONS_SCHEMA.map((section) => ({
    title: section.title,
    rows: section.rows.map((row) => ({
      key: row.key,
      label: row.label,
      values: orderedPlans.map((plan) => {
        const val = plan?.comparisonValues?.[row.key];
        return val !== undefined ? val : DASH;
      })
    }))
  }));
};

module.exports = {
  CURRENT_PLAN_SCHEMA_VERSION,
  COMPARISON_SECTIONS_SCHEMA,
  DEFAULT_PLANS,
  buildComparisonSectionsFromPlans,
  buildPlanComparisonValues
};
