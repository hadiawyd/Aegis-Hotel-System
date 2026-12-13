// Reviews, per the Aegis API Reference v3.0.0 (section 8).
//
//   POST /bookings/:bookingId/reviews   Guest (own, Completed booking). One review per booking.
//   GET  /hotels/:hotelId/reviews       Public. Reviews shown on a hotel's listing.
//   GET  /reviews                       Admin (own hotel). All feedback, optional ?rating=.
//
// The first two live in their own routers, which app.js and hotels.js mount.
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

// "Ayesha Khan" becomes "Ayesha K." so the public list doesn't show full names.
const displayName = (name) => {
  const parts = String(name ?? '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'Guest';
  if (parts.length === 1) return parts[0];
  return `${parts[0]} ${parts[parts.length - 1][0].toUpperCase()}.`;
};

const toPublicReview = (r) => ({
  reviewId: r.review_id,
  rating: r.rating,
  comment: r.comment,
  guestName: displayName(r.guest_name),
  createdAt: r.created_at,
});

// Same as the public item, plus the booking it belongs to.
const toAdminReview = (r) => ({ ...toPublicReview(r), bookingId: r.booking_id });

const LIST_SQL = `
  SELECT r.review_id, r.booking_id, r.rating, r.comment, r.created_at, u.name AS guest_name
  FROM reviews r
  JOIN bookings b ON b.booking_id = r.booking_id
  JOIN users u ON u.user_id = b.guest_id`;

// ---- POST /bookings/:bookingId/reviews ----
export const bookingReviewsRouter = Router({ mergeParams: true });

bookingReviewsRouter.post(
  '/',
  requireAuth,
  asyncHandler(async (req, res) => {
    if (req.user.role !== 'Guest') {
      return sendError(res, 403, 'FORBIDDEN', 'Only guests can write reviews.');
    }

    // A bad id can't be one of this guest's bookings, so it's a 404 like any other miss.
    const bookingId = parsePositiveInt(req.params.bookingId);
    const booking = bookingId
      ? (
          await query(
            'SELECT booking_id, hotel_id, guest_id, status FROM bookings WHERE booking_id = $1',
            [bookingId]
          )
        ).rows[0]
      : null;
    // A booking that belongs to someone else looks the same as a missing one (API Reference 1.3).
    if (!booking || String(booking.guest_id) !== String(req.user.sub)) {
      return sendError(res, 404, 'BOOKING_NOT_FOUND', 'Booking not found.');
    }

    const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
    const details = [];
    const { rating, comment } = body;
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      details.push({ field: 'rating', issue: 'Must be a whole number from 1 to 5.' });
    }
    if (comment !== undefined && comment !== null && (typeof comment !== 'string' || comment.length > 1000)) {
      details.push({ field: 'comment', issue: 'Must be text of up to 1000 characters.' });
    }
    if (details.length > 0) return validationError(res, details);

    if (booking.status !== 'Completed') {
      return sendError(res, 409, 'REVIEW_NOT_ALLOWED', 'Only a Completed booking can be reviewed.');
    }

    try {
      const { rows } = await query(
        `INSERT INTO reviews (booking_id, hotel_id, rating, comment)
         VALUES ($1, $2, $3, $4)
         RETURNING review_id, booking_id, hotel_id, rating, comment, created_at`,
        [
          booking.booking_id,
          booking.hotel_id,
          rating,
          typeof comment === 'string' && comment.trim() ? comment.trim() : null,
        ]
      );
      const r = rows[0];
      return sendData(
        res,
        {
          reviewId: r.review_id,
          bookingId: r.booking_id,
          hotelId: r.hotel_id,
          rating: r.rating,
          comment: r.comment,
          createdAt: r.created_at,
        },
        201
      );
    } catch (err) {
      // reviews.booking_id is UNIQUE, which is the one-review-per-booking rule
      if (err.code === '23505') {
        return sendError(res, 409, 'REVIEW_ALREADY_EXISTS', 'This booking already has a review.');
      }
      throw err;
    }
  })
);

// ---- GET /hotels/:hotelId/reviews ----
export const hotelReviewsRouter = Router({ mergeParams: true });

hotelReviewsRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const hotelId = parsePositiveInt(req.params.hotelId);
    if (!hotelId) {
      return validationError(res, [{ field: 'hotelId', issue: 'Must be a positive integer.' }]);
    }
    const hotel = await query('SELECT 1 FROM hotels WHERE hotel_id = $1 AND is_active = TRUE', [hotelId]);
    if (hotel.rowCount === 0) return sendError(res, 404, 'HOTEL_NOT_FOUND', 'Hotel not found.');

    const details = [];
    const { page, limit, offset } = parsePagination(req.query, details);
    if (details.length > 0) return validationError(res, details);

    const [list, count] = await Promise.all([
      query(
        `${LIST_SQL} WHERE r.hotel_id = $1
         ORDER BY r.created_at DESC, r.review_id DESC LIMIT $2 OFFSET $3`,
        [hotelId, limit, offset]
      ),
      query('SELECT count(*)::int AS n FROM reviews WHERE hotel_id = $1', [hotelId]),
    ]);
    return sendPage(res, req, {
      data: list.rows.map(toPublicReview),
      page,
      limit,
      totalItems: count.rows[0].n,
    });
  })
);

// ---- GET /reviews ----
const router = Router();

router.get(
  '/',
  requireAuth,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const details = [];
    const { page, limit, offset } = parsePagination(req.query, details);

    let rating = null;
    if (req.query.rating !== undefined && req.query.rating !== '') {
      rating = parsePositiveInt(req.query.rating);
      if (!rating || rating > 5) {
        details.push({ field: 'rating', issue: 'Must be a whole number from 1 to 5.' });
      }
    }
    if (details.length > 0) return validationError(res, details);

    const hotelId = Number(req.user.hotel_id);
    const filter = rating ? ' AND r.rating = $2' : '';
    const params = rating ? [hotelId, rating] : [hotelId];

    const [list, count] = await Promise.all([
      query(
        `${LIST_SQL} WHERE r.hotel_id = $1${filter}
         ORDER BY r.created_at DESC, r.review_id DESC
         LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        [...params, limit, offset]
      ),
      query(`SELECT count(*)::int AS n FROM reviews r WHERE r.hotel_id = $1${filter}`, params),
    ]);
    return sendPage(res, req, {
      data: list.rows.map(toAdminReview),
      page,
      limit,
      totalItems: count.rows[0].n,
    });
  })
);

export default router;
