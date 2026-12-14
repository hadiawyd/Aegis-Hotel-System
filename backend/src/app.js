import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { pool } from './config/db.js';
import { sendError } from './utils/http.js';
import { authRateLimit, apiRateLimit } from './middleware/rateLimit.js';
import { requireHttps } from './middleware/requireHttps.js';
import { faultHook, faultControl } from './middleware/faultHook.js';
import { isConnectionError } from './utils/dbErrors.js';
import authRoutes from './routes/auth.js';
import userRoutes from './routes/users.js';
import roomsRoutes, { UPLOAD_DIR } from './routes/rooms.js';
import bookingsRoutes from './routes/bookings.js';
import hotelsRoutes from './routes/hotels.js';
import amenitiesRoutes from './routes/amenities.js';
import reviewsRoutes, { bookingReviewsRouter } from './routes/reviews.js';

// Separate from server.js so tests can start the app on a random port.
const app = express();
app.disable('x-powered-by');

// Behind a proxy (Render, nginx) set TRUST_PROXY=1 so req.ip and the https check see the real client.
if (process.env.TRUST_PROXY) app.set('trust proxy', Number(process.env.TRUST_PROXY) || process.env.TRUST_PROXY);
app.use(requireHttps);

app.use(
  cors({ origin: process.env.CORS_ORIGIN ?? 'http://localhost:5173' })
);
app.use(express.json({ limit: '100kb' }));

// Says whether the API can actually reach its database.
app.get(['/health', '/v1/health'], async (_req, res) => {
  try {
    await pool.query('SELECT 1');
    return res.json({ status: 'ok', database: 'up' });
  } catch (err) {
    console.error('health check: database unreachable:', err.code ?? err.message);
    return res.status(503).json({ status: 'unavailable', database: 'down' });
  }
});

// Room photos that admins upload. Plain static files, no auth needed to view them.
app.use('/uploads/rooms', express.static(UPLOAD_DIR, { maxAge: '1d', fallthrough: true }));

// Staging-only switch for the 503/500 test cases, inert unless explicitly enabled.
app.use(faultControl);
app.use(faultHook);

// All the API routes sit in one router so they answer at /v1/... (the documented base URL)
// and at the plain paths the frontend already uses.
const api = express.Router();

// Rate limits. /health stays open for monitoring, /auth gets the stricter limit.
api.use('/auth', authRateLimit);
api.use(apiRateLimit);

api.use('/auth', authRoutes);
api.use('/users', userRoutes);
// Paths from the API reference (sections 5 and 6), used by the frontend
api.use('/rooms', roomsRoutes);
api.use('/bookings', bookingsRoutes);
api.use('/bookings/:bookingId/reviews', bookingReviewsRouter);
// old /api/* paths, kept so existing callers keep working
api.use('/api/rooms', roomsRoutes);
api.use('/api/bookings', bookingsRoutes);
api.use('/hotels', hotelsRoutes);
api.use('/amenities', amenitiesRoutes);
api.use('/reviews', reviewsRoutes);

app.use('/v1', api);
app.use(api);

app.use((_req, res) =>
  sendError(res, 404, 'NOT_FOUND', 'Route not found.')
);

// Postgres constraint errors -> [status, errorCode]
const PG_ERRORS = {
  '23505': [409, 'CONFLICT'], // unique_violation
  '23503': [400, 'BAD_REQUEST'], // foreign_key_violation
  '23514': [400, 'BAD_REQUEST'], // check_violation
  '23P01': [409, 'CONFLICT'], // exclusion_violation, i.e. an overlapping booking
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

// Central error handler. Everything leaves as { error: { code, errorCode, message, details } }
// and pg internals never leak out.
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
    // deliberately generic, err.message would expose constraint and column names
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
