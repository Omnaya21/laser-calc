(function () {
  const box = document.getElementById('approve-box');
  const approveBtn = document.getElementById('btn-approve-quote');
  if (!box || !approveBtn) return;

  const token = box.dataset.token || new URLSearchParams(window.location.search).get('token');
  approveBtn.addEventListener('click', async () => {
    approveBtn.disabled = true;
    const approverInput = document.getElementById('approver-name');
    const approver_name = (approverInput && approverInput.value.trim()) || 'Client';
    try {
      const r = await fetch(`/api/public/quotes/${encodeURIComponent(token)}/approve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ approver_name }),
      });
      if (r.ok) {
        box.innerHTML = '';
        const msg = document.createElement('div');
        msg.className = 'cad-result';
        msg.style.marginTop = '0';
        msg.textContent = `Quote approved by ${approver_name}. The workshop has been notified.`;
        box.appendChild(msg);
      } else {
        approveBtn.disabled = false;
      }
    } catch (_err) {
      approveBtn.disabled = false;
    }
  });
})();
