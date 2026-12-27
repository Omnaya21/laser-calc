-- Enable UUID generation (built into PostgreSQL 13+ via gen_random_uuid)
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Workspaces / Workshops (enables multi-user teams & roles per workshop)
CREATE TABLE IF NOT EXISTS workshops (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(160) NOT NULL DEFAULT 'My Laser Workshop',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Authenticated users
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workshop_id UUID REFERENCES workshops(id) ON DELETE CASCADE,
  name VARCHAR(120) NOT NULL,
  email VARCHAR(255) NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role VARCHAR(20) NOT NULL DEFAULT 'admin' CHECK (role IN ('admin', 'operator')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Safe migrations for existing v1 databases
ALTER TABLE users ADD COLUMN IF NOT EXISTS workshop_id UUID REFERENCES workshops(id) ON DELETE CASCADE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS role VARCHAR(20) NOT NULL DEFAULT 'admin';
CREATE INDEX IF NOT EXISTS idx_users_workshop_id ON users(workshop_id);

-- 3. Password reset tokens (stores SHA-256 hash only)
CREATE TABLE IF NOT EXISTS password_reset_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash CHAR(64) NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_reset_tokens_user ON password_reset_tokens(user_id);

-- 4. Per-workshop settings, rates, tax, fees & bulk tiers
CREATE TABLE IF NOT EXISTS workshop_settings (
  workshop_id UUID PRIMARY KEY REFERENCES workshops(id) ON DELETE CASCADE,
  business_name VARCHAR(160) NOT NULL DEFAULT 'My Laser Workshop',
  logo_data_url TEXT,
  currency_code VARCHAR(10) NOT NULL DEFAULT 'USD',
  currency_symbol VARCHAR(8) NOT NULL DEFAULT '$',
  cut_hourly_rate NUMERIC(12, 4) NOT NULL DEFAULT 25.0000 CHECK (cut_hourly_rate >= 0),
  engrave_hourly_rate NUMERIC(12, 4) NOT NULL DEFAULT 30.0000 CHECK (engrave_hourly_rate >= 0),
  electricity_hourly_rate NUMERIC(12, 4) NOT NULL DEFAULT 1.5000 CHECK (electricity_hourly_rate >= 0),
  labor_hourly_rate NUMERIC(12, 4) NOT NULL DEFAULT 8.0000 CHECK (labor_hourly_rate >= 0),
  depreciation_hourly_rate NUMERIC(12, 4) NOT NULL DEFAULT 0.0000 CHECK (depreciation_hourly_rate >= 0),
  default_margin_percent NUMERIC(8, 2) NOT NULL DEFAULT 30.00 CHECK (default_margin_percent >= 0),
  tax_enabled_default BOOLEAN NOT NULL DEFAULT FALSE,
  tax_rate_percent NUMERIC(6, 2) NOT NULL DEFAULT 0.00 CHECK (tax_rate_percent >= 0),
  setup_fee NUMERIC(12, 4) NOT NULL DEFAULT 0.0000 CHECK (setup_fee >= 0),
  minimum_job_charge NUMERIC(12, 4) NOT NULL DEFAULT 0.0000 CHECK (minimum_job_charge >= 0),
  kerf_mm NUMERIC(6, 3) NOT NULL DEFAULT 0.200 CHECK (kerf_mm >= 0),
  sheet_margin_mm NUMERIC(8, 2) NOT NULL DEFAULT 5.00 CHECK (sheet_margin_mm >= 0),
  billing_mode_default VARCHAR(20) NOT NULL DEFAULT 'area' CHECK (billing_mode_default IN ('area', 'full_sheet')),
  tier_discounts JSONB NOT NULL DEFAULT '[{"min_qty":10,"discount_percent":5},{"min_qty":50,"discount_percent":10},{"min_qty":100,"discount_percent":15}]'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Keep legacy user_settings table harmlessly if present so v1 migrations can read it
CREATE TABLE IF NOT EXISTS user_settings (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  business_name VARCHAR(160) NOT NULL DEFAULT 'My Laser Workshop',
  logo_data_url TEXT,
  currency_code VARCHAR(10) NOT NULL DEFAULT 'USD',
  currency_symbol VARCHAR(8) NOT NULL DEFAULT '$',
  cut_hourly_rate NUMERIC(12, 4) NOT NULL DEFAULT 25.0000,
  engrave_hourly_rate NUMERIC(12, 4) NOT NULL DEFAULT 30.0000,
  electricity_hourly_rate NUMERIC(12, 4) NOT NULL DEFAULT 1.5000,
  labor_hourly_rate NUMERIC(12, 4) NOT NULL DEFAULT 8.0000,
  default_margin_percent NUMERIC(8, 2) NOT NULL DEFAULT 30.00,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Multiple laser machine profiles per workshop
CREATE TABLE IF NOT EXISTS machines (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workshop_id UUID NOT NULL REFERENCES workshops(id) ON DELETE CASCADE,
  name VARCHAR(140) NOT NULL,
  laser_type VARCHAR(60) NOT NULL DEFAULT 'CO2',
  power_watts INTEGER NOT NULL DEFAULT 60 CHECK (power_watts >= 0),
  bed_width_mm NUMERIC(10, 2) NOT NULL DEFAULT 600 CHECK (bed_width_mm > 0),
  bed_height_mm NUMERIC(10, 2) NOT NULL DEFAULT 400 CHECK (bed_height_mm > 0),
  cut_hourly_rate NUMERIC(12, 4) NOT NULL DEFAULT 25.0000 CHECK (cut_hourly_rate >= 0),
  engrave_hourly_rate NUMERIC(12, 4) NOT NULL DEFAULT 30.0000 CHECK (engrave_hourly_rate >= 0),
  electricity_hourly_rate NUMERIC(12, 4) NOT NULL DEFAULT 1.5000 CHECK (electricity_hourly_rate >= 0),
  tube_cost NUMERIC(12, 2) NOT NULL DEFAULT 400.00 CHECK (tube_cost >= 0),
  tube_lifespan_hours NUMERIC(10, 2) NOT NULL DEFAULT 2000.00 CHECK (tube_lifespan_hours >= 0),
  depreciation_hourly_rate NUMERIC(12, 4) NOT NULL DEFAULT 0.2000 CHECK (depreciation_hourly_rate >= 0),
  default_cut_speed_mm_min NUMERIC(10, 2) NOT NULL DEFAULT 600.00 CHECK (default_cut_speed_mm_min > 0),
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_machines_workshop_id ON machines(workshop_id);

-- 6. Clients directory (mini-CRM)
CREATE TABLE IF NOT EXISTS clients (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workshop_id UUID NOT NULL REFERENCES workshops(id) ON DELETE CASCADE,
  name VARCHAR(160) NOT NULL,
  email VARCHAR(255) NOT NULL DEFAULT '',
  phone VARCHAR(60) NOT NULL DEFAULT '',
  tax_id VARCHAR(80) NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_clients_workshop_id ON clients(workshop_id);

-- 7. Materials catalog with inventory tracking
CREATE TABLE IF NOT EXISTS materials (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  workshop_id UUID REFERENCES workshops(id) ON DELETE CASCADE,
  name VARCHAR(160) NOT NULL,
  sheet_price NUMERIC(12, 4) NOT NULL CHECK (sheet_price >= 0),
  thickness_mm NUMERIC(8, 2) NOT NULL DEFAULT 3.00 CHECK (thickness_mm >= 0),
  sheet_width_mm NUMERIC(10, 2) NOT NULL CHECK (sheet_width_mm > 0),
  sheet_height_mm NUMERIC(10, 2) NOT NULL CHECK (sheet_height_mm > 0),
  waste_factor NUMERIC(6, 4) NOT NULL DEFAULT 0.1000 CHECK (waste_factor >= 0),
  stock_sheets NUMERIC(10, 2) NOT NULL DEFAULT 20.00 CHECK (stock_sheets >= 0),
  low_stock_threshold NUMERIC(10, 2) NOT NULL DEFAULT 5.00 CHECK (low_stock_threshold >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE materials ADD COLUMN IF NOT EXISTS workshop_id UUID REFERENCES workshops(id) ON DELETE CASCADE;
ALTER TABLE materials ADD COLUMN IF NOT EXISTS stock_sheets NUMERIC(10, 2) NOT NULL DEFAULT 20.00;
ALTER TABLE materials ADD COLUMN IF NOT EXISTS low_stock_threshold NUMERIC(10, 2) NOT NULL DEFAULT 5.00;
CREATE INDEX IF NOT EXISTS idx_materials_user_id ON materials(user_id);
CREATE INDEX IF NOT EXISTS idx_materials_workshop_id ON materials(workshop_id);

-- 8. Saved quotes (immutable snapshot + workflow status, revisions, sharing, nesting, tax)
CREATE TABLE IF NOT EXISTS quotes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  workshop_id UUID REFERENCES workshops(id) ON DELETE CASCADE,
  material_id UUID REFERENCES materials(id) ON DELETE SET NULL,
  machine_id UUID REFERENCES machines(id) ON DELETE SET NULL,
  client_id UUID REFERENCES clients(id) ON DELETE SET NULL,
  parent_quote_id UUID REFERENCES quotes(id) ON DELETE SET NULL,
  revision_number INTEGER NOT NULL DEFAULT 1,

  status VARCHAR(24) NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'sent', 'approved', 'in_production', 'completed', 'rejected')),
  share_token VARCHAR(96) UNIQUE,
  share_expires_at TIMESTAMPTZ,
  approved_by_client_at TIMESTAMPTZ,
  approved_by_name VARCHAR(160),
  stock_deducted BOOLEAN NOT NULL DEFAULT FALSE,
  sheets_deducted NUMERIC(10, 2) NOT NULL DEFAULT 0,

  project_name VARCHAR(200) NOT NULL,
  client_name VARCHAR(160) NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',

  -- Snapshot of material specs
  material_name VARCHAR(160) NOT NULL,
  material_sheet_price NUMERIC(12, 4) NOT NULL,
  material_sheet_width_mm NUMERIC(10, 2) NOT NULL,
  material_sheet_height_mm NUMERIC(10, 2) NOT NULL,
  material_thickness_mm NUMERIC(8, 2) NOT NULL,
  material_waste_factor NUMERIC(6, 4) NOT NULL,

  -- Snapshot of machine specs
  machine_name VARCHAR(140) NOT NULL DEFAULT 'Default Laser',
  machine_bed_width_mm NUMERIC(10, 2) NOT NULL DEFAULT 600,
  machine_bed_height_mm NUMERIC(10, 2) NOT NULL DEFAULT 400,

  -- Job inputs
  piece_width_mm NUMERIC(10, 2) NOT NULL CHECK (piece_width_mm >= 0),
  piece_height_mm NUMERIC(10, 2) NOT NULL CHECK (piece_height_mm >= 0),
  quantity INTEGER NOT NULL CHECK (quantity >= 1),
  cut_minutes NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (cut_minutes >= 0),
  engrave_minutes NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (engrave_minutes >= 0),
  margin_percent NUMERIC(8, 2) NOT NULL DEFAULT 30 CHECK (margin_percent >= 0),
  billing_mode VARCHAR(20) NOT NULL DEFAULT 'area' CHECK (billing_mode IN ('area', 'full_sheet')),
  kerf_mm NUMERIC(6, 3) NOT NULL DEFAULT 0.200,
  sheet_margin_mm NUMERIC(8, 2) NOT NULL DEFAULT 5.00,
  setup_fee NUMERIC(12, 4) NOT NULL DEFAULT 0,
  minimum_job_charge NUMERIC(12, 4) NOT NULL DEFAULT 0,
  tax_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  tax_rate_percent NUMERIC(6, 2) NOT NULL DEFAULT 0,
  cad_filename VARCHAR(255),
  cad_path_length_mm NUMERIC(14, 2),

  -- Snapshot of rates & currency
  currency_code VARCHAR(10) NOT NULL DEFAULT 'USD',
  currency_symbol VARCHAR(8) NOT NULL DEFAULT '$',
  cut_hourly_rate NUMERIC(12, 4) NOT NULL,
  engrave_hourly_rate NUMERIC(12, 4) NOT NULL,
  electricity_hourly_rate NUMERIC(12, 4) NOT NULL,
  labor_hourly_rate NUMERIC(12, 4) NOT NULL,
  depreciation_hourly_rate NUMERIC(12, 4) NOT NULL DEFAULT 0,

  -- Itemized extra costs: [{ concept: string, amount: number }]
  additional_items JSONB NOT NULL DEFAULT '[]'::jsonb,

  -- Nesting & calculated outputs
  pieces_per_sheet INTEGER NOT NULL DEFAULT 0,
  sheets_needed NUMERIC(10, 2) NOT NULL DEFAULT 1,
  utilization_percent NUMERIC(10, 4) NOT NULL,
  total_minutes NUMERIC(10, 2) NOT NULL,
  total_hours NUMERIC(10, 4) NOT NULL,
  material_cost NUMERIC(12, 4) NOT NULL,
  cut_cost NUMERIC(12, 4) NOT NULL,
  engrave_cost NUMERIC(12, 4) NOT NULL,
  electricity_cost NUMERIC(12, 4) NOT NULL,
  labor_cost NUMERIC(12, 4) NOT NULL,
  depreciation_cost NUMERIC(12, 4) NOT NULL DEFAULT 0,
  setup_cost NUMERIC(12, 4) NOT NULL DEFAULT 0,
  additional_cost NUMERIC(12, 4) NOT NULL,
  subtotal NUMERIC(12, 4) NOT NULL,
  profit NUMERIC(12, 4) NOT NULL,
  minimum_adjustment NUMERIC(12, 4) NOT NULL DEFAULT 0,
  total_before_tax NUMERIC(12, 4) NOT NULL DEFAULT 0,
  tax_amount NUMERIC(12, 4) NOT NULL DEFAULT 0,
  total NUMERIC(12, 4) NOT NULL,
  unit_price NUMERIC(12, 4) NOT NULL,

  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Safe migrations for existing v1 quotes table
ALTER TABLE quotes ADD COLUMN IF NOT EXISTS workshop_id UUID REFERENCES workshops(id) ON DELETE CASCADE;
ALTER TABLE quotes ADD COLUMN IF NOT EXISTS machine_id UUID REFERENCES machines(id) ON DELETE SET NULL;
ALTER TABLE quotes ADD COLUMN IF NOT EXISTS client_id UUID REFERENCES clients(id) ON DELETE SET NULL;
ALTER TABLE quotes ADD COLUMN IF NOT EXISTS parent_quote_id UUID REFERENCES quotes(id) ON DELETE SET NULL;
ALTER TABLE quotes ADD COLUMN IF NOT EXISTS revision_number INTEGER NOT NULL DEFAULT 1;
ALTER TABLE quotes ADD COLUMN IF NOT EXISTS status VARCHAR(24) NOT NULL DEFAULT 'draft';
ALTER TABLE quotes ADD COLUMN IF NOT EXISTS share_token VARCHAR(96) UNIQUE;
ALTER TABLE quotes ADD COLUMN IF NOT EXISTS share_expires_at TIMESTAMPTZ;
ALTER TABLE quotes ADD COLUMN IF NOT EXISTS approved_by_client_at TIMESTAMPTZ;
ALTER TABLE quotes ADD COLUMN IF NOT EXISTS approved_by_name VARCHAR(160);
ALTER TABLE quotes ADD COLUMN IF NOT EXISTS stock_deducted BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE quotes ADD COLUMN IF NOT EXISTS sheets_deducted NUMERIC(10, 2) NOT NULL DEFAULT 0;
ALTER TABLE quotes ADD COLUMN IF NOT EXISTS machine_name VARCHAR(140) NOT NULL DEFAULT 'Default Laser';
ALTER TABLE quotes ADD COLUMN IF NOT EXISTS machine_bed_width_mm NUMERIC(10, 2) NOT NULL DEFAULT 600;
ALTER TABLE quotes ADD COLUMN IF NOT EXISTS machine_bed_height_mm NUMERIC(10, 2) NOT NULL DEFAULT 400;
ALTER TABLE quotes ADD COLUMN IF NOT EXISTS billing_mode VARCHAR(20) NOT NULL DEFAULT 'area';
ALTER TABLE quotes ADD COLUMN IF NOT EXISTS kerf_mm NUMERIC(6, 3) NOT NULL DEFAULT 0.200;
ALTER TABLE quotes ADD COLUMN IF NOT EXISTS sheet_margin_mm NUMERIC(8, 2) NOT NULL DEFAULT 5.00;
ALTER TABLE quotes ADD COLUMN IF NOT EXISTS setup_fee NUMERIC(12, 4) NOT NULL DEFAULT 0;
ALTER TABLE quotes ADD COLUMN IF NOT EXISTS minimum_job_charge NUMERIC(12, 4) NOT NULL DEFAULT 0;
ALTER TABLE quotes ADD COLUMN IF NOT EXISTS tax_enabled BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE quotes ADD COLUMN IF NOT EXISTS tax_rate_percent NUMERIC(6, 2) NOT NULL DEFAULT 0;
ALTER TABLE quotes ADD COLUMN IF NOT EXISTS cad_filename VARCHAR(255);
ALTER TABLE quotes ADD COLUMN IF NOT EXISTS cad_path_length_mm NUMERIC(14, 2);
ALTER TABLE quotes ADD COLUMN IF NOT EXISTS depreciation_hourly_rate NUMERIC(12, 4) NOT NULL DEFAULT 0;
ALTER TABLE quotes ADD COLUMN IF NOT EXISTS pieces_per_sheet INTEGER NOT NULL DEFAULT 0;
ALTER TABLE quotes ADD COLUMN IF NOT EXISTS sheets_needed NUMERIC(10, 2) NOT NULL DEFAULT 1;
ALTER TABLE quotes ADD COLUMN IF NOT EXISTS depreciation_cost NUMERIC(12, 4) NOT NULL DEFAULT 0;
ALTER TABLE quotes ADD COLUMN IF NOT EXISTS setup_cost NUMERIC(12, 4) NOT NULL DEFAULT 0;
ALTER TABLE quotes ADD COLUMN IF NOT EXISTS minimum_adjustment NUMERIC(12, 4) NOT NULL DEFAULT 0;
ALTER TABLE quotes ADD COLUMN IF NOT EXISTS total_before_tax NUMERIC(12, 4) NOT NULL DEFAULT 0;
ALTER TABLE quotes ADD COLUMN IF NOT EXISTS tax_amount NUMERIC(12, 4) NOT NULL DEFAULT 0;
ALTER TABLE quotes ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

CREATE INDEX IF NOT EXISTS idx_quotes_user_created ON quotes(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_quotes_workshop_created ON quotes(workshop_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_quotes_status ON quotes(workshop_id, status);
CREATE INDEX IF NOT EXISTS idx_quotes_share_token ON quotes(share_token);

-- 9. Quote attachments (reference images, SVGs, DXFs, PDFs)
CREATE TABLE IF NOT EXISTS quote_attachments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  quote_id UUID NOT NULL REFERENCES quotes(id) ON DELETE CASCADE,
  workshop_id UUID NOT NULL REFERENCES workshops(id) ON DELETE CASCADE,
  filename VARCHAR(255) NOT NULL,
  mime_type VARCHAR(120) NOT NULL,
  size_bytes INTEGER NOT NULL CHECK (size_bytes >= 0),
  data_url TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_quote_attachments_quote ON quote_attachments(quote_id);

-- 10. Express session storage table (compatible with connect-pg-simple)
CREATE TABLE IF NOT EXISTS user_sessions (
  sid VARCHAR NOT NULL COLLATE "default",
  sess JSON NOT NULL,
  expire TIMESTAMP(6) NOT NULL,
  CONSTRAINT user_sessions_pkey PRIMARY KEY (sid)
);
CREATE INDEX IF NOT EXISTS idx_user_sessions_expire ON user_sessions(expire);
