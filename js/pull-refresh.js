/* 下拉刷新：PWA（standalone）没有浏览器下拉刷新，这里补一个手势 + 手动刷新入口 */
(function () {
  if (window.__ptrReady) return;
  window.__ptrReady = true;

  const THRESHOLD = 72;
  const MAX_PULL = 110;
  let startY = 0;
  let pull = 0;
  let tracking = false;
  let indicator = null;

  function ensureIndicator() {
    if (indicator) return indicator;
    indicator = document.createElement('div');
    indicator.className = 'ptr-indicator';
    indicator.innerHTML = '<span class="ptr-arrow">⇣</span><span class="ptr-text">下拉刷新</span>';
    document.body.appendChild(indicator);
    return indicator;
  }

  function paint() {
    const el = ensureIndicator();
    const ratio = Math.min(pull / THRESHOLD, 1);
    el.style.opacity = String(Math.min(ratio * 1.2, 1));
    el.style.transform = `translate(-50%, ${Math.min(pull, MAX_PULL) - 46}px)`;
    el.querySelector('.ptr-arrow').style.transform = `rotate(${ratio >= 1 ? 180 : 0}deg)`;
    el.querySelector('.ptr-text').textContent = ratio >= 1 ? '松手刷新' : '下拉刷新';
    el.classList.toggle('is-ready', ratio >= 1);
  }

  function reset() {
    if (indicator) {
      indicator.style.opacity = '0';
      indicator.style.transform = 'translate(-50%, -46px)';
      indicator.classList.remove('is-ready');
    }
    tracking = false;
    pull = 0;
  }

  function canPull() {
    if (document.body.classList.contains('travel-modal-open')) return false;
    const y = window.scrollY || document.documentElement.scrollTop || 0;
    return y <= 0;
  }

  function hardReload() {
    const el = ensureIndicator();
    el.style.opacity = '1';
    el.style.transform = 'translate(-50%, 12px)';
    el.querySelector('.ptr-arrow').style.transform = 'rotate(180deg)';
    el.querySelector('.ptr-text').textContent = '刷新中…';
    const done = () => location.reload();
    if (navigator.serviceWorker && navigator.serviceWorker.getRegistration) {
      navigator.serviceWorker.getRegistration()
        .then(reg => (reg ? reg.update() : null))
        .catch(() => {})
        .then(() => setTimeout(done, 260));
    } else {
      setTimeout(done, 160);
    }
  }

  window.onerlandRefresh = hardReload;

  document.addEventListener('touchstart', ev => {
    if (ev.touches.length !== 1 || !canPull()) return;
    startY = ev.touches[0].clientY;
    tracking = true;
    pull = 0;
  }, { passive: true });

  document.addEventListener('touchmove', ev => {
    if (!tracking || ev.touches.length !== 1) return;
    const dy = ev.touches[0].clientY - startY;
    if (dy <= 0) {
      if (pull > 0) reset();
      return;
    }
    if (!canPull()) { reset(); return; }
    pull = Math.min(dy * 0.55, MAX_PULL);
    if (pull > 6 && ev.cancelable) ev.preventDefault();
    paint();
  }, { passive: false });

  function finish() {
    if (!tracking) return;
    const shouldReload = pull >= THRESHOLD;
    if (shouldReload) { hardReload(); return; }
    reset();
  }

  document.addEventListener('touchend', finish, { passive: true });
  document.addEventListener('touchcancel', () => reset(), { passive: true });
})();
