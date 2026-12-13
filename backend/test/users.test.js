import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp, resetDb, loginAs, SEED_USERS } from './helpers.js';

let app;
before(async () => {
  await resetDb();
  app = await startApp();
});
after(() => app.close());

test('GET /users/me -> enveloped camelCase with masked cnic', async () => {
  const { token } = await loginAs(app, SEED_USERS.guestA);
  const res = await app.request('/users/me', { token });
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.data, {
    userId: 101, name: 'Ayesha Khan', email: SEED_USERS.guestA, phone: '03001234567',
    role: 'Guest', hotelId: null, dateOfBirth: '2000-04-12', cnicNo: '*********5674',
  });
  assert.deepEqual(res.body.warnings, []);
});

test('PUT /users/me updates name and phone', async () => {
  const { token } = await loginAs(app, SEED_USERS.guestB);
  const res = await app.request('/users/me', { method: 'PUT', token, body: { name: ' Bilal A. ', phone: '03219999999' } });
  assert.equal(res.status, 200);
  assert.equal(res.body.data.name, 'Bilal A.');
  assert.equal(res.body.data.phone, '03219999999');
  assert.equal(res.body.data.cnicNo, '*********6543'); // not changed
});

test('PUT /users/me: any other field is a 422 and nothing is saved', async () => {
  const { token } = await loginAs(app, SEED_USERS.guestA);
  const res = await app.request('/users/me', {
    method: 'PUT', token, body: { name: 'Hacker Name', role: 'Admin', email: 'x@y.com', hotelId: 1 },
  });
  assert.equal(res.status, 422);
  assert.equal(res.body.error.errorCode, 'VALIDATION_ERROR');
  assert.deepEqual(res.body.error.details.map((d) => d.field).sort(), ['email', 'hotelId', 'role']);
  const me = await app.request('/users/me', { token });
  assert.equal(me.body.data.name, 'Ayesha Khan');
  assert.equal(me.body.data.role, 'Guest');
});

test('PUT /users/me validates name/phone and rejects an empty body', async () => {
  const { token } = await loginAs(app, SEED_USERS.guestA);
  const bad = await app.request('/users/me', { method: 'PUT', token, body: { name: 'x', phone: '1' } });
  assert.deepEqual(bad.body.error.details.map((d) => d.field), ['name', 'phone']);
  assert.equal((await app.request('/users/me', { method: 'PUT', token, body: {} })).status, 422);
});

test('PUT /users/me requires a login', async () => {
  assert.equal((await app.request('/users/me', { method: 'PUT', body: { name: 'Nobody' } })).status, 401);
});

test('PUT /users/me/password: wrong current, weak new, then success clears mustChangePassword', async () => {
  const { pool } = await import('../src/config/db.js');
  await pool.query('UPDATE users SET must_change_password = TRUE WHERE user_id = 101');

  let login = await app.request('/auth/login', { method: 'POST', body: { email: SEED_USERS.guestA, password: 'Password1' } });
  assert.equal(login.body.data.mustChangePassword, true);
  const token = login.body.data.token;

  const wrong = await app.request('/users/me/password', { method: 'PUT', token, body: { currentPassword: 'Nope1234', newPassword: 'Brandn3wPass' } });
  assert.equal(wrong.status, 401); // API Reference 3.3: 401 for a wrong current password
  assert.equal(wrong.body.error.details[0].field, 'currentPassword');

  const same = await app.request('/users/me/password', { method: 'PUT', token, body: { currentPassword: 'Password1', newPassword: 'Password1' } });
  assert.equal(same.status, 422);
  assert.equal(same.body.error.details[0].field, 'newPassword');

  const weak = await app.request('/users/me/password', { method: 'PUT', token, body: { currentPassword: 'Password1', newPassword: 'weakpass' } });
  assert.equal(weak.status, 422);
  assert.equal(weak.body.error.details[0].field, 'newPassword');

  const ok = await app.request('/users/me/password', { method: 'PUT', token, body: { currentPassword: 'Password1', newPassword: 'Brandn3wPass' } });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.data.message, 'Password updated.');

  assert.equal((await app.request('/auth/login', { method: 'POST', body: { email: SEED_USERS.guestA, password: 'Password1' } })).status, 401);
  login = await app.request('/auth/login', { method: 'POST', body: { email: SEED_USERS.guestA, password: 'Brandn3wPass' } });
  assert.equal(login.status, 200);
  assert.equal(login.body.data.mustChangePassword, false);
});
