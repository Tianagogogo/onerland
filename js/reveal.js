/* ✨ 滚动渐入 + 错峰动画：卡片进入视口时淡入上移，同批元素按 45ms 间隔依次入场
   原则：首屏内的元素不动（避免一闪）；动画结束后清掉内联样式，不影响卡片自身的
   hover / active 变换。除 IntersectionObserver 外还有滚动兜底，任何环境都不会把卡片留在透明态。 */
(function () {
  'use strict';

  const TARGET_SELECTOR = '.chronicle-card, .metal-card, .show-card, .timeline-card, .archive-card, .ma-card, .chant-card, .fp-card, .anniv-card, .almanac-draw-card, .oracle-draw-card';
  const PENDING = 'rv-pending';
  const ENTER = 'rv-in';
  const STEP_MS = 45;
  const MAX_STEP = 5;
  const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (reduce) return;

  let observer = null;
  let ticking = false;

  function cleanup(el) {
    window.setTimeout(() => {
      el.classList.remove(PENDING, ENTER);
      el.style.removeProperty('--rv-d');
    }, 700);
  }

  function reveal(el, index) {
    if (!el.classList.contains(PENDING)) return;
    if (observer) { try { observer.unobserve(el); } catch (e) { /* 忽略 */ } }
    el.style.setProperty('--rv-d', `${Math.min(index, MAX_STEP) * STEP_MS}ms`);
    el.classList.add(ENTER);
    cleanup(el);
  }

  function track(el) {
    if (el.dataset.rvTracked === '1') return;
    el.dataset.rvTracked = '1';
    if (el.parentElement && el.parentElement.closest && el.parentElement.closest(TARGET_SELECTOR)) return;
    const rect = el.getBoundingClientRect();
    // 隐藏标签页里的元素（宽高为 0）不做待入场处理，避免切过去时先透明一片
    if (!rect.width || !rect.height) return;
    if (rect.top < (window.innerHeight || 800) * 0.92) return;
    el.classList.add(PENDING);
    if (observer) observer.observe(el);
  }

  function scan(root) {
    const scope = root && root.querySelectorAll ? root : document;
    scope.querySelectorAll(TARGET_SELECTOR).forEach(track);
    if (scope !== document && scope.matches && scope.matches(TARGET_SELECTOR)) track(scope);
  }

  // 滚动兜底：IntersectionObserver 不回调时也能把进入视口的卡片放出来
  function revealInView() {
    ticking = false;
    const pending = document.querySelectorAll('.' + PENDING);
    if (!pending.length) return;
    let index = 0;
    pending.forEach(el => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.bottom > 0 && rect.top < (window.innerHeight || 800) * 0.95) {
        reveal(el, index);
        index += 1;
      }
    });
  }

  function requestCheck() {
    if (ticking) return;
    ticking = true;
    window.requestAnimationFrame(revealInView);
  }

  function start() {
    if (typeof IntersectionObserver === 'function') {
      observer = new IntersectionObserver(entries => {
        let batch = 0;
        entries.forEach(entry => {
          if (!entry.isIntersecting) return;
          reveal(entry.target, batch);
          batch += 1;
        });
      }, { rootMargin: '0px 0px -6% 0px', threshold: 0.05 });
    }

    scan(document);
    window.addEventListener('scroll', requestCheck, { passive: true });
    window.addEventListener('resize', requestCheck, { passive: true });
    window.setTimeout(requestCheck, 600);
    window.setTimeout(requestCheck, 1800);

    if (typeof MutationObserver === 'function' && document.body) {
      const mo = new MutationObserver(records => {
        records.forEach(record => {
          record.addedNodes.forEach(node => {
            if (node.nodeType === 1) scan(node);
          });
        });
        requestCheck();
      });
      mo.observe(document.body, { childList: true, subtree: true });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})();
