// Profile endpoints, per the Aegis API Reference v3.0.0.
//
//   GET /users/me             Current user's profile (CNIC masked).
//   PUT /users/me             Update name and phone only.
//   PUT /users/me/password    Change password (verifies the current one).
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { query } from '../config/db.js';
import { requireAuth } from '../middleware/auth.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { sendData, sendError, validationError } from '../utils/http.js';
import { isStrongPassword, PASSWORD_ISSUE } from '../utils/passwords.js';

const router = Router();

const EDITABLE = ['name', 'phone'];

// Loads the profile. CNIC is decrypted server-side and masked down to its last 4 digits.
async function loadProfile(userId) {
  const key = process.env.CNIC_ENCRYPTION_KEY;
  if (!key) {
    throw Object.assign(new Error('CNIC_ENCRYPTION_KEY is not configured'), {
      status: 500,
    });
  }

  const { rows } = await query(
    `SELECT user_id, name, email, phone, role, hotel_id,
            to_char(date_of_birth, 'YYYY-MM-DD') AS date_of_birth,
            CASE
              WHEN cnic_encrypted IS NULL THEN NULL
              ELSE right(pgp_sym_decrypt(cnic_encrypted, $1), 4)
            END AS cnic_last4
     FROM users
     WHERE user_id = $2`,
    [key, userId]
  );

  const u = rows[0];
  if (!u) return null;
  return {
    userId: u.user_id,
    name: u.name,
    email: u.email,
    phone: u.phone,
    role: u.role,
    hotelId: u.hotel_id,
    dateOfBirth: u.date_of_birth,
    cnicNo: u.cnic_last4 ? `${'*'.repeat(9)}${u.cnic_last4}` : null,
  };
}

const userNotFound = (res) => sendError(res, 404, 'USER_NOT_FOUND', 'User not found.');

// GET /users/me
router.get(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    const profile = await loadProfile(req.user.sub);
    return profile ? sendData(res, profile) : userNotFound(res);
  })
);

// PUT /users/me: name and phone only, anything else is a 422.
router.put(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
    const details = [];

    for (const field of Object.keys(body)) {
      if (!EDITABLE.includes(field)) {
        details.push({ field, issue: 'Only name and phone can be changed.' });
      }
    }

    const sets = [];
    const values = [];
    if (body.name !== undefined) {
      const name = typeof body.name === 'string' ? body.name.trim() : '';
      if (name.length < 2 || name.length > 100) {
        details.push({ field: 'name', issue: 'Must be 2-100 characters.' });
      } else {
        values.push(name);
        sets.push(`name = $${values.length}`);
      }
    }
    if (body.phone !== undefined) {
      const phone = typeof body.phone === 'string' ? body.phone.trim() : '';
      if (phone.length < 7 || phone.length > 20) {
        details.push({ field: 'phone', issue: 'Must be 7-20 characters.' });
      } else {
        values.push(phone);
        sets.push(`phone = $${values.length}`);
      }
    }
    if (details.length === 0 && sets.length === 0) {
      details.push({ field: 'name', issue: 'Provide name or phone to update.' });
    }
    if (details.length > 0) {
      return validationError(res, details);
    }

    values.push(req.user.sub);
    const { rowCount } = await query(
      `UPDATE users SET ${sets.join(', ')} WHERE user_id = $${values.length}`,
      values
    );
    if (rowCount === 0) return userNotFound(res);

    return sendData(res, await loadProfile(req.user.sub));
  })
);

// PUT /users/me/password
router.put(
  '/me/password',
  requireAuth,
  asyncHandler(async (req, res) => {
    const { currentPassword, newPassword } = req.body ?? {};
    const details = [];

    if (typeof currentPassword !== 'string' || !currentPassword) {
      details.push({ field: 'currentPassword', issue: 'Current password is required.' });
    }
    if (!isStrongPassword(newPassword)) {
      details.push({ field: 'newPassword', issue: PASSWORD_ISSUE });
    }
    if (details.length > 0) {
      return validationError(res, details);
    }

    const { rows } = await query('SELECT password_hash FROM users WHERE user_id = $1', [
      req.user.sub,
    ]);
    if (rows.length === 0) return userNotFound(res);

    // The API Reference asks for 401 (not 422) when the current password is wrong.
    if (!(await bcrypt.compare(currentPassword, rows[0].password_hash))) {
      return sendError(res, 401, 'INVALID_CREDENTIALS', 'Current password is incorrect.', [
        { field: 'currentPassword', issue: 'Current password is incorrect.' },
      ]);
    }
    if (await bcrypt.compare(newPassword, rows[0].password_hash)) {
      return validationError(res, [
        { field: 'newPassword', issue: 'Must differ from the current password.' },
      ]);
    }

    const rounds = Number(process.env.BCRYPT_ROUNDS) || 10;
    const hash = await bcrypt.hash(newPassword, rounds);
    await query(
      'UPDATE users SET password_hash = $1, must_change_password = FALSE WHERE user_id = $2',
      [hash, req.user.sub]
    );

    return sendData(res, { message: 'Password updated.' });
  })
);

export default router;
