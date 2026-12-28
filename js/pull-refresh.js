/* 下拉刷新：Logo Kit 轨道小星球，仅 PWA standalone 启用；普通浏览器保留原生刷新与滚动 */
(function () {
  if (window.__ptrOrbitReady) return;
  window.__ptrOrbitReady = true;

  let state = 'idle';
  let pageReloaded = false;
  let refreshDone = true;
  function reloadPageOnce() {
    if (pageReloaded) return;
    pageReloaded = true;
    try { sessionStorage.setItem('onerland_sw_reload_at', String(Date.now())); } catch (e) { /* ignore */ }
    location.reload();
  }

  // 供物料页「刷新」按钮复用；普通浏览器同样可用
  window.onerlandRefresh = function () {
    if (typeof state !== 'undefined' && (state === 'refreshing' || state === 'settling' || state === 'fading')) return;
    reloadPageOnce();
  };

  const standalone = (() => {
    try {
      return window.matchMedia('(display-mode: standalone)').matches ||
        window.navigator.standalone === true;
    } catch (e) {
      return false;
    }
  })();
  // 普通浏览器不接管：不注册触摸拦截，不创建指示器，不改 overscroll
  if (!standalone) return;

  const THRESHOLD = 78;
  const DAMPING = 0.55;
  const MAX_PULL = 124;
  const START_SLOP = 6;
  const CANCEL_SLOP = 14;
  const REST_Y = 0;
  const HIDDEN_Y = -83.2;
  const CONTENT_SHIFT = 70.4;
  const REST_OPACITY = 1;
  const REFRESH_MS = 820;
  const SETTLE_MS = 340;
  const FADE_MS = 240;
  const RETURN_MS = 300;
  const REBOUND_MS = 260;
  const TWO_PI = Math.PI * 2;
  const ORBIT_RX = 50;
  const ORBIT_RY = 15;
  const ORBIT_ROT = -20 * Math.PI / 180;
  const CENTER = { x: 56, y: 62 };
  const FINAL = {
    pink: { x: 9, y: 77, r: 4.2, color: '#F90092' },
    blue: { x: 65, y: 74.5, r: 4.6, color: '#32B5E1' },
    purple: { x: 101.8, y: 43.1, r: 4.2, color: '#9C73EF' }
  };
  const DOT_KEYS = ['pink', 'blue', 'purple'];
  const BLOCK_SELECTOR = [
    '#setlist-modal',
    '.travel-modal',
    '[role="dialog"]',
    '.photo-strip',
    '.chant-detail-card.is-scroll',
    'input',
    'textarea',
    'select',
    '[contenteditable="true"]'
  ].join(',');

  function orbitPoint(theta) {
    const lx = ORBIT_RX * Math.cos(theta);
    const ly = ORBIT_RY * Math.sin(theta);
    return {
      x: CENTER.x + lx * Math.cos(ORBIT_ROT) - ly * Math.sin(ORBIT_ROT),
      y: CENTER.y + lx * Math.sin(ORBIT_ROT) + ly * Math.cos(ORBIT_ROT)
    };
  }

  function pointToOrbitAngle(pt) {
    const dx = pt.x - CENTER.x;
    const dy = pt.y - CENTER.y;
    const a = -ORBIT_ROT;
    const lx = dx * Math.cos(a) - dy * Math.sin(a);
    const ly = dx * Math.sin(a) + dy * Math.cos(a);
    return Math.atan2(ly / ORBIT_RY, lx / ORBIT_RX);
  }

  const BASE_ANGLES = {
    pink: pointToOrbitAngle(FINAL.pink),
    blue: pointToOrbitAngle(FINAL.blue),
    purple: pointToOrbitAngle(FINAL.purple)
  };

  let indicator = null;
  let dotEls = {};
  let starEl = null;
  let dustLayer = null;
  let dust = [];
  let rafId = 0;
  let lastFrame = 0;
  let spinAngle = 0;
  let pull = 0;
  let startX = 0;
  let startY = 0;
  let tracking = false;
  let inputType = '';
  let cancelled = false;
  let ready = false;
  let burstStart = 0;
  let refreshDoneAt = 0;
  let settleStart = 0;
  let settleFrom = 0;
  let settleTo = 0;
  let fadeStart = 0;
  let returnStart = 0;
  let returnFrom = 0;
  let contentShift = 0;
  let pageHeader = null;
  let pageMain = null;
  let rebStart = 0;
  let rebFrom = 0;

  function setState(next) {
    state = next;
    if (indicator) indicator.dataset.ptrState = next;
  }

  function buildIndicator() {
    if (indicator) return indicator;
    indicator = document.createElement('div');
    indicator.className = 'ptr-orbit-indicator';
    indicator.setAttribute('role', 'status');
    indicator.setAttribute('aria-label', '下拉刷新');
    indicator.setAttribute('aria-hidden', 'true');
    indicator.innerHTML = `<svg class="ptr-orbit-svg" viewBox="0 0 120 120" aria-hidden="true">
      <defs>
        <linearGradient id="ptrOrbitRed" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#DD0514" />
          <stop offset="100%" stop-color="#8D0D0E" />
        </linearGradient>
        <mask id="ptrOrbitBackMask">
          <rect width="120" height="120" fill="white" />
          <circle cx="56" cy="62" r="35" fill="black" />
        </mask>
        <mask id="ptrOrbitPlanetMask">
          <rect width="120" height="120" fill="white" />
          <g transform="rotate(-20 56 62)">
            <path d="M 6 62 A 50 15 0 0 0 106 62" fill="none" stroke="black" stroke-width="9.2" />
          </g>
        </mask>
      </defs>
      <g transform="rotate(-20 56 62)" mask="url(#ptrOrbitBackMask)">
        <path class="ptr-orbit-line" d="M 6 62 A 50 15 0 0 1 106 62" fill="none" stroke="#222222" stroke-width="2.6" stroke-linecap="round" />
      </g>
      <circle class="ptr-orbit-planet" cx="56" cy="62" r="31" fill="none" stroke="#222222" stroke-width="3.2" mask="url(#ptrOrbitPlanetMask)" />
      <g transform="rotate(-20 56 62)">
        <path class="ptr-orbit-line" d="M 6 62 A 50 15 0 0 0 106 62" fill="none" stroke="#222222" stroke-width="2.6" stroke-linecap="round" />
      </g>
      <g class="ptr-orbit-dust-layer"></g>
      <g class="ptr-orbit-star" data-ptr-orbit-star="1" transform="translate(88 27) scale(0.55)" opacity="0">
        <path d="M 0 -9 C 0.6 -2.5 2.5 -0.6 9 0 C 2.5 0.6 0.6 2.5 0 9 C -0.6 2.5 -2.5 0.6 -9 0 C -2.5 -0.6 -0.6 -2.5 0 -9 Z" fill="url(#ptrOrbitRed)" stroke-linejoin="round" />
      </g>
      <g class="ptr-orbit-dot ptr-orbit-dot--pink" data-ptr-orbit-dot="pink"><circle r="4.2" fill="#F90092" /></g>
      <g class="ptr-orbit-dot ptr-orbit-dot--blue" data-ptr-orbit-dot="blue"><circle r="4.6" fill="#32B5E1" /></g>
      <g class="ptr-orbit-dot ptr-orbit-dot--purple" data-ptr-orbit-dot="purple"><circle r="4.2" fill="#9C73EF" /></g>
    </svg>`;
    document.body.appendChild(indicator);
    DOT_KEYS.forEach(key => {
      dotEls[key] = indicator.querySelector(`[data-ptr-orbit-dot="${key}"]`);
    });
    starEl = indicator.querySelector('[data-ptr-orbit-star]');
    dustLayer = indicator.querySelector('.ptr-orbit-dust-layer');
    setFinalDots();
    return indicator;
  }

  function setFinalDots() {
    DOT_KEYS.forEach(key => {
      const el = dotEls[key];
      if (!el) return;
      el.setAttribute('transform', `translate(${FINAL[key].x} ${FINAL[key].y})`);
      el.setAttribute('opacity', '1');
    });
  }

  function setDots(alpha, scale) {
    DOT_KEYS.forEach(key => {
      const el = dotEls[key];
      if (!el) return;
      const pt = orbitPoint(BASE_ANGLES[key] + spinAngle);
      el.setAttribute('transform', `translate(${pt.x.toFixed(2)} ${pt.y.toFixed(2)}) scale(${scale.toFixed(3)})`);
      el.setAttribute('opacity', alpha.toFixed(3));
    });
  }

  function setStar(now, progress, refreshing) {
    if (!starEl) return;
    let a = refreshing ? 1 : Math.max(0, Math.min(1, (progress - 0.62) / 0.38));
    a = a * a * (3 - 2 * a);
    let scale = 0.55 + a * 0.55;
    if (a >= 0.98) scale = 1.04 + Math.sin(now / 170) * 0.06;
    starEl.setAttribute('opacity', a.toFixed(3));
    starEl.setAttribute('transform', `translate(88 27) scale(${scale.toFixed(3)})`);
  }

  function ensurePageNodes() {
    if (!pageHeader) pageHeader = document.querySelector('body > header');
    if (!pageMain) pageMain = document.querySelector('body > main');
  }

  function setContentShift(y) {
    ensurePageNodes();
    const value = Math.abs(y) < 0.05 ? 0 : y;
    contentShift = value;
    [pageHeader, pageMain].forEach(el => {
      if (!el) return;
      el.style.transform = value ? `translate3d(0, ${value.toFixed(1)}px, 0)` : '';
    });
  }

  function setIndicatorY(y) {
    if (!indicator) return;
    indicator.style.transform = `translate(calc(-50% + 3.2px), ${y.toFixed(1)}px)`;
  }

  function showIndicator() {
    const root = buildIndicator();
    root.classList.add('is-active');
    root.setAttribute('aria-hidden', 'false');
  }

  function clearDust() {
    dust = [];
    if (dustLayer) dustLayer.innerHTML = '';
  }

  function spawnDust(now) {
    if (!dustLayer) return;
    clearDust();
    const NS = 'http://www.w3.org/2000/svg';
    DOT_KEYS.forEach((key, idx) => {
      const pt = orbitPoint(BASE_ANGLES[key] + spinAngle);
      const dx = pt.x - CENTER.x;
      const dy = pt.y - CENTER.y;
      const len = Math.hypot(dx, dy) || 1;
      const nx = dx / len;
      const ny = dy / len;
      for (let i = 0; i < 4; i += 1) {
        const angle = Math.atan2(ny, nx) + (Math.random() - 0.5) * 1.9 + (i % 2 ? 0.25 : -0.25);
        const speed = 24 + Math.random() * 32;
        const el = document.createElementNS(NS, 'path');
        el.setAttribute('d', 'M 0 -3.2 L 0.8 -0.8 L 3.2 0 L 0.8 0.8 L 0 3.2 L -0.8 0.8 L -3.2 0 L -0.8 -0.8 Z');
        el.setAttribute('fill', FINAL[key].color);
        el.setAttribute('opacity', '1');
        dustLayer.appendChild(el);
        dust.push({
          el,
          x0: pt.x + (Math.random() - 0.5) * 3,
          y0: pt.y + (Math.random() - 0.5) * 3,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed + (idx - 1) * 5,
          rot: Math.random() * 360,
          spin: (Math.random() - 0.5) * 260,
          scale: 0.65 + Math.random() * 0.55,
          life: 0.45 + Math.random() * 0.2,
          delay: Math.random() * 0.05
        });
      }
    });
  }

  function paintDust(now) {
    if (!dust.length) return;
    const elapsed = (now - burstStart) / 1000;
    dust.forEach(p => {
      const t = elapsed - p.delay;
      if (t <= 0) {
        p.el.setAttribute('opacity', '0');
        return;
      }
      const k = t / p.life;
      if (k >= 1) {
        p.el.setAttribute('opacity', '0');
        return;
      }
      const x = p.x0 + p.vx * t;
      const y = p.y0 + p.vy * t + 8 * t * t;
      const sc = p.scale * (1 - 0.42 * k);
      p.el.setAttribute('transform', `translate(${x.toFixed(2)} ${y.toFixed(2)}) rotate(${(p.rot + p.spin * t).toFixed(1)}) scale(${sc.toFixed(2)})`);
      p.el.setAttribute('opacity', Math.max(0, 1 - Math.pow(k, 2.4)).toFixed(3));
    });
  }

  function applyPull(now) {
    if (!indicator) return;
    const p = Math.min(pull / THRESHOLD, 1.16);
    const clamped = Math.min(p, 1);
    setIndicatorY(HIDDEN_Y * (1 - clamped));
    setContentShift(CONTENT_SHIFT * clamped);
    indicator.style.opacity = String(Math.min(0.22 + p * 0.9, 1));
    const isReady = clamped >= 1;
    if (isReady !== ready) {
      ready = isReady;
      indicator.classList.toggle('is-ready', ready);
      indicator.setAttribute('aria-label', ready ? '松开刷新' : '下拉刷新');
    }
    setDots(1, 1);
    setStar(now, clamped, false);
  }

  function resetToIdle() {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    lastFrame = 0;
    tracking = false;
    inputType = '';
    cancelled = false;
    pull = 0;
    spinAngle = 0;
    ready = false;
    clearDust();
    setContentShift(0);
    setState('idle');
    document.body.classList.remove('ptr-orbit-dragging');
    if (indicator) {
      indicator.classList.remove('is-active', 'is-ready', 'is-refreshing', 'is-settling', 'is-fading');
      indicator.style.opacity = '0';
      setIndicatorY(HIDDEN_Y);
      indicator.setAttribute('aria-hidden', 'true');
      indicator.setAttribute('aria-label', '下拉刷新');
      setFinalDots();
    }
  }

  function beginRebound() {
    if (state !== 'pulling') {
      resetToIdle();
      return;
    }
    tracking = false;
    inputType = '';
    if (indicator) {
      indicator.classList.remove('is-ready');
      indicator.setAttribute('aria-label', '下拉刷新');
    }
    document.body.classList.remove('ptr-orbit-dragging');
    if (pull <= 1) {
      resetToIdle();
      return;
    }
    rebFrom = pull;
    rebStart = performance.now();
    setState('rebound');
    kick();
  }

  function softRefreshPage() {
    // 原地刷新数据，不整页 reload，避免刷新完成时出现重绘闪烁 / 内容跳动
    const tasks = [];
    try {
      if (typeof window.fetchTicketRowsFromCloud === 'function' &&
          typeof window.applyTourRowsToState === 'function' &&
          typeof window.renderLoadedTourData === 'function') {
        // 先保留当前页面内容，等云端数据回来后再整体替换渲染，刷新中不出现空白卡片
        tasks.push((async () => {
          try {
            const rows = await window.fetchTicketRowsFromCloud();
            if (Array.isArray(rows) && rows.length) {
              window.applyTourRowsToState(rows);
              window.renderLoadedTourData();
              if (typeof window.writeOfflineTourSnapshot === 'function') {
                try { window.writeOfflineTourSnapshot(rows); } catch (e) { /* ignore */ }
              }
            }
          } catch (e) { /* 静默失败：保留现有内容 */ }
        })());
      } else if (typeof window.loadTourData === 'function') {
        tasks.push(Promise.resolve(window.loadTourData(false)).catch(() => {}));
      }
    } catch (e) { /* ignore */ }
    try {
      if (typeof window.reloadLiveFeed === 'function') tasks.push(Promise.resolve(window.reloadLiveFeed()));
    } catch (e) { /* ignore */ }
    try {
      if (typeof window.loadPublicThanksList === 'function') tasks.push(Promise.resolve(window.loadPublicThanksList()));
    } catch (e) { /* ignore */ }
    try {
      if (typeof window.loadChantSongs === 'function') tasks.push(Promise.resolve(window.loadChantSongs(false)));
    } catch (e) { /* ignore */ }
    return Promise.allSettled(tasks).catch(() => {});
  }

  function beginRefresh() {
    tracking = false;
    inputType = '';
    document.body.classList.remove('ptr-orbit-dragging');
    const now = performance.now();
    burstStart = now;
    refreshDoneAt = now + REFRESH_MS;
    refreshDone = false;
    softRefreshPage().finally(() => { refreshDone = true; });
    if (!indicator) buildIndicator();
    indicator.classList.remove('is-ready');
    indicator.classList.add('is-refreshing');
    indicator.style.opacity = String(REST_OPACITY);
    setIndicatorY(REST_Y);
    setContentShift(CONTENT_SHIFT);
    indicator.setAttribute('aria-label', '正在刷新');
    spawnDust(now);
    setState('refreshing');
    kick();
  }

  function startSettle(now) {
    settleStart = now;
    settleFrom = spinAngle;
    settleTo = Math.round(spinAngle / TWO_PI) * TWO_PI;
    if (indicator) {
      indicator.classList.remove('is-refreshing');
      indicator.classList.add('is-settling');
      indicator.setAttribute('aria-label', '刷新完成');
    }
    setState('settling');
  }

  function startFade(now) {
    setFinalDots();
    fadeStart = now;
    if (indicator) {
      indicator.classList.remove('is-settling');
      indicator.classList.add('is-fading');
    }
    setState('fading');
  }

  function startContentReturn(now) {
    returnStart = now;
    returnFrom = contentShift;
    setState('returning');
  }

  function finishReturn() {
    resetToIdle();
  }

  function step(now, dt) {
    if (state === 'pulling') {
      const p = Math.min(pull / THRESHOLD, 1);
      spinAngle += (0.55 + p * p * 7.2) * dt;
      applyPull(now);
    } else if (state === 'refreshing') {
      spinAngle += 7.4 * dt;
      const elapsed = now - burstStart;
      let alpha = 1;
      let scale = 1;
      if (elapsed < 170) {
        const k = elapsed / 170;
        alpha = 1 - k;
        scale = 1 - 0.6 * k;
      } else if (elapsed < 520) {
        const k = (elapsed - 170) / 350;
        const e = 1 - Math.pow(1 - k, 2);
        alpha = e;
        scale = 0.4 + 0.6 * e;
      }
      setDots(alpha, scale);
      setStar(now, 1, true);
      paintDust(now);
      if (now >= refreshDoneAt && elapsed >= 720 && (refreshDone || elapsed >= 3200)) startSettle(now);
    } else if (state === 'settling') {
      const t = Math.min((now - settleStart) / SETTLE_MS, 1);
      const e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      spinAngle = settleFrom + (settleTo - settleFrom) * e;
      setDots(1, 1);
      setStar(now, 1, true);
      paintDust(now);
      if (t >= 1) startFade(now);
    } else if (state === 'fading') {
      const t = Math.min((now - fadeStart) / FADE_MS, 1);
      const e = 1 - Math.pow(1 - t, 2);
      if (indicator) indicator.style.opacity = String(Math.max(0, 1 - e));
      paintDust(now);
      if (t >= 1) startContentReturn(now);
    } else if (state === 'returning') {
      const t = Math.min((now - returnStart) / RETURN_MS, 1);
      const e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      setContentShift(returnFrom * (1 - e));
      if (t >= 1) finishReturn();
    } else if (state === 'rebound') {
      const t = Math.min((now - rebStart) / REBOUND_MS, 1);
      const e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      const curPull = rebFrom * (1 - e);
      const p = Math.min(curPull / THRESHOLD, 1.16);
      const pe = Math.min(p, 1);
      if (indicator) {
        setIndicatorY(HIDDEN_Y * (1 - pe));
        indicator.style.opacity = String(Math.max(0, (1 - e) * Math.min(0.22 + p * 0.9, 1)));
      }
      setContentShift(CONTENT_SHIFT * pe);
      setDots(1, 1);
      setStar(now, pe, false);
      if (t >= 1) resetToIdle();
    }
  }

  function tick(now) {
    rafId = 0;
    if (!lastFrame) lastFrame = now;
    const dt = Math.min((now - lastFrame) / 1000, 0.05);
    lastFrame = now;
    step(now, dt);
    if (state === 'pulling' || state === 'refreshing' || state === 'settling' || state === 'fading' || state === 'returning' || state === 'rebound') {
      rafId = requestAnimationFrame(tick);
    } else {
      lastFrame = 0;
    }
  }

  function kick() {
    if (rafId) return;
    lastFrame = 0;
    rafId = requestAnimationFrame(tick);
  }

  function atTop() {
    return (window.scrollY || document.documentElement.scrollTop || 0) <= 0;
  }

  function splashVisible() {
    const el = document.getElementById('app-splash-screen');
    return !!(el && el.getClientRects().length);
  }

  function insideScroller(node) {
    let el = node && node.nodeType === 1 ? node : (node && node.parentElement);
    let depth = 0;
    while (el && el !== document.body && depth < 8) {
      const style = window.getComputedStyle(el);
      const scrollable = /(auto|scroll)/.test(style.overflowY) || /(auto|scroll)/.test(style.overflowX);
      if (scrollable && (el.scrollWidth > el.clientWidth + 4 || el.scrollHeight > el.clientHeight + 4)) return true;
      el = el.parentElement;
      depth += 1;
    }
    return false;
  }

  function canStart(ev) {
    if (state !== 'idle' || pageReloaded) return false;
    if (!atTop()) return false;
    if (document.body.classList.contains('travel-modal-open')) return false;
    if (splashVisible()) return false;
    const target = ev.target;
    try {
      if (target && target.closest && target.closest(BLOCK_SELECTOR)) return false;
    } catch (e) { /* ignore */ }
    return !insideScroller(target);
  }

  function beginDrag(x, y, type) {
    startX = x;
    startY = y;
    tracking = true;
    inputType = type;
    cancelled = false;
    pull = 0;
  }

  function moveDrag(x, y, ev) {
    if (!tracking || cancelled) return;
    const dx = x - startX;
    const dy = y - startY;
    if (Math.abs(dx) > CANCEL_SLOP && Math.abs(dx) > Math.abs(dy)) {
      cancelled = true;
      if (state === 'pulling') beginRebound();
      else tracking = false;
      return;
    }
    if (dy <= 0) {
      if (state === 'pulling') beginRebound();
      else if (dy < -START_SLOP) tracking = false;
      return;
    }
    if (!atTop()) {
      if (state === 'pulling') beginRebound();
      return;
    }
    if (pull === 0 && dy < START_SLOP) return;
    if (state === 'idle') {
      showIndicator();
      setState('pulling');
      document.body.classList.add('ptr-orbit-dragging');
    }
    pull = Math.min((dy - START_SLOP) * DAMPING, MAX_PULL);
    if (state !== 'pulling') return;
    const now = performance.now();
    applyPull(now);
    if (pull > 4 && ev && ev.cancelable && typeof ev.preventDefault === 'function') ev.preventDefault();
    kick();
  }

  function endDrag() {
    if (!tracking) return;
    tracking = false;
    inputType = '';
    if (state === 'pulling') {
      if (!cancelled && pull >= THRESHOLD) beginRefresh();
      else beginRebound();
    }
  }

  // 只有 standalone 才加接管标记与 overscroll 限制；普通浏览器完全不受影响
  document.documentElement.classList.add('ptr-orbit-enabled');

  document.addEventListener('touchstart', ev => {
    if (ev.touches.length !== 1 || !canStart(ev)) { tracking = false; return; }
    beginDrag(ev.touches[0].clientX, ev.touches[0].clientY, 'touch');
  }, { passive: true });

  document.addEventListener('touchmove', ev => {
    if (!tracking || inputType !== 'touch' || ev.touches.length !== 1) return;
    moveDrag(ev.touches[0].clientX, ev.touches[0].clientY, ev);
  }, { passive: false });

  document.addEventListener('touchend', () => { if (inputType === 'touch') endDrag(); }, { passive: true });
  document.addEventListener('touchcancel', () => {
    if (inputType !== 'touch') return;
    if (state === 'pulling') beginRebound();
    else resetToIdle();
  }, { passive: true });

  // 桌面 PWA standalone 也可用鼠标下拉
  document.addEventListener('mousedown', ev => {
    if (ev.button !== 0 || ev.pointerType === 'touch') return;
    if (!canStart(ev)) { tracking = false; return; }
    beginDrag(ev.clientX, ev.clientY, 'mouse');
  });
  document.addEventListener('mousemove', ev => {
    if (!tracking || inputType !== 'mouse') return;
    moveDrag(ev.clientX, ev.clientY, ev);
  }, { passive: false });
  document.addEventListener('mouseup', () => { if (inputType === 'mouse') endDrag(); });
  window.addEventListener('blur', () => {
    if (state === 'pulling') beginRebound();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && state === 'pulling') beginRebound();
  });
  window.addEventListener('scroll', () => {
    if (state === 'pulling' && !atTop()) beginRebound();
  }, { passive: true });
})();