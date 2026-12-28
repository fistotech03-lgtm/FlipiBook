const mongoose = global.mongoose || require('mongoose');
const crypto = require('crypto');

const userSchema = new mongoose.Schema(
  {
    googleSubject: { type: String, select: false, unique: true, sparse: true },
    emailId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true,
      index: true
    },
    password: {
      type: String,
      default: '',
      required: false
    },
    name: {
      type: String,
      default: ''
    },
    picture: {
      type: String,
      default: ''
    },
    // Non-destructive avatar crop { zoom, rotation, x, y } (synced from Profile on avatar update)
    pictureCrop: {
      type: mongoose.Schema.Types.Mixed,
      default: null
    },
    userID: {
      type: String,
      default: '',
      trim: true
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true
    },
    isDeleted: {
      type: Boolean,
      default: false,
      index: true
    },
    deletedAt: {
      type: Date,
      default: null
    },
    scheduledPermanentDeleteAt: {
      type: Date,
      default: null,
      index: true
    },
    deletionReason: {
      type: String,
      default: ''
    },
    planId: {
      type: String,
      default: null,
      trim: true,
      index: true
    },
    plan: {
      type: String,
      default: 'Bronze',
      trim: true
    },
    subscriptionStatus: {
      type: String,
      default: 'active',
      index: true
    },
    storageLimit: {
      type: Number,
      default: 100 * 1024 * 1024
    },
    termsAcceptedAt: {
      type: Date,
      default: null
    },
    termsAcceptedVersion: {
      type: String,
      default: null,
      trim: true
    },
    otp: {
      code: {
        type: String,
        default: null
      },
      expiresAt: {
        type: Date,
        default: null
      }
    }
  },
  { timestamps: true }
);

userSchema.index(
  { userID: 1 },
  {
    unique: true,
    partialFilterExpression: { userID: { $type: 'string', $gt: '' } }
  }
);

// Auto-generate unpredictable UUIDv4 userID if not set (with DB collision check)
userSchema.pre('save', async function () {
  if (this.userID) return;

  const UserModel = this.constructor;
  for (let attempt = 0; attempt < 10; attempt++) {
    const candidate = crypto.randomUUID();
    const exists = await UserModel.exists({ userID: candidate });
    if (!exists) {
      this.userID = candidate;
      return;
    }
  }
  throw new Error('Failed to generate unique userID after multiple attempts');
});

// Asynchronous non-blocking backup mirror hook
userSchema.post('save', function (doc) {
  try {
    const backupService = require('../backupService');
    backupService.syncUser(doc);
  } catch (_) {}
});

userSchema.post('findOneAndUpdate', function (doc) {
  if (doc) {
    try {
      const backupService = require('../backupService');
      backupService.syncUser(doc);
    } catch (_) {}
  }
});

module.exports = (mongoose.models.user || mongoose.models.User) || mongoose.model('user', userSchema, 'users');
