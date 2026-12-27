const pool = require('../db/pool');

const AttachmentModel = {
  async listByQuote(quoteId, client = pool) {
    const res = await client.query(
      `SELECT id, filename, mime_type, size_bytes, data_url, created_at
       FROM quote_attachments
       WHERE quote_id = $1
       ORDER BY created_at ASC`,
      [quoteId]
    );
    return res.rows;
  },

  async create({ quoteId, workshopId, filename, mimeType, sizeBytes, dataUrl }, client = pool) {
    const res = await client.query(
      `INSERT INTO quote_attachments (quote_id, workshop_id, filename, mime_type, size_bytes, data_url)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id, filename, mime_type, size_bytes, data_url, created_at`,
      [quoteId, workshopId, filename, mimeType, sizeBytes, dataUrl]
    );
    return res.rows[0];
  },

  async remove(attId, quoteId, workshopId, client = pool) {
    const res = await client.query(
      `DELETE FROM quote_attachments
       WHERE id = $1 AND quote_id = $2 AND workshop_id = $3
       RETURNING id`,
      [attId, quoteId, workshopId]
    );
    return res.rows[0] || null;
  },
};

module.exports = AttachmentModel;
