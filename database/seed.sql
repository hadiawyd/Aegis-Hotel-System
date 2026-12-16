-- Seed data (DEV/TEST ONLY). All seeded accounts use password: Password1
--
-- Follows "Test Data and Setup" in the Test Plan (Deliverable 5, section 6), plus extra
-- guests, amenities, bookings and reviews so every screen has something to show:
--   Hotel A  (1) Pearl Continental, Karachi - 5% service, 16% tax, 24 h cancellation window
--   Hotel B  (2) Avari Lahore, Lahore
--   Admin A  admin.a@aegis.pk (user 7, Hotel A)   Admin B  admin.b@aegis.pk (user 8, Hotel B)
--   Guests   ayesha@example.com (101)  bilal@example.com (102)  sara@example.com (103)  usman@example.com (104)
--
-- Rooms (price per hour, capacity). Room 406 is the baseline room with NO bookings.
--   Hotel A  405 101A Double 1500/2   406 102A Double 1500/2   407 103A Single 1000/1
--            408 301A Suite  5000/4   409 104A Double 2000/2   410 105A Single 1200/1 (soft-deleted)
--   Hotel B  900 201B Double 1800/2   901 202B Suite  4500/4
-- Cheaper rooms have fewer amenities (see room_amenities below).
--
-- Original fixtures: 5042 (Guest B, 405, day+2 10-13, Confirmed, 5481.00), 5038 (Guest A, 407,
-- in progress, CheckedIn), 5030 (Guest B, 408, day-3, Completed, reviewable), 5077 (Guest B, 900,
-- day+1, Confirmed), 5011 (Guest A, 900, same slot, Cancelled and Paid so the refund is still open).
-- Room 405 is free tomorrow 14:00-17:00 (TC-49).
--
-- What the admins can do with the extra bookings (times are relative to when the seed loads):
--   Check in        Confirmed bookings, including ones that already started
--   No-show         Confirmed bookings whose start has passed: 5110, 5111 (Pearl), 5207 (Avari)
--   Complete        the CheckedIn ones: 5038 (Pearl), 5205 (Avari)
--   Record payment  any Pending one, e.g. completed 5107
--   Record refund   cancelled but paid: 5112 (Pearl), 5011 (Avari)
--   Cancel          any future Confirmed booking (an admin has to give a reason)
--   Reviews         Pearl has 3, Avari has 2; Bilal can still review 5030 and 5107, Ayesha 5206
--
-- Times are in Pakistan time (Asia/Karachi), so "upcoming" stays upcoming whenever the database
-- is reset. Prices follow the API oracle: room charge + 5% service + 16% tax on (room + service),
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
  '03211234567', 'Guest', '1998-09-30', pgp_sym_encrypt('3520209876543', 'dev-only-cnic-key')),
 (103, 'Sara Malik', 'sara@example.com', '$2a$10$bnj4fo3JwpG4tb4c.zEAu.PsNZUi2S1s4BtV8.MQg9uYV7jog7ELq',
  '03339876543', 'Guest', '1995-02-18', pgp_sym_encrypt('3520112223334', 'dev-only-cnic-key')),
 (104, 'Usman Tariq', 'usman@example.com', '$2a$10$bnj4fo3JwpG4tb4c.zEAu.PsNZUi2S1s4BtV8.MQg9uYV7jog7ELq',
  '03451234567', 'Guest', '1992-11-05', pgp_sym_encrypt('4220155566677', 'dev-only-cnic-key'));

INSERT INTO rooms (room_id, hotel_id, room_number, room_type, price_per_hour, capacity, description, image_urls, is_active)
VALUES
 (405, 1, '101A', 'Double', 1500.00, 2, 'Sea-facing double room.',               ARRAY['/rooms/pk-pearl-king-1.jpg', '/rooms/pk-pearl-king-3.jpg', '/rooms/pk-pearl-king-4.jpg', '/rooms/pk-pearl-king-2.jpg'], TRUE),
 (406, 1, '102A', 'Double', 1500.00, 2, 'Garden-facing double room.',            ARRAY['/rooms/pk-deluxe-queen-4.jpg', '/rooms/pk-deluxe-queen-3.jpg', '/rooms/pk-deluxe-queen-1.jpg', '/rooms/pk-deluxe-queen-2.jpg'], TRUE),
 (407, 1, '103A', 'Single', 1000.00, 1, 'Compact single room for solo stays.',   ARRAY['/rooms/pk-pearl-queen-2.jpg', '/rooms/pk-pearl-queen-3.jpg', '/rooms/pk-pearl-queen-1.jpg'], TRUE),
 (408, 1, '301A', 'Suite',  5000.00, 4, 'Family suite with a separate lounge.',  ARRAY['/rooms/pk-executive-suite-3.jpg', '/rooms/pk-executive-suite-4.jpg', '/rooms/pk-executive-suite-5.jpg', '/rooms/pk-executive-suite-7.jpg', '/rooms/pk-executive-suite-2.jpg', '/rooms/pk-executive-suite-1.jpg', '/rooms/pk-executive-suite-6.jpg', '/rooms/pk-executive-suite-8.jpg'], TRUE),
 (409, 1, '104A', 'Double', 2000.00, 2, 'Deluxe double room with a city view.',  ARRAY['/rooms/pk-executive-king-1.jpg', '/rooms/pk-executive-king-2.jpg', '/rooms/pk-executive-king-3.jpg'], TRUE),
 (410, 1, '105A', 'Single', 1200.00, 1, 'Closed for renovation (soft-deleted).', '{}', FALSE),
 (900, 2, '201B', 'Double', 1800.00, 2, 'City-view double room.',                ARRAY['/rooms/avari-double-1.jpg', '/rooms/avari-double-2.jpg', '/rooms/avari-double-3.jpg'], TRUE),
 (901, 2, '202B', 'Suite',  4500.00, 4, 'Suite overlooking the Mall.',           ARRAY['/rooms/avari-suite-1.jpg', '/rooms/avari-suite-2.jpg', '/rooms/avari-suite-3.jpg', '/rooms/avari-suite-4.jpg'], TRUE);

INSERT INTO amenities (hotel_id, name, description, icon_url, is_active) VALUES
 (1, 'Free Wi-Fi',    'High-speed Wi-Fi in all rooms.',  'https://api.aegis.pk/assets/icons/wifi.svg', TRUE),
 (1, 'Swimming Pool', 'Outdoor pool open 8 AM - 10 PM.', 'https://api.aegis.pk/assets/icons/pool.svg', TRUE),
 (1, 'Parking',       'Free secure parking.',            'https://api.aegis.pk/assets/icons/parking.svg', TRUE),
 (2, 'Free Wi-Fi',    'High-speed Wi-Fi in all rooms.',  'https://api.aegis.pk/assets/icons/wifi.svg', TRUE),
 (1, 'Gym',                'Fully equipped gym, open 6 AM - 11 PM.',      'https://api.aegis.pk/assets/icons/gym.svg', TRUE),
 (1, 'Restaurant',         'All-day dining and room service.',            'https://api.aegis.pk/assets/icons/restaurant.svg', TRUE),
 (1, 'Air Conditioning',   'Individual climate control in every room.',   'https://api.aegis.pk/assets/icons/ac.svg', TRUE),
 (1, 'Breakfast Included', 'Buffet breakfast from 7 to 10:30 AM.',        'https://api.aegis.pk/assets/icons/breakfast.svg', TRUE),
 (1, 'Spa & Wellness',     'Massage and steam room, by appointment.',     'https://api.aegis.pk/assets/icons/spa.svg', TRUE),
 (1, 'Shuttle Service',    'Airport pick-up (paused for now).',           'https://api.aegis.pk/assets/icons/shuttle.svg', FALSE),
 (2, 'Swimming Pool',      'Outdoor pool open 8 AM - 10 PM.',             'https://api.aegis.pk/assets/icons/pool.svg', TRUE),
 (2, 'Parking',            'Free secure parking.',                        'https://api.aegis.pk/assets/icons/parking.svg', TRUE),
 (2, 'Gym',                'Gym open 6 AM - 11 PM.',                      'https://api.aegis.pk/assets/icons/gym.svg', TRUE),
 (2, 'Restaurant',         'Traditional Lahori dining.',                  'https://api.aegis.pk/assets/icons/restaurant.svg', TRUE),
 (2, 'Air Conditioning',   'Individual climate control in every room.',   'https://api.aegis.pk/assets/icons/ac.svg', TRUE),
 (2, 'Spa & Wellness',     'Massage and steam room, by appointment.',     'https://api.aegis.pk/assets/icons/spa.svg', TRUE);

-- Which amenities each room offers, by price per hour, so a cheap room has few and a suite has them all.
--   every room      Wi-Fi, Air Conditioning
--   1500/h and up   Parking (Pearl), Breakfast
--   1800/h and up   Gym, Restaurant
--   2000/h and up   Swimming Pool (Pearl)        3000/h and up   Swimming Pool (Avari), Spa & Wellness
-- Avari rooms all have Parking. The switched-off Shuttle Service is left out.
INSERT INTO room_amenities (room_id, amenity_id)
SELECT r.room_id, a.amenity_id
FROM rooms r JOIN amenities a ON a.hotel_id = r.hotel_id AND a.is_active
WHERE r.is_active
  AND (   a.name IN ('Free Wi-Fi', 'Air Conditioning')
       OR (a.name = 'Parking'            AND (a.hotel_id = 2 OR r.price_per_hour >= 1500))
       OR (a.name = 'Breakfast Included' AND r.price_per_hour >= 1500)
       OR (a.name IN ('Gym', 'Restaurant') AND r.price_per_hour >= 1800)
       OR (a.name = 'Swimming Pool'      AND r.price_per_hour >= CASE a.hotel_id WHEN 1 THEN 2000 ELSE 3000 END)
       OR (a.name = 'Spa & Wellness'     AND r.price_per_hour >= 3000))
ON CONFLICT DO NOTHING;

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

-- total_cost follows the usual rule: room charge + 5% service, then 16% tax on both.
INSERT INTO bookings (booking_id, hotel_id, room_id, guest_id, start_time, end_time, status, payment_status,
                      total_cost, payment_note, cancel_reason, cancelled_at, cancelled_by, created_at)
SELECT v.booking_id, r.hotel_id, v.room_id, v.guest_id, v.start_time, v.end_time, v.status::booking_status,
       v.payment::payment_status,
       round(r.price_per_hour * extract(epoch FROM (v.end_time - v.start_time)) / 3600 * 1.05 * 1.16, 2),
       v.note, v.reason, v.cancelled_at, v.cancelled_by, v.created_at
FROM (VALUES
 -- Pearl Continental (hotel 1)
 (5101, 409, 103, pg_temp.slot(3, 14),  pg_temp.slot(3, 18),  'Confirmed', 'Pending', NULL::text, NULL::text, NULL::timestamptz, NULL::int, now() - interval '5 hours'),
 (5102, 409, 104, pg_temp.slot(5, 12),  pg_temp.slot(5, 15),  'Confirmed', 'Pending', NULL, NULL, NULL, NULL, now() - interval '1 day'),
 (5103, 407, 102, pg_temp.slot(1, 10),  pg_temp.slot(1, 12),  'Confirmed', 'Pending', NULL, NULL, NULL, NULL, now() - interval '3 hours'),
 (5113, 408, 102, pg_temp.slot(7, 14),  pg_temp.slot(7, 20),  'Confirmed', 'Pending', NULL, NULL, NULL, NULL, now() - interval '2 days'),
 (5110, 409, 104, date_trunc('hour', now()) - interval '3 hours', date_trunc('hour', now()) - interval '1 hour', 'Confirmed', 'Pending', NULL, NULL, NULL, NULL, now() - interval '2 days'),
 (5111, 408, 101, date_trunc('hour', now()) - interval '2 hours', date_trunc('hour', now()) + interval '1 hour', 'Confirmed', 'Pending', NULL, NULL, NULL, NULL, now() - interval '1 day'),
 (5104, 408, 103, pg_temp.slot(-10, 12), pg_temp.slot(-10, 16), 'Completed', 'Paid', 'Cash, receipt R-0950', NULL, NULL, NULL, now() - interval '12 days'),
 (5105, 405, 104, pg_temp.slot(-7, 10),  pg_temp.slot(-7, 13),  'Completed', 'Paid', 'Card, receipt R-0961', NULL, NULL, NULL, now() - interval '9 days'),
 (5106, 409, 101, pg_temp.slot(-5, 14),  pg_temp.slot(-5, 17),  'Completed', 'Paid', 'Cash, receipt R-0974', NULL, NULL, NULL, now() - interval '7 days'),
 (5107, 409, 102, pg_temp.slot(-2, 10),  pg_temp.slot(-2, 14),  'Completed', 'Pending', NULL, NULL, NULL, NULL, now() - interval '4 days'),
 (5108, 407, 104, pg_temp.slot(-4, 12),  pg_temp.slot(-4, 14),  'NoShow', 'Pending', NULL, NULL, NULL, NULL, now() - interval '6 days'),
 (5109, 405, 103, pg_temp.slot(4, 10),   pg_temp.slot(4, 12),   'Cancelled', 'Pending', NULL, 'Change of plans.', now() - interval '6 hours', 103, now() - interval '2 days'),
 (5112, 407, 103, pg_temp.slot(6, 10),   pg_temp.slot(6, 12),   'Cancelled', 'Paid', 'Cash, receipt R-0999', 'Guest called to cancel, refund owed.', now() - interval '1 day', 7, now() - interval '3 days'),
 -- Avari Lahore (hotel 2)
 (5201, 901, 101, pg_temp.slot(2, 14),  pg_temp.slot(2, 18),  'Confirmed', 'Pending', NULL, NULL, NULL, NULL, now() - interval '4 hours'),
 (5204, 900, 104, pg_temp.slot(4, 10),  pg_temp.slot(4, 14),  'Confirmed', 'Pending', NULL, NULL, NULL, NULL, now() - interval '1 day'),
 (5207, 900, 103, date_trunc('hour', now()) - interval '4 hours', date_trunc('hour', now()) - interval '2 hours', 'Confirmed', 'Pending', NULL, NULL, NULL, NULL, now() - interval '2 days'),
 (5205, 901, 104, date_trunc('hour', now()) - interval '2 hours', date_trunc('hour', now()) + interval '2 hours', 'CheckedIn', 'Paid', 'Cash, receipt R-1002', NULL, NULL, NULL, now() - interval '2 days'),
 (5202, 900, 103, pg_temp.slot(-6, 10),  pg_temp.slot(-6, 13),  'Completed', 'Paid', 'Cash, receipt R-0911', NULL, NULL, NULL, now() - interval '8 days'),
 (5203, 901, 102, pg_temp.slot(-9, 12),  pg_temp.slot(-9, 15),  'Completed', 'Paid', 'Card, receipt R-0902', NULL, NULL, NULL, now() - interval '11 days'),
 (5206, 900, 101, pg_temp.slot(-3, 12),  pg_temp.slot(-3, 15),  'Completed', 'Paid', 'Cash, receipt R-0920', NULL, NULL, NULL, now() - interval '5 days')
) AS v(booking_id, room_id, guest_id, start_time, end_time, status, payment, note, reason, cancelled_at, cancelled_by, created_at)
JOIN rooms r ON r.room_id = v.room_id;

INSERT INTO reviews (booking_id, hotel_id, rating, comment, created_at) VALUES
 (5104, 1, 5, 'Spotless suite, and the separate lounge was perfect for the family.', now() - interval '9 days'),
 (5105, 1, 4, 'Comfortable and quiet. Wi-Fi was quick, breakfast could start earlier.', now() - interval '6 days'),
 (5106, 1, 3, 'Room was lovely but check-in took a while.', now() - interval '4 days'),
 (5202, 2, 5, 'Great location on the Mall and very helpful staff.', now() - interval '5 days'),
 (5203, 2, 4, 'The suite was spacious. Parking was easy.', now() - interval '8 days');

SELECT setval(pg_get_serial_sequence('hotels',   'hotel_id'),   (SELECT max(hotel_id)   FROM hotels));
SELECT setval(pg_get_serial_sequence('users',    'user_id'),    (SELECT max(user_id)    FROM users));
SELECT setval(pg_get_serial_sequence('rooms',    'room_id'),    (SELECT max(room_id)    FROM rooms));
SELECT setval(pg_get_serial_sequence('bookings', 'booking_id'), (SELECT greatest(5000, max(booking_id)) FROM bookings));
SELECT setval(pg_get_serial_sequence('reviews',  'review_id'),  (SELECT greatest(1, max(review_id)) FROM reviews));

COMMIT;
