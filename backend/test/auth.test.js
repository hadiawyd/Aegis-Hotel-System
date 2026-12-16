import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp, resetDb, loginAs, SEED_USERS } from './helpers.js';

let app;
before(async () => {
  await resetDb();
  app = await startApp();
});
after(() => app.close());

const newUser = (over = {}) => ({
  name: 'Sara Test',
  email: 'sara.test@example.com',
  password: 'Passw0rdX',
  phone: '03001234567',
  dateOfBirth: '1995-05-05',
  cnicNo: '4210112345678',
  ...over,
});
const fieldsOf = (res) => res.body.error.details.map((d) => d.field);

test('register with the new field names -> 201 enveloped, no secrets', async () => {
  const res = await app.request('/auth/register', { method: 'POST', body: newUser() });
  assert.equal(res.status, 201);
  assert.deepEqual(Object.keys(res.body.data).sort(), ['role', 'userId']);
  assert.equal(res.body.data.role, 'Guest');
  assert.deepEqual(res.body.warnings, []);
});

test('register still accepts the old date_of_birth / cnic names', async () => {
  const { dateOfBirth, cnicNo, ...rest } = newUser({ email: 'old.names@example.com' });
  const res = await app.request('/auth/register', {
    method: 'POST',
    body: { ...rest, date_of_birth: dateOfBirth, cnic: cnicNo },
  });
  assert.equal(res.status, 201);
});

test('register: weak passwords -> 422 on password', async () => {
  for (const password of ['short1A', 'alllowercase1', 'NoDigitsHere', 'ALLUPPER']) {
    const res = await app.request('/auth/register', {
      method: 'POST',
      body: newUser({ email: 'weak@example.com', password }),
    });
    assert.equal(res.status, 422, password);
    assert.deepEqual(fieldsOf(res), ['password'], password);
  }
});

test('register: under 18 -> 422 on dateOfBirth, exactly 18 today is fine', async () => {
  const now = new Date();
  const ymd = (y) => `${now.getUTCFullYear() - y}-${String(now.getUTCMonth() + 1).padStart(2, '0')}-${String(now.getUTCDate()).padStart(2, '0')}`;

  const young = await app.request('/auth/register', { method: 'POST', body: newUser({ email: 'young@example.com', dateOfBirth: ymd(17) }) });
  assert.equal(young.status, 422);
  assert.deepEqual(fieldsOf(young), ['dateOfBirth']);

  const adult = await app.request('/auth/register', { method: 'POST', body: newUser({ email: 'adult@example.com', dateOfBirth: ymd(18) }) });
  assert.equal(adult.status, 201);
});

test('register: several bad fields are all reported', async () => {
  const res = await app.request('/auth/register', { method: 'POST', body: { name: 'x', email: 'nope' } });
  assert.equal(res.status, 422);
  assert.deepEqual(fieldsOf(res).sort(), ['cnicNo', 'dateOfBirth', 'email', 'name', 'password', 'phone']);
});

test('register: duplicate email (any casing) -> 409 EMAIL_ALREADY_EXISTS', async () => {
  const res = await app.request('/auth/register', { method: 'POST', body: newUser({ email: 'SARA.TEST@example.com' }) });
  assert.equal(res.status, 409);
  assert.equal(res.body.error.errorCode, 'EMAIL_ALREADY_EXISTS');
  assert.equal(res.body.error.message, 'Email is already registered.');
});

test('login -> flat enveloped data: token, expiresIn, role, userId, hotelId, mustChangePassword', async () => {
  const res = await app.request('/auth/login', { method: 'POST', body: { email: SEED_USERS.adminA, password: 'Password1' } });
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.warnings, []);
  assert.equal(typeof res.body.data.token, 'string');
  const { token, ...rest } = res.body.data;
  assert.equal(typeof token, 'string');
  assert.deepEqual(rest, { expiresIn: 3600, role: 'Admin', userId: 7, hotelId: 1, mustChangePassword: false });

  const guest = await app.request('/auth/login', { method: 'POST', body: { email: SEED_USERS.guestA, password: 'Password1' } });
  assert.equal(guest.body.data.hotelId, null);
  assert.equal(guest.body.data.mustChangePassword, false);
});

test('login keeps one generic 401 for unknown email and wrong password', async () => {
  const a = await app.request('/auth/login', { method: 'POST', body: { email: 'ghost@example.com', password: 'Password1' } });
  const b = await app.request('/auth/login', { method: 'POST', body: { email: SEED_USERS.guestA, password: 'WrongPass1' } });
  assert.equal(a.status, 401);
  assert.deepEqual(a.body, b.body);
});

test('logout revokes the token: reuse -> 401, other tokens unaffected', async () => {
  const one = await loginAs(app, SEED_USERS.guestA);
  const two = await loginAs(app, SEED_USERS.guestA);
  assert.equal((await app.request('/users/me', { token: one.token })).status, 200);

  const out = await app.request('/auth/logout', { method: 'POST', token: one.token });
  assert.equal(out.status, 200);
  assert.equal(out.body.data.message, 'Logged out.');

  const reuse = await app.request('/users/me', { token: one.token });
  assert.equal(reuse.status, 401);
  assert.equal(reuse.body.error.errorCode, 'UNAUTHORIZED');

  assert.equal((await app.request('/users/me', { token: two.token })).status, 200);
});

test('logout twice -> second is 401, logout without a token -> 401', async () => {
  const { token } = await loginAs(app, SEED_USERS.guestB);
  await app.request('/auth/logout', { method: 'POST', token });
  assert.equal((await app.request('/auth/logout', { method: 'POST', token })).status, 401);
  assert.equal((await app.request('/auth/logout', { method: 'POST' })).status, 401);
});

test('logout stores sha256(token) with the token expiry', async () => {
  const { token } = await loginAs(app, SEED_USERS.adminB);
  await app.request('/auth/logout', { method: 'POST', token });
  const { createHash } = await import('node:crypto');
  const { pool } = await import('../src/config/db.js');
  const { rows } = await pool.query(
    'SELECT extract(epoch FROM expires_at)::int AS exp FROM token_denylist WHERE token_hash = $1',
    [createHash('sha256').update(token).digest('hex')]
  );
  assert.equal(rows.length, 1);
  const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString());
  assert.equal(rows[0].exp, payload.exp);
});
