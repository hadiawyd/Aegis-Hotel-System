// Cross-cutting stuff from Deliverable 5: /v1 prefix, HTTPS-only mode, fault hook.
import { test, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { startApp, resetDb, loginAs, SEED_USERS } from './helpers.js';
import { resetFaultHook } from '../src/middleware/faultHook.js';

let app;
before(async () => {
  await resetDb();
  app = await startApp();
});
after(() => app.close());

// Runs fn with some env vars set, then restores them.
const withEnv = async (vars, fn) => {
  const saved = Object.fromEntries(Object.keys(vars).map((k) => [k, process.env[k]]));
  for (const [k, v] of Object.entries(vars)) process.env[k] = v;
  try { await fn(); } finally {
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k]; else process.env[k] = v;
    }
  }
};
afterEach(() => resetFaultHook());

test('every route also answers under the documented /v1 base path', async () => {
  assert.equal((await app.request('/v1/health')).status, 200);
  const hotels = await app.request('/v1/hotels');
  assert.equal(hotels.status, 200);
  assert.equal(hotels.body.data.length, 2);
  const { token } = await loginAs(app, SEED_USERS.guestA);
  assert.equal((await app.request('/v1/users/me', { token })).status, 200);
  assert.equal((await app.request('/v1/nope')).status, 404);

  const paged = await app.request('/v1/hotels?limit=1');
  assert.equal(paged.body.meta.nextPageUrl, '/v1/hotels?limit=1&page=2');
});

test('plain (unprefixed) paths keep working', async () => {
  const paged = await app.request('/hotels?limit=1');
  assert.equal(paged.status, 200);
  assert.equal(paged.body.meta.nextPageUrl, '/hotels?limit=1&page=2');
});

test('REQUIRE_HTTPS refuses plain http, accepts forwarded https, never blocks /health', async () => {
  await withEnv({ REQUIRE_HTTPS: 'true' }, async () => {
    const refused = await app.request('/hotels');
    assert.equal(refused.status, 403);
    assert.equal(refused.body.error.errorCode, 'HTTPS_REQUIRED');
    assert.equal((await app.request('/auth/login', { method: 'POST', body: {} })).status, 403);

    // Behind a TLS proxy the request carries X-Forwarded-Proto: https.
    const viaProxy = await app.request('/hotels', { headers: { 'x-forwarded-proto': 'https' } });
    assert.equal(viaProxy.status, 200);
    assert.equal((await app.request('/hotels', { headers: { 'x-forwarded-proto': 'http' } })).status, 403);

    assert.equal((await app.request('/health')).status, 200);
  });
  assert.equal((await app.request('/hotels')).status, 200); // off again
});

test('fault hook does nothing unless explicitly enabled', async () => {
  const res = await app.request('/__fault', { method: 'POST', body: { mode: 'db' }, headers: { 'x-fault-token': 'x' } });
  assert.equal(res.status, 404);
  assert.equal((await app.request('/hotels')).status, 200);
});

test('fault hook: db -> 503 envelope, error -> 500 with no internals, off -> normal (TC-80, TC-84)', async () => {
  await withEnv({ ENABLE_FAULT_HOOK: 'true', FAULT_HOOK_TOKEN: 'secret-token' }, async () => {
    const fault = (mode, token = 'secret-token') =>
      app.request('/__fault', { method: 'POST', body: { mode }, headers: { 'x-fault-token': token } });

    assert.equal((await fault('db', 'wrong')).status, 401);
    assert.equal((await fault('nonsense')).status, 422);

    assert.equal((await fault('db')).status, 200);
    const down = await app.request('/rooms');
    assert.equal(down.status, 503);
    assert.equal(down.body.error.errorCode, 'SERVICE_UNAVAILABLE');
    assert.equal((await app.request('/health')).status, 200); // monitoring still gets through

    assert.equal((await fault('error')).status, 200);
    const boom = await app.request('/rooms');
    assert.equal(boom.status, 500);
    assert.equal(boom.body.error.errorCode, 'INTERNAL_ERROR');
    assert.equal(JSON.stringify(boom.body).includes('injected'), false); // generic message, nothing leaked
    assert.equal(JSON.stringify(boom.body).includes('stack'), false);

    assert.equal((await fault('off')).status, 200);
    assert.equal((await app.request('/rooms')).status, 200);
  });
});

test('fault hook can never be enabled when APP_ENV=production', async () => {
  await withEnv({ ENABLE_FAULT_HOOK: 'true', FAULT_HOOK_TOKEN: 'secret-token', APP_ENV: 'production' }, async () => {
    const res = await app.request('/__fault', { method: 'POST', body: { mode: 'db' }, headers: { 'x-fault-token': 'secret-token' } });
    assert.equal(res.status, 404);
    assert.equal((await app.request('/rooms')).status, 200);
  });
});
