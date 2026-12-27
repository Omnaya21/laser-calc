const SettingsModel = require('../models/settingsModel');
const WorkshopModel = require('../models/workshopModel');
const { CURRENCY_OPTIONS, DEFAULT_TIER_DISCOUNTS } = require('../db/defaults');
const { normalizeTierDiscounts } = require('../lib/calculator');

function parseNonNegative(value, fieldName, fallback = 0) {
  const raw = value === undefined || value === null || value === '' ? fallback : value;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) {
    return { error: `${fieldName} must be a number greater than or equal to 0.` };
  }
  return { value: n };
}

const SettingsController = {
  async get(req, res, next) {
    try {
      const settings = await SettingsModel.getOrCreate(req.workshopId);
      return res.json({ settings, currencies: CURRENCY_OPTIONS });
    } catch (err) {
      return next(err);
    }
  },

  async update(req, res, next) {
    try {
      const businessName = String(req.body.business_name || '').trim() || 'My Laser Workshop';
      const currencyCode = String(req.body.currency_code || 'USD').trim().toUpperCase().slice(0, 10);
      const currencySymbol = String(req.body.currency_symbol || '$').trim().slice(0, 8) || '$';

      let logoDataUrl = null;
      if (req.body.logo_data_url) {
        const rawLogo = String(req.body.logo_data_url);
        if (!/^data:image\/(png|jpeg|jpg|webp|svg\+xml);base64,/.test(rawLogo)) {
          return res.status(400).json({ error: 'Logo must be a PNG, JPG, WebP, or SVG image.' });
        }
        if (rawLogo.length > 2 * 1024 * 1024) {
          return res.status(400).json({ error: 'Logo file is too large after compression.' });
        }
        logoDataUrl = rawLogo;
      }

      const checks = [
        ['cut_hourly_rate', parseNonNegative(req.body.cut_hourly_rate, 'Cut hourly rate')],
        ['engrave_hourly_rate', parseNonNegative(req.body.engrave_hourly_rate, 'Engrave hourly rate')],
        ['electricity_hourly_rate', parseNonNegative(req.body.electricity_hourly_rate, 'Electricity rate')],
        ['labor_hourly_rate', parseNonNegative(req.body.labor_hourly_rate, 'Labor rate')],
        ['depreciation_hourly_rate', parseNonNegative(req.body.depreciation_hourly_rate, 'Depreciation rate', 0)],
        ['default_margin_percent', parseNonNegative(req.body.default_margin_percent, 'Default margin')],
        ['tax_rate_percent', parseNonNegative(req.body.tax_rate_percent, 'Tax rate', 0)],
        ['setup_fee', parseNonNegative(req.body.setup_fee, 'Setup fee', 0)],
        ['minimum_job_charge', parseNonNegative(req.body.minimum_job_charge, 'Minimum job charge', 0)],
        ['kerf_mm', parseNonNegative(req.body.kerf_mm, 'Kerf (mm)', 0.2)],
        ['sheet_margin_mm', parseNonNegative(req.body.sheet_margin_mm, 'Sheet margin (mm)', 5)],
      ];

      const numeric = {};
      for (const [key, result] of checks) {
        if (result.error) return res.status(400).json({ error: result.error });
        numeric[key] = result.value;
      }

      const settings = await SettingsModel.upsert(req.workshopId, {
        business_name: businessName.slice(0, 160),
        logo_data_url: logoDataUrl,
        currency_code: currencyCode,
        currency_symbol: currencySymbol,
        ...numeric,
        tax_enabled_default: Boolean(req.body.tax_enabled_default),
        billing_mode_default: req.body.billing_mode_default === 'full_sheet' ? 'full_sheet' : 'area',
        tier_discounts: req.body.tier_discounts
          ? normalizeTierDiscounts(req.body.tier_discounts)
          : DEFAULT_TIER_DISCOUNTS,
      });

      await WorkshopModel.updateName(req.workshopId, businessName);
      return res.json({ settings });
    } catch (err) {
      return next(err);
    }
  },
};

module.exports = SettingsController;
