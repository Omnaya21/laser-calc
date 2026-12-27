const express = require('express');
const bcrypt = require('bcryptjs');
const pool = require('../db/pool');
const { requireApiAuth, requireAdmin } = require('../middleware/auth');

const router = express.Router();
router.use(requireApiAuth);

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// GET /api/team/members
router.get('/members', async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT id, name, email, role, created_at
       FROM users
       WHERE workshop_id = $1
       ORDER BY created_at ASC`,
      [req.workshopId]
    );
    return res.json({ members: result.rows });
  } catch (err) {
    return next(err);
  }
});

// POST /api/team/members (admin creates a new operator or admin account in this workshop)
router.post('/members', requireAdmin, async (req, res, next) => {
  try {
    const name = String(req.body.name || '').trim();
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');
    const role = req.body.role === 'admin' ? 'admin' : 'operator';

    if (name.length < 2) {
      return res.status(400).json({ error: 'Name must be at least 2 characters.' });
    }
    if (!EMAIL_RE.test(email)) {
      return res.status(400).json({ error: 'Please enter a valid email.' });
    }
    if (password.length < 8) {
      return res.status(400).json({ error: 'Temporary password must be at least 8 characters.' });
    }

    const exists = await pool.query('SELECT id FROM users WHERE email = $1', [email]);
    if (exists.rows.length > 0) {
      return res.status(409).json({ error: 'A user with this email already exists.' });
    }

    const hash = await bcrypt.hash(password, 12);
    const result = await pool.query(
      `INSERT INTO users (workshop_id, name, email, password_hash, role)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, name, email, role, created_at`,
      [req.workshopId, name.slice(0, 120), email, hash, role]
    );
    return res.status(201).json({ member: result.rows[0] });
  } catch (err) {
    return next(err);
  }
});

// PATCH /api/team/members/:id (admin updates member role)
router.patch('/members/:id', requireAdmin, async (req, res, next) => {
  try {
    if (!UUID_RE.test(req.params.id)) {
      return res.status(400).json({ error: 'Invalid user ID.' });
    }
    const role = req.body.role === 'admin' ? 'admin' : 'operator';
    if (req.params.id === req.user.id && role !== 'admin') {
      return res.status(400).json({ error: 'You cannot demote yourself from admin.' });
    }
    const result = await pool.query(
      `UPDATE users
       SET role = $1
       WHERE id = $2 AND workshop_id = $3
       RETURNING id, name, email, role, created_at`,
      [role, req.params.id, req.workshopId]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Team member not found.' });
    }
    return res.json({ member: result.rows[0] });
  } catch (err) {
    return next(err);
  }
});

// DELETE /api/team/members/:id
router.delete('/members/:id', requireAdmin, async (req, res, next) => {
  try {
    if (!UUID_RE.test(req.params.id)) {
      return res.status(400).json({ error: 'Invalid user ID.' });
    }
    if (req.params.id === req.user.id) {
      return res.status(400).json({ error: 'You cannot remove your own account.' });
    }
    const result = await pool.query(
      'DELETE FROM users WHERE id = $1 AND workshop_id = $2 RETURNING id',
      [req.params.id, req.workshopId]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Team member not found.' });
    }
    return res.json({ ok: true, id: result.rows[0].id });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
