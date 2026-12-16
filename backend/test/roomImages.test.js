import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { startApp, resetDb, loginAs, SEED_USERS } from './helpers.js';
import { UPLOAD_DIR } from '../src/routes/rooms.js';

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

// Smallest valid-looking files, only the first bytes matter to the check.
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46]);
const PNG = Buffer.from('89504e470d0a1a0a', 'hex');

const upload = (id, token, body, type = 'image/jpeg') =>
  fetch(`${app.baseUrl}/rooms/${id}/images`, {
    method: 'POST',
    headers: { 'Content-Type': type, ...(token ? { 'x-access-token': token } : {}) },
    body,
  }).then(async (r) => ({ status: r.status, body: await r.json() }));

const stored = (url) => path.join(UPLOAD_DIR, path.basename(url));

test('rooms come back with a photo list, the first one is the cover', async () => {
  const room = await app.request('/rooms/405');
  assert.ok(room.body.data.images.length >= 2);
  assert.equal(room.body.data.imageUrl, room.body.data.images[0]);
  const list = await app.request('/rooms?hotelId=1&limit=50');
  assert.ok(list.body.data.every((r) => Array.isArray(r.images) && r.imageUrl));
});

test('admin can reorder and trim the list through PUT /rooms/:id', async () => {
  const before = (await app.request('/rooms/406')).body.data.images;
  const reversed = [...before].reverse();
  const res = await app.request('/rooms/406', { method: 'PUT', token: adminA, body: { images: reversed } });
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.data.images, reversed);
  assert.equal(res.body.data.imageUrl, reversed[0]);
  const cleared = await app.request('/rooms/406', { method: 'PUT', token: adminA, body: { images: [] } });
  assert.equal(cleared.body.data.imageUrl, null);
});

test('images rejects anything that is not a list of links or our paths', async () => {
  const bad = [['javascript:alert(1)'], ['data:image/png;base64,AAAA'], ['/etc/passwd'], 'x', [42],
    Array.from({ length: 9 }, (_, i) => `https://example.com/${i}.jpg`)];
  for (const images of bad) {
    const res = await app.request('/rooms/406', { method: 'PUT', token: adminA, body: { images } });
    assert.equal(res.status, 422, JSON.stringify(images).slice(0, 40));
  }
});

test('admin uploads photos, each one is added and served', async () => {
  const startCount = (await app.request('/rooms/407')).body.data.images.length;
  const first = await upload(407, adminA, JPEG);
  assert.equal(first.status, 200);
  const second = await upload(407, adminA, PNG, 'image/png');
  const images = second.body.data.images;
  assert.equal(images.length, startCount + 2);
  const [a, b] = images.slice(-2);
  assert.match(a, /^\/uploads\/rooms\/room-407-.+\.jpg$/);
  assert.match(b, /\.png$/);
  assert.ok(existsSync(stored(a)));
  const served = await fetch(app.baseUrl + a);
  assert.equal(served.status, 200);
  assert.equal(Buffer.from(await served.arrayBuffer()).length, JPEG.length);
});

test('removing an uploaded photo from the list deletes its file, seeded ones stay', async () => {
  const images = (await app.request('/rooms/407')).body.data.images;
  const uploaded = images.find((u) => u.startsWith('/uploads/'));
  const seeded = images.find((u) => u.startsWith('/rooms/'));
  const res = await app.request('/rooms/407', { method: 'PUT', token: adminA, body: { images: images.filter((u) => u !== uploaded) } });
  assert.equal(res.status, 200);
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(existsSync(stored(uploaded)), false);
  assert.ok(res.body.data.images.includes(seeded));
});

test('a room holds at most 8 photos', async () => {
  const fill = Array.from({ length: 7 }, (_, i) => `https://example.com/${i}.jpg`);
  await app.request('/rooms/409', { method: 'PUT', token: adminA, body: { images: fill } });
  assert.equal((await upload(409, adminA, JPEG)).status, 200); // 8th
  assert.equal((await upload(409, adminA, JPEG)).status, 422); // 9th
});

test('upload checks type, content, role and hotel', async () => {
  assert.equal((await upload(407, adminA, Buffer.from('not an image'))).status, 422);
  assert.equal((await upload(407, adminA, JPEG, 'text/plain')).status, 422);
  assert.equal((await upload(407, adminA, Buffer.alloc(0))).status, 422);
  assert.equal((await upload(407, guest, JPEG)).status, 403);
  assert.equal((await upload(407, null, JPEG)).status, 401);
  assert.equal((await upload(407, adminB, JPEG)).status, 403); // room belongs to hotel 1
  assert.equal((await upload(99999, adminA, JPEG)).status, 404);
});
