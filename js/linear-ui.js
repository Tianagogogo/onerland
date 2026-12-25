/* ===== 064 第6项：全站 UI emoji → 统一线性 SVG 图标（仅样式层，不改数据） ===== */
(function () {
  'use strict';
  const S = (inner) => '<svg class="ol-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + inner + '</svg>';
  const IC = {
    '🤖': S('<rect x="4" y="8" width="16" height="12" rx="3"/><path d="M12 4v4M9 13h.01M15 13h.01M9 17h6"/>'),
    '🔮': S('<circle cx="12" cy="11" r="6"/><path d="M12 21h.01M5 21h14M12 2v1"/>'),
    '🎒': S('<path d="M6 9a6 6 0 0 1 12 0v11H6Z"/><path d="M9 9V7a3 3 0 0 1 6 0v2M6 14h12"/>'),
    '🗓': S('<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4M16 3v4M3 10h18"/>'),
    '📅': S('<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4M16 3v4M3 10h18"/>'),
    '↗': S('<path d="M7 17 17 7M9 7h8v8"/>'),
    '⚡': S('<path d="M13 2 4 14h7l-1 8 9-12h-7Z"/>'),
    '🎟': S('<path d="M3 8a2 2 0 0 0 2-2h14a2 2 0 0 0 2 2v2a2 2 0 0 0 0 4v2a2 2 0 0 0-2 2H5a2 2 0 0 0-2-2v-2a2 2 0 0 0 0-4Z"/><path d="M14 6v2M14 11v2M14 16v2"/>'),
    '🎫': S('<path d="M3 8a2 2 0 0 0 2-2h14a2 2 0 0 0 2 2v2a2 2 0 0 0 0 4v2a2 2 0 0 0-2 2H5a2 2 0 0 0-2-2v-2a2 2 0 0 0 0-4Z"/><path d="M14 6v2M14 11v2M14 16v2"/>'),
    '🌤': S('<circle cx="9" cy="9" r="3"/><path d="M9 3v1M3 9h1M4.8 4.8l.7.7M13.2 4.8l-.7.7"/><path d="M8 19a3 3 0 0 1 0-6 4 4 0 0 1 7.5 1A2.5 2.5 0 1 1 16 19Z"/>'),
    '☀': S('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4 12H2M22 12h-2M5 5l1.5 1.5M17.5 17.5 19 19M19 5l-1.5 1.5M6.5 17.5 5 19"/>'),
    '📍': S('<path d="M12 21s7-5.6 7-11a7 7 0 1 0-14 0c0 5.4 7 11 7 11Z"/><circle cx="12" cy="10" r="2.5"/>'),
    '📋': S('<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/>'),
    '💺': S('<path d="M7 4h3v9H7Z"/><path d="M10 9h4a2 2 0 0 1 2 2v4H10Z"/><path d="M8 18v2M15 18v2"/>'),
    '🔭': S('<path d="m4 15 11-9 3 4-11 9Z"/><path d="m14 8 3-2M8 17l-2 3M12 19h6"/>'),
    '🚇': S('<rect x="5" y="3" width="14" height="14" rx="3"/><path d="M5 10h14M8 21l1.5-4M16 21l-1.5-4M8 13h.01M16 13h.01"/>'),
    '🚄': S('<rect x="5" y="3" width="14" height="14" rx="3"/><path d="M5 10h14M8 21l1.5-4M16 21l-1.5-4M8 13h.01M16 13h.01"/>'),
    '🍜': S('<path d="M4 4v16M9 4v8M5 12h4a2 2 0 0 0 2-2V4M15 4v7a2 2 0 0 0 2 2h2V4M15 13v7"/>'),
    '🛡': S('<path d="M12 3 4 6v6c0 5 3.5 7.5 8 9 4.5-1.5 8-4 8-9V6Z"/><path d="m8.5 12 2.2 2.2 4.8-4.8"/>'),
    '🤝': S('<circle cx="8" cy="8" r="3"/><circle cx="16" cy="8" r="3"/><path d="M3 20v-3a4 4 0 0 1 4-4h2M21 20v-3a4 4 0 0 0-4-4h-2M9 13l3 3 3-3"/>'),
    '📣': S('<path d="m3 11 15-6v14L3 13Z"/><path d="M6 14v5a2 2 0 0 0 4 0v-4M21 9v6"/>'),
    '💿': S('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.5"/>'),
    '🎯': S('<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r="1"/>'),
    '🎬': S('<rect x="3" y="6" width="18" height="14" rx="2"/><path d="M3 10h18M7 3l3 3M13 3l3 3M17 3l3 3"/>'),
    '📺': S('<rect x="3" y="5" width="18" height="13" rx="2"/><path d="M8 21h8M12 18v3M8 3l4 3 4-3"/>'),
    '🖼': S('<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9" r="1.5"/><path d="m21 16-5-5-8 8"/>'),
    '🏷': S('<path d="M3 12V4h8l10 10-8 8Z"/><circle cx="8" cy="8" r="1.5"/>'),
    '⬇': S('<path d="M12 4v15M6 13l6 6 6-6"/>'),
    '📝': S('<path d="M4 20h4L20 8l-4-4L4 16Z"/><path d="m14 6 4 4"/>'),
    '⬜': S('<rect x="4" y="4" width="16" height="16" rx="3"/>'),
    '🎵': S('<path d="M9 18V5l10-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="16" cy="16" r="3"/>'),
    '📷': S('<path d="M4 7h3l2-3h6l2 3h3a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Z"/><circle cx="12" cy="13" r="4"/>'),
    '🗺': S('<path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3Z"/><path d="M9 3v15M15 6v15"/>'),
    '✈': S('<path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/>'),
    '🙈': S('<path d="M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.9 5.1A10 10 0 0 1 12 5c5 0 8.5 4.2 9.5 7a12 12 0 0 1-2.5 3.6M6.6 6.7A14 14 0 0 0 2.5 12c1 2.8 4.5 7 9.5 7 1.3 0 2.5-.2 3.6-.7"/>'),
    '📖': S('<path d="M12 6c-2-2-5-2-8-1v14c3-1 6-1 8 1 2-2 5-2 8-1V5c-3-1-6-1-8 1Z"/><path d="M12 6v14"/>'),
    '🏛': S('<path d="M3 9 12 4l9 5M4 10h16M6 10v7M10 10v7M14 10v7M18 10v7M3 20h18"/>'),
    '📴': S('<path d="M12 3v9"/><path d="M7 6.5a8 8 0 1 0 10 0"/>'),
    '👈': S('<path d="m15 6-6 6 6 6"/>'),
    '👉': S('<path d="m9 6 6 6-6 6"/>'),
    '💖': S('<path d="M12 20s-8-5-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 9c0 6-8 11-8 11Z"/>'),
    '⚙': S('<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M19.1 4.9 17 7M7 17l-2.1 2.1"/>'),
    '✨': S('<path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8Z"/><path d="m19 16 .7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7Z"/>'),
    '❄': S('<path d="M12 2v20M4 6l16 12M20 6 4 18M9 4l3 3 3-3M9 20l3-3 3 3"/>'),
    '⏳': S('<path d="M6 3h12M6 21h12M7 3c0 4 2 6 5 8 3-2 5-4 5-8M7 21c0-4 2-6 5-8 3 2 5 4 5 8"/>'),
    '🐟': S('<path d="M3 12c4-5 9-5 13 0-4 5-9 5-13 0Z"/><path d="m16 12 5-3v6Z"/>'),
    '🧰': S('<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 12h18M10 12v2h4v-2"/>')
    ,'✉': S('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>')
    ,'👤': S('<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>')
    ,'❓': S('<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 4.2 1.8c-.9.7-1.7 1.2-1.7 2.2M12 17h.01"/>')
    ,'🛠': S('<path d="m14.7 6.3 3 3a4 4 0 0 1-5 5l-6.4 6.4a1.8 1.8 0 0 1-2.5-2.5l6.4-6.4a4 4 0 0 1 5-5Z"/>')
    ,'💬': S('<path d="M4 5h16v11H9l-5 4Z"/><path d="M8 9h8M8 12h5"/>')
    ,'🆕': S('<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M12 8v8M8 12h8"/>')
    ,'📲': S('<rect x="6" y="2" width="11" height="20" rx="2"/><path d="M10 18h3M16 8h5M18 6l2 2-2 2"/>')
    ,'🔄': S('<path d="M20 11a8 8 0 0 0-14.3-4M4 4v4h4M4 13a8 8 0 0 0 14.3 4M20 20v-4h-4"/>')
    ,'💡': S('<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3Z"/>')
    ,'🔍': S('<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4.5 4.5"/>')
    ,'📱': S('<rect x="6" y="2" width="12" height="20" rx="2"/><path d="M10 18h4"/>')
    ,'❔': S('<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 4.2 1.8c-.9.7-1.7 1.2-1.7 2.2M12 17h.01"/>'),
    '🔥': S('<path d="M12 3c1 3 4 4.5 4 8.5a4 4 0 0 1-8 0c0-1.2.5-2.2 1.2-3.2.5 1.2 1.3 1.8 2 2.2-.2-2.6-.2-5.2.8-7.5Z"/><path d="M6 17a7 7 0 0 0 12 0"/>'),
    '🎤': S('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3M8 21h8"/>')
  };
  const KEYS = [];
  Object.keys(IC).forEach(function (k) {
    KEYS.push(k);
    if (k.length === 1 || k.length === 2) KEYS.push(k + '\uFE0F');
  });
  KEYS.sort(function (a, b) { return b.length - a.length; });
  function escRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
  const RE = new RegExp(KEYS.map(escRe).join('|'), 'gu');
  function svgFor(tok) {
    return IC[tok] || IC[tok.replace(/\uFE0F/g, '')] || '';
  }
  const SKIP = 'script,style,noscript,textarea,input,select,svg,.sr-only,.visually-hidden,[data-keep-emoji]';
  const EMOJI_STRIP = /\p{Extended_Pictographic}[\uFE0F\u200D\p{Extended_Pictographic}]*/gu;
  let queued = false;
  function scan() {
    queued = false;
    const roots = [document.body];
    roots.forEach(function (root) {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      const targets = [];
      let n;
      while ((n = walker.nextNode())) {
        if (!n.nodeValue) continue;
        RE.lastIndex = 0;
        if (!RE.test(n.nodeValue)) continue;
        const p = n.parentElement;
        if (!p) continue;
        const isDataTitle = !!p.closest('.daily-title,.daily-card-title');
        if (!isDataTitle && p.closest(SKIP)) continue;
        targets.push(n);
      }
      targets.forEach(function (node) {
        const text = node.nodeValue;
        if (node.parentElement && node.parentElement.closest('.daily-title,.daily-card-title')) {
          node.nodeValue = text.replace(EMOJI_STRIP, '').replace(/[ \t]{2,}/g, ' ').trim();
          return;
        }
        const frag = document.createDocumentFragment();
        let last = 0, m;
        RE.lastIndex = 0;
        while ((m = RE.exec(text))) {
          if (m.index > last) frag.appendChild(document.createTextNode(text.slice(last, m.index)));
          const svg = svgFor(m[0]);
          if (svg) {
            const span = document.createElement('span');
            span.className = 'ol-ico-wrap';
            span.innerHTML = svg;
            frag.appendChild(span.firstChild);
          } else {
            frag.appendChild(document.createTextNode(m[0]));
          }
          last = m.index + m[0].length;
          if (m[0].length === 0) RE.lastIndex++;
        }
        if (last < text.length) frag.appendChild(document.createTextNode(text.slice(last)));
        node.parentNode.replaceChild(frag, node);
      });
    });
    clampFonts();
  }
  function clampFonts() {
    const roots = [document.body];
    roots.forEach(function (root) {
      root.querySelectorAll('*').forEach(function (el) {
        if (!el.textContent || !el.textContent.trim()) return;
        if (el.closest('svg, .sr-only, .visually-hidden')) return;
        const fs = parseFloat(getComputedStyle(el).fontSize);
        if (fs > 0 && fs < 12) el.style.setProperty('font-size', '12px', 'important');
      });
    });
  }
  function schedule() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(function () { setTimeout(scan, 30); });
  }
  function cleanPlaceholders() {
    document.querySelectorAll('input[placeholder], textarea[placeholder]').forEach(function (el) {
      const raw = el.getAttribute('placeholder') || '';
      EMOJI_STRIP.lastIndex = 0;
      if (!raw || !EMOJI_STRIP.test(raw)) { EMOJI_STRIP.lastIndex = 0; return; }
      EMOJI_STRIP.lastIndex = 0;
      el.setAttribute('placeholder', raw.replace(EMOJI_STRIP, '').replace(/^\s+/, ''));
      if ((el.getAttribute('type') || '').toLowerCase() === 'search' || /search/i.test(el.id)) el.classList.add('ol-search-ico');
    });
  }
  function init() {
    cleanPlaceholders();
    scan();
    clampFonts();
    const mo = new MutationObserver(schedule);
    mo.observe(document.body, { childList: true, subtree: true });
    const origSwitch = window.switchMainTab;
    if (typeof origSwitch === 'function') {
      window.switchMainTab = function () {
        const r = origSwitch.apply(this, arguments);
        setTimeout(scan, 50);
        return r;
      };
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
  window.addEventListener('load', function () { setTimeout(scan, 100); });
})();
