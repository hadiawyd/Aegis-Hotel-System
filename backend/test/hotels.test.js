import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp, resetDb, loginAs, SEED_USERS } from './helpers.js';

let app;
let adminA;
let guest;
before(async () => {
  await resetDb();
  app = await startApp();
  adminA = (await loginAs(app, SEED_USERS.adminA)).token;
  guest = (await loginAs(app, SEED_USERS.guestA)).token;
});
after(() => app.close());

const put = (id, body, token = adminA) => app.request(`/hotels/${id}`, { method: 'PUT', token, body });

test('GET /hotels is public, paginated and camelCase', async () => {
  const res = await app.request('/hotels');
  assert.equal(res.status, 200);
  assert.equal(res.body.data.length, 2);
  assert.equal(res.body.meta.totalItems, 2);
  assert.deepEqual(res.body.data[0], {
    hotelId: 1, name: 'Pearl Continental', location: 'Karachi',
    description: '5-star hotel in the heart of the city.', contactNumber: '02135660000',
    policies: 'Check-in from 2 PM. No smoking in rooms.',
    cancellationWindowHours: 24, serviceChargePercent: 5, taxPercent: 16, rating: 4.5,
  });
  const paged = await app.request('/hotels?page=2&limit=1');
  assert.equal(paged.body.data[0].hotelId, 2);
  assert.equal((await app.request('/hotels?limit=500')).status, 422);
});

test('GET /hotels?location= filters by city, case-insensitively', async () => {
  const kar = await app.request('/hotels?location=karachi');
  assert.deepEqual(kar.body.data.map((h) => h.hotelId), [1]);
  assert.equal(kar.body.meta.totalItems, 1);
  assert.deepEqual((await app.request('/hotels?location=LAH')).body.data.map((h) => h.hotelId), [2]);
  assert.equal((await app.request('/hotels?location=Quetta')).body.data.length, 0);
  assert.equal((await app.request('/hotels?location=%25')).body.data.length, 0); // % is not a wildcard
});

test('GET /hotels hides inactive hotels, GET /hotels/:id 404s for them', async () => {
  const { pool } = await import('../src/config/db.js');
  await pool.query('UPDATE hotels SET is_active = FALSE WHERE hotel_id = 2');
  try {
    assert.equal((await app.request('/hotels')).body.data.length, 1);
    const res = await app.request('/hotels/2');
    assert.equal(res.status, 404);
    assert.equal(res.body.error.errorCode, 'HOTEL_NOT_FOUND');
  } finally {
    await pool.query('UPDATE hotels SET is_active = TRUE WHERE hotel_id = 2');
  }
});

test('GET /hotels/:id is public; unknown / bad id', async () => {
  assert.equal((await app.request('/hotels/1')).body.data.name, 'Pearl Continental');
  assert.equal((await app.request('/hotels/999')).status, 404);
  assert.equal((await app.request('/hotels/abc')).status, 422);
});

test('PUT /hotels/:id as the own-hotel Admin updates and returns the hotel', async () => {
  const res = await put(1, { name: 'Pearl Continental Karachi', location: 'Karachi Central', contactNumber: '021-3566-0000', policies: 'Quiet hours after 10 PM.',
    cancellationWindowHours: 48, serviceChargePercent: 7.5, taxPercent: 10 });
  assert.equal(res.status, 200);
  assert.equal(res.body.data.name, 'Pearl Continental Karachi');
  assert.equal(res.body.data.location, 'Karachi Central');
  assert.equal(res.body.data.cancellationWindowHours, 48);
  assert.equal(res.body.data.serviceChargePercent, 7.5);
  assert.equal((await app.request('/hotels/1')).body.data.taxPercent, 10);
});

test('PUT /hotels/:id: roles and ownership', async () => {
  assert.equal((await put(1, { name: 'No Token' }, null)).status, 401);
  assert.equal((await put(1, { name: 'Guest Edit' }, guest)).status, 403);
  const other = await put(2, { name: 'Not Mine' });
  assert.equal(other.status, 403);
  assert.equal(other.body.error.errorCode, 'FORBIDDEN');
  assert.equal((await put(999, { name: 'Ghost' })).status, 404);
});

test('PUT /hotels/:id range validation', async () => {
  for (const bad of [
    { cancellationWindowHours: 169 }, { cancellationWindowHours: -1 }, { cancellationWindowHours: 1.5 },
    { serviceChargePercent: 101 }, { taxPercent: -0.1 }, { taxPercent: 'abc' }, { name: '  ' }, { contactNumber: 'call me' },
  ]) {
    const res = await put(1, bad);
    assert.equal(res.status, 422, JSON.stringify(bad));
    assert.equal(res.body.error.details[0].field, Object.keys(bad)[0]);
  }
  assert.equal((await put(1, { cancellationWindowHours: 0, serviceChargePercent: 0, taxPercent: 100 })).status, 200);
  assert.equal((await put(1, { cancellationWindowHours: 168 })).status, 200);
  assert.equal((await put(1, {})).status, 422);
});

test('changing charges leaves existing bookings\' totalCost alone', async () => {
  const { pool } = await import('../src/config/db.js');
  const before = (await pool.query('SELECT booking_id, total_cost::text FROM bookings ORDER BY booking_id')).rows;
  assert.equal((await put(1, { serviceChargePercent: 50, taxPercent: 50 })).status, 200);
  const after = (await pool.query('SELECT booking_id, total_cost::text FROM bookings ORDER BY booking_id')).rows;
  assert.deepEqual(after, before);
  const adminRes = await app.request('/bookings', { token: adminA });
  assert.equal(adminRes.status, 200);
  const b = adminRes.body.data.find((x) => String(x.bookingId) === '5042' || x.bookingId === 5042);
  if (b) assert.equal(Number(b.totalCost), 5481);
});

// ---- Admin story: cancellation window, service charge and tax drive the rules for new quotes ----
const at = (days, hours = 0) =>
  new Date(Math.ceil((Date.now() + days * 864e5 + hours * 36e5) / 6e4) * 6e4).toISOString().replace(/\.\d+Z/, 'Z');

test('new quotes use the Admin\'s service charge and tax (room 407: 3 h x 1000)', async () => {
  assert.equal((await put(1, { serviceChargePercent: 10, taxPercent: 20 })).status, 200);
  const quote = await app.request('/bookings/quote', {
    method: 'POST', token: guest, body: { roomId: 407, startTime: at(30), endTime: at(30, 3) },
  });
  assert.equal(quote.status, 200);
  // 3000 room + 300 service (10%) + 660 tax (20% of 3300) = 3960
  assert.deepEqual(
    [quote.body.data.roomCharge, quote.body.data.serviceCharge, quote.body.data.tax, quote.body.data.totalCost],
    [3000, 300, 660, 3960]
  );
  assert.equal(quote.body.data.serviceChargePercent, 10);
  assert.equal(quote.body.data.taxPercent, 20);

  assert.equal((await put(1, { serviceChargePercent: 0, taxPercent: 0 })).status, 200);
  const free = await app.request('/bookings/quote', {
    method: 'POST', token: guest, body: { roomId: 407, startTime: at(30), endTime: at(30, 3) },
  });
  assert.equal(free.body.data.totalCost, 3000);
});

test('the cancellation window the Admin sets decides whether a Guest may cancel', async () => {
  // Guest B's booking 5042 starts about two days from now.
  const guestB = (await loginAs(app, SEED_USERS.guestB)).token;
  assert.equal((await put(1, { cancellationWindowHours: 168 })).status, 200); // a full week
  const blocked = await app.request('/bookings/5042/cancel', { method: 'POST', token: guestB, body: { reason: 'Plans changed' } });
  assert.equal(blocked.status, 409);
  assert.equal(blocked.body.error.errorCode, 'BOOKING_NOT_CANCELLABLE');

  assert.equal((await put(1, { cancellationWindowHours: 0 })).status, 200);
  const allowed = await app.request('/bookings/5042/cancel', { method: 'POST', token: guestB, body: { reason: 'Plans changed' } });
  assert.equal(allowed.status, 200);
});
