(function () {
  const { calculateQuote, calculatePriceBreaks, formatMoney } = window.LaserCalculator;
  const { analyzeCadFile } = window.CadAnalyzer;
  const { getLang, applyLang } = window.LaserI18n;

  const state = {
    user: null,
    settings: null,
    currencies: [],
    materials: [],
    machines: [],
    clients: [],
    quotes: [],
    team: [],
    additionalItems: [],
    editingMaterialId: null,
    editingMachineId: null,
    editingClientId: null,
    parentQuoteId: null,
    activeAttachmentQuoteId: null,
    statusFilter: 'all',
    pendingConfirmAction: null,
    logoDataUrl: null,
    cadInfo: null,
    currentView: 'calculator',
  };

  // =========================================================================
  // Core Helpers
  // =========================================================================
  function isAdmin() {
    return state.user && state.user.role === 'admin';
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatDate(iso) {
    try {
      return new Intl.DateTimeFormat(getLang() === 'es' ? 'es-MX' : 'en-US', {
        year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
      }).format(new Date(iso));
    } catch (_err) {
      return String(iso || '');
    }
  }

  function showToast(message, type = 'success') {
    const container = document.getElementById('toast-container');
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.textContent = message;
    container.appendChild(toast);
    setTimeout(() => toast.remove(), 3600);
  }

  async function api(url, options = {}) {
    const res = await fetch(url, {
      headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
      ...options,
    });
    if (res.status === 401) {
      window.location.href = '/login';
      throw new Error('Unauthorized');
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
    return data;
  }

  function openModal(id) {
    document.getElementById(id).classList.remove('hidden');
  }

  function closeModal(id) {
    document.getElementById(id).classList.add('hidden');
    if (id === 'confirm-modal') state.pendingConfirmAction = null;
  }

  function askConfirm(title, description, onConfirm) {
    document.getElementById('confirm-modal-title').textContent = title;
    document.getElementById('confirm-modal-desc').textContent = description;
    state.pendingConfirmAction = onConfirm;
    openModal('confirm-modal');
  }

  function applyTheme(theme) {
    const mode = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', mode);
    localStorage.setItem('laser_theme', mode);
    document.querySelectorAll('.btn-theme-toggle-trigger').forEach((btn) => {
      btn.textContent = mode === 'dark' ? 'LIGHT' : 'DARK';
    });
  }

  function applyRoleVisibility() {
    const admin = isAdmin();
    document.querySelectorAll('.admin-only').forEach((el) => {
      el.classList.toggle('hidden', !admin);
    });
    const opNote = document.getElementById('operator-settings-note');
    if (opNote) opNote.classList.toggle('hidden', admin);
  }

  // =========================================================================
  // Navigation & Global Shortcuts
  // =========================================================================
  const VIEW_LIST = ['dashboard', 'calculator', 'history', 'clients', 'materials', 'machines', 'settings'];

  function switchView(view) {
    if (!VIEW_LIST.includes(view)) return;
    state.currentView = view;
    VIEW_LIST.forEach((v) => {
      document.getElementById(`view-${v}`).classList.toggle('hidden', v !== view);
    });
    document.querySelectorAll('[data-view]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.view === view);
    });
    window.location.hash = view === 'calculator' ? '' : view;

    if (view === 'dashboard') loadDashboard();
    if (view === 'history') loadHistory();
    if (view === 'clients') loadClients();
    if (view === 'settings') loadTeam();
  }

  document.querySelectorAll('[data-view]').forEach((btn) => btn.addEventListener('click', () => switchView(btn.dataset.view)));
  document.querySelectorAll('.btn-go-calc').forEach((btn) => btn.addEventListener('click', () => switchView('calculator')));
  document.querySelectorAll('[data-close-modal]').forEach((btn) => btn.addEventListener('click', () => closeModal(btn.dataset.closeModal)));
  document.querySelectorAll('.modal-backdrop').forEach((b) => b.addEventListener('click', (e) => { if (e.target === b) closeModal(b.id); }));

  document.querySelectorAll('.btn-theme-toggle-trigger').forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      applyTheme(next);
    });
  });

  document.getElementById('btn-lang-toggle').addEventListener('click', () => {
    applyLang(getLang() === 'en' ? 'es' : 'en');
  });

  document.getElementById('btn-shortcuts-modal').addEventListener('click', () => openModal('shortcuts-modal'));

  document.getElementById('confirm-modal-ok').addEventListener('click', async () => {
    if (!state.pendingConfirmAction) return;
    const fn = state.pendingConfirmAction;
    closeModal('confirm-modal');
    await fn();
  });

  document.querySelectorAll('.btn-logout-trigger').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (btn.disabled) return;
      document.querySelectorAll('.btn-logout-trigger').forEach((b) => { b.disabled = true; });
      try {
        const res = await fetch('/api/auth/logout', { method: 'POST' });
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.error || `Sign out failed (${res.status}).`);
        }
        window.location.href = '/login';
      } catch (err) {
        document.querySelectorAll('.btn-logout-trigger').forEach((b) => { b.disabled = false; });
        showToast(err.message || 'Sign out failed. Please try again.', 'error');
      }
    });
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      document.querySelectorAll('.modal-backdrop').forEach((m) => closeModal(m.id));
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      if (state.currentView === 'calculator') {
        e.preventDefault();
        saveQuote(false);
      }
      return;
    }
    const tag = (e.target.tagName || '').toLowerCase();
    if (['input', 'textarea', 'select'].includes(tag)) return;
    if (e.key === '?') {
      openModal('shortcuts-modal');
      return;
    }
    const idx = Number(e.key);
    if (idx >= 1 && idx <= VIEW_LIST.length) {
      switchView(VIEW_LIST[idx - 1]);
    }
  });

  // =========================================================================
  // Dashboard & Analytics (SVG Charts — CSP-safe, zero CDN)
  // =========================================================================
  async function loadDashboard() {
    try {
      const data = await api('/api/analytics/dashboard');
      const sym = state.settings ? state.settings.currency_symbol : '$';

      document.getElementById('dash-revenue').textContent = formatMoney(data.kpis.total_revenue, sym);
      document.getElementById('dash-profit').textContent = formatMoney(data.kpis.total_profit, sym);
      document.getElementById('dash-margin').textContent = `${data.kpis.avg_margin.toFixed(1)}%`;
      document.getElementById('dash-hours').textContent = `${data.kpis.total_machine_hours.toFixed(1)} h`;

      // Monthly SVG bar chart
      const svg = document.getElementById('dash-monthly-chart');
      if (data.monthly.length === 0) {
        svg.innerHTML = `<text x="280" y="110" text-anchor="middle" fill="var(--text-muted)" font-family="IBM Plex Mono" font-size="12">No quotes yet — save a quote to see charts</text>`;
      } else {
        const maxVal = Math.max(1, ...data.monthly.map((m) => m.revenue));
        const slotW = 500 / data.monthly.length;
        const barW = Math.min(34, slotW * 0.34);
        let content = '';
        data.monthly.forEach((m, i) => {
          const cx = 30 + i * slotW + slotW / 2;
          const revH = Math.max(3, (m.revenue / maxVal) * 150);
          const profH = Math.max(2, (m.profit / maxVal) * 150);
          content += `
            <rect x="${cx - barW - 2}" y="${175 - revH}" width="${barW}" height="${revH}" fill="var(--text-primary)" rx="2"></rect>
            <rect x="${cx + 2}" y="${175 - profH}" width="${barW}" height="${profH}" fill="var(--accent)" rx="2"></rect>
            <text x="${cx}" y="196" text-anchor="middle" fill="var(--text-muted)" font-family="IBM Plex Mono" font-size="10">${escapeHtml(m.label)}</text>
            <text x="${cx - barW / 2 - 2}" y="${168 - revH}" text-anchor="middle" fill="var(--text-secondary)" font-family="IBM Plex Mono" font-size="9">${formatMoney(m.revenue, sym).replace('.00', '')}</text>
          `;
        });
        content += `<line x1="20" y1="175" x2="540" y2="175" stroke="var(--border-strong)" stroke-width="1"></line>`;
        svg.innerHTML = content;
      }

      // Top Materials bars
      const matEl = document.getElementById('dash-materials-chart');
      if (data.top_materials.length === 0) {
        matEl.innerHTML = '<div class="empty-hint">No material profitability data yet.</div>';
      } else {
        const maxProf = Math.max(1, ...data.top_materials.map((m) => m.profit));
        matEl.innerHTML = data.top_materials.map((m) => `
          <div class="chart-bar-row">
            <span style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(m.material_name)}</span>
            <div class="chart-bar-track"><div class="chart-bar-fill" style="width:${Math.min(100, (m.profit / maxProf) * 100)}%;"></div></div>
            <span class="mono" style="text-align:right; font-size:12px;">${formatMoney(m.profit, sym)}</span>
          </div>
        `).join('');
      }

      // Status pipeline bars
      const statusEl = document.getElementById('dash-status-list');
      if (data.by_status.length === 0) {
        statusEl.innerHTML = '<div class="empty-hint">No quotes in pipeline yet.</div>';
      } else {
        const maxCnt = Math.max(1, ...data.by_status.map((s) => s.count));
        statusEl.innerHTML = data.by_status.map((s) => `
          <div class="chart-bar-row">
            <span><span class="status-badge-pill ${escapeHtml(s.status)}">${escapeHtml(s.status.replace('_', ' '))}</span></span>
            <div class="chart-bar-track"><div class="chart-bar-fill secondary" style="width:${Math.min(100, (s.count / maxCnt) * 100)}%;"></div></div>
            <span class="mono" style="text-align:right; font-size:12px;">${s.count} (${formatMoney(s.total, sym).replace('.00', '')})</span>
          </div>
        `).join('');
      }

      // Low Stock alerts
      const lowEl = document.getElementById('dash-low-stock');
      if (data.low_stock.length === 0) {
        lowEl.innerHTML = '<div class="empty-hint" style="border-style:solid; border-color:var(--success-border); background:var(--success-soft); color:var(--success);">All materials are above low-stock thresholds.</div>';
      } else {
        lowEl.innerHTML = data.low_stock.map((m) => `
          <div class="attachment-item" style="margin-bottom:8px;">
            <span><strong>${escapeHtml(m.name)}</strong></span>
            <span class="stock-pill low">${m.stock_sheets} / ${m.low_stock_threshold} min</span>
          </div>
        `).join('');
      }
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  // =========================================================================
  // Calculator
  // =========================================================================
  function getSelectedMaterial() {
    const id = document.getElementById('calc-material').value;
    return state.materials.find((m) => m.id === id) || state.materials[0] || null;
  }

  function getSelectedMachine() {
    const id = document.getElementById('calc-machine').value;
    return state.machines.find((m) => m.id === id) || state.machines[0] || null;
  }

  function populateSelects(keepMat, keepMachine, keepClient) {
    const sym = state.settings ? state.settings.currency_symbol : '$';

    const matSel = document.getElementById('calc-material');
    matSel.innerHTML = state.materials.map((m) =>
      `<option value="${escapeHtml(m.id)}">${escapeHtml(m.name)} — ${formatMoney(m.sheet_price, sym)}/sheet (${m.sheet_width_mm}×${m.sheet_height_mm}mm · ${m.stock_sheets} in stock)</option>`
    ).join('');
    if (keepMat && state.materials.some((m) => m.id === keepMat)) matSel.value = keepMat;

    const mcSel = document.getElementById('calc-machine');
    mcSel.innerHTML = state.machines.map((mc) =>
      `<option value="${escapeHtml(mc.id)}">${escapeHtml(mc.name)} — ${formatMoney(mc.cut_hourly_rate, sym)}/h (${mc.bed_width_mm}×${mc.bed_height_mm}mm)</option>`
    ).join('');
    if (keepMachine && state.machines.some((m) => m.id === keepMachine)) mcSel.value = keepMachine;

    const cliSel = document.getElementById('calc-client-select');
    cliSel.innerHTML = `<option value="">— Select saved client —</option>` + state.clients.map((c) =>
      `<option value="${escapeHtml(c.id)}">${escapeHtml(c.name)}</option>`
    ).join('');
    if (keepClient && state.clients.some((c) => c.id === keepClient)) cliSel.value = keepClient;
  }

  function buildCalcParams() {
    const material = getSelectedMaterial();
    const machine = getSelectedMachine();
    return {
      material: material || { sheet_price: 0, sheet_width_mm: 1, sheet_height_mm: 1, waste_factor: 0 },
      settings: state.settings,
      machine: machine || {},
      piece_width_mm: Number(document.getElementById('calc-width').value) || 0,
      piece_height_mm: Number(document.getElementById('calc-height').value) || 0,
      quantity: Math.max(1, Math.floor(Number(document.getElementById('calc-qty').value) || 1)),
      cut_minutes: Number(document.getElementById('calc-cut-min').value) || 0,
      engrave_minutes: Number(document.getElementById('calc-engrave-min').value) || 0,
      margin_percent: Math.max(0, Number(document.getElementById('calc-margin-input').value) || 0),
      billing_mode: document.getElementById('calc-billing-mode').value,
      setup_fee: Math.max(0, Number(document.getElementById('calc-setup-fee').value) || 0),
      minimum_job_charge: Math.max(0, Number(document.getElementById('calc-min-charge').value) || 0),
      tax_enabled: document.getElementById('calc-tax-enabled').checked,
      tax_rate_percent: Math.max(0, Number(document.getElementById('calc-tax-rate').value) || 0),
      additional_items: state.additionalItems,
    };
  }

  function renderExtraItems() {
    const list = document.getElementById('extra-items-list');
    document.getElementById('extra-items-empty').classList.toggle('hidden', state.additionalItems.length > 0);
    list.innerHTML = state.additionalItems.map((item, idx) => `
      <div class="extra-item-row" data-extra-index="${idx}">
        <input type="text" class="input extra-concept" placeholder="Concept" value="${escapeHtml(item.concept)}" />
        <input type="number" class="input input-mono extra-amount" placeholder="0.00" min="0" step="0.01" value="${escapeHtml(item.amount)}" />
        <button type="button" class="btn-icon danger extra-remove" aria-label="Remove">×</button>
      </div>
    `).join('');

    list.querySelectorAll('.extra-item-row').forEach((row) => {
      const idx = Number(row.dataset.extraIndex);
      row.querySelector('.extra-concept').addEventListener('input', (e) => { state.additionalItems[idx].concept = e.target.value; recalculate(); });
      row.querySelector('.extra-amount').addEventListener('input', (e) => { state.additionalItems[idx].amount = e.target.value; recalculate(); });
      row.querySelector('.extra-remove').addEventListener('click', () => { state.additionalItems.splice(idx, 1); renderExtraItems(); recalculate(); });
    });
  }

  function recalculate() {
    if (!state.settings) return;
    const sym = state.settings.currency_symbol || '$';
    const params = buildCalcParams();
    const calc = calculateQuote(params);
    const machine = getSelectedMachine();
    const material = getSelectedMaterial();

    const activeCutRate = machine ? machine.cut_hourly_rate : state.settings.cut_hourly_rate;
    document.getElementById('chip-cut-rate').textContent = `${formatMoney(activeCutRate, sym)}/h`;
    document.getElementById('summary-currency-code').textContent = state.settings.currency_code;

    // Utilization & Nesting
    const utilEl = document.getElementById('calc-util-text');
    const utilBar = document.getElementById('calc-util-bar');
    utilEl.textContent = `${calc.utilizationPercent.toFixed(1)}% sheet`;
    utilEl.classList.toggle('over', calc.utilizationPercent > 100);
    utilBar.style.width = `${Math.min(100, Math.max(0, calc.utilizationPercent)).toFixed(1)}%`;
    utilBar.classList.toggle('over', calc.utilizationPercent > 100);

    const wastePct = material ? Math.round(material.waste_factor * 100) : 0;
    document.getElementById('calc-waste-pill').textContent =
      params.billing_mode === 'full_sheet' ? `Full Sheet ×${calc.nesting.sheetsNeeded}` : `Waste +${wastePct}%`;

    const nest = calc.nesting;
    document.getElementById('calc-nesting-text').textContent = nest.piecesPerSheet > 0
      ? `Nesting: ${nest.piecesPerSheet} pcs/sheet (${nest.cols}×${nest.rows}${nest.rotated ? ' rotated' : ''}) · ${nest.sheetsNeeded} sheet(s) needed`
      : `Nesting: Piece exceeds usable sheet area`;
    document.getElementById('calc-kerf-text').textContent =
      `Kerf ${state.settings.kerf_mm}mm · Margin ${state.settings.sheet_margin_mm}mm`;

    const bedWarn = document.getElementById('calc-bed-warning');
    const warnings = [];
    if (nest.exceedsBed && machine) {
      warnings.push(`Piece exceeds ${machine.name} bed (${machine.bed_width_mm}×${machine.bed_height_mm}mm).`);
    }
    if (nest.exceedsSheet && material) {
      warnings.push(`Piece exceeds ${material.name} usable sheet size.`);
    }
    bedWarn.classList.toggle('hidden', warnings.length === 0);
    bedWarn.textContent = warnings.join(' ');

    // Breakdown numbers
    document.getElementById('sum-total').textContent = formatMoney(calc.total, sym);
    document.getElementById('sum-unit').textContent = formatMoney(calc.unitPrice, sym);
    document.getElementById('sum-material').textContent = formatMoney(calc.materialCost, sym);
    document.getElementById('sum-cut').textContent = formatMoney(calc.cutCost, sym);
    document.getElementById('sum-engrave').textContent = formatMoney(calc.engraveCost, sym);
    document.getElementById('sum-electricity').textContent = formatMoney(calc.electricityCost, sym);
    document.getElementById('sum-labor').textContent = formatMoney(calc.laborCost, sym);
    document.getElementById('sum-additional').textContent = formatMoney(calc.additionalCost, sym);

    document.getElementById('row-depreciation').classList.toggle('hidden', calc.depreciationCost <= 0);
    document.getElementById('sum-depreciation').textContent = formatMoney(calc.depreciationCost, sym);

    document.getElementById('row-setup').classList.toggle('hidden', calc.setupCost <= 0);
    document.getElementById('sum-setup').textContent = formatMoney(calc.setupCost, sym);

    document.getElementById('sum-subtotal').textContent = formatMoney(calc.subtotal, sym);
    document.getElementById('sum-profit-label').textContent = `Profit (${params.margin_percent}%)`;
    document.getElementById('sum-profit').textContent = formatMoney(calc.profit, sym);

    document.getElementById('row-min-adj').classList.toggle('hidden', !calc.minimumApplied);
    document.getElementById('sum-min-adj').textContent = formatMoney(calc.minimumAdjustment, sym);

    document.getElementById('row-tax').classList.toggle('hidden', !calc.taxEnabled || calc.taxAmount <= 0);
    document.getElementById('sum-tax-label').textContent = `Tax (${calc.taxRatePercent}%)`;
    document.getElementById('sum-tax').textContent = formatMoney(calc.taxAmount, sym);

    document.getElementById('sum-hours').textContent = `${calc.totalHours.toFixed(2)} h`;
    document.getElementById('sum-minutes').textContent = `= ${calc.totalMinutes.toFixed(1)} min`;

    // Bulk Price Breaks
    const breaks = calculatePriceBreaks(params, [1, 10, 50, 100]);
    document.getElementById('tier-breaks-tbody').innerHTML = breaks.map((b) => `
      <tr>
        <td>${b.quantity}</td>
        <td>${b.discountPercent > 0 ? `-${b.discountPercent}%` : '—'}</td>
        <td style="text-align:right;">${formatMoney(b.unitPrice, sym)}</td>
        <td style="text-align:right;"><strong>${formatMoney(b.total, sym)}</strong></td>
      </tr>
    `).join('');
  }

  function resetCalculatorForm() {
    state.parentQuoteId = null;
    state.cadInfo = null;
    document.getElementById('revision-banner').classList.add('hidden');
    document.getElementById('cad-result-box').classList.add('hidden');
    document.getElementById('calc-project').value = '';
    document.getElementById('calc-client-select').value = '';
    document.getElementById('calc-client').value = '';
    document.getElementById('calc-notes').value = '';
    document.getElementById('calc-width').value = '100';
    document.getElementById('calc-height').value = '100';
    document.getElementById('calc-qty').value = '1';
    document.getElementById('calc-cut-min').value = '5';
    document.getElementById('calc-engrave-min').value = '0';
    state.additionalItems = [];
    renderExtraItems();

    if (state.settings) {
      document.getElementById('calc-margin-input').value = state.settings.default_margin_percent;
      document.getElementById('calc-margin-slider').value = Math.min(200, state.settings.default_margin_percent);
      document.getElementById('calc-billing-mode').value = state.settings.billing_mode_default || 'area';
      document.getElementById('calc-setup-fee').value = state.settings.setup_fee || 0;
      document.getElementById('calc-min-charge').value = state.settings.minimum_job_charge || 0;
      document.getElementById('calc-tax-enabled').checked = Boolean(state.settings.tax_enabled_default);
      document.getElementById('calc-tax-rate').value = state.settings.tax_rate_percent || 0;
    }
    recalculate();
  }

  function loadQuoteIntoCalculator(q, asRevision = false) {
    state.parentQuoteId = asRevision ? q.id : null;
    document.getElementById('revision-banner').classList.toggle('hidden', !asRevision);
    document.getElementById('revision-banner-text').textContent = asRevision
      ? `Creating new revision from "${q.project_name}" (v${q.revision_number})`
      : '';

    document.getElementById('calc-project').value = q.project_name;
    document.getElementById('calc-client').value = q.client_name || '';
    document.getElementById('calc-client-select').value = q.client_id || '';
    document.getElementById('calc-notes').value = q.notes || '';
    if (q.material_id && state.materials.some((m) => m.id === q.material_id)) {
      document.getElementById('calc-material').value = q.material_id;
    }
    if (q.machine_id && state.machines.some((m) => m.id === q.machine_id)) {
      document.getElementById('calc-machine').value = q.machine_id;
    }
    document.getElementById('calc-width').value = q.piece_width_mm;
    document.getElementById('calc-height').value = q.piece_height_mm;
    document.getElementById('calc-qty').value = q.quantity;
    document.getElementById('calc-cut-min').value = q.cut_minutes;
    document.getElementById('calc-engrave-min').value = q.engrave_minutes;
    document.getElementById('calc-margin-input').value = q.margin_percent;
    document.getElementById('calc-margin-slider').value = Math.min(200, q.margin_percent);
    document.getElementById('calc-billing-mode').value = q.billing_mode || 'area';
    document.getElementById('calc-setup-fee').value = q.setup_fee || 0;
    document.getElementById('calc-min-charge').value = q.minimum_job_charge || 0;
    document.getElementById('calc-tax-enabled').checked = Boolean(q.tax_enabled);
    document.getElementById('calc-tax-rate').value = q.tax_rate_percent || 0;
    state.additionalItems = Array.isArray(q.additional_items) ? JSON.parse(JSON.stringify(q.additional_items)) : [];
    renderExtraItems();
    recalculate();
    switchView('calculator');
  }

  document.getElementById('btn-cancel-revision').addEventListener('click', resetCalculatorForm);

  document.getElementById('calc-client-select').addEventListener('change', (e) => {
    const cli = state.clients.find((c) => c.id === e.target.value);
    if (cli) document.getElementById('calc-client').value = cli.name;
  });

  // CAD file analyzer (.svg / .dxf)
  document.getElementById('cad-file-input').addEventListener('change', (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const machine = getSelectedMachine();
        const speed = machine ? machine.default_cut_speed_mm_min : 600;
        const info = analyzeCadFile(file.name, String(reader.result || ''), speed);
        state.cadInfo = { filename: file.name, ...info };

        if (info.widthMm > 0) document.getElementById('calc-width').value = info.widthMm;
        if (info.heightMm > 0) document.getElementById('calc-height').value = info.heightMm;
        if (info.estimatedCutMinutes > 0) document.getElementById('calc-cut-min').value = info.estimatedCutMinutes;

        const box = document.getElementById('cad-result-box');
        box.textContent = `${info.format} analyzed: ${info.widthMm}×${info.heightMm}mm · ${info.pathLengthMm}mm cut path (${info.entities} entities) · ~${info.estimatedCutMinutes} min @ ${speed} mm/min`;
        box.classList.remove('hidden');
        recalculate();
        showToast('CAD dimensions & cut time applied');
      } catch (err) {
        showToast(err.message, 'error');
      }
      e.target.value = '';
    };
    reader.readAsText(file);
  });

  // Copy WhatsApp / Email Summary
  document.getElementById('btn-copy-summary').addEventListener('click', async () => {
    const params = buildCalcParams();
    const calc = calculateQuote(params);
    const sym = state.settings.currency_symbol;
    const project = document.getElementById('calc-project').value.trim() || 'Laser Cut Job';
    const mat = getSelectedMaterial();
    const text = [
      `Laser Quote — ${project}`,
      `Material: ${mat ? mat.name : '—'}`,
      `Size: ${params.piece_width_mm}×${params.piece_height_mm}mm | Qty: ${params.quantity}`,
      `Total: ${formatMoney(calc.total, sym)} (${formatMoney(calc.unitPrice, sym)}/unit)`,
      calc.taxEnabled ? `Includes ${calc.taxRatePercent}% tax.` : '',
      `Valid for 15 days — ${state.settings.business_name}`,
    ].filter(Boolean).join('\n');

    try {
      await navigator.clipboard.writeText(text);
      showToast('Summary copied for WhatsApp / Email');
    } catch (_err) {
      showToast('Could not access clipboard.', 'error');
    }
  });

  async function saveQuote(shouldPrint = false) {
    const projectName = document.getElementById('calc-project').value.trim();
    if (!projectName) {
      showToast('Please enter a project name.', 'error');
      document.getElementById('calc-project').focus();
      return;
    }
    const material = getSelectedMaterial();
    if (!material) {
      showToast('Please add at least one material first.', 'error');
      return;
    }
    const machine = getSelectedMachine();
    const clientSelectId = document.getElementById('calc-client-select').value || null;

    const btnSave = document.getElementById('btn-save-quote');
    const btnPrint = document.getElementById('btn-save-print');
    btnSave.disabled = true;
    btnPrint.disabled = true;

    try {
      const payload = {
        project_name: projectName,
        client_id: clientSelectId,
        client_name: document.getElementById('calc-client').value.trim(),
        notes: document.getElementById('calc-notes').value.trim(),
        material_id: material.id,
        machine_id: machine ? machine.id : null,
        parent_quote_id: state.parentQuoteId,
        piece_width_mm: Number(document.getElementById('calc-width').value) || 0,
        piece_height_mm: Number(document.getElementById('calc-height').value) || 0,
        quantity: Math.max(1, Math.floor(Number(document.getElementById('calc-qty').value) || 1)),
        cut_minutes: Number(document.getElementById('calc-cut-min').value) || 0,
        engrave_minutes: Number(document.getElementById('calc-engrave-min').value) || 0,
        margin_percent: Math.max(0, Number(document.getElementById('calc-margin-input').value) || 0),
        billing_mode: document.getElementById('calc-billing-mode').value,
        setup_fee: Math.max(0, Number(document.getElementById('calc-setup-fee').value) || 0),
        minimum_job_charge: Math.max(0, Number(document.getElementById('calc-min-charge').value) || 0),
        tax_enabled: document.getElementById('calc-tax-enabled').checked,
        tax_rate_percent: Math.max(0, Number(document.getElementById('calc-tax-rate').value) || 0),
        cad_filename: state.cadInfo ? state.cadInfo.filename : null,
        cad_path_length_mm: state.cadInfo ? state.cadInfo.pathLengthMm : null,
        additional_items: state.additionalItems.map((i) => ({ concept: String(i.concept || '').trim(), amount: Math.max(0, Number(i.amount) || 0) })),
      };

      const { quote } = await api('/api/quotes', { method: 'POST', body: JSON.stringify(payload) });
      showToast(`Quote saved (v${quote.revision_number})`);
      resetCalculatorForm();
      if (shouldPrint) window.location.href = `/print?id=${encodeURIComponent(quote.id)}`;
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      btnSave.disabled = false;
      btnPrint.disabled = false;
    }
  }

  ['calc-material', 'calc-machine', 'calc-billing-mode', 'calc-width', 'calc-height', 'calc-qty',
    'calc-cut-min', 'calc-engrave-min', 'calc-setup-fee', 'calc-min-charge', 'calc-tax-enabled', 'calc-tax-rate']
    .forEach((id) => {
      document.getElementById(id).addEventListener('input', recalculate);
      document.getElementById(id).addEventListener('change', recalculate);
    });
  document.getElementById('calc-margin-slider').addEventListener('input', (e) => {
    document.getElementById('calc-margin-input').value = e.target.value;
    recalculate();
  });
  document.getElementById('calc-margin-input').addEventListener('input', (e) => {
    document.getElementById('calc-margin-slider').value = Math.min(200, Math.max(0, Number(e.target.value) || 0));
    recalculate();
  });
  document.getElementById('btn-add-extra').addEventListener('click', () => { state.additionalItems.push({ concept: '', amount: '' }); renderExtraItems(); });
  document.getElementById('btn-save-quote').addEventListener('click', () => saveQuote(false));
  document.getElementById('btn-save-print').addEventListener('click', () => saveQuote(true));

  // =========================================================================
  // History, Status Workflow, Share Links & Attachments
  // =========================================================================
  document.querySelectorAll('#status-filter-tabs .status-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.statusFilter = btn.dataset.status;
      document.querySelectorAll('#status-filter-tabs .status-tab').forEach((b) => b.classList.toggle('active', b === btn));
      loadHistory();
    });
  });

  let histTimer = null;
  document.getElementById('history-search').addEventListener('input', () => {
    clearTimeout(histTimer);
    histTimer = setTimeout(loadHistory, 180);
  });

  async function loadHistory() {
    try {
      const q = document.getElementById('history-search').value.trim();
      const params = new URLSearchParams();
      if (q) params.set('q', q);
      if (state.statusFilter && state.statusFilter !== 'all') params.set('status', state.statusFilter);

      const { quotes, stats } = await api(`/api/quotes?${params.toString()}`);
      state.quotes = quotes;
      const sym = state.settings ? state.settings.currency_symbol : '$';

      document.getElementById('kpi-count').textContent = stats.count;
      document.getElementById('kpi-sum').textContent = formatMoney(stats.totalSum, sym);
      document.getElementById('kpi-avg').textContent = formatMoney(stats.average, sym);

      document.getElementById('history-empty').classList.toggle('hidden', quotes.length > 0);
      document.getElementById('history-table-wrap').classList.toggle('hidden', quotes.length === 0);

      const statuses = ['draft', 'sent', 'approved', 'in_production', 'completed', 'rejected'];
      const tbody = document.getElementById('history-tbody');
      tbody.innerHTML = quotes.map((row) => `
        <tr>
          <td>
            <strong>${escapeHtml(row.project_name)}</strong>
            <div class="mono" style="font-size:10.5px; color:var(--text-muted);">#${escapeHtml(String(row.id).slice(0, 8).toUpperCase())} · v${row.revision_number}</div>
          </td>
          <td>${row.client_name ? escapeHtml(row.client_name) : '—'}</td>
          <td>
            <select class="select quote-status-sel" data-id="${escapeHtml(row.id)}" style="padding:4px 8px; font-size:11.5px; width:auto;">
              ${statuses.map((s) => `<option value="${s}" ${row.status === s ? 'selected' : ''}>${s.replace('_', ' ')}</option>`).join('')}
            </select>
          </td>
          <td>${escapeHtml(row.material_name)}</td>
          <td class="mono">${row.quantity}</td>
          <td class="mono"><strong>${formatMoney(row.total, row.currency_symbol || sym)}</strong></td>
          <td class="mono" style="font-size:11.5px; white-space:nowrap;">${escapeHtml(formatDate(row.created_at))}</td>
          <td>
            <div class="row-actions">
              <a class="btn-icon" href="/print?id=${encodeURIComponent(row.id)}" title="Print Quote">🖨</a>
              <a class="btn-icon" href="/api/quotes/${encodeURIComponent(row.id)}/pdf" title="Download Server PDF">PDF</a>
              <a class="btn-icon" href="/ticket?id=${encodeURIComponent(row.id)}" title="Production Job Ticket">JOB</a>
              <button type="button" class="btn-icon btn-revise-quote" data-id="${escapeHtml(row.id)}" title="Edit as New Revision">REV</button>
              <button type="button" class="btn-icon btn-share-quote" data-id="${escapeHtml(row.id)}" title="Generate Share Link">🔗</button>
              <button type="button" class="btn-icon btn-attach-quote" data-id="${escapeHtml(row.id)}" data-name="${escapeHtml(row.project_name)}" title="Attachments">📎</button>
              ${isAdmin() ? `<button type="button" class="btn-icon danger btn-delete-quote" data-id="${escapeHtml(row.id)}" data-name="${escapeHtml(row.project_name)}" title="Delete">×</button>` : ''}
            </div>
          </td>
        </tr>
      `).join('');

      tbody.querySelectorAll('.quote-status-sel').forEach((sel) => {
        sel.addEventListener('change', async () => {
          try {
            const res = await api(`/api/quotes/${encodeURIComponent(sel.dataset.id)}/status`, {
              method: 'PATCH',
              body: JSON.stringify({ status: sel.value }),
            });
            showToast(res.stock_warning || `Status updated to ${sel.value.replace('_', ' ')}`, res.stock_warning ? 'error' : 'success');
            // Refresh materials stock silently
            const matData = await api('/api/materials');
            state.materials = matData.materials;
            renderMaterials();
          } catch (err) {
            showToast(err.message, 'error');
            loadHistory();
          }
        });
      });

      tbody.querySelectorAll('.btn-revise-quote').forEach((btn) => {
        btn.addEventListener('click', () => {
          const found = state.quotes.find((x) => x.id === btn.dataset.id);
          if (found) loadQuoteIntoCalculator(found, true);
        });
      });

      tbody.querySelectorAll('.btn-share-quote').forEach((btn) => {
        btn.addEventListener('click', async () => {
          try {
            const res = await api(`/api/quotes/${encodeURIComponent(btn.dataset.id)}/share`, { method: 'POST', body: JSON.stringify({ days_valid: 15 }) });
            document.getElementById('share-url-input').value = res.share_url;
            openModal('share-modal');
            loadHistory();
          } catch (err) {
            showToast(err.message, 'error');
          }
        });
      });

      tbody.querySelectorAll('.btn-attach-quote').forEach((btn) => {
        btn.addEventListener('click', () => openAttachmentsModal(btn.dataset.id, btn.dataset.name));
      });

      tbody.querySelectorAll('.btn-delete-quote').forEach((btn) => {
        btn.addEventListener('click', () => {
          askConfirm('Delete quote?', `Permanently delete "${btn.dataset.name}"?`, async () => {
            try {
              await api(`/api/quotes/${encodeURIComponent(btn.dataset.id)}`, { method: 'DELETE' });
              showToast('Quote deleted');
              loadHistory();
            } catch (err) {
              showToast(err.message, 'error');
            }
          });
        });
      });
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  document.getElementById('btn-copy-share-url').addEventListener('click', async () => {
    const val = document.getElementById('share-url-input').value;
    try { await navigator.clipboard.writeText(val); showToast('Share link copied'); } catch (_e) { showToast('Copy failed', 'error'); }
  });

  async function openAttachmentsModal(quoteId, projectName) {
    state.activeAttachmentQuoteId = quoteId;
    document.getElementById('attachments-subtitle').textContent = `Files for "${projectName}"`;
    openModal('attachments-modal');
    await refreshAttachments();
  }

  async function refreshAttachments() {
    if (!state.activeAttachmentQuoteId) return;
    const { attachments } = await api(`/api/quotes/${encodeURIComponent(state.activeAttachmentQuoteId)}`);
    const list = document.getElementById('attachments-list');
    if (!attachments || attachments.length === 0) {
      list.innerHTML = '<div class="empty-hint">No attachments uploaded yet.</div>';
      return;
    }
    list.innerHTML = attachments.map((a) => `
      <div class="attachment-item">
        <span>${escapeHtml(a.filename)} <small class="mono" style="color:var(--text-muted);">(${Math.max(1, Math.round(a.size_bytes / 1024))} KB)</small></span>
        <div class="row-actions">
          <a class="btn btn-outline btn-sm" href="${escapeHtml(a.data_url)}" download="${escapeHtml(a.filename)}">Download</a>
          <button type="button" class="btn-icon danger btn-del-att" data-att-id="${escapeHtml(a.id)}">×</button>
        </div>
      </div>
    `).join('');
    list.querySelectorAll('.btn-del-att').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await api(`/api/quotes/${encodeURIComponent(state.activeAttachmentQuoteId)}/attachments/${encodeURIComponent(btn.dataset.attId)}`, { method: 'DELETE' });
        showToast('Attachment removed');
        refreshAttachments();
      });
    });
  }

  document.getElementById('attachment-file-input').addEventListener('change', (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file || !state.activeAttachmentQuoteId) return;
    if (file.size > 2 * 1024 * 1024) {
      showToast('File must be 2MB or smaller.', 'error');
      e.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        await api(`/api/quotes/${encodeURIComponent(state.activeAttachmentQuoteId)}/attachments`, {
          method: 'POST',
          body: JSON.stringify({ filename: file.name, data_url: String(reader.result) }),
        });
        showToast('Attachment uploaded');
        refreshAttachments();
      } catch (err) {
        showToast(err.message, 'error');
      }
      e.target.value = '';
    };
    reader.readAsDataURL(file);
  });

  // =========================================================================
  // Clients (CRM)
  // =========================================================================
  document.getElementById('clients-search').addEventListener('input', () => loadClients());
  document.getElementById('btn-new-client').addEventListener('click', () => openClientModal(null));

  async function loadClients() {
    const q = document.getElementById('clients-search').value.trim();
    const { clients } = await api(`/api/clients${q ? `?q=${encodeURIComponent(q)}` : ''}`);
    state.clients = clients;
    const sym = state.settings ? state.settings.currency_symbol : '$';
    document.getElementById('clients-empty').classList.toggle('hidden', clients.length > 0);
    document.getElementById('clients-table-wrap').classList.toggle('hidden', clients.length === 0);

    const tbody = document.getElementById('clients-tbody');
    tbody.innerHTML = clients.map((c) => `
      <tr>
        <td><strong>${escapeHtml(c.name)}</strong></td>
        <td>${escapeHtml(c.email || '—')}</td>
        <td class="mono">${escapeHtml(c.phone || '—')}</td>
        <td class="mono">${escapeHtml(c.tax_id || '—')}</td>
        <td class="mono">${c.quote_count}</td>
        <td class="mono"><strong>${formatMoney(c.lifetime_value, sym)}</strong></td>
        <td>
          <div class="row-actions">
            <button type="button" class="btn-icon btn-edit-client" data-id="${escapeHtml(c.id)}">✎</button>
            ${isAdmin() ? `<button type="button" class="btn-icon danger btn-del-client" data-id="${escapeHtml(c.id)}" data-name="${escapeHtml(c.name)}">×</button>` : ''}
          </div>
        </td>
      </tr>
    `).join('');

    tbody.querySelectorAll('.btn-edit-client').forEach((btn) => {
      btn.addEventListener('click', () => openClientModal(state.clients.find((x) => x.id === btn.dataset.id)));
    });
    tbody.querySelectorAll('.btn-del-client').forEach((btn) => {
      btn.addEventListener('click', () => askConfirm('Delete client?', `Remove "${btn.dataset.name}"?`, async () => {
        await api(`/api/clients/${encodeURIComponent(btn.dataset.id)}`, { method: 'DELETE' });
        showToast('Client deleted');
        await loadClients();
        populateSelects(document.getElementById('calc-material').value, document.getElementById('calc-machine').value);
      }));
    });
  }

  function openClientModal(client) {
    state.editingClientId = client ? client.id : null;
    document.getElementById('client-modal-title').textContent = client ? 'Edit Client' : 'New Client';
    document.getElementById('cli-name').value = client ? client.name : '';
    document.getElementById('cli-email').value = client ? client.email : '';
    document.getElementById('cli-phone').value = client ? client.phone : '';
    document.getElementById('cli-tax-id').value = client ? client.tax_id : '';
    document.getElementById('cli-notes').value = client ? client.notes : '';
    openModal('client-modal');
  }

  document.getElementById('client-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = {
      name: document.getElementById('cli-name').value.trim(),
      email: document.getElementById('cli-email').value.trim(),
      phone: document.getElementById('cli-phone').value.trim(),
      tax_id: document.getElementById('cli-tax-id').value.trim(),
      notes: document.getElementById('cli-notes').value.trim(),
    };
    try {
      if (state.editingClientId) {
        await api(`/api/clients/${encodeURIComponent(state.editingClientId)}`, { method: 'PUT', body: JSON.stringify(payload) });
        showToast('Client updated');
      } else {
        await api('/api/clients', { method: 'POST', body: JSON.stringify(payload) });
        showToast('Client created');
      }
      closeModal('client-modal');
      await loadClients();
      populateSelects(document.getElementById('calc-material').value, document.getElementById('calc-machine').value);
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  // =========================================================================
  // Materials & Inventory
  // =========================================================================
  function renderMaterials() {
    const sym = state.settings ? state.settings.currency_symbol : '$';
    document.getElementById('materials-empty').classList.toggle('hidden', state.materials.length > 0);
    document.getElementById('materials-table-wrap').classList.toggle('hidden', state.materials.length === 0);

    const tbody = document.getElementById('materials-tbody');
    tbody.innerHTML = state.materials.map((m) => `
      <tr>
        <td><strong>${escapeHtml(m.name)}</strong></td>
        <td class="mono">${formatMoney(m.sheet_price, sym)}</td>
        <td class="mono">${m.sheet_width_mm} × ${m.sheet_height_mm} mm</td>
        <td class="mono">${m.thickness_mm} mm</td>
        <td class="mono">${Math.round(m.waste_factor * 100)}%</td>
        <td>
          <div style="display:flex; align-items:center; gap:6px;">
            <button type="button" class="btn-icon btn-stock-adj" data-id="${escapeHtml(m.id)}" data-delta="-1" style="padding:2px 7px;">-</button>
            <span class="stock-pill ${m.is_low_stock ? 'low' : ''}">${m.stock_sheets}</span>
            <button type="button" class="btn-icon btn-stock-adj" data-id="${escapeHtml(m.id)}" data-delta="1" style="padding:2px 7px;">+</button>
          </div>
        </td>
        <td>
          <div class="row-actions">
            ${isAdmin() ? `<button type="button" class="btn-icon btn-edit-material" data-id="${escapeHtml(m.id)}">✎</button>
            <button type="button" class="btn-icon danger btn-del-material" data-id="${escapeHtml(m.id)}" data-name="${escapeHtml(m.name)}">×</button>` : '<span class="mono" style="font-size:11px; color:var(--text-muted);">Read-only</span>'}
          </div>
        </td>
      </tr>
    `).join('');

    tbody.querySelectorAll('.btn-stock-adj').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const res = await api(`/api/materials/${encodeURIComponent(btn.dataset.id)}/stock`, {
          method: 'PATCH', body: JSON.stringify({ delta: Number(btn.dataset.delta) }),
        });
        const idx = state.materials.findIndex((x) => x.id === res.material.id);
        if (idx >= 0) state.materials[idx] = res.material;
        renderMaterials();
        populateSelects(document.getElementById('calc-material').value, document.getElementById('calc-machine').value, document.getElementById('calc-client-select').value);
      });
    });

    tbody.querySelectorAll('.btn-edit-material').forEach((btn) => {
      btn.addEventListener('click', () => openMaterialModal(state.materials.find((x) => x.id === btn.dataset.id)));
    });
    tbody.querySelectorAll('.btn-del-material').forEach((btn) => {
      btn.addEventListener('click', () => askConfirm('Delete material?', `Delete "${btn.dataset.name}"?`, async () => {
        await api(`/api/materials/${encodeURIComponent(btn.dataset.id)}`, { method: 'DELETE' });
        const { materials } = await api('/api/materials');
        state.materials = materials;
        renderMaterials();
        populateSelects();
        recalculate();
        showToast('Material deleted');
      }));
    });
  }

  function openMaterialModal(m) {
    state.editingMaterialId = m ? m.id : null;
    document.getElementById('material-modal-title').textContent = m ? 'Edit Material' : 'New Material';
    document.getElementById('mat-name').value = m ? m.name : '';
    document.getElementById('mat-price').value = m ? m.sheet_price : 0;
    document.getElementById('mat-thickness').value = m ? m.thickness_mm : 3;
    document.getElementById('mat-width').value = m ? m.sheet_width_mm : 600;
    document.getElementById('mat-height').value = m ? m.sheet_height_mm : 400;
    document.getElementById('mat-waste').value = m ? m.waste_factor : 0.1;
    document.getElementById('mat-stock').value = m ? m.stock_sheets : 20;
    document.getElementById('mat-low-stock').value = m ? m.low_stock_threshold : 5;
    openModal('material-modal');
  }

  document.getElementById('btn-new-material').addEventListener('click', () => openMaterialModal(null));
  document.getElementById('material-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = {
      name: document.getElementById('mat-name').value.trim(),
      sheet_price: Number(document.getElementById('mat-price').value),
      thickness_mm: Number(document.getElementById('mat-thickness').value),
      sheet_width_mm: Number(document.getElementById('mat-width').value),
      sheet_height_mm: Number(document.getElementById('mat-height').value),
      waste_factor: Number(document.getElementById('mat-waste').value),
      stock_sheets: Number(document.getElementById('mat-stock').value),
      low_stock_threshold: Number(document.getElementById('mat-low-stock').value),
    };
    try {
      if (state.editingMaterialId) {
        await api(`/api/materials/${encodeURIComponent(state.editingMaterialId)}`, { method: 'PUT', body: JSON.stringify(payload) });
        showToast('Material updated');
      } else {
        await api('/api/materials', { method: 'POST', body: JSON.stringify(payload) });
        showToast('Material created');
      }
      const { materials } = await api('/api/materials');
      state.materials = materials;
      renderMaterials();
      populateSelects(document.getElementById('calc-material').value, document.getElementById('calc-machine').value, document.getElementById('calc-client-select').value);
      recalculate();
      closeModal('material-modal');
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  // =========================================================================
  // Machines
  // =========================================================================
  function renderMachines() {
    const sym = state.settings ? state.settings.currency_symbol : '$';
    const tbody = document.getElementById('machines-tbody');
    tbody.innerHTML = state.machines.map((mc) => `
      <tr>
        <td><strong>${escapeHtml(mc.name)}</strong> ${mc.is_default ? '<span class="role-badge">DEFAULT</span>' : ''}</td>
        <td class="mono">${escapeHtml(mc.laser_type)} · ${mc.power_watts}W</td>
        <td class="mono">${mc.bed_width_mm} × ${mc.bed_height_mm}</td>
        <td class="mono">${formatMoney(mc.cut_hourly_rate, sym)} / ${formatMoney(mc.engrave_hourly_rate, sym)}</td>
        <td class="mono">${formatMoney(mc.depreciation_hourly_rate, sym)}</td>
        <td class="mono">${mc.default_cut_speed_mm_min} mm/min</td>
        <td>
          <div class="row-actions">
            ${isAdmin() ? `<button type="button" class="btn-icon btn-edit-machine" data-id="${escapeHtml(mc.id)}">✎</button>
            <button type="button" class="btn-icon danger btn-del-machine" data-id="${escapeHtml(mc.id)}" data-name="${escapeHtml(mc.name)}">×</button>` : '<span class="mono" style="font-size:11px; color:var(--text-muted);">Read-only</span>'}
          </div>
        </td>
      </tr>
    `).join('');

    tbody.querySelectorAll('.btn-edit-machine').forEach((btn) => {
      btn.addEventListener('click', () => openMachineModal(state.machines.find((x) => x.id === btn.dataset.id)));
    });
    tbody.querySelectorAll('.btn-del-machine').forEach((btn) => {
      btn.addEventListener('click', () => askConfirm('Delete machine?', `Delete "${btn.dataset.name}"?`, async () => {
        await api(`/api/machines/${encodeURIComponent(btn.dataset.id)}`, { method: 'DELETE' });
        const { machines } = await api('/api/machines');
        state.machines = machines;
        renderMachines();
        populateSelects(document.getElementById('calc-material').value, null, document.getElementById('calc-client-select').value);
        recalculate();
        showToast('Machine deleted');
      }));
    });
  }

  function openMachineModal(mc) {
    state.editingMachineId = mc ? mc.id : null;
    document.getElementById('machine-modal-title').textContent = mc ? 'Edit Machine' : 'New Machine';
    document.getElementById('mc-name').value = mc ? mc.name : '';
    document.getElementById('mc-type').value = mc ? mc.laser_type : 'CO2';
    document.getElementById('mc-watts').value = mc ? mc.power_watts : 60;
    document.getElementById('mc-bed-w').value = mc ? mc.bed_width_mm : 600;
    document.getElementById('mc-bed-h').value = mc ? mc.bed_height_mm : 400;
    document.getElementById('mc-cut-rate').value = mc ? mc.cut_hourly_rate : 25;
    document.getElementById('mc-eng-rate').value = mc ? mc.engrave_hourly_rate : 30;
    document.getElementById('mc-elec-rate').value = mc ? mc.electricity_hourly_rate : 1.5;
    document.getElementById('mc-speed').value = mc ? mc.default_cut_speed_mm_min : 600;
    document.getElementById('mc-tube-cost').value = mc ? mc.tube_cost : 400;
    document.getElementById('mc-tube-life').value = mc ? mc.tube_lifespan_hours : 2000;
    document.getElementById('mc-default').checked = mc ? mc.is_default : false;
    openModal('machine-modal');
  }

  document.getElementById('btn-new-machine').addEventListener('click', () => openMachineModal(null));
  document.getElementById('machine-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = {
      name: document.getElementById('mc-name').value.trim(),
      laser_type: document.getElementById('mc-type').value.trim(),
      power_watts: Number(document.getElementById('mc-watts').value),
      bed_width_mm: Number(document.getElementById('mc-bed-w').value),
      bed_height_mm: Number(document.getElementById('mc-bed-h').value),
      cut_hourly_rate: Number(document.getElementById('mc-cut-rate').value),
      engrave_hourly_rate: Number(document.getElementById('mc-eng-rate').value),
      electricity_hourly_rate: Number(document.getElementById('mc-elec-rate').value),
      default_cut_speed_mm_min: Number(document.getElementById('mc-speed').value),
      tube_cost: Number(document.getElementById('mc-tube-cost').value),
      tube_lifespan_hours: Number(document.getElementById('mc-tube-life').value),
      is_default: document.getElementById('mc-default').checked,
    };
    try {
      if (state.editingMachineId) {
        await api(`/api/machines/${encodeURIComponent(state.editingMachineId)}`, { method: 'PUT', body: JSON.stringify(payload) });
        showToast('Machine updated');
      } else {
        await api('/api/machines', { method: 'POST', body: JSON.stringify(payload) });
        showToast('Machine created');
      }
      const { machines } = await api('/api/machines');
      state.machines = machines;
      renderMachines();
      populateSelects(document.getElementById('calc-material').value, document.getElementById('calc-machine').value, document.getElementById('calc-client-select').value);
      recalculate();
      closeModal('machine-modal');
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  // =========================================================================
  // Settings & Team Management
  // =========================================================================
  function renderLogoPreview() {
    const p = document.getElementById('logo-preview');
    const rm = document.getElementById('btn-remove-logo');
    if (state.logoDataUrl) {
      p.innerHTML = `<img src="${escapeHtml(state.logoDataUrl)}" alt="Logo" />`;
      if (isAdmin()) rm.classList.remove('hidden');
    } else {
      p.textContent = 'NO LOGO';
      rm.classList.add('hidden');
    }
  }

  function populateSettingsForm() {
    const s = state.settings;
    if (!s) return;
    const curSel = document.getElementById('set-currency-code');
    curSel.innerHTML = state.currencies.map((c) => `<option value="${escapeHtml(c.code)}">${escapeHtml(c.label)}</option>`).join('');
    curSel.value = s.currency_code;
    document.getElementById('set-currency-symbol').value = s.currency_symbol;
    document.getElementById('set-business-name').value = s.business_name;
    document.getElementById('set-cut-rate').value = s.cut_hourly_rate;
    document.getElementById('set-engrave-rate').value = s.engrave_hourly_rate;
    document.getElementById('set-elec-rate').value = s.electricity_hourly_rate;
    document.getElementById('set-labor-rate').value = s.labor_hourly_rate;
    document.getElementById('set-dep-rate').value = s.depreciation_hourly_rate || 0;
    document.getElementById('set-default-margin').value = s.default_margin_percent;
    document.getElementById('set-setup-fee').value = s.setup_fee || 0;
    document.getElementById('set-min-charge').value = s.minimum_job_charge || 0;
    document.getElementById('set-tax-rate').value = s.tax_rate_percent || 0;
    document.getElementById('set-kerf-mm').value = s.kerf_mm ?? 0.2;
    document.getElementById('set-sheet-margin').value = s.sheet_margin_mm ?? 5;
    document.getElementById('set-billing-mode').value = s.billing_mode_default || 'area';
    document.getElementById('set-tax-enabled').checked = Boolean(s.tax_enabled_default);
    state.logoDataUrl = s.logo_data_url || null;
    renderLogoPreview();
  }

  document.getElementById('set-currency-code').addEventListener('change', (e) => {
    const match = state.currencies.find((c) => c.code === e.target.value);
    if (match) document.getElementById('set-currency-symbol').value = match.symbol;
  });
  document.getElementById('btn-remove-logo').addEventListener('click', () => { state.logoDataUrl = null; renderLogoPreview(); });
  document.getElementById('logo-file-input').addEventListener('change', (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file || file.size > 5 * 1024 * 1024) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (file.type === 'image/svg+xml') {
        showToast('Please upload a PNG, JPG, or WebP logo image.', 'error');
        e.target.value = '';
        return;
      }
      const img = new Image();
      img.onload = () => {
        const ratio = Math.min(1, 400 / img.width, 200 / img.height);
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(img.width * ratio));
        c.height = Math.max(1, Math.round(img.height * ratio));
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        state.logoDataUrl = c.toDataURL('image/png', 0.88);
        renderLogoPreview();
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });

  document.getElementById('settings-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const payload = {
        business_name: document.getElementById('set-business-name').value.trim(),
        logo_data_url: state.logoDataUrl,
        currency_code: document.getElementById('set-currency-code').value,
        currency_symbol: document.getElementById('set-currency-symbol').value.trim() || '$',
        cut_hourly_rate: Number(document.getElementById('set-cut-rate').value),
        engrave_hourly_rate: Number(document.getElementById('set-engrave-rate').value),
        electricity_hourly_rate: Number(document.getElementById('set-elec-rate').value),
        labor_hourly_rate: Number(document.getElementById('set-labor-rate').value),
        depreciation_hourly_rate: Number(document.getElementById('set-dep-rate').value),
        default_margin_percent: Number(document.getElementById('set-default-margin').value),
        setup_fee: Number(document.getElementById('set-setup-fee').value),
        minimum_job_charge: Number(document.getElementById('set-min-charge').value),
        tax_rate_percent: Number(document.getElementById('set-tax-rate').value),
        tax_enabled_default: document.getElementById('set-tax-enabled').checked,
        kerf_mm: Number(document.getElementById('set-kerf-mm').value),
        sheet_margin_mm: Number(document.getElementById('set-sheet-margin').value),
        billing_mode_default: document.getElementById('set-billing-mode').value,
      };
      const { settings } = await api('/api/settings', { method: 'PUT', body: JSON.stringify(payload) });
      state.settings = settings;
      populateSelects(document.getElementById('calc-material').value, document.getElementById('calc-machine').value, document.getElementById('calc-client-select').value);
      renderMaterials();
      renderMachines();
      recalculate();
      showToast('Settings saved');
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  async function loadTeam() {
    const { members } = await api('/api/team/members');
    state.team = members;
    const tbody = document.getElementById('team-tbody');
    tbody.innerHTML = members.map((m) => `
      <tr>
        <td><strong>${escapeHtml(m.name)}</strong> ${m.id === state.user.id ? '<span class="mono" style="font-size:10px; color:var(--text-muted);">(you)</span>' : ''}</td>
        <td class="mono">${escapeHtml(m.email)}</td>
        <td><span class="role-badge ${escapeHtml(m.role)}">${escapeHtml(m.role)}</span></td>
        <td>
          ${isAdmin() && m.id !== state.user.id ? `
            <div class="row-actions">
              <button type="button" class="btn btn-outline btn-sm btn-toggle-role" data-id="${escapeHtml(m.id)}" data-role="${m.role === 'admin' ? 'operator' : 'admin'}">Make ${m.role === 'admin' ? 'Operator' : 'Admin'}</button>
              <button type="button" class="btn-icon danger btn-del-member" data-id="${escapeHtml(m.id)}" data-name="${escapeHtml(m.name)}">×</button>
            </div>
          ` : '—'}
        </td>
      </tr>
    `).join('');

    tbody.querySelectorAll('.btn-toggle-role').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await api(`/api/team/members/${encodeURIComponent(btn.dataset.id)}`, { method: 'PATCH', body: JSON.stringify({ role: btn.dataset.role }) });
        showToast('Role updated');
        loadTeam();
      });
    });
    tbody.querySelectorAll('.btn-del-member').forEach((btn) => {
      btn.addEventListener('click', () => askConfirm('Remove member?', `Remove ${btn.dataset.name}?`, async () => {
        await api(`/api/team/members/${encodeURIComponent(btn.dataset.id)}`, { method: 'DELETE' });
        showToast('Team member removed');
        loadTeam();
      }));
    });
  }

  document.getElementById('btn-add-member').addEventListener('click', () => openModal('member-modal'));
  document.getElementById('member-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await api('/api/team/members', {
        method: 'POST',
        body: JSON.stringify({
          name: document.getElementById('mem-name').value.trim(),
          email: document.getElementById('mem-email').value.trim(),
          password: document.getElementById('mem-pass').value,
          role: document.getElementById('mem-role').value,
        }),
      });
      closeModal('member-modal');
      e.target.reset();
      showToast('Team member created');
      loadTeam();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  // =========================================================================
  // Init
  // =========================================================================
  async function init() {
    applyTheme(localStorage.getItem('laser_theme') || 'light');
    applyLang(getLang());

    try {
      const [meRes, settingsRes, materialsRes, machinesRes, clientsRes] = await Promise.all([
        api('/api/auth/me'),
        api('/api/settings'),
        api('/api/materials'),
        api('/api/machines'),
        api('/api/clients'),
      ]);

      state.user = meRes.user;
      state.settings = settingsRes.settings;
      state.currencies = settingsRes.currencies;
      state.materials = materialsRes.materials;
      state.machines = machinesRes.machines;
      state.clients = clientsRes.clients;

      document.getElementById('sidebar-user-name').textContent = state.user.name;
      document.getElementById('sidebar-user-email').textContent = state.user.email;
      const roleEl = document.getElementById('sidebar-user-role');
      roleEl.textContent = state.user.role;
      roleEl.classList.toggle('operator', state.user.role !== 'admin');

      applyRoleVisibility();
      populateSettingsForm();
      populateSelects();
      renderMaterials();
      renderMachines();
      resetCalculatorForm();

      const hash = window.location.hash.replace('#', '');
      if (VIEW_LIST.includes(hash)) switchView(hash);

      const health = await fetch('/api/health').then((r) => r.json()).catch(() => null);
      const dot = document.getElementById('db-status-dot');
      const txt = document.getElementById('db-status-text');
      if (health && health.database === 'connected') {
        dot.classList.remove('offline'); txt.textContent = 'DB ONLINE';
      } else {
        dot.classList.add('offline'); txt.textContent = 'DB OFFLINE';
      }
    } catch (err) {
      if (err.message !== 'Unauthorized') showToast('Failed to load workspace data.', 'error');
    }
  }

  init();
})();
