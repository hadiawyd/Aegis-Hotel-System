// Staging-only fault switch for the 503 and 500 test cases (TC-80, TC-84).
//
// It does nothing unless ENABLE_FAULT_HOOK=true and FAULT_HOOK_TOKEN is set, and it never
// turns on when APP_ENV=production. Don't set ENABLE_FAULT_HOOK in prod.
//
//   POST /__fault   x-fault-token: <token>   body { "mode": "db" | "error" | "off" }
//     db     requests fail like the database is gone (503)
//     error  requests blow up unexpectedly (500, generic message)
//     off    back to normal
import { Router } from 'express';
import { sendError } from '../utils/http.js';

let mode = 'off';

const enabled = () =>
  process.env.ENABLE_FAULT_HOOK === 'true' &&
  Boolean(process.env.FAULT_HOOK_TOKEN) &&
  process.env.APP_ENV !== 'production';

// Runs on every request, but only does anything while a fault mode is on.
export const faultHook = (req, _res, next) => {
  if (!enabled() || mode === 'off') return next();
  if (req.path === '/__fault' || req.path === '/health' || req.path === '/v1/health') return next();

  if (mode === 'db') {
    return next(Object.assign(new Error('injected: database connection lost'), { code: 'ECONNREFUSED' }));
  }
  return next(new Error('injected: unexpected failure with internal detail'));
};

export const faultControl = Router();

faultControl.post('/__fault', (req, res) => {
  if (!enabled()) return sendError(res, 404, 'NOT_FOUND', 'Route not found.');
  if (req.get('x-fault-token') !== process.env.FAULT_HOOK_TOKEN) {
    return sendError(res, 401, 'UNAUTHORIZED', 'Invalid fault token.');
  }
  const next = req.body?.mode;
  if (!['db', 'error', 'off'].includes(next)) {
    return sendError(res, 422, 'VALIDATION_ERROR', 'Validation failed.', [
      { field: 'mode', issue: 'Must be db, error or off.' },
    ]);
  }
  mode = next;
  return res.json({ data: { mode }, warnings: [] });
});

export const resetFaultHook = () => {
  mode = 'off';
};
