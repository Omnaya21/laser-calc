const express = require('express');
const rateLimit = require('express-rate-limit');
const pool = require('../db/pool');

const router = express.Router();

const publicLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 60,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many requests. Please try again later.' },
});

router.use(publicLimiter);

// GET /api/public/quotes/:token
router.get('/:token', async (req, res, next) => {
  try {
    const token = String(req.params.token || '').trim();
    if (!token || token.length < 16) {
      return res.status(400).json({ error: 'Invalid share token.' });
    }

    const qRes = await pool.query(
      `SELECT id, workshop_id, revision_number, status, project_name, client_name, notes,
              material_name, machine_name, piece_width_mm, piece_height_mm, quantity,
              cut_minutes, engrave_minutes, total_minutes, margin_percent,
              currency_code, currency_symbol, additional_items,
              material_cost, cut_cost, engrave_cost, electricity_cost, labor_cost,
              depreciation_cost, setup_cost, additional_cost,
              subtotal, profit, minimum_adjustment, total_before_tax,
              tax_enabled, tax_rate_percent, tax_amount, total, unit_price,
              share_expires_at, approved_by_client_at, approved_by_name, created_at
       FROM quotes
       WHERE share_token = $1`,
      [token]
    );

    if (qRes.rows.length === 0) {
      return res.status(404).json({ error: 'Shared quote link not found.' });
    }

    const q = qRes.rows[0];
    if (q.share_expires_at && new Date(q.share_expires_at).getTime() < Date.now()) {
      return res.status(410).json({ error: 'This quote link has expired.' });
    }

    const bizRes = await pool.query(
      'SELECT business_name, logo_data_url FROM workshop_settings WHERE workshop_id = $1',
      [q.workshop_id]
    );

    // Strip workshop_id from public response
    delete q.workshop_id;

    return res.json({
      quote: q,
      business: bizRes.rows[0] || { business_name: 'My Laser Workshop', logo_data_url: null },
    });
  } catch (err) {
    return next(err);
  }
});

// POST /api/public/quotes/:token/approve
router.post('/:token/approve', async (req, res, next) => {
  const token = String(req.params.token || '').trim();
  const approverName = String(req.body.approver_name || '').trim().slice(0, 160) || 'Client';

  if (!token || token.length < 16) {
    return res.status(400).json({ error: 'Invalid share token.' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const qRes = await client.query(
      'SELECT * FROM quotes WHERE share_token = $1 FOR UPDATE',
      [token]
    );
    if (qRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Shared quote link not found.' });
    }
    const q = qRes.rows[0];
    if (q.share_expires_at && new Date(q.share_expires_at).getTime() < Date.now()) {
      await client.query('ROLLBACK');
      return res.status(410).json({ error: 'This quote link has expired.' });
    }

    let stockDeducted = q.stock_deducted;
    let sheetsDeducted = Number(q.sheets_deducted || 0);
    if (!q.stock_deducted && q.material_id) {
      const sheetsToDeduct =
        q.billing_mode === 'full_sheet'
          ? Math.max(1, Number(q.sheets_needed || 1))
          : Math.max(0.01, Number(q.utilization_percent || 0) / 100);
      await client.query(
        'UPDATE materials SET stock_sheets = GREATEST(0, stock_sheets - $1), updated_at = NOW() WHERE id = $2 AND workshop_id = $3',
        [Number(sheetsToDeduct.toFixed(2)), q.material_id, q.workshop_id]
      );
      stockDeducted = true;
      sheetsDeducted = Number(sheetsToDeduct.toFixed(2));
    }

    const updated = await client.query(
      `UPDATE quotes
       SET status = 'approved',
           approved_by_client_at = NOW(),
           approved_by_name = $1,
           stock_deducted = $2,
           sheets_deducted = $3,
           updated_at = NOW()
       WHERE id = $4
       RETURNING id, status, approved_by_client_at, approved_by_name`,
      [approverName, stockDeducted, sheetsDeducted, q.id]
    );

    await client.query('COMMIT');
    return res.json({ ok: true, quote: updated.rows[0] });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    return next(err);
  } finally {
    client.release();
  }
});

module.exports = router;
