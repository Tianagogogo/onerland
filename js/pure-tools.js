/* ================= 🧰 Wave-1 纯前端工具合集 =================
 * 本地优先：不请求 Supabase；除汇率公开接口与二维码懒加载库外，记录均存 localStorage。
 */
(function () {
  const LS = {
    light: 'pt_light_v1',
    aa: 'pt_aa_v1',
    fx: 'pt_fx_v1',
    reaction: 'pt_reaction_best_v1',
    chain: 'pt_chain_v1',
    squad: 'pt_squad_trip_v1',
    status: 'pt_status_lights_v1',
    song: 'pt_song_vote_v1',
    practice: 'pt_ticket_practice_best_v1'
  };
  // 预留共享账本云端同步开关：额度恢复前保持 false，严禁发起任何 Supabase 请求
  const AA_CLOUD_SYNC_ENABLED = false;
  const AA_MAX_MEMBERS = 30;
  // 预留零公开留言功能云端开关：额度恢复前保持 false，严禁发起 Supabase 请求
  const SQUAD_CLOUD_SYNC_ENABLED = false;
  const ZERO_COMMENT_ADMIN_ONLY = true;

  const escapeHtml = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, ch => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[ch]));
  const esc = escapeHtml;

  function readLS(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key)) || fallback; } catch (e) { return fallback; }
  }
  function writeLS(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* ignore */ }
  }
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $all(sel, root) { return Array.from((root || document).querySelectorAll(sel)); }
  function toast(msg) { if (typeof showToast === 'function') showToast(msg); else window.alert(msg); }

  const ICON_PATHS = {
    light: '<path d="M9 18h6"/><path d="M10 22h4"/><path d="M12 2a7 7 0 0 0-4 12.7c.6.5 1 1.3 1 2.1V17h6v-.2c0-.8.4-1.6 1-2.1A7 7 0 0 0 12 2Z"/>',
    clock: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 1.5"/><path d="M9 2h6"/>',
    aa: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M8 9v6"/><path d="M16 9v6"/><path d="M5.5 12h5"/><path d="M13.5 12h5"/>',
    fx: '<path d="M4 7h13"/><path d="m14 4 3 3-3 3"/><path d="M20 17H7"/><path d="m10 14-3 3 3 3"/>',
    qr: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3h-3z"/><path d="M20 14v7h-7"/>',
    chain: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8"/><path d="M8 12h8"/><path d="M8 16h5"/>',
    copy: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6"/><path d="M8 13h8"/><path d="M8 17h6"/>',
    squad: '<circle cx="9" cy="8" r="3"/><path d="M3 20c0-3 2.5-5 6-5s6 2 6 5"/><path d="M16 6h5v5"/><path d="m21 6-3 3-2-2"/>',
    status: '<rect x="8" y="3" width="8" height="18" rx="4"/><circle cx="12" cy="7.5" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="12" cy="16.5" r="1"/>',
    song: '<path d="M9 18V5l10-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="16" cy="16" r="3"/>',
    ticket: '<path d="M3 8a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v2a2 2 0 0 1 0 4v2a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-2a2 2 0 0 1 0-4Z"/><path d="M13 6v12"/>',
    link: '<path d="M10 13a5 5 0 0 0 7.54.54l2-2a5 5 0 0 0-7.07-7.07l-1.5 1.5"/><path d="M14 11a5 5 0 0 0-7.54-.54l-2 2a5 5 0 0 0 7.07 7.07l1.5-1.5"/>'
  };
  function iconSvg(key) {
    return `<svg class="pt-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON_PATHS[key] || ICON_PATHS.copy}</svg>`;
  }

  const TOOLS = [
    { key: 'light', icon: 'light', title: '补光灯', desc: '全屏纯色 · 亮度可调', aliases: '补光 灯 氛围色 屏幕 亮 提亮 light', group: '演出现场' },
    { key: 'ticket', icon: 'ticket', title: '抢票练习', desc: '抢票时钟 · 练手速 · 模拟练习', aliases: '抢票练习 抢票时钟 练手速 校时倒计时 卡点反应 秒表 抢票模拟练习 大麦 猫眼 携程 官方商城 选票档 观演人 提交支付 计时打分 抢票 模拟 练习 ticket clock practice', group: '演出现场' },
    { key: 'aa', icon: 'aa', title: '多人 AA 结算器', desc: 'AA 分账 · 一键算转账', aliases: 'AA 分账 结算 转账 账本 聚餐 均摊 分摊', group: '实用效率' },
    { key: 'fx', icon: 'fx', title: '实时汇率换算', desc: '常用币种 · 输入即换算', aliases: '汇率 换算 货币 外币 换汇 日元 美元 港币 fx', group: '实用效率' },
    { key: 'qr', icon: 'qr', title: '二维码工具', desc: '生成美化 · 图片识别', aliases: '二维码 扫码 生成 识别 QR 图片 分享', group: '实用效率' },
    { key: 'chain', icon: 'chain', title: '接龙清理 & 抽人', desc: '去重 · 提取信息 · 抽人', aliases: '接龙 去重 抽奖 抽人 名单 提取 清理 接龙清理', group: '实用效率' },
    { key: 'copy', icon: 'copy', title: '文案整理 / 体检', desc: '繁简 · 字数 · 用词检查', aliases: '文案 繁简 字数 敏感 限流 空行 体检 复制', group: '实用效率' },
    { key: 'squad', icon: 'squad', title: '演出小队行程', desc: '集合节点 · 行前清单', aliases: '演出小队行程 共享节点 行前清单 小队 行程 集合 检票 散场 住宿 squad trip', group: '观演核心', adminOnly: true },
    { key: 'status', icon: 'status', title: '现场状态灯', desc: '排队 · 储物柜 · 周边 · 打车', aliases: '现场状态灯 排队 储物柜 周边 安检 散场 打车 状态灯 status', group: '演出现场', adminOnly: true },
    { key: 'song', icon: 'song', title: '想听歌单投票', desc: '演出曲库 · 团曲/单人/双人', aliases: '想听歌单投票 演出曲库 团曲 单人 双人 官方曲目 纯点选 歌单 投票 想听 song vote', group: '观演核心', adminOnly: true }
  ];
  const ADMIN_ONLY_TOOL_KEYS = ['squad', 'status', 'song'];

  let modal = null;
  let currentModalKey = '';
  let searchFilterFn = null;
  let squadEditUnlocked = false;
  let squadCloudHasPin = false;
  let squadCloudProofHash = '';
  let squadCloudLoadedCode = '';
  let squadCloudSaveTimer = 0;
  let lightOverlay = null;
  let lightWakeLock = null;
  let clockTimer = 0;
  let reactionRaf = 0;
  let practiceRaf = 0;
  let modalListenerAbort = null;
  let modalScrollY = 0;
  function lockPageScroll(){
    if(document.body.classList.contains('pt-modal-open')) return;
    modalScrollY = window.scrollY || 0;
    document.body.style.top = (-modalScrollY) + 'px';
    document.body.style.width = '100%';
    document.body.classList.add('pt-modal-open');
  }
  function unlockPageScroll(){
    if(!document.body.classList.contains('pt-modal-open')) return;
    document.body.classList.remove('pt-modal-open');
    document.body.style.top = ''; document.body.style.width = '';
    window.scrollTo(0, modalScrollY || 0);
  }
  let reaction = { active: false, target: 0, started: false };
  let stopwatch = { start: 0, elapsed: 0, running: false, laps: [] };

  function resetModalListeners() {
    if (modalListenerAbort) {
      try { modalListenerAbort.abort(); } catch (e) { /* ignore */ }
      modalListenerAbort = null;
    }
  }
  function stopClockLoop() {
    if (clockTimer) { cancelAnimationFrame(clockTimer); clockTimer = 0; }
    if (reactionRaf) { cancelAnimationFrame(reactionRaf); reactionRaf = 0; }
    if (practiceRaf) { cancelAnimationFrame(practiceRaf); practiceRaf = 0; }
    reaction.active = false;
    reaction.started = false;
  }

  // ---------- 通用弹窗 ----------
  function ensureModal() {
    if (modal && document.body.contains(modal)) return modal;
    modal = document.createElement('div');
    modal.id = 'pure-tool-modal';
    modal.className = 'pt-modal hidden';
    modal.innerHTML = `
      <div class="pt-shell chronicle-card">
        <div class="pt-head">
          <span id="pt-title" class="pt-title"></span>
          <button type="button" class="pt-close" onclick="PureTools.close()">✕</button>
        </div>
        <div id="pt-body" class="pt-body"></div>
      </div>`;
    modal.addEventListener('click', ev => { if (ev.target === modal) PureTools.close(); });
    document.body.appendChild(modal);
    return modal;
  }

  function resolveToolRequest(key) {
    const raw = String(key || 'ticket');
    if (raw === 'clock') return { key: 'ticket', tab: 'clock' };
    if (raw === 'reaction') return { key: 'ticket', tab: 'reaction' };
    if (raw === 'practice') return { key: 'ticket', tab: 'practice' };
    return { key: raw, tab: '' };
  }

  function openModal(key, tab) {
    const req = resolveToolRequest(key === 'ticket' ? 'ticket' : key);
    const toolKey = req.key;
    if ((ZERO_COMMENT_ADMIN_ONLY && ADMIN_ONLY_TOOL_KEYS.includes(toolKey)) && !zeroCommentAdminAllowed()) return;
    const conf = TOOLS.find(x => x.key === toolKey);
    if (!conf) return;
    stopClockLoop();
    resetModalListeners();
    modalListenerAbort = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const box = ensureModal();
    currentModalKey = conf.key;
    $('#pt-title', box).innerHTML = `${iconSvg(conf.key)}<span>${esc(conf.title)}</span>`;
    const body = $('#pt-body', box);
    const initialTab = tab === 'practice' || req.tab === 'practice' ? 'practice'
      : tab === 'reaction' || req.tab === 'reaction' ? 'reaction' : 'clock';
    body.innerHTML = renderTool(conf.key, initialTab);
    box.classList.remove('hidden');
    lockPageScroll();
    bindTool(conf.key, body);
  }

  function closeModal() {
    if (!modal) return;
    stopClockLoop();
    resetModalListeners();
    currentModalKey = '';
    squadCloudLoadedCode = '';
    if (squadCloudSaveTimer) { clearTimeout(squadCloudSaveTimer); squadCloudSaveTimer = 0; }
    modal.classList.add('hidden');
    unlockPageScroll();
  }

  function zeroCommentAdminAllowed() {
    if (!ZERO_COMMENT_ADMIN_ONLY) return true;
    return Boolean(window.AppState && (AppState.isAdminPasswordVerified || AppState.isAdmin));
  }

  // ---------- 零公开留言功能：Supabase 云端 RPC（仅走聚合/受控写入） ----------
  function zeroCloudErrorText(err) {
    const raw = String((err && err.message) || err || '');
    const code = String((err && err.code) || '');
    if (code === 'P0001' && /ROOM_PIN_REQUIRED|ROOM_PIN_MISMATCH/.test(raw)) return '房间口令不匹配，请先验证 4 位口令';
    if (code === 'PGRST202' || /could not find the function|schema cache/i.test(raw)) return '云端 RPC 尚未就绪，请先执行对应 SQL 补丁';
    return raw || '云端请求失败';
  }
  function zeroRpc(name, payload) {
    if (typeof SUPABASE_URL === 'undefined' || typeof SB_HEADERS === 'undefined') {
      return Promise.reject(new Error('Supabase 配置缺失'));
    }
    const fetcher = typeof window.fetchWrapper === 'function' ? window.fetchWrapper.bind(window) : window.fetch.bind(window);
    return fetcher(`${SUPABASE_URL}/rest/v1/rpc/${name}`, {
      method: 'POST',
      headers: SB_HEADERS,
      body: JSON.stringify(payload || {}),
      cache: 'no-store'
    }).then(async res => {
      const raw = await res.text();
      let data = null;
      try { data = raw ? JSON.parse(raw) : null; } catch (e) { data = raw; }
      if (!res.ok) {
        const msg = (data && (data.message || data.error || data.hint)) || `HTTP ${res.status}`;
        const err = new Error(msg);
        err.code = data && data.code;
        err.status = res.status;
        throw err;
      }
      return data;
    });
  }
  function zeroVoterHash() {
    try {
      if (typeof getVisitorHash === 'function') return getVisitorHash();
    } catch (e) { /* ignore */ }
    try {
      let v = String(localStorage.getItem('onerland_visitor_hash_v1') || '').trim();
      if (!/^[A-Za-z0-9_-]{8,64}$/.test(v)) {
        v = 'zero-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
        localStorage.setItem('onerland_visitor_hash_v1', v);
      }
      return v;
    } catch (e) {
      return 'zero-fallback-' + Date.now().toString(36);
    }
  }
  function zeroShowOptions() {
    const rows = [];
    try {
      const records = typeof getMergedShowRecords === 'function' ? getMergedShowRecords() : [];
      const seen = {};
      records.forEach(entry => {
        if (!entry || entry.isArchive) return;
        const item = entry.item || {};
        const id = String(item.cloudId == null ? (item.id == null ? '' : item.id) : item.cloudId).trim();
        if (!id || seen[id]) return;
        seen[id] = true;
        const date = String(item.date || item.show_date || item.showDate || '').slice(0, 10);
        const city = String(item.city || '').trim();
        const title = String(item.title || '').trim();
        const label = [date, city, title].filter(Boolean).join(' · ') || `场次 ${id}`;
        rows.push({ id, label, date });
      });
      let today = '';
      try { today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Shanghai' }); } catch (e) { today = new Date().toISOString().slice(0, 10); }
      rows.sort((a, b) => {
        const fa = a.date && a.date >= today;
        const fb = b.date && b.date >= today;
        if (fa !== fb) return fa ? -1 : 1;
        if (fa) return String(a.date).localeCompare(String(b.date)) || a.label.localeCompare(b.label);
        return String(b.date).localeCompare(String(a.date)) || a.label.localeCompare(b.label);
      });
    } catch (e) { /* ignore */ }
    return rows;
  }
  function zeroShowLabelById(id) {
    if (!id) return '';
    const hit = zeroShowOptions().find(o => o.id === String(id));
    return hit ? hit.label : String(id);
  }
  function zeroSelectedShowId() {
    const options = zeroShowOptions();
    let saved = '';
    try { saved = String(localStorage.getItem('pt_zero_show_id_v1') || '').trim(); } catch (e) { /* ignore */ }
    if (saved && options.some(o => o.id === saved)) return saved;
    return options.length ? options[0].id : '';
  }
  function zeroShowSelectHtml(idAttr) {
    const options = zeroShowOptions();
    const selected = zeroSelectedShowId();
    if (!options.length) {
      return `<select id="${idAttr}" class="zero-show-select" disabled><option value="">演出列表尚未加载，请稍后重试</option></select>`;
    }
    return `<select id="${idAttr}" class="zero-show-select" aria-label="选择演出场次">${options.map(o => `<option value="${esc(o.id)}" ${o.id === selected ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}</select>`;
  }
  function zeroBindShowSelect(select, onChange) {
    if (!select) return;
    select.addEventListener('change', () => {
      try { localStorage.setItem('pt_zero_show_id_v1', select.value); } catch (e) { /* ignore */ }
      onChange(select.value);
    });
  }

  // ---------- 本地演出快捷时间（不请求 Supabase） ----------
  function localSaleRows() {
    const rows = [];
    if (document.body.classList.contains('tool-mode')) return rows;
    try {
      const records = typeof getMergedShowRecords === 'function' ? getMergedShowRecords() : [];
      records.forEach(entry => {
        const item = entry && entry.item;
        if (!item || entry.isArchive) return;
        let rounds = []; let meta = {};
        try {
          if (item.platform && String(item.platform).startsWith('META:')) {
            meta = JSON.parse(item.platform.slice(6));
            rounds = meta.rounds || [];
          }
        } catch (e) { rounds = []; }
        const title = item.title || meta.city || meta.theme || '演出';
        rounds.forEach(r => {
          if (r && r.sale_time) rows.push({ title: `${title} · ${r.round_name || '开票'}`, time: String(r.sale_time) });
        });
      });
    } catch (e) { /* ignore */ }
    return rows.slice(0, 12);
  }

  const PRESET_CHECKLIST = [
    { id: 'idcard', label: '身份证' },
    { id: 'powerbank', label: '充电宝' },
    { id: 'lightstick', label: '荧光棒·电池' },
    { id: 'throat', label: '润喉糖·纸巾' }
  ];
  const DEFAULT_SQUAD_NODES = [
    { id: 'n1', title: '集合碰头', time: '15:00', place: '地铁口' },
    { id: 'n2', title: '检票入场', time: '18:30', place: '场馆检票口' },
    { id: 'n3', title: '散场碰头', time: '21:30', place: '场馆东门' },
    { id: 'n4', title: '住宿区域', time: '22:00', place: '场馆周边商圈' }
  ];
  const STATUS_GROUPS = [
    { key: 'queue', label: '安检排队', opts: [['smooth', '顺畅'], ['medium', '15-30m'], ['crowded', '拥挤']] },
    { key: 'locker', label: '储物柜', opts: [['available', '有空'], ['tight', '紧张'], ['full', '已满']] },
    { key: 'merch', label: '周边区', opts: [['stock', '有货'], ['low', '余量少'], ['soldout', '售罄']] },
    { key: 'taxi', label: '散场打车', opts: [['easy', '好打'], ['queue', '排队中'], ['crowded', '拥挤']] }
  ];
  const SONG_CATEGORIES = [
    { key: 'all', label: '全部' },
    { key: 'group', label: '团曲' },
    { key: 'solo', label: '单人' },
    { key: 'duo', label: '双人' },
    { key: 'limited', label: '限定' }
  ];
  const SONG_MEMBER_FILTERS = [
    { key: '岳岳', label: '岳岳' },
    { key: '木子洋', label: '木子洋' },
    { key: '灵超', label: '灵超' }
  ];
  let songLibraryCache = [];
  let songLibraryPromise = null;
  function loadSongLibrary() {
    if (typeof window.loadSetlistSongLibrary !== 'function') {
      return Promise.reject(new Error('演出歌单库尚未加载'));
    }
    if (!songLibraryPromise) {
      songLibraryPromise = window.loadSetlistSongLibrary().then(list => {
        songLibraryCache = Array.isArray(list) ? list : [];
        return songLibraryCache;
      }).catch(err => {
        songLibraryPromise = null;
        throw err;
      });
    }
    return songLibraryPromise;
  }

  function randomRoomCode() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let out = '';
    for (let i = 0; i < 6; i++) out += chars[Math.floor(Math.random() * chars.length)];
    return out;
  }
  async function sha256Hex(text) {
    if (!(window.crypto && window.crypto.subtle && typeof window.crypto.subtle.digest === 'function')) {
      throw new Error('当前浏览器版本有点旧，换个浏览器再试试');
    }
    const buf = await window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(text)));
    return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
  }
  async function hashSquadPin(roomCode, pin) {
    return sha256Hex(`${String(roomCode || '').trim().toUpperCase()}:${String(pin || '').trim()}`);
  }
  function isPinHash(v) { return /^[a-f0-9]{64}$/.test(String(v || '')); }
  function defaultSquadState() {
    return {
      roomCode: randomRoomCode(),
      pinEnabled: false,
      pinHash: '',
      nodes: DEFAULT_SQUAD_NODES.map(n => Object.assign({}, n)),
      checklist: {},
      updatedAt: Date.now()
    };
  }
  function normalizeSquadState(raw) {
    const def = defaultSquadState();
    if (!raw || typeof raw !== 'object') return def;
    const nodes = Array.isArray(raw.nodes) && raw.nodes.length ? raw.nodes.map((n, i) => ({
      id: String((n && n.id) || ('n' + (i + 1))).slice(0, 40),
      title: String((n && n.title) || '').slice(0, 30),
      time: String((n && n.time) || '').slice(0, 12),
      place: String((n && n.place) || '').slice(0, 40)
    })) : def.nodes;
    return {
      roomCode: String(raw.roomCode || def.roomCode).trim().toUpperCase().slice(0, 12) || def.roomCode,
      pinEnabled: !!raw.pinEnabled,
      pinHash: isPinHash(raw.pinHash) ? raw.pinHash : '',
      nodes,
      checklist: raw.checklist && typeof raw.checklist === 'object' ? raw.checklist : {},
      updatedAt: raw.updatedAt || Date.now()
    };
  }
  function loadSquadState() {
    const raw = readLS(LS.squad, null);
    if (!raw || typeof raw !== 'object') {
      const def = defaultSquadState();
      writeLS(LS.squad, def);
      return def;
    }
    const norm = normalizeSquadState(raw);
    // 迁移旧版：清除历史明文 pin 字段，只保留 pinHash
    if (Object.prototype.hasOwnProperty.call(raw, 'pin')) writeLS(LS.squad, norm);
    return norm;
  }
  function squadCanEdit(state) {
    return !!(state && state.pinEnabled && isPinHash(state.pinHash) && squadEditUnlocked);
  }
  function squadCanManagePin(state) {
    if (!state || !state.pinEnabled) return false;
    if (squadCanEdit(state)) return true;
    return !state.pinHash && !squadCloudHasPin;
  }
  function setSquadCloudStatus(text, isErr) {
    const el = document.getElementById('pt-squad-cloud-status');
    if (!el) return;
    el.textContent = text;
    el.classList.toggle('is-err', !!isErr);
    el.classList.toggle('is-ok', !isErr && /已保存|已读取|已同步/.test(text));
  }
  function applySquadCloudRow(state, row, keepUnlock) {
    const remoteNodes = Array.isArray(row && row.trip_nodes) ? row.trip_nodes : [];
    if (remoteNodes.length) state.nodes = normalizeSquadState({ nodes: remoteNodes }).nodes;
    state.checklist = row && row.checklist && typeof row.checklist === 'object' ? row.checklist : {};
    const hasPin = !!(row && row.has_pin);
    const wasUnlocked = keepUnlock && squadCanEdit(state) && squadCloudProofHash && squadCloudProofHash === state.pinHash;
    if (hasPin) {
      if (wasUnlocked) {
        squadCloudHasPin = true;
        squadCloudProofHash = state.pinHash;
      } else {
        state.pinHash = '';
        squadCloudHasPin = true;
        squadCloudProofHash = '';
        squadEditUnlocked = false;
      }
      state.pinEnabled = true;
    } else {
      state.pinEnabled = false;
      state.pinHash = '';
      squadCloudHasPin = false;
      squadCloudProofHash = '';
      squadEditUnlocked = false;
    }
    state.updatedAt = Date.now();
    writeLS(LS.squad, state);
  }
  async function syncSquadFromCloud(body, toastOn) {
    const state = loadSquadState();
    setSquadCloudStatus('云端状态：读取中…');
    try {
      const rows = await zeroRpc('aa_room_get', { p_room_code: state.roomCode });
      if (!rows || !rows.length) {
        squadCloudHasPin = false;
        squadCloudProofHash = '';
        if (body && body.isConnected) {
          body.innerHTML = renderSquad();
          bindSquad(body);
          setSquadCloudStatus('云端未创建：设置 4 位口令并编辑后自动保存');
        }
        if (toastOn) toast('云端暂无该房间，编辑保存后会创建');
        return false;
      }
      applySquadCloudRow(state, rows[0], true);
      if (body && body.isConnected) {
        body.innerHTML = renderSquad();
        bindSquad(body);
        setSquadCloudStatus(`云端已读取 · ${new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}`);
      }
      if (toastOn) toast('已从云端读取小队行程');
      return true;
    } catch (err) {
      const msg = zeroCloudErrorText(err);
      setSquadCloudStatus(`云端读取失败：${msg}`, true);
      if (toastOn) toast(`云端读取失败：${msg}`);
      return false;
    }
  }
  async function cloudSaveSquad(body, state, opts) {
    const force = !!(opts && opts.force);
    if (!force && !squadCanEdit(state)) return false;
    setSquadCloudStatus('云端状态：同步中…');
    try {
      const rows = await zeroRpc('aa_room_save', {
        p_room_code: state.roomCode,
        p_trip_nodes: state.nodes,
        p_checklist: state.checklist,
        p_pin_hash: state.pinHash || null,
        p_old_pin_hash: squadCloudProofHash || null
      });
      const row = Array.isArray(rows) ? rows[0] : rows;
      squadCloudHasPin = !!(row && row.has_pin);
      if (state.pinHash) squadCloudProofHash = state.pinHash;
      setSquadCloudStatus(`云端已保存 · ${new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}`);
      if (opts && opts.toastOn) toast('已保存到云端');
      return true;
    } catch (err) {
      const msg = zeroCloudErrorText(err);
      setSquadCloudStatus(`云端保存失败：${msg}`, true);
      if (opts && opts.toastOn) toast(`云端保存失败：${msg}`);
      return false;
    }
  }
  function scheduleSquadCloudSave(body, state) {
    if (squadCloudSaveTimer) clearTimeout(squadCloudSaveTimer);
    setSquadCloudStatus('云端状态：等待同步…');
    squadCloudSaveTimer = setTimeout(() => {
      squadCloudSaveTimer = 0;
      if (body && body.isConnected) cloudSaveSquad(body, state, {});
    }, 550);
  }

  function renderSquad() {
    const state = loadSquadState();
    const canEdit = squadCanEdit(state);
    const ro = canEdit ? '' : 'disabled';
    const pinEditable = squadCanManagePin(state);
    const pinInput = state.pinEnabled
      ? `<input type="password" id="pt-squad-pin-value" class="zero-pin-input" inputmode="numeric" maxlength="4" placeholder="${state.pinHash ? '输入新口令可更换' : '设置 4 位数字口令'}" autocomplete="new-password" ${pinEditable ? '' : 'disabled'} aria-label="4 位编辑口令" />`
      : '';
    const needUnlock = state.pinEnabled && !canEdit && (!!state.pinHash || squadCloudHasPin);
    const unlockRow = needUnlock
      ? `<div class="zero-pin-unlock"><input type="password" id="pt-squad-unlock" class="zero-pin-input" inputmode="numeric" maxlength="4" placeholder="输入 4 位编辑口令" autocomplete="current-password" aria-label="输入编辑口令" /><button type="button" class="pt-secondary" id="pt-squad-unlock-btn">验证口令</button></div>`
      : '';
    const nodesHtml = state.nodes.map((n, i) => `
      <div class="zero-trip-node" data-node-id="${esc(n.id)}">
        <span class="zero-trip-dot">${i + 1}</span>
        <div class="zero-trip-fields">
          <div class="zero-trip-line">
            <input type="text" class="zero-trip-time" data-node-field="time" value="${esc(n.time)}" placeholder="时间" ${ro} aria-label="节点时间" />
            <input type="text" class="zero-trip-title" data-node-field="title" value="${esc(n.title)}" placeholder="节点名称" ${ro} aria-label="节点名称" />
            ${canEdit ? `<button type="button" class="zero-mini-danger" data-node-del="${esc(n.id)}">删除</button>` : ''}
          </div>
          <input type="text" class="zero-trip-place" data-node-field="place" value="${esc(n.place)}" placeholder="建议仅填地铁口/商圈，勿填具体房号" ${ro} aria-label="节点地点" />
        </div>
      </div>`).join('');
    const pinLocked = state.pinEnabled && !canEdit && (!!state.pinHash || squadCloudHasPin);
    const editHint = canEdit
      ? '发起人 / 口令模式：可编辑节点，修改自动同步云端'
      : (state.pinEnabled
        ? (needUnlock ? '节点只读：输入 4 位口令后解锁编辑' : '节点只读：请先设置 4 位编辑口令')
        : '节点只读：开启 4 位编辑口令后可编辑并同步云端');
    return `
      <div class="zero-cloud-bar">
        <span id="pt-squad-cloud-status" class="zero-cloud-status">云端状态：读取中…</span>
        <button type="button" class="pt-secondary zero-cloud-refresh" id="pt-squad-cloud-pull">从云端拉取</button>
      </div>
      <div class="zero-perm-bar">
        <div class="zero-room-code"><span class="pt-label">房间码</span><strong>${esc(state.roomCode)}</strong></div>
        <span class="zero-lock-badge">🔒 仅小队可见 · 无公开留言</span>
      </div>
      <div class="zero-join-row">
        <input type="text" id="pt-squad-join-code" maxlength="6" placeholder="输入 6 位房间码读取云端房间" autocomplete="off" aria-label="加入房间码" />
        <button type="button" class="pt-secondary" id="pt-squad-join-btn">读取房间</button>
      </div>
      <div class="zero-pin-row">
        <label class="pt-check pt-check--switch"><input type="checkbox" id="pt-squad-pin-toggle" ${state.pinEnabled ? 'checked' : ''} ${pinLocked ? 'disabled' : ''}/><span>4 位编辑口令</span></label>
        ${pinInput}
      </div>
      ${unlockRow}
      <div class="pt-muted">${editHint}</div>
      <div class="zero-section-title">关键节点时间轴</div>
      <div class="zero-trip-timeline">${nodesHtml}</div>
      ${canEdit ? '<button type="button" class="pt-secondary zero-add-node" id="pt-squad-add-node">＋ 添加节点</button>' : ''}
      <div class="zero-section-title">行前清单</div>
      <div class="zero-checklist-grid">
        ${PRESET_CHECKLIST.map(item => {
          const on = !!state.checklist[item.id];
          return `<button type="button" class="zero-check-pill ${on ? 'is-on' : ''}" data-checklist="${item.id}" aria-pressed="${on ? 'true' : 'false'}"><span class="zero-check-mark">${on ? '✓' : '○'}</span>${esc(item.label)}</button>`;
        }).join('')}
      </div>
      <div class="zero-bottom-row">
        <button type="button" class="pt-secondary" id="pt-squad-open-aa">打开 AA 账单</button>
        <button type="button" class="pt-primary" id="pt-squad-copy">复制小队卡片</button>
      </div>`;
  }

  function buildSquadCardText(state) {
    const lines = [`【演出小队行程】房间码 ${state.roomCode}`, '🔒 仅小队可见 · 无公开留言'];
    state.nodes.forEach(n => {
      lines.push(`· ${n.time || '--:--'} ${n.title || '节点'}${n.place ? ' @ ' + n.place : ''}`);
    });
    const done = PRESET_CHECKLIST.filter(x => state.checklist[x.id]).map(x => x.label);
    const todo = PRESET_CHECKLIST.filter(x => !state.checklist[x.id]).map(x => x.label);
    lines.push(`行前清单：${done.length ? '已备 ' + done.join('、') : '待准备'}${todo.length ? '；待带 ' + todo.join('、') : ''}`);
    return lines.join('\n');
  }

  function bindSquad(body) {
    const state = loadSquadState();
    if (squadCloudLoadedCode !== state.roomCode) {
      squadCloudLoadedCode = state.roomCode;
      setTimeout(() => { if (body.isConnected) syncSquadFromCloud(body, false); }, 0);
    }
    const saveEditable = (immediate) => {
      if (!squadCanEdit(state)) return false;
      state.updatedAt = Date.now();
      writeLS(LS.squad, state);
      if (immediate) cloudSaveSquad(body, state, {});
      else scheduleSquadCloudSave(body, state);
      return true;
    };
    const refresh = () => { if (!body.isConnected) return; body.innerHTML = renderSquad(); bindSquad(body); };
    const pinToggle = $('#pt-squad-pin-toggle', body);
    if (pinToggle) pinToggle.addEventListener('change', () => {
      if ((state.pinHash || squadCloudHasPin) && !squadCanEdit(state)) {
        pinToggle.checked = !pinToggle.checked;
        toast('请先验证 4 位编辑口令');
        return;
      }
      const oldHash = state.pinHash;
      state.pinEnabled = pinToggle.checked;
      if (state.pinEnabled) {
        state.pinHash = '';
        squadEditUnlocked = true;
        toast('已开启编辑口令，请设置 4 位数字口令');
      } else {
        if (oldHash) squadCloudProofHash = oldHash;
        state.pinHash = '';
        squadEditUnlocked = false;
        toast('节点已设为只读');
      }
      state.updatedAt = Date.now();
      writeLS(LS.squad, state);
      refresh();
      cloudSaveSquad(body, state, { force: true, toastOn: true });
    });
    const pinValue = $('#pt-squad-pin-value', body);
    if (pinValue) {
      pinValue.addEventListener('input', () => {
        if (!squadCanManagePin(state)) { pinValue.value = ''; return; }
        pinValue.value = pinValue.value.replace(/\D/g, '').slice(0, 4);
        const pin = pinValue.value;
        if (pin.length < 4) {
          state.pinHash = '';
          state.updatedAt = Date.now();
          writeLS(LS.squad, state);
          return;
        }
        const previousHash = state.pinHash;
        hashSquadPin(state.roomCode, pin).then(h => {
          if (!pinValue.isConnected) return;
          if (previousHash && previousHash !== h) squadCloudProofHash = previousHash;
          state.pinHash = h;
          state.pinEnabled = true;
          state.updatedAt = Date.now();
          writeLS(LS.squad, state);
          squadEditUnlocked = true;
          toast('已设置编辑口令');
          refresh();
          cloudSaveSquad(body, state, { toastOn: true });
        }).catch(err => toast(err && err.message ? err.message : '口令哈希失败'));
      });
    }
    const unlockBtn = $('#pt-squad-unlock-btn', body);
    const unlockInput = $('#pt-squad-unlock', body);
    async function tryUnlock() {
      const val = String((unlockInput && unlockInput.value) || '').replace(/\D/g, '').slice(0, 4);
      if (!isPinHash(state.pinHash) && !squadCloudHasPin) { toast('请先设置 4 位编辑口令'); return; }
      if (!/^\d{4}$/.test(val)) { toast('口令不正确'); return; }
      try {
        const h = await hashSquadPin(state.roomCode, val);
        let ok = false;
        if (isPinHash(state.pinHash)) {
          ok = h === state.pinHash;
        } else if (squadCloudHasPin) {
          ok = await zeroRpc('aa_room_verify_pin', { p_room_code: state.roomCode, p_pin_hash: h });
        }
        if (ok) {
          state.pinHash = h;
          squadCloudHasPin = true;
          squadCloudProofHash = h;
          squadEditUnlocked = true;
          state.updatedAt = Date.now();
          writeLS(LS.squad, state);
          toast('口令正确，可编辑节点');
          refresh();
          setSquadCloudStatus('云端已解锁，可编辑并自动保存', false);
        } else {
          toast('口令不正确');
        }
      } catch (err) {
        toast(`口令校验失败：${zeroCloudErrorText(err)}`);
      }
    }
    if (unlockBtn) unlockBtn.addEventListener('click', tryUnlock);
    if (unlockInput) unlockInput.addEventListener('keydown', ev => { if (ev.key === 'Enter') { ev.preventDefault(); tryUnlock(); } });

    const pullBtn = $('#pt-squad-cloud-pull', body);
    if (pullBtn) pullBtn.addEventListener('click', () => syncSquadFromCloud(body, true));

    const joinBtn = $('#pt-squad-join-btn', body);
    const joinInput = $('#pt-squad-join-code', body);
    async function joinRoom() {
      const code = String((joinInput && joinInput.value) || '').trim().toUpperCase();
      if (!/^[A-Z0-9]{6}$/.test(code)) { toast('请输入 6 位房间码'); return; }
      setSquadCloudStatus('云端状态：读取中…');
      try {
        const rows = await zeroRpc('aa_room_get', { p_room_code: code });
        if (!rows || !rows.length) { setSquadCloudStatus('云端未找到该房间', true); toast('云端没有这个房间'); return; }
        state.roomCode = code;
        squadCloudLoadedCode = code;
        squadEditUnlocked = false;
        applySquadCloudRow(state, rows[0], false);
        refresh();
        setSquadCloudStatus(`云端已读取房间 ${code}`);
        toast('已读取云端房间，可查看或输入口令后编辑');
      } catch (err) {
        const msg = zeroCloudErrorText(err);
        setSquadCloudStatus(`云端读取失败：${msg}`, true);
        toast(`云端读取失败：${msg}`);
      }
    }
    if (joinBtn) joinBtn.addEventListener('click', joinRoom);
    if (joinInput) joinInput.addEventListener('keydown', ev => { if (ev.key === 'Enter') { ev.preventDefault(); joinRoom(); } });

    $all('.zero-trip-node', body).forEach(row => {
      const id = row.dataset.nodeId;
      const node = state.nodes.find(n => n.id === id);
      if (!node) return;
      $all('[data-node-field]', row).forEach(input => {
        input.addEventListener('input', () => {
          if (!squadCanEdit(state)) return;
          const field = input.dataset.nodeField;
          if (field === 'title' || field === 'time' || field === 'place') { node[field] = input.value; saveEditable(false); }
        });
      });
      const del = $('[data-node-del]', row);
      if (del) del.addEventListener('click', () => {
        if (!squadCanEdit(state)) return;
        state.nodes = state.nodes.filter(n => n.id !== id);
        saveEditable(true);
        refresh();
      });
    });
    const addBtn = $('#pt-squad-add-node', body);
    if (addBtn) addBtn.addEventListener('click', () => {
      if (!squadCanEdit(state)) return;
      state.nodes.push({ id: 'n' + Date.now(), title: '新节点', time: '', place: '' });
      saveEditable(true);
      refresh();
    });
    $all('[data-checklist]', body).forEach(btn => {
      btn.addEventListener('click', () => {
        if (!squadCanEdit(state)) { toast('节点只读：请先验证 4 位编辑口令'); return; }
        const id = btn.dataset.checklist;
        state.checklist[id] = !state.checklist[id];
        state.updatedAt = Date.now();
        writeLS(LS.squad, state);
        const on = !!state.checklist[id];
        btn.classList.toggle('is-on', on);
        btn.setAttribute('aria-pressed', on ? 'true' : 'false');
        const mark = $('.zero-check-mark', btn);
        if (mark) mark.textContent = on ? '✓' : '○';
        cloudSaveSquad(body, state, {});
      });
    });
    const aaBtn = $('#pt-squad-open-aa', body);
    if (aaBtn) aaBtn.addEventListener('click', () => openModal('aa'));
    const copyBtn = $('#pt-squad-copy', body);
    if (copyBtn) copyBtn.addEventListener('click', () => copyText(buildSquadCardText(state)));
  }

  // ---------- 现场状态灯 / 想听歌单投票（云端聚合 + 受控写入） ----------
  function readZeroByShow(key) {
    const raw = readLS(key, {});
    if (raw && raw.byShow && typeof raw.byShow === 'object') return raw.byShow;
    if (raw && typeof raw === 'object' && Object.keys(raw).length && !Object.prototype.hasOwnProperty.call(raw, 'byShow')) {
      // 兼容旧版扁平本地数据：迁移为 byShow 容器
      return {};
    }
    return {};
  }
  function writeZeroByShow(key, map) { writeLS(key, { byShow: map || {} }); }
  function readStatusMine(showId) {
    const map = readZeroByShow(LS.status);
    const v = showId && map[showId];
    return v && typeof v === 'object' ? v : {};
  }
  function writeStatusMine(showId, metric, level) {
    if (!showId) return;
    const map = readZeroByShow(LS.status);
    const cur = map[showId] && typeof map[showId] === 'object' ? map[showId] : {};
    cur[metric] = level;
    map[showId] = cur;
    writeZeroByShow(LS.status, map);
  }
  function readSongMine(showId) {
    const map = readZeroByShow(LS.song);
    const v = showId && map[showId];
    return v && songLibraryCache.some(s => s.key === v) ? v : '';
  }
  function writeSongMine(showId, songKey) {
    if (!showId) return;
    const map = readZeroByShow(LS.song);
    if (songLibraryCache.some(s => s.key === songKey)) map[showId] = songKey;
    else delete map[showId];
    writeZeroByShow(LS.song, map);
  }
  function setZeroCloudMsg(id, text, isErr) {
    const el = document.getElementById(id);
    if (!el) return;
    el.textContent = text;
    el.classList.toggle('is-err', !!isErr);
    el.classList.toggle('is-ok', !isErr && /已写入|已读取|云端聚合/.test(text));
  }

  function renderStatus() {
    const showId = zeroSelectedShowId();
    return `
      <div class="zero-cloud-bar">
        <span id="pt-status-msg" class="zero-cloud-status">云端聚合 · 读取中…</span>
        <button type="button" class="pt-secondary zero-cloud-refresh" id="pt-status-refresh">刷新</button>
      </div>
      <div class="zero-show-row"><span class="pt-label">演出场次</span>${zeroShowSelectHtml('pt-status-show')}</div>
      <div class="pt-muted zero-subtitle">纯点选 · 无自由留言 · 只显示云端聚合计数</div>
      <div class="zero-status-list">
        ${STATUS_GROUPS.map(group => `
          <div class="zero-status-row">
            <div class="pt-label">${esc(group.label)}</div>
            <div class="zero-status-opts">
              ${group.opts.map(opt => `<button type="button" class="zero-status-btn" data-status-key="${group.key}" data-status-val="${opt[0]}" aria-pressed="false"><span>${esc(opt[1])}</span><span class="zero-status-count" data-status-count="${group.key}:${opt[0]}">·</span></button>`).join('')}
            </div>
          </div>`).join('')}
      </div>
      <div class="pt-muted">当前场次：${showId ? esc(zeroShowLabelById(showId)) : '暂无演出场次'}。同一设备同维度改选会覆盖旧状态。</div>`;
  }
  function bindStatus(body) {
    const select = $('#pt-status-show', body);
    let showId = select ? select.value : zeroSelectedShowId();
    let busy = false;
    function applyMine() {
      const mine = readStatusMine(showId);
      $all('[data-status-key]', body).forEach(btn => {
        const on = mine[btn.dataset.statusKey] === btn.dataset.statusVal;
        btn.classList.toggle('is-on', on);
        btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
    }
    async function load(toastOn) {
      $all('[data-status-count]', body).forEach(el => { el.textContent = '·'; });
      if (!showId) { setZeroCloudMsg('pt-status-msg', '暂无演出场次可读取', true); return; }
      setZeroCloudMsg('pt-status-msg', '云端聚合 · 读取中…');
      try {
        const rows = await zeroRpc('get_show_status', { p_show_id: showId });
        const counts = {};
        (Array.isArray(rows) ? rows : []).forEach(r => { counts[`${r.metric}:${r.level}`] = Number(r.vote_count) || 0; });
        $all('[data-status-count]', body).forEach(el => { el.textContent = String(counts[el.dataset.statusCount] || 0); });
        applyMine();
        setZeroCloudMsg('pt-status-msg', `云端聚合已读取 · ${new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}`);
        if (toastOn) toast('已刷新云端状态灯');
      } catch (err) {
        setZeroCloudMsg('pt-status-msg', `云端读取失败：${zeroCloudErrorText(err)}`, true);
        if (toastOn) toast(`云端读取失败：${zeroCloudErrorText(err)}`);
      }
    }
    $all('[data-status-key]', body).forEach(btn => {
      btn.addEventListener('click', async () => {
        if (busy || !showId) return;
        busy = true;
        const metric = btn.dataset.statusKey;
        const level = btn.dataset.statusVal;
        setZeroCloudMsg('pt-status-msg', '云端写入中…');
        try {
          await zeroRpc('upsert_show_status_vote', {
            p_show_id: showId,
            p_metric: metric,
            p_level: level,
            p_voter_hash: zeroVoterHash()
          });
          writeStatusMine(showId, metric, level);
          applyMine();
          await load(false);
          setZeroCloudMsg('pt-status-msg', `已写入云端 · ${new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}`);
          toast('已写入云端');
        } catch (err) {
          const msg = zeroCloudErrorText(err);
          setZeroCloudMsg('pt-status-msg', `云端写入失败：${msg}`, true);
          toast(`写入失败：${msg}`);
        } finally {
          busy = false;
        }
      });
    });
    const refreshBtn = $('#pt-status-refresh', body);
    if (refreshBtn) refreshBtn.addEventListener('click', () => load(true));
    zeroBindShowSelect(select, v => { showId = v; applyMine(); load(false); });
    applyMine();
    load(false);
  }

  function renderSong() {
    const showId = zeroSelectedShowId();
    return `
      <div class="zero-cloud-bar">
        <span id="pt-song-msg" class="zero-cloud-status">云端聚合 · 读取中…</span>
        <button type="button" class="pt-secondary zero-cloud-refresh" id="pt-song-refresh">刷新</button>
      </div>
      <div class="zero-show-row"><span class="pt-label">演出场次</span>${zeroShowSelectHtml('pt-song-show')}</div>
      <div class="pt-muted zero-subtitle" id="pt-song-subtitle">曲目直接读取演出歌单库 · 团曲 / 单人 / 双人 / 限定 · 可按成员与组合筛选 · 同一设备每场只保留 1 票</div>
      <div class="zero-song-toolbar">
        <div class="nav-segment zero-song-seg" id="pt-song-seg" role="tablist" aria-label="想听歌单类型筛选">
          ${SONG_CATEGORIES.map((cat, i) => `<button type="button" class="nav-pill${i === 0 ? ' nav-pill-active' : ''}" data-song-cat="${cat.key}" role="tab" aria-selected="${i === 0 ? 'true' : 'false'}">${esc(cat.label)}</button>`).join('')}
        </div>
        <div class="zero-song-filter-row hidden" id="pt-song-member-row">
          <span class="zero-song-filter-label">成员</span>
          <div class="zero-song-chip-group" id="pt-song-member" role="group" aria-label="按成员筛选">
            ${SONG_MEMBER_FILTERS.map((m, i) => `<button type="button" class="zero-song-chip${i === 0 ? ' is-on' : ''}" data-song-member="${esc(m.key)}" aria-pressed="${i === 0 ? 'true' : 'false'}">${esc(m.label)}</button>`).join('')}
          </div>
        </div>
        <div class="zero-song-filter-row hidden" id="pt-song-combo-row">
          <span class="zero-song-filter-label">组合</span>
          <div class="zero-song-chip-group is-single-row" id="pt-song-combo" role="group" aria-label="按组合筛选"></div>
        </div>
        <input type="search" id="pt-song-search" class="zero-song-search" placeholder="搜曲名 / 成员 / 组合" autocomplete="off" />
      </div>
      <div id="pt-song-loading" class="pt-muted">正在读取演出歌单库…</div>
      <div id="pt-song-browser" class="hidden">
        <div class="zero-song-list" id="pt-song-list"></div>
        <div class="pt-muted zero-song-empty hidden" id="pt-song-empty">当前筛选没有匹配曲目</div>
      </div>
      <div class="pt-muted" id="pt-song-foot">当前场次：${showId ? esc(zeroShowLabelById(showId)) : '暂无演出场次'}。再次点击已选曲目可取消，点另一首会自动改票。</div>`;
  }
  function bindSong(body) {
    const select = $('#pt-song-show', body);
    let showId = select ? select.value : zeroSelectedShowId();
    let busy = false;
    let activeCat = 'all';
    let activeMember = 'all';
    let activeCombo = 'all';
    let keyword = '';
    let songCounts = {};
    const listEl = $('#pt-song-list', body);
    const searchEl = $('#pt-song-search', body);
    const segEl = $('#pt-song-seg', body);
    const memberEl = $('#pt-song-member', body);
    const comboEl = $('#pt-song-combo', body);
    const memberRowEl = $('#pt-song-member-row', body);
    const comboRowEl = $('#pt-song-combo-row', body);

    function songTypeLabel(song) {
      const type = song.type || song.category || 'group';
      if (type === 'limited') return '限定';
      if (type === 'solo') return `单人 · ${(song.members && song.members[0]) || '成员待确认'}`;
      if (type === 'duo') return `双人 · ${song.combo || '组合待确认'}`;
      return '团曲';
    }
    function syncFilterUi() {
      if (segEl) {
        $all('[data-song-cat]', segEl).forEach(btn => {
          const on = btn.dataset.songCat === activeCat;
          btn.classList.toggle('nav-pill-active', on);
          btn.setAttribute('aria-selected', on ? 'true' : 'false');
        });
      }
      if (memberRowEl) memberRowEl.classList.toggle('hidden', activeCat !== 'solo');
      if (comboRowEl) comboRowEl.classList.toggle('hidden', activeCat !== 'duo');
      if (memberEl) {
        $all('[data-song-member]', memberEl).forEach(btn => {
          const on = btn.dataset.songMember === activeMember;
          btn.classList.toggle('is-on', on);
          btn.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
      }
      if (comboEl) {
        $all('[data-song-combo]', comboEl).forEach(btn => {
          const on = btn.dataset.songCombo === activeCombo;
          btn.classList.toggle('is-on', on);
          btn.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
      }
    }
    function comboShortLabel(combo) {
      const names = String(combo || '').split(/\s*[×x]\s*/i).filter(Boolean);
      if (names.length !== 2) return String(combo || '');
      const shortMap = { '木子洋': '洋', '岳岳': '岳', '灵超': '灵' };
      const trioCodes = {
        '木子洋|岳岳': '洋岳', '岳岳|木子洋': '洋岳',
        '木子洋|灵超': '洋灵', '灵超|木子洋': '洋灵',
        '灵超|岳岳': '灵岳', '岳岳|灵超': '灵岳'
      };
      const pairKey = names[0] + '|' + names[1];
      if (trioCodes[pairKey]) return trioCodes[pairKey];
      return names.map(name => shortMap[name] || name).join('×');
    }
    let comboUseShort = false;
    function renderComboOptions() {
      if (!comboEl) return;
      const combos = [];
      const seen = new Set();
      let pendingCount = 0;
      songLibraryCache.forEach(song => {
        if (song.comboPending) pendingCount += 1;
        if ((song.type || song.category) !== 'duo' || !song.combo || seen.has(song.combo)) return;
        seen.add(song.combo);
        combos.push(song.combo);
      });
      const opts = [];
      combos.forEach(combo => opts.push({ key: combo, label: combo }));
      if (pendingCount) opts.push({ key: '__pending__', label: `待确认（${pendingCount}）` });
      if (activeCombo !== 'all' && !opts.some(opt => opt.key === activeCombo)) activeCombo = 'all';
      const paint = useShort => {
        comboEl.innerHTML = opts.map(opt => {
          const label = useShort && opt.key !== '__pending__' ? comboShortLabel(opt.label) : opt.label;
          return `<button type="button" class="zero-song-chip${activeCombo === opt.key ? ' is-on' : ''}" data-song-combo="${esc(opt.key)}" aria-pressed="${activeCombo === opt.key ? 'true' : 'false'}" title="${esc(opt.label)}" aria-label="${esc(opt.label)}">${esc(label)}</button>`;
        }).join('');
      };
      paint(comboUseShort);
      comboEl.classList.add('is-single-row');
      const fitLabels = () => {
        if (!document.body.contains(comboEl) || !comboEl.clientWidth) return;
        if (!window.matchMedia('(max-width: 768px)').matches || comboUseShort) return;
        const chips = Array.from(comboEl.querySelectorAll('[data-song-combo]')).slice(0, 3);
        if (chips.length < 3) return;
        const needed = chips.reduce((sum, chip) => sum + chip.offsetWidth, 0) + 6 * (chips.length - 1);
        if (needed + 8 > comboEl.clientWidth) {
          comboUseShort = true;
          paint(true);
        }
      };
      fitLabels();
      if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitLabels).catch(() => {});
    }
    function applyMine() {
      if (!listEl) return;
      const mine = readSongMine(showId);
      $all('[data-song-key]', listEl).forEach(btn => {
        const on = btn.dataset.songKey === mine;
        btn.classList.toggle('is-on', on);
        btn.setAttribute('aria-pressed', on ? 'true' : 'false');
        const row = btn.closest('.zero-song-row');
        if (row) row.classList.toggle('is-mine', on);
      });
    }
    function applyCounts() {
      if (!listEl) return;
      const max = Math.max(1, ...songLibraryCache.map(s => songCounts[s.key] || 0));
      $all('[data-song-key]', listEl).forEach(btn => {
        const key = btn.dataset.songKey;
        const countEl = $('[data-song-count]', btn);
        if (countEl) countEl.textContent = `${songCounts[key] || 0} 票`;
        const row = btn.closest('.zero-song-row');
        const bar = row ? $('[data-song-bar]', row) : null;
        if (bar) bar.style.width = `${Math.round((songCounts[key] || 0) / max * 100)}%`;
      });
    }
    function renderList() {
      if (!listEl) return;
      const kw = keyword.trim().toLowerCase();
      const orderIndex = new Map(songLibraryCache.map((song, i) => [song.key, i]));
      const rows = songLibraryCache.filter(song => {
        const type = song.type || song.category || 'group';
        if (activeCat !== 'all' && type !== activeCat) return false;
        if (activeMember !== 'all' && !(song.members || []).includes(activeMember)) return false;
        if (activeCombo !== 'all') {
          if (activeCombo === '__pending__') {
            if (!song.comboPending) return false;
          } else if (song.combo !== activeCombo) {
            return false;
          }
        }
        if (!kw) return true;
        const hay = [
          song.title, song.tag, song.typeLabel,
          (song.members || []).join(' '), song.combo || ''
        ].join(' ').toLowerCase();
        return hay.includes(kw);
      }).sort((a, b) => {
        const diff = (Number(songCounts[b.key]) || 0) - (Number(songCounts[a.key]) || 0);
        return diff || (orderIndex.get(a.key) - orderIndex.get(b.key));
      });
      listEl.innerHTML = rows.map(song => {
        const typeLabel = songTypeLabel(song);
        const isPending = !!(song.comboPending || song.memberPending);
        const pendingTitle = song.memberPending
          ? ' title="成员归属待确认"'
          : (song.comboPending ? ` title="原始标签：${esc(song.tag || '组合待确认')}"` : '');
        const showTypeTag = activeCat === 'all';
        return `
          <div class="zero-song-row" data-song-row="${song.key}">
            <button type="button" class="zero-song-btn" data-song-key="${song.key}" aria-pressed="false">
              <span class="zero-song-title">${esc(song.title)}${showTypeTag ? `<span class="zero-song-tag${isPending ? ' is-pending' : ''}"${pendingTitle}>${esc(typeLabel)}</span>` : ''}</span>
              <span class="zero-song-count" data-song-count="${song.key}">·</span>
            </button>
            <div class="zero-song-bar"><span data-song-bar="${song.key}" style="width:0%"></span></div>
          </div>`;
      }).join('');
      const empty = $('#pt-song-empty', body);
      if (empty) empty.classList.toggle('hidden', rows.length > 0);
      applyCounts();
      applyMine();
    }
    function setCategory(cat) {
      if (!SONG_CATEGORIES.some(c => c.key === cat)) return;
      activeCat = cat;
      // 成员 / 组合筛选只跟各自的单人 / 双人分类走，切走即清空对应筛选
      if (cat !== 'solo') activeMember = 'all';
      if (cat !== 'duo') activeCombo = 'all';
      syncFilterUi();
      if (cat === 'duo') renderComboOptions();
      renderList();
      if (typeof window.refreshSegmentedThumbs === 'function') window.refreshSegmentedThumbs();
    }
    async function loadCloud(toastOn) {
      if (!songLibraryCache.length) return;
      if (listEl) $all('[data-song-count]', listEl).forEach(el => { el.textContent = '·'; });
      if (!showId) { setZeroCloudMsg('pt-song-msg', '暂无演出场次可读取', true); return; }
      setZeroCloudMsg('pt-song-msg', '云端聚合 · 读取中…');
      try {
        const rows = await zeroRpc('get_show_song_votes', { p_show_id: showId });
        const counts = {};
        songLibraryCache.forEach(song => { counts[song.key] = 0; });
        (Array.isArray(rows) ? rows : []).forEach(r => {
          if (r && Object.prototype.hasOwnProperty.call(counts, r.song_key)) counts[r.song_key] = Number(r.vote_count) || 0;
        });
        songCounts = counts;
        // 票数高的曲目自动排到最上面；票数相同保持曲库原顺序
        renderList();
        setZeroCloudMsg('pt-song-msg', `云端聚合已读取 · ${new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}`);
        if (toastOn) toast('已刷新云端歌单');
      } catch (err) {
        setZeroCloudMsg('pt-song-msg', `云端读取失败：${zeroCloudErrorText(err)}`, true);
        if (toastOn) toast(`云端读取失败：${zeroCloudErrorText(err)}`);
      }
    }
    if (segEl) {
      segEl.addEventListener('click', ev => {
        const btn = ev.target.closest ? ev.target.closest('[data-song-cat]') : null;
        if (btn) setCategory(btn.dataset.songCat);
      });
    }
    if (memberEl) {
      memberEl.addEventListener('click', ev => {
        const btn = ev.target.closest ? ev.target.closest('[data-song-member]') : null;
        if (!btn) return;
        const picked = btn.dataset.songMember || 'all';
        activeMember = activeMember === picked ? 'all' : picked;
        if (activeMember !== 'all') {
          activeCombo = 'all';
          if (activeCat === 'group' || activeCat === 'limited') activeCat = 'all';
        }
        syncFilterUi();
        renderList();
        if (typeof window.refreshSegmentedThumbs === 'function') window.refreshSegmentedThumbs();
      });
    }
    if (comboEl) {
      comboEl.addEventListener('click', ev => {
        const btn = ev.target.closest ? ev.target.closest('[data-song-combo]') : null;
        if (!btn) return;
        const picked = btn.dataset.songCombo || 'all';
        activeCombo = activeCombo === picked ? 'all' : picked;
        if (activeCombo !== 'all') {
          activeMember = 'all';
          if (activeCat === 'group' || activeCat === 'limited') activeCat = 'all';
        }
        syncFilterUi();
        renderList();
        if (typeof window.refreshSegmentedThumbs === 'function') window.refreshSegmentedThumbs();
      });
    }
    if (searchEl) {
      searchEl.addEventListener('input', () => { keyword = searchEl.value || ''; renderList(); });
    }
    if (listEl) {
      listEl.addEventListener('click', async ev => {
        const btn = ev.target.closest ? ev.target.closest('[data-song-key]') : null;
        if (!btn || busy || !showId || !songLibraryCache.some(s => s.key === btn.dataset.songKey)) return;
        busy = true;
        const key = btn.dataset.songKey;
        setZeroCloudMsg('pt-song-msg', '云端写入中…');
        try {
          const voted = await zeroRpc('toggle_show_song_vote', {
            p_show_id: showId,
            p_song_key: key,
            p_voter_hash: zeroVoterHash()
          });
          writeSongMine(showId, voted ? key : '');
          applyMine();
          await loadCloud(false);
          setZeroCloudMsg('pt-song-msg', `${voted ? '已投票' : '已取消'} · 云端${new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}`);
          toast(voted ? '已写入云端' : '已取消云端投票');
        } catch (err) {
          const msg = zeroCloudErrorText(err);
          setZeroCloudMsg('pt-song-msg', `云端写入失败：${msg}`, true);
          toast(`写入失败：${msg}`);
        } finally {
          busy = false;
        }
      });
    }
    const refreshBtn = $('#pt-song-refresh', body);
    if (refreshBtn) refreshBtn.addEventListener('click', () => loadCloud(true));
    zeroBindShowSelect(select, v => { showId = v; applyMine(); loadCloud(false); });
    loadSongLibrary().then(list => {
      if (!body.isConnected) return;
      const loading = $('#pt-song-loading', body);
      const browser = $('#pt-song-browser', body);
      if (loading) loading.classList.add('hidden');
      if (browser) browser.classList.remove('hidden');
      const subtitle = $('#pt-song-subtitle', body);
      if (subtitle) {
        const typeCounts = SONG_CATEGORIES
          .filter(cat => cat.key !== 'all')
          .map(cat => `${cat.label} ${list.filter(s => (s.type || s.category) === cat.key).length}`)
          .join(' · ');
        const comboPendingCount = list.filter(s => s.comboPending).length;
        const memberPendingCount = list.filter(s => s.memberPending).length;
        subtitle.textContent = `曲库共 ${list.length} 首 · ${typeCounts}${comboPendingCount ? ` · 组合待确认 ${comboPendingCount} 首` : ''}${memberPendingCount ? ` · 成员待确认 ${memberPendingCount} 首` : ''} · 同一设备每场只保留 1 票`;
      }
      renderComboOptions();
      syncFilterUi();
      renderList();
      if (typeof window.refreshSegmentedThumbs === 'function') window.refreshSegmentedThumbs();
      loadCloud(false);
    }).catch(err => {
      if (!body.isConnected) return;
      const loading = $('#pt-song-loading', body);
      if (loading) {
        loading.textContent = `演出歌单库读取失败：${err && err.message ? err.message : '请稍后重试'}`;
        loading.classList.remove('hidden');
      }
      setZeroCloudMsg('pt-song-msg', '歌单库读取失败', true);
    });
  }

  // ---------- 工具渲染 ----------
  function renderTool(key, tab) {
    if (key === 'ticket') return renderTicketPractice(tab);
    const renderers = { light: renderLight, aa: renderAA, fx: renderFX, qr: renderQR, chain: renderChain, copy: renderCopy, squad: renderSquad, status: renderStatus, song: renderSong };
    return (renderers[key] || renderCopy)();
  }

  function renderLight() {
    const s = Object.assign({ color: '#FFFFFF', gradient: false, brightness: 100 }, readLS(LS.light, {}));
    const presets = [['#FFFFFF', '冷白'], ['#FFF7E6', '暖白'], ['#FFE4EC', '柔粉'], ['#FFE9A8', '琥珀黄'], ['#DDEBFF', '冰蓝']];
    return `
      <div class="pt-light-hint">💡 把手机亮度调到最高，补光更亮；轻点屏幕可隐藏控制条。</div>
      <div class="pt-row"><span class="pt-label">预设色</span><div class="pt-chip-row">
        ${presets.map(p => `<button type="button" class="pt-swatch" data-color="${p[0]}" style="--sw:${p[0]}" title="${p[1]}">${p[1]}</button>`).join('')}
      </div></div>
      <div class="pt-row"><span class="pt-label">自定义</span>
        <input type="color" id="pt-light-color" value="${s.color}" />
        <label class="pt-check"><input type="checkbox" id="pt-light-gradient" ${s.gradient ? 'checked' : ''}/> 柔和渐变</label>
      </div>
      <div class="pt-row"><span class="pt-label">亮度</span>
        <input type="range" id="pt-light-bright" min="20" max="100" value="${s.brightness}" />
        <span id="pt-light-bright-text">${s.brightness}%</span>
      </div>
      <button type="button" class="pt-primary" id="pt-light-open">🚀 打开全屏补光</button>`;
  }

  function renderClockPanel() {
    const chips = localSaleRows();
    return `
      <div class="pt-ticket-block">
        <div class="pt-ticket-block-title">校时倒计时</div>
        <div class="pt-chip-row">
          ${chips.map(c => `<button type="button" class="pt-chip" data-time="${esc(c.time)}">${esc(c.title)}</button>`).join('') || '<span class="pt-muted">本机暂无待开票场次，可手动选时间</span>'}
        </div>
        <div class="pt-row"><span class="pt-label">开票时间</span><input type="datetime-local" id="pt-clock-date" step="1" /></div>
        <div class="pt-btn-row"><button type="button" class="pt-secondary" id="pt-clock-ics">导出日历提醒 .ics</button></div>
        <div class="pt-countdown-big" id="pt-clock-big">--</div>
        <div class="pt-muted" id="pt-clock-offset">本机时间为准</div>
      </div>
      <div class="pt-ticket-block">
        <div class="pt-ticket-block-title">毫秒秒表</div>
        <div class="pt-countdown-big" id="pt-stopwatch-time">0.000s</div>
        <div class="pt-btn-row">
          <button type="button" class="pt-primary" id="pt-stop-start">开始 / 暂停</button>
          <button type="button" class="pt-secondary" id="pt-stop-lap">计次</button>
          <button type="button" class="pt-secondary" id="pt-stop-reset">归零</button>
        </div>
        <ol id="pt-stop-laps" class="pt-laps"></ol>
      </div>`;
  }

  function renderReactionPanel() {
    const best = readLS(LS.reaction, null);
    return `
      <div class="pt-ticket-block">
        <div class="pt-ticket-block-title">练手速 · 卡点反应</div>
        <div class="pt-row"><span class="pt-label">倒计时秒数</span><input type="number" id="pt-reaction-seconds" min="1" max="30" value="3" /></div>
        <div class="pt-reaction-stage" id="pt-reaction-stage">点击开始，归零瞬间点「立即购票」</div>
        <div class="pt-row"><button type="button" class="pt-primary" id="pt-reaction-start">开始卡点</button><button type="button" class="pt-secondary" id="pt-reaction-buy" disabled>立即购票</button></div>
        <div class="pt-muted" id="pt-reaction-result">最佳成绩：${best == null ? '暂无' : `${best} ms`}</div>
      </div>`;
  }

  const PRACTICE_DIFFICULTIES = {
      easy: {
        id: 'easy', name: '简单', short: '熟悉流程',
        desc: '熟悉流程：不限时、不设售罄和拥挤，提交后直接付款。',
        countdownTicks: 0, hotCount: 0, sellOutAfterMs: 0, queue: false, queueMs: 0,
        reflow: false, reflowRounds: 0, reflowWaitMin: 0, reflowWaitMax: 0, reflowWindowMs: 0,
        paymentSec: 0, networkProb: 0, congestionProb: 0, shuffleTiers: false, manualAttendee: false
      },
      normal: {
        id: 'normal', name: '普通', short: '完整机制',
        desc: '倒计时归零才可点；热门档数秒内售罄需换档；提交随机拥挤重试；有排队和回流捡漏；付款 10 秒倒计时。',
        countdownTicks: 3, hotCount: 1, sellOutAfterMs: 4200, queue: true, queueMs: 2600,
        reflow: true, reflowRounds: 3, reflowWaitMin: 2200, reflowWaitMax: 3000, reflowWindowMs: 2000,
        paymentSec: 10, networkProb: 0.28, congestionProb: 0.35, shuffleTiers: false, manualAttendee: false
      },
      hard: {
        id: 'hard', name: '困难', short: '极限挑战',
        desc: '票档位置随机；倒计时归零才可点；热门档开票即售罄；观演人需手动勾选；提交 70% 拥挤重试；排队更长；回流 2 轮短窗口；付款 6 秒倒计时。',
        countdownTicks: 2, hotCount: 2, sellOutAfterMs: 0, queue: true, queueMs: 3200,
        reflow: true, reflowRounds: 2, reflowWaitMin: 1800, reflowWaitMax: 2400, reflowWindowMs: 1200,
        paymentSec: 6, networkProb: 0.42, congestionProb: 0.7, shuffleTiers: true, manualAttendee: true
      }
    };
    const PRACTICE_FAIL_TEXT = { sold_out: '售罄未捡到', queue_drop: '排队刷新掉队', pay_timeout: '付款超时' };

    function practiceRand() {
      if (typeof window.__practiceRand === 'function') {
        const v = Number(window.__practiceRand());
        if (!Number.isNaN(v)) return Math.max(0, Math.min(0.999999, v));
      }
      return Math.random();
    }
    function practiceRandInt(min, max) {
      return Math.min(max, Math.floor(min + practiceRand() * (max - min + 1)));
    }
    function readPracticeBest(difficulty) {
      const saved = readLS(LS.practice, null);
      if (!saved || !saved.byDifficulty) return null;
      const best = saved.byDifficulty[difficulty];
      return best && Number.isFinite(Number(best.totalMs)) ? best : null;
    }
    function savePracticeBest(difficulty, record) {
      const saved = readLS(LS.practice, null);
      const byDifficulty = saved && saved.byDifficulty ? saved.byDifficulty : {};
      byDifficulty[difficulty] = record;
      writeLS(LS.practice, { byDifficulty });
    }
    function practiceBestLines() {
      const lines = Object.keys(PRACTICE_DIFFICULTIES).map(id => {
        const b = readPracticeBest(id);
        return b ? `${PRACTICE_DIFFICULTIES[id].name}档 ${b.totalMs} ms` : '';
      }).filter(Boolean);
      return lines.length ? `历史最佳：${lines.join(' · ')}` : '还没有练习成绩';
    }

    const PRACTICE_PLATFORMS = {
      ctrip: {
        id: 'ctrip', name: '携程', brand: '携程演出票 · 模拟',
        event: '示例艺人「晴空之下」示例演唱会 · 云城站', date: '2030年5月18日 19:30', venue: '示例市 · 晴空艺术中心 1 号厅',
        tiers: [
          { id: 'ct199', name: '示例看台 199', price: 199, left: 20 },
          { id: 'ct299', name: '示例看台 299', price: 299, left: 15 },
          { id: 'ct399', name: '示例内场 399', price: 399, left: 10 },
          { id: 'ct499', name: '示例内场 499', price: 499, left: 6 }
        ],
        detailHint: '选日期 → 点票档右侧「预订」→ 订单填写 → 确认提交', tierBtn: '预订',
        flowShort: '选日期/票档 → 预订 → 订单填写',
        stepNames: { detail: '① 选日期/票档', order: '② 订单填写', queue: '③ 确认提交 · 排队', reflow: '④ 回流捡漏', pay: '⑤ 支付' },
        orderTitle: '订单填写（示例）', orderBtn: '确认提交', orderExtra: '示例订单 · 数量 2 张 · 无需选座', payTitle: '携程支付（模拟）', payBtn: '确认支付', payMethod: '在线支付'
      },
      official: {
        id: 'official', name: '官方商城', brand: '官方票务小程序 · 模拟',
        event: '示例艺人「星河漫游」示例音乐会 · 海岸场', date: '2030年6月01日 19:00', venue: '示例湾 · 星河小剧场',
        tiers: [
          { id: 'ky188', name: '示例看台 188', price: 188, left: 18 },
          { id: 'ky288', name: '示例看台 288', price: 288, left: 12 },
          { id: 'ky388', name: '示例内场 388', price: 388, left: 7 }
        ],
        detailHint: '选场次 → 选票档 → 选数量 → 点「获取门票」', tierBtn: '获取门票',
        flowShort: '小程序详情 → 数量 → 获取门票 → 确认订单',
        stepNames: { detail: '① 选日期/票档/数量', order: '② 确认订单', queue: '③ 获取门票 · 排队', reflow: '④ 回流捡漏', pay: '⑤ 微信支付' },
        orderTitle: '确认订单（示例）', orderBtn: '提交订单', orderExtra: '示例订单 · 需选择示例收货地址', payTitle: '微信支付（模拟）', payBtn: '确认支付', payMethod: '微信支付'
      },
      damai: {
        id: 'damai', name: '大麦', brand: '大麦 · 模拟',
        event: '示例艺人「回声计划」示例现场 · 山城站', date: '2030年7月12日 20:00', venue: '示例山城 · 回声会展厅',
        tiers: [
          { id: 'dm168', name: '示例看台 168', price: 168, left: 22 },
          { id: 'dm268', name: '示例看台 268', price: 268, left: 14 },
          { id: 'dm368', name: '示例内场 368', price: 368, left: 9 },
          { id: 'dm468', name: '示例内场 468', price: 468, left: 5 }
        ],
        detailHint: '详情点「立即购票」→ 选票档 → 确认购票（买票人自动勾选）→ 提交支付', tierBtn: '选择',
        flowShort: '详情 → 立即购票 → 选票档 → 确认',
        stepNames: { detail: '① 立即购票 / 选票档', order: '② 确认购票', queue: '③ 提交订单 · 排队', reflow: '④ 回流捡漏', pay: '⑤ 提交支付' },
        orderTitle: '确认购票（示例）', orderBtn: '提交订单', orderExtra: '示例买票人已自动勾选 · 不支持选座', payTitle: '支付宝付款（模拟）', payBtn: '立即支付', payMethod: '支付宝'
      },
      maoyan: {
        id: 'maoyan', name: '猫眼', brand: '猫眼演出 · 模拟',
        event: '示例艺人「月光航线」示例巡演 · 雾都站', date: '2030年8月23日 19:30', venue: '示例雾都 · 月光体育馆',
        tiers: [
          { id: 'my218', name: '示例看台 218', price: 218, left: 16 },
          { id: 'my318', name: '示例看台 318', price: 318, left: 11 },
          { id: 'my418', name: '示例内场 418', price: 418, left: 8 },
          { id: 'my518', name: '示例内场 518', price: 518, left: 4 }
        ],
        detailHint: '选场次 → 选票档 → 确认购票（实名观演人已勾选）→ 立即支付 → 微信支付', tierBtn: '立即预订',
        flowShort: '详情 → 选场次/票档 → 确认购票 → 支付',
        stepNames: { detail: '① 选场次/票档', order: '② 确认购票', queue: '③ 立即支付 · 排队', reflow: '④ 回流捡漏', pay: '⑤ 微信支付' },
        orderTitle: '确认购票（示例）', orderBtn: '立即支付', orderExtra: '示例实名观演人已勾选 · 不支持选座', payTitle: '微信支付（模拟）', payBtn: '确认支付', payMethod: '微信支付'
      }
    };

    function renderPractice() {
      return `
        <div class="pt-practice-stage" id="pt-practice-stage"></div>
        <div class="pt-muted">只练流程和手速，不涉及真实账号、支付或下单。</div>`;
    }
    function renderTicketPractice(tab) {
      const active = tab === 'reaction' ? 'reaction' : tab === 'practice' ? 'practice' : 'clock';
      const tabs = [['clock', '抢票时钟', '抢票时钟'], ['reaction', '练手速', '练手速'], ['practice', '模拟练习', '模拟练习（四平台）']];
      const panel = active === 'clock' ? renderClockPanel() : active === 'reaction' ? renderReactionPanel() : renderPractice();
      return `
        <div class="pt-tabs pt-ticket-tabs" id="pt-ticket-tabs" role="tablist" aria-label="抢票练习">
          ${tabs.map(([key, label, aria]) => `<button type="button" class="pt-tab${active === key ? ' is-on' : ''}" role="tab" aria-selected="${active === key}" aria-label="${aria}" data-ticket-tab="${key}">${label}</button>`).join('')}
        </div>
        <div class="pt-ticket-panel" data-ticket-panel="${active}">${panel}</div>`;
    }

    function bindPractice(body) {
      const stage = $('#pt-practice-stage', body);
      if (!stage) return;
      let difficulty = 'normal';
      const savedDiff = readLS('pt_ticket_practice_diff_v1', 'normal');
      if (PRACTICE_DIFFICULTIES[savedDiff]) difficulty = savedDiff;
      let state = null;

      function elapsed() { return state && state.startedAt ? Math.max(0, Date.now() - state.startedAt) : 0; }
      function clearTimer() {
        if (state && state.timer) { cancelAnimationFrame(state.timer); state.timer = 0; }
        if (practiceRaf) { cancelAnimationFrame(practiceRaf); practiceRaf = 0; }
      }
      function breakdown() {
        const now = Date.now();
        const reactionMs = state.firstActionAt ? Math.max(0, state.firstActionAt - state.detailAt) : 0;
        const tierMs = state.tierAt ? Math.max(0, state.tierAt - (state.firstActionAt || state.detailAt)) : 0;
        const retryMs = state.firstSubmitAt ? Math.max(0, (state.submitAcceptedAt || now) - state.firstSubmitAt) : 0;
        return { reactionMs, tierMs, retryMs, totalMs: elapsed() };
      }
      function timerBar(step) {
        return `<div class="pt-practice-top"><span class="pt-practice-step">${esc(state.platform ? state.platform.brand : '')} · ${esc(step)}</span><strong id="pt-practice-clock">${(elapsed() / 1000).toFixed(1)}s</strong></div>`;
      }
      function platformButtonsHtml() {
        return Object.values(PRACTICE_PLATFORMS).map(p => `<button type="button" class="pt-practice-platform" data-platform="${p.id}"><strong>${p.name}</strong><span>${esc(p.flowShort)}</span></button>`).join('');
      }
      function paintIntro() {
        clearTimer();
        state = { phase: 'intro', difficulty: difficulty, conf: PRACTICE_DIFFICULTIES[difficulty], startedAt: 0, mistakes: 0, tier: null, timer: 0 };
        const conf = PRACTICE_DIFFICULTIES[difficulty];
        stage.innerHTML = `
          <div class="pt-practice-intro">
            <div class="pt-practice-difficulty" role="group" aria-label="难度选择">
              ${Object.values(PRACTICE_DIFFICULTIES).map(d => `<button type="button" class="pt-practice-diff${d.id === difficulty ? ' is-on' : ''}" data-difficulty="${d.id}"><strong>${d.name}</strong><span>${d.short}</span></button>`).join('')}
            </div>
            <div class="pt-muted" id="pt-practice-diff-desc">${esc(conf.desc)}</div>
            <div class="pt-practice-best" id="pt-practice-best">${esc(practiceBestLines())}</div>
            <div class="pt-muted">按四段录屏的购票步骤顺序练习；全程无选座。所有艺人、场次、场馆、票价和观演人均为虚构示例。</div>
            <div class="pt-chip-row pt-practice-platforms">${platformButtonsHtml()}</div>
            <div class="pt-muted">流程步骤：${Object.values(PRACTICE_PLATFORMS).map(p => `${p.name}：${esc(p.flowShort)}`).join('；')}。四种平台均已换成虚构示例演出。</div>
          </div>`;
        $all('[data-difficulty]', stage).forEach(btn => btn.addEventListener('click', () => {
          const next = btn.dataset.difficulty;
          if (!PRACTICE_DIFFICULTIES[next]) return;
          difficulty = next;
          writeLS('pt_ticket_practice_diff_v1', difficulty);
          paintIntro();
        }));
        $all('[data-platform]', stage).forEach(btn => btn.addEventListener('click', () => start(btn.dataset.platform)));
      }

      function start(platformId) {
        clearTimer();
        const conf = PRACTICE_DIFFICULTIES[difficulty] || PRACTICE_DIFFICULTIES.normal;
        const chosen = PRACTICE_PLATFORMS[platformId] || PRACTICE_PLATFORMS.damai;
        let tiers = chosen.tiers.map(t => ({ ...t, left: Math.max(1, Number(t.left) || 1), hot: false, soldOut: false }));
        if (conf.shuffleTiers) {
          for (let i = tiers.length - 1; i > 0; i--) {
            const j = Math.floor(practiceRand() * (i + 1));
            [tiers[i], tiers[j]] = [tiers[j], tiers[i]];
          }
        }
        const hotTotal = Math.min(conf.hotCount, Math.max(0, tiers.length - 1));
        const pool = tiers.map((_, i) => i);
        for (let k = 0; k < hotTotal; k++) {
          const idx = Math.floor(practiceRand() * pool.length);
          const picked = pool.splice(idx, 1)[0];
          if (picked != null) tiers[picked].hot = true;
        }
        state = {
          phase: 'countdown', difficulty: conf.id, conf, platform: { ...chosen, tiers },
          tier: null, quantity: 1, startedAt: 0, detailAt: 0, detailNotice: '', entryOpened: false,
          firstActionAt: 0, tierAt: 0, firstSubmitAt: 0, submitAcceptedAt: 0,
          hotSoldOut: false, attendeeChecked: false, congestionCount: 0, mistakes: 0, timer: 0,
          queueStartedAt: 0, queueTotal: 0, queueLeft: 0, queueDurationMs: 0,
          reflowRound: 1, nextDropAt: 0, dropUntil: 0, dropQty: 0, payEndsAt: 0, failedReason: ''
        };
        if (conf.countdownTicks > 0) {
          state.countdownEndsAt = Date.now() + (conf.countdownTicks + 1) * 650;
          paintCountdown();
        } else {
          state.startedAt = Date.now();
          state.detailAt = state.startedAt;
          state.phase = 'detail';
          paintDetail();
        }
        tick();
      }

      function paintCountdown() {
        stage.innerHTML = `<div class="pt-practice-count" id="pt-practice-count">${state.conf.countdownTicks}</div>
          <div class="pt-muted" style="text-align:center">${state.conf.name}档 · ${state.platform.name} · 倒计时归零后才能选票档</div>`;
      }

      function paintDetail(opts) {
        const p = state.platform;
        if (opts && opts.notice) state.detailNotice = opts.notice;
        const showTiers = !(p.id === 'damai' && !state.entryOpened);
        const tiers = p.tiers.map(t => {
          const off = t.soldOut || t.left <= 0;
          return `<button type="button" class="pt-practice-tier${off ? ' is-off' : ''}" data-tier="${t.id}" ${off ? 'aria-disabled="true"' : ''}>
            <span class="pt-practice-tier-main"><strong>${t.name}</strong><span>¥${t.price}</span></span>
            <span class="pt-practice-tier-side">${off ? '已售罄 · 换档' : esc(p.tierBtn)}</span>
          </button>`;
        }).join('');
        const body = showTiers
          ? `<div class="pt-muted">${esc(difficultyText(p.detailHint))}；全程无选座</div>
             ${p.id === 'kunyin' ? `<div class="pt-practice-qty"><span class="pt-muted">数量</span><button type="button" id="pt-practice-qty-minus" aria-label="减少数量">−</button><strong id="pt-practice-qty-val">${state.quantity}</strong><button type="button" id="pt-practice-qty-plus" aria-label="增加数量">＋</button><span class="pt-muted">张</span></div>` : ''}
             <div class="pt-practice-tier-list">${tiers}</div>`
          : `<div class="pt-muted">${esc(difficultyText(p.detailHint))}</div>
             <button type="button" class="pt-primary" id="pt-practice-enter">立即购票</button>`;
        stage.innerHTML = `${timerBar(p.stepNames.detail)}
          <div class="pt-practice-paper">
            <div class="pt-practice-paper-head"><span>${esc(p.name)}</span><em>${esc(p.date)}</em></div>
            <div class="pt-practice-title">${esc(p.event)}</div>
            <div class="pt-muted">${esc(p.venue)}</div>
            ${state.detailNotice ? `<div class="pt-practice-notice">${esc(state.detailNotice)}</div>` : ''}
            ${body}
          </div>`;
        const enter = $('#pt-practice-enter', stage);
        if (enter) enter.addEventListener('click', () => {
          if (!state.firstActionAt) state.firstActionAt = Date.now();
          state.entryOpened = true;
          state.detailNotice = '';
          paintDetail();
        });
        const minus = $('#pt-practice-qty-minus', stage), plus = $('#pt-practice-qty-plus', stage), qtyVal = $('#pt-practice-qty-val', stage);
        if (minus && plus && qtyVal) {
          minus.addEventListener('click', () => { state.quantity = Math.max(1, state.quantity - 1); qtyVal.textContent = String(state.quantity); });
          plus.addEventListener('click', () => { state.quantity = Math.min(4, state.quantity + 1); qtyVal.textContent = String(state.quantity); });
        }
        $all('[data-tier]', stage).forEach(btn => btn.addEventListener('click', () => {
          const conf = p.tiers.find(x => x.id === btn.dataset.tier);
          if (!conf || conf.soldOut || conf.left <= 0) { state.mistakes += 1; toast('这个票档刚售罄，换一个档位'); return; }
          const now = Date.now();
          if (!state.firstActionAt) state.firstActionAt = now;
          state.tier = conf;
          state.tierAt = now;
          state.detailNotice = '';
          state.phase = 'order';
          maybeBusy(state.conf.networkProb * 0.35, '正在加载订单页', () => { if (!document.body.contains(stage)) return; state.phase = 'order'; paintOrder(); });
        }));
      }

      function orderQty() {
        if (state.platform.id === 'ctrip') return 2;
        if (state.platform.id === 'kunyin') return Math.max(1, state.quantity || 1);
        return 1;
      }
      function difficultyText(text) {
        if (!state.conf.manualAttendee) return text;
        return text.replace('已自动勾选', '需手动勾选').replace('自动勾选', '手动勾选').replace('已勾选', '需手动勾选');
      }
      function paintOrder() {
        const p = state.platform;
        const qty = orderQty();
        const total = state.tier ? state.tier.price * qty : 0;
        const attendee = state.conf.manualAttendee
          ? `<label class="pt-practice-attendee-check"><input type="checkbox" id="pt-practice-attendee-check" ${state.attendeeChecked ? 'checked' : ''}/> 我已核对并手动勾选观演人：张三（示例）</label>`
          : `<div class="pt-practice-summary-row"><span>观演人</span><strong>✅ 已自动勾选：张三（示例）</strong></div>`;
        stage.innerHTML = `${timerBar(p.stepNames.order)}
          <div class="pt-practice-paper">
            <div class="pt-practice-paper-head"><span>${esc(p.orderTitle)}</span><em>${esc(p.date)}</em></div>
            <div class="pt-practice-title">${esc(p.event)}</div>
            <div class="pt-practice-summary-row"><span>票档</span><strong>${esc(state.tier ? state.tier.name : '')} · ¥${state.tier ? state.tier.price : 0}</strong></div>
            <div class="pt-practice-summary-row"><span>数量</span><strong>${qty} 张</strong></div>
            ${attendee}
            <div class="pt-practice-summary-row"><span>证件</span><strong>示例证件号（已隐藏）</strong></div>
            ${p.id === 'kunyin' ? '<div class="pt-practice-summary-row"><span>收货地址</span><strong>示例路 1 号（示例）</strong></div>' : ''}
            <div class="pt-practice-total"><span>合计</span><strong>¥${total}</strong></div>
            <div class="pt-muted">${esc(difficultyText(p.orderExtra))}；没有选座环节</div>
            ${state.orderNotice ? `<div class="pt-practice-notice">${esc(state.orderNotice)}</div>` : ''}
            ${state.orderError ? `<div class="pt-practice-error">${esc(state.orderError)}</div>` : ''}
            <div class="pt-practice-busyline hidden" id="pt-practice-order-busy"><span class="pt-practice-spinner"></span> 系统繁忙，稍后再试…</div>
            <button type="button" class="pt-primary" id="pt-practice-order-submit">${state.congestionCount ? `重新提交（第 ${state.congestionCount + 1} 次）` : esc(p.orderBtn)}</button>
          </div>`;
        const cb = $('#pt-practice-attendee-check', stage);
        if (cb) cb.addEventListener('change', () => { state.attendeeChecked = cb.checked; });
        const submit = $('#pt-practice-order-submit', stage);
        if (submit) submit.addEventListener('click', handleOrderSubmit);
      }
      function handleOrderSubmit() {
        if (state.phase !== 'order') return;
        if (state.conf.manualAttendee && !state.attendeeChecked) {
          state.mistakes += 1;
          state.orderError = '请先手动勾选观演人，再提交';
          paintOrder();
          return;
        }
        if (!state.firstSubmitAt) state.firstSubmitAt = Date.now();
        state.orderError = '';
        state.orderNotice = '';
        if (state.congestionCount < 2 && state.conf.congestionProb > 0 && practiceRand() < state.conf.congestionProb) {
          state.congestionCount += 1;
          state.mistakes += 1;
          state.phase = 'order_busy';
          const btn = $('#pt-practice-order-submit', stage);
          if (btn) { btn.disabled = true; btn.textContent = '提交中…'; }
          const busy = $('#pt-practice-order-busy', stage);
          if (busy) busy.classList.remove('hidden');
          setTimeout(() => {
            if (!document.body.contains(stage) || state.phase !== 'order_busy') return;
            state.phase = 'order';
            state.orderNotice = '系统繁忙，稍后再试，请重新提交（计时继续）';
            paintOrder();
          }, 800);
          return;
        }
        state.phase = 'submitting';
        const btn = $('#pt-practice-order-submit', stage);
        if (btn) { btn.disabled = true; btn.textContent = '提交中…'; }
        const delivered = () => {
          if (!document.body.contains(stage)) return;
          state.submitAcceptedAt = Date.now();
          if (state.conf.queue) startQueue();
          else startPay();
        };
        maybeBusy(state.conf.networkProb * 0.25, '正在提交订单', delivered);
      }

      function maybeBusy(prob, label, next) {
        if (prob > 0 && practiceRand() < prob) {
          state.phase = 'busy';
          stage.innerHTML = `${timerBar('网络繁忙')}
            <div class="pt-practice-paper pt-practice-busy">
              <span class="pt-practice-spinner"></span>
              <strong>系统繁忙，稍后再试</strong>
              <div class="pt-muted">${esc(label)} · 计时照走</div>
            </div>`;
          setTimeout(() => {
            if (!document.body.contains(stage) || state.phase !== 'busy') return;
            next();
          }, 700 + Math.round(practiceRand() * 500));
        } else {
          next();
        }
      }

      function startQueue() {
        state.phase = 'queue';
        state.queueStartedAt = Date.now();
        state.queueTotal = state.conf.queueMs > 3000 ? practiceRandInt(1100, 1400) : practiceRandInt(760, 980);
        state.queueLeft = state.queueTotal;
        state.queueDurationMs = state.conf.queueMs;
        paintQueue();
      }
      function paintQueue() {
        stage.innerHTML = `${timerBar(state.platform.stepNames.queue)}
          <div class="pt-practice-paper">
            <div class="pt-practice-paper-head"><span>提交成功 · 正在排队</span><em>${esc(state.platform.name)}</em></div>
            <div class="pt-practice-queue-count">前面还有 <strong id="pt-queue-left">${state.queueLeft}</strong> 人</div>
            <div class="pt-practice-progress"><i id="pt-queue-bar-fill" style="width:0%"></i></div>
            <div class="pt-muted">队伍自动推进；点「刷新排队」或「返回」会掉到队尾，本次排队作废。</div>
            <div class="pt-btn-row">
              <button type="button" class="pt-secondary" id="pt-queue-refresh">刷新排队</button>
              <button type="button" class="pt-secondary" id="pt-queue-back">返回</button>
            </div>
          </div>`;
        const refresh = $('#pt-queue-refresh', stage), back = $('#pt-queue-back', stage);
        if (refresh) refresh.addEventListener('click', () => fail('queue_drop', '你在排队时点了「刷新排队」，已掉到队尾，本次排队作废。'));
        if (back) back.addEventListener('click', () => fail('queue_drop', '你在排队时点了「返回」，已掉到队尾，本次排队作废。'));
      }

      function startReflow() {
        state.phase = 'reflow';
        state.reflowRound = 1;
        state.dropUntil = 0;
        state.dropQty = 0;
        state.nextDropAt = Date.now() + practiceRandInt(state.conf.reflowWaitMin, state.conf.reflowWaitMax) + 1;
        paintReflow();
      }
      function paintReflow() {
        const p = state.platform;
        const conf = state.conf;
        stage.innerHTML = `${timerBar(p.stepNames.reflow)}
          <div class="pt-practice-paper pt-practice-reflow">
            <div class="pt-practice-paper-head"><span>第一轮已售罄 · 回流捡漏</span><em>${esc(p.name)}</em></div>
            <div class="pt-practice-title">别退出，回流票会间隔数秒随机放出</div>
            <div class="pt-practice-summary-row"><span>已选票档</span><strong>${esc(state.tier ? state.tier.name : '')} · ¥${state.tier ? state.tier.price : 0}</strong></div>
            <div class="pt-practice-summary-row"><span>回流轮次</span><strong id="pt-reflow-round">第 ${state.reflowRound} / ${conf.reflowRounds} 轮</strong></div>
            <div class="pt-practice-reflow-box">
              <div id="pt-reflow-status">下一波回流票：准备中…</div>
              <button type="button" class="pt-primary" id="pt-reflow-grab" disabled>等待放票…</button>
            </div>
            <div class="pt-muted">放出后按钮才可点；没点到就等下一波，全部轮次结束仍未抢到才判失败。</div>
          </div>`;
        const grab = $('#pt-reflow-grab', stage);
        if (grab) grab.addEventListener('click', () => {
          if (state.phase !== 'reflow' || !state.dropUntil || Date.now() > state.dropUntil) return;
          state.dropUntil = 0;
          maybeBusy(state.conf.networkProb * 0.4, '正在锁定回流票', () => { if (!document.body.contains(stage)) return; startPay(); });
        });
      }

      function startPay() {
        state.phase = 'pay';
        state.payEndsAt = state.conf.paymentSec > 0 ? Date.now() + state.conf.paymentSec * 1000 : 0;
        paintPay();
      }
      function paintPay() {
        const p = state.platform;
        const qty = orderQty();
        const total = state.tier ? state.tier.price * qty : 0;
        const limit = state.conf.paymentSec > 0 ? `${state.conf.paymentSec.toFixed(1)}s` : '不限时';
        stage.innerHTML = `${timerBar(p.stepNames.pay + ' · 锁票成功')}
          <div class="pt-practice-paper">
            <div class="pt-practice-paper-head"><span>${esc(p.payTitle)}</span><em>¥${total}</em></div>
            <div class="pt-practice-pay-row"><span>付款方式</span><strong>${esc(p.payMethod)}</strong></div>
            <div class="pt-practice-summary-row"><span>订单内容</span><strong>${esc(p.event)}</strong></div>
            <div class="pt-practice-summary-row"><span>票档</span><strong>${esc(state.tier ? state.tier.name : '')} × ${qty}</strong></div>
            <div class="pt-practice-paycount">付款倒计时 <strong id="pt-pay-left">${limit}</strong></div>
            <div class="pt-practice-progress"><i id="pt-pay-bar" style="width:100%"></i></div>
            <div class="pt-muted">锁票成功，请在倒计时内完成支付；超时订单自动取消。</div>
            <button type="button" class="pt-primary" id="pt-practice-pay-submit">${esc(p.payBtn)}</button>
          </div>`;
        const pay = $('#pt-practice-pay-submit', stage);
        if (pay) pay.addEventListener('click', () => {
          if (state.payEndsAt && Date.now() >= state.payEndsAt) { fail('pay_timeout', '付款倒计时已结束，锁票已释放，订单已取消。'); return; }
          finishSuccess();
        });
      }

      function finishSuccess() {
        clearTimer();
        state.phase = 'done';
        const b = breakdown();
        const prev = readPracticeBest(state.difficulty);
        const better = !prev || b.totalMs < prev.totalMs;
        const record = { totalMs: b.totalMs, reactionMs: b.reactionMs, tierMs: b.tierMs, retryMs: b.retryMs, platform: state.platform.name, difficulty: state.difficulty, at: Date.now() };
        if (better) savePracticeBest(state.difficulty, record);
        const pts = Math.max(0, 100 - Math.round(b.totalMs / 300) - state.mistakes * 6);
        const best = readPracticeBest(state.difficulty);
        stage.innerHTML = `<div class="pt-practice-result">
          <div class="pt-practice-score">抢票成功</div>
          <div class="pt-muted">${state.conf.name}档 · ${esc(state.platform.name)} · ${pts} 分${better ? ' · 新纪录！' : ''}</div>
          <div class="pt-practice-breakdown">
            <div><span>总耗时</span><strong>${b.totalMs} ms</strong></div>
            <div><span>反应</span><strong>${b.reactionMs} ms</strong></div>
            <div><span>选档</span><strong>${b.tierMs} ms</strong></div>
            <div><span>提交重试</span><strong>${b.retryMs} ms</strong></div>
          </div>
          <div class="pt-practice-summary">票档：${esc(state.tier ? state.tier.name : '—')} · 已支付 ${state.conf.paymentSec > 0 ? '（倒计时内）' : ''}</div>
          <div class="pt-practice-best">历史最佳（${state.conf.name}档）：${best ? `${best.totalMs} ms · ${esc(best.platform)}` : '—'}</div>
          <button type="button" class="pt-primary" id="pt-practice-again">再练一次</button>
        </div>`;
        const again = $('#pt-practice-again', stage);
        if (again) again.addEventListener('click', paintIntro);
      }

      function fail(reason, detail) {
        clearTimer();
        state.phase = 'failed';
        state.failedReason = reason;
        const b = breakdown();
        const canRequeue = reason === 'queue_drop' && state.conf.queue;
        stage.innerHTML = `<div class="pt-practice-result pt-practice-fail">
          <div class="pt-practice-fail-badge">挑战失败</div>
          <div class="pt-practice-fail-reason">${esc(PRACTICE_FAIL_TEXT[reason] || '挑战失败')}</div>
          <div class="pt-muted">${esc(detail)}</div>
          <div class="pt-practice-fail-meta">${state.conf.name}档 · ${esc(state.platform.name)} · 用时 ${b.totalMs} ms</div>
          <div class="pt-practice-breakdown">
            <div><span>反应</span><strong>${b.reactionMs} ms</strong></div>
            <div><span>选档</span><strong>${b.tierMs} ms</strong></div>
            <div><span>提交重试</span><strong>${b.retryMs} ms</strong></div>
          </div>
          <div class="pt-btn-row">
            <button type="button" class="pt-primary" id="pt-practice-again">${canRequeue ? '从队尾重新排队' : '再试一次'}</button>
            <button type="button" class="pt-secondary" id="pt-practice-intro-btn">换平台 / 难度</button>
          </div>
        </div>`;
        const again = $('#pt-practice-again', stage), intro = $('#pt-practice-intro-btn', stage);
        if (again) again.addEventListener('click', () => { if (canRequeue) startQueue(); else paintIntro(); });
        if (intro) intro.addEventListener('click', paintIntro);
      }

      function tick() {
        if (!document.body.contains(stage) || !state) { clearTimer(); return; }
        const now = Date.now();
        const clock = $('#pt-practice-clock', stage);
        if (clock && state.startedAt) clock.textContent = `${(elapsed() / 1000).toFixed(1)}s`;
        if (state.phase === 'countdown') {
          const left = Math.max(0, Math.ceil((state.countdownEndsAt - now) / 650) - 1);
          const el = $('#pt-practice-count', stage);
          if (el) el.textContent = left > 0 ? String(left) : '开抢！';
          if (now >= state.countdownEndsAt) {
            state.startedAt = now;
            state.detailAt = now;
            state.phase = 'detail';
            if (state.conf.hotCount > 0 && state.conf.sellOutAfterMs <= 0 && !state.hotSoldOut) {
              state.hotSoldOut = true;
              state.platform.tiers.forEach(t => { if (t.hot) t.soldOut = true; });
              state.detailNotice = '开票瞬间热门票档已售罄，换一个档位';
            }
            paintDetail();
          }
        } else if (state.phase === 'detail') {
          if (state.conf.hotCount > 0 && !state.hotSoldOut && now >= state.detailAt + state.conf.sellOutAfterMs) {
            state.hotSoldOut = true;
            state.platform.tiers.forEach(t => { if (t.hot) t.soldOut = true; });
            state.detailNotice = '热门票档刚售罄，换一个档位';
            paintDetail();
          }
        } else if (state.phase === 'queue') {
          const progress = Math.min(1, Math.max(0, (now - state.queueStartedAt) / state.queueDurationMs));
          state.queueLeft = Math.max(0, Math.round(state.queueTotal * (1 - progress)));
          const leftEl = $('#pt-queue-left', stage), bar = $('#pt-queue-bar-fill', stage);
          if (leftEl) leftEl.textContent = String(state.queueLeft);
          if (bar) bar.style.width = `${Math.round(progress * 100)}%`;
          if (progress >= 1) {
            if (state.conf.reflow) startReflow();
            else startPay();
          }
        } else if (state.phase === 'reflow') {
          const status = $('#pt-reflow-status', stage), grab = $('#pt-reflow-grab', stage), roundEl = $('#pt-reflow-round', stage);
          if (now < state.nextDropAt) {
            if (status) status.textContent = `下一波回流票：${((state.nextDropAt - now) / 1000).toFixed(1)}s 后放出`;
            if (grab) { grab.disabled = true; grab.textContent = '等待放票…'; grab.classList.remove('is-live'); }
          } else if (!state.dropUntil) {
            state.dropUntil = now + state.conf.reflowWindowMs;
            state.dropQty = practiceRandInt(1, 3);
            if (grab) { grab.disabled = false; grab.textContent = `立即捡漏（余 ${state.dropQty} 张）`; grab.classList.add('is-live'); }
            if (status) status.textContent = `回流票已放出！余票 ${state.dropQty} 张，马上点「立即捡漏」`;
            if (roundEl) roundEl.textContent = `第 ${state.reflowRound} / ${state.conf.reflowRounds} 轮`;
          } else if (now > state.dropUntil) {
            state.dropUntil = 0;
            state.reflowRound += 1;
            if (state.reflowRound > state.conf.reflowRounds) {
              fail('sold_out', `回流阶段 ${state.conf.reflowRounds} 轮结束，仍然没有捡到回流票。`);
              return;
            }
            state.nextDropAt = now + practiceRandInt(state.conf.reflowWaitMin, state.conf.reflowWaitMax) + 1;
            if (grab) { grab.disabled = true; grab.textContent = '等待放票…'; grab.classList.remove('is-live'); }
            if (status) status.textContent = `这一波没抢到，第 ${state.reflowRound} 波回流票准备中…`;
            if (roundEl) roundEl.textContent = `第 ${state.reflowRound} / ${state.conf.reflowRounds} 轮`;
          } else {
            const left = Math.max(0, state.dropUntil - now);
            if (status) status.textContent = `回流票已放出！余票 ${state.dropQty} 张 · 窗口 ${(left / 1000).toFixed(1)}s`;
          }
        } else if (state.phase === 'pay' && state.payEndsAt) {
          const left = Math.max(0, state.payEndsAt - now);
          const leftEl = $('#pt-pay-left', stage), bar = $('#pt-pay-bar', stage);
          if (leftEl) leftEl.textContent = `${(left / 1000).toFixed(1)}s`;
          if (bar) bar.style.width = `${Math.round(left / (state.conf.paymentSec * 1000) * 100)}%`;
          if (left <= 0) { fail('pay_timeout', '付款倒计时结束，锁票已释放，订单已取消。'); return; }
        }
        state.timer = requestAnimationFrame(tick);
        practiceRaf = state.timer;
      }

      paintIntro();
    }

  function defaultAA() {
    return { ledgers: { '某站巡演': { members: ['A', 'B', 'C'], expenses: [] } }, current: '某站巡演' };
  }
  function renderAA() {
    const data = Object.assign(defaultAA(), readLS(LS.aa, {}));
    const ledger = data.ledgers[data.current] || data.ledgers[Object.keys(data.ledgers)[0]];
    const members = ledger.members;
    return `
      <div class="pt-row">
        <select id="pt-aa-ledger">${Object.keys(data.ledgers).map(n => `<option ${n === data.current ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>
        <button type="button" class="pt-secondary" id="pt-aa-new">新建账本</button>
        <button type="button" class="pt-secondary" id="pt-aa-del">删除</button>
      </div>
      <div class="pt-row"><span class="pt-label">成员</span><div class="pt-chip-row" id="pt-aa-members">
        ${members.map(m => `<span class="pt-member">${esc(m)}<button type="button" data-member="${esc(m)}">×</button></span>`).join('')}
      </div><input type="text" id="pt-aa-member-input" maxlength="20" placeholder="加成员（最多 30 人）" /></div>
      <div class="pt-card-grid">
        <label>垫付人<select id="pt-aa-payer">${members.map(m => `<option>${esc(m)}</option>`).join('')}</select></label>
        <label>金额（元）<input type="number" id="pt-aa-amount" step="0.01" min="0" inputmode="decimal" autocomplete="off" /></label>
        <label>事项备注<input type="text" id="pt-aa-note" placeholder="如：车票 / 住宿" autocomplete="off" /></label>
      </div>
      <div class="pt-row"><span class="pt-label">参与分摊</span><button type="button" class="pt-aa-mini-btn" id="pt-aa-select-all">全选</button><div class="pt-check-row" id="pt-aa-parts">
        ${members.map(m => `<label class="pt-check"><input type="checkbox" value="${esc(m)}" checked/> ${esc(m)}</label>`).join('')}
      </div></div>
      <div class="pt-btn-row"><button type="button" class="pt-primary" id="pt-aa-add">记一笔</button></div>
      <div id="pt-aa-expenses" class="pt-list"></div>
      <div id="pt-aa-settle" class="pt-settle"></div>
      <div class="pt-btn-row">
        <button type="button" class="pt-secondary" id="pt-aa-copy">复制明细</button>
        <button type="button" class="pt-secondary" id="pt-aa-image">生成长图</button>
        <label class="pt-check tw-export-watermark"><input type="checkbox" data-export-watermark-toggle onchange="setExportWatermark(this.checked)" /> 长图加角标</label>
      </div>`;
  }

  function renderFX() {
    const cached = readLS(LS.fx, {});
    const codes = ['CNY', 'JPY', 'KRW', 'HKD', 'TWD', 'USD', 'THB', 'SGD'];
    return `
      <div class="pt-row"><span class="pt-label">金额</span><input type="number" id="pt-fx-amount" value="100" step="0.01" /></div>
      <div class="pt-row"><span class="pt-label">基准币</span><select id="pt-fx-base">${codes.map(c => `<option ${c === 'CNY' ? 'selected' : ''}>${c}</option>`).join('')}</select></div>
      <label class="pt-check"><input type="checkbox" id="pt-fx-manual"/> 手动微调汇率</label>
      <button type="button" class="pt-secondary" id="pt-fx-reset">重置为实时汇率</button>
      <div id="pt-fx-rows" class="pt-fx-rows"></div>
      <div class="pt-muted" id="pt-fx-time">${cached.updated ? `更新时间：${cached.updated}` : '正在拉取公开汇率…'}</div>
      <div class="pt-muted pt-fx-credit"><a href="https://www.exchangerate-api.com" target="_blank" rel="noopener noreferrer">Rates By Exchange Rate API</a></div>`;
  }

  function renderQR() {
    return `
      <div class="pt-tabs" id="pt-qr-tabs">
        <button type="button" class="pt-tab is-on" data-tab="gen">生成</button>
        <button type="button" class="pt-tab" data-tab="decode">识别</button>
      </div>
      <section data-qr="gen">
        <textarea id="pt-qr-text" rows="3" placeholder="输入网址或文本"></textarea>
        <div class="pt-row"><span class="pt-label">码点色</span><input type="color" id="pt-qr-fg" value="#111827" /><span class="pt-label">背景色</span><input type="color" id="pt-qr-bg" value="#FFFFFF" /></div>
        <div class="pt-row"><span class="pt-label">Logo</span><input type="file" id="pt-qr-logo" accept="image/*" /></div>
        <div class="pt-btn-row"><button type="button" class="pt-primary" id="pt-qr-gen">生成二维码</button><button type="button" class="pt-secondary" id="pt-qr-download">保存图片</button></div>
        <canvas id="pt-qr-canvas" class="pt-qr-canvas"></canvas>
      </section>
      <section data-qr="decode" class="hidden">
        <div class="pt-muted">选择截图或直接粘贴，图片只在本机解析。</div>
        <div class="pt-row"><input type="file" id="pt-qr-file" accept="image/*" /></div>
        <canvas id="pt-qr-decode-canvas" class="pt-qr-canvas"></canvas>
        <div id="pt-qr-result" class="pt-result"></div>
      </section>`;
  }

  function renderChain() {
    return `
      <textarea id="pt-chain-input" rows="8" placeholder="粘贴群接龙文本，如：&#10;1. 张三&#10;② 李四&#10;1. 张三"></textarea>
      <div class="pt-btn-row">
        <button type="button" class="pt-primary" id="pt-chain-clean">清理并去重</button>
        <button type="button" class="pt-secondary" id="pt-chain-copy">复制名单</button>
        <button type="button" class="pt-secondary" id="pt-chain-extract">提取信息</button>
      </div>
      <div id="pt-chain-stats" class="pt-muted"></div>
      <div id="pt-chain-list" class="pt-list"></div>
      <div class="pt-row"><span class="pt-label">抽 N 人</span><input type="number" id="pt-chain-n" min="1" max="50" value="1" /><button type="button" class="pt-secondary" id="pt-chain-draw">随机抽人</button></div>
      <div id="pt-chain-result" class="pt-result"></div>
      <div id="pt-chain-extract-out" class="pt-result"></div>`;
  }

  function renderCopy() {
    const words = ['最', '第一', '国家级', '独家', '首发', '限时', '秒杀', '必买', '神器', '万能', '永久', '绝对', '全网最低', '抽奖', '微信', '加群', '私信'];
    return `
      <textarea id="pt-copy-input" rows="8" placeholder="粘贴需要整理的文案"></textarea>
      <div class="pt-muted" id="pt-copy-stats"></div>
      <div class="pt-rule-box" id="pt-copy-rule-box">
        <div class="pt-rule-head">
          <span>错字标点检查：的 / 地 / 得 · 常见标点</span>
          <span class="pt-rule-count" id="pt-copy-rule-count">0 处问题</span>
        </div>
        <div id="pt-copy-issues" class="pt-rule-list"><div class="pt-muted">输入文案后自动标出问题，点一下就能替换</div></div>
        <div class="pt-muted">只检查常见错误，结果仅供参考</div>
      </div>
      <div class="pt-btn-row">
        <button type="button" class="pt-secondary" id="pt-copy-s2t">简 → 繁</button>
        <button type="button" class="pt-secondary" id="pt-copy-t2s">繁 → 简</button>
        <button type="button" class="pt-secondary" id="pt-copy-blank">清理空行</button>
        <label class="pt-check"><input type="checkbox" id="pt-copy-keepblank"/> 防吞空行</label>
      </div>
      <div class="pt-card-grid"><label>敏感 / 限流词预览<div id="pt-copy-words" class="pt-words">${words.map(w => `<span>${esc(w)}</span>`).join('')}</div></label></div>
      <div id="pt-copy-preview" class="pt-preview"></div>
      <div class="pt-btn-row"><button type="button" class="pt-primary" id="pt-copy-apply">应用到输入框</button><button type="button" class="pt-secondary" id="pt-copy-copy">复制结果</button></div>
      <div class="pt-muted">检查结果仅供参考，以各平台实际审核为准。</div>`;
  }

  // ---------- 绑定 ----------
  function bindTool(key, body) {
    if (key === 'ticket') { bindTicketPractice(body); return; }
    const bind = { light: bindLight, aa: bindAA, fx: bindFX, qr: bindQR, chain: bindChain, copy: bindCopy, squad: bindSquad, status: bindStatus, song: bindSong };
    if (bind[key]) bind[key](body);
  }

  function bindLight(body) {
    const state = Object.assign({ color: '#FFFFFF', gradient: false, brightness: 100 }, readLS(LS.light, {}));
    const color = $('#pt-light-color', body), bright = $('#pt-light-bright', body), grad = $('#pt-light-gradient', body);
    function apply() {
      state.color = color.value; state.brightness = Number(bright.value); state.gradient = grad.checked;
      $('#pt-light-bright-text', body).textContent = `${state.brightness}%`;
      writeLS(LS.light, state);
    }
    $all('.pt-swatch', body).forEach(btn => btn.addEventListener('click', () => { color.value = btn.dataset.color; apply(); }));
    [color, bright, grad].forEach(el => el.addEventListener('input', apply));
    $('#pt-light-open', body).addEventListener('click', openLightOverlay);
    apply();
  }

  function openLightOverlay() {
    const state = readLS(LS.light, { color: '#FFFFFF', gradient: false, brightness: 100 });
    if (!lightOverlay) {
      lightOverlay = document.createElement('div');
      lightOverlay.id = 'pt-light-overlay';
      lightOverlay.innerHTML = `
        <button type="button" class="pt-light-exit" onclick="PureTools.closeLight()">✕ 退出</button>
        <div class="pt-light-controls">
          <div class="pt-light-row">补光灯已开启 · 轻点屏幕隐藏按钮</div>
        </div>`;
      document.body.appendChild(lightOverlay);
      lightOverlay.addEventListener('click', ev => {
        if (ev.target.closest('.pt-light-exit')) return;
        $('.pt-light-controls', lightOverlay).classList.toggle('is-hidden');
      });
      lightOverlay.addEventListener('dblclick', () => $('.pt-light-controls', lightOverlay).classList.toggle('is-hidden'));
    }
    document.body.classList.add('pt-light-open');
    applyLightState(state);
    requestWakeLock();
  }
  function applyLightState(state) {
    if (!lightOverlay) return;
    const bg = state.gradient ? `linear-gradient(135deg, ${state.color}, ${shade(state.color, 28)})` : state.color;
    lightOverlay.style.background = bg;
    lightOverlay.style.filter = `brightness(${state.brightness / 100})`;
  }
  function shade(hex, delta) {
    const m = /^#?([0-9a-f]{6})$/i.exec(hex || ''); if (!m) return hex;
    const n = parseInt(m[1], 16);
    const ch = v => Math.max(0, Math.min(255, v + delta));
    return `#${[ch((n >> 16) & 255), ch((n >> 8) & 255), ch(n & 255)].map(x => x.toString(16).padStart(2, '0')).join('')}`;
  }
  async function requestWakeLock() {
    if (!navigator.wakeLock || typeof navigator.wakeLock.request !== 'function') return;
    try { lightWakeLock = await navigator.wakeLock.request('screen'); } catch (e) { lightWakeLock = null; }
  }
  function releaseWakeLock() { if (lightWakeLock) { try { lightWakeLock.release(); } catch (e) {} lightWakeLock = null; } }

  function bindClock(body) {
    let serverOffset = 0;
    const dateInput = $('#pt-clock-date', body);
    const big = $('#pt-clock-big', body);
    if (!dateInput || !big) return;
    // 同域静态资源 HEAD 校准本机偏移；失败静默回退本机时间
    fetch('./index.html', { method: 'HEAD', cache: 'no-store' }).then(r => {
      const d = r.headers.get('Date');
      if (d) serverOffset = new Date(d).getTime() - Date.now();
      const offsetEl = $('#pt-clock-offset', body);
      if (offsetEl) offsetEl.textContent = serverOffset ? `已自动校准时间` : '本机时间为准';
    }).catch(() => {});

    function fmt(ms) {
      if (ms < 0) ms = 0;
      const d = Math.floor(ms / 86400000), h = Math.floor(ms / 3600000) % 24, m = Math.floor(ms / 60000) % 60, s = Math.floor(ms / 1000) % 60, x = Math.floor(ms % 1000);
      return `${d}天 ${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(x).padStart(3, '0')}`;
    }
    function tick() {
      if (currentModalKey !== 'ticket' || !modal || modal.classList.contains('hidden') || !big.isConnected) {
        clockTimer = 0;
        return;
      }
      const target = dateInput.value ? new Date(dateInput.value).getTime() : NaN;
      if (!Number.isNaN(target)) big.textContent = fmt(target - (Date.now() + serverOffset));
      clockTimer = requestAnimationFrame(tick);
    }
    cancelAnimationFrame(clockTimer);
    clockTimer = 0;
    tick();
    $all('.pt-chip[data-time]', body).forEach(btn => btn.addEventListener('click', () => { dateInput.value = btn.dataset.time.slice(0, 16); }));
    const icsBtn = $('#pt-clock-ics', body);
    if (icsBtn) icsBtn.addEventListener('click', () => {
      const raw = String(dateInput.value || '').trim();
      const dt = raw ? new Date(raw) : null;
      if (!dt || Number.isNaN(dt.getTime())) return toast('请先选择开票时间');
      const pad2 = n => String(n).padStart(2, '0');
      const fmtIcs = date => `${date.getUTCFullYear()}${pad2(date.getUTCMonth() + 1)}${pad2(date.getUTCDate())}T${pad2(date.getUTCHours())}${pad2(date.getUTCMinutes())}${pad2(date.getUTCSeconds())}Z`;
      const lines = [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'PRODID:-//General Toolbox//CN',
        'CALSCALE:GREGORIAN',
        'BEGIN:VEVENT',
        `UID:ticket-${Date.now()}@local`,
        `DTSTAMP:${fmtIcs(new Date())}`,
        `DTSTART:${fmtIcs(dt)}`,
        `DTEND:${fmtIcs(new Date(dt.getTime() + 30 * 60000))}`,
        'SUMMARY:开票提醒',
        'DESCRIPTION:提前检查网络与登录状态，准点开抢',
        'BEGIN:VALARM',
        'TRIGGER:-PT10M',
        'ACTION:DISPLAY',
        'DESCRIPTION:开票提醒',
        'END:VALARM',
        'END:VEVENT',
        'END:VCALENDAR'
      ];
      const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `开票提醒-${fmtIcs(dt).slice(0, 8)}.ics`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast('已导出 .ics 日历文件');
    });

    const swTime = $('#pt-stopwatch-time', body), laps = $('#pt-stop-laps', body);
    if (!swTime || !laps) return;
    function swRender() {
      const now = stopwatch.running ? stopwatch.elapsed + (performance.now() - stopwatch.start) : stopwatch.elapsed;
      swTime.textContent = `${(now / 1000).toFixed(3)}s`;
      laps.innerHTML = stopwatch.laps.map((l, i) => `<li>#${i + 1} · ${(l / 1000).toFixed(3)}s</li>`).join('');
    }
    $('#pt-stop-start', body).addEventListener('click', () => {
      if (stopwatch.running) { stopwatch.elapsed += performance.now() - stopwatch.start; stopwatch.running = false; }
      else { stopwatch.start = performance.now(); stopwatch.running = true; }
      swRender();
    });
    $('#pt-stop-lap', body).addEventListener('click', () => { if (stopwatch.running) { stopwatch.laps.unshift(stopwatch.elapsed + performance.now() - stopwatch.start); stopwatch.laps = stopwatch.laps.slice(0, 10); swRender(); } });
    $('#pt-stop-reset', body).addEventListener('click', () => { stopwatch = { start: 0, elapsed: 0, running: false, laps: [] }; swRender(); });
    swRender();
  }

  function bindReaction(body) {
    const secInput = $('#pt-reaction-seconds', body), stage = $('#pt-reaction-stage', body), buy = $('#pt-reaction-buy', body), result = $('#pt-reaction-result', body);
    if (!secInput || !stage || !buy || !result) return;
    $('#pt-reaction-start', body).addEventListener('click', () => {
      reaction.active = true; reaction.started = false; reaction.target = performance.now() + Number(secInput.value || 3) * 1000;
      buy.disabled = true; stage.textContent = '等待归零…';
      if (reactionRaf) cancelAnimationFrame(reactionRaf);
      const wait = () => {
        if (!reaction.active || currentModalKey !== 'ticket' || !modal || modal.classList.contains('hidden') || !stage.isConnected) { reactionRaf = 0; return; }
        if (performance.now() >= reaction.target) { reaction.started = true; buy.disabled = false; stage.textContent = '⚠️ 现在点「立即购票」'; reactionRaf = 0; return; }
        reactionRaf = requestAnimationFrame(wait);
      };
      wait();
    });
    buy.addEventListener('click', () => {
      if (!reaction.started) return;
      const delta = Math.round(performance.now() - reaction.target);
      const best = readLS(LS.reaction, null);
      const bestAbs = best == null ? null : Math.abs(best);
      if (bestAbs == null || Math.abs(delta) < bestAbs) writeLS(LS.reaction, delta);
      result.textContent = `本次 ${delta >= 0 ? '+' : ''}${delta} ms；最佳 ${readLS(LS.reaction)} ms`;
      reaction.started = false; reaction.active = false; buy.disabled = true;
      if (reactionRaf) { cancelAnimationFrame(reactionRaf); reactionRaf = 0; }
    });
  }

  function bindTicketPractice(body) {
    let active = 'clock';
    const panel = $('[data-ticket-panel]', body);
    if (panel && panel.dataset.ticketPanel) active = panel.dataset.ticketPanel;
    $all('#pt-ticket-tabs [data-ticket-tab]', body).forEach(btn => btn.addEventListener('click', () => {
      const next = btn.dataset.ticketTab;
      if (!next || next === active) return;
      stopClockLoop();
      body.innerHTML = renderTicketPractice(next);
      bindTicketPractice(body);
    }));
    if (active === 'clock') bindClock(body);
    else if (active === 'reaction') bindReaction(body);
    else bindPractice(body);
  }

  function aaState() { return Object.assign(defaultAA(), readLS(LS.aa, {})); }
  function saveAA(data) { writeLS(LS.aa, data); }

  function computeAASettlement(led) {
    const members = Array.isArray(led.members) ? led.members : [];
    const bal = {}, paid = {}, owed = {};
    members.forEach(m => { bal[m] = 0; paid[m] = 0; owed[m] = 0; });
    let total = 0;
    (led.expenses || []).forEach(e => {
      const amount = Number(e.amount) || 0;
      if (!(e.payer in bal)) { bal[e.payer] = 0; paid[e.payer] = 0; owed[e.payer] = 0; }
      const sourceParts = Array.isArray(e.parts) && e.parts.length ? e.parts : members;
      const parts = sourceParts.filter(p => p in bal);
      const useParts = parts.length ? parts : members;
      if (!useParts.length) return;
      total += amount;
      const share = Math.floor(amount / useParts.length), rem = amount - share * useParts.length;
      paid[e.payer] += amount;
      bal[e.payer] += amount;
      useParts.forEach((p, i) => {
        const cut = share + (i < rem ? 1 : 0);
        owed[p] += cut;
        bal[p] -= cut;
      });
    });
    const debtors = Object.entries(bal).filter(([, v]) => v < 0).sort((a, b) => a[1] - b[1]);
    const creditors = Object.entries(bal).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
    const moves = [];
    let i = 0, j = 0;
    while (i < debtors.length && j < creditors.length) {
      const pay = Math.min(-debtors[i][1], creditors[j][1]);
      if (pay > 0) moves.push({ from: debtors[i][0], to: creditors[j][0], amount: pay });
      debtors[i][1] += pay; creditors[j][1] -= pay;
      if (debtors[i][1] === 0) i++;
      if (creditors[j][1] === 0) j++;
    }
    return { bal, paid, owed, moves, total };
  }

  function drawRoundRect(ctx, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }
  function fitCanvasText(ctx, text, maxWidth) {
    const str = String(text == null ? '' : text);
    if (ctx.measureText(str).width <= maxWidth) return str;
    let out = str;
    while (out.length > 1 && ctx.measureText(out + '…').width > maxWidth) out = out.slice(0, -1);
    return out + '…';
  }

  function bindAA(body) {
    let data = aaState();
    function current() { return data.ledgers[data.current]; }
    function render() {
      const led = current();
      $('#pt-aa-members', body).innerHTML = led.members.map(m => `<span class="pt-member">${escapeHtml(m)}<button type="button" data-member="${escapeHtml(m)}">×</button></span>`).join('');
      $('#pt-aa-payer', body).innerHTML = led.members.map(m => `<option>${escapeHtml(m)}</option>`).join('');
      $('#pt-aa-parts', body).innerHTML = led.members.map(m => `<label class="pt-check"><input type="checkbox" value="${escapeHtml(m)}" checked/> ${escapeHtml(m)}</label>`).join('');
      $('#pt-aa-ledger', body).innerHTML = Object.keys(data.ledgers).map(n => `<option ${n === data.current ? 'selected' : ''}>${escapeHtml(n)}</option>`).join('');
      $('#pt-aa-expenses', body).innerHTML = led.expenses.map((e, i) => `<div class="pt-list-row">${escapeHtml(e.payer)} 付 ¥${(e.amount / 100).toFixed(2)} · ${escapeHtml(e.note || '未备注')} · ${escapeHtml((Array.isArray(e.parts) ? e.parts : []).join('、'))}<button type="button" data-del="${i}">删</button></div>`).join('') || '<div class="pt-muted">暂无账目</div>';
      settleAA(led);
    }
    function settleAA(led) {
      const res = computeAASettlement(led);
      $('#pt-aa-settle', body).innerHTML = res.moves.length
        ? `<div class="pt-settle-title">最少转账方案</div>${res.moves.map(m => `<div class="pt-settle-row">${escapeHtml(m.from)} → ${escapeHtml(m.to)} ¥${(m.amount / 100).toFixed(2)}</div>`).join('')}`
        : '<div class="pt-muted">已结清，无需转账</div>';
      return res;
    }
    const listenerOpts = modalListenerAbort ? { signal: modalListenerAbort.signal } : undefined;
    body.addEventListener('click', ev => {
      const m = ev.target.closest('[data-member]'); if (m) { const led = current(); led.members = led.members.filter(x => x !== m.dataset.member); saveAA(data); render(); return; }
      const d = ev.target.closest('[data-del]'); if (d) { current().expenses.splice(Number(d.dataset.del), 1); saveAA(data); render(); }
    }, listenerOpts);
    $('#pt-aa-member-input', body).addEventListener('keydown', ev => {
      if (ev.key !== 'Enter') return;
      const v = ev.target.value.trim();
      if (!v) return;
      if (current().members.includes(v)) { ev.target.value = ''; return toast('已有同名成员'); }
      if (current().members.length >= AA_MAX_MEMBERS) { ev.target.value = ''; return toast(`单个账本最多 ${AA_MAX_MEMBERS} 名成员`); }
      current().members.push(v);
      ev.target.value = ''; saveAA(data); render();
    });
    $('#pt-aa-select-all', body).addEventListener('click', () => {
      $all('#pt-aa-parts input', body).forEach(i => { i.checked = true; });
      toast('已全选分摊人');
    });
    $('#pt-aa-ledger', body).addEventListener('change', ev => { data.current = ev.target.value; saveAA(data); render(); });
    $('#pt-aa-new', body).addEventListener('click', () => { const n = prompt('新账本名称：'); if (!n) return; data.ledgers[n] = { members: ['A', 'B'], expenses: [] }; data.current = n; saveAA(data); render(); });
    $('#pt-aa-del', body).addEventListener('click', () => { if (Object.keys(data.ledgers).length <= 1) return toast('至少保留一个账本'); delete data.ledgers[data.current]; data.current = Object.keys(data.ledgers)[0]; saveAA(data); render(); });
    $('#pt-aa-add', body).addEventListener('click', () => {
      const led = current(); const payer = $('#pt-aa-payer', body).value;
      const amount = Math.round(Number($('#pt-aa-amount', body).value || 0) * 100);
      const note = $('#pt-aa-note', body).value.trim();
      const parts = $all('#pt-aa-parts input:checked', body).map(i => i.value);
      if (!amount) return toast('请输入金额');
      led.expenses.push({ payer, amount, note, parts: parts.length ? parts : led.members.slice() });
      saveAA(data); render();
    });
    $('#pt-aa-copy', body).addEventListener('click', () => {
      const led = current(); const { moves } = settleAA(led);
      const lines = [`【${data.current} AA 明细】`, ...led.expenses.map((e, i) => `${i + 1}. ${e.payer} 付 ¥${(e.amount / 100).toFixed(2)}｜${e.note || '未备注'}｜分摊：${e.parts.join('、')}`), '', '转账方案：', ...moves.map(m => `${m.from} → ${m.to} ¥${(m.amount / 100).toFixed(2)}`)];
      copyText(lines.join('\n'));
    });
    $('#pt-aa-image', body).addEventListener('click', () => {
      const led = current();
      if (!led.members || led.members.length < 2) return toast('至少需要 2 名成员');
      if (!led.expenses || !led.expenses.length) return toast('请先添加至少一笔消费');
      try { aaLongImage(data); }
      catch (err) { toast(`生成长图失败：${err && err.message ? err.message : '请重试'}`); }
    });
    render();
  }

  function openLocalImagePreview(dataUrl, opts) {
    const o = opts || {};
    const old = document.getElementById('pt-image-preview');
    if (old) old.remove();
    const wrap = document.createElement('div');
    wrap.id = 'pt-image-preview';
    wrap.className = 'pt-image-preview';
    wrap.innerHTML = `
      <div class="pt-image-preview-card chronicle-card">
        <div class="pt-image-preview-head">
          <strong>${esc(o.title || '图片预览')}</strong>
          <button type="button" class="pt-close" data-preview-close aria-label="关闭大图预览">✕</button>
        </div>
        <div class="pt-image-preview-body"><img src="${dataUrl}" alt="${esc(o.alt || o.title || '图片预览')}" /></div>
        <div class="pt-image-preview-hint">${esc(o.hint || '长按保存图片')}</div>
        <div class="pt-image-preview-actions">
          <button type="button" class="pt-primary" data-preview-download>下载图片</button>
          <button type="button" class="pt-secondary" data-preview-close>关闭</button>
        </div>
      </div>`;
    document.body.appendChild(wrap);
    document.body.classList.add('pt-image-open');
    const close = () => {
      wrap.remove();
      document.body.classList.remove('pt-image-open');
      document.removeEventListener('keydown', onKey);
    };
    const onKey = ev => { if (ev.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    wrap.addEventListener('click', ev => {
      if (ev.target === wrap || ev.target.closest('[data-preview-close]')) { close(); return; }
      if (ev.target.closest('[data-preview-download]')) {
        const a = document.createElement('a');
        a.download = o.fileName || `image-${Date.now()}.png`;
        a.href = dataUrl;
        a.click();
        toast('已开始下载图片');
      }
    });
  }

  function showAAImagePreview(dataUrl) {
    openLocalImagePreview(dataUrl, {
      title: 'AA 账单长图',
      hint: '长按保存图片发群',
      fileName: `aa-settle-${Date.now()}.png`,
      alt: 'AA 结算长图预览'
    });
  }

  function aaLongImage(data) {
    const led = data.ledgers[data.current];
    if (!led || !Array.isArray(led.members) || led.members.length < 2) { toast('至少需要 2 名成员'); return; }
    if (!Array.isArray(led.expenses) || !led.expenses.length) { toast('请先添加至少一笔消费'); return; }
    const result = computeAASettlement(led);
    const W = 720, scale = 2;
    const memberCount = led.members.length;
    const moveCount = Math.max(result.moves.length, 1);
    const expenseCount = led.expenses.length;
    const summaryH = 120 + memberCount * 38;
    const movesH = 84 + moveCount * 44;
    const expensesH = 78 + expenseCount * 58;
    const H = 178 + summaryH + 22 + movesH + 22 + expensesH + 74;
    const canvas = document.createElement('canvas');
    canvas.width = W * scale;
    canvas.height = H * scale;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('当前浏览器不支持此功能');
    ctx.scale(scale, scale);
    const font = '-apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif';
    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#F8FAFC'); bg.addColorStop(0.55, '#EEF3F8'); bg.addColorStop(1, '#E2E9F1');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(148,163,184,.10)';
    ctx.beginPath(); ctx.arc(W - 10, 20, 190, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(20, H - 20, 160, 0, Math.PI * 2); ctx.fill();
    const panel = (y, h) => {
      ctx.save();
      ctx.shadowColor = 'rgba(15,23,42,.08)'; ctx.shadowBlur = 18; ctx.shadowOffsetY = 6;
      ctx.fillStyle = 'rgba(255,255,255,.84)';
      drawRoundRect(ctx, 28, y, W - 56, h, 22); ctx.fill();
      ctx.restore();
      ctx.strokeStyle = 'rgba(148,163,184,.30)'; ctx.lineWidth = 1;
      drawRoundRect(ctx, 28.5, y + 0.5, W - 57, h - 1, 21.5); ctx.stroke();
    };
    let y = 44;
    ctx.fillStyle = '#64748B'; ctx.font = `600 14px ${font}`;
    ctx.fillText(typeof window.exportWatermarkEnabled === 'function' && window.exportWatermarkEnabled() ? 'ONERLAND · AA SETTLEMENT' : 'AA SETTLEMENT', 36, y);
    y += 42;
    ctx.fillStyle = '#0F172A'; ctx.font = `800 34px ${font}`;
    ctx.fillText(fitCanvasText(ctx, data.current || 'AA 结算', W - 72), 36, y);
    y += 30;
    ctx.fillStyle = '#64748B'; ctx.font = `500 15px ${font}`;
    ctx.fillText(`总支出 ¥${(result.total / 100).toFixed(2)} · ${memberCount} 人 · ${expenseCount} 笔`, 36, y);

    let py = 136;
    panel(py, summaryH);
    ctx.fillStyle = '#64748B'; ctx.font = `600 13px ${font}`; ctx.fillText('总支出', 48, py + 34);
    ctx.fillStyle = '#0F172A'; ctx.font = `800 30px ${font}`; ctx.textAlign = 'right';
    ctx.fillText(`¥${(result.total / 100).toFixed(2)}`, W - 48, py + 44); ctx.textAlign = 'left';
    ctx.strokeStyle = 'rgba(148,163,184,.26)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(48, py + 62); ctx.lineTo(W - 48, py + 62); ctx.stroke();
    ctx.fillStyle = '#94A3B8'; ctx.font = `600 12px ${font}`;
    ctx.fillText('成员', 48, py + 86); ctx.textAlign = 'right'; ctx.fillText('实付', 340, py + 86); ctx.fillText('应付', 500, py + 86); ctx.fillText('净余额', W - 48, py + 86); ctx.textAlign = 'left';
    led.members.forEach((m, i) => {
      const ry = py + 120 + i * 38;
      ctx.fillStyle = '#1E293B'; ctx.font = `600 15px ${font}`;
      ctx.fillText(fitCanvasText(ctx, m, 180), 48, ry);
      ctx.fillStyle = '#475569'; ctx.font = `500 14px ${font}`; ctx.textAlign = 'right';
      ctx.fillText(`¥${(result.paid[m] / 100).toFixed(2)}`, 340, ry);
      ctx.fillText(`¥${(result.owed[m] / 100).toFixed(2)}`, 500, ry);
      const net = result.bal[m] || 0;
      ctx.fillStyle = net > 0 ? '#0F766E' : (net < 0 ? '#9F1239' : '#64748B');
      ctx.font = `700 14px ${font}`;
      ctx.fillText(`${net > 0 ? '+' : net < 0 ? '-' : ''}¥${(Math.abs(net) / 100).toFixed(2)}`, W - 48, ry);
      ctx.textAlign = 'left';
      if (i < memberCount - 1) { ctx.strokeStyle = 'rgba(148,163,184,.14)'; ctx.beginPath(); ctx.moveTo(48, ry + 13); ctx.lineTo(W - 48, ry + 13); ctx.stroke(); }
    });

    py += summaryH + 22;
    panel(py, movesH);
    ctx.fillStyle = '#334155'; ctx.font = `800 17px ${font}`; ctx.fillText('最少转账方案', 48, py + 40);
    if (!result.moves.length) {
      ctx.fillStyle = '#64748B'; ctx.font = `500 15px ${font}`; ctx.fillText('已结清，无需转账', 48, py + 80);
    } else {
      result.moves.forEach((m, i) => {
        const ry = py + 86 + i * 44;
        ctx.fillStyle = '#1E293B'; ctx.font = `600 15px ${font}`;
        ctx.fillText(fitCanvasText(ctx, `${m.from} → ${m.to}`, 470), 48, ry);
        ctx.fillStyle = '#0F172A'; ctx.font = `700 15px ${font}`; ctx.textAlign = 'right';
        ctx.fillText(`¥${(m.amount / 100).toFixed(2)}`, W - 48, ry); ctx.textAlign = 'left';
        if (i < result.moves.length - 1) { ctx.strokeStyle = 'rgba(148,163,184,.14)'; ctx.beginPath(); ctx.moveTo(48, ry + 14); ctx.lineTo(W - 48, ry + 14); ctx.stroke(); }
      });
    }

    py += movesH + 22;
    panel(py, expensesH);
    ctx.fillStyle = '#334155'; ctx.font = `800 17px ${font}`; ctx.fillText('逐笔消费明细', 48, py + 40);
    led.expenses.forEach((e, i) => {
      const ry = py + 78 + i * 58;
      ctx.fillStyle = '#64748B'; ctx.font = `600 13px ${font}`; ctx.fillText(`#${i + 1}`, 48, ry);
      ctx.fillStyle = '#1E293B'; ctx.font = `700 15px ${font}`;
      ctx.fillText(fitCanvasText(ctx, `${e.payer} 垫付`, 180), 82, ry);
      ctx.fillStyle = '#0F172A'; ctx.font = `700 15px ${font}`; ctx.textAlign = 'right';
      ctx.fillText(`¥${(e.amount / 100).toFixed(2)}`, W - 48, ry); ctx.textAlign = 'left';
      ctx.fillStyle = '#64748B'; ctx.font = `500 13px ${font}`;
      const parts = Array.isArray(e.parts) && e.parts.length ? e.parts : led.members;
      const line2 = `备注：${e.note || '未备注'} · 分摊：${parts.join('、')}`;
      ctx.fillText(fitCanvasText(ctx, line2, W - 130), 82, ry + 22);
      if (i < expenseCount - 1) { ctx.strokeStyle = 'rgba(148,163,184,.14)'; ctx.beginPath(); ctx.moveTo(48, ry + 36); ctx.lineTo(W - 48, ry + 36); ctx.stroke(); }
    });

    ctx.fillStyle = '#94A3B8'; ctx.font = `600 13px ${font}`; ctx.textAlign = 'center';
    ctx.fillText(typeof window.exportWatermarkEnabled === 'function' && window.exportWatermarkEnabled() ? 'ONERLAND 本机生成' : '本机生成', W / 2, H - 34);
    ctx.textAlign = 'left';
    let dataUrl;
    try { dataUrl = canvas.toDataURL('image/png'); }
    catch (err) { throw new Error('图片导出失败，请重试'); }
    showAAImagePreview(dataUrl);
  }

  function openAAShareSheet(ledgerName) {
    const old = document.getElementById('pt-aa-share-sheet');
    if (old) old.remove();
    const wrap = document.createElement('div');
    wrap.id = 'pt-aa-share-sheet';
    wrap.className = 'pt-modal';
    wrap.innerHTML = `
      <div class="pt-shell chronicle-card">
        <div class="pt-head">
          <span class="pt-title">共享账本</span>
          <button type="button" class="pt-close" data-aa-share-close aria-label="关闭共享账本">✕</button>
        </div>
        <div class="pt-body">
          <div class="pt-share-notice">共享账本还在准备中；现在可以先导出长图或复制明细发到群里。</div>
          <div class="pt-share-section">
            <div class="pt-share-section-title">创建共享组</div>
            <div class="pt-share-ledger-name">当前账本：${esc(ledgerName || 'AA 账本')}</div>
            <label class="pt-check"><input type="checkbox" id="pt-share-pin-toggle" /> 启用可选 4 位编辑口令</label>
            <div class="pt-row"><input type="password" id="pt-share-pin" inputmode="numeric" maxlength="4" placeholder="4 位数字口令（可选）" autocomplete="off" disabled /></div>
            <div class="pt-row pt-share-perm"><span class="pt-label">权限</span><label class="pt-check"><input type="radio" name="pt-share-perm" value="view" checked /> 仅查看</label><label class="pt-check"><input type="radio" name="pt-share-perm" value="edit" /> 允许成员补账</label></div>
            <div class="pt-btn-row"><button type="button" class="pt-primary" id="pt-share-create">创建共享组</button></div>
            <div id="pt-share-code" class="pt-share-code hidden"></div>
          </div>
          <div class="pt-share-section">
            <div class="pt-share-section-title">用房间短码加入</div>
            <div class="pt-row"><input type="text" id="pt-share-join-code" maxlength="6" placeholder="输入 6 位短码" autocomplete="off" /><button type="button" class="pt-secondary" id="pt-share-join">加入已有组</button></div>
          </div>
          <div class="pt-muted">当前仅在本机查看，不会上传内容。</div>
        </div>
      </div>`;
    document.body.appendChild(wrap);
    lockPageScroll();
    const close = () => {
      wrap.remove();
      const stillOpen = document.getElementById('pure-tool-modal');
      if (!stillOpen || stillOpen.classList.contains('hidden')) unlockPageScroll();
      document.removeEventListener('keydown', onKey);
    };
    const onKey = ev => { if (ev.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    const pinToggle = $('#pt-share-pin-toggle', wrap);
    const pinInput = $('#pt-share-pin', wrap);
    if (pinToggle && pinInput) {
      pinToggle.addEventListener('change', () => {
        pinInput.disabled = !pinToggle.checked;
        if (!pinToggle.checked) pinInput.value = '';
      });
    }
    wrap.addEventListener('click', ev => {
      if (ev.target === wrap || ev.target.closest('[data-aa-share-close]')) { close(); return; }
      if (ev.target.closest('#pt-share-create')) {
        const pinOn = pinToggle && pinToggle.checked;
        const pin = pinOn && pinInput ? pinInput.value.trim() : '';
        if (pinOn && !/^\d{4}$/.test(pin)) return toast('请输入 4 位数字编辑口令');
        const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
        let code = '';
        for (let i = 0; i < 6; i++) code += chars[Math.floor(Math.random() * chars.length)];
        const box = $('#pt-share-code', wrap);
        if (box) { box.classList.remove('hidden'); box.textContent = `示例短码：${code}（共享功能准备中）`; }
        if (!AA_CLOUD_SYNC_ENABLED) { toast('共享账本准备中，先导出长图或复制明细发群吧'); return; }
        return;
      }
      if (ev.target.closest('#pt-share-join')) {
        const inp = $('#pt-share-join-code', wrap);
        const code = String(inp ? inp.value : '').trim().toUpperCase();
        if (!/^[A-Z0-9]{6}$/.test(code)) return toast('请输入 6 位房间短码');
        toast('共享账本准备中，先导出长图或复制明细发群吧');
      }
    });
  }

  function fxRates() { return readLS(LS.fx, { rates: {}, updated: '', manual: {} }); }
  function bindFX(body) {
    const codes = ['CNY', 'JPY', 'KRW', 'HKD', 'TWD', 'USD', 'THB', 'SGD'];
    let cache = fxRates();
    function eff(code) { return ($('#pt-fx-manual', body).checked && cache.manual[code]) || cache.rates[code] || 1; }
    async function refresh() {
      try {
        const r = await fetch('https://open.er-api.com/v6/latest/CNY', { cache: 'no-store' });
        const j = await r.json();
        if (j && j.rates) { cache.rates = j.rates; cache.updated = new Date().toLocaleString('zh-CN'); cache.manual = cache.manual || {}; writeLS(LS.fx, cache); }
      } catch (e) { /* 保留缓存 */ }
      renderRows();
    }
    function renderRows() {
      if (!$('#pt-fx-amount', body)) return;
      const amount = Number($('#pt-fx-amount', body).value || 0);
      const base = $('#pt-fx-base', body).value;
      const manual = $('#pt-fx-manual', body).checked;
      const baseRate = eff(base) || 1;
      $('#pt-fx-rows', body).innerHTML = codes.map(c => {
        const out = amount * eff(c) / baseRate;
        const shown = manual ? Number((cache.manual[c] || cache.rates[c] || 1).toFixed(4)) : Number(out.toFixed(4));
        return `<label class="pt-fx-row"><span>${c}</span><input type="number" step="0.0001" value="${shown}" data-code="${c}" ${manual ? '' : 'disabled'}/></label>`;
      }).join('');
      $('#pt-fx-time', body).textContent = cache.updated ? `更新时间：${cache.updated}` : '暂无可用汇率缓存';
    }
    const fxListenerOpts = modalListenerAbort ? { signal: modalListenerAbort.signal } : undefined;
    body.addEventListener('input', ev => {
      if (ev.target.matches('#pt-fx-amount,#pt-fx-base,#pt-fx-manual')) renderRows();
      if (ev.target.matches('#pt-fx-rows input')) { cache.manual[ev.target.dataset.code] = Number(ev.target.value); writeLS(LS.fx, cache); }
    }, fxListenerOpts);
    $('#pt-fx-reset', body).addEventListener('click', () => { cache.manual = {}; writeLS(LS.fx, cache); renderRows(); });
    refresh();
  }

  function loadScript(src, key) {
    if (window.ONER_LIB) return ONER_LIB.loadScriptFallback([src], null);
    const cache = loadScript.cache || (loadScript.cache = {});
    if (cache[key]) return cache[key];
    cache[key] = new Promise((resolve, reject) => {
      const s = document.createElement('script'); s.src = src;
      s.onload = resolve;
      s.onerror = () => { cache[key] = null; reject(new Error('工具没准备好，请检查网络后重试')); };
      document.head.appendChild(s);
    });
    return cache[key];
  }
  function ensureVendorLoader() {
    if (window.ONER_LIB) return Promise.resolve(window.ONER_LIB);
    return loadScript('./js/vendor-loader.js', 'vendor-loader').then(() => window.ONER_LIB);
  }
  function loadVendorLib(name, ver, file, globalName) {
    if (globalName && window[globalName]) return Promise.resolve(window[globalName]);
    return ensureVendorLoader().then(lib => lib.loadLib(name, ver, file, globalName));
  }

  function bindQR(body) {
    $all('#pt-qr-tabs .pt-tab', body).forEach(tab => tab.addEventListener('click', () => {
      $all('#pt-qr-tabs .pt-tab', body).forEach(t => t.classList.remove('is-on')); tab.classList.add('is-on');
      $all('[data-qr]', body).forEach(sec => sec.classList.toggle('hidden', sec.dataset.qr !== tab.dataset.tab));
    }));
    let logoImg = null;
    $('#pt-qr-logo', body).addEventListener('change', ev => { const f = ev.target.files[0]; if (!f) return; const img = new Image(); img.onload = () => { logoImg = img; }; img.src = URL.createObjectURL(f); });
    $('#pt-qr-gen', body).addEventListener('click', async () => {
      const text = $('#pt-qr-text', body).value.trim(); if (!text) return toast('请输入内容');
      const genBtn = $('#pt-qr-gen', body);
      if (genBtn.disabled) return;
      genBtn.disabled = true; genBtn.textContent = '正在准备二维码工具…';
      try {
        await loadVendorLib('qrcode-generator', '1.4.4', 'qrcode.js', null);
        const qr = qrcode(0, logoImg ? 'H' : 'M');
        qr.addData(text); qr.make();
        const count = qr.getModuleCount();
        const canvas = $('#pt-qr-canvas', body); const size = 360; const pad = 22; const cell = (size - pad * 2) / count;
        canvas.width = size; canvas.height = size;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = $('#pt-qr-bg', body).value; ctx.fillRect(0, 0, size, size);
        ctx.fillStyle = $('#pt-qr-fg', body).value;
        for (let r = 0; r < count; r++) for (let c = 0; c < count; c++) if (qr.isDark(r, c)) ctx.fillRect(Math.round(pad + c * cell), Math.round(pad + r * cell), Math.ceil(cell), Math.ceil(cell));
        if (logoImg) { const s = size * 0.18; ctx.fillStyle = '#fff'; ctx.fillRect(size / 2 - s / 2, size / 2 - s / 2, s, s); ctx.drawImage(logoImg, size / 2 - s / 2, size / 2 - s / 2, s, s); }
      } catch (e) { toast(e && e.message ? e.message : '识别工具没准备好，请检查网络后重试'); }
      finally { genBtn.disabled = false; genBtn.textContent = '生成二维码'; }
    });
    $('#pt-qr-download', body).addEventListener('click', () => { const c = $('#pt-qr-canvas', body); if (!c.width) return; const a = document.createElement('a'); a.download = 'qrcode.png'; a.href = c.toDataURL('image/png'); a.click(); });
    async function decodeFile(file) {
      if (!file) return;
      const resultEl = $('#pt-qr-result', body);
      if (resultEl) resultEl.innerHTML = '<div class="pt-muted">正在识别二维码…</div>';
      try { await loadVendorLib('jsqr', '1.4.0', 'dist/jsQR.js', 'jsQR'); }
      catch (e) {
        if (resultEl) resultEl.innerHTML = '<div class="pt-muted">工具没加载出来，检查网络后再试一次</div>';
        return toast(e && e.message ? e.message : '识别工具没准备好，请检查网络后重试');
      }
      const img = new Image();
      img.onload = () => {
        const c = $('#pt-qr-decode-canvas', body); c.width = img.width; c.height = img.height;
        const ctx = c.getContext('2d'); ctx.drawImage(img, 0, 0);
        const d = ctx.getImageData(0, 0, c.width, c.height); const qr = jsQR(d.data, d.width, d.height);
        $('#pt-qr-result', body).innerHTML = qr ? `<div>识别结果：${esc(qr.data)}</div><button type="button" class="pt-secondary" data-copy="${esc(qr.data)}">复制</button>${/^https?:\/\//.test(qr.data) ? `<a class="pt-secondary" href="${esc(qr.data)}" target="_blank" rel="noopener">打开</a>` : '<div class="pt-muted">不是 https 链接，请谨慎打开</div>'}` : '<div class="pt-muted">未识别到二维码</div>';
      };
      img.src = URL.createObjectURL(file);
    }
    $('#pt-qr-file', body).addEventListener('change', ev => decodeFile(ev.target.files[0]));
    body.tabIndex = 0;
    const qrListenerOpts = modalListenerAbort ? { signal: modalListenerAbort.signal } : undefined;
    body.addEventListener('paste', ev => { const f = ev.clipboardData && ev.clipboardData.files && ev.clipboardData.files[0]; if (f) decodeFile(f); }, qrListenerOpts);
    body.addEventListener('click', ev => { const c = ev.target.closest('[data-copy]'); if (c) copyText(c.dataset.copy); }, qrListenerOpts);
  }

  function cleanChainLines(text) {
    return String(text || '').split(/\r?\n/).map(line => line.trim())
      .map(line => line.replace(/^\s*(?:#?\s*接龙\s*)?(?:\d+\s*[.\、．]|[①②③④⑤⑥⑦⑧⑨⑩⑪⑫]|[一二三四五六七八九十]+\s*[、.．])\s*/, ''))
      .filter(Boolean);
  }
  function bindChain(body) {
    let clean = [];
    function refresh(showAll) {
      const raw = cleanChainLines($('#pt-chain-input', body).value);
      const seen = new Set(); clean = []; const dup = [];
      raw.forEach(line => { if (seen.has(line)) dup.push(line); else { seen.add(line); clean.push(line); } });
      $('#pt-chain-stats', body).textContent = `去重前 ${raw.length} 条 → 去重后 ${clean.length} 条${dup.length ? `；重复：${[...new Set(dup)].join('、')}` : ''}`;
      $('#pt-chain-list', body).innerHTML = clean.map((x, i) => `<div class="pt-list-row">${i + 1}. ${esc(x)}</div>`).join('') || '<div class="pt-muted">暂无名单</div>';
    }
    $('#pt-chain-clean', body).addEventListener('click', refresh);
    $('#pt-chain-copy', body).addEventListener('click', () => { refresh(); copyText(clean.join('\n')); });
    $('#pt-chain-extract', body).addEventListener('click', () => {
      const text = $('#pt-chain-input', body).value;
      const links = [...new Set((text.match(/https?:\/\/[^\s，。、）)]+/g) || []))];
      const phones = [...new Set((text.match(/1[3-9]\d{9}/g) || []))];
      const emails = [...new Set((text.match(/[\w.+-]+@[\w-]+\.[\w.-]+/g) || []))];
      const mentions = [...new Set((text.match(/@[\w一-龥_-]+/g) || []))];
      const orders = [...new Set((text.match(/\b\d{6,}\b/g) || []))];
      $('#pt-chain-extract-out', body).innerHTML = ['链接', links, '手机号', phones, '邮箱', emails, '@昵称', mentions, '订单号', orders].map((x, i) => i % 2 === 0 ? `<div class="pt-settle-title">${x}</div>` : `<div>${x.length ? x.map(esc).join('、') : '无'}</div>`).join('');
    });
    $('#pt-chain-draw', body).addEventListener('click', () => {
      refresh(); const n = Math.min(Number($('#pt-chain-n', body).value || 1), clean.length); const pool = clean.slice(); const out = [];
      while (out.length < n && pool.length) out.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
      $('#pt-chain-result', body).innerHTML = `<div>中奖名单：${out.map(esc).join('、')}</div><button type="button" class="pt-secondary" data-copy="${esc(out.join('、'))}">复制</button>`;
    });
    body.addEventListener('click', ev => { const c = ev.target.closest('[data-copy]'); if (c) copyText(c.dataset.copy); }, modalListenerAbort ? { signal: modalListenerAbort.signal } : undefined);
  }

  const TRAD2SIM = { '後': '后', '們': '们', '東': '东', '長': '长', '風': '风', '雲': '云', '愛': '爱', '夢': '梦', '見': '见', '說': '说', '話': '话', '這': '这', '個': '个', '時': '时', '間': '间', '過': '过', '還': '还', '對': '对', '從': '从', '為': '为', '於': '于', '來': '来', '場': '场', '車': '车', '馬': '马', '門': '门', '關': '关', '開': '开', '沒': '没', '實': '实', '際': '际', '點': '点', '號': '号', '頭': '头', '條': '条', '現': '现', '員': '员', '務': '务', '幫': '帮' };
  function bindCopy(body) {
    const words = ['最', '第一', '国家级', '独家', '首发', '限时', '秒杀', '必买', '神器', '万能', '永久', '绝对', '全网最低', '抽奖', '微信', '加群', '私信'];
    function stats(text) {
      const lines = text.split(/\r?\n/).filter(Boolean).length;
      $('#pt-copy-stats', body).textContent = `字数 ${text.length} · 字符 ${[...text].length} · 非空行 ${lines}`;
    }
    function convert(dir) {
      const text = $('#pt-copy-input', body).value;
      const map = dir === 's2t' ? Object.fromEntries(Object.entries(TRAD2SIM).map(([a, b]) => [b, a])) : TRAD2SIM;
      return [...text].map(ch => map[ch] || ch).join('');
    }
    function detectIssues(text) {
      const issues = [];
      const add = (start, end, suggestion, reason) => {
        if (end <= start) return;
        issues.push({ start, end, text: text.slice(start, end), suggestion, reason });
      };
      let m;
      const advRe = /(慢慢|悄悄|认真|飞快|静静|默默|紧紧|轻轻|狠狠|偷偷|渐渐|缓缓|不停|努力|仔细|安静|大声|小声|匆匆|连忙|赶快|兴奋|开心)的(?=[走跑看说笑想听写读做干飞跳唱哭喊叫来去学习工作])/g;
      while ((m = advRe.exec(text)) !== null) {
        add(m.index + m[1].length, m.index + m[1].length + 1, '地', '状语修饰动词，建议用「地」');
      }
      const compRe = /([跑笑吃睡走说唱跳做干看听说写读哭喊叫闹忙累长高飞学的])(?=的(?:很|非常|太|不|特别|真|挺|够|要命|不得了|开心|快|慢|好|香|高|远|久|清楚|明白|干净|彻底|漂亮))/g;
      while ((m = compRe.exec(text)) !== null) {
        const pos = m.index + m[1].length;
        if (text[pos] === '的') add(pos, pos + 1, '得', '动词后的程度补语，建议用「得」');
      }
      const dupRe = /([，。、；：！？])\1+/g;
      while ((m = dupRe.exec(text)) !== null) {
        add(m.index, m.index + m[0].length, m[1], '标点重复，保留一个即可');
      }
      const halfCommaRe = /([\u4e00-\u9fff]),/g;
      while ((m = halfCommaRe.exec(text)) !== null) {
        const pos = m.index + m[1].length;
        add(pos, pos + 1, '，', '中文语境建议使用全角逗号');
      }
      const halfDotRe = /([\u4e00-\u9fff])\.(?![.0-9a-zA-Z])/g;
      while ((m = halfDotRe.exec(text)) !== null) {
        const pos = m.index + m[1].length;
        add(pos, pos + 1, '。', '中文语境建议使用全角句号');
      }
      issues.sort((a, b) => a.start - b.start || b.end - a.end);
      const result = [];
      let lastEnd = -1;
      issues.forEach(it => { if (it.start >= lastEnd) { result.push(it); lastEnd = it.end; } });
      return result.slice(0, 80);
    }
    function renderIssues(text) {
      const box = $('#pt-copy-issues', body);
      if (!box) return;
      const issues = detectIssues(text);
      const countEl = $('#pt-copy-rule-count', body);
      if (countEl) countEl.textContent = issues.length ? `发现 ${issues.length} 处问题` : '0 处问题';
      if (!issues.length) {
        box.innerHTML = text.trim() ? '<div class="pt-muted">未发现明显的「的 / 地 / 得」或标点问题</div>' : '<div class="pt-muted">输入文案后自动标出问题，点一下就能替换</div>';
        return;
      }
      box.innerHTML = issues.map(it => `<button type="button" class="pt-rule-item" data-fix-start="${it.start}" data-fix-end="${it.end}" data-fix-suggest="${esc(it.suggestion)}" title="点击应用建议">第 ${it.start + 1} 字：<span class="pt-rule-bad">${esc(it.text)}</span> → <span class="pt-rule-good">${esc(it.suggestion)}</span><span class="pt-rule-reason">${esc(it.reason)}</span></button>`).join('');
    }
    function preview() {
      const text = $('#pt-copy-input', body).value; stats(text);
      let html = esc(text);
      words.forEach(w => { if (text.includes(w)) html = html.split(esc(w)).join(`<mark>${esc(w)}</mark>`); });
      $('#pt-copy-preview', body).innerHTML = html || '<div class="pt-muted">预览为空</div>';
      renderIssues(text);
    }
    ['input', 'change', 'keyup', 'compositionend'].forEach(evt => $('#pt-copy-input', body).addEventListener(evt, preview));
    $('#pt-copy-issues', body).addEventListener('click', ev => {
      const btn = ev.target.closest('[data-fix-start]');
      if (!btn) return;
      const input = $('#pt-copy-input', body);
      const start = Number(btn.dataset.fixStart), end = Number(btn.dataset.fixEnd);
      const suggestion = btn.dataset.fixSuggest || '';
      if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return;
      input.value = input.value.slice(0, start) + suggestion + input.value.slice(end);
      preview();
      toast('已替换建议词');
    });
    $('#pt-copy-s2t', body).addEventListener('click', () => { $('#pt-copy-input', body).value = convert('s2t'); preview(); });
    $('#pt-copy-t2s', body).addEventListener('click', () => { $('#pt-copy-input', body).value = convert('t2s'); preview(); });
    $('#pt-copy-blank', body).addEventListener('click', () => {
      const keep = $('#pt-copy-keepblank', body).checked;
      let text = $('#pt-copy-input', body).value.replace(/\n{3,}/g, '\n\n');
      if (keep) text = text.split(/\r?\n/).map(l => l || '\u200b').join('\n');
      $('#pt-copy-input', body).value = text; preview();
    });
    $('#pt-copy-apply', body).addEventListener('click', () => { /* 结果已直接写回输入框 */ preview(); });
    $('#pt-copy-copy', body).addEventListener('click', () => copyText($('#pt-copy-input', body).value));
    preview();
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(() => toast('已复制')).catch(() => fallbackCopy(text));
    else fallbackCopy(text);
  }
  function fallbackCopy(text) {
    const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); toast('已复制'); } catch (e) { toast('复制失败'); }
    ta.remove();
  }

  // ---------- 最近使用 / 常用快捷（纯本地 localStorage） ----------
  const RECENT_KEY = 'onerland_recent_tools_v1';
  const RECENT_MAX = 6;
  const RECENT_DEFAULT_TITLES = ['补光灯', '抢票练习', '多人 AA 结算器', '竖屏拼图 / 台词'];
  const recentRegistry = new Map();

  function buildRecentRegistry() {
    const grid = document.getElementById('pt-wave1-grid');
    if (!grid) return;
    recentRegistry.clear();
    $all('.pt-card, .pt-feature-card', grid).forEach(card => {
      if (card.dataset.adminOnly === '1' && !zeroCommentAdminAllowed()) return;
      const titleEl = $('.pt-card-title, .pt-feature-title', card);
      const descEl = $('.pt-card-desc, .pt-feature-desc', card);
      const iconEl = $('.pt-card-icon, .pt-feature-icon', card);
      const title = (titleEl ? titleEl.textContent : '').trim();
      if (!title) return;
      const id = card.dataset.tool || title;
      card.dataset.toolId = id;
      recentRegistry.set(id, {
        id,
        title,
        desc: (descEl ? descEl.textContent : '').trim(),
        iconHtml: iconEl ? iconEl.innerHTML : '',
        isLink: card.tagName === 'A',
        href: card.getAttribute('href') || '',
        toolKey: card.dataset.tool || ''
      });
    });
  }

  function defaultRecentIds() {
    const ids = [];
    RECENT_DEFAULT_TITLES.forEach(title => {
      for (const entry of recentRegistry.values()) {
        if (entry.title === title) { ids.push(entry.id); break; }
      }
    });
    return ids;
  }

  function readStoredRecent() {
    try {
      const raw = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
      if (!Array.isArray(raw)) return [];
      const seen = new Set();
      return raw.filter(id => {
        if (typeof id !== 'string' || !recentRegistry.has(id) || seen.has(id)) return false;
        seen.add(id);
        return true;
      }).slice(0, RECENT_MAX);
    } catch (e) { return []; }
  }

  function getDisplayRecentIds() {
    const stored = readStoredRecent();
    return stored.length ? stored : defaultRecentIds();
  }

  function renderRecentTools() {
    const box = document.getElementById('tool-recent-grid');
    if (!box) return;
    if (!recentRegistry.size) buildRecentRegistry();
    const ids = getDisplayRecentIds();
    box.innerHTML = ids.map(id => {
      const e = recentRegistry.get(id);
      if (!e) return '';
      const tag = e.isLink ? 'a' : 'button';
      const attrs = e.isLink ? `href="${esc(e.href)}"` : 'type="button"';
      return `<${tag} ${attrs} class="pt-card chronicle-card tool-recent-card" data-recent-id="${esc(e.id)}"><span class="pt-card-icon">${e.iconHtml}</span><span class="pt-card-main"><span class="pt-card-title">${esc(e.title)}</span><span class="pt-card-desc">${esc(e.desc)}</span></span></${tag}>`;
    }).join('');
  }

  function recordRecentTool(id) {
    if (!id || !recentRegistry.has(id)) return;
    if (ADMIN_ONLY_TOOL_KEYS.includes(id) && !zeroCommentAdminAllowed()) return;
    const stored = readStoredRecent();
    const base = stored.length ? stored : defaultRecentIds();
    const next = [id, ...base.filter(x => x !== id)].slice(0, RECENT_MAX);
    try { localStorage.setItem(RECENT_KEY, JSON.stringify(next)); } catch (e) { /* ignore */ }
    renderRecentTools();
  }

  function findOriginalToolCard(id) {
    const grid = document.getElementById('pt-wave1-grid');
    if (!grid) return null;
    return $all('.pt-card, .pt-feature-card', grid).find(card => (card.dataset.toolId || card.dataset.tool || ($('.pt-card-title, .pt-feature-title', card) || {}).textContent || '').trim() === id) || null;
  }

  function syncToolGroupLayout() {
    const grid = document.getElementById('pt-wave1-grid');
    if (!grid) return;
    $all('.pt-group', grid).forEach(group => {
      const visible = $all('.pt-card:not(.pt-card--wide):not(.hidden)', group).filter(el => el.style.display !== 'none').length;
      group.classList.toggle('pt-group--single-primary', visible === 1);
    });
  }

  function bindToolbox() {
    const grid = document.getElementById('pt-wave1-grid');
    if (!grid) return;
    buildRecentRegistry();
    if (!grid.dataset.bound) {
      grid.dataset.bound = '1';
      grid.addEventListener('click', ev => {
        const card = ev.target.closest('.pt-card, .pt-feature-card');
        if (card && card.dataset.adminOnly === '1' && !zeroCommentAdminAllowed()) return;
        if (card && card.dataset.toolId) recordRecentTool(card.dataset.toolId);
        const btn = ev.target.closest('[data-tool]');
        if (btn && card && card.classList.contains('pt-card')) openModal(btn.dataset.tool);
      });
    }
    const recentBox = document.getElementById('tool-recent-grid');
    if (recentBox && !recentBox.dataset.bound) {
      recentBox.dataset.bound = '1';
      recentBox.addEventListener('click', ev => {
        const card = ev.target.closest('[data-recent-id]');
        if (!card) return;
        const id = card.dataset.recentId;
        const entry = recentRegistry.get(id);
        if (!entry) return;
        recordRecentTool(id);
        if (entry.isLink) { ev.preventDefault(); window.location.href = entry.href; return; }
        ev.preventDefault();
        if (entry.toolKey) { openModal(entry.toolKey); return; }
        const orig = findOriginalToolCard(id);
        if (orig && typeof orig.click === 'function') orig.click();
      });
    }
    renderRecentTools();
    const input = document.getElementById('pt-search-input');
    const clearBtn = document.getElementById('pt-search-clear');
    const empty = document.getElementById('pt-search-empty');
    const foldBtn = document.getElementById('pt-fold-toggle');
    const mediaGroup = document.getElementById('pt-group-media');
    if (foldBtn && mediaGroup && !foldBtn.dataset.bound) {
      foldBtn.dataset.bound = '1';
      foldBtn.addEventListener('click', () => {
        const collapsed = mediaGroup.classList.toggle('is-collapsed');
        foldBtn.setAttribute('aria-expanded', String(!collapsed));
        const label = foldBtn.querySelector('.pt-fold-label');
        if (label) label.textContent = collapsed ? '展开更多影像工具' : '收起影像工具';
        syncToolGroupLayout();
      });
    }
    if (!input || input.dataset.bound) return;
    input.dataset.bound = '1';
    function applyFilter() {
      const q = String(input.value || '').trim().toLowerCase();
      if (clearBtn) clearBtn.classList.toggle('hidden', !q);
      if (foldBtn) foldBtn.classList.toggle('hidden', !!q);
      if (mediaGroup) mediaGroup.classList.toggle('is-search-open', !!q);
      let total = 0;
      $all('.pt-card, .pt-feature-card', grid).forEach(card => {
        const adminBlocked = card.dataset.adminOnly === '1' && !zeroCommentAdminAllowed();
        const hit = !adminBlocked && (!q || (card.dataset.search || '').toLowerCase().includes(q));
        card.classList.toggle('hidden', !hit);
        if (hit) total++;
      });
      syncToolGroupLayout();
      const featureGrid = $('.pt-feature-grid', grid);
      if (featureGrid) featureGrid.classList.toggle('hidden', $all('.pt-feature-card:not(.hidden)', featureGrid).length === 0);
      $all('.pt-group', grid).forEach(group => {
        const visible = $all('.pt-card:not(.hidden)', group).length;
        group.classList.toggle('hidden', visible === 0);
      });
      if (empty) empty.classList.toggle('hidden', total > 0);
    }
    searchFilterFn = applyFilter;
    input.addEventListener('input', applyFilter);
    if (clearBtn) clearBtn.addEventListener('click', () => { input.value = ''; applyFilter(); input.focus(); });
  }

  function refreshZeroCommentAdminEntries() {
    const allowed = zeroCommentAdminAllowed();
    document.body.classList.toggle('zero-admin-mode', allowed);
    const grid = document.getElementById('pt-wave1-grid');
    if (grid) {
      $all('[data-admin-only]', grid).forEach(el => {
        el.classList.toggle('hidden', !allowed);
        el.style.display = allowed ? '' : 'none';
        el.setAttribute('aria-hidden', allowed ? 'false' : 'true');
      });
    }
    if (!allowed && currentModalKey && ADMIN_ONLY_TOOL_KEYS.includes(currentModalKey)) closeModal();
    syncToolGroupLayout();
    buildRecentRegistry();
    renderRecentTools();
    if (searchFilterFn) searchFilterFn();
  }

  window.PureTools = {
    open: openModal,
    close: closeModal,
    closeLight: () => { releaseWakeLock(); document.body.classList.remove('pt-light-open'); if (lightOverlay) lightOverlay.remove(); lightOverlay = null; }
  };
  window.openPureTool = openModal;
  window.openLocalImagePreview = openLocalImagePreview;
  window.renderRecentTools = renderRecentTools;
  window.refreshZeroCommentAdminEntries = refreshZeroCommentAdminEntries;

  function boot() { bindToolbox(); refreshZeroCommentAdminEntries(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
  window.addEventListener('load', bindToolbox);
})();
