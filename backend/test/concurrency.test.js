// TC-50 / TC-51 / TC-81: parallel requests for one slot, only one should win.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp, resetDb, loginAs, SEED_USERS } from './helpers.js';

let app;
let guests;
before(async () => {
  await resetDb();
  app = await startApp();
  guests = [(await loginAs(app, SEED_USERS.guestA)).token, (await loginAs(app, SEED_USERS.guestB)).token];
});
after(() => app.close());

const at = (days, hours) => new Date(Math.ceil((Date.now() + days * 864e5 + hours * 36e5) / 6e4) * 6e4).toISOString().replace(/\.\d+Z/, 'Z');
let key = 0;
const book = (roomId, startTime, endTime, token) =>
  app.request('/bookings', { method: 'POST', token, body: { roomId, startTime, endTime }, headers: { 'Idempotency-Key': `race-${++key}` } });

test('two guests book the same slot at once: exactly one 201, one 409 ROOM_UNAVAILABLE (TC-50)', async () => {
  for (let round = 0; round < 5; round++) {
    const [s, e] = [at(20 + round, 0), at(20 + round, 3)];
    const results = await Promise.all(guests.map((t) => book(406, s, e, t)));
    const statuses = results.map((r) => r.status).sort();
    assert.deepEqual(statuses, [201, 409], `round ${round}: ${statuses}`);
    assert.equal(results.find((r) => r.status === 409).body.error.errorCode, 'ROOM_UNAVAILABLE');
  }
});

test('20 parallel requests for one slot: one 201, nineteen 409, never a 5xx (TC-81 booking part)', async () => {
  const [s, e] = [at(40, 0), at(40, 2)];
  const results = await Promise.all(Array.from({ length: 20 }, (_, i) => book(407, s, e, guests[i % 2])));
  const count = (code) => results.filter((r) => r.status === code).length;
  assert.equal(count(201), 1);
  assert.equal(count(409), 19);
  assert.ok(results.every((r) => r.status < 500), 'no 5xx');

  const { pool } = await import('../src/config/db.js');
  const { rows } = await pool.query(
    "SELECT count(*)::int AS n FROM bookings WHERE room_id = 407 AND start_time = $1 AND status = 'Confirmed'", [s]);
  assert.equal(rows[0].n, 1);
});

test('overlapping (not identical) slots race too: only one of 8 wins (TC-51)', async () => {
  // Each slot is 4h long and starts 15 min after the last one, so every pair overlaps.
  const slots = Array.from({ length: 8 }, (_, i) => [at(60, i * 0.25), at(60, i * 0.25 + 4)]);
  const results = await Promise.all(slots.map(([s, e], i) => book(408, s, e, guests[i % 2])));
  assert.equal(results.filter((r) => r.status === 201).length, 1);
  assert.ok(results.every((r) => r.status === 201 || r.status === 409));
});

test('same Idempotency-Key sent in parallel creates a single booking', async () => {
  const [s, e] = [at(80, 0), at(80, 1)];
  const send = () => app.request('/bookings', { method: 'POST', token: guests[0], body: { roomId: 405, startTime: s, endTime: e }, headers: { 'Idempotency-Key': 'same-key-parallel' } });
  const results = await Promise.all([send(), send(), send()]);
  assert.ok(results.every((r) => r.status < 500), results.map((r) => r.status).join());
  const ids = new Set(results.filter((r) => r.status === 200 || r.status === 201).map((r) => r.body.data.bookingId));
  assert.equal(ids.size, 1);
});
