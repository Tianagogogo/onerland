/* ================= 🎵 演出歌单：2018-2026 全站歌单库 ================= */
// 数据来源：assets/setlists.json（由《ONER演出歌曲汇总 2018-2026.xlsx》离线生成）
// 纯静态、按需加载：进站不请求，第一次点「歌单」才拉一次（约 70KB），不消耗 Supabase 额度。
(function () {
  const DATA_URL = 'assets/setlists.json?v=20261226_2334';
  const CACHE_KEY = 'onerland_setlist_db_v1';
  let dbPromise = null;
  let dbCache = null;
  let activeDetailShow = null;
  let activeTab = 'shows';
  let query = '';
  let onlyUnheard = false;
  let unlockFilter = 'all';
  let sortMode = '';
  let songCategory = 'all';
  let adminShowsCache = null;

  function esc(text) {
    return String(text == null ? '' : text).replace(/[&<>"']/g, ch => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[ch]));
  }

  // Sweet Punch 歌名统一为「中文+英文」连写（与应援词库 / 歌单库同名）
  const SWEET_PUNCH_TITLE_ALIASES = {
    '木瓜papaya': '木瓜Papaya', '木瓜(papaya)': '木瓜Papaya', '木瓜': '木瓜Papaya',
    '芭乐guava': '芭乐Guava', '芭乐(guava)': '芭乐Guava', '芭乐': '芭乐Guava',
    '黑刺d200': '黑刺D200', '黑刺d200(durian)': '黑刺D200', '黑刺': '黑刺D200',
    '冰椰coconut': '冰椰Coconut', '冰椰(coconut)': '冰椰Coconut', '冰椰': '冰椰Coconut',
    '禁果forbidden': '禁果Forbidden', '禁果(forbidden)': '禁果Forbidden', '禁果': '禁果Forbidden',
    '红hawthorn': '红Hawthorn', '红(hawthorn)': '红Hawthorn',
    '月光之泪grape': '月光之泪Grape', '月光之泪(grape)': '月光之泪Grape', '月光之泪': '月光之泪Grape'
  };
  function normalizeSweetPunchTitle(value) {
    const raw = String(value == null ? '' : value).trim();
    if (!raw) return '';
    const key = raw.toLowerCase().replace(/\s+/g, '').replace(/（/g, '(').replace(/）/g, ')');
    return SWEET_PUNCH_TITLE_ALIASES[key] || raw;
  }

  function normTitle(text) {
    return String(text || '').replace(/[\s·・\-—_()（）【】\[\]|/]/g, '').toLowerCase();
  }

  // ===== 想听歌单共用曲库：曲目 key / 三类分区均从 assets/setlists.json 的 songs 派生 =====
  // 注意：scripts/sync-song-catalog.mjs 使用同一套 FNV-1a 规则与分类规则生成云端目录白名单。
  const SONG_CATEGORY_LABELS = { group: '团曲', solo: '单人', duo: '双人' };
  const SONG_TYPE_LABELS = { group: '团曲', solo: '单人', duo: '双人', limited: '限定' };
  const SONG_MEMBER_NAMES = ['岳岳', '木子洋', '灵超'];
  // 已下架曲目：按源标签从曲库标准化阶段剔除，旧缓存同样生效。
  const RETIRED_SONG_TAGS = ['卜凡solo'];
  // 已完成确认的双人曲代号映射；成员标签不再包含已离开成员。
  const SONG_DUO_CODE_MAP = {
    '21': ['木子洋', '岳岳'],
    '24': ['木子洋', '灵超'],
    '41': ['灵超', '岳岳']
  };
  function setlistSongKey(title) {
    const norm = String(title == null ? '' : title).replace(/\s+/g, ' ').trim();
    let h = 0x811c9dc5;
    for (let i = 0; i < norm.length; i++) {
      h ^= norm.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return 'song_' + h.toString(16).padStart(8, '0');
  }
  function setlistSongCategory(tag) {
    const t = String(tag || '').trim();
    if (!t || /^(团歌|族歌)/.test(t)) return 'group';
    if (/solo$/i.test(t)) return 'solo';
    if (/双人曲|x|跨代合作/i.test(t)) return 'duo';
    return 'group';
  }
  // 面向「想听歌单」的曲目类型与成员归属：
  // 团曲 / 单人 / 双人 / 限定；单人从 tag 直接取成员，双人取明确组合，缺失时标待确认。
  function setlistSongTypeInfo(tag) {
    const t = String(tag || '').trim();
    if (/限定/.test(t)) {
      return { type: 'limited', typeLabel: SONG_TYPE_LABELS.limited, members: [], combo: '', comboMembers: [], comboPending: false, memberPending: false, rawTag: t };
    }
    if (/solo$/i.test(t)) {
      const member = t.replace(/solo$/i, '').trim();
      const known = SONG_MEMBER_NAMES.includes(member);
      return {
        type: 'solo', typeLabel: SONG_TYPE_LABELS.solo,
        members: known ? [member] : [], combo: '', comboMembers: [],
        comboPending: false, memberPending: !known, rawTag: t
      };
    }
    if (/双人曲/.test(t)) {
      const code = t.replace(/双人曲/g, '').trim();
      const mapped = Array.isArray(SONG_DUO_CODE_MAP[code]) ? SONG_DUO_CODE_MAP[code].slice() : [];
      const pending = !mapped.length || mapped.some(name => !SONG_MEMBER_NAMES.includes(name));
      return {
        type: 'duo', typeLabel: SONG_TYPE_LABELS.duo,
        members: mapped.filter(name => SONG_MEMBER_NAMES.includes(name)),
        combo: mapped.length ? mapped.join(' × ') : '', comboMembers: mapped,
        comboPending: pending, memberPending: false, rawTag: t
      };
    }
    if (/[x×]/i.test(t)) {
      const parts = t.split(/[x×]/i).map(part => part.trim()).filter(Boolean);
      if (parts.length >= 2) {
        return {
          type: 'duo', typeLabel: SONG_TYPE_LABELS.duo,
          members: parts.filter(name => SONG_MEMBER_NAMES.includes(name)),
          combo: parts.join(' × '), comboMembers: parts,
          comboPending: false, memberPending: false, rawTag: t
        };
      }
    }
    if (/跨代合作/.test(t)) {
      return { type: 'duo', typeLabel: SONG_TYPE_LABELS.duo, members: [], combo: '', comboMembers: [], comboPending: true, memberPending: false, rawTag: t };
    }
    return { type: 'group', typeLabel: SONG_TYPE_LABELS.group, members: [], combo: '', comboMembers: [], comboPending: false, memberPending: false, rawTag: t };
  }
  function buildSongLibrary() {
    const list = [];
    const seen = new Set();
    ((dbCache && dbCache.songs) || []).forEach(s => {
      const title = normalizeSweetPunchTitle(s && s.title);
      if (!title) return;
      const key = setlistSongKey(title);
      if (seen.has(key)) return;
      seen.add(key);
      const category = setlistSongCategory(s.tag);
      const typeInfo = setlistSongTypeInfo(s.tag);
      list.push({
        key,
        title,
        tag: String(s.tag || ''),
        category,
        categoryLabel: SONG_CATEGORY_LABELS[category],
        type: typeInfo.type,
        typeLabel: typeInfo.typeLabel,
        members: typeInfo.members,
        combo: typeInfo.combo,
        comboMembers: typeInfo.comboMembers,
        comboPending: typeInfo.comboPending,
        memberPending: typeInfo.memberPending,
        count: Number(s.count || 0),
        lastDate: String(s.lastDate || '').slice(0, 10),
        lastShow: String(s.lastShow || '')
      });
    });
    return list;
  }
  async function loadSetlistSongLibrary() {
    await loadDb();
    mergeCloudSetlists();
    return buildSongLibrary();
  }
  window.loadSetlistSongLibrary = loadSetlistSongLibrary;
  window.getSetlistSongLibrarySync = () => buildSongLibrary();
  window.setlistSongKey = setlistSongKey;
  window.setlistSongCategory = setlistSongCategory;
  window.setlistSongTypeInfo = setlistSongTypeInfo;

  /** 跨数据源匹配用：去掉首尾空格与全部中英文符号，只留字母数字汉字 */
  function matchKey(text) {
    // 曲名后的括注（安可/双人曲版本/合作等）一律不单列，按前面的歌名累计
    const raw = String(text == null ? '' : text)
      .replace(/（[^（）]*）\s*$/, '')
      .replace(/\([^()]*\)\s*$/, '')
      .trim();
    return raw.replace(/[^\p{L}\p{N}]/gu, '').toLowerCase();
  }

  function dayDiff(a, b) {
    const pa = Date.parse(String(a) + 'T00:00:00Z');
    const pb = Date.parse(String(b) + 'T00:00:00Z');
    if (isNaN(pa) || isNaN(pb)) return NaN;
    return Math.round((pa - pb) / 86400000);
  }

  function cloudShows() {
    try {
      if (typeof AppState === 'undefined') return [];
      return [].concat(AppState.cloudTickets || [], AppState.cloudArchives || []);
    } catch (e) { return []; }
  }

  function canEditSetlist() {
    try { return typeof canEditContent === 'function' && canEditContent(); } catch (e) { return false; }
  }

  /** 云端 meta.setlist 优先：同场覆盖静态表，没有的场次补进库 */
  function mergeCloudSetlists() {
    if (!dbCache) return;
    allAdminShows().forEach(raw => {
      const songs = Array.isArray(raw.setlist) ? raw.setlist.filter(Boolean).map(normalizeSweetPunchTitle) : [];
      if (!songs.length) return;
      const date = String(raw.date || '').slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
      const t = normTitle(raw.title);
      const c = normTitle(raw.city);
      const hit = dbCache.shows.find(x => x.date === date && t && (normTitle(x.title) === t || normTitle(x.title).includes(t) || t.includes(normTitle(x.title))))
        || dbCache.shows.find(x => x.date === date && c && normTitle(x.city) === c)
        || dbCache.shows.find(x => x.date === date);
      if (hit) {
        hit.songs = songs.slice();
        hit.fromCloud = true;
        if (raw.cloudId != null) hit.cloudId = raw.cloudId;
      } else {
        dbCache.shows.push({ date, title: String(raw.title || ''), city: String(raw.city || ''), songs: songs.slice(), fromCloud: true, cloudId: raw.cloudId });
      }
    });
    dbCache.shows.sort((a, b) => String(b.date).localeCompare(String(a.date)));
    rarityMapCache = null;
  }

  /** 管理态：演出库里还没有歌单、且已经演过的场次 */
  function pendingShows() {
    if (!canEditSetlist()) return [];
    const now = new Date();
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const out = [];
    const seen = new Set();
    allAdminShows().forEach(raw => {
      if (String(raw.status || '') === 'canceled') return;
      const date = String(raw.date || '').slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > today) return;
      if (Array.isArray(raw.setlist) && raw.setlist.length) return;
      if (findSetlistShow({ date, title: raw.title, city: raw.city, venue: raw.venue })) return;
      const key = date + '|' + normTitle(raw.title);
      if (seen.has(key)) return;
      seen.add(key);
      out.push({ date, title: String(raw.title || ''), city: String(raw.city || ''), venue: String(raw.venue || ''), cloudId: raw.cloudId });
    });
    return out.sort((a, b) => b.date.localeCompare(a.date));
  }

  /** 解析云端原始行（tickets.payload）：标题 | 分段 | meta JSON */
  function parseRawShow(raw) {
    if (!raw || raw.id == null) return null;
    let meta = {};
    const rawPlat = String(raw.platform || '');
    try {
      if (rawPlat.startsWith('ARCHIVE:')) meta = JSON.parse(rawPlat.slice(8)) || {};
      else if (rawPlat.startsWith('META:')) meta = JSON.parse(rawPlat.slice(5)) || {};
      else if (rawPlat.trim().startsWith('{')) meta = JSON.parse(rawPlat) || {};
    } catch (e) { meta = {}; }
    const parts = String(raw.title || '').split('|');
    const date = String(meta.date || parts[3] || '').slice(0, 10);
    return {
      cloudId: raw.id,
      date,
      title: String(parts[2] || meta.theme || '').trim(),
      city: String(meta.city || ''),
      venue: String(meta.venue || ''),
      status: String(meta.status || ''),
      setlist: Array.isArray(meta.setlist) ? meta.setlist.filter(Boolean).map(normalizeSweetPunchTitle) : []
    };
  }

  /** 管理态下多拉一次全量演出（用于找“还没录歌单”的场次），只在需要补录时发生 */
  async function ensureAdminShows() {
    if (!canEditSetlist() || adminShowsCache) return;
    try {
      const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/oner_public_shows`, {
        method: 'POST',
        headers: typeof OnerSupabaseConfig !== 'undefined' ? OnerSupabaseConfig.getHeaders() : SB_HEADERS,
        body: '{}',
        cache: 'no-store'
      });
      if (!res.ok) return;
      const data = await res.json();
      const list = (Array.isArray(data) ? data : []).map(item => (item && item.payload) ? item.payload : item)
        .map(parseRawShow).filter(Boolean);
      if (list.length) adminShowsCache = list;
    } catch (e) { /* 管理态下拉取失败就退回 AppState */ }
  }

  function allAdminShows() {
    if (adminShowsCache && adminShowsCache.length) return adminShowsCache;
    return cloudShows().map(raw => ({
      cloudId: raw.cloudId,
      date: String(raw.date || '').slice(0, 10),
      title: String(raw.title || ''),
      city: String(raw.city || ''),
      venue: String(raw.venue || ''),
      status: String(raw.status || ''),
      setlist: Array.isArray(raw.setlist) ? raw.setlist : []
    }));
  }

  async function loadDb() {
    if (dbCache) return dbCache;
    if (dbPromise) return dbPromise;
    dbPromise = (async () => {
      try {
        const res = await fetch(DATA_URL, { cache: 'force-cache' });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        dbCache = normalizeDb(data);
        try { localStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), data: dbCache })); } catch (e) { /* ignore */ }
        return dbCache;
      } catch (e) {
        // 离线兜底：本机上次成功加载的副本
        try {
          const raw = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
          if (raw && raw.data) { dbCache = normalizeDb(raw.data); return dbCache; }
        } catch (err) { /* ignore */ }
        throw e;
      } finally {
        dbPromise = null;
      }
    })();
    return dbPromise;
  }

  function normalizeDb(data) {
    const shows = Array.isArray(data && data.shows) ? data.shows.map(s => ({
      date: String(s.date || '').slice(0, 10),
      title: String(s.title || ''),
      city: String(s.city || ''),
      songs: Array.isArray(s.songs) ? s.songs.filter(Boolean) : []
    })).filter(s => s.date && s.songs.length).sort((a, b) => b.date.localeCompare(a.date)) : [];
    const songs = Array.isArray(data && data.songs) ? data.songs.map(s => ({
      title: String(s.title || ''),
      count: Number(s.count || 0),
      lastDate: String(s.lastDate || '').slice(0, 10),
      lastShow: String(s.lastShow || ''),
      tag: String(s.tag || '')
    })).filter(s => s.title && !RETIRED_SONG_TAGS.includes(String(s.tag || '').trim())) : [];
    return { shows, songs };
  }

  /** 晚会 / 直播类：录制日期与库里登记日期常差半个月以上，按名字手工挂到对应歌单 */
  const SETLIST_ALIASES = [
    { dbDate: '2026-01-27', dbTitle: '山东卫视春节联欢晚会', slDate: '2026-01-21', slTitle: '山东卫视马年春晚' },
    { dbDate: '2024-02-08', dbTitle: '川渝春节联欢晚会', slDate: '2026-02-08', slTitle: '川渝春晚' },
    { dbDate: '2024-02-08', dbTitle: '川渝又一年 幸福更向前', slDate: '2026-02-08', slTitle: '川渝春晚' }
  ];

  function findByAlias(meta, date) {
    const t = normTitle(meta.title);
    const alias = SETLIST_ALIASES.find(a => a.dbDate === date
      && (normTitle(a.dbTitle) === t || t.includes(normTitle(a.dbTitle)) || normTitle(a.dbTitle).includes(t)));
    if (!alias) return null;
    return dbCache.shows.find(s => s.date === alias.slDate
      && (normTitle(s.title) === normTitle(alias.slTitle)
        || normTitle(s.title).includes(normTitle(alias.slTitle))
        || normTitle(alias.slTitle).includes(normTitle(s.title)))) || null;
  }

  /** 场次 → 歌单：先按日期收口，再按演出名、城市贴合 */
  function findSetlistShow(meta) {
    if (!dbCache || !meta) return null;
    const date = String(meta.date || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
    const aliased = findByAlias(meta, date);
    if (aliased) return aliased;
    let cands = dbCache.shows.filter(s => s.date === date);
    if (!cands.length) {
      const t0 = normTitle(meta.title);
      const c0 = normTitle(meta.city);
      // ① 差 1 天：演出名或城市对得上才借
      const near = dbCache.shows.filter(s => Math.abs(dayDiff(s.date, date)) === 1);
      const pick = near.find(s => {
        const st = normTitle(s.title);
        return (t0 && st && (st === t0 || st.includes(t0) || t0.includes(st)))
          || (c0 && normTitle(s.city) === c0);
      });
      if (pick) return pick;
      // ② 同名场次（晚会录制 / 播出差几周）：45 天内且名字互相包含
      const week = dbCache.shows.filter(s => t0 && Math.abs(dayDiff(s.date, date)) <= 45);
      return week.find(s => {
        const st = normTitle(s.title);
        return st && t0.length >= 3 && st.length >= 3 && (st.includes(t0) || t0.includes(st));
      }) || null;
    }
    if (cands.length === 1) return cands[0];
    const t = normTitle(meta.title);
    const c = normTitle(meta.city);
    return cands.find(s => normTitle(s.title) === t)
      || cands.find(s => t && (normTitle(s.title).includes(t) || t.includes(normTitle(s.title))))
      || cands.find(s => c && normTitle(s.city) === c)
      || cands[0];
  }

  function myFootprints() {
    try {
      if (typeof window.getUnifiedFootprintList === 'function') return window.getUnifiedFootprintList() || [];
    } catch (e) { /* ignore */ }
    return (typeof AppState !== 'undefined' && Array.isArray(AppState.footprints)) ? AppState.footprints : [];
  }

  /** 我现场听过的歌：用本机足迹逐一匹配歌单后汇总 */
  function buildHeardStats() {
    const perSong = new Map();
    const seenShows = new Set();
    const matchedShows = [];
    myFootprints().forEach(f => {
      const hit = findSetlistShow(f);
      if (!hit) return;
      const key = `${hit.date}|${hit.title}`;
      if (seenShows.has(key)) return;
      seenShows.add(key);
      matchedShows.push(hit);
      hit.songs.forEach(song => {
        const prev = perSong.get(song) || { title: song, times: 0, shows: [] };
        prev.times += 1;
        prev.shows.push(hit);
        perSong.set(song, prev);
      });
    });
    const list = Array.from(perSong.values()).sort((a, b) => b.times - a.times || a.title.localeCompare(b.title));
    return { list, shows: matchedShows, heardCount: list.length, totalSongs: dbCache ? dbCache.songs.length : 0 };
  }

  // ================= 稀有现场 / 应援宝典联动 =================
  let rarityMapCache = null;

  /** 每首歌在全站往期歌单里的总出现次数 */
  function rarityMap() {
    if (rarityMapCache) return rarityMapCache;
    const map = new Map();
    if (dbCache) {
      (dbCache.shows || []).forEach(show => {
        const seen = new Set();
        (show.songs || []).forEach(song => {
          const key = matchKey(song);
          if (!key || seen.has(key)) return;
          seen.add(key);
          map.set(key, (map.get(key) || 0) + 1);
        });
      });
      (dbCache.songs || []).forEach(s => {
        const key = matchKey(s.title);
        if (!key) return;
        const total = Number(s.count || 0);
        if (total > (map.get(key) || 0)) map.set(key, total);
      });
    }
    rarityMapCache = map;
    return map;
  }

  /** 曲名简称兜底：「造乐者」→「造乐者Producer」这类中英混排基曲 */
  function resolveSongKey(title) {
    const key = matchKey(title);
    if (!key) return key;
    const map = rarityMap();
    if (map.has(key)) return key;
    let hit = '';
    map.forEach((_, k) => {
      if (hit || k.length < 3 || key.length < 3) return;
      if (k.startsWith(key) || key.startsWith(k)) hit = k;
    });
    return hit || key;
  }

  function songTotalTimes(title) {
    return rarityMap().get(resolveSongKey(title)) || 0;
  }

  /** 不参与稀有度排名的曲目（按 tag 标记，比如成员 solo 纪念曲） */
  const RANK_EXCLUDE_TAGS = [];

  function isRankExcluded(title) {
    const key = matchKey(title);
    if (!key || !dbCache || !Array.isArray(dbCache.songs)) return false;
    const hit = dbCache.songs.find(s => matchKey(s.title) === key);
    return !!(hit && RANK_EXCLUDE_TAGS.includes(String(hit.tag || '').trim()));
  }

  function isRareSong(title) {
    if (isRankExcluded(title)) return false;
    const total = songTotalTimes(title);
    return total > 0 && total <= 2;
  }

  function rareBadgeHtml(title, times) {
    return (times > 0 && isRareSong(title)) ? '<span class="setlist-rare-badge" title="全站仅唱过 1～2 次">稀有现场</span>' : '';
  }

  let chantFallbackList = [];
  let chantFallbackPromise = null;
  /** 应援曲库云端未就绪时，用静态快照补齐歌名可点入口 */
  function ensureChantFallback() {
    try {
      if (typeof window.getChantSongs === 'function' && (window.getChantSongs() || []).length) return Promise.resolve();
    } catch (e) { /* ignore */ }
    if (chantFallbackList.length) return Promise.resolve();
    if (chantFallbackPromise) return chantFallbackPromise;
    chantFallbackPromise = fetch('assets/chants_fallback.json', { cache: 'force-cache' })
      .then(res => res.ok ? res.json() : [])
      .then(data => {
        const list = Array.isArray(data) ? data : (Array.isArray(data && data.songs) ? data.songs : []);
        chantFallbackList = list.filter(x => x && x.id && x.title);
      })
      .catch(() => {})
      .finally(() => { chantFallbackPromise = null; });
    return chantFallbackPromise;
  }

  /** 应援宝典曲目索引（按去符号曲名匹配） */
  function chantSongIndex() {
    const map = new Map();
    const add = list => {
      (Array.isArray(list) ? list : []).forEach(song => {
        const key = matchKey(song && song.title);
        if (key && !map.has(key)) map.set(key, song);
      });
    };
    try {
      add(typeof window.getChantSongs === 'function' ? (window.getChantSongs() || []) : []);
    } catch (e) { /* ignore */ }
    if (chantFallbackList.length) add(chantFallbackList);
    return map;
  }

  function findChantSong(title) {
    const key = matchKey(title);
    if (!key) return null;
    const map = chantSongIndex();
    if (map.has(key)) return map.get(key);
    let hit = null;
    map.forEach((song, k) => {
      if (hit || k.length < 2 || key.length < 2) return;
      if (k.includes(key) || key.includes(k)) hit = song;
    });
    return hit;
  }

  function chantBtnHtml(title) {
    const song = findChantSong(title);
    if (!song) return '';
    return `<button type="button" class="setlist-chant-link" title="打开应援宝典「${esc(song.title)}」" onclick="event.stopPropagation(); window.__openChantFromSetlist('${esc(String(song.id))}')">练应援</button>`;
  }

  /** 歌名点进应援词：有应援宝典曲目时返回可点击按钮，没有则保持普通文本 */
  function songNameHtml(title, badgeHtml) {
    const chant = findChantSong(title);
    const inner = `${esc(title)}${badgeHtml || ''}`;
    if (!chant) return `<span class="setlist-song-name">${inner}</span>`;
    return `<button type="button" class="setlist-song-name setlist-song-link" title="查看「${esc(chant.title)}」应援词" onclick="event.stopPropagation(); window.__openChantFromSetlist('${esc(String(chant.id))}')">${inner}</button>`;
  }

  /** 歌单直达应援宝典：关弹窗 → 切到应援页 → 打开对应曲目 */
  window.__openChantFromSetlist = function (songId) {
    closeSetlistLibrary();
    if (typeof window.switchMainTab !== 'function' || typeof window.openChantSong !== 'function') return;
    window.switchMainTab('chant');
    setTimeout(() => { try { window.openChantSong(String(songId || '')); } catch (e) { /* ignore */ } }, 60);
  };

  /** 明信片用：统计某个日期区间内现场听过的曲目与稀有解锁 */
  window.onerlandSetlistPeriodHighlights = function (start, end) {
    if (!dbCache) return null;
    const from = String(start || '').slice(0, 10);
    const to = String(end || '').slice(0, 10);
    if (!from || !to) return null;
    const perSong = new Map();
    const seenShows = new Set();
    myFootprints().forEach(f => {
      const date = String(f.date || f.showDate || '').slice(0, 10);
      if (!date || date < from || date > to) return;
      const hit = findSetlistShow(f);
      if (!hit) return;
      const key = `${hit.date}|${hit.title}`;
      if (seenShows.has(key)) return;
      seenShows.add(key);
      (hit.songs || []).forEach(song => {
        const k = matchKey(song);
        if (!k) return;
        const prev = perSong.get(k) || { title: song, times: 0 };
        prev.times += 1;
        perSong.set(k, prev);
      });
    });
    if (!perSong.size) return null;
    const list = Array.from(perSong.values());
    const top = list.slice().sort((a, b) => b.times - a.times)[0] || null;
    const rare = list.filter(item => item.times > 0 && isRareSong(item.title)).map(item => item.title);
    return { top, rare, songs: list.length, shows: seenShows.size };
  };

  window.onerlandSetlistReady = function () { return Boolean(dbCache); };

  // ================= 弹窗 =================
  function ensureModal() {
    let box = document.getElementById('setlist-modal');
    if (box) return box;
    box = document.createElement('div');
    box.id = 'setlist-modal';
    box.className = 'setlist-modal hidden';
    box.innerHTML = `<div class="setlist-panel" role="dialog" aria-modal="true" aria-label="演出歌单库">
      <div class="setlist-head">
        <strong id="setlist-title">演出歌单库</strong>
        <button type="button" class="setlist-close" onclick="closeSetlistLibrary()" aria-label="关闭">✕</button>
      </div>
      <div class="setlist-tabs" id="setlist-tabs">
        <button type="button" data-setlist-tab="shows" class="setlist-tab is-active">场次歌单</button>
        <button type="button" data-setlist-tab="heard" class="setlist-tab">我听过的歌</button>
        <button type="button" data-setlist-tab="songs" class="setlist-tab">全部歌曲</button>
      </div>
      <div class="setlist-search-row">
        <input id="setlist-search" type="search" placeholder="搜歌名 / 演出名 / 城市" class="setlist-search" />
        <label id="setlist-unheard-wrap" class="setlist-check hidden"><input type="checkbox" id="setlist-unheard" /> 只看没听过的</label>
      </div>
      <div id="setlist-stat" class="setlist-stat"></div>
      <div id="setlist-body" class="setlist-body"></div>
    </div>`;
    document.body.appendChild(box);
    box.addEventListener('click', event => { if (event.target === box) closeSetlistLibrary(); });
    box.querySelector('#setlist-tabs').addEventListener('click', event => {
      const btn = event.target.closest('[data-setlist-tab]');
      if (!btn) return;
      activeTab = btn.dataset.setlistTab;
      query = '';
      const input = document.getElementById('setlist-search');
      if (input) input.value = '';
      render();
    });
    box.querySelector('#setlist-search').addEventListener('input', event => {
      query = String(event.target.value || '').trim().toLowerCase();
      render();
    });
    box.querySelector('#setlist-unheard').addEventListener('change', event => {
      onlyUnheard = Boolean(event.target.checked);
      render();
    });
    return box;
  }

  function creditTag() {
    return '<span class="setlist-credit">· 歌单统计数据来源：樱杏子</span>';
  }

  function setTabs() {
    document.querySelectorAll('#setlist-tabs [data-setlist-tab]').forEach(btn => {
      btn.classList.toggle('is-active', btn.dataset.setlistTab === activeTab);
    });
    const unheardWrap = document.getElementById('setlist-unheard-wrap');
    if (unheardWrap) unheardWrap.classList.toggle('hidden', activeTab !== 'songs' && activeTab !== 'heard');
  }

  function render() {
    const body = document.getElementById('setlist-body');
    const stat = document.getElementById('setlist-stat');
    const title = document.getElementById('setlist-title');
    if (!body || !dbCache) return;
    activeDetailShow = null;
    setTabs();
    if (activeTab === 'shows') {
      if (title) title.textContent = `场次歌单（${dbCache.shows.length} 场）`;
      const rows = dbCache.shows.filter(s => {
        if (!query) return true;
        return `${s.date} ${s.title} ${s.city} ${s.songs.join(' ')}`.toLowerCase().includes(query);
      });
      if (stat) stat.innerHTML = `共 ${dbCache.shows.length} 场演出有歌单记录，按日期从近到远排列；点任意一场看当天唱了什么。${creditTag()}`;
      const editable = canEditSetlist();
      const pending = pendingShows();
      const pendingHtml = (editable && pending.length && !query) ? `
        <div class="setlist-pending-head">待补录（${pending.length} 场）：点「＋」按当天实唱录进去</div>
        ${pending.map(p => `<button type="button" class="setlist-show-row is-pending" data-setlist-fill="${esc(p.date)}|${esc(p.title)}">
          <span class="setlist-show-date">${esc(p.date)}</span>
          <span class="setlist-show-main"><strong>${esc(p.title)}</strong><em>${esc(p.city || '')}${p.venue ? ' · ' + esc(p.venue) : ''}</em></span>
          <span class="setlist-show-count setlist-fill-pill">＋ 补录</span>
        </button>`).join('')}` : '';
      body.innerHTML = pendingHtml + (rows.length ? rows.map(s => {
        const hit = findSetlistShow({ date: s.date, title: s.title, city: s.city });
        const mine = hit && isMyShow(s);
        return `<button type="button" class="setlist-show-row${mine ? ' is-mine' : ''}${s.fromCloud ? ' is-cloud' : ''}" data-setlist-show="${esc(s.date)}|${esc(s.title)}">
          <span class="setlist-show-date">${esc(s.date)}</span>
          <span class="setlist-show-main"><strong>${esc(s.title)}</strong><em>${esc(s.city || '')}${mine ? ' · 你去过' : ''}${s.fromCloud ? ' · 站内补录' : ''}${(s.guests && s.guests.length) ? ' · 嘉宾 ' + s.guests.map(esc).join(' / ') : ''}</em></span>
          <span class="setlist-show-count">${s.songs.length} 首${editable ? '<span class="setlist-edit-pill" data-setlist-edit="1" title="修改这一场歌单">改</span>' : ''}</span>
        </button>`;
      }).join('') : `<p class="setlist-empty">没有匹配的场次。</p>`);
      body.querySelectorAll('[data-setlist-fill]').forEach(btn => {
        btn.onclick = () => {
          const [date, ...rest] = btn.dataset.setlistFill.split('|');
          openSetlistEditor({ date, title: rest.join('|'), city: '', songs: [] });
        };
      });
      body.querySelectorAll('[data-setlist-show]').forEach(btn => {
        btn.onclick = event => {
          const [date, ...rest] = btn.dataset.setlistShow.split('|');
          const title = rest.join('|');
          if (editable && event.target.closest('[data-setlist-edit]')) {
            const show = dbCache.shows.find(s => s.date === date && s.title === title);
            if (show) openSetlistEditor(show);
            return;
          }
          const show = dbCache.shows.find(s => s.date === date && s.title === title);
          if (show) renderShowDetail(show);
        };
      });
      return;
    }
    if (activeTab === 'songs') {
      const heard = buildHeardStats();
      const heardMap = new Map();
      heard.list.forEach(h => {
        const key = matchKey(h.title);
        if (key) heardMap.set(key, (heardMap.get(key) || 0) + h.times);
      });
      const timesOf = s => heardMap.get(matchKey(s.title)) || 0;
      const totalSongs = dbCache.songs.length;
      const unlockedCount = dbCache.songs.filter(s => timesOf(s) > 0).length;
      if (title) title.textContent = `全部歌曲（${dbCache.songs.length} 首）`;
      let rows = dbCache.songs.slice();
      if (songCategory !== 'all') rows = rows.filter(s => setlistSongCategory(s.tag) === songCategory);
      if (unlockFilter === 'unlocked') rows = rows.filter(s => timesOf(s) > 0);
      if (unlockFilter === 'unheard' || onlyUnheard) rows = rows.filter(s => !timesOf(s));
      if (query) rows = rows.filter(s => `${s.title} ${s.lastShow} ${s.tag}`.toLowerCase().includes(query));
      // 不参与排名的曲目统一垫底，不占稀有/常唱顺序
      const rankOf = s => (isRankExcluded(s.title) ? 1 : 0);
      if (sortMode === 'rare') rows.sort((a, b) => rankOf(a) - rankOf(b) || a.count - b.count || a.title.localeCompare(b.title));
      else if (sortMode === 'hot') rows.sort((a, b) => rankOf(a) - rankOf(b) || b.count - a.count || a.title.localeCompare(b.title));
      if (stat) stat.innerHTML = `共 ${totalSongs} 首有演唱记录 · 已解锁 <b>${unlockedCount}</b> / ${totalSongs} 首${creditTag()}`;
      const unlockPills = [['all', '全部'], ['unlocked', '已解锁'], ['unheard', '遗珠未听']]
        .map(([key, label]) => `<button type="button" class="setlist-unlock-pill${unlockFilter === key ? ' is-active' : ''}" data-setlist-unlock="${key}">${label}</button>`).join('');
      const sortPills = [['rare', '稀有优先'], ['hot', '常唱优先']]
        .map(([key, label]) => `<button type="button" class="setlist-unlock-pill${sortMode === key ? ' is-active' : ''}" data-setlist-sort="${key}">${label}</button>`).join('');
      const catPills = [['all', '全部曲目'], ['group', '团曲'], ['solo', '单人'], ['duo', '双人']]
        .map(([key, label]) => `<button type="button" class="setlist-unlock-pill${songCategory === key ? ' is-active' : ''}" data-setlist-cat="${key}">${label}</button>`).join('');
      const pills = `<div class="setlist-filter-sticky"><div class="setlist-unlock-pills setlist-cat-pills" role="group" aria-label="歌单分类">${catPills}</div><div class="setlist-unlock-pills">${unlockPills}<span class="setlist-pill-sep"></span>${sortPills}</div></div>`;
      body.innerHTML = pills + (rows.length ? rows.map(s => {
        const times = timesOf(s);
        return `<div class="setlist-song-row is-two-line${times ? ' is-heard' : ' is-locked'}">
          <span class="setlist-song-main">
            ${songNameHtml(s.title, rareBadgeHtml(s.title, s.count))}
            <span class="setlist-song-meta">共唱 ${s.count} 次${s.lastDate ? ` · ${esc(s.lastDate)} ${esc(s.lastShow)}` : ''}</span>
          </span>
          <span class="setlist-song-side">
            <span class="setlist-song-mine">${times ? `你听过 ${times} 次` : '还没听过'}</span>
            ${chantBtnHtml(s.title)}
          </span>
        </div>`;
      }).join('') : `<p class="setlist-empty">没有匹配的歌曲。</p>`);
      body.querySelectorAll('[data-setlist-unlock]').forEach(btn => {
        btn.onclick = () => { unlockFilter = btn.dataset.setlistUnlock; render(); };
      });
      body.querySelectorAll('[data-setlist-cat]').forEach(btn => {
        btn.onclick = () => { songCategory = btn.dataset.setlistCat; render(); };
      });
      body.querySelectorAll('[data-setlist-sort]').forEach(btn => {
        btn.onclick = () => { sortMode = sortMode === btn.dataset.setlistSort ? '' : btn.dataset.setlistSort; render(); };
      });
      return;
    }
    // heard
    const heard = buildHeardStats();
    if (title) title.textContent = '我听过的歌';
    let rows = heard.list.slice();
    if (query) rows = rows.filter(s => s.title.toLowerCase().includes(query));
    if (onlyUnheard) rows = [];
    const unheard = dbCache.songs.filter(s => !heard.list.some(h => h.title === s.title));
    if (stat) {
      stat.innerHTML = (heard.shows.length
        ? `按本机足迹匹配到 ${heard.shows.length} 场歌单，覆盖 ${heard.heardCount}/${heard.totalSongs} 首歌。`
        : '本机还没有可匹配的足迹：去「足迹」点亮看过的场次，这里就会自动算出你现场听过哪些歌。') + creditTag();
    }
    if (!rows.length && !onlyUnheard) {
      body.innerHTML = `<p class="setlist-empty">还没有匹配到现场记录。</p>`;
      return;
    }
    const listHtml = rows.map(s => `<div class="setlist-song-row is-two-line is-heard">
        <span class="setlist-song-main">
          ${songNameHtml(s.title, rareBadgeHtml(s.title, s.times))}
          <span class="setlist-song-meta">${s.shows.length} 场 · ${s.shows.slice(0, 3).map(x => esc(x.date.slice(5))).join(' / ')}${s.shows.length > 3 ? ' …' : ''}</span>
        </span>
        <span class="setlist-song-side">
          <span class="setlist-song-mine">听过 ${s.times} 次</span>
          ${chantBtnHtml(s.title)}
        </span>
      </div>`).join('');
    const unheardHtml = (onlyUnheard ? unheard : []).map(s => `<div class="setlist-song-row is-two-line is-locked">
        <span class="setlist-song-main">
          ${songNameHtml(s.title)}
          <span class="setlist-song-meta">共唱 ${s.count} 次${s.lastDate ? ` · ${esc(s.lastDate)}` : ''}</span>
        </span>
        <span class="setlist-song-side">
          <span class="setlist-song-mine">还没听过</span>
          ${chantBtnHtml(s.title)}
        </span>
      </div>`).join('');
    body.innerHTML = listHtml + unheardHtml;
  }

  function isMyShow(show) {
    return myFootprints().some(f => {
      if (String(f.date || '').slice(0, 10) !== show.date) return false;
      const t = normTitle(f.title);
      return !t || t === normTitle(show.title) || t.includes(normTitle(show.title)) || normTitle(show.title).includes(t);
    });
  }

  function renderShowDetail(show) {
    const body = document.getElementById('setlist-body');
    const stat = document.getElementById('setlist-stat');
    const title = document.getElementById('setlist-title');
    if (!body || !show) return;
    activeDetailShow = show;
    if (title) title.textContent = `${show.date} · ${show.title}`;
    const guestTxt = (show.guests && show.guests.length) ? ` · 嘉宾 ${show.guests.map(esc).join(' / ')}` : '';
    if (stat) stat.innerHTML = `${show.city ? show.city + ' · ' : ''}共 ${show.songs.length} 首${guestTxt}${isMyShow(show) ? ' · 这场你在现场' : ''}${creditTag()}`;
    const heard = buildHeardStats();
    const timesMap = new Map(heard.list.map(h => [h.title, h.times]));
    body.innerHTML = `<button type="button" class="setlist-back" onclick="window.__setlistBack && window.__setlistBack()">‹ 返回列表</button>
      ${canEditSetlist() ? `<button type="button" class="setlist-detail-edit" onclick="window.openSetlistEditor && window.openSetlistEditor(${esc(JSON.stringify({ date: show.date, title: show.title, city: show.city || '', songs: show.songs }))})">修改本场歌单</button>` : ''}
      <ol class="setlist-songs">${show.songs.map((song, i) => {
        const total = songTotalTimes(song);
        const mine = timesMap.get(song) || 0;
        return `<li><span class="setlist-idx">${i + 1}</span>
          ${songNameHtml(song, rareBadgeHtml(song, mine))}
          <span class="setlist-song-meta">${total ? `史唱 ${total} 次` : ''}${mine ? ` · 你听过 ${mine} 次` : ''}</span>
          ${chantBtnHtml(song)}</li>`;
      }).join('')}</ol>`;
  }

  window.__setlistBack = () => { activeTab = 'shows'; render(); };

  // ================= 管理态：补录 / 修改歌单 =================
  function findCloudShowByKey(date, title) {
    const t = normTitle(title);
    return cloudShows().find(x => String(x.date || '').slice(0, 10) === date
        && (normTitle(x.title) === t || normTitle(x.title).includes(t) || t.includes(normTitle(x.title))))
      || cloudShows().find(x => String(x.date || '').slice(0, 10) === date);
  }

  async function readTicketRow(id) {
    const url = `${SUPABASE_URL}/rest/v1/tickets?id=eq.${encodeURIComponent(id)}&select=id,title,platform,url,ticket_time&limit=1`;
    const res = await fetch(url, {
      headers: typeof OnerSupabaseConfig !== 'undefined' ? OnerSupabaseConfig.getHeaders() : SB_HEADERS,
      cache: 'no-store'
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const rows = await res.json();
    return Array.isArray(rows) ? rows[0] : null;
  }

  /** 把歌单写回这条演出的 meta.setlist（走 /api/admin，需管理态） */
  async function saveSetlist(meta, songs) {
    if (!canEditSetlist()) throw new Error('请先用管理员口令解锁');
    if (typeof adminApi !== 'function') throw new Error('管理接口未加载');
    const raw = findCloudShowByKey(meta.date, meta.title);
    const id = meta.cloudId != null ? meta.cloudId : (raw ? raw.cloudId : null);
    if (id == null) throw new Error('找不到这场演出的云端记录');
    const row = await readTicketRow(id);
    if (!row) throw new Error('云端记录读取失败');
    const rawPlat = String(row.platform || '');
    let prefix = 'META:';
    let jsonText = '';
    if (rawPlat.startsWith('ARCHIVE:')) { prefix = 'ARCHIVE:'; jsonText = rawPlat.slice(8); }
    else if (rawPlat.startsWith('META:')) { prefix = 'META:'; jsonText = rawPlat.slice(5); }
    else if (rawPlat.trim().startsWith('{')) { prefix = 'META:'; jsonText = rawPlat; }
    let metaObj = {};
    try { metaObj = JSON.parse(jsonText || '{}') || {}; } catch (e) { metaObj = {}; }
    metaObj.setlist = songs.slice();
    const payload = { title: row.title, platform: prefix + JSON.stringify(metaObj) };
    if (row.url != null) payload.url = row.url;
    if (row.ticket_time != null) payload.ticket_time = row.ticket_time;
    await adminApi('updateTicket', payload, id);
    if (raw) raw.setlist = songs.slice();
    return id;
  }

  function renderEditor(meta) {
    const body = document.getElementById('setlist-body');
    const stat = document.getElementById('setlist-stat');
    const title = document.getElementById('setlist-title');
    if (!body) return;
    if (title) title.textContent = `歌单录入 · ${meta.date}`;
    if (stat) stat.textContent = `${meta.city ? meta.city + ' · ' : ''}${meta.title}　一行一首，保存后全站即时生效。`;
    body.innerHTML = `<button type="button" class="setlist-back" onclick="window.__setlistBack && window.__setlistBack()">‹ 返回列表</button>
      <div class="setlist-editor">
        <textarea id="setlist-editor-text" class="setlist-editor-text" spellcheck="false" placeholder="每行一首歌名，例如：&#10;九天狂龙&#10;To The Top">${esc((meta.songs || []).join('\n'))}</textarea>
        <div class="setlist-editor-actions">
          <button type="button" class="setlist-editor-save" onclick="window.__setlistSave && window.__setlistSave()">保存歌单</button>
          <button type="button" class="setlist-editor-cancel" onclick="window.__setlistBack && window.__setlistBack()">取消</button>
          <span id="setlist-editor-msg" class="setlist-editor-msg"></span>
        </div>
      </div>`;
    window.__setlistEditorMeta = meta;
  }

  window.__setlistSave = async () => {
    const meta = window.__setlistEditorMeta;
    const ta = document.getElementById('setlist-editor-text');
    const msg = document.getElementById('setlist-editor-msg');
    if (!meta || !ta) return;
    const songs = String(ta.value || '').split(/\n+/).map(s => s.trim()).filter(Boolean);
    if (!songs.length) { if (msg) msg.textContent = '至少写一首歌'; return; }
    if (msg) msg.textContent = '保存中…';
    try {
      await saveSetlist(meta, songs);
      if (msg) msg.textContent = '已保存';
      dbCache = null;
      try { await loadDb(); } catch (e) { /* ignore */ }
      mergeCloudSetlists();
      renderShowDetail({ date: meta.date, title: meta.title, city: meta.city, songs: songs.slice() });
    } catch (e) {
      if (msg) msg.textContent = '保存失败：' + (e && e.message ? e.message : e);
    }
  };

  function openSetlistEditor(show) {
    renderEditor({
      date: show.date,
      title: show.title,
      city: show.city || '',
      songs: (findSetlistShow(show) || {}).songs || show.songs || [],
      cloudId: show.cloudId
    });
  }
  window.openSetlistEditor = openSetlistEditor;

  async function openSetlistLibrary(targetShow) {
    const box = ensureModal();
    box.classList.remove('hidden');
    try {
      await loadDb();
    } catch (e) {
      const body = document.getElementById('setlist-body');
      if (body) body.innerHTML = `<p class="setlist-empty">歌单库加载失败，请稍后重试。</p>`;
      return;
    }
    activeTab = 'shows';
    query = '';
    onlyUnheard = false;
    songCategory = 'all';
    mergeCloudSetlists();
    const input = document.getElementById('setlist-search');
    if (input) input.value = '';
    const check = document.getElementById('setlist-unheard');
    if (check) check.checked = false;
    render();
    if (targetShow) {
      const hit = findSetlistShow(targetShow);
      if (hit) renderShowDetail(hit);
    }
    // 应援曲名加载完成后补上歌名点击链接，不要求用户先打开应援页
    const refreshChantLinks = () => {
      const currentBox = document.getElementById('setlist-modal');
      if (!currentBox || currentBox.classList.contains('hidden')) return;
      if (activeDetailShow) renderShowDetail(activeDetailShow);
      else render();
    };
    ensureChantFallback().then(refreshChantLinks).catch(() => {});
    if (typeof window.loadChantSongs === 'function') {
      Promise.resolve(window.loadChantSongs(false)).then(refreshChantLinks).catch(() => {});
    }
    if (canEditSetlist()) {
      // 管理态补录场次后台拉取，不阻塞歌单弹窗首屏
      ensureAdminShows().then(() => {
        mergeCloudSetlists();
        if (!document.querySelector('#setlist-body .setlist-back')) render();
      }).catch(() => {});
    }
  }
  window.openSetlistLibrary = openSetlistLibrary;

  function closeSetlistLibrary() {
    const box = document.getElementById('setlist-modal');
    if (box) box.classList.add('hidden');
  }
  window.closeSetlistLibrary = closeSetlistLibrary;

  const SETLIST_ICON = '<svg class="sp-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18V5l10-2v13"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/></svg>';

  /** 足迹档案卡片用：有歌单才生成按钮 */
  function setlistPillHtml(meta) {
    if (!dbCache) return '';
    const hit = findSetlistShow(meta);
    if (!hit) return '';
    return `<button type="button" title="查看这一场的演出歌单" onclick="event.stopPropagation(); openSetlistLibrary({date:'${esc(hit.date)}',title:'${esc(hit.title)}',city:'${esc(hit.city)}'})" class="plan-chip setlist-pill">${SETLIST_ICON}歌单 ${hit.songs.length} 首</button>`;
  }
  window.setlistPillHtml = setlistPillHtml;

  /** 演出页 v2 时间轴：每场都有歌单入口，待补场次也保留入口 */
  function setlistEntryButtonHtml(meta, opts) {
    const m = meta || {};
    const hit = dbCache ? findSetlistShow(m) : null;
    const date = String((hit && hit.date) || m.date || '').slice(0, 10);
    const title = String((hit && hit.title) || m.title || '');
    const city = String((hit && hit.city) || m.city || '');
    const label = hit
      ? `歌单 ${hit.songs.length} 首`
      : (dbCache ? '歌单待补' : (opts && opts.compact ? '歌单' : '歌单库'));
    return `<button type="button" class="sp-setlist-btn" title="查看这一场的演出歌单" onclick="event.stopPropagation(); openSetlistLibrary({date:'${esc(date)}',title:'${esc(title)}',city:'${esc(city)}'})">${SETLIST_ICON}<span>${esc(label)}</span></button>`;
  }
  window.setlistEntryButtonHtml = setlistEntryButtonHtml;

  /** 音乐档案双向联动：某首歌在歌单库里唱过哪些场次 */
  function getSetlistShowsForSong(title) {
    if (!dbCache || !Array.isArray(dbCache.shows)) return [];
    const key = matchKey(normalizeSweetPunchTitle(title));
    if (!key) return [];
    // 应援曲名与歌单曲名经常中英顺序/括注不同（如 Yellow (黄金精神) ↔ 黄金精神Yellow），做包含兜底
    const keyMatch = song => {
      const sk = matchKey(normalizeSweetPunchTitle(song));
      if (!sk) return false;
      if (sk === key) return true;
      return key.length >= 3 && sk.length >= 3 && (sk.includes(key) || key.includes(sk));
    };
    const out = [];
    const seen = new Set();
    dbCache.shows.forEach(show => {
      const songs = Array.isArray(show && show.songs) ? show.songs : [];
      if (!songs.some(keyMatch)) return;
      const k = `${show.date}|${show.title}`;
      if (seen.has(k)) return;
      seen.add(k);
      out.push({ date: String(show.date || '').slice(0, 10), title: String(show.title || ''), city: String(show.city || ''), count: songs.length });
    });
    out.sort((a, b) => b.date.localeCompare(a.date));
    return out;
  }
  window.getSetlistShowsForSong = getSetlistShowsForSong;

  /** 确保歌单库已加载（音乐档案首次打开时调用） */
  window.ensureSetlistLoaded = function () {
    if (dbCache) return Promise.resolve(dbCache);
    return loadDb().then(db => { try { mergeCloudSetlists(); } catch (e) { /* ignore */ } return db; });
  };

  // 预加载歌单数据，供演出卡片上的「🎵 歌单 N 首」胶囊使用
  let setlistPreloaded = false;
  function preloadSetlist() {
    if (setlistPreloaded) return;
    setlistPreloaded = true;
    loadDb().then(() => {
      document.dispatchEvent(new CustomEvent('onerland:setlist-ready'));
    }).catch(() => { /* 静默失败，打开弹窗时再兜底 */ });
  }
  window.ensureSetlistReady = preloadSetlist;
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => setTimeout(preloadSetlist, 900));
  } else {
    setTimeout(preloadSetlist, 900);
  }

  document.addEventListener('keydown', event => {
    const box = document.getElementById('setlist-modal');
    if (!box || box.classList.contains('hidden')) return;
    if (event.key === 'Escape') closeSetlistLibrary();
  });

  // 空闲预载歌单库（静态文件，约 70KB）：让足迹卡片上能直接出现「🎵 歌单」入口
  function preload() {
    loadDb().catch(() => {});
  }
  if (document.readyState === 'complete') {
    if ('requestIdleCallback' in window) requestIdleCallback(preload, { timeout: 5000 });
    else setTimeout(preload, 3000);
  } else {
    window.addEventListener('load', () => {
      if ('requestIdleCallback' in window) requestIdleCallback(preload, { timeout: 5000 });
      else setTimeout(preload, 3000);
    });
  }
})();
