/* 💧 按钮水波纹（Material Ripple 移植）：点按瞬间从指尖扩散一圈淡墨，给触屏即时反馈
   只作用于主要按钮，不拦事件、不影响原有 onclick。 */
(function () {
  'use strict';

  const SELECTOR = '.tour-action-btn, .ma-action, .ma-chip, .nav-pill, .seg-btn, .admin-toolbar-pill';
  const HOST_CLASS = 'rs-host';
  const INK_CLASS = 'rs-ink';
  const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (reduce) return;

  function paint(button, event) {
    if (button.disabled || button.getAttribute('aria-disabled') === 'true') return;
    const rect = button.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    button.classList.add(HOST_CLASS);

    const size = Math.max(rect.width, rect.height) * 2;
    const x = (event.clientX || rect.left + rect.width / 2) - rect.left;
    const y = (event.clientY || rect.top + rect.height / 2) - rect.top;

    const ink = document.createElement('span');
    ink.className = INK_CLASS;
    ink.setAttribute('aria-hidden', 'true');
    ink.style.width = `${size}px`;
    ink.style.height = `${size}px`;
    ink.style.left = `${x - size / 2}px`;
    ink.style.top = `${y - size / 2}px`;

    button.appendChild(ink);
    window.setTimeout(() => ink.remove(), 620);
  }

  document.addEventListener('pointerdown', event => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    const button = event.target && event.target.closest ? event.target.closest(SELECTOR) : null;
    if (!button) return;
    paint(button, event);
  }, { passive: true });
})();
