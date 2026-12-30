const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { rows, roles, audits, add, addRole, superAdmin, call, login } = require('./helpers/adminHarness');
const { buildPlan, describeUpdate, applyPlan } = require('../scripts/migrate_admin_data');
const { normalizeAccess } = require('../shared/utils/adminmodules');

let root;
let cookie;
let editor;
beforeEach(async () => {
  root = await superAdmin();
  ({ cookie } = await login(root, 'Old@12345'));
  editor = addRole('Editor', ['Designer']);
});

const send = (method, path, body) => call(method, path, { cookie, body });
const staffUrl = (row) => `/management-users/${row._id}`;
const newStaff = (over = {}) => ({ name: 'New Person', email: 'new@example.com', password: 'Temp@1234', roleId: String(editor._id), designation: 'Editor', ...over });
const create = (over) => send('POST', '/management-users', newStaff(over));
const setRole = (role, modules, extra = {}) =>
  send('PUT', '/roles/permissions', { targetKey: role.Role, isRoleTarget: true, permissions: modules.map((name) => ({ name, enabled: true })), ...extra });
const setPerson = (row, modules) =>
  send('PUT', '/roles/permissions', { appliedPersonId: String(row._id), permissions: modules.map((name) => ({ name, enabled: true })) });
const enabled = (record) => record.Access.filter((module) => Object.values(module)[0]).map((module) => Object.keys(module)[0]);

describe('staff details', () => {
  it('links new staff to their role and copies its modules', async () => {
    assert.equal((await create()).status, 201);
    const row = rows.at(-1);
    assert.deepEqual([row.userId, row.roleId, row.designation, row.isSuperAdmin, row.customAccess],
      ['FLIPI_EDIT0001', String(editor._id), 'Editor', false, false]);
    assert.deepEqual(enabled(row), ['Designer']);
  });

  it('refuses invalid values with 400 and the field name', async () => {
    for (const [over, field] of [
      [{ name: '' }, 'name'], [{ name: 'A' }, 'name'], [{ name: 'x'.repeat(81) }, 'name'], [{ name: { $gt: '' } }, 'name'], [{ name: '<b>Bob</b>' }, 'name'], [{ name: '123' }, 'name'],
      [{ email: '' }, 'email'], [{ email: undefined }, 'email'], [{ email: 'abc' }, 'email'], [{ email: 'a@b' }, 'email'], [{ email: 'a b@example.com' }, 'email'], [{ email: { $ne: '' } }, 'email'],
      [{ designation: 'Unknown', roleId: '' }, 'designation'], [{ designation: '', roleId: '' }, 'designation'],
      [{ status: 'Paused' }, 'status'], [{ permissions: [{ name: 'Nope', enabled: true }] }, 'permissions'],
      [{ permissions: [{ name: 'Designer', enabled: 'yes' }] }, 'permissions'], [{ permissions: 'all' }, 'permissions'], [{ Access: [{ Designer: 5 }] }, 'permissions']
    ]) {
      const res = await create(over);
      assert.equal(res.status, 400, JSON.stringify(over));
      assert.equal(res.body.field, field, JSON.stringify(over));
    }
    assert.equal(rows.length, 1);
  });

  it('accepts ordinary names from any language', async () => {
    for (const [i, name] of ["Anne-Marie O'Neil", 'பிரவீன் குமார்', 'José Núñez Jr.'].entries()) {
      assert.equal((await create({ name, email: `n${i}@example.com` })).status, 201, name);
    }
  });

  it('refuses an email that is in use, in any letter case', async () => {
    const row = await add({ email: 'used@example.com' });
    const other = await add();
    for (const res of [await create({ email: 'USED@Example.com ' }), await send('PUT', staffUrl(other), { email: 'Used@example.com' })]) {
      assert.equal(res.status, 409);
      assert.deepEqual([res.body.field, res.body.message], ['email', 'This email is already in use.']);
    }
    assert.equal((await send('PUT', staffUrl(row), { name: 'Same Email', email: 'USED@example.com' })).status, 200);
  });

  it('gives different IDs, and one email only once, when requests arrive together', async () => {
    const added = await Promise.all([1, 2, 3].map((n) => create({ email: `p${n}@new.example.com` })));
    assert.deepEqual(added.map((res) => res.status), [201, 201, 201]);
    assert.equal(new Set(rows.map((row) => row.userId)).size, 4);
    const same = await Promise.all([1, 2].map(() => create({ email: 'one@example.com' })));
    assert.deepEqual(same.map((res) => res.status).sort(), [201, 409]);
    assert.ok(same.every((res) => !res.text.includes('E11000')));
  });

  it('finds people by database ID only', async () => {
    const row = await add();
    for (const id of [row.userId, row.name, encodeURIComponent(row.email), 'abcdefghijkl']) {
      assert.equal((await send('DELETE', `/management-users/${id}`)).status, 400, id);
    }
    assert.equal((await send('DELETE', '/management-users/64b000000000000000000001')).status, 404);
    assert.equal(rows.length, 2);
  });

  it('moves someone to another role, replacing modules and custom access', async () => {
    addRole('Support', ['Support Tickets']);
    const row = await add({ designation: 'Editor', roleId: String(editor._id), customAccess: true });
    assert.equal((await send('PUT', staffUrl(row), { name: row.name, email: row.email, designation: 'Support', roleId: String(roles[1]._id) })).status, 200);
    assert.deepEqual([row.designation, row.roleId, row.customAccess, enabled(row)], ['Support', String(roles[1]._id), false, ['Support Tickets']]);
  });

  it('lets old records with an unknown designation be edited without choosing a role', async () => {
    const row = await add({ designation: 'Old Title' });
    assert.equal((await send('PUT', staffUrl(row), { name: 'New Name', email: row.email, designation: 'Old Title', roleId: '' })).status, 200);
    assert.equal(row.name, 'New Name');
  });

  it('does not change anything when the list is opened', async () => {
    await add({ userId: '', email: '', Access: [] });
    const previous = JSON.stringify(rows);
    const res = await send('GET', '/management-users');
    assert.deepEqual(res.body.users.map((user) => user.isSuperAdmin), [true, false]);
    assert.equal(JSON.stringify(rows), previous);
  });

  it('signs in by ID or email, not by name', async () => {
    const row = await add({ name: 'FLIP_ADMIN01x' });
    assert.equal((await login({ userId: row.name }, 'Old@12345')).status, 401);
    assert.equal((await login({ userId: row.email }, 'Old@12345')).status, 200);
  });
});

describe('Super Admin', () => {
  it('is decided by the stored flag once it is set', async () => {
    const list = async (row) => (await call('GET', '/audit', { cookie: (await login(row, 'Old@12345')).cookie })).status;
    assert.equal(await list(await add({ designation: 'Super Admin', isSuperAdmin: false })), 403);
    assert.equal(await list(await add({ email: 'adminflipibook2026@gmail.com', isSuperAdmin: false })), 403);
    assert.equal(await list(await add({ designation: 'Owner', isSuperAdmin: true })), 200);
    assert.equal(await list(await add({ designation: 'Super Admin' })), 200);
    assert.equal(await list(await add({ designation: 'Supervisor' })), 403);
  });

  it('cannot be granted through a request, and ends with a new designation', async () => {
    await create({ isSuperAdmin: true });
    assert.equal(rows.at(-1).isSuperAdmin, false);
    await send('PUT', staffUrl(rows.at(-1)), { isSuperAdmin: true, name: 'Renamed' });
    assert.equal(rows.at(-1).isSuperAdmin, false);
    const extra = await add({ designation: 'Super Admin', isSuperAdmin: true });
    assert.equal((await send('PUT', staffUrl(extra), { designation: 'Editor' })).status, 200);
    assert.equal(extra.isSuperAdmin, false);
  });
});

describe('roles', () => {
  it('refuses invalid names, and existing ones in any letter case', async () => {
    for (const Role of ['', 'A', '.*', 'x'.repeat(51), '<b>', '12', { $gt: '' }]) {
      assert.equal((await send('POST', '/roles', { Role })).status, 400, JSON.stringify(Role));
    }
    assert.equal((await send('POST', '/roles', { Role: 'eDITOR' })).status, 409);
    addRole('Support');
    assert.equal((await send('PUT', `/roles/${editor._id}`, { Role: 'SUPPORT' })).status, 409);
    assert.equal((await send('PUT', `/roles/${editor._id}`, { Role: 'EDITOR' })).status, 200);
    assert.equal((await send('POST', '/roles', { Role: 'UI/UX & Design' })).status, 201);
  });

  it('never repeats a role ID, even after a deletion', async () => {
    const add2 = await send('POST', '/roles', { Role: 'Second', roleId: 'R_ID01' });
    assert.equal(add2.body.role.roleId, 'R_ID02');
    assert.equal((await send('DELETE', `/roles/${add2.body.role._id}`)).status, 200);
    assert.equal((await send('POST', '/roles', { Role: 'Third' })).body.role.roleId, 'R_ID03');
  });

  it('keeps members linked after a rename, and cannot be deleted while in use', async () => {
    const linked = await add({ designation: 'Editor', roleId: String(editor._id) });
    const byName = await add({ designation: 'editor' });
    assert.equal((await send('PUT', `/roles/${editor._id}`, { Role: 'Writer' })).status, 200);
    for (const row of [linked, byName]) assert.deepEqual([row.designation, row.roleId], ['Writer', String(editor._id)]);
    assert.equal((await send('DELETE', `/roles/${editor._id}`)).status, 409);
  });

  it('asks before replacing custom access', async () => {
    const custom = await add({ name: 'Custom Person', designation: 'Editor', roleId: String(editor._id) });
    const plain = await add({ designation: 'Editor', roleId: String(editor._id) });
    await setPerson(custom, ['Dashboard']);
    assert.equal(custom.customAccess, true);

    const refused = await setRole(editor, ['User Pricing']);
    assert.deepEqual([refused.status, refused.body.code], [409, 'CUSTOM_ACCESS_OVERWRITE']);
    assert.match(refused.body.message, /Custom Person/);
    assert.deepEqual([enabled(editor), enabled(custom)], [['Designer'], ['Dashboard']]);

    assert.equal((await setRole(editor, ['User Pricing'], { overwriteCustom: true })).status, 200);
    for (const record of [editor, custom, plain]) assert.deepEqual(enabled(record), ['User Pricing']);
    assert.equal(custom.customAccess, false);
    assert.equal((await setPerson(plain, ['User Pricing'])).body.user.customAccess, false);
  });

  it('never changes a Super Admin who holds the same designation text', async () => {
    const other = await add({ designation: 'Editor', isSuperAdmin: true });
    await setRole(editor, ['Dashboard']);
    assert.deepEqual(other.Access, []);
  });
});

describe('change history', () => {
  it('records who changed what, without passwords', async () => {
    await create();
    const row = rows.at(-1);
    await send('PUT', staffUrl(row), { name: 'Renamed', email: row.email, designation: 'Editor' });
    await send('PUT', staffUrl(row), { name: 'Renamed' });
    await send('PATCH', `${staffUrl(row)}/password`, { password: 'Other@1234' });
    await setPerson(row, ['Dashboard']);
    await send('DELETE', staffUrl(row));
    const { entries } = (await send('GET', '/audit?targetType=staff')).body;
    assert.deepEqual(entries.map((entry) => entry.action),
      ['staff.created', 'staff.updated', 'staff.password_reset', 'staff.permissions_changed', 'staff.deleted']);
    assert.deepEqual([entries[1].before, entries[1].after], [{ name: 'New Person' }, { name: 'Renamed' }]);
    assert.deepEqual([entries[3].before, entries[3].after], [{ modules: ['Designer'] }, { modules: ['Dashboard'] }]);
    assert.ok(entries.every((entry) => entry.actor.userId === root.userId && entry.targetId === String(row._id)));
    assert.doesNotMatch(JSON.stringify(audits), /1234|\$2[aby]\$|password"/);
  });

  it('can be read only by Super Admin', async () => {
    const row = await add({ Access: normalizeAccess([{ Dashboard: 1 }, { 'Management - User': 1 }]) });
    assert.equal((await call('GET', '/audit', { cookie: (await login(row, 'Old@12345')).cookie })).status, 403);
  });
});

describe('migrate_admin_data script', () => {
  const collection = (list) => ({
    updateOne: async ({ _id }, { $set = {}, $unset = {} }) => {
      const record = list.find((item) => item._id === _id);
      Object.assign(record, $set);
      Object.keys($unset).forEach((key) => delete record[key]);
    }
  });

  it('links, repairs and flags records once, and lists what needs a decision', async () => {
    const role = (n, over) => ({ _id: `r${n}`, roleId: `R_ID0${n}`, Access: [{ Designer: 1 }], ...over });
    const storedRoles = [role(1, { Role: 'Editor ' }), role(2, { Role: 'Support', roleId: 'R_ID01' }), role(3, { Role: 'support', roleId: '' })];
    const person = (n, over) => ({ _id: `s${n}`, userId: `FLIPI_EDIT000${n}`, name: `P${n}`, email: `p${n}@example.com`, designation: 'Editor', Access: [{ Designer: 1 }], ...over });
    const storedStaff = [
      person(1, { userId: 'FLIP_ADMIN01', designation: 'Super Admin' }),
      person(2, { designation: 'r1' }),
      person(3, { userId: 'flipi_edit0002', email: 'P2@example.com' }),
      person(4, { userId: undefined, userid: 'FLIPI_EDIT0004', email: undefined, e_mailid: 'P4@example.com', Access: [] }),
      person(5, { designation: 'editor', Access: [{ Dashboard: 1 }, { Old: 1 }] }),
      person(6, { designation: 'Ghost', email: '' })
    ];
    const untouched = JSON.stringify([storedStaff, storedRoles]);
    const plan = buildPlan(storedStaff, storedRoles);
    assert.equal(JSON.stringify([storedStaff, storedRoles]), untouched);
    assert.match(plan.staffUpdates.map(describeUpdate).join('\n'), /isSuperAdmin/);

    const counters = [];
    const failed = await applyPlan(plan, {
      staff: collection(storedStaff), roles: collection(storedRoles),
      counters: { updateOne: async (...args) => counters.push(args) }
    });
    assert.deepEqual(failed, []);
    assert.deepEqual(storedRoles.map((r) => [r.roleId, r.Role]), [['R_ID01', 'Editor'], ['R_ID02', 'Support'], ['R_ID03', 'support']]);
    assert.deepEqual(counters[0][1], { $max: { seq: 3 } });
    assert.deepEqual(storedStaff.map((s) => s.isSuperAdmin), [true, false, false, false, false, false]);
    assert.deepEqual(storedStaff.map((s) => s.roleId), ['', 'r1', 'r1', 'r1', 'r1', '']);
    assert.deepEqual(storedStaff.map((s) => s.userId), ['FLIP_ADMIN01', 'FLIPI_EDIT0002', 'FLIPI_EDIT0007', 'FLIPI_EDIT0004', 'FLIPI_EDIT0005', 'FLIPI_EDIT0006']);
    assert.deepEqual([storedStaff[1].designation, storedStaff[3].email, 'e_mailid' in storedStaff[3]], ['Editor', 'p4@example.com', false]);
    assert.deepEqual([enabled(storedStaff[3]), enabled(storedStaff[4])], [['Designer'], ['Dashboard']]);
    assert.deepEqual(storedStaff.map((s) => s.customAccess), [false, false, false, false, true, false]);

    const text = plan.problems.join('\n');
    for (const expected of [/Role name used 2 times/, /"Ghost", which is not a role/, /FLIPI_EDIT0006.*no email/, /Email used by 2 staff accounts \(P2, P3\)/]) assert.match(text, expected);
    assert.equal(plan.problems.length, 4);

    const again = buildPlan(storedStaff, storedRoles);
    assert.deepEqual([again.roleUpdates, again.staffUpdates], [[], []]);
  });

  it('reports a record that clashes with a duplicate and carries on', async () => {
    const people = [{ _id: 's1', userId: 'FLIP_ADMIN01', email: 'A@example.com' }, { _id: 's2', userId: 'X1', email: 'b@example.com' }];
    const saved = [];
    const staff = { updateOne: async ({ _id }) => { if (_id === 's1') throw Object.assign(new Error('dup'), { code: 11000 }); saved.push(_id); } };
    const failed = await applyPlan(buildPlan(people, []), { staff, roles: staff, counters: { updateOne: async () => {} } });
    assert.equal(failed.length, 1);
    assert.deepEqual(saved, ['s2']);
  });
});

describe('telling open screens about access changes', () => {
  const signal = (...people) => ({ resource: 'admin_access', to: people.map((row) => row.userId), notify: [] });

  it('reaches the one person whose access or details changed', async () => {
    const row = await add({ roleId: String(editor._id), designation: 'Editor' });
    await add({ roleId: String(editor._id), designation: 'Editor' });
    assert.deepEqual((await setPerson(row, ['Dashboard'])).event, signal(row));
    assert.deepEqual((await send('PUT', staffUrl(row), { name: 'New Name' })).event, signal(row));
  });

  it('reaches everyone who holds a changed role, and nobody else', async () => {
    const members = [await add({ roleId: String(editor._id), designation: 'Editor' }), await add({ roleId: '', designation: 'editor' })];
    await add({ designation: 'Tester' });
    assert.deepEqual((await setRole(editor, ['Dashboard'])).event, signal(...members));
    assert.deepEqual((await send('PUT', `/roles/${editor._id}`, { Role: 'Writer' })).event, signal(...members));
  });

  it('is not sent when nothing was saved or nobody is affected', async () => {
    const row = await add({ roleId: String(editor._id), designation: 'Editor', customAccess: true });
    assert.equal((await setRole(editor, ['Dashboard'])).event, null);
    assert.equal((await send('PUT', staffUrl(row), { name: '' })).event, null);
    assert.equal((await setRole(addRole('Empty'), ['Dashboard'])).event, null);
  });
});

describe('activating and deactivating staff', () => {
  it('ends the sessions of a deactivated person, who can sign in again once activated', async () => {
    const row = await add({ Access: [{ 'Management - User': 1 }] });
    const session = (await login(row, 'Old@12345')).cookie;
    assert.equal((await send('PUT', staffUrl(row), { status: 'De-Active' })).status, 200);
    assert.equal((await call('GET', '/management-users', { cookie: session })).status, 401);
    assert.notEqual((await login(row, 'Old@12345')).status, 200);
    assert.equal((await send('PUT', staffUrl(row), { status: 'Active' })).status, 200);
    assert.equal((await login(row, 'Old@12345')).status, 200);
  });

  it('cannot be done by others, to the own account or to the main Super Admin', async () => {
    const staff = await add({ Access: [{ 'Management - User': 1 }] });
    const other = await add();
    const session = (await login(staff, 'Old@12345')).cookie;
    assert.equal((await call('PUT', staffUrl(other), { cookie: session, body: { status: 'De-Active' } })).status, 403);
    assert.equal((await send('PUT', staffUrl(root), { status: 'De-Active' })).status, 403);
    assert.deepEqual([other.status, root.status], ['Active', 'Active']);
  });
});
