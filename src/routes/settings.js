const express = require('express');
const pool = require('../db/pool');
const { requireApiAuth, requireAdmin } = require('../middleware/auth');
const { CURRENCY_OPTIONS, DEFAULT_SETTINGS, DEFAULT_TIER_DISCOUNTS } = require('../db/defaults');
const { normalizeTierDiscounts } = require('../lib/calculator');

const router = express.Router();
router.use(requireApiAuth);

function formatSettings(row) {
  return {
    business_name: row.business_name,
    logo_data_url: row.logo_data_url || null,
    currency_code: row.currency_code,
    currency_symbol: row.currency_symbol,
    cut_hourly_rate: Number(row.cut_hourly_rate),
    engrave_hourly_rate: Number(row.engrave_hourly_rate),
    electricity_hourly_rate: Number(row.electricity_hourly_rate),
    labor_hourly_rate: Number(row.labor_hourly_rate),
    depreciation_hourly_rate: Number(row.depreciation_hourly_rate || 0),
    default_margin_percent: Number(row.default_margin_percent),
    tax_enabled_default: Boolean(row.tax_enabled_default),
    tax_rate_percent: Number(row.tax_rate_percent || 0),
    setup_fee: Number(row.setup_fee || 0),
    minimum_job_charge: Number(row.minimum_job_charge || 0),
    kerf_mm: Number(row.kerf_mm ?? 0.2),
    sheet_margin_mm: Number(row.sheet_margin_mm ?? 5),
    billing_mode_default: row.billing_mode_default === 'full_sheet' ? 'full_sheet' : 'area',
    tier_discounts: Array.isArray(row.tier_discounts) ? row.tier_discounts : DEFAULT_TIER_DISCOUNTS,
    updated_at: row.updated_at,
  };
}

function parseNonNegative(value, fieldName, fallback = 0) {
  const raw = value === undefined || value === null || value === '' ? fallback : value;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) {
    return { error: `${fieldName} must be a number greater than or equal to 0.` };
  }
  return { value: n };
}

// GET /api/settings
router.get('/', async (req, res, next) => {
  try {
    let result = await pool.query(
      'SELECT * FROM workshop_settings WHERE workshop_id = $1',
      [req.workshopId]
    );
    if (result.rows.length === 0) {
      result = await pool.query(
        `INSERT INTO workshop_settings (
          workshop_id, business_name, logo_data_url, currency_code, currency_symbol,
          cut_hourly_rate, engrave_hourly_rate, electricity_hourly_rate,
          labor_hourly_rate, depreciation_hourly_rate, default_margin_percent,
          tax_enabled_default, tax_rate_percent, setup_fee, minimum_job_charge,
          kerf_mm, sheet_margin_mm, billing_mode_default, tier_discounts
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19::jsonb)
        RETURNING *`,
        [
          req.workshopId,
          DEFAULT_SETTINGS.business_name,
          DEFAULT_SETTINGS.logo_data_url,
          DEFAULT_SETTINGS.currency_code,
          DEFAULT_SETTINGS.currency_symbol,
          DEFAULT_SETTINGS.cut_hourly_rate,
          DEFAULT_SETTINGS.engrave_hourly_rate,
          DEFAULT_SETTINGS.electricity_hourly_rate,
          DEFAULT_SETTINGS.labor_hourly_rate,
          DEFAULT_SETTINGS.depreciation_hourly_rate,
          DEFAULT_SETTINGS.default_margin_percent,
          DEFAULT_SETTINGS.tax_enabled_default,
          DEFAULT_SETTINGS.tax_rate_percent,
          DEFAULT_SETTINGS.setup_fee,
          DEFAULT_SETTINGS.minimum_job_charge,
          DEFAULT_SETTINGS.kerf_mm,
          DEFAULT_SETTINGS.sheet_margin_mm,
          DEFAULT_SETTINGS.billing_mode_default,
          JSON.stringify(DEFAULT_SETTINGS.tier_discounts),
        ]
      );
    }

    return res.json({
      settings: formatSettings(result.rows[0]),
      currencies: CURRENCY_OPTIONS,
    });
  } catch (err) {
    return next(err);
  }
});

// PUT /api/settings (admin only)
router.put('/', requireAdmin, async (req, res, next) => {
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

    const cutRate = parseNonNegative(req.body.cut_hourly_rate, 'Cut hourly rate');
    if (cutRate.error) return res.status(400).json({ error: cutRate.error });
    const engraveRate = parseNonNegative(req.body.engrave_hourly_rate, 'Engrave hourly rate');
    if (engraveRate.error) return res.status(400).json({ error: engraveRate.error });
    const electricityRate = parseNonNegative(req.body.electricity_hourly_rate, 'Electricity rate');
    if (electricityRate.error) return res.status(400).json({ error: electricityRate.error });
    const laborRate = parseNonNegative(req.body.labor_hourly_rate, 'Labor rate');
    if (laborRate.error) return res.status(400).json({ error: laborRate.error });
    const depRate = parseNonNegative(req.body.depreciation_hourly_rate, 'Depreciation rate', 0);
    if (depRate.error) return res.status(400).json({ error: depRate.error });
    const defaultMargin = parseNonNegative(req.body.default_margin_percent, 'Default margin');
    if (defaultMargin.error) return res.status(400).json({ error: defaultMargin.error });
    const taxRate = parseNonNegative(req.body.tax_rate_percent, 'Tax rate', 0);
    if (taxRate.error) return res.status(400).json({ error: taxRate.error });
    const setupFee = parseNonNegative(req.body.setup_fee, 'Setup fee', 0);
    if (setupFee.error) return res.status(400).json({ error: setupFee.error });
    const minCharge = parseNonNegative(req.body.minimum_job_charge, 'Minimum job charge', 0);
    if (minCharge.error) return res.status(400).json({ error: minCharge.error });
    const kerfMm = parseNonNegative(req.body.kerf_mm, 'Kerf (mm)', 0.2);
    if (kerfMm.error) return res.status(400).json({ error: kerfMm.error });
    const sheetMarginMm = parseNonNegative(req.body.sheet_margin_mm, 'Sheet margin (mm)', 5);
    if (sheetMarginMm.error) return res.status(400).json({ error: sheetMarginMm.error });

    const taxEnabledDefault = Boolean(req.body.tax_enabled_default);
    const billingModeDefault = req.body.billing_mode_default === 'full_sheet' ? 'full_sheet' : 'area';
    const tierDiscounts = req.body.tier_discounts
      ? normalizeTierDiscounts(req.body.tier_discounts)
      : DEFAULT_TIER_DISCOUNTS;

    const result = await pool.query(
      `INSERT INTO workshop_settings (
        workshop_id, business_name, logo_data_url, currency_code, currency_symbol,
        cut_hourly_rate, engrave_hourly_rate, electricity_hourly_rate,
        labor_hourly_rate, depreciation_hourly_rate, default_margin_percent,
        tax_enabled_default, tax_rate_percent, setup_fee, minimum_job_charge,
        kerf_mm, sheet_margin_mm, billing_mode_default, tier_discounts, updated_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19::jsonb,NOW())
      ON CONFLICT (workshop_id) DO UPDATE SET
        business_name = EXCLUDED.business_name,
        logo_data_url = EXCLUDED.logo_data_url,
        currency_code = EXCLUDED.currency_code,
        currency_symbol = EXCLUDED.currency_symbol,
        cut_hourly_rate = EXCLUDED.cut_hourly_rate,
        engrave_hourly_rate = EXCLUDED.engrave_hourly_rate,
        electricity_hourly_rate = EXCLUDED.electricity_hourly_rate,
        labor_hourly_rate = EXCLUDED.labor_hourly_rate,
        depreciation_hourly_rate = EXCLUDED.depreciation_hourly_rate,
        default_margin_percent = EXCLUDED.default_margin_percent,
        tax_enabled_default = EXCLUDED.tax_enabled_default,
        tax_rate_percent = EXCLUDED.tax_rate_percent,
        setup_fee = EXCLUDED.setup_fee,
        minimum_job_charge = EXCLUDED.minimum_job_charge,
        kerf_mm = EXCLUDED.kerf_mm,
        sheet_margin_mm = EXCLUDED.sheet_margin_mm,
        billing_mode_default = EXCLUDED.billing_mode_default,
        tier_discounts = EXCLUDED.tier_discounts,
        updated_at = NOW()
      RETURNING *`,
      [
        req.workshopId,
        businessName.slice(0, 160),
        logoDataUrl,
        currencyCode,
        currencySymbol,
        cutRate.value,
        engraveRate.value,
        electricityRate.value,
        laborRate.value,
        depRate.value,
        defaultMargin.value,
        taxEnabledDefault,
        taxRate.value,
        setupFee.value,
        minCharge.value,
        kerfMm.value,
        sheetMarginMm.value,
        billingModeDefault,
        JSON.stringify(tierDiscounts),
      ]
    );

    await pool.query('UPDATE workshops SET name = $1 WHERE id = $2', [
      businessName.slice(0, 160),
      req.workshopId,
    ]);

    return res.json({ settings: formatSettings(result.rows[0]) });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
