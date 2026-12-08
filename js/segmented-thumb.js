/* 🍎 分段控件滑动指示块：模仿 iOS 分段控件，选中块在标签之间平滑滑过去
   通用实现：给 .nav-segment / .daily-subtabs 这类容器注入一枚「滑块」，
   用 class 变化（.nav-pill-active / .is-active）驱动，不侵入各页业务逻辑。 */
(function () {
  'use strict';

  const HOST_SELECTORS = ['.nav-segment', '.daily-subtabs', '.shows-seg-group'];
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

  // —— 拖拽跟随：按住滑块所在标签左右拖，滑块实时跟着手指走，松手吸附到落点标签 ——
  const DRAG_ATTR = 'data-seg-drag';
  const DRAG_THRESHOLD = 8;
  // 拖拽结束后我们自己补发的那次 click 要放行，只有浏览器原生补的 click 需要吃掉
  const syntheticClick = new WeakSet();

  function hostScrollable(host) {
    return host.scrollWidth - host.clientWidth > 4;
  }

  function centerOf(el) {
    const rect = el.getBoundingClientRect();
    return rect.left + rect.width / 2;
  }

  function buttonAt(host, x) {
    const buttons = Array.from(host.querySelectorAll('button'));
    let nearest = null;
    let nearestDist = Infinity;
    for (const btn of buttons) {
      const rect = btn.getBoundingClientRect();
      if (x >= rect.left && x <= rect.right) return btn;
      const dist = Math.min(Math.abs(x - rect.left), Math.abs(x - rect.right));
      if (dist < nearestDist) { nearestDist = dist; nearest = btn; }
    }
    return nearest;
  }

  function attachDrag(host, thumb) {
    if (host.getAttribute(DRAG_ATTR) === '1') return;
    host.setAttribute(DRAG_ATTR, '1');

    let drag = null;

    host.addEventListener('pointerdown', event => {
      // 仅桌面鼠标支持拖拽；触屏只保留点按滑动，避免和页面滚动、点击抢手势
      if (event.pointerType !== 'mouse') return;
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      if (hostScrollable(host)) return;
      const btn = event.target.closest ? event.target.closest('button') : null;
      if (!btn || !host.contains(btn)) return;
      const active = activeButton(host);
      if (!active) return;
      cancelPendingSwitch(host);
      drag = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        active,
        top: active.offsetTop,
        left: active.offsetLeft,
        width: active.offsetWidth,
        target: active,
        moved: false
      };
    }, { passive: true });

    host.addEventListener('pointermove', event => {
      if (!drag || event.pointerId !== drag.pointerId) return;
      const dx = event.clientX - drag.startX;
      if (!drag.moved) {
        const dy = event.clientY - drag.startY;
        // 只有明确的横向位移才进入拖拽，避免点按时手指抖一下就吃掉这次点击
        if (Math.abs(dx) < DRAG_THRESHOLD || Math.abs(dx) <= Math.abs(dy)) return;
        drag.moved = true;
        thumb.style.transition = 'none';
        host.classList.add('seg-dragging');
        document.body.classList.add('seg-dragging');
        try { host.setPointerCapture(event.pointerId); } catch (e) { /* 忽略 */ }
      }
      const target = buttonAt(host, event.clientX) || drag.target;
      drag.target = target;
      const fromCenter = centerOf(drag.active);
      const toCenter = centerOf(target);
      let progress = 1;
      if (toCenter !== fromCenter) {
        progress = (event.clientX - fromCenter) / (toCenter - fromCenter);
        progress = Math.max(0, Math.min(1, progress));
      }
      const left = drag.left + (target.offsetLeft - drag.left) * progress;
      const width = drag.width + (target.offsetWidth - drag.width) * progress;
      thumb.style.transform = `translate3d(${left}px, ${drag.top}px, 0)`;
      thumb.style.width = `${width}px`;
    }, { passive: true });

    function settle(event) {
      if (!drag || (event && event.pointerId !== drag.pointerId)) return;
      const done = drag;
      drag = null;
      host.classList.remove('seg-dragging');
      document.body.classList.remove('seg-dragging');
      thumb.style.transition = '';
      if (!done.moved) return;
      const target = done.target;
      if (target && target !== done.active && !target.classList.contains('is-active') && !target.classList.contains('nav-pill-active')) {
        // 先让滑块顺势滑到落点，再触发切换
        thumb.style.transform = `translate3d(${target.offsetLeft}px, ${target.offsetTop}px, 0)`;
        thumb.style.width = `${target.offsetWidth}px`;
        commitSwitch(host, target);
      } else {
        place(host, thumb, false);
      }
    }

    host.addEventListener('pointerup', settle);
    host.addEventListener('pointercancel', settle);
  }

  // 拖拽落点切换：优先让浏览器原生 click 生效（正好落在落点按钮时才放行），
  // 没等到原生 click 才补发一次；守卫只活到这次手势结束，绝不吞掉用户的下一次点按。
  const pendingSwitch = new WeakMap();

  function cancelPendingSwitch(host) {
    const entry = pendingSwitch.get(host);
    if (!entry) return;
    window.clearTimeout(entry.timer);
    pendingSwitch.delete(host);
  }

  function commitSwitch(host, target) {
    cancelPendingSwitch(host);
    let resolved = false;

    const finish = nativeClickUsed => {
      if (resolved) return;
      resolved = true;
      host.removeEventListener('click', guard, true);
      const entry = pendingSwitch.get(host);
      if (entry) window.clearTimeout(entry.timer);
      if (pendingSwitch.get(host) && pendingSwitch.get(host).target === target) pendingSwitch.delete(host);
      if (nativeClickUsed) return;
      syntheticClick.add(host);
      try { target.click(); } catch (e) { /* 忽略 */ } finally {
        window.setTimeout(() => syntheticClick.delete(host), 120);
      }
    };

    const guard = event => {
      if (syntheticClick.has(host)) return;
      const btn = event.target && event.target.closest ? event.target.closest('button') : null;
      if (btn === target) { finish(true); return; }
      event.preventDefault();
      event.stopPropagation();
      finish(false);
    };

    const entry = { target, timer: window.setTimeout(() => finish(false), 90) };
    pendingSwitch.set(host, entry);
    host.addEventListener('click', guard, true);
  }

  function initHost(host) {
    if (!host || host.getAttribute(SKIP_ATTR) === '1') return null;
    const buttons = host.querySelectorAll('button');
    if (buttons.length < 2) return null;
    host.setAttribute(SKIP_ATTR, '1');
    const thumb = ensureThumb(host);
    place(host, thumb, true);
    attachDrag(host, thumb);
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
