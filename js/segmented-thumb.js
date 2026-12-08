/* 🍎 分段控件滑动指示块：模仿 iOS 分段控件，选中块在标签之间平滑滑过去
   通用实现：给 .nav-segment / .daily-subtabs 这类容器注入一枚「滑块」，
   用 class 变化（.nav-pill-active / .is-active）驱动，不侵入各页业务逻辑。 */
(function () {
  'use strict';

  const HOST_SELECTORS = ['.nav-segment', '.daily-subtabs'];
  const ACTIVE_SELECTOR = '.nav-pill-active, .is-active';
  const THUMB_CLASS = 'seg-thumb';
  const SKIP_ATTR = 'data-seg-thumb';

  function activeButton(host) {
    const active = host.querySelector(ACTIVE_SELECTOR);
    if (!active || active.closest('[data-seg-thumb-ignore]')) return null;
    if (!host.contains(active)) return null;
    return active;
  }

  function ensureThumb(host) {
    let thumb = host.querySelector('.' + THUMB_CLASS);
    if (thumb) return thumb;
    thumb = document.createElement('span');
    thumb.className = THUMB_CLASS;
    thumb.setAttribute('aria-hidden', 'true');
    host.appendChild(thumb);
    host.classList.add('seg-slide-host');
    return thumb;
  }

  function place(host, thumb, instant) {
    const btn = activeButton(host);
    if (!btn || !btn.offsetWidth) {
      thumb.style.opacity = '0';
      return;
    }
    if (instant) thumb.style.transition = 'none';
    thumb.style.opacity = '1';
    thumb.style.height = `${btn.offsetHeight}px`;
    thumb.style.width = `${btn.offsetWidth}px`;
    thumb.style.transform = `translate3d(${btn.offsetLeft}px, ${btn.offsetTop}px, 0)`;
    const radius = window.getComputedStyle(btn).borderRadius;
    if (radius) thumb.style.borderRadius = radius;
    if (instant) {
      void thumb.offsetWidth;
      window.requestAnimationFrame(() => { thumb.style.transition = ''; });
    }
  }

  function initHost(host) {
    if (!host || host.getAttribute(SKIP_ATTR) === '1') return null;
    const buttons = host.querySelectorAll('button');
    if (buttons.length < 2) return null;
    host.setAttribute(SKIP_ATTR, '1');
    const thumb = ensureThumb(host);
    place(host, thumb, true);
    return thumb;
  }

  const hosts = new WeakMap();

  function refreshHost(host) {
    const thumb = hosts.get(host) || initHost(host);
    if (!thumb) return;
    hosts.set(host, thumb);
    place(host, thumb, false);
  }

  function scan() {
    HOST_SELECTORS.forEach(selector => {
      document.querySelectorAll(selector).forEach(host => {
        if (!hosts.has(host)) {
          const thumb = initHost(host);
          if (!thumb) return;
          hosts.set(host, thumb);
          const observer = new MutationObserver(() => {
            window.requestAnimationFrame(() => refreshHost(host));
          });
          observer.observe(host, { attributes: true, childList: true, subtree: true, attributeFilter: ['class'] });
          if (typeof ResizeObserver === 'function') {
            const ro = new ResizeObserver(() => refreshHost(host));
            ro.observe(host);
          }
        } else {
          refreshHost(host);
        }
      });
    });
  }

  function scheduleScan() {
    if (scheduleScan.pending) return;
    scheduleScan.pending = true;
    window.requestAnimationFrame(() => {
      scheduleScan.pending = false;
      scan();
    });
  }

  window.addEventListener('resize', scheduleScan);
  window.addEventListener('orientationchange', scheduleScan);
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(scheduleScan).catch(() => {});
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => { scan(); window.setTimeout(scheduleScan, 400); });
  } else {
    scan();
    window.setTimeout(scheduleScan, 400);
  }

  window.refreshSegmentedThumbs = scheduleScan;
})();
