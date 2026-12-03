import { Router } from 'express';
import { query } from '../config/db.js';
import { requireAuth } from '../middleware/auth.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const router = Router();

function parsePositiveInt(value) {
  if (typeof value === 'number') {
    return Number.isInteger(value) && value > 0 ? value : null;
  }
  if (typeof value === 'string' && /^\d+$/.test(value.trim())) {
    const parsed = Number.parseInt(value.trim(), 10);
    return parsed > 0 ? parsed : null;
  }
  return null;
}

// POST /api/bookings (when mounted at /api/bookings in server.js)
router.post(
  '/',
  requireAuth,
  asyncHandler(async (req, res) => {
    const guestId = parsePositiveInt(
      req.user?.user_id ?? req.user?.userId ?? req.user?.sub
    );
    if (!guestId) {
      return res.status(401).json({ error: 'Invalid user credentials in token' });
    }

    const { room_id, start_time, end_time } = req.body ?? {};
    const roomId = parsePositiveInt(room_id);
    if (!roomId) {
      return res.status(400).json({ error: 'Valid room_id is required' });
    }

    if (typeof start_time !== 'string' || typeof end_time !== 'string') {
      return res.status(400).json({ error: 'Valid start_time and end_time are required' });
    }

    const startDate = new Date(start_time);
    const endDate = new Date(end_time);
    if (
      Number.isNaN(startDate.getTime()) ||
      Number.isNaN(endDate.getTime()) ||
      endDate <= startDate
    ) {
      return res.status(400).json({ error: 'Invalid booking time range' });
    }

    const rawIdempotencyKey =
      req.get('Idempotency-Key') ?? req.body?.idempotency_key ?? null;
    const idempotencyKey =
      typeof rawIdempotencyKey === 'string' && rawIdempotencyKey.trim().length > 0
        ? rawIdempotencyKey.trim().slice(0, 100)
        : null;

    const roomResult = await query(
      `SELECT r.room_id, r.hotel_id, r.price_per_hour::float8 AS price_per_hour
       FROM rooms r
       INNER JOIN hotels h ON h.hotel_id = r.hotel_id
       WHERE r.room_id = $1 AND r.is_active = TRUE AND h.is_active = TRUE`,
      [roomId]
    );

    if (roomResult.rowCount === 0) {
      return res.status(404).json({ error: 'Room not found or inactive' });
    }

    const room = roomResult.rows[0];
    const durationHours = (endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60);
    const totalCost = Number((durationHours * Number(room.price_per_hour)).toFixed(2));

    try {
      const insertResult = await query(
        `INSERT INTO bookings (
           hotel_id,
           room_id,
           guest_id,
           start_time,
           end_time,
           total_cost,
           idempotency_key
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING
           booking_id,
           hotel_id,
           room_id,
           guest_id,
           start_time,
           end_time,
           status,
           payment_status,
           total_cost::float8 AS total_cost,
           currency,
           idempotency_key,
           created_at`,
        [
          room.hotel_id,
          room.room_id,
          guestId,
          startDate.toISOString(),
          endDate.toISOString(),
          totalCost,
          idempotencyKey,
        ]
      );

      return res.status(201).json({ booking: insertResult.rows[0] });
    } catch (err) {
      if (err.code === '23P01') {
        return res.status(409).json({ error: 'Room is already booked for the selected time slot' });
      }
      if (err.code === '23505') {
        return res.status(409).json({ error: 'Duplicate booking request for this idempotency key' });
      }
      if (err.code === '23503' || err.code === '23514') {
        return res.status(400).json({ error: 'Invalid booking data or reference' });
      }
      throw err;
    }
  })
);

export default router;
