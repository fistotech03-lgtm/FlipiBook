const mongoose = global.mongoose || require('mongoose');

const planSchema = new mongoose.Schema(
  {
    schemaVersion: {
      type: Number,
      default: 2
    },
    planId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true,
      index: true // 'free' (Bronze), 'basic' (Silver), 'premium' (Gold), 'pro' (Diamond)
    },
    name: {
      type: String,
      required: true,
      trim: true
    },
    subtitleName: {
      type: String,
      default: '',
      trim: true
    },
    description: {
      type: String,
      default: ''
    },
    icon: {
      type: String,
      default: 'fa6-solid:seedling'
    },
    iconColor: {
      type: String,
      default: '#22a06b'
    },
    buttonText: {
      type: String,
      default: 'Get Started'
    },
    highlightsTitle: {
      type: String,
      default: 'Included highlights'
    },
    highlights: {
      type: [String],
      default: []
    },
    tier: {
      type: Number,
      required: true,
      default: 1
    },
    price: {
      type: Number,
      required: true,
      default: 0
    },
    currency: {
      type: String,
      default: 'INR',
      uppercase: true,
      trim: true
    },
    billingCycle: {
      type: String,
      enum: ['free', 'monthly', 'yearly', 'lifetime'],
      default: 'monthly'
    },
    pricing: {
      currencySymbol: { type: String, default: '₹' },
      monthlyPrice: { type: Number, default: 0 },
      annualMonthlyPrice: { type: Number, default: 0 },
      annualTotalPrice: { type: Number, default: 0 },
      annualSavings: { type: Number, default: 0 },
      discountPercent: { type: Number, default: 0 },
      billingIntervalLabel: { type: String, default: '/ month' }
    },
    storage: {
      maxStorage: {
        type: Number,
        required: true,
        default: 100 * 1024 * 1024
      },
      formattedStorage: {
        type: String,
        default: '100 MB'
      },
      isUnlimited: {
        type: Boolean,
        default: false
      }
    },
    limits: {
      maxFlipbooks: { type: Number, default: 1 },
      maxFlipbooksLabel: { type: String, default: '1' },
      maxPagesPerBook: { type: String, default: '12 pages' },
      maxMediaStorage: { type: Number, default: 100 * 1024 * 1024 },
      formattedMediaStorage: { type: String, default: '100 MB' },
      maxDevices: { type: Number, default: 1 },
      maxTemplates: { type: String, default: '5' },
      max3dModels: { type: String, default: 'Default presets' },
      maxQrCodes: { type: String, default: '0' },
      pdfExportQuality: { type: String, default: 'None' }
    },
    features: {
      customBranding: { type: Boolean, default: false },
      passwordProtection: { type: Boolean, default: false },
      leadForm: { type: Boolean, default: false },
      customDomain: { type: Boolean, default: false },
      analytics: { type: Boolean, default: false },
      downloadPdf: { type: Boolean, default: false },
      removeWatermark: { type: Boolean, default: false },
      prioritySupport: { type: Boolean, default: false },
      batchConvert: { type: Boolean, default: false },
      autoLinkDetection: { type: Boolean, default: false },
      publishingSupport: { type: Boolean, default: false },
      websiteEmbed: { type: Boolean, default: false },
      languageOptions: { type: Boolean, default: false },
      urlMediaEmbed: { type: Boolean, default: false },
      privateEmailSharing: { type: Boolean, default: false },
      arPlacement: { type: Boolean, default: false },
      arRotationZoom: { type: Boolean, default: false },
      qrArAccess: { type: Boolean, default: false },
      arHotspots: { type: Boolean, default: false },
      arOcclusion: { type: Boolean, default: false }
    },
    comparisonValues: {
      type: mongoose.Schema.Types.Mixed,
      default: {}
    },
    isActive: {
      type: Boolean,
      default: true
    },
    isPopular: {
      type: Boolean,
      default: false
    },
    sortOrder: {
      type: Number,
      default: 0
    }
  },
  {
    timestamps: true
  }
);

module.exports = (mongoose.models.plan || mongoose.models.Plan) || mongoose.model('plan', planSchema, 'plans');
