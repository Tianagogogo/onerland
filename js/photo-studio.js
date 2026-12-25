/* ONERLAND 现场修图 · 入口骨架（T1：全屏工作区 + 5 Tab + 本地导入） */
(function () {
  if (window.PhotoStudio) return;
  const TAB_DEFS = [
    { key: 'crop', label: '比例', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3v15h15"/><path d="M3 6h15v15"/></svg>', title: '比例与裁切', hint: '预设比例、自由裁切、旋转 90°、水平/垂直翻转与居中重置。' },
    { key: 'color', label: '调色', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 3v18M3 12h18"/></svg>', title: '调色', hint: '去偏色、曝光、高光、阴影、HSL 与曲线，全部本地计算。' },
    { key: 'censor', label: '打码', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 9h2v2H7zM11 13h2v2h-2zM15 9h2v2h-2z"/></svg>', title: '打码', hint: '人脸检测、框选、吸色盖字、头像快遮与自由涂抹。' },
    { key: 'watermark', label: '水印', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 17 15 6l3 3L7 20H4z"/><path d="M13 8l3 3"/><path d="M4 20h16"/></svg>', title: '水印', hint: '最多 2 层文字或 Logo，支持拖拽、缩放、旋转、平铺与混合模式。' },
    { key: 'export', label: '导出', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M4 19h16"/></svg>', title: '导出', hint: 'JPG / PNG / WebP、目标体积、EXIF 隐私白名单与批量打包。' }
  ];
  const state = { open: false, activeTab: 'crop', items: [], activeIndex: 0, objectUrls: [] };

  function studioAdminAllowed() {
    return Boolean(window.AppState && (AppState.isAdmin || AppState.isAdminPasswordVerified));
  }
  function toast(msg) {
    if (typeof window.toast === 'function') { try { window.toast(msg); return; } catch (_) {} }
    const el = document.getElementById('ps-status');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('is-on');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => el.classList.remove('is-on'), 2200);
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function ensureDom() {
    if (document.getElementById('ps-overlay')) return;
    const el = document.createElement('div');
    el.id = 'ps-overlay';
    el.className = 'ps-overlay hidden';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-label', '现场修图');
    el.innerHTML = `
      <div class="ps-top">
        <button type="button" class="ps-icon-btn" id="ps-close" aria-label="关闭现场修图"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m15 5-7 7 7 7"/></svg></button>
        <div class="ps-title-wrap"><div class="ps-title" id="ps-title">现场修图</div><div class="ps-sub" id="ps-sub">全部在本机处理 · 不上传原图</div></div>
        <button type="button" class="ps-compare-btn" id="ps-compare" aria-label="按住对比原图">按住对比</button>
      </div>
      <div class="ps-strip" id="ps-strip" aria-label="照片列表"></div>
      <div class="ps-stage" id="ps-stage">
        <div class="ps-empty" id="ps-empty">
          <div class="ps-empty-ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m7 15 3-3 2.5 2.5L16 11l3 3"/><circle cx="8" cy="9" r="1.2"/></svg></div>
          <div class="ps-empty-title">选择照片开始修图</div>
          <div class="ps-empty-desc">支持 JPG / PNG / WebP / HEIC，可多选批量处理。<br>照片只在本机解码，不上传云端。</div>
          <button type="button" class="ps-primary" id="ps-pick">选择照片</button>
        </div>
        <canvas class="ps-canvas ps-hidden" id="ps-canvas"></canvas>
        <div class="ps-status" id="ps-status" role="status" aria-live="polite"></div>
      </div>
      <div class="ps-bottom">
        <div class="ps-panel" id="ps-panel"></div>
        <div class="ps-tabs" id="ps-tabs" role="tablist" aria-label="修图工具"></div>
      </div>
      <input type="file" id="ps-file" accept="image/*,.heic,.heif" multiple class="ps-hidden" />
    `;
    document.body.appendChild(el);
    document.getElementById('ps-close').addEventListener('click', close);
    document.getElementById('ps-pick').addEventListener('click', () => document.getElementById('ps-file').click());
    document.getElementById('ps-file').addEventListener('change', ev => {
      const files = Array.from(ev.target.files || []);
      ev.target.value = '';
      if (files.length) addFiles(files);
    });
    document.getElementById('ps-tabs').addEventListener('click', ev => {
      const btn = ev.target.closest('[data-ps-tab]');
      if (!btn) return;
      state.activeTab = btn.dataset.psTab;
      renderAll();
    });
    const cmp = document.getElementById('ps-compare');
    const down = () => { if (state.items.length) cmp.classList.add('is-down'); };
    const up = () => cmp.classList.remove('is-down');
    cmp.addEventListener('pointerdown', down);
    ['pointerup', 'pointerleave', 'pointercancel'].forEach(n => cmp.addEventListener(n, up));
    window.addEventListener('blur', up);
    document.addEventListener('visibilitychange', () => { if (document.hidden) up(); });
    ['dragover', 'drop'].forEach(n => document.getElementById('ps-stage').addEventListener(n, ev => {
      ev.preventDefault();
      if (n === 'drop') {
        const files = Array.from(ev.dataTransfer && ev.dataTransfer.files || []).filter(f => /^image\//.test(f.type) || /\.(heic|heif)$/i.test(f.name));
        if (files.length) addFiles(files);
      }
    }));
  }

  function addFiles(files) {
    let added = 0;
    files.forEach(file => {
      if (!file || !file.size || !(/^image\//.test(file.type) || /\.(heic|heif)$/i.test(file.name))) return;
      let url = '';
      try { url = URL.createObjectURL(file); state.objectUrls.push(url); } catch (_) {}
      state.items.push({ id: `ps-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, file, name: file.name || '未命名图片', url });
      added++;
    });
    if (!added) { toast('请选择有效的图片文件'); return; }
    if (state.items.length > 30) toast('单批超过 30 张，建议分批处理');
    state.activeIndex = state.items.length - added;
    renderAll();
    drawActive();
  }

  function drawActive() {
    const item = state.items[state.activeIndex];
    const canvas = document.getElementById('ps-canvas');
    const empty = document.getElementById('ps-empty');
    if (!item) { canvas.classList.add('ps-hidden'); empty.classList.remove('ps-hidden'); return; }
    empty.classList.add('ps-hidden');
    canvas.classList.remove('ps-hidden');
    const img = new Image();
    img.onload = () => {
      const maxW = 800, maxH = 800;
      const scale = Math.min(1, maxW / img.naturalWidth, maxH / img.naturalHeight);
      canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    };
    img.onerror = () => { toast('图片解码失败，HEIC 将在后续阶段接入自托管解码'); };
    img.src = item.url;
  }

  function renderStrip() {
    const strip = document.getElementById('ps-strip');
    if (!strip) return;
    const parts = state.items.map((item, idx) => `<button type="button" class="ps-thumb${idx === state.activeIndex ? ' is-active' : ''}" data-ps-thumb="${idx}" aria-label="第 ${idx + 1} 张 ${esc(item.name)}" title="${esc(item.name)}"><img src="${item.url}" alt="" /></button>`);
    if (!state.items.length) parts.push('<div class="ps-thumb-empty" aria-label="尚未选择照片">空</div>');
    strip.innerHTML = parts.join('') + '<button type="button" class="ps-thumb-add" id="ps-add-more" aria-label="继续添加照片"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14M5 12h14"/></svg></button>';
    strip.querySelectorAll('[data-ps-thumb]').forEach(btn => btn.addEventListener('click', () => { state.activeIndex = Number(btn.dataset.psThumb) || 0; renderAll(); drawActive(); }));
    const add = document.getElementById('ps-add-more');
    if (add) add.addEventListener('click', () => document.getElementById('ps-file').click());
  }

  function renderTabs() {
    const tabs = document.getElementById('ps-tabs');
    if (!tabs) return;
    tabs.innerHTML = TAB_DEFS.map(t => `<button type="button" role="tab" aria-selected="${state.activeTab === t.key}" class="ps-tab${state.activeTab === t.key ? ' is-on' : ''}" data-ps-tab="${t.key}"><span class="ps-tab-ico">${t.icon}</span><span>${t.label}</span></button>`).join('');
  }

  function renderPanel() {
    const panel = document.getElementById('ps-panel');
    const def = TAB_DEFS.find(t => t.key === state.activeTab) || TAB_DEFS[0];
    if (!panel) return;
    const item = state.items[state.activeIndex];
    const guard = item ? '' : '<div class="ps-placeholder">先选择照片，再使用本页工具。</div>';
    let body = '';
    if (state.activeTab === 'crop') {
      body = `<div class="ps-row">${['原图', '自由', '1:1', '3:4', '4:3', '9:16', '16:9'].map((x, i) => `<button type="button" class="ps-chip${i === 0 ? ' is-on' : ''}">${x}</button>`).join('')}</div>
        <div class="ps-row">${['左转 90°', '右转 90°', '水平翻转', '垂直翻转', '居中重置'].map(x => `<button type="button" class="ps-chip">${x}</button>`).join('')}</div>`;
    } else if (state.activeTab === 'color') {
      body = `<div class="ps-row">${['原色', '中性去黄', '减紫', '减蓝', '舞台暖白'].map((x, i) => `<button type="button" class="ps-chip${i === 0 ? ' is-on' : ''}">${x}</button>`).join('')}</div>
        <div class="ps-placeholder">去偏色强度、曝光、高光、阴影、HSL 与曲线控制将在 T2 接入。</div>`;
    } else if (state.activeTab === 'censor') {
      body = `<div class="ps-row">${['人脸检测', '框选', '吸色盖字', '头像快遮', '自由涂抹'].map((x, i) => `<button type="button" class="ps-chip${i === 0 ? ' is-on' : ''}">${x}</button>`).join('')}</div>
        <div class="ps-row">${['马赛克', '高斯模糊', '纯色'].map((x, i) => `<button type="button" class="ps-chip${i === 0 ? ' is-on' : ''}">${x}</button>`).join('')}</div>`;
    } else if (state.activeTab === 'watermark') {
      body = `<div class="ps-row">${['文字水印', 'Logo 水印', '＋ 添加水印层'].map((x, i) => `<button type="button" class="ps-chip${i === 2 ? '' : ''}">${x}</button>`).join('')}</div>
        <div class="ps-placeholder">最多 2 层，支持混合模式、透明度、旋转、平铺与拖拽锚点（T4 接入）。</div>`;
    } else {
      body = `<div class="ps-row">${['JPG', 'PNG', 'WebP'].map((x, i) => `<button type="button" class="ps-chip${i === 0 ? ' is-on' : ''}">${x}</button>`).join('')}</div>
        <div class="ps-placeholder">不限制体积 · 清除隐私信息默认关闭 · 仅 JPEG 按白名单重建元数据</div>
        <div class="ps-row"><button type="button" class="ps-primary">导出当前</button><button type="button" class="ps-chip">导出全部${state.items.length > 1 ? `（${state.items.length} 张）` : ''}</button></div>`;
    }
    panel.innerHTML = `<div class="ps-panel-title">${def.title}</div><div class="ps-hint">${def.hint}</div>${guard}${body}`;
  }

  function renderHeader() {
    const item = state.items[state.activeIndex];
    const title = document.getElementById('ps-title');
    const sub = document.getElementById('ps-sub');
    const main = document.getElementById('ps-title');
    if (!title || !sub) return;
    if (main) main.textContent = '现场修图';
    sub.textContent = item ? `${state.activeIndex + 1} / ${state.items.length} · ${item.name}` : '全部在本机处理 · 不上传原图';
  }

  function renderAll() {
    renderHeader();
    renderStrip();
    renderTabs();
    renderPanel();
  }

  function open(opts) {
    if (!studioAdminAllowed()) { toast('现场修图内测中，暂未开放'); return false; }
    ensureDom();
    state.open = true;
    document.body.classList.add('ps-open');
    const overlay = document.getElementById('ps-overlay');
    overlay.classList.remove('hidden');
    renderAll();
    drawActive();
    if (opts && Array.isArray(opts.files) && opts.files.length) addFiles(opts.files);
    return true;
  }

  function close() {
    state.open = false;
    const overlay = document.getElementById('ps-overlay');
    if (overlay) overlay.classList.add('hidden');
    document.body.classList.remove('ps-open');
  }

  function openPhotoStudio() { return open(); }
  function openPhotoStudioWithFiles(files) { return open({ files: Array.isArray(files) ? files : [] }); }

  window.openPhotoStudio = openPhotoStudio;
  window.openPhotoStudioWithFiles = openPhotoStudioWithFiles;
  window.closePhotoStudio = close;
  window.PhotoStudio = {
    open: openPhotoStudio,
    openWithFiles: openPhotoStudioWithFiles,
    close,
    isAdminAllowed: studioAdminAllowed,
    _state: state,
    _tabs: TAB_DEFS.map(t => t.key)
  };
  if (typeof document !== 'undefined') {
    document.addEventListener('DOMContentLoaded', () => {
      if (studioAdminAllowed()) ensureDom();
    });
    document.addEventListener('admin-beta-change', () => { if (studioAdminAllowed()) ensureDom(); });
  }
})();
