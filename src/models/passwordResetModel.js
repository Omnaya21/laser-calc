const pool = require('../db/pool');

const PasswordResetModel = {
  async create({ userId, tokenHash, expiresAt }, client = pool) {
    const res = await client.query(
      `INSERT INTO password_reset_tokens (user_id, token_hash, expires_at)
       VALUES ($1, $2, $3)
       RETURNING id, user_id, expires_at`,
      [userId, tokenHash, expiresAt]
    );
    return res.rows[0];
  },

  async findByHash(tokenHash, client = pool) {
    const res = await client.query(
      `SELECT id, user_id, expires_at, used_at
       FROM password_reset_tokens
       WHERE token_hash = $1`,
      [tokenHash]
    );
    return res.rows[0] || null;
  },

  async markUsed(tokenId, client = pool) {
    await client.query(
      'UPDATE password_reset_tokens SET used_at = NOW() WHERE id = $1',
      [tokenId]
    );
  },
};

module.exports = PasswordResetModel;
