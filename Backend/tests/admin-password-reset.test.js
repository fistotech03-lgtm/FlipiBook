const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const harness = require('./helpers/adminHarness');
const { audits, resets, mails, add, call, login } = harness;

let lastIp = 0;
const newIp = () => `203.0.113.${(lastIp += 1)}`;
const until = async (isDone) => {
  for (let i = 0; i < 100 && !isDone(); i += 1) await new Promise((resolve) => setTimeout(resolve, 5));
  assert.ok(isDone());
};
const settle = () => new Promise((resolve) => setTimeout(resolve, 30));
const ask = (userId, ip = newIp()) => call('POST', '/auth/forgot-password', { ip, body: { userId } });
const reset = (userId, code, newPassword = 'Fresh@123', ip = newIp()) =>
  call('POST', '/auth/reset-password', { ip, body: { userId, code, newPassword } });
const wrong = (code) => (code === '111111' ? '222222' : '111111');

let row;
const getCode = async () => {
  const before = mails.length;
  assert.equal((await ask(row.userId)).status, 200);
  await until(() => mails.length > before);
  return mails.at(-1).otp;
};
beforeEach(async () => {
  row = await add({ userId: `FLIPI_R${lastIp}`, email: `person${lastIp}@example.com`, mustChangePassword: true });
});

describe('forgotten password', () => {
  it('sends a code to the account email and sets the new password with it', async () => {
    const old = (await login(row, 'Old@12345', { ip: newIp() })).cookie;
    const code = await getCode();
    assert.deepEqual({ ...mails[0] }, { caller: 'admin', type: 'admin-password-reset', to: row.email, otp: code });
    assert.match(code, /^\d{6}$/);
    assert.ok(!JSON.stringify(resets).includes(code));

    assert.equal((await reset(row.email.toUpperCase(), code)).status, 200);
    assert.equal((await call('GET', '/auth/me', { cookie: old })).status, 401);
    assert.equal((await login(row, 'Old@12345', { ip: newIp() })).status, 401);
    assert.equal((await login(row, 'Fresh@123', { ip: newIp() })).body.user.mustChangePassword, false);
    assert.equal(audits.at(-1).action, 'staff.password_reset_by_email');
    assert.ok(!JSON.stringify(audits).includes('Fresh@123'));
    assert.equal((await reset(row.userId, code, 'Again@1234')).status, 400);
  });

  it('answers the same for unknown, inactive and failing accounts, and sends nothing', async () => {
    const inactive = await add({ userId: 'FLIPI_OFF', status: 'De-Active' });
    const known = await ask(row.userId);
    await until(() => mails.length === 1);
    for (const res of [await ask('FLIPI_NOBODY'), await ask(inactive.userId)]) {
      assert.deepEqual([res.status, res.text], [known.status, known.text]);
    }
    harness.failMail = true;
    assert.equal((await ask(row.email)).text, known.text);
    await settle();
    assert.equal(mails.length, 1);
  });

  it('refuses wrong, expired, replaced and malformed codes', async () => {
    const first = await getCode();
    const second = await getCode();
    if (first !== second) assert.equal((await reset(row.userId, first)).status, 400);
    const bad = await reset(row.userId, wrong(second));
    assert.deepEqual([bad.status, bad.body.field], [400, 'code']);
    assert.equal((await reset(row.userId, { $ne: '' })).status, 400);
    assert.equal((await reset({ $ne: '' }, second)).status, 400);
    assert.equal((await reset(row.userId, second, 'weak')).body.field, 'newPassword');
    resets[0].expiresAt = new Date(Date.now() - 1);
    assert.equal((await reset(row.userId, second)).status, 400);
    assert.equal((await login(row, 'Old@12345', { ip: newIp() })).status, 200);
  });

  it('stops accepting a code after five wrong guesses', async () => {
    const code = await getCode();
    for (let i = 0; i < 5; i += 1) assert.equal((await reset(row.userId, wrong(code))).status, 400);
    assert.equal((await reset(row.userId, code)).status, 400);
  });

  it('accepts one code only once when requests arrive together', async () => {
    const code = await getCode();
    const results = await Promise.all([reset(row.userId, code), reset(row.userId, code)]);
    assert.deepEqual(results.map((res) => res.status).sort(), [200, 400]);
  });

  it('does not work for an account deactivated after the code was sent', async () => {
    const code = await getCode();
    row.status = 'De-Active';
    assert.equal((await reset(row.userId, code)).status, 400);
  });

  it('limits requests per account name and per address', async () => {
    for (let i = 0; i < 3; i += 1) assert.equal((await ask(row.userId)).status, 200);
    const blocked = await ask(row.userId.toLowerCase());
    assert.deepEqual([blocked.status, blocked.body.code], [429, 'TOO_MANY_ATTEMPTS']);
    const ip = newIp();
    for (let i = 0; i < 10; i += 1) assert.equal((await ask(`nobody${i}`, ip)).status, 200);
    assert.equal((await ask('nobody-else', ip)).status, 429);
  });

  it('opens an account that was blocked by wrong passwords', async () => {
    for (let i = 0; i < 6; i += 1) await login(row, 'wrong', { ip: newIp() });
    assert.equal((await login(row, 'Old@12345', { ip: newIp() })).status, 429);
    assert.equal((await reset(row.userId, await getCode())).status, 200);
    assert.equal((await login(row, 'Fresh@123', { ip: newIp() })).status, 200);
  });
});

describe('changing the own password with an emailed code', () => {
  const change = (cookie, code, newPassword = 'Fresh@123') =>
    call('POST', '/auth/change-password-with-code', { cookie, ip: newIp(), body: { code, newPassword } });

  it('keeps this session, ends the others and uses the code once', async () => {
    const away = (await login(row, 'Old@12345', { ip: newIp() })).cookie;
    const here = (await login(row, 'Old@12345', { ip: newIp() })).cookie;
    assert.equal((await call('POST', '/auth/password-code', { cookie: here })).status, 200);
    const { to, otp } = mails.at(-1);
    assert.equal(to, row.email);
    assert.equal((await change(here, wrong(otp))).body.field, 'code');
    assert.equal((await change(here, otp, 'weak')).body.field, 'newPassword');
    assert.equal((await change(here, otp)).status, 200);
    assert.equal((await call('GET', '/auth/me', { cookie: here })).body.user.mustChangePassword, false);
    assert.equal((await call('GET', '/auth/me', { cookie: away })).status, 401);
    assert.equal((await login(row, 'Fresh@123', { ip: newIp() })).status, 200);
    assert.equal((await change(here, otp, 'Again@1234')).status, 400);
  });

  it('needs a session, and works only for the person who asked', async () => {
    assert.equal((await call('POST', '/auth/password-code', {})).status, 401);
    assert.equal((await change(undefined, '123456')).status, 401);
    const code = await getCode();
    const other = await add({ userId: `FLIPI_O${lastIp}` });
    const { cookie } = await login(other, 'Old@12345', { ip: newIp() });
    assert.equal((await change(cookie, code)).status, 400);
  });

  it('reports a mail failure and limits the codes', async () => {
    const { cookie } = await login(row, 'Old@12345', { ip: newIp() });
    const send = () => call('POST', '/auth/password-code', { cookie });
    harness.failMail = true;
    const failed = await send();
    assert.equal(failed.status, 502);
    assert.ok(!failed.text.includes('offline'));
    harness.failMail = false;
    for (let i = 0; i < 4; i += 1) assert.equal((await send()).status, 200);
    assert.equal((await send()).status, 429);
  });
});
