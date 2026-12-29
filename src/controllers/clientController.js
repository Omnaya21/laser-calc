const ClientModel = require('../models/clientModel');

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function sanitizeClientBody(body) {
  const name = String(body.name || '').trim();
  if (!name) return { error: 'Client name is required.' };
  const email = String(body.email || '').trim().slice(0, 255);
  if (email && !EMAIL_RE.test(email)) {
    return { error: 'Please enter a valid email address.' };
  }
  return {
    data: {
      name: name.slice(0, 160),
      email,
      phone: String(body.phone || '').trim().slice(0, 60),
      tax_id: String(body.tax_id || '').trim().slice(0, 80),
      notes: String(body.notes || '').trim().slice(0, 2000),
    },
  };
}

const ClientController = {
  async list(req, res, next) {
    try {
      const search = String(req.query.q || '').trim();
      const clients = await ClientModel.listByWorkshop(req.workshopId, search);
      return res.json({ clients });
    } catch (err) {
      return next(err);
    }
  },

  async create(req, res, next) {
    try {
      const { data, error } = sanitizeClientBody(req.body);
      if (error) return res.status(400).json({ error });
      const client = await ClientModel.create(req.workshopId, data);
      return res.status(201).json({ client });
    } catch (err) {
      return next(err);
    }
  },

  async update(req, res, next) {
    try {
      if (!UUID_RE.test(req.params.id)) {
        return res.status(400).json({ error: 'Invalid client ID.' });
      }
      const { data, error } = sanitizeClientBody(req.body);
      if (error) return res.status(400).json({ error });
      const client = await ClientModel.update(req.params.id, req.workshopId, data);
      if (!client) return res.status(404).json({ error: 'Client not found.' });
      return res.json({ client });
    } catch (err) {
      return next(err);
    }
  },

  async remove(req, res, next) {
    try {
      if (!UUID_RE.test(req.params.id)) {
        return res.status(400).json({ error: 'Invalid client ID.' });
      }
      const removed = await ClientModel.remove(req.params.id, req.workshopId);
      if (!removed) return res.status(404).json({ error: 'Client not found.' });
      return res.json({ ok: true, id: removed.id });
    } catch (err) {
      return next(err);
    }
  },
};

module.exports = ClientController;
