/* 🫧 统一即时按压反馈：按下快速收束，松手用轻弹簧回弹。
   使用独立 scale 合成属性，不覆盖各组件已有的 transform / hover 位移。 */
(function () {
  'use strict';

  const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduce || !window.Element || !Element.prototype.animate) return;

  const SELECTOR = [
    'button:not([disabled]):not([aria-disabled="true"])',
    'a[href]',
    '[role="button"]:not([aria-disabled="true"])',
    '.ma-card',
    '.show-card',
    '.archive-card',
    '.chant-card',
    '.fp-card',
    '.anniv-card',
    '.timeline-card',
    '.checkin-card',
    '.ticket-card'
  ].join(',');
  const SKIP_SELECTOR = 'input, textarea, select, label, .no-press';
  const PRESS_SCALE = 0.972;
  const SPRING_EASING = 'cubic-bezier(0.34, 1.56, 0.64, 1)';

  let pressedEl = null;
  let pressAnim = null;

  function resolveTarget(event) {
    const target = event.target;
    if (!target || !target.closest) return null;
    const el = target.closest(SELECTOR);
    if (!el || el.closest(SKIP_SELECTOR)) return null;
    return el;
  }

  function pressDown(el) {
    if (!el || pressedEl === el) return;
    releasePress(true);
    pressedEl = el;
    pressAnim = el.animate(
      [{ scale: '1' }, { scale: String(PRESS_SCALE) }],
      { duration: 90, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)', fill: 'forwards' }
    );
  }

  function releasePress(cancelOnly) {
    const el = pressedEl;
    const down = pressAnim;
    pressedEl = null;
    pressAnim = null;
    if (!el || !down) return;

    if (cancelOnly) {
      try { down.cancel(); } catch (e) { /* 动画已结束 */ }
      return;
    }

    try { down.cancel(); } catch (e) { /* 动画已结束 */ }
    const back = el.animate(
      [{ scale: String(PRESS_SCALE) }, { scale: '1' }],
      { duration: 320, easing: SPRING_EASING, fill: 'none' }
    );
    back.onfinish = () => {
      try { back.cancel(); } catch (e) { /* 已清理 */ }
    };
  }

  document.addEventListener('pointerdown', event => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    pressDown(resolveTarget(event));
  }, { passive: true });

  window.addEventListener('pointerup', () => releasePress(false), { passive: true });
  window.addEventListener('pointercancel', () => releasePress(true), { passive: true });
  window.addEventListener('blur', () => releasePress(true));

  document.addEventListener('keydown', event => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    if (event.repeat) return;
    pressDown(resolveTarget(event));
  });

  document.addEventListener('keyup', event => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    releasePress(false);
  });
})();
