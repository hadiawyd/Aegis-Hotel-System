// Rooms, per the Aegis API Reference v3.0.0 (Deliverable 4, section 5).
//
//   GET /rooms   Public. Search and filter rooms (Hotel.searchRooms(criteria)).
import { Router } from 'express';
import { query } from '../config/db.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  parseNonNegativeNumber,
  parsePagination,
  parsePositiveInt,
  parseTimestampWithOffset,
  sendPage,
  validationError,
} from '../utils/http.js';

const router = Router();

const ROOM_TYPES = ['Single', 'Double', 'Suite'];
const SORT_COLUMNS = { price: 'r.price_per_hour', capacity: 'r.capacity' };

// Room availability is never set manually: a room is free for a range when no active
// booking overlaps it (BR-10). Matches the bookings_no_overlap exclusion constraint.
const NO_OVERLAPPING_BOOKING = (startParam, endParam) => `
  NOT EXISTS (
    SELECT 1 FROM bookings b
    WHERE b.room_id = r.room_id
      AND b.status IN ('Confirmed', 'CheckedIn', 'Completed')
      AND tstzrange(b.start_time, b.end_time, '[)') && tstzrange(${startParam}, ${endParam}, '[)')
  )`;

const toRoom = (row) => ({
  roomId: row.room_id,
  hotelId: row.hotel_id,
  roomNumber: row.room_number,
  roomType: row.room_type,
  capacity: row.capacity,
  pricePerHour: row.price_per_hour,
  description: row.description,
});

// GET /rooms — API Reference 5.1.
// Query: hotelId, location, roomType, minCapacity, minPrice, maxPrice,
//        startTime + endTime (both or neither), sortBy (price|capacity), order (asc|desc),
//        page, limit.
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const q = req.query;
    const details = [];
    const has = (key) => q[key] !== undefined;

    const hotelId = has('hotelId') ? parsePositiveInt(q.hotelId) : null;
    if (has('hotelId') && !hotelId) details.push({ field: 'hotelId', issue: 'Must be a positive integer.' });

    if (has('location') && (typeof q.location !== 'string' || !q.location.trim())) {
      details.push({ field: 'location', issue: 'Must be a non-empty string.' });
    }
    if (has('roomType') && !ROOM_TYPES.includes(q.roomType)) {
      details.push({ field: 'roomType', issue: `Must be one of ${ROOM_TYPES.join(', ')}.` });
    }

    const minCapacity = has('minCapacity') ? parsePositiveInt(q.minCapacity) : null;
    if (has('minCapacity') && !minCapacity) {
      details.push({ field: 'minCapacity', issue: 'Must be a positive integer.' });
    }

    const minPrice = has('minPrice') ? parseNonNegativeNumber(q.minPrice) : null;
    if (has('minPrice') && minPrice === null) {
      details.push({ field: 'minPrice', issue: 'Must be a non-negative number.' });
    }
    const maxPrice = has('maxPrice') ? parseNonNegativeNumber(q.maxPrice) : null;
    if (has('maxPrice') && maxPrice === null) {
      details.push({ field: 'maxPrice', issue: 'Must be a non-negative number.' });
    }
    if (minPrice !== null && maxPrice !== null && minPrice > maxPrice) {
      details.push({ field: 'maxPrice', issue: 'Must be greater than or equal to minPrice.' });
    }

    // startTime and endTime: both or neither (BR-1 to BR-3).
    let startDate = null;
    let endDate = null;
    if (has('startTime') !== has('endTime')) {
      details.push({ field: has('startTime') ? 'endTime' : 'startTime', issue: 'Give both startTime and endTime, or neither.' });
    } else if (has('startTime')) {
      startDate = parseTimestampWithOffset(q.startTime);
      endDate = parseTimestampWithOffset(q.endTime);
      if (!startDate) details.push({ field: 'startTime', issue: 'Must be an ISO-8601 date-time with a UTC offset.' });
      if (!endDate) details.push({ field: 'endTime', issue: 'Must be an ISO-8601 date-time with a UTC offset.' });
      if (startDate && endDate && endDate <= startDate) {
        details.push({ field: 'endTime', issue: 'endTime must be strictly greater than startTime.' });
      }
    }

    if (has('sortBy') && !SORT_COLUMNS[q.sortBy]) {
      details.push({ field: 'sortBy', issue: 'Must be price or capacity.' });
    }
    if (has('order') && !['asc', 'desc'].includes(q.order)) {
      details.push({ field: 'order', issue: 'Must be asc or desc.' });
    }
    const { page, limit, offset } = parsePagination(q, details);

    if (details.length > 0) return validationError(res, details);

    const params = [];
    const conditions = ['r.is_active = TRUE', 'h.is_active = TRUE'];
    const param = (value) => {
      params.push(value);
      return `$${params.length}`;
    };

    if (hotelId) conditions.push(`r.hotel_id = ${param(hotelId)}`);
    if (has('location')) conditions.push(`lower(h.location) = lower(${param(q.location.trim())})`);
    if (has('roomType')) conditions.push(`r.room_type = ${param(q.roomType)}::room_type`);
    if (minCapacity) conditions.push(`r.capacity >= ${param(minCapacity)}`);
    if (minPrice !== null) conditions.push(`r.price_per_hour >= ${param(minPrice)}`);
    if (maxPrice !== null) conditions.push(`r.price_per_hour <= ${param(maxPrice)}`);
    if (startDate) {
      conditions.push(NO_OVERLAPPING_BOOKING(
        `${param(startDate.toISOString())}::timestamptz`,
        `${param(endDate.toISOString())}::timestamptz`
      ));
    }

    const from = 'FROM rooms r INNER JOIN hotels h ON h.hotel_id = r.hotel_id';
    const where = conditions.join(' AND ');
    const direction = q.order === 'desc' ? 'DESC' : 'ASC';
    const orderBy = has('sortBy')
      ? `${SORT_COLUMNS[q.sortBy]} ${direction}, r.room_id ASC`
      : 'r.hotel_id ASC, r.room_id ASC';

    const countResult = await query(`SELECT COUNT(*)::int AS total ${from} WHERE ${where}`, params);
    const { rows } = await query(
      `SELECT r.room_id, r.hotel_id, r.room_number, r.room_type, r.capacity,
              r.price_per_hour::float8 AS price_per_hour, r.description
       ${from}
       WHERE ${where}
       ORDER BY ${orderBy}
       LIMIT ${param(limit)} OFFSET ${param(offset)}`,
      params
    );

    return sendPage(res, req, {
      data: rows.map(toRoom),
      page,
      limit,
      totalItems: countResult.rows[0].total,
    });
  })
);

export default router;
