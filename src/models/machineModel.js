const pool = require('../db/pool');

function format(row) {
  if (!row) return null;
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

const MachineModel = {
  format,

  async listByWorkshop(workshopId, client = pool) {
    const res = await client.query(
      `SELECT * FROM machines
       WHERE workshop_id = $1
       ORDER BY is_default DESC, created_at ASC`,
      [workshopId]
    );
    return res.rows.map(format);
  },

  async findById(id, workshopId, client = pool) {
    const res = await client.query(
      'SELECT * FROM machines WHERE id = $1 AND workshop_id = $2',
      [id, workshopId]
    );
    return format(res.rows[0]);
  },

  async clearDefault(workshopId, client = pool) {
    await client.query('UPDATE machines SET is_default = FALSE WHERE workshop_id = $1', [
      workshopId,
    ]);
  },

  async create(workshopId, data, client = pool) {
    const res = await client.query(
      `INSERT INTO machines (
        workshop_id, name, laser_type, power_watts, bed_width_mm, bed_height_mm,
        cut_hourly_rate, engrave_hourly_rate, electricity_hourly_rate,
        tube_cost, tube_lifespan_hours, depreciation_hourly_rate,
        default_cut_speed_mm_min, is_default
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
      RETURNING *`,
      [
        workshopId,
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
    return format(res.rows[0]);
  },

  async update(id, workshopId, data, client = pool) {
    const res = await client.query(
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
        id,
        workshopId,
      ]
    );
    return format(res.rows[0]);
  },

  async remove(id, workshopId, client = pool) {
    const res = await client.query(
      'DELETE FROM machines WHERE id = $1 AND workshop_id = $2 RETURNING id',
      [id, workshopId]
    );
    return res.rows[0] || null;
  },
};

module.exports = MachineModel;
