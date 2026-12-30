const { randomBytes } = require('node:crypto');
const path = require('node:path');
const dotenv = require('dotenv');

const smtpKeys = [
  'SMTP_HOST', 'SMTP_PORT', 'EMAIL_USER', 'EMAIL_USER_FILE', 'EMAIL_APP_PASSWORD',
  'EMAIL_APP_PASSWORD_FILE', 'EMAIL_FROM', 'EMAIL_FROM_NAME'
];

function createChildEnvironment() {
  const config = { ...process.env };
  dotenv.config({ path: path.resolve(__dirname, '../.env'), processEnv: config, quiet: true });
  const localGatewaySecret = config.NODE_ENV !== 'production' && !config.GATEWAY_INTERNAL_SECRET && !config.GATEWAY_INTERNAL_SECRET_FILE
    ? randomBytes(32).toString('hex') : null;
  const auth = randomBytes(32).toString('hex');
  const editor = randomBytes(32).toString('hex');
  const admin = randomBytes(32).toString('hex');
  const port = config.EMAIL_SERVICE_PORT || '5012';
  const mail = { EMAIL_SUPERVISED: '1', EMAIL_SERVICE_PORT: port, EMAIL_AUTH_SECRET: auth, EMAIL_EDITOR_SECRET: editor, EMAIL_ADMIN_SECRET: admin };
  for (const key of [...smtpKeys, 'NODE_ENV', 'NODE_EXTRA_CA_CERTS', 'PATH', 'TZ', 'HOME', 'LANG']) {
    if (config[key] !== undefined) mail[key] = config[key];
  }

  return (name) => {
    if (name === 'EMAIL') return mail;
    // Empty values prevent each service's dotenv bootstrap from reloading SMTP credentials.
    const env = { ...process.env, EMAIL_SERVICE_PORT: port };
    if (localGatewaySecret) env.GATEWAY_INTERNAL_SECRET = localGatewaySecret;
    for (const key of smtpKeys) env[key] = '';
    if (name !== 'AUTH') {
      env.RSA_PRIVATE_KEY = '';
      env.RSA_PRIVATE_KEY_FILE = '';
    }
    if (name !== 'PAYMENT') {
      env.RAZORPAY_KEY_SECRET = '';
      env.RAZORPAY_WEBHOOK_SECRET = '';
    }
    env.EMAIL_AUTH_SECRET = name === 'AUTH' ? auth : '';
    env.EMAIL_EDITOR_SECRET = name === 'CUSTOM_ED' ? editor : '';
    env.EMAIL_ADMIN_SECRET = name === 'ADMIN_USER' ? admin : '';
    env.EMAIL_AUTH_SECRET_FILE = '';
    env.EMAIL_ADMIN_SECRET_FILE = '';
    env.EMAIL_EDITOR_SECRET_FILE = '';
    return env;
  };
}

module.exports = { createChildEnvironment };
