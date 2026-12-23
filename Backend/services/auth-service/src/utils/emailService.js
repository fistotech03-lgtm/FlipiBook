// Keep the existing auth helper API. Only email-service has access to SMTP.
const { sendEmail } = require('../../../../shared/emailClient');

const sendOtpEmail = (to, otp, type = 'password-reset') =>
  sendEmail('auth', { type, to, otp });

const sendSignupOtpEmail = (to, otp, name = '') =>
  sendEmail('auth', { type: 'signup', to, otp, name });

module.exports = { sendOtpEmail, sendSignupOtpEmail };
