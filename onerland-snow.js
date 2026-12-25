/**
 * ============================================================
 * ONERLAND 全站飘雪特效 · onerland-snow.js
 * ============================================================
 * 一个自包含、零依赖的飘雪脚本，给 onerland.com 全站加一层
 * 轻轻的雪。圣诞前后打开站，封面墙、演出卡都罩在雪里。
 *
 * 1. 把这个文件放到站点根目录，和 index.html 同级
 * 2. 在页面 </body> 前加一行：
 *    <script src="/onerland-snow.js" defer></script>
 * 3. 不需要改任何现有代码，不需要再引入别的库。
 *    删掉那行 script 就彻底移除，不留痕迹。
 *
 * - 雪花从屏幕顶部自然飘落，不挡点击、不挡阅读
 * - 右下角有个很小的 ❄ 按钮，点一下关雪、再点开雪
 * - 关/开的选择会记住，下次打开保持上次的状态
 * - 手机上雪量自动变少，不卡；切到后台自动暂停
 * - 系统开了「减少动态效果」时，默认不下雪
 *
 * 只改下面 CONFIG 那一块就行，注释都写了。
 * ============================================================
 */
(function () {
  'use strict';

  /* --------------------------------------------------------
   * 可调参数 CONFIG —— 想改雪的样子，只动这里
   * -------------------------------------------------------- */
  var CONFIG = {
    // 雪花数量上限：桌面 / 手机（窄屏或触屏小屏自动用手机档）
    countDesktop: 120,
    countMobile: 50,
    // 下落速度范围（像素/秒），越大下得越快
    speedMin: 28,
    speedMax: 95,
    // 雪花半径范围（像素）：远处的小、近处的大，在这之间随机
    radiusMin: 0.8,
    radiusMax: 3.6,
    // 左右摇摆幅度（像素）和摇摆快慢
    swayMax: 46,
    swaySpeedMin: 0.4,
    swaySpeedMax: 1.1,
    // 整体不透明度上限（0~1），觉得雪太抢眼就调小到 0.7
    opacityMax: 0.92,
    // 覆盖层层级：要足够高才能盖在内容上，但它不拦截点击
    zIndex: 9998,
    // 开关按钮层级（比雪层高一格）
    buttonZIndex: 9999,
    // 记住开关状态用的 localStorage 键名，一般不用改
    storageKey: 'onerland-snow-enabled',
    // 记住拖拽位置用的 localStorage 键名
    positionKey: 'onerland-snow-pos-v1'
  };

  /* --------------------------------------------------------
   * 工具
   * -------------------------------------------------------- */
  function rand(min, max) {
    return min + Math.random() * (max - min);
  }

  function isSmallScreen() {
    // 窄屏，或触屏且短边较小，都按手机处理（雪量减半多）
    var narrow = window.innerWidth < 768;
    var touchSmall =
      ('ontouchstart' in window || navigator.maxTouchPoints > 0) &&
      Math.min(window.innerWidth, window.innerHeight) < 700;
    return narrow || touchSmall;
  }

  function targetCount() {
    return isSmallScreen() ? CONFIG.countMobile : CONFIG.countDesktop;
  }

  function prefersReducedMotion() {
    try {
      return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    } catch (e) {
      return false;
    }
  }

  function readSavedState() {
    try {
      var v = window.localStorage.getItem(CONFIG.storageKey);
      if (v === '1') return true;
      if (v === '0') return false;
    } catch (e) { /* 隐私模式等取不到存储时忽略 */ }
    return null; // null = 从没存过
  }

  function saveState(enabled) {
    try {
      window.localStorage.setItem(CONFIG.storageKey, enabled ? '1' : '0');
    } catch (e) { /* 存不了也不影响本次使用 */ }
  }

  // 初始是否下雪：优先访客上次的选择；没存过时，
  // 系统要求减少动态效果就默认关，否则默认开
  var saved = readSavedState();
  var enabled = saved !== null ? saved : !prefersReducedMotion();

  /* --------------------------------------------------------
   * 覆盖层 Canvas（不拦截任何点击）
   * -------------------------------------------------------- */
  var canvas = null;
  var ctx = null;
  var W = 0;
  var H = 0;
  var dpr = 1;

  function createCanvas() {
    canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden', 'true');
    canvas.style.cssText =
      'position:fixed;inset:0;width:100%;height:100%;' +
      'pointer-events:none;z-index:' + CONFIG.zIndex + ';' +
      'margin:0;padding:0;border:0;';
    document.body.appendChild(canvas);
    ctx = canvas.getContext('2d');
    resize();
  }

  function resize() {
    if (!canvas) return;
    // 高清屏按 dpr 放大画布、再缩放回来，雪花边缘更柔
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    syncFlakeCount();
  }

  /* --------------------------------------------------------
   * 雪花
   * 每片雪有一个 depth（0~1）：越接近 1 越“近”
   * 近的：大、亮、落得快；远的：小、淡、落得慢 —— 就是景深
   * -------------------------------------------------------- */
  var flakes = [];

  function makeFlake(anywhere) {
    var depth = Math.pow(Math.random(), 1.4); // 偏向多一些远景小雪
    var radius = CONFIG.radiusMin +
      (CONFIG.radiusMax - CONFIG.radiusMin) * depth;
    return {
      x: rand(0, W),
      // anywhere=true 时随机分布在整屏（首帧用），否则从顶部上方落入
      y: anywhere ? rand(-H * 0.1, H) : rand(-30, -6),
      depth: depth,
      r: radius,
      speed: (CONFIG.speedMin +
        (CONFIG.speedMax - CONFIG.speedMin) * depth) * rand(0.75, 1.25),
      sway: rand(8, CONFIG.swayMax) * (0.4 + depth * 0.6),
      swaySpeed: rand(CONFIG.swaySpeedMin, CONFIG.swaySpeedMax),
      phase: rand(0, Math.PI * 2),
      opacity: (0.28 + 0.72 * depth) * CONFIG.opacityMax,
      drift: rand(-8, 8) // 一点点整体斜飘，像有微风
    };
  }

  function syncFlakeCount() {
    if (!ctx) return;
    var want = enabled ? targetCount() : 0;
    while (flakes.length < want) flakes.push(makeFlake(true));
    if (flakes.length > want) flakes.length = want;
  }

  /* --------------------------------------------------------
   * 动画主循环
   * -------------------------------------------------------- */
  var rafId = null;
  var lastTs = 0;
  var running = false;

  function frame(ts) {
    if (!running) return;
    rafId = requestAnimationFrame(frame);
    if (!ctx || !W || !H) return;
    var dt = lastTs ? Math.min((ts - lastTs) / 1000, 0.05) : 0.016;
    lastTs = ts;
    var t = ts / 1000;
    ctx.clearRect(0, 0, W, H);
    for (var i = 0; i < flakes.length; i++) {
      var f = flakes[i];
      f.y += f.speed * dt;
      f.x += (Math.sin(t * f.swaySpeed + f.phase) * f.sway * 0.35 + f.drift) * dt;
      // 落出底部或飘出左右太多，就从顶部重新来一片
      if (f.y - f.r > H + 4 || f.x < -60 || f.x > W + 60) {
        flakes[i] = makeFlake(false);
        continue;
      }
      var drawX = f.x + Math.sin(t * f.swaySpeed + f.phase) * f.sway * 0.45;
      // 柔光：大雪花先画一圈很淡的光晕，深浅背景上都看得见
      if (f.r > 1.9) {
        ctx.beginPath();
        ctx.arc(drawX, f.y, f.r * 2.1, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255,255,255,' + (f.opacity * 0.10).toFixed(3) + ')';
        ctx.fill();
      }
      // 雪花本体：白色实心 + 极轻的阴影描边，浅色背景上也不消失
      ctx.beginPath();
      ctx.arc(drawX, f.y, f.r, 0, Math.PI * 2);
      ctx.shadowColor = 'rgba(90,110,140,0.35)';
      ctx.shadowBlur = f.r > 1.9 ? 5 : 2;
      ctx.shadowOffsetY = 1;
      ctx.fillStyle = 'rgba(255,255,255,' + f.opacity.toFixed(3) + ')';
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.shadowOffsetY = 0;
    }
  }

  function start() {
    if (running || !enabled) return;
    if (!canvas) createCanvas();
    syncFlakeCount();
    running = true;
    lastTs = 0;
    rafId = requestAnimationFrame(frame);
    if (canvas) canvas.style.display = '';
  }

  function stop() {
    running = false;
    if (rafId !== null) cancelAnimationFrame(rafId);
    rafId = null;
    if (ctx && canvas) {
      ctx.clearRect(0, 0, W, H);
      canvas.style.display = 'none';
    }
  }

  /* --------------------------------------------------------
   * 右下角开关按钮 ❄（低调半透明，不抢眼）
   * -------------------------------------------------------- */
  var button = null;

  function refreshButton() {
    if (!button) return;
    button.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="width:20px;height:20px;display:block"><circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/></svg>';
    button.setAttribute('aria-label', '打开快捷工具');
    button.setAttribute('aria-haspopup', 'menu');
    button.setAttribute('aria-expanded', menuOpen ? 'true' : 'false');
    button.title = '快捷工具：飘雪 / 木鱼';
    button.style.opacity = '0.9';
    button.style.filter = 'none';
  }

  var menuOpen = false;
  var menuEl = null;

  function syncMenuPosition() {
    if (!menuEl || !button || !menuOpen) return;
    var r = button.getBoundingClientRect();
    var mw = menuEl.offsetWidth || 126;
    var mh = menuEl.offsetHeight || 92;
    var left = r.left + r.width / 2 - mw / 2;
    left = Math.max(8, Math.min(window.innerWidth - mw - 8, left));
    var top = r.top - mh - 10;
    if (top < 10) top = r.bottom + 10;
    menuEl.style.left = Math.round(left) + 'px';
    menuEl.style.top = Math.round(top) + 'px';
  }

  function updateMenuLabels() {
    if (!menuEl) return;
    var sl = menuEl.querySelector('#fab-menu-snow-label');
    if (sl) sl.textContent = enabled ? '飘雪 · 开' : '飘雪 · 关';
  }

  function closeMenu() {
    if (!menuEl || !menuOpen) return;
    menuOpen = false;
    menuEl.classList.remove('is-open');
    if (button) { button.setAttribute('aria-expanded', 'false'); button.classList.remove('is-menu-open'); }
  }

  function toggleMenu() {
    if (!menuEl) return;
    if (menuOpen) { closeMenu(); return; }
    menuOpen = true;
    updateMenuLabels();
    menuEl.classList.add('is-open');
    if (button) { button.setAttribute('aria-expanded', 'true'); button.classList.add('is-menu-open'); }
    syncMenuPosition();
  }

  function ensureMenu() {
    if (menuEl) return;
    menuEl = document.createElement('div');
    menuEl.id = 'fab-merged-menu';
    menuEl.className = 'fab-merged-menu';
    menuEl.setAttribute('role', 'menu');
    menuEl.innerHTML = '<button type="button" class="fab-merged-item" role="menuitem" id="fab-menu-snow"><span class="fab-merged-dot" aria-hidden="true"></span><span id="fab-menu-snow-label">飘雪 · 开</span></button>' +
      '<button type="button" class="fab-merged-item" role="menuitem" id="fab-menu-woodfish"><span class="fab-merged-dot" aria-hidden="true"></span><span>电子木鱼</span></button>';
    document.body.appendChild(menuEl);
    menuEl.querySelector('#fab-menu-snow').addEventListener('click', function () {
      enabled = !enabled;
      saveState(enabled);
      refreshButton();
      if (enabled) start(); else stop();
      updateMenuLabels();
      closeMenu();
    });
    menuEl.querySelector('#fab-menu-woodfish').addEventListener('click', function () {
      closeMenu();
      if (typeof window.openWoodfish === 'function') window.openWoodfish();
      else { var wf = document.getElementById('woodfish-fab'); if (wf) wf.click(); }
    });
    document.addEventListener('pointerdown', function (e) {
      if (!menuOpen) return;
      if (menuEl && (menuEl.contains(e.target) || (button && button.contains(e.target)))) return;
      closeMenu();
    }, true);
    window.addEventListener('resize', function () { if (menuOpen) syncMenuPosition(); });
  }

  function createButton() {
    button = document.createElement('button');
    button.id = 'snow-toggle-btn';
    button.type = 'button';
    button.setAttribute('aria-label', '打开或关闭飘雪');
    button.style.cssText =
      'position:fixed;right:28px;bottom:88px;' +
      'width:44px;height:44px;border-radius:999px;' +
      'border:1px solid rgba(255,255,255,0.35);' +
      'background:rgba(20,24,36,0.38);' +
      '-webkit-backdrop-filter:blur(6px);backdrop-filter:blur(6px);' +
      'color:#fff;font-size:20px;line-height:1;' +
      'display:flex;align-items:center;justify-content:center;' +
      'cursor:pointer;pointer-events:auto;' +
      'z-index:' + CONFIG.buttonZIndex + ';' +
      'box-shadow:0 4px 16px rgba(0,0,0,0.18);' +
      'padding:0;margin:0;transition:opacity .2s ease, transform .22s ease;';
    button.addEventListener('click', function () {
      // 拖拽松手后的合成 click 不打开菜单
      if (Date.now() < drag.suppressUntil) return;
      toggleMenu();
    });
    document.body.appendChild(button);
    ensureMenu();
    refreshButton();
    bindSnowDrag();
    restoreSnowPos();
    bindSnowScrollCollapse();
  }

  /* 页面下滑时贴边滑动收起，上滑/回顶时滑回 */
  var scrollState = { lastY: 0, hidden: false, ticking: false };
  function setScrollCollapsed(hidden) {
    if (!button || scrollState.hidden === hidden) return;
    scrollState.hidden = hidden;
    if (hidden) closeMenu();
    var rect = button.getBoundingClientRect();
    var hideX = rect.left + rect.width / 2 < window.innerWidth / 2 ? -64 : 64;
    button.style.setProperty('--snow-hide-x', hideX + 'px');
    button.classList.toggle('is-scroll-collapsed', hidden);
  }
  function bindSnowScrollCollapse() {
    scrollState.lastY = window.scrollY || window.pageYOffset || 0;
    window.addEventListener('scroll', function () {
      if (scrollState.ticking) return;
      scrollState.ticking = true;
      window.requestAnimationFrame(function () {
        scrollState.ticking = false;
        if (drag.active) return;
        var y = window.scrollY || window.pageYOffset || 0;
        var dy = y - scrollState.lastY;
        if (y < 80) setScrollCollapsed(false);
        else if (dy > 10) setScrollCollapsed(true);
        else if (dy < -10) setScrollCollapsed(false);
        scrollState.lastY = y;
      });
    }, { passive: true });
  }

  /* --------------------------------------------------------
   * 拖拽贴边 + 位置记忆（交互参考木鱼 FAB）
   * -------------------------------------------------------- */
  var drag = { active: false, moved: false, sx: 0, sy: 0, ox: 0, oy: 0, suppressUntil: 0 };

  function readPos() {
    try { return JSON.parse(window.localStorage.getItem(CONFIG.positionKey) || 'null'); }
    catch (e) { return null; }
  }
  function writePos(p) {
    try { window.localStorage.setItem(CONFIG.positionKey, JSON.stringify(p)); } catch (e) { /* 存储不可用 */ }
  }
  function snowSize() {
    return { w: button.offsetWidth || 38, h: button.offsetHeight || 38 };
  }
  function clampSnow(x, y) {
    var s = snowSize();
    // 移动端底部预留固定导航高度，避免拖进底栏；桌面留常规边距
    var reserveBottom = isSmallScreen() ? 80 : 16;
    var maxX = Math.max(0, window.innerWidth - s.w - 6);
    var maxY = Math.max(0, window.innerHeight - s.h - reserveBottom);
    return {
      x: Math.min(maxX, Math.max(6, x)),
      y: Math.min(maxY, Math.max(6, y))
    };
  }
  // 松手时若与木鱼 FAB 重叠，优先挪到木鱼上方（空间不足则放下方）
  function avoidWoodfish(x, y) {
    var wf = document.querySelector('.woodfish-fab-wrap');
    if (!wf) return { x: x, y: y };
    var wr = wf.getBoundingClientRect();
    if (!wr.width || !wr.height) return { x: x, y: y };
    var s = snowSize();
    var overlap = !(x + s.w < wr.left || x > wr.right || y + s.h < wr.top || y > wr.bottom);
    if (!overlap) return { x: x, y: y };
    var ny = wr.top - s.h - 8;
    if (ny >= 6) return { x: x, y: ny };
    return { x: x, y: wr.bottom + 8 };
  }
  function applySnowPos(x, y, edge) {
    if (!button) return null;
    var p = clampSnow(x, y);
    button.classList.add('is-dragged');
    button.style.right = 'auto';
    button.style.bottom = 'auto';
    button.style.left = p.x + 'px';
    button.style.top = p.y + 'px';
    button.classList.toggle('is-edge-left', edge === 'left');
    button.classList.toggle('is-edge-right', edge === 'right');
    return p;
  }
  function restoreSnowPos() {
    var saved = readPos();
    if (!saved || typeof saved.x !== 'number' || typeof saved.y !== 'number') return;
    var p = applySnowPos(saved.x, saved.y, saved.edge);
    if (p) writePos({ x: Math.round(p.x), y: Math.round(p.y), edge: saved.edge });
  }
  function bindSnowDrag() {
    if (!button) return;
    button.addEventListener('pointerdown', function (e) {
      if (e.button != null && e.button !== 0) return;
      drag.active = true;
      drag.moved = false;
      drag.sx = e.clientX;
      drag.sy = e.clientY;
      var r = button.getBoundingClientRect();
      drag.ox = e.clientX - r.left;
      drag.oy = e.clientY - r.top;
      try { button.setPointerCapture(e.pointerId); } catch (err) { /* 老浏览器忽略 */ }
    });
    button.addEventListener('pointermove', function (e) {
      if (!drag.active) return;
      var dx = e.clientX - drag.sx;
      var dy = e.clientY - drag.sy;
      if (!drag.moved && Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
      drag.moved = true;
      button.classList.add('is-dragging');
      var p = clampSnow(e.clientX - drag.ox, e.clientY - drag.oy);
      button.style.left = p.x + 'px';
      button.style.top = p.y + 'px';
      if (e.cancelable) e.preventDefault();
    });
    function endDrag() {
      if (!drag.active) return;
      drag.active = false;
      button.classList.remove('is-dragging');
      if (!drag.moved) return; // 未发生拖动：交给 click 切换下雪
      drag.suppressUntil = Date.now() + 350;
      var r = button.getBoundingClientRect();
      var s = snowSize();
      var edge = (r.left + s.w / 2) < window.innerWidth / 2 ? 'left' : 'right';
      var p = clampSnow(r.left, r.top);
      p = avoidWoodfish(p.x, p.y);
      p = clampSnow(p.x, p.y);
      p = applySnowPos(p.x, p.y, edge);
      if (p) writePos({ x: Math.round(p.x), y: Math.round(p.y), edge: edge });
    }
    button.addEventListener('pointerup', endDrag);
    button.addEventListener('pointercancel', endDrag);
    window.addEventListener('resize', function () {
      if (!button.classList.contains('is-dragged')) return;
      var r = button.getBoundingClientRect();
      var edge = button.classList.contains('is-edge-left') ? 'left' : 'right';
      var p = clampSnow(r.left, r.top);
      applySnowPos(p.x, p.y, edge);
      writePos({ x: Math.round(p.x), y: Math.round(p.y), edge: edge });
    });
  }

  /* --------------------------------------------------------
   * 生命周期：后台暂停、尺寸变化重算
   * -------------------------------------------------------- */
  var resizeTimer = null;

  function bindEvents() {
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) {
        // 切到后台：停掉动画省电省性能，但记住还在“开”状态
        if (running) {
          running = false;
          if (rafId !== null) cancelAnimationFrame(rafId);
          rafId = null;
        }
      } else if (enabled && !running) {
        lastTs = 0;
        running = true;
        rafId = requestAnimationFrame(frame);
      }
    });

    window.addEventListener('resize', function () {
      // 防抖：拖动窗口时别一帧重算好几次
      if (resizeTimer) clearTimeout(resizeTimer);
      resizeTimer = setTimeout(resize, 180);
    });

    // 系统动态偏好中途变化时，若访客从没手动选过，跟随系统
    try {
      var mq = window.matchMedia('(prefers-reduced-motion: reduce)');
      var onMqChange = function (e) {
        if (readSavedState() !== null) return; // 手动选过就尊重手动
        enabled = !e.matches;
        refreshButton();
        if (enabled) start();
        else stop();
      };
      if (mq.addEventListener) mq.addEventListener('change', onMqChange);
      else if (mq.addListener) mq.addListener(onMqChange);
    } catch (e) { /* 老浏览器不支持就跳过 */ }
  }

  /* --------------------------------------------------------
   * 启动（脚本带 defer 时 DOM 已就绪；否则等 DOMContentLoaded）
   * -------------------------------------------------------- */
  function init() {
    if (!document.body) return;
    createButton();
    bindEvents();
    if (enabled) start();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
