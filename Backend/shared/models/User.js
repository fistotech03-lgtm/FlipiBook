const mongoose = global.mongoose || require('mongoose');
const Counter = require('./Counter');

const userSchema = new mongoose.Schema(
  {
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
      index: true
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

// Auto-generate userID (e.g. FLIPI0001) if not set
userSchema.pre('save', async function () {
  if (this.userID) return;

  try {
    const counter = await Counter.findByIdAndUpdate(
      { _id: 'userId' },
      { $inc: { seq: 1 } },
      { returnDocument: 'after', upsert: true }
    );

    this.userID = `FLIPI${String(counter.seq).padStart(4, '0')}`;
  } catch (err) {
    throw err;
  }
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
