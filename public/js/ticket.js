(function () {
  const root = document.getElementById('ticket-root');
  document.getElementById('btn-ticket-print').addEventListener('click', () => window.print());
  const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

  async function load() {
    const id = new URLSearchParams(window.location.search).get('id');
    if (!id) { root.innerHTML = '<p>Missing job ID.</p>'; return; }
    const res = await fetch(`/api/quotes/${encodeURIComponent(id)}/ticket`);
    if (res.status === 401) { window.location.href = '/login.html'; return; }
    if (!res.ok) { root.innerHTML = '<p>Production ticket not found.</p>'; return; }

    const { ticket: t, business: biz, attachments } = await res.json();
    const folio = String(t.id).slice(0, 8).toUpperCase();
    document.title = `Job Ticket #${folio} · ${t.project_name}`;

    const attHtml = (attachments || []).length
      ? `<section style="margin-top:18px;"><div class="print-label">Attached Reference Files</div>${attachments.map((a) => `<div class="mono" style="font-size:12.5px; padding:4px 0;">• ${esc(a.filename)}</div>`).join('')}</section>`
      : '';

    root.innerHTML = `
      <header class="print-header">
        <div>
          <div style="font-size:20px; font-weight:700;">${esc(biz.business_name || 'Laser Workshop')}</div>
          <div class="mono" style="font-size:11px; color:var(--text-muted);">SHOP FLOOR · NO PRICING / INTERNAL USE</div>
        </div>
        <div class="print-meta">
          <strong>JOB TICKET</strong>
          <div>#${esc(folio)} · v${t.revision_number}</div>
          <div>${esc(String(t.status || '').toUpperCase().replace('_', ' '))}</div>
        </div>
      </header>

      <section class="print-project-grid">
        <div><div class="print-label">Project</div><div class="print-value-lg">${esc(t.project_name)}</div></div>
        <div><div class="print-label">Client</div><div class="print-value-lg">${t.client_name ? esc(t.client_name) : '—'}</div></div>
      </section>

      <section class="print-specs-box">
        <div class="print-label">Production Specifications</div>
        <div class="print-specs-grid">
          <div><div class="print-label">Material</div><div class="print-spec-val">${esc(t.material_name)} (${t.material_thickness_mm}mm)</div></div>
          <div><div class="print-label">Sheet Size</div><div class="print-spec-val">${t.material_sheet_width_mm} × ${t.material_sheet_height_mm} mm</div></div>
          <div><div class="print-label">Sheets Needed</div><div class="print-spec-val">${t.sheets_needed} sheet(s) (${Number(t.utilization_percent).toFixed(1)}%)</div></div>
          <div><div class="print-label">Piece Size</div><div class="print-spec-val">${t.piece_width_mm} × ${t.piece_height_mm} mm</div></div>
          <div><div class="print-label">Quantity</div><div class="print-spec-val">${t.quantity} pcs (${t.pieces_per_sheet}/sheet)</div></div>
          <div><div class="print-label">Machine</div><div class="print-spec-val">${esc(t.machine_name)}</div></div>
          <div><div class="print-label">Cut Time</div><div class="print-spec-val">${Number(t.cut_minutes).toFixed(1)} min</div></div>
          <div><div class="print-label">Engrave Time</div><div class="print-spec-val">${Number(t.engrave_minutes).toFixed(1)} min</div></div>
          <div><div class="print-label">Total Time</div><div class="print-spec-val">${Number(t.total_minutes).toFixed(1)} min (${Number(t.total_hours).toFixed(2)} h)</div></div>
        </div>
      </section>

      ${t.cad_filename ? `<div class="mono" style="font-size:12px; margin-bottom:14px;">CAD File: ${esc(t.cad_filename)} · Path: ${t.cad_path_length_mm} mm · Kerf: ${t.kerf_mm} mm</div>` : ''}
      ${t.notes ? `<section class="print-notes"><div class="print-label">Operator Notes</div>${esc(t.notes)}</section>` : ''}
      ${attHtml}

      <section style="margin-top:26px; display:grid; grid-template-columns:1fr 1fr; gap:24px;">
        <div style="border-top:1px solid var(--border-strong); padding-top:8px;" class="mono"><small>Operator Signature</small></div>
        <div style="border-top:1px solid var(--border-strong); padding-top:8px;" class="mono"><small>QC Checked / Completed</small></div>
      </section>
    `;
  }

  load();
})();
