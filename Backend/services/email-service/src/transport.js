const nodemailer = require('nodemailer');
const { readSecretEnv } = require('../../../shared/utils/securityConfig');
const { isEmail, isHeader } = require('./validation');

function createDelivery() {
  const user = readSecretEnv('EMAIL_USER');
  const password = readSecretEnv('EMAIL_APP_PASSWORD');
  const host = process.env.SMTP_HOST?.trim();
  const port = host ? Number(process.env.SMTP_PORT || 587) : 465;
  const address = process.env.EMAIL_FROM?.trim() || (isEmail(user) ? user : 'noreply@flipibook.com');
  const name = process.env.EMAIL_FROM_NAME?.trim() || 'Flipbook';
  if (!user || !password || !isEmail(address) || !isHeader(name) ||
      !Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('Invalid sender or SMTP configuration');
  }

  const pool = maxConnections => nodemailer.createTransport({
    host: host || 'smtp.gmail.com',
    port,
    secure: port === 465,
    requireTLS: port !== 465,
    tls: { minVersion: 'TLSv1.2', rejectUnauthorized: true },
    auth: { user, pass: host ? password : password.replace(/\s+/g, '') },
    disableFileAccess: true,
    disableUrlAccess: true,
    pool: true,
    maxConnections,
    maxMessages: 100,
    maxRequeues: 0,
    dnsTimeout: 3000,
    connectionTimeout: 5000,
    greetingTimeout: 4000,
    socketTimeout: 10000
  });

  // Keep bulk lead traffic out of the verification queue.
  const verification = pool(3);
  const leads = pool(2);
  return {
    verify: () => verification.verify(),
    async send({ senderName, to, cc, subject, text, html }, group) {
      const transport = group === 'otp' ? verification : leads;
      const info = await transport.sendMail({
        from: { name: senderName || name, address },
        to: { address: to },
        cc: cc?.map(address => ({ address })),
        subject, text, html
      });
      if (!info.accepted?.length || info.rejected?.length) throw new Error('Recipient rejected');
    },
    close() {
      verification.close();
      leads.close();
    }
  };
}

module.exports = { createDelivery };
