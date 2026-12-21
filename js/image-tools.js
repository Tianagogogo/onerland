/* ================= Wave-2A 纯本地影像与视频工具 =================
 * 本地优先：全部图片/视频帧处理均在浏览器 Canvas 完成，零 Supabase 请求。
 * 导出统一走 window.openLocalImagePreview(dataUrl/blobUrl, opts)（长按保存 + 下载按钮）。
 */
(function () {
  'use strict';

  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, ch => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[ch]));
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $all = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  function toast(msg) { if (typeof showToast === 'function') showToast(msg); else window.alert(msg); }
  function tick() { return new Promise(r => setTimeout(r, 0)); }
  function localNote() { return '<div class="it-local-note">仅在本地处理，不上传服务器</div>'; }
  function preview(dataUrl, opts) {
    if (typeof window.openLocalImagePreview === 'function') {
      window.openLocalImagePreview(dataUrl, opts || {});
    } else {
      window.open(dataUrl, '_blank');
      toast('请长按/右键保存图片');
    }
  }

  function loadImageFile(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => resolve({ img, url });
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('图片读取失败')); };
      img.src = url;
    });
  }

  function canvasToBlob(canvas, type, quality) {
    return new Promise((resolve, reject) => {
      canvas.toBlob(blob => {
        if (blob) resolve(blob);
        else reject(new Error('图片导出失败'));
      }, type, quality);
    });
  }

  function dataUrlToBlob(dataUrl) {
    const parts = String(dataUrl).split(',');
    const mimeMatch = parts[0].match(/:(.*?);/);
    const mime = mimeMatch ? mimeMatch[1] : 'image/png';
    const bin = atob(parts[1] || '');
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return new Blob([arr], { type: mime });
  }

  function isIOSDevice() {
    try {
      var ua = navigator.userAgent || '';
      return /iPad|iPhone|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    } catch (e) { return false; }
  }
  function saveAllLabel(n) {
    return isIOSDevice() ? `一键保存全部 (${n}张)` : `直接下载全部 (${n}张)`;
  }
  window.onerlandSaveAllLabel = saveAllLabel;

  async function saveAllImages(items, opts) {
    items = (items || []).filter(x => x && x.blob);
    if (!items.length) return toast('还没有可保存的结果');
    opts = opts || {};
    const safeItems = items.map((it, i) => ({
      blob: it.blob,
      fileName: it.fileName || `${opts.prefix || 'image'}-${String(i + 1).padStart(2, '0')}.jpg`,
      url: it.url || ''
    }));
    if (safeItems.length === 1) {
      const one = safeItems[0];
      downloadBlob(one.blob, one.fileName);
      const url = one.url || URL.createObjectURL(one.blob);
      preview(url, {
        title: opts.title || '保存图片',
        hint: '已直接下载原图；也可长按图片保存到相册',
        fileName: one.fileName,
        alt: opts.title || '保存图片'
      });
      toast('已直接下载原图，也可长按上方图片保存');
      return;
    }
    if (isIOSDevice()) {
      try {
        const files = safeItems.map(it => new File([it.blob], it.fileName, { type: it.blob.type || 'image/jpeg' }));
        if (typeof navigator !== 'undefined' && typeof navigator.share === 'function' &&
            typeof navigator.canShare === 'function' && navigator.canShare({ files })) {
          await navigator.share({ files, title: opts.title || '保存图片' });
          toast(`已打开系统分享面板，可一次存入 ${files.length} 张图像`);
          return;
        }
      } catch (err) {
        if (err && err.name === 'AbortError') return;
      }
    }
    for (let i = 0; i < safeItems.length; i++) {
      downloadBlob(safeItems[i].blob, safeItems[i].fileName);
      if (i < safeItems.length - 1) await new Promise(r => setTimeout(r, 300));
    }
    toast(`已逐张下载 ${safeItems.length} 张原图`);
  }
  window.onerlandSaveAllImages = saveAllImages;

  function downloadBlob(blob, name) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  let jszipPromise = null;
  function loadVendorLoader() {
    if (window.ONER_LIB) return Promise.resolve(window.ONER_LIB);
    if (window.__onerVendorLoaderPromise) return window.__onerVendorLoaderPromise;
    window.__onerVendorLoaderPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = './js/vendor-loader.js'; s.async = true;
      s.onload = () => resolve(window.ONER_LIB);
      s.onerror = () => { window.__onerVendorLoaderPromise = null; reject(new Error('资源加载器初始化失败')); };
      document.head.appendChild(s);
    });
    return window.__onerVendorLoaderPromise;
  }
  function loadJSZip() {
    if (window.JSZip) return Promise.resolve(window.JSZip);
    if (jszipPromise) return jszipPromise;
    jszipPromise = loadVendorLoader()
      .then(lib => lib.loadLib('jszip', '3.10.1', 'dist/jszip.min.js', 'JSZip'))
      .then(() => window.JSZip)
      .catch(e => { jszipPromise = null; throw new Error('JSZip 加载失败，请检查网络后重试'); });
    return jszipPromise;
  }

  function roundRectPath(ctx, x, y, w, h, r) {
    const rr = Math.max(0, Math.min(r, w / 2, h / 2));
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  function hexToRgba(hex, alpha) {
    const h = String(hex || '#ef4444').replace('#', '');
    const full = h.length === 3 ? h.split('').map(c => c + c).join('') : h.padEnd(6, '0').slice(0, 6);
    const n = parseInt(full, 16);
    const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    return `rgba(${r},${g},${b},${alpha})`;
  }

  function rangeRow(id, label, min, max, value, unit) {
    return `<label class="it-range" for="${id}">
      <span class="it-range-label"><span>${esc(label)}</span><output id="${id}-out">${esc(value)}${esc(unit || '')}</output></span>
      <input type="range" id="${id}" min="${min}" max="${max}" value="${value}" />
    </label>`;
  }

  function bindRange(body, id, unit, onChange) {
    const input = $('#' + id, body);
    const out = $('#' + id + '-out', body);
    if (!input) return;
    input.addEventListener('input', () => {
      if (out) out.textContent = input.value + (unit || '');
      if (onChange) onChange(Number(input.value));
    });
  }

  // ---------- 统一工具弹窗 ----------
  let modalEl = null;
  let modalScrollY = 0;
  function lockModalScroll(){
    if(document.body.classList.contains('it-modal-open')) return;
    modalScrollY = window.scrollY || 0;
    document.body.style.top = (-modalScrollY) + 'px'; document.body.style.width = '100%';
    document.body.classList.add('it-modal-open');
  }
  function unlockModalScroll(){
    if(!document.body.classList.contains('it-modal-open')) return;
    document.body.classList.remove('it-modal-open');
    document.body.style.top = ''; document.body.style.width = '';
    window.scrollTo(0, modalScrollY || 0);
  }
  let bodyEl = null;
  let titleEl = null;
  let currentCleanup = null;

  function ensureModal() {
    if (modalEl) return;
    modalEl = document.createElement('div');
    modalEl.id = 'it-modal';
    modalEl.className = 'pt-modal hidden';
    modalEl.innerHTML = `<div class="pt-shell chronicle-card it-shell" role="dialog" aria-modal="true" aria-labelledby="it-modal-title">
      <div class="pt-head">
        <span class="pt-title" id="it-modal-title"></span>
        <button type="button" class="pt-close" id="it-modal-close" aria-label="关闭">✕</button>
      </div>
      <div class="pt-body" id="it-modal-body"></div>
    </div>`;
    document.body.appendChild(modalEl);
    modalEl.addEventListener('click', ev => { if (ev.target === modalEl) closeModal(); });
    $('#it-modal-close', modalEl).addEventListener('click', closeModal);
    document.addEventListener('keydown', ev => {
      if (ev.key === 'Escape' && modalEl && !modalEl.classList.contains('hidden')) {
        if (!document.getElementById('pt-image-preview')) closeModal();
      }
    });
  }

  function closeModal() {
    if (!modalEl) return;
    modalEl.classList.add('hidden');
    unlockModalScroll();
    if (currentCleanup) {
      try { currentCleanup(); } catch (e) { /* ignore */ }
      currentCleanup = null;
    }
  }

  // ================= Tool 1: 竖屏拼图 / 台词 =================
  function openCollage(body) {
    body.innerHTML = `${localNote()}
      <div class="it-tabs" id="it-col-mode-tabs">
        <button type="button" class="it-tab is-on" data-col-mode="long">竖向长图</button>
        <button type="button" class="it-tab" data-col-mode="subtitle">台词拼接</button>
      </div>
      <div class="it-file-row">
        <label class="it-file-btn"><input type="file" id="it-col-files" accept="image/*" multiple />选择图片（可多选）</label>
        <span class="it-muted" id="it-col-count">未选择图片</span>
      </div>
      <div id="it-col-list" class="it-sort-list"></div>
      <div class="it-controls">
        <div id="it-col-sub-wrap" class="it-sub-wrap it-hidden">
          ${rangeRow('it-col-crop', '字幕截取高度', 10, 35, 22, '%')}
        </div>
        ${rangeRow('it-col-gap', '间距', 0, 40, 12, 'px')}
        <div class="it-control-grid">
          <label class="it-field"><span class="pt-label">背景色</span><input type="color" id="it-col-bg" value="#ffffff" /></label>
          ${rangeRow('it-col-radius', '圆角', 0, 30, 12, 'px')}
        </div>
      </div>
      <div class="pt-row">
        <label class="pt-label" for="it-col-format">导出格式</label>
        <select id="it-col-format"><option value="png">PNG</option><option value="jpg">JPEG</option></select>
        <button type="button" class="pt-primary" id="it-col-render">生成预览</button>
      </div>
      <div class="it-muted">竖屏长图：统一宽度纵向拼接；台词拼接：第 1 张保留全图，第 2 张起截取底部字幕条依次拼接。导出自动清除 EXIF。</div>`;

    const items = [];
    let mode = 'long';
    const listEl = $('#it-col-list', body);
    const countEl = $('#it-col-count', body);

    function renderList() {
      countEl.textContent = items.length ? `已选择 ${items.length} 张 · 可上下移动排序` : '未选择图片';
      if (!items.length) {
        listEl.innerHTML = '<div class="it-empty">还没有图片，点击上方「选择图片」添加</div>';
        return;
      }
      listEl.innerHTML = items.map((it, i) => `<div class="it-sort-item" data-idx="${i}">
        <img class="it-sort-thumb" src="${it.url}" alt="" />
        <div class="it-sort-info">
          <span class="it-sort-name">${i + 1}. ${esc(it.name)}</span>
          <span class="it-muted">${it.img.naturalWidth}×${it.img.naturalHeight}</span>
        </div>
        <div class="it-sort-actions">
          <button type="button" class="it-mini-btn" data-move="up" ${i === 0 ? 'disabled' : ''}>↑ 上移</button>
          <button type="button" class="it-mini-btn" data-move="down" ${i === items.length - 1 ? 'disabled' : ''}>↓ 下移</button>
          <button type="button" class="it-mini-btn it-danger" data-move="remove">删除</button>
        </div>
      </div>`).join('');
    }
    renderList();

    $('#it-col-mode-tabs', body).addEventListener('click', ev => {
      const btn = ev.target.closest('[data-col-mode]');
      if (!btn) return;
      mode = btn.dataset.colMode;
      $all('[data-col-mode]', body).forEach(b => b.classList.toggle('is-on', b === btn));
      $('#it-col-sub-wrap', body).classList.toggle('it-hidden', mode !== 'subtitle');
    });

    $('#it-col-files', body).addEventListener('change', async ev => {
      const files = Array.from(ev.target.files || []);
      if (!files.length) return;
      for (const f of files) {
        try {
          const loaded = await loadImageFile(f);
          items.push({ file: f, img: loaded.img, url: loaded.url, name: f.name });
        } catch (e) {
          toast(`无法读取：${f.name}`);
        }
      }
      ev.target.value = '';
      renderList();
    });

    listEl.addEventListener('click', ev => {
      const btn = ev.target.closest('[data-move]');
      if (!btn) return;
      const row = btn.closest('[data-idx]');
      if (!row) return;
      const idx = Number(row.dataset.idx);
      const act = btn.dataset.move;
      if (act === 'up' && idx > 0) {
        [items[idx - 1], items[idx]] = [items[idx], items[idx - 1]];
      } else if (act === 'down' && idx < items.length - 1) {
        [items[idx + 1], items[idx]] = [items[idx], items[idx + 1]];
      } else if (act === 'remove') {
        const removed = items.splice(idx, 1)[0];
        if (removed) URL.revokeObjectURL(removed.url);
      } else return;
      renderList();
    });

    $('#it-col-render', body).addEventListener('click', () => {
      if (!items.length) return toast('请先选择至少 1 张图片');
      try {
        const W = 720;
        const gap = Number($('#it-col-gap', body).value) || 0;
        const radius = Number($('#it-col-radius', body).value) || 0;
        const bg = $('#it-col-bg', body).value || '#ffffff';
        const crop = (Number($('#it-col-crop', body).value) || 22) / 100;
        const fmt = $('#it-col-format', body).value;
        const blocks = items.map((it, i) => {
          const img = it.img;
          const sw = img.naturalWidth, sh = img.naturalHeight;
          if (mode === 'subtitle' && i > 0) {
            const ch = Math.max(1, Math.round(sh * crop));
            return { img, sx: 0, sy: sh - ch, sw, sh: ch, h: Math.max(1, Math.round(ch * W / sw)) };
          }
          return { img, sx: 0, sy: 0, sw, sh, h: Math.max(1, Math.round(sh * W / sw)) };
        });
        const gapUse = mode === 'subtitle' ? gap : gap;
        const totalH = blocks.reduce((sum, b) => sum + b.h, 0) + gapUse * Math.max(0, blocks.length - 1);
        if (totalH > 30000) return toast('拼接图片过长，请减少图片数量或调整截取高度');
        const scale = totalH * 2 > 16000 ? 1 : 2;
        const canvas = document.createElement('canvas');
        canvas.width = W * scale;
        canvas.height = Math.max(1, Math.round(totalH * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('浏览器不支持 Canvas');
        ctx.scale(scale, scale);
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, W, totalH);
        let y = 0;
        blocks.forEach(b => {
          ctx.save();
          if (radius > 0) {
            roundRectPath(ctx, 0, y, W, b.h, radius);
            ctx.clip();
          }
          ctx.drawImage(b.img, b.sx, b.sy, b.sw, b.sh, 0, y, W, b.h);
          ctx.restore();
          y += b.h + gapUse;
        });
        const isJpg = fmt === 'jpg';
        const dataUrl = isJpg ? canvas.toDataURL('image/jpeg', 0.92) : canvas.toDataURL('image/png');
        preview(dataUrl, {
          title: mode === 'subtitle' ? '台词拼接预览' : '竖屏长图预览',
          hint: '长按保存图片发群 / 也可点击下方下载',
          fileName: `collage-${Date.now()}.${isJpg ? 'jpg' : 'png'}`,
          alt: '竖屏拼图预览'
        });
      } catch (err) {
        toast(`生成失败：${err && err.message ? err.message : '请重试'}`);
      }
    });

    return () => items.forEach(it => URL.revokeObjectURL(it.url));
  }

  // ================= Tool 2: 九宫格切图 · 无缝分屏 =================
  function openGrid(body) {
    body.innerHTML = `${localNote()}
      <div class="it-file-row">
        <label class="it-file-btn"><input type="file" id="it-grid-file" accept="image/*" />选择图片</label>
        <span class="it-muted" id="it-grid-info">未选择图片</span>
      </div>
      <div class="wf-tabs" role="tablist">
        <button type="button" class="wf-tab is-on" data-grid-tab="grid">九宫格切图</button>
        <button type="button" class="wf-tab" data-grid-tab="seam">无缝分屏</button>
      </div>
      <div id="it-grid-panel">
        <div class="pt-row">
          <label class="pt-label" for="it-grid-mode">切图模式</label>
          <select id="it-grid-mode">
            <option value="3x3">3×3 九宫格</option>
            <option value="2x2">2×2 四宫格</option>
            <option value="3x1">3×1 横向三联</option>
          </select>
          <button type="button" class="pt-primary" id="it-grid-save">一键保存全部 (0张)</button>
          <button type="button" class="pt-secondary it-hidden" id="it-grid-zip">打包 ZIP</button>
        </div>
        <div class="it-grid-stage"><canvas id="it-grid-preview" class="it-grid-preview"></canvas></div>
        <div class="it-muted" id="it-grid-hint">实时预览带顺序编号；点击任意切片可单独预览 / 长按保存，ZIP 仅作为次要选项。</div>
        <div id="it-grid-slices" class="it-slices"></div>
      </div>
      <div id="wf-panel" class="wf-panel it-hidden">
        <div class="pt-row">
          <label class="pt-label" for="wf-ratio">单张比例</label>
          <select id="wf-ratio">
            <option value="3:4">3:4（抖音竖屏）</option>
            <option value="4:5">4:5</option>
            <option value="1:1">1:1</option>
            <option value="9:16">9:16</option>
          </select>
          <label class="pt-label" for="wf-n">张数</label>
          <select id="wf-n">
            <option value="2">2 张</option><option value="3">3 张</option>
            <option value="4" selected>4 张</option><option value="5">5 张</option><option value="6">6 张</option>
          </select>
          <label class="pt-label" for="wf-export-w">导出宽度</label>
          <select id="wf-export-w">
            <option value="720">720px</option><option value="1080" selected>1080px</option><option value="1440">1440px</option>
          </select>
        </div>
        <div class="wf-stage"><canvas id="wf-edit-canvas"></canvas><div class="wf-stage-tip">拖动平移 · 双指/滚轮缩放 · 主体避开切割线</div></div>
        <div class="wf-controls">
          <label class="pt-label" for="wf-zoom">缩放</label>
          <input type="range" id="wf-zoom" min="1" max="3.5" step="0.01" value="1" />
          <span class="it-muted" id="wf-zoom-out">1.00×</span>
          <button type="button" class="pt-secondary" id="wf-reset">居中重置</button>
          <button type="button" class="pt-secondary" id="wf-demo-btn">自动滑动演示</button>
        </div>
        <div class="wf-status it-muted" id="wf-status">请选择一张图片开始排版</div>
        <div class="wf-phone-wrap">
          <div class="wf-phone"><div class="wf-track" id="wf-track"></div></div>
          <div class="wf-dots" id="wf-dots"></div>
        </div>
        <div class="wf-strip" id="wf-strip"></div>
        <div class="pt-row">
          <button type="button" class="pt-primary" id="wf-save" disabled>一键保存全部 (0张)</button>
          <button type="button" class="pt-secondary it-hidden" id="wf-zip" disabled>打包 ZIP</button>
          <span class="it-muted" id="wf-slice-info"></span>
        </div>
        <div class="it-muted">发抖音提示：按序号依次选图，不要加滤镜、边框或贴纸；切换时主体尽量避开切割线。</div>
      </div>`;

    const previewCanvas = $('#it-grid-preview', body);
    const slicesEl = $('#it-grid-slices', body);
    const gridSaveBtn = $('#it-grid-save', body);
    const gridZipBtn = $('#it-grid-zip', body);
    let img = null;
    let objUrl = '';
    let slices = [];
    let mode = '3x3';
    let activeTab = 'grid';
    let rafDemo = 0;
    const modeMap = { '3x3': [3, 3], '2x2': [2, 2], '3x1': [3, 1] };

    function updateGridButtons() {
      gridSaveBtn.disabled = !slices.length;
      gridSaveBtn.textContent = (window.onerlandSaveAllLabel || (n => `直接下载全部 (${n}张)`))(slices.length);
      gridZipBtn.disabled = slices.length < 2;
      gridZipBtn.classList.toggle('it-hidden', slices.length < 2);
    }
    function renderGrid() {
      if (!img) { slices = []; updateGridButtons(); return; }
      const [cols, rows] = modeMap[mode];
      const sw = img.naturalWidth, sh = img.naturalHeight;
      slices = [];
      for (let r = 0; r < rows; r++) {
        const y0 = Math.round(sh * r / rows), y1 = Math.round(sh * (r + 1) / rows);
        for (let c = 0; c < cols; c++) {
          const x0 = Math.round(sw * c / cols), x1 = Math.round(sw * (c + 1) / cols);
          const cw = Math.max(1, x1 - x0), chh = Math.max(1, y1 - y0);
          const cv = document.createElement('canvas');
          cv.width = cw; cv.height = chh;
          cv.getContext('2d').drawImage(img, x0, y0, cw, chh, 0, 0, cw, chh);
          slices.push({ canvas: cv, dataUrl: cv.toDataURL('image/png'), w: cw, h: chh });
        }
      }
      const pw = 360;
      const ph = Math.max(1, Math.round(sh * pw / sw));
      previewCanvas.width = pw; previewCanvas.height = ph;
      const pctx = previewCanvas.getContext('2d');
      pctx.clearRect(0, 0, pw, ph);
      pctx.drawImage(img, 0, 0, pw, ph);
      pctx.lineWidth = 2;
      const badgeR = Math.max(10, Math.min(pw / cols, ph / rows) * 0.13);
      let n = 1;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const x0 = Math.round(pw * c / cols), x1 = Math.round(pw * (c + 1) / cols);
          const y0 = Math.round(ph * r / rows), y1 = Math.round(ph * (r + 1) / rows);
          pctx.strokeStyle = 'rgba(255,255,255,.92)';
          pctx.strokeRect(x0 + 1, y0 + 1, Math.max(0, x1 - x0 - 2), Math.max(0, y1 - y0 - 2));
          pctx.strokeStyle = 'rgba(15,23,42,.28)'; pctx.lineWidth = 1;
          pctx.strokeRect(x0 + 2, y0 + 2, Math.max(0, x1 - x0 - 4), Math.max(0, y1 - y0 - 4));
          pctx.lineWidth = 2;
          const bx = x0 + 14 + badgeR, by = y0 + 14 + badgeR;
          pctx.beginPath(); pctx.arc(bx, by, badgeR, 0, Math.PI * 2);
          pctx.fillStyle = 'rgba(255,255,255,.92)'; pctx.fill();
          pctx.strokeStyle = 'rgba(15,23,42,.55)'; pctx.stroke();
          pctx.fillStyle = '#0f172a';
          pctx.font = `700 ${Math.max(11, Math.round(badgeR * 1.15))}px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif`;
          pctx.textAlign = 'center'; pctx.textBaseline = 'middle';
          pctx.fillText(String(n++), bx, by + 0.5);
        }
      }
      slicesEl.innerHTML = slices.map((s, i) => `<button type="button" class="it-slice-btn" data-slice="${i}">
        <img src="${s.dataUrl}" alt="切片 ${i + 1}" /><span class="it-slice-no">#${i + 1}</span>
      </button>`).join('');
      updateGridButtons();
    }

    // ---------- 无缝分屏状态 ----------
    const ratios = { '3:4': [3, 4], '4:5': [4, 5], '1:1': [1, 1], '9:16': [9, 16] };
    let nCount = 4, ratioKey = '3:4', zoom = 1, ox = 0, oy = 0, exportW = 1080;
    let rw = 3, rh = 4, totalW = 12, totalH = 4;
    let seamSlices = [];
    let toastLast = '';
    let demoIndex = 0;
    const editCanvas = $('#wf-edit-canvas', body);
    const trackEl = $('#wf-track', body);
    const dotsEl = $('#wf-dots', body);
    const stripEl = $('#wf-strip', body);
    const wfSaveBtn = $('#wf-save', body), wfZipBtn = $('#wf-zip', body);
    const zoomInput = $('#wf-zoom', body);

    function applyRatio() {
      [rw, rh] = ratios[ratioKey] || [3, 4];
      totalW = nCount * rw; totalH = rh;
    }
    function baseK() {
      if (!img) return 1;
      return Math.max(totalW / img.naturalWidth, totalH / img.naturalHeight);
    }
    function curK() { return baseK() * zoom; }
    function clampOffset() {
      if (!img) return;
      const k = curK();
      ox = Math.min(0, Math.max(totalW - img.naturalWidth * k, ox));
      oy = Math.min(0, Math.max(totalH - img.naturalHeight * k, oy));
    }
    function centerOffset() {
      if (!img) return;
      const k = curK();
      ox = (totalW - img.naturalWidth * k) / 2;
      oy = (totalH - img.naturalHeight * k) / 2;
      clampOffset();
    }
    function drawScene(ctx, ppu, sliceIndex) {
      if (!img) return;
      ctx.save();
      if (sliceIndex !== undefined && sliceIndex !== null) ctx.translate(-sliceIndex * rw * ppu, 0);
      const k = curK();
      ctx.drawImage(img, ox * ppu, oy * ppu, img.naturalWidth * k * ppu, img.naturalHeight * k * ppu);
      ctx.restore();
    }
    function renderEdit() {
      if (!img) return;
      const stage = $('.wf-stage', body);
      if (!stage) return;
      const cssW = Math.max(180, stage.clientWidth - 4);
      const ppuCss = cssW / totalW;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const cw = Math.max(1, Math.round(cssW * dpr));
      const ch = Math.max(1, Math.round(totalH * ppuCss * dpr));
      editCanvas.width = cw; editCanvas.height = ch;
      editCanvas.style.width = cssW + 'px'; editCanvas.style.height = Math.round(ch / dpr) + 'px';
      const ctx = editCanvas.getContext('2d');
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cw, ch);
      const ppu = cw / totalW;
      drawScene(ctx, ppu);
      for (let i = 1; i < nCount; i++) {
        const x = i * rw * ppu;
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, ch);
        ctx.lineWidth = Math.max(2, dpr * 1.5);
        ctx.strokeStyle = 'rgba(15,23,42,.55)'; ctx.stroke();
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, ch);
        ctx.lineWidth = Math.max(1, dpr * 0.8);
        ctx.strokeStyle = 'rgba(255,255,255,.95)'; ctx.stroke();
      }
      const badgeR = Math.max(10, Math.min(ch / totalH * rh * 0.11, 18 * dpr));
      for (let i = 0; i < nCount; i++) {
        const bx = (i + 0.5) * rw * ppu, by = badgeR + 8 * dpr;
        ctx.beginPath(); ctx.arc(bx, by, badgeR, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255,255,255,.94)'; ctx.fill();
        ctx.strokeStyle = 'rgba(15,23,42,.55)'; ctx.lineWidth = dpr; ctx.stroke();
        ctx.fillStyle = '#0f172a'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.font = `700 ${Math.round(badgeR * 1.15)}px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif`;
        ctx.fillText(String(i + 1), bx, by + 1);
      }
      const status = $('#wf-status', body);
      if (status) status.textContent = `原图 ${img.naturalWidth}×${img.naturalHeight} · 整幅 ${totalW}:${totalH} · 每张 ${exportW}×${Math.round(exportW * rh / rw)}px`;
    }
    function sliceCanvas(i, width) {
      const cv = document.createElement('canvas');
      cv.width = width; cv.height = Math.max(1, Math.round(width * rh / rw));
      const cx = cv.getContext('2d');
      cx.fillStyle = '#ffffff'; cx.fillRect(0, 0, cv.width, cv.height);
      drawScene(cx, width / rw, i);
      return cv;
    }
    function renderSeam() {
      if (!img) return;
      applyRatio(); clampOffset();
      renderEdit();
      const phoneW = Math.min(260, Math.max(140, (body.clientWidth || 320) * 0.56));
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      trackEl.innerHTML = '';
      dotsEl.innerHTML = '';
      for (let i = 0; i < nCount; i++) {
        const cv = sliceCanvas(i, Math.round(phoneW * dpr));
        cv.style.width = '100%'; cv.style.height = 'auto'; cv.style.display = 'block';
        const pane = document.createElement('div');
        pane.className = 'wf-card'; pane.dataset.seamCard = String(i);
        pane.appendChild(cv);
        trackEl.appendChild(pane);
        const dot = document.createElement('button');
        dot.type = 'button'; dot.className = 'wf-dot' + (i === 0 ? ' is-on' : '');
        dot.dataset.dot = String(i); dot.setAttribute('aria-label', `第 ${i + 1} 张`);
        dotsEl.appendChild(dot);
      }
      const sw = 320;
      seamSlices = [];
      stripEl.innerHTML = '';
      for (let i = 0; i < nCount; i++) {
        const cv = sliceCanvas(i, sw);
        cv.className = 'wf-strip-canvas';
        const item = document.createElement('div');
        item.className = 'wf-slice';
        item.appendChild(cv);
        const info = { canvas: cv, fileName: `wufeng-${String(i + 1).padStart(2, '0')}.jpg`, i };
        seamSlices.push(info);
        const btn = document.createElement('button');
        btn.type = 'button'; btn.className = 'pt-secondary'; btn.textContent = `下载第 ${i + 1} 张`;
        btn.addEventListener('click', () => {
          const out = sliceCanvas(i, exportW);
          out.toBlob(b => { if (b) downloadBlob(b, info.fileName); }, 'image/jpeg', 0.95);
        });
        item.appendChild(btn);
        stripEl.appendChild(item);
      }
      const infoEl = $('#wf-slice-info', body);
      if (infoEl) infoEl.textContent = `共 ${nCount} 张 · 每张 ${exportW}×${Math.round(exportW * rh / rw)}px`;
      wfSaveBtn.disabled = false;
      wfSaveBtn.textContent = (window.onerlandSaveAllLabel || (n => `直接下载全部 (${n}张)`))(nCount);
      wfZipBtn.disabled = nCount < 2;
      wfZipBtn.classList.toggle('it-hidden', nCount < 2);
      zoomInput.value = String(zoom);
      $('#wf-zoom-out', body).textContent = zoom.toFixed(2) + '×';
      const pct = Math.round((zoom - 1) / 2.5 * 100);
      zoomInput.style.setProperty('--pct', pct + '%');
    }
    function setTab(tab) {
      activeTab = tab;
      $all('[data-grid-tab]', body).forEach(b => b.classList.toggle('is-on', b.dataset.gridTab === tab));
      $('#it-grid-panel', body).classList.toggle('it-hidden', tab !== 'grid');
      $('#wf-panel', body).classList.toggle('it-hidden', tab !== 'seam');
      if (tab === 'seam' && img) renderSeam();
      if (tab === 'grid' && img) renderGrid();
    }

    // 文件选择
    $('#it-grid-file', body).addEventListener('change', async ev => {
      const f = ev.target.files && ev.target.files[0];
      if (!f) return;
      try {
        if (objUrl) URL.revokeObjectURL(objUrl);
        const loaded = await loadImageFile(f);
        img = loaded.img; objUrl = loaded.url;
        $('#it-grid-info', body).textContent = `${f.name} · ${img.naturalWidth}×${img.naturalHeight}`;
        zoom = 1; applyRatio(); centerOffset();
        renderGrid(); renderSeam(); setTab(activeTab);
      } catch (err) {
        toast('图片读取失败，请换一张常见格式图片重试');
      }
      ev.target.value = '';
    });

    $all('[data-grid-tab]', body).forEach(btn => btn.addEventListener('click', () => setTab(btn.dataset.gridTab)));

    $('#it-grid-mode', body).addEventListener('change', ev => { mode = ev.target.value; renderGrid(); });
    slicesEl.addEventListener('click', ev => {
      const btn = ev.target.closest('[data-slice]');
      if (!btn) return;
      const i = Number(btn.dataset.slice), sl = slices[i];
      if (!sl) return;
      preview(sl.dataUrl, {
        title: `切片 #${i + 1}`, hint: '长按保存图片 / 也可点击下方下载',
        fileName: `grid-${String(i + 1).padStart(2, '0')}.png`, alt: `切片 ${i + 1}`
      });
    });
    async function zipSlices(items) {
      const JSZip = await loadJSZip();
      const zip = new JSZip();
      for (const it of items) zip.file(it.fileName, it.blob);
      return zip.generateAsync({ type: 'blob' });
    }
    gridSaveBtn.addEventListener('click', async () => {
      if (!slices.length) return toast('请先选择一张图片');
      const items = slices.map((s, i) => ({
        blob: dataUrlToBlob(s.dataUrl), url: s.dataUrl,
        fileName: `grid-${String(i + 1).padStart(2, '0')}.png`
      }));
      await saveAllImages(items, { title: '九宫格切图结果', prefix: 'grid' });
    });
    gridZipBtn.addEventListener('click', async () => {
      if (slices.length < 2) return toast('单张结果已直接保存，无需打包 ZIP');
      const old = gridZipBtn.textContent; gridZipBtn.disabled = true;
      try {
        gridZipBtn.textContent = '加载打包组件…';
        const items = slices.map((s, i) => ({ blob: dataUrlToBlob(s.dataUrl), fileName: `grid-${String(i + 1).padStart(2, '0')}.png` }));
        gridZipBtn.textContent = '打包中…';
        const blob = await zipSlices(items);
        downloadBlob(blob, `grid-${Date.now()}.zip`);
        toast('已生成 ZIP 压缩包');
      } catch (err) { toast(err && err.message ? err.message : '打包失败，请重试'); }
      finally { gridZipBtn.disabled = false; gridZipBtn.textContent = old; }
    });

    // ---------- 无缝分屏交互 ----------
    function renderAllSeam() { renderSeam(); }
    $('#wf-ratio', body).addEventListener('change', ev => {
      ratioKey = ev.target.value; applyRatio(); zoom = 1; centerOffset(); renderAllSeam();
    });
    $('#wf-n', body).addEventListener('change', ev => {
      if (!img) { nCount = Number(ev.target.value); applyRatio(); return; }
      const oldK = curK();
      const centerX = (totalW / 2 - ox) / oldK;
      const centerY = (totalH / 2 - oy) / oldK;
      nCount = Number(ev.target.value); applyRatio();
      const newK = curK();
      ox = totalW / 2 - centerX * newK;
      oy = totalH / 2 - centerY * newK;
      clampOffset(); renderAllSeam();
    });
    $('#wf-export-w', body).addEventListener('change', ev => {
      exportW = Number(ev.target.value); renderAllSeam();
    });
    zoomInput.addEventListener('input', ev => {
      zoom = Math.max(1, Math.min(3.5, Number(ev.target.value) || 1));
      if (img) { centerOffset(); renderAllSeam(); }
    });
    $('#wf-reset', body).addEventListener('click', () => {
      if (!img) return;
      zoom = 1; centerOffset(); renderAllSeam(); toast('已居中重置');
    });

    function renderEditLive() {
      renderEdit();
      zoomInput.value = String(zoom);
      $('#wf-zoom-out', body).textContent = zoom.toFixed(2) + '×';
      zoomInput.style.setProperty('--pct', Math.round((zoom - 1) / 2.5 * 100) + '%');
    }
    // 编辑区拖动 / 双指捏合 / 滚轮缩放
    const pointers = new Map();
    let dragBase = null, pinchBase = null;
    editCanvas.addEventListener('pointerdown', ev => {
      if (!img) return;
      editCanvas.setPointerCapture && editCanvas.setPointerCapture(ev.pointerId);
      pointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
      if (pointers.size === 1) {
        dragBase = { x: ev.clientX, y: ev.clientY, ox, oy };
        pinchBase = null;
      } else if (pointers.size === 2) {
        const pts = [...pointers.values()];
        const rect = editCanvas.getBoundingClientRect();
        const midX = (pts[0].x + pts[1].x) / 2, midY = (pts[0].y + pts[1].y) / 2;
        const wx = (midX - rect.left) / Math.max(1, rect.width) * totalW;
        const wy = (midY - rect.top) / Math.max(1, rect.height) * totalH;
        pinchBase = {
          dist: Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1,
          zoom, k: curK(), ox, oy, wx, wy
        };
        dragBase = null;
      }
    });
    editCanvas.addEventListener('pointermove', ev => {
      if (!img || !pointers.has(ev.pointerId)) return;
      pointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
      const rect = editCanvas.getBoundingClientRect();
      if (pointers.size === 2 && pinchBase) {
        const pts = [...pointers.values()];
        const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1;
        const newZoom = Math.max(1, Math.min(3.5, pinchBase.zoom * dist / pinchBase.dist));
        const newK = baseK() * newZoom;
        ox = pinchBase.wx - (pinchBase.wx - pinchBase.ox) * newK / pinchBase.k;
        oy = pinchBase.wy - (pinchBase.wy - pinchBase.oy) * newK / pinchBase.k;
        zoom = newZoom; clampOffset(); renderEditLive();
      } else if (dragBase) {
        const dx = (ev.clientX - dragBase.x) / Math.max(1, rect.width) * totalW;
        const dy = (ev.clientY - dragBase.y) / Math.max(1, rect.height) * totalH;
        ox = dragBase.ox + dx; oy = dragBase.oy + dy;
        clampOffset(); renderEditLive();
      }
    });
    function endPointer(ev) {
      pointers.delete(ev.pointerId);
      if (pointers.size < 2) pinchBase = null;
      if (pointers.size === 1) {
        const p = [...pointers.values()][0];
        dragBase = { x: p.x, y: p.y, ox, oy };
      } else if (pointers.size === 0) dragBase = null;
      if (pointers.size === 0 && img) renderSeam();
    }
    editCanvas.addEventListener('pointerup', endPointer);
    editCanvas.addEventListener('pointercancel', endPointer);
    editCanvas.addEventListener('wheel', ev => {
      if (!img) return;
      ev.preventDefault();
      const rect = editCanvas.getBoundingClientRect();
      const wx = (ev.clientX - rect.left) / Math.max(1, rect.width) * totalW;
      const wy = (ev.clientY - rect.top) / Math.max(1, rect.height) * totalH;
      const oldK = curK();
      const factor = ev.deltaY < 0 ? 1.08 : 1 / 1.08;
      zoom = Math.max(1, Math.min(3.5, zoom * factor));
      const newK = baseK() * zoom;
      ox = wx - (wx - ox) * newK / oldK;
      oy = wy - (wy - oy) * newK / oldK;
      clampOffset(); renderEditLive();
    }, { passive: false });

    // 拖放选图
    const wfStage = $('.wf-stage', body);
    if (wfStage) {
      wfStage.addEventListener('dragover', ev => { ev.preventDefault(); });
      wfStage.addEventListener('drop', async ev => {
        ev.preventDefault();
        const f = ev.dataTransfer && ev.dataTransfer.files && ev.dataTransfer.files[0];
        if (!f || !f.type.startsWith('image/')) return toast('请拖入一张图片文件');
        try {
          if (objUrl) URL.revokeObjectURL(objUrl);
          const loaded = await loadImageFile(f);
          img = loaded.img; objUrl = loaded.url;
          $('#it-grid-info', body).textContent = `${f.name} · ${img.naturalWidth}×${img.naturalHeight}`;
          zoom = 1; applyRatio(); centerOffset(); renderAllSeam();
        } catch (err) { toast('图片读取失败，请换一张图片重试'); }
      });
    }

    // 手机预览横滑 + 自动演示
    function updateDots(idx) {
      demoIndex = Math.max(0, Math.min(nCount - 1, idx));
      $all('.wf-dot', body).forEach((d, i) => d.classList.toggle('is-on', i === demoIndex));
    }
    trackEl.addEventListener('scroll', () => {
      const w = trackEl.clientWidth || 1;
      updateDots(Math.round(trackEl.scrollLeft / w));
    }, { passive: true });
    dotsEl.addEventListener('click', ev => {
      const d = ev.target.closest('[data-dot]');
      if (!d) return;
      stopDemo();
      trackEl.scrollTo({ left: Number(d.dataset.dot) * trackEl.clientWidth, behavior: 'smooth' });
    });
    function stopDemo() {
      if (rafDemo) cancelAnimationFrame(rafDemo);
      rafDemo = 0;
    }
    function runDemo() {
      if (!img || activeTab !== 'seam') return;
      stopDemo();
      const w = trackEl.clientWidth || 1;
      const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (reduce) { trackEl.scrollTo({ left: 0 }); return; }
      let idx = Math.round(trackEl.scrollLeft / w);
      let start = 0;
      const duration = 950, hold = 500;
      let phase = 'hold', phaseStart = performance.now();
      const easeInOutQuad = t => t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      function step(now) {
        if (!rafDemo) return;
        if (!trackEl.isConnected) { rafDemo = 0; return; }
        if (phase === 'hold') {
          if (now - phaseStart >= hold) {
            phase = 'slide'; start = now;
            idx = idx >= nCount - 1 ? 0 : idx + 1;
          }
        } else {
          const p = Math.min(1, (now - start) / duration);
          const from = (idx === 0 ? nCount - 1 : idx - 1) * w;
          const to = idx * w;
          trackEl.scrollLeft = from + (to - from) * easeInOutQuad(p);
          if (p >= 1) { trackEl.scrollLeft = to; updateDots(idx); phase = 'hold'; phaseStart = now; }
        }
        rafDemo = requestAnimationFrame(step);
      }
      rafDemo = requestAnimationFrame(step);
    }
    $('#wf-demo-btn', body).addEventListener('click', () => {
      if (!img) return toast('请先选择一张图片');
      if (rafDemo) { stopDemo(); toast('已停止自动演示'); return; }
      rafDemo = requestAnimationFrame(() => { rafDemo = requestAnimationFrame(runDemo); });
    });
    ['pointerdown', 'wheel', 'touchstart'].forEach(evName => trackEl.addEventListener(evName, () => stopDemo(), { passive: true }));

    wfSaveBtn.addEventListener('click', async () => {
      if (!img) return toast('请先选择一张图片');
      applyRatio(); clampOffset();
      const items = [];
      for (let i = 0; i < nCount; i++) {
        const out = sliceCanvas(i, exportW);
        const blob = await new Promise(res => out.toBlob(res, 'image/jpeg', 0.95));
        if (blob) items.push({ blob, fileName: `wufeng-${String(i + 1).padStart(2, '0')}.jpg`, url: out.toDataURL('image/jpeg', 0.82) });
      }
      await saveAllImages(items, { title: '无缝分屏结果', prefix: 'wufeng' });
    });
    wfZipBtn.addEventListener('click', async () => {
      if (!img || nCount < 2) return toast('请先选择图片');
      const old = wfZipBtn.textContent; wfZipBtn.disabled = true;
      try {
        wfZipBtn.textContent = '加载打包组件…';
        const items = [];
        for (let i = 0; i < nCount; i++) {
          const out = sliceCanvas(i, exportW);
          const blob = await new Promise(res => out.toBlob(res, 'image/jpeg', 0.95));
          if (blob) items.push({ blob, fileName: `wufeng-${String(i + 1).padStart(2, '0')}.jpg` });
        }
        wfZipBtn.textContent = '打包中…';
        const blob = await zipSlices(items);
        downloadBlob(blob, `wufeng-${Date.now()}.zip`);
        toast('已生成 ZIP 压缩包');
      } catch (err) { toast(err && err.message ? err.message : '打包失败，请重试'); }
      finally { wfZipBtn.disabled = false; wfZipBtn.textContent = old; }
    });

    const onGridResize = () => { if (activeTab === 'seam' && img) renderSeam(); };
    window.addEventListener('resize', onGridResize);

    return () => {
      stopDemo();
      window.removeEventListener('resize', onGridResize);
      if (objUrl) URL.revokeObjectURL(objUrl);
    };
  }

  // ================= Tool 3: 批量水印 & 修图 =================
  function drawWatermark(ctx, w, h, s, logoImg) {
    ctx.save();
    ctx.globalAlpha = s.opacity;
    const fontPx = Math.max(14, Math.round(w * (s.size / 100) * 0.12));
    const gapPx = Math.max(10, s.gap * (w / 720));
    const margin = Math.max(14, Math.round(w * 0.035));
    ctx.shadowColor = 'rgba(15,23,42,.55)';
    ctx.shadowBlur = Math.max(2, fontPx * 0.12);
    ctx.shadowOffsetY = 1;
    if (s.type === 'text') {
      const text = (s.text || '').trim() || 'ONERLAND';
      ctx.font = `700 ${fontPx}px -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif`;
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      if (s.mode === 'corner') {
        ctx.textAlign = 'right';
        ctx.textBaseline = 'bottom';
        ctx.translate(w - margin, h - margin);
        ctx.rotate(s.rad);
        ctx.fillText(text, 0, 0);
      } else {
        ctx.translate(w / 2, h / 2);
        ctx.rotate(s.rad);
        const tw = ctx.measureText(text).width;
        const stepX = Math.max(40, tw + gapPx * 2);
        const stepY = Math.max(32, fontPx * 2.6 + gapPx);
        const diag = Math.hypot(w, h) + Math.max(tw, stepX);
        for (let y = -diag; y <= diag; y += stepY) {
          for (let x = -diag; x <= diag; x += stepX) ctx.fillText(text, x, y);
        }
      }
    } else if (logoImg) {
      ctx.globalCompositeOperation = s.blend || 'source-over';
      const lw = Math.max(24, Math.round(w * (s.size / 100) * 0.6));
      const lh = Math.max(12, Math.round(lw * logoImg.naturalHeight / Math.max(1, logoImg.naturalWidth)));
      if (s.mode === 'corner') {
        const pos = s.logoPos || { x: 0.88, y: 0.88 };
        const cx = Math.max(lw / 2 + 2, Math.min(w - lw / 2 - 2, w * pos.x));
        const cy = Math.max(lh / 2 + 2, Math.min(h - lh / 2 - 2, h * pos.y));
        ctx.translate(cx, cy);
        ctx.rotate(s.rad);
        ctx.drawImage(logoImg, -lw / 2, -lh / 2, lw, lh);
      } else {
        ctx.translate(w / 2, h / 2);
        ctx.rotate(s.rad);
        const stepX = lw + gapPx;
        const stepY = lh + gapPx * 1.4;
        const diag = Math.hypot(w, h) + lw + lh;
        for (let y = -diag; y <= diag; y += stepY) {
          for (let x = -diag; x <= diag; x += stepX) {
            ctx.drawImage(logoImg, x - lw / 2, y - lh / 2, lw, lh);
          }
        }
      }
    }
    ctx.restore();
  }

  async function processWatermarkFile(file, s, logoImg) {
    const loaded = await loadImageFile(file);
    try {
      const img = loaded.img;
      const w = img.naturalWidth, h = img.naturalHeight;
      const canvas = document.createElement('canvas');
      canvas.width = w; canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('浏览器不支持 Canvas');
      ctx.drawImage(img, 0, 0, w, h);
      drawWatermark(ctx, w, h, s, logoImg);
      const isPng = file.type === 'image/png';
      const blob = await canvasToBlob(canvas, isPng ? 'image/png' : 'image/jpeg', isPng ? undefined : 0.92);
      const base = file.name.replace(/\.[^.]+$/, '');
      return {
        blob,
        url: URL.createObjectURL(blob),
        fileName: `${base}-watermarked.${isPng ? 'png' : 'jpg'}`
      };
    } finally {
      URL.revokeObjectURL(loaded.url);
    }
  }

  function openWatermark(body) {
    body.innerHTML = `${localNote()}
      <div class="it-file-row">
        <label class="it-file-btn"><input type="file" id="it-wm-files" accept="image/*" multiple />选择图片（不限张数）</label>
        <span class="it-muted" id="it-wm-count">未选择图片</span>
      </div>
      <div class="it-panel">
        <div class="pt-label">水印设置</div>
        <div class="it-radio-row">
          <label><input type="radio" name="it-wm-type" value="text" checked /> 文字水印</label>
          <label><input type="radio" name="it-wm-type" value="logo" /> 本地 Logo 图片水印</label>
        </div>
        <div class="it-control-grid">
          <label class="it-field"><span class="pt-label">水印文字</span><input type="text" id="it-wm-text" value="ONERLAND" maxlength="40" /></label>
          <div class="it-field"><span class="pt-label">本地 Logo 图片（可选）</span><span class="it-file-row"><label class="it-file-btn"><input type="file" id="it-wm-logo" accept="image/*" />选择 Logo 图片</label><span class="it-muted" id="it-wm-logo-name">未选择</span></span></div>
        </div>
                <div class="it-radio-row">
          <label><input type="radio" name="it-wm-mode" value="corner" checked /> 角落角标</label>
          <label><input type="radio" name="it-wm-mode" value="tile" /> 全图斜向平铺防盗</label>
        </div>
        ${rangeRow('it-wm-opacity', '透明度', 10, 100, 35, '%')}
        ${rangeRow('it-wm-size', '字号 / 大小', 10, 100, 30, '')}
        ${rangeRow('it-wm-rotate', '旋转角度', -45, 45, -25, '°')}
        ${rangeRow('it-wm-gap', '平铺间距', 20, 200, 80, '')}
        <div class="it-field">
          <span class="pt-label">Logo 混合模式（仅图片水印生效）</span>
          <div class="wf-blend-row" id="it-wm-blend-row">
            <button type="button" class="wf-blend-chip is-on" data-blend="source-over">正常</button>
            <button type="button" class="wf-blend-chip" data-blend="overlay">叠加</button>
            <button type="button" class="wf-blend-chip" data-blend="soft-light">柔光</button>
            <button type="button" class="wf-blend-chip" data-blend="screen">滤色</button>
            <button type="button" class="wf-blend-chip" data-blend="multiply">正片叠底</button>
          </div>
        </div>
      </div>
      <div class="it-panel" id="it-wm-preview-panel">
        <div class="pt-label">Logo 位置预览（切换 Logo 水印 + 角落角标后，可按住 Logo 直接拖动）</div>
        <div class="wf-preview-stage" id="it-wm-preview-stage">
          <canvas id="it-wm-preview" class="wf-preview-canvas"></canvas>
          <span id="it-wm-preview-empty" class="wf-preview-empty">选择图片与 Logo 后可在这里拖动 Logo 调整位置</span>
        </div>
        <div class="pt-row wf-corner-row" id="it-wm-pos-presets">
          <button type="button" class="pt-secondary" data-wmpos="tl">左上</button>
          <button type="button" class="pt-secondary" data-wmpos="tr">右上</button>
          <button type="button" class="pt-secondary" data-wmpos="center">居中</button>
          <button type="button" class="pt-secondary" data-wmpos="bl">左下</button>
          <button type="button" class="pt-secondary" data-wmpos="br">右下</button>
        </div>
        <span class="it-muted" id="it-wm-pos-hint">当前 Logo 位置：右下角（x 88% / y 88%）</span>
      </div>
      <div class="pt-row">
        <button type="button" class="pt-primary" id="it-wm-process">开始处理</button>
        <button type="button" class="pt-secondary" id="it-wm-save" disabled>一键保存全部 (0张)</button>
        <button type="button" class="pt-secondary it-hidden" id="it-wm-zip" disabled>打包 ZIP</button>
        <span class="it-muted" id="it-wm-progress">等待选择图片</span>
      </div>
      <div id="it-wm-results" class="it-slices"></div>
      <div class="it-muted">浏览器本地队列逐张异步处理（防止手机内存暴涨），导出自动清除 EXIF；点击结果可单张预览保存。</div>`;

    let files = [];
    let logoImg = null;
    let logoUrl = '';
    let previewImg = null;
    let previewUrl = '';
    let logoPos = { x: 0.88, y: 0.88 };
    let dragWm = null;
    let results = [];
    let blendMode = 'source-over';
    const wmPreviewCanvas = $('#it-wm-preview', body);
    const wmPreviewStage = $('#it-wm-preview-stage', body);
    const wmPreviewEmpty = $('#it-wm-preview-empty', body);
    const wmPosHint = $('#it-wm-pos-hint', body);
    const wmPreviewCtx = wmPreviewCanvas ? wmPreviewCanvas.getContext('2d') : null;
    const resultsEl = $('#it-wm-results', body);
    const progressEl = $('#it-wm-progress', body);
    const saveBtn = $('#it-wm-save', body);
    const zipBtn = $('#it-wm-zip', body);

    function updateWmSaveButtons() {
      const n = results.length;
      saveBtn.disabled = !n;
      saveBtn.textContent = (window.onerlandSaveAllLabel || (n => `直接下载全部 (${n}张)`))(n);
      zipBtn.disabled = n < 2;
      zipBtn.classList.toggle('it-hidden', n < 2);
    }
    function revokeResults() {
      results.forEach(r => { if (r.url && r.url.startsWith('blob:')) URL.revokeObjectURL(r.url); });
      results = [];
      resultsEl.innerHTML = '';
      updateWmSaveButtons();
    }
    function updateWmPosHint() {
      if (!wmPosHint) return;
      let name = '自定义';
      const near = (v, t) => Math.abs(v - t) < 0.08;
      if (near(logoPos.x, 0.12) && near(logoPos.y, 0.12)) name = '左上';
      else if (near(logoPos.x, 0.88) && near(logoPos.y, 0.12)) name = '右上';
      else if (near(logoPos.x, 0.12) && near(logoPos.y, 0.88)) name = '左下';
      else if (near(logoPos.x, 0.88) && near(logoPos.y, 0.88)) name = '右下';
      else if (near(logoPos.x, 0.5) && near(logoPos.y, 0.5)) name = '居中';
      wmPosHint.textContent = `当前 Logo 位置：${name}（x ${Math.round(logoPos.x * 100)}% / y ${Math.round(logoPos.y * 100)}%）`;
    }
    function renderWmPreview() {
      if (!wmPreviewCanvas || !wmPreviewCtx) return;
      if (!previewImg) {
        wmPreviewCanvas.width = 0; wmPreviewCanvas.height = 0;
        wmPreviewCanvas.classList.add('it-hidden');
        if (wmPreviewEmpty) wmPreviewEmpty.classList.remove('it-hidden');
        return;
      }
      const maxDim = 560;
      const iw = previewImg.naturalWidth || 1, ih = previewImg.naturalHeight || 1;
      const sc = Math.min(1, maxDim / Math.max(iw, ih));
      const w = Math.max(2, Math.round(iw * sc)), h = Math.max(2, Math.round(ih * sc));
      wmPreviewCanvas.width = w; wmPreviewCanvas.height = h;
      wmPreviewCanvas.classList.remove('it-hidden');
      if (wmPreviewEmpty) wmPreviewEmpty.classList.add('it-hidden');
      wmPreviewCtx.clearRect(0, 0, w, h);
      wmPreviewCtx.drawImage(previewImg, 0, 0, w, h);
      const s = readSettings();
      if ((s.type === 'logo' && logoImg) || s.type === 'text') {
        try { drawWatermark(wmPreviewCtx, w, h, s, logoImg); } catch (e) {}
      }
      updateWmPosHint();
    }
    function wmPointerPos(ev) {
      const r = wmPreviewCanvas.getBoundingClientRect();
      return {
        x: (ev.clientX - r.left) / Math.max(1, r.width),
        y: (ev.clientY - r.top) / Math.max(1, r.height),
        px: ev.clientX - r.left, py: ev.clientY - r.top,
        rw: r.width, rh: r.height
      };
    }
    function hitWmLogo(ev) {
      if (!logoImg || !wmPreviewCanvas || !wmPreviewCanvas.width) return false;
      const s = readSettings();
      if (s.type !== 'logo' || s.mode !== 'corner') return false;
      const p = wmPointerPos(ev);
      const lw = Math.max(24, Math.round(wmPreviewCanvas.width * (s.size / 100) * 0.6));
      const lh = Math.max(12, Math.round(lw * logoImg.naturalHeight / Math.max(1, logoImg.naturalWidth)));
      const cx = p.x * p.rw, cy = p.y * p.rh;
      const lx = logoPos.x * p.rw, ly = logoPos.y * p.rh;
      return Math.abs(cx - lx) <= lw / 2 + 14 && Math.abs(cy - ly) <= lh / 2 + 14;
    }
    if (wmPreviewCanvas) {
      wmPreviewCanvas.addEventListener('pointerdown', ev => {
        if (!hitWmLogo(ev)) return;
        ev.preventDefault();
        try { wmPreviewCanvas.setPointerCapture(ev.pointerId); } catch (e) {}
        const p = wmPointerPos(ev);
        dragWm = { dx: logoPos.x - p.x, dy: logoPos.y - p.y, pointerId: ev.pointerId };
        wmPreviewStage && wmPreviewStage.classList.add('is-dragging');
      });
      wmPreviewCanvas.addEventListener('pointermove', ev => {
        if (!dragWm) return;
        ev.preventDefault();
        const p = wmPointerPos(ev);
        logoPos = {
          x: Math.max(0.02, Math.min(0.98, p.x + dragWm.dx)),
          y: Math.max(0.02, Math.min(0.98, p.y + dragWm.dy))
        };
        renderWmPreview();
      });
      const endWmDrag = ev => {
        if (!dragWm) return;
        if (ev && ev.preventDefault) ev.preventDefault();
        dragWm = null;
        wmPreviewStage && wmPreviewStage.classList.remove('is-dragging');
      };
      wmPreviewCanvas.addEventListener('pointerup', endWmDrag);
      wmPreviewCanvas.addEventListener('pointercancel', endWmDrag);
    }
    $('#it-wm-pos-presets', body).addEventListener('click', ev => {
      const btn = ev.target.closest('[data-wmpos]');
      if (!btn) return;
      const spots = { tl: [0.12, 0.12], tr: [0.88, 0.12], center: [0.5, 0.5], bl: [0.12, 0.88], br: [0.88, 0.88] };
      const sp = spots[btn.dataset.wmpos] || spots.br;
      logoPos = { x: sp[0], y: sp[1] };
      renderWmPreview();
    });
    $('#it-wm-blend-row', body).addEventListener('click', ev => {
      const btn = ev.target.closest('[data-blend]');
      if (!btn) return;
      blendMode = btn.dataset.blend || 'source-over';
      $all('[data-blend]', body).forEach(b => b.classList.toggle('is-on', b === btn));
      renderWmPreview();
    });

    function renderResults() {
      resultsEl.innerHTML = results.map((r, i) => `<button type="button" class="it-slice-btn" data-wm-result="${i}">
        <img src="${r.url}" alt="处理结果 ${i + 1}" />
        <span class="it-slice-no">#${i + 1}</span>
      </button>`).join('');
    }

    $('#it-wm-files', body).addEventListener('change', async ev => {
      files = Array.from(ev.target.files || []);
      revokeResults();
      $('#it-wm-count', body).textContent = files.length ? `已选择 ${files.length} 张` : '未选择图片';
      progressEl.textContent = files.length ? `待处理 ${files.length} 张` : '等待选择图片';
      ev.target.value = '';
      if (previewUrl) { URL.revokeObjectURL(previewUrl); previewUrl = ''; }
      previewImg = null;
      if (files.length) {
        try {
          const loaded = await loadImageBlob(files[0]);
          previewImg = loaded.img; previewUrl = loaded.url;
        } catch (e) { toast('首张预览读取失败，仍可继续处理'); }
      }
      renderWmPreview();
    });

    $('#it-wm-logo', body).addEventListener('change', async ev => {
      const f = ev.target.files && ev.target.files[0];
      if (!f) return;
      try {
        if (logoUrl) URL.revokeObjectURL(logoUrl);
        const loaded = await loadImageFile(f);
        logoImg = loaded.img; logoUrl = loaded.url;
        $('#it-wm-logo-name', body).textContent = f.name;
        const radio = $('input[name="it-wm-type"][value="logo"]', body);
        if (radio) radio.checked = true;
        renderWmPreview();
      } catch (err) {
        toast('Logo 图片读取失败');
      }
      ev.target.value = '';
    });

    function readSettings() {
      const type = ($('input[name="it-wm-type"]:checked', body) || {}).value || 'text';
      const mode = ($('input[name="it-wm-mode"]:checked', body) || {}).value || 'corner';
      return {
        type, mode,
        text: $('#it-wm-text', body).value || 'ONERLAND',
        opacity: Number($('#it-wm-opacity', body).value) / 100,
        size: Number($('#it-wm-size', body).value),
        rad: Number($('#it-wm-rotate', body).value) * Math.PI / 180,
        gap: Number($('#it-wm-gap', body).value),
        blend: blendMode,
        logoPos: { x: logoPos.x, y: logoPos.y }
      };
    }

    ['it-wm-opacity', 'it-wm-size', 'it-wm-rotate', 'it-wm-gap'].forEach(id => {
      bindRange(body, id, id === 'it-wm-opacity' ? '%' : (id === 'it-wm-rotate' ? '°' : ''));
      const el = $('#' + id, body);
      if (el) el.addEventListener('input', renderWmPreview);
    });
    body.addEventListener('change', ev => {
      if (ev.target && /name="it-wm-(type|mode)"/.test(ev.target.name || '')) renderWmPreview();
    });

    $('#it-wm-process', body).addEventListener('click', async () => {
      if (!files.length) return toast('请先选择至少一张图片');
      const s = readSettings();
      if (s.type === 'logo' && !logoImg) return toast('请先选择 Logo 图片，或切换为文字水印');
      if (s.type === 'text' && !String(s.text || '').trim()) return toast('请输入水印文字');
      const btn = $('#it-wm-process', body);
      revokeResults();
      btn.disabled = true;
      updateWmSaveButtons();
      try {
        for (let i = 0; i < files.length; i++) {
          progressEl.textContent = `处理中 ${i + 1} / ${files.length}`;
          await tick();
          try {
            const res = await processWatermarkFile(files[i], s, logoImg);
            results.push(res);
            renderResults();
          } catch (err) {
            toast(`${files[i].name} 处理失败：${err && err.message ? err.message : '已跳过'}`);
          }
        }
        progressEl.textContent = results.length ? `已完成 ${results.length} / ${files.length}` : '处理失败，请检查图片';
        updateWmSaveButtons();
      } finally {
        btn.disabled = false;
      }
    });

    resultsEl.addEventListener('click', ev => {
      const btn = ev.target.closest('[data-wm-result]');
      if (!btn) return;
      const r = results[Number(btn.dataset.wmResult)];
      if (!r) return;
      preview(r.url, {
        title: `水印修图结果 #${Number(btn.dataset.wmResult) + 1}`,
        hint: '长按保存图片 / 也可点击下方下载',
        fileName: r.fileName,
        alt: '批量水印修图结果'
      });
    });

    saveBtn.addEventListener('click', async () => {
      if (!results.length) return toast('请先点击「开始处理」');
      await saveAllImages(results.map(r => ({ blob: r.blob, url: r.url, fileName: r.fileName })), {
        title: '批量水印结果', prefix: 'watermark'
      });
    });
    zipBtn.addEventListener('click', async () => {
      if (results.length < 2) return toast('单张结果已直接保存，无需打包 ZIP');
      const old = zipBtn.textContent;
      zipBtn.disabled = true;
      try {
        zipBtn.textContent = '加载打包组件…';
        const JSZip = await loadJSZip();
        zipBtn.textContent = '打包中…';
        const zip = new JSZip();
        results.forEach((r, i) => {
          zip.file(`${String(i + 1).padStart(2, '0')}-${r.fileName}`, r.blob);
        });
        const blob = await zip.generateAsync({ type: 'blob' });
        downloadBlob(blob, `watermark-${Date.now()}.zip`);
        toast('已生成 ZIP 压缩包');
      } catch (err) {
        toast(err && err.message ? err.message : '打包失败，请重试');
      } finally {
        updateWmSaveButtons();
        zipBtn.textContent = old;
      }
    });

    renderWmPreview();
    return () => {
      revokeResults();
      if (logoUrl) URL.revokeObjectURL(logoUrl);
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }

  // ================= Tool 4: 隐私洗图（清 EXIF） =================
  function readIfd(view, tiffStart, rel, little) {
    const map = {};
    if (!rel) return map;
    const abs = tiffStart + rel;
    if (abs < tiffStart || abs + 2 > view.byteLength) return map;
    const count = view.getUint16(abs, little);
    const sizes = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 };
    for (let i = 0; i < count; i++) {
      const entry = abs + 2 + i * 12;
      if (entry + 12 > view.byteLength) break;
      const tag = view.getUint16(entry, little);
      const type = view.getUint16(entry + 2, little);
      const num = view.getUint32(entry + 4, little);
      const unit = sizes[type] || 1;
      const total = unit * num;
      let valOff = entry + 8;
      if (total > 4) {
        const relOff = view.getUint32(entry + 8, little);
        valOff = tiffStart + relOff;
      }
      if (valOff >= 0 && valOff <= view.byteLength) map[tag] = { type, num, valOff };
    }
    return map;
  }

  function exifAscii(view, e, little) {
    if (!e) return '';
    let out = '';
    const max = Math.min(e.num || 0, 160);
    for (let i = 0; i < max; i++) {
      const pos = e.valOff + i;
      if (pos >= view.byteLength) break;
      const code = view.getUint8(pos);
      if (code === 0) break;
      out += String.fromCharCode(code);
    }
    return out.trim();
  }

  function exifLong(view, e, little) {
    if (!e) return 0;
    try {
      if (e.type === 3) return view.getUint16(e.valOff, little);
      return view.getUint32(e.valOff, little);
    } catch (err) { return 0; }
  }

  function exifRationals(view, e, little) {
    if (!e) return [];
    const arr = [];
    const n = Math.min(e.num || 0, 4);
    for (let i = 0; i < n; i++) {
      const pos = e.valOff + i * 8;
      if (pos + 8 > view.byteLength) break;
      const num = view.getUint32(pos, little);
      const den = view.getUint32(pos + 4, little);
      arr.push(den ? num / den : 0);
    }
    return arr;
  }

  function parseJpegPrivacy(buffer) {
    const view = new DataView(buffer);
    const empty = { supported: true, items: [] };
    if (view.byteLength < 4 || view.getUint16(0) !== 0xFFD8) return { supported: false, items: [] };
    let offset = 2;
    let tiffStart = -1;
    while (offset + 4 <= view.byteLength) {
      if (view.getUint8(offset) !== 0xFF) { offset++; continue; }
      let marker = view.getUint8(offset + 1);
      if (marker === 0xFF) { offset++; continue; }
      if (marker === 0xD8 || (marker >= 0xD0 && marker <= 0xD7)) { offset += 2; continue; }
      if (marker === 0xDA || marker === 0xD9) break;
      const len = view.getUint16(offset + 2);
      if (len < 2 || offset + 2 + len > view.byteLength) break;
      if (marker === 0xE1 && len >= 8) {
        const start = offset + 4;
        if (view.getUint32(start) === 0x45786966 && view.getUint16(start + 4) === 0) {
          tiffStart = start + 6;
          break;
        }
      }
      offset += 2 + len;
    }
    if (tiffStart < 0 || tiffStart + 8 > view.byteLength) return empty;
    try {
      const bom = view.getUint16(tiffStart);
      const little = bom === 0x4949;
      if (!little && bom !== 0x4D4D) return empty;
      if (view.getUint16(tiffStart + 2, little) !== 42) return empty;
      const ifd0 = readIfd(view, tiffStart, view.getUint32(tiffStart + 4, little), little);
      const items = [];
      const make = exifAscii(view, ifd0[0x010F], little);
      const model = exifAscii(view, ifd0[0x0110], little);
      const dt0 = exifAscii(view, ifd0[0x0132], little);
      const exifRel = exifLong(view, ifd0[0x8769], little);
      const exifIfd = readIfd(view, tiffStart, exifRel, little);
      const dt = exifAscii(view, exifIfd[0x9003], little) || exifAscii(view, exifIfd[0x9004], little) || dt0;
      const lens = exifAscii(view, exifIfd[0xA434], little) || exifAscii(view, exifIfd[0xA433], little);
      const serial = exifAscii(view, exifIfd[0xA431], little);
      const gpsRel = exifLong(view, ifd0[0x8825], little);
      const gps = readIfd(view, tiffStart, gpsRel, little);
      if (gpsRel && gps[2] && gps[4]) {
        const latRef = exifAscii(view, gps[1], little).toUpperCase();
        const lonRef = exifAscii(view, gps[3], little).toUpperCase();
        const lat = exifRationals(view, gps[2], little);
        const lon = exifRationals(view, gps[4], little);
        if (lat.length >= 3 && lon.length >= 3) {
          let latVal = lat[0] + lat[1] / 60 + lat[2] / 3600;
          let lonVal = lon[0] + lon[1] / 60 + lon[2] / 3600;
          if (latRef === 'S') latVal = -latVal;
          if (lonRef === 'W') lonVal = -lonVal;
          items.push({ label: 'GPS 定位坐标', value: `${latVal.toFixed(6)}, ${lonVal.toFixed(6)}` });
        }
      }
      if (dt) items.push({ label: '拍摄时间', value: dt });
      const device = [make, model].filter(Boolean).join(' ');
      if (device) items.push({ label: '设备型号', value: device });
      if (lens) items.push({ label: '镜头型号', value: lens });
      if (serial) items.push({ label: '设备序列号', value: serial });
      return { supported: true, items };
    } catch (err) {
      return empty;
    }
  }

  function openPrivacy(body) {
    body.innerHTML = `${localNote()}
      <div class="it-file-row">
        <label class="it-file-btn"><input type="file" id="it-pv-files" accept="image/*" multiple />选择原图（可批量多选）</label>
        <span class="it-muted" id="it-pv-count">未选择图片</span>
      </div>
      <div class="pt-row">
        <button type="button" class="pt-primary" id="it-pv-clear" disabled>一键清除</button>
        <button type="button" class="pt-secondary" id="it-pv-save" disabled>一键保存全部 (0张)</button>
        <button type="button" class="pt-secondary it-hidden" id="it-pv-zip" disabled>打包 ZIP</button>
        <span class="it-muted" id="it-pv-status">选择图片后自动检测 JPEG 元数据隐私项</span>
      </div>
      <div id="it-pv-list" class="it-privacy-list"></div>
      <div id="it-pv-results" class="it-slices"></div>
      <div class="it-muted">检测 GPS 定位坐标、拍摄时间、设备/镜头型号等；清除通过 Canvas 重绘导出无元数据图片，原始文件不会被修改。</div>`;

    let items = [];
    const listEl = $('#it-pv-list', body);
    const resultsEl = $('#it-pv-results', body);
    const statusEl = $('#it-pv-status', body);
    const clearBtn = $('#it-pv-clear', body);
    const saveBtn = $('#it-pv-save', body);
    const zipBtn = $('#it-pv-zip', body);
    function updatePvSaveButtons() {
      const done = items.filter(it => it.status === 'cleared' && it.blob);
      saveBtn.disabled = !done.length;
      saveBtn.textContent = (window.onerlandSaveAllLabel || (n => `直接下载全部 (${n}张)`))(done.length);
      zipBtn.disabled = done.length < 2;
      zipBtn.classList.toggle('it-hidden', done.length < 2);
    }

    function renderList() {
      listEl.innerHTML = items.map(it => {
        let tags = '';
        if (it.status === 'pending') tags = '<span class="it-tag">检测中…</span>';
        else if (it.items.length) {
          tags = it.items.map(x => `<span class="it-tag it-tag-warn">${esc(x.label)}：${esc(x.value)}</span>`).join('');
        } else {
          tags = `<span class="it-tag it-tag-ok">未检测到明显隐私项${it.supported === false ? '（非 JPEG）' : ''}</span>`;
        }
        if (it.status === 'cleared') tags += '<span class="it-tag it-tag-ok">已洗净 · 无元数据</span>';
        return `<div class="it-privacy-item">
          <div class="it-privacy-head"><strong>${esc(it.file.name)}</strong><span class="it-muted">${(it.file.size / 1024).toFixed(1)} KB</span></div>
          <div class="it-privacy-tags">${tags}</div>
        </div>`;
      }).join('');
    }

    function renderResults() {
      const done = items.filter(it => it.status === 'cleared' && it.url);
      resultsEl.innerHTML = done.map(it => `<button type="button" class="it-slice-btn" data-pv-result="${esc(it.id)}">
        <img src="${it.url}" alt="已洗净 ${esc(it.file.name)}" />
        <span class="it-slice-no">${esc(it.fileName || 'clean')}</span>
      </button>`).join('');
    }

    $('#it-pv-files', body).addEventListener('change', async ev => {
      const files = Array.from(ev.target.files || []);
      if (!files.length) return;
      ev.target.value = '';
      if (items.length) {
        items.forEach(it => { if (it.url) URL.revokeObjectURL(it.url); });
      }
      items = files.map((f, i) => ({ id: String(i), file: f, items: [], status: 'pending', supported: true, blob: null, url: '', fileName: '' }));
      resultsEl.innerHTML = '';
      clearBtn.disabled = true;
      updatePvSaveButtons();
      $('#it-pv-count', body).textContent = `已选择 ${files.length} 张`;
      statusEl.textContent = '正在读取并检测元数据…';
      renderList();
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        try {
          const buf = await it.file.arrayBuffer();
          const parsed = parseJpegPrivacy(buf);
          it.items = parsed.items || [];
          it.supported = parsed.supported !== false;
        } catch (err) {
          it.items = []; it.supported = true;
        }
        it.status = 'ready';
        renderList();
        await tick();
      }
      const found = items.reduce((sum, it) => sum + it.items.length, 0);
      statusEl.textContent = found ? `检测完成：共发现 ${found} 项隐私信息` : '检测完成：未检测到明显隐私项';
      clearBtn.disabled = false;
    });

    clearBtn.addEventListener('click', async () => {
      if (!items.length) return toast('请先选择至少一张原图');
      clearBtn.disabled = true;
      updatePvSaveButtons();
      const totalFound = items.reduce((sum, it) => sum + it.items.length, 0);
      let ok = 0;
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        if (it.status === 'cleared') { ok++; continue; }
        statusEl.textContent = `清除中 ${i + 1} / ${items.length}`;
        await tick();
        try {
          const loaded = await loadImageFile(it.file);
          try {
            const img = loaded.img;
            const canvas = document.createElement('canvas');
            canvas.width = img.naturalWidth;
            canvas.height = img.naturalHeight;
            const ctx = canvas.getContext('2d');
            if (!ctx) throw new Error('浏览器不支持 Canvas');
            ctx.drawImage(img, 0, 0);
            const isPng = it.file.type === 'image/png';
            const blob = await canvasToBlob(canvas, isPng ? 'image/png' : 'image/jpeg', isPng ? undefined : 0.92);
            if (it.url) URL.revokeObjectURL(it.url);
            it.blob = blob;
            it.url = URL.createObjectURL(blob);
            it.fileName = `clean-${it.file.name.replace(/\.[^.]+$/, '')}.${isPng ? 'png' : 'jpg'}`;
            it.status = 'cleared';
            ok++;
          } finally {
            URL.revokeObjectURL(loaded.url);
          }
        } catch (err) {
          toast(`${it.file.name} 清除失败`);
        }
        renderList();
        renderResults();
      }
      statusEl.textContent = `已清除 ${totalFound} 项隐私信息（${ok} 张图片已本地重绘，不含元数据）`;
      clearBtn.disabled = false;
      updatePvSaveButtons();
    });

    resultsEl.addEventListener('click', ev => {
      const btn = ev.target.closest('[data-pv-result]');
      if (!btn) return;
      const it = items.find(x => x.id === btn.dataset.pvResult);
      if (!it || !it.url) return;
      preview(it.url, {
        title: `隐私洗图结果：${it.file.name}`,
        hint: '长按保存图片 / 也可点击下方下载',
        fileName: it.fileName || `clean-${Date.now()}.jpg`,
        alt: '隐私洗图结果'
      });
    });

    saveBtn.addEventListener('click', async () => {
      const done = items.filter(it => it.status === 'cleared' && it.blob);
      if (!done.length) return toast('请先点击「一键清除」');
      await saveAllImages(done.map(it => ({ blob: it.blob, url: it.url, fileName: it.fileName })), {
        title: '隐私洗图结果', prefix: 'clean'
      });
    });
    zipBtn.addEventListener('click', async () => {
      const done = items.filter(it => it.status === 'cleared' && it.blob);
      if (!done.length) return toast('请先点击「一键清除」');
      if (done.length < 2) return toast('单张结果已直接保存，无需打包 ZIP');
      const old = zipBtn.textContent;
      zipBtn.disabled = true;
      try {
        zipBtn.textContent = '加载打包组件…';
        const JSZip = await loadJSZip();
        zipBtn.textContent = '打包中…';
        const zip = new JSZip();
        done.forEach((it, i) => {
          zip.file(`${String(i + 1).padStart(2, '0')}-${it.fileName}`, it.blob);
        });
        const blob = await zip.generateAsync({ type: 'blob' });
        downloadBlob(blob, `clean-photos-${Date.now()}.zip`);
        toast('已生成 ZIP 压缩包');
      } catch (err) {
        toast(err && err.message ? err.message : '打包失败，请重试');
      } finally {
        updatePvSaveButtons();
        zipBtn.textContent = old;
      }
    });

    return () => { items.forEach(it => { if (it.url) URL.revokeObjectURL(it.url); }); };
  }

  // ================= Tool 5: 攻略标注笔 =================
  function openPen(body) {
    body.innerHTML = `${localNote()}
      <div class="it-file-row">
        <label class="it-file-btn"><input type="file" id="it-pen-file" accept="image/*" />选择底图</label>
        <span class="it-muted" id="it-pen-info">未选择图片</span>
      </div>
      <div class="it-pen-stage">
        <canvas id="it-pen-canvas" class="it-pen-canvas"></canvas>
        <div id="it-pen-empty" class="it-pen-empty">选择一张底图后开始标注</div>
      </div>
      <div class="it-pen-toolbar" id="it-pen-toolbar">
        <button type="button" class="it-pen-btn is-on" data-pen-tool="arrow">直线箭头</button>
        <button type="button" class="it-pen-btn" data-pen-tool="rect">圆角方框</button>
        <button type="button" class="it-pen-btn" data-pen-tool="num">序号圆圈</button>
        <span class="it-pen-colors">
          <button type="button" class="it-color-btn is-on" data-pen-color="#ef4444" style="--sw:#ef4444" aria-label="红色"></button>
          <button type="button" class="it-color-btn" data-pen-color="#2563eb" style="--sw:#2563eb" aria-label="蓝色"></button>
          <button type="button" class="it-color-btn" data-pen-color="#f59e0b" style="--sw:#f59e0b" aria-label="黄色"></button>
          <button type="button" class="it-color-btn" data-pen-color="#111827" style="--sw:#111827" aria-label="黑色"></button>
        </span>
        <button type="button" class="it-pen-btn" id="it-pen-reset-num">重置序号</button>
        <button type="button" class="it-pen-btn" id="it-pen-undo">撤销上一步</button>
        <button type="button" class="it-pen-btn" id="it-pen-clear">清空标注</button>
        <button type="button" class="it-pen-btn it-pen-export" id="it-pen-export">导出高清图</button>
      </div>
      <div class="it-muted">触摸 / 鼠标均可：箭头、方框按住拖拽；序号圆圈轻点放置并自动递增 ①②③…；导出图已清除 EXIF。</div>`;

    const canvas = $('#it-pen-canvas', body);
    const ctx = canvas.getContext('2d');
    const emptyEl = $('#it-pen-empty', body);
    let baseCanvas = null;
    let objectUrl = '';
    let annotations = [];
    let nextNum = 1;
    let tool = 'arrow';
    let color = '#ef4444';
    let active = null;
    let drawing = false;
    let startPt = null;

    function drawArrow(c, a) {
      const dx = a.x2 - a.x1, dy = a.y2 - a.y1;
      const len = Math.hypot(dx, dy);
      if (len < 1) return;
      const W = c.canvas.width, H = c.canvas.height;
      const lw = Math.max(3, Math.min(W, H) * 0.011);
      const angle = Math.atan2(dy, dx);
      const head = Math.max(14, lw * 4.2);
      c.save();
      c.lineCap = 'round';
      c.lineJoin = 'round';
      function stroke(colorVal, width) {
        c.strokeStyle = colorVal;
        c.lineWidth = width;
        c.beginPath();
        c.moveTo(a.x1, a.y1);
        c.lineTo(a.x2, a.y2);
        c.stroke();
        c.beginPath();
        c.moveTo(a.x2, a.y2);
        c.lineTo(a.x2 - head * Math.cos(angle - 0.45), a.y2 - head * Math.sin(angle - 0.45));
        c.moveTo(a.x2, a.y2);
        c.lineTo(a.x2 - head * Math.cos(angle + 0.45), a.y2 - head * Math.sin(angle + 0.45));
        c.stroke();
      }
      stroke('rgba(15,23,42,.38)', lw + 4);
      stroke(a.color, lw);
      c.restore();
    }

    function drawRect(c, a) {
      const x = Math.min(a.x1, a.x2), y = Math.min(a.y1, a.y2);
      const w = Math.abs(a.x2 - a.x1), h = Math.abs(a.y2 - a.y1);
      if (w < 1 || h < 1) return;
      const W = c.canvas.width, H = c.canvas.height;
      const lw = Math.max(3, Math.min(W, H) * 0.01);
      const r = Math.max(8, Math.min(26, Math.min(w, h) * 0.12));
      c.save();
      roundRectPath(c, x, y, w, h, r);
      c.fillStyle = hexToRgba(a.color, 0.14);
      c.fill();
      c.lineJoin = 'round';
      c.strokeStyle = 'rgba(15,23,42,.32)';
      c.lineWidth = lw + 4;
      c.stroke();
      c.strokeStyle = a.color;
      c.lineWidth = lw;
      c.stroke();
      c.restore();
    }

    function drawNum(c, x, y, index, colorVal, radius) {
      c.save();
      c.shadowColor = 'rgba(15,23,42,.35)';
      c.shadowBlur = 6;
      c.beginPath();
      c.arc(x, y, radius, 0, Math.PI * 2);
      c.fillStyle = colorVal;
      c.fill();
      c.shadowColor = 'transparent';
      c.strokeStyle = 'rgba(255,255,255,.92)';
      c.lineWidth = Math.max(2, radius * 0.12);
      c.stroke();
      c.fillStyle = colorVal === '#f59e0b' ? '#1f2937' : '#ffffff';
      c.font = `700 ${Math.max(12, Math.round(radius * 1.1))}px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(String(index), x, y + 0.5);
      c.restore();
    }

    function render() {
      if (!baseCanvas) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        return;
      }
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(baseCanvas, 0, 0);
      annotations.forEach(a => {
        if (a.type === 'arrow') drawArrow(ctx, a);
        else if (a.type === 'rect') drawRect(ctx, a);
        else if (a.type === 'num') {
          const radius = Math.max(15, Math.min(canvas.width, canvas.height) * 0.024);
          drawNum(ctx, a.x, a.y, a.index, a.color, radius);
        }
      });
      if (active) {
        if (active.type === 'num-draft') {
          const radius = Math.max(15, Math.min(canvas.width, canvas.height) * 0.024);
          drawNum(ctx, active.x, active.y, nextNum, active.color, radius);
        } else {
          if (active.type === 'arrow') drawArrow(ctx, active);
          else drawRect(ctx, active);
        }
      }
    }

    function getPoint(ev) {
      const rect = canvas.getBoundingClientRect();
      const x = (ev.clientX - rect.left) * (canvas.width / Math.max(1, rect.width));
      const y = (ev.clientY - rect.top) * (canvas.height / Math.max(1, rect.height));
      return { x, y };
    }

    $('#it-pen-file', body).addEventListener('change', async ev => {
      const f = ev.target.files && ev.target.files[0];
      if (!f) return;
      try {
        if (objectUrl) URL.revokeObjectURL(objectUrl);
        const loaded = await loadImageFile(f);
        objectUrl = loaded.url;
        const img = loaded.img;
        const maxDim = 1600;
        const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
        const w = Math.max(1, Math.round(img.naturalWidth * scale));
        const h = Math.max(1, Math.round(img.naturalHeight * scale));
        baseCanvas = document.createElement('canvas');
        baseCanvas.width = w; baseCanvas.height = h;
        baseCanvas.getContext('2d').drawImage(img, 0, 0, w, h);
        canvas.width = w; canvas.height = h;
        annotations = [];
        active = null;
        drawing = false;
        nextNum = 1;
        emptyEl.classList.add('it-hidden');
        $('#it-pen-info', body).textContent = `${f.name} · ${img.naturalWidth}×${img.naturalHeight}`;
        render();
      } catch (err) {
        toast('底图读取失败');
      }
      ev.target.value = '';
    });

    $('#it-pen-toolbar', body).addEventListener('click', ev => {
      const tbtn = ev.target.closest('[data-pen-tool]');
      if (tbtn) {
        tool = tbtn.dataset.penTool;
        $all('[data-pen-tool]', body).forEach(b => b.classList.toggle('is-on', b === tbtn));
        return;
      }
      const cbtn = ev.target.closest('[data-pen-color]');
      if (cbtn) {
        color = cbtn.dataset.penColor;
        $all('[data-pen-color]', body).forEach(b => b.classList.toggle('is-on', b === cbtn));
        return;
      }
      const id = ev.target.closest('button') && ev.target.closest('button').id;
      if (id === 'it-pen-reset-num') {
        nextNum = 1;
        toast('序号已重置为 1');
      } else if (id === 'it-pen-undo') {
        if (!annotations.length) return toast('暂无可撤销标注');
        const removed = annotations.pop();
        if (removed && removed.type === 'num') {
          const nums = annotations.filter(a => a.type === 'num').map(a => a.index);
          nextNum = nums.length ? Math.max.apply(null, nums) + 1 : 1;
        }
        render();
      } else if (id === 'it-pen-clear') {
        annotations = [];
        active = null;
        drawing = false;
        nextNum = 1;
        render();
        toast('已清空标注');
      } else if (id === 'it-pen-export') {
        if (!baseCanvas) return toast('请先选择一张底图');
        active = null;
        render();
        const dataUrl = canvas.toDataURL('image/png');
        preview(dataUrl, {
          title: '攻略标注图',
          hint: '长按保存图片 / 也可点击下方下载',
          fileName: `annotated-${Date.now()}.png`,
          alt: '攻略标注图'
        });
      }
    });

    canvas.addEventListener('pointerdown', ev => {
      if (!baseCanvas) return;
      ev.preventDefault();
      try { if (canvas.setPointerCapture) canvas.setPointerCapture(ev.pointerId); } catch (e) { /* ignore */ }
      const p = getPoint(ev);
      startPt = p;
      drawing = true;
      if (tool === 'arrow') active = { type: 'arrow', x1: p.x, y1: p.y, x2: p.x, y2: p.y, color };
      else if (tool === 'rect') active = { type: 'rect', x1: p.x, y1: p.y, x2: p.x, y2: p.y, color };
      else active = { type: 'num-draft', x: p.x, y: p.y, color };
      render();
    });

    canvas.addEventListener('pointermove', ev => {
      if (!drawing || !active) return;
      ev.preventDefault();
      const p = getPoint(ev);
      if (active.type === 'arrow' || active.type === 'rect') {
        active.x2 = p.x;
        active.y2 = p.y;
      } else if (active.type === 'num-draft') {
        active.x = p.x;
        active.y = p.y;
      }
      render();
    });

    function finishPointer(ev) {
      if (!drawing) return;
      drawing = false;
      if (ev && ev.preventDefault) ev.preventDefault();
      const p = ev ? getPoint(ev) : (startPt || { x: 0, y: 0 });
      if (tool === 'num' && active && active.type === 'num-draft') {
        const dist = Math.hypot(p.x - startPt.x, p.y - startPt.y);
        if (dist <= 16) {
          annotations.push({ type: 'num', x: startPt.x, y: startPt.y, color: active.color, index: nextNum++ });
        }
      } else if (active && (active.type === 'arrow' || active.type === 'rect')) {
        const dist = Math.hypot(active.x2 - active.x1, active.y2 - active.y1);
        if (dist >= 8) annotations.push(Object.assign({}, active));
      }
      active = null;
      render();
    }

    canvas.addEventListener('pointerup', finishPointer);
    canvas.addEventListener('pointercancel', () => {
      drawing = false;
      active = null;
      render();
    });
    canvas.addEventListener('contextmenu', ev => ev.preventDefault());

    return () => { if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }

  // ================= 调度 =================
  const TOOLS = {
    collage: { title: '竖屏拼图 / 台词', open: openCollage },
    grid: { title: '九宫格切图', open: openGrid },
    watermark: { title: '批量水印 & 修图', open: openWatermark },
    privacy: { title: '隐私洗图（清 EXIF）', open: openPrivacy },
    pen: { title: '攻略标注笔', open: openPen }
  };

  function openImageTool(key) {
    const def = TOOLS[key];
    if (!def) return toast('工具加载中，请稍候重试');
    ensureModal();
    if (currentCleanup) {
      try { currentCleanup(); } catch (e) { /* ignore */ }
      currentCleanup = null;
    }
    titleEl = titleEl || $('#it-modal-title', modalEl);
    bodyEl = bodyEl || $('#it-modal-body', modalEl);
    titleEl.textContent = def.title;
    bodyEl.innerHTML = '';
    bodyEl.scrollTop = 0;
    modalEl.classList.remove('hidden');
    lockModalScroll();
    try {
      currentCleanup = def.open(bodyEl) || null;
    } catch (err) {
      toast(`工具初始化失败：${err && err.message ? err.message : '请重试'}`);
    }
  }

  window.openImageTool = openImageTool;
  window.ImageTools = { open: openImageTool, close: closeModal };
})();