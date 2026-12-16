import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { startApp, resetDb, loginAs, SEED_USERS } from './helpers.js';
import { resetRateLimits } from '../src/middleware/rateLimit.js';

let app;
before(async () => {
  await resetDb();
  app = await startApp();
});
after(() => app.close());
beforeEach(() => resetRateLimits());

// Limits are read per request, so each test sets its own and the helpers' high defaults come back after.
const withLimits = async (limits, fn) => {
  const saved = Object.fromEntries(Object.keys(limits).map((k) => [k, process.env[k]]));
  Object.assign(process.env, limits);
  try { await fn(); } finally {
    for (const [k, v] of Object.entries(saved)) process.env[k] = v;
  }
};

const badLogin = () => app.request('/auth/login', { method: 'POST', body: { email: 'x@example.com', password: 'nope' } });

test('/auth/* is limited per IP: the request over the limit gets 429 + Retry-After + envelope', async () => {
  await withLimits({ RATE_LIMIT_AUTH_MAX: '3' }, async () => {
    for (let i = 0; i < 3; i++) assert.equal((await badLogin()).status, 401);

    const res = await fetch(`${app.baseUrl}/auth/login`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}',
    });
    assert.equal(res.status, 429);
    const retry = Number(res.headers.get('retry-after'));
    assert.ok(retry >= 1 && retry <= 60, `Retry-After was ${retry}`);
    const body = await res.json();
    assert.equal(body.error.code, 429);
    assert.equal(body.error.errorCode, 'TOO_MANY_REQUESTS');
    assert.ok(Array.isArray(body.error.details));
  });
});

test('the window resets after RATE_LIMIT_WINDOW_MS', async () => {
  await withLimits({ RATE_LIMIT_AUTH_MAX: '1', RATE_LIMIT_WINDOW_MS: '300' }, async () => {
    assert.equal((await badLogin()).status, 401);
    assert.equal((await badLogin()).status, 429);
    await new Promise((r) => setTimeout(r, 400));
    assert.equal((await badLogin()).status, 401);
  });
});

test('other routes are limited per token, separately from other tokens and from /auth', async () => {
  const a = (await loginAs(app, SEED_USERS.guestA)).token;
  const b = (await loginAs(app, SEED_USERS.guestB)).token;
  await withLimits({ RATE_LIMIT_API_MAX: '2' }, async () => {
    resetRateLimits();
    assert.equal((await app.request('/users/me', { token: a })).status, 200);
    assert.equal((await app.request('/users/me', { token: a })).status, 200);
    const over = await app.request('/users/me', { token: a });
    assert.equal(over.status, 429);
    assert.equal(over.body.error.errorCode, 'TOO_MANY_REQUESTS');

    assert.equal((await app.request('/users/me', { token: b })).status, 200); // other token is unaffected
    assert.equal((await badLogin()).status, 401); // /auth has its own counter
  });
});

test('anonymous requests are limited per IP; /health is never limited', async () => {
  await withLimits({ RATE_LIMIT_API_MAX: '2' }, async () => {
    assert.equal((await app.request('/hotels')).status, 200);
    assert.equal((await app.request('/hotels')).status, 200);
    assert.equal((await app.request('/hotels')).status, 429);
    for (let i = 0; i < 5; i++) assert.equal((await app.request('/health')).status, 200);
  });
});
