// Hotels, per the Aegis API Reference v3.0.0.
//
//   GET /hotels             Public. Active hotels, paginated.
//   GET /hotels/:hotelId    Public. One hotel.
//   PUT /hotels/:hotelId    Admin (own hotel). Update details, policies and charges.
//   (+ /hotels/:hotelId/amenities, see amenities.js)
//
// Bookings store their own totalCost when they are made, so changing the charges
// here only affects bookings created afterwards.
import { Router } from 'express';
import { query } from '../config/db.js';
import { requireAuth, requireAdmin } from '../middleware/auth.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  parsePagination,
  parsePositiveInt,
  sendData,
  sendError,
  sendPage,
  validationError,
} from '../utils/http.js';
import { hotelAmenitiesRouter } from './amenities.js';
import { hotelReviewsRouter } from './reviews.js';

const router = Router();

const COLUMNS = `hotel_id, name, location, description, contact_number, policies,
  cancellation_window_hours, service_charge_percent, tax_percent, rating`;

const toHotel = (r) => ({
  hotelId: r.hotel_id,
  name: r.name,
  location: r.location,
  description: r.description,
  contactNumber: r.contact_number,
  policies: r.policies,
  cancellationWindowHours: r.cancellation_window_hours,
  serviceChargePercent: Number(r.service_charge_percent),
  taxPercent: Number(r.tax_percent),
  rating: r.rating === null ? null : Number(r.rating),
});

// GET /hotels
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const details = [];
    const { page, limit, offset } = parsePagination(req.query, details);
    if (details.length > 0) return validationError(res, details);

    // Optional ?location=, a case-insensitive "contains" match on the city or area.
    const location = typeof req.query.location === 'string' ? req.query.location.trim() : '';
    const where = location
      ? 'is_active = TRUE AND strpos(lower(location), lower($1)) > 0'
      : 'is_active = TRUE';
    const filter = location ? [location] : [];

    const [list, count] = await Promise.all([
      query(
        `SELECT ${COLUMNS} FROM hotels WHERE ${where} ORDER BY hotel_id
         LIMIT $${filter.length + 1} OFFSET $${filter.length + 2}`,
        [...filter, limit, offset]
      ),
      query(`SELECT count(*)::int AS n FROM hotels WHERE ${where}`, filter),
    ]);
    return sendPage(res, req, { data: list.rows.map(toHotel), page, limit, totalItems: count.rows[0].n });
  })
);

router.use('/:hotelId/amenities', hotelAmenitiesRouter);
router.use('/:hotelId/reviews', hotelReviewsRouter);

// GET /hotels/:hotelId
router.get(
  '/:hotelId',
  asyncHandler(async (req, res) => {
    const hotelId = parsePositiveInt(req.params.hotelId);
    if (!hotelId) {
      return validationError(res, [{ field: 'hotelId', issue: 'Must be a positive integer.' }]);
    }
    const { rows } = await query(
      `SELECT ${COLUMNS} FROM hotels WHERE hotel_id = $1 AND is_active = TRUE`,
      [hotelId]
    );
    if (rows.length === 0) return sendError(res, 404, 'HOTEL_NOT_FOUND', 'Hotel not found.');
    return sendData(res, toHotel(rows[0]));
  })
);

const isNumberBetween = (v, lo, hi) =>
  (typeof v === 'number' || (typeof v === 'string' && v.trim() !== '')) &&
  Number.isFinite(Number(v)) && Number(v) >= lo && Number(v) <= hi;

// Maps body keys to columns, with a validator per key. Unknown keys are ignored.
const FIELDS = {
  name: {
    column: 'name',
    check: (v) => !(typeof v === 'string' && v.trim().length >= 1 && v.trim().length <= 150) && 'Must be 1-150 characters.',
    clean: (v) => v.trim(),
  },
  location: {
    column: 'location',
    check: (v) => !(typeof v === 'string' && v.trim().length >= 1 && v.trim().length <= 100) && 'Must be 1-100 characters.',
    clean: (v) => v.trim(),
  },
  description: {
    column: 'description',
    check: (v) => v !== null && typeof v !== 'string' && 'Must be text.',
    clean: (v) => (v === null ? null : v.trim()),
  },
  contactNumber: {
    column: 'contact_number',
    check: (v) => v !== null && !(typeof v === 'string' && /^[0-9+\-\s]{7,20}$/.test(v)) && 'Use 7-20 digits.',
    clean: (v) => (v === null ? null : v.trim()),
  },
  policies: {
    column: 'policies',
    check: (v) => v !== null && typeof v !== 'string' && 'Must be text.',
    clean: (v) => (v === null ? null : v.trim()),
  },
  cancellationWindowHours: {
    column: 'cancellation_window_hours',
    check: (v) => !(isNumberBetween(v, 0, 168) && Number.isInteger(Number(v))) && 'Must be a whole number between 0 and 168.',
    clean: Number,
  },
  serviceChargePercent: {
    column: 'service_charge_percent',
    check: (v) => !isNumberBetween(v, 0, 100) && 'Must be between 0 and 100.',
    clean: Number,
  },
  taxPercent: {
    column: 'tax_percent',
    check: (v) => !isNumberBetween(v, 0, 100) && 'Must be between 0 and 100.',
    clean: Number,
  },
};

// PUT /hotels/:hotelId
router.put(
  '/:hotelId',
  requireAuth,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const hotelId = parsePositiveInt(req.params.hotelId);
    if (!hotelId) {
      return validationError(res, [{ field: 'hotelId', issue: 'Must be a positive integer.' }]);
    }
    const found = await query('SELECT 1 FROM hotels WHERE hotel_id = $1 AND is_active = TRUE', [hotelId]);
    if (found.rowCount === 0) return sendError(res, 404, 'HOTEL_NOT_FOUND', 'Hotel not found.');
    if (hotelId !== Number(req.user.hotel_id)) {
      return sendError(res, 403, 'FORBIDDEN', 'Admins can only manage their own hotel.');
    }

    const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
    const details = [];
    const sets = [];
    const params = [];
    for (const [key, spec] of Object.entries(FIELDS)) {
      if (body[key] === undefined) continue;
      const issue = spec.check(body[key]);
      if (issue) {
        details.push({ field: key, issue });
      } else {
        params.push(spec.clean(body[key]));
        sets.push(`${spec.column} = $${params.length}`);
      }
    }
    if (details.length === 0 && sets.length === 0) {
      details.push({ field: 'name', issue: 'Provide at least one field to update.' });
    }
    if (details.length > 0) return validationError(res, details);

    params.push(hotelId);
    const { rows } = await query(
      `UPDATE hotels SET ${sets.join(', ')} WHERE hotel_id = $${params.length} RETURNING ${COLUMNS}`,
      params
    );
    return sendData(res, toHotel(rows[0]));
  })
);

export default router;
