/* ================= 🎟️ 我的票夹（纯本机 / IndexedDB） ================= */
// 支持汇总各平台购票记录：关联站内演出场次、平台、座位、票面价格与本机票根实拍图。
// 所有图片仅在本机压缩存储，不上传任何服务器。
(function () {
  const DB_NAME = 'onerland_ticket_wallet_v1';
  const DB_VERSION = 1;
  const STORE = 'tickets';
  const CUSTOM_IMG_MAX = 900;
  const CUSTOM_IMG_QUALITY = 0.82;
  const PLATFORMS = [
    { key: '官方商城', color: '#7c3aed' },
    { key: '大麦', color: '#e11d48' },
    { key: '猫眼', color: '#f59e0b' },
    { key: '秀动', color: '#0ea5e9' },
    { key: '携程', color: '#2563eb' },
    { key: '其他', color: '#64748b' }
  ];
  const LEGACY_PLATFORM_ALIAS = { '坤音商城': '官方商城' };

  let dbPromise = null;
  let cache = [];
  let viewMode = 'list';
  let platformFilter = 'all';
  let statusFilter = 'all'; // all | pending | watched
  const TEMPLATES = [
    { key: 'silver', label: '液态银白灰', short: '银白' },
    { key: 'glow', label: '渐变高光', short: '渐变' },
    { key: 'receipt', label: '热敏打印小票', short: '小票' },
    { key: 'boarding', label: '跨城奔赴登机牌', short: '登机牌' }
  ];
  let templateMode = 'silver'; // 整墙默认模版
  let editingId = '';

  function openDb() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') { reject(new Error('当前浏览器不支持本地票夹')); return; }
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('本地票夹打开失败'));
    }).catch(err => { dbPromise = null; throw err; });
    return dbPromise;
  }

  function reqToPromise(req) {
    return new Promise((resolve, reject) => {
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function loadAll() {
    try {
      const db = await openDb();
      const tx = db.transaction(STORE, 'readonly');
      cache = (await reqToPromise(tx.objectStore(STORE).getAll())) || [];
    } catch (e) { cache = Array.isArray(cache) ? cache : []; }
    cache.sort((a, b) => String(b.showDate || '').localeCompare(String(a.showDate || '')) || Number(b.createdAt || 0) - Number(a.createdAt || 0));
    return cache;
  }

  async function putRecord(record) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(record);
      tx.oncomplete = () => resolve(record);
      tx.onerror = () => reject(tx.error);
    });
  }

  async function deleteRecord(id) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).delete(id);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    });
  }
  window.getTicketWalletCount = () => (Array.isArray(cache) ? cache.length : 0);
  // 供明信片等模块同步读取（数据在 IndexedDB，需先 await refreshTicketWalletCache）
  window.getTicketWalletRecords = () => (Array.isArray(cache) ? cache.slice() : []);
  window.refreshTicketWalletCache = () => loadAll().catch(() => []);
  // 调试 / 自动化测试用：直接写入一条票夹记录
  window.putTicketWalletRecord = putRecord;
  // 云同步用：按 id 直接删除本地记录（不触发界面重绘与足迹联动）
  window.deleteTicketWalletRecordRaw = deleteRecord;

  function esc(text) {
    return String(text == null ? '' : text).replace(/[&<>"']/g, ch => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[ch]));
  }

  function normalizePlatform(name) {
    const raw = String(name || '').trim();
    return LEGACY_PLATFORM_ALIAS[raw] || raw;
  }

  function platformMeta(name) {
    const key = normalizePlatform(name);
    return PLATFORMS.find(p => p.key === key) || PLATFORMS[PLATFORMS.length - 1];
  }

  function exportWatermarkOn() {
    return typeof window.exportWatermarkEnabled === 'function' && window.exportWatermarkEnabled();
  }

  function templateMeta(key) {
    return TEMPLATES.find(t => t.key === String(key || '')) || TEMPLATES[0];
  }

  // 单条记录可独立指定模版，未指定则跟随整墙模版
  function templateOf(record) {
    const key = record && record.template;
    return TEMPLATES.some(t => t.key === key) ? key : templateMode;
  }

  function boardingRouteText(record) {
    const from = String((record && record.fromCity) || '').trim() || '出发地';
    const to = String((record && (record.toCity || record.city)) || '').trim() || '演出城市';
    return `${from} → ${to}`;
  }

  function money(value) {
    const n = Number(value);
    if (!isFinite(n) || n <= 0) return '—';
    return `¥${n.toFixed(n % 1 === 0 ? 0 : 2)}`;
  }

  // ================= 场次选项 =================
  function showOptions() {
    // 🧰 纯工具模式：不提供任何 ONER 场次，OCR / 关联都只认手填内容
    if (document.body.classList.contains('tool-mode')) return [];
    const rows = []
      .concat(Array.isArray(AppState.cloudTickets) ? AppState.cloudTickets : [])
      .concat(Array.isArray(AppState.cloudArchives) ? AppState.cloudArchives : [])
      .filter(Boolean);
    const seen = new Set();
    const out = [];
    rows.forEach(row => {
      const title = String(row.title || row.city || '演出').trim();
      const date = String(row.show_date || row.showDate || row.date || '').slice(0, 10);
      const key = `${date}|${title}`;
      if (seen.has(key)) return;
      seen.add(key);
      const endDate = String(row.endDate || row.end_date || '').slice(0, 10) || date;
      const dates = typeof buildShowDateSpan === 'function' ? buildShowDateSpan(date, endDate) : [date];
      (dates.length ? dates : [date]).forEach(day => {
        const dayKey = `${day}|${title}`;
        if (seen.has(dayKey)) return;
        seen.add(dayKey);
        out.push({ key: dayKey, title, date: day, endDate, venue: String(row.venue || ''), id: row.cloudId != null ? String(row.cloudId) : dayKey });
      });
    });
    return out.sort((a, b) => String(b.date).localeCompare(String(a.date)));
  }

  // ================= 图片压缩 =================
  function loadImage(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('图片读取失败')); };
      img.src = url;
    });
  }

  function blobToDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
  }

  async function compress(file, maxSize = CUSTOM_IMG_MAX, quality = CUSTOM_IMG_QUALITY) {
    const img = await loadImage(file);
    const nw = img.naturalWidth || img.width || 1;
    const nh = img.naturalHeight || img.height || 1;
    const scale = Math.min(1, maxSize / Math.max(nw, nh));
    const w = Math.max(1, Math.round(nw * scale));
    const h = Math.max(1, Math.round(nh * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    const blob = await new Promise(resolve => canvas.toBlob(b => resolve(b), 'image/jpeg', quality));
    return blob ? blobToDataUrl(blob) : '';
  }

  // ================= 弹窗骨架 =================
  function ensureModal() {
    let modal = document.getElementById('ticket-wallet-modal');
    if (modal) return modal;
    modal = document.createElement('div');
    modal.id = 'ticket-wallet-modal';
    modal.className = 'ticket-wallet-modal hidden';
    modal.innerHTML = `<div class="ticket-wallet-panel" role="dialog" aria-modal="true" aria-label="我的票夹">
      <div class="ticket-wallet-head">
        <h3>🎟️ 我的票夹</h3>
        <div class="ticket-wallet-head-actions">
          <button type="button" class="tour-action-btn tour-action-btn--mini hidden" data-export-wall onclick="exportTicketWalletWall()">📸 导出票根墙长图</button>
          <button type="button" class="ticket-wallet-close" onclick="closeTicketWallet()" aria-label="关闭">✕</button>
        </div>
      </div>
      <div class="ticket-wallet-topbar">
        <div class="ticket-wallet-tabs">
          <button type="button" data-wallet-view="list" class="ticket-wallet-tab is-active" onclick="switchTicketWalletView('list')">📋 我的票夹</button>
          <button type="button" data-wallet-view="make" class="ticket-wallet-tab" onclick="switchTicketWalletView('make')">＋ 制作/录票</button>
        </div>
        <div class="tw-top-shortcuts">
          <button type="button" onclick="event.stopPropagation();syncTicketToAnniversary()" class="tour-action-btn tour-action-btn--mini font-semibold">🔗 同步纪念日</button>
          <button type="button" onclick="event.stopPropagation();linkTicketToCollection('checklist')" class="tour-action-btn tour-action-btn--mini font-semibold">🧳 去清单</button>
          <button type="button" onclick="event.stopPropagation();linkTicketToCollection('ledger')" class="tour-action-btn tour-action-btn--mini font-semibold">💰 去账本</button>
          <button type="button" data-ab-migrate-entry class="tour-action-btn tour-action-btn--mini font-semibold" onclick="event.stopPropagation();AdminBeta&&AdminBeta.open('migrate')" title="扫码迁移只搬票夹和足迹，不是全量备份；全量数据请用「导出全量备份」">📲 扫码迁移（票夹＋足迹）</button>
        </div>
      </div>
      <div id="tw-pane-make" class="tw-pane hidden">
        <div class="tw-make-head">
          <button type="button" class="tour-action-btn tour-action-btn--mini tw-back-btn" onclick="switchTicketWalletView('list')">← 返回我的票夹</button>
        </div>
        <p class="tw-pane-tip">选好场次或传订单截图自动识别（首次约 10–30 秒），填完即可实时预览，保存图片或存入票夹；所有内容仅存本机，不上传服务器。</p>
        <div id="tw-generator-slot" class="tw-generator-slot"></div>
        <div id="tw-save-bar" class="tw-save-bar tw-export-bar">
          <span class="tw-export-label">🖼️ 只想存图？下载上面的票根长图到手机/电脑</span>
          <button type="button" class="tour-action-btn tour-action-btn--mini font-semibold" id="ticket-save-btn" onclick="downloadSouvenirTicket()" title="下载当前票根长图 PNG">⬇️ 下载票根长图</button>
        </div>
      </div>
      <div id="tw-pane-browse">
        <div id="ticket-wallet-summary" class="ticket-wallet-summary"></div>
        <div id="ticket-wallet-body" class="ticket-wallet-body"></div>
      </div>
    </div>`;
    document.body.appendChild(modal);
    return modal;
  }

  let pendingImage = { thumb: '', full: '', name: '' };

  function renderPendingImagePreview() {
    const preview = document.getElementById('tk-image-preview');
    if (!preview) return;
    const src = pendingImage.thumb || pendingImage.full || '';
    const nameHtml = pendingImage.name ? `<span class="tw-upload-filename" title="${esc(pendingImage.name)}">${esc(pendingImage.name)}</span>` : '';
    preview.innerHTML = src
      ? `<img src="${esc(src)}" alt="票根预览" />${nameHtml}<button type="button" class="tour-action-btn tour-action-btn--mini tw-clear-img-btn" onclick="clearTicketWalletImage()" title="移除自定义票面图">✕ 移除</button>`
      : '';
  }

  function clearTicketWalletImage() {
    pendingImage = { thumb: '', full: '', name: '' };
    const img = document.getElementById('tk-image');
    if (img) img.value = '';
    renderPendingImagePreview();
  }
  window.clearTicketWalletImage = clearTicketWalletImage;

  async function handleTicketWalletImage(input) {
    const file = input && input.files && input.files[0];
    if (!file) return;
    try {
      const compressed = await compress(file, CUSTOM_IMG_MAX, CUSTOM_IMG_QUALITY);
      pendingImage = { thumb: compressed, full: compressed, name: String(file.name || '') };
      renderPendingImagePreview();
      if (typeof showToast === 'function' && compressed) {
        showToast(editingId ? '🖼️ 已替换票面图，点击「更新我的票夹」保存' : '🖼️ 已压缩并载入自定义票根封面');
      }
    } catch (e) {
      if (typeof showToast === 'function') showToast('票根图片读取失败，请换一张');
    }
  }
  window.handleTicketWalletImage = handleTicketWalletImage;

  function pickQuickReplaceTicketImage(id) {
    let input = document.getElementById('tw-quick-replace-input');
    if (!input) {
      input = document.createElement('input');
      input.id = 'tw-quick-replace-input';
      input.type = 'file';
      input.accept = 'image/*';
      input.className = 'hidden';
      document.body.appendChild(input);
    }
    input.dataset.recordId = String(id || '');
    input.value = '';
    input.onchange = () => handleQuickReplaceTicketImage(input);
    input.click();
  }
  window.pickQuickReplaceTicketImage = pickQuickReplaceTicketImage;

  async function handleQuickReplaceTicketImage(input) {
    const id = input && input.dataset ? input.dataset.recordId : '';
    const file = input && input.files && input.files[0];
    if (!id || !file) return;
    const record = cache.find(r => String(r.id) === String(id));
    if (!record) return;
    try {
      const compressed = await compress(file, CUSTOM_IMG_MAX, CUSTOM_IMG_QUALITY);
      if (!compressed) throw new Error('图片压缩失败');
      record.thumb = compressed;
      record.full = compressed;
      await putRecord(record);
      await loadAll();
      renderWallet();
      const box = document.getElementById('ticket-wallet-lightbox');
      if (box && !box.classList.contains('hidden')) openTicketWalletLightbox(id);
      if (typeof showToast === 'function') showToast('🖼️ 已压缩并更新票面图');
    } catch (e) {
      if (typeof showToast === 'function') showToast('换图失败：' + (e && e.message ? e.message : '请换一张重试'));
    } finally {
      if (input) input.value = '';
    }
  }

  // 清空唯一主表单：场次 / 名称 / 日期 / 场馆 / 座位 / 渠道 / 票价 + 本机票根图
  function resetTicketWalletForm() {
    pendingImage = { thumb: '', full: '', name: '' };
    editingId = '';
    ['tk-show-name', 'tk-show-date', 'tk-venue-info', 'tk-seat-info', 'tk-price'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.value = '';
    });
    const pick = document.getElementById('tk-show-pick');
    if (pick) pick.value = '';
    const platform = document.getElementById('tk-platform');
    if (platform) platform.value = PLATFORMS[0].key;
    const img = document.getElementById('tk-image');
    if (img) img.value = '';
    const preview = document.getElementById('tk-image-preview');
    if (preview) preview.innerHTML = '';
    const btn = document.getElementById('tw-save-btn');
    if (btn) btn.textContent = '📥 存入我的票夹';
    redrawTicketPreview();
    if (typeof refreshJournalFootprintBridge === 'function') refreshJournalFootprintBridge();
  }
  window.resetTicketWalletForm = resetTicketWalletForm;

  async function saveTicketWalletRecord() {
    const platformSel = document.getElementById('tk-platform');
    const seatEl = document.getElementById('tk-seat-info');
    const priceEl = document.getElementById('tk-price');
    // 唯一主表单：名称 / 日期 / 场馆即票根内容
    const tkName = String((document.getElementById('tk-show-name') || {}).value || '').trim();
    const tkDate = String((document.getElementById('tk-show-date') || {}).value || '').slice(0, 10);
    const tkVenue = String((document.getElementById('tk-venue-info') || {}).value || '').trim();
    // 能对上站内场次就沿用场次信息（含场馆），否则按手填内容落库
    // 🧰 纯工具模式：不读取、不关联任何 ONER 场次，按手填内容本机落库
    const options = document.body.classList.contains('tool-mode') ? [] : showOptions();
    const option = options.find(o => String(o.date || '').slice(0, 10) === tkDate && o.title === tkName)
      || options.find(o => o.title === tkName)
      || null;
    const platform = platformSel ? platformSel.value : '其他';
    if (!option && !editingId && !tkName) {
      if (typeof showToast === 'function') showToast('请先在上方选择关联的演出场次，或填写演出名称');
      return;
    }
    const price = twNum(priceEl ? priceEl.value : 0);
    const seat = String((seatEl && seatEl.value) || '').trim();
    const ticketImage = (() => {
      try {
        if (typeof ticketCanvasDataUrl === 'function') return ticketCanvasDataUrl() || '';
      } catch (e) { /* ignore */ }
      return '';
    })();
    const record = {
      id: editingId || `tw-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      showKey: option ? option.key : `${tkDate}|${tkName}`,
      showTitle: option ? option.title : tkName,
      showDate: option ? option.date : tkDate,
      venue: (option && option.venue) || tkVenue,
      platform,
      seat,
      price,
      thumb: pendingImage.thumb,
      full: pendingImage.full,
      // 票根长图（生成器当前画面）随记录一起存进本机票夹
      ticketImage,
      // 已观看 / 待观看：默认按关联演出日期与今天比较（演出当天视为待观看）
      watched: (() => {
        const keep = editingId ? (cache.find(x => String(x.id) === String(editingId)) || {}).watched : undefined;
        if (typeof keep === 'boolean') return keep;
        const effectiveDate = (option && option.date) || tkDate;
        if (!effectiveDate) return false;
        const today = (typeof getLocalTodayIso === 'function' ? getLocalTodayIso() : new Date().toISOString().slice(0, 10));
        return String(effectiveDate) < today;
      })(),
      createdAt: Date.now()
    };
    // 勾选项在存库前先读，避免重置表单后失效
    const wantFootprint = syncFootprintCheckbox();
    const wantLedger = syncLedgerCheckbox();
    const wasEditing = Boolean(editingId);
    try {
      await putRecord(record);
      await loadAll();
      resetTicketWalletForm();
      viewMode = 'list';
      renderWallet();
      // ① 同步点亮足迹（去重，已点亮不重复写入）
      let footprintState = 'off';
      if (wantFootprint) {
        footprintState = syncRecordToFootprint(record);
        if (footprintState === 'added') {
          try { if (typeof renderFootprintPage === 'function') renderFootprintPage(); } catch (e) { /* ignore */ }
          try { if (typeof renderFootprintMapAndList === 'function') renderFootprintMapAndList(); } catch (e) { /* ignore */ }
        }
      }
      // ② 同步记入账本：票价为空 / <= 0 时跳过并温和提示
      let ledgerState = 'off';
      if (wantLedger) ledgerState = syncRecordToLedger(record);
      if (ledgerState === 'added' || ledgerState === 'updated') {
        try { if (typeof renderLedger === 'function') renderLedger(); } catch (e) { /* ignore */ }
      }
      if (typeof showToast === 'function') {
        const extra = [];
        if (footprintState === 'added') extra.push('已点亮足迹');
        else if (footprintState === 'exists') extra.push('足迹已存在');
        if (ledgerState === 'added') extra.push(`已记账 ¥${price.toFixed(price % 1 === 0 ? 0 : 2)}`);
        else if (ledgerState === 'updated') extra.push('账本已更新');
        else if (ledgerState === 'skip') extra.push('未填票价已跳过记账');
        else if (ledgerState === 'fail') extra.push('账本写入失败');
        showToast(`🎟️ 已存入我的票夹${extra.length ? ' · ' + extra.join(' · ') : ''}`);
      }
    } catch (e) {
      if (typeof showToast === 'function') showToast('保存失败：' + (e && e.message ? e.message : '未知错误'));
    }
  }
  window.saveTicketWalletRecord = saveTicketWalletRecord;
  window.syncRecordToFootprint = syncRecordToFootprint;
  window.syncRecordToLedger = syncRecordToLedger;
  window.removeRecordFromLedger = removeRecordFromLedger;

  async function deleteTicketWalletRecord(id) {
    const record = cache.find(r => String(r.id) === String(id));
    if (!await confirmModal('从票夹删除这条记录？仅本机删除，无法恢复。', { okText: "删除", danger: true })) return;
    await deleteRecord(id);
    // 由这条票夹记录生成的账本流水一并回滚，避免账本留下孤儿支出
    removeRecordFromLedger(record);
    await loadAll();
    renderWallet();
    if (typeof showToast === 'function') showToast('已删除票夹记录');
  }
  window.deleteTicketWalletRecord = deleteTicketWalletRecord;

  function editTicketWalletRecord(id) {
    const record = cache.find(r => String(r.id) === String(id));
    if (!record) return;
    editingId = String(id);
    viewMode = 'make';
    renderWallet();
    // 回填唯一主表单（名称 / 日期 / 场馆 / 座位 / 渠道 / 票价），票根同步刷新
    const setVal = (elId, value) => { const el = document.getElementById(elId); if (el) el.value = value; };
    setVal('tk-show-name', record.showTitle || '');
    setVal('tk-show-date', String(record.showDate || '').slice(0, 10));
    setVal('tk-venue-info', record.venue || '');
    setVal('tk-seat-info', record.seat || '');
    setVal('tk-price', record.price || '');
    const platformSel = document.getElementById('tk-platform');
    if (platformSel) platformSel.value = platformMeta(record.platform).key;
    const pick = document.getElementById('tk-show-pick');
    if (pick) pick.value = '';
    const imgInput = document.getElementById('tk-image');
    if (imgInput) imgInput.value = '';
    const existingImg = record.thumb || record.full || '';
    pendingImage = { thumb: existingImg, full: record.full || existingImg, name: existingImg ? '已保存封面图' : '' };
    renderPendingImagePreview();
    const btn = document.getElementById('tw-save-btn');
    if (btn) btn.textContent = '📥 更新我的票夹';
    const form = document.getElementById('ticket-wallet-form-grid');
    if (form && form.scrollIntoView) form.scrollIntoView({ behavior: 'smooth', block: 'center' });
    redrawTicketPreview();
    if (typeof refreshJournalFootprintBridge === 'function') refreshJournalFootprintBridge();
  }
  window.editTicketWalletRecord = editTicketWalletRecord;

  // ================= 渲染 =================
  // ================= 🔍 订单截图本机 OCR 自动回填 =================
  let ocrRunning = false;

  function pickTicketWalletOcrImage() {
    const input = document.getElementById('tk-ocr-image');
    if (!input) return;
    input.value = '';
    input.click();
  }
  window.pickTicketWalletOcrImage = pickTicketWalletOcrImage;

  function detectPlatformFromText(text) {
    const src = String(text || '');
    if (/坤音|oner\.?mall|官方商城|官方票务/i.test(src)) return '官方商城';
    if (/大麦|damai/i.test(src)) return '大麦';
    if (/猫眼|maoyan/i.test(src)) return '猫眼';
    if (/秀动|showstart/i.test(src)) return '秀动';
    if (/携程|ctrip|trip\.com/i.test(src)) return '携程';
    return '';
  }

  function detectSeatFromText(text) {
    const src = String(text || '').replace(/\s+/g, ' ');
    const patterns = [
      /((?:内场|看台|VIP|vip|包厢|二层|三层|一层)[^\n，,。;；]{0,14}?(?:区|排|座|号)[^\n，,。;；]{0,10})/,
      /(\d{1,3}\s*区(?:(?!\d{1,3}\s*区)[^\n，,。;；]){0,16}?\d{1,3}\s*排[^\n，,。;；]{0,8}?\d{1,3}\s*号?)/,
      /([A-Za-z]?\d{1,2}区\s*\d{1,3}排\s*\d{1,3}号?)/,
      /(\d{1,3}排\s*\d{1,3}号?)/,
      /((?:内场|看台|VIP|vip|包厢)[^\n]{0,10})/
    ];
    for (const re of patterns) {
      const m = src.match(re);
      if (m && m[1]) {
        let seat = String(m[1]).replace(/\s+/g, ' ').trim();
        // 合并空格后的整段文字容易把后面的「票面价格」一起吞进来，这里截断
        seat = seat.split(/(?:票面|票价|价格|时间|日期|订单|数量|付款|合计)/)[0].trim();
        return seat.slice(0, 24);
      }
    }
    return '';
  }

  function detectPriceFromText(text) {
    const src = String(text || '');
    const labeled = src.match(/(?:实付|实付款|应付|应付金额|支付金额|订单金额|订单总额|票价|票面价|票面|单价|总价|总计|合计)[^\d]{0,10}(\d{2,6}(?:\.\d{1,2})?)/);
    if (labeled && labeled[1]) return Number(labeled[1]) || 0;
    const yen = src.match(/[¥￥Y]\s*(\d{2,6}(?:\.\d{1,2})?)/);
    if (yen && yen[1]) return Number(yen[1]) || 0;
    return 0;
  }

  function detectShowFromText(text, options) {
    const src = String(text || '');
    // OCR 常把「2025.07.12」读成「2025.0712」，分隔符缺失也要能还原日期。
    const iso = src.match(/(20\d{2})\s*[-/.年]\s*(\d{1,2})\s*[-/.月]?\s*(\d{1,2})/);
    if (iso && +iso[2] >= 1 && +iso[2] <= 12 && +iso[3] >= 1 && +iso[3] <= 31) {
      const isoDate = `${iso[1]}-${String(iso[2]).padStart(2, '0')}-${String(iso[3]).padStart(2, '0')}`;
      const exact = options.find(o => o.date === isoDate);
      if (exact) return exact;
    }
    const cn = src.match(/(\d{1,2})\s*月\s*(\d{1,2})\s*日/);
    if (cn) {
      const nowYear = new Date().getFullYear();
      const candidates = [nowYear, nowYear + 1].map(y => `${y}-${String(cn[1]).padStart(2, '0')}-${String(cn[2]).padStart(2, '0')}`);
      for (const d of candidates) {
        const hit = options.find(o => o.date === d);
        if (hit) return hit;
      }
    }
    // 关键词：通用城市站匹配，不绑定特定艺人巡演名
    const cityMatch = src.match(/(北京|上海|广州|深圳|成都|西安|杭州|南京|武汉|重庆|天津|长沙|苏州|郑州|青岛|沈阳|大连|厦门|福州|合肥|济南|昆明|宁波|无锡|东莞|佛山)站?/);
    if (cityMatch) {
      const city = cityMatch[1];
      const pool = options.filter(o => String(o.title || '').includes(city) || String(o.venue || '').includes(city));
      if (pool.length) return pool[0];
    }
    return null;
  }

  // 识别前预处理：保留浅灰字 + 自动反转深色模式 + 放大偏小的截图。
  // 旧逻辑把 >140 的灰阶直接刷成纯白，大麦订单里大量浅灰文字会在 OCR 前被抹掉。
  function preprocessForOcr(source) {
    return new Promise(resolve => {
      const img = new Image();
      img.onload = () => {
        try {
          const srcW = img.naturalWidth || img.width || 1;
          const srcH = img.naturalHeight || img.height || 1;
          const longSide = Math.max(srcW, srcH);
          // 长截图不盲目缩到 1500：字会小一半；小图则放大，Tesseract 对小字更敏感。
          let scale = 1;
          if (longSide > 2600) scale = 2600 / longSide;
          else if (longSide < 1600) scale = Math.min(2, 2200 / longSide);
          const w = Math.max(1, Math.round(srcW * scale));
          const h = Math.max(1, Math.round(srcH * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w; canvas.height = h;
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(img, 0, 0, w, h);
          const data = ctx.getImageData(0, 0, w, h);
          const px = data.data;
          const total = w * h;
          let mean = 0;
          for (let i = 0; i < px.length; i += 4) {
            mean += px[i] * 0.299 + px[i + 1] * 0.587 + px[i + 2] * 0.114;
          }
          mean /= Math.max(1, total);
          // 深色模式截图：先反相，避免白字黑底直接送进 OCR。
          const invert = mean < 128;
          let meanAfter = 0;
          const grays = new Float32Array(total);
          for (let i = 0, j = 0; i < px.length; i += 4, j++) {
            let gray = px[i] * 0.299 + px[i + 1] * 0.587 + px[i + 2] * 0.114;
            if (invert) gray = 255 - gray;
            grays[j] = gray;
            meanAfter += gray;
          }
          meanAfter /= Math.max(1, total);
          for (let i = 0, j = 0; i < px.length; i += 4, j++) {
            // 保留灰阶层次，不做二值化：浅灰字仍能留下笔画，背景拉到接近纯白。
            let v = Math.round((grays[j] - meanAfter) * 1.55 + 245);
            v = Math.max(0, Math.min(255, v));
            px[i] = v; px[i + 1] = v; px[i + 2] = v;
          }
          ctx.putImageData(data, 0, 0);
          resolve(canvas.toDataURL('image/png'));
        } catch (e) {
          resolve(source);
        }
      };
      img.onerror = () => resolve(source);
      if (typeof source === 'string') img.src = source;
      else img.src = URL.createObjectURL(source);
    });
  }

  let sharedOcrWorker = null;
  let sharedOcrLang = '';
  // 全部走同源静态资源：引擎、worker、wasm 核心、中英文语言包都不再依赖 jsDelivr。
  const OCR_WORKER_OPTIONS = {
    workerPath: new URL('assets/ocr/worker.min.js', document.baseURI).href,
    corePath: new URL('assets/ocr/core', document.baseURI).href,
    langPath: new URL('assets/ocr/lang', document.baseURI).href,
    workerBlobURL: false
  };
  function ticketOcrErrorMessage(err) {
    const msg = String(err && err.message ? err.message : err || '');
    if (/traineddata|language|Network error while fetching/i.test(msg)) {
      return 'OCR 语言包加载失败：请检查网络后重试，或先手动填写';
    }
    if (/OCR 引擎|超时|worker|core|TesseractCore|importScripts|wasm/i.test(msg)) {
      return 'OCR 引擎加载失败：请刷新页面后重试，或先手动填写';
    }
    return '识别失败：可手动填写，或换一张更清晰的截图';
  }
  async function getOcrWorker(langs) {
    // 语言包必须跟着 langs 切换：旧实现复用 chi_sim 失败后的 worker，eng 兜底实际上从未生效。
    if (sharedOcrWorker && sharedOcrLang === langs) return sharedOcrWorker;
    if (sharedOcrWorker) {
      try { await sharedOcrWorker.terminate(); } catch (e) { /* ignore */ }
      sharedOcrWorker = null;
      sharedOcrLang = '';
    }
    sharedOcrWorker = await Tesseract.createWorker(langs, undefined, OCR_WORKER_OPTIONS);
    sharedOcrLang = langs;
    return sharedOcrWorker;
  }

  // 从票面文字里直接抽名称 / 场馆（没对上站内场次时也能把表单喂上）
  function parseTicketFields(text) {
    // OCR 常把中文拆成「巡 回 演 唱 会」，字段匹配前先去掉所有空白。
    const lines = String(text || '')
      .split(/\n+/)
      .map(line => line.replace(/\s+/g, '').trim())
      .filter(Boolean);
    const stripLabel = line => line.replace(/^[^：:]{1,8}[：:]/, '').trim();
    const titleRe = /(演唱会|巡演|巡回|音乐会|音乐节|见面会|粉丝会|专场|livehouse|LIVE)/i;
    const venueRe = /(场馆|剧院|体育馆|体育场|文化中心|艺术中心|会展中心|大剧院|livehouse|hall|arena)/i;
    let title = '';
    let venue = '';
    for (let i = 0; i < lines.length; i++) {
      const clean = stripLabel(lines[i]).replace(/^[|｜]+/, '').replace(/^\d+网?/, '');
      if (!title && titleRe.test(clean) && clean.length >= 6) {
        title = clean;
        // 标题被 OCR 换行成「…演唱 / 会 2.0 - 沈阳站」时接回下一行。
        const next = String(lines[i + 1] || '').replace(/^[|｜]+/, '');
        if (/演唱$/.test(title) && /^会/.test(next)) title += next;
        title = title.slice(0, 70);
      }
    }
    for (const line of lines) {
      const clean = stripLabel(line)
        .replace(/查看座位图.*$/, '')
        .replace(/^.*?[|｜]/, '')
        .replace(/^[|｜]+/, '')
        .replace(/^\d+/, '');
      if (clean === title) continue;
      if (venueRe.test(clean) && clean.length >= 4 && !/(票价|价格|时间|日期|订单|排|号)/.test(clean)) {
        venue = clean.slice(0, 60);
        break;
      }
    }
    let date = '';
    // 兼容「2025.0712」这种 OCR 丢分隔符的日期。
    const iso = String(text || '').match(/(20\d{2})\s*[-/.年]\s*(\d{1,2})\s*[-/.月]?\s*(\d{1,2})/);
    if (iso && +iso[2] >= 1 && +iso[2] <= 12 && +iso[3] >= 1 && +iso[3] <= 31) {
      date = `${iso[1]}-${String(iso[2]).padStart(2, '0')}-${String(iso[3]).padStart(2, '0')}`;
    }
    if (!date) {
      const cn = String(text || '').match(/(\d{1,2})\s*月\s*(\d{1,2})\s*日/);
      if (cn) date = `${new Date().getFullYear()}-${String(cn[1]).padStart(2, '0')}-${String(cn[2]).padStart(2, '0')}`;
    }
    return { title, venue, date };
  }

  // OCR 结果打分：有日期 / 时间 / 金额 / 票务关键词才算读到了东西，避免把乱码当成功。
  function ticketOcrTextScore(text) {
    const src = String(text || '');
    if (!src.trim()) return 0;
    let score = Math.min(3, src.trim().length / 120);
    if (/20\d{2}\s*[-/.年]\s*\d{1,2}/.test(src)) score += 3;
    if (/\d{1,2}\s*[:：]\s*\d{2}/.test(src)) score += 2;
    if (/[¥￥]\s*\d/.test(src)) score += 3;
    if (/(实付|应付|票价|票面|订单|合计|演出|演唱会|音乐节|场次|座位)/.test(src)) score += 2;
    return score;
  }

  async function runTicketWalletOcr(source) {
    try {
      await window.ensureTesseract();
    } catch (e) {
      if (typeof showToast === 'function') showToast(e && e.message ? e.message : 'OCR 引擎加载失败，请手动填写');
      return '';
    }
    async function recognizeVariant(image, langsList) {
      let best = '';
      let bestScore = -1;
      let lastError = null;
      for (const langs of langsList) {
        try {
          const worker = await getOcrWorker(langs);
          const res = await worker.recognize(image);
          const text = String((res && res.data && res.data.text) || '');
          const score = ticketOcrTextScore(text);
          if (score > bestScore) { best = text; bestScore = score; }
          // 已经读到日期 / 金额 / 票务关键词时不再跑英文兜底，避免无谓等待。
          if (bestScore >= 6) return best;
        } catch (e) {
          lastError = e;
          try { if (sharedOcrWorker) { await sharedOcrWorker.terminate(); } } catch (err) { /* ignore */ }
          sharedOcrWorker = null;
          sharedOcrLang = '';
        }
      }
      // 两个语言都没跑起来时把真实原因抛出去，交给上层区分「网络/语言包」与「确实没字」。
      if (!best.trim() && lastError) throw lastError;
      return best;
    }
    // 先识别原图：大麦这类白底订单页原图往往最清楚；只有读不到有效信息时才做增强。
    let originalText = '';
    let originalError = null;
    try {
      originalText = await recognizeVariant(source, ['chi_sim+eng', 'eng']);
    } catch (e) {
      originalError = e;
    }
    if (ticketOcrTextScore(originalText) >= 4) return originalText;
    let preparedText = '';
    let preparedError = null;
    try {
      const prepared = await preprocessForOcr(source);
      preparedText = await recognizeVariant(prepared, ['chi_sim+eng', 'eng']);
    } catch (e) {
      preparedError = e;
    }
    if (!originalText.trim() && !preparedText.trim() && (originalError || preparedError)) {
      throw preparedError || originalError;
    }
    return ticketOcrTextScore(preparedText) > ticketOcrTextScore(originalText) ? preparedText : originalText;
  }

  async function handleTicketWalletOcr(input) {
    const file = input && input.files && input.files[0];
    if (!file) return;
    if (ocrRunning) return;
    ocrRunning = true;
    const preview = document.getElementById('tk-image-preview');
    try {
      const debugBox = document.getElementById('tk-ocr-debug');
      const rawPre = document.getElementById('tk-ocr-raw');
      const rawCount = document.getElementById('tk-ocr-raw-count');
      if (debugBox && rawPre) {
        debugBox.classList.add('hidden');
        debugBox.open = false;
        rawPre.textContent = '';
        if (rawCount) rawCount.textContent = '';
      }
      const ocrBtn = document.querySelector('.tw-ocr-btn');
      const ocrBtnOld = ocrBtn ? ocrBtn.textContent : '';
      if (ocrBtn) { ocrBtn.disabled = true; ocrBtn.textContent = '正在准备识别工具…'; }
      if (typeof showToast === 'function') showToast('🔍 正在本机识别：首次会下载识别模型（约 10–30 秒），下载好自动继续识别…');
      if (input) input._ocrBtn = ocrBtn; if (input) input._ocrBtnOld = ocrBtnOld;
      // ① 前端 OCR（复用站内 Tesseract，中文 + 英文），仅用于自动填表，不覆盖自定义封面图
      let text = '';
      let ocrError = null;
      try { text = await runTicketWalletOcr(file); } catch (e) { ocrError = e; }
      if (!text.trim()) {
        if (typeof showToast === 'function') showToast(ocrError
          ? ticketOcrErrorMessage(ocrError)
          : '未识别到文字：可只截订单信息区域，或换一张更清晰的截图');
        return;
      }
      // 保留原始识别结果，方便判断是「没读出来」还是「字段规则没匹配上」。
      if (debugBox && rawPre) {
        rawPre.textContent = text.trim();
        if (rawCount) rawCount.textContent = `（${text.trim().length} 字）`;
        debugBox.classList.remove('hidden');
      }
      // ③ 规则解析回填到唯一主表单（识别后仍可手动修改）
      const options = showOptions();
      // OCR 常把中文拆成「大 麦」「内 场 A 区」，压缩空格后再兜一次
      const compact = String(text || '').replace(/\s+/g, '');
      const firstHit = (fn, ...args) => fn(text, ...args) || fn(compact, ...args);
      const platform = firstHit(detectPlatformFromText);
      const show = detectShowFromText(text, options) || detectShowFromText(compact, options);
      const seat = firstHit(detectSeatFromText);
      const price = firstHit(detectPriceFromText);
      const filled = [];
      if (platform) {
        const sel = document.getElementById('tk-platform');
        if (sel) { sel.value = platform; filled.push(`渠道 ${platform}`); }
      }
      // 场次回填演出名称 / 日期 / 场馆（与下拉选场次同一条联动路径）
      if (show && show.key) {
        try { applyTicketWalletShowPick(show.key); } catch (e) { /* ignore */ }
        filled.push(`场次 ${show.date || ''} ${show.title || ''}`.trim());
      } else {
        // 没对上站内场次，也把票面上读到的名称 / 日期 / 场馆直接填进表单
        const parsed = parseTicketFields(text);
        const setVal = (id, v) => { const el = document.getElementById(id); if (el && v && !el.value.trim()) el.value = v; };
        if (parsed.title) { setVal('tk-show-name', parsed.title); filled.push(`名称 ${parsed.title}`); }
        if (parsed.date) { setVal('tk-show-date', parsed.date); filled.push(`日期 ${parsed.date}`); }
        if (parsed.venue) { setVal('tk-venue-info', parsed.venue); filled.push(`场馆 ${parsed.venue}`); }
      }
      if (seat) {
        const el = document.getElementById('tk-seat-info');
        if (el) { el.value = seat; filled.push(`座位 ${seat}`); }
      }
      if (price > 0) {
        const el = document.getElementById('tk-price');
        if (el) { el.value = String(price); filled.push(`票价 ¥${price}`); }
      }
      redrawTicketPreview();
      if (typeof showToast === 'function') {
        showToast(filled.length
          ? `✅ 已自动识别：${filled.join(' · ')}（可手动修改后保存）`
          : '已读取截图，但没匹配到关键信息，请手动填写');
      }
    } catch (e) {
      if (typeof showToast === 'function') showToast('识别失败，可手动填写或换一张截图');
    } finally {
      ocrRunning = false;
      if (input) {
        input.value = '';
        if (input._ocrBtn) {
          input._ocrBtn.disabled = false;
          input._ocrBtn.textContent = input._ocrBtnOld || '🔍 上传截图自动填表 (OCR)';
          input._ocrBtn = null; input._ocrBtnOld = '';
        }
      }
    }
  }
  window.handleTicketWalletOcr = handleTicketWalletOcr;

  function todayIso() {
    try {
      if (typeof getLocalTodayIso === 'function') return getLocalTodayIso();
    } catch (e) { /* ignore */ }
    return new Date().toISOString().slice(0, 10);
  }

  function defaultWatchedOf(record) {
    if (record && typeof record.watched === 'boolean') return record.watched;
    const date = String(record && record.showDate || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
    return date < todayIso();
  }

  function isWatched(record) {
    return defaultWatchedOf(record);
  }

  function daysToShowText(record) {
    const date = String(record && record.showDate || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return '';
    const today = todayIso();
    const diff = Math.round((new Date(`${date}T00:00:00`).getTime() - new Date(`${today}T00:00:00`).getTime()) / 86400000);
    if (!isFinite(diff)) return '';
    if (diff === 0) return '今日开演';
    return diff > 0 ? `距开演 ${diff} 天` : `已过 ${Math.abs(diff)} 天`;
  }

  function filtered() {
    return cache.filter(r => {
      if (platformFilter !== 'all' && normalizePlatform(r.platform) !== platformFilter) return false;
      if (statusFilter === 'watched' && !isWatched(r)) return false;
      if (statusFilter === 'pending' && isWatched(r)) return false;
      return true;
    });
  }

  async function toggleTicketWalletWatched(id) {
    const record = cache.find(r => String(r.id) === String(id));
    if (!record) return;
    const next = !isWatched(record);
    record.watched = next;
    try { await putRecord(record); } catch (e) { /* 本地写失败时也先更新界面 */ }
    await loadAll();
    renderWallet();
    if (next) syncWatchedToFootprint(record);
    if (typeof showToast === 'function') showToast(next ? '✓ 已标记为已观看' : '⏳ 已改回待观看');
  }
  window.toggleTicketWalletWatched = toggleTicketWalletWatched;

  // 标记已观看时，自动点亮对应站内演出的「✓ 足迹」
  function syncWatchedToFootprint(record) {
    if (!record || !record.showDate) return;
    try {
      const showKey = typeof buildShowKey === 'function'
        ? buildShowKey(record.venue || '', record.showTitle || '')
        : '';
      const payload = {
        showKey,
        title: record.showTitle || '演出',
        date: String(record.showDate || '').slice(0, 10),
        venue: record.venue || ''
      };
      if (typeof findFootprintIndex === 'function' && findFootprintIndex(payload) >= 0) return;
      if (typeof recordFootprintFromShow === 'function') {
        recordFootprintFromShow(payload.title, payload.date, payload.venue, document.body.classList.contains('tool-mode') ? '观演' : 'ONER');
      }
    } catch (e) { /* 足迹同步失败不影响票夹 */ }
  }

  function summaryHtml(list) {
    const total = list.length;
    const amount = list.reduce((sum, r) => sum + (Number(r.price) || 0), 0);
    const withImage = list.filter(r => r.thumb || r.full).length;
    const pendingCount = cache.filter(r => !isWatched(r)).length;
    const watchedCount = cache.filter(r => isWatched(r)).length;
    return `<div class="ticket-wallet-summary-main">
      <span>共 <b>${total}</b> 张票</span>
      <span>票面合计 <b>${amount ? `¥${amount.toFixed(amount % 1 === 0 ? 0 : 2)}` : '—'}</b></span>
      <span>实拍票根 <b>${withImage}</b> 张</span>
    </div>
    <div class="ticket-wallet-filter ticket-wallet-filter--status">
      <button type="button" class="tw-chip ${statusFilter === 'all' ? 'is-active' : ''}" onclick="setTicketWalletStatus('all')">全部</button>
      <button type="button" class="tw-chip ${statusFilter === 'pending' ? 'is-active' : ''}" onclick="setTicketWalletStatus('pending')">⏳ 待观看 ${pendingCount}</button>
      <button type="button" class="tw-chip ${statusFilter === 'watched' ? 'is-active' : ''}" onclick="setTicketWalletStatus('watched')">✓ 已观看 ${watchedCount}</button>
    </div>
    <div class="ticket-wallet-filter ticket-wallet-filter--tpl">
      <span class="tw-filter-label">🎨 票根模版</span>
      ${TEMPLATES.map(t => `<button type="button" class="tw-chip tw-chip--tpl ${templateMode === t.key ? 'is-active' : ''}" onclick="setTicketWalletTemplate('${t.key}')" title="一键切换整墙票根风格">${esc(t.label)}</button>`).join('')}
    </div>
    <div class="ticket-wallet-filter">
      <button type="button" class="tw-chip ${platformFilter === 'all' ? 'is-active' : ''}" onclick="setTicketWalletPlatform('all')">全部</button>
      ${PLATFORMS.map(p => `<button type="button" class="tw-chip ${platformFilter === p.key ? 'is-active' : ''}" style="--tw-color:${p.color}" onclick="setTicketWalletPlatform('${esc(p.key)}')">${esc(p.key)}</button>`).join('')}
    </div>
    <div class="ticket-wallet-filter">
      <label class="pt-check tw-export-watermark"><input type="checkbox" data-export-watermark-toggle ${exportWatermarkOn() ? 'checked' : ''} onchange="setExportWatermark(this.checked)" /> 导出加角标</label>
    </div>`;
  }

  // 📖 现场回忆直达：交给足迹页统一处理（关票夹 → 切页 → 展开档案 → 高亮 → 开回忆弹窗）
  function jumpToLiveMemory(id) {
    const record = cache.find(r => String(r.id) === String(id));
    if (!record) return;
    if (typeof window.fpJumpToLiveMemory === 'function') {
      window.fpJumpToLiveMemory({
        showKey: record.showKey || '',
        title: record.showTitle || '',
        date: String(record.showDate || '').slice(0, 10),
        venue: record.venue || '',
        city: record.city || '',
        seat: record.seat || ''
      });
      return;
    }
    if (typeof showToast === 'function') showToast('足迹页暂未就绪，请稍后重试');
  }
  window.jumpTicketWalletToLiveMemory = jumpToLiveMemory;

  // 合并后的单一图文卡片列表：缩略图 + 完整信息 + 操作栏（桌面多列 / 手机紧凑排布）
  function listHtml(list) {
    if (!list.length) return `<div class="tw-empty-state">
      <p class="ticket-wallet-empty">票夹还是空的，点击下方按钮记录你的第一张演出票根吧。</p>
      <button type="button" class="tour-action-btn font-semibold tw-empty-cta" onclick="switchTicketWalletView('make')">＋ 制作/录票</button>
    </div>`;
    return `<div class="ticket-wallet-grid">${list.map(r => {
      const meta = platformMeta(r.platform);
      const customImg = r.thumb || r.full || '';
      const coverImg = customImg || r.ticketImage || '';
      const watched = isWatched(r);
      return `<article class="tw-card ${watched ? 'is-watched' : 'is-pending'}" style="--tw-color:${meta.color}">
        <button type="button" class="tw-card-cover ${customImg ? 'is-custom-cover' : ''}" onclick="openTicketWalletLightbox('${esc(r.id)}')" title="${customImg ? '点击查看实拍票根/订单大图' : '点击查看票根大图'}">
          ${coverImg ? `<img src="${esc(coverImg)}" alt="${customImg ? '自定义票根图' : '纪念票根缩略图'}" loading="lazy" />` : stubCoverHtml(r)}
        </button>
        <div class="tw-card-main">
          <div class="tw-card-topline">
            <span class="tw-badge" style="--tw-color:${meta.color}">${esc(meta.key)}</span>
            <button type="button" class="tw-status-pill ${watched ? 'is-watched' : 'is-pending'}" onclick="event.stopPropagation(); toggleTicketWalletWatched('${esc(r.id)}')" title="点击切换已观看 / 待观看">${watched ? '✓ 已观看' : '⏳ 待观看'}</button>
          </div>
          <h4 class="tw-card-title">${esc(r.showTitle || '未关联演出')}</h4>
          <div class="tw-card-meta">
            <span>📅 ${esc(r.showDate || '日期待定')}</span>
            ${r.venue ? `<span>📍 ${esc(r.venue)}</span>` : ''}
            <span>💺 ${esc(r.seat || '未填写座位')}</span>
            <span>💰 ${money(r.price)}</span>
          </div>
          <div class="tw-card-actions">
            <button type="button" class="tour-action-btn tour-action-btn--mini" onclick="editTicketWalletRecord('${esc(r.id)}')">✏️ 编辑</button>
            <button type="button" class="tour-action-btn tour-action-btn--mini" onclick="pickQuickReplaceTicketImage('${esc(r.id)}')" title="直接上传/替换这张票的实拍原图">🖼️ 换图</button>
            <button type="button" class="tour-action-btn tour-action-btn--mini tw-mem-btn" onclick="jumpTicketWalletToLiveMemory('${esc(r.id)}')" title="去足迹页打开这场的现场回忆">📖 现场回忆</button>
            <button type="button" class="tour-action-btn tour-action-btn--mini text-rose-600" onclick="deleteTicketWalletRecord('${esc(r.id)}')">🗑️ 删除</button>
          </div>
        </div>
      </article>`;
    }).join('')}</div>`;
  }

  function stubCoverHtml(r) {
    const meta = platformMeta(r.platform);
    const tpl = templateOf(r);
    const route = boardingRouteText(r);
    const code = (String(r.id || '') + String(r.showDate || '')).replace(/[^0-9a-zA-Z]/g, '').slice(-10) || '0000000000';
    return `<div class="tw-stub-cover tw-tpl-${tpl}" style="--tw-color:${meta.color}">
      <div class="tw-stub-notch"></div>
      <div class="tw-stub-perf"></div>
      ${tpl === 'boarding' ? `<div class="tw-stub-route">${esc(route)}</div>` : ''}
      <div class="tw-stub-platform">${esc(r.platform || '其他')}</div>
      <div class="tw-stub-title">${esc(r.showTitle || '未关联演出')}</div>
      <div class="tw-stub-date">${esc(r.showDate || '日期待定')}</div>
      <div class="tw-stub-seat">${esc(r.seat || '座位待补充')}</div>
      <div class="tw-stub-price">${money(r.price)}</div>
      ${tpl === 'receipt' ? `<div class="tw-stub-barcode" aria-hidden="true"><span>${esc(code)}</span></div>` : ''}
      <div class="tw-stub-status ${isWatched(r) ? 'is-watched' : 'is-pending'}">${isWatched(r) ? '已观看 · USED' : `待观看${daysToShowText(r) ? ` · ${daysToShowText(r)}` : ''}`}</div>
      <div class="tw-stub-tpl-tag">${esc(templateMeta(tpl).short)}</div>
    </div>`;
  }

  function renderWallet() {
    const summary = document.getElementById('ticket-wallet-summary');
    const body = document.getElementById('ticket-wallet-body');
    const list = filtered();
    const makePane = document.getElementById('tw-pane-make');
    const browsePane = document.getElementById('tw-pane-browse');
    const isMake = viewMode === 'make';
    if (makePane) makePane.classList.toggle('hidden', !isMake);
    if (browsePane) browsePane.classList.toggle('hidden', isMake);
    if (isMake) {
      if (summary) summary.innerHTML = '';
      if (body) body.innerHTML = '';
    } else {
      if (summary) summary.innerHTML = summaryHtml(list);
      if (body) body.innerHTML = listHtml(list);
    }
    document.querySelectorAll('.ticket-wallet-tab').forEach(tab => {
      tab.classList.toggle('is-active', tab.dataset.walletView === viewMode);
    });
    // 原「票根海报墙」导出按钮：合并后随票夹列表一起常驻可用
    document.querySelectorAll('.ticket-wallet-head-actions [data-export-wall]').forEach(btn => {
      btn.classList.toggle('hidden', isMake || !list.length);
    });
  }

  function switchTicketWalletView(mode) {
    // 清单与海报墙已合并为单一卡片列表，旧的 'wall' 入参一律回到列表
    viewMode = mode === 'make' ? 'make' : 'list';
    renderWallet();
  }
  window.switchTicketWalletView = switchTicketWalletView;

  function setTicketWalletStatus(name) {
    statusFilter = ['pending', 'watched'].includes(name) ? name : 'all';
    renderWallet();
  }
  window.setTicketWalletStatus = setTicketWalletStatus;

  function setTicketWalletPlatform(name) {
    platformFilter = !name || name === 'all' ? 'all' : normalizePlatform(name);
    renderWallet();
  }
  window.setTicketWalletPlatform = setTicketWalletPlatform;

  function setTicketWalletTemplate(key) {
    templateMode = TEMPLATES.some(t => t.key === key) ? key : 'silver';
    renderWallet();
  }
  window.setTicketWalletTemplate = setTicketWalletTemplate;

  // 单张票根独立指定模版
  async function setTicketRecordTemplate(id, key) {
    const record = cache.find(r => String(r.id) === String(id));
    if (!record) return;
    record.template = TEMPLATES.some(t => t.key === key) ? key : '';
    try { await putRecord(record); } catch (e) { /* 存储失败仍然更新视图 */ }
    renderWallet();
    openTicketWalletLightbox(id);
  }
  window.setTicketRecordTemplate = setTicketRecordTemplate;

  // 跨城登机牌：填写出发地 / 演出城市
  async function editTicketWalletRoute(id) {
    const record = cache.find(r => String(r.id) === String(id));
    if (!record) return;
    const from = window.prompt('出发地（如 上海 / 杭州）', record.fromCity || '');
    if (from === null) return;
    const to = window.prompt('目的地 · 演出城市（如 北京 / 西安）', record.toCity || record.venue || '');
    if (to === null) return;
    record.fromCity = String(from).trim();
    record.toCity = String(to).trim();
    if (!record.template) record.template = 'boarding';
    try { await putRecord(record); } catch (e) { /* 忽略 */ }
    renderWallet();
    openTicketWalletLightbox(id);
    if (typeof showToast === 'function') showToast('✈️ 航线已更新');
  }
  window.editTicketWalletRoute = editTicketWalletRoute;

  // ================= 🔗 纪念票根生成器并入票夹面板 =================
  let generatorMounted = false;
  function mountTicketGenerator() {
    if (generatorMounted) return;
    const body = document.getElementById('ticket-generator-body');
    const slot = document.getElementById('tw-generator-slot');
    if (!body || !slot) return;
    body.hidden = false;
    body.removeAttribute('hidden');
    body.classList.add('tw-in-wallet');
    slot.appendChild(body);
    // 移除足迹页上重复的旧入口卡片
    const head = document.getElementById('ticket-generator-head');
    const card = head && head.closest ? head.closest('.chronicle-card') : null;
    if (card && card.parentNode) card.remove();
    generatorMounted = true;
    try { if (typeof renderTicketCanvasPreview === 'function') renderTicketCanvasPreview(); } catch (e) { /* ignore */ }
    try { if (typeof refreshTicketShowOptions === 'function') refreshTicketShowOptions(); } catch (e) { /* ignore */ }
    // 下载按钮已并到票夹输出行：挂载后按当前模版重刷一次文案
    try {
      if (typeof switchTicketMode === 'function') switchTicketMode(typeof ticketMode === 'string' ? ticketMode : 'classic');
    } catch (e) { /* ignore */ }
  }
  window.mountTicketGenerator = mountTicketGenerator;

  // ================= 🔗 统一表单 ⇄ 纪念票根实时联动 =================
  function twEl(id) { return document.getElementById(id); }

  // 渠道下拉：选项只在 PLATFORMS 一处维护，统一主表单挂载前先灌满
  function fillPlatformOptions() {
    const sel = twEl('tk-platform');
    if (!sel) return;
    const keep = sel.value;
    sel.innerHTML = PLATFORMS.map(p => `<option value="${esc(p.key)}">${esc(p.key)}</option>`).join('');
    sel.value = PLATFORMS.some(p => p.key === keep) ? keep : PLATFORMS[0].key;
  }
  window.fillTicketWalletPlatformOptions = fillPlatformOptions;

  // 单次刷新票根画布（表单输入时高频调用，合并到下一帧）
  let twRedrawTimer = 0;
  function redrawTicketPreview() {
    if (twRedrawTimer) return;
    twRedrawTimer = setTimeout(() => {
      twRedrawTimer = 0;
      try { if (typeof renderTicketCanvasPreview === 'function') renderTicketCanvasPreview(); } catch (e) { /* ignore */ }
    }, 60);
  }

  // 场次键 → 回填唯一主表单的演出名称 / 日期 / 场馆（OCR 与外部调用共用）
  function applyTicketWalletShowPick(key) {
    const opt = showOptions().find(o => String(o.key) === String(key));
    if (!opt) { redrawTicketPreview(); return; }
    const setVal = (id, v) => { const el = twEl(id); if (el) el.value = v; };
    setVal('tk-show-name', opt.title || '');
    setVal('tk-show-date', String(opt.date || '').slice(0, 10));
    setVal('tk-venue-info', opt.venue || '');
    const pick = twEl('tk-show-pick');
    if (pick && Array.isArray(ticketShowRecords)) {
      const i = ticketShowRecords.findIndex(r => r.name === opt.title && (!opt.date || r.date === opt.date));
      if (i >= 0) pick.value = String(i);
    }
    redrawTicketPreview();
    if (typeof refreshJournalFootprintBridge === 'function') refreshJournalFootprintBridge();
  }
  window.applyTicketWalletShowPick = applyTicketWalletShowPick;

  // ================= 🧾 存入票夹：同步足迹 / 账本 =================
  const LEDGER_KEY = 'onerland_ledger_v1';

  function twTodayKey() {
    try { if (typeof getLocalTodayIso === 'function') return getLocalTodayIso(); } catch (e) { /* ignore */ }
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function twNum(value) {
    const n = Number(value);
    return Number.isFinite(n) ? n : 0;
  }

  // 同步点亮足迹：已点亮则跳过（去重），返回 'added' | 'exists' | 'skip'
  function syncRecordToFootprint(record) {
    if (!record) return 'skip';
    const title = String(record.showTitle || '').trim();
    const date = String(record.showDate || '').slice(0, 10);
    if (!title || !date) return 'skip';
    const showKey = typeof buildShowKey === 'function'
      ? buildShowKey(record.venue || '', title)
      : `${date}|${title}`;
    const payload = { showKey, title, date, venue: record.venue || '' };
    try {
      if (typeof findFootprintIndex === 'function' && findFootprintIndex(payload) >= 0) return 'exists';
      if (typeof recordFootprintFromShow === 'function') {
        recordFootprintFromShow(title, date, record.venue || '', document.body.classList.contains('tool-mode') ? '观演' : 'ONER');
        return 'added';
      }
    } catch (e) { /* 足迹同步失败不影响票夹 */ }
    return 'skip';
  }

  // 记录里带上的账本标记（删除票夹记录时据此回滚）
  const LEDGER_TAG = '[票夹]';

  function ledgerEntryIdOf(record) {
    return `ticket-${String(record && record.id || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40)}`;
  }

  // 同步记入账本：金额 <= 0 跳过；按票夹记录 id 去重（编辑不会重复记账）
  function syncRecordToLedger(record) {
    const price = twNum(record && record.price);
    if (!(price > 0)) return 'skip';
    let raw = null;
    try { raw = JSON.parse(window.localStorage.getItem(LEDGER_KEY) || 'null'); } catch (e) { raw = null; }
    const data = raw && typeof raw === 'object' && Array.isArray(raw.entries)
      ? raw
      : { version: 1, entries: [], updatedAt: 0 };
    const id = ledgerEntryIdOf(record);
    const now = Date.now();
    const note = `${LEDGER_TAG} ${record.showTitle || '演出'}${record.seat ? ' · ' + record.seat : ''}${record.platform ? ' · ' + record.platform : ''}`.slice(0, 120);
    const existed = data.entries.find(item => item && item.id === id);
    if (existed) {
      existed.amount = price;
      existed.date = String(record.showDate || '').slice(0, 10) || twTodayKey();
      existed.note = note;
      existed.updatedAt = now;
    } else {
      data.entries.push({
        id,
        category: 'ticket',
        type: 'expense',
        amount: price,
        date: String(record.showDate || '').slice(0, 10) || twTodayKey(),
        note,
        createdAt: now,
        updatedAt: now
      });
    }
    data.version = 1;
    data.updatedAt = now;
    try {
      window.localStorage.setItem(LEDGER_KEY, JSON.stringify(data));
      return existed ? 'updated' : 'added';
    } catch (e) {
      return 'fail';
    }
  }

  // 删除票夹记录时回滚账本里由它生成的那一笔
  function removeRecordFromLedger(record) {
    if (!record) return;
    let raw = null;
    try { raw = JSON.parse(window.localStorage.getItem(LEDGER_KEY) || 'null'); } catch (e) { return; }
    if (!raw || !Array.isArray(raw.entries)) return;
    const id = ledgerEntryIdOf(record);
    const next = raw.entries.filter(item => !item || item.id !== id);
    if (next.length === raw.entries.length) return;
    raw.entries = next;
    raw.updatedAt = Date.now();
    try { window.localStorage.setItem(LEDGER_KEY, JSON.stringify(raw)); } catch (e) { /* ignore */ }
  }

  function syncFootprintCheckbox() {
    const el = twEl('tw-sync-footprint');
    return !el || el.checked !== false;
  }
  function syncLedgerCheckbox() {
    const el = twEl('tw-sync-ledger');
    return !el || el.checked !== false;
  }

  async function openTicketWallet() {
    const modal = ensureModal();
    viewMode = 'list';
    fillPlatformOptions();
    mountTicketGenerator();
    await loadAll();
    renderWallet();
    modal.classList.remove('hidden');
  }
  window.openTicketWallet = openTicketWallet;
  window.renderTicketWallet = renderWallet;

  function closeTicketWallet() {
    const modal = document.getElementById('ticket-wallet-modal');
    if (modal) modal.classList.add('hidden');
  }
  window.closeTicketWallet = closeTicketWallet;

  async function openTicketWalletLightbox(id) {
    const record = cache.find(r => String(r.id) === String(id));
    if (!record) return;
    let box = document.getElementById('ticket-wallet-lightbox');
    if (!box) {
      box = document.createElement('div');
      box.id = 'ticket-wallet-lightbox';
      box.className = 'photo-album-lightbox tw-lightbox hidden';
      box.onclick = () => box.classList.add('hidden');
      document.body.appendChild(box);
    }
    const tpl = templateOf(record);
    // 优先展示上传的订单原图；没有原图时回落到存入时一并保存的票根长图
    const bigImg = record.full || record.thumb || record.ticketImage || '';
    box.innerHTML = `<div class="tw-lightbox-inner" onclick="event.stopPropagation()">
      ${bigImg
        ? `<img src="${bigImg}" alt="票根大图" />`
        : `<div class="tw-lightbox-stub tw-card-tpl-${tpl}">${stubCoverHtml(record)}</div>`}
      <div class="tw-lightbox-tools">
        <span class="tw-filter-label">🎨 这张的模版</span>
        ${TEMPLATES.map(t => `<button type="button" class="tw-chip tw-chip--tpl ${tpl === t.key ? 'is-active' : ''}" onclick="setTicketRecordTemplate('${esc(record.id)}','${t.key}')">${esc(t.label)}</button>`).join('')}
        <button type="button" class="tw-chip" onclick="pickQuickReplaceTicketImage('${esc(record.id)}')">🖼️ 换图</button>
        <button type="button" class="tw-chip" onclick="editTicketWalletRoute('${esc(record.id)}')">✈️ 航线</button>
        <button type="button" class="tw-chip" onclick="closeTicketWalletLightbox()">关闭</button>
      </div>
    </div>`;
    box.classList.remove('hidden');
  }
  window.openTicketWalletLightbox = openTicketWalletLightbox;

  function closeTicketWalletLightbox() {
    const box = document.getElementById('ticket-wallet-lightbox');
    if (box) box.classList.add('hidden');
  }
  window.closeTicketWalletLightbox = closeTicketWalletLightbox;

  // ================= 📸 导出票根墙长图 =================
  async function exportTicketWalletWall() {
    // 严格按当前筛选维度（观看状态 + 购票平台）导出，不硬编码全部记录
    const list = filtered();
    if (!list.length) {
      if (typeof showToast === 'function') showToast('当前筛选下暂无可导出的票根');
      return;
    }
    const brand = exportWatermarkOn() ? 'ONERLAND ' : '';
    const themeOf = () => {
      if (statusFilter === 'watched') {
        return {
          title: `${brand}已观看纪念票根墙`,
          sub: `共 ${list.length} 场 · 已核销 USED`,
          file: 'tickets-watched'
        };
      }
      if (statusFilter === 'pending') {
        return {
          title: `${brand}待奔赴演出票根墙`,
          sub: `共 ${list.length} 场 · 等你奔赴`,
          file: 'tickets-upcoming'
        };
      }
      return {
        title: `${brand}我的票根墙`,
        sub: `共 ${list.length} 张票`,
        file: 'tickets-all'
      };
    };
    const themeInfo = themeOf();
    const platformText = platformFilter === 'all' ? '全部平台' : normalizePlatform(platformFilter);
    const cols = 3;
    const cardW = 300;
    const cardH = 380;
    const gap = 18;
    const padX = 34;
    const rows = Math.ceil(list.length / cols);
    const width = padX * 2 + cols * cardW + (cols - 1) * gap;
    const height = 200 + rows * (cardH + gap) + 60;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    const grad = ctx.createLinearGradient(0, 0, 0, height);
    grad.addColorStop(0, '#f8fafc');
    grad.addColorStop(1, '#e2e8f0');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 34px -apple-system, "PingFang SC", sans-serif';
    ctx.fillText(themeInfo.title, padX, 82);
    ctx.font = '18px -apple-system, "PingFang SC", sans-serif';
    ctx.fillStyle = '#64748b';
    const amount = list.reduce((sum, r) => sum + (Number(r.price) || 0), 0);
    ctx.fillText(`${themeInfo.sub} · ${platformText} · ${templateMeta(templateMode).label} · 票面合计 ${amount ? `¥${amount.toFixed(0)}` : '—'}`, padX, 118);
    const coverCache = new Map();
    const loadCover = src => new Promise(resolve => {
      if (!src) return resolve(null);
      if (coverCache.has(src)) return resolve(coverCache.get(src));
      const img = new Image();
      img.onload = () => { coverCache.set(src, img); resolve(img); };
      img.onerror = () => resolve(null);
      img.src = src;
    });
    for (let i = 0; i < list.length; i++) {
      const r = list[i];
      const col = i % cols;
      const row = Math.floor(i / cols);
      const x = padX + col * (cardW + gap);
      const y = 160 + row * (cardH + gap);
      drawWalletCard(ctx, r, x, y, cardW, cardH, await loadCover(r.thumb || r.full));
    }
    ctx.fillStyle = '#94a3b8';
    ctx.font = '15px -apple-system, "PingFang SC", sans-serif';
    ctx.fillText('本机生成 · 图片仅供个人留念', padX, height - 26);
    try {
      const dataUrl = canvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `${themeInfo.file}-${new Date().toISOString().slice(0, 10)}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      if (typeof showToast === 'function') showToast('📸 票根墙长图已保存到本机');
    } catch (e) {
      if (typeof showToast === 'function') showToast('长图导出失败，请稍后再试');
    }
  }
  window.exportTicketWalletWall = exportTicketWalletWall;

  // ================= 🎨 票根模版 Canvas 绘制引擎 =================
  function tplFont(tpl, weight, size) {
    return tpl === 'receipt'
      ? `${weight} ${size}px ui-monospace, "SFMono-Regular", Menlo, "Courier New", monospace`
      : `${weight} ${size}px -apple-system, "PingFang SC", "Helvetica Neue", sans-serif`;
  }

  function hexToRgba(hex, alpha) {
    const h = String(hex || '#64748b').replace('#', '');
    const full = h.length === 3 ? h.split('').map(c => c + c).join('') : h;
    const num = parseInt(full.slice(0, 6), 16);
    if (!isFinite(num)) return `rgba(100,116,139,${alpha})`;
    return `rgba(${(num >> 16) & 255},${(num >> 8) & 255},${num & 255},${alpha})`;
  }

  function notch(ctx, cx, cy, radius, color) {
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
  }

  // 上下锯齿边纸片（热敏小票）
  function receiptPath(ctx, x, y, w, h, zig) {
    ctx.beginPath();
    ctx.moveTo(x, y);
    let up = true;
    for (let i = 0; i < w; i += zig) {
      ctx.lineTo(x + Math.min(i + zig / 2, w), y + (up ? 0 : 7));
      up = !up;
    }
    ctx.lineTo(x + w, y);
    ctx.lineTo(x + w, y + h);
    up = true;
    for (let i = w; i > 0; i -= zig) {
      ctx.lineTo(x + Math.max(i - zig / 2, 0), y + h - (up ? 0 : 7));
      up = !up;
    }
    ctx.lineTo(x, y + h);
    ctx.closePath();
  }

  function drawWalletCard(ctx, r, x, y, w, h, img) {
    const meta = platformMeta(r.platform);
    const tpl = templateOf(r);
    const pad = 20;
    const title = String(r.showTitle || '未关联演出');
    const dateText = String(r.showDate || '日期待定');
    const seatText = String(r.seat || '座位待补充');
    const priceText = money(r.price);
    const platformText = String(r.platform || '其他');
    const innerW = w - pad * 2;
    const imgH = h - 128;

    ctx.save();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';

    if (tpl === 'receipt') {
      // —— 热敏打印小票：黑白 + 锯齿边 + 等宽点阵字 + 条形码
      ctx.shadowColor = 'rgba(15,23,42,0.14)';
      ctx.shadowBlur = 10;
      ctx.shadowOffsetY = 5;
      receiptPath(ctx, x, y + 6, w, h - 12, 11);
      ctx.fillStyle = '#fffef7';
      ctx.fill();
      ctx.restore();
      ctx.save();
      receiptPath(ctx, x, y + 6, w, h - 12, 11);
      ctx.strokeStyle = 'rgba(15,23,42,0.22)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = '#0f172a';
      ctx.font = tplFont('receipt', 'bold', 17);
      ctx.fillText(`* ${platformText} *`, x + pad, y + 44);
      if (img) {
        ctx.save();
        roundRect(ctx, x + pad, y + 58, innerW, 120, 4);
        ctx.clip();
        const iw = img.naturalWidth || img.width;
        const ih = img.naturalHeight || img.height;
        const sc = Math.max(innerW / iw, 120 / ih);
        ctx.drawImage(img, x + pad + (innerW - iw * sc) / 2, y + 58 + (120 - ih * sc) / 2, iw * sc, ih * sc);
        ctx.restore();
      }
      ctx.strokeStyle = 'rgba(15,23,42,0.5)';
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(x + pad, y + (img ? 192 : 60));
      ctx.lineTo(x + w - pad, y + (img ? 192 : 60));
      ctx.stroke();
      ctx.setLineDash([]);
      let cursorY = y + (img ? 220 : 82);
      ctx.fillStyle = '#0f172a';
      ctx.font = tplFont('receipt', 'bold', 20);
      cursorY = wrapCanvasText(ctx, title, x + pad, cursorY, innerW, 26, 2);
      ctx.font = tplFont('receipt', 'normal', 15);
      ctx.fillStyle = '#334155';
      ctx.fillText(`日期 ...... ${dateText}`, x + pad, cursorY + 22);
      ctx.fillText(`座位 ...... ${seatText}`, x + pad, cursorY + 44);
      ctx.fillText(`票价 ...... ${priceText}`, x + pad, cursorY + 66);
      // 条形码
      const barY = y + h - 74;
      let barX = x + pad;
      const seed = String(r.id || platformText + dateText);
      while (barX < x + w - pad - 4) {
        const wBar = 2 + (seed.charCodeAt(barX % seed.length) % 4);
        ctx.fillStyle = 'rgba(15,23,42,0.86)';
        ctx.fillRect(barX, barY, wBar, 26);
        barX += wBar + 3;
      }
      ctx.fillStyle = '#475569';
      ctx.font = tplFont('receipt', 'normal', 11);
      ctx.textAlign = 'center';
      ctx.fillText(`NO.${seed.replace(/[^0-9a-zA-Z]/g, '').slice(-12).toUpperCase()}`, x + w / 2, y + h - 30);
      ctx.textAlign = 'left';
      ctx.restore();
      ctx.save();
    } else if (tpl === 'glow') {
      // —— 渐变高光：渐变压印 + 镭射高光边 + 渐变副票
      const g = ctx.createLinearGradient(x, y, x + w, y + h);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.55, hexToRgba(meta.color, 0.1));
      g.addColorStop(1, hexToRgba(meta.color, 0.26));
      ctx.save();
      ctx.shadowColor = hexToRgba(meta.color, 0.36);
      ctx.shadowBlur = 18;
      ctx.shadowOffsetY = 7;
      roundRect(ctx, x, y, w, h, 18);
      ctx.fillStyle = g;
      ctx.fill();
      ctx.restore();
      roundRect(ctx, x, y, w, h, 18);
      const rim = ctx.createLinearGradient(x, y, x + w, y + h);
      rim.addColorStop(0, 'rgba(255,255,255,0.95)');
      rim.addColorStop(0.4, hexToRgba(meta.color, 0.9));
      rim.addColorStop(0.75, 'rgba(255,255,255,0.85)');
      rim.addColorStop(1, hexToRgba(meta.color, 0.75));
      ctx.strokeStyle = rim;
      ctx.lineWidth = 2;
      ctx.stroke();
      // 镭射斜光
      ctx.save();
      roundRect(ctx, x, y, w, h, 18);
      ctx.clip();
      const laser = ctx.createLinearGradient(x, y + h, x + w, y);
      laser.addColorStop(0, 'rgba(255,255,255,0)');
      laser.addColorStop(0.45, 'rgba(255,255,255,0.55)');
      laser.addColorStop(0.5, hexToRgba(meta.color, 0.35));
      laser.addColorStop(0.55, 'rgba(255,255,255,0.5)');
      laser.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = laser;
      ctx.fillRect(x, y, w, h);
      ctx.restore();
      if (img) {
        ctx.save();
        roundRect(ctx, x + 12, y + 12, w - 24, imgH, 12);
        ctx.clip();
        const iw = img.naturalWidth || img.width;
        const ih = img.naturalHeight || img.height;
        const sc = Math.max((w - 24) / iw, imgH / ih);
        ctx.drawImage(img, x + 12 + ((w - 24) - iw * sc) / 2, y + 12 + (imgH - ih * sc) / 2, iw * sc, ih * sc);
        ctx.restore();
      }
      // 副票渐变色带
      const band = ctx.createLinearGradient(x, y, x + w, y);
      band.addColorStop(0, meta.color);
      band.addColorStop(1, hexToRgba(meta.color, 0.62));
      ctx.fillStyle = band;
      ctx.save();
      roundRect(ctx, x, y + h - 96, w, 96, 18);
      ctx.fill();
      ctx.restore();
      notch(ctx, x, y + h - 96, 9, 'rgba(248,250,252,1)');
      notch(ctx, x + w, y + h - 96, 9, 'rgba(248,250,252,1)');
      ctx.strokeStyle = 'rgba(255,255,255,0.82)';
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.moveTo(x + 14, y + h - 96);
      ctx.lineTo(x + w - 14, y + h - 96);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.save();
      roundRect(ctx, x, y, w, h, 18);
      ctx.clip();
      ctx.fillStyle = 'rgba(255,255,255,0.94)';
      roundRect(ctx, x + 14, y + h - 84, 96, 26, 13);
      ctx.fill();
      ctx.restore();
      ctx.fillStyle = meta.color;
      ctx.font = 'bold 15px -apple-system, "PingFang SC", sans-serif';
      ctx.fillText(platformText, x + 26, y + h - 66);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 17px -apple-system, "PingFang SC", sans-serif';
      ctx.fillText(dateText, x + 20, y + h - 34);
      ctx.textAlign = 'right';
      ctx.font = 'bold 24px -apple-system, "PingFang SC", sans-serif';
      ctx.fillText(priceText, x + w - 20, y + h - 34);
      ctx.textAlign = 'left';
    } else if (tpl === 'boarding') {
      // —— 跨城奔赴登机牌：横向联票 + 航线标签 + 竖向撕裂虚线
      const route = boardingRouteText(r);
      ctx.save();
      ctx.shadowColor = 'rgba(15,23,42,0.16)';
      ctx.shadowBlur = 14;
      ctx.shadowOffsetY = 6;
      roundRect(ctx, x, y, w, h, 14);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.restore();
      ctx.save();
      roundRect(ctx, x, y, w, h, 14);
      ctx.clip();
      const head = ctx.createLinearGradient(x, y, x + w, y + 78);
      head.addColorStop(0, meta.color);
      head.addColorStop(1, hexToRgba(meta.color, 0.55));
      ctx.fillStyle = head;
      ctx.fillRect(x, y, w, 78);
      ctx.fillStyle = 'rgba(255,255,255,0.95)';
      ctx.font = 'bold 15px -apple-system, "PingFang SC", sans-serif';
      ctx.fillText(`${platformText} · BOARDING PASS`, x + pad, y + 30);
      ctx.font = 'bold 21px -apple-system, "PingFang SC", sans-serif';
      ctx.fillText(route, x + pad, y + 60);
      // 主体图
      if (img) {
        ctx.save();
        roundRect(ctx, x + pad, y + 92, innerW, 120, 8);
        ctx.clip();
        const iw = img.naturalWidth || img.width;
        const ih = img.naturalHeight || img.height;
        const sc = Math.max(innerW / iw, 120 / ih);
        ctx.drawImage(img, x + pad + (innerW - iw * sc) / 2, y + 92 + (120 - ih * sc) / 2, iw * sc, ih * sc);
        ctx.restore();
      }
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 21px -apple-system, "PingFang SC", sans-serif';
      wrapCanvasText(ctx, title, x + pad, y + (img ? 244 : 124), innerW, 27, 2);
      ctx.fillStyle = '#64748b';
      ctx.font = '15px -apple-system, "PingFang SC", sans-serif';
      ctx.fillText(`${dateText}`, x + pad, y + (img ? 300 : 176));
      ctx.fillText(seatText, x + pad, y + (img ? 322 : 198));
      // 竖向撕裂虚线 + 半圆切口
      const tearX = x + w - 74;
      ctx.strokeStyle = 'rgba(148,163,184,0.85)';
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.moveTo(tearX, y + 78);
      ctx.lineTo(tearX, y + h - 16);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#f8fafc';
      notch(ctx, tearX, y + 78, 9, '#f8fafc');
      notch(ctx, tearX, y + h, 9, '#f8fafc');
      ctx.save();
      ctx.translate(x + w - 37, y + h / 2 + 30);
      ctx.rotate(-Math.PI / 2);
      ctx.fillStyle = meta.color;
      ctx.font = 'bold 18px -apple-system, "PingFang SC", sans-serif';
      ctx.fillText(priceText, 0, 0);
      ctx.restore();
      if (exportWatermarkOn()) {
        ctx.fillStyle = '#94a3b8';
        ctx.font = '11px -apple-system, "PingFang SC", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('ONERLAND', x + w - 37, y + h - 24);
        ctx.textAlign = 'left';
      }
      ctx.restore();
      ctx.save();
    } else {
      // —— 液态银白灰（默认）：金属渐变 + 压印边框
      ctx.save();
      ctx.shadowColor = 'rgba(15,23,42,0.18)';
      ctx.shadowBlur = 16;
      ctx.shadowOffsetY = 6;
      roundRect(ctx, x, y, w, h, 18);
      const metal = ctx.createLinearGradient(x, y, x + w, y + h);
      metal.addColorStop(0, '#ffffff');
      metal.addColorStop(0.42, '#f1f5f9');
      metal.addColorStop(0.72, '#e2e8f0');
      metal.addColorStop(1, '#cbd5e1');
      ctx.fillStyle = metal;
      ctx.fill();
      ctx.restore();
      roundRect(ctx, x + 6, y + 6, w - 12, h - 12, 14);
      ctx.strokeStyle = 'rgba(148,163,184,0.55)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      roundRect(ctx, x + 10, y + 10, w - 20, h - 20, 12);
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.lineWidth = 1;
      ctx.stroke();
      if (img) {
        ctx.save();
        roundRect(ctx, x + 14, y + 14, w - 28, imgH, 12);
        ctx.clip();
        const iw = img.naturalWidth || img.width;
        const ih = img.naturalHeight || img.height;
        const sc = Math.max((w - 28) / iw, imgH / ih);
        ctx.drawImage(img, x + 14 + ((w - 28) - iw * sc) / 2, y + 14 + (imgH - ih * sc) / 2, iw * sc, ih * sc);
        ctx.restore();
      } else {
        ctx.fillStyle = 'rgba(226,232,240,0.7)';
        roundRect(ctx, x + 14, y + 14, w - 28, imgH, 12);
        ctx.fill();
        ctx.fillStyle = meta.color;
        ctx.font = 'bold 24px -apple-system, "PingFang SC", sans-serif';
        ctx.fillText(platformText, x + 28, y + 62);
        ctx.fillStyle = '#0f172a';
        ctx.font = 'bold 21px -apple-system, "PingFang SC", sans-serif';
        wrapCanvasText(ctx, title, x + 28, y + 104, w - 56, 28, 3);
      }
      // 银色副票带
      const bandG = ctx.createLinearGradient(x, y + h - 90, x + w, y + h);
      bandG.addColorStop(0, '#f8fafc');
      bandG.addColorStop(1, '#cbd5e1');
      ctx.save();
      roundRect(ctx, x, y + h - 90, w, 90, 18);
      ctx.fillStyle = bandG;
      ctx.fill();
      ctx.restore();
      notch(ctx, x, y + h - 90, 9, '#e2e8f0');
      notch(ctx, x + w, y + h - 90, 9, '#e2e8f0');
      ctx.strokeStyle = 'rgba(148,163,184,0.75)';
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.moveTo(x + 16, y + h - 90);
      ctx.lineTo(x + w - 16, y + h - 90);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = meta.color;
      ctx.font = 'bold 15px -apple-system, "PingFang SC", sans-serif';
      ctx.fillText(platformText, x + 20, y + h - 58);
      ctx.fillStyle = '#334155';
      ctx.font = '14px -apple-system, "PingFang SC", sans-serif';
      ctx.fillText(dateText, x + 20, y + h - 32);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 22px -apple-system, "PingFang SC", sans-serif';
      ctx.fillText(priceText, x + w - 20, y + h - 32);
      ctx.textAlign = 'left';
    }
    ctx.restore();
  }

  function roundRect(ctx, x, y, w, h, r) {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  }

  function wrapCanvasText(ctx, text, x, y, maxWidth, lineHeight, maxLines) {
    const chars = String(text || '').split('');
    let line = '';
    let lines = 0;
    for (let i = 0; i < chars.length; i++) {
      const test = line + chars[i];
      if (ctx.measureText(test).width > maxWidth && line) {
        if (lines + 1 >= maxLines) {
          ctx.fillText(line + '…', x, y + lines * lineHeight);
          return y + lines * lineHeight;
        }
        ctx.fillText(line, x, y + lines * lineHeight);
        lines += 1;
        line = chars[i];
      } else {
        line = test;
      }
    }
    if (line) ctx.fillText(line, x, y + lines * lineHeight);
    // 返回最后一行基线，便于后续排版
    return y + lines * lineHeight;
  }

  document.addEventListener('DOMContentLoaded', () => {
    fillPlatformOptions();
    loadAll().catch(() => {});
  });
})();
