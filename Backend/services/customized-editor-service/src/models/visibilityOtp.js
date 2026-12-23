const mongoose = global.mongoose || require('mongoose');

// Separate from user-editable settings and all public flipbook responses.
const schema = new mongoose.Schema({
  _id: String,
  hash: { type: String, required: true },
  attempts: { type: Number, required: true },
  resendAt: { type: Date, required: true },
  expiresAt: { type: Date, required: true, expires: 0 }
}, { versionKey: false });

module.exports = mongoose.models.VisibilityOtp || mongoose.model('VisibilityOtp', schema);
