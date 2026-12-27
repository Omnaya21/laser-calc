const crypto = require('crypto');
const express = require('express');
const bcrypt = require('bcryptjs');
const rateLimit = require('express-rate-limit');
const pool = require('../db/pool');
const { seedWorkshopDefaults } = require('../db/defaults');

const router = express.Router();
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  limit: 25,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many authentication attempts. Please try again in 15 minutes.' },
});

function sanitizeUser(row) {
  return {
    id: row.id,
    workshop_id: row.workshop_id,
    name: row.name,
    email: row.email,
    role: row.role || 'admin',
    created_at: row.created_at,
  };
}

function hashToken(rawToken) {
  return crypto.createHash('sha256').update(String(rawToken)).digest('hex');
}

// GET /api/auth/me
router.get('/me', async (req, res, next) => {
  try {
    if (!req.session || !req.session.userId) {
      return res.status(401).json({ error: 'Not authenticated.' });
    }
    const result = await pool.query(
      'SELECT id, workshop_id, name, email, role, created_at FROM users WHERE id = $1',
      [req.session.userId]
    );
    if (result.rows.length === 0) {
      req.session.destroy(() => {});
      return res.status(401).json({ error: 'Account no longer exists.' });
    }
    return res.json({ user: sanitizeUser(result.rows[0]) });
  } catch (err) {
    return next(err);
  }
});

// POST /api/auth/register (creates a new workshop + admin user + seeds defaults)
router.post('/register', authLimiter, async (req, res, next) => {
  const name = String(req.body.name || '').trim();
  const workshopName = String(req.body.workshop_name || '').trim() || 'My Laser Workshop';
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');

  if (name.length < 2) {
    return res.status(400).json({ error: 'Please enter your name (at least 2 characters).' });
  }
  if (!EMAIL_RE.test(email)) {
    return res.status(400).json({ error: 'Please enter a valid email address.' });
  }
  if (password.length < 8) {
    return res.status(400).json({ error: 'Password must be at least 8 characters long.' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const existing = await client.query('SELECT id FROM users WHERE email = $1', [email]);
    if (existing.rows.length > 0) {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const wsRes = await client.query(
      'INSERT INTO workshops (name) VALUES ($1) RETURNING id',
      [workshopName.slice(0, 160)]
    );
    const workshopId = wsRes.rows[0].id;

    const passwordHash = await bcrypt.hash(password, 12);
    const inserted = await client.query(
      `INSERT INTO users (workshop_id, name, email, password_hash, role)
       VALUES ($1, $2, $3, $4, 'admin')
       RETURNING id, workshop_id, name, email, role, created_at`,
      [workshopId, name, email, passwordHash]
    );
    const user = inserted.rows[0];

    await seedWorkshopDefaults(client, workshopId, user.id);
    if (workshopName !== 'My Laser Workshop') {
      await client.query(
        'UPDATE workshop_settings SET business_name = $1 WHERE workshop_id = $2',
        [workshopName.slice(0, 160), workshopId]
      );
    }

    await client.query('COMMIT');

    req.session.regenerate((regenErr) => {
      if (regenErr) return next(regenErr);
      req.session.userId = user.id;
      return req.session.save((saveErr) => {
        if (saveErr) return next(saveErr);
        return res.status(201).json({ user: sanitizeUser(user) });
      });
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    if (err.code === '23505') {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }
    return next(err);
  } finally {
    client.release();
  }
});

// POST /api/auth/login
router.post('/login', authLimiter, async (req, res, next) => {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');

    if (!EMAIL_RE.test(email) || !password) {
      return res.status(400).json({ error: 'Please enter both email and password.' });
    }

    const result = await pool.query(
      'SELECT id, workshop_id, name, email, role, password_hash, created_at FROM users WHERE email = $1',
      [email]
    );
    if (result.rows.length === 0) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const user = result.rows[0];
    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    return req.session.regenerate((regenErr) => {
      if (regenErr) return next(regenErr);
      req.session.userId = user.id;
      return req.session.save((saveErr) => {
        if (saveErr) return next(saveErr);
        return res.json({ user: sanitizeUser(user) });
      });
    });
  } catch (err) {
    return next(err);
  }
});

// POST /api/auth/logout
router.post('/logout', (req, res, next) => {
  if (!req.session) return res.json({ ok: true });
  return req.session.destroy((err) => {
    if (err) return next(err);
    res.clearCookie('laser_calc.sid');
    return res.json({ ok: true });
  });
});

// POST /api/auth/forgot-password
router.post('/forgot-password', authLimiter, async (req, res, next) => {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    if (!EMAIL_RE.test(email)) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }

    const result = await pool.query('SELECT id, email FROM users WHERE email = $1', [email]);
    let devResetUrl = null;

    if (result.rows.length > 0) {
      const user = result.rows[0];
      const rawToken = crypto.randomBytes(32).toString('hex');
      const tokenHash = hashToken(rawToken);
      const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hour

      await pool.query(
        `INSERT INTO password_reset_tokens (user_id, token_hash, expires_at)
         VALUES ($1, $2, $3)`,
        [user.id, tokenHash, expiresAt]
      );

      const baseUrl =
        process.env.APP_BASE_URL || `${req.protocol}://${req.get('host')}`;
      const resetLink = `${baseUrl}/reset-password.html?token=${encodeURIComponent(rawToken)}`;
      if (process.env.NODE_ENV !== 'production') {
        devResetUrl = resetLink;
        console.log(`[DEV Password Reset] ${user.email}: ${resetLink}`);
      }
    }

    return res.json({
      message: 'If an account matches that email, a password reset link has been generated.',
      ...(devResetUrl ? { dev_reset_url: devResetUrl } : {}),
    });
  } catch (err) {
    return next(err);
  }
});

// POST /api/auth/reset-password
router.post('/reset-password', authLimiter, async (req, res, next) => {
  const token = String(req.body.token || '').trim();
  const password = String(req.body.password || '');

  if (!token) {
    return res.status(400).json({ error: 'Reset token is required.' });
  }
  if (password.length < 8) {
    return res.status(400).json({ error: 'Password must be at least 8 characters long.' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const tokenHash = hashToken(token);
    const tokenRes = await client.query(
      `SELECT id, user_id, expires_at, used_at
       FROM password_reset_tokens
       WHERE token_hash = $1`,
      [tokenHash]
    );

    if (tokenRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Invalid or expired reset token.' });
    }
    const row = tokenRes.rows[0];
    if (row.used_at || new Date(row.expires_at).getTime() < Date.now()) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'This reset token has expired or already been used.' });
    }

    const passwordHash = await bcrypt.hash(password, 12);
    await client.query('UPDATE users SET password_hash = $1 WHERE id = $2', [
      passwordHash,
      row.user_id,
    ]);
    await client.query('UPDATE password_reset_tokens SET used_at = NOW() WHERE id = $1', [
      row.id,
    ]);

    await client.query('COMMIT');
    return res.json({ ok: true, message: 'Password updated successfully. You can now sign in.' });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    return next(err);
  } finally {
    client.release();
  }
});

module.exports = router;
