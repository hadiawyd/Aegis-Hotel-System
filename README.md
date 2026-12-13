# Aegis Hotel System

Hotel booking app for Pakistan. Guests can browse hotels, book rooms and leave
reviews; admins manage rooms, bookings, amenities and settings for their hotel.

- `backend/` - Node + Express API
- `aegis-frontend/` - React + Vite app
- `database/` - `schema.sql`, `constraints.sql`, `seed.sql`

## What you need

- Node 20 or newer
- Docker (for Postgres)

## Setup

### 1. Database

```bash
docker compose up -d
```

This starts Postgres 16 on port 5432. If that port is taken, run
`DB_PORT=5433 docker compose up -d` and use the same port in your
`DATABASE_URL` below.

### 2. Backend

```bash
cd backend
cp .env.example .env     # then adjust DATABASE_URL if you changed the port
npm install
npm run db:reset         # builds the schema and loads the seed data
npm run dev              # http://localhost:3000
```

`db:reset` wipes and rebuilds the database every time, so only run it on a dev DB.

### 3. Frontend

```bash
cd aegis-frontend
cp .env.example .env.local
npm install
npm run dev              # http://localhost:5173
```

No database handy? Set `VITE_USE_MOCK=true` in `.env.local` and the frontend
uses an in-browser fake API instead (data resets on reload).

## Test logins

All seeded accounts use the password `Password1`.

| Role  | Email                |
| ----- | -------------------- |
| Admin | `admin.a@aegis.pk`   |
| Admin | `admin.b@aegis.pk`   |
| Guest | `ayesha@example.com` |
| Guest | `bilal@example.com`  |

## Tests

```bash
cd backend && npm test             # needs the database running and seeded
cd aegis-frontend && npm test      # Vitest
```

CI (`.github/workflows/ci.yml`) runs both on every pull request into `develop`.

### Load and rate-limit scripts

These need a running API and a freshly seeded database (`npm run db:reset`). Run each one on its own.

```bash
cd backend
# TC-81: 50 users search, 20 book one slot. Start the API with high limits first:
#   RATE_LIMIT_AUTH_MAX=100000 RATE_LIMIT_API_MAX=100000 npm run dev
npm run load:test
# TC-10 and TC-11: start the API with the default limits
npm run limit:login
npm run limit:api
```

The API answers both at `/v1/...` (the documented base URL) and at the plain paths.

