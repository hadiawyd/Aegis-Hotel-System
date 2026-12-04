-- Baseline seed data (DEV/TEST ONLY). All seeded accounts use password: Password1
--
-- Follows "Test Data and Setup" in the Test Plan (Deliverable 5, section 6):
--   Hotel A  (1) Pearl Continental, Karachi - 5% service, 16% tax, 24 h cancellation window
--   Hotel B  (2) Avari Lahore, Lahore
--   Admin A  admin.a@aegis.pk (user 7, Hotel A)   Admin B  admin.b@aegis.pk (user 8, Hotel B)
--   Guest A  ayesha@example.com (user 101)        Guest B  bilal@example.com (user 102)
--
-- Rooms
--   Hotel A  405  101A  Double  1500/h  cap 2   baseline room; has booking 5042 (TC-30)
--            406  102A  Double  1500/h  cap 2   baseline room; NO bookings, free for every test slot
--            407  103A  Single  1000/h  cap 1   sample (TC-39/40/41 price, capacity, type spread)
--            408  301A  Suite   5000/h  cap 4   sample
--            409  104A  Double  2000/h  cap 2   sample
--            410  105A  Single  1200/h  cap 1   sample, soft-deleted (is_active = FALSE, BR-11)
--   Hotel B  900  201B  Double  1800/h  cap 2   baseline room
--            901  202B  Suite   4500/h  cap 4   sample
--
-- Sample slots (bookings). Times are relative to when the seed is loaded, in Pakistan time
-- (Asia/Karachi), so "upcoming" stays upcoming whenever the database is reset.
--   5042  Guest B  Hotel A  405  day+2 10:00-13:00  Confirmed  Pending  5481.00  (TC-30, TC-59)
--   5038  Guest A  Hotel A  407  1 h ago, 3 h       CheckedIn  Paid     3654.00
--   5030  Guest B  Hotel A  408  day-3 12:00-14:00  Completed  Paid    12180.00  (reviewable)
--   5077  Guest B  Hotel B  900  day+1 10:00-12:00  Confirmed  Pending  4384.80  (TC-58)
--   5011  Guest A  Hotel B  900  day+1 10:00-12:00  Cancelled  Paid     4384.80  same slot as 5077:
--         a cancelled booking does not hold its slot; Paid, so Admin B still has to record the refund.
-- Counts: Guest A 2, Guest B 3 (TC-57); Hotel A 3, Hotel B 2 (TC-58).
-- Room 405 is free tomorrow 14:00-17:00 (TC-49). Fixtures that conflict with this baseline
-- (e.g. 405 booked tomorrow 14-17 for TC-43/51, 15+ rooms for TC-46) are created per test case.
--
-- Prices follow the API oracle: room charge + 5% service + 16% tax on (room + service),
-- e.g. 3 h x 1500 = 4500 + 225 + 756 = 5481.00.
BEGIN;

INSERT INTO hotels (hotel_id, name, location, description, contact_number, policies,
                    cancellation_window_hours, service_charge_percent, tax_percent, rating)
VALUES
 (1, 'Pearl Continental', 'Karachi', '5-star hotel in the heart of the city.', '02135660000',
  'Check-in from 2 PM. No smoking in rooms.', 24, 5.00, 16.00, 4.5),
 (2, 'Avari Lahore', 'Lahore', 'Classic luxury hotel on the Mall.', '04235363030',
  'Check-in from 2 PM. Pets not allowed.', 24, 5.00, 16.00, 4.2);

INSERT INTO users (user_id, name, email, password_hash, phone, role, hotel_id, must_change_password)
VALUES
 (7, 'Admin Hotel A', 'admin.a@aegis.pk', '$2a$10$bnj4fo3JwpG4tb4c.zEAu.PsNZUi2S1s4BtV8.MQg9uYV7jog7ELq', '03001110001', 'Admin', 1, FALSE),
 (8, 'Admin Hotel B', 'admin.b@aegis.pk', '$2a$10$bnj4fo3JwpG4tb4c.zEAu.PsNZUi2S1s4BtV8.MQg9uYV7jog7ELq', '03001110002', 'Admin', 2, FALSE);

INSERT INTO users (user_id, name, email, password_hash, phone, role, date_of_birth, cnic_encrypted)
VALUES
 (101, 'Ayesha Khan', 'ayesha@example.com', '$2a$10$bnj4fo3JwpG4tb4c.zEAu.PsNZUi2S1s4BtV8.MQg9uYV7jog7ELq',
  '03001234567', 'Guest', '2000-04-12', pgp_sym_encrypt('4210112345674', 'dev-only-cnic-key')),
 (102, 'Bilal Ahmed', 'bilal@example.com', '$2a$10$bnj4fo3JwpG4tb4c.zEAu.PsNZUi2S1s4BtV8.MQg9uYV7jog7ELq',
  '03211234567', 'Guest', '1998-09-30', pgp_sym_encrypt('3520209876543', 'dev-only-cnic-key'));

INSERT INTO rooms (room_id, hotel_id, room_number, room_type, price_per_hour, capacity, description, is_active)
VALUES
 (405, 1, '101A', 'Double', 1500.00, 2, 'Sea-facing double room.',               TRUE),
 (406, 1, '102A', 'Double', 1500.00, 2, 'Garden-facing double room.',            TRUE),
 (407, 1, '103A', 'Single', 1000.00, 1, 'Compact single room for solo stays.',   TRUE),
 (408, 1, '301A', 'Suite',  5000.00, 4, 'Family suite with a separate lounge.',  TRUE),
 (409, 1, '104A', 'Double', 2000.00, 2, 'Deluxe double room with a city view.',  TRUE),
 (410, 1, '105A', 'Single', 1200.00, 1, 'Closed for renovation (soft-deleted).', FALSE),
 (900, 2, '201B', 'Double', 1800.00, 2, 'City-view double room.',                TRUE),
 (901, 2, '202B', 'Suite',  4500.00, 4, 'Suite overlooking the Mall.',           TRUE);

INSERT INTO amenities (hotel_id, name, description, icon_url) VALUES
 (1, 'Free Wi-Fi',    'High-speed Wi-Fi in all rooms.',  'https://api.aegis.pk/assets/icons/wifi.svg'),
 (1, 'Swimming Pool', 'Outdoor pool open 8 AM - 10 PM.', 'https://api.aegis.pk/assets/icons/pool.svg'),
 (1, 'Parking',       'Free secure parking.',            'https://api.aegis.pk/assets/icons/parking.svg'),
 (2, 'Free Wi-Fi',    'High-speed Wi-Fi in all rooms.',  'https://api.aegis.pk/assets/icons/wifi.svg');

-- slot(d, h): today + d days at hour h, Pakistan time.
CREATE OR REPLACE FUNCTION pg_temp.slot(day_offset integer, hour_of_day integer) RETURNS timestamptz
LANGUAGE sql STABLE AS $$
  SELECT (date_trunc('day', now() AT TIME ZONE 'Asia/Karachi')
          + make_interval(days => day_offset, hours => hour_of_day)) AT TIME ZONE 'Asia/Karachi'
$$;

INSERT INTO bookings (booking_id, hotel_id, room_id, guest_id, start_time, end_time,
                      status, payment_status, total_cost, payment_note,
                      cancel_reason, cancelled_at, cancelled_by, created_at)
VALUES
 (5042, 1, 405, 102, pg_temp.slot(2, 10), pg_temp.slot(2, 13),
  'Confirmed', 'Pending',  5481.00, NULL, NULL, NULL, NULL, now() - interval '1 day'),
 (5038, 1, 407, 101, date_trunc('hour', now()) - interval '1 hour', date_trunc('hour', now()) + interval '2 hours',
  'CheckedIn', 'Paid',     3654.00, 'Cash, receipt R-1001', NULL, NULL, NULL, now() - interval '2 days'),
 (5030, 1, 408, 102, pg_temp.slot(-3, 12), pg_temp.slot(-3, 14),
  'Completed', 'Paid',    12180.00, 'Cash, receipt R-0997', NULL, NULL, NULL, now() - interval '6 days'),
 (5077, 2, 900, 102, pg_temp.slot(1, 10), pg_temp.slot(1, 12),
  'Confirmed', 'Pending',  4384.80, NULL, NULL, NULL, NULL, now() - interval '2 hours'),
 (5011, 2, 900, 101, pg_temp.slot(1, 10), pg_temp.slot(1, 12),
  'Cancelled', 'Paid',     4384.80, 'Cash, receipt R-0990', 'Guest asked to cancel by phone.',
  now() - interval '1 day', 8, now() - interval '3 days');

SELECT setval(pg_get_serial_sequence('hotels',   'hotel_id'),   (SELECT max(hotel_id)   FROM hotels));
SELECT setval(pg_get_serial_sequence('users',    'user_id'),    (SELECT max(user_id)    FROM users));
SELECT setval(pg_get_serial_sequence('rooms',    'room_id'),    (SELECT max(room_id)    FROM rooms));
SELECT setval(pg_get_serial_sequence('bookings', 'booking_id'), (SELECT greatest(5000, max(booking_id)) FROM bookings));

COMMIT;
