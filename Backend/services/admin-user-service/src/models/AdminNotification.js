const mongoose = require('mongoose');

const KEEP_SECONDS = 90 * 24 * 60 * 60;

/** One bell entry for one admin staff member. End-user notifications live in `notifications`. */
const adminNotificationSchema = new mongoose.Schema(
  {
    recipientId: { type: mongoose.Schema.Types.ObjectId, ref: 'AdminUser', required: true },
    eventId: { type: mongoose.Schema.Types.ObjectId, ref: 'TemplateEvent', required: true },
    type: { type: String, required: true },
    // Why this person gets it; decides which page a click opens
    audience: { type: String, enum: ['designer', 'reviewer', 'superAdmin'], required: true },
    title: { type: String, required: true },
    message: { type: String, default: '' },
    // Silent entries appear in the bell without a sound
    silent: { type: Boolean, default: false },
    templateId: { type: mongoose.Schema.Types.ObjectId, required: true },
    bookVId: { type: String, required: true },
    actorName: { type: String, default: '' },
    actorUserId: { type: String, default: '' },
    readAt: { type: Date, default: null },
    createdAt: { type: Date, default: Date.now }
  },
  { collection: 'adminnotifications', versionKey: false }
);

adminNotificationSchema.index({ eventId: 1, recipientId: 1 }, { unique: true });
adminNotificationSchema.index({ recipientId: 1, _id: -1 });
adminNotificationSchema.index({ recipientId: 1, readAt: 1, _id: -1 });
adminNotificationSchema.index({ templateId: 1 });
adminNotificationSchema.index({ createdAt: 1 }, { expireAfterSeconds: KEEP_SECONDS });

module.exports =
  mongoose.models.AdminNotification || mongoose.model('AdminNotification', adminNotificationSchema);
