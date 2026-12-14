import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { query } from '../config/db.js';
import { sendError } from '../utils/http.js';

export const hashToken = (token) =>
  crypto.createHash('sha256').update(token).digest('hex');

// Reads the JWT from x-access-token (what the API reference documents) or from
// "Authorization: Bearer <jwt>". Returns null if neither is there.
export const readToken = (req) => {
  const apiKey = req.get('x-access-token');
  if (typeof apiKey === 'string' && apiKey.trim()) return apiKey.trim();

  const [scheme, token] = (req.headers.authorization ?? '').split(' ');
  return scheme === 'Bearer' && token ? token : null;
};

// Needs a valid JWT in x-access-token or Authorization: Bearer.
// Also turns away tokens that were revoked on logout (token_denylist).
export const requireAuth = async (req, res, next) => {
  try {
    const token = readToken(req);

    if (!token) {
      return sendError(res, 401, 'UNAUTHORIZED', 'Authentication required.');
    }

    const payload = jwt.verify(token, process.env.JWT_SECRET);

    const { rowCount } = await query(
      'SELECT 1 FROM token_denylist WHERE token_hash = $1',
      [hashToken(token)]
    );
    if (rowCount > 0) {
      return sendError(res, 401, 'UNAUTHORIZED', 'Token has been revoked.');
    }

    req.user = payload;
    req.token = token;
    return next();
  } catch (err) {
    if (err.name === 'TokenExpiredError' || err.name === 'JsonWebTokenError') {
      return sendError(res, 401, 'UNAUTHORIZED', 'Invalid or expired token.');
    }
    return next(err);
  }
};

// Run after requireAuth. Anyone whose role is not Admin gets a 403. Admins are always
// tied to one hotel.
export const requireAdmin = (req, res, next) => {
  const forbidden = (message) =>
    res.status(403).json({ error: { code: 403, errorCode: 'FORBIDDEN', message, details: [] } });

  if (req.user?.role !== 'Admin') {
    return forbidden('Admin access required.');
  }
  const hotelId = Number(req.user.hotel_id);
  if (!Number.isInteger(hotelId) || hotelId <= 0) {
    return forbidden('Admin account is not assigned to a hotel.');
  }
  return next();
};
