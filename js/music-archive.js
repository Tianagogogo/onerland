/* ================= 🎵 音乐档案：团专 / 个人单曲时间轴 + 物料墙、应援词双向联动 =================
   数据来源优先级：应援宝典已加载曲目（含云端）→ assets/chants_fallback.json 静态快照。
   不新增任何数据接口，不改动既有应援/歌词结构；纯前端只读视图。 */
(function () {
  const FALLBACK_URL = 'assets/chants_fallback.json';
  const ALBUM_INFO_URL = 'assets/music-archive.json';
  const CATS = [
    ['all', '全部'],
    ['ONER团歌', 'ONER 团歌'],
    ['岳岳', '岳岳'],
    ['木子洋', '木子洋'],
    ['灵超', '灵超']
  ];

  const state = { songs: [], loaded: false, loading: false, albumYears: {}, albumYearsPending: false, albumYearsLoaded: false, cat: 'all', query: '', focusId: '', open: false, setlistLoaded: false, setlistPending: false };

  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, ch => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[ch]));
  }

  function toast(msg) {
    if (typeof showToast === 'function') showToast(msg);
  }

  function muIcon(name) {
    const map = {
      music: '<path d="M9 18V5l10-2v13"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/>',
      disc: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.2"/>',
      calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4M17 3v4M3 10h18"/>',
      mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3M8 21h8"/>',
      image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="m4 17 5-5 3 3 3-3 5 5"/>'
    };
    return `<svg class="sp-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${map[name] || map.music}</svg>`;
  }

  function songShowsHistoryHtml(song) {
    let shows = [];
    try {
      if (typeof window.getSetlistShowsForSong === 'function') shows = window.getSetlistShowsForSong(song.title) || [];
    } catch (e) { shows = []; }
    if (!shows.length) {
      return `<div class="mu-show-history mu-show-history--empty">${muIcon('music')}<span>歌单库暂无演出记录${state.setlistLoaded ? '' : ' · 载入中'}</span></div>`;
    }
    const rows = shows.map(s => `<button type="button" class="mu-show-row" data-show-date="${esc(s.date)}" data-show-title="${esc(s.title)}" data-show-city="${esc(s.city || '')}" onclick="window.openMusicArchiveShowFromBtn(this)">
      <span class="mu-show-date">${esc(s.date)}</span>
      <span class="mu-show-title">${esc(s.title)}</span>
      <span class="mu-show-go">›</span>
    </button>`).join('');
    return `<details class="mu-show-history">
      <summary>${muIcon('music')}<span>唱过 ${shows.length} 场 · 查看场次</span><span class="mu-show-caret">▾</span></summary>
      <div class="mu-show-list">${rows}</div>
    </details>`;
  }

  function ensureSetlistForSongs() {
    if (state.setlistLoaded || state.setlistPending) return;
    state.setlistPending = true;
    const finish = () => {
      state.setlistPending = false;
      state.setlistLoaded = true;
      if (state.open) render();
    };
    if (typeof window.ensureSetlistLoaded === 'function') {
      window.ensureSetlistLoaded().then(finish).catch(finish);
    } else {
      setTimeout(finish, 600);
    }
  }

  function normalizeSong(raw) {
    if (!raw || !raw.id || !raw.title) return null;
    return {
      id: String(raw.id),
      title: String(raw.title).replace(/\s+/g, ' ').trim(),
      category: String(raw.category || 'ONER团歌').trim(),
      album: String(raw.album || '').trim(),
      content: String(raw.content || ''),
      videoUrl: String(raw.video_url || '')
    };
  }

  function albumKey(name) {
    try {
      return String(name || '').normalize('NFKC').replace(/\s+/g, '').toLowerCase();
    } catch (e) {
      return String(name || '').replace(/\s+/g, '').toLowerCase();
    }
  }

  function loadAlbumYears() {
    if (state.albumYearsLoaded || state.albumYearsPending) return;
    state.albumYearsPending = true;
    fetch(`${ALBUM_INFO_URL}?t=${Date.now()}`, { cache: 'no-store' })
      .then(res => { if (!res.ok) throw new Error(`HTTP ${res.status}`); return res.json(); })
      .then(data => {
        const songs = Array.isArray(data) ? data : (Array.isArray(data && data.songs) ? data.songs : []);
        const map = {};
        songs.forEach(item => {
          const key = albumKey(item && item.album);
          const year = String((item && item.release) || '').slice(0, 4);
          if (key && /^20\d{2}$/.test(year) && !map[key]) map[key] = year;
        });
        state.albumYears = map;
      })
      .catch(() => {})
      .then(() => {
        state.albumYearsPending = false;
        state.albumYearsLoaded = true;
        if (state.open) render();
      });
  }

  function yearOf(album, title) {
    const fromAlbum = state.albumYears[albumKey(album)];
    if (fromAlbum) return fromAlbum;
    const m = `${album} ${title}`.match(/(20\d{2})/);
    return m ? m[1] : '';
  }

  function lyricsPreview(content) {
    return String(content || '')
      .replace(/\[([^\]]+)\]/g, '$1')
      .split(/\r?\n/)
      .map(line => line.trim())
      .filter(line => line && !/^[^：:]{1,6}[：:]$/.test(line))
      .slice(0, 4)
      .join(' / ')
      .slice(0, 120);
  }

  function readFromChant() {
    try {
      if (typeof getChantSongs === 'function') {
        const list = getChantSongs();
        if (Array.isArray(list) && list.length) return list;
      }
    } catch (e) { /* ignore */ }
    return [];
  }

  function loadSongs() {
    loadAlbumYears();
    if (state.loaded) return Promise.resolve(state.songs);
    if (state.loading) return Promise.resolve(state.songs);
    state.loading = true;
    const local = readFromChant();
    if (local.length) {
      state.songs = local.map(normalizeSong).filter(Boolean);
      state.loaded = true;
      state.loading = false;
      render();
      return Promise.resolve(state.songs);
    }
    return fetch(`${FALLBACK_URL}?t=${Date.now()}`, { cache: 'no-store' })
      .then(res => { if (!res.ok) throw new Error(`HTTP ${res.status}`); return res.json(); })
      .then(data => {
        const list = Array.isArray(data) ? data : (Array.isArray(data && data.songs) ? data.songs : []);
        state.songs = list.map(normalizeSong).filter(Boolean);
        state.loaded = true;
        state.loading = false;
        render();
        return state.songs;
      })
      .catch(() => {
        state.loading = false;
        state.loaded = true;
        render();
        return [];
      });
  }

  function filtered() {
    const q = state.query.trim().toLowerCase();
    return state.songs.filter(song => {
      if (state.cat !== 'all' && song.category !== state.cat) return false;
      if (q) {
        const hay = `${song.title} ${song.album} ${song.category} ${song.content}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function songCard(song) {
    const year = yearOf(song.album, song.title);
    const preview = lyricsPreview(song.content);
    return `<div class="mu-card${state.focusId === song.id ? ' is-focus' : ''}" id="mu-card-${esc(song.id)}">
      <div class="mu-card-head">
        <strong>${esc(song.title)}</strong>
        <span class="mu-badge">${esc(song.category)}</span>
      </div>
      <div class="mu-meta">
        <span>${muIcon('disc')} ${esc(song.album || '专辑未标注')}</span>
        ${year ? `<span>${muIcon('calendar')} ${esc(year)}</span>` : `<span>${muIcon('calendar')} 年份未标注</span>`}
      </div>
      ${preview ? `<p class="mu-preview">${esc(preview)}…</p>` : ''}
      ${songShowsHistoryHtml(song)}
      <div class="mu-actions">
        <button type="button" class="mu-btn" onclick="window.openMusicArchiveSong('${esc(song.id)}')">${muIcon('mic')} 应援词</button>
        <button type="button" class="mu-btn" onclick="window.gotoMediaByMusic('${esc(song.id)}')">${muIcon('image')} 查看相关物料</button>
      </div>
    </div>`;
  }

  function ensureModal() {
    let box = document.getElementById('music-archive-modal');
    if (box) return box;
    box = document.createElement('div');
    box.id = 'music-archive-modal';
    box.className = 'mu-modal hidden';
    box.addEventListener('click', ev => { if (ev.target === box) window.closeMusicArchive(); });
    document.body.appendChild(box);
    return box;
  }

  function render() {
    const box = ensureModal();
    if (!state.loaded && !state.loading) { loadSongs(); }
    const rows = filtered();
    const chips = CATS.map(([key, label]) =>
      `<button type="button" class="mu-chip${state.cat === key ? ' is-active' : ''}" onclick="window.setMusicArchiveCat('${esc(key)}')">${esc(label)}</button>`
    ).join('');
    box.innerHTML = `<div class="mu-panel" role="dialog" aria-modal="true" aria-label="音乐档案">
      <div class="mu-head">
        <strong>${muIcon('music')} 音乐档案</strong>
        <button type="button" class="ma-modal-close" onclick="window.closeMusicArchive()" aria-label="关闭">✕</button>
      </div>
      <div class="mu-body">
        <div class="mu-filter-row">${chips}</div>
        <input class="ma-search mu-search" type="search" value="${esc(state.query)}" placeholder="搜歌名 / 专辑 / 应援词，如：Yellow、势不可挡" oninput="window.handleMusicArchiveSearch(this.value)" />
        <div class="mu-count">共 ${rows.length} 首${state.loading ? '（载入中…）' : ''}</div>
        <div class="mu-list">${rows.length ? rows.map(songCard).join('') : '<div class="ma-empty">没有匹配的曲目，换个关键词试试。</div>'}</div>
      </div>
    </div>`;
    if (!state.open) { box.classList.add('hidden'); return; }
    box.classList.remove('hidden');
    document.body.classList.add('travel-modal-open');
    if (state.focusId) {
      const card = document.getElementById(`mu-card-${state.focusId}`);
      if (card && card.scrollIntoView) card.scrollIntoView({ block: 'center' });
    }
  }

  window.openMusicArchive = function (songId) {
    state.open = true;
    state.focusId = String(songId || '');
    if (state.focusId) {
      const found = state.songs.find(s => s.id === state.focusId);
      if (!found) { state.cat = 'all'; state.query = ''; }
    }
    ensureSetlistForSongs();
    render();
  };

  /** 音乐档案 → 歌单库：从单曲唱过场次回到该场歌单详情 */
  window.openMusicArchiveShow = function (date, title, city) {
    window.closeMusicArchive();
    if (typeof window.openSetlistLibrary === 'function') {
      window.openSetlistLibrary({ date: String(date || ''), title: String(title || ''), city: String(city || '') });
    }
  };
  window.openMusicArchiveShowFromBtn = function (btn) {
    if (!btn || !btn.dataset) return;
    window.openMusicArchiveShow(btn.dataset.showDate, btn.dataset.showTitle, btn.dataset.showCity);
  };

  window.closeMusicArchive = function () {
    state.open = false;
    const box = document.getElementById('music-archive-modal');
    if (box) box.classList.add('hidden');
    document.body.classList.remove('travel-modal-open');
    state.focusId = '';
  };

  window.setMusicArchiveCat = function (key) {
    state.cat = CATS.some(([k]) => k === key) ? key : 'all';
    state.focusId = '';
    render();
  };

  window.handleMusicArchiveSearch = function (value) {
    state.query = String(value || '');
    const list = document.querySelector('#music-archive-modal .mu-list');
    if (list) {
      const rows = filtered();
      list.innerHTML = rows.length ? rows.map(songCard).join('') : '<div class="ma-empty">没有匹配的曲目，换个关键词试试。</div>';
      const count = document.querySelector('#music-archive-modal .mu-count');
      if (count) count.textContent = `共 ${rows.length} 首 · 数据来自应援宝典曲库`;
    } else {
      render();
    }
  };

  /** 应援词：优先打开应援宝典曲目详情，缺失时提示 */
  window.openMusicArchiveSong = function (songId) {
    const id = String(songId || '');
    const song = state.songs.find(s => s.id === id);
    window.closeMusicArchive();
    if (typeof window.openChantSong === 'function' && id) {
      try {
        window.openChantSong(id);
        return;
      } catch (e) { /* fallthrough */ }
    }
    if (song) toast(`${song.title}：请到「应援宝典」搜索歌名查看完整应援词`);
    else toast('未找到该曲目的应援词');
  };

  /** 音乐档案 → 物料墙：切到封面墙并按歌名/专辑过滤 */
  window.gotoMediaByMusic = function (songId) {
    const song = state.songs.find(s => s.id === String(songId || ''));
    if (!song) return;
    window.closeMusicArchive();
    if (typeof window.setDailySubTab === 'function') window.setDailySubTab('archive');
    const keyword = song.title.replace(/\s*\(.*?\)\s*/g, '').trim() || song.title;
    if (typeof window.handleMediaArchiveSearch === 'function') window.handleMediaArchiveSearch(keyword);
    toast(`已按「${keyword}」筛选相关物料`);
  };

  /** 物料墙 → 音乐档案：按标题/标签命中曲目或专辑名 */
  window.matchMusicForItem = function (item) {
    if (!item || !state.songs.length) return [];
    const hay = `${item.desc || ''} ${item.title || ''} ${Array.isArray(item.tags) ? item.tags.join(' ') : ''}`.toLowerCase();
    if (!hay.trim()) return [];
    const hits = [];
    state.songs.forEach(song => {
      const title = song.title.replace(/\s*\(.*?\)\s*/g, '').toLowerCase().trim();
      const album = song.album.toLowerCase().trim();
      const hitTitle = title && title.length >= 3 && hay.includes(title);
      const hitAlbum = album && album.length >= 3 && album !== 'oner' && hay.includes(album);
      if (hitTitle || hitAlbum) hits.push(song);
    });
    return hits.slice(0, 3);
  };

  window.preloadMusicArchive = function () {
    if (!state.loaded && !state.loading) loadSongs();
  };

  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    const box = document.getElementById('music-archive-modal');
    if (box && !box.classList.contains('hidden')) window.closeMusicArchive();
  });

  document.addEventListener('onerland:setlist-ready', () => {
    state.setlistLoaded = true;
    state.setlistPending = false;
    if (state.open) render();
  });
})();
