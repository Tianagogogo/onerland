/* ONERLAND 现场修图 · 非破坏本地修图工作区（管理员内测） */
(function () {
  if (window.PhotoStudio) return;
  const TABS = [
    { key: 'crop', label: '比例', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3v15h15"/><path d="M3 6h15v15"/></svg>', title: '比例与裁切' },
    { key: 'color', label: '调色', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 3v18M3 12h18"/></svg>', title: '调色' },
    { key: 'censor', label: '打码', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 9h2v2H7zM11 13h2v2h-2zM15 9h2v2h-2z"/></svg>', title: '打码' },
    { key: 'watermark', label: '水印', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 17 15 6l3 3L7 20H4z"/><path d="M13 8l3 3"/><path d="M4 20h16"/></svg>', title: '水印' },
    { key: 'export', label: '导出', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M4 19h16"/></svg>', title: '导出' }
  ];
  const BLENDS = ['source-over', 'multiply', 'screen', 'overlay', 'soft-light'];
  const FONT_FAMILIES = {
    system: '-apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif',
    hei: '"Hiragino Sans GB", "Heiti SC", "Microsoft YaHei", sans-serif',
    song: '"Songti SC", "STSong", "SimSun", serif',
    kai: '"Kaiti SC", "STKaiti", "KaiTi", "楷体", serif',
    serif: 'Georgia, "Times New Roman", "Songti SC", serif'
  };
  const FONT_OPTIONS = [['system', '系统黑体'], ['hei', '冬青黑体'], ['song', '宋体'], ['kai', '楷体'], ['serif', '衬线英文']];
  const FONT_WEIGHTS = [['300', '细体'], ['400', '常规'], ['700', '加粗'], ['900', '特粗']];
  const HSL_CHANNELS = [['global', '全图'], ['red', '红'], ['orange', '橙'], ['yellow', '黄'], ['green', '绿'], ['aqua', '青'], ['blue', '蓝'], ['purple', '紫'], ['magenta', '品红']];
  function defaultHslChannels() {
    const out = {};
    HSL_CHANNELS.forEach(x => { if (x[0] !== 'global') out[x[0]] = { h: 0, s: 0, l: 0 }; });
    return out;
  }
  const CURVE_CHANNELS = [['rgb', 'RGB'], ['r', '红'], ['g', '绿'], ['b', '蓝']];
  function defaultCurvePoints() { return [[0, 0], [0.25, 0.25], [0.5, 0.5], [0.75, 0.75], [1, 1]]; }
  function defaultColorCurves() { return { rgb: defaultCurvePoints(), r: defaultCurvePoints(), g: defaultCurvePoints(), b: defaultCurvePoints() }; }
  function ensureColorCurves(c) {
    if (!c.curves || typeof c.curves !== 'object') c.curves = defaultColorCurves();
    ['rgb', 'r', 'g', 'b'].forEach(k => { if (!Array.isArray(c.curves[k]) || c.curves[k].length < 2) c.curves[k] = defaultCurvePoints(); });
    if (!CURVE_CHANNELS.some(x => x[0] === c.curveChannel)) c.curveChannel = 'rgb';
    if (!Array.isArray(c.curvePoints) || c.curvePoints.length < 2) c.curvePoints = c.curves.rgb;
    return c.curves;
  }
  const PREVIEW_MAX = 1200;
  const state = { open: false, activeTab: 'crop', items: [], activeIndex: 0, exporting: false, failed: [], usedNames: {}, previewTimer: 0, logo: null, lastProgress: '', colorOpen: { light: false, hsl: false, curve: false, tint: false, sharpen: false } };

  function studioAdminAllowed() { return Boolean(window.AppState && (AppState.isAdmin || AppState.isAdminPasswordVerified)); }
  function toast(msg) {
    if (typeof window.toast === 'function') { try { window.toast(msg); return; } catch (_) {} }
    const el = document.getElementById('ps-status');
    if (!el) return;
    el.textContent = msg; el.classList.add('is-on');
    clearTimeout(toast._t); toast._t = setTimeout(() => el.classList.remove('is-on'), 2400);
  }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function tick() { return new Promise(r => setTimeout(r, 0)); }
  function activeItem() { return state.items[state.activeIndex] || null; }
  function pad(n) { return String(n).padStart(2, '0'); }
  function timestamp() { const d = new Date(); return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}`; }

  function defaultState() {
    return {
      geo: { rotate: 0, flipX: false, flipY: false, aspect: 'orig', crop: { x: 0, y: 0, w: 1, h: 1 } },
      color: { tint: 'none', tintStrength: 100, exposure: 0, highlights: 0, shadows: 0, temperature: 0, contrast: 0, saturation: 0, brightR: 0, brightG: 0, brightB: 0, hsl: { h: 0, s: 0, l: 0 }, hslChannel: 'global', hslChannels: defaultHslChannels(), curveChannel: 'rgb', curves: defaultColorCurves(), curvePoints: defaultCurvePoints() },
      sharpen: { amount: 0, radius: 1, threshold: 4 },
      censor: { rects: [], tool: 'rect', style: 'mosaic', brushSize: 32, solidColor: '#f1f5f9' },
      wm: { layers: [], active: -1 },
      export:{ format: 'jpg', quality: 0.9, target: 'none', clearPrivacy: false, keepGps: false }
    };
  }
  function cloneState(s) { return JSON.parse(JSON.stringify(s)); }

  // ---------- 几何坐标映射（原图归一化 -> 输出归一化） ----------
  function rotateNorm(u, v, deg) {
    if (deg === 90) return [1 - v, u];
    if (deg === 180) return [1 - u, 1 - v];
    if (deg === 270) return [v, 1 - u];
    return [u, v];
  }
  function invRotateNorm(x, y, deg) {
    if (deg === 90) return [y, 1 - x];
    if (deg === 180) return [1 - x, 1 - y];
    if (deg === 270) return [1 - y, x];
    return [x, y];
  }
  function origToOutput(u, v, geo) {
    let [x, y] = rotateNorm(u, v, geo.rotate || 0);
    if (geo.flipX) x = 1 - x;
    if (geo.flipY) y = 1 - y;
    const c = geo.crop || { x: 0, y: 0, w: 1, h: 1 };
    return [(x - c.x) / c.w, (y - c.y) / c.h];
  }
  function outputToOrig(u, v, geo) {
    const c = geo.crop || { x: 0, y: 0, w: 1, h: 1 };
    let x = u * c.w + c.x, y = v * c.h + c.y;
    if (geo.flipX) x = 1 - x;
    if (geo.flipY) y = 1 - y;
    return invRotateNorm(x, y, geo.rotate || 0);
  }
  function geoDims(item, geo) {
    const rot = (geo && geo.rotate || 0) % 180;
    return rot === 90 ? { w: item.height, h: item.width } : { w: item.width, h: item.height };
  }
  function outputDims(item, s) {
    const d = geoDims(item, s.geo); const c = s.geo.crop;
    return { w: Math.max(1, Math.round(d.w * c.w)), h: Math.max(1, Math.round(d.h * c.h)) };
  }

  // ---------- DOM ----------
  function ensureDom() {
    if (document.getElementById('ps-overlay')) return;
    const el = document.createElement('div');
    el.id = 'ps-overlay'; el.className = 'ps-overlay hidden';
    el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', '现场修图');
    el.innerHTML = `
      <div class="ps-top">
        <button type="button" class="ps-icon-btn" id="ps-close" aria-label="关闭现场修图"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m15 5-7 7 7 7"/></svg></button>
        <div class="ps-title-wrap"><div class="ps-title" id="ps-title">现场修图</div><div class="ps-sub" id="ps-sub">全部在本机处理 · 不上传原图</div></div>
        <div class="ps-tools-row">
          <button type="button" class="ps-icon-mini" id="ps-undo" aria-label="撤销" title="撤销" disabled><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 7 4 12l5 5"/><path d="M4 12h10a6 6 0 0 1 0 12"/></svg></button>
          <button type="button" class="ps-icon-mini" id="ps-redo" aria-label="重做" title="重做" disabled><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m15 7 5 5-5 5"/><path d="M20 12H10a6 6 0 0 0 0 12"/></svg></button>
          <button type="button" class="ps-compare-btn" id="ps-compare" aria-label="按住对比原图">按住对比</button>
        </div>
      </div>
      <div class="ps-strip" id="ps-strip" aria-label="照片列表"></div>
      <div class="ps-stage" id="ps-stage">
        <div class="ps-empty" id="ps-empty">
          <div class="ps-empty-ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m7 15 3-3 2.5 2.5L16 11l3 3"/><circle cx="8" cy="9" r="1.2"/></svg></div>
          <div class="ps-empty-title">选择照片开始修图</div>
          <div class="ps-empty-desc">支持 JPG / PNG / WebP / HEIC，可多选批量处理。<br>照片只在本机解码，不上传云端。</div>
          <label class="ps-primary ps-file-pick" id="ps-pick">选择照片<input type="file" id="ps-file" accept="image/*" multiple class="ps-file-native" aria-label="选择照片" /></label>
        </div>
        <canvas class="ps-canvas ps-hidden" id="ps-canvas"></canvas>
        <div class="ps-draft-box" id="ps-draft"></div>
        <div class="ps-status" id="ps-status" role="status" aria-live="polite"></div>
      </div>
      <div class="ps-bottom">
        <div class="ps-panel" id="ps-panel"></div>
        <div class="ps-tabs" id="ps-tabs" role="tablist" aria-label="修图工具"></div>
      </div>
    `;
    document.body.appendChild(el);
    document.getElementById('ps-close').addEventListener('click', close);
    // 文件选择统一走原生 input 覆盖按钮（不 programmatic click / 不立刻清空 value，兼容安卓 WebView 与系统相册）
    el.addEventListener('change', ev => {
      const inp = ev.target;
      if (!inp || inp.type !== 'file') return;
      const files = Array.from(inp.files || []);
      if (inp.id === 'ps-file' || inp.id === 'ps-file-more') {
        if (!files.length) return;
        addFiles(files).finally(() => { try { inp.value = ''; } catch (_) {} });
      } else if (inp.id === 'ps-logo-file') {
        const f = files[0];
        if (!f) return;
        loadLogo(f).finally(() => { try { inp.value = ''; } catch (_) {} });
      }
    });
    document.getElementById('ps-tabs').addEventListener('click', ev => { const b = ev.target.closest('[data-ps-tab]'); if (!b) return; state.activeTab = b.dataset.psTab; renderAll(); });
    document.getElementById('ps-undo').addEventListener('click', undo);
    document.getElementById('ps-redo').addEventListener('click', redo);
    const cmp = document.getElementById('ps-compare');
    const down = ev => { ev.preventDefault(); if (activeItem()) showCompare(true); };
    const up = () => showCompare(false);
    cmp.addEventListener('pointerdown', down); ['pointerup', 'pointerleave', 'pointercancel'].forEach(n => cmp.addEventListener(n, up));
    window.addEventListener('blur', up); document.addEventListener('visibilitychange', () => { if (document.hidden) up(); });
    const stage = document.getElementById('ps-stage');
    ['dragover', 'drop'].forEach(n => stage.addEventListener(n, ev => {
      ev.preventDefault();
      if (n === 'drop') { const fs = Array.from(ev.dataTransfer && ev.dataTransfer.files || []).filter(f => /^image\//.test(f.type) || /\.(heic|heif)$/i.test(f.name)); if (fs.length) addFiles(fs); }
    }));
    const canvas = document.getElementById('ps-canvas');
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerUp);
    canvas.addEventListener('contextmenu', ev => ev.preventDefault());
    // 桌面鼠标 / 手机触摸拖动水印：若指针捕获失效，由 window 兜底继续追踪
    ['pointermove', 'pointerup', 'pointercancel'].forEach(n => window.addEventListener(n, ev => {
      if (!drag || (drag.kind !== 'wm' && drag.kind !== 'wm-scale')) return;
      if (ev.target === canvas || canvas.contains(ev.target)) return;
      if (n === 'pointermove') onPointerMove(ev); else onPointerUp(ev);
    }, { passive: false }));
  }

  // ---------- 导入 / 解码 / EXIF ----------
  async function decodeBlob(file) {
    const isHeic = /heic|heif/i.test(file.type || '') || /\.(heic|heif)$/i.test(file.name || '');
    try {
      if (typeof createImageBitmap === 'function') return await createImageBitmap(file);
    } catch (e) { if (!isHeic) { /* 回退 Image */ } }
    if (isHeic) {
      const urls = ['./assets/vendor/heic2any.min.js', 'https://registry.npmmirror.com/heic2any/0.0.4/files/dist/heic2any.min.js', 'https://unpkg.zhimg.com/heic2any@0.0.4/dist/heic2any.min.js', 'https://cdn.jsdelivr.net/npm/heic2any@0.0.4/dist/heic2any.min.js'];
      let lib = window.heic2any;
      if (!lib) {
        await new Promise((res, rej) => { let i = 0; const next = () => { if (i >= urls.length) return rej(new Error('HEIC 解码库加载失败')); const s = document.createElement('script'); s.src = urls[i++]; s.async = true; s.onload = () => window.heic2any ? res() : next(); s.onerror = () => { s.remove(); next(); }; document.head.appendChild(s); }; next(); });
        lib = window.heic2any;
      }
      const out = await lib({ blob: file, toType: 'image/jpeg', quality: 0.95, multiple: false });
      if (typeof createImageBitmap === 'function') { try { return await createImageBitmap(out); } catch (_) {} }
      return await loadHtmlImage(URL.createObjectURL(out));
    }
    return await loadHtmlImage(URL.createObjectURL(file));
  }
  function loadHtmlImage(url) {
    return new Promise((res, rej) => { const img = new Image(); img.onload = () => res(img); img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('图片解码失败')); }; img.src = url; });
  }
  async function readJpegExif(item) {
    try {
      if (!/jpe?g/i.test(item.mime) && !/\.jpe?g$/i.test(item.name)) return;
      const buf = await item.file.arrayBuffer();
      const parsed = window.ONER_EXIF ? ONER_EXIF.parseJpeg(new Uint8Array(buf)) : null;
      item.exifFields = parsed && parsed.fields ? parsed.fields : {};
      item.exifGps = parsed && parsed.gps ? parsed.gps : null;
    } catch (_) { item.exifFields = {}; item.exifGps = null; }
  }
  function isImageFile(f) {
    if (!f) return false;
    const type = String(f.type || '').toLowerCase();
    if (type.startsWith('image/')) return true;
    if (type && !type.startsWith('image/')) return false;
    // 部分安卓文件选择器返回空 MIME：名称有图片扩展名或完全无 MIME 时交给解码器判断
    return /\.(jpe?g|png|webp|gif|bmp|heic|heif|avif)$/i.test(f.name || '') || !type;
  }
  async function addFiles(files) {
    const arr = Array.from(files || []).filter(isImageFile);
    if (!arr.length) { toast('请选择有效的图片文件'); return; }
    if (state.items.length + arr.length > 30) toast('单批超过 30 张，建议分批处理');
    for (const file of arr) {
      try {
        const bitmap = await decodeBlob(file);
        const w = bitmap.width || bitmap.naturalWidth || 1, h = bitmap.height || bitmap.naturalHeight || 1;
        const item = { id: `ps-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, file, name: file.name || '未命名图片', mime: file.type || (/\.png$/i.test(file.name) ? 'image/png' : 'image/jpeg'), bitmap, width: w, height: h, state: defaultState(), history: [], historyIndex: -1, historyKey: '', historyTs: 0 };
        await readJpegExif(item);
        historyPush(item, '初始', '', true);
        state.items.push(item);
        state.activeIndex = state.items.length - 1;
        renderAll();
        schedulePreview();
      } catch (err) { toast(`「${file.name || '图片'}」解码失败：${err && err.message ? err.message : '不支持'}${/heic|heif/i.test(file.name || '') ? '（HEIC 库加载失败）' : ''}`); }
      await tick();
    }
  }
  async function loadLogo(file) {
    try {
      const img = await decodeBlob(file);
      state.logo = { img, name: file.name || 'Logo' };
      const item = activeItem(); if (!item) return;
      addWatermarkLayer('logo');
    } catch (err) { toast('Logo 解码失败'); }
  }
  function addWatermarkLayer(type, text) {
    const item = activeItem(); if (!item) return;
    if (item.state.wm.layers.length >= 2) { toast('最多添加 2 层水印'); return; }
    const layer = { id: `wm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, type: type || 'text', text: text || 'ONERLAND', x: 0.5, y: 0.84, scale: 1, rotation: 0, opacity: 0.85, blend: 'source-over', tile: false, gap: 1.4, visible: true, color: '#ffffff', fontFamily: 'system', fontWeight: 700, italic: false, stroke: true, shadow: false, letterSpacing: 0 };
    item.state.wm.layers.push(layer); item.state.wm.active = item.state.wm.layers.length - 1;
    commit(item, '添加水印'); renderPanel(); schedulePreview();
  }

  // ---------- 历史 ----------
  function historyPush(item, label, mergeKey, force) {
    const snap = JSON.stringify(item.state), h = item.history, now = Date.now();
    if (!force && mergeKey && item.historyIndex >= 0) {
      const top = h[item.historyIndex];
      if (top && top.mergeKey === mergeKey && now - top.ts < 600) { top.state = snap; top.ts = now; return; }
    }
    if (item.historyIndex < h.length - 1) h.splice(item.historyIndex + 1);
    h.push({ label: label || '编辑', mergeKey: mergeKey || '', ts: now, state: snap });
    if (h.length > 30) h.shift();
    item.historyIndex = h.length - 1;
    updateHistoryButtons();
  }
  function commit(item, label, mergeKey) { historyPush(item, label, mergeKey); schedulePreview(); updateHistoryButtons(); }
  function updateHistoryButtons() {
    const item = activeItem(); const u = document.getElementById('ps-undo'), r = document.getElementById('ps-redo');
    if (!u || !r) return;
    u.disabled = !item || item.historyIndex <= 0; r.disabled = !item || item.historyIndex >= item.history.length - 1;
  }
  function undo() { const item = activeItem(); if (!item || item.historyIndex <= 0) return; item.historyIndex--; item.state = JSON.parse(item.history[item.historyIndex].state); renderAll(); schedulePreview(); }
  function redo() { const item = activeItem(); if (!item || item.historyIndex >= item.history.length - 1) return; item.historyIndex++; item.state = JSON.parse(item.history[item.historyIndex].state); renderAll(); schedulePreview(); }

  // ---------- 渲染管线 ----------
  function drawOrientedCanvas(item, geo, maxDim) {
    const srcW = item.width, srcH = item.height, deg = ((geo.rotate || 0) % 360 + 360) % 360;
    const swap = deg === 90 || deg === 270, ow = swap ? srcH : srcW, oh = swap ? srcW : srcH;
    const scale = maxDim > 0 ? Math.min(1, maxDim / Math.max(ow, oh)) : 1;
    const cw = Math.max(1, Math.round(ow * scale)), ch = Math.max(1, Math.round(oh * scale));
    const c = document.createElement('canvas'); c.width = cw; c.height = ch;
    const ctx = c.getContext('2d');
    ctx.save();
    if (deg === 90) { ctx.translate(cw, 0); ctx.rotate(Math.PI / 2); }
    else if (deg === 180) { ctx.translate(cw, ch); ctx.rotate(Math.PI); }
    else if (deg === 270) { ctx.translate(0, ch); ctx.rotate(-Math.PI / 2); }
    if (geo.flipX) { ctx.translate(cw, 0); ctx.scale(-1, 1); }
    if (geo.flipY) { ctx.translate(0, ch); ctx.scale(1, -1); }
    const dw = swap ? ch : cw, dh = swap ? cw : ch;
    ctx.drawImage(item.bitmap, 0, 0, dw, dh);
    ctx.restore();
    return c;
  }
  function newCanvas(w, h) { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w || 1)); c.height = Math.max(1, Math.round(h || 1)); return c; }
  function boxBlurRGBA(data, w, h, r) {
    if (r <= 0 || w < 1 || h < 1) return;
    const tmp = new Uint8ClampedArray(data.length); const win = r * 2 + 1;
    function pass(src, dst, horizontal) {
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        let sr = 0, sg = 0, sb = 0;
        for (let k = -r; k <= r; k++) {
          const xx = horizontal ? Math.min(w - 1, Math.max(0, x + k)) : x;
          const yy = horizontal ? y : Math.min(h - 1, Math.max(0, y + k));
          const p = (yy * w + xx) * 4; sr += src[p]; sg += src[p + 1]; sb += src[p + 2];
        }
        const q = (y * w + x) * 4; dst[q] = sr / win; dst[q + 1] = sg / win; dst[q + 2] = sb / win; dst[q + 3] = src[q + 3];
      }
    }
    let a = data, b = tmp;
    for (let n = 0; n < 3; n++) { pass(a, b, true); pass(b, a, false); }
  }
  // 对输出画布上的一个蒙版区域应用马赛克 / 真高斯模糊 / 纯色；蒙版外保持原样
  function applyRegionEffect(ctx, bbox, pathFn, style, color, W, H) {
    const x0 = Math.max(0, Math.floor(bbox.x)), y0 = Math.max(0, Math.floor(bbox.y));
    const x1 = Math.min(W, Math.ceil(bbox.x + bbox.w)), y1 = Math.min(H, Math.ceil(bbox.y + bbox.h));
    if (x1 - x0 < 1 || y1 - y0 < 1) return;
    const pad = style === 'blur' ? Math.max(4, Math.ceil(Math.min(W, H) * 0.015)) : 0;
    const sx = Math.max(0, x0 - pad), sy = Math.max(0, y0 - pad), ex = Math.min(W, x1 + pad), ey = Math.min(H, y1 + pad);
    const cw = ex - sx, ch = ey - sy; if (cw < 1 || ch < 1) return;
    const srcC = newCanvas(cw, ch), sctx = srcC.getContext('2d', { willReadFrequently: true });
    sctx.drawImage(ctx.canvas, sx, sy, cw, ch, 0, 0, cw, ch);
    const effC = newCanvas(cw, ch), ectx = effC.getContext('2d');
    if (style === 'solid') {
      ectx.fillStyle = color || '#f1f5f9'; ectx.fillRect(0, 0, cw, ch);
    } else if (style === 'blur') {
      const br = Math.max(2, Math.round(Math.min(W, H) * 0.012));
      const im = sctx.getImageData(0, 0, cw, ch); boxBlurRGBA(im.data, cw, ch, br); ectx.putImageData(im, 0, 0);
    } else {
      const factor = Math.max(6, Math.round(Math.min(W, H) / 64));
      const sw = Math.max(1, Math.ceil(cw / factor)), sh = Math.max(1, Math.ceil(ch / factor));
      const small = newCanvas(sw, sh), sm = small.getContext('2d'); sm.imageSmoothingEnabled = true; sm.drawImage(srcC, 0, 0, cw, ch, 0, 0, sw, sh);
      ectx.imageSmoothingEnabled = false; ectx.drawImage(small, 0, 0, sw, sh, 0, 0, cw, ch); small.width = 0; small.height = 0;
    }
    const mask = newCanvas(cw, ch), mctx = mask.getContext('2d');
    mctx.save(); mctx.translate(-sx, -sy); mctx.fillStyle = '#fff'; mctx.strokeStyle = '#fff'; pathFn(mctx); mctx.restore();
    ectx.globalCompositeOperation = 'destination-in'; ectx.drawImage(mask, 0, 0); ectx.globalCompositeOperation = 'source-over';
    ctx.drawImage(effC, sx, sy);
    srcC.width = 0; effC.width = 0; mask.width = 0;
  }
  function renderCensor(ctx, item, s, W, H) {
    const rects = s.censor && s.censor.rects || [];
    rects.forEach(rc => {
      const style = rc.style || 'mosaic';
      if (rc.type === 'stroke') {
        const pts = (rc.points || []).map(p => { const q = origToOutput(p[0], p[1], s.geo); return [q[0] * W, q[1] * H]; });
        if (!pts.length) return;
        const widthPx = Math.max(1, (+rc.size || 0.032) * Math.min(W, H));
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        pts.forEach(p => { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); });
        const bbox = { x: x0 - widthPx / 2, y: y0 - widthPx / 2, w: (x1 - x0) + widthPx, h: (y1 - y0) + widthPx };
        const pathFn = c => {
          c.lineWidth = widthPx; c.lineCap = 'round'; c.lineJoin = 'round';
          if (pts.length === 1) { c.beginPath(); c.arc(pts[0][0], pts[0][1], widthPx / 2, 0, Math.PI * 2); c.fill(); return; }
          c.beginPath(); c.moveTo(pts[0][0], pts[0][1]);
          for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]);
          c.stroke();
        };
        applyRegionEffect(ctx, bbox, pathFn, style, rc.color, W, H);
        return;
      }
      const pts = [[rc.x, rc.y], [rc.x + rc.w, rc.y], [rc.x + rc.w, rc.y + rc.h], [rc.x, rc.y + rc.h]].map(p => origToOutput(p[0], p[1], s.geo));
      const xs = pts.map(p => p[0] * W), ys = pts.map(p => p[1] * H);
      const x = Math.max(0, Math.floor(Math.min.apply(null, xs))), y = Math.max(0, Math.floor(Math.min.apply(null, ys)));
      const x2 = Math.min(W, Math.ceil(Math.max.apply(null, xs))), y2 = Math.min(H, Math.ceil(Math.max.apply(null, ys)));
      const rw = x2 - x, rh = y2 - y; if (rw < 1 || rh < 1) return;
      const pathFn = rc.shape === 'circle'
        ? c => { c.beginPath(); c.ellipse(x + rw / 2, y + rh / 2, Math.max(1, rw / 2), Math.max(1, rh / 2), 0, 0, Math.PI * 2); c.fill(); }
        : c => { c.beginPath(); c.rect(x, y, rw, rh); c.fill(); };
      applyRegionEffect(ctx, { x, y, w: rw, h: rh }, pathFn, style, rc.color || (s.censor && s.censor.solidColor) || '#f1f5f9', W, H);
    });
  }
  function fontStack(key) { return FONT_FAMILIES[key] || FONT_FAMILIES.system; }
  function watermarkFont(layer, fs) { return `${layer.italic ? 'italic ' : ''}${Number(layer.fontWeight) || 700} ${fs}px ${fontStack(layer.fontFamily)}`; }
  function measureTextRun(layer, text, fs, spacing) {
    const c = document.createElement('canvas').getContext('2d'); c.font = watermarkFont(layer, fs);
    const str = String(text || ''); const chars = Array.from(str);
    if (spacing <= 0) return c.measureText(str).width;
    let w = 0; chars.forEach(ch => { w += c.measureText(ch).width; }); return w + spacing * Math.max(0, chars.length - 1);
  }
  function drawTextRun(ctx, layer, text, cx, cy, fs, spacing) {
    const str = String(text || ''); if (!str) return;
    const chars = Array.from(str); const strokeOn = layer.stroke !== false;
    const fill = layer.color || '#ffffff';
    if (strokeOn) { ctx.strokeStyle = layer.strokeColor || 'rgba(0,0,0,.55)'; ctx.lineWidth = Math.max(1, fs * 0.08); ctx.lineJoin = 'round'; }
    ctx.fillStyle = fill;
    if (layer.shadow) { ctx.shadowColor = 'rgba(0,0,0,.48)'; ctx.shadowBlur = Math.max(2, fs * 0.18); ctx.shadowOffsetY = Math.max(1, fs * 0.06); } else { ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0; }
    if (spacing <= 0) {
      ctx.textAlign = 'center';
      if (strokeOn) ctx.strokeText(str, cx, cy);
      ctx.fillText(str, cx, cy);
      return;
    }
    ctx.textAlign = 'left';
    const widths = chars.map(ch => ctx.measureText(ch).width);
    const total = widths.reduce((a, b) => a + b, 0) + spacing * Math.max(0, chars.length - 1);
    let x = cx - total / 2;
    chars.forEach((ch, i) => { if (strokeOn) ctx.strokeText(ch, x, cy); ctx.fillText(ch, x, cy); x += widths[i] + spacing; });
  }
  function drawWatermarkText(ctx, layer, px, py, minDim) {
    const fs = Math.max(10, minDim * 0.07 * (layer.scale || 1));
    ctx.font = watermarkFont(layer, fs); ctx.textBaseline = 'middle';
    const str = layer.text || ''; const spacing = Math.max(0, +layer.letterSpacing || 0) * fs;
    if (layer.tile) {
      const tw = measureTextRun(layer, str, fs, spacing);
      const stepX = Math.max(20, tw + fs * (layer.gap || 1.4)), stepY = Math.max(20, fs * 2.6);
      ctx.save(); ctx.rotate((layer.rotation || 0) * Math.PI / 180);
      for (let y = -ctx.canvas.height; y < ctx.canvas.height * 2; y += stepY) for (let x = -ctx.canvas.width; x < ctx.canvas.width * 2; x += stepX) drawTextRun(ctx, layer, str, x, y, fs, spacing);
      ctx.restore();
    } else {
      ctx.save(); ctx.translate(px, py); ctx.rotate((layer.rotation || 0) * Math.PI / 180);
      drawTextRun(ctx, layer, str, 0, 0, fs, spacing); ctx.restore();
    }
  }
  function drawWatermarks(ctx, item, s, W, H) {
    const layers = s.wm && s.wm.layers || [];
    const minDim = Math.min(W, H);
    layers.forEach(layer => {
      if (!layer.visible) return;
      const [u, v] = origToOutput(layer.x == null ? 0.5 : layer.x, layer.y == null ? 0.84 : layer.y, s.geo);
      const px = u * W, py = v * H;
      ctx.save();
      ctx.globalAlpha = clamp(layer.opacity == null ? 0.85 : +layer.opacity, 0, 1);
      ctx.globalCompositeOperation = BLENDS.includes(layer.blend) ? layer.blend : 'source-over';
      if (layer.type === 'logo') {
        if (!state.logo || !state.logo.img) { ctx.restore(); return; }
        const img = state.logo.img, iw = img.width || img.naturalWidth || 1, ih = img.height || img.naturalHeight || 1;
        const dw = minDim * 0.28 * (layer.scale || 1), dh = dw * (ih / iw);
        if (layer.tile) {
          const stepX = dw + minDim * 0.06 * (layer.gap || 1.4), stepY = dh + minDim * 0.06 * (layer.gap || 1.4);
          ctx.save(); ctx.rotate((layer.rotation || 0) * Math.PI / 180);
          for (let y = -ctx.canvas.height; y < ctx.canvas.height * 2; y += stepY) for (let x = -ctx.canvas.width; x < ctx.canvas.width * 2; x += stepX) ctx.drawImage(img, x - dw / 2, y - dh / 2, dw, dh);
          ctx.restore();
        } else {
          ctx.translate(px, py); ctx.rotate((layer.rotation || 0) * Math.PI / 180); ctx.drawImage(img, -dw / 2, -dh / 2, dw, dh);
        }
      } else drawWatermarkText(ctx, layer, px, py, minDim);
      ctx.restore();
    });
  }
  function watermarkBox(item, layer, W, H) {
    const s = item && item.state; if (!s || !layer) return null;
    const [u, v] = origToOutput(layer.x == null ? 0.5 : layer.x, layer.y == null ? 0.84 : layer.y, s.geo);
    const cx = u * W, cy = v * H, minDim = Math.min(W, H), rot = (+layer.rotation || 0) * Math.PI / 180;
    let hw = 0, hh = 0;
    if (layer.type === 'logo') {
      if (!state.logo || !state.logo.img) return null;
      const img = state.logo.img, iw = img.width || img.naturalWidth || 1, ih = img.height || img.naturalHeight || 1;
      const dw = minDim * 0.28 * (layer.scale || 1), dh = dw * (ih / iw); hw = dw / 2; hh = dh / 2;
    } else {
      const fs = Math.max(10, minDim * 0.07 * (layer.scale || 1));
      const spacing = Math.max(0, +layer.letterSpacing || 0) * fs;
      const tw = measureTextRun(layer, layer.text || '', fs, spacing);
      hw = Math.max(tw / 2, fs * 0.5); hh = fs * 0.64;
    }
    return { cx, cy, hw, hh, rot };
  }
  function watermarkLocalPoint(box, px, py) {
    const dx = px - box.cx, dy = py - box.cy, c = Math.cos(box.rot), s = Math.sin(box.rot);
    return [dx * c + dy * s, -dx * s + dy * c];
  }
  function watermarkHandlePoint(box) {
    const c = Math.cos(box.rot), s = Math.sin(box.rot);
    return [box.cx + box.hw * c - box.hh * s, box.cy + box.hw * s + box.hh * c];
  }
  function drawWatermarkOverlay(ctx, item, W, H) {
    if (!item || state.activeTab !== 'watermark') return;
    const layers = item.state.wm.layers || []; const idx = item.state.wm.active;
    if (idx < 0 || idx >= layers.length) return;
    const box = watermarkBox(item, layers[idx], W, H); if (!box) return;
    const r = Math.max(8, Math.min(W, H) * 0.024), lw = Math.max(1.5, Math.min(W, H) * 0.003);
    ctx.save(); ctx.translate(box.cx, box.cy); ctx.rotate(box.rot);
    ctx.setLineDash([Math.max(6, Math.min(W, H) * 0.012), Math.max(4, Math.min(W, H) * 0.008)]);
    ctx.strokeStyle = 'rgba(255,255,255,.95)'; ctx.lineWidth = lw; ctx.shadowColor = 'rgba(0,0,0,.5)'; ctx.shadowBlur = 4;
    ctx.strokeRect(-box.hw, -box.hh, box.hw * 2, box.hh * 2);
    ctx.setLineDash([]); ctx.beginPath(); ctx.arc(box.hw, box.hh, r, 0, Math.PI * 2); ctx.fillStyle = '#20242a'; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = '#fff'; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(box.hw - r * 0.45, box.hh); ctx.lineTo(box.hw + r * 0.45, box.hh); ctx.moveTo(box.hw, box.hh - r * 0.45); ctx.lineTo(box.hw, box.hh + r * 0.45); ctx.stroke();
    ctx.restore();
  }
  function renderPhoto(item, maxDim) {
    const s = item.state;
    const rotated = drawOrientedCanvas(item, s.geo, maxDim > 0 ? Math.max(item.width, item.height) : 0);
    const c = s.geo.crop;
    const sx = Math.round(c.x * rotated.width), sy = Math.round(c.y * rotated.height);
    const sw = Math.max(1, Math.round(c.w * rotated.width)), sh = Math.max(1, Math.round(c.h * rotated.height));
    const scale = maxDim > 0 ? Math.min(1, maxDim / Math.max(sw, sh)) : 1;
    const outW = Math.max(1, Math.round(sw * scale)), outH = Math.max(1, Math.round(sh * scale));
    const canvas = document.createElement('canvas'); canvas.width = outW; canvas.height = outH;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(rotated, sx, sy, sw, sh, 0, 0, outW, outH);
    rotated.width = 0; rotated.height = 0;
    try {
      const img = ctx.getImageData(0, 0, outW, outH);
      ONER_COLOR.applyColorToImageData(img, s.color);
      ctx.putImageData(img, 0, 0);
    } catch (_) {}
    if (s.sharpen && +s.sharpen.amount > 0) ONER_COLOR.applyUSM(canvas, s.sharpen);
    renderCensor(ctx, item, s, outW, outH);
    drawWatermarks(ctx, item, s, outW, outH);
    return { canvas, width: outW, height: outH, sourceW: sw, sourceH: sh };
  }
  function schedulePreview() {
    clearTimeout(state.previewTimer);
    state.previewTimer = setTimeout(renderPreview, 30);
  }
  function renderPreview() {
    const item = activeItem(); const disp = document.getElementById('ps-canvas'), empty = document.getElementById('ps-empty');
    if (!disp || !empty) return;
    if (!item || !item.bitmap) { disp.classList.add('ps-hidden'); empty.classList.remove('ps-hidden'); updateHistoryButtons(); return; }
    empty.classList.add('ps-hidden'); disp.classList.remove('ps-hidden');
    try {
      const r = renderPhoto(item, PREVIEW_MAX);
      disp.width = r.width; disp.height = r.height;
      const ctx = disp.getContext('2d'); ctx.clearRect(0, 0, r.width, r.height); ctx.drawImage(r.canvas, 0, 0);
      drawWatermarkOverlay(ctx, item, r.width, r.height);
      r.canvas.width = 0; r.canvas.height = 0;
    } catch (err) { toast('预览失败：' + (err && err.message ? err.message : '请重试')); }
    updateHistoryButtons();
  }
  function showCompare(on) {
    const item = activeItem(); const disp = document.getElementById('ps-canvas'); if (!item || !disp) return;
    if (on) {
      const w = disp.width, h = disp.height; const ctx = disp.getContext('2d'); ctx.clearRect(0, 0, w, h);
      const scale = Math.min(w / item.width, h / item.height); const dw = item.width * scale, dh = item.height * scale;
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); ctx.drawImage(item.bitmap, (w - dw) / 2, (h - dh) / 2, dw, dh);
    } else renderPreview();
  }

  // ---------- 拖拽交互 ----------
  let drag = null, brushLast = 0;
  function canvasPoint(ev) {
    const c = document.getElementById('ps-canvas'); const r = c.getBoundingClientRect();
    return { u: clamp((ev.clientX - r.left) / Math.max(1, r.width), 0, 1), v: clamp((ev.clientY - r.top) / Math.max(1, r.height), 0, 1), rect: r, cw: c.width, ch: c.height };
  }
  function showDraft(u0, v0, u1, v1) {
    const box = document.getElementById('ps-draft'), c = document.getElementById('ps-canvas'), stage = document.getElementById('ps-stage');
    if (!box || !c) return;
    const cr = c.getBoundingClientRect(), sr = stage.getBoundingClientRect();
    box.style.display = 'block';
    box.style.left = `${cr.left - sr.left + Math.min(u0, u1) * cr.width}px`;
    box.style.top = `${cr.top - sr.top + Math.min(v0, v1) * cr.height}px`;
    box.style.width = `${Math.abs(u1 - u0) * cr.width}px`;
    box.style.height = `${Math.abs(v1 - v0) * cr.height}px`;
  }
  function hideDraft() { const b = document.getElementById('ps-draft'); if (b) b.style.display = 'none'; }
  function onPointerDown(ev) {
    const item = activeItem(); if (!item || state.exporting) return;
    const p = canvasPoint(ev); ev.preventDefault();
    try { ev.currentTarget.setPointerCapture(ev.pointerId); } catch (_) {}
    if (state.activeTab === 'crop') { drag = { kind: 'crop', u0: p.u, v0: p.v, u1: p.u, v1: p.v }; showDraft(p.u, p.v, p.u, p.v); }
    else if (state.activeTab === 'censor') {
      const tool = item.state.censor.tool || 'rect';
      if (tool === 'face') return;
      if (tool === 'brush') { drag = { kind: 'brush', last: Date.now() }; addBrushRect(item, p); return; }
      drag = { kind: 'censor', tool, u0: p.u, v0: p.v, u1: p.u, v1: p.v }; showDraft(p.u, p.v, p.u, p.v);
    } else if (state.activeTab === 'watermark') {
      const layers = item.state.wm.layers || []; if (!layers.length) { toast('先添加一层水印'); return; }
      let idx = item.state.wm.active >= 0 && item.state.wm.active < layers.length ? item.state.wm.active : layers.length - 1;
      let best = 1e9;
      layers.forEach((ly, i) => { const q = origToOutput(ly.x, ly.y, item.state.geo); const d = Math.hypot(q[0] - p.u, q[1] - p.v); if (d < best) { best = d; idx = i; } });
      item.state.wm.active = idx; drag = { kind: 'wm', idx };
      renderPanel();
    }
  }
  function addBrushRect(item, p) {
    const now = Date.now(); if (now - brushLast < 24) return; brushLast = now;
    const r = 0.022; const a = outputToOrig(clamp(p.u - r, 0, 1), clamp(p.v - r, 0, 1), item.state.geo), b = outputToOrig(clamp(p.u + r, 0, 1), clamp(p.v + r, 0, 1), item.state.geo);
    const x = Math.min(a[0], b[0]), y = Math.min(a[1], b[1]), w = Math.max(0.005, Math.abs(b[0] - a[0])), h = Math.max(0.005, Math.abs(b[1] - a[1]));
    item.state.censor.rects.push({ x, y, w, h, style: item.state.censor.style || 'mosaic' });
    schedulePreview();
  }
  function onPointerMove(ev) {
    const item = activeItem(); if (!item || !drag) return;
    const p = canvasPoint(ev);
    if (drag.kind === 'brush') { addBrushRect(item, p); return; }
    ev.preventDefault();
    drag.u1 = p.u; drag.v1 = p.v; drag.cw = p.cw; drag.ch = p.ch;
    if (drag.kind === 'crop' || drag.kind === 'censor') {
      let u0 = drag.u0, v0 = drag.v0, u1 = drag.u1, v1 = drag.v1;
      const tool = drag.tool || '';
      if (drag.kind === 'censor' && (tool === 'solid' || tool === 'avatar')) {
        const sq = Math.min(Math.abs(u1 - u0) * p.cw, Math.abs(v1 - v0) * p.ch);
        u1 = u0 + Math.sign(u1 - u0 || 1) * sq / p.cw; v1 = v0 + Math.sign(v1 - v0 || 1) * sq / p.ch;
      }
      if (drag.kind === 'crop' && item.state.geo.aspect && item.state.geo.aspect !== 'orig' && item.state.geo.aspect !== 'free') {
        const parts = item.state.geo.aspect.split(':').map(Number), ratio = parts[0] / parts[1];
        const du = Math.abs(u1 - u0), dv = Math.max(0.06, Math.abs(v1 - v0)); const duFix = clamp(ratio * dv * p.ch / p.cw, 0.02, 1);
        u1 = u0 + Math.sign(u1 - u0 || 1) * duFix;
      }
      showDraft(u0, v0, u1, v1);
    } else if (drag.kind === 'wm') {
      const ly = item.state.wm.layers[drag.idx]; if (!ly) return;
      const [ox, oy] = outputToOrig(p.u, p.v, item.state.geo); ly.x = clamp(ox, -0.2, 1.2); ly.y = clamp(oy, -0.2, 1.2);
      schedulePreview();
    }
  }
  function sampleBorderColor(p, item) {
    const c = document.getElementById('ps-canvas'); if (!c) return (item && item.state.censor.solidColor) || '#f1f5f9';
    try {
      const ctx = c.getContext('2d'); const cw = c.width, ch = c.height;
      const x = Math.round(Math.min(p.u0, p.u1) * cw), y = Math.round(Math.min(p.v0, p.v1) * ch);
      const w = Math.max(1, Math.round(Math.abs(p.u1 - p.u0) * cw)), h = Math.max(1, Math.round(Math.abs(p.v1 - p.v0) * ch));
      const pts = [];
      for (let i = 1; i <= 5; i++) {
        const fx = i / 6;
        pts.push([x + w * fx, Math.max(0, y - 2)], [x + w * fx, Math.min(ch - 1, y + h + 2)]);
        pts.push([Math.max(0, x - 2), y + h * fx], [Math.min(cw - 1, x + w + 2), y + h * fx]);
      }
      let r = 0, g = 0, b = 0, n = 0;
      pts.forEach(pt => {
        const px = Math.min(cw - 1, Math.max(0, Math.floor(pt[0]))), py = Math.min(ch - 1, Math.max(0, Math.floor(pt[1])));
        const d = ctx.getImageData(px, py, 1, 1).data; if (d[3] > 0) { r += d[0]; g += d[1]; b += d[2]; n++; }
      });
      if (!n) return (item && item.state.censor.solidColor) || '#f1f5f9';
      return `rgb(${Math.round(r / n)},${Math.round(g / n)},${Math.round(b / n)})`;
    } catch (_) { return (item && item.state.censor.solidColor) || '#f1f5f9'; }
  }
  function onPointerDown(ev) {
    const item = activeItem(); if (!item || state.exporting) return;
    const p = canvasPoint(ev); ev.preventDefault();
    try { ev.currentTarget.setPointerCapture(ev.pointerId); } catch (_) {}
    const geo = item.state.geo;
    if (state.activeTab === 'crop') { drag = { kind: 'crop', u0: p.u, v0: p.v, u1: p.u, v1: p.v }; showDraft(p.u, p.v, p.u, p.v); }
    else if (state.activeTab === 'censor') {
      const tool = item.state.censor.tool || 'rect';
      if (tool === 'face') return;
      if (tool === 'brush') {
        const q = outputToOrig(p.u, p.v, geo);
        const rec = { type: 'stroke', points: [[q[0], q[1]]], size: clamp((+item.state.censor.brushSize || 32) / 1000, 0.004, 0.12), style: item.state.censor.style || 'mosaic', color: item.state.censor.solidColor || '#f1f5f9' };
        item.state.censor.rects.push(rec); drag = { kind: 'brush', record: rec }; schedulePreview(); return;
      }
      if (tool === 'avatar') {
        const q = outputToOrig(p.u, p.v, geo);
        drag = { kind: 'avatar', center: [q[0], q[1]], cu: p.u, cv: p.v, cw: p.cw, ch: p.ch, r: 0 };
        return;
      }
      drag = { kind: 'censor', tool, u0: p.u, v0: p.v, u1: p.u, v1: p.v }; showDraft(p.u, p.v, p.u, p.v);
    } else if (state.activeTab === 'watermark') {
      const layers = item.state.wm.layers || []; if (!layers.length) { toast('先添加一层水印'); return; }
      const c = document.getElementById('ps-canvas'); const cw = Math.max(1, c.width), ch = Math.max(1, c.height);
      const px = p.u * cw, py = p.v * ch; const tol = Math.max(14, Math.min(cw, ch) * 0.045);
      let activeIdx = item.state.wm.active >= 0 && item.state.wm.active < layers.length ? item.state.wm.active : layers.length - 1;
      const aBox = watermarkBox(item, layers[activeIdx], cw, ch);
      if (aBox) {
        const hp = watermarkHandlePoint(aBox);
        if (Math.hypot(px - hp[0], py - hp[1]) <= tol) {
          item.state.wm.active = activeIdx;
          drag = { kind: 'wm-scale', idx: activeIdx, startScale: +layers[activeIdx].scale || 1, center: [aBox.cx, aBox.cy], startDist: Math.max(1, Math.hypot(px - aBox.cx, py - aBox.cy)) };
          return;
        }
      }
      let picked = -1;
      for (let i = layers.length - 1; i >= 0; i--) {
        const box = watermarkBox(item, layers[i], cw, ch); if (!box) continue;
        const lp = watermarkLocalPoint(box, px, py);
        if (Math.abs(lp[0]) <= box.hw + tol * 0.6 && Math.abs(lp[1]) <= box.hh + tol * 0.6) { picked = i; break; }
      }
      if (picked < 0) {
        let best = 1e9;
        layers.forEach((ly, i) => { const q = origToOutput(ly.x, ly.y, geo); const d = Math.hypot(q[0] - p.u, q[1] - p.v); if (d < best) { best = d; picked = i; } });
      }
      if (picked < 0 || !layers[picked]) return;
      item.state.wm.active = picked;
      const box = watermarkBox(item, layers[picked], cw, ch);
      const off = box ? [(box.cx - px) / cw, (box.cy - py) / ch] : [0, 0];
      drag = { kind: 'wm', idx: picked, offU: off[0], offV: off[1] };
      schedulePreview();
    }
  }
  function onPointerMove(ev) {
    const item = activeItem(); if (!item || !drag) return;
    const p = canvasPoint(ev); const geo = item.state.geo;
    if (drag.kind === 'brush') {
      const q = outputToOrig(p.u, p.v, geo); const pts = drag.record.points; const last = pts[pts.length - 1];
      const lo = origToOutput(last[0], last[1], geo);
      if (Math.hypot(lo[0] - p.u, lo[1] - p.v) > 0.0025) { pts.push([q[0], q[1]]); schedulePreview(); }
      return;
    }
    if (drag.kind === 'avatar') {
      const minD = Math.max(1, Math.min(p.cw, p.ch));
      drag.r = clamp(Math.hypot((p.u - drag.cu) * p.cw, (p.v - drag.cv) * p.ch) / minD, 0.025, 0.7);
      const rx = drag.r * minD / Math.max(1, p.cw), ry = drag.r * minD / Math.max(1, p.ch);
      showDraft(drag.cu - rx, drag.cv - ry, drag.cu + rx, drag.cv + ry);
      return;
    }
    if (drag.kind === 'wm-scale') {
      const c = document.getElementById('ps-canvas'); const px = p.u * c.width, py = p.v * c.height;
      const ly = item.state.wm.layers[drag.idx]; if (!ly) return;
      const dist = Math.hypot(px - drag.center[0], py - drag.center[1]);
      ly.scale = clamp(drag.startScale * (dist / Math.max(1, drag.startDist)), 0.2, 5);
      ev.preventDefault(); schedulePreview(); return;
    }
    if (drag.kind === 'wm') {
      const ly = item.state.wm.layers[drag.idx]; if (!ly) return;
      ev.preventDefault();
      const [ox, oy] = outputToOrig(clamp(p.u + drag.offU, -0.25, 1.25), clamp(p.v + drag.offV, -0.25, 1.25), geo);
      ly.x = clamp(ox, -0.25, 1.25); ly.y = clamp(oy, -0.25, 1.25);
      schedulePreview(); return;
    }
    if (!drag.u0 && drag.u0 !== 0) return;
    drag.u1 = p.u; drag.v1 = p.v; drag.cw = p.cw; drag.ch = p.ch;
    ev.preventDefault();
    if (drag.kind === 'censor' || drag.kind === 'crop') {
      let u0 = drag.u0, v0 = drag.v0, u1 = drag.u1, v1 = drag.v1;
      if (drag.kind === 'crop' && item.state.geo.aspect && item.state.geo.aspect !== 'orig' && item.state.geo.aspect !== 'free') {
        const parts = item.state.geo.aspect.split(':').map(Number), ratio = parts[0] / parts[1];
        const dv = Math.max(0.06, Math.abs(v1 - v0)); const duFix = clamp(ratio * dv * p.ch / p.cw, 0.02, 1);
        u1 = u0 + Math.sign(u1 - u0 || 1) * duFix;
      }
      showDraft(u0, v0, u1, v1);
    }
  }
  function onPointerUp(ev) {
    const item = activeItem(); if (!item || !drag) return;
    const d = drag; drag = null; hideDraft();
    if (d.kind === 'brush') { commit(item, '涂抹打码'); renderPanel(); return; }
    if (d.kind === 'wm') { commit(item, '移动水印'); renderPanel(); schedulePreview(); return; }
    if (d.kind === 'wm-scale') { commit(item, '缩放水印'); renderPanel(); schedulePreview(); return; }
    if (d.kind === 'avatar') {
      const r = d.r || 0.07; const cw = d.cw || 800, ch = d.ch || 600, minD = Math.min(cw, ch);
      const rx = r * minD / cw, ry = r * minD / ch;
      const a = outputToOrig(clamp(d.cu - rx, 0, 1), clamp(d.cv - ry, 0, 1), item.state.geo), b = outputToOrig(clamp(d.cu + rx, 0, 1), clamp(d.cv + ry, 0, 1), item.state.geo);
      const x = clamp(Math.min(a[0], b[0]), 0, 1), y = clamp(Math.min(a[1], b[1]), 0, 1);
      const w = clamp(Math.abs(b[0] - a[0]), 0.01, 1 - x), h = clamp(Math.abs(b[1] - a[1]), 0.01, 1 - y);
      const style = item.state.censor.style || 'mosaic';
      const rc = { x, y, w, h, shape: 'circle', style };
      if (style === 'solid') rc.color = item.state.censor.solidColor || '#f1f5f9';
      item.state.censor.rects.push(rc); commit(item, '头像快遮'); renderPanel(); schedulePreview(); return;
    }
    if (!d.u0 && d.u0 !== 0) return;
    const u0 = Math.min(d.u0, d.u1), u1 = Math.max(d.u0, d.u1), v0 = Math.min(d.v0, d.v1), v1 = Math.max(d.v0, d.v1);
    if (u1 - u0 < 0.012 || v1 - v0 < 0.012) return;
    if (d.kind === 'censor') {
      const a = outputToOrig(u0, v0, item.state.geo), b = outputToOrig(u1, v1, item.state.geo);
      const x = clamp(Math.min(a[0], b[0]), 0, 1), y = clamp(Math.min(a[1], b[1]), 0, 1);
      const w = clamp(Math.max(Math.abs(b[0] - a[0]), 0.006), 0.006, 1 - x), h = clamp(Math.max(Math.abs(b[1] - a[1]), 0.006), 0.006, 1 - y);
      const isSample = d.tool === 'solid';
      const style = isSample ? 'solid' : (item.state.censor.style || 'mosaic');
      const rc = { x, y, w, h, style };
      if (isSample) { rc.color = sampleBorderColor({ u0: u0, v0: v0, u1: u1, v1: v1 }, item); rc.sampled = true; }
      else if (style === 'solid') rc.color = item.state.censor.solidColor || '#f1f5f9';
      item.state.censor.rects.push(rc); commit(item, isSample ? '吸色盖字' : '添加打码'); renderPanel(); schedulePreview(); return;
    }
    if (d.kind === 'crop') {
      const g = item.state.geo;
      let du = u1 - u0, dv = v1 - v0;
      if (g.aspect && g.aspect !== 'orig' && g.aspect !== 'free') {
        const parts = g.aspect.split(':').map(Number), ratio = parts[0] / parts[1]; const cw = d.cw || 800, ch = d.ch || 600;
        du = clamp(ratio * dv * ch / cw, 0.05, 1); if (du > 1) { dv = du * cw / (ratio * ch); du = 1; }
        const cu = (u0 + u1) / 2, cv = (v0 + v1) / 2; u0 = clamp(cu - du / 2, 0, 1 - du); v0 = clamp(cv - dv / 2, 0, 1 - dv); u1 = u0 + du; v1 = v0 + dv;
      }
      du = Math.max(0.05, u1 - u0); dv = Math.max(0.05, v1 - v0);
      const old = g.crop;
      g.crop = { x: clamp(old.x + u0 * old.w, 0, 1), y: clamp(old.y + v0 * old.h, 0, 1), w: clamp(du * old.w, 0.05, 1), h: clamp(dv * old.h, 0.05, 1) };
      commit(item, '自由裁切'); renderPanel(); return;
    }
  }
  function applyAspect(item, key) {
    const g = item.state.geo;
    if (key === 'orig' || key === 'free') { g.crop = { x: 0, y: 0, w: 1, h: 1 }; g.aspect = key; }
    else {
      const parts = key.split(':').map(Number), ratio = parts[0] / parts[1];
      const d = geoDims(item, g); const srcRatio = d.w / d.h;
      let w = 1, h = 1;
      if (srcRatio > ratio) w = ratio / srcRatio; else h = srcRatio / ratio;
      w = clamp(w, 0.05, 1); h = clamp(h, 0.05, 1);
      g.crop = { x: (1 - w) / 2, y: (1 - h) / 2, w, h }; g.aspect = key;
    }
    commit(item, '比例 ' + key); renderPanel(); renderPreview();
  }
  function resetGeo(item) { item.state.geo = { rotate: 0, flipX: false, flipY: false, aspect: 'orig', crop: { x: 0, y: 0, w: 1, h: 1 } }; commit(item, '重置几何'); renderPanel(); renderPreview(); }

  // ---------- 人脸检测 ----------
  function withTimeout(p, ms) { return Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]); }
  async function runFaceDetect() {
    const item = activeItem(); if (!item) return;
    try {
      toast('正在本机识别人脸…');
      let faceapi = window.faceapi;
      if (!faceapi) {
        const local = './assets/vendor/face-api.js';
        const cdns = window.ONER_LIB ? ONER_LIB.buildUrls('@vladmandic/face-api', '1.7.15', 'dist/face-api.js') : [];
        faceapi = await withTimeout(loadScriptList([local].concat(cdns), 'faceapi'), 8000);
      }
      if (!faceapi) throw new Error('detector unavailable');
      await withTimeout(faceapi.nets.tinyFaceDetector.loadFromUri('./assets/vendor/face-api-model'), 8000);
      const preview = renderPhoto(item, 800);
      const dets = await withTimeout(faceapi.detectAllFaces(preview.canvas, new faceapi.TinyFaceDetectorOptions({ inputSize: 416, scoreThreshold: 0.4 })), 8000);
      const W = preview.width, H = preview.height; let added = 0;
      dets.forEach(det => {
        const b = det.box || det; const x0 = b.x / W, y0 = b.y / H, x1 = (b.x + b.width) / W, y1 = (b.y + b.height) / H;
        const c1 = outputToOrig(clamp(x0, 0, 1), clamp(y0, 0, 1), item.state.geo), c2 = outputToOrig(clamp(x1, 0, 1), clamp(y1, 0, 1), item.state.geo);
        const x = clamp(Math.min(c1[0], c2[0]), 0, 1), y = clamp(Math.min(c1[1], c2[1]), 0, 1), w = clamp(Math.abs(c2[0] - c1[0]), 0.006, 1 - x), h = clamp(Math.abs(c2[1] - c1[1]), 0.006, 1 - y);
        const fstyle = item.state.censor.style || 'mosaic';
        const frec = { x, y, w, h, style: fstyle, source: 'face' };
        if (fstyle === 'solid') frec.color = item.state.censor.solidColor || '#f1f5f9';
        item.state.censor.rects.push(frec); added++;
      });
      preview.canvas.width = 0; preview.canvas.height = 0;
      if (added) { commit(item, '人脸检测打码'); renderPanel(); } else toast('未检测到人脸，可手动框选或涂抹');
    } catch (err) { toast('人脸检测不可用，请手动框选或涂抹'); }
  }
  function loadScriptList(urls, globalName, timeout) {
    return new Promise((resolve, reject) => {
      if (globalName && window[globalName]) return resolve(window[globalName]);
      let idx = 0; const seen = new Set();
      function next() {
        while (idx < urls.length && seen.has(urls[idx])) idx++;
        if (idx >= urls.length) return reject(new Error('load failed'));
        const url = urls[idx++]; seen.add(url);
        const s = document.createElement('script'); s.src = url; s.async = true; let done = false;
        const timer = setTimeout(() => { if (done) return; done = true; s.remove(); next(); }, timeout || 8000);
        s.onload = () => { if (done) return; done = true; clearTimeout(timer); if (globalName && !window[globalName]) { s.remove(); return next(); } resolve(globalName ? window[globalName] : true); };
        s.onerror = () => { if (done) return; done = true; clearTimeout(timer); s.remove(); next(); };
        document.head.appendChild(s);
      }
      next();
    });
  }

  // ---------- 导出 ----------
  function canvasToBlob(canvas, type, quality) { return new Promise((resolve, reject) => { try { canvas.toBlob(b => b ? resolve(b) : reject(new Error('toBlob 返回空')), type, quality); } catch (e) { reject(e); } }); }
  function applyExifToJpeg(bytes, item, s, w, h) {
    if (!window.ONER_EXIF) return bytes;
    if (s.export.clearPrivacy) return ONER_EXIF.stripJpeg(bytes);
    const fields = item.exifFields || {};
    const includeGps = Boolean(item.exifGps && s.export.keepGps);
    return ONER_EXIF.buildJpegWithExif(bytes, { fields, gps: includeGps ? item.exifGps : null, includeGps, width: w, height: h });
  }
  async function encodeAtQuality(item, canvas, stateSnap, format, q, w, h) {
    const type = format === 'png' ? 'image/png' : format === 'webp' ? 'image/webp' : 'image/jpeg';
    let blob = await canvasToBlob(canvas, type, format === 'png' ? undefined : q);
    if (format === 'webp' && blob.type && blob.type !== 'image/webp') { blob = await canvasToBlob(canvas, 'image/jpeg', q); format = 'jpg'; }
    if (format === 'jpg') {
      try { const bytes = new Uint8Array(await blob.arrayBuffer()); const out = applyExifToJpeg(bytes, item, stateSnap, w, h); blob = new Blob([out], { type: 'image/jpeg' }); } catch (_) {}
    }
    return { blob, format };
  }
  async function exportItem(item, opts) {
    const s = cloneState(item.state);
    if (item.exifReady) await item.exifReady; else await readJpegExif(item);
    const dims = outputDims(item, s); const maxOut = Math.max(dims.w, dims.h);
    const exp = s.export || {}; const format = exp.format || 'jpg';
    const target = exp.target && exp.target !== 'none' ? Number(exp.target) * 1024 : 0;
    let canvas = null, r = null, downscaledByLimit = false, usedDim = maxOut;
    for (let attempt = 0; attempt <= 4; attempt++) {
      const cap = Math.max(200, Math.round(maxOut * Math.pow(0.8, attempt)));
      try {
        r = renderPhoto(item, cap >= maxOut ? 0 : cap);
        canvas = r.canvas; usedDim = Math.max(canvas.width, canvas.height);
        if (usedDim < maxOut) downscaledByLimit = true;
        const probe = await encodeAtQuality(item, canvas, s, format, format === 'png' ? undefined : (exp.quality || 0.9), canvas.width, canvas.height);
        if (probe.blob && probe.blob.size > 0) break;
        throw new Error('导出空文件');
      } catch (err) {
        if (canvas) { canvas.width = 0; canvas.height = 0; canvas = null; }
        if (attempt === 4) throw err;
        downscaledByLimit = true;
      }
    }
    let { blob, format: outFormat } = await encodeAtQuality(item, canvas, s, format, format === 'png' ? undefined : (exp.quality || 0.9), canvas.width, canvas.height);
    let exceededTarget = false;
    if (target) {
      if (outFormat === 'png') {
        let round = 0;
        while (blob.size > target && round < 3) { round++; const nextCanvas = scaleCanvas(canvas, 0.85); canvas.width = 0; canvas.height = 0; canvas = nextCanvas; downscaledByLimit = true; blob = (await encodeAtQuality(item, canvas, s, outFormat, undefined, canvas.width, canvas.height)).blob; }
        if (blob.size > target) exceededTarget = true;
      } else if (blob.size > target) {
        let best = blob, round = 0;
        let lo = 0.35, hi = 0.95;
        for (let i = 0; i < 8; i++) {
          const mid = (lo + hi) / 2; const cand = await encodeAtQuality(item, canvas, s, outFormat, mid, canvas.width, canvas.height);
          if (cand.blob.size <= target) { best = cand.blob; lo = mid; } else hi = mid;
        }
        blob = best;
        while (blob.size > target && round < 3) {
          round++; const nextCanvas = scaleCanvas(canvas, 0.85); canvas.width = 0; canvas.height = 0; canvas = nextCanvas; downscaledByLimit = true;
          const cand = await encodeAtQuality(item, canvas, s, outFormat, 0.35, canvas.width, canvas.height); blob = cand.blob;
          if (blob.size <= target) break;
        }
        if (blob.size > target) exceededTarget = true;
      }
    }
    const W = canvas.width, H = canvas.height; canvas.width = 0; canvas.height = 0;
    const ext = outFormat === 'png' ? 'png' : outFormat === 'webp' ? 'webp' : 'jpg';
    const name = makeName(item, ext);
    return { blob, name, ext, width: W, height: H, downscaledByLimit, exceededTarget, originalWidth: dims.w, originalHeight: dims.h };
  }
  function scaleCanvas(src, ratio) {
    const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(src.width * ratio)); c.height = Math.max(1, Math.round(src.height * ratio));
    const ctx = c.getContext('2d'); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'; ctx.drawImage(src, 0, 0, c.width, c.height); return c;
  }
  function makeName(item, ext) {
    const base = (item.name || 'image').replace(/\.[^.]+$/, '').replace(/[\\/:*?"<>|]/g, '_') || 'image';
    const root = `${base}_oner_${timestamp()}`;
    const key = k => state.usedNames[k] || 0;
    let name = `${root}.${ext}`;
    if (key(name)) { const n = key(`${root}.${ext}`); name = `${root}_${n}.${ext}`; }
    state.usedNames[name] = (state.usedNames[name] || 0) + 1; state.usedNames[`${root}.${ext}`] = key(`${root}.${ext}`) + 1;
    return name;
  }
  function downloadBlob(blob, name) {
    const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }
  function setProgress(text) { state.lastProgress = text || ''; const el = document.getElementById('ps-progress'); if (el) el.textContent = state.lastProgress; }
  async function loadJSZip() {
    if (window.JSZip) return window.JSZip;
    const urls = ['./assets/vendor/jszip.min.js', 'https://registry.npmmirror.com/jszip/3.10.1/files/dist/jszip.min.js', 'https://unpkg.zhimg.com/jszip@3.10.1/dist/jszip.min.js', 'https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js'];
    const JSZip = await loadScriptList(urls, 'JSZip', 8000);
    return JSZip || window.JSZip;
  }
  async function exportCurrent() {
    const item = activeItem(); if (!item || state.exporting) return;
    state.exporting = true;
    try { toast('正在导出…'); const res = await exportItem(item); downloadBlob(res.blob, res.name); toast(`已导出 ${res.name}`); }
    catch (err) { toast('导出失败：' + (err && err.message ? err.message : '请重试')); }
    finally { state.exporting = false; }
  }
  async function exportAll() {
    if (!state.items.length || state.exporting) return;
    state.exporting = true; state.failed = [];
    const total = state.items.length; const doneBlobs = []; let zip = null;
    try {
      setProgress(`已完成 0 / ${total}`);
      try { const JSZip = await loadJSZip(); if (JSZip) zip = new JSZip(); } catch (_) { zip = null; }
      for (let i = 0; i < total; i++) {
        const item = state.items[i];
        try {
          const res = await exportItem(item); doneBlobs.push(res);
          if (zip) zip.file(res.name, res.blob);
          setProgress(`已完成 ${i + 1} / ${total}`);
        } catch (err) { state.failed.push({ item, error: err && err.message ? err.message : '失败' }); setProgress(`已完成 ${i + 1} / ${total} · 失败 ${state.failed.length}`); }
        await tick();
      }
      if (zip && doneBlobs.length) {
        try { const zblob = await zip.generateAsync({ type: 'blob' }); downloadBlob(zblob, `onerland_studio_${timestamp()}.zip`); setProgress(`已完成 ${total} / ${total} · ZIP 已生成${state.failed.length ? `，失败 ${state.failed.length} 张可重试` : ''}`); }
        catch (zipErr) {
          toast('打包失败，已改为逐张保存');
          for (let i = 0; i < doneBlobs.length; i++) { downloadBlob(doneBlobs[i].blob, doneBlobs[i].name); await new Promise(r => setTimeout(r, 350)); }
          setProgress(`已完成 ${total} / ${total} · 已逐张保存`);
        }
      } else if (doneBlobs.length) {
        toast('打包组件不可用，已改为逐张保存');
        for (let i = 0; i < doneBlobs.length; i++) { downloadBlob(doneBlobs[i].blob, doneBlobs[i].name); await new Promise(r => setTimeout(r, 350)); }
        setProgress(`已完成 ${total} / ${total} · 已逐张保存`);
      }
      if (state.failed.length) toast(`${state.failed.length} 张失败，已保留失败项可重试`);
      renderPanel();
    } finally { state.exporting = false; renderPanel(); }
  }
  async function retryFailed() {
    if (!state.failed.length || state.exporting) return;
    state.exporting = true; const remain = [];
    try {
      for (const row of state.failed) {
        try { const res = await exportItem(row.item); downloadBlob(res.blob, res.name); await new Promise(r => setTimeout(r, 350)); }
        catch (err) { remain.push(row); }
      }
      state.failed = remain; toast(remain.length ? `仍有 ${remain.length} 张失败` : '失败项已重试完成');
    } finally { state.exporting = false; renderPanel(); }
  }

  // ---------- 面板渲染 ----------
  function slider(label, field, min, max, step, val, unit) {
    return `<label class="ps-slider-row"><span>${label}</span><input type="range" min="${min}" max="${max}" step="${step}" value="${val}" data-ps-field="${field}" data-ps-unit="${unit || ''}" /><span class="ps-slider-val" data-ps-val="${field}">${val}${unit || ''}</span></label>`;
  }
  function buildCurveSvgPath(points) {
    try {
      const lut = ONER_COLOR.buildCurveLut(points || [[0, 0], [1, 1]]); let d = '';
      for (let i = 0; i <= 40; i++) { const x = i / 40; const px = Math.round(x * 240), py = (140 - (lut[Math.round(x * 255)] / 255) * 140).toFixed(1); d += `${i ? 'L' : 'M'}${px} ${py} `; }
      return d.trim();
    } catch (_) { return 'M0 140 L240 0'; }
  }
  function syncCurveSvg(svg, points) {
    if (!svg) return;
    const path = svg.querySelector('#ps-curve-path'); if (path) path.setAttribute('d', buildCurveSvgPath(points));
    svg.querySelectorAll('[data-curve-idx]').forEach(circle => {
      const i = Number(circle.dataset.curveIdx), p = points[i]; if (!p) return;
      circle.setAttribute('cx', (clamp(+p[0] || 0, 0, 1) * 240).toFixed(1));
      circle.setAttribute('cy', ((1 - clamp(+p[1] || 0, 0, 1)) * 140).toFixed(1));
    });
  }
  function renderPanel() {
    const panel = document.getElementById('ps-panel'); if (!panel) return;
    const def = TABS.find(t => t.key === state.activeTab) || TABS[0];
    const item = activeItem(); const s = item ? item.state : null;
    const guard = item ? '' : '<div class="ps-placeholder">先选择照片，再使用本页工具。</div>';
    let body = '';
    if (!s) body = '';
    else if (state.activeTab === 'crop') {
      const aspects = [['orig', '原图'], ['free', '自由'], ['1:1', '1:1'], ['3:4', '3:4'], ['4:3', '4:3'], ['9:16', '9:16'], ['16:9', '16:9']];
      body = `<div class="ps-row">${aspects.map(a => `<button type="button" class="ps-chip${s.geo.aspect === a[0] ? ' is-on' : ''}" data-ps-aspect="${a[0]}">${a[1]}</button>`).join('')}</div>
        <div class="ps-row">${[['-90', '左转 90°'], ['90', '右转 90°']].map(a => `<button type="button" class="ps-chip" data-ps-rotate="${a[0]}">${a[1]}</button>`).join('')}<button type="button" class="ps-chip${s.geo.flipX ? ' is-on' : ''}" data-ps-flip="x">水平翻转</button><button type="button" class="ps-chip${s.geo.flipY ? ' is-on' : ''}" data-ps-flip="y">垂直翻转</button><button type="button" class="ps-chip" data-ps-reset-geo="1">居中重置</button><button type="button" class="ps-chip" data-ps-apply-all="geo">应用到全部</button></div>
        <div class="ps-hint">${s.geo.aspect === 'orig' || s.geo.aspect === 'free' ? '在画布上拖拽可自由裁切；' : `已锁定 ${s.geo.aspect}，在画布上拖拽可移动裁切范围；`}旋转/翻转后打码与水印按原图坐标自动重映射。</div>`;
    } else if (state.activeTab === 'color') {
      const tints = [['none', '原色'], ['deyelllow', '中性去黄'], ['depurple', '减紫'], ['deblue', '减蓝'], ['stagewhite', '舞台暖白']];
      const chKey = s.color.hslChannel || 'global';
      const chObj = chKey === 'global' ? s.color.hsl : ((s.color.hslChannels || {})[chKey] || { h: 0, s: 0, l: 0 });
      const chLabel = (HSL_CHANNELS.find(x => x[0] === chKey) || ['', '全图'])[1];
      const curves = ensureColorCurves(s.color);
      const curveCh = s.color.curveChannel || 'rgb';
      const curvePts = curves[curveCh] || defaultCurvePoints();
      const colorOpen = state.colorOpen || (state.colorOpen = { light: false, hsl: false, curve: false, tint: false, sharpen: false });
      if (colorOpen.sharpen == null) colorOpen.sharpen = false;
      const dots = curvePts.map((p, i) => `<circle data-curve-idx="${i}" cx="${(clamp(+p[0] || 0, 0, 1) * 240).toFixed(1)}" cy="${((1 - clamp(+p[1] || 0, 0, 1)) * 140).toFixed(1)}" r="${i === 0 || i === curvePts.length - 1 ? '6' : '7'}" fill="${i === 0 || i === curvePts.length - 1 ? '#6b7078' : '#20242a'}" stroke="#fff" stroke-width="2" vector-effect="non-scaling-stroke"/>`).join('');
      body = `<div class="ps-sect ps-sect-denoise">
          <div class="ps-sect-head"><span>去杂色</span><span class="ps-sect-head-right"><span class="ps-sect-tag">置顶常开</span></span></div>
          <div class="ps-sect-body">
            <div class="ps-row">${tints.map(t => `<button type="button" class="ps-chip${s.color.tint === t[0] ? ' is-on' : ''}" data-ps-tint="${t[0]}">${t[1]}</button>`).join('')}</div>
            ${slider('强度', 'tintStrength', 0, 100, 1, s.color.tintStrength, '')}
          </div>
        </div>
        <div class="ps-sect${colorOpen.light ? ' is-open' : ''}">
          <div class="ps-sect-head is-toggle" data-ps-sect-toggle="light" role="button" tabindex="0" aria-expanded="${colorOpen.light ? 'true' : 'false'}"><span>光效与色彩</span><span class="ps-sect-head-right"><span class="ps-sect-arrow">${colorOpen.light ? '收起 ▾' : '展开 ▸'}</span></span></div>
          ${colorOpen.light ? `<div class="ps-sect-body">
            ${slider('饱和度', 'saturation', -100, 100, 1, s.color.saturation || 0, '')}
            ${slider('对比度', 'contrast', -100, 100, 1, s.color.contrast || 0, '')}
            ${slider('色温', 'temperature', -100, 100, 1, s.color.temperature || 0, '')}
            ${slider('曝光', 'exposure', -2, 2, 0.05, s.color.exposure, '')}
            ${slider('高光', 'highlights', -100, 100, 1, s.color.highlights, '')}
            ${slider('阴影', 'shadows', -100, 100, 1, s.color.shadows, '')}
            <div class="ps-subhead">亮度 · 红 / 绿 / 蓝独立可调</div>
            ${slider('红亮度', 'brightR', -100, 100, 1, s.color.brightR || 0, '')}
            ${slider('绿亮度', 'brightG', -100, 100, 1, s.color.brightG || 0, '')}
            ${slider('蓝亮度', 'brightB', -100, 100, 1, s.color.brightB || 0, '')}
          </div>` : ''}
        </div>
        <div class="ps-sect${colorOpen.hsl ? ' is-open' : ''}">
          <div class="ps-sect-head is-toggle" data-ps-sect-toggle="hsl" role="button" tabindex="0" aria-expanded="${colorOpen.hsl ? 'true' : 'false'}"><span>HSL · ${chLabel}</span><span class="ps-sect-head-right"><span class="ps-hint">按色相分区微调</span><span class="ps-sect-arrow">${colorOpen.hsl ? '收起 ▾' : '展开 ▸'}</span></span></div>
          ${colorOpen.hsl ? `<div class="ps-sect-body">
            <div class="ps-row ps-hsl-row">${HSL_CHANNELS.map(c => `<button type="button" class="ps-chip ps-chip-sm${chKey === c[0] ? ' is-on' : ''}" data-ps-hsl-ch="${c[0]}">${c[1]}</button>`).join('')}</div>
            ${slider('色相', 'hslH', -60, 60, 1, chObj.h || 0, '°')}
            ${slider('饱和', 'hslS', -100, 100, 1, chObj.s || 0, '')}
            ${slider('明度', 'hslL', -100, 100, 1, chObj.l || 0, '')}
          </div>` : ''}
        </div>
        <div class="ps-sect${colorOpen.curve ? ' is-open' : ''}">
          <div class="ps-sect-head is-toggle" data-ps-sect-toggle="curve" role="button" tabindex="0" aria-expanded="${colorOpen.curve ? 'true' : 'false'}"><span>曲线 · ${curveCh === 'rgb' ? 'RGB' : curveCh.toUpperCase()}</span><span class="ps-sect-head-right"><span class="ps-hint">拖圆点 · 点空白加控制点</span><span class="ps-sect-arrow">${colorOpen.curve ? '收起 ▾' : '展开 ▸'}</span></span></div>
          ${colorOpen.curve ? `<div class="ps-sect-body">
            <div class="ps-row ps-hsl-row ps-curve-ch-row">${CURVE_CHANNELS.map(c => `<button type="button" class="ps-chip ps-chip-sm${curveCh === c[0] ? ' is-on' : ''}" data-ps-curve-ch="${c[0]}">${c[1]}</button>`).join('')}</div>
            <div class="ps-curve-wrap"><svg id="ps-curve-svg" class="ps-curve" viewBox="0 0 240 140" preserveAspectRatio="none" aria-label="曲线调整">
              <rect x="0" y="0" width="240" height="140" fill="#f6f4f4"/>
              <path d="M0 140 L240 0" stroke="#d8d6d6" stroke-width="1" stroke-dasharray="4 4" fill="none" vector-effect="non-scaling-stroke"/>
              <path id="ps-curve-path" d="${buildCurveSvgPath(curvePts)}" stroke="#20242a" stroke-width="2" fill="none" vector-effect="non-scaling-stroke"/>
              ${dots}
            </svg></div>
            <div class="ps-row"><span class="ps-hint">双击中间圆点可删除</span><button type="button" class="ps-chip ps-chip-sm" data-ps-curve-reset="1">重置当前通道</button></div>
          </div>` : ''}
        </div>
        <div class="ps-sect ps-sect-sharpen${colorOpen.sharpen ? ' is-open' : ''}">
          <div class="ps-sect-head is-toggle" data-ps-sect-toggle="sharpen" role="button" tabindex="0" aria-expanded="${colorOpen.sharpen ? 'true' : 'false'}"><span>✨ 锐化 · USM 实时</span><span class="ps-sect-head-right"><span class="ps-sect-arrow">${colorOpen.sharpen ? '收起 ▾' : '展开 ▸'}</span></span></div>
          ${colorOpen.sharpen ? `<div class="ps-sect-body">
            ${slider('锐化强度', 'usmAmount', 0, 1.5, 0.05, s.sharpen.amount, '')}
            ${slider('半径', 'usmRadius', 0.5, 2.5, 0.1, s.sharpen.radius, '')}
            ${slider('阈值', 'usmThreshold', 0, 30, 1, s.sharpen.threshold, '')}
          </div>` : ''}
        </div>
        <div class="ps-row"><button type="button" class="ps-chip" data-ps-apply-all="color">应用到全部</button></div>`;
    } else if (state.activeTab === 'censor') {
      const tools = [['rect', '框选'], ['solid', '吸色盖字'], ['avatar', '头像快遮'], ['brush', '自由涂抹'], ['face', '人脸检测']];
      const styles = [['mosaic', '马赛克'], ['blur', '高斯模糊'], ['solid', '纯色']];
      const tool = s.censor.tool || 'rect';
      const toolHints = {
        rect: '框选：拖拽选区，按上方样式生效（马赛克 / 高斯模糊 / 纯色）。',
        solid: '吸色盖字：框住文字，自动吸取选区外圈颜色盖住，效果与周围一致。',
        avatar: '头像快遮：在头像上点一下即可圆形遮住，拖拽可调圆形大小；按上方样式生效。',
        brush: '自由涂抹：按住拖动涂抹，粗细可调；按上方样式生效。',
        face: '人脸检测：点上方「人脸检测」本机识别，检测到的人脸按上方样式打码；不跨图套用。'
      };
      body = `<div class="ps-row ps-ctool-row">${tools.map(t => `<button type="button" class="ps-chip${s.censor.tool === t[0] ? ' is-on' : ''}" data-ps-ctool="${t[0]}">${t[1]}</button>`).join('')}</div>
        <div class="ps-row">${styles.map(t => `<button type="button" class="ps-chip${s.censor.style === t[0] ? ' is-on' : ''}" data-ps-cstyle="${t[0]}">${t[1]}</button>`).join('')}${s.censor.style === 'solid' ? `<label class="ps-color-wrap">纯色 <input type="color" value="${esc(s.censor.solidColor || '#f1f5f9')}" data-ps-censor-color="1" /></label>` : ''}</div>
        ${tool === 'brush' ? slider('画笔粗细', 'brushSize', 4, 96, 1, s.censor.brushSize || 32, 'px') : ''}
        <div class="ps-row"><span class="ps-hint">已加打码 ${s.censor.rects.length} 处</span><button type="button" class="ps-chip" data-ps-clear-censor="1">清空打码</button></div>
        <div class="ps-hint">${toolHints[tool] || toolHints.rect}</div>`;
    } else if (state.activeTab === 'watermark') {
      const layers = s.wm.layers || [];
      const cards = layers.map((ly, i) => {
        const layerTitle = ly.type === 'logo' ? `Logo · ${state.logo ? state.logo.name : '未上传'}` : `文字 · ${ly.text || ''}`;
        return `<div class="ps-layer" data-ps-layer="${i}">
        <div class="ps-layer-head"><span class="ps-layer-title" title="${esc(layerTitle)}">${esc(layerTitle)}</span><span class="ps-layer-actions"><button type="button" class="ps-mini-btn${ly.visible ? '' : ' is-off'}" data-wm-act="visible" data-wm-idx="${i}">${ly.visible ? '显示' : '隐藏'}</button><button type="button" class="ps-mini-btn" data-wm-act="up" data-wm-idx="${i}" ${i === 0 ? 'disabled' : ''}>上移</button><button type="button" class="ps-mini-btn" data-wm-act="down" data-wm-idx="${i}" ${i === layers.length - 1 ? 'disabled' : ''}>下移</button><button type="button" class="ps-mini-btn" data-wm-act="del" data-wm-idx="${i}">删除</button></span></div>
        ${ly.type === 'text' ? `<input type="text" class="ps-text-input" maxlength="40" value="${esc(ly.text || '')}" data-wm-field="text" data-wm-idx="${i}" placeholder="水印文字" />
        <div class="ps-row">
          <label class="ps-color-wrap">颜色 <input type="color" value="${esc(ly.color || '#ffffff')}" data-wm-field="color" data-wm-idx="${i}" /></label>
          <label class="ps-check">字体 <select class="ps-select" data-wm-field="fontFamily" data-wm-idx="${i}">${FONT_OPTIONS.map(f => `<option value="${f[0]}" ${(ly.fontFamily || 'system') === f[0] ? 'selected' : ''}>${f[1]}</option>`).join('')}</select></label>
          <label class="ps-check">字重 <select class="ps-select" data-wm-field="fontWeight" data-wm-idx="${i}">${FONT_WEIGHTS.map(f => `<option value="${f[0]}" ${String(ly.fontWeight || 700) === f[0] ? 'selected' : ''}>${f[1]}</option>`).join('')}</select></label>
        </div>
        <div class="ps-row ps-wm-shape-row">
          <label class="ps-check"><input type="checkbox" data-wm-field="italic" data-wm-idx="${i}" ${ly.italic ? 'checked' : ''}/>斜体</label>
          <label class="ps-check"><input type="checkbox" data-wm-field="stroke" data-wm-idx="${i}" ${ly.stroke !== false ? 'checked' : ''}/>描边</label>
          <label class="ps-check"><input type="checkbox" data-wm-field="shadow" data-wm-idx="${i}" ${ly.shadow ? 'checked' : ''}/>阴影</label>
        </div>
        <label class="ps-slider-row"><span>字间距</span><input type="range" min="0" max="0.5" step="0.02" value="${Number(ly.letterSpacing || 0)}" data-wm-field="letterSpacing" data-wm-idx="${i}" /><span class="ps-slider-val">${Number(ly.letterSpacing || 0).toFixed(2)}em</span></label>` : ''}
        <div class="ps-row"><label class="ps-check">混合模式 <select class="ps-select" data-wm-field="blend" data-wm-idx="${i}">${BLENDS.map(b => `<option value="${b}" ${ly.blend === b ? 'selected' : ''}>${({ 'source-over': '正常', multiply: '正片叠底', screen: '滤色', overlay: '叠加', 'soft-light': '柔光' })[b]}</option>`).join('')}</select></label><label class="ps-check"><input type="checkbox" data-wm-field="tile" data-wm-idx="${i}" ${ly.tile ? 'checked' : ''}/>平铺</label></div>
        <label class="ps-slider-row"><span>透明</span><input type="range" min="0" max="1" step="0.05" value="${ly.opacity}" data-wm-field="opacity" data-wm-idx="${i}" /><span class="ps-slider-val">${Math.round(Number(ly.opacity) * 100)}%</span></label>
        <label class="ps-slider-row"><span>缩放</span><input type="range" min="0.2" max="5" step="0.05" value="${ly.scale}" data-wm-field="scale" data-wm-idx="${i}" /><span class="ps-slider-val">${Number(ly.scale).toFixed(2)}×</span></label>
        <label class="ps-slider-row"><span>旋转</span><input type="range" min="-180" max="180" step="1" value="${ly.rotation || 0}" data-wm-field="rotation" data-wm-idx="${i}" /><span class="ps-slider-val">${Math.round(ly.rotation || 0)}°</span></label>
      </div>`; }).join('');
      body = `<div class="ps-row"><button type="button" class="ps-chip" data-ps-wm-add="text">＋ 文字水印</button><label class="ps-chip ps-file-pick" data-ps-wm-add="logo">＋ Logo 水印<input type="file" id="ps-logo-file" accept="image/*" class="ps-file-native" aria-label="选择 Logo 图片" /></label><span class="ps-hint">${layers.length} / 2 层</span><button type="button" class="ps-chip" data-ps-apply-all="wm" ${layers.length ? '' : 'disabled'}>应用到全部</button></div>
        ${layers.length ? cards : '<div class="ps-placeholder">最多 2 层水印。图片/文字水印都可直接在画布上拖动位置、拖右下角圆点缩放；文字水印支持颜色、字体、字重、斜体、描边、阴影、字间距。</div>'}`;
    } else {
      const formats = [['jpg', 'JPG'], ['png', 'PNG'], ['webp', 'WebP']];
      const targets = [['none', '不限'], ['200', '≤200KB'], ['500', '≤500KB'], ['1000', '≤1MB'], ['2000', '≤2MB']];
      const isPng = s.export.format === 'png';
      const hasGps = Boolean(item && item.exifGps);
      body = `<div class="ps-row">${formats.map(f => `<button type="button" class="ps-chip${s.export.format === f[0] ? ' is-on' : ''}" data-ps-format="${f[0]}">${f[1]}</button>`).join('')}</div>
        <div class="ps-row"><span class="ps-hint">${isPng ? 'PNG 无损，忽略质量；控体积请改 JPG/WebP' : '质量 ' + Math.round((s.export.quality || 0.9) * 100) + '%'}</span></div>
        ${isPng ? '' : slider('质量', 'quality', 0.35, 0.95, 0.01, s.export.quality, '')}
        <div class="ps-row">${targets.map(t => `<button type="button" class="ps-chip${s.export.target === t[0] ? ' is-on' : ''}" data-ps-target="${t[0]}">${t[1]}</button>`).join('')}</div>
        <label class="ps-check"><input type="checkbox" data-ps-export="clearPrivacy" ${s.export.clearPrivacy ? 'checked' : ''}/>清除隐私信息（去除全部 EXIF）</label>
        ${hasGps && !s.export.clearPrivacy ? `<div class="ps-warn">原图含 GPS 定位信息。关闭「清除隐私信息」时默认不保留 GPS；如确需保留请勾选：<label class="ps-check"><input type="checkbox" data-ps-export="keepGps" ${s.export.keepGps ? 'checked' : ''}/>我已知情，保留 GPS</label></div>` : ''}
        <div class="ps-hint">仅 JPEG 按白名单重建 EXIF（Orientation=1、尺寸更新、剥离 MakerNote/缩略图/旧 ICC/未知字段）；PNG / WebP / HEIC 重编码不保留原元数据。</div>
        <div class="ps-row ps-export-row"><button type="button" class="ps-primary" data-ps-export-current="1" ${state.exporting ? 'disabled' : ''}>导出当前</button><button type="button" class="ps-chip" data-ps-export-all="1" ${state.exporting || state.items.length < 1 ? 'disabled' : ''}>导出全部${state.items.length > 1 ? `（${state.items.length} 张）` : ''}</button>${state.failed.length ? '<button type="button" class="ps-chip" data-ps-retry-failed="1">重试失败项（' + state.failed.length + '）</button>' : ''}</div>
        <div class="ps-progress" id="ps-progress">${esc(state.lastProgress || '')}</div>`;
    }
    panel.innerHTML = `<div class="ps-panel-title">${def.title}</div>${guard}${body}`;
    bindPanel();
    updateHistoryButtons();
  }
  function bindPanel() {
    const panel = document.getElementById('ps-panel'); if (!panel) return;
    const item = activeItem();
    if (!item) return;
    panel.querySelectorAll('[data-ps-aspect]').forEach(b => b.addEventListener('click', () => applyAspect(item, b.dataset.psAspect)));
    panel.querySelectorAll('[data-ps-rotate]').forEach(b => b.addEventListener('click', () => { item.state.geo.rotate = ((item.state.geo.rotate + Number(b.dataset.psRotate)) % 360 + 360) % 360; item.state.geo.crop = { x: 0, y: 0, w: 1, h: 1 }; item.state.geo.aspect = 'orig'; commit(item, '旋转'); renderPanel(); renderPreview(); }));
    panel.querySelectorAll('[data-ps-flip]').forEach(b => b.addEventListener('click', () => { if (b.dataset.psFlip === 'x') item.state.geo.flipX = !item.state.geo.flipX; else item.state.geo.flipY = !item.state.geo.flipY; commit(item, '翻转'); renderPanel(); renderPreview(); }));
    const resetGeo = panel.querySelector('[data-ps-reset-geo]'); if (resetGeo) resetGeo.addEventListener('click', () => resetGeoFn(item));
    panel.querySelectorAll('[data-ps-tint]').forEach(b => b.addEventListener('click', () => { item.state.color.tint = b.dataset.psTint; commit(item, '去杂色'); renderPanel(); renderPreview(); }));
    panel.querySelectorAll('[data-ps-ctool]').forEach(b => b.addEventListener('click', () => { item.state.censor.tool = b.dataset.psCtool; renderPanel(); if (b.dataset.psCtool === 'face') runFaceDetect(); }));
    panel.querySelectorAll('[data-ps-cstyle]').forEach(b => b.addEventListener('click', () => { item.state.censor.style = b.dataset.psCstyle; renderPanel(); }));
    const censorColor = panel.querySelector('[data-ps-censor-color]'); if (censorColor) censorColor.addEventListener('input', () => { item.state.censor.solidColor = censorColor.value; commit(item, '纯色颜色', 'field-censor-color'); });
    const clearC = panel.querySelector('[data-ps-clear-censor]'); if (clearC) clearC.addEventListener('click', () => { item.state.censor.rects = []; commit(item, '清空打码'); renderPanel(); renderPreview(); });
    panel.querySelectorAll('[data-ps-hsl-ch]').forEach(b => b.addEventListener('click', () => { item.state.color.hslChannel = b.dataset.psHslCh; renderPanel(); }));
    panel.querySelectorAll('[data-ps-sect-toggle]').forEach(h => {
      const toggle = () => { const k = h.dataset.psSectToggle; state.colorOpen[k] = !state.colorOpen[k]; renderPanel(); };
      h.addEventListener('click', toggle);
      h.addEventListener('keydown', ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); toggle(); } });
    });
    panel.querySelectorAll('[data-ps-curve-ch]').forEach(b => b.addEventListener('click', () => { item.state.color.curveChannel = b.dataset.psCurveCh; renderPanel(); }));
    const curveReset = panel.querySelector('[data-ps-curve-reset]');
    if (curveReset) curveReset.addEventListener('click', () => {
      const curves = ensureColorCurves(item.state.color); const ch = item.state.color.curveChannel || 'rgb';
      curves[ch] = defaultCurvePoints(); if (ch === 'rgb') item.state.color.curvePoints = curves[ch];
      commit(item, '重置曲线'); renderPanel(); schedulePreview();
    });
    const curveSvg = panel.querySelector('#ps-curve-svg');
    if (curveSvg) {
      let curveDrag = null;
      const curveChannel = () => ensureColorCurves(item.state.color) && (item.state.color.curveChannel || 'rgb');
      const curvePts = () => ensureColorCurves(item.state.color)[curveChannel()];
      const getPt = ev => { const r = curveSvg.getBoundingClientRect(); return [clamp((ev.clientX - r.left) / Math.max(1, r.width), 0, 1), clamp(1 - (ev.clientY - r.top) / Math.max(1, r.height), 0, 1)]; };
      curveSvg.addEventListener('pointerdown', ev => {
        const pts = curvePts(); if (!pts || pts.length < 2) return;
        const r = curveSvg.getBoundingClientRect(); const mx = ev.clientX - r.left, my = ev.clientY - r.top;
        let hit = -1, best = 24;
        pts.forEach((p, i) => { const dx = (+p[0] || 0) * r.width - mx, dy = (1 - (+p[1] || 0)) * r.height - my; const d = Math.hypot(dx, dy); if (d < best) { best = d; hit = i; } });
        if (hit < 0) {
          const arr = pts.map(p => [+p[0] || 0, +p[1] || 0]); arr.push(getPt(ev)); arr.sort((a, b) => a[0] - b[0]);
          if (arr.length > 7) arr.splice(Math.floor(arr.length / 2), 1);
          const ch = curveChannel(); item.state.color.curves[ch] = arr; if (ch === 'rgb') item.state.color.curvePoints = arr;
          commit(item, '曲线', 'field-curve'); renderPanel(); schedulePreview(); return;
        }
        ev.preventDefault(); try { curveSvg.setPointerCapture(ev.pointerId); } catch (_) {}
        curveDrag = { idx: hit };
      });
      curveSvg.addEventListener('pointermove', ev => {
        if (!curveDrag) return; const pts = curvePts(); const p = getPt(ev); const i = curveDrag.idx;
        if (i === 0) p[0] = 0; else if (i === pts.length - 1) p[0] = 1; else p[0] = clamp(p[0], (+pts[i - 1][0] || 0) + 0.02, (+pts[i + 1][0] || 1) - 0.02);
        p[1] = clamp(p[1], 0, 1); pts[i] = p;
        const ch = curveChannel(); item.state.color.curves[ch] = pts; if (ch === 'rgb') item.state.color.curvePoints = pts;
        syncCurveSvg(curveSvg, pts); schedulePreview();
      });
      const endCurve = () => { if (!curveDrag) return; curveDrag = null; commit(item, '曲线', 'field-curve'); renderPanel(); };
      curveSvg.addEventListener('pointerup', endCurve); curveSvg.addEventListener('pointercancel', endCurve);
      curveSvg.addEventListener('dblclick', ev => {
        const c = ev.target.closest && ev.target.closest('[data-curve-idx]'); if (!c) return;
        const i = Number(c.dataset.curveIdx), pts = curvePts() || [];
        if (i <= 0 || i >= pts.length - 1) return;
        pts.splice(i, 1); const ch = curveChannel(); item.state.color.curves[ch] = pts; if (ch === 'rgb') item.state.color.curvePoints = pts;
        commit(item, '删除曲线点'); renderPanel(); schedulePreview();
      });
    }
    const applyAllColor = panel.querySelector('[data-ps-apply-all="color"]'); if (applyAllColor) applyAllColor.addEventListener('click', () => { const c = cloneState(item.state.color); state.items.forEach(it => { if (it !== item) { it.state.color = cloneState(c); historyPush(it, '套用调色', '', false); } }); toast('已把调色参数套用到全部照片'); });
    const applyAllGeo = panel.querySelector('[data-ps-apply-all="geo"]'); if (applyAllGeo) applyAllGeo.addEventListener('click', () => { const g = cloneState(item.state.geo); state.items.forEach(it => { if (it !== item) { it.state.geo = cloneState(g); historyPush(it, '套用比例', '', false); } }); toast('已把比例裁切套用到全部照片'); });
    const applyAllWm = panel.querySelector('[data-ps-apply-all="wm"]'); if (applyAllWm) applyAllWm.addEventListener('click', () => { const ly = cloneState(item.state.wm.layers); state.items.forEach(it => { if (it !== item) { it.state.wm.layers = cloneState(ly); it.state.wm.active = -1; historyPush(it, '套用水印', '', false); } }); toast('已把水印套用到全部照片（人脸打码不跨图套用）'); });
    panel.querySelectorAll('[data-ps-wm-add="text"]').forEach(b => b.addEventListener('click', () => addWatermarkLayer('text')));
    panel.querySelectorAll('[data-wm-act]').forEach(b => b.addEventListener('click', () => {
      const i = Number(b.dataset.wmIdx), layers = item.state.wm.layers, act = b.dataset.wmAct;
      if (act === 'visible') layers[i].visible = !layers[i].visible;
      else if (act === 'del') { layers.splice(i, 1); item.state.wm.active = Math.min(i, layers.length - 1); }
      else if (act === 'up' && i > 0) { const t = layers[i - 1]; layers[i - 1] = layers[i]; layers[i] = t; item.state.wm.active = i - 1; }
      else if (act === 'down' && i < layers.length - 1) { const t = layers[i + 1]; layers[i + 1] = layers[i]; layers[i] = t; item.state.wm.active = i + 1; }
      commit(item, '调整水印'); renderPanel(); renderPreview();
    }));
    panel.querySelectorAll('[data-wm-field]').forEach(inp => {
      const field = inp.dataset.wmField, i = Number(inp.dataset.wmIdx), ly = item.state.wm.layers[i]; if (!ly) return;
      const handler = () => {
        if (field === 'text' || field === 'blend' || field === 'fontFamily' || field === 'color') ly[field] = inp.value;
        else if (field === 'fontWeight') ly.fontWeight = Number(inp.value) || 700;
        else if (field === 'tile' || field === 'italic' || field === 'stroke' || field === 'shadow') ly[field] = inp.checked;
        else ly[field] = Number(inp.value);
        const numeric = ['opacity', 'scale', 'rotation', 'letterSpacing'];
        if (numeric.includes(field)) {
          const val = inp.parentElement.querySelector('.ps-slider-val'); if (val) val.textContent = field === 'opacity' ? Math.round(Number(ly.opacity) * 100) + '%' : field === 'scale' ? Number(ly.scale).toFixed(2) + '×' : field === 'letterSpacing' ? Number(ly.letterSpacing).toFixed(2) + 'em' : Math.round(ly.rotation || 0) + '°';
        }
        if (field === 'text') {
          const head = inp.closest('.ps-layer') && inp.closest('.ps-layer').querySelector('.ps-layer-title'); if (head) { head.textContent = '文字 · ' + (ly.text || ''); head.title = head.textContent; }
        }
        commit(item, '调整水印', 'wm-' + field + '-' + i);
        schedulePreview();
      };
      inp.addEventListener('input', handler); inp.addEventListener('change', handler);
    });
    panel.querySelectorAll('[data-ps-field]').forEach(inp => {
      const field = inp.dataset.psField;
      inp.addEventListener('input', () => {
        const v = Number(inp.value); const s = item.state;
        const ch = s.color.hslChannel || 'global';
        const band = ch === 'global' ? s.color.hsl : (s.color.hslChannels[ch] || (s.color.hslChannels[ch] = { h: 0, s: 0, l: 0 }));
        if (field === 'tintStrength') s.color.tintStrength = v;
        else if (field === 'exposure') s.color.exposure = v;
        else if (field === 'highlights') s.color.highlights = v;
        else if (field === 'shadows') s.color.shadows = v;
        else if (field === 'temperature') s.color.temperature = v;
        else if (field === 'contrast') s.color.contrast = v;
        else if (field === 'saturation') s.color.saturation = v;
        else if (field === 'brightR') s.color.brightR = v;
        else if (field === 'brightG') s.color.brightG = v;
        else if (field === 'brightB') s.color.brightB = v;
        else if (field === 'hslH') band.h = v;
        else if (field === 'hslS') band.s = v;
        else if (field === 'hslL') band.l = v;
        else if (field === 'usmAmount') s.sharpen.amount = v;
        else if (field === 'usmRadius') s.sharpen.radius = v;
        else if (field === 'usmThreshold') s.sharpen.threshold = v;
        else if (field === 'brushSize') s.censor.brushSize = v;
        else if (field === 'quality') { s.export.quality = v; const hint = inp.parentElement.previousElementSibling; }
        const lbl = panel.querySelector(`[data-ps-val="${field}"]`); if (lbl) lbl.textContent = (field === 'quality' ? Math.round(v * 100) + '%' : v + (inp.dataset.psUnit || ''));
        commit(item, '调整 ' + field, 'field-' + field);
      });
    });
    panel.querySelectorAll('[data-ps-export]').forEach(inp => inp.addEventListener('change', () => { const k = inp.dataset.psExport; item.state.export[k] = inp.checked; if (k === 'clearPrivacy' && inp.checked) item.state.export.keepGps = false; commit(item, '导出设置'); renderPanel(); }));
    panel.querySelectorAll('[data-ps-format]').forEach(b => b.addEventListener('click', () => { item.state.export.format = b.dataset.psFormat; commit(item, '导出格式'); renderPanel(); }));
    panel.querySelectorAll('[data-ps-target]').forEach(b => b.addEventListener('click', () => { item.state.export.target = b.dataset.psTarget; commit(item, '目标体积'); renderPanel(); }));
    const exCur = panel.querySelector('[data-ps-export-current]'); if (exCur) exCur.addEventListener('click', exportCurrent);
    const exAll = panel.querySelector('[data-ps-export-all]'); if (exAll) exAll.addEventListener('click', exportAll);
    const retry = panel.querySelector('[data-ps-retry-failed]'); if (retry) retry.addEventListener('click', retryFailed);
  }
  function resetGeoFn(item) { resetGeo(item); }

  // ---------- 主界面 ----------
  function renderHeader() {
    const item = activeItem(); const sub = document.getElementById('ps-sub'); if (!sub) return;
    sub.textContent = item ? `${state.activeIndex + 1} / ${state.items.length} · ${item.name} · ${item.width}×${item.height}` : '全部在本机处理 · 不上传原图';
  }
  function renderStrip() {
    const strip = document.getElementById('ps-strip'); if (!strip) return;
    const parts = state.items.map((it, idx) => `<button type="button" class="ps-thumb${idx === state.activeIndex ? ' is-active' : ''}" data-ps-thumb="${idx}" aria-label="第 ${idx + 1} 张 ${esc(it.name)}" title="${esc(it.name)}"><img src="${it.url || (it.thumbUrl || '')}" alt="" /></button>`);
    if (!state.items.length) parts.push('<div class="ps-thumb-empty" aria-label="尚未选择照片">空</div>');
    strip.innerHTML = parts.join('') + '<label class="ps-thumb-add ps-file-pick" id="ps-add-more" aria-label="继续添加照片" title="继续添加照片"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14M5 12h14"/></svg><input type="file" id="ps-file-more" accept="image/*" multiple class="ps-file-native" aria-label="继续添加照片" /></label>';
    strip.querySelectorAll('[data-ps-thumb]').forEach(b => b.addEventListener('click', () => { state.activeIndex = Number(b.dataset.psThumb) || 0; drag = null; hideDraft(); renderAll(); renderPreview(); }));
  }
  function thumbUrlFor(item) {
    if (item.thumbUrl) return item.thumbUrl;
    try {
      const c = document.createElement('canvas'); const s = Math.min(1, 160 / Math.max(item.width, item.height)); c.width = Math.max(1, Math.round(item.width * s)); c.height = Math.max(1, Math.round(item.height * s));
      c.getContext('2d').drawImage(item.bitmap, 0, 0, c.width, c.height);
      item.thumbUrl = c.toDataURL('image/jpeg', 0.8); c.width = 0; c.height = 0;
    } catch (_) { item.thumbUrl = ''; }
    return item.thumbUrl;
  }
  function renderTabs() {
    const tabs = document.getElementById('ps-tabs'); if (!tabs) return;
    tabs.innerHTML = TABS.map(t => `<button type="button" role="tab" aria-selected="${state.activeTab === t.key}" class="ps-tab${state.activeTab === t.key ? ' is-on' : ''}" data-ps-tab="${t.key}"><span class="ps-tab-ico">${t.icon}</span><span>${t.label}</span></button>`).join('');
  }
  function renderAll() {
    ensureDom();
    state.items.forEach(it => { if (!it.url) it.url = thumbUrlFor(it); });
    renderHeader(); renderStrip(); renderTabs(); renderPanel(); updateHistoryButtons();
  }
  function open(opts) {
    if (!studioAdminAllowed()) { toast('现场修图内测中，暂未开放'); return false; }
    ensureDom(); state.open = true; document.body.classList.add('ps-open');
    const overlay = document.getElementById('ps-overlay'); overlay.classList.remove('hidden');
    renderAll(); renderPreview();
    if (opts && Array.isArray(opts.files) && opts.files.length) addFiles(opts.files.map(f => f instanceof File ? f : new File([f], f.name || `screenshot_${Date.now()}.png`, { type: f.type || 'image/png' })));
    return true;
  }
  function close() {
    state.open = false; drag = null; hideDraft();
    const overlay = document.getElementById('ps-overlay'); if (overlay) overlay.classList.add('hidden');
    document.body.classList.remove('ps-open');
  }
  function openPhotoStudio() { return open(); }
  function openPhotoStudioWithFiles(files) { return open({ files: Array.isArray(files) ? files : [] }); }

  window.openPhotoStudio = openPhotoStudio;
  window.openPhotoStudioWithFiles = openPhotoStudioWithFiles;
  window.closePhotoStudio = close;
  window.PhotoStudio = {
    open: openPhotoStudio, openWithFiles: openPhotoStudioWithFiles, close,
    isAdminAllowed: studioAdminAllowed,
    _engine: { defaultState, origToOutput, outputToOrig, rotateNorm, invRotateNorm, renderPhoto, exportItem, applyAspect, geoDims, outputDims, watermarkBox, watermarkHandlePoint, watermarkLocalPoint },
    _state: state, _tabs: TABS.map(t => t.key)
  };
  if (typeof document !== 'undefined') {
    document.addEventListener('DOMContentLoaded', () => { if (studioAdminAllowed()) ensureDom(); });
    document.addEventListener('admin-beta-change', () => { if (studioAdminAllowed()) ensureDom(); });
  }
})();
