const pool = require('../db/pool');

function format(row) {
  if (!row) return null;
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

const MaterialModel = {
  format,

  async listByWorkshop(workshopId, client = pool) {
    const res = await client.query(
      'SELECT * FROM materials WHERE workshop_id = $1 ORDER BY created_at ASC, name ASC',
      [workshopId]
    );
    return res.rows.map(format);
  },

  async findById(id, workshopId, client = pool) {
    const res = await client.query(
      'SELECT * FROM materials WHERE id = $1 AND workshop_id = $2',
      [id, workshopId]
    );
    return format(res.rows[0]);
  },

  async create(workshopId, userId, data, client = pool) {
    const res = await client.query(
      `INSERT INTO materials (
        user_id, workshop_id, name, sheet_price, thickness_mm,
        sheet_width_mm, sheet_height_mm, waste_factor, stock_sheets, low_stock_threshold
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
      RETURNING *`,
      [
        userId,
        workshopId,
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
    return format(res.rows[0]);
  },

  async update(id, workshopId, data, client = pool) {
    const res = await client.query(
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
        id,
        workshopId,
      ]
    );
    return format(res.rows[0]);
  },

  async setStock(id, workshopId, absoluteStock, client = pool) {
    const res = await client.query(
      `UPDATE materials SET stock_sheets = $1, updated_at = NOW()
       WHERE id = $2 AND workshop_id = $3 RETURNING *`,
      [absoluteStock, id, workshopId]
    );
    return format(res.rows[0]);
  },

  async adjustStock(id, workshopId, delta, client = pool) {
    const res = await client.query(
      `UPDATE materials SET stock_sheets = GREATEST(0, stock_sheets + $1), updated_at = NOW()
       WHERE id = $2 AND workshop_id = $3 RETURNING *`,
      [delta, id, workshopId]
    );
    return format(res.rows[0]);
  },

  async remove(id, workshopId, client = pool) {
    const res = await client.query(
      'DELETE FROM materials WHERE id = $1 AND workshop_id = $2 RETURNING id',
      [id, workshopId]
    );
    return res.rows[0] || null;
  },
};

module.exports = MaterialModel;
