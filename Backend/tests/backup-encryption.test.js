const test = require('node:test');
const assert = require('node:assert/strict');
const { generateKeyPairSync, privateDecrypt, constants, createDecipheriv } = require('node:crypto');
const mongoose = require('mongoose');
const { BSON } = mongoose.mongo;
const { protectBackupDocument, recoverBackupDocument } = require('../shared/utils/backupEncryption');

const makePair = () => generateKeyPairSync('rsa', { modulusLength: 2048 });
const publicPem = pair => pair.publicKey.export({ type: 'spki', format: 'pem' });
const recovery = makePair();
const signing = makePair();
process.env.RSA_PUBLIC_KEY = publicPem(signing);
const lead = {
  _id: new BSON.ObjectId(), v_id: 'book-id', leadData: { email: 'example@example.test' },
  internalNotes: [{ text: 'Private', createdAt: new Date(), _id: new BSON.ObjectId() }]
};
const recover = doc => recoverBackupDocument('leads', doc, () => recovery.privateKey);

test('live lead mirroring waits for the encrypted rollout', async t => {
  delete process.env.BACKUP_ENCRYPTION_PUBLIC_KEY;
  delete process.env.BACKUP_ENCRYPTION_PUBLIC_KEY_FILE;
  delete process.env.BACKUP_ENCRYPTION_REQUIRED;
  const Lead = require('../shared/models/Lead');
  const sync = t.mock.method(require('../shared/backupService'), 'syncLead', () => {});
  const doc = new Lead(lead);
  const hooks = Lead.schema.s.hooks;
  await hooks.execPost('save', doc, [doc]);
  assert.equal(sync.mock.callCount(), 0);
  process.env.BACKUP_ENCRYPTION_PUBLIC_KEY = publicPem(recovery);
  await hooks.execPost('save', doc, [doc]);
  await hooks.execPost('findOneAndUpdate', {}, [doc]);
  assert.equal(sync.mock.callCount(), 2);
});

test('legacy mode preserves the existing mirror, configured key errors never return plaintext', async () => {
  delete process.env.BACKUP_ENCRYPTION_PUBLIC_KEY;
  delete process.env.BACKUP_ENCRYPTION_PUBLIC_KEY_FILE;
  delete process.env.BACKUP_ENCRYPTION_REQUIRED;
  assert.equal(await protectBackupDocument('leads', lead), lead);
  process.env.BACKUP_ENCRYPTION_REQUIRED = 'true';
  await assert.rejects(protectBackupDocument('leads', lead), /BACKUP_ENCRYPTION_PUBLIC_KEY/);
  process.env.BACKUP_ENCRYPTION_PUBLIC_KEY = 'invalid';
  await assert.rejects(protectBackupDocument('leads', lead), /BACKUP_ENCRYPTION_PUBLIC_KEY/);
  process.env.BACKUP_ENCRYPTION_PUBLIC_KEY = publicPem(signing);
  await assert.rejects(protectBackupDocument('leads', lead), /separate key/);
  // An unrelated backup never needs a key, even if the configured key is wrong.
  assert.equal(await protectBackupDocument('flipbooks', lead), lead);
});

test('selected fields round-trip through MongoDB BSON without changing the live record', async () => {
  process.env.BACKUP_ENCRYPTION_PUBLIC_KEY = publicPem(recovery);
  const encrypted = await protectBackupDocument('leads', lead);
  const second = await protectBackupDocument('leads', lead);
  assert.deepEqual(encrypted.leadData.wrappedKey, encrypted.internalNotes.wrappedKey);
  assert.notDeepEqual(encrypted.leadData.iv, encrypted.internalNotes.iv);
  assert.notDeepEqual(encrypted.leadData.wrappedKey, second.leadData.wrappedKey);
  assert.equal(encrypted.v_id, lead.v_id);
  assert.equal(lead.leadData.email, 'example@example.test');
  const stored = BSON.serialize(encrypted);
  assert.equal(stored.includes(lead.leadData.email), false);
  assert.deepEqual(await recover(BSON.deserialize(stored)), lead);
  // A partial update may leave fields written under two different data keys.
  assert.deepEqual(await recover({ ...encrypted, leadData: second.leadData }), lead);
});

test('independent Node crypto reader confirms RSA-OAEP-256 wraps only a 32-byte AES-GCM key', async () => {
  process.env.BACKUP_ENCRYPTION_PUBLIC_KEY = publicPem(recovery);
  const { leadData } = await protectBackupDocument('leads', lead);
  const key = privateDecrypt({
    key: recovery.privateKey, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256'
  }, leadData.wrappedKey);
  assert.equal(key.length, 32);
  assert.equal(leadData.iv.length, 12);
  const reader = createDecipheriv('aes-256-gcm', key, leadData.iv, { authTagLength: 16 });
  reader.setAAD(BSON.serialize({
    scope: 'flipibook-backup', v: 1, collection: 'leads', id: lead._id, field: 'leadData', kid: leadData.kid
  }));
  reader.setAuthTag(leadData.ciphertext.subarray(-16));
  const data = Buffer.concat([reader.update(leadData.ciphertext.subarray(0, -16)), reader.final()]);
  assert.deepEqual(BSON.deserialize(data).value, lead.leadData);
});

test('recovery rejects wrong keys, modified data, tags, and fields moved between documents', async () => {
  process.env.BACKUP_ENCRYPTION_PUBLIC_KEY = publicPem(recovery);
  const doc = await protectBackupDocument('leads', lead);
  await assert.rejects(recoverBackupDocument('leads', doc, () => signing.privateKey));
  await assert.rejects(recover({ ...doc, _id: new BSON.ObjectId() }));
  await assert.rejects(recover({ ...doc, leadData: doc.internalNotes }));
  await assert.rejects(recover(lead));
  for (const prop of ['ciphertext', 'iv', 'wrappedKey']) {
    const changed = Buffer.from(doc.leadData[prop]);
    changed[changed.length - 1] ^= 1;
    await assert.rejects(recover({ ...doc, leadData: { ...doc.leadData, [prop]: changed } }));
  }
});

test('live backups and deletion audits protect the same fields as bulk sync', { timeout: 3000 }, async t => {
  process.env.BACKUP_ENCRYPTION_PUBLIC_KEY = publicPem(recovery);
  process.env.BACKUP_MONGO_URI = 'mock-backup';
  process.env.MONGO_URI = 'mock-primary';
  const docs = {
    users: { _id: lead._id, password: 'example hash', otp: { expiresAt: new Date() } },
    Profiles: { _id: lead._id, mobile: '00000' },
    leads: lead,
    loginlogs: { _id: lead._id, ipAddress: '127.0.0.1' },
    customizedsettings: { _id: lead._id, Visibility: { accessKey: 'dummy' } }
  };
  const bulk = {};
  const writes = [];
  const done = Promise.withResolvers();
  const mockConnection = {
    name: 'test',
    readyState: 1, on() {}, async asPromise() { return this; }, async close() {},
    collection: name => ({
      updateOne(query, update) {
        writes.push([name, update.$set]);
        if (writes.length === 6) done.resolve();
      }
    }),
    db: {
      createCollection() {},
      collection: name => ({
        find: () => docs[name] ? [docs[name]] : [],
        replaceOne(query, doc) { bulk[name] = doc; }
      })
    }
  };
  t.mock.method(mongoose, 'createConnection', () => mockConnection);
  t.mock.method(require('dotenv'), 'config', () => ({}));
  const backups = require('../shared/backupService');
  backups.syncUser(docs.users);
  backups.syncProfile(docs.Profiles);
  backups.syncLoginLog(docs.loginlogs);
  backups.syncCustomizedSettings(docs.customizedsettings);
  backups.syncLead(lead);
  backups.recordLeadDeletion(lead);
  await done.promise;
  await require('../shared/syncInitialBackup')();
  assert.equal(Object.keys(bulk).length, 5);
  assert.ok(writes.some(([name, doc]) => name === 'leads' && doc.isDeleted));
  for (const [name, doc] of [...writes, ...Object.entries(bulk)]) {
    const restored = await recoverBackupDocument(name, doc, () => recovery.privateKey);
    for (const [field, value] of Object.entries(docs[name])) {
      assert.deepEqual(restored[field], value);
      if (!['_id', 'v_id'].includes(field)) assert.equal(doc[field].v, 1);
    }
  }
});
