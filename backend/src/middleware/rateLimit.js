// Small in-memory rate limiter (fixed window) so we don't need another dependency.
// The counts live in this process only, fine for one server but not shared between several.
import crypto from 'node:crypto';
import { readToken } from './auth.js';
import { sendError } from '../utils/http.js';

const num = (name, fallback) => {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};

// Read on every request instead of at import, so tests can lower the limits at runtime.
const windowMs = () => num('RATE_LIMIT_WINDOW_MS', 60_000);

const limiters = [];

// max: requests allowed per window
// key: who is being counted
// skip: optional, return true to leave a request alone
export function createRateLimiter({ max, key, skip = () => false }) {
  const hits = new Map(); // key -> { count, resetAt }
  const counted = Symbol('rateLimitCounted');
  limiters.push(hits);

  const middleware = (req, res, next) => {
    if (skip(req) || req[counted]) return next();
    req[counted] = true; // the API router is mounted twice (/v1 and /), so only count a request once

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

// Clears out expired entries so the maps don't grow forever. unref() so it never keeps the process alive.
setInterval(() => {
  const now = Date.now();
  for (const hits of limiters) {
    for (const [k, v] of hits) if (v.resetAt <= now) hits.delete(k);
  }
}, 60_000).unref();

// Wipes every counter, used by the tests.
export const resetRateLimits = () => limiters.forEach((hits) => hits.clear());

const isAuthPath = (req) => req.path === '/auth' || req.path.startsWith('/auth/');

// /auth/*: 10 requests a minute per IP
export const authRateLimit = createRateLimiter({
  max: () => num('RATE_LIMIT_AUTH_MAX', 10),
  key: (req) => `ip:${req.ip}`,
});

// everything else: 120 a minute per token (per IP if there is no token)
export const apiRateLimit = createRateLimiter({
  max: () => num('RATE_LIMIT_API_MAX', 120),
  key: (req) => {
    const token = readToken(req);
    return token ? `tok:${crypto.createHash('sha256').update(token).digest('hex')}` : `ip:${req.ip}`;
  },
  skip: (req) => isAuthPath(req) || req.path === '/health',
});
