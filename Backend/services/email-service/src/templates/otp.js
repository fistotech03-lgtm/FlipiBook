const { escapeHtml, isEmail, isHeader } = require('../validation');

const templates = {
  signup: {
    subject: 'Verify your Flipbook account',
    title: 'Welcome to Flipbook',
    label: 'Registration Verification Code',
    intro: 'Thank you for registering with Flipbook. Please verify your email address to complete your account creation',
    warning: 'If you did not initiate this registration, please safely ignore this email.'
  },
  'password-reset': {
    subject: 'Flipbook Password Reset Code',
    intro: 'We received a request to reset the password for your Flipbook account'
  },
  'admin-password-reset': {
    subject: 'FlipiBook Admin Password Reset Code',
    title: 'FlipiBook Admin',
    intro: 'We received a request to reset the password for your FlipiBook admin account',
    warning: 'If you did not request this code, ignore this email and tell your Super Admin. Never share the code.'
  },
  'add-password': {
    subject: 'Add a password to your Flipbook account',
    intro: 'We received a request to add a password to your Flipbook account'
  },
  'device-logout': {
    subject: 'Confirm device sign-out for Flipbook',
    intro: 'We received a request to sign out active devices from your Flipbook account'
  },
  visibility: {
    subject: 'Flipbook visibility verification code',
    intro: 'We received a request to change the access settings of a flipbook on your account'
  }
};

function otpMessage({ type, to, otp, name = '' }) {
  if (!Object.hasOwn(templates, type) || !isEmail(to) || typeof otp !== 'string' ||
      !(type === 'visibility' ? /^\d{4}$/ : /^\d{6}$/).test(otp) || !isHeader(name)) {
    throw new Error('Invalid verification request');
  }
  const {
    subject, intro, title = 'Flipbook', label = 'Your Verification Code',
    warning = 'If you did not request this code, please safely ignore this email.'
  } = templates[type];
  const greeting = type === 'signup' && name ? `Hello ${name},` : 'Hello,';
  return {
    to,
    subject,
    text: `${greeting}\n\n${intro} (${to}).\n\nYour verification code is: ${otp}\n\nThis code will expire in 10 minutes.\n\n${warning}\n\n© ${new Date().getFullYear()} Flipbook. All rights reserved.`,
    html: `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <style>
          body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f4f4f7; color: #333333; margin: 0; padding: 0; }
          .container { max-width: 520px; margin: 40px auto; background-color: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 16px rgba(0, 0, 0, 0.08); }
          .header { background: linear-gradient(135deg, #EC5137 0%, #F07037 100%); padding: 32px 24px; text-align: center; color: #ffffff; }
          .header h1 { margin: 0; font-size: 24px; font-weight: 700; letter-spacing: 0.5px; }
          .content { padding: 32px 28px; line-height: 1.6; }
          .otp-card { background-color: #FFF5F2; border: 2px dashed #EC5137; border-radius: 10px; padding: 22px 16px; text-align: center; margin: 24px 0; }
          .otp-code { font-size: 36px; font-weight: 800; letter-spacing: 8px; color: #EC5137; font-family: Consolas, 'Courier New', Courier, monospace; user-select: all; -webkit-user-select: all; -moz-user-select: all; -ms-user-select: all; cursor: pointer; display: inline-block; padding: 6px 14px; background: #ffffff; border-radius: 8px; border: 1px solid #fed7cc; }
          .footer { background-color: #fafafa; padding: 18px 24px; text-align: center; font-size: 12px; color: #888888; border-top: 1px solid #eeeeee; }
        </style>
      </head>
      <body>
        <div class="container">
          <div class="header">
            <h1>${title}</h1>
          </div>
          <div class="content">
            <p style="font-size: 16px; margin-top: 0;">${escapeHtml(greeting)}</p>
            <p style="font-size: 14px; color: #555555;">${intro} (<strong>${escapeHtml(to)}</strong>).</p>
            <div class="otp-card">
              <span style="font-size: 12px; text-transform: uppercase; color: #777777; font-weight: 700; display: block; margin-bottom: 10px; letter-spacing: 0.5px;">${label}</span>
              <div class="otp-code" title="Click to select code">${otp}</div>
              <span style="font-size: 11px; color: #999999; display: block; margin-top: 8px;">(Click or tap code to select & copy) &bull; Valid for 10 minutes</span>
            </div>
            <p style="font-size: 13px; color: #777777;">${warning}</p>
          </div>
          <div class="footer">
            &copy; ${new Date().getFullYear()} Flipbook. All rights reserved.
          </div>
        </div>
      </body>
      </html>
    `
  };
}

module.exports = { otpMessage };
