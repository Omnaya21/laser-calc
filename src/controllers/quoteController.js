const crypto = require('crypto');
const pool = require('../db/pool');
const QuoteModel = require('../models/quoteModel');
const MaterialModel = require('../models/materialModel');
const MachineModel = require('../models/machineModel');
const ClientModel = require('../models/clientModel');
const SettingsModel = require('../models/settingsModel');
const AttachmentModel = require('../models/attachmentModel');
const { calculateQuote } = require('../lib/calculator');
const { QUOTE_STATUSES } = require('../db/defaults');
const { renderQuotePdf } = require('../lib/pdf');
const { getSafeBaseUrl } = require('../lib/url');

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ALLOWED_ATTACHMENT_RE = /^data:(image\/(png|jpeg|jpg|webp)|application\/pdf|application\/octet-stream|text\/plain|image\/vnd\.dxf);base64,/;

function escapeCsvCell(value) {
  let str = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(str)) str = `'${str}`;
  return `"${str.replace(/"/g, '""')}"`;
}

const QuoteController = {
  async list(req, res, next) {
    try {
      const search = String(req.query.q || '').trim();
      const status = String(req.query.status || '').trim().toLowerCase();
      const quotes = await QuoteModel.listByWorkshop(req.workshopId, { search, status });
      const count = quotes.length;
      const totalSum = quotes.reduce((sum, q) => sum + q.total, 0);
      const average = count > 0 ? totalSum / count : 0;
      return res.json({ quotes, stats: { count, totalSum, average } });
    } catch (err) {
      return next(err);
    }
  },

  async exportCsv(req, res, next) {
    try {
      const rows = await QuoteModel.listByWorkshop(req.workshopId);
      const headers = [
        'Folio', 'Revision', 'Status', 'Project', 'Client', 'Material', 'Machine',
        'Piece Width (mm)', 'Piece Height (mm)', 'Quantity', 'Sheets Needed',
        'Cut Min', 'Engrave Min', 'Subtotal', 'Margin (%)', 'Profit', 'Tax',
        'Total', 'Unit Price', 'Currency', 'Created At',
      ];
      const lines = [headers.map(escapeCsvCell).join(',')];
      for (const r of rows) {
        lines.push([
          String(r.id).slice(0, 8).toUpperCase(),
          `v${r.revision_number || 1}`,
          r.status, r.project_name, r.client_name, r.material_name, r.machine_name,
          r.piece_width_mm, r.piece_height_mm, r.quantity, r.sheets_needed,
          r.cut_minutes, r.engrave_minutes,
          Number(r.subtotal).toFixed(2), Number(r.margin_percent).toFixed(1),
          Number(r.profit).toFixed(2), Number(r.tax_amount || 0).toFixed(2),
          Number(r.total).toFixed(2), Number(r.unit_price).toFixed(2),
          r.currency_code, new Date(r.created_at).toISOString(),
        ].map(escapeCsvCell).join(','));
      }
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="laser-quotes-export.csv"');
      return res.send(lines.join('\r\n'));
    } catch (err) {
      return next(err);
    }
  },

  async getById(req, res, next) {
    try {
      if (!UUID_RE.test(req.params.id)) {
        return res.status(400).json({ error: 'Invalid quote ID.' });
      }
      const quote = await QuoteModel.findById(req.params.id, req.workshopId);
      if (!quote) return res.status(404).json({ error: 'Quote not found.' });

      const [business, attachments] = await Promise.all([
        SettingsModel.findBusinessIdentity(req.workshopId),
        AttachmentModel.listByQuote(req.params.id),
      ]);
      return res.json({ quote, business, attachments });
    } catch (err) {
      return next(err);
    }
  },

  async getTicket(req, res, next) {
    try {
      if (!UUID_RE.test(req.params.id)) {
        return res.status(400).json({ error: 'Invalid quote ID.' });
      }
      const ticket = await QuoteModel.findTicketById(req.params.id, req.workshopId);
      if (!ticket) return res.status(404).json({ error: 'Quote not found.' });

      const [business, attachments] = await Promise.all([
        SettingsModel.findBusinessIdentity(req.workshopId),
        AttachmentModel.listByQuote(req.params.id),
      ]);
      return res.json({ ticket, business, attachments });
    } catch (err) {
      return next(err);
    }
  },

  async downloadPdf(req, res, next) {
    try {
      if (!UUID_RE.test(req.params.id)) {
        return res.status(400).json({ error: 'Invalid quote ID.' });
      }
      const quote = await QuoteModel.findById(req.params.id, req.workshopId);
      if (!quote) return res.status(404).json({ error: 'Quote not found.' });

      const business = await SettingsModel.findBusinessIdentity(req.workshopId);
      return renderQuotePdf(res, quote, business.business_name);
    } catch (err) {
      return next(err);
    }
  },

  async create(req, res, next) {
    try {
      const projectName = String(req.body.project_name || '').trim();
      if (!projectName) return res.status(400).json({ error: 'Please enter a project name.' });

      const materialId = req.body.material_id;
      if (!materialId || !UUID_RE.test(String(materialId))) {
        return res.status(400).json({ error: 'Please select a valid material.' });
      }

      const [material, settings] = await Promise.all([
        MaterialModel.findById(materialId, req.workshopId),
        SettingsModel.findByWorkshop(req.workshopId),
      ]);
      if (!material) return res.status(404).json({ error: 'Selected material was not found.' });
      if (!settings) return res.status(400).json({ error: 'Workshop settings are missing.' });

      let machine = null;
      if (req.body.machine_id && UUID_RE.test(String(req.body.machine_id))) {
        machine = await MachineModel.findById(req.body.machine_id, req.workshopId);
      }

      let clientId = null;
      let clientName = String(req.body.client_name || '').trim().slice(0, 160);
      if (req.body.client_id && UUID_RE.test(String(req.body.client_id))) {
        const clientRow = await ClientModel.findById(req.body.client_id, req.workshopId);
        if (clientRow) {
          clientId = clientRow.id;
          if (!clientName) clientName = clientRow.name;
        }
      }

      let parentQuoteId = null;
      let revisionNumber = 1;
      if (req.body.parent_quote_id && UUID_RE.test(String(req.body.parent_quote_id))) {
        const rev = await QuoteModel.findNextRevision(req.body.parent_quote_id, req.workshopId);
        parentQuoteId = rev.parentQuoteId;
        revisionNumber = rev.revisionNumber;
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

      if (!Number.isFinite(pieceWidthMm) || pieceWidthMm < 0) return res.status(400).json({ error: 'Piece width must be 0 or greater.' });
      if (!Number.isFinite(pieceHeightMm) || pieceHeightMm < 0) return res.status(400).json({ error: 'Piece height must be 0 or greater.' });
      if (!Number.isInteger(quantity) || quantity < 1) return res.status(400).json({ error: 'Quantity must be at least 1.' });
      if (!Number.isFinite(cutMinutes) || cutMinutes < 0) return res.status(400).json({ error: 'Cut time must be 0 or greater.' });
      if (!Number.isFinite(engraveMinutes) || engraveMinutes < 0) return res.status(400).json({ error: 'Engrave time must be 0 or greater.' });
      if (!Number.isFinite(marginPercent) || marginPercent < 0) return res.status(400).json({ error: 'Profit margin must be 0 or greater.' });

      const billingMode = req.body.billing_mode === 'full_sheet' ? 'full_sheet' : 'area';
      const taxEnabled =
        req.body.tax_enabled !== undefined ? Boolean(req.body.tax_enabled) : Boolean(settings.tax_enabled_default);
      const taxRatePercent =
        req.body.tax_rate_percent !== undefined ? Number(req.body.tax_rate_percent) : Number(settings.tax_rate_percent || 0);
      const setupFee =
        req.body.setup_fee !== undefined ? Number(req.body.setup_fee) : Number(settings.setup_fee || 0);
      const minimumJobCharge =
        req.body.minimum_job_charge !== undefined ? Number(req.body.minimum_job_charge) : Number(settings.minimum_job_charge || 0);
      const kerfMm =
        req.body.kerf_mm !== undefined ? Number(req.body.kerf_mm) : Number(settings.kerf_mm ?? 0.2);
      const sheetMarginMm =
        req.body.sheet_margin_mm !== undefined ? Number(req.body.sheet_margin_mm) : Number(settings.sheet_margin_mm ?? 5);

      if (!Number.isFinite(taxRatePercent) || taxRatePercent < 0) return res.status(400).json({ error: 'Tax rate must be 0 or greater.' });
      if (!Number.isFinite(setupFee) || setupFee < 0) return res.status(400).json({ error: 'Setup fee must be 0 or greater.' });
      if (!Number.isFinite(minimumJobCharge) || minimumJobCharge < 0) return res.status(400).json({ error: 'Minimum job charge must be 0 or greater.' });
      if (!Number.isFinite(kerfMm) || kerfMm < 0) return res.status(400).json({ error: 'Kerf (mm) must be 0 or greater.' });
      if (!Number.isFinite(sheetMarginMm) || sheetMarginMm < 0) return res.status(400).json({ error: 'Sheet margin (mm) must be 0 or greater.' });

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
      const engraveRateUsed = machine ? Number(machine.engrave_hourly_rate) : Number(settings.engrave_hourly_rate);
      const elecRateUsed = machine ? Number(machine.electricity_hourly_rate) : Number(settings.electricity_hourly_rate);
      const depRateUsed = machine ? Number(machine.depreciation_hourly_rate) : Number(settings.depreciation_hourly_rate || 0);

      const quote = await QuoteModel.create([
        req.user.id, req.workshopId, material.id, machine ? machine.id : null, clientId, parentQuoteId, revisionNumber,
        projectName.slice(0, 200), clientName, notes,
        material.name, material.sheet_price, material.sheet_width_mm, material.sheet_height_mm, material.thickness_mm, material.waste_factor,
        machine ? machine.name : 'Default Laser', machine ? machine.bed_width_mm : 600, machine ? machine.bed_height_mm : 400,
        pieceWidthMm, pieceHeightMm, quantity, cutMinutes, engraveMinutes,
        marginPercent, billingMode, kerfMm, sheetMarginMm,
        setupFee, minimumJobCharge, taxEnabled, taxRatePercent,
        cadFilename, Number.isFinite(cadPathLen) ? cadPathLen : null,
        settings.currency_code, settings.currency_symbol,
        cutRateUsed, engraveRateUsed, elecRateUsed, Number(settings.labor_hourly_rate), depRateUsed,
        JSON.stringify(calc.additionalItems), calc.nesting.piecesPerSheet, calc.nesting.sheetsNeeded,
        calc.utilizationPercent, calc.totalMinutes, calc.totalHours,
        calc.materialCost, calc.cutCost, calc.engraveCost, calc.electricityCost, calc.laborCost,
        calc.depreciationCost, calc.setupCost, calc.additionalCost,
        calc.subtotal, calc.profit, calc.minimumAdjustment, calc.totalBeforeTax, calc.taxAmount, calc.total, calc.unitPrice,
      ]);

      return res.status(201).json({ quote });
    } catch (err) {
      return next(err);
    }
  },

  async updateStatus(req, res, next) {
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
      const q = await QuoteModel.findByIdForUpdate(req.params.id, req.workshopId, client);
      if (!q) {
        await client.query('ROLLBACK');
        return res.status(404).json({ error: 'Quote not found.' });
      }

      let stockWarning = null;
      let stockDeducted = q.stock_deducted;
      let sheetsDeducted = Number(q.sheets_deducted || 0);

      if (!q.stock_deducted && q.material_id && (newStatus === 'approved' || newStatus === 'in_production')) {
        const sheetsToDeduct =
          q.billing_mode === 'full_sheet'
            ? Math.max(1, Number(q.sheets_needed || 1))
            : Math.max(0.01, Number(q.utilization_percent || 0) / 100);
        const amount = Number(sheetsToDeduct.toFixed(2));
        const mat = await MaterialModel.adjustStock(q.material_id, req.workshopId, -amount, client);
        stockDeducted = true;
        sheetsDeducted = amount;
        if (mat && mat.is_low_stock) {
          stockWarning = `Low stock alert: ${mat.name} has ${mat.stock_sheets.toFixed(2)} sheet(s) remaining.`;
        }
      }

      const quote = await QuoteModel.updateStatus(
        req.params.id,
        req.workshopId,
        { status: newStatus, stockDeducted, sheetsDeducted },
        client
      );
      await client.query('COMMIT');
      return res.json({ quote, stock_warning: stockWarning });
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      return next(err);
    } finally {
      client.release();
    }
  },

  async createShareLink(req, res, next) {
    try {
      if (!UUID_RE.test(req.params.id)) {
        return res.status(400).json({ error: 'Invalid quote ID.' });
      }
      const rawDays = req.body.days_valid === undefined || req.body.days_valid === '' ? 15 : Number(req.body.days_valid);
      if (!Number.isFinite(rawDays)) {
        return res.status(400).json({ error: 'days_valid must be a valid number.' });
      }
      const daysValid = Math.min(90, Math.max(1, rawDays));
      const token = crypto.randomBytes(24).toString('hex');
      const expiresAt = new Date(Date.now() + daysValid * 24 * 60 * 60 * 1000);

      const quote = await QuoteModel.setShareToken(req.params.id, req.workshopId, token, expiresAt);
      if (!quote) return res.status(404).json({ error: 'Quote not found.' });

      const baseUrl = getSafeBaseUrl(req);
      return res.json({
        share_url: `${baseUrl}/share?token=${encodeURIComponent(token)}`,
        expires_at: expiresAt.toISOString(),
        quote,
      });
    } catch (err) {
      return next(err);
    }
  },

  async addAttachment(req, res, next) {
    try {
      if (!UUID_RE.test(req.params.id)) {
        return res.status(400).json({ error: 'Invalid quote ID.' });
      }
      const exists = await QuoteModel.exists(req.params.id, req.workshopId);
      if (!exists) return res.status(404).json({ error: 'Quote not found.' });

      const filename = String(req.body.filename || 'attachment').trim().slice(0, 255);
      const dataUrl = String(req.body.data_url || '');
      const mimeMatch = dataUrl.match(/^data:([^;]+);base64,/);
      if (!mimeMatch || !ALLOWED_ATTACHMENT_RE.test(dataUrl)) {
        return res.status(400).json({ error: 'Unsupported attachment type. Use PNG, JPG, WebP, DXF, TXT, or PDF.' });
      }
      if (dataUrl.length > 3 * 1024 * 1024) {
        return res.status(400).json({ error: 'Attachment is too large (max ~2MB).' });
      }

      const attachment = await AttachmentModel.create({
        quoteId: req.params.id,
        workshopId: req.workshopId,
        filename,
        mimeType: mimeMatch[1],
        sizeBytes: Math.round(((dataUrl.length - dataUrl.indexOf(',') - 1) * 3) / 4),
        dataUrl,
      });
      return res.status(201).json({ attachment });
    } catch (err) {
      return next(err);
    }
  },

  async removeAttachment(req, res, next) {
    try {
      if (!UUID_RE.test(req.params.quoteId) || !UUID_RE.test(req.params.attId)) {
        return res.status(400).json({ error: 'Invalid ID.' });
      }
      const removed = await AttachmentModel.remove(req.params.attId, req.params.quoteId, req.workshopId);
      if (!removed) return res.status(404).json({ error: 'Attachment not found.' });
      return res.json({ ok: true, id: removed.id });
    } catch (err) {
      return next(err);
    }
  },

  async remove(req, res, next) {
    try {
      if (!UUID_RE.test(req.params.id)) {
        return res.status(400).json({ error: 'Invalid quote ID.' });
      }
      const removed = await QuoteModel.remove(req.params.id, req.workshopId);
      if (!removed) return res.status(404).json({ error: 'Quote not found.' });
      return res.json({ ok: true, id: removed.id });
    } catch (err) {
      return next(err);
    }
  },
};

module.exports = QuoteController;
