const express = require('express');
const pool = require('../db/pool');
const { requireApiAuth, requireAdmin } = require('../middleware/auth');

const router = express.Router();
router.use(requireApiAuth);

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function formatMaterial(row) {
  const stock = Number(row.stock_sheets ?? 0);
  const threshold = Number(row.low_stock_threshold ?? 0);
  return {
    id: row.id,
    name: row.name,
    sheet_price: Number(row.sheet_price),
    thickness_mm: Number(row.thickness_mm),
    sheet_width_mm: Number(row.sheet_width_mm),
    sheet_height_mm: Number(row.sheet_height_mm),
    waste_factor: Number(row.waste_factor),
    stock_sheets: stock,
    low_stock_threshold: threshold,
    is_low_stock: stock <= threshold,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function validateMaterialPayload(body) {
  const name = String(body.name || '').trim();
  const sheet_price = Number(body.sheet_price);
  const thickness_mm = Number(body.thickness_mm);
  const sheet_width_mm = Number(body.sheet_width_mm);
  const sheet_height_mm = Number(body.sheet_height_mm);
  const waste_factor = Number(body.waste_factor);
  const stock_sheets = body.stock_sheets !== undefined ? Number(body.stock_sheets) : 20;
  const low_stock_threshold =
    body.low_stock_threshold !== undefined ? Number(body.low_stock_threshold) : 5;

  if (!name) return { error: 'Material name is required.' };
  if (!Number.isFinite(sheet_price) || sheet_price < 0) {
    return { error: 'Sheet price must be 0 or greater.' };
  }
  if (!Number.isFinite(thickness_mm) || thickness_mm < 0) {
    return { error: 'Thickness must be 0 or greater.' };
  }
  if (!Number.isFinite(sheet_width_mm) || sheet_width_mm <= 0) {
    return { error: 'Sheet width must be greater than 0.' };
  }
  if (!Number.isFinite(sheet_height_mm) || sheet_height_mm <= 0) {
    return { error: 'Sheet height must be greater than 0.' };
  }
  if (!Number.isFinite(waste_factor) || waste_factor < 0) {
    return { error: 'Waste factor must be 0 or greater (e.g., 0.10 for 10%).' };
  }
  if (!Number.isFinite(stock_sheets) || stock_sheets < 0) {
    return { error: 'Stock sheets must be 0 or greater.' };
  }
  if (!Number.isFinite(low_stock_threshold) || low_stock_threshold < 0) {
    return { error: 'Low stock threshold must be 0 or greater.' };
  }

  return {
    data: {
      name: name.slice(0, 160),
      sheet_price,
      thickness_mm,
      sheet_width_mm,
      sheet_height_mm,
      waste_factor,
      stock_sheets,
      low_stock_threshold,
    },
  };
}

// GET /api/materials
router.get('/', async (req, res, next) => {
  try {
    const result = await pool.query(
      'SELECT * FROM materials WHERE workshop_id = $1 ORDER BY created_at ASC, name ASC',
      [req.workshopId]
    );
    return res.json({ materials: result.rows.map(formatMaterial) });
  } catch (err) {
    return next(err);
  }
});

// POST /api/materials (admin)
router.post('/', requireAdmin, async (req, res, next) => {
  try {
    const { data, error } = validateMaterialPayload(req.body);
    if (error) return res.status(400).json({ error });

    const result = await pool.query(
      `INSERT INTO materials (
        user_id, workshop_id, name, sheet_price, thickness_mm,
        sheet_width_mm, sheet_height_mm, waste_factor, stock_sheets, low_stock_threshold
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
      RETURNING *`,
      [
        req.user.id,
        req.workshopId,
        data.name,
        data.sheet_price,
        data.thickness_mm,
        data.sheet_width_mm,
        data.sheet_height_mm,
        data.waste_factor,
        data.stock_sheets,
        data.low_stock_threshold,
      ]
    );
    return res.status(201).json({ material: formatMaterial(result.rows[0]) });
  } catch (err) {
    return next(err);
  }
});

// PUT /api/materials/:id (admin)
router.put('/:id', requireAdmin, async (req, res, next) => {
  try {
    if (!UUID_RE.test(req.params.id)) {
      return res.status(400).json({ error: 'Invalid material ID.' });
    }
    const { data, error } = validateMaterialPayload(req.body);
    if (error) return res.status(400).json({ error });

    const result = await pool.query(
      `UPDATE materials
       SET name = $1, sheet_price = $2, thickness_mm = $3,
           sheet_width_mm = $4, sheet_height_mm = $5, waste_factor = $6,
           stock_sheets = $7, low_stock_threshold = $8, updated_at = NOW()
       WHERE id = $9 AND workshop_id = $10
       RETURNING *`,
      [
        data.name,
        data.sheet_price,
        data.thickness_mm,
        data.sheet_width_mm,
        data.sheet_height_mm,
        data.waste_factor,
        data.stock_sheets,
        data.low_stock_threshold,
        req.params.id,
        req.workshopId,
      ]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Material not found.' });
    }
    return res.json({ material: formatMaterial(result.rows[0]) });
  } catch (err) {
    return next(err);
  }
});

// PATCH /api/materials/:id/stock (quick stock adjustment by admin or operator)
router.patch('/:id/stock', async (req, res, next) => {
  try {
    if (!UUID_RE.test(req.params.id)) {
      return res.status(400).json({ error: 'Invalid material ID.' });
    }
    const delta = Number(req.body.delta);
    const absolute = req.body.stock_sheets !== undefined ? Number(req.body.stock_sheets) : null;

    let result;
    if (absolute !== null && Number.isFinite(absolute) && absolute >= 0) {
      result = await pool.query(
        `UPDATE materials SET stock_sheets = $1, updated_at = NOW()
         WHERE id = $2 AND workshop_id = $3 RETURNING *`,
        [absolute, req.params.id, req.workshopId]
      );
    } else if (Number.isFinite(delta)) {
      result = await pool.query(
        `UPDATE materials SET stock_sheets = GREATEST(0, stock_sheets + $1), updated_at = NOW()
         WHERE id = $2 AND workshop_id = $3 RETURNING *`,
        [delta, req.params.id, req.workshopId]
      );
    } else {
      return res.status(400).json({ error: 'Provide either delta or stock_sheets.' });
    }

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Material not found.' });
    }
    return res.json({ material: formatMaterial(result.rows[0]) });
  } catch (err) {
    return next(err);
  }
});

// DELETE /api/materials/:id (admin)
router.delete('/:id', requireAdmin, async (req, res, next) => {
  try {
    if (!UUID_RE.test(req.params.id)) {
      return res.status(400).json({ error: 'Invalid material ID.' });
    }
    const result = await pool.query(
      'DELETE FROM materials WHERE id = $1 AND workshop_id = $2 RETURNING id',
      [req.params.id, req.workshopId]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Material not found.' });
    }
    return res.json({ ok: true, id: result.rows[0].id });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
