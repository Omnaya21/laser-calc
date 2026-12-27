const pool = require('../db/pool');
const { DEFAULT_SETTINGS, DEFAULT_TIER_DISCOUNTS } = require('../db/defaults');

function format(row) {
  if (!row) return null;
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

const SettingsModel = {
  format,

  async findByWorkshop(workshopId, client = pool) {
    const res = await client.query(
      'SELECT * FROM workshop_settings WHERE workshop_id = $1',
      [workshopId]
    );
    return format(res.rows[0]);
  },

  async findBusinessIdentity(workshopId, client = pool) {
    const res = await client.query(
      'SELECT business_name, logo_data_url FROM workshop_settings WHERE workshop_id = $1',
      [workshopId]
    );
    return res.rows[0] || { business_name: 'My Laser Workshop', logo_data_url: null };
  },

  async getOrCreate(workshopId, client = pool) {
    const existing = await this.findByWorkshop(workshopId, client);
    if (existing) return existing;
    return this.upsert(workshopId, DEFAULT_SETTINGS, client);
  },

  async upsert(workshopId, data, client = pool) {
    const res = await client.query(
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
        workshopId,
        data.business_name,
        data.logo_data_url,
        data.currency_code,
        data.currency_symbol,
        data.cut_hourly_rate,
        data.engrave_hourly_rate,
        data.electricity_hourly_rate,
        data.labor_hourly_rate,
        data.depreciation_hourly_rate,
        data.default_margin_percent,
        data.tax_enabled_default,
        data.tax_rate_percent,
        data.setup_fee,
        data.minimum_job_charge,
        data.kerf_mm,
        data.sheet_margin_mm,
        data.billing_mode_default,
        JSON.stringify(data.tier_discounts || DEFAULT_TIER_DISCOUNTS),
      ]
    );
    return format(res.rows[0]);
  },
};

module.exports = SettingsModel;
