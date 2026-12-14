import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp, resetDb, loginAs, SEED_USERS } from './helpers.js';

// Seed (see database/seed.sql): 5030 Completed, Guest B, Hotel 1 | 5042 Confirmed, Guest B, Hotel 1 |
// 5038 CheckedIn, Guest A, Hotel 1 | 5077 Confirmed, Guest B, Hotel 2.
let app;
let guestA;
let guestB;
let adminA;
let adminB;
before(async () => {
  await resetDb();
  app = await startApp();
  guestA = (await loginAs(app, SEED_USERS.guestA)).token;
  guestB = (await loginAs(app, SEED_USERS.guestB)).token;
  adminA = (await loginAs(app, SEED_USERS.adminA)).token;
  adminB = (await loginAs(app, SEED_USERS.adminB)).token;
});
after(() => app.close());

const review = (bookingId, body, token = guestB) =>
  app.request(`/bookings/${bookingId}/reviews`, { method: 'POST', token, body });

test('POST /bookings/:id/reviews: a guest reviews their Completed booking -> 201', async () => {
  const res = await review(5030, { rating: 5, comment: '  Spotless room and great service.  ' });
  assert.equal(res.status, 201);
  assert.deepEqual(res.body.warnings, []);
  const { reviewId, createdAt, ...rest } = res.body.data;
  assert.equal(typeof reviewId, 'number');
  assert.ok(!Number.isNaN(Date.parse(createdAt)));
  assert.deepEqual(rest, { bookingId: 5030, hotelId: 1, rating: 5, comment: 'Spotless room and great service.' });
});

test('POST: a second review for the same booking -> 409 REVIEW_ALREADY_EXISTS', async () => {
  const res = await review(5030, { rating: 1 });
  assert.equal(res.status, 409);
  assert.equal(res.body.error.errorCode, 'REVIEW_ALREADY_EXISTS');
});

test('POST: booking not Completed -> 409 REVIEW_NOT_ALLOWED', async () => {
  const res = await review(5042, { rating: 4 });
  assert.equal(res.status, 409);
  assert.equal(res.body.error.errorCode, 'REVIEW_NOT_ALLOWED');
});

test('POST: auth, role and ownership', async () => {
  assert.equal((await review(5030, { rating: 5 }, null)).status, 401);
  assert.equal((await review(5030, { rating: 5 }, adminA)).status, 403); // not a Guest
  const notYours = await review(5030, { rating: 5 }, guestA); // guest B's booking
  assert.equal(notYours.status, 404);
  assert.equal(notYours.body.error.errorCode, 'BOOKING_NOT_FOUND');
  assert.equal((await review(999999, { rating: 5 })).status, 404);
  assert.equal((await review('abc', { rating: 5 })).status, 404);
});

test('POST: rating must be a whole number 1-5, comment at most 1000 characters -> 422', async () => {
  for (const rating of [0, 6, 4.5, '5', null, undefined]) {
    const res = await review(5030, { rating });
    assert.equal(res.status, 422, String(rating));
    assert.equal(res.body.error.details[0].field, 'rating');
  }
  const long = await review(5030, { rating: 5, comment: 'x'.repeat(1001) });
  assert.equal(long.status, 422);
  assert.equal(long.body.error.details[0].field, 'comment');
});

test('POST: comment is optional; exactly 1000 characters is fine', async () => {
  const { pool } = await import('../src/config/db.js');
  await pool.query("UPDATE bookings SET status = 'Completed' WHERE booking_id IN (5042, 5038, 5077)");

  const bare = await review(5042, { rating: 3 });
  assert.equal(bare.status, 201);
  assert.equal(bare.body.data.comment, null);

  const max = await review(5038, { rating: 4, comment: 'y'.repeat(1000) }, guestA);
  assert.equal(max.status, 201);

  assert.equal((await review(5077, { rating: 2 })).status, 201); // hotel 2
});

test('GET /hotels/:id/reviews is public, paginated, newest first, with a shortened guest name', async () => {
  const res = await app.request('/hotels/1/reviews');
  assert.equal(res.status, 200);
  // 5030, 5042 and 5038 from this test, then the three seeded ones (5106, 5105, 5104). 5077 is hotel 2.
  assert.equal(res.body.meta.totalItems, 6);
  assert.deepEqual(res.body.data.map((r) => r.rating), [4, 3, 5, 3, 4, 5]);
  const [first] = res.body.data;
  assert.deepEqual(Object.keys(first).sort(), ['comment', 'createdAt', 'guestName', 'rating', 'reviewId']);
  assert.deepEqual(res.body.data.map((r) => r.guestName), ['Ayesha K.', 'Bilal A.', 'Bilal A.', 'Ayesha K.', 'Usman T.', 'Sara M.']);

  const paged = await app.request('/hotels/1/reviews?page=2&limit=1');
  assert.deepEqual(paged.body.data.map((r) => r.rating), [3]);
  assert.equal(paged.body.meta.isMore, true);
  assert.equal((await app.request('/hotels/2/reviews')).body.meta.totalItems, 3); // 5077 plus seeded 5202 and 5203
  assert.equal((await app.request('/hotels/999/reviews')).status, 404);
  assert.equal((await app.request('/hotels/1/reviews?limit=101')).status, 422);
});

test('GET /reviews: Admin sees only their own hotel, with bookingId', async () => {
  const a = await app.request('/reviews', { token: adminA });
  assert.equal(a.status, 200);
  assert.deepEqual(a.body.data.map((r) => r.bookingId).sort(), [5030, 5038, 5042, 5104, 5105, 5106]);
  assert.ok(a.body.data.every((r) => typeof r.reviewId === 'number' && r.guestName));

  const b = await app.request('/reviews', { token: adminB });
  assert.deepEqual(b.body.data.map((r) => r.bookingId), [5077, 5202, 5203]);
});

test('GET /reviews: ?rating= filter and its validation', async () => {
  const five = await app.request('/reviews?rating=5', { token: adminA });
  assert.deepEqual(five.body.data.map((r) => r.bookingId), [5030, 5104]);
  assert.equal(five.body.meta.totalItems, 2);
  assert.equal((await app.request('/reviews?rating=1', { token: adminA })).body.data.length, 0);
  assert.equal((await app.request('/reviews?rating=', { token: adminA })).body.data.length, 6); // empty means no filter
  for (const rating of ['0', '6', 'abc', '2.5']) {
    assert.equal((await app.request(`/reviews?rating=${rating}`, { token: adminA })).status, 422, rating);
  }
});

test('GET /reviews: 401 without a token, 403 for a Guest', async () => {
  assert.equal((await app.request('/reviews')).status, 401);
  const res = await app.request('/reviews', { token: guestA });
  assert.equal(res.status, 403);
  assert.equal(res.body.error.errorCode, 'FORBIDDEN');
});
