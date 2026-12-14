import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp, resetDb, loginAs, SEED_USERS } from './helpers.js';

let app;
let adminA;
let adminB;
before(async () => {
  await resetDb();
  app = await startApp();
  adminA = (await loginAs(app, SEED_USERS.adminA)).token;
  adminB = (await loginAs(app, SEED_USERS.adminB)).token;
});
after(() => app.close());

const names = (room) => room.amenities.map((a) => a.name);

test('cheaper rooms have fewer amenities than expensive ones', async () => {
  const list = (await app.request('/rooms?hotelId=1&limit=50')).body.data;
  const byNumber = Object.fromEntries(list.map((r) => [r.roomNumber, r]));
  assert.deepEqual(names(byNumber['103A']), ['Free Wi-Fi', 'Air Conditioning']); // 1000/h
  assert.equal(byNumber['101A'].amenities.length, 4); // 1500/h
  assert.equal(byNumber['104A'].amenities.length, 7); // 2000/h
  assert.equal(byNumber['301A'].amenities.length, 8); // suite, has everything
  // Pool from 2000/h, spa only for the suite.
  assert.equal(names(byNumber['101A']).includes('Swimming Pool'), false);
  assert.ok(names(byNumber['104A']).includes('Swimming Pool'));
  assert.equal(names(byNumber['104A']).includes('Spa & Wellness'), false);
  assert.ok(names(byNumber['301A']).includes('Spa & Wellness'));
});

test('room details list that room\'s amenities, not the whole hotel\'s', async () => {
  const cheap = (await app.request('/rooms/407')).body.data;
  const suite = (await app.request('/rooms/408')).body.data;
  assert.deepEqual(cheap.amenities.map((a) => a.name), ['Free Wi-Fi', 'Air Conditioning']);
  assert.ok(suite.amenities.length > cheap.amenities.length);
});

test('admin sets a room\'s amenities and they come back', async () => {
  const all = (await app.request('/hotels/1/amenities?limit=100')).body.data;
  const res = await app.request('/rooms/407', { method: 'PUT', token: adminA, body: { amenityIds: all.map((a) => a.amenityId) } });
  assert.equal(res.status, 200);
  assert.equal(res.body.data.amenities.length, all.length);
  const cleared = await app.request('/rooms/407', { method: 'PUT', token: adminA, body: { amenityIds: [] } });
  assert.deepEqual(cleared.body.data.amenities, []);
  assert.deepEqual((await app.request('/rooms/407')).body.data.amenities, []);
});

test('amenityIds must be amenities of the admin\'s own hotel', async () => {
  const other = (await app.request('/hotels/2/amenities?limit=100')).body.data[0].amenityId;
  const put = await app.request('/rooms/407', { method: 'PUT', token: adminA, body: { amenityIds: [other] } });
  assert.equal(put.status, 422);
  assert.equal(put.body.error.details[0].field, 'amenityIds');
  assert.equal((await app.request('/rooms/407', { method: 'PUT', token: adminA, body: { amenityIds: ['x'] } })).status, 422);
  assert.equal((await app.request('/rooms/407', { method: 'PUT', token: adminA, body: { amenityIds: [999999] } })).status, 422);
});

test('a new room can be created with amenities, a bad id creates nothing', async () => {
  const [first] = (await app.request('/hotels/2/amenities?limit=100')).body.data;
  const body = { roomNumber: 'Z1', roomType: 'Single', pricePerHour: 900, capacity: 1 };
  const ok = await app.request('/rooms', { method: 'POST', token: adminB, body: { ...body, amenityIds: [first.amenityId] } });
  assert.equal(ok.status, 201);
  assert.deepEqual(ok.body.data.amenities.map((a) => a.name), [first.name]);
  const bad = await app.request('/rooms', { method: 'POST', token: adminB, body: { ...body, roomNumber: 'Z2', amenityIds: [999999] } });
  assert.equal(bad.status, 422);
  const rooms = (await app.request('/rooms?hotelId=2&limit=50')).body.data;
  assert.equal(rooms.some((r) => r.roomNumber === 'Z2'), false);
});

test('PUT with only amenityIds is a valid update', async () => {
  const res = await app.request('/rooms/406', { method: 'PUT', token: adminA, body: { amenityIds: [] } });
  assert.equal(res.status, 200);
  assert.equal((await app.request('/rooms/406', { method: 'PUT', token: adminA, body: {} })).status, 422);
});
