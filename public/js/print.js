(function () {
  const { formatMoney } = window.LaserCalculator;
  const root = document.getElementById('print-root');
  document.getElementById('btn-print').addEventListener('click', () => window.print());

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function formatDate(iso) {
    try {
      return new Intl.DateTimeFormat('en-US', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
    } catch (_err) {
      return String(iso || '');
    }
  }

  async function loadQuote() {
    const id = new URLSearchParams(window.location.search).get('id');
    if (!id) { root.innerHTML = '<p>Missing quote ID.</p>'; return; }

    const res = await fetch(`/api/quotes/${encodeURIComponent(id)}`);
    if (res.status === 401) { window.location.href = '/login.html'; return; }
    if (!res.ok) { root.innerHTML = '<p>Quote not found.</p>'; return; }

    const { quote: q, business } = await res.json();
    const sym = q.currency_symbol || '$';
    const folio = String(q.id).slice(0, 8).toUpperCase();
    const bizName = (business && business.business_name) || 'My Laser Workshop';
    const logoUrl = business && business.logo_data_url;

    document.title = `Quote #${folio} v${q.revision_number || 1} · ${q.project_name}`;

    const additionalRows = (q.additional_items || [])
      .map((item) => `<tr><td>${escapeHtml(item.concept || 'Additional cost')}</td><td class="mono" style="text-align:right;">${formatMoney(item.amount, sym)}</td></tr>`)
      .join('');

    root.innerHTML = `
      <header class="print-header">
        <div class="print-brand">
          ${logoUrl ? `<img src="${escapeHtml(logoUrl)}" alt="${escapeHtml(bizName)} logo" class="print-logo" />` : ''}
          <div>
            <div style="font-size:20px; font-weight:700;">${escapeHtml(bizName)}</div>
            <div class="mono" style="font-size:11px; color:var(--text-muted);">LASER CUTTING &amp; ENGRAVING</div>
          </div>
        </div>
        <div class="print-meta">
          <strong>QUOTE</strong>
          <div>FOLIO #${escapeHtml(folio)} · v${q.revision_number || 1}</div>
          <div>${escapeHtml(formatDate(q.created_at))}</div>
        </div>
      </header>

      <section class="print-project-grid">
        <div><div class="print-label">Project</div><div class="print-value-lg">${escapeHtml(q.project_name)}</div></div>
        <div><div class="print-label">Client</div><div class="print-value-lg">${q.client_name ? escapeHtml(q.client_name) : '—'}</div></div>
      </section>

      <section class="print-specs-box">
        <div class="print-label">Technical Specifications</div>
        <div class="print-specs-grid">
          <div><div class="print-label">Material</div><div class="print-spec-val">${escapeHtml(q.material_name)}</div></div>
          <div><div class="print-label">Machine</div><div class="print-spec-val">${escapeHtml(q.machine_name || 'Default Laser')}</div></div>
          <div><div class="print-label">Piece Size</div><div class="print-spec-val">${q.piece_width_mm} × ${q.piece_height_mm} mm</div></div>
          <div><div class="print-label">Quantity</div><div class="print-spec-val">${q.quantity} (${q.sheets_needed || 1} sheet(s))</div></div>
          <div><div class="print-label">Cut Time</div><div class="print-spec-val">${Number(q.cut_minutes).toFixed(1)} min</div></div>
          <div><div class="print-label">Engrave Time</div><div class="print-spec-val">${Number(q.engrave_minutes).toFixed(1)} min</div></div>
        </div>
      </section>

      <section>
        <div class="print-label" style="margin-bottom:8px;">Cost Breakdown</div>
        <table>
          <thead><tr><th>Item</th><th style="text-align:right;">Amount</th></tr></thead>
          <tbody>
            <tr>
              <td>Material (${q.billing_mode === 'full_sheet' ? `${q.sheets_needed} full sheet(s)` : `${Number(q.utilization_percent).toFixed(1)}% area + ${Math.round(q.material_waste_factor * 100)}% waste`})</td>
              <td class="mono" style="text-align:right;">${formatMoney(q.material_cost, sym)}</td>
            </tr>
            <tr><td>Cutting (${Number(q.cut_minutes).toFixed(1)} min @ ${formatMoney(q.cut_hourly_rate, sym)}/h)</td><td class="mono" style="text-align:right;">${formatMoney(q.cut_cost, sym)}</td></tr>
            <tr><td>Engraving (${Number(q.engrave_minutes).toFixed(1)} min @ ${formatMoney(q.engrave_hourly_rate, sym)}/h)</td><td class="mono" style="text-align:right;">${formatMoney(q.engrave_cost, sym)}</td></tr>
            <tr><td>Electricity (${Number(q.total_minutes).toFixed(1)} min @ ${formatMoney(q.electricity_hourly_rate, sym)}/h)</td><td class="mono" style="text-align:right;">${formatMoney(q.electricity_cost, sym)}</td></tr>
            <tr><td>Labor (${Number(q.total_minutes).toFixed(1)} min @ ${formatMoney(q.labor_hourly_rate, sym)}/h)</td><td class="mono" style="text-align:right;">${formatMoney(q.labor_cost, sym)}</td></tr>
            ${Number(q.depreciation_cost) > 0 ? `<tr><td>Tube / Machine Depreciation</td><td class="mono" style="text-align:right;">${formatMoney(q.depreciation_cost, sym)}</td></tr>` : ''}
            ${Number(q.setup_cost) > 0 ? `<tr><td>Setup Fee</td><td class="mono" style="text-align:right;">${formatMoney(q.setup_cost, sym)}</td></tr>` : ''}
            ${additionalRows}
            <tr><td><strong>Subtotal</strong></td><td class="mono" style="text-align:right;"><strong>${formatMoney(q.subtotal, sym)}</strong></td></tr>
            <tr><td style="color:var(--accent);">Profit (${Number(q.margin_percent).toFixed(0)}%)</td><td class="mono" style="text-align:right; color:var(--accent);">${formatMoney(q.profit, sym)}</td></tr>
            ${Number(q.minimum_adjustment) > 0 ? `<tr><td>Minimum Job Charge Adjustment</td><td class="mono" style="text-align:right;">${formatMoney(q.minimum_adjustment, sym)}</td></tr>` : ''}
            ${q.tax_enabled && Number(q.tax_amount) > 0 ? `<tr><td>Tax / IVA (${Number(q.tax_rate_percent).toFixed(2)}%)</td><td class="mono" style="text-align:right;">${formatMoney(q.tax_amount, sym)}</td></tr>` : ''}
          </tbody>
        </table>
      </section>

      <div class="print-total-banner">
        <div>
          <div class="print-label" style="color:#a1a1aa;">Total ${escapeHtml(q.currency_code)}</div>
          <div class="amount">${formatMoney(q.total, sym)}</div>
        </div>
        <div style="text-align:right;">
          <div class="print-label" style="color:#a1a1aa;">Per Unit (×${q.quantity})</div>
          <div class="mono" style="font-size:20px; font-weight:600;">${formatMoney(q.unit_price, sym)}</div>
        </div>
      </div>

      ${q.notes ? `<section class="print-notes"><div class="print-label" style="margin-bottom:6px;">Notes</div>${escapeHtml(q.notes)}</section>` : ''}
      <footer class="print-footer">${escapeHtml(bizName)} · Quote valid for 15 days</footer>
    `;
  }

  loadQuote();
})();
