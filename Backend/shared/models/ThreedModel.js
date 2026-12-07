const mongoose = global.mongoose || require('mongoose');
const crypto = require('crypto');

const generateId = () => crypto.randomBytes(10).toString('hex');

const threedModelSchema = new mongoose.Schema({
  modelId: {
    type: String,
    default: generateId,
    unique: true,
    index: true
  },
  userEmail: {
    type: String,
    required: true,
    index: true
  },
  // Alias for compatibility
  emailId: {
    type: String,
    index: true
  },
  name: {
    type: String,
    required: true
  },
  url: {
    type: String,
    required: true
  },
  thumbnailUrl: {
    type: String,
    default: null
  },
  size: {
    type: String,
    required: true
  },
  type: {
    type: String,
    default: 'glb'
  },
  displayName: {
    type: String,
    default: null
  },
  materialSettings: {
    type: Object,
    default: null
  },
  transformValues: {
    type: Object,
    default: null
  },
  sceneModels: {
    type: Array,
    default: []
  },
  createdAt: {
    type: Date,
    default: Date.now
  },
  updatedAt: {
    type: Date,
    default: Date.now
  }
});

const toRelativeStoragePath = (rawUrl) => {
  if (typeof rawUrl !== 'string') return rawUrl;
  const trimmed = rawUrl.trim();
  const match = trimmed.match(/^https?:\/\/[^/]+(\/(?:storage|uploads)\/[^?#]*)/i);
  if (match && match[1]) return match[1];
  if (/^\/(?:storage|uploads)\//i.test(trimmed)) return trimmed.split(/[?#]/)[0];
  return rawUrl;
};

threedModelSchema.pre('save', function (next) {
  if (this.userEmail && !this.emailId) {
    this.emailId = this.userEmail;
  } else if (this.emailId && !this.userEmail) {
    this.userEmail = this.emailId;
  }
  if (this.url) this.url = toRelativeStoragePath(this.url);
  if (this.thumbnailUrl) this.thumbnailUrl = toRelativeStoragePath(this.thumbnailUrl);
  if (Array.isArray(this.sceneModels)) {
    this.sceneModels = this.sceneModels.map((m) =>
      m && typeof m === 'object'
        ? {
            ...m,
            ...(m.url ? { url: toRelativeStoragePath(m.url) } : {}),
            ...(m.thumbnailUrl ? { thumbnailUrl: toRelativeStoragePath(m.thumbnailUrl) } : {})
          }
        : m
    );
  }
  this.updatedAt = new Date();
  if (typeof next === 'function') next();
});

const ThreedModel = (mongoose.models.threedModel || mongoose.models.ThreedModel) || mongoose.model('threedModel', threedModelSchema, 'threedmodels');

module.exports = ThreedModel;

