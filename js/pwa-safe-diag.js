/* 临时诊断：iOS PWA standalone 底栏安全区/定位读数。验证后移除。
   仅在 standalone/fullscreen 或 URL 带 ?pwa-diag=1 时显示，不影响普通用户。 */
(function () {
  'use strict';
  try {
    var forced = /[?&]pwa-diag=1\b/.test(location.search);
    var standalone = false;
    try {
      standalone = !!(window.navigator && window.navigator.standalone) ||
        window.matchMedia('(display-mode: standalone)').matches ||
        window.matchMedia('(display-mode: fullscreen)').matches;
    } catch (e) {}
    if (!forced && !standalone) return;

    var box = document.createElement('div');
    box.id = 'pwa-safe-diag';
    box.style.cssText = [
      'position:fixed', 'top:0', 'left:0', 'right:0', 'z-index:2147483647',
      'max-height:46vh', 'overflow:auto', 'box-sizing:border-box',
      'background:rgba(15,23,42,.94)', 'color:#e2e8f0',
      'font:11px/1.5 ui-monospace,SFMono-Regular,Menlo,monospace',
      'padding:8px 10px', 'border-bottom:1px solid #334155',
      'box-shadow:0 4px 16px rgba(0,0,0,.35)'
    ].join(';');
    box.innerHTML =
      '<div style="display:flex;align-items:center;gap:8px;margin-bottom:6px">' +
      '<b style="color:#fca5a5">PWA 底栏诊断（临时）</b>' +
      '<span id="pwa-diag-mode" style="color:#93c5fd"></span>' +
      '<span style="flex:1"></span>' +
      '<button id="pwa-diag-copy" style="background:#1e293b;color:#e2e8f0;border:1px solid #475569;border-radius:6px;padding:2px 8px">复制</button>' +
      '<button id="pwa-diag-close" style="background:#1e293b;color:#e2e8f0;border:1px solid #475569;border-radius:6px;padding:2px 8px">关闭</button>' +
      '</div>' +
      '<pre id="pwa-diag-json" style="margin:0;white-space:pre-wrap;word-break:break-all"></pre>';
    (document.body || document.documentElement).appendChild(box);

    var jsonEl = box.querySelector('#pwa-diag-json');
    box.querySelector('#pwa-diag-close').addEventListener('click', function () {
      box.style.display = 'none';
    });
    box.querySelector('#pwa-diag-copy').addEventListener('click', function () {
      var text = jsonEl.textContent;
      var done = function () {
        var b = box.querySelector('#pwa-diag-copy');
        b.textContent = '已复制';
        setTimeout(function () { b.textContent = '复制'; }, 1200);
      };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done).catch(fallback);
      } else fallback();
      function fallback() {
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        try { document.execCommand('copy'); done(); } catch (e) {}
        ta.remove();
      }
    });

    function envValue(prop) {
      var p = document.createElement('div');
      p.style.cssText = 'position:fixed;top:0;left:0;width:0;height:0;' +
        'padding-' + prop + ':env(safe-area-inset-' + prop + ',0px);';
      document.body.appendChild(p);
      var v = getComputedStyle(p).getPropertyValue('padding-' + prop);
      p.remove();
      return v;
    }

    function read() {
      var out = {};
      out.time = new Date().toLocaleTimeString();
      out.displayMode = window.matchMedia('(display-mode: standalone)').matches ? 'standalone'
        : window.matchMedia('(display-mode: fullscreen)').matches ? 'fullscreen'
        : window.matchMedia('(display-mode: minimal-ui)').matches ? 'minimal-ui' : 'browser';
      out.navigatorStandalone = !!(window.navigator && window.navigator.standalone);
      out.inner = { w: window.innerWidth, h: window.innerHeight };
      out.visualViewport = window.visualViewport ? {
        h: Math.round(window.visualViewport.height),
        offsetTop: Math.round(window.visualViewport.offsetTop),
        scale: window.visualViewport.scale
      } : null;
      out.env = { bottom: envValue('bottom'), top: envValue('top') };

      var nav = document.querySelector('nav.fixed.bottom-0');
      if (nav) {
        var cs = getComputedStyle(nav);
        var r = nav.getBoundingClientRect();
        out.nav = {
          position: cs.position,
          bottom: cs.bottom,
          paddingBottom: cs.paddingBottom,
          height: Math.round(r.height),
          rectTop: Math.round(r.top),
          rectBottom: Math.round(r.bottom),
          gapToViewportBottom: Math.round(window.innerHeight - r.bottom),
          bg: cs.backgroundColor
        };
        var seg = nav.querySelector('.nav-segment--block');
        if (seg) {
          var scs = getComputedStyle(seg);
          var sr = seg.getBoundingClientRect();
          out.navSegment = {
            paddingBottom: scs.paddingBottom,
            height: Math.round(sr.height),
            rectBottom: Math.round(sr.bottom)
          };
        }
        nav.style.outline = '2px solid #ef4444';
        nav.style.outlineOffset = '-2px';
      } else {
        out.nav = null;
      }

      out.bodyPaddingBottom = getComputedStyle(document.body).paddingBottom;
      var fb = document.getElementById('footer-feedback-bar');
      if (fb) {
        var fcs = getComputedStyle(fb);
        var fr = fb.getBoundingClientRect();
        out.footerFeedback = {
          paddingBottom: fcs.paddingBottom,
          rectBottom: Math.round(fr.bottom),
          height: Math.round(fr.height)
        };
      }

      var probeY = window.innerHeight - 2;
      var hit = document.elementFromPoint(window.innerWidth / 2, probeY);
      out.elementAtBottomCenter = hit ? (hit.tagName + (hit.id ? '#' + hit.id : '') +
        (hit.className && typeof hit.className === 'string' ? '.' + hit.className.trim().split(/\s+/).join('.') : '')) : null;

      return out;
    }

    function render() {
      try {
        var data = read();
        jsonEl.textContent = JSON.stringify(data, null, 1);
        var gap = data.nav ? data.nav.gapToViewportBottom : null;
        box.querySelector('#pwa-diag-mode').textContent =
          data.displayMode + ' / envBottom=' + data.env.bottom +
          (gap !== null ? ' / nav距底=' + gap + 'px' : '');
      } catch (e) {
        jsonEl.textContent = '诊断出错: ' + (e && e.message);
      }
    }

    render();
    setInterval(render, 600);
    window.addEventListener('resize', render);
    window.addEventListener('orientationchange', function () { setTimeout(render, 300); });
  } catch (e) {
    /* 诊断脚本自身异常不影响站点 */
  }
})();
