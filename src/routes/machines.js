const express = require('express');
const pool = require('../db/pool');
const { requireApiAuth, requireAdmin } = require('../middleware/auth');

const router = express.Router();
router.use(requireApiAuth);

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function formatMachine(row) {
  return {
    id: row.id,
    name: row.name,
    laser_type: row.laser_type,
    power_watts: Number(row.power_watts),
    bed_width_mm: Number(row.bed_width_mm),
    bed_height_mm: Number(row.bed_height_mm),
    cut_hourly_rate: Number(row.cut_hourly_rate),
    engrave_hourly_rate: Number(row.engrave_hourly_rate),
    electricity_hourly_rate: Number(row.electricity_hourly_rate),
    tube_cost: Number(row.tube_cost),
    tube_lifespan_hours: Number(row.tube_lifespan_hours),
    depreciation_hourly_rate: Number(row.depreciation_hourly_rate),
    default_cut_speed_mm_min: Number(row.default_cut_speed_mm_min),
    is_default: Boolean(row.is_default),
    created_at: row.created_at,
  };
}

function validateMachine(body) {
  const name = String(body.name || '').trim();
  const laser_type = String(body.laser_type || 'CO2').trim().slice(0, 60);
  const power_watts = Math.max(0, Math.floor(Number(body.power_watts || 0)));
  const bed_width_mm = Number(body.bed_width_mm);
  const bed_height_mm = Number(body.bed_height_mm);
  const cut_hourly_rate = Number(body.cut_hourly_rate);
  const engrave_hourly_rate = Number(body.engrave_hourly_rate);
  const electricity_hourly_rate = Number(body.electricity_hourly_rate || 0);
  const tube_cost = Math.max(0, Number(body.tube_cost || 0));
  const tube_lifespan_hours = Math.max(0, Number(body.tube_lifespan_hours || 0));
  const explicitDep = body.depreciation_hourly_rate;
  const depreciation_hourly_rate =
    explicitDep !== undefined && explicitDep !== ''
      ? Math.max(0, Number(explicitDep))
      : tube_lifespan_hours > 0
      ? Number((tube_cost / tube_lifespan_hours).toFixed(4))
      : 0;
  const default_cut_speed_mm_min = Number(body.default_cut_speed_mm_min || 600);
  const is_default = Boolean(body.is_default);

  if (!name) return { error: 'Machine name is required.' };
  if (!Number.isFinite(bed_width_mm) || bed_width_mm <= 0) {
    return { error: 'Bed width must be greater than 0.' };
  }
  if (!Number.isFinite(bed_height_mm) || bed_height_mm <= 0) {
    return { error: 'Bed height must be greater than 0.' };
  }
  if (!Number.isFinite(cut_hourly_rate) || cut_hourly_rate < 0) {
    return { error: 'Cut hourly rate must be 0 or greater.' };
  }
  if (!Number.isFinite(engrave_hourly_rate) || engrave_hourly_rate < 0) {
    return { error: 'Engrave hourly rate must be 0 or greater.' };
  }
  if (!Number.isFinite(default_cut_speed_mm_min) || default_cut_speed_mm_min <= 0) {
    return { error: 'Default cut speed must be greater than 0.' };
  }

  return {
    data: {
      name: name.slice(0, 140),
      laser_type,
      power_watts,
      bed_width_mm,
      bed_height_mm,
      cut_hourly_rate,
      engrave_hourly_rate,
      electricity_hourly_rate: Math.max(0, Number.isFinite(electricity_hourly_rate) ? electricity_hourly_rate : 0),
      tube_cost,
      tube_lifespan_hours,
      depreciation_hourly_rate: Number.isFinite(depreciation_hourly_rate) ? depreciation_hourly_rate : 0,
      default_cut_speed_mm_min,
      is_default,
    },
  };
}

// GET /api/machines
router.get('/', async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT * FROM machines
       WHERE workshop_id = $1
       ORDER BY is_default DESC, created_at ASC`,
      [req.workshopId]
    );
    return res.json({ machines: result.rows.map(formatMachine) });
  } catch (err) {
    return next(err);
  }
});

// POST /api/machines (admin)
router.post('/', requireAdmin, async (req, res, next) => {
  const { data, error } = validateMachine(req.body);
  if (error) return res.status(400).json({ error });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    if (data.is_default) {
      await client.query('UPDATE machines SET is_default = FALSE WHERE workshop_id = $1', [
        req.workshopId,
      ]);
    }
    const result = await client.query(
      `INSERT INTO machines (
        workshop_id, name, laser_type, power_watts, bed_width_mm, bed_height_mm,
        cut_hourly_rate, engrave_hourly_rate, electricity_hourly_rate,
        tube_cost, tube_lifespan_hours, depreciation_hourly_rate,
        default_cut_speed_mm_min, is_default
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
      RETURNING *`,
      [
        req.workshopId,
        data.name,
        data.laser_type,
        data.power_watts,
        data.bed_width_mm,
        data.bed_height_mm,
        data.cut_hourly_rate,
        data.engrave_hourly_rate,
        data.electricity_hourly_rate,
        data.tube_cost,
        data.tube_lifespan_hours,
        data.depreciation_hourly_rate,
        data.default_cut_speed_mm_min,
        data.is_default,
      ]
    );
    await client.query('COMMIT');
    return res.status(201).json({ machine: formatMachine(result.rows[0]) });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    return next(err);
  } finally {
    client.release();
  }
});

// PUT /api/machines/:id (admin)
router.put('/:id', requireAdmin, async (req, res, next) => {
  if (!UUID_RE.test(req.params.id)) {
    return res.status(400).json({ error: 'Invalid machine ID.' });
  }
  const { data, error } = validateMachine(req.body);
  if (error) return res.status(400).json({ error });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    if (data.is_default) {
      await client.query('UPDATE machines SET is_default = FALSE WHERE workshop_id = $1', [
        req.workshopId,
      ]);
    }
    const result = await client.query(
      `UPDATE machines
       SET name = $1, laser_type = $2, power_watts = $3, bed_width_mm = $4, bed_height_mm = $5,
           cut_hourly_rate = $6, engrave_hourly_rate = $7, electricity_hourly_rate = $8,
           tube_cost = $9, tube_lifespan_hours = $10, depreciation_hourly_rate = $11,
           default_cut_speed_mm_min = $12, is_default = $13, updated_at = NOW()
       WHERE id = $14 AND workshop_id = $15
       RETURNING *`,
      [
        data.name,
        data.laser_type,
        data.power_watts,
        data.bed_width_mm,
        data.bed_height_mm,
        data.cut_hourly_rate,
        data.engrave_hourly_rate,
        data.electricity_hourly_rate,
        data.tube_cost,
        data.tube_lifespan_hours,
        data.depreciation_hourly_rate,
        data.default_cut_speed_mm_min,
        data.is_default,
        req.params.id,
        req.workshopId,
      ]
    );
    if (result.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Machine not found.' });
    }
    await client.query('COMMIT');
    return res.json({ machine: formatMachine(result.rows[0]) });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    return next(err);
  } finally {
    client.release();
  }
});

// DELETE /api/machines/:id (admin)
router.delete('/:id', requireAdmin, async (req, res, next) => {
  try {
    if (!UUID_RE.test(req.params.id)) {
      return res.status(400).json({ error: 'Invalid machine ID.' });
    }
    const result = await pool.query(
      'DELETE FROM machines WHERE id = $1 AND workshop_id = $2 RETURNING id',
      [req.params.id, req.workshopId]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Machine not found.' });
    }
    return res.json({ ok: true, id: result.rows[0].id });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
