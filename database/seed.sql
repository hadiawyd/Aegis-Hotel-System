-- Baseline seed data (DEV/TEST ONLY). All seeded accounts use password: Password1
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

INSERT INTO rooms (room_id, hotel_id, room_number, room_type, price_per_hour, capacity, description)
VALUES
 (405, 1, '101A', 'Double', 1500.00, 2, 'Sea-facing double room.'),
 (406, 1, '102A', 'Double', 1500.00, 2, 'Garden-facing double room.'),
 (900, 2, '201B', 'Double', 1800.00, 2, 'City-view double room.');

INSERT INTO amenities (hotel_id, name, description, icon_url) VALUES
 (1, 'Free Wi-Fi',    'High-speed Wi-Fi in all rooms.',  'https://api.aegis.pk/assets/icons/wifi.svg'),
 (1, 'Swimming Pool', 'Outdoor pool open 8 AM - 10 PM.', 'https://api.aegis.pk/assets/icons/pool.svg'),
 (1, 'Parking',       'Free secure parking.',            'https://api.aegis.pk/assets/icons/parking.svg'),
 (2, 'Free Wi-Fi',    'High-speed Wi-Fi in all rooms.',  'https://api.aegis.pk/assets/icons/wifi.svg');

SELECT setval(pg_get_serial_sequence('hotels', 'hotel_id'),  (SELECT max(hotel_id)  FROM hotels));
SELECT setval(pg_get_serial_sequence('users',  'user_id'),   (SELECT max(user_id)   FROM users));
SELECT setval(pg_get_serial_sequence('rooms',  'room_id'),   (SELECT max(room_id)   FROM rooms));
SELECT setval(pg_get_serial_sequence('bookings', 'booking_id'), 5000);

COMMIT;
