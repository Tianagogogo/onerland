/* 下拉刷新：PWA（standalone）没有浏览器下拉刷新，这里补一个手势 + 手动刷新入口 */
(function () {
  if (window.__ptrReady) return;
  window.__ptrReady = true;

  // 阈值调高 + 阻尼调小：需要明显、持续的向下拖才触发，减少误触
  const THRESHOLD = 96;
  const DAMPING = 0.45;
  const MAX_PULL = 130;
  const START_SLOP = 10;
  const CANCEL_SLOP = 14;
  const BLOCK_SELECTOR = [
    '.ptr-no',
    '#setlist-modal',
    '.travel-modal',
    '[role="dialog"]',
    '.photo-strip',
    '.chant-detail-card.is-scroll',
    'input',
    'textarea',
    'select'
  ].join(',');

  let startX = 0;
  let startY = 0;
  let pull = 0;
  let tracking = false;
  let cancelled = false;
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

  function atTop() {
    const y = window.scrollY || document.documentElement.scrollTop || 0;
    return y <= 0;
  }

  /** 手势起点落在可横滑/可内滚的容器里时不接管，避免和轮播、弹窗打架 */
  function insideScroller(node) {
    let el = node && node.nodeType === 1 ? node : (node && node.parentElement);
    let depth = 0;
    while (el && el !== document.body && depth < 8) {
      const style = window.getComputedStyle(el);
      const scrollable = /(auto|scroll)/.test(style.overflowY) || /(auto|scroll)/.test(style.overflowX);
      if (scrollable && (el.scrollWidth > el.clientWidth + 4 || el.scrollHeight > el.clientHeight + 4)) return true;
      el = el.parentElement;
      depth += 1;
    }
    return false;
  }

  function canStart(ev) {
    if (document.body.classList.contains('travel-modal-open')) return false;
    if (!atTop()) return false;
    const target = ev.target;
    try {
      if (target && target.closest && target.closest(BLOCK_SELECTOR)) return false;
    } catch (e) { /* ignore */ }
    return !insideScroller(target);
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
    if (ev.touches.length !== 1 || !canStart(ev)) { tracking = false; return; }
    startX = ev.touches[0].clientX;
    startY = ev.touches[0].clientY;
    tracking = true;
    cancelled = false;
    pull = 0;
  }, { passive: true });

  document.addEventListener('touchmove', ev => {
    if (!tracking || cancelled || ev.touches.length !== 1) return;
    const dx = ev.touches[0].clientX - startX;
    const dy = ev.touches[0].clientY - startY;
    // 先判断手势方向：横向或斜向滑动直接放弃，交给页面本身滚动
    if (Math.abs(dx) > CANCEL_SLOP && Math.abs(dx) > Math.abs(dy)) { cancelled = true; reset(); return; }
    if (dy <= 0) { if (pull > 0) reset(); return; }
    if (!atTop()) { reset(); return; }
    if (pull === 0 && dy < START_SLOP) return;
    pull = Math.min((dy - START_SLOP) * DAMPING, MAX_PULL);
    if (pull > 10 && ev.cancelable) ev.preventDefault();
    paint();
  }, { passive: false });

  function finish() {
    if (!tracking) return;
    const shouldReload = !cancelled && pull >= THRESHOLD;
    if (shouldReload) { hardReload(); return; }
    reset();
  }

  document.addEventListener('touchend', finish, { passive: true });
  document.addEventListener('touchcancel', () => { cancelled = true; reset(); }, { passive: true });
})();
