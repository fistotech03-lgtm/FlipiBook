/**
 * The real admin service on a local port, over small in-memory `adminusers` and `adminlogs`.
 * The data sits underneath the real models so their hooks, defaults and password hiding all run.
 */
const { before, after, beforeEach } = require('node:test');

process.env.NODE_ENV = 'test';
process.env.ADMIN_JWT_SECRET = 'test_admin_secret_at_least_32_chars_long_12345';
// Set, but empty: loading a script that reads .env must not connect the tests to a real server
process.env.REDIS_URL = '';
process.env.REDIS_HOST = '';
process.env.MONGO_URI = '';

// Full-strength hashing adds minutes to hundreds of sign-ins, so tests hash with the lowest cost
const bcrypt = require('bcryptjs');
const realHash = bcrypt.hash;
bcrypt.hash = (password) => realHash(password, 4);

const mongoose = require('mongoose');
global.mongoose = mongoose;
mongoose.set('bufferCommands', false);
mongoose.set('autoIndex', false);
mongoose.set('autoCreate', false);

const express = require('express');
const cookieParser = require('cookie-parser');
const AdminUser = require('../../shared/models/AdminUser');
const AdminRole = require('../../shared/models/AdminRole');
const Counter = require('../../shared/models/Counter');
const AdminLog = require('../../services/admin-user-service/src/models/AdminLog');
const AdminPasswordReset = require('../../services/admin-user-service/src/models/AdminPasswordReset');
const emailClient = require('../../shared/emailClient');
const AdminAudit = require('../../services/admin-user-service/src/models/AdminAudit');
const { hashPassword } = require('../../shared/utils/adminPassword');
const { STAFF_EVENT_HEADER, parseStaffEvent } = require('../../shared/utils/staffEvents');

const rows = [];
const logs = [];
const roles = [];
const audits = [];
const resets = [];
const mails = [];
const counter = { seq: 0 };
let base;
let server;
const quiet = { error: console.error, warn: console.warn, log: console.log };
const originals = [];
const stub = (target, name, fn) => { originals.push([target, name, target[name]]); target[name] = fn; };

const same = (a, b) => String(a ?? '').toLowerCase() === String(b ?? '').toLowerCase();
const matches = (row, query = {}) =>
  Object.entries(query).every(([key, value]) =>
    key === '$or' ? value.some((q) => matches(row, q))
      : value instanceof RegExp ? value.test(row[key] || '')
        : value?.$ne !== undefined ? !same(row[key], value.$ne)
          : value?.$gt ? row[key] > value.$gt
          : value?.$lt !== undefined ? row[key] < value.$lt : same(row[key], value));

const add = async (over = {}) => {
  const row = {
    _id: new mongoose.Types.ObjectId(), userId: `FLIPI_T${rows.length + 1}`, name: `Person ${rows.length + 1}`,
    email: `p${rows.length + 1}@example.com`, designation: 'Tester', status: 'Active', Access: [],
    mustChangePassword: false, ...over
  };
  row.password = over.password ?? (await hashPassword('Old@12345'));
  rows.push(row);
  return row;
};
const superAdmin = (over = {}) => add({ userId: 'FLIP_ADMIN01', email: 'root@example.com', designation: 'Super Admin', ...over });

const addRole = (Role, modules = [], over = {}) => {
  const role = {
    _id: new mongoose.Types.ObjectId(), roleId: `R_ID0${roles.length + 1}`, Role,
    Access: modules.map((name) => ({ [name]: 1 })), ...over
  };
  roles.push(role);
  return role;
};

// Like the unique indexes: refuses a second record with the same value
const refuseDuplicate = (list, doc, keys) => {
  for (const key of keys) {
    if (list.some((other) => !same(other._id, doc._id) && same(other[key], doc[key]))) {
      throw Object.assign(new Error('E11000 duplicate key'), { code: 11000, keyPattern: { [key]: 1 } });
    }
  }
};

const call = async (method, path, { cookie, body, ip, headers } = {}) => {
  const res = await fetch(`${base}/api/admin${path}`, {
    method,
    headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}), ...(ip ? { 'x-real-ip': ip } : {}), ...headers },
    body: body ? JSON.stringify(body) : undefined
  });
  const text = await res.text();
  const session = res.headers.getSetCookie().find((c) => c.startsWith('adminSessionToken='));
  const event = parseStaffEvent(res.headers.get(STAFF_EVENT_HEADER));
  return { status: res.status, text, body: JSON.parse(text), cookie: session?.split(';')[0], event };
};
const login = (row, password, options) => call('POST', '/auth/login', { ...options, body: { userId: row.userId, password } });

before(async () => {
  console.error = () => {};
  console.warn = () => {};
  const query = (find) => {
    const run = (withPassword, asLean) => {
      const load = (row) => {
        if (!row) return null;
        const { password, ...rest } = row;
        const data = structuredClone({ ...rest, _id: String(rest._id) });
        const value = { ...data, _id: rest._id, ...(withPassword ? { password } : {}) };
        return asLean ? value : AdminUser.hydrate(value, withPassword ? undefined : { password: 0 });
      };
      const found = find();
      return Array.isArray(found) ? found.map(load) : load(found);
    };
    const chain = (withPassword, asLean) => ({
      select: (fields) => chain(fields === '+password', asLean),
      sort: () => chain(withPassword, asLean),
      lean: () => chain(withPassword, true),
      then: (resolve, reject) => Promise.resolve().then(() => run(withPassword, asLean)).then(resolve, reject)
    });
    return chain(AdminUser.schema.path('password').options.select !== false, false);
  };
  stub(AdminUser, 'find', (q) => query(() => rows.filter((row) => matches(row, q))));
  stub(AdminUser, 'findOne', (q) => query(() => rows.find((row) => matches(row, q))));
  stub(AdminUser, 'findById', (id) => query(() => rows.find((row) => same(row._id, id))));
  stub(AdminUser.collection, 'insertOne', async (doc) => { refuseDuplicate(rows, doc, ['userId', 'email']); rows.push(doc); return { acknowledged: true, insertedId: doc._id }; });
  stub(AdminUser.collection, 'updateOne', async (q, update) => {
    const row = rows.find((r) => same(r._id, q._id));
    refuseDuplicate(rows, { ...row, ...update.$set }, ['userId', 'email']);
    Object.assign(row, update.$set);
    return { acknowledged: true, matchedCount: 1, modifiedCount: 1 };
  });
  stub(AdminUser.collection, 'findOne', async (q) => rows.find((r) => same(r._id, q._id)) || null);
  stub(AdminUser, 'deleteOne', async (q) => { rows.splice(rows.findIndex((row) => matches(row, q)), 1); });
  const updateAll = (list) => async (q, update) => {
    const found = list.filter((item) => matches(item, q));
    found.forEach((item) => Object.assign(item, structuredClone(update.$set)));
    return { modifiedCount: found.length };
  };
  stub(AdminUser, 'updateMany', updateAll(rows));
  stub(AdminUser, 'countDocuments', async (q) => rows.filter((row) => matches(row, q)).length);
  const sorted = (read) => ({ sort: () => sorted(read), skip: () => sorted(read), limit: () => sorted(read), lean: async () => read() });
  stub(AdminRole, 'findOne', (q) => sorted(() => { const role = roles.find((item) => matches(item, q)); return role ? { ...role } : null; }));
  stub(AdminRole, 'find', () => sorted(() => roles.map((role) => ({ ...role }))));
  stub(AdminRole, 'updateOne', updateAll(roles));
  stub(AdminRole, 'deleteOne', async (q) => { roles.splice(roles.findIndex((role) => matches(role, q)), 1); });
  stub(AdminRole, 'create', async (doc) => {
    const role = new AdminRole(doc);
    await role.validate();
    refuseDuplicate(roles, role, ['Role', 'roleId']);
    roles.push(role.toObject());
    return role;
  });
  stub(Counter, 'updateOne', async (_q, update) => { counter.seq = Math.max(counter.seq, update.$max.seq); });
  stub(Counter, 'findOneAndUpdate', async () => ({ seq: (counter.seq += 1) }));
  stub(AdminAudit, 'create', async (doc) => {
    await new AdminAudit(doc).validate();
    audits.push(JSON.parse(JSON.stringify(doc)));
  });
  stub(AdminAudit, 'find', (q) => sorted(() => audits.filter((entry) => matches(entry, q))));
  stub(AdminAudit, 'countDocuments', async (q) => audits.filter((entry) => matches(entry, q)).length);
  stub(emailClient, 'sendEmail', async (caller, message) => {
    if (harness.failMail) throw new Error('mail offline');
    mails.push({ caller, ...message });
  });
  stub(AdminPasswordReset, 'findOneAndUpdate', async (q, update, options) => {
    let reset = resets.find((item) => matches(item, q));
    if (!reset && options?.upsert) resets.push((reset = { ...q }));
    if (!reset) return null;
    Object.assign(reset, update.$set);
    if (update.$inc) reset.attempts += update.$inc.attempts;
    return { ...reset };
  });
  stub(AdminPasswordReset, 'deleteOne', async (q) => {
    const index = resets.findIndex((item) => matches(item, q));
    if (index >= 0) resets.splice(index, 1);
    return { deletedCount: index >= 0 ? 1 : 0 };
  });
  const reader = (read) => ({ select: () => reader(read), sort: () => reader(read), limit: () => reader(read), lean: async () => read() });
  stub(AdminLog, 'create', async (doc) => {
    if (harness.failLogs) throw new Error('database offline');
    await new AdminLog(doc).validate();
    logs.push({ _id: new mongoose.Types.ObjectId(), isRevoked: false, loginTime: new Date(), ...doc });
  });
  stub(AdminLog, 'find', (q) => reader(() => logs.filter((log) => matches(log, q))));
  stub(AdminLog, 'findOne', (q) => reader(() => logs.find((log) => matches(log, q)) || null));
  stub(AdminLog, 'updateOne', async (q, update) => { Object.assign(logs.find((log) => matches(log, q)), update.$set); });
  stub(AdminLog, 'updateMany', async (q, update) => { logs.filter((log) => matches(log, q)).forEach((log) => Object.assign(log, update.$set)); });

  const app = express();
  app.use(cookieParser());
  app.use(express.json());
  app.use('/api/admin', require('../../services/admin-user-service/src/routes/adminRoutes'));
  await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  originals.reverse().forEach(([target, name, fn]) => { target[name] = fn; });
  Object.assign(console, quiet);
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
});

beforeEach(() => {
  [rows, logs, roles, audits, resets, mails].forEach((list) => { list.length = 0; });
  counter.seq = 0;
  harness.failLogs = false;
  harness.failMail = false;
});

const harness = { rows, logs, roles, audits, resets, mails, add, addRole, superAdmin, call, login, quiet, failLogs: false, failMail: false };
module.exports = harness;
