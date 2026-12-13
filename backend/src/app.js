import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { pool } from './config/db.js';
import { sendError } from './utils/http.js';
import { authRateLimit, apiRateLimit } from './middleware/rateLimit.js';
import { isConnectionError } from './utils/dbErrors.js';
import authRoutes from './routes/auth.js';
import userRoutes from './routes/users.js';
import roomsRoutes from './routes/rooms.js';
import bookingsRoutes from './routes/bookings.js';
import hotelsRoutes from './routes/hotels.js';
import amenitiesRoutes from './routes/amenities.js';
import reviewsRoutes, { bookingReviewsRouter } from './routes/reviews.js';

// Kept separate from server.js so tests can start the app on a random port.
const app = express();
app.disable('x-powered-by');

app.use(
  cors({ origin: process.env.CORS_ORIGIN ?? 'http://localhost:5173' })
);
app.use(express.json({ limit: '100kb' }));

// Reports whether the API can actually reach its database.
app.get('/health', async (_req, res) => {
  try {
    await pool.query('SELECT 1');
    return res.json({ status: 'ok', database: 'up' });
  } catch (err) {
    console.error('health check: database unreachable:', err.code ?? err.message);
    return res.status(503).json({ status: 'unavailable', database: 'down' });
  }
});

// Rate limits: /health stays open for monitoring, /auth is stricter than the rest.
app.use('/auth', authRateLimit);
app.use(apiRateLimit);

app.use('/auth', authRoutes);
app.use('/users', userRoutes);
// API Reference v3.0.0 paths (sections 5 and 6), used by the frontend.
app.use('/rooms', roomsRoutes);
app.use('/bookings', bookingsRoutes);
app.use('/bookings/:bookingId/reviews', bookingReviewsRouter);
// Older /api/* paths kept so existing callers keep working.
app.use('/api/rooms', roomsRoutes);
app.use('/api/bookings', bookingsRoutes);
app.use('/hotels', hotelsRoutes);
app.use('/amenities', amenitiesRoutes);
app.use('/reviews', reviewsRoutes);

app.use((_req, res) =>
  sendError(res, 404, 'NOT_FOUND', 'Route not found.')
);

// Postgres constraint errors -> [status, errorCode]
const PG_ERRORS = {
  '23505': [409, 'CONFLICT'], // unique_violation
  '23503': [400, 'BAD_REQUEST'], // foreign_key_violation
  '23514': [400, 'BAD_REQUEST'], // check_violation
  '23P01': [409, 'CONFLICT'], // exclusion_violation (overlapping booking)
};

const STATUS_CODES = {
  400: 'BAD_REQUEST',
  401: 'UNAUTHORIZED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  409: 'CONFLICT',
  413: 'PAYLOAD_TOO_LARGE',
  422: 'VALIDATION_ERROR',
};

// Central error handler: every error leaves as { error: { code, errorCode, message, details } }
// and never leaks pg internals.
app.use((err, _req, res, next) => {
  if (res.headersSent) {
    return next(err);
  }

  if (err.type === 'entity.parse.failed') {
    return sendError(res, 400, 'INVALID_JSON', 'Request body is not valid JSON.');
  }

  if (isConnectionError(err)) {
    console.error('database unreachable:', err.code ?? err.message);
    return sendError(
      res,
      503,
      'SERVICE_UNAVAILABLE',
      'The service is temporarily unavailable. Please try again shortly.'
    );
  }

  const pgMapped = PG_ERRORS[err.code];
  if (pgMapped) {
    const [status, errorCode] = pgMapped;
    // Generic text on purpose: err.message would expose constraint and column names.
    return sendError(res, status, errorCode, 'The request conflicts with existing data.');
  }

  const status = Number.isInteger(err.status) ? err.status : 500;
  if (status >= 500) {
    console.error(err);
    return sendError(res, 500, 'INTERNAL_ERROR', 'Internal server error.');
  }
  return sendError(res, status, err.errorCode ?? STATUS_CODES[status] ?? 'BAD_REQUEST', err.message);
});

export default app;
