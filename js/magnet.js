/* 🧲 磁吸按钮（React Bits Magnet 移植）：桌面端光标靠近时按钮轻微被"吸"过去
   只作用于悬浮小助手气泡，触屏与 reduced-motion 环境完全不生效。 */
(function () {
  'use strict';

  const TARGETS = '#assistant-fab';
  const RADIUS = 70;
  const PULL = 6;
  const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const canHover = window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches;

  if (reduce || !canHover) return;

  let current = null;
  let raf = 0;
  let point = { x: 0, y: 0 };

  function apply() {
    raf = 0;
    if (!current) return;
    const rect = current.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const dx = point.x - cx;
    const dy = point.y - cy;
    const dist = Math.hypot(dx, dy);
    if (!rect.width || dist > RADIUS * 2.4) {
      current.style.transform = '';
      return;
    }
    const falloff = Math.max(0, 1 - dist / (RADIUS * 2.4));
    const tx = (dx / (dist || 1)) * PULL * falloff;
    const ty = (dy / (dist || 1)) * PULL * falloff;
    current.style.transform = `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0)`;
  }

  function nearest(cx, cy) {
    let best = null;
    let bestDist = Infinity;
    document.querySelectorAll(TARGETS).forEach(el => {
      const rect = el.getBoundingClientRect();
      if (!rect.width || rect.height === 0) return;
      const dist = Math.hypot(cx - (rect.left + rect.width / 2), cy - (rect.top + rect.height / 2));
      if (dist < bestDist) { bestDist = dist; best = el; }
    });
    return bestDist <= RADIUS * 2.4 ? best : null;
  }

  document.addEventListener('pointermove', event => {
    if (event.pointerType !== 'mouse') return;
    point = { x: event.clientX, y: event.clientY };
    const el = nearest(point.x, point.y);
    if (el !== current) {
      if (current && current !== el) current.style.transform = '';
      current = el;
    }
    if (!raf) raf = window.requestAnimationFrame(apply);
  }, { passive: true });

  document.addEventListener('pointerleave', () => {
    if (current) current.style.transform = '';
    current = null;
  }, { passive: true });
})();
