const mongoose = global.mongoose || require('mongoose');

const RecentElementSchema = new mongoose.Schema({
  userID: {
    type: String,
    required: true,
    unique: true,
    index: true
  },
  elements: {
    type: [String],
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

RecentElementSchema.pre('save', function (next) {
  this.updatedAt = new Date();
  if (typeof next === 'function') next();
});

const RecentElement =
  (mongoose.models.recentElement || mongoose.models.RecentElement) ||
  mongoose.model('recentElement', RecentElementSchema, 'recentelements');

module.exports = RecentElement;
