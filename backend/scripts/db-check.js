// Sanity-checks the database. Usage: npm run db:check (run db:reset again afterwards)
import { pool } from '../src/config/db.js';

let failed = 0;
const check = async (name, fn) => {
  try { await fn(); console.log(`PASS  ${name}`); }
  catch (e) { failed++; console.log(`FAIL  ${name}: ${e.message}`); }
};
const expectReject = async (sql, params, code) => {
  try { await pool.query(sql, params); }
  catch (e) { if (code && e.code !== code) throw new Error(`wrong error ${e.code}`); return; }
  throw new Error('statement unexpectedly succeeded');
};
const book = (room, guest, s, e) => pool.query(
  `INSERT INTO bookings (hotel_id, room_id, guest_id, start_time, end_time, total_cost)
   VALUES (1, $1, $2, $3, $4, 5481.00) RETURNING booking_id`, [room, guest, s, e]);

await check('seed loaded (2 hotels, 4 users, 3 rooms)', async () => {
  const r = await pool.query(`SELECT (SELECT count(*) FROM hotels) h, (SELECT count(*) FROM users) u, (SELECT count(*) FROM rooms) r`);
  if (r.rows[0].h != 2 || r.rows[0].u != 4 || r.rows[0].r != 3) throw new Error(JSON.stringify(r.rows[0]));
});

await check('CNIC is encrypted at rest but decryptable with the key (TC-21)', async () => {
  const r = await pool.query(`SELECT cnic_encrypted::text raw, pgp_sym_decrypt(cnic_encrypted, 'dev-only-cnic-key') plain FROM users WHERE user_id = 101`);
  if (r.rows[0].plain !== '4210112345674' || r.rows[0].raw.includes('4210112345674')) throw new Error('not encrypted');
});

await check('overlapping booking is rejected (TC-51)', async () => {
  await book(405, 101, '2026-12-01T14:00:00+05:00', '2026-12-01T17:00:00+05:00');
  await expectReject(`INSERT INTO bookings (hotel_id, room_id, guest_id, start_time, end_time, total_cost)
    VALUES (1,405,102,'2026-12-01T16:00:00+05:00','2026-12-01T18:00:00+05:00',100)`, [], '23P01');
});

await check('back-to-back slot is allowed, end is exclusive (TC-52)', async () => {
  await book(405, 102, '2026-12-01T17:00:00+05:00', '2026-12-01T19:00:00+05:00');
});

await check('same slot in a different room is allowed', async () => {
  await book(406, 102, '2026-12-01T14:00:00+05:00', '2026-12-01T17:00:00+05:00');
});

await check('simultaneous requests for one slot: exactly one wins (TC-50)', async () => {
  const s = '2026-12-02T14:00:00+05:00', e = '2026-12-02T17:00:00+05:00';
  const res = await Promise.allSettled([book(405, 101, s, e), book(405, 102, s, e)]);
  const ok = res.filter(r => r.status === 'fulfilled').length;
  if (ok !== 1) throw new Error(`${ok} succeeded`);
});

await check('cancelled booking frees the slot (TC-61)', async () => {
  await pool.query(`UPDATE bookings SET status='Cancelled' WHERE room_id=405 AND start_time='2026-12-01T14:00:00+05:00'`);
  await book(405, 102, '2026-12-01T14:00:00+05:00', '2026-12-01T17:00:00+05:00');
});

await check('end_time must be after start_time', () =>
  expectReject(`INSERT INTO bookings (hotel_id, room_id, guest_id, start_time, end_time, total_cost)
    VALUES (1,405,101,'2026-12-05T18:00:00+05:00','2026-12-05T16:00:00+05:00',1)`, [], '23514'));

await check('booking hotel must match room hotel (FK)', () =>
  expectReject(`INSERT INTO bookings (hotel_id, room_id, guest_id, start_time, end_time, total_cost)
    VALUES (2,405,101,'2026-12-06T10:00:00+05:00','2026-12-06T11:00:00+05:00',1)`, [], '23503'));

await check('Idempotency-Key: same guest+key cannot create twice (TC-56)', async () => {
  await pool.query(`INSERT INTO bookings (hotel_id,room_id,guest_id,start_time,end_time,total_cost,idempotency_key)
    VALUES (1,406,101,'2026-12-07T10:00:00+05:00','2026-12-07T11:00:00+05:00',1,'key-1')`);
  await expectReject(`INSERT INTO bookings (hotel_id,room_id,guest_id,start_time,end_time,total_cost,idempotency_key)
    VALUES (1,406,101,'2026-12-08T10:00:00+05:00','2026-12-08T11:00:00+05:00',1,'key-1')`, [], '23505');
});

await check('duplicate email rejected, case-insensitive (TC-05)', () =>
  expectReject(`INSERT INTO users (name,email,password_hash,phone,role,date_of_birth,cnic_encrypted)
    VALUES ('Dup Guest','AYESHA@example.com','x','03000000000','Guest','2000-01-01', pgp_sym_encrypt('1','k'))`, [], '23505'));

await check('duplicate room number in a hotel rejected (TC-27)', () =>
  expectReject(`INSERT INTO rooms (hotel_id,room_number,room_type,price_per_hour,capacity) VALUES (1,'101A','Single',1000,1)`, [], '23505'));

await check('negative price rejected (TC-26)', () =>
  expectReject(`INSERT INTO rooms (hotel_id,room_number,room_type,price_per_hour,capacity) VALUES (1,'X1','Single',-500,1)`, [], '23514'));

await check('amenity icon outside catalogue rejected (TC-36)', () =>
  expectReject(`INSERT INTO amenities (hotel_id,name,icon_url) VALUES (1,'Gym','https://evil.example/x.svg')`, [], '23514'));

await check('one review per booking, rating 1-5 (TC-75/76)', async () => {
  const { rows } = await book(406, 101, '2026-12-09T10:00:00+05:00', '2026-12-09T11:00:00+05:00');
  const id = rows[0].booking_id;
  await expectReject(`INSERT INTO reviews (booking_id,hotel_id,rating) VALUES ($1,1,6)`, [id], '23514');
  await pool.query(`INSERT INTO reviews (booking_id,hotel_id,rating,comment) VALUES ($1,1,5,'Great')`, [id]);
  await expectReject(`INSERT INTO reviews (booking_id,hotel_id,rating) VALUES ($1,1,4)`, [id], '23505');
});

await check('hotel settings ranges enforced (TC-24)', () =>
  expectReject(`UPDATE hotels SET cancellation_window_hours = 200 WHERE hotel_id = 1`, [], '23514'));

await pool.end();
console.log(failed ? `\n${failed} check(s) FAILED` : '\nAll database checks passed.');
process.exit(failed ? 1 : 0);
