/* ================= 演出页 v2（2026-12-28 规格）· 管理员试用 =================
   - 访客不启用；管理员试用默认开启，可在页面顶部关闭切回旧版
   - 页面结构与样式在本文件 + css/shows-v2.css，数据仍来自既有演出库同一份
   - 不改首页数据源，仅管理员试用时渲染演出页新版 */
(function () {
  'use strict';

  const SHOWS_V2_TRIAL_KEY = 'onerland_shows_v2_admin_trial_v1';
  let lastHeroExpireRefresh = 0;

  function spAdminAllowed() {
    try {
      if (typeof homeV5AdminAllowed === 'function') return homeV5AdminAllowed();
      return Boolean(typeof AppState !== 'undefined' && AppState && (AppState.isAdmin || AppState.isAdminPasswordVerified));
    } catch (e) { return false; }
  }

  function spTrialStored() {
    try { return localStorage.getItem(SHOWS_V2_TRIAL_KEY); } catch (e) { return ''; }
  }

  function isShowsV2TrialEnabled() {
    try { if (typeof isToolMode === 'function' && isToolMode()) return false; } catch (e) { /* ignore */ }
    if (spAdminAllowed()) return spTrialStored() !== '0';
    return true;
  }

  function spEsc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, ch => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[ch]));
  }
  function spAttr(v) {
    return spEsc(v).replace(/\r?\n/g, ' ');
  }
  function spClean(v) {
    return String(v == null ? '' : v).replace(/[<>"'`]/g, '').trim();
  }
  function spToast(msg) {
    if (typeof showToast === 'function') showToast(msg);
  }
  function spStableUid(item) {
    let raw = '';
    if (item && item.cloudId != null && String(item.cloudId).trim() !== '') raw = 'id' + String(item.cloudId).trim();
    else raw = `${(item && (item.title || item.city)) || ''}|${spDateRaw(item)}`;
    let h = 2166136261;
    for (let i = 0; i < raw.length; i++) { h ^= raw.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    return 'x' + h.toString(36);
  }

  const SP_ICONS = {
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4M17 3v4M3 10h18"/>',
    pin: '<path d="M12 21s7-5.2 7-11a7 7 0 1 0-14 0c0 5.8 7 11 7 11Z"/><circle cx="12" cy="10" r="2.4"/>',
    heart: '<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.6l-1-1a5.5 5.5 0 0 0-7.8 7.8l1 1L12 21l7.8-7.6 1-1a5.5 5.5 0 0 0 0-7.8Z"/>',
    footprint: '<path d="M12 21s7-5.2 7-11a7 7 0 1 0-14 0c0 5.8 7 11 7 11Z"/><circle cx="12" cy="10" r="2.4"/>',
    seat: '<rect x="3.4" y="5" width="4.6" height="5.2" rx="1.3"/><rect x="9.7" y="5" width="4.6" height="5.2" rx="1.3"/><rect x="16" y="5" width="4.6" height="5.2" rx="1.3"/><rect x="3.4" y="13.6" width="4.6" height="5.2" rx="1.3"/><rect x="9.7" y="13.6" width="4.6" height="5.2" rx="1.3"/><rect x="16" y="13.6" width="4.6" height="5.2" rx="1.3"/>',
    ticket: '<path d="M4 7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v3a2 2 0 0 0 0 4v3a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-3a2 2 0 0 0 0-4Z"/><path d="M14 5v14" stroke-dasharray="2 2"/>',
    train: '<rect x="5" y="3" width="14" height="15" rx="3"/><path d="M8 7h8M8 12h.01M16 12h.01M8 18l-2 3M16 18l2 3M7 15h10"/>',
    route: '<circle cx="6" cy="18" r="2"/><circle cx="18" cy="6" r="2"/><path d="M8 18h6a4 4 0 0 0 0-8H9a4 4 0 0 1 0-8h7"/>',
    food: '<path d="M6 3v8M9 3v8M7.5 11v10M16 3c-1.7 0-3 2-3 4.5S14.3 12 16 12v9M16 3v18"/>',
    shield: '<path d="M12 3 5 6v5c0 4.4 2.9 8 7 10 4.1-2 7-5.6 7-10V6Z"/><path d="m9 12 2 2 4-4"/>',
    users: '<circle cx="9" cy="8" r="3"/><path d="M3 20a6 6 0 0 1 12 0"/><circle cx="17" cy="9" r="2.5"/><path d="M16 14.7a4.5 4.5 0 0 1 5 4.3"/>',
    chart: '<path d="M4 20V5M4 20h16"/><rect x="7" y="12" width="3" height="5" rx="1"/><rect x="12" y="8" width="3" height="9" rx="1"/><rect x="17" y="10" width="3" height="7" rx="1"/>',
    gift: '<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M5 12v8a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-8M12 8v13"/><path d="M12 8c-2 0-4-2.8-2.2-4.2C11.2 2.7 12 4.7 12 8Zm0 0c2 0 4-2.8 2.2-4.2C12.8 2.7 12 4.7 12 8Z"/>',
    music: '<path d="M9 18V5l10-2v13"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/>',
    list: '<path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/>',
    chevron: '<path d="m9 6 6 6-6 6"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    edit: '<path d="M4 20h4l10-10-4-4L4 16v4Z"/><path d="m13 7 4 4"/>',
    external: '<path d="M14 4h6v6M20 4l-9 9M10 6H5a1 1 0 0 0-1 1v12a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-5"/>',
    image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="m4 17 5-5 3 3 3-3 5 5"/>',
    layers: '<path d="m12 3 9 5-9 5-9-5 9-5Z"/><path d="m3 12 9 5 9-5M3 16l9 5 9-5"/>',
    eye: '<path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Z"/><circle cx="12" cy="12" r="2.5"/>',
    scroll: '<path d="M6 4h9l4 4v12H6Z"/><path d="M15 4v4h4M9 12h7M9 16h5"/>',
    flag: '<path d="M5 21V4M5 5h11l-2 4 2 4H5"/>',
    spark: '<path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8Z"/>',
    arrowDown: '<path d="M12 5v14M6 13l6 6 6-6"/>'
  };

  function spIcon(name, cls) {
    const body = SP_ICONS[name] || SP_ICONS.spark;
    return `<svg class="sp-ic${cls ? ' ' + cls : ''}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
  }
  window.spIcon = spIcon;

  function spTitleOf(item, isArchive) {
    try {
      if (typeof formatShowTitle === 'function') {
        const t = formatShowTitle(item, item.title || item.city || '');
        if (t) return String(t);
      }
    } catch (e) { /* ignore */ }
    return String(item.title || item.city || '演出');
  }

  function spVenueOf(item) {
    return String(item && item.venue ? item.venue : '').replace(/·/g, ' ').trim();
  }

  function spDateRaw(item) {
    return String((item && (item.showDate || item.show_date || item.date)) || '').slice(0, 10);
  }

  function spWeekday(dateStr) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return '';
    const d = new Date(dateStr + 'T00:00:00+08:00');
    if (isNaN(d.getTime())) return '';
    const map = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
    const yy = new Date(dateStr + 'T12:00:00+08:00');
    return map[yy.getUTCDay()] || '';
  }

  function spShowTimeText(item) {
    const direct = String((item && (item.show_time || item.showTime || item.time)) || '').trim();
    if (direct) return direct;
    const m = String((item && (item.show_date || item.showDate)) || '').match(/\s(\d{1,2}:\d{2})/);
    if (m) return m[1];
    const slot = item && item.slot ? String(item.slot).match(/(\d{1,2}:\d{2})/) : null;
    return slot ? slot[1] : '';
  }

  function spIsoDayTs(dateStr) {
    const m = String(dateStr || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return NaN;
    return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  }

  // 同城同场馆连开（相邻自然日）：给每场打上 Day1 / Day2 标注，跨年日期按完整 YYYY-MM-DD 计算
  function spAnnotateConsecutiveDays(list) {
    const groups = new Map();
    (list || []).forEach(item => {
      const date = spDateRaw(item);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
      const key = `${spTitleOf(item)}|${spVenueOf(item) || item.city || ''}`.replace(/\s+/g, '').toLowerCase();
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push({ item, date });
    });
    groups.forEach(rows => {
      rows.sort((a, b) => a.date.localeCompare(b.date));
      let run = [rows[0]];
      const flush = () => {
        if (run.length >= 2) {
          run.forEach((r, i) => {
            r.item._spRunIndex = i + 1;
            r.item._spRunTotal = run.length;
          });
        }
      };
      for (let i = 1; i < rows.length; i++) {
        const prev = spIsoDayTs(run[run.length - 1].date);
        const cur = spIsoDayTs(rows[i].date);
        if (!isNaN(prev) && !isNaN(cur) && Math.round((cur - prev) / 86400000) === 1) {
          run.push(rows[i]);
        } else {
          flush();
          run = [rows[i]];
        }
      }
      flush();
    });
    return list;
  }

  function spRunChip(item) {
    const idx = Number(item && item._spRunIndex) || 0;
    const total = Number(item && item._spRunTotal) || 0;
    if (idx < 1 || total < 2) return '';
    return `<span class="sp-chip sp-chip--run" title="同城连开 · 第 ${idx} 场 / 共 ${total} 场">Day${idx}</span>`;
  }

  // 跨年安全的「现场进行中」判定：必须先落到完整日期区间今天之内，避免把未来场次当成现场
  function spIsShowLiveNow(item, now) {
    const tick = typeof now === 'number' ? now : (now instanceof Date ? now.getTime() : Date.now());
    const when = new Date(tick);
    try {
      if (typeof getShowSlotState === 'function') {
        const slot = getShowSlotState(item, when);
        if (slot && slot.state === 'LIVE') return true;
        if (slot && slot.state === 'ENDED_TODAY') return false;
      }
    } catch (e) { /* ignore */ }
    try {
      const today = typeof getBeijingNow === 'function' ? getBeijingNow(when).ymd : '';
      const range = typeof getShowRangeInfo === 'function' ? getShowRangeInfo(item) : null;
      const start = String((range && range.startDate) || '').slice(0, 10);
      const end = String((range && (range.endDate || range.startDate)) || '').slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(today) || !/^\d{4}-\d{2}-\d{2}$/.test(start) || !/^\d{4}-\d{2}-\d{2}$/.test(end)) return false;
      return today >= start && today <= end;
    } catch (e) { return false; }
  }

  function spArtistHex(item) {
    const artist = String((item && item.artist) || 'ONER').trim() || 'ONER';
    try {
      if (typeof ARTIST_COLORS !== 'undefined' && ARTIST_COLORS[artist]) {
        return ARTIST_COLORS[artist].hex || (typeof getMemberHex === 'function' ? getMemberHex(artist) : '#dd0514');
      }
      if (typeof getMemberHex === 'function') return getMemberHex(artist);
    } catch (e) { /* ignore */ }
    return 'var(--color-brand)';
  }

  function spArtistName(item) {
    return String((item && item.artist) || 'ONER').trim() || 'ONER';
  }

  function spIsCanceled(item) {
    try {
      if (typeof isTourCancelled === 'function') return isTourCancelled(item);
      if (typeof isShowCanceled === 'function') return isShowCanceled(item);
    } catch (e) { /* ignore */ }
    return false;
  }

  function spIsEndedShow(item) {
    try {
      if (typeof isShowEnded === 'function' && !item.showState) return isShowEnded(item);
    } catch (e) { /* ignore */ }
    if (item && item.showState) return item.showState.status === SHOW_STATUS.ENDED;
    return false;
  }

  function spGetUpcomingRecords() {
    const now = Date.now();
    const pref = typeof getFanPrefState === 'function' ? getFanPrefState() : { autoFilterShows: false, biasType: 'group', biasMembers: [] };
    const rawTicketList = typeof getMergedShowRecords === 'function'
      ? getMergedShowRecords().filter(entry => !entry.isArchive).map(entry => entry.item)
      : (typeof filterVisibleShowRecords === 'function' ? filterVisibleShowRecords(AppState.cloudTickets) : (AppState.cloudTickets || []));
    const list = rawTicketList
      .filter(t => {
        const artistKey = String(t.artist || '').trim() || 'ONER';
        if (typeof AppState !== 'undefined' && AppState.activeArtistId && AppState.activeArtistId !== 'ALL') {
          const meta = ARTIST_COLORS[artistKey];
          if (meta && meta.id !== AppState.activeArtistId) return false;
          if (!meta && artistKey !== 'ONER') return false;
        }
        if (pref.autoFilterShows && pref.biasType !== 'group' && pref.biasMembers && pref.biasMembers.length) {
          return pref.biasMembers.includes(artistKey) || artistKey === 'ONER';
        }
        return true;
      })
      .map(item => {
        const state = typeof getEventStatus === 'function' ? getEventStatus(item, now) : { status: SHOW_STATUS.WAITING_SHOW, showTs: parseLocalTime(item.show_date) };
        const showTs = !isNaN(state.showTs) ? state.showTs : NaN;
        const dateTs = parseLocalTime(spDateRaw(item));
        return {
          ...item,
          showState: state,
          _spShowTs: !isNaN(showTs) ? showTs : dateTs,
          _spDateTs: !isNaN(dateTs) ? dateTs : Infinity
        };
      })
      .filter(item => {
        if (item.showState.status !== SHOW_STATUS.ENDED) return true;
        if (typeof isShowEnded === 'function' && !isShowEnded(item)) return true;
        const range = typeof getShowRangeInfo === 'function' ? getShowRangeInfo(item) : { startDate: '' };
        return !range || !range.startDate;
      })
      .sort((a, b) => {
        const at = a._spShowTs, bt = b._spShowTs;
        if (at !== bt) return at - bt;
        const ad = a._spDateTs, bd = b._spDateTs;
        if (ad !== bd) return ad - bd;
        return Number(a.cloudId || 0) - Number(b.cloudId || 0);
      });
    return spAnnotateConsecutiveDays(list);
  }

  function spCountdownParts(target, now) {
    const diff = Math.max(0, Number(target) - Number(now));
    const d = Math.floor(diff / 86400000);
    const h = Math.floor((diff % 86400000) / 3600000);
    const m = Math.floor((diff % 3600000) / 60000);
    return { d: String(d), h: String(h).padStart(2, '0'), m: String(m).padStart(2, '0') };
  }

  function spShowTargetTs(item, st, now) {
    const dateRaw = spDateRaw(item);
    const timeText = spShowTimeText(item);
    if (dateRaw && timeText) {
      const ts = parseLocalTime(`${dateRaw} ${timeText}`);
      if (!isNaN(ts)) return ts;
    }
    if (dateRaw) {
      const ts = parseLocalTime(dateRaw);
      if (!isNaN(ts)) return ts;
    }
    return !isNaN(st.showTs) ? st.showTs : NaN;
  }

  function spSeatMeta(item) {
    const venue = spVenueOf(item);
    let free = false;
    try { free = typeof isVenueFreeShow === 'function' && isVenueFreeShow(item); } catch (e) { /* ignore */ }
    const raw = String(item.seatUrl || item.seatMapUrl || item.seat_url || item.seatMap || '').trim();
    const has = !free && Boolean(venue) && (Boolean(raw) || Boolean(item.hasSeatMap));
    let inlineUrl = raw;
    try { if (typeof seatMapInlineUrl === 'function') inlineUrl = seatMapInlineUrl(raw); } catch (e) { /* ignore */ }
    return { venue, free, raw, inlineUrl, has };
  }

  function spPosterBgUrl(item) {
    const raw = item && (item.posterUrl || item.poster_url || item.poster || item.cover || item.image || '');
    const ps = typeof posterSrcFor === 'function' ? posterSrcFor(item, raw) : raw;
    return ps ? String(ps).replace(/["'<>]/g, '') : '';
  }

  function spPosterImg(item, safeTitle, idx, opts) {
    const o = opts || {};
    const raw = item.posterUrl || item.poster_url || item.poster || item.cover || item.image || '';
    const ps = typeof posterSrcFor === 'function' ? posterSrcFor(item, raw) : raw;
    if (!ps) return '';
    const hd = typeof posterHdSrcFor === 'function' ? posterHdSrcFor(item, raw) : ps;
    return `<img src="${spAttr(ps)}" alt="${spAttr(safeTitle)}" loading="${o.eager ? 'eager' : 'lazy'}" data-cap="${spAttr(safeTitle)} · 演出海报" data-original-poster="${spAttr(item.originalPosterUrl || '')}" data-hd-src="${spAttr(hd || ps)}" data-reschedule-info="${spAttr(typeof buildRescheduleInfoText === 'function' ? buildRescheduleInfoText(item) : '')}" ${typeof posterAttrsFor === 'function' ? posterAttrsFor(item, raw, idx) : ''} onload="this.classList.add('is-loaded')" onerror="if(typeof handlePosterImageError==='function')handlePosterImageError(this)" onclick="event.stopPropagation(); if(typeof openPosterLightbox==='function')openPosterLightbox(this.dataset.hdSrc||this.src, this.dataset.cap, this.dataset.originalPoster, undefined, this.dataset.rescheduleInfo)" class="sp-poster-img" title="点击查看海报" />`;
  }

  function spLifecycleChip(item) {
    const canceled = spIsCanceled(item);
    const postponed = typeof isShowPostponed === 'function' && isShowPostponed(item);
    const rescheduled = typeof isShowRescheduled === 'function' && isShowRescheduled(item);
    if (canceled) return `<span class="sp-chip sp-chip--cancel">已取消</span>`;
    if (rescheduled) return `<span class="sp-chip sp-chip--resched">已改期${spIsEndedShow(item) ? ' · 已落幕' : ''}</span>`;
    if (postponed) return `<span class="sp-chip sp-chip--postpone">已延期</span>`;
    return '';
  }

  function spInfoAttrs(item, title, price) {
    const date = `${spDateRaw(item)}${spShowTimeText(item) ? ` ${spShowTimeText(item)}` : ''}`;
    return `data-show-info data-info-title="${spAttr(title)}" data-info-venue="${spAttr(item.venue || '')}" data-info-price="${spAttr(price || item.prices || '')}" data-info-date="${spAttr(date)}" data-info-slot="${spAttr(item.slot || '')}" data-info-sale="${spAttr(item.saleInfo || item.sale_note || '')}" data-info-cloud-id="${spAttr(item.cloudId || '')}"`;
  }

  function spPosterHistoryButton(item, title) {
    const versions = (Array.isArray(item && item.posterVersions) ? item.posterVersions : [])
      .filter(v => v && v.url)
      .map(v => ({ url: v.url, date: v.date || '', label: v.label || '' }));
    if (versions.length < 2) return '';
    const payload = encodeURIComponent(JSON.stringify(versions));
    return `<button type="button" class="sp-tool-btn" data-poster-history="${payload}" data-poster-history-title="${spAttr(title)}" onclick="event.stopPropagation(); openTourPosterHistory(this)">${spIcon('image')}历次海报 (${versions.length})</button>`;
  }

  function spOfficialPosterButton(item, title) {
    if (!item.originalPosterUrl) return '';
    const raw = item.posterUrl || '';
    const ps = typeof posterSrcFor === 'function' ? posterSrcFor(item, raw) : raw;
    return `<button type="button" class="sp-tool-btn" data-official-poster="${spAttr(ps)}" data-original-poster="${spAttr(item.originalPosterUrl)}" data-reschedule-info="${spAttr(typeof buildRescheduleInfoText === 'function' ? buildRescheduleInfoText(item) : '')}" data-poster-title="${spAttr(title)} · 演出海报" onclick="event.stopPropagation(); if(typeof openPosterLightboxFromButton==='function')openPosterLightboxFromButton(this)">${spIcon('layers')}初版海报</button>`;
  }

  function spBuddyPanelHtml(item, prefix, safeTitle) {
    const cloudId = String(item.cloudId == null ? '' : item.cloudId).replace(/["'<>]/g, '');
    if (!cloudId) return '';
    const pref = typeof getFanPrefState === 'function' ? getFanPrefState() : { biasType: 'group', biasMembers: [] };
    const buddyEntries = typeof getMergedBuddyEntries === 'function' ? getMergedBuddyEntries(item.cloudId) : [];
    const selectedTags = (window.selectedBuddyTags && window.selectedBuddyTags[item.cloudId]) || [];
    const tagList = typeof PRESET_BUDDY_TAGS !== 'undefined' ? PRESET_BUDDY_TAGS : ['看台邻座', '内场同区', '散场拼车', '同城出发'];
    const platforms = typeof BUDDY_PLATFORMS !== 'undefined' ? BUDDY_PLATFORMS : ['小红书号', '微博ID', '微信号'];
    const buddyTheme = typeof getBuddyTheme === 'function' ? getBuddyTheme() : 'var(--color-brand)';
    return `<div id="${prefix}-buddy" data-drawer-inner data-footer-panel="buddy" data-buddy-card="${spAttr(item.cloudId)}" class="hidden p-3.5 rounded-xl bg-slate-50 border border-slate-300 text-xs space-y-3">
      <div class="flex items-center justify-between flex-wrap gap-1">
        <span class="font-bold text-slate-900">同场观演搭子 · ${spEsc(safeTitle)}</span>
        <span class="text-[11px] text-slate-500">免注册一键发布 · 全站实时可见 · 严禁票务交易</span>
      </div>
      <div class="buddy-privacy-strip">隐私保护：微信号/手机号等联系方式默认加密隐藏，仅双方互相点击同意后才会解锁展示</div>
      <div class="p-2.5 rounded-lg bg-white border border-slate-200 space-y-2.5">
        <div class="flex items-center justify-between flex-wrap gap-1.5">
          <span class="font-semibold text-slate-700">我的属性：</span>
          <div class="inline-flex gap-1.5 flex-wrap">
            ${[['group', '团粉'], ['solo', '唯粉'], ['cp', 'CP偏好']].map(([val, label]) => {
              const active = pref.biasType === val;
              return `<button type="button" onclick="changeBuddyBiasMode('${val}', event)" class="buddy-choice-btn${active ? ' is-active' : ''}" aria-pressed="${active}">${label}</button>`;
            }).join('')}
          </div>
        </div>
        ${pref.biasType === 'solo' ? `
          <div class="flex items-center gap-1.5 flex-wrap">
            <span class="text-[11px] text-slate-500">选择成员：</span>
            ${['岳岳', '木子洋', '灵超'].map(m => {
              const active = pref.biasMembers && pref.biasMembers.includes(m);
              const color = typeof getMemberHex === 'function' ? getMemberHex(m) : 'var(--color-brand)';
              return `<button type="button" onclick="toggleBuddySoloMember('${m}', event)" class="buddy-choice-btn${active ? ' is-active' : ''}" style="--choice-dot:${color};" aria-pressed="${active}"><span class="buddy-choice-dot" aria-hidden="true"></span>${active ? '<span class="buddy-choice-check" aria-hidden="true">✓</span>' : ''}${m}</button>`;
            }).join('')}
          </div>` : pref.biasType === 'cp' ? `
          <div class="flex items-center gap-1.5 flex-wrap">
            <span class="text-[11px] text-slate-500">选择组合：</span>
            ${[['洋岳', '木子洋', '岳岳'], ['洋灵', '木子洋', '灵超'], ['灵岳', '灵超', '岳岳']].map(([label, m1, m2]) => {
              const active = pref.biasMembers && pref.biasMembers.includes(m1) && pref.biasMembers.includes(m2);
              const bg = typeof buildCpGradient === 'function' ? buildCpGradient(m1, m2) : `linear-gradient(135deg, ${typeof getMemberHex === 'function' ? getMemberHex(m1) : '#999'} 38%, ${typeof getMemberHex === 'function' ? getMemberHex(m2) : '#999'} 62%)`;
              return `<button type="button" onclick="selectBuddyCpPair('${m1}', '${m2}', event)" class="buddy-choice-btn${active ? ' is-active' : ''}" style="--choice-dot:${bg};" aria-pressed="${active}"><span class="buddy-choice-dot" aria-hidden="true"></span>${active ? '<span class="buddy-choice-check" aria-hidden="true">✓</span>' : ''}${label}</button>`;
            }).join('')}
          </div>` : ''}
        <div class="space-y-2 pt-1 border-t border-slate-100">
          <span class="text-[11px] font-semibold text-slate-700">我的观演需求（预设标签多选）：</span>
          <div class="flex flex-wrap gap-1.5" data-buddy-tag-group>
            ${tagList.map(tag => {
              const selected = selectedTags.includes(tag);
              return `<button type="button" data-buddy-tag="${spAttr(tag)}" aria-pressed="${selected}" onclick="toggleBuddyPresetTag('${cloudId}', this.dataset.buddyTag, event)" class="buddy-choice-btn${selected ? ' is-active' : ''}">${selected ? '<span class="buddy-choice-check" aria-hidden="true">✓</span>' : ''}${spEsc(String(tag).replace(/^🎁\s*/, ''))}</button>`;
            }).join('')}
          </div>
          <div id="buddy-material-wrap-${cloudId}" class="${selectedTags.some(t => /互换物料/.test(t)) ? '' : 'hidden'} space-y-1">
            <input id="buddy-material-${cloudId}" type="text" maxlength="24" autocomplete="off" placeholder="要互换的物料名称：小卡 / 透扇 / 手幅…" class="buddy-material-input" />
          </div>
        </div>
        <div class="space-y-1 pt-1 border-t border-slate-100" data-enter-scope>
          <span class="text-[11px] font-semibold text-slate-700">联系方式（选填，仅双方同意后互换）：</span>
          <div class="buddy-contact-row">
            <select id="buddy-platform-${cloudId}" class="buddy-platform-select">
              ${platforms.map(pf => `<option value="${spAttr(pf)}">${spEsc(pf)}</option>`).join('')}
            </select>
            <input id="buddy-contact-${cloudId}" type="text" maxlength="30" autocomplete="off" placeholder="账号 ID（勿填手机号/网址）" class="buddy-contact-input" />
          </div>
          <p class="buddy-safety-hint">严禁填写手机号、身份证号或转账链接，线下见面请核对票根并注意安全</p>
        </div>
      </div>
      <button type="button" data-enter-submit onclick="saveLocalBuddyIntent('${cloudId}', '${spAttr(safeTitle)}', event)" class="tour-action-btn w-full font-semibold">一键发布搭子意向</button>
      <div class="space-y-1.5 pt-1">
        <div class="text-[11px] font-semibold text-slate-600">本场搭子动态（<span data-buddy-count="${cloudId}">${buddyEntries.length}</span>）：全站公开可见</div>
        <div class="flex items-center gap-1.5 flex-wrap pb-0.5">
          ${[['all', '全部'], ['🎁 互换物料', '互换物料']].map(([val, label]) => {
            const on = (window.activeBuddyTagFilter && window.activeBuddyTagFilter[item.cloudId] || 'all') === val;
            return `<button type="button" class="buddy-filter-chip ${on ? 'is-active' : ''}" onclick="setBuddyTagFilter('${cloudId}', '${spAttr(val)}', event)">${spEsc(label)}</button>`;
          }).join('')}
        </div>
        <div data-buddy-list="${cloudId}" class="space-y-1.5">${typeof renderBuddyListHtml === 'function' ? renderBuddyListHtml(item.cloudId) : ''}</div>
      </div>
    </div>`;
  }

  function spFeaturePanelsHtml(item, prefix, safeTitle, safeCity, isArchive) {
    const cloudId = String(item.cloudId == null ? '' : item.cloudId).replace(/["'<>]/g, '');
    const venue = spVenueOf(item);
    const date = spDateRaw(item);
    const city = String(isArchive ? (item.city || '') : (item.city || safeCity || '')).trim();
    const transport = String(typeof getShowTransport === 'function' ? (getShowTransport(item) || '') : (item.transport || '')).replace(/[<>]/g, '');
    const transportImgs = typeof metaImgsOf === 'function' ? metaImgsOf(item, 'transportImgs') : [];
    const entryImgs = typeof metaImgsOf === 'function' ? metaImgsOf(item, 'entryImgs') : [];
    const entryGuide = String(item.entryGuide || '').replace(/[<>]/g, '');
    const perksOn = typeof hasShowPerks === 'function' && hasShowPerks(item.perks);
    const uid = spStableUid(item);
    const p = `${prefix}-${uid}`;
    let html = '';
    if (venue) {
      html += `<div id="${p}-seats" data-footer-panel="seats" class="hidden p-0 bg-transparent"><div data-seat-table-host="${spAttr(item.cloudId == null ? '' : item.cloudId)}"></div></div>`;
      html += `<div id="${p}-guide" data-footer-panel="traffic" class="hidden p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700 space-y-2.5 leading-relaxed">
        <div class="space-y-1.5">
          <div class="font-bold text-slate-900">交通路线</div>
          <div class="whitespace-pre-line">${transport || '暂无交通与入场指南，可点击场次标题查看完整演出信息。'}</div>
          ${typeof imgsStripHtml === 'function' ? imgsStripHtml(transportImgs, 'guide', '交通路线图') : ''}
        </div>
        ${entryGuide || entryImgs.length ? `<div class="space-y-1.5 p-2 rounded-lg bg-amber-50/70 border border-amber-200/70">
          <div class="font-bold text-slate-900">入场须知</div>
          ${entryGuide ? `<div class="whitespace-pre-line">${entryGuide}</div>` : ''}
          ${typeof imgsStripHtml === 'function' ? imgsStripHtml(entryImgs, 'guide', '入场指引图') : ''}
        </div>` : ''}
        ${typeof buildExitGuideCard === 'function' ? buildExitGuideCard(item) : ''}
      </div>`;
    }
    if (perksOn) {
      html += `<div id="${p}-perks" data-footer-panel="perks" class="hidden p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700 space-y-2.5 leading-relaxed">${typeof buildPerksFoldHtml === 'function' ? buildPerksFoldHtml(item.perks) : ''}</div>`;
    }
    if (venue && typeof buildVenueExperienceDrawerHTML === 'function') {
      html += buildVenueExperienceDrawerHTML(venue, `${p}-vexp`, `sp-vexp-${uid}`, safeTitle, isArchive ? 'archive' : 'ticket', { showDate: date, artist: spArtistName(item), city });
    }
    html += spBuddyPanelHtml(item, p, safeTitle);
    const demandInfo = {
      id: cloudId,
      title: safeTitle || spClean(spTitleOf(item)),
      date,
      time: spShowTimeText(item),
      city,
      venue,
      canceled: spIsCanceled(item),
      isArchive: Boolean(isArchive)
    };
    if (typeof window.showDemandPanelsHtml === 'function') {
      html += window.showDemandPanelsHtml(demandInfo, p);
    }
    if (typeof window.outWallPanelsHtml === 'function') {
      html += window.outWallPanelsHtml(demandInfo, p);
    }
    return html;
  }

  function spToolsButtonsHtml(item, prefix, title, safeCity, opts) {
    const o = opts || {};
    const venue = spVenueOf(item);
    const free = typeof isVenueFreeShow === 'function' && isVenueFreeShow(item);
    const canceled = spIsCanceled(item);
    const cloudId = String(item.cloudId == null ? '' : item.cloudId).replace(/["'<>]/g, '');
    const date = spDateRaw(item);
    const art = spArtistName(item);
    const uid = spStableUid(item);
    const p = `${prefix}-${uid}`;
    const perksOn = typeof hasShowPerks === 'function' && hasShowPerks(item.perks);
    const venueOn = Boolean(venue) && !free && !canceled;
    const venueLabel = typeof isShowStillRunning === 'function' && isShowStillRunning(item.show_date) ? '安检体验' : '场馆体验';
    const buttons = [];
    if (!free && !canceled) {
      buttons.push(`<button type="button" class="sp-tool-btn" data-footer-tab="traffic" data-tour-toggle="${p}-guide">${spIcon('train')}交通</button>`);
      buttons.push(`<button type="button" class="sp-tool-btn" data-travel-btn data-city="${spAttr(safeCity || item.city || '')}" data-venue="${spAttr(venue || safeCity || '')}" data-date="${spAttr(date)}" data-title="${spAttr(title)}" onclick="event.stopPropagation(); if(typeof openTravelHelperFromButton==='function')openTravelHelperFromButton(this)">${spIcon('route')}出行比价</button>`);
      buttons.push(`<button type="button" class="sp-tool-btn" data-checkin-btn data-city="${spAttr(safeCity || item.city || '')}" data-venue="${spAttr(venue || safeCity || '')}" data-date="${spAttr(date)}" data-title="${spAttr(title)}" onclick="event.stopPropagation(); if(typeof openCheckinFromButton==='function')openCheckinFromButton(this)">${spIcon('food')}同款打卡</button>`);
    }
    if (venueOn) buttons.push(`<button type="button" class="sp-tool-btn" data-footer-tab="venue" data-tour-toggle="${p}-vexp">${spIcon('shield')}${venueLabel}</button>`);
    if (!canceled) buttons.push(`<button type="button" class="sp-tool-btn" data-footer-tab="buddy" data-tour-toggle="${p}-buddy">${spIcon('users')}找搭子</button>`);
    const demandToolInfo = {
      id: cloudId,
      title: spClean(spTitleOf(item)),
      date,
      time: spShowTimeText(item),
      city: safeCity || item.city || '',
      venue,
      canceled,
      isArchive: Boolean(o.isArchive)
    };
    if (!canceled && typeof window.showDemandToolsHtml === 'function') {
      buttons.push(window.showDemandToolsHtml(demandToolInfo, p));
    }
    if (!canceled && typeof window.outWallToolsHtml === 'function') {
      buttons.push(window.outWallToolsHtml(demandToolInfo, p));
    }
    if (venueOn) buttons.push(`<button type="button" class="sp-tool-btn" data-footer-tab="seats" data-tour-toggle="${p}-seats">${spIcon('chart')}抢票统计</button>`);
    if (perksOn && !free && !canceled) buttons.push(`<button type="button" class="sp-tool-btn" data-footer-tab="perks" data-tour-toggle="${p}-perks" data-perks-title="${spAttr(typeof getPerksFoldTitle === 'function' ? getPerksFoldTitle(item.perks) : '场次限定福利')}">${spIcon('gift')}限定福利</button>`);
    if (!canceled) buttons.push(`<button type="button" class="sp-tool-btn" data-sp-cal="${spAttr(cloudId)}" onclick="event.stopPropagation(); if(typeof handleShowCalendarClick==='function')handleShowCalendarClick(this.dataset.spCal)">${spIcon('calendar')}存日历</button>`);
    if (typeof tourRescheduleOriginHtml === 'function') {
      const origin = tourRescheduleOriginHtml(item);
      if (origin) buttons.push(`<span class="sp-tool-note">${origin.replace(/🕒\s*/g, '')}</span>`);
    }
    const seriesKey = typeof resolveShowSeriesKey === 'function' ? resolveShowSeriesKey(item, Boolean(o.isArchive)) : '';
    const seriesCount = seriesKey && typeof countSeriesShows === 'function' ? countSeriesShows(seriesKey) : 0;
    const isFest = typeof isFestivalShow === 'function' && isFestivalShow(item);
    if (seriesKey && (isFest || seriesCount >= 2)) {
      const theme = isFest ? '__ALL_FESTIVALS__' : seriesKey;
      buttons.push(`<button type="button" class="sp-tool-btn" data-theme="${spAttr(theme)}" onclick="event.stopPropagation(); if(typeof openSeriesModal==='function')openSeriesModal(this.dataset.theme)">${spIcon('layers')}${isFest ? '音乐节合集' : `专题页${seriesCount > 1 ? ` (${seriesCount}场)` : ''}`}</button>`);
    }
    buttons.push(spOfficialPosterButton(item, title));
    buttons.push(spPosterHistoryButton(item, title));
    return buttons.filter(Boolean).join('');
  }

  function spPillsHtml(item, opts) {
    const o = opts || {};
    const title = spTitleOf(item);
    const venue = spVenueOf(item);
    const safeTitle = spClean(title);
    const safeVenue = spClean(venue || item.city || title);
    const artist = spClean(spArtistName(item));
    const date = spDateRaw(item);
    const cloudId = String(item.cloudId == null ? '' : item.cloudId).replace(/["'<>]/g, '');
    const canceled = spIsCanceled(item);
    const seat = spSeatMeta(item);
    const upcoming = typeof isShowUpcomingOrToday === 'function' ? isShowUpcomingOrToday(item.show_date || date) : (!spIsEndedShow(item));
    const showKey = typeof buildShowKey === 'function' ? buildShowKey(venue || safeTitle, safeTitle) : `${venue}||${safeTitle}`;
    const footprintSaved = typeof findFootprintIndex === 'function' && findFootprintIndex({ showKey, title: safeTitle, date, venue }) >= 0;
    const planKey = typeof planShowKeyOf === 'function' ? planShowKeyOf(item.cloudId, venue || safeTitle, safeTitle, item.show_date || date) : `${safeTitle}|${date}`;
    const planned = upcoming && !canceled && typeof isShowPlanned === 'function' && isShowPlanned(planKey);
    const wantHtml = (upcoming && !canceled) ? `<button type="button" class="sp-pill sp-pill--want${planned ? ' is-active' : ''}" aria-pressed="${planned ? 'true' : 'false'}" onclick="event.stopPropagation(); if(typeof togglePlannedShowFromCard==='function')togglePlannedShowFromCard(this, '${spAttr(planKey)}')">${spIcon('heart')}想去</button>` : '';
    const footHtml = canceled ? '' : `<button type="button" class="sp-pill sp-pill--foot${footprintSaved ? ' is-active' : ''}" aria-pressed="${footprintSaved ? 'true' : 'false'}" onclick="event.stopPropagation(); if(typeof recordFootprintFromShow==='function')recordFootprintFromShow('${spAttr(safeTitle)}', '${spAttr(date)}', '${spAttr(safeVenue)}', '${spAttr(artist)}')">${spIcon('footprint')}足迹</button>`;
    const canOpenViewer = !canceled && Boolean(venue) && (upcoming || seat.has);
    const seatHtml = canceled ? '' : (canOpenViewer
      ? `<button type="button" class="sp-pill sp-pill--seat${seat.has ? '' : ' sp-pill--live-only'}" data-seat-url="${spAttr(seat.inlineUrl)}" onclick="event.stopPropagation(); if(typeof openSeatMapForShow==='function')openSeatMapForShow('${spAttr(cloudId)}', this.dataset.seatUrl || '', '座位与视野', { venue: '${spAttr(venue || item.city || title)}' })">${spIcon('seat')}${seat.has ? '座位与视野' : '3D 视野'}</button>`
      : `<button type="button" class="sp-pill sp-pill--seat is-disabled" disabled aria-disabled="true" title="该场暂未收录座位图">${spIcon('seat')}座位图</button>`);
    if (o.hero) return `${wantHtml}${footHtml}${seatHtml}`;
    return `${wantHtml}${footHtml}${seatHtml}`;
  }

  function spBindHeroCard(item) {
    // 仅供渲染钩子使用，无额外状态；保留 DOM data 字段即可
    return String(item && item.cloudId != null ? item.cloudId : '');
  }

  function spHeroHtml(item, now) {
    if (!item) {
      return `<section class="sp-next-card sp-next-card--empty" aria-label="下一场演出">
        <div class="sp-next-kicker">${spIcon('spark')}下一场</div>
        <h2 class="sp-next-empty-title">下一场待官宣</h2>
        <p class="sp-next-empty-text">官宣后会在这里显示倒计时、想去与座位图入口。</p>
      </section>`;
    }
    const title = spTitleOf(item);
    const safeTitle = spClean(title);
    const venue = spVenueOf(item);
    const safeCity = spClean(item.city || title);
    const artist = spClean(spArtistName(item));
    const date = spDateRaw(item);
    const weekday = spWeekday(date);
    const timeText = spShowTimeText(item);
    const venueDisplay = venue ? `${venue}${item.venuePendingChange ? '（待变更）' : ''}` : '';
    const seat = spSeatMeta(item);
    const st = item.showState || (typeof getEventStatus === 'function' ? getEventStatus(item, now) : { status: SHOW_STATUS.WAITING_SHOW });
    const isLive = st.status === SHOW_STATUS.ONGOING;
    const isSale = st.status === SHOW_STATUS.UPCOMING_SALE && st.nextRound && !isNaN(st.nextRound.ts);
    let mode = 'show';
    let target = NaN;
    let label = '距开演';
    let note = `${date}${weekday ? ` ${weekday}` : ''}${timeText ? ` ${timeText}` : ''}`;
    if (isLive) {
      mode = 'live';
      label = '正在开演';
      note = `${date}${weekday ? ` ${weekday}` : ''}${timeText ? ` ${timeText}` : ''}`;
    } else if (isSale) {
      mode = 'sale';
      target = st.nextRound.ts;
      label = '距开票';
      const roundName = st.nextRound.displayName || '开票';
      const when = typeof formatSaleRoundTimeParts === 'function' ? formatSaleRoundTimeParts(st.nextRound.sale_time).full : String(st.nextRound.sale_time || '');
      const platform = typeof saleRoundPlatformText === 'function' ? saleRoundPlatformText(st.nextRound) : (st.nextRound.platform || '');
      note = `${roundName}${when ? ` · ${when}` : ''}${platform ? ` · ${platform}` : ''}`;
    } else {
      target = spShowTargetTs(item, st, now);
      if (isNaN(target)) target = now;
    }
    const parts = mode === 'live' ? { d: '00', h: '00', m: '00' } : spCountdownParts(target, now);
    const cloudId = String(item.cloudId == null ? '' : item.cloudId).replace(/["'<>]/g, '');
    const price = String(item.prices || '').replace(/[<>]/g, '');
    const adminEdit = typeof canEditContent === 'function' && canEditContent()
      ? `<button type="button" class="sp-hero-edit" data-edit-show="${spAttr(item.cloudId || '')}" data-edit-kind="ticket" data-edit-title="${spAttr(safeCity)}" data-edit-date="${spAttr(date)}">${spIcon('edit')}编辑</button>`
      : '';
    const tools = spToolsButtonsHtml(item, 'sp-next', title, safeCity, { hero: true });
    const panels = spFeaturePanelsHtml(item, 'sp-next', safeTitle, safeCity, false);
    const canceled = spIsCanceled(item);
    const posterBg = spPosterBgUrl(item);
    const isShowCountdown = mode === 'show' && label === '距开演';
    return `<section class="sp-next-card${canceled ? ' is-canceled' : ''}" data-show-card="sp-next-${spAttr(cloudId || '0')}" data-show-venue="${spAttr(venue || safeCity)}" style="--sp-member:${spArtistHex(item)}" aria-label="下一场演出">
      ${posterBg ? `<img class="sp-next-bg" src="${spAttr(posterBg)}" alt="" aria-hidden="true" loading="eager" decoding="async" fetchpriority="high" onerror="this.style.display='none'">` : ''}
      <div class="sp-next-glow" aria-hidden="true"></div>
      <div class="sp-next-topline">
        <span class="sp-next-kicker">${spIcon('spark')}下一场${spIsEndedShow(item) ? '' : ' · ONERLAND 演出档案'}</span>
        ${adminEdit}
      </div>
      <div class="sp-next-layout">
        <div class="sp-next-intro">
          <div class="sp-next-heading">
            <span class="sp-member-dot" style="background:${spArtistHex(item)}" aria-hidden="true"></span>
            <span class="sp-next-artist">${spEsc(artist)}</span>
            ${spRunChip(item)}
            ${spLifecycleChip(item)}
          </div>
          <h2 class="sp-next-title show-card-title title-clickable" role="button" tabindex="0" ${spInfoAttrs(item, title, price)}>${spEsc(title)}<span class="sp-title-chev" aria-hidden="true">${spIcon('chevron')}</span></h2>
          <div class="sp-next-meta">
            <span class="sp-next-meta-item">${spIcon('calendar')}${spEsc(`${date}${weekday ? ` ${weekday}` : ''}`)}</span>
            ${venue ? `<span class="sp-next-meta-item">${spIcon('pin')}${spEsc(venueDisplay)}</span>` : ''}
            ${item.venueChangeNotice ? `<span class="sp-next-meta-item sp-venue-change-notice text-amber-700">ℹ️ ${spEsc(item.venueChangeNotice)}</span>` : ''}
          </div>
        </div>
        <div class="sp-next-side">
          <div class="sp-next-countdown-wrap">
            <div class="sp-countdown-label"><span class="sp-countdown-dot${isShowCountdown ? '' : ' is-muted'}" aria-hidden="true"></span><span>${spEsc(label)}</span></div>
            <div class="sp-countdown-grid" data-sp-countdown data-sp-mode="${mode}" data-sp-target="${isNaN(target) ? '' : target}">
              <div class="sp-cd-cell"><strong data-sp-cd="d">${parts.d}</strong><span>天</span></div>
              <div class="sp-cd-cell"><strong data-sp-cd="h">${parts.h}</strong><span>时</span></div>
              <div class="sp-cd-cell"><strong data-sp-cd="m">${parts.m}</strong><span>分</span></div>
            </div>
            <div class="sp-countdown-note">${spEsc(note)}</div>
          </div>
        </div>
        <div class="sp-next-actions">
          <div class="sp-next-pills">${spPillsHtml(item, { hero: true })}</div>
          <details class="sp-tools-details sp-next-tools">
            <summary>${spIcon('list')}场次工具<span class="sp-tools-caret">${spIcon('chevron')}</span></summary>
            <div class="sp-tools-grid">${tools}</div>
          </details>
        </div>
      </div>
      ${panels}
    </section>`;
  }

  function spUpcomingCardHtml(item, idx, now) {
    const title = spTitleOf(item);
    const safeTitle = spClean(title);
    const venue = spVenueOf(item);
    const venueDisplay = venue ? `${venue}${item.venuePendingChange ? '（待变更）' : ''}` : '';
    const safeCity = spClean(item.city || title);
    const artist = spClean(spArtistName(item));
    const date = spDateRaw(item);
    const weekday = spWeekday(date);
    const timeText = spShowTimeText(item);
    const st = item.showState || (typeof getEventStatus === 'function' ? getEventStatus(item, now) : { status: SHOW_STATUS.WAITING_SHOW });
    const isSale = st.status === SHOW_STATUS.UPCOMING_SALE && st.nextRound && !isNaN(st.nextRound.ts);
    const isLive = st.status === SHOW_STATUS.ONGOING;
    const cloudId = String(item.cloudId == null ? '' : item.cloudId).replace(/["'<>]/g, '');
    const canceled = spIsCanceled(item);
    const price = String(item.prices || '').replace(/[<>]/g, '');
    const adminEdit = typeof canEditContent === 'function' && canEditContent()
      ? `<button type="button" class="sp-up-edit" data-edit-show="${spAttr(item.cloudId || '')}" data-edit-kind="ticket" data-edit-title="${spAttr(safeCity)}" data-edit-date="${spAttr(date)}">${spIcon('edit')}编辑</button>`
      : '';
    let saleHtml = '';
    if (isSale) {
      const round = st.nextRound;
      const when = typeof formatSaleRoundTimeParts === 'function' ? formatSaleRoundTimeParts(round.sale_time).short : String(round.sale_time || '');
      saleHtml = `<div class="sp-up-sale"><span class="sp-up-sale-name">${spIcon('ticket')}${spEsc(round.displayName || '开票')}</span><span class="sp-up-sale-time">${spEsc(when)}<span class="countdown-badge" data-time="${spAttr(round.sale_time)}"></span></span></div>`;
    } else if (isLive) {
      saleHtml = `<div class="sp-up-sale"><span class="sp-up-sale-name">${spIcon('spark')}正在开演</span></div>`;
    } else if (spIsShowLiveNow(item, now)) {
      saleHtml = `<div class="sp-up-sale"><span class="sp-up-sale-name">${spIcon('shield')}安检体验期</span><span class="sp-up-sale-extra">现场进行中</span></div>`;
    } else if (st.status === SHOW_STATUS.WAITING_SHOW) {
      saleHtml = `<div class="sp-up-sale is-muted"><span class="sp-up-sale-name">${spIcon('ticket')}已开票 · 筹备中</span></div>`;
    } else {
      saleHtml = `<div class="sp-up-sale is-muted"><span class="sp-up-sale-name">${spIcon('ticket')}开票信息待官宣</span></div>`;
    }
    const tools = spToolsButtonsHtml(item, 'sp-up', title, safeCity, {});
    const panels = spFeaturePanelsHtml(item, 'sp-up', safeTitle, safeCity, false);
    const poster = spPosterImg(item, safeTitle, idx);
    const hasPoster = Boolean(spPosterBgUrl(item));
    return `<article class="sp-up-card${canceled ? ' is-canceled' : ''}${hasPoster ? '' : ' is-no-poster'}" data-show-card="sp-up-${spAttr(cloudId || idx)}" data-show-venue="${spAttr(venue || safeCity)}" style="--sp-member:${spArtistHex(item)}">
      ${hasPoster ? `<div class="sp-up-cover poster-square-box tour-poster-wrap">
        ${poster}
        ${canceled ? '<span class="sp-poster-cancel">已取消</span>' : ''}
      </div>` : ''}
      <div class="sp-up-body">
        <div class="sp-up-top">
          <span class="sp-up-artist"><span class="sp-member-dot" style="background:${spArtistHex(item)}" aria-hidden="true"></span>${spEsc(artist)}</span>
          ${spRunChip(item)}
          ${spLifecycleChip(item)}
          <span class="sp-up-top-right">${adminEdit}</span>
        </div>
        <h3 class="sp-up-title show-card-title title-clickable" role="button" tabindex="0" title="点击查看完整演出信息与添加提醒" ${spInfoAttrs(item, title, price)}>${spEsc(title)}<span class="sp-title-chev" aria-hidden="true">${spIcon('chevron')}</span></h3>
        <div class="sp-up-meta">
          <button type="button" class="meta-date-ics sp-date-btn" title="点击添加到日历提醒" onclick="event.stopPropagation(); if(typeof handleShowCalendarClick==='function')handleShowCalendarClick('${spAttr(cloudId)}')">${spIcon('calendar')}${spEsc(`${date}${weekday ? ` ${weekday}` : ''}`)}${timeText ? `<span>${spEsc(timeText)}</span>` : ''}</button>
          ${venue ? `<span class="sp-up-venue" title="${spAttr(venueDisplay)}">${spIcon('pin')}${spEsc(venueDisplay)}</span>` : ''}
        </div>
        ${item.venueChangeNotice ? `<p class="sp-venue-change-notice text-[11px] text-amber-700">ℹ️ ${spEsc(item.venueChangeNotice)}</p>` : ''}
        ${saleHtml}
        <div class="sp-up-pills">${spPillsHtml(item)}</div>
        <details class="sp-tools-details sp-up-tools">
          <summary>${spIcon('list')}场次工具<span class="sp-tools-caret">${spIcon('chevron')}</span></summary>
          <div class="sp-tools-grid">${tools}</div>
        </details>
        ${panels}
      </div>
    </article>`;
  }

  function spArchiveRowHtml(item, idx, opts) {
    const o = opts || {};
    const title = spTitleOf(item);
    const safeTitle = spClean(title);
    const venue = spVenueOf(item);
    const date = spDateRaw(item);
    const weekday = spWeekday(date);
    const artist = spClean(spArtistName(item));
    const canceled = spIsCanceled(item);
    const cloudId = String(item.cloudId == null ? '' : item.cloudId).replace(/["'<>]/g, '');
    const keyId = cloudId || String(idx);
    const price = String(item.prices || '').replace(/[<>]/g, '');
    const adminEdit = typeof canEditContent === 'function' && canEditContent()
      ? `<button type="button" class="sp-tl-edit" data-edit-show="${spAttr(item.cloudId || '')}" data-edit-kind="archive" data-edit-title="${spAttr(safeTitle)}" data-edit-date="${spAttr(String(item._originShowDate || date).slice(0, 10))}">${spIcon('edit')}编辑</button>`
      : '';
    const poster = spPosterImg(item, safeTitle, idx, { eager: o.eager });
    const hasPoster = Boolean(spPosterBgUrl(item));
    let setlistBtn = '';
    if (!canceled) {
      if (typeof window.setlistEntryButtonHtml === 'function') {
        setlistBtn = window.setlistEntryButtonHtml({ date, title: item.title || title, city: item.city || '', venue: item.venue || '' }, { compact: true });
      } else {
        setlistBtn = `<button type="button" class="sp-setlist-btn" onclick="event.stopPropagation(); if(typeof openSetlistLibrary==='function')openSetlistLibrary({date:'${spAttr(date)}',title:'${spAttr(safeTitle)}',city:'${spAttr(item.city || '')}'})">${spIcon('music')}<span>歌单</span></button>`;
      }
    }
    const tools = spToolsButtonsHtml(item, 'sp-arc', title, item.city || safeTitle, { isArchive: true });
    const panels = spFeaturePanelsHtml(item, 'sp-arc', safeTitle, item.city || safeTitle, true);
    const metaBits = [
      date ? `${date}${weekday ? ` · ${weekday}` : ''}` : '',
      venue ? venue : ''
    ].filter(Boolean);
    if (canceled) {
      return `<article class="sp-tl-row sp-tl-row--cancel is-canceled${hasPoster ? '' : ' sp-tl-row--no-poster'}" data-show-card="sp-arc-${spAttr(keyId)}" data-show-venue="${spAttr(venue)}" style="--sp-member:${spArtistHex(item)}">
        <span class="sp-tl-rail" aria-hidden="true"><span class="sp-tl-dot"></span></span>
        ${hasPoster ? `<div class="sp-tl-thumb poster-square-box tour-poster-wrap">${poster}<span class="sp-poster-cancel">已取消</span></div>` : ''}
        <div class="sp-tl-main">
          <div class="sp-tl-top">
            <span class="sp-tl-artist"><span class="sp-member-dot" style="background:${spArtistHex(item)}" aria-hidden="true"></span>${spEsc(artist)}</span>
            ${spLifecycleChip(item)}
            ${adminEdit}
          </div>
          <h3 class="sp-tl-title show-card-title title-clickable" role="button" tabindex="0" ${spInfoAttrs(item, title, price)}>${spEsc(title)}<span class="sp-title-chev" aria-hidden="true">${spIcon('chevron')}</span></h3>
          <p class="sp-tl-meta">${spEsc(metaBits.join(' · '))}</p>
        </div>
      </article>`;
    }
    return `<article class="sp-tl-row${hasPoster ? '' : ' sp-tl-row--no-poster'}" data-show-card="sp-arc-${spAttr(keyId)}" data-show-venue="${spAttr(venue)}" style="--sp-member:${spArtistHex(item)}">
      <span class="sp-tl-rail" aria-hidden="true"><span class="sp-tl-dot"></span></span>
      ${hasPoster ? `<div class="sp-tl-thumb poster-square-box tour-poster-wrap">${poster}</div>` : ''}
      <div class="sp-tl-main">
        <div class="sp-tl-top">
          <span class="sp-tl-artist"><span class="sp-member-dot" style="background:${spArtistHex(item)}" aria-hidden="true"></span>${spEsc(artist)}</span>
          <span class="sp-tl-date">${spIcon('calendar')}${spEsc(`${date}${weekday ? ` · ${weekday}` : ''}`)}</span>
          ${spLifecycleChip(item)}
          ${adminEdit}
        </div>
        <h3 class="sp-tl-title show-card-title title-clickable" role="button" tabindex="0" title="点击查看完整演出信息与添加提醒" ${spInfoAttrs(item, title, price)}>${spEsc(title)}<span class="sp-title-chev" aria-hidden="true">${spIcon('chevron')}</span></h3>
        <div class="sp-tl-meta">
          ${venue ? `<span class="sp-tl-venue">${spIcon('pin')}${spEsc(venue)}</span>` : ''}
          <span class="sp-tl-meta-spacer"></span>
          <span class="sp-tl-actions">
            ${setlistBtn}
            <button type="button" class="sp-tl-more-btn" aria-expanded="false" onclick="event.stopPropagation(); this.closest('.sp-tl-row').classList.toggle('is-open'); this.setAttribute('aria-expanded', this.closest('.sp-tl-row').classList.contains('is-open') ? 'true' : 'false')">${spIcon('list')}更多</button>
          </span>
        </div>
      </div>
      <div class="sp-tl-extra">
        <div class="sp-tools-grid">${tools}</div>
        ${panels}
      </div>
    </article>`;
  }

  window.renderShowsV2TourCards = function () {
    const host = document.getElementById('sp-next-host');
    const grid = document.getElementById('tour-grid');
    if (!host && !grid) return;
    const now = Date.now();
    const list = spGetUpcomingRecords();
    const next = list.find(item => !spIsCanceled(item) && item.showState && item.showState.status !== SHOW_STATUS.ENDED) || list[0] || null;
    if (host) host.innerHTML = spHeroHtml(next, now);
    const others = list.filter(item => item !== next);
    if (grid) {
      grid.classList.toggle('sp-tour-grid--single', others.length === 1);
      grid.innerHTML = others.length
        ? others.map((item, idx) => spUpcomingCardHtml(item, idx, now)).join('')
        : `<div class="col-span-full sp-empty-upcoming">${spIcon('spark')}<span>暂无更多即将开演场次，静候下一次舞台相见</span></div>`;
    }
    const upCount = document.getElementById('sp-up-count');
    if (upCount) upCount.textContent = others.length ? `共 ${others.length} 场` : '';
    try { if (typeof restoreOpenTourDrawers === 'function') restoreOpenTourDrawers(); } catch (e) { /* ignore */ }
    try { if (typeof updateCountdowns === 'function') updateCountdowns(); } catch (e) { /* ignore */ }
    try { if (typeof refreshSegmentedThumbs === 'function') refreshSegmentedThumbs(); } catch (e) { /* ignore */ }
  };

  window.renderShowsV2ArchiveTimelineBody = function (box, ctx) {
    const c = ctx || {};
    const showList = Array.isArray(c.showList) ? c.showList : [];
    const filtered = c.filtered || [];
    const totalPages = c.totalPages || 1;
    const page = c.archivePage || 1;
    const archiveType = c.archiveType || 'ALL';
    const html = showList.map((item, idx) => spArchiveRowHtml(item, idx, { eager: idx < 6 })).join('');
    const pager = typeof archivePagerHtml === 'function' ? archivePagerHtml(page, totalPages, filtered.length) : '';
    box.innerHTML = `<div class="sp-timeline${archiveType === 'CANCELLED' ? ' sp-timeline--cancel' : ''}">${html}</div>${pager}`;
    const pastCount = document.getElementById('sp-past-count');
    if (pastCount) pastCount.textContent = filtered.length ? `共 ${filtered.length} 场` : '';
    try { if (typeof restoreOpenTourDrawers === 'function') restoreOpenTourDrawers(); } catch (e) { /* ignore */ }
  };

  window.updateShowsV2Countdowns = function (now) {
    const ts = typeof now === 'number' ? now : Date.now();
    let expired = false;
    document.querySelectorAll('[data-sp-countdown]').forEach(root => {
      const mode = root.getAttribute('data-sp-mode') || '';
      const rawTarget = root.getAttribute('data-sp-target') || '';
      const target = Number(rawTarget);
      const dEl = root.querySelector('[data-sp-cd="d"]');
      const hEl = root.querySelector('[data-sp-cd="h"]');
      const mEl = root.querySelector('[data-sp-cd="m"]');
      if (mode === 'live' || !rawTarget || !Number.isFinite(target)) return;
      const diff = target - ts;
      if (diff <= 0) {
        if (dEl) dEl.textContent = '00';
        if (hEl) hEl.textContent = '00';
        if (mEl) mEl.textContent = '00';
        if (root.getAttribute('data-sp-expired') !== '1') {
          root.setAttribute('data-sp-expired', '1');
          expired = true;
        }
        return;
      }
      const parts = spCountdownParts(target, ts);
      if (dEl) dEl.textContent = parts.d;
      if (hEl) hEl.textContent = parts.h;
      if (mEl) mEl.textContent = parts.m;
    });
    if (expired && Date.now() - lastHeroExpireRefresh > 5000) {
      lastHeroExpireRefresh = Date.now();
      setTimeout(() => { try { if (isShowsV2TrialEnabled()) window.renderShowsV2TourCards(); } catch (e) { /* ignore */ } }, 60);
    }
  };

  function syncShowsV2Chrome() {
    const on = isShowsV2TrialEnabled();
    document.body.classList.toggle('shows-v2-active', on);
    if (on) document.querySelectorAll('.tour-title-tip').forEach(el => el.remove());
    const btn = document.getElementById('shows-v2-toggle');
    if (btn) {
      const showToggle = spAdminAllowed();
      btn.classList.toggle('hidden', !showToggle);
      btn.hidden = !showToggle;
      btn.textContent = on ? '退出新版' : '试用新版';
    }
    return on;
  }

  function applyShowsV2Filter(filter, opts) {
    const o = opts || {};
    if (!isShowsV2TrialEnabled()) return;
    let next = filter === 'ended' ? 'ended' : (filter === 'upcoming' ? 'upcoming' : 'all');
    if (typeof AppState !== 'undefined') AppState.showsV2Filter = next;
    const seg = document.getElementById('sp-filter-seg');
    if (seg) {
      seg.querySelectorAll('[data-sp-filter]').forEach(btn => {
        const active = btn.getAttribute('data-sp-filter') === next;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-selected', active ? 'true' : 'false');
      });
    }
    const upPane = document.getElementById('shows-pane-upcoming');
    const pastPane = document.getElementById('shows-pane-past');
    if (upPane) upPane.classList.toggle('hidden', next === 'ended');
    if (pastPane) pastPane.classList.toggle('hidden', next === 'upcoming');
    if (o.render !== false) {
      if (next !== 'ended' && typeof renderTourCards === 'function') renderTourCards();
      if (next !== 'upcoming' && typeof renderArchiveTimeline === 'function') renderArchiveTimeline();
    }
    try { if (typeof refreshSegmentedThumbs === 'function') setTimeout(refreshSegmentedThumbs, 30); } catch (e) { /* ignore */ }
  }

  function showsV2HandleTabEnter() {
    const on = syncShowsV2Chrome();
    if (!on) {
      if (typeof setShowsArchiveTab === 'function') setShowsArchiveTab((typeof AppState !== 'undefined' && AppState.showsArchiveTab) || 'upcoming');
      return;
    }
    const saved = typeof AppState !== 'undefined' && AppState.showsV2Filter ? AppState.showsV2Filter : 'all';
    applyShowsV2Filter(saved, { render: false });
  }

  function toggleShowsV2Trial() {
    if (!spAdminAllowed()) {
      spToast('演出页新版仅管理员可试用');
      return false;
    }
    const on = isShowsV2TrialEnabled();
    try { localStorage.setItem(SHOWS_V2_TRIAL_KEY, on ? '0' : '1'); } catch (e) { /* ignore */ }
    syncShowsV2Chrome();
    if (typeof renderTourCards === 'function') renderTourCards();
    if (typeof renderArchiveTimeline === 'function') renderArchiveTimeline();
    if (on) {
      if (typeof setShowsArchiveTab === 'function') setShowsArchiveTab('upcoming');
      spToast('已切回原演出页');
    } else {
      showsV2HandleTabEnter();
      spToast('已进入演出页新版管理员试用');
    }
    return true;
  }

  window.SHOWS_V2_TRIAL_KEY = SHOWS_V2_TRIAL_KEY;
  window.isShowsV2TrialEnabled = isShowsV2TrialEnabled;
  window.syncShowsV2Chrome = syncShowsV2Chrome;
  window.applyShowsV2Filter = applyShowsV2Filter;
  window.setShowsV2Filter = function (filter) { applyShowsV2Filter(filter); };
  window.showsV2HandleTabEnter = showsV2HandleTabEnter;
  window.toggleShowsV2Trial = toggleShowsV2Trial;
})();
