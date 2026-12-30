#!/usr/bin/env node
/**
 * Replaces readable staff passwords in `adminusers` with bcrypt hashes. Safe to run more than once.
 * Converted accounts keep their current password. Settings recommends a new one.
 * Usage:
 *   node Backend/scripts/hash_admin_passwords.js            (dry run, changes nothing)
 *   node Backend/scripts/hash_admin_passwords.js --apply
 */
const path = require('path');
const { isPasswordHash, hashPassword } = require('../shared/utils/adminPassword');

const hashReadablePasswords = async (collection, { apply = false, log = console.log } = {}) => {
  const summary = { total: 0, alreadyHashed: 0, missing: 0, readable: 0, converted: 0, changedMeanwhile: 0 };
  const accounts = await collection.find({}, { projection: { userId: 1, password: 1 } }).toArray();

  for (const account of accounts) {
    const label = account.userId || String(account._id);
    summary.total += 1;
    if (!account.password) {
      summary.missing += 1;
      log(`  ${label}: no password set, needs a reset by Super Admin`);
      continue;
    }
    if (isPasswordHash(account.password)) {
      summary.alreadyHashed += 1;
      continue;
    }
    summary.readable += 1;
    if (!apply) {
      log(`  ${label}: readable password, would be converted`);
      continue;
    }
    // Matching the old value avoids overwriting a password changed while this script runs
    const result = await collection.updateOne(
      { _id: account._id, password: account.password },
      { $set: { password: await hashPassword(String(account.password)), mustChangePassword: true } }
    );
    if (result.modifiedCount === 1) summary.converted += 1;
    else summary.changedMeanwhile += 1;
    log(`  ${label}: ${result.modifiedCount === 1 ? 'converted' : 'changed meanwhile, skipped'}`);
  }
  return summary;
};

const run = async () => {
  require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
  const mongoose = require('mongoose');
  const args = process.argv.slice(2);
  const unknown = args.filter((arg) => !['--apply', '--dry-run'].includes(arg));
  if (unknown.length > 0) throw new Error(`Unknown option: ${unknown.join(', ')}`);
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI is required.');

  const apply = args.includes('--apply') && !args.includes('--dry-run');
  await mongoose.connect(process.env.MONGO_URI);
  try {
    const { host, name } = mongoose.connection;
    console.log(`[Admin passwords] ${apply ? 'APPLY' : 'DRY RUN'} on database "${name}" at ${host}`);
    console.log(await hashReadablePasswords(mongoose.connection.db.collection('adminusers'), { apply }));
  } finally {
    await mongoose.disconnect();
  }
};

if (require.main === module) {
  run().catch((err) => {
    console.error('[Admin passwords] Failed:', err.message);
    process.exitCode = 1;
  });
}

module.exports = { hashReadablePasswords };
