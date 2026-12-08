/* 📖 阅读进度条：顶部一条 2px 冷银发丝线，随滚动增长；回到顶部自动隐藏 */
(function () {
  'use strict';

  let bar = null;
  let ticking = false;

  function ensureBar() {
    if (bar) return bar;
    bar = document.createElement('div');
    bar.id = 'scroll-progress';
    bar.setAttribute('aria-hidden', 'true');
    document.body.appendChild(bar);
    return bar;
  }

  function update() {
    ticking = false;
    const el = ensureBar();
    const doc = document.documentElement;
    const scrollH = doc.scrollHeight || document.body.scrollHeight;
    const max = Math.max(0, scrollH - window.innerHeight);
    const top = window.scrollY || doc.scrollTop || 0;
    if (max < 240) {
      el.style.width = '0%';
      el.classList.remove('is-on');
      return;
    }
    const ratio = Math.min(1, Math.max(0, top / max));
    el.style.width = `${(ratio * 100).toFixed(2)}%`;
    if (top > 8 && ratio < 0.995) el.classList.add('is-on');
    else el.classList.remove('is-on');
  }

  function request() {
    if (ticking) return;
    ticking = true;
    window.requestAnimationFrame(update);
  }

  window.addEventListener('scroll', request, { passive: true });
  window.addEventListener('resize', request, { passive: true });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', request);
  else request();
})();
