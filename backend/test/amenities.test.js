import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp, resetDb, loginAs, SEED_USERS } from './helpers.js';

const ICON = 'https://api.aegis.pk/assets/icons/';
let app;
let adminA;
let adminB;
let guest;
before(async () => {
  await resetDb();
  app = await startApp();
  adminA = (await loginAs(app, SEED_USERS.adminA)).token;
  adminB = (await loginAs(app, SEED_USERS.adminB)).token;
  guest = (await loginAs(app, SEED_USERS.guestA)).token;
});
after(() => app.close());

const list = (hotelId) => app.request(`/hotels/${hotelId}/amenities`);
const create = (hotelId, body, token = adminA) =>
  app.request(`/hotels/${hotelId}/amenities`, { method: 'POST', token, body });

test('GET /hotels/:id/amenities is public and lists active amenities only', async () => {
  const res = await list(1);
  assert.equal(res.status, 200);
  // 9 are seeded for Pearl Continental, one of them (Shuttle Service) is switched off.
  assert.deepEqual(res.body.data.map((a) => a.name).slice(0, 3), ['Free Wi-Fi', 'Swimming Pool', 'Parking']);
  assert.equal(res.body.data.some((a) => a.name === 'Shuttle Service'), false);
  assert.deepEqual(Object.keys(res.body.data[0]).sort(), ['amenityId', 'description', 'hotelId', 'iconUrl', 'name']);
  assert.equal(res.body.meta.totalItems, 8);
  assert.equal(res.body.meta.isMore, false);
  assert.equal((await list(2)).body.data.length, 7);

  const paged = await app.request('/hotels/1/amenities?page=2&limit=2');
  assert.deepEqual(paged.body.data.map((a) => a.name), ['Parking', 'Gym']);
  assert.equal(paged.body.meta.totalPages, 4);
  assert.equal((await app.request('/hotels/1/amenities?limit=101')).status, 422);
  assert.equal((await list(999)).status, 404);
  assert.equal((await list('abc')).status, 422);
});

test('POST creates an amenity (201) and it shows in the public list', async () => {
  const res = await create(1, { name: '  Laundry ', description: 'Same-day laundry', iconUrl: `${ICON}laundry.svg` });
  assert.equal(res.status, 201);
  assert.equal(res.body.data.name, 'Laundry');
  assert.equal(res.body.data.hotelId, 1);
  assert.ok((await list(1)).body.data.some((a) => a.name === 'Laundry'));
  assert.equal((await create(1, { name: 'Sauna' })).status, 201); // iconUrl is optional
});

test('POST/PUT/DELETE: auth, role and own-hotel checks', async () => {
  assert.equal((await create(1, { name: 'X1' }, null)).status, 401);
  assert.equal((await create(1, { name: 'X2' }, guest)).status, 403);
  const cross = await create(2, { name: 'X3' }); // admin of hotel 1 working on hotel 2
  assert.equal(cross.status, 403);
  assert.equal(cross.body.error.errorCode, 'FORBIDDEN');

  // amenity 4 belongs to hotel 2
  const put = await app.request('/amenities/4', { method: 'PUT', token: adminA, body: { name: 'Hijack' } });
  assert.equal(put.status, 403);
  const del = await app.request('/amenities/4', { method: 'DELETE', token: adminA });
  assert.equal(del.status, 403);
  assert.equal((await list(2)).body.data.length, 7);
  assert.equal((await app.request('/amenities/999', { method: 'DELETE', token: adminA })).status, 404);
});

test('iconUrl outside the allowed prefix -> 422 on create and update', async () => {
  for (const iconUrl of ['http://api.aegis.pk/assets/icons/a.svg', 'https://evil.example/assets/icons/a.svg', 'https://api.aegis.pk/assets/other/a.svg', 42]) {
    const res = await create(1, { name: 'Bad Icon', iconUrl });
    assert.equal(res.status, 422, String(iconUrl));
    assert.equal(res.body.error.details[0].field, 'iconUrl');
  }
  const put = await app.request('/amenities/1', { method: 'PUT', token: adminA, body: { iconUrl: 'https://evil.example/x.svg' } });
  assert.equal(put.status, 422);
});

test('name is required and duplicates are 409, case-insensitive, per hotel', async () => {
  assert.equal((await create(1, {})).status, 422);
  assert.equal((await create(1, { name: '   ' })).status, 422);

  const dup = await create(1, { name: 'FREE WI-FI' });
  assert.equal(dup.status, 409);
  assert.equal(dup.body.error.errorCode, 'AMENITY_NAME_EXISTS');
  assert.equal(dup.body.error.details[0].field, 'name');

  assert.equal((await create(2, { name: 'Parking Valet' }, adminB)).status, 201);
  assert.equal((await create(1, { name: 'Parking Valet' })).status, 201); // same name in the other hotel is fine

  const rename = await app.request('/amenities/2', { method: 'PUT', token: adminA, body: { name: 'parking' } });
  assert.equal(rename.status, 409);
});

test('PUT updates only the given fields', async () => {
  const res = await app.request('/amenities/3', { method: 'PUT', token: adminA, body: { description: 'Valet available' } });
  assert.equal(res.status, 200);
  assert.equal(res.body.data.description, 'Valet available');
  assert.equal(res.body.data.name, 'Parking');
  assert.equal((await app.request('/amenities/3', { method: 'PUT', token: adminA, body: { name: 'Parking' } })).status, 200); // keeping its own name is not a duplicate
  assert.equal((await app.request('/amenities/3', { method: 'PUT', token: adminA, body: {} })).status, 422);
});

test('DELETE is a soft delete, frees the name and 404s afterwards', async () => {
  const del = await app.request('/amenities/2', { method: 'DELETE', token: adminA });
  assert.equal(del.status, 200);
  assert.equal(del.body.data.message, 'Amenity deleted.');
  assert.ok(!(await list(1)).body.data.some((a) => a.amenityId === 2));

  const { pool } = await import('../src/config/db.js');
  const { rows } = await pool.query('SELECT is_active FROM amenities WHERE amenity_id = 2');
  assert.equal(rows[0].is_active, false); // row is kept

  assert.equal((await app.request('/amenities/2', { method: 'DELETE', token: adminA })).status, 404);
  assert.equal((await create(1, { name: 'Swimming Pool' })).status, 201); // name can be reused
});
