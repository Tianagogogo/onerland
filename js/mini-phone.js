/* ================= 📱 小手机视图 =================
   封面墙页面内的「小手机」模式：锁屏 → 桌面 → 动态 / 相册 / 封面墙 / 足迹 / 我的收藏。
   数据与封面墙共用 data/media-archive.json（由 media-archive.js 统一加载与来源过滤），不另存一份。
   喜欢计数走 /api/likes（Cloudflare Pages Functions + KV），无登录；接口不可用时降级为本机计数。 */
(function () {
  'use strict';

  const LIKED_KEY = 'mp_liked_v1';
  const FAV_KEY = 'mp_favs_v1';
  const COUNT_KEY = 'mp_counts_v1';
  const API = '/api/likes';

  const MEMBER_LABEL = {
    oner: 'ONER', yue: '岳岳', yang: '木子洋', ling: '灵超',
    ling_yue: '灵超 · 岳岳', yang_yue: '木子洋 · 岳岳', yang_ling: '木子洋 · 灵超'
  };
  const MEMBER_SHORT = { oner: 'ONER', yue: '岳岳', yang: '木子洋', ling: '灵超' };
  const MEMBER_INITIAL = { oner: 'ON', yue: '岳', yang: '洋', ling: '超' };
  const PLATFORM_LABEL = { douyin: '抖音', tiktok: 'TikTok', xiaohongshu: '小红书', instagram: 'Instagram', youtube: 'YouTube', bilibili: 'B站' };
  const WALL_FILTERS = [['all', '全部'], ['yue', '岳岳'], ['ling', '灵超'], ['yang', '木子洋'], ['oner', '团']];
  const WALLPAPER_ID = '7712142532545685094'; // 2026-11-26 练习室三人团照（合肥站预售那条）
  const ALLOWED = ['oner', 'yue', 'yang', 'ling', 'ling_yue', 'yang_yue', 'yang_ling'];

  const state = {
    host: null,
    route: 'lock',
    feedLimit: 24,
    albumLimit: 45,
    wallMember: 'all',
    wallLimit: 40,
    viewerIndex: -1,
    flashId: '',
    counts: readJson(COUNT_KEY, {}),
    liked: new Set(readJson(LIKED_KEY, [])),
    favs: readJson(FAV_KEY, []),
    degraded: false,
    clockTimer: 0,
    intro: false,
    introTimer: 0,
    call: null,          // 当前通话 { key, phase, startedAt, timeText, fileIdx }
    lastCall: '',        // 上一次拨打的成员，用于「再打一次」
    lastAudio: {},       // 各成员上一段音频下标，保证连续拨打不重复
    mountedAt: 0
  };

  // ---------- 工具 ----------
  function readJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return fallback;
      const val = JSON.parse(raw);
      return val == null ? fallback : val;
    } catch (e) { return fallback; }
  }
  function writeJson(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) { /* 忽略隐私模式写入失败 */ }
  }
  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  }
  function mediaApi() { return window.ONER_MEDIA_ARCHIVE || null; }
  function allItems() {
    const api = mediaApi();
    const list = api && typeof api.items === 'function' ? api.items() : [];
    return (Array.isArray(list) ? list : []).filter(it => ALLOWED.includes(String(it.member || '')));
  }
  function findItem(id) { return allItems().find(it => String(it.id) === String(id)) || null; }

  function coverList(cover) {
    const api = mediaApi();
    if (api && typeof api.coverCandidates === 'function') return api.coverCandidates(cover);
    const c = String(cover || '').trim();
    if (!c) return [];
    if (/^https?:\/\//i.test(c)) return [c];
    const base = c.split('/').pop();
    return c.startsWith('assets/') ? [c, 'https://img.onerland.com/covers/' + base] : ['https://img.onerland.com/covers/' + c, '/assets/covers/' + base];
  }

  // 封面两处地址兜底 + 冷银占位图（不出现破图图标）
  function imgHtml(item, cls, eager) {
    const list = coverList(item && item.cover);
    if (!list.length) return `<div class="mp-ph">封面缺失</div>`;
    const attr = esc(JSON.stringify(list.slice(1)));
    return `<img class="${cls || ''}" src="${esc(list[0])}" alt="" loading="${eager ? 'eager' : 'lazy'}" decoding="async" data-alt="${attr}" data-idx="0" onerror="MiniPhone.imgFail(this)">`;
  }
  function imgFail(img) {
    const raw = img.getAttribute('data-alt') || '[]';
    let rest = [];
    try { rest = JSON.parse(raw) || []; } catch (e) { rest = []; }
    if (rest.length) {
      const next = rest.shift();
      img.setAttribute('data-alt', JSON.stringify(rest));
      img.src = next;
      return;
    }
    const ph = document.createElement('div');
    ph.className = 'mp-ph';
    ph.textContent = '封面未就绪';
    if (img.parentNode) img.parentNode.replaceChild(ph, img);
  }

  function pad2(n) { return String(n).padStart(2, '0'); }
  function nowText() { const d = new Date(); return `${d.getHours()}:${pad2(d.getMinutes())}`; }
  function dateText(d) {
    const w = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'][d.getDay()];
    return `${d.getMonth() + 1}月${d.getDate()}日 ${w}`;
  }
  function parseDay(dateStr) {
    const m = String(dateStr || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return null;
    return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  }
  function dayDiff(dateStr) {
    const d = parseDay(dateStr);
    if (!d) return null;
    const n = new Date();
    const today = new Date(n.getFullYear(), n.getMonth(), n.getDate());
    return Math.round((today - d) / 86400000);
  }
  function relTime(dateStr) {
    const diff = dayDiff(dateStr);
    if (diff == null) return String(dateStr || '');
    if (diff <= 0) return '今天';
    if (diff === 1) return '昨天';
    if (diff >= 2 && diff <= 6) {
      const d = parseDay(dateStr);
      return ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'][d.getDay()];
    }
    const d = parseDay(dateStr);
    return `${d.getMonth() + 1}月${d.getDate()}日`;
  }
  function dayLabel(dateStr) {
    const d = parseDay(dateStr);
    if (!d) return String(dateStr || '未知日期');
    return `${d.getMonth() + 1}月${d.getDate()}日`;
  }
  function memberName(item) {
    const key = String(item && item.member || '');
    return MEMBER_LABEL[key] || MEMBER_SHORT[key] || 'ONER';
  }
  function platformName(item) { return PLATFORM_LABEL[String(item && item.platform || '')] || '原帖'; }
  function summary(item) {
    const desc = String(item && item.desc || '').trim();
    if (desc) return desc.replace(/\s+/g, ' ');
    const tags = Array.isArray(item && item.tags) ? item.tags.filter(Boolean) : [];
    return tags.length ? tags.join(' · ') : '点击查看原帖';
  }
  function sortedItems() {
    return allItems()
      .slice()
      .sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.id).localeCompare(String(a.id)));
  }
  function likeCount(id) {
    const v = state.counts[String(id)];
    return Number.isFinite(Number(v)) ? Number(v) : 0;
  }

  // ---------- 喜欢计数 ----------
  function hydrateCounts(ids) {
    const list = (ids || []).map(String).filter(Boolean);
    if (!list.length) return Promise.resolve();
    const chunk = list.slice(0, 120);
    return fetch(`${API}?ids=${encodeURIComponent(chunk.join(','))}`, { cache: 'no-store' })
      .then(res => { if (!res.ok) throw new Error(`HTTP ${res.status}`); return res.json(); })
      .then(json => {
        const counts = (json && json.counts) || {};
        Object.keys(counts).forEach(id => { state.counts[id] = Number(counts[id]) || 0; });
        if (json && json.degraded) state.degraded = true;
        writeJson(COUNT_KEY, state.counts);
        syncCountLabels(chunk);
      })
      .catch(() => { state.degraded = true; });
  }
  function syncCountLabels(ids) {
    (ids || []).forEach(id => {
      document.querySelectorAll(`.mp-like[data-id="${id}"]`).forEach(btn => {
        btn.querySelector('.mp-like-num').textContent = String(likeCount(id));
      });
    });
  }
  function toggleLike(id, btn) {
    const sid = String(id);
    const on = !state.liked.has(sid);
    const prev = likeCount(sid);
    const next = Math.max(0, prev + (on ? 1 : -1));
    if (on) state.liked.add(sid); else state.liked.delete(sid);
    writeJson(LIKED_KEY, Array.from(state.liked));
    state.counts[sid] = next;
    writeJson(COUNT_KEY, state.counts);
    if (btn) {
      btn.classList.toggle('is-on', on);
      const num = btn.querySelector('.mp-like-num');
      if (num) num.textContent = String(next);
    }
    if (on) {
      if (!state.favs.includes(sid)) {
        state.favs.unshift(sid);
        writeJson(FAV_KEY, state.favs);
      }
    } else if (state.favs.includes(sid)) {
      state.favs = state.favs.filter(x => x !== sid);
      writeJson(FAV_KEY, state.favs);
    }
    fetch(API, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: sid, action: on ? 'like' : 'unlike' })
    })
      .then(res => { if (!res.ok) throw new Error(`HTTP ${res.status}`); return res.json(); })
      .then(json => {
        if (json && Number.isFinite(Number(json.count))) {
          state.counts[sid] = Number(json.count);
          writeJson(COUNT_KEY, state.counts);
          syncCountLabels([sid]);
        }
      })
      .catch(() => {
        state.degraded = true;
        // 接口不可用：保留本机计数，不回滚用户点击
      });
  }

  // ---------- 图标 ----------
  const ICON = {
    feed: '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5.5h16v10.2H9.6L5 19.4V15.7H4z"/><path d="M8 9.2h8M8 12.4h5.4"/></svg>',
    album: '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="3.6" y="5" width="16.8" height="14" rx="2.6"/><circle cx="8.6" cy="10" r="1.5"/><path d="M4.6 17l4.6-4.4 3.2 3 2.6-2.3 3.9 3.7"/></svg>',
    wall: '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="4" width="7" height="9" rx="1.6"/><rect x="13" y="4" width="7" height="5.4" rx="1.6"/><rect x="4" y="15" width="7" height="5" rx="1.6"/><rect x="13" y="11.4" width="7" height="8.6" rx="1.6"/></svg>',
    trail: '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M8.4 4.6c2.4 0 3.4 2 2.6 3.7-.8 1.7-3.2 2-3.9 3.6-.7 1.6.7 3 2.3 3"/><path d="M13.6 8.2c1.8 0 2.6 1.5 2 2.8-.6 1.3-2.4 1.5-2.9 2.7"/><circle cx="8.2" cy="18.4" r="1.7"/><circle cx="15.4" cy="16.2" r="1.5"/></svg>',
    fav: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19.4s-6.9-4.2-6.9-8.4A3.9 3.9 0 0 1 12 8.3a3.9 3.9 0 0 1 6.9 2.7c0 4.2-6.9 8.4-6.9 8.4z"/></svg>',
    back: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 5.5L8 12l6.5 6.5"/></svg>',
    close: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    bell: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M6.5 9.5a5.5 5.5 0 0 1 11 0c0 3.2.8 4.6 1.6 5.4H4.9c.8-.8 1.6-2.2 1.6-5.4z"/><path d="M10 18a2 2 0 0 0 4 0"/></svg>',
    torch: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 3h6v3.4l-1.4 1.8v11.2a1.6 1.6 0 0 1-3.2 0V8.2L9 6.4z"/></svg>',
    camera: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3.4" y="7" width="17.2" height="12" rx="3"/><circle cx="12" cy="13" r="3.3"/><path d="M8.6 7l1.2-2h4.4l1.2 2"/></svg>',
    phone: '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M6.2 3.8h3.1l1.5 3.5-2.1 1.4a11.4 11.4 0 0 0 5.6 5.6l1.4-2.1 3.5 1.5v3.1c0 1-.8 1.8-1.8 1.8A16.2 16.2 0 0 1 4.4 5.6c0-1 .8-1.8 1.8-1.8z"/></svg>',
    call: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6.2 3.8h3.1l1.5 3.5-2.1 1.4a11.4 11.4 0 0 0 5.6 5.6l1.4-2.1 3.5 1.5v3.1c0 1-.8 1.8-1.8 1.8A16.2 16.2 0 0 1 4.4 5.6c0-1 .8-1.8 1.8-1.8z"/></svg>',
    hang: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" style="transform:rotate(135deg)"><path d="M6.2 3.8h3.1l1.5 3.5-2.1 1.4a11.4 11.4 0 0 0 5.6 5.6l1.4-2.1 3.5 1.5v3.1c0 1-.8 1.8-1.8 1.8A16.2 16.2 0 0 1 4.4 5.6c0-1 .8-1.8 1.8-1.8z"/></svg>',
    chevL: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M14.5 5.5L8 12l6.5 6.5"/></svg>',
    chevR: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M9.5 5.5L16 12l-6.5 6.5"/></svg>',
    signal: '<svg width="15" height="11" viewBox="0 0 16 12" fill="currentColor"><rect x="0" y="7" width="3" height="5" rx="1"/><rect x="4.4" y="5" width="3" height="7" rx="1"/><rect x="8.8" y="2.6" width="3" height="9.4" rx="1"/><rect x="13.2" y="0" width="3" height="12" rx="1" opacity=".38"/></svg>',
    wifi: '<svg width="15" height="11" viewBox="0 0 16 12" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M1.4 4.2a10 10 0 0 1 13.2 0"/><path d="M3.8 6.9a6.4 6.4 0 0 1 8.4 0"/><path d="M6.2 9.4a2.8 2.8 0 0 1 3.6 0"/></svg>',
    batt: '<svg width="22" height="11" viewBox="0 0 24 12" fill="none" stroke="currentColor" stroke-width="1.2"><rect x="0.6" y="0.9" width="19" height="10.2" rx="3"/><rect x="2.4" y="2.7" width="13.4" height="6.6" rx="1.8" fill="currentColor" stroke="none"/><path d="M21.4 4.2v3.6" stroke-width="1.8" stroke-linecap="round"/></svg>'
  };

  // ---------- 电话 ----------
  // 每位成员可挂多段音频；有第二段起自动随机且不打上一段
  const PHONE_PEOPLE = [
    { key: 'yue',  name: '岳岳',   handle: '@PINKRAY', files: ['assets/audio/phone/yue.m4a'] },
    { key: 'yang', name: '木子洋', handle: '@KWIN',    files: ['assets/audio/phone/kwin.m4a'] },
    { key: 'ling', name: '灵超',   handle: '@DIDI',    files: ['assets/audio/phone/ling.m4a'] }
  ];
  const phoneAudios = {};   // key -> [Audio]
  let ringTimer = 0;
  let callTimer = 0;
  let ringCtx = null;

  function phonePerson(key) {
    return PHONE_PEOPLE.find(p => p.key === key) || null;
  }
  function phoneAudioPool(p) {
    if (!phoneAudios[p.key]) {
      phoneAudios[p.key] = p.files.map(url => {
        const a = new Audio(url);
        a.preload = 'auto';
        try { a.load(); } catch (e) { /* 忽略 */ }
        return a;
      });
    }
    return phoneAudios[p.key];
  }
  function phonePreload() {
    PHONE_PEOPLE.forEach(p => phoneAudioPool(p));
  }
  function phoneAvatar(key, cls) {
    const it = sortedItems().find(x => String(x.member) === key);
    if (!it || !it.cover) return `<span class="${cls ? cls + ' ' : ''}mp-ava-fallback">${esc(MEMBER_INITIAL[key] || '')}</span>`;
    return imgHtml(it, cls || '');
  }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  function phoneListHtml() {
    const p = state.lastCall ? phonePerson(state.lastCall) : null;
    const again = p ? `<button type="button" class="mp-call-again" onclick="MiniPhone.dial('${p.key}')">
        <span class="mp-call-again-ico">${ICON.call}</span>再打一次 · ${esc(p.name)}
      </button>` : '';
    const rows = PHONE_PEOPLE.map(item => `
      <button type="button" class="mp-person" onclick="MiniPhone.dial('${item.key}')">
        <span class="mp-person-ava">${phoneAvatar(item.key)}</span>
        <span class="mp-person-txt">
          <span class="mp-person-name">${esc(item.name)}</span>
          <span class="mp-person-sub">${esc(item.handle)}</span>
        </span>
        <span class="mp-person-act">${ICON.call}</span>
      </button>`).join('');
    return `<div class="mp-app-view mp-phone-view">
      <div class="mp-appbar">
        <button type="button" class="mp-back" aria-label="返回桌面" onclick="MiniPhone.home()">${ICON.back}</button>
        <span class="mp-appbar-title">电话</span>
        <span class="mp-appbar-sub">${PHONE_PEOPLE.length} 位联系人</span>
      </div>
      <div class="mp-app-body mp-phone-body">
        ${again}
        <div class="mp-person-list">${rows}</div>
        <div class="mp-phone-note">点一下拨号，接通后有语音彩蛋</div>
      </div>
    </div>`;
  }

  function callHtml() {
    const c = state.call;
    const p = c ? phonePerson(c.key) : null;
    if (!p) return phoneListHtml();
    const status = c.phase === 'ringing' ? '正在呼叫…' : (c.phase === 'ended' ? '通话结束' : c.timeText);
    return `<div class="mp-call${c.phase === 'in' ? ' is-in' : ''}${c.phase === 'ended' ? ' is-ended' : ''}" id="mp-call">
      <div class="mp-call-top">${esc(p.name)}</div>
      <div class="mp-call-ava">${phoneAvatar(c.key, 'mp-call-img')}</div>
      <div class="mp-call-status" id="mp-call-status">${esc(status)}</div>
      <div class="mp-call-waves"><i></i><i></i><i></i><i></i><i></i><i></i></div>
      <button type="button" class="mp-call-hang" onclick="MiniPhone.hangup()" aria-label="挂断">${ICON.hang}</button>
    </div>`;
  }

  function dial(key) {
    const p = phonePerson(key);
    if (!p) return;
    phoneStop();
    state.call = { key, phase: 'ringing', startedAt: 0, timeText: '通话中 00:00', fileIdx: -1 };
    state.lastCall = '';
    state.route = 'call';
    paint();
    playRingtone();
    ringTimer = window.setTimeout(connectCall, 2400);
  }

  // 响铃：WebAudio 合成的两声铃声（用户点按触发链路内启动，不受自动播放限制）
  function playRingtone() {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ringCtx = ringCtx || new AC();
      if (ringCtx.state === 'suspended') ringCtx.resume();
      const t0 = ringCtx.currentTime;
      for (let i = 0; i < 2; i += 1) {
        const s = t0 + i * 0.9;
        const g = ringCtx.createGain();
        g.gain.setValueAtTime(0, s);
        g.gain.linearRampToValueAtTime(0.16, s + 0.04);
        g.gain.setValueAtTime(0.16, s + 0.34);
        g.gain.linearRampToValueAtTime(0, s + 0.44);
        g.connect(ringCtx.destination);
        [440, 480].forEach(f => {
          const o = ringCtx.createOscillator();
          o.type = 'sine';
          o.frequency.value = f;
          o.connect(g);
          o.start(s);
          o.stop(s + 0.5);
        });
      }
      if (navigator.vibrate) { try { navigator.vibrate([160, 100, 160]); } catch (e) { /* 忽略 */ } }
    } catch (e) { /* 无声也不影响流程 */ }
  }

  function connectCall() {
    const c = state.call;
    if (!c || c.phase !== 'ringing') return;
    if (ringTimer) { window.clearTimeout(ringTimer); ringTimer = 0; }
    const p = phonePerson(c.key);
    c.phase = 'in';
    c.startedAt = Date.now();
    c.timeText = '通话中 00:00';
    paint();
    startCallTimer();

    const pool = phoneAudioPool(p);
    let idx = 0;
    if (pool.length > 1) {
      const last = state.lastAudio[c.key];
      do { idx = Math.floor(Math.random() * pool.length); } while (idx === last);
    }
    state.lastAudio[c.key] = idx;
    c.fileIdx = idx;
    const audio = pool[idx];
    if (audio) {
      try {
        audio.pause();
        audio.currentTime = 0;
        audio.onended = autoEndCall;
        c.audio = audio;
        const tryPlay = attempt => {
          const pr = audio.play();
          if (pr && pr.catch) {
            pr.catch(() => {
              if (attempt === 0) window.setTimeout(() => tryPlay(1), 220);
              else window.setTimeout(autoEndCall, 1600); // 声音起不来也别把用户卡在通话页
            });
          }
        };
        tryPlay(0);
      } catch (e) { window.setTimeout(autoEndCall, 1600); }
    } else {
      ringTimer = window.setTimeout(autoEndCall, 6000);
    }
  }

  function startCallTimer() {
    stopCallTimer();
    callTimer = window.setInterval(() => {
      const c = state.call;
      if (!c || c.phase !== 'in') return;
      const sec = Math.max(0, Math.floor((Date.now() - c.startedAt) / 1000));
      c.timeText = `通话中 ${pad2(Math.floor(sec / 60))}:${pad2(sec % 60)}`;
      const el = document.getElementById('mp-call-status');
      if (el) el.textContent = c.timeText;
    }, 500);
  }
  function stopCallTimer() {
    if (callTimer) { window.clearInterval(callTimer); callTimer = 0; }
  }

  function autoEndCall() {
    const c = state.call;
    if (!c || c.phase !== 'in') return;
    c.phase = 'ended';
    stopCallTimer();
    const el = document.getElementById('mp-call-status');
    if (el) el.textContent = '通话结束';
    const call = document.getElementById('mp-call');
    if (call) call.classList.add('is-ended');
    window.setTimeout(() => {
      if (state.route === 'call' && state.call === c) backToPhone();
    }, 1000);
  }

  function hangup() {
    const c = state.call;
    if (!c) { state.route = 'phone'; paint(); return; }
    backToPhone();
  }

  function backToPhone() {
    const key = state.call ? state.call.key : '';
    state.lastCall = key;
    phoneStop();
    state.call = null;
    state.route = 'phone';
    paint();
  }

  function phoneStop() {
    if (ringTimer) { window.clearTimeout(ringTimer); ringTimer = 0; }
    stopCallTimer();
    Object.keys(phoneAudios).forEach(k => {
      phoneAudios[k].forEach(a => {
        try { a.onended = null; a.pause(); a.currentTime = 0; } catch (e) { /* 忽略 */ }
      });
    });
  }

  // ---------- 结构 ----------
  function shellHtml() {
    return `<div class="mp-shell" id="mp-shell">
      <div class="mp-device">
        <div class="mp-notch"></div>
        <div class="mp-screen" id="mp-screen">
          <div class="mp-statusbar" id="mp-statusbar">
            <span class="mp-status-time">${nowText()}</span>
            <span class="mp-status-icons">${ICON.signal}${ICON.wifi}${ICON.batt}</span>
          </div>
          <div class="mp-viewport" id="mp-viewport"></div>
          <button type="button" class="mp-homebar" aria-label="回到桌面" onclick="MiniPhone.home()"><span></span></button>
        </div>
      </div>
    </div>`;
  }

  function lockHtml() {
    const items = sortedItems();
    const latest = items.slice(0, 4);
    const wall = findItem(WALLPAPER_ID);
    const bgList = wall ? coverList(wall.cover) : [];
    const bg = bgList[0] || '';
    const rest = esc(JSON.stringify(bgList.slice(1)));
    const bgImg = bg
      ? `<img class="mp-lock-bg-fill" src="${esc(bg)}" alt="" draggable="false" onerror="this.style.display='none'">`
        + `<img class="mp-lock-bg-img" src="${esc(bg)}" alt="" draggable="false" data-alt="${rest}" onerror="MiniPhone.imgFail(this)">`
      : '';
    const intro = !!state.intro && latest.length > 0;
    const notes = latest.length ? latest.map((it, i) => `
      <button type="button" class="mp-note" data-id="${esc(it.id)}"${intro ? ` style="--mp-intro-i:${i}"` : ''} onclick="MiniPhone.fromNote('${esc(it.id)}')">
        <span class="mp-note-icon">${ICON.bell}</span>
        <span class="mp-note-body">
          <span class="mp-note-kicker"><span>ONERLAND 动态</span><span>${esc(relTime(it.date))}</span></span>
          <span class="mp-note-title">${esc(memberName(it))} 发布了新动态</span>
          <span class="mp-note-desc">${esc(summary(it))}</span>
        </span>
        <span class="mp-note-thumb">${imgHtml(it)}</span>
      </button>`).join('') : '<div class="mp-note"><span class="mp-note-body"><span class="mp-note-title">暂无动态</span></span></div>';
    const d = new Date();
    return `<div class="mp-lock" id="mp-lock">
      <div class="mp-lock-bg">${bg ? bgImg : ''}</div>
      <div class="mp-lock-inner">
        <div class="mp-lock-time" id="mp-lock-time">${nowText()}</div>
        <div class="mp-lock-date" id="mp-lock-date">${dateText(d)}</div>
        <div class="mp-lock-notes${intro ? ' is-intro' : ''}" id="mp-lock-notes">${notes}</div>
        <div class="mp-lock-foot">
          <button type="button" class="mp-lock-key" aria-label="手电筒（装饰）">${ICON.torch}</button>
          <span class="mp-lock-hint">上滑解锁</span>
          <button type="button" class="mp-lock-key" aria-label="相机（装饰）">${ICON.camera}</button>
        </div>
      </div>
    </div>`;
  }

  function statusbarFor(route) {
    const bar = document.getElementById('mp-statusbar');
    const screen = document.getElementById('mp-screen');
    if (!bar) return;
    const light = route === 'lock' || route === 'call';
    bar.classList.toggle('is-light', light);
    if (screen) screen.classList.toggle('is-dark', light);
  }

  function homeHtml() {
    const apps = [
      ['feed', '动态', ICON.feed, true],
      ['album', '相册', ICON.album, false],
      ['wall', '封面墙', ICON.wall, false],
      ['trail', '足迹', ICON.trail, false]
    ];
    return `<div class="mp-home">
      <div class="mp-home-grid">
        ${apps.map(([key, label, icon, accent]) => `
          <button type="button" class="mp-app" onclick="MiniPhone.open('${key}')">
            <span class="mp-app-icon${accent ? ' is-accent' : ''}">${icon}</span>
            <span class="mp-app-label">${label}</span>
          </button>`).join('')}
      </div>
      <div class="mp-home-grid mp-home-grid-second">
        <button type="button" class="mp-app" onclick="MiniPhone.open('phone')">
          <span class="mp-app-icon">${ICON.phone}</span>
          <span class="mp-app-label">电话</span>
        </button>
        <button type="button" class="mp-app" onclick="MiniPhone.open('fav')">
          <span class="mp-app-icon">${ICON.fav}</span>
          <span class="mp-app-label">我的收藏</span>
        </button>
      </div>
      <div class="mp-home-note">资料库 ${sortedItems().length} 条 · 与物料封面墙同一份数据</div>
    </div>`;
  }

  function appbarHtml(title, sub) {
    return `<div class="mp-appbar">
      <button type="button" class="mp-back" aria-label="返回桌面" onclick="MiniPhone.home()">${ICON.back}</button>
      <span class="mp-appbar-title">${esc(title)}</span>
      <span class="mp-appbar-sub">${esc(sub || '')}</span>
    </div>`;
  }

  function postHtml(item) {
    const id = String(item.id);
    const liked = state.liked.has(id);
    const desc = String(item.desc || '').trim();
    return `<article class="mp-post${state.flashId === id ? ' is-flash' : ''}" data-post="${esc(id)}">
      <div class="mp-post-head">
        <span class="mp-ava" data-m="${esc(item.member)}">${esc(MEMBER_INITIAL[item.member] || 'ON')}</span>
        <div class="mp-post-who">
          <div class="mp-post-name">${esc(memberName(item))}</div>
          <div class="mp-post-meta">${esc(dayLabel(item.date))} · ${esc(platformName(item))}</div>
        </div>
      </div>
      ${desc ? `<p class="mp-post-desc">${esc(desc)}</p>` : ''}
      <div class="mp-post-cover" onclick="MiniPhone.openPost('${esc(id)}')">${imgHtml(item)}</div>
      <div class="mp-post-foot">
        <button type="button" class="mp-like${liked ? ' is-on' : ''}" data-id="${esc(id)}" onclick="event.stopPropagation();MiniPhone.like('${esc(id)}',this)">
          <span>♥</span><span class="mp-like-num">${likeCount(id)}</span>
        </button>
        <button type="button" class="mp-open" style="border:0;background:none;cursor:pointer" onclick="MiniPhone.openPost('${esc(id)}')">看原帖 ↗</button>
      </div>
    </article>`;
  }

  function feedHtml(items) {
    const shown = items.slice(0, state.feedLimit);
    if (!shown.length) return '<div class="mp-empty">这里还没有动态</div>';
    const more = items.length > shown.length
      ? `<button type="button" class="mp-chip" style="width:100%;margin-top:4px" onclick="MiniPhone.moreFeed()">加载更多（还有 ${items.length - shown.length} 条）</button>` : '';
    return `<div class="mp-feed" id="mp-feed">${shown.map(postHtml).join('')}</div>${more}`;
  }

  function albumHtml(items) {
    const shown = items.slice(0, state.albumLimit);
    if (!shown.length) return '<div class="mp-empty">这里还没有封面</div>';
    const more = items.length > shown.length
      ? `<button type="button" class="mp-chip" style="width:100%;margin-top:8px" onclick="MiniPhone.moreAlbum()">加载更多（还有 ${items.length - shown.length} 张）</button>` : '';
    return `<div class="mp-album">${shown.map((it, idx) => `
      <button type="button" class="mp-album-cell" onclick="MiniPhone.viewer(${idx})">${imgHtml(it, '', idx < 12)}</button>`).join('')}</div>${more}`;
  }

  function wallItems() {
    const items = sortedItems();
    if (state.wallMember === 'all') return items;
    const key = state.wallMember;
    return items.filter(it => it.member === key || (Array.isArray(it.members) && it.members.includes(key)));
  }

  function wallHtml() {
    const items = wallItems();
    const shown = items.slice(0, state.wallLimit);
    const chips = WALL_FILTERS.map(([key, label]) => `<button type="button" class="mp-chip${state.wallMember === key ? ' is-active' : ''}" onclick="MiniPhone.wallMember('${key}')">${label}</button>`).join('');
    const more = items.length > shown.length
      ? `<button type="button" class="mp-chip" style="width:100%;margin-top:8px" onclick="MiniPhone.moreWall()">加载更多（还有 ${items.length - shown.length} 张）</button>` : '';
    return `<div class="mp-chips">${chips}</div>
      ${shown.length ? `<div class="mp-wall">${shown.map(it => `<button type="button" class="mp-wall-item" onclick="MiniPhone.openPost('${esc(it.id)}')">${imgHtml(it)}</button>`).join('')}</div>${more}` : '<div class="mp-empty">这个成员下还没有物料</div>'}`;
  }

  function trailHtml() {
    const items = sortedItems();
    if (!items.length) return '<div class="mp-empty">还没有足迹</div>';
    const groups = [];
    const map = new Map();
    items.forEach(it => {
      const key = String(it.date || '').slice(0, 7) || '未知';
      if (!map.has(key)) { const g = { key, items: [] }; map.set(key, g); groups.push(g); }
      map.get(key).items.push(it);
    });
    const label = key => {
      const m = key.match(/^(\d{4})-(\d{2})$/);
      return m ? `${m[1]}年${Number(m[2])}月` : '日期未知';
    };
    return `<div class="mp-tl">${groups.slice(0, 8).map(g => `
      <div class="mp-tl-month">${esc(label(g.key))}</div>
      ${g.items.slice(0, 12).map(it => `
        <a class="mp-tl-item" href="${esc(it.url || '#')}" target="_blank" rel="noopener noreferrer">
          <span class="mp-tl-thumb">${imgHtml(it)}</span>
          <span class="mp-tl-body">
            <span class="mp-tl-title">${esc(summary(it))}</span>
            <span class="mp-tl-date">${esc(dayLabel(it.date))} · ${esc(memberName(it))} · ${esc(platformName(it))}</span>
          </span>
        </a>`).join('')}`).join('')}</div>`;
  }

  function favHtml() {
    const items = state.favs.map(id => findItem(id)).filter(Boolean);
    if (!items.length) return '<div class="mp-empty">还没有收藏，点动态里的 ♥ 就会收进来</div>';
    return `<div class="mp-feed">${items.map(postHtml).join('')}</div>`;
  }

  const VIEWS = {
    feed: { title: '动态', render: () => feedHtml(sortedItems()) },
    album: { title: '相册', render: () => albumHtml(sortedItems()) },
    wall: { title: '封面墙', render: () => wallHtml() },
    trail: { title: '足迹', render: () => trailHtml() },
    fav: { title: '我的收藏', render: () => favHtml() }
  };

  function paint() {
    const vp = document.getElementById('mp-viewport');
    if (!vp) return;
    statusbarFor(state.route);
    if (state.route === 'lock') {
      vp.innerHTML = lockHtml();
      startClock();
      bindLockGesture();
      paintLockIntro();
      return;
    }
    stopClock();
    if (state.route === 'home') {
      vp.innerHTML = homeHtml();
      return;
    }
    if (state.route === 'phone') {
      vp.innerHTML = phoneListHtml();
      return;
    }
    if (state.route === 'call') {
      vp.innerHTML = callHtml();
      return;
    }
    const view = VIEWS[state.route] || VIEWS.feed;
    const count = state.route === 'fav' ? state.favs.length : sortedItems().length;
    vp.innerHTML = `<div class="mp-app-view">${appbarHtml(view.title, `${count} 条`)}<div class="mp-app-body" id="mp-app-body">${view.render()}</div></div>`;
    hydrateCounts(visibleIds());
    if (state.flashId) {
      const el = vp.querySelector(`.mp-post[data-post="${state.flashId}"]`);
      if (el && el.scrollIntoView) el.scrollIntoView({ block: 'center' });
      window.setTimeout(() => {
        const target = vp.querySelector(`.mp-post[data-post="${state.flashId}"]`);
        if (target) target.classList.remove('is-flash');
        state.flashId = '';
      }, 1800);
    }
  }

  function visibleIds() {
    const vp = document.getElementById('mp-viewport');
    if (!vp) return [];
    return Array.from(vp.querySelectorAll('.mp-like[data-id]')).map(btn => btn.getAttribute('data-id'));
  }

  function startClock() {
    stopClock();
    state.clockTimer = window.setInterval(() => {
      const t = document.getElementById('mp-lock-time');
      const d = document.getElementById('mp-lock-date');
      const bar = document.querySelector('.mp-status-time');
      if (t) t.textContent = nowText();
      if (d) d.textContent = dateText(new Date());
      if (bar) bar.textContent = nowText();
    }, 20000);
  }
  function stopClock() {
    if (state.clockTimer) { window.clearInterval(state.clockTimer); state.clockTimer = 0; }
  }

  function bindLockGesture() {
    const lock = document.getElementById('mp-lock');
    if (!lock) return;
    let startY = 0;
    let lastY = 0;
    let moved = false;
    let tracking = false;
    const begin = y => { startY = y; lastY = y; moved = false; tracking = true; };
    const move = y => { if (!tracking) return; lastY = y; if (startY - y > 12) moved = true; };
    const end = () => {
      if (!tracking) return;
      tracking = false;
      if (startY - lastY > 46) unlock();
    };
    lock.addEventListener('touchstart', e => {
      if (!e.touches || !e.touches.length) return;
      begin(e.touches[0].clientY);
    }, { passive: true });
    lock.addEventListener('touchmove', e => {
      if (!e.touches || !e.touches.length) return;
      move(e.touches[0].clientY);
    }, { passive: true });
    lock.addEventListener('touchend', end);
    lock.addEventListener('touchcancel', () => { tracking = false; });
    lock.addEventListener('click', e => {
      if (e.target.closest('.mp-note, .mp-lock-key, .mp-lock-hint')) return;
      if (moved) { moved = false; return; }
      unlock();
    });
  }

  // 切入动画：通知逐条滑入；期间点任意处立即全部就位
  function introTotal(box) {
    const c = box ? box.querySelectorAll('.mp-note[data-id]').length : 0;
    return c ? 300 + (c - 1) * 400 + 420 : 0;
  }
  function paintLockIntro() {
    if (!state.intro) return;                       // 已经演过 / 没有待演动画
    const lock = document.getElementById('mp-lock');
    const box = document.getElementById('mp-lock-notes');
    if (!lock || !box) return;
    if (!box.querySelector('.mp-note[data-id]')) {
      // 数据还没到位就等下一次 paint；确实一条都没有则直接显示锁屏
      if (!sortedItems().length) finishIntro();
      return;
    }
    if (!lock.dataset.introBound) {
      lock.dataset.introBound = '1';
      const skip = e => {
        if (!state.intro) return;
        if (e) { e.preventDefault(); e.stopPropagation(); }
        finishIntro();
      };
      lock.addEventListener('pointerdown', skip, true);
      lock.addEventListener('click', skip, true);
    }
    if (!state.introTimer) {
      state.introTimer = window.setTimeout(finishIntro, introTotal(box));
    }
  }
  function finishIntro() {
    if (!state.intro && !state.introTimer) return;
    state.intro = false;
    if (state.introTimer) { window.clearTimeout(state.introTimer); state.introTimer = 0; }
    const box = document.getElementById('mp-lock-notes');
    if (box) {
      box.classList.remove('is-intro');
      box.classList.add('is-intro-skip');
    }
  }
  function clearIntro() {
    state.intro = false;
    if (state.introTimer) { window.clearTimeout(state.introTimer); state.introTimer = 0; }
  }

  // ---------- 对外动作 ----------
  function unlock() {
    const lock = document.getElementById('mp-lock');
    if (lock) lock.classList.add('is-out');
    state.route = 'home';
    window.setTimeout(() => paint(), 210);
  }
  function home() { phoneStop(); state.call = null; state.route = 'home'; paint(); }

  function lock() { phoneStop(); state.call = null; state.route = 'lock'; state.flashId = ''; paint(); }
  function open(key) {
    if (key === 'phone') {
      phoneStop();
      state.call = null;
      state.route = 'phone';
      paint();
      return;
    }
    if (!VIEWS[key]) return;
    phoneStop();
    state.call = null;
    state.route = key;
    if (key === 'feed') state.feedLimit = Math.max(state.feedLimit, 24);
    if (key === 'album') state.albumLimit = Math.max(state.albumLimit, 45);
    paint();
  }
  function fromNote(id) {
    state.flashId = String(id);
    state.feedLimit = Math.max(state.feedLimit, 24);
    const items = sortedItems();
    const idx = items.findIndex(it => String(it.id) === String(id));
    if (idx >= 0) state.feedLimit = Math.max(state.feedLimit, Math.ceil((idx + 1) / 8) * 8);
    const lock = document.getElementById('mp-lock');
    if (lock) lock.classList.add('is-out');
    state.route = 'feed';
    window.setTimeout(() => paint(), 200);
  }
  function like(id, btn) { toggleLike(id, btn); }
  function openPost(id) {
    const it = findItem(id);
    if (it && it.url) window.open(it.url, '_blank', 'noopener');
  }
  function moreFeed() { state.feedLimit += 24; paint(); }
  function moreAlbum() { state.albumLimit += 45; paint(); }
  function moreWall() { state.wallLimit += 40; paint(); }
  function wallMember(key) {
    state.wallMember = key || 'all';
    state.wallLimit = 40;
    paint();
    const body = document.querySelector('.mp-body');
    if (body) body.scrollTop = 0;
  }

  function viewerList() { return sortedItems().slice(0, state.albumLimit); }
  function viewer(index) {
    const list = viewerList();
    if (!list.length) return;
    state.viewerIndex = Math.max(0, Math.min(list.length - 1, Number(index) || 0));
    renderViewer();
  }
  function renderViewer() {
    const vp = document.getElementById('mp-viewport');
    const list = viewerList();
    const item = list[state.viewerIndex];
    if (!vp || !item) return;
    const old = document.getElementById('mp-viewer');
    if (old) old.remove();
    const html = `<div class="mp-viewer" id="mp-viewer" onclick="if(event.target===this)MiniPhone.closeViewer()">
      <button type="button" class="mp-viewer-close" aria-label="关闭" onclick="MiniPhone.closeViewer()">${ICON.close}</button>
      <div class="mp-viewer-stage">
        ${imgHtml(item, 'mp-viewer-img')}
        <button type="button" class="mp-nav mp-nav--prev" ${state.viewerIndex <= 0 ? 'disabled' : ''} onclick="MiniPhone.viewerStep(-1)" aria-label="上一张">${ICON.chevL}</button>
        <button type="button" class="mp-nav mp-nav--next" ${state.viewerIndex >= list.length - 1 ? 'disabled' : ''} onclick="MiniPhone.viewerStep(1)" aria-label="下一张">${ICON.chevR}</button>
      </div>
      <div class="mp-viewer-bar">
        <div class="mp-viewer-meta">
          <b>${esc(memberName(item))} · ${esc(dayLabel(item.date))}</b>
          <span>${esc(platformName(item))} · ${esc(summary(item))}</span>
        </div>
        ${item.url ? `<a class="mp-viewer-link" href="${esc(item.url)}" target="_blank" rel="noopener noreferrer">看原帖</a>` : ''}
      </div>
    </div>`;
    vp.insertAdjacentHTML('beforeend', html);
    const bar = document.getElementById('mp-statusbar');
    if (bar) bar.classList.add('is-light');
  }
  function viewerStep(step) {
    const list = viewerList();
    const next = state.viewerIndex + Number(step || 0);
    if (next < 0 || next >= list.length) return;
    state.viewerIndex = next;
    renderViewer();
  }
  function closeViewer() {
    const el = document.getElementById('mp-viewer');
    if (el) el.remove();
    const bar = document.getElementById('mp-statusbar');
    if (bar) bar.classList.remove('is-light');
  }

  // ---------- 挂载 ----------
  function mount(host) {
    if (!host) return;
    if (state.host === host && host.querySelector('.mp-shell')) { paint(); return; }
    clearIntro();
    state.host = host;
    state.route = 'lock';      // 每次从网格切进来都先呈现锁屏
    state.flashId = '';
    state.intro = true;
    state.call = null;
    state.lastCall = '';
    host.innerHTML = shellHtml();
    paint();
    phonePreload();   // 进入小手机就把语音预载，避免接通后卡顿
    const api = mediaApi();
    if (api && typeof api.load === 'function') {
      Promise.resolve(api.load()).then(() => {
        if (state.host !== host) return;
        paint();
      }).catch(() => { paint(); });
    }
  }

  window.MiniPhone = {
    mount, paint, home, lock, unlock, open, fromNote, like, openPost,
    moreFeed, moreAlbum, moreWall, wallMember,
    viewer, viewerStep, closeViewer,
    dial, hangup,
    imgFail
  };
})();
