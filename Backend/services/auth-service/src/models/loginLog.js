const mongoose = global.mongoose || require('mongoose');

const loginLogSchema = new mongoose.Schema(
  {
    userId: {
      type: String, // e.g. FLIPI0001
      default: '',
      index: true
    },
    userObjectId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'user',
      index: true
    },
    emailId: {
      type: String,
      required: true,
      index: true
    },
    sessionId: {
      type: String,
      required: true,
      unique: true,
      index: true
    },
    absoluteExpiresAt: {
      type: Date,
      default: null,
      index: true
    },
    currentRefreshJti: {
      type: String,
      default: null,
      index: true
    },
    currentTokenHash: {
      type: String,
      default: null
    },
    deviceId: {
      type: String,
      required: true,
      index: true
    },
    ipAddress: {
      type: String,
      default: '127.0.0.1'
    },
    userAgent: {
      type: String,
      default: ''
    },
    browser: {
      type: String,
      default: 'Unknown'
    },
    operatingSystem: {
      type: String,
      default: 'Unknown'
    },
    deviceType: {
      type: String,
      default: 'desktop' // 'desktop' | 'mobile' | 'tablet'
    },
    location: {
      type: String,
      default: 'Unknown Location'
    },
    loginTime: {
      type: Date,
      default: Date.now,
      index: true
    },
    lastActiveAt: {
      type: Date,
      default: Date.now,
      index: true
    },
    logoutTime: {
      type: Date,
      default: null
    },
    status: {
      type: String,
      enum: ['ACTIVE', 'LOGGED_OUT', 'REVOKED', 'EXPIRED'],
      default: 'ACTIVE',
      index: true
    },
    isRevoked: {
      type: Boolean,
      default: false,
      index: true
    },
    revokedAt: {
      type: Date,
      default: null
    },
    revokedReason: {
      type: String,
      default: ''
    },
    eventType: {
      type: String,
      enum: ['SUCCESSFUL_LOGIN', 'FAILED_LOGIN', 'LOGOUT', 'NEW_DEVICE_LOGIN', 'SESSION_REVOKED', 'SESSION_REPLAY_REVOKED'],
      default: 'SUCCESSFUL_LOGIN',
      index: true
    },
    loginMethod: {
      type: String,
      enum: ['EMAIL_PASSWORD', 'GOOGLE', 'TOKEN_AUTH', 'OTP', 'OTHER'],
      default: 'EMAIL_PASSWORD'
    }
  },
  { timestamps: true }
);

// Asynchronous non-blocking backup mirror hook
loginLogSchema.post('save', function (doc) {
  try {
    const backupService = require('../../../../shared/backupService');
    backupService.syncLoginLog(doc);
  } catch (_) {}
});

loginLogSchema.index({ userObjectId: 1, status: 1, absoluteExpiresAt: 1 });
loginLogSchema.index({ sessionId: 1, status: 1, isRevoked: 1 });

module.exports = mongoose.model('loginLog', loginLogSchema);
