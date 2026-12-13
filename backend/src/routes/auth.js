// Auth, per the Aegis API Reference v3.0.0.
//
//   POST /auth/register  Create a Guest account.
//   POST /auth/login     Returns a JWT plus the public user fields.
//   POST /auth/logout    Revokes the caller's token (token_denylist).
import { Router } from 'express';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { query } from '../config/db.js';
import { requireAuth, hashToken } from '../middleware/auth.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { sendData, sendError, validationError } from '../utils/http.js';
import { isStrongPassword, PASSWORD_ISSUE } from '../utils/passwords.js';

const router = Router();

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CNIC_RE = /^\d{13}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MIN_AGE = 18;

const asString = (value) => (typeof value === 'string' ? value.trim() : '');

// Parses YYYY-MM-DD as a real calendar date, or returns null.
function parseDate(value) {
  if (!DATE_RE.test(value)) return null;
  const parsed = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString().slice(0, 10) === value ? parsed : null;
}

// Whole years between the birth date and today (both in UTC).
function ageInYears(birth, now = new Date()) {
  let age = now.getUTCFullYear() - birth.getUTCFullYear();
  const hadBirthday =
    now.getUTCMonth() > birth.getUTCMonth() ||
    (now.getUTCMonth() === birth.getUTCMonth() && now.getUTCDate() >= birth.getUTCDate());
  if (!hadBirthday) age -= 1;
  return age;
}

function validateRegistration(body) {
  const details = [];

  const name = asString(body.name);
  const email = asString(body.email).toLowerCase();
  const password = typeof body.password === 'string' ? body.password : '';
  const phone = asString(body.phone);
  // date_of_birth / cnic are the old names, still accepted until the frontend Register change is merged.
  const dateOfBirth = asString(body.dateOfBirth ?? body.date_of_birth);
  const cnic = asString(body.cnicNo ?? body.cnic);

  if (name.length < 2 || name.length > 100) {
    details.push({ field: 'name', issue: 'Must be 2-100 characters.' });
  }
  if (!EMAIL_RE.test(email) || email.length > 254) {
    details.push({ field: 'email', issue: 'Must be a valid address.' });
  }
  if (!isStrongPassword(password)) {
    details.push({ field: 'password', issue: PASSWORD_ISSUE });
  }
  if (phone.length < 7 || phone.length > 20) {
    details.push({ field: 'phone', issue: 'Must be 7-20 characters.' });
  }

  const birth = parseDate(dateOfBirth);
  if (!birth) {
    details.push({ field: 'dateOfBirth', issue: 'Must be a real date (YYYY-MM-DD).' });
  } else if (ageInYears(birth) < MIN_AGE) {
    details.push({ field: 'dateOfBirth', issue: `You must be at least ${MIN_AGE} years old.` });
  }

  if (!CNIC_RE.test(cnic)) {
    details.push({ field: 'cnicNo', issue: 'Must be exactly 13 digits.' });
  }

  return { details, values: { name, email, password, phone, dateOfBirth, cnic } };
}

// POST /auth/register
router.post(
  '/register',
  asyncHandler(async (req, res) => {
    const { details, values } = validateRegistration(req.body ?? {});
    if (details.length > 0) {
      return validationError(res, details);
    }

    const key = process.env.CNIC_ENCRYPTION_KEY;
    if (!key) {
      throw Object.assign(new Error('CNIC_ENCRYPTION_KEY is not configured'), {
        status: 500,
      });
    }

    const rounds = Number(process.env.BCRYPT_ROUNDS) || 10;
    const passwordHash = await bcrypt.hash(values.password, rounds);

    try {
      const { rows } = await query(
        `INSERT INTO users (name, email, password_hash, phone, role, date_of_birth, cnic_encrypted)
         VALUES ($1, lower($2), $3, $4, 'Guest', $5, pgp_sym_encrypt($6, $7))
         RETURNING user_id, role`,
        [
          values.name,
          values.email,
          passwordHash,
          values.phone,
          values.dateOfBirth,
          values.cnic,
          key,
        ]
      );

      return sendData(res, { userId: rows[0].user_id, role: rows[0].role }, 201);
    } catch (err) {
      // Case-insensitive unique index on email (uq_users_email).
      if (err.code === '23505') {
        return sendError(res, 409, 'EMAIL_ALREADY_EXISTS', 'Email is already registered.', [
          { field: 'email', issue: 'Email is already registered.' },
        ]);
      }
      throw err;
    }
  })
);

// POST /auth/login
router.post(
  '/login',
  asyncHandler(async (req, res) => {
    const email = asString(req.body?.email).toLowerCase();
    const password =
      typeof req.body?.password === 'string' ? req.body.password : '';

    if (!email || !password) {
      return validationError(res, [
        ...(email ? [] : [{ field: 'email', issue: 'Email is required.' }]),
        ...(password ? [] : [{ field: 'password', issue: 'Password is required.' }]),
      ]);
    }

    const { rows } = await query(
      `SELECT user_id, name, email, password_hash, role, hotel_id, must_change_password
       FROM users
       WHERE lower(email) = $1`,
      [email]
    );

    const user = rows[0];
    // Generic message either way so callers cannot probe registered emails.
    if (!user || !(await bcrypt.compare(password, user.password_hash))) {
      return sendError(res, 401, 'INVALID_CREDENTIALS', 'Invalid credentials.');
    }

    const secret = process.env.JWT_SECRET;
    if (!secret) {
      throw Object.assign(new Error('JWT_SECRET is not configured'), {
        status: 500,
      });
    }

    const expiresIn = Number(process.env.JWT_EXPIRES_IN) || 3600;
    const token = jwt.sign(
      { sub: String(user.user_id), role: user.role, hotel_id: user.hotel_id },
      secret,
      // jti makes every token unique, even for two logins in the same second,
      // so logging one out can't revoke the other.
      { expiresIn, jwtid: crypto.randomUUID() }
    );

    return sendData(res, {
      token,
      expiresIn,
      role: user.role,
      userId: user.user_id,
      hotelId: user.hotel_id,
      mustChangePassword: user.must_change_password,
    });
  })
);

// POST /auth/logout: denylists sha256(token) until the token would have expired anyway.
router.post(
  '/logout',
  requireAuth,
  asyncHandler(async (req, res) => {
    await query(
      `INSERT INTO token_denylist (token_hash, expires_at)
       VALUES ($1, to_timestamp($2))
       ON CONFLICT (token_hash) DO NOTHING`,
      [hashToken(req.token), req.user.exp]
    );
    // Housekeeping: expired tokens can't be used anyway, so drop their rows.
    await query('DELETE FROM token_denylist WHERE expires_at < now()');

    return sendData(res, { message: 'Logged out.' });
  })
);

export default router;
