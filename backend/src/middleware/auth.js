import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { query } from '../config/db.js';

const hashToken = (token) =>
  crypto.createHash('sha256').update(token).digest('hex');

/**
 * Requires a valid `Authorization: Bearer <jwt>` header.
 * Also rejects tokens that were revoked (stored in token_denylist).
 */
export const requireAuth = async (req, res, next) => {
  try {
    const header = req.headers.authorization ?? '';
    const [scheme, token] = header.split(' ');

    if (scheme !== 'Bearer' || !token) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    const payload = jwt.verify(token, process.env.JWT_SECRET);

    const { rowCount } = await query(
      'SELECT 1 FROM token_denylist WHERE token_hash = $1',
      [hashToken(token)]
    );
    if (rowCount > 0) {
      return res.status(401).json({ error: 'Token has been revoked' });
    }

    req.user = payload;
    req.token = token;
    return next();
  } catch (err) {
    if (err.name === 'TokenExpiredError' || err.name === 'JsonWebTokenError') {
      return res.status(401).json({ error: 'Invalid or expired token' });
    }
    return next(err);
  }
};
