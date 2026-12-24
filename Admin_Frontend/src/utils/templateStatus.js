/** Designer template status, the same words and colors in the list and on the details page. */

export const STATUS = Object.freeze({
  WITH_ADMIN: 'Under Review by Admin',
  UPDATED_CORRECTION: 'Updated Correction',
  CORRECTION: 'Correction Pending',
  REVIEW_PENDING: 'Review Pending',
  ADMIN_APPROVED: 'Admin Approved',
  APPROVED: 'Approved',
  PUBLISHED: 'Published',
  REJECTED: 'Rejected',
  DRAFT: 'Draft',
});

const REVIEW_STATUSES = new Set(['Under Review', 'Admin Approved', 'Approved', 'Rejected']);

/** Submitted at least once and not taken back: visible to the Admin and the Super Admin. */
export const isSubmittedTemplate = (template) =>
  Boolean(template) && (Boolean(template.hasCorrections) || REVIEW_STATUSES.has(template.status));

export const getTemplateStatusLabel = (template, isSuperAdmin) => {
  if (template?.hasCorrections) return STATUS.CORRECTION;
  switch (template?.status) {
    case 'Under Review':
      if (template.correctionResubmitted) return STATUS.UPDATED_CORRECTION;
      return isSuperAdmin ? STATUS.WITH_ADMIN : STATUS.REVIEW_PENDING;
    case 'Admin Approved':
      return isSuperAdmin ? STATUS.REVIEW_PENDING : STATUS.ADMIN_APPROVED;
    case 'Approved':
      return template.isPublished ? STATUS.PUBLISHED : STATUS.APPROVED;
    default:
      return template?.status || STATUS.DRAFT;
  }
};

/** The Super Admin's turn starts when the Admin has approved; before that they can only look. */
export const canSuperAdminAct = (template) =>
  !template?.hasCorrections && ['Admin Approved', 'Approved'].includes(template?.status);
