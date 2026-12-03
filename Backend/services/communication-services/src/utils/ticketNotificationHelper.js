const NOTIFICATION_SERVICE_URL = process.env.NOTIFICATION_SERVICE_URL || 'http://127.0.0.1:5010';

/**
 * Best-effort non-blocking notification dispatch for Support Ticket replies.
 */
const notifyTicketReply = async ({
  recipientEmail,
  actorEmail,
  actorName,
  ticketId,
  ticketSubject,
  messagePreview,
  senderRole
}) => {
  if (!recipientEmail) return;
  try {
    await fetch(`${NOTIFICATION_SERVICE_URL}/api/notifications/internal/ticket-reply`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        recipientEmail,
        actorEmail,
        actorName,
        ticketId,
        ticketSubject,
        messagePreview,
        senderRole
      }),
      signal: AbortSignal.timeout(3000)
    });
  } catch (err) {
    console.warn('[TicketNotification] Failed to dispatch ticket reply notification:', err.message);
  }
};

module.exports = { notifyTicketReply };
