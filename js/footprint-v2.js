/* ================= 足迹页 v2（2026-12-29）· 管理员试用 =================
   访客不启用：继续使用原足迹页。
   数据联动：AppState.footprints（已点亮）+ 我的票夹 IndexedDB 记录（已看 / 想看）。
   旧记录缺少评分 / 一句话 / 花费 / 现场小时时不报错，按空值安全展示；
   在卡片内「编辑记录」补写后仅保存在本机记录。 */
(function () {
  'use strict';

  const TRIAL_KEY = 'onerland_footprint_v2_admin_trial_v1';
  const CURRENCY_META = [
    { code: 'CNY', symbol: '¥' },
    { code: 'HKD', symbol: 'HK$' },
    { code: 'TWD', symbol: 'NT$' },
    { code: 'JPY', symbol: 'JP¥' },
    { code: 'KRW', symbol: '₩' },
    { code: 'USD', symbol: '$' },
    { code: 'SGD', symbol: 'S$' },
    { code: 'THB', symbol: '฿' },
    { code: 'GBP', symbol: '£' },
    { code: 'EUR', symbol: '€' },
    { code: 'AUD', symbol: 'A$' }
  ];
  const state = {
    status: 'all',      // all | watched | want
    year: '',
    view: 'calendar',   // calendar | map | rating
    mapMode: 'province', // province | route | pin
    mapProvince: '',
    mapCity: '',
    showMapLabels: true,
    section: 'timeline', // timeline | summary 两段真切换
    pendingSectionScroll: false,
    editing: -1,
    items: [],
    years: []
  };

  let legacyRenderFootprintPage = null;

  function adminAllowed() {
    try {
      if (typeof window.homeV5AdminAllowed === 'function') return Boolean(window.homeV5AdminAllowed());
      return Boolean(typeof AppState !== 'undefined' && AppState && (AppState.isAdmin || AppState.isAdminPasswordVerified));
    } catch (e) { return false; }
  }

  function toolMode() {
    try { return typeof window.isToolMode === 'function' && window.isToolMode(); } catch (e) { return false; }
  }

  function trialStored() {
    try { return localStorage.getItem(TRIAL_KEY); } catch (e) { return ''; }
  }

  function trialEnabled() {
    if (!adminAllowed()) return false;
    // 管理员试用在完整版与纯工具模式保持一致；访客始终走旧版，不改变访客端
    return trialStored() !== '0';
  }

  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, ch => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[ch]));
  }

  function cleanText(v) {
    return String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
  }

  function normText(v) {
    return String(v == null ? '' : v).toLowerCase().replace(/[\s·•\-—_/\\()（）【】\[\]「」]/g, '');
  }

  function numOrNull(v) {
    if (v == null || v === '') return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }

  function parseRating(v) {
    const n = numOrNull(v);
    if (n == null || n <= 0) return null;
    return Math.max(0.5, Math.min(5, Math.round(n * 2) / 2));
  }

  function normalizeCurrency(v) {
    const raw = cleanText(v).toUpperCase();
    if (!raw) return 'CNY';
    if (CURRENCY_META.some(c => c.code === raw)) return raw;
    if (raw === 'RMB' || raw === '¥' || raw === '￥' || raw === '元') return 'CNY';
    if (raw === '港币') return 'HKD';
    if (raw === '日元' || raw === '日币') return 'JPY';
    if (raw === '美元') return 'USD';
    if (raw === '韩元' || raw === '韩币') return 'KRW';
    if (raw === '台币' || raw === '新台币') return 'TWD';
    return 'CNY';
  }

  function currencySymbol(code) {
    const hit = CURRENCY_META.find(c => c.code === normalizeCurrency(code));
    return hit ? hit.symbol : '¥';
  }

  function normDate(v) {
    const raw = cleanText(v).slice(0, 10);
    return /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : '';
  }

  function formatMoney(n) {
    const v = Number(n) || 0;
    return v.toFixed(Math.abs(v % 1) > 0.001 ? 2 : 0).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  function formatHours(n) {
    const v = Math.round((Number(n) || 0) * 10) / 10;
    return Number.isInteger(v) ? String(v) : v.toFixed(1);
  }

  function weekdayOf(dateStr) {
    const d = normDate(dateStr);
    if (!d) return '';
    const p = d.split('-').map(Number);
    const dt = new Date(p[0], p[1] - 1, p[2]);
    if (Number.isNaN(dt.getTime())) return '';
    return ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][dt.getDay()] || '';
  }

  function dateDisplay(dateStr) {
    const d = normDate(dateStr);
    if (!d) return '';
    return d.replace(/-/g, '.');
  }

  function todayIso() {
    try {
      if (typeof window.getLocalTodayIso === 'function') return window.getLocalTodayIso();
    } catch (e) { /* ignore */ }
    const now = new Date();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${now.getFullYear()}-${m}-${d}`;
  }

  function posterOfRaw(raw) {
    const f = raw || {};
    const direct = cleanText(f.poster || f.posterUrl || f.poster_url || '');
    if (direct) {
      try {
        if (typeof window.posterSrcFor === 'function') return window.posterSrcFor(f, direct) || direct;
      } catch (e) { /* ignore */ }
      return direct;
    }
    try {
      if (typeof window.footprintPosterOf === 'function') {
        return window.footprintPosterOf({
          title: f.title || f.showTitle || '',
          date: f.date || f.showDate || '',
          venue: f.venue || '',
          showKey: f.showKey || ''
        }) || '';
      }
    } catch (e) { /* ignore */ }
    return '';
  }

  function cityOfRecord(f) {
    try {
      if (typeof window.fpArchiveCityOf === 'function') {
        const c = window.fpArchiveCityOf(f);
        if (c) return c;
      }
    } catch (e) { /* ignore */ }
    try {
      if (typeof window.detectFootprintCity === 'function') {
        return window.detectFootprintCity({
          city: f.city || '',
          title: f.title || f.showTitle || '',
          venue: f.venue || ''
        }) || '';
      }
    } catch (e) { /* ignore */ }
    return cleanText(f.city || '');
  }

  function normalizeFootprint(f, wallet, order) {
    const title = cleanText(f.title || f.showTitle || (wallet && wallet.showTitle) || '未命名场次');
    const date = normDate(f.date || (wallet && wallet.showDate) || '');
    const venue = cleanText(f.venue || (wallet && wallet.venue) || '');
    const city = cityOfRecord(f) || cityOfRecord({
      city: f.city || '',
      title,
      venue
    });
    const seat = cleanText(f.seatArea || (wallet && wallet.seat) || '');
    const rawRating = f.rating != null ? f.rating : (wallet && wallet.rating);
    const rawCost = f.cost != null ? f.cost : (f.price != null ? f.price : (wallet && wallet.price));
    const costNum = numOrNull(rawCost);
    const cost = costNum != null && costNum >= 0 ? costNum : null;
    const rawHours = f.liveHours != null ? f.liveHours : (wallet && wallet.liveHours);
    const hoursNum = numOrNull(rawHours);
    const liveHours = hoursNum != null && hoursNum > 0 ? hoursNum : 2.5;
    const oneLiner = cleanText(f.oneLiner || f.experienceNote || (wallet && wallet.oneLiner) || '');
    return {
      key: `fp:${String(f.id == null ? '' : f.id)}:${order}`,
      source: 'fp',
      rawId: String(f.id == null ? '' : f.id),
      walletId: wallet ? String(wallet.id == null ? '' : wallet.id) : '',
      status: 'watched',
      title,
      date,
      venue,
      city,
      seat,
      showKey: cleanText(f.showKey || (wallet && wallet.showKey) || ''),
      poster: posterOfRaw(f),
      rating: parseRating(rawRating),
      oneLiner,
      cost,
      currency: normalizeCurrency(f.currency || (wallet && wallet.currency) || 'CNY'),
      liveHours
    };
  }

  function normalizeWallet(w, order) {
    const title = cleanText(w.showTitle || w.title || w.showName || '未命名场次');
    const date = normDate(w.showDate || w.date || '');
    const venue = cleanText(w.venue || '');
    const explicit = typeof w.watched === 'boolean' ? w.watched : null;
    const watched = explicit != null ? explicit : (!date || date < todayIso());
    const city = cityOfRecord({ city: w.city || '', title, venue });
    const cost = numOrNull(w.price != null ? w.price : w.cost);
    const hours = numOrNull(w.liveHours);
    return {
      key: `wallet:${String(w.id == null ? '' : w.id)}:${order}`,
      source: 'wallet',
      rawId: String(w.id == null ? '' : w.id),
      walletId: String(w.id == null ? '' : w.id),
      status: watched ? 'watched' : 'want',
      title,
      date,
      venue,
      city,
      seat: cleanText(w.seat || ''),
      showKey: cleanText(w.showKey || ''),
      poster: posterOfRaw({
        poster: w.poster || w.posterUrl || '',
        title,
        date,
        venue,
        showKey: w.showKey || ''
      }),
      rating: parseRating(w.rating),
      oneLiner: cleanText(w.oneLiner || ''),
      cost: cost != null && cost >= 0 ? cost : null,
      currency: normalizeCurrency(w.currency || 'CNY'),
      liveHours: hours != null && hours > 0 ? hours : 2.5
    };
  }

  function walletMatchKeys(f) {
    const keys = [];
    const date = normDate(f.date || f.showDate || '');
    const showKey = cleanText(f.showKey || '');
    if (showKey && date) keys.push(`k:${showKey}|${date}`);
    const title = normText(f.title || f.showTitle || '');
    if (date && title) keys.push(`t:${date}|${title}`);
    const venue = normText(f.venue || '');
    if (date && venue) keys.push(`v:${date}|${venue}`);
    return keys;
  }

  function buildModel() {
    let fps = [];
    try {
      fps = typeof window.getActiveFootprints === 'function'
        ? (window.getActiveFootprints() || [])
        : (Array.isArray(AppState.footprints) ? AppState.footprints.slice() : []);
    } catch (e) { fps = []; }
    let wallets = [];
    try {
      wallets = typeof window.getTicketWalletRecords === 'function'
        ? (window.getTicketWalletRecords() || [])
        : [];
    } catch (e) { wallets = []; }
    wallets = (wallets || []).filter(Boolean);

    const walletMap = new Map();
    wallets.forEach(w => {
      walletMatchKeys({
        showKey: w.showKey || '',
        date: w.showDate || w.date || '',
        title: w.showTitle || w.title || '',
        venue: w.venue || ''
      }).forEach(k => {
        if (!walletMap.has(k)) walletMap.set(k, []);
        walletMap.get(k).push(w);
      });
    });

    const usedWallet = new Set();
    const items = [];
    (fps || []).filter(Boolean).forEach((f, i) => {
      let matched = null;
      const keys = walletMatchKeys(f);
      for (let j = 0; j < keys.length && !matched; j++) {
        const list = walletMap.get(keys[j]) || [];
        matched = list.find(w => !usedWallet.has(String(w.id))) || null;
      }
      if (matched) usedWallet.add(String(matched.id));
      items.push(normalizeFootprint(f, matched, i));
    });

    wallets.forEach((w, i) => {
      if (usedWallet.has(String(w.id))) return;
      items.push(normalizeWallet(w, i));
    });

    items.sort((a, b) => {
      const da = a.date || '0000-00-00';
      const db = b.date || '0000-00-00';
      if (da !== db) return db.localeCompare(da);
      if (a.status !== b.status) return a.status === 'watched' ? -1 : 1;
      return a.title.localeCompare(b.title, 'zh-Hans-CN');
    });
    state.items = items;

    const yearSet = new Set();
    items.forEach(it => {
      const y = it.date.slice(0, 4);
      if (/^\d{4}$/.test(y)) yearSet.add(y);
    });
    state.years = Array.from(yearSet).sort((a, b) => b.localeCompare(a));
    if (!state.years.length) {
      const cy = String(new Date().getFullYear());
      state.years = [cy];
      state.year = cy;
    } else if (!state.year || state.years.indexOf(state.year) < 0) {
      const withWatched = state.years.find(y =>
        items.some(it => it.status === 'watched' && it.date.slice(0, 4) === y)
      );
      state.year = withWatched || state.years[0];
    }
  }

  function statusItems() {
    if (state.status === 'watched') return state.items.filter(it => it.status === 'watched');
    if (state.status === 'want') return state.items.filter(it => it.status === 'want');
    return state.items;
  }

  function yearItems(year, onlyWatched) {
    return state.items.filter(it => {
      if (!it.date || it.date.slice(0, 4) !== year) return false;
      if (onlyWatched && it.status !== 'watched') return false;
      return true;
    });
  }

  function starsHtml(rating) {
    const r = rating == null ? 0 : Number(rating);
    let out = '<span class="fpv2-stars" aria-hidden="true">';
    for (let i = 1; i <= 5; i++) {
      if (r >= i) out += '<span class="is-on">★</span>';
      else if (r >= i - 0.5) out += '<span class="is-half">★</span>';
      else out += '<span>★</span>';
    }
    out += '</span>';
    return out;
  }

  function ratingLabelHtml(item) {
    if (item.status === 'want') {
      return `<span class="fpv2-rating-empty">想看 · 看完再打分</span>`;
    }
    if (item.rating == null) {
      return `${starsHtml(null)}<span class="fpv2-rating-empty">未评分</span>`;
    }
    return `${starsHtml(item.rating)}<span class="fpv2-rating-num">${item.rating.toFixed(item.rating % 1 ? 1 : 0)} / 5</span>`;
  }

  function cardHtml(item, idx) {
    const yearMeta = item.date ? item.date.slice(0, 4) : '';
    const dateText = item.date ? `${dateDisplay(item.date)} ${weekdayOf(item.date)}`.trim() : '日期待补';
    const placeText = [item.city, item.venue].filter(Boolean).join(' · ') || '场馆待补';
    const fallbackCity = cleanText(item.city) || '现场';
    const posterFallback = `<strong>${esc(fallbackCity)}</strong><span>LIVE ARCHIVE</span>`;
    const posterHtml = item.poster
      ? `<img src="${esc(item.poster)}" alt="${esc(item.title)} 海报" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.style.display='none'; this.nextElementSibling && (this.nextElementSibling.style.display='flex');" />
         <span class="fpv2-poster-fallback" style="display:none">${posterFallback}</span>`
      : `<span class="fpv2-poster-fallback">${posterFallback}</span>`;
    const statusText = item.status === 'watched' ? '已看' : '想看';
    const oneLinerHtml = item.oneLiner
      ? `<p class="fpv2-quote">“${esc(item.oneLiner)}”</p>`
      : `<p class="fpv2-quote is-empty">${item.status === 'want' ? '还没去，先收进想看清单。' : '还没有写一句话，点「编辑记录」补一句。'}</p>`;
    const editorHtml = state.editing === idx ? editorHtmlFor(item, idx) : '';
    const yearAnchor = state.editing === idx ? '' : '';
    return `
      <article class="fpv2-card${item.status === 'want' ? ' is-want' : ''}" data-year="${esc(yearMeta)}"${yearAnchor}>
        <div class="fpv2-axis" aria-hidden="true"><span class="fpv2-node"></span></div>
        <div class="fpv2-card-inner">
          <div class="fpv2-poster">
            ${posterHtml}
            <span class="fpv2-poster-badge">${statusText}</span>
          </div>
          <div class="fpv2-info">
            <div class="fpv2-card-head">
              <h3 class="fpv2-card-title">${esc(item.title)}</h3>
            </div>
            <div class="fpv2-meta-grid">
              <span class="fpv2-meta-item is-date"><i>日期</i><b>${esc(dateText)}</b></span>
              <span class="fpv2-meta-item"><i>场馆</i><b>${esc(placeText)}</b></span>
              <span class="fpv2-meta-item${item.seat ? '' : ' is-empty'}"><i>座位</i><b>${esc(item.seat || '座位待补')}</b></span>
            </div>
            <div class="fpv2-rating-row">${ratingLabelHtml(item)}</div>
            ${oneLinerHtml}
            <div class="fpv2-card-actions">
              <button type="button" class="fpv2-mini-btn is-primary" onclick="fpv2ToggleEdit(${idx})">${state.editing === idx ? '收起编辑' : '编辑记录'}</button>
              <button type="button" class="fpv2-mini-btn" onclick="openTicketWallet()">去票夹</button>
            </div>
          </div>
          ${editorHtml}
        </div>
      </article>`;
  }

  function editorHtmlFor(item, idx) {
    const ratingOptions = ['<option value="">未评分</option>']
      .concat([1, 2, 3, 4, 5].map(n => `<option value="${n}"${Number(item.rating) === n ? ' selected' : ''}>${n} 星</option>`))
      .join('');
    const currencyOptions = CURRENCY_META.map(c =>
      `<option value="${c.code}"${normalizeCurrency(item.currency) === c.code ? ' selected' : ''}>${c.code} ${c.symbol}</option>`
    ).join('');
    const costVal = item.cost != null ? item.cost : '';
    return `
      <form class="fpv2-edit-form" onsubmit="event.preventDefault(); fpv2SaveEdit(${idx}, this)">
        <div class="fpv2-edit-grid">
          <label class="fpv2-edit-field"><span>评分</span><select name="rating">${ratingOptions}</select></label>
          <label class="fpv2-edit-field"><span>座位</span><input type="text" name="seat" maxlength="40" value="${esc(item.seat)}" placeholder="如 内场B区 12排" /></label>
          <label class="fpv2-edit-field"><span>花费</span><input type="number" name="cost" min="0" step="0.01" inputmode="decimal" value="${esc(costVal)}" placeholder="0" /></label>
          <label class="fpv2-edit-field"><span>币种</span><select name="currency">${currencyOptions}</select></label>
          <label class="fpv2-edit-field"><span>现场小时</span><input type="number" name="liveHours" min="0.5" step="0.5" inputmode="decimal" value="${esc(item.liveHours || 2.5)}" /></label>
          <label class="fpv2-edit-field fpv2-edit-wide"><span>一句话</span><input type="text" name="oneLiner" maxlength="120" value="${esc(item.oneLiner)}" placeholder="写一句这场演出的记忆点" /></label>
        </div>
        <div class="fpv2-edit-actions">
          <button type="button" class="fpv2-btn-cancel" onclick="fpv2ToggleEdit(${idx})">取消</button>
          <button type="submit" class="fpv2-btn-save">保存记录</button>
        </div>
      </form>`;
  }

  function timelineHtml() {
    const rows = statusItems().map((it, _i, arr) => [it, state.items.indexOf(it)]);
    if (!rows.length) {
      const isFiltered = state.status !== 'all';
      return `<div class="fpv2-empty">
        <strong>${isFiltered ? '这个筛选下还没有记录' : '还没有观演记录'}</strong>
        ${isFiltered ? '换个筛选看看，或者去票夹里补一场演出。' : '在票夹里记下票根、标记已看或想看，这里就会慢慢长成时间轴。'}
        ${isFiltered ? '<br/><button type="button" class="fpv2-empty-btn" onclick="fpv2SetStatus(\'all\')">查看全部</button>' : '<br/><button type="button" class="fpv2-empty-btn" onclick="openTicketWallet()">打开我的票夹</button>'}
      </div>`;
    }
    let out = '';
    let lastYear = '';
    rows.forEach(([item, idx]) => {
      const y = item.date ? item.date.slice(0, 4) : '待补年份';
      if (y !== lastYear) {
        lastYear = y;
        const yearCount = rows.filter(([it]) => (it.date ? it.date.slice(0, 4) : '待补年份') === y).length;
        out += `<div class="fpv2-year-head">
          <span class="fpv2-year-label">${esc(y)}</span>
          <span class="fpv2-year-meta">${yearCount} 场</span>
          <span class="fpv2-year-line"></span>
        </div>`;
      }
      out += cardHtml(item, idx);
    });
    return `<div class="fpv2-timeline">${out}</div>`;
  }

  function computeYearStats(year) {
    const allYear = yearItems(year, false);
    const watched = allYear.filter(it => it.status === 'watched');
    const cities = new Set(watched.map(it => it.city).filter(Boolean));
    const hours = watched.reduce((sum, it) => sum + (Number(it.liveHours) || 2.5), 0);
    const costs = {};
    watched.forEach(it => {
      const c = Number(it.cost) || 0;
      if (c > 0) {
        const cur = normalizeCurrency(it.currency);
        costs[cur] = (costs[cur] || 0) + c;
      }
    });
    const months = Array.from({ length: 12 }, (_, i) => ({ month: i + 1, count: 0, cost: 0 }));
    watched.forEach(it => {
      const m = Number(it.date.slice(5, 7));
      if (m >= 1 && m <= 12) {
        months[m - 1].count += 1;
        months[m - 1].cost += Math.max(0, Number(it.cost) || 0);
      }
    });
    const dist = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    let ratedCount = 0;
    let ratingSum = 0;
    watched.forEach(it => {
      if (it.rating == null) return;
      ratedCount += 1;
      ratingSum += it.rating;
      const bucket = Math.max(1, Math.min(5, Math.round(it.rating)));
      dist[bucket] += 1;
    });
    const cityCounts = {};
    watched.forEach(it => {
      if (!it.city) return;
      cityCounts[it.city] = (cityCounts[it.city] || 0) + 1;
    });
    const topCities = Object.entries(cityCounts).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh-Hans-CN'));
    return {
      allYear,
      watched,
      want: allYear.filter(it => it.status === 'want'),
      cities,
      hours,
      costs,
      months,
      dist,
      ratedCount,
      ratingAvg: ratedCount ? ratingSum / ratedCount : null,
      topCities
    };
  }

  function costTextOf(costs) {
    const entries = Object.entries(costs || {}).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
    if (!entries.length) return '暂无花费';
    return entries.map(([cur, amount]) => `${currencySymbol(cur)}${formatMoney(amount)}`).join(' · ');
  }

  function shareMonthsHtml(months) {
    const max = Math.max(1, ...months.map(m => m.count));
    return months.map(m => {
      const h = m.count ? Math.max(12, Math.round((m.count / max) * 100)) : 5;
      return `<span class="fpv2-share-month" title="${m.month} 月 · ${m.count} 场">
        <b class="fpv2-share-month-val">${m.count ? m.count : ''}</b>
        <span class="fpv2-share-bar-track"><i style="height:${h}%"></i></span>
        <em>${m.month}</em>
      </span>`;
    }).join('');
  }

  function summaryHtml() {
    const st = computeYearStats(state.year);
    const topCityText = st.topCities.length ? `最常去 ${st.topCities[0][0]}` : '还没有城市记录';
    const yearChips = state.years.map(y =>
      `<button type="button" class="fpv2-year-chip${y === state.year ? ' is-active' : ''}" onclick="fpv2SetYear('${esc(y)}')">${esc(y)}</button>`
    ).join('');

    return `
      <section class="fpv2-panel fpv2-summary-panel" aria-label="年度总结">
        <div class="fpv2-summary-head">
          <div>
            <h2 class="fpv2-sec-title">年度总结</h2>
          </div>
          <div class="fpv2-year-tabs" role="group" aria-label="选择年份">${yearChips}</div>
        </div>
        <div class="fpv2-share-card" aria-label="${esc(state.year)} 年度晒单图">
          <div class="fpv2-share-head">
            <div>
              <span class="fpv2-share-eyebrow">ONERLAND · YEAR IN LIVE</span>
              <h3 class="fpv2-share-title">我的 ${esc(state.year)} 年现场</h3>
            </div>
          </div>
          <div class="fpv2-share-main">
            <div class="fpv2-share-count"><strong>${st.watched.length}</strong><span>场已看</span></div>
            <div class="fpv2-share-mini">
              <div><b>${st.cities.size}</b><span>座城市</span></div>
              <div><b>${esc(formatHours(st.hours))}h</b><span>现场</span></div>
              <div><b>${st.ratingAvg != null ? st.ratingAvg.toFixed(1) : '—'}</b><span>平均评分</span></div>
            </div>
          </div>
          <div class="fpv2-share-months" aria-hidden="true">${shareMonthsHtml(st.months)}</div>
          <div class="fpv2-share-foot">
            <span>${esc(topCityText)}</span>
            <span>总花费 ${esc(costTextOf(st.costs))}</span>
          </div>
        </div>
        <div class="fpv2-views">
          <div class="fpv2-views-head">
            <div class="fpv2-views-title-wrap">
              <h3 class="fpv2-views-title">回看这一年</h3>
              <p class="fpv2-views-sub">${esc(state.year)} 年 · 想看的场次也会在日历和地图里标出</p>
            </div>
            <div class="fpv2-seg daily-subtabs" style="--fpv2-seg-cols:3;--fpv2-seg-width:330px" role="tablist" aria-label="总结视图">
              <button type="button" class="daily-subtab${state.view === 'calendar' ? ' is-active' : ''}" onclick="fpv2SetView('calendar')" role="tab" aria-selected="${state.view === 'calendar'}">日历</button>
              <button type="button" class="daily-subtab${state.view === 'map' ? ' is-active' : ''}" onclick="fpv2SetView('map')" role="tab" aria-selected="${state.view === 'map'}">地图</button>
              <button type="button" class="daily-subtab${state.view === 'rating' ? ' is-active' : ''}" onclick="fpv2SetView('rating')" role="tab" aria-selected="${state.view === 'rating'}">评分</button>
            </div>
          </div>
          ${summaryViewHtml(st)}
        </div>
      </section>`;
  }

  function summaryViewHtml(st) {
    if (state.view === 'map') return mapViewHtml(st);
    if (state.view === 'rating') return ratingViewHtml(st);
    return calendarViewHtml(st);
  }

  function calendarViewHtml(st) {
    if (!st.allYear.length) {
      return `<div class="fpv2-empty"><strong>${esc(state.year)} 年还没有记录</strong>换一个年份，或去票夹里记一场演出。</div>`;
    }
    const y = Number(state.year);
    const byDate = new Map();
    st.allYear.forEach(it => {
      if (!it.date) return;
      const box = byDate.get(it.date) || { watched: 0, want: 0, titles: [] };
      box[it.status] += 1;
      box.titles.push(it.title);
      byDate.set(it.date, box);
    });
    const weekdayLabels = ['日', '一', '二', '三', '四', '五', '六'];
    const monthsHtml = Array.from({ length: 12 }, (_, mi) => {
      const m = mi + 1;
      const firstDow = new Date(y, mi, 1).getDay();
      const daysInMonth = new Date(y, m, 0).getDate();
      const monthPrefix = `${state.year}-${String(m).padStart(2, '0')}`;
      let monthShows = 0;
      Object.keys(byDate).forEach(d => { if (d.indexOf(monthPrefix) === 0) monthShows += 1; });
      let cells = '';
      for (let b = 0; b < firstDow; b++) cells += '<span class="fpv2-cal-day is-blank"></span>';
      for (let d = 1; d <= daysInMonth; d++) {
        const ds = `${monthPrefix}-${String(d).padStart(2, '0')}`;
        const hit = byDate.get(ds);
        let cls = 'fpv2-cal-day';
        let title = ds;
        if (hit) {
          const hasW = hit.watched > 0;
          const hasWant = hit.want > 0;
          if (hasW) cls += ' has-watched';
          if (hasWant) cls += ' has-want';
          if (hasW && hasWant) cls += ' has-both';
          title = `${ds} · ${hasW ? '已看 ' + hit.watched : '想看 ' + hit.want} · ${hit.titles.join(' / ')}`;
        }
        cells += `<span class="${cls}" title="${esc(title)}">${d}</span>`;
      }
      return `<div class="fpv2-cal-month">
        <div class="fpv2-cal-month-head"><strong>${m} 月</strong><span>${monthShows ? monthShows + ' 天有演出' : '—'}</span></div>
        <div class="fpv2-cal-weekdays">${weekdayLabels.map(w => `<span>${w}</span>`).join('')}</div>
        <div class="fpv2-cal-days">${cells}</div>
      </div>`;
    }).join('');
    return `<div class="fpv2-cal-grid">${monthsHtml}</div>
      <div class="fpv2-cal-legend">
        <span class="fpv2-legend-item"><span class="fpv2-legend-dot"></span>已看</span>
        <span class="fpv2-legend-item"><span class="fpv2-legend-dot is-want"></span>想看</span>
      </div>`;
  }

  function provinceGeoNameOf(shortName, mapObj) {
    const short = cleanText(shortName);
    if (!short || !mapObj || !mapObj.provinces) return '';
    try {
      if (typeof PROVINCE_GEO_KEY !== 'undefined' && PROVINCE_GEO_KEY[short]) return PROVINCE_GEO_KEY[short];
    } catch (e) { /* ignore */ }
    const names = Object.keys(mapObj.provinces);
    return names.find(n => n.indexOf(short) === 0 || short.indexOf(n.replace(/(省|市|自治区|特别行政区|壮族|回族|维吾尔)/g, '')) === 0) || '';
  }

  function v2ProvinceShortMap(mapObj) {
    const out = {};
    try {
      if (typeof PROVINCE_GEO_KEY !== 'undefined' && PROVINCE_GEO_KEY) {
        Object.keys(PROVINCE_GEO_KEY).forEach(k => { if (PROVINCE_GEO_KEY[k]) out[PROVINCE_GEO_KEY[k]] = k; });
      }
    } catch (e) { /* ignore */ }
    Object.keys((mapObj && mapObj.provinces) || {}).forEach(geoName => {
      if (out[geoName]) return;
      out[geoName] = String(geoName).replace(/(省|市|自治区|特别行政区)$/g, '');
    });
    return out;
  }

  function v2ProvinceRawOfCity(city) {
    if (!city) return '';
    try { return typeof window.getProvinceOfCity === 'function' ? (window.getProvinceOfCity(city) || '') : ''; } catch (e) { return ''; }
  }

  function v2CityPoint(city) {
    if (!city) return null;
    try {
      const xy = typeof window.citySvgPoint === 'function' ? window.citySvgPoint(city) : null;
      if (xy && Number.isFinite(xy[0]) && Number.isFinite(xy[1])) return [xy[0], xy[1]];
    } catch (e) { /* ignore */ }
    return null;
  }

  function v2RoutePoints(watched) {
    const rows = (watched || []).slice().sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
    const points = [];
    rows.forEach(it => {
      const city = cleanText(it.city);
      if (!city) return;
      try { if (typeof window.fpIsUnknownCity === 'function' && window.fpIsUnknownCity(city)) return; } catch (e) { /* ignore */ }
      const prov = v2ProvinceRawOfCity(city);
      if (!prov) return;
      const xy = v2CityPoint(city);
      if (!xy) return;
      const prev = points[points.length - 1];
      if (prev && (prev.city === city || (Math.abs(prev.x - xy[0]) < 0.5 && Math.abs(prev.y - xy[1]) < 0.5))) return;
      points.push({ city, x: xy[0], y: xy[1], date: it.date || '', title: it.title || '' });
    });
    return points;
  }

  function v2RoutePathD(points) {
    if (!Array.isArray(points) || points.length < 2) return '';
    const cmds = [];
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1];
      const b = points[i];
      const x1 = Number(a.x), y1 = Number(a.y), x2 = Number(b.x), y2 = Number(b.y);
      if (![x1, y1, x2, y2].every(Number.isFinite)) continue;
      const dx = x2 - x1, dy = y2 - y1;
      const len = Math.hypot(dx, dy);
      if (!Number.isFinite(len) || len < 0.5) continue;
      const off = Math.min(34, len * 0.18);
      const cx = ((x1 + x2) / 2) - (dy / len) * off;
      const cy = ((y1 + y2) / 2) + (dx / len) * off;
      cmds.push(`M ${x1.toFixed(1)},${y1.toFixed(1)} Q ${cx.toFixed(1)},${cy.toFixed(1)} ${x2.toFixed(1)},${y2.toFixed(1)}`);
    }
    return cmds.join(' ');
  }

  function v2PinAlbumInfo(it) {
    try {
      if (typeof footprintAlbumInfo === 'function') {
        const info = footprintAlbumInfo(it);
        if (info && info.count) return info;
      }
    } catch (e) { /* ignore */ }
    const cache = window.__fpAlbumPhotoMap || {};
    const keys = [];
    const date = String((it && it.date) || '').slice(0, 10);
    const showKey = String((it && it.showKey) || '');
    const title = String((it && it.title) || '');
    if (date) keys.push(`${showKey || `${date}|${title}`}@${date}`);
    if (showKey) keys.push(showKey);
    if (date) keys.push(`${date}|${title}`);
    for (let i = 0; i < keys.length; i++) {
      const hit = cache[keys[i]];
      if (hit && hit.count) return hit;
    }
    return null;
  }

  function v2PinMeta(it) {
    const info = v2PinAlbumInfo(it);
    const poster = (info && info.thumb) || it.poster || '';
    const count = info && info.count ? info.count : 0;
    const key = it.showKey || `${String(it.date || '').slice(0, 10)}|${it.title || ''}`;
    return { poster, count, key };
  }

  function mapViewHtml(st) {
    const mapObj = window.CHINA_PROVINCE_MAP;
    const cityMap = new Map();
    st.allYear.forEach(it => {
      if (!it.city) return;
      const box = cityMap.get(it.city) || { city: it.city, watched: 0, want: 0 };
      box[it.status] += 1;
      cityMap.set(it.city, box);
    });
    const cities = Array.from(cityMap.values()).sort((a, b) => (b.watched + b.want) - (a.watched + a.want) || a.city.localeCompare(b.city, 'zh-Hans-CN'));
    if (!mapObj || !mapObj.provinces || !cities.length) {
      return `<div class="fpv2-empty"><strong>${esc(state.year)} 年还没有可落点的城市</strong>记录里补上场馆或城市后，地图会自动标出。</div>`;
    }
    const geoToShort = v2ProvinceShortMap(mapObj);
    const provinceStats = new Map();
    const addProvince = (it, status) => {
      if (!it.city) return;
      const raw = v2ProvinceRawOfCity(it.city);
      if (!raw) return;
      const geoName = provinceGeoNameOf(raw, mapObj);
      if (!geoName) return;
      const short = geoToShort[geoName] || raw;
      const box = provinceStats.get(short) || { watched: 0, want: 0, cities: new Set(), shows: [] };
      box[status] += 1;
      if (status === 'watched') {
        box.cities.add(it.city);
        box.shows.push(it);
      }
      provinceStats.set(short, box);
    };
    st.watched.forEach(it => addProvince(it, 'watched'));
    st.want.forEach(it => addProvince(it, 'want'));

    const geoStats = new Map();
    provinceStats.forEach((v, short) => {
      const geoName = provinceGeoNameOf(short, mapObj) || Object.keys(mapObj.provinces).find(n => (geoToShort[n] || '') === short);
      if (geoName) geoStats.set(geoName, Object.assign({ short }, v));
    });

    const mode = ['province', 'route', 'pin'].indexOf(state.mapMode) >= 0 ? state.mapMode : 'province';
    const provinceMode = mode === 'province';
    const routeMode = mode === 'route';
    const pinMode = mode === 'pin';
    const activeProvince = state.mapProvince || '';
    const activeCity = state.mapCity || '';

    const litProvinces = Array.from(provinceStats.entries())
      .filter(([, v]) => v.watched > 0)
      .map(([short, v]) => ({ short, count: v.watched, cities: v.cities.size }))
      .sort((a, b) => b.count - a.count || a.short.localeCompare(b.short, 'zh-Hans-CN'));
    const watchedCityCount = new Set(st.watched.map(it => it.city).filter(Boolean)).size;
    const unknownCount = st.watched.filter(it => it.city && (() => {
      try { return typeof window.fpIsUnknownCity === 'function' ? window.fpIsUnknownCity(it.city) : false; } catch (e) { return false; }
    })()).length;

    const paths = Object.entries(mapObj.provinces).map(([geoName, geo]) => {
      const hit = geoStats.get(geoName);
      const short = geoToShort[geoName] || geoName.replace(/(省|市|自治区|特别行政区)$/g, '');
      const lit = provinceMode && hit && hit.watched > 0;
      const wantOnly = provinceMode && hit && !lit && hit.want > 0;
      const clickable = Boolean(lit);
      return `<path d="${geo.d}" data-province="${esc(short)}"
        fill="${lit ? 'url(#fpv2-province-lit)' : (wantOnly ? '#dbe3ee' : '#eef2f7')}"
        stroke="${lit ? '#9f0d25' : '#d3dce8'}" stroke-width="${lit ? '1' : '0.55'}"
        style="cursor:${clickable ? 'pointer' : 'default'};transition:fill .2s ease"
        ${clickable ? `onclick="fpv2ShowProvince(this.dataset.province)"` : ''}>
        <title>${esc(short)}${lit ? ` · 已点亮 ${hit.cities.size} 城 / ${hit.watched} 场` : (wantOnly ? ` · 想看 ${hit.want} 场` : '')}</title>
      </path>`;
    }).join('');

    const routePoints = v2RoutePoints(st.watched);
    const routeD = v2RoutePathD(routePoints);
    const showLabels = state.showMapLabels !== false;
    const routeLayer = routeMode && routePoints.length ? `
      <g class="fpv2-route-layer" style="pointer-events:none">
        ${routeD ? `<path d="${routeD}" fill="none" stroke="url(#fpv2-route-grad)" stroke-width="2.6" stroke-linecap="round" stroke-dasharray="7 5" opacity="0.95">
          <animate attributeName="stroke-dashoffset" from="24" to="0" dur="1.6s" repeatCount="indefinite" />
        </path>` : ''}
        ${routePoints.map((p, i) => `
          <g>
            <circle cx="${p.x}" cy="${p.y}" r="8" fill="#c8102e" opacity="0.16" />
            <circle cx="${p.x}" cy="${p.y}" r="5.6" fill="#ffffff" opacity="0.95" />
            <circle cx="${p.x}" cy="${p.y}" r="3.6" fill="#c8102e" />
            ${showLabels ? `<text x="${p.x}" y="${p.y - 11}" text-anchor="middle" font-size="11" font-weight="700" fill="#0f172a" stroke="#ffffff" stroke-width="2.6" style="paint-order:stroke">${esc(p.city)}</text>` : ''}
            <title>${esc(p.city)} · 第 ${i + 1} 站${p.date ? ` · ${esc(p.date)}` : ''}</title>
          </g>`).join('')}
      </g>` : '';

    const markedCities = provinceMode ? cities.map(c => {
      const xy = v2CityPoint(c.city);
      if (!xy) return '';
      const watched = c.watched > 0;
      const r = Math.min(9, 4.6 + (c.watched + c.want) * 1.1);
      return `<g>
        ${watched ? `<circle cx="${xy[0]}" cy="${xy[1]}" r="${r + 4}" fill="#c8102e" opacity="0.14"></circle>` : ''}
        <circle cx="${xy[0]}" cy="${xy[1]}" r="${r}" fill="${watched ? '#c8102e' : '#ffffff'}" stroke="${watched ? '#ffffff' : '#7c8a9e'}" stroke-width="1.7"></circle>
        <title>${esc(c.city)} · 已看 ${c.watched} 场${c.want ? ` · 想看 ${c.want} 场` : ''}</title>
      </g>`;
    }).join('') : '';

    const watchedForPin = activeCity ? st.watched.filter(it => it.city === activeCity) : st.watched;
    const pinItems = pinMode ? watchedForPin.slice().sort((a, b) => String(a.date || '').localeCompare(String(b.date || ''))) : [];
    const pinOffset = {};
    const pinsHtml = pinItems.map(it => {
      const xy = v2CityPoint(it.city);
      if (!xy) return '';
      const city = it.city || '';
      const n = pinOffset[city] || 0;
      pinOffset[city] = n + 1;
      const narrow = typeof window !== 'undefined' && window.innerWidth <= 768;
      const dxStep = narrow ? 34 : 24;
      const dyStep = narrow ? 26 : 18;
      const dx = ((n % 3) - 1) * dxStep;
      const dy = -Math.floor(n / 3) * dyStep;
      const meta = v2PinMeta(it);
      const dateText = String(it.date || '').slice(0, 10);
      return `<div class="fp-map-pin" data-pin-key="${esc(meta.key)}" data-pin-date="${esc(dateText)}" data-pin-x="${xy[0]}" data-pin-y="${xy[1]}" data-pin-dx="${dx}" data-pin-dy="${dy}" role="button" tabindex="0" onpointerenter="raiseFootprintMapPin(this)" onclick="event.stopPropagation(); fpv2OpenMemory(this)" data-key="${esc(meta.key)}" data-title="${esc(it.title || '这场演出')}" data-date="${esc(dateText)}" title="${esc(`${it.title || ''} · ${dateText}`)}">
        <span class="fp-pin-card">${meta.poster ? `<img src="${esc(meta.poster)}" alt="${esc(it.title || '演出海报')}" loading="lazy" referrerpolicy="no-referrer" onerror="this.style.display='none'" />` : '<span class="fp-pin-blank" aria-hidden="true"></span>'}<span class="fp-pin-badge${meta.count ? '' : ' is-check'}">${meta.count || '✓'}</span></span>
        <span class="fp-pin-tip"></span>
        <span class="fp-pin-date">${esc(dateText.slice(5))}</span>
      </div>`;
    }).join('');

    const maxCity = Math.max(1, ...cities.map(c => c.watched + c.want));
    const cityRows = cities.slice(0, 10).map(c => {
      const total = c.watched + c.want;
      const pct = Math.max(6, Math.round((total / maxCity) * 100));
      return `<div class="fpv2-map-city-row" title="${esc(c.city)} · 已看 ${c.watched} 场${c.want ? ` / 想看 ${c.want} 场` : ''}">
        <span class="fpv2-map-city-name">${esc(c.city)}</span>
        <span class="fpv2-map-city-track"><span class="fpv2-map-city-fill" style="width:${pct}%;display:block"></span></span>
        <span class="fpv2-map-city-count">${total}</span>
      </div>`;
    }).join('');

    const provinceChips = litProvinces.length
      ? litProvinces.map(p => `<button type="button" class="fpv2-map-chip${activeProvince === p.short ? ' is-active' : ''}" data-province="${esc(p.short)}" onclick="fpv2ShowProvince(this.dataset.province)">${esc(p.short)} · ${p.count} 场</button>`).join('')
      : '<span class="fpv2-map-muted">还没有点亮的省份，先记录一场已看的演出。</span>';
    const activeStat = activeProvince ? provinceStats.get(activeProvince) : null;
    const activeShows = activeStat && activeStat.shows ? activeStat.shows.slice().sort((a, b) => String(b.date || '').localeCompare(String(a.date || ''))) : [];
    const provincePanel = provinceMode && activeProvince && activeShows.length ? `
      <div class="fpv2-map-province-panel">
        <div class="fpv2-map-province-head">
          <span>📍 ${esc(activeProvince)} · 去过的演出（${activeShows.length}）</span>
          <button type="button" class="fpv2-map-link-btn" onclick="fpv2ShowProvince('')">收起</button>
        </div>
        ${activeShows.map(it => `<div class="fpv2-map-province-row">
          <span class="fpv2-map-province-title">${esc(it.title)}</span>
          <span class="fpv2-map-province-meta">${esc(String(it.date || '').slice(0, 10))}${it.city ? ` · ${esc(it.city)}` : ''}</span>
        </div>`).join('')}
      </div>` : '';

    const routeChips = routePoints.length
      ? routePoints.map((p, i) => `<span class="fpv2-route-stop"><b>${i + 1}</b>${esc(p.city)}<em>${esc(String(p.date || '').slice(5, 10))}</em></span>`).join('<span class="fpv2-route-arrow">→</span>')
      : '';
    const routeExtra = routeMode ? `
      <div class="fpv2-map-note"><span>✈️ 航线按演出日期先后连接，共 ${routePoints.length} 个城市节点</span>${routePoints.length < 2 ? '<span>至少记录两个不同城市才会画出连线</span>' : ''}</div>
      ${routeChips ? `<div class="fpv2-route-stops">${routeChips}</div>` : ''}` : '';

    const pinCityCounts = {};
    st.watched.forEach(it => {
      const c = cleanText(it.city) || '未标注城市';
      pinCityCounts[c] = (pinCityCounts[c] || 0) + 1;
    });
    const pinCities = Object.keys(pinCityCounts).sort((a, b) => pinCityCounts[b] - pinCityCounts[a] || a.localeCompare(b, 'zh-Hans-CN'));
    const pinCityChip = (city, label, count) => `<button type="button" class="fp-pin-city-chip${activeCity === city ? ' is-active' : ''}" data-city="${esc(city)}" onclick="fpv2SetMapCity(this.dataset.city)">${label} <b>${count}</b></button>`;
    const pinChipRow = pinMode && pinCities.length ? `<div class="fp-pin-city-chips">${pinCityChip('', '全部', st.watched.length)}${pinCities.map(c => pinCityChip(c, esc(c), pinCityCounts[c])).join('')}</div>` : '';
    const stripRows = watchedForPin.slice().sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
    const pinStripItems = stripRows.map(it => {
      const meta = v2PinMeta(it);
      const dateText = String(it.date || '').slice(0, 10);
      return `<button type="button" class="fp-pin-strip-item" title="${esc(`${it.title || ''} · ${dateText}`)}" data-key="${esc(meta.key)}" data-title="${esc(it.title || '这场演出')}" data-date="${esc(dateText)}" onclick="fpv2OpenMemory(this)">
        <span class="fp-pin-strip-thumb">
          ${meta.poster ? `<img src="${esc(meta.poster)}" alt="${esc(it.title || '演出海报')}" loading="lazy" referrerpolicy="no-referrer" onerror="this.style.display='none'" />` : '<span class="fp-pin-blank"></span>'}
          <span class="fp-pin-strip-badge${meta.count ? '' : ' is-check'}">${meta.count || '✓'}</span>
        </span>
        <span class="fp-pin-strip-date">${esc(dateText.slice(5))}</span>
        <span class="fp-pin-strip-city">${esc(it.city || '')}</span>
      </button>`;
    }).join('');
    const pinExtra = pinMode ? `
      <div class="fpv2-map-note fpv2-map-upload-row"><span>🖼️ 每个已看城市立一张现场海报气泡，点开即看该场相册（共 ${pinItems.length} 张气泡）</span><button type="button" class="fpv2-map-inline-btn" onclick="pickPhotoAlbumFiles()">上传现场照片</button></div>
      ${pinChipRow}
      ${stripRows.length ? `<div class="fp-pin-strip-wrap">
        <div class="fp-pin-strip-head">📷 现场海报（${stripRows.length} 场${activeCity ? ` · ${esc(activeCity)}` : ''}）<span>← 左右滑动，点任意一张看相册</span></div>
        <div class="fp-pin-strip">${pinStripItems}</div>
      </div>` : '<div class="fpv2-map-muted">还没有已看的现场海报，点上方「上传现场照片」导入本机照片，或在想看场次里记录一场。</div>'}` : '';

    const modeNote = provinceMode
      ? `🗺️ 已点亮 ${litProvinces.length} 地 · ${watchedCityCount} 城${unknownCount ? ` · ⚠️ ${unknownCount} 场城市未识别（不在地图落点）` : ''}`
      : (routeMode ? '' : '');

    const insetNames = ['海南省', '广东省', '广西壮族自治区', '福建省', '台湾省', '香港特别行政区', '澳门特别行政区', ''];
    const insetPaths = insetNames.map(geoName => {
      const geo = mapObj.provinces[geoName];
      if (!geo) return '';
      const hit = geoStats.get(geoName);
      const lit = provinceMode && hit && hit.watched > 0;
      const wantOnly = provinceMode && hit && !lit && hit.want > 0;
      const isLine = geoName === '';
      const fill = isLine ? '#6f849f' : (lit ? '#c8102e' : (wantOnly ? '#dbe3ee' : '#eef2f7'));
      const stroke = isLine ? '#6f849f' : (lit ? '#9f0d25' : '#d3dce8');
      return isLine
        ? `<path d="${geo.d}" fill="${fill}" stroke="${stroke}" stroke-width="1.35" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>`
        : `<path d="${geo.d}" fill="${fill}" stroke="${stroke}" stroke-width="1.2"/>`;
    }).join('');

    const toolbar = `<div class="fpv2-map-tools">
      <div class="fpv2-seg daily-subtabs fpv2-map-mode-seg" style="--fpv2-seg-cols:3;--fpv2-seg-width:300px" role="group" aria-label="足迹地图视图切换">
        <button type="button" class="daily-subtab${provinceMode ? ' is-active' : ''}" onclick="fpv2SetMapMode('province')" aria-pressed="${provinceMode}">省份点亮</button>
        <button type="button" class="daily-subtab${routeMode ? ' is-active' : ''}" onclick="fpv2SetMapMode('route')" aria-pressed="${routeMode}">航线连线</button>
        <button type="button" class="daily-subtab${pinMode ? ' is-active' : ''}" onclick="fpv2SetMapMode('pin')" aria-pressed="${pinMode}">海报气泡</button>
      </div>
      ${routeMode ? `<button type="button" class="fpv2-map-inline-btn" onclick="fpv2ToggleMapLabels()">${showLabels ? '隐藏城市名' : '显示城市名'}</button>` : ''}
    </div>`;

    return `<div class="fpv2-map-wrap">
      ${toolbar}
      <div class="fpv2-map-layout">
        <div class="fpv2-map-frame">
          <svg class="fpv2-map-svg footprint-map-canvas" viewBox="0 0 ${mapObj.width} ${Math.min(mapObj.height, 770)}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="中国足迹地图（含南海诸岛附图）：省份点亮 / 航线连线 / 海报气泡">
            <defs>
              <linearGradient id="fpv2-province-lit" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stop-color="#c8102e" stop-opacity="0.92" />
                <stop offset="100%" stop-color="#c8102e" stop-opacity="0.55" />
              </linearGradient>
              <linearGradient id="fpv2-route-grad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stop-color="#c8102e" />
                <stop offset="100%" stop-color="#9f0d25" />
              </linearGradient>
            </defs>
            <g>${paths}</g>
            ${markedCities ? `<g>${markedCities}</g>` : ''}
            ${routeLayer}
          </svg>
          <div class="fpv2-map-inset" aria-label="南海诸岛附图">
            <span class="fpv2-map-inset-title">南海诸岛</span>
            <svg viewBox="540 650 290 329" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
              <rect x="540" y="650" width="290" height="329" fill="#edf4fb"/>
              <g>${insetPaths}</g>
            </svg>
          </div>
          <div class="fp-map-pin-overlay${pinMode ? '' : ' is-hidden'}" id="fp-map-pin-overlay" aria-hidden="${pinMode ? 'false' : 'true'}">${pinsHtml}</div>
        </div>
        <div>
          <div class="fpv2-subcard-head">
            <span class="fpv2-subcard-title">城市排行</span>
            <span class="fpv2-subcard-note">${provinceStats.size} 地 · ${cities.length} 城</span>
          </div>
          <div class="fpv2-map-city-list">${cityRows}</div>
        </div>
      </div>
      <div class="fpv2-map-extra">
        ${modeNote ? `<div class="fpv2-map-note"><span>${esc(modeNote)}</span></div>` : ''}
        ${provinceMode ? `<div class="fpv2-map-chips">${provinceChips}</div>${provincePanel}` : ''}
        ${routeExtra}
        ${pinExtra}
      </div>
    </div>`;
  }

  function ratingViewHtml(st) {
    const avgText = st.ratingAvg != null ? st.ratingAvg.toFixed(1) : '—';
    const totalRated = Object.values(st.dist).reduce((a, b) => a + b, 0);
    const distRows = [5, 4, 3, 2, 1].map(n => {
      const count = st.dist[n] || 0;
      const pct = totalRated ? Math.round((count / totalRated) * 100) : 0;
      return `<div class="fpv2-dist-row">
        <span class="fpv2-dist-star">${n} 星</span>
        <span class="fpv2-dist-track"><span class="fpv2-dist-fill" style="width:${pct}%;display:block"></span></span>
        <span class="fpv2-dist-count">${count || '0'}</span>
      </div>`;
    }).join('');
    const quotes = st.watched.filter(it => it.oneLiner).slice(0, 8);
    const quoteHtml = quotes.length
      ? `<div class="fpv2-quote-wall">${quotes.map(it => `
          <div class="fpv2-quote-card">
            <div class="fpv2-quote-card-head">
              <span class="fpv2-quote-card-title">${esc(it.title)}</span>
              <span class="fpv2-quote-card-date">${esc(dateDisplay(it.date))}</span>
            </div>
            ${it.rating != null ? starsHtml(it.rating) : ''}
            <p>“${esc(it.oneLiner)}”</p>
          </div>`).join('')}</div>`
      : `<div class="fpv2-empty"><strong>这一年还没有写下一句话</strong>点上方时间轴卡片里的「编辑记录」，写一句现场记忆。</div>`;
    return `<div class="fpv2-rating-view">
      <div class="fpv2-rating-summary">
        <span class="fpv2-kpi-label">平均评分</span>
        <div class="fpv2-rating-big"><strong>${avgText}</strong><span>/ 5</span></div>
        ${starsHtml(st.ratingAvg)}
        <p class="fpv2-rating-summary-note">${st.ratedCount ? `${esc(state.year)} 年已有 ${st.ratedCount} 场评分，还有 ${Math.max(0, st.watched.length - st.ratedCount)} 场待补。` : '还没有评分，展开时间轴卡片里的「编辑记录」补上第一颗星。'}</p>
        <div class="fpv2-rating-dist" style="margin-top:12px">${distRows}</div>
      </div>
      <div>
        <div class="fpv2-subcard-head">
          <span class="fpv2-subcard-title">一句话回忆</span>
          <span class="fpv2-subcard-note">${quotes.length} 条</span>
        </div>
        ${quoteHtml}
      </div>
    </div>`;
  }

  function renderHtml() {
    const items = state.items;
    const watchedCount = items.filter(it => it.status === 'watched').length;
    const wantCount = items.filter(it => it.status === 'want').length;
    const cityCount = new Set(items.filter(it => it.status === 'watched' && it.city).map(it => it.city)).size;
    const hours = items.filter(it => it.status === 'watched').reduce((s, it) => s + (Number(it.liveHours) || 2.5), 0);
    return `
      <section class="fpv2-panel fpv2-hero" aria-label="足迹页概览">
        <div class="fpv2-hero-top">
          <div>
            <h1 class="fpv2-hero-title">足迹</h1>
          </div>
          <div class="fpv2-hero-side">
            <span class="fpv2-trial-pill">管理员试用</span>
            <button type="button" class="fpv2-hero-btn" onclick="openTicketWallet()">打开票夹</button>
          </div>
        </div>
        <div class="fpv2-quickbar" aria-label="足迹快捷入口">
          <button type="button" class="fpv2-quickbar-btn is-primary" onclick="pickPhotoAlbumFiles()">上传现场照片</button>
          <button type="button" class="fpv2-quickbar-btn" onclick="openSetlistLibrary()">歌单库</button>
          <button type="button" class="fpv2-quickbar-btn" onclick="openTicketWallet()">我的票夹</button>
        </div>
        <div class="fpv2-stats-scope fpv2-stats-scope-all">
          <span class="fpv2-stats-scope-title">全部年份总计</span>
          <span class="fpv2-stats-scope-note">累计全部年份记录 · 去过城市与现场小时仅计已看</span>
        </div>
        <div class="fpv2-hero-stats">
          <div class="fpv2-hero-stat">
            <span class="fpv2-hero-stat-label">已看</span>
            <span class="fpv2-hero-stat-value">${watchedCount}<small>场</small></span>
          </div>
          <div class="fpv2-hero-stat">
            <span class="fpv2-hero-stat-label">去过城市</span>
            <span class="fpv2-hero-stat-value">${cityCount}<small>座</small></span>
          </div>
          <div class="fpv2-hero-stat">
            <span class="fpv2-hero-stat-label">现场小时</span>
            <span class="fpv2-hero-stat-value">${esc(formatHours(hours))}<small>h</small></span>
          </div>
          <div class="fpv2-hero-stat">
            <span class="fpv2-hero-stat-label">想看</span>
            <span class="fpv2-hero-stat-value">${wantCount}<small>场</small></span>
          </div>
        </div>
      </section>

      <nav class="fpv2-anchor-bar" aria-label="足迹页板块切换">
        <div class="fpv2-seg daily-subtabs fpv2-main-seg" style="--fpv2-seg-cols:2;--fpv2-seg-width:360px" role="tablist" aria-label="观演时间轴 / 年度总结">
          <button type="button" class="daily-subtab${state.section === 'timeline' ? ' is-active' : ''}" onclick="fpv2SetSection('timeline')" role="tab" aria-selected="${state.section === 'timeline'}">观演时间轴</button>
          <button type="button" class="daily-subtab${state.section === 'summary' ? ' is-active' : ''}" onclick="fpv2SetSection('summary')" role="tab" aria-selected="${state.section === 'summary'}">年度总结</button>
        </div>
      </nav>

      ${state.section === 'summary' ? summaryHtml() : timelineSectionHtml(items, watchedCount, wantCount)}`;
  }

  function timelineSectionHtml(items, watchedCount, wantCount) {
    return `<section class="fpv2-panel fpv2-timeline-panel" aria-label="观演时间轴">
      <div class="fpv2-sec-head">
        <div>
          <h2 class="fpv2-sec-title">观演时间轴</h2>
        </div>
        <div class="fpv2-seg daily-subtabs" style="--fpv2-seg-cols:3;--fpv2-seg-width:330px" role="tablist" aria-label="观看状态筛选">
          <button type="button" class="daily-subtab${state.status === 'all' ? ' is-active' : ''}" onclick="fpv2SetStatus('all')" role="tab" aria-selected="${state.status === 'all'}">全部 <span>${items.length}</span></button>
          <button type="button" class="daily-subtab${state.status === 'watched' ? ' is-active' : ''}" onclick="fpv2SetStatus('watched')" role="tab" aria-selected="${state.status === 'watched'}">已看 <span>${watchedCount}</span></button>
          <button type="button" class="daily-subtab${state.status === 'want' ? ' is-active' : ''}" onclick="fpv2SetStatus('want')" role="tab" aria-selected="${state.status === 'want'}">想看 <span>${wantCount}</span></button>
        </div>
      </div>
      ${timelineHtml()}
    </section>`;
  }

  function cleanup(section) {
    const sec = section || document.getElementById('view-footprint-page');
    if (sec && sec.classList.contains('fpv2-active')) sec.classList.remove('fpv2-active');
    const root = document.getElementById('fpv2-root');
    if (root) root.remove();
    if (document.body.classList.contains('fpv2-page-active')) document.body.classList.remove('fpv2-page-active');
  }

  let v2PinPreloadKey = '';
  let v2PinResizeObserver = null;
  function scheduleV2PinLayout() {
    const run = () => {
      try { if (typeof window.layoutFootprintMapPins === 'function') window.layoutFootprintMapPins(); } catch (e) { /* ignore */ }
    };
    run();
    window.requestAnimationFrame(run);
    window.setTimeout(run, 80);
    window.setTimeout(run, 260);
    window.setTimeout(run, 600);
    const frame = document.querySelector('#fpv2-root .fpv2-map-frame');
    const svg = frame && frame.querySelector('.fpv2-map-svg');
    if (v2PinResizeObserver) {
      try { v2PinResizeObserver.disconnect(); } catch (e) { /* ignore */ }
      v2PinResizeObserver = null;
    }
    if (frame && svg && typeof window.ResizeObserver === 'function') {
      v2PinResizeObserver = new window.ResizeObserver(run);
      v2PinResizeObserver.observe(frame);
      v2PinResizeObserver.observe(svg);
    }
  }

  function scheduleV2PinPreload() {
    const rows = yearItems(state.year, true);
    const key = `${state.year}:${rows.length}:${rows.map(it => it.rawId || it.key).join(',')}`;
    if (v2PinPreloadKey === key) return;
    v2PinPreloadKey = key;
    try {
      if (typeof window.preloadFootprintAlbumPhotoMap !== 'function') return;
      const legacy = rows.map(it => ({
        showKey: it.showKey || '',
        title: it.title || '',
        date: it.date || '',
        city: it.city || '',
        venue: it.venue || ''
      }));
      window.preloadFootprintAlbumPhotoMap(legacy).catch(() => {});
    } catch (e) { /* ignore */ }
  }

  function render() {
    const sec = document.getElementById('view-footprint-page');
    if (!sec) return;
    if (!trialEnabled()) {
      cleanup(sec);
      return;
    }
    buildModel();
    let root = document.getElementById('fpv2-root');
    if (!root) {
      root = document.createElement('div');
      root.id = 'fpv2-root';
      sec.appendChild(root);
    }
    const prevScroll = window.scrollY || window.pageYOffset || 0;
    const hadRoot = Boolean(document.getElementById('fpv2-root')) && root.innerHTML.trim() !== '';
    root.innerHTML = renderHtml();
    sec.classList.add('fpv2-active');
    document.body.classList.add('fpv2-page-active');
    const headerEl = document.querySelector('header.sticky');
    const headerH = headerEl ? Math.round(headerEl.getBoundingClientRect().height) : 56;
    root.style.setProperty('--fpv2-sticky-top', headerH + 'px');
    try { if (typeof window.refreshSegmentedThumbs === 'function') window.refreshSegmentedThumbs(); } catch (e) { /* ignore */ }
    if (state.view === 'map' && state.mapMode === 'pin') {
      scheduleV2PinLayout();
      scheduleV2PinPreload();
    } else if (v2PinResizeObserver) {
      try { v2PinResizeObserver.disconnect(); } catch (e) { /* ignore */ }
      v2PinResizeObserver = null;
    }
    if (state.pendingSectionScroll) {
      state.pendingSectionScroll = false;
      window.requestAnimationFrame(() => {
        try { window.scrollTo({ top: 0, behavior: 'smooth' }); } catch (e) { window.scrollTo(0, 0); }
      });
    } else if (hadRoot) {
      window.requestAnimationFrame(() => {
        try { window.scrollTo(0, prevScroll); } catch (e) { /* ignore */ }
      });
    }
  }

  function visibleOnFootprintPage() {
    const sec = document.getElementById('view-footprint-page');
    return Boolean(sec && !sec.classList.contains('hidden'));
  }

  function syncVisibility() {
    const sec = document.getElementById('view-footprint-page');
    if (!sec) return;
    if (!trialEnabled()) {
      cleanup(sec);
      return;
    }
    if (!visibleOnFootprintPage()) {
      document.body.classList.remove('fpv2-page-active');
      return;
    }
    if (!sec.classList.contains('fpv2-active') || !document.getElementById('fpv2-root')) {
      render();
    } else {
      document.body.classList.add('fpv2-page-active');
      try { if (typeof window.refreshSegmentedThumbs === 'function') window.refreshSegmentedThumbs(); } catch (e) { /* ignore */ }
    }
  }

  // ---------- 交互入口（全局，供内联 onclick 调用） ----------
  window.fpv2SetStatus = function (status) {
    if (['all', 'watched', 'want'].indexOf(status) < 0) return;
    state.status = status;
    state.editing = -1;
    render();
  };
  window.fpv2SetYear = function (year) {
    state.year = String(year || '');
    state.mapProvince = '';
    state.mapCity = '';
    render();
  };
  window.fpv2SetView = function (view) {
    if (['calendar', 'map', 'rating'].indexOf(view) < 0) return;
    state.view = view;
    render();
  };
  window.fpv2SetSection = function (section) {
    if (['timeline', 'summary'].indexOf(section) < 0) return;
    if (state.section === section) return;
    state.section = section;
    state.editing = -1;
    state.pendingSectionScroll = true;
    render();
  };
  window.fpv2SetMapMode = function (mode) {
    if (['province', 'route', 'pin'].indexOf(mode) < 0) return;
    state.mapMode = mode;
    state.mapProvince = '';
    state.mapCity = '';
    render();
  };
  window.fpv2ShowProvince = function (short) {
    const next = cleanText(short || '');
    state.mapProvince = state.mapProvince === next ? '' : next;
    render();
  };
  window.fpv2SetMapCity = function (city) {
    const next = cleanText(city || '');
    state.mapCity = state.mapCity === next ? '' : next;
    render();
  };
  window.fpv2ToggleMapLabels = function () {
    state.showMapLabels = state.showMapLabels === false;
    render();
  };
  window.fpv2OpenMemory = function (el) {
    if (!el || !el.dataset) return;
    const key = el.dataset.key || '';
    const title = el.dataset.title || '这场演出';
    const date = el.dataset.date || '';
    try {
      if (typeof window.openShowMemoryWall === 'function') {
        window.openShowMemoryWall(key, title, date);
        return;
      }
    } catch (e) { /* ignore */ }
    if (typeof window.showToast === 'function') {
      try { window.showToast('这场演出的相册入口暂不可用'); } catch (err) { /* ignore */ }
    }
  };
  window.fpv2ToggleEdit = function (idx) {
    const n = Number(idx);
    if (!Number.isFinite(n)) return;
    state.editing = state.editing === n ? -1 : n;
    render();
  };
  window.fpv2SaveEdit = async function (idx, form) {
    const item = state.items[Number(idx)];
    if (!item || !form) return;
    const fd = new FormData(form);
    const rating = parseRating(fd.get('rating'));
    const seat = cleanText(fd.get('seat'));
    const costNum = numOrNull(fd.get('cost'));
    const currency = normalizeCurrency(fd.get('currency'));
    const hoursNum = numOrNull(fd.get('liveHours'));
    const oneLiner = cleanText(fd.get('oneLiner'));
    const liveHours = hoursNum != null && hoursNum > 0 ? hoursNum : 2.5;
    const nowText = new Date().toLocaleString('zh-CN');

    try {
      if (item.source === 'fp') {
        const list = Array.isArray(AppState.footprints) ? AppState.footprints.slice() : [];
        let hit = list.findIndex(f => String(f.id) === String(item.rawId));
        if (hit < 0) {
          hit = list.findIndex(f =>
            normDate(f.date) === item.date
            && normText(f.title) === normText(item.title)
            && normText(f.venue) === normText(item.venue)
          );
        }
        if (hit >= 0) {
          list[hit] = Object.assign({}, list[hit], {
            rating: rating == null ? '' : rating,
            oneLiner,
            seatArea: seat,
            cost: costNum == null ? '' : costNum,
            currency,
            liveHours,
            ratingUpdatedAt: nowText,
            updatedAtMs: Date.now()
          });
          AppState.footprints = list;
          const fpKey = (window.LOCAL_KEYS && window.LOCAL_KEYS.FOOTPRINTS) || 'onerland_local_footprints_v1';
          try { localStorage.setItem(fpKey, JSON.stringify(list)); } catch (e) { /* ignore */ }
        }
      } else {
        const walletList = typeof window.getTicketWalletRecords === 'function'
          ? (window.getTicketWalletRecords() || [])
          : [];
        const w = walletList.find(r => String(r.id) === String(item.rawId));
        if (w && typeof window.putTicketWalletRecord === 'function') {
          const next = Object.assign({}, w, {
            rating: rating == null ? null : rating,
            oneLiner,
            seat,
            price: costNum == null ? 0 : costNum,
            currency,
            liveHours
          });
          await window.putTicketWalletRecord(next);
          if (typeof window.refreshTicketWalletCache === 'function') {
            try { await window.refreshTicketWalletCache(); } catch (e) { /* ignore */ }
          }
        }
      }
    } catch (e) { /* 保存失败保留当前界面 */ }

    state.editing = -1;
    if (typeof window.showToast === 'function') {
      try { window.showToast('足迹记录已保存'); } catch (e) { /* ignore */ }
    }
    render();
  };

  // ---------- 接管足迹页渲染 / 监听状态 ----------
  legacyRenderFootprintPage = window.renderFootprintPage || null;
  window.renderFootprintPage = function () {
    if (trialEnabled()) {
      render();
      return;
    }
    const sec = document.getElementById('view-footprint-page');
    if (sec) cleanup(sec);
    if (typeof legacyRenderFootprintPage === 'function') {
      return legacyRenderFootprintPage.apply(this, arguments);
    }
  };

  document.addEventListener('onerland:footprints-change', () => {
    if (trialEnabled() && visibleOnFootprintPage()) render();
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) syncVisibility();
  });

  function init() {
    const sec = document.getElementById('view-footprint-page');
    if (sec) {
      const mo = new MutationObserver(() => {
        if (!trialEnabled()) {
          if (sec.classList.contains('fpv2-active') || document.getElementById('fpv2-root') || document.body.classList.contains('fpv2-page-active')) cleanup(sec);
          return;
        }
        if (visibleOnFootprintPage()) {
          if (!sec.classList.contains('fpv2-active') || !document.getElementById('fpv2-root')) render();
          else if (!document.body.classList.contains('fpv2-page-active')) document.body.classList.add('fpv2-page-active');
        } else if (document.body.classList.contains('fpv2-page-active')) {
          document.body.classList.remove('fpv2-page-active');
        }
      });
      mo.observe(sec, { attributes: true, attributeFilter: ['class'] });
      syncVisibility();
    }
    setTimeout(syncVisibility, 300);
    setTimeout(syncVisibility, 1200);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();