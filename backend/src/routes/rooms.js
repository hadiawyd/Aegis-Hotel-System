import { Router } from 'express';
import { query } from '../config/db.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const router = Router();

function parsePositiveIntParam(rawValue) {
  if (rawValue === undefined) {
    return { provided: false, valid: true, value: null };
  }
  if (typeof rawValue !== 'string' || !/^\d+$/.test(rawValue.trim())) {
    return { provided: true, valid: false, value: null };
  }
  const parsed = Number.parseInt(rawValue, 10);
  return { provided: true, valid: parsed > 0, value: parsed };
}

// GET /rooms (or /api/rooms depending on mount path in server.js)
// Optional query params: check_in, check_out, hotel_id, room_type, capacity
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { check_in, check_out, hotel_id, room_type, capacity } = req.query;

    const hotelFilter = parsePositiveIntParam(hotel_id);
    if (hotelFilter.provided && !hotelFilter.valid) {
      return res.status(400).json({ error: 'Invalid hotel_id' });
    }

    const capacityFilter = parsePositiveIntParam(capacity);
    if (capacityFilter.provided && !capacityFilter.valid) {
      return res.status(400).json({ error: 'Invalid capacity' });
    }

    const allowedRoomTypes = new Set(['Single', 'Double', 'Suite']);
    if (room_type !== undefined && (typeof room_type !== 'string' || !allowedRoomTypes.has(room_type))) {
      return res.status(400).json({ error: 'Invalid room_type' });
    }

    let hasTimeWindow = false;
    let checkInIso = null;
    let checkOutIso = null;

    if (check_in !== undefined || check_out !== undefined) {
      if (
        typeof check_in !== 'string' ||
        typeof check_out !== 'string' ||
        !check_in.trim() ||
        !check_out.trim()
      ) {
        return res.status(400).json({ error: 'Invalid date range' });
      }

      const startDate = new Date(check_in);
      const endDate = new Date(check_out);

      if (
        Number.isNaN(startDate.getTime()) ||
        Number.isNaN(endDate.getTime()) ||
        endDate <= startDate
      ) {
        return res.status(400).json({ error: 'Invalid date range' });
      }

      hasTimeWindow = true;
      checkInIso = startDate.toISOString();
      checkOutIso = endDate.toISOString();
    }

    const params = [];
    const conditions = ['r.is_active = TRUE', 'h.is_active = TRUE'];

    if (hotelFilter.provided) {
      params.push(hotelFilter.value);
      conditions.push(`r.hotel_id = $${params.length}`);
    }

    if (room_type !== undefined) {
      params.push(room_type);
      conditions.push(`r.room_type = $${params.length}::room_type`);
    }

    if (capacityFilter.provided) {
      params.push(capacityFilter.value);
      conditions.push(`r.capacity >= $${params.length}`);
    }

    if (hasTimeWindow) {
      params.push(checkInIso);
      const startPlaceholder = `$${params.length}::timestamptz`;

      params.push(checkOutIso);
      const endPlaceholder = `$${params.length}::timestamptz`;

      conditions.push(`
        NOT EXISTS (
          SELECT 1
          FROM bookings b
          WHERE b.room_id = r.room_id
            AND b.hotel_id = r.hotel_id
            AND b.status IN ('Confirmed', 'CheckedIn', 'Completed')
            AND tstzrange(b.start_time, b.end_time, '[)') && tstzrange(${startPlaceholder}, ${endPlaceholder}, '[)')
        )
      `);
    }

    const sql = `
      SELECT
        r.room_id,
        r.hotel_id,
        h.name AS hotel_name,
        h.location,
        r.room_number,
        r.room_type,
        r.capacity,
        r.price_per_hour::float8 AS base_price,
        r.description,
        'available'::text AS status
      FROM rooms r
      INNER JOIN hotels h ON h.hotel_id = r.hotel_id
      WHERE ${conditions.join(' AND ')}
      ORDER BY r.hotel_id ASC, r.room_id ASC
    `;

    const { rows } = await query(sql, params);
    return res.status(200).json({ rooms: rows });
  })
);

export default router;
