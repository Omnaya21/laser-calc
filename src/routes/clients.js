const express = require('express');
const pool = require('../db/pool');
const { requireApiAuth, requireAdmin } = require('../middleware/auth');

const router = express.Router();
router.use(requireApiAuth);

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function formatClient(row) {
  return {
    id: row.id,
    name: row.name,
    email: row.email || '',
    phone: row.phone || '',
    tax_id: row.tax_id || '',
    notes: row.notes || '',
    quote_count: Number(row.quote_count || 0),
    lifetime_value: Number(row.lifetime_value || 0),
    created_at: row.created_at,
  };
}

// GET /api/clients
router.get('/', async (req, res, next) => {
  try {
    const search = String(req.query.q || '').trim();
    const params = [req.workshopId];
    let where = 'WHERE c.workshop_id = $1';
    if (search) {
      params.push(`%${search}%`);
      where += ' AND (c.name ILIKE $2 OR c.email ILIKE $2 OR c.phone ILIKE $2 OR c.tax_id ILIKE $2)';
    }

    const result = await pool.query(
      `SELECT c.*,
              COUNT(q.id)::int AS quote_count,
              COALESCE(SUM(q.total), 0)::numeric AS lifetime_value
       FROM clients c
       LEFT JOIN quotes q ON q.client_id = c.id
       ${where}
       GROUP BY c.id
       ORDER BY c.name ASC`,
      params
    );
    return res.json({ clients: result.rows.map(formatClient) });
  } catch (err) {
    return next(err);
  }
});

// POST /api/clients
router.post('/', async (req, res, next) => {
  try {
    const name = String(req.body.name || '').trim();
    if (!name) return res.status(400).json({ error: 'Client name is required.' });
    const email = String(req.body.email || '').trim().slice(0, 255);
    const phone = String(req.body.phone || '').trim().slice(0, 60);
    const taxId = String(req.body.tax_id || '').trim().slice(0, 80);
    const notes = String(req.body.notes || '').trim().slice(0, 2000);

    const result = await pool.query(
      `INSERT INTO clients (workshop_id, name, email, phone, tax_id, notes)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [req.workshopId, name.slice(0, 160), email, phone, taxId, notes]
    );
    return res.status(201).json({ client: formatClient(result.rows[0]) });
  } catch (err) {
    return next(err);
  }
});

// PUT /api/clients/:id
router.put('/:id', async (req, res, next) => {
  try {
    if (!UUID_RE.test(req.params.id)) {
      return res.status(400).json({ error: 'Invalid client ID.' });
    }
    const name = String(req.body.name || '').trim();
    if (!name) return res.status(400).json({ error: 'Client name is required.' });
    const email = String(req.body.email || '').trim().slice(0, 255);
    const phone = String(req.body.phone || '').trim().slice(0, 60);
    const taxId = String(req.body.tax_id || '').trim().slice(0, 80);
    const notes = String(req.body.notes || '').trim().slice(0, 2000);

    const result = await pool.query(
      `UPDATE clients
       SET name = $1, email = $2, phone = $3, tax_id = $4, notes = $5, updated_at = NOW()
       WHERE id = $6 AND workshop_id = $7
       RETURNING *`,
      [name.slice(0, 160), email, phone, taxId, notes, req.params.id, req.workshopId]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Client not found.' });
    }
    return res.json({ client: formatClient(result.rows[0]) });
  } catch (err) {
    return next(err);
  }
});

// DELETE /api/clients/:id (admin)
router.delete('/:id', requireAdmin, async (req, res, next) => {
  try {
    if (!UUID_RE.test(req.params.id)) {
      return res.status(400).json({ error: 'Invalid client ID.' });
    }
    const result = await pool.query(
      'DELETE FROM clients WHERE id = $1 AND workshop_id = $2 RETURNING id',
      [req.params.id, req.workshopId]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Client not found.' });
    }
    return res.json({ ok: true, id: result.rows[0].id });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
