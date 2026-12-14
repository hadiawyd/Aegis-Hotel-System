// Rooms (API reference section 5).
//
//   GET    /rooms                       public, search and filter
//   GET    /rooms/available             public, free rooms for a required time range
//   GET    /rooms/:roomId               public, room details with the hotel's active amenities
//   GET    /rooms/:roomId/availability  public, booked slots for one room
//   POST   /rooms                       admin, adds a room to the admin's hotel
//   PUT    /rooms/:roomId               admin, own hotel
//   POST   /rooms/:roomId/images        admin, own hotel, adds a photo (raw jpeg/png/webp body)
//   DELETE /rooms/:roomId               admin, own hotel, soft delete (BR-11)
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { Router } from 'express';
import { pool, query } from '../config/db.js';
import { requireAuth, requireAdmin } from '../middleware/auth.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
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

const ROOM_TYPES = ['Single', 'Double', 'Suite'];
const SORT_COLUMNS = { price: 'r.price_per_hour', capacity: 'r.capacity' };
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function parseCalendarDate(value) {
  if (typeof value !== 'string' || !DATE_RE.test(value.trim())) return null;
  const trimmed = value.trim();
  const parsed = new Date(`${trimmed}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== trimmed) {
    return null;
  }
  return trimmed;
}

// Availability is never set by hand: a room is free for a range when no active booking
// overlaps it (BR-10). Mirrors the bookings_no_overlap exclusion constraint.
const NO_OVERLAPPING_BOOKING = (startParam, endParam) => `
  NOT EXISTS (
    SELECT 1 FROM bookings b
    WHERE b.room_id = r.room_id
      AND b.status IN ('Confirmed', 'CheckedIn', 'Completed')
      AND tstzrange(b.start_time, b.end_time, '[)') && tstzrange(${startParam}, ${endParam}, '[)')
  )`;

// The amenities a room actually offers (a subset of its hotel's), for room lists.
const ROOM_AMENITIES_SQL = `COALESCE((
    SELECT json_agg(json_build_object('amenityId', a.amenity_id, 'name', a.name, 'iconUrl', a.icon_url) ORDER BY a.amenity_id)
    FROM room_amenities ra JOIN amenities a ON a.amenity_id = ra.amenity_id
    WHERE ra.room_id = r.room_id AND a.is_active = TRUE), '[]'::json) AS amenities`;

const toRoom = (row) => ({
  roomId: row.room_id,
  hotelId: row.hotel_id,
  roomNumber: row.room_number,
  roomType: row.room_type,
  capacity: row.capacity,
  pricePerHour: row.price_per_hour,
  description: row.description,
  imageUrl: row.image_urls?.[0] ?? null, // cover photo
  images: row.image_urls ?? [],
  ...(row.amenities !== undefined && { amenities: row.amenities }),
  ...(row.hotel_name !== undefined && { hotelName: row.hotel_name, hotelLocation: row.hotel_location }),
});

const toAmenity = (row) => ({
  amenityId: row.amenity_id,
  hotelId: row.hotel_id,
  name: row.name,
  description: row.description,
  iconUrl: row.icon_url,
});

// Shared handler for GET /rooms (time range optional) and GET /rooms/available (required).
// Query: hotelId, location, roomType, minCapacity, minPrice, maxPrice,
//        startTime + endTime, sortBy (price|capacity), order (asc|desc), page, limit.
function searchRooms({ requireTimeRange }) {
  return asyncHandler(async (req, res) => {
    const q = req.query;
    const details = [];
    const has = (key) => q[key] !== undefined;

    const hotelId = has('hotelId') ? parsePositiveInt(q.hotelId) : null;
    if (has('hotelId') && !hotelId) details.push({ field: 'hotelId', issue: 'Must be a positive integer.' });
    // /rooms/available searches one hotel, so hotelId is mandatory there
    if (requireTimeRange && !has('hotelId')) details.push({ field: 'hotelId', issue: 'hotelId is required.' });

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

    // check_in + check_out (the original search params) or startTime + endTime (API reference)
    const rawCheckIn = has('check_in') ? q.check_in : q.startTime;
    const rawCheckOut = has('check_out') ? q.check_out : q.endTime;
    const hasCheckIn = rawCheckIn !== undefined;
    const hasCheckOut = rawCheckOut !== undefined;
    const inField = has('check_in') ? 'check_in' : 'startTime';
    const outField = has('check_in') || has('check_out') ? 'check_out' : 'endTime';

    let checkInDate = null;
    let checkOutDate = null;

    if (requireTimeRange) {
      if (!hasCheckIn) {
        details.push({ field: inField, issue: `${inField} is required.` });
      } else {
        checkInDate = parseTimestampWithOffset(rawCheckIn);
        if (!checkInDate) {
          details.push({
            field: inField,
            issue: 'Must be an ISO-8601 date-time with a UTC offset.',
          });
        }
      }
      if (!hasCheckOut) {
        details.push({ field: outField, issue: `${outField} is required.` });
      } else {
        checkOutDate = parseTimestampWithOffset(rawCheckOut);
        if (!checkOutDate) {
          details.push({
            field: outField,
            issue: 'Must be an ISO-8601 date-time with a UTC offset.',
          });
        }
      }
      if (checkInDate && checkOutDate && checkOutDate <= checkInDate) {
        details.push({
          field: outField,
          issue: `${outField} must be strictly greater than ${inField}.`,
        });
      }
    } else if (hasCheckIn !== hasCheckOut) {
      details.push({
        field: hasCheckIn ? outField : inField,
        issue: `Give both ${inField} and ${outField}, or neither.`,
      });
    } else if (hasCheckIn) {
      checkInDate = parseTimestampWithOffset(rawCheckIn);
      checkOutDate = parseTimestampWithOffset(rawCheckOut);
      if (!checkInDate) {
        details.push({
          field: inField,
          issue: 'Must be an ISO-8601 date-time with a UTC offset.',
        });
      }
      if (!checkOutDate) {
        details.push({
          field: outField,
          issue: 'Must be an ISO-8601 date-time with a UTC offset.',
        });
      }
      if (checkInDate && checkOutDate && checkOutDate <= checkInDate) {
        details.push({
          field: outField,
          issue: `${outField} must be strictly greater than ${inField}.`,
        });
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

    // unknown or inactive hotel is a 404 on the "free rooms of one hotel" route
    if (requireTimeRange) {
      const hotel = await query('SELECT 1 FROM hotels WHERE hotel_id = $1 AND is_active = TRUE', [hotelId]);
      if (hotel.rowCount === 0) return sendError(res, 404, 'HOTEL_NOT_FOUND', 'Hotel not found.');
    }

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
    if (checkInDate && checkOutDate) {
      conditions.push(NO_OVERLAPPING_BOOKING(
        `${param(checkInDate.toISOString())}::timestamptz`,
        `${param(checkOutDate.toISOString())}::timestamptz`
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
              r.price_per_hour::float8 AS price_per_hour, r.description, r.image_urls,
              h.name AS hotel_name, h.location AS hotel_location, ${ROOM_AMENITIES_SQL}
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
  });
}

// GET /rooms
router.get('/', searchRooms({ requireTimeRange: false }));

// GET /rooms/available
// Registered before /:roomId so Express does not read "available" as a roomId.
router.get('/available', searchRooms({ requireTimeRange: true }));

// GET /rooms/:roomId/availability
// Public. Returns the booked slots (Confirmed, CheckedIn, Completed), same set as bookings_no_overlap.
// Optional filters: startTime + endTime (ISO-8601 with UTC offset) and/or date (YYYY-MM-DD, PKT).
router.get(
  '/:roomId/availability',
  asyncHandler(async (req, res) => {
    const roomId = parsePositiveInt(req.params.roomId);
    if (!roomId) {
      return validationError(res, [{ field: 'roomId', issue: 'Must be a positive integer.' }]);
    }

    const q = req.query;
    const details = [];
    const hasStart = q.startTime !== undefined;
    const hasEnd = q.endTime !== undefined;
    const hasDate = q.date !== undefined;

    let rangeStart = null;
    let rangeEnd = null;

    if (hasDate) {
      const validDate = parseCalendarDate(q.date);
      if (!validDate) {
        details.push({ field: 'date', issue: 'Must be a valid date in YYYY-MM-DD format.' });
      } else if (!hasStart && !hasEnd) {
        rangeStart = new Date(`${validDate}T00:00:00+05:00`);
        rangeEnd = new Date(rangeStart.getTime() + 24 * 60 * 60 * 1000);
      }
    }

    if (hasStart !== hasEnd) {
      details.push({
        field: hasStart ? 'endTime' : 'startTime',
        issue: 'Give both startTime and endTime, or neither.',
      });
    } else if (hasStart) {
      const startDate = parseTimestampWithOffset(q.startTime);
      const endDate = parseTimestampWithOffset(q.endTime);
      if (!startDate) {
        details.push({
          field: 'startTime',
          issue: 'Must be an ISO-8601 date-time with a UTC offset.',
        });
      }
      if (!endDate) {
        details.push({
          field: 'endTime',
          issue: 'Must be an ISO-8601 date-time with a UTC offset.',
        });
      }
      if (startDate && endDate && endDate <= startDate) {
        details.push({
          field: 'endTime',
          issue: 'endTime must be strictly greater than startTime.',
        });
      } else if (startDate && endDate) {
        rangeStart = startDate;
        rangeEnd = endDate;
      }
    }

    if (details.length > 0) return validationError(res, details);

    const roomResult = await query(
      `SELECT r.room_id
       FROM rooms r
       INNER JOIN hotels h ON h.hotel_id = r.hotel_id
       WHERE r.room_id = $1 AND r.is_active = TRUE AND h.is_active = TRUE`,
      [roomId]
    );
    if (roomResult.rowCount === 0) {
      return sendError(res, 404, 'ROOM_NOT_FOUND', 'Room not found.');
    }

    const params = [roomId];
    let rangeClause = '';
    if (rangeStart && rangeEnd) {
      params.push(rangeStart.toISOString(), rangeEnd.toISOString());
      rangeClause = `AND tstzrange(b.start_time, b.end_time, '[)') && tstzrange($2::timestamptz, $3::timestamptz, '[)')`;
    }

    const { rows: slotRows } = await query(
      `SELECT b.start_time, b.end_time
       FROM bookings b
       WHERE b.room_id = $1
         AND b.status IN ('Confirmed', 'CheckedIn', 'Completed')
         ${rangeClause}
       ORDER BY b.start_time ASC, b.booking_id ASC`,
      params
    );

    return sendData(res, {
      roomId,
      bookedSlots: slotRows.map((row) => ({
        startTime: row.start_time,
        endTime: row.end_time,
      })),
    });
  })
);

// GET /rooms/:roomId
// Public. An active room in an active hotel, plus that hotel's active amenities.
router.get(
  '/:roomId',
  asyncHandler(async (req, res) => {
    const roomId = parsePositiveInt(req.params.roomId);
    if (!roomId) {
      return validationError(res, [{ field: 'roomId', issue: 'Must be a positive integer.' }]);
    }

    const { rows } = await query(
      `SELECT r.room_id, r.hotel_id, r.room_number, r.room_type, r.capacity,
              r.price_per_hour::float8 AS price_per_hour, r.description, r.image_urls,
              h.name AS hotel_name, h.location AS hotel_location
       FROM rooms r
       INNER JOIN hotels h ON h.hotel_id = r.hotel_id
       WHERE r.room_id = $1 AND r.is_active = TRUE AND h.is_active = TRUE`,
      [roomId]
    );
    if (rows.length === 0) {
      return sendError(res, 404, 'ROOM_NOT_FOUND', 'Room not found.');
    }

    const room = rows[0];
    const { rows: amenityRows } = await query(
      `SELECT a.amenity_id, a.hotel_id, a.name, a.description, a.icon_url
       FROM room_amenities ra JOIN amenities a ON a.amenity_id = ra.amenity_id
       WHERE ra.room_id = $1 AND a.is_active = TRUE
       ORDER BY a.amenity_id ASC`,
      [room.room_id]
    );

    return sendData(res, {
      ...toRoom(room),
      amenities: amenityRows.map(toAmenity),
    });
  })
);

// ---------- admin room management ----------

const ROOM_COLUMNS = `room_id, hotel_id, room_number, room_type, capacity,
  price_per_hour::float8 AS price_per_hour, description, image_urls`;

const MAX_PRICE = 99999999.99; // NUMERIC(10,2)
const IMAGE_URL_RE = /^(https?:\/\/\S+|\/(rooms|uploads\/rooms)\/[\w.-]+)$/;

// Uploaded photos live next to the backend and are served from /uploads (see app.js).
export const UPLOAD_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'uploads', 'rooms');
const MAX_IMAGES = 8;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const IMAGE_TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

// Deletes a stored upload. Seeded /rooms/ photos and outside links are not ours to delete.
function removeUpload(url) {
  if (url?.startsWith('/uploads/rooms/')) unlink(path.join(UPLOAD_DIR, path.basename(url))).catch(() => {});
}

// Checks the first bytes so a renamed .exe can't pass as a photo.
function looksLikeImage(type, buf) {
  if (type === 'image/jpeg') return buf[0] === 0xff && buf[1] === 0xd8;
  if (type === 'image/png') return buf.subarray(0, 4).toString('hex') === '89504e47';
  if (type === 'image/webp') return buf.subarray(0, 4).toString() === 'RIFF' && buf.subarray(8, 12).toString() === 'WEBP';
  return false;
}

const roomNumberTaken = (res) =>
  sendError(res, 409, 'ROOM_NUMBER_EXISTS', 'Room number already exists in this hotel.', [
    { field: 'roomNumber', issue: 'Room number already exists.' },
  ]);

// Checks the room fields. With `partial` every field is optional but at least one is needed
// (PUT). Gives back { details, values }, where values only holds the fields that were sent,
// cleaned up for the database.
function validateRoomBody(body, { partial }) {
  const details = [];
  const values = {};
  const has = (key) => Object.prototype.hasOwnProperty.call(body, key);
  const required = (key) => !partial || has(key);

  if (required('roomNumber')) {
    const v = typeof body.roomNumber === 'string' ? body.roomNumber.trim() : '';
    if (!v || v.length > 20) {
      details.push({ field: 'roomNumber', issue: 'Room number is required (1–20 characters).' });
    } else {
      values.room_number = v;
    }
  }

  if (required('roomType')) {
    if (!ROOM_TYPES.includes(body.roomType)) {
      details.push({ field: 'roomType', issue: `Must be one of ${ROOM_TYPES.join(', ')}.` });
    } else {
      values.room_type = body.roomType;
    }
  }

  if (required('pricePerHour')) {
    const price = parseNonNegativeNumber(body.pricePerHour);
    const twoDecimals = price !== null && Math.abs(price * 100 - Math.round(price * 100)) < 1e-6;
    if (price === null || price <= 0 || price > MAX_PRICE || !twoDecimals) {
      details.push({ field: 'pricePerHour', issue: 'Price must be greater than 0, with at most 2 decimal places.' });
    } else {
      values.price_per_hour = price;
    }
  }

  if (required('capacity')) {
    const capacity = parsePositiveInt(body.capacity);
    if (!capacity || capacity > 1000) {
      details.push({ field: 'capacity', issue: 'Capacity must be a whole number of at least 1.' });
    } else {
      values.capacity = capacity;
    }
  }

  if (has('description')) {
    if (body.description !== null && typeof body.description !== 'string') {
      details.push({ field: 'description', issue: 'Must be a string.' });
    } else if (typeof body.description === 'string' && body.description.length > 2000) {
      details.push({ field: 'description', issue: 'Must be at most 2000 characters.' });
    } else {
      values.description = body.description?.trim() || null;
    }
  }

  // Which of the hotel's amenities this room offers (checked against the hotel later).
  let amenityIds;
  if (has('amenityIds')) {
    const v = body.amenityIds;
    if (!Array.isArray(v) || v.length > 50 || !v.every((n) => Number.isInteger(n) && n > 0)) {
      details.push({ field: 'amenityIds', issue: 'Must be a list of amenity ids.' });
    } else {
      amenityIds = [...new Set(v)];
    }
  }

  // Photos: the full list, first one is the cover. Links or our own stored paths only.
  if (has('images')) {
    const v = body.images;
    const ok = Array.isArray(v) && v.length <= MAX_IMAGES
      && v.every((u) => typeof u === 'string' && u.length <= 500 && IMAGE_URL_RE.test(u));
    if (!ok) {
      details.push({ field: 'images', issue: `Must be a list of up to ${MAX_IMAGES} http(s) links or paths under /rooms/ or /uploads/rooms/.` });
    } else {
      values.image_urls = [...new Set(v)];
    }
  }

  if (partial && details.length === 0 && Object.keys(values).length === 0 && amenityIds === undefined) {
    details.push({
      field: 'roomNumber',
      issue: 'Provide at least one of roomNumber, roomType, pricePerHour, capacity, description, images, amenityIds.',
    });
  }
  return { details, values, amenityIds };
}

// Replaces the room's amenities. Every id has to be an active amenity of the same hotel.
// Returns false (and writes nothing) when one isn't.
async function setRoomAmenities(client, roomId, hotelId, ids) {
  if (ids.length > 0) {
    const { rows } = await client.query(
      'SELECT count(*)::int AS n FROM amenities WHERE hotel_id = $1 AND is_active = TRUE AND amenity_id = ANY($2::int[])',
      [hotelId, ids]
    );
    if (rows[0].n !== ids.length) return false;
  }
  await client.query('DELETE FROM room_amenities WHERE room_id = $1', [roomId]);
  if (ids.length > 0) {
    await client.query(
      'INSERT INTO room_amenities (room_id, amenity_id) SELECT $1, unnest($2::int[])',
      [roomId, ids]
    );
  }
  return true;
}

const badAmenities = (res) =>
  validationError(res, [{ field: 'amenityIds', issue: 'Every amenity must be an active amenity of your hotel.' }]);

// The room as the admin endpoints answer: the stored columns plus its amenity list.
async function roomWithAmenities(client, row) {
  const { rows } = await client.query(
    `SELECT ${ROOM_AMENITIES_SQL} FROM rooms r WHERE r.room_id = $1`, [row.room_id]);
  return toRoom({ ...row, amenities: rows[0].amenities });
}

// Locks an active room for update inside the client's transaction and checks the admin owns it.
// Sends 422 / 404 / 403 and returns null when the caller can't act on it.
async function lockOwnRoom(client, req, res) {
  const roomId = parsePositiveInt(req.params.roomId);
  if (!roomId) {
    validationError(res, [{ field: 'roomId', issue: 'Must be a positive integer.' }]);
    return null;
  }
  const { rows } = await client.query(
    `SELECT ${ROOM_COLUMNS} FROM rooms WHERE room_id = $1 AND is_active = TRUE FOR UPDATE`,
    [roomId]
  );
  if (rows.length === 0) {
    sendError(res, 404, 'ROOM_NOT_FOUND', 'Room not found.');
    return null;
  }
  if (rows[0].hotel_id !== Number(req.user.hotel_id)) {
    sendError(res, 403, 'FORBIDDEN', 'Admins can only manage their own hotel.');
    return null;
  }
  return rows[0];
}

// Runs fn(client) in a transaction, rolling back if it returns without committing.
async function inTransaction(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('ROLLBACK').catch(() => {}); // harmless after a COMMIT
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

// POST /rooms, adds a room to the admin's own hotel.
// Body: roomNumber*, roomType*, pricePerHour*, capacity*, description, images, amenityIds.
router.post(
  '/',
  requireAuth,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const { details, values, amenityIds } = validateRoomBody(req.body ?? {}, { partial: false });
    if (details.length > 0) return validationError(res, details);
    const hotelId = Number(req.user.hotel_id);

    return inTransaction(async (client) => {
      try {
        const { rows } = await client.query(
          `INSERT INTO rooms (hotel_id, room_number, room_type, price_per_hour, capacity, description, image_urls)
           VALUES ($1, $2, $3::room_type, $4, $5, $6, $7)
           RETURNING ${ROOM_COLUMNS}`,
          [
            hotelId,
            values.room_number,
            values.room_type,
            values.price_per_hour,
            values.capacity,
            values.description ?? null,
            values.image_urls ?? [],
          ]
        );
        if (amenityIds && !(await setRoomAmenities(client, rows[0].room_id, hotelId, amenityIds))) {
          return badAmenities(res); // rolled back, so the room is not created
        }
        const data = await roomWithAmenities(client, rows[0]);
        await client.query('COMMIT');
        res.location(`/rooms/${rows[0].room_id}`);
        return res.status(201).json({ data, warnings: [] });
      } catch (err) {
        if (err.code === '23505') return roomNumberTaken(res);
        throw err;
      }
    });
  })
);

// PUT /rooms/:roomId, all fields optional but at least one.
// Changing pricePerHour does not touch totalCost on existing bookings, each booking stores its own.
router.put(
  '/:roomId',
  requireAuth,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const { details, values, amenityIds } = validateRoomBody(req.body ?? {}, { partial: true });
    if (details.length > 0) return validationError(res, details);

    return inTransaction(async (client) => {
      const room = await lockOwnRoom(client, req, res);
      if (!room) return undefined;

      const columns = Object.keys(values);
      const casts = { room_type: '::room_type' };
      const sets = columns.map((col, i) => `${col} = $${i + 2}${casts[col] ?? ''}`);
      try {
        const { rows } = columns.length > 0
          ? await client.query(
              `UPDATE rooms SET ${sets.join(', ')} WHERE room_id = $1 RETURNING ${ROOM_COLUMNS}`,
              [room.room_id, ...columns.map((col) => values[col])]
            )
          : { rows: [room] };
        if (amenityIds && !(await setRoomAmenities(client, room.room_id, room.hotel_id, amenityIds))) {
          return badAmenities(res);
        }
        const data = await roomWithAmenities(client, rows[0]);
        await client.query('COMMIT');
        // Uploaded files that dropped off the list are no longer used.
        for (const url of room.image_urls ?? []) {
          if (values.image_urls && !values.image_urls.includes(url)) removeUpload(url);
        }
        return res.status(200).json({ data, warnings: [] });
      } catch (err) {
        if (err.code === '23505') return roomNumberTaken(res);
        throw err;
      }
    });
  })
);

// POST /rooms/:roomId/images, body is the raw image file (Content-Type image/jpeg, png or webp, max 5 MB).
// Adds the photo to the end of the room's list (up to 8) and gives back the updated room.
router.post(
  '/:roomId/images',
  requireAuth,
  requireAdmin,
  express.raw({ type: Object.keys(IMAGE_TYPES), limit: MAX_IMAGE_BYTES }),
  asyncHandler(async (req, res) => {
    const type = (req.headers['content-type'] ?? '').split(';')[0].trim();
    const ext = IMAGE_TYPES[type];
    if (!ext || !Buffer.isBuffer(req.body) || req.body.length === 0 || !looksLikeImage(type, req.body)) {
      return validationError(res, [{ field: 'image', issue: 'Send a JPEG, PNG or WebP image (up to 5 MB).' }]);
    }

    return inTransaction(async (client) => {
      const room = await lockOwnRoom(client, req, res);
      if (!room) return undefined;
      if ((room.image_urls ?? []).length >= MAX_IMAGES) {
        return validationError(res, [{ field: 'image', issue: `A room can have at most ${MAX_IMAGES} photos.` }]);
      }

      await mkdir(UPLOAD_DIR, { recursive: true });
      const fileName = `room-${room.room_id}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${ext}`;
      await writeFile(path.join(UPLOAD_DIR, fileName), req.body);

      const { rows } = await client.query(
        `UPDATE rooms SET image_urls = array_append(image_urls, $2) WHERE room_id = $1 RETURNING ${ROOM_COLUMNS}`,
        [room.room_id, `/uploads/rooms/${fileName}`]
      );
      const data = await roomWithAmenities(client, rows[0]);
      await client.query('COMMIT');
      return res.status(200).json({ data, warnings: [] });
    });
  })
);

// DELETE /rooms/:roomId, soft delete (BR-11).
// Refused while the room has upcoming active bookings. Past bookings keep pointing at it.
router.delete(
  '/:roomId',
  requireAuth,
  requireAdmin,
  asyncHandler(async (req, res) => {
    return inTransaction(async (client) => {
      const room = await lockOwnRoom(client, req, res);
      if (!room) return undefined;

      const upcoming = await client.query(
        `SELECT 1 FROM bookings
         WHERE room_id = $1 AND status IN ('Confirmed', 'CheckedIn') AND end_time > now()
         LIMIT 1`,
        [room.room_id]
      );
      if (upcoming.rowCount > 0) {
        return sendError(res, 409, 'ROOM_HAS_UPCOMING_BOOKINGS',
          `Room ${room.room_number} has upcoming bookings and cannot be deleted.`);
      }

      await client.query('UPDATE rooms SET is_active = FALSE WHERE room_id = $1', [room.room_id]);
      await client.query('COMMIT');
      return res.status(200).json({ data: { message: 'Room deleted.' }, warnings: [] });
    });
  })
);

export default router;
