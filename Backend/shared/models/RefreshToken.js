const mongoose = global.mongoose || require('mongoose');

const refreshTokenSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true,
  },
  userCanonicalId: {
    type: String,
    index: true,
  },
  emailId: {
    type: String,
    required: true,
    index: true,
  },
  sessionId: {
    type: String,
    index: true,
  },
  familyId: {
    type: String,
    index: true,
  },
  jti: {
    type: String,
    index: true,
  },
  tokenHash: {
    type: String,
    required: true,
    unique: true,
    index: true,
  },
  status: {
    type: String,
    enum: ['ACTIVE', 'USED', 'REVOKED'],
    default: 'ACTIVE',
    index: true,
  },
  usedAt: {
    type: Date,
    default: null,
  },
  replacedByJti: {
    type: String,
    default: null,
  },
  deviceId: {
    type: String,
    index: true,
  },
  deviceInfo: {
    type: String,
  },
  ipAddress: {
    type: String,
  },
  isRevoked: {
    type: Boolean,
    default: false,
    index: true,
  },
  revokedAt: {
    type: Date,
  },
  revokedReason: {
    type: String,
    default: '',
  },
  expiresAt: {
    type: Date,
    required: true,
    index: { expires: 0 }, // Native MongoDB TTL index: automatically purges expired records
  },
}, { timestamps: true });

refreshTokenSchema.index(
  { jti: 1 },
  { unique: true, partialFilterExpression: { jti: { $type: 'string', $gt: '' } } }
);
refreshTokenSchema.index({ sessionId: 1, status: 1 });

module.exports = mongoose.model('RefreshToken', refreshTokenSchema);
