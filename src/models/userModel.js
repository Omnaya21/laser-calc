const pool = require('../db/pool');

function sanitize(row) {
  if (!row) return null;
  return {
    id: row.id,
    workshop_id: row.workshop_id,
    name: row.name,
    email: row.email,
    role: row.role || 'admin',
    created_at: row.created_at,
  };
}

const UserModel = {
  sanitize,

  async findById(id, client = pool) {
    const res = await client.query(
      'SELECT id, workshop_id, name, email, role, created_at FROM users WHERE id = $1',
      [id]
    );
    return sanitize(res.rows[0]);
  },

  async findByEmailWithPassword(email, client = pool) {
    const res = await client.query(
      'SELECT id, workshop_id, name, email, role, password_hash, created_at FROM users WHERE email = $1',
      [email]
    );
    return res.rows[0] || null;
  },

  async findByEmail(email, client = pool) {
    const res = await client.query(
      'SELECT id, workshop_id, name, email, role, created_at FROM users WHERE email = $1',
      [email]
    );
    return sanitize(res.rows[0]);
  },

  async listByWorkshop(workshopId, client = pool) {
    const res = await client.query(
      `SELECT id, workshop_id, name, email, role, created_at
       FROM users
       WHERE workshop_id = $1
       ORDER BY created_at ASC`,
      [workshopId]
    );
    return res.rows.map(sanitize);
  },

  async create({ workshopId, name, email, passwordHash, role = 'operator' }, client = pool) {
    const res = await client.query(
      `INSERT INTO users (workshop_id, name, email, password_hash, role)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, workshop_id, name, email, role, created_at`,
      [workshopId, String(name).slice(0, 120), email, passwordHash, role]
    );
    return sanitize(res.rows[0]);
  },

  async updatePassword(userId, passwordHash, client = pool) {
    await client.query('UPDATE users SET password_hash = $1 WHERE id = $2', [
      passwordHash,
      userId,
    ]);
  },

  async updateRole(userId, workshopId, role, client = pool) {
    const res = await client.query(
      `UPDATE users
       SET role = $1
       WHERE id = $2 AND workshop_id = $3
       RETURNING id, workshop_id, name, email, role, created_at`,
      [role, userId, workshopId]
    );
    return sanitize(res.rows[0]);
  },

  async removeFromWorkshop(userId, workshopId, client = pool) {
    const res = await client.query(
      'DELETE FROM users WHERE id = $1 AND workshop_id = $2 RETURNING id',
      [userId, workshopId]
    );
    return res.rows[0] || null;
  },
};

module.exports = UserModel;
