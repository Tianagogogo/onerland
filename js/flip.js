/* 🔀 布局动画（FLIP）：列表重排时，卡片从旧位置平滑滑到新位置，而不是瞬间跳过去
   用法：window.flipApply(container, () => { 重排 DOM }, '选择器')
   要求元素带稳定 key：data-flip-key / data-mid / id 任一。 */
(function () {
  'use strict';

  const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const DURATION_MS = 380;

  function keyOf(el) {
    return el.dataset.flipKey || el.dataset.mid || el.id || '';
  }

  window.flipApply = function flipApply(container, mutate, selector) {
    if (typeof mutate !== 'function') return;
    if (!container || reduce) { mutate(); return; }

    const sel = selector || '[data-flip-key], [data-mid]';
    const before = new Map();
    container.querySelectorAll(sel).forEach(el => {
      const key = keyOf(el);
      if (!key) return;
      const rect = el.getBoundingClientRect();
      if (!rect.width && !rect.height) return;
      before.set(key, rect);
    });

    mutate();

    if (!before.size) return;

    container.querySelectorAll(sel).forEach(el => {
      const key = keyOf(el);
      if (!key) return;
      const oldRect = before.get(key);
      if (!oldRect) return;
      const newRect = el.getBoundingClientRect();
      if (!newRect.width && !newRect.height) return;
      const dx = oldRect.left - newRect.left;
      const dy = oldRect.top - newRect.top;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;

      el.style.transition = 'none';
      el.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
      window.requestAnimationFrame(() => {
        el.style.transition = `transform ${DURATION_MS}ms cubic-bezier(0.25, 1, 0.5, 1)`;
        el.style.transform = '';
      });
      window.setTimeout(() => {
        el.style.transition = '';
        el.style.transform = '';
      }, DURATION_MS + 80);
    });
  };
})();
