/* 🖼️ 图片懒加载兜底：给没写 loading 的 <img> 补上 lazy / async decoding
   首屏附近的图保持 eager，避免首图被推迟；首屏之外的图统一懒加载。
   只补属性，不改任何业务逻辑，重复执行安全。 */
(function () {
  'use strict';

  const STAMPED = 'lzStamped';
  let viewport = window.innerHeight || 800;

  function stamp(img) {
    if (!img || img.tagName !== 'IMG' || img.dataset[STAMPED] === '1') return;
    img.dataset[STAMPED] = '1';
    if (!img.hasAttribute('decoding')) img.setAttribute('decoding', 'async');
    if (img.hasAttribute('loading')) return;
    if (img.getAttribute('fetchpriority') === 'high') return;
    const rect = img.getBoundingClientRect();
    const nearFirstScreen = rect.top < viewport * 1.2 && rect.bottom > -viewport;
    img.setAttribute('loading', nearFirstScreen ? 'eager' : 'lazy');
  }

  function scan(root) {
    if (!root || root.nodeType !== 1 && root.nodeType !== 9) return;
    if (root.tagName === 'IMG') { stamp(root); return; }
    const imgs = root.querySelectorAll ? root.querySelectorAll('img') : [];
    imgs.forEach(stamp);
  }

  function start() {
    scan(document);
    if (typeof MutationObserver !== 'function') return;
    const observer = new MutationObserver(records => {
      records.forEach(record => {
        record.addedNodes.forEach(node => {
          if (node.nodeType === 1) scan(node);
        });
      });
    });
    observer.observe(document.body, { childList: true, subtree: true });
    window.addEventListener('resize', () => { viewport = window.innerHeight || viewport; }, { passive: true });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})();
