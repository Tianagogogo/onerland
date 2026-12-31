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
  const IG_MEDIA_URL = 'data/ig-media.json?v=20261229_0271';
  const IG_PUBLIC_BASE = 'https://img.onerland.com/';
  const LIVE_BUCKET_PATH = '/storage/v1/object/public/media-live/feed.json';
  const LIVE_CONFIRMED_KEY = 'onerland_live_media_confirmed_v1';
  const LIVE_DISMISSED_KEY = 'onerland_live_media_dismissed_v1';
  const BASKET_KEY = 'onerland_clip_basket';
  const FAVS_KEY = 'onerland_media_favs';
  const TAG_TOP = 18;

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
  const MEMBER_SHORT = { oner: 'ONER', yue: '岳岳', yang: '木子洋', ling: '灵超', ling_yue: '灵岳', yang_yue: '洋岳', yang_ling: '洋灵' };
  const MEMBER_COLORS = { all: 'linear-gradient(135deg, #F90092 0%, #32B5E1 50%, #9C73EF 100%)', oner: '#dd0514', yue: '#9C73EF', yang: '#F90092', ling: '#32B5E1' };
  const SORT_LABEL = { newest: '最新', earliest: '最早', random: '随机' };
  const TAG_NOISE = new Set(['indoor', 'casual', 'selfie', 'stage', 'black', 'white', 'red', 'blue', 'wig', 'hoodie', 'suit', 'three people', 'group', 'airport', '背头', '自拍']);
  const PLATFORM_LABEL = { douyin: '抖音', tiktok: 'TikTok', xiaohongshu: '小红书', weibo: '微博', youtube: 'YouTube', instagram: 'IG', bilibili: 'B站' };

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
    sort: 'newest',
    randomSeed: 20261229,
    favOnly: false,
    favs: readFavs(),
    carouselIndex: 0,
    view: readView(),
    recent3: false,
    liveLoaded: false,
    liveLoading: false,
    igMediaLoaded: false,
    igMediaLoading: false,
    igMediaItems: {},
    liveFeed: { pending: [], confirmed: [], archive: [], dismissed: [] },
    liveBusy: '',
    liveCoverEditId: '',
    liveCoverBusy: '',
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
  let carouselIndex = 0;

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

  function readFavs() {
    try {
      const raw = JSON.parse(localStorage.getItem(FAVS_KEY) || '[]');
      return new Set((Array.isArray(raw) ? raw : []).map(String));
    } catch (e) { return new Set(); }
  }
  function saveFavs() {
    try { localStorage.setItem(FAVS_KEY, JSON.stringify(Array.from(state.favs))); } catch (e) { /* ignore */ }
  }
  function isFav(id) { return state.favs.has(String(id)); }

  function normalizeItem(raw) {
    if (!raw || raw.id == null) return null;
    let platform = String(raw.platform || '').toLowerCase();
    if (platform === 'xhs') platform = 'xiaohongshu';
    return {
      id: String(raw.id),
      platform,
      member: String(raw.member || '').toLowerCase(),
      members: Array.isArray(raw.members)
        ? raw.members.map(m => String(m || '').trim().toLowerCase()).filter(Boolean)
        : [],
      date: String(raw.date || '').slice(0, 10),
      desc: String(raw.desc || ''),
      source: String(raw.source || '').trim(),
      url: String(raw.url || ''),
      cover: String(raw.cover || ''),
      mediaType: String(raw.mediaType || raw.media_type || raw.type || '').toLowerCase(),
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
        ensureIgMedia();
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

  // ================= 实时动态条（WebMoniter 待确认动态 → 管理员确认后进封面墙） =================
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
  // ================= 📸 Instagram 原图 / 高清版（访客可看可存） =================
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
      .then(d => {
        state.igMediaItems = (d && d.items) || {};
        state.igMediaLoaded = true;
        state.igMediaLoading = false;
        if (state.loaded && !detailId && document.getElementById('ma-results')) updateResults();
      })
      .catch(() => { state.igMediaItems = {}; state.igMediaLoaded = true; state.igMediaLoading = false; });
    return state.igMediaPromise;
  }
  function igRecOf(item) {
    if (!item || item.platform !== 'instagram') return null;
    return state.igMediaItems[String(item.id)] || null;
  }
  function mediaTypeOf(item) {
    const rec = igRecOf(item);
    if (rec) {
      if (rec.type === 'reel' || rec.video) return 'reel';
      if ((Array.isArray(rec.slides) && rec.slides.length > 1) || rec.type === 'carousel') return 'carousel';
      return 'image';
    }
    if (item.mediaType === 'reel' || item.mediaType === 'video' || item.mediaType === 'carousel' || item.mediaType === 'image') return item.mediaType;
    if (['douyin', 'tiktok', 'youtube', 'bilibili'].includes(item.platform)) return 'video';
    return 'image';
  }
  function mediaTypeIcon(type) {
    const label = type === 'reel' ? 'Reels' : type === 'video' ? '视频' : type === 'carousel' ? '轮播' : '图片';
    const svg = type === 'carousel'
      ? '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="7" y="4" width="12" height="14" rx="2"/><path d="M5 7v12a1 1 0 0 0 1 1h10"/></svg>'
      : (type === 'video' || type === 'reel')
        ? '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="6" width="16" height="12" rx="2.5"/><path d="M10 9.5l5 2.5-5 2.5z" fill="currentColor" stroke="none"/></svg>'
        : '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="5" width="16" height="14" rx="2.5"/><circle cx="9" cy="10" r="1.5" fill="currentColor" stroke="none"/><path d="M5 17l4.5-4 3 2.5 2.5-2 4 3.5"/></svg>';
    return `<span class="ma-type-icon" title="${label}" aria-label="${label}">${svg}</span>`;
  }
  function carouselHtml(item, slidesHtml, count, extraClass) {
    const showArrows = count > 1;
    const dots = showArrows ? `<span class="ma-carousel-dots">${Array.from({ length: count }, (_, i) => `<button type="button" class="ma-carousel-dot${i === 0 ? ' is-active' : ''}" aria-label="第${i + 1}张" onclick="event.stopPropagation(); window.goMediaCarousel(${i})"></button>`).join('')}</span>` : '';
    return `<div class="ma-carousel${extraClass ? ' ' + extraClass : ''}" data-ma-carousel data-count="${count}" data-mid="${esc(item.id)}">
      <div class="ma-carousel-viewport">
        <div class="ma-carousel-track">${slidesHtml}</div>
        ${showArrows ? `<button type="button" class="ma-carousel-arrow ma-carousel-prev" aria-label="上一张" onclick="event.stopPropagation(); window.stepMediaCarousel(-1)">‹</button>
        <button type="button" class="ma-carousel-arrow ma-carousel-next" aria-label="下一张" onclick="event.stopPropagation(); window.stepMediaCarousel(1)">›</button>` : ''}
        ${showArrows ? `<div class="ma-carousel-hud"><span class="ma-carousel-counter"><b>1</b> / ${count}</span>${dots}</div>` : ''}
      </div>
    </div>`;
  }
  function igMediaHtml(item) {
    if (item.platform !== 'instagram') return '';
    const rec = igRecOf(item);
    if (!rec) return '';
    if (rec.type === 'reel' || rec.video) {
      const url = igPublicUrl(rec.video);
      const mb = rec.bytes ? (rec.bytes / 1000000).toFixed(1) : '?';
      const videoSlide = `<div class="ma-slide"><video class="ma-detail-video" controls playsinline preload="metadata" poster="${esc(coverSrc(item.cover))}" src="${esc(url)}"></video></div>`;
      return `<div class="ma-ig-archive ma-ig-archive--reel">
        ${carouselHtml(item, videoSlide, 1, 'ma-carousel--video')}
        <div class="ma-ig-label">Reels 高清版 · H.264 · ${esc(mb)}MB</div>
      </div>`;
    }
    const slides = Array.isArray(rec.slides) ? rec.slides : [];
    if (!slides.length) return '';
    const slidesHtml = slides.map((s, i) => `<div class="ma-slide"><img class="ma-carousel-img" src="${esc(igPublicUrl(s.display))}" alt="${esc(item.desc.slice(0, 20))} 第${s.index}张" loading="${i === 0 ? 'eager' : 'lazy'}" decoding="async" onclick="window.openIgOriginal('${esc(item.id)}',${s.index})" onerror="this.classList.add('is-broken')" /></div>`).join('');
    return `<div class="ma-ig-archive ma-ig-archive--slides">
      ${carouselHtml(item, slidesHtml, slides.length, '')}
      <div class="ma-ig-label">原图存档 · ${slides.length} 张 · 展示版轻量加载，点开看原图</div>
    </div>`;
  }
  function detailMediaHtml(item) {
    if (item.platform === 'instagram') {
      const archived = igMediaHtml(item);
      if (archived) return archived;
    }
    const src = coverSrc(item.cover);
    const slide = src
      ? `<div class="ma-slide"><img class="ma-carousel-img" src="${esc(src)}" alt="${esc(item.desc.slice(0, 40))}" decoding="async" onerror="this.classList.add('is-broken')" /></div>`
      : `<div class="ma-slide"><div class="ma-cover-ph">封面待补</div></div>`;
    return `<div class="ma-ig-archive ma-single-media">${carouselHtml(item, slide, 1, 'ma-carousel--single')}</div>`;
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
    const s = igSlideOf(id, idx);
    if (!s || !s.original) return;
    window.open(igPublicUrl(s.original), '_blank', 'noopener');
  };
  window.saveIgOriginal = function (id, idx) {
    const s = igSlideOf(id, idx);
    if (!s || !s.original) return;
    const ext = String(s.original).split('.').pop() || 'jpg';
    downloadIgFile(s.original, `${id}_${String(s.index).padStart(2, '0')}.${ext}`);
  };
  window.saveIgHighQuality = function (id) {
    const rec = state.igMediaItems[String(id)];
    if (!rec || !rec.video) return;
    downloadIgFile(rec.video, `${id}_reel_HD.mp4`);
  };
  window.saveIgOriginalCurrent = function (id) {
    const rec = state.igMediaItems[String(id)];
    if (!rec || !Array.isArray(rec.slides) || !rec.slides.length) return;
    const slide = rec.slides[carouselIndex] || rec.slides[0];
    if (!slide || !slide.original) return;
    const ext = String(slide.original).split('.').pop() || 'jpg';
    downloadIgFile(slide.original, `${id}_${String(slide.index).padStart(2, '0')}.${ext}`);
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
  function isLiveNotice(item) {
    if (!item || typeof item !== 'object') return false;
    if (String(item.kind || '').trim().toLowerCase() === 'live') return true;
    return /live\.douyin\.com/i.test(String(item.url || ''));
  }
  function canonicalLivePostId(item) {
    const raw = String((item && item.id) || '').trim();
    if (!raw) return '';
    return raw.replace(/^live-(?:xiaohongshu|xhs|weibo|douyin|tiktok|instagram)-/i, '');
  }
  function canonicalLivePostUrl(value) {
    let s = String(value || '').trim();
    if (!s) return '';
    s = s.replace(/[?#].*$/, '').replace(/\/+$/, '').toLowerCase();
    let m = s.match(/xiaohongshu\.com\/(?:explore|discovery\/item)\/([a-z0-9]+)/);
    if (m) return `xhs:${m[1]}`;
    m = s.match(/weibo\.(?:com|cn)\/(?:\d+|u\/\d+)\/([a-z0-9]+)/);
    if (m) return `weibo:${m[1]}`;
    m = s.match(/douyin\.com\/video\/(\d+)/);
    if (m) return `douyin:${m[1]}`;
    m = s.match(/(?:tiktok\.com\/.*\/video\/|instagram\.com\/(?:p|reel)\/)([^/?#]+)/);
    if (m) return `social:${m[1]}`;
    return s;
  }
  function livePostKeys(item) {
    const keys = [];
    const cid = canonicalLivePostId(item);
    if (cid) keys.push(`id:${cid.toLowerCase()}`);
    const urlKey = canonicalLivePostUrl(item && item.url);
    if (urlKey) keys.push(`url:${urlKey}`);
    return keys;
  }
  function applyLiveConfirmedToItems() {
    if (!Array.isArray(state.items)) state.items = [];
    const seen = new Set();
    state.items.forEach(it => livePostKeys(it).forEach(k => seen.add(k)));
    const extra = [];
    const mergeOne = raw => {
      if (!raw || isLiveNotice(raw)) return;
      const it = normalizeItem(raw);
      if (!it) return;
      const keys = livePostKeys(it);
      if (!keys.length) return;
      if (keys.some(k => seen.has(k))) {
        // 已展示的云端动态若补/换了封面，同步刷新；静态档案本身不被空值覆盖。
        if (it.cover) {
          const existing = state.items.find(x => livePostKeys(x).some(k => keys.includes(k)));
          if (existing && (existing._liveExtra || !existing.cover)) existing.cover = it.cover;
        }
        return;
      }
      it._liveExtra = true;
      extra.push(it);
      keys.forEach(k => seen.add(k));
    };
    // 云端档案 overlay 优先，再兼容旧的 confirmed 记录；都与静态档案按原帖 ID / URL 去重。
    (state.liveFeed.archive || []).forEach(mergeOne);
    (state.liveFeed.confirmed || []).forEach(mergeOne);
    readLocalConfirmed().forEach(mergeOne);
    if (extra.length) {
      extra.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
      state.items = extra.concat(state.items);
    }
  }
  function mergeFeedState(feed) {
    const localDismissed = readLocalDismissedSet();
    const cleanAll = arr => (Array.isArray(arr) ? arr : [])
      .filter(x => x && x.id);
    const cleanWall = arr => cleanAll(arr).filter(x => !isLiveNotice(x));
    // 直播开播提醒留在实时动态条 pending；confirmed/archive 是封面墙档案，不接受直播提醒。
    const pending = cleanAll(feed && feed.pending)
      .filter(x => !localDismissed.has(String(x.id)));
    const confirmed = cleanWall(feed && feed.confirmed);
    const archive = cleanWall(feed && feed.archive);
    state.liveFeed = {
      pending,
      confirmed,
      archive,
      dismissed: Array.isArray(feed && feed.dismissed) ? feed.dismissed.map(String) : []
    };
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
    const archiveItem = {
      ...item,
      id: canonicalLivePostId(item) || item.id,
      archived_at: new Date().toISOString()
    };
    state.liveFeed.archive = (state.liveFeed.archive || []).filter(x => !livePostKeys(x).some(k => livePostKeys(archiveItem).includes(k)));
    state.liveFeed.archive.unshift(archiveItem);
    applyLiveConfirmedToItems();
    render();
    if (typeof showToast === 'function') showToast('已确认入库，已出现在封面墙');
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
    if (isLiveNotice(item)) {
      if (typeof showToast === 'function') showToast('直播开播提醒不用入库，点卡片可直达直播间');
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
      if (typeof showToast === 'function') showToast('已确认入库，已出现在封面墙');
    };
    if (typeof adminApi === 'function') {
      const itemKeys = livePostKeys(item);
      const existingArchive = state.items.some(it => it && livePostKeys(it).some(k => itemKeys.includes(k)));
      adminApi('confirmLiveMedia', { existing_archive: existingArchive }, key)
        .then(data => done(data && data.feed))
        .catch(err => {
          state.liveBusy = '';
          if (isLocalPreview()) { confirmLiveLocal(key); return; }
          const msg = String((err && err.message) || err || '');
          // 缺封面时直接展开手动补封面入口，补完再确认。
          if (/封面/.test(msg)) state.liveCoverEditId = key;
          render();
          if (typeof showToast === 'function') showToast(`确认失败：${msg}`);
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

  // ================= 管理员手动补/换动态封面（小红书抓不到封面时的兜底入口） =================
  window.openLiveMediaCoverEditor = function (id) {
    const key = String(id || '');
    if (!isAdminNow()) {
      if (typeof showToast === 'function') showToast('请先解锁管理员后再补封面');
      return;
    }
    const coverItem = findLiveItem(key);
    if (coverItem && isLiveNotice(coverItem)) {
      if (typeof showToast === 'function') showToast('直播开播提醒不需要封面，点卡片可直达直播间');
      return;
    }
    state.liveCoverEditId = state.liveCoverEditId === key ? '' : key;
    render();
    if (state.liveCoverEditId) {
      setTimeout(() => {
        const input = document.getElementById(`ma-live-cover-url-${key}`);
        if (input) input.focus();
      }, 0);
    }
  };
  window.closeLiveMediaCoverEditor = function () {
    state.liveCoverEditId = '';
    render();
  };

  function readFileAsDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('读取图片失败'));
      reader.readAsDataURL(file);
    });
  }

  async function compressCoverFile(file) {
    if (!file) throw new Error('请选择图片');
    if (!/^image\//i.test(String(file.type || ''))) throw new Error('只能选择图片文件');
    if (file.size > 15 * 1024 * 1024) throw new Error('图片不能超过 15MB');
    const raw = await readFileAsDataUrl(file);
    try {
      const img = await new Promise((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('图片解码失败'));
        el.src = raw;
      });
      const maxSide = 1600;
      const scale = Math.min(1, maxSide / Math.max(img.naturalWidth || img.width, img.naturalHeight || img.height));
      const w = Math.max(1, Math.round((img.naturalWidth || img.width) * scale));
      const h = Math.max(1, Math.round((img.naturalHeight || img.height) * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, w, h);
      return canvas.toDataURL('image/jpeg', 0.86);
    } catch (e) {
      if (/^data:image\/(?:jpeg|jpg|png|webp|gif|avif);base64,/i.test(raw)) return raw;
      throw e;
    }
  }

  async function submitLiveMediaCover(id, payload) {
    const key = String(id || '');
    if (!isAdminNow()) {
      if (typeof showToast === 'function') showToast('请先解锁管理员后再补封面');
      return;
    }
    if (state.liveCoverBusy) return;
    state.liveCoverBusy = key;
    render();
    const applyLocal = cover => {
      const target = (state.liveFeed.pending || []).find(x => String(x.id) === key)
        || (state.liveFeed.confirmed || []).find(x => String(x.id) === key);
      if (target) target.cover = cover;
      const arch = (state.liveFeed.archive || []).find(x => livePostKeys(x).some(k => livePostKeys(target || {}).includes(k)));
      if (arch && !arch.cover) arch.cover = cover;
      state.liveCoverBusy = '';
      state.liveCoverEditId = '';
      applyLiveConfirmedToItems();
      render();
      if (typeof showToast === 'function') showToast('封面已更新，可以确认入库了');
    };
    if (typeof adminApi === 'function') {
      try {
        const data = await adminApi('setLiveMediaCover', payload, key);
        state.liveCoverBusy = '';
        state.liveCoverEditId = '';
        if (data && data.feed) {
          mergeFeedState(data.feed);
          const localConfirmed = readLocalConfirmed();
          if (localConfirmed.length) {
            const ids = new Set(state.liveFeed.confirmed.map(x => String(x.id)));
            localConfirmed.forEach(x => { if (x && x.id && !ids.has(String(x.id))) { state.liveFeed.confirmed.push(x); ids.add(String(x.id)); } });
          }
        } else {
          applyLocal(payload.cover || '');
          return;
        }
        applyLiveConfirmedToItems();
        render();
        if (typeof showToast === 'function') showToast('封面已更新，可以确认入库了');
      } catch (err) {
        state.liveCoverBusy = '';
        render();
        if (isLocalPreview() && payload.cover) { applyLocal(payload.cover); return; }
        if (typeof showToast === 'function') showToast(`补封面失败：${(err && err.message) || err}`);
      }
      return;
    }
    if (isLocalPreview() && payload.cover) {
      applyLocal(payload.cover);
      return;
    }
    state.liveCoverBusy = '';
    render();
    if (typeof showToast === 'function') showToast('补封面失败：管理接口未加载');
  }

  window.saveLiveMediaCoverUrl = function (id) {
    const key = String(id || '');
    const input = document.getElementById(`ma-live-cover-url-${key}`);
    const cover = String((input && input.value) || '').trim();
    if (!/^https?:\/\//i.test(cover)) {
      if (typeof showToast === 'function') showToast('请填写 http(s) 开头的封面图片直链');
      return;
    }
    submitLiveMediaCover(key, { cover });
  };

  window.uploadLiveMediaCoverFile = async function (id, input) {
    const key = String(id || '');
    const file = input && input.files && input.files[0];
    if (!file) return;
    try {
      const dataUrl = await compressCoverFile(file);
      submitLiveMediaCover(key, { dataUrl });
    } catch (err) {
      if (typeof showToast === 'function') showToast(`补封面失败：${(err && err.message) || err}`);
    }
  };

  function liveBarHtml() {
    const pending = state.liveFeed.pending || [];
    if (!pending.length) return '';
    const admin = isAdminNow();
    const expanded = Boolean(state.liveExpanded);
    const cards = pending.map(item => {
      const platform = PLATFORM_LABEL[item.platform] || item.platform || '动态';
      const member = MEMBER_LABEL[item.member] || item.member || '';
      const rawDesc = String(item.desc || '').replace(/\s+/g, ' ');
      const desc = rawDesc.length > 72 ? rawDesc.slice(0, 72) + '…' : rawDesc;
      const key = String(item.id);
      const busy = state.liveBusy === key;
      const coverBusy = state.liveCoverBusy === key;
      const liveNotice = isLiveNotice(item);
      const hasCover = Boolean(String(item.cover || '').trim());
      const editingCover = admin && state.liveCoverEditId === key;
      const coverBtn = admin && !liveNotice
        ? `<button type="button" class="ma-live-cover-btn${hasCover ? '' : ' is-missing'}" ${busy || coverBusy ? 'disabled' : ''} onclick="event.stopPropagation(); window.openLiveMediaCoverEditor('${esc(key)}')">${hasCover ? '换封面' : '补封面'}</button>`
        : '';
      const ops = liveNotice
        ? '<span class="ma-live-live-badge">直播中</span>'
        : (admin
          ? `<span class="ma-live-ops">
              ${coverBtn}
              <button type="button" class="ma-live-confirm" ${busy || coverBusy ? 'disabled' : ''} onclick="event.stopPropagation(); window.confirmLiveMedia('${esc(key)}')">${busy ? '处理中…' : '✓ 入库'}</button>
              <button type="button" class="ma-live-dismiss" ${busy || coverBusy ? 'disabled' : ''} onclick="event.stopPropagation(); window.dismissLiveMedia('${esc(key)}')" aria-label="忽略这条动态">✕</button>
            </span>`
          : '<span class="ma-live-new">新动态</span>');
      const thumb = hasCover
        ? `<img class="ma-live-thumb" src="${esc(coverSrc(item.cover))}" alt="" loading="lazy" onerror="this.style.display='none'">`
        : '';
      const editor = editingCover
        ? `<div class="ma-live-cover-edit">
            <div class="ma-live-cover-edit-row">
              <input id="ma-live-cover-url-${esc(key)}" class="ma-live-cover-url" type="url" inputmode="url" placeholder="粘贴封面图片直链 https://…" autocomplete="off">
              <button type="button" class="ma-live-cover-save" ${coverBusy ? 'disabled' : ''} onclick="event.stopPropagation(); window.saveLiveMediaCoverUrl('${esc(key)}')">${coverBusy ? '保存中…' : '保存链接'}</button>
            </div>
            <div class="ma-live-cover-edit-row">
              <label class="ma-live-cover-upload">${coverBusy ? '上传中…' : '上传本地图片'}<input type="file" accept="image/*" ${coverBusy ? 'disabled' : ''} onchange="event.stopPropagation(); window.uploadLiveMediaCoverFile('${esc(key)}', this)"></label>
              <button type="button" class="ma-live-cover-cancel" onclick="event.stopPropagation(); window.closeLiveMediaCoverEditor()">取消</button>
            </div>
            <div class="ma-live-cover-hint">小红书抓不到封面时可用：粘贴图片直链，或上传本地图片（压缩后存云端）。</div>
          </div>`
        : '';
      return `<div class="ma-live-item${editingCover ? ' is-cover-editing' : ''}" data-live-id="${esc(key)}">
        <button type="button" class="ma-live-main" onclick="window.openLiveMediaItem('${esc(key)}')" title="打开原帖">
          ${thumb}
          <span class="ma-live-plat ma-live-plat-${esc(item.platform || '')}">${esc(platform)}</span>
          <span class="ma-live-text">${member ? `<b>${esc(member)}</b>` : ''}${esc(desc)}</span>
          <span class="ma-live-date">${esc(item.date || '')}</span>
        </button>
        ${ops}
        ${editor}
      </div>`;
    }).join('');
    const chevron = '<svg class="ma-live-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';
    const latest = pending[0] || {};
    const lPlatform = PLATFORM_LABEL[latest.platform] || latest.platform || '动态';
    const lAccount = String(latest.source || latest.account_name || latest.account || MEMBER_LABEL[latest.member] || '').trim();
    const lRaw = String(latest.title || latest.desc || '').replace(/\s+/g, ' ').trim();
    const lDesc = lRaw.length > 58 ? lRaw.slice(0, 58) + '…' : lRaw;
    const tickerInner = `<span class="ma-live-plat ma-live-plat-${esc(latest.platform || '')}">${esc(lPlatform)}</span>${lAccount ? `<b class="ma-live-ticker-acct">${esc(lAccount)}</b>` : ''}<span class="ma-live-ticker-desc">${esc(lDesc)}</span>`;
    const tickerItem = hidden => `<span class="ma-live-ticker-item"${hidden ? ' aria-hidden="true"' : ''}>${tickerInner}</span>`;
    const ticker = `<span class="ma-live-ticker" aria-label="最新动态：${esc(lPlatform)} ${esc(lAccount)} ${esc(lDesc)}"><span class="ma-live-ticker-track">${tickerItem(false)}${tickerItem(true)}</span></span>`;
    return `<div class="ma-live-bar${expanded ? ' is-expanded' : ''}" role="region" aria-label="实时动态">
      <button type="button" class="ma-live-head ma-live-headbtn" onclick="window.toggleLiveFeedExpand()" aria-expanded="${expanded ? 'true' : 'false'}">
        <strong class="ma-live-title"><span class="ma-live-dot"></span>实时动态</strong>
        ${ticker}
        <span class="ma-live-sub">${pending.length} 条新动态${admin ? '<span class="ma-live-admin-hint"> · 确认后进封面墙</span>' : ''}</span>
        ${chevron}
      </button>
      ${expanded ? `<div class="ma-live-scroll is-expanded">${cards}</div>` : ''}
    </div>`;
  }

  function syncLiveTickerScroll() {
    const ticker = document.querySelector('#media-archive-root .ma-live-ticker');
    if (!ticker) return;
    const track = ticker.querySelector('.ma-live-ticker-track');
    const first = track && track.querySelector('.ma-live-ticker-item');
    if (!track || !first) return;
    ticker.classList.remove('is-scrolling');
    const itemW = first.getBoundingClientRect().width;
    const viewW = ticker.clientWidth;
    if (viewW > 0 && itemW > viewW + 2) {
      const dur = Math.max(10, Math.min(26, itemW / 24));
      track.style.setProperty('--ma-live-dur', dur.toFixed(1) + 's');
      ticker.classList.add('is-scrolling');
    }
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
      if (state.favOnly && !state.favs.has(item.id)) return false;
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
    return sortRows(rows);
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
      <summary>微博考古直达</summary>
      <div class="ma-wb-body">
        <div class="ma-wb-row">
          <select class="ma-wb-select" onchange="window.setWeiboField('account', this.value)">${accOpts}</select>
          <input class="ma-search ma-wb-search" type="search" value="${esc(state.wbKeyword)}" placeholder="关键词（可空），如：生日、舞台、机场" oninput="window.setWeiboKeyword(this.value)" />
        </div>
        <div class="ma-wb-actions">
          <button type="button" class="ma-action" onclick="window.openWeiboProfile()">直达主页检索</button>
          <button type="button" class="ma-action" onclick="window.copyWeiboQuery()">复制关键词</button>
        </div>
        <div class="ma-wb-preview">* 直达后是微博个人主页，时间范围请在页面内「高级搜索」里选，链接无法预设月份。</div>
      </div>
    </details>`;
  }

  function memberColorCss(memberKey, item) {
    const key = String(memberKey || 'all');
    const members = item && Array.isArray(item.members) && item.members.length
      ? item.members
      : (key !== 'all' && key !== 'oner' ? key.split('_') : []);
    if (members.length > 1) {
      const cols = members.map(m => MEMBER_COLORS[m]).filter(c => c && !c.startsWith('linear'));
      if (cols.length > 1) return `linear-gradient(135deg, ${cols.join(', ')})`;
    }
    return MEMBER_COLORS[key] || MEMBER_COLORS.oner;
  }

  function platformOptions() {
    return [['weibo', '微博'], ['douyin', '抖音'], ['xiaohongshu', '小红书'], ['instagram', 'IG'], ['tiktok', 'TikTok']];
  }

  function hasNonDefaultFilter() {
    return state.member !== 'all'
      || state.platform !== 'all'
      || state.year !== 'all'
      || Boolean(state.query.trim())
      || state.tags.size > 0
      || state.sort !== 'newest'
      || state.favOnly;
  }

  function filterStatusText() {
    const parts = [];
    if (state.member !== 'all') parts.push(MEMBER_LABEL[state.member] || state.member);
    if (state.platform !== 'all') parts.push(PLATFORM_LABEL[state.platform] || state.platform);
    if (state.year !== 'all') parts.push(`${state.year}年`);
    if (state.sort !== 'newest') parts.push(`按${SORT_LABEL[state.sort] || state.sort}`);
    if (state.tags.size) parts.push(`#${Array.from(state.tags).join(' #')}`);
    if (state.query.trim()) parts.push(`搜“${state.query.trim()}”`);
    if (state.favOnly) parts.push('仅收藏');
    return parts.length ? `当前筛选：${parts.join(' · ')}` : '';
  }

  function stickyFilterHtml() {
    const members = MEMBERS.map(([key, label]) => `<button type="button" class="ma-mpill${state.member === key ? ' is-active' : ''}" data-ma-member="${key}" aria-pressed="${state.member === key ? 'true' : 'false'}" onclick="window.setMediaArchiveMember('${key}')">${key === 'all' ? '' : `<span class="ma-dot" style="background:${memberColorCss(key)}"></span>`}<span class="ma-mpill-text">${esc(label)}</span></button>`).join('');
    const platforms = platformOptions().map(([key, label]) => `<button type="button" class="ma-psq${state.platform === key ? ' is-active' : ''}" data-ma-platform="${key}" aria-pressed="${state.platform === key ? 'true' : 'false'}" onclick="window.setMediaArchivePlatform('${key}')">${esc(label)}</button>`).join('');
    const active = hasNonDefaultFilter();
    return `<div class="ma-sticky-filter" id="ma-sticky-filter">
      <div class="ma-frow ma-member-row" role="group" aria-label="成员筛选">${members}</div>
      <div class="ma-frow ma-platform-row" role="group" aria-label="平台筛选">${platforms}</div>
      <div class="ma-status-row${active ? '' : ' hidden'}">
        <span class="ma-status-text">${esc(active ? filterStatusText() : '')}</span>
        <button type="button" class="ma-status-reset" onclick="window.clearMediaArchiveFilter()">重置</button>
      </div>
    </div>`;
  }

  function updateStatusRow() {
    const row = document.querySelector('.ma-status-row');
    const text = row ? row.querySelector('.ma-status-text') : null;
    if (text) text.textContent = filterStatusText();
    if (row) row.classList.toggle('hidden', !hasNonDefaultFilter());
    const favBtn = document.getElementById('ma-fav-toggle');
    if (favBtn) {
      favBtn.classList.toggle('is-on', state.favOnly);
      favBtn.textContent = `收藏 (${state.favs.size})`;
    }
  }

  function isNoiseTag(tag) {
    const t = String(tag || '').trim();
    if (!t) return true;
    if (TAG_NOISE.has(t.toLowerCase())) return true;
    // 纯英文/数字标签是画面识别里的重复噪声，中文标签里只保留有语义的词
    if (/^[\x00-\x7F\s\d._\-/]+$/.test(t)) return true;
    return false;
  }

  function seededShuffle(rows, seed) {
    const arr = rows.slice();
    let s = (Number(seed) || 1) >>> 0;
    const rnd = () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      const tmp = arr[i]; arr[i] = arr[j]; arr[j] = tmp;
    }
    return arr;
  }

  function sortRows(rows) {
    const copy = rows.slice();
    if (state.sort === 'earliest') {
      return copy.sort((a, b) => String(a.date).localeCompare(String(b.date)) || String(a.id).localeCompare(String(b.id)));
    }
    if (state.sort === 'random') return seededShuffle(copy, state.randomSeed);
    return copy.sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(a.id).localeCompare(String(b.id)));
  }

  function sortControlHtml() {
    const opts = [['newest', '最新'], ['earliest', '最早'], ['random', '随机']];
    return `<div class="ma-sort-row">
      <span class="ma-sort-label">排序</span>
      <div class="ma-sort-seg" role="group" aria-label="排序方式">
        ${opts.map(([key, label]) => `<button type="button" class="ma-sort-btn${state.sort === key ? ' is-active' : ''}" aria-pressed="${state.sort === key ? 'true' : 'false'}" onclick="window.setMediaArchiveSort('${key}')">${label}</button>`).join('')}
      </div>
    </div>`;
  }

  function tagCloudHtml(baseRows) {
    const selected = Array.from(state.tags);
    const counts = tagCounts(baseRows).filter(([tag]) => !isNoiseTag(tag));
    const intersectPool = selected.length
      ? baseRows.filter(item => selected.every(t => item.tags.includes(t)))
      : baseRows;
    const selectedRows = [];
    const restRows = [];
    counts.forEach(([tag, baseCount]) => {
      const count = intersectPool.filter(it => it.tags.includes(tag)).length;
      if (state.tags.has(tag)) selectedRows.push([tag, count || baseCount]);
      else restRows.push([tag, count]);
    });
    selected.forEach(tag => {
      if (!selectedRows.some(([t]) => t === tag)) selectedRows.push([tag, 0]);
    });
    const room = Math.max(0, TAG_TOP - selectedRows.length);
    const list = selectedRows.concat(restRows.slice(0, room));
    const chips = list.map(([tag, count]) => {
      const active = state.tags.has(tag);
      const zero = !active && count === 0;
      return `<button type="button" class="ma-tag${active ? ' is-active' : ''}${zero ? ' is-zero' : ''}" ${zero ? 'disabled aria-disabled="true"' : ''} onclick="window.toggleMediaArchiveTag('${esc(tag)}')">${esc(tag)}<i>${count}</i></button>`;
    }).join('');
    const clear = state.tags.size
      ? `<button type="button" class="ma-tag ma-tag-clear" onclick="window.clearMediaArchiveTags()">清空标签</button>`
      : '';
    const expanded = Boolean(state.tagsExpanded);
    const picked = state.tags.size ? ` · 已选 ${state.tags.size}` : '';
    return `<div class="ma-tag-wrap${expanded ? ' is-expanded' : ''}">
      <button type="button" class="ma-tag-toggle" id="ma-tag-toggle" aria-expanded="${expanded ? 'true' : 'false'}" onclick="window.toggleMediaArchiveTagsExpand()">
        <span>标签筛选${picked}</span>
        <svg class="ma-tag-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>
      </button>
      ${expanded ? `<div class="ma-tagbar" id="ma-tagbar" aria-label="标签云">${clear}${chips || '<span class="ma-hint">当前筛选下没有可选标签</span>'}</div>` : ''}
    </div>`;
  }

  function syncStickyTop() {
    const header = document.querySelector('header.sticky');
    const h = header ? Math.round(header.getBoundingClientRect().height) : 52;
    document.documentElement.style.setProperty('--ma-sticky-top', `${h}px`);
  }

  function skeletonHtml() {
    const cells = Array.from({ length: 10 }, () => '<div class="ma-skel-card"><div class="ma-skel-cover"></div><div class="ma-skel-line"></div><div class="ma-skel-line short"></div></div>').join('');
    return `<div class="ma-panel ma-skeleton-panel">
      <div class="ma-head"><div><h3 class="ma-title">物料动态墙</h3><p class="ma-sub">正在整理封面墙…</p></div></div>
      <div class="ma-skeleton-grid">${cells}</div>
    </div>`;
  }

  function render() {
    const host = document.getElementById('media-archive-root');
    if (!host) return;
    watchVisibility();
    syncStickyTop();
    if (!state.liveLoaded && !state.liveLoading) loadLiveFeed();
    if (!state.loaded && !state.loading && !state.error) { loadData(); return; }
    if (state.loading && !state.loaded) { host.innerHTML = skeletonHtml(); return; }
    if (state.error && !state.loaded) {
      if (state.errorCode === 'OFFLINE') {
        host.innerHTML = `<div class="ma-panel ma-empty">没连上网络，检查连接后重新连接。<br><button type="button" class="ma-chip" onclick="window.reloadMediaArchive()">重新连接</button></div>`;
      } else {
        host.innerHTML = `<div class="ma-panel ma-empty">封面索引暂时没加载出来（${esc(state.error)}）。<button type="button" class="ma-chip" onclick="window.reloadMediaArchive()">重试</button></div>`;
      }
      return;
    }
    const rows = filteredItems();
    const yearList = [['all', '全部'], ...yearsOf(state.items).map(y => [y, `${y}年`])];
    host.innerHTML = `<div class="ma-panel">
      <div class="ma-head">
        <div>
          <h3 class="ma-title">物料动态墙</h3>
          <p class="ma-sub">按账号、平台与画面标签检索历史物料封面 · 点封面看详情与保存原图</p>
        </div>
        <div class="ma-head-actions">
          <button type="button" class="ma-basket-btn ma-refresh-btn" onclick="window.onerlandRefresh ? window.onerlandRefresh() : location.reload()">刷新</button>
          <button type="button" class="ma-basket-btn" onclick="window.openMusicArchive()">音乐档案</button>
          <button type="button" class="ma-basket-btn ma-fav-btn${state.favOnly ? ' is-on' : ''}" id="ma-fav-toggle" onclick="window.toggleMediaFavOnly()">收藏 (${state.favs.size})</button>
          <button type="button" class="ma-basket-btn" id="ma-basket-toggle" onclick="window.openMediaArchiveBasket()">备选篮 (${basketCount()})</button>
        </div>
      </div>
      ${liveBarHtml()}
      ${stickyFilterHtml()}
      <div class="ma-toolbar">
        <input id="ma-search" type="search" class="ma-search" value="${esc(state.query)}" placeholder="搜文案 / 日期 / 标签" oninput="window.handleMediaArchiveSearch(this.value)" />
        ${sortControlHtml()}
      </div>
      ${weiboPanelHtml()}
      <div class="ma-year-row ma-filter-row">
        <span class="ma-filter-label">年份</span>
        <div class="ma-year-scroll">${chipRow(yearList, state.year, 'window.setMediaArchiveYear', 'data-ma-year')}</div>
      </div>
      <div id="ma-results">${resultsHtml(rows)}</div>
    </div>`;
    requestAnimationFrame(syncLiveTickerScroll);
  }

  function resultsHtml(rows) {
    const emptyHtml = hasNonDefaultFilter()
      ? `<div class="ma-empty">没找到符合条件的物料，换个标签或关键词试试。<br><button type="button" class="ma-chip" onclick="window.clearMediaArchiveFilter()">重置筛选</button></div>`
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
    const perMonth = window.innerWidth < 768 ? 8 : 20;
    const body = shown.length ? shown.map(group => {
      const collapsed = state.collapsedMonths.has(group.key);
      const expanded = state.expandedMonths.has(group.key);
      const clipped = !expanded && group.items.length > perMonth;
      const list = clipped ? group.items.slice(0, perMonth) : group.items;
      const rest = group.items.length - list.length;
      const cards = list.map((item, idx) => cardHtml(item, idx)).join('');
      return `<div class="ma-group${collapsed ? ' is-collapsed' : ''}">
        <div class="ma-group-head ma-month-sep" role="button" tabindex="0" onclick="window.toggleMediaArchiveMonth('${esc(group.key)}')" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();window.toggleMediaArchiveMonth('${esc(group.key)}')}">
          <span class="ma-month-rule"></span>
          <strong>${esc(group.key)}</strong><span class="ma-month-count">${group.items.length} 条</span>
          <i class="ma-group-arrow">▾</i>
          <span class="ma-month-rule"></span>
        </div>
        ${collapsed ? '' : `<div class="ma-grid">${cards}</div>`}
        ${(!collapsed && (rest > 0 || expanded)) ? `<div class="ma-month-more"><button type="button" class="ma-chip" onclick="window.toggleMediaArchiveMonthMore('${esc(group.key)}')">${expanded ? '收起本月' : `展开本月剩余 ${rest} 条`}</button></div>` : ''}
      </div>`;
    }).join('') : emptyHtml;
    const countLabel = hasNonDefaultFilter() ? `筛选结果 ${rows.length} 条` : `${rows.length} 条物料`;
    return `${tagCloudHtml(baseFiltered())}
      <div class="ma-count">${countLabel} · 已显示 ${shown.length}/${groups.length} 个月${state.tags.size ? ` · #${Array.from(state.tags).map(t => esc(t)).join(' #')}` : ''}</div>
      ${body}
      ${remainMonths > 0 ? `<div class="ma-load-more"><button type="button" class="ma-chip" onclick="window.loadMoreMediaArchiveMonths()">加载更早月份（剩余 ${remainMonths} 个月）</button></div>` : ''}
      <p class="ma-note">* 画面标签在本地离线环境识别提取，偶有偏差敬请谅解</p>`;
  }

  /** 关键词输入、标签交集、排序只刷新结果区，避免输入框被重建打断中文输入法 */
  function updateResults() {
    const box = document.getElementById('ma-results');
    if (!box) { render(); return; }
    const paint = () => {
      box.innerHTML = resultsHtml(filteredItems());
      updateStatusRow();
    };
    if (typeof window.flipApply === 'function') window.flipApply(box, paint, '.ma-card[data-mid]');
    else paint();
  }

  function cardHtml(item, idx) {
    const platform = PLATFORM_LABEL[item.platform] || item.platform || '';
    const showMemberName = state.member === 'all';
    const memberName = MEMBER_SHORT[item.member] || MEMBER_SHORT[item.members && item.members[0]] || MEMBER_LABEL[item.member] || item.member || '未标';
    const cover = item.cover
      ? `<img src="${esc(coverSrc(item.cover))}" alt="${esc(item.desc.slice(0, 40))}" loading="lazy" decoding="async" onload="this.classList.add('is-loaded')" onerror="this.classList.add('is-broken')" />`
      : '<span class="ma-cover-ph">封面待补</span>';
    return `<div class="ma-card" role="button" tabindex="0" data-mid="${esc(item.id)}" style="--ma-i:${Math.min(Number(idx) || 0, 12)}" onclick="window.openMediaArchiveDetail('${esc(item.id)}', this)" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();window.openMediaArchiveDetail('${esc(item.id)}', this)}">
      <div class="ma-cover">
        ${cover}
        ${mediaTypeIcon(mediaTypeOf(item))}
        <div class="ma-cover-foot">
          <div class="ma-card-line">
            <span class="ma-member-dot" style="background:${memberColorCss(item.member, item)}"></span>
            ${showMemberName ? `<span class="ma-member-name">${esc(memberName)}</span>` : ''}
            <span class="ma-platform-name">${esc(platform)}</span>
          </div>
          <span class="ma-date">${esc(item.date)}</span>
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

  function favIconSvg() {
    return '<svg class="ma-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20s-7-4.35-7-10a4 4 0 0 1 7-2.45A4 4 0 0 1 19 10c0 5.65-7 10-7 10z"/></svg>';
  }
  function shareIconSvg() {
    return '<svg class="ma-ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="M8.2 10.8l7.6-4.5M8.2 13.2l7.6 4.5"/></svg>';
  }

  function igDetailState(item) {
    const rec = igRecOf(item);
    if (!rec) return { rec: null, kind: 'none', count: 1 };
    if (rec.type === 'reel' || rec.video) return { rec, kind: 'reel', count: 1 };
    const slides = Array.isArray(rec.slides) ? rec.slides : [];
    return { rec, kind: 'slides', count: slides.length || 1 };
  }

  function detailSiblings() {
    let rows = filteredItems();
    let idx = rows.findIndex(it => it.id === detailId);
    if (idx < 0) {
      rows = sortRows(state.items.slice());
      idx = rows.findIndex(it => it.id === detailId);
    }
    return { rows, idx };
  }

  function carouselEl() {
    const box = document.getElementById('ma-detail-modal');
    return box ? box.querySelector('[data-ma-carousel]') : null;
  }

  function syncCarouselUi() {
    const el = carouselEl();
    if (!el) return;
    const count = Math.max(1, Number(el.dataset.count || 1));
    carouselIndex = Math.max(0, Math.min(count - 1, Number(carouselIndex) || 0));
    const track = el.querySelector('.ma-carousel-track');
    if (track) track.style.transform = `translateX(-${carouselIndex * 100}%)`;
    el.querySelectorAll('.ma-carousel-dot').forEach((dot, i) => dot.classList.toggle('is-active', i === carouselIndex));
    const counter = el.querySelector('.ma-carousel-counter b');
    if (counter) counter.textContent = String(carouselIndex + 1);
    const prev = el.querySelector('.ma-carousel-prev');
    const next = el.querySelector('.ma-carousel-next');
    if (prev) prev.disabled = carouselIndex <= 0;
    if (next) next.disabled = carouselIndex >= count - 1;
    const saveBtn = document.querySelector('#ma-detail-modal [data-ma-save-original]');
    if (saveBtn) {
      const rec = igRecOf({ platform: 'instagram', id: el.dataset.mid || detailId });
      if (rec && Array.isArray(rec.slides)) {
        const slide = rec.slides[carouselIndex];
        saveBtn.textContent = slide ? `保存原图${rec.slides.length > 1 ? `（第${carouselIndex + 1}张）` : ''}` : '保存原图';
      }
    }
  }

  window.goMediaCarousel = function (index) {
    const el = carouselEl();
    if (!el) return;
    const count = Math.max(1, Number(el.dataset.count || 1));
    const next = Number(index);
    if (!Number.isFinite(next) || next < 0 || next >= count) return;
    carouselIndex = next;
    syncCarouselUi();
  };

  window.stepMediaCarousel = function (delta) {
    const el = carouselEl();
    if (!el) return;
    const count = Math.max(1, Number(el.dataset.count || 1));
    if (count <= 1) return;
    const next = carouselIndex + Number(delta || 0);
    if (next < 0 || next >= count) return;
    carouselIndex = next;
    syncCarouselUi();
  };

  function bindDetailCarousel(box) {
    const carousel = box.querySelector('[data-ma-carousel]');
    if (!carousel) return;
    const count = Number(carousel.dataset.count || 1);
    if (count <= 1) return;
    let startX = 0, startY = 0, pointerId = null, swiped = false;
    const viewport = carousel.querySelector('.ma-carousel-viewport') || carousel;
    viewport.addEventListener('pointerdown', event => {
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      if (event.target.closest && event.target.closest('.ma-carousel-arrow')) return;
      pointerId = event.pointerId;
      startX = event.clientX;
      startY = event.clientY;
      swiped = false;
      carousel.classList.add('is-dragging');
      try { viewport.setPointerCapture(pointerId); } catch (e) { /* ignore */ }
    });
    viewport.addEventListener('pointermove', event => {
      if (pointerId === null || event.pointerId !== pointerId) return;
      const dx = event.clientX - startX;
      const dy = event.clientY - startY;
      if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy)) swiped = true;
    });
    const finish = event => {
      if (pointerId === null || (event && event.pointerId !== pointerId)) return;
      const dx = (event ? event.clientX : startX) - startX;
      const dy = (event ? event.clientY : startY) - startY;
      pointerId = null;
      carousel.classList.remove('is-dragging');
      if (Math.abs(dx) > 36 && Math.abs(dx) > Math.abs(dy) * 1.2) {
        swiped = true;
        window.stepMediaCarousel(dx < 0 ? 1 : -1);
      }
    };
    viewport.addEventListener('pointerup', finish);
    viewport.addEventListener('pointercancel', () => {
      pointerId = null;
      carousel.classList.remove('is-dragging');
    });
    carousel.addEventListener('click', event => {
      if (swiped) {
        event.preventDefault();
        event.stopPropagation();
        swiped = false;
      }
    }, true);
  }

  window.stepMediaArchiveDetail = function (delta) {
    const info = detailSiblings();
    const nextIdx = info.idx + Number(delta || 0);
    if (info.idx < 0 || nextIdx < 0 || nextIdx >= info.rows.length) return;
    carouselIndex = 0;
    openDetail(info.rows[nextIdx].id);
  };

  function openDetail(id, fromEl) {
    const item = findItem(id);
    if (!item) return;
    const isNewItem = detailId !== item.id;
    detailId = item.id;
    if (isNewItem) carouselIndex = 0;
    if (item.platform === 'instagram' && !state.igMediaLoaded) {
      ensureIgMedia().then(() => { if (detailId === item.id) openDetail(item.id); });
    }
    const box = ensureDetailModal();
    const inBasket = basket.has(item.id);
    const fav = isFav(item.id);
    const platform = PLATFORM_LABEL[item.platform] || item.platform || '物料';
    const memberName = MEMBER_LABEL[item.member] || item.member || '';
    const igState = igDetailState(item);
    const siblings = detailSiblings();
    const prevDisabled = siblings.idx <= 0;
    const nextDisabled = siblings.idx < 0 || siblings.idx >= siblings.rows.length - 1;
    const pagerText = siblings.idx >= 0 ? `${siblings.idx + 1} / ${siblings.rows.length}` : '';
    const visibleTags = item.tags.filter(tag => !isNoiseTag(tag));
    const tags = visibleTags.map(tag => `<button type="button" class="ma-tag" onclick="window.filterByMediaArchiveTag('${esc(tag)}')">#${esc(tag)}</button>`).join('');
    let primaryAction = '';
    if (igState.kind === 'reel') {
      primaryAction = `<button type="button" class="ma-action ma-action-primary" onclick="window.saveIgHighQuality('${esc(item.id)}')">保存高清版</button>`;
    } else if (igState.kind === 'slides' && igState.count > 0) {
      primaryAction = `<button type="button" class="ma-action ma-action-primary" data-ma-save-original onclick="window.saveIgOriginalCurrent('${esc(item.id)}')">保存原图</button>`;
    } else if (item.url) {
      primaryAction = `<button type="button" class="ma-action ma-action-primary" onclick="window.copyMediaArchiveLink('${esc(item.id)}')">复制链接</button>`;
    }
    const xhsSearch = item.platform === 'xiaohongshu'
      ? `<button type="button" class="ma-action" onclick="window.copyMediaArchiveTitle()">复制标题</button>` : '';
    const favLabel = fav ? '已收藏' : '本地收藏';
    box.innerHTML = `<div class="ma-modal-panel" role="dialog" aria-modal="true" aria-label="物料详情">
      <div class="ma-modal-head">
        <strong class="ma-modal-title">
          <button type="button" class="ma-modal-filter" title="只看该平台" onclick="window.filterMediaArchiveBy('platform','${esc(item.platform)}')">${esc(platform)}</button>
          ${item.member ? `<span class="ma-modal-title-sep">·</span><button type="button" class="ma-modal-filter" title="只看该账号" onclick="window.filterMediaArchiveBy('member','${esc(item.member)}')">${esc(memberName)}</button>` : ''}
        </strong>
        <span class="ma-modal-nav">
          <button type="button" class="ma-detail-step" aria-label="上一条" title="上一条" ${prevDisabled ? 'disabled' : ''} onclick="window.stepMediaArchiveDetail(-1)">‹</button>
          <span class="ma-detail-pager-count">${esc(pagerText)}</span>
          <button type="button" class="ma-detail-step" aria-label="下一条" title="下一条" ${nextDisabled ? 'disabled' : ''} onclick="window.stepMediaArchiveDetail(1)">›</button>
          <button type="button" class="ma-modal-close" onclick="window.closeMediaArchiveDetail()" aria-label="关闭">✕</button>
        </span>
      </div>
      <div class="ma-detail-body">
        ${detailMediaHtml(item)}
        <div class="ma-detail-meta">
          <span>${esc(item.date)}</span><span>·</span><span>${esc(memberName)}</span><span>·</span><span>${esc(platform)}</span>
          ${item.url ? `<button type="button" class="ma-inline-link" onclick="window.openMediaArchiveLink('${esc(item.id)}')" title="打开原帖">原帖链接 ↗</button>` : ''}
        </div>
        ${item.source ? `<div class="ma-detail-meta ma-detail-source">发布账号：${esc(item.source)}</div>` : ''}
        <p class="ma-detail-desc">${esc(item.desc)}</p>
        ${visibleTags.length ? `<div class="ma-detail-tags">${tags}</div>` : ''}
        ${musicCapsuleHtml(item)}
        <div class="ma-detail-actions">
          <button type="button" class="ma-action ma-fav-toggle${fav ? ' is-on' : ''}" data-ma-fav="${esc(item.id)}" aria-pressed="${fav ? 'true' : 'false'}" onclick="window.toggleMediaFav('${esc(item.id)}', this)">
            ${favIconSvg()}${favLabel}
          </button>
          ${primaryAction}
          ${item.url && igState.kind !== 'none' ? `<button type="button" class="ma-action" onclick="window.copyMediaArchiveLink('${esc(item.id)}')">复制链接</button>` : ''}
          <button type="button" class="ma-action" onclick="window.shareMediaArchive('${esc(item.id)}')">${shareIconSvg()}分享深链</button>
          <button type="button" class="ma-action${inBasket ? ' is-on' : ''}" onclick="window.toggleMediaArchiveBasket('${esc(item.id)}'); window.renderMediaArchiveDetail('${esc(item.id)}')">${inBasket ? '移出备选篮' : '加入备选篮'}</button>
          ${xhsSearch}
        </div>
        <div class="ma-detail-pager">
          <button type="button" class="ma-action" ${prevDisabled ? 'disabled' : ''} onclick="window.stepMediaArchiveDetail(-1)">上一条</button>
          <span>${esc(pagerText)}</span>
          <button type="button" class="ma-action" ${nextDisabled ? 'disabled' : ''} onclick="window.stepMediaArchiveDetail(1)">下一条</button>
        </div>
      </div>
    </div>`;
    box.classList.remove('hidden');
    document.body.classList.add('travel-modal-open');
    syncCarouselUi();
    bindDetailCarousel(box);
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
      const hero = box && box.querySelector('.ma-carousel-img');
      if (hero) hero.style.viewTransitionName = 'ma-cover';
    });
    const reset = () => {
      cardImg.style.viewTransitionName = '';
      const hero = document.querySelector('#ma-detail-modal .ma-carousel-img');
      if (hero) hero.style.viewTransitionName = '';
    };
    transition.finished.then(reset).catch(reset);
  }

  function musicCapsuleHtml(item) {
    if (typeof window.matchMusicForItem !== 'function' || typeof window.preloadMusicArchive !== 'function') return '';
    window.preloadMusicArchive();
    const hits = window.matchMusicForItem(item) || [];
    if (!hits.length) return '';
    const pills = hits.map(song => `<button type="button" class="ma-music-pill" onclick="window.openMediaArchiveDetail('${esc(item.id)}'); window.openMusicArchive('${esc(song.id)}')">${esc(song.title)}</button>`).join('');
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
      if (typeof showToast === 'function') showToast(ok ? '标题已复制，去小红书粘贴搜索' : '复制失败，请手动选择标题');
    });
  }

  function openBasket() {
    const box = ensureBasketModal();
    const items = Array.from(basket).map(findItem).filter(Boolean);
    box.innerHTML = `<div class="ma-modal-panel" role="dialog" aria-modal="true" aria-label="剪辑备选篮">
      <div class="ma-modal-head">
        <strong>剪辑备选篮 (${items.length})</strong>
        <button type="button" class="ma-modal-close" onclick="window.closeMediaArchiveBasket()" aria-label="关闭">✕</button>
      </div>
      <div class="ma-basket-body">
        ${items.length ? items.map(item => `<div class="ma-basket-item">
          <div class="ma-basket-main">
            <strong>${esc(item.date)} · ${esc(MEMBER_LABEL[item.member] || item.member || '')}</strong>
            <span>${esc(item.desc.slice(0, 56))}${item.desc.length > 56 ? '…' : ''}</span>
          </div>
          <button type="button" class="ma-chip" onclick="window.toggleMediaArchiveBasket('${esc(item.id)}'); window.openMediaArchiveBasket()">移除</button>
        </div>`).join('') : '<div class="ma-empty">备选篮还是空的，点封面进详情把素材收进来。</div>'}
      </div>
      <div class="ma-basket-actions">
        <button type="button" class="ma-action" onclick="window.copyMediaArchiveBasket()">一键复制素材清单</button>
        <button type="button" class="ma-action" onclick="window.clearMediaArchiveBasket()">清空备选篮</button>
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
      if (typeof showToast === 'function') showToast(ok ? '素材清单已复制' : '复制失败，请重试');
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
    if (btn) btn.textContent = `备选篮 (${basketCount()})`;
  }

  function renderDetail(id) {
    if (detailId === id) openDetail(id);
  }

  function syncDetailFavBtn(btn, on) {
    if (!btn) return;
    btn.classList.toggle('is-on', on);
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    btn.innerHTML = `${favIconSvg()}${on ? '已收藏' : '本地收藏'}`;
  }

  window.toggleMediaFav = function (id, btn) {
    const key = String(id || '');
    if (!key) return;
    const on = !state.favs.has(key);
    if (on) state.favs.add(key); else state.favs.delete(key);
    saveFavs();
    syncDetailFavBtn(btn || document.querySelector(`#ma-detail-modal [data-ma-fav="${key}"]`), on);
    updateStatusRow();
    if (typeof showToast === 'function') showToast(on ? '已加入本地收藏' : '已取消本地收藏');
  };

  window.toggleMediaFavOnly = function () {
    state.favOnly = !state.favOnly;
    resetMonths();
    closeDetail();
    render();
    if (state.favOnly && typeof showToast === 'function') {
      const count = filteredItems().length;
      showToast(count ? `只看本地收藏（${count} 条）` : '本地收藏还是空的');
    }
  };

  function shareUrlOf(id) {
    try {
      const u = new URL(location.href);
      u.searchParams.set('media', String(id));
      u.hash = '';
      return u.toString();
    } catch (e) {
      return location.href;
    }
  }

  window.copyMediaArchiveLink = function (id) {
    const item = findItem(id);
    if (!item || !item.url) return;
    copyText(item.url).then(ok => {
      if (typeof showToast === 'function') showToast(ok ? '原帖链接已复制' : '复制失败，请手动复制链接');
    });
  };

  window.shareMediaArchive = function (id) {
    const link = shareUrlOf(id);
    copyText(link).then(ok => {
      if (typeof showToast === 'function') showToast(ok ? '分享深链已复制' : '复制失败，请手动复制链接');
    });
  };

  function openDeepLinkIfNeeded() {
    let id = '';
    try {
      const u = new URL(location.href);
      id = u.searchParams.get('media') || '';
      if (!id && /^#media-/.test(location.hash)) id = decodeURIComponent(location.hash.slice(7));
    } catch (e) { id = ''; }
    if (!id) return;
    const modalOpen = () => {
      const modal = document.getElementById('ma-detail-modal');
      return Boolean(modal) && !modal.classList.contains('hidden');
    };
    const openNow = () => {
      if (modalOpen()) return true;
      if (typeof window.switchMainTab !== 'function' || !findItem(id)) return false;
      window.switchMainTab('daily');
      window.setDailySubTab('archive');
      if (findItem(id)) openDetail(id);
      return modalOpen();
    };
    let tries = 0;
    const tryOpen = () => {
      tries += 1;
      if (openNow()) return;
      if (!state.loaded && !state.loading && !state.error) loadData();
      if (tries < 100) setTimeout(tryOpen, 150);
    };
    setTimeout(tryOpen, 0);
    // 兜底：若主应用首屏初始化稍后覆盖了子标签/弹层，再纠正一次
    [600, 1400].forEach(delay => setTimeout(() => {
      if (!modalOpen() && findItem(id)) openNow();
      else if (modalOpen()) {
        const active = document.querySelector('#daily-subtabs [data-daily-subtab].is-active');
        if (active && active.dataset.dailySubtab !== 'archive') window.setDailySubTab('archive');
      }
    }, delay));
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
    let next = ['materials', 'archive', 'press'].includes(tab) ? tab : 'materials';
    if (next === 'press' && !(typeof canEditContent === 'function' && canEditContent())) next = 'materials';
    document.querySelectorAll('#daily-subtabs [data-daily-subtab]').forEach(btn => {
      btn.classList.toggle('is-active', btn.dataset.dailySubtab === next);
    });
    const materials = document.getElementById('oner-daily-root');
    const archive = document.getElementById('media-archive-root');
    const press = document.getElementById('press-archive-root');
    const headerActions = document.getElementById('daily-header-actions');
    if (materials) materials.classList.toggle('hidden', next !== 'materials');
    if (archive) archive.classList.toggle('hidden', next !== 'archive');
    if (press) press.classList.toggle('hidden', next !== 'press');
    if (headerActions) headerActions.classList.toggle('hidden', next === 'archive' || next === 'press');
    if (next === 'archive') {
      if (!state.loaded) loadData();
      else render();
    } else if (next === 'press') {
      if (typeof window.renderPressArchive === 'function') window.renderPressArchive();
    } else if (typeof renderOnerDaily === 'function') {
      renderOnerDaily();
    }
    try { if (typeof refreshSegmentedThumbs === 'function') setTimeout(refreshSegmentedThumbs, 30); } catch (e) { /* ignore */ }
    updateBackTop();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  window.setMediaArchiveMember = function (key) { state.member = key || 'all'; resetMonths(); render(); };
  window.setMediaArchivePlatform = function (key) {
    const k = key || 'all';
    state.platform = (k === 'all' || state.platform === k) ? 'all' : k;
    resetMonths();
    render();
  };
  window.setMediaArchiveSort = function (key) {
    const k = ['newest', 'earliest', 'random'].includes(key) ? key : 'newest';
    state.sort = k;
    if (k === 'random') state.randomSeed = (state.randomSeed + 7919 + Math.floor(Math.random() * 100000)) >>> 0;
    resetMonths();
    render();
  };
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
  window.clearMediaArchiveTags = function () {
    state.tags = new Set();
    resetMonths();
    updateResults();
  };
  window.toggleMediaArchiveTagsExpand = function () { state.tagsExpanded = !state.tagsExpanded; updateResults(); };
  window.filterByMediaArchiveTag = function (tag) {
    const key = String(tag || '');
    if (key) state.tags.add(key);
    state.tagsExpanded = true;
    resetMonths();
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
    state.sort = 'newest';
    state.favOnly = false;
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
            showToast(ok ? '关键词已复制，点主页顶部搜索框粘贴即可' : '已打开主页，请手动输入关键词搜索');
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
      if (typeof showToast === 'function') showToast(ok ? '关键词已复制，可去主页粘贴搜索' : '复制失败，请手动复制');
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

  // ================= 全站长列表回顶部 + 滚动自动加载 =================
  function ensureBackTop() {
    let btn = document.getElementById('ma-backtop');
    if (btn) return btn;
    btn = document.createElement('button');
    btn.id = 'ma-backtop';
    btn.type = 'button';
    btn.className = 'ma-backtop hidden';
    btn.setAttribute('aria-label', '回到顶部');
    btn.setAttribute('title', '回到顶部');
    btn.textContent = '↑';
    btn.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));
    document.body.appendChild(btn);
    return btn;
  }

  function watchVisibility() {
    const root = document.getElementById('media-archive-root');
    if (root && !root.dataset.maWatched) {
      root.dataset.maWatched = '1';
      new MutationObserver(updateBackTop).observe(root, { attributes: true, attributeFilter: ['class'] });
    }
    const daily = document.getElementById('view-daily-page');
    if (daily && !daily.dataset.maWatched) {
      daily.dataset.maWatched = '1';
      new MutationObserver(updateBackTop).observe(daily, { attributes: true, attributeFilter: ['class'] });
    }
  }

  function archiveVisible() {
    const root = document.getElementById('media-archive-root');
    if (!root || root.classList.contains('hidden')) return false;
    const daily = document.getElementById('view-daily-page');
    if (daily && daily.classList.contains('hidden')) return false;
    return true;
  }

  function updateBackTop() {
    const visible = archiveVisible();
    document.body.classList.toggle('ma-wall-active', visible);
    const btn = ensureBackTop();
    const show = window.scrollY > Math.max(480, window.innerHeight * 0.8);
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

  setTimeout(openDeepLinkIfNeeded, 300);

  window.addEventListener('resize', () => { window.requestAnimationFrame(syncLiveTickerScroll); }, { passive: true });
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    const detail = document.getElementById('ma-detail-modal');
    const basketBox = document.getElementById('ma-basket-modal');
    if (detail && !detail.classList.contains('hidden')) closeDetail();
    else if (basketBox && !basketBox.classList.contains('hidden')) closeBasket();
  });
})();
