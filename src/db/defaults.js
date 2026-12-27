// Default settings, machines, and 9-material catalog seeded for every new workshop.

const CURRENCY_OPTIONS = [
  { code: 'USD', symbol: '$', label: 'USD ($)' },
  { code: 'MXN', symbol: '$', label: 'MXN ($)' },
  { code: 'EUR', symbol: '€', label: 'EUR (€)' },
  { code: 'COP', symbol: '$', label: 'COP ($)' },
  { code: 'ARS', symbol: '$', label: 'ARS ($)' },
  { code: 'CLP', symbol: '$', label: 'CLP ($)' },
  { code: 'GBP', symbol: '£', label: 'GBP (£)' },
];

const DEFAULT_TIER_DISCOUNTS = [
  { min_qty: 10, discount_percent: 5 },
  { min_qty: 50, discount_percent: 10 },
  { min_qty: 100, discount_percent: 15 },
];

const DEFAULT_SETTINGS = {
  business_name: 'My Laser Workshop',
  logo_data_url: null,
  currency_code: 'USD',
  currency_symbol: '$',
  cut_hourly_rate: 25,
  engrave_hourly_rate: 30,
  electricity_hourly_rate: 1.5,
  labor_hourly_rate: 8,
  depreciation_hourly_rate: 0,
  default_margin_percent: 30,
  tax_enabled_default: false,
  tax_rate_percent: 0,
  setup_fee: 0,
  minimum_job_charge: 0,
  kerf_mm: 0.2,
  sheet_margin_mm: 5,
  billing_mode_default: 'area',
  tier_discounts: DEFAULT_TIER_DISCOUNTS,
};

const DEFAULT_MACHINES = [
  {
    name: '60W CO2 Laser (Default)',
    laser_type: 'CO2',
    power_watts: 60,
    bed_width_mm: 600,
    bed_height_mm: 400,
    cut_hourly_rate: 25,
    engrave_hourly_rate: 30,
    electricity_hourly_rate: 1.5,
    tube_cost: 400,
    tube_lifespan_hours: 2000,
    depreciation_hourly_rate: 0,
    default_cut_speed_mm_min: 600,
    is_default: true,
  },
  {
    name: '100W CO2 Production',
    laser_type: 'CO2',
    power_watts: 100,
    bed_width_mm: 1300,
    bed_height_mm: 900,
    cut_hourly_rate: 40,
    engrave_hourly_rate: 45,
    electricity_hourly_rate: 2.5,
    tube_cost: 900,
    tube_lifespan_hours: 3000,
    depreciation_hourly_rate: 0.3,
    default_cut_speed_mm_min: 950,
    is_default: false,
  },
  {
    name: 'Diode Laser 20W',
    laser_type: 'Diode',
    power_watts: 20,
    bed_width_mm: 400,
    bed_height_mm: 400,
    cut_hourly_rate: 15,
    engrave_hourly_rate: 18,
    electricity_hourly_rate: 0.4,
    tube_cost: 300,
    tube_lifespan_hours: 5000,
    depreciation_hourly_rate: 0.06,
    default_cut_speed_mm_min: 280,
    is_default: false,
  },
];

const DEFAULT_MATERIALS = [
  { name: 'Plywood 3mm', sheet_price: 18, thickness_mm: 3, sheet_width_mm: 600, sheet_height_mm: 400, waste_factor: 0.10, stock_sheets: 25, low_stock_threshold: 5 },
  { name: 'Plywood 6mm', sheet_price: 28, thickness_mm: 6, sheet_width_mm: 600, sheet_height_mm: 400, waste_factor: 0.10, stock_sheets: 15, low_stock_threshold: 5 },
  { name: 'Acrylic 3mm', sheet_price: 35, thickness_mm: 3, sheet_width_mm: 600, sheet_height_mm: 400, waste_factor: 0.08, stock_sheets: 18, low_stock_threshold: 4 },
  { name: 'Acrylic 5mm', sheet_price: 52, thickness_mm: 5, sheet_width_mm: 600, sheet_height_mm: 400, waste_factor: 0.08, stock_sheets: 10, low_stock_threshold: 3 },
  { name: 'MDF 3mm', sheet_price: 12, thickness_mm: 3, sheet_width_mm: 600, sheet_height_mm: 400, waste_factor: 0.12, stock_sheets: 30, low_stock_threshold: 8 },
  { name: 'MDF 6mm', sheet_price: 22, thickness_mm: 6, sheet_width_mm: 600, sheet_height_mm: 400, waste_factor: 0.12, stock_sheets: 20, low_stock_threshold: 5 },
  { name: 'Leather 2mm', sheet_price: 40, thickness_mm: 2, sheet_width_mm: 500, sheet_height_mm: 350, waste_factor: 0.15, stock_sheets: 10, low_stock_threshold: 3 },
  { name: 'Cardboard 2mm', sheet_price: 6, thickness_mm: 2, sheet_width_mm: 700, sheet_height_mm: 500, waste_factor: 0.10, stock_sheets: 40, low_stock_threshold: 10 },
  { name: 'Steel Sheet 1mm', sheet_price: 75, thickness_mm: 1, sheet_width_mm: 500, sheet_height_mm: 300, waste_factor: 0.05, stock_sheets: 6, low_stock_threshold: 2 },
];

const QUOTE_STATUSES = [
  'draft',
  'sent',
  'approved',
  'in_production',
  'completed',
  'rejected',
];

async function seedWorkshopDefaults(client, workshopId, ownerUserId = null) {
  await client.query(
    `INSERT INTO workshop_settings (
      workshop_id, business_name, logo_data_url, currency_code, currency_symbol,
      cut_hourly_rate, engrave_hourly_rate, electricity_hourly_rate,
      labor_hourly_rate, depreciation_hourly_rate, default_margin_percent,
      tax_enabled_default, tax_rate_percent, setup_fee, minimum_job_charge,
      kerf_mm, sheet_margin_mm, billing_mode_default, tier_discounts
    ) VALUES (
      $1, $2, $3, $4, $5,
      $6, $7, $8,
      $9, $10, $11,
      $12, $13, $14, $15,
      $16, $17, $18, $19::jsonb
    )
    ON CONFLICT (workshop_id) DO NOTHING`,
    [
      workshopId,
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

  const existingMachines = await client.query(
    'SELECT COUNT(*)::int AS cnt FROM machines WHERE workshop_id = $1',
    [workshopId]
  );
  if (existingMachines.rows[0].cnt === 0) {
    for (const mc of DEFAULT_MACHINES) {
      await client.query(
        `INSERT INTO machines (
          workshop_id, name, laser_type, power_watts, bed_width_mm, bed_height_mm,
          cut_hourly_rate, engrave_hourly_rate, electricity_hourly_rate,
          tube_cost, tube_lifespan_hours, depreciation_hourly_rate,
          default_cut_speed_mm_min, is_default
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
        [
          workshopId,
          mc.name,
          mc.laser_type,
          mc.power_watts,
          mc.bed_width_mm,
          mc.bed_height_mm,
          mc.cut_hourly_rate,
          mc.engrave_hourly_rate,
          mc.electricity_hourly_rate,
          mc.tube_cost,
          mc.tube_lifespan_hours,
          mc.depreciation_hourly_rate,
          mc.default_cut_speed_mm_min,
          mc.is_default,
        ]
      );
    }
  }

  const existingMaterials = await client.query(
    'SELECT COUNT(*)::int AS cnt FROM materials WHERE workshop_id = $1',
    [workshopId]
  );
  if (existingMaterials.rows[0].cnt === 0) {
    for (const m of DEFAULT_MATERIALS) {
      await client.query(
        `INSERT INTO materials (
          user_id, workshop_id, name, sheet_price, thickness_mm,
          sheet_width_mm, sheet_height_mm, waste_factor, stock_sheets, low_stock_threshold
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [
          ownerUserId,
          workshopId,
          m.name,
          m.sheet_price,
          m.thickness_mm,
          m.sheet_width_mm,
          m.sheet_height_mm,
          m.waste_factor,
          m.stock_sheets,
          m.low_stock_threshold,
        ]
      );
    }
  }
}

module.exports = {
  CURRENCY_OPTIONS,
  DEFAULT_TIER_DISCOUNTS,
  DEFAULT_SETTINGS,
  DEFAULT_MACHINES,
  DEFAULT_MATERIALS,
  QUOTE_STATUSES,
  seedWorkshopDefaults,
};
