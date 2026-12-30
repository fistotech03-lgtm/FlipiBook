const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { rows, add, addRole, superAdmin, call, login, quiet } = require('./helpers/adminHarness');
const { isPasswordHash, hashPassword, getPasswordError } = require('../shared/utils/adminPassword');
const { hashReadablePasswords } = require('../scripts/hash_admin_passwords');
const { seedSuperAdmin } = require('../services/admin-user-service/src/seed/seedAdminUser');

describe('password rules', () => {
  it('accepts strong passwords and explains weak ones', () => {
    for (const good of ['Good@1234', 'A longer passphrase 9!', `Aa1!${'x'.repeat(60)}`]) assert.equal(getPasswordError(good), '', good);
    for (const bad of [undefined, {}, '', '1', 'Aa1!', 'alllower@1', 'ALLUPPER@1', 'NoNumber@', 'NoSpecial1', ' Good@1234', 'Admin@123', `Aa1!${'x'.repeat(61)}`, `Aa1!${'é'.repeat(40)}`]) {
      assert.notEqual(getPasswordError(bad), '', String(bad));
    }
  });
});

describe('sign in', () => {
  it('works with a hashed password and refuses the hash itself', async () => {
    const row = await add();
    assert.equal((await login(row, 'Old@12345')).status, 200);
    assert.equal((await login(row, row.password)).status, 401);
    assert.equal((await login(row, 'wrong')).status, 401);
  });

  it('upgrades a readable password once, then recommends a new one', async () => {
    const row = await add({ password: 'Plain@123' });
    const res = await login(row, 'Plain@123');
    assert.equal(res.status, 200);
    assert.equal(res.body.user.mustChangePassword, true);
    assert.ok(isPasswordHash(row.password));
    assert.equal((await login(row, 'Plain@123')).status, 200);
  });

  it('recommends a new password when a hashed one is a known default', async () => {
    const row = await superAdmin({ password: await hashPassword('Admin@123') });
    assert.equal((await login(row, 'Admin@123')).body.user.mustChangePassword, true);
  });
});

describe('changing the own password', () => {
  it('is recommended, not required, and needs the current password', async () => {
    const row = await superAdmin({ mustChangePassword: true });
    const { cookie } = await login(row, 'Old@12345');
    assert.equal((await call('GET', '/management-users', { cookie })).status, 200);
    assert.equal((await call('GET', '/auth/me', { cookie })).body.user.mustChangePassword, true);

    const change = (currentPassword, newPassword) =>
      call('POST', '/auth/change-password', { cookie, body: { currentPassword, newPassword } });
    assert.equal((await change('wrong', 'New@12345')).status, 400);
    assert.equal((await change('Old@12345', 'weak')).status, 400);
    assert.equal((await change('Old@12345', 'Old@12345')).status, 400);
    assert.equal((await change('Old@12345', 'New@12345')).status, 200);

    assert.equal((await call('GET', '/management-users', { cookie })).status, 200);
    assert.equal((await login(row, 'Old@12345')).status, 401);
    assert.equal((await login(row, 'New@12345')).body.user.mustChangePassword, false);
  });

  it('needs a session', async () => {
    assert.equal((await call('POST', '/auth/change-password', { body: {} })).status, 401);
  });
});

describe('staff management', () => {
  let root;
  let cookie;
  beforeEach(async () => {
    addRole('Editor');
    root = await superAdmin();
    ({ cookie } = await login(root, 'Old@12345'));
  });

  it('creates staff with a hashed temporary password and never returns it', async () => {
    const body = { name: 'New', email: 'new@example.com', password: 'Temp@1234', designation: 'Editor' };
    const res = await call('POST', '/management-users', { cookie, body });
    assert.equal(res.status, 201);
    const row = rows.at(-1);
    assert.ok(isPasswordHash(row.password));
    assert.equal(row.mustChangePassword, true);
    assert.equal((await login(row, 'Temp@1234')).status, 200);

    const responses = [res, await call('GET', '/management-users', { cookie }),
      await call('PUT', `/management-users/${row._id}`, { cookie, body: { name: 'Renamed' } }),
      await call('PUT', '/roles/permissions', { cookie, body: { appliedPersonId: String(row._id), permissions: [{ name: 'Dashboard', enabled: true }] } }),
      await login(row, 'Temp@1234')];
    for (const { status, text } of responses) {
      assert.ok(status < 300, text);
      assert.doesNotMatch(text, /"password"|\$2[aby]\$/);
    }
  });

  it('refuses missing and weak passwords', async () => {
    for (const password of [undefined, '', '1', 'Admin@123']) {
      assert.equal((await call('POST', '/management-users', { cookie, body: { name: 'New', email: 'n@example.com', designation: 'Editor', password } })).status, 400);
    }
    assert.equal(rows.length, 1);
  });

  it('keeps the password when other details change', async () => {
    const row = await add();
    const previous = row.password;
    await call('PUT', `/management-users/${row._id}`, { cookie, body: { name: 'Renamed', email: row.email } });
    await call('PUT', '/roles/permissions', { cookie, body: { appliedPersonId: String(row._id), permissions: [] } });
    assert.equal(row.name, 'Renamed');
    assert.equal(row.password, previous);
  });

  it('resets another person to a temporary password, but not itself', async () => {
    const row = await add();
    const reset = (target, password) => call('PATCH', `/management-users/${target._id}/password`, { cookie, body: { password } });
    assert.equal((await reset(row, 'weak')).status, 400);
    assert.equal((await reset(row, 'Temp@1234')).status, 200);
    assert.equal((await login(row, 'Temp@1234')).body.user.mustChangePassword, true);
    assert.equal((await reset(root, 'Temp@1234')).status, 403);
  });

  it('does not let another Super Admin reset the main one', async () => {
    const other = await add({ designation: 'Super Admin' });
    const session = await login(other, 'Old@12345');
    const res = await call('PATCH', `/management-users/${root._id}/password`, { cookie: session.cookie, body: { password: 'Temp@1234' } });
    assert.equal(res.status, 403);
  });
});

describe('seed', () => {
  it('refuses to create a Super Admin without a strong password', async () => {
    delete process.env.SUPER_ADMIN_PASSWORD;
    await assert.rejects(seedSuperAdmin(), /SUPER_ADMIN_PASSWORD/);
    process.env.SUPER_ADMIN_PASSWORD = 'Admin@123';
    await assert.rejects(seedSuperAdmin(), /SUPER_ADMIN_PASSWORD/);
    process.env.SUPER_ADMIN_PASSWORD = 'Seed@12345';
    console.log = () => {};
    await seedSuperAdmin();
    console.log = quiet.log;
    assert.equal((await login(rows[0], 'Seed@12345')).body.user.mustChangePassword, false);
  });
});

describe('hash_admin_passwords script', () => {
  const collection = () => ({
    find: () => ({ toArray: async () => rows.map((r) => ({ ...r })) }),
    updateOne: async (q, update) => {
      const row = rows.find((r) => r._id === q._id && r.password === q.password);
      if (row) Object.assign(row, update.$set);
      return { modifiedCount: row ? 1 : 0 };
    }
  });

  it('changes nothing in a dry run, converts once with apply, and logs no passwords', async () => {
    const readable = await add({ password: 'Plain@123' });
    const hashed = await add();
    await add({ password: '' });
    const lines = [];
    const log = (line) => lines.push(line);

    assert.equal((await hashReadablePasswords(collection(), { log })).readable, 1);
    assert.equal(readable.password, 'Plain@123');

    const applied = await hashReadablePasswords(collection(), { apply: true, log });
    assert.deepEqual(applied, { total: 3, alreadyHashed: 1, missing: 1, readable: 1, converted: 1, changedMeanwhile: 0 });
    assert.equal(hashed.mustChangePassword, false);
    assert.equal((await login(readable, 'Plain@123')).body.user.mustChangePassword, true);
    assert.equal((await hashReadablePasswords(collection(), { apply: true, log })).converted, 0);
    assert.doesNotMatch(lines.join(), /Plain@123|\$2b\$/);
  });
});
