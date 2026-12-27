const MaterialModel = require('../models/materialModel');

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function validateMaterial(body) {
  const name = String(body.name || '').trim();
  const sheet_price = Number(body.sheet_price);
  const thickness_mm = Number(body.thickness_mm);
  const sheet_width_mm = Number(body.sheet_width_mm);
  const sheet_height_mm = Number(body.sheet_height_mm);
  const waste_factor = Number(body.waste_factor);
  const stock_sheets = body.stock_sheets !== undefined ? Number(body.stock_sheets) : 20;
  const low_stock_threshold =
    body.low_stock_threshold !== undefined ? Number(body.low_stock_threshold) : 5;

  if (!name) return { error: 'Material name is required.' };
  if (!Number.isFinite(sheet_price) || sheet_price < 0) return { error: 'Sheet price must be 0 or greater.' };
  if (!Number.isFinite(thickness_mm) || thickness_mm < 0) return { error: 'Thickness must be 0 or greater.' };
  if (!Number.isFinite(sheet_width_mm) || sheet_width_mm <= 0) return { error: 'Sheet width must be greater than 0.' };
  if (!Number.isFinite(sheet_height_mm) || sheet_height_mm <= 0) return { error: 'Sheet height must be greater than 0.' };
  if (!Number.isFinite(waste_factor) || waste_factor < 0) return { error: 'Waste factor must be 0 or greater.' };
  if (!Number.isFinite(stock_sheets) || stock_sheets < 0) return { error: 'Stock sheets must be 0 or greater.' };
  if (!Number.isFinite(low_stock_threshold) || low_stock_threshold < 0) {
    return { error: 'Low stock threshold must be 0 or greater.' };
  }

  return {
    data: {
      name: name.slice(0, 160),
      sheet_price,
      thickness_mm,
      sheet_width_mm,
      sheet_height_mm,
      waste_factor,
      stock_sheets,
      low_stock_threshold,
    },
  };
}

const MaterialController = {
  async list(req, res, next) {
    try {
      const materials = await MaterialModel.listByWorkshop(req.workshopId);
      return res.json({ materials });
    } catch (err) {
      return next(err);
    }
  },

  async create(req, res, next) {
    try {
      const { data, error } = validateMaterial(req.body);
      if (error) return res.status(400).json({ error });
      const material = await MaterialModel.create(req.workshopId, req.user.id, data);
      return res.status(201).json({ material });
    } catch (err) {
      return next(err);
    }
  },

  async update(req, res, next) {
    try {
      if (!UUID_RE.test(req.params.id)) {
        return res.status(400).json({ error: 'Invalid material ID.' });
      }
      const { data, error } = validateMaterial(req.body);
      if (error) return res.status(400).json({ error });
      const material = await MaterialModel.update(req.params.id, req.workshopId, data);
      if (!material) return res.status(404).json({ error: 'Material not found.' });
      return res.json({ material });
    } catch (err) {
      return next(err);
    }
  },

  async adjustStock(req, res, next) {
    try {
      if (!UUID_RE.test(req.params.id)) {
        return res.status(400).json({ error: 'Invalid material ID.' });
      }
      const delta = Number(req.body.delta);
      const absolute = req.body.stock_sheets !== undefined ? Number(req.body.stock_sheets) : null;

      let material = null;
      if (absolute !== null && Number.isFinite(absolute) && absolute >= 0) {
        material = await MaterialModel.setStock(req.params.id, req.workshopId, absolute);
      } else if (Number.isFinite(delta)) {
        material = await MaterialModel.adjustStock(req.params.id, req.workshopId, delta);
      } else {
        return res.status(400).json({ error: 'Provide either delta or stock_sheets.' });
      }

      if (!material) return res.status(404).json({ error: 'Material not found.' });
      return res.json({ material });
    } catch (err) {
      return next(err);
    }
  },

  async remove(req, res, next) {
    try {
      if (!UUID_RE.test(req.params.id)) {
        return res.status(400).json({ error: 'Invalid material ID.' });
      }
      const removed = await MaterialModel.remove(req.params.id, req.workshopId);
      if (!removed) return res.status(404).json({ error: 'Material not found.' });
      return res.json({ ok: true, id: removed.id });
    } catch (err) {
      return next(err);
    }
  },
};

module.exports = MaterialController;
