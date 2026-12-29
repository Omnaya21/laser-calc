const pool = require('../db/pool');
const { QUOTE_STATUSES } = require('../db/defaults');

function format(row) {
  if (!row) return null;
  return {
    id: row.id,
    material_id: row.material_id,
    machine_id: row.machine_id,
    client_id: row.client_id,
    parent_quote_id: row.parent_quote_id,
    revision_number: Number(row.revision_number || 1),
    status: row.status || 'draft',
    share_token: row.share_token || null,
    share_expires_at: row.share_expires_at || null,
    approved_by_client_at: row.approved_by_client_at || null,
    approved_by_name: row.approved_by_name || null,
    stock_deducted: Boolean(row.stock_deducted),
    sheets_deducted: Number(row.sheets_deducted || 0),
    project_name: row.project_name,
    client_name: row.client_name,
    notes: row.notes,
    material_name: row.material_name,
    material_sheet_price: Number(row.material_sheet_price),
    material_sheet_width_mm: Number(row.material_sheet_width_mm),
    material_sheet_height_mm: Number(row.material_sheet_height_mm),
    material_thickness_mm: Number(row.material_thickness_mm),
    material_waste_factor: Number(row.material_waste_factor),
    machine_name: row.machine_name || 'Default Laser',
    machine_bed_width_mm: Number(row.machine_bed_width_mm || 600),
    machine_bed_height_mm: Number(row.machine_bed_height_mm || 400),
    piece_width_mm: Number(row.piece_width_mm),
    piece_height_mm: Number(row.piece_height_mm),
    quantity: Number(row.quantity),
    cut_minutes: Number(row.cut_minutes),
    engrave_minutes: Number(row.engrave_minutes),
    margin_percent: Number(row.margin_percent),
    billing_mode: row.billing_mode || 'area',
    kerf_mm: Number(row.kerf_mm ?? 0.2),
    sheet_margin_mm: Number(row.sheet_margin_mm ?? 5),
    setup_fee: Number(row.setup_fee || 0),
    minimum_job_charge: Number(row.minimum_job_charge || 0),
    tax_enabled: Boolean(row.tax_enabled),
    tax_rate_percent: Number(row.tax_rate_percent || 0),
    cad_filename: row.cad_filename || null,
    cad_path_length_mm: row.cad_path_length_mm !== null ? Number(row.cad_path_length_mm) : null,
    currency_code: row.currency_code,
    currency_symbol: row.currency_symbol,
    cut_hourly_rate: Number(row.cut_hourly_rate),
    engrave_hourly_rate: Number(row.engrave_hourly_rate),
    electricity_hourly_rate: Number(row.electricity_hourly_rate),
    labor_hourly_rate: Number(row.labor_hourly_rate),
    depreciation_hourly_rate: Number(row.depreciation_hourly_rate || 0),
    additional_items: Array.isArray(row.additional_items) ? row.additional_items : [],
    pieces_per_sheet: Number(row.pieces_per_sheet || 0),
    sheets_needed: Number(row.sheets_needed || 1),
    utilization_percent: Number(row.utilization_percent),
    total_minutes: Number(row.total_minutes),
    total_hours: Number(row.total_hours),
    material_cost: Number(row.material_cost),
    cut_cost: Number(row.cut_cost),
    engrave_cost: Number(row.engrave_cost),
    electricity_cost: Number(row.electricity_cost),
    labor_cost: Number(row.labor_cost),
    depreciation_cost: Number(row.depreciation_cost || 0),
    setup_cost: Number(row.setup_cost || 0),
    additional_cost: Number(row.additional_cost),
    subtotal: Number(row.subtotal),
    profit: Number(row.profit),
    minimum_adjustment: Number(row.minimum_adjustment || 0),
    total_before_tax: Number(row.total_before_tax || Number(row.subtotal) + Number(row.profit)),
    tax_amount: Number(row.tax_amount || 0),
    total: Number(row.total),
    unit_price: Number(row.unit_price),
    created_at: row.created_at,
    updated_at: row.updated_at || row.created_at,
  };
}

const QuoteModel = {
  format,

  async listByWorkshop(workshopId, { search = '', status = '' } = {}, client = pool) {
    const params = [workshopId];
    let where = 'WHERE workshop_id = $1';

    if (search) {
      const escapedSearch = search.replace(/[\\%_]/g, '\\$&');
      params.push(`%${escapedSearch}%`);
      const p = `$${params.length}`;
      where += ` AND (project_name ILIKE ${p} ESCAPE '\\' OR client_name ILIKE ${p} ESCAPE '\\' OR material_name ILIKE ${p} ESCAPE '\\' OR machine_name ILIKE ${p} ESCAPE '\\')`;
    }
    if (status && status !== 'all' && QUOTE_STATUSES.includes(status)) {
      params.push(status);
      where += ` AND status = $${params.length}`;
    }

    const res = await client.query(`SELECT * FROM quotes ${where} ORDER BY created_at DESC`, params);
    return res.rows.map(format);
  },

  async findById(id, workshopId, client = pool) {
    const res = await client.query(
      'SELECT * FROM quotes WHERE id = $1 AND workshop_id = $2',
      [id, workshopId]
    );
    return format(res.rows[0]);
  },

  async findByIdForUpdate(id, workshopId, client = pool) {
    const res = await client.query(
      'SELECT * FROM quotes WHERE id = $1 AND workshop_id = $2 FOR UPDATE',
      [id, workshopId]
    );
    return res.rows[0] || null;
  },

  async findTicketById(id, workshopId, client = pool) {
    const res = await client.query(
      `SELECT id, revision_number, status, project_name, client_name, notes,
              material_name, material_sheet_width_mm, material_sheet_height_mm, material_thickness_mm,
              machine_name, machine_bed_width_mm, machine_bed_height_mm,
              piece_width_mm, piece_height_mm, quantity, cut_minutes, engrave_minutes,
              total_minutes, total_hours, kerf_mm, sheet_margin_mm,
              pieces_per_sheet, sheets_needed, utilization_percent,
              cad_filename, cad_path_length_mm, created_at
       FROM quotes
       WHERE id = $1 AND workshop_id = $2`,
      [id, workshopId]
    );
    return res.rows[0] || null;
  },

  async findNextRevision(parentQuoteId, workshopId, client = pool) {
    const pRes = await client.query(
      'SELECT id, parent_quote_id FROM quotes WHERE id = $1 AND workshop_id = $2',
      [parentQuoteId, workshopId]
    );
    if (pRes.rows.length === 0) {
      return { parentQuoteId: null, revisionNumber: 1 };
    }
    const rootId = pRes.rows[0].parent_quote_id || pRes.rows[0].id;
    const maxRes = await client.query(
      'SELECT COALESCE(MAX(revision_number), 1)::int AS max_rev FROM quotes WHERE id = $1 OR parent_quote_id = $1',
      [rootId]
    );
    return { parentQuoteId: rootId, revisionNumber: maxRes.rows[0].max_rev + 1 };
  },

  async create(values, client = pool) {
    const res = await client.query(
      `INSERT INTO quotes (
        user_id, workshop_id, material_id, machine_id, client_id, parent_quote_id, revision_number,
        status, project_name, client_name, notes,
        material_name, material_sheet_price, material_sheet_width_mm,
        material_sheet_height_mm, material_thickness_mm, material_waste_factor,
        machine_name, machine_bed_width_mm, machine_bed_height_mm,
        piece_width_mm, piece_height_mm, quantity, cut_minutes, engrave_minutes,
        margin_percent, billing_mode, kerf_mm, sheet_margin_mm,
        setup_fee, minimum_job_charge, tax_enabled, tax_rate_percent,
        cad_filename, cad_path_length_mm,
        currency_code, currency_symbol,
        cut_hourly_rate, engrave_hourly_rate, electricity_hourly_rate,
        labor_hourly_rate, depreciation_hourly_rate,
        additional_items, pieces_per_sheet, sheets_needed,
        utilization_percent, total_minutes, total_hours,
        material_cost, cut_cost, engrave_cost, electricity_cost, labor_cost,
        depreciation_cost, setup_cost, additional_cost,
        subtotal, profit, minimum_adjustment, total_before_tax, tax_amount, total, unit_price
      ) VALUES (
        $1,$2,$3,$4,$5,$6,$7,
        'draft',$8,$9,$10,
        $11,$12,$13,
        $14,$15,$16,
        $17,$18,$19,
        $20,$21,$22,$23,$24,
        $25,$26,$27,$28,
        $29,$30,$31,$32,
        $33,$34,
        $35,$36,
        $37,$38,$39,
        $40,$41,
        $42::jsonb,$43,$44,
        $45,$46,$47,
        $48,$49,$50,$51,$52,
        $53,$54,$55,
        $56,$57,$58,$59,$60,$61,$62
      ) RETURNING *`,
      values
    );
    return format(res.rows[0]);
  },

  async updateStatus(id, workshopId, { status, stockDeducted, sheetsDeducted }, client = pool) {
    const res = await client.query(
      `UPDATE quotes
       SET status = $1,
           stock_deducted = $2,
           sheets_deducted = $3,
           updated_at = NOW()
       WHERE id = $4 AND workshop_id = $5
       RETURNING *`,
      [status, stockDeducted, sheetsDeducted, id, workshopId]
    );
    return format(res.rows[0]);
  },

  async setShareToken(id, workshopId, token, expiresAt, client = pool) {
    const res = await client.query(
      `UPDATE quotes
       SET share_token = $1,
           share_expires_at = $2,
           status = CASE WHEN status = 'draft' THEN 'sent' ELSE status END,
           updated_at = NOW()
       WHERE id = $3 AND workshop_id = $4
       RETURNING *`,
      [token, expiresAt, id, workshopId]
    );
    return format(res.rows[0]);
  },

  async findPublicByToken(token, client = pool) {
    const res = await client.query(
      `SELECT id, workshop_id, revision_number, status, project_name, client_name, notes,
              material_name, machine_name, piece_width_mm, piece_height_mm, quantity,
              cut_minutes, engrave_minutes, total_minutes, margin_percent,
              currency_code, currency_symbol, additional_items,
              material_cost, cut_cost, engrave_cost, electricity_cost, labor_cost,
              depreciation_cost, setup_cost, additional_cost,
              subtotal, profit, minimum_adjustment, total_before_tax,
              tax_enabled, tax_rate_percent, tax_amount, total, unit_price,
              share_expires_at, approved_by_client_at, approved_by_name, created_at
       FROM quotes
       WHERE share_token = $1`,
      [token]
    );
    return res.rows[0] || null;
  },

  async findByShareTokenForUpdate(token, client = pool) {
    const res = await client.query(
      'SELECT * FROM quotes WHERE share_token = $1 FOR UPDATE',
      [token]
    );
    return res.rows[0] || null;
  },

  async markApprovedByClient(id, { approverName, stockDeducted, sheetsDeducted }, client = pool) {
    const res = await client.query(
      `UPDATE quotes
       SET status = 'approved',
           approved_by_client_at = NOW(),
           approved_by_name = $1,
           stock_deducted = $2,
           sheets_deducted = $3,
           updated_at = NOW()
       WHERE id = $4
       RETURNING id, status, approved_by_client_at, approved_by_name`,
      [approverName, stockDeducted, sheetsDeducted, id]
    );
    return res.rows[0];
  },

  async exists(id, workshopId, client = pool) {
    const res = await client.query(
      'SELECT id FROM quotes WHERE id = $1 AND workshop_id = $2',
      [id, workshopId]
    );
    return res.rows.length > 0;
  },

  async remove(id, workshopId, client = pool) {
    const res = await client.query(
      'DELETE FROM quotes WHERE id = $1 AND workshop_id = $2 RETURNING id',
      [id, workshopId]
    );
    return res.rows[0] || null;
  },
};

module.exports = QuoteModel;
