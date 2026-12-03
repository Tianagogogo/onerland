/* ================= 🎵 演出歌单：2018-2026 全站歌单库 ================= */
// 数据来源：assets/setlists.json（由《ONER演出歌曲汇总 2018-2026.xlsx》离线生成）
// 纯静态、按需加载：进站不请求，第一次点「歌单」才拉一次（约 70KB），不消耗 Supabase 额度。
(function () {
  const DATA_URL = 'assets/setlists.json';
  const CACHE_KEY = 'onerland_setlist_db_v1';
  let dbPromise = null;
  let dbCache = null;
  let activeTab = 'shows';
  let query = '';
  let onlyUnheard = false;

  function esc(text) {
    return String(text == null ? '' : text).replace(/[&<>"']/g, ch => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[ch]));
  }

  function normTitle(text) {
    return String(text || '').replace(/[\s·・\-—_()（）【】\[\]|/]/g, '').toLowerCase();
  }

  function dayDiff(a, b) {
    const pa = Date.parse(String(a) + 'T00:00:00Z');
    const pb = Date.parse(String(b) + 'T00:00:00Z');
    if (isNaN(pa) || isNaN(pb)) return NaN;
    return Math.round((pa - pb) / 86400000);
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
    })).filter(s => s.title) : [];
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

  // ================= 弹窗 =================
  function ensureModal() {
    let box = document.getElementById('setlist-modal');
    if (box) return box;
    box = document.createElement('div');
    box.id = 'setlist-modal';
    box.className = 'setlist-modal hidden';
    box.innerHTML = `<div class="setlist-panel" role="dialog" aria-modal="true" aria-label="演出歌单库">
      <div class="setlist-head">
        <strong id="setlist-title">🎵 演出歌单库</strong>
        <button type="button" class="setlist-close" onclick="closeSetlistLibrary()" aria-label="关闭">✕</button>
      </div>
      <div class="setlist-tabs" id="setlist-tabs">
        <button type="button" data-setlist-tab="shows" class="setlist-tab is-active">📀 场次歌单</button>
        <button type="button" data-setlist-tab="heard" class="setlist-tab">🎤 我听过的歌</button>
        <button type="button" data-setlist-tab="songs" class="setlist-tab">📚 全部歌曲</button>
      </div>
      <div class="setlist-search-row">
        <input id="setlist-search" type="search" placeholder="🔍 搜歌名 / 演出名 / 城市" class="setlist-search" />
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
    setTabs();
    if (activeTab === 'shows') {
      if (title) title.textContent = `🎵 场次歌单（${dbCache.shows.length} 场）`;
      const rows = dbCache.shows.filter(s => {
        if (!query) return true;
        return `${s.date} ${s.title} ${s.city} ${s.songs.join(' ')}`.toLowerCase().includes(query);
      });
      if (stat) stat.textContent = `共 ${dbCache.shows.length} 场演出有歌单记录，按日期从近到远排列；点任意一场看当天唱了什么。`;
      body.innerHTML = rows.length ? rows.map(s => {
        const hit = findSetlistShow({ date: s.date, title: s.title, city: s.city });
        const mine = hit && isMyShow(s);
        return `<button type="button" class="setlist-show-row${mine ? ' is-mine' : ''}" data-setlist-show="${esc(s.date)}|${esc(s.title)}">
          <span class="setlist-show-date">${esc(s.date)}</span>
          <span class="setlist-show-main"><strong>${esc(s.title)}</strong><em>${esc(s.city || '')}${mine ? ' · 你去过' : ''}</em></span>
          <span class="setlist-show-count">${s.songs.length} 首</span>
        </button>`;
      }).join('') : `<p class="setlist-empty">没有匹配的场次。</p>`;
      body.querySelectorAll('[data-setlist-show]').forEach(btn => {
        btn.onclick = () => {
          const [date, ...rest] = btn.dataset.setlistShow.split('|');
          const show = dbCache.shows.find(s => s.date === date && s.title === rest.join('|'));
          if (show) renderShowDetail(show);
        };
      });
      return;
    }
    if (activeTab === 'songs') {
      const heard = buildHeardStats();
      const heardMap = new Map(heard.list.map(h => [h.title, h.times]));
      if (title) title.textContent = `📚 全部歌曲（${dbCache.songs.length} 首）`;
      let rows = dbCache.songs.slice();
      if (onlyUnheard) rows = rows.filter(s => !heardMap.get(s.title));
      if (query) rows = rows.filter(s => `${s.title} ${s.lastShow} ${s.tag}`.toLowerCase().includes(query));
      if (stat) stat.textContent = `共 ${dbCache.songs.length} 首有演唱记录；你现场听过 ${heard.heardCount} 首。`;
      body.innerHTML = rows.length ? rows.map(s => {
        const times = heardMap.get(s.title) || 0;
        return `<div class="setlist-song-row">
          <span class="setlist-song-name">${esc(s.title)}${s.tag ? `<em>${esc(s.tag)}</em>` : ''}</span>
          <span class="setlist-song-meta">共唱 ${s.count} 次${s.lastDate ? ` · 最近 ${esc(s.lastDate)} ${esc(s.lastShow)}` : ''}</span>
          <span class="setlist-song-mine">${times ? `你听过 ${times} 次` : '还没听过'}</span>
        </div>`;
      }).join('') : `<p class="setlist-empty">没有匹配的歌曲。</p>`;
      return;
    }
    // heard
    const heard = buildHeardStats();
    if (title) title.textContent = '🎤 我听过的歌';
    let rows = heard.list.slice();
    if (query) rows = rows.filter(s => s.title.toLowerCase().includes(query));
    if (onlyUnheard) rows = [];
    const unheard = dbCache.songs.filter(s => !heard.list.some(h => h.title === s.title));
    if (stat) {
      stat.textContent = heard.shows.length
        ? `按本机足迹匹配到 ${heard.shows.length} 场歌单，覆盖 ${heard.heardCount}/${heard.totalSongs} 首歌。`
        : '本机还没有可匹配的足迹：去「足迹」点亮看过的场次，这里就会自动算出你现场听过哪些歌。';
    }
    if (!rows.length && !onlyUnheard) {
      body.innerHTML = `<p class="setlist-empty">还没有匹配到现场记录。</p>`;
      return;
    }
    const listHtml = rows.map(s => `<div class="setlist-song-row is-heard">
        <span class="setlist-song-name">${esc(s.title)}</span>
        <span class="setlist-song-meta">${s.shows.length} 场 · ${s.shows.slice(0, 3).map(x => esc(x.date.slice(5))).join(' / ')}${s.shows.length > 3 ? ' …' : ''}</span>
        <span class="setlist-song-mine">听过 ${s.times} 次</span>
      </div>`).join('');
    const unheardHtml = (onlyUnheard ? unheard : []).map(s => `<div class="setlist-song-row">
        <span class="setlist-song-name">${esc(s.title)}</span>
        <span class="setlist-song-meta">共唱 ${s.count} 次 · 最近 ${esc(s.lastDate)}</span>
        <span class="setlist-song-mine">还没听过</span>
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
    if (title) title.textContent = `🎵 ${show.date} · ${show.title}`;
    if (stat) stat.textContent = `${show.city ? show.city + ' · ' : ''}共 ${show.songs.length} 首${isMyShow(show) ? ' · 这场你在现场' : ''}`;
    const heard = buildHeardStats();
    const timesMap = new Map(heard.list.map(h => [h.title, h.times]));
    body.innerHTML = `<button type="button" class="setlist-back" onclick="window.__setlistBack && window.__setlistBack()">‹ 返回列表</button>
      <ol class="setlist-songs">${show.songs.map((song, i) => {
        const total = (dbCache.songs.find(s => s.title === song) || {}).count || 0;
        const mine = timesMap.get(song) || 0;
        return `<li><span class="setlist-idx">${i + 1}</span>
          <span class="setlist-song-name">${esc(song)}</span>
          <span class="setlist-song-meta">${total ? `史唱 ${total} 次` : ''}${mine ? ` · 你听过 ${mine} 次` : ''}</span></li>`;
      }).join('')}</ol>`;
  }

  window.__setlistBack = () => { activeTab = 'shows'; render(); };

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
    const input = document.getElementById('setlist-search');
    if (input) input.value = '';
    const check = document.getElementById('setlist-unheard');
    if (check) check.checked = false;
    render();
    if (targetShow) {
      const hit = findSetlistShow(targetShow);
      if (hit) renderShowDetail(hit);
    }
  }
  window.openSetlistLibrary = openSetlistLibrary;

  function closeSetlistLibrary() {
    const box = document.getElementById('setlist-modal');
    if (box) box.classList.add('hidden');
  }
  window.closeSetlistLibrary = closeSetlistLibrary;

  /** 足迹档案卡片用：有歌单才生成按钮 */
  function setlistPillHtml(meta) {
    if (!dbCache) return '';
    const hit = findSetlistShow(meta);
    if (!hit) return '';
    return `<button type="button" title="查看这一场的演出歌单" onclick="event.stopPropagation(); openSetlistLibrary({date:'${esc(hit.date)}',title:'${esc(hit.title)}',city:'${esc(hit.city)}'})" class="plan-chip setlist-pill">🎵 歌单 ${hit.songs.length} 首</button>`;
  }
  window.setlistPillHtml = setlistPillHtml;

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
