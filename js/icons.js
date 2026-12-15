// ================= 统一线性图标库（2b） =================
// 规格：24 viewBox / stroke 1.8 / currentColor / 默认 18px。
// 仅归一化「按钮可见文本完全等于单个功能符号」的纯图标按钮；
// 带文字的按钮（如「🔄 刷新云端」「✕ 移除」）保持原样，不做替换。
// 内容型 emoji（黄历、投票、状态、模块标题、雪花开关等）不在映射内。
(function () {
  'use strict';

  const ICONS = {
    close:
      '<svg class="icon-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    refresh:
      '<svg class="icon-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M20 11a8 8 0 1 0-2.34 5.66"/><path d="M20 5v6h-6"/></svg>',
    copy:
      '<svg class="icon-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/></svg>',
    trash:
      '<svg class="icon-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M4 7h16"/><path d="M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/><path d="M6 7l1 13a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-13"/><path d="M10 11v6M14 11v6"/></svg>',
    share:
      '<svg class="icon-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4"/></svg>'
  };

  // 符号 -> 图标名。只收「纯功能图标」符号；❌ 等状态 emoji 不纳入。
  const SYMBOL_MAP = {
    '✕': 'close', '×': 'close', '✖': 'close', '✖️': 'close',
    '🔄': 'refresh', '⟳': 'refresh', '↻': 'refresh', '🔃': 'refresh',
    '📋': 'copy',
    '🗑': 'trash', '🗑️': 'trash',
    '🔗': 'share', '↗': 'share'
  };

  function iconSVG(name, size) {
    const svg = ICONS[name] || '';
    if (!size) return svg;
    return svg.replace('class="icon-svg"', 'class="icon-svg" style="width:' + size + 'px;height:' + size + 'px"');
  }
  window.ICONS = ICONS;
  window.iconSVG = iconSVG;

  function visibleText(btn) {
    const clone = btn.cloneNode(true);
    clone.querySelectorAll('.sr-only,.visually-hidden,.sr-only-focusable,[hidden]').forEach(function (n) { n.remove(); });
    return (clone.textContent || '').replace(/\s+/g, '').trim();
  }

  function makeSvg(name) {
    const wrap = document.createElement('span');
    wrap.innerHTML = ICONS[name];
    return wrap.firstChild;
  }

  function handleButton(btn) {
    if (!btn || btn.nodeType !== 1 || btn.tagName !== 'BUTTON') return;
    if (btn.dataset.iconDone === '1') return;
    // 已有 svg/img 图标（含底部导航等），不重复处理
    if (btn.querySelector('svg,img')) return;
    const text = visibleText(btn);
    const name = SYMBOL_MAP[text];
    if (!name) return; // 带文字或非目标符号：保留原样，且不标记（未来文本变化仍可处理）

    let replaced = false;
    // 符号可能被 <span>/<i> 包裹，用 TreeWalker 定位可见的符号文本节点（保留 sr-only）
    const walker = document.createTreeWalker(btn, NodeFilter.SHOW_TEXT, {
      acceptNode: function (node) {
        if (!node.nodeValue || !node.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
        if (node.parentElement && node.parentElement.closest('.sr-only,.visually-hidden,.sr-only-focusable')) {
          return NodeFilter.FILTER_REJECT;
        }
        return node.nodeValue.replace(/\s+/g, '') === text
          ? NodeFilter.FILTER_ACCEPT
          : NodeFilter.FILTER_REJECT;
      }
    });
    const targets = [];
    let cur;
    while ((cur = walker.nextNode())) targets.push(cur);
    targets.forEach(function (node) { node.replaceWith(makeSvg(name)); });
    replaced = targets.length > 0;
    if (replaced) {
      btn.classList.add('icon-btn-normalized');
      btn.dataset.iconDone = '1';
    }
  }

  function processNode(root) {
    if (!root || (root.nodeType !== 1 && root.nodeType !== 9)) return;
    if (root.nodeType === 1 && root.tagName === 'BUTTON') handleButton(root);
    if (root.querySelectorAll) root.querySelectorAll('button').forEach(handleButton);
  }

  function normalize(root) {
    processNode(root || document);
  }
  window.normalizeIconButtons = normalize;

  let scheduled = false;
  function schedule() {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(function () {
      scheduled = false;
      normalize(document);
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { normalize(document); });
  } else {
    normalize(document);
  }

  const observer = new MutationObserver(function (mutations) {
    for (const m of mutations) {
      if (m.type === 'childList') {
        m.addedNodes.forEach(processNode);
      } else if (m.type === 'characterData') {
        const parent = m.target && m.target.parentElement;
        if (parent) processNode(parent);
      }
    }
  });
  observer.observe(document.documentElement, { childList: true, subtree: true, characterData: true });
})();
