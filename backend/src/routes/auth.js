import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { query } from '../config/db.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { sendError, validationError } from '../utils/http.js';

const router = Router();

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CNIC_RE = /^\d{13}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const asString = (value) => (typeof value === 'string' ? value.trim() : '');

function isRealPastDate(value) {
  if (!DATE_RE.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return false;
  if (parsed.toISOString().slice(0, 10) !== value) return false;
  return parsed < new Date();
}

function validateRegistration(body) {
  const details = [];

  const name = asString(body.name);
  const email = asString(body.email).toLowerCase();
  const password = typeof body.password === 'string' ? body.password : '';
  const phone = asString(body.phone);
  const dateOfBirth = asString(body.date_of_birth);
  const cnic = asString(body.cnic);

  if (name.length < 2 || name.length > 100) {
    details.push({ field: 'name', issue: 'Must be 2-100 characters.' });
  }
  if (!EMAIL_RE.test(email) || email.length > 254) {
    details.push({ field: 'email', issue: 'Must be a valid address.' });
  }
  if (password.length < 8) {
    details.push({ field: 'password', issue: 'Must be at least 8 characters.' });
  }
  if (phone.length < 7 || phone.length > 20) {
    details.push({ field: 'phone', issue: 'Must be 7-20 characters.' });
  }
  if (!isRealPastDate(dateOfBirth)) {
    details.push({ field: 'date_of_birth', issue: 'Must be a real past date (YYYY-MM-DD).' });
  }
  if (!CNIC_RE.test(cnic)) {
    details.push({ field: 'cnic', issue: 'Must be exactly 13 digits.' });
  }

  return { details, values: { name, email, password, phone, dateOfBirth, cnic } };
}

// POST /auth/register — creates a Guest account.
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
         RETURNING user_id, name, email, phone, role,
                   to_char(date_of_birth, 'YYYY-MM-DD') AS date_of_birth`,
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

      return res.status(201).json({ user: rows[0] });
    } catch (err) {
      // Case-insensitive unique index on email (uq_users_email).
      if (err.code === '23505') {
        return sendError(res, 409, 'EMAIL_EXISTS', 'Email already registered.', [
          { field: 'email', issue: 'Email already registered.' },
        ]);
      }
      throw err;
    }
  })
);

// POST /auth/login — returns a JWT and the public user fields.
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
      `SELECT user_id, name, email, password_hash, role, hotel_id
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
      { expiresIn }
    );

    return res.json({
      token,
      user: {
        user_id: user.user_id,
        name: user.name,
        email: user.email,
        role: user.role,
        hotel_id: user.hotel_id,
      },
    });
  })
);

export default router;
