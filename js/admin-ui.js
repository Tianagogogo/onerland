let adminScheduleImgs = [];
let adminScheduleImgsLoaded = false;
let adminBoothImgs = [];
let adminTransportImgs = [];
let adminEntryImgs = [];

// ================= 🛠️ 独立管理台分板块 Tab =================
const ADMIN_CONSOLE_TAB_KEY = 'onerland_admin_console_tab_v1';
const ADMIN_CONSOLE_TABS = ['shows', 'media', 'chant', 'system'];

function getAdminConsoleTab() {
  try {
    const saved = String(sessionStorage.getItem(ADMIN_CONSOLE_TAB_KEY) || 'shows');
    return ADMIN_CONSOLE_TABS.includes(saved) ? saved : 'shows';
  } catch (e) { return 'shows'; }
}

function setAdminConsoleTab(tab, persist) {
  const target = ADMIN_CONSOLE_TABS.includes(String(tab)) ? String(tab) : 'shows';
  document.querySelectorAll('[data-admin-tab]').forEach(btn => {
    const active = btn.getAttribute('data-admin-tab') === target;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-selected', active ? 'true' : 'false');
  });
  document.querySelectorAll('[data-admin-panel]').forEach(panel => {
    panel.classList.toggle('hidden', panel.getAttribute('data-admin-panel') !== target);
  });
  if (persist !== false) {
    try { sessionStorage.setItem(ADMIN_CONSOLE_TAB_KEY, target); } catch (e) { /* ignore */ }
  }
  if (target === 'media' && typeof loadMediaSubmissions === 'function') {
    try { loadMediaSubmissions(true); } catch (e) { /* ignore */ }
  }
  if (target === 'system' && typeof loadAdminVisitStats === 'function') {
    try { loadAdminVisitStats(false); } catch (e) { /* ignore */ }
  }
}

function restoreAdminConsoleTab() {
  setAdminConsoleTab(getAdminConsoleTab(), false);
}

function initAdminConsoleTabs() {
  restoreAdminConsoleTab();
  const modal = document.getElementById('hidden-admin-modal');
  if (!modal || modal.dataset.tabsObserved === '1') return;
  modal.dataset.tabsObserved = '1';
  let wasHidden = modal.classList.contains('hidden');
  const observer = new MutationObserver(() => {
    const hidden = modal.classList.contains('hidden');
    if (wasHidden && !hidden) {
      if (modal.dataset && modal.dataset.editingId) setAdminConsoleTab('shows');
      else restoreAdminConsoleTab();
    } else if (!wasHidden && hidden && modal.dataset) {
      // 上传 / OCR 期间被任何逻辑隐藏：立即拉回来，并保持原分类标签
      if (adminPanelLock.busy) {
        keepAdminPanelOpen();
        wasHidden = modal.classList.contains('hidden');
        return;
      }
      modal.dataset.editingId = '';
    }
    wasHidden = hidden;
  });
  observer.observe(modal, { attributes: true, attributeFilter: ['class'] });
}

function openChantAdminFromConsole(mode) {
  const modal = document.getElementById('hidden-admin-modal');
  if (modal) modal.classList.add('hidden');
  if (typeof switchMainTab === 'function') switchMainTab('chant');
  setTimeout(() => {
    if (mode === 'new' && typeof openChantEditor === 'function') openChantEditor();
    else if (mode === 'import' && typeof openChantEditor === 'function') {
      openChantEditor();
      setTimeout(() => {
        const btn = document.getElementById('chant-import-btn');
        if (btn) btn.focus();
      }, 350);
    } else if (mode === 'manage' && typeof renderChantPage === 'function') {
      renderChantPage();
    }
  }, 320);
}

async function clearOnerlandAdminCaches() {
  if (!await confirmModal('确定清理本站缓存并刷新页面？不会删除云端内容与本地观看笔记。', { okText: "清理并刷新", danger: false })) return;
  const status = document.getElementById('admin-cache-clear-status');
  if (status) status.textContent = '⏳ 正在清理缓存…';
  try {
    if (typeof window !== 'undefined' && 'caches' in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map(key => caches.delete(key)));
    }
    if (navigator.serviceWorker && navigator.serviceWorker.getRegistrations) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map(reg => reg.unregister()));
    }
    ['onerland_oner_daily_cache_v1', 'onerland_lite_rows_v1'].forEach(key => {
      try { localStorage.removeItem(key); } catch (e) { /* ignore */ }
    });
    if (status) status.textContent = '✅ 已清理，正在刷新…';
    setTimeout(() => window.location.reload(), 600);
  } catch (e) {
    if (status) status.textContent = `⚠️ 清理失败：${e && e.message ? e.message : '未知错误'}`;
  }
}



function renderAdminBoothThumbs() {
  const box = document.getElementById('adm-booth-thumbs');
  if (!box) return;
  box.innerHTML = adminBoothImgs.length
    ? adminBoothImgs.map((src, i) => `
        <div class="relative w-14 h-14 rounded-lg overflow-hidden border border-slate-300 bg-white">
          <img src="${String(src).replace(/"/g, '&quot;')}" onclick="openLightbox(this.src, '官方小卖部 #${i + 1}')" class="w-full h-full object-cover cursor-zoom-in" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.style.display='none'" />
          <button type="button" onclick="adminBoothImgs.splice(${i}, 1); renderAdminBoothThumbs();" class="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-slate-900/80 text-white text-[10px]">✕</button>
        </div>
      `).join('')
    : `<span class="text-[11px] text-slate-400">暂无图片（可上传位置图、价目表或现场实拍）</span>`;
}

async function handleAdminBoothFiles(event) {
  const files = Array.from(event.target.files || []);
  const remain = Math.max(0, 4 - adminBoothImgs.length);
  const picked = files.slice(0, remain);
  if (files.length > remain && typeof showToast === 'function') showToast('小卖部图片最多 4 张');
  for (const file of picked) {
    try {
      const dataUrl = typeof compressTimetableImage === 'function'
        ? await compressTimetableImage(file, 1600, 0.82)
        : await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = ev => resolve(ev.target.result);
            reader.onerror = reject;
            reader.readAsDataURL(file);
          });
      if (dataUrl) adminBoothImgs.push(dataUrl);
    } catch (e) {
      console.warn('小卖部图片读取失败', e);
    }
  }
  event.target.value = '';
  renderAdminBoothThumbs();
}

function addAdminBoothUrl() {
  const inp = document.getElementById('adm-booth-url');
  const raw = (inp?.value || '').trim();
  const val = typeof normalizeMediaUrl === 'function' ? normalizeMediaUrl(raw) : raw;
  if (inp && val !== raw) inp.value = val;
  if (!val) return;
  if (adminBoothImgs.length >= 4) {
    if (typeof showToast === 'function') showToast('小卖部图片最多 4 张');
    return;
  }
  if (adminBoothImgs.includes(val)) return;
  adminBoothImgs.push(val);
  inp.value = '';
  renderAdminBoothThumbs();
}

function clearAdminBoothImgs() {
  adminBoothImgs = [];
  renderAdminBoothThumbs();
}

const ADMIN_GUIDE_IMG_CONF = {
  transport: { box: 'adm-transport-thumbs', input: 'adm-transport-url', label: '交通路线图' },
  entry: { box: 'adm-entry-thumbs', input: 'adm-entry-url', label: '入场指引图' }
};

function adminGuideImgsByKind(kind) {
  return kind === 'entry' ? adminEntryImgs : adminTransportImgs;
}

function setAdminGuideImgsByKind(kind, list) {
  if (kind === 'entry') adminEntryImgs = list;
  else adminTransportImgs = list;
}

function renderAdminGuideThumbs(kind) {
  const conf = ADMIN_GUIDE_IMG_CONF[kind];
  if (!conf) return;
  const box = document.getElementById(conf.box);
  if (!box) return;
  const list = adminGuideImgsByKind(kind);
  box.innerHTML = list.length
    ? list.map((src, i) => `
        <div class="relative w-14 h-14 rounded-lg overflow-hidden border border-slate-300 bg-white">
          <img src="${String(src).replace(/"/g, '&quot;')}" onclick="openLightbox(this.src, '${conf.label} #${i + 1}')" class="w-full h-full object-cover cursor-zoom-in" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.style.display='none'" />
          <button type="button" onclick="removeAdminGuideImg('${kind}', ${i})" class="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-slate-900/80 text-white text-[10px]">✕</button>
        </div>
      `).join('')
    : `<span class="text-[11px] text-slate-400">暂无图片</span>`;
}

function removeAdminGuideImg(kind, index) {
  const list = adminGuideImgsByKind(kind).slice();
  list.splice(index, 1);
  setAdminGuideImgsByKind(kind, list);
  renderAdminGuideThumbs(kind);
}

async function handleAdminGuideFiles(event, kind) {
  const conf = ADMIN_GUIDE_IMG_CONF[kind];
  if (!conf) return;
  const files = Array.from(event.target.files || []);
  const list = adminGuideImgsByKind(kind).slice();
  const remain = Math.max(0, 4 - list.length);
  const picked = files.slice(0, remain);
  if (files.length > remain && typeof showToast === 'function') showToast(`${conf.label}最多 4 张`);
  for (const file of picked) {
    try {
      const dataUrl = typeof compressTimetableImage === 'function'
        ? await compressTimetableImage(file, 1600, 0.82)
        : await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = ev => resolve(ev.target.result);
            reader.onerror = reject;
            reader.readAsDataURL(file);
          });
      if (dataUrl) list.push(dataUrl);
    } catch (e) {
      console.warn(`${conf.label}读取失败`, e);
    }
  }
  event.target.value = '';
  setAdminGuideImgsByKind(kind, list);
  renderAdminGuideThumbs(kind);
}

function addAdminGuideUrl(kind) {
  const conf = ADMIN_GUIDE_IMG_CONF[kind];
  if (!conf) return;
  const inp = document.getElementById(conf.input);
  const raw = (inp?.value || '').trim();
  const val = typeof normalizeMediaUrl === 'function' ? normalizeMediaUrl(raw) : raw;
  if (inp && val !== raw) inp.value = val;
  if (!val) return;
  const list = adminGuideImgsByKind(kind).slice();
  if (list.length >= 4) {
    if (typeof showToast === 'function') showToast(`${conf.label}最多 4 张`);
    return;
  }
  if (list.includes(val)) return;
  list.push(val);
  inp.value = '';
  setAdminGuideImgsByKind(kind, list);
  renderAdminGuideThumbs(kind);
}

function clearAdminGuideImgs(kind) {
  setAdminGuideImgsByKind(kind, []);
  renderAdminGuideThumbs(kind);
}

function renderAdminScheduleThumbs() {
  const box = document.getElementById('adm-schedule-thumbs');
  if (!box) return;
  box.innerHTML = adminScheduleImgs.length
    ? adminScheduleImgs.map((src, i) => `
        <div class="relative w-14 h-16 rounded-lg overflow-hidden border border-slate-300 bg-white">
          <img src="${src}" onclick="openLightbox(this.src, '时间表 #${i + 1}')" class="w-full h-full object-cover cursor-zoom-in" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.style.display='none'" />
          <button type="button" onclick="adminScheduleImgs.splice(${i}, 1); renderAdminScheduleThumbs();" class="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-slate-900/80 text-white text-[10px]">✕</button>
        </div>
      `).join('')
    : `<span class="text-[11px] text-slate-400">暂无时间表图片（音乐节可在此上传或贴链接，卡片悬停时段即可弹出查看）</span>`;
}

async function handleAdminScheduleFiles(event) {
  const files = Array.from(event.target.files || []);
  let firstDataUrl = '';
  for (const file of files) {
    // 时间表：最长边 2560px、质量 0.92，保留两天拼图里的小字
    const dataUrl = await compressTimetableImage(file, 2000, 0.8);
    adminScheduleImgs.push(dataUrl);
    if (!firstDataUrl) firstDataUrl = dataUrl;
  }
  event.target.value = '';
  renderAdminScheduleThumbs();
  // 自动 OCR：识别时间表里 ONER / 岳岳 / 木子洋 / 灵超 的上台时段并回填
  if (!firstDataUrl || typeof recognizeTimetableSlot !== 'function') return;
  const statusEl = document.getElementById('adm-schedule-ocr-status');
  if (statusEl) { statusEl.classList.remove('hidden'); statusEl.textContent = '🔍 正在识别时间表中的艺人时段…'; }
  try {
    const slot = await recognizeTimetableSlot(firstDataUrl);
    const slotInput = document.getElementById('adm-slot');
    const scheduleSlotInput = document.getElementById('adm-schedule-slot');
    if (slot && slotInput) {
      slotInput.value = slot;
      if (scheduleSlotInput) scheduleSlotInput.value = slot;
      if (statusEl) statusEl.textContent = `✅ 已识别艺人时段：${slot}（可手动微调）`;
    } else if (statusEl) {
      statusEl.textContent = '⚠️ 未识别到明确时段，可手动填写「音乐节演出时段」';
    }
  } catch (e) {
    if (statusEl) statusEl.textContent = `⚠️ 时段识别失败：${e.message || '网络异常'}，可手动填写`;
  }
}

function addAdminScheduleUrl() {
  const inp = document.getElementById('adm-schedule-url');
  const raw = (inp?.value || '').trim();
  const val = typeof normalizeMediaUrl === 'function' ? normalizeMediaUrl(raw) : raw;
  if (inp && val !== raw) inp.value = val;
  if (!val) return;
  adminScheduleImgs.push(val);
  inp.value = '';
  renderAdminScheduleThumbs();
}

// ================= 📌 操作台锁定：上传 / OCR 期间绝不被遮罩点击、resize 或局部刷新收起 =================
const adminPanelLock = { busy: false, formTab: 'base', consoleTab: 'shows', reason: '', reopening: false };
// 手机端预压缩后的 1200px 版本：只用于预览与 OCR，不写入存储（入库仍走 640px / ≤60KB）
let adminPosterOcrSource = '';

function currentAdminFormTab() {
  const panel = document.getElementById('admin-panel-shows');
  return (panel && panel.dataset && panel.dataset.admFormTab) || 'base';
}

function beginAdminPanelLock(reason) {
  if (!adminPanelLock.busy) {
    adminPanelLock.formTab = currentAdminFormTab();
    adminPanelLock.consoleTab = typeof getAdminConsoleTab === 'function' ? getAdminConsoleTab() : 'shows';
  }
  adminPanelLock.busy = true;
  adminPanelLock.reason = String(reason || '');
}

function endAdminPanelLock() {
  adminPanelLock.busy = false;
  adminPanelLock.reason = '';
}

// 把操作台拉回「展开 + 原分类标签」状态（上传返回 / 旋转屏幕 / resize 后调用）
function keepAdminPanelOpen() {
  const modal = document.getElementById('hidden-admin-modal');
  if (!modal) return;
  if (modal.classList.contains('hidden') && !adminPanelLock.reopening) {
    adminPanelLock.reopening = true;
    modal.classList.remove('hidden');
    adminPanelLock.reopening = false;
  }
  if (typeof setAdminConsoleTab === 'function') setAdminConsoleTab(adminPanelLock.consoleTab || 'shows', false);
  if (typeof setAdminFormTab === 'function') setAdminFormTab(adminPanelLock.formTab || 'base');
}

// 背景遮罩点击关闭：上传 / 识别中一律忽略，避免选图返回的那一下点掉整个面板
function handleAdminBackdropClick(event) {
  const modal = event && event.currentTarget;
  if (!modal || event.target !== modal) return;
  if (adminPanelLock.busy) return;
  modal.classList.add('hidden');
}

// 显式关闭（✕ 按钮）：用户主动点才允许，同时解除上传锁，避免被观察器拉回
function forceCloseAdminModal() {
  endAdminPanelLock();
  const modal = document.getElementById('hidden-admin-modal');
  if (modal) modal.classList.add('hidden');
}
window.forceCloseAdminModal = forceCloseAdminModal;

function getAdminPosterOcrSource() {
  if (adminPosterOcrSource) return adminPosterOcrSource;
  return String((document.getElementById('adm-poster')?.value || '')).trim();
}

window.beginAdminPanelLock = beginAdminPanelLock;
window.endAdminPanelLock = endAdminPanelLock;
window.keepAdminPanelOpen = keepAdminPanelOpen;
window.handleAdminBackdropClick = handleAdminBackdropClick;
window.getAdminPosterOcrSource = getAdminPosterOcrSource;
window.isAdminPanelBusy = () => adminPanelLock.busy;

window.addEventListener('resize', () => { if (adminPanelLock.busy) keepAdminPanelOpen(); });
window.addEventListener('orientationchange', () => {
  if (!adminPanelLock.busy) return;
  setTimeout(keepAdminPanelOpen, 120);
});
// 从系统相册返回 / 切回前台时兜底：操作台必须还在
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && adminPanelLock.busy) setTimeout(keepAdminPanelOpen, 60);
});
window.addEventListener('focus', () => { if (adminPanelLock.busy) setTimeout(keepAdminPanelOpen, 60); });

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

// 手机端大图预压缩：离屏 Canvas 等比缩到最大边 ≤1200px、JPEG 0.85，
// 再交给预览 / OCR，避免 iOS Safari 因原图过大触发页面静默重载（表现为面板“自己关掉”）。
async function prepareAdminImageSource(file, maxEdge = 1200, quality = 0.85) {
  if (!file) return '';
  try {
    if (typeof compressImageToDataURL === 'function') {
      const prepared = await compressImageToDataURL(file, maxEdge, quality, Infinity);
      if (prepared) return prepared;
    }
  } catch (e) { /* 压缩失败则回退原图，保证仍能上传 */ }
  try { return await readFileAsDataUrl(file); } catch (e) { return ''; }
}

async function handleAdminSeatFile(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  // 座位图：最大边 1600px、质量 0.86
  const dataUrl = await compressImageToDataURL(file, 1600, 0.86, Infinity);
  const seatInput = document.getElementById('adm-seat');
  if (seatInput) seatInput.value = dataUrl;
  const prev = document.getElementById('adm-seat-preview');
  if (prev) { prev.src = dataUrl; prev.classList.remove('hidden'); }
  event.target.value = '';
}

function clearAdminPoster() {
  adminPosterOcrSource = '';
  const input = document.getElementById('adm-poster');
  if (input) input.value = '';
  const prev = document.getElementById('adm-poster-preview');
  if (prev) { prev.removeAttribute('src'); prev.classList.add('hidden'); }
  resetAdminPosterBatchUI(true);
}

function clearAdminSeat() {
  const input = document.getElementById('adm-seat');
  if (input) input.value = '';
  const prev = document.getElementById('adm-seat-preview');
  if (prev) { prev.removeAttribute('src'); prev.classList.add('hidden'); }
}

async function handleAdminOriginalPosterFile(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  // 初版海报同样压到 640px / JPEG 0.72 / ≤60KB，避免拖慢灯箱
  const dataUrl = await compressImageToDataURL(file, 640, 0.72, 60 * 1024);
  const input = document.getElementById('adm-original-poster');
  if (input) input.value = dataUrl;
  const prev = document.getElementById('adm-original-poster-preview');
  if (prev) { prev.src = dataUrl; prev.classList.remove('hidden'); }
  event.target.value = '';
}

function clearAdminOriginalPoster() {
  const input = document.getElementById('adm-original-poster');
  if (input) input.value = '';
  const prev = document.getElementById('adm-original-poster-preview');
  if (prev) { prev.removeAttribute('src'); prev.classList.add('hidden'); }
}

let adminPosterBatchToken = 0;

function resetAdminPosterBatchUI(hideStatus) {
  adminPosterBatchToken += 1;
  ocrBatchDrafts = [];
  adminPosterOcrSource = '';
  const box = document.getElementById('adm-ocr-batch-box');
  const listEl = document.getElementById('adm-ocr-batch-list');
  if (box) box.classList.add('hidden');
  if (listEl) listEl.innerHTML = '';
  const ocrBtn = document.getElementById('adm-ocr-btn');
  if (ocrBtn) { ocrBtn.disabled = false; ocrBtn.textContent = '🔍 识别海报场次'; }
  if (typeof updateOCRBatchSaveButton === 'function') updateOCRBatchSaveButton();
  if (hideStatus) {
    const statusEl = document.getElementById('adm-ocr-status');
    if (statusEl) { statusEl.classList.add('hidden'); statusEl.textContent = ''; }
  }
}

async function setAdminPosterFromSingleFile(file) {
  resetAdminPosterBatchUI(true);
  // 1) 先做手机端预压缩（最大边 1200px / JPEG 0.85）：预览与 OCR 都用这一份，防止原图过大拖垮 iOS
  const prepared = await prepareAdminImageSource(file);
  adminPosterOcrSource = prepared;
  const prev = document.getElementById('adm-poster-preview');
  if (prev && prepared) {
    prev.src = prepared;
    prev.classList.remove('hidden');
  }
  // 2) 入库仍走 640px / 0.72 / ≤60KB，控制 Supabase 行体积
  let stored = prepared;
  try {
    if (prepared && typeof compressImageToDataURL === 'function') {
      stored = await compressImageToDataURL(prepared, 640, 0.72, 60 * 1024) || prepared;
    }
  } catch (e) { /* 压缩失败则直接用预压缩版本 */ }
  const input = document.getElementById('adm-poster');
  if (input) input.value = stored || '';
}

async function processAdminPosterFiles(files) {
  const list = Array.from(files || []).filter(file => file && (!file.type || /^image\//i.test(file.type)));
  if (!list.length) return;
  // 选图 / 识别全过程锁定操作台：这期间任何遮罩点击、resize、局部刷新都不允许收起面板
  beginAdminPanelLock(list.length > 1 ? 'batch' : 'upload');
  try {
    if (list.length === 1) {
      await setAdminPosterFromSingleFile(list[0]);
    } else {
      await startAdminPosterBatch(list);
    }
  } finally {
    // 用户中途点 ✕ 主动关闭（已解锁）时不再强行拉回
    if (adminPanelLock.busy) keepAdminPanelOpen();
    endAdminPanelLock();
  }
}

async function startAdminPosterBatch(files) {
  const token = ++adminPosterBatchToken;
  const statusEl = document.getElementById('adm-ocr-status');
  const btn = document.getElementById('adm-ocr-btn');
  const box = document.getElementById('adm-ocr-batch-box');
  const listEl = document.getElementById('adm-ocr-batch-list');

  ocrBatchDrafts = [];
  adminPosterOcrSource = '';
  const posterInput = document.getElementById('adm-poster');
  const posterPrev = document.getElementById('adm-poster-preview');
  if (posterInput) posterInput.value = '';
  if (posterPrev) { posterPrev.removeAttribute('src'); posterPrev.classList.add('hidden'); }
  if (box) box.classList.remove('hidden');
  if (listEl) listEl.innerHTML = '';
  if (btn) { btn.disabled = true; btn.textContent = '⏳ 批量识别中...'; }
  if (statusEl) {
    statusEl.classList.remove('hidden');
    statusEl.textContent = `正在识别第 1 / ${files.length} 张海报...`;
  }
  if (typeof updateOCRBatchSaveButton === 'function') updateOCRBatchSaveButton();

  let successCount = 0;
  let failedCount = 0;

  for (let i = 0; i < files.length; i += 1) {
    if (token !== adminPosterBatchToken) return;
    const file = files[i];
    const sourceName = file.name || `海报 #${i + 1}`;
    if (statusEl) statusEl.textContent = `正在识别第 ${i + 1} / ${files.length} 张海报...`;

    let dataUrl = '';
    try {
      // 预压缩到 1600px / 0.92 再识别，保留海报小字清晰度同时防止手机内存重载
      const ocrSource = await prepareAdminImageSource(file, 1600, 0.92);
      dataUrl = await compressImageToDataURL(ocrSource, 640, 0.72, 60 * 1024);
      const shows = await recognizePosterShows(ocrSource);
      const drafts = makeOCRBatchDrafts(shows, dataUrl, sourceName)
        .filter(item => item.title && !/^场次 #\d+$/.test(item.title));
      if (!drafts.length) throw new Error('未识别到明确场次');
      ocrBatchDrafts.push(...drafts);
      successCount += 1;
    } catch (e) {
      failedCount += 1;
      ocrBatchDrafts.push({
        checked: false,
        fatal: true,
        error: e.message || '识别失败',
        posterUrl: dataUrl,
        sourceName
      });
    }

    if (token !== adminPosterBatchToken) return;
    if (typeof renderOCRBatchRows === 'function') renderOCRBatchRows(true);
  }

  if (token !== adminPosterBatchToken) return;
  if (statusEl) {
    statusEl.textContent = failedCount
      ? `⚠️ 批量识别完成：成功 ${successCount} 张，失败 ${failedCount} 张，可检查异常条目后保存。`
      : `✅ 批量识别完成：共 ${successCount} 张海报，请核对下方列表后保存。`;
  }
  if (btn) { btn.disabled = false; btn.textContent = '🔍 识别海报场次'; }
}

async function handleAdminPosterFile(event) {
  // 选图返回的这一下点击不再向上冒泡，避免误触背景遮罩把操作台关掉
  if (event && typeof event.stopPropagation === 'function') event.stopPropagation();
  const files = Array.from(event.target.files || []);
  try {
    await processAdminPosterFiles(files);
  } finally {
    event.target.value = '';
  }
}

async function handleAdminPosterFiles(event) {
  await handleAdminPosterFile(event);
}

function handleAdminPosterDragOver(event) {
  const types = Array.from(event.dataTransfer?.types || []);
  if (!types.includes('Files')) return;
  event.preventDefault();
  event.currentTarget.classList.add('is-drag');
}

function handleAdminPosterDragLeave(event) {
  event.currentTarget.classList.remove('is-drag');
}

async function handleAdminPosterDrop(event) {
  event.preventDefault();
  if (typeof event.stopPropagation === 'function') event.stopPropagation();
  event.currentTarget.classList.remove('is-drag');
  const files = Array.from(event.dataTransfer?.files || []);
  if (files.length) await processAdminPosterFiles(files);
}

function findShowForEdit(kind, cloudId, fallback) {
  const editKind = kind === 'archive' ? 'archive' : 'ticket';
  const targetId = String(cloudId == null ? '' : cloudId).trim();
  const sources = [];
  if (editKind === 'archive') sources.push(AppState.cloudArchives, AppState.cloudTickets);
  else sources.push(AppState.cloudTickets, AppState.cloudArchives);
  // 全量合并池兜底（含音乐节 / 巡演合集里拆出来的子场次）
  if (Array.isArray(AppState.shows)) sources.push(AppState.shows);
  const sameId = x => String((x && (x.cloudId != null ? x.cloudId : x.id)) == null ? '' : (x.cloudId != null ? x.cloudId : x.id)) === targetId;
  if (targetId) {
    for (const src of sources) {
      if (!Array.isArray(src)) continue;
      const hit = src.find(sameId);
      if (hit) return { item: hit, editKind };
    }
  }
  // ID 缺失/类型漂移：用按钮所在卡片的标题 + 日期做语义兜底
  const fbTitle = String((fallback && fallback.title) || '').trim();
  const fbDate = String((fallback && fallback.date) || '').slice(0, 10);
  if (fbTitle || fbDate) {
    const norm = v => String(v || '').replace(/\s+/g, '').toUpperCase();
    for (const src of sources) {
      if (!Array.isArray(src)) continue;
      const hit = src.find(x => {
        const t = norm(x && (x.title || x.city));
        const d = String((x && (x.showDate || x.show_date)) || '').slice(0, 10);
        const titleOk = fbTitle ? (t.includes(norm(fbTitle)) || norm(fbTitle).includes(t) && t.length > 1) : true;
        const dateOk = fbDate ? d === fbDate : true;
        return titleOk && dateOk;
      });
      if (hit) return { item: hit, editKind };
    }
  }
  return null;
}

function editableTourTitleOf(item, editKind) {
  if (!item) return '';
  const direct = String(item.title || item.displayTitle || item.name || '').trim();
  if (direct) return direct;
  const series = String(item.series_name || item.seriesName || '').trim();
  if (series) {
    const city = String(item.city || '').trim();
    return city ? `${series} · ${city}` : series;
  }
  return String(editKind === 'archive' ? (item.city || '') : (item.city || item.title || '')).trim();
}

function renderAdminMergedTourSiblings(item, editKind) {
  const box = document.getElementById('adm-merged-records');
  const list = document.getElementById('adm-merged-record-list');
  if (!box || !list) return;
  const siblings = typeof findTourStopSiblings === 'function'
    ? findTourStopSiblings(item, editKind === 'archive')
    : [];
  const esc = value => String(value == null ? '' : value)
    .replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const archiveIds = new Set((AppState.cloudArchives || []).map(row => String(row.cloudId)));
  const rows = siblings.map(row => {
    const id = String(row.cloudId == null ? '' : row.cloudId).replace(/[^0-9A-Za-z_-]/g, '');
    if (!id) return '';
    const siblingKind = archiveIds.has(id) ? 'archive' : 'ticket';
    const title = editableTourTitleOf(row, siblingKind) || (siblingKind === 'archive' ? row.title : row.city) || '未命名场次';
    const date = String((siblingKind === 'archive' ? row.showDate : row.show_date) || '').slice(0, 10);
    const status = typeof normalizeShowLifecycleStatus === 'function' ? normalizeShowLifecycleStatus(row.status) : (row.status || '');
    const statusText = status === 'canceled' ? '已取消' : (status === 'postponed' ? '已延期' : (status === 'rescheduled' ? '已改期' : '正常'));
    return `<div class="flex items-center justify-between gap-2 p-1.5 rounded-lg bg-white border border-slate-200 text-[11px]">
      <div class="min-w-0">
        <div class="font-semibold text-slate-800 truncate">${esc(title)}</div>
        <div class="text-slate-500">${esc(date || '日期待补')} · ${esc(statusText)}</div>
      </div>
      <div class="flex items-center gap-1 shrink-0">
        <button type="button" data-edit-show="${id}" data-edit-kind="${siblingKind}" data-edit-title="${esc(title)}" data-edit-date="${esc(date)}" class="px-2 py-1 rounded bg-slate-100 text-slate-700 hover:bg-slate-200 font-medium">编辑</button>
        <button type="button" data-merged-del-id="${id}" onclick="deleteAdminMergedSibling(this)" class="px-2 py-1 rounded bg-rose-50 text-rose-600 hover:bg-rose-100 font-medium">删除</button>
      </div>
    </div>`;
  }).filter(Boolean);
  box.classList.toggle('hidden', !rows.length);
  list.innerHTML = rows.join('');
}

function deleteAdminMergedSibling(btn) {
  const id = btn && btn.dataset ? btn.dataset.mergedDelId : '';
  if (!id) return;
  return adminDeleteItem('tickets', id);
}
window.deleteAdminMergedSibling = deleteAdminMergedSibling;

// 编辑表单里的演出日期：连开多天的区间（2026-12-05 ~ 2026-12-06）必须原样带出，
// 否则只截前 10 位，保存时会把结束日期写丢
function adminDateFieldValue(raw) {
  const text = String(raw == null ? '' : raw).trim();
  if (!text) return '';
  if (/\d\s*[~～至到]\s*\d/.test(text)) return text;
  return text.slice(0, 10);
}

// 区间日期取首场日期，用于 ticket_time 这类只接受单个日期的字段
function adminShowDateStart(raw) {
  const text = String(raw == null ? '' : raw).trim();
  const m = text.match(/\d{4}[-/.]\d{1,2}[-/.]\d{1,2}/);
  return m ? m[0].replace(/[/.]/g, '-') : text.slice(0, 10);
}

// 编辑弹窗的日期栏：多日场次必须带出结束日期，保存时才不会把 endDate 清空。
function adminShowDateFieldText(startRaw, endRaw) {
  const start = adminDateFieldValue(startRaw);
  if (!start) return '';
  const endText = String(endRaw == null ? '' : endRaw).trim();
  const endMatch = endText.match(/\d{4}[-/.]\d{1,2}[-/.]\d{1,2}/);
  if (!endMatch) return start;
  const end = endMatch[0].replace(/[/.]/g, '-');
  const startIso = adminShowDateStart(start);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startIso) || end <= startIso) return start;
  return `${startIso} ~ ${end}`;
}

// 统一提取开场钟点：ticket 的时间常存在 slot（19:30 / 19:30-21:00），archive 用 showTime。
function adminShowClockText(raw) {
  const m = String(raw == null ? '' : raw).match(/(\d{1,2}):(\d{2})/);
  if (!m) return '';
  const hh = String(Number(m[1])).padStart(2, '0');
  return `${hh}:${m[2]}`;
}

function startEditShow(kind, cloudId, fallback) {
  if (!canEditContent()) {
    if (typeof openAdminUnlockModal === 'function') openAdminUnlockModal();
    else alert('请先通过授权邮箱登录或管理员密码解锁。');
    return;
  }
  const resolved = findShowForEdit(kind, cloudId, fallback);
  if (!resolved) {
    alert('未找到该场次数据，请点击页脚「刷新同步」后重试。');
    return;
  }
  const item = resolved.item;
  const editKind = resolved.editKind;
  const targetId = String(item.cloudId != null ? item.cloudId : (item.id != null ? item.id : (cloudId == null ? '' : cloudId)));

  AppState.editingTicketId = item.cloudId != null ? item.cloudId : targetId;
  AppState.editingKind = editKind;
  AppState.editingId = String(AppState.editingTicketId);
  const adminModalEl = document.getElementById('hidden-admin-modal');
  if (adminModalEl && adminModalEl.dataset) adminModalEl.dataset.editingId = String(AppState.editingTicketId);
  document.getElementById('hidden-admin-modal').classList.remove('hidden');
  resetAdminPosterBatchUI(true);
  document.getElementById('adm-type').value = editKind;
  document.getElementById('adm-artist').value = item.artist || 'ONER';
  setAdminShowCategory(adminCategoryForShow(item));
  const formatSelect = document.getElementById('adm-show-format');
  if (formatSelect) {
    const fmt = typeof normalizeShowFormat === 'function' ? normalizeShowFormat(item.showFormat || item.show_format) : 'offline';
    formatSelect.value = fmt;
  }
  const statusSelect = document.getElementById('adm-show-status');
  if (statusSelect) {
    statusSelect.value = typeof isTourCancelled === 'function' && isTourCancelled(item)
      ? 'canceled'
      : (typeof isShowRescheduled === 'function' && isShowRescheduled(item)
        ? 'rescheduled'
        : (typeof isShowPostponed === 'function' && isShowPostponed(item)
          ? 'postponed'
          : (typeof normalizeShowLifecycleStatus === 'function' ? normalizeShowLifecycleStatus(item.status) : 'scheduled')));
  }
  const editTitleRaw = editableTourTitleOf(item, editKind);
  const editTitle = typeof formatShowTitle === 'function' ? formatShowTitle(item, editTitleRaw) : editTitleRaw;
  document.getElementById('adm-title').value = editTitle;
  document.getElementById('adm-title').dataset.manualTitle = '0';
  const themeInput = document.getElementById('adm-theme');
  if (themeInput) themeInput.value = item.theme || '';
  const cityInput = document.getElementById('adm-city');
  if (cityInput) cityInput.value = item.city || '';
  document.getElementById('adm-title').dataset.originalTitle = editTitle;
  const editDateStart = editKind === 'archive' ? item.showDate : item.show_date;
  const editDateBase = adminShowDateFieldText(editDateStart, item.endDate || item.end_date || '');
  const editShowTime = adminShowClockText(
    item.slot || item.time_slot || item.showTime || item.show_time || ''
  );
  // 开场时间不是独立输入框：回填时拼在日期后面（2026-12-05 17:00），修改其它字段时不用再填一遍
  document.getElementById('adm-date').value = [editDateBase, editShowTime].filter(Boolean).join(' ');
  document.getElementById('adm-body').value = item.venue || '';
  document.getElementById('adm-poster').value = item.posterUrl || '';
  if (document.getElementById('adm-transport')) {
    document.getElementById('adm-transport').value = item.transport || '';
  }
  if (document.getElementById('adm-exit-guide')) {
    document.getElementById('adm-exit-guide').value = item.exitGuide || item.exit_guide || '';
  }
  if (document.getElementById('adm-entry-guide')) {
    document.getElementById('adm-entry-guide').value = item.entryGuide || item.entry_guide || '';
  }
  if (document.getElementById('adm-seat')) {
    document.getElementById('adm-seat').value = item.seatUrl || '';
  }
  document.getElementById('adm-slot').value = item.slot || '';
  if (document.getElementById('adm-schedule-slot')) {
    document.getElementById('adm-schedule-slot').value = item.slot || '';
  }
  document.getElementById('adm-seat').value = item.seatUrl || '';
  document.getElementById('adm-prices') && (document.getElementById('adm-prices').value = item.prices || '');
  if (document.getElementById('adm-merch-booth')) {
    document.getElementById('adm-merch-booth').value = item.merchBooth || '';
  }
  adminBoothImgs = Array.isArray(item.merchBoothImgs) ? [...item.merchBoothImgs] : [];
  renderAdminBoothThumbs();
  adminTransportImgs = Array.isArray(item.transportImgs) ? [...item.transportImgs] : [];
  renderAdminGuideThumbs('transport');
  adminEntryImgs = Array.isArray(item.entryImgs) ? [...item.entryImgs] : [];
  renderAdminGuideThumbs('entry');
  document.getElementById('adm-url').value = (item.url && item.url !== '#') ? item.url : ((item.source_url && item.source_url !== '#') ? item.source_url : '');
  const adminRounds = Array.isArray(item.rounds) ? item.rounds : [];
  setAdminSaleRoundRows(adminRounds);

  const posterPrev = document.getElementById('adm-poster-preview');
  if (posterPrev) {
    if (item.posterUrl) { posterPrev.src = item.posterUrl; posterPrev.classList.remove('hidden'); }
    else { posterPrev.removeAttribute('src'); posterPrev.classList.add('hidden'); }
  }
  const seatPrev = document.getElementById('adm-seat-preview');
  if (seatPrev) {
    if (item.seatUrl) { seatPrev.src = item.seatUrl; seatPrev.classList.remove('hidden'); }
    else { seatPrev.removeAttribute('src'); seatPrev.classList.add('hidden'); }
  }

  const rescheduleInput = document.getElementById('adm-reschedule-note');
  if (rescheduleInput) rescheduleInput.value = item.rescheduleNote || '';
  const originalPosterInput = document.getElementById('adm-original-poster');
  if (originalPosterInput) originalPosterInput.value = item.originalPosterUrl || '';
  const originalPosterPrev = document.getElementById('adm-original-poster-preview');
  if (originalPosterPrev) {
    if (item.originalPosterUrl) { originalPosterPrev.src = item.originalPosterUrl; originalPosterPrev.classList.remove('hidden'); }
    else { originalPosterPrev.removeAttribute('src'); originalPosterPrev.classList.add('hidden'); }
  }

  adminScheduleImgs = Array.isArray(item.scheduleImgs) ? [...item.scheduleImgs] : [];
  adminScheduleImgsLoaded = adminScheduleImgs.length > 0;
  renderAdminScheduleThumbs();
  // 列表接口为省流量剔除了时间表图：编辑前按需拉回来，避免保存时把云端已有的时间表写空
  (async () => {
    if (adminScheduleImgs.length) return;
    const sid = Number(item.cloudId || item.id);
    if (!sid || typeof fetchShowMedia !== 'function') { adminScheduleImgsLoaded = true; return; }
    const media = await fetchShowMedia(sid);
    if (Array.isArray(media.scheduleImgs) && media.scheduleImgs.length && !adminScheduleImgs.length) {
      adminScheduleImgs = [...media.scheduleImgs];
      renderAdminScheduleThumbs();
    }
    adminScheduleImgsLoaded = true;
  })();
  const delBtn = document.getElementById('adm-delete-btn');
  if (delBtn) delBtn.classList.remove('hidden');
  document.getElementById('adm-submit-btn').textContent = '💾 保存修改';
  renderAdminMergedTourSiblings(item, editKind);
  // 从「场次列表管理」点编辑时，表单已填好但停在列表标签，标题/日期等字段处于隐藏状态会被误判为没反应
  if (typeof setAdminFormTab === 'function') setAdminFormTab('base');
  const adminScroll = document.querySelector('#hidden-admin-modal .overflow-y-auto');
  if (adminScroll) adminScroll.scrollTop = 0;
}

// 用系统日期选择器回填演出日期：文本字段保留，原有时间（如 19:30）也一并保留
function pickAdminShowDate() {
  const el = document.getElementById('adm-date');
  if (!el) return;
  const current = String(el.value || '').trim();
  const matched = current.match(/\d{4}-\d{2}-\d{2}/);
  const probe = document.createElement('input');
  probe.type = 'date';
  if (matched) probe.value = matched[0];
  probe.style.cssText = 'position:fixed;left:-9999px;top:0;width:1px;height:1px;opacity:0;';
  document.body.appendChild(probe);
  probe.addEventListener('change', () => {
    const picked = String(probe.value || '').trim();
    if (picked) {
      const rest = current.replace(/\d{4}-\d{2}-\d{2}/, '').trim();
      el.value = rest ? `${picked} ${rest}` : picked;
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }
    probe.remove();
  });
  try {
    if (typeof probe.showPicker === 'function') probe.showPicker();
    else probe.click();
  } catch (e) {
    probe.click();
  }
  setTimeout(() => { if (probe.isConnected) probe.remove(); }, 60000);
}
window.pickAdminShowDate = pickAdminShowDate;

const ADMIN_SALE_ROUND_TYPES = ['预售', '一开', '二开', '三开'];
const ADMIN_SALE_SHOW_TAGS = ['通用', '第1场', '第2场'];
const ADMIN_SALE_STATUS_OPTIONS = [
  { value: 'upcoming', label: '未开票' },
  { value: 'waiting', label: '待开票' },
  { value: 'open', label: '已开票' },
  { value: 'soldout', label: '已售罄' },
  { value: 'pending', label: '待官宣' }
];

function normalizeAdminSaleRoundStatus(raw) {
  const value = String(raw || '').trim().toLowerCase();
  if (['soldout', 'sold_out', 'sold-out', 'sold', '已售罄'].includes(value)) return 'soldout';
  if (['pending', 'tba', 'tbd', '待官宣', '未官宣'].includes(value)) return 'pending';
  if (['open', 'opened', 'onsale', '已开票', '已开售'].includes(value)) return 'open';
  if (['waiting', '待开票', '待售'].includes(value)) return 'waiting';
  return 'upcoming';
}

function adminSaleEsc(value) {
  return String(value == null ? '' : value).replace(/[&<>"']/g, ch => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[ch] || ch));
}

// 兼容历史数据：平台字段里曾拼「大麦 · 第1场 12-28」，读取时拆回场次标签
function adminSaleRoundTagOf(raw) {
  const m = String(raw || '').trim().match(/^第\s*(\d+)\s*场/);
  if (!m) return '';
  return Number(m[1]) >= 2 ? '第2场' : '第1场';
}

function splitAdminSaleRoundPlatform(raw) {
  const text = String(raw || '').trim();
  const m = text.match(/^(.*?)(?:\s*·\s*)?(第\s*\d+\s*场(?:\s*\d{2}-\d{2})?)\s*$/);
  if (!m) return { platform: text, tag: '' };
  return { platform: m[1].trim(), tag: adminSaleRoundTagOf(m[2]) };
}

function adminSaleRoundRowHtml(round) {
  const data = round || {};
  const typeRaw = String(data.round_name || '').trim();
  const type = ADMIN_SALE_ROUND_TYPES.includes(typeRaw) ? typeRaw : '预售';
  const tag = adminSaleRoundTagOf(data.show_tag || data.showTag || '') || '通用';
  const time = String(data.sale_time || '').replace(' ', 'T').slice(0, 16);
  const status = normalizeAdminSaleRoundStatus(data.status);
  const platform = String(data.platform || '');
  const typeOpts = ADMIN_SALE_ROUND_TYPES.map(name => `<option value="${name}"${name === type ? ' selected' : ''}>${name}</option>`).join('');
  const tagOpts = ADMIN_SALE_SHOW_TAGS.map(name => `<option value="${name}"${name === tag ? ' selected' : ''}>${name}</option>`).join('');
  const statusOpts = ADMIN_SALE_STATUS_OPTIONS.map(item => `<option value="${item.value}"${item.value === status ? ' selected' : ''}>${item.label}</option>`).join('');
  return `<div class="adm-sale-round-row" data-sale-round-row>
    <select data-sale-role="type" title="轮次类型" class="adm-sale-round-select">${typeOpts}</select>
    <select data-sale-role="tag" title="场次标签" class="adm-sale-round-select adm-sale-round-tag-select">${tagOpts}</select>
    <input type="datetime-local" data-sale-role="time" title="开票时间" class="adm-sale-round-time" value="${adminSaleEsc(time)}" />
    <select data-sale-role="status" title="开票状态" class="adm-sale-round-select adm-sale-round-status-select">${statusOpts}</select>
    <input type="text" data-sale-role="platform" title="开票平台" placeholder="平台" class="adm-sale-round-plat" value="${adminSaleEsc(platform)}" />
    <button type="button" class="adm-sale-round-del" title="删除该轮次" aria-label="删除该轮次" onclick="event.stopPropagation(); removeAdminSaleRoundRow(this)">✕</button>
  </div>`;
}

// 把动态列表渲染为若干行；空数据时保留 1 行空白供填写
function setAdminSaleRoundRows(rounds) {
  const box = document.getElementById('adm-sale-round-list');
  if (!box) return;
  const list = (Array.isArray(rounds) ? rounds : []).filter(Boolean).map(round => {
    const legacy = splitAdminSaleRoundPlatform(round.platform);
    return {
      ...round,
      show_tag: String(round.show_tag || round.showTag || '').trim() || legacy.tag,
      platform: legacy.platform
    };
  });
  box.innerHTML = list.length ? list.map(adminSaleRoundRowHtml).join('') : adminSaleRoundRowHtml({});
}

function addAdminSaleRoundRow(round) {
  const box = document.getElementById('adm-sale-round-list');
  if (!box) return;
  box.insertAdjacentHTML('beforeend', adminSaleRoundRowHtml(round || {}));
  const row = box.lastElementChild;
  if (row && row.scrollIntoView) row.scrollIntoView({ block: 'nearest' });
}

function removeAdminSaleRoundRow(btn) {
  const row = btn && btn.closest ? btn.closest('[data-sale-round-row]') : null;
  if (!row) return;
  const box = row.parentElement;
  row.remove();
  if (box && !box.querySelector('[data-sale-round-row]')) addAdminSaleRoundRow({});
}

function readAdminSaleRounds() {
  const box = document.getElementById('adm-sale-round-list');
  if (!box) return [];
  const read = (row, role) => {
    const el = row.querySelector(`[data-sale-role="${role}"]`);
    return el ? String(el.value || '').trim() : '';
  };
  return Array.from(box.querySelectorAll('[data-sale-round-row]')).map(row => {
    const type = ADMIN_SALE_ROUND_TYPES.includes(read(row, 'type')) ? read(row, 'type') : '预售';
    const rawTag = read(row, 'tag');
    const showTag = rawTag && rawTag !== '通用' ? rawTag : '';
    const rawTime = read(row, 'time');
    const status = normalizeAdminSaleRoundStatus(read(row, 'status'));
    const platform = read(row, 'platform');
    if (!rawTime && status === 'upcoming' && !platform && !showTag) return null;
    return {
      round_name: type,
      show_tag: showTag,
      sale_time: rawTime ? rawTime.replace('T', ' ') : '',
      platform: platform || '大麦',
      status
    };
  }).filter(Boolean);
}

window.addAdminSaleRoundRow = addAdminSaleRoundRow;
window.removeAdminSaleRoundRow = removeAdminSaleRoundRow;

// 首次进入管理台时，动态开票列表至少保留 1 行空白可填
function initAdminSaleRoundRows() {
  const box = document.getElementById('adm-sale-round-list');
  if (box && !box.querySelector('[data-sale-round-row]')) setAdminSaleRoundRows([]);
}
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initAdminSaleRoundRows);
} else {
  initAdminSaleRoundRows();
}

function adminCategoryForShow(item) {
  if (!item) return 'tour';
  if (typeof getShowCategoryKey === 'function') return getShowCategoryKey(item);
  if (item.subType === 'festival' || item.category === 'festival' || item.type === 'festival') return 'festival';
  if (typeof isFestivalShow === 'function' && isFestivalShow(item)) return 'festival';
  return 'tour';
}

function setAdminShowCategory(category) {
  const value = typeof normalizeShowCategory === 'function'
    ? normalizeShowCategory(category)
    : (category === 'festival' ? 'festival' : 'tour');
  const input = document.getElementById('adm-category');
  if (input) input.value = value;
  // 兼容旧版分段按钮（若页面仍是按钮形态）
  [['tour', 'adm-category-tour'], ['festival', 'adm-category-festival']].forEach(([key, id]) => {
    const btn = document.getElementById(id);
    if (!btn) return;
    const active = key === value;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', String(active));
  });
}
window.setAdminShowCategory = setAdminShowCategory;
window.adminCategoryForShow = adminCategoryForShow;

// 🏷️ 主题 + 城市 → 主标题实时联动（手动改写后锁定，清空恢复联动）
function adminComposeShowTitle(theme, city) {
  const themeName = String(theme || '').trim();
  const cityName = String(city || '').trim().replace(/\s+/g, '');
  if (!themeName && !cityName) return '';
  const cityStop = cityName ? (/站/.test(cityName) ? cityName : `${cityName}站`) : '';
  if (themeName && cityStop) return `${themeName} · ${cityStop}`;
  return themeName || cityStop;
}

function syncAdminTitleFromThemeCity() {
  const titleEl = document.getElementById('adm-title');
  if (!titleEl) return;
  if (titleEl.dataset.manualTitle === '1') return;
  const themeEl = document.getElementById('adm-theme');
  const cityEl = document.getElementById('adm-city');
  const auto = adminComposeShowTitle(themeEl ? themeEl.value : '', cityEl ? cityEl.value : '');
  titleEl.dataset.autoTitle = auto;
  titleEl.value = auto;
}
window.syncAdminTitleFromThemeCity = syncAdminTitleFromThemeCity;

function handleAdminTitleTyping(el) {
  if (!el) return;
  const auto = String(el.dataset.autoTitle || '');
  const value = String(el.value || '');
  if (!value.trim()) {
    el.dataset.manualTitle = '0';
    syncAdminTitleFromThemeCity();
    return;
  }
  if (value === auto) {
    el.dataset.manualTitle = '0';
    return;
  }
  el.dataset.manualTitle = '1';
}
window.handleAdminTitleTyping = handleAdminTitleTyping;

function resetAdminForm() {
  AppState.editingTicketId = null;
  AppState.editingKind = null;
  AppState.editingId = '';
  const modalEl = document.getElementById('hidden-admin-modal');
  if (modalEl && modalEl.dataset) modalEl.dataset.editingId = '';
  adminScheduleImgs = [];
  renderAdminScheduleThumbs();
  adminBoothImgs = [];
  renderAdminBoothThumbs();
  adminTransportImgs = [];
  renderAdminGuideThumbs('transport');
  adminEntryImgs = [];
  renderAdminGuideThumbs('entry');
  resetAdminPosterBatchUI(true);
  ['adm-title', 'adm-theme', 'adm-city', 'adm-date', 'adm-body', 'adm-poster', 'adm-seat', 'adm-transport', 'adm-entry-guide', 'adm-exit-guide', 'adm-slot', 'adm-schedule-slot', 'adm-merch-booth', 'adm-booth-url', 'adm-transport-url', 'adm-entry-url', 'adm-url', 'adm-reschedule-note', 'adm-original-poster', 'adm-prices'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  setAdminSaleRoundRows([]);
  const admTitleEl = document.getElementById('adm-title');
  if (admTitleEl && admTitleEl.dataset) {
    delete admTitleEl.dataset.originalTitle;
    admTitleEl.dataset.manualTitle = '0';
    delete admTitleEl.dataset.autoTitle;
  }
  document.getElementById('adm-merged-records')?.classList.add('hidden');
  const mergedListEl = document.getElementById('adm-merged-record-list');
  if (mergedListEl) mergedListEl.innerHTML = '';
  document.getElementById('adm-poster-preview')?.classList.add('hidden');
  document.getElementById('adm-seat-preview')?.classList.add('hidden');
  document.getElementById('adm-original-poster-preview')?.classList.add('hidden');
  const statusSelect = document.getElementById('adm-show-status');
  if (statusSelect) statusSelect.value = 'scheduled';
  setAdminShowCategory('tour');
  const resetFormatSel = document.getElementById('adm-show-format');
  if (resetFormatSel) resetFormatSel.value = 'offline';
  document.getElementById('adm-delete-btn')?.classList.add('hidden');
  document.getElementById('adm-submit-btn').textContent = '☁️ 同步发布';
}

async function submitAdminQuickPostInner() {
  if (!canEditContent()) return alert('请先通过授权邮箱登录或管理员密码解锁。');
  // editingId 必须在函数级作用域内声明：之前写在 ticket 分支里，archive（音乐节时间表）保存时会抛
  // ReferenceError: Can't find variable: editingId
  const adminModal = document.getElementById('hidden-admin-modal');
  const editingId = String(
    AppState.editingTicketId
    || (adminModal && adminModal.dataset ? adminModal.dataset.editingId : '')
    || ''
  ).trim();
  const type = (document.getElementById('adm-type')?.value || 'ticket');
  const artist = (document.getElementById('adm-artist')?.value || 'ONER');
  const titleInputEl = document.getElementById('adm-title');
  let titleOrPlat = String(titleInputEl ? titleInputEl.value : '').trim();
  const editingKind = AppState.editingKind || type;
  const originalEdit = editingId ? findShowForEdit(editingKind, editingId, null) : null;
  const originalEditTitle = editableTourTitleOf(originalEdit && originalEdit.item, originalEdit ? originalEdit.editKind : editingKind)
    || String(titleInputEl && titleInputEl.dataset ? (titleInputEl.dataset.originalTitle || '') : '').trim();
  if (!titleOrPlat && originalEditTitle) {
    titleOrPlat = originalEditTitle;
    if (titleInputEl) titleInputEl.value = originalEditTitle;
  }
  const themeText = (document.getElementById('adm-theme')?.value || '').trim();
  const cityText = (document.getElementById('adm-city')?.value || '').trim().replace(/\s+/g, '');
  // 海报识别失败时手动填「巡演主题 + 城市」：标题为空或只有城市时自动拼成「主题 · 城市站」
  const composeTourTitle = (theme, city, raw) => {
    const themeName = String(theme || '').trim();
    const cityName = String(city || '').trim();
    const rawTitle = String(raw || '').trim();
    if (!themeName || !cityName) return rawTitle;
    const norm = value => String(value || '').replace(/站$/g, '').trim();
    if (rawTitle && norm(rawTitle) !== norm(cityName)) return rawTitle;
    const cityStop = /站/.test(cityName) ? cityName : `${cityName}站`;
    return `${themeName} · ${cityStop}`;
  };
  titleOrPlat = composeTourTitle(themeText, cityText, titleOrPlat) || titleOrPlat;
  if (typeof dedupeShowTitle === 'function') titleOrPlat = dedupeShowTitle(titleOrPlat, themeText);
  if (titleInputEl && titleOrPlat) titleInputEl.value = titleOrPlat;
  const dateOrTime = (document.getElementById('adm-date')?.value || '').trim();
  const venueOrBody = (document.getElementById('adm-body')?.value || '').trim();
  const posterUrl = (document.getElementById('adm-poster')?.value || '').trim();
  const seatUrl = (document.getElementById('adm-seat')?.value || '').trim();
  const transportText = (document.getElementById('adm-transport')?.value || '').trim();
  const entryGuideText = (document.getElementById('adm-entry-guide')?.value || '').trim();
  const transportImgs = adminTransportImgs.map(src => String(src || '').trim()).filter(Boolean).slice(0, 4);
  const entryImgs = adminEntryImgs.map(src => String(src || '').trim()).filter(Boolean).slice(0, 4);
  const exitGuideText = (document.getElementById('adm-exit-guide')?.value || '').trim();
  const slotText = (document.getElementById('adm-schedule-slot')?.value
    || document.getElementById('adm-slot')?.value || '').trim();
  const merchBooth = (document.getElementById('adm-merch-booth')?.value || '').trim();
  const merchBoothImgs = adminBoothImgs.map(src => String(src || '').trim()).filter(Boolean).slice(0, 4);
  const rescheduleNote = (document.getElementById('adm-reschedule-note')?.value || '').trim();
  const pricesText = (document.getElementById('adm-prices')?.value || '').trim();
  const originalPosterUrl = (document.getElementById('adm-original-poster')?.value || '').trim();
  const urlEl = document.getElementById('adm-url');
  const url = typeof normalizeMediaUrl === 'function'
    ? normalizeMediaUrl(urlEl ? urlEl.value : '')
    : String(urlEl ? urlEl.value : '').trim();
  if (urlEl && url && urlEl.value !== url) urlEl.value = url;
  const saleRounds = readAdminSaleRounds();
  const firstSaleRound = saleRounds.find(round => round.sale_time) || null;
  const showStatus = (() => {
    const el = document.getElementById('adm-show-status');
    const raw = el ? el.value : 'scheduled';
    return typeof normalizeShowLifecycleStatus === 'function' ? normalizeShowLifecycleStatus(raw) : (raw || 'scheduled');
  })();
  const showFormatRaw = document.getElementById('adm-show-format')?.value || 'offline';
  const showFormat = typeof normalizeShowFormat === 'function' ? normalizeShowFormat(showFormatRaw) : (showFormatRaw === 'online' || showFormatRaw === 'private' ? showFormatRaw : 'offline');
  const showCategoryRaw = document.getElementById('adm-category')?.value || 'tour';
  const showCategory = typeof normalizeShowCategory === 'function'
    ? normalizeShowCategory(showCategoryRaw, titleOrPlat)
    : (showCategoryRaw === 'festival' ? 'festival' : 'tour');

  if (!titleOrPlat) return toastError('请填写演出标题');
  if (url && !/^https?:\/\//i.test(url)) return toastError('原帖/购票链接格式不正确，请填写有效网址');

  // 保存一律以原记录为底做字段合并：表单没渲染 / 留空的字段，绝不把原值覆盖成空
  const keepIfEmpty = (next, prev) => {
    const value = String(next == null ? '' : next).trim();
    return value || String(prev == null ? '' : prev).trim();
  };
  const editingKey = String(AppState.editingTicketId || editingId || '');
  const prevTicket = (Array.isArray(AppState.cloudTickets) ? AppState.cloudTickets : [])
    .find(t => String(t.cloudId) === editingKey) || null;
  const prevArchive = (Array.isArray(AppState.cloudArchives) ? AppState.cloudArchives : [])
    .find(a => String(a.cloudId) === editingKey) || null;
  const prevItem = type === 'ticket' ? prevTicket : prevArchive;
  // 日期规范化：title 里只写单日 YYYY-MM-DD，连开结束日单独存 endDate
  const dateFields = (typeof normalizeShowDateFields === 'function')
    ? normalizeShowDateFields(dateOrTime, prevItem && (prevItem.endDate || prevItem.end_date))
    : { date: String(dateOrTime || '').slice(0, 10), endDate: '', isRange: false, raw: String(dateOrTime || '') };
  // 保存前强制校验：date / endDate 必须是标准 YYYY-MM-DD，范围文案一律拆开，异常值回落到原记录
  const isoOf = v => {
    const m = String(v == null ? '' : v).match(/^(\d{4}-\d{2}-\d{2})/);
    return m ? m[1] : '';
  };
  const prevDateIso = isoOf(prevItem && (prevItem.date || prevItem.show_date || prevItem.showDate));
  const startIso = isoOf(dateFields.date) || prevDateIso || '';
  const typedShowTimeRaw = String(dateFields.time || (String(dateOrTime).match(/(\d{1,2}:\d{2})/) || [])[1] || '').trim();
  // 近期演出的时间常存在 slot、归档场次存在 showTime：两者都要能回落，避免编辑别的字段时把时间抹掉。
  const prevShowClock = adminShowClockText(
    prevItem && (prevItem.slot || prevItem.time_slot || prevItem.showTime || prevItem.show_time || '')
  );
  const typedShowTime = typedShowTimeRaw || prevShowClock;
  const finalShowTime = /^\d{1,2}:\d{2}$/.test(typedShowTime)
    ? String(adminShowClockText(typedShowTime))
    : '';
  const endIsoRaw = isoOf(dateFields.endDate);
  dateFields.date = startIso;
  dateFields.endDate = (endIsoRaw && startIso && endIsoRaw > startIso) ? endIsoRaw : '';
  const mergedArtist = keepIfEmpty(artist, prevItem && prevItem.artist) || 'ONER';
  const mergedTitle = keepIfEmpty(titleOrPlat, prevItem && (prevItem.city || prevItem.title));
  const venueFieldEl = document.getElementById('adm-body');
  // 表单里场馆是可清空的：只要输入框存在，就以用户填的为准（空串即清空），避免旧场馆被强行保留
  const mergedVenue = venueFieldEl
    ? String(venueOrBody == null ? '' : venueOrBody).trim()
    : keepIfEmpty(venueOrBody, prevItem && prevItem.venue);
  let mergedPoster = keepIfEmpty(posterUrl, prevItem && prevItem.posterUrl);
  let mergedSeat = keepIfEmpty(seatUrl, prevItem && prevItem.seatUrl);
  const mergedTransport = keepIfEmpty(transportText, prevItem && prevItem.transport);
  const mergedExitGuide = keepIfEmpty(exitGuideText, prevItem && prevItem.exitGuide);
  const mergedPrices = keepIfEmpty(pricesText, prevItem && prevItem.prices);
  const mergedSlot = keepIfEmpty(slotText, prevItem && prevItem.slot);
  // 近期卡片的时段直接读 slot；用户在日期栏补的开场时间，在 slot 为空时同步进去。
  const effectiveSlot = mergedSlot || (type === 'ticket' ? finalShowTime : '');
  const mergedBooth = keepIfEmpty(merchBooth, prevItem && prevItem.merchBooth);
  const mergedEntryGuide = keepIfEmpty(entryGuideText, prevItem && prevItem.entryGuide);
  const mergedTheme = keepIfEmpty(themeText, prevItem && (prevItem.theme || prevItem.seriesKey));
  const mergedCategory = showCategory || (prevItem && prevItem.category) || 'tour';
  const mergedShowFormat = showFormat || (prevItem && (prevItem.showFormat || normalizeShowFormat(prevItem.show_format))) || 'offline';
  let mergedOriginalPoster = keepIfEmpty(originalPosterUrl, prevItem && prevItem.originalPosterUrl);
  const mergedRescheduleNote = keepIfEmpty(rescheduleNote, prevItem && prevItem.rescheduleNote);

  let mergedPosterThumb = String((prevItem && (prevItem.posterThumb || prevItem.poster_thumb)) || '').trim();

  // 图片先落云存储：数据库只留链接；上传失败直接中止保存，绝不把 Base64 写回库
  const relocated = await relocateInlineMediaBeforeSave({
    posterUrl: mergedPoster,
    seatUrl: mergedSeat,
    originalPosterUrl: mergedOriginalPoster
  });
  mergedPoster = relocated.posterUrl || mergedPoster;
  mergedSeat = relocated.seatUrl || mergedSeat;
  mergedOriginalPoster = relocated.originalPosterUrl || mergedOriginalPoster;

  // 时间表 / 现场图同样先落云存储：上传失败即中止，避免继续写入内联图
  let cloudScheduleImgs = adminScheduleImgs;
  if (adminScheduleImgsLoaded && Array.isArray(adminScheduleImgs) && adminScheduleImgs.length) {
    cloudScheduleImgs = await uploadScheduleImgsIfNeeded(adminScheduleImgs, 'schedule');
  }

  // 小卖部图片：同样先落云存储，meta 只留链接
  let cloudBoothImgs = merchBoothImgs;
  if (merchBoothImgs.length) {
    cloudBoothImgs = await uploadScheduleImgsIfNeeded(merchBoothImgs, 'booth');
  }

  // 交通路线图 / 入场指引图：同样先落云存储
  let cloudTransportImgs = transportImgs;
  if (transportImgs.length) {
    cloudTransportImgs = await uploadScheduleImgsIfNeeded(transportImgs, 'transport');
  }
  let cloudEntryImgs = entryImgs;
  if (entryImgs.length) {
    cloudEntryImgs = await uploadScheduleImgsIfNeeded(entryImgs, 'entry');
  }

  // 列表缩略图：海报已是云链接且还没有小图时，现场生成一张（480px WebP）
  if (mergedPosterThumb && !mergedPosterThumb.includes(`_${POSTER_THUMB_TAG}`)) mergedPosterThumb = '';
  if (!mergedPosterThumb && /^https?:\/\//i.test(mergedPoster)) {
    mergedPosterThumb = await buildAndUploadPosterThumb(mergedPoster);
  }

  let savedPatch = null;
  let savedIsPatch = false;
  try {
    if (editingId && !/^local/i.test(editingId) && !isCloudTicketId(editingId)) {
      throw new Error(`该场次尚未同步云端真实 ID（${editingId}），已阻止更新以避免 Supabase 400。请点击页脚「刷新同步」后重试。`);
    }
    const isPatchTarget = Boolean(editingId) && !/^local/i.test(editingId) && isCloudTicketId(editingId);
    // 保存前先取原始行：以原 meta 为底做浅合并（{ ...existingMeta, ...updatedFields }），
    // 未渲染 / 未展开的标签页字段（viewImgs、setlist、未知自定义键）一律保留
    let existingMeta = {};
    let metaPrefix = type === 'ticket' ? 'META:' : 'ARCHIVE:';
    if (isPatchTarget) {
      try {
        const row = await fetchAdminBatchShowRow(editingId);
        if (row) {
          const parsed = adminBatchParsePlatform(row.platform);
          if (parsed.meta && typeof parsed.meta === 'object') existingMeta = parsed.meta;
          if (parsed.prefix) metaPrefix = parsed.prefix;
        }
      } catch (e) { /* 读原行失败时用表单值 + 内存记录兜底 */ }
    }
    // 空字符串不覆盖原值（endDate / date 例外：需要能被清空）
    const compactMeta = (fields) => {
      const out = {};
      Object.keys(fields).forEach(key => {
        const value = fields[key];
        if (typeof value === 'string' && !value.trim() && key !== 'endDate' && key !== 'date' && key !== 'showTime') return;
        if (value === undefined || value === null) return;
        out[key] = value;
      });
      return out;
    };
    const buildPlatform = (fields) => `${metaPrefix}${JSON.stringify({ ...existingMeta, ...compactMeta(fields) })}`;
    if (type === 'ticket') {
      const showDate = dateFields.date || new Date().toISOString().slice(0, 10);
      const rounds = saleRounds;
      const payload = {
        title: `${mergedArtist}|${mergedTitle}|${mergedVenue || ''}|${showDate}|${effectiveSlot}`,
        ticket_time: firstSaleRound ? firstSaleRound.sale_time.replace(' ', 'T') : `${adminShowDateStart(showDate)}T${finalShowTime || '00:00'}`,
        status: showStatus,
        platform: buildPlatform({
          rounds,
          status: showStatus,
          subType: mergedCategory,
          category: mergedCategory,
          date: showDate,
          endDate: dateFields.endDate || '',
          posterUrl: mergedPoster,
          posterThumb: mergedPosterThumb,
          original_poster_url: mergedOriginalPoster,
          reschedule_note: mergedRescheduleNote,
          prices: mergedPrices,
          seatUrl: mergedSeat,
          transport: mergedTransport,
          entryGuide: mergedEntryGuide,
          transportImgs: cloudTransportImgs,
          entryImgs: cloudEntryImgs,
          exit_guide: mergedExitGuide,
          slot: effectiveSlot,
          time_slot: effectiveSlot,
          showTime: finalShowTime,
          show_time: finalShowTime,
          merchBooth: mergedBooth,
          merchBoothImgs: cloudBoothImgs,
          scheduleImgs: adminScheduleImgsLoaded ? (cloudScheduleImgs || adminScheduleImgs) : undefined,
          theme: mergedTheme || normalizeSeriesKey(mergedTitle),
          showFormat: mergedShowFormat,
          city: cityText || (prevTicket && prevTicket.city) || ''
        }),
        url
      };
      const isPatch = isPatchTarget;
      if (isPatch) {
        await adminApi('updateTicket', payload, editingId);
      } else {
        await adminApi('createTicket', payload);
      }
      savedPatch = payload;
      savedIsPatch = isPatch;
    } else {
      const showDate = dateFields.date || new Date().toISOString().slice(0, 10);
      const existing = AppState.cloudArchives.find(a => String(a.cloudId) === String(AppState.editingTicketId));
      const payload = {
        title: `ARCHIVE|${mergedArtist}|${mergedTitle}|${showDate}`,
        ticket_time: `${adminShowDateStart(showDate)}T${finalShowTime || '00:00'}`,
        status: showStatus,
        platform: buildPlatform({
          subType: mergedCategory,
          category: mergedCategory,
          status: showStatus,
          date: showDate,
          endDate: dateFields.endDate || '',
          rounds: saleRounds,
          venue: mergedVenue || '演出现场',
          showFormat: mergedShowFormat,
          posterUrl: mergedPoster,
          original_poster_url: mergedOriginalPoster,
          reschedule_note: mergedRescheduleNote,
          prices: mergedPrices,
          seatUrl: mergedSeat,
          transport: mergedTransport,
          entryGuide: mergedEntryGuide,
          transportImgs: cloudTransportImgs,
          entryImgs: cloudEntryImgs,
          exit_guide: mergedExitGuide,
          slot: mergedSlot,
          time_slot: mergedSlot,
          showTime: finalShowTime,
          show_time: finalShowTime,
          merchBooth: mergedBooth,
          merchBoothImgs: cloudBoothImgs,
          scheduleImgs: adminScheduleImgsLoaded ? (cloudScheduleImgs || adminScheduleImgs) : undefined,
          viewImgs: await uploadScheduleImgsIfNeeded(
            (existing && Array.isArray(existing.viewImgs) && existing.viewImgs.length)
              ? existing.viewImgs
              : (Array.isArray(existingMeta.viewImgs) ? existingMeta.viewImgs : []),
            'view'
          ),
          setlist: (existing && Array.isArray(existing.setlist) && existing.setlist.length)
            ? existing.setlist
            : (Array.isArray(existingMeta.setlist) ? existingMeta.setlist : []),
          theme: mergedTheme || normalizeSeriesKey(mergedTitle),
          city: cityText || existing?.city || ''
        }),
        url
      };
      const isPatch = isPatchTarget;
      if (isPatch) {
        await adminApi('updateTicket', payload, editingId);
      } else {
        await adminApi('createTicket', payload);
      }
      savedPatch = payload;
      savedIsPatch = isPatch;
    }

    // 保存成功 → 收起弹窗；单场编辑直接原地更新内存与列表，绝不整页重载
    resetAdminForm();
    closeModalWithToast('hidden-admin-modal', '已保存');
    if (savedIsPatch && savedPatch && typeof applyAdminShowRowPatch === 'function') {
      applyAdminShowRowPatch(editingId, savedPatch);
      if (typeof renderShowViewsPreservingScroll === 'function') renderShowViewsPreservingScroll();
      if (typeof renderAdminTodoQueue === 'function') renderAdminTodoQueue();
    } else if (typeof loadTourData === 'function') {
      Promise.resolve()
        .then(() => loadTourData(true))
        .then(() => { if (typeof renderAdminTodoQueue === 'function') renderAdminTodoQueue(); })
        .catch(err => console.warn('保存后刷新数据失败:', err));
    } else if (typeof renderAdminTodoQueue === 'function') {
      renderAdminTodoQueue();
    }
  } catch (e) {
    // 失败时保持弹窗与已填内容
    toastError(`操作失败：${e.message}`);
  }
}

// 前端必填校验：缺项时自动切到对应分类标签并提示
function adminFormMissingField() {
  const read = id => {
    const el = document.getElementById(id);
    return el ? String(el.value || '').trim() : '';
  };
  if (!read('adm-title')) return { tab: 'base', msg: '请先填写演出标题（基础与海报标签）' };
  if (!read('adm-date')) return { tab: 'base', msg: '请先填写演出日期（基础与海报标签）' };
  // 场馆允许留空：线上活动 / 非公开售票 / 场馆未公布都属正常情况，清空即代表不展示场馆
  return null;
}

async function submitAdminQuickPost() {
  try {
    const missing = adminFormMissingField();
    if (missing) {
      setAdminFormTab(missing.tab);
      if (typeof showToast === 'function') showToast('⚠️ ' + missing.msg);
      else alert(missing.msg);
      return;
    }
    await submitAdminQuickPostInner();
  } catch (err) {
    const msg = err && err.message ? err.message : '未知错误';
    console.error('[管理演出保存失败]', err);
    if (typeof showToast === 'function') showToast('⚠️ 保存失败：' + msg);
    else alert('保存失败：' + msg);
  }
}
window.submitAdminQuickPost = submitAdminQuickPost;

function renderAdminTodoQueue() {
  const box = document.getElementById('admin-todo-queue');
  if (!box) return;
  const recentItems = [
    ...AppState.cloudTickets.map(t => ({ kind: 'ticket', table: 'tickets', id: t.cloudId, tag: '近期演出', title: `${t.artist} · ${t.city} (${t.show_date})` })),
    ...AppState.cloudArchives.slice(0, 10).map(a => ({ kind: 'archive', table: 'tickets', id: a.cloudId, tag: '往日档案', title: `${a.artist} · ${a.title} (${a.showDate})` }))
  ];

  box.innerHTML = recentItems.length ? recentItems.map(item => `
    <div class="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-white border border-slate-200 text-xs">
      <div class="truncate">
        <span class="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-medium mr-1.5">${item.tag}</span>
        <span class="text-slate-800">${item.title}</span>
      </div>
      <div class="flex items-center gap-1.5 shrink-0">
        <button type="button" data-edit-show="${String(item.id == null ? '' : item.id).replace(/"/g, '&quot;')}" data-edit-kind="${item.kind}" class="px-2 py-1 rounded bg-slate-100 text-slate-800 hover:bg-slate-200 font-medium">编辑</button>
        <button type="button" onclick="adminDeleteItem('${item.table}', ${item.id})" class="px-2 py-1 rounded bg-rose-50 text-rose-600 hover:bg-rose-100 font-medium">删除</button>
      </div>
    </div>
  `).join('') : `<div class="text-xs text-slate-400 py-3">当前待办队列已清空</div>`;
}

async function adminDeleteItem(table, id) {
  if (!canEditContent()) return alert('请先通过授权邮箱登录或管理员密码解锁。');
  if (!await confirmModal('确认删除该条记录？', { okText: "删除", danger: true })) return;
  const targetId = String(id == null ? '' : id).trim();
  const localItem = [...(AppState.cloudTickets || []), ...(AppState.cloudArchives || []), ...(Array.isArray(AppState.shows) ? AppState.shows : [])]
    .find(x => x && [x.cloudId, x.id].some(v => String(v == null ? '' : v) === targetId));
  const localMatch = typeof adminDeleteMatch === 'function'
    ? adminDeleteMatch(localItem && localItem.showDate ? 'archive' : 'ticket', targetId, localItem)
    : { id: targetId, title: localItem ? (localItem.title || localItem.city || '') : '', date: localItem ? (localItem.showDate || localItem.show_date || '') : '' };
  if (!isCloudTicketId(targetId)) {
    if (typeof removeTourRecordLocally === 'function') removeTourRecordLocally(localMatch);
    else if (typeof removeTourShowLocalById === 'function') removeTourShowLocalById(targetId);
    else if (typeof rememberDeletedTourId === 'function') rememberDeletedTourId(targetId);
    showToast('已删除本地内置重复场次');
    renderAdminTodoQueue();
    return;
  }
  try {
    let timeoutId = null;
    const timeout = new Promise((_, reject) => {
      timeoutId = setTimeout(() => reject(new Error('请求超时，请检查网络或关联数据')), 12000);
    });
    try {
      await Promise.race([adminApi('deleteTicket', {}, targetId), timeout]);
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
    }
  } catch (e) {
    const message = e && e.message ? e.message : '删除失败';
    if (typeof isAdminDeleteNotFoundError === 'function' && isAdminDeleteNotFoundError(message)) {
      if (typeof removeTourRecordLocally === 'function') removeTourRecordLocally(localMatch);
      else if (typeof removeAdminShowRowLocal === 'function') removeAdminShowRowLocal(targetId);
      showToast('云端已无该记录，已清理本地缓存');
      await loadTourData(true);
      renderAdminTodoQueue();
      return;
    }
    alert(`删除失败：${message}`);
    return;
  }
  if (typeof rememberDeletedTourId === 'function') rememberDeletedTourId(targetId);
  if (typeof removeAdminShowRowLocal === 'function') removeAdminShowRowLocal(targetId);
  await loadTourData(true);
  renderAdminTodoQueue();
}

// ================= 脱敏票根复核队列（管理员） =================
let adminProofQueueCache = [];

async function loadProofReviewQueue(status = 'pending') {
  const box = document.getElementById('admin-proof-queue');
  if (!box) return;
  box.innerHTML = `<div class="text-xs text-slate-400 py-3">加载中…</div>`;

  try {
    const res = await fetch(`/api/admin?status=${encodeURIComponent(status)}&limit=30`, {
      headers: getAdminRequestHeaders()
    });
    const data = await res.json();
    if (!res.ok || !data.ok) throw new Error(data.error || data.detail || `HTTP ${res.status}`);
    adminProofQueueCache = Array.isArray(data.data) ? data.data : [];
  } catch (e) {
    box.innerHTML = `<div class="text-xs text-rose-500 py-3">加载失败：${e.message}<br><span class="text-slate-400">（确认已在 Cloudflare 配置 SUPABASE_SERVICE_ROLE_KEY、ADMIN_EMAIL 或 ADMIN_PASSWORD，并已执行 sql/ticket_proofs.sql）</span></div>`;
    return;
  }

  if (!adminProofQueueCache.length) {
    box.innerHTML = `<div class="text-xs text-slate-400 py-3">${status === 'pending' ? '当前没有待复核票根 🎉' : '该状态下没有记录'}</div>`;
    return;
  }

  box.innerHTML = adminProofQueueCache.map(p => {
    const statusTag = {
      pending: '<span class="px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200">待复核</span>',
      approved: '<span class="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">已通过</span>',
      rejected: '<span class="px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200">已驳回</span>'
    }[p.review_status] || p.review_status;

    const thumb = p.signed_url
      ? `<a href="${p.signed_url}" target="_blank" rel="noopener" class="shrink-0">
           <img src="${p.signed_url}" alt="脱敏票根" class="w-14 h-14 object-cover rounded border border-slate-200" referrerpolicy="no-referrer" onerror="this.style.display='none'" />
         </a>`
      : `<div class="w-14 h-14 rounded border border-dashed border-slate-300 flex items-center justify-center text-[10px] text-slate-400 shrink-0 text-center leading-tight">无图<br>或链接失效</div>`;

    return `
      <div class="flex items-start gap-2 p-2.5 rounded-lg bg-white border border-slate-200 text-xs">
        ${thumb}
        <div class="min-w-0 flex-1 space-y-1">
          <div class="flex items-center gap-1.5 flex-wrap">
            ${statusTag}
            <span class="text-slate-800 font-medium truncate">${p.show_key || '—'}</span>
          </div>
          <div class="text-[11px] text-slate-500">
            区域：${p.seat_area || '未填'} · 提交：${(p.created_at || '').slice(0, 16).replace('T', ' ')}
            ${p.reviewer_note ? ` · 备注：${p.reviewer_note}` : ''}
          </div>
          <div class="flex items-center gap-1.5 flex-wrap">
            <button type="button" onclick="reviewTicketProof(${p.id}, 'approved')" class="px-2 py-1 rounded bg-emerald-50 text-emerald-700 hover:bg-emerald-100 font-medium">通过</button>
            <button type="button" onclick="reviewTicketProof(${p.id}, 'rejected')" class="px-2 py-1 rounded bg-rose-50 text-rose-600 hover:bg-rose-100 font-medium">驳回</button>
            <button type="button" onclick="reviewTicketProof(${p.id}, 'pending')" class="px-2 py-1 rounded bg-slate-100 text-slate-700 hover:bg-slate-200 font-medium">重置</button>
          </div>
        </div>
      </div>
    `;
  }).join('');
}

async function reviewTicketProof(id, status) {
  let note = '';
  if (status === 'rejected') {
    const input = prompt('驳回原因（会记录在复核备注，选填）', '票根信息不足以下判断');
    if (input === null) return;
    note = input.trim();
  }
  try {
    await adminApi('reviewProof', { review_status: status, reviewer_note: note }, id);
  } catch (e) {
    alert(`复核失败：${e.message}`);
    return;
  }
  const label = { approved: '已通过', rejected: '已驳回', pending: '已重置为待复核' }[status] || status;
  await loadProofReviewQueue('pending');
  showToast(label);
}

// ================= ☑️ 管理员批量管理演出 =================
function adminBatchSelection() {
  if (!(AppState.adminBatchSelection instanceof Map)) AppState.adminBatchSelection = new Map();
  return AppState.adminBatchSelection;
}

function isAdminBatchMode() {
  return Boolean(AppState.adminBatchMode);
}

function adminBatchKey(kind, id) {
  return `${kind === 'archive' ? 'archive' : 'ticket'}:${String(id == null ? '' : id)}`;
}

function isAdminBatchSelected(kind, id) {
  return adminBatchSelection().has(adminBatchKey(kind, id));
}

function adminBatchCheckboxHtml(kind, id) {
  if (!isAdminBatchMode()) return '';
  const safeKind = kind === 'archive' ? 'archive' : 'ticket';
  const rawId = String(id == null ? '' : id);
  // 本机足迹（fp-*）不属于演出记录，不提供勾选；其余有效演出（含仅本机存在的记录）都可勾选删除
  if (!rawId || /^fp[-_]/i.test(rawId)) return '';
  const safeId = rawId.replace(/"/g, '&quot;');
  const checked = isAdminBatchSelected(safeKind, safeId) ? 'checked' : '';
  return `<label class="adm-batch-check" title="勾选该场演出" onclick="event.stopPropagation()"><input type="checkbox" class="adm-batch-checkbox" data-batch-kind="${safeKind}" data-batch-id="${safeId}" ${checked} onchange="handleAdminBatchCheckbox(this)"><span>选择</span></label>`;
}

function adminBatchCardClass(kind, id) {
  return isAdminBatchSelected(kind, id) ? ' is-batch-selected' : '';
}

function handleAdminBatchCheckbox(el) {
  if (!el) return;
  const kind = el.dataset.batchKind === 'archive' ? 'archive' : 'ticket';
  const id = String(el.dataset.batchId || '');
  if (!id) return;
  const map = adminBatchSelection();
  const key = adminBatchKey(kind, id);
  if (el.checked) map.set(key, { kind, id });
  else map.delete(key);
  syncAdminBatchDom();
}

function syncAdminBatchDom() {
  document.querySelectorAll('.adm-batch-checkbox').forEach(cb => {
    const kind = cb.dataset.batchKind === 'archive' ? 'archive' : 'ticket';
    const id = String(cb.dataset.batchId || '');
    const selected = isAdminBatchSelected(kind, id);
    cb.checked = selected;
    const card = cb.closest('[data-batch-card]');
    if (card) card.classList.toggle('is-batch-selected', selected);
  });
  updateAdminBatchBar();
}

function updateAdminBatchBar() {
  const bar = document.getElementById('admin-batch-bar');
  const count = adminBatchSelection().size;
  const active = isAdminBatchMode() && count > 0;
  if (bar) bar.classList.toggle('hidden', !active);
  const countEl = document.getElementById('admin-batch-count');
  if (countEl) countEl.textContent = `已选 ${count} 场`;
  const delBtn = document.getElementById('admin-batch-delete-btn');
  if (delBtn) delBtn.disabled = Boolean(AppState.adminBatchSaving);
  document.querySelectorAll('.admin-batch-move-btn, .admin-batch-category-select').forEach(el => {
    el.disabled = Boolean(AppState.adminBatchSaving);
  });
  updateAdminBatchSelectAllButtons();
}

function updateAdminBatchVisibility() {
  const canUse = typeof canEditContent === 'function' && canEditContent();
  const wasMode = isAdminBatchMode();
  if (!canUse && wasMode) {
    AppState.adminBatchMode = false;
    adminBatchSelection().clear();
  }
  document.querySelectorAll('.admin-batch-toggle').forEach(btn => {
    btn.classList.toggle('hidden', !canUse);
    btn.textContent = isAdminBatchMode() ? '☑️ 退出批量管理' : '☑️ 批量管理演出';
  });
  document.querySelectorAll('.admin-batch-only').forEach(btn => {
    btn.classList.toggle('hidden', !canUse || !isAdminBatchMode());
  });
  if (wasMode && !isAdminBatchMode()) rerenderAdminBatchLists();
  updateAdminBatchBar();
  // 解锁后顺带校准历史误判分类（有节流，不会反复请求）
  if (canUse && typeof reconcileAnniversaryCategoryMisclassifications === 'function') {
    setTimeout(() => {
      try { reconcileAnniversaryCategoryMisclassifications(); } catch (e) { /* ignore */ }
    }, 400);
  }
  // 解锁后静默补传本机旧版海报构图（一次性，完成即标记）
  if (canUse && typeof migrateLocalPosterCropsToCloud === 'function') {
    setTimeout(() => {
      try { migrateLocalPosterCropsToCloud(); } catch (e) { /* ignore */ }
    }, 1800);
  }
}

function rerenderAdminBatchLists() {
  if (typeof renderUpcomingMiniTimeline === 'function') renderUpcomingMiniTimeline();
  if (typeof renderTourCards === 'function') renderTourCards();
  if (typeof renderArchiveTimeline === 'function') renderArchiveTimeline();
}

function toggleAdminBatchMode() {
  if (typeof canEditContent === 'function' && !canEditContent()) {
    alert('请先通过授权邮箱登录或管理员密码解锁。');
    return;
  }
  AppState.adminBatchMode = !isAdminBatchMode();
  if (!AppState.adminBatchMode) adminBatchSelection().clear();
  rerenderAdminBatchLists();
  updateAdminBatchVisibility();
}

function adminBatchScopeRoot() {
  const home = document.getElementById('view-home-page');
  const shows = document.getElementById('view-shows-page');
  if (home && !home.classList.contains('hidden')) return home;
  if (shows && !shows.classList.contains('hidden')) return shows;
  return document;
}

function adminBatchVisibleCheckboxes() {
  return [...adminBatchScopeRoot().querySelectorAll('.adm-batch-checkbox')]
    .filter(cb => cb.getClientRects().length > 0);
}

function isCurrentAdminBatchListFullySelected() {
  const checkboxes = adminBatchVisibleCheckboxes();
  return checkboxes.length > 0 && checkboxes.every(cb => isAdminBatchSelected(cb.dataset.batchKind, cb.dataset.batchId));
}

function updateAdminBatchSelectAllButtons() {
  const allSelected = isCurrentAdminBatchListFullySelected();
  document.querySelectorAll('.admin-batch-select-all').forEach(btn => {
    btn.textContent = allSelected ? '取消全选' : '全选当前列表';
    btn.setAttribute('aria-pressed', allSelected ? 'true' : 'false');
    btn.title = allSelected ? '取消选择当前列表中的全部演出' : '选择当前列表中的全部演出';
  });
}

function toggleSelectAllAdminBatch() {
  if (!isAdminBatchMode()) return;
  if (isCurrentAdminBatchListFullySelected()) clearAdminBatchSelection();
  else selectAllAdminBatch();
}

function selectAllAdminBatch() {
  if (!isAdminBatchMode()) return;
  const map = adminBatchSelection();
  adminBatchVisibleCheckboxes().forEach(cb => {
    const kind = cb.dataset.batchKind === 'archive' ? 'archive' : 'ticket';
    const id = String(cb.dataset.batchId || '');
    if (!id) return;
    map.set(adminBatchKey(kind, id), { kind, id });
  });
  syncAdminBatchDom();
}

function clearAdminBatchSelection() {
  adminBatchSelection().clear();
  syncAdminBatchDom();
  const progress = document.getElementById('admin-batch-progress');
  if (progress) progress.textContent = '';
}

function adminBatchSetProgress(text) {
  const el = document.getElementById('admin-batch-progress');
  if (el) el.textContent = text || '';
}

function adminBatchParsePlatform(platform) {
  const raw = String(platform || '');
  let prefix = '';
  let json = raw;
  if (raw.startsWith('ARCHIVE:')) { prefix = 'ARCHIVE:'; json = raw.slice(8); }
  else if (raw.startsWith('META:')) { prefix = 'META:'; json = raw.slice(5); }
  let meta = {};
  try { meta = json ? JSON.parse(json) : {}; } catch (e) { meta = {}; }
  if (!meta || typeof meta !== 'object' || Array.isArray(meta)) meta = {};
  return { prefix, meta };
}

function adminBatchStatusOfRow(row) {
  const parsed = adminBatchParsePlatform(row && row.platform);
  const raw = row && row.status != null ? row.status : parsed.meta.status;
  return typeof normalizeShowLifecycleStatus === 'function' ? normalizeShowLifecycleStatus(raw) : (raw || 'scheduled');
}

function adminBatchBuildTitle(raw, kind, artist, find, replace) {
  const parts = String(raw || '').split('|');
  if (kind === 'archive') {
    if (parts[0] !== 'ARCHIVE' || parts.length < 4) return raw;
    if (artist) parts[1] = artist;
    if (find) parts[2] = String(parts[2] || '').split(find).join(replace);
  } else {
    if (parts.length < 4) return raw;
    if (artist) parts[0] = artist;
    if (find) parts[1] = String(parts[1] || '').split(find).join(replace);
  }
  return parts.join('|');
}

async function fetchAdminBatchShowRow(id) {
  const url = `${SUPABASE_URL}/rest/v1/tickets?id=eq.${encodeURIComponent(id)}&select=id,title,ticket_time,platform,url&limit=1`;
  const res = await fetch(url, { headers: SB_HEADERS, cache: 'no-store' });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`读取场次失败 HTTP ${res.status} ${String(text).slice(0, 160)}`);
  }
  const rows = await res.json();
  return Array.isArray(rows) && rows[0] ? rows[0] : null;
}

// ================= ✂️ 海报构图云端同步（管理员） =================
// 本机旧版只存在 localStorage；管理员解锁后一键静默补传，手机端拉取云端即生效。
const POSTER_CROP_CLOUD_MIGRATED_KEY = 'onerland_poster_crop_cloud_migrated_v1';
const POSTER_CROP_LOCAL_KEY = 'onerland_archive_poster_crop_v1';
let posterCropCloudBusy = false;
let posterCropCloudSyncedAt = 0;

async function persistPosterCropToCloud(key, pos, scale) {
  const matched = /^id:(\d+)$/.exec(String(key || '').trim());
  if (!matched) return false;
  if (typeof canEditContent === 'function' && !canEditContent()) return false;
  const id = matched[1];
  const row = await fetchAdminBatchShowRow(id);
  if (!row) return false;
  const parsed = adminBatchParsePlatform(row.platform);
  const meta = Object.assign({}, parsed.meta, {
    posterPosition: String(pos || 'center'),
    posterScale: Math.round(Number(scale) * 100) / 100 || 1
  });
  const prefix = parsed.prefix || 'META:';
  const platform = `${prefix}${JSON.stringify(meta)}`;
  await adminApi('updateTicket', { platform }, id);
  if (typeof applyAdminShowRowPatch === 'function') applyAdminShowRowPatch(id, { platform });
  return true;
}
window.persistPosterCropToCloud = persistPosterCropToCloud;

async function migrateLocalPosterCropsToCloud(force) {
  if (posterCropCloudBusy) return 0;
  if (typeof canEditContent === 'function' && !canEditContent()) return 0;
  try { if (!force && localStorage.getItem(POSTER_CROP_CLOUD_MIGRATED_KEY) === '1') return 0; } catch (e) { /* ignore */ }
  if (!force && Date.now() - posterCropCloudSyncedAt < 10000) return 0;
  let map = {};
  try { map = JSON.parse(localStorage.getItem(POSTER_CROP_LOCAL_KEY) || '{}') || {}; } catch (e) { map = {}; }
  const entries = Object.entries(map).filter(([key, val]) => /^id:\d+$/.test(key) && val && val.posterPosition);
  if (!entries.length) {
    try { localStorage.setItem(POSTER_CROP_CLOUD_MIGRATED_KEY, '1'); } catch (e) { /* ignore */ }
    return 0;
  }
  posterCropCloudBusy = true;
  let fixed = 0;
  try {
    for (const [key, val] of entries) {
      const id = key.slice(3);
      try {
        const row = await fetchAdminBatchShowRow(id);
        if (!row) continue;
        const parsed = adminBatchParsePlatform(row.platform);
        // 云端已有构图时以云端为准，不覆盖
        if (String(parsed.meta.posterPosition || '').trim()) continue;
        await persistPosterCropToCloud(key, val.posterPosition, val.posterScale);
        fixed += 1;
      } catch (e) { /* 单条失败不影响其它记录 */ }
    }
    try { localStorage.setItem(POSTER_CROP_CLOUD_MIGRATED_KEY, '1'); } catch (e) { /* ignore */ }
    posterCropCloudSyncedAt = Date.now();
    if (fixed) {
      toastForAdmin(`☁️ 已把 ${fixed} 场本机海报构图同步到云端`);
      if (typeof renderShowViewsPreservingScroll === 'function') renderShowViewsPreservingScroll();
    }
  } finally {
    posterCropCloudBusy = false;
  }
  return fixed;
}
window.migrateLocalPosterCropsToCloud = migrateLocalPosterCropsToCloud;

async function refreshAfterAdminBatch() {
  // 原地刷新：不再清缓存重拉，保持筛选词与滚动位置
  if (typeof renderShowViewsPreservingScroll === 'function') renderShowViewsPreservingScroll();
}

// ================= 🎂 周年派对误判校准：CHILL PARTY / 万能狂欢派对 → 巡演 =================
let anniversaryCategoryReconciling = false;
let anniversaryCategoryReconciledAt = 0;

// 只有「明确周年」才允许留在周年派对；普通派对 / 狂欢 / CHILL PARTY / 巡回 / 演唱会 一律按巡演
function anniversaryCategoryNeedsFix(item) {
  if (!item) return false;
  const raw = String(item.categoryRaw || item.category || item.subType || '').toLowerCase();
  if (!/anniversary|party|派对|周年/.test(raw)) return false;
  const label = `${item.title || ''} ${item.city || ''} ${item.theme || ''} ${item.venue || ''}`;
  if (/周年|anniversary/i.test(label)) return false;
  return /chill\s*party|万能狂欢派对|狂欢|派对|party|巡演|巡回|演唱会|concert|tour/i.test(label);
}

function collectAnniversaryCategoryFixTargets() {
  const out = [];
  [['ticket', AppState.cloudTickets], ['archive', AppState.cloudArchives]].forEach(([kind, list]) => {
    (Array.isArray(list) ? list : []).forEach(item => {
      if (!anniversaryCategoryNeedsFix(item)) return;
      const id = String(item.cloudId != null ? item.cloudId : (item.id != null ? item.id : ''));
      out.push({ kind, id, item });
    });
  });
  return out;
}

async function reconcileAnniversaryCategoryMisclassifications(force) {
  if (anniversaryCategoryReconciling) return;
  if (!force && Date.now() - anniversaryCategoryReconciledAt < 8000) return;
  anniversaryCategoryReconciledAt = Date.now();
  const targets = collectAnniversaryCategoryFixTargets();
  if (!targets.length) return;
  anniversaryCategoryReconciling = true;
  let fixed = 0;
  try {
    const canWrite = typeof canEditContent === 'function' && canEditContent();
    for (const target of targets) {
      // 先改本地：即使没有管理权限，列表也不再显示成周年派对
      target.item.category = 'tour';
      target.item.subType = 'tour';
      target.item.categoryRaw = 'tour';
      if (!canWrite || !isCloudTicketId(target.id)) continue;
      try {
        const row = await fetchAdminBatchShowRow(target.id);
        if (!row) continue;
        const parsed = adminBatchParsePlatform(row.platform);
        const prefix = parsed.prefix || (target.kind === 'archive' ? 'ARCHIVE:' : 'META:');
        const platform = `${prefix}${JSON.stringify({ ...parsed.meta, subType: 'tour', category: 'tour' })}`;
        await adminApi('updateTicket', { platform }, target.id);
        if (typeof applyAdminShowRowPatch === 'function') applyAdminShowRowPatch(target.id, { platform });
        fixed += 1;
      } catch (e) { /* 单条失败不影响其它场次 */ }
    }
    if (fixed) {
      if (typeof renderShowViewsPreservingScroll === 'function') renderShowViewsPreservingScroll();
      toastForAdmin(`🔧 已把 ${fixed} 场派对误判场次纠正回「演唱会」`);
    }
  } finally {
    anniversaryCategoryReconciling = false;
    anniversaryCategoryReconciledAt = Date.now();
  }
}
window.reconcileAnniversaryCategoryMisclassifications = reconcileAnniversaryCategoryMisclassifications;

// ================= 🩹 日期自愈：把 title 里的范围日期拆成 date + endDate 并写回云端 =================
let invalidDateReconciling = false;
let invalidDateReconciledAt = 0;

function collectInvalidDateFixTargets() {
  const out = [];
  const push = (list, kind) => (Array.isArray(list) ? list : []).forEach(item => {
    if (!item) return;
    const text = [item.title, item.city, item.theme, item.seriesKey, item.venue].filter(Boolean).join(' ');
    // ① title 里的范围日期待拆分；② 分类缺失 / 非标准枚举；③「极尽声色」专题被写成别的分类
    const needDate = Boolean(item.dateRangeRepair);
    const rawCategory = String(item.categoryRaw || '').trim();
    const knownCategory = typeof SHOW_CATEGORY_ALIASES === 'object'
      ? Boolean(SHOW_CATEGORY_ALIASES[rawCategory] || SHOW_CATEGORY_ALIASES[rawCategory.toLowerCase()])
      : false;
    const needCategory = (rawCategory && !knownCategory)
      || (/极尽声色/.test(text) && item.category !== 'tour');
    if (!needDate && !needCategory) return;
    const id = String(item.cloudId == null ? '' : item.cloudId);
    out.push({ id, kind, item, needDate, needCategory });
  });
  push(AppState.cloudTickets, 'ticket');
  push(AppState.cloudArchives, 'archive');
  return out;
}

async function reconcileInvalidShowDateRecords(force) {
  if (invalidDateReconciling) return;
  if (!force && Date.now() - invalidDateReconciledAt < 8000) return;
  invalidDateReconciledAt = Date.now();
  const targets = collectInvalidDateFixTargets();
  if (!targets.length) return;
  invalidDateReconciling = true;
  let fixed = 0;
  try {
    const canWrite = typeof canEditContent === 'function' && canEditContent();
    for (const target of targets) {
      const item = target.item;
      // 先改本地：即使没有管理权限，列表也立刻恢复正常显示
      item.dateRangeRepair = false;
      const localCategory = (typeof normalizeShowCategory === 'function')
        ? normalizeShowCategory(item.category || item.categoryRaw, [item.title, item.city, item.theme, item.venue].filter(Boolean).join(' '))
        : (item.category || 'tour');
      if (target.needCategory) {
        item.category = localCategory;
        item.subType = localCategory;
        item.categoryRaw = localCategory;
      }
      if (!canWrite || !isCloudTicketId(target.id)) continue;
      try {
        const row = await fetchAdminBatchShowRow(target.id);
        if (!row) continue;
        const parts = String(row.title || '').split('|');
        if (parts.length < 3) continue;
        while (parts.length < 4) parts.push('');
        const info = typeof normalizeShowDateFields === 'function'
          ? normalizeShowDateFields(parts[3], item.endDate)
          : { date: String(parts[3] || '').slice(0, 10), endDate: '' };
        const nextParts = parts.slice();
        if (info.date) nextParts[3] = info.date;
        const parsed = adminBatchParsePlatform(row.platform);
        const prefix = parsed.prefix || (target.kind === 'archive' ? 'ARCHIVE:' : 'META:');
        const platform = `${prefix}${JSON.stringify({
          ...parsed.meta,
          ...(info.date ? { date: info.date, endDate: info.endDate || '' } : {}),
          ...(target.needCategory ? { subType: localCategory, category: localCategory } : {})
        })}`;
        const patch = { platform };
        if (info.date) patch.title = nextParts.join('|');
        await adminApi('updateTicket', patch, target.id);
        if (typeof applyAdminShowRowPatch === 'function') applyAdminShowRowPatch(target.id, patch);
        fixed += 1;
      } catch (e) { /* 单条失败不影响其它场次 */ }
    }
    if (fixed) {
      if (typeof renderShowViewsPreservingScroll === 'function') renderShowViewsPreservingScroll();
    }
  } finally {
    invalidDateReconciling = false;
    invalidDateReconciledAt = Date.now();
  }
}
window.reconcileInvalidShowDateRecords = reconcileInvalidShowDateRecords;

// ================= 🩹 标题自愈：「极致声色」错字 + 站次简称 → 标准巡演命名 =================
let tourTitleReconciling = false;
let tourTitleReconciledAt = 0;

function collectTourTitleFixTargets() {
  const out = [];
  const push = (list, isArchive) => (Array.isArray(list) ? list : []).forEach(item => {
    if (!item) return;
    const titleField = isArchive ? (item.title || '') : (item.city || item.title || '');
    const nextTitle = typeof normalizeTourSeriesTitle === 'function' ? normalizeTourSeriesTitle(titleField) : titleField;
    const rawTheme = String(item.theme || '');
    const nextTheme = typeof normalizeTourSeriesTheme === 'function' ? normalizeTourSeriesTheme(rawTheme) : rawTheme;
    if (nextTitle === titleField && nextTheme === rawTheme) return;
    out.push({
      id: String(item.cloudId == null ? '' : item.cloudId),
      isArchive,
      item,
      titleField,
      nextTitle,
      rawTheme,
      nextTheme
    });
  });
  push(AppState.cloudTickets, false);
  push(AppState.cloudArchives, true);
  return out;
}

async function reconcileTourSeriesTitleTypos(force) {
  if (tourTitleReconciling) return;
  if (!force && Date.now() - tourTitleReconciledAt < 8000) return;
  tourTitleReconciledAt = Date.now();
  // 先把 localStorage 缓存里的旧标题就地修正，刷新前也不会再看到错字
  if (typeof repairStoredTourTitleCache === 'function') {
    try { repairStoredTourTitleCache(); } catch (e) { /* 缓存异常忽略 */ }
  }
  const targets = collectTourTitleFixTargets();
  if (!targets.length) return;
  tourTitleReconciling = true;
  let fixed = 0;
  let localChanged = 0;
  try {
    const canWrite = typeof canEditContent === 'function' && canEditContent();
    for (const target of targets) {
      const item = target.item;
      // ① 本地先改：即使没有管理权限，列表也立刻显示标准命名
      if (target.isArchive) item.title = target.nextTitle;
      else item.city = target.nextTitle;
      if (target.nextTheme !== target.rawTheme) {
        item.theme = target.nextTheme;
        if (Object.prototype.hasOwnProperty.call(item, 'seriesKey')) item.seriesKey = target.nextTheme;
      }
      localChanged += 1;
      if (!canWrite || !isCloudTicketId(target.id)) continue;
      // ② 再写云端：title 与 platform 内 theme / city 同步纠正
      try {
        const row = await fetchAdminBatchShowRow(target.id);
        if (!row) continue;
        const parts = String(row.title || '').split('|');
        const titleIndex = target.isArchive ? 2 : 1;
        if (parts.length <= titleIndex) continue;
        parts[titleIndex] = target.nextTitle;
        const parsed = adminBatchParsePlatform(row.platform);
        const prefix = parsed.prefix || (target.isArchive ? 'ARCHIVE:' : 'META:');
        const nextMeta = { ...parsed.meta };
        if (typeof nextMeta.theme === 'string' && nextMeta.theme) nextMeta.theme = normalizeTourSeriesTheme(nextMeta.theme);
        if (typeof nextMeta.city === 'string' && nextMeta.city) nextMeta.city = normalizeTourSeriesTitle(nextMeta.city);
        const patch = {
          title: parts.join('|'),
          platform: `${prefix}${JSON.stringify(nextMeta)}`
        };
        await adminApi('updateTicket', patch, target.id);
        if (typeof applyAdminShowRowPatch === 'function') applyAdminShowRowPatch(target.id, patch);
        fixed += 1;
      } catch (e) { /* 单条失败不影响其它场次 */ }
    }
    // 只有真的改到了文案才重渲染，避免无错字时打扰当前筛选 / 滚动状态
    if (localChanged && typeof renderShowViewsPreservingScroll === 'function') renderShowViewsPreservingScroll();
    if (fixed) {
      toastForAdmin(`🏷️ 已把 ${fixed} 场「极致声色」标题统一为「极尽声色」巡演命名`);
    }
  } finally {
    tourTitleReconciling = false;
    tourTitleReconciledAt = Date.now();
  }
}
window.reconcileTourSeriesTitleTypos = reconcileTourSeriesTitleTypos;

// 🔇 数据自愈类提示只给管理员看：访客只需要看到干净的结果，不需要知道后台发生了什么
function toastForAdmin(message) {
  try {
    if (typeof canEditContent !== 'function' || !canEditContent()) return;
  } catch (e) { return; }
  if (typeof showToast === 'function') showToast(message);
}

// ================= 🧹 重复场次自愈：同一天同城市的空海报重复记录 =================
let dupShowReconciling = false;
let dupShowReconciledAt = 0;

async function reconcilePosterlessDuplicateShows(force) {
  if (dupShowReconciling) return;
  if (!force && Date.now() - dupShowReconciledAt < 8000) return;
  dupShowReconciledAt = Date.now();
  if (typeof collectPosterlessDuplicateShows !== 'function' || typeof removeTourShowRecordsByIds !== 'function') return;
  const targets = collectPosterlessDuplicateShows();
  if (!targets.length) return;
  dupShowReconciling = true;
  let removedCloud = 0;
  try {
    // ① 本地先清：重复卡片立刻从首页微时间轴与档案里消失
    const ids = targets.map(entry => entry.id);
    removeTourShowRecordsByIds(ids);
    if (typeof renderShowViewsPreservingScroll === 'function') renderShowViewsPreservingScroll();
    // ② 云端同步删除：每条独立 try/catch，单条失败不影响其它
    const canWrite = typeof canEditContent === 'function' && canEditContent();
    if (canWrite) {
      for (const target of targets) {
        if (!isCloudTicketId(target.id)) continue;
        try {
          await adminApi('deleteTicket', {}, target.id);
          removedCloud += 1;
        } catch (e) { /* 云端已被删除 / 无权限时忽略 */ }
      }
    }
    toastForAdmin(removedCloud
      ? `🧹 已清理 ${removedCloud} 条无海报的重复场次`
      : `🧹 已隐藏 ${ids.length} 条重复场次（登录后可同步删除云端记录）`);
  } finally {
    dupShowReconciling = false;
    dupShowReconciledAt = Date.now();
  }
}
window.reconcilePosterlessDuplicateShows = reconcilePosterlessDuplicateShows;

// ================= 🗓️ 状态自愈：未开演场次被误标「已结束」时把云端状态改回未开演 =================
let upcomingStatusReconciling = false;
let upcomingStatusReconciledAt = 0;

async function reconcileUpcomingShowStatuses(force) {
  if (upcomingStatusReconciling) return;
  if (!force && Date.now() - upcomingStatusReconciledAt < 8000) return;
  upcomingStatusReconciledAt = Date.now();
  if (typeof collectUpcomingStatusFixTargets !== 'function') return;
  const targets = collectUpcomingStatusFixTargets();
  if (!targets.length) return;
  upcomingStatusReconciling = true;
  let fixed = 0;
  try {
    const canWrite = typeof canEditContent === 'function' && canEditContent();
    for (const target of targets) {
      // ① 本地先改：未开演场次立即恢复正常未开演状态
      if (typeof clearMisclassifiedEndedStatus === 'function') clearMisclassifiedEndedStatus(target.item);
      if (typeof normalizeUpcomingShowStatusRows === 'function') {
        normalizeUpcomingShowStatusRows([target.item]);
      }
      if (!canWrite || !isCloudTicketId(target.id)) continue;
      // ② 云端写回：只改 platform 里的 status，不动标题与其它字段
      try {
        const row = await fetchAdminBatchShowRow(target.id);
        if (!row) continue;
        const parsed = adminBatchParsePlatform(row.platform);
        const prefix = parsed.prefix || (target.isArchive ? 'ARCHIVE:' : 'META:');
        const nextMeta = { ...parsed.meta };
        const currentStatus = String(nextMeta.status == null ? '' : nextMeta.status).trim();
        if (!currentStatus || !/ended|past|finished|已落幕|已结束|已收官|已完场|往期/i.test(currentStatus)) continue;
        nextMeta.status = 'scheduled';
        const patch = { platform: `${prefix}${JSON.stringify(nextMeta)}` };
        await adminApi('updateTicket', patch, target.id);
        if (typeof applyAdminShowRowPatch === 'function') applyAdminShowRowPatch(target.id, patch);
        fixed += 1;
      } catch (e) { /* 单条失败不影响其它场次 */ }
    }
    if (typeof renderShowViewsPreservingScroll === 'function') renderShowViewsPreservingScroll();
    if (fixed) {
      toastForAdmin(`🗓️ 已把 ${fixed} 场未开演状态纠正回来（不再计入往期演出）`);
    }
  } finally {
    upcomingStatusReconciling = false;
    upcomingStatusReconciledAt = Date.now();
  }
}
window.reconcileUpcomingShowStatuses = reconcileUpcomingShowStatuses;

// 首屏数据就绪后校准一次（store.js 的渲染钩子可能早于本文件加载，这里补一次兜底）
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => {
    setTimeout(() => { try { reconcileAnniversaryCategoryMisclassifications(true); } catch (e) { /* ignore */ } }, 1200);
    setTimeout(() => { try { reconcileInvalidShowDateRecords(true); } catch (e) { /* ignore */ } }, 1600);
    setTimeout(() => { try { reconcileTourSeriesTitleTypos(true); } catch (e) { /* ignore */ } }, 1800);
    setTimeout(() => { try { reconcilePosterlessDuplicateShows(true); } catch (e) { /* ignore */ } }, 2100);
    setTimeout(() => { try { reconcileUpcomingShowStatuses(true); } catch (e) { /* ignore */ } }, 2400);
  });
} else {
  setTimeout(() => { try { reconcileAnniversaryCategoryMisclassifications(true); } catch (e) { /* ignore */ } }, 1200);
  setTimeout(() => { try { reconcileInvalidShowDateRecords(true); } catch (e) { /* ignore */ } }, 1600);
  setTimeout(() => { try { reconcileTourSeriesTitleTypos(true); } catch (e) { /* ignore */ } }, 1800);
  setTimeout(() => { try { reconcilePosterlessDuplicateShows(true); } catch (e) { /* ignore */ } }, 2100);
  setTimeout(() => { try { reconcileUpcomingShowStatuses(true); } catch (e) { /* ignore */ } }, 2400);
}

// ================= 🏷️ 批量移动分类 =================
function adminBatchCategorySelect() {
  const root = typeof adminBatchScopeRoot === 'function' ? adminBatchScopeRoot() : null;
  const scoped = root && root.querySelector ? root.querySelector('.admin-batch-category-select') : null;
  return scoped || document.querySelector('.admin-batch-category-select');
}

async function batchMoveAdminShowCategory() {
  if (!isAdminBatchMode()) return;
  if (typeof canEditContent === 'function' && !canEditContent()) return alert('管理员权限已失效，请重新解锁。');
  if (AppState.adminBatchSaving) return;
  const selected = Array.from(adminBatchSelection().values());
  if (!selected.length) return alert('请先勾选要移动分类的演出。');
  const selectEl = adminBatchCategorySelect();
  const targetCategory = typeof normalizeShowCategory === 'function'
    ? normalizeShowCategory(selectEl ? selectEl.value : 'tour')
    : (selectEl ? selectEl.value : 'tour');
  const meta = typeof getShowCategoryMeta === 'function' ? getShowCategoryMeta(targetCategory) : { label: targetCategory };
  if (!await confirmModal(`确认把选中的 ${selected.length} 场演出移动到「${meta.label || targetCategory}」？`, { okText: "移动", danger: false })) return;

  AppState.adminBatchSaving = true;
  updateAdminBatchBar();
  let moved = 0;
  const failed = [];
  const total = selected.length;
  try {
    for (let i = 0; i < selected.length; i += 1) {
      const { id, kind } = selected[i];
      adminBatchSetProgress(`正在移动分类 第 ${i + 1} / ${total} 场…`);
      if (!isCloudTicketId(id)) {
        failed.push(`#${id}：本地记录无法写入云端`);
        continue;
      }
      try {
        const row = await fetchAdminBatchShowRow(id);
        if (!row) throw new Error('云端未找到该场次');
        const parsed = adminBatchParsePlatform(row.platform);
        const prefix = parsed.prefix || (kind === 'archive' ? 'ARCHIVE:' : 'META:');
        const platform = `${prefix}${JSON.stringify({ ...parsed.meta, subType: targetCategory, category: targetCategory })}`;
        await adminApi('updateTicket', { platform }, id);
        if (typeof applyAdminShowRowPatch === 'function') applyAdminShowRowPatch(id, { platform });
        moved += 1;
      } catch (err) {
        failed.push(`#${id}：${err && err.message ? err.message : '写入失败'}`);
      }
    }
    adminBatchSetProgress(`完成：移动 ${moved} 场${failed.length ? `，失败 ${failed.length} 场` : ''}`);
    await refreshAfterAdminBatch();
    // 分类统计即时刷新（专题胶囊 + 档案类型胶囊）
    if (typeof renderThemeQuickBar === 'function') renderThemeQuickBar();
    if (typeof renderArchiveTypeFilterChips === 'function') renderArchiveTypeFilterChips();
    if (failed.length) alert(`批量移动完成：成功 ${moved} 场，失败 ${failed.length} 场。\n\n${failed.slice(0, 6).join('\n')}`);
    else if (typeof showToast === 'function') showToast(`✅ 已把 ${moved} 场演出移动到「${meta.label || targetCategory}」`);
  } finally {
    AppState.adminBatchSaving = false;
    updateAdminBatchBar();
  }
}
window.batchMoveAdminShowCategory = batchMoveAdminShowCategory;

function adminBatchEditorRows() {
  if (!Array.isArray(AppState.adminBatchEditorRows)) AppState.adminBatchEditorRows = [];
  return AppState.adminBatchEditorRows;
}

function admEditEsc(v) {
  return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function adminBatchParseEditorModel(row, kind, id) {
  const title = String(row.title || '');
  const parsed = adminBatchParsePlatform(row.platform);
  const meta = parsed.meta || {};
  const prefix = parsed.prefix || (kind === 'archive' ? 'ARCHIVE:' : 'META:');
  const parts = title.split('|');
  let name = '';
  let artist = '';
  let city = '';
  let venue = meta.venue || '';
  let date = '';
  if (kind === 'archive') {
    artist = parts[1] || '';
    name = parts[2] || '';
    date = String(parts[3] || row.ticket_time || '').slice(0, 10);
  } else {
    artist = parts[0] || '';
    city = parts[1] || '';
    name = city;
    venue = parts[2] || venue;
    date = String(parts[3] || row.ticket_time || '').replace(' ', 'T').slice(0, 16);
  }
  const status = adminBatchStatusOfRow(row);
  const showFormat = typeof normalizeShowFormat === 'function' ? normalizeShowFormat(meta.showFormat || meta.show_format) : 'offline';
  const note = meta.reschedule_note || meta.rescheduleNote || '';
  if (kind !== 'archive' && /^\d{4}-\d{2}-\d{2}$/.test(date)) date += 'T19:30';
  // 统一成编辑台生成的标题格式，避免日期只写到天时被误判成「已修改」
  const normalizedTitle = kind === 'archive'
    ? `ARCHIVE|${artist}|${name}|${date.slice(0, 10)}`
    : `${artist}|${city}|${venue}|${date.replace('T', ' ')}|${parts[4] || ''}`;
  return {
    kind,
    id,
    prefix,
    meta,
    poster: meta.posterUrl || meta.poster_url || '',
    raw: { title: normalizedTitle, ticket_time: row.ticket_time || '', slot: parts[4] || '' },
    original: { name, artist, date, city, venue, status, note, showFormat, title: normalizedTitle, ticket_time: row.ticket_time || '' },
    fields: { name, artist, date, city, venue, status, note, showFormat }
  };
}

function adminBatchEditorBuildPatch(m) {
  const f = m.fields;
  const name = String(f.name || '').trim();
  const artist = String(f.artist || '').trim();
  const city = String(f.city || '').trim();
  const venue = String(f.venue || '').trim();
  const date = String(f.date || '');
  const note = String(f.note || '').trim();
  const status = f.status || 'scheduled';
  if (!name) return { error: '演出名称不能为空' };
  if (!artist) return { error: '艺人标签不能为空' };
  if (!date) return { error: '日期时间不能为空' };

  let title = m.raw.title;
  let ticket_time = null;
  let platform = null;
  if (m.kind === 'archive') {
    title = `ARCHIVE|${artist}|${name}|${date.slice(0, 10)}`;
  } else {
    title = `${artist}|${city || name}|${venue || ''}|${date.replace('T', ' ')}|${m.raw.slot}`;
    if (date !== m.original.date) {
      ticket_time = date.replace('T', ' ');
      if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(date)) ticket_time += ':00';
    }
  }
  const statusChanged = status !== m.original.status;
  const noteChanged = note !== m.original.note;
  const showFormat = typeof normalizeShowFormat === 'function' ? normalizeShowFormat(f.showFormat) : 'offline';
  const formatChanged = showFormat !== m.original.showFormat;
  // 往期档案的场馆只存在于 meta，标题里没有；允许清空（写成空串即不展示场馆）
  const archiveVenueChanged = m.kind === 'archive' && venue !== String(m.original.venue || '').trim();
  if (statusChanged || noteChanged || formatChanged || archiveVenueChanged) {
    const meta = { ...m.meta, status, reschedule_note: note };
    if (formatChanged) meta.showFormat = showFormat;
    if (archiveVenueChanged) meta.venue = venue;
    platform = `${m.prefix || 'META:'}${JSON.stringify(meta)}`;
  }
  const patch = {};
  if (title !== m.raw.title) patch.title = title;
  if (ticket_time) patch.ticket_time = ticket_time;
  if (statusChanged) patch.status = status;
  if (platform) patch.platform = platform;
  return { patch, title };
}

function adminBatchEditorRowHtml(m, idx) {
  const f = m.fields;
  const artistOptions = ['ONER', '岳岳', '木子洋', '灵超', '坤音娱乐'];
  const statusOptions = [['scheduled', '✅ 正常举行'], ['postponed', '⏳ 已延期'], ['rescheduled', '🔄 已改期'], ['canceled', '🚫 已取消']];
  const isArchive = m.kind === 'archive';
  return `<div class="adm-batch-edit-row rounded-xl border border-slate-200 bg-white p-2.5" data-batch-row="${idx}">
    <div class="flex gap-2.5 items-start">
      <div class="w-14 h-14 shrink-0 rounded-lg overflow-hidden bg-slate-100 border border-slate-200 flex items-center justify-center text-[10px] text-slate-400">
        ${m.poster ? `<img src="${admEditEsc(m.poster)}" alt="" loading="lazy" referrerpolicy="no-referrer" class="w-full h-full object-cover" />` : '无海报'}
      </div>
      <div class="flex-1 min-w-0 grid grid-cols-2 lg:grid-cols-4 gap-2 text-[11px]">
        <label class="min-w-0"><span class="block text-slate-500 mb-0.5">演出名称</span>
          <input data-field="name" value="${admEditEsc(f.name)}" oninput="handleAdminBatchEditorInput(this)" class="w-full px-2 py-1.5 rounded-lg border border-slate-300 bg-white" /></label>
        <label class="min-w-0"><span class="block text-slate-500 mb-0.5">艺人标签</span>
          <select data-field="artist" onchange="handleAdminBatchEditorInput(this)" class="select-clean w-full">
            ${artistOptions.includes(f.artist) ? '' : `<option value="${admEditEsc(f.artist)}" selected>${admEditEsc(f.artist || '未设置')}</option>`}
            ${artistOptions.map(a => `<option value="${a}" ${a === f.artist ? 'selected' : ''}>${a}</option>`).join('')}
          </select></label>
        <label class="min-w-0"><span class="block text-slate-500 mb-0.5">日期时间</span>
          <input data-field="date" type="${isArchive ? 'date' : 'datetime-local'}" value="${admEditEsc(isArchive ? String(f.date).slice(0, 10) : f.date)}" oninput="handleAdminBatchEditorInput(this)" class="w-full px-2 py-1.5 rounded-lg border border-slate-300 bg-white" /></label>
        <label class="min-w-0"><span class="block text-slate-500 mb-0.5">演出状态</span>
          <select data-field="status" onchange="handleAdminBatchEditorInput(this)" class="select-clean w-full">
            ${statusOptions.map(([v, label]) => `<option value="${v}" ${v === f.status ? 'selected' : ''}>${label}</option>`).join('')}
          </select></label>
        <label class="min-w-0"><span class="block text-slate-500 mb-0.5">票务形式</span>
          <select data-field="showFormat" onchange="handleAdminBatchEditorInput(this)" class="select-clean w-full">
            ${[['offline', '🏟️ 线下公开'], ['online', '🌐 线上活动'], ['private', '🔒 非公开售票']].map(([v, label]) => `<option value="${v}" ${v === (f.showFormat || 'offline') ? 'selected' : ''}>${label}</option>`).join('')}
          </select></label>
        <label class="min-w-0"><span class="block text-slate-500 mb-0.5">城市</span>
          <input data-field="city" value="${admEditEsc(f.city)}" ${isArchive ? 'disabled' : ''} oninput="handleAdminBatchEditorInput(this)" class="w-full px-2 py-1.5 rounded-lg border border-slate-300 bg-white disabled:bg-slate-100 disabled:text-slate-400" /></label>
        <label class="min-w-0"><span class="block text-slate-500 mb-0.5">场馆名称</span>
          <input data-field="venue" value="${admEditEsc(f.venue)}" oninput="handleAdminBatchEditorInput(this)" placeholder="可留空（线上 / 场馆未公布）" class="w-full px-2 py-1.5 rounded-lg border border-slate-300 bg-white" /></label>
        <label class="min-w-0 lg:col-span-2"><span class="block text-slate-500 mb-0.5">状态备注</span>
          <input data-field="note" value="${admEditEsc(f.note)}" placeholder="如：原定 2026-05-01，因故取消 / 后改期举办" oninput="handleAdminBatchEditorInput(this)" class="w-full px-2 py-1.5 rounded-lg border border-slate-300 bg-white" /></label>
      </div>
      <span class="adm-batch-edit-dirty hidden shrink-0 px-1.5 py-0.5 rounded bg-amber-100 text-amber-700 text-[10px] font-semibold">已修改</span>
    </div>
  </div>`;
}

function renderAdminBatchEditor() {
  const body = document.getElementById('admin-batch-editor-body');
  const hint = document.getElementById('admin-batch-editor-hint');
  const rows = adminBatchEditorRows();
  if (hint) hint.textContent = `共 ${rows.length} 场 · 仅提交实际改动过的场次`;
  if (body) body.innerHTML = rows.map((m, i) => adminBatchEditorRowHtml(m, i)).join('');
}

function handleAdminBatchEditorInput(el) {
  if (!el) return;
  const rowEl = el.closest('[data-batch-row]');
  if (!rowEl) return;
  const idx = Number(rowEl.dataset.batchRow);
  const m = adminBatchEditorRows()[idx];
  if (!m) return;
  rowEl.querySelectorAll('[data-field]').forEach(inp => { m.fields[inp.dataset.field] = inp.value; });
  // 演出名称与城市在近期演出里是同一个字段，双向同步避免两处写错
  if (m.kind !== 'archive' && (el.dataset.field === 'name' || el.dataset.field === 'city')) {
    const v = el.value;
    m.fields.name = v;
    m.fields.city = v;
    const other = rowEl.querySelector(`[data-field="${el.dataset.field === 'name' ? 'city' : 'name'}"]`);
    if (other) other.value = v;
  }
  const built = adminBatchEditorBuildPatch(m);
  const dirty = Boolean(built.patch && Object.keys(built.patch).length);
  rowEl.classList.toggle('is-dirty', dirty);
  const badge = rowEl.querySelector('.adm-batch-edit-dirty');
  if (badge) badge.classList.toggle('hidden', !dirty);
}

async function openAdminBatchEditor() {
  if (typeof canEditContent === 'function' && !canEditContent()) return alert('管理员权限已失效，请重新解锁。');
  const selected = Array.from(adminBatchSelection().values());
  if (!selected.length) return alert('请先勾选要修改的演出。');
  const modal = document.getElementById('admin-batch-editor');
  const body = document.getElementById('admin-batch-editor-body');
  const progress = document.getElementById('admin-batch-editor-progress');
  if (progress) progress.textContent = '';
  AppState.adminBatchEditorRows = [];
  if (modal) modal.classList.remove('hidden');
  if (body) body.innerHTML = `<div class="p-6 text-center text-xs text-slate-500">正在读取 ${selected.length} 场演出…</div>`;
  try {
    const rows = [];
    for (let i = 0; i < selected.length; i++) {
      const { kind, id } = selected[i];
      if (body) body.innerHTML = `<div class="p-6 text-center text-xs text-slate-500">正在读取第 ${i + 1} / ${selected.length} 场…</div>`;
      try {
        const row = await fetchAdminBatchShowRow(id);
        if (row) rows.push(adminBatchParseEditorModel(row, kind, id));
      } catch (err) {
        rows.push({ kind, id, error: err && err.message ? err.message : '读取失败' });
      }
    }
    const okRows = rows.filter(r => !r.error);
    AppState.adminBatchEditorRows = okRows;
    renderAdminBatchEditor();
    const failed = rows.length - okRows.length;
    if (failed && progress) progress.textContent = `有 ${failed} 场读取失败，已跳过`;
  } catch (err) {
    if (body) body.innerHTML = `<div class="p-6 text-center text-xs text-rose-600">读取失败：${admEditEsc(err && err.message ? err.message : '未知错误')}</div>`;
  }
}

function closeAdminBatchEditor() {
  const modal = document.getElementById('admin-batch-editor');
  if (modal) modal.classList.add('hidden');
  AppState.adminBatchEditorRows = [];
}

async function saveAdminBatchEditor() {
  if (AppState.adminBatchSaving) return;
  if (typeof canEditContent === 'function' && !canEditContent()) return alert('管理员权限已失效，请重新解锁。');
  const rows = adminBatchEditorRows();
  if (!rows.length) return alert('没有可保存的场次。');
  const dirty = [];
  for (const m of rows) {
    const built = adminBatchEditorBuildPatch(m);
    if (built.error) return alert(`「${m.fields.name || m.id}」：${built.error}`);
    if (built.patch && Object.keys(built.patch).length) dirty.push({ m, patch: built.patch });
  }
  if (!dirty.length) return alert('没有任何改动，无需保存。');

  AppState.adminBatchSaving = true;
  const btn = document.getElementById('admin-batch-editor-save');
  const progress = document.getElementById('admin-batch-editor-progress');
  if (btn) btn.disabled = true;
  let saved = 0;
  const failed = [];
  try {
    for (let i = 0; i < dirty.length; i++) {
      const { m, patch } = dirty[i];
      if (progress) progress.textContent = `正在保存第 ${i + 1} / ${dirty.length} 场…`;
      try {
        await adminApi('updateTicket', patch, m.id);
        if (typeof applyAdminShowRowPatch === 'function') applyAdminShowRowPatch(m.id, patch);
        saved += 1;
      } catch (err) {
        failed.push(`#${m.id}：${err && err.message ? err.message : '保存失败'}`);
      }
    }
    if (progress) progress.textContent = `完成：保存 ${saved} 场${failed.length ? `，失败 ${failed.length} 场` : ''}`;
    adminBatchSelection().clear();
    syncAdminBatchDom();
    closeAdminBatchEditor();
    if (typeof renderShowViewsPreservingScroll === 'function') renderShowViewsPreservingScroll();
    if (failed.length) alert(`批量保存完成：成功 ${saved} 场，失败 ${failed.length} 场。\n\n${failed.slice(0, 6).join('\n')}`);
    else if (typeof showToast === 'function') showToast(`✅ 已保存 ${saved} 场`);
  } finally {
    AppState.adminBatchSaving = false;
    if (btn) btn.disabled = false;
    updateAdminBatchBar();
  }
}

async function confirmAdminBatchDelete() {
  if (!isAdminBatchMode()) return;
  if (typeof canEditContent === 'function' && !canEditContent()) return alert('管理员权限已失效，请重新解锁。');
  if (AppState.adminBatchSaving) return;
  const selected = Array.from(adminBatchSelection().values());
  if (!selected.length) return alert('请先勾选要删除的演出。');
  if (!await confirmModal(`⚠️ 确认删除选中的 ${selected.length} 场演出？删除后无法恢复。`, { okText: "删除", danger: true })) return;

  AppState.adminBatchSaving = true;
  updateAdminBatchBar();
  let deleted = 0;
  const failed = [];
  const total = selected.length;
  try {
    for (let i = 0; i < selected.length; i++) {
      const { id, kind } = selected[i];
      const source = kind === 'archive' ? AppState.cloudArchives : AppState.cloudTickets;
      const item = source.find(x => String(x.cloudId != null ? x.cloudId : x.id) === String(id))
        || (Array.isArray(AppState.shows) ? AppState.shows.find(x => String(x.cloudId != null ? x.cloudId : x.id) === String(id)) : null);
      adminBatchSetProgress(`正在删除第 ${i + 1} / ${total} 场…`);

      if (!isCloudTicketId(id)) {
        if (typeof removeTourRecordLocally === 'function') removeTourRecordLocally(adminDeleteMatch(kind, id, item));
        else if (typeof rememberDeletedTourId === 'function') rememberDeletedTourId(id);
        deleted += 1;
        continue;
      }

      try {
        await adminApi('deleteTicket', {}, id);
        if (typeof rememberDeletedTourId === 'function') rememberDeletedTourId(id);
        if (typeof removeTourRecordLocally === 'function') removeTourRecordLocally(adminDeleteMatch(kind, id, item));
        else if (typeof removeAdminShowRowLocal === 'function') removeAdminShowRowLocal(id);
        deleted += 1;
      } catch (err) {
        const message = err && err.message ? err.message : '删除失败';
        if (isAdminDeleteNotFoundError(message)) {
          if (typeof removeTourRecordLocally === 'function') removeTourRecordLocally(adminDeleteMatch(kind, id, item));
          else if (typeof rememberDeletedTourId === 'function') rememberDeletedTourId(id);
          deleted += 1;
        } else {
          failed.push(`#${id}：${message}`);
        }
      }
    }
    adminBatchSetProgress(`完成：删除 ${deleted} 场${failed.length ? `，失败 ${failed.length} 场` : ''}`);
    adminBatchSelection().clear();
    syncAdminBatchDom();
    await refreshAfterAdminBatch();
    if (failed.length) alert(`批量删除完成：删除 ${deleted} 场，失败 ${failed.length} 场。\n\n${failed.slice(0, 6).join('\n')}`);
    else if (typeof showToast === 'function') showToast(`✅ 已删除 ${deleted} 场演出`);
  } finally {
    AppState.adminBatchSaving = false;
    updateAdminBatchBar();
  }
}

window.toggleAdminBatchMode = toggleAdminBatchMode;
window.handleAdminBatchCheckbox = handleAdminBatchCheckbox;
window.selectAllAdminBatch = selectAllAdminBatch;
window.clearAdminBatchSelection = clearAdminBatchSelection;
window.openAdminBatchEditor = openAdminBatchEditor;
window.closeAdminBatchEditor = closeAdminBatchEditor;
window.handleAdminBatchEditorInput = handleAdminBatchEditorInput;
window.saveAdminBatchEditor = saveAdminBatchEditor;
window.confirmAdminBatchDelete = confirmAdminBatchDelete;

// ================= 📈 站点访问统计（仅管理员可见） =================
let adminVisitStatsAt = 0;
let adminVisitStatsBusy = false;

function renderAdminVisitStats(data) {
  const box = document.getElementById('admin-visit-stats');
  if (!box) return;
  if (!data || data.configured === false) {
    box.innerHTML = '未配置统计密钥：在 Cloudflare Pages 环境变量里添加 <code>CF_ANALYTICS_TOKEN</code> 与 <code>CF_ACCOUNT_ID</code> 后即可显示。';
    return;
  }
  if (data.error) {
    box.textContent = `读取失败：${data.error}`;
    return;
  }
  const n = (v) => Number(v || 0).toLocaleString('zh-CN');
  const bars30 = (rows) => {
    if (!Array.isArray(rows) || !rows.length) return '';
    const max = Math.max(1, ...rows.map(r => Number(r.pv) || 0));
    return '<div class="mt-1.5 flex items-end gap-[2px] h-8 rounded-md bg-slate-100/70 px-1 py-1">'
      + rows.map(r => {
        const v = Number(r.pv) || 0;
        const h = Math.max(2, Math.round((v / max) * 100));
        const d = String(r.date || '').slice(5);
        return `<i class="flex-1 rounded-sm bg-slate-400/70" style="height:${h}%" title="${d}：${n(v)} 次浏览"></i>`;
      }).join('')
      + '</div>';
  };
  const list = (rows, key, empty) => {
    if (!Array.isArray(rows) || !rows.length) return `<div class="text-slate-400 mt-1">${empty}</div>`;
    const max = Math.max(1, ...rows.map(r => Number(r.pv) || 0));
    return '<div class="mt-1 space-y-1">' + rows.map(r => {
      const label = key === 'host' ? (r.host || '直接访问') : (r.name || '未知');
      const w = Math.max(3, Math.round((Number(r.pv) || 0) / max * 100));
      return `<div class="flex items-center gap-2 text-xs">
        <span class="w-32 truncate text-slate-600" title="${label}">${label}</span>
        <span class="flex-1 h-1.5 rounded bg-slate-200/70 overflow-hidden"><i class="block h-full bg-slate-500/70" style="width:${w}%"></i></span>
        <span class="w-14 text-right text-slate-500">${n(r.pv)}</span>
      </div>`;
    }).join('') + '</div>';
  };
  box.innerHTML = `今日 <b class="text-slate-800">${n(data.todayPv)}</b> 次浏览 · <b class="text-slate-800">${n(data.todayUv)}</b> 位访客<br>`
    + `近 7 日 <b class="text-slate-800">${n(data.weekPv)}</b> 次浏览 · <b class="text-slate-800">${n(data.weekUv)}</b> 位访客<br>`
    + `近 30 日 <b class="text-slate-800">${n(data.monthPv)}</b> 次浏览 · <b class="text-slate-800">${n(data.monthUv)}</b> 位访客`
    + bars30(data.monthly)
    + `<div class="mt-3 text-xs font-medium text-slate-500">近 7 日来源</div>`
    + list(data.referrers, 'host', '暂无外部来源（以直接访问为主）')
    + `<div class="mt-3 text-xs font-medium text-slate-500">近 7 日地区</div>`
    + list(data.countries, 'name', '暂无地区数据');
}

async function loadAdminVisitStats(force) {
  const box = document.getElementById('admin-visit-stats');
  if (!box) return;
  const now = Date.now();
  if (!force && adminVisitStatsAt && now - adminVisitStatsAt < 5 * 60 * 1000) return;
  if (adminVisitStatsBusy) return;
  adminVisitStatsBusy = true;
  box.textContent = '正在读取 Cloudflare 统计…';
  try {
    const data = await adminApi('visitStats', {});
    adminVisitStatsAt = Date.now();
    renderAdminVisitStats(data);
  } catch (e) {
    box.textContent = `读取失败：${e && e.message ? e.message : '未知错误'}`;
  } finally {
    adminVisitStatsBusy = false;
  }
}

// 统一调用服务端写接口（functions/api/admin.js），由服务端校验授权邮箱或管理员密码令牌。
function isCloudTicketId(value) {
  const s = String(value == null ? '' : value).trim();
  if (!s) return false;
  if (/^\d+$/.test(s)) return true;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
}

function isAdminDeleteNotFoundError(message) {
  return /not found|未找到|不存在|0\s*行|no rows/i.test(String(message || ''));
}

function adminDeleteMatch(kind, id, item) {
  const isArchive = kind === 'archive';
  return {
    id,
    kind,
    title: isArchive ? (item?.title || '') : (item?.city || item?.title || ''),
    date: isArchive ? (item?.showDate || '') : (item?.show_date || '')
  };
}

// 写入 Supabase 前统一清洗：空日期 / 可选字符串一律转 null，避免 PostgreSQL 类型转换 400
function normalizeTicketWritePayload(payload) {
  const out = { ...(payload && typeof payload === 'object' ? payload : {}) };
  ['title', 'ticket_time', 'platform', 'url', 'status'].forEach(key => {
    if (typeof out[key] === 'string') out[key] = out[key].trim();
  });
  // 标题错字自动纠正：新建 / 保存时「极致声色」一律写成「极尽声色」，站次简称补全巡演全名
  if (typeof out.title === 'string' && out.title && typeof normalizeShowRowTitleText === 'function') {
    out.title = normalizeShowRowTitleText(out.title);
  }
  // 平台字段里的 meta（theme / city / title）同样纠错，避免专题页按错字拆成两个系列
  if (typeof out.platform === 'string' && out.platform && typeof fixShowTitleTypos === 'function') {
    const prefixMatch = out.platform.match(/^(ARCHIVE:|META:)/);
    const prefix = prefixMatch ? prefixMatch[1] : '';
    const jsonText = prefix ? out.platform.slice(prefix.length) : out.platform;
    try {
      const meta = JSON.parse(jsonText);
      if (meta && typeof meta === 'object') {
        const themeFn = typeof normalizeTourSeriesTheme === 'function' ? normalizeTourSeriesTheme : fixShowTitleTypos;
        const titleFn = typeof normalizeTourSeriesTitle === 'function' ? normalizeTourSeriesTitle : fixShowTitleTypos;
        if (typeof meta.theme === 'string' && meta.theme) meta.theme = themeFn(meta.theme);
        if (typeof meta.city === 'string' && meta.city) meta.city = titleFn(meta.city);
        if (typeof meta.series_name === 'string' && meta.series_name) meta.series_name = themeFn(meta.series_name);
        out.platform = `${prefix}${JSON.stringify(meta)}`;
      }
    } catch (e) { /* 非 JSON 平台字段保持原样 */ }
  }
  ['ticket_time', 'url'].forEach(key => {
    if (out[key] === '') out[key] = null;
  });
  if (out.status === '') out.status = 'scheduled';
  Object.keys(out).forEach(key => {
    if (out[key] === undefined) delete out[key];
  });
  return out;
}

// 解析 Supabase / PostgREST 的 400 明细，优先展示 message + details + hint + code
function extractAdminApiErrorMessage(data, status) {
  const base = data && data.error ? String(data.error) : `HTTP ${status}`;
  const rawDetail = data && data.detail != null ? String(data.detail) : '';
  let detail = null;
  if (rawDetail) {
    try { detail = JSON.parse(rawDetail); } catch (e) { detail = null; }
  }
  const parts = [];
  if (base) parts.push(base);
  if (data && data.message) parts.push(String(data.message));
  if (detail && typeof detail === 'object') {
    if (detail.message) parts.push(detail.message);
    if (detail.details) parts.push(detail.details);
    if (detail.hint) parts.push(`hint: ${detail.hint}`);
    if (detail.code) parts.push(`code: ${detail.code}`);
  } else if (rawDetail) {
    parts.push(rawDetail.slice(0, 300));
  }
  return parts.filter(Boolean).join(' · ') || '未知错误';
}

async function adminApi(action, payload = {}, id) {
  const headers = getAdminRequestHeaders();
  if (!headers.Authorization && !headers['X-Admin-Token']) {
    throw new Error('请先通过授权邮箱登录或管理员密码解锁');
  }
  let safeId = id;
  if (action === 'updateTicket') {
    safeId = String(id == null ? '' : id).trim();
    if (!isCloudTicketId(safeId)) {
      throw new Error(`该场次缺少云端真实 ID（${safeId || '空'}），已阻止更新以避免 Supabase 400。请点击页脚「刷新同步」后重试。`);
    }
  }
  const safePayload = (action === 'createTicket' || action === 'updateTicket')
    ? normalizeTicketWritePayload(payload)
    : payload;
  const res = await fetch('/api/admin', {
    method: 'POST',
    headers,
    body: JSON.stringify({ action, payload: safePayload, id: safeId })
  });
  let data = null;
  try { data = await res.json(); } catch (e) { data = null; }
  if (res.status === 401 || res.status === 403) {
    if (headers['X-Admin-Token']) {
      clearAdminToken();
      syncAuthState();
      // 仅当服务端明确拒绝已保存的本机口令时清除缓存并重新弹出密码框。
      if (typeof openAdminUnlockModal === 'function') setTimeout(openAdminUnlockModal, 0);
    }
    throw new Error(extractAdminApiErrorMessage(data, res.status) || '编辑权限已失效，请重新验证');
  }
  if (!res.ok || !data || !data.ok) {
    throw new Error(extractAdminApiErrorMessage(data, res.status));
  }
  return data.data;
}


// ================= 🚚 保存前把内嵌 Base64 图片转成云存储链接 =================
// 目标：数据库里不再堆 base64 海报，列表接口只返回短链接，月度出站流量显著下降。
async function uploadInlineMediaIfNeeded(value, tag) {
  const text = String(value || '');
  if (!/^data:image\//i.test(text)) return text;
  try {
    const data = await adminApi('uploadTicketMedia', { dataUrl: text, name: tag || 'image' });
    const url = data && data.url ? String(data.url) : '';
    if (!url) throw new Error('云存储未返回图片地址');
    return url;
  } catch (e) {
    throw new Error(`图片转存云存储失败，已中止保存：${e && e.message ? e.message : '未知错误'}`);
  }
}


// 生成 480px 列表缩略图（WebP，回退 JPEG），只影响列表显示，灯箱仍用原图
const POSTER_THUMB_WIDTH = 400;
const POSTER_THUMB_QUALITY = 0.65;
const POSTER_THUMB_TAG = 't2';

// 取图走 fetch（能拿到真实 HTTP 状态码，好排查），再用 createImageBitmap 缩放
async function fetchPosterBitmap(src) {
  const res = await fetch(src, { mode: 'cors', credentials: 'omit', cache: 'default' });
  if (!res.ok) throw new Error(`取图 HTTP ${res.status}`);
  const blob = await res.blob();
  if (!/^image\//i.test(blob.type || '')) throw new Error(`响应不是图片（${blob.type || 'unknown'}）`);
  const ratio = 1;
  try {
    const bmp = await createImageBitmap(blob, { resizeWidth: POSTER_THUMB_WIDTH, resizeQuality: 'high' });
    return bmp;
  } catch (e) {
    const bmp = await createImageBitmap(blob);
    return bmp;
  }
}

// <img crossorigin> 兜底：fetch 被拦截（如旧 Service Worker 命中 opaque 缓存）时仍能出图
function loadPosterImageFallback(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('图片解码失败'));
    img.src = src;
  });
}

async function buildPosterThumbDataUrl(src) {
  let bmp;
  try {
    bmp = await fetchPosterBitmap(src);
  } catch (e) {
    bmp = await loadPosterImageFallback(src);
  }
  const w = bmp.width || 1;
  const h = bmp.height || 1;
  const ratio = w > POSTER_THUMB_WIDTH ? POSTER_THUMB_WIDTH / w : 1;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w * ratio));
  canvas.height = Math.max(1, Math.round(h * ratio));
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  let out = '';
  try { out = canvas.toDataURL('image/webp', POSTER_THUMB_QUALITY); } catch (e) { out = ''; }
  if (!/^data:image\/webp/i.test(out)) out = canvas.toDataURL('image/jpeg', 0.82);
  return out;
}

// 生成并上传缩略图，返回云存储 URL（失败返回空串，不影响主流程）
const posterThumbErrors = [];
function notePosterThumbError(message) {
  const text = String(message || '').slice(0, 160);
  if (text && posterThumbErrors.length < 6) posterThumbErrors.push(text);
}

async function buildAndUploadPosterThumb(src) {
  const source = String(src || '').trim();
  if (!/^https?:\/\//i.test(source)) return '';
  try {
    const dataUrl = await buildPosterThumbDataUrl(source);
    if (!dataUrl) throw new Error('缩略图编码为空');
    const data = await adminApi('uploadTicketMedia', { dataUrl, name: POSTER_THUMB_TAG });
    const url = (data && data.url) ? String(data.url) : '';
    if (!url) throw new Error('上传未返回链接');
    return url;
  } catch (e) {
    console.warn('缩略图生成失败', source.slice(-40), e);
    notePosterThumbError((e && e.message) || '未知错误');
    return '';
  }
}

async function uploadScheduleImgsIfNeeded(imgs, tag) {
  const list = Array.isArray(imgs) ? imgs : [];
  const out = [];
  for (let i = 0; i < list.length; i++) {
    out.push(await uploadInlineMediaIfNeeded(list[i], `${tag || 'schedule'}-${i}`));
  }
  return out;
}

async function relocateInlineMediaBeforeSave(fields) {
  const out = { ...fields };
  const jobs = [
    ['posterUrl', 'poster'],
    ['seatUrl', 'seat'],
    ['originalPosterUrl', 'original'],
  ];
  for (const [key, tag] of jobs) {
    if (!out[key]) continue;
    out[key] = await uploadInlineMediaIfNeeded(out[key], tag);
  }
  return out;
}

// ================= Gemini API Key 本地配置 =================
// 密钥仅保存在本机 localStorage，绝不上传云端
function configGeminiKey() {
  const current = (localStorage.getItem(GEMINI_KEY_STORAGE) || '').trim();
  const masked = current ? `${current.slice(0, 6)}••••${current.slice(-4)}` : '';
  const input = prompt(
    `输入 Gemini API Key（留空并确定可清除）${masked ? `\n当前：${masked}` : ''}`,
    ''
  );
  if (input === null) return;
  const val = input.trim();
  if (!val) {
    localStorage.removeItem(GEMINI_KEY_STORAGE);
    if (typeof updateAiKeyStatusUI === 'function') updateAiKeyStatusUI();
    showToast('已清除本地 AI 密钥');
    return;
  }
  localStorage.setItem(GEMINI_KEY_STORAGE, val);
  if (typeof updateAiKeyStatusUI === 'function') updateAiKeyStatusUI();
  showToast('密钥已保存到本机浏览器，仅用于本地海报识别');
}

// ================= ⚡ 一键瘦身历史大图（海报 / 座位图 → WebP） =================
function estimateDataUrlBytes(dataUrl) {
  const str = String(dataUrl || '');
  const idx = str.indexOf(',');
  if (idx < 0) return 0;
  return Math.round((str.length - idx - 1) * 0.75);
}

function loadImageElement(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('图片解码失败'));
    img.src = src;
  });
}

// ================= 🗜️ 压缩云端历史大图（仅处理超大 Base64 海报） =================
const CLOUD_POSTER_SHRINK_SRC_LIMIT = 90000;
const CLOUD_POSTER_SHRINK_FIELD_KEYS = ['posterUrl', 'poster_url', 'poster', 'cover', 'cover_url', 'image'];

function parseCloudShowPlatform(raw) {
  const text = String(raw || '');
  if (text.startsWith('ARCHIVE:')) return { prefix: 'ARCHIVE:', jsonText: text.slice(8) };
  if (text.startsWith('META:')) return { prefix: 'META:', jsonText: text.slice(5) };
  return { prefix: '', jsonText: text };
}

function pickOversizedPosterTarget(meta, row) {
  const columnSrc = row && typeof row.poster_url === 'string' ? row.poster_url : '';
  if (/^data:image\//i.test(columnSrc) && columnSrc.length > CLOUD_POSTER_SHRINK_SRC_LIMIT) {
    return { field: 'poster_url', src: columnSrc, column: true };
  }
  for (const field of CLOUD_POSTER_SHRINK_FIELD_KEYS) {
    const src = meta && typeof meta[field] === 'string' ? meta[field] : '';
    if (/^data:image\//i.test(src) && src.length > CLOUD_POSTER_SHRINK_SRC_LIMIT) {
      return { field, src, column: false };
    }
  }
  return null;
}

async function fetchCloudShowRowsForPosterShrink() {
  const baseSelect = 'id,title,ticket_time,platform,url';
  const withPosterColumn = `${baseSelect},poster_url`;
  let res = await fetch(`${SUPABASE_URL}/rest/v1/tickets?select=${encodeURIComponent(withPosterColumn)}&order=id.desc&limit=300`, {
    headers: SB_HEADERS,
    cache: 'no-store'
  });
  if (!res.ok) {
    res = await fetch(`${SUPABASE_URL}/rest/v1/tickets?select=${encodeURIComponent(baseSelect)}&order=id.desc&limit=300`, {
      headers: SB_HEADERS,
      cache: 'no-store'
    });
  }
  if (!res.ok) throw new Error(`读取云端场次失败 HTTP ${res.status}`);
  const rows = await res.json();
  return Array.isArray(rows) ? rows : [];
}

async function compressPosterDataUrlToJpeg(src, maxWidth = 640, quality = 0.72, maxBytes = 60 * 1024) {
  const img = await loadImageElement(src);
  const ratio = img.width > maxWidth ? maxWidth / img.width : 1;
  let canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(img.width * ratio));
  canvas.height = Math.max(1, Math.round((img.height || img.width) * ratio));
  let ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

  const encode = q => {
    try { return canvas.toDataURL('image/jpeg', q); } catch (e) { return ''; }
  };
  let q = quality;
  let out = encode(q);
  let guard = 0;
  while (out && estimateDataUrlBytes(out) > maxBytes && q > 0.38 && guard < 8) {
    q = Math.max(0.38, q - 0.06);
    out = encode(q);
    guard += 1;
  }
  guard = 0;
  while (out && estimateDataUrlBytes(out) > maxBytes && canvas.width > 240 && guard < 6) {
    const shrink = document.createElement('canvas');
    shrink.width = Math.max(1, Math.round(canvas.width * 0.82));
    shrink.height = Math.max(1, Math.round(canvas.height * 0.82));
    const sctx = shrink.getContext('2d');
    sctx.fillStyle = '#ffffff';
    sctx.fillRect(0, 0, shrink.width, shrink.height);
    sctx.drawImage(canvas, 0, 0, shrink.width, shrink.height);
    canvas = shrink;
    out = encode(q);
    guard += 1;
  }
  return out;
}

async function compressLegacyCloudPosters() {
  if (!canEditContent()) {
    alert('请先通过管理员密码解锁后再使用该工具。');
    return;
  }
  const btn = document.getElementById('adm-poster-shrink-btn');
  const statusEl = document.getElementById('adm-poster-shrink-status');
  const setStatus = text => {
    if (!statusEl) return;
    statusEl.classList.remove('hidden');
    statusEl.textContent = text;
  };
  if (btn) { btn.disabled = true; btn.textContent = '⏳ 正在扫描…'; }

  try {
    const rows = await fetchCloudShowRowsForPosterShrink();
    const targets = [];
    rows.forEach(row => {
      const parsed = parseCloudShowPlatform(row.platform);
      let meta = null;
      try { meta = parsed.jsonText ? JSON.parse(parsed.jsonText) : null; } catch (e) { meta = null; }
      if (!meta || typeof meta !== 'object' || Array.isArray(meta)) return;
      const target = pickOversizedPosterTarget(meta, row);
      if (target) targets.push({ row, meta, prefix: parsed.prefix, ...target });
    });

    if (!targets.length) {
      setStatus('✅ 云端所有海报均已轻量化，无需压缩');
      alert('✅ 云端所有海报均已轻量化，无需压缩');
      return;
    }

    const totalKb = Math.round(targets.reduce((sum, item) => sum + estimateDataUrlBytes(item.src), 0) / 1024);
    if (!await confirmModal(`检测到 ${targets.length} 张历史海报超过约 65KB（合计约 ${totalKb}KB）。\n将逐张压缩到 640px / JPEG 0.72 / 约 40–60KB 后写回云端，是否继续？`, { okText: "压缩", danger: false })) return;

    let updated = 0;
    let skipped = 0;
    let failed = 0;
    for (let i = 0; i < targets.length; i++) {
      const item = targets[i];
      setStatus(`正在瘦身第 ${i + 1} / ${targets.length} 张…`);
      try {
        const next = await compressPosterDataUrlToJpeg(item.src, 640, 0.72, 60 * 1024);
        if (!next || !/^data:image\/jpeg/i.test(next) || estimateDataUrlBytes(next) >= estimateDataUrlBytes(item.src)) {
          skipped += 1;
          continue;
        }
        const payload = {};
        if (item.column) {
          payload.poster_url = next;
        } else {
          item.meta[item.field] = next;
          payload.platform = `${item.prefix}${JSON.stringify(item.meta)}`;
        }
        await adminApi('updateTicket', payload, item.row.id);
        updated += 1;
        setStatus(`正在瘦身第 ${i + 1} / ${targets.length} 张… 已更新 ${updated} 张`);
      } catch (err) {
        failed += 1;
        console.warn('云端历史海报瘦身失败', item.row && item.row.id, err);
      }
    }

    if (typeof publicDataCacheClearAll === 'function') publicDataCacheClearAll();
    try { localStorage.removeItem('onerland_lite_rows_v1'); } catch (e) { /* ignore */ }
    if (updated > 0 && typeof loadTourData === 'function') await loadTourData(true);
    const summary = `✅ 已完成 ${updated} 张历史海报瘦身，大幅降低出站流量`;
    setStatus(`${summary}${skipped ? ` · 跳过 ${skipped} 张` : ''}${failed ? ` · 失败 ${failed} 张` : ''}`);
    alert(`${summary}${skipped ? `\n跳过 ${skipped} 张` : ''}${failed ? `\n失败 ${failed} 张` : ''}`);
  } catch (e) {
    setStatus(`❌ 压缩失败：${e.message || '网络异常'}`);
    alert(`压缩失败：${e.message || '网络异常'}`);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = '🗜️ 压缩云端历史大图'; }
  }
}


// ================= 🚚 把历史海报搬出数据库，省掉每月出站流量 =================
async function migrateScheduleMediaToStorage() {
  if (!canEditContent()) {
    alert('请先通过管理员密码解锁后再使用该工具。');
    return;
  }
  if (!await confirmModal(
    '把每场演出里内嵌的时间表图 / 现场图搬到云存储。\n\n'
    + '· 图片本身不压缩，画质不变，只换成链接\n'
    + '· 点「出场时间」从 1.6MB 变成几十 KB，基本秒开\n'
    + '· 分批执行，中途可以关页面，下次从断点继续\n\n'
    + '是否开始？'
  , { okText: "开始迁移", danger: false })) return;

  const btn = document.getElementById('adm-sched-migrate-btn');
  const statusEl = document.getElementById('adm-sched-migrate-status');
  const setStatus = text => {
    if (!statusEl) return;
    statusEl.classList.remove('hidden');
    statusEl.textContent = text;
  };
  if (btn) { btn.disabled = true; btn.textContent = '⏳ 正在搬运…'; }

  let cursor = 0;
  let moved = 0;
  let scanned = 0;
  let kb = 0;
  let rounds = 0;

  try {
    while (rounds < 60) {
      rounds += 1;
      const data = await adminApi('relocateScheduleMedia', { cursor, batch: 6, rows: 8 }) || {};
      scanned += Number(data.scanned || 0);
      moved += Number(data.moved || 0);
      kb += Number(data.uploadedKb || 0);
      cursor = Number(data.nextCursor || cursor);
      setStatus(`第 ${rounds} 批：已扫描 ${scanned} 场，搬走 ${moved} 张（约 ${Math.round(kb / 1024 * 10) / 10}MB）…`);
      if (!data.remaining) break;
      if (Number(data.moved || 0) === 0 && Number(data.scanned || 0) === 0) break;
    }

    if (typeof publicDataCacheClearAll === 'function') publicDataCacheClearAll();
    if (moved > 0 && typeof loadTourData === 'function') await loadTourData(true);

    const summary = `✅ 已搬走 ${moved} 张时间表/现场图（约 ${Math.round(kb / 1024 * 10) / 10}MB），共扫描 ${scanned} 场`;
    setStatus(summary);
    alert(`${summary}\n\n现在点「出场时间」应该很快就出来了。`);
  } catch (e) {
    setStatus(`❌ 搬运中断：${e.message || '网络异常'}`);
    alert(`搬运中断：${e.message || '网络异常'}\n下次再点一次会从断点继续。`);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = '🖼 时间表搬到云存储'; }
  }
}
window.migrateScheduleMediaToStorage = migrateScheduleMediaToStorage;

async function migrateCloudTicketMediaToStorage() {
  if (!canEditContent()) {
    alert('请先通过管理员密码解锁后再使用该工具。');
    return;
  }
  if (!await confirmModal(
    '把历史场次里内嵌的 Base64 海报 / 座位图搬到 Supabase 云存储。\n\n'
    + '· 图片本身不做压缩，画质不变，只是换成链接\n'
    + '· 列表接口体积会从约 6MB 降到几百 KB，显著降低每月流量\n'
    + '· 分批执行，中途可关闭页面下次继续；已搬过的不会重复处理\n\n'
    + '是否开始？'
  , { okText: "开始迁移", danger: false })) return;

  const btn = document.getElementById('adm-media-migrate-btn');
  const statusEl = document.getElementById('adm-media-migrate-status');
  const setStatus = text => {
    if (!statusEl) return;
    statusEl.classList.remove('hidden');
    statusEl.textContent = text;
  };
  if (btn) { btn.disabled = true; btn.textContent = '⏳ 正在搬运…'; }

  let cursor = 0;
  let moved = 0;
  let scanned = 0;
  let kb = 0;
  let rounds = 0;

  try {
    while (rounds < 80) {
      rounds += 1;
      const data = await adminApi('relocateTicketMedia', { cursor, batch: 5, rows: 12 }) || {};
      scanned += Number(data.scanned || 0);
      moved += Number(data.moved || 0);
      kb += Number(data.uploadedKb || 0);
      cursor = Number(data.nextCursor || cursor);
      setStatus(`第 ${rounds} 批：已扫描 ${scanned} 条，搬走 ${moved} 张（约 ${kb}KB）…`);
      if (!data.remaining) break;
      if (Number(data.moved || 0) === 0 && Number(data.scanned || 0) === 0) break;
    }

    if (typeof publicDataCacheClearAll === 'function') publicDataCacheClearAll();
    try { localStorage.removeItem('onerland_lite_rows_v1'); } catch (e) { /* ignore */ }
    if (moved > 0 && typeof loadTourData === 'function') await loadTourData(true);

    const summary = `✅ 已搬走 ${moved} 张图片（约 ${Math.round(kb / 1024 * 10) / 10}MB），共扫描 ${scanned} 条场次`;
    setStatus(summary);
    alert(`${summary}\n\n刷新页面后，列表接口应该只剩几百 KB。`);
  } catch (e) {
    setStatus(`❌ 搬运中断：${e.message || '网络异常'}`);
    alert(`搬运中断：${e.message || '网络异常'}\n下次再点一次按钮会从断点继续。`);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = '🚚 海报搬到云存储（省流量）'; }
  }
}


// ================= 🖼 为历史海报批量生成列表小图（480px WebP） =================
async function generateCloudPosterThumbs() {
  if (!canEditContent()) {
    alert('请先通过管理员密码解锁后再使用该工具。');
    return;
  }
  if (!await confirmModal(
    '为历史场次生成 480px 的列表小图（WebP）。\n\n'
    + '· 列表里加载小图，点开看海报仍是原图，细节不受影响\n'
    + '· 首屏图片流量大约降到原来的 1/3\n'
    + '· 会下载并重新上传一遍现有海报，可能需要 1–3 分钟\n\n'
    + '是否开始？'
  , { okText: "生成小图", danger: false })) return;

  const btn = document.getElementById('adm-thumb-gen-btn');
  const statusEl = document.getElementById('adm-thumb-gen-status');
  const setStatus = text => {
    if (!statusEl) return;
    statusEl.classList.remove('hidden');
    statusEl.textContent = text;
  };
  if (btn) { btn.disabled = true; btn.textContent = '⏳ 正在生成…'; }

  let done = 0;
  let skipped = 0;
  let failed = 0;

  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/tickets?select=id,platform&order=id.desc&limit=300`, {
      headers: SB_HEADERS,
      cache: 'no-store'
    });
    if (!res.ok) throw new Error(`读取云端场次失败 HTTP ${res.status}`);
    const rows = await res.json();
    const targets = [];
    (Array.isArray(rows) ? rows : []).forEach(row => {
      const raw = String(row.platform || '');
      let prefix = '';
      if (raw.startsWith('ARCHIVE:')) prefix = 'ARCHIVE:';
      else if (raw.startsWith('META:')) prefix = 'META:';
      const body = prefix ? raw.slice(prefix.length) : raw;
      let meta = null;
      try { meta = body.trim().startsWith('{') ? JSON.parse(body) : null; } catch (e) { meta = null; }
      if (!meta || typeof meta !== 'object') return;
      const poster = String(meta.posterUrl || meta.poster_url || '').trim();
      const thumb = String(meta.posterThumb || meta.poster_thumb || '').trim();
      if (!/^https?:\/\//i.test(poster)) return;
      if (/^https?:\/\//i.test(thumb) && thumb.includes(`_${POSTER_THUMB_TAG}`)) { skipped += 1; return; }
      targets.push({ id: row.id, poster });
    });

    if (!targets.length) {
      setStatus('✅ 所有海报都已有列表小图，无需处理');
      alert('✅ 所有海报都已有列表小图，无需处理');
      return;
    }

    posterThumbErrors.length = 0;
    const failedItems = [];
    let index = 0;
    const workers = Array.from({ length: Math.min(2, targets.length) }, async () => {
      while (index < targets.length) {
        const item = targets[index++];
        setStatus(`正在生成 ${done + skipped + failed + 1} / ${targets.length}…（成功 ${done}）`);
        try {
          const thumbUrl = await buildAndUploadPosterThumb(item.poster);
          if (!thumbUrl) { failed += 1; continue; }
          await adminApi('setTicketPosterThumb', { id: item.id, thumbUrl });
          done += 1;
        } catch (e) {
          failedItems.push(item);
          console.warn('小图生成失败', item.id, e);
        }
      }
    });
    await Promise.all(workers);

    // 失败项再补一轮（多为瞬时网络/限流），仍失败才计入失败数
    if (failedItems.length) {
      setStatus(`首轮完成，正在重试 ${failedItems.length} 张…`);
      for (const item of failedItems.slice()) {
        await new Promise(r => setTimeout(r, 250));
        try {
          const thumbUrl = await buildAndUploadPosterThumb(item.poster);
          if (!thumbUrl) { failed += 1; continue; }
          await adminApi('setTicketPosterThumb', { id: item.id, thumbUrl });
          done += 1;
        } catch (e) {
          failed += 1;
        }
      }
    }

    if (typeof publicDataCacheClearAll === 'function') publicDataCacheClearAll();
    try { localStorage.removeItem('onerland_lite_rows_v1'); } catch (e) { /* ignore */ }
    if (done > 0 && typeof loadTourData === 'function') await loadTourData(true);

    const summary = `✅ 已生成 ${done} 张列表小图${skipped ? `，跳过 ${skipped} 张` : ''}${failed ? `，失败 ${failed} 张` : ''}`;
    setStatus(summary);
    const detail = posterThumbErrors.length ? `\n\n失败原因样本：\n· ${posterThumbErrors.join('\n· ')}` : '';
    alert(`${summary}${detail}\n\n刷新页面后，列表会加载小图，点开仍是原图。`);
  } catch (e) {
    setStatus(`❌ 生成中断：${e.message || '网络异常'}`);
    alert(`生成中断：${e.message || '网络异常'}\n再点一次会跳过已完成的场次。`);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = '🖼 生成列表小图（省流量）'; }
  }
}

// ================= 🗑️ 删除当前编辑的场次（仅云端记录） =================
async function deleteEditingShow() {
  const delModal = document.getElementById('hidden-admin-modal');
  const id = String(
    AppState.editingTicketId
    || (delModal && delModal.dataset ? delModal.dataset.editingId : '')
    || ''
  ).trim();
  if (!id) {
    alert('未获取到当前场次 ID，请关闭弹窗后重新点击「✏️ 编辑」再试。');
    return;
  }
  if (!canEditContent()) {
    alert('请先通过管理员密码解锁后再删除场次。');
    return;
  }
  const kind = AppState.editingKind === 'archive' ? 'archive' : 'ticket';
  const source = kind === 'archive' ? AppState.cloudArchives : AppState.cloudTickets;
  const idHit = x => x && [x.cloudId, x.id].some(v => String(v == null ? '' : v) === id);
  const item = source.find(idHit)
    || (Array.isArray(AppState.shows) ? AppState.shows.find(idHit) : null);
  const label = kind === 'archive'
    ? `${item?.title || ''} ${item?.showDate || ''}`.trim()
    : `${item?.city || ''} ${item?.show_date || ''}`.trim();
  if (!await confirmModal(`确认删除该场次${label ? `：${label}` : ''}？\n删除后不可恢复。`, { okText: "删除", danger: true })) return;

  // 非 UUID / 本地内置 / OCR 临时 ID：直接从内存、缓存和刷新合并黑名单剔除，绝不发云端 RPC 空转
  if (!isCloudTicketId(id)) {
    try {
      if (typeof removeTourRecordLocally === 'function') removeTourRecordLocally(adminDeleteMatch(kind, id, item));
      else if (typeof removeTourShowLocalById === 'function') removeTourShowLocalById(id);
      else if (typeof rememberDeletedTourId === 'function') rememberDeletedTourId(id);
      showToast('已删除本地内置或未同步草稿场次');
      resetAdminForm();
      document.getElementById('hidden-admin-modal')?.classList.add('hidden');
      if (typeof renderLoadedTourData === 'function') renderLoadedTourData();
    } catch (e) {
      if (typeof toastError === 'function') toastError(`删除失败：${e.message || '本地缓存清理失败'}`, 6000);
      else alert(`删除失败：${e.message || '本地缓存清理失败'}`);
    }
    return;
  }

  const delBtn = document.getElementById('adm-delete-btn');
  if (delBtn) { delBtn.disabled = true; delBtn.textContent = '⏳ 正在删除…'; }
  try {
    let timeoutId = null;
    const timeout = new Promise((_, reject) => {
      timeoutId = setTimeout(() => reject(new Error('请求超时，请检查网络或关联数据')), 12000);
    });
    try {
      await Promise.race([adminApi('deleteTicket', {}, id), timeout]);
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
    }
    if (typeof rememberDeletedTourId === 'function') rememberDeletedTourId(id);
    if (typeof removeTourRecordLocally === 'function') removeTourRecordLocally(adminDeleteMatch(kind, id, item));
    else if (typeof removeAdminShowRowLocal === 'function') removeAdminShowRowLocal(id);
    showToast('已从云端删除该场次');
    resetAdminForm();
    document.getElementById('hidden-admin-modal')?.classList.add('hidden');
    await loadTourData(true);
  } catch (e) {
    let message = e && e.message ? e.message : '请求超时，请检查网络或关联数据';
    if (isAdminDeleteNotFoundError(message)) {
      if (typeof removeTourRecordLocally === 'function') removeTourRecordLocally(adminDeleteMatch(kind, id, item));
      else if (typeof removeAdminShowRowLocal === 'function') removeAdminShowRowLocal(id);
      showToast('云端已无该场次，已清理本地缓存');
      resetAdminForm();
      document.getElementById('hidden-admin-modal')?.classList.add('hidden');
      await loadTourData(true);
      return;
    }
    if (/23503|foreign key|violates foreign key/i.test(message)) {
      message += '（该场次存在关联票根、找搭子或场馆评价记录，请先清理关联数据）';
    }
    if (typeof toastError === 'function') toastError(`删除失败：${message}`, 7000);
    else alert(`删除失败：${message}`);
  } finally {
    if (delBtn) { delBtn.disabled = false; delBtn.textContent = '🗑️ 删除该场次'; }
  }
}


// ================= 全站统一【✏️ 编辑】点击委托 =================
// 覆盖顶部大卡片、扁平档案长条、音乐节/巡演合集、管理台待办等所有模板，
// 兼容 data-edit-show / data-show-id / data-id 以及 onclick 内联调用缺失的情况。
function bindGlobalEditDelegation() {
  if (window.__editDelegationBound) return;
  window.__editDelegationBound = true;
  document.addEventListener('click', event => {
    const btn = event.target && event.target.closest
      ? event.target.closest('[data-edit-show], [data-show-id], [data-edit-id], [data-edit-kind]')
      : null;
    if (!btn) return;
    event.preventDefault();
    event.stopPropagation();
    const id = btn.dataset.editShow != null ? btn.dataset.editShow
      : (btn.dataset.showId != null ? btn.dataset.showId : (btn.dataset.editId != null ? btn.dataset.editId : ''));
    const kind = btn.dataset.editKind || 'ticket';
    const card = btn.closest('[data-show-card]');
    const fallback = {
      title: btn.dataset.editTitle || (card && card.dataset.showTitle) || '',
      date: btn.dataset.editDate || (card && card.dataset.showDate) || ''
    };
    if (!fallback.title) {
      const textBlock = btn.closest('[data-show-card], .metal-card');
      fallback.title = (textBlock && textBlock.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 60);
    }
    startEditShow(kind, id, fallback);
  }, true);
}
window.startEditShow = startEditShow;
window.findShowForEdit = findShowForEdit;
bindGlobalEditDelegation();


// 手动触发时间表 OCR：对当前已上传的第一张时间表图识别艺人时段
async function manualRecognizeTimetableSlot() {
  const statusEl = document.getElementById('adm-schedule-ocr-status');
  const source = (Array.isArray(adminScheduleImgs) && adminScheduleImgs[0]) || '';
  if (!source) {
    alert('请先上传或填入一张音乐节时间表图片');
    return;
  }
  if (typeof recognizeTimetableSlot !== 'function') {
    alert('OCR 模块未加载，请刷新页面后重试');
    return;
  }
  const btn = document.querySelector('button[onclick="manualRecognizeTimetableSlot()"]');
  if (btn) { btn.disabled = true; btn.textContent = '⏳ 识别中…'; }
  if (statusEl) { statusEl.classList.remove('hidden'); statusEl.textContent = '🔍 正在识别时间表中的艺人时段…'; }
  try {
    const slot = await recognizeTimetableSlot(source);
    if (slot) {
      document.getElementById('adm-slot').value = slot;
      document.getElementById('adm-schedule-slot').value = slot;
      if (statusEl) statusEl.textContent = `✅ 已识别：${slot}（可手动微调后保存）`;
    } else {
      if (statusEl) statusEl.textContent = '⚠️ 未识别到明确时段，请直接在输入框手动填写';
      alert('未识别到 ONER / 岳岳 / 木子洋 / 灵超 附近的演出时段，请手动填写输入框。');
    }
  } catch (e) {
    if (statusEl) statusEl.textContent = `⚠️ 识别失败：${e.message || '网络异常'}，请手动填写`;
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = '🔍 手动识别时间段'; }
  }
}
window.manualRecognizeTimetableSlot = manualRecognizeTimetableSlot;

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initAdminConsoleTabs);
} else {
  initAdminConsoleTabs();
}

// ================= 📋 粘贴开票文案自动识别（预售 / 一开 / 二开 / 三开） =================
const SALE_ANNOUNCE_PLATFORMS = ['坤音商城', '坤音商城小程序', '大麦网', '大麦', '猫眼', '秀动', '票星球', '纷玩岛', '摩天轮', '正在现场', '有票', '聚橙', '携程', '美团', '网易云音乐', '哔哩哔哩'];

// 全角 → 半角，统一换行与破折号，保证正则宽松匹配
function saleAnnounceNormalize(raw) {
  return String(raw || '')
    .replace(/[\uFF10-\uFF19]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0))
    .replace(/[\uFF1A]/g, ':')
    .replace(/[\uFF0D\u2014\u2013\u2012\u2500]/g, '-')
    .replace(/[\u3001\uFF0C]/g, ',')
    .replace(/[\uFF0F\uFF5C]/g, '/')
    .replace(/\r/g, ' ')
    .replace(/\u3000/g, ' ');
}

function saleAnnounceBaseYear() {
  const dateEl = document.getElementById('adm-date');
  const m = String(dateEl ? dateEl.value : '').match(/(20\d{2})/);
  if (m) return Number(m[1]);
  return new Date().getFullYear();
}

function saleAnnouncePad(n) {
  return String(n).padStart(2, '0');
}

// 从单段文案中解析出 YYYY-MM-DDTHH:mm
function saleAnnounceParseTime(seg, baseYear) {
  let year = null;
  let month = NaN;
  let day = NaN;
  const full = seg.match(/(20\d{2})\s*[-\/年.]\s*(\d{1,2})\s*[-\/月.]\s*(\d{1,2})/);
  if (full) {
    year = Number(full[1]); month = Number(full[2]); day = Number(full[3]);
  } else {
    const md = seg.match(/(\d{1,2})\s*[月.\/\-]\s*(\d{1,2})\s*[日号]?/);
    if (!md) return '';
    month = Number(md[1]); day = Number(md[2]);
  }
  if (!(month >= 1 && month <= 12 && day >= 1 && day <= 31)) return '';

  let hour = NaN;
  let minute = 0;
  const tm = seg.match(/(\d{1,2})\s*[:：]\s*(\d{1,2})/);
  if (tm) {
    hour = Number(tm[1]);
    minute = Number(tm[2]);
    if (minute > 59) minute = 0;
  } else {
    const hm = seg.match(/(上午|下午|中午|晚上|早上|凌晨)?\s*(\d{1,2})\s*点\s*(半|\d{1,2}\s*分?)?/);
    if (hm) {
      hour = Number(hm[2]);
      if (hm[1] && /下午|晚上/.test(hm[1]) && hour < 12) hour += 12;
      if (hm[1] && /中午/.test(hm[1]) && hour < 11) hour += 12;
      if (hm[3]) minute = /半/.test(hm[3]) ? 30 : (Number(String(hm[3]).replace(/\D/g, '')) || 0);
    }
  }
  if (!(hour >= 0 && hour <= 23)) return '';

  if (!year) {
    year = baseYear;
    const probe = new Date(year, month - 1, day, hour, minute);
    if (probe.getTime() < Date.now() - 45 * 86400000) year += 1;
  }
  return `${year}-${saleAnnouncePad(month)}-${saleAnnouncePad(day)}T${saleAnnouncePad(hour)}:${saleAnnouncePad(minute)}`;
}

const SALE_ROUND_SLOT_DEFS = [
  { slot: 0, name: '预售' },
  ...[1, 2, 3].map(slot => ({
    slot,
    name: ['一开', '二开', '三开'][slot - 1]
  }))
];

// 单段文案 → 四轮开票数据
function saleAnnounceParseRounds(raw, baseYearValue) {
  const result = { 0: null, 1: null, 2: null, 3: null };
  const text = saleAnnounceNormalize(raw);
  if (!text.trim()) return result;
  const baseYear = baseYearValue || saleAnnounceBaseYear();

  const marks = [];
  const collect = (slot, source) => {
    const re = new RegExp(source, 'g');
    let m;
    while ((m = re.exec(text)) !== null) {
      if (!marks.some(item => item.idx === m.index)) marks.push({ slot, idx: m.index });
      if (m.index === re.lastIndex) re.lastIndex += 1;
    }
  };
  collect(3, '三开|三次开票|第三轮开票|三轮开票');
  collect(2, '二开|二次开票|第二轮开票|二轮开票|二次放票');
  collect(1, '正式开票|首轮开票|第一轮开票|一开|首开|(?<!加)(?<!二)(?<!三)(?<!次)开票');
  collect(0, '预售开票|预售|预约开票|预约');
  marks.sort((a, b) => a.idx - b.idx);

  marks.forEach((mark, i) => {
    if (result[mark.slot]) return;
    const end = i + 1 < marks.length ? marks[i + 1].idx : text.length;
    const primary = text.slice(mark.idx, end);
    const wide = text.slice(i > 0 ? marks[i - 1].idx : 0, end);
    const pending = /待官宣|待公布|未官宣|等待官宣|待定/.test(primary);
    const soldout = /售罄|已售完|已抢完/.test(primary);
    const time = saleAnnounceParseTime(primary, baseYear)
      || (!pending && !soldout ? saleAnnounceParseTime(wide, baseYear) : '');
    const readPlatforms = (seg) => SALE_ANNOUNCE_PLATFORMS.filter(name => seg.includes(name));
    let platforms = readPlatforms(primary);
    if (!platforms.length && !pending) platforms = readPlatforms(wide);
    platforms = platforms.filter((name, idx) => !platforms.some((other, oi) => oi < idx && other.includes(name)));
    if (!time && !pending && !soldout && !platforms.length) return;
    result[mark.slot] = {
      time,
      status: pending ? 'pending' : (soldout ? 'soldout' : 'upcoming'),
      platform: platforms.join(' / ')
    };
  });

  // 兜底：文案里没有「预售 / 一开」等关键词，只写了日期 + 时间，也默认按一开起依次填
  if (!marks.length) {
    const found = [];
    const dateRe = /(20\d{2})\s*[-\/年.]\s*(\d{1,2})\s*[-\/月.]\s*(\d{1,2})|(\d{1,2})\s*[月.\/-]\s*(\d{1,2})\s*[日号]?/g;
    let m;
    while ((m = dateRe.exec(text)) !== null) {
      const chunk = text.slice(m.index, m.index + 30);
      const time = saleAnnounceParseTime(chunk, baseYear);
      if (!time) continue;
      if (found.some(item => item.time === time)) continue;
      found.push({ time, chunk });
      if (m.index === dateRe.lastIndex) dateRe.lastIndex += 1;
    }
    if (found.length) {
      const platformText = (text.match(/平台\s*:\s*([^\n]+)/) || [])[1] || text;
      const plats = SALE_ANNOUNCE_PLATFORMS.filter(name => platformText.includes(name))
        .filter((name, idx, arr) => !arr.some((other, oi) => oi < idx && other.includes(name)));
      const pending = /待官宣|待公布|未官宣|待定/.test(text);
      found.slice(0, 3).forEach((item, idx) => {
        result[1 + idx] = {
          time: item.time,
          status: pending ? 'pending' : 'upcoming',
          platform: plats.join(' / ')
        };
      });
    }
  }
  return result;
}

function parseSaleAnnouncementText(raw) {
  return saleAnnounceParseRounds(raw, saleAnnounceBaseYear());
}

// 找出文案中的「演出日期」（本身不带开场时间），用于拆分同城两场连开
function saleAnnounceShowDates(text) {
  const list = [];
  const re = /(20\d{2})\s*[-\/年.]\s*(\d{1,2})\s*[-\/月.]\s*(\d{1,2})|(\d{1,2})\s*月\s*(\d{1,2})\s*[日号]/g;
  let m;
  while ((m = re.exec(text)) !== null) {
    const tail = text.slice(m.index + m[0].length, m.index + m[0].length + 6);
    if (/\d{1,2}\s*[:：]\s*\d{2}/.test(tail)) continue; // 带时间的是开票时间，不是演出日期
    if (/开票|开售|预售|预约|放票|抢票|售票|开抢|购票|平台/.test(tail)) continue; // 后文说明这是开票信息
    const head = text.slice(Math.max(0, m.index - 12), m.index);
    if (/开票|开售|预售|预约|放票|抢票|售票|开抢|购票/.test(head)) continue; // 前文说明这是开票信息
    const marked = /演出|开演|场次|Day|第\s*[12一二]\s*场|日期|时间/.test(head) || !/\d{1,2}\s*[:：]\s*\d{2}/.test(head);
    if (!marked) continue;
    const month = Number(m[2] || m[4]);
    const day = Number(m[3] || m[5]);
    if (!(month >= 1 && month <= 12 && day >= 1 && day <= 31)) continue;
    const label = `${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    if (list.some(item => item.label === label)) continue;
    list.push({ idx: m.index, label, month, day });
  }
  return list.sort((a, b) => a.idx - b.idx);
}

// ================= 🎯 严格版：只认「演出时间」行 / 长破折号左侧的演出日期 =================
// 开票时间（预售 / 一开 / 二开）绝不能写进演出日期字段，宁可留空保持表单原值
const SALE_ANNOUNCE_DASH_RE = /[—–―\u2012\u2015\u2500]+|-{2,}/;

function saleAnnounceStrictNormalize(raw) {
  // 只做全角数字/冒号归一，保留破折号原样，便于区分「日期—日期」与「日期——开票时间」
  return String(raw || '')
    .replace(/[\uFF10-\uFF19]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0))
    .replace(/[\uFF1A]/g, ':')
    .replace(/\r/g, '\n')
    .replace(/\u3000/g, ' ');
}

// 破折号右侧若是开票时间（带时分或含开票关键词）→ 只取左侧；否则视为日期区间，整段保留
function saleAnnounceShowDateSegment(seg) {
  const text = String(seg || '');
  const parts = text.split(SALE_ANNOUNCE_DASH_RE);
  if (parts.length < 2) return text;
  const right = parts.slice(1).join(' ');
  const rightIsSale = /\d{1,2}\s*[:：]\s*\d{2}|开票|开售|预售|预约|放票|抢票|售票|开抢/.test(right);
  return rightIsSale ? parts[0] : text;
}

function saleAnnounceStrictShowDates(raw) {
  const text = saleAnnounceStrictNormalize(raw);
  if (!text.trim()) return [];
  const out = [];
  const push = (month, day) => {
    if (!(month >= 1 && month <= 12 && day >= 1 && day <= 31)) return;
    const label = `${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    if (out.some(item => item.label === label)) return;
    out.push({ label, month, day });
  };
  const readDates = (seg, allowShowTime) => {
    const re = /(20\d{2})\s*[-\/年.]\s*(\d{1,2})\s*[-\/月.]\s*(\d{1,2})|(\d{1,2})\s*月\s*(\d{1,2})\s*[日号]/g;
    let m;
    while ((m = re.exec(seg)) !== null) {
      const tail = seg.slice(m.index + m[0].length, m.index + m[0].length + 8);
      // 显式「演出时间：」行里紧跟的时分是开演时间，不算开票时间
      if (!allowShowTime && /\d{1,2}\s*[:：]\s*\d{2}/.test(tail)) continue;
      if (/开票|开售|预售|预约|放票|抢票|售票|开抢/.test(tail)) continue; // 后面写着开票 → 开票时间
      push(Number(m[2] || m[4]), Number(m[3] || m[5]));
    }
  };
  text.split('\n').forEach(line => {
    const t = line.trim();
    if (!t) return;
    // ① 「📝 演出时间：…」这类显式标注行
    const labeled = t.match(/(?:演出时间|演出日期|开演时间|演出场次|场次时间)\s*[:：]\s*(.+)$/);
    if (labeled) {
      readDates(saleAnnounceShowDateSegment(labeled[1]), true);
      return;
    }
    // ② 「12月5日（周六）——11月16日13:14开票」：长破折号左侧即演出日期
    if (SALE_ANNOUNCE_DASH_RE.test(t)) {
      const seg = saleAnnounceShowDateSegment(t);
      if (seg !== t) readDates(seg, false);
    }
  });
  return out;
}

// 按演出日期把文案拆成 1~N 场区块
function saleAnnounceSplitBlocks(raw) {
  const text = saleAnnounceNormalize(raw);
  if (!text.trim()) return [];
  // ① 优先按 Day1 / Day2、第 1 场 / 第 2 场 标记切分
  const dayMarks = [];
  const dayRe = /Day\s*([12])|第\s*([12一二])\s*场|场次\s*([12])/gi;
  let dm;
  while ((dm = dayRe.exec(text)) !== null) {
    const num = Number(dm[1] || dm[2] || dm[3]);
    const slot = num === 2 ? 2 : 1;
    const prevChar = dm.index > 0 ? text[dm.index - 1] : '\n';
    if (!/[\s；;。·】]/.test(prevChar)) continue;
    const ahead = text.slice(dm.index, dm.index + 24).split('\n')[0];
    if (!/预售|开票|售票|预约|放票/.test(ahead)) continue;
    if (dayMarks.some(item => item.slot === slot)) continue;
    dayMarks.push({ slot, idx: dm.index });
  }
  if (dayMarks.length >= 2) {
    dayMarks.sort((a, b) => a.idx - b.idx);
    return dayMarks.slice(0, 3).map((mark, i) => {
      const end = i + 1 < dayMarks.length ? dayMarks[i + 1].idx : text.length;
      const seg = text.slice(mark.idx, end);
      const datesInSeg = saleAnnounceShowDates(seg);
      return { label: datesInSeg.length ? datesInSeg[0].label : '', text: seg };
    });
  }

  const dates = saleAnnounceShowDates(text);
  if (dates.length < 2) return [{ label: '', text }];
  const blocks = [];
  for (let i = 0; i < Math.min(dates.length, 3); i += 1) {
    const start = i === 0 ? 0 : dates[i].idx;
    const end = i + 1 < dates.length ? dates[i + 1].idx : text.length;
    blocks.push({ label: dates[i].label, text: text.slice(start, end) });
  }
  return blocks;
}

// 官方微博「演出日期 —— 开票月日时分」成对格式：12月5日（周六）——11月16日13:14开票
function saleAnnounceParsePaired(raw) {
  const text = saleAnnounceNormalize(raw);
  if (!text.trim()) return null;
  const lines = text.split('\n');
  const baseYear = saleAnnounceBaseYear();
  const groups = [];
  const ensure = (label, labelText) => {
    let group = groups.find(item => item.label === label);
    if (!group) {
      group = { label, labelText, rounds: {} };
      groups.push(group);
    }
    return group;
  };
  let platforms = [];
  let curRound = 0;

  lines.forEach(line => {
    const t = line.trim();
    if (!t) return;
    const platLine = t.match(/(?:购票|售票|开票|购票渠道|售票渠道)?平台\s*[:：]\s*(.+)$/);
    if (platLine) {
      const tokens = platLine[1]
        .split(/[｜|、,，\/;；]+/)
        .map(item => item.trim().replace(/^[-·\s]+/, ''))
        .filter(item => item && !/^等$/.test(item));
      if (tokens.length) platforms = tokens;
      return;
    }
    const head = t.match(/(预售时间|预售|正式开票|首轮开票|第一轮开票|一开|首开|二开|二次开票|三开|三次开票)/);
    if (head && /[:：]\s*$/.test(t) && !/—|——|\d{1,2}月\d{1,2}日/.test(t)) {
      const key = head[1];
      curRound = /三开|三次开票/.test(key) ? 3 : (/二开|二次开票/.test(key) ? 2 : (/预售/.test(key) ? 0 : 1));
      return;
    }
    const pair = t.match(/(\d{1,2})\s*月\s*(\d{1,2})\s*[日号][^\-\d—]{0,10}?[-—]{1,2}[^0-9]{0,10}(\d{1,2})\s*[月.\-]\s*(\d{1,2})\s*[日号]?[^0-9]{0,10}(\d{1,2})\s*[:：]?\s*(\d{2})/);
    if (!pair) return;
    const showMonth = Number(pair[1]);
    const showDay = Number(pair[2]);
    const saleMonth = Number(pair[3]);
    const saleDay = Number(pair[4]);
    const saleHour = Number(pair[5]);
    const saleMinute = Number(pair[6]);
    if (!(saleMonth >= 1 && saleMonth <= 12 && saleDay >= 1 && saleDay <= 31)) return;
    const time = saleAnnounceParseTime(`${saleMonth}月${saleDay}日 ${saleHour}:${saleMinute}`, baseYear);
    if (!time) return;
    const label = `${String(showMonth).padStart(2, '0')}-${String(showDay).padStart(2, '0')}`;
    const group = ensure(label, `${showMonth}月${showDay}日`);
    if (group.rounds[curRound]) return;
    group.rounds[curRound] = { time, status: 'upcoming', platform: platforms.join(' / ') };
  });

  // 平台行若出现在场次行之后，补回没有平台信息的轮次
  if (platforms.length) {
    groups.forEach(group => {
      Object.keys(group.rounds).forEach(key => {
        if (!group.rounds[key].platform) group.rounds[key].platform = platforms.join(' / ');
      });
    });
  }
  const valid = groups.filter(group => Object.keys(group.rounds).length);
  return valid.length ? valid : null;
}

// 生成回填计划：单场 → 4 个槽位；两场连开 → 按时间先后依次排入槽位并标注场次
function saleAnnounceBuildFills(raw) {
  const paired = saleAnnounceParsePaired(raw);
  if (paired && paired.length) {
    const groups = paired.map((group, index) => ({ index, label: group.label, labelText: group.labelText, rounds: group.rounds }));
    const ordered = [];
    groups.forEach(group => {
      [0, 1, 2, 3].forEach(slot => {
        if (group.rounds[slot]) ordered.push({ data: group.rounds[slot], group, roundSlot: slot });
      });
    });
    ordered.sort((a, b) => (a.data.time < b.data.time ? -1 : (a.data.time > b.data.time ? 1 : 0)));
    // 轮次名跟随真实轮次（两场同为预售 → 两行都叫「预售」，不再被挤成「一开」）
    const fills = ordered.slice(0, 8).map(entry => ({
      slot: entry.roundSlot,
      roundName: SALE_ROUND_SLOT_DEFS[entry.roundSlot].name,
      data: entry.data,
      showLabel: entry.group.label,
      groupIndex: entry.group.index
    }));
    return { multi: groups.length > 1, pairs: true, groups, fills };
  }
  const blocks = saleAnnounceSplitBlocks(raw);
  const baseYear = saleAnnounceBaseYear();
  const groups = blocks.map((block, index) => ({
    index,
    label: block.label,
    rounds: saleAnnounceParseRounds(block.text, baseYear)
  })).filter(group => Object.keys(group.rounds).some(key => group.rounds[key]));

  if (groups.length >= 2 && groups.some(group => !group.label)) {
    const allDates = saleAnnounceShowDates(saleAnnounceNormalize(raw));
    if (allDates.length >= groups.length) {
      groups.forEach((group, idx) => { if (!group.label) group.label = allDates[idx].label; });
    }
  }

  const fills = [];
  if (groups.length <= 1) {
    const rounds = groups.length ? groups[0].rounds : saleAnnounceParseRounds(raw, baseYear);
    SALE_ROUND_SLOT_DEFS.forEach(def => {
      if (rounds[def.slot]) fills.push({ slot: def.slot, roundName: def.name, data: rounds[def.slot], showLabel: '' });
    });
    return { multi: false, groups, fills };
  }

  const ordered = [];
  groups.forEach(group => {
    [0, 1, 2, 3].forEach(slot => {
      const data = group.rounds[slot];
      if (data) ordered.push({ data, group, roundSlot: slot });
    });
  });
  ordered.sort((a, b) => {
    if (a.data.time && b.data.time) return a.data.time < b.data.time ? -1 : (a.data.time > b.data.time ? 1 : 0);
    if (a.data.time) return -1;
    if (b.data.time) return 1;
    return a.group.index - b.group.index;
  });
  ordered.slice(0, 8).forEach(entry => {
    const def = SALE_ROUND_SLOT_DEFS[entry.roundSlot];
    fills.push({ slot: def.slot, roundName: def.name, data: entry.data, showLabel: entry.group.label, groupIndex: entry.group.index });
  });
  return { multi: true, groups, fills };
}

function saleAnnounceShowTag(label, groupIndex) {
  return Number(groupIndex) >= 1 ? '第2场' : '第1场';
}

// 识别结果 → 动态开票列表（有具体时间的默认「待开票」；待官宣 / 已售罄保留原状态）
function fillSaleRoundInputs(fills) {
  const rows = [];
  const hits = [];
  (Array.isArray(fills) ? fills : []).forEach(fill => {
    const data = fill.data || {};
    const time = String(data.time || '').replace('T', ' ').trim();
    const rawStatus = normalizeAdminSaleRoundStatus(data.status);
    const status = ['pending', 'soldout', 'open'].includes(rawStatus)
      ? rawStatus
      : (time ? 'waiting' : rawStatus);
    const showTag = adminSaleRoundTagOf(fill.showTag || '');
    const roundName = fill.roundName || '预售';
    rows.push({
      round_name: roundName,
      show_tag: showTag,
      sale_time: time,
      platform: String(data.platform || ''),
      status
    });
    const tagText = showTag ? ` · ${showTag}` : '';
    hits.push(time ? `${roundName}${tagText} ${time.slice(5, 16)}` : `${roundName}${tagText}`);
  });
  if (rows.length) setAdminSaleRoundRows(rows);
  return hits;
}

function refreshSaleAnnouncementShows() {
  const box = document.getElementById('adm-sale-show-picks');
  const input = document.getElementById('adm-sale-parse-input');
  if (!box) return;
  let plan;
  try {
    plan = saleAnnounceBuildFills(input ? input.value : '');
  } catch (err) {
    box.style.display = 'none';
    box.innerHTML = '';
    return;
  }
  if (!plan.multi) {
    box.style.display = 'none';
    box.innerHTML = '';
    return;
  }
  box.innerHTML = plan.groups.map((group, idx) => {
    const presale = group.rounds[0] || group.rounds[1] || group.rounds[2] || group.rounds[3];
    const timeHint = presale && presale.time
      ? `（${presale.time.slice(5, 10)} ${presale.time.slice(11, 16)}）`
      : '';
    const name = group.labelText ? `${group.labelText}场` : `第${idx + 1}场`;
    return `<button type="button" onclick="applySaleAnnouncement(${idx})" class="px-3 py-1 rounded-lg liquid-silver-btn font-medium">填入 ${name}${timeHint}</button>`;
  }).join('');
  box.style.display = 'flex';
}

// 回填「演出日期」：只认文案里明确的演出日期（演出时间行 / 破折号左侧），
// 开票 / 预售 / 一开 / 二开时间一律不写入；文案里没有演出日期时保持表单原值
function applySaleAnnouncementDates(plan, showIndex, rawText) {
  if (!plan) return;
  const dateEl = document.getElementById('adm-date');
  if (!dateEl) return;
  const strict = saleAnnounceStrictShowDates(rawText);
  if (!strict.length) return;
  const yearMatch = String(dateEl.value || '').match(/(20\d{2})/);
  const year = yearMatch ? yearMatch[1] : String(new Date().getFullYear());
  const toIso = label => {
    const m = String(label || '').match(/^(\d{2})-(\d{2})$/);
    return m ? `${year}-${m[1]}-${m[2]}` : '';
  };
  const isoList = strict.map(item => toIso(item.label)).filter(Boolean).sort();
  if (!isoList.length) return;

  if (Number.isInteger(showIndex) && Array.isArray(plan.groups) && plan.groups[showIndex]) {
    const wanted = String(plan.groups[showIndex].label || '');
    const hit = strict.find(item => item.label === wanted);
    const fallback = strict[showIndex] || null;
    const label = hit ? hit.label : (fallback ? fallback.label : '');
    const iso = toIso(label);
    if (iso) dateEl.value = iso;
    return;
  }

  if (isoList.length === 1) {
    dateEl.value = isoList[0];
    return;
  }
  const start = isoList[0];
  const end = isoList[isoList.length - 1];
  if (start === end) {
    dateEl.value = start;
    return;
  }
  const current = String(dateEl.value || '').trim();
  if (current && /\d{4}-\d{2}-\d{2}\s*[~～至到]/.test(current)) return; // 已是区间，保留用户填写
  dateEl.value = `${start} ~ ${end}`;
}

function applySaleAnnouncement(showIndex) {
  const input = document.getElementById('adm-sale-parse-input');
  const hint = document.getElementById('adm-sale-parse-hint');
  if (!input) return;
  let plan;
  try {
    plan = saleAnnounceBuildFills(input.value);
  } catch (err) {
    if (hint) hint.textContent = '解析出错，请手动填写开票时间';
    if (typeof showToast === 'function') showToast('⚠️ 解析出错，请手动填写开票时间');
    return;
  }
  // 指定场次 → 只回填该场；未指定 → 连开两场一起回填（同轮次保留同一轮次名）
  const targetIndex = Number.isInteger(showIndex) && plan.groups && plan.groups[showIndex] ? showIndex : null;
  const fills = [];
  if (plan.multi) {
    const picked = targetIndex === null
      ? plan.groups.map((group, index) => ({ group, index }))
      : [{ group: plan.groups[targetIndex], index: targetIndex }];
    picked.forEach(({ group, index }) => {
      [0, 1, 2, 3].forEach(slot => {
        const data = group.rounds[slot];
        if (!data) return;
        fills.push({
          slot,
          roundName: SALE_ROUND_SLOT_DEFS[slot].name,
          data,
          showTag: saleAnnounceShowTag(group.label, index)
        });
      });
    });
  } else {
    plan.fills.forEach(fill => fills.push({ ...fill, showTag: '' }));
  }

  const seen = new Set();
  const uniqueFills = fills.filter(fill => {
    const key = `${fill.roundName}|${fill.showTag || ''}|${(fill.data && fill.data.time) || ''}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  const hits = uniqueFills.length ? fillSaleRoundInputs(uniqueFills) : [];
  if (hits.length) {
    try { applySaleAnnouncementDates(plan, targetIndex, input.value); } catch (e) { /* ignore */ }
  }
  refreshSaleAnnouncementShows();
  if (hint) hint.textContent = hits.length ? `已识别并填入 ${hits.length} 轮开票：${hits.join(' · ')}` : '未检测到具体时间格式，请手动填写';
  if (typeof showToast === 'function') {
    showToast(hits.length ? `✅ 已识别并填入 ${hits.length} 轮开票，可手动微调` : '⚠️ 未检测到具体时间格式，请手动填写');
  }
}
window.parseSaleAnnouncementText = parseSaleAnnouncementText;
window.saleAnnounceBuildFills = saleAnnounceBuildFills;
window.saleAnnounceStrictShowDates = saleAnnounceStrictShowDates;
window.refreshSaleAnnouncementShows = refreshSaleAnnouncementShows;
window.applySaleAnnouncement = applySaleAnnouncement;

// ================= 🗂️ 管理演出表单：四分类标签切换（仅控制显隐，不丢数据） =================
const ADMIN_FORM_TABS = ['base', 'sale', 'guide', 'list'];

function setAdminFormTab(tab) {
  const target = ADMIN_FORM_TABS.includes(tab) ? tab : 'base';
  const panel = document.getElementById('admin-panel-shows');
  if (!panel) return;
  panel.querySelectorAll('[data-adm-tab]').forEach(btn => {
    const active = btn.dataset.admTab === target;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-selected', String(active));
  });
  panel.querySelectorAll('[data-adm-sec]').forEach(el => {
    el.classList.toggle('adm-sec-off', el.dataset.admSec !== target);
  });
  panel.dataset.admFormTab = target;
}
window.setAdminFormTab = setAdminFormTab;

function initAdminFormTabs() {
  const panel = document.getElementById('admin-panel-shows');
  if (!panel || panel.dataset.admTabsReady === '1') return;
  panel.dataset.admTabsReady = '1';
  setAdminFormTab(panel.dataset.admFormTab || 'base');
}
window.initAdminFormTabs = initAdminFormTabs;

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initAdminFormTabs);
} else {
  initAdminFormTabs();
}
