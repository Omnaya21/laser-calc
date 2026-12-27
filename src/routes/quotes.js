const crypto = require('crypto');
const express = require('express');
const pool = require('../db/pool');
const { requireApiAuth, requireAdmin } = require('../middleware/auth');
const { calculateQuote } = require('../lib/calculator');
const { QUOTE_STATUSES } = require('../db/defaults');
const { renderQuotePdf } = require('../lib/pdf');

const router = express.Router();
router.use(requireApiAuth);

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ALLOWED_ATTACHMENT_RE = /^data:(image\/(png|jpeg|jpg|webp|svg\+xml)|application\/pdf|application\/octet-stream|text\/plain|image\/vnd\.dxf);base64,/;

function formatQuote(row) {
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

function escapeCsvCell(value) {
  let str = String(value ?? '');
  // Mitigate spreadsheet CSV formula injection
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

// GET /api/quotes/export/csv
router.get('/export/csv', async (req, res, next) => {
  try {
    const result = await pool.query(
      'SELECT * FROM quotes WHERE workshop_id = $1 ORDER BY created_at DESC',
      [req.workshopId]
    );

    const headers = [
      'Folio',
      'Revision',
      'Status',
      'Project',
      'Client',
      'Material',
      'Machine',
      'Piece Width (mm)',
      'Piece Height (mm)',
      'Quantity',
      'Sheets Needed',
      'Cut Min',
      'Engrave Min',
      'Subtotal',
      'Margin (%)',
      'Profit',
      'Tax',
      'Total',
      'Unit Price',
      'Currency',
      'Created At',
    ];

    const lines = [headers.map(escapeCsvCell).join(',')];
    for (const r of result.rows) {
      lines.push(
        [
          String(r.id).slice(0, 8).toUpperCase(),
          `v${r.revision_number || 1}`,
          r.status,
          r.project_name,
          r.client_name,
          r.material_name,
          r.machine_name,
          r.piece_width_mm,
          r.piece_height_mm,
          r.quantity,
          r.sheets_needed,
          r.cut_minutes,
          r.engrave_minutes,
          Number(r.subtotal).toFixed(2),
          Number(r.margin_percent).toFixed(1),
          Number(r.profit).toFixed(2),
          Number(r.tax_amount || 0).toFixed(2),
          Number(r.total).toFixed(2),
          Number(r.unit_price).toFixed(2),
          r.currency_code,
          new Date(r.created_at).toISOString(),
        ]
          .map(escapeCsvCell)
          .join(',')
      );
    }

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="laser-quotes-export.csv"');
    return res.send(lines.join('\r\n'));
  } catch (err) {
    return next(err);
  }
});

// GET /api/quotes?q=search&status=all
router.get('/', async (req, res, next) => {
  try {
    const search = String(req.query.q || '').trim();
    const status = String(req.query.status || '').trim().toLowerCase();
    const params = [req.workshopId];
    let where = 'WHERE workshop_id = $1';

    if (search) {
      params.push(`%${search}%`);
      where += ` AND (project_name ILIKE $${params.length} OR client_name ILIKE $${params.length} OR material_name ILIKE $${params.length} OR machine_name ILIKE $${params.length})`;
    }
    if (status && status !== 'all' && QUOTE_STATUSES.includes(status)) {
      params.push(status);
      where += ` AND status = $${params.length}`;
    }

    const listResult = await pool.query(
      `SELECT * FROM quotes ${where} ORDER BY created_at DESC`,
      params
    );

    const quotes = listResult.rows.map(formatQuote);
    const count = quotes.length;
    const totalSum = quotes.reduce((sum, q) => sum + q.total, 0);
    const average = count > 0 ? totalSum / count : 0;

    return res.json({
      quotes,
      stats: { count, totalSum, average },
    });
  } catch (err) {
    return next(err);
  }
});

// GET /api/quotes/:id
router.get('/:id', async (req, res, next) => {
  try {
    if (!UUID_RE.test(req.params.id)) {
      return res.status(400).json({ error: 'Invalid quote ID.' });
    }
    const result = await pool.query(
      'SELECT * FROM quotes WHERE id = $1 AND workshop_id = $2',
      [req.params.id, req.workshopId]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Quote not found.' });
    }
    const [settingsRes, attachmentsRes] = await Promise.all([
      pool.query('SELECT business_name, logo_data_url FROM workshop_settings WHERE workshop_id = $1', [
        req.workshopId,
      ]),
      pool.query(
        'SELECT id, filename, mime_type, size_bytes, data_url, created_at FROM quote_attachments WHERE quote_id = $1 ORDER BY created_at ASC',
        [req.params.id]
      ),
    ]);

    return res.json({
      quote: formatQuote(result.rows[0]),
      business: settingsRes.rows[0] || { business_name: 'My Laser Workshop', logo_data_url: null },
      attachments: attachmentsRes.rows,
    });
  } catch (err) {
    return next(err);
  }
});

// GET /api/quotes/:id/ticket (Production job ticket WITHOUT pricing or profit margins!)
router.get('/:id/ticket', async (req, res, next) => {
  try {
    if (!UUID_RE.test(req.params.id)) {
      return res.status(400).json({ error: 'Invalid quote ID.' });
    }
    const result = await pool.query(
      `SELECT id, revision_number, status, project_name, client_name, notes,
              material_name, material_sheet_width_mm, material_sheet_height_mm, material_thickness_mm,
              machine_name, machine_bed_width_mm, machine_bed_height_mm,
              piece_width_mm, piece_height_mm, quantity, cut_minutes, engrave_minutes,
              total_minutes, total_hours, kerf_mm, sheet_margin_mm,
              pieces_per_sheet, sheets_needed, utilization_percent,
              cad_filename, cad_path_length_mm, created_at
       FROM quotes
       WHERE id = $1 AND workshop_id = $2`,
      [req.params.id, req.workshopId]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Quote not found.' });
    }
    const [settingsRes, attachmentsRes] = await Promise.all([
      pool.query('SELECT business_name, logo_data_url FROM workshop_settings WHERE workshop_id = $1', [
        req.workshopId,
      ]),
      pool.query(
        'SELECT id, filename, mime_type, size_bytes, data_url FROM quote_attachments WHERE quote_id = $1 ORDER BY created_at ASC',
        [req.params.id]
      ),
    ]);

    return res.json({
      ticket: result.rows[0],
      business: settingsRes.rows[0] || { business_name: 'My Laser Workshop', logo_data_url: null },
      attachments: attachmentsRes.rows,
    });
  } catch (err) {
    return next(err);
  }
});

// GET /api/quotes/:id/pdf (server-side PDF generation via pdfkit)
router.get('/:id/pdf', async (req, res, next) => {
  try {
    if (!UUID_RE.test(req.params.id)) {
      return res.status(400).json({ error: 'Invalid quote ID.' });
    }
    const result = await pool.query(
      'SELECT * FROM quotes WHERE id = $1 AND workshop_id = $2',
      [req.params.id, req.workshopId]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Quote not found.' });
    }
    const settingsRes = await pool.query(
      'SELECT business_name FROM workshop_settings WHERE workshop_id = $1',
      [req.workshopId]
    );
    const bizName = (settingsRes.rows[0] && settingsRes.rows[0].business_name) || 'My Laser Workshop';
    return renderQuotePdf(res, formatQuote(result.rows[0]), bizName);
  } catch (err) {
    return next(err);
  }
});

// POST /api/quotes (authoritatively recalculates totals on server; supports revisions!)
router.post('/', async (req, res, next) => {
  try {
    const projectName = String(req.body.project_name || '').trim();
    if (!projectName) {
      return res.status(400).json({ error: 'Please enter a project name.' });
    }

    const materialId = req.body.material_id;
    if (!materialId || !UUID_RE.test(String(materialId))) {
      return res.status(400).json({ error: 'Please select a valid material.' });
    }

    const [materialRes, settingsRes] = await Promise.all([
      pool.query('SELECT * FROM materials WHERE id = $1 AND workshop_id = $2', [
        materialId,
        req.workshopId,
      ]),
      pool.query('SELECT * FROM workshop_settings WHERE workshop_id = $1', [req.workshopId]),
    ]);

    if (materialRes.rows.length === 0) {
      return res.status(404).json({ error: 'Selected material was not found.' });
    }
    if (settingsRes.rows.length === 0) {
      return res.status(400).json({ error: 'Workshop settings are missing.' });
    }

    const material = materialRes.rows[0];
    const settings = settingsRes.rows[0];

    let machine = null;
    if (req.body.machine_id && UUID_RE.test(String(req.body.machine_id))) {
      const mRes = await pool.query(
        'SELECT * FROM machines WHERE id = $1 AND workshop_id = $2',
        [req.body.machine_id, req.workshopId]
      );
      machine = mRes.rows[0] || null;
    }

    let clientId = null;
    let clientName = String(req.body.client_name || '').trim().slice(0, 160);
    if (req.body.client_id && UUID_RE.test(String(req.body.client_id))) {
      const cRes = await pool.query(
        'SELECT id, name FROM clients WHERE id = $1 AND workshop_id = $2',
        [req.body.client_id, req.workshopId]
      );
      if (cRes.rows.length > 0) {
        clientId = cRes.rows[0].id;
        if (!clientName) clientName = cRes.rows[0].name;
      }
    }

    // Handle quote revision numbering
    let parentQuoteId = null;
    let revisionNumber = 1;
    if (req.body.parent_quote_id && UUID_RE.test(String(req.body.parent_quote_id))) {
      const pRes = await pool.query(
        'SELECT id, parent_quote_id FROM quotes WHERE id = $1 AND workshop_id = $2',
        [req.body.parent_quote_id, req.workshopId]
      );
      if (pRes.rows.length > 0) {
        const rootId = pRes.rows[0].parent_quote_id || pRes.rows[0].id;
        parentQuoteId = rootId;
        const maxRes = await pool.query(
          'SELECT COALESCE(MAX(revision_number), 1)::int AS max_rev FROM quotes WHERE id = $1 OR parent_quote_id = $1',
          [rootId]
        );
        revisionNumber = maxRes.rows[0].max_rev + 1;
      }
    }

    const pieceWidthMm = Number(req.body.piece_width_mm);
    const pieceHeightMm = Number(req.body.piece_height_mm);
    const quantity = Math.floor(Number(req.body.quantity));
    const cutMinutes = Number(req.body.cut_minutes || 0);
    const engraveMinutes = Number(req.body.engrave_minutes || 0);
    const marginPercent =
      req.body.margin_percent !== undefined
        ? Number(req.body.margin_percent)
        : Number(settings.default_margin_percent);

    if (!Number.isFinite(pieceWidthMm) || pieceWidthMm < 0) {
      return res.status(400).json({ error: 'Piece width must be 0 or greater.' });
    }
    if (!Number.isFinite(pieceHeightMm) || pieceHeightMm < 0) {
      return res.status(400).json({ error: 'Piece height must be 0 or greater.' });
    }
    if (!Number.isInteger(quantity) || quantity < 1) {
      return res.status(400).json({ error: 'Quantity must be at least 1.' });
    }
    if (!Number.isFinite(cutMinutes) || cutMinutes < 0) {
      return res.status(400).json({ error: 'Cut time must be 0 or greater.' });
    }
    if (!Number.isFinite(engraveMinutes) || engraveMinutes < 0) {
      return res.status(400).json({ error: 'Engrave time must be 0 or greater.' });
    }
    if (!Number.isFinite(marginPercent) || marginPercent < 0) {
      return res.status(400).json({ error: 'Profit margin must be 0 or greater.' });
    }

    const billingMode = req.body.billing_mode === 'full_sheet' ? 'full_sheet' : 'area';
    const taxEnabled =
      req.body.tax_enabled !== undefined
        ? Boolean(req.body.tax_enabled)
        : Boolean(settings.tax_enabled_default);
    const taxRatePercent =
      req.body.tax_rate_percent !== undefined
        ? Math.max(0, Number(req.body.tax_rate_percent))
        : Number(settings.tax_rate_percent || 0);
    const setupFee =
      req.body.setup_fee !== undefined
        ? Math.max(0, Number(req.body.setup_fee))
        : Number(settings.setup_fee || 0);
    const minimumJobCharge =
      req.body.minimum_job_charge !== undefined
        ? Math.max(0, Number(req.body.minimum_job_charge))
        : Number(settings.minimum_job_charge || 0);
    const kerfMm =
      req.body.kerf_mm !== undefined
        ? Math.max(0, Number(req.body.kerf_mm))
        : Number(settings.kerf_mm ?? 0.2);
    const sheetMarginMm =
      req.body.sheet_margin_mm !== undefined
        ? Math.max(0, Number(req.body.sheet_margin_mm))
        : Number(settings.sheet_margin_mm ?? 5);

    const rawItems = Array.isArray(req.body.additional_items) ? req.body.additional_items : [];
    const additionalItems = rawItems
      .map((item) => ({
        concept: String((item && item.concept) || '').trim().slice(0, 120),
        amount: Math.max(0, Number((item && item.amount) || 0)),
      }))
      .filter((item) => Number.isFinite(item.amount) && (item.concept !== '' || item.amount > 0));

    const calc = calculateQuote({
      material,
      settings,
      machine: machine || {},
      piece_width_mm: pieceWidthMm,
      piece_height_mm: pieceHeightMm,
      quantity,
      cut_minutes: cutMinutes,
      engrave_minutes: engraveMinutes,
      margin_percent: marginPercent,
      billing_mode: billingMode,
      kerf_mm: kerfMm,
      sheet_margin_mm: sheetMarginMm,
      setup_fee: setupFee,
      minimum_job_charge: minimumJobCharge,
      tax_enabled: taxEnabled,
      tax_rate_percent: taxRatePercent,
      additional_items: additionalItems,
    });

    const notes = String(req.body.notes || '').trim().slice(0, 4000);
    const cadFilename = req.body.cad_filename ? String(req.body.cad_filename).slice(0, 255) : null;
    const cadPathLen =
      req.body.cad_path_length_mm !== undefined && req.body.cad_path_length_mm !== null && req.body.cad_path_length_mm !== ''
        ? Math.max(0, Number(req.body.cad_path_length_mm))
        : null;

    const cutRateUsed = machine ? Number(machine.cut_hourly_rate) : Number(settings.cut_hourly_rate);
    const engraveRateUsed = machine
      ? Number(machine.engrave_hourly_rate)
      : Number(settings.engrave_hourly_rate);
    const elecRateUsed = machine
      ? Number(machine.electricity_hourly_rate)
      : Number(settings.electricity_hourly_rate);
    const depRateUsed = machine
      ? Number(machine.depreciation_hourly_rate)
      : Number(settings.depreciation_hourly_rate || 0);

    const insertRes = await pool.query(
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
      [
        req.user.id,
        req.workshopId,
        material.id,
        machine ? machine.id : null,
        clientId,
        parentQuoteId,
        revisionNumber,
        projectName.slice(0, 200),
        clientName,
        notes,
        material.name,
        material.sheet_price,
        material.sheet_width_mm,
        material.sheet_height_mm,
        material.thickness_mm,
        material.waste_factor,
        machine ? machine.name : 'Default Laser',
        machine ? machine.bed_width_mm : 600,
        machine ? machine.bed_height_mm : 400,
        pieceWidthMm,
        pieceHeightMm,
        quantity,
        cutMinutes,
        engraveMinutes,
        marginPercent,
        billingMode,
        kerfMm,
        sheetMarginMm,
        setupFee,
        minimumJobCharge,
        taxEnabled,
        taxRatePercent,
        cadFilename,
        Number.isFinite(cadPathLen) ? cadPathLen : null,
        settings.currency_code,
        settings.currency_symbol,
        cutRateUsed,
        engraveRateUsed,
        elecRateUsed,
        Number(settings.labor_hourly_rate),
        depRateUsed,
        JSON.stringify(calc.additionalItems),
        calc.nesting.piecesPerSheet,
        calc.nesting.sheetsNeeded,
        calc.utilizationPercent,
        calc.totalMinutes,
        calc.totalHours,
        calc.materialCost,
        calc.cutCost,
        calc.engraveCost,
        calc.electricityCost,
        calc.laborCost,
        calc.depreciationCost,
        calc.setupCost,
        calc.additionalCost,
        calc.subtotal,
        calc.profit,
        calc.minimumAdjustment,
        calc.totalBeforeTax,
        calc.taxAmount,
        calc.total,
        calc.unitPrice,
      ]
    );

    return res.status(201).json({ quote: formatQuote(insertRes.rows[0]) });
  } catch (err) {
    return next(err);
  }
});

// PATCH /api/quotes/:id/status (workflow transition + automatic one-time inventory deduction)
router.patch('/:id/status', async (req, res, next) => {
  if (!UUID_RE.test(req.params.id)) {
    return res.status(400).json({ error: 'Invalid quote ID.' });
  }
  const newStatus = String(req.body.status || '').trim().toLowerCase();
  if (!QUOTE_STATUSES.includes(newStatus)) {
    return res.status(400).json({ error: `Status must be one of: ${QUOTE_STATUSES.join(', ')}` });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const qRes = await client.query(
      'SELECT * FROM quotes WHERE id = $1 AND workshop_id = $2 FOR UPDATE',
      [req.params.id, req.workshopId]
    );
    if (qRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Quote not found.' });
    }
    const q = qRes.rows[0];
    let stockWarning = null;
    let stockDeducted = q.stock_deducted;
    let sheetsDeducted = Number(q.sheets_deducted || 0);

    // Automatically deduct sheets once when moving to approved or in_production
    if (
      !q.stock_deducted &&
      q.material_id &&
      (newStatus === 'approved' || newStatus === 'in_production')
    ) {
      const sheetsToDeduct =
        q.billing_mode === 'full_sheet'
          ? Math.max(1, Number(q.sheets_needed || 1))
          : Math.max(0.01, Number(q.utilization_percent || 0) / 100);

      const matRes = await client.query(
        'UPDATE materials SET stock_sheets = GREATEST(0, stock_sheets - $1), updated_at = NOW() WHERE id = $2 AND workshop_id = $3 RETURNING name, stock_sheets, low_stock_threshold',
        [Number(sheetsToDeduct.toFixed(2)), q.material_id, req.workshopId]
      );
      stockDeducted = true;
      sheetsDeducted = Number(sheetsToDeduct.toFixed(2));
      if (matRes.rows.length > 0) {
        const m = matRes.rows[0];
        if (Number(m.stock_sheets) <= Number(m.low_stock_threshold)) {
          stockWarning = `Low stock alert: ${m.name} has ${Number(m.stock_sheets).toFixed(2)} sheet(s) remaining.`;
        }
      }
    }

    const updated = await client.query(
      `UPDATE quotes
       SET status = $1,
           stock_deducted = $2,
           sheets_deducted = $3,
           updated_at = NOW()
       WHERE id = $4 AND workshop_id = $5
       RETURNING *`,
      [newStatus, stockDeducted, sheetsDeducted, req.params.id, req.workshopId]
    );

    await client.query('COMMIT');
    return res.json({ quote: formatQuote(updated.rows[0]), stock_warning: stockWarning });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    return next(err);
  } finally {
    client.release();
  }
});

// POST /api/quotes/:id/share (generate tokenized read-only client link)
router.post('/:id/share', async (req, res, next) => {
  try {
    if (!UUID_RE.test(req.params.id)) {
      return res.status(400).json({ error: 'Invalid quote ID.' });
    }
    const daysValid = Math.min(90, Math.max(1, Number(req.body.days_valid || 15)));
    const token = crypto.randomBytes(24).toString('hex');
    const expiresAt = new Date(Date.now() + daysValid * 24 * 60 * 60 * 1000);

    const result = await pool.query(
      `UPDATE quotes
       SET share_token = $1,
           share_expires_at = $2,
           status = CASE WHEN status = 'draft' THEN 'sent' ELSE status END,
           updated_at = NOW()
       WHERE id = $3 AND workshop_id = $4
       RETURNING *`,
      [token, expiresAt, req.params.id, req.workshopId]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Quote not found.' });
    }

    const baseUrl = process.env.APP_BASE_URL || `${req.protocol}://${req.get('host')}`;
    return res.json({
      share_url: `${baseUrl}/share.html?token=${encodeURIComponent(token)}`,
      expires_at: expiresAt.toISOString(),
      quote: formatQuote(result.rows[0]),
    });
  } catch (err) {
    return next(err);
  }
});

// POST /api/quotes/:id/attachments
router.post('/:id/attachments', async (req, res, next) => {
  try {
    if (!UUID_RE.test(req.params.id)) {
      return res.status(400).json({ error: 'Invalid quote ID.' });
    }
    const check = await pool.query(
      'SELECT id FROM quotes WHERE id = $1 AND workshop_id = $2',
      [req.params.id, req.workshopId]
    );
    if (check.rows.length === 0) {
      return res.status(404).json({ error: 'Quote not found.' });
    }

    const filename = String(req.body.filename || 'attachment').trim().slice(0, 255);
    const dataUrl = String(req.body.data_url || '');
    const mimeMatch = dataUrl.match(/^data:([^;]+);base64,/);
    if (!mimeMatch || !ALLOWED_ATTACHMENT_RE.test(dataUrl)) {
      return res.status(400).json({ error: 'Unsupported attachment type. Use PNG, JPG, WebP, SVG, DXF, or PDF.' });
    }
    if (dataUrl.length > 3 * 1024 * 1024) {
      return res.status(400).json({ error: 'Attachment is too large (max ~2MB).' });
    }
    const mimeType = mimeMatch[1];
    const sizeBytes = Math.round(((dataUrl.length - dataUrl.indexOf(',') - 1) * 3) / 4);

    const ins = await pool.query(
      `INSERT INTO quote_attachments (quote_id, workshop_id, filename, mime_type, size_bytes, data_url)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id, filename, mime_type, size_bytes, data_url, created_at`,
      [req.params.id, req.workshopId, filename, mimeType, sizeBytes, dataUrl]
    );
    return res.status(201).json({ attachment: ins.rows[0] });
  } catch (err) {
    return next(err);
  }
});

// DELETE /api/quotes/:quoteId/attachments/:attId
router.delete('/:quoteId/attachments/:attId', async (req, res, next) => {
  try {
    if (!UUID_RE.test(req.params.quoteId) || !UUID_RE.test(req.params.attId)) {
      return res.status(400).json({ error: 'Invalid ID.' });
    }
    const del = await pool.query(
      'DELETE FROM quote_attachments WHERE id = $1 AND quote_id = $2 AND workshop_id = $3 RETURNING id',
      [req.params.attId, req.params.quoteId, req.workshopId]
    );
    if (del.rows.length === 0) {
      return res.status(404).json({ error: 'Attachment not found.' });
    }
    return res.json({ ok: true, id: del.rows[0].id });
  } catch (err) {
    return next(err);
  }
});

// DELETE /api/quotes/:id (admin only)
router.delete('/:id', requireAdmin, async (req, res, next) => {
  try {
    if (!UUID_RE.test(req.params.id)) {
      return res.status(400).json({ error: 'Invalid quote ID.' });
    }
    const result = await pool.query(
      'DELETE FROM quotes WHERE id = $1 AND workshop_id = $2 RETURNING id',
      [req.params.id, req.workshopId]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Quote not found.' });
    }
    return res.json({ ok: true, id: result.rows[0].id });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
