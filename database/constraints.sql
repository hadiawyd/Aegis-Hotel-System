-- Aegis Hotel Management System - integrity constraints and indexes (Team H.A.R.B.)
--
-- Applied after schema.sql and before seed.sql (npm run db:reset), so the seed data is
-- validated by every rule below. Safe to re-run on an existing database: each object is
-- dropped and recreated, inside one transaction.
--
-- Sources: API Reference v3.0.0 (Deliverable 4) section 1.4 "Concurrency and Double-Booking";
-- Test Plan (Deliverable 5) sections 1.3-1.5 and test cases TC-05, TC-27, TC-50 to TC-52,
-- TC-56 and TC-61.

BEGIN;

CREATE EXTENSION IF NOT EXISTS btree_gist;  -- lets a GiST index mix "=" on room_id with "&&" on ranges

-- =====================================================================
-- Bookings: time slots
-- =====================================================================

-- A slot must end strictly after it starts (TC-53; API 422 INVALID_TIME_RANGE).
ALTER TABLE bookings DROP CONSTRAINT IF EXISTS bookings_time_order;
ALTER TABLE bookings ADD CONSTRAINT bookings_time_order
    CHECK (end_time > start_time);

-- Double-booking guard (API 1.4, TC-50/51/52): no two ACTIVE bookings of the same room may
-- overlap. Ranges are half-open [start, end), so back-to-back slots (17:00 end, 17:00 start)
-- are allowed. Cancelled and NoShow bookings release their slot (TC-61).
-- Of two simultaneous inserts for one slot, exactly one commits; the other fails with
-- SQLSTATE 23P01 (exclusion_violation), which the API returns as 409 ROOM_UNAVAILABLE.
-- The GiST index behind this constraint also serves availability searches
-- (GET /rooms with startTime/endTime).
ALTER TABLE bookings DROP CONSTRAINT IF EXISTS bookings_no_overlap;
ALTER TABLE bookings ADD CONSTRAINT bookings_no_overlap EXCLUDE USING gist (
    room_id WITH =,
    tstzrange(start_time, end_time, '[)') WITH &&
) WHERE (status IN ('Confirmed', 'CheckedIn', 'Completed'));

-- cancelledAt / cancelledBy are present only when a booking is Cancelled (API section 6,
-- booking object), and always present when it is.
ALTER TABLE bookings DROP CONSTRAINT IF EXISTS bookings_cancellation_fields;
ALTER TABLE bookings ADD CONSTRAINT bookings_cancellation_fields CHECK (
    (status =  'Cancelled' AND cancelled_at IS NOT NULL AND cancelled_by IS NOT NULL)
 OR (status <> 'Cancelled' AND cancelled_at IS NULL     AND cancelled_by IS NULL AND cancel_reason IS NULL)
);

-- One booking per Idempotency-Key per guest (API 6.2, TC-56).
DROP INDEX IF EXISTS uq_bookings_idempotency;
CREATE UNIQUE INDEX uq_bookings_idempotency ON bookings (guest_id, idempotency_key)
    WHERE idempotency_key IS NOT NULL;

-- Upcoming active bookings of a room: DELETE /rooms/{id} is refused while any exist (API 5.7).
DROP INDEX IF EXISTS idx_bookings_room_upcoming;
CREATE INDEX idx_bookings_room_upcoming ON bookings (room_id, end_time)
    WHERE status IN ('Confirmed', 'CheckedIn');

-- Guest "my bookings" and Admin hotel lists (GET /bookings, newest first; from/to filters).
DROP INDEX IF EXISTS idx_bookings_guest;
CREATE INDEX idx_bookings_guest ON bookings (guest_id, created_at DESC);
DROP INDEX IF EXISTS idx_bookings_hotel;
CREATE INDEX idx_bookings_hotel ON bookings (hotel_id, start_time);

-- =====================================================================
-- Uniqueness (soft-deleted rows are excluded where the API allows reuse, BR-11)
-- =====================================================================

-- Email is unique, case-insensitively (TC-05, 409 EMAIL_ALREADY_EXISTS).
DROP INDEX IF EXISTS uq_users_email;
CREATE UNIQUE INDEX uq_users_email ON users (lower(email));

-- Each hotel has exactly one Admin (Admin 1-to-1 Hotel, Deliverable 3 class diagram).
DROP INDEX IF EXISTS uq_users_one_admin_per_hotel;
CREATE UNIQUE INDEX uq_users_one_admin_per_hotel ON users (hotel_id) WHERE role = 'Admin';

-- Room numbers are unique within a hotel among active rooms (TC-27, 409 ROOM_NUMBER_EXISTS).
DROP INDEX IF EXISTS uq_rooms_number_per_hotel;
CREATE UNIQUE INDEX uq_rooms_number_per_hotel ON rooms (hotel_id, room_number) WHERE is_active;

-- Amenity names are unique within a hotel among active amenities, case-insensitively.
DROP INDEX IF EXISTS uq_amenities_name_per_hotel;
CREATE UNIQUE INDEX uq_amenities_name_per_hotel ON amenities (hotel_id, lower(name)) WHERE is_active;

-- =====================================================================
-- Search and housekeeping indexes
-- =====================================================================

DROP INDEX IF EXISTS idx_hotels_location;
CREATE INDEX idx_hotels_location ON hotels (lower(location)) WHERE is_active;

DROP INDEX IF EXISTS idx_rooms_search;
CREATE INDEX idx_rooms_search ON rooms (hotel_id, room_type, capacity, price_per_hour) WHERE is_active;

DROP INDEX IF EXISTS idx_token_denylist_expiry;
CREATE INDEX idx_token_denylist_expiry ON token_denylist (expires_at);

DROP INDEX IF EXISTS idx_reviews_hotel;
CREATE INDEX idx_reviews_hotel ON reviews (hotel_id, created_at DESC);

COMMIT;
