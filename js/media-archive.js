/* ================= 🖼️ 物料动态墙：按账号 / 平台 / 标签检索历史物料封面 =================
   数据：data/media-archive.json（离线抓取索引），封面：Cloudflare R2 自定义域 img.onerland.com。
   纯前端筛选，不上传任何数据；剪辑备选篮只存本机 localStorage。 */
(function () {
  // R2 自定义域（bucket: onerland-media，对象前缀 covers/）
  const MEDIA_R2_BASE = 'https://img.onerland.com/covers/';

  // 封面来源：R2 只存文件名；新抓的封面先落在仓库 assets/covers/，用相对路径直接引用
  function coverSrc(cover) {
    const c = String(cover || '');
    if (!c) return '';
    if (/^https?:\/\//i.test(c)) {
      try {
        if (typeof OnerSupabaseConfig !== 'undefined' && typeof OnerSupabaseConfig.usesProxy === 'function' && OnerSupabaseConfig.usesProxy()) {
          const direct = String(OnerSupabaseConfig.getDirectUrl() || '').replace(/\/$/, '');
          if (direct && c.startsWith(direct + '/storage/v1/object/public/')) {
            return String(OnerSupabaseConfig.getUrl() || '').replace(/\/$/, '') + c.slice(direct.length);
          }
        }
      } catch (e) { /* ignore */ }
      return c;
    }
    if (c.startsWith('/') || c.startsWith('./') || c.startsWith('../') || c.startsWith('assets/')) return c;
    return MEDIA_R2_BASE + c;
  }
  const DATA_URL = 'data/media-archive.json?v=20261226_1445';
  const LIVE_FEED_URL = 'data/live-feed.json?v=20261227_1450';
  const IG_MEDIA_URL = 'data/ig-media.json?v=20261229_0204';
  const IG_PUBLIC_BASE = 'https://img.onerland.com/';
  const LIVE_BUCKET_PATH = '/storage/v1/object/public/media-live/feed.json';
  const LIVE_CONFIRMED_KEY = 'onerland_live_media_confirmed_v1';
  const LIVE_DISMISSED_KEY = 'onerland_live_media_dismissed_v1';
  const BASKET_KEY = 'onerland_clip_basket';
  const TAG_TOP = 12;

  const MEMBERS = [
    ['all', '全部'],
    ['oner', 'ONER'],
    ['yue', '岳岳'],
    ['yang', '木子洋'],
    ['ling', '灵超']
  ];
  const PLATFORMS = [
    ['all', '全部'],
    ['douyin', '抖音'],
    ['tiktok', 'TikTok'],
    ['xiaohongshu', '小红书'],
    ['weibo', '微博'],
    ['instagram', 'Instagram'],
    ['youtube', 'YouTube']
  ];
  const MEMBER_LABEL = { oner: 'ONER', yue: '岳岳', yang: '木子洋', ling: '灵超', ling_yue: '灵超 · 岳岳', yang_yue: '木子洋 · 岳岳', yang_ling: '木子洋 · 灵超' };
  const PLATFORM_LABEL = { douyin: '抖音', tiktok: 'TikTok', xiaohongshu: '小红书', weibo: '微博', youtube: 'YouTube', instagram: 'Instagram', bilibili: 'B站' };

  const state = {
    loaded: false,
    loading: false,
    error: '',
    errorCode: '',
    items: [],
    member: 'all',
    platform: 'all',
    year: 'all',
    query: '',
    tags: new Set(),
    view: readView(),
    recent3: false,
    liveLoaded: false,
    liveLoading: false,
    igMediaLoaded: false,
    igMediaLoading: false,
    igMediaItems: {},
    liveFeed: { pending: [], confirmed: [], dismissed: [] },
    liveBusy: '',
    liveExpanded: false,
    tagsExpanded: false,
    monthsLimit: 4,
    dayLimit: 3,
    expandedMonths: new Set(),
    collapsedMonths: new Set(),
    wbOpen: false,
    wbAccount: 'oner',
    wbKeyword: ''
  };
  const MONTH_BATCH = 4;
  let basket = readBasket();
  let detailId = '';

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, ch => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[ch]));
  }

  function readBasket() {
    try {
      const raw = JSON.parse(localStorage.getItem(BASKET_KEY) || '[]');
      return new Set((Array.isArray(raw) ? raw : []).map(String));
    } catch (e) {
      return new Set();
    }
  }

  function saveBasket() {
    try { localStorage.setItem(BASKET_KEY, JSON.stringify(Array.from(basket))); } catch (e) { /* ignore */ }
  }

  function normalizeItem(raw) {
    if (!raw || raw.id == null) return null;
    return {
      id: String(raw.id),
      platform: String(raw.platform || '').toLowerCase(),
      member: String(raw.member || '').toLowerCase(),
      members: Array.isArray(raw.members)
        ? raw.members.map(m => String(m || '').trim().toLowerCase()).filter(Boolean)
        : [],
      date: String(raw.date || '').slice(0, 10),
      desc: String(raw.desc || ''),
      source: String(raw.source || '').trim(),
      url: String(raw.url || ''),
      cover: String(raw.cover || ''),
      tags: Array.isArray(raw.tags) ? raw.tags.map(t => String(t || '').trim()).filter(Boolean) : []
    };
  }

  function loadData(force) {
    if (state.loaded && !force) return Promise.resolve(state.items);
    if (state.loading) return Promise.resolve(state.items);
    state.loading = true;
    state.error = '';
    state.errorCode = '';
    render();
    const bust = `${DATA_URL.includes('?') ? '&' : '?'}t=${Date.now()}`;
    return fetch(force ? DATA_URL + bust : DATA_URL, { cache: 'no-store' })
      .then(res => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then(data => {
        const list = Array.isArray(data) ? data : (Array.isArray(data && data.items) ? data.items : []);
        state.items = list.map(normalizeItem).filter(Boolean)
          /* 平台来源规则：B站只进小日常不进封面墙（含历史误入库兜底屏蔽，原始数据不动） */
          .filter(item => item.platform !== 'bilibili' && !/bilibili\.com|b23\.tv/i.test(item.url))
          /* 展示层屏蔽：来源账号不是成员本人 / ONER 官方的不上墙（原始数据不动） */
          .filter(item => !(window.ONER_OFFICIAL && window.ONER_OFFICIAL.isBlocked(item)));
        state.loaded = true;
        state.loading = false;
        applyLiveConfirmedToItems();
        render();
        return state.items;
      })
      .catch(err => {
        state.loading = false;
        const msg = String((err && err.message) || err || '加载失败');
        const isNetwork = (err && err.code === 'OFFLINE')
          || (typeof navigator !== 'undefined' && navigator.onLine === false)
          || /failed to fetch|networkerror|network request failed|load failed|请求超时|timeout/i.test(msg);
        state.errorCode = isNetwork ? 'OFFLINE' : ((err && err.code) ? String(err.code) : 'HTTP');
        state.error = msg;
        render();
        return [];
      });
  }

  // ================= ⚡ 实时动态条（WebMoniter 待确认动态 → 管理员确认后进封面墙） =================
  function readLocalArray(key) {
    try {
      const raw = JSON.parse(localStorage.getItem(key) || '[]');
      return Array.isArray(raw) ? raw : [];
    } catch (e) { return []; }
  }
  function writeLocalArray(key, arr) {
    try { localStorage.setItem(key, JSON.stringify(arr || [])); } catch (e) { /* ignore */ }
  }
  function readLocalConfirmed() { return readLocalArray(LIVE_CONFIRMED_KEY); }
  function readLocalDismissedSet() { return new Set(readLocalArray(LIVE_DISMISSED_KEY).map(String)); }
  function isLocalPreview() {
    try {
      return location.protocol === 'file:' || /^(localhost|127\.0\.0\.1)$/i.test(location.hostname || '');
    } catch (e) { return false; }
  }
  function isAdminNow() {
    try { return typeof AppState !== 'undefined' && Boolean(AppState.isAdmin || AppState.isAdminPasswordVerified); }
    catch (e) { return false; }
  }
  // ================= 📸 Instagram 原图 / 高清版（管理员试用；访客入口隐藏 + 直调拦截） =================
  function igAdminGuard() {
    if (isAdminNow()) return true;
    if (typeof showToast === 'function') showToast('IG 原图 / 高清版仅管理员试用中');
    return false;
  }
  function igPublicUrl(key) {
    const k = String(key || '').replace(/^\/+/, '');
    return IG_PUBLIC_BASE + k;
  }
  function ensureIgMedia() {
    if (state.igMediaLoaded) return Promise.resolve();
    if (state.igMediaLoading) return state.igMediaPromise || Promise.resolve();
    state.igMediaLoading = true;
    state.igMediaPromise = fetch(IG_MEDIA_URL, { cache: 'no-store' })
      .then(r => r.ok ? r.json() : {})
      .then(d => { state.igMediaItems = (d && d.items) || {}; state.igMediaLoaded = true; state.igMediaLoading = false; })
      .catch(() => { state.igMediaItems = {}; state.igMediaLoaded = true; state.igMediaLoading = false; });
    return state.igMediaPromise;
  }
  function igMediaHtml(item) {
    if (!isAdminNow() || item.platform !== 'instagram') return '';
    const rec = state.igMediaItems[item.id];
    if (!rec) return '';
    if (rec.type === 'reel') {
      const url = igPublicUrl(rec.video);
      const mb = rec.bytes ? (rec.bytes / 1000000).toFixed(1) : '?';
      return `<div class="ma-ig-archive">
        <div class="ma-ig-label">🎞️ Reels 高清版 · H.264 1080 · ${esc(mb)}MB</div>
        <video class="ma-ig-video" controls playsinline preload="metadata" poster="${esc(coverSrc(item.cover))}" src="${esc(url)}"></video>
        <div class="ma-detail-actions ma-ig-actions">
          <button type="button" class="ma-action" onclick="window.saveIgHighQuality('${esc(item.id)}')">⬇️ 保存高清版</button>
        </div>
      </div>`;
    }
    const slides = Array.isArray(rec.slides) ? rec.slides : [];
    if (!slides.length) return '';
    return `<div class="ma-ig-archive">
      <div class="ma-ig-label">🖼️ 原图存档 · ${slides.length} 张（展示版轻量加载，点开看原图）</div>
      <div class="ma-ig-grid">${slides.map(s => `<div class="ma-ig-slide">
        <img src="${esc(igPublicUrl(s.display))}" alt="${esc(item.desc.slice(0, 20))} 第${s.index}张" loading="lazy" decoding="async" onclick="window.openIgOriginal('${esc(item.id)}',${s.index})" title="点开看原图" />
        <div class="ma-ig-slide-actions">
          <button type="button" class="ma-ig-mini" onclick="window.openIgOriginal('${esc(item.id)}',${s.index})">看原图</button>
          <button type="button" class="ma-ig-mini" onclick="window.saveIgOriginal('${esc(item.id)}',${s.index})">保存</button>
        </div>
      </div>`).join('')}</div>
    </div>`;
  }
  async function downloadIgFile(key, filename) {
    if (isLocalPreview()) {
      window.open(igPublicUrl(key), '_blank', 'noopener');
      return;
    }
    const headers = (typeof getAdminRequestHeaders === 'function') ? getAdminRequestHeaders() : {};
    try {
      const res = await fetch('/api/ig-file?key=' + encodeURIComponent(key) + '&download=1', { headers, cache: 'no-store' });
      if (!res.ok) {
        let msg = '下载失败，请重试';
        try { const j = await res.json(); if (j && j.error) msg = j.error; } catch (e) { /* ignore */ }
        if (res.status === 401 || res.status === 403) msg = '仅管理员可下载（试用中）';
        if (typeof showToast === 'function') showToast(msg);
        return;
      }
      const blob = await res.blob();
      const a = document.createElement('a');
      const u = URL.createObjectURL(blob);
      a.href = u; a.download = filename || 'onerland-ig';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(u), 30000);
    } catch (e) {
      if (typeof showToast === 'function') showToast('下载失败，请检查网络后重试');
    }
  }
  function igSlideOf(id, idx) {
    const rec = state.igMediaItems[String(id)];
    if (!rec || !Array.isArray(rec.slides)) return null;
    return rec.slides.find(s => Number(s.index) === Number(idx)) || null;
  }
  window.openIgOriginal = function (id, idx) {
    if (!igAdminGuard()) return;
    const s = igSlideOf(id, idx);
    if (!s || !s.original) return;
    window.open(igPublicUrl(s.original), '_blank', 'noopener');
  };
  window.saveIgOriginal = function (id, idx) {
    if (!igAdminGuard()) return;
    const s = igSlideOf(id, idx);
    if (!s || !s.original) return;
    const ext = String(s.original).split('.').pop() || 'jpg';
    downloadIgFile(s.original, `${id}_${String(s.index).padStart(2, '0')}.${ext}`);
  };
  window.saveIgHighQuality = function (id) {
    if (!igAdminGuard()) return;
    const rec = state.igMediaItems[String(id)];
    if (!rec || !rec.video) return;
    downloadIgFile(rec.video, `${id}_reel_HD.mp4`);
  };
  function liveFeedUrls() {
    const urls = [];
    try {
      if (typeof OnerSupabaseConfig !== 'undefined' && typeof OnerSupabaseConfig.getUrl === 'function') {
        const base = String(OnerSupabaseConfig.getUrl() || '').replace(/\/$/, '');
        if (base) urls.push(`${base}${LIVE_BUCKET_PATH}?t=${Date.now()}`);
      }
    } catch (e) { /* ignore */ }
    urls.push(`${LIVE_FEED_URL}${LIVE_FEED_URL.includes('?') ? '&' : '?'}t=${Date.now()}`);
    return urls;
  }
  function applyLiveConfirmedToItems() {
    if (!Array.isArray(state.items)) state.items = [];
    const seenId = new Set(state.items.map(it => String(it.id)));
    const seenUrl = new Set(state.items.map(it => it.url).filter(Boolean));
    const extra = [];
    const candidates = [].concat(state.liveFeed.confirmed || [], readLocalConfirmed());
    candidates.forEach(raw => {
      const it = normalizeItem(raw);
      if (!it) return;
      if (seenId.has(it.id) || (it.url && seenUrl.has(it.url))) return;
      extra.push(it);
      seenId.add(it.id);
      if (it.url) seenUrl.add(it.url);
    });
    if (extra.length) state.items = extra.concat(state.items);
  }
  function mergeFeedState(feed) {
    const localDismissed = readLocalDismissedSet();
    const pending = (Array.isArray(feed && feed.pending) ? feed.pending : [])
      .filter(x => x && x.id && !localDismissed.has(String(x.id)));
    const confirmed = Array.isArray(feed && feed.confirmed) ? feed.confirmed.filter(x => x && x.id) : [];
    state.liveFeed = { pending, confirmed, dismissed: Array.isArray(feed && feed.dismissed) ? feed.dismissed : [] };
  }
  function loadLiveFeed(force) {
    if (state.liveLoading) return Promise.resolve();
    if (state.liveLoaded && !force) return Promise.resolve();
    state.liveLoading = true;
    const urls = liveFeedUrls();
    const tryUrl = idx => {
      if (idx >= urls.length) {
        state.liveLoading = false;
        state.liveLoaded = true;
        applyLiveConfirmedToItems();
        render();
        return;
      }
      fetch(urls[idx], { cache: 'no-store' })
        .then(res => {
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          return res.json();
        })
        .then(data => {
          mergeFeedState(data || {});
          // 同时合并本地预览确认项
          const localConfirmed = readLocalConfirmed();
          if (localConfirmed.length) {
            const ids = new Set(state.liveFeed.confirmed.map(x => String(x.id)));
            localConfirmed.forEach(x => { if (x && x.id && !ids.has(String(x.id))) { state.liveFeed.confirmed.push(x); ids.add(String(x.id)); } });
          }
          state.liveLoading = false;
          state.liveLoaded = true;
          applyLiveConfirmedToItems();
          render();
        })
        .catch(() => tryUrl(idx + 1));
    };
    tryUrl(0);
    return Promise.resolve();
  }

  function findLiveItem(id) {
    const key = String(id || '');
    return (state.liveFeed.pending || []).find(x => String(x.id) === key) || null;
  }
  window.openLiveMediaItem = function (id) {
    const item = findLiveItem(id);
    if (item && item.url) window.open(item.url, '_blank', 'noopener');
  };
  window.reloadLiveFeed = function () { state.liveLoaded = false; loadLiveFeed(true); };
  function removePendingLive(id) {
    const key = String(id);
    state.liveFeed.pending = (state.liveFeed.pending || []).filter(x => String(x.id) !== key);
  }
  function confirmLiveLocal(id) {
    const item = findLiveItem(id);
    if (!item) return;
    removePendingLive(id);
    const confirmed = readLocalConfirmed();
    if (!confirmed.some(x => x && String(x.id) === String(id))) {
      confirmed.unshift({ ...item, confirmed_at: new Date().toISOString() });
      writeLocalArray(LIVE_CONFIRMED_KEY, confirmed);
    }
    state.liveFeed.confirmed = (state.liveFeed.confirmed || []).filter(x => String(x.id) !== String(id));
    state.liveFeed.confirmed.unshift({ ...item, confirmed_at: new Date().toISOString() });
    applyLiveConfirmedToItems();
    render();
    if (typeof showToast === 'function') showToast('✅ 已确认入库，已出现在封面墙');
  }
  function dismissLiveLocal(id) {
    removePendingLive(id);
    const arr = readLocalArray(LIVE_DISMISSED_KEY).map(String);
    if (!arr.includes(String(id))) arr.push(String(id));
    writeLocalArray(LIVE_DISMISSED_KEY, arr.slice(-200));
    render();
    if (typeof showToast === 'function') showToast('已忽略这条动态');
  }
  window.confirmLiveMedia = function (id) {
    const key = String(id || '');
    const item = findLiveItem(key);
    if (!item) return;
    if (!isAdminNow()) {
      if (typeof showToast === 'function') showToast('请先解锁管理员后再确认入库');
      return;
    }
    if (state.liveBusy) return;
    state.liveBusy = key;
    render();
    const done = feed => {
      state.liveBusy = '';
      if (feed && typeof feed === 'object') {
        mergeFeedState(feed);
        const confirmedItem = (state.liveFeed.confirmed || []).find(x => String(x.id) === key) || { ...item, confirmed_at: new Date().toISOString() };
        if (!state.liveFeed.confirmed.some(x => String(x.id) === key)) state.liveFeed.confirmed.unshift(confirmedItem);
      } else {
        removePendingLive(key);
        if (!state.liveFeed.confirmed.some(x => String(x.id) === key)) state.liveFeed.confirmed.unshift({ ...item, confirmed_at: new Date().toISOString() });
      }
      applyLiveConfirmedToItems();
      render();
      if (typeof showToast === 'function') showToast('✅ 已确认入库，已出现在封面墙');
    };
    if (typeof adminApi === 'function') {
      adminApi('confirmLiveMedia', {}, key)
        .then(data => done(data && data.feed))
        .catch(err => {
          state.liveBusy = '';
          if (isLocalPreview()) { confirmLiveLocal(key); return; }
          render();
          if (typeof showToast === 'function') showToast(`确认失败：${(err && err.message) || err}`);
        });
    } else if (isLocalPreview()) {
      confirmLiveLocal(key);
    } else {
      state.liveBusy = '';
      render();
      if (typeof showToast === 'function') showToast('确认失败：管理接口未加载');
    }
  };
  window.dismissLiveMedia = function (id) {
    const key = String(id || '');
    const item = findLiveItem(key);
    if (!item) return;
    if (!isAdminNow()) {
      if (typeof showToast === 'function') showToast('请先解锁管理员后再操作');
      return;
    }
    if (state.liveBusy) return;
    state.liveBusy = key;
    render();
    const done = feed => {
      state.liveBusy = '';
      if (feed && typeof feed === 'object') mergeFeedState(feed);
      else removePendingLive(key);
      render();
      if (typeof showToast === 'function') showToast('已忽略这条动态');
    };
    if (typeof adminApi === 'function') {
      adminApi('dismissLiveMedia', {}, key)
        .then(data => done(data && data.feed))
        .catch(err => {
          state.liveBusy = '';
          if (isLocalPreview()) { dismissLiveLocal(key); return; }
          render();
          if (typeof showToast === 'function') showToast(`操作失败：${(err && err.message) || err}`);
        });
    } else if (isLocalPreview()) {
      dismissLiveLocal(key);
    } else {
      state.liveBusy = '';
      render();
      if (typeof showToast === 'function') showToast('操作失败：管理接口未加载');
    }
  };

  function liveBarHtml() {
    const allPending = state.liveFeed.pending || [];
    if (!allPending.length) return '';
    const pending = allPending;
    const admin = isAdminNow();
    const expanded = Boolean(state.liveExpanded);
    const hiddenCount = Math.max(0, pending.length - 1);
    const cards = pending.map(item => {
      const platform = PLATFORM_LABEL[item.platform] || item.platform || '动态';
      const member = MEMBER_LABEL[item.member] || item.member || '';
      const rawDesc = String(item.desc || '').replace(/\s+/g, ' ');
      const desc = rawDesc.length > 72 ? rawDesc.slice(0, 72) + '…' : rawDesc;
      const busy = state.liveBusy === String(item.id);
      const ops = admin
        ? `<span class="ma-live-ops">
            <button type="button" class="ma-live-confirm" ${busy ? 'disabled' : ''} onclick="event.stopPropagation(); window.confirmLiveMedia('${esc(item.id)}')">${busy ? '处理中…' : '✓ 入库'}</button>
            <button type="button" class="ma-live-dismiss" ${busy ? 'disabled' : ''} onclick="event.stopPropagation(); window.dismissLiveMedia('${esc(item.id)}')" aria-label="忽略这条动态">✕</button>
          </span>`
        : '<span class="ma-live-new">新动态</span>';
      return `<div class="ma-live-item" data-live-id="${esc(item.id)}">
        <button type="button" class="ma-live-main" onclick="window.openLiveMediaItem('${esc(item.id)}')" title="打开原帖">
          <span class="ma-live-plat ma-live-plat-${esc(item.platform || '')}">${esc(platform)}</span>
          <span class="ma-live-text">${member ? `<b>${esc(member)}</b>` : ''}${esc(desc)}</span>
          <span class="ma-live-date">${esc(item.date || '')}</span>
        </button>
        ${ops}
      </div>`;
    }).join('');
    const toggle = pending.length > 1
      ? `<button type="button" class="ma-live-toggle" onclick="window.toggleLiveFeedExpand()">${expanded ? '收起 ▴' : `展开其余 ${hiddenCount} 条 ▾`}</button>`
      : '';
    const body = pending.length
      ? `<div class="ma-live-scroll${expanded ? ' is-expanded' : ' is-collapsed'}">${cards}</div>${toggle}`
      : '<div class="ma-live-empty">该成员暂无新动态</div>';
    return `<div class="ma-live-bar" role="region" aria-label="实时动态">
      <div class="ma-live-head">
        <strong class="ma-live-title"><span class="ma-live-dot"></span>⚡ 实时动态</strong>
        <span class="ma-live-sub">${pending.length} 条新动态${admin ? ' · 确认后进封面墙' : ''}</span>
      </div>
      ${body}
    </div>`;
  }
  window.toggleLiveFeedExpand = function () {
    state.liveExpanded = !state.liveExpanded;
    render();
  };

  // 视图模式：网格（默认）/ 小手机；只切换展示层，不影响网格筛选与结果逻辑
  function readView() {
    try {
      const v = localStorage.getItem('ma_view_mode');
      return v === 'phone' ? 'phone' : 'grid';
    } catch (e) { return 'grid'; }
  }
  window.setMediaArchiveView = function (mode) {
    const next = mode === 'phone' ? 'phone' : 'grid';
    state.view = next;
    try { localStorage.setItem('ma_view_mode', next); } catch (e) { /* 忽略 */ }
    render();
  };
  window.toggleMediaArchiveRecent3 = function () {
    state.recent3 = !state.recent3;
    render();
  };

  // 封面候选地址：R2 自定义域 ↔ 仓库 assets/covers/，前端加载失败依次兜底
  function coverCandidates(cover) {
    const raw = String(cover || '').trim();
    if (!raw) return [];
    const base = raw.split('/').pop();
    const out = [];
    const push = url => { if (url && out.indexOf(url) < 0) out.push(url); };
    if (/^https?:\/\//i.test(raw)) { push(raw); return out; }
    if (/^\/\//.test(raw)) { push('https:' + raw); return out; }
    if (raw.startsWith('assets/') || raw.startsWith('./') || raw.startsWith('../') || raw.startsWith('/')) {
      push(raw);
      push(MEDIA_R2_BASE + base);
    } else {
      push(MEDIA_R2_BASE + raw);
      push('/assets/covers/' + base);
    }
    return out;
  }

  function monthKey(date) {
    const m = String(date || '').match(/^(\d{4})-(\d{2})/);
    return m ? `${m[1]}年${m[2]}月` : '日期未知';
  }

  function tagCounts(items) {
    const map = new Map();
    items.forEach(item => {
      new Set(item.tags).forEach(tag => map.set(tag, (map.get(tag) || 0) + 1));
    });
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }

  function yearsOf(items) {
    const set = new Set();
    items.forEach(item => {
      const m = String(item.date || '').match(/^(\d{4})-/);
      if (m) set.add(m[1]);
    });
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }

  function resetMonths() {
    state.monthsLimit = MONTH_BATCH;
    state.dayLimit = 3;
    state.expandedMonths = new Set();
    state.collapsedMonths = new Set();
  }

  function baseFiltered() {
    const q = state.query.trim().toLowerCase();
    return state.items.filter(item => {
      if (state.member !== 'all'
        && item.member !== state.member
        && !(Array.isArray(item.members) && item.members.includes(state.member))) return false;
      if (state.platform !== 'all' && item.platform !== state.platform) return false;
      if (state.year !== 'all' && !String(item.date).startsWith(`${state.year}-`)) return false;
      if (q) {
        const haystack = [item.desc, item.date, item.source, item.tags.join(' ')].join(' ').toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }

  function filteredItems() {
    let rows = baseFiltered();
    if (state.tags.size) {
      rows = rows.filter(item => Array.from(state.tags).every(tag => item.tags.includes(tag)));
    }
    return rows.sort((a, b) => String(b.date).localeCompare(String(a.date)));
  }

  function chipRow(list, current, onAttr, attrName) {
    return list.map(([key, label]) => `<button type="button" class="ma-chip${current === key ? ' is-active' : ''}" ${attrName}="${key}" onclick="${onAttr}('${key}')">${label}</button>`).join('');
  }

  function basketCount() { return basket.size; }

  // ================= 🕰️ 微博考古直达 =================
  const WB_ACCOUNTS = [
    ['oner', 'ONER 官博', '6524267181'],
    ['qy', '坤音娱乐', '6062604272'],
    ['yue', '岳岳', '6392771552'],
    ['yang', '木子洋', '6400910760'],
    ['ling', '灵超', '6400910962']
  ];

  function weiboUrl() {
    const row = WB_ACCOUNTS.find(([key]) => key === state.wbAccount) || WB_ACCOUNTS[0];
    const kw = state.wbKeyword.trim();
    return kw
      ? `https://weibo.com/u/${row[2]}?is_search=1&visible=0&is_all=1&key_word=${encodeURIComponent(kw)}`
      : `https://weibo.com/u/${row[2]}`;
  }

  function weiboPanelHtml() {
    const accOpts = WB_ACCOUNTS.map(([k, label]) =>
      `<option value="${k}"${state.wbAccount === k ? ' selected' : ''}>${label}</option>`
    ).join('');
    return `<details class="ma-wb"${state.wbOpen ? ' open' : ''} ontoggle="window.setWeiboOpen(this.open)">
      <summary>🕰️ 微博考古直达</summary>
      <div class="ma-wb-body">
        <div class="ma-wb-row">
          <select class="ma-wb-select" onchange="window.setWeiboField('account', this.value)">${accOpts}</select>
          <input class="ma-search ma-wb-search" type="search" value="${esc(state.wbKeyword)}" placeholder="关键词（可空），如：生日、舞台、机场" oninput="window.setWeiboKeyword(this.value)" />
        </div>
        <div class="ma-wb-actions">
          <button type="button" class="ma-action" onclick="window.openWeiboProfile()">🔎 直达主页检索</button>
          <button type="button" class="ma-action" onclick="window.copyWeiboQuery()">📋 复制关键词</button>
        </div>
        <div class="ma-wb-preview">* 直达后是微博个人主页，时间范围请在页面内「高级搜索」里选，链接无法预设月份。</div>
      </div>
    </details>`;
  }

  // 实时动态折叠：手机只露 1 条；桌面按当前栏宽放满一行，其余折叠，展开后换行铺开
  function applyLiveFold() {
    const bar = document.querySelector('.ma-live-bar');
    if (!bar) return;
    const scroll = bar.querySelector('.ma-live-scroll');
    if (!scroll) return;
    const toggle = bar.querySelector('.ma-live-toggle');
    const items = Array.from(scroll.querySelectorAll('.ma-live-item'));
    if (!items.length) return;
    const expanded = Boolean(state.liveExpanded);
    let fit = items.length;
    if (window.matchMedia('(max-width: 640px)').matches) {
      fit = 1;
    } else {
      const gap = 8;
      const minCard = 260;
      const cw = scroll.clientWidth || bar.clientWidth || 0;
      if (cw > 0) fit = Math.max(1, Math.floor((cw + gap) / (minCard + gap)));
    }
    fit = Math.min(fit, items.length);
    const show = expanded ? items.length : fit;
    items.forEach((el, i) => el.classList.toggle('is-fold-hidden', i >= show));
    if (toggle) {
      const rest = items.length - fit;
      if (rest <= 0) {
        toggle.style.display = 'none';
      } else {
        toggle.style.display = '';
        toggle.textContent = expanded ? '收起 ▴' : `展开其余 ${rest} 条 ▾`;
      }
    }
  }
  let liveFoldTimer = null;
  window.addEventListener('resize', () => {
    clearTimeout(liveFoldTimer);
    liveFoldTimer = setTimeout(applyLiveFold, 120);
  });

  function render() {
    const host = document.getElementById('media-archive-root');
    if (!host) return;
    watchVisibility();
    if (!state.liveLoaded && !state.liveLoading) loadLiveFeed();
    if (!state.loaded && !state.loading && !state.error) { loadData(); return; }
    if (state.loading && !state.loaded) {
      host.innerHTML = `<div class="ma-panel ma-empty">⏳ 正在整理封面墙…</div>`;
      return;
    }
    if (state.error && !state.loaded) {
      if (state.errorCode === 'OFFLINE') {
        host.innerHTML = `<div class="ma-panel ma-empty">📡 没连上网络，检查连接后重新连接。<br><button type="button" class="ma-chip" onclick="window.reloadMediaArchive()">重新连接</button></div>`;
      } else {
        host.innerHTML = `<div class="ma-panel ma-empty">⚠️ 封面索引暂时没加载出来（${esc(state.error)}）。<button type="button" class="ma-chip" onclick="window.reloadMediaArchive()">重试</button></div>`;
      }
      return;
    }
    const tags = tagCounts(baseFiltered());
    const phone = state.view === 'phone';
    host.innerHTML = `<div class="ma-panel${phone ? ' is-phone' : ''}">
      <div class="ma-head">
        <div>
          <h3 class="ma-title">🖼️ 物料动态墙</h3>
          <p class="ma-sub">按账号、平台与画面标签检索历史物料封面 · 共 ${state.items.length} 条 · 点卡片看详情</p>
        </div>
        <div class="ma-head-actions">
          <button type="button" class="ma-basket-btn ma-refresh-btn" onclick="window.onerlandRefresh ? window.onerlandRefresh() : location.reload()">🔄 刷新</button>
          <button type="button" class="ma-basket-btn ma-music-btn" onclick="window.openMusicArchive()">🎵 音乐档案</button>
          <button type="button" class="ma-basket-btn" id="ma-basket-toggle" onclick="window.openMediaArchiveBasket()">🧺 备选篮 (${basketCount()})</button>
        </div>
      </div>
      ${liveBarHtml()}
      <div class="ma-view-row">
        <div class="nav-segment mp-view-segment" data-seg-thumb>
          <button type="button" class="nav-pill${state.view === 'grid' ? ' nav-pill-active' : ''}" onclick="window.setMediaArchiveView('grid')">网格视图</button>
          <button type="button" class="nav-pill${phone ? ' nav-pill-active' : ''}" onclick="window.setMediaArchiveView('phone')">小手机视图</button>
        </div>
      </div>
      <div class="ma-filter-row">
        <span class="ma-filter-label">账号</span>
        ${chipRow(MEMBERS, state.member, 'window.setMediaArchiveMember', 'data-ma-member')}
      </div>
      <div class="ma-filter-row">
        <span class="ma-filter-label">平台</span>
        ${chipRow(PLATFORMS, state.platform, 'window.setMediaArchivePlatform', 'data-ma-platform')}
      </div>
      <div class="ma-filter-row ma-year-row">
        <span class="ma-filter-label">年份</span>
        <div class="ma-year-scroll">${chipRow([['all', '全部'], ...yearsOf(state.items).map(y => [y, y])], state.year, 'window.setMediaArchiveYear', 'data-ma-year')}</div>
      </div>
      <div class="ma-search-row">
        <input id="ma-search" type="search" class="ma-search" value="${esc(state.query)}" placeholder="搜原视频文案 / 日期 / 标签，如：红毯、西装、2024-01" oninput="window.handleMediaArchiveSearch(this.value)" />
        <button type="button" class="ma-chip ma-clear" onclick="window.clearMediaArchiveFilter()">清空筛选</button>
      </div>
      ${weiboPanelHtml()}
      <div id="ma-results">${resultsHtml(tags, filteredItems())}</div>
      <div id="mp-host"></div>
    </div>`;
    applyLiveFold();
    if (phone && window.MiniPhone) {
      const mpHost = host.querySelector('#mp-host');
      if (mpHost) window.MiniPhone.mount(mpHost);
    }
  }

  /** 标签栏：默认单行 Top12 + 全部标签展开；已选标签自动置顶 */
  function tagBarHtml(allTags) {
    const ordered = [
      ...allTags.filter(([tag]) => state.tags.has(tag)),
      ...allTags.filter(([tag]) => !state.tags.has(tag))
    ];
    const visible = state.tagsExpanded ? ordered : ordered.slice(0, TAG_TOP);
    const chips = visible.length
      ? visible.map(([tag, count]) => `<button type="button" class="ma-tag${state.tags.has(tag) ? ' is-active' : ''}" onclick="window.toggleMediaArchiveTag('${esc(tag)}')">${esc(tag)}<i>${count}</i></button>`).join('')
      : '<span class="ma-hint">当前筛选下还没有可选的标签</span>';
    const moreBtn = allTags.length > TAG_TOP || state.tagsExpanded
      ? `<button type="button" class="ma-tag ma-tag-more" onclick="window.toggleMediaArchiveTagsExpand()">${state.tagsExpanded ? '收起 ▴' : '全部标签 ▾'}</button>` : '';
    return `<div class="ma-tagbar${state.tagsExpanded ? ' is-expanded' : ''}">${state.tagsExpanded ? moreBtn : ''}${chips}${state.tagsExpanded ? '' : moreBtn}</div>`;
  }

  function dayResultsHtml(rows, allTags) {
    const hasQuery = Boolean((state.query || '').trim());
    const hasFilter = hasQuery || state.member !== 'all' || state.platform !== 'all' || state.year !== 'all' || state.tags.size > 0;
    const days = [];
    const map = new Map();
    rows.forEach(item => {
      const key = item.date || '日期未知';
      if (!map.has(key)) { const g = { key, items: [] }; map.set(key, g); days.push(g); }
      map.get(key).items.push(item);
    });
    const shown = days.slice(0, state.dayLimit);
    const rest = days.length - shown.length;
    const empty = hasFilter
      ? '没有符合条件的物料，换个筛选试试。'
      : '还没有物料，稍后刷新看看。';
    const body = shown.length ? shown.map(group => `<div class="ma-group ma-day-group">
        <div class="ma-group-head ma-day-head"><strong>📅 ${esc(group.key)}</strong><span>${group.items.length} 条</span></div>
        <div class="ma-grid">${group.items.map(cardHtml).join('')}</div>
      </div>`).join('') : `<div class="ma-empty">${empty}</div>`;
    return `${tagBarHtml(allTags)}
      <p class="ma-note">按发布日期整理，最近三天优先；每条都标了成员和来源平台，点封面看原帖。</p>
      <div class="ma-count">共 ${rows.length} 条 · 已显示 ${shown.length}/${days.length} 天${state.tags.size ? ` · 已选标签 ${Array.from(state.tags).map(t => esc(t)).join(' + ')}` : ''}</div>
      ${body}
      ${rest > 0 ? `<div class="ma-load-more"><button type="button" class="ma-chip" onclick="window.loadMoreMediaArchiveDays()">再看 ${Math.min(3, rest)} 天（剩余 ${rest} 天）</button></div>` : ''}`;
  }

  function recentResultsHtml(rows, allTags) {
    const sorted = rows.slice().sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
    const dates = Array.from(new Set(sorted.map(item => item.date || '日期未知'))).slice(0, 3);
    const keep = new Set(dates);
    const shownRows = sorted.filter(item => keep.has(item.date || '日期未知'));
    const body = dates.length ? dates.map(date => {
      const list = shownRows.filter(item => (item.date || '日期未知') === date);
      return `<div class="ma-group ma-day-group">
        <div class="ma-group-head ma-day-head"><strong>📅 ${esc(date)}</strong><span>${list.length} 条</span></div>
        <div class="ma-grid">${list.map(cardHtml).join('')}</div>
      </div>`;
    }).join('') : '<div class="ma-empty">最近三天还没有物料，稍后刷新看看。</div>';
    const selected = state.tags.size ? ` · 已选标签 ${Array.from(state.tags).map(t => esc(t)).join(' + ')}` : '';
    return `${tagBarHtml(allTags)}
      <p class="ma-note">🕒 近三天动态：只看最近三个有物料的日期，按天整理；每条都标了成员和来源平台，点封面看原帖。</p>
      <div class="ma-count">近三天动态 ${shownRows.length} 条 · ${dates.length} 天${selected}</div>
      ${body}`;
  }

  function resultsHtml(allTags, rows) {
    if (state.recent3) return recentResultsHtml(rows, allTags);
    const hasQuery = Boolean((state.query || '').trim());
    const hasOtherFilter = state.member !== 'all' || state.platform !== 'all' || state.year !== 'all' || state.tags.size > 0;
    const hasFilter = hasQuery || hasOtherFilter;
    const clearLabel = hasQuery ? '清除搜索和筛选' : '清除全部筛选';
    const emptyHtml = hasFilter
      ? `<div class="ma-empty">没找到符合条件的物料，换个标签或关键词试试。<br><button type="button" class="ma-chip" onclick="window.clearMediaArchiveFilter()">${clearLabel}</button></div>`
      : (state.items.length === 0
        ? '<div class="ma-empty">还没有物料，稍后刷新或重新连接试试。<br><button type="button" class="ma-chip" onclick="window.reloadMediaArchive()">刷新</button></div>'
        : '<div class="ma-empty">没找到符合条件的物料，换个标签或关键词试试。</div>');
    const groups = [];
    const groupMap = new Map();
    rows.forEach(item => {
      const key = monthKey(item.date);
      if (!groupMap.has(key)) {
        const group = { key, items: [] };
        groupMap.set(key, group);
        groups.push(group);
      }
      groupMap.get(key).items.push(item);
    });
    const shown = groups.slice(0, state.monthsLimit);
    const remainMonths = groups.length - shown.length;
    const perMonth = window.innerWidth < 768 ? 6 : 12;
    const selected = state.tags.size ? ` · 已选标签 ${Array.from(state.tags).map(t => esc(t)).join(' + ')}` : '';
    const body = shown.length ? shown.map(group => {
      const collapsed = state.collapsedMonths.has(group.key);
      const expanded = state.expandedMonths.has(group.key);
      const clipped = !expanded && group.items.length > perMonth;
      const list = clipped ? group.items.slice(0, perMonth) : group.items;
      const rest = group.items.length - list.length;
      return `<div class="ma-group${collapsed ? ' is-collapsed' : ''}">
        <div class="ma-group-head" role="button" tabindex="0" onclick="window.toggleMediaArchiveMonth('${esc(group.key)}')">
          <strong>${esc(group.key)}</strong><span>${group.items.length} 条</span>
          <i class="ma-group-arrow">▾</i>
        </div>
        ${collapsed ? '' : `<div class="ma-grid">${list.map(cardHtml).join('')}</div>`}
        ${(!collapsed && (rest > 0 || expanded)) ? `<div class="ma-month-more"><button type="button" class="ma-chip" onclick="window.toggleMediaArchiveMonthMore('${esc(group.key)}')">${expanded ? '收起本月' : `展开本月剩余 ${rest} 条`}</button></div>` : ''}
      </div>`;
    }).join('') : emptyHtml;
    return `${tagBarHtml(allTags)}
      <p class="ma-note">* 画面标签均在本地离线环境识别提取，原图不上传第三方平台，亦不用于任何 AI 训练，偶有偏差敬请谅解</p>
      <div class="ma-count">筛选结果 ${rows.length} 条 · 已显示 ${shown.length}/${groups.length} 个月${selected}</div>
      ${body}
      ${remainMonths > 0 ? `<div class="ma-load-more"><button type="button" class="ma-chip" onclick="window.loadMoreMediaArchiveMonths()">加载更早月份（剩余 ${remainMonths} 个月）</button></div>` : ''}`;
  }

  /** 关键词输入、备选篮增删只刷新结果区，避免输入框被重建打断中文输入法 */
  function updateResults() {
    const box = document.getElementById('ma-results');
    if (!box) { render(); return; }
    const paint = () => { box.innerHTML = resultsHtml(tagCounts(baseFiltered()), filteredItems()); };
    if (typeof window.flipApply === 'function') window.flipApply(box, paint, '.ma-card[data-mid]');
    else paint();
  }

  function cardHtml(item) {
    const inBasket = basket.has(item.id);
    const platform = PLATFORM_LABEL[item.platform] || item.platform;
    return `<div class="ma-card" role="button" tabindex="0" data-mid="${esc(item.id)}" onclick="window.openMediaArchiveDetail('${esc(item.id)}', this)">
      <div class="ma-cover">
        ${item.cover ? `<img src="${esc(coverSrc(item.cover))}" alt="${esc(item.desc.slice(0, 40))}" loading="lazy" decoding="async" onerror="this.classList.add('is-broken')" />` : '<span class="ma-cover-ph">封面待补</span>'}
        ${platform ? `<button type="button" class="ma-plat" title="只看${esc(platform)}" onclick="event.stopPropagation(); window.filterMediaArchiveBy('platform','${esc(item.platform)}')">${esc(platform)}</button>` : ''}
        <button type="button" class="ma-plus${inBasket ? ' is-on' : ''}" title="${inBasket ? '移出备选篮' : '加入备选篮'}" onclick="event.stopPropagation(); window.toggleMediaArchiveBasket('${esc(item.id)}')">${inBasket ? '✓' : '+'}</button>
        <div class="ma-cover-foot">
          <span class="ma-member-line">${esc(MEMBER_LABEL[item.member] || item.member || '未标成员')}${item.members && item.members.length > 1 ? ' · 多人' : ''}</span>
          <span class="ma-date">${esc(item.date)}${platform ? ' · ' + esc(platform) : ''}</span>
          <span class="ma-desc">${esc(item.desc)}</span>
        </div>
      </div>
    </div>`;
  }

  function ensureDetailModal() {
    let box = document.getElementById('ma-detail-modal');
    if (box) return box;
    box = document.createElement('div');
    box.id = 'ma-detail-modal';
    box.className = 'ma-modal hidden';
    box.addEventListener('click', event => { if (event.target === box) closeDetail(); });
    document.body.appendChild(box);
    return box;
  }

  function findItem(id) { return state.items.find(item => item.id === String(id)) || null; }

  function openDetail(id, fromEl) {
    const item = findItem(id);
    if (!item) return;
    detailId = item.id;
    if (item.platform === 'instagram' && isAdminNow() && !state.igMediaLoaded) {
      ensureIgMedia().then(() => { if (detailId === item.id) openDetail(item.id); });
    }
    const box = ensureDetailModal();
    const inBasket = basket.has(item.id);
    const platform = PLATFORM_LABEL[item.platform] || item.platform || '物料';
    const tags = item.tags.map(tag => `<button type="button" class="ma-tag is-active" onclick="window.filterByMediaArchiveTag('${esc(tag)}')">${esc(tag)}</button>`).join('');
    const xhsSearch = item.platform === 'xiaohongshu'
      ? `<button type="button" class="ma-action" onclick="window.copyMediaArchiveTitle()">📋 复制标题去小红书搜</button>` : '';
    box.innerHTML = `<div class="ma-modal-panel" role="dialog" aria-modal="true" aria-label="物料详情">
      <div class="ma-modal-head">
        <strong class="ma-modal-title">
          <button type="button" class="ma-modal-filter" title="只看该平台" onclick="window.filterMediaArchiveBy('platform','${esc(item.platform)}')">${esc(platform)}</button>
          ${item.member ? `<span class="ma-modal-title-sep">·</span><button type="button" class="ma-modal-filter" title="只看该账号" onclick="window.filterMediaArchiveBy('member','${esc(item.member)}')">${esc(MEMBER_LABEL[item.member] || item.member || '')}</button>` : ''}
        </strong>
        <button type="button" class="ma-modal-close" onclick="window.closeMediaArchiveDetail()" aria-label="关闭">✕</button>
      </div>
      <div class="ma-detail-body">
        ${igMediaHtml(item) || `<div class="ma-detail-cover">${item.cover ? `<img src="${esc(coverSrc(item.cover))}" alt="${esc(item.desc.slice(0, 40))}" loading="lazy" decoding="async" onerror="this.classList.add('is-broken')" />` : '<span class="ma-cover-ph">封面待补</span>'}</div>`}
        <div class="ma-detail-meta">📅 ${esc(item.date)} · 👤 ${esc(MEMBER_LABEL[item.member] || item.member || '')} · ${esc(platform)}</div>
        ${item.source ? `<div class="ma-detail-meta ma-detail-source">📮 发布账号：${esc(item.source)}</div>` : ''}
        <p class="ma-detail-desc">${esc(item.desc)}</p>
        ${item.tags.length ? `<div class="ma-detail-tags">${tags}</div>` : ''}
        ${musicCapsuleHtml(item)}
        <div class="ma-detail-actions">
          <button type="button" class="ma-action${inBasket ? ' is-on' : ''}" onclick="window.toggleMediaArchiveBasket('${esc(item.id)}'); window.renderMediaArchiveDetail('${esc(item.id)}')">${inBasket ? '✓ 移出备选篮' : '🧺 加入备选篮'}</button>
          <button type="button" class="ma-action" onclick="window.openMediaArchiveLink('${esc(item.id)}')">${linkLabel(item.platform)}</button>
          ${xhsSearch}
        </div>
      </div>
    </div>`;
    box.classList.remove('hidden');
    document.body.classList.add('travel-modal-open');
    return box;
  }

  // 共享元素转场：封面从网格位置放大到详情位置（View Transitions，不支持则直接打开）
  function openDetailWithTransition(id, fromEl) {
    const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const cardImg = fromEl && fromEl.querySelector ? fromEl.querySelector('.ma-cover img') : null;
    if (reduceMotion || !cardImg || typeof document.startViewTransition !== 'function') {
      openDetail(id, fromEl);
      return;
    }
    cardImg.style.viewTransitionName = 'ma-cover';
    const transition = document.startViewTransition(() => {
      const box = openDetail(id, fromEl);
      const hero = box && box.querySelector('.ma-detail-cover img');
      if (hero) hero.style.viewTransitionName = 'ma-cover';
    });
    const reset = () => {
      cardImg.style.viewTransitionName = '';
      const hero = document.querySelector('#ma-detail-modal .ma-detail-cover img');
      if (hero) hero.style.viewTransitionName = '';
    };
    transition.finished.then(reset).catch(reset);
  }

  function musicCapsuleHtml(item) {
    if (typeof window.matchMusicForItem !== 'function' || typeof window.preloadMusicArchive !== 'function') return '';
    window.preloadMusicArchive();
    const hits = window.matchMusicForItem(item) || [];
    if (!hits.length) return '';
    const pills = hits.map(song => `<button type="button" class="ma-music-pill" onclick="window.openMediaArchiveDetail('${esc(item.id)}'); window.openMusicArchive('${esc(song.id)}')">🎵 ${esc(song.title)}</button>`).join('');
    return `<div class="ma-music-link"><span>音乐档案</span>${pills}</div>`;
  }

  function linkLabel(platform) {
    if (platform === 'douyin') return '▶️ 去抖音看原片';
    if (platform === 'tiktok') return '🎵 去 TikTok 看原片';
    if (platform === 'youtube') return '▶️ 去 YouTube 看原片';
    if (platform === 'instagram') return '📸 去 Instagram 看原帖';
    if (platform === 'xiaohongshu') return '📕 打开小红书原帖';
    return '🔗 打开原链接';
  }

  function closeDetail() {
    const box = document.getElementById('ma-detail-modal');
    if (box) box.classList.add('hidden');
    document.body.classList.remove('travel-modal-open');
    detailId = '';
  }

  function openLink(id) {
    const item = findItem(id);
    if (!item || !item.url) return;
    window.open(item.url, '_blank', 'noopener');
  }

  function copyText(text) {
    const value = String(text || '');
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(value).then(() => true).catch(() => fallbackCopy(value));
    }
    return Promise.resolve(fallbackCopy(value));
  }

  function fallbackCopy(value) {
    try {
      const ta = document.createElement('textarea');
      ta.value = value;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch (e) { return false; }
  }

  function copyTitle() {
    const item = findItem(detailId);
    if (!item) return;
    const title = item.desc.split('\n')[0].slice(0, 60);
    copyText(title).then(ok => {
      if (typeof showToast === 'function') showToast(ok ? '✅ 标题已复制，去小红书粘贴搜索' : '⚠️ 复制失败，请手动选择标题');
    });
  }

  function openBasket() {
    const box = ensureBasketModal();
    const items = Array.from(basket).map(findItem).filter(Boolean);
    box.innerHTML = `<div class="ma-modal-panel" role="dialog" aria-modal="true" aria-label="剪辑备选篮">
      <div class="ma-modal-head">
        <strong>🧺 剪辑备选篮 (${items.length})</strong>
        <button type="button" class="ma-modal-close" onclick="window.closeMediaArchiveBasket()" aria-label="关闭">✕</button>
      </div>
      <div class="ma-basket-body">
        ${items.length ? items.map(item => `<div class="ma-basket-item">
          <div class="ma-basket-main">
            <strong>${esc(item.date)} · ${esc(MEMBER_LABEL[item.member] || item.member || '')}</strong>
            <span>${esc(item.desc.slice(0, 56))}${item.desc.length > 56 ? '…' : ''}</span>
          </div>
          <button type="button" class="ma-chip" onclick="window.toggleMediaArchiveBasket('${esc(item.id)}'); window.openMediaArchiveBasket()">移除</button>
        </div>`).join('') : '<div class="ma-empty">备选篮还是空的，点封面右上角的「+」把素材收进来。</div>'}
      </div>
      <div class="ma-basket-actions">
        <button type="button" class="ma-action" onclick="window.copyMediaArchiveBasket()">📋 一键复制素材清单</button>
        <button type="button" class="ma-action" onclick="window.clearMediaArchiveBasket()">🗑️ 清空备选篮</button>
      </div>
    </div>`;
    box.classList.remove('hidden');
    document.body.classList.add('travel-modal-open');
  }

  function ensureBasketModal() {
    let box = document.getElementById('ma-basket-modal');
    if (box) return box;
    box = document.createElement('div');
    box.id = 'ma-basket-modal';
    box.className = 'ma-modal hidden';
    box.addEventListener('click', event => { if (event.target === box) closeBasket(); });
    document.body.appendChild(box);
    return box;
  }

  function closeBasket() {
    const box = document.getElementById('ma-basket-modal');
    if (box) box.classList.add('hidden');
    document.body.classList.remove('travel-modal-open');
  }

  function basketText() {
    return Array.from(basket).map(findItem).filter(Boolean)
      .map(item => {
        const summary = item.desc.replace(/\s+/g, ' ').slice(0, 40);
        return `[${item.date}] ${summary} - ${item.url}`;
      }).join('\n');
  }

  function copyBasket() {
    if (!basket.size) {
      if (typeof showToast === 'function') showToast('备选篮还是空的');
      return;
    }
    copyText(basketText()).then(ok => {
      if (typeof showToast === 'function') showToast(ok ? '✅ 素材清单已复制' : '⚠️ 复制失败，请重试');
    });
  }

  function clearBasket() {
    basket = new Set();
    saveBasket();
    updateResults();
    syncBasketBtn();
    openBasket();
    if (typeof showToast === 'function') showToast('已清空备选篮');
  }

  function toggleBasket(id) {
    const key = String(id || '');
    if (!key) return;
    if (basket.has(key)) basket.delete(key);
    else basket.add(key);
    saveBasket();
    updateResults();
    syncBasketBtn();
    const detail = document.getElementById('ma-detail-modal');
    if (detail && !detail.classList.contains('hidden') && detailId === key) renderDetail(key);
    const basketBox = document.getElementById('ma-basket-modal');
    if (basketBox && !basketBox.classList.contains('hidden')) openBasket();
  }

  function syncBasketBtn() {
    const btn = document.getElementById('ma-basket-toggle');
    if (btn) btn.textContent = `🧺 备选篮 (${basketCount()})`;
  }

  function renderDetail(id) {
    if (detailId === id) openDetail(id);
  }

  // ================= 子切换：物料合集 / 物料动态墙 =================
  // 小手机视图共用：同一份 json、同一套来源过滤
  window.ONER_MEDIA_ARCHIVE = {
    url: DATA_URL,
    items: () => state.items,
    load: () => loadData(),
    coverCandidates,
    escape: esc
  };

  window.setDailySubTab = function (tab) {
    const next = tab === 'archive' ? 'archive' : 'materials';
    document.querySelectorAll('#daily-subtabs [data-daily-subtab]').forEach(btn => {
      btn.classList.toggle('is-active', btn.dataset.dailySubtab === next);
    });
    const materials = document.getElementById('oner-daily-root');
    const archive = document.getElementById('media-archive-root');
    const headerActions = document.getElementById('daily-header-actions');
    if (materials) materials.classList.toggle('hidden', next !== 'materials');
    if (archive) archive.classList.toggle('hidden', next !== 'archive');
    if (headerActions) headerActions.classList.toggle('hidden', next === 'archive');
    if (next === 'archive') {
      if (!state.loaded) loadData();
      else render();
    } else if (typeof renderOnerDaily === 'function') {
      renderOnerDaily();
    }
    updateBackTop();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  window.setMediaArchiveMember = function (key) { state.member = key || 'all'; resetMonths(); render(); };
  window.setMediaArchivePlatform = function (key) { state.platform = key || 'all'; resetMonths(); render(); };
  window.filterMediaArchiveBy = function (kind, key) {
    const k = String(key || '');
    if (!k) return;
    if (kind === 'member') state.member = k;
    else if (kind === 'platform') state.platform = k;
    else return;
    resetMonths();
    closeDetail();
    render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  window.setMediaArchiveYear = function (key) { state.year = key || 'all'; resetMonths(); render(); };
  window.toggleMediaArchiveMonth = function (key) {
    const k = String(key || '');
    if (!k) return;
    if (state.collapsedMonths.has(k)) state.collapsedMonths.delete(k);
    else state.collapsedMonths.add(k);
    updateResults();
  };
  window.toggleMediaArchiveMonthMore = function (key) {
    const k = String(key || '');
    if (!k) return;
    if (state.expandedMonths.has(k)) state.expandedMonths.delete(k);
    else state.expandedMonths.add(k);
    updateResults();
  };
  window.loadMoreMediaArchiveMonths = function () {
    state.monthsLimit += MONTH_BATCH;
    updateResults();
  };
  window.loadMoreMediaArchiveDays = function () {
    state.dayLimit += 3;
    updateResults();
  };

  window.refreshMediaArchiveAdminView = function () {
    const host = document.getElementById('media-archive-root');
    if (!host || host.classList.contains('hidden')) return;
    render();
  };
  window.handleMediaArchiveSearch = function (value) {
    state.query = String(value || '');
    resetMonths();
    updateResults();
  };
  window.toggleMediaArchiveTag = function (tag) {
    const key = String(tag || '');
    if (!key) return;
    if (state.tags.has(key)) state.tags.delete(key);
    else state.tags.add(key);
    resetMonths();
    updateResults();
  };
  window.toggleMediaArchiveTagsExpand = function () {
    state.tagsExpanded = !state.tagsExpanded;
    updateResults();
  };
  window.filterByMediaArchiveTag = function (tag) {
    const key = String(tag || '');
    if (key) state.tags.add(key);
    closeDetail();
    render();
  };
  window.clearMediaArchiveFilter = function () {
    state.member = 'all';
    state.platform = 'all';
    state.year = 'all';
    state.query = '';
    state.tags = new Set();
    state.tagsExpanded = false;
    resetMonths();
    render();
  };
  window.setWeiboOpen = function (open) { state.wbOpen = Boolean(open); };
  window.setWeiboField = function (field, value) {
    if (field === 'account') state.wbAccount = value || 'oner';
  };
  window.setWeiboKeyword = function (value) { state.wbKeyword = String(value || ''); };
  function isMobileUA() {
    return /iPhone|iPad|iPod|Android|Mobile/i.test(navigator.userAgent || '');
  }

  window.openWeiboProfile = function () {
    const row = WB_ACCOUNTS.find(([key]) => key === state.wbAccount) || WB_ACCOUNTS[0];
    const kw = state.wbKeyword.trim();
    // 移动端微博会强制跳到 m.weibo.cn，主页搜索参数会失效：改为打开主页并自动复制关键词
    if (isMobileUA()) {
      window.open(`https://m.weibo.cn/u/${row[2]}`, '_blank', 'noopener');
      if (kw) {
        copyText(kw).then(ok => {
          if (typeof showToast === 'function') {
            showToast(ok ? '📋 关键词已复制，点主页顶部搜索框粘贴即可' : '已打开主页，请手动输入关键词搜索');
          }
        });
      }
      return;
    }
    window.open(weiboUrl(), '_blank', 'noopener');
  };
  window.copyWeiboQuery = function () {
    const kw = state.wbKeyword.trim();
    if (!kw) { if (typeof showToast === 'function') showToast('先填关键词'); return; }
    copyText(kw).then(ok => {
      if (typeof showToast === 'function') showToast(ok ? '✅ 关键词已复制，可去主页粘贴搜索' : '⚠️ 复制失败，请手动复制');
    });
  };
  window.openMediaArchiveDetail = openDetailWithTransition;
  window.closeMediaArchiveDetail = closeDetail;
  window.renderMediaArchiveDetail = renderDetail;
  window.openMediaArchiveLink = openLink;
  window.copyMediaArchiveTitle = copyTitle;
  window.toggleMediaArchiveBasket = toggleBasket;
  window.openMediaArchiveBasket = openBasket;
  window.closeMediaArchiveBasket = closeBasket;
  window.copyMediaArchiveBasket = copyBasket;
  window.clearMediaArchiveBasket = clearBasket;
  window.reloadMediaArchive = function () { state.loaded = false; state.liveLoaded = false; loadData(true); loadLiveFeed(true); };

  // ================= 左下角回顶部 + 滚动自动加载 =================
  function ensureBackTop() {
    let btn = document.getElementById('ma-backtop');
    if (btn) return btn;
    btn = document.createElement('button');
    btn.id = 'ma-backtop';
    btn.type = 'button';
    btn.className = 'ma-backtop hidden';
    btn.setAttribute('aria-label', '回到顶部');
    btn.textContent = '↑';
    btn.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));
    document.body.appendChild(btn);
    return btn;
  }

  function watchVisibility() {
    const root = document.getElementById('media-archive-root');
    if (!root || root.dataset.maWatched) return;
    root.dataset.maWatched = '1';
    new MutationObserver(updateBackTop).observe(root, { attributes: true, attributeFilter: ['class'] });
  }

  function archiveVisible() {
    const root = document.getElementById('media-archive-root');
    return Boolean(root) && !root.classList.contains('hidden');
  }

  function updateBackTop() {
    const btn = ensureBackTop();
    const show = archiveVisible() && window.scrollY > window.innerHeight;
    btn.classList.toggle('hidden', !show);
  }

  function monthGroupCount() {
    const keys = new Set();
    filteredItems().forEach(item => keys.add(monthKey(item.date)));
    return keys.size;
  }

  let scrollTick = false;
  window.addEventListener('scroll', () => {
    if (scrollTick) return;
    scrollTick = true;
    requestAnimationFrame(() => {
      scrollTick = false;
      updateBackTop();
      if (!archiveVisible() || !state.loaded || state.loading) return;
      if (state.monthsLimit >= monthGroupCount()) return;
      const box = document.getElementById('ma-results');
      if (!box) return;
      if (box.getBoundingClientRect().bottom - window.innerHeight < 260) {
        state.monthsLimit += MONTH_BATCH;
        updateResults();
      }
    });
  }, { passive: true });

  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    const detail = document.getElementById('ma-detail-modal');
    const basketBox = document.getElementById('ma-basket-modal');
    if (detail && !detail.classList.contains('hidden')) closeDetail();
    else if (basketBox && !basketBox.classList.contains('hidden')) closeBasket();
  });
})();
