const mongoose = require('mongoose');
const AdminNotification = require('../models/AdminNotification');
const { setStaffEvent, staffKeys } = require('../../../../shared/utils/staffEvents');

const MAX_LIMIT = 50;
const isId = (value) => typeof value === 'string' && mongoose.Types.ObjectId.isValid(value);

const formatNotification = (doc) => ({
  id: String(doc._id),
  eventId: String(doc.eventId),
  type: doc.type,
  audience: doc.audience,
  title: doc.title,
  message: doc.message,
  silent: Boolean(doc.silent),
  templateId: String(doc.templateId),
  bookVId: doc.bookVId,
  actorName: doc.actorName,
  actorUserId: doc.actorUserId || '',
  isRead: Boolean(doc.readAt),
  createdAt: doc.createdAt
});

/** Every query below is limited to the signed-in person's own entries. */
const requireStaff = (req, res, next) => {
  const staff = req.adminStaffRecord;
  if (!staff?._id || staff.status === 'De-Active') {
    return res.status(403).json({ success: false, message: 'Access denied: Active admin account required.' });
  }
  return next();
};

const fail = (res, name, error) => {
  console.error(`[AdminNotificationController] ${name} error:`, error);
  return res.status(500).json({ success: false, message: 'Failed to process notifications' });
};

/** GET /api/admin/notifications?limit=20&before=<id>&unread=true  (newest first) */
const listNotifications = async (req, res) => {
  try {
    const recipientId = req.adminStaffRecord._id;
    const limit = Math.min(MAX_LIMIT, Math.max(1, parseInt(req.query.limit, 10) || 20));
    const filter = { recipientId };
    if (req.query.unread === 'true') filter.readAt = null;
    if (isId(req.query.before)) filter._id = { $lt: req.query.before };

    const [docs, unreadCount] = await Promise.all([
      AdminNotification.find(filter).sort({ _id: -1 }).limit(limit + 1).lean(),
      AdminNotification.countDocuments({ recipientId, readAt: null })
    ]);
    const page = docs.slice(0, limit);
    return res.json({
      success: true,
      notifications: page.map(formatNotification),
      unreadCount,
      nextCursor: docs.length > limit ? String(page[page.length - 1]._id) : null
    });
  } catch (error) {
    return fail(res, 'listNotifications', error);
  }
};

/** POST /api/admin/notifications/read  { ids: [...] } or { all: true } */
const markNotificationsRead = async (req, res) => {
  try {
    const recipientId = req.adminStaffRecord._id;
    const filter = { recipientId, readAt: null };
    if (req.body?.all !== true) {
      const ids = (Array.isArray(req.body?.ids) ? req.body.ids : []).filter(isId).slice(0, 200);
      if (ids.length === 0) {
        return res.status(400).json({ success: false, message: 'ids or all is required.' });
      }
      filter._id = { $in: ids };
    }
    await AdminNotification.updateMany(filter, { $set: { readAt: new Date() } });
    // The person's other tabs and devices follow the read state
    setStaffEvent(res, { resource: 'admin_notifications', to: staffKeys([req.adminStaffRecord]) });
    const unreadCount = await AdminNotification.countDocuments({ recipientId, readAt: null });
    return res.json({ success: true, unreadCount });
  } catch (error) {
    return fail(res, 'markNotificationsRead', error);
  }
};

module.exports = { requireStaff, listNotifications, markNotificationsRead };
