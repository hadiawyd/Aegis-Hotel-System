import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import authRoutes from './routes/auth.js';
import userRoutes from './routes/users.js';
import roomsRoutes from './routes/rooms.js';
import bookingsRoutes from './routes/bookings.js';

for (const name of ['JWT_SECRET', 'CNIC_ENCRYPTION_KEY']) {
  if (!process.env[name]) {
    console.error(`Missing required environment variable: ${name}`);
    process.exit(1);
  }
}

const app = express();
app.disable('x-powered-by');

app.use(
  cors({ origin: process.env.CORS_ORIGIN ?? 'http://localhost:5173' })
);
app.use(express.json({ limit: '100kb' }));

app.get('/health', (_req, res) => res.json({ status: 'ok' }));
app.use('/auth', authRoutes);
app.use('/users', userRoutes);
// API Reference v3.0.0 paths (sections 5 and 6), used by the frontend.
app.use('/rooms', roomsRoutes);
app.use('/bookings', bookingsRoutes);
// Older /api/* paths kept so existing callers keep working.
app.use('/api/rooms', roomsRoutes);
app.use('/api/bookings', bookingsRoutes);

app.use((_req, res) => res.status(404).json({ error: 'Not found' }));

// Central error handler: keeps pg error codes from leaking internals.
app.use((err, _req, res, next) => {
  if (res.headersSent) {
    return next(err);
  }
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Invalid JSON body' });
  }

  const pgStatus = {
    '23505': 409, // unique_violation
    '23503': 400, // foreign_key_violation
    '23514': 400, // check_violation
    '23P01': 409, // exclusion_violation
  };
  const status = pgStatus[err.code] ?? err.status ?? 500;

  if (status >= 500) {
    console.error(err);
  }

  return res
    .status(status)
    .json({ error: status >= 500 ? 'Internal server error' : err.message });
});

const port = Number(process.env.PORT) || 3000;
app.listen(port, () => {
  console.log(`Aegis API listening on http://localhost:${port}`);
});
