/* ================= 音乐档案页 v2（2026-12-30 全量官方发行版）· 管理员试用 =================
   - 访客不启用：window.openMusicArchive 继续走原音乐档案弹窗
   - 管理员试用：全屏页面式音乐档案，收录 ONER / 岳岳 / 木子洋 / 灵超 官方发行曲目
   - 无音频、无播放条；每首直接跳网易云 / QQ 音乐 / 汽水音乐原曲链接，站内不播放
   - 应援宝典 19 首带歌词/应援词的曲目继续保留应援跟读、应援宝典与物料联动 */
(function () {
  'use strict';

  const TRIAL_KEY = 'onerland_music_v2_admin_trial_v1';
  const ARCHIVE_URL = 'assets/music-archive.json';
  const ALBUM_COVERS_URL = 'assets/album-covers.json';
  const LIVE_URL = 'assets/live-setlists.json';
  const MV_CACHE_KEY = 'onerland_music_v2_mv_bvid_cache_v1';
  const MV_CACHE_TTL = 10 * 60 * 1000;
  const MODES = [['archive', '曲目档案'], ['live', '直播歌单']];
  const MEMBERS = [
    ['all', '全部'],
    ['oner', 'ONER'],
    ['yue', '岳岳'],
    ['muzi', '木子洋'],
    ['ling', '灵超']
  ];
  const KINDS = [
    ['all', '全部'],
    ['album', '专辑'],
    ['single', '单曲'],
    ['chant', '应援词']
  ];
  const MEMBER_LABELS = { oner: 'ONER', yue: '岳岳', muzi: '木子洋', ling: '灵超' };
  const ALIAS_OWNERS = { 'BC221': 'ONER', 'TheSeer': '岳岳', '宇宙使者': '木子洋', 'LING': '灵超', 'free soul': '灵超' };
  const ALIAS_OPTIONS = {
    all: [['all', '全部'], ['TheSeer', 'TheSeer'], ['宇宙使者', '宇宙使者'], ['LING', 'LING'], ['free soul', 'free soul'], ['BC221', 'BC221']],
    oner: [['all', '全部'], ['BC221', 'BC221']],
    yue: [['all', '全部'], ['TheSeer', 'TheSeer']],
    muzi: [['all', '全部'], ['宇宙使者', '宇宙使者']],
    ling: [['all', '全部'], ['LING', 'LING'], ['free soul', 'free soul']]
  };
  const KIND_TITLES = {
    all: ['曲目档案', '按专辑分组 · 官方发行全收录'],
    album: ['专辑', '收录多首曲目的专辑'],
    single: ['单曲', '独立单曲 / 单曲专辑'],
    chant: ['应援词', '带应援词标记的曲目']
  };
  const COVER_PALETTES = [
    ['#1d2741', '#7b3f5e'],
    ['#1c2d3a', '#2d6a78'],
    ['#2d2144', '#7b4c97'],
    ['#3a2220', '#a4533a'],
    ['#1d2f2a', '#3d7a63'],
    ['#252340', '#5662a5'],
    ['#3b2438', '#9b4f6e'],
    ['#222c36', '#65758a']
  ];

  const state = {
    songs: [],
    loaded: false,
    loading: false,
    open: false,
    mode: 'archive',
    member: 'all',
    alias: 'all',
    kind: 'all',
    query: '',
    expandedAlbums: new Set(),
    livePlaylists: [],
    liveLoaded: false,
    liveLoading: false,
    liveError: false,
    liveMember: 'all',
    liveQuery: '',
    expandedLive: new Set(),
    detailId: '',
    setlistLoaded: false,
    setlistPending: false,
    practice: null,
    albumCovers: {},
    albumCoversLoading: null,
    mvRows: [],
    mvBySong: {},
    mvLoaded: false,
    mvLoading: false
  };

  let legacyOpenMusicArchive = null;

  function mvAdminAllowed() {
    try {
      if (typeof homeV5AdminAllowed === 'function') return homeV5AdminAllowed();
      return Boolean(typeof AppState !== 'undefined' && AppState && (AppState.isAdmin || AppState.isAdminPasswordVerified));
    } catch (e) { return false; }
  }

  function mvToolMode() {
    try { return typeof isToolMode === 'function' && isToolMode(); } catch (e) { return false; }
  }

  function mvTrialStored() {
    try { return localStorage.getItem(TRIAL_KEY); } catch (e) { return ''; }
  }

  function mvTrialEnabled() {
    if (mvToolMode()) return false;
    if (mvAdminAllowed()) return mvTrialStored() !== '0';
    return true;
  }

  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, ch => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[ch]));
  }

  function toast(msg) {
    if (typeof showToast === 'function') showToast(msg);
  }

  const MV_ICONS = {
    music: '<path d="M9 18V5l10-2v13"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/>',
    album: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.4"/><path d="M12 3a9 9 0 0 1 9 9"/>',
    mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3M8 21h8"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    list: '<path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/>',
    play: '<path d="m8 5 11 7-11 7V5Z"/>',
    reset: '<path d="M4 12a8 8 0 1 0 2.4-5.7L4 8.7"/><path d="M4 4v5h5"/>',
    close: '<path d="m6 6 12 12M18 6 6 18"/>',
    back: '<path d="m15 6-6 6 6 6"/>',
    chevron: '<path d="m9 6 6 6-6 6"/>',
    external: '<path d="M14 4h6v6M20 4l-9 9M10 6H5a1 1 0 0 0-1 1v12a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-5"/>',
    image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="m4 17 5-5 3 3 3-3 5 5"/>',
    book: '<path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3Z"/><path d="M8 20a3 3 0 0 1 0-6h11"/>',
    vote: '<path d="M4 20h16"/><path d="M7 20v-6M12 20V6M17 20v-9"/>',
    heart: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.6-7 10-7 10Z"/>'
  };

  function mvIcon(name) {
    return `<svg class="mv-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${MV_ICONS[name] || MV_ICONS.music}</svg>`;
  }

  function hashStr(raw) {
    let h = 2166136261;
    const s = String(raw || '');
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    return h >>> 0;
  }

  function paletteOf(raw) {
    return COVER_PALETTES[hashStr(raw || 'ONER') % COVER_PALETTES.length];
  }

  function coverKeyOf(raw) {
    return String(raw || '').replace(/[\t\r\n]+/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
  }

  function normalizeAlbumCovers(data) {
    const out = {};
    const src = (data && data.covers && typeof data.covers === 'object') ? data.covers : (data || {});
    Object.keys(src || {}).forEach(key => {
      const item = src[key];
      const url = typeof item === 'string' ? item : (item && item.url);
      if (!url || !/^https?:\/\//i.test(String(url))) return;
      out[coverKeyOf(key)] = {
        url: String(url),
        title: String((item && item.title) || key),
        source: String((item && item.source) || ''),
        platform: String((item && item.platform) || '')
      };
    });
    return out;
  }

  function loadAlbumCovers() {
    if (state.albumCoversLoading) return state.albumCoversLoading;
    state.albumCoversLoading = fetch(ALBUM_COVERS_URL, { cache: 'no-cache' })
      .then(res => { if (!res.ok) throw new Error(`HTTP ${res.status}`); return res.json(); })
      .then(data => {
        state.albumCovers = normalizeAlbumCovers(data);
        if (state.open) render();
        return state.albumCovers;
      })
      .catch(() => state.albumCovers || {});
    return state.albumCoversLoading;
  }

  function coverUrlOf(song) {
    const key = coverKeyOf((song && (song.album || song.title)) || '');
    if (!key) return '';
    const hit = state.albumCovers[key];
    return hit ? hit.url : '';
  }

  function coverOf(song, size) {
    const url = coverUrlOf(song);
    const sizeClass = size || 'sm';
    if (url) {
      return `<span class="mv-cover mv-cover--${sizeClass} mv-cover--photo"><img class="mv-cover-img" src="${esc(url)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer"></span>`;
    }
    return `<span class="mv-cover mv-cover--${sizeClass} mv-cover--missing" aria-label="暂无封面"><span class="mv-cover-missing-label">暂无封面</span></span>`;
  }

  function parseChantLines(content) {
    const out = [];
    String(content || '').replace(/\r/g, '').split('\n').forEach(raw => {
      const t = raw.trim();
      if (!t) return;
      let singer = '';
      let body = t;
      const m = t.match(/^([^：:]{1,8})[：:]\s*(.*)$/);
      if (m) {
        const who = m[1].trim();
        if (/^(?:岳岳|木子洋|灵超|合|全员|ONER|All|ALL)$/.test(who)) {
          singer = who;
          body = m[2].trim();
        }
      }
      if (!body) return;
      out.push({ singer, text: body, chant: /【[^】]+】|\[[^\]]+\]/.test(body) });
    });
    return out;
  }

  function normalizeSong(raw, idx) {
    if (!raw || !raw.id || !raw.title) return null;
    const content = String(raw.content || '');
    const mappedLines = Array.isArray(raw.lines) && raw.lines.length
      ? raw.lines.map(line => ({
          singer: String(line.singer || ''),
          text: String(line.text || line.plain || ''),
          chant: Boolean(line.chant) || /【[^】]+】|\[[^\]]+\]/.test(String(line.text || ''))
        })).filter(line => line.text)
      : [];
    const lines = mappedLines.length ? mappedLines : parseChantLines(content);
    const title = String(raw.title).replace(/[\t\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
    const album = String(raw.album || '').trim();
    const release = String(raw.release || '').trim();
    const yearMatch = release.match(/(20\d{2})/);
    return {
      id: String(raw.id),
      title,
      album,
      release,
      year: yearMatch ? yearMatch[1] : '',
      member: String(raw.member || 'oner'),
      memberLabel: String(raw.memberLabel || MEMBER_LABELS[raw.member] || 'ONER'),
      alias: String(raw.alias || ''),
      role: String(raw.role || raw.memberLabel || 'ONER'),
      neId: String(raw.neId || ''),
      qqMid: String(raw.qqMid || ''),
      qsId: String(raw.qsId || ''),
      tags: Array.isArray(raw.tags) ? raw.tags.map(String).filter(Boolean) : [],
      content,
      lines,
      hasChant: lines.some(l => l.chant) || /【[^】]+】|\[[^\]]+\]/.test(content),
      chantId: String(raw.chantId || ''),
      legacyIds: raw.chantId ? [String(raw.chantId)] : [],
      order: Number(raw.order) || (idx || 0)
    };
  }

  function normalizeList(list) {
    const rows = (Array.isArray(list) ? list : []).map((raw, idx) => normalizeSong(raw, idx)).filter(Boolean);
    return rows.sort((a, b) => {
      if (a.release !== b.release) return (b.release || '').localeCompare(a.release || '');
      return a.order - b.order;
    });
  }

  function loadSongs() {
    if (state.loaded) return Promise.resolve(state.songs);
    if (state.loading) return Promise.resolve(state.songs);
    state.loading = true;
    render();
    return fetch(`${ARCHIVE_URL}?t=${Date.now()}`, { cache: 'no-store' })
      .then(res => { if (!res.ok) throw new Error(`HTTP ${res.status}`); return res.json(); })
      .then(data => {
        const list = Array.isArray(data) ? data : (Array.isArray(data && data.songs) ? data.songs : []);
        state.songs = normalizeList(list);
        state.loaded = true;
        state.loading = false;
        rebuildMvMap();
        render();
        return state.songs;
      })
      .catch(() => {
        state.loaded = true;
        state.loading = false;
        rebuildMvMap();
        render();
        return [];
      });
  }

  /* ---------- 曲目 MV：联动物料库 B 站 BV ---------- */
  function mvNormText(value) {
    let text = String(value || '');
    try { text = text.normalize('NFKC'); } catch (e) { /* ignore */ }
    return text.toLowerCase().replace(/[^0-9a-z\u4e00-\u9fff]+/g, '');
  }

  function mvNormalizeBvid(value) {
    const m = String(value || '').match(/bv[0-9a-z]{10}/i);
    if (!m) return '';
    return `BV${m[0].slice(2)}`;
  }

  function mvQuotedTokens(title) {
    const tokens = [];
    const re = /[《【「"“]([^》】」"”]{1,30})[》】」"”]/g;
    let m;
    while ((m = re.exec(String(title || '')))) {
      const token = mvNormText(m[1]);
      if (token) tokens.push(token);
    }
    return tokens;
  }

  function mvNormalizeRows(list) {
    const rows = Array.isArray(list) ? list : [];
    return rows.filter(r => r && (!r.category || String(r.category).trim() === 'MV')).map(r => ({
      id: String(r.id || ''),
      title: String(r.title || '').trim(),
      bvid: mvNormalizeBvid(r.bvid),
      p: Math.max(1, Number(r.page_num || r.p || 1) || 1),
      startSec: Math.max(0, Number(r.start_sec || r.t || 0) || 0),
      date: String(r.episode_date || '')
    })).filter(r => r.bvid);
  }

  function mvReadCache() {
    try {
      const cached = JSON.parse(localStorage.getItem(MV_CACHE_KEY) || 'null');
      if (cached && Date.now() - Number(cached.at || 0) < MV_CACHE_TTL && Array.isArray(cached.rows)) {
        return mvNormalizeRows(cached.rows);
      }
    } catch (e) { /* ignore */ }
    return null;
  }

  function mvWriteCache(rows) {
    if (!rows || !rows.length) return;
    try { localStorage.setItem(MV_CACHE_KEY, JSON.stringify({ at: Date.now(), rows })); } catch (e) { /* ignore */ }
  }

  function mvMatchScore(song, row) {
    if (!song || !row || !row.bvid) return 0;
    const mvTitle = mvNormText(row.title);
    const full = mvNormText(song.title);
    const base = mvNormText(String(song.title || '').replace(/[（(].*$/, ''));
    if (!mvTitle || (!full && !base)) return 0;
    const tokens = mvQuotedTokens(row.title);
    const artistLike = /^(?:oner|bc221|yue|ling|freesoul|shimeter)$/;
    const isCjkChar = text => text.length === 1 && /[\u4e00-\u9fff]/.test(text);
    let score = 0;
    if (full && tokens.includes(full)) score = 130;
    else if (base && tokens.includes(base)) score = 120;
    else if (isCjkChar(full) && tokens.some(t => t.startsWith(full))) score = 104;
    else if (full.length >= 2 && !artistLike.test(full) && mvTitle.includes(full)) score = 60 + Math.min(20, full.length);
    else if (base.length >= 2 && !artistLike.test(base) && mvTitle.includes(base)) score = 42 + Math.min(20, base.length);
    if (!score) return 0;
    const t = String(row.title || '').toLowerCase();
    if (/official|官方|音乐短片|音乐视觉影像/.test(t)) score += 10;
    if (/\bmv\b/.test(t)) score += 6;
    if (/teaser|预告|花絮|直拍|舞台|舞蹈版|练习室|翻唱|cover/.test(t)) score -= 14;
    return score;
  }

  function rebuildMvMap() {
    const map = {};
    (state.mvRows || []).forEach(row => {
      let best = null;
      let bestScore = 0;
      state.songs.forEach(song => {
        const score = mvMatchScore(song, row);
        if (score > bestScore) { best = song; bestScore = score; }
      });
      if (!best) return;
      const cand = Object.assign({}, row, { score: bestScore });
      const prev = map[best.id];
      if (!prev || cand.score > prev.score || (cand.score === prev.score && String(cand.date || '') > String(prev.date || ''))) {
        map[best.id] = cand;
      }
    });
    state.mvBySong = map;
  }

  function songMv(song) {
    if (!song) return null;
    return state.mvBySong[song.id] || null;
  }

  function loadMvIndex() {
    if (state.mvLoaded || state.mvLoading) return;
    const cached = mvReadCache();
    if (cached && cached.length) {
      state.mvRows = cached;
      state.mvLoaded = true;
      rebuildMvMap();
      if (state.open) render();
      return;
    }
    state.mvLoading = true;
    const fallback = () => fetch(`assets/daily_fallback.json?t=${Date.now()}`, { cache: 'no-store' })
      .then(res => { if (!res.ok) throw new Error(`HTTP ${res.status}`); return res.json(); })
      .then(data => mvNormalizeRows(Array.isArray(data) ? data : []))
      .catch(() => []);
    const remote = () => {
      if (typeof SUPABASE_URL === 'undefined' || !SUPABASE_URL) return Promise.reject(new Error('no supabase'));
      const url = `${SUPABASE_URL}/rest/v1/oner_daily_videos?select=id,category,title,bvid,page_num,start_sec,episode_date&category=eq.MV&order=episode_date.desc.nullslast,id.desc`;
      const headers = typeof SB_HEADERS !== 'undefined' ? SB_HEADERS : {};
      return fetch(url, { headers, cache: 'no-store' }).then(res => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      }).then(rows => {
        const clean = mvNormalizeRows(rows);
        if (!clean.length) throw new Error('empty MV rows');
        return clean;
      });
    };
    remote().catch(fallback).then(rows => {
      state.mvRows = rows || [];
      state.mvLoaded = true;
      state.mvLoading = false;
      if (state.mvRows.length) mvWriteCache(state.mvRows);
      rebuildMvMap();
      if (state.open) render();
    }).catch(() => {
      state.mvRows = [];
      state.mvLoaded = true;
      state.mvLoading = false;
      state.mvBySong = {};
      if (state.open) render();
    });
  }

  function mvEmbedUrl(row) {
    const id = mvNormalizeBvid(row && row.bvid);
    if (!id) return '';
    if (typeof chantBilibiliEmbedUrl === 'function') return chantBilibiliEmbedUrl(id, row.p, row.startSec);
    return `https://player.bilibili.com/player.html?bvid=${encodeURIComponent(id)}&p=${Math.max(1, Number(row.p || 1) || 1)}&t=${Math.max(0, Number(row.startSec || 0) || 0)}&high_quality=1&danmaku=0&autoplay=1`;
  }

  function mvChipHtml(song) {
    const mv = songMv(song);
    if (!mv) return '';
    return `<button type="button" class="mv-plat mv-plat--mv" data-mv-bvid="${esc(mv.bvid)}" data-mv-id="${esc(song.id)}" onclick="event.stopPropagation();window.mvOpenPlayer(this.dataset.mvBvid,this.dataset.mvId)" title="看 ${esc(song.title)} MV">${mvIcon('play')}MV</button>`;
  }

  function normalizeLivePlaylists(data) {
    const rows = Array.isArray(data) ? data : (Array.isArray(data && data.playlists) ? data.playlists : []);
    return rows.map(p => ({
      id: String(p.id || ''),
      date: String(p.date || ''),
      member: String(p.member || 'oner'),
      memberLabel: String(p.memberLabel || MEMBER_LABELS[p.member] || 'ONER'),
      title: String(p.title || ''),
      sourceTitle: String(p.sourceTitle || ''),
      sourceUrl: String(p.sourceUrl || ''),
      cover: String(p.cover || ''),
      description: String(p.description || ''),
      songCount: Number(p.songCount) || 0,
      supplementCount: Number(p.supplementCount) || 0,
      songs: (Array.isArray(p.songs) ? p.songs : []).map(s => ({
        title: String(s.title || ''),
        artist: String(s.artist || ''),
        album: String(s.album || ''),
        missing: Boolean(s.missing),
        note: String(s.note || ''),
        links: (Array.isArray(s.links) ? s.links : []).map(l => ({
          platform: String(l.platform || 'netease'),
          label: String(l.label || '网易云'),
          url: String(l.url || '')
        })).filter(l => l.url)
      }))
    })).filter(p => p.id && p.songs.length);
  }

  function loadLive() {
    if (state.liveLoaded) return Promise.resolve(state.livePlaylists);
    if (state.liveLoading) return Promise.resolve(state.livePlaylists);
    state.liveLoading = true;
    state.liveError = false;
    render();
    return fetch(`${LIVE_URL}?t=${Date.now()}`, { cache: 'no-store' })
      .then(res => { if (!res.ok) throw new Error(`HTTP ${res.status}`); return res.json(); })
      .then(data => {
        state.livePlaylists = normalizeLivePlaylists(data);
        state.liveLoaded = true;
        state.liveLoading = false;
        state.liveError = false;
        render();
        return state.livePlaylists;
      })
      .catch(() => {
        state.liveLoaded = true;
        state.liveLoading = false;
        state.liveError = true;
        render();
        return [];
      });
  }

  function albumKeyOf(song) {
    return `${song.member}~~${song.album}`;
  }

  function filteredData() {
    const q = String(state.query || '').trim().toLowerCase();
    const memberSongs = state.songs.filter(s => (state.member === 'all' || s.member === state.member) && (state.alias === 'all' || s.alias === state.alias));
    const albumCounts = new Map();
    memberSongs.forEach(s => {
      const k = albumKeyOf(s);
      albumCounts.set(k, (albumCounts.get(k) || 0) + 1);
    });
    let songs = memberSongs.slice();
    if (state.kind === 'album') songs = songs.filter(s => (albumCounts.get(albumKeyOf(s)) || 0) > 1);
    else if (state.kind === 'single') songs = songs.filter(s => (albumCounts.get(albumKeyOf(s)) || 0) === 1);
    else if (state.kind === 'chant') songs = songs.filter(s => s.hasChant);
    if (q) {
      const albumHit = new Set();
      songs.forEach(s => {
        const hayAlbum = `${s.album} ${s.role} ${s.memberLabel} ${s.alias}`.toLowerCase();
        if (hayAlbum.includes(q)) albumHit.add(albumKeyOf(s));
      });
      songs = songs.filter(s => {
        if (albumHit.has(albumKeyOf(s))) return true;
        const hay = `${s.title} ${s.album} ${s.role} ${s.memberLabel} ${s.alias} ${(s.tags || []).join(' ')}`.toLowerCase();
        return hay.includes(q);
      });
    }
    const map = new Map();
    songs.forEach(s => {
      const k = albumKeyOf(s);
      if (!map.has(k)) {
        map.set(k, {
          key: k,
          album: s.album,
          member: s.member,
          memberLabel: s.memberLabel,
          alias: s.alias,
          release: s.release || '',
          songs: []
        });
      }
      const a = map.get(k);
      a.songs.push(s);
      if ((s.release || '') > a.release) a.release = s.release || '';
    });
    const albums = Array.from(map.values()).map(a => {
      a.songs.sort((x, y) => x.order - y.order);
      a.count = a.songs.length;
      return a;
    });
    albums.sort((a, b) => {
      if (a.release !== b.release) return (b.release || '').localeCompare(a.release || '');
      return (a.songs[0].order || 0) - (b.songs[0].order || 0);
    });
    return { albums, totalSongs: songs.length, totalAlbums: albums.length };
  }

  function latestAlbumInfo() {
    if (!state.songs.length) return null;
    const albums = filteredDataAllAlbums();
    if (!albums.length) return null;
    const fullAlbum = albums.find(a => a.songs.length > 1);
    return fullAlbum || albums[0];
  }

  function filteredDataAllAlbums() {
    const map = new Map();
    state.songs.slice().sort((a, b) => a.order - b.order).forEach(s => {
      const k = albumKeyOf(s);
      if (!map.has(k)) map.set(k, { key: k, album: s.album, member: s.member, memberLabel: s.memberLabel, release: s.release || '', songs: [] });
      const a = map.get(k);
      a.songs.push(s);
      if ((s.release || '') > a.release) a.release = s.release || '';
    });
    const albums = Array.from(map.values());
    albums.forEach(a => a.songs.sort((x, y) => x.order - y.order));
    albums.sort((a, b) => {
      if (a.release !== b.release) return (b.release || '').localeCompare(a.release || '');
      return (a.songs[0].order || 0) - (b.songs[0].order || 0);
    });
    return albums;
  }

  function findSong(id) {
    const key = String(id || '');
    if (!key) return null;
    return state.songs.find(s => s.id === key || (s.legacyIds || []).includes(key) || s.chantId === key) || null;
  }

  function platformLinks(song) {
    const links = [];
    if (song.neId) links.push(['网易云音乐', 'netease', `https://music.163.com/song?id=${song.neId}`]);
    if (song.qqMid) links.push(['QQ音乐', 'qq', `https://y.qq.com/n/ryqq/songDetail/${song.qqMid}`]);
    if (song.qsId) links.push(['汽水音乐', 'qishui', `https://music.douyin.com/qishui/share/track?track_id=${song.qsId}`]);
    return links;
  }

  function lyricTextHtml(text) {
    return esc(text).replace(/【([^】]+)】/g, '<mark class="mv-chant-mark">$1</mark>');
  }

  function ensureModal() {
    let modal = document.getElementById('music-v2-modal');
    if (modal) return modal;
    modal = document.createElement('div');
    modal.id = 'music-v2-modal';
    modal.className = 'hidden';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-label', '音乐档案');
    modal.addEventListener('click', ev => {
      if (ev.target === modal) window.closeMusicArchiveV2();
    });
    document.body.appendChild(modal);
    return modal;
  }

  function ensurePracticeBox() {
    let box = document.getElementById('music-v2-practice');
    if (box) return box;
    box = document.createElement('div');
    box.id = 'music-v2-practice';
    box.className = 'hidden';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    box.setAttribute('aria-label', '应援跟读');
    box.addEventListener('click', ev => {
      if (ev.target === box) window.mvClosePractice();
    });
    document.body.appendChild(box);
    return box;
  }

  function ensureSetlistForSongs() {
    if (state.setlistLoaded || state.setlistPending) return;
    state.setlistPending = true;
    const finish = () => {
      state.setlistPending = false;
      state.setlistLoaded = true;
      if (state.open && state.detailId) render();
    };
    if (typeof window.ensureSetlistLoaded === 'function') {
      Promise.resolve(window.ensureSetlistLoaded()).then(finish).catch(finish);
    } else {
      setTimeout(finish, 500);
    }
  }

  function headerHtml() {
    return `<header class="mv-head">
      <div class="mv-head-copy">
        <h1 class="mv-title">音乐档案</h1>
      </div>
      <div class="mv-head-tools">
        <button type="button" class="mv-head-btn" onclick="window.mvOpenSetlist()">${mvIcon('list')}演出歌单库</button>
        ${mvAdminAllowed() ? `<button type="button" class="mv-head-btn mv-head-btn--song" onclick="window.mvOpenSongVote()">${mvIcon('vote')}想听歌单投票</button>` : ''}
        ${mvAdminAllowed() ? `<button type="button" class="mv-head-btn mv-head-btn--toggle" onclick="window.mvExitTrial()">退出新版</button>` : ''}
        <button type="button" class="mv-head-btn mv-close-btn" aria-label="关闭音乐档案" onclick="window.closeMusicArchiveV2()">${mvIcon('close')}</button>
      </div>
    </header>`;
  }

  function latestAlbumHtml() {
    const latest = latestAlbumInfo();
    if (!latest) return '';
    const first = latest.songs[0];
    const metaBits = [latest.memberLabel || 'ONER'];
    metaBits.push(`${latest.songs.length} 首`);
    if (latest.release) metaBits.push(latest.release);
    const trackList = latest.songs.slice(0, 4).map((s, i) =>
      `<li><i>${String(i + 1).padStart(2, '0')}</i><span>${esc(s.title)}</span></li>`
    ).join('');
    const coverUrl = coverUrlOf({ album: latest.album, title: latest.album });
    const bgArt = coverUrl
      ? `<div class="mv-latest-bg-art mv-latest-bg-art--photo"><img class="mv-latest-bg-img" src="${esc(coverUrl)}" alt="" decoding="async" referrerpolicy="no-referrer"></div>`
      : `<div class="mv-latest-bg-art" style="--mv-c1:${paletteOf(latest.album)[0]};--mv-c2:${paletteOf(latest.album)[1]}"><span class="mv-latest-bg-orbit"></span><span class="mv-latest-bg-glow"></span></div>`;
    return `<section class="mv-latest" aria-label="最新专辑">
      <div class="mv-latest-bg" aria-hidden="true">${bgArt}</div>
      <div class="mv-latest-grid">
        ${coverOf({ album: latest.album, title: latest.album }, 'lg').replace('mv-cover--lg', 'mv-cover--lg mv-latest-art')}
        <div class="mv-latest-copy">
          <div class="mv-latest-top">
            <span class="mv-eyebrow">最新专辑</span>
            <span class="mv-latest-pill">${esc(metaBits.join(' · '))}</span>
          </div>
          <h2 class="mv-latest-title">${esc(latest.album)}</h2>
          <ul class="mv-latest-tracks">${trackList}</ul>
          <div class="mv-latest-actions">
            <button type="button" class="mv-btn mv-btn--white" onclick="window.mvLatestTracks()">${mvIcon('disc')}看曲目</button>
            ${first && first.lines.length ? `<button type="button" class="mv-btn mv-btn--glass" data-mv-id="${esc(first.id)}" onclick="window.mvOpenPractice(this.dataset.mvId)">${mvIcon('play')}应援跟读</button>` : ''}
          </div>
        </div>
      </div>
    </section>`;
  }

  function platformChipsHtml(song) {
    const links = platformLinks(song);
    const mv = mvChipHtml(song);
    if (!links.length && !mv) return '<span class="mv-plat-empty">暂无平台链接</span>';
    return links.map(([label, key, url]) =>
      `<a class="mv-plat mv-plat--${key}" href="${esc(url)}" target="_blank" rel="noopener noreferrer" onclick="event.stopPropagation()">${esc(label)}</a>`
    ).join('') + mv;
  }

  function trackRowHtml(song) {
    const tags = (song.tags || []).slice(0, 3).map(t => `<span class="mv-tag">${esc(t)}</span>`).join('');
    const metaLine = esc(song.role || song.memberLabel);
    return `<article class="mv-track" data-mv-song="${esc(song.id)}">
      <div class="mv-track-main">
        <button type="button" class="mv-track-title-btn" data-mv-id="${esc(song.id)}" onclick="window.mvOpenDetail(this.dataset.mvId)">
          <span class="mv-row-title">${esc(song.title)}</span>
        </button>
        <div class="mv-row-meta">
          <span>${metaLine}</span>
          ${tags ? `<span class="mv-sep">·</span>${tags}` : ''}
          ${song.hasChant ? `<span class="mv-sep">·</span><span class="mv-tag mv-tag--chant">应援词</span>` : ''}
        </div>
        <div class="mv-plat-links">${platformChipsHtml(song)}</div>
      </div>
      <button type="button" class="mv-track-detail" data-mv-id="${esc(song.id)}" onclick="window.mvOpenDetail(this.dataset.mvId)" aria-label="查看${esc(song.title)}详情">详情${mvIcon('chevron')}</button>
    </article>`;
  }

  function albumCardHtml(album) {
    const first = album.songs[0];
    const subBits = [album.memberLabel || (first && first.memberLabel) || 'ONER'];
    if (album.alias) subBits.push(album.alias);
    subBits.push('官方发行');
    const expanded = state.expandedAlbums.has(album.key);
    return `<section class="mv-album-card${expanded ? ' is-open' : ''}" data-mv-album-key="${esc(album.key)}">
      <button type="button" class="mv-album-head" data-mv-album-key="${esc(album.key)}" aria-expanded="${expanded ? 'true' : 'false'}" onclick="window.mvToggleAlbum(this.dataset.mvAlbumKey)">
        ${coverOf({ album: album.album, title: album.album }, 'md')}
        <span class="mv-album-copy">
          <span class="mv-album-kicker">${album.count > 1 ? '专辑' : '单曲'}${album.release ? ` · ${esc(album.release)}` : ''} · ${album.count} 首</span>
          <span class="mv-album-title">${esc(album.album)}</span>
          <span class="mv-album-meta">${subBits.map(esc).join('<span class="mv-sep">·</span>')}</span>
        </span>
        <span class="mv-album-fold"><span class="mv-album-fold-text">${expanded ? '收起' : '展开'}</span>${mvIcon('chevron')}</span>
      </button>
      <div class="mv-track-list"${expanded ? '' : ' hidden'}>${album.songs.map(trackRowHtml).join('')}</div>
    </section>`;
  }

  function albumListHtml(albums) {
    return albums.length
      ? albums.map(albumCardHtml).join('')
      : '<div class="mv-empty">没有匹配的曲目，换个关键词或筛选试试。</div>';
  }

  function sectionMeta() {
    const info = KIND_TITLES[state.kind] || KIND_TITLES.all;
    if (state.alias !== 'all') {
      const owner = ALIAS_OWNERS[state.alias] || (state.member !== 'all' ? MEMBER_LABELS[state.member] : '');
      return [`${state.alias} · ${info[0]}`, `${owner ? owner + ' · ' : ''}${info[1]}`];
    }
    const memberName = state.member === 'all' ? '全部曲目' : (MEMBER_LABELS[state.member] || state.member);
    const title = state.kind === 'all' ? `${memberName} · 曲目档案` : `${memberName} · ${info[0]}`;
    return [title, info[1]];
  }

  function updateListDom() {
    const list = document.getElementById('mv-list');
    if (!list) return;
    const data = filteredData();
    const counts = document.getElementById('mv-count');
    const secCount = document.getElementById('mv-list-count');
    const secTitle = document.getElementById('mv-list-title');
    const secSub = document.getElementById('mv-list-sub');
    const meta = sectionMeta();
    if (secTitle) secTitle.textContent = meta[0];
    if (secSub) secSub.textContent = meta[1];
    if (counts) counts.textContent = `共 ${data.totalSongs} 首 · ${data.totalAlbums} 张`;
    if (secCount) secCount.textContent = `${data.totalSongs} 首`;
    list.innerHTML = albumListHtml(data.albums);
    const hero = document.querySelector('#music-v2-modal .mv-latest');
    if (hero) hero.classList.toggle('hidden', Boolean(state.query.trim()) || state.member !== 'all' || state.alias !== 'all' || state.kind !== 'all');
  }

  function modeSegHtml() {
    const chips = MODES.map(([key, label]) =>
      `<button type="button" class="${state.mode === key ? 'is-active' : ''}" data-mv-mode="${key}" role="tab" aria-selected="${state.mode === key ? 'true' : 'false'}" onclick="window.mvSetMode('${key}')">${label}</button>`
    ).join('');
    return `<div class="mv-mode-bar"><div id="mv-mode-seg" class="nav-segment mv-seg mv-mode-seg" role="tablist" aria-label="音乐档案分区">${chips}</div></div>`;
  }

  function archiveMainHtml() {
    if (state.loading || !state.loaded) {
      return '<div class="mv-empty">曲库载入中…</div>';
    }
    if (!state.songs.length) {
      return '<div class="mv-empty">曲库暂时载入失败，请稍后重试。</div>';
    }
    const data = filteredData();
    const meta = sectionMeta();
    const memberChips = MEMBERS.map(([key, label]) =>
      `<button type="button" class="${state.member === key ? 'is-active' : ''}" data-mv-member="${key}" role="tab" aria-selected="${state.member === key ? 'true' : 'false'}" onclick="window.mvSetMember('${key}')">${label}</button>`
    ).join('');
    const aliasOptions = ALIAS_OPTIONS[state.member] || ALIAS_OPTIONS.all;
    const aliasChips = aliasOptions.map(([key, label]) =>
      `<button type="button" class="${state.alias === key ? 'is-active' : ''}" data-mv-alias="${esc(key)}" role="tab" aria-selected="${state.alias === key ? 'true' : 'false'}" onclick="window.mvSetAlias(this.dataset.mvAlias)">${esc(label)}</button>`
    ).join('');
    const kindChips = KINDS.map(([key, label]) =>
      `<button type="button" class="${state.kind === key ? 'is-active' : ''}" data-mv-kind="${key}" role="tab" aria-selected="${state.kind === key ? 'true' : 'false'}" onclick="window.mvSetKind('${key}')">${label}</button>`
    ).join('');
    const showHero = state.member === 'all' && state.alias === 'all' && state.kind === 'all' && !state.query.trim();
    return `${showHero ? latestAlbumHtml() : ''}
      <section class="mv-filter-panel" aria-label="音乐筛选">
        <div id="mv-member-seg" class="nav-segment mv-seg mv-member-seg" role="tablist" aria-label="按团体或成员筛选">${memberChips}</div>
        <div class="mv-alias-row">
          <span class="mv-filter-label">艺名标签</span>
          <div id="mv-alias-seg" class="nav-segment mv-seg mv-alias-seg" style="--mv-alias-cols:${aliasOptions.length}" role="tablist" aria-label="按艺名标签筛选">${aliasChips}</div>
        </div>
        <div class="mv-filter-row">
          <div id="mv-kind-seg" class="nav-segment mv-seg mv-kind-seg" role="tablist" aria-label="按曲目类型筛选">${kindChips}</div>
          <div class="mv-search-row">
            <div class="mv-search-wrap">${mvIcon('search')}<input id="mv-search" class="mv-search" type="search" autocomplete="off" value="${esc(state.query)}" placeholder="搜歌名 / 专辑 / 成员" oninput="window.mvSearch(this.value)" /></div>
          </div>
        </div>
        <div class="mv-stats-row">
          <span id="mv-count" class="mv-count">共 ${data.totalSongs} 首 · ${data.totalAlbums} 张</span>
        </div>
      </section>
      <section class="mv-list-section" id="mv-list-section">
        <div class="mv-section-head">
          <div><span class="mv-section-title" id="mv-list-title">${esc(meta[0])}</span></div>
          <span class="mv-section-count" id="mv-list-count">${data.totalSongs} 首</span>
        </div>
        <div id="mv-list" class="mv-album-list">${albumListHtml(data.albums)}</div>
      </section>`;
  }

  function liveFilteredData() {
    const q = String(state.liveQuery || '').trim().toLowerCase();
    const events = state.livePlaylists.filter(p => {
      if (state.liveMember !== 'all' && p.member !== state.liveMember) return false;
      if (!q) return true;
      const hay = [
        p.title, p.date, p.memberLabel, p.description,
        p.songs.map(s => `${s.title} ${s.artist} ${s.album} ${s.note}`).join(' ')
      ].join(' ').toLowerCase();
      return hay.includes(q);
    });
    return {
      events,
      songs: events.reduce((n, p) => n + p.songs.length, 0)
    };
  }

  function liveCountText(data) {
    return `共 ${data.events.length} 场 · ${data.songs} 首`;
  }

  function liveSongRowHtml(song, idx) {
    const primary = song.links[0] || null;
    const title = primary
      ? `<a class="mv-live-song-title" href="${esc(primary.url)}" target="_blank" rel="noopener noreferrer">${esc(song.title)}</a>`
      : `<span class="mv-live-song-title">${esc(song.title)}</span>`;
    const links = song.links.map(l =>
      `<a class="mv-live-plat mv-live-plat--${esc(l.platform)}" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${esc(l.label)}${mvIcon('external')}</a>`
    ).join('');
    const meta = [song.artist, song.album].filter(Boolean).map(esc).join('<span class="mv-sep">·</span>');
    return `<li class="mv-live-song">
      <span class="mv-live-num">${String(idx + 1).padStart(2, '0')}</span>
      <span class="mv-live-song-main">
        ${title}
        ${meta ? `<span class="mv-live-song-artist">${meta}</span>` : ''}
      </span>
      ${links ? `<span class="mv-live-song-links">${links}</span>` : ''}
    </li>`;
  }

  function liveCardHtml(p) {
    const expanded = state.expandedLive.has(p.id);
    const cover = p.cover
      ? `<img class="mv-live-cover" src="${esc(p.cover)}" alt="${esc(p.title)}歌单封面" loading="lazy" decoding="async" referrerpolicy="no-referrer">`
      : `<span class="mv-live-cover mv-live-cover--empty">${mvIcon('music')}</span>`;
    const countBits = [`${p.songs.length} 首`];
    return `<section class="mv-live-card${expanded ? ' is-open' : ''}" data-mv-live-key="${esc(p.id)}">
      <div class="mv-live-head" role="button" tabindex="0" data-mv-live-key="${esc(p.id)}" aria-expanded="${expanded ? 'true' : 'false'}" onclick="window.mvToggleLive(this.dataset.mvLiveKey)" onkeydown="if(event.target===this&&(event.key==='Enter'||event.key===' ')){event.preventDefault();window.mvToggleLive(this.dataset.mvLiveKey)}">
        ${cover}
        <span class="mv-live-copy">
          <span class="mv-live-kicker"><span class="mv-live-member">${esc(p.memberLabel)}</span><span class="mv-sep">·</span><span class="mv-live-date">${esc(p.date)}</span><span class="mv-sep">·</span>${esc(countBits.join(' · '))}</span>
        </span>
        ${p.sourceUrl ? `<a class="mv-live-fav" href="${esc(p.sourceUrl)}" target="_blank" rel="noopener noreferrer" onclick="event.stopPropagation()" aria-label="收藏 ${esc(p.title)} 到网易云">${mvIcon('heart')}收藏</a>` : ''}
        <span class="mv-album-fold"><span class="mv-album-fold-text">${expanded ? '收起' : '展开'}</span>${mvIcon('chevron')}</span>
      </div>
      <div class="mv-live-body"${expanded ? '' : ' hidden'}>
        <ol class="mv-live-songs">${p.songs.map(liveSongRowHtml).join('')}</ol>
        ${p.sourceUrl ? `<div class="mv-live-foot"><a class="mv-live-source" href="${esc(p.sourceUrl)}" target="_blank" rel="noopener noreferrer">打开网易云原歌单${mvIcon('external')}</a></div>` : ''}
      </div>
    </section>`;
  }

  function liveListHtml(events) {
    return events.length
      ? events.map(liveCardHtml).join('')
      : '<div class="mv-empty">没有匹配的直播歌单，换个关键词或成员试试。</div>';
  }

  function liveMainHtml() {
    if (state.liveLoading || !state.liveLoaded) {
      return '<div class="mv-empty">直播歌单载入中…</div>';
    }
    if (state.liveError) {
      return `<div class="mv-empty">直播歌单载入失败。<button type="button" class="mv-back-btn" onclick="window.mvRetryLive()">重新载入</button></div>`;
    }
    if (!state.livePlaylists.length) {
      return '<div class="mv-empty">直播歌单暂时没有内容。</div>';
    }
    const data = liveFilteredData();
    const memberChips = MEMBERS.map(([key, label]) =>
      `<button type="button" class="${state.liveMember === key ? 'is-active' : ''}" data-mv-live-member="${key}" role="tab" aria-selected="${state.liveMember === key ? 'true' : 'false'}" onclick="window.mvSetLiveMember('${key}')">${label}</button>`
    ).join('');
    return `<section class="mv-live-panel" aria-label="直播歌单">
      <section class="mv-filter-panel" aria-label="直播歌单筛选">
        <div id="mv-live-member-seg" class="nav-segment mv-seg mv-live-member-seg" role="tablist" aria-label="按成员筛选直播歌单">${memberChips}</div>
        <div class="mv-filter-row">
          <div class="mv-search-row mv-live-search-row">
            <div class="mv-search-wrap">${mvIcon('search')}<input id="mv-live-search" class="mv-search" type="search" autocomplete="off" value="${esc(state.liveQuery)}" placeholder="搜歌名 / 歌手 / 日期" oninput="window.mvLiveSearch(this.value)" /></div>
          </div>
        </div>
        <div class="mv-stats-row">
          <span id="mv-live-count" class="mv-count">${esc(liveCountText(data))}</span>
        </div>
      </section>
      <section class="mv-list-section" id="mv-live-list-section">
        <div class="mv-section-head">
          <div><span class="mv-section-title" id="mv-live-list-title">直播歌单</span></div>
          <span class="mv-section-count" id="mv-live-list-count">${data.events.length} 场</span>
        </div>
        <div id="mv-live-list" class="mv-live-list">${liveListHtml(data.events)}</div>
      </section>
    </section>`;
  }

  function mainHtml() {
    const mode = state.mode === 'live' ? 'live' : 'archive';
    return `${headerHtml(mode)}${modeSegHtml()}${mode === 'live' ? liveMainHtml() : archiveMainHtml()}`;
  }

  function showsHistoryHtml(song) {
    let shows = [];
    try {
      if (typeof window.getSetlistShowsForSong === 'function') shows = window.getSetlistShowsForSong(song.title) || [];
    } catch (e) { shows = []; }
    if (!shows.length) {
      return `<div class="mv-show-empty">${state.setlistLoaded ? '歌单库暂无演出记录' : '歌单库载入中…'}</div>`;
    }
    const rows = shows.map(s =>
      `<button type="button" class="mv-show-row" data-show-date="${esc(s.date)}" data-show-title="${esc(s.title)}" data-show-city="${esc(s.city || '')}" onclick="window.mvOpenShowFromBtn(this)">
        <span class="mv-show-date">${esc(s.date)}</span>
        <span class="mv-show-title">${esc(s.title)}</span>
        <span class="mv-show-go">${mvIcon('chevron')}</span>
      </button>`
    ).join('');
    return `<p class="mv-show-note">这首歌在歌单库唱过 ${shows.length} 场，点一行跳到演出页对应场次歌单。</p><div class="mv-show-list">${rows}</div>`;
  }

  function detailHtml(song) {
    const badges = [`<span class="mv-tag">${esc(song.memberLabel || 'ONER')}</span>`];
    if (song.alias) badges.push(`<span class="mv-tag">${esc(song.alias)}</span>`);
    if (song.album) badges.push(`<span class="mv-tag">${esc(song.album)}</span>`);
    if (song.release) badges.push(`<span class="mv-tag">${esc(song.release)}</span>`);
    if (song.hasChant) badges.push('<span class="mv-tag mv-tag--chant">应援词</span>');
    (song.tags || []).forEach(t => badges.push(`<span class="mv-tag">${esc(t)}</span>`));
    const meta = [];
    if (song.role) meta.push(`归属：${song.role}`);
    if (song.album) meta.push(`专辑：${song.album}`);
    if (song.release) meta.push(`发行：${song.release}`);
    const actions = [];
    const mv = songMv(song);
    if (mv) {
      actions.push(`<button type="button" class="mv-btn mv-btn--mv" data-mv-bvid="${esc(mv.bvid)}" data-mv-id="${esc(song.id)}" onclick="window.mvOpenPlayer(this.dataset.mvBvid,this.dataset.mvId)">${mvIcon('play')}看 MV</button>`);
    }
    if (song.lines.length) {
      actions.push(`<button type="button" class="mv-btn mv-btn--dark" data-mv-id="${esc(song.id)}" onclick="window.mvOpenPractice(this.dataset.mvId)">${mvIcon('play')}应援跟读</button>`);
    }
    if (song.chantId) {
      actions.push(`<button type="button" class="mv-btn" data-mv-id="${esc(song.chantId)}" onclick="window.mvOpenChantDetail(this.dataset.mvId)">${mvIcon('book')}应援宝典完整页</button>`);
      actions.push(`<button type="button" class="mv-btn" data-mv-id="${esc(song.chantId)}" onclick="window.mvOpenMedia(this.dataset.mvId)">${mvIcon('image')}相关物料</button>`);
    }
    const extLinks = platformLinks(song).map(([label, key, url]) =>
      `<a class="mv-ext-link mv-ext-link--${key}" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${mvIcon('external')}${esc(label)}</a>`
    ).join('');
    const lyricCard = (song.content || song.lines.length)
      ? `<section class="mv-card">
          <div class="mv-card-head"><h2>歌词与应援词</h2><span class="mv-mini-note">${song.lines.filter(l => l.chant).length ? `${song.lines.filter(l => l.chant).length} 行应援词已高亮` : '普通歌词'}</span></div>
          <div class="mv-lyrics">${song.lines.length
            ? song.lines.map(line => `<div class="mv-lyric-line">${line.singer ? `<span class="mv-lyric-singer">${esc(line.singer)}</span>` : '<span class="mv-lyric-singer"></span>'}<span class="mv-lyric-text">${lyricTextHtml(line.text)}</span></div>`).join('')
            : '<div class="mv-show-empty">这首歌暂无歌词文本。</div>'}</div>
        </section>`
      : '';
    return `${headerHtml()}
      <div class="mv-detail">
        <button type="button" class="mv-back-btn" onclick="window.mvBackToList()">${mvIcon('back')}返回音乐档案</button>
        <section class="mv-song-hero">
          ${coverOf(song, 'lg')}
          <div class="mv-song-hero-copy">
            <div class="mv-song-badges">${badges.join('')}</div>
            <h2 class="mv-song-title">${esc(song.title)}</h2>
            <p class="mv-song-meta">${meta.map(esc).join(' · ')}</p>
            ${actions.length ? `<div class="mv-song-actions">${actions.join('')}</div>` : ''}
          </div>
        </section>
        <section class="mv-card">
          <div class="mv-card-head"><h2>听歌入口</h2><span class="mv-mini-note">官方发行 · 站内不播放</span></div>
          <p class="mv-ext-note">点下面平台链接直达这首歌的原曲页；手机端会尝试唤起对应 App。</p>
          ${extLinks ? `<div class="mv-ext-grid">${extLinks}</div>` : '<div class="mv-show-empty">这首歌暂无平台链接。</div>'}
        </section>
        ${lyricCard}
        <section class="mv-card">
          <div class="mv-card-head"><h2>唱过场次</h2><span class="mv-mini-note">与演出歌单双向联动</span></div>
          ${showsHistoryHtml(song)}
        </section>
      </div>`;
  }

  function render() {
    const modal = ensureModal();
    if (!state.open) {
      modal.classList.add('hidden');
      return;
    }
    modal.classList.remove('hidden');
    const song = state.detailId ? findSong(state.detailId) : null;
    modal.innerHTML = `<div class="mv-page">${song ? detailHtml(song) : mainHtml()}</div>`;
    try { if (typeof window.refreshSegmentedThumbs === 'function') setTimeout(window.refreshSegmentedThumbs, 30); } catch (e) { /* ignore */ }
  }

  function openV2(songId) {
    if (!state.open) {
      state.mode = 'archive';
      state.member = 'all';
      state.alias = 'all';
      state.kind = 'all';
      state.query = '';
      state.expandedAlbums.clear();
      state.liveMember = 'all';
      state.liveQuery = '';
      state.expandedLive.clear();
    }
    state.open = true;
    state.detailId = songId ? String(songId) : '';
    const modal = ensureModal();
    modal.classList.remove('hidden');
    document.body.classList.add('travel-modal-open');
    document.body.classList.add('music-v2-open');
    ensureSetlistForSongs();
    loadAlbumCovers();
    loadMvIndex();
    if (!state.loaded && !state.loading) loadSongs();
    render();
    if (modal && modal.scrollTo) modal.scrollTo({ top: 0 });
  }

  window.mvSetMember = function (key) {
    state.member = MEMBERS.some(([k]) => k === key) ? key : 'all';
    state.alias = 'all';
    state.detailId = '';
    state.expandedAlbums.clear();
    render();
  };

  window.mvSetAlias = function (key) {
    const options = ALIAS_OPTIONS[state.member] || ALIAS_OPTIONS.all;
    state.alias = options.some(([k]) => k === key) ? key : 'all';
    state.detailId = '';
    state.expandedAlbums.clear();
    render();
  };

  window.mvSetKind = function (key) {
    state.kind = KINDS.some(([k]) => k === key) ? key : 'all';
    state.detailId = '';
    state.expandedAlbums.clear();
    render();
  };

  window.mvToggleAlbum = function (key) {
    const k = String(key || '');
    if (!k) return;
    const cards = document.querySelectorAll('#music-v2-modal .mv-album-card');
    let card = null;
    for (let i = 0; i < cards.length; i++) {
      if (cards[i].dataset.mvAlbumKey === k) { card = cards[i]; break; }
    }
    if (!card) return;
    const willOpen = !state.expandedAlbums.has(k);
    if (willOpen) state.expandedAlbums.add(k); else state.expandedAlbums.delete(k);
    card.classList.toggle('is-open', willOpen);
    const head = card.querySelector('.mv-album-head');
    if (head) head.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
    const list = card.querySelector('.mv-track-list');
    if (list) list.hidden = !willOpen;
    const text = card.querySelector('.mv-album-fold-text');
    if (text) text.textContent = willOpen ? '收起' : '展开';
  };

  window.mvSetMode = function (key) {
    const next = MODES.some(([k]) => k === key) ? key : 'archive';
    if (state.mode === next) return;
    state.mode = next;
    state.detailId = '';
    if (next === 'live' && !state.liveLoaded) loadLive();
    else render();
    const modal = document.getElementById('music-v2-modal');
    if (modal && modal.scrollTo) modal.scrollTo({ top: 0 });
  };

  function updateLiveListDom() {
    const list = document.getElementById('mv-live-list');
    if (!list) return;
    const data = liveFilteredData();
    const count = document.getElementById('mv-live-count');
    const listCount = document.getElementById('mv-live-list-count');
    if (count) count.textContent = liveCountText(data);
    if (listCount) listCount.textContent = `${data.events.length} 场`;
    list.innerHTML = liveListHtml(data.events);
  }

  window.mvSetLiveMember = function (key) {
    state.liveMember = MEMBERS.some(([k]) => k === key) ? key : 'all';
    state.expandedLive.clear();
    render();
  };

  window.mvLiveSearch = function (value) {
    state.liveQuery = String(value || '');
    updateLiveListDom();
  };

  window.mvRetryLive = function () {
    state.liveLoaded = false;
    state.liveError = false;
    loadLive();
  };

  window.mvToggleLive = function (key) {
    const k = String(key || '');
    if (!k) return;
    const cards = document.querySelectorAll('#music-v2-modal .mv-live-card');
    let card = null;
    for (let i = 0; i < cards.length; i++) {
      if (cards[i].dataset.mvLiveKey === k) { card = cards[i]; break; }
    }
    if (!card) return;
    const willOpen = !state.expandedLive.has(k);
    if (willOpen) state.expandedLive.add(k); else state.expandedLive.delete(k);
    card.classList.toggle('is-open', willOpen);
    const head = card.querySelector('.mv-live-head');
    if (head) head.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
    const body = card.querySelector('.mv-live-body');
    if (body) body.hidden = !willOpen;
    const text = card.querySelector('.mv-album-fold-text');
    if (text) text.textContent = willOpen ? '收起' : '展开';
  };

  window.mvSearch = function (value) {
    state.query = String(value || '');
    updateListDom();
  };

  window.mvOpenDetail = function (songId) {
    const song = findSong(songId);
    if (!song) return;
    state.detailId = song.id;
    ensureSetlistForSongs();
    render();
    const modal = document.getElementById('music-v2-modal');
    if (modal && modal.scrollTo) modal.scrollTo({ top: 0 });
  };

  window.mvBackToList = function () {
    state.detailId = '';
    render();
  };

  window.mvLatestTracks = function () {
    const latest = latestAlbumInfo();
    if (!latest) return;
    state.member = 'all';
    state.alias = 'all';
    state.kind = 'all';
    state.query = latest.album;
    state.detailId = '';
    state.expandedAlbums.clear();
    state.expandedAlbums.add(latest.key);
    render();
    const target = document.getElementById('mv-list-section');
    if (target && target.scrollIntoView) {
      try { target.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) { /* ignore */ }
    }
  };

  window.mvOpenSetlist = function () {
    window.closeMusicArchiveV2();
    setTimeout(() => {
      if (typeof window.openSetlistLibrary === 'function') window.openSetlistLibrary();
    }, 50);
  };

  window.mvOpenChantDetail = function (songId) {
    const id = String(songId || '');
    window.closeMusicArchiveV2();
    if (typeof window.switchMainTab === 'function') window.switchMainTab('chant');
    setTimeout(() => {
      try { if (typeof window.openChantSong === 'function') window.openChantSong(id); } catch (e) { /* ignore */ }
    }, 140);
  };

  window.mvOpenMedia = function (songId) {
    const id = String(songId || '');
    window.closeMusicArchiveV2();
    if (typeof window.switchMainTab === 'function') window.switchMainTab('daily');
    setTimeout(() => {
      try { if (typeof window.gotoMediaByMusic === 'function') window.gotoMediaByMusic(id); } catch (e) { /* ignore */ }
    }, 80);
  };

  window.mvOpenShowFromBtn = function (btn) {
    if (!btn || !btn.dataset) return;
    const d = btn.dataset;
    window.closeMusicArchiveV2();
    setTimeout(() => {
      if (typeof window.openSetlistLibrary === 'function') {
        window.openSetlistLibrary({ date: d.showDate || '', title: d.showTitle || '', city: d.showCity || '' });
      }
    }, 50);
  };

  function ensureMvPlayer() {
    let box = document.getElementById('music-v2-mv-player');
    if (box) return box;
    box = document.createElement('div');
    box.id = 'music-v2-mv-player';
    box.className = 'hidden';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    box.setAttribute('aria-label', 'MV 播放器');
    box.addEventListener('click', ev => { if (ev.target === box) window.mvClosePlayer(); });
    document.body.appendChild(box);
    return box;
  }

  window.mvOpenPlayer = function (bvid, songId) {
    if (!mvTrialEnabled()) return;
    const id = mvNormalizeBvid(bvid);
    if (!id) { toast('这条物料没有可播放的 BV 号'); return; }
    const song = findSong(songId);
    const mapped = song ? songMv(song) : null;
    const info = mapped && mapped.bvid === id ? mapped : { bvid: id, title: song ? song.title : '', p: 1, startSec: 0 };
    const embed = mvEmbedUrl(info);
    if (!embed) { toast('暂时无法生成 MV 播放地址'); return; }
    const title = (song && song.title) || info.title || 'MV';
    const biliUrl = `https://www.bilibili.com/video/${encodeURIComponent(id)}/${info.p > 1 ? `?p=${info.p}` : ''}`;
    const box = ensureMvPlayer();
    box.classList.remove('hidden');
    box.innerHTML = `<div class="mv-player-panel" role="document">
      <div class="mv-player-head">
        <div class="mv-player-copy">
          <div class="mv-player-kicker">MV · B 站</div>
          <h3 class="mv-player-title">${esc(title)}</h3>
        </div>
        <button type="button" class="mv-player-close" aria-label="关闭 MV 播放器" onclick="window.mvClosePlayer()">${mvIcon('close')}</button>
      </div>
      <div class="mv-player-frame"><iframe src="${esc(embed)}" title="${esc(title)} MV 播放器" scrolling="no" frameborder="0" allowfullscreen allow="autoplay; fullscreen; picture-in-picture" referrerpolicy="no-referrer"></iframe></div>
      <div class="mv-player-foot">
        <span>${info.date ? `收录于 ${esc(info.date)}` : '物料库 MV'}</span>
        <a class="mv-player-link" href="${esc(biliUrl)}" target="_blank" rel="noopener noreferrer">去 B 站打开${mvIcon('external')}</a>
      </div>
    </div>`;
  };

  window.mvClosePlayer = function () {
    const box = document.getElementById('music-v2-mv-player');
    if (!box) return;
    box.classList.add('hidden');
    box.innerHTML = '';
  };

  window.closeMusicArchiveV2 = function () {
    state.open = false;
    state.detailId = '';
    window.mvClosePractice();
    window.mvClosePlayer();
    const modal = document.getElementById('music-v2-modal');
    if (modal) modal.classList.add('hidden');
    document.body.classList.remove('music-v2-open');
    const legacyBox = document.getElementById('music-archive-modal');
    if (!legacyBox || legacyBox.classList.contains('hidden')) document.body.classList.remove('travel-modal-open');
  };

  window.mvExitTrial = function () {
    try { localStorage.setItem(TRIAL_KEY, '0'); } catch (e) { /* ignore */ }
    window.closeMusicArchiveV2();
    toast('已切回原音乐档案');
    setTimeout(() => { if (legacyOpenMusicArchive) openLegacy(legacyOpenMusicArchive, null); }, 40);
  };

  /* ---------- 应援跟读：纯提词节拍，无音频 ---------- */
  function practiceSyncDom() {
    const p = state.practice;
    const box = document.getElementById('music-v2-practice');
    if (!p || !box) return;
    box.querySelectorAll('.mv-practice-line').forEach((el, i) => el.classList.toggle('is-current', i === p.idx));
    box.querySelectorAll('.mv-beat').forEach((el, i) => el.classList.toggle('is-on', i === p.beat));
    const prog = box.querySelector('.mv-practice-progress');
    if (prog) prog.textContent = `${Math.min(p.idx + 1, p.lines.length)} / ${p.lines.length}`;
    const play = box.querySelector('.mv-practice-play');
    if (play) {
      play.textContent = p.playing ? '暂停节拍' : (p.done ? '重新开始' : '开始跟读');
      play.setAttribute('aria-pressed', p.playing ? 'true' : 'false');
    }
    const cur = box.querySelector('.mv-practice-line.is-current');
    if (cur && cur.scrollIntoView) {
      try { cur.scrollIntoView({ block: 'nearest' }); } catch (e) { /* ignore */ }
    }
  }

  function practiceClearTimer() {
    const p = state.practice;
    if (p && p.timer) { clearInterval(p.timer); p.timer = null; }
  }

  function practiceTick() {
    const p = state.practice;
    if (!p || !p.playing) return;
    p.beat += 1;
    if (p.beat >= 4) {
      p.beat = 0;
      p.idx += 1;
      if (p.idx >= p.lines.length) {
        p.idx = p.lines.length - 1;
        p.beat = 3;
        p.playing = false;
        p.done = true;
        practiceClearTimer();
        practiceSyncDom();
        return;
      }
    }
    practiceSyncDom();
  }

  function practiceStart() {
    const p = state.practice;
    if (!p || !p.lines.length) return;
    if (p.done || p.idx >= p.lines.length) { p.idx = 0; p.beat = 0; p.done = false; }
    p.playing = true;
    practiceClearTimer();
    const interval = Math.max(160, Math.round(520 / Math.max(0.5, Math.min(2, p.speed || 1))));
    p.timer = setInterval(practiceTick, interval);
    practiceSyncDom();
  }

  function practicePause() {
    const p = state.practice;
    if (!p) return;
    p.playing = false;
    practiceClearTimer();
    practiceSyncDom();
  }

  function renderPractice() {
    const p = state.practice;
    const box = ensurePracticeBox();
    if (!p) { box.classList.add('hidden'); box.innerHTML = ''; return; }
    box.classList.remove('hidden');
    const lines = p.lines.map((line, i) =>
      `<div class="mv-practice-line${i === p.idx ? ' is-current' : ''}" data-mv-line="${i}" onclick="window.mvPracticeJump(${i})">
        <span class="mv-lyric-singer">${esc(line.singer || '')}</span>
        <span class="mv-lyric-text">${lyricTextHtml(line.text)}</span>
      </div>`
    ).join('');
    const beats = [0, 1, 2, 3].map(i => `<span class="mv-beat${i === p.beat ? ' is-on' : ''}"></span>`).join('');
    box.innerHTML = `<div class="mv-practice-panel" role="document">
      <div class="mv-practice-head">
        <div>
          <div class="mv-practice-eyebrow">应援跟读 · 纯提词节拍</div>
          <h3 class="mv-practice-title">${esc(p.song.title)}</h3>
          <p class="mv-practice-sub">仅提词与节拍高亮，不播放任何音频；听歌请用外部音乐平台。</p>
        </div>
        <button type="button" class="mv-practice-close" aria-label="关闭跟读" onclick="window.mvClosePractice()">${mvIcon('close')}</button>
      </div>
      <div class="mv-practice-bar">
        <button type="button" class="mv-practice-play" aria-pressed="false" onclick="window.mvPracticeToggle()">${p.playing ? '暂停节拍' : '开始跟读'}</button>
        <button type="button" class="mv-practice-reset" onclick="window.mvPracticeReset()">${mvIcon('reset')}重来</button>
        <label class="mv-speed"><span>节拍</span><input type="range" min="0.5" max="2" step="0.1" value="${esc(p.speed)}" aria-label="节拍速度" oninput="window.mvPracticeSpeed(this.value)" /><span class="mv-speed-val">${Number(p.speed).toFixed(1)}×</span></label>
        <span class="mv-practice-progress">${p.lines.length ? 1 : 0} / ${p.lines.length}</span>
      </div>
      <div class="mv-beats" aria-hidden="true">${beats}</div>
      <div class="mv-practice-lines">${lines || '<div class="mv-show-empty">这首歌暂无可跟读的提词文本。</div>'}</div>
      <div class="mv-practice-foot"><span><strong>无音频</strong> · 只做现场跟读提词</span><span>点任一句可直接跳到该句</span></div>
    </div>`;
    practiceSyncDom();
  }

  window.mvOpenPractice = function (songId) {
    const song = findSong(songId);
    if (!song) return;
    if (!song.lines.length && !song.content) {
      toast('这首歌暂无可跟读的提词文本');
      return;
    }
    window.mvClosePractice();
    state.practice = {
      song,
      lines: (song.lines || []).filter(line => line.text),
      idx: 0,
      beat: 0,
      speed: 1,
      playing: false,
      done: false,
      timer: null
    };
    renderPractice();
  };

  window.mvClosePractice = function () {
    if (state.practice) {
      state.practice.playing = false;
      practiceClearTimer();
    }
    state.practice = null;
    const box = document.getElementById('music-v2-practice');
    if (box) {
      box.classList.add('hidden');
      box.innerHTML = '';
    }
  };

  window.mvPracticeToggle = function () {
    const p = state.practice;
    if (!p) return;
    if (p.playing) practicePause();
    else practiceStart();
  };

  window.mvPracticeReset = function () {
    const p = state.practice;
    if (!p) return;
    practiceClearTimer();
    p.idx = 0;
    p.beat = 0;
    p.playing = false;
    p.done = false;
    practiceSyncDom();
  };

  window.mvPracticeSpeed = function (value) {
    const p = state.practice;
    if (!p) return;
    const next = Number(value);
    p.speed = Number.isFinite(next) ? Math.max(0.5, Math.min(2, next)) : 1;
    const box = document.getElementById('music-v2-practice');
    const val = box && box.querySelector('.mv-speed-val');
    if (val) val.textContent = `${p.speed.toFixed(1)}×`;
    if (p.playing) {
      practiceClearTimer();
      const interval = Math.max(160, Math.round(520 / p.speed));
      p.timer = setInterval(practiceTick, interval);
    }
  };

  window.mvPracticeJump = function (index) {
    const p = state.practice;
    if (!p) return;
    const next = Number(index);
    if (!Number.isFinite(next) || next < 0 || next >= p.lines.length) return;
    p.idx = Math.floor(next);
    p.beat = 0;
    p.done = false;
    practiceSyncDom();
  };

  /* ---------- 旧版管理员入口补充「试用新版」 ---------- */
  function injectLegacySwitch() {
    if (!mvAdminAllowed() || mvToolMode() || mvTrialEnabled()) return;
    const head = document.querySelector('#music-archive-modal .mu-head');
    if (!head || head.querySelector('#mv-legacy-switch')) return;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'mv-legacy-switch';
    btn.textContent = '试用新版';
    btn.style.cssText = 'margin-left:auto;margin-right:8px;height:26px;padding:0 10px;border-radius:999px;border:1px dashed #cbd5e1;background:transparent;color:#64748b;font-size:11px;font-weight:600;cursor:pointer;';
    btn.addEventListener('click', () => {
      try { localStorage.setItem(TRIAL_KEY, '1'); } catch (e) { /* ignore */ }
      try { if (typeof window.closeMusicArchive === 'function') window.closeMusicArchive(); } catch (e) { /* ignore */ }
      setTimeout(() => window.openMusicArchive(), 40);
    });
    const closeBtn = head.querySelector('.ma-modal-close');
    if (closeBtn) head.insertBefore(btn, closeBtn);
    else head.appendChild(btn);
  }

  function openLegacy(fn, songId) {
    const result = fn(songId);
    setTimeout(injectLegacySwitch, 40);
    return result;
  }

  /* ---------- 初始化包装 ---------- */
  legacyOpenMusicArchive = window.openMusicArchive || function () {};
  window.openMusicArchive = function (songId) {
    if (mvTrialEnabled()) {
      openV2(songId);
      return;
    }
    return openLegacy(legacyOpenMusicArchive, songId);
  };

  const legacyOpenChantFromSetlist = window.__openChantFromSetlist;
  window.__openChantFromSetlist = function (songId) {
    if (!mvTrialEnabled()) {
      if (typeof legacyOpenChantFromSetlist === 'function') return legacyOpenChantFromSetlist(songId);
      return;
    }
    const box = document.getElementById('setlist-modal');
    if (box) box.classList.add('hidden');
    setTimeout(() => openV2(songId), 40);
  };

  window.mvOpenSongVote = function () {
    if (!mvAdminAllowed()) return;
    if (typeof window.openPureTool === 'function') {
      window.openPureTool('song');
      return;
    }
    if (window.PureTools && typeof window.PureTools.open === 'function') window.PureTools.open('song');
  };

  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    if (document.body.classList.contains('pt-modal-open')) return;
    const player = document.getElementById('music-v2-mv-player');
    if (player && !player.classList.contains('hidden')) {
      event.preventDefault();
      window.mvClosePlayer();
      return;
    }
    if (state.practice) {
      window.mvClosePractice();
      return;
    }
    const modal = document.getElementById('music-v2-modal');
    if (modal && !modal.classList.contains('hidden')) {
      event.preventDefault();
      window.closeMusicArchiveV2();
    }
  });

  document.addEventListener('onerland:setlist-ready', () => {
    state.setlistLoaded = true;
    state.setlistPending = false;
    if (state.open && state.detailId) render();
  });

  window.MUSIC_V2_TRIAL_KEY = TRIAL_KEY;
  window.isMusicV2TrialEnabled = mvTrialEnabled;
  window.openMusicArchiveV2 = openV2;
})();
