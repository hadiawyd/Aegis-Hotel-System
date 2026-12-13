// Amenities, per the Aegis API Reference v3.0.0.
//
//   GET    /hotels/:hotelId/amenities   Public. Active amenities of a hotel.
//   POST   /hotels/:hotelId/amenities   Admin (own hotel). Add an amenity.
//   PUT    /amenities/:amenityId        Admin (own hotel). Update an amenity.
//   DELETE /amenities/:amenityId        Admin (own hotel). Soft delete (is_active = FALSE).
//
// The two /hotels/:hotelId/amenities routes live in `hotelAmenitiesRouter`, which hotels.js mounts.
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

const ICON_PREFIX = 'https://api.aegis.pk/assets/icons/';
const COLUMNS = 'amenity_id, hotel_id, name, description, icon_url';

const toAmenity = (r) => ({
  amenityId: r.amenity_id,
  hotelId: r.hotel_id,
  name: r.name,
  description: r.description,
  iconUrl: r.icon_url,
});

const duplicateName = (res) =>
  sendError(res, 409, 'AMENITY_NAME_EXISTS', 'An amenity with this name already exists in this hotel.', [
    { field: 'name', issue: 'Amenity name already exists.' },
  ]);

const forbidden = (res) =>
  sendError(res, 403, 'FORBIDDEN', 'Admins can only manage their own hotel.');

/** Validates a create (all required) or update (partial) body. Returns { details, values }. */
function validateAmenity(body, partial) {
  const src = body && typeof body === 'object' && !Array.isArray(body) ? body : {};
  const details = [];
  const values = {};

  if (!partial || src.name !== undefined) {
    const name = typeof src.name === 'string' ? src.name.trim() : '';
    if (!name || name.length > 100) {
      details.push({ field: 'name', issue: 'Must be 1-100 characters.' });
    } else {
      values.name = name;
    }
  }
  if (src.description !== undefined) {
    if (src.description !== null && typeof src.description !== 'string') {
      details.push({ field: 'description', issue: 'Must be text.' });
    } else {
      values.description = src.description?.trim() || null;
    }
  }
  if (src.iconUrl !== undefined) {
    const url = src.iconUrl;
    if (url !== null && url !== '' && (typeof url !== 'string' || !url.startsWith(ICON_PREFIX) || url.length > 255)) {
      details.push({ field: 'iconUrl', issue: `Must start with ${ICON_PREFIX}` });
    } else {
      values.iconUrl = url || null;
    }
  }
  if (partial && details.length === 0 && Object.keys(values).length === 0) {
    details.push({ field: 'name', issue: 'Provide at least one field to update.' });
  }
  return { details, values };
}

// ---- /hotels/:hotelId/amenities ----
export const hotelAmenitiesRouter = Router({ mergeParams: true });

hotelAmenitiesRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const hotelId = parsePositiveInt(req.params.hotelId);
    if (!hotelId) {
      return validationError(res, [{ field: 'hotelId', issue: 'Must be a positive integer.' }]);
    }
    const hotel = await query('SELECT 1 FROM hotels WHERE hotel_id = $1 AND is_active = TRUE', [hotelId]);
    if (hotel.rowCount === 0) {
      return sendError(res, 404, 'HOTEL_NOT_FOUND', 'Hotel not found.');
    }
    const details = [];
    const { page, limit, offset } = parsePagination(req.query, details);
    if (details.length > 0) return validationError(res, details);

    const [list, count] = await Promise.all([
      query(
        `SELECT ${COLUMNS} FROM amenities WHERE hotel_id = $1 AND is_active = TRUE
         ORDER BY amenity_id LIMIT $2 OFFSET $3`,
        [hotelId, limit, offset]
      ),
      query('SELECT count(*)::int AS n FROM amenities WHERE hotel_id = $1 AND is_active = TRUE', [hotelId]),
    ]);
    return sendPage(res, req, { data: list.rows.map(toAmenity), page, limit, totalItems: count.rows[0].n });
  })
);

hotelAmenitiesRouter.post(
  '/',
  requireAuth,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const hotelId = parsePositiveInt(req.params.hotelId);
    if (!hotelId) {
      return validationError(res, [{ field: 'hotelId', issue: 'Must be a positive integer.' }]);
    }
    const hotel = await query('SELECT 1 FROM hotels WHERE hotel_id = $1 AND is_active = TRUE', [hotelId]);
    if (hotel.rowCount === 0) {
      return sendError(res, 404, 'HOTEL_NOT_FOUND', 'Hotel not found.');
    }
    if (hotelId !== Number(req.user.hotel_id)) return forbidden(res);

    const { details, values } = validateAmenity(req.body, false);
    if (details.length > 0) return validationError(res, details);

    try {
      const { rows } = await query(
        `INSERT INTO amenities (hotel_id, name, description, icon_url)
         VALUES ($1, $2, $3, $4) RETURNING ${COLUMNS}`,
        [hotelId, values.name, values.description ?? null, values.iconUrl ?? null]
      );
      return sendData(res, toAmenity(rows[0]), 201);
    } catch (err) {
      // uq_amenities_name_per_hotel: (hotel_id, lower(name)) among active amenities
      if (err.code === '23505') return duplicateName(res);
      throw err;
    }
  })
);

// ---- /amenities/:amenityId ----
const router = Router();

// Loads an active amenity and checks it belongs to the Admin's hotel; sends the error and returns null otherwise.
async function loadOwnAmenity(req, res) {
  const amenityId = parsePositiveInt(req.params.amenityId);
  if (!amenityId) {
    validationError(res, [{ field: 'amenityId', issue: 'Must be a positive integer.' }]);
    return null;
  }
  const { rows } = await query(
    `SELECT ${COLUMNS} FROM amenities WHERE amenity_id = $1 AND is_active = TRUE`,
    [amenityId]
  );
  if (rows.length === 0) {
    sendError(res, 404, 'AMENITY_NOT_FOUND', 'Amenity not found.');
    return null;
  }
  if (rows[0].hotel_id !== Number(req.user.hotel_id)) {
    forbidden(res);
    return null;
  }
  return rows[0];
}

router.put(
  '/:amenityId',
  requireAuth,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const amenity = await loadOwnAmenity(req, res);
    if (!amenity) return undefined;

    const { details, values } = validateAmenity(req.body, true);
    if (details.length > 0) return validationError(res, details);

    const columns = { name: 'name', description: 'description', iconUrl: 'icon_url' };
    const sets = [];
    const params = [];
    for (const [key, column] of Object.entries(columns)) {
      if (values[key] !== undefined) {
        params.push(values[key]);
        sets.push(`${column} = $${params.length}`);
      }
    }
    params.push(amenity.amenity_id);

    try {
      const { rows } = await query(
        `UPDATE amenities SET ${sets.join(', ')} WHERE amenity_id = $${params.length} RETURNING ${COLUMNS}`,
        params
      );
      return sendData(res, toAmenity(rows[0]));
    } catch (err) {
      if (err.code === '23505') return duplicateName(res);
      throw err;
    }
  })
);

router.delete(
  '/:amenityId',
  requireAuth,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const amenity = await loadOwnAmenity(req, res);
    if (!amenity) return undefined;

    await query('UPDATE amenities SET is_active = FALSE WHERE amenity_id = $1', [amenity.amenity_id]);
    return sendData(res, { message: 'Amenity deleted.' });
  })
);

export default router;
