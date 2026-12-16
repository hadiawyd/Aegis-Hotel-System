// HTTPS-only mode. Off by default so local dev works over plain http.
// Turn it on with REQUIRE_HTTPS=true when a proxy (Render, nginx) handles TLS and sets
// X-Forwarded-Proto, and set TRUST_PROXY=1 next to it.
import { sendError } from '../utils/http.js';

const isHttps = (req) => {
  const forwarded = req.get('x-forwarded-proto');
  const proto = forwarded ? forwarded.split(',')[0].trim() : req.protocol;
  return proto === 'https';
};

export const requireHttps = (req, res, next) => {
  if (process.env.REQUIRE_HTTPS !== 'true') return next();
  // health checks from the platform usually come in over plain http
  if (req.path === '/health' || req.path === '/v1/health') return next();
  if (isHttps(req)) return next();

  // refuse instead of redirecting, a redirect would still send credentials over http first
  return sendError(res, 403, 'HTTPS_REQUIRED', 'This API is only available over HTTPS.');
};
