/* ================= 🎟️ 我的票夹与票根墙（纯本机 / IndexedDB） ================= */
// 支持汇总各平台购票记录：关联站内演出场次、平台、座位、票面价格与本机票根实拍图。
// 所有图片仅在本机压缩存储，不上传任何服务器。
(function () {
  const DB_NAME = 'onerland_ticket_wallet_v1';
  const DB_VERSION = 1;
  const STORE = 'tickets';
  const THUMB_MAX = 520;
  const FULL_MAX = 1600;
  const PLATFORMS = [
    { key: '坤音商城', color: '#7c3aed' },
    { key: '大麦', color: '#e11d48' },
    { key: '猫眼', color: '#f59e0b' },
    { key: '秀动', color: '#0ea5e9' },
    { key: '携程', color: '#2563eb' },
    { key: '其他', color: '#64748b' }
  ];

  let dbPromise = null;
  let cache = [];
  let viewMode = 'list';
  let platformFilter = 'all';
  let statusFilter = 'all'; // all | pending | watched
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

  function esc(text) {
    return String(text == null ? '' : text).replace(/[&<>"']/g, ch => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[ch]));
  }

  function platformMeta(name) {
    return PLATFORMS.find(p => p.key === String(name || '')) || PLATFORMS[PLATFORMS.length - 1];
  }

  function money(value) {
    const n = Number(value);
    if (!isFinite(n) || n <= 0) return '—';
    return `¥${n.toFixed(n % 1 === 0 ? 0 : 2)}`;
  }

  // ================= 场次选项 =================
  function showOptions() {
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
      out.push({ key, title, date, endDate, venue: String(row.venue || ''), id: row.cloudId != null ? String(row.cloudId) : key });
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

  async function compress(file, maxSize, quality) {
    const img = await loadImage(file);
    const scale = Math.min(1, maxSize / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const w = Math.max(1, Math.round((img.naturalWidth || 1) * scale));
    const h = Math.max(1, Math.round((img.naturalHeight || 1) * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    canvas.getContext('2d').drawImage(img, 0, 0, w, h);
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
    modal.innerHTML = `<div class="ticket-wallet-panel" role="dialog" aria-modal="true" aria-label="我的票夹与票根墙">
      <div class="ticket-wallet-head">
        <h3>🎟️ 我的票夹</h3>
        <div class="ticket-wallet-head-actions">
          <button type="button" class="tour-action-btn tour-action-btn--mini" onclick="exportTicketWalletWall()">📸 导出票根墙长图</button>
          <button type="button" class="ticket-wallet-close" onclick="closeTicketWallet()" aria-label="关闭">✕</button>
        </div>
      </div>
      <div class="ticket-wallet-tabs">
        <button type="button" data-wallet-view="list" class="ticket-wallet-tab is-active" onclick="switchTicketWalletView('list')">📋 票夹清单</button>
        <button type="button" data-wallet-view="wall" class="ticket-wallet-tab" onclick="switchTicketWalletView('wall')">🧱 票根海报墙</button>
      </div>
      <div class="ticket-wallet-form">
        <div class="ticket-wallet-form-grid">
          <select id="tw-show" class="select-clean"></select>
          <select id="tw-platform" class="select-clean">
            ${PLATFORMS.map(p => `<option value="${esc(p.key)}">${esc(p.key)}</option>`).join('')}
          </select>
          <input id="tw-seat" type="text" placeholder="座位信息（如 内场B区 12排）" maxlength="40" />
          <input id="tw-price" type="number" inputmode="decimal" min="0" step="0.01" placeholder="票面价格（元）" />
        </div>
        <div class="ticket-wallet-form-foot">
          <label class="ticket-wallet-file">
            <input id="tw-image" type="file" accept="image/*" onchange="handleTicketWalletImage(this)" />
            <span>🖼️ 上传票根 / 订单截图（仅存本机）</span>
          </label>
          <span id="tw-image-preview" class="ticket-wallet-image-preview"></span>
          <button type="button" class="tour-action-btn tour-action-btn--mini" onclick="pickTicketWalletOcrImage()" title="上传订单 / 电子票截图，本机 OCR 识别后自动回填">🔍 上传订单/电子票截图自动识别</button>
          <input id="tw-ocr-image" type="file" accept="image/*" class="hidden" onchange="handleTicketWalletOcr(this)" />
          <button type="button" class="tour-action-btn tour-action-btn--mini font-semibold" onclick="saveTicketWalletRecord()" id="tw-save-btn">保存到票夹</button>
          <button type="button" class="tour-action-btn tour-action-btn--mini" onclick="resetTicketWalletForm()">清空</button>
        </div>
      </div>
      <div id="ticket-wallet-summary" class="ticket-wallet-summary"></div>
      <div id="ticket-wallet-body" class="ticket-wallet-body"></div>
    </div>`;
    document.body.appendChild(modal);
    return modal;
  }

  let pendingImage = { thumb: '', full: '' };

  async function handleTicketWalletImage(input) {
    const file = input && input.files && input.files[0];
    const preview = document.getElementById('tw-image-preview');
    if (!file) { pendingImage = { thumb: '', full: '' }; if (preview) preview.innerHTML = ''; return; }
    try {
      const thumb = await compress(file, THUMB_MAX, 0.7);
      const full = await compress(file, FULL_MAX, 0.78);
      pendingImage = { thumb, full: full || thumb };
      if (preview) preview.innerHTML = thumb ? `<img src="${thumb}" alt="票根预览" />` : '';
    } catch (e) {
      pendingImage = { thumb: '', full: '' };
      if (typeof showToast === 'function') showToast('票根图片读取失败，请换一张');
    }
  }
  window.handleTicketWalletImage = handleTicketWalletImage;

  function resetTicketWalletForm() {
    pendingImage = { thumb: '', full: '' };
    editingId = '';
    ['tw-seat', 'tw-price'].forEach(id => { const el = document.getElementById(id); if (el) el.value = ''; });
    const img = document.getElementById('tw-image');
    if (img) img.value = '';
    const preview = document.getElementById('tw-image-preview');
    if (preview) preview.innerHTML = '';
    const btn = document.getElementById('tw-save-btn');
    if (btn) btn.textContent = '保存到票夹';
  }
  window.resetTicketWalletForm = resetTicketWalletForm;

  async function saveTicketWalletRecord() {
    const showSel = document.getElementById('tw-show');
    const platformSel = document.getElementById('tw-platform');
    const seatEl = document.getElementById('tw-seat');
    const priceEl = document.getElementById('tw-price');
    const option = showSel && showSel.value ? showOptions().find(o => o.key === showSel.value) : null;
    const platform = platformSel ? platformSel.value : '其他';
    if (!option && !editingId) {
      if (typeof showToast === 'function') showToast('请先选择关联的演出场次');
      return;
    }
    const record = {
      id: editingId || `tw-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      showKey: option ? option.key : '',
      showTitle: option ? option.title : '',
      showDate: option ? option.date : '',
      venue: option ? option.venue : '',
      platform,
      seat: seatEl ? seatEl.value.trim() : '',
      price: Number(priceEl ? priceEl.value : 0) || 0,
      thumb: pendingImage.thumb,
      full: pendingImage.full,
      // 已观看 / 待观看：默认按关联演出日期与今天比较（演出当天视为待观看）
      watched: (() => {
        const keep = editingId ? (cache.find(x => String(x.id) === String(editingId)) || {}).watched : undefined;
        if (typeof keep === 'boolean') return keep;
        if (!option || !option.date) return false;
        const today = (typeof getLocalTodayIso === 'function' ? getLocalTodayIso() : new Date().toISOString().slice(0, 10));
        return String(option.date) < today;
      })(),
      createdAt: Date.now()
    };
    try {
      await putRecord(record);
      await loadAll();
      resetTicketWalletForm();
      renderWallet();
      if (typeof showToast === 'function') showToast('🎟️ 已保存到我的票夹（仅存本机）');
    } catch (e) {
      if (typeof showToast === 'function') showToast('保存失败：' + (e && e.message ? e.message : '未知错误'));
    }
  }
  window.saveTicketWalletRecord = saveTicketWalletRecord;

  async function deleteTicketWalletRecord(id) {
    if (typeof confirm === 'function' && !confirm('从票夹删除这条记录？仅本机删除，无法恢复。')) return;
    await deleteRecord(id);
    await loadAll();
    renderWallet();
    if (typeof showToast === 'function') showToast('已删除票夹记录');
  }
  window.deleteTicketWalletRecord = deleteTicketWalletRecord;

  function editTicketWalletRecord(id) {
    const record = cache.find(r => String(r.id) === String(id));
    if (!record) return;
    editingId = String(id);
    const showSel = document.getElementById('tw-show');
    if (showSel) showSel.value = record.showKey || '';
    const platformSel = document.getElementById('tw-platform');
    if (platformSel) platformSel.value = record.platform || '其他';
    const seatEl = document.getElementById('tw-seat');
    if (seatEl) seatEl.value = record.seat || '';
    const priceEl = document.getElementById('tw-price');
    if (priceEl) priceEl.value = record.price || '';
    pendingImage = { thumb: record.thumb || '', full: record.full || record.thumb || '' };
    const preview = document.getElementById('tw-image-preview');
    if (preview) preview.innerHTML = record.thumb ? `<img src="${record.thumb}" alt="票根预览" />` : '';
    const btn = document.getElementById('tw-save-btn');
    if (btn) btn.textContent = '更新票夹记录';
    const form = document.querySelector('.ticket-wallet-form');
    if (form && form.scrollIntoView) form.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
  window.editTicketWalletRecord = editTicketWalletRecord;

  // ================= 渲染 =================
  // ================= 🔍 订单截图本机 OCR 自动回填 =================
  let ocrRunning = false;

  function pickTicketWalletOcrImage() {
    const input = document.getElementById('tw-ocr-image');
    if (!input) return;
    input.value = '';
    input.click();
  }
  window.pickTicketWalletOcrImage = pickTicketWalletOcrImage;

  function detectPlatformFromText(text) {
    const src = String(text || '');
    if (/坤音|oner\.?mall/i.test(src)) return '坤音商城';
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
      /([A-Za-z]?\d{1,2}区\s*\d{1,3}排\s*\d{1,3}号?)/,
      /(\d{1,3}排\s*\d{1,3}号?)/,
      /((?:内场|看台|VIP|vip|包厢)[^\n]{0,10})/
    ];
    for (const re of patterns) {
      const m = src.match(re);
      if (m && m[1]) return String(m[1]).replace(/\s+/g, ' ').trim().slice(0, 40);
    }
    return '';
  }

  function detectPriceFromText(text) {
    const src = String(text || '');
    const labeled = src.match(/(?:实付|实付款|支付金额|订单金额|票价|票面价|总价|合计)[^\d]{0,8}(\d{2,6}(?:\.\d{1,2})?)/);
    if (labeled && labeled[1]) return Number(labeled[1]) || 0;
    const yen = src.match(/[¥￥]\s*(\d{2,6}(?:\.\d{1,2})?)/);
    if (yen && yen[1]) return Number(yen[1]) || 0;
    return 0;
  }

  function detectShowFromText(text, options) {
    const src = String(text || '');
    const iso = src.match(/(20\d{2})[-/.年](\d{1,2})[-/.月](\d{1,2})/);
    if (iso) {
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
    // 关键词：巡演专题名 / 城市站
    const tokens = ['极尽声色', '极致声色', 'ChillParty', 'Chill Party', '无限未来', '燃点'];
    for (const token of tokens) {
      if (!src.includes(token)) continue;
      const hit = options.find(o => String(o.title || '').includes(token));
      if (hit) return hit;
    }
    const cityMatch = src.match(/(北京|上海|广州|深圳|成都|西安|杭州|南京|武汉|重庆|天津|长沙|苏州|郑州|青岛|沈阳|大连|厦门|福州|合肥|济南|昆明|宁波|无锡|东莞|佛山)站?/);
    if (cityMatch) {
      const city = cityMatch[1];
      const pool = options.filter(o => String(o.title || '').includes(city) || String(o.venue || '').includes(city));
      if (pool.length) return pool[0];
    }
    return null;
  }

  async function runTicketWalletOcr(source) {
    if (typeof Tesseract === 'undefined') {
      if (typeof showToast === 'function') showToast('OCR 引擎尚未加载，请稍后重试或手动填写');
      return '';
    }
    const res = await Tesseract.recognize(source, 'chi_sim+eng');
    const data = res && res.data ? res.data : {};
    return String(data.text || '');
  }

  async function handleTicketWalletOcr(input) {
    const file = input && input.files && input.files[0];
    if (!file) return;
    if (ocrRunning) return;
    ocrRunning = true;
    const preview = document.getElementById('tw-image-preview');
    try {
      if (typeof showToast === 'function') showToast('🔍 正在本机识别订单截图，请稍候…');
      // ① 压缩并本机留存凭证图（不上传服务器）
      const thumb = await compress(file, THUMB_MAX, 0.7);
      const full = await compress(file, FULL_MAX, 0.78);
      pendingImage = { thumb, full: full || thumb };
      if (preview) preview.innerHTML = thumb ? `<img src="${thumb}" alt="凭证预览" />` : '';
      // ② 前端 OCR（复用站内 Tesseract，中文 + 英文）
      let text = '';
      try { text = await runTicketWalletOcr(full || thumb || file); } catch (e) { text = ''; }
      if (!text.trim()) {
        if (typeof showToast === 'function') showToast('未识别到文字，可手动填写或换一张更清晰的截图');
        return;
      }
      // ③ 规则解析回填（识别后仍可手动修改）
      const options = showOptions();
      const platform = detectPlatformFromText(text);
      const show = detectShowFromText(text, options);
      const seat = detectSeatFromText(text);
      const price = detectPriceFromText(text);
      const filled = [];
      if (platform) {
        const sel = document.getElementById('tw-platform');
        if (sel) { sel.value = platform; filled.push(`平台 ${platform}`); }
      }
      if (show && show.key) {
        const sel = document.getElementById('tw-show');
        if (sel) { sel.value = show.key; filled.push(`场次 ${show.date || ''} ${show.title || ''}`.trim()); }
      }
      if (seat) {
        const el = document.getElementById('tw-seat');
        if (el) { el.value = seat; filled.push(`座位 ${seat}`); }
      }
      if (price > 0) {
        const el = document.getElementById('tw-price');
        if (el) { el.value = String(price); filled.push(`票价 ¥${price}`); }
      }
      if (typeof showToast === 'function') {
        showToast(filled.length
          ? `✅ 已自动识别：${filled.join(' · ')}（可手动修改后保存）`
          : '已读取截图，但没匹配到关键信息，请手动填写');
      }
    } catch (e) {
      if (typeof showToast === 'function') showToast('识别失败，可手动填写或换一张截图');
    } finally {
      ocrRunning = false;
      if (input) input.value = '';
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
      if (platformFilter !== 'all' && String(r.platform) !== platformFilter) return false;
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
        recordFootprintFromShow(payload.title, payload.date, payload.venue, 'ONER');
      }
    } catch (e) { /* 足迹同步失败不影响票夹 */ }
  }

  function summaryHtml(list) {
    const total = list.length;
    const amount = list.reduce((sum, r) => sum + (Number(r.price) || 0), 0);
    const withImage = list.filter(r => r.thumb).length;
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
    <div class="ticket-wallet-filter">
      <button type="button" class="tw-chip ${platformFilter === 'all' ? 'is-active' : ''}" onclick="setTicketWalletPlatform('all')">全部</button>
      ${PLATFORMS.map(p => `<button type="button" class="tw-chip ${platformFilter === p.key ? 'is-active' : ''}" style="--tw-color:${p.color}" onclick="setTicketWalletPlatform('${esc(p.key)}')">${esc(p.key)}</button>`).join('')}
    </div>`;
  }

  function listHtml(list) {
    if (!list.length) return `<p class="ticket-wallet-empty">票夹还是空的，先在上方选择演出并保存一张票吧。</p>`;
    return `<div class="ticket-wallet-list">${list.map(r => {
      const meta = platformMeta(r.platform);
      return `<div class="ticket-wallet-row">
        ${r.thumb ? `<img class="ticket-wallet-row-thumb" src="${r.thumb}" alt="票根缩略图" onclick="openTicketWalletLightbox('${esc(r.id)}')" />` : `<span class="ticket-wallet-row-thumb is-blank">🎟️</span>`}
        <div class="ticket-wallet-row-main">
          <div class="ticket-wallet-row-title">${esc(r.showTitle || '未关联演出')}</div>
          <div class="ticket-wallet-row-meta">
            <span class="tw-badge" style="--tw-color:${meta.color}">${esc(r.platform || '其他')}</span>
            <span>📅 ${esc(r.showDate || '日期待定')}</span>
            <span>💺 ${esc(r.seat || '未填写座位')}</span>
            <span>💰 ${money(r.price)}</span>
            <button type="button" class="tw-status-pill ${isWatched(r) ? 'is-watched' : 'is-pending'}" onclick="event.stopPropagation(); toggleTicketWalletWatched('${esc(r.id)}')" title="点击切换已观看 / 待观看">${isWatched(r) ? '✓ 已观看' : `⏳ 待观看${daysToShowText(r) ? ` · ${daysToShowText(r)}` : ''}`}</button>
          </div>
        </div>
        <div class="ticket-wallet-row-actions">
          <button type="button" class="tour-action-btn tour-action-btn--mini" onclick="editTicketWalletRecord('${esc(r.id)}')">编辑</button>
          <button type="button" class="tour-action-btn tour-action-btn--mini text-rose-600" onclick="deleteTicketWalletRecord('${esc(r.id)}')">删除</button>
        </div>
      </div>`;
    }).join('')}</div>`;
  }

  function stubCoverHtml(r) {
    const meta = platformMeta(r.platform);
    return `<div class="tw-stub-cover" style="--tw-color:${meta.color}">
      <div class="tw-stub-notch"></div>
      <div class="tw-stub-platform">${esc(r.platform || '其他')}</div>
      <div class="tw-stub-title">${esc(r.showTitle || '未关联演出')}</div>
      <div class="tw-stub-date">${esc(r.showDate || '日期待定')}</div>
      <div class="tw-stub-seat">${esc(r.seat || '座位待补充')}</div>
      <div class="tw-stub-price">${money(r.price)}</div>
      <div class="tw-stub-status ${isWatched(r) ? 'is-watched' : 'is-pending'}">${isWatched(r) ? '已观看 · USED' : `待观看${daysToShowText(r) ? ` · ${daysToShowText(r)}` : ''}`}</div>
    </div>`;
  }

  function wallHtml(list) {
    if (!list.length) return `<p class="ticket-wallet-empty">还没有票根，可先保存记录或上传实拍票根图。</p>`;
    return `<div class="ticket-wallet-wall">${list.map(r => `
      <div class="tw-wall-item">
        <button type="button" class="tw-wall-card ${isWatched(r) ? 'is-watched' : 'is-pending'}" onclick="openTicketWalletLightbox('${esc(r.id)}')" title="点击查看大图">
          ${r.thumb ? `<img src="${r.thumb}" alt="票根实拍" />` : stubCoverHtml(r)}
          ${isWatched(r) ? '<span class="tw-used-stamp" aria-hidden="true">已核销<br><em>USED</em></span>' : `<span class="tw-pending-ribbon">⏳ 待观看${daysToShowText(r) ? ` · ${daysToShowText(r)}` : ''}</span>`}
          <span class="tw-wall-meta">${esc(r.platform || '其他')} · ${esc(r.showDate || '')}</span>
        </button>
        <button type="button" class="tw-wall-status ${isWatched(r) ? 'is-watched' : 'is-pending'}" onclick="event.stopPropagation(); toggleTicketWalletWatched('${esc(r.id)}')" title="点击切换已观看 / 待观看">${isWatched(r) ? '✓ 已观看' : '⏳ 待观看'}</button>
      </div>`).join('')}</div>`;
  }

  function renderWallet() {
    const summary = document.getElementById('ticket-wallet-summary');
    const body = document.getElementById('ticket-wallet-body');
    const list = filtered();
    if (summary) summary.innerHTML = summaryHtml(list);
    if (body) body.innerHTML = viewMode === 'wall' ? wallHtml(list) : listHtml(list);
    document.querySelectorAll('.ticket-wallet-tab').forEach(tab => {
      tab.classList.toggle('is-active', tab.dataset.walletView === viewMode);
    });
  }

  function switchTicketWalletView(mode) {
    viewMode = mode === 'wall' ? 'wall' : 'list';
    renderWallet();
  }
  window.switchTicketWalletView = switchTicketWalletView;

  function setTicketWalletStatus(name) {
    statusFilter = ['pending', 'watched'].includes(name) ? name : 'all';
    renderWallet();
  }
  window.setTicketWalletStatus = setTicketWalletStatus;

  function setTicketWalletPlatform(name) {
    platformFilter = !name || name === 'all' ? 'all' : String(name);
    renderWallet();
  }
  window.setTicketWalletPlatform = setTicketWalletPlatform;

  async function openTicketWallet() {
    const modal = ensureModal();
    const sel = document.getElementById('tw-show');
    if (sel) {
      sel.innerHTML = `<option value="">选择关联演出场次</option>` + showOptions().map(o =>
        `<option value="${esc(o.key)}">${esc(`${o.date || '日期待定'} · ${o.title}`)}</option>`
      ).join('');
    }
    await loadAll();
    renderWallet();
    modal.classList.remove('hidden');
  }
  window.openTicketWallet = openTicketWallet;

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
      box.className = 'photo-album-lightbox hidden';
      box.onclick = () => box.classList.add('hidden');
      document.body.appendChild(box);
    }
    box.innerHTML = record.full || record.thumb
      ? `<img src="${record.full || record.thumb}" alt="票根大图" />`
      : `<div class="tw-lightbox-stub">${stubCoverHtml(record)}</div>`;
    box.classList.remove('hidden');
  }
  window.openTicketWalletLightbox = openTicketWalletLightbox;

  // ================= 📸 导出票根墙长图 =================
  async function exportTicketWalletWall() {
    // 严格按当前筛选维度（观看状态 + 购票平台）导出，不硬编码全部记录
    const list = filtered();
    if (!list.length) {
      if (typeof showToast === 'function') showToast('当前筛选下暂无可导出的票根');
      return;
    }
    const themeOf = () => {
      if (statusFilter === 'watched') {
        return {
          title: 'ONERLAND 已观看纪念票根墙',
          sub: `共 ${list.length} 场 · 已核销 USED`,
          file: 'onerland-tickets-watched'
        };
      }
      if (statusFilter === 'pending') {
        return {
          title: 'ONERLAND 待奔赴演出票根墙',
          sub: `共 ${list.length} 场 · 等你奔赴`,
          file: 'onerland-tickets-upcoming'
        };
      }
      return {
        title: 'ONERLAND 我的票根墙',
        sub: `共 ${list.length} 张票`,
        file: 'onerland-tickets-all'
      };
    };
    const themeInfo = themeOf();
    const platformText = platformFilter === 'all' ? '全部平台' : String(platformFilter);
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
    ctx.fillText(`${themeInfo.sub} · ${platformText} · 票面合计 ${amount ? `¥${amount.toFixed(0)}` : '—'}`, padX, 118);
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
      const meta = platformMeta(r.platform);
      // 卡片底
      ctx.save();
      ctx.shadowColor = 'rgba(15,23,42,0.16)';
      ctx.shadowBlur = 14;
      ctx.shadowOffsetY = 6;
      ctx.fillStyle = '#ffffff';
      roundRect(ctx, x, y, cardW, cardH, 18);
      ctx.fill();
      ctx.restore();
      const img = await loadCover(r.thumb || r.full);
      if (img) {
        ctx.save();
        roundRect(ctx, x + 12, y + 12, cardW - 24, cardH - 108, 12);
        ctx.clip();
        const iw = img.naturalWidth || img.width;
        const ih = img.naturalHeight || img.height;
        const scale = Math.max((cardW - 24) / iw, (cardH - 108) / ih);
        const dw = iw * scale;
        const dh = ih * scale;
        ctx.drawImage(img, x + 12 + ((cardW - 24) - dw) / 2, y + 12 + ((cardH - 108) - dh) / 2, dw, dh);
        ctx.restore();
      } else {
        ctx.fillStyle = '#f1f5f9';
        roundRect(ctx, x + 12, y + 12, cardW - 24, cardH - 108, 12);
        ctx.fill();
        ctx.fillStyle = meta.color;
        ctx.font = 'bold 26px -apple-system, "PingFang SC", sans-serif';
        ctx.fillText(String(r.platform || '其他'), x + 28, y + 62);
        ctx.fillStyle = '#0f172a';
        ctx.font = 'bold 22px -apple-system, "PingFang SC", sans-serif';
        wrapCanvasText(ctx, String(r.showTitle || '未关联演出'), x + 28, y + 106, cardW - 56, 30, 3);
        ctx.fillStyle = '#64748b';
        ctx.font = '17px -apple-system, "PingFang SC", sans-serif';
        ctx.fillText(String(r.showDate || '日期待定'), x + 28, y + cardH - 132);
        ctx.fillText(String(r.seat || '座位待补充'), x + 28, y + cardH - 104);
        ctx.fillStyle = '#0f172a';
        ctx.font = 'bold 20px -apple-system, "PingFang SC", sans-serif';
        ctx.fillText(money(r.price), x + 28, y + cardH - 70);
      }
      // 底部信息条
      ctx.fillStyle = meta.color;
      roundRect(ctx, x, y + cardH - 76, cardW, 76, 18);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 20px -apple-system, "PingFang SC", sans-serif';
      ctx.fillText(String(r.platform || '其他'), x + 20, y + cardH - 44);
      ctx.font = '16px -apple-system, "PingFang SC", sans-serif';
      ctx.fillText(`${r.showDate || ''}`, x + 20, y + cardH - 20);
      ctx.textAlign = 'right';
      ctx.font = 'bold 20px -apple-system, "PingFang SC", sans-serif';
      ctx.fillText(money(r.price), x + cardW - 20, y + cardH - 44);
      ctx.textAlign = 'left';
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
        if (lines + 1 >= maxLines) { ctx.fillText(line + '…', x, y + lines * lineHeight); return; }
        ctx.fillText(line, x, y + lines * lineHeight);
        lines += 1;
        line = chars[i];
      } else {
        line = test;
      }
    }
    if (line) ctx.fillText(line, x, y + lines * lineHeight);
  }

  document.addEventListener('DOMContentLoaded', () => { loadAll().catch(() => {}); });
})();
