const { isEmail, isHeader, escapeHtml, isRecord } = require('../validation');

const formatLeadDataRows = (leadData) => {
  if (!leadData || typeof leadData !== 'object') return '';
  return Object.entries(leadData).map(([key, val]) => {
    if (Array.isArray(val) && val.length > 0 && typeof val[0] === 'object' && val[0] !== null) {
      const productCardsHtml = val.filter(isRecord).map(item => {
        const name = escapeHtml(item.name || item.title || 'Product');
        const qty = item.quantity ? `Qty: ${item.quantity}` : 'Qty: 1';
        const category = item.category ? `<span style="display: block; font-size: 11px; color: #718096; margin-top: 2px;">Category: ${escapeHtml(item.category)}</span>` : '';
        const imgTag = typeof item.image === 'string' && /^https:\/\/[^\s]+$/i.test(item.image)
          ? `<img src="${escapeHtml(item.image)}" alt="${name}" style="width: 48px; height: 48px; object-fit: cover; border-radius: 6px; border: 1px solid #e2e8f0; display: block;" />`
          : `<div style="width: 48px; height: 48px; background-color: #edf2f7; border-radius: 6px; border: 1px solid #e2e8f0; display: flex; align-items: center; justify-content: center; color: #a0aec0; font-size: 20px; line-height: 48px; text-align: center;">&#128230;</div>`;

        return `
          <table width="100%" cellpadding="0" cellspacing="0" style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; margin-bottom: 8px; overflow: hidden;">
            <tr>
              <td width="60" style="padding: 10px; vertical-align: middle;">
                ${imgTag}
              </td>
              <td style="padding: 10px 10px 10px 0; vertical-align: middle;">
                <span style="font-size: 14px; font-weight: 600; color: #1a202c; display: block;">${name}</span>
                ${category}
              </td>
              <td align="right" style="padding: 10px 14px; vertical-align: middle; white-space: nowrap;">
                <span style="display: inline-block; padding: 4px 10px; background-color: #e0e7ff; color: #4338ca; border-radius: 12px; font-size: 12px; font-weight: 600;">
                  ${escapeHtml(qty)}
                </span>
              </td>
            </tr>
          </table>
        `;
      }).join('');

      return `
        <tr>
          <td style="padding: 14px 16px; border-bottom: 1px solid #edf2f7; font-size: 13px; font-weight: 600; color: #4a5568; background-color: #f8fafc; width: 35%; vertical-align: top;">
            ${escapeHtml(key)}
          </td>
          <td style="padding: 14px 16px; border-bottom: 1px solid #edf2f7; background-color: #ffffff; vertical-align: top;">
            ${productCardsHtml}
          </td>
        </tr>
      `;
    }

    let displayVal = val;
    if (Array.isArray(val)) {
      displayVal = val.map(item => String(item)).join(', ');
    } else if (typeof val === 'object' && val !== null) {
      displayVal = JSON.stringify(val);
    }

    return `
      <tr>
        <td style="padding: 12px 16px; border-bottom: 1px solid #edf2f7; font-size: 13px; font-weight: 600; color: #4a5568; background-color: #f8fafc; width: 35%; vertical-align: top;">
          ${escapeHtml(key)}
        </td>
        <td style="padding: 12px 16px; border-bottom: 1px solid #edf2f7; font-size: 14px; color: #1a202c; background-color: #ffffff; vertical-align: top;">
          ${escapeHtml(displayVal || '—')}
        </td>
      </tr>
    `;
  }).join('');
};

const generateAdminLeadEmailHtml = ({ flipbookName, leadId, leadData, submittedAt, customMessage }) => {
  const formattedDate = new Date(submittedAt || Date.now()).toLocaleString('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short'
  });

  const introParagraph = customMessage && customMessage.trim()
    ? `<p style="margin: 0 0 18px 0; font-size: 15px; line-height: 1.6; color: #334155; white-space: pre-line;">${escapeHtml(customMessage.trim())}</p>`
    : `<p style="margin: 0 0 18px 0; font-size: 15px; line-height: 1.5; color: #4a5568;">
        A viewer submitted their details on your flipbook <strong>"${escapeHtml(flipbookName)}"</strong>. Below are the details captured:
      </p>`;

  return `
    <!DOCTYPE html>
    <html lang="en">
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>New Lead Captured</title>
    </head>
    <body style="margin: 0; padding: 0; background-color: #f0f4f8; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #2d3748;">
      <table width="100%" cellpadding="0" cellspacing="0" style="background-color: #f0f4f8; padding: 30px 10px;">
        <tr>
          <td align="center">
            <table width="100%" cellpadding="0" cellspacing="0" style="max-width: 620px; background-color: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 10px 25px -5px rgba(0, 0, 0, 0.05), 0 8px 10px -6px rgba(0, 0, 0, 0.01); border: 1px solid #e2e8f0;">
              <tr>
                <td style="background: linear-gradient(135deg, #4A3AFF 0%, #3026B9 100%); padding: 32px 30px; text-align: left;">
                  <table width="100%" cellpadding="0" cellspacing="0">
                    <tr>
                      <td>
                        <span style="display: inline-block; padding: 4px 10px; background: rgba(255, 255, 255, 0.2); border-radius: 20px; font-size: 11px; font-weight: 700; color: #ffffff; text-transform: uppercase; letter-spacing: 1px; margin-bottom: 8px;">
                          New Lead Notification
                        </span>
                        <h1 style="margin: 0; color: #ffffff; font-size: 22px; font-weight: 700; line-height: 1.3;">
                          ${escapeHtml(flipbookName)}
                        </h1>
                        <p style="margin: 6px 0 0 0; color: #e0e7ff; font-size: 13px;">
                          Lead ID: <strong>#${escapeHtml(leadId)}</strong> &bull; ${escapeHtml(formattedDate)}
                        </p>
                      </td>
                    </tr>
                  </table>
                </td>
              </tr>
              <tr>
                <td style="padding: 28px 30px 28px 30px;">
                  ${introParagraph}
                  <table width="100%" cellpadding="0" cellspacing="0" style="border-collapse: collapse; border: 1px solid #e2e8f0; border-radius: 8px; overflow: hidden;">
                    ${formatLeadDataRows(leadData)}
                  </table>
                </td>
              </tr>
              <tr>
                <td style="background-color: #f8fafc; padding: 20px 30px; text-align: center; border-top: 1px solid #e2e8f0; font-size: 12px; color: #94a3b8;">
                  <p style="margin: 0 0 4px 0;">This email was sent automatically by Flipibook Lead Capture System.</p>
                  <p style="margin: 0;">&copy; ${new Date().getFullYear()} Flipibook. All rights reserved.</p>
                </td>
              </tr>
            </table>
          </td>
        </tr>
      </table>
    </body>
    </html>
  `;
};

const generateViewerConfirmationEmailHtml = ({ flipbookName, leadData, contactPersonName, customMessage }) => {
  const customMessageBody = customMessage && customMessage.trim()
    ? `<p style="margin: 0 0 20px 0; font-size: 15px; line-height: 1.6; color: #4a5568; white-space: pre-line;">${escapeHtml(customMessage.trim())}</p>`
    : `<p style="margin: 0 0 20px 0; font-size: 15px; line-height: 1.6; color: #4a5568;">
        Thank you for your interest. Our team has received your inquiry details and will review and get in touch with you shortly.
      </p>`;

  return `
    <!DOCTYPE html>
    <html lang="en">
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>Thank you for reaching out</title>
    </head>
    <body style="margin: 0; padding: 0; background-color: #f0f4f8; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #2d3748;">
      <table width="100%" cellpadding="0" cellspacing="0" style="background-color: #f0f4f8; padding: 30px 10px;">
        <tr>
          <td align="center">
            <table width="100%" cellpadding="0" cellspacing="0" style="max-width: 600px; background-color: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 10px 25px -5px rgba(0, 0, 0, 0.05); border: 1px solid #e2e8f0;">
              <tr>
                <td style="background: linear-gradient(135deg, #4A3AFF 0%, #3026B9 100%); padding: 36px 30px; text-align: center;">
                  <div style="display: inline-block; width: 48px; height: 48px; line-height: 48px; background: rgba(255, 255, 255, 0.2); border-radius: 50%; color: #ffffff; font-size: 24px; margin-bottom: 12px;">
                    &#10003;
                  </div>
                  <h1 style="margin: 0; color: #ffffff; font-size: 24px; font-weight: 700;">
                    Thank You for Your Submission!
                  </h1>
                  <p style="margin: 8px 0 0 0; color: #e0e7ff; font-size: 14px;">
                    We have successfully received your inquiry for <strong>${escapeHtml(flipbookName)}</strong>.
                  </p>
                </td>
              </tr>
              <tr>
                <td style="padding: 30px;">
                  <p style="margin: 0 0 16px 0; font-size: 15px; line-height: 1.6; color: #4a5568;">
                    Hi${contactPersonName ? ` <strong>${escapeHtml(contactPersonName)}</strong>` : ''},
                  </p>
                  ${customMessageBody}

                  <div style="margin: 20px 0; padding: 18px 20px; background-color: #f8fafc; border-radius: 8px; border: 1px solid #edf2f7;">
                    <h3 style="margin: 0 0 12px 0; font-size: 13px; font-weight: 700; color: #64748b; text-transform: uppercase; letter-spacing: 0.5px;">
                      Summary of Your Request
                    </h3>
                    <table width="100%" cellpadding="0" cellspacing="0" style="border-collapse: collapse;">
                      ${formatLeadDataRows(leadData)}
                    </table>
                  </div>

                  <p style="margin: 20px 0 0 0; font-size: 14px; line-height: 1.6; color: #718096;">
                    If you have any urgent queries in the meantime, feel free to reply directly to this email.
                  </p>
                </td>
              </tr>
              <tr>
                <td style="background-color: #f8fafc; padding: 20px 30px; text-align: center; border-top: 1px solid #e2e8f0; font-size: 12px; color: #94a3b8;">
                  <p style="margin: 0 0 4px 0;">This is an automated confirmation sent on behalf of <strong>${escapeHtml(flipbookName)}</strong>.</p>
                  <p style="margin: 0;">&copy; ${new Date().getFullYear()} Flipibook. All rights reserved.</p>
                </td>
              </tr>
            </table>
          </td>
        </tr>
      </table>
    </body>
    </html>
  `;
};

function leadMessages({
  ownerEmail, flipbookName, leadId, submittedAt, leadData, viewerEmail, viewerName, notification = {}
}) {
  if (!isRecord(notification) || !isRecord(leadData) || !isHeader(flipbookName) ||
      !isHeader(leadId) || !Number.isFinite(Date.parse(submittedAt)) ||
      Object.keys(leadData).length > 100 ||
      Object.values(leadData).reduce((count, field) => count + (Array.isArray(field) ? field.length : 0), 0) > 200) {
    throw new Error('Invalid lead');
  }
  if (notification.enabled === false) return [];

  const senderName = notification.senderName?.trim() || 'Flipibook Lead Form';
  const extra = notification.additionalRecipients || [];
  if (!isHeader(senderName) || !Array.isArray(extra) || extra.length > 2) {
    throw new Error('Invalid lead settings');
  }
  const recipients = [notification.primaryRecipient || '', ...extra]
    .map(value => value.trim().toLowerCase()).filter(Boolean);
  if (!recipients.length) recipients.push(ownerEmail);
  if (!recipients.every(isEmail)) throw new Error('Invalid lead recipient');

  const [to, ...cc] = new Set(recipients);
  const name = isHeader(viewerName) ? viewerName.trim() : '';
  const values = { flipbookname: flipbookName, leadid: leadId, name: name || 'there' };
  const render = (template = '') => {
    if (typeof template !== 'string' || template.length > 5000) throw new Error('Invalid lead template');
    return template.replace(/\{(flipbookname|leadid|name)\}/gi, (_, key) => values[key.toLowerCase()]);
  };

  const messages = [{
    senderName, to, cc,
    subject: render(notification.subject?.trim() || '[New Lead Captured] - {flipbookName}'),
    html: generateAdminLeadEmailHtml({
      flipbookName, leadId, leadData, submittedAt, customMessage: render(notification.message)
    })
  }];
  if (notification.sendToViewer !== false && isEmail(viewerEmail)) {
    messages.push({
      senderName, to: viewerEmail,
      subject: render(notification.viewerSubject?.trim() || 'Thank you for reaching out - {flipbookName}'),
      html: generateViewerConfirmationEmailHtml({
        flipbookName, leadData, contactPersonName: name, customMessage: render(notification.viewerMessage)
      })
    });
  }
  if (messages.some(message => !isHeader(message.subject) || message.html.length > 512 * 1024)) {
    throw new Error('Invalid lead message');
  }
  return messages;
}

module.exports = { leadMessages };
