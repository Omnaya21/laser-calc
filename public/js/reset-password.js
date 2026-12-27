(function () {
  const form = document.getElementById('reset-form');
  const params = new URLSearchParams(window.location.search);
  const token = (form && form.dataset.token) || params.get('token') || '';
  const errBox = document.getElementById('reset-error');
  const okBox = document.getElementById('reset-success');

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    errBox.classList.add('hidden');
    okBox.classList.add('hidden');

    const pw = document.getElementById('new-password').value;
    const confirm = document.getElementById('confirm-password').value;
    if (pw !== confirm) {
      errBox.textContent = 'Passwords do not match.';
      errBox.classList.remove('hidden');
      return;
    }
    const btn = document.getElementById('reset-submit');
    btn.disabled = true;
    try {
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, password: pw }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        errBox.textContent = data.error || 'Could not reset password.';
        errBox.classList.remove('hidden');
        return;
      }
      okBox.textContent = data.message || 'Password updated!';
      okBox.classList.remove('hidden');
      e.target.reset();
    } finally {
      btn.disabled = false;
    }
  });
})();
