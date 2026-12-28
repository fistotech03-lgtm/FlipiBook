const mongoose = global.mongoose || require('mongoose');
const crypto = require('crypto');

const customPlanRequestSchema = new mongoose.Schema(
  {
    requestId: {
      type: String,
      default: () => `CPR-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
      unique: true,
      index: true
    },
    userObjectID: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'user',
      required: false,
      index: true
    },
    userID: {
      type: String,
      trim: true,
      default: '',
      index: true
    },
    accountEmail: {
      type: String,
      trim: true,
      lowercase: true,
      default: '',
      index: true
    },
    designCategory: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120
    },
    fullName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120
    },
    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 254,
      index: true
    },
    contactNumber: {
      type: String,
      required: true,
      trim: true,
      maxlength: 40
    },
    company: {
      type: String,
      trim: true,
      default: '',
      maxlength: 160
    },
    preferredPlan: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80
    },
    customizations: {
      type: [String],
      required: true,
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length > 0,
        message: 'Select at least one customization option.'
      }
    },
    notes: {
      type: String,
      trim: true,
      default: '',
      maxlength: 2000
    },
    agreed: {
      type: Boolean,
      required: true,
      validate: {
        validator: (val) => val === true,
        message: 'Contact agreement is required.'
      }
    },
    status: {
      type: String,
      enum: ['pending', 'reviewed', 'contacted', 'closed'],
      default: 'pending',
      index: true
    },
    adminNotes: {
      type: String,
      trim: true,
      default: '',
      maxlength: 2000
    },
    reviewedBy: {
      type: String,
      trim: true,
      default: ''
    },
    reviewedAt: {
      type: Date,
      default: null
    },
    source: {
      type: String,
      default: 'pricing-modal',
      trim: true
    },
    clientIp: {
      type: String,
      default: ''
    },
    userAgent: {
      type: String,
      default: '',
      maxlength: 500
    }
  },
  {
    timestamps: true
  }
);

customPlanRequestSchema.index({ createdAt: -1 });
customPlanRequestSchema.index({ email: 1, createdAt: -1 });

module.exports =
  mongoose.models.customPlanRequest ||
  mongoose.models.CustomPlanRequest ||
  mongoose.model('customPlanRequest', customPlanRequestSchema, 'CustomPlanRequests');
