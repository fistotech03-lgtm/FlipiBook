const mongoose = require('mongoose');
const AdminUser = require('../models/AdminUser');
const TemplateEvent = require('../models/TemplateEvent');
const AdminNotification = require('../models/AdminNotification');
const { formatAccessToPermissions } = require('../config/adminmodules');
const { isSuperAdminStaff } = require('../middlewares/designerPermissionMiddleware');
const { staffKey, staffKeys } = require('../../../../shared/utils/staffEvents');
const { ACTIONS, isTemplateOwner, getTemplateState } = require('./templateWorkflow');

const REVIEW_MODULE = 'template management';

const isSamePerson = (staff, person) => isTemplateOwner({ createdBy: person }, staff);

const isReviewer = (staff) =>
  formatAccessToPermissions(staff.Access).some(
    (p) => p.enabled && p.name.toLowerCase() === REVIEW_MODULE
  );

const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;

const describeDiff = ({ added = 0, changed = 0, removed = 0 } = {}) =>
  [added && `${added} added`, changed && `${changed} changed`, removed && `${removed} removed`]
    .filter(Boolean)
    .join(', ');

/**
 * What to tell whom for one event. Groups are in priority order: someone who is in
 * two groups is told once, for the first one.
 * @returns {null | { type, title, message, silent?, to: string[] }}
 */
const describeEvent = (event) => {
  const name = `"${event.title}"`;
  const data = event.data || {};

  switch (event.action) {
    case ACTIONS.SUBMIT:
      return data.isCorrectionSubmission
        ? {
            type: 'corrections_submitted',
            title: 'Corrections submitted',
            message: `The corrections for ${name} are ready for review.`,
            to: ['correctionReviewer']
          }
        : {
            type: 'template_submitted',
            title: 'New template to review',
            message: `${name} is waiting for your review.`,
            to: ['reviewers']
          };
    case ACTIONS.SEND_CORRECTIONS: {
      const diff = describeDiff(data);
      if (data.isUpdate) {
        if (!diff) return null;
        return {
          type: 'corrections_updated',
          title: 'Corrections updated',
          message: `The corrections for ${name} changed: ${diff}.`,
          to: ['designer']
        };
      }
      return {
        type: 'corrections_sent',
        title: 'Corrections needed',
        message: data.pending
          ? `${name} has ${plural(data.pending, 'correction')} to fix.`
          : `${name} was sent back for corrections.`,
        to: ['designer']
      };
    }
    case ACTIONS.MARK_CORRECTION:
      if (!data.allDone) return null;
      return {
        type: 'corrections_completed',
        title: 'All corrections done',
        message: `Every correction in ${name} is marked as done.`,
        silent: true,
        to: ['correctionReviewer']
      };
    case ACTIONS.ADMIN_APPROVE:
      return {
        type: 'template_admin_approved',
        title: 'Approved by Admin',
        message: `${name} is waiting for Super Admin approval.`,
        to: ['superAdmins', 'designer']
      };
    case ACTIONS.SUPER_APPROVE:
      return {
        type: 'template_approved',
        title: 'Template approved',
        message: `${name} got its final approval.`,
        to: ['designer', 'approvingAdmin']
      };
    case ACTIONS.REJECT:
      return {
        type: 'template_rejected',
        title: 'Template rejected',
        message: `${name} was rejected: ${String(data.reason || '').slice(0, 300)}`,
        to: ['designer', 'approvingAdmin']
      };
    case ACTIONS.PUBLISH:
      return {
        type: 'template_published',
        title: 'Template published',
        message: `${name} is now live in the library.`,
        to: ['designer']
      };
    case ACTIONS.UNPUBLISH:
      return {
        type: 'template_unpublished',
        title: 'Template unpublished',
        message: `${name} was removed from the library.`,
        to: ['designer']
      };
    case ACTIONS.REOPEN:
      return {
        type: 'template_reopened',
        title: 'Template moved to correction',
        message: `${name} was moved back to correction.`,
        to: ['reviewers', 'designer']
      };
    default:
      return null; // revoke and delete only update the screens
  }
};

/** Pure: notification documents for one event. `staff` = the active admin accounts. */
const buildNotifications = ({ event, template, staff }) => {
  const notice = describeEvent(event);
  if (!notice) return [];

  const superAdmins = staff.filter((s) => isSuperAdminStaff(s));
  const reviewers = staff.filter((s) => !isSuperAdminStaff(s) && isReviewer(s));
  const reviewerLike = (person) => {
    const found = reviewers.filter((s) => isSamePerson(s, person));
    return found.length > 0 ? found : reviewers;
  };
  const groups = {
    reviewers: () => ['reviewer', reviewers],
    superAdmins: () => ['superAdmin', superAdmins],
    designer: () => ['designer', staff.filter((s) => isSamePerson(s, template.createdBy))],
    // The admin who sent the corrections; every admin when that person can't review any more
    correctionReviewer: () => ['reviewer', reviewerLike(template.reviewedBy)],
    approvingAdmin: () => [
      'reviewer',
      reviewers.filter((s) => isSamePerson(s, template.adminApprovedBy))
    ]
  };

  const seen = new Set();
  const list = [];
  for (const groupName of notice.to) {
    const [audience, people] = groups[groupName]();
    for (const person of people) {
      const key = String(person._id);
      if (seen.has(key) || isSamePerson(person, event.actor)) continue;
      seen.add(key);
      list.push({
        recipientId: person._id,
        eventId: event._id,
        type: notice.type,
        audience,
        title: notice.title,
        message: notice.message,
        silent: Boolean(notice.silent),
        templateId: event.templateId,
        bookVId: event.bookVId,
        actorName: event.actor?.name || '',
        actorUserId: event.actor?.userId || '',
        createdAt: event.createdAt
      });
    }
  }
  return list;
};

const buildEvent = ({ template, action, actor, version, fromState, toState, data = null }) => ({
  _id: new mongoose.Types.ObjectId(),
  templateId: template._id,
  bookVId: template.bookVId,
  title: template.title || '',
  templateType: template.templateType || 'book',
  action,
  fromState,
  toState: toState || getTemplateState(template),
  version,
  actor: { userId: actor?.userId, name: actor?.name, email: actor?.email },
  owner: {
    userId: template.createdBy?.userId,
    name: template.createdBy?.name,
    email: template.createdBy?.email
  },
  data,
  createdAt: new Date()
});

const loadActiveStaff = () =>
  AdminUser.find({ status: { $ne: 'De-Active' } })
    .select('userId email name designation isSuperAdmin Access')
    .lean();

/** Live signal for everyone whose screens show this template. */
const buildSignal = ({ events, staff, notifications = [] }) => {
  const [event] = events;
  const viewers = staff.filter(
    (s) =>
      isSuperAdminStaff(s) || isReviewer(s) || events.some((e) => isSamePerson(s, e.owner))
  );
  const byId = new Map(staff.map((s) => [String(s._id), s]));
  return {
    resource: 'designer_template',
    eventId: String(event._id),
    action: event.action,
    actor: staffKey(event.actor),
    templateId: String(event.templateId),
    bookVId: event.bookVId,
    version: event.version,
    to: staffKeys(viewers),
    notify: notifications.map((n) => staffKey(byId.get(String(n.recipientId))))
  };
};

/** Write the event and its notifications inside the caller's transaction. Returns the live signal. */
const saveEvent = async ({ event, template, staff, session }) => {
  const notifications = buildNotifications({ event, template, staff });
  await TemplateEvent.create([event], { session });
  if (notifications.length > 0) await AdminNotification.insertMany(notifications, { session });
  return buildSignal({ events: [event], staff, notifications });
};

/** Deleted templates: record it and drop bell entries that would open a missing page. */
const saveDeletedEvents = async ({ templates, actor, staff, session }) => {
  if (templates.length === 0) return null;
  const events = templates.map((template) =>
    buildEvent({
      template,
      action: 'delete',
      actor,
      version: (Number(template.version) || 0) + 1,
      fromState: getTemplateState(template),
      toState: 'Deleted'
    })
  );
  await TemplateEvent.insertMany(events, { session });
  await AdminNotification.deleteMany(
    { templateId: { $in: templates.map((t) => t._id) } },
    { session }
  );
  return {
    ...buildSignal({ events, staff }),
    deletedIds: templates.slice(0, 50).map((t) => String(t._id))
  };
};

/** Compare two correction lists by id, O(n + m). */
const diffCorrections = (before = [], after = []) => {
  const oldById = new Map(before.filter(Boolean).map((c) => [c.id, c]));
  const diff = { added: 0, changed: 0, removed: 0 };
  for (const item of after) {
    const old = oldById.get(item.id);
    if (!old) diff.added += 1;
    else if (Number(new Date(old.createdAt)) !== Number(new Date(item.createdAt))) diff.changed += 1;
    oldById.delete(item.id);
  }
  diff.removed = oldById.size;
  return diff;
};

module.exports = {
  buildEvent,
  buildNotifications,
  loadActiveStaff,
  saveEvent,
  saveDeletedEvents,
  diffCorrections
};
