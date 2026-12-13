// Small in-memory rate limiter (fixed window), so we don't need a new dependency.
// State lives in this process only: fine for one server, not shared across several.
import crypto from 'node:crypto';
import { readToken } from './auth.js';
import { sendError } from '../utils/http.js';

const num = (name, fallback) => {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};

// Read on every request (not at import) so tests can lower the limits at runtime.
const windowMs = () => num('RATE_LIMIT_WINDOW_MS', 60_000);

const limiters = [];

/**
 * @param {object} opts
 * @param {() => number} opts.max     requests allowed per window
 * @param {(req) => string} opts.key  who is being counted
 * @param {(req) => boolean} [opts.skip]
 */
export function createRateLimiter({ max, key, skip = () => false }) {
  const hits = new Map(); // key -> { count, resetAt }
  limiters.push(hits);

  const middleware = (req, res, next) => {
    if (skip(req)) return next();

    const now = Date.now();
    const k = key(req);
    let entry = hits.get(k);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs() };
      hits.set(k, entry);
    }
    entry.count += 1;

    if (entry.count > max()) {
      const retryAfter = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
      res.set('Retry-After', String(retryAfter));
      return sendError(res, 429, 'TOO_MANY_REQUESTS', 'Too many requests. Please try again later.');
    }
    return next();
  };
  return middleware;
}

// Drops expired entries so the maps don't grow forever. unref() so it never keeps the process alive.
setInterval(() => {
  const now = Date.now();
  for (const hits of limiters) {
    for (const [k, v] of hits) if (v.resetAt <= now) hits.delete(k);
  }
}, 60_000).unref();

/** Clears all counters (used by tests). */
export const resetRateLimits = () => limiters.forEach((hits) => hits.clear());

const isAuthPath = (req) => req.path === '/auth' || req.path.startsWith('/auth/');

// 10 requests/min per IP on /auth/*
export const authRateLimit = createRateLimiter({
  max: () => num('RATE_LIMIT_AUTH_MAX', 10),
  key: (req) => `ip:${req.ip}`,
});

// 120 requests/min per token (per IP when anonymous) on everything else
export const apiRateLimit = createRateLimiter({
  max: () => num('RATE_LIMIT_API_MAX', 120),
  key: (req) => {
    const token = readToken(req);
    return token ? `tok:${crypto.createHash('sha256').update(token).digest('hex')}` : `ip:${req.ip}`;
  },
  skip: (req) => isAuthPath(req) || req.path === '/health',
});
