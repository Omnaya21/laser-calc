(function () {
  const btn = document.getElementById('btn-print-trigger');
  if (btn) btn.addEventListener('click', () => window.print());
})();
