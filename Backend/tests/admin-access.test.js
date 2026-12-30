const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');

process.env.NODE_ENV = 'test';
process.env.ADMIN_JWT_SECRET = 'test_admin_secret_at_least_32_chars_long_12345';
process.env.GATEWAY_INTERNAL_SECRET = 'test_gateway_internal_hmac_secret_32_chars_67890';
const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' }
});
process.env.RSA_PUBLIC_KEY = publicKey;
process.env.RSA_PRIVATE_KEY = privateKey;

// Real routers run without a database: anything not stubbed below fails fast instead of waiting.
const mongoose = require('mongoose');
global.mongoose = mongoose;
mongoose.set('bufferCommands', false);
mongoose.set('autoIndex', false);
mongoose.set('autoCreate', false);

const express = require('express');
const cookieParser = require('cookie-parser');
const jwt = require('jsonwebtoken');
const AdminUser = require('../shared/models/AdminUser');
const AdminRole = require('../shared/models/AdminRole');
const AdminLog = require('../shared/models/AdminLog');
const AdminAudit = require('../services/admin-user-service/src/models/AdminAudit');
const DefaultModel = require('../services/threed-editor-service/src/models/defaultModel');
const { signAccessToken } = require('../shared/utils/jwtContract');
const { signGatewayIdentity } = require('../shared/utils/securityConfig');
const { requireModule } = require('../shared/middlewares/adminAccess');

const ID = '64b000000000000000000001';
let staff;
let writes;
let server;
let base;
const saved = {};
const quiet = { error: console.error, warn: console.warn };

const lean = (value) => ({ lean: async () => value, select: () => ({ lean: async () => value }), then: (r) => r(value) });

const addStaff = (over = {}) => {
  const n = staff.length + 1;
  const doc = {
    _id: new mongoose.Types.ObjectId(),
    userId: `FLIPI_TEST000${n}`,
    name: `Staff ${n}`,
    email: `staff${n}@example.com`,
    password: 'Old@12345',
    status: 'Active',
    designation: 'Tester',
    Access: [],
    ...over
  };
  staff.push(doc);
  return doc;
};
const withModules = (...names) => addStaff({ Access: names.map((name) => ({ [name]: 1 })) });
const superAdmin = () => addStaff({ userId: 'FLIP_ADMIN01', email: 'root@example.com', designation: 'Super Admin' });

const adminToken = (s) =>
  jwt.sign({ sessionId: String(s._id), userId: s.userId, email: s.email }, process.env.ADMIN_JWT_SECRET, { algorithm: 'HS256' });
const customerToken = (email) =>
  signAccessToken({ userId: 'cust-1', emailId: email, sessionId: 'cs1' });

const call = async (method, path, { as, cookie, headers = {}, body } = {}) => {
  const res = await fetch(base + path, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(as ? { cookie: `adminSessionToken=${adminToken(as)}` } : {}),
      ...(cookie ? { cookie } : {}),
      ...headers
    },
    body: body ? JSON.stringify(body) : undefined
  });
  return { status: res.status, body: await res.json().catch(() => null) };
};

before(async () => {
  console.error = () => {};
  console.warn = () => {};
  for (const [model, names] of [
    [AdminUser, ['find', 'findOne', 'findById', 'create', 'updateMany', 'deleteOne']],
    [AdminLog, ['find', 'findOne', 'updateMany']],
    [DefaultModel, ['findOneAndDelete']],
    [AdminRole, ['find', 'findOne', 'updateOne']],
    [AdminAudit, ['create']]
  ]) {
    names.forEach((name) => { saved[`${model.modelName}.${name}`] = [model, name, model[name]]; });
  }

  const matches = (doc, cond) =>
    Object.entries(cond).every(([key, val]) =>
      key === '$or' ? val.some((part) => matches(doc, part))
        : val instanceof RegExp ? val.test(doc[key] || '')
          : val && '$ne' in Object(val) ? doc[key] !== val.$ne
            : String(doc[key]).toLowerCase() === String(val).toLowerCase());
  const search = (query = {}) => staff.filter((doc) => matches(doc, query));

  DefaultModel.findOneAndDelete = async () => null;
  // Each staff member has one open session, named after their record ID
  AdminLog.findOne = ({ sessionId }) => lean({ sessionId, userObjectId: sessionId });
  AdminLog.find = () => lean([]);
  AdminLog.updateMany = async () => {};
  AdminUser.find = (query) => lean(search(query));
  AdminUser.findOne = (query) => {
    const doc = search(query)[0];
    if (!doc) return lean(null);
    // Like the real query: the password is there only when asked for with +password
    const load = (withPassword) => {
      const { password, ...rest } = doc;
      const hydrated = AdminUser.hydrate(withPassword ? { ...doc } : rest);
      hydrated.save = async () => { writes.push(['save', hydrated.toObject()]); return hydrated; };
      return { lean: async () => (withPassword ? doc : rest), then: (resolve) => resolve(hydrated), select: (f) => load(f === '+password') };
    };
    return load(false);
  };
  AdminUser.findById = (id) => AdminUser.findOne({ _id: id });
  AdminUser.create = async (doc) => { writes.push(['create', doc]); return doc; };
  AdminUser.updateMany = async (query, update) => { writes.push(['updateMany', query, update]); };
  AdminUser.deleteOne = async (query) => { writes.push(['delete', String(query._id)]); };
  AdminRole.find = () => ({ ...lean([]), sort: () => lean([]) });
  AdminRole.findOne = ({ Role }) => {
    const name = ['Editor', 'Tester'].find((role) => Role?.test(role));
    return lean(name ? { _id: ID, Role: name, Access: [] } : null);
  };
  AdminAudit.create = async () => {};
  AdminRole.updateOne = async (query) => { writes.push(['saveRole', query]); };

  const app = express();
  app.use(cookieParser());
  app.use(express.json());
  app.use('/api/admin', require('../services/admin-user-service/src/routes/adminRoutes'));
  app.use('/api/forum', require('../services/communication-services/src/routes/forumRoutes'));
  app.use('/api/tickets', require('../services/communication-services/src/routes/ticketRoutes'));
  app.use('/api/payment/plans', require('../services/payment-services/src/routes/planRoutes'));
  app.use('/api/payment/custom-plan-requests', require('../services/payment-services/src/routes/customPlanRoutes'));
  app.use('/api/payment/subscription', require('../services/payment-services/src/routes/subscriptionRoutes'));
  app.use('/api/templates', require('../services/page-editor-service/src/routes/templateRoutes'));
  app.use('/api/presets', require('../services/threed-editor-service/src/routes/presetsRoutes'));
  app.use((err, req, res, next) => res.status(500).json({ message: err.message }));
  await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  Object.values(saved).forEach(([model, name, fn]) => { model[name] = fn; });
  Object.assign(console, quiet);
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
});

beforeEach(() => { staff = []; writes = []; });

const MODULE_ROUTES = [
  ['GET', '/api/admin/dashboard/overview', 'Dashboard'],
  ['GET', '/api/admin/dashboard/logs', 'Dashboard'],
  ['GET', '/api/admin/users', 'User Management'],
  ['DELETE', `/api/admin/users/${ID}`, 'User Management'],
  ['PATCH', `/api/admin/users/${ID}/subscription`, 'User Management'],
  ['DELETE', `/api/admin/flipbooks/${ID}`, 'User Management'],
  ['GET', '/api/admin/forum/stats', 'Forum & Feedback'],
  ['DELETE', `/api/admin/3d-editor/models/${ID}`, '3D Editor Assets'],
  ['GET', '/api/admin/management-users', 'Management - User'],
  ['GET', '/api/admin/roles', 'Management - Role Access'],
  ['GET', '/api/admin/designer/folders', 'Designer'],
  ['GET', '/api/forum/admin/stats', 'Forum & Feedback'],
  ['DELETE', '/api/forum/admin/p1', 'Forum & Feedback'],
  ['POST', '/api/forum/p1/admin-reply', 'Forum & Feedback'],
  ['PATCH', '/api/forum/p1/status', 'Forum & Feedback'],
  ['GET', '/api/tickets?isAdmin=true', 'Support Tickets'],
  ['GET', '/api/payment/plans/admin/all', 'User Pricing'],
  ['PUT', '/api/payment/plans/gold', 'User Pricing'],
  ['POST', '/api/payment/subscription/sweep-expired', 'User Pricing'],
  ['GET', '/api/payment/custom-plan-requests/admin/all', 'Custom Plan Requests'],
  ['GET', '/api/templates/admin/all', 'Template Management'],
  ['DELETE', `/api/templates/${ID}`, 'Template Management'],
  ['DELETE', `/api/presets/models/${ID}`, '3D Editor Assets']
];

describe('module permissions on every admin route', () => {
  for (const [method, path, moduleName] of MODULE_ROUTES) {
    it(`${method} ${path} requires ${moduleName}`, async () => {
      assert.equal((await call(method, path, { as: addStaff() })).status, 403, 'staff without the module');
      assert.equal((await call(method, path, {})).status, 401, 'no session');

      const allowed = await call(method, path, { as: withModules(moduleName) });
      assert.ok(![401, 403].includes(allowed.status), `staff with the module got ${allowed.status}`);
      const root = await call(method, path, { as: superAdmin() });
      assert.ok(![401, 403].includes(root.status), `Super Admin got ${root.status}`);
    });
  }

  it('rejects an unknown module name when a route is defined', () => {
    assert.throws(() => requireModule('Dashbord'), /Unknown admin module/);
  });
});

describe('admin identity', () => {
  const path = '/api/admin/users';

  it('rejects a customer token, even when its email belongs to staff', async () => {
    const s = withModules('User Management');
    const token = customerToken(s.email);
    assert.equal((await call('GET', path, { cookie: `token=${token}` })).status, 401);
    assert.equal((await call('GET', path, { headers: { authorization: `Bearer ${token}` } })).status, 401);
    assert.equal((await call('DELETE', '/api/forum/admin/p1', { cookie: `token=${token}` })).status, 401);
  });

  it('rejects deactivated, deleted and re-used staff IDs on every service', async () => {
    const s = withModules('User Management', 'User Pricing');
    const cookie = `adminSessionToken=${adminToken(s)}`;
    for (const change of [() => { s.status = 'De-Active'; }, () => { staff = [{ ...s, status: 'Active', _id: new mongoose.Types.ObjectId() }]; }, () => { staff = []; }]) {
      change();
      assert.equal((await call('GET', path, { cookie })).status, 401);
      assert.equal((await call('GET', '/api/payment/plans/admin/all', { cookie })).status, 401);
    }
  });

  it('accepts signed gateway admin headers and rejects forged ones', async () => {
    const s = withModules('User Management');
    const identity = { isAdminSession: true, userId: s.userId, email: s.email, role: 'Tester', sessionId: String(s._id) };
    const { ts, sig } = signGatewayIdentity(identity);
    const headers = {
      'x-gateway-authenticated': '1', 'x-gateway-admin': '1', 'x-gateway-ts': ts, 'x-gateway-sig': sig,
      'x-user-id': s.userId, 'x-user-email': s.email, 'x-user-role': 'Tester', 'x-session-id': String(s._id)
    };
    assert.ok(![401, 403].includes((await call('GET', path, { headers })).status));
    assert.equal((await call('GET', path, { headers: { ...headers, 'x-gateway-sig': 'a'.repeat(64) } })).status, 401);
  });
});

describe('staff accounts', () => {
  const url = (s) => `/api/admin/management-users/${s._id}`;

  it('only Super Admin can create or delete staff and roles', async () => {
    const other = addStaff();
    const delegate = withModules('Management - User', 'Management - Role Access');
    for (const [method, path, body] of [
      ['POST', '/api/admin/management-users', { name: 'New' }],
      ['DELETE', url(other)],
      ['POST', '/api/admin/roles', { Role: 'New' }],
      ['PUT', '/api/admin/roles/permissions', { appliedPersonId: String(delegate._id), permissions: [] }],
      ['PUT', `/api/admin/roles/${ID}`, { Role: 'X' }],
      ['DELETE', `/api/admin/roles/${ID}`]
    ]) {
      assert.equal((await call(method, path, { as: delegate, body })).status, 403, `${method} ${path}`);
    }
    assert.deepEqual(writes, []);
  });

  it('staff cannot raise their own access or edit another person', async () => {
    const me = addStaff();
    const other = addStaff();
    for (const body of [
      { Access: [{ 'User Management': 1 }] }, { permissions: [{ name: 'Dashboard', enabled: true }] },
      { designation: 'Super Admin' }, { designation: 'Admin' }, { status: 'De-Active' },
      { email: 'adminflipibook2026@gmail.com' }
    ]) {
      assert.equal((await call('PUT', url(me), { as: me, body })).status, 403, JSON.stringify(body));
    }
    assert.equal((await call('PUT', url(other), { as: me, body: { name: 'X' } })).status, 403);
    assert.equal((await call('PATCH', `${url(other)}/password`, { as: me, body: { password: 'New@12345' } })).status, 403);
    assert.deepEqual(writes, []);
  });

  it('staff can change their own name, but not their password through staff management', async () => {
    const me = addStaff();
    // The form sends every field back, unchanged ones included
    const form = { name: 'Renamed', email: me.email, designation: me.designation, roleId: 'R_ID01' };
    assert.equal((await call('PUT', url(me), { as: me, body: form })).status, 200);
    assert.equal((await call('PUT', url(me), { as: me, body: { password: 'New@12345' } })).status, 400);
    assert.equal((await call('PATCH', `${url(me)}/password`, { as: me, body: { password: 'New@12345' } })).status, 403);
    assert.equal(writes.length, 1);
  });

  it('Super Admin manages staff as before', async () => {
    const root = superAdmin();
    const s = addStaff();
    const update = await call('PUT', url(s), { as: root, body: { name: 'New name', email: 'n@example.com', designation: 'Editor', status: 'De-Active' } });
    assert.equal(update.status, 200);
    assert.equal((await call('POST', '/api/admin/management-users', { as: root, body: { name: 'New', email: 'x@example.com', password: 'New@12345', designation: 'Editor' } })).status, 201);
    assert.equal((await call('DELETE', url(s), { as: root })).status, 200);
    assert.deepEqual(writes.at(-1), ['delete', String(s._id)]);
  });

  it('protects the Super Admin account and designation', async () => {
    const root = superAdmin();
    const s = addStaff();
    for (const [method, path, body] of [
      ['PUT', url(root), { status: 'De-Active' }],
      ['PUT', url(root), { designation: 'Editor' }],
      ['PUT', url(root), { permissions: [] }],
      ['DELETE', url(root)],
      ['PUT', url(s), { designation: 'super_admin' }],
      ['PUT', url(s), { email: 'adminflipibook2026@gmail.com' }],
      ['POST', '/api/admin/management-users', { name: 'New', password: 'New@12345', designation: 'Super Admin' }],
      ['POST', '/api/admin/roles', { Role: 'Super Admin' }],
      ['PUT', '/api/admin/roles/permissions', { targetKey: 'super_admin', isRoleTarget: true, permissions: [] }],
      ['PUT', '/api/admin/roles/permissions', { appliedPersonId: String(root._id), permissions: [] }]
    ]) {
      assert.equal((await call(method, path, { as: root, body })).status, 403, `${method} ${path} ${JSON.stringify(body)}`);
    }
    assert.deepEqual(writes, []);
    assert.equal((await call('PUT', url(root), { as: root, body: { name: 'Root', email: root.email, designation: 'Super Admin' } })).status, 200);
  });
});

describe('other accounts holding the Super Admin designation', () => {
  it('can be demoted or deleted by the main Super Admin, but not by themselves', async () => {
    const root = superAdmin();
    const extra = addStaff({ designation: 'Super Admin' });
    const url = `/api/admin/management-users/${extra._id}`;
    assert.equal((await call('PUT', url, { as: extra, body: { status: 'De-Active' } })).status, 403);
    assert.equal((await call('DELETE', url, { as: extra })).status, 403);
    assert.equal((await call('DELETE', `/api/admin/management-users/${root._id}`, { as: extra })).status, 403);
    assert.equal((await call('PUT', url, { as: root, body: { designation: 'Editor' } })).status, 200);
    assert.equal((await call('DELETE', url, { as: root })).status, 200);
  });
});

describe('role permissions', () => {
  it('matches role names exactly, not as patterns', async () => {
    const root = superAdmin();
    const body = { targetKey: '.*', isRoleTarget: true, permissions: [{ name: 'Designer', enabled: true }] };
    assert.equal((await call('PUT', '/api/admin/roles/permissions', { as: root, body })).status, 404);
    assert.deepEqual(writes, []);
  });

  it('Super Admin can set permissions for a role and for one person', async () => {
    const root = superAdmin();
    const s = addStaff();
    const permissions = [{ name: 'Dashboard', enabled: true }];
    assert.equal((await call('PUT', '/api/admin/roles/permissions', { as: root, body: { targetKey: 'Tester', applyTo: 'All Tester', isRoleTarget: true, permissions } })).status, 200);
    assert.equal((await call('PUT', '/api/admin/roles/permissions', { as: root, body: { appliedPersonId: String(s._id), permissions } })).status, 200);
    const { Access, customAccess } = writes.at(-1)[1];
    assert.deepEqual(Access.filter((module) => Object.values(module)[0]), [{ Dashboard: 1 }]);
    assert.equal(customAccess, true);
  });
});
