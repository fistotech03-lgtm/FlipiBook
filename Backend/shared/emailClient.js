const { createHmac, randomUUID } = require('node:crypto');
const { readSecretEnv } = require('./utils/securityConfig');

const EMAIL_PATH = '/internal/email';
const MAX_BYTES = 128 * 1024;
const keyNames = { auth: 'EMAIL_AUTH_SECRET', editor: 'EMAIL_EDITOR_SECRET', admin: 'EMAIL_ADMIN_SECRET' };

function emailPort() {
  const port = Number(process.env.EMAIL_SERVICE_PORT || 5012);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid EMAIL_SERVICE_PORT');
  return port;
}

function callerKey(caller) {
  const key = Object.hasOwn(keyNames, caller) && readSecretEnv(keyNames[caller]);
  if (!key || key.length < 32) throw new Error('Email service credentials unavailable');
  return key;
}

function signRequest(key, caller, timestamp, nonce, body) {
  return createHmac('sha256', key)
    .update(['POST', EMAIL_PATH, caller, timestamp, nonce, ''].join('\n'))
    .update(body).digest('hex');
}

async function sendEmail(caller, message) {
  try {
    const body = JSON.stringify(message);
    if (Buffer.byteLength(body) > MAX_BYTES) throw new Error('Payload too large');
    const timestamp = String(Date.now());
    const nonce = randomUUID();
    const response = await fetch(`http://127.0.0.1:${emailPort()}${EMAIL_PATH}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-email-caller': caller,
        'x-email-timestamp': timestamp,
        'x-email-nonce': nonce,
        'x-email-signature': signRequest(callerKey(caller), caller, timestamp, nonce, body)
      },
      body,
      redirect: 'error',
      signal: AbortSignal.timeout(20000)
    });
    if (response.status !== 204) throw new Error('Delivery failed');
  } catch {
    // Callers may return error.message to browsers. Never propagate the request or provider error.
    throw new Error('Unable to send email. Please try again later.');
  }
}

module.exports = { sendEmail, signRequest, callerKey, emailPort, EMAIL_PATH, MAX_BYTES };
