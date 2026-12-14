// Sanity checks for the database. Usage: npm run db:check (run db:reset again afterwards)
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

await check('seed loaded (2 hotels, 6 users, 8 rooms incl. 1 inactive, 25 bookings)', async () => {
  const r = await pool.query(`SELECT (SELECT count(*) FROM hotels) h, (SELECT count(*) FROM users) u,
    (SELECT count(*) FROM rooms) r, (SELECT count(*) FROM rooms WHERE NOT is_active) ri, (SELECT count(*) FROM bookings) b`);
  const x = r.rows[0];
  if (x.h != 2 || x.u != 6 || x.r != 8 || x.ri != 1 || x.b != 25) throw new Error(JSON.stringify(x));
});

await check('seed matches the test plan fixtures (TC-30, TC-41, TC-57, TC-58, TC-59)', async () => {
  const q = async (sql) => (await pool.query(sql)).rows[0];
  const c = await q(`SELECT
    count(*) FILTER (WHERE guest_id = 101) ga, count(*) FILTER (WHERE guest_id = 102) gb,
    count(*) FILTER (WHERE hotel_id = 1)   ha, count(*) FILTER (WHERE hotel_id = 2)   hb FROM bookings`);
  if (c.ga != 6 || c.gb != 7 || c.ha != 16 || c.hb != 9) throw new Error(`counts ${JSON.stringify(c)}`);
  const b5042 = await q(`SELECT guest_id, room_id, total_cost::text FROM bookings WHERE booking_id = 5042`);
  if (b5042?.guest_id !== 102 || b5042.room_id !== 405 || b5042.total_cost !== '5481.00') throw new Error(`5042 ${JSON.stringify(b5042)}`);
  const free406 = await q(`SELECT count(*) n FROM bookings WHERE room_id = 406`);
  if (free406.n != 0) throw new Error('room 406 must have no bookings');
  const types = await q(`SELECT count(DISTINCT room_type) n FROM rooms WHERE is_active`);
  if (types.n != 3) throw new Error('need active Single, Double and Suite rooms');
});

await check('seeded slots are relative to now: 5038 in progress, 5042/5077 upcoming, 5030 past', async () => {
  const { rows } = await pool.query(`SELECT booking_id,
    start_time <= now() AND end_time > now() AS now_, start_time > now() AS future, end_time < now() AS past
    FROM bookings WHERE booking_id IN (5030, 5038, 5042, 5077) ORDER BY booking_id`);
  const by = Object.fromEntries(rows.map((r) => [r.booking_id, r]));
  if (!by[5038].now_ || !by[5042].future || !by[5077].future || !by[5030].past) throw new Error(JSON.stringify(rows));
});

await check('seeded totals follow the price oracle (room + 5% service + 16% tax)', async () => {
  const { rows } = await pool.query(`SELECT b.booking_id, b.total_cost::numeric total,
      round(round(r.price_per_hour * extract(epoch FROM b.end_time - b.start_time) / 3600, 2)
            * (1 + h.service_charge_percent / 100) * (1 + h.tax_percent / 100), 2) expected
    FROM bookings b JOIN rooms r USING (room_id) JOIN hotels h ON h.hotel_id = b.hotel_id`);
  const bad = rows.filter((r) => Number(r.total) !== Number(r.expected));
  if (bad.length) throw new Error(JSON.stringify(bad));
});

await check('constraints.sql defines the overlap exclusion and is safe to re-run', async () => {
  const { readFileSync } = await import('node:fs');
  const sql = readFileSync(new URL('../../database/constraints.sql', import.meta.url), 'utf8');
  await pool.query(sql);
  await pool.query(sql);
  const r = await pool.query(`SELECT count(*) n FROM pg_constraint WHERE conname = 'bookings_no_overlap' AND contype = 'x'`);
  if (r.rows[0].n != 1) throw new Error('bookings_no_overlap missing');
});

await check('CNIC is encrypted at rest but decryptable with the key (TC-21)', async () => {
  const r = await pool.query(`SELECT cnic_encrypted::text raw, pgp_sym_decrypt(cnic_encrypted, 'dev-only-cnic-key') plain FROM users WHERE user_id = 101`);
  if (r.rows[0].plain !== '4210112345674' || r.rows[0].raw.includes('4210112345674')) throw new Error('not encrypted');
});

await check('overlapping booking is rejected (TC-51)', async () => {
  await book(405, 101, '2030-01-01T14:00:00+05:00', '2030-01-01T17:00:00+05:00');
  await expectReject(`INSERT INTO bookings (hotel_id, room_id, guest_id, start_time, end_time, total_cost)
    VALUES (1,405,102,'2030-01-01T16:00:00+05:00','2030-01-01T18:00:00+05:00',100)`, [], '23P01');
});

await check('back-to-back slot is allowed, end is exclusive (TC-52)', async () => {
  await book(405, 102, '2030-01-01T17:00:00+05:00', '2030-01-01T19:00:00+05:00');
});

await check('same slot in a different room is allowed', async () => {
  await book(406, 102, '2030-01-01T14:00:00+05:00', '2030-01-01T17:00:00+05:00');
});

await check('simultaneous requests for one slot: exactly one wins (TC-50)', async () => {
  const s = '2030-01-02T14:00:00+05:00', e = '2030-01-02T17:00:00+05:00';
  const res = await Promise.allSettled([book(405, 101, s, e), book(405, 102, s, e)]);
  const ok = res.filter(r => r.status === 'fulfilled').length;
  if (ok !== 1) throw new Error(`${ok} succeeded`);
});

await check('cancelled booking frees the slot (TC-61)', async () => {
  await pool.query(`UPDATE bookings SET status='Cancelled', cancelled_at=now(), cancelled_by=101
    WHERE room_id=405 AND start_time='2030-01-01T14:00:00+05:00'`);
  await book(405, 102, '2030-01-01T14:00:00+05:00', '2030-01-01T17:00:00+05:00');
});

await check('CheckedIn booking also blocks its slot', async () => {
  const { rows } = await book(406, 101, '2030-01-03T10:00:00+05:00', '2030-01-03T12:00:00+05:00');
  await pool.query(`UPDATE bookings SET status='CheckedIn' WHERE booking_id=$1`, [rows[0].booking_id]);
  await expectReject(`INSERT INTO bookings (hotel_id, room_id, guest_id, start_time, end_time, total_cost)
    VALUES (1,406,102,'2030-01-03T11:00:00+05:00','2030-01-03T13:00:00+05:00',1)`, [], '23P01');
});

await check('NoShow booking releases its slot', async () => {
  const { rows } = await book(406, 101, '2030-01-04T10:00:00+05:00', '2030-01-04T12:00:00+05:00');
  await pool.query(`UPDATE bookings SET status='NoShow' WHERE booking_id=$1`, [rows[0].booking_id]);
  await book(406, 102, '2030-01-04T10:00:00+05:00', '2030-01-04T12:00:00+05:00');
});

await check('reactivating a cancelled booking into a taken slot is rejected', async () => {
  // Seeded 5011 is Cancelled on the same slot as active 5077.
  await expectReject(`UPDATE bookings SET status='Confirmed', cancelled_at=NULL, cancelled_by=NULL, cancel_reason=NULL
    WHERE booking_id = 5011`, [], '23P01');
});

await check('cancellation fields must match status', async () => {
  await expectReject(`UPDATE bookings SET status='Cancelled' WHERE booking_id = 5042`, [], '23514');
  await expectReject(`UPDATE bookings SET cancelled_at = now(), cancelled_by = 7 WHERE booking_id = 5042`, [], '23514');
});

await check('end_time must be after start_time', () =>
  expectReject(`INSERT INTO bookings (hotel_id, room_id, guest_id, start_time, end_time, total_cost)
    VALUES (1,405,101,'2030-01-05T18:00:00+05:00','2030-01-05T16:00:00+05:00',1)`, [], '23514'));

await check('booking hotel must match room hotel (FK)', () =>
  expectReject(`INSERT INTO bookings (hotel_id, room_id, guest_id, start_time, end_time, total_cost)
    VALUES (2,405,101,'2030-01-06T10:00:00+05:00','2030-01-06T11:00:00+05:00',1)`, [], '23503'));

await check('Idempotency-Key: same guest+key cannot create twice (TC-56)', async () => {
  await pool.query(`INSERT INTO bookings (hotel_id,room_id,guest_id,start_time,end_time,total_cost,idempotency_key)
    VALUES (1,406,101,'2030-01-07T10:00:00+05:00','2030-01-07T11:00:00+05:00',1,'key-1')`);
  await expectReject(`INSERT INTO bookings (hotel_id,room_id,guest_id,start_time,end_time,total_cost,idempotency_key)
    VALUES (1,406,101,'2030-01-08T10:00:00+05:00','2030-01-08T11:00:00+05:00',1,'key-1')`, [], '23505');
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
  const { rows } = await book(406, 101, '2030-01-09T10:00:00+05:00', '2030-01-09T11:00:00+05:00');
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
