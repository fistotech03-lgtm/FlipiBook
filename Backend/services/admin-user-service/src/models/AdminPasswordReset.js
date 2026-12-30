const mongoose = global.mongoose || require('mongoose');

/** The one reset code a staff member can use at the moment. A new request replaces it. */
const adminPasswordResetSchema = new mongoose.Schema(
  {
    staffId: { type: mongoose.Schema.Types.ObjectId, required: true, unique: true },
    codeHash: { type: String, required: true },
    attempts: { type: Number, default: 0 },
    expiresAt: { type: Date, required: true, expires: 0 } // MongoDB deletes it after this time
  },
  { versionKey: false, collection: 'adminpasswordresets' }
);

module.exports =
  mongoose.models.AdminPasswordReset || mongoose.model('AdminPasswordReset', adminPasswordResetSchema);
