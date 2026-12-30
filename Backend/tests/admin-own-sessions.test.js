const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { logs, add, call, login } = require('./helpers/adminHarness');

let lastIp = 0;
const newIp = () => `203.0.113.${(lastIp += 1)}`;
const signIn = async (staff, headers = {}, ip = newIp()) => (await login(staff, 'Old@12345', { ip, headers })).cookie;
const get = (path, cookie) => call('GET', path, { cookie });
const end = (cookie, id) => call('POST', '/auth/sessions/end', { cookie, body: { id } });

let row;
beforeEach(async () => {
  row = await add();
});

describe('signed-in devices', () => {
  it('lists only the own active sessions, this device first, and ends the others', async () => {
    const otherCookie = await signIn(await add());
    const here = await signIn(row);
    const away = await signIn(row);
    const list = await get('/auth/sessions', here);
    assert.deepEqual(list.body.sessions.map((session) => session.isCurrent), [true, false]);
    assert.ok(!list.text.includes('sess_'));

    assert.equal((await call('POST', '/auth/sessions/end-others', { cookie: here })).status, 200);
    assert.equal((await get('/auth/sessions', away)).status, 401);
    assert.equal((await get('/auth/sessions', here)).body.sessions.length, 1);
    assert.equal((await get('/auth/me', otherCookie)).status, 200);
    assert.equal((await get('/auth/sessions')).status, 401);
  });

  it('ends one device, but not this one or another person\'s', async () => {
    const other = await add();
    const otherCookie = await signIn(other);
    const here = await signIn(row);
    const away = await signIn(row);
    const kept = await signIn(row);
    const [current, ...others] = (await get('/auth/sessions', here)).body.sessions;
    const awayId = String(logs.filter((log) => log.userId === row.userId)[1]._id);
    assert.ok(others.some((session) => session.id === awayId));

    assert.equal((await end(here, awayId)).status, 200);
    assert.equal((await end(here, awayId)).status, 404);
    assert.equal((await end(here, current.id)).status, 404);
    assert.equal((await end(here, String(logs[0]._id))).status, 404);
    assert.equal((await end(here, { $ne: '' })).status, 400);
    assert.deepEqual(
      await Promise.all([here, away, kept, otherCookie].map(async (cookie) => (await get('/auth/me', cookie)).status)),
      [200, 401, 200, 200]
    );
  });

  it('notes the last use at most once a minute', async () => {
    const cookie = await signIn(row);
    const recent = new Date(Date.now() - 30 * 1000);
    logs[0].lastActiveTime = recent;
    await get('/auth/me', cookie);
    assert.equal(logs[0].lastActiveTime, recent);
    logs[0].lastActiveTime = new Date(Date.now() - 5 * 60 * 1000);
    await get('/auth/me', cookie);
    assert.ok(Date.now() - logs[0].lastActiveTime < 5000);
  });

  it('lets staff without any module change their own name', async () => {
    const cookie = await signIn(row);
    assert.equal((await call('PUT', `/management-users/${row._id}`, { cookie, body: { name: 'New Name' } })).status, 200);
    assert.equal(row.name, 'New Name');
  });
});

describe('login activity', () => {
  it('shows new devices, failed attempts and ended sessions of the own account', async () => {
    await login(await add(), 'wrong', { ip: newIp() });
    const first = await signIn(row, { 'x-device-id': 'laptop' });
    await call('POST', '/auth/logout', { cookie: first });
    await login(row, 'wrong', { ip: newIp() });
    await signIn(row, { 'x-device-id': 'phone' });
    const here = await signIn(row, { 'x-device-id': 'laptop' });
    logs.forEach((log, i) => { log.loginTime = new Date(Date.now() - (10 - i) * 1000); });

    const res = await get('/auth/activity', here);
    const statuses = res.body.activities.map((activity) => activity.status);
    assert.deepEqual([...statuses].sort(), ['active', 'ended', 'failed', 'new_device']);
    assert.equal(res.body.activities.filter((activity) => activity.isCurrent).length, 1);
    assert.ok(!res.text.includes('sess_'));
    assert.equal((await get('/auth/activity')).status, 401);
  });

  it('recognises devices and takes the location from the server side only', async () => {
    const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605 Version/18.0 Mobile/15E148 Safari/604.1';
    await signIn(row, { 'user-agent': iphone, 'cf-ipcountry': 'IN', 'cf-ipcity': 'Coimbatore', 'x-client-location': 'Fake City' });
    assert.deepEqual([logs[0].browser, logs[0].operatingSystem, logs[0].deviceType, logs[0].location],
      ['Safari', 'iOS', 'mobile', 'Coimbatore, India']);
    await signIn(row, {}, '192.168.1.5');
    assert.equal(logs[1].location, 'Local Network');
    await signIn(row, {}, '183.83.148.126');
    assert.equal(logs[2].location, 'India');
  });
});
