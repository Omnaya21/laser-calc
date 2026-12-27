const pool = require('../db/pool');
const QuoteModel = require('../models/quoteModel');
const SettingsModel = require('../models/settingsModel');
const MaterialModel = require('../models/materialModel');

const PublicQuoteController = {
  async getByToken(req, res, next) {
    try {
      const token = String(req.params.token || '').trim();
      if (!token || token.length < 16) {
        return res.status(400).json({ error: 'Invalid share token.' });
      }
      const quote = await QuoteModel.findPublicByToken(token);
      if (!quote) return res.status(404).json({ error: 'Shared quote link not found.' });

      if (quote.share_expires_at && new Date(quote.share_expires_at).getTime() < Date.now()) {
        return res.status(410).json({ error: 'This quote link has expired.' });
      }

      const business = await SettingsModel.findBusinessIdentity(quote.workshop_id);
      delete quote.workshop_id;
      return res.json({ quote, business });
    } catch (err) {
      return next(err);
    }
  },

  async approve(req, res, next) {
    const token = String(req.params.token || '').trim();
    const approverName = String(req.body.approver_name || '').trim().slice(0, 160) || 'Client';
    if (!token || token.length < 16) {
      return res.status(400).json({ error: 'Invalid share token.' });
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const q = await QuoteModel.findByShareTokenForUpdate(token, client);
      if (!q) {
        await client.query('ROLLBACK');
        return res.status(404).json({ error: 'Shared quote link not found.' });
      }
      if (q.share_expires_at && new Date(q.share_expires_at).getTime() < Date.now()) {
        await client.query('ROLLBACK');
        return res.status(410).json({ error: 'This quote link has expired.' });
      }

      let stockDeducted = q.stock_deducted;
      let sheetsDeducted = Number(q.sheets_deducted || 0);
      if (!q.stock_deducted && q.material_id) {
        const sheetsToDeduct =
          q.billing_mode === 'full_sheet'
            ? Math.max(1, Number(q.sheets_needed || 1))
            : Math.max(0.01, Number(q.utilization_percent || 0) / 100);
        const amount = Number(sheetsToDeduct.toFixed(2));
        await MaterialModel.adjustStock(q.material_id, q.workshop_id, -amount, client);
        stockDeducted = true;
        sheetsDeducted = amount;
      }

      const updated = await QuoteModel.markApprovedByClient(
        q.id,
        { approverName, stockDeducted, sheetsDeducted },
        client
      );
      await client.query('COMMIT');
      return res.json({ ok: true, quote: updated });
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      return next(err);
    } finally {
      client.release();
    }
  },
};

module.exports = PublicQuoteController;
