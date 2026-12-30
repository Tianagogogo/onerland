(function () {
  const STORAGE_KEY = 'onerland_collection_v1';
  const LEDGER_KEY = 'onerland_ledger_v1';
  const CHECKLIST_KEY = 'onerland_checklist_v1';
  const CATEGORIES = [
    { id: 'card', label: '🃏 小卡', short: '小卡', icon: '🃏' },
    { id: 'doll', label: '🧸 棉花娃', short: '棉花娃', icon: '🧸' },
    { id: 'badge', label: '📌 吧唧/立牌', short: '吧唧/立牌', icon: '📌' },
    { id: 'support', label: '🧣 应援物', short: '应援物', icon: '🧣' },
    { id: 'other', label: '📦 其他周边', short: '其他周边', icon: '📦' }
  ];
  const MEMBERS = [
    { id: 'yueyue', label: '岳岳', color: '#9C73EF' },
    { id: 'muziyang', label: '木子洋', color: '#F90092' },
    { id: 'lingchao', label: '灵超', color: '#32B5E1' },
    { id: 'yueyang', label: '洋岳', color: '#9C73EF', colors: ['#9C73EF', '#F90092'] },
    { id: 'lingyue', label: '灵岳', color: '#32B5E1', colors: ['#32B5E1', '#9C73EF'] },
    { id: 'yangling', label: '洋灵', color: '#F90092', colors: ['#F90092', '#32B5E1'] },
    { id: 'group', label: '团款', color: '#DD0514' }
  ];
  const STATUSES = [
    { id: 'owned', label: '✅ 已拥有', short: '已拥有' },
    { id: 'wanted', label: '🔍 求收缺物', short: '求收' },
    { id: 'selling', label: '🔄 待出回血', short: '待出' },
    { id: 'sold', label: '❌ 已售出', short: '已售出' }
  ];
  const LEDGER_CATEGORIES = [
    { id: 'ticket', label: '🎟️ 演出门票', type: 'expense', color: '#DD0514' },
    { id: 'travel', label: '✈️ 机酒交通', type: 'expense', color: '#32B5E1' },
    { id: 'support', label: '💡 应援定制', type: 'expense', color: '#9C73EF' },
    { id: 'other', label: '📦 周边/其他', type: 'expense', color: '#64748B' },
    { id: 'resale', label: '💸 转票/回血收入', type: 'income', color: '#10B981' }
  ];
  const CAT_MAP = Object.fromEntries(CATEGORIES.map(item => [item.id, item]));
  const MEMBER_MAP = Object.fromEntries(MEMBERS.map(item => [item.id, item]));
  const STATUS_MAP = Object.fromEntries(STATUSES.map(item => [item.id, item]));
  const LEDGER_CAT_MAP = Object.fromEntries(LEDGER_CATEGORIES.map(item => [item.id, item]));

  const state = {
    data: { version: 1, items: [], meta: { exportTitle: '', exportContact: '', exportNote: '' }, updatedAt: 0 },
    filters: { status: 'all', category: 'all', member: 'all' },
    editingId: null,
    pendingImage: '',
    imageBusy: false,
    imageToken: 0,
    lastCanvasDataUrl: '',
    activeTab: 'binder'
  };
  const ledgerState = {
    data: { version: 1, entries: [], updatedAt: 0 },
    filters: { year: 'all', month: 'all' }
  };
  const checklistState = {
    data: { version: 1, showId: '', items: [], updatedAt: 0 }
  };

  const $ = id => document.getElementById(id);
  const modal = $('collection-modal');
  const grid = $('collection-grid');
  const editorModal = $('collection-editor-modal');
  const form = $('collection-form');
  const previewModal = $('collection-preview-modal');
  const previewImg = $('collection-preview-img');
  if (!modal || !grid || !editorModal || !form || !previewModal || !previewImg) return;

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  }
  function num(value, fallback) {
    const n = Number(value);
    return Number.isFinite(n) ? n : (fallback || 0);
  }
  function int(value, min, max, fallback) {
    const n = Math.round(num(value, fallback || 0));
    return Math.min(max, Math.max(min, n));
  }
  function money(value) {
    const n = Math.max(0, num(value, 0));
    return n.toFixed(2).replace(/\.00$/, '').replace(/(\.\d)0$/, '$1');
  }
  function yuan(value) {
    const n = num(value, 0);
    return `${n < 0 ? '-¥' : '¥'}${money(Math.abs(n))}`;
  }
  function uid() {
    return `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
  }
  function todayKey() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
  function toast(message, isError) {
    if (isError && typeof window.toastError === 'function') return window.toastError(message);
    if (typeof window.showToast === 'function') return window.showToast(message);
    console.log(message);
  }

  function normalizeItem(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const status = STATUS_MAP[raw.status] ? raw.status : 'owned';
    const category = CAT_MAP[raw.category] ? raw.category : 'other';
    const rawMember = String(raw.member || '').trim();
    const legacyMemberMap = { yueling: 'lingyue', 岳灵: 'lingyue', 岳洋: 'yueyang' };
    const legacyMember = legacyMemberMap[rawMember] || rawMember;
    const member = MEMBER_MAP[legacyMember] ? legacyMember : 'group';
    const name = String(raw.name || '').trim().slice(0, 60) || '未命名藏品';
    let qty = int(raw.qty, 0, 9999, 0);
    let soldQty = int(raw.soldQty, 0, 9999, 0);
    let acquiredQty = int(raw.acquiredQty, 0, 9999, 0);
    if (status === 'sold') {
      if (!soldQty) soldQty = Math.max(1, qty);
      qty = 0;
      acquiredQty = Math.max(acquiredQty, soldQty);
    } else if (status === 'wanted') {
      acquiredQty = 0;
      soldQty = 0;
    } else {
      if (!qty) qty = 1;
      acquiredQty = Math.max(acquiredQty, qty + soldQty);
    }
    const image = typeof raw.image === 'string' && /^data:image\/(?:jpeg|png|webp);base64,/i.test(raw.image) && raw.image.length < 2000000 ? raw.image : '';
    const id = String(raw.id || uid()).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40) || uid();
    const createdAt = int(raw.createdAt, 1, 9999999999999, Date.now());
    const updatedAt = int(raw.updatedAt, 1, 9999999999999, createdAt);
    const dateKeyOf = v => /^\d{4}-\d{2}-\d{2}$/.test(String(v || '').slice(0, 10)) ? String(v).slice(0, 10) : '';
    return {
      id,
      name,
      category,
      member,
      status,
      qty,
      acquiredQty,
      soldQty,
      buyPrice: Math.max(0, num(raw.buyPrice, 0)),
      sellPrice: Math.max(0, num(raw.sellPrice, 0)),
      buyDate: dateKeyOf(raw.buyDate),
      sellDate: dateKeyOf(raw.sellDate),
      note: String(raw.note || '').slice(0, 240),
      image,
      createdAt,
      updatedAt
    };
  }

  function loadData() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.items)) return;
      state.data.items = parsed.items.map(normalizeItem).filter(Boolean);
      state.data.meta = {
        exportTitle: String(parsed.meta && parsed.meta.exportTitle || '').slice(0, 80),
        exportContact: String(parsed.meta && parsed.meta.exportContact || '').slice(0, 80),
        exportNote: String(parsed.meta && parsed.meta.exportNote || '').slice(0, 80)
      };
      state.data.updatedAt = int(parsed.updatedAt, 1, 9999999999999, Date.now());
    } catch (e) {
      console.warn('收藏数据读取失败', e);
    }
  }

  function saveData(showError) {
    state.data.version = 1;
    state.data.updatedAt = Date.now();
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state.data));
      return true;
    } catch (e) {
      if (showError !== false) toast('本地空间不足，建议先导出备份或删除部分带图片的条目', true);
      return false;
    }
  }

  function dateFromTimestamp(value) {
    const d = new Date(num(value, Date.now()));
    if (Number.isNaN(d.getTime())) return todayKey();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function normalizeDateKey(value) {
    const key = String(value || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return todayKey();
    const parsed = new Date(`${key}T12:00:00`);
    return Number.isNaN(parsed.getTime()) ? todayKey() : key;
  }

  function timestampFromDateKey(value) {
    const key = String(value || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return 0;
    const parsed = new Date(`${key}T12:00:00`);
    return Number.isNaN(parsed.getTime()) ? 0 : parsed.getTime();
  }

  function normalizeLedgerEntry(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const category = LEDGER_CAT_MAP[raw.category] ? raw.category : 'other';
    const type = category === 'resale' || raw.type === 'income' ? 'income' : 'expense';
    const amount = Math.min(99999999, Math.max(0, num(raw.amount, 0)));
    const date = normalizeDateKey(raw.date);
    const createdAt = int(raw.createdAt, 1, 9999999999999, Date.now());
    const updatedAt = int(raw.updatedAt, 1, 9999999999999, createdAt);
    const id = String(raw.id || `l${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
    return {
      id: id || `l${Date.now().toString(36)}`,
      category,
      type,
      amount,
      date,
      note: String(raw.note || '').trim().slice(0, 120),
      createdAt,
      updatedAt
    };
  }

  function loadLedgerData() {
    try {
      const raw = window.localStorage.getItem(LEDGER_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.entries)) return;
      ledgerState.data.entries = parsed.entries.map(normalizeLedgerEntry).filter(Boolean);
      ledgerState.data.updatedAt = int(parsed.updatedAt, 1, 9999999999999, Date.now());
    } catch (e) {
      console.warn('账本数据读取失败', e);
    }
  }

  function saveLedgerData(showError) {
    ledgerState.data.version = 1;
    ledgerState.data.updatedAt = Date.now();
    try {
      window.localStorage.setItem(LEDGER_KEY, JSON.stringify(ledgerState.data));
      return true;
    } catch (e) {
      if (showError !== false) toast('本地空间不足，账本保存失败，建议先导出备份', true);
      return false;
    }
  }

  function checklistNormalizeText(value) {
    return String(value || '').trim().toLowerCase().replace(/\s+/g, '');
  }

  function normalizeChecklistItem(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const text = String(raw.text || '').trim().slice(0, 80);
    if (!text) return null;
    return {
      id: String(raw.id || uid()).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40) || uid(),
      text,
      done: Boolean(raw.done)
    };
  }

  function loadChecklistData() {
    try {
      const raw = window.localStorage.getItem(CHECKLIST_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.items)) return;
      checklistState.data.showId = String(parsed.showId || '').slice(0, 80);
      checklistState.data.items = parsed.items.map(normalizeChecklistItem).filter(Boolean);
      checklistState.data.updatedAt = int(parsed.updatedAt, 1, 9999999999999, Date.now());
    } catch (e) {
      console.warn('备忘清单读取失败', e);
    }
  }

  function saveChecklistData(showError) {
    checklistState.data.version = 1;
    checklistState.data.updatedAt = Date.now();
    try {
      window.localStorage.setItem(CHECKLIST_KEY, JSON.stringify(checklistState.data));
      return true;
    } catch (e) {
      if (showError !== false) toast('本地空间不足，备忘清单保存失败', true);
      return false;
    }
  }

  function checklistShowRecords() {
    const app = (typeof window !== 'undefined' && window.AppState) || (typeof AppState !== 'undefined' ? AppState : {});
    const pool = [
      ...(app.cloudTickets || []),
      ...(app.cloudArchives || []),
      ...(Array.isArray(app.shows) ? app.shows : [])
    ];
    const seen = new Set();
    return pool.map(item => {
      const date = String(item.show_date || item.showDate || item.date || '').slice(0, 10);
      const city = String(item.city || '').trim();
      const title = String(item.title || city || '未命名场次').trim();
      const id = String(item.cloudId || item.id || `${title}|${date}|${city}`);
      const key = `${id}|${title}|${date}|${city}`;
      if (!title || seen.has(key)) return null;
      seen.add(key);
      return { id, title, date, city, venue: String(item.venue || '').trim() };
    }).filter(Boolean);
  }

  function checklistSelectedShow() {
    const showId = checklistState.data.showId;
    if (!showId) return null;
    return checklistShowRecords().find(item => item.id === showId) || null;
  }

  function checklistProgress() {
    const total = checklistState.data.items.length;
    const done = checklistState.data.items.filter(item => item.done).length;
    return { total, done };
  }

  function checklistSummaryText() {
    const { total, done } = checklistProgress();
    const show = checklistSelectedShow();
    const showText = show ? ` · 关联 ${show.date} ${show.city || show.title}` : '';
    return `观演备忘清单已备齐 ${done} / ${total} 项${showText}，可勾选必带物品、导入演出模板并随本机备份恢复。`;
  }

  function renderChecklist() {
    const select = $('checklist-show-select');
    const records = checklistShowRecords();
    if (select) {
      const current = checklistState.data.showId;
      select.innerHTML = `<option value="">不关联场次</option>` + records.map(show => {
        const label = `${show.date} ${show.city || ''} · ${show.title}`.trim();
        const safe = esc(label);
        return `<option value="${esc(show.id)}"${show.id === current ? ' selected' : ''}>${safe}</option>`;
      }).join('');
    }

    const progress = checklistProgress();
    const progressText = $('checklist-progress-text');
    const progressBar = $('checklist-progress-bar');
    if (progressText) progressText.textContent = `已备齐 ${progress.done} / ${progress.total} 项`;
    if (progressBar) progressBar.style.width = progress.total ? `${Math.round(progress.done / progress.total * 100)}%` : '0%';
    const showHint = $('checklist-show-hint');
    const selectedShow = checklistSelectedShow();
    if (showHint) showHint.textContent = selectedShow ? `${selectedShow.date} ${selectedShow.city || selectedShow.title}` : '';

    const list = $('checklist-list');
    if (!list) return;
    if (!checklistState.data.items.length) {
      list.innerHTML = `<div class="checklist-empty">还没有待办项，可先选择上方模板一键导入，或添加自己的观演必带物品。</div>`;
      return;
    }
    const pending = checklistState.data.items.filter(item => !item.done);
    const completed = checklistState.data.items.filter(item => item.done);
    const rows = [...pending, ...completed].map(item => `
      <div class="checklist-row${item.done ? ' is-done' : ''}" data-checklist-id="${esc(item.id)}">
        <label class="checklist-check">
          <input type="checkbox" data-checklist-toggle="${esc(item.id)}"${item.done ? ' checked' : ''} aria-label="勾选 ${esc(item.text)}">
          <span>${esc(item.text)}</span>
        </label>
        <button type="button" class="checklist-delete" data-checklist-delete="${esc(item.id)}" aria-label="删除 ${esc(item.text)}">×</button>
      </div>`).join('');
    list.innerHTML = rows;
  }

  function addChecklistItem(text) {
    const clean = String(text || '').trim().slice(0, 80);
    if (!clean) return;
    const norm = checklistNormalizeText(clean);
    if (checklistState.data.items.some(item => checklistNormalizeText(item.text) === norm)) {
      toast('这项已在清单中');
      return;
    }
    checklistState.data.items.push({ id: uid(), text: clean, done: false });
    saveChecklistData(false);
    renderChecklist();
  }

  function mergeChecklistTemplate(texts) {
    const existing = checklistState.data.items.map(item => checklistNormalizeText(item.text));
    texts.forEach(text => {
      const norm = checklistNormalizeText(text);
      if (!existing.includes(norm)) {
        checklistState.data.items.push({ id: uid(), text, done: false });
        existing.push(norm);
      }
    });
    saveChecklistData(false);
    renderChecklist();
    toast('模板已合并到备忘清单');
  }

  function resetChecklistChecks() {
    checklistState.data.items.forEach(item => { item.done = false; });
    saveChecklistData(false);
    renderChecklist();
    toast('勾选状态已重置，物品仍保留在清单中');
  }

  const CHECKLIST_TEMPLATES = {
    indoor: ['身份证/实体票', '满电充电宝+数据线', '官方应援棒+备用电池', '纸巾/湿巾', '润喉糖/小瓶水', '折叠袋'],
    outdoor: ['身份证/实体票', '满电充电宝+数据线', '官方应援棒+备用电池', '纸巾/湿巾', '润喉糖/小瓶水', '折叠袋', '防晒/墨镜', '折叠雨衣', '一次性坐垫/野餐垫', '驱蚊贴', '便携小风扇']
  };

  function deleteChecklistItem(id) {
    checklistState.data.items = checklistState.data.items.filter(item => item.id !== id);
    saveChecklistData(false);
    renderChecklist();
  }

  function collectionLedgerEntries() {
    const entries = [];
    state.data.items.forEach(item => {
      if (!item || item.status === 'wanted') return;
      const acquired = Math.max(0, item.acquiredQty || item.qty || 0);
      if (item.buyPrice > 0 && acquired > 0) {
        const buyDate = item.buyDate || dateFromTimestamp(item.createdAt);
        const buyStamp = timestampFromDateKey(buyDate) || item.createdAt || Date.now();
        entries.push({
          id: `col-buy-${item.id}`,
          category: 'other',
          type: 'expense',
          amount: item.buyPrice * acquired,
          date: buyDate,
          note: `卡册买入 · ${item.name} ×${acquired}`,
          createdAt: buyStamp,
          updatedAt: buyStamp,
          source: 'collection',
          sourceLabel: '卡册联动',
          itemId: item.id,
          locked: true
        });
      }
      const sold = Math.max(0, item.soldQty || 0);
      if (item.sellPrice > 0 && sold > 0) {
        const sellDate = item.sellDate || dateFromTimestamp(item.updatedAt);
        const sellStamp = timestampFromDateKey(sellDate) || item.updatedAt || item.createdAt || Date.now();
        entries.push({
          id: `col-sold-${item.id}`,
          category: 'other',
          type: 'income',
          amount: item.sellPrice * sold,
          date: sellDate,
          note: `卡册回血 · ${item.name} ×${sold}`,
          createdAt: sellStamp,
          updatedAt: sellStamp,
          source: 'collection',
          sourceLabel: '卡册联动',
          itemId: item.id,
          locked: true
        });
      }
    });
    return entries;
  }

  function manualLedgerEntries() {
    return ledgerState.data.entries.map(entry => ({
      ...entry,
      source: 'manual',
      sourceLabel: '手动记账',
      locked: false
    }));
  }

  function combinedLedgerEntries() {
    return manualLedgerEntries().concat(collectionLedgerEntries());
  }

  function ledgerFilteredEntries() {
    const year = ledgerState.filters.year;
    const month = ledgerState.filters.month;
    return combinedLedgerEntries()
      .filter(entry => year === 'all' || entry.date.slice(0, 4) === year)
      .filter(entry => month === 'all' || entry.date.slice(5, 7) === String(month).padStart(2, '0'))
      .slice()
      .sort((a, b) => {
        if (a.date !== b.date) return a.date < b.date ? 1 : -1;
        return (b.createdAt || 0) - (a.createdAt || 0);
      });
  }

  function ledgerTotals(entries) {
    let expense = 0;
    let income = 0;
    entries.forEach(entry => {
      if (entry.type === 'income') income += entry.amount;
      else expense += entry.amount;
    });
    return { expense, income, net: expense - income };
  }

  function ledgerCategoryLabel(entry) {
    if (entry.source === 'collection') return entry.type === 'income' ? '🎒 卡册回血' : '📦 卡册买入';
    const category = LEDGER_CAT_MAP[entry.category] || LEDGER_CAT_MAP.other;
    return category.label;
  }

  function ledgerCategoryColor(entry) {
    if (entry.source === 'collection') return entry.type === 'income' ? '#D97706' : '#64748B';
    const category = LEDGER_CAT_MAP[entry.category] || LEDGER_CAT_MAP.other;
    return category.color;
  }

  function inToolMode() {
    return document.body.classList.contains('tool-mode') || (typeof window.isToolMode === 'function' && window.isToolMode());
  }

  function memberDisplayName(item) {
    if (inToolMode()) return String(item && item.customMember || '').trim() || '通用';
    const member = MEMBER_MAP[item && item.member] || MEMBER_MAP.group;
    return member.label;
  }

  function memberColors(item) {
    if (inToolMode()) return null;
    const member = MEMBER_MAP[item.member] || MEMBER_MAP.group;
    return Array.isArray(member.colors) && member.colors.length > 1 ? member.colors : null;
  }

  function memberColor(item) {
    if (inToolMode()) return '#64748b';
    const member = MEMBER_MAP[item.member] || MEMBER_MAP.group;
    if (member.id === 'group') {
      try {
        if (typeof ARTIST_COLORS !== 'undefined') {
          const config = ARTIST_COLORS['ONER'] || ARTIST_COLORS['团款'];
          if (config && config.hex) return config.hex;
        }
      } catch (e) { /* fallback below */ }
    }
    return member.color;
  }

  function itemQty(item) {
    return item.status === 'sold' ? Math.max(1, item.soldQty || 0) : Math.max(0, item.qty || 0);
  }

  function totals() {
    let owned = 0;
    let wanted = 0;
    let selling = 0;
    let buy = 0;
    let recovered = 0;
    state.data.items.forEach(item => {
      if (item.status === 'owned' || item.status === 'selling') owned += item.qty;
      if (item.status === 'wanted') wanted += item.qty;
      if (item.status === 'selling') selling += item.qty;
      if (item.status !== 'wanted') buy += item.buyPrice * (item.acquiredQty || item.qty || 0);
      recovered += item.sellPrice * (item.soldQty || 0);
    });
    return { owned, wanted, selling, net: buy - recovered };
  }

  function filteredItems() {
    return state.data.items
      .filter(item => state.filters.status === 'all' || item.status === state.filters.status)
      .filter(item => state.filters.category === 'all' || item.category === state.filters.category)
      .filter(item => state.filters.member === 'all' || item.member === state.filters.member)
      .slice()
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  }

  function renderStats() {
    const data = totals();
    const set = (id, value) => { const node = $(id); if (node) node.textContent = value; };
    set('collection-stat-owned', String(data.owned));
    set('collection-stat-wanted', String(data.wanted));
    set('collection-stat-selling', String(data.selling));
    set('collection-stat-net', yuan(data.net));
  }

  function cardPrice(item) {
    const qty = itemQty(item);
    if (item.status === 'selling' && item.sellPrice > 0) return `¥${money(item.sellPrice)} ×${qty}`;
    if (item.status === 'selling') return `待定价 ×${qty}`;
    if (item.status === 'sold' && item.sellPrice > 0) return `¥${money(item.sellPrice)} ×${qty}`;
    return '';
  }

  function renderCard(item) {
    const category = CAT_MAP[item.category] || CAT_MAP.other;
    const member = MEMBER_MAP[item.member] || MEMBER_MAP.group;
    const status = STATUS_MAP[item.status] || STATUS_MAP.owned;
    const color = memberColor(item);
    const colors = memberColors(item);
    const memberStyle = colors
      ? `color:#fff;background:linear-gradient(135deg, ${colors[0]} 0%, ${colors[0]} 48%, ${colors[1]} 52%, ${colors[1]} 100%);border-color:rgba(255,255,255,0.72);box-shadow:0 2px 6px ${colors[0]}55`
      : `color:${color};background:${color}18;border-color:${color}55`;
    const qty = itemQty(item);
    const price = cardPrice(item);
    const sold = item.status === 'sold';
    const wanted = item.status === 'wanted';
    const canAdjust = !sold && !wanted && item.qty > 0;
    return `<article class="collection-card is-${esc(item.status)}" data-id="${esc(item.id)}">
      <div class="collection-card-media">
        ${item.image ? `<img src="${esc(item.image)}" alt="${esc(item.name)}" loading="lazy">` : `<div class="collection-placeholder">${category.icon}</div>`}
        <div class="collection-card-badges">
          <span class="collection-badge is-category">${esc(category.short)}</span>
          <span class="collection-badge is-member${colors ? ' is-duo' : ''}" style="${memberStyle}">${esc(memberDisplayName(item))}</span>
        </div>
        ${price ? `<span class="collection-price-tag">${esc(price)}</span>` : ''}
        ${sold ? '<span class="collection-sold-stamp"><b>已出</b><small>SOLD</small></span>' : ''}
      </div>
      <div class="collection-card-body">
        <h4 title="${esc(item.name)}">${esc(item.name)}</h4>
        <div class="collection-card-meta">${esc(status.short)} · ×${qty}</div>
        ${item.note ? `<p class="collection-card-note" title="${esc(item.note)}">${esc(item.note)}</p>` : ''}
        <div class="collection-card-actions">
          ${canAdjust ? `<button type="button" data-collection-action="minus" data-id="${esc(item.id)}" title="库存 -1">−1</button>` : ''}
          ${canAdjust ? `<button type="button" class="is-sell" data-collection-action="sold" data-id="${esc(item.id)}" title="一键标为已售出">售出</button>` : ''}
          ${!sold && !wanted ? `<button type="button" data-collection-action="out" data-id="${esc(item.id)}" title="从这张卡一键出物">出物</button>` : ''}
          <button type="button" data-collection-action="edit" data-id="${esc(item.id)}" title="编辑条目" aria-label="编辑 ${esc(item.name)}">✎</button>
        </div>
      </div>
    </article>`;
  }

  function renderGrid() {
    const items = filteredItems();
    if (!state.data.items.length) {
      grid.innerHTML = `<div class="collection-empty">
        <div class="collection-empty-icon">🎒</div>
        <h3>盘点箱还是空的</h3>
        <p>把小卡、棉花娃、吧唧、立牌和应援物都收进来。图片只压缩保存在当前浏览器，不上传服务器。</p>
        <button type="button" data-collection-action="add">＋ 录入第一件藏品</button>
      </div>`;
      return;
    }
    if (!items.length) {
      grid.innerHTML = `<div class="collection-empty">
        <div class="collection-empty-icon">🔎</div>
        <h3>没有匹配的条目</h3>
        <p>换一个状态、品类或成员标签试试。</p>
        <button type="button" data-collection-action="reset-filters">清除筛选</button>
      </div>`;
      return;
    }
    grid.innerHTML = items.map(renderCard).join('');
  }

  function syncFilterControls() {
    const status = $('collection-filter-status');
    const category = $('collection-filter-category');
    const member = $('collection-filter-member');
    if (status) status.value = state.filters.status;
    if (category) category.value = state.filters.category;
    if (member) member.value = state.filters.member;
  }

  function syncExportFields() {
    const title = $('collection-export-title');
    const contact = $('collection-export-contact');
    const note = $('collection-export-note');
    if (title) title.value = state.data.meta.exportTitle || '';
    if (contact) contact.value = state.data.meta.exportContact || '';
    if (note) note.value = state.data.meta.exportNote || '';
  }

  function renderLedgerStats() {
    const set = (id, value) => { const node = $(id); if (node) node.textContent = value; };
    const allEntries = combinedLedgerEntries();
    const allTotals = ledgerTotals(allEntries);
    const currentYear = String(new Date().getFullYear());
    const selectedYear = ledgerState.filters.year === 'all' ? currentYear : ledgerState.filters.year;
    const annualTotals = ledgerTotals(allEntries.filter(entry => entry.date.slice(0, 4) === selectedYear));
    const ticketCount = allEntries.filter(entry => entry.source === 'manual' && entry.category === 'ticket' && entry.type === 'expense').length;
    set('ledger-stat-year-label', `${selectedYear} 年支出`);
    set('ledger-stat-year', yuan(annualTotals.expense));
    set('ledger-stat-expense', yuan(allTotals.expense));
    set('ledger-stat-income', yuan(allTotals.income));
    set('ledger-stat-net', yuan(allTotals.net));
    set('ledger-stat-average', ticketCount ? yuan(allTotals.expense / ticketCount) : '¥0');
    set('ledger-stat-ticket-count', `${ticketCount} 场门票`);
  }

  function renderLedgerBars(entries) {
    const bars = $('ledger-bars');
    if (!bars) return;
    const expenseEntries = entries.filter(entry => entry.type === 'expense');
    const total = expenseEntries.reduce((sum, entry) => sum + entry.amount, 0);
    const rows = LEDGER_CATEGORIES.filter(category => category.type === 'expense').map(category => {
      const amount = expenseEntries.filter(entry => entry.category === category.id).reduce((sum, entry) => sum + entry.amount, 0);
      const percent = total > 0 ? Math.round((amount / total) * 100) : 0;
      return `<div class="ledger-bar-row">
        <span class="ledger-bar-label">${esc(category.label)}</span>
        <div class="ledger-bar-track"><i style="width:${percent}%;background:${category.color}"></i></div>
        <b>${yuan(amount)} · ${percent}%</b>
      </div>`;
    }).join('');
    bars.innerHTML = `<div class="ledger-section-head"><span>分类支出占比</span><small>当前筛选 ${expenseEntries.length} 笔支出</small></div>
      ${total > 0 ? rows : '<div class="ledger-empty-line">当前筛选暂无支出，卡册买入会自动归入「周边/其他」。</div>'}`;
  }

  function renderLedgerList(entries) {
    const list = $('ledger-list');
    if (!list) return;
    const totals = ledgerTotals(entries);
    if (!entries.length) {
      const hasAny = combinedLedgerEntries().length > 0;
      list.innerHTML = `<div class="ledger-empty">
        <div class="ledger-empty-icon">${hasAny ? '🔎' : '💰'}</div>
        <h4>${hasAny ? '当前筛选没有流水' : '账本还是空的'}</h4>
        <p>${hasAny ? '换一个年份或月份看看，卡册联动流水也会按日期筛选。' : '在卡册录入买入或售出后会自动生成流水，也可以手动记录门票、机酒和应援开销。'}</p>
        <button type="button" data-ledger-action="${hasAny ? 'reset' : 'add'}">${hasAny ? '清除筛选' : '＋ 记第一笔'}</button>
      </div>`;
      return;
    }
    const rows = entries.map(entry => {
      const color = ledgerCategoryColor(entry);
      const amount = `${entry.type === 'income' ? '+' : '-'}${yuan(entry.amount)}`;
      const action = entry.locked
        ? '<span class="ledger-lock" title="来自卡册，请到卡册中修改">🔒</span>'
        : `<button type="button" class="ledger-delete" data-ledger-action="delete" data-id="${esc(entry.id)}" aria-label="删除这笔流水">×</button>`;
      return `<article class="ledger-row is-${entry.type}">
        <i class="ledger-row-dot" style="background:${color}"></i>
        <div class="ledger-row-main">
          <div class="ledger-row-title"><b>${esc(ledgerCategoryLabel(entry))}</b><span class="ledger-source ${entry.source === 'collection' ? 'is-collection' : ''}">${esc(entry.sourceLabel)}</span></div>
          <p>${esc(entry.date)}${entry.note ? ` · ${esc(entry.note)}` : ''}</p>
        </div>
        <strong class="ledger-row-amount">${amount}</strong>
        ${action}
      </article>`;
    }).join('');
    list.innerHTML = `<div class="ledger-section-head"><span>账本流水</span><small>${entries.length} 笔 · 支出 ${yuan(totals.expense)} · 回血 ${yuan(totals.income)}</small></div>${rows}`;
  }

  function renderLedger() {
    const list = $('ledger-list');
    if (!list) return;
    const entries = ledgerFilteredEntries();
    renderLedgerStats();
    renderLedgerBars(entries);
    renderLedgerList(entries);
    const summary = $('ledger-filter-summary');
    if (summary) {
      const totals = ledgerTotals(entries);
      const period = ledgerState.filters.year === 'all' ? '全部年份' : `${ledgerState.filters.year} 年`;
      const month = ledgerState.filters.month === 'all' ? '' : ` ${ledgerState.filters.month} 月`;
      summary.textContent = `${period}${month} · ${entries.length} 笔 · 支出 ${yuan(totals.expense)} · 回血 ${yuan(totals.income)}`;
    }
  }

  function syncLedgerFilters() {
    const yearSelect = $('ledger-filter-year');
    const monthSelect = $('ledger-filter-month');
    const currentYear = String(new Date().getFullYear());
    const years = Array.from(new Set(combinedLedgerEntries().map(entry => entry.date.slice(0, 4)).concat(currentYear)))
      .filter(year => /^\d{4}$/.test(year))
      .sort((a, b) => b.localeCompare(a));
    if (ledgerState.filters.year !== 'all' && !years.includes(ledgerState.filters.year)) ledgerState.filters.year = 'all';
    if (ledgerState.filters.month !== 'all' && !/^(?:[1-9]|1[0-2])$/.test(ledgerState.filters.month)) ledgerState.filters.month = 'all';
    if (yearSelect) {
      yearSelect.innerHTML = '<option value="all">全部年份</option>' + years.map(year => `<option value="${year}">${year} 年</option>`).join('');
      yearSelect.value = ledgerState.filters.year;
    }
    if (monthSelect) monthSelect.value = ledgerState.filters.month;
  }


  // ================= ✅ 图鉴打勾（纯本地） =================
  function guideAdminAllowed() {
    // 图鉴打勾本批下线：管理员状态也不展示入口
    return false;
  }
  function syncGuideAdminVisibility() {
    const allowed = guideAdminAllowed();
    const tab = $('collection-tab-guide');
    if (tab) tab.classList.toggle('hidden', !allowed);
    if (!allowed && state.activeTab === 'guide') state.activeTab = 'binder';
    const pane = $('guide-pane');
    if (pane) pane.classList.toggle('hidden', !allowed || state.activeTab !== 'guide');
  }
  function refreshAdminOnlyBatchFeatures() {
    syncGuideAdminVisibility();
    try { if (typeof window.refreshMediaArchiveAdminView === 'function') window.refreshMediaArchiveAdminView(); } catch (e) { /* ignore */ }
    try { if (typeof window.refreshFullBackupAdminVisibility === 'function') window.refreshFullBackupAdminVisibility(); } catch (e) { /* ignore */ }
    try { if (typeof window.refreshZeroCommentAdminEntries === 'function') window.refreshZeroCommentAdminEntries(); } catch (e) { /* ignore */ }
  }
  window.refreshAdminOnlyBatchFeatures = refreshAdminOnlyBatchFeatures;

  const GUIDE_KEY = 'onerland_illustrated_guide_v1';
  const GUIDE_DEFAULT = [
    { id: 'album-universe', cat: 'album', name: '《宇宙蹦迪指南》' },
    { id: 'album-mirror', cat: 'album', name: '《镜象马戏团》' },
    { id: 'album-extreme', cat: 'album', name: '《Sweet Punch》' },
    { id: 'album-oner', cat: 'album', name: '《ONER》' },
    { id: 'album-ball', cat: 'album', name: '《舞会》' },
    { id: 'album-dragon', cat: 'album', name: '《九天狂龙》' },
    { id: 'album-heart', cat: 'album', name: '《心之所向》' },
    { id: 'album-wave', cat: 'album', name: '《恶浪》' },
    { id: 'album-summer', cat: 'album', name: '《SUMMER TIME SPECIAL EP》' },
    { id: 'card-yue', cat: 'card', name: '岳岳小卡' },
    { id: 'card-yang', cat: 'card', name: '木子洋小卡' },
    { id: 'card-ling', cat: 'card', name: '灵超小卡' },
    { id: 'card-group', cat: 'card', name: '团款小卡' },
    { id: 'card-duo', cat: 'card', name: '双人款小卡' },
    { id: 'card-secret', cat: 'card', name: '隐藏款小卡' },
    { id: 'merch-lightstick', cat: 'merch', name: '应援棒' },
    { id: 'merch-towel', cat: 'merch', name: '应援毛巾' },
    { id: 'merch-badge', cat: 'merch', name: '徽章 / 吧唧' },
    { id: 'merch-stand', cat: 'merch', name: '亚克力立牌' },
    { id: 'merch-bag', cat: 'merch', name: '帆布袋' },
    { id: 'merch-photobook', cat: 'merch', name: '写真集 / 专辑周边' }
  ];
  const GUIDE_CATS = [
    { id: 'album', label: '💿 专辑' },
    { id: 'card', label: '🃏 小卡' },
    { id: 'merch', label: '🧸 周边' }
  ];
  const GUIDE_STATUS = [
    { id: 'have', label: '我有', mark: '✓' },
    { id: 'miss', label: '我没有', mark: '○' },
    { id: 'like', label: '我喜欢', mark: '♡' }
  ];
  const guideState = { items: GUIDE_DEFAULT.map(x => Object.assign({ status: 'miss', custom: false }, x)) };
  function loadGuideData() {
    try {
      const raw = JSON.parse(localStorage.getItem(GUIDE_KEY) || 'null');
      if (raw && Array.isArray(raw.items)) {
        const saved = new Map(raw.items.map(x => [String(x.id), x]));
        const merged = GUIDE_DEFAULT.map(base => {
          const hit = saved.get(base.id);
          return Object.assign({}, base, { status: GUIDE_STATUS.some(s => s.id === (hit && hit.status)) ? hit.status : 'miss' });
        });
        raw.items.filter(x => x && x.custom && x.id && x.name).forEach(x => {
          merged.push({ id: String(x.id), cat: GUIDE_CATS.some(c => c.id === x.cat) ? x.cat : 'merch', name: String(x.name).slice(0, 40), status: GUIDE_STATUS.some(s => s.id === x.status) ? x.status : 'miss', custom: true });
        });
        guideState.items = merged;
      }
    } catch (e) { /* 损坏时回退默认清单 */ }
  }
  function saveGuideData() {
    try { localStorage.setItem(GUIDE_KEY, JSON.stringify({ version: 1, items: guideState.items, updatedAt: Date.now() })); } catch (e) { /* ignore */ }
  }
  function renderGuide() {
    if (!guideAdminAllowed()) return;
    const wrap = $('guide-categories');
    const summary = $('guide-summary');
    if (!wrap) return;
    const have = guideState.items.filter(x => x.status === 'have').length;
    const like = guideState.items.filter(x => x.status === 'like').length;
    if (summary) summary.textContent = `已有 ${have} · 喜欢 ${like} · 共 ${guideState.items.length}`;
    wrap.innerHTML = GUIDE_CATS.map(cat => {
      const rows = guideState.items.filter(x => x.cat === cat.id);
      return `<section class="guide-cat">
        <div class="guide-cat-head"><strong>${cat.label}</strong><span>${rows.length} 项</span></div>
        <div class="guide-list">${rows.map(item => `<div class="guide-row">
          <span class="guide-name">${esc(item.name)}</span>
          <span class="guide-actions">${GUIDE_STATUS.map(st => `<button type="button" class="guide-btn is-${st.id}${item.status === st.id ? ' is-on' : ''}" data-guide-status="${st.id}" data-guide-id="${esc(item.id)}" aria-pressed="${item.status === st.id}">${st.mark} ${st.label}</button>`).join('')}${item.custom ? `<button type="button" class="guide-del" data-guide-del="${esc(item.id)}" aria-label="删除 ${esc(item.name)}">×</button>` : ''}</span>
        </div>`).join('') || '<div class="guide-empty">还没有条目，下面添加一条吧。</div>'}</div>
      </section>`;
    }).join('');
  }
  function toggleGuideStatus(id, status) {
    const item = guideState.items.find(x => x.id === String(id));
    if (!item || !GUIDE_STATUS.some(s => s.id === status)) return;
    item.status = status;
    saveGuideData();
    renderGuide();
  }
  function addGuideItem(cat, name) {
    const clean = String(name || '').trim().slice(0, 40);
    const targetCat = GUIDE_CATS.some(c => c.id === cat) ? cat : 'merch';
    if (!clean) { toast('先写一个条目名称', true); return; }
    if (guideState.items.some(x => x.cat === targetCat && x.name === clean)) { toast('清单里已经有这一条了', true); return; }
    guideState.items.push({ id: `g${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, cat: targetCat, name: clean, status: 'miss', custom: true });
    saveGuideData();
    renderGuide();
    toast('已添加');
  }
  function deleteGuideItem(id) {
    const item = guideState.items.find(x => x.id === String(id));
    if (!item || !item.custom) return;
    guideState.items = guideState.items.filter(x => x.id !== item.id);
    saveGuideData();
    renderGuide();
  }

  function applyCollectionTab() {
    const active = state.activeTab;
    const binderBtn = $('collection-tab-binder');
    const ledgerBtn = $('collection-tab-ledger');
    const checklistBtn = $('collection-tab-checklist');
    const binderPane = $('collection-pane');
    const ledgerPane = $('ledger-pane');
    const checklistPane = $('checklist-pane');
    if (binderBtn) {
      binderBtn.classList.toggle('is-active', active === 'binder');
      binderBtn.setAttribute('aria-selected', String(active === 'binder'));
    }
    if (ledgerBtn) {
      ledgerBtn.classList.toggle('is-active', active === 'ledger');
      ledgerBtn.setAttribute('aria-selected', String(active === 'ledger'));
    }
    if (checklistBtn) {
      checklistBtn.classList.toggle('is-active', active === 'checklist');
      checklistBtn.setAttribute('aria-selected', String(active === 'checklist'));
    }
    if (binderPane) binderPane.classList.toggle('hidden', active !== 'binder');
    if (ledgerPane) ledgerPane.classList.toggle('hidden', active !== 'ledger');
    if (checklistPane) checklistPane.classList.toggle('hidden', active !== 'checklist');
    const walletBtn = $('collection-tab-wallet');
    const walletPane = $('wallet-pane');
    if (walletBtn) {
      walletBtn.classList.toggle('is-active', active === 'wallet');
      walletBtn.setAttribute('aria-selected', String(active === 'wallet'));
    }
    if (walletPane) walletPane.classList.toggle('hidden', active !== 'wallet');
    const guideBtn = $('collection-tab-guide');
    const guidePane = $('guide-pane');
    const guideAllowed = guideAdminAllowed();
    if (guideBtn) {
      guideBtn.classList.toggle('hidden', !guideAllowed);
      guideBtn.classList.toggle('is-active', guideAllowed && active === 'guide');
      guideBtn.setAttribute('aria-selected', String(guideAllowed && active === 'guide'));
    }
    if (guidePane) guidePane.classList.toggle('hidden', !(guideAllowed && active === 'guide'));
  }

  // 🎟️ 票根收纳：把票夹记录以清单形式嵌进卡册弹窗
  function walletRecordList() {
    const list = typeof window.getTicketWalletRecords === 'function' ? window.getTicketWalletRecords() : [];
    return (Array.isArray(list) ? list.slice() : []).sort((a, b) => String(b.showDate || '').localeCompare(String(a.showDate || '')));
  }

  function renderWalletPane() {
    const wrap = $('wallet-pane-list');
    const summary = $('wallet-pane-summary');
    if (!wrap) return;
    const list = walletRecordList();
    if (summary) {
      const paid = list.reduce((sum, r) => sum + (Number(r.price) > 0 ? Number(r.price) : 0), 0);
      summary.textContent = list.length
        ? `共 ${list.length} 张 · 票面合计 ¥${paid.toFixed(paid % 1 === 0 ? 0 : 2)}`
        : '共 0 张';
    }
    if (!list.length) {
      wrap.innerHTML = '<div class="wallet-pane-empty">还没有票根。点上方「打开票夹」导入大麦 / 猫眼 / 秀动的票，或直接制票。</div>';
      return;
    }
    wrap.innerHTML = list.map(record => {
      const price = Number(record.price) > 0 ? `¥${Number(record.price).toFixed(Number(record.price) % 1 === 0 ? 0 : 2)}` : '未填票价';
      const thumb = record.thumb
        ? `<img class="wallet-row-thumb" src="${record.thumb}" alt="">`
        : '<div class="wallet-row-thumb is-empty">🎟️</div>';
      return `
        <div class="wallet-row">
          ${thumb}
          <div class="wallet-row-main">
            <div class="wallet-row-title">${esc(record.showTitle || '未命名场次')}</div>
            <div class="wallet-row-meta">${esc([record.showDate, (typeof window.cleanVenueText === 'function' ? window.cleanVenueText(record.venue) : record.venue), record.platform, record.seat].filter(Boolean).join(' · ') || '—')}</div>
            <div class="wallet-row-foot">
              <span class="wallet-row-price">${price}</span>
              <span class="wallet-row-acts">
                <button type="button" class="wallet-row-btn" onclick="accountWalletRecordToLedger('${record.id}')">计入账本</button>
                <button type="button" class="wallet-row-btn is-ghost" onclick="editTicketWalletRecord('${record.id}')">编辑</button>
              </span>
            </div>
          </div>
        </div>`;
    }).join('');
  }

  function accountWalletRecordToLedger(id) {
    const record = walletRecordList().find(r => String(r.id) === String(id));
    if (!record) return;
    if (!(Number(record.price) > 0)) {
      toast('这张票没填票价，先编辑补上再计入', true);
      return;
    }
    if (typeof window.syncRecordToLedger !== 'function') return;
    const result = window.syncRecordToLedger(record);
    if (result === 'added' || result === 'updated') {
      // 票夹直接写的是 localStorage，这里要重新载入内存账本再渲染
      loadLedgerData();
      syncLedgerFilters();
      renderLedger();
      renderWalletPane();
      toast(result === 'added' ? '已计入账本' : '账本流水已更新');
    } else if (result === 'skip') {
      toast('这张票没有可计入的票价', true);
    } else {
      toast('账本写入失败，请稍后再试', true);
    }
  }
  window.renderWalletPane = renderWalletPane;
  window.accountWalletRecordToLedger = accountWalletRecordToLedger;

  function switchCollectionTab(tab) {
    if (tab === 'guide' && !guideAdminAllowed()) tab = 'binder';
    state.activeTab = tab === 'ledger' || tab === 'checklist' || tab === 'wallet' ? tab : 'binder';
    applyCollectionTab();
    if (state.activeTab === 'ledger') {
      syncLedgerFilters();
      renderLedger();
    } else if (state.activeTab === 'checklist') {
      renderChecklist();
    } else if (state.activeTab === 'wallet') {
      renderWalletPane();
    } else if (state.activeTab === 'guide') {
      renderGuide();
    } else {
      renderStats();
      renderGrid();
    }
  }

  // 🔗 复制当前 Tab 的直达链接（卡册 / 账本）
  function copyCollectionDirectLink() {
    const base = `${window.location.origin}${window.location.pathname}`;
    const tab = state.activeTab === 'ledger' || state.activeTab === 'checklist' || state.activeTab === 'wallet' ? state.activeTab : 'binder';
    const url = `${base}?open=${tab}`;
    const tip = '已复制直达链接，用浏览器打开后点「添加到主屏幕」即可放桌面';
    const done = () => { if (typeof showToast === 'function') showToast(`🔗 ${tip}`); };
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).then(done).catch(() => fallback());
      } else {
        fallback();
      }
    } catch (e) { fallback(); }
    function fallback() {
      try {
        const ta = document.createElement('textarea');
        ta.value = url;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
        done();
      } catch (err) {
        if (typeof toastError === 'function') toastError(`复制失败，请手动打开：${url}`);
      }
    }
  }

  function openLedgerForm() {
    const panel = $('ledger-form');
    if (!panel) return;
    panel.classList.remove('hidden');
    const date = $('ledger-date');
    if (date && !date.value) date.value = todayKey();
    const toggle = $('ledger-add-toggle');
    if (toggle) toggle.textContent = '收起记账';
    const amount = $('ledger-amount');
    if (amount) window.setTimeout(() => amount.focus(), 20);
  }

  function closeLedgerForm(reset) {
    const panel = $('ledger-form');
    if (panel) {
      panel.classList.add('hidden');
      if (reset && panel.reset) panel.reset();
    }
    const toggle = $('ledger-add-toggle');
    if (toggle) toggle.textContent = '＋ 记一笔';
  }

  function submitLedgerEntry(event) {
    event.preventDefault();
    const category = LEDGER_CAT_MAP[$('ledger-category') && $('ledger-category').value] ? $('ledger-category').value : 'other';
    const amount = Math.min(99999999, Math.max(0, num($('ledger-amount') && $('ledger-amount').value, 0)));
    if (!(amount > 0)) {
      toast('请填写大于 0 的金额', true);
      const input = $('ledger-amount');
      if (input) input.focus();
      return;
    }
    const date = normalizeDateKey($('ledger-date') && $('ledger-date').value);
    const note = String($('ledger-note') && $('ledger-note').value || '').trim().slice(0, 120);
    const now = Date.now();
    ledgerState.data.entries.push({
      id: `l${now.toString(36)}${Math.random().toString(36).slice(2, 7)}`,
      category,
      type: category === 'resale' ? 'income' : 'expense',
      amount,
      date,
      note,
      createdAt: now,
      updatedAt: now
    });
    saveLedgerData();
    closeLedgerForm(true);
    syncLedgerFilters();
    renderLedger();
    toast(category === 'resale' ? '回血收入已记账' : '这笔开销已记账');
  }

  async function deleteLedgerEntry(id) {
    const entry = ledgerState.data.entries.find(item => item.id === id);
    if (!entry) return;
    if (!await confirmModal('确认删除这笔手动流水？此操作不可撤销。', { okText: "删除", danger: true })) return;
    ledgerState.data.entries = ledgerState.data.entries.filter(item => item.id !== id);
    saveLedgerData();
    syncLedgerFilters();
    renderLedger();
    toast('流水已删除');
  }

  function handleLedgerListClick(event) {
    const target = event.target && event.target.closest ? event.target.closest('[data-ledger-action]') : null;
    if (!target) return;
    const action = target.dataset.ledgerAction;
    if (action === 'add') return openLedgerForm();
    if (action === 'delete') return deleteLedgerEntry(target.dataset.id);
    if (action === 'reset') {
      ledgerState.filters = { year: 'all', month: 'all' };
      syncLedgerFilters();
      renderLedger();
    }
  }

  function renderAll() {
    renderStats();
    renderGrid();
    renderLedger();
    renderChecklist();
  }

  function openCollectionModal(tab) {
    if (tab === 'guide' && !guideAdminAllowed()) tab = '';
    state.activeTab = tab === 'ledger' || tab === 'checklist' || tab === 'wallet' ? tab : state.activeTab;
    syncFilterControls();
    syncExportFields();
    syncLedgerFilters();
    renderAll();
    applyCollectionTab();
    if (state.activeTab === 'wallet') {
      if (typeof window.refreshTicketWalletCache === 'function') {
        Promise.resolve(window.refreshTicketWalletCache()).then(renderWalletPane).catch(() => renderWalletPane());
      } else {
        renderWalletPane();
      }
    } else if (state.activeTab === 'guide') {
      renderGuide();
    }
    modal.classList.remove('hidden');
    modal.setAttribute('aria-hidden', 'false');
  }

  function closeCollectionModal() {
    closeLedgerForm(true);
    modal.classList.add('hidden');
    modal.setAttribute('aria-hidden', 'true');
  }

  function updateImagePreview() {
    const wrap = $('collection-image-preview-wrap');
    const img = $('collection-image-preview');
    if (!wrap || !img) return;
    if (state.pendingImage) {
      img.src = state.pendingImage;
      wrap.classList.remove('hidden');
    } else {
      img.removeAttribute('src');
      wrap.classList.add('hidden');
    }
  }

  function openCollectionEditor(id) {
    const item = id ? state.data.items.find(entry => entry.id === id) : null;
    state.editingId = item ? item.id : null;
    state.pendingImage = item ? item.image : '';
    state.imageBusy = false;
    state.imageToken += 1;
    form.reset();
    const name = $('collection-name');
    const category = $('collection-category');
    const member = $('collection-member');
    const customMemberEl = $('collection-custom-member');
    if (customMemberEl) customMemberEl.value = '';
    const status = $('collection-status');
    const qty = $('collection-qty');
    const buy = $('collection-buy-price');
    const sell = $('collection-sell-price');
    const buyDate = $('collection-buy-date');
    const sellDate = $('collection-sell-date');
    const note = $('collection-note');
    const title = $('collection-editor-title');
    const del = $('collection-delete-btn');
    if (category) category.value = item ? item.category : 'card';
    if (member) member.value = item ? item.member : 'group';
    if (status) status.value = item ? item.status : 'owned';
    if (name) name.value = item ? item.name : '';
    if (qty) qty.value = item ? String(item.status === 'sold' ? Math.max(1, item.soldQty) : item.qty) : '1';
    if (buy) buy.value = item && item.buyPrice ? String(item.buyPrice) : '';
    if (sell) sell.value = item && item.sellPrice ? String(item.sellPrice) : '';
    if (buyDate) buyDate.value = item && item.buyDate ? item.buyDate : '';
    if (sellDate) sellDate.value = item && item.sellDate ? item.sellDate : '';
    if (note) note.value = item ? item.note : '';
    if (title) title.textContent = item ? '编辑藏品' : '新增藏品';
    if (del) del.classList.toggle('hidden', !item);
    const file = $('collection-image-input');
    if (file) file.value = '';
    const fileNote = $('collection-image-status');
    if (fileNote) fileNote.textContent = '自动压缩至宽 280px · JPEG 0.7';
    updateImagePreview();
    editorModal.classList.remove('hidden');
    editorModal.setAttribute('aria-hidden', 'false');
    window.setTimeout(() => { if (name) name.focus(); }, 30);
  }

  function closeCollectionEditor() {
    editorModal.classList.add('hidden');
    editorModal.setAttribute('aria-hidden', 'true');
    state.editingId = null;
    state.pendingImage = '';
    state.imageBusy = false;
    state.imageToken += 1;
  }

  function compressImage(file) {
    return new Promise((resolve, reject) => {
      if (!file || !/^image\//.test(file.type)) {
        reject(new Error('请选择图片文件'));
        return;
      }
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('图片读取失败'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('图片解析失败'));
        img.onload = () => {
          try {
            const scale = Math.min(1, 280 / (img.naturalWidth || img.width || 280));
            const width = Math.max(1, Math.round((img.naturalWidth || img.width) * scale));
            const height = Math.max(1, Math.round((img.naturalHeight || img.height) * scale));
            const canvas = document.createElement('canvas');
            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext('2d');
            if (!ctx) throw new Error('浏览器不支持图片压缩');
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, width, height);
            ctx.drawImage(img, 0, 0, width, height);
            resolve(canvas.toDataURL('image/jpeg', 0.7));
          } catch (e) {
            reject(e);
          }
        };
        img.src = String(reader.result || '');
      };
      reader.readAsDataURL(file);
    });
  }

  function submitCollectionForm(event) {
    event.preventDefault();
    if (state.imageBusy) {
      toast('图片还在压缩，请稍等一下');
      return;
    }
    const nameInput = $('collection-name');
    const name = String(nameInput && nameInput.value || '').trim().slice(0, 60);
    if (!name) {
      toast('请填写物品名称', true);
      if (nameInput) nameInput.focus();
      return;
    }
    const category = CAT_MAP[$('collection-category') && $('collection-category').value] ? $('collection-category').value : 'other';
    const inToolMode = typeof window.isToolMode === 'function' && window.isToolMode();
    const customMember = String($('collection-custom-member') && $('collection-custom-member').value || '').trim().slice(0, 24);
    const member = inToolMode
      ? 'group'
      : (MEMBER_MAP[$('collection-member') && $('collection-member').value] ? $('collection-member').value : 'group');
    const status = STATUS_MAP[$('collection-status') && $('collection-status').value] ? $('collection-status').value : 'owned';
    const formQty = int($('collection-qty') && $('collection-qty').value, 1, 9999, 1);
    const buyPrice = Math.max(0, num($('collection-buy-price') && $('collection-buy-price').value, 0));
    const sellPrice = Math.max(0, num($('collection-sell-price') && $('collection-sell-price').value, 0));
    const buyDate = /^\d{4}-\d{2}-\d{2}$/.test(String($('collection-buy-date') && $('collection-buy-date').value || '').slice(0, 10)) ? String($('collection-buy-date').value).slice(0, 10) : '';
    const sellDate = /^\d{4}-\d{2}-\d{2}$/.test(String($('collection-sell-date') && $('collection-sell-date').value || '').slice(0, 10)) ? String($('collection-sell-date').value).slice(0, 10) : '';
    const note = String($('collection-note') && $('collection-note').value || '').trim().slice(0, 240);
    const now = Date.now();
    const wasEditing = Boolean(state.editingId);
    if (wasEditing) {
      const item = state.data.items.find(entry => entry.id === state.editingId);
      if (!item) return;
      item.name = name;
      item.category = category;
      item.member = member;
      if (inToolMode || customMember) item.customMember = customMember;
      item.status = status;
      item.buyPrice = buyPrice;
      item.sellPrice = sellPrice;
      item.buyDate = buyDate;
      item.sellDate = sellDate;
      item.note = note;
      item.image = state.pendingImage;
      if (status === 'sold') {
        item.soldQty = formQty;
        item.qty = 0;
        item.acquiredQty = Math.max(item.acquiredQty || 0, formQty);
      } else if (status === 'wanted') {
        item.qty = formQty;
        item.soldQty = 0;
        item.acquiredQty = 0;
      } else {
        item.qty = formQty;
        item.acquiredQty = Math.max(item.acquiredQty || 0, formQty + (item.soldQty || 0));
      }
      item.updatedAt = now;
    } else {
      state.data.items.push({
        id: uid(),
        name,
        category,
        member,
        customMember,
        status,
        qty: status === 'sold' ? 0 : formQty,
        acquiredQty: status === 'wanted' ? 0 : formQty,
        soldQty: status === 'sold' ? formQty : 0,
        buyPrice,
        sellPrice,
        buyDate,
        sellDate,
        note,
        image: state.pendingImage,
        createdAt: now,
        updatedAt: now
      });
    }
    saveData();
    closeCollectionEditor();
    renderAll();
    toast(wasEditing ? '条目已更新' : '已加入盘点箱');
  }

  async function deleteCollectionItem() {
    if (!state.editingId) return;
    const item = state.data.items.find(entry => entry.id === state.editingId);
    if (!item) return;
    if (!await confirmModal(`确认删除「${item.name}」？此操作不可撤销。`, { okText: "删除", danger: true })) return;
    state.data.items = state.data.items.filter(entry => entry.id !== state.editingId);
    saveData();
    closeCollectionEditor();
    renderAll();
    toast('条目已删除');
  }

  function adjustStock(id, mode) {
    const item = state.data.items.find(entry => entry.id === id);
    if (!item || item.status === 'sold' || item.status === 'wanted' || item.qty <= 0) return;
    if (mode === 'sold') {
      item.soldQty = (item.soldQty || 0) + item.qty;
      item.qty = 0;
      item.status = 'sold';
      if (!item.sellDate) item.sellDate = todayKey();
      item.updatedAt = Date.now();
      saveData();
      renderAll();
      toast(item.sellPrice > 0 ? `已标为售出，回血 ${yuan(item.sellPrice * item.soldQty)}` : '已标为售出');
      return;
    }
    item.qty -= 1;
    if (item.qty <= 0) {
      item.qty = 0;
      item.soldQty = Math.max(1, item.soldQty || 0);
      item.status = 'sold';
    }
    item.updatedAt = Date.now();
    saveData();
    renderAll();
    toast(item.status === 'sold' ? '库存已归零，自动转为已售出' : '库存 -1');
  }

  function handleGridClick(event) {
    const target = event.target && event.target.closest ? event.target.closest('[data-collection-action]') : null;
    if (!target) return;
    const action = target.dataset.collectionAction;
    const id = target.dataset.id;
    if (action === 'add') return openCollectionEditor();
    if (action === 'edit') return openCollectionEditor(id);
    if (action === 'minus' || action === 'sold') return adjustStock(id, action);
    if (action === 'out') {
      const item = state.data.items.find(entry => entry.id === id);
      if (!item || item.status === 'sold' || item.status === 'wanted') return;
      if (typeof window.openOutFromCollection === 'function') {
        const memberLabel = typeof memberDisplayName === 'function' ? memberDisplayName(item) : item.member;
        window.openOutFromCollection(Object.assign({}, item, { member: memberLabel }));
      } else toast('出物功能暂不可用', true);
      return;
    }
    if (action === 'reset-filters') {
      state.filters = { status: 'all', category: 'all', member: 'all' };
      syncFilterControls();
      renderGrid();
    }
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  function exportBackup() {
    syncMetaFromInputs();
    const payload = {
      format: 'onerland-local-backup',
      version: 3,
      exportedAt: new Date().toISOString(),
      collection: state.data,
      ledger: ledgerState.data,
      checklist: checklistState.data
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    downloadBlob(blob, `${inToolMode() ? '卡册与账本完整备份' : 'ONERLAND卡册与账本完整备份'}_${todayKey()}.json`);
    toast('卡册与账本备份已导出');
  }

  function readTextFile(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('文件读取失败'));
      reader.onload = () => resolve(String(reader.result || ''));
      reader.readAsText(file);
    });
  }

  async function importBackup(file) {
    if (!file) return;
    try {
      const text = await readTextFile(file);
      const parsed = JSON.parse(text);
      const collectionPayload = parsed && parsed.collection && Array.isArray(parsed.collection.items)
        ? parsed.collection
        : (parsed && Array.isArray(parsed.items) ? parsed : null);
      if (!collectionPayload) throw new Error('这个文件不是卡册与账本备份');
      const items = collectionPayload.items.map(normalizeItem).filter(Boolean);
      const ledgerPayload = parsed && parsed.ledger && Array.isArray(parsed.ledger.entries) ? parsed.ledger : null;
      const entries = ledgerPayload ? ledgerPayload.entries.map(normalizeLedgerEntry).filter(Boolean) : null;
      const checklistPayload = parsed && parsed.checklist && Array.isArray(parsed.checklist.items) ? parsed.checklist : null;
      const checklistItems = checklistPayload ? checklistPayload.items.map(normalizeChecklistItem).filter(Boolean) : null;
      const ledgerNote = entries ? `账本 ${entries.length} 笔流水` : '账本保持现状';
      const checklistNote = checklistItems ? `备忘清单 ${checklistItems.length} 项` : '备忘清单保持现状';
      if (!await confirmModal(`导入将覆盖当前卡册（${items.length} 条）、${ledgerNote}，以及${checklistNote}。确认继续？`, { okText: "覆盖导入", danger: true })) return;
      state.data.items = items;
      state.data.meta = {
        exportTitle: String(collectionPayload.meta && collectionPayload.meta.exportTitle || '').slice(0, 80),
        exportContact: String(collectionPayload.meta && collectionPayload.meta.exportContact || '').slice(0, 80),
        exportNote: String(collectionPayload.meta && collectionPayload.meta.exportNote || '').slice(0, 80)
      };
      if (entries) {
        ledgerState.data.entries = entries;
        saveLedgerData();
      }
      if (checklistItems) {
        checklistState.data.showId = String(checklistPayload.showId || '').slice(0, 80);
        checklistState.data.items = checklistItems;
        saveChecklistData();
      }
      saveData();
      syncExportFields();
      syncLedgerFilters();
      renderAll();
      toast('卡册与账本备份已恢复');
    } catch (e) {
      toast(e.message || '导入失败，请换一个正确的备份文件', true);
    }
  }

  function loadImage(src) {
    return new Promise(resolve => {
      if (!src) return resolve(null);
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = src;
    });
  }

  function roundRectPath(ctx, x, y, w, h, radius) {
    const r = Math.min(radius, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function wrapLines(ctx, text, maxWidth, maxLines) {
    const chars = Array.from(String(text || ''));
    const lines = [];
    let index = 0;
    while (index < chars.length && lines.length < maxLines) {
      let line = '';
      while (index < chars.length) {
        const next = line + chars[index];
        if (line && ctx.measureText(next).width > maxWidth) break;
        line = next;
        index += 1;
      }
      lines.push(line);
    }
    if (index < chars.length && lines.length) {
      let last = lines[lines.length - 1];
      while (last && ctx.measureText(`${last}…`).width > maxWidth) last = last.slice(0, -1);
      lines[lines.length - 1] = `${last}…`;
    }
    return lines;
  }

  function drawImageCover(ctx, img, x, y, w, h) {
    const iw = img.naturalWidth || img.width;
    const ih = img.naturalHeight || img.height;
    if (!iw || !ih) return;
    const scale = Math.max(w / iw, h / ih);
    const sw = w / scale;
    const sh = h / scale;
    const sx = (iw - sw) / 2;
    const sy = (ih - sh) / 2;
    ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
  }

  function drawBadge(ctx, text, x, y, maxWidth, style) {
    ctx.save();
    ctx.font = `700 13px "PingFang SC","Microsoft YaHei",sans-serif`;
    const width = Math.min(maxWidth, ctx.measureText(text).width + 18);
    roundRectPath(ctx, x, y, width, 28, 14);
    if (Array.isArray(style.gradient) && style.gradient.length > 1) {
      const gradient = ctx.createLinearGradient(x, y, x + width, y + 28);
      gradient.addColorStop(0, style.gradient[0]);
      gradient.addColorStop(0.48, style.gradient[0]);
      gradient.addColorStop(0.52, style.gradient[style.gradient.length - 1]);
      gradient.addColorStop(1, style.gradient[style.gradient.length - 1]);
      ctx.fillStyle = gradient;
    } else {
      ctx.fillStyle = style.fill || 'rgba(255,255,255,0.92)';
    }
    ctx.fill();
    ctx.strokeStyle = style.stroke || 'rgba(203,213,225,0.9)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = style.color || '#475569';
    ctx.textBaseline = 'middle';
    if (Array.isArray(style.gradient) && style.gradient.length > 1) {
      ctx.shadowColor = 'rgba(15,23,42,0.42)';
      ctx.shadowBlur = 3;
      ctx.shadowOffsetY = 1;
    }
    ctx.fillText(text, x + 9, y + 14, width - 18);
    ctx.restore();
    return width;
  }

  function drawSaleStamp(ctx, x, y, w, h) {
    ctx.save();
    ctx.translate(x + w / 2, y + h / 2);
    ctx.rotate(-0.18);
    ctx.globalAlpha = 0.78;
    ctx.strokeStyle = '#be123c';
    ctx.lineWidth = 3.5;
    roundRectPath(ctx, -76, -42, 152, 84, 10);
    ctx.stroke();
    roundRectPath(ctx, -69, -35, 138, 70, 7);
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = '#be123c';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `900 28px "PingFang SC","Microsoft YaHei",sans-serif`;
    ctx.fillText('已出', 0, -7);
    ctx.font = `800 13px "PingFang SC","Microsoft YaHei",sans-serif`;
    ctx.fillText('SOLD', 0, 22);
    ctx.restore();
  }

  function drawExportCard(ctx, item, image, x, y, w, h) {
    const category = CAT_MAP[item.category] || CAT_MAP.other;
    const member = MEMBER_MAP[item.member] || MEMBER_MAP.group;
    const status = STATUS_MAP[item.status] || STATUS_MAP.owned;
    const color = memberColor(item);
    const colors = memberColors(item);
    const mediaH = 292;
    const qty = itemQty(item);
    ctx.save();
    ctx.shadowColor = 'rgba(15,23,42,0.12)';
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 8;
    roundRectPath(ctx, x, y, w, h, 22);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.restore();

    ctx.save();
    roundRectPath(ctx, x, y, w, h, 22);
    ctx.clip();
    if (image) {
      drawImageCover(ctx, image, x, y, w, mediaH);
    } else {
      const grad = ctx.createLinearGradient(x, y, x + w, y + mediaH);
      grad.addColorStop(0, '#f8fafc');
      grad.addColorStop(1, '#e5ebf3');
      ctx.fillStyle = grad;
      ctx.fillRect(x, y, w, mediaH);
      ctx.font = `70px "PingFang SC","Microsoft YaHei",sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(category.icon, x + w / 2, y + mediaH / 2);
    }
    ctx.restore();

    const firstW = drawBadge(ctx, category.short, x + 14, y + 14, w * 0.45, { color: '#475569' });
    drawBadge(ctx, memberDisplayName(item), x + 20 + firstW, y + 14, w - firstW - 34, colors ? {
      color: '#ffffff',
      gradient: colors,
      stroke: 'rgba(255,255,255,0.72)'
    } : {
      color,
      fill: 'rgba(255,255,255,0.94)',
      stroke: `${color}55`
    });

    const price = cardPrice(item);
    if (price) {
      ctx.save();
      ctx.font = `800 13px "PingFang SC","Microsoft YaHei",sans-serif`;
      const pw = Math.min(w - 28, ctx.measureText(price).width + 18);
      roundRectPath(ctx, x + w - 14 - pw, y + 14, pw, 28, 14);
      ctx.fillStyle = 'rgba(15,23,42,0.82)';
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(price, x + w - 14 - pw / 2, y + 28);
      ctx.restore();
    }

    if (item.status === 'sold') drawSaleStamp(ctx, x, y, w, mediaH);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#0f172a';
    ctx.font = `800 19px "PingFang SC","Microsoft YaHei",sans-serif`;
    const nameLines = wrapLines(ctx, item.name, w - 28, 2);
    nameLines.forEach((line, index) => ctx.fillText(line, x + 14, y + mediaH + 16 + index * 25));

    ctx.fillStyle = '#64748b';
    ctx.font = `700 13px "PingFang SC","Microsoft YaHei",sans-serif`;
    ctx.fillText(`${status.short} · ×${qty}`, x + 14, y + mediaH + 72);

    if (item.note) {
      ctx.fillStyle = '#94a3b8';
      ctx.font = `500 11px "PingFang SC","Microsoft YaHei",sans-serif`;
      const noteLine = wrapLines(ctx, item.note, w - 28, 1)[0] || '';
      ctx.fillText(noteLine, x + 14, y + mediaH + 96);
    }
  }

  async function renderCollectionCanvas() {
    const items = filteredItems();
    if (!items.length) {
      toast('当前筛选下没有可导出的条目', true);
      return null;
    }
    const titleInput = $('collection-export-title');
    const contactInput = $('collection-export-contact');
    const noteInput = $('collection-export-note');
    state.data.meta.exportTitle = String(titleInput && titleInput.value || '').trim().slice(0, 80);
    state.data.meta.exportContact = String(contactInput && contactInput.value || '').trim().slice(0, 80);
    state.data.meta.exportNote = String(noteInput && noteInput.value || '').trim().slice(0, 80);
    saveData(false);

    const images = await Promise.all(items.map(item => loadImage(item.image)));
    const pad = 60;
    const gap = 30;
    const cardW = 360;
    const cardH = 460;
    const rowGap = 26;
    const headerH = 310;
    const footerH = 92;
    const cols = 3;
    const rows = Math.max(1, Math.ceil(items.length / cols));
    const logicalW = pad * 2 + cardW * cols + gap * (cols - 1);
    const logicalH = headerH + rows * cardH + (rows - 1) * rowGap + footerH;
    const scale = Math.min(1, 30000 / logicalH);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(logicalW * scale);
    canvas.height = Math.round(logicalH * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('浏览器不支持 Canvas 导出');
    ctx.scale(scale, scale);

    const bg = ctx.createLinearGradient(0, 0, logicalW, logicalH);
    bg.addColorStop(0, '#f7f9fc');
    bg.addColorStop(0.55, '#eef2f7');
    bg.addColorStop(1, '#e3e9f2');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, logicalW, logicalH);
    ctx.save();
    ctx.globalAlpha = 0.6;
    const glow = ctx.createRadialGradient(logicalW * 0.18, 20, 0, logicalW * 0.18, 20, 520);
    glow.addColorStop(0, 'rgba(221,5,20,0.10)');
    glow.addColorStop(1, 'rgba(221,5,20,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, logicalW, 600);
    ctx.restore();

    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#be123c';
    ctx.font = `800 13px "PingFang SC","Microsoft YaHei",sans-serif`;
    ctx.fillText(typeof window.exportWatermarkEnabled === 'function' && window.exportWatermarkEnabled() ? 'ONERLAND · COLLECTION ARCHIVE' : 'COLLECTION ARCHIVE', pad, 42);
    ctx.fillStyle = '#0f172a';
    ctx.font = `900 40px "PingFang SC","Microsoft YaHei",sans-serif`;
    const title = state.filters.status === 'wanted'
      ? '卡册与周边 · 求收清单'
      : (state.filters.status === 'selling' ? '卡册与周边 · 出物清单' : '卡册与周边 · 精选收藏');
    const titleLines = wrapLines(ctx, title, logicalW - pad * 2, 2);
    titleLines.forEach((line, index) => ctx.fillText(line, pad, 68 + index * 48));
    const titleBottom = 68 + titleLines.length * 48;

    ctx.fillStyle = '#64748b';
    ctx.font = `600 15px "PingFang SC","Microsoft YaHei",sans-serif`;
    ctx.fillText(`${todayKey()} · 共 ${items.length} 件`, pad, titleBottom + 8);

    let metaY = titleBottom + 38;
    const note = String(state.data.meta.exportNote || '').trim();
    if (note) {
      ctx.font = `700 15px "PingFang SC","Microsoft YaHei",sans-serif`;
      const noteLine = wrapLines(ctx, `🏷️ ${note}`, logicalW - pad * 2 - 32, 1)[0] || '';
      const noteW = Math.min(logicalW - pad * 2, ctx.measureText(noteLine).width + 32);
      roundRectPath(ctx, pad, metaY, noteW, 34, 17);
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(190,18,60,0.16)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = '#9f1239';
      ctx.textBaseline = 'middle';
      ctx.fillText(noteLine, pad + 16, metaY + 17, noteW - 32);
      metaY += 42;
    }

    const contact = String(state.data.meta.exportContact || '').trim();
    if (contact) {
      ctx.fillStyle = '#334155';
      ctx.font = `700 16px "PingFang SC","Microsoft YaHei",sans-serif`;
      const contactW = Math.min(logicalW - pad * 2, ctx.measureText(contact).width + 30);
      roundRectPath(ctx, pad, metaY, contactW, 36, 18);
      ctx.fillStyle = 'rgba(255,255,255,0.86)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(203,213,225,0.9)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = '#334155';
      ctx.textBaseline = 'middle';
      ctx.fillText(contact, pad + 15, metaY + 18, contactW - 30);
      metaY += 42;
    }
    ctx.textBaseline = 'top';

    items.forEach((item, index) => {
      const col = index % cols;
      const row = Math.floor(index / cols);
      const x = pad + col * (cardW + gap);
      const y = headerH + row * (cardH + rowGap);
      drawExportCard(ctx, item, images[index], x, y, cardW, cardH);
    });

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#94a3b8';
    ctx.font = `600 13px "PingFang SC","Microsoft YaHei",sans-serif`;
    ctx.fillText(typeof window.exportWatermarkEnabled === 'function' && window.exportWatermarkEnabled() ? '数据仅保存在本地浏览器 · ONERLAND 卡册与周边' : '数据仅保存在本地浏览器 · 本地导出', logicalW / 2, logicalH - footerH / 2);
    return canvas.toDataURL('image/png');
  }

  async function generateCollectionCanvas() {
    const button = $('collection-generate-btn');
    if (button) {
      if (button.disabled) return;
      button.disabled = true;
      button.textContent = '⏳ 生成中…';
    }
    try {
      const url = await renderCollectionCanvas();
      if (!url) return;
      state.lastCanvasDataUrl = url;
      previewImg.src = url;
      previewModal.classList.remove('hidden');
      previewModal.setAttribute('aria-hidden', 'false');
      toast('盘点长图已生成');
    } catch (e) {
      toast(e.message || '长图生成失败', true);
    } finally {
      if (button) {
        button.disabled = false;
        button.textContent = '🖼️ 生成九宫格盘点图';
      }
    }
  }

  function closeCollectionPreview() {
    previewModal.classList.add('hidden');
    previewModal.setAttribute('aria-hidden', 'true');
  }

  function downloadCollectionCanvas() {
    if (!state.lastCanvasDataUrl) return;
    const link = document.createElement('a');
    link.href = state.lastCanvasDataUrl;
    link.download = `盘点_${todayKey()}.png`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    toast('盘点长图已开始下载');
  }

  function syncMetaFromInputs() {
    const title = $('collection-export-title');
    const contact = $('collection-export-contact');
    const note = $('collection-export-note');
    state.data.meta.exportTitle = String(title && title.value || '').trim().slice(0, 80);
    state.data.meta.exportContact = String(contact && contact.value || '').trim().slice(0, 80);
    state.data.meta.exportNote = String(note && note.value || '').trim().slice(0, 80);
  }

  function collectionTextList() {
    syncMetaFromInputs();
    const items = filteredItems();
    if (!items.length) {
      toast('当前筛选下没有可复制的条目', true);
      return '';
    }
    const stats = totals();
    const lines = [
      `🎒 卡册与周边盘点 · ${todayKey()}`,
      state.data.meta.exportTitle ? `出物说明：${state.data.meta.exportTitle}` : '',
      state.data.meta.exportContact ? `联系暗号：${state.data.meta.exportContact}` : '',
      state.data.meta.exportNote ? `交易备注：${state.data.meta.exportNote}` : '',
      `统计：已拥有 ${stats.owned} 件 / 求收 ${stats.wanted} 件 / 待出 ${stats.selling} 件 / 净投入 ${yuan(stats.net)}`,
      ''
    ].filter(Boolean);
    items.forEach((item, index) => {
      const category = CAT_MAP[item.category] || CAT_MAP.other;
      const member = MEMBER_MAP[item.member] || MEMBER_MAP.group;
      const status = STATUS_MAP[item.status] || STATUS_MAP.owned;
      const qty = itemQty(item);
      const priceParts = [];
      if (item.buyPrice > 0) priceParts.push(`买入 ¥${money(item.buyPrice)}`);
      if (item.sellPrice > 0) priceParts.push(`${item.status === 'sold' ? '售出' : '出价'} ¥${money(item.sellPrice)}`);
      lines.push(`${index + 1}. ${item.name} | ${category.short}${inToolMode() ? '' : ` | ${memberDisplayName(item)}`} | ${status.short} ×${qty}${priceParts.length ? ` | ${priceParts.join(' / ')}` : ''}${item.note ? ` | ${item.note}` : ''}`);
    });
    return lines.join('\n');
  }

  async function copyCollectionText() {
    const text = collectionTextList();
    if (!text) return;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const area = document.createElement('textarea');
        area.value = text;
        area.style.position = 'fixed';
        area.style.opacity = '0';
        document.body.appendChild(area);
        area.select();
        document.execCommand('copy');
        area.remove();
      }
      toast('文字清单已复制');
    } catch (e) {
      toast('复制失败，请手动选择文本', true);
    }
  }

  function bind() {
    const status = $('collection-filter-status');
    const category = $('collection-filter-category');
    const member = $('collection-filter-member');
    if (status) status.addEventListener('change', () => { state.filters.status = status.value || 'all'; renderGrid(); });
    if (category) category.addEventListener('change', () => { state.filters.category = category.value || 'all'; renderGrid(); });
    if (member) member.addEventListener('change', () => { state.filters.member = member.value || 'all'; renderGrid(); });
    grid.addEventListener('click', handleGridClick);

    const fileInput = $('collection-image-input');
    if (fileInput) {
      fileInput.addEventListener('change', async () => {
        const file = fileInput.files && fileInput.files[0];
        if (!file) return;
        const token = state.imageToken + 1;
        state.imageToken = token;
        state.imageBusy = true;
        const statusNote = $('collection-image-status');
        if (statusNote) statusNote.textContent = '图片压缩中…';
        try {
          const dataUrl = await compressImage(file);
          if (token !== state.imageToken) return;
          state.pendingImage = dataUrl;
          updateImagePreview();
          if (statusNote) statusNote.textContent = `已压缩保存 · ${Math.round(dataUrl.length / 1024)}KB`;
        } catch (e) {
          if (statusNote) statusNote.textContent = '自动压缩至宽 280px · JPEG 0.7';
          toast(e.message || '图片处理失败', true);
        } finally {
          if (token === state.imageToken) state.imageBusy = false;
          fileInput.value = '';
        }
      });
    }
    const clearImage = $('collection-image-clear');
    if (clearImage) clearImage.addEventListener('click', () => {
      state.pendingImage = '';
      state.imageToken += 1;
      state.imageBusy = false;
      updateImagePreview();
      const statusNote = $('collection-image-status');
      if (statusNote) statusNote.textContent = '自动压缩至宽 280px · JPEG 0.7';
    });

    const exportBtn = $('collection-export-btn');
    if (exportBtn) exportBtn.addEventListener('click', exportBackup);
    const importBtn = $('collection-import-btn');
    const importInput = $('collection-import-input');
    if (importBtn && importInput) {
      importBtn.addEventListener('click', () => importInput.click());
      importInput.addEventListener('change', () => {
        const file = importInput.files && importInput.files[0];
        importInput.value = '';
        if (file) importBackup(file);
      });
    }
    const generateBtn = $('collection-generate-btn');
    if (generateBtn) generateBtn.addEventListener('click', generateCollectionCanvas);
    const copyBtn = $('collection-copy-btn');
    if (copyBtn) copyBtn.addEventListener('click', copyCollectionText);

    const exportTitle = $('collection-export-title');
    const exportContact = $('collection-export-contact');
    const exportNote = $('collection-export-note');
    const saveMeta = () => {
      state.data.meta.exportTitle = String(exportTitle && exportTitle.value || '').slice(0, 80);
      state.data.meta.exportContact = String(exportContact && exportContact.value || '').slice(0, 80);
      state.data.meta.exportNote = String(exportNote && exportNote.value || '').slice(0, 80);
      saveData(false);
    };
    if (exportTitle) exportTitle.addEventListener('change', saveMeta);
    if (exportContact) exportContact.addEventListener('change', saveMeta);
    if (exportNote) exportNote.addEventListener('change', saveMeta);

    const binderTab = $('collection-tab-binder');
    const ledgerTab = $('collection-tab-ledger');
    const checklistTab = $('collection-tab-checklist');
    if (binderTab) binderTab.addEventListener('click', () => switchCollectionTab('binder'));
    if (ledgerTab) ledgerTab.addEventListener('click', () => switchCollectionTab('ledger'));
    if (checklistTab) checklistTab.addEventListener('click', () => switchCollectionTab('checklist'));
    const walletTab = $('collection-tab-wallet');
    if (walletTab) walletTab.addEventListener('click', () => switchCollectionTab('wallet'));
    const guideTab = $('collection-tab-guide');
    if (guideTab) guideTab.addEventListener('click', () => switchCollectionTab('guide'));
    const guideWrap = $('guide-categories');
    if (guideWrap) guideWrap.addEventListener('click', event => {
      const del = event.target.closest('[data-guide-del]');
      if (del) { deleteGuideItem(del.dataset.guideDel); return; }
      const btn = event.target.closest('[data-guide-status]');
      if (btn) toggleGuideStatus(btn.dataset.guideId, btn.dataset.guideStatus);
    });
    const guideForm = $('guide-add-form');
    if (guideForm) guideForm.addEventListener('submit', event => {
      event.preventDefault();
      const nameEl = $('guide-add-name');
      const catEl = $('guide-add-category');
      addGuideItem(catEl && catEl.value, nameEl && nameEl.value);
      if (nameEl) nameEl.value = '';
    });

    const checklistShow = $('checklist-show-select');
    if (checklistShow) checklistShow.addEventListener('change', () => {
      checklistState.data.showId = checklistShow.value || '';
      saveChecklistData(false);
      renderChecklist();
    });
    const checklistForm = $('checklist-form');
    const checklistInput = $('checklist-input');
    if (checklistForm && checklistInput) {
      checklistForm.addEventListener('submit', event => {
        event.preventDefault();
        addChecklistItem(checklistInput.value);
        checklistInput.value = '';
        checklistInput.focus();
      });
    }
    const checklistList = $('checklist-list');
    if (checklistList) checklistList.addEventListener('click', event => {
      const toggle = event.target.closest('[data-checklist-toggle]');
      const del = event.target.closest('[data-checklist-delete]');
      if (toggle) {
        const item = checklistState.data.items.find(entry => entry.id === toggle.dataset.checklistToggle);
        if (item) { item.done = toggle.checked; saveChecklistData(false); renderChecklist(); }
      } else if (del) {
        deleteChecklistItem(del.dataset.checklistDelete);
      }
    });
    const indoorTemplate = $('checklist-template-indoor');
    const outdoorTemplate = $('checklist-template-outdoor');
    const resetChecklist = $('checklist-reset');
    if (indoorTemplate) indoorTemplate.addEventListener('click', () => mergeChecklistTemplate(CHECKLIST_TEMPLATES.indoor));
    if (outdoorTemplate) outdoorTemplate.addEventListener('click', () => mergeChecklistTemplate(CHECKLIST_TEMPLATES.outdoor));
    if (resetChecklist) resetChecklist.addEventListener('click', resetChecklistChecks);

    const ledgerYear = $('ledger-filter-year');
    const ledgerMonth = $('ledger-filter-month');
    if (ledgerYear) ledgerYear.addEventListener('change', () => {
      ledgerState.filters.year = ledgerYear.value || 'all';
      renderLedger();
    });
    if (ledgerMonth) ledgerMonth.addEventListener('change', () => {
      ledgerState.filters.month = ledgerMonth.value || 'all';
      renderLedger();
    });

    const ledgerList = $('ledger-list');
    if (ledgerList) ledgerList.addEventListener('click', handleLedgerListClick);

    const addToggle = $('ledger-add-toggle');
    const ledgerForm = $('ledger-form');
    if (addToggle && ledgerForm) {
      addToggle.addEventListener('click', () => {
        if (ledgerForm.classList.contains('hidden')) openLedgerForm();
        else closeLedgerForm(true);
      });
    }
    const ledgerCancel = $('ledger-cancel');
    if (ledgerCancel) ledgerCancel.addEventListener('click', () => closeLedgerForm(true));

    const ledgerExport = $('ledger-export-btn');
    if (ledgerExport) ledgerExport.addEventListener('click', exportBackup);
    const ledgerImportBtn = $('ledger-import-btn');
    const ledgerImportInput = $('ledger-import-input');
    if (ledgerImportBtn && ledgerImportInput) {
      ledgerImportBtn.addEventListener('click', () => ledgerImportInput.click());
      ledgerImportInput.addEventListener('change', () => {
        const file = ledgerImportInput.files && ledgerImportInput.files[0];
        ledgerImportInput.value = '';
        if (file) importBackup(file);
      });
    }
  }

  loadData();
  loadLedgerData();
  loadChecklistData();
  loadGuideData();
  bind();
  syncGuideAdminVisibility();
  window.openCollectionModal = openCollectionModal;
  window.closeCollectionModal = closeCollectionModal;
  window.openCollectionEditor = openCollectionEditor;
  window.closeCollectionEditor = closeCollectionEditor;
  window.submitCollectionForm = submitCollectionForm;
  window.deleteCollectionItem = deleteCollectionItem;
  window.downloadCollectionCanvas = downloadCollectionCanvas;
  window.closeCollectionPreview = closeCollectionPreview;
  window.generateCollectionCanvas = generateCollectionCanvas;
  window.copyCollectionText = copyCollectionText;
  window.switchCollectionTab = switchCollectionTab;
  window.copyCollectionDirectLink = copyCollectionDirectLink;
  window.submitLedgerEntry = submitLedgerEntry;
  window.getChecklistSummaryText = checklistSummaryText;
  window.reloadCollectionLocalData = function () {
    loadData();
    loadLedgerData();
    loadChecklistData();
    loadGuideData();
    renderAll();
    if (state.activeTab === 'guide') renderGuide();
  };

  // 消费 ?open=ledger / binder / checklist / wallet 直达链接
  function consumeCollectionDirectOpen() {
    try {
      const params = new URLSearchParams(window.location.search || '');
      const open = String(params.get('open') || '').trim().toLowerCase();
      if (!['binder', 'ledger', 'checklist', 'wallet'].includes(open)) return;
      window.setTimeout(() => {
        if (typeof window.openCollectionModal === 'function') window.openCollectionModal(open === 'binder' ? '' : open);
      }, 120);
    } catch (e) { /* ignore */ }
  }
  window.addEventListener('onerland:out-sold', event => {
    const cid = event && event.detail ? String(event.detail.collectionItemId || '') : '';
    if (!cid) return;
    const item = state.data.items.find(entry => entry.id === cid);
    if (!item || item.status === 'sold') return;
    item.soldQty = (item.soldQty || 0) + Math.max(1, Number(item.qty) || 0);
    item.qty = 0;
    item.status = 'sold';
    if (!item.sellDate) item.sellDate = todayKey();
    item.updatedAt = Date.now();
    saveData();
    renderAll();
    toast('已同步将卡包对应卡标为已出');
  });

  if (document.readyState === 'complete') consumeCollectionDirectOpen();
  else window.addEventListener('load', consumeCollectionDirectOpen, { once: true });
})();
