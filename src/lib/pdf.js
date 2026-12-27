const PDFDocument = require('pdfkit');
const { formatMoney } = require('./calculator');

function renderQuotePdf(res, quote, businessName = 'My Laser Workshop') {
  const sym = quote.currency_symbol || '$';
  const folio = String(quote.id).slice(0, 8).toUpperCase();
  const doc = new PDFDocument({ size: 'A4', margin: 48 });

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="quote-${folio}-v${quote.revision_number || 1}.pdf"`
  );

  doc.pipe(res);

  // Header
  doc.fontSize(20).fillColor('#18181b').text(businessName, { continued: false });
  doc.fontSize(9).fillColor('#71717a').text('LASER CUTTING & ENGRAVING');

  doc
    .fontSize(16)
    .fillColor('#e11d2e')
    .text(`QUOTE #${folio} (v${quote.revision_number || 1})`, 48, 48, { align: 'right' });
  doc
    .fontSize(9)
    .fillColor('#52525b')
    .text(`Status: ${String(quote.status || 'draft').toUpperCase().replace('_', ' ')}`, { align: 'right' })
    .text(`Date: ${new Date(quote.created_at).toLocaleDateString('en-US')}`, { align: 'right' });

  doc.moveDown(1.6);
  doc.moveTo(48, doc.y).lineTo(547, doc.y).lineWidth(1.5).strokeColor('#18181b').stroke();
  doc.moveDown(1);

  // Project / Client
  doc.fontSize(9).fillColor('#71717a').text('PROJECT', 48, doc.y);
  const metaY = doc.y;
  doc.fontSize(13).fillColor('#18181b').text(quote.project_name, 48, metaY + 2);
  doc.fontSize(9).fillColor('#71717a').text('CLIENT', 320, metaY - 11);
  doc.fontSize(13).fillColor('#18181b').text(quote.client_name || '—', 320, metaY + 2);
  doc.moveDown(1.5);

  // Technical Specs box
  const boxY = doc.y;
  doc.rect(48, boxY, 499, 72).fillAndStroke('#fafafa', '#e4e4e7');
  doc.fillColor('#71717a').fontSize(8).text('TECHNICAL SPECIFICATIONS', 62, boxY + 10);
  doc.fillColor('#18181b').fontSize(9.5);
  doc.text(`Material: ${quote.material_name}`, 62, boxY + 28);
  doc.text(`Machine: ${quote.machine_name || 'Default Laser'}`, 300, boxY + 28);
  doc.text(`Piece: ${quote.piece_width_mm} × ${quote.piece_height_mm} mm   Qty: ${quote.quantity}`, 62, boxY + 46);
  doc.text(`Time: ${Number(quote.cut_minutes).toFixed(1)}m cut / ${Number(quote.engrave_minutes).toFixed(1)}m engrave`, 300, boxY + 46);
  doc.y = boxY + 90;

  // Breakdown table
  const drawRow = (label, amount, opts = {}) => {
    const y = doc.y;
    if (opts.bold) doc.font('Helvetica-Bold');
    else doc.font('Helvetica');
    doc.fontSize(10).fillColor(opts.color || '#18181b').text(label, 52, y);
    doc.text(amount, 380, y, { width: 160, align: 'right' });
    doc.moveTo(48, y + 18).lineTo(547, y + 18).lineWidth(0.5).strokeColor('#e4e4e7').stroke();
    doc.y = y + 24;
  };

  doc.font('Helvetica-Bold').fontSize(9).fillColor('#71717a').text('COST BREAKDOWN', 48, doc.y);
  doc.moveDown(0.5);

  drawRow(
    `Material (${quote.billing_mode === 'full_sheet' ? `${quote.sheets_needed} full sheet(s)` : `${Number(quote.utilization_percent).toFixed(1)}% area + ${Math.round(quote.material_waste_factor * 100)}% waste`})`,
    formatMoney(quote.material_cost, sym)
  );
  drawRow(`Cutting (${Number(quote.cut_minutes).toFixed(1)} min @ ${formatMoney(quote.cut_hourly_rate, sym)}/h)`, formatMoney(quote.cut_cost, sym));
  drawRow(`Engraving (${Number(quote.engrave_minutes).toFixed(1)} min @ ${formatMoney(quote.engrave_hourly_rate, sym)}/h)`, formatMoney(quote.engrave_cost, sym));
  drawRow(`Electricity (${Number(quote.total_minutes).toFixed(1)} min @ ${formatMoney(quote.electricity_hourly_rate, sym)}/h)`, formatMoney(quote.electricity_cost, sym));
  drawRow(`Labor (${Number(quote.total_minutes).toFixed(1)} min @ ${formatMoney(quote.labor_hourly_rate, sym)}/h)`, formatMoney(quote.labor_cost, sym));
  if (Number(quote.depreciation_cost) > 0) {
    drawRow(`Machine Depreciation (${Number(quote.total_minutes).toFixed(1)} min)`, formatMoney(quote.depreciation_cost, sym));
  }
  if (Number(quote.setup_cost) > 0) {
    drawRow('Setup Fee', formatMoney(quote.setup_cost, sym));
  }
  for (const item of quote.additional_items || []) {
    drawRow(item.concept || 'Additional Cost', formatMoney(item.amount, sym));
  }

  drawRow('Subtotal', formatMoney(quote.subtotal, sym), { bold: true });
  drawRow(`Profit (${Number(quote.margin_percent).toFixed(0)}%)`, formatMoney(quote.profit, sym), { color: '#e11d2e' });
  if (Number(quote.minimum_adjustment) > 0) {
    drawRow('Minimum Job Charge Adjustment', formatMoney(quote.minimum_adjustment, sym));
  }
  if (quote.tax_enabled && Number(quote.tax_amount) > 0) {
    drawRow(`Tax (${Number(quote.tax_rate_percent).toFixed(2)}%)`, formatMoney(quote.tax_amount, sym));
  }

  doc.moveDown(0.5);
  const bannerY = doc.y;
  doc.rect(48, bannerY, 499, 58).fill('#141417');
  doc.font('Helvetica').fontSize(8.5).fillColor('#a1a1aa').text(`TOTAL ${quote.currency_code}`, 64, bannerY + 12);
  doc.font('Helvetica-Bold').fontSize(22).fillColor('#ffffff').text(formatMoney(quote.total, sym), 64, bannerY + 24);
  doc.font('Helvetica').fontSize(8.5).fillColor('#a1a1aa').text(`PER UNIT (×${quote.quantity})`, 360, bannerY + 12, { width: 170, align: 'right' });
  doc.font('Helvetica-Bold').fontSize(16).fillColor('#ffffff').text(formatMoney(quote.unit_price, sym), 360, bannerY + 28, { width: 170, align: 'right' });

  doc.y = bannerY + 76;

  if (quote.notes) {
    doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#71717a').text('NOTES', 48, doc.y);
    doc.moveDown(0.3);
    doc.font('Helvetica').fontSize(10).fillColor('#18181b').text(quote.notes, { width: 499 });
    doc.moveDown(1);
  }

  doc.font('Helvetica').fontSize(8.5).fillColor('#71717a').text(
    `${businessName} · Quote valid for 15 days`,
    48,
    770,
    { align: 'center', width: 499 }
  );

  doc.end();
}

module.exports = { renderQuotePdf };
