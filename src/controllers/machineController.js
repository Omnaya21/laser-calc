const pool = require('../db/pool');
const MachineModel = require('../models/machineModel');

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function validateMachine(body) {
  const name = String(body.name || '').trim();
  const laser_type = String(body.laser_type || 'CO2').trim().slice(0, 60);
  const power_watts_raw = Number(body.power_watts || 0);
  const bed_width_mm = Number(body.bed_width_mm);
  const bed_height_mm = Number(body.bed_height_mm);
  const cut_hourly_rate = Number(body.cut_hourly_rate);
  const engrave_hourly_rate = Number(body.engrave_hourly_rate);
  const electricity_hourly_rate = Number(body.electricity_hourly_rate || 0);
  const tube_cost_raw = Number(body.tube_cost || 0);
  const tube_lifespan_raw = Number(body.tube_lifespan_hours || 0);

  if (!name) return { error: 'Machine name is required.' };
  if (!Number.isFinite(power_watts_raw) || power_watts_raw < 0) {
    return { error: 'Power (watts) must be 0 or greater.' };
  }
  if (!Number.isFinite(tube_cost_raw) || tube_cost_raw < 0) {
    return { error: 'Tube cost must be 0 or greater.' };
  }
  if (!Number.isFinite(tube_lifespan_raw) || tube_lifespan_raw < 0) {
    return { error: 'Tube lifespan hours must be 0 or greater.' };
  }
  const power_watts = Math.floor(power_watts_raw);
  const tube_cost = tube_cost_raw;
  const tube_lifespan_hours = tube_lifespan_raw;

  const explicitDep = body.depreciation_hourly_rate;
  let depreciation_hourly_rate = 0;
  if (explicitDep !== undefined && explicitDep !== '') {
    const depNum = Number(explicitDep);
    if (!Number.isFinite(depNum) || depNum < 0) {
      return { error: 'Depreciation hourly rate must be 0 or greater.' };
    }
    depreciation_hourly_rate = depNum;
  } else if (tube_lifespan_hours > 0) {
    depreciation_hourly_rate = Number((tube_cost / tube_lifespan_hours).toFixed(4));
  }
  const default_cut_speed_mm_min = Number(body.default_cut_speed_mm_min || 600);
  const is_default = Boolean(body.is_default);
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

const MachineController = {
  async list(req, res, next) {
    try {
      const machines = await MachineModel.listByWorkshop(req.workshopId);
      return res.json({ machines });
    } catch (err) {
      return next(err);
    }
  },

  async create(req, res, next) {
    const { data, error } = validateMachine(req.body);
    if (error) return res.status(400).json({ error });

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      if (data.is_default) await MachineModel.clearDefault(req.workshopId, client);
      const machine = await MachineModel.create(req.workshopId, data, client);
      await client.query('COMMIT');
      return res.status(201).json({ machine });
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      return next(err);
    } finally {
      client.release();
    }
  },

  async update(req, res, next) {
    if (!UUID_RE.test(req.params.id)) {
      return res.status(400).json({ error: 'Invalid machine ID.' });
    }
    const { data, error } = validateMachine(req.body);
    if (error) return res.status(400).json({ error });

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      if (data.is_default) await MachineModel.clearDefault(req.workshopId, client);
      const machine = await MachineModel.update(req.params.id, req.workshopId, data, client);
      if (!machine) {
        await client.query('ROLLBACK');
        return res.status(404).json({ error: 'Machine not found.' });
      }
      await client.query('COMMIT');
      return res.json({ machine });
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      return next(err);
    } finally {
      client.release();
    }
  },

  async remove(req, res, next) {
    try {
      if (!UUID_RE.test(req.params.id)) {
        return res.status(400).json({ error: 'Invalid machine ID.' });
      }
      const removed = await MachineModel.remove(req.params.id, req.workshopId);
      if (!removed) return res.status(404).json({ error: 'Machine not found.' });
      return res.json({ ok: true, id: removed.id });
    } catch (err) {
      return next(err);
    }
  },
};

module.exports = MachineController;
