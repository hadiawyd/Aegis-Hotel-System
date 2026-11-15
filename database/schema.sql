-- Aegis Hotel Management System - PostgreSQL schema (Team H.A.R.B.), API contract v3.0.0

CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

DROP TABLE IF EXISTS reviews, bookings, amenities, rooms, token_denylist, users, hotels CASCADE;
DROP TYPE  IF EXISTS user_role, booking_status, payment_status, room_type CASCADE;

CREATE TYPE user_role      AS ENUM ('Guest', 'Admin');
CREATE TYPE room_type      AS ENUM ('Single', 'Double', 'Suite');
CREATE TYPE booking_status AS ENUM ('Confirmed', 'CheckedIn', 'Completed', 'NoShow', 'Cancelled');
CREATE TYPE payment_status AS ENUM ('Pending', 'Paid', 'Refunded');

CREATE TABLE hotels (
    hotel_id                   SERIAL PRIMARY KEY,
    name                       VARCHAR(150)  NOT NULL,
    location                   VARCHAR(100)  NOT NULL,
    description                TEXT,
    contact_number             VARCHAR(20),
    policies                   TEXT,
    cancellation_window_hours  INTEGER       NOT NULL DEFAULT 24
                               CHECK (cancellation_window_hours BETWEEN 0 AND 168),
    service_charge_percent     NUMERIC(10,2) NOT NULL DEFAULT 0
                               CHECK (service_charge_percent BETWEEN 0 AND 100),
    tax_percent                NUMERIC(10,2) NOT NULL DEFAULT 0
                               CHECK (tax_percent BETWEEN 0 AND 100),
    rating                     NUMERIC(2,1)  CHECK (rating BETWEEN 0 AND 5),
    is_active                  BOOLEAN       NOT NULL DEFAULT TRUE,
    created_at                 TIMESTAMPTZ   NOT NULL DEFAULT now()
);
CREATE INDEX idx_hotels_location ON hotels (lower(location)) WHERE is_active;

CREATE TABLE users (
    user_id              SERIAL PRIMARY KEY,
    name                 VARCHAR(100) NOT NULL CHECK (char_length(name) >= 2),
    email                VARCHAR(254) NOT NULL,
    password_hash        VARCHAR(100) NOT NULL,
    phone                VARCHAR(20)  NOT NULL,
    role                 user_role    NOT NULL,
    date_of_birth        DATE,
    cnic_encrypted       BYTEA,
    hotel_id             INTEGER REFERENCES hotels(hotel_id),
    must_change_password BOOLEAN      NOT NULL DEFAULT FALSE,
    created_at           TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT users_guest_fields CHECK (
        role <> 'Guest' OR (date_of_birth IS NOT NULL AND cnic_encrypted IS NOT NULL AND hotel_id IS NULL)),
    CONSTRAINT users_admin_fields CHECK (
        role <> 'Admin' OR hotel_id IS NOT NULL)
);
CREATE UNIQUE INDEX uq_users_email ON users (lower(email));
CREATE UNIQUE INDEX uq_users_one_admin_per_hotel ON users (hotel_id) WHERE role = 'Admin';

CREATE TABLE token_denylist (
    token_hash  CHAR(64)    PRIMARY KEY,
    expires_at  TIMESTAMPTZ NOT NULL
);
CREATE INDEX idx_token_denylist_expiry ON token_denylist (expires_at);

CREATE TABLE rooms (
    room_id         SERIAL PRIMARY KEY,
    hotel_id        INTEGER       NOT NULL REFERENCES hotels(hotel_id),
    room_number     VARCHAR(20)   NOT NULL,
    room_type       room_type     NOT NULL,
    price_per_hour  NUMERIC(10,2) NOT NULL CHECK (price_per_hour > 0),
    capacity        INTEGER       NOT NULL CHECK (capacity >= 1),
    description     TEXT,
    is_active       BOOLEAN       NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ   NOT NULL DEFAULT now(),
    UNIQUE (room_id, hotel_id)
);
CREATE UNIQUE INDEX uq_rooms_number_per_hotel ON rooms (hotel_id, room_number) WHERE is_active;
CREATE INDEX idx_rooms_search ON rooms (hotel_id, room_type, capacity, price_per_hour) WHERE is_active;

CREATE TABLE amenities (
    amenity_id   SERIAL PRIMARY KEY,
    hotel_id     INTEGER      NOT NULL REFERENCES hotels(hotel_id),
    name         VARCHAR(100) NOT NULL,
    description  TEXT,
    icon_url     VARCHAR(255) CHECK (icon_url LIKE 'https://api.aegis.pk/assets/icons/%'),
    is_active    BOOLEAN      NOT NULL DEFAULT TRUE,
    created_at   TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX uq_amenities_name_per_hotel ON amenities (hotel_id, lower(name)) WHERE is_active;

CREATE TABLE bookings (
    booking_id       SERIAL PRIMARY KEY,
    hotel_id         INTEGER        NOT NULL,
    room_id          INTEGER        NOT NULL,
    guest_id         INTEGER        NOT NULL REFERENCES users(user_id),
    start_time       TIMESTAMPTZ    NOT NULL,
    end_time         TIMESTAMPTZ    NOT NULL,
    status           booking_status NOT NULL DEFAULT 'Confirmed',
    payment_status   payment_status NOT NULL DEFAULT 'Pending',
    total_cost       NUMERIC(10,2)  NOT NULL CHECK (total_cost >= 0),
    currency         CHAR(3)        NOT NULL DEFAULT 'PKR',
    idempotency_key  VARCHAR(100),
    payment_note     VARCHAR(255),
    cancel_reason    VARCHAR(255),
    cancelled_at     TIMESTAMPTZ,
    cancelled_by     INTEGER REFERENCES users(user_id),
    created_at       TIMESTAMPTZ    NOT NULL DEFAULT now(),
    FOREIGN KEY (room_id, hotel_id) REFERENCES rooms (room_id, hotel_id),
    CONSTRAINT bookings_time_order CHECK (end_time > start_time),
    -- Double-booking guard: half-open [start, end), so back-to-back slots are allowed.
    CONSTRAINT bookings_no_overlap EXCLUDE USING gist (
        room_id WITH =,
        tstzrange(start_time, end_time, '[)') WITH &&
    ) WHERE (status IN ('Confirmed', 'CheckedIn', 'Completed'))
);
CREATE INDEX idx_bookings_guest ON bookings (guest_id, created_at DESC);
CREATE INDEX idx_bookings_hotel ON bookings (hotel_id, start_time);
CREATE UNIQUE INDEX uq_bookings_idempotency ON bookings (guest_id, idempotency_key)
    WHERE idempotency_key IS NOT NULL;

CREATE TABLE reviews (
    review_id   SERIAL PRIMARY KEY,
    booking_id  INTEGER      NOT NULL UNIQUE REFERENCES bookings(booking_id),
    hotel_id    INTEGER      NOT NULL REFERENCES hotels(hotel_id),
    rating      INTEGER      NOT NULL CHECK (rating BETWEEN 1 AND 5),
    comment     VARCHAR(1000),
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX idx_reviews_hotel ON reviews (hotel_id, created_at DESC);
