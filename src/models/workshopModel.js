const pool = require('../db/pool');

const WorkshopModel = {
  async create(name, client = pool) {
    const res = await client.query(
      'INSERT INTO workshops (name) VALUES ($1) RETURNING id, name, created_at',
      [String(name || 'My Laser Workshop').slice(0, 160)]
    );
    return res.rows[0];
  },

  async updateName(workshopId, name, client = pool) {
    const res = await client.query(
      'UPDATE workshops SET name = $1 WHERE id = $2 RETURNING id, name',
      [String(name || 'My Laser Workshop').slice(0, 160), workshopId]
    );
    return res.rows[0] || null;
  },
};

module.exports = WorkshopModel;
