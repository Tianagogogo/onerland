/* ================= 💼 商务档案：代言 / 品牌合作一览 =================
   规范：
   1) 数据只以 Supabase brand_endorsements 云端表为权威源（匿名 SELECT），打开弹窗即重新拉取；
   2) 写操作必须调用管理员口令校验 RPC，失败明确提示具体原因，绝不静默写 localStorage 伪装成功；
   3) 本机 localStorage 仅保留历史未同步草稿，管理员解锁后可一键批量上云；
   4) 状态只有「🟢 正在合作中 / ⚪ 合作已结束」两种，默认合作中置顶、官宣日期倒序；
   5) 颜色直接复用 config.js 的 ARTIST_COLORS（团红渐变 + 三位成员专属应援色）。 */

const BRAND_TABLE = 'brand_endorsements';
const BRAND_LOCAL_KEY = 'onerland_brand_endorsements_v1';
const BRAND_CATEGORIES = ['ONER全员', '岳岳', '木子洋', '灵超', '木子洋、灵超'];
const BRAND_ONER_DB_LEGACY = 'ONER';
const BRAND_STATUSES = [
  { key: 'active', label: '🟢 正在合作中' },
  { key: 'ended', label: '⚪ 合作已结束' }
];
const ENDORSEMENT_TITLE_ROLES = ['品牌代言人', '品牌大使', '品牌挚友', '商务推广/单品合作', '杂志/时尚合作'];
const endorsementSubmissionState = {
  pending: [],
  loading: false,
  loaded: false,
  error: '',
  reviewing: ''
};

const brandState = {
  status: 'all',
  category: 'all',
  year: 'all',
  editorId: null,
  loading: false,
  linkChecking: false,
  syncing: false,
  batchMode: false,
  batchSelected: [],
  view: 'endorsement',
  error: ''
};

let brandRemoteRows = [];
let brandLoadPromise = null;
let brandLoadedRemote = false;

// 本地补录预览：仅带 ?local-resources=1 时把 data/brand-endorsements-extra.json 合并进商务档案
const BRAND_LOCAL_EXTRA_URL = './data/brand-endorsements-extra.json';
let brandLocalExtraRows = [];
let brandLocalExtrasPromise = null;

function localResourcePreviewEnabled() {
  try {
    if (typeof location === 'undefined') return false;
    const host = String(location.hostname || '');
    const isLocalHost = host === '127.0.0.1' || host === 'localhost' || host === '';
    return isLocalHost && new URLSearchParams(location.search).has('local-resources');
  } catch (e) { return false; }
}

function brandMergeIdentity(row) {
  const brand = String(row && (row.brand_name || row.brand || row.name) || '').replace(/\s+/g, '').toLowerCase();
  const title = String(row && (row.title || row.role) || '').trim().toLowerCase();
  const artist = String(row && (row.artist || row.category) || '').trim();
  return `${brand}|${title}|${artist}`;
}

function mergeBrandLocalExtras(rows) {
  const out = Array.isArray(rows) ? rows.slice() : [];
  if (!brandLocalExtraRows.length) return out;
  const seen = new Set(out.map(brandMergeIdentity));
  brandLocalExtraRows.forEach(row => {
    const key = brandMergeIdentity(row);
    if (!key || seen.has(key)) return;
    seen.add(key);
    out.push(row);
  });
  return out;
}

function brandUseExtraRecords() {
  return localResourcePreviewEnabled() || brandIsAdmin();
}

function loadBrandLocalExtras() {
  if (!brandUseExtraRecords()) return Promise.resolve([]);
  if (brandLocalExtrasPromise) return brandLocalExtrasPromise;
  brandLocalExtrasPromise = fetch(BRAND_LOCAL_EXTRA_URL, { cache: 'no-store' })
    .then(res => res.ok ? res.json() : [])
    .then(list => { brandLocalExtraRows = Array.isArray(list) ? list : []; return brandLocalExtraRows; })
    .catch(() => []);
  return brandLocalExtrasPromise;
}

function brandEsc(v) {
  if (typeof travelEsc === 'function') return travelEsc(v);
  return String(v == null ? '' : v).replace(/[&<>"']/g, ch => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[ch]));
}

function brandPosterSource(value) {
  const src = String(value || '').trim();
  return (/^https?:\/\//i.test(src) || /^data:image\/(?:png|jpe?g|webp|gif);base64,/i.test(src)) ? src : '';
}

function brandPosterFieldHtml(prefix, value) {
  const poster = brandPosterSource(value);
  return `<div class="brand-form-row brand-poster-field">
    <label class="brand-form-label" for="${prefix}-poster-url">🖼️ 商务海报 / 宣传图（选填）</label>
    <div class="brand-poster-input-row">
      <input id="${prefix}-poster-url" class="brand-form-input" type="text" placeholder="图片链接，或从本机选择图片" value="${brandEsc(poster)}" oninput="updateBrandPosterPreview('${prefix}')" />
      <label class="brand-poster-upload liquid-silver-btn">📁 本地选择图片<input id="${prefix}-poster-file" type="file" accept="image/*" class="hidden" onchange="handleBrandPosterFile(this, '${prefix}')" /></label>
      <button type="button" id="${prefix}-poster-clear" class="brand-mini-btn ${poster ? '' : 'hidden'}" onclick="clearBrandPoster('${prefix}')">清除图片</button>
    </div>
    <button type="button" id="${prefix}-poster-preview" class="brand-poster-preview ${poster ? '' : 'hidden'}" onclick="openBrandPosterPreview('${prefix}')" title="点击预览大图"><img id="${prefix}-poster-thumb" src="${brandEsc(poster)}" alt="商务海报预览" referrerpolicy="no-referrer" /></button>
    <div class="brand-poster-hint">本机图片自动等比压缩为长边 ≤900px 的 JPEG，点击缩略图可预览。</div>
  </div>`;
}

// ===== 合作说明：直播空降 / 短期合作（可填时间）/ 长期合作 / 自定义 =====
const BRAND_PERIOD_TYPES = [
  { key: 'live', label: '直播空降' },
  { key: 'short', label: '短期合作' },
  { key: 'long', label: '长期合作' },
  { key: 'custom', label: '自定义' }
];

function brandPeriodTypeOf(period) {
  const text = String(period || '').trim();
  if (!text) return 'long';
  if (/^直播空降/.test(text)) return 'live';
  if (/^长期合作/.test(text)) return 'long';
  if (/^短期合作/.test(text)) return 'short';
  return 'custom';
}

// 从「短期合作 2026.08.01 - 2026.08.15」里拆出两个日期
function brandShortPeriodDates(period) {
  const text = String(period || '').replace(/^短期合作/, '').trim();
  const hits = text.match(/\d{4}[-./]\d{1,2}[-./]\d{1,2}/g) || [];
  const toIso = v => String(v || '').replace(/[/.]/g, '-');
  return { start: toIso(hits[0] || ''), end: toIso(hits[1] || '') };
}

function brandPeriodFieldsHtml(period) {
  const type = brandPeriodTypeOf(period);
  const dates = brandShortPeriodDates(period);
  const custom = type === 'custom' ? String(period || '') : '';
  return `<div class="brand-form-row brand-period-field">
    <span class="brand-form-label">合作说明</span>
    <div class="brand-period-row">
      <select id="brand-form-period-type" class="select-clean brand-period-type" onchange="updateBrandPeriodFields()">
        ${BRAND_PERIOD_TYPES.map(t => `<option value="${t.key}" ${t.key === type ? 'selected' : ''}>${t.label}</option>`).join('')}
      </select>
      <div id="brand-period-extra" class="brand-period-extra"></div>
    </div>
    <div class="brand-poster-hint">短期合作可填起止日期，留空就只显示「短期合作」；选自定义可以随便写。</div>
  </div>`;
}

function updateBrandPeriodFields() {
  const typeEl = document.getElementById('brand-form-period-type');
  const box = document.getElementById('brand-period-extra');
  if (!typeEl || !box) return;
  const type = typeEl.value;
  if (type === 'short') {
    if (!box.querySelector('[data-brand-period-start]')) {
      const existing = brandPeriodShortPeriodDatesCache;
      box.innerHTML = `
        <input data-brand-period-start type="date" class="brand-form-input brand-period-date" value="${brandEsc(existing.start || '')}" />
        <span class="brand-period-tilde">~</span>
        <input data-brand-period-end type="date" class="brand-form-input brand-period-date" value="${brandEsc(existing.end || '')}" />`;
    }
  } else if (type === 'custom') {
    if (!box.querySelector('[data-brand-period-custom]')) {
      box.innerHTML = `<input data-brand-period-custom type="text" maxlength="60" class="brand-form-input" placeholder="写你想显示的说明，如 品牌好友（季度）" value="${brandEsc(brandPeriodCustomCache || '')}" />`;
    }
  } else {
    box.innerHTML = '';
  }
}

let brandPeriodShortPeriodDatesCache = { start: '', end: '' };
let brandPeriodCustomCache = '';

function composeBrandPeriodValue() {
  const typeEl = document.getElementById('brand-form-period-type');
  const type = typeEl ? typeEl.value : 'long';
  if (type === 'live') return '直播空降';
  if (type === 'long') return '长期合作';
  if (type === 'short') {
    const start = String(document.querySelector('[data-brand-period-start]')?.value || '').trim();
    const end = String(document.querySelector('[data-brand-period-end]')?.value || '').trim();
    const fmt = iso => iso.replace(/-/g, '.');
    if (start && end) return `短期合作 ${fmt(start)} - ${fmt(end)}`;
    if (start) return `短期合作 ${fmt(start)} 起`;
    return '短期合作';
  }
  return String(document.querySelector('[data-brand-period-custom]')?.value || '').trim();
}
window.updateBrandPeriodFields = updateBrandPeriodFields;

// ===== 商务图集（多图）：编辑态暂存在 brandFormGallery =====
let brandFormGallery = [];

function brandGalleryBlockHtml() {
  return `<div class="brand-form-row brand-gallery-field">
    <span class="brand-form-label">🖼️ 商务图集（可多张，第一张作封面）</span>
    <div class="brand-gallery-add">
      <label class="brand-poster-upload liquid-silver-btn">📁 选择图片（可多选）
        <input type="file" accept="image/*" multiple class="hidden" onchange="handleBrandGalleryFiles(this)" />
      </label>
      <input id="brand-form-gallery-url" class="brand-form-input" type="text" placeholder="或粘贴图片链接后点添加" />
      <button type="button" class="brand-mini-btn" onclick="addBrandGalleryUrl()">＋ 添加链接</button>
    </div>
    <div id="brand-form-gallery" class="brand-gallery-grid"></div>
    <div class="brand-poster-hint">点缩略图可预览；点「设为封面」把这张移到第一张；单张自动压缩到长边 ≤1200px。</div>
  </div>`;
}

function renderBrandGalleryEditor() {
  const box = document.getElementById('brand-form-gallery');
  if (!box) return;
  if (!brandFormGallery.length) {
    box.innerHTML = '<div class="brand-gallery-empty">还没有图片，可直接多选上传，或用上方链接添加。</div>';
    return;
  }
  box.innerHTML = brandFormGallery.map((src, idx) => `
    <div class="brand-gallery-item ${idx === 0 ? 'is-cover' : ''}">
      <button type="button" class="brand-gallery-thumb" onclick="openBrandGalleryIndex(${idx})" title="点击预览大图">
        <img src="${brandEsc(src)}" alt="商务图 ${idx + 1}" referrerpolicy="no-referrer" loading="lazy" />
      </button>
      ${idx === 0 ? '<span class="brand-gallery-cover-tag">封面</span>' : `<button type="button" class="brand-gallery-mini" onclick="setBrandGalleryCover(${idx})">设为封面</button>`}
      <button type="button" class="brand-gallery-remove" onclick="removeBrandGalleryImage(${idx})" title="移除这张">✕</button>
    </div>`).join('');
}

async function handleBrandGalleryFiles(input) {
  const files = Array.from((input && input.files) || []);
  if (!files.length) return;
  try {
    if (typeof compressImageToDataURL !== 'function') throw new Error('当前浏览器不支持图片压缩');
    for (const file of files) {
      if (!/^image\//i.test(file.type)) continue;
      const dataUrl = await compressImageToDataURL(file, 1200, 0.82, Infinity);
      if (dataUrl) brandFormGallery.push(dataUrl);
    }
    renderBrandGalleryEditor();
  } catch (e) {
    toastError(`图片处理失败：${e && e.message ? e.message : '请换一张图片重试'}`, 5000);
  } finally {
    input.value = '';
  }
}

function addBrandGalleryUrl() {
  const input = document.getElementById('brand-form-gallery-url');
  const src = brandPosterSource(input && input.value);
  if (!src) { toastError('请填写有效的图片链接'); return; }
  brandFormGallery.push(src);
  if (input) input.value = '';
  renderBrandGalleryEditor();
}

function removeBrandGalleryImage(index) {
  brandFormGallery.splice(index, 1);
  renderBrandGalleryEditor();
}

function setBrandGalleryCover(index) {
  if (index <= 0 || index >= brandFormGallery.length) return;
  const [picked] = brandFormGallery.splice(index, 1);
  brandFormGallery.unshift(picked);
  renderBrandGalleryEditor();
}

function openBrandGalleryIndex(index) {
  if (typeof openLightbox === 'function' && brandFormGallery[index]) {
    openLightbox(brandFormGallery[index], `商务图 ${index + 1} / ${brandFormGallery.length}`);
  }
}

// 卡片上的多图入口：标题旁一个「🖼 N 张」按钮，点开可左右翻
function openBrandGallery(itemId) {
  const item = getBrand(itemId);
  const images = (item && item.posterUrls) || [];
  if (!images.length) return;
  let idx = 0;
  const old = document.getElementById('brand-gallery-lightbox');
  if (old) old.remove();
  const box = document.createElement('div');
  box.id = 'brand-gallery-lightbox';
  box.className = 'brand-gallery-lightbox';
  box.innerHTML = `
    <button type="button" class="brand-gallery-close" aria-label="关闭">✕</button>
    <button type="button" class="brand-gallery-nav is-prev" aria-label="上一张">‹</button>
    <figure class="brand-gallery-stage"><img alt="${brandEsc(item.brand)} · 商务图" referrerpolicy="no-referrer" /><figcaption></figcaption></figure>
    <button type="button" class="brand-gallery-nav is-next" aria-label="下一张">›</button>`;
  document.body.appendChild(box);
  const img = box.querySelector('img');
  const cap = box.querySelector('figcaption');
  const paint = () => {
    img.src = images[idx];
    cap.textContent = `${item.brand} · ${idx + 1} / ${images.length}`;
    box.classList.toggle('is-single', images.length < 2);
  };
  const close = () => { box.remove(); document.removeEventListener('keydown', onKey); };
  const onKey = ev => {
    if (ev.key === 'Escape') close();
    if (ev.key === 'ArrowLeft') { idx = (idx - 1 + images.length) % images.length; paint(); }
    if (ev.key === 'ArrowRight') { idx = (idx + 1) % images.length; paint(); }
  };
  box.querySelector('.brand-gallery-close').onclick = close;
  box.querySelector('.is-prev').onclick = () => { idx = (idx - 1 + images.length) % images.length; paint(); };
  box.querySelector('.is-next').onclick = () => { idx = (idx + 1) % images.length; paint(); };
  box.addEventListener('click', ev => { if (ev.target === box) close(); });
  document.addEventListener('keydown', onKey);
  paint();
}
window.handleBrandGalleryFiles = handleBrandGalleryFiles;
window.addBrandGalleryUrl = addBrandGalleryUrl;
window.removeBrandGalleryImage = removeBrandGalleryImage;
window.setBrandGalleryCover = setBrandGalleryCover;
window.openBrandGalleryIndex = openBrandGalleryIndex;
window.openBrandGallery = openBrandGallery;

function updateBrandPosterPreview(prefix) {
  const input = document.getElementById(`${prefix}-poster-url`);
  const preview = document.getElementById(`${prefix}-poster-preview`);
  const thumb = document.getElementById(`${prefix}-poster-thumb`);
  const clear = document.getElementById(`${prefix}-poster-clear`);
  const src = brandPosterSource(input && input.value);
  if (thumb) thumb.src = src;
  if (preview) preview.classList.toggle('hidden', !src);
  if (clear) clear.classList.toggle('hidden', !String(input && input.value || '').trim());
}

async function handleBrandPosterFile(input, prefix) {
  const file = input && input.files && input.files[0];
  if (!file) return;
  if (!/^image\//i.test(file.type)) { input.value = ''; return toastError('请选择图片文件'); }
  try {
    if (typeof compressImageToDataURL !== 'function') throw new Error('当前浏览器不支持图片压缩');
    const dataUrl = await compressImageToDataURL(file, 900, 0.82, Infinity);
    if (!dataUrl) throw new Error('图片压缩失败');
    const urlInput = document.getElementById(`${prefix}-poster-url`);
    if (urlInput) urlInput.value = dataUrl;
    updateBrandPosterPreview(prefix);
  } catch (e) {
    toastError(`图片处理失败：${e && e.message ? e.message : '请换一张图片重试'}`, 5000);
  } finally {
    input.value = '';
  }
}

function clearBrandPoster(prefix) {
  const input = document.getElementById(`${prefix}-poster-url`);
  if (input) input.value = '';
  updateBrandPosterPreview(prefix);
}

function openBrandPosterPreview(prefix) {
  const input = document.getElementById(`${prefix}-poster-url`);
  const src = brandPosterSource(input && input.value);
  if (src && typeof openLightbox === 'function') openLightbox(src, '商务海报 / 宣传图');
}

function brandPosterInputValue(prefix) {
  const input = document.getElementById(`${prefix}-poster-url`);
  const raw = String(input && input.value || '').trim();
  if (raw && !brandPosterSource(raw)) throw new Error('海报需为 http(s) 图片链接或本机选择的图片');
  return brandPosterSource(raw);
}

function brandIsAdmin() {
  return typeof canEditContent === 'function'
    ? canEditContent()
    : (typeof AppState !== 'undefined' && Boolean(AppState.isAdmin || AppState.isAdminPasswordVerified));
}

function brandCategoryColor(category) {
  const colors = (typeof ARTIST_COLORS !== 'undefined' && ARTIST_COLORS) || {};
  const raw = String(category || '').trim();
  const key = (raw === 'ONER全员' || raw === 'ONER' || raw === '全员') ? 'ONER' : raw;
  const parts = key.split(/[、,，/]+/).map(s => s.trim()).filter(Boolean);
  if (parts.length > 1) {
    const items = parts.map(name => colors[name]).filter(Boolean);
    if (items.length === parts.length) {
      const hexes = items.map(item => item.hex).filter(Boolean);
      const bg = hexes.length === parts.length
        ? (typeof makeCpGradient === 'function' ? makeCpGradient(hexes[0], hexes[1]) : `linear-gradient(135deg, ${hexes[0]} 0%, ${hexes[1]} 100%)`)
        : items[0].bg;
      return { bg, hex: hexes[0] || items[0].hex || '#DD0514' };
    }
    const first = colors[parts[0]];
    if (first) return { bg: first.bg || first.hex, hex: first.hex || '#DD0514' };
  }
  const item = colors[key] || colors['ONER'] || {};
  return {
    bg: item.bg || 'linear-gradient(135deg, #DD0514 0%, #8D0D0E 100%)',
    hex: item.hex || '#DD0514'
  };
}

function brandIsActiveValue(value) {
  if (value === false || value === 0) return false;
  if (value === true || value === 1) return true;
  const text = String(value == null ? '' : value).toLowerCase();
  return !(text === 'false' || text === '0' || text === 'no' || text === 'ended');
}

function normalizeBrandRecord(row) {
  const r = row || {};
  const rawCategory = String(r.artist || r.category || '').trim();
  const normalizedCategory = (rawCategory === 'ONER' || rawCategory === '全员') ? 'ONER全员' : rawCategory;
  const category = BRAND_CATEGORIES.includes(normalizedCategory) ? normalizedCategory : BRAND_CATEGORIES[0];
  const activeRaw = r.isActive !== undefined ? r.isActive : r.is_active;
  return {
    id: String(r.id || '').trim(),
    brand: String(r.brand_name || r.brand || r.name || '').trim(),
    title: String(r.title || r.role || '').trim(),
    category,
    isActive: brandIsActiveValue(activeRaw),
    announceDate: String(r.announce_date || r.announceDate || '').trim().slice(0, 10),
    period: String(r.period_text || r.period || '').trim(),
    note: String(r.note || '').trim(),
    officialUrl: String(r.official_url || r.officialUrl || '').trim(),
    posterUrl: String(r.poster_url || r.posterUrl || r.poster || '').trim(),
    posterUrls: (() => {
      let list = r.poster_urls || r.posterUrls || [];
      if (typeof list === 'string') {
        try { list = JSON.parse(list); } catch (e) { list = []; }
      }
      const cover = String(r.poster_url || r.posterUrl || r.poster || '').trim();
      const out = [];
      (Array.isArray(list) ? list : []).forEach(u => {
        const src = brandPosterSource(u);
        if (src && !out.includes(src)) out.push(src);
      });
      if (cover && !out.includes(cover)) out.unshift(cover);
      return out;
    })(),
    coopYear: (() => {
      const explicit = String(r.coop_year || r.coopYear || '').trim();
      if (/^\d{4}$/.test(explicit)) return explicit;
      const date = String(r.announce_date || r.announceDate || '').trim();
      const m = date.match(/^(\d{4})/);
      return m ? m[1] : '';
    })(),
    createdAt: String(r.created_at || r.createdAt || '').trim()
  };
}

// ===== 历史本机草稿：只作为“待同步副本”，不再参与云端列表渲染 =====
function readBrandLocalStore() {
  try {
    const raw = localStorage.getItem(BRAND_LOCAL_KEY);
    const data = raw ? JSON.parse(raw) : null;
    if (!data || typeof data !== 'object') return { created: [], overrides: {}, deleted: [] };
    return {
      created: Array.isArray(data.created) ? data.created : [],
      overrides: data.overrides && typeof data.overrides === 'object' ? data.overrides : {},
      deleted: Array.isArray(data.deleted) ? data.deleted.map(String) : []
    };
  } catch (e) {
    return { created: [], overrides: {}, deleted: [] };
  }
}

function clearBrandLocalStore() {
  try {
    localStorage.removeItem(BRAND_LOCAL_KEY);
    return true;
  } catch (e) {
    return false;
  }
}

function brandLocalDraftRecords() {
  const store = readBrandLocalStore();
  const seen = new Set();
  const list = [];
  const push = row => {
    const item = normalizeBrandRecord(row);
    if (!item.brand) return;
    const key = item.id || `${item.brand}|${item.title}|${item.createdAt}`;
    if (seen.has(key)) return;
    seen.add(key);
    list.push(item);
  };
  store.created.forEach(push);
  Object.keys(store.overrides || {}).forEach(id => {
    const row = store.overrides[id];
    if (row && typeof row === 'object') push(Object.assign({ id }, row));
  });
  return list;
}

function brandSortValue(item) {
  return String(item.announceDate || item.createdAt || '').replace(/[^0-9]/g, '').slice(0, 8);
}

function sortBrands(list) {
  return (list || []).slice().sort((a, b) => {
    if (a.isActive !== b.isActive) return a.isActive ? -1 : 1;
    const diff = brandSortValue(b).localeCompare(brandSortValue(a));
    if (diff) return diff;
    return String(a.brand).localeCompare(String(b.brand));
  });
}

function getBrands() {
  return sortBrands(
    (Array.isArray(brandRemoteRows) ? brandRemoteRows : [])
      .map(normalizeBrandRecord)
      .filter(item => item.id && item.brand)
  );
}

function getBrand(id) {
  const key = String(id || '');
  return getBrands().find(item => item.id === key) || null;
}

function brandRpcError(status, info, raw) {
  const err = new Error('brand-rpc-failed-' + status);
  err.status = status;
  err.code = String((info && (info.code || info.error_code)) || '');
  err.detail = String((info && (info.message || info.details || info.hint || info.error)) || raw || '').trim();
  return err;
}

function brandFriendlyError(err) {
  if (!err) return '未知错误';
  const status = Number(err.status || 0);
  const code = String(err.code || '');
  const detail = String(err.detail || err.message || '').trim();
  if (err.message === 'admin-key-cancelled') return '已取消输入管理员密码，本次操作未写入云端。';
  if (code === 'PGRST205' || /Could not find the table|relation .* does not exist/i.test(detail)) {
    return `云端表 ${BRAND_TABLE} 不存在。请先到 Supabase SQL Editor 执行 supabase/brand_endorsements.sql。`;
  }
  if (code === 'PGRST202' || /Could not find the function|function .* does not exist/i.test(detail)) {
    return '云端管理员 RPC 不存在或参数不匹配。请重新执行最新的 supabase/brand_endorsements.sql。';
  }
  if (status === 401 || status === 403 || code === '42501' || /invalid.*(key|password)|口令|密码|permission denied/i.test(detail)) {
    return `管理员口令校验未通过：${detail || '请确认与全站解锁口令一致。'}`;
  }
  if (/Failed to fetch|NetworkError|Load failed/i.test(detail)) {
    return '网络请求失败，请检查网络后重试；本次操作未写入云端。';
  }
  return detail || `请求失败（HTTP ${status || '未知'}）`;
}

function brandReportError(action, err) {
  const message = `${action}失败：${brandFriendlyError(err)}`;
  brandState.error = message;
  try { if (typeof toastError === 'function') toastError(message); } catch (e) { /* ignore */ }
  if (brandState.editorId === null) renderBrandPage();
  return message;
}

// ===== 云端读取（匿名 SELECT）=====
function brandRestHeaders() {
  if (typeof SB_HEADERS !== 'undefined') return SB_HEADERS;
  if (typeof OnerSupabaseConfig !== 'undefined') return OnerSupabaseConfig.getHeaders();
  return {};
}

async function fetchBrandRemote() {
  if (typeof SUPABASE_URL === 'undefined' || !SUPABASE_URL) {
    return { ok: false, rows: [], error: 'Supabase 未配置（缺少 SUPABASE_URL）' };
  }
  if (typeof fetch !== 'function') return { ok: false, rows: [], error: '当前浏览器不支持 fetch' };
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), 8000) : null;
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/${BRAND_TABLE}?select=id,brand_name,title,artist,is_active,announce_date,period_text,note,official_url,poster_url,poster_urls,coop_year,created_at&order=created_at.desc&limit=200`, {
      headers: brandRestHeaders(),
      signal: controller ? controller.signal : undefined
    });
    if (!res.ok) {
      let raw = '';
      let info = null;
      try { raw = await res.text(); } catch (e) { raw = ''; }
      try { info = raw ? JSON.parse(raw) : null; } catch (e) { info = null; }
      return { ok: false, rows: [], error: brandFriendlyError(brandRpcError(res.status, info, raw)) };
    }
    const rows = await res.json();
    return { ok: true, rows: Array.isArray(rows) ? rows : [] };
  } catch (e) {
    return { ok: false, rows: [], error: brandFriendlyError(e) };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

const BRAND_LIST_CACHE_TTL_MS = 30 * 60 * 1000;

async function loadBrands(force) {
  force = Boolean(force);
  if (brandLoadPromise && !force) return brandLoadPromise;
  if (force) publicDataCacheClear('brand:list');
  const useExtra = brandUseExtraRecords();
  const cachedRows = (!force && !useExtra) ? publicDataCacheRead('brand:list', BRAND_LIST_CACHE_TTL_MS) : null;
  if (Array.isArray(cachedRows)) {
    brandRemoteRows = cachedRows;
    brandLoadedRemote = true;
    brandState.loading = false;
    brandState.error = '';
    renderBrandPage();
    return;
  }
  brandState.loading = true;
  brandState.error = '';
  renderBrandPage();
  brandLoadPromise = (async () => {
    await loadBrandLocalExtras();
    const result = await fetchBrandRemote();
    if (result.ok) {
      brandRemoteRows = mergeBrandLocalExtras(result.rows);
      brandLoadedRemote = true;
      if (!useExtra) publicDataCacheWrite('brand:list', result.rows);
    } else {
      brandRemoteRows = mergeBrandLocalExtras([]);
      brandLoadedRemote = false;
      brandState.error = brandRemoteRows.length ? '' : `云端读取失败：${result.error || '未知错误'}`;
    }
    brandState.loading = false;
    renderBrandPage();
  })();
  try {
    await brandLoadPromise;
  } finally {
    brandLoadPromise = null;
  }
}

// ===== 云端写入：管理员口令 RPC，失败必须明确报错，不写本机伪装成功 =====
async function brandAdminRpc(fnName, params) {
  if (typeof checkinAdminRpc === 'function') return checkinAdminRpc(fnName, params);
  const key = typeof getSecurityAdminKey === 'function'
    ? String(getSecurityAdminKey() || '').trim()
    : '';
  if (!key) throw new Error('admin-key-cancelled');
  return brandRpc(fnName, Object.assign({}, params || {}, { p_admin_key: key }));
}

// 云端函数可能处于 ONER 或 ONER全员 两种校验版本：先按界面值提交，校验报错时自动回退旧值重试
async function brandAdminRpcArtistFallback(fnName, params) {
  try {
    return await brandAdminRpc(fnName, params);
  } catch (err) {
    const message = String((err && (err.message || err.detail)) || '');
    if (params && params.p_artist === 'ONER全员' && /合作对象|艺人|artist/i.test(message)) {
      return brandAdminRpc(fnName, Object.assign({}, params, { p_artist: BRAND_ONER_DB_LEGACY }));
    }
    throw err;
  }
}

async function brandRpc(fnName, params) {
  if (typeof SUPABASE_URL === 'undefined' || !SUPABASE_URL) {
    const err = new Error('brand-rpc-offline');
    err.detail = 'Supabase 未配置（缺少 SUPABASE_URL）';
    throw err;
  }
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fnName}`, {
    method: 'POST',
    headers: Object.assign({}, brandRestHeaders(), { 'Content-Type': 'application/json' }),
    body: JSON.stringify(params || {})
  });
  if (!res.ok) {
    let raw = '';
    let info = null;
    try { raw = await res.text(); } catch (e) { raw = ''; }
    try { info = raw ? JSON.parse(raw) : null; } catch (e) { info = null; }
    throw brandRpcError(res.status, info, raw);
  }
  return res.json().catch(() => null);
}

// ===== 筛选与卡片 =====
function brandStatusMatches(item, status) {
  if (status === 'active') return item.isActive;
  if (status === 'ended') return !item.isActive;
  return true;
}

function brandCategoryMatches(item, category) {
  return category === 'all' || item.category === category;
}

function brandAnnounceYear(item) {
  const digits = String(item && item.announceDate || '').replace(/[^0-9]/g, '');
  return digits.length >= 4 ? digits.slice(0, 4) : '';
}

function brandYears() {
  const set = new Set();
  getBrands().forEach(item => {
    const year = String(item.coopYear || brandAnnounceYear(item) || '').trim();
    if (year) set.add(year);
  });
  return Array.from(set).sort((a, b) => Number(b) - Number(a));
}

function brandYearMatches(item, year) {
  if (!year || year === 'all') return true;
  return String(item.coopYear || brandAnnounceYear(item) || '') === String(year);
}

function brandFilteredList() {
  return getBrands().filter(item => brandStatusMatches(item, brandState.status)
    && brandCategoryMatches(item, brandState.category)
    && brandYearMatches(item, brandState.year));
}

function brandStatusCount(status) {
  return getBrands().filter(item => brandStatusMatches(item, status)
    && brandCategoryMatches(item, brandState.category)
    && brandYearMatches(item, brandState.year)).length;
}

function brandCategoryCount(category) {
  return getBrands().filter(item => brandCategoryMatches(item, category)
    && brandStatusMatches(item, brandState.status)
    && brandYearMatches(item, brandState.year)).length;
}


function renderBrandFilters() {
  const box = document.getElementById('brand-filter-bar');
  if (!box) return;
  const statusOptions = [{ key: 'all', label: '全部' }].concat(BRAND_STATUSES);
  const categoryOptions = [{ key: 'all', label: '全部' }].concat(BRAND_CATEGORIES.map(c => ({ key: c, label: c })));
  box.innerHTML = `
    <div class="brand-filter-block">
      <span class="brand-filter-label">合作状态</span>
      <div class="brand-filter-row">
        ${statusOptions.map(opt => `<button type="button" class="brand-filter-chip ${brandState.status === opt.key ? 'is-active' : ''}"
          data-brand-status="${brandEsc(opt.key)}" onclick="setBrandStatusFilter('${brandEsc(opt.key)}')">${brandEsc(opt.label)}<span class="brand-filter-count">${brandStatusCount(opt.key)}</span></button>`).join('')}
      </div>
    </div>
    ${brandYears().length ? `<div class="brand-filter-block">
      <span class="brand-filter-label">合作年份</span>
      <div class="brand-filter-row">
        <button type="button" class="brand-filter-chip ${brandState.year === 'all' ? 'is-active' : ''}" onclick="setBrandYearFilter('all')">全部</button>
        ${brandYears().map(year => {
          const count = getBrands().filter(item => String(item.coopYear || brandAnnounceYear(item) || '') === String(year)).length;
          return `<button type="button" class="brand-filter-chip ${brandState.year === String(year) ? 'is-active' : ''}" onclick="setBrandYearFilter('${brandEsc(year)}')">${brandEsc(year)}<span class="brand-filter-count">${count}</span></button>`;
        }).join('')}
      </div>
    </div>` : ''}
    <div class="brand-filter-block">
      <span class="brand-filter-label">合作对象</span>
      <div class="brand-filter-row">
        ${categoryOptions.map(opt => {
          const color = opt.key === 'all' ? { hex: '#475569' } : brandCategoryColor(opt.key);
          return `<button type="button" class="brand-filter-chip brand-filter-member ${brandState.category === opt.key ? 'is-active' : ''}"
            style="--brand-accent:${brandEsc(color.hex)}" data-brand-category="${brandEsc(opt.key)}"
            onclick="setBrandCategoryFilter('${brandEsc(opt.key)}')">${brandEsc(opt.label)}<span class="brand-filter-count">${brandCategoryCount(opt.key)}</span></button>`;
        }).join('')}
      </div>
    </div>
  `;
}

function brandBadgeHtml(item) {
  const color = brandCategoryColor(item.category);
  return `<span class="brand-badge" style="background:${brandEsc(color.bg)}">${brandEsc(item.category)}</span>`;
}

function brandStatusChipHtml(item) {
  return item.isActive
    ? `<span class="brand-status is-active">🟢 正在合作中</span>`
    : `<span class="brand-status is-ended">⚪ 合作已结束</span>`;
}

function brandMetaText(item) {
  const date = item.announceDate || '待补充';
  const period = item.period || '长期合作';
  return `官宣：${date} · 合作说明：${period}`;
}

const BRAND_LINK_CHECK_KEY = 'onerland_endorse_link_checked_at';
const BRAND_LINK_DEAD_KEY = 'onerland_endorse_dead_links';
const BRAND_LINK_DEAD_HINTS = ['微博不存在', '该微博已被作者删除', '暂无查看权限', '微博已删除', '内容不存在', '抱歉，此页面暂时找不到', '页面不存在或已删除'];

function brandRawOfficialUrl(item) {
  const url = String(item && item.officialUrl || '').trim();
  return /^https?:\/\//i.test(url) ? url : '';
}

function brandDeadLinkSet() {
  try {
    const list = JSON.parse(localStorage.getItem(BRAND_LINK_DEAD_KEY) || '[]');
    return new Set(Array.isArray(list) ? list.map(String) : []);
  } catch (e) {
    return new Set();
  }
}

function brandMarkDeadLink(url) {
  const key = String(url || '').trim();
  if (!key) return;
  const set = brandDeadLinkSet();
  if (set.has(key)) return;
  set.add(key);
  try { localStorage.setItem(BRAND_LINK_DEAD_KEY, JSON.stringify(Array.from(set).slice(-300))); } catch (e) { /* 忽略配额 */ }
}

function brandOfficialUrl(item) {
  const url = brandRawOfficialUrl(item);
  if (!url) return '';
  return brandDeadLinkSet().has(url) ? '' : url;
}

async function brandProbeLink(url) {
  if (!/^https?:\/\//i.test(String(url || ''))) return { state: 'skip' };
  try {
    const res = await fetch(url, { method: 'GET', mode: 'cors', redirect: 'follow', cache: 'no-store', credentials: 'omit' });
    if (!res || res.type === 'opaque') return { state: 'skip' };
    if (res.status === 404 || res.status === 410) return { state: 'dead' };
    if (!res.ok) return { state: 'skip' };
    let text = '';
    try { text = String(await res.text()).slice(0, 20000); } catch (e) { return { state: 'valid' }; }
    if (BRAND_LINK_DEAD_HINTS.some(hint => text.includes(hint))) return { state: 'dead' };
    return { state: 'valid' };
  } catch (e) {
    // 跨域被拦截 / 网络受限：一律跳过，绝不误删
    return { state: 'skip' };
  }
}

async function brandClearDeadLink(item) {
  const url = brandRawOfficialUrl(item);
  if (!item || !item.id || !url) return false;
  if (brandIsAdmin()) {
    try {
      const record = normalizeBrandRecord(Object.assign({}, item, { official_url: null }));
      const params = brandRpcParams(record);
      params.p_id = item.id;
      await brandAdminRpc('admin_update_brand_endorsement', params);
      brandUpsertRemote(Object.assign({}, item, { officialUrl: '' }));
      publicDataCacheClear('brand:list');
      return true;
    } catch (e) {
      brandMarkDeadLink(url);
      return false;
    }
  }
  brandMarkDeadLink(url);
  return false;
}

async function brandRunLinkCheck(options) {
  const manual = Boolean(options && options.manual);
  if (brandState.linkChecking) return { valid: 0, cleaned: 0, skipped: 0, total: 0 };
  const targets = getBrands().filter(item => brandRawOfficialUrl(item));
  if (!targets.length) {
    if (manual && typeof showToast === 'function') showToast('当前没有可检测的官宣链接');
    return { valid: 0, cleaned: 0, skipped: 0, total: 0 };
  }
  brandState.linkChecking = true;
  if (manual) renderBrandPage();
  let valid = 0;
  let cleaned = 0;
  let skipped = 0;
  try {
    for (const item of targets) {
      const url = brandRawOfficialUrl(item);
      const result = await brandProbeLink(url);
      if (result.state === 'dead') {
        await brandClearDeadLink(item);
        cleaned += 1;
      } else if (result.state === 'valid') {
        valid += 1;
      } else {
        skipped += 1;
      }
    }
  } finally {
    brandState.linkChecking = false;
    try { localStorage.setItem(BRAND_LINK_CHECK_KEY, String(Date.now())); } catch (e) { /* 忽略 */ }
  }
  if (brandState.editorId === null) renderBrandPage();
  if (manual && typeof showToast === 'function') {
    showToast(`🔍 链接检测完成：有效 ${valid} 条 / 已自动清理失效 ${cleaned} 条${skipped ? ` / 跨域跳过 ${skipped} 条` : ''}`);
  }
  return { valid, cleaned, skipped, total: targets.length };
}

function brandLinkCheckDue() {
  try {
    const last = Number(localStorage.getItem(BRAND_LINK_CHECK_KEY) || 0);
    return !last || Date.now() - last > 24 * 60 * 60 * 1000;
  } catch (e) {
    return false;
  }
}

function brandCheckLinksManually() {
  if (!brandIsAdmin()) {
    if (typeof toastError === 'function') toastError('请先解锁管理员口令后再检测链接');
    return;
  }
  brandRunLinkCheck({ manual: true });
}

// 渲染后补齐已缓存的图片朝向（lazy 图若已加载则不用等 onload）
function brandSweepPosterOrient() {
  document.querySelectorAll('.brand-card-poster img').forEach(img => {
    if (img.complete && img.naturalWidth) brandPosterOrient(img);
  });
}

// 横版商务图：整卡宽幅展示并保留完整画面（不裁切），竖版仍走左侧小图
function brandPosterOrient(img) {
  if (!img || !img.naturalWidth || !img.naturalHeight) return;
  const card = img.closest('.brand-card');
  if (!card) return;
  const ratio = img.naturalWidth / img.naturalHeight;
  card.classList.toggle('is-wide-poster', ratio >= 1.12);
}

function brandCardHtml(item) {
  const admin = brandIsAdmin();
  const idAttr = brandEsc(item.id);
  const official = brandOfficialUrl(item);
  const images = Array.isArray(item.posterUrls) && item.posterUrls.length
    ? item.posterUrls
    : (brandPosterSource(item.posterUrl) ? [brandPosterSource(item.posterUrl)] : []);
  const poster = images[0] || '';
  const selected = (brandState.batchSelected || []).includes(String(item.id));
  return `
    <article class="brand-card ${item.isActive ? 'is-active' : 'is-ended'} ${poster ? 'has-poster' : ''} ${brandState.batchMode ? 'is-batch' : ''} ${selected ? 'is-selected' : ''}" data-brand-card="${idAttr}" ${brandState.batchMode ? `onclick="toggleBrandBatchSelect(event, '${idAttr}')"` : ''}>
      ${brandState.batchMode ? `<button type="button" class="brand-batch-check ${selected ? 'is-on' : ''}" aria-pressed="${selected}" onclick="event.stopPropagation(); toggleBrandBatchSelect(null, '${idAttr}')">${selected ? '✓' : ''}</button>` : ''}
      ${poster ? `<button type="button" class="brand-card-poster" onclick="event.stopPropagation(); openBrandGallery('${idAttr}')" title="点击查看商务图${images.length > 1 ? `（共 ${images.length} 张）` : '大图'}"><span class="brand-card-poster-bg" style="background-image:url('${brandEsc(poster)}')"></span><img src="${brandEsc(poster)}" alt="${brandEsc(item.brand)} · 商务图" loading="lazy" referrerpolicy="no-referrer" onload="brandPosterOrient(this)" />${images.length > 1 ? `<span class="brand-card-poster-count">🖼 ${images.length}</span>` : ''}</button>` : ''}
      <div class="brand-card-content">
      <div class="brand-card-head">
        <div class="brand-identity">
          ${brandBadgeHtml(item)}
          <div class="brand-name-wrap">
            <h3 class="brand-name">${official
              ? `<a class="brand-name-link" href="${brandEsc(official)}" target="_blank" rel="noopener noreferrer">${brandEsc(item.brand)}<span class="link-arrow">↗</span></a>`
              : brandEsc(item.brand)}</h3>
            <p class="brand-role">${brandEsc(item.title || '品牌合作')}</p>
            ${images.length > 1 ? `<button type="button" class="brand-gallery-entry" onclick="event.stopPropagation(); openBrandGallery('${idAttr}')" title="查看全部商务图">🖼 图集 ${images.length} 张</button>` : ''}
          </div>
        </div>
        ${brandStatusChipHtml(item)}
      </div>
      <p class="brand-meta">📅 ${brandEsc(brandMetaText(item))}</p>
      ${item.note ? `<p class="brand-note">📝 ${brandEsc(item.note)}</p>` : ''}
      ${admin && !brandState.batchMode ? `<div class="brand-card-foot">
        <div class="brand-card-admin">
          <button type="button" class="brand-mini-btn" onclick="openBrandEditor('${idAttr}')">✏️ 编辑</button>
          <button type="button" class="brand-mini-btn" onclick="toggleBrandStatus('${idAttr}')">🔄 ${item.isActive ? '标记已结束' : '恢复合作中'}</button>
          <button type="button" class="brand-mini-btn is-danger" onclick="deleteBrand('${idAttr}')">🗑️ 删除</button>
        </div>
      </div>` : ''}
      </div>
    </article>`;
}

// ===== 商务档案：批量编辑（合作说明 / 合作年份 / 状态） =====
function toggleBrandBatchMode() {
  brandState.batchMode = !brandState.batchMode;
  if (!brandState.batchMode) brandState.batchSelected = [];
  renderBrandPage();
}

function toggleBrandBatchSelect(ev, id) {
  if (ev && ev.target && ev.target.closest('a, input, .brand-card-poster, .brand-gallery-entry')) return;
  const key = String(id || '');
  if (!key) return;
  const list = Array.isArray(brandState.batchSelected) ? brandState.batchSelected.slice() : [];
  const at = list.indexOf(key);
  if (at >= 0) list.splice(at, 1); else list.push(key);
  brandState.batchSelected = list;
  renderBrandPage();
}

function brandBatchSelectAll() {
  const ids = brandFilteredList().map(item => String(item.id)).filter(Boolean);
  const allOn = ids.length && ids.every(id => brandState.batchSelected.includes(id));
  brandState.batchSelected = allOn ? [] : ids;
  renderBrandPage();
}

function updateBrandBatchPeriodFields() {
  const typeEl = document.getElementById('brand-batch-period-type');
  const box = document.getElementById('brand-batch-period-extra');
  if (!typeEl || !box) return;
  const type = typeEl.value;
  if (type === 'short') {
    if (!box.querySelector('[data-batch-period-start]')) {
      box.innerHTML = `<input data-batch-period-start type="date" class="brand-form-input brand-period-date" /><span class="brand-period-tilde">~</span><input data-batch-period-end type="date" class="brand-form-input brand-period-date" />`;
    }
  } else if (type === 'custom') {
    if (!box.querySelector('[data-batch-period-custom]')) {
      box.innerHTML = `<input data-batch-period-custom type="text" maxlength="60" class="brand-form-input" placeholder="这批统一写什么？" />`;
    }
  } else {
    box.innerHTML = '';
  }
}

function composeBrandBatchPeriod() {
  const type = document.getElementById('brand-batch-period-type')?.value || 'keep';
  if (type === 'keep') return null;
  if (type === 'live') return '直播空降';
  if (type === 'long') return '长期合作';
  if (type === 'short') {
    const start = String(document.querySelector('[data-batch-period-start]')?.value || '').trim();
    const end = String(document.querySelector('[data-batch-period-end]')?.value || '').trim();
    const fmt = iso => iso.replace(/-/g, '.');
    if (start && end) return `短期合作 ${fmt(start)} - ${fmt(end)}`;
    if (start) return `短期合作 ${fmt(start)} 起`;
    return '短期合作';
  }
  return String(document.querySelector('[data-batch-period-custom]')?.value || '').trim() || '长期合作';
}

async function applyBrandBatchEdit() {
  if (!brandIsAdmin()) { if (typeof toastError === 'function') toastError('请先解锁管理员口令'); return; }
  const ids = (brandState.batchSelected || []).slice();
  if (!ids.length) { if (typeof toastError === 'function') toastError('先勾选要修改的商务记录'); return; }
  const period = composeBrandBatchPeriod();
  const yearRaw = String(document.getElementById('brand-batch-year')?.value || '').trim();
  const coopYear = /^\d{4}$/.test(yearRaw) ? Number(yearRaw) : null;
  const statusRaw = document.getElementById('brand-batch-status')?.value || 'keep';
  const btn = document.getElementById('brand-batch-apply');
  if (btn) { btn.disabled = true; btn.textContent = `⏳ 正在修改 0/${ids.length}`; }
  let done = 0;
  const failed = [];
  for (const id of ids) {
    const item = getBrand(id);
    if (!item) { failed.push(id); continue; }
    try {
      const nextPeriod = period == null ? item.period : period;
      const nextActive = statusRaw === 'keep' ? item.isActive : statusRaw === 'active';
      const params = brandRpcParams(Object.assign({}, item, { period: nextPeriod, isActive: nextActive }));
      params.p_id = id;
      const data = await brandAdminRpc('admin_update_brand_endorsement', params);
      let saved = brandRpcRow(data) || Object.assign({}, item, { period: nextPeriod, isActive: nextActive });
      if (coopYear || (item.posterUrls || []).length) {
        try {
          const g = await brandAdminRpc('admin_set_brand_gallery', {
            p_id: id,
            p_poster_urls: item.posterUrls || [],
            p_coop_year: coopYear || (item.coopYear ? Number(item.coopYear) : null)
          });
          saved = brandRpcRow(g) || saved;
        } catch (e) { /* 图集 RPC 未执行时忽略，主字段已保存 */ }
      }
      brandUpsertRemote(saved);
      done += 1;
      if (btn) btn.textContent = `⏳ 正在修改 ${done}/${ids.length}`;
    } catch (e) {
      failed.push(item.brand || id);
    }
  }
  brandState.batchSelected = [];
  renderBrandPage();
  if (typeof showToast === 'function') {
    showToast(failed.length ? `⚠️ 已修改 ${done} 条，${failed.length} 条失败` : `☁️ 已批量修改 ${done} 条商务记录`);
  }
}

function brandViewSegHtml() {
  if (!brandIsAdmin()) return '';
  const view = ['endorsement', 'recognition', 'welfare'].includes(brandState.view) ? brandState.view : 'endorsement';
  return `<div class="nav-segment brand-view-seg" role="tablist" aria-label="商务档案视图">
    <button type="button" role="tab" aria-selected="${view === 'endorsement' ? 'true' : 'false'}" class="nav-pill ${view === 'endorsement' ? 'is-active' : ''}" onclick="setBrandView('endorsement')">代言合作</button>
    <button type="button" role="tab" aria-selected="${view === 'recognition' ? 'true' : 'false'}" class="nav-pill ${view === 'recognition' ? 'is-active' : ''}" onclick="setBrandView('recognition')">品牌认领</button>
    <button type="button" role="tab" aria-selected="${view === 'welfare' ? 'true' : 'false'}" class="nav-pill ${view === 'welfare' ? 'is-active' : ''}" onclick="setBrandView('welfare')">公益 / 大使</button>
  </div>`;
}

function setBrandView(view) {
  brandState.view = (brandIsAdmin() && ['endorsement', 'recognition', 'welfare'].includes(view)) ? view : 'endorsement';
  brandState.editorId = null;
  renderBrandPage();
}
window.setBrandView = setBrandView;

function renderBrandPage() {
  const body = document.getElementById('brand-modal-body');
  if (!body) return;
  if (brandState.editorId !== null) {
    renderBrandEditor(brandState.editorId);
    return;
  }
  const activeView = brandIsAdmin() ? brandState.view : 'endorsement';
  if (activeView === 'recognition' && typeof window.renderBrandRecognitionPage === 'function') {
    window.renderBrandRecognitionPage();
    return;
  }
  if (activeView === 'welfare' && typeof window.renderBrandWelfarePage === 'function') {
    window.renderBrandWelfarePage();
    return;
  }
  const items = brandFilteredList();
  const all = getBrands();
  const localDraftCount = brandIsAdmin() ? brandLocalDraftRecords().length : 0;
  body.innerHTML = `
    ${brandViewSegHtml()}
    <div class="brand-toolbar">
      <div class="brand-toolbar-copy">
        <span class="brand-toolbar-title">📌 代言与合作记录</span>
        <span class="brand-toolbar-sub">正在合作置顶 · 历史商务按官宣时间回顾</span>
      </div>
      <div class="brand-toolbar-actions">
        <button type="button" class="brand-submit-btn" onclick="openEndorsementSubmissionModal()">➕ 补充商务</button>
        ${brandIsAdmin() ? `<div class="brand-admin-toolbar">
          <button type="button" class="brand-add-btn" onclick="openBrandEditor()">+ 新增商务合作</button>
          <button type="button" class="brand-add-btn" onclick="toggleBrandBatchMode()">${brandState.batchMode ? '✕ 退出批量' : '☑️ 批量编辑'}</button>
          <button type="button" class="brand-add-btn" onclick="brandCheckLinksManually()" ${brandState.linkChecking ? 'disabled' : ''}>🔍 ${brandState.linkChecking ? '检测中…' : '检测链接有效性'}</button>
          ${localDraftCount ? `<button type="button" class="brand-sync-btn" onclick="syncLocalBrandsToCloud()">☁️ 将本机商务记录一键同步到云端（${localDraftCount}）</button>` : ''}
          <button type="button" class="brand-refresh-btn" onclick="loadBrands(true)">🔄 刷新云端</button>
          <span class="brand-admin-hint">🔓 管理员已解锁</span>
        </div>` : ''}
      </div>
    </div>
    ${brandIsAdmin() ? endorsementSubmissionPanelHtml() : ''}
    <div class="brand-filter-bar" id="brand-filter-bar"></div>
    ${brandState.loading && !all.length ? '<div class="brand-empty">⏳ 正在从 Supabase 读取商务档案…</div>' : (items.length
      ? `<div class="brand-grid">${items.map(brandCardHtml).join('')}</div>`
      : `<div class="brand-empty">${brandState.error && !all.length
        ? '☁️ 云端商务档案读取失败，请按下方提示处理后再刷新。'
        : (all.length
          ? '当前筛选下没有商务记录，换个状态或合作对象看看吧'
          : (brandIsAdmin()
            ? '商务档案还是空的：点「+ 新增商务合作」记录第一条代言吧'
            : '商务档案整理中，敬请期待'))}</div>`)}
    ${brandState.error ? `<p class="brand-sync-note">⚠️ ${brandEsc(brandState.error)}</p>` : ''}
    ${brandState.batchMode ? `<div class="brand-batch-bar">
      <div class="brand-batch-head">
        <strong>☑️ 批量编辑</strong>
        <span>已选 ${(brandState.batchSelected || []).length} 条</span>
        <button type="button" class="brand-mini-btn" onclick="brandBatchSelectAll()">全选 / 取消</button>
      </div>
      <div class="brand-batch-fields">
        <div class="brand-batch-field brand-batch-period-field"><span>合作说明</span>
          <div class="brand-batch-period-inline">
            <select id="brand-batch-period-type" class="select-clean" onchange="updateBrandBatchPeriodFields()">
              <option value="keep">不修改</option>
              <option value="live">直播空降</option>
              <option value="short">短期合作</option>
              <option value="long">长期合作</option>
              <option value="custom">自定义</option>
            </select>
            <div id="brand-batch-period-extra" class="brand-batch-extra"></div>
          </div>
        </div>
        <label class="brand-batch-field"><span>合作年份</span>
          <input id="brand-batch-year" type="number" min="2000" max="2099" step="1" class="brand-form-input" placeholder="不改就留空" />
        </label>
        <label class="brand-batch-field"><span>状态</span>
          <select id="brand-batch-status" class="select-clean">
            <option value="keep">不修改</option>
            <option value="active">🟢 正在合作中</option>
            <option value="ended">⚪ 合作已结束</option>
          </select>
        </label>
        <button type="button" id="brand-batch-apply" class="brand-action-btn is-primary" onclick="applyBrandBatchEdit()">应用到已选</button>
      </div>
      <div class="brand-poster-hint">只修改你填了的项，留空 / 不修改的保持原样；图片和图集不动。</div>
    </div>` : ''}
  `;
  renderBrandFilters();
  try { if (typeof refreshSegmentedThumbs === 'function') setTimeout(refreshSegmentedThumbs, 30); } catch (e) { /* ignore */ }
  requestAnimationFrame(() => brandSweepPosterOrient());
}

function setBrandStatusFilter(key) {
  brandState.status = ['all', 'active', 'ended'].includes(String(key || '')) ? String(key) : 'all';
  renderBrandPage();
}

function setBrandYearFilter(key) {
  const year = String(key || 'all');
  brandState.year = year === 'all' || brandYears().includes(year) ? year : 'all';
  renderBrandPage();
}

function setBrandCategoryFilter(key) {
  brandState.category = ['all'].concat(BRAND_CATEGORIES).includes(String(key || '')) ? String(key) : 'all';
  renderBrandPage();
}

// ===== 新增 / 编辑 =====
function renderBrandEditor(itemId) {
  const body = document.getElementById('brand-modal-body');
  if (!body) return;
  const isEdit = Boolean(itemId);
  const item = isEdit ? getBrand(itemId) : null;
  if (isEdit && !item) {
    body.innerHTML = '<div class="brand-empty">这条商务记录可能已被删除，请返回列表刷新。</div>';
    return;
  }
  const category = item ? item.category : BRAND_CATEGORIES[0];
  const active = item ? item.isActive : true;
  const url = item ? item.officialUrl : '';
  const poster = item ? item.posterUrl : '';
  brandFormGallery = (item && Array.isArray(item.posterUrls) && item.posterUrls.length)
    ? item.posterUrls.slice()
    : (brandPosterSource(poster) ? [brandPosterSource(poster)] : []);
  body.innerHTML = `
    <form class="brand-editor-card" onsubmit="event.preventDefault(); submitBrandEditor();">
      <div class="brand-editor-head">
        <button type="button" class="brand-back-btn" onclick="closeBrandEditor()">← 返回商务列表</button>
        <span class="brand-editor-tip">${isEdit ? '✏️ 编辑商务合作' : '+ 新增商务合作'}</span>
      </div>
      <div class="brand-form-row">
        <label class="brand-form-label" for="brand-form-name">品牌名称 <span class="brand-req">*</span></label>
        <input id="brand-form-name" class="brand-form-input" type="text" maxlength="60" required
          placeholder="如：某品牌官方旗舰店" value="${item ? brandEsc(item.brand) : ''}" />
      </div>
      <div class="brand-form-row">
        <label class="brand-form-label" for="brand-form-title">合作头衔 <span class="brand-req">*</span></label>
        <input id="brand-form-title" class="brand-form-input" type="text" maxlength="40" required
          placeholder="如：品牌代言人 / 品牌挚友 / 星推官" value="${item ? brandEsc(item.title) : ''}" />
      </div>
      <div class="brand-form-row">
        <span class="brand-form-label">合作对象 <span class="brand-req">*</span></span>
        <div class="brand-form-radios">
          ${BRAND_CATEGORIES.map(cat => {
            const color = brandCategoryColor(cat);
            return `<label class="brand-radio" style="--brand-accent:${brandEsc(color.hex)}">
              <input type="radio" name="brand-category" value="${brandEsc(cat)}" ${cat === category ? 'checked' : ''} />
              <span>${brandEsc(cat)}</span>
            </label>`;
          }).join('')}
        </div>
      </div>
      <div class="brand-form-row">
        <span class="brand-form-label">当前状态 <span class="brand-req">*</span></span>
        <div class="brand-form-radios">
          ${BRAND_STATUSES.map(st => `<label class="brand-radio brand-radio-status">
            <input type="radio" name="brand-status" value="${st.key}" ${((st.key === 'active') === active) ? 'checked' : ''} />
            <span>${brandEsc(st.label)}</span>
          </label>`).join('')}
        </div>
      </div>
      <div class="brand-form-grid">
        <div class="brand-form-row">
          <label class="brand-form-label" for="brand-form-date">官宣日期</label>
          <input id="brand-form-date" class="brand-form-input" type="date" value="${item ? brandEsc(item.announceDate) : ''}" />
        </div>
        ${brandPeriodFieldsHtml(item ? item.period : '')}
        <div class="brand-form-row">
          <label class="brand-form-label" for="brand-form-year">合作年份</label>
          <input id="brand-form-year" class="brand-form-input" type="number" min="2000" max="2099" step="1"
            placeholder="如：2026（留空则按官宣日期）" value="${item ? brandEsc(item.coopYear || '') : ''}" />
        </div>
      </div>
      <div class="brand-form-row">
        <label class="brand-form-label" for="brand-form-note">合作备注</label>
        <textarea id="brand-form-note" class="brand-form-textarea" rows="3" maxlength="300"
          placeholder="选填，如主推产品线 / 合作内容">${item ? brandEsc(item.note) : ''}</textarea>
      </div>
      <div class="brand-form-row">
        <label class="brand-form-label" for="brand-form-url">官方链接 URL</label>
        <input id="brand-form-url" class="brand-form-input" type="url" maxlength="400" onblur="normalizeMediaUrlInput(this)"
          placeholder="选填，官方旗舰店 / 官宣微博 / 活动页（无返佣，纯官方入口）" value="${brandEsc(url)}" />
      </div>
      ${brandGalleryBlockHtml()}
      <div class="brand-form-actions">
        <button type="submit" class="brand-action-btn is-primary">💾 保存商务合作</button>
        <button type="button" class="brand-action-btn" onclick="closeBrandEditor()">取消</button>
      </div>
    </form>`;
  brandPeriodShortPeriodDatesCache = brandShortPeriodDates(item ? item.period : '');
  brandPeriodCustomCache = brandPeriodTypeOf(item ? item.period : '') === 'custom' ? String((item && item.period) || '') : '';
  updateBrandPeriodFields();
  renderBrandGalleryEditor();
}

function openBrandEditor(itemId) {
  if (!brandIsAdmin()) {
    if (typeof toastError === 'function') toastError('请先解锁管理员口令后再编辑商务档案');
    return;
  }
  brandState.editorId = itemId ? String(itemId) : '';
  renderBrandPage();
  const body = document.getElementById('brand-modal-body');
  if (body) body.scrollTop = 0;
}

function closeBrandEditor() {
  brandState.editorId = null;
  renderBrandPage();
}

function brandCloudRow(item) {
  return {
    brand_name: String(item.brand || '').trim(),
    title: String(item.title || '').trim(),
    artist: BRAND_CATEGORIES.includes(item.category) ? item.category : BRAND_CATEGORIES[0],
    is_active: Boolean(item.isActive),
    period_text: String(item.period || '').trim() || null,
    note: String(item.note || '').trim() || null,
    official_url: String(item.officialUrl || '').trim() || null,
    poster_url: String(item.posterUrl || '').trim() || null,
    announce_date: String(item.announceDate || '').trim().slice(0, 10) || null
  };
}

function brandRpcParams(item) {
  const row = brandCloudRow(item);
  return {
    p_brand_name: row.brand_name,
    p_title: row.title,
    p_artist: row.artist,
    p_is_active: row.is_active,
    p_period_text: row.period_text,
    p_note: row.note,
    p_official_url: row.official_url,
    p_announce_date: row.announce_date,
    p_poster_url: row.poster_url
  };
}

function brandRpcRow(data) {
  const row = data && data.row ? data.row : (Array.isArray(data) ? data[0] : data);
  if (!row || !row.id) return null;
  return normalizeBrandRecord(row);
}

function brandUpsertRemote(saved) {
  if (!saved || !saved.id) return;
  publicDataCacheClear('brand:list');
  const idx = brandRemoteRows.findIndex(x => String(x.id) === String(saved.id));
  if (idx >= 0) brandRemoteRows[idx] = Object.assign({}, brandRemoteRows[idx], brandCloudRow(saved), {
    id: saved.id,
    created_at: saved.createdAt || brandRemoteRows[idx].created_at
  });
  else brandRemoteRows.push(Object.assign({ id: saved.id, created_at: saved.createdAt || new Date().toISOString() }, brandCloudRow(saved)));
}

async function submitBrandEditor() {
  if (!brandIsAdmin()) {
    if (typeof toastError === 'function') toastError('管理员状态已失效，请重新解锁');
    return;
  }
  const nameEl = document.getElementById('brand-form-name');
  const titleEl = document.getElementById('brand-form-title');
  const dateEl = document.getElementById('brand-form-date');
  const noteEl = document.getElementById('brand-form-note');
  const urlEl = document.getElementById('brand-form-url');
  const categoryEl = document.querySelector('input[name="brand-category"]:checked');
  const statusEl = document.querySelector('input[name="brand-status"]:checked');
  const brand = String(nameEl ? nameEl.value : '').trim();
  const title = String(titleEl ? titleEl.value : '').trim();
  const category = categoryEl ? String(categoryEl.value || '') : '';
  const isActive = statusEl ? statusEl.value === 'active' : true;
  const announceDate = String(dateEl ? dateEl.value : '').trim().slice(0, 10);
  const period = composeBrandPeriodValue();
  const note = String(noteEl ? noteEl.value : '').trim();
  const url = typeof normalizeMediaUrl === 'function'
    ? normalizeMediaUrl(urlEl ? urlEl.value : '')
    : String(urlEl ? urlEl.value : '').trim();
  if (urlEl && url && urlEl.value !== url) urlEl.value = url;

  if (!brand) {
    if (typeof toastError === 'function') toastError('请填写品牌名称');
    if (nameEl) nameEl.focus();
    return;
  }
  if (!title) {
    if (typeof toastError === 'function') toastError('请填写合作头衔');
    if (titleEl) titleEl.focus();
    return;
  }
  if (!BRAND_CATEGORIES.includes(category)) {
    if (typeof toastError === 'function') toastError('请选择合作对象');
    return;
  }
  if (url && !/^https?:\/\//i.test(url)) {
    if (typeof toastError === 'function') toastError('官方链接需以 http:// 或 https:// 开头');
    return;
  }
  // 图集：本机图片先落云存储，记录里只留链接；第一张即封面
  let gallery = brandFormGallery.slice();
  try {
    if (gallery.length && typeof uploadInlineMediaIfNeeded === 'function') {
      gallery = await Promise.all(gallery.map(async src => (
        /^data:image\//i.test(src) ? uploadInlineMediaIfNeeded(src, 'brand') : src
      )));
    }
  } catch (e) {
    if (typeof toastError === 'function') toastError(e.message);
    return;
  }
  const posterUrl = gallery[0] || '';
  const coopYearRaw = String(document.getElementById('brand-form-year')?.value || '').trim();
  const coopYear = /^\d{4}$/.test(coopYearRaw) ? Number(coopYearRaw) : null;

  const isEdit = Boolean(brandState.editorId);
  const id = isEdit ? brandState.editorId : '';
  const record = normalizeBrandRecord({
    id,
    brand_name: brand,
    title,
    artist: category,
    is_active: isActive,
    announce_date: announceDate || null,
    period_text: period || null,
    note: note || null,
    official_url: url || null,
    poster_url: posterUrl || null,
    poster_urls: gallery,
    coop_year: coopYear
  });
  const params = brandRpcParams(record);
  if (isEdit) params.p_id = id;

  try {
    const data = await brandAdminRpcArtistFallback(
      isEdit ? 'admin_update_brand_endorsement' : 'admin_create_brand_endorsement',
      params
    );
    const saved = brandRpcRow(data) || normalizeBrandRecord(Object.assign({}, record, { id: isEdit ? id : '' }));
    // 图集 / 合作年份单独写：不改变原有创建·编辑函数签名，旧库未执行 SQL 时也能保存主记录
    let savedWithGallery = saved;
    if (saved && saved.id) {
      try {
        const galleryData = await brandAdminRpc('admin_set_brand_gallery', {
          p_id: saved.id,
          p_poster_urls: gallery,
          p_coop_year: coopYear
        });
        savedWithGallery = brandRpcRow(galleryData) || saved;
      } catch (galleryErr) {
        console.warn('商务图集写入失败：', galleryErr);
        if (typeof showToast === 'function') {
          toastError('主记录已保存，但图集/年份未写入：请先执行 supabase/20261202_brand_gallery_year.sql', 6000);
        }
      }
    }
    brandUpsertRemote(savedWithGallery);
    brandState.editorId = null;
    brandState.error = '';
    renderBrandPage();
    if (typeof showToast === 'function' && savedWithGallery === saved && gallery.length > 1) {
      showToast('☁️ 商务合作已保存（图集未能写入云端，请先执行 SQL）');
    } else if (typeof showToast === 'function') {
      showToast(isEdit ? '☁️ 商务合作已更新到云端' : '☁️ 商务合作已新增到云端');
    }
  } catch (err) {
    brandReportError(isEdit ? '更新商务合作' : '新增商务合作', err);
  }
}

async function toggleBrandStatus(itemId) {
  const id = String(itemId || '');
  if (!id) return;
  if (!brandIsAdmin()) {
    toastError('请先解锁管理员口令后再修改商务状态');
    return;
  }
  const item = getBrand(id);
  if (!item) return;
  const next = !item.isActive;
  try {
    const data = await brandAdminRpc('admin_set_brand_endorsement_status', {
      p_id: id,
      p_is_active: next
    });
    const saved = brandRpcRow(data) || Object.assign({}, item, { isActive: next });
    brandUpsertRemote(saved);
    brandState.error = '';
    renderBrandPage();
    if (typeof showToast === 'function') {
      showToast(next ? `☁️ 已切换为「🟢 正在合作中」：${item.brand}` : `☁️ 已切换为「⚪ 合作已结束」：${item.brand}`);
    }
  } catch (err) {
    brandReportError('切换商务合作状态', err);
  }
}

async function deleteBrand(itemId) {
  const id = String(itemId || '');
  if (!id) return;
  if (!brandIsAdmin()) {
    if (typeof toastError === 'function') toastError('请先解锁管理员口令后再删除商务档案');
    return;
  }
  const item = getBrand(id);
  if (!await confirmModal(`确认彻底删除「${item ? item.brand : '这条'}」的商务记录？删除后无法恢复。`, { okText: "删除", danger: true })) return;
  try {
    await brandAdminRpc('admin_delete_brand_endorsement', { p_id: id });
    publicDataCacheClear('brand:list');
    brandRemoteRows = brandRemoteRows.filter(x => String(x.id) !== id);
    brandState.error = '';
    renderBrandPage();
    if (typeof showToast === 'function') showToast(`☁️ 已从云端彻底删除「${item ? item.brand : '商务记录'}」`);
  } catch (err) {
    brandReportError('删除商务合作', err);
  }
}

// ===== 本机历史草稿 → Supabase 批量上云 =====
async function syncLocalBrandsToCloud() {
  if (!brandIsAdmin()) {
    if (typeof toastError === 'function') toastError('请先解锁管理员口令后再同步本机记录');
    return;
  }
  if (brandState.syncing) return;
  const drafts = brandLocalDraftRecords();
  if (!drafts.length) {
    if (typeof showToast === 'function') showToast('本机没有待同步的商务记录');
    return;
  }
  const remoteIds = new Set(getBrands().map(item => item.id));
  const remoteKeys = new Set(getBrands().map(item => `${item.brand}|${item.title}|${item.announceDate}`));
  const updates = [];
  const inserts = [];
  drafts.forEach(item => {
    if (item.id && remoteIds.has(item.id)) updates.push(item);
    else if (!remoteKeys.has(`${item.brand}|${item.title}|${item.announceDate}`)) inserts.push(item);
  });

  brandState.syncing = true;
  try {
    for (let i = 0; i < updates.length; i++) {
      const params = brandRpcParams(updates[i]);
      params.p_id = updates[i].id;
      await brandAdminRpc('admin_update_brand_endorsement', params);
    }
    if (inserts.length) {
      await brandAdminRpc('admin_import_brand_endorsements', {
        p_rows: inserts.map(brandCloudRow)
      });
    }
    clearBrandLocalStore();
    brandState.error = '';
    await loadBrands(true);
    const total = updates.length + inserts.length;
    if (typeof showToast === 'function') {
      showToast(total
        ? `☁️ 已同步 ${total} 条本机商务记录到云端`
        : '☁️ 本机记录与云端重复，已清理本机临时缓存');
    }
  } catch (err) {
    brandReportError('同步本机商务记录到云端', err);
  } finally {
    brandState.syncing = false;
    renderBrandPage();
  }
}

// ===== 居中毛玻璃浮窗 =====
function ensureBrandModal() {
  let modal = document.getElementById('brand-modal');
  if (modal) return modal;
  modal = document.createElement('div');
  modal.id = 'brand-modal';
  modal.className = 'travel-modal brand-modal hidden';
  modal.innerHTML = `
    <div class="travel-shell brand-shell" role="dialog" aria-modal="true" aria-label="商务档案">
      <div class="travel-head">
        <div class="travel-title-wrap">
          <div class="travel-title">💼 商务档案</div>
          <div class="travel-sub">代言合作 · 品牌认领 · 公益 / 大使</div>
        </div>
        <button type="button" class="travel-close" data-brand-close aria-label="关闭">✕</button>
      </div>
      <div class="travel-body brand-modal-body" id="brand-modal-body"></div>
      <div class="travel-foot">商务信息以品牌官方公告为准；官方链接直达品牌 / 平台页面，本站不产生任何返佣。</div>
    </div>
  `;
  document.body.appendChild(modal);
  modal.addEventListener('click', event => {
    if (event.target === modal || event.target.closest('[data-brand-close]')) closeBrandModal();
  });
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || modal.classList.contains('hidden')) return;
    if (document.getElementById('chant-image-modal')) return;
    if (brandState.editorId !== null) {
      closeBrandEditor();
      return;
    }
    closeBrandModal();
  }, true);
  return modal;
}

function openBrandModal(status) {
  const modal = ensureBrandModal();
  const requested = String(status || '').trim();
  brandState.status = ['active', 'ended'].includes(requested) ? requested : 'all';
  brandState.category = 'all';
  brandState.view = 'endorsement';
  brandState.editorId = null;
  modal.classList.remove('hidden');
  document.body.classList.add('travel-modal-open');
  renderBrandPage();
  // 打开弹窗必须以云端为准重新拉取；若已有请求在途则复用它，避免重复请求。
  loadBrands(!brandLoadPromise);
  if (brandIsAdmin()) loadEndorsementSubmissions(true);
  if (brandLinkCheckDue()) {
    window.setTimeout(() => { brandRunLinkCheck({ manual: false }); }, 1600);
  }
  const body = modal.querySelector('#brand-modal-body');
  if (body) body.scrollTop = 0;
}

function closeBrandModal() {
  const modal = document.getElementById('brand-modal');
  brandState.editorId = null;
  if (modal) modal.classList.add('hidden');
  if (!document.querySelector('.travel-modal:not(.hidden)')) {
    document.body.classList.remove('travel-modal-open');
  }
}


/* ================= 💼 商务档案访客投稿 ================= */
function endorsementCleanTrackingUrl(raw) {
  const text = String(raw || '').trim();
  if (!text) return '';
  try {
    const url = new URL(text);
    Array.from(url.searchParams.keys()).forEach(key => {
      if (/^(utm_|spm$|share_|from$|source$|vd_source$|buvid|share_source$|share_medium$|share_plat$|share_tag$|timestamp$|unique_k$)/i.test(key)) {
        url.searchParams.delete(key);
      }
    });
    url.hash = '';
    return url.toString();
  } catch (e) {
    return text;
  }
}

function endorsementSubmissionEnsureModal() {
  let modal = document.getElementById('endorsement-submission-modal');
  if (modal) {
    if (modal.parentNode !== document.body) document.body.appendChild(modal);
    return modal;
  }
  const artists = BRAND_CATEGORIES.map(name => `<option value="${brandEsc(name)}">${brandEsc(name)}</option>`).join('');
  const roles = ENDORSEMENT_TITLE_ROLES.map(name => `<option value="${brandEsc(name)}">${brandEsc(name)}</option>`).join('');
  document.body.insertAdjacentHTML('beforeend', `
    <div id="endorsement-submission-modal" class="endorsement-submit-overlay hidden" onclick="if(event.target===this)closeEndorsementSubmissionModal()">
      <div class="endorsement-submit-card" role="dialog" aria-modal="true" aria-labelledby="endorsement-submit-heading">
        <div class="endorsement-submit-head">
          <div>
            <h3 id="endorsement-submit-heading">💼 补充商务档案（固定格式）</h3>
            <p>提交后进入静默审核队列，通过后自动更新到商务档案。</p>
          </div>
          <button type="button" class="endorsement-submit-close" onclick="closeEndorsementSubmissionModal()" aria-label="关闭商务投稿弹窗">✕</button>
        </div>
        <div class="endorsement-submit-body">
          <label class="endorsement-submit-field">
            <span>涉及艺人 <b>*</b></span>
            <select id="endorsement-submit-artist">${artists}</select>
          </label>
          <label class="endorsement-submit-field">
            <span>品牌名称 <b>*</b></span>
            <input id="endorsement-submit-brand" type="text" maxlength="80" placeholder="例：某品牌" />
          </label>
          <label class="endorsement-submit-field">
            <span>合作头衔 <b>*</b></span>
            <select id="endorsement-submit-role">${roles}</select>
          </label>
          <label class="endorsement-submit-field">
            <span>官宣日期 <b>*</b></span>
            <input id="endorsement-submit-date" type="date" />
          </label>
          <label class="endorsement-submit-field">
            <span>官宣链接</span>
            <input id="endorsement-submit-url" type="url" placeholder="https://…（选填，自动去除追踪参数）" onblur="cleanEndorsementSubmissionUrl(this)" />
          </label>
          ${brandPosterFieldHtml('endorsement-submit', '')}
          <label class="endorsement-submit-field">
            <span>补充说明</span>
            <input id="endorsement-submit-note" type="text" maxlength="40" placeholder="最多 40 字，选填" />
          </label>
          <label class="endorsement-submit-field">
            <span>署名昵称（选填，审核通过后登上首页感谢名单）</span>
            <input id="endorsement-submit-nickname" type="text" maxlength="16" autocomplete="nickname" placeholder="不填则匿名，最多 16 字" />
          </label>
          <div class="endorsement-submit-actions">
            <button type="button" class="brand-mini-btn" onclick="closeEndorsementSubmissionModal()">取消</button>
            <button type="button" id="endorsement-submit-submit" class="endorsement-submit-primary" onclick="submitEndorsementSubmission()">提交审核</button>
          </div>
        </div>
      </div>
    </div>`);
  return document.getElementById('endorsement-submission-modal');
}

function openEndorsementSubmissionModal() {
  const modal = endorsementSubmissionEnsureModal();
  if (!modal) return;
  document.body.appendChild(modal);
  modal.classList.remove('hidden');
  const nick = document.getElementById('endorsement-submit-nickname');
  if (nick && !nick.value) nick.value = typeof getGuestNickname === 'function' ? getGuestNickname() : '';
  const brandInput = document.getElementById('endorsement-submit-brand');
  if (brandInput) setTimeout(() => brandInput.focus(), 30);
}

function closeEndorsementSubmissionModal() {
  const modal = document.getElementById('endorsement-submission-modal');
  if (modal) modal.classList.add('hidden');
}

function cleanEndorsementSubmissionUrl(input) {
  if (!input) return;
  const normalized = typeof normalizeMediaUrl === 'function' ? normalizeMediaUrl(input.value) : input.value;
  input.value = endorsementCleanTrackingUrl(normalized);
}

function endorsementSubmissionResetForm() {
  ['endorsement-submit-brand', 'endorsement-submit-date', 'endorsement-submit-url', 'endorsement-submit-note'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  const nick = document.getElementById('endorsement-submit-nickname');
  if (nick) nick.value = typeof getGuestNickname === 'function' ? getGuestNickname() : '';
  const artist = document.getElementById('endorsement-submit-artist');
  if (artist) artist.value = BRAND_CATEGORIES[0];
  const role = document.getElementById('endorsement-submit-role');
  if (role) role.value = ENDORSEMENT_TITLE_ROLES[0];
  clearBrandPoster('endorsement-submit');
}

async function submitEndorsementSubmission() {
  const artistEl = document.getElementById('endorsement-submit-artist');
  const brandEl = document.getElementById('endorsement-submit-brand');
  const roleEl = document.getElementById('endorsement-submit-role');
  const dateEl = document.getElementById('endorsement-submit-date');
  const urlEl = document.getElementById('endorsement-submit-url');
  const noteEl = document.getElementById('endorsement-submit-note');
  const nickEl = document.getElementById('endorsement-submit-nickname');
  const btn = document.getElementById('endorsement-submit-submit');

  const artist = String(artistEl ? artistEl.value : '').trim();
  if (!BRAND_CATEGORIES.includes(artist)) return toastError('请选择涉及艺人');
  const brand = String(brandEl ? brandEl.value : '').trim();
  if (!brand) return toastError('请填写品牌名称');
  const titleRole = String(roleEl ? roleEl.value : '').trim();
  if (!ENDORSEMENT_TITLE_ROLES.includes(titleRole)) return toastError('请选择合作头衔');
  const announceDate = String(dateEl ? dateEl.value : '').trim();
  if (!announceDate) return toastError('请选择官宣日期');
  const refUrl = endorsementCleanTrackingUrl(typeof normalizeMediaUrl === 'function'
    ? normalizeMediaUrl(urlEl ? urlEl.value : '')
    : String(urlEl ? urlEl.value : '').trim());
  if (urlEl && refUrl && urlEl.value !== refUrl) urlEl.value = refUrl;
  if (refUrl && !/^https?:\/\//i.test(refUrl)) return toastError('请填写有效的官宣链接（http/https）');
  let posterUrl = '';
  try { posterUrl = brandPosterInputValue('endorsement-submit'); } catch (e) { return toastError(e.message); }
  const submitNote = String(noteEl ? noteEl.value : '').trim().slice(0, 40);
  const submitter = typeof validateSubmitterNickname === 'function'
    ? validateSubmitterNickname(nickEl ? nickEl.value : '')
    : { ok: true, nickname: '' };
  if (!submitter.ok) {
    if (typeof toastError === 'function') toastError(submitter.message);
    if (nickEl) nickEl.focus();
    return;
  }

  if (btn) { btn.disabled = true; btn.textContent = '提交中…'; }
  try {
    const payload = {
      artist,
      brand_name: brand.slice(0, 80),
      title_role: titleRole,
      announce_date: announceDate,
      ref_url: refUrl || null,
      poster_url: posterUrl || null,
      submit_note: submitNote || null,
      submitter_nickname: submitter.nickname || null,
      status: 'pending'
    };
    // 投稿表历史约束只接受 ONER；若云端已升级为 ONER全员，则先按界面值提交，失败后自动回退重试
    const artistCandidates = artist === 'ONER全员' ? ['ONER全员', BRAND_ONER_DB_LEGACY] : [artist];
    let res = null;
    let lastMessage = '';
    for (let i = 0; i < artistCandidates.length; i += 1) {
      res = await fetch(`${SUPABASE_URL}/rest/v1/oner_endorsement_submissions`, {
        method: 'POST',
        headers: Object.assign({}, brandRestHeaders(), { Prefer: 'return=minimal' }),
        body: JSON.stringify(Object.assign({}, payload, { artist: artistCandidates[i] }))
      });
      if (res.ok) break;
      let message = `HTTP ${res.status}`;
      try {
        const data = await res.json();
        message = data.message || data.hint || data.details || message;
      } catch (e) { /* ignore */ }
      lastMessage = message;
      if (!/合作对象|艺人|artist/i.test(message)) break;
    }
    if (!res || !res.ok) throw new Error(lastMessage || `HTTP ${res ? res.status : 0}`);
    closeEndorsementSubmissionModal();
    endorsementSubmissionResetForm();
    showToast('投稿成功！已进入管理员审核队列，审核通过后自动展示～');
    if (brandIsAdmin()) loadEndorsementSubmissions(true);
  } catch (e) {
    if (typeof toastError === 'function') toastError(`投稿失败：${e && e.message ? e.message : '网络错误'}`);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = '提交审核'; }
  }
}

function endorsementSubmissionPanelHtml() {
  return `<div class="endorsement-submission-admin">
    <div class="endorsement-submission-admin-head">
      <div id="endorsement-submission-title">📬 待审核商务投稿（${endorsementSubmissionState.pending.length} 条）</div>
      <button type="button" class="brand-mini-btn" onclick="loadEndorsementSubmissions(true)">🔄 刷新队列</button>
    </div>
    <div id="endorsement-submission-list" class="endorsement-submission-list">${endorsementSubmissionListHtml()}</div>
  </div>`;
}

function endorsementSubmissionListHtml() {
  const state = endorsementSubmissionState;
  if (state.loading && !state.pending.length) return '<div class="endorsement-submission-empty">⏳ 正在加载待审核商务投稿…</div>';
  if (state.error === 'no-key') return '<div class="endorsement-submission-empty">🔑 请先用管理员口令解锁，解锁后会自动加载待审队列。</div>';
  if (state.error) return `<div class="endorsement-submission-empty">⚠️ 待审队列拉取失败：${brandEsc(state.error)}<br><button type="button" class="endorsement-link-btn" onclick="loadEndorsementSubmissions(true)">点此重试</button></div>`;
  if (!state.pending.length) return '<div class="endorsement-submission-empty">✅ 暂无待审核商务投稿。</div>';
  return state.pending.map(item => {
    const id = String(item.id || '');
    const rawUrl = String(item.ref_url || '').trim();
    const safeUrl = /^https?:\/\//i.test(rawUrl) ? rawUrl : '';
    const poster = brandPosterSource(item.poster_url);
    const busy = state.reviewing === id;
    return `<article class="endorsement-submission-item">
      <div class="endorsement-submission-meta"><span>${brandEsc(item.artist === 'ONER全员' ? 'ONER' : (item.artist || 'ONER'))}</span>${brandEsc(item.announce_date || '日期待补')}</div>
      <div class="endorsement-submission-brand">${brandEsc(item.brand_name || '未命名品牌')}</div>
      <div class="endorsement-submission-role">${brandEsc(item.title_role || '商务合作')}</div>
      ${poster ? `<button type="button" class="endorsement-submission-poster" onclick="if (typeof openLightbox === 'function') openLightbox(this.querySelector('img').src, '投稿商务海报')"><img src="${brandEsc(poster)}" alt="投稿商务海报" loading="lazy" referrerpolicy="no-referrer" /></button>` : ''}
      ${safeUrl ? `<a class="endorsement-submission-link" href="${brandEsc(safeUrl)}" target="_blank" rel="noopener noreferrer">🔗 官宣链接 ↗</a>` : ''}
      ${item.submit_note ? `<p class="endorsement-submission-note">📝 ${brandEsc(item.submit_note)}</p>` : ''}
      <div class="endorsement-submission-actions">
        <button type="button" class="brand-mini-btn endorsement-submit-primary" ${busy ? 'disabled' : ''} onclick="reviewEndorsementSubmission('${brandEsc(id)}', 'approve')">✅ 通过并入库</button>
        <button type="button" class="brand-mini-btn is-danger" ${busy ? 'disabled' : ''} onclick="reviewEndorsementSubmission('${brandEsc(id)}', 'reject')">🗑️ 驳回</button>
      </div>
    </article>`;
  }).join('');
}

function renderEndorsementSubmissions() {
  const list = document.getElementById('endorsement-submission-list');
  const title = document.getElementById('endorsement-submission-title');
  if (title) title.textContent = `📬 待审核商务投稿（${endorsementSubmissionState.pending.length} 条）`;
  if (list) list.innerHTML = endorsementSubmissionListHtml();
}

function endorsementAdminPasscode() {
  try {
    return typeof getSecurityAdminKey === 'function' ? String(getSecurityAdminKey() || '').trim() : '';
  } catch (e) {
    return '';
  }
}

async function endorsementSubmissionRpc(fnName, params) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fnName}`, {
    method: 'POST',
    headers: Object.assign({}, brandRestHeaders(), { 'Content-Type': 'application/json' }),
    body: JSON.stringify(params || {})
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error((data && (data.message || data.hint || data.details)) || `HTTP ${res.status}`);
  return data;
}

async function loadEndorsementSubmissions(force) {
  const state = endorsementSubmissionState;
  if (state.loading) return;
  if (!force && state.loaded) return;
  const passcode = endorsementAdminPasscode();
  if (!passcode) {
    state.pending = [];
    state.loaded = false;
    state.error = 'no-key';
    renderEndorsementSubmissions();
    return;
  }
  state.loading = true;
  state.error = '';
  renderEndorsementSubmissions();
  try {
    const data = await endorsementSubmissionRpc('admin_get_pending_endorsement_submissions', { p_passcode: passcode });
    state.pending = Array.isArray(data) ? data : [];
    state.loaded = true;
  } catch (e) {
    state.pending = [];
    state.loaded = false;
    state.error = String(e && e.message ? e.message : '网络错误');
  } finally {
    state.loading = false;
    renderEndorsementSubmissions();
  }
}

async function reviewEndorsementSubmission(id, action) {
  const passcode = endorsementAdminPasscode();
  if (!passcode) return toastError('请先用管理员口令解锁');
  if (!['approve', 'reject'].includes(action)) return;
  if (endorsementSubmissionState.reviewing) return;
  endorsementSubmissionState.reviewing = String(id || '');
  renderEndorsementSubmissions();
  try {
    await endorsementSubmissionRpc('admin_review_endorsement_submission', {
      p_passcode: passcode,
      p_id: id,
      p_action: action
    });
    if (action === 'approve') {
      showToast('✅ 已通过并写入商务档案');
      await loadBrands(true);
    } else if (typeof showToast === 'function') {
      showToast('🗑️ 已驳回该商务投稿');
    }
    await loadEndorsementSubmissions(true);
    renderBrandPage();
  } catch (e) {
    if (typeof toastError === 'function') toastError(`审核失败：${e && e.message ? e.message : '网络错误'}`);
  } finally {
    endorsementSubmissionState.reviewing = '';
    renderEndorsementSubmissions();
  }
}

window.openEndorsementSubmissionModal = openEndorsementSubmissionModal;
window.closeEndorsementSubmissionModal = closeEndorsementSubmissionModal;
window.cleanEndorsementSubmissionUrl = cleanEndorsementSubmissionUrl;
window.submitEndorsementSubmission = submitEndorsementSubmission;
window.loadEndorsementSubmissions = loadEndorsementSubmissions;
window.reviewEndorsementSubmission = reviewEndorsementSubmission;

window.openBrandModal = openBrandModal;
window.closeBrandModal = closeBrandModal;
window.renderBrandPage = renderBrandPage;
window.setBrandStatusFilter = setBrandStatusFilter;
window.setBrandCategoryFilter = setBrandCategoryFilter;
window.setBrandYearFilter = setBrandYearFilter;
window.brandCheckLinksManually = brandCheckLinksManually;
window.openBrandEditor = openBrandEditor;
window.closeBrandEditor = closeBrandEditor;
window.submitBrandEditor = submitBrandEditor;
window.handleBrandPosterFile = handleBrandPosterFile;
window.updateBrandPosterPreview = updateBrandPosterPreview;
window.clearBrandPoster = clearBrandPoster;
window.openBrandPosterPreview = openBrandPosterPreview;
window.toggleBrandStatus = toggleBrandStatus;
window.deleteBrand = deleteBrand;
window.syncLocalBrandsToCloud = syncLocalBrandsToCloud;
window.loadBrands = loadBrands;
window.getBrands = getBrands;
window.getBrand = getBrand;

// 商务档案只在第一次打开弹窗时拉取，避免每次进站都白跑一趟云端（一次约 1~3 秒）
function ensureBrandsLoadedForOpen() {
  if (!brandLoadPromise && !brandLoadedRemote && !brandRemoteRows.length) loadBrands();
}
window.ensureBrandsLoadedForOpen = ensureBrandsLoadedForOpen;
// 管理员解锁/锁定时重新合并或移除本地补录（访客不加载额外记录）
document.addEventListener('onerland:auth-change', () => {
  brandLocalExtrasPromise = null;
  brandLocalExtraRows = [];
  if (brandLoadedRemote || brandRemoteRows.length || (document.getElementById('brand-modal') && !document.getElementById('brand-modal').classList.contains('hidden'))) {
    loadBrands(true);
  } else if (typeof renderBrandPage === 'function') {
    renderBrandPage();
  }
});

