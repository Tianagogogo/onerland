/* ================= 📣 应援宝典：Supabase 云端应援词库 + 1～5 星难度评价 + 长图 / PDF 导出 =================
   规范：
   1) 曲目只以 Supabase fan_chants 为权威数据源（匿名 SELECT）；读取失败会明确报错，本机草稿仅作待同步副本；
   2) 管理员增删改必须调用 Supabase 管理员校验 RPC；失败直接提示原因，绝不静默写入本机伪装成功；
   3) 本机历史草稿可在管理员解锁后一键上传云端；
   4) 应援词正文用 [..] / 【..】 标记，渲染、长图、PDF 统一高亮；
   5) 1～5 星难度评价本机记录 + vote_chant_star RPC 全站聚合，再次点击同一星级即取消；
   6) 长图走纯 Canvas 2D，逻辑宽 750px，按 iOS Safari 4096px 单边 / 1200 万像素红线自适配倍率，超长歌词自动分页出多张 PNG；
   7) PDF 走原生 window.print() + 专用打印排版，无第三方库。 */

const CHANT_TABLE = 'fan_chants';
const CHANT_LIST_CACHE_KEY = 'chant:list:v2';
const CHANT_OFFLINE_KEY = 'onerland_chant_offline_v1';

function chantOfflineRead() {
  try {
    const parsed = JSON.parse(localStorage.getItem(CHANT_OFFLINE_KEY) || 'null');
    return parsed && Array.isArray(parsed.rows) ? parsed : null;
  } catch (e) { return null; }
}

function chantOfflineHint() {
  const el = document.getElementById('chant-offline-hint');
  const data = chantOfflineRead();
  if (el) el.textContent = data && data.savedAt
    ? `已离线缓存 ${data.rows.length} 首 · ${new Date(data.savedAt).toLocaleString()}`
    : '用于场馆断网时应急读取';
}

function saveChantsForOffline() {
  const rows = chantRemoteSongs.length ? chantRemoteSongs : getChantSongs();
  if (!rows.length) {
    if (typeof toastError === 'function') toastError('当前没有可缓存的应援词');
    return;
  }
  try {
    localStorage.setItem(CHANT_OFFLINE_KEY, JSON.stringify({ savedAt: Date.now(), rows }));
    chantOfflineHint();
    if (typeof showToast === 'function') showToast(`⚡ 已离线保存 ${rows.length} 首应援词`);
  } catch (e) {
    if (typeof toastError === 'function') toastError('本机存储空间不足，离线保存失败');
  }
}
window.saveChantsForOffline = saveChantsForOffline;
const CHANT_LOCAL_KEY = 'onerland_fan_chants_v1';
const CHANT_ALBUM_TAG_KEY = 'onerland_chant_album_tags_v1';
const CHANT_ALBUM_UNIVERSE_GUIDE = '宇宙蹦迪指南';
const CHANT_ALBUM_UNIVERSE_PARTY_LEGACY = '宇宙蹦迪派对';
const CHANT_ALBUM_SWEET_PUNCH = 'Sweet Punch';
const CHANT_ALBUM_LEGACY_JIJIN = '极尽声色';
const CHANT_ALBUM_TAG_PRESETS = [CHANT_ALBUM_UNIVERSE_GUIDE, CHANT_ALBUM_SWEET_PUNCH, '过敏', '舞会', '恶浪', '镜象马戏团', 'ONER', '单曲 / 舞台'];

function normalizeChantAlbumLabel(value) {
  const tag = String(value == null ? '' : value).replace(/\s+/g, ' ').trim();
  if (tag === CHANT_ALBUM_UNIVERSE_PARTY_LEGACY) return CHANT_ALBUM_UNIVERSE_GUIDE;
  if (tag === CHANT_ALBUM_LEGACY_JIJIN) return CHANT_ALBUM_SWEET_PUNCH;
  return tag;
}

// Sweet Punch 歌名全站统一为「中文+英文」连写（与演出歌单库 / 歌词快照同名），不再混用「木瓜(Papaya)」括注
const SWEET_PUNCH_TITLE_ALIASES = {
  '木瓜papaya': '木瓜Papaya',
  '木瓜(papaya)': '木瓜Papaya',
  '木瓜': '木瓜Papaya',
  '芭乐guava': '芭乐Guava',
  '芭乐(guava)': '芭乐Guava',
  '芭乐': '芭乐Guava',
  '黑刺d200': '黑刺D200',
  '黑刺d200(durian)': '黑刺D200',
  '黑刺': '黑刺D200',
  '冰椰coconut': '冰椰Coconut',
  '冰椰(coconut)': '冰椰Coconut',
  '冰椰': '冰椰Coconut',
  '禁果forbidden': '禁果Forbidden',
  '禁果(forbidden)': '禁果Forbidden',
  '禁果': '禁果Forbidden',
  '红hawthorn': '红Hawthorn',
  '红(hawthorn)': '红Hawthorn',
  '月光之泪grape': '月光之泪Grape',
  '月光之泪(grape)': '月光之泪Grape',
  '月光之泪': '月光之泪Grape'
};
function normalizeSweetPunchTitle(value) {
  const raw = String(value == null ? '' : value).trim();
  if (!raw) return '';
  const key = raw.toLowerCase().replace(/\s+/g, '').replace(/（/g, '(').replace(/）/g, ')');
  return SWEET_PUNCH_TITLE_ALIASES[key] || raw;
}
window.normalizeSweetPunchTitle = normalizeSweetPunchTitle;

function chantAlbumMatches(value, target) {
  const album = normalizeChantAlbumLabel(value);
  const filter = normalizeChantAlbumLabel(target);
  return Boolean(album && filter && album === filter);
}
const CHANT_RATING_KEY = 'onerland_chant_ratings';
const CHANT_VOTER_HASH_KEY = 'onerland_fanchant_voter_hash_v1';
const CHANT_CATEGORIES = ['ONER团歌', '岳岳', '木子洋', '灵超'];
const DEFAULT_CHANT_VERSION = '教学版';

// 1～5 星应援难度评价
const CHANT_STAR_LEVELS = [
  { stars: 1, label: '★ 1星', desc: '超好跟喊' },
  { stars: 2, label: '★★ 2星', desc: '轻松上手' },
  { stars: 3, label: '★★★ 3星', desc: '中等节奏' },
  { stars: 4, label: '★★★★ 4星', desc: '高能密集' },
  { stars: 5, label: '★★★★★ 5星', desc: '地狱级手速/口速' }
];

// ===== 应援色：直接复用 config.js 的 ARTIST_COLORS，网页 / Canvas / PDF 三端共用 =====
const CHANT_COLOR_TOKENS = (function () {
  const c = (typeof ARTIST_COLORS !== 'undefined' && ARTIST_COLORS) || {};
  const groupBg = String((c['ONER'] && c['ONER'].bg) || 'linear-gradient(135deg, #DD0514 0%, #8D0D0E 100%)');
  const hexes = groupBg.match(/#[0-9a-f]{6}/gi) || [];
  return {
    group: (c['ONER'] && c['ONER'].hex) || '#DD0514',
    groupGradient: [hexes[0] || '#DD0514', hexes[1] || hexes[0] || '#8D0D0E'],
    yueyue: (c['岳岳'] && c['岳岳'].hex) || '#9C73EF',
    muziyang: (c['木子洋'] && c['木子洋'].hex) || '#F90092',
    lingchao: (c['灵超'] && c['灵超'].hex) || '#32B5E1',
    members: {
      member_yueyue: ['岳岳', 'PINKRAY', '岳明辉'],
      member_muziyang: ['木子洋', 'KWIN', '李振洋'],
      member_lingchao: ['灵超鹅', '灵超', 'DIDI', 'D-I-D-I', 'didi', '李英超']
    }
  };
})();

(function applyChantColorVars() {
  if (typeof document === 'undefined' || !document.documentElement) return;
  const root = document.documentElement;
  root.style.setProperty('--chant-group-color', CHANT_COLOR_TOKENS.group);
  root.style.setProperty('--chant-yueyue-color', CHANT_COLOR_TOKENS.yueyue);
  root.style.setProperty('--chant-muziyang-color', CHANT_COLOR_TOKENS.muziyang);
  root.style.setProperty('--chant-lingchao-color', CHANT_COLOR_TOKENS.lingchao);
})();

const CHANT_MEMBER_ALIASES = (function () {
  const list = [];
  Object.keys(CHANT_COLOR_TOKENS.members).forEach(type => {
    CHANT_COLOR_TOKENS.members[type].forEach(alias => list.push({ alias, type }));
  });
  return list.sort((a, b) => b.alias.length - a.alias.length);
})();

function chantMemberTypeFor(alias) {
  const key = String(alias || '').toLowerCase();
  const hit = CHANT_MEMBER_ALIASES.find(item => item.alias.toLowerCase() === key);
  return hit ? hit.type : '';
}

// 粉丝群体标注（万能人）：只作为行首前缀标签，绝不从正文里模糊匹配
const CHANT_FANDOM_NAMES = ['万能人', '万能人们'];

// 拆解演唱者标注（支持 木子洋/灵超、岳岳/木子洋/灵超 及 、 & + 分隔）
function chantSplitSingerNames(label) {
  const raw = String(label || '').trim();
  if (!raw) return [];
  return raw.split(/\s*[/／、&＋+]\s*/).map(part => {
    const name = part.replace(/^ONER\s*[·・\-]?\s*/i, '').trim() || part.trim();
    let type;
    if (/^(合|全员|ONER)$/i.test(name)) type = 'group';
    else if (CHANT_FANDOM_NAMES.includes(name)) type = 'fandom';
    else type = chantMemberTypeFor(name) || 'group';
    return { name, type };
  }).filter(p => p.name);
}

// 识别行首的演唱者段落标识：岳岳: / ONER 岳岳: / 木子洋: / 灵超鹅: / 合: / 灵超/万能人:
// 严格只在「行首 → 第一个冒号」的前缀内匹配，前缀长度 ≤ 12，且只允许合法角色名与分隔符
function chantExtractSingerHeader(raw) {
  const text = String(raw == null ? '' : raw).replace(/^[\s\u3000\u00a0]+/, '');
  if (!text) return null;
  const one = '(?:ONER\\s*[·・\\-]?\\s*)?(?:岳明辉|岳岳|PINKRAY|木子洋|KWIN|李振洋|灵超鹅|灵超|D-I-D-I|DIDI|李英超|万能人|合|全员|ONER)';
  const re = new RegExp(`^(${one}(?:\\s*[/／、&＋+]\\s*${one})*)\\s*[:：]`, 'i');
  const m = re.exec(text);
  if (!m) return null;
  const label = m[1].replace(/\s+/g, ' ').trim();
  if (!label || label.length > 12) return null;
  const parts = chantSplitSingerNames(label);
  if (!parts.length || parts.length > 4) return null;
  let type = parts.length > 1 ? 'multi' : 'group';
  if (parts.length === 1 && !/^(合|全员|ONER)$/i.test(parts[0].name)) {
    type = parts[0].type || 'group';
  }
  return { label, type, parts, rest: text.slice(m[0].length).replace(/^[\s\u3000\u00a0]+/, '') };
}

// 把一段文字按成员人名拆成带 type 的片段（人名优先于团红）
function chantExpandSegment(text, chant) {
  const src = String(text == null ? '' : text);
  if (!src) return [];
  const pattern = CHANT_MEMBER_ALIASES.map(item => {
    const escaped = item.alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return /^[A-Za-z0-9\-]+$/.test(item.alias) ? `(?<![A-Za-z0-9])${escaped}(?![A-Za-z0-9])` : escaped;
  }).join('|');
  const re = new RegExp(pattern, 'gi');
  const out = [];
  let last = 0;
  let m;
  while ((m = re.exec(src))) {
    if (m.index > last) out.push({ text: src.slice(last, m.index), chant: !!chant, type: chant ? 'chant' : 'normal' });
    out.push({ text: m[0], chant: !!chant, type: chantMemberTypeFor(m[0]) || (chant ? 'chant' : 'normal') });
    last = m.index + m[0].length;
  }
  if (last < src.length) out.push({ text: src.slice(last), chant: !!chant, type: chant ? 'chant' : 'normal' });
  return out.filter(seg => seg.text);
}

let chantRatingStats = {};
let chantRatingStatsPromise = null;

const chantState = {
  filter: 'all',
  albumFilter: 'all',
  searchQuery: '',
  selected: new Set(),
  adminSelected: new Set(),
  batchOpen: false,
  visibleIds: [],
  activeId: '',
  activeVideoIndex: 0,
  editorId: null,
  loading: false,
  error: '',
  page: 1
};

const CHANT_PAGE_SIZE = 100;

let chantRemoteSongs = [];
let chantLoadedFromRemote = false;
let chantLoadPromise = null;
let chantImportDrafts = [];

function chantIsAdmin() {
  return typeof canEditContent === 'function'
    ? canEditContent()
    : (typeof AppState !== 'undefined' && Boolean(AppState.isAdmin || AppState.isAdminPasswordVerified));
}

// 判断一行去掉应援标记后是否仍有普通歌词；只有没有普通歌词时才整行套应援框
function chantHasPlainLyricText(segments) {
  return (segments || []).some(seg => !seg.chant
    && String(seg.text || '').replace(/[\s!！?？、,，.。~～…·・\-—_]+/g, ''));
}

function chantIsWholeLineChant(segments) {
  return (segments || []).some(seg => seg.chant) && !chantHasPlainLyricText(segments);
}

// ===== 正文解析：[..] / 【..】 / **..** 为粉丝应援词 =====
// 空白行判定：空格、全角空格、零宽字符、&nbsp; 等一律视为空行，不渲染占位
function chantLineIsBlank(value) {
  return !String(value == null ? '' : value)
    .replace(/&nbsp;/gi, '')
    .replace(/[\s\u3000\u00a0\u200b-\u200d\ufeff]/g, '')
    .trim();
}

function parseChantContent(text) {
  const rawLines = String(text == null ? '' : text).split(/\r?\n/);
  const lines = [];
  rawLines.forEach(raw => {
    const rawLine = String(raw || '').replace(/&nbsp;/gi, ' ').replace(/[\u200b-\u200d\ufeff]/g, '').trim();
    if (chantLineIsBlank(rawLine)) return;
    const singer = chantExtractSingerHeader(rawLine);
    let lineText = singer ? singer.rest.trim() : rawLine;
    const prefix = lineText.match(/^(?:[\[【]\s*(?:应援|喊|口号|跟唱)\s*[\]】]\s*|(?:应援|喊|口号|跟唱)\s*[:：]\s*)/i);
    if (prefix) lineText = lineText.slice(prefix[0].length).trim();
    const segments = [];
    const re = /\[([^\]]+)\]|【([^】]+)】|\*\*([^*]+)\*\*/g;
    let last = 0;
    let m;
    while ((m = re.exec(lineText))) {
      if (m.index > last) {
        const plain = lineText.slice(last, m.index);
        if (plain) segments.push(...chantExpandSegment(plain, !!prefix));
      }
      const rawMarked = m[1] || m[2] || m[3] || '';
      const marked = rawMarked.replace(/^\*\*|\*\*$/g, '');
      // 保留【】/[] 符号，仅去掉 ** 加粗标记
      const markedText = m[1] ? `[${marked}]` : (m[2] ? `【${marked}】` : marked);
      if (marked) segments.push(...chantExpandSegment(markedText, true));
      last = m.index + m[0].length;
    }
    if (last < lineText.length) {
      const tail = lineText.slice(last);
      if (tail) segments.push(...chantExpandSegment(tail, !!prefix));
    }
    if (!segments.length && lineText) segments.push({ text: lineText, chant: !!prefix, type: prefix ? 'chant' : 'normal' });
    let plainText = '';
    let opened = false;
    segments.forEach(seg => {
      if (seg.chant && !opened) { plainText += '【'; opened = true; }
      if (!seg.chant && opened) { plainText += '】'; opened = false; }
      plainText += seg.text;
    });
    if (opened) plainText += '】';
    lines.push({
      segments,
      chant: chantIsWholeLineChant(segments),
      text: plainText,
      singer: singer ? singer.label : '',
      singerType: singer ? singer.type : '',
      singerParts: singer && singer.parts ? singer.parts : []
    });
  });
  return lines;
}

function chantLinePlain(line) {
  if (!line) return '';
  if (typeof line === 'string') return line;
  if (Array.isArray(line.segments)) return line.segments.map(s => s.text).join('');
  return String(line.text || '');
}

function normalizeChantLine(line) {
  const singer = line && line.singer ? String(line.singer) : '';
  const singerType = line && line.singerType ? String(line.singerType) : '';
  const singerParts = (line && Array.isArray(line.singerParts) && line.singerParts.length
    ? line.singerParts
    : chantSplitSingerNames(singer)).map(p => ({ name: String(p && p.name || '').trim(), type: String(p && p.type || '') })).filter(p => p.name);
  if (line && Array.isArray(line.segments)) {
    const segments = [];
    line.segments.forEach(seg => {
      const txt = String(seg && seg.text || '');
      if (!txt) return;
      const chant = !!(seg && seg.chant);
      const type = String(seg && seg.type || '');
      if (/^member_(yueyue|muziyang|lingchao)$/.test(type)) segments.push({ text: txt, chant, type });
      else if (type === 'normal' || type === 'chant') segments.push({ text: txt, chant, type });
      else segments.push(...chantExpandSegment(txt, chant));
    });
    if (!segments.length) segments.push({ text: '', chant: false, type: 'normal' });
    return { segments, chant: chantIsWholeLineChant(segments), text: chantLinePlain({ segments }), singer, singerType, singerParts };
  }
  const plain = chantLinePlain(line);
  const forced = !!(line && line.chant);
  const segments = plain ? chantExpandSegment(plain, forced) : [{ text: '', chant: forced, type: forced ? 'chant' : 'normal' }];
  return { segments, chant: forced, text: plain, singer, singerType, singerParts };
}

function normalizeChantRecord(row) {
  const r = row || {};
  const id = String(r.id || '').trim();
  const content = String(r.content != null ? r.content : (r.body || '')).trim();
  const lines = Array.isArray(r.lines) && r.lines.length
    ? r.lines.map(normalizeChantLine).filter(line => line.singer || (line.segments || []).some(seg => !chantLineIsBlank(seg && seg.text)))
    : parseChantContent(content);
  const category = CHANT_CATEGORIES.includes(String(r.category || '').trim()) ? String(r.category).trim() : 'ONER团歌';
  return {
    id,
    title: normalizeSweetPunchTitle(r.title),
    category,
    album: normalizeChantAlbumLabel(r.album || r.note || ''),
    video: String(r.video_url || r.official_video_url || r.officialVideoUrl || r.video || '').trim(),
    audio: String(r.audio_url || r.audio || '').trim(),
    audio_url: String(r.audio_url || r.audio || '').trim(),
    submitter_nickname: String(r.submitter_nickname || '').trim(),
    content,
    lines
  };
}

// ===== 专辑 Tag：预设 + 管理员新建 + 曲库已有专辑动态合并 =====
function readChantAlbumTagStore() {
  try {
    const raw = localStorage.getItem(CHANT_ALBUM_TAG_KEY);
    const data = raw ? JSON.parse(raw) : [];
    return Array.isArray(data) ? data.map(t => normalizeChantAlbumLabel(t)).filter(Boolean) : [];
  } catch (e) {
    return [];
  }
}

function writeChantAlbumTagStore(tags) {
  try {
    const normalized = tags.map(t => normalizeChantAlbumLabel(t)).filter(Boolean);
    localStorage.setItem(CHANT_ALBUM_TAG_KEY, JSON.stringify(Array.from(new Set(normalized))));
    return true;
  } catch (e) {
    return false;
  }
}

function getAvailableAlbumTags() {
  const out = [];
  const seen = new Set();
  const add = value => {
    const tag = normalizeChantAlbumLabel(value).slice(0, 80);
    if (!tag || seen.has(tag)) return;
    seen.add(tag);
    out.push(tag);
  };
  CHANT_ALBUM_TAG_PRESETS.forEach(add);
  readChantAlbumTagStore().forEach(add);
  try {
    getChantSongs().forEach(song => add(song.album));
  } catch (e) { /* 曲库尚未加载时仅展示预设 */ }
  return out;
}

function saveChantAlbumTag(tag) {
  const value = normalizeChantAlbumLabel(tag).slice(0, 80);
  if (!value) return '';
  const tags = readChantAlbumTagStore();
  if (!tags.includes(value)) tags.push(value);
  writeChantAlbumTagStore(tags);
  return value;
}

function getChantAlbumFilterTags(songs) {
  const out = [];
  const seen = new Set();
  (Array.isArray(songs) ? songs : []).forEach(song => {
    const tag = normalizeChantAlbumLabel(song && song.album);
    if (tag && !seen.has(tag)) { seen.add(tag); out.push(tag); }
  });
  return out;
}

// ===== 本机降级存储：created / overrides / deleted =====
function readChantLocalStore() {
  try {
    const raw = localStorage.getItem(CHANT_LOCAL_KEY);
    const data = raw ? JSON.parse(raw) : null;
    if (!data || typeof data !== 'object') return { created: [], overrides: {}, deleted: [] };
    return {
      created: Array.isArray(data.created) ? data.created : [],
      overrides: data.overrides && typeof data.overrides === 'object' ? data.overrides : {},
      deleted: Array.isArray(data.deleted) ? data.deleted.map(String) : []
    };
  } catch (e) {
    return { created: [], overrides: {}, deleted: [] };
  }
}

function writeChantLocalStore(store) {
  try {
    localStorage.setItem(CHANT_LOCAL_KEY, JSON.stringify({
      created: store.created || [],
      overrides: store.overrides || {},
      deleted: store.deleted || []
    }));
    return true;
  } catch (e) {
    return false;
  }
}

function applyChantOverlay(baseList) {
  const store = readChantLocalStore();
  const deleted = new Set(store.deleted);
  const list = (Array.isArray(baseList) ? baseList : [])
    .filter(item => item && item.id && !deleted.has(item.id))
    .map(item => {
      const override = store.overrides[item.id];
      if (!override) return item;
      const merged = { ...item, ...override };
      // 旧版本地覆盖可能只存了标题/正文；视频与音频字段不能把云端有效值覆盖成空。
      if (!merged.video_url && item.video_url) merged.video_url = item.video_url;
      if (!merged.official_video_url && item.official_video_url) merged.official_video_url = item.official_video_url;
      if (!merged.audio_url && item.audio_url) merged.audio_url = item.audio_url;
      return normalizeChantRecord(merged);
    });
  store.created.forEach(row => {
    const song = normalizeChantRecord(row);
    if (!song.id || deleted.has(song.id)) return;
    const idx = list.findIndex(x => x.id === song.id);
    if (idx >= 0) list[idx] = song;
    else list.push(song);
  });
  return list
    .map(normalizeChantRecord)
    .filter(s => s.id && s.title);
}

function getChantSongs() {
  return applyChantOverlay(chantRemoteSongs);
}

function getChantSong(id) {
  const key = String(id || '');
  return getChantSongs().find(s => s.id === key) || null;
}

// ===== 云端读取（匿名 SELECT）=====
function chantRestHeaders() {
  if (typeof SB_HEADERS !== 'undefined') return SB_HEADERS;
  if (typeof OnerSupabaseConfig !== 'undefined') return OnerSupabaseConfig.getHeaders();
  return {};
}

function chantRemoteErrorText(status, raw, code) {
  let info = null;
  try { info = raw ? JSON.parse(raw) : null; } catch (e) { info = null; }
  const msg = String((info && (info.message || info.details || info.hint || info.error)) || raw || '').trim();
  const errCode = String(code || (info && (info.code || info.error_code)) || '');
  let hint = '';
  if (status === 404 || errCode === '42P01' || errCode === 'PGRST205') {
    hint = '（fan_chants 表不存在，请先在 Supabase SQL Editor 执行 supabase/fan_chants.sql）';
  } else if (errCode === 'PGRST202') {
    hint = '（云端 RPC 未部署，请先在 Supabase SQL Editor 执行 supabase/fan_chants.sql）';
  } else if (status === 401 || status === 403 || errCode === '28000' || errCode === '42501') {
    hint = '（管理员口令校验失败或权限不足）';
  } else if (status >= 500) {
    hint = '（Supabase 服务端异常，请稍后重试）';
  }
  return `HTTP ${status}${errCode ? ` / ${errCode}` : ''}${msg ? `：${msg}` : ''}${hint}`;
}

async function fetchChantRemoteSongs() {
  if (typeof SUPABASE_URL === 'undefined' || !SUPABASE_URL) return { ok: false, rows: [], error: '未配置 SUPABASE_URL' };
  if (typeof fetch !== 'function') return { ok: false, rows: [], error: '当前浏览器不支持网络请求' };
  const baseFields = 'id,title,category,album,video_url,content,created_at,submitter_nickname';
  const fields = `${baseFields},audio_url`;
  const order = 'order=created_at.asc';
  const urlWithFields = `${SUPABASE_URL}/rest/v1/${CHANT_TABLE}?select=${fields}&${order}`;
  const urlBaseFields = `${SUPABASE_URL}/rest/v1/${CHANT_TABLE}?select=${baseFields}&${order}`;
  let lastError = '';
  // 云端偶发慢请求/抖动时自动重试一次，避免管理员一进来就被降级成只读静态备份
  for (let attempt = 0; attempt < 2; attempt++) {
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), 8000) : null;
    try {
      const fetchOnce = async url => fetch(url, {
        headers: chantRestHeaders(),
        cache: 'no-store',
        signal: controller ? controller.signal : undefined
      });
      let res = await fetchOnce(urlWithFields);
      let raw = '';
      if (!res.ok) {
        raw = await res.text().catch(() => '');
        // 兼容尚未执行 audio_url 迁移的旧库：不因缺列导致整个应援词库读取失败
        if (/audio_url/i.test(raw) && /(does not exist|schema cache|column)/i.test(raw)) {
          res = await fetchOnce(urlBaseFields);
          raw = res.ok ? '' : await res.text().catch(() => '');
        }
      }
      if (res.ok) {
        const rows = await res.json();
        return { ok: true, rows: Array.isArray(rows) ? rows : [] };
      }
      lastError = chantRemoteErrorText(res.status, raw);
      // 4xx（限流/超时除外）重试也没用，直接返回
      if (res.status >= 400 && res.status < 500 && res.status !== 408 && res.status !== 429) break;
    } catch (e) {
      const reason = e && e.name === 'AbortError' ? '请求超时（8 秒）' : (e && e.message) || '网络异常';
      lastError = `无法访问 Supabase：${reason}`;
    } finally {
      if (timer) clearTimeout(timer);
    }
    if (attempt === 0) await new Promise(resolve => setTimeout(resolve, 260));
  }
  return { ok: false, rows: [], error: lastError || '云端应援词库读取失败' };
}

/** 读取仓库内的应援词静态快照（assets/chants_fallback.json，由每日同步脚本生成，只读） */
async function chantStaticSnapshotRead() {
  if (typeof fetch !== 'function') return null;
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), 4000) : null;
  try {
    const res = await fetch('assets/chants_fallback.json', {
      cache: 'force-cache',
      signal: controller ? controller.signal : undefined
    });
    if (timer) clearTimeout(timer);
    if (!res.ok) return null;
    const rows = await res.json();
    if (!Array.isArray(rows) || !rows.length) return null;
    return rows;
  } catch (e) {
    if (timer) clearTimeout(timer);
    return null;
  }
}

// 云端读取成功后，用静态快照补齐云端缺失的记录（例如 402 期间待写入的应援词），绝不覆盖云端已有行
function mergeChantSnapshotExtras(baseRows, snapshotRows) {
  const list = Array.isArray(baseRows) ? baseRows.slice() : [];
  if (!Array.isArray(snapshotRows) || !snapshotRows.length) return list;
  const have = new Set(list.map(row => String(row && row.id || '')));
  snapshotRows.forEach(row => {
    const id = String(row && row.id || '');
    if (id && !have.has(id)) { have.add(id); list.push(row); }
  });
  return list;
}

async function loadChantSongs(force) {
  force = Boolean(force);
  if (chantLoadPromise && !force) return chantLoadPromise;
  if (force) publicDataCacheClear(CHANT_LIST_CACHE_KEY);
  const cachedRows = !force ? publicDataCacheRead(CHANT_LIST_CACHE_KEY) : null;
  if (Array.isArray(cachedRows)) {
    chantLoadedFromRemote = true;
    chantRemoteSongs = cachedRows.map(normalizeChantRecord);
    chantState.loading = false;
    chantState.error = '';
    renderChantPage();
    loadChantRatingStats(true);
    chantStaticSnapshotRead().then(snapshot => {
      if (!snapshot || !snapshot.length) return;
      const merged = mergeChantSnapshotExtras(cachedRows, snapshot);
      if (merged.length > chantRemoteSongs.length) { chantRemoteSongs = merged.map(normalizeChantRecord); renderChantPage(); }
    }).catch(() => {});
    return getChantSongs();
  }
  chantState.loading = true;
  chantState.error = '';
  renderChantPage();
  chantLoadPromise = (async () => {
    const remote = await fetchChantRemoteSongs();
    chantLoadedFromRemote = !!remote.ok;
    let mergedRows = remote.ok ? remote.rows : [];
    if (remote.ok) {
      const snapshot = await chantStaticSnapshotRead();
      mergedRows = mergeChantSnapshotExtras(mergedRows, snapshot);
      publicDataCacheWrite(CHANT_LIST_CACHE_KEY, mergedRows);
    }
    chantRemoteSongs = mergedRows.map(normalizeChantRecord);
    chantState.loading = false;
    if (!remote.ok) {
      const offline = chantOfflineRead();
      if (offline && offline.rows.length) {
        chantRemoteSongs = offline.rows.map(normalizeChantRecord);
        chantState.error = `云端应援词库读取失败，已自动切换到本机离线副本（${offline.rows.length} 首 · ${new Date(offline.savedAt).toLocaleString()}）。`;
      } else {
        const snapshot = await chantStaticSnapshotRead();
        if (snapshot && snapshot.length) {
          chantRemoteSongs = snapshot.map(normalizeChantRecord);
          chantLoadedFromRemote = false;
          chantState.error = `云端应援词库暂时不可用，当前显示「静态备份」（${snapshot.length} 首，只读，新增与修改暂不可用）。`;
        } else {
          chantState.error = `云端应援词库读取失败：${remote.error || '未知错误'}。当前只显示本机草稿，其他设备与访客看不到云端数据。`;
        }
      }
      if (chantState.error && chantIsAdmin() && typeof toastError === 'function') toastError(chantState.error, 5200);
    }
    renderChantPage();
    loadChantRatingStats(true);
    chantOfflineHint();
    return getChantSongs();
  })();
  return chantLoadPromise;
}

// ===== 管理员写入：统一走同源 /api/admin-rpc，凭据由服务端注入 =====
async function chantRpc(fnName, params) {
  if (typeof SUPABASE_URL === 'undefined' || !SUPABASE_URL) throw new Error('未配置 SUPABASE_URL');
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fnName}`, {
    method: 'POST',
    headers: { ...chantRestHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify(params || {})
  });
  const raw = await res.text().catch(() => '');
  if (!res.ok) {
    const err = new Error(chantRemoteErrorText(res.status, raw));
    err.status = res.status;
    let info = null;
    try { info = raw ? JSON.parse(raw) : null; } catch (e) { info = null; }
    err.code = String((info && (info.code || info.error_code)) || '');
    err.detail = String((info && (info.message || info.details || info.hint || info.error)) || raw || '');
    throw err;
  }
  if (!raw) return null;
  try { return JSON.parse(raw); } catch (e) { return raw; }
}

function chantIsUuid(value) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(value || ''));
}

function chantLocalDraftCount() {
  const store = readChantLocalStore();
  return store.created.length + Object.keys(store.overrides).length;
}

async function chantAdminWrite(action, id, payload) {
  if (typeof adminProxyHasAuth === 'function' && !adminProxyHasAuth()) {
    return { ok: false, error: '管理员登录态已失效，请重新输入管理员密码解锁后再试' };
  }
  if (typeof adminProxyRpc !== 'function') {
    return { ok: false, error: '管理员代理通道未加载，请刷新页面后重试' };
  }

  const p = payload || {};
  const audioUrl = String(p.audio_url || '').trim();
  const common = {
    p_title: String(p.title || ''),
    p_category: String(p.category || ''),
    p_content: String(p.content || ''),
    p_album: String(p.album || '') || null,
    p_video_url: String(p.video_url || '') || null,
    p_audio_url: audioUrl || null
  };
  const hasSubmitter = Object.prototype.hasOwnProperty.call(p, 'submitter_nickname');
  if (hasSubmitter) {
    common.p_submitter_nickname = String(p.submitter_nickname || '').trim() || null;
  }

  try {
    let data = null;
    if (action === 'createChant') {
      data = await adminProxyRpc('admin_create_fan_chant', common);
    } else if (action === 'updateChant') {
      if (!chantIsUuid(id)) throw new Error('这是本机草稿 ID，请用「一键同步上传」创建云端记录后再编辑');
      const updateParams = { ...common, p_id: id };
      if (hasSubmitter) updateParams.p_update_submitter = true;
      data = await adminProxyRpc('admin_update_fan_chant', updateParams);
    } else if (action === 'deleteChant') {
      if (!chantIsUuid(id)) throw new Error('这是本机草稿 ID，请直接删除本机草稿');
      data = await adminProxyRpc('admin_delete_fan_chant', { p_id: id });
    } else {
      throw new Error(`未知的应援词操作：${action}`);
    }
    return { ok: true, data: data || null };
  } catch (e) {
    return { ok: false, error: e && e.message ? e.message : '云端写入失败' };
  }
}

function chantReadReliableRemoteSubmitter(id) {
  if (!chantIsUuid(id)) return { ok: false, reason: '缺少云端记录 ID，无法确认云端原署名' };
  if (!chantLoadedFromRemote) {
    if (chantState && chantState.error) {
      return { ok: false, reason: '云端应援词读取失败，无法确认云端原署名' };
    }
    if (!Array.isArray(chantRemoteSongs) || !chantRemoteSongs.length) {
      return { ok: false, reason: '云端应援词缓存不可用，无法确认云端原署名' };
    }
  }
  if (!Array.isArray(chantRemoteSongs) || !chantRemoteSongs.length) {
    return { ok: false, reason: '云端应援词缓存不可用，无法确认云端原署名' };
  }
  const remote = chantRemoteSongs.find(item => String(item && item.id) === String(id));
  if (!remote) {
    return { ok: false, reason: '云端未找到对应应援词，无法确认云端原署名' };
  }
  if (!Object.prototype.hasOwnProperty.call(remote, 'submitter_nickname')) {
    return { ok: false, reason: '云端缓存缺少署名信息，无法确认云端原署名' };
  }
  return { ok: true, value: String(remote.submitter_nickname || '').trim() };
}

// 管理员：把本机历史草稿逐条上传云端，失败项保留并明确提示
async function syncLocalChantsToCloud() {
  if (!chantIsAdmin()) {
    if (typeof toastError === 'function') toastError('请先解锁管理员口令后再同步应援词');
    return;
  }
  const store = readChantLocalStore();
  const created = store.created.slice();
  const overrides = Object.entries(store.overrides || {});
  const total = created.length + overrides.length;
  if (!total) {
    if (typeof toastInfo === 'function') toastInfo('本机没有待上传的应援词草稿');
    return;
  }
  if (typeof adminProxyHasAuth === 'function' && !adminProxyHasAuth()) {
    if (typeof toastError === 'function') toastError('管理员登录态已失效，请重新解锁管理员密码后再同步应援词');
    return;
  }
  if (!await confirmModal(`确认把本机 ${total} 条应援词草稿上传到 Supabase 云端？失败项会保留在本机并显示原因。`, { okText: "上传", danger: false })) return;

  const syncBtn = document.querySelector('.chant-sync-btn');
  const syncLabel = syncBtn ? syncBtn.textContent : '';
  if (syncBtn) { syncBtn.disabled = true; syncBtn.textContent = '☁️ 正在上传…'; }

  let okCount = 0;
  const failures = [];
  const remainingCreated = [];
  const remainingOverrides = {};

  for (const row of created) {
    const song = normalizeChantRecord(row);
    if (!song.title || !song.content) {
      remainingCreated.push(row);
      failures.push(`${song.title || '未命名'}：缺少歌名或正文`);
      continue;
    }
    const remote = await chantAdminWrite('createChant', '', {
      title: song.title,
      category: song.category,
      album: song.album,
      video_url: song.video,
      audio_url: song.audio,
      content: song.content,
      submitter_nickname: song.submitter_nickname
    });
    if (remote.ok) okCount += 1;
    else {
      remainingCreated.push(row);
      failures.push(`${song.title}：${remote.error}`);
    }
  }

  for (const [id, row] of overrides) {
    const song = normalizeChantRecord(row);
    if (!song.title || !song.content) {
      remainingOverrides[id] = row;
      failures.push(`${song.title || id}：缺少歌名或正文`);
      continue;
    }
    const hasLocalSubmitter = Object.prototype.hasOwnProperty.call(row || {}, 'submitter_nickname');
    let syncSubmitter = song.submitter_nickname;
    if (!hasLocalSubmitter) {
      if (chantIsUuid(id)) {
        const reliableRemote = chantReadReliableRemoteSubmitter(id);
        if (!reliableRemote.ok) {
          remainingOverrides[id] = row;
          failures.push(`${song.title || id}：${reliableRemote.reason}，已保留本地草稿，本次未更新云端`);
          continue;
        }
        syncSubmitter = reliableRemote.value;
      } else {
        syncSubmitter = '';
      }
    }
    if (!chantIsUuid(id)) {
      const remote = await chantAdminWrite('createChant', '', {
        title: song.title,
        category: song.category,
        album: song.album,
        video_url: song.video,
        audio_url: song.audio,
        content: song.content,
        submitter_nickname: syncSubmitter
      });
      if (remote.ok) okCount += 1;
      else {
        remainingOverrides[id] = row;
        failures.push(`${song.title}：${remote.error}`);
      }
      continue;
    }
    const remote = await chantAdminWrite('updateChant', id, {
      title: song.title,
      category: song.category,
      album: song.album,
      video_url: song.video,
      audio_url: song.audio,
      content: song.content,
      submitter_nickname: syncSubmitter
    });
    if (remote.ok) okCount += 1;
    else {
      remainingOverrides[id] = row;
      failures.push(`${song.title}：${remote.error}`);
    }
  }

  writeChantLocalStore({ created: remainingCreated, overrides: remainingOverrides, deleted: store.deleted });
  await loadChantSongs(true);
  renderChantPage();

  if (failures.length) {
    if (typeof toastError === 'function') {
      toastError(`已上传 ${okCount} 条，失败 ${failures.length} 条：${failures[0]}`, 7000);
    }
  } else if (typeof showToast === 'function') {
    showToast(`☁️ 已把 ${okCount} 条本机应援词上传到云端`);
  }
  if (syncBtn) { syncBtn.disabled = false; syncBtn.textContent = syncLabel || '☁️ 将本机本地应援词一键同步上传到云端'; }
}

// ===== 1～5 星难度评价（个人本机 + 全站匿名聚合兜底）=====
function getChantRatingMap() {
  try {
    const raw = localStorage.getItem(CHANT_RATING_KEY);
    const data = raw ? JSON.parse(raw) : {};
    return data && typeof data === 'object' ? data : {};
  } catch (e) {
    return {};
  }
}

function saveChantRatingMap(map) {
  try {
    localStorage.setItem(CHANT_RATING_KEY, JSON.stringify(map || {}));
    return true;
  } catch (e) {
    return false;
  }
}

function getChantRating(songId) {
  const map = getChantRatingMap();
  const val = Number(map[String(songId || '')]);
  return val >= 1 && val <= 5 ? val : 0;
}

function setChantRating(songId, stars) {
  const id = String(songId || '');
  const num = Number(stars);
  if (!id || num < 1 || num > 5) return 0;
  const map = getChantRatingMap();
  const next = Number(map[id]) === num ? 0 : num;
  if (next) map[id] = next;
  else delete map[id];
  saveChantRatingMap(map);
  return next;
}

function chantStarText(stars) {
  const n = Math.max(0, Math.min(5, Number(stars) || 0));
  return '★'.repeat(n) + '☆'.repeat(5 - n);
}

function chantStarDesc(stars) {
  const meta = CHANT_STAR_LEVELS.find(d => d.stars === Number(stars));
  return meta ? meta.desc : '';
}

function chantCommunityStats(songId) {
  const item = chantRatingStats[String(songId || '')];
  if (!item || !item.count) return null;
  return { avg: Math.round(item.avg * 10) / 10, count: item.count };
}

function getChantVoterHash() {
  try {
    const saved = String(localStorage.getItem(CHANT_VOTER_HASH_KEY) || '').trim();
    if (/^[a-f0-9]{32,64}$/i.test(saved)) return saved;
    let hash = '';
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      const bytes = new Uint8Array(16);
      crypto.getRandomValues(bytes);
      hash = Array.from(bytes).map(byte => byte.toString(16).padStart(2, '0')).join('');
    } else {
      hash = `${Date.now().toString(16)}${Math.random().toString(16).slice(2)}`.padEnd(32, '0').slice(0, 32);
    }
    localStorage.setItem(CHANT_VOTER_HASH_KEY, hash);
    return hash;
  } catch (e) {
    return `${Date.now().toString(16)}${Math.random().toString(16).slice(2)}`.padEnd(32, '0').slice(0, 32);
  }
}

// 全站匿名聚合：优先读取新表 RPC，旧库未迁移时兼容原 get_chant_star_stats
async function loadChantRatingStats(force) {
  if (chantRatingStatsPromise && !force) return chantRatingStatsPromise;
  if (typeof SUPABASE_URL === 'undefined' || !SUPABASE_URL || typeof fetch !== 'function') return null;
  chantRatingStatsPromise = (async () => {
    try {
      let rows = null;
      try {
        rows = await chantRpc('get_fanchant_rating_stats', {});
      } catch (newError) {
        rows = await chantRpc('get_chant_star_stats', {});
      }
      const next = {};
      (Array.isArray(rows) ? rows : []).forEach(row => {
        const id = String(row && (row.fanchant_id || row.chant_id) || '');
        const avg = Number(row && (row.avg_score != null ? row.avg_score : row.avg_rating));
        const count = Number(row && row.rating_count);
        if (!id || !count || !isFinite(avg)) return;
        next[id] = { avg, count };
      });
      chantRatingStats = next;
      renderChantPage();
      return chantRatingStats;
    } catch (e) {
      // 统计失败不阻断曲库；详情页仍可显示本机个人评分
      return null;
    }
  })();
  return chantRatingStatsPromise;
}

// 打分写入：新表 RPC + 本机匿名 voter_hash；旧库未迁移时回退原访客投票
async function submitChantRatingRemote(songId, stars) {
  if (typeof SUPABASE_URL === 'undefined' || !SUPABASE_URL || typeof fetch !== 'function') return;
  const id = String(songId || '');
  const score = Number(stars);
  if (!id || score < 1 || score > 5) return;
  const voter = getChantVoterHash();
  try {
    const result = await chantRpc('submit_fanchant_rating', {
      p_fanchant_id: id,
      p_voter_hash: voter,
      p_score: score
    });
    const row = Array.isArray(result) ? result[0] : result;
    if (row && Number(row.rating_count) > 0 && isFinite(Number(row.avg_score))) {
      chantRatingStats[id] = { avg: Number(row.avg_score), count: Number(row.rating_count) };
      renderChantPage();
    }
    setTimeout(() => loadChantRatingStats(true), 500);
  } catch (e) {
    const code = String(e && e.code || '');
    const missing = e && (e.status === 404 || code === 'PGRST202' || /function.*not exist|Could not find the function/i.test(String(e.message || '')));
    if (!missing) {
      if (typeof toastError === 'function') toastError(`星级云端同步失败：${e && e.message ? e.message : '未知错误'}`, 5200);
      return;
    }
    // 兼容旧库：新 RPC 尚未部署时继续走原访客评分接口
    try {
      const visitor = typeof getDeviceId === 'function' ? String(getDeviceId() || '') : '';
      await chantRpc('vote_chant_star', {
        p_chant_id: id,
        p_rating: score,
        p_visitor_id: visitor || voter
      });
      setTimeout(() => loadChantRatingStats(true), 400);
    } catch (legacyError) {
      if (typeof toastError === 'function') toastError(`星级云端同步失败：${legacyError && legacyError.message ? legacyError.message : '未知错误'}`, 5200);
    }
  }
}

// ===== 列表 =====
// 有效难度：优先我的评分，其次全站平均（四舍五入）
function chantEffectiveRating(song) {
  const mine = getChantRating(song.id);
  if (mine) return mine;
  const stats = chantCommunityStats(song.id);
  return stats ? Math.round(stats.avg) : 0;
}

function renderChantFilterBar() {
  const box = document.getElementById('chant-difficulty-filter');
  if (!box) return;
  const songs = getChantSongs();
  const options = [
    { key: 'all', label: '全部难度', count: songs.length },
    { key: 'easy', label: '1-2星 轻松', count: songs.filter(s => { const r = chantEffectiveRating(s); return r >= 1 && r <= 2; }).length },
    { key: 'mid', label: '3星 适中', count: songs.filter(s => chantEffectiveRating(s) === 3).length },
    { key: 'hard', label: '4-5星 高难', count: songs.filter(s => chantEffectiveRating(s) >= 4).length }
  ];
  const albumTags = getChantAlbumFilterTags(songs);
  const albumOptions = [{ key: 'all', label: '全部专辑', count: songs.length }].concat(
    albumTags.map(tag => ({ key: tag, label: `💿 ${tag}`, count: songs.filter(s => chantAlbumMatches(s.album, tag)).length }))
  );
  const isAdminView = chantIsAdmin();
  // 访客不展示空分类，避免点进空列表
  if (!isAdminView) {
    const activeDiffOpt = options.find(opt => opt.key === chantState.filter);
    if (activeDiffOpt && activeDiffOpt.count === 0) chantState.filter = 'all';
    const activeAlbumOpt = albumOptions.find(opt => opt.key === chantState.albumFilter);
    if (activeAlbumOpt && activeAlbumOpt.count === 0) chantState.albumFilter = 'all';
  }
  const visibleOptions = isAdminView ? options : options.filter(opt => opt.key === 'all' || opt.count > 0);
  const visibleAlbumOptions = isAdminView ? albumOptions : albumOptions.filter(opt => opt.key === 'all' || opt.count > 0);
  const activeDiff = (visibleOptions.find(opt => opt.key === chantState.filter) || visibleOptions[0] || options[0]).label;
  const activeAlbum = (visibleAlbumOptions.find(opt => opt.key === chantState.albumFilter) || visibleAlbumOptions[0] || albumOptions[0]).label;
  const collapsed = chantState.filterCollapsed !== false;
  box.classList.toggle('is-mobile-collapsed', collapsed);
  box.innerHTML = `
    <button type="button" class="chant-filter-summary" aria-expanded="${collapsed ? 'false' : 'true'}" onclick="toggleChantFilterCollapse()">
      <span class="chant-filter-summary-text">筛选：${travelEsc(activeDiff)} · ${travelEsc(activeAlbum)}</span>
      <span class="chant-filter-summary-toggle">${collapsed ? '展开筛选 ▾' : '收起 ▴'}</span>
    </button>
    <div class="chant-filter-body">
      <div class="chant-filter-group">
        <span class="chant-filter-label">难度</span>
        ${visibleOptions.map(opt => `<button type="button" class="chant-filter-chip ${chantState.filter === opt.key ? 'is-active' : ''}" data-chant-filter="${opt.key}" onclick="setChantFilter('${opt.key}')">${travelEsc(opt.label)}<span class="chant-filter-count">${opt.count}</span></button>`).join('')}
      </div>
      <div class="chant-filter-group chant-album-filter-group">
        <span class="chant-filter-label">专辑</span>
        ${visibleAlbumOptions.map(opt => `<button type="button" class="chant-filter-chip ${chantState.albumFilter === opt.key ? 'is-active' : ''}" data-chant-album="${travelEsc(opt.key)}" onclick="setChantAlbumFilter(this.dataset.chantAlbum)">${travelEsc(opt.label)}<span class="chant-filter-count">${opt.count}</span></button>`).join('')}
      </div>
    </div>
  `;
}

// 手机端：筛选胶囊默认折叠，仅显示当前筛选摘要
function toggleChantFilterCollapse() {
  const box = document.getElementById('chant-difficulty-filter');
  if (!box) return;
  const collapse = !box.classList.contains('is-mobile-collapsed');
  chantState.filterCollapsed = collapse;
  box.classList.toggle('is-mobile-collapsed', collapse);
  const toggle = box.querySelector('.chant-filter-summary-toggle');
  if (toggle) toggle.textContent = collapse ? '展开筛选 ▾' : '收起 ▴';
  const summary = box.querySelector('.chant-filter-summary');
  if (summary) summary.setAttribute('aria-expanded', collapse ? 'false' : 'true');
}
window.toggleChantFilterCollapse = toggleChantFilterCollapse;

function chantAlbumBadgeHtml(album) {
  const tag = normalizeChantAlbumLabel(album);
  return tag ? `<span class="chant-album-badge">💿 ${travelEsc(tag)}</span>` : '';
}

function chantAlbumMetaHtml(song) {
  const album = normalizeChantAlbumLabel(song && song.album);
  const category = String(song && song.category || '').trim();
  if (!album) return category ? `<span>${travelEsc(category)}</span>` : '';
  return chantAlbumBadgeHtml(album)
    + (category && category !== album ? `<span class="chant-meta-sep">·</span><span>${travelEsc(category)}</span>` : '');
}

function chantAlbumMetaText(song) {
  const album = normalizeChantAlbumLabel(song && song.album);
  const category = String(song && song.category || '').trim();
  return album ? `💿 ${album}${category && category !== album ? ` · ${category}` : ''}` : category;
}

function chantSongVersionTabsHtml(song) {
  const entries = chantVideoEntries(song && song.video);
  if (entries.length < 2 || !song || !song.id) return '';
  return `<div class="chant-song-versions" onclick="event.stopPropagation()">
    ${entries.map((entry, index) => `<button type="button" class="chant-song-version" onclick="event.stopPropagation(); openChantSongAtVideo('${travelEsc(song.id)}', ${index})">🎬 ${travelEsc(entry.label || DEFAULT_CHANT_VERSION)}</button>`).join('')}
  </div>`;
}

function chantSongCardHtml(song) {
  const stats = chantCommunityStats(song.id);
  const badgeText = stats ? `☆ ${stats.avg.toFixed(1)} · ${stats.count}人` : '去打分';
  const badgeTitle = stats
    ? `全站难度：★ ${stats.avg.toFixed(1)}（${stats.count}人评价）`
    : '暂无打分 · 点击卡片去打分';
  const chantCount = (song.lines || []).filter(l => l && (l.chant || (l.segments || []).some(seg => seg.chant))).length;
  const admin = chantIsAdmin();
  const batchMode = admin && chantState.batchOpen === true;
  const idAttr = travelEsc(song.id);
  return `
    <div class="chant-song-card${batchMode ? ' is-selectable' : ''}" data-chant-card="${idAttr}">
      ${chantSongVersionTabsHtml(song)}
      ${batchMode ? `<label class="chant-batch-check" title="勾选后可批量删除" onclick="event.stopPropagation()">
        <input type="checkbox" data-chant-select="${idAttr}" ${chantState.selected.has(String(song.id)) ? 'checked' : ''} onchange="toggleChantSelection('${idAttr}', this.checked)" />
      </label>` : ''}
      <button type="button" class="chant-song-open" onclick="openChantSong('${idAttr}')">
        <span class="chant-song-main">
          <span class="chant-song-title">${travelEsc(song.title)}</span>
          <span class="chant-song-meta">${chantAlbumMetaHtml(song)}</span>
          <span class="chant-song-subrow">
            <span class="chant-song-sub">🎯 ${chantCount} 处跟喊点${song.video ? ' · 🎬 官方应援视频' : ''}</span>
            <span class="chant-song-level ${stats ? 'is-star' : 'is-unrated'}" title="${travelEsc(badgeTitle)}">${travelEsc(badgeText)}</span>
          </span>
        </span>
      </button>
      ${admin ? `<span class="chant-card-admin">
        <button type="button" class="chant-mini-btn" title="编辑这首应援词" onclick="event.stopPropagation(); openChantEditor('${idAttr}')">✏️ 编辑</button>
        <button type="button" class="chant-mini-btn is-danger" title="彻底删除这首应援词" onclick="event.stopPropagation(); deleteChantSong('${idAttr}')">🗑️ 删除</button>
      </span>` : ''}
    </div>`;
}

function chantToolbarHtml() {
  if (!chantIsAdmin()) return '';
  const pending = chantLocalDraftCount();
  return `<div class="chant-admin-toolbar">
    <button type="button" class="chant-add-btn" onclick="openChantEditor()">+ 新增应援词</button>
    ${pending ? `<button type="button" class="chant-sync-btn" onclick="syncLocalChantsToCloud()">☁️ 将本机本地应援词一键同步上传到云端（${pending}）</button>` : ''}
    <span class="chant-admin-hint">🔓 管理员已解锁 · 写入 Supabase 云端</span>
  </div>`;
}


function chantBatchBarHtml(scope, count) {
  return `<div class="chant-batch-bar">
    <span class="chant-batch-count">已选 ${count} 首</span>
    <button type="button" class="chant-batch-btn" onclick="selectAllChantVisible('${scope}')">☑️ 全选当前列表</button>
    <button type="button" class="chant-batch-btn" onclick="clearChantSelection('${scope}')">取消全选</button>
    <button type="button" class="chant-batch-btn is-danger" ${count ? '' : 'disabled'} onclick="batchDeleteSelectedChants('${scope}')">🗑️ 批量删除选中（${count}）</button>
  </div>`;
}

function renderChantBatchBar() {
  const host = document.getElementById('chant-batch-bar');
  if (!host) return;
  if (!chantIsAdmin()) {
    host.innerHTML = '';
    chantState.selected.clear();
    return;
  }
  const open = chantState.batchOpen === true;
  const count = chantState.selected.size;
  host.innerHTML = `<div class="chant-batch-wrap${open ? ' is-open' : ''}">
    <button type="button" class="chant-batch-toggle" aria-expanded="${open ? 'true' : 'false'}" onclick="toggleChantBatchBar()">
      <span>批量管理</span>
      <span class="chant-batch-toggle-meta">${count ? `已选 ${count} 首` : '管理员'}</span>
      <svg class="chant-batch-chev" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
    </button>
    ${open ? chantBatchBarHtml('main', count) : ''}
  </div>`;
}

function toggleChantBatchBar() {
  if (!chantIsAdmin()) return;
  chantState.batchOpen = !chantState.batchOpen;
  renderChantPage();
}
window.toggleChantBatchBar = toggleChantBatchBar;

function renderAdminChantBatchPanel() {
  const host = document.getElementById('admin-chant-batch-host');
  if (!host) return;
  if (!chantIsAdmin()) {
    host.innerHTML = '';
    chantState.adminSelected.clear();
    return;
  }
  const songs = getChantSongs();
  const valid = new Set(songs.map(song => String(song.id)));
  chantState.adminSelected = new Set(Array.from(chantState.adminSelected).filter(id => valid.has(id)));
  const selected = chantState.adminSelected;
  host.innerHTML = `<div class="chant-admin-batch-panel">
    <div class="chant-admin-batch-title">批量选择应援词</div>
    ${chantBatchBarHtml('admin', selected.size)}
    ${songs.length ? `<div class="chant-admin-batch-list">${songs.map(song => `
      <label class="chant-admin-batch-item">
        <input type="checkbox" ${selected.has(String(song.id)) ? 'checked' : ''} onchange="toggleChantSelection('${travelEsc(song.id)}', this.checked, 'admin')" />
        <span>${travelEsc(song.title)}</span>
      </label>`).join('')}</div>` : '<div class="chant-empty py-2">暂无应援词可批量管理</div>'}
  </div>`;
}

function toggleChantSelection(songId, checked, scope) {
  const id = String(songId || '');
  if (!id || !chantIsAdmin()) return;
  const target = scope === 'admin' ? chantState.adminSelected : chantState.selected;
  if (checked) target.add(id); else target.delete(id);
  if (scope === 'admin') renderAdminChantBatchPanel();
  else renderChantBatchBar();
}

function selectAllChantVisible(scope) {
  if (!chantIsAdmin()) return;
  if (scope === 'admin') {
    getChantSongs().forEach(song => chantState.adminSelected.add(String(song.id)));
    renderAdminChantBatchPanel();
    return;
  }
  (chantState.visibleIds || []).forEach(id => chantState.selected.add(String(id)));
  renderChantPage();
}

function clearChantSelection(scope) {
  if (scope === 'admin') {
    chantState.adminSelected.clear();
    renderAdminChantBatchPanel();
    return;
  }
  chantState.selected.clear();
  renderChantPage();
}

async function batchDeleteSelectedChants(scope) {
  if (!chantIsAdmin()) {
    if (typeof toastError === 'function') toastError('请先解锁管理员口令后再批量删除应援词');
    return;
  }
  const target = scope === 'admin' ? chantState.adminSelected : chantState.selected;
  const ids = Array.from(target).filter(Boolean);
  if (!ids.length) {
    if (typeof toastError === 'function') toastError('请先勾选要删除的应援词');
    return;
  }
  if (!await confirmModal(`确认批量删除选中的 ${ids.length} 首应援词？删除后无法恢复。`, { okText: "删除", danger: true })) return;
  let okCount = 0;
  const failures = [];
  for (const id of ids) {
    const result = await deleteChantSong(id, { silent: true });
    if (result && result.ok) okCount += 1;
    else failures.push(`${id}：${result && result.error ? result.error : '删除失败'}`);
  }
  chantState.selected.clear();
  chantState.adminSelected.clear();
  chantState.activeId = '';
  chantState.editorId = null;
  chantState.searchQuery = '';
  const input = document.getElementById('chant-search-input');
  if (input) input.value = '';
  const clearBtn = document.getElementById('chant-search-clear');
  if (clearBtn) clearBtn.classList.add('hidden');
  renderChantPage();
  renderAdminChantBatchPanel();
  if (okCount && typeof showToast === 'function') showToast(`已删除 ${okCount} 首应援词`);
  if (failures.length && typeof toastError === 'function') toastError(`批量删除完成：成功 ${okCount} 首，失败 ${failures.length} 首。${failures[0]}`, 8000);
}

function chantPagerHtml(page, total) {
  if (total <= 1) return '';
  return `<div class="chant-pager-inner">
    <button type="button" class="chant-pager-btn" ${page <= 1 ? 'disabled' : ''} onclick="gotoChantPage(${page - 1})">上一页</button>
    <span class="chant-pager-info">${page} / ${total}</span>
    <button type="button" class="chant-pager-btn" ${page >= total ? 'disabled' : ''} onclick="gotoChantPage(${page + 1})">下一页</button>
  </div>`;
}

function gotoChantPage(page) {
  const next = Math.max(1, Math.floor(Number(page) || 1));
  if (next === chantState.page) return;
  chantState.page = next;
  renderChantPage();
  const anchor = document.getElementById('chant-difficulty-filter') || document.getElementById('chant-song-grid');
  if (anchor && typeof anchor.scrollIntoView === 'function') {
    try { anchor.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) { /* ignore */ }
  }
}
window.gotoChantPage = gotoChantPage;

function renderChantPage() {
  const listView = document.getElementById('chant-list-view');
  const detailView = document.getElementById('chant-detail-view');
  const editorView = document.getElementById('chant-editor-view');
  if (!listView || !detailView) return;

  const toolbar = document.getElementById('chant-admin-toolbar');
  if (toolbar) toolbar.innerHTML = chantToolbarHtml();
  chantOfflineHint();
  renderAdminChantBatchPanel();

  const syncStatus = document.getElementById('chant-sync-status');
  if (syncStatus) {
    if (chantState.error && chantIsAdmin()) {
      syncStatus.className = 'chant-sync-alert';
      syncStatus.innerHTML = `⚠️ ${travelEsc(chantState.error)}`;
    } else {
      syncStatus.className = 'hidden';
      syncStatus.innerHTML = '';
    }
  }

  if (chantState.editorId !== null && editorView) {
    listView.classList.add('hidden');
    detailView.classList.add('hidden');
    editorView.classList.remove('hidden');
    renderChantEditor(chantState.editorId);
    return;
  }
  if (editorView) editorView.classList.add('hidden');

  if (chantState.activeId) {
    const song = getChantSong(chantState.activeId);
    if (song) {
      listView.classList.add('hidden');
      detailView.classList.remove('hidden');
      if (!detailView.dataset.song || detailView.dataset.song !== song.id) renderChantDetail(song);
      return;
    }
    chantState.activeId = '';
  }

  detailView.classList.add('hidden');
  listView.classList.remove('hidden');
  renderChantFilterBar();

  const songs = getChantSongs();
  const query = chantState.searchQuery.trim().toLowerCase();
  const filtered = songs.filter(song => {
    if (chantState.albumFilter !== 'all' && !chantAlbumMatches(song.album, chantState.albumFilter)) return false;
    if (query) {
      const lineText = (song.lines || []).map(line => [line.text, line.singer, ...(line.segments || []).map(seg => seg.text)].join(' ')).join(' ');
      const haystack = [song.title, song.category, song.album, song.content, lineText].join(' ').toLowerCase();
      if (!haystack.includes(query)) return false;
    }
    if (chantState.filter === 'all') return true;
    const rating = chantEffectiveRating(song);
    if (chantState.filter === 'easy') return rating >= 1 && rating <= 2;
    if (chantState.filter === 'mid') return rating === 3;
    if (chantState.filter === 'hard') return rating >= 4;
    return true;
  });
  const allVisibleSet = new Set(filtered.map(song => String(song.id)));
  const totalPages = Math.max(1, Math.ceil(filtered.length / CHANT_PAGE_SIZE));
  if (!Number.isFinite(chantState.page) || chantState.page < 1) chantState.page = 1;
  if (chantState.page > totalPages) chantState.page = totalPages;
  const pageStart = (chantState.page - 1) * CHANT_PAGE_SIZE;
  const pageSongs = filtered.slice(pageStart, pageStart + CHANT_PAGE_SIZE);
  chantState.visibleIds = pageSongs.map(song => String(song.id));
  chantState.selected = new Set(Array.from(chantState.selected).filter(id => allVisibleSet.has(id)));
  renderChantBatchBar();
  const grid = document.getElementById('chant-song-grid');
  if (!grid) return;
  if (chantState.loading && !songs.length) {
    grid.innerHTML = `<div class="chant-empty">⏳ 正在同步应援词库…</div>`;
    return;
  }
  const pager = document.getElementById('chant-pager');
  if (pager) {
    pager.innerHTML = chantPagerHtml(chantState.page, totalPages);
    pager.classList.toggle('hidden', totalPages <= 1);
  }
  grid.innerHTML = pageSongs.length
    ? pageSongs.map(chantSongCardHtml).join('')
    : `<div class="chant-empty chant-empty--action">
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
      <p>${query
        ? `没有找到与「${travelEsc(chantState.searchQuery.trim())}」匹配的应援词，换个关键词试试。`
        : (songs.length
          ? '该难度区间下还没有曲目，去详情页给歌曲打个星级吧。'
          : '应援词库还在整理中，先去看看别的曲目吧。')}</p>
      ${query
        ? `<button type="button" class="tour-action-btn tour-action-btn--mini" onclick="clearChantSearchQuery()">清空搜索</button>`
        : (chantState.filter !== 'all' ? `<button type="button" class="tour-action-btn tour-action-btn--mini" onclick="setChantFilter('all')">查看全部难度</button>` : '')}
    </div>`;
}

function setChantSearchQuery(value) {
  chantState.page = 1;
  chantState.searchQuery = String(value || '');
  const clearBtn = document.getElementById('chant-search-clear');
  if (clearBtn) clearBtn.classList.toggle('hidden', !chantState.searchQuery.trim());
  renderChantPage();
}

function clearChantSearchQuery() {
  chantState.page = 1;
  chantState.searchQuery = '';
  const input = document.getElementById('chant-search-input');
  if (input) { input.value = ''; input.focus(); }
  const clearBtn = document.getElementById('chant-search-clear');
  if (clearBtn) clearBtn.classList.add('hidden');
  renderChantPage();
}

function setChantFilter(key) {
  chantState.page = 1;
  chantState.filter = String(key || 'all');
  renderChantPage();
}

function setChantAlbumFilter(key) {
  chantState.page = 1;
  const value = String(key || 'all');
  chantState.albumFilter = value === 'all' ? 'all' : normalizeChantAlbumLabel(value);
  renderChantPage();
}

function openChantSong(songId, videoIndex) {
  resetChantPractice(true);
  chantState.activeId = String(songId || '');
  chantState.activeVideoIndex = Math.max(0, Number(videoIndex || 0) || 0);
  chantState.editorId = null;
  renderChantPage();
  const box = document.getElementById('view-chant-page');
  if (box && typeof box.scrollIntoView === 'function') {
    try { box.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) { /* ignore */ }
  }
}

function openChantSongAtVideo(songId, videoIndex) {
  openChantSong(songId, videoIndex);
}
window.openChantSongAtVideo = openChantSongAtVideo;

function closeChantDetail() {
  resetChantPractice(true);
  chantState.activeId = '';
  chantState.activeVideoIndex = 0;
  renderChantPage();
}

// ===== 详情 =====
function chantStarChipsHtml(song) {
  const mine = getChantRating(song.id);
  return CHANT_STAR_LEVELS.map(d => `
    <button type="button" class="chant-level-chip chant-star-chip ${mine === d.stars ? 'is-active' : ''}" aria-pressed="${mine === d.stars ? 'true' : 'false'}"
      data-chant-stars="${d.stars}" title="${travelEsc(d.desc)}"
      onclick="toggleChantRating('${travelEsc(song.id)}', ${d.stars})">${'★'.repeat(d.stars)}<span class="chant-star-suffix"> ${d.stars}星</span></button>`).join('');
}

function chantRatingHintHtml(song) {
  const mine = getChantRating(song.id);
  if (!mine) return '你觉得这首应援有多难？点击上方星级评价';
  return `我的难度评价：${chantStarText(mine)}（${mine}星 · ${chantStarDesc(mine)}）`;
}

function chantCommunityLineHtml(song) {
  const stats = chantCommunityStats(song.id);
  if (!stats) return '全站难度：暂无打分 · 点击上方星级评价';
  return `全站难度：★ ${stats.avg.toFixed(1)}（${stats.count}人评）`;
}

function chantSegmentHtml(seg) {
  const type = String(seg && seg.type || '');
  if (seg && seg.chant && /^member_(yueyue|muziyang|lingchao)$/.test(type)) {
    const key = type.replace('member_', '');
    return `<span class="chant-member chant-member-${key}">${travelEsc(seg.text)}</span>`;
  }
  return travelEsc(seg.text);
}

// 团红渐变 mark 内再嵌套成员专属色 span；相邻应援片段合并到同一个 mark，避免断色
function chantSegmentsHtml(segments, wholeLine) {
  let html = '';
  let opened = false;
  (segments || []).forEach(seg => {
    if (seg.chant && !opened) {
      html += `<mark class="chant-hl${wholeLine ? '' : ' fanchant-inline'}">`;
      opened = true;
    } else if (!seg.chant && opened) { html += '</mark>'; opened = false; }
    html += chantSegmentHtml(seg);
  });
  if (opened) html += '</mark>';
  return html;
}

function chantSingerClass(type) {
  const raw = String(type || '');
  if (!raw || raw === 'group') return 'is-group';
  if (raw === 'fandom') return 'is-fandom';
  return `is-${raw.replace('member_', '')}`;
}

// 顶部角色标签：从每行行首前缀自动汇总（单人 / 组合 / 万能人），去重后按出现顺序展示
function chantSongPartTags(song) {
  const out = [];
  const seen = new Set();
  (song && Array.isArray(song.lines) ? song.lines : []).forEach(line => {
    const parts = (line && Array.isArray(line.singerParts) && line.singerParts.length)
      ? line.singerParts
      : chantSplitSingerNames(line && line.singer ? line.singer : '');
    parts.forEach(part => {
      const name = String(part && part.name || '').trim();
      if (!name || seen.has(name)) return;
      seen.add(name);
      out.push({ name, type: String(part.type || 'group') });
    });
  });
  return out;
}

function chantSongPartTagsHtml(song) {
  const parts = chantSongPartTags(song);
  if (!parts.length) return '';
  return `<div class="chant-part-tags">${parts.map(part => `<span class="chant-part-tag ${chantSingerClass(part.type)}">${travelEsc(part.name)}</span>`).join('')}</div>`;
}

function chantSingerTagHtml(line) {
  if (!line || !line.singer) return '';
  return `<p class="chant-singer">${chantSingerInnerHtml(line)}</p>`;
}

function chantSingerInnerHtml(line) {
  const parts = (line && Array.isArray(line.singerParts) && line.singerParts.length)
    ? line.singerParts
    : chantSplitSingerNames(line && line.singer ? line.singer : '');
  if (!parts.length) {
    return `<span class="chant-singer-tag ${chantSingerClass(line && line.singerType)}">${travelEsc(line && line.singer)}</span>`;
  }
  const seps = String((line && line.singer) || '').match(/[/／、&＋+]/g) || [];
  return parts.map((part, idx) => {
    const mark = idx ? (seps[idx - 1] || '/') : '';
    const sep = idx ? `<span class="chant-singer-sep">${travelEsc(mark)}</span>` : '';
    return `${sep}<span class="chant-singer-tag ${chantSingerClass(part.type)}">${travelEsc(part.name)}</span>`;
  }).join('');
}

// 整行仅由成员名组成（支持 / 、 & + 分隔与末尾中英文冒号）时，渲染为应援色胶囊标签
function chantPartsBadgeHtml(text) {
  const raw = String(text || '').replace(/[\u200b-\u200d\ufeff]/g, '').trim().replace(/\s*[:：]\s*$/, '').trim();
  if (!raw) return '';
  // 括号口号（【...】 / [...]）一律走应援红字加粗，绝不生成人物胶囊
  if (/[\[\]【】]/.test(raw)) return '';
  const pieces = raw.split(/\s*[/／、&＋+]\s*/).filter(Boolean);
  if (!pieces.length) return '';
  const parts = [];
  for (const piece of pieces) {
    const label = piece.trim();
    // 仅具体成员名或万能人可成为胶囊；团名 ONER / 合 / 全员不算人物分 part
    if (/^(合|全员|ONER|ONER\s*[·・\-].*)$/i.test(label) || /ONER/i.test(label)) return '';
    if (CHANT_FANDOM_NAMES.includes(label)) { parts.push({ name: label, type: 'fandom' }); continue; }
    const type = chantMemberTypeFor(label);
    if (!type || !/^member_(yueyue|muziyang|lingchao)$/.test(type)) return '';
    parts.push({ name: label, type });
  }
  return parts.map((part, idx) => {
    const mark = idx ? (raw.match(/[/／、&＋+]/g) || [])[idx - 1] || '/' : '';
    const sep = idx ? `<span class="chant-singer-sep">${travelEsc(mark)}</span>` : '';
    return `${sep}<span class="chant-singer-tag ${chantSingerClass(part.type)}">${travelEsc(part.name)}</span>`;
  }).join('');
}

// 歌词行内嵌视频按钮：一行写成 `@video 按钮名|https://...` 即在原位置渲染按钮
function chantInVideoHtml(line) {
  const plain = chantLinePlain(line);
  const match = plain.match(/^@video\s+([^|｜]+)[|｜]\s*(https?:\/\/\S+)\s*$/i);
  if (!match) return '';
  const label = match[1].trim();
  const url = match[2].trim();
  return `<div class="chant-inline-video"><button type="button" class="chant-inline-video-btn" data-video-url="${travelEsc(url)}" onclick="playChantInlineVideo(this)">🎬 ${travelEsc(label)}</button></div>`;
}

function playChantInlineVideo(btn) {
  const url = btn && btn.getAttribute('data-video-url');
  if (!url) return;
  const info = chantBilibiliInfo(url);
  if (info && info.bvid) {
    showChantBilibiliEmbed(info);
    const embed = document.getElementById('chant-practice-bili-embed');
    if (embed && embed.scrollIntoView) embed.scrollIntoView({ behavior: 'smooth', block: 'center' });
    return;
  }
  window.open(url, '_blank', 'noopener');
}
window.playChantInlineVideo = playChantInlineVideo;

function chantLineHtml(line, opt) {
  if (!line) return '';
  const inlineVideo = chantInVideoHtml(line);
  if (inlineVideo) return inlineVideo;
  const o = opt || {};
  const segs = Array.isArray(line.segments) ? line.segments : [{ text: chantLinePlain(line), chant: !!line.chant, type: line.chant ? 'chant' : 'normal' }];
  if (!line.singer) {
    const badge = chantPartsBadgeHtml(chantLinePlain({ segments: segs }));
    if (badge) return `<p class="chant-singer">${badge}</p>`;
  }
  const inner = chantSegmentsHtml(segs, !!line.chant);
  const singer = chantSingerTagHtml(line) + (o.badge || '');
  const hasBody = segs.some(seg => String(seg && seg.text || '').trim());
  if (!hasBody) return singer;
  const body = `<span class="chant-line-body">${inner}</span>`;
  return singer + `<p class="chant-line">${body}</p>`;
}

// 按演唱段分组：段内有【】口令即「跟喊」，整段没有即「不喊」
function chantLinesHtml(song) {
  const list = (song.lines || [])
    .filter(line => line && (line.singer || (line.segments || []).some(seg => !chantLineIsBlank(seg && seg.text))));
  const secChant = [];
  let cur = -1;
  const secOf = list.map(line => {
    if (line.singer) { cur += 1; secChant[cur] = false; }
    if (cur < 0) { cur = 0; secChant[0] = false; }
    if ((line.segments || []).some(seg => seg && seg.chant)) secChant[cur] = true;
    return cur;
  });
  const groups = [];
  list.forEach((line, idx) => {
    const id = secOf[idx];
    if (!groups[id]) groups[id] = { chant: !!secChant[id], items: [] };
    const badge = line.singer
      ? `<span class="chant-sec-badge ${secChant[id] ? 'is-call' : 'is-quiet'}">${secChant[id] ? '跟喊' : '不喊'}</span>`
      : '';
    groups[id].items.push(chantLineHtml(line, { badge }));
  });
  return groups.filter(Boolean)
    .map(g => `<div class="chant-sec ${g.chant ? 'is-call' : 'is-quiet'}">${g.items.join('')}</div>`)
    .join('');
}

function toggleChantOnlyCall() {
  const box = document.getElementById('chant-detail-view');
  if (!box) return;
  const on = box.classList.toggle('is-only-call');
  const btn = document.getElementById('chant-only-call-toggle');
  if (btn) {
    btn.classList.toggle('is-active', on);
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    btn.textContent = on ? '显示全部' : '只看要喊的';
  }
}

function chantVideoEntries(raw) {
  return String(raw || '')
    .split(/\r?\n/)
    .map(line => {
      const text = String(line || '').trim();
      if (!text) return null;
      const match = text.match(/https?:\/\/\S+/i);
      if (!match) return null;
      const url = match[0].trim();
      let label = text.slice(0, match.index).trim().replace(/[|｜\s]+$/g, '').replace(/^[|｜\s]+/g, '');
      return { label, url };
    })
    .filter(Boolean);
}

function chantVideoDefaultLabel(index) {
  const numerals = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];
  return `视频${numerals[index] || String(index + 1)}`;
}

function chantVideoUrl(song) {
  const entries = chantVideoEntries(song && song.video);
  return entries.length ? entries[0].url : '';
}

const CHANT_BVID_RE = /BV[0-9A-Za-z]{10}/i;

function chantNormalizeBvid(value) {
  const match = String(value || '').match(CHANT_BVID_RE);
  return match ? `BV${match[0].slice(2)}` : '';
}

// 统一时间解析：85 / 01:25 / 1：25 / 01:02:15 -> 纯秒数；非法返回 null
function parseTimestampToSeconds(raw) {
  const text = String(raw == null ? '' : raw).trim().replace(/：/g, ':').replace(/\s+/g, '');
  if (!text) return null;
  if (/^\d+$/.test(text)) return Number(text);
  const parts = text.split(':');
  if (parts.length !== 2 && parts.length !== 3) return null;
  if (parts.some(part => !/^\d+$/.test(part))) return null;
  const nums = parts.map(Number);
  const seconds = nums[nums.length - 1];
  if (seconds >= 60) return null;
  if (nums.length === 2) return nums[0] * 60 + seconds;
  if (nums[1] >= 60) return null;
  return nums[0] * 3600 + nums[1] * 60 + seconds;
}
window.parseTimestampToSeconds = parseTimestampToSeconds;


function chantBilibiliInfo(raw) {
  let source = String(raw || '').trim();
  if (!source) return null;
  const bareBv = source.match(/^BV[0-9A-Za-z]{10}$/i);
  if (bareBv) source = `https://www.bilibili.com/video/${chantNormalizeBvid(bareBv[0])}`;
  else if (/^b23\.tv\//i.test(source)) source = `https://${source}`;
  else {
    const urlMatch = source.match(/https?:\/\/[^\s<>"']+/i);
    if (urlMatch) source = urlMatch[0];
  }
  if (!/^https?:\/\//i.test(source)) return null;
  let parsed = null;
  try {
    parsed = new URL(source);
  } catch (e) {
    return null;
  }
  const host = String(parsed.hostname || '').toLowerCase();
  const isBilibili = /(^|\.)bilibili\.com$/.test(host);
  const isShort = /(^|\.)b23\.tv$/.test(host);
  if (!isBilibili && !isShort) return null;
  const bvid = chantNormalizeBvid(source);
  if (!isShort && !bvid) return null;
  const hashParams = new URLSearchParams(String(parsed.hash || '').replace(/^#\??/, ''));
  const pRaw = parsed.searchParams.get('p') || hashParams.get('p') || '1';
  const tRaw = parsed.searchParams.get('t') || parsed.searchParams.get('start')
    || hashParams.get('t') || hashParams.get('start') || '0';
  const p = Math.max(1, Number(pRaw) || 1);
  const t = parseTimestampToSeconds(tRaw) ?? 0;
  return { source, bvid, p, t };
}

function chantVideoStartFromUrl(raw) {
  let text = String(raw || '').trim();
  if (!text) return null;
  const bareBv = text.match(/^BV[0-9A-Za-z]{10}$/i);
  if (bareBv) text = `https://www.bilibili.com/video/${chantNormalizeBvid(bareBv[0])}`;
  else if (/^b23\.tv\//i.test(text)) text = `https://${text}`;
  try {
    const parsed = new URL(text);
    const hashParams = new URLSearchParams(String(parsed.hash || '').replace(/^#\??/, ''));
    const rawT = parsed.searchParams.get('t') || parsed.searchParams.get('start')
      || hashParams.get('t') || hashParams.get('start');
    if (rawT == null || rawT === '') return null;
    return parseTimestampToSeconds(rawT);
  } catch (e) {
    return null;
  }
}
window.chantVideoStartFromUrl = chantVideoStartFromUrl;

function chantBilibiliEmbedUrl(bvid, p, t) {
  const id = chantNormalizeBvid(bvid);
  if (!id) return '';
  const page = Math.max(1, Number(p || 1) || 1);
  const start = Math.max(0, Number(t || 0) || 0);
  return `https://player.bilibili.com/player.html?bvid=${encodeURIComponent(id)}&p=${page}&t=${start}&high_quality=1&danmaku=0&autoplay=1`;
}

// 把起始时间统一写回链接：去掉旧 t / start，保留分 P，只写纯秒数 t
function chantApplyStartTimeToUrl(url, seconds) {
  const cleanUrl = String(url || '').trim();
  const start = Number(seconds);
  if (seconds == null || !Number.isFinite(start) || start < 0) return cleanUrl;
  try {
    const parsed = new URL(cleanUrl);
    parsed.searchParams.delete('t');
    parsed.searchParams.delete('start');
    parsed.searchParams.set('t', String(Math.round(start)));
    return parsed.href;
  } catch (e) {
    return cleanUrl;
  }
}

// ===== 🎧 单曲跟练：本地音频只在浏览器内播放，不上传服务器 =====
const CHANT_AUTO_SEARCH_TIMEOUT_MS = 4000;
const chantPracticeState = {
  objectUrl: '',
  fileName: '',
  rate: 1,
  loop: false,
  onlineUrl: '',
  autoPlayAfterPick: false,
  autoMatchToken: 0,
  biliSource: '',
  biliBvid: '',
  biliP: 1,
  biliT: 0,
  biliEmbedUrl: '',
  videoEntries: [],
  videoIndex: 0,
  audioOnly: false
};

function chantIsSupabaseStorageAudio(raw) {
  const url = String(raw || '').trim();
  return /\/storage\/v1\/object\//i.test(url) && /chant-audio/i.test(url);
}

function chantDirectAudioUrl(raw) {
  const url = String(raw || '').trim();
  if (!/^https?:\/\//i.test(url)) return '';
  if (/music\.163\.com/i.test(url)) return '';
  // 零 Supabase 出站流量：历史 chant-audio 桶直链不再交给播放器。
  if (chantIsSupabaseStorageAudio(url)) return '';
  return url;
}

function stopChantBilibiliEmbed() {
  const box = document.getElementById('chant-practice-bili-embed');
  const frame = document.getElementById('chant-practice-bili-frame');
  if (frame) {
    try { frame.setAttribute('src', 'about:blank'); } catch (e) { /* ignore */ }
  }
  if (box) box.hidden = true;
}

function setChantPracticeAudioOnly(on) {
  const wrap = chantPracticeWrap();
  const bar = document.querySelector('.chant-practice-bar');
  const embed = document.getElementById('chant-practice-bili-embed');
  const note = document.getElementById('chant-audio-only-note');
  const btn = document.getElementById('chant-practice-audio-toggle');
  if (on && (!embed || embed.hidden)) return false;
  const enabled = Boolean(on) && Boolean(embed);
  chantPracticeState.audioOnly = enabled;
  if (wrap) wrap.classList.toggle('is-audio-only', enabled);
  if (bar) bar.classList.toggle('is-audio-only', enabled);
  if (embed) embed.classList.toggle('player-audio-only', enabled);
  if (note) note.hidden = !enabled;
  if (btn) {
    const fullLabel = enabled ? '📺 展开画面' : '🎧 收起画面';
    const shortLabel = enabled ? '📺 展开' : '🎧 收起';
    btn.innerHTML = `<span class="chant-audio-toggle-full">${fullLabel}</span><span class="chant-audio-toggle-short">${shortLabel}</span>`;
    btn.setAttribute('aria-label', fullLabel);
    btn.setAttribute('aria-pressed', enabled ? 'true' : 'false');
  }
  return enabled;
}

function toggleChantPracticeAudioOnly() {
  return setChantPracticeAudioOnly(!chantPracticeState.audioOnly);
}
window.toggleChantPracticeAudioOnly = toggleChantPracticeAudioOnly;
window.setChantPracticeAudioOnly = setChantPracticeAudioOnly;

function showChantBilibiliEmbed(info) {
  const parsed = typeof info === 'string' ? { bvid: info, p: 1, t: 0 } : (info || {});
  const bvid = String(parsed.bvid || '');
  const page = Math.max(1, Number(parsed.p || 1) || 1);
  const start = Math.max(0, Number(parsed.t || 0) || 0);
  const embedUrl = chantBilibiliEmbedUrl(bvid, page, start);
  const box = document.getElementById('chant-practice-bili-embed');
  const frame = document.getElementById('chant-practice-bili-frame');
  if (!embedUrl || !box || !frame) return false;
  chantPracticeState.biliBvid = bvid;
  chantPracticeState.biliP = page;
  chantPracticeState.biliT = start;
  chantPracticeState.biliEmbedUrl = embedUrl;
  frame.setAttribute('data-src', embedUrl);
  frame.setAttribute('src', embedUrl);
  box.hidden = false;
  const notice = document.getElementById('chant-practice-copyright');
  if (notice) notice.hidden = true;
  const bar = document.querySelector('.chant-practice-bar');
  if (bar) bar.dataset.mode = 'bili';
  const nameEl = document.getElementById('chant-practice-file');
  if (nameEl) {
    nameEl.textContent = 'B站官方视频';
    nameEl.title = `B站 BV ${bvid}${page > 1 ? ` · P${page}` : ''}${start ? ` · 从 ${start}s 开始` : ''}`;
  }
  chantPracticeSetDisc(true);
  chantPracticeSetStatus('📺 B站官方应援视频已就绪，点视频播放键即可当页跟练。', false);
  return true;
}

function syncChantVideoSwitchButtons() {
  document.querySelectorAll('#chant-video-switch [data-video-index]').forEach(btn => {
    btn.classList.toggle('is-active', Number(btn.dataset.videoIndex) === Number(chantPracticeState.videoIndex));
  });
}

async function switchChantVideo(index) {
  const entries = chantPracticeState.videoEntries || [];
  const entry = entries[Number(index)];
  if (!entry) return;
  chantPracticeState.videoIndex = Number(index);
  chantState.activeVideoIndex = Number(index);
  syncChantVideoSwitchButtons();
  const detailLink = document.getElementById('chant-detail-video-link');
  if (detailLink && entry.url) detailLink.setAttribute('href', entry.url);
  const info = chantBilibiliInfo(entry.url);
  if (info && info.bvid) {
    showChantBilibiliEmbed(info);
    return;
  }
  if (info && !info.bvid) {
    const token = ++chantPracticeState.autoMatchToken;
    chantPracticeSetStatus('🔎 正在解析 B站备用视频…', false);
    await runChantBilibiliResolve(entry.url, token);
    return;
  }
  if (typeof showToast === 'function') showToast('该视频不是 B 站链接，可在详情页外链打开');
}
window.switchChantVideo = switchChantVideo;

async function runChantBilibiliResolve(source, token) {
  try {
    const data = await chantFetchJsonWithTimeout(
      `/api/chant-video?url=${encodeURIComponent(source)}`,
      CHANT_AUTO_SEARCH_TIMEOUT_MS
    );
    if (token !== chantPracticeState.autoMatchToken) return;
    const bvid = String(data && data.bvid || '');
    if (!CHANT_BVID_RE.test(bvid)) throw new Error('B站视频未返回 BV 号');
    const parsed = chantBilibiliInfo(source) || { p: 1, t: 0 };
    if (showChantBilibiliEmbed({ bvid, p: parsed.p, t: parsed.t })) return;
    throw new Error('当前页面缺少 B站播放器容器');
  } catch (e) {
    if (token !== chantPracticeState.autoMatchToken) return;
    chantPracticeSetStatus('⚠️ B站应援视频解析失败，可展开下方切换本地音频或平台搜索。', true);
    const details = document.getElementById('chant-practice-fallback');
    if (details) details.open = true;
  }
}

async function chantFetchJsonWithTimeout(url, timeoutMs) {
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const res = await fetch(url, {
      headers: { 'Accept': 'application/json' },
      cache: 'no-store',
      signal: controller ? controller.signal : undefined
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function chantPracticeWrap() {
  return document.getElementById('chant-practice-wrap');
}

function chantPracticeAudio() {
  return document.getElementById('chant-practice-audio');
}

function chantPracticeSetStatus(text, isError) {
  const el = document.getElementById('chant-practice-status');
  if (!el) return;
  el.textContent = String(text || '');
  el.classList.toggle('is-error', Boolean(isError));
}

function chantPracticeFormatTime(value) {
  const seconds = Number(value);
  if (!Number.isFinite(seconds) || seconds < 0) return '--:--';
  const total = Math.floor(seconds);
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

function chantPracticeUpdateEntry(open) {
  const btn = document.getElementById('chant-practice-entry');
  if (!btn) return;
  btn.textContent = open ? '🎧 收起跟练' : '🎧 跟随音乐练习';
  btn.setAttribute('aria-expanded', open ? 'true' : 'false');
  btn.classList.toggle('is-active', Boolean(open));
}

function chantPracticeSetDisc(spinning) {
  const disc = document.getElementById('chant-practice-disc');
  if (disc) disc.classList.toggle('is-spinning', Boolean(spinning));
}

function stopChantPracticeEmbed() {
  stopChantBilibiliEmbed();
  chantPracticeSetDisc(false);
}

function chantPracticeUpdateTime() {
  const audio = chantPracticeAudio();
  const current = document.getElementById('chant-practice-current');
  const total = document.getElementById('chant-practice-total');
  const range = document.getElementById('chant-practice-range');
  if (!audio || !current || !total || !range) return;
  const now = Number.isFinite(audio.currentTime) ? audio.currentTime : 0;
  const duration = Number.isFinite(audio.duration) ? audio.duration : 0;
  current.textContent = chantPracticeFormatTime(now);
  total.textContent = duration ? chantPracticeFormatTime(duration) : '--:--';
  range.max = duration ? String(duration) : '0';
  range.value = String(Math.min(now, duration || 0));
}

function chantPracticeReleaseMedia() {
  const audio = chantPracticeAudio();
  if (audio) {
    try {
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
    } catch (e) { /* ignore */ }
  }
  if (chantPracticeState.objectUrl) {
    try { URL.revokeObjectURL(chantPracticeState.objectUrl); } catch (e) { /* ignore */ }
  }
  chantPracticeState.objectUrl = '';
  chantPracticeState.fileName = '';
  const nameEl = document.getElementById('chant-practice-file');
  if (nameEl) {
    nameEl.textContent = '未选择音频';
    nameEl.removeAttribute('title');
  }
  const current = document.getElementById('chant-practice-current');
  const total = document.getElementById('chant-practice-total');
  const range = document.getElementById('chant-practice-range');
  if (current) current.textContent = '--:--';
  if (total) total.textContent = '--:--';
  if (range) { range.max = '0'; range.value = '0'; }
  const playBtn = document.getElementById('chant-practice-play');
  if (playBtn) playBtn.textContent = '▶️ 播放';
}

function resetChantPractice(hide) {
  chantPracticeState.autoMatchToken += 1;
  stopChantPracticeEmbed();
  chantPracticeSetDisc(false);
  chantPracticeReleaseMedia();
  chantPracticeState.rate = 1;
  chantPracticeState.loop = false;
  chantPracticeState.autoPlayAfterPick = false;
  chantPracticeState.biliSource = '';
  chantPracticeState.biliBvid = '';
  chantPracticeState.biliP = 1;
  chantPracticeState.biliT = 0;
  chantPracticeState.biliEmbedUrl = '';
  chantPracticeState.videoEntries = [];
  chantPracticeState.videoIndex = 0;
  chantPracticeState.audioOnly = false;
  const wrap = chantPracticeWrap();
  if (wrap && hide !== false) wrap.hidden = true;
  const speedBtn = document.getElementById('chant-practice-speed');
  if (speedBtn) speedBtn.textContent = '1.0x 原速';
  const loopBtn = document.getElementById('chant-practice-loop');
  if (loopBtn) {
    loopBtn.textContent = '🔁 单曲循环';
    loopBtn.classList.remove('is-active');
    loopBtn.setAttribute('aria-pressed', 'false');
  }
  chantPracticeSetStatus('选择本地音频后即可播放跟练；不会上传服务器。', false);
  chantPracticeUpdateEntry(false);
}

function initChantPracticeBar(song) {
  const audio = chantPracticeAudio();
  if (!audio) return;
  const wrap = chantPracticeWrap();
  const audioUrl = String(song && song.audio || '').trim();
  const directUrl = chantDirectAudioUrl(audioUrl);
  const videoEntries = chantVideoEntries(song && song.video);
  const initialVideoIndex = chantResolveVideoIndex(videoEntries);
  const firstVideoInfo = chantBilibiliInfo(videoEntries[initialVideoIndex] && videoEntries[initialVideoIndex].url);
  chantPracticeState.onlineUrl = directUrl;
  chantPracticeState.videoEntries = videoEntries;
  chantPracticeState.videoIndex = initialVideoIndex;
  chantPracticeState.biliSource = firstVideoInfo ? firstVideoInfo.source : '';
  chantPracticeState.biliBvid = firstVideoInfo && firstVideoInfo.bvid ? firstVideoInfo.bvid : '';
  chantPracticeState.biliP = firstVideoInfo ? firstVideoInfo.p : 1;
  chantPracticeState.biliT = firstVideoInfo ? firstVideoInfo.t : 0;
  chantPracticeState.biliEmbedUrl = chantPracticeState.biliBvid
    ? chantBilibiliEmbedUrl(chantPracticeState.biliBvid, chantPracticeState.biliP, chantPracticeState.biliT)
    : '';

  audio.addEventListener('loadedmetadata', () => {
    chantPracticeUpdateTime();
    if (Number.isFinite(audio.duration)) {
      const readyText = directUrl
        ? '🔗 外部音频已就绪，点「▶️ 播放」即可当页跟练。'
        : '✅ 本地音频已就绪，点击播放开始跟练。';
      chantPracticeSetStatus(
        audio.paused ? readyText : '▶️ 正在跟练，注意高亮应援段落。',
        false
      );
    }
  });
  audio.addEventListener('timeupdate', chantPracticeUpdateTime);
  audio.addEventListener('play', () => {
    const btn = document.getElementById('chant-practice-play');
    if (btn) btn.textContent = '⏸️ 暂停';
    chantPracticeSetDisc(true);
    chantPracticeSetStatus('▶️ 正在跟练，注意高亮应援段落。', false);
  });
  audio.addEventListener('pause', () => {
    const btn = document.getElementById('chant-practice-play');
    if (btn) btn.textContent = '▶️ 播放';
    chantPracticeSetDisc(false);
  });
  audio.addEventListener('ended', () => {
    const btn = document.getElementById('chant-practice-play');
    if (btn) btn.textContent = '▶️ 播放';
    chantPracticeSetDisc(false);
    if (!audio.loop) chantPracticeSetStatus('本曲播放结束，可回退 5 秒再练一遍。', false);
  });
  audio.addEventListener('error', () => {
    chantPracticeSetStatus(
      directUrl ? '⚠️ 外部音频加载失败，可换本地音频继续跟练。' : '⚠️ 音频加载失败，请换一个 MP3 / M4A / WAV 文件。',
      true
    );
  });
  audio.playbackRate = chantPracticeState.rate;
  audio.loop = chantPracticeState.loop;

  if (chantPracticeState.biliSource) {
    if (wrap) wrap.hidden = false;
    chantPracticeUpdateEntry(true);
    if (chantPracticeState.biliBvid && showChantBilibiliEmbed({ bvid: chantPracticeState.biliBvid, p: chantPracticeState.biliP, t: chantPracticeState.biliT })) return;
    chantPracticeSetStatus('🔎 正在解析 B站官方应援视频…', false);
    const token = ++chantPracticeState.autoMatchToken;
    runChantBilibiliResolve(chantPracticeState.biliSource, token);
    return;
  }
  if (directUrl) {
    if (!audio.getAttribute('src')) {
      audio.src = directUrl;
      audio.load();
    }
    if (wrap) wrap.hidden = false;
    chantPracticeUpdateEntry(true);
    chantPracticeSetStatus('🔗 外部音频已就绪，点「▶️ 播放」即可当页跟练。', false);
    return;
  }
}

function toggleChantPracticeBar() {
  const wrap = chantPracticeWrap();
  if (!wrap) return;
  const audio = chantPracticeAudio();
  if (!wrap.hidden) {
    if (audio) audio.pause();
    stopChantPracticeEmbed();
    chantPracticeSetDisc(false);
    wrap.hidden = true;
    chantPracticeUpdateEntry(false);
    return;
  }
  wrap.hidden = false;
  chantPracticeUpdateEntry(true);
  if (chantPracticeState.biliBvid) {
    showChantBilibiliEmbed({ bvid: chantPracticeState.biliBvid, p: chantPracticeState.biliP, t: chantPracticeState.biliT });
    return;
  }
  if (chantPracticeState.biliSource) {
    chantPracticeSetStatus('🔎 正在解析 B站官方应援视频…', false);
    const token = ++chantPracticeState.autoMatchToken;
    runChantBilibiliResolve(chantPracticeState.biliSource, token);
    return;
  }
  if (chantPracticeState.onlineUrl) {
    const nameEl = document.getElementById('chant-practice-file');
    if (nameEl) { nameEl.textContent = '🔗 外部音频'; nameEl.removeAttribute('title'); }
    if (audio && !audio.getAttribute('src')) {
      audio.src = chantPracticeState.onlineUrl;
      audio.load();
    }
    chantPracticeSetStatus('🔗 外部音频已就绪，点「▶️ 播放」即可当页跟练。', false);
    return;
  }
  chantPracticeSetStatus(
    chantPracticeState.objectUrl
      ? '✅ 本地音频保留中，可继续跟练。'
      : '选择本地音频后即可播放；也可以直接点「▶️ 播放」唤起文件选择。',
    false
  );
}

function closeChantPracticeBar() {
  resetChantPractice(true);
}

function handleChantPracticeFile(event) {
  const input = event && event.target;
  const file = input && input.files && input.files[0];
  if (input) input.value = '';
  if (!file) return;
  const looksAudio = /^audio\//i.test(file.type || '') || /\.(mp3|m4a|wav|aac|ogg|flac)$/i.test(file.name || '');
  if (!looksAudio) {
    chantPracticeSetStatus('⚠️ 请选择 MP3 / M4A / WAV 等音频文件。', true);
    return;
  }
  const audio = chantPracticeAudio();
  if (!audio) return;
  chantPracticeState.autoMatchToken += 1;
  stopChantPracticeEmbed();
  chantPracticeReleaseMedia();
  try {
    chantPracticeState.objectUrl = URL.createObjectURL(file);
  } catch (e) {
    chantPracticeSetStatus('⚠️ 当前浏览器无法读取这个音频文件。', true);
    return;
  }
  const shouldAutoplay = true;
  chantPracticeState.autoPlayAfterPick = false;
  chantPracticeState.fileName = file.name || '本地音频';
  audio.src = chantPracticeState.objectUrl;
  audio.playbackRate = chantPracticeState.rate;
  audio.loop = chantPracticeState.loop;
  audio.load();
  const nameEl = document.getElementById('chant-practice-file');
  if (nameEl) {
    nameEl.textContent = chantPracticeState.fileName;
    nameEl.title = chantPracticeState.fileName;
  }
  if (shouldAutoplay) {
    chantPracticeSetStatus('▶️ 本地音频已选中，正在自动播放…', false);
    const played = audio.play();
    if (played && typeof played.catch === 'function') {
      played.catch(() => chantPracticeSetStatus('✅ 本地音频已加载，点「▶️ 播放」开始跟练。', true));
    }
    return;
  }
  chantPracticeSetStatus('✅ 本地音频已加载，未上传服务器，点击播放开始跟练。', false);
}

function toggleChantPracticePlay() {
  const audio = chantPracticeAudio();
  if (!audio) return;
  if (!audio.getAttribute('src')) {
    const picker = document.getElementById('chant-practice-file-input');
    if (picker) {
      chantPracticeState.autoPlayAfterPick = true;
      chantPracticeSetStatus('📂 请选择 MP3 / M4A / WAV；选中后会自动播放。', false);
      picker.click();
      return;
    }
    chantPracticeSetStatus('📂 请先选择一个本地音频文件。', true);
    return;
  }
  if (audio.paused) {
    const played = audio.play();
    if (played && typeof played.catch === 'function') {
      played.catch(() => chantPracticeSetStatus('⚠️ 浏览器阻止了播放，请再点一次播放按钮。', true));
    }
  } else {
    audio.pause();
  }
}

function rewindChantPractice() {
  const audio = chantPracticeAudio();
  if (!audio || !audio.src) {
    chantPracticeSetStatus('📂 请先选择一个本地音频文件。', true);
    return;
  }
  audio.currentTime = Math.max(0, Number(audio.currentTime || 0) - 5);
  chantPracticeUpdateTime();
  chantPracticeSetStatus('↺ 已回退 5 秒，卡壳段落可以重喊了。', false);
}

function seekChantPractice(value) {
  const audio = chantPracticeAudio();
  if (!audio || !audio.src) return;
  const target = Number(value);
  if (!Number.isFinite(target)) return;
  const duration = Number.isFinite(audio.duration) ? audio.duration : target;
  audio.currentTime = Math.max(0, Math.min(target, duration));
  chantPracticeUpdateTime();
}

function toggleChantPracticeSpeed() {
  const audio = chantPracticeAudio();
  chantPracticeState.rate = chantPracticeState.rate === 0.75 ? 1 : 0.75;
  if (audio) audio.playbackRate = chantPracticeState.rate;
  const btn = document.getElementById('chant-practice-speed');
  if (btn) btn.textContent = chantPracticeState.rate === 0.75 ? '0.75x 慢速' : '1.0x 原速';
  chantPracticeSetStatus(
    chantPracticeState.rate === 0.75 ? '🐢 已切到 0.75x 慢速，适合攻克快嘴段落。' : '⚡ 已切回 1.0x 原速。',
    false
  );
}

function toggleChantPracticeLoop() {
  const audio = chantPracticeAudio();
  chantPracticeState.loop = !chantPracticeState.loop;
  if (audio) audio.loop = chantPracticeState.loop;
  const btn = document.getElementById('chant-practice-loop');
  if (btn) {
    btn.textContent = chantPracticeState.loop ? '🔁 循环中' : '🔁 单曲循环';
    btn.classList.toggle('is-active', chantPracticeState.loop);
    btn.setAttribute('aria-pressed', chantPracticeState.loop ? 'true' : 'false');
  }
  chantPracticeSetStatus(chantPracticeState.loop ? '🔁 单曲循环已开启。' : '单曲循环已关闭。', false);
}

function chantResolveVideoIndex(entries) {
  const preferred = Math.max(0, Number(chantState.activeVideoIndex) || 0);
  if (entries[preferred] && chantBilibiliInfo(entries[preferred].url)) return preferred;
  const first = entries.findIndex(entry => {
    const info = chantBilibiliInfo(entry.url);
    return Boolean(info && info.bvid);
  });
  return Math.max(0, first);
}

function chantPracticeBarHtml(song) {
  const query = encodeURIComponent(`ONER ${song.title || ''}`);
  const audioUrl = String(song && song.audio || '').trim();
  const directUrl = chantDirectAudioUrl(audioUrl);
  const videoEntries = chantVideoEntries(song && song.video);
  const defaultVideoIndex = chantResolveVideoIndex(videoEntries);
  const biliInfo = chantBilibiliInfo(videoEntries[defaultVideoIndex] && videoEntries[defaultVideoIndex].url);
  const biliReady = Boolean(biliInfo && biliInfo.bvid);
  const biliEmbedUrl = biliReady ? chantBilibiliEmbedUrl(biliInfo.bvid, biliInfo.p, biliInfo.t) : '';
  const mode = biliInfo ? 'bili' : (directUrl ? 'online' : 'local');
  const fileLabel = biliInfo
    ? (biliReady ? 'B站官方视频' : '🔎 解析B站视频中')
    : (directUrl ? '🔗 外部音频' : '📂 选择本地音频');
  const audioSrc = (directUrl && !biliInfo) ? ` src="${travelEsc(directUrl)}"` : '';
  const preload = (directUrl && !biliInfo) ? 'auto' : 'metadata';
  const statusText = biliInfo
    ? (biliReady ? '📺 B站官方应援视频已就绪，点视频播放键即可当页跟练。' : '🔎 正在解析 B站官方应援视频…')
    : (directUrl
      ? '🔗 外部音频已就绪，点「▶️ 播放」即可当页跟练。'
      : '📂 选择本地 MP3 / M4A 音频后即可跟练；也可点下方平台搜索，用手机 App 播放。');
  const controlsHtml = `
        <div class="chant-practice-progress">
          <span id="chant-practice-current">--:--</span>
          <input id="chant-practice-range" type="range" min="0" max="0" step="0.1" value="0" aria-label="播放进度" oninput="seekChantPractice(this.value)" />
          <span id="chant-practice-total">--:--</span>
        </div>
        <div class="chant-practice-controls">
          <label class="chant-practice-btn chant-practice-pick">
            ${directUrl ? '📂 换本地音频' : '📂 选择本地音频'}
            <input type="file" id="chant-practice-file-input" accept="audio/*,.mp3,.m4a,.wav" class="hidden" onchange="handleChantPracticeFile(event)" />
          </label>
          <button type="button" class="chant-practice-btn is-play" id="chant-practice-play" onclick="toggleChantPracticePlay()">▶️ 播放</button>
          <button type="button" class="chant-practice-btn" onclick="rewindChantPractice()">↺ 回退 5 秒</button>
          <button type="button" class="chant-practice-btn" id="chant-practice-speed" onclick="toggleChantPracticeSpeed()">1.0x 原速</button>
          <button type="button" class="chant-practice-btn" id="chant-practice-loop" aria-pressed="false" onclick="toggleChantPracticeLoop()">🔁 单曲循环</button>
        </div>
        <div class="chant-practice-links">
          <a href="https://music.163.com/#/search/m/?s=${query}" target="_blank" rel="noopener noreferrer">🎵 网易云搜此曲 ↗</a>
          <a href="https://y.qq.com/n/ryqq/search?w=${query}" target="_blank" rel="noopener noreferrer">🎶 QQ音乐搜此曲 ↗</a>
        </div>`;
  return `
    <div class="chant-practice-wrap" id="chant-practice-wrap" hidden>
      <div class="chant-practice-bar" data-mode="${mode}">
        <div class="chant-practice-head">
          <div class="chant-practice-title">
            <span class="chant-practice-disc ${(biliReady || directUrl) ? 'is-spinning' : ''}" id="chant-practice-disc" aria-hidden="true">💿</span>
            <span class="chant-practice-song">${travelEsc(song.title || '')}</span>
            <span class="chant-practice-file" id="chant-practice-file">${fileLabel}</span>
          </div>
          <div class="chant-practice-head-actions">
            ${biliInfo ? `<button type="button" class="chant-practice-audio-toggle" id="chant-practice-audio-toggle" aria-label="🎧 收起画面" aria-pressed="false" onclick="toggleChantPracticeAudioOnly()"><span class="chant-audio-toggle-full">🎧 收起画面</span><span class="chant-audio-toggle-short">🎧 收起</span></button>` : ''}
            <button type="button" class="chant-practice-close" onclick="closeChantPracticeBar()" aria-label="关闭跟练并释放音频">✕</button>
          </div>
        </div>
        ${videoEntries.length > 1 ? `<div class="chant-video-switch" id="chant-video-switch">
          ${videoEntries.map((entry, idx) => `<button type="button" class="chant-video-switch-btn${idx === defaultVideoIndex ? ' is-active' : ''}" data-video-index="${idx}" onclick="switchChantVideo(${idx})">🎬 ${travelEsc(entry.label || chantVideoDefaultLabel(idx))}</button>`).join('')}
        </div>` : ''}
        <div class="chant-audio-only-note" id="chant-audio-only-note" hidden>
          <span class="chant-audio-only-text">🎧 仅听音频模式 · 可直接点下方暂停/拖进度</span>
        </div>
        ${biliInfo ? `
        <div class="chant-practice-video-embed" id="chant-practice-bili-embed"${biliReady ? '' : ' hidden'}>
          <iframe id="chant-practice-bili-frame" class="chant-practice-video-frame" width="100%"
            data-src="${travelEsc(biliEmbedUrl)}" src="${biliReady ? travelEsc(biliEmbedUrl) : 'about:blank'}"
            frameborder="no" border="0" marginwidth="0" marginheight="0" scrolling="no"
            allow="autoplay; fullscreen; picture-in-picture" allowfullscreen loading="eager"
            title="B站官方应援视频：${travelEsc(song.title || '')}"></iframe>
        </div>` : ''}
        <div class="chant-practice-status" id="chant-practice-status">${statusText}</div>
        ${biliInfo ? `
        <details class="chant-practice-fallback" id="chant-practice-fallback">
          <summary>⚙️ 切换本地音频 / 平台打开</summary>
          ${controlsHtml}
        </details>` : controlsHtml}
        <audio id="chant-practice-audio" preload="${preload}"${audioSrc}></audio>
      </div>
    </div>`;
}
function renderChantDetail(song) {
  resetChantPractice(true);
  const box = document.getElementById('chant-detail-view');
  if (!box) return;
  box.dataset.song = song.id;
  const admin = chantIsAdmin();
  const detailVideoEntries = chantVideoEntries(song && song.video);
  const detailVideoIndex = Math.min(
    Math.max(0, Number(chantState.activeVideoIndex) || 0),
    Math.max(0, detailVideoEntries.length - 1)
  );
  const video = detailVideoEntries[detailVideoIndex] ? detailVideoEntries[detailVideoIndex].url : chantVideoUrl(song);
  const safeId = travelEsc(song.id);
  box.innerHTML = `
    <div class="chant-detail-card">
      <div class="chant-detail-head">
        <button type="button" class="chant-back-btn" onclick="closeChantDetail()">← 返回曲目</button>
        <span class="chant-detail-tip">难度评价无需登录</span>
      </div>
      ${admin ? `<div class="chant-admin-row">
        <button type="button" class="chant-mini-btn" onclick="openChantEditor('${safeId}')">✏️ 编辑</button>
        <button type="button" class="chant-mini-btn is-danger" onclick="deleteChantSong('${safeId}')">🗑️ 删除</button>
      </div>` : ''}
      <h3 class="chant-detail-title">${travelEsc(song.title)}</h3>
      <p class="chant-detail-meta">${chantAlbumMetaHtml(song)}</p>
      ${chantSongPartTagsHtml(song)}
      <div class="chant-detail-link-row">
        ${video ? `<a id="chant-detail-video-link" class="chant-video-link" href="${travelEsc(video)}" target="_blank" rel="noopener noreferrer">🎬 官方应援视频 ↗</a>` : ''}
        ${/papaya/i.test(String(song && song.title || '')) ? `<a href="/papaya/" class="almanac-entry-pill papaya-entry-pill" title="Papaya 西语应援跟读 · 十二句原声" aria-label="Papaya 西语应援跟读">🍈 西语学习</a>` : ''}
        <button type="button" class="chant-practice-entry-btn" id="chant-practice-entry" aria-expanded="false" onclick="toggleChantPracticeBar()">🎧 跟随音乐练习</button>
      </div>
      <div class="chant-level-row chant-star-row" id="chant-level-row">${chantStarChipsHtml(song)}</div>
      <p class="chant-level-hint" id="chant-rating-hint">${travelEsc(chantRatingHintHtml(song))}</p>
      <p class="chant-level-hint chant-community-hint" id="chant-rating-community">${travelEsc(chantCommunityLineHtml(song))}</p>
      ${chantPracticeBarHtml(song)}
      <p class="chant-copyright-notice">本页为应援口令版：只保留起句词、收句词与跟喊口令，不提供完整歌词。完整歌词请支持正版音源。</p>
      <div class="chant-detail-tools">
        <div class="chant-detail-legend">红色加粗文字为需要应援部分</div>
        <button type="button" class="chant-only-call-btn" id="chant-only-call-toggle" aria-pressed="false" onclick="toggleChantOnlyCall()">只看要喊的</button>
      </div>
      <div class="chant-lyrics">${chantLinesHtml(song)}</div>
      <div class="chant-detail-actions">
        <button type="button" class="chant-action-btn" onclick="copyChantLyrics('${safeId}')">📋 复制本首应援词</button>
        <button type="button" class="chant-action-btn is-primary" onclick="saveChantLongImage('${safeId}')">🖼️ 保存长图</button>
        <button type="button" class="chant-action-btn" onclick="exportChantPdf('${safeId}')">📄 导出 PDF</button>
      </div>
    </div>
  `;
  initChantPracticeBar(song);
}

function toggleChantRating(songId, stars) {
  const id = String(songId || '');
  const previous = getChantRating(id);
  const next = setChantRating(id, stars);
  const song = getChantSong(id);
  if (next) {
    const stats = chantCommunityStats(id);
    let count = stats ? stats.count : 0;
    let sum = stats ? stats.avg * stats.count : 0;
    if (previous) sum = sum - previous + next;
    else { sum += next; count += 1; }
    if (count > 0) chantRatingStats[id] = { avg: sum / count, count };
    if (typeof showToast === 'function') showToast(`已评价：${chantStarText(next)}（${next}星 · ${chantStarDesc(next)}）`);
  } else if (typeof showToast === 'function') {
    showToast('已取消本机评价');
  }
  if (next) submitChantRatingRemote(id, next);
  if (song) {
    const row = document.getElementById('chant-level-row');
    const hint = document.getElementById('chant-rating-hint');
    const community = document.getElementById('chant-rating-community');
    if (row) row.innerHTML = chantStarChipsHtml(song);
    if (hint) hint.textContent = chantRatingHintHtml(song);
    if (community) community.textContent = chantCommunityLineHtml(song);
  }
  renderChantFilterBar();
}

// ===== Word (.docx) / PDF 导入：按需懒加载解析库，不阻塞首屏 =====
let chantDocxLibPromise = null;
let chantPdfLibPromise = null;

function loadChantScriptOnce(urls, globalCheck) {
  if (typeof globalCheck === 'function' && globalCheck()) return Promise.resolve();
  const list = Array.isArray(urls) ? urls : [urls];
  if (window.ONER_LIB && ONER_LIB.loadScriptFallback) {
    return ONER_LIB.loadScriptFallback(list, null).then(() => { if (typeof globalCheck === 'function' && !globalCheck()) throw new Error('解析库加载失败'); });
  }
  return new Promise((resolve, reject) => {
    let i = 0;
    const next = () => {
      if (i >= list.length) return reject(new Error('解析库加载失败，请检查网络'));
      const src = list[i++];
      const script = document.createElement('script');
      script.src = src; script.async = true;
      script.onload = () => { if (typeof globalCheck === 'function' && !globalCheck()) return next(); resolve(); };
      script.onerror = () => { script.remove(); next(); };
      document.head.appendChild(script);
    };
    next();
  });
}
function chantVendorUrls(name, ver, file) {
  if (window.ONER_LIB) return ONER_LIB.buildUrls(name, ver, file);
  return [`https://registry.npmmirror.com/${name}/${ver}/files/${file}`, `https://unpkg.zhimg.com/${name}@${ver}/${file}`, `https://cdn.jsdelivr.net/npm/${name}@${ver}/${file}`];
}

function loadChantMammoth() {
  if (window.mammoth) return Promise.resolve(window.mammoth);
  if (!chantDocxLibPromise) {
    chantDocxLibPromise = loadChantScriptOnce(
      chantVendorUrls('mammoth', '1.8.0', 'mammoth.browser.min.js'),
      () => Boolean(window.mammoth)
    ).then(() => window.mammoth).catch(err => { chantDocxLibPromise = null; throw err; });
  }
  return chantDocxLibPromise;
}

function loadChantPdfJs() {
  if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
  if (!chantPdfLibPromise) {
    chantPdfLibPromise = loadChantScriptOnce(
      chantVendorUrls('pdfjs-dist', '3.11.174', 'build/pdf.min.js'),
      () => Boolean(window.pdfjsLib)
    ).then(async () => {
      if (window.pdfjsLib && window.pdfjsLib.GlobalWorkerOptions) {
        const urls = chantVendorUrls('pdfjs-dist', '3.11.174', 'build/pdf.worker.min.js');
        let workerSrc = urls[0];
        try {
          if (window.ONER_LIB && ONER_LIB.fetchFirst) {
            const r = await ONER_LIB.fetchFirst(urls, 'text');
            workerSrc = URL.createObjectURL(new Blob([r.data], { type: 'application/javascript' }));
          }
        } catch (e) { /* 使用首个镜像 URL */ }
        window.pdfjsLib.GlobalWorkerOptions.workerSrc = workerSrc;
      }
      return window.pdfjsLib;
    }).catch(err => { chantPdfLibPromise = null; throw err; });
  }
  return chantPdfLibPromise;
}

// 原生 ZIP 解压兜底：mammoth CDN 不可用时直接读 word/document.xml
async function chantReadZipEntry(arrayBuffer, targetName) {
  const view = new DataView(arrayBuffer);
  const u8 = new Uint8Array(arrayBuffer);
  let eocd = -1;
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65558); i -= 1) {
    if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('不是有效的 docx 文件');
  const count = view.getUint16(eocd + 10, true);
  let p = view.getUint32(eocd + 16, true);
  for (let i = 0; i < count; i += 1) {
    if (view.getUint32(p, true) !== 0x02014b50) break;
    const method = view.getUint16(p + 10, true);
    const compSize = view.getUint32(p + 20, true);
    const nameLen = view.getUint16(p + 28, true);
    const extraLen = view.getUint16(p + 30, true);
    const commentLen = view.getUint16(p + 32, true);
    const localOff = view.getUint32(p + 42, true);
    const name = new TextDecoder().decode(u8.subarray(p + 46, p + 46 + nameLen));
    if (name === targetName) {
      const localNameLen = view.getUint16(localOff + 26, true);
      const localExtraLen = view.getUint16(localOff + 28, true);
      const start = localOff + 30 + localNameLen + localExtraLen;
      const data = u8.subarray(start, start + compSize);
      if (method === 0) return new TextDecoder().decode(data);
      if (method === 8 && typeof DecompressionStream === 'function') {
        const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
        return await new Response(stream).text();
      }
      throw new Error('暂不支持该 docx 压缩格式');
    }
    p += 46 + nameLen + extraLen + commentLen;
  }
  throw new Error('docx 中未找到正文');
}

function chantDocxXmlToText(xml) {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const paras = Array.from(doc.getElementsByTagName('w:p'));
  return paras.map(p => {
    let out = '';
    Array.from(p.getElementsByTagName('w:r')).forEach(r => {
      const txt = Array.from(r.getElementsByTagName('w:t')).map(t => t.textContent).join('');
      if (!txt) return;
      const rPr = r.getElementsByTagName('w:rPr')[0];
      let emph = false;
      if (rPr) {
        const b = rPr.getElementsByTagName('w:b')[0];
        if (b && b.getAttribute('w:val') !== '0' && b.getAttribute('w:val') !== 'false') emph = true;
        const hl = rPr.getElementsByTagName('w:highlight')[0];
        if (hl && hl.getAttribute('w:val') && hl.getAttribute('w:val') !== 'none') emph = true;
        const color = rPr.getElementsByTagName('w:color')[0];
        const val = color ? String(color.getAttribute('w:val') || '').toLowerCase() : '';
        if (val && val !== 'auto' && val !== '000000' && val !== 'ffffff') emph = true;
      }
      out += emph && txt.trim() ? `[${txt}]` : txt;
    });
    return out;
  }).filter(t => t.trim()).join('\n');
}

function chantDocxHtmlPara(p) {
  let out = '';
  Array.from(p.childNodes).forEach(node => {
    if (node.nodeType === 3) { out += node.nodeValue || ''; return; }
    if (node.nodeType !== 1) return;
    const tag = node.tagName.toLowerCase();
    const style = String(node.getAttribute('style') || '');
    const emph = tag === 'strong' || tag === 'b' || /color\s*:|background|highlight/i.test(style);
    const txt = node.textContent || '';
    if (!txt) return;
    out += emph && txt.trim() ? `[${txt}]` : txt;
  });
  return out.trim();
}

async function chantParseDocx(file) {
  const arrayBuffer = await file.arrayBuffer();
  // 原生解压优先：能精确读到 w:b / w:color / w:highlight，彩色应援句不会丢标记
  try {
    const xml = await chantReadZipEntry(arrayBuffer, 'word/document.xml');
    const nativeText = chantDocxXmlToText(xml);
    if (nativeText && nativeText.trim()) return nativeText;
  } catch (e) { /* 继续走 mammoth 兜底 */ }
  const mammoth = await loadChantMammoth();
  if (!mammoth) throw new Error('无法解析该 docx 文件');
  const result = await mammoth.convertToHtml({ arrayBuffer }, {
    styleMap: ['b => strong', 'strong => strong']
  });
  const doc = new DOMParser().parseFromString(result.value || '', 'text/html');
  return Array.from(doc.querySelectorAll('p, li')).map(chantDocxHtmlPara).filter(Boolean).join('\n');
}

const CHANT_PDF_RADICAL_MAP = {
  '⺦': '丬', '⺰': '纟', '⻅': '见', '⻈': '讠', '⻉': '贝', '⻋': '车', '⻐': '钅', '⻓': '长',
  '⻔': '门', '⻙': '韦', '⻚': '页', '⻛': '风', '⻜': '飞', '⻠': '饣', '⻢': '马', '⻥': '鱼',
  '⻦': '鸟', '⻧': '卤', '⻨': '麦', '⻩': '黄', '⻪': '黾', '⻫': '齐', '⻬': '齐', '⻭': '齿',
  '⻮': '齿', '⻯': '龙', '⻰': '龙', '⻲': '龟', '⻳': '龟'
};

function chantNormalizePdfText(raw) {
  let line = String(raw || '');
  try { line = line.normalize('NFKC'); } catch (e) { /* ignore */ }
  line = line.replace(/[\u2e80-\u2eff]/g, ch => CHANT_PDF_RADICAL_MAP[ch] || ch);
  line = line.replace(/[^\S\r\n\t]+/g, ' ').trim();
  // PDF 常把每个汉字拆成独立文本项，合并汉字之间的空格（含部首区异体字）
  for (let i = 0; i < 3; i += 1) {
    line = line.replace(/([\u3400-\u9fff\u3005-\u3007\u2e80-\u2eff])[ ]+(?=[\u3400-\u9fff\u3005-\u3007\u2e80-\u2eff])/g, '$1');
  }
  const letters = line.replace(/[^A-Za-z]/g, '').toUpperCase();
  if (letters === 'TOTHETOP') return 'TO THE TOP';
  if (letters === 'ONER') return 'ONER';
  if (letters === 'ONERLAND') return 'ONERLAND';
  return line;
}

function chantCleanPdfLine(raw) {
  let line = chantNormalizePdfText(raw);
  if (!line) return '';
  if (/^[★☆✦✧✩✪✫✬✭✮✯✰·•●○◇◆\s]+$/.test(line)) return '';
  if (/^(TO\s+THE\s+TOP|ONER|ONERLAND|ONER\s*LAND|应援宝典|歌词本|歌单|目录)$/i.test(line)) return '';
  const headerLetters = line.replace(/[^A-Za-z]/g, '').toUpperCase();
  if (!/[\u3400-\u9fff]/.test(line) && /^(ONER|ONERLAND|TOTHETOP){1,3}$/.test(headerLetters) && headerLetters.length >= 4) return '';
  if (/^\d{1,3}$/.test(line)) return '';
  if (/^第?\s*\d+\s*页$/.test(line) || /^PAGE\s*\d+(\s*\/\s*\d+)?$/i.test(line)) return '';
  return line;
}

function chantCleanImportedTitle(raw) {
  let title = chantNormalizePdfText(raw);
  const quoted = title.match(/[《〈]([^》〉]+)[》〉]/);
  if (quoted) title = quoted[1];
  title = title
    .replace(/^[★☆✦✧✩✪✫✬✭✮✯✰\s]+/, '')
    .replace(/[★☆✦✧✩✪✫✬✭✮✯✰\s]+$/, '')
    .replace(/^[#＃\d０-９]+\s*[.、)）]?\s*/, '')
    .replace(/^第\s*[\d０-９]+\s*[首曲页]\s*[·:：-]?\s*/, '')
    .trim();
  return title.slice(0, 60);
}

function chantPickPdfTitle(rows) {
  const cleanRows = (rows || []).filter(row => row.text);
  if (!cleanRows.length) return '';
  const maxSize = cleanRows.reduce((max, row) => Math.max(max, Number(row.size || 0)), 0);
  let firstUsable = '';
  for (let i = 0; i < Math.min(cleanRows.length, 8); i += 1) {
    const row = cleanRows[i];
    const title = chantCleanImportedTitle(row.text);
    if (!title || title.length < 2 || title.length > 36) continue;
    if (chantLooksLikeSlogan(title)) continue;
    if (/^(歌词|应援词|应援|目录|歌单|曲目|正文)$/i.test(title)) continue;
    if (/[。；;]$/.test(title) && title.length > 12) continue;
    if (!firstUsable) firstUsable = title;
    if (maxSize && Number(row.size || 0) >= maxSize * 0.82) return title;
  }
  return firstUsable;
}

// 兜底清洗：一行里用 4 个以上空格 / 制表符并列的左右歌词，拆成上下两行
function chantSplitParallelText(text) {
  const out = [];
  String(text || '').split(/\r?\n/).forEach(line => {
    const parts = String(line).split(/\t+|[ \u3000]{4,}/).map(part => part.trim()).filter(Boolean);
    if (parts.length > 1) out.push(...parts);
    else out.push(line);
  });
  return out.join('\n');
}

function splitChantFormParallelLines() {
  const ta = document.getElementById('chant-form-content');
  if (!ta) return;
  const before = String(ta.value || '');
  const after = chantSplitParallelText(before);
  if (after === before) {
    if (typeof showToast === 'function') showToast('未检测到需要拆分的并列行');
    return;
  }
  const beforeLines = before.split(/\r?\n/).length;
  const afterLines = after.split(/\r?\n/).length;
  ta.value = after;
  ta.dispatchEvent(new Event('input', { bubbles: true }));
  if (typeof showToast === 'function') showToast(`✅ 已拆分并列行：${beforeLines} 行 → ${afterLines} 行`);
}

// ================= 🧹 PDF 歌词断行清洗 / 成员唱段快捷标记 =================
let chantMergeUndoValue = null;

function chantIsSpeakerLine(line) {
  return /^\s*(?:[\[【]\s*(?:岳|洋|灵|合|岳岳|木子洋|灵超|ONER|全员|合唱)\s*[\]】]|(?:岳岳|木子洋|灵超|合唱|全员|应援口号)\s*[:：])/.test(String(line || ''));
}

function chantMergeJoinNeedsSpace(prev, next) {
  const a = String(prev || '').slice(-1);
  const b = String(next || '').charAt(0);
  return /[A-Za-z0-9,.;:'"!?)\]]/.test(a) && /[A-Za-z0-9('"\[]/.test(b);
}

function chantMergeBrokenLines(text) {
  const lines = String(text || '').replace(/\r\n?/g, '\n').split('\n');
  const endsSentence = value => /[。！？!?…~～.、,，;；：:”"』」）)]\s*$/.test(String(value || '').trim());
  const out = [];
  lines.forEach(raw => {
    const line = String(raw || '')
      .replace(/\u00a0|\u200b|\ufeff/g, ' ')
      .replace(/[ \t]+/g, ' ')
      .trim();
    if (!line) {
      if (out.length && out[out.length - 1] !== '') out.push('');
      return;
    }
    const prev = out.length ? out[out.length - 1] : '';
    const mergeable = prev && prev !== ''
      && !chantIsSpeakerLine(prev)
      && !chantIsSpeakerLine(line)
      && !endsSentence(prev)
      && prev.length <= 24;
    if (mergeable) {
      out[out.length - 1] = prev + (chantMergeJoinNeedsSpace(prev, line) ? ' ' : '') + line;
    } else {
      out.push(line);
    }
  });
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

function mergeChantFormBrokenLines(silent) {
  const ta = document.getElementById('chant-form-content');
  if (!ta) return 0;
  const before = String(ta.value || '');
  const after = chantMergeBrokenLines(before);
  if (after === before) {
    if (!silent && typeof showToast === 'function') showToast('未检测到需要合并的断行');
    return 0;
  }
  chantMergeUndoValue = before;
  const beforeLines = before.split('\n').filter(l => l.trim()).length;
  const afterLines = after.split('\n').filter(l => l.trim()).length;
  ta.value = after;
  ta.dispatchEvent(new Event('input', { bubbles: true }));
  const undo = document.getElementById('chant-merge-undo-btn');
  if (undo) undo.classList.remove('hidden');
  if (!silent && typeof showToast === 'function') showToast(`✅ 已合并断行：${beforeLines} 行 → ${afterLines} 行`);
  return beforeLines - afterLines;
}
window.mergeChantFormBrokenLines = mergeChantFormBrokenLines;

function undoChantMergeBrokenLines() {
  const ta = document.getElementById('chant-form-content');
  if (!ta || chantMergeUndoValue == null) return;
  ta.value = chantMergeUndoValue;
  chantMergeUndoValue = null;
  ta.dispatchEvent(new Event('input', { bubbles: true }));
  document.getElementById('chant-merge-undo-btn')?.classList.add('hidden');
  if (typeof showToast === 'function') showToast('已还原到合并前的歌词');
}
window.undoChantMergeBrokenLines = undoChantMergeBrokenLines;

// 成员唱段标签：插入到当前光标所在行行首
function insertChantSpeakerTag(tag) {
  const ta = document.getElementById('chant-form-content');
  if (!ta) return;
  const marker = String(tag || '').trim();
  if (!marker) return;
  const value = String(ta.value || '');
  const pos = typeof ta.selectionStart === 'number' ? ta.selectionStart : value.length;
  const lineStart = value.lastIndexOf('\n', Math.max(0, pos - 1)) + 1;
  const lineEndIdx = value.indexOf('\n', pos);
  const lineEnd = lineEndIdx === -1 ? value.length : lineEndIdx;
  const lineText = value.slice(lineStart, lineEnd);
  const prefix = `${marker} `;
  if (lineText.startsWith(prefix) || lineText.startsWith(marker)) {
    ta.focus();
    return;
  }
  const next = value.slice(0, lineStart) + prefix + value.slice(lineStart);
  ta.value = next;
  ta.focus();
  const caret = pos + prefix.length;
  try { ta.setSelectionRange(caret, caret); } catch (e) { /* ignore */ }
  ta.dispatchEvent(new Event('input', { bubbles: true }));
}
window.insertChantSpeakerTag = insertChantSpeakerTag;

// 复杂图片版歌词：一键复制 AI 整理提示词
const CHANT_AI_FORMAT_PROMPT = '请把下面这张应援歌词图片整理成纯文本歌词：按主歌/副歌空行分段；演唱者标记统一写成 [岳] / [洋] / [灵] / [合]，放在对应行行首；应援口号用 [ ] 括起；不要添加任何解释说明，只输出歌词正文。';
function copyChantAiPrompt() {
  const text = CHANT_AI_FORMAT_PROMPT;
  const done = () => { if (typeof showToast === 'function') showToast('📋 已复制 AI 整理歌词指令，可直接发给 AI'); };
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(done).catch(() => fallbackChantCopy(text, done));
  } else {
    fallbackChantCopy(text, done);
  }
}
function fallbackChantCopy(text, done) {
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
    done();
  } catch (e) {
    if (typeof toastError === 'function') toastError('复制失败，请手动选择提示词复制');
  }
}
window.copyChantAiPrompt = copyChantAiPrompt;

window.splitChantFormParallelLines = splitChantFormParallelLines;

function chantVideoEditorRowHtml(label, url, startSeconds) {
  const startValue = startSeconds == null || startSeconds === '' ? '' : String(startSeconds);
  return `<div class="chant-video-edit-row" data-chant-video-row>
    <input class="chant-form-input chant-video-name" type="text" maxlength="24" placeholder="版本名称（默认教学版，可自由修改）" value="${travelEsc(label || '')}" />
    <input class="chant-form-input chant-video-link" type="text" placeholder="B 站视频链接（支持 ?p= 或 ?t=）" value="${travelEsc(url || '')}" onblur="normalizeChantVideoInput(this)" />
    <input class="chant-form-input chant-video-row-time" type="text" inputmode="text" placeholder="起始 01:25 / 85" title="该视频独立起始时间，留空从 0 秒开始" value="${travelEsc(startValue)}" />
    <button type="button" class="chant-video-remove" title="删除这一行" onclick="removeChantVideoRow(this)">✕</button>
  </div>`;
}

function normalizeChantVideoInput(input) {
  if (!input || typeof normalizeMediaUrl !== 'function') return;
  const normalized = normalizeMediaUrl(input.value);
  if (normalized && normalized !== input.value) input.value = normalized;
}
window.normalizeChantVideoInput = normalizeChantVideoInput;

function chantVideoEditorRowsHtml(raw) {
  const entries = chantVideoEntries(raw);
  const rows = entries.length ? entries : [{ label: DEFAULT_CHANT_VERSION, url: '' }];
  return rows.map((entry, index) => chantVideoEditorRowHtml(
    entry.label || (index === 0 ? DEFAULT_CHANT_VERSION : ''),
    entry.url,
    chantVideoStartFromUrl(entry.url)
  )).join('');
}

function appendChantVideoRow() {
  const box = document.getElementById('chant-form-video-rows');
  if (!box) return;
  box.insertAdjacentHTML('beforeend', chantVideoEditorRowHtml('', ''));
  const rows = box.querySelectorAll('[data-chant-video-row]');
  const last = rows[rows.length - 1];
  const input = last ? last.querySelector('.chant-video-name') : null;
  if (input) input.focus();
}
window.appendChantVideoRow = appendChantVideoRow;

function removeChantVideoRow(btn) {
  const row = btn && btn.closest ? btn.closest('[data-chant-video-row]') : null;
  if (row) row.remove();
  const box = document.getElementById('chant-form-video-rows');
  if (box && !box.querySelector('[data-chant-video-row]')) {
    box.insertAdjacentHTML('beforeend', chantVideoEditorRowHtml('', ''));
  }
}
window.removeChantVideoRow = removeChantVideoRow;

function serializeChantVideoRows() {
  const box = document.getElementById('chant-form-video-rows');
  const hidden = document.getElementById('chant-form-video');
  if (!box) return hidden ? String(hidden.value || '') : '';
  const lines = [];
  box.querySelectorAll('[data-chant-video-row]').forEach(row => {
    const labelEl = row.querySelector('.chant-video-name');
    const urlEl = row.querySelector('.chant-video-link');
    const timeEl = row.querySelector('.chant-video-row-time');
    const label = String(labelEl ? labelEl.value : '').trim().replace(/[|｜]/g, '').slice(0, 24);
    const url = typeof normalizeMediaUrl === 'function'
      ? normalizeMediaUrl(urlEl ? urlEl.value : '')
      : String(urlEl ? urlEl.value : '').trim();
    if (urlEl && url && urlEl.value !== url) urlEl.value = url;
    const rawTime = String(timeEl ? timeEl.value : '').trim();
    const startSeconds = rawTime ? parseTimestampToSeconds(rawTime) : 0;
    if (timeEl) {
      const invalid = Boolean(rawTime && startSeconds === null);
      timeEl.classList.toggle('is-invalid', invalid);
      if (invalid) timeEl.dataset.invalid = '1';
      else delete timeEl.dataset.invalid;
    }
    if (!url) return;
    const urlWithStart = startSeconds === null ? url : chantApplyStartTimeToUrl(url, startSeconds);
    if (urlEl && urlWithStart !== urlEl.value) urlEl.value = urlWithStart;
    const versionLabel = label || DEFAULT_CHANT_VERSION;
    lines.push(`${versionLabel}|${urlWithStart}`);
  });
  const text = lines.join('\n');
  if (hidden) hidden.value = text;
  return text;
}
window.serializeChantVideoRows = serializeChantVideoRows;

function chantApplyStartTimeToVideoText(text, seconds) {
  const raw = String(text || '');
  if (seconds == null) return raw;
  const start = Number(seconds);
  if (!Number.isFinite(start) || start < 0) return raw;
  const first = chantVideoEntries(raw)[0];
  if (!first) return raw;
  const nextUrl = chantApplyStartTimeToUrl(first.url, start);
  let replaced = false;
  return raw.split(/\r?\n/).map(line => {
    if (!replaced && line.includes(first.url)) {
      replaced = true;
      return line.replace(first.url, nextUrl);
    }
    return line;
  }).join('\n');
}
window.chantApplyStartTimeToVideoText = chantApplyStartTimeToVideoText;

// PDF 双栏检测：文本项 X 跨度中间存在明显纵向空白带时，返回左右分栏的切割点
function chantDetectPdfColumnSplit(items) {
  if (!Array.isArray(items) || items.length < 6) return null;
  const spans = items
    .map(item => {
      const x = Number(item.x || 0);
      const h = Math.max(Number(item.height || 0), 4);
      const w = Math.max(h * 0.55 * String(item.str || '').length, h * 0.6);
      return { start: x, end: x + w };
    })
    .sort((a, b) => a.start - b.start);
  const minX = spans[0].start;
  const maxX = spans.reduce((max, s) => Math.max(max, s.end), spans[0].end);
  const width = maxX - minX;
  if (width <= 0) return null;
  let cursor = spans[0].end;
  let best = null;
  for (let i = 1; i < spans.length; i += 1) {
    const s = spans[i];
    if (s.start > cursor) {
      const gap = s.start - cursor;
      const center = (cursor + s.start) / 2;
      const ratio = (center - minX) / width;
      if (ratio >= 0.3 && ratio <= 0.7 && gap > Math.max(width * 0.06, 16) && (!best || gap > best.gap)) {
        best = { split: center, gap };
      }
    }
    cursor = Math.max(cursor, s.end);
  }
  return best ? best.split : null;
}

function chantBuildPdfRows(items) {
  const rows = [];
  (items || []).forEach(item => {
    if (!item || !String(item.str || '').trim()) return;
    let row = rows.find(r => Math.abs(r.y - item.y) <= 3);
    if (!row) { row = { y: item.y, items: [], size: 0 }; rows.push(row); }
    row.items.push(item);
    row.size = Math.max(row.size, Number(item.height || 0));
  });
  rows.sort((a, b) => b.y - a.y);
  return rows.map(row => {
    const sorted = row.items.sort((a, b) => a.x - b.x);
    let joined = '';
    sorted.forEach((it, idx) => {
      if (idx > 0) {
        // 同一水平线上左右两段相距很远：保留制表符，交给并行列拆分兜底
        const gap = it.x - sorted[idx - 1].x;
        joined += gap > Math.max(row.size * 2.2, 18) ? '\t' : ' ';
      }
      joined += it.str;
    });
    const text = joined
      .replace(/([\u4e00-\u9fa5])[ \t]+(?=[\u4e00-\u9fa5])/g, '$1')
      .replace(/[ \t]{2,}/g, '\t')
      .replace(/\t+/g, '\t')
      .trim();
    return { text: chantCleanPdfLine(text), size: row.size, y: row.y };
  }).filter(row => row.text);
}

// 多页 PDF：逐页独立解析成歌曲草稿，绝不把整本混成一条
async function chantParsePdfPages(file) {
  const pdfjs = await loadChantPdfJs();
  if (!pdfjs) throw new Error('PDF 解析库未就绪');
  const buffer = await file.arrayBuffer();
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(buffer) }).promise;
  const pages = [];
  const total = Math.min(pdf.numPages, 60);
  for (let i = 1; i <= total; i += 1) {
    const page = await pdf.getPage(i);
    const textContent = await page.getTextContent();
    const items = [];
    (textContent.items || []).forEach(item => {
      if (!item || !String(item.str || '').trim()) return;
      const tr = item.transform || [];
      items.push({
        x: Number(tr[4] || 0),
        y: Number(tr[5] || 0),
        str: String(item.str),
        height: Number(item.height || 0)
      });
    });
    if (!items.length) continue;
    // 双栏页面：严格先左栏从上到下，再右栏从上到下，绝不按同一水平线拼接
    const splitX = chantDetectPdfColumnSplit(items);
    const columnSets = splitX == null
      ? [items]
      : [items.filter(it => it.x + 1 < splitX), items.filter(it => it.x + 1 >= splitX)];
    const cleanedRows = columnSets.flatMap(set => chantBuildPdfRows(set));
    if (!cleanedRows.length) continue;

    const title = chantPickPdfTitle(cleanedRows);
    const titleIndex = cleanedRows.findIndex(row => chantCleanImportedTitle(row.text) === title);
    const bodyRows = cleanedRows.filter((row, idx) => idx !== titleIndex && row.text);
    const content = chantNormalizeImportedText(chantSplitParallelText(bodyRows.map(row => row.text).join('\n')));
    if (!content.trim()) continue;
    pages.push({
      pageNo: i,
      title: title || `第 ${i} 页曲目`,
      content
    });
  }
  return pages;
}


function chantMemberNameCount(text) {
  return CHANT_MEMBER_ALIASES.filter(item => new RegExp(item.alias, 'i').test(text)).length;
}

const CHANT_IMPORT_TOKEN_RE = /O[\s\-－]*N[\s\-－]*E[\s\-－]*R(?![A-Za-z])|PINKRAY(?![A-Za-z])|KWIN(?![A-Za-z])|D[\s\-－]*I[\s\-－]*D[\s\-－]*I(?![A-Za-z])|岳明辉|木子洋|灵超鹅|灵超|李振洋|李英超|万能人/gi;

function chantTokenMatches(text) {
  const re = new RegExp(CHANT_IMPORT_TOKEN_RE.source, 'gi');
  const matches = [];
  let m;
  while ((m = re.exec(text))) {
    if (m[0]) matches.push({ start: m.index, end: m.index + m[0].length, text: m[0] });
  }
  return matches;
}

function chantLooksLikeSlogan(line) {
  const text = String(line || '').trim();
  if (!text || /[\[\]【】]/.test(text)) return false;
  if (text.length > 50) return false;
  const compact = text.replace(/[\s\-·・_—–－]/g, '');
  const matches = chantTokenMatches(text);
  const memberCount = chantMemberNameCount(compact);
  const hasGroup = /ONER/i.test(compact);
  const hasFandom = /万能人|万能人们/.test(compact);
  const hasCheer = /(hey|oh|go|come\s*on|加油|应援)/i.test(text);
  const repeated = matches.length >= 2;
  const stripped = compact
    .toUpperCase()
    .replace(/ONER|PINKRAY|KWIN|DIDI|岳明辉|木子洋|灵超鹅|灵超|李振洋|李英超|万能人/g, '')
    .replace(/[!！?？,，、.。~～…\s]/g, '');
  const nameOnly = stripped.length <= 2 && (hasGroup || memberCount > 0 || hasFandom);
  return (hasGroup && memberCount >= 1)
    || memberCount >= 2
    || hasFandom
    || ((hasGroup || memberCount >= 1 || hasFandom) && (hasCheer || /[!！]/.test(text) || nameOnly || repeated))
    || nameOnly;
}

// 混合歌词行只包裹真正的人名 / 口号片段，避免整行歌词都被染红
function chantWrapDetectedChants(line) {
  const text = String(line || '').trim();
  if (!text || /[\[\]【】]/.test(text)) return text;
  const matches = chantTokenMatches(text);
  if (!matches.length) return text;
  const merged = [];
  matches.forEach(match => {
    const last = merged[merged.length - 1];
    if (last && /^[\s!！?？、,，.。~～…·・-]*$/.test(text.slice(last.end, match.start))) {
      last.end = match.end;
      last.text = text.slice(last.start, last.end);
    } else {
      merged.push({ ...match });
    }
  });
  merged.forEach(m => {
    while (m.end < text.length && /[!！?？~～…]/.test(text[m.end])) m.end += 1;
    m.text = text.slice(m.start, m.end);
  });
  const leftover = merged.reduce((acc, m, idx) => {
    const prevEnd = idx === 0 ? 0 : merged[idx - 1].end;
    return acc + text.slice(prevEnd, m.start);
  }, '') + text.slice(merged[merged.length - 1].end);
  if (!leftover.replace(/[\s!！?？、,，.。~～…·・-]/g, '')) {
    return `[${text}]`;
  }
  let out = '';
  let cursor = 0;
  merged.forEach(m => {
    out += text.slice(cursor, m.start);
    out += `[${text.slice(m.start, m.end).trim()}]`;
    cursor = m.end;
  });
  out += text.slice(cursor);
  return out;
}

// 把识别出的纯文本规范成 [应援内容] 结构
function chantNormalizeImportedText(text) {
  return String(text || '')
    .split(/\r?\n/)
    .map(raw => {
      let line = String(raw || '')
        .replace(/^[\s　]+|[\s　]+$/g, '')
        .replace(/(?:\(|（)\s*(?:应援|喊|口号)\s*[:：]\s*([^)）]+)(?:\)|）)/gi, '[$1]')
        .replace(/^(?:应援|喊|口号)\s*[:：]\s*(.+)$/i, '[$1]')
        .replace(/\s+/g, ' ');
      if (!line) return '';
      line = chantNormalizePdfText(line);
      if (!/[\[\]【】]/.test(line) && chantLooksLikeSlogan(line)) line = chantWrapDetectedChants(line);
      return line;
    })
    .filter(Boolean)
    .join('\n');
}

function chantApplyImportedText(text) {
  const normalized = chantNormalizeImportedText(text);
  const lines = normalized.split('\n').filter(Boolean);
  if (!lines.length) throw new Error('未提取到可用文字');
  const titleEl = document.getElementById('chant-form-title');
  const contentEl = document.getElementById('chant-form-content');
  let bodyLines = lines.slice();
  if (titleEl && !titleEl.value.trim() && lines.length > 1) {
    const first = lines[0];
    if (first.length <= 30 && !/[\[\]【】]/.test(first) && !chantLooksLikeSlogan(first)) {
      titleEl.value = first.replace(/^[#＃\d０-９.、\s]+/, '').trim();
      bodyLines = lines.slice(1);
    }
  }
  if (contentEl) {
    contentEl.value = bodyLines.join('\n');
    try {
      chantMergeUndoValue = contentEl.value;
      const merged = chantMergeBrokenLines(contentEl.value);
      if (merged && merged !== contentEl.value) {
        contentEl.value = merged;
        document.getElementById('chant-merge-undo-btn')?.classList.remove('hidden');
      } else {
        chantMergeUndoValue = null;
      }
    } catch (e) { /* 合并失败不影响已识别的原文 */ }
  }
  if (typeof showToast === 'function') showToast('已识别并填入正文，断行已自动合并，可核对微调后保存');
}

async function handleChantImportFile(input) {
  const file = input && input.files && input.files[0];
  if (!file) return;
  const name = String(file.name || '').toLowerCase();
  if (!/\.(docx|pdf)$/.test(name)) {
    if (typeof toastError === 'function') toastError('仅支持 .docx 或 .pdf 文件');
    input.value = '';
    return;
  }
  const btn = document.getElementById('chant-import-btn');
  const label = btn ? btn.textContent : '';
  if (btn) { btn.disabled = true; btn.textContent = '⏳ 正在解析…'; }
  try {
    if (name.endsWith('.pdf')) {
      const pages = await chantParsePdfPages(file);
      if (!pages.length) throw new Error('未提取到可用歌词');
      if (pages.length > 1) {
        chantShowImportPreview(pages);
      } else {
        chantApplyImportedText(`${pages[0].title}\n${pages[0].content}`);
      }
    } else {
      const text = await chantParseDocx(file);
      chantApplyImportedText(text);
    }
  } catch (e) {
    if (typeof toastError === 'function') toastError(`解析失败：${e && e.message ? e.message : '请检查文件或网络后重试'}`);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = label || '📄 导入 Word / PDF 自动识别'; }
    input.value = '';
  }
}

// ===== 多页 PDF 拆分预览 / 批量入库 =====
function chantImportPreviewHtml() {
  if (!chantImportDrafts.length) return '';
  const selected = chantImportDrafts.filter(d => d.selected).length;
  return `
    <div class="chant-import-preview">
      <div class="chant-import-preview-head">
        <div class="chant-import-preview-title">📚 逐页拆分确认</div>
        <div class="chant-import-preview-sub">共识别出 <b>${chantImportDrafts.length}</b> 首歌曲，每页对应 1 首 · 已选 <b>${selected}</b> 首</div>
      </div>
      <div class="chant-import-album">
        <div class="chant-import-album-label">💿 专辑 Tag（批量统一归类，可新建）</div>
        ${chantAlbumTagPickerHtml('batch', '')}
      </div>
      <div class="chant-import-preview-list">
        ${chantImportDrafts.map((draft, idx) => `
          <label class="chant-import-draft ${draft.selected ? 'is-selected' : ''}">
            <input type="checkbox" class="chant-import-draft-check" ${draft.selected ? 'checked' : ''}
              onchange="toggleChantImportDraft(${idx}, this.checked)" />
            <span class="chant-import-draft-page">P${draft.pageNo}</span>
            <input type="text" class="chant-import-draft-title" maxlength="60" value="${travelEsc(draft.title)}"
              placeholder="第 ${draft.pageNo} 页曲名"
              oninput="updateChantImportDraftTitle(${idx}, this.value)" />
            <span class="chant-import-draft-meta">${draft.content.split('\n').length} 行 · ${draft.content.length} 字</span>
          </label>`).join('')}
      </div>
      <div class="chant-import-preview-actions">
        <button type="button" class="chant-action-btn is-primary" id="chant-batch-btn" onclick="submitChantBatchImport()">✅ 批量导入全部歌曲</button>
        <button type="button" class="chant-action-btn" onclick="clearChantImportDrafts()">✕ 取消拆分</button>
      </div>
    </div>`;
}

function chantShowImportPreview(pages) {
  chantImportDrafts = (pages || []).map(page => ({
    pageNo: Number(page.pageNo || 0),
    title: String(page.title || '').trim(),
    content: String(page.content || '').trim(),
    selected: true
  }));
  if (chantState.editorId === null) chantState.editorId = '';
  renderChantPage();
  const editor = document.getElementById('chant-editor-view');
  if (editor && typeof editor.scrollIntoView === 'function') {
    try { editor.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) { /* ignore */ }
  }
  if (typeof showToast === 'function') showToast(`已按页拆分出 ${chantImportDrafts.length} 首歌曲，请核对后批量导入`);
}

function updateChantImportDraftTitle(index, value) {
  const draft = chantImportDrafts[index];
  if (!draft) return;
  draft.title = String(value || '');
}

function toggleChantImportDraft(index, checked) {
  const draft = chantImportDrafts[index];
  if (!draft) return;
  draft.selected = Boolean(checked);
  const row = document.querySelectorAll('.chant-import-draft')[index];
  if (row) row.classList.toggle('is-selected', draft.selected);
  const sub = document.querySelector('.chant-import-preview-sub');
  if (sub) {
    const selected = chantImportDrafts.filter(d => d.selected).length;
    sub.innerHTML = `共识别出 <b>${chantImportDrafts.length}</b> 首歌曲，每页对应 1 首 · 已选 <b>${selected}</b> 首`;
  }
}

function clearChantImportDrafts() {
  chantImportDrafts = [];
  renderChantPage();
}

async function chantBatchCreateOne(draft, category, album) {
  const payload = {
    title: String(draft.title || '').trim().slice(0, 60),
    category,
    album: String(album || '').trim().slice(0, 80),
    video_url: '',
    audio_url: '',
    content: String(draft.content || '').trim()
  };
  const remote = await chantAdminWrite('createChant', '', payload);
  if (!remote.ok) return { ok: false, error: remote.error };

  const rows = Array.isArray(remote.data) ? remote.data : (remote.data ? [remote.data] : []);
  const saved = rows.length ? normalizeChantRecord(rows[0]) : null;
  if (!saved || !saved.id) return { ok: false, error: '云端未返回新建记录，请刷新后核对' };

  const idx = chantRemoteSongs.findIndex(s => s.id === saved.id);
  if (idx >= 0) chantRemoteSongs[idx] = saved;
  else chantRemoteSongs.push(saved);
  return { ok: true, remote: true, record: saved };
}

async function submitChantBatchImport() {
  if (!chantIsAdmin()) {
    if (typeof toastError === 'function') toastError('管理员状态已失效，请重新解锁');
    return;
  }
  if (typeof adminProxyHasAuth === 'function' && !adminProxyHasAuth()) {
    if (typeof toastError === 'function') toastError('管理员登录态已失效，请重新解锁管理员密码后再写入云端');
    return;
  }
  const categoryEl = document.querySelector('input[name="chant-category"]:checked');
  const category = categoryEl ? String(categoryEl.value || '') : '';
  const albumEl = document.getElementById('chant-batch-album');
  const album = String(albumEl ? albumEl.value : '').trim();
  if (!CHANT_CATEGORIES.includes(category)) {
    if (typeof toastError === 'function') toastError('请先选择分类归属');
    return;
  }
  const drafts = chantImportDrafts.filter(d => d.selected);
  if (!drafts.length) {
    if (typeof toastError === 'function') toastError('请至少勾选一首歌曲');
    return;
  }
  const invalid = drafts.find(d => !String(d.title || '').trim() || !String(d.content || '').trim());
  if (invalid) {
    if (typeof toastError === 'function') toastError(`第 ${invalid.pageNo} 页缺少歌名或正文，请补充后再导入`);
    return;
  }
  const btn = document.getElementById('chant-batch-btn');
  const label = btn ? btn.textContent : '';
  if (btn) { btn.disabled = true; btn.textContent = '⏳ 正在批量入库…'; }

  let remoteCount = 0;
  const failures = [];
  const failedDrafts = [];
  try {
    for (const draft of drafts) {
      const saved = await chantBatchCreateOne(draft, category, album);
      if (saved.ok) remoteCount += 1;
      else {
        failedDrafts.push(draft);
        failures.push(`第 ${draft.pageNo} 页《${draft.title}》：${saved.error || '云端写入失败'}`);
      }
    }
    chantImportDrafts = failedDrafts;
    chantState.editorId = null;
    chantState.activeId = '';
    renderChantPage();
    if (failures.length) {
      if (typeof toastError === 'function') {
        toastError(`已入库 ${remoteCount} 首，失败 ${failures.length} 首：${failures[0]}`, 8000);
      }
    } else if (typeof showToast === 'function') {
      showToast(`✅ 已批量导入 ${remoteCount} 首歌曲到 Supabase 云端`);
    }
  } catch (e) {
    if (typeof toastError === 'function') toastError(`批量导入失败：${e && e.message ? e.message : '请稍后重试'}`);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = label || '✅ 批量导入全部歌曲'; }
  }
}

// ===== 专辑 Tag 选择器（编辑表单 / 多页 PDF 批量预览共用）=====
function chantAlbumChipHtml(tag, selected, scope) {
  return `<button type="button" class="chant-album-chip ${selected ? 'is-active' : ''}" data-album-tag="${travelEsc(tag)}" onclick="chantSelectAlbumTag('${scope}', this.dataset.albumTag)">💿 ${travelEsc(tag)}</button>`;
}

function chantAlbumTagPickerHtml(scope, selected) {
  const tags = getAvailableAlbumTags();
  const value = normalizeChantAlbumLabel(selected || '');
  const hiddenId = scope === 'batch' ? 'chant-batch-album' : 'chant-form-album';
  return `
    <div class="chant-album-tags" id="chant-album-tags-${scope}">
      ${tags.map(tag => chantAlbumChipHtml(tag, tag === value, scope)).join('')}
      <button type="button" class="chant-album-add" onclick="toggleChantAlbumCreate('${scope}')">+ 新建专辑Tag</button>
    </div>
    <div class="chant-album-create hidden" id="chant-album-create-${scope}">
      <input type="text" class="chant-album-create-input" id="chant-new-album-input-${scope}" maxlength="80"
        placeholder="输入新专辑 Tag" onkeydown="if(event.key==='Enter'){event.preventDefault();confirmChantAlbumTag('${scope}');}" />
      <button type="button" class="chant-album-create-confirm" onclick="confirmChantAlbumTag('${scope}')">确认</button>
      <button type="button" class="chant-album-create-cancel" onclick="toggleChantAlbumCreate('${scope}', false)">取消</button>
    </div>
    <input type="hidden" id="${hiddenId}" value="${travelEsc(value)}" />`;
}

function chantSelectAlbumTag(scope, tag) {
  const hidden = document.getElementById(scope === 'batch' ? 'chant-batch-album' : 'chant-form-album');
  if (!hidden) return;
  const value = String(tag || '').trim();
  const next = hidden.value === value ? '' : value;
  hidden.value = next;
  const wrap = document.getElementById(`chant-album-tags-${scope}`);
  if (!wrap) return;
  wrap.querySelectorAll('[data-album-tag]').forEach(chip => {
    chip.classList.toggle('is-active', chip.dataset.albumTag === next);
  });
}

function toggleChantAlbumCreate(scope, force) {
  const row = document.getElementById(`chant-album-create-${scope}`);
  if (!row) return;
  const show = typeof force === 'boolean' ? force : row.classList.contains('hidden');
  row.classList.toggle('hidden', !show);
  if (show) {
    const input = document.getElementById(`chant-new-album-input-${scope}`);
    if (input) setTimeout(() => input.focus(), 20);
  }
}

function confirmChantAlbumTag(scope) {
  if (!chantIsAdmin()) {
    if (typeof toastError === 'function') toastError('请先解锁管理员口令后再新建专辑 Tag');
    return;
  }
  const input = document.getElementById(`chant-new-album-input-${scope}`);
  const tag = normalizeChantAlbumLabel(input ? input.value : '').slice(0, 80);
  if (!tag) {
    if (typeof toastError === 'function') toastError('请输入专辑 Tag 名称');
    if (input) input.focus();
    return;
  }
  saveChantAlbumTag(tag);
  const wrap = document.getElementById(`chant-album-tags-${scope}`);
  if (wrap) {
    const exists = Array.from(wrap.querySelectorAll('[data-album-tag]')).some(chip => chip.dataset.albumTag === tag);
    if (!exists) {
      const add = wrap.querySelector('.chant-album-add');
      if (add) add.insertAdjacentHTML('beforebegin', chantAlbumChipHtml(tag, false, scope));
    }
  }
  chantSelectAlbumTag(scope, tag);
  if (input) input.value = '';
  toggleChantAlbumCreate(scope, false);
  if (typeof showToast === 'function') showToast(`已新建并选中专辑 Tag「${tag}」`);
}

// ===== 新增 / 编辑表单 =====
function renderChantEditor(songId) {
  const box = document.getElementById('chant-editor-view');
  if (!box) return;
  if (!chantIsAdmin()) { box.innerHTML = ''; return; }
  const isEdit = Boolean(songId);
  const song = isEdit ? getChantSong(songId) : null;
  if (isEdit && !song) {
    box.innerHTML = `<div class="chant-empty">这首应援词可能已被删除，请返回列表刷新。</div>`;
    return;
  }
  const category = song ? song.category : CHANT_CATEGORIES[0];
  box.innerHTML = `${chantImportPreviewHtml()}
    <form class="chant-editor-card" onsubmit="event.preventDefault(); submitChantEditor();">
      <div class="chant-detail-head">
        <button type="button" class="chant-back-btn" onclick="closeChantEditor()">← 返回列表</button>
        <span class="chant-detail-tip">${isEdit ? '✏️ 编辑应援词' : '+ 新增应援词'}</span>
      </div>
      <div class="chant-import-row">
        <button type="button" class="chant-import-btn" id="chant-import-btn" onclick="document.getElementById('chant-import-file').click()">📄 导入 Word / PDF 自动识别</button>
        <input type="file" id="chant-import-file" class="chant-import-file" accept=".docx,.pdf,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onchange="handleChantImportFile(this)" />
        <span class="chant-import-tip">自动提取文字与加粗应援句，可再手动微调</span>
      </div>
      <div class="chant-form-row">
        <label class="chant-form-label" for="chant-form-title">歌曲名称 <span class="chant-req">*</span></label>
        <input id="chant-form-title" class="chant-form-input" type="text" maxlength="60" required
          placeholder="如：九天狂龙" value="${song ? travelEsc(song.title) : ''}" />
      </div>
      <div class="chant-form-row">
        <span class="chant-form-label">分类归属 <span class="chant-req">*</span></span>
        <div class="chant-form-radios">
          ${CHANT_CATEGORIES.map(cat => `<label class="chant-radio">
            <input type="radio" name="chant-category" value="${cat}" ${cat === category ? 'checked' : ''} />
            <span>${cat}</span>
          </label>`).join('')}
        </div>
      </div>
      <div class="chant-form-row">
        <span class="chant-form-label">所属专辑 Tag</span>
        ${chantAlbumTagPickerHtml('editor', song ? song.album : '')}
      </div>
      <div class="chant-form-row">
        <span class="chant-form-label">官方应援视频</span>
        <div id="chant-form-video-rows" class="chant-video-edit-rows">${chantVideoEditorRowsHtml(song ? song.video : '')}</div>
        <textarea id="chant-form-video" class="hidden" aria-hidden="true">${song ? travelEsc(song.video) : ''}</textarea>
        <div class="chant-video-tools">
          <button type="button" class="chant-audio-tool" onclick="appendChantVideoRow()">+ 添加备用视频</button>
        </div>
        <p class="chant-form-tip">每行依次填：版本名称（默认教学版，可自由修改）、B 站链接、该视频独立起始时间（支持 01:25 或 85，留空从 0 秒开始）。</p>
      </div>
      <div class="chant-form-row">
        <label class="chant-form-label" for="chant-form-content">应援词正文 <span class="chant-req">*</span>
          <span class="chant-form-tip">用中括号 [ONER! ONER!] 或【岳岳!】括起来的词会套用团红渐变；岳岳 / 木子洋 / 灵超自动点亮成员专属应援色</span>
        </label>
        <div class="chant-content-toolbar">
          <button type="button" class="chant-action-btn" onclick="splitChantFormParallelLines()">🧹 一键拆分并列行</button>
          <button type="button" class="chant-action-btn" onclick="mergeChantFormBrokenLines()">🧹 智能合并断行</button>
          <button type="button" id="chant-merge-undo-btn" class="chant-action-btn hidden" onclick="undoChantMergeBrokenLines()">↩️ 还原</button>
          <span class="chant-content-toolbar-tip">PDF 栏宽导致的碎片断行可一键合并；识别后会自动合并一次，可随时还原</span>
        </div>
        <div class="chant-speaker-bar">
          <span class="chant-speaker-label">快捷唱段</span>
          <button type="button" class="chant-speaker-pill" onclick="insertChantSpeakerTag('[岳]')">[岳]</button>
          <button type="button" class="chant-speaker-pill" onclick="insertChantSpeakerTag('[洋]')">[洋]</button>
          <button type="button" class="chant-speaker-pill" onclick="insertChantSpeakerTag('[灵]')">[灵]</button>
          <button type="button" class="chant-speaker-pill" onclick="insertChantSpeakerTag('[合]')">[合]</button>
          <button type="button" class="chant-speaker-pill" onclick="insertChantSpeakerTag('[应援口号]')">（应援口号）</button>
          <button type="button" class="chant-speaker-pill chant-ai-prompt-btn" onclick="copyChantAiPrompt()">📋 复制 AI 整理歌词指令</button>
        </div>
        <textarea id="chant-form-content" class="chant-form-textarea" rows="9" required
          placeholder="示例：黑夜降临 [ONER! ONER!] 冲破迷雾 [岳岳! 木子洋! 灵超!]">${song ? travelEsc(song.content) : ''}</textarea>
      </div>
      <div class="chant-form-row">
        <label class="chant-form-label" for="chant-form-submitter">署名昵称（选填，审核通过后登上首页感谢名单）</label>
        <input id="chant-form-submitter" class="chant-form-input" type="text" maxlength="16" autocomplete="nickname"
          placeholder="不填则匿名，最多 16 字" value="${travelEsc(song && song.submitter_nickname ? song.submitter_nickname : (typeof getGuestNickname === 'function' ? getGuestNickname() : ''))}" />
      </div>
      <div class="chant-form-actions">
        <button type="submit" class="chant-action-btn is-primary">💾 保存应援词</button>
        <button type="button" class="chant-action-btn" onclick="closeChantEditor()">取消</button>
      </div>
    </form>
  `;
}

function openChantEditor(songId) {
  resetChantPractice(true);
  if (!chantIsAdmin()) {
    if (typeof toastError === 'function') toastError('请先解锁管理员口令后再编辑应援词');
    return;
  }
  chantState.editorId = songId ? String(songId) : '';
  chantState.activeId = '';
  chantImportDrafts = [];
  renderChantPage();
}

function closeChantEditor() {
  chantState.editorId = null;
  chantImportDrafts = [];
  renderChantPage();
}



async function submitChantEditor() {
  if (!chantIsAdmin()) {
    if (typeof toastError === 'function') toastError('管理员状态已失效，请重新解锁');
    return;
  }
  const titleEl = document.getElementById('chant-form-title');
  const albumEl = document.getElementById('chant-form-album');
  const videoEl = document.getElementById('chant-form-video');
  const contentEl = document.getElementById('chant-form-content');
  const submitterEl = document.getElementById('chant-form-submitter');
  const categoryEl = document.querySelector('input[name="chant-category"]:checked');
  const title = String(titleEl ? titleEl.value : '').trim();
  const content = String(contentEl ? contentEl.value : '').trim();
  const category = categoryEl ? String(categoryEl.value || '') : '';
  const album = String(albumEl ? albumEl.value : '').trim();
  serializeChantVideoRows();
  const invalidTimeEl = document.querySelector('#chant-form-video-rows .chant-video-row-time[data-invalid="1"]');
  if (invalidTimeEl) {
    if (typeof toastError === 'function') toastError('存在格式不正确的起始时间，请填 01:25 或 85（秒），留空表示从 0 秒开始');
    invalidTimeEl.focus();
    return;
  }
  let rawVideo = String(videoEl ? videoEl.value : '').trim();
  const editingIdForVideo = chantState.editorId ? String(chantState.editorId) : '';
  const editingSongForVideo = editingIdForVideo ? getChantSong(editingIdForVideo) : null;
  const originalVideo = String(editingSongForVideo && editingSongForVideo.video || '').trim();
  const hasTypedVideoRow = Array.from(document.querySelectorAll('#chant-form-video-rows .chant-video-link'))
    .some(input => String(input && input.value || '').trim());
  // 只改秒数时绝不把原视频链接覆盖为空；用户主动清空所有视频行时仍允许清除。
  if (!rawVideo && originalVideo && hasTypedVideoRow) rawVideo = originalVideo;
  const video = rawVideo;
  const submitter = typeof validateSubmitterNickname === 'function'
    ? validateSubmitterNickname(submitterEl ? submitterEl.value : '')
    : { ok: true, nickname: '' };
  if (!submitter.ok) {
    if (typeof toastError === 'function') toastError(submitter.message);
    if (submitterEl) submitterEl.focus();
    return;
  }
  if (!title) {
    if (typeof toastError === 'function') toastError('请填写歌曲名称');
    if (titleEl) titleEl.focus();
    return;
  }
  if (!CHANT_CATEGORIES.includes(category)) {
    if (typeof toastError === 'function') toastError('请选择分类归属');
    return;
  }
  if (!content) {
    if (typeof toastError === 'function') toastError('请填写应援词正文');
    if (contentEl) contentEl.focus();
    return;
  }
  const videoEntries = chantVideoEntries(video);
  if (videoEntries.some(entry => entry.url && !/^https?:\/\//i.test(entry.url))) {
    if (typeof toastError === 'function') toastError('视频链接格式不正确，请填写有效网址');
    return;
  }
  const isEdit = Boolean(chantState.editorId);
  const originalId = isEdit ? String(chantState.editorId) : '';
  const isRemoteEdit = isEdit && chantIsUuid(originalId);
  const payload = { title, category, album, video_url: video, audio_url: null, content, submitter_nickname: submitter.nickname || null };

  const remote = await chantAdminWrite(isRemoteEdit ? 'updateChant' : 'createChant', originalId, payload);
  if (!remote.ok) {
    if (typeof toastError === 'function') toastError(`保存失败：${remote.error || '云端写入失败'}`, 7000);
    return;
  }

  const rows = Array.isArray(remote.data) ? remote.data : (remote.data ? [remote.data] : []);
  let saved = rows.length ? normalizeChantRecord(rows[0]) : null;
  if (saved && !saved.video && video) saved.video = video;
  let finalId = saved && saved.id ? saved.id : originalId;
  publicDataCacheClear(CHANT_LIST_CACHE_KEY);
  if (saved && saved.id) {
    const idx = chantRemoteSongs.findIndex(s => s.id === saved.id);
    if (idx >= 0) chantRemoteSongs[idx] = saved;
    else chantRemoteSongs.push(saved);
  }

  const store = readChantLocalStore();
  if (originalId) {
    store.created = store.created.filter(r => String(r.id) !== originalId);
    delete store.overrides[originalId];
  }
  store.deleted = store.deleted.filter(x => x !== originalId && x !== finalId);
  writeChantLocalStore(store);

  if (typeof showToast === 'function') showToast(isRemoteEdit ? '应援词已更新到云端' : '应援词已新增到云端');
  chantState.editorId = null;
  chantState.activeId = finalId;
  chantImportDrafts = [];
  if (!saved || !saved.id) await loadChantSongs(true);
  const detailView = document.getElementById('chant-detail-view');
  if (detailView && detailView.dataset) delete detailView.dataset.song;
  renderChantPage();
}

async function deleteChantSong(songId, options) {
  const id = String(songId || '');
  const silent = Boolean(options && options.silent);
  if (!id) return { ok: false, error: '缺少应援词 ID' };
  if (!chantIsAdmin()) {
    if (!silent && typeof toastError === 'function') toastError('请先解锁管理员口令后再删除应援词');
    return { ok: false, error: '请先解锁管理员口令' };
  }
  const song = getChantSong(id);
  const name = song ? song.title : '';
  if (!silent && !await confirmModal(`确认彻底删除「${name || '这首'}」的应援词？删除后无法恢复。`, { okText: "删除", danger: true })) {
    return { ok: false, cancelled: true };
  }

  if (!chantIsUuid(id)) {
    const store = readChantLocalStore();
    store.created = store.created.filter(r => String(r.id) !== id);
    delete store.overrides[id];
    writeChantLocalStore(store);
    if (!silent) {
      chantState.activeId = '';
      chantState.editorId = null;
      renderChantPage();
      if (typeof showToast === 'function') showToast(`已删除本机草稿「${name}」（该记录从未上云）`);
    }
    return { ok: true, name, local: true };
  }

  let remote = { ok: false, error: '云端写入失败' };
  try {
    remote = await chantAdminWrite('deleteChant', id, {});
  } catch (e) {
    remote = { ok: false, error: e && e.message ? e.message : '云端写入失败' };
  }
  if (!remote.ok) {
    if (!silent && typeof toastError === 'function') toastError(`删除失败：${remote.error || '云端写入失败'}`, 7000);
    return { ok: false, error: remote.error || '云端写入失败' };
  }

  const store = readChantLocalStore();
  store.created = store.created.filter(r => String(r.id) !== id);
  delete store.overrides[id];
  store.deleted = store.deleted.filter(x => x !== id);
  writeChantLocalStore(store);
  chantRemoteSongs = chantRemoteSongs.filter(s => s.id !== id);
  publicDataCacheClear(CHANT_LIST_CACHE_KEY);

  const ratings = getChantRatingMap();
  if (ratings[id]) {
    delete ratings[id];
    saveChantRatingMap(ratings);
  }
  delete chantRatingStats[id];
  if (!silent) {
    chantState.activeId = '';
    chantState.editorId = null;
    renderChantPage();
    if (typeof showToast === 'function') showToast(`已从云端彻底删除「${name}」`);
  }
  return { ok: true, name };
}

// ===== 复制 / 长图 / PDF =====
function chantPlainText(song) {
  if (!song) return '';
  const head = `📣 ${song.title} · ${chantAlbumMetaText(song)}`;
  const body = song.lines.map(line => {
    const prefix = line.singer ? `${line.singer}: ` : '';
    return prefix + (line.text || line.segments.map(s => s.text).join(''));
  }).join('\n');
  return `${head}\n\n${body}\n\nONERLAND · ONER时光典藏纪念册`;
}

function copyChantLyrics(songId) {
  const song = getChantSong(songId);
  if (!song) return;
  const text = chantPlainText(song);
  const done = () => { if (typeof showToast === 'function') showToast('已复制本首应援词'); };
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(done).catch(() => fallbackCopyChant(text, done));
  } else {
    fallbackCopyChant(text, done);
  }
}

function fallbackCopyChant(text, done) {
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    if (ok && typeof done === 'function') done();
    else if (typeof toastError === 'function') toastError('复制失败，请手动选择文字复制');
  } catch (e) {
    if (typeof toastError === 'function') toastError('复制失败，请手动选择文字复制');
  }
}

// 按字符折行，保留每段的应援高亮标记
function chantWrapSegments(ctx, segments, maxWidth, fontFor) {
  const lines = [];
  let current = [];
  let currentWidth = 0;
  const pushLine = () => {
    if (current.length) lines.push(current);
    current = [];
    currentWidth = 0;
  };
  segments.forEach(seg => {
    if (typeof fontFor === 'function') ctx.font = fontFor(seg);
    const chars = Array.from(String(seg.text || ''));
    let buffer = '';
    const flush = () => {
      if (buffer) {
        current.push({ text: buffer, chant: !!seg.chant, type: seg.type || (seg.chant ? 'chant' : 'normal') });
        buffer = '';
      }
    };
    chars.forEach(ch => {
      const w = ctx.measureText(ch).width;
      if (currentWidth + w > maxWidth && (buffer || current.length)) {
        flush();
        pushLine();
      }
      buffer += ch;
      currentWidth += w;
    });
    flush();
  });
  pushLine();
  return lines.length ? lines : [[{ text: '', chant: false, type: 'normal' }]];
}

function chantRoundRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, h / 2, w / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

const CHANT_IMAGE_WIDTH = 750;
const CHANT_IMAGE_SAFE_SIDE = 4096;
const CHANT_IMAGE_SAFE_PIXELS = 12000000;
const CHANT_IMAGE_PAGE_TARGET_H = 3000;
const CHANT_IMAGE_PAGE_MIN_H = 2400;
const CHANT_IMAGE_SINGLE_BREAK_H = 3600;

// 让逻辑尺寸在 iOS Safari 的单边 4096px 与 1200 万像素红线内出图
function chantImageSafeScale(logicalW, logicalH, preferredScale) {
  const maxScale = Math.min(2, Number(preferredScale) || 2);
  for (let scale = maxScale; scale >= 0.35; scale -= 0.05) {
    const s = Math.round(scale * 100) / 100;
    const w = Math.max(1, Math.round(logicalW * s));
    const h = Math.max(1, Math.round(logicalH * s));
    if (w <= CHANT_IMAGE_SAFE_SIDE && h <= CHANT_IMAGE_SAFE_SIDE && w * h <= CHANT_IMAGE_SAFE_PIXELS) {
      return { scale: s, width: w, height: h };
    }
  }
  return null;
}

function chantImagePages() {
  if (Array.isArray(window.__chantImagePages) && window.__chantImagePages.length) {
    return window.__chantImagePages;
  }
  const legacy = String(window.__chantImageDataUrl || '');
  return legacy ? [{ dataUrl: legacy, width: 0, height: 0 }] : [];
}

function chantImageFileName(baseName, index, total) {
  const base = String(baseName || `ONERLAND-应援词-${Date.now()}`).replace(/\.png$/i, '');
  const suffix = total > 1 ? `-${index + 1}of${total}` : '';
  return `${base}${suffix}.png`;
}

// 超长歌词分页：每页按自然行边界断开，单页目标约 3000px 高（2400–3200px）
function buildChantLongImages(song) {
  if (!song) return [];
  const W = CHANT_IMAGE_WIDTH;
  const padX = 56;
  const innerW = W - padX * 2;
  const measure = document.createElement('canvas').getContext('2d');
  if (!measure) return [];

  const titleFont = '700 36px "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';
  const metaFont = '400 21px "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';
  const bodyFont = '450 28px "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';
  const bodyBoldFont = '700 28px "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';
  const singerFont = '700 20px "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';
  const legendFont = '700 19px "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';
  const fontFor = seg => ((seg && seg.chant) ? bodyBoldFont : bodyFont);
  const singerColor = type => {
    const key = String(type || '').replace('member_', '');
    return CHANT_COLOR_TOKENS[key] || CHANT_COLOR_TOKENS.groupGradient[1];
  };

  measure.font = bodyFont;
  const blocks = song.lines.map(line => {
    const wrapped = chantWrapSegments(measure, Array.isArray(line.segments) ? line.segments : [{ text: chantLinePlain(line), chant: !!line.chant, type: line.chant ? 'chant' : 'normal' }], innerW - 10, fontFor);
    const singer = String(line.singer || '');
    const gap = line.chant ? 20 : 14;
    return {
      chant: !!line.chant,
      singer,
      singerType: String(line.singerType || ''),
      wrapped,
      gap,
      isEnd: true,
      height: (singer ? 14 + 30 + 8 : 0) + wrapped.length * 46 + gap
    };
  });

  const headTop = 74;
  const metaY = headTop + 54;
  const legendY = metaY + 46;
  const bodyStart = legendY + 48;
  const bodyLineH = 46;
  const singerH = 30;
  const footerH = 72;
  const layout = { W, padX, innerW, headTop, metaY, legendY, bodyStart, bodyLineH, singerH, footerH, titleFont, metaFont, bodyFont, bodyBoldFont, singerFont, legendFont, singerColor };
  const totalBodyH = blocks.reduce((sum, b) => sum + b.height, 0);
  const singleH = bodyStart + totalBodyH + footerH;
  const needsPagination = singleH * 2 > CHANT_IMAGE_SINGLE_BREAK_H;

  let pagesBlocks = [blocks];
  let pageCount = 1;
  let scaleForLayout = 2;
  if (needsPagination) {
    const targetLogicalH = Math.floor(CHANT_IMAGE_PAGE_TARGET_H / 2);
    const minLogicalH = Math.ceil(CHANT_IMAGE_PAGE_MIN_H / 2);
    const capacity = Math.max(240, targetLogicalH - bodyStart - footerH);
    pageCount = Math.max(2, Math.ceil(totalBodyH / capacity));

    // 把超过单页容量的单行歌词拆成安全的小块，避免一页被撑爆
    const safeBlocks = [];
    blocks.forEach(block => {
      if (block.height <= capacity) { safeBlocks.push(block); return; }
      let chunk = [];
      let chunkH = block.singer ? 14 + singerH + 8 : 0;
      let firstChunk = true;
      const flushChunk = isEnd => {
        if (!chunk.length) return;
        const singer = firstChunk && block.singer ? block.singer : '';
        safeBlocks.push({
          chant: block.chant,
          singer,
          singerType: singer ? block.singerType : '',
          wrapped: chunk,
          gap: isEnd ? block.gap : 0,
          isEnd,
          height: chunkH + (isEnd ? block.gap : 0)
        });
        firstChunk = false;
        chunk = [];
        chunkH = 0;
      };
      block.wrapped.forEach(runs => {
        if (chunk.length && chunkH + bodyLineH > capacity) flushChunk(false);
        chunk.push(runs);
        chunkH += bodyLineH;
      });
      flushChunk(true);
    });

    const total = safeBlocks.reduce((sum, b) => sum + b.height, 0);
    const target = total / pageCount;
    pagesBlocks = [];
    let current = [];
    let currentH = 0;
    safeBlocks.forEach((block, idx) => {
      if (current.length) {
        const nextH = currentH + block.height;
        const remainingAfter = total - nextH;
        const pagesLeftAfterThis = pageCount - pagesBlocks.length - 1;
        const breakForCapacity = nextH > capacity + 0.5;
        const breakForBalance = nextH > target && remainingAfter <= capacity * pagesLeftAfterThis;
        if (breakForCapacity || breakForBalance) {
          pagesBlocks.push(current);
          current = [];
          currentH = 0;
        }
      }
      current.push(block);
      currentH += block.height;
      if (idx === safeBlocks.length - 1) pagesBlocks.push(current);
    });
    if (!pagesBlocks.length) pagesBlocks = [safeBlocks];
    pageCount = pagesBlocks.length;
    scaleForLayout = 2;
  }

  const minPageLogicalH = needsPagination ? Math.ceil(CHANT_IMAGE_PAGE_MIN_H / scaleForLayout) : 0;
  const pages = [];
  for (let pageIndex = 0; pageIndex < pagesBlocks.length; pageIndex += 1) {
    const pageBlocks = pagesBlocks[pageIndex];
    let image = null;
    for (const preferred of [scaleForLayout, 1.5, 1.1]) {
      image = chantPaintChantImagePage(song, pageBlocks, pageIndex, pagesBlocks.length, layout, preferred, minPageLogicalH);
      if (image) break;
    }
    if (!image) return [];
    pages.push({ ...image, pageIndex, pageCount: pagesBlocks.length });
  }
  return pages;
}

function chantPaintChantImagePage(song, pageBlocks, pageIndex, pageCount, layout, preferredScale, minPageLogicalH) {
  const { W, padX, innerW, headTop, metaY, legendY, bodyStart, bodyLineH, singerH, footerH, titleFont, metaFont, bodyFont, bodyBoldFont, singerFont, legendFont, singerColor } = layout;
  const contentH = pageBlocks.reduce((sum, b) => sum + b.height, 0);
  let H = Math.ceil(bodyStart + contentH + footerH);
  if (pageCount > 1) H = Math.max(H, minPageLogicalH || 0);
  const safe = chantImageSafeScale(W, H, preferredScale || 2);
  if (!safe) return null;

  const canvas = document.createElement('canvas');
  canvas.width = safe.width;
  canvas.height = safe.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.scale(safe.scale, safe.scale);

  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#fdfdfb');
  bg.addColorStop(0.55, '#f7f7f4');
  bg.addColorStop(1, '#eef0f3');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = '#c0392b';
  ctx.fillRect(padX, headTop - 32, 58, 6);

  let titleSize = 36;
  ctx.font = titleFont;
  while (titleSize > 24 && ctx.measureText(String(song.title || '')).width > innerW) {
    titleSize -= 1;
    ctx.font = `700 ${titleSize}px "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif`;
  }
  ctx.fillStyle = '#1f2937';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(String(song.title || ''), padX, headTop + 18);

  ctx.fillStyle = '#6b7280';
  ctx.font = metaFont;
  ctx.fillText(chantAlbumMetaText(song), padX, metaY);

  ctx.font = legendFont;
  const legendText = '红色加粗文字为需要应援部分';
  const legendW = Math.min(ctx.measureText(legendText).width + 24, innerW);
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 1;
  chantRoundRect(ctx, padX, legendY - 18, legendW, 30, 8);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = CHANT_COLOR_TOKENS.group;
  ctx.fillText(legendText, padX + 12, legendY + 4);

  ctx.font = bodyFont;
  let y = bodyStart;
  pageBlocks.forEach(b => {
    if (b.singer) {
      y += 14;
      const color = singerColor(b.singerType);
      ctx.font = singerFont;
      const tagW = Math.min(innerW, ctx.measureText(b.singer).width + 26);
      ctx.globalAlpha = 0.13;
      ctx.fillStyle = color;
      chantRoundRect(ctx, padX, y, tagW, singerH, singerH / 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.fillStyle = color;
      ctx.fillText(b.singer, padX + 13, y + 21);
      y += singerH + 8;
    }
    b.wrapped.forEach(runs => {
      let x = padX;
      const baseline = y + Math.round(bodyLineH * 0.72);
      runs.forEach(run => {
        const member = !!run.chant && /^member_(yueyue|muziyang|lingchao)$/.test(String(run.type || ''));
        ctx.font = run.chant ? bodyBoldFont : bodyFont;
        const runW = ctx.measureText(run.text).width;
        if (member) {
          const key = String(run.type).replace('member_', '');
          ctx.fillStyle = CHANT_COLOR_TOKENS[key] || CHANT_COLOR_TOKENS.group;
        } else if (run.chant) {
          ctx.fillStyle = CHANT_COLOR_TOKENS.group;
        } else {
          ctx.fillStyle = '#1e293b';
        }
        ctx.fillText(run.text, x, baseline);
        x += runW;
      });
      y += bodyLineH;
    });
    if (b.isEnd) y += b.gap || 0;
  });

  const footLineY = H - footerH + 10;
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.5)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(padX, footLineY);
  ctx.lineTo(W - padX, footLineY);
  ctx.stroke();
  ctx.fillStyle = '#9ca3af';
  ctx.font = '400 16px "PingFang SC", "Hiragino Sans GB", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('ONERLAND · ONER时光典藏纪念册', W / 2, H - 26);
  if (pageCount > 1) {
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(100, 116, 139, 0.72)';
    ctx.fillText(`${pageIndex + 1} / ${pageCount}`, W - padX, H - 26);
  }
  ctx.textAlign = 'left';

  try {
    const dataUrl = canvas.toDataURL('image/png');
    if (!dataUrl || !dataUrl.startsWith('data:image/png') || dataUrl.length < 8000) return null;
    return { dataUrl, width: safe.width, height: safe.height, scale: safe.scale, logicalHeight: H };
  } catch (e) {
    return null;
  }
}

function chantDataUrlToFile(dataUrl, fileName) {
  try {
    const parts = String(dataUrl).split(',');
    const mime = (parts[0].match(/:(.*?);/) || [])[1] || 'image/png';
    const bin = atob(parts[1] || '');
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new File([bytes], fileName, { type: mime });
  } catch (e) {
    return null;
  }
}

function saveChantLongImage(songId) {
  const song = getChantSong(songId);
  if (!song) return;
  const pages = buildChantLongImages(song);
  if (!pages.length) {
    if (typeof toastError === 'function') toastError('长图生成失败，请刷新页面后重试');
    return;
  }
  const safeTitle = String(song.title || '应援词').replace(/[\\/:*?"<>|]/g, '-').trim() || '应援词';
  window.__chantImagePages = pages;
  window.__chantImageDataUrl = pages[0].dataUrl;
  window.__chantImageName = `ONERLAND-应援词-${safeTitle}-${Date.now()}`;
  openChantImageModal(pages, song);
}

function openChantImageModal(input, song) {
  const pages = (Array.isArray(input) ? input : [{ dataUrl: String(input || '') }])
    .filter(page => page && page.dataUrl);
  if (!pages.length) return;
  const total = pages.length;
  document.getElementById('chant-image-modal')?.remove();
  const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const canShareFiles = typeof navigator.canShare === 'function' && typeof File === 'function';
  const modal = document.createElement('div');
  modal.id = 'chant-image-modal';
  modal.className = 'ticket-save-overlay chant-image-overlay';
  modal.innerHTML = `
    <div class="ticket-save-card chant-image-card" role="dialog" aria-modal="true" aria-label="应援词长图已生成">
      <button type="button" class="ticket-save-close" aria-label="关闭" onclick="closeChantImageModal()">✕</button>
      <div class="ticket-save-title">🖼️ 应援词长图已生成 · ${travelEsc(song ? song.title : '')}${total > 1 ? ` · 共 ${total} 张` : ''}</div>
      <div class="ticket-save-imgbox chant-image-box">
        <div class="chant-image-pages">
          ${pages.map((page, index) => `
            <figure class="chant-image-page">
              ${total > 1 ? `<figcaption>第 ${index + 1} / ${total} 张</figcaption>` : ''}
              <img src="${page.dataUrl}" alt="ONERLAND 应援词长图${total > 1 ? ` 第 ${index + 1} 张` : ''}" loading="eager" draggable="false" />
            </figure>`).join('')}
        </div>
      </div>
      <p class="ticket-save-hint">📱 ${total > 1 ? `共 ${total} 张长图，可自上而下逐张长按保存到相册` : '长按图片即可保存到相册'}${isIOS ? '（Safari：长按后选「存储到“照片”」）' : '；桌面端可右键「将图像存储为…」'}</p>
      <div class="ticket-save-actions">
        ${canShareFiles ? `<button type="button" class="ticket-save-share" onclick="shareChantImage()">📤 系统分享 / 存图</button>` : `<button type="button" class="ticket-save-share" onclick="downloadChantImage()">⬇️ 下载长图</button>`}
        <button type="button" class="ticket-save-done" onclick="closeChantImageModal()">完成</button>
      </div>
    </div>
  `;
  modal.addEventListener('click', ev => { if (ev.target === modal) closeChantImageModal(); });
  document.body.appendChild(modal);
}

function closeChantImageModal() {
  const el = document.getElementById('chant-image-modal');
  if (!el) return;
  el.classList.add('is-hiding');
  setTimeout(() => el.remove(), 200);
}

function downloadChantImage() {
  const pages = chantImagePages();
  if (!pages.length) return;
  const total = pages.length;
  const baseName = window.__chantImageName || `ONERLAND-应援词-${Date.now()}`;
  try {
    pages.forEach((page, index) => {
      setTimeout(() => {
        const a = document.createElement('a');
        a.href = page.dataUrl;
        a.download = chantImageFileName(baseName, index, total);
        a.rel = 'noopener';
        document.body.appendChild(a);
        a.click();
        a.remove();
      }, index * 160);
    });
    if (total > 1 && typeof showToast === 'function') {
      showToast(`正在逐张下载 ${total} 张长图；若被浏览器拦截，请长按图片保存`);
    }
  } catch (e) {
    if (typeof toastError === 'function') toastError('下载失败，请长按图片保存');
  }
}

async function shareChantImage() {
  const pages = chantImagePages();
  if (!pages.length) return;
  const total = pages.length;
  const baseName = window.__chantImageName || `ONERLAND-应援词-${Date.now()}`;
  const files = pages
    .map((page, index) => chantDataUrlToFile(page.dataUrl, chantImageFileName(baseName, index, total)))
    .filter(Boolean);
  if (!files.length || typeof navigator.share !== 'function') {
    downloadChantImage();
    if (typeof showToast === 'function') showToast('当前浏览器不支持直接分享，已尝试下载长图');
    return;
  }
  try {
    if (typeof navigator.canShare === 'function' && !navigator.canShare({ files })) {
      downloadChantImage();
      if (typeof showToast === 'function') showToast('当前浏览器不支持多图分享，已尝试下载长图');
      return;
    }
    await navigator.share({ files, title: 'ONERLAND 应援词长图' });
  } catch (e) {
    if (e && e.name === 'AbortError') return;
    downloadChantImage();
    if (typeof toastError === 'function') toastError('分享未完成，已尝试下载长图');
  }
}

// ===== PDF =====
function chantPrintLineHtml(line) {
  if (!line) return '';
  const segs = Array.isArray(line.segments) ? line.segments : [{ text: chantLinePlain(line), chant: !!line.chant, type: line.chant ? 'chant' : 'normal' }];
  let inner = '';
  let opened = false;
  segs.forEach(seg => {
    if (seg.chant && !opened) { inner += '<span class="chant-print-hl">'; opened = true; }
    else if (!seg.chant && opened) { inner += '</span>'; opened = false; }
    const type = String(seg.type || '');
    if (seg.chant && /^member_(yueyue|muziyang|lingchao)$/.test(type)) {
      inner += `<span class="chant-print-member chant-print-member-${type.replace('member_', '')}">${travelEsc(seg.text)}</span>`;
    } else {
      inner += travelEsc(seg.text);
    }
  });
  if (opened) inner += '</span>';
  const singer = line.singer
    ? `<p class="chant-print-singer">${chantSingerInnerHtml(line)}</p>`
    : '';
  const hasBody = segs.some(seg => String(seg && seg.text || '').trim());
  if (!hasBody) return singer;
  const body = `<span class="chant-print-body">${inner}</span>`;
  return singer + `<p class="chant-print-line">${body}</p>`;
}

function buildChantPrintRoot(song) {
  const root = document.createElement('div');
  root.id = 'chant-print-root';
  root.className = 'chant-print-root';
  root.innerHTML = `
    <div class="chant-print-head">
      <div class="chant-print-brand">ONERLAND · 应援宝典</div>
      <h1 class="chant-print-title">${travelEsc(song.title)}</h1>
      <p class="chant-print-meta">${travelEsc(chantAlbumMetaText(song))}</p>
    </div>
    <div class="chant-print-legend">红色加粗文字为需要应援部分</div>
    <div class="chant-print-lines">${song.lines.map(chantPrintLineHtml).join('')}</div>
    <div class="chant-print-foot">ONERLAND · ONER时光典藏纪念册 · 本页仅供线下应援学习使用</div>
  `;
  return root;
}

function cleanupChantPrint() {
  document.body.classList.remove('chant-printing');
  document.body.style.overflow = '';
  document.getElementById('chant-print-root')?.remove();
  window.removeEventListener('afterprint', cleanupChantPrint);
}

function exportChantPdf(songId) {
  const song = getChantSong(songId);
  if (!song) return;
  cleanupChantPrint();
  const modal = document.getElementById('chant-image-modal');
  if (modal) modal.classList.add('is-hiding');
  const root = buildChantPrintRoot(song);
  document.body.appendChild(root);
  document.body.classList.add('chant-printing');
  window.addEventListener('afterprint', cleanupChantPrint);
  if (typeof showToast === 'function') {
    showToast('已打开打印面板：桌面选「另存为 PDF」，iOS 双指放大后存储到「文件」');
  }
  setTimeout(() => {
    try {
      window.print();
    } catch (e) {
      if (typeof toastError === 'function') toastError('当前浏览器不支持直接打印，请换用系统浏览器');
      cleanupChantPrint();
      return;
    }
    setTimeout(cleanupChantPrint, 60000);
  }, 120);
}

// ===== 居中毛玻璃浮窗：把同一份应援宝典区块搬进浮窗，关闭后原样归还 =====
function ensureChantModal() {
  let modal = document.getElementById('chant-dict-modal');
  if (modal) return modal;
  modal = document.createElement('div');
  modal.id = 'chant-dict-modal';
  modal.className = 'travel-modal chant-dict-modal hidden';
  modal.innerHTML = `
    <div class="travel-shell chant-dict-shell" role="dialog" aria-modal="true" aria-label="应援宝典">
      <div class="travel-head chant-dict-head">
        <div class="travel-title-wrap">
          <div class="travel-title">📣 应援宝典</div>
          <div class="travel-sub">进场前速查 · 应援口令与跟喊节奏</div>
        </div>
        <button type="button" class="chant-led-head-btn" onclick="openLedBannerFromChantDict()" title="全屏横屏手持弹幕灯牌">📱 手持弹幕</button>
        <button type="button" class="travel-close" data-chant-close aria-label="关闭">✕</button>
      </div>
      <div class="travel-body chant-dict-body" id="chant-modal-body"></div>
    </div>
  `;
  document.body.appendChild(modal);
  modal.addEventListener('click', event => {
    if (event.target === modal || event.target.closest('[data-chant-close]')) closeChantDictModal();
  });
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || modal.classList.contains('hidden')) return;
    if (document.getElementById('chant-image-modal')) return;
    closeChantDictModal();
  }, true);
  return modal;
}

function openChantDictModal() {
  const modal = ensureChantModal();
  const body = modal.querySelector('#chant-modal-body');
  const page = document.getElementById('view-chant-page');
  if (body && page) {
    body.appendChild(page);
    page.classList.remove('hidden');
  }
  modal.classList.remove('hidden');
  document.body.classList.add('travel-modal-open');
  chantState.activeId = '';
  chantState.editorId = null;
  renderChantPage();
  if (!chantLoadPromise) loadChantSongs();
  setTimeout(() => {
    const scroller = modal.querySelector('.chant-dict-body');
    if (scroller) scroller.scrollTop = 0;
  }, 30);
}

function closeChantDictModal() {
  resetChantPractice(true);
  const modal = document.getElementById('chant-dict-modal');
  const page = document.getElementById('view-chant-page');
  const home = document.getElementById('chant-page-home');
  if (page && home) {
    home.appendChild(page);
    page.classList.add('hidden');
  }
  chantState.activeId = '';
  chantState.editorId = null;
  if (modal) modal.classList.add('hidden');
  document.body.classList.remove('travel-modal-open');
}

// 📱 应援宝典标题栏的手持弹幕入口：先收起弹窗（它锁了 body 滚动），再复用现有全屏灯牌
function openLedBannerFromChantDict() {
  try { closeChantDictModal(); } catch (e) { /* ignore */ }
  if (typeof openLedBanner === 'function') { openLedBanner(); return; }
  const fn = window.openLedBanner;
  if (typeof fn === 'function') fn();
  else if (typeof showToast === 'function') showToast('当前浏览器暂不支持手持弹幕');
}
window.openLedBannerFromChantDict = openLedBannerFromChantDict;

window.renderChantPage = renderChantPage;
document.addEventListener('onerland:auth-change', () => {
  if (document.getElementById('chant-sync-status')) renderChantPage();
});
window.setChantFilter = setChantFilter;
window.openChantSong = openChantSong;
window.closeChantDetail = closeChantDetail;
window.toggleChantRating = toggleChantRating;
window.copyChantLyrics = copyChantLyrics;
window.saveChantLongImage = saveChantLongImage;
window.openChantImageModal = openChantImageModal;
window.closeChantImageModal = closeChantImageModal;
window.shareChantImage = shareChantImage;
window.downloadChantImage = downloadChantImage;
window.exportChantPdf = exportChantPdf;
window.toggleChantSelection = toggleChantSelection;
window.selectAllChantVisible = selectAllChantVisible;
window.clearChantSelection = clearChantSelection;
window.batchDeleteSelectedChants = batchDeleteSelectedChants;
window.setChantSearchQuery = setChantSearchQuery;
window.clearChantSearchQuery = clearChantSearchQuery;
window.getChantRatingMap = getChantRatingMap;
window.getChantRating = getChantRating;
window.loadChantRatingStats = loadChantRatingStats;
window.openChantDictModal = openChantDictModal;
window.closeChantDictModal = closeChantDictModal;
window.openChantEditor = openChantEditor;
window.closeChantEditor = closeChantEditor;
window.submitChantEditor = submitChantEditor;
window.deleteChantSong = deleteChantSong;
window.getChantSongs = getChantSongs;
window.loadChantSongs = loadChantSongs;
window.syncLocalChantsToCloud = syncLocalChantsToCloud;
window.parseChantContent = parseChantContent;
window.parseChantTokens = parseChantContent;
window.handleChantImportFile = handleChantImportFile;
window.submitChantBatchImport = submitChantBatchImport;
window.updateChantImportDraftTitle = updateChantImportDraftTitle;
window.toggleChantImportDraft = toggleChantImportDraft;
window.clearChantImportDrafts = clearChantImportDrafts;
window.CHANT_COLOR_TOKENS = CHANT_COLOR_TOKENS;
window.toggleChantPracticeBar = toggleChantPracticeBar;
window.closeChantPracticeBar = closeChantPracticeBar;
window.handleChantPracticeFile = handleChantPracticeFile;
window.toggleChantPracticePlay = toggleChantPracticePlay;
window.rewindChantPractice = rewindChantPractice;
window.seekChantPractice = seekChantPractice;
window.toggleChantPracticeSpeed = toggleChantPracticeSpeed;
window.toggleChantPracticeLoop = toggleChantPracticeLoop;
window.addEventListener('pagehide', () => resetChantPractice(true));

loadChantSongs();
loadChantRatingStats();
