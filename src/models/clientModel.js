const pool = require('../db/pool');

function format(row) {
  if (!row) return null;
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

const ClientModel = {
  format,

  async listByWorkshop(workshopId, search = '', client = pool) {
    const params = [workshopId];
    let where = 'WHERE c.workshop_id = $1';
    if (search) {
      const escapedSearch = search.replace(/[\\%_]/g, '\\$&');
      params.push(`%${escapedSearch}%`);
      where += ` AND (c.name ILIKE $2 ESCAPE '\\' OR c.email ILIKE $2 ESCAPE '\\' OR c.phone ILIKE $2 ESCAPE '\\' OR c.tax_id ILIKE $2 ESCAPE '\\')`;
    }
    const res = await client.query(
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
    return res.rows.map(format);
  },

  async findById(id, workshopId, client = pool) {
    const res = await client.query(
      'SELECT * FROM clients WHERE id = $1 AND workshop_id = $2',
      [id, workshopId]
    );
    return format(res.rows[0]);
  },

  async create(workshopId, data, client = pool) {
    const res = await client.query(
      `INSERT INTO clients (workshop_id, name, email, phone, tax_id, notes)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [workshopId, data.name, data.email, data.phone, data.tax_id, data.notes]
    );
    return format(res.rows[0]);
  },

  async update(id, workshopId, data, client = pool) {
    const res = await client.query(
      `UPDATE clients
       SET name = $1, email = $2, phone = $3, tax_id = $4, notes = $5, updated_at = NOW()
       WHERE id = $6 AND workshop_id = $7
       RETURNING *`,
      [data.name, data.email, data.phone, data.tax_id, data.notes, id, workshopId]
    );
    return format(res.rows[0]);
  },

  async remove(id, workshopId, client = pool) {
    const res = await client.query(
      'DELETE FROM clients WHERE id = $1 AND workshop_id = $2 RETURNING id',
      [id, workshopId]
    );
    return res.rows[0] || null;
  },
};

module.exports = ClientModel;
