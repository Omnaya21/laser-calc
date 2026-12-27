const assert = require('node:assert/strict');
const {
  calculateQuote,
  calculatePriceBreaks,
  computeNesting,
  formatMoney,
  roundHalfUp,
} = require('../src/lib/calculator');
const { DEFAULT_SETTINGS, DEFAULT_MATERIALS } = require('../src/db/defaults');

const plywood3 = DEFAULT_MATERIALS.find((m) => m.name === 'Plywood 3mm');
const acrylic3 = DEFAULT_MATERIALS.find((m) => m.name === 'Acrylic 3mm');

// Case 1: Original reference default quote
const c1 = calculateQuote({
  material: plywood3,
  settings: DEFAULT_SETTINGS,
  piece_width_mm: 100,
  piece_height_mm: 100,
  quantity: 1,
  cut_minutes: 5,
  engrave_minutes: 0,
  margin_percent: 30,
  additional_items: [],
});
assert.equal(c1.utilizationPercent.toFixed(1), '4.2');
assert.equal(formatMoney(c1.materialCost), '$0.83');
assert.equal(formatMoney(c1.cutCost), '$2.08');
assert.equal(formatMoney(c1.electricityCost), '$0.13');
assert.equal(formatMoney(c1.laborCost), '$0.67');
assert.equal(formatMoney(c1.subtotal), '$3.70');
assert.equal(formatMoney(c1.profit), '$1.11');
assert.equal(formatMoney(c1.total), '$4.81');
assert.equal(formatMoney(c1.unitPrice), '$4.81');

// Case 2: Original reference Acrylic 3mm qty=10 scenario
const c2 = calculateQuote({
  material: acrylic3,
  settings: DEFAULT_SETTINGS,
  piece_width_mm: 100,
  piece_height_mm: 100,
  quantity: 10,
  cut_minutes: 10,
  engrave_minutes: 6,
  margin_percent: 50,
  additional_items: [{ concept: 'Design setup', amount: 5 }],
});
assert.equal(formatMoney(c2.materialCost), '$15.75');
assert.equal(formatMoney(c2.subtotal), '$30.45');
assert.equal(formatMoney(c2.profit), '$15.23');
assert.equal(formatMoney(c2.total), '$45.68');
assert.equal(formatMoney(c2.unitPrice), '$4.57');

// Case 3: Oversized piece
const c3 = calculateQuote({
  material: plywood3,
  settings: DEFAULT_SETTINGS,
  piece_width_mm: 700,
  piece_height_mm: 500,
  quantity: 1,
  cut_minutes: 5,
  engrave_minutes: 0,
  margin_percent: 30,
});
assert.equal(c3.utilizationPercent.toFixed(1), '145.8');
assert.equal(formatMoney(c3.materialCost), '$28.88');
assert.equal(c3.nesting.exceedsSheet, true);

// Case 4: Smart nesting with kerf & rotation + bed warning
const nest = computeNesting({
  sheetWidthMm: 600,
  sheetHeightMm: 400,
  pieceWidthMm: 190,
  pieceHeightMm: 290,
  quantity: 5,
  kerfMm: 0.5,
  sheetMarginMm: 5,
  bedWidthMm: 400,
  bedHeightMm: 200,
});
assert.ok(nest.piecesPerSheet >= 2, 'Expected at least 2 rotated pieces to fit');
assert.equal(nest.sheetsNeeded, Math.ceil(5 / nest.piecesPerSheet));
assert.equal(nest.exceedsBed, false);

const nestTooBig = computeNesting({
  sheetWidthMm: 600,
  sheetHeightMm: 400,
  pieceWidthMm: 500,
  pieceHeightMm: 450,
  quantity: 1,
  bedWidthMm: 400,
  bedHeightMm: 400,
});
assert.equal(nestTooBig.exceedsBed, true);

// Case 5: Full-sheet billing, machine depreciation, setup fee, min charge, tax/IVA
const c5 = calculateQuote({
  material: plywood3,
  settings: DEFAULT_SETTINGS,
  machine: {
    cut_hourly_rate: 30,
    engrave_hourly_rate: 30,
    electricity_hourly_rate: 2,
    depreciation_hourly_rate: 0.6,
    bed_width_mm: 600,
    bed_height_mm: 400,
  },
  piece_width_mm: 100,
  piece_height_mm: 100,
  quantity: 2,
  cut_minutes: 60,
  engrave_minutes: 0,
  margin_percent: 20,
  billing_mode: 'full_sheet',
  setup_fee: 5,
  minimum_job_charge: 10,
  tax_enabled: true,
  tax_rate_percent: 16,
});
assert.equal(formatMoney(c5.materialCost), '$18.00'); // 1 full sheet
assert.equal(formatMoney(c5.depreciationCost), '$0.60');
assert.equal(formatMoney(c5.setupCost), '$5.00');
assert.equal(c5.minimumApplied, false);
assert.ok(c5.taxAmount > 0);
assert.equal(roundHalfUp(c5.totalBeforeTax + c5.taxAmount, 2), roundHalfUp(c5.total, 2));

// Case 6: Minimum job charge kicks in on tiny job
const c6 = calculateQuote({
  material: plywood3,
  settings: DEFAULT_SETTINGS,
  piece_width_mm: 10,
  piece_height_mm: 10,
  quantity: 1,
  cut_minutes: 1,
  engrave_minutes: 0,
  margin_percent: 10,
  minimum_job_charge: 20,
  tax_enabled: true,
  tax_rate_percent: 10,
});
assert.equal(c6.minimumApplied, true);
assert.equal(formatMoney(c6.totalBeforeTax), '$20.00');
assert.equal(formatMoney(c6.taxAmount), '$2.00');
assert.equal(formatMoney(c6.total), '$22.00');

// Case 7: Bulk price breaks apply tier discounts
const breaks = calculatePriceBreaks({
  material: plywood3,
  settings: DEFAULT_SETTINGS,
  piece_width_mm: 100,
  piece_height_mm: 100,
  quantity: 1,
  cut_minutes: 5,
  engrave_minutes: 0,
  margin_percent: 30,
});
assert.equal(breaks.length, 4);
assert.equal(breaks[0].discountPercent, 0);
assert.equal(breaks[1].discountPercent, 5);
assert.equal(breaks[2].discountPercent, 10);
assert.equal(breaks[3].discountPercent, 15);
assert.ok(breaks[3].unitPrice < breaks[0].unitPrice);

console.log('All v2 laser calculator formula & nesting tests passed (7/7 scenarios).');
