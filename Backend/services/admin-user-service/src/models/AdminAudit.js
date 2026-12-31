const mongoose = global.mongoose || require('mongoose');

/** Who changed staff and role records, and what changed. Passwords are never included. */
const adminAuditSchema = new mongoose.Schema(
  {
    actor: {
      id: { type: mongoose.Schema.Types.ObjectId },
      userId: { type: String, default: '' },
      name: { type: String, default: '' }
    },
    action: { type: String, required: true }, // e.g. 'staff.updated', 'role.permissions_changed'
    targetType: { type: String, enum: ['staff', 'role'], required: true },
    targetId: { type: String, required: true, index: true },
    targetName: { type: String, default: '' },
    before: { type: mongoose.Schema.Types.Mixed, default: null },
    after: { type: mongoose.Schema.Types.Mixed, default: null },
    ipAddress: { type: String, default: '' },
    createdAt: { type: Date, default: Date.now }
  },
  { versionKey: false, collection: 'adminaudits' }
);

adminAuditSchema.index({ createdAt: -1 });

module.exports = mongoose.models.AdminAudit || mongoose.model('AdminAudit', adminAuditSchema);
