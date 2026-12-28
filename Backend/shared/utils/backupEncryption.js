const { createHash, createPublicKey, randomBytes, webcrypto: { subtle } } = require('node:crypto');
const { BSON } = require('mongoose').mongo;
const { parsePemKey, readSecretEnv } = require('./securityConfig');

// Only the secondary mirror uses this policy. Keep identifiers available for
// upserts and deletion audits. Never transform a live Mongoose document.
const protectedFields = new Map([
  ['users', ['password', 'otp', 'deviceLogoutOtp']],
  ['Profiles', ['mobile', 'city', 'state', 'pincode', 'socials']],
  ['leads', ['leadData', 'internalNotes', 'viewerIp', 'timeline']],
  ['loginlogs', ['ipAddress', 'location', 'userAgent', 'currentTokenHash']],
  ['customizedsettings', ['Visibility']]
]);

const rsa = { name: 'RSA-OAEP', hash: 'SHA-256' };
const aes = { name: 'AES-GCM', length: 256 };
let cachedRecipient;

function backupEncryptionConfigured() {
  return Boolean(cachedRecipient || process.env.BACKUP_ENCRYPTION_PUBLIC_KEY ||
    process.env.BACKUP_ENCRYPTION_PUBLIC_KEY_FILE || process.env.BACKUP_ENCRYPTION_REQUIRED === 'true');
}

function getBackupRecipient() {
  if (cachedRecipient) return cachedRecipient;
  // Existing mirrors retain their format until a recovery key is configured.
  // Pin REQUIRED after rollout so a missing secret cannot downgrade new writes.
  if (!backupEncryptionConfigured()) return null;
  const pem = parsePemKey(readSecretEnv('BACKUP_ENCRYPTION_PUBLIC_KEY'));
  if (!pem || !/^-----BEGIN (RSA )?PUBLIC KEY-----/.test(pem)) {
    throw new Error('Backups require BACKUP_ENCRYPTION_PUBLIC_KEY or its _FILE setting');
  }
  const key = createPublicKey(pem);
  if (key.asymmetricKeyType !== 'rsa' || key.asymmetricKeyDetails.modulusLength < 2048) {
    throw new Error('Backup encryption requires a dedicated RSA public key of at least 2048 bits');
  }
  const jwtKey = require('./jwtContract').loadPublicKey();
  if (jwtKey && key.equals(createPublicKey(jwtKey))) {
    throw new Error('Backup encryption must use a separate key from JWT signing');
  }
  cachedRecipient = {
    kid: createHash('sha256').update(key.export({ type: 'spki', format: 'der' })).digest('hex'),
    key: key.toCryptoKey(rsa, false, ['wrapKey'])
  };
  return cachedRecipient;
}

function params(collection, id, field, kid, iv) {
  if (id == null || iv.length !== 12) throw new Error('Invalid backup context');
  return {
    name: aes.name, iv, tagLength: 128,
    additionalData: BSON.serialize({ scope: 'flipibook-backup', v: 1, collection, id, field, kid })
  };
}

function fieldsFor(collection, doc) {
  return (protectedFields.get(collection) || []).filter(field => Object.hasOwn(doc, field));
}

async function protectBackupDocument(collection, doc) {
  const fields = fieldsFor(collection, doc);
  if (!fields.length) return doc;
  const recipient = getBackupRecipient();
  if (!recipient) return doc;
  const { kid, key } = recipient;
  // One fresh data key and one RSA wrap per write. Independent IVs let MongoDB
  // update a projected field without replacing other fields from earlier writes.
  const dataKey = await subtle.generateKey(aes, true, ['encrypt']);
  const wrappedKey = Buffer.from(await subtle.wrapKey('raw', dataKey, key, rsa));
  const result = { ...doc };
  await Promise.all(fields.map(async field => {
    const iv = randomBytes(12);
    const ciphertext = await subtle.encrypt(
      params(collection, doc._id, field, kid, iv), dataKey, BSON.serialize({ value: doc[field] })
    );
    // WebCrypto appends the 16-byte authentication tag to the ciphertext.
    result[field] = { v: 1, kid, wrappedKey, iv, ciphertext: Buffer.from(ciphertext) };
  }));
  return result;
}

// MongoDB returns BSON Binary by default and Buffer with promoteBuffers enabled.
function bytes(value) {
  if (value instanceof BSON.Binary) return value.value();
  if (Buffer.isBuffer(value)) return value;
  throw new Error('Invalid encrypted backup field');
}

// Offline recovery only. The online service never loads a recovery private key.
async function recoverBackupDocument(collection, doc, privateKeyFor) {
  const result = { ...doc };
  const keys = new Map();
  for (const field of fieldsFor(collection, doc)) {
    const envelope = doc[field];
    if (envelope?.v !== 1 || typeof envelope.kid !== 'string' || !/^[a-f0-9]{64}$/.test(envelope.kid)) {
      throw new Error('Unsupported backup field format');
    }
    const { kid, wrappedKey, iv, ciphertext } = envelope;
    const wrapped = bytes(wrappedKey);
    const cacheKey = kid + wrapped.toString('base64');
    if (!keys.has(cacheKey)) {
      const privateKey = await privateKeyFor(kid);
      const key = privateKey.toCryptoKey(rsa, false, ['unwrapKey']);
      const dataKey = await subtle.unwrapKey('raw', wrapped, key, rsa, aes, false, ['decrypt']);
      if (dataKey.algorithm.length !== 256) throw new Error('Invalid backup data key');
      keys.set(cacheKey, dataKey);
    }
    const plaintext = await subtle.decrypt(
      params(collection, doc._id, field, kid, bytes(iv)), keys.get(cacheKey), bytes(ciphertext)
    );
    result[field] = BSON.deserialize(Buffer.from(plaintext)).value;
  }
  return result;
}

module.exports = {
  backupEncryptionConfigured, getBackupRecipient, protectBackupDocument, recoverBackupDocument
};
