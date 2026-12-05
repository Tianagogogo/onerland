/* ================= ✉️ ONERLAND 追星明信片 · 信箱与定期派件 =================
   全部数据来自本机已有足迹 / 卡册账本 / 物料观看 / 电子木鱼记录，不新增云端存储。 */
(function () {
  const RECEIPT_KEY = 'onerland_postcard_receipts_v1';
  const PRIVACY_KEY = 'onerland_postcard_hide_amounts_v1';
  const COLLECTION_KEY = 'onerland_collection_v1';
  const LEDGER_KEY = 'onerland_ledger_v1';
  const WATCH_KEY = 'onerland_oner_daily_watch_v1';
  const WOODFISH_KEY = 'onerland_woodfish_count_v1';
  const NOTE_KEY = 'onerland_postcard_notes_v1';
  const ANNV_QUOTE_KEY = 'onerland_postcard_anniversary_quotes_v1';
  const CAPSULE_KEY = 'onerland_time_capsules_v1';

  const MODAL = () => document.getElementById('postcard-modal');
  const BODY = () => document.getElementById('postcard-modal-body');
  const REMINDER = () => document.getElementById('postcard-reminder');

  const state = {
    tab: 'week',
    key: '',
    preview: false,
    previewYear: new Date().getFullYear(),
    hideAmounts: (() => { try { return localStorage.getItem(PRIVACY_KEY) === '1'; } catch (e) { return false; } })(),
    reminderShown: false,
    capsuleReminderShown: false,
    openedCapsuleId: '',
    reminderPeriod: null
  };

  // ================= 💌 收件人昵称（To:） =================
  // 复用全站统一的本机昵称（onerland_guest_nickname_v1），未设置时默认「万能人」
  const RECIPIENT_FALLBACK = '万能人';
  const RECIPIENT_KEY = 'onerland_guest_nickname_v1';

  function recipientName() {
    let name = '';
    try {
      name = typeof getGuestNickname === 'function'
        ? getGuestNickname()
        : (localStorage.getItem(RECIPIENT_KEY) || '');
    } catch (e) { name = ''; }
    name = String(name || '').trim();
    return name || RECIPIENT_FALLBACK;
  }

  // 弹窗 / 卡片顶部的「To: 昵称」，点昵称即可改名（同一份本地昵称，全站共用）
  function recipientHtml(extraClass) {
    return `<div class="postcard-recipient${extraClass ? ` ${extraClass}` : ''}">
        <span class="postcard-recipient-label">To</span>
        <button type="button" class="postcard-recipient-name" title="点击修改收件人昵称" onclick="editPostcardRecipient()">
          <span>${esc(recipientName())}</span><i class="postcard-recipient-edit" aria-hidden="true">✎</i>
        </button>
      </div>`;
  }

  function titleBadgeHtml(label) {
    return `<span class="postcard-title-badge">${esc(label)}</span>`;
  }

  function editPostcardRecipient() {
    const current = recipientName();
    const input = window.prompt('修改明信片收件人昵称（最多 16 字，留空恢复「万能人」）', current === RECIPIENT_FALLBACK ? '' : current);
    if (input === null) return;
    const clean = String(input || '').trim().slice(0, 16);
    try {
      if (typeof saveGuestNickname === 'function') saveGuestNickname(clean);
      else if (clean) localStorage.setItem(RECIPIENT_KEY, clean);
      else localStorage.removeItem(RECIPIENT_KEY);
    } catch (e) { /* 存储失败时仅提示 */ }
    // 已打开的信箱 / 派件浮窗就地刷新昵称，不关闭弹窗
    renderMailbox();
    const reminder = REMINDER();
    if (reminder && !reminder.classList.contains('hidden') && state.reminderPeriod) {
      renderReminderCard(state.reminderPeriod, false);
    }
    if (typeof showToast === 'function') showToast(`💌 收件人昵称已更新为「${recipientName()}」`);
  }

  function readJson(key, fallback) {
    try {
      const value = JSON.parse(localStorage.getItem(key) || 'null');
      return value && typeof value === 'object' ? value : fallback;
    } catch (e) { return fallback; }
  }
  function writeJson(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* 隐私模式忽略 */ }
  }
  function readNotes() { return readJson(NOTE_KEY, {}); }
  function readQuoteSelections() { return readJson(ANNV_QUOTE_KEY, {}); }
  function readCapsules() {
    const value = readJson(CAPSULE_KEY, []);
    return Array.isArray(value) ? value : [];
  }
  function writeCapsules(list) { writeJson(CAPSULE_KEY, list); }
  function pad(n) { return String(n).padStart(2, '0'); }
  function iso(d) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
  function dayStart(d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
  function addDays(d, n) { return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n); }
  function tsOf(s) {
    const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return NaN;
    return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime();
  }
  function inRange(value, period) {
    const ts = typeof value === 'number' ? value : tsOf(value);
    if (!Number.isFinite(ts)) return false;
    const from = tsOf(period.start);
    const to = addDays(new Date(tsOf(period.end)), 1).getTime();
    return ts >= from && ts < to;
  }

  // ISO 周：周一为一周起点，周号按 ISO-8601 规则
  function isoWeekParts(date) {
    const d = dayStart(date);
    const day = d.getDay() || 7;
    const monday = addDays(d, 1 - day);
    const thursday = addDays(monday, 3);
    const year = thursday.getFullYear();
    const jan4 = new Date(year, 0, 4);
    const jan4Monday = addDays(jan4, 1 - (jan4.getDay() || 7));
    const week = Math.round((monday - jan4Monday) / 604800000) + 1;
    return { monday, sunday: addDays(monday, 6), year, week };
  }

  function periodFor(type, date) {
    const now = date || new Date();
    if (type === 'week') {
      const w = isoWeekParts(now);
      return {
        type, key: `${w.year}-W${pad(w.week)}`,
        label: `${w.year} 年第 ${w.week} 周`,
        stamp: `${w.year}-W${pad(w.week)}`,
        start: iso(w.monday), end: iso(w.sunday)
      };
    }
    if (type === 'month') {
      const y = now.getFullYear();
      const m = now.getMonth();
      return {
        type, key: `${y}-${pad(m + 1)}`,
        label: `${y} 年 ${m + 1} 月`,
        stamp: `${y}-${pad(m + 1)}`,
        start: iso(new Date(y, m, 1)), end: iso(new Date(y, m + 1, 0))
      };
    }
    const y = now.getFullYear();
    return {
      type, key: String(y), label: `${y} 年度`,
      stamp: String(y), start: `${y}-01-01`, end: `${y}-12-31`
    };
  }

  // 到点判定：周日 20:00 后派上周 / 当周周报；每月 1 日派上月月报；12-31 起或 1 月派年报
  function duePeriods(now = new Date()) {
    const out = [];
    const w = isoWeekParts(now);
    const sunday20 = new Date(w.sunday.getFullYear(), w.sunday.getMonth(), w.sunday.getDate(), 20, 0, 0);
    out.push(periodFor('week', now.getTime() >= sunday20.getTime() ? now : addDays(w.monday, -1)));
    if (now.getDate() === 1) {
      out.push(periodFor('month', new Date(now.getFullYear(), now.getMonth() - 1, 1)));
    }
    if ((now.getMonth() === 11 && now.getDate() >= 31) || now.getMonth() === 0) {
      out.push(periodFor('year', now.getMonth() === 0 ? new Date(now.getFullYear() - 1, 6, 1) : now));
    }
    return out;
  }

  function recentPeriods(type, count) {
    const now = new Date();
    const list = [];
    if (type === 'week') {
      const w = isoWeekParts(now);
      const base = now.getTime() >= new Date(w.sunday.getFullYear(), w.sunday.getMonth(), w.sunday.getDate(), 20, 0, 0).getTime()
        ? w.monday : addDays(w.monday, -7);
      for (let i = 0; i < count; i += 1) list.push(periodFor('week', addDays(base, -7 * i)));
    } else if (type === 'month') {
      for (let i = 0; i < count; i += 1) list.push(periodFor('month', new Date(now.getFullYear(), now.getMonth() - 1 - i, 1)));
    } else {
      for (let i = 0; i < Math.min(count, 8); i += 1) list.push(periodFor('year', new Date(now.getFullYear() - i, 6, 1)));
    }
    return list;
  }

  // 立即预览：用「进行中」的当期（上周日 20:00 前则用刚过去的上一周），年度可选年份
  function previewPeriod(type) {
    const now = new Date();
    if (type === 'week') {
      const w = isoWeekParts(now);
      const cutoff = new Date(w.sunday.getFullYear(), w.sunday.getMonth(), w.sunday.getDate(), 20, 0, 0);
      return periodFor('week', now.getTime() >= cutoff.getTime() ? now : addDays(w.monday, -1));
    }
    if (type === 'month') return periodFor('month', now);
    const year = Number(state.previewYear) || now.getFullYear();
    return periodFor('year', new Date(year, 6, 1));
  }

  function currentPeriods(type, count) {
    return state.preview ? [previewPeriod(type)] : recentPeriods(type, count);
  }

  // ================= 数据聚合 =================
  function collectStats(period) {
    const footprints = Array.isArray(AppState.footprints) ? AppState.footprints : [];
    const shows = (Array.isArray(AppState.cloudTickets) ? AppState.cloudTickets : [])
      .concat(Array.isArray(AppState.cloudArchives) ? AppState.cloudArchives : []);
    const fpDate = fp => {
      if (fp.date || fp.showDate) return fp.date || fp.showDate;
      try {
        const ts = Number(fp.createdAt);
        if (Number.isFinite(ts) && ts > 0) return new Date(ts).toISOString().slice(0, 10);
      } catch (e) { /* ignore */ }
      return '';
    };
    const visits = footprints.filter(fp => inRange(fpDate(fp), period));
    // 票夹里「已观看」的票根：与足迹合并统计，按 showId（或 标题+日期）严格去重
    const walletRecords = (() => {
      try { return Array.isArray(window.getTicketWalletRecords ? window.getTicketWalletRecords() : null) ? window.getTicketWalletRecords() : []; } catch (e) { return []; }
    })();
    const dedupeKeyOf = (title, date, city, key) => {
      const t = String(title || '').trim();
      const d = String(date || '').slice(0, 10);
      if (t && d) return `${t}|${d}`;
      return String(key || '').trim() || `${city || ''}|${d}`;
    };
    const seenVisitKeys = new Set();
    visits.forEach(fp => {
      const k = dedupeKeyOf(fp.title, fpDate(fp), fp.city, fp.showKey);
      if (k) seenVisitKeys.add(k);
    });
    const cityFromText = text => {
      const m = String(text || '').match(/(北京|上海|广州|深圳|成都|西安|杭州|南京|武汉|重庆|天津|长沙|苏州|郑州|青岛|沈阳|大连|厦门|福州|合肥|济南|昆明|宁波|无锡|东莞|佛山|哈尔滨|长春|石家庄|太原|南昌|贵阳|南宁|兰州|海口|三亚|呼和浩特|乌鲁木齐|拉萨|银川|西宁)/);
      return m ? m[1] : '';
    };
    const walletWatchedVisits = walletRecords.filter(rec => {
      const watchedFlag = typeof rec.watched === 'boolean' ? rec.watched : (String(rec.showDate || '') < new Date().toISOString().slice(0, 10));
      if (!watchedFlag) return false;
      return inRange(String(rec.showDate || '').slice(0, 10), period);
    }).filter(rec => {
      const k = dedupeKeyOf(rec.showTitle, rec.showDate, cityFromText(`${rec.showTitle || ''} ${rec.venue || ''}`), rec.showKey);
      if (k && seenVisitKeys.has(k)) return false;
      if (k) seenVisitKeys.add(k);
      return true;
    });
    const allVisits = visits.concat(walletWatchedVisits.map(rec => ({
      title: rec.showTitle || '',
      showKey: rec.showKey || '',
      date: String(rec.showDate || '').slice(0, 10),
      city: cityFromText(`${rec.showTitle || ''} ${rec.venue || ''}`),
      venue: rec.venue || '',
      fromWallet: true
    })));
    const cities = [...new Set(allVisits.map(fp => String(fp.city || '').trim()).filter(Boolean))];
    const distribution = { tour: 0, festival: 0, anniversary: 0, fanmeeting: 0, other: 0 };
    const showDateOf = s => String(s.show_date || s.showDate || s.date || '').slice(0, 10);
    allVisits.forEach(fp => {
      const text = [fp.title, fp.city, fp.venue, fp.theme].filter(Boolean).join(' ');
      const fpDate = String(fp.date || '').slice(0, 10);
      // 足迹标题常只存城市名：优先按「日期 + 城市/场馆/标题」找原演出，再退回 showKey
      const matched = shows.find(s => {
        if (fpDate && showDateOf(s) !== fpDate) return false;
        const sameCity = fp.city && String(s.city || '') === String(fp.city);
        const sameVenue = fp.venue && String(s.venue || '') === String(fp.venue);
        const sameTitle = fp.title && String(s.title || '') === String(fp.title);
        return sameCity || sameVenue || sameTitle;
      }) || shows.find(s => fp.showKey && String(s.showKey || '') === String(fp.showKey))
        || shows.find(s => fpDate && showDateOf(s) === fpDate);
      let key = fp.category
        || (matched && typeof getShowCategoryKey === 'function' ? getShowCategoryKey(matched) : '')
        || (typeof detectShowCategoryFromText === 'function' ? detectShowCategoryFromText(text) : '');
      if (!key || !(key in distribution)) key = 'other';
      distribution[key] += 1;
    });

    const cards = readJson(COLLECTION_KEY, { items: [] });
    const cardStampOf = item => {
      const day = String((item && item.buyDate) || '').slice(0, 10);
      if (/^\d{4}-\d{2}-\d{2}$/.test(day)) {
        const t = new Date(`${day}T12:00:00`).getTime();
        if (!Number.isNaN(t)) return t;
      }
      return Number(item && item.createdAt) || 0;
    };
    const newCards = (Array.isArray(cards.items) ? cards.items : []).filter(item => inRange(cardStampOf(item), period));
    const cardCount = newCards.reduce((sum, item) => sum + Math.max(1, Number(item.qty) || 1), 0);

    const ledger = readJson(LEDGER_KEY, { entries: [] });
    let expense = 0;
    (Array.isArray(ledger.entries) ? ledger.entries : []).forEach(entry => {
      if (!inRange(entry.date, period) || entry.type === 'income') return;
      expense += Number(entry.amount) || 0;
    });
    newCards.forEach(item => { expense += (Number(item.buyPrice) || 0) * (Number(item.acquiredQty || item.qty) || 0); });
    // 同期「已观看」票根的票面价格计入「为爱发电」总花销
    walletWatchedVisits.forEach(rec => { expense += Number(rec.price) || 0; });

    const watch = readJson(WATCH_KEY, {});
    const watched = Object.keys(watch).filter(id => inRange(Number(watch[id]), period)).length;
    let merit = 0;
    try { merit = Number.parseInt(localStorage.getItem(WOODFISH_KEY) || '0', 10) || 0; } catch (e) { /* ignore */ }

    let photos = 0;
    try { photos = Number(typeof window.getFootprintPhotoTotal === 'function' ? window.getFootprintPhotoTotal() : 0) || 0; } catch (e) { photos = 0; }
    return { visits: allVisits.length, cities, distribution, cardCount, expense, watched, merit, photos, walletVisits: walletWatchedVisits.length };
  }

  function titleFor(stats, type) {
    if (!stats.visits) return '云追星也在场';
    if (stats.visits >= 6) return '巡演特种兵 · 满格出动';
    if (stats.visits >= 3) return '奔赴现场 · 一路生花';
    if (stats.distribution.festival >= 1) return '音乐节常驻 · 自由随风';
    if (type === 'year') return '年度追星家 · 步步有回响';
    return '温柔赴约 · 每次都值得';
  }
  function messageFor(stats, type) {
    const scope = type === 'week' ? '这一周' : (type === 'month' ? '这一个月' : '这一年');
    const cityText = stats.cities.length ? `走过 ${stats.cities.slice(0, 3).join(' · ')}${stats.cities.length > 3 ? ' 等' : ''}` : '把心动存进日常';
    return `${scope}${cityText}，看了 ${stats.visits} 场演出，收下 ${stats.cardCount} 张小卡。愿下一程仍有灯海与回应。`;
  }
  function money(value) { return `¥${Number(value || 0).toLocaleString('zh-CN')}`; }

  function safeHex(value, fallback) {
    const hex = String(value || '').trim();
    return /^#[0-9a-f]{6}$/i.test(hex) ? hex : fallback;
  }
  function memberColor(name) {
    const fallback = (typeof ARTIST_COLORS !== 'undefined' && ARTIST_COLORS.ONER && ARTIST_COLORS.ONER.hex)
      ? ARTIST_COLORS.ONER.hex : '#DD0514';
    try {
      if (typeof getMemberHex === 'function') return safeHex(getMemberHex(name), fallback);
      if (typeof ARTIST_COLORS !== 'undefined' && ARTIST_COLORS[name] && ARTIST_COLORS[name].hex) {
        return safeHex(ARTIST_COLORS[name].hex, fallback);
      }
    } catch (e) { /* ignore */ }
    return fallback;
  }
  // 常规周期：跟随本地粉籍配色（getFanThemeHexes 已按 group / 唯粉 / CP 计算），默认团红
  function fanColor() {
    try {
      if (typeof getFanThemeHexes === 'function') {
        const hexes = getFanThemeHexes();
        if (Array.isArray(hexes) && hexes.length) return safeHex(hexes[0], memberColor('ONER'));
      }
    } catch (e) { /* ignore */ }
    return memberColor('ONER');
  }

  // 纪念日命中：读取项目内置日期基准库（绝不在这里硬编日期 / 颜色）
  function builtinBaselines() {
    try {
      if (typeof window.getBuiltinDateBaselines === 'function') return window.getBuiltinDateBaselines() || [];
    } catch (e) { /* ignore */ }
    return [];
  }

  // 与电子木鱼共用同一份纪念日语录池，避免两处文案各自维护
  function anniversaryQuotePools() {
    try {
      const pools = window.ONER_ANNIVERSARY_QUOTE_POOLS;
      return pools && typeof pools === 'object' ? pools : {};
    } catch (e) { return {}; }
  }
  function monthDayToCount(monthDay) {
    const m = String(monthDay || '').match(/^(\d{1,2})-(\d{1,2})$/);
    return m ? Number(m[1]) * 100 + Number(m[2]) : 0;
  }
  function poolForTheme(theme) {
    if (!theme || !theme.anniversary) return null;
    const key = String(monthDayToCount(theme.anniversary.monthDay) || theme.anniversary.count || '');
    const pool = anniversaryQuotePools()[key];
    return pool && Array.isArray(pool.quotes) && pool.quotes.length
      ? { ...pool, key }
      : null;
  }
  function quoteIndexFor(period, pool) {
    if (!pool || !pool.quotes.length) return -1;
    const all = readQuoteSelections();
    const saved = all[period.key];
    if (saved && String(saved.poolKey) === String(pool.key)
      && Number.isInteger(saved.index) && saved.index >= 0 && saved.index < pool.quotes.length) {
      return saved.index;
    }
    const index = Math.floor(Math.random() * pool.quotes.length);
    all[period.key] = { poolKey: pool.key, index };
    writeJson(ANNV_QUOTE_KEY, all);
    return index;
  }
  function postcardNoteInfo(period, theme) {
    const pool = poolForTheme(theme);
    const manual = String((readNotes() || {})[period.key] || '').trim();
    if (manual) {
      return { text: manual, label: '✍️ 手写追星寄语', isDefault: false, pool };
    }
    if (!pool) return { text: '', label: '', isDefault: false, pool: null };
    const index = quoteIndexFor(period, pool);
    return {
      text: pool.quotes[index],
      label: `🎐 ${theme.anniversary.label}随机寄语（可编辑）`,
      isDefault: true,
      pool
    };
  }

  function postcardTheme(period) {
    const base = fanColor();
    const startYear = Number(String(period.start || '').slice(0, 4));
    const endYear = Number(String(period.end || '').slice(0, 4));
    const hits = [];
    (builtinBaselines() || []).forEach(item => {
      if (!item || !/^\d{2}-\d{2}$/.test(String(item.monthDay || ''))) return;
      for (let year = startYear; year <= endYear; year += 1) {
        const date = `${year}-${item.monthDay}`;
        if (!inRange(date, period)) continue;
        const isBirthday = item.kind === 'birthday';
        hits.push({
          key: item.key,
          title: String(item.title || ''),
          kind: String(item.kind || ''),
          isBirthday,
          label: isBirthday ? `${item.title}生日` : String(item.title || '纪念日'),
          date,
          monthDay: String(item.monthDay || ''),
          count: monthDayToCount(item.monthDay),
          color: isBirthday ? memberColor(item.title) : memberColor('ONER')
        });
        break;
      }
    });
    // 多个命中（尤其年报覆盖全年）时，优先选本地粉籍对应的成员生日，其次是组合出道纪念，最后取第一个
    let hit = hits[0] || null;
    if (hits.length > 1) {
      let members = [];
      try { if (typeof getFanPrefState === 'function') members = getFanPrefState().biasMembers || []; } catch (e) { /* ignore */ }
      hit = hits.find(item => item.isBirthday && members.includes(item.title))
        || hits.find(item => item.kind === 'debut')
        || hit;
    }
    return {
      color: hit ? hit.color : base,
      anniversary: hit,
      quotePool: poolForTheme({ anniversary: hit }),
      stamp: hit ? `${period.stamp || period.key} · ${hit.label}` : (period.stamp || period.key)
    };
  }

  // ================= 派件与未读 =================
  function receipts() { return readJson(RECEIPT_KEY, {}); }
  function saveReceipts(value) { writeJson(RECEIPT_KEY, value); }
  function refreshUnreadDots() {
    const all = receipts();
    const pendingPostcard = Object.keys(all).some(key => {
      const r = all[key];
      return r && r.deliveredAt && !r.remindedAt;
    });
    const pendingCapsule = readCapsules().some(letter => capsuleIsOpen(letter) && !letter.openedAt);
    const pending = pendingPostcard || pendingCapsule;
    ['postcard-unread-dot', 'postcard-unread-dot-footprint'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.classList.toggle('hidden', !pending);
    });
    return pending;
  }

  function ensureDelivery(autoPop) {
    const all = receipts();
    const due = duePeriods();
    let changed = false;
    due.forEach(period => {
      if (all[period.key]) return;
      all[period.key] = { deliveredAt: Date.now(), remindedAt: 0, type: period.type, label: period.label };
      changed = true;
    });
    if (changed) saveReceipts(all);
    const pendingKey = Object.keys(all).find(key => all[key] && all[key].deliveredAt && !all[key].remindedAt);
    refreshUnreadDots();
    const modalEl = MODAL();
    const modalClosed = !modalEl || modalEl.classList.contains('hidden');
    const reminderEl = REMINDER();
    const reminderClosed = !reminderEl || reminderEl.classList.contains('hidden');
    if (autoPop && pendingKey && !state.reminderShown && modalClosed && reminderClosed) {
      const meta = all[pendingKey];
      const period = meta.type === 'week'
        ? recentPeriods('week', 1).find(p => p.key === pendingKey)
        : (meta.type === 'month' ? recentPeriods('month', 1).find(p => p.key === pendingKey) : null);
      // 新访客没有观演记录时不自动弹「0 场」的空周报，避免首次打开就被无意义弹窗打断
      let hasData = false;
      if (period) {
        try {
          const stats = collectStats(period);
          hasData = Boolean(stats && (Number(stats.visits) > 0 || Number(stats.cardCount) > 0
            || Number(stats.photos) > 0 || Number(stats.watched) > 0 || Number(stats.expense) > 0));
        } catch (e) { hasData = false; }
      }
      if (!hasData) return all;
      state.reminderShown = true;
      setTimeout(() => openPostcardReminder(period || { type: meta.type, key: pendingKey, label: meta.label, stamp: pendingKey }), 600);
    }
    return all;
  }

  // ================= 弹窗 =================
  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  }

  function statsHtml(stats) {
    const amount = state.hideAmounts ? '<span class="postcard-private">••••</span>' : money(stats.expense);
    return `<div class="postcard-stat-grid">
      <div><b>${stats.visits}</b><span>观演场次</span></div>
      <div><b>${stats.cities.length}</b><span>解锁城市</span></div>
      <div><b>${stats.cardCount}</b><span>新增小卡</span></div>
      <div><b>${stats.watched}</b><span>物料观看</span></div>
      <div><b>${stats.merit}</b><span>累计功德</span></div>
      <div><b>${Number(stats.photos) || 0}</b><span>现场照片</span></div>
      <div><b>${amount}</b><span>周期花销</span></div>
    </div>`;
  }

  /** 歌单亮点：本期现场单曲循环 / 高光解锁稀有现场；无数据整块隐藏 */
  function setlistHighlightHtml(period) {
    if (!period || !period.start || !period.end) return '';
    let data = null;
    try {
      if (typeof window.onerlandSetlistPeriodHighlights === 'function') {
        data = window.onerlandSetlistPeriodHighlights(period.start, period.end);
      }
    } catch (e) { data = null; }
    if (!data) {
      if (typeof window.ensureSetlistReady === 'function') {
        try { window.ensureSetlistReady(); } catch (e) { /* ignore */ }
      }
      return '';
    }
    const lines = [];
    if (data.top && data.top.times > 0) {
      lines.push(`<div class="postcard-setlist-line">🎧 本期现场单曲循环 · 《${esc(data.top.title)}》 现场 ${data.top.times} 次</div>`);
    }
    (data.rare || []).forEach(title => {
      lines.push(`<div class="postcard-setlist-line is-rare">✨ 解锁稀有现场 · 《${esc(title)}》</div>`);
    });
    if (!lines.length) return '';
    return `<div class="postcard-setlist-hl">${lines.join('')}</div>`;
  }

  function cardHtml(period, stats) {
    const theme = postcardTheme(period);
    const dist = stats.distribution || {};
    const noteInfo = postcardNoteInfo(period, theme);
    const anniversaryHtml = theme.anniversary
      ? `<div class="postcard-anniversary-stamp">🎉 ${esc(theme.anniversary.label)}限定邮戳 · ${esc(theme.anniversary.date)}</div>`
      : '';
    const noteHtml = noteInfo.text
      ? `<div class="postcard-note${noteInfo.isDefault ? ' is-pool' : ''}"><div class="postcard-note-label">${esc(noteInfo.label)}</div><div class="postcard-note-text">${esc(noteInfo.text)}</div></div>`
      : '';
    const setlistHtml = setlistHighlightHtml(period);
    return `<div class="postcard-paper${theme.anniversary ? ' is-anniversary' : ''}" style="--postcard-accent:${esc(theme.color)}">
      <div class="postcard-paper-top">
        <div class="postcard-postmark"><strong>ONERLAND POST</strong><span>${esc(theme.stamp)}</span></div>
        <div class="postcard-wax" title="${theme.anniversary ? esc(theme.anniversary.label) : '粉籍应援色火漆'}">✦</div>
      </div>
      ${anniversaryHtml}
      ${recipientHtml('postcard-recipient--paper')}
      <div class="postcard-badge-row">
        ${titleBadgeHtml(titleFor(stats, period.type))}
        <span class="postcard-period">${esc(period.label)} · ${esc(period.start)} — ${esc(period.end)}</span>
      </div>
      <p class="postcard-message">${esc(messageFor(stats, period.type))}</p>
      ${noteHtml}
      ${statsHtml(stats)}
      <div class="postcard-distribution">🎤 演唱会 ${dist.tour || 0} · 🎪 音乐节 ${dist.festival || 0} · 🎂 周年派对 ${dist.anniversary || 0}${Number(dist.fanmeeting) ? ` · 🤝 见面会 ${dist.fanmeeting}` : ''} · ✨ 晚会/歌会/其他 ${dist.other || 0}</div>
      ${setlistHtml}
      <div class="postcard-paper-foot">ONERLAND · 追星明信片 · 本机生成</div>
    </div>`;
  }

  function renderMailbox() {
    const body = BODY();
    if (!body) return;
    if (state.tab === 'future') {
      body.innerHTML = renderFutureTab();
      return;
    }
    const periods = currentPeriods(state.tab, 12);
    const all = receipts();
    const tabs = [['week', '🗓️ 周报'], ['month', '📅 月报'], ['year', '🎆 年报'], ['future', '📮 时光信']];
    const list = periods.map(period => {
      const stats = collectStats(period);
      const receipt = all[period.key];
      const unread = receipt && receipt.deliveredAt && !receipt.remindedAt;
      const theme = postcardTheme(period);
      return `<button type="button" class="postcard-list-item${state.key === period.key ? ' is-active' : ''}" style="--postcard-accent:${esc(theme.color)}" onclick="openPostcardPeriod('${esc(period.type)}','${esc(period.key)}')">
        <span class="postcard-list-stamp">${esc(period.stamp || period.key)}</span>
        <span class="postcard-list-label">${esc(period.label)}${theme.anniversary ? ' 🎉' : ''}${unread ? ' <i class="postcard-mini-dot"></i>' : ''}</span>
        <span class="postcard-list-meta">${stats.visits} 场 · ${stats.cities.length} 城</span>
      </button>`;
    }).join('');
    let detail = '';
    const selected = periods.find(p => p.key === state.key);
    if (selected) {
      const selectedTheme = postcardTheme(selected);
      const selectedNote = postcardNoteInfo(selected, selectedTheme).text;
      const canSwitchQuote = Boolean(selectedTheme.quotePool);
      detail = `${cardHtml(selected, collectStats(selected))}
        <div class="postcard-note-editor">
          <div class="postcard-note-editor-head">
            <label for="postcard-note-input">✍️ 写下本周期追星寄语</label>
            ${canSwitchQuote ? `<button type="button" class="postcard-quote-btn" onclick="switchPostcardQuote()">🔄 换一句</button>` : ''}
          </div>
          <textarea id="postcard-note-input" rows="3" maxlength="300" placeholder="写给这一程的自己：想记住的舞台、灯海与心动…" oninput="savePostcardNote(this.value)">${esc(selectedNote)}</textarea>
          <span class="postcard-note-hint">${canSwitchQuote ? '纪念日周期默认展示语录池随机一句；输入即改为你的手写寄语，点「换一句」在同池切换。' : '输入即自动保存到本机 · 会一并写入导出的明信片长图'}</span>
        </div>
        <div class="postcard-detail-actions">
          <button type="button" class="tour-action-btn" onclick="togglePostcardAmounts()">${state.hideAmounts ? '👁️ 显示金额' : '🙈 隐藏金额'}</button>
          <button type="button" class="tour-action-btn" onclick="downloadPostcardImage('${esc(selected.type)}','${esc(selected.key)}')">⬇️ 保存明信片长图</button>
        </div>`;
    } else {
      detail = '<div class="postcard-empty">点击左侧邮戳，拆开这一期的明信片 ✉️</div>';
    }
    const nowYear = new Date().getFullYear();
    const yearOptions = [nowYear, nowYear - 1, nowYear - 2, nowYear - 3, nowYear - 4]
      .filter((value, idx, arr) => arr.indexOf(value) === idx)
      .map(value => `<option value="${value}"${Number(state.previewYear) === value ? ' selected' : ''}>${value} 年</option>`).join('');
    const previewBar = `<div class="postcard-preview-bar">
      <button type="button" class="postcard-preview-btn${state.preview ? ' is-active' : ''}" onclick="togglePostcardPreview()">${state.preview ? '✅ 预览中 · 点此退出' : '👁️ 立即预览当期明信片'}</button>
      ${state.preview && state.tab === 'year' ? `<label class="postcard-year-pick">年份 <select id="postcard-preview-year" onchange="setPostcardPreviewYear(this.value)">${yearOptions}</select></label>` : ''}
      ${state.preview ? `<span class="postcard-preview-hint">实时预览 · 可直接导出长图，不影响已派件记录</span>` : ''}
    </div>`;
    body.innerHTML = `${previewBar}<div class="postcard-tabs">${tabs.map(([key, label]) => `<button type="button" class="postcard-tab${state.tab === key ? ' is-active' : ''}" onclick="setPostcardTab('${key}')">${label}</button>`).join('')}</div>
      <div class="postcard-mailbox-layout"><div class="postcard-list">${list}</div><div class="postcard-detail">${detail}</div></div>`;
  }

  // ================= ✍️ 手写追星寄语 + 🎐 纪念日语录 =================
  function updatePostcardNotePreview(period, manualValue) {
    const detail = document.querySelector('.postcard-detail');
    if (!detail) return null;
    const theme = postcardTheme(period);
    const pool = poolForTheme(theme);
    const manual = String(manualValue || '').trim();
    let info;
    if (manual) {
      info = { text: manual, label: '✍️ 手写追星寄语', isDefault: false };
    } else if (pool) {
      const index = quoteIndexFor(period, pool);
      info = {
        text: pool.quotes[index],
        label: `🎐 ${theme.anniversary.label}随机寄语（可编辑）`,
        isDefault: true
      };
    } else {
      info = { text: '', label: '', isDefault: false };
    }
    let note = detail.querySelector('.postcard-note');
    if (!info.text) {
      if (note) note.remove();
      return info;
    }
    if (!note) {
      note = document.createElement('div');
      note.className = 'postcard-note';
      note.innerHTML = '<div class="postcard-note-label"></div><div class="postcard-note-text"></div>';
      const stats = detail.querySelector('.postcard-stat-grid');
      if (stats) stats.parentNode.insertBefore(note, stats);
      else detail.insertBefore(note, detail.firstChild);
    }
    note.classList.toggle('is-pool', Boolean(info.isDefault));
    const labelNode = note.querySelector('.postcard-note-label');
    const textNode = note.querySelector('.postcard-note-text');
    if (labelNode) labelNode.textContent = info.label;
    if (textNode) textNode.textContent = info.text;
    return info;
  }

  function savePostcardNote(text) {
    const period = currentPeriods(state.tab, 12).find(p => p.key === state.key);
    if (!period) return;
    const notes = readNotes();
    const value = String(text || '').slice(0, 300);
    if (value.trim()) notes[period.key] = value;
    else delete notes[period.key];
    writeJson(NOTE_KEY, notes);
    // 实时更新卡片上的信笺区，不重绘整个弹窗（避免输入框失焦）
    const info = updatePostcardNotePreview(period, value);
    if (!value.trim() && info && info.isDefault) {
      const input = document.getElementById('postcard-note-input');
      if (input) input.value = info.text;
    }
  }

  function switchPostcardQuote() {
    const period = currentPeriods(state.tab, 12).find(p => p.key === state.key);
    if (!period) return;
    const pool = poolForTheme(postcardTheme(period));
    if (!pool) return;
    const current = quoteIndexFor(period, pool);
    const index = (current + 1) % pool.quotes.length;
    const all = readQuoteSelections();
    all[period.key] = { poolKey: pool.key, index };
    writeJson(ANNV_QUOTE_KEY, all);
    // 切换语录即回到默认寄语；用户再次输入仍可覆盖成本机手写版本
    const notes = readNotes();
    delete notes[period.key];
    writeJson(NOTE_KEY, notes);
    const input = document.getElementById('postcard-note-input');
    if (input) input.value = pool.quotes[index];
    updatePostcardNotePreview(period, '');
  }

  // ================= 📮 写给未来自己的时光信 =================
  function capsuleQuickDates() {
    const today = new Date();
    const out = [];
    const shows = (Array.isArray(AppState.cloudTickets) ? AppState.cloudTickets : [])
      .filter(s => !(typeof isTourCancelled === 'function' && isTourCancelled(s)))
      .map(s => String(s.show_date || s.date || '').slice(0, 10))
      .filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d) && d >= iso(today))
      .sort()[0];
    if (shows) out.push({ label: '下一场演出', value: shows });
    (builtinBaselines() || []).forEach(item => {
      if (!/^\d{2}-\d{2}$/.test(String(item.monthDay || ''))) return;
      const label = item.kind === 'birthday' ? `${item.title}生日` : String(item.title || '纪念日');
      let year = today.getFullYear();
      let value = `${year}-${item.monthDay}`;
      if (value < iso(today)) {
        year += 1;
        value = `${year}-${item.monthDay}`;
      }
      out.push({ label, value });
    });
    const seen = {};
    return out.filter(item => {
      if (seen[item.value] || item.value <= iso(today)) return false;
      seen[item.value] = true;
      return true;
    }).slice(0, 6);
  }

  function capsuleIsOpen(letter) {
    return String(letter.unlockDate || '') <= iso(new Date());
  }
  function capsuleDaysLeft(letter) {
    const target = tsOf(letter.unlockDate);
    if (!Number.isFinite(target)) return 0;
    return Math.max(0, Math.ceil((target - dayStart(new Date()).getTime()) / 86400000));
  }

  function renderFutureTab() {
    const letters = readCapsules().slice().sort((a, b) => String(a.unlockDate || '').localeCompare(String(b.unlockDate || '')));
    const quick = capsuleQuickDates().map(item =>
      `<button type="button" class="postcard-quick-date" onclick="setCapsuleQuickDate('${esc(item.value)}')">${esc(item.label)} · ${esc(item.value)}</button>`).join('');
    const minDate = iso(addDays(new Date(), 1));
    const compose = `<div class="postcard-compose">
      <div class="postcard-compose-title">📮 写给未来的自己</div>
      <p class="postcard-compose-desc">把想说的话封进时光信封，选一个值得期待的日子再拆开。</p>
      <input id="capsule-title" class="postcard-input" maxlength="60" placeholder="信件标题，例如：给一年后的我" />
      <textarea id="capsule-body" class="postcard-input" rows="5" maxlength="3000" placeholder="此刻想对未来的自己说些什么？"></textarea>
      <div class="postcard-quick-dates"><span>解锁日期快捷选项</span><div>${quick || '<span class="postcard-note-hint">暂无内置日期可选，请自定义</span>'}</div></div>
      <label class="postcard-year-pick">自定义解锁日期 <input type="date" id="capsule-date" class="postcard-input" min="${esc(minDate)}" /></label>
      <div class="postcard-compose-actions"><button type="button" class="tour-action-btn" onclick="submitTimeCapsule()">✉️ 封存投递</button></div>
    </div>`;
    const list = letters.length
      ? letters.map(letter => {
        const open = capsuleIsOpen(letter);
        const opened = Boolean(letter.openedAt);
        const expanded = String(state.openedCapsuleId) === String(letter.id) && open;
        const body = expanded ? `<div class="capsule-letter-body">${esc(letter.body)}</div>
          <div class="postcard-detail-actions"><button type="button" class="tour-action-btn" onclick="saveCapsuleImage('${esc(letter.id)}')">⬇️ 保存信件长图</button></div>` : '';
        return `<div class="capsule-item${open ? ' is-openable' : ''}${expanded ? ' is-expanded' : ''}" style="--postcard-accent:${esc(letter.color || memberColor('ONER'))}">
          <div class="capsule-item-head">
            <span class="capsule-seal">${open ? (opened ? '✦' : '✨') : '🔒'}</span>
            <div class="capsule-item-main">
              <div class="capsule-item-title">${open ? esc(letter.title) : '🔒 已封存的时光信'}</div>
              <div class="capsule-item-meta">写于 ${esc(String(letter.createdAt || '').slice(0, 10))} · 解锁 ${esc(letter.unlockDate)} · ${open ? (opened ? '已拆封' : '✨ 可拆封') : `还需 ${capsuleDaysLeft(letter)} 天`}</div>
            </div>
            <button type="button" class="tour-action-btn" onclick="openTimeCapsule('${esc(letter.id)}')">${open ? (opened ? '查看信件' : '拆封') : '尚未到期'}</button>
          </div>
          ${body}
        </div>`;
      }).join('')
      : '<div class="postcard-empty">还没有时光信，写下第一封给未来的自己吧 ✉️</div>';
    return `<div class="postcard-tabs">${[['week', '🗓️ 周报'], ['month', '📅 月报'], ['year', '🎆 年报'], ['future', '📮 时光信']]
      .map(([key, label]) => `<button type="button" class="postcard-tab${state.tab === key ? ' is-active' : ''}" onclick="setPostcardTab('${key}')">${label}</button>`).join('')}</div>
      <div class="postcard-future-layout">${compose}<div class="capsule-list-title">🗂️ 时光信封列表（${letters.length}）</div><div class="capsule-list">${list}</div></div>`;
  }

  function setCapsuleQuickDate(value) {
    const el = document.getElementById('capsule-date');
    if (el) {
      el.value = value;
      el.focus();
    }
  }
  function submitTimeCapsule() {
    const titleEl = document.getElementById('capsule-title');
    const bodyEl = document.getElementById('capsule-body');
    const dateEl = document.getElementById('capsule-date');
    const title = String(titleEl && titleEl.value || '').trim();
    const body = String(bodyEl && bodyEl.value || '').trim();
    const unlockDate = String(dateEl && dateEl.value || '').trim();
    if (!title) { if (typeof toastError === 'function') toastError('请填写信件标题'); return; }
    if (!body) { if (typeof toastError === 'function') toastError('请写下信件正文'); return; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(unlockDate) || unlockDate <= iso(new Date())) {
      if (typeof toastError === 'function') toastError('请选择未来的解锁日期');
      return;
    }
    const letters = readCapsules();
    letters.push({
      id: `capsule-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      title, body, unlockDate,
      createdAt: Date.now(),
      openedAt: 0,
      color: fanColor()
    });
    writeCapsules(letters);
    if (titleEl) titleEl.value = '';
    if (bodyEl) bodyEl.value = '';
    if (dateEl) dateEl.value = '';
    renderMailbox();
    if (typeof showToast === 'function') showToast('📮 时光信已封存，到期后再拆开吧');
  }
  function openTimeCapsule(id) {
    const letters = readCapsules();
    const letter = letters.find(item => String(item.id) === String(id));
    if (!letter) return;
    if (!capsuleIsOpen(letter)) {
      if (typeof showToast === 'function') showToast(`🔒 还剩 ${capsuleDaysLeft(letter)} 天，先别偷看哦`);
      return;
    }
    if (!letter.openedAt) letter.openedAt = Date.now();
    writeCapsules(letters);
    state.openedCapsuleId = String(id);
    state.tab = 'future';
    renderMailbox();
    refreshUnreadDots();
  }
  function checkCapsuleReminders() {
    if (state.capsuleReminderShown) return;
    const visible = REMINDER();
    if (visible && !visible.classList.contains('hidden')) return;
    const pending = readCapsules().filter(letter => capsuleIsOpen(letter) && !letter.openedAt);
    if (!pending.length) return;
    state.capsuleReminderShown = true;
    const wrap = REMINDER();
    const host = document.getElementById('postcard-reminder-envelope');
    if (!wrap || !host) return;
    host.innerHTML = `<div class="postcard-reminder-card" style="--postcard-accent:${esc(fanColor())}">
      <div class="postcard-reminder-seal">✦</div>
      <div class="postcard-reminder-kicker">📮 时光信箱 · ${pending.length} 封可拆封</div>
      <h4>${esc(pending[0].title)}</h4>
      <p>当初写下的话，等到兑现的日子了。去信箱拆开看看，也给那一年的自己一个回应。</p>
      <div class="postcard-reminder-actions">
        <button type="button" class="tour-action-btn" onclick="closePostcardReminder()">稍后再拆</button>
        <button type="button" class="tour-action-btn" onclick="openFutureCapsules()">去拆封 →</button>
      </div>
    </div>`;
    wrap.classList.remove('hidden');
  }
  function openFutureCapsules() {
    closePostcardReminder();
    state.tab = 'future';
    state.openedCapsuleId = '';
    openPostcardMailbox();
  }

  async function openPostcardMailbox() {
    const modal = MODAL();
    if (!modal) return;
    // 票夹数据存在 IndexedDB：打开明信片前先刷新一次，保证已观看票根被计入
    try {
      if (typeof window.refreshTicketWalletCache === 'function') await window.refreshTicketWalletCache();
    } catch (e) { /* 读取失败不影响明信片 */ }
    modal.classList.remove('hidden');
    state.key = state.preview && state.tab !== 'future' ? previewPeriod(state.tab).key : '';
    renderMailbox();
  }
  function closePostcardModal() {
    const modal = MODAL();
    if (modal) modal.classList.add('hidden');
  }
  function setPostcardTab(type) {
    state.tab = ['week', 'month', 'year', 'future'].includes(type) ? type : 'week';
    state.key = state.preview && state.tab !== 'future' ? previewPeriod(state.tab).key : '';
    renderMailbox();
  }
  function togglePostcardPreview() {
    if (state.tab === 'future') return;
    state.preview = !state.preview;
    state.key = state.preview ? previewPeriod(state.tab).key : '';
    renderMailbox();
  }
  function setPostcardPreviewYear(value) {
    state.previewYear = Number(value) || new Date().getFullYear();
    state.key = previewPeriod('year').key;
    renderMailbox();
  }
  function openPostcardPeriod(type, key) {
    const period = currentPeriods(type, 12).find(p => p.key === key);
    if (!period) return;
    state.tab = type;
    state.key = key;
    if (!state.preview) {
      const all = receipts();
      if (!all[key]) all[key] = { deliveredAt: Date.now(), remindedAt: Date.now(), type, label: period.label };
      else if (!all[key].remindedAt) all[key].remindedAt = Date.now();
      saveReceipts(all);
      refreshUnreadDots();
    }
    renderMailbox();
  }
  function togglePostcardAmounts() {
    state.hideAmounts = !state.hideAmounts;
    try { localStorage.setItem(PRIVACY_KEY, state.hideAmounts ? '1' : '0'); } catch (e) { /* ignore */ }
    renderMailbox();
  }

  function openPostcardReminder(period) {
    renderReminderCard(period, true);
  }

  // 派件浮窗内容：顶部 To: 昵称，周期称号降级为小胶囊徽章，与副标题并列
  function renderReminderCard(period, greet) {
    const wrap = REMINDER();
    const host = document.getElementById('postcard-reminder-envelope');
    if (!wrap || !host || !period) return;
    state.reminderPeriod = period;
    const stats = collectStats(period);
    const theme = postcardTheme(period);
    const noteInfo = postcardNoteInfo(period, theme);
    const quoteHtml = noteInfo.isDefault
      ? `<p class="postcard-reminder-quote">“${esc(noteInfo.text)}”</p>`
      : '';
    const periodText = period.start && period.end
      ? `${period.label} · ${period.start} — ${period.end}`
      : String(period.label || '');
    host.innerHTML = `<div class="postcard-reminder-card${theme.anniversary ? ' is-anniversary' : ''}" style="--postcard-accent:${esc(theme.color)}">
      <div class="postcard-reminder-seal">✦</div>
      <div class="postcard-reminder-kicker">✉️ 新明信片送达 · ${esc(theme.stamp)}</div>
      ${recipientHtml('postcard-recipient--reminder')}
      <div class="postcard-badge-row">
        ${titleBadgeHtml(titleFor(stats, period.type))}
        ${periodText ? `<span class="postcard-reminder-period">${esc(periodText)}</span>` : ''}
      </div>
      <p>${esc(messageFor(stats, period.type))}</p>
      ${quoteHtml}
      <div class="postcard-reminder-actions">
        <button type="button" class="tour-action-btn" onclick="closePostcardReminder()">稍后再拆</button>
        <button type="button" class="tour-action-btn" onclick="openPostcardFromReminder('${esc(period.type)}','${esc(period.key)}')">拆开看看 →</button>
      </div>
    </div>`;
    wrap.classList.remove('hidden');
    if (greet === false) return;
    const all = receipts();
    if (all[period.key]) all[period.key].remindedAt = Date.now();
    saveReceipts(all);
    refreshUnreadDots();
  }
  function closePostcardReminder() {
    const wrap = REMINDER();
    if (wrap) wrap.classList.add('hidden');
  }
  function openPostcardFromReminder(type, key) {
    closePostcardReminder();
    openPostcardMailbox();
    setPostcardTab(type);
    openPostcardPeriod(type, key);
  }

  // ================= 高清竖版长图导出（3:4，纯 Canvas 绘制，不读取任何图片文件） =================
  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
  function wrapText(ctx, text, x, y, maxWidth, lineHeight, maxLines) {
    const chars = String(text || '').split('');
    let line = '';
    let lines = 0;
    for (let i = 0; i < chars.length; i += 1) {
      const test = line + chars[i];
      if (ctx.measureText(test).width > maxWidth && line) {
        ctx.fillText(line, x, y);
        y += lineHeight;
        lines += 1;
        line = chars[i];
        if (lines >= maxLines - 1) break;
      } else {
        line = test;
      }
    }
    if (line && lines < maxLines) ctx.fillText(line, x, y);
  }

  function downloadPostcardImage(type, key) {
    const period = currentPeriods(type, 12).find(p => p.key === key);
    if (!period) return;
    const stats = collectStats(period);
    const theme = postcardTheme(period);
    const W = 900;
    const H = 1200;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    const color = theme.color;

    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#f8fafc');
    bg.addColorStop(0.55, '#e8edf3');
    bg.addColorStop(1, '#cbd5e1');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    ctx.save();
    ctx.shadowColor = 'rgba(71,85,105,0.28)';
    ctx.shadowBlur = 42;
    ctx.shadowOffsetY = 18;
    const paper = ctx.createLinearGradient(0, 70, W, H - 70);
    paper.addColorStop(0, '#ffffff');
    paper.addColorStop(1, '#f1f5f9');
    ctx.fillStyle = paper;
    roundRect(ctx, 52, 54, W - 104, H - 108, 32);
    ctx.fill();
    ctx.restore();

    ctx.strokeStyle = 'rgba(148,163,184,0.55)';
    ctx.lineWidth = 2;
    roundRect(ctx, 78, 80, W - 156, H - 160, 22);
    ctx.stroke();

    // 邮戳
    ctx.fillStyle = '#475569';
    ctx.font = 'bold 27px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText('ONERLAND POST', 110, 150);
    ctx.fillStyle = '#64748b';
    ctx.font = '20px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText(theme.stamp, 112, 182);
    ctx.setLineDash([8, 7]);
    ctx.strokeStyle = color;
    roundRect(ctx, 96, 116, 330, 88, 12);
    ctx.stroke();
    ctx.setLineDash([]);
    if (theme.anniversary) {
      ctx.fillStyle = color;
      ctx.font = 'bold 20px -apple-system, BlinkMacSystemFont, sans-serif';
      wrapText(ctx, `🎉 ${theme.anniversary.label}限定邮戳 · ${theme.anniversary.date}`, 112, 240, W - 240, 26, 1);
    }

    // 火漆印章
    ctx.save();
    ctx.shadowColor = color;
    ctx.shadowBlur = 24;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(W - 158, 162, 52, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 36px serif';
    ctx.textAlign = 'center';
    ctx.fillText('✦', W - 158, 175);
    ctx.textAlign = 'left';

    // 收件人：To: 昵称，放在邮戳下方最醒目的位置（点击弹窗内同名位置可改名）
    const nameText0 = recipientName();
    ctx.fillStyle = '#64748b';
    ctx.font = 'bold 24px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText('To', 112, 292);
    const toWidth = ctx.measureText('To').width;
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 44px -apple-system, BlinkMacSystemFont, sans-serif';
    let nameText = nameText0;
    while (nameText.length > 1 && ctx.measureText(nameText).width > W - 300) nameText = nameText.slice(0, -1);
    if (nameText !== nameText0) nameText = `${nameText}…`;
    ctx.fillText(nameText, 112 + toWidth + 14, 292);

    // 周期称号降级为小胶囊徽章，不再占据主标题位
    const badgeText = titleFor(stats, period.type);
    ctx.font = 'bold 19px -apple-system, BlinkMacSystemFont, sans-serif';
    const badgeW = Math.min(ctx.measureText(badgeText).width + 38, W - 224);
    const badgeTop = 320;
    ctx.save();
    ctx.globalAlpha = 0.12;
    ctx.fillStyle = color;
    roundRect(ctx, 110, badgeTop, badgeW, 38, 19);
    ctx.fill();
    ctx.restore();
    ctx.save();
    ctx.globalAlpha = 0.45;
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.5;
    roundRect(ctx, 110, badgeTop, badgeW, 38, 19);
    ctx.stroke();
    ctx.restore();
    ctx.fillStyle = color;
    ctx.font = 'bold 19px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText(badgeText, 129, badgeTop + 26);

    ctx.fillStyle = '#64748b';
    ctx.font = '22px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText(`${period.label} · ${period.start} — ${period.end}`, 112, 400);

    ctx.strokeStyle = color;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(110, 430);
    ctx.lineTo(238, 430);
    ctx.stroke();

    ctx.fillStyle = '#334155';
    ctx.font = '25px -apple-system, BlinkMacSystemFont, sans-serif';
    wrapText(ctx, messageFor(stats, period.type), 112, 490, W - 224, 42, 3);

    const noteInfo = postcardNoteInfo(period, theme);
    if (noteInfo.text) {
      ctx.fillStyle = color;
      ctx.font = 'bold 19px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.fillText(noteInfo.label, 112, 606);
      ctx.fillStyle = '#475569';
      ctx.font = noteInfo.isDefault
        ? 'italic 20px -apple-system, BlinkMacSystemFont, sans-serif'
        : 'italic 22px -apple-system, BlinkMacSystemFont, sans-serif';
      wrapText(ctx, noteInfo.text, 112, noteInfo.isDefault ? 634 : 640, W - 224, noteInfo.isDefault ? 30 : 34, noteInfo.isDefault ? 3 : 2);
    }

    const rows = [
      ['🎤 观演场次', String(stats.visits)],
      ['📍 解锁城市', String(stats.cities.length)],
      ['🃏 新增小卡', String(stats.cardCount)],
      ['📺 物料观看', String(stats.watched)],
      ['🪵 累计功德', String(stats.merit)],
      ['📷 现场照片', String(Number(stats.photos) || 0)],
      ['💰 周期花销', state.hideAmounts ? '••••' : money(stats.expense)]
    ];
    rows.forEach((row, i) => {
      const y = 690 + i * 66;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(226,232,240,0.82)' : 'rgba(248,250,252,0.9)';
      roundRect(ctx, 108, y - 34, W - 216, 54, 14);
      ctx.fill();
      ctx.fillStyle = '#475569';
      ctx.font = '23px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.fillText(row[0], 132, y + 2);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 25px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.fillText(row[1], W - 136, y + 2);
      ctx.textAlign = 'left';
    });

    ctx.fillStyle = '#94a3b8';
    ctx.font = '20px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText('ONERLAND · 每一段追星时光都值得被寄出', 112, H - 116);

    try {
      canvas.toBlob(blob => {
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `ONERLAND-明信片-${period.key}.png`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
        if (typeof showToast === 'function') showToast('✅ 明信片长图已保存到本地');
      }, 'image/png');
    } catch (e) {
      if (typeof showToast === 'function') showToast('⚠️ 长图生成失败，请重试');
    }
  }

  // 拆封后的时光信长图（3:4，纯本机 Canvas 绘制）
  function saveCapsuleImage(id) {
    const letter = readCapsules().find(item => String(item.id) === String(id));
    if (!letter) return;
    const color = safeHex(letter.color, memberColor('ONER'));
    const W = 900;
    const H = 1200;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#f8fafc');
    bg.addColorStop(1, '#cbd5e1');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
    ctx.save();
    ctx.shadowColor = 'rgba(71,85,105,0.28)';
    ctx.shadowBlur = 42;
    ctx.shadowOffsetY = 18;
    ctx.fillStyle = '#ffffff';
    roundRect(ctx, 52, 54, W - 104, H - 108, 32);
    ctx.fill();
    ctx.restore();
    ctx.strokeStyle = 'rgba(148,163,184,0.6)';
    ctx.lineWidth = 2;
    roundRect(ctx, 78, 80, W - 156, H - 160, 22);
    ctx.stroke();

    ctx.fillStyle = '#475569';
    ctx.font = 'bold 25px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText('ONERLAND POST · TIME CAPSULE', 110, 150);
    ctx.fillStyle = color;
    ctx.font = 'bold 21px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText(`解锁日 ${letter.unlockDate}`, 112, 184);
    ctx.save();
    ctx.shadowColor = color;
    ctx.shadowBlur = 24;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(W - 158, 162, 52, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 36px serif';
    ctx.textAlign = 'center';
    ctx.fillText('✦', W - 158, 175);
    ctx.textAlign = 'left';

    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 44px -apple-system, BlinkMacSystemFont, sans-serif';
    wrapText(ctx, String(letter.title || '给未来的自己'), 110, 290, W - 220, 60, 2);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '21px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText(`写于 ${String(letter.createdAt || '').slice(0, 10)} · 拆封于 ${iso(new Date())}`, 112, 410);
    ctx.strokeStyle = color;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(110, 440);
    ctx.lineTo(238, 440);
    ctx.stroke();
    ctx.fillStyle = '#334155';
    ctx.font = '26px -apple-system, BlinkMacSystemFont, sans-serif';
    wrapText(ctx, String(letter.body || ''), 112, 505, W - 224, 44, 12);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '20px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText('ONERLAND · 给未来自己的时光信', 112, H - 116);

    try {
      canvas.toBlob(blob => {
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `ONERLAND-时光信-${letter.unlockDate}.png`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
      }, 'image/png');
    } catch (e) { /* ignore */ }
  }

  // ================= 指南同步 =================
  function registerGuide() {
    const items = window.HELP_GUIDE_ITEMS || (typeof HELP_GUIDE_ITEMS !== 'undefined' ? HELP_GUIDE_ITEMS : null);
    if (!Array.isArray(items) || items.some(item => item && item.id === 'postcard')) return;
    items.push({
      id: 'postcard',
      icon: '✉️',
      title: '追星明信片',
      subtitle: '定期派件 · 手写寄语 · 给未来自己的时光信',
      keywords: ['明信片', '信箱', '周报', '月报', '年报', '邮戳', '火漆', '长图', '隐藏金额', '立即预览', '纪念日', '应援色', '寄语', '时光信', '慢递', '拆封', '收件人', '昵称'],
      points: [
        { t: '✍️ 手写追星寄语 / 🎐 纪念日语录', d: '每张明信片下方都有「✍️ 写下本周期追星寄语」输入框，输入即自动存到本机并实时渲染在信笺区；若统计周期命中 01-09 灵超、04-21 木子洋、07-11 岳岳或 08-30 ONER 出道纪念日，信笺区会先从对应语录池随机抽一句展示，输入框可直接改成你的手写版本，点「🔄 换一句」则在同一池中切换下一句。导出的 3:4 长图会一并带上当前寄语、邮戳与粉籍 / 纪念日火漆印章。' },
        { t: '📮 给未来自己的时光信', d: '信箱切到「📮 时光信」页写标题、正文并选解锁日期：可一键选下一场待开演演出、内置纪念日 / 成员生日，或自定义未来日期。投递后未到期的信是火漆封印状态，只显示写信日、解锁日与倒计时，正文不可偷看；到期自动标「✨ 可拆封」，打开网站时弹未读提醒，拆封后展现全文并可保存长图。' },
        { t: '✉️ 自动派件与未读提醒', d: '周报在每周日 20:00 起（或下周首次打开页面时）派件，月报在每月 1 日首次打开时派上月，年报从 12 月 31 日起或次年 1 月首次打开时派发。到点后会显示带红点的「✉️ 明信片」入口并弹出一次拆信浮窗，关闭即标记本期已提醒，不重复打扰。' },
        { t: '👁️ 立即预览当期', d: '信箱顶部点「👁️ 立即预览当期明信片」即可不等待派件时间，实时查看本周 / 本月 / 年度明信片；年报预览可右侧选年份。预览可直接导出长图，不会写入派件与已签收记录。' },
        { t: '📬 信箱与隐私', d: '「🎫 足迹」页顶部或首页右上角的「✉️ 追星明信片」都可打开信箱，切换周报 / 月报 / 年报查看当期与历史明信片；周期花销可点「🙈 隐藏金额」切换为圆点，设置只存本机。' },
        { t: '🎨 配色与内置纪念日', d: '常规明信片的火漆印章、邮戳与边框光晕跟随本地粉籍应援色（团粉默认全员心跳红，唯粉 / CP 取对应成员色）；若统计周期包含 01-09、04-21、07-11 或 08-30（以首页时光提醒的内置日期库为准），则该张明信片自动切换为对应成员 / ONER 组合应援色，并加盖「XX 限定邮戳」、从对应数字语录池随机展示一句。颜色与日期都读项目配置，语录池与电子木鱼共用同一份，不在明信片里另写一份。' },
        { t: '🖼️ 明信片内容与长图', d: '冷白银灰微拟态纸张，右上角带 ONERLAND POST 邮戳；卡片顶部以「To: 昵称」作为主标题，昵称读取本机已保存的称呼（未设置默认「万能人」），点昵称即可改名并同步保存到本机；周期称号改为昵称下方的小胶囊徽章，与周期副标题并列。自动汇总该周期足迹场次与城市、演唱会/音乐节/周年派对/晚会歌会分布、新增小卡与花销、物料观看条数、电子木鱼累计功德，并生成寄语。点「⬇️ 保存明信片长图」在本机生成 3:4 高清竖版 PNG（顶部同样带 To: 昵称），不上传服务器。' },
        { t: '🎧 明信片里的歌单亮点', d: '周报 / 月报 / 年报会自动读取当期日期范围内你标记已看的演出歌单，额外展示两行亮点：`🎧 本期现场单曲循环 · 《歌名》 现场 N 次`（该周期现场听过次数最多的曲目）与 `✨ 解锁稀有现场 · 《歌名》`（当期解锁了全站只唱过 1～2 次的稀有曲目时出现）。当期没有观演记录或对应演出暂无歌单数据时，这两行会整体隐藏，不留空白占位。' }
      ]
    });
    if (typeof renderHelpGuide === 'function') renderHelpGuide();
  }

  // 全局入口
  // 相册照片数变化后，若明信片弹窗正开着就顺手刷新统计
  function refreshPostcardIfOpen() {
    const modal = MODAL();
    if (!modal || modal.classList.contains('hidden')) return;
    try { renderMailbox(); } catch (e) { /* ignore */ }
  }
  window.refreshPostcardIfOpen = refreshPostcardIfOpen;
  window.openPostcardMailbox = openPostcardMailbox;
  window.closePostcardModal = closePostcardModal;
  window.setPostcardTab = setPostcardTab;
  window.togglePostcardPreview = togglePostcardPreview;
  window.setPostcardPreviewYear = setPostcardPreviewYear;
  window.openPostcardPeriod = openPostcardPeriod;
  window.togglePostcardAmounts = togglePostcardAmounts;
  window.downloadPostcardImage = downloadPostcardImage;
  window.openPostcardReminder = openPostcardReminder;
  window.closePostcardReminder = closePostcardReminder;
  window.openPostcardFromReminder = openPostcardFromReminder;
  window.savePostcardNote = savePostcardNote;
  window.switchPostcardQuote = switchPostcardQuote;
  window.setCapsuleQuickDate = setCapsuleQuickDate;
  window.submitTimeCapsule = submitTimeCapsule;
  window.openTimeCapsule = openTimeCapsule;
  window.saveCapsuleImage = saveCapsuleImage;
  window.openFutureCapsules = openFutureCapsules;
  window.ensurePostcardDelivery = ensureDelivery;
  window.editPostcardRecipient = editPostcardRecipient;

  function boot() {
    registerGuide();
    refreshUnreadDots();
    document.addEventListener('onerland:setlist-ready', () => {
      const modal = MODAL && MODAL();
      if (!modal || modal.classList.contains('hidden')) return;
      try { renderMailbox(); } catch (e) { /* ignore */ }
    });
    setTimeout(() => { try { ensureDelivery(true); } catch (e) { /* ignore */ } }, 900);
    setTimeout(() => { try { checkCapsuleReminders(); } catch (e) { /* ignore */ } }, 1500);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
