// Bookings and payments (API reference sections 6 and 7.1, plus the status and payment
// transition tables in the test plan).
//
//   POST /bookings/quote                Guest, price breakdown before booking
//   POST /bookings                      Guest
//   GET  /bookings                      Guest sees own, Admin sees own hotel (with guest object)
//   GET  /bookings/:bookingId           Guest own, Admin own hotel
//   POST /bookings/:bookingId/cancel    Guest own (cancellation window), Admin own hotel (reason needed)
//   PUT  /bookings/:bookingId/status    Admin own hotel
//   PUT  /bookings/:bookingId/payment   Admin own hotel
import { Router } from 'express';
import { pool, query } from '../config/db.js';
import { requireAuth, requireAdmin } from '../middleware/auth.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  parseIsoDate,
  parseNonNegativeNumber,
  parsePagination,
  parsePositiveInt,
  parseTimestampWithOffset,
  sendData,
  sendError,
  sendPage,
  validationError,
} from '../utils/http.js';

const router = Router();

const BOOKING_STATUSES = ['Confirmed', 'CheckedIn', 'Completed', 'NoShow', 'Cancelled'];
const PAYMENT_STATUSES = ['Pending', 'Paid', 'Refunded'];
const ACTIVE_STATUSES = ['Confirmed', 'CheckedIn', 'Completed'];

// Legal moves through PUT .../status. Cancelling goes through POST .../cancel instead.
// Completed, Cancelled and NoShow are final.
const STATUS_TRANSITIONS = {
  Confirmed: ['CheckedIn', 'NoShow'],
  CheckedIn: ['Completed'],
};

const isAdmin = (req) => req.user?.role === 'Admin';
const tokenUserId = (req) => parsePositiveInt(req.user?.sub ?? req.user?.user_id);

const BOOKING_SELECT = `
  SELECT
    b.booking_id, b.hotel_id, b.room_id, b.guest_id,
    b.start_time, b.end_time, b.status, b.payment_status,
    b.total_cost::float8 AS total_cost, b.currency,
    b.payment_note, b.cancel_reason, b.cancelled_at, b.cancelled_by, b.created_at,
    r.room_number, r.room_type, h.name AS hotel_name,
    u.name AS guest_name, u.phone AS guest_phone
  FROM bookings b
  INNER JOIN rooms r ON r.room_id = b.room_id AND r.hotel_id = b.hotel_id
  INNER JOIN hotels h ON h.hotel_id = b.hotel_id
  INNER JOIN users u ON u.user_id = b.guest_id
`;

// Booking object (API reference section 6). The guest object only goes out in admin responses.
function toBooking(row, { withGuest }) {
  const booking = {
    bookingId: row.booking_id,
    hotelId: row.hotel_id,
    hotelName: row.hotel_name,
    roomId: row.room_id,
    roomNumber: row.room_number,
    roomType: row.room_type,
    guestId: row.guest_id,
    startTime: row.start_time,
    endTime: row.end_time,
    status: row.status,
    paymentStatus: row.payment_status,
    totalCost: row.total_cost,
    currency: row.currency,
    createdAt: row.created_at,
  };
  if (row.status === 'Cancelled') {
    booking.cancelledAt = row.cancelled_at;
    booking.cancelledBy = row.cancelled_by;
  }
  if (withGuest) {
    booking.paymentNote = row.payment_note;
    if (row.status === 'Cancelled') booking.cancelReason = row.cancel_reason;
    booking.guest = { guestId: row.guest_id, name: row.guest_name, phone: row.guest_phone };
  }
  return booking;
}

const fetchBooking = async (bookingId) =>
  (await query(`${BOOKING_SELECT} WHERE b.booking_id = $1`, [bookingId])).rows[0];

const fetchActiveRoomForPricing = async (roomId) =>
  (
    await query(
      `SELECT r.room_id, r.hotel_id, r.price_per_hour::float8 AS price_per_hour,
              h.service_charge_percent::float8 AS service_charge_percent,
              h.tax_percent::float8 AS tax_percent
       FROM rooms r
       INNER JOIN hotels h ON h.hotel_id = r.hotel_id
       WHERE r.room_id = $1 AND r.is_active = TRUE AND h.is_active = TRUE`,
      [roomId]
    )
  ).rows[0] ?? null;

// Admins can only touch their own hotel (403). Guests can only see their own bookings (404,
// so nobody learns that other guests' bookings exist, TC-58 and TC-59).
function accessError(req, res, booking) {
  if (isAdmin(req)) {
    if (booking.hotel_id !== Number(req.user.hotel_id)) {
      return sendError(res, 403, 'FORBIDDEN', 'Admins can only manage their own hotel.');
    }
    return null;
  }
  if (booking.guest_id !== tokenUserId(req)) {
    return sendError(res, 404, 'BOOKING_NOT_FOUND', 'Booking not found or does not belong to user.');
  }
  return null;
}

const toCents = (n) => Math.round(Number(n) * 100);

// Total cost: room charge = pricePerHour x duration, service charge on the room charge,
// tax on (room charge + service charge).
// Example: 3 h x 1500 = 4500, 5% service = 225, 16% tax = 756, total 5481.
export function calculateCost({ pricePerHour, serviceChargePercent, taxPercent, startDate, endDate }) {
  const minutes = Math.round((endDate.getTime() - startDate.getTime()) / 60000);
  const roomCents = Math.round((toCents(pricePerHour) * minutes) / 60);
  const serviceCents = Math.round((roomCents * Number(serviceChargePercent)) / 100);
  const taxCents = Math.round(((roomCents + serviceCents) * Number(taxPercent)) / 100);
  return {
    durationHours: minutes / 60,
    roomCharge: roomCents / 100,
    serviceCharge: serviceCents / 100,
    tax: taxCents / 100,
    totalCost: (roomCents + serviceCents + taxCents) / 100,
  };
}

// Checks { roomId, startTime, endTime }. Times need a UTC offset and whole minutes, the end
// must be after the start (end is exclusive) and the start must be in the future.
function parseSlot(body) {
  const details = [];
  const roomId = parsePositiveInt(body.roomId);
  if (!roomId) details.push({ field: 'roomId', issue: 'Must be a positive integer.' });

  const startDate = parseTimestampWithOffset(body.startTime);
  const endDate = parseTimestampWithOffset(body.endTime);
  if (!startDate) details.push({ field: 'startTime', issue: 'Must be an ISO-8601 date-time with a UTC offset.' });
  if (!endDate) details.push({ field: 'endTime', issue: 'Must be an ISO-8601 date-time with a UTC offset.' });

  if (startDate && endDate) {
    if (startDate.getTime() % 60000 !== 0 || endDate.getTime() % 60000 !== 0) {
      details.push({ field: 'startTime', issue: 'Times must be on whole minutes (no seconds).' });
    } else if (endDate <= startDate) {
      details.push({ field: 'endTime', issue: 'endTime must be strictly greater than startTime.' });
    } else if (startDate <= new Date()) {
      details.push({ field: 'startTime', issue: 'startTime must be in the future.' });
    }
  }
  return { details, roomId, startDate, endDate };
}

// Runs decide(booking) in a transaction with the booking row locked (FOR UPDATE), after the
// 404 and access checks. decide returns { error: [code, errorCode, message, details?] } or
// { sets, params, warnings? } for the UPDATE ($1 is the booking id). Responds with the
// updated booking.
async function updateLockedBooking(req, res, decide) {
  const bookingId = parsePositiveInt(req.params.bookingId);
  if (!bookingId) {
    return validationError(res, [{ field: 'bookingId', issue: 'Must be a positive integer.' }]);
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const current = await client.query(
      `SELECT b.booking_id, b.hotel_id, b.guest_id, b.status, b.payment_status, b.start_time,
              b.total_cost::float8 AS total_cost, h.cancellation_window_hours
       FROM bookings b
       INNER JOIN hotels h ON h.hotel_id = b.hotel_id
       WHERE b.booking_id = $1
       FOR UPDATE OF b`,
      [bookingId]
    );
    if (current.rowCount === 0) {
      await client.query('ROLLBACK');
      return sendError(res, 404, 'BOOKING_NOT_FOUND', 'Booking not found or does not belong to user.');
    }
    const booking = current.rows[0];
    if (accessError(req, res, booking)) {
      await client.query('ROLLBACK');
      return undefined;
    }

    const outcome = decide(booking);
    if (outcome.error) {
      await client.query('ROLLBACK');
      return sendError(res, ...outcome.error);
    }

    await client.query(
      `UPDATE bookings SET ${outcome.sets.join(', ')} WHERE booking_id = $1`,
      [bookingId, ...outcome.params]
    );
    const updated = await client.query(`${BOOKING_SELECT} WHERE b.booking_id = $1`, [bookingId]);
    await client.query('COMMIT');

    return res.status(200).json({
      data: toBooking(updated.rows[0], { withGuest: isAdmin(req) }),
      warnings: outcome.warnings ?? [],
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

// POST /bookings/quote, body { roomId, startTime, endTime }. Guests only.
// Returns the itemised cost and creates nothing.
router.post(
  '/quote',
  requireAuth,
  asyncHandler(async (req, res) => {
    if (req.user?.role !== 'Guest') {
      return sendError(res, 403, 'FORBIDDEN', 'Only Guests can request booking quotes.');
    }

    const { details, roomId, startDate, endDate } = parseSlot(req.body ?? {});
    if (details.length > 0) return validationError(res, details);

    const room = await fetchActiveRoomForPricing(roomId);
    if (!room) {
      return sendError(res, 404, 'ROOM_NOT_FOUND', 'Room not found.');
    }

    const breakdown = calculateCost({
      pricePerHour: room.price_per_hour,
      serviceChargePercent: room.service_charge_percent,
      taxPercent: room.tax_percent,
      startDate,
      endDate,
    });

    return sendData(res, {
      roomId: room.room_id,
      pricePerHour: room.price_per_hour,
      durationHours: breakdown.durationHours,
      roomCharge: breakdown.roomCharge,
      serviceChargePercent: room.service_charge_percent,
      serviceCharge: breakdown.serviceCharge,
      taxPercent: room.tax_percent,
      tax: breakdown.tax,
      totalCost: breakdown.totalCost,
      currency: 'PKR',
    });
  })
);

// POST /bookings, body { roomId, startTime, endTime } and an optional Idempotency-Key header.
// Guests only. guestId comes from the token and the price is worked out on the server.
// The overlap check is the exclusion constraint in the database, so when two requests race
// for the same slot exactly one wins and the other gets a 409.
router.post(
  '/',
  requireAuth,
  asyncHandler(async (req, res) => {
    if (req.user?.role !== 'Guest') {
      return sendError(res, 403, 'FORBIDDEN', 'Only Guests can create bookings.');
    }
    const guestId = tokenUserId(req);
    if (!guestId) {
      return sendError(res, 401, 'UNAUTHORIZED', 'Invalid user credentials in token.');
    }

    const { details, roomId, startDate, endDate } = parseSlot(req.body ?? {});
    const rawKey = req.get('Idempotency-Key');
    const idempotencyKey = typeof rawKey === 'string' && rawKey.trim() ? rawKey.trim() : null;
    if (idempotencyKey && idempotencyKey.length > 100) {
      details.push({ field: 'Idempotency-Key', issue: 'Must be at most 100 characters.' });
    }
    if (details.length > 0) return validationError(res, details);

    // a retry with the same key gets back the booking it already made
    const replay = async () => {
      if (!idempotencyKey) return null;
      const existing = await query(
        'SELECT booking_id, room_id, start_time, end_time FROM bookings WHERE guest_id = $1 AND idempotency_key = $2',
        [guestId, idempotencyKey]
      );
      if (existing.rowCount === 0) return null;
      const prior = existing.rows[0];
      const samePayload =
        prior.room_id === roomId &&
        new Date(prior.start_time).getTime() === startDate.getTime() &&
        new Date(prior.end_time).getTime() === endDate.getTime();
      if (!samePayload) {
        return sendError(res, 409, 'IDEMPOTENCY_KEY_REUSED',
          'This Idempotency-Key was already used for a different booking request.');
      }
      res.location(`/bookings/${prior.booking_id}`);
      return res.status(200).json({
        data: toBooking(await fetchBooking(prior.booking_id), { withGuest: false }),
        warnings: [],
      });
    };

    const replayed = await replay();
    if (replayed) return replayed;

    const room = await fetchActiveRoomForPricing(roomId);
    if (!room) {
      return sendError(res, 404, 'ROOM_NOT_FOUND', 'Room not found.');
    }
    const { totalCost } = calculateCost({
      pricePerHour: room.price_per_hour,
      serviceChargePercent: room.service_charge_percent,
      taxPercent: room.tax_percent,
      startDate,
      endDate,
    });

    try {
      // Check the room is still active under a share lock, so a booking can't slip in while
      // DELETE /rooms/:id is deactivating it (that holds FOR UPDATE on the room).
      const inserted = await query(
        `INSERT INTO bookings (hotel_id, room_id, guest_id, start_time, end_time, total_cost, idempotency_key)
         SELECT r.hotel_id, r.room_id, $2, $3, $4, $5, $6
         FROM rooms r
         WHERE r.room_id = $1 AND r.is_active = TRUE
         FOR SHARE OF r
         RETURNING booking_id`,
        [room.room_id, guestId, startDate.toISOString(), endDate.toISOString(), totalCost, idempotencyKey]
      );
      if (inserted.rowCount === 0) {
        return sendError(res, 404, 'ROOM_NOT_FOUND', 'Room not found.');
      }
      const bookingId = inserted.rows[0].booking_id;
      res.location(`/bookings/${bookingId}`);
      return res.status(201).json({
        data: toBooking(await fetchBooking(bookingId), { withGuest: false }),
        warnings: [],
      });
    } catch (err) {
      if (err.code === '23P01' || err.code === '40001') {
        return sendError(res, 409, 'ROOM_UNAVAILABLE',
          'Room is no longer available for the selected time range.');
      }
      if (err.code === '23505' && idempotencyKey) {
        // another request with the same key won the race
        const replayedAfterRace = await replay();
        if (replayedAfterRace) return replayedAfterRace;
      }
      throw err;
    }
  })
);

// GET /bookings, newest first. Guests get their own, admins get everything for their hotel,
// each with a guest object. Query: status, paymentStatus, from, to, roomId, guestId
// (guestId and roomId are admin only, ignored for guests), page, limit.
router.get(
  '/',
  requireAuth,
  asyncHandler(async (req, res) => {
    const admin = isAdmin(req);
    const userId = tokenUserId(req);
    if (!admin && !userId) {
      return sendError(res, 401, 'UNAUTHORIZED', 'Invalid user credentials in token.');
    }

    const { status, paymentStatus, from, to, roomId, guestId } = req.query;
    const details = [];

    if (status !== undefined && !BOOKING_STATUSES.includes(status)) {
      details.push({ field: 'status', issue: `Must be one of ${BOOKING_STATUSES.join(', ')}.` });
    }
    if (paymentStatus !== undefined && !PAYMENT_STATUSES.includes(paymentStatus)) {
      details.push({ field: 'paymentStatus', issue: `Must be one of ${PAYMENT_STATUSES.join(', ')}.` });
    }
    const fromDate = from === undefined ? null : parseIsoDate(from);
    if (from !== undefined && !fromDate) details.push({ field: 'from', issue: 'Must be an ISO-8601 date-time.' });
    const toDate = to === undefined ? null : parseIsoDate(to);
    if (to !== undefined && !toDate) details.push({ field: 'to', issue: 'Must be an ISO-8601 date-time.' });
    if (fromDate && toDate && toDate <= fromDate) {
      details.push({ field: 'to', issue: 'Must be after from.' });
    }
    const roomFilter = admin && roomId !== undefined ? parsePositiveInt(roomId) : null;
    if (admin && roomId !== undefined && !roomFilter) {
      details.push({ field: 'roomId', issue: 'Must be a positive integer.' });
    }
    const guestFilter = admin && guestId !== undefined ? parsePositiveInt(guestId) : null;
    if (admin && guestId !== undefined && !guestFilter) {
      details.push({ field: 'guestId', issue: 'Must be a positive integer.' });
    }
    const { page, limit, offset } = parsePagination(req.query, details);

    if (details.length > 0) return validationError(res, details);

    const params = [];
    const conditions = [];
    const add = (sql, value) => {
      params.push(value);
      conditions.push(sql.replace('?', `$${params.length}`));
    };
    if (admin) add('b.hotel_id = ?', Number(req.user.hotel_id));
    else add('b.guest_id = ?', userId);
    if (status !== undefined) add('b.status = ?::booking_status', status);
    if (paymentStatus !== undefined) add('b.payment_status = ?::payment_status', paymentStatus);
    if (fromDate) add('b.start_time >= ?', fromDate.toISOString());
    if (toDate) add('b.start_time < ?', toDate.toISOString());
    if (roomFilter) add('b.room_id = ?', roomFilter);
    if (guestFilter) add('b.guest_id = ?', guestFilter);
    const where = conditions.join(' AND ');

    const countResult = await query(`SELECT COUNT(*)::int AS total FROM bookings b WHERE ${where}`, params);
    const { rows } = await query(
      `${BOOKING_SELECT}
       WHERE ${where}
       ORDER BY b.created_at DESC, b.booking_id DESC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, offset]
    );

    return sendPage(res, req, {
      data: rows.map((row) => toBooking(row, { withGuest: admin })),
      page,
      limit,
      totalItems: countResult.rows[0].total,
    });
  })
);

// GET /bookings/:bookingId
router.get(
  '/:bookingId',
  requireAuth,
  asyncHandler(async (req, res) => {
    const bookingId = parsePositiveInt(req.params.bookingId);
    if (!bookingId) {
      return validationError(res, [{ field: 'bookingId', issue: 'Must be a positive integer.' }]);
    }
    const booking = await fetchBooking(bookingId);
    if (!booking) {
      return sendError(res, 404, 'BOOKING_NOT_FOUND', 'Booking not found or does not belong to user.');
    }
    if (accessError(req, res, booking)) return undefined;
    return res.status(200).json({ data: toBooking(booking, { withGuest: isAdmin(req) }), warnings: [] });
  })
);

// POST /bookings/:bookingId/cancel, body { reason }.
// Guests: own booking, only while at least the hotel's cancellation window is left.
// Admins: own hotel, any Confirmed booking, reason required.
// Cancelling never changes the payment status. A Paid booking gets a refund warning.
router.post(
  '/:bookingId/cancel',
  requireAuth,
  asyncHandler(async (req, res) => {
    const userId = tokenUserId(req);
    if (!userId) {
      return sendError(res, 401, 'UNAUTHORIZED', 'Invalid user credentials in token.');
    }
    const { reason } = req.body ?? {};
    if (reason !== undefined && reason !== null && (typeof reason !== 'string' || reason.length > 255)) {
      return validationError(res, [{ field: 'reason', issue: 'Must be a string of at most 255 characters.' }]);
    }
    const trimmedReason = typeof reason === 'string' ? reason.trim() : '';
    if (isAdmin(req) && !trimmedReason) {
      return validationError(res, [{ field: 'reason', issue: 'Reason is required when an Admin cancels.' }]);
    }

    return updateLockedBooking(req, res, (booking) => {
      if (booking.status !== 'Confirmed') {
        return { error: [409, 'BOOKING_NOT_CANCELLABLE', `A ${booking.status} booking cannot be cancelled.`] };
      }
      if (!isAdmin(req)) {
        const windowMs = booking.cancellation_window_hours * 60 * 60 * 1000;
        if (new Date(booking.start_time).getTime() - Date.now() < windowMs) {
          return {
            error: [409, 'BOOKING_NOT_CANCELLABLE',
              `Bookings can only be cancelled at least ${booking.cancellation_window_hours} hours before the start time.`],
          };
        }
      }
      return {
        sets: ["status = 'Cancelled'", 'cancelled_at = now()', 'cancelled_by = $2', 'cancel_reason = $3'],
        params: [userId, trimmedReason || null],
        warnings: booking.payment_status === 'Paid'
          ? ['This booking was already paid. An Admin must record the refund.']
          : [],
      };
    });
  })
);

// PUT /bookings/:bookingId/status, body { status: CheckedIn | Completed | NoShow }.
// NoShow only once the start time has passed.
router.put(
  '/:bookingId/status',
  requireAuth,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const { status } = req.body ?? {};
    if (!['CheckedIn', 'Completed', 'NoShow'].includes(status)) {
      return validationError(res, [{ field: 'status', issue: 'Must be one of CheckedIn, Completed, NoShow.' }]);
    }

    return updateLockedBooking(req, res, (booking) => {
      const allowed = STATUS_TRANSITIONS[booking.status] ?? [];
      if (!allowed.includes(status)) {
        return { error: [409, 'INVALID_STATUS_TRANSITION', `Cannot change a ${booking.status} booking to ${status}.`] };
      }
      if (status === 'NoShow' && new Date(booking.start_time) > new Date()) {
        return { error: [409, 'INVALID_STATUS_TRANSITION', 'NoShow is allowed only after the booking start time has passed.'] };
      }
      return { sets: ['status = $2::booking_status'], params: [status] };
    });
  })
);

// PUT /bookings/:bookingId/payment, body { paymentStatus: Paid | Refunded, amount, note? }.
// amount has to equal totalCost. Pending -> Paid on an active booking, Paid -> Refunded on
// any booking, Refunded is final.
router.put(
  '/:bookingId/payment',
  requireAuth,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const { paymentStatus, amount, note } = req.body ?? {};
    const details = [];
    if (!['Paid', 'Refunded'].includes(paymentStatus)) {
      details.push({ field: 'paymentStatus', issue: 'Must be Paid or Refunded.' });
    }
    const numericAmount = parseNonNegativeNumber(amount);
    if (numericAmount === null) {
      details.push({ field: 'amount', issue: 'Amount is required and must be a non-negative number.' });
    }
    if (note !== undefined && note !== null && (typeof note !== 'string' || note.length > 255)) {
      details.push({ field: 'note', issue: 'Must be a string of at most 255 characters.' });
    }
    if (details.length > 0) return validationError(res, details);

    return updateLockedBooking(req, res, (booking) => {
      const canPay =
        paymentStatus === 'Paid' &&
        booking.payment_status === 'Pending' &&
        ACTIVE_STATUSES.includes(booking.status);
      const canRefund = paymentStatus === 'Refunded' && booking.payment_status === 'Paid';
      if (!canPay && !canRefund) {
        return {
          error: [409, 'INVALID_PAYMENT_TRANSITION',
            `Cannot mark a ${booking.payment_status} payment as ${paymentStatus} for a ${booking.status} booking.`],
        };
      }
      if (toCents(numericAmount) !== toCents(booking.total_cost)) {
        return {
          error: [422, 'VALIDATION_ERROR', 'Validation failed.', [{
            field: 'amount',
            issue: `Amount must equal the booking total (PKR ${booking.total_cost.toFixed(2)}).`,
          }]],
        };
      }
      const sets = ['payment_status = $2::payment_status'];
      const params = [paymentStatus];
      if (note !== undefined) {
        sets.push('payment_note = $3');
        params.push(note === null ? null : note.trim() || null);
      }
      return { sets, params };
    });
  })
);

export default router;
