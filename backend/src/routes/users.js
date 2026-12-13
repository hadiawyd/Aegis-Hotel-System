import { Router } from 'express';
import { query } from '../config/db.js';
import { requireAuth } from '../middleware/auth.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { sendError } from '../utils/http.js';

const router = Router();

// GET /users/me — current user's profile. CNIC is decrypted server-side and
// masked down to its last 4 digits before leaving the API.
router.get(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => {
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
      [key, req.user.sub]
    );

    const user = rows[0];
    if (!user) {
      return sendError(res, 404, 'USER_NOT_FOUND', 'User not found.');
    }

    return res.json({
      user_id: user.user_id,
      name: user.name,
      email: user.email,
      phone: user.phone,
      role: user.role,
      hotel_id: user.hotel_id,
      date_of_birth: user.date_of_birth,
      cnic: user.cnic_last4 ? `${'*'.repeat(9)}${user.cnic_last4}` : null,
    });
  })
);

export default router;
