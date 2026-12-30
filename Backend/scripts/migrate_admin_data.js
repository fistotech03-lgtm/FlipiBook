#!/usr/bin/env node
/**
 * Cleans up `adminusers` and `adminroles` for the ID-based role link, then adds the unique indexes.
 * Safe to run more than once. Problems that need a person's decision are listed, never guessed.
 * Usage:
 *   node Backend/scripts/migrate_admin_data.js            (dry run, changes nothing)
 *   node Backend/scripts/migrate_admin_data.js --apply
 */
const path = require('path');
const { normalizeAccess } = require('../shared/utils/adminmodules');
const { nextStaffId, formatRoleId, highestRoleNumber, ROLE_ID_COUNTER } = require('../shared/utils/staffIds');

const clean = (value) => String(value ?? '').trim();
const lower = (value) => clean(value).toLowerCase();
const isSame = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const byAge = (a, b) => (String(a._id) < String(b._id) ? -1 : 1);

const listDuplicates = (records, read) => {
  const groups = new Map();
  records.forEach((record) => {
    const key = lower(read(record));
    if (key) groups.set(key, [...(groups.get(key) || []), record]);
  });
  return [...groups.values()].filter((group) => group.length > 1);
};

// Keeps only the fields whose value differs from the stored one
const changedFields = (record, next) =>
  Object.fromEntries(Object.entries(next).filter(([key, value]) => !isSame(record[key], value)));

/** Works out every change without touching the database. */
const buildPlan = (storedStaff, storedRoles) => {
  const { isSuperAdminStaff } = require('../shared/middlewares/adminAccess');
  const problems = [];
  const roles = [...storedRoles].sort(byAge);
  const staff = [...storedStaff].sort(byAge);

  let highestRole = highestRoleNumber(roles.map((role) => role.roleId));
  const usedRoleIds = new Set();
  const roleUpdates = [];
  roles.forEach((role) => {
    let roleId = clean(role.roleId);
    if (!roleId || usedRoleIds.has(roleId.toLowerCase())) {
      highestRole += 1;
      roleId = formatRoleId(highestRole);
    }
    usedRoleIds.add(roleId.toLowerCase());
    const set = changedFields(role, { roleId, Role: clean(role.Role) });
    if (Object.keys(set).length > 0) roleUpdates.push({ record: role, label: `role "${clean(role.Role)}"`, set });
  });
  listDuplicates(roles, (role) => role.Role).forEach((group) =>
    problems.push(`Role name used ${group.length} times: ${group.map((role) => `"${role.Role}"`).join(', ')}. Rename or delete all but one.`)
  );

  // A designation is normally the role name; older records may hold one of its IDs
  const findRole = (person) => {
    const designation = lower(person.designation);
    return (
      roles.find((role) => designation && lower(role.Role) === designation) ||
      roles.find((role) => designation && String(role._id) === designation) ||
      roles.find((role) => designation && lower(role.roleId) === designation) ||
      roles.find((role) => String(role._id) === clean(person.roleId))
    );
  };

  const allIds = staff.map((person) => clean(person.userId || person.userid));
  const usedIds = new Set();
  const staffUpdates = [];
  staff.forEach((person) => {
    let userId = clean(person.userId || person.userid).toUpperCase();
    const role = findRole(person);
    const designation = role ? clean(role.Role) : clean(person.designation);
    if (!userId || usedIds.has(userId)) {
      userId = nextStaffId(designation, allIds);
      allIds.push(userId);
    }
    usedIds.add(userId);

    const email = lower(person.email || person.e_mailid);
    const label = `staff ${userId}${clean(person.name) ? ` (${clean(person.name)})` : ''}`;
    if (!email) problems.push(`${label} has no email address. Add one in User Accounts.`);

    const isSuperAdmin = isSuperAdminStaff({ ...person, userId, email, designation });
    if (!isSuperAdmin && !role) {
      problems.push(`${label} has the designation "${designation}", which is not a role. Choose one in User Accounts, or create that role.`);
    }
    const hasAccess = Array.isArray(person.Access) && person.Access.length > 0;
    const access = normalizeAccess(hasAccess ? person.Access : role?.Access);
    const set = changedFields(person, {
      userId,
      ...(email ? { email } : {}),
      designation,
      roleId: !isSuperAdmin && role ? String(role._id) : '',
      isSuperAdmin,
      Access: access,
      customAccess: !isSuperAdmin && Boolean(role) && !isSame(access, normalizeAccess(role.Access))
    });
    const unset = ['userid', 'e_mailid', 'isDeleted'].filter((key) => key in person);
    if (Object.keys(set).length > 0 || unset.length > 0) staffUpdates.push({ record: person, label, set, unset });
  });

  listDuplicates(staff, (person) => person.email || person.e_mailid).forEach((group) =>
    problems.push(`Email used by ${group.length} staff accounts (${group.map((person) => clean(person.name) || String(person._id)).join(', ')}). Change or delete all but one in User Accounts.`)
  );
  if (!staff.some((person) => isSuperAdminStaff(person))) problems.push('No Super Admin account was found.');

  return { roleUpdates, staffUpdates, roleCounter: highestRole, problems };
};

const describeUpdate = ({ record, label, set, unset = [] }) => {
  const shown = Object.entries(set).map(([key, value]) =>
    key === 'Access' ? 'Access filled in' : `${key}: ${JSON.stringify(record[key]) ?? 'none'} -> ${JSON.stringify(value)}`
  );
  return `  ${label}: ${[...shown, ...unset.map((key) => `remove old field ${key}`)].join('; ')}`;
};

/** Saves the plan. Returns the records that could not be changed because of a duplicate. */
const applyPlan = async (plan, { staff, roles, counters }) => {
  const failed = [];
  for (const [collection, updates] of [[roles, plan.roleUpdates], [staff, plan.staffUpdates]]) {
    for (const { record, label, set, unset = [] } of updates) {
      const change = {
        ...(Object.keys(set).length > 0 ? { $set: set } : {}),
        ...(unset.length > 0 ? { $unset: Object.fromEntries(unset.map((key) => [key, ''])) } : {})
      };
      try {
        await collection.updateOne({ _id: record._id }, change);
      } catch (error) {
        if (error.code !== 11000) throw error;
        failed.push(label); // clashes with a duplicate that is already listed as a problem
      }
    }
  }
  await counters.updateOne({ _id: ROLE_ID_COUNTER }, { $max: { seq: plan.roleCounter } }, { upsert: true });
  return failed;
};

const run = async () => {
  require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
  const mongoose = require('mongoose');
  global.mongoose = mongoose;
  // Indexes are added below, once the data is clean
  mongoose.set('autoIndex', false);
  mongoose.set('autoCreate', false);
  const args = process.argv.slice(2);
  const unknown = args.filter((arg) => !['--apply', '--dry-run'].includes(arg));
  if (unknown.length > 0) throw new Error(`Unknown option: ${unknown.join(', ')}`);
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI is required.');
  const apply = args.includes('--apply') && !args.includes('--dry-run');

  await mongoose.connect(process.env.MONGO_URI);
  try {
    const { host, name, db } = mongoose.connection;
    console.log(`[Admin data] ${apply ? 'APPLY' : 'DRY RUN'} on database "${name}" at ${host}`);
    const collections = {
      staff: db.collection('adminusers'),
      roles: db.collection('adminroles'),
      counters: db.collection('counters')
    };
    const plan = buildPlan(
      await collections.staff.find({}, { projection: { password: 0 } }).toArray(),
      await collections.roles.find({}).toArray()
    );
    const updates = [...plan.roleUpdates, ...plan.staffUpdates];
    console.log(`Changes (${updates.length}):`);
    updates.forEach((update) => console.log(describeUpdate(update)));
    console.log(`Needs your decision (${plan.problems.length}):`);
    plan.problems.forEach((problem) => console.log(`  ${problem}`));
    if (!apply) return;

    const failed = await applyPlan(plan, collections);
    if (failed.length > 0) {
      process.exitCode = 1;
      console.error(`Not changed because of a duplicate: ${failed.join(', ')}`);
    }
    console.log('Changes saved. Adding unique indexes...');
    for (const Model of [require('../shared/models/AdminUser'), require('../shared/models/AdminRole')]) {
      try {
        await Model.createIndexes();
        console.log(`  ${Model.modelName}: done`);
      } catch (error) {
        process.exitCode = 1;
        console.error(`  ${Model.modelName}: not added (${error.codeName || error.code || 'error'}). Resolve the items above and run this again.`);
      }
    }
  } finally {
    await mongoose.disconnect();
  }
};

if (require.main === module) {
  run().catch((err) => {
    console.error('[Admin data] Failed:', err.message);
    process.exitCode = 1;
  });
}

module.exports = { buildPlan, describeUpdate, applyPlan };
