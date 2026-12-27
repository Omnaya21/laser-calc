(function () {
  const tabs = document.querySelectorAll('.auth-tab');
  const loginForm = document.getElementById('login-form');
  const registerForm = document.getElementById('register-form');
  const forgotForm = document.getElementById('forgot-form');
  const errorBox = document.getElementById('auth-error');
  const successBox = document.getElementById('auth-success');

  function showError(msg) {
    successBox.classList.add('hidden');
    errorBox.textContent = msg;
    errorBox.classList.remove('hidden');
  }

  function showSuccess(msg, linkUrl = null) {
    errorBox.classList.add('hidden');
    successBox.innerHTML = '';
    const text = document.createElement('div');
    text.textContent = msg;
    successBox.appendChild(text);
    if (linkUrl) {
      const a = document.createElement('a');
      a.href = linkUrl;
      a.textContent = 'Open dev reset link →';
      a.style.display = 'inline-block';
      a.style.marginTop = '6px';
      a.style.color = 'var(--accent)';
      a.style.fontWeight = '600';
      successBox.appendChild(a);
    }
    successBox.classList.remove('hidden');
  }

  function clearAlerts() {
    errorBox.classList.add('hidden');
    successBox.classList.add('hidden');
  }

  function switchMode(mode) {
    clearAlerts();
    tabs.forEach((t) => t.classList.toggle('active', t.dataset.mode === mode));
    loginForm.classList.toggle('hidden', mode !== 'login');
    registerForm.classList.toggle('hidden', mode !== 'register');
    forgotForm.classList.toggle('hidden', mode !== 'forgot');
  }

  tabs.forEach((t) => t.addEventListener('click', () => switchMode(t.dataset.mode)));
  document.getElementById('btn-show-forgot').addEventListener('click', () => switchMode('forgot'));
  document.getElementById('btn-back-login').addEventListener('click', () => switchMode('login'));

  loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearAlerts();
    const btn = document.getElementById('login-submit');
    btn.disabled = true;
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: document.getElementById('login-email').value.trim(),
          password: document.getElementById('login-password').value,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return showError(data.error || 'Could not sign in.');
      window.location.href = '/';
    } catch (_err) {
      showError('Network error. Make sure the server is running.');
    } finally {
      btn.disabled = false;
    }
  });

  registerForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearAlerts();
    const btn = document.getElementById('register-submit');
    btn.disabled = true;
    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          workshop_name: document.getElementById('register-workshop').value.trim(),
          name: document.getElementById('register-name').value.trim(),
          email: document.getElementById('register-email').value.trim(),
          password: document.getElementById('register-password').value,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return showError(data.error || 'Could not create account.');
      window.location.href = '/';
    } catch (_err) {
      showError('Network error. Make sure the server is running.');
    } finally {
      btn.disabled = false;
    }
  });

  forgotForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearAlerts();
    const btn = document.getElementById('forgot-submit');
    btn.disabled = true;
    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: document.getElementById('forgot-email').value.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return showError(data.error || 'Could not generate reset link.');
      showSuccess(data.message, data.dev_reset_url || null);
    } catch (_err) {
      showError('Network error. Please try again.');
    } finally {
      btn.disabled = false;
    }
  });
})();
