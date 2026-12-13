import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp, resetDb } from './helpers.js';

let app;
before(async () => {
  await resetDb();
  app = await startApp();
});
after(() => app.close());

// Whole-minute timestamps with a UTC offset, a few days out.
const at = (days, hours) => new Date(Math.ceil((Date.now() + days * 864e5 + hours * 36e5) / 6e4) * 6e4).toISOString().replace(/\.\d+Z/, 'Z');
const slot = (hotelId, s, e) =>
  `/rooms/available?${hotelId === undefined ? '' : `hotelId=${hotelId}&`}startTime=${encodeURIComponent(s)}&endTime=${encodeURIComponent(e)}`;

test('GET /rooms/available lists the free rooms of one hotel (TC-47a)', async () => {
  const res = await app.request(slot(1, at(10, 0), at(10, 3)));
  assert.equal(res.status, 200);
  assert.ok(res.body.data.length > 0);
  assert.ok(res.body.data.every((r) => r.hotelId === 1));
});

test('GET /rooms/available hides a room that is booked in that slot (TC-47a)', async () => {
  // Seeded booking 5042 holds room 405 two days out, 10:00-13:00 PKT.
  const { pool } = await import('../src/config/db.js');
  const { rows } = await pool.query('SELECT start_time, end_time FROM bookings WHERE booking_id = 5042');
  const free = await app.request(slot(1, rows[0].start_time.toISOString().replace(/\.\d+Z/, 'Z'), rows[0].end_time.toISOString().replace(/\.\d+Z/, 'Z')));
  assert.equal(free.status, 200);
  assert.ok(!free.body.data.some((r) => r.roomId === 405));
  assert.ok(free.body.data.some((r) => r.roomId === 406));
});

test('GET /rooms/available: end before start -> 422 (TC-47b)', async () => {
  const res = await app.request(slot(1, at(10, 3), at(10, 0)));
  assert.equal(res.status, 422);
});

test('GET /rooms/available: unknown hotel -> 404 HOTEL_NOT_FOUND (TC-47c)', async () => {
  const res = await app.request(slot(999, at(10, 0), at(10, 3)));
  assert.equal(res.status, 404);
  assert.equal(res.body.error.errorCode, 'HOTEL_NOT_FOUND');
});

test('GET /rooms/available: hotelId, startTime and endTime are all required', async () => {
  const noHotel = await app.request(slot(undefined, at(10, 0), at(10, 3)));
  assert.equal(noHotel.status, 422);
  assert.equal(noHotel.body.error.details[0].field, 'hotelId');

  const noTimes = await app.request('/rooms/available?hotelId=1');
  assert.equal(noTimes.status, 422);
  assert.deepEqual(noTimes.body.error.details.map((d) => d.field).sort(), ['endTime', 'startTime']);
  assert.equal((await app.request('/rooms/available?hotelId=abc')).status, 422);
});

test('GET /rooms (browse) still works without hotelId or a time range', async () => {
  assert.equal((await app.request('/rooms')).status, 200);
});
