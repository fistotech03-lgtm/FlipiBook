const ACTION_BY_TYPE = {
  template_submitted: 'Submitted',
  corrections_submitted: 'Submitted',
  corrections_sent: 'Sent',
  corrections_updated: 'Updated',
  corrections_completed: 'Completed',
  template_admin_approved: 'Approved',
  template_approved: 'Approved',
  template_rejected: 'Rejected',
  template_published: 'Published',
  template_unpublished: 'Unpublished',
  template_reopened: 'Moved to correction',
};

/** "Approved by Priya (FLIPI_ADMI0001)": the user id tells apart accounts with the same name. */
export const getNotificationByline = ({ type, actorName, actorUserId }) => {
  if (!actorName) return '';
  const who = actorUserId ? `${actorName} (${actorUserId})` : actorName;
  return `${ACTION_BY_TYPE[type] || 'Done'} by ${who}`;
};
