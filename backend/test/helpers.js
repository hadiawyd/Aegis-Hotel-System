// Shared test helpers: start the API, reset the seeded DB, log in as a seed user.
// Needs a running Postgres (DATABASE_URL), same as `npm run db:reset`.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Set before app.js loads, the config gets read at import time.
process.env.JWT_SECRET ??= 'test-only-jwt-secret';
process.env.CNIC_ENCRYPTION_KEY ??= 'dev-only-cnic-key'; // has to match database/seed.sql
process.env.NODE_ENV ??= 'test';
// High limits so normal tests never trip them. The rate-limit test lowers them itself.
process.env.RATE_LIMIT_AUTH_MAX ??= '10000';
process.env.RATE_LIMIT_API_MAX ??= '10000';

const dbDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../database');

// Every seeded account uses this password (see database/seed.sql).
export const SEED_PASSWORD = 'Password1';
export const SEED_USERS = {
  adminA: 'admin.a@aegis.pk', // Hotel 1
  adminB: 'admin.b@aegis.pk', // Hotel 2
  guestA: 'ayesha@example.com', // user 101
  guestB: 'bilal@example.com', // user 102
};

/** Rebuilds schema + constraints + seed, same as `npm run db:reset`. */
export async function resetDb() {
  const { pool } = await import('../src/config/db.js');
  for (const file of ['schema.sql', 'constraints.sql', 'seed.sql']) {
    await pool.query(readFileSync(path.join(dbDir, file), 'utf8'));
  }
}

/**
 * Starts the app on a random free port.
 * Gives back { baseUrl, request(path, opts), close() }. Call close() in an `after` hook.
 */
export async function startApp() {
  const { default: app } = await import('../src/app.js');
  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  // JSON in, { status, body } out. `token` goes out as x-access-token.
  const request = async (route, { method = 'GET', body, token, headers = {} } = {}) => {
    const res = await fetch(baseUrl + route, {
      method,
      headers: {
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { 'x-access-token': token } : {}),
        ...headers,
      },
      body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    });
    const text = await res.text();
    let parsed = null;
    try { parsed = text ? JSON.parse(text) : null; } catch { parsed = text; }
    return { status: res.status, body: parsed };
  };

  const close = async () => {
    await new Promise((resolve) => server.close(resolve));
    const { pool } = await import('../src/config/db.js');
    await pool.end();
  };

  return { baseUrl, request, close };
}

/** Logs in as a seeded user (pass an email from SEED_USERS), returns { token, user }. */
export async function loginAs(app, email, password = SEED_PASSWORD) {
  const { status, body } = await app.request('/auth/login', { method: 'POST', body: { email, password } });
  if (status !== 200) throw new Error(`login as ${email} failed: ${status} ${JSON.stringify(body)}`);
  const { token, ...user } = body.data;
  return { token, user };
}
