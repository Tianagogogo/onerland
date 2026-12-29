/* ================= 音乐档案页 v2（2026-12-28 规格）· 管理员试用 =================
   - 访客不启用：window.openMusicArchive 继续走原 music-archive.js 弹窗
   - 管理员试用：全屏页面式音乐档案，曲库无音频，无播放条；外链听歌 + 纯提词节拍跟读
   - 数据沿用既有应援曲库（同一份）与歌单库；不新增接口、不改表结构 */
(function () {
  'use strict';

  const TRIAL_KEY = 'onerland_music_v2_admin_trial_v1';
  const FALLBACK_URL = 'assets/chants_fallback.json';
  const ALBUM_COVERS_URL = 'assets/album-covers.json';
  const FILTERS = [
    ['all', '全部'],
    ['album', '专辑'],
    ['single', '单曲'],
    ['chant', '应援词']
  ];
  const SECTION_TITLES = {
    all: ['全部曲目', '全部歌曲档案'],
    album: ['专辑', '收录在专辑里的曲目'],
    single: ['单曲', '独立单曲档案'],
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
    filter: 'all',
    query: '',
    detailId: '',
    setlistLoaded: false,
    setlistPending: false,
    practice: null,
    openTimer: null,
    albumCovers: {},
    albumCoversLoading: null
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
    if (!mvAdminAllowed()) return false;
    if (mvToolMode()) return false;
    return mvTrialStored() !== '0';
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
    pause: '<path d="M8 5v14M16 5v14"/>',
    reset: '<path d="M4 12a8 8 0 1 0 2.4-5.7L4 8.7"/><path d="M4 4v5h5"/>',
    close: '<path d="m6 6 12 12M18 6 6 18"/>',
    back: '<path d="m15 6-6 6 6 6"/>',
    chevron: '<path d="m9 6 6 6-6 6"/>',
    external: '<path d="M14 4h6v6M20 4l-9 9M10 6H5a1 1 0 0 0-1 1v12a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-5"/>',
    image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="m4 17 5-5 3 3 3-3 5 5"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4M17 3v4M3 10h18"/>',
    disc: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.2"/>',
    arrowDown: '<path d="M12 5v14M6 13l6 6 6-6"/>',
    book: '<path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3Z"/><path d="M8 20a3 3 0 0 1 0-6h11"/>',
    vote: '<path d="M4 20h16"/><path d="M7 20v-6M12 20V6M17 20v-9"/>'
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

  function coverLabelOf(raw) {
    const text = String(raw || 'O').replace(/\s+/g, ' ').trim();
    if (!text) return 'O';
    if (/[A-Za-z0-9]/.test(text) && /^[A-Za-z0-9 .'\-]+$/.test(text)) {
      const words = text.split(' ').filter(Boolean);
      if (words.length > 1) return words.slice(0, 2).map(w => w[0].toUpperCase()).join('');
      return text.slice(0, 2).toUpperCase();
    }
    return text.replace(/\s+/g, '').slice(0, 2) || 'O';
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
      out.push({
        singer,
        text: body,
        chant: /【[^】]+】|\[[^\]]+\]/.test(body)
      });
    });
    return out;
  }

  function parseVideo(raw) {
    const s = String(raw || '').trim();
    if (!s) return { label: '', url: '' };
    const parts = s.split('|');
    if (parts.length > 1 && /^https?:/i.test(parts[parts.length - 1].trim())) {
      return { label: parts.slice(0, -1).join('|').trim() || '教学视频', url: parts[parts.length - 1].trim() };
    }
    if (/^https?:/i.test(s)) return { label: '教学视频', url: s };
    return { label: '', url: '' };
  }

  function yearOf(album, title) {
    const m = `${album || ''} ${title || ''}`.match(/(20\d{2})/);
    return m ? m[1] : '';
  }

  function normalizeSong(raw, idx) {
    if (!raw || !raw.id || !raw.title) return null;
    const videoRaw = raw.video || raw.video_url || '';
    const video = parseVideo(videoRaw);
    const title = String(raw.title).replace(/[\t\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
    const album = String(raw.album || '').trim();
    const content = String(raw.content || '');
    const mappedLines = Array.isArray(raw.lines) && raw.lines.length
      ? raw.lines.map(line => ({
          singer: String(line.singer || ''),
          text: String(line.text || line.plain || ''),
          chant: Boolean(line.chant) || /【[^】]+】|\[[^\]]+\]/.test(String(line.text || ''))
        })).filter(line => line.text)
      : [];
    const lines = mappedLines.length ? mappedLines : parseChantLines(content);
    return {
      id: String(raw.id),
      title,
      category: String(raw.category || 'ONER团歌').trim(),
      album,
      content,
      lines,
      year: yearOf(album, title),
      createdAt: String(raw.created_at || raw.createdAt || ''),
      videoLabel: video.label,
      videoUrl: video.url,
      hasChant: lines.some(l => l.chant) || /【[^】]+】|\[[^\]]+\]/.test(content),
      order: idx || 0
    };
  }

  function readFromChant() {
    try {
      if (typeof window.getChantSongs === 'function') {
        const list = window.getChantSongs();
        if (Array.isArray(list) && list.length) return list;
      }
    } catch (e) { /* ignore */ }
    return [];
  }

  function normalizeList(list) {
    const rows = (Array.isArray(list) ? list : [])
      .map((raw, idx) => normalizeSong(raw, idx))
      .filter(Boolean);
    const hasDates = rows.some(s => s.createdAt);
    return rows.sort((a, b) => {
      if (hasDates && a.createdAt && b.createdAt && a.createdAt !== b.createdAt) {
        return b.createdAt.localeCompare(a.createdAt);
      }
      // 云端接口按 created_at 升序返回且清洗后不带时间字段，倒序即最新在前
      return b.order - a.order;
    });
  }

  function loadSongs() {
    if (state.loaded) return Promise.resolve(state.songs);
    if (state.loading) return Promise.resolve(state.songs);
    state.loading = true;
    const local = readFromChant();
    if (local.length) {
      state.songs = normalizeList(local);
      state.loaded = true;
      state.loading = false;
      render();
      return Promise.resolve(state.songs);
    }
    return fetch(`${FALLBACK_URL}?t=${Date.now()}`, { cache: 'no-store' })
      .then(res => { if (!res.ok) throw new Error(`HTTP ${res.status}`); return res.json(); })
      .then(data => {
        const list = Array.isArray(data) ? data : (Array.isArray(data && data.songs) ? data.songs : []);
        state.songs = normalizeList(list);
        state.loaded = true;
        state.loading = false;
        render();
      })
      .catch(() => {
        state.loaded = true;
        state.loading = false;
        render();
      })
      .then(() => {
        // 云端曲库稍后返回时再刷新一次，保持同一份数据
        if (typeof window.loadChantSongs === 'function') {
          Promise.resolve(window.loadChantSongs(false)).then(list => {
            if (Array.isArray(list) && list.length && list.length !== state.songs.length) {
              const next = normalizeList(list);
              if (next.length) {
                state.songs = next;
                state.loaded = true;
                if (state.open) render();
              }
            }
          }).catch(() => {});
        }
        return state.songs;
      });
  }

  function albumStats() {
    const map = new Map();
    state.songs.forEach(song => {
      const name = song.album || '未归类';
      const entry = map.get(name) || { name, songs: [], latest: '', year: '' };
      entry.songs.push(song);
      if (song.createdAt && song.createdAt > entry.latest) entry.latest = song.createdAt;
      if (song.year && !entry.year) entry.year = song.year;
      map.set(name, entry);
    });
    return map;
  }

  function latestAlbumInfo() {
    // 列表已按最新在前排序：取最新一首所属专辑，对云端/静态两份数据口径一致
    const stats = albumStats();
    const newest = state.songs.find(s => s.album && s.album !== '未归类') || null;
    if (!newest) return null;
    return stats.get(newest.album) || null;
  }

  function filteredSongs(filterKey, query) {
    const fk = filterKey || state.filter;
    const q = String(query == null ? state.query : query).trim().toLowerCase();
    const stats = albumStats();
    let list = state.songs.slice();
    if (fk === 'album') {
      list = list.filter(s => s.album && (stats.get(s.album)?.songs.length || 0) > 1);
    } else if (fk === 'single') {
      list = list.filter(s => !s.album || (stats.get(s.album)?.songs.length || 0) === 1);
    } else if (fk === 'chant') {
      list = list.filter(s => s.hasChant);
    }
    if (q) {
      list = list.filter(s => `${s.title} ${s.album} ${s.category} ${s.content}`.toLowerCase().includes(q));
    }
    return list;
  }

  function findSong(id) {
    return state.songs.find(s => s.id === String(id || '')) || null;
  }

  function chantSnippet(song) {
    const content = String(song && song.content || '');
    const m = content.match(/【([^】]{2,})】/) || content.match(/\[([^\]]{2,})\]/);
    if (m) return m[1].replace(/\s+/g, ' ').trim().slice(0, 38);
    const first = (song.lines && song.lines.find(l => l.chant) || {}).text || '';
    return String(first).replace(/[【】\[\]]/g, '').trim().slice(0, 38);
  }

  function lyricTextHtml(text) {
    return esc(text).replace(/【([^】]+)】/g, '<mark class="mv-chant-mark">$1</mark>');
  }

  function platformLinks(song) {
    const q = encodeURIComponent(`${song.title} ONER`);
    const links = [
      ['网易云音乐', `https://music.163.com/#/search/m/?s=${q}&type=1`],
      ['QQ 音乐', `https://y.qq.com/n/ryqq/search?w=${q}`],
      ['酷狗音乐', `https://www.kugou.com/yy/html/search.html#searchType=song&searchKeyWord=${q}`]
    ];
    if (song.videoUrl) links.push([song.videoLabel || '教学视频', song.videoUrl]);
    return links;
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
        <div class="mv-eyebrow">MUSIC · ARCHIVE</div>
        <h1 class="mv-title">音乐档案</h1>
        <p class="mv-sub">歌曲档案不含站内播放；听歌跳外部平台，应援跟读只做提词节拍。</p>
      </div>
      <div class="mv-head-tools">
        <button type="button" class="mv-head-btn" onclick="window.mvOpenSetlist()">${mvIcon('list')}演出歌单库</button>
        ${mvAdminAllowed() ? `<button type="button" class="mv-head-btn mv-head-btn--song" onclick="window.mvOpenSongVote()">${mvIcon('vote')}想听歌单投票</button>` : ''}
        <button type="button" class="mv-head-btn mv-head-btn--toggle" onclick="window.mvExitTrial()">退出新版</button>
        <button type="button" class="mv-head-btn mv-close-btn" aria-label="关闭音乐档案" onclick="window.closeMusicArchiveV2()">${mvIcon('close')}</button>
      </div>
    </header>`;
  }

  function latestAlbumHtml() {
    const latest = latestAlbumInfo();
    if (!latest) return '';
    const first = latest.songs[0];
    const metaBits = [];
    metaBits.push(latest.songs[0].category || 'ONER团歌');
    metaBits.push(`${latest.songs.length} 首曲目`);
    if (latest.year) metaBits.push(latest.year);
    const trackList = latest.songs.slice(0, 4).map((s, i) =>
      `<li><i>${String(i + 1).padStart(2, '0')}</i><span>${esc(s.title)}</span></li>`
    ).join('');
    const pal = paletteOf(latest.name);
    const coverUrl = coverUrlOf({ album: latest.name, title: latest.name });
    const bgArt = coverUrl
      ? `<div class="mv-latest-bg-art mv-latest-bg-art--photo"><img class="mv-latest-bg-img" src="${esc(coverUrl)}" alt="" decoding="async" referrerpolicy="no-referrer"></div>`
      : `<div class="mv-latest-bg-art" style="--mv-c1:${pal[0]};--mv-c2:${pal[1]}"><span class="mv-latest-bg-orbit"></span><span class="mv-latest-bg-glow"></span></div>`;
    return `<section class="mv-latest" aria-label="最新专辑">
      <div class="mv-latest-bg" aria-hidden="true">
        ${bgArt}
      </div>
      <div class="mv-latest-grid">
        ${coverOf({ album: latest.name, title: latest.name }, 'lg').replace('mv-cover--lg', 'mv-cover--lg mv-latest-art')}
        <div class="mv-latest-copy">
          <div class="mv-latest-top">
            <span class="mv-eyebrow">最新专辑</span>
            <span class="mv-latest-pill">${esc(metaBits.join(' · '))}</span>
          </div>
          <h2 class="mv-latest-title">${esc(latest.name)}</h2>
          <p class="mv-latest-note">全专曲目与应援跟读已归档；站内无音频，听歌前往音乐平台。</p>
          <ul class="mv-latest-tracks">${trackList}</ul>
          <div class="mv-latest-actions">
            <button type="button" class="mv-btn mv-btn--white" onclick="window.mvLatestTracks()">${mvIcon('disc')}看曲目</button>
            ${first ? `<button type="button" class="mv-btn mv-btn--glass" data-mv-id="${esc(first.id)}" onclick="window.mvOpenPractice(this.dataset.mvId)">${mvIcon('play')}应援跟读</button>` : ''}
          </div>
        </div>
      </div>
    </section>`;
  }

  function rowHtml(song) {
    const meta = [];
    meta.push(song.album || '专辑未标注');
    if (song.year) meta.push(song.year);
    const tags = [];
    if (song.lines.length || song.content) tags.push('<span class="mv-tag">歌词</span>');
    if (song.hasChant) tags.push('<span class="mv-tag mv-tag--chant">应援词</span>');
    const snippet = state.filter === 'chant' && song.hasChant
      ? `<span class="mv-row-snippet">「${esc(chantSnippet(song) || '应援词见详情')}」</span>`
      : '';
    return `<article class="mv-row" data-mv-song="${esc(song.id)}">
      <button type="button" class="mv-row-main" data-mv-id="${esc(song.id)}" onclick="window.mvOpenDetail(this.dataset.mvId)">
        ${coverOf(song, 'sm')}
        <span class="mv-row-copy">
          <span class="mv-row-title">${esc(song.title)}</span>
          <span class="mv-row-meta">${meta.map(esc).join('<span class="mv-sep">·</span>')}${meta.length ? '<span class="mv-sep">·</span>' : ''}${tags.join('')}</span>
          ${snippet}
        </span>
      </button>
      <span class="mv-row-side">
        <button type="button" class="mv-row-btn" data-mv-id="${esc(song.id)}" onclick="window.mvOpenPractice(this.dataset.mvId)">${mvIcon('play')}跟读</button>
        <button type="button" class="mv-row-btn mv-row-btn--detail" data-mv-id="${esc(song.id)}" onclick="window.mvOpenDetail(this.dataset.mvId)">详情${mvIcon('chevron')}</button>
      </span>
    </article>`;
  }

  function updateListDom() {
    const list = document.getElementById('mv-list');
    if (!list) return;
    const rows = filteredSongs();
    const counts = document.getElementById('mv-count');
    const secCount = document.getElementById('mv-list-count');
    const secTitle = document.getElementById('mv-list-title');
    const secSub = document.getElementById('mv-list-sub');
    const info = SECTION_TITLES[state.filter] || SECTION_TITLES.all;
    if (secTitle) secTitle.textContent = info[0];
    if (secSub) secSub.textContent = info[1];
    if (counts) counts.textContent = `共 ${rows.length} 首`;
    if (secCount) secCount.textContent = `${rows.length} 首`;
    list.innerHTML = rows.length
      ? rows.map(rowHtml).join('')
      : `<div class="mv-empty">没有匹配的曲目，换个关键词或筛选试试。</div>`;
  }

  function mainHtml() {
    if (state.loading || !state.loaded) {
      return `${headerHtml()}<div class="mv-empty">曲库载入中…</div>`;
    }
    const rows = filteredSongs();
    const chips = FILTERS.map(([key, label]) =>
      `<button type="button" class="${state.filter === key ? 'is-active' : ''}" data-mv-filter="${key}" role="tab" aria-selected="${state.filter === key ? 'true' : 'false'}" onclick="window.mvSetFilter('${key}')">${label}</button>`
    ).join('');
    const info = SECTION_TITLES[state.filter] || SECTION_TITLES.all;
    return `${headerHtml()}
      ${latestAlbumHtml()}
      <section class="mv-filter-panel" aria-label="音乐筛选">
        <div id="mv-seg" class="nav-segment mv-seg" role="tablist" aria-label="音乐筛选">${chips}</div>
        <div class="mv-search-row">
          <div class="mv-search-wrap">${mvIcon('search')}<input id="mv-search" class="mv-search" type="search" autocomplete="off" value="${esc(state.query)}" placeholder="搜歌名 / 专辑 / 歌词或应援词" oninput="window.mvSearch(this.value)" /></div>
          <span id="mv-count" class="mv-count">共 ${rows.length} 首</span>
        </div>
      </section>
      <section class="mv-list-section" id="mv-list-section">
        <div class="mv-section-head">
          <div><span class="mv-section-title" id="mv-list-title">${info[0]}</span><span class="mv-section-sub" id="mv-list-sub">${info[1]}</span></div>
          <span class="mv-section-count" id="mv-list-count">${rows.length} 首</span>
        </div>
        <div id="mv-list" class="mv-list">${rows.length ? rows.map(rowHtml).join('') : '<div class="mv-empty">没有匹配的曲目，换个关键词或筛选试试。</div>'}</div>
        <p class="mv-note">曲库是歌曲档案，不含站内音频与播放条；听歌请前往外部音乐平台。应援跟读只提供提词与节拍高亮。</p>
      </section>`;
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
    const badges = [`<span class="mv-tag">${esc(song.category || 'ONER团歌')}</span>`];
    if (song.album) badges.push(`<span class="mv-tag">${esc(song.album)}</span>`);
    if (song.year) badges.push(`<span class="mv-tag">${esc(song.year)}</span>`);
    if (song.hasChant) badges.push('<span class="mv-tag mv-tag--chant">应援词</span>');
    const meta = [];
    if (song.album) meta.push(song.album);
    if (song.year) meta.push(song.year);
    meta.push(`${song.lines.length} 行歌词`);
    const chantCount = song.lines.filter(l => l.chant).length;
    const lyricRows = song.lines.length
      ? song.lines.map(line => `<div class="mv-lyric-line">${line.singer ? `<span class="mv-lyric-singer">${esc(line.singer)}</span>` : '<span class="mv-lyric-singer"></span>'}<span class="mv-lyric-text">${lyricTextHtml(line.text)}</span></div>`).join('')
      : '<div class="mv-show-empty">这首歌暂无歌词文本。</div>';
    const extLinks = platformLinks(song).map(([label, url]) =>
      `<a class="mv-ext-link" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${mvIcon('external')}${esc(label)}</a>`
    ).join('');
    return `${headerHtml()}
      <div class="mv-detail">
        <button type="button" class="mv-back-btn" onclick="window.mvBackToList()">${mvIcon('back')}返回音乐档案</button>
        <section class="mv-song-hero">
          ${coverOf(song, 'lg')}
          <div class="mv-song-hero-copy">
            <div class="mv-song-badges">${badges.join('')}</div>
            <h2 class="mv-song-title">${esc(song.title)}</h2>
            <p class="mv-song-meta">${meta.map(esc).join(' · ')}</p>
            <div class="mv-song-actions">
              <button type="button" class="mv-btn mv-btn--dark" data-mv-id="${esc(song.id)}" onclick="window.mvOpenPractice(this.dataset.mvId)">${mvIcon('play')}应援跟读</button>
              <button type="button" class="mv-btn" data-mv-id="${esc(song.id)}" onclick="window.mvOpenChantDetail(this.dataset.mvId)">${mvIcon('book')}应援宝典完整页</button>
              <button type="button" class="mv-btn" data-mv-id="${esc(song.id)}" onclick="window.mvOpenMedia(this.dataset.mvId)">${mvIcon('image')}相关物料</button>
            </div>
          </div>
        </section>
        <section class="mv-card">
          <div class="mv-card-head"><h2>听歌入口</h2><span class="mv-mini-note">站内无音频 · 跳外部平台</span></div>
          <p class="mv-ext-note">曲库只做歌曲档案，不提供站内播放条；点下面平台搜索这首歌去听。</p>
          <div class="mv-ext-grid">${extLinks}</div>
        </section>
        <section class="mv-card">
          <div class="mv-card-head"><h2>歌词与应援词</h2><span class="mv-mini-note">${chantCount ? `${chantCount} 行应援词已高亮` : '普通歌词'}</span></div>
          <div class="mv-lyrics">${lyricRows}</div>
        </section>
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
    state.open = true;
    state.detailId = songId ? String(songId) : '';
    const modal = ensureModal();
    modal.classList.remove('hidden');
    document.body.classList.add('travel-modal-open');
    document.body.classList.add('music-v2-open');
    ensureSetlistForSongs();
    loadAlbumCovers();
    if (!state.loaded && !state.loading) loadSongs();
    render();
    if (modal && modal.scrollTo) modal.scrollTo({ top: 0 });
    if (songId && typeof window.getChantSongs === 'function') {
      // 若曲库尚未载入，loadSongs 完成后 render 会按 detailId 定位
    }
  }

  window.mvSetFilter = function (key) {
    state.filter = FILTERS.some(([k]) => k === key) ? key : 'all';
    state.detailId = '';
    const seg = document.querySelector('#music-v2-modal #mv-seg');
    if (seg) {
      seg.querySelectorAll('[data-mv-filter]').forEach(btn => {
        const on = btn.dataset.mvFilter === state.filter;
        btn.classList.toggle('is-active', on);
        btn.setAttribute('aria-selected', on ? 'true' : 'false');
      });
    }
    updateListDom();
    try { if (typeof window.refreshSegmentedThumbs === 'function') setTimeout(window.refreshSegmentedThumbs, 30); } catch (e) { /* ignore */ }
  };

  window.mvSearch = function (value) {
    state.query = String(value || '');
    updateListDom();
  };

  window.mvOpenDetail = function (songId) {
    const id = String(songId || '');
    if (!id) return;
    state.detailId = id;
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
    state.filter = 'album';
    state.query = latest.name;
    state.detailId = '';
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
    }, 70);
  };

  window.mvOpenMedia = function (songId) {
    const id = String(songId || '');
    window.closeMusicArchiveV2();
    setTimeout(() => {
      try { if (typeof window.gotoMediaByMusic === 'function') window.gotoMediaByMusic(id); } catch (e) { /* ignore */ }
    }, 40);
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

  window.closeMusicArchiveV2 = function () {
    state.open = false;
    state.detailId = '';
    window.mvClosePractice();
    const modal = document.getElementById('music-v2-modal');
    if (modal) modal.classList.add('hidden');
    document.body.classList.remove('music-v2-open');
    if (document.getElementById('music-archive-modal')) {
      // 旧弹窗未打开时由 travel-modal-open 统一管理即可
    }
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
    if (!state.loaded) loadSongs();
    window.mvClosePractice();
    const lines = (song.lines || []).filter(line => line.text);
    state.practice = {
      song,
      lines,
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

  // 歌单库 → 音乐档案双向联动：歌名/练应援按钮优先进入新版歌曲详情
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
  loadAlbumCovers();
})();