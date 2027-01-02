// ================= 全局 Supabase 402 熔断与统一请求由 js/net-guard.js 接管（5 分钟 TTL 熔断锁） =================
const __onerFetch = (input, init) => (typeof window.fetchWrapper === 'function' ? window.fetchWrapper(input, init) : fetch(input, init));
const __onerSbKey = () => (typeof OnerSupabaseConfig !== 'undefined' && typeof OnerSupabaseConfig.getKey === 'function' ? OnerSupabaseConfig.getKey() : '');

// ================= 全局轻量反馈：Toast + 表单回车提交 =================
let __globalToastTimer = null;

function ensureToastHost() {
  let host = document.getElementById('global-toast-host');
  if (host) return host;
  host = document.createElement('div');
  host.id = 'global-toast-host';
  host.className = 'global-toast-host';
  host.setAttribute('role', 'status');
  host.setAttribute('aria-live', 'polite');
  document.body.appendChild(host);
  return host;
}

// type: success | error | info
// action: 可选 { label, onClick }，用于撤销等操作；也兼容第三参传 action 对象
function showToast(message, type = 'success', duration = 2400, action = null) {
  const text = String(message == null ? '' : message).replace(/^[✅✔☑️✓⚠️❌ℹ️\s]+/, '').replace(/\s*\n+\s*/g, ' · ').trim();
  if (!text) return;
  if (duration && typeof duration === 'object') { action = duration; duration = 2400; }
  const host = ensureToastHost();
  host.innerHTML = '';
  const icon = type === 'error' ? '⚠️' : type === 'info' ? 'ℹ️' : '✅';
  const el = document.createElement('div');
  el.className = `global-toast global-toast--${type}`;
  const msg = document.createElement('span');
  msg.className = 'global-toast__msg';
  msg.textContent = `${icon} ${text}`;
  el.appendChild(msg);
  let timer = null;
  const close = () => {
    if (timer) clearTimeout(timer);
    el.classList.remove('is-visible');
    setTimeout(() => { if (el.parentNode) el.parentNode.removeChild(el); }, 220);
  };
  if (action && typeof action === 'object' && action.label && typeof action.onClick === 'function') {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'global-toast__action';
    btn.textContent = action.label;
    btn.addEventListener('click', () => {
      try { action.onClick(); } catch (e) { /* 撤销失败不阻塞关闭 */ }
      close();
    });
    el.appendChild(btn);
    duration = Math.max(Number(duration) || 2400, 5000);
  }
  host.appendChild(el);
  requestAnimationFrame(() => el.classList.add('is-visible'));
  clearTimeout(__globalToastTimer);
  timer = setTimeout(close, duration);
  __globalToastTimer = timer;
}

function toastError(message, duration = 3200) { return showToast(message, 'error', duration); }

// ================= 统一确认弹窗（替代原生 confirm） =================
// confirmModal(message, { title, okText, cancelText, danger }) -> Promise<boolean>
// 危险操作：红色主按钮 + 具体动作（删除/清空/覆盖…），默认聚焦「取消」防误触；
// 非危险写操作：中性深色主按钮。ESC / 点遮罩 / 取消均返回 false。
let __onerConfirmResolver = null;
function __inferConfirmAction(message, danger) {
  const m = String(message || '');
  if (/清空|清除|清理|清掉|脏数据/.test(m)) return '清空';
  if (/覆盖|导入将|恢复.*覆盖/.test(m)) return '覆盖导入';
  if (/删除|删掉|彻底删|不可恢复|无法恢复|撤销/.test(m)) return '删除';
  if (/移动|挪到|移到/.test(m)) return '移动';
  if (/上传/.test(m)) return '上传';
  if (/压缩/.test(m)) return '压缩';
  if (/迁移|搬到|搬运|云存储/.test(m)) return '开始迁移';
  if (/生成/.test(m)) return '生成';
  if (/恢复|合并/.test(m)) return '恢复';
  if (/撤回/.test(m)) return '撤回';
  if (/锁定/.test(m)) return '锁定';
  if (/继续|是否|确认/.test(m)) return danger ? '确认操作' : '继续';
  return '确认';
}
function confirmModal(message, options = {}) {
  return new Promise((resolve) => {
    const danger = options.danger !== false && /删除|清空|清除|清理|覆盖|不可恢复|无法恢复|撤销|脏数据/.test(String(message || ''));
    const okText = options.okText || __inferConfirmAction(message, danger);
    const cancelText = options.cancelText || '取消';
    const title = options.title || (danger ? '请确认操作' : '请确认');

    // 已有弹窗时先收尾，避免叠加
    if (__onerConfirmResolver) { try { __onerConfirmResolver(false); } catch (e) {} }
    const old = document.getElementById('oner-confirm-overlay');
    if (old) old.remove();

    const overlay = document.createElement('div');
    overlay.id = 'oner-confirm-overlay';
    overlay.className = 'oner-confirm-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-labelledby', 'oner-confirm-title');

    const dialog = document.createElement('div');
    dialog.className = 'oner-confirm-dialog' + (danger ? ' is-danger' : '');

    const titleEl = document.createElement('h3');
    titleEl.id = 'oner-confirm-title';
    titleEl.className = 'oner-confirm-title';
    titleEl.textContent = title;

    const msgEl = document.createElement('p');
    msgEl.className = 'oner-confirm-message';
    msgEl.textContent = String(message == null ? '' : message);

    const actions = document.createElement('div');
    actions.className = 'oner-confirm-actions';

    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'oner-confirm-btn oner-confirm-btn--ghost';
    cancelBtn.textContent = cancelText;

    const okBtn = document.createElement('button');
    okBtn.type = 'button';
    okBtn.className = 'oner-confirm-btn oner-confirm-btn--primary' + (danger ? ' is-danger' : '');
    okBtn.textContent = okText;

    actions.appendChild(cancelBtn);
    actions.appendChild(okBtn);
    dialog.appendChild(titleEl);
    dialog.appendChild(msgEl);
    dialog.appendChild(actions);
    overlay.appendChild(dialog);
    document.body.appendChild(overlay);
    requestAnimationFrame(() => overlay.classList.add('is-open'));

    let settled = false;
    const finish = (val) => {
      if (settled) return;
      settled = true;
      __onerConfirmResolver = null;
      overlay.classList.remove('is-open');
      const onEnd = () => { if (overlay.parentNode) overlay.parentNode.removeChild(overlay); };
      overlay.addEventListener('transitionend', onEnd, { once: true });
      setTimeout(onEnd, 220);
      resolve(val);
    };
    okBtn.addEventListener('click', () => finish(true));
    cancelBtn.addEventListener('click', () => finish(false));
    overlay.addEventListener('click', (e) => { if (e.target === overlay) finish(false); });
    const onKey = (e) => { if (e.key === 'Escape') { document.removeEventListener('keydown', onKey); finish(false); } };
    document.addEventListener('keydown', onKey);
    __onerConfirmResolver = finish;
    // 危险操作默认聚焦取消，避免回车误删；普通操作聚焦主按钮
    setTimeout(() => (danger ? cancelBtn : okBtn).focus(), 30);
  });
}
window.confirmModal = confirmModal;

// ================= 全局断网提示条（仅 navigator.onLine=false 真离线；接口错误走各页文案） =================
function ensureNetBanner() {
  let bar = document.getElementById('oner-net-banner');
  if (bar) return bar;
  bar = document.createElement('div');
  bar.id = 'oner-net-banner';
  bar.setAttribute('role', 'status');
  bar.setAttribute('aria-live', 'polite');
  bar.innerHTML =
    '<svg class="oner-net-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 8.5a16 16 0 0 1 5.2-3.6"/><path d="M22 8.5a16 16 0 0 0-7.6-4.1"/><path d="M5 12a11 11 0 0 1 4.2-2.6"/><path d="M19 12a11 11 0 0 0-4.2-2.6"/><path d="M8.5 15.5a6 6 0 0 1 7 0"/><line x1="3" y1="3" x2="21" y2="21"/></svg>'
    + '<span class="oner-net-msg">没连上网络，检查连接后点「重新连接」</span>'
    + '<button type="button" class="oner-net-retry">重新连接</button>';
  document.body.appendChild(bar);
  bar.querySelector('.oner-net-retry').addEventListener('click', function () {
    const btn = this;
    btn.disabled = true;
    const old = btn.textContent;
    btn.textContent = '连接中…';
    fetch(location.href, { cache: 'no-store', mode: 'same-origin' })
      .then(() => { location.reload(); })
      .catch(() => {
        btn.disabled = false;
        btn.textContent = old;
        if (typeof showToast === 'function') showToast('仍未连上，请检查网络后重试', 'error', 3200);
      });
  });
  return bar;
}
function setNetOffline(offline) {
  const bar = ensureNetBanner();
  bar.classList.toggle('is-offline', !!offline);
}
window.__onerSetNetOffline = setNetOffline;
if (typeof window !== 'undefined') {
  window.addEventListener('offline', () => setNetOffline(true));
  window.addEventListener('online', () => {
    // 恢复在线先探测，能收到响应才收起提示；不强制刷新，用户可点各页重试
    fetch(location.href, { cache: 'no-store', mode: 'same-origin' })
      .then(() => setNetOffline(false))
      .catch(() => setNetOffline(true));
  });
  if (navigator.onLine === false) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setNetOffline(true));
    else setNetOffline(true);
  }
}


// ================= 云端图片（海报 / 座位图 / 时间表）加载失败兜底 =================
// Supabase 出网超限时存储会返回 402，<img> 只会显示裂图；这里统一换成冷银灰占位图，点一下可重试。
function __onerMediaFallbackSrc() {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360" viewBox="0 0 640 360">'
    + '<rect width="640" height="360" fill="#eef2f7"/>'
    + '<rect x="14" y="14" width="612" height="332" rx="18" fill="none" stroke="#d5dee8" stroke-width="2" stroke-dasharray="8 8"/>'
    + '<text x="320" y="168" font-family="-apple-system,BlinkMacSystemFont,PingFang SC,Microsoft YaHei,sans-serif" font-size="22" fill="#7b8a9d" text-anchor="middle">云端额度恢复中 · 图片暂时打不开</text>'
    + '<text x="320" y="202" font-family="-apple-system,BlinkMacSystemFont,PingFang SC,Microsoft YaHei,sans-serif" font-size="15" fill="#a3afbd" text-anchor="middle">图片仍在云端，恢复后点一下即可重试</text>'
    + '</svg>';
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

function __onerIsCloudMediaUrl(url) {
  const s = String(url || '');
  if (!s || s.indexOf('data:') === 0) return false;
  // 线上已改走 /sb 同源反代，这类地址同样属于云端媒体，失败时要换成占位图而不是浏览器破图标
  if (s.indexOf('/sb/storage/v1/object/') === 0) return true;
  try {
    if (typeof window.isSupabaseUrl === 'function') return window.isSupabaseUrl(s);
  } catch (e) { /* ignore */ }
  return /supabase\.(co|in)\//i.test(s);
}

// /sb/storage/... → 原始 Supabase 绝对地址：命中用户设备上早前缓存的同一张图，避免新地址必然回源 402
function __onerDirectMediaUrl(url) {
  const s = String(url || '');
  if (s.indexOf('/sb/storage/v1/object/') !== 0) return '';
  try {
    if (typeof OnerSupabaseConfig !== 'undefined' && typeof OnerSupabaseConfig.getDirectUrl === 'function') {
      return String(OnerSupabaseConfig.getDirectUrl()).replace(/\/+$/, '') + s.slice(3);
    }
  } catch (e) { /* ignore */ }
  return '';
}

function installCloudMediaFallback() {
  document.addEventListener('error', (event) => {
    const img = event && event.target;
    if (!img || img.tagName !== 'IMG') return;
    if (img.dataset.mediaFallback === '1') return;
    const raw = img.dataset.mediaRetry || img.getAttribute('src') || img.currentSrc || '';
    if (!__onerIsCloudMediaUrl(raw)) return;
    // 第一跳：反代地址失败时先退回原始绝对地址（设备缓存可能仍有原图），再失败才上占位图
    if (!img.dataset.mediaDirectTried) {
      const direct = __onerDirectMediaUrl(raw);
      if (direct) {
        img.dataset.mediaDirectTried = '1';
        img.dataset.mediaRetry = direct;
        img.src = direct;
        return;
      }
    }
    img.dataset.mediaFallback = '1';
    img.dataset.mediaRetry = raw;
    img.classList.add('is-media-fallback');
    img.src = __onerMediaFallbackSrc();
    img.addEventListener('click', (e) => {
      if (img.dataset.mediaFallback !== '1') return;
      e.preventDefault();
      e.stopPropagation();
      delete img.dataset.mediaFallback;
      delete img.dataset.mediaDirectTried;
      img.classList.remove('is-media-fallback');
      const base = img.dataset.mediaRetry || raw;
      img.src = base + (base.indexOf('?') >= 0 ? '&' : '?') + 'cb=' + Date.now();
      if (typeof showToast === 'function') showToast('正在重试加载图片…', 'info', 1600);
    });
  }, true);
}
installCloudMediaFallback();

// ================= 🗓️ 音乐节演出时间 + 时间表合并胶囊 =================
let __showtimeGallerySeq = 0;

function __showtimeEsc(value) {
  return String(value == null ? '' : value).replace(/[&<>"']/g, ch => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[ch]));
}

function buildShowtimePillHtml(slotText, scheduleImgs, options = {}) {
  const slot = String(slotText == null ? '' : slotText).trim();
  const imgs = Array.isArray(scheduleImgs) ? scheduleImgs.filter(Boolean) : [];
  const showId = String(options.showId == null ? '' : options.showId).trim();
  if (!slot && !imgs.length) return '';
  // 列表接口为了省流量剔除了 scheduleImgs，没有图但有场次 id 时仍保留入口，点开再按需拉
  if (!imgs.length && !showId) {
    return `<span class="slot-hover-badge showtime-pill showtime-pill--static">⏰ ${__showtimeEsc(slot)}</span>`;
  }
  const galleryId = String(options.galleryId || `showtime-gallery-${++__showtimeGallerySeq}`).replace(/[^\w-]/g, '_');
  const title = `${String(options.title || '演出')} · 音乐节时间表`;
  const label = slot ? `⏰ ${__showtimeEsc(slot)} · 时间表 ↗` : '🗓️ 演出时间表 ↗';
  return `<button type="button" class="slot-hover-badge showtime-pill showtime-pill--interactive" onclick="event.stopPropagation(); openShowtimeGallery('${galleryId}','${__showtimeEsc(showId)}')" title="查看音乐节时间表">${label}</button>
    <div id="${galleryId}" class="hidden" data-gallery-title="${__showtimeEsc(title)}" data-show-id="${__showtimeEsc(showId)}">${imgs.map(src => `<img src="${__showtimeEsc(src)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" />`).join('')}</div>`;
}

const __showMediaCache = new Map();
const __showDetailCache = new Map();
async function fetchShowDetailRow(showId) {
  const key = String(showId == null ? '' : showId).trim();
  if (!key) return null;
  if (__showDetailCache.has(key)) return __showDetailCache.get(key);
  const task = (async () => {
    try {
      if (window.isSupabaseQuotaBlocked && window.isSupabaseQuotaBlocked()) return null;
      const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/oner_public_show_detail`, {
        method: 'POST',
        headers: { ...SB_HEADERS, 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_id: Number(key) }),
        cache: 'no-store'
      });
      if (!res.ok) return null;
      const data = await res.json();
      const row = Array.isArray(data) ? data[0] : data;
      const payload = row && row.payload ? row.payload : row;
      return payload && payload.id != null ? payload : null;
    } catch (e) {
      return null;
    }
  })();
  __showDetailCache.set(key, task);
  return task;
}
async function openShowPosterDetail(showId) {
  const id = String(showId == null ? '' : showId).search(/^\d+$/) === 0 ? String(showId) : '';
  if (!id) return;
  if (typeof toastInfo === 'function') toastInfo('海报加载中…');
  const row = await fetchShowDetailRow(id);
  if (!row || typeof buildTourStateFromRows !== 'function') {
    if (typeof toastError === 'function') toastError('海报暂时加载失败，请稍后再试');
    return;
  }
  const state = buildTourStateFromRows([row]);
  const record = [...(state.tickets || []), ...(state.archives || [])][0];
  const src = record && (record.posterUrl || record.poster_url);
  if (!src) {
    if (typeof toastInfo === 'function') toastInfo('该场次还没有上传海报');
    return;
  }
  if (typeof openPosterLightbox === 'function') openPosterLightbox(src, `${record.city || record.title || '演出'} · 演出海报`, record.originalPosterUrl || '');
}
window.openShowPosterDetail = openShowPosterDetail;
window.fetchShowDetailRow = fetchShowDetailRow;

async function fetchShowMedia(showId) {
  const key = String(showId == null ? '' : showId).trim();
  if (!key) return { scheduleImgs: [], viewImgs: [] };
  if (__showMediaCache.has(key)) return __showMediaCache.get(key);
  const task = (async () => {
    try {
      const res = await __onerFetch(`${SUPABASE_URL}/rest/v1/rpc/oner_public_show_images`, {
        method: 'POST',
        idempotent: true,
        headers: (typeof OnerSupabaseConfig !== 'undefined' ? OnerSupabaseConfig.getHeaders() : SB_HEADERS),
        body: JSON.stringify({ p_id: Number(key) })
      });
      if (!res.ok) return { scheduleImgs: [], viewImgs: [] };
      const data = await res.json();
      const out = {
        scheduleImgs: Array.isArray(data && data.scheduleImgs) ? data.scheduleImgs.filter(Boolean).map(onerProxyMediaUrl) : [],
        viewImgs: Array.isArray(data && data.viewImgs) ? data.viewImgs.filter(Boolean).map(onerProxyMediaUrl) : []
      };
      return out;
    } catch (e) {
      return { scheduleImgs: [], viewImgs: [] };
    }
  })();
  __showMediaCache.set(key, task);
  return task;
}

async function openShowtimeGallery(galleryId, showId) {
  const box = document.getElementById(galleryId);
  if (!box) return;
  const trigger = box.previousElementSibling;
  const triggerLabel = trigger && trigger.tagName === 'BUTTON' ? trigger.textContent : '';
  const read = () => Array.from(box.querySelectorAll('img')).map(img => img.getAttribute('src')).filter(Boolean);
  let imgs = read();
  if (!imgs.length) {
    const targetId = String(showId || box.dataset.showId || '').trim();
    if (targetId) {
      if (trigger && trigger.tagName === 'BUTTON') { trigger.disabled = true; trigger.textContent = '⏳ 时间表加载中…'; }
      const media = await fetchShowMedia(targetId);
      if (trigger && trigger.tagName === 'BUTTON' && triggerLabel) { trigger.disabled = false; trigger.textContent = triggerLabel; }
      imgs = media.scheduleImgs;
      if (imgs.length) {
        box.innerHTML = imgs.map(src => `<img src="${__showtimeEsc(src)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" />`).join('');
      }
    }
  }
  if (!imgs.length) {
    const quotaBlocked = typeof window.isSupabaseQuotaBlocked === 'function' && window.isSupabaseQuotaBlocked();
    if (quotaBlocked) {
      if (typeof window.showStatusDialog === 'function') {
        window.showStatusDialog(
          '云端额度恢复中',
          '时间表图片存在云端，当前额度受限暂时取不到。已上传的时间表不会丢失，恢复后重新点开即可查看。',
          { code: 'QUOTA_EXCEEDED' }
        );
      } else if (typeof toastInfo === 'function') {
        toastInfo('云端额度恢复中，时间表暂时取不到（已上传的内容不会丢失）');
      }
      return;
    }
    if (typeof toastInfo === 'function') toastInfo('该场次还没有上传时间表');
    return;
  }
  const title = box.dataset.galleryTitle || '音乐节时间表';
  if (typeof openLightboxGallery === 'function') {
    openLightboxGallery(imgs, 0, title);
  } else if (typeof openPosterLightbox === 'function') {
    openPosterLightbox(imgs[0], title);
  }
}

function toastInfo(message) { return showToast(message, 'info'); }

// ================= 公开数据本地缓存：10 分钟内秒开，手动刷新 / 管理员写操作后失效 =================
const PUBLIC_DATA_CACHE_TTL_MS = 10 * 60 * 1000;
const PUBLIC_DATA_CACHE_PREFIX = 'onerland_public_cache_v1:';
const PUBLIC_DATA_CACHE_MAX_CHARS = 4.2 * 1024 * 1024;
const OFFLINE_TOUR_SNAPSHOT_KEY = 'onerland_offline_tour_v2';
const OFFLINE_TOUR_SNAPSHOT_MAX_CHARS = 3.4 * 1024 * 1024;

function publicDataCacheKey(key) {
  return `${PUBLIC_DATA_CACHE_PREFIX}${String(key || '')}`;
}

function publicDataCacheRead(key, ttlMs = PUBLIC_DATA_CACHE_TTL_MS) {
  try {
    const raw = localStorage.getItem(publicDataCacheKey(key));
    if (!raw) return null;
    const entry = JSON.parse(raw);
    const ts = Number(entry && entry.ts);
    if (!entry || !Object.prototype.hasOwnProperty.call(entry, 'data') || !Number.isFinite(ts)) return null;
    if (Date.now() - ts > Math.max(0, Number(ttlMs) || 0)) return null;
    if (Array.isArray(entry.data) && !entry.data.length) return null;
    return entry.data;
  } catch (e) {
    return null;
  }
}

function publicDataCacheReadStale(key) {
  try {
    const raw = localStorage.getItem(publicDataCacheKey(key));
    if (!raw) return null;
    const entry = JSON.parse(raw);
    if (!entry || !Object.prototype.hasOwnProperty.call(entry, 'data')) return null;
    if (Array.isArray(entry.data) && !entry.data.length) return null;
    return entry.data;
  } catch (e) {
    return null;
  }
}

function compactOfflineTourRow(row) {
  const source = row || {};
  const raw = String(source.platform || '');
  const prefix = raw.startsWith('ARCHIVE:') ? 'ARCHIVE:' : (raw.startsWith('META:') ? 'META:' : '');
  let meta = {};
  if (prefix) {
    try { meta = JSON.parse(raw.slice(prefix.length)); } catch (e) { meta = {}; }
  } else if (raw.trim().startsWith('{')) {
    try { meta = JSON.parse(raw); } catch (e) { meta = {}; }
  }
  if (!meta || typeof meta !== 'object') meta = {};
  const kept = {};
  ['venue', 'transport', 'transportImgs', 'entryGuide', 'entry_guide', 'entryImgs', 'exit_guide', 'exitGuide', 'subType', 'category', 'status', 'prices', 'seatUrl', 'slot', 'merchBooth', 'merchBoothImgs', 'reschedule_note', 'theme', 'rounds', 'endDate', 'end_date', 'date', 'posterPosition', 'posterScale', 'original_poster_url', 'originalPosterUrl', 'rescheduleNote', 'scheduleImgs', 'viewImgs', 'setlist', 'perks'].forEach(key => {
    if (meta[key] != null && meta[key] !== '') kept[key] = meta[key];
  });
  const posterText = String(meta.posterUrl || '');
  if (posterText && (/^https?:\/\//i.test(posterText) || (/^data:image\//i.test(posterText) && posterText.length <= 600000))) {
    kept.posterUrl = posterText;
  }
  return {
    id: source.id,
    title: source.title,
    ticket_time: source.ticket_time,
    status: source.status,
    url: source.url,
    platform: `${prefix || (/^ARCHIVE\|/.test(String(source.title || '')) ? 'ARCHIVE:' : 'META:')}${JSON.stringify(kept)}`
  };
}

function writeOfflineTourSnapshot(rows) {
  if (!Array.isArray(rows) || !rows.length) return false;
  try {
    const compact = rows.map(compactOfflineTourRow).filter(row => row && row.title);
    const payload = JSON.stringify({ version: 1, savedAt: Date.now(), rows: compact });
    if (payload.length > OFFLINE_TOUR_SNAPSHOT_MAX_CHARS) return false;
    localStorage.setItem(OFFLINE_TOUR_SNAPSHOT_KEY, payload);
    return true;
  } catch (e) {
    return false;
  }
}

function readOfflineTourSnapshot() {
  try {
    const raw = localStorage.getItem(OFFLINE_TOUR_SNAPSHOT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && Array.isArray(parsed.rows) && parsed.rows.length ? parsed.rows : null;
  } catch (e) {
    return null;
  }
}

function publicDataCacheWrite(key, data) {
  // 空数组绝不入缓存：否则一次失败会把「空演出列表」固化住，后续刷新都直接命中空缓存
  if (Array.isArray(data) && !data.length) return false;
  try {
    const payload = JSON.stringify({ ts: Date.now(), data });
    if (payload.length > PUBLIC_DATA_CACHE_MAX_CHARS) return false;
    localStorage.setItem(publicDataCacheKey(key), payload);
    return true;
  } catch (e) {
    return false;
  }
}

function publicDataCacheClear(key) {
  try { localStorage.removeItem(publicDataCacheKey(key)); } catch (e) { /* ignore */ }
}

function publicDataCacheClearPrefix(prefix) {
  try {
    const full = publicDataCacheKey(prefix);
    const keys = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i);
      if (k && k.indexOf(full) === 0) keys.push(k);
    }
    keys.forEach(k => localStorage.removeItem(k));
  } catch (e) { /* ignore */ }
}

function publicDataCacheClearAll() {
  publicDataCacheClearPrefix('');
  try { localStorage.removeItem('onerland_shows_payload_v1'); } catch (e) { /* ignore */ }
}

window.publicDataCacheRead = publicDataCacheRead;
window.publicDataCacheWrite = publicDataCacheWrite;
window.publicDataCacheClear = publicDataCacheClear;
window.publicDataCacheClearPrefix = publicDataCacheClearPrefix;
window.publicDataCacheClearAll = publicDataCacheClearAll;

// 成功即收尾：关闭指定弹窗 + 轻量提示（不打断用户已填内容之外的任何操作）
function closeModalWithToast(modalId, message) {
  const modal = modalId ? document.getElementById(modalId) : null;
  if (modal) modal.classList.add('hidden');
  if (message) showToast(message, 'success');
}

// 所有单行输入框回车 = 点击当前弹窗内的主提交按钮（data-enter-submit）
function bindGlobalEnterSubmit() {
  if (window.__globalEnterSubmitBound) return;
  window.__globalEnterSubmitBound = true;
  document.addEventListener('keydown', function (event) {
    if (event.key !== 'Enter' || event.isComposing) return;
    if (event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) return;
    const el = event.target;
    if (!el || el.tagName !== 'INPUT') return;
    const type = String(el.type || 'text').toLowerCase();
    if (['button', 'submit', 'reset', 'file', 'checkbox', 'radio', 'range', 'color', 'image'].includes(type)) return;
    if (el.disabled || el.readOnly) return;
    const scope = el.closest('[data-enter-scope], [id$="-modal"], form');
    if (!scope) return;
    const btn = scope.querySelector('[data-enter-submit]');
    if (!btn || btn.disabled) return;
    event.preventDefault();
    btn.click();
  }, true);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bindGlobalEnterSubmit);
} else {
  bindGlobalEnterSubmit();
}

// ================= 🎫 计划前往（未来场次标记，不计入已观演总数） =================
const PLANNED_SHOWS_KEY = 'onerland_planned_shows';

function getPlannedShowIds() {
  try {
    const raw = JSON.parse(localStorage.getItem(PLANNED_SHOWS_KEY) || '[]');
    return Array.isArray(raw) ? raw.map(v => String(v)) : [];
  } catch (e) {
    return [];
  }
}

function isShowPlanned(id) {
  if (id == null || id === '') return false;
  return getPlannedShowIds().includes(String(id));
}

// 返回切换后的状态：true = 已加入计划，false = 已取消
function togglePlannedShow(id) {
  if (id == null || id === '') return false;
  const key = String(id);
  const list = getPlannedShowIds();
  const idx = list.indexOf(key);
  if (idx >= 0) list.splice(idx, 1);
  else list.push(key);
  try {
    localStorage.setItem(PLANNED_SHOWS_KEY, JSON.stringify(list));
  } catch (e) { /* 隐私模式下忽略写入失败 */ }
  return list.includes(key);
}


// 统一按北京时间（UTC+8）取当天 YYYY-MM-DD 与当天分钟数，避免海外时区偏差
function getBeijingNow(now = new Date()) {
  const d = now instanceof Date ? now : new Date(now);
  if (isNaN(d.getTime())) return { ymd: '', minutes: 0, hour: 0, minute: 0 };
  const shifted = new Date(d.getTime() + 8 * 60 * 60 * 1000);
  const y = shifted.getUTCFullYear();
  const mo = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const day = String(shifted.getUTCDate()).padStart(2, '0');
  const hour = shifted.getUTCHours();
  const minute = shifted.getUTCMinutes();
  return { ymd: `${y}-${mo}-${day}`, minutes: hour * 60 + minute, hour, minute };
}

// 演出日历日统一按 Asia/Shanghai（UTC+8）解析：星期与天数只认北京日历，不跟随访客设备时区。
const SHOW_WEEKDAY_LABELS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

function beijingShowDate(raw) {
  const range = typeof getShowDateRange === 'function' ? getShowDateRange(raw) : null;
  const ymd = (range && range.startDate) || String(raw || '').slice(0, 10);
  const m = ymd.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? ymd : '';
}

function showWeekdayLabel(raw) {
  const ymd = beijingShowDate(raw);
  const m = ymd.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return '';
  return SHOW_WEEKDAY_LABELS[new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))).getUTCDay()];
}

function showCalendarDiffDays(raw, now = new Date()) {
  const target = beijingShowDate(raw);
  const t = target.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!t) return null;
  const today = getBeijingNow(now).ymd;
  const n = today.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!n) return null;
  const targetTs = Date.UTC(Number(t[1]), Number(t[2]) - 1, Number(t[3]));
  const todayTs = Date.UTC(Number(n[1]), Number(n[2]) - 1, Number(n[3]));
  return Math.max(0, Math.round((targetTs - todayTs) / 86400000));
}

// 解析演出时段：18:20-19:00 / 19：30 / 19:30～21:00 / 19:30 开演
function parseShowSlotMinutes(rawSlot) {
  const text = String(rawSlot == null ? '' : rawSlot)
    .replace(/[：]/g, ':')
    .replace(/[－—–~～至到]/g, '-')
    .replace(/\s+/g, ' ');
  const hits = [];
  const re = /(\d{1,2})\s*:\s*(\d{2})/g;
  let m;
  while ((m = re.exec(text)) !== null) {
    const h = Number(m[1]);
    const mi = Number(m[2]);
    if (h >= 0 && h <= 23 && mi >= 0 && mi <= 59) hits.push(h * 60 + mi);
  }
  if (!hits.length) return null;
  const startMin = hits[0];
  let endMin = hits.length > 1 ? hits[1] : startMin + 120;
  if (endMin <= startMin) endMin = startMin + 120;
  return { startMin, endMin, startText: `${String(Math.floor(startMin / 60)).padStart(2, '0')}:${String(startMin % 60).padStart(2, '0')}`, endText: `${String(Math.floor(endMin / 60)).padStart(2, '0')}:${String(endMin % 60).padStart(2, '0')}` };
}

// 基于北京时间与具体时段判断当天状态：LIVE / TODAY / ENDED_TODAY / UPCOMING / ENDED
function getShowSlotState(show, now = new Date()) {
  const item = show && typeof show === 'object' ? show : { show_date: show };
  const rawDate = item.end_date || item.endDate || item.show_date || item.showDate || item.date || '';
  const range = getShowDateRange(rawDate);
  const cn = getBeijingNow(now);
  if (!range.startDate || !cn.ymd) return { state: 'UNKNOWN', isToday: false, cn, range };
  const endDate = range.endDate || range.startDate;
  const isToday = cn.ymd >= range.startDate && cn.ymd <= endDate;
  if (cn.ymd > endDate) return { state: 'ENDED', isToday: false, cn, range, endDate };
  if (cn.ymd < range.startDate) return { state: 'UPCOMING', isToday: false, cn, range, endDate };
  const slotRaw = item.slot || item.time_slot || item.showTime || item.show_time || item.time || '';
  const slot = parseShowSlotMinutes(slotRaw);
  if (!isToday) return { state: 'UPCOMING', isToday: false, cn, range, endDate, slot };
  if (!slot) return { state: 'TODAY', isToday: true, cn, range, endDate, slot: null };
  if (cn.minutes < slot.startMin) return { state: 'TODAY', isToday: true, cn, range, endDate, slot };
  if (cn.minutes > slot.endMin) return { state: 'ENDED_TODAY', isToday: true, cn, range, endDate, slot };
  return { state: 'LIVE', isToday: true, cn, range, endDate, slot };
}

// 今天（统一按北京时间 UTC+8 的 YYYY-MM-DD）
function todayYmd() {
  return getBeijingNow().ymd;
}

// 演出日期 >= 今天 → 未来未开演场次（含今天）
function isShowUpcomingOrToday(dateStr) {
  const parsed = typeof getShowDateRange === 'function' ? getShowDateRange(dateStr) : null;
  const ymd = (parsed && parsed.startDate) || String(dateStr || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return false;
  return ymd >= todayYmd();
}

// ================= 全局状态与常量 =================
const AppState = {
  activeArtistId: 'ALL',
  activeArchiveType: 'ALL',
  activeArchiveCity: 'ALL',
  isArchiveExpanded: false,
  showLoadError: '',
  showsFallbackMode: false,
  editingTicketId: null,
  editingKind: null,
  isAdmin: false,
  isAdminPasswordVerified: false,
  adminToken: '',
  pendingExternalUrl: null,
  cloudTickets: [],
  cloudArchives: [],
  footprints: [],
  anniversary: {
    firstMeetDate: '2018-08-30',
    fanNickname: '小伙伴',
    targets: ['ONER'],
    actionWord: '相识',
    countdownLabel: '生日',
    customEvents: [],
    builtinOverrides: {}
  },
  fanPref: {
    biasType: 'group',
    biasMembers: [],
    customTags: [],
    autoFilterShows: false
  }
};

// 立即初始化本地状态，确保首屏逻辑能正确读取持久化数据
getFanPrefState();
try {
  AppState.footprints = JSON.parse(localStorage.getItem(LOCAL_KEYS.FOOTPRINTS) || '[]');
  const savedAnniversary = JSON.parse(localStorage.getItem(LOCAL_KEYS.ANNIVERSARY) || 'null');
  if (savedAnniversary) AppState.anniversary = { ...AppState.anniversary, ...savedAnniversary };
} catch (e) {
  console.warn('Failed to load local footprints/anniversary', e);
}

// 老版本可能存了空昵称/空起始日，这里统一兜底为内置默认值
if (!AppState.anniversary.firstMeetDate) AppState.anniversary.firstMeetDate = '2018-08-30';
if (!AppState.anniversary.fanNickname) AppState.anniversary.fanNickname = '小伙伴';
if (!AppState.anniversary.actionWord) AppState.anniversary.actionWord = '相识';
if (typeof AppState.anniversary.countdownLabel !== 'string') AppState.anniversary.countdownLabel = '生日';
if (!Array.isArray(AppState.anniversary.targets) || !AppState.anniversary.targets.length) {
  AppState.anniversary.targets = ['ONER'];
}
if (!Array.isArray(AppState.anniversary.customEvents)) AppState.anniversary.customEvents = [];
if (!AppState.anniversary.builtinOverrides || typeof AppState.anniversary.builtinOverrides !== 'object') {
  AppState.anniversary.builtinOverrides = {};
}
if (!Array.isArray(AppState.footprints)) AppState.footprints = [];

function notifyFootprintsChanged(detail = {}) {
  try {
    document.dispatchEvent(new CustomEvent('onerland:footprints-change', { detail }));
  } catch (e) { /* ignore */ }
}
window.notifyFootprintsChanged = notifyFootprintsChanged;


window.AppState = AppState;

function renderShowsFallbackBanner() {
  // 云端已恢复正常，不再展示“静态只读模式”提示；本地快照兜底逻辑保持不变。
  const el = document.getElementById('shows-fallback-banner');
  if (el) el.remove();
}

function setShowsFallbackMode(on) {
  AppState.showsFallbackMode = Boolean(on);
  renderShowsFallbackBanner();
}
window.setShowsFallbackMode = setShowsFallbackMode;
window.renderShowsFallbackBanner = renderShowsFallbackBanner;

// 编辑权限：授权邮箱登录态与管理员密码解锁态互相独立，满足任意一种即可。
function canEditContent() {
  return Boolean(AppState.isAdmin || AppState.isAdminPasswordVerified);
}
window.canEditContent = canEditContent;

function canSeeResourceAdminTrial() {
  return true;
}
function syncResourceAdminTrialUi() {
  const on = canSeeResourceAdminTrial();
  if (document.body) document.body.classList.toggle('resource-admin-enabled', on);
  document.querySelectorAll('.resource-admin-only').forEach(el => el.classList.toggle('hidden', !on));
  if (typeof window.syncWorksAdminChrome === 'function') window.syncWorksAdminChrome();
}
window.canSeeResourceAdminTrial = canSeeResourceAdminTrial;
window.syncResourceAdminTrialUi = syncResourceAdminTrialUi;
document.addEventListener('onerland:auth-change', syncResourceAdminTrialUi);
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', syncResourceAdminTrialUi);
else syncResourceAdminTrialUi();

window.ARTIST_COLORS = window.ARTIST_COLORS || {
  'ONER': { id: 'ONER', bg: 'linear-gradient(135deg, #DD0514 0%, #8D0D0E 100%)', hex: '#DD0514' },
  '岳岳': { id: 'YUEYUE', bg: '#9C73EF', hex: '#9C73EF' },
  '木子洋': { id: 'MUZIYANG', bg: '#F90092', hex: '#F90092' },
  '灵超': { id: 'LINGCHAO', bg: '#32B5E1', hex: '#32B5E1' },
  '坤音娱乐': { id: 'QINS', bg: '#1e293b', hex: '#1e293b' }
};

// ================= 应援色（CP 严格双色渐变） =================
// 只有三位成员的官方应援色参与渐变，ONER 红永远不进入 CP 渐变。
const MEMBER_COLOR_FALLBACKS = { '岳岳': '#9C73EF', '木子洋': '#F90092', '灵超': '#32B5E1' };
const ONER_THEME = { first: '#DD0514', second: '#8D0D0E' };

function getMemberHex(name) {
  return ARTIST_COLORS[name]?.hex || MEMBER_COLOR_FALLBACKS[name] || MEMBER_COLOR_FALLBACKS['岳岳'];
}

function isMemberColorName(name) {
  return Boolean(name && name !== 'ONER' && MEMBER_COLOR_FALLBACKS[name]);
}

// CP 粉纯双色规范：粉蓝（木子洋 #F90092 + 灵超 #32B5E1）直接斜切分界（49.5% / 50.5%），彻底杜绝中间混出紫色；其余双色保持紧凑过渡。
const CP_GRADIENT_STOPS = [38, 62];
function isPinkBluePair(hex1, hex2) {
  const pair = [String(hex1 || '').toLowerCase(), String(hex2 || '').toLowerCase()].sort().join('|');
  return pair === '#32b5e1|#f90092';
}
function makeCpGradient(hex1, hex2, stops = CP_GRADIENT_STOPS) {
  if (String(hex1).toLowerCase() === String(hex2).toLowerCase()) return hex1;
  if (isPinkBluePair(hex1, hex2)) {
    return `linear-gradient(135deg, ${hex1} 0% 49.5%, ${hex2} 50.5% 100%)`;
  }
  // 标准兼容回退：linear-gradient(135deg, 成员1色 38%, 成员2色 62%)
  const fallback = `linear-gradient(135deg, ${hex1} ${stops[0]}%, ${hex2} ${stops[1]}%)`;
  const modern = `linear-gradient(135deg in oklab, ${hex1} ${stops[0]}%, ${hex2} ${stops[1]}%)`;
  const supported = typeof CSS !== 'undefined' && typeof CSS.supports === 'function'
    && CSS.supports('background-image', modern);
  return supported ? modern : fallback;
}
function buildCpGradient(firstMember, secondMember) {
  return makeCpGradient(getMemberHex(firstMember), getMemberHex(secondMember));
}

function getFanThemeHexes() {
  const pref = getFanPrefState();
  const members = (pref.biasMembers || []).filter(isMemberColorName);
  if (pref.biasType === 'cp') {
    return [getMemberHex(members[0] || '岳岳'), getMemberHex(members[1] || '木子洋')];
  }
  if (pref.biasType === 'group' || (pref.biasMembers || []).includes('ONER') || !members.length) {
    return [ONER_THEME.first, ONER_THEME.second];
  }
  if (members.length >= 2) return [getMemberHex(members[0]), getMemberHex(members[1])];
  return [getMemberHex(members[0]), getMemberHex(members[0])];
}

function getFanPrefThemeColor() {
  const pref = getFanPrefState();
  const members = (pref.biasMembers || []).filter(isMemberColorName);
  if (pref.biasType === 'cp') return buildCpGradient(members[0] || '岳岳', members[1] || '木子洋');
  if (pref.biasType === 'group' || (pref.biasMembers || []).includes('ONER') || !members.length) {
    return ARTIST_COLORS['ONER'].bg;
  }
  if (members.length >= 2) return buildCpGradient(members[0], members[1]);
  return getMemberHex(members[0]);
}

// 全局主题变量：按钮激活态、倒计时数字、纪念日胶囊统一取这里
function syncGlobalFanTheme() {
  const root = document.documentElement;
  const [c1, c2] = getFanThemeHexes();
  const theme = getFanPrefThemeColor();
  root.style.setProperty('--fan-theme', theme);
  root.style.setProperty('--accent-gradient', theme);
  root.style.setProperty('--fan-theme-solid', c1);
  root.style.setProperty('--fan-theme-alt', c2);
  root.style.setProperty('--footprint-theme', theme);
  root.style.setProperty('--footprint-theme-solid', c1);
}

window.getMemberHex = getMemberHex;
window.buildCpGradient = buildCpGradient;
window.CP_GRADIENT_STOPS = CP_GRADIENT_STOPS;
window.makeCpGradient = makeCpGradient;
window.getFanThemeHexes = getFanThemeHexes;
window.getFanPrefThemeColor = getFanPrefThemeColor;
window.syncGlobalFanTheme = syncGlobalFanTheme;

// ================= 纪念日配置（内置官方 + 用户自定义，年度循环） =================
// 🗓️ 站内内置日期基准库：完整日期（含年份）作为默认值与快捷选项，用户仍可自行修改并本机持久化
const BUILTIN_DATE_BASELINES = [
  { key: 'wannengren', title: '万能人', fullDate: '2018-08-27', monthDay: '08-27', kind: 'official' },
  { key: 'oner_debut', title: 'ONER出道纪念日', fullDate: '2018-08-30', monthDay: '08-30', kind: 'debut' },
  { key: 'yueyue', title: '岳岳', fullDate: '1992-07-11', monthDay: '07-11', kind: 'birthday' },
  { key: 'muziyang', title: '木子洋', fullDate: '1994-04-21', monthDay: '04-21', kind: 'birthday' },
  { key: 'lingchao', title: '灵超', fullDate: '2001-01-09', monthDay: '01-09', kind: 'birthday' }
];

function getBuiltinDateBaselines() {
  return BUILTIN_DATE_BASELINES.map(item => ({ ...item }));
}

function getBuiltinDateBaseline(keyOrTitle) {
  const needle = String(keyOrTitle || '').trim();
  if (!needle) return null;
  const hit = BUILTIN_DATE_BASELINES.find(item =>
    item.key === needle || item.title === needle
    || item.title.replace(/生日$/, '') === needle.replace(/生日$/, '')
  );
  return hit ? { ...hit } : null;
}

window.getBuiltinDateBaselines = getBuiltinDateBaselines;
window.getBuiltinDateBaseline = getBuiltinDateBaseline;

// 内置纪念日由基准库派生，保证日期只维护一处
const BUILTIN_ANNIVERSARIES = BUILTIN_DATE_BASELINES.map(item => ({
  key: item.kind === 'birthday' ? `${item.key}_birthday` : item.key,
  title: item.kind === 'birthday' ? `${item.title}生日` : item.title,
  date: item.monthDay,
  official: true
}));

const ANNIVERSARY_TARGET_OPTIONS = ['ONER', '岳岳', '木子洋', '灵超'];

function getAnniversaryState() {
  return AppState.anniversary;
}

function saveAnniversaryState(patch = {}) {
  const prevTarget = (AppState.anniversary && Array.isArray(AppState.anniversary.targets))
    ? (AppState.anniversary.targets[0] || '')
    : '';
  AppState.anniversary = { ...AppState.anniversary, ...patch };
  // 兜底修正：字段类型异常（老数据 / 手工写入）时回落到默认值，避免两端渲染不一致
  if (AppState.anniversary && typeof AppState.anniversary.countdownLabel !== 'string') {
    AppState.anniversary.countdownLabel = '生日';
  }
  try {
    localStorage.setItem(LOCAL_KEYS.ANNIVERSARY, JSON.stringify(AppState.anniversary));
  } catch (e) { /* 隐私模式等写入失败时保留内存态 */ }
  if (typeof renderAnniversaryCard === 'function') renderAnniversaryCard();
  // 手机端与网页版共用同一份状态：保存后广播一次，便于其他视图（首页/足迹）同步刷新
  try {
    document.dispatchEvent(new CustomEvent('onerland:anniversary-change', { detail: { patch: patch } }));
  } catch (e) { /* ignore */ }
  if (typeof renderAnniversaryManager === 'function' &&
      !document.getElementById('anniversary-manager-modal')?.classList.contains('hidden')) {
    renderAnniversaryManager();
  }
  // 🔗 首页人物变更 → 与足迹页属性/应援色联动（静默同步或弹统一提醒）
  const changedTarget = Object.prototype.hasOwnProperty.call(patch, 'targets')
    || Object.prototype.hasOwnProperty.call(patch, 'fanIdentity');
  if (changedTarget && typeof onHomeFandomTargetChanged === 'function') {
    try { onHomeFandomTargetChanged(prevTarget); } catch (e) { console.warn('属性联动失败:', e); }
  }
}

window.getAnniversaryState = getAnniversaryState;
window.saveAnniversaryState = saveAnniversaryState;

function getAnniversaryTargetsLabel(targets) {
  const list = (Array.isArray(targets) ? targets : AppState.anniversary.targets || []).filter(Boolean);
  return list.length ? list.join(' & ') : 'ONER';
}

function normalizeMonthDay(raw) {
  const text = String(raw || '').trim();
  const md = text.match(/^(\d{1,2})\s*[-\/.]\s*(\d{1,2})$/);
  if (md) {
    const m = Number(md[1]);
    const d = Number(md[2]);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }
  const iso = text.match(/^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})/);
  if (iso) return normalizeMonthDay(`${iso[2]}-${iso[3]}`);
  return '';
}

// 年度循环倒数：今天算 0 天，过了今年这一天就顺延到明年
function getAnnualCountdown(monthDay, now = new Date()) {
  const norm = normalizeMonthDay(monthDay);
  if (!norm) return null;
  const [m, d] = norm.split('-').map(Number);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let target = new Date(now.getFullYear(), m - 1, d);
  if (target.getTime() < today.getTime()) target = new Date(now.getFullYear() + 1, m - 1, d);
  const diffDays = Math.round((target.getTime() - today.getTime()) / 86400000);
  return { diffDays, date: norm, targetDate: target, isToday: diffDays === 0 };
}

// 每个纪念日对应的应援色（用于微条数字与胶囊高亮）
const ANNIVERSARY_ACCENT_MAP = {
  lingchao_birthday: '#32B5E1',
  muziyang_birthday: '#F90092',
  yueyue_birthday: '#9C73EF',
  oner_debut: '#DD0514',
  wannengren_birthday: '#DD0514'
};

function getAnniversaryAccentColor(ev) {
  if (ev && ev.builtinKey && ANNIVERSARY_ACCENT_MAP[ev.builtinKey]) {
    return ANNIVERSARY_ACCENT_MAP[ev.builtinKey];
  }
  return getFanThemeHexes()[0] || '#DD0514'; // 自定义纪念日跟随全局属性主色
}

// 关联对象激活态应援色：ONER 全团红渐变，其余成员各自官方色
function getAnniversaryTargetColor(member) {
  if (member === 'ONER') return ARTIST_COLORS['ONER'].bg;
  const hex = getMemberHex(member);
  return hex;
}

// ================= 站内统一属性身份（与找搭子/身份标签共用同一套命名与应援色） =================
function getFanIdentityOptions() {
  return [
    { id: 'group', label: '团粉', target: 'ONER', members: [], accent: ARTIST_COLORS['ONER'].bg, solid: ARTIST_COLORS['ONER'].hex },
    { id: 'solo:岳岳', label: '唯粉(岳岳)', target: '岳岳', members: ['岳岳'], accent: getMemberHex('岳岳'), solid: getMemberHex('岳岳') },
    { id: 'solo:木子洋', label: '唯粉(木子洋)', target: '木子洋', members: ['木子洋'], accent: getMemberHex('木子洋'), solid: getMemberHex('木子洋') },
    { id: 'solo:灵超', label: '唯粉(灵超)', target: '灵超', members: ['灵超'], accent: getMemberHex('灵超'), solid: getMemberHex('灵超') },
    { id: 'cp:岳岳+木子洋', label: '双人(岳岳·木子洋)', target: '岳岳 & 木子洋', members: ['岳岳', '木子洋'], accent: buildCpGradient('岳岳', '木子洋'), solid: getMemberHex('岳岳') },
    { id: 'cp:岳岳+灵超', label: '双人(岳岳·灵超)', target: '岳岳 & 灵超', members: ['岳岳', '灵超'], accent: buildCpGradient('岳岳', '灵超'), solid: getMemberHex('岳岳') },
    { id: 'cp:木子洋+灵超', label: '双人(木子洋·灵超)', target: '木子洋 & 灵超', members: ['木子洋', '灵超'], accent: buildCpGradient('木子洋', '灵超'), solid: getMemberHex('木子洋') }
  ];
}

function getFanIdentityOption(id) {
  return getFanIdentityOptions().find(opt => opt.id === id) || null;
}

// 纪念日卡片配色：优先按所选属性身份取色，找不到再回退对象色
function getFanIdentityAccent(identityId, fallbackTargets) {
  const opt = getFanIdentityOption(identityId);
  if (opt) return { bg: opt.accent, solid: opt.solid };
  const targets = Array.isArray(fallbackTargets) && fallbackTargets.length ? fallbackTargets : ['ONER'];
  if (typeof getAnniversaryTargetAccent === 'function') return getAnniversaryTargetAccent(targets);
  return { bg: ARTIST_COLORS['ONER'].bg, solid: ARTIST_COLORS['ONER'].hex };
}

window.getFanIdentityOptions = getFanIdentityOptions;
window.getFanIdentityOption = getFanIdentityOption;
window.getFanIdentityAccent = getFanIdentityAccent;

window.getAnniversaryAccentColor = getAnniversaryAccentColor;
window.getAnniversaryTargetColor = getAnniversaryTargetColor;

// ================= 官方内置纪念日：本机删除 / 一键恢复 =================
const DELETED_BUILTIN_ANNIV_KEY = 'onerland_deleted_builtin_anniversaries';

function getDeletedBuiltinAnniversaryKeys() {
  try {
    const raw = JSON.parse(localStorage.getItem(DELETED_BUILTIN_ANNIV_KEY) || '[]');
    return Array.isArray(raw) ? raw.map(v => String(v)) : [];
  } catch (e) {
    return [];
  }
}

function isBuiltinAnniversaryDeleted(builtinKey) {
  return getDeletedBuiltinAnniversaryKeys().includes(String(builtinKey));
}

function refreshAnniversarySurfaces() {
  if (typeof renderAnniversaryCard === 'function') renderAnniversaryCard();
  if (typeof renderAnniversaryManager === 'function' &&
      !document.getElementById('anniversary-manager-modal')?.classList.contains('hidden')) {
    renderAnniversaryManager();
  }
}

// 删除单条官方内置纪念日（仅本机隐藏，不动物理默认数据）
function deleteBuiltinAnniversary(builtinKey) {
  const key = String(builtinKey || '');
  if (!key) return { ok: false, message: '缺少纪念日标识' };
  const exists = BUILTIN_ANNIVERSARIES.some(item => String(item.key) === key);
  if (!exists) return { ok: false, message: '该纪念日不是官方内置' };
  const list = getDeletedBuiltinAnniversaryKeys();
  if (!list.includes(key)) list.push(key);
  try { localStorage.setItem(DELETED_BUILTIN_ANNIV_KEY, JSON.stringify(list)); } catch (e) { /* ignore */ }
  refreshAnniversarySurfaces();
  return { ok: true };
}

// 恢复全部官方内置纪念日
function restoreAllBuiltinAnniversaries() {
  try { localStorage.removeItem(DELETED_BUILTIN_ANNIV_KEY); } catch (e) { /* ignore */ }
  refreshAnniversarySurfaces();
  return { ok: true };
}

function getMergedAnniversaryList(now = new Date()) {
  const state = AppState.anniversary;
  const overrides = state.builtinOverrides || {};
  const deletedBuiltins = getDeletedBuiltinAnniversaryKeys();
  const list = [];

  BUILTIN_ANNIVERSARIES.forEach(item => {
    const ov = overrides[item.key] || {};
    if (ov.hidden) return;
    if (deletedBuiltins.includes(String(item.key))) return;
    const date = normalizeMonthDay(ov.date || item.date);
    const countdown = getAnnualCountdown(date, now);
    if (!countdown) return;
    // 官方内置条目带上真实年份（如 ONER 2018-08-30、灵超 2001-01-09）；
    // 用户改过月日的话年份未知，交给上层用占位年份显示
    const baseline = BUILTIN_DATE_BASELINES.find(b => b.key === item.key.replace(/_birthday$/, ''));
    const fullDate = (!ov.date && baseline && baseline.fullDate) ? baseline.fullDate : '';
    list.push({
      key: `builtin:${item.key}`,
      builtinKey: item.key,
      title: ov.title || item.title,
      date,
      fullDate,
      official: true,
      diffDays: countdown.diffDays
    });
  });

  (state.customEvents || []).forEach((ev, idx) => {
    const date = normalizeMonthDay(ev?.date);
    const countdown = getAnnualCountdown(date, now);
    if (!countdown) return;
    list.push({
      key: ev.key || `custom:${idx}`,
      customKey: ev.key || `custom:${idx}`,
      title: ev.title || '我的纪念日',
      date,
      official: false,
      diffDays: countdown.diffDays
    });
  });

  return list.sort((a, b) => a.diffDays - b.diffDays || String(a.title).localeCompare(b.title, 'zh-Hans-CN'));
}

function addCustomAnniversary(title, date) {
  const cleanTitle = String(title || '').trim();
  const normDate = normalizeMonthDay(date);
  if (!cleanTitle) return { ok: false, message: '请填写纪念日名称' };
  if (!normDate) return { ok: false, message: '请填写正确的月日（如 08-30）' };
  const events = Array.isArray(AppState.anniversary.customEvents) ? [...AppState.anniversary.customEvents] : [];
  const existed = events.findIndex(ev => String(ev.title).trim() === cleanTitle && normalizeMonthDay(ev.date) === normDate);
  if (existed >= 0) {
    events[existed] = { ...events[existed], title: cleanTitle, date: normDate };
  } else {
    events.push({ key: `custom-${Date.now()}`, title: cleanTitle, date: normDate });
  }
  saveAnniversaryState({ customEvents: events });
  return { ok: true, message: existed >= 0 ? '已更新同名纪念日' : '已添加纪念日' };
}

function removeCustomAnniversary(key) {
  const events = (AppState.anniversary.customEvents || []).filter(ev => String(ev.key) !== String(key));
  saveAnniversaryState({ customEvents: events });
}

function updateBuiltinAnniversary(builtinKey, patch = {}) {
  const overrides = { ...(AppState.anniversary.builtinOverrides || {}) };
  const current = overrides[builtinKey] || {};
  overrides[builtinKey] = { ...current, ...patch };
  if (patch.date) overrides[builtinKey].date = normalizeMonthDay(patch.date) || current.date;
  saveAnniversaryState({ builtinOverrides: overrides });
}

function restoreBuiltinAnniversary(builtinKey) {
  const overrides = { ...(AppState.anniversary.builtinOverrides || {}) };
  delete overrides[builtinKey];
  saveAnniversaryState({ builtinOverrides: overrides });
}

window.getAnnualCountdown = getAnnualCountdown;
window.getMergedAnniversaryList = getMergedAnniversaryList;
window.getAnniversaryTargetsLabel = getAnniversaryTargetsLabel;
window.addCustomAnniversary = addCustomAnniversary;
window.removeCustomAnniversary = removeCustomAnniversary;
window.updateBuiltinAnniversary = updateBuiltinAnniversary;
window.restoreBuiltinAnniversary = restoreBuiltinAnniversary;
window.getDeletedBuiltinAnniversaryKeys = getDeletedBuiltinAnniversaryKeys;
window.isBuiltinAnniversaryDeleted = isBuiltinAnniversaryDeleted;
window.deleteBuiltinAnniversary = deleteBuiltinAnniversary;
window.restoreAllBuiltinAnniversaries = restoreAllBuiltinAnniversaries;
window.BUILTIN_ANNIVERSARIES = BUILTIN_ANNIVERSARIES;
window.ANNIVERSARY_TARGET_OPTIONS = ANNIVERSARY_TARGET_OPTIONS;


if (typeof window.updateAuthButtonUI !== 'function') {
  window.updateAuthButtonUI = function updateAuthButtonUI() {
    const btn = document.getElementById('auth-btn') || document.querySelector('[data-auth-btn]');
    if (!btn) return;
    btn.textContent = AppState.isAdmin ? '已登录' : '登录';
  };
}

// SB_HEADERS 统一由 js/config.js 提供（config.js 先于 store.js 加载），此处不再重复声明

// ================= 图片压缩工具 =================
// 入库图片统一：最长边 ≤640px、JPEG q=0.72、单张 ≤60KB（约 40–60KB），避免原图 Base64 撑爆数据库与出站流量。
// source 支持 File / Blob / 已经是 dataURL 的字符串（手机端预压缩后的结果可直接复用，避免二次读盘）
function compressImageToDataURL(source, maxWidth = 640, quality = 0.72, maxBytes = 60 * 1024) {
  return new Promise((resolve, reject) => {
    const handleDataUrl = dataUrl => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        // 统一按「最大边长」限制（长图/竖图不再只卡宽度）
        const longEdge = Math.max(img.width, img.height);
        const ratio = longEdge > maxWidth ? maxWidth / longEdge : 1;
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * ratio));
        canvas.height = Math.max(1, Math.round(img.height * ratio));
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

        const encode = (q) => {
          try { return canvas.toDataURL('image/jpeg', q); } catch (e) { return ''; }
        };
        let out = encode(quality);

        // 单张控制在 60KB 以内：先逐步降质，仍超标再缩尺寸；保持 JPEG 格式。
        let q = quality;
        let guard = 0;
        while (out && out.length * 0.75 > maxBytes && q > 0.38 && guard < 8) {
          q = Math.max(0.38, q - 0.06);
          const next = encode(q);
          if (!next) break;
          out = next;
          guard += 1;
        }
        guard = 0;
        while (out && out.length * 0.75 > maxBytes && canvas.width > 240 && guard < 5) {
          const shrink = document.createElement('canvas');
          shrink.width = Math.max(1, Math.round(canvas.width * 0.8));
          shrink.height = Math.max(1, Math.round(canvas.height * 0.8));
          const sctx = shrink.getContext('2d');
          sctx.fillStyle = '#ffffff';
          sctx.fillRect(0, 0, shrink.width, shrink.height);
          sctx.drawImage(canvas, 0, 0, shrink.width, shrink.height);
          canvas.width = shrink.width;
          canvas.height = shrink.height;
          const cctx = canvas.getContext('2d');
          cctx.fillStyle = '#ffffff';
          cctx.fillRect(0, 0, canvas.width, canvas.height);
          cctx.drawImage(shrink, 0, 0);
          out = encode(q);
          guard += 1;
        }
        resolve(out);
      };
      img.onerror = reject;
      img.src = dataUrl;
    };
    if (typeof source === 'string') {
      if (/^data:image\//i.test(source)) handleDataUrl(source);
      else reject(new Error('无效的图片来源'));
      return;
    }
    const reader = new FileReader();
    reader.onload = ev => handleDataUrl(ev.target.result);
    reader.onerror = reject;
    reader.readAsDataURL(source);
  });
}

// 音乐节时间表长图专用：按「最大边长」限制而非最大宽度，保留密集小字。
// 原图 < 1.2MB 时只转 WebP（原分辨率、q=0.92）；否则最长边压到 2560px。
function compressTimetableImage(file, maxEdge = 2000, quality = 0.8) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = ev => {
      const originalDataUrl = ev.target.result;
      const img = new Image();
      img.onload = () => {
        const longEdge = Math.max(img.width, img.height);
        const needResize = longEdge > maxEdge;
        const ratio = needResize ? maxEdge / longEdge : 1;
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * ratio));
        canvas.height = Math.max(1, Math.round(img.height * ratio));
        const ctx = canvas.getContext('2d');
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        let out = '';
        try { out = canvas.toDataURL('image/webp', quality); } catch (e) { out = ''; }
        if (!out || !out.startsWith('data:image/webp')) {
          try { out = canvas.toDataURL('image/jpeg', quality); } catch (e) { out = ''; }
        }
        // 小图直接转格式时，若输出反而更大则保留原图，避免二次损失
        if (out && !needResize && out.length > originalDataUrl.length) out = originalDataUrl;
        resolve(out || originalDataUrl);
      };
      img.onerror = () => resolve(originalDataUrl);
      img.src = originalDataUrl;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

// ================= 海报地址解析：本地静态资源优先 → 外链 → 专属渐变封面 =================
function localPosterFor(item) {
  const map = (typeof window !== 'undefined' && window.POSTER_LOCAL_MAP) || {};
  if (!item) return '';
  const keys = [item.cloudId, item.id, item.localKey];
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    if (k === undefined || k === null || k === '') continue;
    const hit = map[String(k)];
    if (hit) return hit;
  }
  return '';
}

// 列表页只加载 320px 轻量缩略图；完整海报留给灯箱按需加载
function posterThumbFor(src) {
  const s = String(src || '');
  if (!/^assets\/posters\/[^/]+\.(jpe?g|png|webp)$/i.test(s)) return '';
  return s.replace(/^assets\/posters\//, 'assets/posters/thumb/');
}

// 列表渲染：云端海报均已压缩至 640px 轻量版，正常海报直接进 DOM；
// 仅对极端异常的 Base64（>500K 字符）保留兜底，避免个别脏数据拖垮首屏。
const POSTER_INLINE_DATA_MAX_CHARS = 500000;
function isOversizedInlinePoster(src) {
  const s = String(src || '');
  return /^data:image\//i.test(s) && s.length > POSTER_INLINE_DATA_MAX_CHARS;
}

// 同系列主海报兜底：自身无图或裂图时，从同主题其他场次借用一张
function seriesFallbackKeyOf(item) {
  if (!item) return '';
  let raw = String(item.seriesKey || item.theme || item.title || '');
  raw = raw.split('|').pop();
  raw = raw.replace(/^\s*20\d{2}\s*/, '').replace(/第[一二三四五六七八九十百零两\d]+届/g, '');
  raw = raw.replace(/[·・]\s*[^·・]{1,10}站.*$/, '');
  return raw.replace(/[\s（）()]/g, '');
}

function findSeriesPosterFallback(item) {
  const key = seriesFallbackKeyOf(item);
  if (!key) return '';
  const selfId = String((item && (item.cloudId != null ? item.cloudId : item.id)) || '');
  const buckets = [AppState.cloudTickets, AppState.cloudArchives, AppState.shows];
  let inlineFallback = '';
  for (let b = 0; b < buckets.length; b += 1) {
    const list = Array.isArray(buckets[b]) ? buckets[b] : [];
    for (let i = 0; i < list.length; i += 1) {
      const candidate = list[i];
      if (!candidate || candidate === item) continue;
      const cid = String(candidate.cloudId != null ? candidate.cloudId : (candidate.id != null ? candidate.id : ''));
      if (selfId && cid === selfId) continue;
      if (seriesFallbackKeyOf(candidate) !== key) continue;
      const raw = String(candidate.posterUrl || candidate.poster_url || candidate.poster || candidate.cover || candidate.image || '');
      if (!raw || isOversizedInlinePoster(raw)) continue;
      // 优先借用轻量外链 / 站内图，避免把同系列的内联 Base64 大图复制到每张卡片
      if (!/^data:/i.test(raw)) return raw;
      if (!inlineFallback) inlineFallback = raw;
    }
  }
  return inlineFallback;
}

// 云端公网海报地址统一改走站内静态资源，Cloudflare Pages 出站不计量
function withLocalPoster(url) {
  const s = String(url || '');
  if (!s) return s;
  return (typeof window !== 'undefined' && typeof window.localizePosterUrl === 'function')
    ? window.localizePosterUrl(s)
    : s;
}

function posterHdSrcFor(item, rawUrl) {
  const local = localPosterFor(item);
  if (local) return withLocalPoster(local);
  const raw = String(rawUrl || (item && (item.posterUrl || item.poster_url || item.poster || item.cover || item.image)) || '');
  const clean = isOversizedInlinePoster(raw) ? '' : raw;
  return withLocalPoster(clean || findSeriesPosterFallback(item));
}

function posterSrcFor(item, rawUrl) {
  const hd = posterHdSrcFor(item, rawUrl);
  if (!hd) return '';
  // 云端缩略图（480px WebP）：列表用它，点开灯箱仍加载 data-hd-src 的原图
  const explicit = String((item && (item.posterThumb || item.poster_thumb)) || '').trim();
  if (explicit && !/^data:/i.test(explicit)) return withLocalPoster(explicit);
  const thumb = posterThumbFor(hd);
  return withLocalPoster(thumb || hd);
}

function escapeAttrValue(v) {
  return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function posterAttrsFor(item, rawUrl, index) {
  const hd = posterHdSrcFor(item, rawUrl);
  const src = posterSrcFor(item, rawUrl);
  // 海报已搬到云存储（独立 URL）：只有前几张抢首屏，其余懒加载，避免一屏外几十张图同时下载
  const eagerPoster = typeof index === 'number' && index < 4;
  let attrs = eagerPoster
    ? 'loading="eager" fetchpriority="high" decoding="sync"'
    : 'loading="lazy" decoding="async"';
  if (src && !/^data:/i.test(src)) attrs += ' referrerpolicy="no-referrer"';
  if (hd && hd !== src) attrs += ` data-hd-src="${escapeAttrValue(hd)}"`;
  const remoteRaw = String(rawUrl || '');
  const remote = isOversizedInlinePoster(remoteRaw) ? '' : remoteRaw;
  if (remote && !/^data:/i.test(remote) && hd !== remote) {
    attrs += ` data-remote-src="${escapeAttrValue(remote)}"`;
  }
  const series = findSeriesPosterFallback(item);
  if (series && series !== hd && series !== src) {
    attrs += ` data-series-src="${escapeAttrValue(series)}"`;
  }
  return attrs;
}

// 无海报时的专属渐变文字封面（不再出现灰色 ONER 方块）
function posterPlaceholderHtml(label, showId) {
  const rawLabel = String(label || 'ONER').replace(/[<>"]/g, '').trim();
  if (/签售会/.test(rawLabel)) {
    const city = rawLabel.match(/(上海|北京|成都|广州|西安|台北|武汉|青岛|天津|深圳|杭州|南京|重庆|长沙)/);
    return `<div class="w-full h-full poster-placeholder signing-placeholder"><span class="poster-fallback-label">${city ? `签售会 · ${city[1]}` : '签售会'}</span></div>`;
  }
  const text = rawLabel.slice(0, 16) || 'ONER';
  const id = String(showId == null ? '' : showId).replace(/[^\d]/g, '');
  if (id) {
    return `<button type="button" class="w-full h-full poster-placeholder" onclick="event.stopPropagation(); openShowPosterDetail('${id}')" title="点击按需加载完整海报"><span class="poster-fallback-label">${text} · 点击加载海报</span></button>`;
  }
  return `<div class="w-full h-full poster-placeholder"><span class="poster-fallback-label">${text}</span></div>`;
}

// ================= 海报加载策略：仅真实裂图时降级，不做超时掐断 =================
function degradePosterImage(img) {
  if (!img) return;
  const src = String(img.getAttribute('src') || '').trim();
  // 空 src / about:blank 不算加载失败，保持原样（避免误显示裂图封面）
  if (!src || src === 'about:blank') return;
  // 已经成功解码的图片：强制显示，绝不被兜底遮挡
  if (img.complete && img.naturalWidth > 0) {
    img.classList.add('is-loaded');
    img.style.display = 'block';
    img.style.opacity = '1';
    return;
  }
  if (img.dataset.degraded === '1') return;
  // 缩略图失效 → 先换本地海报，再借同系列主海报，再回落原始外链，最后才降级
  const hd = String(img.dataset.hdSrc || '').trim();
  if (hd && img.dataset.hdTried !== '1') {
    img.dataset.hdTried = '1';
    img.setAttribute('src', hd);
    return;
  }
  const series = String(img.dataset.seriesSrc || '').trim();
  if (series && img.dataset.seriesTried !== '1') {
    img.dataset.seriesTried = '1';
    img.setAttribute('src', series);
    return;
  }
  const remote = String(img.dataset.remoteSrc || '').trim();
  if (remote && img.dataset.remoteTried !== '1') {
    img.dataset.remoteTried = '1';
    img.setAttribute('src', remote);
    return;
  }
  img.dataset.degraded = '1';
  const box = img.closest ? img.closest('.poster-square-box') : null;
  if (box) {
    box.classList.add('is-poster-fallback');
    // 用演出标题生成冷银白渐变文字封面，绝不出现浏览器裂图图标
    const raw = String(img.getAttribute('alt') || img.getAttribute('title') || '').trim();
    const label = raw.replace(/\s*[·|].*$/, '').replace(/[<>]/g, '').slice(0, 14) || 'ONER';
    if (!box.querySelector('.poster-fallback-label')) {
      const span = document.createElement('span');
      span.className = 'poster-fallback-label';
      span.textContent = label;
      if (raw) span.title = raw;
      box.appendChild(span);
    }
    box.dataset.fallbackLabel = '1';
  }
  img.style.display = 'none';
}

// 仅当浏览器确实加载失败（onerror）时，才切换为本地渐变封面
function handlePosterImageError(img) {
  degradePosterImage(img);
}

// 海报属性：首屏前 6 张一律 eager 并发下载（开屏期间就开始拉），其余懒加载
function posterImgAttrs(src, index) {
  const isDataUrl = /^data:/i.test(String(src || ''));
  const eager = typeof index === 'number' && index < 6;
  const priority = eager
    ? 'loading="eager" fetchpriority="high"'
    : 'loading="lazy"';
  return `${priority} decoding="async"${isDataUrl ? '' : ' referrerpolicy="no-referrer"'}`;
}

// 首屏海报静默预加载：开屏动画播放期间就进入内存缓存，撤掉遮罩即可见
function preloadPosterImages(urls, limit) {
  const max = typeof limit === 'number' ? limit : 6;
  const seen = new Set();
  (Array.isArray(urls) ? urls : []).slice(0, max).forEach(raw => {
    const url = String(raw || '').trim();
    if (!url || seen.has(url) || /^data:/i.test(url)) return;
    seen.add(url);
    try {
      const img = new Image();
      img.referrerPolicy = 'no-referrer';
      img.decoding = 'async';
      img.src = url;
    } catch (e) { /* ignore */ }
  });
}

// 缓存命中兜底：图片早已 complete 时 onload 可能不触发，这里强制点亮，避免长期透明
function ensurePosterImagesVisible(root) {
  const scope = root && root.querySelectorAll ? root : document;
  scope.querySelectorAll('.poster-square-box img').forEach(img => {
    if (img.dataset && img.dataset.degraded === '1') return;
    if (img.complete && img.naturalWidth > 0) {
      img.classList.add('is-loaded');
      img.style.display = 'block';
      img.style.opacity = '1';
    }
  });
}
window.ensurePosterImagesVisible = ensurePosterImagesVisible;
window.preloadPosterImages = preloadPosterImages;

// 从 tickets.platform 元数据中提取 seatUrl
function extractSeatUrlFromPlatform(raw) {
  const str = String(raw || '');
  if (!str) return '';
  const jsonText = str.startsWith('ARCHIVE:') ? str.slice(8) : (str.startsWith('META:') ? str.slice(5) : str);
  let meta = {};
  try { meta = JSON.parse(jsonText); } catch (e) { return ''; }
  return onerProxyMediaUrl(String(meta.seatUrl || meta.seatMapUrl || meta.seatMap || meta.seat_map || meta.seat_url || '').trim());
}

// P0.1 & P0.2：仅在本地快照与 IndexedDB 均无缓存时才按 id 查询云端，并区分 402/403/404/离线状态
async function fetchSeatUrlByCloudId(targetId, returnDetail) {
  const fail = (status, err) => (returnDetail ? { url: '', status, err: err || null } : '');
  if (!targetId || typeof SUPABASE_URL === 'undefined' || !SUPABASE_URL) return fail(404);
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return fail(0, { isOffline: true });
  if (typeof window.isSupabaseQuotaBlocked === 'function' && window.isSupabaseQuotaBlocked()) return fail(402);
  try {
    const res = await __onerFetch(`${SUPABASE_URL}/rest/v1/tickets?id=eq.${encodeURIComponent(targetId)}&select=platform`, {
      headers: SB_HEADERS,
      cache: 'no-store',
      idempotent: true
    });
    if (!res.ok) return fail(res.status);
    const rows = await res.json();
    const raw = rows && rows[0] ? String(rows[0].platform || '') : '';
    const url = extractSeatUrlFromPlatform(raw);
    if (url) {
      if (window.OnerShowsIDB && typeof window.OnerShowsIDB.setSeatUrl === 'function') {
        window.OnerShowsIDB.setSeatUrl(targetId, url);
      }
      return returnDetail ? { url, status: 200, err: null } : url;
    }
    return fail(404);
  } catch (e) {
    const status = (e && typeof e.status === 'number') ? e.status : (e && e.isOffline ? 0 : 0);
    return fail(status, e);
  }
}

async function findLocalSeatUrl(cloudId, curItem, allLists) {
  const idStr = String(cloudId || '').trim();
  // 1) 静态本地快照 data/shows-fallback.json
  try {
    const snapRows = typeof loadShowsFallbackRows === 'function' ? await loadShowsFallbackRows() : [];
    if (idStr && Array.isArray(snapRows) && snapRows.length) {
      const matched = snapRows.find(r => String(r && r.id || '') === idStr);
      const snapUrl = matched ? extractSeatUrlFromPlatform(matched.platform) : '';
      if (snapUrl) return snapUrl;
    }
  } catch (e) { /* ignore */ }

  // 2) IndexedDB 缓存（seatUrl 独立键 + shows 表缓存）
  if (idStr && window.OnerShowsIDB) {
    try {
      const cachedSeat = await window.OnerShowsIDB.getSeatUrl(idStr);
      if (cachedSeat) return cachedSeat;
      const idbShows = await window.OnerShowsIDB.getShows();
      if (Array.isArray(idbShows) && idbShows.length) {
        const matched = idbShows.find(r => String(r && r.id || '') === idStr);
        const idbUrl = matched ? extractSeatUrlFromPlatform(matched.platform) : '';
        if (idbUrl) return idbUrl;
      }
    } catch (e) { /* ignore */ }
  }

  // 3) 同场馆本地兄弟场次兜底（零云端请求）
  if (curItem) {
    const normVenue = v => String(v || '').replace(/[\s·•・]/g, '').trim();
    const targetVenue = normVenue(curItem.venue);
    const sibling = (Array.isArray(allLists) ? allLists : []).find(it => {
      if (!it || it === curItem) return false;
      const u = String(it.seatUrl || it.seatMapUrl || it.seat_url || '').trim();
      if (!u) return false;
      if (targetVenue && targetVenue !== '演出现场' && targetVenue !== '场馆待定') {
        return normVenue(it.venue) === targetVenue;
      }
      return Boolean(curItem.city && it.city === curItem.city && curItem.title && it.title === curItem.title);
    });
    if (sibling) {
      const sibUrl = String(sibling.seatUrl || sibling.seatMapUrl || sibling.seat_url || '').trim();
      if (sibUrl) return sibUrl;
    }
  }
  return '';
}

async function openSeatMapForShow(cloudId, fallbackUrl, caption, opts) {
  const localUrl = String(fallbackUrl || '').trim();
  const viewerOpts = Object.assign({}, opts || {});
  const state = (typeof AppState !== 'undefined' && AppState) || {};
  const allLists = [
    ...(Array.isArray(state.cloudTickets) ? state.cloudTickets : []),
    ...(Array.isArray(state.cloudArchives) ? state.cloudArchives : [])
  ];
  const curItem = (typeof findShowRecordById === 'function' && cloudId)
    ? findShowRecordById(cloudId)
    : allLists.find(it => String(it && it.cloudId || '') === String(cloudId || ''));
  const memUrl = curItem ? String(curItem.seatUrl || curItem.seatMapUrl || curItem.seat_url || '').trim() : '';
  const liveVenueRaw = viewerOpts.venue || (curItem && (curItem.venue || curItem.city)) || '';
  const liveVenue = String(liveVenueRaw || '').trim();
  const liveUrl = viewerOpts.liveUrl || (liveVenue ? `https://shijiao.xingpaste.com/?q=${encodeURIComponent(liveVenue)}` : 'https://shijiao.xingpaste.com/');
  viewerOpts.venue = liveVenue;
  viewerOpts.liveUrl = liveUrl;

  // P0.1 严格顺序：内存/入参 → 本地快照 → IndexedDB → 同场馆本地缓存；命中即秒开，零云端请求
  const immediateUrl = memUrl || localUrl || await findLocalSeatUrl(cloudId, curItem, allLists);
  if (immediateUrl) {
    if (cloudId && window.OnerShowsIDB && typeof window.OnerShowsIDB.setSeatUrl === 'function') {
      window.OnerShowsIDB.setSeatUrl(cloudId, immediateUrl);
    }
    openSeatViewer(immediateUrl, caption || '座位图', viewerOpts);
    return;
  }

  // 本地均未命中时，才尝试云端按 id 单独查询
  let result = { url: '', status: 404, err: null };
  if (cloudId) {
    result = await fetchSeatUrlByCloudId(cloudId, true);
  }
  if (result && result.url) {
    openSeatViewer(result.url, caption || '座位图', viewerOpts);
    return;
  }

  // 没有平面座位图但已知场馆：仍打开同一弹窗，默认落在 3D 视野 Live 标签
  if (liveVenue) {
    openSeatViewer('', caption || '座位与视野', Object.assign({}, viewerOpts, { defaultTab: 'live' }));
    return;
  }

  // P0.2 精准区分报错文案，复用冷白银灰弹窗，不再统一提示“暂无座位图”
  const classified = typeof window.classifyHttpError === 'function'
    ? window.classifyHttpError(result ? result.status : 404, result ? result.err : null, '座位图')
    : { code: 'NOT_FOUND', title: '暂无座位图', message: '该场次暂未上传座位图。' };
  const dialogOpts = { code: classified.code };
  if (classified.code === 'FORBIDDEN' && typeof window.openUserAuthModal === 'function') {
    dialogOpts.actionLabel = '👤 去登录';
    dialogOpts.onAction = () => window.openUserAuthModal();
  }
  if (typeof window.showStatusDialog === 'function') {
    window.showStatusDialog(classified.title, classified.message, dialogOpts);
  } else if (typeof showGlobalToast === 'function') {
    showGlobalToast(`${classified.title}：${classified.message}`);
  }
}

// ================= 全局图片灯箱（置顶防遮挡 + 双指缩放 / 拖动） =================
const lightboxState = { scale: 1, x: 0, y: 0, src: '', pinchDist: 0, startX: 0, startY: 0, lastX: 0, lastY: 0 };

function applyLightboxTransform() {
  const img = document.getElementById('lightbox-img');
  if (!img) return;
  img.style.transform = `translate(${lightboxState.x}px, ${lightboxState.y}px) scale(${lightboxState.scale})`;
}

function resetLightboxZoom() {
  const img = document.getElementById('lightbox-img');
  lightboxState.scale = 1;
  lightboxState.x = 0;
  lightboxState.y = 0;
  if (img) { img.classList.remove('is-original'); applyLightboxTransform(); }
}

function openLightboxInNewTab() {
  const src = lightboxState.src;
  if (!src) return;
  if (/^data:/i.test(src)) {
    // data: URL 不能被浏览器直接新标签打开，转成 blob URL
    fetch(src).then(r => r.blob()).then(blob => {
      const url = URL.createObjectURL(blob);
      window.open(url, '_blank', 'noopener');
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    }).catch(() => window.open(src, '_blank', 'noopener'));
    return;
  }
  window.open(src, '_blank', 'noopener');
}

function bindLightboxGestures() {
  if (window.__lightboxGesturesBound) return;
  window.__lightboxGesturesBound = true;
  const stage = document.getElementById('lightbox-stage');
  const img = document.getElementById('lightbox-img');
  if (!stage || !img) return;

  const distance = touches => Math.hypot(
    touches[0].clientX - touches[1].clientX,
    touches[0].clientY - touches[1].clientY
  );

  stage.addEventListener('touchstart', event => {
    if (event.touches.length === 2) {
      lightboxState.pinchDist = distance(event.touches);
      lightboxState.startX = lightboxState.x;
      lightboxState.startY = lightboxState.y;
      return;
    }
    if (event.touches.length === 1) {
      lightboxState.lastX = event.touches[0].clientX;
      lightboxState.lastY = event.touches[0].clientY;
    }
  }, { passive: true });

  stage.addEventListener('touchmove', event => {
    if (event.touches.length === 2) {
      event.preventDefault();
      const dist = distance(event.touches);
      if (lightboxState.pinchDist > 0) {
        const next = Math.min(6, Math.max(1, lightboxState.scale * (dist / lightboxState.pinchDist)));
        lightboxState.scale = next;
        applyLightboxTransform();
      }
      return;
    }
    if (event.touches.length === 1 && lightboxState.scale > 1) {
      event.preventDefault();
      const t = event.touches[0];
      lightboxState.x += t.clientX - lightboxState.lastX;
      lightboxState.y += t.clientY - lightboxState.lastY;
      lightboxState.lastX = t.clientX;
      lightboxState.lastY = t.clientY;
      applyLightboxTransform();
    }
  }, { passive: false });

  stage.addEventListener('touchend', event => {
    if (event.touches.length < 2) lightboxState.pinchDist = 0;
    if (event.touches.length === 1) {
      lightboxState.lastX = event.touches[0].clientX;
      lightboxState.lastY = event.touches[0].clientY;
    }
  }, { passive: true });

  // 双击 / 双触点按快速放大到 2 倍
  img.addEventListener('dblclick', event => {
    event.preventDefault();
    lightboxState.scale = lightboxState.scale > 1 ? 1 : 2;
    if (lightboxState.scale === 1) { lightboxState.x = 0; lightboxState.y = 0; }
    applyLightboxTransform();
  });

  // 桌面端滚轮缩放
  stage.addEventListener('wheel', event => {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    const next = Math.min(6, Math.max(1, lightboxState.scale - event.deltaY * 0.002));
    lightboxState.scale = next;
    if (next === 1) { lightboxState.x = 0; lightboxState.y = 0; }
    applyLightboxTransform();
  }, { passive: false });
}

const seatViewerState = { active: false, venue: '', liveUrl: '', caption: '', mode: 'plan', hasSeat: true };

function openLightbox(src, caption = '') {
  if (!src) return;
  const box = document.getElementById('image-lightbox');
  const img = document.getElementById('lightbox-img');
  const cap = document.getElementById('lightbox-caption');
  if (!box || !img) return;
  resetSeatViewerChrome();
  document.body.appendChild(box);
  box.style.zIndex = '9999';
  lightboxState.src = src;
  lightboxState.scale = 1;
  lightboxState.x = 0;
  lightboxState.y = 0;
  img.classList.remove('is-original');
  img.style.transform = 'none';
  img.src = src;
  if (cap) cap.textContent = caption;
  if (!lightboxKeepGallery) lightboxGallery = { list: [], idx: 0, base: '' };
  updateLightboxGalleryNav();
  box.classList.remove('hidden');
  bindLightboxGestures();
}

function resetSeatViewerChrome() {
  seatViewerState.active = false;
  seatViewerState.mode = 'plan';
  const tabs = document.getElementById('lightbox-seat-tabs');
  const livePane = document.getElementById('lightbox-live-pane');
  const stage = document.getElementById('lightbox-stage');
  const empty = document.getElementById('lightbox-empty-seat');
  const img = document.getElementById('lightbox-img');
  const shell = document.querySelector('#image-lightbox .lightbox-shell');
  if (tabs) tabs.classList.add('hidden');
  if (livePane) livePane.classList.add('hidden');
  if (stage) stage.style.display = '';
  if (empty) empty.classList.add('hidden');
  if (img) img.classList.remove('hidden');
  if (shell) shell.classList.remove('mode-live');
}

function closeLightbox() {
  const box = document.getElementById('image-lightbox');
  if (!box) return;
  box.classList.add('hidden');
  resetSeatViewerChrome();
}

function openSeatViewer(seatUrl, caption, opts) {
  const o = Object.assign({ venue: '', liveUrl: 'https://shijiao.xingpaste.com/', defaultTab: 'plan' }, opts || {});
  const box = document.getElementById('image-lightbox');
  const img = document.getElementById('lightbox-img');
  const cap = document.getElementById('lightbox-caption');
  const tabs = document.getElementById('lightbox-seat-tabs');
  if (!box || !img) return;
  if (seatUrl) {
    openLightbox(seatUrl, caption || '座位图');
  } else {
    resetSeatViewerChrome();
    document.body.appendChild(box);
    box.style.zIndex = '9999';
    lightboxState.src = '';
    img.removeAttribute('src');
    img.classList.add('hidden');
    const empty = document.getElementById('lightbox-empty-seat');
    if (empty) empty.classList.remove('hidden');
    if (cap) cap.textContent = caption || '座位与视野';
    box.classList.remove('hidden');
    bindLightboxGestures();
  }
  seatViewerState.active = true;
  seatViewerState.hasSeat = !!seatUrl;
  seatViewerState.venue = String(o.venue || '').trim();
  seatViewerState.liveUrl = String(o.liveUrl || 'https://shijiao.xingpaste.com/');
  seatViewerState.caption = caption || '座位图';
  const venueEl = document.getElementById('lightbox-live-venue');
  if (venueEl) venueEl.textContent = seatViewerState.venue ? `场馆：${seatViewerState.venue}` : '当前演出场馆';
  if (tabs) tabs.classList.remove('hidden');
  const wantLive = o.defaultTab === 'live' || !seatUrl;
  setSeatViewerMode(wantLive ? 'live' : 'plan');
}

function setSeatViewerMode(mode) {
  if (!seatViewerState.active) return;
  const live = mode === 'live';
  seatViewerState.mode = live ? 'live' : 'plan';
  const shell = document.querySelector('#image-lightbox .lightbox-shell');
  const planTab = document.getElementById('lightbox-tab-plan');
  const liveTab = document.getElementById('lightbox-tab-live');
  const stage = document.getElementById('lightbox-stage');
  const livePane = document.getElementById('lightbox-live-pane');
  const img = document.getElementById('lightbox-img');
  const empty = document.getElementById('lightbox-empty-seat');
  const cap = document.getElementById('lightbox-caption');
  if (shell) shell.classList.toggle('mode-live', live);
  if (planTab) {
    planTab.classList.toggle('is-active', !live);
    planTab.setAttribute('aria-selected', String(!live));
  }
  if (liveTab) {
    liveTab.classList.toggle('is-active', live);
    liveTab.setAttribute('aria-selected', String(live));
  }
  if (stage) stage.style.display = live ? 'none' : '';
  if (livePane) livePane.classList.toggle('hidden', !live);
  if (img) img.classList.toggle('hidden', !seatViewerState.hasSeat);
  if (empty) empty.classList.toggle('hidden', seatViewerState.hasSeat);
  if (cap) cap.textContent = live ? '3D 视野 Live' : (seatViewerState.caption || '座位图');
}

function copySeatViewerVenue() {
  const venue = seatViewerState.venue || '';
  if (!venue) {
    if (typeof showGlobalToast === 'function') showGlobalToast('这场暂未填写场馆名');
    return;
  }
  const done = () => { if (typeof showGlobalToast === 'function') showGlobalToast(`已复制场馆名：${venue}`); };
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(venue).then(done).catch(() => fallbackCopySeatVenue(venue, done));
  } else {
    fallbackCopySeatVenue(venue, done);
  }
}

function fallbackCopySeatVenue(venue, done) {
  const ta = document.createElement('textarea');
  ta.value = venue;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  try { document.execCommand('copy'); done(); } catch (e) { if (typeof showGlobalToast === 'function') showGlobalToast('复制失败，请长按场馆名手动复制'); }
  document.body.removeChild(ta);
}

function openSeatViewerLive() {
  const url = seatViewerState.liveUrl || 'https://shijiao.xingpaste.com/';
  const venue = seatViewerState.venue || '';
  closeLightbox();
  if (typeof requestExternalToolJump === 'function') {
    requestExternalToolJump(url, '视野 live（非官方座位视野工具站）', venue, null);
  } else {
    window.open(url, '_blank', 'noopener');
  }
}

if (!window.__lightboxEscapeBound) {
  window.__lightboxEscapeBound = true;
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    const box = document.getElementById('image-lightbox');
    if (box && !box.classList.contains('hidden')) closeLightbox();
  });
}

// ================= 灯箱多图画廊（音乐节时间表多张切换） =================
let lightboxGallery = { list: [], idx: 0, base: '' };
let lightboxKeepGallery = false;

function updateLightboxGalleryNav() {
  const nav = document.getElementById('lightbox-gallery-nav');
  if (!nav) return;
  const multi = lightboxGallery.list.length > 1;
  nav.classList.toggle('hidden', !multi);
  const counter = document.getElementById('lightbox-gallery-counter');
  if (counter) counter.textContent = `${lightboxGallery.idx + 1} / ${lightboxGallery.list.length}`;
  const cap = document.getElementById('lightbox-caption');
  if (cap && lightboxGallery.list.length) {
    cap.textContent = `${lightboxGallery.base}${multi ? ` #${lightboxGallery.idx + 1}` : ''}`;
  }
}

function stepLightboxGallery(step) {
  const total = lightboxGallery.list.length;
  if (total <= 1) return;
  lightboxGallery.idx = (lightboxGallery.idx + step + total) % total;
  const img = document.getElementById('lightbox-img');
  if (img) {
    img.classList.remove('is-original');
    img.style.transform = 'none';
    img.src = lightboxGallery.list[lightboxGallery.idx];
  }
  lightboxState.scale = 1;
  lightboxState.x = 0;
  lightboxState.y = 0;
  applyLightboxTransform();
  updateLightboxGalleryNav();
}

function openLightboxGallery(list, startIdx = 0, captionBase = '') {
  const imgs = (Array.isArray(list) ? list : []).filter(Boolean);
  if (!imgs.length) return;
  lightboxGallery = {
    list: imgs,
    idx: Math.min(Math.max(startIdx, 0), imgs.length - 1),
    base: captionBase
  };
  lightboxKeepGallery = true;
  openLightbox(imgs[lightboxGallery.idx], captionBase);
  lightboxKeepGallery = false;
  updateLightboxGalleryNav();
}

window.openLightboxGallery = openLightboxGallery;
window.stepLightboxGallery = stepLightboxGallery;

window.openLightbox = openLightbox;
window.resetLightboxZoom = resetLightboxZoom;
window.openLightboxInNewTab = openLightboxInNewTab;

// ================= AI Key 状态（暂无对应 UI，先提供空实现避免启动报错） =================
function updateAiKeyStatusUI() {
  const badge = document.getElementById('ai-key-status');
  if (!badge) return;
  const key = localStorage.getItem(GEMINI_KEY_STORAGE);
  badge.textContent = key ? 'AI 已配置' : '未配置';
}
// 演出全量数据（含 base64 海报）响应体较大，网络抖动时可能超时或被截断。
// 失败时自动重试一次，避免偶发失败直接导致整页演出为空。
// 演出状态：scheduled 正常举行 / canceled 已取消 / postponed 已延期 / rescheduled 已改期；缺省一律视为正常
const SHOW_LIFECYCLE_STATUS = {
  SCHEDULED: 'scheduled',
  CANCELED: 'canceled',
  POSTPONED: 'postponed',
  RESCHEDULED: 'rescheduled'
};

function normalizeShowLifecycleStatus(value) {
  const v = String(value == null ? '' : value).trim().toLowerCase();
  if (v.includes('cancel') || v.includes('取消')) return SHOW_LIFECYCLE_STATUS.CANCELED;
  if (v.includes('reschedul') || v.includes('改期') || v.includes('延期调整')) return SHOW_LIFECYCLE_STATUS.RESCHEDULED;
  if (v.includes('postpon') || v.includes('延期')) return SHOW_LIFECYCLE_STATUS.POSTPONED;
  return SHOW_LIFECYCLE_STATUS.SCHEDULED;
}

// 兼容云端旧字段、批量标签与本地缓存里的 status / ticket_status / tag(s)
function showLifecycleStatusOf(show) {
  if (!show) return SHOW_LIFECYCLE_STATUS.SCHEDULED;
  const keys = ['status', 'show_status', 'showStatus', 'ticket_status', 'ticketStatus', 'state', 'event_status', 'eventStatus', 'cancel_status', 'cancelStatus', 'is_cancelled', 'isCancelled', 'cancelled', 'lifecycle_status', 'lifecycleStatus', 'tag', 'tags'];
  for (const key of keys) {
    const value = show[key];
    if (value == null || value === '') continue;
    if (typeof value === 'boolean' && /cancel/i.test(key)) {
      if (value) return SHOW_LIFECYCLE_STATUS.CANCELED;
      continue;
    }
    const raw = Array.isArray(value) ? value.join('|') : value;
    const status = normalizeShowLifecycleStatus(raw);
    if (status !== SHOW_LIFECYCLE_STATUS.SCHEDULED) return status;
  }
  return SHOW_LIFECYCLE_STATUS.SCHEDULED;
}

// 编辑弹窗真实字段：#adm-show-status -> tickets.status / platform JSON status，存值为 canceled
function isTourCancelled(item) {
  if (!item) return false;
  if (showLifecycleStatusOf(item) === SHOW_LIFECYCLE_STATUS.CANCELED) return true;
  const noteText = ['remark', 'remarks', 'note', 'notes', 'statusNote', 'status_note', 'cancelNote', 'cancel_note', 'rescheduleNote', 'reschedule_note']
    .map(key => item[key]).filter(Boolean).join(' ');
  if (/(?:已取消|演出取消|取消演出|本场取消|取消举办|因故取消|取消$)/.test(noteText)) return true;
  try {
    const clone = Object.assign({}, item);
    ['posterUrl', 'poster_url', 'poster', 'cover', 'image', 'originalPosterUrl', 'original_poster_url',
      'platform', 'scheduleImgs', 'viewImgs', 'posterVersions', 'archivePosters', 'mergedRecords',
      'remark', 'remarks', 'note', 'notes', 'rescheduleNote', 'reschedule_note'].forEach(key => delete clone[key]);
    const text = JSON.stringify(clone).toLowerCase();
    return text.includes('cancel') || text.includes('取消');
  } catch (e) {
    return false;
  }
}
window.isTourCancelled = isTourCancelled;

function isShowCanceled(show) {
  return isTourCancelled(show);
}

function isShowPostponed(show) {
  return showLifecycleStatusOf(show) === SHOW_LIFECYCLE_STATUS.POSTPONED;
}

// 改期备注 / 原定日期：管理员可在编辑台录入，云端存于 status=rescheduled + platform.reschedule_note
function getShowRescheduleNote(show) {
  if (!show) return '';
  const raw = show.rescheduleNote || show.reschedule_note || show.reschedule_history_note || '';
  return String(raw).replace(/[<>]/g, '').trim();
}

function isShowRescheduled(show) {
  if (!show) return false;
  if (showLifecycleStatusOf(show) === SHOW_LIFECYCLE_STATUS.RESCHEDULED) return true;
  const note = getShowRescheduleNote(show);
  return Boolean(note && /原定|改期|延期调整/.test(note));
}
window.getShowRescheduleNote = getShowRescheduleNote;

function getShowCancelNote(show) {
  if (!show) return '';
  const note = show.statusNote || show.status_note || show.cancelNote || show.cancel_note || show.cancellationReason
    || show.remark || show.note || getShowRescheduleNote(show) || '';
  return String(note).replace(/<[^>]*>/g, '').replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
}
window.getShowCancelNote = getShowCancelNote;

// 改期说明单行文本：原定 / 改期后日期 + 说明，用于胶囊 tooltip 与海报弹窗条幅
function buildRescheduleInfoText(show) {
  if (!show || typeof isShowRescheduled !== 'function' || !isShowRescheduled(show)) return '';
  const note = typeof getShowRescheduleNote === 'function' ? getShowRescheduleNote(show) : '';
  const finalDate = String(show.date || show.show_date || '').trim();
  const parts = [];
  if (note) parts.push(/^原定/.test(note) ? note : `原定说明：${note}`);
  if (finalDate) parts.push(`改期后：${finalDate}`);
  return parts.join(' → ');
}
window.buildRescheduleInfoText = buildRescheduleInfoText;

// 改期胶囊：电脑端悬停 / 手机端点击均可查看完整内容
(function setupRescheduleTip() {
  if (typeof document === 'undefined') return;
  let tip = null;
  const ensureTip = () => {
    if (tip) return tip;
    tip = document.createElement('div');
    tip.id = 'reschedule-tip';
    tip.className = 'reschedule-tip hidden';
    document.body.appendChild(tip);
    return tip;
  };
  const hide = () => { if (tip) tip.classList.add('hidden'); };
  const show = el => {
    const text = String(el && (el.getAttribute('data-reschedule-text') || el.getAttribute('title')) || '').trim();
    if (!text) return;
    const node = ensureTip();
    node.textContent = text;
    node.classList.remove('hidden');
    const rect = el.getBoundingClientRect();
    const width = Math.min(320, Math.max(180, window.innerWidth - 32));
    node.style.maxWidth = `${width}px`;
    const left = Math.min(Math.max(12, rect.left + rect.width / 2 - width / 2), window.innerWidth - width - 12);
    node.style.left = `${left}px`;
    const below = rect.bottom + 8;
    node.style.top = `${below + 8 > window.innerHeight ? Math.max(12, rect.top - 8 - node.offsetHeight) : below}px`;
  };
  const track = el => {
    if (!el || !el.closest) return;
    const pill = el.closest('.tour-reschedule-pill, .tour-reschedule-origin-pill');
    if (!pill) return;
    pill.__tipText = String(pill.getAttribute('title') || '').trim();
    if (pill.__tipText) pill.setAttribute('data-reschedule-text', pill.__tipText);
  };
  document.addEventListener('pointerover', e => { const p = e.target.closest && e.target.closest('.tour-reschedule-pill, .tour-reschedule-origin-pill'); if (p) { track(p); show(p); } });
  document.addEventListener('pointerout', e => { const p = e.target.closest && e.target.closest('.tour-reschedule-pill, .tour-reschedule-origin-pill'); if (p) hide(); });
  document.addEventListener('click', e => {
    const p = e.target.closest && e.target.closest('.tour-reschedule-pill, .tour-reschedule-origin-pill');
    if (!p) { hide(); return; }
    e.stopPropagation();
    track(p);
    if (p.getAttribute('data-tip-open') === '1') { p.setAttribute('data-tip-open', '0'); hide(); return; }
    p.setAttribute('data-tip-open', '1');
    show(p);
  });
  window.addEventListener('scroll', hide, { passive: true });
  window.addEventListener('resize', hide);
})();
// 标题兜底：历史数据 title 只写了城市时，用巡演主题拼成「主题 · 城市站」
function looksLikeBareCityTitle(title, city) {
  const t = String(title || '').trim();
  const c = String(city || '').trim();
  if (!t || !c) return false;
  const norm = value => String(value || '').replace(/站$/g, '').replace(/[·・\s]/g, '');
  return norm(t) === norm(c);
}

function composeShowDisplayTitle(show, fallbackTitle) {
  const raw = String(fallbackTitle || (show && (show.title || show.city)) || '').trim();
  if (!show) return raw;
  const theme = String(show.theme || show.tour_name || show.tourName || '').trim();
  const city = String(show.city || '').trim();
  if (!theme || !city) return raw;
  if (/·|・/.test(raw)) return raw;
  if (!looksLikeBareCityTitle(raw || city, city)) return raw;
  const cityStop = /站$/.test(city) ? city : `${city}站`;
  return `${theme} · ${cityStop}`;
}
// 清洗分站后缀：`天津站（惊喜加场） 站` → `天津站（惊喜加场）`，`天津站站` → `天津站`
function cleanShowStationSuffix(title) {
  let raw = String(title || '').trim();
  if (!raw) return raw;
  raw = raw.replace(/(站(?:\s*[（(][^）)]*[）)])?)\s+站\s*$/, '$1');
  raw = raw.replace(/(站(?:\s*[（(][^）)]*[）)])?)站+\s*$/, '$1');
  return raw.trim();
}

// 城市是否已自带「站」字（含 `天津站（惊喜加场）` 这类分站说明）
function cityWithStation(city) {
  const name = String(city || '').trim();
  if (!name) return '';
  return /站/.test(name) ? name : `${name}站`;
}

// 清洗误存的重复主题前缀：`A · A · 城市站` → `A · 城市站`
function dedupeShowTitle(title, theme) {
  let raw = cleanShowStationSuffix(String(title || '').replace(/\s+/g, ' ').trim());
  if (!raw) return raw;
  const themeName = String(theme || '').trim();
  const escapeRe = value => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (themeName) {
    const t = escapeRe(themeName);
    raw = raw.replace(new RegExp(`^(?:${t})\\s*[·・]\\s*(?:${t})\\s*[·・]\\s*`, 'i'), `${themeName} · `);
  }
  raw = raw.replace(/^([^·・]{1,24}?)\s*[·・]\s*\1\s*[·・]\s*/, '$1 · ');
  return raw.trim();
}

// 统一标题格式：老记录 title 只写了城市时，用巡演主题拼成「主题 · 城市站」
function formatShowTitle(show, fallbackTitle) {
  if (!show) return String(fallbackTitle || '').trim();
  const theme = String(show.theme || show.tour_name || show.tourName || '').trim();
  const city = String(show.city || '').trim();
  let raw = cleanShowStationSuffix(String(fallbackTitle || show.title || city || '').trim());
  if (!theme || !city) return dedupeShowTitle(raw, theme);
  // 主题含连字符时完整保留；仅用首段做「被截断标题」识别，绝不用它替换主题
  const themePrefix = theme.split(/\s*[-–—]\s*/)[0].trim();
  if (themePrefix && themePrefix !== theme && raw && !raw.includes(theme) && raw.startsWith(themePrefix)) {
    raw = theme + raw.slice(themePrefix.length);
  }
  raw = dedupeShowTitle(raw, theme);
  if (raw.includes(theme)) return raw;
  if (/[·・]/.test(raw)) return raw;
  const norm = value => String(value || '').replace(/站$/g, '').replace(/[\s·・]/g, '');
  if (raw && norm(raw) !== norm(city)) return raw;
  return `${theme} · ${cityWithStation(city)}`;
}
window.cleanShowStationSuffix = cleanShowStationSuffix;
window.cityWithStation = cityWithStation;
window.dedupeShowTitle = dedupeShowTitle;
window.formatShowTitle = formatShowTitle;
window.composeShowDisplayTitle = formatShowTitle;

window.isShowRescheduled = isShowRescheduled;

// 优先读取行级 status / ticket_status / tags，再回退到 platform 内的 meta.status
function resolveRowLifecycleStatus(row, meta) {
  const fromRow = showLifecycleStatusOf({
    status: row && row.status,
    show_status: row && row.show_status,
    ticket_status: row && row.ticket_status,
    state: row && row.state,
    event_status: row && row.event_status,
    cancel_status: row && row.cancel_status,
    is_cancelled: row && row.is_cancelled,
    cancelled: row && row.cancelled,
    tag: row && row.tag,
    tags: row && row.tags
  });
  if (fromRow !== SHOW_LIFECYCLE_STATUS.SCHEDULED) return fromRow;
  return normalizeShowLifecycleStatus(meta && meta.status);
}

// ================= 演出分类归一：演唱会 / 音乐节 / 周年派对 / 见面会 / 晚会歌会其他 =================
// 历史 tour / concert 统一使用 tour 键，避免迁移数据或丢失场次。
const SHOW_CATEGORY_META = {
  tour: { key: 'tour', label: '演唱会', icon: '🎤' },
  festival: { key: 'festival', label: '音乐节', icon: '🎪' },
  anniversary: { key: 'anniversary', label: '周年派对', icon: '🎂' },
  fanmeeting: { key: 'fanmeeting', label: '见面会', icon: '🤝' },
  other: { key: 'other', label: '晚会/歌会/其他', icon: '✨' },
  activity: { key: 'activity', label: '活动/盛典', icon: '🏆' }
};
const SHOW_CATEGORY_ORDER = ['tour', 'festival', 'anniversary', 'fanmeeting', 'other', 'activity'];
const SHOW_CATEGORY_ALIASES = {
  tour: 'tour', '巡演': 'tour', '巡回': 'tour', '巡回演唱会': 'tour', tour_show: 'tour',
  concert: 'tour', '演唱会': 'tour',
  festival: 'festival', '音乐节': 'festival', '嘉年华': 'festival', carnival: 'festival',
  anniversary: 'anniversary', '周年': 'anniversary', '周年派对': 'anniversary', '周年庆': 'anniversary',
  '派对': 'anniversary', '生日会': 'anniversary', party: 'anniversary', birthday: 'anniversary',
  fanmeeting: 'fanmeeting', fan_meeting: 'fanmeeting', fansign: 'fanmeeting', '见面会': 'fanmeeting', '签售会': 'fanmeeting',
  other: 'other', '其他': 'other', '其他演出': 'other', '晚会/歌会/其他': 'other', '晚会': 'other', '歌会': 'other', gala: 'other',
  activity: 'activity', '活动/盛典': 'activity', '活动': 'activity', '盛典': 'activity'
};

// 仅按文案推断分类：识别不到返回 ''（交给调用方决定默认值）
// 收紧规则：「周年派对」只认「周年 / anniversary」；CHILL PARTY、万能狂欢派对、巡回、演唱会
// 只要不含「周年」一律归巡演，避免把普通派对场误判成周年场。
function detectShowCategoryFromText(text) {
  const probe = String(text == null ? '' : text);
  if (!probe.trim()) return '';
  if (/音乐节|音乐季|嘉年华|音乐盛典|狂欢节|music\s*fest(?:ival)?|festival/i.test(probe)) return 'festival';
  // 「极尽声色」是 ONER 巡演专题，历史上被写进过各种字段，统一归为巡演
  if (/极尽声色/.test(probe)) return 'tour';
  if (/周年|anniversary/i.test(probe)) return 'anniversary';
  if (/晚会|歌会|gala/i.test(probe)) return 'other';
  if (/盛典|颁奖|发布会|天然大会|品牌活动/i.test(probe)) return 'activity';
  if (/巡演|巡回|演唱会|concert|tour|派对|party|狂欢|chill/i.test(probe)) return 'tour';
  if (/见面会|签售|fan\s*meeting|fansign/i.test(probe)) return 'fanmeeting';
  return '';
}

// 分类归一：显式分类优先；显式写着默认的 tour 但标题明确是派对 / 见面会时以标题为准
function normalizeShowCategory(raw, fallbackText) {
  const text = String(raw == null ? '' : raw).trim();
  const key = SHOW_CATEGORY_ALIASES[text] || SHOW_CATEGORY_ALIASES[text.toLowerCase()] || '';
  const detected = detectShowCategoryFromText(fallbackText);
  const label = String(fallbackText == null ? '' : fallbackText);
  if (!key) return detected || 'tour';
  // 非标准枚举（脏数据）不参与判断，直接按标题识别结果归类
  if (!SHOW_CATEGORY_META[key]) return detected || 'tour';
  if (/极尽声色/.test(label)) return 'tour';
  // 历史误判纠正：标着「周年派对」但标题只是 CHILL PARTY / 万能狂欢派对 / 巡回 / 演唱会（无「周年」）→ 回巡演
  if (key === 'anniversary' && !/周年|anniversary/i.test(label)
    && /派对|party|狂欢|chill|巡演|巡回|演唱会|concert|tour/i.test(label)) return 'tour';
  if (key === 'tour' && detected && detected !== 'tour') return detected;
  return key;
}

function getShowCategoryKey(item) {
  if (!item) return 'tour';
  const raw = item.category || item.subType || item.type || '';
  const label = [item.title, item.city, item.theme, item.seriesKey, item.venue].filter(Boolean).join(' ');
  return normalizeShowCategory(raw, label);
}

function getShowCategoryMeta(key) {
  return SHOW_CATEGORY_META[normalizeShowCategory(key)] || SHOW_CATEGORY_META.other;
}

window.SHOW_CATEGORY_META = SHOW_CATEGORY_META;
window.SHOW_CATEGORY_ORDER = SHOW_CATEGORY_ORDER;
window.detectShowCategoryFromText = detectShowCategoryFromText;
window.normalizeShowCategory = normalizeShowCategory;
window.getShowCategoryKey = getShowCategoryKey;
window.getShowCategoryMeta = getShowCategoryMeta;

// ================= 演出标题纠错：「极尽声色」系列错别字与命名统一 =================
// OCR / 手工录入常把「极尽声色」写成「极致声色」，且只写「极致声色 · 北京站」而漏掉巡演全名，
// 导致同一巡演在北京站被拆成独立专题。这里集中做错字替换 + 站次标题补全，读写两端共用。
const SHOW_TITLE_TYPO_RULES = [
  { from: /极致声色/g, to: '极尽声色' },
  { from: /极至声色/g, to: '极尽声色' },
  { from: /极尽生色/g, to: '极尽声色' }
];
const JIJIN_TOUR_SERIES_NAME = '「极尽声色」巡回演唱会';

// 只做错别字替换，不改动其它文案，可安全用于任意字段
function fixShowTitleTypos(value) {
  let text = String(value == null ? '' : value);
  if (!text) return '';
  SHOW_TITLE_TYPO_RULES.forEach(rule => { text = text.replace(rule.from, rule.to); });
  return text;
}

// 站次标题补全：极尽声色 · 北京站 / 极尽声色北京站 / 「极尽声色」北京站
//              → 「极尽声色」巡回演唱会·北京站（已带「巡回演唱会」的标题原样保留，保证幂等）
function normalizeTourSeriesTitle(value) {
  let text = fixShowTitleTypos(value).trim();
  if (!text || !/极尽声色/.test(text)) return text;
  // 「· · 北京站」这类重复分隔符（历史批量修复脚本残留）收敛成单个「·」
  text = text.replace(/[·・]\s*[·・]+/g, '·').replace(/·\s+/g, '·').replace(/\s+站$/, '站');
  if (/巡回演唱会/.test(text)) return text;
  const m = text.match(/^(ONER\s*)?[「《]?\s*极尽声色\s*[」》]?\s*[·・\-—]?\s*([\u4e00-\u9fa5]{2,7})\s*站$/);
  if (!m) return text;
  const city = m[2].replace(/[市站]$/g, '');
  return `${m[1] || ''}${JIJIN_TOUR_SERIES_NAME}·${city}站`;
}

// 专题（theme）归一：只写系列名时补成标准巡演名，与其它站次 theme 保持一致
function normalizeTourSeriesTheme(value) {
  const text = fixShowTitleTypos(value).trim();
  if (!text || !/极尽声色/.test(text)) return text;
  if (/巡回演唱会/.test(text)) return text;
  if (/^[「《]?\s*极尽声色\s*[」》]?$/.test(text)) return JIJIN_TOUR_SERIES_NAME;
  return text;
}

// 判断一段文案里是否残留「极尽声色」系列错别字（供自愈任务筛选待修复记录）
function hasShowSeriesTitleTypo(value) {
  const raw = String(value == null ? '' : value);
  if (!raw) return false;
  return fixShowTitleTypos(raw) !== raw;
}

// 管道格式标题（artist|city|venue|date|slot 或 ARCHIVE|artist|title|date）逐段纠错
function normalizeShowRowTitleText(value) {
  const text = String(value == null ? '' : value);
  if (!text) return '';
  const isArchive = text.startsWith('ARCHIVE|');
  const parts = text.split('|');
  const titleIndex = isArchive ? 2 : 1;
  if (parts.length > titleIndex) parts[titleIndex] = normalizeTourSeriesTitle(parts[titleIndex]);
  return parts.join('|');
}

window.fixShowTitleTypos = fixShowTitleTypos;
window.normalizeTourSeriesTitle = normalizeTourSeriesTitle;
window.normalizeTourSeriesTheme = normalizeTourSeriesTheme;
window.hasShowSeriesTitleTypo = hasShowSeriesTitleTypo;
window.normalizeShowRowTitleText = normalizeShowRowTitleText;

// platform 字段里的 meta 同样纠正 theme / city / series_name，保证云端与本地一致
function normalizeShowRowPlatformText(value) {
  const raw = String(value == null ? '' : value);
  if (!raw || !/声色/.test(raw)) return raw;
  const prefix = raw.startsWith('ARCHIVE:') ? 'ARCHIVE:' : (raw.startsWith('META:') ? 'META:' : '');
  const jsonText = prefix ? raw.slice(prefix.length) : raw;
  try {
    const meta = JSON.parse(jsonText);
    if (!meta || typeof meta !== 'object') return raw;
    let changed = false;
    if (typeof meta.theme === 'string' && meta.theme) {
      const next = normalizeTourSeriesTheme(meta.theme);
      if (next !== meta.theme) { meta.theme = next; changed = true; }
    }
    if (typeof meta.city === 'string' && meta.city) {
      const next = normalizeTourSeriesTitle(meta.city);
      if (next !== meta.city) { meta.city = next; changed = true; }
    }
    if (typeof meta.series_name === 'string' && meta.series_name) {
      const next = normalizeTourSeriesTheme(meta.series_name);
      if (next !== meta.series_name) { meta.series_name = next; changed = true; }
    }
    return changed ? `${prefix}${JSON.stringify(meta)}` : raw;
  } catch (e) {
    return raw;
  }
}

// 本地缓存自愈：把 localStorage 里缓存的旧标题 / 旧 meta 就地纠正（只改文案，不动字段结构）
function repairStoredTourTitleCache() {
  let changedRows = 0;
  const fixRow = row => {
    if (!row || typeof row !== 'object') return row;
    const nextTitle = normalizeShowRowTitleText(row.title);
    const nextPlatform = normalizeShowRowPlatformText(row.platform);
    if (nextTitle === row.title && nextPlatform === row.platform) return row;
    changedRows += 1;
    return { ...row, title: nextTitle, platform: nextPlatform };
  };
  const fixRows = rows => (Array.isArray(rows) ? rows.map(fixRow) : rows);
  try {
    if (typeof publicDataCacheRead === 'function' && typeof publicDataCacheWrite === 'function') {
      const lite = publicDataCacheRead('tour:lite');
      if (Array.isArray(lite)) {
        const next = fixRows(lite);
        if (next.some((row, i) => row !== lite[i])) publicDataCacheWrite('tour:lite', next);
      }
      const full = publicDataCacheRead('tour:full');
      if (Array.isArray(full)) {
        const next = fixRows(full);
        if (next.some((row, i) => row !== full[i])) publicDataCacheWrite('tour:full', next);
      }
    }
    const rawLite = JSON.parse(localStorage.getItem(LITE_ROWS_CACHE_KEY) || 'null');
    if (Array.isArray(rawLite)) {
      const next = fixRows(rawLite);
      if (next.some((row, i) => row !== rawLite[i])) localStorage.setItem(LITE_ROWS_CACHE_KEY, JSON.stringify(next));
    }
    const snapshot = JSON.parse(localStorage.getItem(OFFLINE_TOUR_SNAPSHOT_KEY) || 'null');
    if (snapshot && Array.isArray(snapshot.rows)) {
      const nextRows = fixRows(snapshot.rows);
      if (nextRows.some((row, i) => row !== snapshot.rows[i])) {
        localStorage.setItem(OFFLINE_TOUR_SNAPSHOT_KEY, JSON.stringify({ ...snapshot, rows: nextRows }));
      }
    }
  } catch (e) { /* 缓存配额 / 解析异常不影响页面 */ }
  return changedRows;
}

// ================= 已知场次紧急数据修复：北京「极尽声色」12-05 / 12-06 =================
// 线上历史行曾出现 title/city 被写成完整巡演名、槽位为空、场馆与票价缺失等问题。
// 这里只针对该巡演的北京两场做幂等补全，不触碰其它演出，避免误改真实数据。
const JIJIN_BEIJING_SHOW_DATES = {
  '2026-12-05': 'https://xtgkepaqikpvmpkoxsa.supabase.co/storage/v1/object/public/posters/shows/2026-12-05/1796056627428-bfsydz.jpg',
  '2026-12-06': 'https://xtgkepaqikpvmpkoxsa.supabase.co/storage/v1/object/public/posters/shows/2026-12-06/1796056630671-ugmz6i.jpg'
};
const JIJIN_BEIJING_VENUE = '华熙生物·润百颜ECM中心';
const JIJIN_BEIJING_PRICES = '380/580/780/980/1180/1380';
function repairKnownJijinBeijingShow(item) {
  if (!item) return item;
  const date = String(item.showDate || item.show_date || item.date || '').slice(0, 10);
  if (!JIJIN_BEIJING_SHOW_DATES[date]) return item;
  const probe = `${item.title || ''} ${item.theme || ''} ${item.city || ''}`;
  if (!/极尽声色|极致声色|极至声色|极尽生色/.test(probe)) return item;
  item.title = '「极尽声色」巡回演唱会·北京站';
  item.city = '北京';
  item.venue = JIJIN_BEIJING_VENUE;
  // 座位图安全兜底：这两场云端一直有座位图，按钮必须常驻（点击时按 cloudId 实时拉取）
  item.hasSeatMap = true;
  if (!String(item.prices || '').trim()) item.prices = JIJIN_BEIJING_PRICES;
  const poster = String(item.posterUrl || item.poster_url || '').trim();
  if (!poster) item.posterUrl = JIJIN_BEIJING_SHOW_DATES[date];
  return item;
}
window.repairKnownJijinBeijingShow = repairKnownJijinBeijingShow;

const BEIJING_MELT_SEASON_PERKS = {
  period: '即日起 — 2026年12月7日',
  note: '凭 ONER「极尽声色」演唱会北京站购票信息，前往 melt season 北京任意线下门店可享「万能人」专属香氛福利：',
  rules: [
    '一重礼遇（9折）：购买任意正装香水享 9 折优惠',
    '二重礼遇（加 99 元）：任意消费加 99 元换购原价 340 元香氛随行礼一套（内含护手霜 + 香水随行装 8ml）',
    '参与门店：北京隆福寺店、北京三里屯店',
    '说明：详情咨询门店店员，一个 ID 限参与活动一次'
  ],
  source: 'melt season（小红书）'
};

const KNOWN_SHOW_PERKS_BY_ID = {
  '35': {
    period: '2026年12月25日—12月27日',
    note: '凭本场演唱会票根，可享合肥十大收费景区免大门票，合作酒店入住立减50元。',
    rules: [
      '核验：现场出示本人演唱会电子票（完整订单界面）+ 本人有效身份证，人、证、票信息一致。',
      '单人单张票根，单个景区仅免大门票一次（合肥野生动物园入园 9:00–16:00）。',
      '同一张票根可分时段、分天数打卡全部十大景区。',
      '仅免景区大门票，不含园内二次消费、游乐项目及其他经营性收费。',
      '酒店：以当日同房型网络平台价为基准，电话预约、线下支付立减50元，入住时同样核验票根与身份证。'
    ],
    spots: ['合肥野生动物园', '合肥植物园', '紫微洞景区', '银屏山景区', '冶父山国家森林公园', '祥源花世界', '中国（合肥）非物质文化遗产园', '刘园·古徽州文化园', '合肥融创乐园', '天鸣花海景区'],
    hotels: [
      { district: '瑶海区', name: '合肥古井假日酒店', star: '五星', address: '长江东路1104号' },
      { district: '瑶海区', name: '合肥合惠酒店有限公司合肥海汇丽呈酒店', star: '四星', address: '明光路6号' },
      { district: '庐阳区', name: '安徽黄山大厦酒店投资发展有限公司黄山大厦城市酒店', star: '四星', address: '长江中路111号' },
      { district: '庐阳区', name: '合肥栢景假日酒店', star: '四星', address: '濉溪路118号' },
      { district: '蜀山区', name: '合肥泓瑞金陵大酒店', star: '五星', address: '祁门路1799号' },
      { district: '蜀山区', name: '天鹅湖大酒店', star: '五星', address: '东流路888号' },
      { district: '蜀山区', name: '安徽饭店', star: '四星', address: '梅山路18号' },
      { district: '包河区', name: '合肥威斯丁酒店', star: '五星', address: '马鞍山路150号' },
      { district: '包河区', name: '合肥辰茂和平酒店有限公司', star: '四星', address: '徽州大道239号' },
      { district: '包河区', name: '安徽金环大酒店有限公司', star: '四星', address: '屯溪路528号' },
      { district: '包河区', name: '安徽省皖能大厦有限责任公司', star: '四星', address: '马鞍山路99号' },
      { district: '经开区', name: '磬苑宾馆', star: '三星', address: '九龙路以东、汤口路北' },
      { district: '经开区', name: '合肥经开星达城逸扉酒店', star: '四星', address: '丹霞路2668号' },
      { district: '高新区', name: '合肥两淮天鹅湖大酒店有限公司', star: '五星', address: '科学大道6号' },
      { district: '高新区', name: '合肥恒悦国际外商俱乐部酒店', star: '五星', address: '科学大道83号' }
    ],
    source: '合肥文旅'
  },
  '132': BEIJING_MELT_SEASON_PERKS,
  '133': BEIJING_MELT_SEASON_PERKS
};

function repairKnownShowPerks(item) {
  if (!item || (item.perks && typeof item.perks === 'object')) return item;
  const cid = String(item.cloudId || item.id || '').trim();
  if (cid && KNOWN_SHOW_PERKS_BY_ID[cid]) {
    item.perks = KNOWN_SHOW_PERKS_BY_ID[cid];
    return item;
  }
  const date = String(item.showDate || item.show_date || item.date || '').slice(0, 10);
  const probe = `${item.title || ''} ${item.city || ''} ${item.venue || ''}`;
  if (date === '2026-12-26' && probe.indexOf('合肥') >= 0) {
    item.perks = KNOWN_SHOW_PERKS_BY_ID['35'];
  } else if ((date === '2026-12-05' || date === '2026-12-06') && probe.indexOf('北京') >= 0) {
    item.perks = BEIJING_MELT_SEASON_PERKS;
  }
  return item;
}
window.repairKnownShowPerks = repairKnownShowPerks;

window.normalizeShowRowPlatformText = normalizeShowRowPlatformText;
window.repairStoredTourTitleCache = repairStoredTourTitleCache;

// 将 Supabase 行解析为站点状态：轻量首屏与完整数据共用同一套解析，避免字段漂移
// 线上 /sb 反代：把 Supabase 公开存储的绝对地址改写成同源路径（本地预览与直连时原样返回）
function onerProxyMediaUrl(url) {
  const s = String(url == null ? '' : url);
  if (!s) return s;
  let proxied = false;
  try {
    proxied = typeof OnerSupabaseConfig !== 'undefined'
      && typeof OnerSupabaseConfig.usesProxy === 'function'
      && OnerSupabaseConfig.usesProxy();
  } catch (e) { proxied = false; }
  if (!proxied) return s;
  return s.replace(/https?:\/\/[a-z0-9]+\.supabase\.co\/storage\/v1\/object\/public\//gi, '/sb/storage/v1/object/public/');
}
window.onerProxyMediaUrl = onerProxyMediaUrl;

function buildTourStateFromRows(list) {
    const tickets = [];
    const archives = [];

    for (const row of list) {
      const rawTitle = row.title || '';
      // 线上走 /sb 反代时，把 META 里的 Supabase 存储绝对地址改写成同源路径，才能吃到边缘缓存
      const rawPlat = onerProxyMediaUrl(row.platform || '');

      // 历史隐藏标记行（HIDDEN|...）绝不当成真实演出解析
      if (rawTitle.startsWith('HIDDEN|') || rawTitle.includes('HIDDEN|')) continue;

      // 单条脏数据不能让整页演出消失：逐行隔离解析异常。
      try {
        if (rawTitle.startsWith('ARCHIVE|')) {
          const parts = rawTitle.split('|');
          let artist = parts[1] || 'ONER';
          // 标题错字（极致声色）与站次简称在此统一纠正，保证同一巡演归入同一专题
          let title = normalizeTourSeriesTitle(parts[2] || '往日场次');

          // 统一修正「极尽声色」巡演艺人标签为 ONER
          if (title.includes('极尽声色')) artist = 'ONER';
          let meta = {};
          // 历史 ARCHIVE 标题也可能误带 META: 前缀，两种前缀都必须解析，否则海报 / 场馆 / 票价会整条丢失。
          if (rawPlat.startsWith('ARCHIVE:')) {
            try { meta = JSON.parse(rawPlat.slice(8)); } catch (e) { meta = {}; }
          } else if (rawPlat.startsWith('META:')) {
            try { meta = JSON.parse(rawPlat.slice(5)); } catch (e) { meta = {}; }
          } else if (rawPlat.trim().startsWith('{')) {
            try { meta = JSON.parse(rawPlat); } catch (e) { meta = {}; }
          }
          // 日期规范化：date 只留 YYYY-MM-DD，连开结束日放 endDate（兼容历史上写进 title 的范围文案）
          const archiveDateInfo = normalizeShowDateFields(parts[3] || (row.ticket_time || '').slice(0, 10), meta.endDate || meta.end_date);
          const showDate = archiveDateInfo.date || String(parts[3] || '').trim();
          title = normalizeMirrorTour2022Title(title, showDate.slice(0, 4) || String(row.ticket_time || '').slice(0, 4));
          // 同一天可能有多场（如连开两天），需要保留具体开场时间用于时间线排序。
          const showTimeMatch = String(row.ticket_time || '').match(/[T ](\d{1,2}):(\d{2})/);
          const metaHasShowTime = Object.prototype.hasOwnProperty.call(meta, 'showTime')
            || Object.prototype.hasOwnProperty.call(meta, 'show_time');
          const metaShowTime = normalizeShowClockText(meta.showTime || meta.show_time || '');
          const legacyShowTime = showTimeMatch
            ? `${String(showTimeMatch[1]).padStart(2, '0')}:${showTimeMatch[2]}`
            : (archiveDateInfo.time || '');
          // 新记录显式写 showTime（允许为空）；旧记录没有该键时才回落到 ticket_time。
          const showTime = metaHasShowTime ? metaShowTime : legacyShowTime;
          const theme = meta.theme == null ? '' : normalizeTourSeriesTheme(String(meta.theme));
          let seriesKey = theme;
          if (typeof normalizeSeriesKey === 'function') {
            // theme/title 可能是数字或对象等脏数据，解析失败时退回原始专题名，绝不抛出。
            try { seriesKey = normalizeSeriesKey(String(title), theme); } catch (e) { seriesKey = theme; }
          }
          const archiveCategory = normalizeShowCategory(
            meta.category || meta.subType || '',
            `${title} ${meta.venue || ''} ${theme}`
          );
          // city 只做补全：优先元数据，缺失时从原始标题 / 场馆推导；绝不改写 title。
          const archiveCity = typeof extractShowCity === 'function'
            ? extractShowCity({ city: meta.city || '', title: rawTitle, venue: meta.venue || '' }, true)
            : String(meta.city || '').trim().replace(/^([\u4e00-\u9fa5]{2,10})(?:市|县|区)$/, '$1');
          const archiveRecord = {
            cloudId: row.id,
            artist,
            title,
            city: archiveCity || '',
            showDate,
            date: showDate,
            endDate: archiveDateInfo.endDate || '',
            dateRangeText: archiveDateInfo.isRange ? archiveDateInfo.raw : '',
            dateRangeRepair: archiveDateInfo.isRange || archiveDateInfo.standardized,
            showTime,
            status: resolveRowLifecycleStatus(row, meta),
            rounds: Array.isArray(meta.rounds) ? meta.rounds : [],
            year: showDate.slice(0, 4) || '',
            subType: archiveCategory,
            category: archiveCategory,
            categoryRaw: String(meta.category || meta.subType || ''),
            showFormat: normalizeShowFormat(meta.showFormat || meta.show_format),
            venue: cleanVenueText(meta.venue),
            posterUrl: pickPosterUrl(meta, row),
            posterThumb: String(meta.posterThumb || meta.poster_thumb || '').trim(),
            posterPosition: String(meta.posterPosition || meta.poster_position || row.posterPosition || row.poster_position || '').trim(),
            posterScale: Number(meta.posterScale || meta.poster_scale || row.posterScale || row.poster_scale || 1) || 1,
            originalPosterUrl: meta.original_poster_url || meta.originalPosterUrl || '',
            rescheduleNote: meta.reschedule_note || meta.rescheduleNote || '',
            transport: pickTransportText(meta, row),
            transportImgs: Array.isArray(meta.transportImgs) ? meta.transportImgs : [],
            entryGuide: meta.entryGuide || meta.entry_guide || '',
            entryImgs: Array.isArray(meta.entryImgs) ? meta.entryImgs : [],
            exitGuide: pickExitGuideText(meta, row),
            prices: meta.prices || '',
            hasSeatMap: Boolean(pickSeatMapUrl(meta, row)),
            seatUrl: pickSeatMapUrl(meta, row),
            slot: pickSlotText(meta, row),
            merchBooth: meta.merchBooth || '',
            merchBoothImgs: Array.isArray(meta.merchBoothImgs) ? meta.merchBoothImgs : [],
            scheduleImgs: Array.isArray(meta.scheduleImgs) ? meta.scheduleImgs : [],
            viewImgs: Array.isArray(meta.viewImgs) ? meta.viewImgs : [],
            setlist: Array.isArray(meta.setlist) ? meta.setlist : [],
            perks: (meta.perks && typeof meta.perks === 'object') ? meta.perks : null,
            theme: seriesKey || (archiveCategory === 'anniversary' ? '周年派对' : ''),
            seriesKey: seriesKey || (archiveCategory === 'anniversary' ? '周年派对' : ''),
            url: row.url || '#',
            source_url: row.url || '#'
          };
          // 日期优先：演出日期 ≥ 今天 的场次无条件归入「近期演出」，绝不允许 ARCHIVE 前缀把它搬进往期
          if (isShowDateNotPast(archiveRecord)) {
            tickets.push(promoteFutureArchiveToTicket(archiveRecord));
          } else {
            archives.push(archiveRecord);
          }
          continue;
        }

        const parts = rawTitle.split('|');
        // 标题残缺（段数不足）也不能让整张卡片消失：缺的段补空，日期回落到 ticket_time
        if (parts.length < 3) continue;
        while (parts.length < 5) parts.push('');
        let artist = parts[0] || 'ONER';
        const rawTicketTitle = String(parts[1] || '').trim();
        let city = rawTicketTitle || '待定场次';
        const venue = cleanVenueText(parts[2]);
        const showDateRaw = parts[3] || '';

        let meta = {};
        // 分类由 title 决定；历史近期记录也可能误带 ARCHIVE: 元数据前缀，两种前缀都必须兼容。
        const platformText = rawPlat.startsWith('META:')
          ? rawPlat.slice(5)
          : (rawPlat.startsWith('ARCHIVE:') ? rawPlat.slice(8) : rawPlat);
        try { meta = JSON.parse(platformText); } catch (e) { meta = {}; }

        // 日期规范化：date 只留 YYYY-MM-DD，连开结束日放 endDate
        const ticketDateInfo = normalizeShowDateFields(showDateRaw, meta.endDate || meta.end_date);
        const showDate = ticketDateInfo.date || String(showDateRaw || '').trim() || (row.ticket_time || '').slice(0, 10);
        city = normalizeMirrorTour2022Title(city, showDate.slice(0, 4) || String(row.ticket_time || '').slice(0, 4));
        city = normalizeTourSeriesTitle(city);
        // 纯城市名统一去掉行政区后缀：峨眉山市 → 峨眉山、襄阳市 → 襄阳
        if (/^[\u4e00-\u9fa5]{2,10}(?:市|县|区)$/.test(String(city).trim())) {
          city = String(city).trim().replace(/(?:市|县|区)$/, '');
        }
        // 部分历史行把完整站次标题写进了城市槽位：城市只保留站名，完整标题单独留存，
        // 避免卡片标题退化成「北京」这类纯城市名。
        const ticketTitleText = normalizeTourSeriesTitle(rawTicketTitle)
          .replace(/\s*[·・]\s*/g, '·')
          .replace(/·\s+/g, '·')
          .trim();
        const cityLooksLikeFullTitle = /[·・]/.test(rawTicketTitle) || /巡演|巡回|演唱会|音乐节|派对/.test(rawTicketTitle);
        if (cityLooksLikeFullTitle && typeof extractShowCity === 'function') {
          const parsedCity = extractShowCity({ city: '', title: rawTicketTitle, venue }, false);
          if (parsedCity) city = parsedCity;
        }
        const slotFromTitle = parts[4] || '';
        const ticketSlot = pickSlotText(meta, row) || slotFromTitle || ticketDateInfo.time || '';
        const metaHasTicketShowTime = Object.prototype.hasOwnProperty.call(meta, 'showTime')
          || Object.prototype.hasOwnProperty.call(meta, 'show_time');
        const ticketShowTime = metaHasTicketShowTime
          ? normalizeShowClockText(meta.showTime || meta.show_time || '')
          : normalizeShowClockText(ticketSlot);

        const rounds = Array.isArray(meta.rounds) ? meta.rounds : [];
        if (String(city).includes('极尽声色') || ticketTitleText.includes('极尽声色')) artist = 'ONER';
        const metaCategory = normalizeShowCategory(
          meta.category || meta.subType || '',
          `${city} ${venue} ${meta.theme || ''}`
        );

        tickets.push({
          cloudId: row.id,
          artist,
          city,
          title: ticketTitleText || city,
          venue,
          show_date: showDate,
          date: showDate,
          endDate: ticketDateInfo.endDate || '',
          dateRangeText: ticketDateInfo.isRange ? ticketDateInfo.raw : '',
          dateRangeRepair: ticketDateInfo.isRange || ticketDateInfo.standardized,
          status: resolveRowLifecycleStatus(row, meta),
          subType: metaCategory,
          category: metaCategory,
          categoryRaw: String(meta.category || meta.subType || ''),
          showFormat: normalizeShowFormat(meta.showFormat || meta.show_format),
          rounds,
          posterUrl: pickPosterUrl(meta, row),
          posterThumb: String(meta.posterThumb || meta.poster_thumb || '').trim(),
          posterPosition: String(meta.posterPosition || meta.poster_position || row.posterPosition || row.poster_position || '').trim(),
          posterScale: Number(meta.posterScale || meta.poster_scale || row.posterScale || row.poster_scale || 1) || 1,
          originalPosterUrl: meta.original_poster_url || meta.originalPosterUrl || '',
          rescheduleNote: meta.reschedule_note || meta.rescheduleNote || '',
          hasSeatMap: Boolean(pickSeatMapUrl(meta, row)),
          seatUrl: pickSeatMapUrl(meta, row),
          prices: meta.prices || '',
          transport: pickTransportText(meta, row),
          transportImgs: Array.isArray(meta.transportImgs) ? meta.transportImgs : [],
          entryGuide: meta.entryGuide || meta.entry_guide || '',
          entryImgs: Array.isArray(meta.entryImgs) ? meta.entryImgs : [],
          exitGuide: pickExitGuideText(meta, row),
          slot: ticketSlot,
          showTime: ticketShowTime,
          merchBooth: meta.merchBooth || '',
          merchBoothImgs: Array.isArray(meta.merchBoothImgs) ? meta.merchBoothImgs : [],
          scheduleImgs: Array.isArray(meta.scheduleImgs) ? meta.scheduleImgs : [],
          perks: (meta.perks && typeof meta.perks === 'object') ? meta.perks : null,
          theme: meta.theme == null ? '' : normalizeTourSeriesTheme(String(meta.theme)),
          url: row.url || '#',
          source_url: row.url || '#'
        });
      } catch (rowErr) {
        console.warn('loadTourData: 跳过解析失败的记录', row && row.id, rowErr);
      }
    }
  // 日期优先兜底：再扫一遍，未来/当天场次上的 ended / past / 已结束 标记一律重置
  // 已知北京站两场：恢复被写成完整巡演名的城市、场馆、票价与海报（幂等）
  tickets.forEach(repairKnownJijinBeijingShow);
  archives.forEach(repairKnownJijinBeijingShow);
  tickets.forEach(repairKnownShowPerks);
  archives.forEach(repairKnownShowPerks);
  normalizeUpcomingShowStatusRows(tickets);
  normalizeUpcomingShowStatusRows(archives);
  return {
    // 云端真实记录（有 id）绝不在初始化阶段被占位词过滤掉，字段异常交给渲染层兜底
    // 同时剔除内置无海报占位卡片（幽灵记录），初始化不再注入任何默认演出
    tickets: tickets.filter(item => !isPhantomPlaceholderShow(item)).filter(item => !isOcrPlaceholderTour(item) || (item.cloudId != null && String(item.cloudId).trim() !== '')),
    archives: archives.filter(item => !isOcrPlaceholderTour(item) || (item.cloudId != null && String(item.cloudId).trim() !== ''))
  };
}

// 管理员自愈用：找出「日期还没到、却被标成已结束」的云端记录
function collectUpcomingStatusFixTargets() {
  const targets = [];
  const scan = list => (Array.isArray(list) ? list : []).forEach(item => {
    if (!item) return;
    if (!isShowDateNotPast(item)) return;
    const probe = Object.assign({}, item);
    if (!clearMisclassifiedEndedStatus(probe)) return;
    const id = item.cloudId == null ? '' : String(item.cloudId).trim();
    if (!id) return;
    targets.push({ id, item, isArchive: Boolean(item.title && !item.show_date) });
  });
  scan(AppState.cloudTickets);
  scan(AppState.cloudArchives);
  return targets;
}
window.collectUpcomingStatusFixTargets = collectUpcomingStatusFixTargets;

// 轻量抓取：不拉 platform（内含 base64 海报，响应体可达数 MB）
const LITE_ROWS_CACHE_KEY = 'onerland_lite_rows_v1';
async function fetchTicketRowsLite() {
  if (window.isSupabaseQuotaBlocked && window.isSupabaseQuotaBlocked()) throw new Error('exceed_egress_quota');
  const url = `${SUPABASE_URL}/rest/v1/tickets?select=id,title,ticket_time,url,status&order=ticket_time.desc.nullslast&limit=300`;
  const res = await __onerFetch(url, { headers: SB_HEADERS, cache: 'no-store', idempotent: true });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const rows = await res.json();
  return Array.isArray(rows) ? rows : [];
}


// 轻量行的标题、日期、状态保持最新，只从可信快照继承 platform 中的海报与票务详情。
// 旧版本曾把 ARCHIVE 记录的元数据压成空的 META:{}，若无条件继承会让海报 / 场馆整条丢失，
// 因此只有快照元数据确实更完整时才覆盖。
function platformMetaScore(platform) {
  const raw = String(platform || '');
  const prefix = raw.startsWith('ARCHIVE:') ? 'ARCHIVE:' : (raw.startsWith('META:') ? 'META:' : '');
  const body = prefix ? raw.slice(prefix.length) : raw;
  if (!body.trim().startsWith('{')) return 0;
  let meta;
  try { meta = JSON.parse(body); } catch (e) { return 0; }
  if (!meta || typeof meta !== 'object') return 0;
  return Object.keys(meta).length + (meta.posterUrl ? 50 : 0);
}
function mergeTourSnapshotPlatforms(rows, snapshotRows) {
  const snapshots = new Map((Array.isArray(snapshotRows) ? snapshotRows : [])
    .filter(row => row && row.id != null && row.platform)
    .map(row => [String(row.id), row.platform]));
  if (!snapshots.size) return Array.isArray(rows) ? rows : [];
  return (Array.isArray(rows) ? rows : []).map(row => {
    const snapshotPlatform = snapshots.get(String(row && row.id));
    if (!snapshotPlatform) return row;
    const rowPlatform = row && row.platform;
    if (platformMetaScore(snapshotPlatform) < platformMetaScore(rowPlatform)) return row;
    return { ...row, platform: snapshotPlatform };
  });
}


// 📦 列表本地缓存：先用「内容版本号」探一下（约 200 字节），版本没变就不再拉 100KB 的整表
const SHOWS_CACHE_KEY = 'onerland_shows_payload_v1';

function readShowsPayloadCache() {
  try {
    const raw = localStorage.getItem(SHOWS_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.rows) || !parsed.rows.length) return null;
    return parsed;
  } catch (e) { return null; }
}

function writeShowsPayloadCache(version, rows) {
  try {
    localStorage.setItem(SHOWS_CACHE_KEY, JSON.stringify({ v: version, rows }));
  } catch (e) { /* 超出配额时忽略，不影响功能 */ }
}

function clearShowsPayloadCache() {
  try { localStorage.removeItem(SHOWS_CACHE_KEY); } catch (e) { /* ignore */ }
}
window.clearShowsPayloadCache = clearShowsPayloadCache;

async function fetchContentVersion() {
  const res = await __onerFetch(`${SUPABASE_URL}/rest/v1/rpc/oner_content_version`, {
    method: 'POST', headers: SB_HEADERS, body: '{}', cache: 'no-store', idempotent: true
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  const version = Array.isArray(data) ? data[0] : data;
  return version == null ? null : String(version);
}

// 分页按演出日期倒序拉取：首屏先拿到最近场次（含大体积内联海报），其余分批补齐，
// 避免单次 7MB+ 的整表响应把海报 / 场馆一直卡在轻量占位状态。
async function fetchTicketRowsCompact() {
  if (window.isSupabaseQuotaBlocked && window.isSupabaseQuotaBlocked()) throw new Error('exceed_egress_quota');
  let version = null;
  try {
    version = await fetchContentVersion();
  } catch (e) { /* 版本接口未部署时退回紧凑列表 */ }

  if (version) {
    const cached = readShowsPayloadCache();
    if (cached && String(cached.v) === String(version)) return cached.rows;
  }

  const res = await __onerFetch(`${SUPABASE_URL}/rest/v1/rpc/oner_public_shows`, {
    method: 'POST', headers: SB_HEADERS, body: '{}', cache: 'no-store', idempotent: true
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  const rows = (Array.isArray(data) ? data : [])
    .map(item => (item && item.payload) ? item.payload : item)
    .filter(item => item && item.id != null);
  if (version && rows.length) writeShowsPayloadCache(version, rows);
  if (rows.length && window.OnerShowsIDB && typeof window.OnerShowsIDB.saveShows === 'function') {
    window.OnerShowsIDB.saveShows(rows);
  }
  return rows;
}

// 🛟 静态兜底：Supabase 不可用（限流/暂停/断网）时读取站内快照，保证列表与海报仍可浏览
const SHOWS_FALLBACK_URL = './data/shows-fallback.json';
let showsFallbackPromise = null;

function loadShowsFallbackRows() {
  if (!showsFallbackPromise) {
    showsFallbackPromise = fetch(SHOWS_FALLBACK_URL, { cache: 'force-cache' })
      .then(res => (res.ok ? res.json() : []))
      .then(rows => (Array.isArray(rows) ? rows.filter(r => r && r.id != null) : []))
      .catch(() => []);
  }
  return showsFallbackPromise.then(rows => {
    if (!rows.length) showsFallbackPromise = null; // 空结果不缓存，下次仍可重试
    return rows;
  });
}
window.loadShowsFallbackRows = loadShowsFallbackRows;

async function fetchTicketRows(onFirstPage) {
  // 已经进入兜底模式后只读静态文件，绝不再触碰 Supabase，避免 402 循环请求。
  if (AppState.showsFallbackMode) {
    const cachedFallback = await loadShowsFallbackRows();
    if (cachedFallback.length) {
      if (typeof onFirstPage === 'function') {
        try { onFirstPage(cachedFallback.slice()); } catch (e) { /* 忽略渲染异常 */ }
      }
      setShowsFallbackMode(true);
      return cachedFallback;
    }
  }
  try {
    const rows = await fetchTicketRowsFromCloud(onFirstPage);
    setShowsFallbackMode(false);
    return rows;
  } catch (err) {
    const fallback = await loadShowsFallbackRows();
    if (!fallback.length) throw err;
    setShowsFallbackMode(true);
    if (typeof onFirstPage === 'function') {
      try { onFirstPage(fallback.slice()); } catch (e) { /* 忽略渲染异常 */ }
    }
    return fallback;
  }
}

async function fetchTicketRowsFromCloud(onFirstPage) {
  if (window.isSupabaseQuotaBlocked && window.isSupabaseQuotaBlocked()) throw new Error('exceed_egress_quota');
  try {
    const compactRows = await fetchTicketRowsCompact();
    if (compactRows.length) {
      if (typeof onFirstPage === 'function') onFirstPage(compactRows.slice());
      return compactRows;
    }
  } catch (e) { /* RPC 未部署时回退紧凑分页 */ }
  if (window.isSupabaseQuotaBlocked && window.isSupabaseQuotaBlocked()) throw new Error('exceed_egress_quota');
  // 只拉一次、最多 30 条短字段；不传 platform，彻底避免把 Base64 海报重新带回列表。
  const url = `${SUPABASE_URL}/rest/v1/tickets?select=id,title,ticket_time,url,status&order=ticket_time.desc.nullslast&limit=30`;
  const res = await __onerFetch(url, { headers: SB_HEADERS, cache: 'no-store', idempotent: true });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  const rows = Array.isArray(data) ? data : [];
  if (rows.length && typeof onFirstPage === 'function') {
    try { onFirstPage(rows.slice()); } catch (e) { /* 首屏局部渲染失败不影响返回 */ }
  }
  return rows;
}

function normalizeShowDateKey(value) {
  const str = String(value || '');
  // 无横杠 8 位日期先走统一规范化，避免去重键拿到「20261205-2」这种半截字符串
  const parsed = typeof getShowDateRange === 'function' ? getShowDateRange(str) : null;
  if (parsed && parsed.startDate) return parsed.startDate;
  const m = str.match(/\d{4}-\d{2}-\d{2}/);
  return m ? m[0] : '';
}

// 2022「镜象环游记 (ONER CIRCUS SHOW)」标题归一化：纯城市名 / 旧巡演名 / 错别字统一补全
const MIRROR_TOUR_2022_NAME = '镜象环游记 (ONER CIRCUS SHOW)';
function normalizeMirrorTour2022Title(value, year) {
  const raw = String(value == null ? '' : value).trim();
  if (String(year || '').slice(0, 4) !== '2022' || !raw) return raw;
  const pureCity = raw.match(/^([\u4e00-\u9fa5]{2,6})站?$/);
  if (pureCity) return `${MIRROR_TOUR_2022_NAME} · ${pureCity[1].replace(/站$/, '')}站`;
  if (!/(镜像|镜象).*(寻游|巡游|环游)/.test(raw)) return raw;
  const cityMatch = raw.match(/[·・]\s*([\u4e00-\u9fa5]{2,6})\s*站?\s*$/);
  return cityMatch ? `${MIRROR_TOUR_2022_NAME} · ${cityMatch[1].replace(/站$/, '')}站` : raw;
}

// ================= 同巡演主题 + 同城市站：多版本场次合并 / 延期轨迹 =================
function tourStopIsArchiveRecord(item, force) {
  if (!item) return false;
  if (force === true || force === false) return force;
  if (item.__tourArchive != null) return Boolean(item.__tourArchive);
  return Boolean(item.archivedFromTicket || item.showDate || (item.title && !item.show_date));
}

function tourStopSeriesKeyOf(item, isArchive) {
  if (!item) return '';
  if (typeof resolveShowSeriesKey === 'function') {
    try {
      const resolved = String(resolveShowSeriesKey(item, isArchive) || '').trim();
      if (resolved) return resolved;
    } catch (e) { /* fall through */ }
  }
  const raw = String((isArchive ? (item.title || item.city) : (item.city || item.title)) || '').trim();
  const theme = String(item.theme || item.seriesKey || item.series_name || '').trim();
  if (typeof normalizeSeriesKey === 'function') {
    try { return String(normalizeSeriesKey(raw, theme) || theme || raw).trim(); } catch (e) { /* ignore */ }
  }
  return theme || raw;
}

function canonicalTourStopSeriesKey(value) {
  if (typeof canonicalSeriesKey === 'function') return canonicalSeriesKey(value);
  return String(value || '').normalize('NFKC').toLowerCase().replace(/[\s+＋·\-—_|/\\「」《》]/g, '');
}

function tourStopCityKeyOf(item, isArchive) {
  if (!item) return '';
  const raw = String((isArchive ? (item.title || item.city) : (item.city || item.title)) || '').normalize('NFKC');
  const tail = String(raw.split(/[·・|｜]/).pop() || '').replace(/\s+/g, '');
  const m = tail.match(/([\u4e00-\u9fa5]{2,8})(?:市)?站?$/);
  if (!m) return '';
  const core = m[1].replace(/站$/, '').replace(/市$/, '');
  if (!core || /待定|未知|场次|演出|巡演/.test(core)) return '';
  return core;
}

function tourStopDateOf(item, isArchive) {
  if (!item) return '';
  const raw = isArchive
    ? (item.showDate || item.show_date || item.date || '')
    : (item.show_date || item.showDate || item.date || '');
  const normalized = typeof normalizeShowDateFields === 'function'
    ? normalizeShowDateFields(raw)
    : null;
  return (normalized && normalized.date) || String(raw || '').slice(0, 10);
}

function tourStopTimestampOf(item, isArchive) {
  const date = tourStopDateOf(item, isArchive);
  const time = String(item && (item.showTime || item.show_time || item.time) || '');
  if (typeof getShowSortTimestamp === 'function') {
    const ts = getShowSortTimestamp(date, time);
    if (!isNaN(ts)) return ts;
  }
  const ts = new Date(`${date}T00:00:00`).getTime();
  return isNaN(ts) ? 0 : ts;
}

function mergeTourStopRecords(records, forceIsArchive) {
  const groups = new Map();
  (Array.isArray(records) ? records : []).forEach((raw, index) => {
    if (!raw) return;
    const isArchive = tourStopIsArchiveRecord(raw, forceIsArchive);
    const item = Object.assign({}, raw, { __tourArchive: isArchive });
    const series = canonicalTourStopSeriesKey(tourStopSeriesKeyOf(item, isArchive));
    const city = tourStopCityKeyOf(item, isArchive);
    const date = tourStopDateOf(item, isArchive);
    const mergeable = Boolean(series && city);
    // 同主题 + 同城市 + 同日期才视为同场多版海报；同城惊喜加场日期不同必须独立保留
    const key = mergeable ? `${series}|${city}|${date}` : `__single__|${String(item.cloudId != null ? item.cloudId : index)}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({ item, isArchive });
  });

  const merged = [];
  groups.forEach(group => {
    if (group.length === 1) {
      merged.push(group[0].item);
      return;
    }
    const statusRank = item => {
      const status = typeof normalizeShowLifecycleStatus === 'function'
        ? normalizeShowLifecycleStatus(item.status)
        : String(item.status || '');
      return status === 'scheduled' ? 3 : (status === 'postponed' || status === 'rescheduled' ? 2 : 1);
    };
    const sorted = group.slice().sort((a, b) => {
      const ta = tourStopTimestampOf(a.item, a.isArchive);
      const tb = tourStopTimestampOf(b.item, b.isArchive);
      if (ta !== tb) return ta - tb;
      const ra = statusRank(a.item);
      const rb = statusRank(b.item);
      if (ra !== rb) return ra - rb;
      return String(a.item.cloudId == null ? '' : a.item.cloudId).localeCompare(String(b.item.cloudId == null ? '' : b.item.cloudId));
    });
    const latest = sorted[sorted.length - 1];
    const primary = Object.assign({}, latest.item);
    primary.__tourArchive = latest.isArchive;
    const primaryDate = tourStopDateOf(primary, latest.isArchive);
    const primaryPoster = String(primary.posterUrl || primary.poster_url || primary.poster || '').trim();

    const posterVersions = [];
    const seenPosterUrls = new Set();
    sorted.forEach((entry, idx) => {
      const rec = entry.item;
      const url = String(rec.posterUrl || rec.poster_url || rec.poster || '').trim();
      if (!url || seenPosterUrls.has(url)) return;
      seenPosterUrls.add(url);
      const date = tourStopDateOf(rec, entry.isArchive);
      posterVersions.push({
        url,
        date,
        cloudId: rec.cloudId,
        label: idx === sorted.length - 1 ? '当前海报' : '原定日期海报'
      });
    });
    primary.posterVersions = posterVersions;
    primary.archivePosters = posterVersions.filter(v => v.url !== primaryPoster);

    const history = [];
    const seenFrom = new Set();
    sorted.slice(0, -1).forEach(entry => {
      const from = tourStopDateOf(entry.item, entry.isArchive);
      if (!from || !primaryDate || from === primaryDate || seenFrom.has(from)) return;
      seenFrom.add(from);
      history.push({ from, to: primaryDate, cloudId: entry.item.cloudId });
    });
    primary.rescheduleHistory = history;
    primary.rescheduleHistoryText = history.length
      ? history.map(h => `⏳ 延期变更：原定 ${h.from} → 改期至 ${h.to}`).join(' · ')
      : (typeof normalizeShowLifecycleStatus === 'function' && ['postponed', 'rescheduled'].includes(normalizeShowLifecycleStatus(primary.status))
        ? '⏳ 延期状态：新日期待公布'
        : '');
    primary.mergedRecords = sorted.map(entry => entry.item);
    primary.mergedCount = sorted.length;
    merged.push(primary);
  });
  return merged;
}

// 专题页合并展示：同专题 + 同日期 + 同城市站 + 同开场时间只留一条，避免重复站点被数成多场
function dedupeMergedTourRecords(tagged) {
  const list = Array.isArray(tagged) ? tagged : [];
  const seen = new Map();
  const out = [];
  list.forEach(item => {
    if (!item) return;
    const isArchive = Boolean(item.__tourArchive);
    const label = String((isArchive ? item.title : (item.city || item.title)) || '');
    if (!DUPLICATE_PRUNE_SERIES_RE.test(label)) { out.push(item); return; }
    const date = showDateKeyOf(item, isArchive);
    const station = showStationKeyOf(item, isArchive);
    if (!date || !station) { out.push(item); return; }
    const key = `${date}|${station}|${showTimeKeyOf(item)}`;
    const prev = seen.get(key);
    if (!prev) { seen.set(key, item); out.push(item); return; }
    // 仅当新记录带海报、旧记录没有时才替换，保证保留最完整的那条
    if (showHasPoster(item) && !showHasPoster(prev)) {
      const idx = out.indexOf(prev);
      if (idx >= 0) out[idx] = item;
      seen.set(key, item);
    }
  });
  return out;
}

function getMergedShowRecords() {
  const visibleTickets = typeof filterVisibleShowRecords === 'function'
    ? filterVisibleShowRecords(AppState.cloudTickets)
    : (AppState.cloudTickets || []);
  const visibleArchives = typeof filterVisibleShowRecords === 'function'
    ? filterVisibleShowRecords(AppState.cloudArchives)
    : (AppState.cloudArchives || []);
  // 直接拼接云端票务与档案（各自硬去重），不再走语义合并，避免把多场真实记录合并吞掉
  const tagged = dedupeMergedTourRecords([
    ...dedupeCloudShowList(visibleTickets, false).map(item => Object.assign({}, item, { __tourArchive: false })),
    ...dedupeCloudShowList(visibleArchives, true).map(item => Object.assign({}, item, { __tourArchive: true }))
  ]);
  return tagged.map(item => ({
    item,
    isArchive: Boolean(item && item.__tourArchive)
  }));
}

function findTourStopSiblings(item, isArchive) {
  if (!item) return [];
  const series = canonicalTourStopSeriesKey(tourStopSeriesKeyOf(item, isArchive));
  const city = tourStopCityKeyOf(item, isArchive);
  if (!series || !city) return [];
  const selfId = String(item.cloudId == null ? '' : item.cloudId);
  const records = [
    ...(AppState.cloudTickets || []).map(row => ({ item: row, isArchive: false })),
    ...(AppState.cloudArchives || []).map(row => ({ item: row, isArchive: true }))
  ];
  return records
    .filter(({ item: row, isArchive: archive }) => {
      if (String(row.cloudId == null ? '' : row.cloudId) === selfId) return false;
      return canonicalTourStopSeriesKey(tourStopSeriesKeyOf(row, archive)) === series
        && tourStopCityKeyOf(row, archive) === city;
    })
    .sort((a, b) => tourStopTimestampOf(a.item, a.isArchive) - tourStopTimestampOf(b.item, b.isArchive))
    .map(entry => entry.item);
}
window.mergeTourStopRecords = mergeTourStopRecords;
window.getMergedShowRecords = getMergedShowRecords;
window.findTourStopSiblings = findTourStopSiblings;

// ================= 本地删除黑名单：内置 / 重复场次刷新后不再复活 =================
const DELETED_TOUR_IDS_KEY = 'oner_deleted_tour_ids';

function getDeletedTourIds() {
  try {
    const list = JSON.parse(localStorage.getItem(DELETED_TOUR_IDS_KEY) || '[]');
    return Array.isArray(list) ? list.map(v => String(v)).filter(Boolean) : [];
  } catch (e) { return []; }
}

function isDeletedTourId(id) {
  const target = String(id == null ? '' : id).trim();
  return Boolean(target) && getDeletedTourIds().includes(target);
}

function isDeletedTourItem(item) {
  if (!item) return false;
  return isDeletedTourId(item.cloudId) || isDeletedTourId(item.id);
}

function rememberDeletedTourId(id) {
  const target = String(id == null ? '' : id).trim();
  if (!target) return false;
  const list = getDeletedTourIds();
  if (!list.includes(target)) {
    list.push(target);
    try { localStorage.setItem(DELETED_TOUR_IDS_KEY, JSON.stringify(list.slice(-500))); } catch (e) { /* ignore */ }
  }
  return true;
}

function removeLocalTourCacheRows(ids) {
  const blacklist = new Set((Array.isArray(ids) ? ids : [ids]).map(v => String(v == null ? '' : v)).filter(Boolean));
  if (!blacklist.size) return;
  const keepRows = rows => (Array.isArray(rows) ? rows.filter(r => !blacklist.has(String(r && r.id))) : rows);
  try {
    if (typeof publicDataCacheRead === 'function' && typeof publicDataCacheWrite === 'function') {
      const lite = publicDataCacheRead('tour:lite');
      if (Array.isArray(lite)) publicDataCacheWrite('tour:lite', keepRows(lite));
      const full = publicDataCacheRead('tour:full');
      if (Array.isArray(full)) publicDataCacheWrite('tour:full', keepRows(full));
    }
    const rawLite = JSON.parse(localStorage.getItem(LITE_ROWS_CACHE_KEY) || 'null');
    if (Array.isArray(rawLite)) localStorage.setItem(LITE_ROWS_CACHE_KEY, JSON.stringify(keepRows(rawLite)));
  } catch (e) { /* 缓存失败不影响删除 */ }
}

// 本地内置 / 非云端 ID：只从内存、缓存和后续合并中移除，不请求云端
function removeTourShowLocalById(id) {
  const target = String(id == null ? '' : id).trim();
  if (!target) return false;
  const hit = [...(AppState.cloudTickets || []), ...(AppState.cloudArchives || []), ...(Array.isArray(AppState.shows) ? AppState.shows : [])]
    .find(x => x && [x.cloudId, x.id].some(v => String(v == null ? '' : v) === target));
  const match = {
    id: target,
    title: hit ? (hit.title || hit.city || '') : '',
    date: hit ? (hit.showDate || hit.show_date || '') : ''
  };
  if (typeof removeTourRecordLocally === 'function') removeTourRecordLocally(match);
  else {
    rememberDeletedTourId(target);
    const keep = list => (Array.isArray(list) ? list.filter(x => !x || ![x.cloudId, x.id].some(v => String(v == null ? '' : v) === target)) : list);
    AppState.cloudTickets = keep(AppState.cloudTickets);
    AppState.cloudArchives = keep(AppState.cloudArchives);
    if (Array.isArray(AppState.shows)) AppState.shows = keep(AppState.shows);
    removeLocalTourCacheRows([target]);
  }
  if (typeof renderLoadedTourData === 'function') renderLoadedTourData();
  return true;
}

// 云端已无该 ID 时：按 id 或 title + date 双保险，从内存与本地缓存物理剔除
function removeTourRecordLocally(match) {
  const m = match && typeof match === 'object' ? match : { id: match };
  if (typeof removeOCRBatchDraftsByMatch === 'function') removeOCRBatchDraftsByMatch(m);
  const targetId = String(m.id == null ? '' : m.id).trim();
  const targetDate = normalizeShowDateKey(m.date || m.show_date || m.showDate);
  const normText = value => String(value == null ? '' : value)
    .toLowerCase()
    .replace(/[\s·・\-—_|（）()\[\]【】]/g, '');
  const targetText = normText(m.title || m.city || '');
  const itemIds = x => [x && x.cloudId, x && x.id].map(v => String(v == null ? '' : v)).filter(Boolean);
  const matchesItem = x => {
    if (!x) return false;
    if (targetId && itemIds(x).includes(targetId)) return true;
    if (!targetDate || !targetText) return false;
    const xDate = normalizeShowDateKey(x.show_date || x.showDate);
    if (xDate !== targetDate) return false;
    return [x.title, x.city, x.venue].some(v => {
      const t = normText(v);
      return Boolean(t) && (t === targetText || t.includes(targetText) || targetText.includes(t));
    });
  };

  const pool = [...(AppState.cloudTickets || []), ...(AppState.cloudArchives || []), ...(Array.isArray(AppState.shows) ? AppState.shows : [])];
  const hits = pool.filter(matchesItem);
  const ids = new Set([targetId].filter(Boolean));
  hits.forEach(x => itemIds(x).forEach(v => ids.add(v)));
  ids.forEach(rememberDeletedTourId);

  const keep = list => (Array.isArray(list) ? list.filter(x => !matchesItem(x)) : list);
  AppState.cloudTickets = keep(AppState.cloudTickets);
  AppState.cloudArchives = keep(AppState.cloudArchives);
  if (Array.isArray(AppState.shows)) AppState.shows = keep(AppState.shows);

  const matchesRow = row => {
    if (!row) return false;
    if (targetId && String(row.id) === targetId) return true;
    if (!targetDate || !targetText) return false;
    if (normalizeShowDateKey(row.ticket_time || row.created_at) !== targetDate) return false;
    const t = normText(row.title);
    return Boolean(t) && (t === targetText || t.includes(targetText) || targetText.includes(t));
  };
  try {
    const keepRows = rows => (Array.isArray(rows) ? rows.filter(row => !matchesRow(row)) : rows);
    if (typeof publicDataCacheRead === 'function' && typeof publicDataCacheWrite === 'function') {
      const lite = publicDataCacheRead('tour:lite');
      if (Array.isArray(lite)) publicDataCacheWrite('tour:lite', keepRows(lite));
      const full = publicDataCacheRead('tour:full');
      if (Array.isArray(full)) publicDataCacheWrite('tour:full', keepRows(full));
    }
    const rawLite = JSON.parse(localStorage.getItem(LITE_ROWS_CACHE_KEY) || 'null');
    if (Array.isArray(rawLite)) localStorage.setItem(LITE_ROWS_CACHE_KEY, JSON.stringify(keepRows(rawLite)));
  } catch (e) { /* 缓存失败不影响本地剔除 */ }

  if (hits.length || ids.size) {
    removeLocalTourCacheRows([...ids]);
    if (typeof renderLoadedTourData === 'function') renderLoadedTourData();
  }
  return hits.length;
}

function mergeShowRecords(localRecords, cloudRecords, isArchive) {
  const keyOf = item => isArchive
    ? `${item.artist || ''}|${item.title || ''}|${item.showDate || ''}`
    : `${item.artist || ''}|${item.city || ''}|${item.show_date || ''}`;

  const dateOf = item => normalizeShowDateKey(isArchive ? item.showDate : item.show_date);
  const geoOf = item => `${item.city || ''}${item.title || ''}${item.venue || ''}`;

  // 同日期 + 城市/场馆关键字重合 → 视为同一场，云端记录为准
  const isSameShow = (a, b) => {
    const da = dateOf(a), db = dateOf(b);
    if (!da || !db || da !== db) return false;
    const ca = String(a.city || a.title || '');
    const cb = String(b.city || b.title || '');
    const cityMatch = Boolean(ca && cb) && (
      ca === cb || ca.includes(cb) || cb.includes(ca) ||
      (ca.length >= 2 && cb.length >= 2 && ca.slice(0, 2) === cb.slice(0, 2))
    );
    const va = String(a.venue || a.title || '');
    const vb = String(b.venue || b.title || '');
    const venueMatch = Boolean(va && vb) && (
      va === vb || va.includes(vb) || vb.includes(va) ||
      (va.length >= 2 && vb.length >= 2 && va.slice(0, 2) === vb.slice(0, 2))
    );
    return cityMatch || venueMatch;
  };

  const merged = new Map();
  (Array.isArray(localRecords) ? localRecords : []).forEach(item => {
    if (item) merged.set(keyOf(item), item);
  });

  (Array.isArray(cloudRecords) ? cloudRecords : []).forEach(cloudItem => {
    if (!cloudItem) return;
    const key = keyOf(cloudItem);
    const localItem = merged.get(key);

    let targetKey = key;
    if (!localItem) {
      // 语义去重：先剔除同日期同场馆的本地旧预置卡片，再写入云端最新记录
      for (const [k, local] of merged.entries()) {
        if (isSameShow(local, cloudItem)) {
          merged.delete(k);
          break;
        }
      }
      merged.set(key, cloudItem);
      return;
    }

    const combined = { ...localItem, ...cloudItem };
    Object.keys(localItem).forEach(field => {
      if ((cloudItem[field] === '' || cloudItem[field] == null) && localItem[field] !== '' && localItem[field] != null) {
        combined[field] = localItem[field];
      }
    });
    merged.set(targetKey, combined);
  });

  // 二次兜底：同日期 + 同城/同场馆重复时，优先保留「云端真实 ID + 具体演出时间 + 场馆」更完整的一条
  const isRealCloudId = item => {
    const id = String(item && item.cloudId == null ? '' : item.cloudId).trim();
    return /^\d+$/.test(id) || /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
  };
  const completenessOf = item => {
    let score = 0;
    if (isRealCloudId(item)) score += 100;
    if (String(item && (item.city || item.title) || '').includes(MIRROR_TOUR_2022_NAME)) score += 30;
    if (String(item && (item.slot || item.showTime || item.ticket_time) || '').trim()) score += 40;
    if (String(item && (item.venue || item.title) || '').trim()) score += 15;
    if (String(item && (item.posterUrl || item.seatUrl) || '').trim()) score += 5;
    return score;
  };
  const result = [...merged.values()];
  const seen = [];
  result.forEach(item => {
    const dupIdx = seen.findIndex(prev => isSameShow(prev, item));
    if (dupIdx === -1) { seen.push(item); return; }
    if (completenessOf(item) > completenessOf(seen[dupIdx])) seen[dupIdx] = item;
  });

  // 覆盖式去重：同城市已有「带海报 / 连场区间」的完整条目时，过滤掉被其日期覆盖的孤立简写条目
  const rawDateOf = item => String((isArchive ? item.showDate : item.show_date) || '');
  const areaOf = item => String(item.city || item.title || item.venue || '')
    .replace(/[「」《》〈〉·・\s]/g, '')
    .slice(0, 2);
  const spanOf = item => {
    const { startDate, endDate } = getShowDateRange(rawDateOf(item));
    return { startDate, endDate };
  };
  const weightOf = item => {
    const span = spanOf(item);
    let weight = 0;
    if (item.posterUrl) weight += 100;
    if (span.startDate && span.endDate && span.endDate > span.startDate) weight += 50;
    if (Array.isArray(item.rounds) && item.rounds.length > 1) weight += 20;
    if (String(item.city || '').includes('「')) weight += 10;
    return weight;
  };

  const ordered = [...seen].sort((a, b) => weightOf(b) - weightOf(a));
  const kept = [];
  ordered.forEach(item => {
    const area = areaOf(item);
    const { startDate, endDate } = spanOf(item);
    if (!area || !startDate) { kept.push(item); return; }
    const covered = kept.some(full => {
      if (areaOf(full) !== area) return false;
      const fullSpan = spanOf(full);
      if (!fullSpan.startDate) return false;
      if (weightOf(full) <= weightOf(item)) return false;
      return startDate >= fullSpan.startDate && startDate <= fullSpan.endDate;
    });
    if (!covered) kept.push(item);
  });
  return kept;
}

// ================= 隐藏标记行过滤（历史 HIDDEN| 墓碑数据不再当真实演出） =================
// 海报/座位图字段兼容：数据库列、META、多种历史命名都兼容
function pickPosterUrl(meta, row) {
  const m = meta || {};
  const r = row || {};
  return m.posterUrl || m.poster_url || m.poster || m.cover || m.cover_url || m.image
    || r.posterUrl || r.poster_url || r.poster || r.cover || r.cover_url || r.image || '';
}

function pickSeatMapUrl(meta, row) {
  const m = meta || {};
  const r = row || {};
  return m.seatUrl || m.seat_url || m.seatMapUrl || m.seatMap || m.seat_map
    || r.seatUrl || r.seat_url || r.seatMapUrl || r.seatMap || r.seat_map || '';
}

function seatMapInlineUrl(url) {
  const text = String(url == null ? '' : url).trim();
  if (!text || /^data:/i.test(text) || text.length > 1800) return '';
  return text;
}
window.seatMapInlineUrl = seatMapInlineUrl;

function pickSlotText(meta, row) {
  const m = meta || {};
  const r = row || {};
  return m.slot || m.time_slot || m.schedule_time || m.stage_time || m.performance_time
    || r.slot || r.time_slot || r.schedule_time || r.stage_time || r.performance_time
    || '';
}

function pickTransportText(meta, row) {
  const m = meta || {};
  const r = row || {};
  return m.transport || m.transport_guide || r.transport || r.transport_guide || '';
}

function pickExitGuideText(meta, row) {
  const m = meta || {};
  const r = row || {};
  return m.exit_guide || m.exitGuide || r.exit_guide || r.exitGuide || '';
}

// 占位/虚构场馆一律视为「没有场馆」，展示层不再渲染这条信息
const VENUE_PLACEHOLDER_RE = /^(场馆待补充|场馆待定|待补充场馆|待定场馆|场馆未定|未定场馆|未知场馆|演出现场|待定|暂无)$/;
function cleanVenueText(value) {
  const text = String(value == null ? '' : value).trim();
  if (!text) return '';
  return VENUE_PLACEHOLDER_RE.test(text) ? '' : text;
}
window.cleanVenueText = cleanVenueText;

// 城市占位 / 线上城市：这些值代表「没有可出行的实体城市」
const CITY_PLACEHOLDER_RE = /^(待定|待补充|未知|暂无|无|线上|线上场|线下|云端|云演出|网络|网络直播|直播|全网|不限|全国)$/;

function cleanCityText(value) {
  const text = String(value == null ? '' : value).trim();
  if (!text) return '';
  return CITY_PLACEHOLDER_RE.test(text) ? '' : text;
}
window.cleanCityText = cleanCityText;

// 场次是否具备可出行城市（有城市就能用交通 / 出行比价 / 同款打卡）
function showHasCity(item) {
  if (!item) return false;
  return Boolean(cleanCityText(item.city) || cleanVenueText(item.venue));
}
window.showHasCity = showHasCity;

// 票务形式：offline 线下公开 / online 线上活动 / private 非公开售票
function normalizeShowFormat(value) {
  const text = String(value == null ? '' : value).trim().toLowerCase();
  if (text === 'online' || text === '线上' || text === '线上活动') return 'online';
  if (text === 'private' || text === '非公开' || text === '非公开售票') return 'private';
  return 'offline';
}
window.normalizeShowFormat = normalizeShowFormat;

// 场馆写法本身代表「没有实体场地」：卫视 / 电视台 / 线上直播 / 云端等
const REMOTE_VENUE_RE = /(卫视|电视台|广播电视台|电视频道|线上直播|直播间|云直播|云端演出|网络直播)/;

function isRemoteVenueText(value) {
  const text = String(value == null ? '' : value).trim();
  return Boolean(text) && REMOTE_VENUE_RE.test(text);
}
window.isRemoteVenueText = isRemoteVenueText;

// 是否不适用实体场次功能（线上活动 / 非公开售票 / 场馆写法本身是播出渠道 / 城市和场馆都没有）
function isVenueFreeShow(item) {
  if (!item) return false;
  const format = normalizeShowFormat(item.showFormat || item.show_format || item.showFormatType);
  if (format === 'online' || format === 'private') return true;
  if (isRemoteVenueText(item.venue)) return true;
  return !showHasCity(item);
}
window.isVenueFreeShow = isVenueFreeShow;

function isOcrPlaceholderTour(item) {
  if (!item) return true;
  const rawTitle = String(item.title || item.displayTitle || item.name || '').trim();
  const title = rawTitle || String(item.city || '').trim();
  const city = String(item.city || '').trim();
  const venue = String(item.venue || '').trim();
  const hasPlaceholderVenue = /场馆待补充|场馆待定|待补充场馆/.test(venue);
  const placeholderText = /^(识别场次|待定场次|待定城市|未识别场次|场次\s*#\d+)$/;
  if (/^识别场次$/.test(title) || /^识别场次$/.test(city)) return true;
  // 票务记录本身没有 title 字段（城市即标题）：只有城市也缺失 / 仍是占位词时才当脏数据隐藏，
  // 否则「周年派对」「见面会」这类非巡演场次会因场馆待补充被整条过滤掉，档案页永远看不到。
  if (!rawTitle && hasPlaceholderVenue) return !title || placeholderText.test(title);
  if (placeholderText.test(title) && hasPlaceholderVenue) return true;
  return hasPlaceholderVenue && (!title || (title === city && placeholderText.test(title)));
}

function isHiddenMarkerItem(item) {
  if (!item) return true;
  const artist = String(item.artist || '').trim().toUpperCase();
  if (artist === 'HIDDEN') return true;
  const title = String(item.title || '');
  const city = String(item.city || '');
  const venue = String(item.venue || '');
  return title.startsWith('HIDDEN|') || title.includes('HIDDEN|')
    || city.startsWith('HIDDEN|') || city.includes('HIDDEN|')
    || venue.startsWith('HIDDEN|');
}

// 云端列表轻量归一：只做「同一场」的硬去重，不做同城/同前缀语义合并。
// 本地预置演出已全部移除，历史 mergeShowRecords 的语义去重会把同城同前缀的多场档案误判为重复而吞掉。
function dedupeCloudShowList(list, isArchive) {
  const rows = Array.isArray(list) ? list : [];
  const seen = new Set();
  const out = [];
  rows.forEach(item => {
    if (!item) return;
    const idKey = item.cloudId == null ? '' : String(item.cloudId).trim();
    const dateKey = String((isArchive ? item.showDate : (item.show_date || item.showDate)) || '').slice(0, 10);
    const textKey = `${item.artist || ''}|${isArchive ? (item.title || '') : (item.city || '')}|${item.venue || ''}`;
    const timeKey = String(item.showTime || item.show_time || '').trim();
    const key = idKey ? `id:${idKey}` : `${dateKey}|${textKey}|${timeKey}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push(item);
  });
  return out;
}

// ================= 🧹 同城同日重复场次清理：只保留带海报的一条 =================
// 「极尽声色」巡演北京的同一场次曾被重复录入：一条带完整海报、一条海报为空。
// 这里统一识别「同一专题 + 同一场次日期 + 同一城市站」的重复组，仅删除海报为空的重复项。
const DUPLICATE_PRUNE_SERIES_RE = /极尽声色|极致声色|极至声色|极尽生色/;

function showPosterRawOf(item) {
  if (!item) return '';
  const raw = item.posterUrl || item.poster_url || item.poster || item.cover || item.cover_url || '';
  return String(raw == null ? '' : raw).trim();
}

function showHasPoster(item) {
  return Boolean(showPosterRawOf(item));
}

function showStationKeyOf(item, isArchive) {
  const label = String((isArchive ? (item.title || item.city) : (item.city || item.title)) || '');
  const m = label.match(/([\u4e00-\u9fa5]{2,7})站/);
  return m ? m[1] : '';
}

function showDateKeyOf(item, isArchive) {
  const raw = isArchive
    ? (item.showDate || item.show_date || item.date || '')
    : (item.show_date || item.showDate || item.date || '');
  return String(raw || '').slice(0, 10);
}

// 开场时间：同一天可能真有两场（下午场 / 晚场），时间不同就不算重复
function showTimeKeyOf(item) {
  return String(item && (item.showTime || item.show_time || item.slot || '') || '').trim().slice(0, 5);
}

// 返回应删除的重复记录：[{ id, isArchive, item }]
// 同一专题 + 同日期 + 同城市站 + 同开场时间即视为同一场，场馆写法差异不再生成两张卡。
function collectPosterlessDuplicateShows() {
  const groups = new Map();
  const push = (list, isArchive) => (Array.isArray(list) ? list : []).forEach(item => {
    if (!item || isDeletedTourItem(item)) return;
    const id = item.cloudId == null ? '' : String(item.cloudId).trim();
    if (!id) return;
    const series = seriesFallbackKeyOf(item) || String((isArchive ? item.title : (item.city || item.title)) || '').replace(/\s+/g, '');
    const date = showDateKeyOf(item, isArchive);
    const station = showStationKeyOf(item, isArchive);
    if (!series || !date || !station) return;
    const time = showTimeKeyOf(item);
    const key = `${isArchive ? 'A' : 'T'}|${series}|${date}|${station}|${time}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({ id, isArchive, item });
  });
  push(AppState.cloudTickets, false);
  push(AppState.cloudArchives, true);

  const targets = [];
  groups.forEach(list => {
    if (list.length < 2) return;
    // 同专题 + 同日期 + 同城市站 + 同开场时间 = 同一场次：只保留信息最完整的一条
    // 评分优先级：有海报 > 多轮开票信息多 > 字段更完整 > id 更大（较新录入）
    const score = entry => {
      const item = entry.item;
      let s = showHasPoster(item) ? 1000 : 0;
      s += (Array.isArray(item.rounds) ? item.rounds.length : 0) * 10;
      if (item.venue) s += 2;
      if (item.seatUrl || item.hasSeatMap) s += 1;
      const idNum = Number(entry.id);
      return Number.isFinite(idNum) ? s + Math.min(idNum, 999) / 1000 : s;
    };
    const sorted = list.slice().sort((a, b) => score(b) - score(a));
    sorted.slice(1).forEach(entry => targets.push(entry));
  });
  return targets;
}

// 仅按 id 从内存与本地缓存中移除（绝不按标题模糊匹配，避免连带删掉保留项）
function removeTourShowRecordsByIds(ids) {
  const targets = new Set((Array.isArray(ids) ? ids : [ids]).map(v => String(v == null ? '' : v)).filter(Boolean));
  if (!targets.size) return 0;
  let removed = 0;
  const keep = list => (Array.isArray(list) ? list.filter(item => {
    if (!item) return false;
    const id = item.cloudId == null ? '' : String(item.cloudId).trim();
    if (id && targets.has(id)) { removed += 1; return false; }
    return true;
  }) : list);
  AppState.cloudTickets = keep(AppState.cloudTickets);
  AppState.cloudArchives = keep(AppState.cloudArchives);
  if (Array.isArray(AppState.shows)) AppState.shows = keep(AppState.shows);
  targets.forEach(rememberDeletedTourId);
  removeLocalTourCacheRows([...targets]);
  return removed;
}

// 本地先清：页面加载后即可让重复卡片消失（云端删除由管理员自愈任务补）
// ================= 🧹 内置无海报占位卡片清理 =================
// 历史版本曾把一条「「极尽声色」巡回演唱会·北京站」占位记录写进本地缓存：
// 无云端 id、无海报、无座位图，刷新后会与真实北京站重复出现。这里按特征彻底清除，
// 并保证初始化逻辑在已有云端 / 本地数据时不再注入任何内置默认演出。
const PLACEHOLDER_BEIJING_SHOW_RE = /「?极尽声色」?\s*巡回演唱会\s*[·・]\s*北京站|「?极致声色」?\s*[·・]\s*北京站/;

function isPhantomPlaceholderShow(item) {
  if (!item) return false;
  const cloudId = String(item.cloudId == null ? '' : item.cloudId).trim();
  if (cloudId) return false; // 有云端 id 的真实记录一律保留
  const label = `${item.title || ''} ${item.city || ''} ${item.theme || ''}`;
  if (!PLACEHOLDER_BEIJING_SHOW_RE.test(label)) return false;
  const hasPoster = typeof showHasPoster === 'function' ? showHasPoster(item) : Boolean(item.posterUrl);
  const hasSeat = Boolean(item.seatUrl || item.hasSeatMap);
  return !hasPoster && !hasSeat;
}


function purgePhantomPlaceholderShows() {
  let removed = 0;
  try { if (typeof stripPlaceholderRowsFromTourCaches === 'function') stripPlaceholderRowsFromTourCaches(); } catch (e) { /* ignore */ }
  const keep = list => (Array.isArray(list) ? list.filter(item => {
    if (isPhantomPlaceholderShow(item)) {
      const id = String(item.cloudId == null ? '' : item.cloudId).trim();
      if (id) rememberDeletedTourId(id);
      removed += 1;
      return false;
    }
    return true;
  }) : list);
  AppState.cloudTickets = keep(AppState.cloudTickets);
  AppState.cloudArchives = keep(AppState.cloudArchives);
  if (Array.isArray(AppState.shows)) AppState.shows = keep(AppState.shows);
  return removed;
}
window.isPhantomPlaceholderShow = isPhantomPlaceholderShow;
window.purgePhantomPlaceholderShows = purgePhantomPlaceholderShows;
// 连本地缓存一起清：无 id 的占位行从 lite / full / 离线快照里直接抹掉，刷新不再复活
function stripPlaceholderRowsFromTourCaches() {
  const isPhantomRow = row => row && !String(row.id == null ? '' : row.id).trim()
    && PLACEHOLDER_BEIJING_SHOW_RE.test(`${row.title || ''} ${row.city || ''}`);
  let changed = 0;
  const keepRows = rows => {
    if (!Array.isArray(rows)) return rows;
    const next = rows.filter(row => !isPhantomRow(row));
    if (next.length !== rows.length) changed += rows.length - next.length;
    return next;
  };
  try {
    if (typeof publicDataCacheRead === 'function' && typeof publicDataCacheWrite === 'function') {
      const lite = publicDataCacheRead('tour:lite');
      if (Array.isArray(lite)) publicDataCacheWrite('tour:lite', keepRows(lite));
      const full = publicDataCacheRead('tour:full');
      if (Array.isArray(full)) publicDataCacheWrite('tour:full', keepRows(full));
    }
    const rawLite = JSON.parse(localStorage.getItem(LITE_ROWS_CACHE_KEY) || 'null');
    if (Array.isArray(rawLite)) localStorage.setItem(LITE_ROWS_CACHE_KEY, JSON.stringify(keepRows(rawLite)));
    const snapshot = JSON.parse(localStorage.getItem(OFFLINE_TOUR_SNAPSHOT_KEY) || 'null');
    if (snapshot && Array.isArray(snapshot.rows)) {
      const nextRows = keepRows(snapshot.rows);
      if (nextRows !== snapshot.rows && nextRows.length !== snapshot.rows.length) {
        localStorage.setItem(OFFLINE_TOUR_SNAPSHOT_KEY, JSON.stringify({ ...snapshot, rows: nextRows }));
      }
    }
  } catch (e) { /* 缓存清理失败不影响页面 */ }
  return changed;
}
window.stripPlaceholderRowsFromTourCaches = stripPlaceholderRowsFromTourCaches;

function cleanupPosterlessDuplicateShows() {
  const targets = collectPosterlessDuplicateShows();
  if (!targets.length) return { ids: [], removed: 0 };
  const ids = targets.map(entry => entry.id);
  const removed = removeTourShowRecordsByIds(ids);
  if (removed && typeof renderLoadedTourData === 'function') renderLoadedTourData();
  return { ids, removed };
}

window.showHasPoster = showHasPoster;
window.collectPosterlessDuplicateShows = collectPosterlessDuplicateShows;
window.removeTourShowRecordsByIds = removeTourShowRecordsByIds;
window.cleanupPosterlessDuplicateShows = cleanupPosterlessDuplicateShows;

function filterVisibleShowRecords(list) {
  return (Array.isArray(list) ? list : []).filter(item => {
    if (!item) return false;
    if (isHiddenMarkerItem(item) || isDeletedTourItem(item)) return false;
    // 云端真实记录一律保留：字段异常（日期 / 分类 / 场馆占位）由渲染层兜底，
    // 绝不因为占位场馆或缺字段就把整条演出记录过滤丢弃
    const hasCloudId = item.cloudId != null && String(item.cloudId).trim() !== '';
    if (hasCloudId) return true;
    return !isOcrPlaceholderTour(item);
  });
}

// 管理员保存后原地刷新：只改内存与缓存，整页重载 / 重新拉全表一律不做
function applyAdminShowRowPatch(id, patch) {
  const target = String(id == null ? '' : id);
  if (!target || !patch) return;
  const applyItem = (item, isArchive) => {
    if (!item || String(item.cloudId) !== target) return;
    if (patch.title) {
      const parts = String(patch.title).split('|');
      if (isArchive || parts[0] === 'ARCHIVE') {
        if (parts.length >= 4) {
          item.artist = parts[1] || item.artist;
          item.title = parts[2] || item.title;
          item.showDate = parts[3] || item.showDate;
          item.year = String(item.showDate || '').slice(0, 4) || item.year;
        }
      } else if (parts.length >= 4) {
        item.artist = parts[0] || item.artist;
        item.city = parts[1] || item.city;
        item.venue = parts[2] || item.venue;
        item.show_date = parts[3] || item.show_date;
      }
    }
    if (patch.ticket_time) {
      // 标题里已经带了演出日期（含 2026-12-05 ~ 2026-12-06 这类连开区间）时，
      // 不能再被 ticket_time（单日 / 开票时间）覆盖，否则编辑保存后日期会被截成单日
      if (!patch.title) {
        if (isArchive) item.showDate = String(patch.ticket_time).slice(0, 10) || item.showDate;
        else item.show_date = String(patch.ticket_time).replace('T', ' ').slice(0, 16) || item.show_date;
      }
    }
    // 日期字段统一规范化：date / show_date 只留 YYYY-MM-DD，连开结束日写 endDate。
    // patch 带 endDate（含空串）时必须同步，否则清空结束日后页面仍会显示旧的两天区间。
    if (Object.prototype.hasOwnProperty.call(patch, 'endDate')) {
      item.endDate = String(patch.endDate == null ? '' : patch.endDate).slice(0, 10);
    }
    const rawDate = isArchive ? item.showDate : item.show_date;
    if (rawDate) {
      const dateInfo = normalizeShowDateFields(rawDate, item.endDate);
      if (dateInfo.date) {
        if (isArchive) item.showDate = dateInfo.date;
        else item.show_date = dateInfo.date;
        item.date = dateInfo.date;
      }
      if (dateInfo.endDate) item.endDate = dateInfo.endDate;
    }
    if (patch.status != null && typeof normalizeShowLifecycleStatus === 'function') {
      item.status = normalizeShowLifecycleStatus(patch.status);
    }
    if (patch.platform) {
      let meta = {};
      const raw = String(patch.platform);
      const json = raw.startsWith('ARCHIVE:') ? raw.slice(8) : (raw.startsWith('META:') ? raw.slice(5) : raw);
      try { meta = JSON.parse(json); } catch (e) { meta = {}; }
      if (!meta || typeof meta !== 'object') meta = {};
      if (meta.showFormat || meta.show_format) item.showFormat = normalizeShowFormat(meta.showFormat || meta.show_format);
      if (typeof meta.theme === 'string' && meta.theme.trim()) {
        item.theme = meta.theme.trim();
        if (Object.prototype.hasOwnProperty.call(item, 'seriesKey')) item.seriesKey = item.theme;
      }
      if (Array.isArray(meta.rounds)) item.rounds = meta.rounds;
      const metaEnd = String(meta.endDate || meta.end_date || '').slice(0, 10);
      if (Object.prototype.hasOwnProperty.call(meta, 'endDate') || Object.prototype.hasOwnProperty.call(meta, 'end_date')) {
        item.endDate = metaEnd;
      }
      if (Object.prototype.hasOwnProperty.call(meta, 'showTime') || Object.prototype.hasOwnProperty.call(meta, 'show_time')) {
        item.showTime = typeof normalizeShowClockText === 'function'
          ? normalizeShowClockText(meta.showTime || meta.show_time || '')
          : String(meta.showTime || meta.show_time || '').trim();
      }
      if (Object.prototype.hasOwnProperty.call(meta, 'slot') || Object.prototype.hasOwnProperty.call(meta, 'time_slot')) {
        item.slot = String(meta.slot || meta.time_slot || '').trim();
      }
      if (Object.prototype.hasOwnProperty.call(meta, 'venue')) item.venue = String(meta.venue || '').trim();
      if (Object.prototype.hasOwnProperty.call(meta, 'prices')) item.prices = String(meta.prices || '').trim();
      if (Object.prototype.hasOwnProperty.call(meta, 'merchBooth')) item.merchBooth = String(meta.merchBooth || '').trim();
      if (Object.prototype.hasOwnProperty.call(meta, 'merchBoothImgs')) {
        item.merchBoothImgs = Array.isArray(meta.merchBoothImgs) ? meta.merchBoothImgs : [];
      }
      if (meta.perks && typeof meta.perks === 'object') item.perks = meta.perks;
      if (typeof pickPosterUrl === 'function') item.posterUrl = pickPosterUrl(meta, { title: patch.title || '', platform: raw });
      item.originalPosterUrl = meta.original_poster_url || meta.originalPosterUrl || '';
      item.rescheduleNote = meta.reschedule_note || meta.rescheduleNote || '';
      // 海报构图：随云端补丁同步回内存，保存后无需刷新即生效
      item.posterPosition = String(meta.posterPosition || meta.poster_position || '').trim();
      item.posterScale = Number(meta.posterScale || meta.poster_scale || 1) || 1;
      if (typeof pickSeatMapUrl === 'function') {
        item.seatUrl = pickSeatMapUrl(meta, { title: patch.title || '', platform: raw });
        item.hasSeatMap = Boolean(item.seatUrl);
      }
      if (typeof pickTransportText === 'function') item.transport = pickTransportText(meta, { title: patch.title || '', platform: raw });
      if (Object.prototype.hasOwnProperty.call(meta, 'transportImgs')) {
        item.transportImgs = Array.isArray(meta.transportImgs) ? meta.transportImgs : [];
      }
      if (Object.prototype.hasOwnProperty.call(meta, 'entryGuide') || Object.prototype.hasOwnProperty.call(meta, 'entry_guide')) {
        item.entryGuide = String(meta.entryGuide || meta.entry_guide || '').trim();
      }
      if (Object.prototype.hasOwnProperty.call(meta, 'entryImgs')) {
        item.entryImgs = Array.isArray(meta.entryImgs) ? meta.entryImgs : [];
      }
      if (typeof pickExitGuideText === 'function') item.exitGuide = pickExitGuideText(meta, { title: patch.title || '', platform: raw });
      const category = normalizeShowCategory(
        meta.category || meta.subType || '',
        `${item.title || item.city || ''} ${item.venue || ''} ${meta.theme || ''}`
      );
      item.subType = category;
      item.category = category;
      item.showFormat = normalizeShowFormat(meta.showFormat || meta.show_format || item.show_format);
      item.categoryRaw = String(meta.category || meta.subType || '');
    }
  };
  (AppState.cloudTickets || []).forEach(item => applyItem(item, false));
  (AppState.cloudArchives || []).forEach(item => applyItem(item, true));

  // 同步轻量缓存与完整快照，避免下一次进页面又拿回旧标题 / 旧状态
  try {
    const patchRow = r => (String(r.id) === target
      ? { ...r, ...(patch.title ? { title: patch.title } : {}), ...(patch.ticket_time ? { ticket_time: patch.ticket_time } : {}), ...(patch.status ? { status: patch.status } : {}), ...(patch.platform ? { platform: patch.platform } : {}) }
      : r);
    if (typeof publicDataCacheRead === 'function' && typeof publicDataCacheWrite === 'function') {
      const lite = publicDataCacheRead('tour:lite');
      if (Array.isArray(lite)) publicDataCacheWrite('tour:lite', lite.map(patchRow));
      const full = publicDataCacheRead('tour:full');
      if (Array.isArray(full)) publicDataCacheWrite('tour:full', full.map(patchRow));
    }
    const rawLite = JSON.parse(localStorage.getItem(LITE_ROWS_CACHE_KEY) || 'null');
    if (Array.isArray(rawLite)) localStorage.setItem(LITE_ROWS_CACHE_KEY, JSON.stringify(rawLite.map(patchRow)));
  } catch (e) { /* 缓存失败不影响页面 */ }
}

// 重新渲染列表但保持当前滚动位置与筛选状态
function renderShowViewsPreservingScroll() {
  const y = window.scrollY;
  renderLoadedTourData();
  window.scrollTo({ top: y, behavior: 'auto' });
}

window.applyAdminShowRowPatch = applyAdminShowRowPatch;
window.renderShowViewsPreservingScroll = renderShowViewsPreservingScroll;
window.getDeletedTourIds = getDeletedTourIds;
window.rememberDeletedTourId = rememberDeletedTourId;
window.isDeletedTourItem = isDeletedTourItem;
window.removeTourShowLocalById = removeTourShowLocalById;
window.removeTourRecordLocally = removeTourRecordLocally;

function removeAdminShowRowLocal(id) {
  const target = String(id == null ? '' : id);
  if (!target) return;
  const hit = [...(AppState.cloudTickets || []), ...(AppState.cloudArchives || [])]
    .find(x => x && [x.cloudId, x.id].some(v => String(v == null ? '' : v) === target));
  if (typeof removeOCRBatchDraftsByMatch === 'function') {
    removeOCRBatchDraftsByMatch({
      id: target,
      title: hit ? (hit.title || hit.city || '') : '',
      date: hit ? (hit.showDate || hit.show_date || '') : ''
    });
  }
  AppState.cloudTickets = (AppState.cloudTickets || []).filter(t => String(t.cloudId) !== target);
  AppState.cloudArchives = (AppState.cloudArchives || []).filter(a => String(a.cloudId) !== target);
  try {
    const patchRows = rows => (Array.isArray(rows) ? rows.filter(r => String(r.id) !== target) : rows);
    if (typeof publicDataCacheRead === 'function' && typeof publicDataCacheWrite === 'function') {
      const lite = publicDataCacheRead('tour:lite');
      if (Array.isArray(lite)) publicDataCacheWrite('tour:lite', patchRows(lite));
      const full = publicDataCacheRead('tour:full');
      if (Array.isArray(full)) publicDataCacheWrite('tour:full', patchRows(full));
    }
    const rawLite = JSON.parse(localStorage.getItem(LITE_ROWS_CACHE_KEY) || 'null');
    if (Array.isArray(rawLite)) localStorage.setItem(LITE_ROWS_CACHE_KEY, JSON.stringify(patchRows(rawLite)));
  } catch (e) { /* ignore */ }
}
window.removeAdminShowRowLocal = removeAdminShowRowLocal;

// 兜底：若云端档案表没有 ARCHIVE 行，则把已落幕的票务记录补成档案，保证「往日演出」不空
function ensureArchiveFallbackFromTickets() {
  const archives = Array.isArray(AppState.cloudArchives) ? AppState.cloudArchives : [];
  if (archives.length) return archives;
  const tickets = Array.isArray(AppState.cloudTickets) ? AppState.cloudTickets : [];
  if (!tickets.length) return archives;
  const ended = tickets.filter(item => {
    if (!item) return false;
    const dateText = String(item.show_date || item.showDate || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateText)) return false;
    if (typeof isShowEnded === 'function') {
      try { return Boolean(isShowEnded(item)); } catch (e) { /* ignore */ }
    }
    const ts = new Date(`${dateText}T23:59:59`).getTime();
    return Number.isFinite(ts) && ts < Date.now();
  }).map(item => ({
    ...item,
    title: item.title || item.city || '往日场次',
    showDate: String(item.show_date || item.showDate || '').slice(0, 10),
    showTime: item.showTime || item.show_time || '',
    year: String(item.show_date || item.showDate || '').slice(0, 4),
    archivedFromTicket: true,
    derivedArchive: true
  }));
  if (ended.length) AppState.cloudArchives = ended;
  return AppState.cloudArchives;
}

function renderLoadedTourData() {
  try { ensureArchiveFallbackFromTickets(); } catch (e) { console.warn('archive fallback failed:', e); }
  // 日期优先：缓存 / 云端里被存成档案的未来场次，渲染前先挪回近期演出
  try { repartitionFutureArchivesToTickets(); } catch (e) { console.warn('future archive repartition failed:', e); }
  // 内置无海报占位卡片：渲染前彻底剔除，且不再从缓存复活
  try { purgePhantomPlaceholderShows(); } catch (e) { console.warn('phantom placeholder purge failed:', e); }
  // 各渲染器互相隔离：任一区块出错都不能连累其它区块（尤其不能拖垮往日档案）
  const run = (name, fn) => {
    if (typeof fn !== 'function') return;
    try { fn(); } catch (e) { console.warn(`render step failed: ${name}`, e); }
  };
  run('themeQuickBar', typeof renderThemeQuickBar === 'function' ? renderThemeQuickBar : null);
  run('tourCards', typeof renderTourCards === 'function' ? renderTourCards : null);
  run('archiveYearOptions', typeof updateArchiveYearOptions === 'function' ? updateArchiveYearOptions : null);
  run('archiveTimeline', typeof renderArchiveTimeline === 'function' ? renderArchiveTimeline : null);
  run('upcomingMiniTimeline', typeof renderUpcomingMiniTimeline === 'function' ? renderUpcomingMiniTimeline : null);
  run('homeDashboard', typeof renderHomeDashboard === 'function' ? renderHomeDashboard : null);
  run('adminTodoQueue', typeof renderAdminTodoQueue === 'function' ? renderAdminTodoQueue : null);
  renderShowsFallbackBanner();
  // 数据加载后校准分类：把历史误判成「周年派对」的 CHILL PARTY / 万能狂欢派对 场次纠正回巡演
  if (!AppState.showsFallbackMode && typeof window.reconcileAnniversaryCategoryMisclassifications === 'function') {
    setTimeout(() => {
      try { window.reconcileAnniversaryCategoryMisclassifications(); } catch (e) { /* 校准失败不影响渲染 */ }
    }, 0);
  }
  // 数据加载后校准日期：把 title 里的「2026-12-05 ~ 2026-12-06」拆成 date + endDate 并写回云端
  if (!AppState.showsFallbackMode && typeof window.reconcileInvalidShowDateRecords === 'function') {
    setTimeout(() => {
      try { window.reconcileInvalidShowDateRecords(); } catch (e) { /* 校准失败不影响渲染 */ }
    }, 0);
  }
  try {
    document.dispatchEvent(new CustomEvent('onerland:tour-data-loaded'));
  } catch (e) { /* 事件广播失败不影响渲染 */ }
}

let tourLoadSeq = 0;
function applyTourRowsToState(rows) {
  window.__homeTourDataReady = true;
  try { if (Array.isArray(rows) && rows.length) localStorage.setItem('onerland_home_data_cache_v1', '1'); } catch (e) { /* ignore */ }
  const nextState = buildTourStateFromRows(rows);
  AppState.cloudTickets = filterVisibleShowRecords(dedupeCloudShowList(nextState.tickets, false));
  AppState.cloudArchives = filterVisibleShowRecords(dedupeCloudShowList(nextState.archives, true));
  AppState.showLoadError = '';
  AppState.lastTourSyncAt = Date.now();
}

// 新增补录的早期演出默认只在管理员态合并展示，避免游客云端刷新后丢失静态快照里的补录记录
async function mergeAdminFallbackShowRows(rows) {
  const list = Array.isArray(rows) ? rows : [];
  try {
    if (!(typeof canEditContent === 'function' && canEditContent())) return list;
  } catch (e) { return list; }
  try {
    const snapRows = await loadShowsFallbackRows();
    if (!Array.isArray(snapRows) || !snapRows.length) return list;
    const seen = new Set(list.map(row => {
      return String(row && row.id != null ? row.id : '').trim();
    }).filter(Boolean));
    const extra = snapRows.filter(row => {
      const id = String(row && row.id != null ? row.id : '').trim();
      return id && !seen.has(id);
    });
    return extra.length ? list.concat(extra) : list;
  } catch (e) { return list; }
}

// 快照优先渲染之后，用极小响应的版本号接口判断云端是否有更新；有更新才静默拉一次全量。
let tourBackgroundRefreshStarted = false;
function maybeRefreshTourInBackground() {
  if (tourBackgroundRefreshStarted) return;
  tourBackgroundRefreshStarted = true;
  try {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    if (typeof window.isSupabaseQuotaBlocked === 'function' && window.isSupabaseQuotaBlocked()) return;
  } catch (e) { return; }
  window.setTimeout(async () => {
    try {
      if (typeof window.isSupabaseQuotaBlocked === 'function' && window.isSupabaseQuotaBlocked()) return;
      const version = await fetchContentVersion();
      if (!version) return;
      const cached = readShowsPayloadCache();
      if (cached && String(cached.v) === String(version)) return;
      const rows = await fetchTicketRowsFromCloud();
      if (!Array.isArray(rows) || !rows.length) return;
      const mergedRows = await mergeAdminFallbackShowRows(rows);
      const before = (AppState.cloudTickets || []).length + (AppState.cloudArchives || []).length;
      applyTourRowsToState(mergedRows);
      const after = (AppState.cloudTickets || []).length + (AppState.cloudArchives || []).length;
      // 数据量没变化就不重绘，避免打断用户正在看的内容
      if (before && before === after && mergedRows.length === rows.length) return;
      setShowsFallbackMode(false);
      renderLoadedTourData();
      if (typeof writeOfflineTourSnapshot === 'function') writeOfflineTourSnapshot(rows);
    } catch (e) { /* 静默失败：保持快照视图，下一次进入再试 */ }
  }, 1500);
}
window.maybeRefreshTourInBackground = maybeRefreshTourInBackground;

async function loadTourData(force) {
  force = Boolean(force);
  const loadSeq = ++tourLoadSeq;
  if (typeof window.updateAuthButtonUI === 'function') {
    window.updateAuthButtonUI();
  }

  const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
  const isQuotaLocked = typeof window.isSupabaseQuotaBlocked === 'function' && window.isSupabaseQuotaBlocked();

  // P1.3 降级顺序：本地快照 > IndexedDB > 云端（配额恢复前，常规访问直接走本地快照，零云端批量拉取）
  if (!force) {
    // 第 1 层：本地静态快照 data/shows-fallback.json
    const snapRows = await loadShowsFallbackRows();
    if (Array.isArray(snapRows) && snapRows.length) {
      applyTourRowsToState(snapRows);
      setShowsFallbackMode(true);
      renderLoadedTourData();
      if (window.OnerShowsIDB && typeof window.OnerShowsIDB.saveShows === 'function') {
        window.OnerShowsIDB.saveShows(snapRows);
      }
      maybeRefreshTourInBackground();
      return;
    }
    // 第 2 层：IndexedDB 本地缓存
    if (window.OnerShowsIDB && typeof window.OnerShowsIDB.getShows === 'function') {
      const idbRows = await window.OnerShowsIDB.getShows();
      if (Array.isArray(idbRows) && idbRows.length) {
        applyTourRowsToState(idbRows);
        setShowsFallbackMode(true);
        renderLoadedTourData();
        maybeRefreshTourInBackground();
        return;
      }
    }
    // 额外本地兜底：localStorage 离线快照
    const lsRows = readOfflineTourSnapshot() || publicDataCacheReadStale('tour:full');
    if (Array.isArray(lsRows) && lsRows.length) {
      applyTourRowsToState(lsRows);
      renderLoadedTourData();
      return;
    }
  } else {
    publicDataCacheClearAll();
    try { localStorage.removeItem(LITE_ROWS_CACHE_KEY); } catch (e) { /* ignore */ }
    if (typeof loadContributorCredits === 'function') loadContributorCredits(true);
    // 手动强刷时若离线或处于 402 5 分钟熔断锁内，直接明确提示并用本地快照/IDB 兜底
    if (isOffline || isQuotaLocked) {
      const fallbackRows = (await loadShowsFallbackRows()).length
        ? await loadShowsFallbackRows()
        : ((window.OnerShowsIDB && await window.OnerShowsIDB.getShows()) || readOfflineTourSnapshot() || []);
      if (fallbackRows.length) {
        applyTourRowsToState(fallbackRows);
        setShowsFallbackMode(true);
        renderLoadedTourData();
      }
      if (typeof window.classifyHttpError === 'function' && typeof window.showStatusDialog === 'function') {
        const c = window.classifyHttpError(isQuotaLocked ? 402 : 0, isOffline ? { isOffline: true } : null, '演出数据');
        window.showStatusDialog(c.title, c.message, { code: c.code });
      }
      return;
    }
  }

  // 进入云端层（仅在本地快照与 IDB 均为空，或用户主动在线强制刷新且未熔断时触发）
  AppState.cloudTickets = [];
  AppState.cloudArchives = [];
  renderLoadedTourData();

  if (typeof SUPABASE_URL === 'undefined' || !SUPABASE_URL) {
    AppState.showLoadError = '暂时加载失败，请稍后点击刷新重试';
    renderLoadedTourData();
    return;
  }

  // ===== 阶段零：10 分钟内直接使用完整快照，访客刷新 / 切页不再重复拉取 =====
  const cachedFull = publicDataCacheRead('tour:full');
  if (Array.isArray(cachedFull) && cachedFull.length) {
    applyTourRowsToState(cachedFull);
    const cachedPrune = typeof cleanupPosterlessDuplicateShows === 'function'
      ? cleanupPosterlessDuplicateShows()
      : null;
    renderLoadedTourData();
    const cachedIds = (cachedPrune && cachedPrune.ids) || [];
    writeOfflineTourSnapshot(cachedIds.length
      ? cachedFull.filter(row => !cachedIds.includes(String(row && row.id)))
      : cachedFull);
    return;
  }

  let liteOk = false;
  const cachedLite = publicDataCacheRead('tour:lite');
  if (Array.isArray(cachedLite) && cachedLite.length) {
    const cachedRichRows = publicDataCacheReadStale('tour:full') || readOfflineTourSnapshot();
    applyTourRowsToState(mergeTourSnapshotPlatforms(cachedLite, cachedRichRows));
    liteOk = true;
    renderLoadedTourData();
  }

  if (isOffline) {
    const offlineRows = (await loadShowsFallbackRows())
      || (window.OnerShowsIDB && await window.OnerShowsIDB.getShows())
      || readOfflineTourSnapshot()
      || publicDataCacheReadStale('tour:full')
      || publicDataCacheReadStale('tour:lite');
    if (Array.isArray(offlineRows) && offlineRows.length) {
      applyTourRowsToState(offlineRows);
      renderLoadedTourData();
      return;
    }
    if (liteOk) return;
    AppState.showLoadError = '当前处于离线状态，且本机暂无演出缓存';
    renderLoadedTourData();
    return;
  }

  // ===== 首屏兜底：即使在线但网络很慢，也先用本机快照秒开，再由网络结果覆盖 =====
  if (!liteOk) {
    const staleRows = readOfflineTourSnapshot()
      || publicDataCacheReadStale('tour:full')
      || publicDataCacheReadStale('tour:lite');
    if (Array.isArray(staleRows) && staleRows.length) {
      const staleState = buildTourStateFromRows(staleRows);
      AppState.cloudTickets = filterVisibleShowRecords(dedupeCloudShowList(staleState.tickets, false));
      AppState.cloudArchives = filterVisibleShowRecords(dedupeCloudShowList(staleState.archives, true));
      AppState.showLoadError = '';
      liteOk = true;
      renderLoadedTourData();
    }
  }

  // ===== 阶段二：只取轻量字段（id/title/时间），先把文字与功能渲染出来 =====
  // platform 里塞了大量 base64 海报，整表查询可达 20s+；首屏绝不等它。
  try {
    const liteRows = await fetchTicketRowsLite();
    if (liteRows.length) publicDataCacheWrite('tour:lite', liteRows);
    try { localStorage.setItem(LITE_ROWS_CACHE_KEY, JSON.stringify(liteRows)); } catch (e) { /* 配额满忽略 */ }
    // 新轻量结果不能覆盖本机已有的海报 / 票价 / 座位图 / 开票轮次，等待完整数据期间也保留详情。
    const cachedRichRows = publicDataCacheReadStale('tour:full') || readOfflineTourSnapshot();
    const adminLiteRows = await mergeAdminFallbackShowRows(liteRows);
    const liteState = buildTourStateFromRows(mergeTourSnapshotPlatforms(adminLiteRows, cachedRichRows));
    AppState.cloudTickets = filterVisibleShowRecords(dedupeCloudShowList(liteState.tickets, false));
    AppState.cloudArchives = filterVisibleShowRecords(dedupeCloudShowList(liteState.archives, true));
    AppState.showLoadError = '';
    AppState.lastTourSyncAt = Date.now();
    liteOk = true;
    renderLoadedTourData();

  } catch (e) {
    console.warn('loadTourData lite failed:', e);
    const offlineRows = readOfflineTourSnapshot();
    if (offlineRows) {
      const offlineState = buildTourStateFromRows(offlineRows);
      AppState.cloudTickets = filterVisibleShowRecords(dedupeCloudShowList(offlineState.tickets, false));
      AppState.cloudArchives = filterVisibleShowRecords(dedupeCloudShowList(offlineState.archives, true));
      AppState.showLoadError = '';
      liteOk = true;
      renderLoadedTourData();
    }
  }

  // ===== 阶段三：后台补全海报/交通/座位等重字段，到了再就地刷新 =====
  try {
    const rawList = await fetchTicketRows((firstRows) => {
      if (loadSeq !== tourLoadSeq) return;
      const quickState = buildTourStateFromRows(firstRows);
      AppState.cloudTickets = filterVisibleShowRecords(dedupeCloudShowList(quickState.tickets, false));
      AppState.cloudArchives = filterVisibleShowRecords(dedupeCloudShowList(quickState.archives, true));
      AppState.showLoadError = '';
      renderLoadedTourData();
    });
    if (loadSeq !== tourLoadSeq) return;
    const list = await mergeAdminFallbackShowRows(rawList);
    const fullState = buildTourStateFromRows(list);
    AppState.cloudTickets = filterVisibleShowRecords(dedupeCloudShowList(fullState.tickets, false));
    AppState.cloudArchives = filterVisibleShowRecords(dedupeCloudShowList(fullState.archives, true));
    AppState.showLoadError = '';
    AppState.lastTourSyncAt = Date.now();
    // 静态兜底数据不回写完整缓存，避免下次启动把只读快照误当成云端新数据。
    if (!AppState.showsFallbackMode) {
      publicDataCacheWrite('tour:full', rawList);
      // 云端完整数据到位后清掉空海报重复场次（同城同日同专题，仅保留带海报的一条）
      const fullPrune = typeof cleanupPosterlessDuplicateShows === 'function'
        ? cleanupPosterlessDuplicateShows()
        : null;
      const prunedIds = (fullPrune && fullPrune.ids) || [];
      writeOfflineTourSnapshot(prunedIds.length
        ? rawList.filter(row => !prunedIds.includes(String(row && row.id)))
        : rawList);
    }
  } catch (err) {
    const fallbackRows = readOfflineTourSnapshot() || publicDataCacheReadStale('tour:full');
    if (Array.isArray(fallbackRows) && fallbackRows.length) {
      const fallbackState = buildTourStateFromRows(fallbackRows);
      AppState.cloudTickets = filterVisibleShowRecords(dedupeCloudShowList(fallbackState.tickets, false));
      AppState.cloudArchives = filterVisibleShowRecords(dedupeCloudShowList(fallbackState.archives, true));
      AppState.showLoadError = '';
      console.warn('loadTourData full failed, 已回退本地离线快照:', err);
      renderLoadedTourData();
      return;
    }
    if (!liteOk) {
      AppState.cloudTickets = [];
      AppState.cloudArchives = [];
      AppState.showLoadError = (err && err.message) || '网络请求失败';
      console.error('loadTourData failed:', err);
    } else {
      console.warn('loadTourData full failed, 保留轻量数据:', err);
    }
  }

  renderLoadedTourData();
}

// ================= 本地属性与自定义标签管理 =================
function getFanPrefState() {
  const defaultPref = {
    biasType: 'group',
    biasMembers: [],
    customTags: [],
    autoFilterShows: false
  };
  try {
    const saved = JSON.parse(localStorage.getItem('onerland_fan_pref_v1') || 'null');
    if (saved && typeof saved === 'object') {
      AppState.fanPref = { ...defaultPref, ...saved };
    } else if (!AppState.fanPref) {
      AppState.fanPref = defaultPref;
    }
  } catch (e) {
    AppState.fanPref = defaultPref;
  }
  return AppState.fanPref;
}

function saveFanPrefState(patch = {}) {
  const cur = getFanPrefState();
  AppState.fanPref = { ...cur, ...patch };
  localStorage.setItem('onerland_fan_pref_v1', JSON.stringify(AppState.fanPref));
  if (typeof syncGlobalFanTheme === 'function') syncGlobalFanTheme();
  if (typeof renderTourCards === 'function') renderTourCards();
  if (typeof renderLocalFanPrefBox === 'function') renderLocalFanPrefBox();
}

window.saveFanPrefState = saveFanPrefState;
window.getFanPrefState = getFanPrefState;



// ================= 访客身份：匿名会话优先，缺失时落本地 device_id =================
const DEVICE_ID_KEY = 'onerland_device_id_v1';
const GUEST_NICKNAME_KEY = 'onerland_guest_nickname_v1';

function getDeviceId() {
  try {
    let id = localStorage.getItem(DEVICE_ID_KEY);
    if (!id) {
      id = (typeof crypto !== 'undefined' && crypto.randomUUID)
        ? crypto.randomUUID()
        : `dev-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      localStorage.setItem(DEVICE_ID_KEY, id);
    }
    return id;
  } catch (e) {
    return 'device-fallback';
  }
}

function getGuestNickname() {
  try { return localStorage.getItem(GUEST_NICKNAME_KEY) || ''; } catch (e) { return ''; }
}

// 昵称「待云端同步」标记：云端额度/网络异常时先存本机，恢复后自动补登记
const GUEST_NICKNAME_PENDING_KEY = 'onerland_guest_nickname_pending_v1';

function isGuestNicknamePending() {
  try { return localStorage.getItem(GUEST_NICKNAME_PENDING_KEY) === '1'; } catch (e) { return false; }
}

function setGuestNicknamePending(pending) {
  try {
    if (pending) localStorage.setItem(GUEST_NICKNAME_PENDING_KEY, '1');
    else localStorage.removeItem(GUEST_NICKNAME_PENDING_KEY);
  } catch (e) { /* 忽略存储失败 */ }
  return Boolean(pending);
}

function saveGuestNickname(name) {
  const clean = String(name || '').trim().slice(0, 16);
  try {
    if (clean) localStorage.setItem(GUEST_NICKNAME_KEY, clean);
    else {
      localStorage.removeItem(GUEST_NICKNAME_KEY);
      localStorage.removeItem(GUEST_NICKNAME_PENDING_KEY);
    }
  } catch (e) { /* 忽略存储失败 */ }
  return clean;
}

// 全站统一匿名访客 hash：优先复用既有点赞 / 投票 hash，避免生成第二套身份
const VISITOR_HASH_KEY = 'onerland_visitor_hash_v1';
const VISITOR_HASH_LEGACY_KEYS = ['onerland_fanchant_voter_hash_v1'];

function getVisitorHash() {
  try {
    const saved = String(localStorage.getItem(VISITOR_HASH_KEY) || '').trim();
    if (/^[a-z0-9-]{8,64}$/i.test(saved)) return saved;

    for (const key of VISITOR_HASH_LEGACY_KEYS) {
      const legacy = String(localStorage.getItem(key) || '').trim();
      if (/^[a-z0-9-]{8,64}$/i.test(legacy)) {
        localStorage.setItem(VISITOR_HASH_KEY, legacy);
        return legacy;
      }
    }

    let hash = '';
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
      const bytes = new Uint8Array(16);
      crypto.getRandomValues(bytes);
      hash = Array.from(bytes).map(byte => byte.toString(16).padStart(2, '0')).join('');
    } else {
      hash = `${Date.now().toString(16)}${Math.random().toString(16).slice(2)}`.padEnd(32, '0').slice(0, 32);
    }
    localStorage.setItem(VISITOR_HASH_KEY, hash);
    return hash;
  } catch (e) {
    return `device-${getDeviceId()}`;
  }
}

// 登录账号标识：用于把昵称绑定到账号，实现手机 / 电脑共用同一个昵称
function getAccountKey() {
  try {
    const session = typeof getStoredSession === 'function' ? getStoredSession() : null;
    const user = session && session.user;
    if (!user) return '';
    if (user.id) return `id:${user.id}`;
    if (user.email) return `email:${String(user.email).trim().toLowerCase()}`;
  } catch (e) { /* ignore */ }
  return '';
}

// 前端本地预校验：长度 + 官方/艺人保留词 + 敏感词归一化拦截
function validateVisitorNicknameLocal(rawName) {
  const name = String(rawName || '').trim();
  if (!name) return { ok: false, message: '昵称需为 1～16 个字符' };
  if (/[\u0000-\u001f\u007f]/.test(name)) {
    return { ok: false, message: '昵称需为 1～16 个字符，请勿输入换行或控制符号' };
  }
  if (Array.from(name).length > 16) return { ok: false, message: '昵称最多 16 个字符' };

  const compact = name.toLowerCase().replace(/[\s\u3000.·•_\-—－]+/g, '');
  const sensitivePattern = /(官方|管理员|客服|版主|超话主持|工作室|官微|admin|administrator|oner|坤音|岳岳|木子洋|灵超|岳明辉|李振洋|李英超|pinkray|kwin|didi)/i;
  const adPattern = /(加微信|加v|vx|代购|出售|收购|私聊|扫码|二维码|兼职|返利|博彩|赌博|贷款|发票|办证|刷单|推广|广告|加群|qq群|点击链接)/i;
  const insultPattern = /(傻逼|煞笔|智障|脑残|贱人|婊子|去死|死全家|色情|约炮|裸聊|操你|滚蛋)/i;
  const illegalPattern = /(反动|颠覆国家|分裂国家|恐怖主义|邪教|政治敏感)/i;

  if (sensitivePattern.test(compact) || adPattern.test(compact) || insultPattern.test(compact) || illegalPattern.test(compact)) {
    return { ok: false, message: '昵称包含敏感词或官方/艺人保留词，请修改后再试' };
  }
  return { ok: true, message: '', nickname: name };
}

async function claimVisitorNickname(name, visitorHash) {
  const payload = {
    p_nickname: String(name || '').trim(),
    p_visitor_hash: String(visitorHash || getVisitorHash()).trim(),
    p_account_key: getAccountKey()
  };
  const post = body => fetch(`${SUPABASE_URL}/rest/v1/rpc/claim_visitor_nickname`, {
    method: 'POST',
    headers: SB_HEADERS,
    body: JSON.stringify(body)
  });
  let res = await post(payload);
  let data = null;
  try { data = await res.json(); } catch (e) { data = null; }
  // 数据库还没执行账号绑定迁移时，退回旧的两参数签名，保证昵称仍能保存
  if (!res.ok && (res.status === 404 || (data && /p_account_key|schema cache|function/i.test(String(data.message || data.hint || ''))))) {
    res = await post({ p_nickname: payload.p_nickname, p_visitor_hash: payload.p_visitor_hash });
    try { data = await res.json(); } catch (e) { data = null; }
  }
  if (!res.ok) {
    const message = (data && (data.message || data.hint || data.msg)) || '昵称云端校验失败，请稍后重试';
    throw new Error(message);
  }
  return data || { ok: false, message: '昵称云端校验失败，请稍后重试' };
}

// 登录后把本机已占用的昵称挂到账号上
async function bindVisitorNicknameAccount(visitorHash) {
  const accountKey = getAccountKey();
  if (!accountKey) return { ok: false };
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/bind_visitor_nickname_account`, {
    method: 'POST',
    headers: SB_HEADERS,
    body: JSON.stringify({
      p_visitor_hash: String(visitorHash || getVisitorHash()).trim(),
      p_account_key: accountKey
    })
  });
  let data = null;
  try { data = await res.json(); } catch (e) { data = null; }
  if (!res.ok) return { ok: false };
  return data || { ok: false };
}

// 读取账号昵称（换设备登录后自动恢复）
async function fetchVisitorNickname(visitorHash) {
  const accountKey = getAccountKey();
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/fetch_visitor_nickname`, {
    method: 'POST',
    headers: SB_HEADERS,
    body: JSON.stringify({
      p_visitor_hash: String(visitorHash || getVisitorHash()).trim(),
      p_account_key: accountKey
    })
  });
  let data = null;
  try { data = await res.json(); } catch (e) { data = null; }
  if (!res.ok) return { ok: false, nickname: '' };
  return data || { ok: false, nickname: '' };
}

// 全站媒体 / 参考链接归一化：B 站分享短文、独立 BV、裸域名统一清洗
function normalizeMediaUrl(raw) {
  let text = String(raw || '').trim();
  if (!text) return '';
  text = text.replace(/&amp;/gi, '&');

  const cleanToken = token => String(token || '')
    .trim()
    .replace(/[，。！？；：、）》】」』,.!?;:)\]}]+$/g, '');

  const isBilibiliUrl = url => {
    try {
      const host = new URL(url).hostname.toLowerCase();
      return host === 'b23.tv' || host.endsWith('.b23.tv') || host === 'bilibili.com' || host.endsWith('.bilibili.com');
    } catch (e) {
      return false;
    }
  };

  const withBilibiliQuery = (url, bv) => {
    try {
      const parsed = new URL(url);
      const page = parsed.searchParams.get('p');
      const start = parsed.searchParams.get('t');
      let out = `https://www.bilibili.com/video/${bv}`;
      const params = [];
      if (page) params.push(`p=${encodeURIComponent(page)}`);
      if (start) params.push(`t=${encodeURIComponent(start)}`);
      if (params.length) out += `?${params.join('&')}`;
      return out;
    } catch (e) {
      return `https://www.bilibili.com/video/${bv}`;
    }
  };

  const urlMatch = text.match(/https?:\/\/[^\s<>"'，。！？；：、）》】」』]+/i);
  if (urlMatch) {
    let url = cleanToken(urlMatch[0]);
    if (/^https?:\/\//i.test(url)) {
      const bv = url.match(/BV[0-9A-Za-z]{10}/);
      if (bv && isBilibiliUrl(url)) return withBilibiliQuery(url, bv[0]);
      return url;
    }
  }

  const bvMatch = text.match(/BV[0-9A-Za-z]{10}/);
  if (bvMatch) return `https://www.bilibili.com/video/${bvMatch[0]}`;

  if (/^\/\//.test(text)) return `https:${cleanToken(text)}`;

  const domainMatch = text.match(/(?:www\.)?(?:[a-z0-9-]+\.)+[a-z]{2,}(?:\/[^\s<>"']*)?/i);
  if (domainMatch) {
    let candidate = cleanToken(domainMatch[0]);
    candidate = `https://${candidate.replace(/^https?:\/\//i, '')}`;
    const bv = candidate.match(/BV[0-9A-Za-z]{10}/);
    if (bv && isBilibiliUrl(candidate)) return withBilibiliQuery(candidate, bv[0]);
    return candidate;
  }

  return text;
}

function normalizeMediaUrlInput(input) {
  if (!input) return '';
  const normalized = normalizeMediaUrl(input.value);
  if (normalized && normalized !== input.value) input.value = normalized;
  return normalized;
}

// 投稿 / 反馈署名：选填，填写时复用昵称敏感词与官方保留词规则
function validateSubmitterNickname(rawName) {
  const name = String(rawName || '').trim().slice(0, 16);
  if (!name) return { ok: true, nickname: '' };
  const check = validateVisitorNicknameLocal(name);
  if (!check.ok) return { ok: false, nickname: '', message: check.message };
  return { ok: true, nickname: name };
}


function getGuestOwnerIdSync() {
  return AppState.guestOwnerId || AppState.anonymousOwnerId || `device:${getDeviceId()}`;
}

// ================= 同场搭子：云端公共表 + 本地兜底 =================
// 公共搭子表 public.concert_buddies（所有访客实时可见）
// 字段：event_id / device_id / nickname / fandom_type / member_tags / need_tags / contact_info / status
// 撤销/已找到均以 device_id 为权限边界，避免误删他人记录。
const BUDDY_TABLE = 'concert_buddies';
const BUDDY_STATUS_OPEN = 'open';
const BUDDY_STATUS_FOUND = 'found';
if (!window.buddyCloudCache) window.buddyCloudCache = {};

function buddyHeaders(extra) {
  const headers = Object.assign({
    'apikey': __onerSbKey(),
    'Content-Type': 'application/json',
    'Prefer': 'return=representation'
  }, extra || {});
  const session = typeof getStoredSession === 'function' ? getStoredSession() : null;
  const token = (session && session.access_token) || AppState.anonymousAccessToken || '';
  if (token) headers['Authorization'] = `Bearer ${token}`;
  return headers;
}

function toArray(value) {
  if (Array.isArray(value)) return value.filter(Boolean);
  if (typeof value === 'string' && value.trim()) {
    try {
      const parsed = JSON.parse(value);
      if (Array.isArray(parsed)) return parsed.filter(Boolean);
    } catch (e) { /* 纯文本 */ }
    return value.split(/[,，/|]/).map(x => x.trim()).filter(Boolean);
  }
  return [];
}

function normalizeBuddyRow(row) {
  const memberTags = toArray(row.member_tags);
  const fandomType = row.fandom_type || '团粉';
  const biasLabel = memberTags.length ? `${fandomType}(${memberTags.join('/')})` : fandomType;
  return {
    id: row.id,
    cloudId: String(row.event_id || ''),
    eventId: String(row.event_id || ''),
    ownerId: row.device_id || '',
    deviceId: row.device_id || '',
    nickname: row.nickname || '',
    biasLabel,
    fandomType,
    memberTags,
    tags: toArray(row.need_tags),
    isClaimed: row.is_claimed === true || row.is_claimed === 'true',
    note: row.public_note || row.note || '',
    contact: row.contact_info || '',
    theme: row.theme || '#64748b',
    status: row.status || BUDDY_STATUS_OPEN,
    createdAt: row.created_at ? new Date(row.created_at).toLocaleDateString() : ''
  };
}

// 读取同一场次的全部「寻找中」记录（按 event_id 倒序，服务端限制 50 条）
async function fetchBuddyIntents(eventId) {
  try {
    // 公共列表严格脱敏：绝不查询 contact_info
    // 优先读脱敏视图 concert_buddies_public，视图不存在时回退主表
    const COLS = 'id,event_id,device_id,nickname,fandom_type,member_tags,need_tags,status,created_at';
    const buildUrl = (table, cols) => `${SUPABASE_URL}/rest/v1/${table}?event_id=eq.${encodeURIComponent(eventId)}`
      + `&status=eq.${BUDDY_STATUS_OPEN}`
      + `&select=${cols}`
      + `&order=event_id.desc,id.desc&limit=50`;
    // 三级回退：视图+is_claimed → 主表+is_claimed → 主表（SQL 未执行时）
    let res = await fetch(buildUrl('concert_buddies_public', `${COLS},is_claimed`), { headers: buddyHeaders(), cache: 'no-store' });
    if (!res.ok) res = await fetch(buildUrl(BUDDY_TABLE, `${COLS},is_claimed`), { headers: buddyHeaders(), cache: 'no-store' });
    if (!res.ok) res = await fetch(buildUrl(BUDDY_TABLE, COLS), { headers: buddyHeaders(), cache: 'no-store' });
    if (!res.ok) return null;
    const rows = await res.json();
    if (!Array.isArray(rows)) return null;
    const list = rows.map(normalizeBuddyRow);
    window.buddyCloudCache[eventId] = list;
    return list;
  } catch (e) {
    return null;
  }
}

async function publishBuddyIntent(eventId, entry) {
  const deviceId = getDeviceId();
  const payload = {
    event_id: String(eventId),
    device_id: deviceId,
    nickname: (entry.nickname || getGuestNickname() || '').slice(0, 16) || null,
    fandom_type: entry.fandomType || entry.biasLabel || '团粉',
    member_tags: toArray(entry.memberTags || []),
    need_tags: toArray(entry.tags || []),
    public_note: (entry.note || '').slice(0, 60) || null,
    contact_info: (entry.contact || '').slice(0, 30) || null,
    status: BUDDY_STATUS_OPEN
  };
  try {
    let res = await __onerFetch(`${SUPABASE_URL}/rest/v1/${BUDDY_TABLE}?select=id,created_at`, {
      method: 'POST',
      idempotent: false,
      headers: buddyHeaders(),
      body: JSON.stringify(payload)
    });
    // 云端还没加 public_note 列时，静默降级：备注只留在本机，绝不因此发不出去
    if (!res.ok && res.status === 400) {
      const fallback = { ...payload };
      delete fallback.public_note;
      res = await __onerFetch(`${SUPABASE_URL}/rest/v1/${BUDDY_TABLE}?select=id,created_at`, {
        method: 'POST',
        idempotent: false,
        headers: buddyHeaders(),
        body: JSON.stringify(fallback)
      });
    }
    if (!res.ok) return { ok: false, status: res.status, reason: `HTTP ${res.status}` };
    let rows = null;
    try { rows = await res.json(); } catch (e) { rows = null; }
    const row = Array.isArray(rows) ? rows[0] : rows;
    const normalized = row ? normalizeBuddyRow({ ...payload, id: row.id, created_at: row.created_at }) : { ...entry, ownerId: deviceId, deviceId, id: `tmp-${Date.now()}` };
    normalized.theme = entry.theme || '#64748b';
    return { ok: true, entry: normalized };
  } catch (e) {
    return { ok: false, reason: e.message || 'network' };
  }
}

// 标记已找到：PATCH status，仍以 device_id 为过滤条件
async function markBuddyIntentFound(eventId, entryId, deviceId, nextStatus) {
  if (!entryId || String(entryId).startsWith('tmp-')) return { ok: false, reason: 'local-only' };
  if (String(deviceId || '') !== String(getDeviceId())) return { ok: false, reason: 'forbidden' };
  try {
    const url = `${SUPABASE_URL}/rest/v1/${BUDDY_TABLE}?id=eq.${encodeURIComponent(entryId)}`
      + `&device_id=eq.${encodeURIComponent(getDeviceId())}`;
    const res = await fetch(url, {
      method: 'PATCH',
      headers: buddyHeaders({ 'Prefer': 'return=minimal' }),
      body: JSON.stringify({ status: nextStatus || BUDDY_STATUS_FOUND })
    });
    return { ok: res.ok, reason: res.ok ? '' : `HTTP ${res.status}` };
  } catch (e) {
    return { ok: false, reason: e.message || 'network' };
  }
}

// 撤销：DELETE，必须带 device_id 过滤，防止误删他人记录
async function deleteBuddyIntent(eventId, entryId, deviceId) {
  if (!entryId || String(entryId).startsWith('tmp-')) return { ok: false, reason: 'local-only' };
  if (String(deviceId || '') !== String(getDeviceId())) return { ok: false, reason: 'forbidden' };
  try {
    const url = `${SUPABASE_URL}/rest/v1/${BUDDY_TABLE}?id=eq.${encodeURIComponent(entryId)}`
      + `&device_id=eq.${encodeURIComponent(getDeviceId())}`;
    const res = await fetch(url, { method: 'DELETE', headers: buddyHeaders({ 'Prefer': 'return=minimal' }) });
    return { ok: res.ok, reason: res.ok ? '' : `HTTP ${res.status}` };
  } catch (e) {
    return { ok: false, reason: e.message || 'network' };
  }
}

// ================= 搭子联系方式安全校验与冷却 =================
const BUDDY_BANNED_WORDS = ['黄牛', '代拍', '加价', '出票', '收票', '内部票', '兼职', '刷单', '转让票', '代抢'];
const BUDDY_COOLDOWN_KEY = 'onerland_buddy_cooldown_v1';
const BUDDY_PLATFORMS = ['小红书号', '微博ID', '微信号'];

// 前端拦截：手机号 / 网址 / 违规词
function validateBuddyContactInfo(raw) {
  const text = String(raw || '').trim();
  if (!text) return { ok: false, reason: '请填写账号 ID' };
  if (/1[3-9]\d{9}/.test(text.replace(/[\s-]/g, ''))) {
    return { ok: false, reason: '包含手机号、网址或违规敏感词，请修改后重试' };
  }
  if (/(https?:\/\/|www\.|\.com|\.cn|\.net|\.top|\.xyz)/i.test(text)) {
    return { ok: false, reason: '包含手机号、网址或违规敏感词，请修改后重试' };
  }
  if (BUDDY_BANNED_WORDS.some(w => text.includes(w))) {
    return { ok: false, reason: '包含手机号、网址或违规敏感词，请修改后重试' };
  }
  return { ok: true };
}

// 60 秒同设备冷却
function getBuddyCooldownLeft(actionKey) {
  try {
    const all = JSON.parse(localStorage.getItem(BUDDY_COOLDOWN_KEY) || '{}');
    const last = Number(all[actionKey] || 0);
    const left = 60000 - (Date.now() - last);
    return left > 0 ? Math.ceil(left / 1000) : 0;
  } catch (e) {
    return 0;
  }
}

function markBuddyCooldown(actionKey) {
  try {
    const all = JSON.parse(localStorage.getItem(BUDDY_COOLDOWN_KEY) || '{}');
    all[actionKey] = Date.now();
    localStorage.setItem(BUDDY_COOLDOWN_KEY, JSON.stringify(all));
  } catch (e) { /* 忽略 */ }
}

// 管理员全站删除（仅在管理员密码解锁后可用）
async function adminDeleteBuddyIntent(buddyId) {
  if (typeof AppState !== 'undefined' && !AppState.isAdminPasswordVerified) {
    return { ok: false, reason: 'forbidden' };
  }
  try {
    const headers = buddyHeaders({ 'Prefer': 'return=minimal' });
    if (AppState.adminToken) headers['X-Admin-Token'] = AppState.adminToken;
    const res = await fetch(`${SUPABASE_URL}/rest/v1/${BUDDY_TABLE}?id=eq.${encodeURIComponent(buddyId)}`, {
      method: 'DELETE',
      headers
    });
    return { ok: res.ok, reason: res.ok ? '' : `HTTP ${res.status}` };
  } catch (e) {
    return { ok: false, reason: e.message || 'network' };
  }
}

// ================= 双向同意解锁联系方式（buddy_requests） =================
// create table if not exists public.buddy_requests (
//   id bigserial primary key,
//   buddy_id uuid not null,
//   buddy_id uuid not null,
//   note text,
//   contact text,
//   sender_device_id text not null,
//   status text default 'pending',
//   created_at timestamptz default now()
// );
const BUDDY_REQUESTS_TABLE = 'buddy_requests';
if (!window.buddyState) window.buddyState = {}; // buddyId -> { ownerRequests, myRequest, publisherContact, myContact }

function buddyStateFor(buddyId) {
  const key = String(buddyId);
  if (!window.buddyState[key]) {
    window.buddyState[key] = { ownerRequests: [], myRequest: null, publisherContact: '', myContact: '', loaded: false };
  }
  return window.buddyState[key];
}

// 搭子相关 RPC 统一入口（数据库函数未部署时抛错，调用方回退旧 REST）
async function buddyRpc(fnName, params) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fnName}`, {
    method: 'POST',
    headers: { ...buddyHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify(params || {})
  });
  if (!res.ok) {
    const err = new Error(`HTTP ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return res.json().catch(() => null);
}

// 发布者联系方式（仅在自己申请被同意后按需查询单条）
async function fetchBuddyContact(buddyId) {
  try {
    const text = await buddyRpc('get_buddy_contact', {
      p_buddy_id: buddyId,
      p_device_id: getDeviceId()
    });
    return typeof text === 'string' ? text : '';
  } catch (e) {
    // 函数未部署时回退旧直读（SQL 上线后此分支不可用）
  }
  try {
    const url = `${SUPABASE_URL}/rest/v1/${BUDDY_TABLE}?id=eq.${encodeURIComponent(buddyId)}&select=contact_info`;
    const res = await fetch(url, { headers: buddyHeaders(), cache: 'no-store' });
    if (!res.ok) return '';
    const rows = await res.json();
    return Array.isArray(rows) && rows[0] ? (rows[0].contact_info || '') : '';
  } catch (e) {
    return '';
  }
}

// 云端 buddy_requests 真实列（已通过 REST 探测）：
// id / buddy_id / note / contact / contact_type / sender_device_id / sender_contact / sender_nickname / status / created_at
// 不再假设 event_id、requester_*、owner_device_id 等不存在的列。
function normalizeBuddyRequest(row) {
  return {
    id: row.id,
    buddyId: String(row.buddy_id || ''),
    eventId: '',
    requesterDeviceId: row.sender_device_id || '',
    requesterNickname: row.sender_nickname || '匿名同好',
    note: row.note || '',
    contact: row.sender_contact || row.contact || '',
    ownerDeviceId: '',
    status: row.status || 'pending',
    createdAt: row.created_at ? new Date(row.created_at).toLocaleString() : ''
  };
}

// 申请者：提交互换申请（pending）
// 只发送云端真实存在的列，并在遇到 PGRST204 未知列时自动剥离后重试。
const BUDDY_REQUEST_COLUMNS = ['buddy_id', 'note', 'contact', 'contact_type', 'sender_device_id', 'sender_contact', 'sender_nickname', 'status'];

async function postBuddyRequestPayload(payload) {
  let body = { ...payload };
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const res = await __onerFetch(`${SUPABASE_URL}/rest/v1/${BUDDY_REQUESTS_TABLE}`, {
      method: 'POST',
      idempotent: false,
      headers: buddyHeaders({ 'Prefer': 'return=minimal' }),
      body: JSON.stringify(body)
    });
    if (res.ok) {
      let rows = null;
      try { rows = await res.json(); } catch (e) { rows = null; }
      return { ok: true, rows, sent: body };
    }
    let row = null;
    try { row = await res.json(); } catch (e) { row = null; }
    const detail = row && typeof row === 'object'
      ? [row.message, row.details, row.hint, row.code].filter(Boolean).join(' | ')
      : '';
    // PGRST204：schema cache 中找不到某列 → 从 payload 里删掉该列重试
    const missing = detail.match(/Could not find the '([^']+)' column/i);
    if (missing && body[missing[1]] !== undefined) {
      delete body[missing[1]];
      continue;
    }
    return { ok: false, status: res.status, detail, sent: body };
  }
  return { ok: false, status: 400, detail: '保存的内容格式不对，请检查后再试', sent: body };
}

async function sendBuddyRequest(buddy, note, contact, context) {
  const me = getDeviceId();
  const contactText = (contact || '').slice(0, 40);
  const [contactPlatform, contactAccount] = contactText.split(/：|:/).map(x => (x || '').trim());
  if (String(buddy.deviceId || buddy.ownerId || '') === String(me)) return { ok: false, reason: 'self' };
  const rawId = buddy.id == null ? '' : String(buddy.id).trim();
  if (!rawId || /^tmp-/.test(rawId)) {
    return { ok: false, reason: '该搭子信息尚未同步到云端，请刷新后重试' };
  }
  const payload = {
    buddy_id: rawId,
    note: (note || '').slice(0, 60) || null,
    contact: contactAccount || contactText || null,
    contact_type: contactPlatform || null,
    sender_device_id: me,
    sender_contact: contactText || null,
    sender_nickname: (getGuestNickname() || '匿名同好').slice(0, 16),
    status: 'pending'
  };
  BUDDY_REQUEST_COLUMNS.forEach(k => { if (payload[k] === undefined) delete payload[k]; });
  try {
    const res = await postBuddyRequestPayload(payload);
    if (!res.ok) return { ok: false, reason: `HTTP ${res.status}`, detail: res.detail, sent: res.sent };
    const row = Array.isArray(res.rows) ? res.rows[0] : res.rows;
    const req = row ? normalizeBuddyRequest(row) : normalizeBuddyRequest(res.sent);
    buddyStateFor(buddy.id).myRequest = req;
    return { ok: true, request: req };
  } catch (e) {
    return { ok: false, reason: e.message || 'network' };
  }
}

// 发布者：拉取收到的申请（含申请者联系方式字段，但不渲染给未同意状态）
async function fetchBuddyRequests(buddyId, ownerDeviceId) {
  if (String(ownerDeviceId || '') !== String(getDeviceId())) return [];
  try {
    const rows = await buddyRpc('list_buddy_requests', {
      p_buddy_id: buddyId,
      p_owner_device_id: getDeviceId()
    });
    if (Array.isArray(rows)) {
      const list = rows.map(normalizeBuddyRequest);
      buddyStateFor(buddyId).ownerRequests = list;
      return list;
    }
  } catch (e) {
    // 函数未部署时回退旧直读
  }
  try {
    const url = `${SUPABASE_URL}/rest/v1/${BUDDY_REQUESTS_TABLE}?buddy_id=eq.${encodeURIComponent(buddyId)}`
      + `&select=id,buddy_id,note,contact,contact_type,sender_device_id,sender_contact,sender_nickname,status,created_at&order=created_at.desc&limit=30`;
    const res = await fetch(url, { headers: buddyHeaders(), cache: 'no-store' });
    if (!res.ok) return [];
    const rows = await res.json();
    const list = Array.isArray(rows) ? rows.map(normalizeBuddyRequest) : [];
    buddyStateFor(buddyId).ownerRequests = list;
    return list;
  } catch (e) {
    return [];
  }
}

// 发布者：同意申请（status → accepted），带 owner_device_id 过滤
async function acceptBuddyRequest(buddyId, requestId) {
  try {
    const ok = await buddyRpc('accept_buddy_request', {
      p_request_id: requestId,
      p_buddy_id: buddyId,
      p_owner_device_id: getDeviceId()
    });
    return { ok: ok === true, reason: ok === true ? '' : '无权操作该申请' };
  } catch (e) {
    // 函数未部署时回退旧 PATCH
  }
  try {
    const url = `${SUPABASE_URL}/rest/v1/${BUDDY_REQUESTS_TABLE}?id=eq.${encodeURIComponent(requestId)}`
      + `&buddy_id=eq.${encodeURIComponent(buddyId)}`;
    const res = await fetch(url, {
      method: 'PATCH',
      headers: buddyHeaders(),
      body: JSON.stringify({ status: 'accepted' })
    });
    return { ok: res.ok, reason: res.ok ? '' : `HTTP ${res.status}` };
  } catch (e) {
    return { ok: false, reason: e.message || 'network' };
  }
}

// 申请者：查询自己在该搭子上的申请状态
async function fetchMyBuddyRequest(buddyId) {
  try {
    const rows = await buddyRpc('get_my_buddy_request', {
      p_buddy_id: buddyId,
      p_device_id: getDeviceId()
    });
    if (Array.isArray(rows)) {
      const req = rows[0] ? normalizeBuddyRequest(rows[0]) : null;
      const state = buddyStateFor(buddyId);
      state.myRequest = req;
      if (req && req.status === 'accepted' && !state.publisherContact) {
        state.publisherContact = await fetchBuddyContact(buddyId);
      }
      return req;
    }
  } catch (e) {
    // 函数未部署时回退旧直读
  }
  try {
    const url = `${SUPABASE_URL}/rest/v1/${BUDDY_REQUESTS_TABLE}?buddy_id=eq.${encodeURIComponent(buddyId)}`
      + `&sender_device_id=eq.${encodeURIComponent(getDeviceId())}&select=id,buddy_id,note,contact,contact_type,sender_device_id,sender_contact,sender_nickname,status,created_at&order=created_at.desc&limit=1`;
    const res = await fetch(url, { headers: buddyHeaders(), cache: 'no-store' });
    if (!res.ok) return null;
    const rows = await res.json();
    const req = Array.isArray(rows) && rows[0] ? normalizeBuddyRequest(rows[0]) : null;
    const state = buddyStateFor(buddyId);
    state.myRequest = req;
    if (req && req.status === 'accepted' && !state.publisherContact) {
      state.publisherContact = await fetchBuddyContact(buddyId);
    }
    return req;
  } catch (e) {
    return null;
  }
}

// ================= 同场搭子本地记录读写与删除 =================// ================= 同场搭子本地记录读写与删除 =================
const BUDDY_STORAGE_KEY = 'onerland_local_buddy_intents_v2';

function getBuddyListByShow(cloudId) {
  try {
    const all = JSON.parse(localStorage.getItem(BUDDY_STORAGE_KEY) || '{}');
    return Array.isArray(all[cloudId]) ? all[cloudId] : [];
  } catch (e) {
    return [];
  }
}

function addBuddyEntryForShow(cloudId, entry) {
  const all = JSON.parse(localStorage.getItem(BUDDY_STORAGE_KEY) || '{}');
  const list = Array.isArray(all[cloudId]) ? all[cloudId] : [];
  list.unshift({ id: Date.now(), ownerId: getGuestOwnerIdSync(), ...entry });
  all[cloudId] = list;
  localStorage.setItem(BUDDY_STORAGE_KEY, JSON.stringify(all));
}

function deleteBuddyEntryForShow(cloudId, entryId) {
  const all = JSON.parse(localStorage.getItem(BUDDY_STORAGE_KEY) || '{}');
  const list = Array.isArray(all[cloudId]) ? all[cloudId] : [];
  all[cloudId] = list.filter(x => String(x.id) !== String(entryId));
  localStorage.setItem(BUDDY_STORAGE_KEY, JSON.stringify(all));
}

// ================= 1. 私人观演评语（仅保存在本机浏览器，绝不公开上传） =================
const PRIVATE_NOTE_KEY = 'onerland_private_show_notes_v1';

function getPrivateShowNotes(showKey) {
  try {
    const all = JSON.parse(localStorage.getItem(PRIVATE_NOTE_KEY) || '{}');
    return Array.isArray(all[showKey]) ? all[showKey] : [];
  } catch (e) {
    return [];
  }
}

function addPrivateShowNote(showKey, noteText) {
  const clean = (noteText || '').trim();
  if (!clean) return;
  const all = JSON.parse(localStorage.getItem(PRIVATE_NOTE_KEY) || '{}');
  const list = Array.isArray(all[showKey]) ? all[showKey] : [];
  list.unshift({
    id: Date.now(),
    text: clean,
    createdAt: new Date().toLocaleDateString()
  });
  all[showKey] = list;
  localStorage.setItem(PRIVATE_NOTE_KEY, JSON.stringify(all));
}

function deletePrivateShowNote(showKey, noteId) {
  const all = JSON.parse(localStorage.getItem(PRIVATE_NOTE_KEY) || '{}');
  const list = Array.isArray(all[showKey]) ? all[showKey] : [];
  all[showKey] = list.filter(item => String(item.id) !== String(noteId));
  localStorage.setItem(PRIVATE_NOTE_KEY, JSON.stringify(all));
}

// ================= 0. 演出日期区间解析（单日 / 连开区间） =================
// 统一开场钟点：兼容 showTime 19:30 / slot 19:30-21:00 / 带秒的时间戳。
function normalizeShowClockText(raw) {
  const m = String(raw == null ? '' : raw).match(/(\d{1,2}):(\d{2})/);
  if (!m) return '';
  const hh = Number(m[1]);
  const mm = Number(m[2]);
  if (!(hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59)) return '';
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

// 兼容：2026-12-12 / 2026-12-26 (周六) / 2026-12-05 ~ 12-06 (连演2天) / 2026/12/05-2026/12/06
// 无横杠 8 位连写日期标准化：20261205 → 2026-12-05；20261205-20261206 19:30 → 起止日期 + 时间
// 只处理紧凑格式；标准日期仍交给 getShowDateRange，避免两套规则互相递归
function normalizeShowDate(raw) {
  const text = String(raw == null ? '' : raw).trim();
  const base = { date: '', endDate: '', time: '', isRange: false, standardized: false, raw: text };
  if (!text) return base;
  const compactIso = (value) => {
    const m = /^(\d{4})(\d{2})(\d{2})$/.exec(String(value || ''));
    if (!m) return '';
    const y = Number(m[1]);
    const mo = Number(m[2]);
    const d = Number(m[3]);
    if (!(mo >= 1 && mo <= 12 && d >= 1 && d <= 31)) return '';
    return `${m[1]}-${m[2]}-${m[3]}`;
  };
  const compactRange = text.match(/(\d{8})\s*(?:~|～|-|—|–|至|到|\/)\s*(\d{8})(?:\s+(\d{1,2}:\d{2}))?/);
  if (compactRange) {
    const start = compactIso(compactRange[1]);
    const end = compactIso(compactRange[2]);
    if (start && end) {
      return {
        date: start,
        endDate: end > start ? end : '',
        time: compactRange[3] || '',
        isRange: true,
        standardized: true,
        raw: text
      };
    }
  }
  const compactSingle = text.match(/^(\d{8})(?:\s+(\d{1,2}:\d{2}))?/);
  if (compactSingle) {
    const start = compactIso(compactSingle[1]);
    if (start) {
      return {
        date: start,
        endDate: '',
        time: compactSingle[2] || '',
        isRange: false,
        standardized: true,
        raw: text
      };
    }
  }
  return base;
}

function getShowDateRange(raw) {
  const text = String(raw == null ? '' : raw).trim();
  const empty = { startDate: '', endDate: '' };
  if (!text) return empty;
  const compact = normalizeShowDate(text);
  if (compact.standardized) {
    return { startDate: compact.date, endDate: compact.endDate || compact.date };
  }
  const pattern = /(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})/g;
  const matches = [...text.matchAll(pattern)];
  if (!matches.length) return empty;

  const toIso = (y, m, d) => {
    const mm = String(Number(m)).padStart(2, '0');
    const dd = String(Number(d)).padStart(2, '0');
    return `${y}-${mm}-${dd}`;
  };

  const first = matches[0];
  const startDate = toIso(first[1], first[2], first[3]);

  // 区间末场：可能出现「2026-12-05 ~ 12-06」这种省略年份/月份的写法
  let endDate = startDate;
  if (matches.length > 1) {
    const last = matches[matches.length - 1];
    endDate = toIso(last[1], last[2], last[3]);
  } else {
    const tail = text.slice(first.index + first[0].length);
    const tailMatch = tail.match(/^\s*(?:~|～|至|到|—|–|-|－)\s*(\d{1,2})[-/.月](\d{1,2})/);
    if (tailMatch) {
      endDate = toIso(first[1], tailMatch[1], tailMatch[2]);
    }
  }
  if (endDate < startDate) endDate = startDate;
  return { startDate, endDate };
}

// 日期字段规范化：单日 date 必须是 YYYY-MM-DD，连开结束日单独放 endDate，
// 绝不把「2026-12-05 ~ 2026-12-06」这类范围字符串塞进 date（否则 new Date 变 Invalid Date 无法归类）
function normalizeShowDateFields(raw, extraEnd) {
  const text = String(raw == null ? '' : raw).trim();
  const compact = normalizeShowDate(text);
  // 紧凑日期先转成标准格式，再走原有区间解析；绝不把 8 位连写数字留在 date 里
  const normalizedText = compact.standardized
    ? `${compact.date}${compact.endDate ? ` ~ ${compact.endDate}` : ''}${compact.time ? ` ${compact.time}` : ''}`
    : text;
  const range = getShowDateRange(normalizedText);
  const isoHead = /^(\d{4}-\d{2}-\d{2})/.exec(normalizedText);
  const date = range.startDate || (isoHead ? isoHead[1] : '');
  let endDate = range.endDate || '';
  const extra = String(extraEnd == null ? '' : extraEnd).trim();
  if (extra) {
    const extraCompact = normalizeShowDate(extra);
    const extraRange = extraCompact.standardized
      ? { startDate: extraCompact.date, endDate: extraCompact.endDate }
      : getShowDateRange(extra);
    const extraIso = extraRange.endDate || extraRange.startDate || '';
    if (extraIso && (!endDate || extraIso > endDate)) endDate = extraIso;
  }
  if (endDate && date && endDate <= date) endDate = '';
  return {
    date,
    endDate,
    time: compact.standardized ? compact.time : '',
    isRange: compact.isRange || Boolean(endDate && date && endDate !== date),
    standardized: compact.standardized,
    raw: text
  };
}

// 残缺日期兜底：只填了年月（2025-08）或只填了年份（2025）时，按整月 / 整年给出区间。
// 仅用于「是否已落幕 / 归档」判定，不影响卡片上的日期文案（文案仍展示原始输入）。
function getShowPartialDateRange(raw) {
  const text = String(raw == null ? '' : raw).trim();
  const empty = { startDate: '', endDate: '' };
  if (!text) return empty;
  const pad = n => String(Number(n)).padStart(2, '0');
  const ym = text.match(/(\d{4})\s*[-/.年]\s*(\d{1,2})(?!\s*[-/.月]?\s*\d)/);
  if (ym) {
    const year = Number(ym[1]);
    const month = Number(ym[2]);
    if (month >= 1 && month <= 12) {
      const lastDay = new Date(year, month, 0).getDate();
      return { startDate: `${year}-${pad(month)}-01`, endDate: `${year}-${pad(month)}-${pad(lastDay)}` };
    }
  }
  const yOnly = text.match(/^(20\d{2})(?:\s*年)?$/);
  if (yOnly) return { startDate: `${yOnly[1]}-01-01`, endDate: `${yOnly[1]}-12-31` };
  return empty;
}

// 健壮解析演出结束日：支持 2026-11-20 / 2026-11-20 ~ 11-21 / 2026/11/20-21 等写法
function getShowEndDay(rawDate) {
  const compact = typeof normalizeShowDate === 'function' ? normalizeShowDate(rawDate) : null;
  const normalizedInput = compact && compact.standardized
    ? `${compact.date}${compact.endDate ? ` ~ ${compact.endDate}` : ''}${compact.time ? ` ${compact.time}` : ''}`
    : String(rawDate == null ? '' : rawDate);
  const text = normalizedInput.replace(/[／.]/g, '/').replace(/\//g, '-');
  const full = [];
  const reFull = /(\d{4})-(\d{1,2})-(\d{1,2})/g;
  let m;
  while ((m = reFull.exec(text)) !== null) {
    full.push({ y: Number(m[1]), mo: Number(m[2]), d: Number(m[3]) });
  }
  if (full.length) {
    const baseYear = full[0].y;
    // 区间尾段省略年份：2026-11-20 ~ 11-21
    const tail = text.replace(reFull, ' ');
    const reShort = /(?<!\d)(\d{1,2})-(\d{1,2})(?!\d)/g;
    while ((m = reShort.exec(tail)) !== null) {
      const mo = Number(m[1]);
      const d = Number(m[2]);
      if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) full.push({ y: baseYear, mo, d });
    }
    // 只补日期数字：2026/11/20-21
    const lastFull = full[0];
    const reDayOnly = /(?:^|[^0-9])-(\d{1,2})(?![0-9])/g;
    while ((m = reDayOnly.exec(tail)) !== null) {
      const dOnly = Number(m[1]);
      if (dOnly >= 1 && dOnly <= 31) full.push({ y: baseYear, mo: lastFull.mo, d: dOnly });
    }
  }
  if (!full.length) return null;
  const end = full.reduce((a, b) => {
    const aKey = `${a.y}-${a.mo}-${a.d}`;
    const bKey = `${b.y}-${b.mo}-${b.d}`;
    return bKey > aKey ? b : a;
  });
  return `${end.y}-${String(end.mo).padStart(2, '0')}-${String(end.d).padStart(2, '0')}`;
}

// 全站唯一的「是否已落幕」判定：只有进入演出结束日的后一天 00:00 才算落幕。
// 演出当天（含连演最后一天）全天保持未落幕，避免晚间场次提前掉出近期队列。
// 连开多场：从开票明细 / 结束日期里取该场次最后一天
function getShowRoundDateList(show) {
  const rounds = Array.isArray(show && show.rounds) ? show.rounds : [];
  const year = String((show && (show.show_date || show.showDate || show.end_date || '')) || '').slice(0, 4) || String(new Date().getFullYear());
  return rounds.map(round => {
    if (!round) return '';
    const direct = String(round.show_date || round.showDate || round.date || '').trim();
    if (/^\d{4}-\d{2}-\d{2}/.test(direct)) return direct.slice(0, 10);
    const tag = String(round.platform || '').match(/第\s*\d\s*场\s*(\d{2})-(\d{2})/);
    if (tag) return `${year}-${tag[1]}-${tag[2]}`;
    return '';
  }).filter(Boolean);
}

function getShowRangeInfo(show) {
  if (!show || typeof show !== 'object') {
    const only = typeof getShowDateRange === 'function' ? getShowDateRange(String(show || '')) : { startDate: '', endDate: '' };
    return { startDate: only.startDate || '', endDate: only.endDate || only.startDate || '' };
  }
  // 起始日取 date / show_date，结束日单独取 endDate：绝不能把 endDate 当成起始日
  const startRaw = String(show.date || show.show_date || show.showDate || show.start_date || show.startDate || '').trim();
  const endRaw = String(show.endDate || show.end_date || '').trim();
  const base = typeof getShowDateRange === 'function' ? getShowDateRange(startRaw) : { startDate: '', endDate: '' };
  let startDate = base.startDate || '';
  let endDate = base.endDate || '';
  if (endRaw) {
    const endParsed = typeof getShowDateRange === 'function' ? getShowDateRange(endRaw) : { startDate: '', endDate: '' };
    const endIso = endParsed.endDate || endParsed.startDate || '';
    if (endIso && (!endDate || endIso > endDate)) endDate = endIso;
  }
  getShowRoundDateList(show).forEach(dateText => {
    if (!startDate || dateText < startDate) startDate = dateText;
    if (!endDate || dateText > endDate) endDate = dateText;
  });
  if (startDate && endDate && endDate < startDate) endDate = startDate;
  return { startDate, endDate };
}

// 卡片顶部日期栏文案：多日连开显示「2026-12-05 ~ 12-06（连开 2 场）」
function formatShowDateRangeLabel(show, fallbackText) {
  const { startDate, endDate } = getShowRangeInfo(show);
  const fallback = String(fallbackText == null ? '' : fallbackText).trim();
  const start = startDate || fallback.slice(0, 10);
  if (!start) return fallback;
  if (!endDate || endDate === start) return fallback && !startDate ? fallback : start;
  const startTs = new Date(`${start}T00:00:00`).getTime();
  const endTs = new Date(`${endDate}T00:00:00`).getTime();
  const days = Number.isFinite(startTs) && Number.isFinite(endTs)
    ? Math.round((endTs - startTs) / 86400000) + 1
    : 2;
  return `${start} ~ ${endDate.slice(5)}（连开 ${Math.max(days, 2)} 场）`;
}

window.getShowRangeInfo = getShowRangeInfo;
window.formatShowDateRangeLabel = formatShowDateRangeLabel;

// ================= 🗓️ 日期优先：未来/当天场次绝不判为往期 =================
const ENDED_STATUS_TEXT_RE = /(ended|past|finished|已落幕|已结束|已收官|已完场|往期)/i;

function showEndDateIsoOfItem(item) {
  if (!item) return '';
  try {
    const range = typeof getShowRangeInfo === 'function' ? getShowRangeInfo(item) : null;
    if (range && range.endDate) return String(range.endDate).slice(0, 10);
  } catch (e) { /* 解析异常时退回原始字段 */ }
  const raw = String(item.endDate || item.end_date || item.showDate || item.show_date || item.date || '').trim();
  const m = raw.match(/(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})/);
  return m ? `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}` : '';
}

// 演出结束日 ≥ 今天 → 仍是「近期演出」（含连开与当天）
function isShowDateNotPast(item) {
  const endDate = showEndDateIsoOfItem(item);
  const today = getBeijingNow().ymd;
  if (!endDate || !today) return false;
  return endDate >= today;
}

// 未开演场次被误标 ended / past / 已结束 时，重置为正常未开演状态
function clearMisclassifiedEndedStatus(item) {
  if (!item) return false;
  let changed = false;
  ['status', 'show_status', 'showStatus', 'ticket_status', 'ticketStatus', 'state', 'event_status', 'eventStatus'].forEach(key => {
    if (!Object.prototype.hasOwnProperty.call(item, key)) return;
    const raw = String(item[key] == null ? '' : item[key]).trim();
    if (!raw || !ENDED_STATUS_TEXT_RE.test(raw)) return;
    item[key] = SHOW_LIFECYCLE_STATUS.SCHEDULED;
    changed = true;
  });
  return changed;
}

// 未来场次即使被存成 ARCHIVE 行，也转成近期票务记录展示（日期优先，压过任何档案标记）
function promoteFutureArchiveToTicket(record) {
  const item = Object.assign({}, record);
  if (item.status === SHOW_LIFECYCLE_STATUS.SCHEDULED || !item.status) item.status = SHOW_LIFECYCLE_STATUS.SCHEDULED;
  clearMisclassifiedEndedStatus(item);
  item.city = item.city || item.title || '待定场次';
  item.show_date = item.show_date || item.showDate || item.date || '';
  item.archiveMisplaced = true; // 仅作内存标记，便于管理员自愈任务写回云端时识别
  return item;
}

// 加载后二次分流：缓存里混进往期集合的未来场次，重新挪回「近期演出」
function repartitionFutureArchivesToTickets() {
  const archives = Array.isArray(AppState.cloudArchives) ? AppState.cloudArchives : [];
  if (!archives.length) return 0;
  const ticketIds = new Set((AppState.cloudTickets || []).map(t => String(t && t.cloudId == null ? '' : t.cloudId)));
  const keepArchives = [];
  const moved = [];
  archives.forEach(item => {
    if (!item) return;
    if (!isShowDateNotPast(item)) { keepArchives.push(item); return; }
    const id = String(item.cloudId == null ? '' : item.cloudId);
    if (id && ticketIds.has(id)) return; // 近期列表里已有同一行，避免合并后重复
    const next = promoteFutureArchiveToTicket(item);
    if (id) ticketIds.add(id);
    moved.push(next);
  });
  if (!moved.length) return 0;
  AppState.cloudArchives = keepArchives;
  AppState.cloudTickets = (AppState.cloudTickets || []).concat(moved);
  return moved.length;
}
window.repartitionFutureArchivesToTickets = repartitionFutureArchivesToTickets;

function normalizeUpcomingShowStatusRows(list) {
  let changed = 0;
  (Array.isArray(list) ? list : []).forEach(item => {
    if (!item) return;
    if (!isShowDateNotPast(item)) return;
    if (clearMisclassifiedEndedStatus(item)) changed += 1;
  });
  return changed;
}
window.normalizeUpcomingShowStatusRows = normalizeUpcomingShowStatusRows;

function isShowEnded(show) {
  if (!show) return false;
  const rawDate = show.end_date || show.endDate || show.show_date || show.showDate || show.date || '';
  const range = getShowRangeInfo(show);
  const cnToday = getBeijingNow().ymd;
  // ① 日期优先：能拿到结束日时只按日期判定，今天及以后一律不算落幕
  if (range.endDate && cnToday) return cnToday > range.endDate;
  // 日期只填了年月 / 年份：按整月 / 整年兜底判断，避免判定落空后两边列表都看不到
  const partial = typeof getShowPartialDateRange === 'function' ? getShowPartialDateRange(rawDate) : { startDate: '', endDate: '' };
  if (partial.endDate && cnToday) return cnToday > partial.endDate;
  // ② 解析层没拿到日期时，直接从原始文本抓 YYYY-MM-DD，仍以日期为准
  const m = String(rawDate || '').match(/(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})/);
  if (m && cnToday) return cnToday > `${m[1]}-${String(m[2]).padStart(2, '0')}-${String(m[3]).padStart(2, '0')}`;
  // ③ 完全没有任何日期信息时，才退回状态文案判断
  const statusRaw = String(
    show.status || (show.showState && show.showState.status) || ''
  ).toLowerCase();
  return /(ended|已落幕|已结束|已收官|past|finished)/.test(statusRaw);
}

function getLocalTodayIso(now = new Date()) {
  return getBeijingNow(now).ymd;
}

// 演出尚未结束（含当天与连开期间）→ true：卡片显示「安检体验」
// 末场结束次日起 → false：卡片切换为「场馆体验」
function isShowStillRunning(rawDate, now = new Date()) {
  const { endDate } = getShowDateRange(rawDate);
  const today = getLocalTodayIso(now);
  if (!endDate || !today) return false;
  return today <= endDate;
}

// ================= 0.1 演出期间安检体验（本机存档，免票根核验） =================
const SECURITY_KEY = 'onerland_security_checkin_v1';
const SECURITY_LEVELS = ['宽松放行', '常规安检', '严格翻包', '极严格'];

function getSecurityExperienceMap() {
  try {
    const raw = JSON.parse(localStorage.getItem(SECURITY_KEY) || '{}');
    return raw && typeof raw === 'object' ? raw : {};
  } catch (e) {
    return {};
  }
}

function getSecurityExperience(showKey) {
  const rec = getSecurityExperienceMap()[String(showKey || '')];
  return rec && typeof rec === 'object' ? rec : null;
}

function saveSecurityExperience(showKey, patch = {}) {
  const key = String(showKey || '');
  if (!key) return null;
  const all = getSecurityExperienceMap();
  const prev = all[key] && typeof all[key] === 'object' ? all[key] : {};
  const next = {
    ...prev,
    ...patch,
    updatedAt: new Date().toLocaleString('zh-CN')
  };
  if (!next.level && !String(next.detail || '').trim()) {
    delete all[key];
    localStorage.setItem(SECURITY_KEY, JSON.stringify(all));
    return null;
  }
  all[key] = next;
  localStorage.setItem(SECURITY_KEY, JSON.stringify(all));

  // 已存在的足迹条目同步安检体验，切到足迹页立即可见（同场次覆盖更新）
  if (typeof findFootprintIndex === 'function' && findFootprintIndex({ showKey: key }) >= 0) {
    upsertFootprintEntry({
      showKey: key,
      securityLevel: next.level || '',
      securityDetail: next.detail || '',
      securityUpdatedAt: next.updatedAt
    });
  }
  return next;
}

window.getShowDateRange = getShowDateRange;
window.getBeijingNow = getBeijingNow;
window.showWeekdayLabel = showWeekdayLabel;
window.showCalendarDiffDays = showCalendarDiffDays;
window.parseShowSlotMinutes = parseShowSlotMinutes;
window.getShowSlotState = getShowSlotState;
window.getLocalTodayIso = getLocalTodayIso;
window.isShowStillRunning = isShowStillRunning;
window.isShowEnded = isShowEnded;
window.getShowEndDay = getShowEndDay;
window.getSecurityExperience = getSecurityExperience;
window.saveSecurityExperience = saveSecurityExperience;
window.getSecurityExperienceMap = getSecurityExperienceMap;
window.SECURITY_LEVELS = SECURITY_LEVELS;

// ================= 0.2 关联对象应援色主题（时光提醒实时跟随） =================
// 单人 → 该成员官方应援色；多选 → 所选成员官方色的顺滑渐变（绝不混入团红）；含 ONER → 全团红渐变
function getAnniversaryTargetAccent(targets) {
  const list = (Array.isArray(targets) ? targets : [])
    .filter(t => ANNIVERSARY_TARGET_OPTIONS.includes(t));
  if (!list.length || list.includes('ONER')) {
    return { bg: ARTIST_COLORS['ONER'].bg, solid: ARTIST_COLORS['ONER'].hex };
  }
  if (list.length === 1) {
    const hex = getMemberHex(list[0]);
    return { bg: hex, solid: hex };
  }
  const hexes = list.map(m => getMemberHex(m));
  if (hexes.length === 2) return { bg: makeCpGradient(hexes[0], hexes[1]), solid: hexes[0] };
  const stops = hexes.map((hex, i) => {
    const pct = Math.round((i / (hexes.length - 1)) * 100);
    return `${hex} ${pct}%`;
  });
  return { bg: `linear-gradient(135deg, ${stops.join(', ')})`, solid: hexes[0] };
}

window.getAnniversaryTargetAccent = getAnniversaryTargetAccent;

// ================= 0.3 安检体验：标签投票（首页 + 档案双端同源） =================
// 数据表 public.show_security_votes(id, show_id, visitor_id, tag, created_at)
// UNIQUE (show_id, visitor_id, tag) —— 并发点击也不会重复计票
const SECURITY_VOTE_TABLE = 'show_security_votes';
const SECURITY_TAGS_LOCAL_KEY = 'onerland_security_tags_mine_v2';
const SECURITY_VOTE_TAGS = ['安检严格', '安检宽松', '查相机/长焦', '翻包细致', '过检很快'];
const SECURITY_TAG_META = [
  { tag: '安检严格', emoji: '🔴' },
  { tag: '安检宽松', emoji: '🟢' },
  { tag: '查相机/长焦', emoji: '📷' },
  { tag: '翻包细致', emoji: '👜' },
  { tag: '过检很快', emoji: '⚡' }
];
const securityVoteCache = new Map();

// 管理员口令只保留在当前会话内存中（不落 localStorage），页面刷新后重新输入即可
let __securityAdminKey = '';
function setSecurityAdminKey(k) { __securityAdminKey = String(k || ''); }
function getSecurityAdminKey() { return __securityAdminKey; }
// 全站统一管理员口令入口：反馈箱 / 安检 / 打卡等 RPC 共用同一份当前会话口令
function setStoredAdminPasscode(k) { setSecurityAdminKey(k); }
function getStoredAdminPasscode() { return String(getSecurityAdminKey() || '').trim(); }
function clearStoredAdminPasscode() { setSecurityAdminKey(''); }

// ===== 管理员 RPC 同源代理统一通道 =====
// 浏览器只携带管理员会话（邮箱 Bearer 或 X-Admin-Token），由 /api/admin-rpc 服务端注入口令。
function adminProxyAuthHeaders() {
  const headers = { 'Content-Type': 'application/json' };
  try {
    if (typeof getAdminRequestHeaders === 'function') {
      const authHeaders = getAdminRequestHeaders() || {};
      if (authHeaders.Authorization) headers.Authorization = authHeaders.Authorization;
      if (authHeaders['X-Admin-Token']) headers['X-Admin-Token'] = authHeaders['X-Admin-Token'];
    }
  } catch (e) { /* ignore */ }
  if (!headers.Authorization && !headers['X-Admin-Token'] && typeof AppState !== 'undefined' && AppState && AppState.adminToken) {
    headers['X-Admin-Token'] = AppState.adminToken;
  }
  return headers;
}

function adminProxyHasAuth() {
  const headers = adminProxyAuthHeaders();
  return Boolean(headers.Authorization || headers['X-Admin-Token']);
}

function isAdminProxyAuthError(err) {
  if (!err) return false;
  const status = Number(err.status || 0);
  const code = String(err.code || '').trim().toLowerCase();
  if (status !== 401) return false;
  if (code === 'unauthorized') return true;
  const message = String(err.message || '');
  return !code && /管理员登录态缺失|unauthorized/i.test(message);
}

function clearAdminSessionOnProxy401(err) {
  let hadAuthorization = Boolean(err && err.hadAuthorization);
  if (!hadAuthorization) {
    try {
      const authHeaders = typeof getAdminRequestHeaders === 'function' ? (getAdminRequestHeaders() || {}) : {};
      hadAuthorization = Boolean(authHeaders.Authorization);
    } catch (e) { /* ignore */ }
  }
  try {
    if (typeof clearFeedbackAdminKey === 'function') clearFeedbackAdminKey();
    else if (typeof clearStoredAdminPasscode === 'function') clearStoredAdminPasscode();
    else if (typeof setSecurityAdminKey === 'function') setSecurityAdminKey('');
  } catch (e) { /* ignore */ }
  try { if (typeof clearAdminToken === 'function') clearAdminToken(); } catch (e) { /* ignore */ }
  if (hadAuthorization) {
    try { if (typeof saveSession === 'function') saveSession(null); } catch (e) { /* ignore */ }
  }
  try { if (typeof syncAuthState === 'function') syncAuthState(); } catch (e) { /* ignore */ }
  try { if (typeof openAdminUnlockModal === 'function') openAdminUnlockModal(); } catch (e) { /* ignore */ }
}

const ADMIN_PROXY_CLIENT_TIMEOUT_MS = 30000;

async function adminProxyRpcOnce(fnName, params) {
  if (typeof fetch !== 'function') throw new Error('当前浏览器不支持网络请求');
  const clean = {};
  const source = params && typeof params === 'object' && !Array.isArray(params) ? params : {};
  Object.keys(source).forEach(key => {
    if (key === 'p_admin_key' || key === 'p_passcode') return;
    clean[key] = source[key];
  });
  const headers = adminProxyAuthHeaders();
  if (!headers.Authorization && !headers['X-Admin-Token']) {
    const missing = new Error('管理员登录态缺失，请先解锁管理员密码');
    missing.status = 401;
    missing.code = 'unauthorized';
    throw missing;
  }
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  let timer = null;
  const timeoutPromise = typeof setTimeout === 'function'
    ? new Promise((_, reject) => {
    timer = setTimeout(() => {
      try { if (controller) controller.abort(); } catch (e) { /* ignore */ }
      const timeoutError = new Error('管理员代理请求超时，请稍后重试');
      timeoutError.status = 0;
      timeoutError.code = 'timeout';
      reject(timeoutError);
      }, ADMIN_PROXY_CLIENT_TIMEOUT_MS);
    })
    : new Promise(() => {});
  let res;
  let info = null;
  let parseError = null;
  try {
    res = await Promise.race([
      fetch('/api/admin-rpc', {
        method: 'POST',
        headers,
        cache: 'no-store',
        body: JSON.stringify({ rpc: fnName, params: clean }),
        signal: controller ? controller.signal : undefined
      }),
      timeoutPromise
    ]);
    if (res && typeof res.text === 'function') {
      const rawText = await Promise.race([res.text(), timeoutPromise]);
      if (rawText) {
        try { info = JSON.parse(rawText); } catch (e) { parseError = e; }
      }
    } else if (res && typeof res.json === 'function') {
      try {
        info = await Promise.race([res.json(), timeoutPromise]);
      } catch (e) {
        if (e && e.code === 'timeout' && e.status === 0) throw e;
        const timedOut = Boolean(controller && controller.signal.aborted)
          || Boolean(e && (e.name === 'AbortError' || e.name === 'TimeoutError'));
        if (timedOut) throw e;
        parseError = e;
      }
    }
  } catch (e) {
    if (e && e.status === 0 && e.code === 'timeout') {
      if (timer) clearTimeout(timer);
      throw e;
    }
    const timedOut = Boolean(controller && controller.signal.aborted)
      || Boolean(e && (e.name === 'AbortError' || e.name === 'TimeoutError'));
    const networkError = new Error(timedOut ? '管理员代理请求超时，请稍后重试' : '网络请求失败，请检查网络后重试');
    networkError.status = 0;
    networkError.code = timedOut ? 'timeout' : 'network';
    throw networkError;
  } finally {
    if (timer) clearTimeout(timer);
  }
  if (res && res.ok && parseError) {
    const parseErr = new Error('管理员代理响应解析失败，请稍后重试');
    parseErr.status = 0;
    parseErr.code = 'invalid_response';
    parseErr.cause = parseError;
    throw parseErr;
  }
  if (!res.ok) {
    const detail = info && typeof info === 'object' ? info : {};
    const code = String(detail.error || '');
    const err = new Error(code || `HTTP ${res.status}`);
    err.status = res.status;
    err.code = code;
    err.detail = code;
    err.hadAuthorization = Boolean(headers.Authorization);
    throw err;
  }
  return info;
}

async function adminProxyRpc(fnName, params) {
  try {
    return await adminProxyRpcOnce(fnName, params || {});
  } catch (err) {
    const code = String((err && err.code) || '').trim();
    const status = Number((err && err.status) || 0);
    if (code === 'forbidden origin') {
      const originError = new Error('请求来源校验失败，请刷新页面后重试');
      originError.status = 403;
      originError.code = 'forbidden origin';
      throw originError;
    }
    if (code === 'upstream permission denied') {
      const permissionError = new Error('服务端权限配置异常，请联系管理员检查数据库授权（当前登录态保留）');
      permissionError.status = 502;
      permissionError.code = code;
      throw permissionError;
    }
    if (status === 403) {
      const forbiddenError = new Error('当前账号无管理员权限，请使用授权管理员账号或重新解锁管理员密码');
      forbiddenError.status = 403;
      forbiddenError.code = 'forbidden';
      throw forbiddenError;
    }
    if (isAdminProxyAuthError(err)) {
      clearAdminSessionOnProxy401(err);
      const authError = new Error('管理员登录态已失效，请重新输入管理员密码解锁后再试');
      authError.status = 401;
      authError.code = 'unauthorized';
      throw authError;
    }
    if (status === 502 && (code === 'upstream admin config mismatch' || code === 'upstream admin config missing')) {
      const configError = new Error(
        code === 'upstream admin config missing'
          ? '云端管理员配置未初始化，请联系管理员核对配置（当前登录态保留）'
          : '云端管理员配置不一致，请联系管理员核对配置（当前登录态保留）'
      );
      configError.status = 502;
      configError.code = code;
      throw configError;
    }
    if (status === 502 && code === 'upstream auth failed') {
      const upstreamAuthError = new Error('云端服务鉴权失败，请稍后重试（当前登录态保留）');
      upstreamAuthError.status = 502;
      upstreamAuthError.code = code;
      throw upstreamAuthError;
    }
    throw err;
  }
}

// 🗑️ 管理员清空：tag 为空 → 删整场；传入具体标签 → 只清零该标签
async function adminClearSecurityVotes(showKey, tag) {
  const key = String(showKey || '');
  if (!key) return { ok: false, error: '缺少场次标识' };
  if (!adminProxyHasAuth()) return { ok: false, error: '管理员登录态已失效，请重新解锁管理员密码' };
  try {
    // 参数键名必须与 SQL 函数签名 p_show_id / p_admin_key / p_tag 完全一致；
    // show_id 在函数内部用 ::text 比对，前端统一传字符串，避免类型不匹配导致 400
    const data = await adminProxyRpc('admin_clear_security_votes', {
      p_show_id: String(key),
      p_tag: tag ? String(tag) : null
    });
    // 本地已选状态与缓存一起清掉，避免清空后仍显示自己投过的标签
    if (tag) setMySecurityTags(key, getMySecurityTags(key).filter(t => t !== String(tag)));
    else setMySecurityTags(key, []);
    securityVoteCache.delete(key);
    return { ok: true, data };
  } catch (e) {
    return { ok: false, error: e && e.message ? e.message : '网络异常' };
  }
}
let securityVenueColumnOk = true;

// ---------- 稳定访客指纹：硬件特征 + Canvas 指纹 + UA 哈希 ----------
let cachedDeviceSignature = '';
function hashStringToHex(input) {
  const raw = String(input || '');
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < raw.length; i += 1) {
    const code = raw.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 = (h2 + code * (i + 7)) >>> 0;
    h2 = Math.imul(h2 ^ (h2 >>> 13), 0x5bd1e995) >>> 0;
  }
  return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
}

function getCanvasFingerprint() {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 220;
    canvas.height = 60;
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';
    ctx.textBaseline = 'top';
    ctx.font = '16px "PingFang SC", "Noto Sans SC", sans-serif';
    ctx.fillStyle = '#f1f5f9';
    ctx.fillRect(0, 0, 220, 60);
    ctx.fillStyle = '#1e293b';
    ctx.fillText('ONERLAND·安检体验·2026', 4, 6);
    ctx.fillStyle = 'rgba(59,130,246,0.55)';
    ctx.beginPath();
    ctx.arc(170, 40, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(148,163,184,0.7)';
    ctx.beginPath();
    ctx.moveTo(0, 52);
    ctx.quadraticCurveTo(110, 18, 220, 48);
    ctx.stroke();
    return canvas.toDataURL();
  } catch (e) {
    return '';
  }
}

function getDeviceSignature() {
  if (cachedDeviceSignature) return cachedDeviceSignature;
  const pick = v => (v == null ? '' : String(v));
  let gpu = '';
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
    if (gl) {
      const info = gl.getExtension('WEBGL_debug_renderer_info');
      gpu = info
        ? `${pick(gl.getParameter(info.UNMASKED_VENDOR_WEBGL))}|${pick(gl.getParameter(info.UNMASKED_RENDERER_WEBGL))}`
        : `${pick(gl.getParameter(gl.VENDOR))}|${pick(gl.getParameter(gl.RENDERER))}`;
      const lose = gl.getExtension('WEBGL_lose_context');
      if (lose) lose.loseContext();
    }
  } catch (e) { gpu = ''; }

  let tz = '';
  try { tz = new Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) { tz = ''; }

  const dpr = window.devicePixelRatio || 1;
  const sw = Math.round((screen.width || 0) * dpr);
  const sh = Math.round((screen.height || 0) * dpr);
  // 不含浏览器内核标识：同一部手机在微信/Safari/无痕下一致
  const parts = [
    `r${sw}x${sh}`,
    `d${screen.colorDepth || 0}`,
    `p${pick(navigator.platform)}`,
    `c${pick(navigator.hardwareConcurrency)}`,
    `m${pick(navigator.deviceMemory || '')}`,
    `o${pick(navigator.maxTouchPoints)}`,
    `z${tz}`,
    `g${gpu}`,
    `l${pick(navigator.language || '')}`,
    `cv${hashStringToHex(getCanvasFingerprint())}`
  ];
  cachedDeviceSignature = hashStringToHex(parts.join('|'));
  return cachedDeviceSignature;
}

function getSecurityHwHash() {
  return getDeviceSignature();
}

function getVisitorId() {
  try {
    const cached = localStorage.getItem('onerland_visitor_id_v1');
    if (cached && cached.length >= 8) return cached;
    const id = `v-${getDeviceSignature()}`;
    localStorage.setItem('onerland_visitor_id_v1', id);
    return id;
  } catch (e) {
    return `v-${getDeviceSignature()}`;
  }
}

// ---------- 本机已选标签（多标签页 storage 同步） ----------
function getMySecurityTagsMap() {
  try {
    const raw = JSON.parse(localStorage.getItem(SECURITY_TAGS_LOCAL_KEY) || '{}');
    return raw && typeof raw === 'object' ? raw : {};
  } catch (e) {
    return {};
  }
}

function getMySecurityTags(showId) {
  const list = getMySecurityTagsMap()[String(showId || '')];
  return Array.isArray(list) ? list.filter(t => SECURITY_VOTE_TAGS.includes(t)) : [];
}

function setMySecurityTags(showId, tags) {
  const all = getMySecurityTagsMap();
  const key = String(showId || '');
  const clean = (Array.isArray(tags) ? tags : []).filter(t => SECURITY_VOTE_TAGS.includes(t));
  if (clean.length) all[key] = clean;
  else delete all[key];
  try {
    localStorage.setItem(SECURITY_TAGS_LOCAL_KEY, JSON.stringify(all));
  } catch (e) { /* 忽略隐私模式写入失败 */ }
}


// ---------- Supabase RPC：数据库层按 出口IP + 硬件指纹 去重 ----------
async function securityRpc(fnName, params) {
  if (typeof SUPABASE_URL === 'undefined' || !SUPABASE_URL) throw new Error('服务暂时不可用，请稍后再试');
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fnName}`, {
    method: 'POST',
    headers: { ...SB_HEADERS, 'Content-Type': 'application/json' },
    body: JSON.stringify(params || {})
  });
  if (!res.ok) {
    // PostgREST 的错误详情都在响应体里：把 message / details / hint / code 一起抛出来，便于定位 400
    let raw = '';
    try { raw = await res.text(); } catch (e) { raw = ''; }
    let info = null;
    try { info = raw ? JSON.parse(raw) : null; } catch (e) { info = null; }
    const detail = info && (info.message || info.error || info.details);
    const parts = [];
    if (detail) parts.push(String(detail).trim());
    if (info && info.details && String(info.details) !== String(detail)) parts.push(String(info.details).trim());
    if (info && info.hint) parts.push(`hint: ${String(info.hint).trim()}`);
    if (info && info.code) parts.push(`code: ${info.code}`);
    const suffix = parts.length ? parts.join(' | ') : (raw ? raw.slice(0, 240) : '请检查网络或数据库函数');
    const err = new Error(`操作失败：${suffix}`);
    err.status = res.status;
    err.code = info && info.code;
    err.detail = info;
    throw err;
  }
  return res.json().catch(() => null);
}

function mapSecurityRpcPayload(data, showId) {
  const payload = data && typeof data === 'object' ? data : {};
  const countsRaw = payload.counts || payload.tags || {};
  const venueRaw = payload.venue_counts || {};
  const counts = {};
  const venueCounts = {};
  SECURITY_VOTE_TAGS.forEach(t => {
    counts[t] = Number(countsRaw[t] || 0);
    venueCounts[t] = Number(venueRaw[t] || 0);
  });
  const total = Number(payload.total || Object.values(counts).reduce((a, b) => a + b, 0));
  const venueTotal = Number(payload.venue_total || Object.values(venueCounts).reduce((a, b) => a + b, 0));
  const myTags = Array.isArray(payload.my_tags) ? payload.my_tags.filter(t => SECURITY_VOTE_TAGS.includes(t)) : [];
  if (myTags.length) setMySecurityTags(showId, myTags);
  return { counts, venueCounts, total, venueTotal, myTags, degraded: false };
}

async function fetchSecurityTagStats(showId, venue) {
  const key = String(showId || '');
  const empty = () => ({ counts: SECURITY_VOTE_TAGS.reduce((a, t) => ({ ...a, [t]: 0 }), {}),
    venueCounts: SECURITY_VOTE_TAGS.reduce((a, t) => ({ ...a, [t]: 0 }), {}),
    venueTotal: 0, total: 0, myTags: getMySecurityTags(key), degraded: true });
  if (!key) return empty();
  if (securityVoteCache.has(key)) {
    const cached = securityVoteCache.get(key);
    return { ...cached, myTags: getMySecurityTags(key) };
  }
  const cacheKey = `security:stats:${key}:${String(venue || '')}`;
  const localCached = publicDataCacheRead(cacheKey);
  if (localCached && typeof localCached === 'object') {
    return { ...localCached, myTags: getMySecurityTags(key) };
  }
  if (typeof SUPABASE_URL === 'undefined' || !SUPABASE_URL) return empty();
  try {
    // 只发一次 RPC；失败（含 402 / 网络错误 / 未部署）直接降级，不做任何自动回退或重试。
    const rpcData = await securityRpc('get_security_votes', {
      p_show_id: key,
      p_hw_hash: getDeviceSignature(),
      p_venue: String(venue || '')
    });
    if (rpcData && typeof rpcData === 'object') {
      const stats = mapSecurityRpcPayload(rpcData, key);
      securityVoteCache.set(key, stats);
      publicDataCacheWrite(cacheKey, stats);
      return stats;
    }
  } catch (e) { /* 静默降级，等用户重新打开详情再试 */ }
  return empty();
}

// 兼容旧调用名：level 版页面已升级为标签版
async function fetchSecurityVoteStats(showKey, venue) {
  const stats = await fetchSecurityTagStats(showKey, venue);
  return { ...stats, myVote: stats.myTags.length ? { tags: stats.myTags } : null };
}

async function securityVoteRequest(path, options) {
  return fetch(`${SUPABASE_URL}/rest/v1/${SECURITY_VOTE_TABLE}${path}`, {
    ...options,
    headers: { ...SB_HEADERS, 'Content-Type': 'application/json', ...(options && options.headers) }
  });
}

async function toggleSecurityTag(showId, venue, tag) {
  const key = String(showId || '');
  if (!key || !SECURITY_VOTE_TAGS.includes(tag)) return { ok: false, error: '参数不合法' };
  const mine = getMySecurityTags(key);
  const active = mine.includes(tag);
  const nextTags = active ? mine.filter(t => t !== tag) : [...mine, tag];
  // 先本地乐观更新：同浏览器多标签页即时一致，页面不等待网络
  setMySecurityTags(key, nextTags);
  securityVoteCache.clear();
  publicDataCacheClearPrefix('security:stats:');
  if (typeof SUPABASE_URL === 'undefined' || !SUPABASE_URL) return { ok: false, error: '未配置云端' };

  const hwHash = getDeviceSignature();
  try {
    // 数据库内部完成「有则删、无则插」的 toggle，并保证 UNIQUE(show_id, voter_key, tag)
    const rpcData = await securityRpc('submit_security_vote', {
      p_show_id: key,
      p_tag: tag,
      p_hw_hash: hwHash,
      p_venue: String(venue || '')
    });
    if (rpcData && typeof rpcData === 'object') {
      const stats = mapSecurityRpcPayload(rpcData, key);
      securityVoteCache.set(key, stats);
      return { ok: true, tags: stats.myTags };
    }
    return { ok: true, tags: nextTags };
  } catch (e) {
    // RPC 未部署：回退 REST（用 local:visitor_id 充当 voter_key，保持同一唯一键语义）
    const voterKey = `local:${getVisitorId()}`;
    try {
      if (active) {
        const path = `?show_id=eq.${encodeURIComponent(key)}&tag=eq.${encodeURIComponent(tag)}&voter_key=eq.${encodeURIComponent(voterKey)}`;
        const res = await securityVoteRequest(path, { method: 'DELETE', headers: { 'Prefer': 'return=minimal' } });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
      } else {
        const payload = { show_id: key, tag, voter_key: voterKey, visitor_id: getVisitorId(), hw_hash: hwHash };
        if (venue) payload.venue = String(venue);
        const insert = body => securityVoteRequest('', {
          method: 'POST',
          headers: { 'Prefer': 'resolution=merge-duplicates,return=minimal' },
          body: JSON.stringify([body])
        });
        let res = await insert(payload);
        if (!res.ok && payload.venue) {
          delete payload.venue;
          res = await insert(payload);
        }
        if (!res.ok && res.status !== 409) throw new Error(`HTTP ${res.status}`);
      }
      return { ok: true, tags: nextTags };
    } catch (e2) {
      return { ok: false, tags: nextTags, error: String(e2 && e2.message || e2) };
    }
  }
}

// 兼容旧调用名：等级投票映射为标签投票（严格/宽松）
async function submitSecurityVote(showKey, venue, level, tags) {
  const key = String(showKey || '');
  if (!key) return { ok: false, error: '缺少场次' };
  if (typeof window.onerlandReadOnlyGate === 'function' && window.onerlandReadOnlyGate('安检投票')) return { ok: false, error: 'readonly' };
  if (!level) {
    const mine = getMySecurityTags(key);
    for (const t of mine) await toggleSecurityTag(key, venue, t);
    setMySecurityTags(key, []);
    return { ok: true, cancel: true };
  }
  const mapped = level === '宽松放行' ? '安检宽松' : '安检严格';
  const res = await toggleSecurityTag(key, venue, mapped);
  return res.ok ? { ok: true } : res;
}

// 同浏览器多标签页：一个窗口投票，其余窗口毫秒级对齐
function syncSecurityTagsAcrossTabs() {
  securityVoteCache.clear();
  publicDataCacheClearPrefix('security:stats:');
  document.querySelectorAll('[data-security-vote]').forEach(host => { host.dataset.ready = '0'; });
  if (typeof refreshAllSecurityVoteHosts === 'function') {
    try { refreshAllSecurityVoteHosts(); } catch (e) { /* ignore */ }
  } else if (typeof hydrateSecurityVoteBlocks === 'function') {
    try { hydrateSecurityVoteBlocks(); } catch (e) { /* ignore */ }
  }
}

if (!window.__securityTagsStorageBound) {
  window.__securityTagsStorageBound = true;
  window.addEventListener('storage', event => {
    if (event.key !== SECURITY_TAGS_LOCAL_KEY && event.key !== 'onerland_visitor_id_v1') return;
    syncSecurityTagsAcrossTabs();
  });
  let __lastSecurityFocusSyncAt = 0;
  window.addEventListener('focus', () => {
    if (document.visibilityState !== 'visible') return;
    if (window.isSupabaseQuotaBlocked && window.isSupabaseQuotaBlocked()) return;
    const now = Date.now();
    if (now - __lastSecurityFocusSyncAt < 3 * 60 * 1000) return;
    __lastSecurityFocusSyncAt = now;
    syncSecurityTagsAcrossTabs();
  });
}

window.SECURITY_LEVELS = SECURITY_LEVELS;
window.SECURITY_VOTE_TAGS = SECURITY_VOTE_TAGS;
window.SECURITY_TAG_META = SECURITY_TAG_META;
window.getMySecurityTags = getMySecurityTags;
window.setMySecurityTags = setMySecurityTags;
window.fetchSecurityTagStats = fetchSecurityTagStats;
window.toggleSecurityTag = toggleSecurityTag;
window.fetchSecurityVoteStats = fetchSecurityVoteStats;
window.submitSecurityVote = submitSecurityVote;
window.getVisitorId = getVisitorId;
window.getDeviceSignature = getDeviceSignature;
window.getSecurityHwHash = getSecurityHwHash;

// ================= 足迹归档（演出 + 场馆体验共用，同场次覆盖更新） =================
// 已取消场次不计入「已点亮」与城市 / 艺人统计，但本机原始记录不删除，便于恢复
function normalizeFootprintMatchText(value) {
  return String(value == null ? '' : value)
    .toLowerCase()
    .replace(/[\s·•\-—_/\\()（）【】\[\]「」]/g, '');
}

function getCanceledShowRecords() {
  const pool = []
    .concat(Array.isArray(AppState.cloudTickets) ? AppState.cloudTickets : [])
    .concat(Array.isArray(AppState.cloudArchives) ? AppState.cloudArchives : []);
  return pool.filter(item => isShowCanceled(item));
}

function isFootprintCanceled(footprint) {
  const f = footprint || {};
  const fDate = String(f.date || '').slice(0, 10);
  if (!fDate) return false;
  const fTitle = normalizeFootprintMatchText(f.title);
  const fVenue = normalizeFootprintMatchText(f.venue);
  const fShowKey = normalizeFootprintMatchText(f.showKey);
  return getCanceledShowRecords().some(show => {
    const sDate = String(show.show_date || show.showDate || '').slice(0, 10);
    if (!sDate || sDate !== fDate) return false;
    const sTitle = normalizeFootprintMatchText(show.city || show.title);
    const sVenue = normalizeFootprintMatchText(show.venue);
    const sCity = normalizeFootprintMatchText(show.city);
    if (fShowKey && sVenue && fShowKey.indexOf(`${sVenue}::`) === 0) return true;
    if (fVenue && sVenue && (fVenue === sVenue || fVenue.includes(sVenue) || sVenue.includes(fVenue))) return true;
    if (fTitle && sTitle && (fTitle === sTitle || (sTitle.length >= 2 && fTitle.includes(sTitle)) || (fTitle.length >= 2 && sTitle.includes(fTitle)))) return true;
    if (sCity && sCity.length >= 2 && (fTitle.includes(sCity) || fVenue.includes(sCity))) return true;
    return false;
  });
}

function getActiveFootprints() {
  const list = Array.isArray(AppState.footprints) ? AppState.footprints : [];
  return list.filter(item => !isFootprintCanceled(item));
}

function buildShowKey(venueName, showTitle) {
  return `${normalizeVenueKey(venueName) || '未命名场馆'}::${String(showTitle || '').trim()}`;
}

// 连开 / 多日活动：把起止日期展开成可选单日（最多 10 天），让票夹能选到第二天、第三天
function buildShowDateSpan(start, end, maxDays = 10) {
  const s = String(start || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return [];
  const e = String(end || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(e) || e <= s) return [s];
  const out = [];
  const cursor = new Date(`${s}T12:00:00`);
  const last = new Date(`${e}T12:00:00`);
  while (cursor <= last && out.length < maxDays) {
    const y = cursor.getFullYear();
    const m = String(cursor.getMonth() + 1).padStart(2, '0');
    const d = String(cursor.getDate()).padStart(2, '0');
    out.push(`${y}-${m}-${d}`);
    cursor.setDate(cursor.getDate() + 1);
  }
  return out;
}

function findFootprintIndex({ showKey, title, date, venue } = {}) {
  const list = Array.isArray(AppState.footprints) ? AppState.footprints : [];
  const safeKey = String(showKey || '');
  const safeDate = String(date || '').slice(0, 10);
  const safeTitle = String(title || '').trim();
  const safeVenue = normalizeVenueKey(venue || '');

  if (safeKey) {
    // 连开多天常共用同一个「场馆::标题」键：必须再用日期区分，避免点亮一场连带另一场
    const byKey = list.findIndex(f => String(f.showKey || '') === safeKey
      && (!safeDate || !String(f.date || '').slice(0, 10) || String(f.date || '').slice(0, 10) === safeDate));
    if (byKey >= 0) return byKey;
  }
  if (safeDate) {
    const byTitleDate = list.findIndex(f =>
      String(f.date || '').slice(0, 10) === safeDate && String(f.title || '').trim() === safeTitle);
    if (byTitleDate >= 0) return byTitleDate;
    if (safeVenue) {
      const byVenueDate = list.findIndex(f =>
        String(f.date || '').slice(0, 10) === safeDate && normalizeVenueKey(f.venue || '') === safeVenue);
      if (byVenueDate >= 0) return byVenueDate;
    }
  }
  return -1;
}

// ================= 🏟️ 场馆 / 乐园地标 → 城市（人工兜底字典，优先于文本关键词匹配） =================
// 顺序敏感：更具体的地标必须排在前面（如「重庆华熙」要早于「华熙」）
const VENUE_CITY_LANDMARKS = [
  // 浙江
  ['罗蒙环球乐园', '宁波'], ['罗蒙', '宁波'], ['宁波奥体中心', '宁波'], ['宁波文化广场大剧院', '宁波'],
  ['黄龙体育中心', '杭州'], ['黄龙体育馆', '杭州'], ['杭州奥体', '杭州'], ['杭州大莲花', '杭州'], ['杭州体育馆', '杭州'],
  ['温州奥体中心', '温州'], ['义乌梅湖', '义乌'],
  // 广东
  ['大草地音乐秀场', '佛山'], ['佛山世纪莲', '佛山'], ['佛山国际体育文化演艺中心', '佛山'], ['佛山千灯湖', '佛山'], ['南海体育馆', '佛山'],
  ['宝能国际体育演艺中心', '广州'], ['广州体育馆', '广州'], ['广州大剧院', '广州'], ['广州海心沙', '广州'], ['中山纪念堂', '广州'],
  ['深圳湾体育中心', '深圳'], ['春茧', '深圳'], ['深圳大运中心', '深圳'], ['深圳体育馆', '深圳'],
  ['东莞篮球中心', '东莞'], ['珠海大剧院', '珠海'],
  // 重庆（必须排在通用「华熙」之前，否则「重庆华熙LIVE·鱼洞」会被误判成北京）
  ['重庆华熙', '重庆'], ['华熙live·鱼洞', '重庆'], ['华熙LIVE·鱼洞', '重庆'], ['重庆国际博览中心', '重庆'], ['重庆大剧院', '重庆'],
  // 北京（含五棵松 / 华熙系）
  ['华熙live·五棵松', '北京'], ['华熙LIVE·五棵松', '北京'], ['华熙live', '北京'], ['华熙LIVE', '北京'], ['华熙', '北京'],
  ['五棵松', '北京'], ['凯迪拉克中心', '北京'], ['工人体育场', '北京'], ['国家体育馆', '北京'], ['鸟巢', '北京'],
  ['国家体育场', '北京'], ['北京展览馆', '北京'], ['首都体育馆', '北京'],
  // 上海
  ['梅赛德斯-奔驰文化中心', '上海'], ['梅赛德斯', '上海'], ['奔驰文化中心', '上海'], ['上海体育场', '上海'],
  ['虹口足球场', '上海'], ['东方体育中心', '上海'], ['上海大舞台', '上海'], ['静安体育中心', '上海'],
  // 四川 / 江苏 / 湖北 / 湖南
  ['凤凰山体育公园', '成都'], ['五粮液成都', '成都'], ['成都城市音乐厅', '成都'], ['东安湖体育公园', '成都'],
  ['苏州奥体中心', '苏州'], ['苏州湾大剧院', '苏州'],
  ['武汉体育中心', '武汉'], ['光谷国际网球中心', '武汉'],
  ['长沙贺龙体育场', '长沙'], ['梅溪湖国际文化艺术中心', '长沙'],
  // 其它常见
  ['厦门集美', '厦门'], ['厦门体育中心', '厦门'],
  ['青岛国信体育馆', '青岛'], ['青岛体育中心', '青岛'], ['济南奥体中心', '济南'],
  ['合肥滨湖国际会展中心', '合肥'], ['郑州奥体中心', '郑州'], ['昆明拓东体育场', '昆明'],
  ['沈阳奥体中心', '沈阳'], ['哈尔滨国际会展体育中心', '哈尔滨'],
  ['天津体育馆', '天津'], ['天津奥体中心', '天津'],
  ['海口五源河体育场', '海口'], ['南昌国际体育中心', '南昌'], ['福州海峡奥体', '福州'],
  ['南宁广西体育中心', '南宁'], ['贵阳奥体中心', '贵阳'], ['太原滨河体育中心', '太原'],
  ['石家庄裕彤体育场', '石家庄'], ['长春五环体育馆', '长春'], ['大连体育中心', '大连'],
  ['兰州奥体中心', '兰州'], ['无锡太湖国际博览中心', '无锡'], ['常州奥体中心', '常州'],
  ['西安奥体', '西安'], ['陕西大剧院', '西安']
];

// 地标关键词 → 城市（大小写不敏感，只取第一个命中）
function cityFromVenueLandmark(text) {
  const raw = String(text || '').toLowerCase();
  if (!raw.trim()) return '';
  const hit = VENUE_CITY_LANDMARKS.find(([kw]) => raw.indexOf(String(kw).toLowerCase()) >= 0);
  return hit ? hit[1] : '';
}

window.VENUE_CITY_LANDMARKS = VENUE_CITY_LANDMARKS;
window.cityFromVenueLandmark = cityFromVenueLandmark;

// 「未知城市 / 空」统一视为未识别
function isUnknownFootprintCity(city) {
  const name = String(city == null ? '' : city).trim();
  if (!name) return true;
  return /^(未知城市|未知|待定|暂无|undefined|null)$/.test(name);
}
window.isUnknownFootprintCity = isUnknownFootprintCity;

// 从单条足迹的标题 / 场馆 / 显式 city 中识别城市（依次尝试，识别不到返回空）
function detectFootprintCity(payload = {}) {
  const explicit = String(payload.city || '').trim();
  if (explicit && !isUnknownFootprintCity(explicit)) {
    const norm = typeof normalizeCityName === 'function' ? normalizeCityName(explicit) : explicit.replace(/[省市县区]$/g, '');
    if (norm) return norm;
  }
  // 场馆 / 乐园地标优先：罗蒙环球乐园→宁波、大草地音乐秀场→佛山、华熙→北京…
  const byLandmark = cityFromVenueLandmark(`${payload.venue || ''} ${payload.title || ''}`);
  if (byLandmark) return byLandmark;
  const text = `${payload.title || ''} ${payload.venue || ''}`;
  if (!text.trim()) return '';
  const stops = [...text.matchAll(/([\u4e00-\u9fa5]{2,6})站/g)];
  for (let i = stops.length - 1; i >= 0; i--) {
    const c = stops[i][1].replace(/[省市县区]$/g, '');
    if (!c || /收官|加场|返场|首站|最终|巡演|演出|音乐节|演唱会|开票|预售/.test(c)) continue;
    return c;
  }
  const list = (typeof KNOWN_CITY_NAMES !== 'undefined' && Array.isArray(KNOWN_CITY_NAMES) && KNOWN_CITY_NAMES.length)
    ? KNOWN_CITY_NAMES
    : Object.keys(typeof CITY_TO_PROVINCE !== 'undefined' ? CITY_TO_PROVINCE : {});
  const hit = list.slice().sort((a, b) => b.length - a.length).find(c => text.includes(c));
  return hit || (typeof extractCityFromVenue === 'function' ? extractCityFromVenue(payload.venue || '') : '') || '';
}

// 同场次重复保存只覆盖更新，绝不产生重复足迹条目
function upsertFootprintEntry(payload = {}) {
  const list = Array.isArray(AppState.footprints) ? [...AppState.footprints] : [];
  const idx = findFootprintIndex(payload);
  const base = idx >= 0 ? list[idx] : {
    id: Date.now(),
    createdAt: new Date().toLocaleDateString()
  };
  // 城市只从「本条足迹自身」的字段推断，绝不拿旧条目或固定城市兜底（修复多城市全变北京）
  const city = detectFootprintCity(payload) || (idx >= 0 ? String(base.city || '') : '') || '未知城市';
  const next = {
    ...base,
    showKey: payload.showKey || base.showKey || '',
    title: payload.title || base.title || '未命名场次',
    date: (payload.date || base.date || new Date().toISOString().slice(0, 10)).slice(0, 10),
    venue: payload.venue || base.venue || '',
    city,
    artist: payload.artist || base.artist || 'ONER',
    updatedAt: new Date().toLocaleString('zh-CN'),
    updatedAtMs: Date.now()
  };
  ['seatArea', 'venueScores', 'experienceNote', 'ratedAt', 'noteUpdatedAt', 'securityLevel', 'securityDetail', 'securityUpdatedAt', 'buddyName', 'rating', 'oneLiner', 'currency', 'cost', 'liveHours'].forEach(key => {
    if (payload[key] !== undefined) next[key] = payload[key];
  });
  if (idx >= 0) list[idx] = next;
  else list.unshift(next);
  AppState.footprints = list;
  localStorage.setItem(LOCAL_KEYS.FOOTPRINTS, JSON.stringify(AppState.footprints));
  notifyFootprintsChanged({ reason: idx >= 0 ? 'update' : 'create', record: next });
  return next;
}

window.buildShowKey = buildShowKey;
window.findFootprintIndex = findFootprintIndex;
window.upsertFootprintEntry = upsertFootprintEntry;

// 🤝 同行搭子昵称：只存本机，绝不上传对方任何联系方式
function updateFootprintBuddy(id, buddyName) {
  const list = Array.isArray(AppState.footprints) ? [...AppState.footprints] : [];
  const idx = list.findIndex(f => String(f.id) === String(id));
  if (idx < 0) return { ok: false };
  const name = String(buddyName || '').trim().slice(0, 20);
  list[idx] = { ...list[idx], buddyName: name, buddyUpdatedAt: new Date().toLocaleString('zh-CN'), updatedAtMs: Date.now() };
  AppState.footprints = list;
  localStorage.setItem(LOCAL_KEYS.FOOTPRINTS, JSON.stringify(AppState.footprints));
  notifyFootprintsChanged({ reason: 'update', record: list[idx] });
  return { ok: true, entry: list[idx] };
}
window.updateFootprintBuddy = updateFootprintBuddy;

// ================= 2. 脱敏票根核验状态（上传 → 等待审核通过 → 才解锁评分） =================
const VERIFIED_TICKETS_KEY = 'onerland_verified_ticket_shows_v1';

function getVerifiedTicketMap() {
  try {
    const raw = JSON.parse(localStorage.getItem(VERIFIED_TICKETS_KEY) || '{}');
    return raw && typeof raw === 'object' ? raw : {};
  } catch (e) {
    return {};
  }
}

// 只有云端复核通过才算解锁，未上传图片没有任何本地绕过通道
function isShowTicketVerified(showKey) {
  const record = getVerifiedTicketMap()[showKey];
  return Boolean(record && record.cloudStatus === 'approved');
}


// 提交脱敏票根：只记录「等待审核」状态，不再本地直接解锁
function markTicketProofSubmitted(showKey, extra = {}) {
  const map = getVerifiedTicketMap();
  map[showKey] = {
    verified: false,
    cloudStatus: 'pending',
    submittedAt: new Date().toLocaleString('zh-CN'),
    ...(extra || {})
  };
  localStorage.setItem(VERIFIED_TICKETS_KEY, JSON.stringify(map));
}

// ---- 云端复核状态（与本地核验并存）----
function getProofCloudStatus(showKey) {
  const map = getVerifiedTicketMap();
  return map[showKey]?.cloudStatus || null;
}

function setProofCloudStatus(showKey, status, extra) {
  const map = getVerifiedTicketMap();
  if (!map[showKey]) return;
  map[showKey].cloudStatus = status;
  if (extra) Object.assign(map[showKey], extra);
  localStorage.setItem(VERIFIED_TICKETS_KEY, JSON.stringify(map));
}

// 演出海报独立存储：禁止把 Base64 大图塞进 tickets RPC，先换公网 URL 再写库
// 单条保存与批量 OCR 保存共用同一个真实 Bucket，避免批量路径写出不存在的桶名
const SHOW_POSTER_STORAGE_BUCKET = 'posters';

async function uploadBlobToExternalHostIfConfigured(blob, filename, folder) {
  const extUrl = (typeof OnerSupabaseConfig !== 'undefined' && typeof OnerSupabaseConfig.getExternalImageUploadUrl === 'function')
    ? OnerSupabaseConfig.getExternalImageUploadUrl()
    : '';
  if (!extUrl) return '';
  const form = new FormData();
  form.append('file', blob, filename);
  if (folder) form.append('folder', folder);
  const res = await __onerFetch(extUrl, { method: 'POST', idempotent: false, body: form });
  if (!res.ok) throw new Error(`外部图床上传失败 HTTP ${res.status}`);
  const data = await res.json();
  const url = String((data && (data.url || (data.data && data.data.url))) || '').trim();
  if (!url) throw new Error('外部图床未返回图片地址');
  return url;
}

async function uploadTourPosterToCloud(source, folder) {
  const raw = source;
  if (!raw) return '';
  if (typeof raw === 'string' && /^https?:\/\//i.test(raw)) return raw;
  const sbKey = __onerSbKey();
  if (typeof SUPABASE_URL === 'undefined' || !SUPABASE_URL || !sbKey) {
    throw new Error('图片存储服务未配置');
  }

  if (typeof raw !== 'string' && typeof window.validateImageFile === 'function') {
    const check = window.validateImageFile(raw, { maxSizeMB: 5 });
    if (!check.ok) throw new Error(check.reason);
  }

  let dataUrl = raw;
  if (typeof raw !== 'string' && typeof raw !== 'undefined' && raw) {
    if (typeof compressImageToDataURL === 'function') {
      dataUrl = await compressImageToDataURL(raw, 640, 0.72, 60 * 1024);
    } else {
      throw new Error('图片压缩模块未加载');
    }
  }
  if (typeof dataUrl !== 'string' || !/^data:image\//i.test(dataUrl)) return String(dataUrl || '');

  const blob = await (await fetch(dataUrl)).blob();
  const mime = blob.type || 'image/jpeg';
  const ext = (mime.split('/')[1] || 'jpg').replace('jpeg', 'jpg').replace('svg+xml', 'svg');
  const safeFolder = String(folder || 'shows').replace(/[^a-zA-Z0-9/_-]/g, '').replace(/^\/+|\/+$/g, '') || 'shows';
  const path = `${safeFolder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;

  // P2.2 长期方案：若配置了外部图床，优先走外部图床降低 Supabase 出网流量
  const externalUrl = await uploadBlobToExternalHostIfConfigured(blob, path.split('/').pop(), safeFolder);
  if (externalUrl) return externalUrl;

  const session = typeof getStoredSession === 'function' ? getStoredSession() : null;
  const authToken = (session && session.access_token) || sbKey;
  const upRes = await __onerFetch(`${SUPABASE_URL}/storage/v1/object/${SHOW_POSTER_STORAGE_BUCKET}/${path}`, {
    method: 'POST',
    idempotent: false,
    headers: {
      'apikey': sbKey,
      'Authorization': `Bearer ${authToken}`,
      'Content-Type': mime,
      'x-upsert': 'false',
      'cache-control': '31536000'
    },
    body: blob
  });
  if (!upRes.ok) {
    let detail = '';
    try { detail = (await upRes.text()).slice(0, 180); } catch (e) { detail = ''; }
    if (/NoSuchBucket|Bucket not found/i.test(detail)) {
      throw new Error(`海报存储桶「${SHOW_POSTER_STORAGE_BUCKET}」尚未创建，请在 Supabase SQL Editor 执行 supabase/fix_batch_save_tours.sql`);
    }
    throw new Error(`海报上传失败 HTTP ${upRes.status}${detail ? `：${detail}` : ''}`);
  }
  return `${SUPABASE_URL}/storage/v1/object/public/${SHOW_POSTER_STORAGE_BUCKET}/${path}`;
}
window.uploadTourPosterToCloud = uploadTourPosterToCloud;

// 上传脱敏票根到云端，settle 后返回结果但不阻塞本地解锁
async function uploadTicketProofToCloud({ showKey, artist, city, showDate, seatArea, file, submitterNickname }) {
  if (!file) return null;
  if (typeof window.validateImageFile === 'function') {
    const check = window.validateImageFile(file, { maxSizeMB: 5 });
    if (!check.ok) throw new Error(check.reason);
  }
  const sbKey = __onerSbKey();
  const session = typeof getStoredSession === 'function' ? getStoredSession() : null;
  const authToken = (session && session.access_token) || sbKey;

  // 脱敏票根需保留可读性，单独允许 150KB；与海报/打卡的 60KB 入库压缩区分。
  const dataUrl = await compressImageToDataURL(file, 1200, 0.72, 150 * 1024);
  const blob = await (await fetch(dataUrl)).blob();
  const ext = (blob.type.split('/')[1] || 'jpeg').replace('jpeg', 'jpg');
  const path = `${showKey}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;

  let storedImageRef = path;
  const externalUrl = await uploadBlobToExternalHostIfConfigured(blob, path.split('/').pop(), 'ticket-proofs');
  if (externalUrl) {
    storedImageRef = externalUrl;
  } else {
    const upRes = await __onerFetch(`${SUPABASE_URL}/storage/v1/object/ticket-proofs/${path}`, {
      method: 'POST',
      idempotent: false,
      headers: {
        'apikey': sbKey,
        'Authorization': `Bearer ${authToken}`,
        'Content-Type': blob.type,
        'x-upsert': 'false',
        // 票根图内容不变，允许浏览器与 CDN 缓存，避免审核时重复回源
        'cache-control': '31536000'
      },
      body: blob
    });
    if (!upRes.ok) {
      throw new Error(`图片上传失败 HTTP ${upRes.status}`);
    }
  }

  const insRes = await __onerFetch(`${SUPABASE_URL}/rest/v1/ticket_proofs`, {
    method: 'POST',
    idempotent: false,
    headers: {
      'apikey': sbKey,
      'Authorization': `Bearer ${authToken}`,
      'Content-Type': 'application/json',
      'Prefer': 'return=representation'
    },
    body: JSON.stringify({
      show_key: showKey,
      artist: artist || null,
      city: city || null,
      show_date: showDate || null,
      seat_area: seatArea || null,
      image_url: storedImageRef,
      submitter_nickname: String(submitterNickname || '').trim().slice(0, 16) || null,
      review_status: 'pending'
    })
  });
  if (!insRes.ok) {
    throw new Error(`核验记录提交失败 HTTP ${insRes.status}`);
  }
  const rows = await insRes.json();
  return { proofId: rows?.[0]?.id || null, imagePath: storedImageRef };
}


// 把自己本机提交过的核验记录与云端状态对齐
// 说明：RLS 只允许 anon 读取 approved 记录，因此这里只能"升级"为 approved，
// 不会误把 pending 覆盖成别的状态。驳回需要管理员侧校验，匿名端拿不到。
async function syncMyProofStatus(showKey) {
  if (!showKey || getProofCloudStatus(showKey) === 'approved') return;
  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/ticket_proofs?show_key=eq.${encodeURIComponent(showKey)}&review_status=eq.approved&select=id&limit=1`,
      { headers: SB_HEADERS }
    );
    if (!res.ok) return;
    const rows = await res.json();
    if (Array.isArray(rows) && rows.length) {
      setProofCloudStatus(showKey, 'approved');
      if (typeof reopenVisibleTourDrawers === 'function') {
        reopenVisibleTourDrawers(['vexp-tour-drawer-', 'vexp-arc-drawer-']);
      }
    }
  } catch (e) {
    /* 静默失败，不影响本地体验 */
  }
}

// ================= 3. 公共场馆客观体验评分（不含评语，仅统计客观选项，样本 >= 5 解锁） =================
const VENUE_EXP_STORAGE_KEY = 'onerland_venue_objective_scores_v3';

function normalizeVenueKey(venueName = '') {
  return (venueName || '').replace(/·/g, ' ').replace(/\s+/g, ' ').trim();
}

function getVenueExperienceList(venueName) {
  const key = normalizeVenueKey(venueName);
  if (!key) return [];
  try {
    const all = JSON.parse(localStorage.getItem(VENUE_EXP_STORAGE_KEY) || '{}');
    return Array.isArray(all[key]) ? all[key] : [];
  } catch (e) {
    return [];
  }
}

function addVerifiedVenueObjectiveScore(venueName, showKey, objectiveScores) {
  if (!isShowTicketVerified(showKey)) {
    throw new Error('本场次脱敏票根尚未通过审核，暂不能发布体验评分');
  }
  const key = normalizeVenueKey(venueName);
  if (!key) return null;
  const all = JSON.parse(localStorage.getItem(VENUE_EXP_STORAGE_KEY) || '{}');
  const list = Array.isArray(all[key]) ? all[key] : [];
  // 同一场次重复保存 → 覆盖旧记录，不堆叠重复样本
  const existing = list.find(x => String(x.showKey) === String(showKey));
  const rest = list.filter(x => String(x.showKey) !== String(showKey));
  const record = {
    id: existing?.id || Date.now(),
    venue: key,
    showKey,
    verified: true,
    seatArea: objectiveScores.seatArea || existing?.seatArea || '',
    queueTime: objectiveScores.queueTime,
    bagCheck: objectiveScores.bagCheck,
    storageType: objectiveScores.storageType,
    acLevel: objectiveScores.acLevel,
    seatSpacing: objectiveScores.seatSpacing,
    viewQuality: objectiveScores.viewQuality,
    showExperience: objectiveScores.showExperience,
    experienceNote: objectiveScores.experienceNote || '',
    createdAt: existing?.createdAt || new Date().toLocaleDateString(),
    updatedAt: new Date().toLocaleString('zh-CN')
  };

  all[key] = [record, ...rest];
  localStorage.setItem(VENUE_EXP_STORAGE_KEY, JSON.stringify(all));
  return record;
}


function buildDistArray(countsMap, total, orderedKeys = null) {
  const keys = orderedKeys
    ? [...orderedKeys, ...Object.keys(countsMap).filter(k => !orderedKeys.includes(k))]
    : Object.keys(countsMap).sort((a, b) => countsMap[b] - countsMap[a]);
  return keys
    .filter(k => (countsMap[k] || 0) > 0 || orderedKeys)
    .map(label => {
      const count = countsMap[label] || 0;
      return { label, count, pct: total ? Math.round((count / total) * 100) : 0 };
    });
}

function computeVenueExperienceStats(venueName) {
  const list = getVenueExperienceList(venueName);
  const total = list.length;
  if (total < 5) {
    return { unlocked: false, total, remaining: 5 - total, list };
  }

  const queueBuckets = { '10分钟内': 0, '10-30分钟': 0, '30-60分钟': 0, '60分钟以上': 0 };
  let bagCheckCount = 0;
  const storageCounts = {};
  const acCounts = {};
  const spacingCounts = {};
  const viewCounts = {};
  const showExpCounts = {};

  list.forEach(item => {
    if (queueBuckets[item.queueTime] !== undefined) queueBuckets[item.queueTime]++;
    if (item.bagCheck === 'strict') bagCheckCount++;
    storageCounts[item.storageType] = (storageCounts[item.storageType] || 0) + 1;
    acCounts[item.acLevel] = (acCounts[item.acLevel] || 0) + 1;
    spacingCounts[item.seatSpacing] = (spacingCounts[item.seatSpacing] || 0) + 1;
    viewCounts[item.viewQuality] = (viewCounts[item.viewQuality] || 0) + 1;
    showExpCounts[item.showExperience] = (showExpCounts[item.showExperience] || 0) + 1;
  });

  return {
    unlocked: true,
    total,
    bagCheckPct: Math.round((bagCheckCount / total) * 100),
    bagCheckCount,
    queueDist: buildDistArray(queueBuckets, total, ['10分钟内', '10-30分钟', '30-60分钟', '60分钟以上']),
    storageDist: buildDistArray(storageCounts, total),
    acDist: buildDistArray(acCounts, total),
    spacingDist: buildDistArray(spacingCounts, total),
    viewDist: buildDistArray(viewCounts, total),
    showExpDist: buildDistArray(showExpCounts, total),
    list
  };
}

// 首屏就把应援色写入全局 CSS 变量，避免导航/徽章先闪默认红
if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', syncGlobalFanTheme);
  } else {
    syncGlobalFanTheme();
  }
}

// ================= 📤 全量备份一键导出 / 📥 恢复（全部 onerland_ 键 + 票夹 IndexedDB） =================
function collectOnerlandLocalData() {
  const data = {};
  try {
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (!key || key.indexOf('onerland_') !== 0) continue;
      data[key] = localStorage.getItem(key);
    }
  } catch (e) { /* 隐私模式可能不可读 */ }
  return data;
}

function setLocalBackupHint(text) {
  const el = document.getElementById('local-backup-hint');
  if (el) el.textContent = text || '';
}

// 真全量导出：localStorage 里全部 onerland_ 键（原始字符串） + 票夹 IndexedDB 全部记录（含票根图）
async function exportLocalBackup() {
  if (typeof showToast === 'function') showToast('正在整理本机数据…');
  const data = collectOnerlandLocalData();
  try { if (typeof window.refreshTicketWalletCache === 'function') await window.refreshTicketWalletCache(); } catch (e) { /* ignore */ }
  let wallet = [];
  try { wallet = (typeof window.getTicketWalletRecords === 'function' ? window.getTicketWalletRecords() : []) || []; } catch (e) { wallet = []; }
  const d = new Date();
  const pad = n => String(n).padStart(2, '0');
  const stamp = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
  const count = Object.keys(data).length;
  const payload = {
    app: 'onerland',
    kind: 'local-full-backup',
    schema: 2,
    exportedAt: d.toISOString(),
    count,
    counts: { local: count, wallet: wallet.length },
    data,
    wallet
  };
  const fileName = `onerland-full-backup-${stamp}.json`;
  try {
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    if (typeof showToast === 'function') showToast(`已导出全量备份：本机数据 ${count} 项 + 票夹 ${wallet.length} 张`);
    setLocalBackupHint(`✅ 已导出全量备份：本机数据 ${count} 项 · 票夹 ${wallet.length} 张 · ${fileName}`);
  } catch (e) {
    toastError('导出失败：' + (e && e.message ? e.message : '未知错误'));
  }
}

function triggerLocalBackupImport() {
  const input = document.getElementById('local-backup-input');
  if (!input) return;
  input.value = '';
  input.click();
}

// 恢复数据兼容：新版真全量（本机数据 + 票夹）、旧版本机数据、全部备份（full-backup / 旧卡册备份）、扫码迁移文件（票夹 + 足迹）、旧版票夹备份
function normalizeLocalBackupFile(payload) {
  if (!payload || typeof payload !== 'object') return null;
  const localEntries = [];
  let wallet = [];
  let footprints = [];
  const pushLocal = (key, raw) => {
    if (typeof key !== 'string' || key.indexOf('onerland_') !== 0 || typeof raw !== 'string') return;
    localEntries.push([key, raw]);
  };
  const cleanRecords = list => (Array.isArray(list) ? list : []).filter(r => r && r.id != null);
  // ① 新版真全量 / 旧版本机数据（data: 原始字符串键值；扫码迁移文件另走 ③）
  if (payload.app === 'onerland' && payload.kind !== 'admin-beta-migrate' && payload.data && typeof payload.data === 'object' && !Array.isArray(payload.data)) {
    Object.entries(payload.data).forEach(([k, v]) => pushLocal(k, v));
    if (Array.isArray(payload.wallet)) wallet = cleanRecords(payload.wallet);
    if (!localEntries.length && !wallet.length) return null;
    return { localEntries, wallet, footprints, source: payload.kind === 'local-full-backup' ? 'local-full-backup' : 'local-data' };
  }
  // ② 全部备份（卡册 / 账本 / 清单 + 票夹）
  if (payload.kind === 'full-backup' && payload.local && typeof payload.local === 'object') {
    ['onerland_collection_v1', 'onerland_ledger_v1', 'onerland_checklist_v1'].forEach(key => {
      if (payload.local[key] != null) { try { pushLocal(key, JSON.stringify(payload.local[key])); } catch (e) { /* ignore */ } }
    });
    wallet = cleanRecords(Array.isArray(payload.wallet) ? payload.wallet : payload.records);
    if (!localEntries.length && !wallet.length) return null;
    return { localEntries, wallet, footprints, source: 'full-backup' };
  }
  // ③ 扫码迁移文件（票夹 + 足迹）
  if (payload.kind === 'admin-beta-migrate' && payload.data && typeof payload.data === 'object') {
    wallet = cleanRecords(payload.data.wallet);
    footprints = cleanRecords(payload.data.footprints);
    if (!wallet.length && !footprints.length) return null;
    return { localEntries, wallet, footprints, source: 'admin-beta-migrate' };
  }
  // ④ 旧版票夹备份
  if (payload.kind === 'ticket-wallet' && Array.isArray(payload.records)) {
    wallet = cleanRecords(payload.records);
    if (!wallet.length) return null;
    return { localEntries, wallet, footprints, source: 'legacy-wallet' };
  }
  // ⑤ 旧版卡册 / 账本备份（format=onerland-local-backup / {collection,ledger,checklist} / 根 items）
  if (payload.format === 'onerland-local-backup' || payload.collection || payload.ledger || payload.checklist || Array.isArray(payload.items)) {
    if (payload.collection != null) { try { pushLocal('onerland_collection_v1', JSON.stringify(payload.collection)); } catch (e) { /* ignore */ } }
    else if (Array.isArray(payload.items)) { try { pushLocal('onerland_collection_v1', JSON.stringify(payload)); } catch (e) { /* ignore */ } }
    if (payload.ledger != null) { try { pushLocal('onerland_ledger_v1', JSON.stringify(payload.ledger)); } catch (e) { /* ignore */ } }
    if (payload.checklist != null) { try { pushLocal('onerland_checklist_v1', JSON.stringify(payload.checklist)); } catch (e) { /* ignore */ } }
    wallet = cleanRecords(payload.records);
    if (!localEntries.length && !wallet.length) return null;
    return { localEntries, wallet, footprints, source: 'legacy-collection' };
  }
  return null;
}

async function importLocalBackupFromFile(file) {
  if (!file) return;
  let payload = null;
  try { payload = JSON.parse(await file.text()); } catch (e) { payload = null; }
  const parsed = normalizeLocalBackupFile(payload);
  if (!parsed) {
    toastError('❌ 不是 ONERLAND 可识别的备份文件（支持本机数据全量备份、旧版本机数据、全部备份、扫码迁移文件），现有数据没有改动', 5000);
    return;
  }
  const { localEntries, wallet } = parsed;
  // 扫码迁移的足迹：按 id 合并，本机已有的同 id 保留不覆盖
  let fpMergedRaw = '';
  let fpNew = 0;
  if (parsed.footprints.length) {
    const footKey = (window.LOCAL_KEYS && LOCAL_KEYS.FOOTPRINTS) || 'onerland_local_footprints_v1';
    let current = [];
    try { current = JSON.parse(localStorage.getItem(footKey) || '[]') || []; } catch (e) { current = []; }
    if (!Array.isArray(current)) current = [];
    const seen = new Set(current.map(r => String(r && r.id)));
    parsed.footprints.forEach(rec => {
      if (seen.has(String(rec.id))) return;
      seen.add(String(rec.id));
      current.push(rec);
      fpNew += 1;
    });
    if (fpNew) fpMergedRaw = JSON.stringify(current);
  }
  if (!localEntries.length && !wallet.length && !fpNew) {
    toastError('❌ 备份文件里没有可恢复的新数据');
    return;
  }
  const summary = [];
  if (localEntries.length) summary.push(`本机数据 ${localEntries.length} 项`);
  if (wallet.length) summary.push(`票夹 ${wallet.length} 张`);
  if (fpNew) summary.push(`足迹 ${fpNew} 条`);
  if (!await confirmModal(`将合并恢复：${summary.join('、')}。\n本机数据同名键与票夹同 ID 以备份为准（票夹保留本机已有的票根图），其它本机设置和新增数据保留。继续吗？`, { okText: "恢复", danger: false })) return;
  try {
    localEntries.forEach(([k, v]) => localStorage.setItem(k, v));
    if (fpMergedRaw) localStorage.setItem((window.LOCAL_KEYS && LOCAL_KEYS.FOOTPRINTS) || 'onerland_local_footprints_v1', fpMergedRaw);
  } catch (e) {
    toastError('❌ 写入本机存储失败：' + (e && e.message ? e.message : '未知错误'));
    return;
  }
  let walletAdded = 0;
  let walletUpdated = 0;
  let walletSkipped = 0;
  if (wallet.length && typeof window.putTicketWalletRecord === 'function') {
    try { if (typeof window.refreshTicketWalletCache === 'function') await window.refreshTicketWalletCache(); } catch (e) { /* ignore */ }
    const localMap = new Map(((typeof window.getTicketWalletRecords === 'function' ? window.getTicketWalletRecords() : []) || []).map(r => [String(r.id), r]));
    for (const rec of wallet) {
      try {
        const mine = localMap.get(String(rec.id));
        if (!mine) {
          await window.putTicketWalletRecord(rec);
          walletAdded += 1;
        } else {
          const merged = Object.assign({}, mine, rec);
          ['thumb', 'full', 'ticketImage'].forEach(k => { if (!rec[k] && mine[k]) merged[k] = mine[k]; });
          await window.putTicketWalletRecord(merged);
          walletUpdated += 1;
        }
      } catch (e) { walletSkipped += 1; }
    }
    try { if (typeof window.refreshTicketWalletCache === 'function') await window.refreshTicketWalletCache(); } catch (e) { /* ignore */ }
  }
  const walletNote = wallet.length ? ` · 票夹新增 ${walletAdded} / 更新 ${walletUpdated}${walletSkipped ? ` / 失败 ${walletSkipped}` : ''}` : '';
  setLocalBackupHint(`✅ 已恢复本机数据 ${localEntries.length} 项${fpNew ? ` · 足迹 ${fpNew} 条` : ''}${walletNote}，即将刷新…`);
  showToast('数据已恢复，正在刷新…', 'success', 1500);
  setTimeout(() => location.reload(), 1600);
}

// ================= 海报预览灯箱 =================
let posterLightboxVersions = { official: '', original: '', current: 'official', info: '' };

function renderPosterLightboxTabs() {
  const tabs = document.getElementById('phd-version-tabs');
  const hasBoth = Boolean(posterLightboxVersions.official && posterLightboxVersions.original);
  if (tabs) {
    tabs.classList.toggle('hidden', !hasBoth);
    tabs.classList.toggle('flex', hasBoth);
  }
  const dates = String(posterLightboxVersions.info || '').match(/\d{4}[-./]\d{1,2}[-./]\d{1,2}/g) || [];
  const originalTab = document.getElementById('phd-tab-original');
  const officialTab = document.getElementById('phd-tab-official');
  if (originalTab) originalTab.textContent = dates[0] ? `改期前（原定 ${dates[0]}）` : '改期前（原定）';
  if (officialTab) officialTab.textContent = dates[1] ? `改期后（最终 ${dates[1]}）` : '改期后（最终）';
  document.querySelectorAll('[data-phd-version]').forEach(btn => {
    btn.classList.toggle('is-active', btn.dataset.phdVersion === posterLightboxVersions.current);
  });
}

// 无初版海报时，弹窗顶部展示完整改期变更条幅
function renderPosterLightboxReschedule() {
  const bar = document.getElementById('phd-reschedule');
  if (!bar) return;
  const info = String(posterLightboxVersions.info || '').trim();
  if (!info || (posterLightboxVersions.original && posterLightboxVersions.official)) {
    bar.classList.add('hidden');
    bar.textContent = '';
    return;
  }
  bar.classList.remove('hidden');
  bar.textContent = `🔄 ${info}`;
}

function setPosterLightboxImage(src) {
  const img = document.getElementById('phd-img');
  const loading = document.getElementById('phd-loading');
  if (!img || !src) return;
  img.classList.remove('is-ready');
  if (loading) {
    loading.textContent = '海报加载中...';
    loading.style.display = 'flex';
  }
  img.setAttribute('src', src);
}

// ===== 弹窗打开时锁定底层页面滚动（防滚动穿透），关闭后恢复原滚动位置 =====
let __scrollLockY = 0;
let __scrollLocked = false;

function lockBodyScroll() {
  if (__scrollLocked) return;
  __scrollLockY = window.scrollY || window.pageYOffset || 0;
  const body = document.body;
  body.style.position = 'fixed';
  body.style.top = `-${__scrollLockY}px`;
  body.style.left = '0';
  body.style.right = '0';
  body.style.width = '100%';
  body.style.overflow = 'hidden';
  __scrollLocked = true;
}

function unlockBodyScroll() {
  if (!__scrollLocked) return;
  const body = document.body;
  body.style.position = '';
  body.style.top = '';
  body.style.left = '';
  body.style.right = '';
  body.style.width = '';
  body.style.overflow = '';
  __scrollLocked = false;
  window.scrollTo({ top: __scrollLockY, left: 0, behavior: 'auto' });
}

// 需要锁定滚动的弹窗集合：专题档案、单站详情、海报大图、外部跳转确认等
const SCROLL_LOCK_MODAL_IDS = [
  'series-detail-modal',
  'series-stop-modal',
  'poster-hd-lightbox',
  'external-jump-modal'
];

function syncBodyScrollLock() {
  const anyOpen = SCROLL_LOCK_MODAL_IDS.some(id => {
    const el = document.getElementById(id);
    return el && !el.classList.contains('hidden');
  });
  if (anyOpen) lockBodyScroll();
  else unlockBodyScroll();
}

function watchScrollLockModals() {
  if (typeof MutationObserver === 'undefined' || !document.body) return;
  const observer = new MutationObserver(syncBodyScrollLock);
  SCROLL_LOCK_MODAL_IDS.forEach(id => {
    const el = document.getElementById(id);
    if (el) observer.observe(el, { attributes: true, attributeFilter: ['class'] });
  });
  syncBodyScrollLock();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', watchScrollLockModals);
} else {
  setTimeout(watchScrollLockModals, 0);
}
window.lockBodyScroll = lockBodyScroll;
window.unlockBodyScroll = unlockBodyScroll;
window.syncBodyScrollLock = syncBodyScrollLock;

function openPosterLightbox(src, title, original, startVersion) {
  const box = document.getElementById('poster-hd-lightbox');
  const img = document.getElementById('phd-img');
  if (!box || !img || !src) return;
  const titleEl = document.getElementById('phd-title');
  if (titleEl) {
    titleEl.textContent = String(title || '')
      .replace(/\s*·\s*(海报|往日海报|演出海报)$/g, '')
      .trim();
  }
  posterLightboxVersions = {
    official: String(src || ''),
    original: String(original || ''),
    current: startVersion === 'original' && original ? 'original' : 'official',
    info: String(arguments[4] || '').trim()
  };
  renderPosterLightboxReschedule();
  renderPosterLightboxTabs();
  setPosterLightboxImage(posterLightboxVersions[posterLightboxVersions.current]);
  box.classList.remove('hidden');
  document.body.classList.add('phd-open');
}

function switchPosterLightboxVersion(version) {
  const target = version === 'original' ? 'original' : 'official';
  const src = posterLightboxVersions[target];
  if (!src) return;
  posterLightboxVersions.current = target;
  renderPosterLightboxTabs();
  setPosterLightboxImage(src);
}

function openPosterLightboxFromButton(btn) {
  if (!btn) return;
  openPosterLightbox(
    btn.dataset.officialPoster || '',
    btn.dataset.posterTitle || '',
    btn.dataset.originalPoster || '',
    btn.dataset.startVersion || 'official',
    btn.dataset.rescheduleInfo || ''
  );
}

function onPosterLightboxLoaded(img) {
  const loading = document.getElementById('phd-loading');
  if (loading) loading.style.display = 'none';
  if (img) img.classList.add('is-ready');
}

function onPosterLightboxError(img) {
  const loading = document.getElementById('phd-loading');
  if (loading) {
    loading.style.display = 'flex';
    loading.textContent = '海报加载失败，可稍后重试';
  }
  if (img) img.classList.remove('is-ready');
}

function closePosterLightbox() {
  const box = document.getElementById('poster-hd-lightbox');
  if (!box || box.classList.contains('hidden')) return;
  box.classList.add('hidden');
  document.body.classList.remove('phd-open');
  const img = document.getElementById('phd-img');
  if (img) {
    img.classList.remove('is-ready');
    img.removeAttribute('src');
  }
}

document.addEventListener('keydown', e => {
  if (e.key === 'Escape') closePosterLightbox();
});
window.openPosterLightbox = openPosterLightbox;
window.openShowtimeGallery = openShowtimeGallery;
window.buildShowtimePillHtml = buildShowtimePillHtml;
window.openPosterLightboxFromButton = openPosterLightboxFromButton;
window.switchPosterLightboxVersion = switchPosterLightboxVersion;
window.closePosterLightbox = closePosterLightbox;
window.onPosterLightboxLoaded = onPosterLightboxLoaded;
window.onPosterLightboxError = onPosterLightboxError;

// ===== 横版海报自适应：横图抽成全卡宽幅条（完整不裁切），竖图保持原 3:4 缩略 =====
function unwidePromotePoster(box) {
  if (!box || box.dataset.widePromoted !== '1') return;
  const banner = box.parentElement && box.parentElement.querySelector('.wide-poster-banner');
  const img = banner && banner.querySelector('img');
  if (img) {
    img.removeAttribute('style');
    box.appendChild(img);
  }
  if (banner && banner.parentElement) banner.parentElement.removeChild(banner);
  box.style.display = '';
  delete box.dataset.widePromoted;
  delete box.dataset.widePromotedSrc;
}

function promoteWidePoster(box, img) {
  const card = box.closest('.show-card');
  if (!card || box.dataset.widePromoted === '1') return;
  box.dataset.widePromoted = '1';
  box.dataset.widePromotedSrc = img.getAttribute('src') || '';
  const banner = document.createElement('div');
  banner.className = 'wide-poster-banner';
  banner.style.cssText = 'display:block;width:100%;margin:0 0 10px;border-radius:12px;overflow:hidden;border:1px solid #cbd5e1;background:linear-gradient(145deg,#f8fafc,#e7ecf3 46%,#cdd6e2);';
  img.style.cssText = 'display:block;width:auto;max-width:100%;height:auto;max-height:230px;margin:0 auto;object-fit:contain;object-position:center;cursor:zoom-in;';
  banner.appendChild(img);
  card.insertBefore(banner, card.firstChild);
  box.style.display = 'none';
}

function markWidePoster(img) {
  if (!img || img.tagName !== 'IMG') return;
  const box = img.closest('.poster-square-box');
  if (!box) return;
  if (!img.naturalWidth || !img.naturalHeight) return;
  const wide = (img.naturalWidth / img.naturalHeight) >= 1.15;
  if (wide) {
    if (box.dataset.widePromoted !== '1') promoteWidePoster(box, img);
  } else if (box.dataset.widePromoted === '1') {
    unwidePromotePoster(box);
  }
}

function markWidePosters(root) {
  const scope = (root && root.querySelectorAll) ? root : document;
  const imgs = scope.querySelectorAll('.poster-square-box img');
  for (let i = 0; i < imgs.length; i += 1) markWidePoster(imgs[i]);
}
window.markWidePoster = markWidePoster;
window.markWidePosters = markWidePosters;

window.addEventListener('load', (e) => {
  const t = e.target;
  if (t && t.tagName === 'IMG') markWidePoster(t);
}, true);

let widePosterSweepTimer = 0;
function scheduleWidePosterSweep() {
  if (widePosterSweepTimer) return;
  widePosterSweepTimer = setTimeout(() => {
    widePosterSweepTimer = 0;
    try { markWidePosters(document); } catch (e) { /* ignore */ }
  }, 150);
}
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', scheduleWidePosterSweep, { once: true });
} else {
  scheduleWidePosterSweep();
}
try {
  const wideObserver = new MutationObserver(scheduleWidePosterSweep);
  wideObserver.observe(document.documentElement, { childList: true, subtree: true });
} catch (e) { /* ignore */ }

/* 导出角标可选开关：默认关闭，所有工具导出统一读取该设置 */
(function () {
  const EXPORT_WATERMARK_KEY = 'onerland_export_watermark_v1';
  window.EXPORT_WATERMARK_KEY = EXPORT_WATERMARK_KEY;
  window.exportWatermarkEnabled = function () {
    try { return localStorage.getItem(EXPORT_WATERMARK_KEY) === '1'; } catch (e) { return false; }
  };
  window.exportWatermarkPrefix = function (suffix) {
    return window.exportWatermarkEnabled() ? `ONERLAND${suffix || ''}` : '';
  };
  window.syncExportWatermarkControls = function (root) {
    const scope = root && root.querySelectorAll ? root : document;
    const on = window.exportWatermarkEnabled();
    const list = scope.querySelectorAll('[data-export-watermark-toggle]');
    for (let i = 0; i < list.length; i += 1) list[i].checked = on;
  };
  window.setExportWatermark = function (on) {
    try { localStorage.setItem(EXPORT_WATERMARK_KEY, on ? '1' : '0'); } catch (e) { /* ignore */ }
    window.syncExportWatermarkControls(document);
  };
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { window.syncExportWatermarkControls(document); }, { once: true });
  } else {
    window.syncExportWatermarkControls(document);
  }
})();
