import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import { startApp, resetDb, loginAs, SEED_USERS } from './helpers.js';
import { isConnectionError } from '../src/utils/dbErrors.js';

let app;
before(async () => {
  await resetDb();
  app = await startApp();
});
after(() => app.close());

// Every error body should look like { error: { code, errorCode, message, details } }
const assertEnvelope = ({ status, body }, code, errorCode) => {
  assert.equal(status, code);
  assert.equal(body.error.code, code);
  assert.equal(body.error.errorCode, errorCode);
  assert.equal(typeof body.error.message, 'string');
  assert.ok(Array.isArray(body.error.details));
};

test('unknown route -> 404 NOT_FOUND envelope', async () => {
  assertEnvelope(await app.request('/nope'), 404, 'NOT_FOUND');
});

test('malformed JSON body -> 400 INVALID_JSON envelope', async () => {
  const res = await app.request('/auth/login', { method: 'POST', body: '{ not json' , headers: { 'Content-Type': 'application/json' } });
  assertEnvelope(res, 400, 'INVALID_JSON');
});

test('missing / bad token -> 401 UNAUTHORIZED envelope', async () => {
  assertEnvelope(await app.request('/users/me'), 401, 'UNAUTHORIZED');
  assertEnvelope(await app.request('/users/me', { token: 'garbage' }), 401, 'UNAUTHORIZED');
});

test('valid login still works through the helpers', async () => {
  const { token, user } = await loginAs(app, SEED_USERS.guestA);
  assert.equal(user.role, 'Guest');
  const me = await app.request('/users/me', { token });
  assert.equal(me.status, 200);
});

test('/health reports database up', async () => {
  const res = await app.request('/health');
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, { status: 'ok', database: 'up' });
});

test('isConnectionError recognises the connection failures', () => {
  for (const code of ['ECONNREFUSED', 'ETIMEDOUT', '08006', '08001', '57P01', '57P03']) {
    assert.equal(isConnectionError({ code }), true, code);
  }
  assert.equal(isConnectionError({ errors: [{ code: 'ECONNREFUSED' }] }), true);
  for (const code of ['23505', '23503', '23514', '23P01', '42P01', undefined]) {
    assert.equal(isConnectionError({ code }), false, String(code));
  }
});

test('wrong password -> 401 INVALID_CREDENTIALS envelope', async () => {
  const res = await app.request('/auth/login', { method: 'POST', body: { email: SEED_USERS.guestA, password: 'nope' } });
  assertEnvelope(res, 401, 'INVALID_CREDENTIALS');
});

test('login with no fields -> 422 VALIDATION_ERROR with field details', async () => {
  const res = await app.request('/auth/login', { method: 'POST', body: {} });
  assertEnvelope(res, 422, 'VALIDATION_ERROR');
  assert.deepEqual(res.body.error.details.map((d) => d.field), ['email', 'password']);
});

test('register: bad input -> 422, duplicate email -> 409 EMAIL_ALREADY_EXISTS', async () => {
  const bad = await app.request('/auth/register', { method: 'POST', body: { name: 'x' } });
  assertEnvelope(bad, 422, 'VALIDATION_ERROR');
  assert.ok(bad.body.error.details.every((d) => d.field && d.issue));

  const dup = await app.request('/auth/register', {
    method: 'POST',
    body: {
      name: 'Dup Licate', email: SEED_USERS.guestA.toUpperCase(), password: 'Password1',
      phone: '03001234567', date_of_birth: '1999-01-01', cnic: '4210112345678',
    },
  });
  assertEnvelope(dup, 409, 'EMAIL_ALREADY_EXISTS');
});

test('/users/me for a user that no longer exists -> 404 USER_NOT_FOUND envelope', async () => {
  // A token can outlive its account, so sign one for an id that's not in the DB.
  const token = jwt.sign({ sub: '999999', role: 'Guest', hotel_id: null }, process.env.JWT_SECRET, { expiresIn: 60 });
  assertEnvelope(await app.request('/users/me', { token }), 404, 'USER_NOT_FOUND');
});
