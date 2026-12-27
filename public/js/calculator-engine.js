/**
 * Shared Laser Cut Cost Calculation & Smart Nesting Engine
 * Runs identically in the browser (real-time preview) and on Express (authoritative save).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.LaserCalculator = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  function toFiniteNumber(value, fallback = 0) {
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
  }

  /**
   * Standard half-up rounding to avoid IEEE-754 quirks like (0.825).toFixed(2) === "0.82".
   */
  function roundHalfUp(value, decimals = 2) {
    const n = toFiniteNumber(value, 0);
    const sign = n < 0 ? -1 : 1;
    const abs = Math.abs(n);
    const factor = Math.pow(10, decimals);
    return (sign * Math.round((abs + 1e-12) * factor)) / factor;
  }

  function formatMoney(value, symbol = '$') {
    const rounded = roundHalfUp(value, 2);
    return `${symbol}${rounded.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  }

  /**
   * Rectangular 2D grid nesting check (tries 0° and 90° orientations).
   * Accounts for outer sheet margin and kerf spacing between adjacent pieces.
   */
  function computeNesting({
    sheetWidthMm,
    sheetHeightMm,
    pieceWidthMm,
    pieceHeightMm,
    quantity,
    kerfMm = 0,
    sheetMarginMm = 0,
    bedWidthMm = 0,
    bedHeightMm = 0,
  }) {
    const sw = Math.max(0, toFiniteNumber(sheetWidthMm, 0));
    const sh = Math.max(0, toFiniteNumber(sheetHeightMm, 0));
    const pw = Math.max(0, toFiniteNumber(pieceWidthMm, 0));
    const ph = Math.max(0, toFiniteNumber(pieceHeightMm, 0));
    const qty = Math.max(1, Math.floor(toFiniteNumber(quantity, 1)));
    const kerf = Math.max(0, toFiniteNumber(kerfMm, 0));
    const margin = Math.max(0, toFiniteNumber(sheetMarginMm, 0));

    const usableW = Math.max(0, sw - 2 * margin);
    const usableH = Math.max(0, sh - 2 * margin);

    let cols = 0;
    let rows = 0;
    let rotated = false;
    let piecesPerSheet = 0;

    if (pw > 0 && ph > 0 && usableW > 0 && usableH > 0) {
      // Orientation A: normal
      const colsA = usableW >= pw ? Math.floor((usableW + kerf) / (pw + kerf)) : 0;
      const rowsA = usableH >= ph ? Math.floor((usableH + kerf) / (ph + kerf)) : 0;
      const countA = colsA * rowsA;

      // Orientation B: rotated 90 degrees
      const colsB = usableW >= ph ? Math.floor((usableW + kerf) / (ph + kerf)) : 0;
      const rowsB = usableH >= pw ? Math.floor((usableH + kerf) / (pw + kerf)) : 0;
      const countB = colsB * rowsB;

      if (countB > countA) {
        cols = colsB;
        rows = rowsB;
        rotated = true;
        piecesPerSheet = countB;
      } else {
        cols = colsA;
        rows = rowsA;
        rotated = false;
        piecesPerSheet = countA;
      }
    }

    const exceedsSheet = pw > 0 && ph > 0 && piecesPerSheet === 0;
    const sheetArea = sw * sh;
    const piecesArea = pw * ph * qty;
    const areaRatio = sheetArea > 0 ? piecesArea / sheetArea : 0;
    const sheetsNeededExact = piecesPerSheet > 0 ? Math.ceil(qty / piecesPerSheet) : Math.max(1, Math.ceil(areaRatio));

    // Check machine bed size (normal or rotated 90°)
    const bw = Math.max(0, toFiniteNumber(bedWidthMm, 0));
    const bh = Math.max(0, toFiniteNumber(bedHeightMm, 0));
    let exceedsBed = false;
    if (bw > 0 && bh > 0 && pw > 0 && ph > 0) {
      const fitsNormal = pw <= bw && ph <= bh;
      const fitsRotated = ph <= bw && pw <= bh;
      exceedsBed = !fitsNormal && !fitsRotated;
    }

    return {
      cols,
      rows,
      rotated,
      piecesPerSheet,
      sheetsNeeded: sheetsNeededExact,
      usableWidthMm: usableW,
      usableHeightMm: usableH,
      exceedsSheet,
      exceedsBed,
      sheetArea,
      piecesArea,
      areaRatio,
    };
  }

  function normalizeTierDiscounts(tiers) {
    if (!Array.isArray(tiers)) return [];
    return tiers
      .map((t) => ({
        min_qty: Math.max(1, Math.floor(toFiniteNumber(t && t.min_qty, 0))),
        discount_percent: Math.max(0, Math.min(100, toFiniteNumber(t && t.discount_percent, 0))),
      }))
      .filter((t) => t.min_qty > 1 && t.discount_percent > 0)
      .sort((a, b) => a.min_qty - b.min_qty);
  }

  function calculateQuote(params) {
    const material = params.material || {};
    const settings = params.settings || {};
    const machine = params.machine || {};

    const sheetWidthMm = Math.max(0, toFiniteNumber(material.sheet_width_mm, 0));
    const sheetHeightMm = Math.max(0, toFiniteNumber(material.sheet_height_mm, 0));
    const sheetPrice = Math.max(0, toFiniteNumber(material.sheet_price, 0));
    const wasteFactor = Math.max(0, toFiniteNumber(material.waste_factor, 0));

    const pieceWidthMm = Math.max(0, toFiniteNumber(params.piece_width_mm, 0));
    const pieceHeightMm = Math.max(0, toFiniteNumber(params.piece_height_mm, 0));
    const quantity = Math.max(1, Math.floor(toFiniteNumber(params.quantity, 1)));

    const cutMinutes = Math.max(0, toFiniteNumber(params.cut_minutes, 0));
    const engraveMinutes = Math.max(0, toFiniteNumber(params.engrave_minutes, 0));
    const marginPercent = Math.max(0, toFiniteNumber(params.margin_percent, 0));

    // Rates: machine overrides settings when provided
    const cutHourlyRate = Math.max(
      0,
      toFiniteNumber(
        machine.cut_hourly_rate !== undefined ? machine.cut_hourly_rate : settings.cut_hourly_rate,
        0
      )
    );
    const engraveHourlyRate = Math.max(
      0,
      toFiniteNumber(
        machine.engrave_hourly_rate !== undefined
          ? machine.engrave_hourly_rate
          : settings.engrave_hourly_rate,
        0
      )
    );
    const electricityHourlyRate = Math.max(
      0,
      toFiniteNumber(
        machine.electricity_hourly_rate !== undefined
          ? machine.electricity_hourly_rate
          : settings.electricity_hourly_rate,
        0
      )
    );
    const laborHourlyRate = Math.max(0, toFiniteNumber(settings.labor_hourly_rate, 0));
    const depreciationHourlyRate = Math.max(
      0,
      toFiniteNumber(
        machine.depreciation_hourly_rate !== undefined
          ? machine.depreciation_hourly_rate
          : settings.depreciation_hourly_rate,
        0
      )
    );

    const billingMode =
      params.billing_mode === 'full_sheet' ||
      (!params.billing_mode && settings.billing_mode_default === 'full_sheet')
        ? 'full_sheet'
        : 'area';

    const kerfMm = Math.max(
      0,
      toFiniteNumber(params.kerf_mm !== undefined ? params.kerf_mm : settings.kerf_mm, 0)
    );
    const sheetMarginMm = Math.max(
      0,
      toFiniteNumber(
        params.sheet_margin_mm !== undefined ? params.sheet_margin_mm : settings.sheet_margin_mm,
        0
      )
    );

    const setupFee = Math.max(
      0,
      toFiniteNumber(params.setup_fee !== undefined ? params.setup_fee : settings.setup_fee, 0)
    );
    const minimumJobCharge = Math.max(
      0,
      toFiniteNumber(
        params.minimum_job_charge !== undefined
          ? params.minimum_job_charge
          : settings.minimum_job_charge,
        0
      )
    );

    const taxEnabled =
      params.tax_enabled !== undefined
        ? Boolean(params.tax_enabled)
        : Boolean(settings.tax_enabled_default);
    const taxRatePercent = taxEnabled
      ? Math.max(
          0,
          toFiniteNumber(
            params.tax_rate_percent !== undefined
              ? params.tax_rate_percent
              : settings.tax_rate_percent,
            0
          )
        )
      : 0;

    const additionalItems = Array.isArray(params.additional_items)
      ? params.additional_items.map((item) => ({
          concept: String((item && item.concept) || '').trim(),
          amount: Math.max(0, toFiniteNumber(item && item.amount, 0)),
        }))
      : [];

    // 1. Nesting & Sheet Utilization
    const nesting = computeNesting({
      sheetWidthMm,
      sheetHeightMm,
      pieceWidthMm,
      pieceHeightMm,
      quantity,
      kerfMm,
      sheetMarginMm,
      bedWidthMm: machine.bed_width_mm || 0,
      bedHeightMm: machine.bed_height_mm || 0,
    });

    const utilizationRatio = nesting.areaRatio;
    const utilizationPercent = utilizationRatio * 100;

    // 2. Material cost (area billing matches original Laser exactly; full_sheet bills whole sheets)
    const materialCost =
      billingMode === 'full_sheet'
        ? nesting.sheetsNeeded * sheetPrice
        : utilizationRatio * sheetPrice * (1 + wasteFactor);

    // 3. Machine time (job-level, not multiplied by quantity)
    const cutHours = cutMinutes / 60;
    const engraveHours = engraveMinutes / 60;
    const totalMinutes = cutMinutes + engraveMinutes;
    const totalHours = totalMinutes / 60;

    // 4. Machine, electricity, labor, depreciation, setup & additional costs
    const cutCost = cutHours * cutHourlyRate;
    const engraveCost = engraveHours * engraveHourlyRate;
    const electricityCost = totalHours * electricityHourlyRate;
    const laborCost = totalHours * laborHourlyRate;
    const depreciationCost = totalHours * depreciationHourlyRate;
    const setupCost = setupFee;
    const additionalCost = additionalItems.reduce((sum, item) => sum + item.amount, 0);

    // 5. Subtotal, profit, minimum job charge, tax, total & unit price
    const subtotal =
      materialCost +
      cutCost +
      engraveCost +
      electricityCost +
      laborCost +
      depreciationCost +
      setupCost +
      additionalCost;

    const profit = subtotal * (marginPercent / 100);
    const rawTotal = subtotal + profit;
    const minimumAdjustment = minimumJobCharge > rawTotal ? minimumJobCharge - rawTotal : 0;
    const totalBeforeTax = rawTotal + minimumAdjustment;
    const taxAmount = taxEnabled ? totalBeforeTax * (taxRatePercent / 100) : 0;
    const total = totalBeforeTax + taxAmount;
    const unitPrice = total / quantity;

    return {
      sheetArea: nesting.sheetArea,
      piecesArea: nesting.piecesArea,
      utilizationRatio,
      utilizationPercent,
      nesting,
      billingMode,
      totalMinutes,
      totalHours,
      materialCost,
      cutCost,
      engraveCost,
      electricityCost,
      laborCost,
      depreciationCost,
      setupCost,
      additionalCost,
      subtotal,
      profit,
      minimumAdjustment,
      minimumApplied: minimumAdjustment > 0,
      totalBeforeTax,
      taxEnabled,
      taxRatePercent,
      taxAmount,
      total,
      unitPrice,
      additionalItems,
      quantity,
      marginPercent,
    };
  }

  /**
   * Computes bulk quantity price breaks (default: 1, 10, 50, 100 units).
   * Scales machine time proportionally to quantity relative to the baseline job.
   */
  function calculatePriceBreaks(baseParams, breakQuantities = [1, 10, 50, 100]) {
    const baseQty = Math.max(1, Math.floor(toFiniteNumber(baseParams.quantity, 1)));
    const baseCutPerUnit = Math.max(0, toFiniteNumber(baseParams.cut_minutes, 0)) / baseQty;
    const baseEngravePerUnit = Math.max(0, toFiniteNumber(baseParams.engrave_minutes, 0)) / baseQty;
    const tiers = normalizeTierDiscounts(
      baseParams.tier_discounts || (baseParams.settings && baseParams.settings.tier_discounts) || []
    );

    return breakQuantities.map((qty) => {
      const q = Math.max(1, Math.floor(qty));
      const calc = calculateQuote({
        ...baseParams,
        quantity: q,
        cut_minutes: baseCutPerUnit * q,
        engrave_minutes: baseEngravePerUnit * q,
      });

      // Find highest applicable tier discount
      let discountPercent = 0;
      for (const tier of tiers) {
        if (q >= tier.min_qty) discountPercent = tier.discount_percent;
      }

      const discountedTotal = calc.total * (1 - discountPercent / 100);
      const discountedUnit = discountedTotal / q;

      return {
        quantity: q,
        discountPercent,
        total: discountedTotal,
        unitPrice: discountedUnit,
        sheetsNeeded: calc.nesting.sheetsNeeded,
      };
    });
  }

  return {
    roundHalfUp,
    formatMoney,
    computeNesting,
    normalizeTierDiscounts,
    calculateQuote,
    calculatePriceBreaks,
  };
});
