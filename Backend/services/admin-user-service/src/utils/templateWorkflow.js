/**
 * Designer template workflow: Designer -> Admin -> Super Admin.
 * One map holds every allowed move, so a move that is not listed here cannot happen.
 */
const STATES = Object.freeze({
  DRAFT: 'Draft',
  CORRECTION: 'Correction Pending',
  UNDER_REVIEW: 'Under Review',
  ADMIN_APPROVED: 'Admin Approved',
  APPROVED: 'Approved',
  PUBLISHED: 'Published',
  REJECTED: 'Rejected'
});

const ACTIONS = Object.freeze({
  SUBMIT: 'submit',
  REVOKE: 'revoke',
  SEND_CORRECTIONS: 'sendCorrections',
  MARK_CORRECTION: 'markCorrection',
  ADMIN_APPROVE: 'adminApprove',
  SUPER_APPROVE: 'superApprove',
  REJECT: 'reject',
  PUBLISH: 'publish',
  UNPUBLISH: 'unpublish',
  REOPEN: 'reopen'
});

const S = STATES;
const A = ACTIONS;

// state -> action -> next state
const TRANSITIONS = new Map([
  [S.DRAFT, new Map([[A.SUBMIT, S.UNDER_REVIEW]])],
  [
    S.CORRECTION,
    new Map([
      [A.SUBMIT, S.UNDER_REVIEW],
      [A.MARK_CORRECTION, S.CORRECTION],
      [A.SEND_CORRECTIONS, S.CORRECTION]
    ])
  ],
  [
    S.UNDER_REVIEW,
    new Map([
      [A.REVOKE, S.DRAFT],
      [A.SEND_CORRECTIONS, S.CORRECTION],
      [A.ADMIN_APPROVE, S.ADMIN_APPROVED]
    ])
  ],
  [
    S.ADMIN_APPROVED,
    new Map([
      [A.SEND_CORRECTIONS, S.CORRECTION],
      [A.SUPER_APPROVE, S.APPROVED],
      [A.REJECT, S.REJECTED]
    ])
  ],
  // The designer can edit an approved template and submit the new version
  [
    S.APPROVED,
    new Map([
      [A.SUBMIT, S.UNDER_REVIEW],
      [A.PUBLISH, S.PUBLISHED],
      [A.REOPEN, S.CORRECTION]
    ])
  ],
  [
    S.PUBLISHED,
    new Map([
      [A.SUBMIT, S.UNDER_REVIEW],
      [A.UNPUBLISH, S.APPROVED]
    ])
  ],
  [
    S.REJECTED,
    new Map([
      [A.SUBMIT, S.UNDER_REVIEW],
      [A.SEND_CORRECTIONS, S.CORRECTION]
    ])
  ]
]);

const OWNER_ACTIONS = new Set([A.SUBMIT, A.REVOKE, A.MARK_CORRECTION]);
const SUPER_ADMIN_ACTIONS = new Set([A.SUPER_APPROVE, A.REJECT, A.PUBLISH, A.UNPUBLISH, A.REOPEN]);
// The first review is the Admin's: a Super Admin can only watch it
const ADMIN_ONLY_ACTIONS = new Set([A.ADMIN_APPROVE, A.SEND_CORRECTIONS]);
// The Super Admin's turn starts when the Admin has approved
const SUPER_ADMIN_STATES = new Set([S.ADMIN_APPROVED, S.APPROVED, S.PUBLISHED]);

const ACTION_LABELS = {
  [A.SUBMIT]: 'submitted for review',
  [A.REVOKE]: 'taken back from review',
  [A.SEND_CORRECTIONS]: 'sent for correction',
  [A.MARK_CORRECTION]: 'updated with finished corrections',
  [A.ADMIN_APPROVE]: 'approved by Admin',
  [A.SUPER_APPROVE]: 'approved by Super Admin',
  [A.REJECT]: 'rejected',
  [A.PUBLISH]: 'published',
  [A.UNPUBLISH]: 'unpublished',
  [A.REOPEN]: 'moved to correction'
};

const CONFLICT_MESSAGE =
  'Someone else just changed this template. Please reload to see the latest version.';

const getTemplateState = (template) => {
  if (template?.hasCorrections) return S.CORRECTION;
  const status = template?.status || S.DRAFT;
  return status === S.APPROVED && template?.isPublished ? S.PUBLISHED : status;
};

const getNextState = (state, action) => TRANSITIONS.get(state)?.get(action) || null;

const isSameText = (a, b) => {
  const left = String(a || '').trim().toLowerCase();
  return left !== '' && left === String(b || '').trim().toLowerCase();
};

const isTemplateOwner = (template, actor) =>
  isSameText(template?.createdBy?.userId, actor?.userId) ||
  isSameText(template?.createdBy?.email, actor?.email);

/** A draft that was never submitted (or was taken back) is visible to its designer only. */
const canViewTemplate = (template, actor) =>
  getTemplateState(template) !== S.DRAFT || isTemplateOwner(template, actor);

/** Name, category and description: the designer, and the Super Admin once it is their turn. */
const canEditDetails = ({ template, actor, isSuperAdmin = false }) =>
  isTemplateOwner(template, actor) ||
  (isSuperAdmin && SUPER_ADMIN_STATES.has(getTemplateState(template)));

const canDeleteTemplate = ({ template, actor, isSuperAdmin = false, isReviewer = false }) => {
  const state = getTemplateState(template);
  if (isTemplateOwner(template, actor) && (state === S.DRAFT || state === S.REJECTED)) return true;
  if (isSuperAdmin) return SUPER_ADMIN_STATES.has(state);
  return isReviewer && state !== S.DRAFT;
};

/**
 * @returns {null | { code: number, message: string }} null when the action is allowed
 */
const checkTransition = ({ template, action, actor, isSuperAdmin = false, expectedVersion }) => {
  if (!isSuperAdmin && SUPER_ADMIN_ACTIONS.has(action)) {
    return { code: 403, message: 'Only Super Admin can do this.' };
  }
  if (isSuperAdmin && ADMIN_ONLY_ACTIONS.has(action)) {
    return {
      code: 403,
      message: 'This is done by the Admin. You can review the template after the Admin approves it.'
    };
  }
  if (OWNER_ACTIONS.has(action) && !isTemplateOwner(template, actor)) {
    return { code: 403, message: 'You can only do this on your own template.' };
  }

  if (Number.isInteger(expectedVersion) && expectedVersion !== (Number(template?.version) || 0)) {
    return { code: 409, message: CONFLICT_MESSAGE };
  }

  // An older version is still live in the library: it has to be unpublished first
  if (action === A.SEND_CORRECTIONS && template?.isPublished) {
    return {
      code: 400,
      message:
        'Template is published. Please contact Super Admin to unpublish it before adding corrections.'
    };
  }

  const state = getTemplateState(template);
  if (!getNextState(state, action)) {
    return {
      code: 409,
      message: `This template is "${state}" now, so it can't be ${ACTION_LABELS[action] || action}. Please reload the page.`
    };
  }
  return null;
};

// Templates saved before versions existed have no version field: that counts as 0
const versionFilter = (template) => {
  const version = Number(template?.version) || 0;
  return version > 0 ? version : { $in: [0, null] };
};

const toTime = (value) => {
  const time = value ? new Date(value).getTime() : NaN;
  return Number.isNaN(time) ? null : time;
};

const nextFreeLabel = (used) => {
  for (let i = 0; i < 26; i += 1) {
    const label = String.fromCharCode(65 + i);
    if (!used.has(label)) return label;
  }
  let n = 27;
  while (used.has(String(n))) n += 1;
  return String(n);
};

/**
 * Three-way merge by correction id, O(n + m).
 * stored   = what is in the database now
 * incoming = the list the admin sends
 * base     = [{ id, createdAt }] the admin's page had loaded (createdAt is renewed on every edit)
 *
 * What this admin did not touch keeps its stored value, so a page that was open for a while
 * can't undo the designer's "Done" or remove a correction another admin added meanwhile.
 */
const mergeCorrections = ({ stored = [], incoming = [], base = null }) => {
  const storedById = new Map(stored.filter(Boolean).map((c) => [c.id, c]));
  const baseById = Array.isArray(base)
    ? new Map(base.filter((b) => b?.id).map((b) => [String(b.id), toTime(b.createdAt)]))
    : null;
  const merged = [];
  const seen = new Set();

  for (const item of incoming) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    const current = storedById.get(item.id);
    const time = toTime(item.createdAt);

    if (!current) {
      // Loaded here, untouched, and gone from the database: another admin removed it
      if (baseById?.has(item.id) && baseById.get(item.id) === time) continue;
      merged.push({ ...item, status: 'Pending' });
      continue;
    }

    const loadedTime = baseById?.has(item.id) ? baseById.get(item.id) : toTime(current.createdAt);
    merged.push(time !== loadedTime ? { ...item, status: 'Pending' } : { ...current });
  }

  if (baseById) {
    const usedLabels = new Set(merged.map((c) => c.label));
    for (const current of storedById.values()) {
      if (seen.has(current.id) || baseById.has(current.id)) continue;
      const label = usedLabels.has(current.label) ? nextFreeLabel(usedLabels) : current.label;
      usedLabels.add(label);
      merged.push({ ...current, label });
    }
  }

  return merged;
};

/**
 * Pending corrections the designer's page did not have when they pressed submit.
 * seen = [{ id, createdAt }] of the corrections that page showed.
 */
const findUnseenCorrections = (stored = [], seen = null) => {
  if (!Array.isArray(seen)) return [];
  const seenById = new Map(seen.filter((c) => c?.id).map((c) => [String(c.id), toTime(c.createdAt)]));
  return stored.filter(
    (c) =>
      c?.status === 'Pending' &&
      (!seenById.has(c.id) || seenById.get(c.id) !== toTime(c.createdAt))
  );
};

module.exports = {
  STATES,
  ACTIONS,
  TRANSITIONS,
  CONFLICT_MESSAGE,
  getTemplateState,
  getNextState,
  isTemplateOwner,
  canViewTemplate,
  canEditDetails,
  canDeleteTemplate,
  checkTransition,
  versionFilter,
  findUnseenCorrections,
  mergeCorrections
};
