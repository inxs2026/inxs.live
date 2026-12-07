(() => {
  const panel = document.getElementById('minimax-usage');
  if (!panel) return;

  const meters = panel.querySelector('.health-grid');
  let loading = false;
  async function load() {
    if (loading || document.hidden) return;
    loading = true;
    try {
      const data = await getJSON('/api/minimax-usage');
      const windows = data.windows.filter(window =>
        Number.isFinite(window.usedPercent) && window.usedPercent >= 0 && window.usedPercent <= 100);
      if (!windows.length) throw new Error('No quota reading');
      meters.innerHTML = windows.map(window => {
        const used = window.usedPercent.toFixed(0);
        const reset = Number.isSafeInteger(window.resetsAt)
          ? 'Resets ' + formatted(new Date(window.resetsAt)) : '';
        const status = [data.state === 'cached' ? 'Last confirmed reading' : '', reset].filter(Boolean).join(' · ');
        return `<article class="panel health-card codex-card">
          <h3>${esc(window.name)}</h3><div class="disk-value">${used}% used</div>
          <meter class="codex-meter${used >= 90 ? ' low' : ''}" min="0" max="100" value="${used}" aria-label="${esc(window.name)} used">${used}%</meter>
          ${status ? `<p class="backup-note">${esc(status)}</p>` : ''}
        </article>`;
      }).join('');
    } catch {
      meters.innerHTML = '<p class="empty">MiniMax usage is unavailable.</p>';
    } finally {
      loading = false;
    }
  }

  load();
  setInterval(load, 120000);
  document.addEventListener('visibilitychange', load);
  window.addEventListener('online', load);
})();
