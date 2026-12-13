import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp, resetDb, loginAs, SEED_USERS } from './helpers.js';

// Whole-minute future ISO timestamps so tests pass regardless of when the suite runs.
const baseMinuteMs = Math.ceil(Date.now() / 60000) * 60000;
const isoAt = (offsetHours) => new Date(baseMinuteMs + offsetHours * 3600 * 1000).toISOString();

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

const createBooking = (body, { token = guestA, headers = {} } = {}) =>
  app.request('/bookings', { method: 'POST', token, body, headers });

const quoteBooking = (body, token = guestA) =>
  app.request('/bookings/quote', { method: 'POST', token, body });

const cancelBooking = (id, body = {}, token = guestA) =>
  app.request(`/bookings/${id}/cancel`, { method: 'POST', token, body });

const setStatus = (id, status, token = adminA) =>
  app.request(`/bookings/${id}/status`, { method: 'PUT', token, body: { status } });

const setPayment = (id, body, token = adminA) =>
  app.request(`/bookings/${id}/payment`, { method: 'PUT', token, body });

test('POST /bookings/quote and POST /bookings return the exact same totalCost (PKR 5,481 for 3 h x 1,500)', async () => {
  const payload = { roomId: 406, startTime: isoAt(100), endTime: isoAt(103) };

  const quoteRes = await quoteBooking(payload);
  assert.equal(quoteRes.status, 200);
  assert.deepEqual(quoteRes.body.warnings, []);
  assert.equal(quoteRes.body.data.durationHours, 3);
  assert.equal(quoteRes.body.data.roomCharge, 4500);
  assert.equal(quoteRes.body.data.serviceCharge, 225);
  assert.equal(quoteRes.body.data.tax, 756);
  assert.equal(quoteRes.body.data.totalCost, 5481);
  assert.equal(quoteRes.body.data.currency, 'PKR');

  const bookingRes = await createBooking(payload);
  assert.equal(bookingRes.status, 201);
  assert.equal(bookingRes.body.data.totalCost, quoteRes.body.data.totalCost);
  assert.equal(bookingRes.body.data.currency, 'PKR');
});

test('overlapping bookings return 409 ROOM_UNAVAILABLE, while back-to-back slots are allowed', async () => {
  // Base slot: [120h, 123h) on room 406.
  const base = await createBooking({ roomId: 406, startTime: isoAt(120), endTime: isoAt(123) });
  assert.equal(base.status, 201);

  // Exact, partial, and contained overlaps must all be rejected with 409 ROOM_UNAVAILABLE.
  for (const [startH, endH] of [
    [120, 123],
    [119, 121],
    [122, 125],
    [121, 122],
  ]) {
    const overlap = await createBooking(
      { roomId: 406, startTime: isoAt(startH), endTime: isoAt(endH) },
      { token: guestB }
    );
    assert.equal(overlap.status, 409, `${startH}-${endH}`);
    assert.equal(overlap.body.error.errorCode, 'ROOM_UNAVAILABLE');
  }

  // Half-open [start, end): starting at 123h or ending at 120h must succeed.
  const rightAfter = await createBooking(
    { roomId: 406, startTime: isoAt(123), endTime: isoAt(125) },
    { token: guestB }
  );
  assert.equal(rightAfter.status, 201);

  const rightBefore = await createBooking(
    { roomId: 406, startTime: isoAt(118), endTime: isoAt(120) },
    { token: guestB }
  );
  assert.equal(rightBefore.status, 201);
});

test('Idempotency-Key replays the original booking (200) and rejects reuse with a different body (409)', async () => {
  const key = 'booking-idem-test-001';
  const payload = { roomId: 406, startTime: isoAt(140), endTime: isoAt(142) };

  const first = await createBooking(payload, { headers: { 'Idempotency-Key': key } });
  assert.equal(first.status, 201);
  const bookingId = first.body.data.bookingId;

  // Same key + same body -> 200 replay with identical bookingId (not a 409 overlap).
  const replay = await createBooking(payload, { headers: { 'Idempotency-Key': key } });
  assert.equal(replay.status, 200);
  assert.equal(replay.body.data.bookingId, bookingId);
  assert.equal(replay.body.data.totalCost, first.body.data.totalCost);

  // Same key + different body -> 409 IDEMPOTENCY_KEY_REUSED.
  const reused = await createBooking(
    { roomId: 406, startTime: isoAt(140), endTime: isoAt(143) },
    { headers: { 'Idempotency-Key': key } }
  );
  assert.equal(reused.status, 409);
  assert.equal(reused.body.error.errorCode, 'IDEMPOTENCY_KEY_REUSED');
});

test('guest cancellation window (24 h on Hotel 1), ownership, and Admin cancellation rules', async () => {
  // Outside 24 h window: Guest A can cancel and the slot is released for re-booking.
  const farSlot = { roomId: 406, startTime: isoAt(160), endTime: isoAt(162) };
  const farBooking = await createBooking(farSlot);
  assert.equal(farBooking.status, 201);
  const farId = farBooking.body.data.bookingId;

  // Another guest cannot cancel Guest A's booking (404 so existence isn't leaked).
  const otherGuest = await cancelBooking(farId, {}, guestB);
  assert.equal(otherGuest.status, 404);
  assert.equal(otherGuest.body.error.errorCode, 'BOOKING_NOT_FOUND');

  const cancelled = await cancelBooking(farId, { reason: 'Plans changed' }, guestA);
  assert.equal(cancelled.status, 200);
  assert.equal(cancelled.body.data.status, 'Cancelled');
  assert.ok(cancelled.body.data.cancelledAt);
  assert.equal(cancelled.body.data.cancelledBy, 101);
  assert.deepEqual(cancelled.body.warnings, []);

  // Re-booking the cancelled slot must succeed.
  assert.equal((await createBooking(farSlot, { token: guestB })).status, 201);

  // Inside 24 h window (starts in 2 h): Guest is blocked with 409 BOOKING_NOT_CANCELLABLE.
  const nearBooking = await createBooking({ roomId: 406, startTime: isoAt(2), endTime: isoAt(4) });
  assert.equal(nearBooking.status, 201);
  const nearId = nearBooking.body.data.bookingId;
  const nearCost = nearBooking.body.data.totalCost;

  const tooLate = await cancelBooking(nearId, {}, guestA);
  assert.equal(tooLate.status, 409);
  assert.equal(tooLate.body.error.errorCode, 'BOOKING_NOT_CANCELLABLE');

  // Pay it first so we also verify the refund warning when Admin cancels a Paid booking.
  assert.equal((await setPayment(nearId, { paymentStatus: 'Paid', amount: nearCost })).status, 200);

  // Admin must provide a reason (422 without one), and other-hotel Admin gets 403.
  const noReason = await cancelBooking(nearId, {}, adminA);
  assert.equal(noReason.status, 422);
  assert.equal(noReason.body.error.details[0].field, 'reason');

  assert.equal((await cancelBooking(nearId, { reason: 'Wrong hotel' }, adminB)).status, 403);

  const adminCancelled = await cancelBooking(nearId, { reason: 'Guest called front desk' }, adminA);
  assert.equal(adminCancelled.status, 200);
  assert.equal(adminCancelled.body.data.status, 'Cancelled');
  assert.equal(adminCancelled.body.data.paymentStatus, 'Paid');
  assert.equal(adminCancelled.body.data.cancelReason, 'Guest called front desk');
  assert.ok(adminCancelled.body.warnings.length > 0);

  // Cancelling an already-cancelled booking -> 409 BOOKING_NOT_CANCELLABLE.
  const again = await cancelBooking(nearId, { reason: 'Again' }, adminA);
  assert.equal(again.status, 409);
  assert.equal(again.body.error.errorCode, 'BOOKING_NOT_CANCELLABLE');
});

test('status transitions: Confirmed -> CheckedIn -> Completed, Confirmed -> NoShow, and illegal moves', async () => {
  // Path 1: Confirmed -> CheckedIn -> Completed.
  const created = await createBooking({ roomId: 406, startTime: isoAt(180), endTime: isoAt(182) });
  assert.equal(created.status, 201);
  const id = created.body.data.bookingId;

  // Guests and other-hotel Admins cannot change status.
  assert.equal((await setStatus(id, 'CheckedIn', guestA)).status, 403);
  assert.equal((await setStatus(id, 'CheckedIn', adminB)).status, 403);

  // Cannot skip CheckedIn (Confirmed -> Completed is illegal).
  const skip = await setStatus(id, 'Completed');
  assert.equal(skip.status, 409);
  assert.equal(skip.body.error.errorCode, 'INVALID_STATUS_TRANSITION');

  // Cannot mark NoShow before startTime has passed.
  const earlyNoShow = await setStatus(id, 'NoShow');
  assert.equal(earlyNoShow.status, 409);
  assert.equal(earlyNoShow.body.error.errorCode, 'INVALID_STATUS_TRANSITION');

  const checkedIn = await setStatus(id, 'CheckedIn');
  assert.equal(checkedIn.status, 200);
  assert.equal(checkedIn.body.data.status, 'CheckedIn');

  // Cannot go CheckedIn -> NoShow.
  const badFromCheckedIn = await setStatus(id, 'NoShow');
  assert.equal(badFromCheckedIn.status, 409);
  assert.equal(badFromCheckedIn.body.error.errorCode, 'INVALID_STATUS_TRANSITION');

  const completed = await setStatus(id, 'Completed');
  assert.equal(completed.status, 200);
  assert.equal(completed.body.data.status, 'Completed');

  // Completed is terminal.
  const fromTerminal = await setStatus(id, 'CheckedIn');
  assert.equal(fromTerminal.status, 409);
  assert.equal(fromTerminal.body.error.errorCode, 'INVALID_STATUS_TRANSITION');

  // Path 2: Confirmed -> NoShow once startTime has passed.
  const noShowBooking = await createBooking({ roomId: 406, startTime: isoAt(200), endTime: isoAt(202) });
  assert.equal(noShowBooking.status, 201);
  const noShowId = noShowBooking.body.data.bookingId;

  const { pool } = await import('../src/config/db.js');
  await pool.query(
    "UPDATE bookings SET start_time = now() - interval '1 hour', end_time = now() + interval '1 hour' WHERE booking_id = $1",
    [noShowId]
  );

  const markedNoShow = await setStatus(noShowId, 'NoShow');
  assert.equal(markedNoShow.status, 200);
  assert.equal(markedNoShow.body.data.status, 'NoShow');

  // NoShow is terminal.
  const afterNoShow = await setStatus(noShowId, 'CheckedIn');
  assert.equal(afterNoShow.status, 409);
  assert.equal(afterNoShow.body.error.errorCode, 'INVALID_STATUS_TRANSITION');
});

test('payment transitions and exact amount = totalCost check', async () => {
  const created = await createBooking({ roomId: 406, startTime: isoAt(220), endTime: isoAt(222) });
  assert.equal(created.status, 201);
  const id = created.body.data.bookingId;
  const total = created.body.data.totalCost;

  // Auth / ownership checks.
  assert.equal((await setPayment(id, { paymentStatus: 'Paid', amount: total }, guestA)).status, 403);
  assert.equal((await setPayment(id, { paymentStatus: 'Paid', amount: total }, adminB)).status, 403);

  // Pending -> Refunded is illegal.
  const refundUnpaid = await setPayment(id, { paymentStatus: 'Refunded', amount: total });
  assert.equal(refundUnpaid.status, 409);
  assert.equal(refundUnpaid.body.error.errorCode, 'INVALID_PAYMENT_TRANSITION');

  // Pending -> Paid with wrong amount -> 422 on amount.
  for (const wrongAmount of [total - 1, total + 0.01, 0]) {
    const mismatch = await setPayment(id, { paymentStatus: 'Paid', amount: wrongAmount });
    assert.equal(mismatch.status, 422, String(wrongAmount));
    assert.equal(mismatch.body.error.errorCode, 'VALIDATION_ERROR');
    assert.equal(mismatch.body.error.details[0].field, 'amount');
  }

  // Pending -> Paid with exact amount succeeds.
  const paid = await setPayment(id, { paymentStatus: 'Paid', amount: total, note: 'Cash receipt R-2001' });
  assert.equal(paid.status, 200);
  assert.equal(paid.body.data.paymentStatus, 'Paid');
  assert.equal(paid.body.data.paymentNote, 'Cash receipt R-2001');

  // Paid -> Paid is illegal.
  const doublePay = await setPayment(id, { paymentStatus: 'Paid', amount: total });
  assert.equal(doublePay.status, 409);
  assert.equal(doublePay.body.error.errorCode, 'INVALID_PAYMENT_TRANSITION');

  // Paid -> Refunded with wrong amount -> 422 on amount.
  const badRefundAmt = await setPayment(id, { paymentStatus: 'Refunded', amount: total - 0.5 });
  assert.equal(badRefundAmt.status, 422);
  assert.equal(badRefundAmt.body.error.details[0].field, 'amount');

  // Paid -> Refunded with exact amount succeeds.
  const refunded = await setPayment(id, { paymentStatus: 'Refunded', amount: total, note: 'Refunded in cash' });
  assert.equal(refunded.status, 200);
  assert.equal(refunded.body.data.paymentStatus, 'Refunded');
  assert.equal(refunded.body.data.paymentNote, 'Refunded in cash');

  // Refunded is terminal.
  const afterRefund = await setPayment(id, { paymentStatus: 'Paid', amount: total });
  assert.equal(afterRefund.status, 409);
  assert.equal(afterRefund.body.error.errorCode, 'INVALID_PAYMENT_TRANSITION');

  // Pending -> Paid on a Cancelled booking is illegal.
  const toCancel = await createBooking({ roomId: 406, startTime: isoAt(240), endTime: isoAt(242) });
  assert.equal(toCancel.status, 201);
  const cancelledId = toCancel.body.data.bookingId;
  assert.equal((await cancelBooking(cancelledId, {}, guestA)).status, 200);

  const payCancelled = await setPayment(cancelledId, {
    paymentStatus: 'Paid',
    amount: toCancel.body.data.totalCost,
  });
  assert.equal(payCancelled.status, 409);
  assert.equal(payCancelled.body.error.errorCode, 'INVALID_PAYMENT_TRANSITION');
});
