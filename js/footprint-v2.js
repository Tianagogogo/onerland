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
    if (toolMode()) return false;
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
    const posterHtml = item.poster
      ? `<img src="${esc(item.poster)}" alt="${esc(item.title)} 海报" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.style.display='none'; this.nextElementSibling && (this.nextElementSibling.style.display='flex');" />
         <span class="fpv2-poster-fallback" style="display:none"><strong>${esc(item.title.slice(0, 2) || 'LIVE')}</strong><span>LIVE ARCHIVE</span></span>`
      : `<span class="fpv2-poster-fallback"><strong>${esc(item.title.slice(0, 2) || 'LIVE')}</strong><span>LIVE ARCHIVE</span></span>`;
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

  function costKpiHtml(costs) {
    const entries = Object.entries(costs).filter(([, v]) => v > 0);
    if (!entries.length) return '<span class="fpv2-kpi-value is-money">暂无花费</span>';
    entries.sort((a, b) => b[1] - a[1]);
    return entries.map(([cur, amount]) =>
      `<span class="fpv2-kpi-value is-money" style="display:inline-block;margin-right:8px">${esc(currencySymbol(cur))}${esc(formatMoney(amount))}</span>`
    ).join('');
  }

  function summaryHtml() {
    const st = computeYearStats(state.year);
    const maxMonth = Math.max(1, ...st.months.map(m => m.count));
    const totalRated = Object.values(st.dist).reduce((a, b) => a + b, 0);
    const topCityText = st.topCities.length ? `最常去 ${st.topCities[0][0]}` : '还没有城市记录';
    const yearChips = state.years.map(y =>
      `<button type="button" class="fpv2-year-chip${y === state.year ? ' is-active' : ''}" onclick="fpv2SetYear('${esc(y)}')">${esc(y)}</button>`
    ).join('');
    const monthHtml = st.months.map(m => {
      const pct = m.count ? Math.max(8, Math.round((m.count / maxMonth) * 100)) : 0;
      return `<div class="fpv2-month-col" title="${m.month} 月 · ${m.count} 场${m.cost ? ` · ${esc(currencySymbol(Object.keys(st.costs)[0] || 'CNY'))}${formatMoney(m.cost)}` : ''}">
        <span class="fpv2-month-val">${m.count || ''}</span>
        <span class="fpv2-month-bar${m.count ? '' : ' is-zero'}" style="height:${m.count ? pct + '%' : '3px'}"></span>
        <span class="fpv2-month-label">${m.month}</span>
      </div>`;
    }).join('');
    const distHtml = [5, 4, 3, 2, 1].map(n => {
      const count = st.dist[n] || 0;
      const pct = totalRated ? Math.round((count / totalRated) * 100) : 0;
      return `<div class="fpv2-dist-row" title="${n} 星 · ${count} 场">
        <span class="fpv2-dist-star">${n} 星</span>
        <span class="fpv2-dist-track"><span class="fpv2-dist-fill" style="width:${pct}%;display:block"></span></span>
        <span class="fpv2-dist-count">${count || '0'}</span>
      </div>`;
    }).join('');

    return `
      <section class="fpv2-panel fpv2-summary-panel" aria-label="年度总结">
        <div class="fpv2-summary-head">
          <div>
            <h2 class="fpv2-sec-title">年度总结</h2>
            <p class="fpv2-sec-sub">只看已看的场次；点击年份切换</p>
          </div>
          <div class="fpv2-year-tabs" role="group" aria-label="选择年份">${yearChips}</div>
        </div>
        <div class="fpv2-kpi-grid">
          <div class="fpv2-kpi">
            <span class="fpv2-kpi-label">场次</span>
            <span class="fpv2-kpi-value">${st.watched.length}<small>场</small></span>
            <span class="fpv2-kpi-sub">想看 ${st.want.length} 场</span>
          </div>
          <div class="fpv2-kpi">
            <span class="fpv2-kpi-label">城市</span>
            <span class="fpv2-kpi-value">${st.cities.size}<small>座</small></span>
            <span class="fpv2-kpi-sub">${esc(topCityText)}</span>
          </div>
          <div class="fpv2-kpi">
            <span class="fpv2-kpi-label">现场小时</span>
            <span class="fpv2-kpi-value">${esc(formatHours(st.hours))}<small>h</small></span>
            <span class="fpv2-kpi-sub">每场默认 2.5h，可在记录里改</span>
          </div>
          <div class="fpv2-kpi">
            <span class="fpv2-kpi-label">总花费 · 分币种</span>
            ${costKpiHtml(st.costs)}
            <span class="fpv2-kpi-sub">按本机记录与票夹票价汇总</span>
          </div>
        </div>
        <div class="fpv2-chart-grid">
          <div class="fpv2-subcard">
            <div class="fpv2-subcard-head">
              <span class="fpv2-subcard-title">月柱状图 · 场次</span>
              <span class="fpv2-subcard-note">${esc(state.year)} 年 1–12 月</span>
            </div>
            <div class="fpv2-month-chart">${monthHtml}</div>
          </div>
          <div class="fpv2-subcard">
            <div class="fpv2-subcard-head">
              <span class="fpv2-subcard-title">评分分布</span>
              <span class="fpv2-subcard-note">${st.ratedCount ? `平均 ${st.ratingAvg.toFixed(1)} · ${st.ratedCount} 场已评分` : '还没有评分'}</span>
            </div>
            <div class="fpv2-rating-dist">${distHtml}</div>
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
      return `<div class="fpv2-empty"><strong>${esc(state.year)} 年还没有可落点的城市</strong>记录里补上场馆或城市后，地图会自动点亮。</div>`;
    }
    const provinceStats = new Map();
    st.allYear.forEach(it => {
      if (!it.city) return;
      let p = '';
      try { p = typeof window.getProvinceOfCity === 'function' ? window.getProvinceOfCity(it.city) : ''; } catch (e) { p = ''; }
      if (!p) return;
      const box = provinceStats.get(p) || { watched: 0, want: 0 };
      box[it.status] += 1;
      provinceStats.set(p, box);
    });
    const geoStats = new Map();
    provinceStats.forEach((v, p) => {
      const geoName = provinceGeoNameOf(p, mapObj);
      if (geoName) geoStats.set(geoName, v);
    });
    const paths = Object.entries(mapObj.provinces).map(([geoName, geo]) => {
      const hit = geoStats.get(geoName);
      const lit = hit && hit.watched > 0;
      const wantOnly = hit && !lit && hit.want > 0;
      return `<path d="${geo.d}" fill="${lit ? '#c8102e' : (wantOnly ? '#dbe3ee' : '#eef2f7')}" fill-opacity="${lit ? '0.82' : '1'}" stroke="${lit ? '#a70d26' : '#d3dce8'}" stroke-width="${lit ? '0.9' : '0.55'}">
        <title>${esc(geoName.replace(/(省|市|自治区|特别行政区)$/g, ''))}${lit ? ` · 已看 ${hit.watched} 场` : (wantOnly ? ` · 想看 ${hit.want} 场` : '')}</title>
      </path>`;
    }).join('');
    const maxCity = Math.max(1, ...cities.map(c => c.watched + c.want));
    const markedCities = cities.map((c, i) => {
      let xy = null;
      try { xy = typeof window.citySvgPoint === 'function' ? window.citySvgPoint(c.city) : null; } catch (e) { xy = null; }
      if (!xy || !Number.isFinite(xy[0]) || !Number.isFinite(xy[1])) return '';
      const watched = c.watched > 0;
      const r = Math.min(9, 4.6 + (c.watched + c.want) * 1.1);
      return `<g>
        ${watched ? `<circle cx="${xy[0]}" cy="${xy[1]}" r="${r + 4}" fill="#c8102e" opacity="0.14"></circle>` : ''}
        <circle cx="${xy[0]}" cy="${xy[1]}" r="${r}" fill="${watched ? '#c8102e' : '#ffffff'}" stroke="${watched ? '#ffffff' : '#7c8a9e'}" stroke-width="1.7"></circle>
        <title>${esc(c.city)} · 已看 ${c.watched} 场${c.want ? ` · 想看 ${c.want} 场` : ''}</title>
      </g>`;
    }).join('');
    const cityRows = cities.slice(0, 10).map(c => {
      const total = c.watched + c.want;
      const pct = Math.max(6, Math.round((total / maxCity) * 100));
      return `<div class="fpv2-map-city-row" title="${esc(c.city)} · 已看 ${c.watched} 场${c.want ? ` / 想看 ${c.want} 场` : ''}">
        <span class="fpv2-map-city-name">${esc(c.city)}</span>
        <span class="fpv2-map-city-track"><span class="fpv2-map-city-fill" style="width:${pct}%;display:block"></span></span>
        <span class="fpv2-map-city-count">${total}</span>
      </div>`;
    }).join('');
    return `<div class="fpv2-map-layout">
      <div class="fpv2-map-frame">
        <svg class="fpv2-map-svg" viewBox="0 0 ${mapObj.width} ${mapObj.height}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="中国足迹地图">
          <g>${paths}</g>
          <g>${markedCities}</g>
        </svg>
      </div>
      <div>
        <div class="fpv2-subcard-head">
          <span class="fpv2-subcard-title">去过的城市</span>
          <span class="fpv2-subcard-note">${cities.length} 座 · ${provinceStats.size} 省</span>
        </div>
        <div class="fpv2-map-city-list">${cityRows}</div>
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
            <span class="fpv2-eyebrow"><span class="fpv2-eyebrow-dot"></span>Footprint Archive</span>
            <h1 class="fpv2-hero-title">足迹</h1>
            <p class="fpv2-hero-sub">把去过的现场慢慢收进来：时间轴记下每一场，年度总结回看这一年。</p>
          </div>
          <div class="fpv2-hero-side">
            <span class="fpv2-trial-pill">管理员试用</span>
            <button type="button" class="fpv2-hero-btn" onclick="openTicketWallet()">打开票夹</button>
          </div>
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

      <section class="fpv2-panel fpv2-timeline-panel" aria-label="观演时间轴">
        <div class="fpv2-sec-head">
          <div>
            <h2 class="fpv2-sec-title">观演时间轴</h2>
            <p class="fpv2-sec-sub">海报、日期、场馆、座位、评分与一句话，按时间从近到远</p>
          </div>
          <div class="fpv2-seg daily-subtabs" style="--fpv2-seg-cols:3;--fpv2-seg-width:330px" role="tablist" aria-label="观看状态筛选">
            <button type="button" class="daily-subtab${state.status === 'all' ? ' is-active' : ''}" onclick="fpv2SetStatus('all')" role="tab" aria-selected="${state.status === 'all'}">全部 <span>${items.length}</span></button>
            <button type="button" class="daily-subtab${state.status === 'watched' ? ' is-active' : ''}" onclick="fpv2SetStatus('watched')" role="tab" aria-selected="${state.status === 'watched'}">已看 <span>${watchedCount}</span></button>
            <button type="button" class="daily-subtab${state.status === 'want' ? ' is-active' : ''}" onclick="fpv2SetStatus('want')" role="tab" aria-selected="${state.status === 'want'}">想看 <span>${wantCount}</span></button>
          </div>
        </div>
        ${timelineHtml()}
      </section>

      ${summaryHtml()}`;
  }

  function cleanup(section) {
    const sec = section || document.getElementById('view-footprint-page');
    if (sec && sec.classList.contains('fpv2-active')) sec.classList.remove('fpv2-active');
    const root = document.getElementById('fpv2-root');
    if (root) root.remove();
    if (document.body.classList.contains('fpv2-page-active')) document.body.classList.remove('fpv2-page-active');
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
    try { if (typeof window.refreshSegmentedThumbs === 'function') window.refreshSegmentedThumbs(); } catch (e) { /* ignore */ }
    if (hadRoot) {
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
    render();
  };
  window.fpv2SetView = function (view) {
    if (['calendar', 'map', 'rating'].indexOf(view) < 0) return;
    state.view = view;
    render();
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