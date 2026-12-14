// Scripted checks from the test plan (Deliverable 5) that need lots of requests at once.
//
//   node scripts/load-test.js load         TC-81  50 users search, 20 try to book one slot, p95 <= 2 s
//   node scripts/load-test.js login-limit  TC-10  11 wrong logins: 10 x 401, then 429 + Retry-After
//   node scripts/load-test.js api-limit    TC-11  121 requests on one token: 120 x 200, then 429
//
// Run them one at a time against a running API on a freshly seeded DB (npm run db:reset).
// BASE_URL defaults to http://localhost:3000.
//   - load needs the server started with high limits, e.g. RATE_LIMIT_AUTH_MAX=1000 RATE_LIMIT_API_MAX=10000
//   - login-limit and api-limit need the default limits (10/min per IP, 120/min per token)
// Exit code 0 if everything passes, 1 otherwise.
import bcrypt from 'bcryptjs';
import { pool } from '../src/config/db.js'; // this also loads backend/.env

const BASE_URL = (process.env.BASE_URL ?? 'http://localhost:3000').replace(/\/$/, '');
const USERS = 50;
const BOOKERS = 20;
const P95_LIMIT_MS = 2000;
const PASSWORD = 'Password1';

let failed = 0;
const check = (name, ok, detail = '') => {
  if (!ok) failed += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
};

// One request, gives back { status, body, ms, headers }.
async function call(path, { method = 'GET', body, token, headers = {} } = {}) {
  const started = performance.now();
  const res = await fetch(BASE_URL + path, {
    method,
    headers: {
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(token ? { 'x-access-token': token } : {}),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const ms = performance.now() - started;
  const text = await res.text();
  let parsed = null;
  try { parsed = text ? JSON.parse(text) : null; } catch { parsed = text; }
  return { status: res.status, body: parsed, ms, headers: res.headers };
}

const percentile = (values, p) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)];
};

// Whole-minute timestamp with a UTC offset, `days` from now.
const at = (days, hours = 0) =>
  new Date(Math.ceil((Date.now() + days * 864e5 + hours * 36e5) / 6e4) * 6e4).toISOString().replace(/\.\d+Z/, 'Z');

async function login(email, password = PASSWORD) {
  const res = await call('/auth/login', { method: 'POST', body: { email, password } });
  if (res.status !== 200) throw new Error(`login ${email} -> ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.data.token;
}

// ---- TC-81 ----
async function load() {
  // Make 50 guests straight in the DB (same bcrypt hash as the seed users)
  // so the run doesn't hit the register rate limit.
  const hash = await bcrypt.hash(PASSWORD, 10);
  await pool.query(`DELETE FROM users WHERE email LIKE 'load%@example.com'`);
  const emails = Array.from({ length: USERS }, (_, i) => `load${i}@example.com`);
  for (const [i, email] of emails.entries()) {
    await pool.query(
      `INSERT INTO users (name, email, password_hash, phone, role, date_of_birth, cnic_encrypted)
       VALUES ($1, $2, $3, '03001234567', 'Guest', '1990-01-01', pgp_sym_encrypt('4210112345678', $4))`,
      [`Load User ${i}`, email, hash, process.env.CNIC_ENCRYPTION_KEY]
    );
  }
  const tokens = await Promise.all(emails.map((e) => login(e)));
  console.log(`logged in ${tokens.length} users`);

  const start = at(30);
  const end = at(30, 3);
  const searchPath = `/rooms/available?hotelId=1&startTime=${encodeURIComponent(start)}&endTime=${encodeURIComponent(end)}`;

  // All 50 search while 20 of them fight over Room 405 for the same slot.
  const searches = tokens.map((token) => call(searchPath, { token }));
  const bookings = tokens.slice(0, BOOKERS).map((token, i) =>
    call('/bookings', {
      method: 'POST', token,
      body: { roomId: 405, startTime: start, endTime: end },
      headers: { 'Idempotency-Key': `load-${Date.now()}-${i}` },
    })
  );
  const [searchResults, bookingResults] = await Promise.all([Promise.all(searches), Promise.all(bookings)]);

  const count = (list, code) => list.filter((r) => r.status === code).length;
  const all = [...searchResults, ...bookingResults];

  check('no 5xx anywhere', all.every((r) => r.status < 500), `statuses: ${[...new Set(all.map((r) => r.status))].join(',')}`);
  check('no rate-limit 429 (start the server with high limits)', count(all, 429) === 0, `${count(all, 429)} x 429`);
  check(`all ${USERS} searches return 200`, count(searchResults, 200) === USERS, `${count(searchResults, 200)} x 200`);
  check('exactly 1 booking created (201)', count(bookingResults, 201) === 1, `${count(bookingResults, 201)} x 201`);
  check(`${BOOKERS - 1} bookings refused with 409`, count(bookingResults, 409) === BOOKERS - 1, `${count(bookingResults, 409)} x 409`);

  const { rows } = await pool.query(
    `SELECT count(*)::int AS n FROM bookings WHERE room_id = 405 AND start_time = $1 AND status = 'Confirmed'`, [start]);
  check('database holds exactly 1 booking for the slot', rows[0].n === 1, `${rows[0].n} rows`);

  const searchP95 = percentile(searchResults.map((r) => r.ms), 95);
  const bookingP95 = percentile(bookingResults.map((r) => r.ms), 95);
  check(`search p95 <= ${P95_LIMIT_MS} ms`, searchP95 <= P95_LIMIT_MS, `${searchP95.toFixed(0)} ms`);
  check(`booking p95 <= ${P95_LIMIT_MS} ms`, bookingP95 <= P95_LIMIT_MS, `${bookingP95.toFixed(0)} ms`);

  // Clean up so the DB is how we found it.
  await pool.query(`DELETE FROM bookings WHERE guest_id IN (SELECT user_id FROM users WHERE email LIKE 'load%@example.com')`);
  await pool.query(`DELETE FROM users WHERE email LIKE 'load%@example.com'`);
}

// ---- TC-10 ----
async function loginLimit() {
  const results = [];
  for (let i = 0; i < 11; i++) {
    results.push(await call('/auth/login', { method: 'POST', body: { email: 'ayesha@example.com', password: 'WrongPass1' } }));
  }
  check('first 10 wrong logins return 401', results.slice(0, 10).every((r) => r.status === 401),
    results.slice(0, 10).map((r) => r.status).join(','));
  const last = results[10];
  check('11th is blocked with 429', last.status === 429, `got ${last.status}`);
  check('429 carries a Retry-After header', Number(last.headers.get('retry-after')) > 0, `Retry-After: ${last.headers.get('retry-after')}`);
  check('429 uses the error envelope', last.body?.error?.errorCode === 'TOO_MANY_REQUESTS');
}

// ---- TC-11 ----
async function apiLimit() {
  const token = await login('ayesha@example.com');
  const results = [];
  for (let i = 0; i < 121; i++) results.push(await call('/users/me', { token }));
  check('first 120 requests return 200', results.slice(0, 120).every((r) => r.status === 200),
    `${results.slice(0, 120).filter((r) => r.status !== 200).length} not 200`);
  const last = results[120];
  check('121st is blocked with 429', last.status === 429, `got ${last.status}`);
  check('429 carries a Retry-After header', Number(last.headers.get('retry-after')) > 0, `Retry-After: ${last.headers.get('retry-after')}`);
}

const modes = { load, 'login-limit': loginLimit, 'api-limit': apiLimit };
const mode = process.argv[2];
if (!modes[mode]) {
  console.error(`Usage: node scripts/load-test.js <${Object.keys(modes).join('|')}>`);
  process.exit(2);
}

try {
  console.log(`${mode} against ${BASE_URL}`);
  await modes[mode]();
} catch (err) {
  failed += 1;
  console.error(`FAIL  script error: ${err.message}`);
} finally {
  await pool.end();
}
console.log(failed === 0 ? 'All checks passed.' : `${failed} check(s) FAILED.`);
process.exit(failed === 0 ? 0 : 1);
