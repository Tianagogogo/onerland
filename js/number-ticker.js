/* 🔢 数字滚动增长（Number Ticker 移植）：数字从 0 快速滚到目标值，带减速收尾
   用法：window.tickNumber(el, 目标值, { duration, format })
   元素带 data-tick-value 时，进入视口会自动播放一次。 */
(function () {
  'use strict';

  const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const DURATION = 900;

  function easeOutQuart(t) { return 1 - Math.pow(1 - t, 3.2); }

  function tickNumber(el, to, options) {
    if (!el) return;
    const target = Number(to);
    if (!Number.isFinite(target)) { el.textContent = String(to); return; }
    const opts = options || {};
    const duration = Math.max(120, Number(opts.duration) || DURATION);
    const format = typeof opts.format === 'function' ? opts.format : (n => String(Math.round(n)));

    if (reduce) { el.textContent = format(target); return; }
    if (el._tickRaf) window.cancelAnimationFrame(el._tickRaf);

    const start = Number(el.dataset.tickFrom || 0);
    const begin = performance.now();

    const step = now => {
      const progress = Math.min(1, (now - begin) / duration);
      el.textContent = format(start + (target - start) * easeOutQuart(progress));
      if (progress < 1) {
        el._tickRaf = window.requestAnimationFrame(step);
      } else {
        el._tickRaf = null;
        el.textContent = format(target);
        el.dataset.tickDone = '1';
      }
    };
    el._tickRaf = window.requestAnimationFrame(step);
  }

  function autoTick(root) {
    const scope = root && root.querySelectorAll ? root : document;
    scope.querySelectorAll('[data-tick-value]').forEach(el => {
      if (el.dataset.tickDone === '1' || el.dataset.tickQueued === '1') return;
      const value = Number(el.dataset.tickValue);
      if (!Number.isFinite(value)) return;
      if (typeof IntersectionObserver !== 'function') { tickNumber(el, value); return; }
      el.dataset.tickQueued = '1';
      const io = new IntersectionObserver(entries => {
        entries.forEach(entry => {
          if (!entry.isIntersecting) return;
          io.unobserve(el);
          tickNumber(el, value);
        });
      }, { threshold: 0.6 });
      io.observe(el);
    });
  }

  window.tickNumber = tickNumber;

  function start() {
    autoTick(document);
    if (typeof MutationObserver !== 'function') return;
    const mo = new MutationObserver(records => {
      records.forEach(record => record.addedNodes.forEach(node => {
        if (node.nodeType === 1) autoTick(node);
      }));
    });
    if (document.body) mo.observe(document.body, { childList: true, subtree: true });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
