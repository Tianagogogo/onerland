/* ONERLAND 管理员试用 · 5 实拍座位图（R2 上传 + 按区域查看；上传入口与区域视图仅管理员） */
(function () {
  'use strict';
  let viewer = null;

  function allowed() { return Boolean(window.AdminBeta && AdminBeta.isAllowed()); }
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
  function toast(msg, tone) { if (typeof window.showToast === 'function') window.showToast(msg, tone || 'info'); }
  function errToast(msg) { if (typeof window.toastError === 'function') window.toastError(msg); else toast(msg, 'error'); }
  function normalizeRegions(raw) {
    if (!Array.isArray(raw)) return [];
    return raw.filter(r => r && r.url && r.label).map(r => ({ label: String(r.label).slice(0, 24), url: String(r.url), uploadedAt: r.uploadedAt || '' })).slice(0, 12);
  }
  function showList() {
    const records = typeof window.getMergedShowRecords === 'function' ? window.getMergedShowRecords() : [];
    const map = new Map();
    (records || []).forEach(entry => {
      const item = entry && entry.item;
      if (!item || !item.cloudId) return;
      const key = String(item.cloudId);
      if (!map.has(key)) map.set(key, { cloudId: key, title: item.title || item.city || '未命名场次', city: item.city || '', venue: item.venue || '', date: item.show_date || item.showDate || '' });
    });
    return Array.from(map.values()).sort((a, b) => String(b.date).localeCompare(String(a.date)));
  }
  async function loadRegions(cloudId, item) {
    if (item && Array.isArray(item.seatMapRegions) && item.seatMapRegions.length) return normalizeRegions(item.seatMapRegions);
    try {
      if (typeof window.fetchAdminBatchShowRow === 'function') {
        const row = await window.fetchAdminBatchShowRow(cloudId);
        const parsed = typeof window.adminBatchParsePlatform === 'function' ? window.adminBatchParsePlatform(row.platform) : { meta: JSON.parse(String(row.platform || '').replace(/^(META:|ARCHIVE:)/, '')) };
        return normalizeRegions(parsed && parsed.meta && parsed.meta.seatMapRegions);
      }
    } catch (e) { /* ignore */ }
    return [];
  }
  async function saveRegions(cloudId, regions) {
    if (!allowed()) throw new Error('仅管理员可用');
    const row = await window.fetchAdminBatchShowRow(cloudId);
    const parsed = typeof window.adminBatchParsePlatform === 'function' ? window.adminBatchParsePlatform(row.platform) : null;
    const prefix = (parsed && parsed.prefix) || (String(row.platform || '').startsWith('ARCHIVE:') ? 'ARCHIVE:' : 'META:');
    const meta = (parsed && parsed.meta && typeof parsed.meta === 'object') ? parsed.meta : {};
    const platform = `${prefix}${JSON.stringify({ ...meta, seatMapRegions: regions })}`;
    await window.adminApi('updateTicket', { platform }, cloudId);
    try { if (typeof window.applyAdminShowRowPatch === 'function') window.applyAdminShowRowPatch(cloudId, { platform }); } catch (e) { /* ignore */ }
    return platform;
  }
  function findItem(cloudId) {
    const state = window.AppState || {};
    const lists = [state.cloudTickets, state.cloudArchives, state.footprints];
    for (const list of lists) if (Array.isArray(list)) { const hit = list.find(x => x && String(x.cloudId) === String(cloudId)); if (hit) return hit; }
    return null;
  }
  async function openViewer(cloudId) {
    if (!allowed()) return false;
    const item = findItem(cloudId);
    const regions = await loadRegions(cloudId, item);
    if (!regions.length) { errToast('该场次暂无实拍座位图（管理员试用）'); return false; }
    if (viewer) viewer.remove();
    viewer = document.createElement('div');
    viewer.id = 'ab-seat-viewer';
    viewer.className = 'ab-modal ab-seat-viewer';
    viewer.setAttribute('role', 'dialog');
    viewer.setAttribute('aria-modal', 'true');
    viewer.innerHTML = `<div class="ab-shell ab-seat-shell chronicle-card">
      <div class="ab-head"><div><h3 class="ab-title">💺 实拍座位图</h3><p class="ab-sub">${esc((item && (item.city || item.title)) || '')} · 按区域查看（管理员试用）</p></div><button type="button" class="ab-close" data-ab-seat-close aria-label="关闭">✕</button></div>
      <div class="ab-seat-tabs">${regions.map((r, i) => `<button type="button" class="ab-seat-tab${i === 0 ? ' is-active' : ''}" data-ab-region="${i}">${esc(r.label)}</button>`).join('')}</div>
      <div class="ab-seat-stage"><img id="ab-seat-img" src="${esc(regions[0].url)}" alt="${esc(regions[0].label)} 实拍座位图" loading="lazy" /><p class="ab-note" id="ab-seat-caption">${esc(regions[0].label)} · 点击图片可放大查看原图</p></div>
    </div>`;
    viewer.addEventListener('click', ev => {
      if (ev.target === viewer || ev.target.closest('[data-ab-seat-close]')) { viewer.classList.add('hidden'); return; }
      const tab = ev.target.closest('[data-ab-region]');
      if (tab) {
        const i = Number(tab.dataset.abRegion);
        viewer.querySelectorAll('[data-ab-region]').forEach(t => t.classList.toggle('is-active', t === tab));
        const img = viewer.querySelector('#ab-seat-img');
        img.src = regions[i].url; img.alt = `${regions[i].label} 实拍座位图`;
        viewer.querySelector('#ab-seat-caption').textContent = `${regions[i].label} · 点击图片可放大查看原图`;
      }
      if (ev.target.id === 'ab-seat-img') { try { if (typeof window.openLightbox === 'function') window.openLightbox(ev.target.src, '实拍座位图'); } catch (e) { /* ignore */ } }
    });
    document.body.appendChild(viewer);
    return true;
  }

  function render(body, h) {
    if (!allowed()) { body.innerHTML = '<p class="ab-empty">仅管理员可用</p>'; return; }
    const list = showList();
    const selected = body.dataset.cloudId && list.some(x => x.cloudId === body.dataset.cloudId) ? body.dataset.cloudId : (list[0] && list[0].cloudId) || '';
    body.dataset.cloudId = selected;
    body.innerHTML = `<div class="ab-panel ab-seat-panel">
      <p class="ab-note">上传入口与按区域查看仅管理员可见。图片经 <code>/api/admin</code> 管理员鉴权后写入 Cloudflare R2（绑定 SEAT_MAP_R2，公开域 R2_PUBLIC_BASE），数据库仅保存链接；不改动原有座位图字段，不影响访客版。</p>
      <label class="ab-field"><span>选择演出场次</span><select id="ab-seat-show">${list.map(x => `<option value="${esc(x.cloudId)}"${x.cloudId === selected ? ' selected' : ''}>${esc([x.date, x.city || x.title, x.venue].filter(Boolean).join(' · '))}</option>`).join('')}</select></label>
      <div id="ab-seat-current"><p class="ab-empty">正在读取该场次实拍座位图…</p></div>
      <div class="ab-subcard ab-seat-upload">
        <h4>上传实拍座位图</h4>
        <div class="ab-inline-fields">
          <label class="ab-field"><span>区域名称（如 内场A区 / 一层看台）</span><input id="ab-seat-label" type="text" maxlength="24" placeholder="内场A区" /></label>
          <label class="ab-field"><span>选择实拍图（JPG/PNG/WebP）</span><input id="ab-seat-file" type="file" accept="image/*" /></label>
        </div>
        <div class="ab-actions"><button type="button" class="ab-primary" id="ab-seat-upload">上传到 R2 并保存区域</button></div>
        <p class="ab-msg" id="ab-seat-msg"></p>
      </div>
    </div>`;
    const current = body.querySelector('#ab-seat-current');
    const showSel = body.querySelector('#ab-seat-show');
    const msg = body.querySelector('#ab-seat-msg');
    const loadCurrent = async () => {
      current.innerHTML = '<p class="ab-empty">正在读取…</p>';
      const regions = await loadRegions(showSel.value, findItem(showSel.value));
      current.innerHTML = regions.length
        ? `<div class="ab-seat-list">${regions.map((r, i) => `<article class="ab-seat-item"><img src="${esc(r.url)}" alt="${esc(r.label)}" loading="lazy" /><div class="ab-seat-item-main"><strong>${esc(r.label)}</strong><small>${esc(r.url.length > 60 ? r.url.slice(0, 58) + '…' : r.url)}</small></div><div class="ab-seat-item-actions"><button type="button" class="ab-soft" data-seat-view="${i}">查看</button><button type="button" class="ab-danger" data-seat-del="${i}">删除</button></div></article>`).join('')}</div>
          <div class="ab-actions"><button type="button" class="ab-primary" id="ab-seat-view-all">💺 按区域查看本场（${regions.length} 张）</button></div>`
        : '<p class="ab-empty">该场次暂无实拍座位图，可在下方上传第一张。</p>';
      current.querySelectorAll('[data-seat-view]').forEach(btn => btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.seatView);
        openViewer(showSel.value).then(() => { const v = document.getElementById('ab-seat-viewer'); if (v) v.querySelector(`[data-ab-region="${idx}"]`)?.click(); });
      }));
      current.querySelector('#ab-seat-view-all')?.addEventListener('click', () => openViewer(showSel.value));
      current.querySelectorAll('[data-seat-del]').forEach(btn => btn.addEventListener('click', async () => {
        const idx = Number(btn.dataset.seatDel);
        const target = regions[idx];
        const ok = typeof confirmModal === 'function' ? await confirmModal(`删除区域「${target.label}」的实拍座位图记录？（不会删除 R2 原图）`, { okText: '删除记录', danger: true }) : window.confirm('删除该区域记录？');
        if (!ok) return;
        try {
          const next = regions.filter((_, i) => i !== idx);
          await saveRegions(showSel.value, next);
          toast('已删除该区域记录');
          loadCurrent();
        } catch (e) { msg.textContent = '删除失败：' + (e && e.message ? e.message : '未知错误'); }
      }));
    };
    showSel.addEventListener('change', () => { body.dataset.cloudId = showSel.value; msg.textContent = ''; loadCurrent(); });
    body.querySelector('#ab-seat-upload').addEventListener('click', async () => {
      const btn = body.querySelector('#ab-seat-upload');
      if (btn.disabled) return;
      const label = body.querySelector('#ab-seat-label').value.trim();
      const file = body.querySelector('#ab-seat-file').files && body.querySelector('#ab-seat-file').files[0];
      if (!label) { msg.textContent = '请填写区域名称'; return; }
      if (!file) { msg.textContent = '请选择一张实拍座位图'; return; }
      btn.disabled = true; msg.textContent = '正在压缩并上传到 R2…';
      try {
        let dataUrl = '';
        try { if (typeof window.compressImageToDataURL === 'function') dataUrl = await window.compressImageToDataURL(file, 1600, 0.86, 2 * 1024 * 1024); } catch (e) { dataUrl = ''; }
        if (!dataUrl) {
          dataUrl = await new Promise((resolve, reject) => { const fr = new FileReader(); fr.onload = () => resolve(String(fr.result || '')); fr.onerror = reject; fr.readAsDataURL(file); });
        }
        const uploaded = await window.adminApi('uploadSeatMapR2', { dataUrl, name: label });
        const url = uploaded && uploaded.url;
        if (!url) throw new Error('上传接口未返回图片地址');
        const regions = await loadRegions(showSel.value, findItem(showSel.value));
        const next = regions.filter(r => r.label !== label).concat([{ label, url, uploadedAt: new Date().toISOString() }]).slice(-12);
        await saveRegions(showSel.value, next);
        msg.textContent = '已保存：' + label;
        body.querySelector('#ab-seat-label').value = '';
        body.querySelector('#ab-seat-file').value = '';
        toast('实拍座位图已上传并保存');
        loadCurrent();
      } catch (e) {
        msg.textContent = '上传失败：' + (e && e.message ? e.message : '未知错误');
      } finally { btn.disabled = false; }
    });
    if (selected) loadCurrent(); else current.innerHTML = '<p class="ab-empty">暂无可选演出场次</p>';
  }

  if (window.AdminBeta) {
    AdminBeta.register({ id: 'seatmap', label: '💺 实拍座位图', render });
    document.addEventListener('admin-beta-change', ev => { if (ev.detail && !ev.detail.allowed && viewer) viewer.classList.add('hidden'); });
    window.AdminBetaSeatMap = { openViewer };
    window.openBetaSeatMapForAdmin = function (cloudId) { if (!allowed()) return false; return openViewer(cloudId); };
  }
})();