/* 🎰 倒计时滚动数字：把「剩 X天HH:MM:SS」渲染成逐位翻滚的里程表式数字
   原生实现，无依赖；结构不变时只改 transform，避免整块重绘。 */
(function () {
  'use strict';

  const REEL_DIGITS = 10;

  function prefersReducedMotion() {
    try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; }
  }

  function signature(tokens) {
    return tokens.map(t => (t.t === 'num' ? `n${String(t.v).length}` : `t${t.v}`)).join('|');
  }

  function makeDigitSlot() {
    const slot = document.createElement('span');
    slot.className = 'rd-num';
    const reel = document.createElement('span');
    reel.className = 'rd-reel';
    for (let i = 0; i < REEL_DIGITS; i += 1) {
      const cell = document.createElement('i');
      cell.textContent = String(i);
      reel.appendChild(cell);
    }
    slot.appendChild(reel);
    return slot;
  }

  function build(el, tokens) {
    const frag = document.createDocumentFragment();
    const slots = [];
    tokens.forEach(token => {
      if (token.t === 'num') {
        String(token.v).split('').forEach(ch => {
          const slot = makeDigitSlot();
          frag.appendChild(slot);
          slots.push({ node: slot, digit: Number(ch) || 0, silent: true });
        });
      } else if (token.v) {
        const text = document.createElement('span');
        text.className = 'rd-txt';
        text.textContent = token.v;
        frag.appendChild(text);
      }
    });
    el.textContent = '';
    el.appendChild(frag);
    el.classList.add('rd-host');
    el.setAttribute('aria-label', tokens.map(t => t.v).join(''));
    frag.childNodes.forEach(node => { if (node.nodeType === 1) node.setAttribute('aria-hidden', 'true'); });
    slots.forEach(item => applyDigit(item, true));
    el._rd = { sig: signature(tokens), slots };
  }

  function applyDigit(item, silent) {
    const reel = item.node.firstChild;
    if (!reel) return;
    if (silent) reel.style.transition = 'none';
    reel.style.transform = `translate3d(0, ${-item.digit}em, 0)`;
    if (silent) {
      void reel.offsetHeight;
      window.requestAnimationFrame(() => { reel.style.transition = ''; });
    }
  }

  // tokens: [{t:'text', v:'剩 '}, {t:'num', v:'3'}, {t:'text', v:'天'}, ...]
  function renderRollingCountdown(el, tokens) {
    if (!el || !Array.isArray(tokens)) return;
    if (prefersReducedMotion()) {
      el.textContent = tokens.map(t => t.v).join('');
      el._rd = null;
      return;
    }
    const sig = signature(tokens);
    if (!el._rd || el._rd.sig !== sig) {
      build(el, tokens);
      return;
    }
    el.setAttribute('aria-label', tokens.map(t => t.v).join(''));
    let index = 0;
    tokens.forEach(token => {
      if (token.t !== 'num') return;
      String(token.v).split('').forEach(ch => {
        const slot = el._rd.slots[index];
        index += 1;
        if (!slot) return;
        const digit = Number(ch) || 0;
        if (slot.digit === digit) return;
        slot.digit = digit;
        applyDigit(slot, false);
      });
    });
  }

  window.renderRollingCountdown = renderRollingCountdown;
})();
