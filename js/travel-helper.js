// ================= 🚄 出行比价：跨城交通 + 场馆同城 + 周边住宿（零爬虫，纯官方/合规直达） =================
// 设计原则：只做「参数拼装 + 站外直达跳转」，不抓取任何第三方页面内容；
// 机票底价仅在填入官方公开 API Token 后调用官方接口（默认关闭）。

const TRAVELPAYOUTS_TOKEN = ''; // 如已在 Travelpayouts 申请到公开数据 Token，可填入启用参考价

// 出发城市 → 机场三字码 / 主要车站（用于拼接跳转参数）
const TRAVEL_CITIES = [
  { city: '北京', iata: 'BJS', station: '北京南' },
  {
    city: '上海', iata: 'SHA', station: '上海虹桥',
    hubs: [
      { id: 'hongqiao-rail', kind: 'rail', name: '上海虹桥站', iata: 'SHA', desc: '默认首选 · 虹桥枢纽' },
      { id: 'shanghai-rail', kind: 'rail', name: '上海站', iata: 'SHA', desc: '市区 / 静安' },
      { id: 'south-rail', kind: 'rail', name: '上海南站', iata: 'SHA', desc: '徐汇 / 近东体梅奔' },
      { id: 'songjiang-rail', kind: 'rail', name: '上海松江站', iata: 'SHA', desc: '松江枢纽' },
      { id: 'hongqiao-air', kind: 'air', name: '上海虹桥机场 (SHA)', iata: 'SHA', desc: '民航 · 虹桥枢纽' },
      { id: 'pudong-air', kind: 'air', name: '上海浦东机场 (PVG)', iata: 'PVG', desc: '民航 · 浦东新区' }
    ]
  },
  { city: '广州', iata: 'CAN', station: '广州南' },
  { city: '深圳', iata: 'SZX', station: '深圳北' },
  { city: '成都', iata: 'CTU', station: '成都东' },
  { city: '杭州', iata: 'HGH', station: '杭州东' },
  { city: '重庆', iata: 'CKG', station: '重庆西' },
  { city: '武汉', iata: 'WUH', station: '武汉' },
  { city: '西安', iata: 'SIA', station: '西安北' },
  { city: '南京', iata: 'NKG', station: '南京南' },
  { city: '长沙', iata: 'CSX', station: '长沙南' },
  { city: '郑州', iata: 'CGO', station: '郑州东' },
  { city: '沈阳', iata: 'SHE', station: '沈阳北' },
  { city: '大连', iata: 'DLC', station: '大连北' },
  { city: '合肥', iata: 'HFE', station: '合肥南' },
  { city: '天津', iata: 'TSN', station: '天津' },
  { city: '青岛', iata: 'TAO', station: '青岛北' },
  { city: '佛山', iata: 'FUO', station: '佛山西' },
  { city: '济南', iata: 'TNA', station: '济南西' },
  { city: '福州', iata: 'FOC', station: '福州南' },
  { city: '厦门', iata: 'XMN', station: '厦门北' },
  { city: '昆明', iata: 'KMG', station: '昆明南' },
  { city: '贵阳', iata: 'KWE', station: '贵阳北' },
  { city: '南宁', iata: 'NNG', station: '南宁东' },
  { city: '南昌', iata: 'KHN', station: '南昌西' },
  { city: '石家庄', iata: 'SJW', station: '石家庄' },
  { city: '太原', iata: 'TYN', station: '太原南' },
  { city: '哈尔滨', iata: 'HRB', station: '哈尔滨西' },
  { city: '长春', iata: 'CGQ', station: '长春西' },
  { city: '兰州', iata: 'LHW', station: '兰州西' },
  { city: '乌鲁木齐', iata: 'URC', station: '乌鲁木齐' },
  { city: '呼和浩特', iata: 'HET', station: '呼和浩特东' },
  { city: '海口', iata: 'HAK', station: '海口东' },
  { city: '宁波', iata: 'NGB', station: '宁波' },
  { city: '苏州', iata: 'SZV', station: '苏州北' },
  { city: '无锡', iata: 'WUX', station: '无锡东' },
  { city: '温州', iata: 'WNZ', station: '温州南' },
  { city: '常州', iata: 'CZX', station: '常州北' },
  { city: '烟台', iata: 'YNT', station: '烟台' },
  { city: '桂林', iata: 'KWL', station: '桂林北' },
  { city: '南通', iata: 'NTG', station: '南通西' },
  { city: '徐州', iata: 'XUZ', station: '徐州东' },
  { city: '洛阳', iata: 'LYA', station: '洛阳龙门' },
  { city: '绍兴', iata: '', station: '绍兴北' },
  { city: '嘉兴', iata: '', station: '嘉兴南' },
  { city: '金华', iata: 'YIW', station: '金华' },
  { city: '台州', iata: 'HYN', station: '台州西' },
  { city: '泉州', iata: 'JJN', station: '泉州' },
  { city: '珠海', iata: 'ZUH', station: '珠海' },
  { city: '东莞', iata: '', station: '东莞' },
  { city: '惠州', iata: 'HUZ', station: '惠州北' },
  { city: '汕头', iata: 'SWA', station: '汕头' },
  { city: '湛江', iata: 'ZHA', station: '湛江西' },
  { city: '三亚', iata: 'SYX', station: '三亚' },
  { city: '柳州', iata: 'LZH', station: '柳州' },
  { city: '宜昌', iata: 'YIH', station: '宜昌东' },
  { city: '襄阳', iata: 'XFN', station: '襄阳东' },
  { city: '绵阳', iata: 'MIG', station: '绵阳' },
  { city: '昆山', iata: '', station: '昆山南' },
  { city: '扬州', iata: 'YTY', station: '扬州东' },
  { city: '盐城', iata: 'YNZ', station: '盐城' },
  { city: '连云港', iata: 'LYG', station: '连云港' },
  { city: '芜湖', iata: 'WHA', station: '芜湖' },
  { city: '阜阳', iata: 'FUG', station: '阜阳西' },
  { city: '临沂', iata: 'LYI', station: '临沂北' },
  { city: '潍坊', iata: 'WEF', station: '潍坊' },
  { city: '淄博', iata: '', station: '淄博' },
  { city: '威海', iata: 'WEH', station: '威海' },
  { city: '泰安', iata: '', station: '泰安' },
  { city: '唐山', iata: 'TVS', station: '唐山' },
  { city: '保定', iata: '', station: '保定东' },
  { city: '邯郸', iata: 'HDG', station: '邯郸东' },
  { city: '包头', iata: 'BAV', station: '包头' },
  { city: '银川', iata: 'INC', station: '银川' },
  { city: '西宁', iata: 'XNN', station: '西宁' },
  { city: '拉萨', iata: 'LXA', station: '拉萨' },
  { city: '张家界', iata: 'DYG', station: '张家界西' },
  { city: '常德', iata: 'CGD', station: '常德' },
  { city: '岳阳', iata: '', station: '岳阳东' },
  { city: '衡阳', iata: 'HNY', station: '衡阳东' },
  { city: '株洲', iata: '', station: '株洲西' },
  { city: '九江', iata: 'JIU', station: '九江' },
  { city: '赣州', iata: 'KOW', station: '赣州西' },
  { city: '上饶', iata: 'SQD', station: '上饶' },
  { city: '莆田', iata: '', station: '莆田' },
  { city: '漳州', iata: '', station: '漳州' },
  { city: '肇庆', iata: '', station: '肇庆东' },
  { city: '北海', iata: 'BHY', station: '北海' },
  { city: '遵义', iata: 'ZYI', station: '遵义' },
  { city: '大理', iata: 'DLU', station: '大理' },
  { city: '丽江', iata: 'LJG', station: '丽江' },
  { city: '揭阳', iata: 'SWA', station: '揭阳' }
];

const TRAVEL_ORIGIN_KEY = 'onerland_travel_origin_v1';
// 热门出发城市快捷胶囊（点一下就切换出发地）
const TRAVEL_HOT_CITIES = ['北京', '上海', '广州', '深圳', '成都', '杭州', '重庆', '武汉', '西安', '南京', '长沙', '合肥'];
const travelHelperState = { show: null, origin: '北京', depart: '', ret: '', openGroup: '', destHub: '', originHub: '' };

function travelCityMeta(cityName) {
  const name = String(cityName || '').trim();
  const hit = TRAVEL_CITIES.find(c => name.includes(c.city) || c.city.includes(name));
  return hit || { city: name || '北京', iata: '', station: name || '' };
}

function travelCityHubs(cityName) {
  const meta = travelCityMeta(cityName);
  if (Array.isArray(meta.hubs) && meta.hubs.length) return meta.hubs;
  return [{ id: 'default', kind: 'rail', name: meta.station || meta.city, iata: meta.iata || '', desc: '默认车站' }];
}

function selectedTravelHub(cityName) {
  const hubs = travelCityHubs(cityName);
  return hubs.find(h => h.id === travelHelperState.destHub) || hubs[0];
}

function travelPad(n) { return String(n).padStart(2, '0'); }

function travelShiftDate(iso, days) {
  const base = /^\d{4}-\d{2}-\d{2}$/.test(String(iso || '')) ? new Date(`${iso}T12:00:00`) : new Date();
  base.setDate(base.getDate() + Number(days || 0));
  return `${base.getFullYear()}-${travelPad(base.getMonth() + 1)}-${travelPad(base.getDate())}`;
}

function travelEsc(v) {
  return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function getTravelOrigin() {
  try {
    const saved = localStorage.getItem(TRAVEL_ORIGIN_KEY);
    if (saved && TRAVEL_CITIES.some(c => c.city === saved)) return saved;
  } catch (e) { /* ignore */ }
  return '北京';
}

function setTravelOrigin(city) {
  try { localStorage.setItem(TRAVEL_ORIGIN_KEY, String(city || '')); } catch (e) { /* ignore */ }
}

// ---------- 四大类一级入口 + 二级平台链接（只保留经验证的官方稳定入口） ----------
// 原则：不拼接易失效的深层参数路径，优先官方首页/移动端首页，让用户在 App 内自行检索；
// 行程关键词用「📋 一键复制」提供，粘贴即用。

// ===== 🏨 场馆地铁沿线高性价比住宿区 =====
const VENUE_METRO_AREAS = [
  { match: ['凯迪拉克', '五棵松'], station: '五棵松站（1 号线）', areas: ['五棵松地铁站周边', '万寿路—公主坟商圈', '玉泉路地铁站周边'] },
  { match: ['北京展览馆', '北展'], station: '动物园站（4 号线）', areas: ['动物园地铁站周边', '西直门地铁站周边', '车公庄—阜成门商圈'] },
  { match: ['国家体育馆', '鸟巢', '水立方'], station: '奥林匹克公园站（8 号线）', areas: ['奥林匹克公园地铁站周边', '北土城地铁站周边', '亚运村商圈'] },
  { match: ['梅赛德斯', '世博'], station: '中华艺术宫站（8 号线）', areas: ['中华艺术宫地铁站周边', '耀华路地铁站周边', '世博大道商圈'] },
  { match: ['东方体育中心'], station: '东方体育中心站（6/8/11 号线）', areas: ['东方体育中心地铁站周边', '三林地铁站周边', '前滩商圈'] },
  { match: ['奥体中心', '西安奥体'], station: '奥体中心站（14 号线）', areas: ['奥体中心地铁站周边', '双寨地铁站周边', '浐灞商圈'] },
  { match: ['凤凰山'], station: '杜家碾站（地铁 5 号线）', areas: ['杜家碾地铁站周边', '韦家碾地铁站周边', '金牛万达商圈'] },
  { match: ['杭州奥体', '大莲花'], station: '奥体中心站（6/7 号线）', areas: ['奥体中心地铁站周边', '博览中心地铁站周边', '钱江世纪城商圈'] },
  { match: ['深圳湾体育', '春茧'], station: '后海站（2/11 号线）', areas: ['后海地铁站周边', '科苑地铁站周边', '海岸城商圈'] },
  { match: ['广州体育馆', '天河体育'], station: '体育西路站（1/3 号线）', areas: ['体育西路地铁站周边', '林和西地铁站周边', '天河城商圈'] },
  { match: ['武汉体育中心'], station: '体育中心站（3 号线）', areas: ['体育中心地铁站周边', '沌阳大道地铁站周边', '经开万达商圈'] },
  { match: ['南京奥体'], station: '奥体中心站（2/10 号线）', areas: ['奥体中心地铁站周边', '元通地铁站周边', '河西万达商圈'] },
  { match: ['合肥', '少荃湖'], station: '少荃湖站（4 号线）', areas: ['少荃湖地铁站周边', '新海公园地铁站周边', '职教城商圈'] }
];

function getVenueMetroAreas(show) {
  const venue = String((show && (show.venue || show.city)) || '').trim();
  const city = String((show && show.city) || venue || '').replace(/[省市]$/g, '');
  const hit = VENUE_METRO_AREAS.find(item => item.match.some(k => venue.includes(k)));
  if (hit) {
    return { station: hit.station, areas: hit.areas.map(a => ({ label: a, keyword: `${city} ${a}` })) };
  }
  const kw = venue.replace(/[（(].*?[)）]/g, '').slice(0, 12) || city;
  return {
    station: `${kw} 附近地铁站`,
    areas: [
      { label: `${kw} 地铁站周边`, keyword: `${city} ${kw} 地铁站 酒店` },
      { label: `${city} 市中心地铁沿线`, keyword: `${city} 市中心 地铁 酒店` },
      { label: `${city} 高铁站商圈`, keyword: `${city} 高铁站 酒店` }
    ]
  };
}

function hotelSearchLinks(city, keyword) {
  const enc = encodeURIComponent;
  return [
    { platform: '携程', url: `https://hotels.ctrip.com/hotels/list?cityName=${enc(city)}&keyword=${enc(keyword)}&order=price` },
    { platform: '美团', url: `https://i.meituan.com/hotel/?cityName=${enc(city)}&keyword=${enc(keyword)}&sort=price_asc` }
  ];
}

// ===== 🍜 演出地美食 & 同款打卡（成员分流检索 + 访客投稿 + 静默审核） =====
const CHECKIN_MEMBERS = ['ONER全员', '岳岳', '木子洋', '灵超'];
const CHECKIN_CATEGORIES = ['🍜 餐厅美食', '☕ 咖啡甜品', '📸 拍照地标'];
const CHECKIN_PAGE_SIZE_LIMIT = 60;
const CHECKIN_SPOTS_CACHE_PREFIX = 'checkin:spots:v2:';
const CHECKIN_BASE_FLAVORS = ['🔥 闭眼冲', '👍 值得打卡', '🌶️ 偏辣重口', '🍬 偏甜清爽', '😐 中规中矩'];
const CHECKIN_FLAVOR_MARK_RE = /\s*\[\[fav:([^\]]*)\]\]\s*/;
const CHECKIN_SRC_MARK_RE = /\s*\[\[src:([^\]]+)\]\]\s*/i;
const CHECKIN_FLAVOR_LOCAL_KEY = 'onerland_checkin_flavor_votes_v1';
const checkinFlavorCache = new Map();
const checkinFlavorOptions = new Map();

const checkinState = {
  city: '',
  spots: [],
  pending: [],
  loading: false,
  loaded: false,
  failed: false,
  formOpen: false,
  category: CHECKIN_CATEGORIES[0],
  members: ['ONER全员'],
  proofData: '',
  proofKb: 0,
  flavorText: '',
  pendingOpen: false,
  memberFilter: 'ONER全员',
  adminKeyStale: false,
  pendingLoading: false,
  pendingError: '',
  editId: '',
  draftName: '',
  draftNote: '',
  draftLink: ''
};

function checkinIsAdmin() {
  try {
    return Boolean(typeof canEditContent === 'function' ? canEditContent() : (typeof AppState !== 'undefined' && (AppState.isAdminPasswordVerified || AppState.isAdmin)));
  } catch (e) { return false; }
}

async function checkinRpc(fnName, params) {
  if (typeof SUPABASE_URL === 'undefined' || !SUPABASE_URL) throw new Error('offline');
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fnName}`, {
    method: 'POST',
    headers: { ...SB_HEADERS, 'Content-Type': 'application/json' },
    body: JSON.stringify(params || {})
  });
  if (!res.ok) {
    let info = null;
    let raw = '';
    try { raw = await res.text(); } catch (e) { raw = ''; }
    try { info = raw ? JSON.parse(raw) : null; } catch (e) { info = null; }
    const err = new Error('rpc-failed-' + res.status);
    err.status = res.status;
    err.code = String((info && (info.code || info.error_code)) || '');
    err.detail = String((info && (info.message || info.details || info.hint || info.error)) || '');
    throw err;
  }
  return res.json().catch(() => null);
}

// ---------- 全站统一管理员口令读取（不新造存储 Key） ----------
// 真实来源永远是 store.js 的 setSecurityAdminKey/getSecurityAdminKey（当前会话内存），
// 这里只是把历史遗留的存储键与全局变量作为只读兜底，读到就回写进统一通道。
const CHECKIN_ADMIN_KEY_ALIASES = [
  'onerland_security_admin_key',
  'onerland_admin_key',
  'onerland_admin_password',
  'onerlandAdminKey',
  'admin_key',
  'admin_password'
];
let checkinKeyPrompting = false;

function readLegacyAdminKey() {
  const stores = [];
  try { stores.push(window.localStorage); } catch (e) { /* ignore */ }
  try { stores.push(window.sessionStorage); } catch (e) { /* ignore */ }
  for (let i = 0; i < stores.length; i++) {
    const store = stores[i];
    if (!store) continue;
    for (let j = 0; j < CHECKIN_ADMIN_KEY_ALIASES.length; j++) {
      try {
        const v = String(store.getItem(CHECKIN_ADMIN_KEY_ALIASES[j]) || '').trim();
        if (v) return v;
      } catch (e) { /* ignore */ }
    }
  }
  const globals = [window.adminPassword, window.admin_password, window.adminKey];
  for (let i = 0; i < globals.length; i++) {
    const v = String(globals[i] || '').trim();
    if (v) return v;
  }
  return '';
}

function syncCheckinAdminKey(key) {
  const k = String(key || '').trim();
  if (!k) return '';
  try { if (typeof setSecurityAdminKey === 'function') setSecurityAdminKey(k); } catch (e) { /* ignore */ }
  try {
    if (typeof AppState !== 'undefined') AppState.isAdminPasswordVerified = true;
  } catch (e) { /* ignore */ }
  return k;
}

// 统一读取：优先全站内存口令，其次历史存储 / 全局变量
function getCheckinAdminKey() {
  let key = '';
  try { key = typeof getSecurityAdminKey === 'function' ? String(getSecurityAdminKey() || '').trim() : ''; } catch (e) { key = ''; }
  if (!key) key = readLegacyAdminKey();
  return key ? syncCheckinAdminKey(key) : '';
}

// 只在用户明确操作（提交 / 审核 / 重试）时弹一次口令框，避免任何循环
function promptCheckinAdminKey(message) {
  if (checkinKeyPrompting) return '';
  checkinKeyPrompting = true;
  let typed = '';
  try {
    typed = window.prompt(message || '请输入管理员密码（与全站解锁口令一致）：') || '';
  } catch (e) { typed = ''; }
  checkinKeyPrompting = false;
  const key = String(typed || '').trim();
  if (!key) return '';
  return syncCheckinAdminKey(key);
}

function isCheckinAuthError(err) {
  if (!err) return false;
  const status = Number(err.status || 0);
  const code = String(err.code || '');
  const text = `${err.message || ''} ${err.detail || ''}`;
  if (status === 401 || status === 403) return true;
  if (code === '42501' || code === 'PGRST301') return true;
  return /unauthorized|invalid.*(key|password)|口令|密码|permission denied|jwt/i.test(text);
}

// 管理员 RPC 统一通道：自动带 p_admin_key，校验失败只补弹一次口令并重试一次
async function checkinAdminRpc(fnName, params) {
  let key = getCheckinAdminKey();
  if (!key) {
    key = promptCheckinAdminKey();
    if (!key) throw new Error('admin-key-cancelled');
  }
  const build = k => Object.assign({}, params || {}, { p_admin_key: k });
  try {
    return await checkinRpc(fnName, build(key));
  } catch (e) {
    if (!isCheckinAuthError(e)) throw e;
    const next = promptCheckinAdminKey('管理员密码校验未通过（可能已过期），请重新输入全站管理员密码：');
    if (!next) {
      const err = new Error('admin-key-cancelled');
      err.authFailed = true;
      throw err;
    }
    return checkinRpc(fnName, build(next));
  }
}

// 📷 同款打卡图片：复用全站入库压缩，最长边 ≤640px、JPEG 0.72、单张 ≤60KB
async function compressCheckinImage(file) {
  if (!file) throw new Error('未选择图片');
  if (!/^image\//.test(String(file.type || ''))) throw new Error('请选择图片文件');
  if (typeof compressImageToDataURL !== 'function') throw new Error('浏览器不支持图片压缩');
  const dataUrl = await compressImageToDataURL(file, 640, 0.72, 60 * 1024);
  if (!dataUrl || !/^data:image\/jpeg/i.test(dataUrl)) throw new Error('图片压缩失败');
  const base64 = dataUrl.split(',')[1] || '';
  const bytes = Math.round(base64.length * 0.75);
  return { dataUrl, bytes, kb: Math.max(1, Math.round(bytes / 1024)), length: dataUrl.length };
}

function checkinMembersText(members) {
  const list = Array.isArray(members) ? members.filter(Boolean) : [];
  if (!list.length) return 'ONER全员';
  if (list.includes('ONER全员')) return 'ONER全员';
  return list.join(' · ');
}

// 成员标签：颜色直接取 config.js 的 ARTIST_COLORS（团=红渐变，岳岳紫、木子洋玫红、灵超蓝）
// 单人标签可点击，直接筛选「只含该成员」的打卡点
function checkinMemberTagsHtml(members) {
  const list = Array.isArray(members) ? members.filter(Boolean) : [];
  const shown = list.length ? (list.includes('ONER全员') ? ['ONER全员'] : list) : ['ONER全员'];
  return shown.map(m => {
    const palette = (typeof ARTIST_COLORS !== 'undefined' && ARTIST_COLORS)
      ? (ARTIST_COLORS[m] || (m === 'ONER全员' ? ARTIST_COLORS['ONER'] : null))
      : null;
    const style = palette
      ? ` style="background:${palette.bg};border-color:transparent;color:#fff;"`
      : '';
    return `<button type="button" class="checkin-tag is-member is-filter" title="只看 ${travelEsc(m)} 的单人打卡" onclick="event.stopPropagation(); setCheckinMemberFilter('${travelEsc(m)}')"${style}>${travelEsc(m)}</button>`;
  }).join('');
}

function checkinMemberList(members) {
  if (Array.isArray(members)) return members.map(m => String(m || '').trim()).filter(Boolean);
  const raw = String(members || '').trim();
  if (!raw) return [];
  return raw.replace(/^\{|\}$/g, '').split(/[·,，|]/).map(m => m.trim()).filter(Boolean);
}

function checkinFilteredSpots(spots) {
  const filter = String(checkinState.memberFilter || 'ONER全员');
  const list = Array.isArray(spots) ? spots : [];
  return list.filter(sp => {
    const raw = checkinMemberList(sp && sp.members);
    // 与卡片展示保持一致：带「ONER全员」就视为团体标签，不再叠加个人
    const people = raw.includes('ONER全员') ? ['ONER全员'] : (raw.length ? raw : ['ONER全员']);
    return people.length === 1 && people[0] === filter;
  });
}

function checkinCategoryIcon(category) {
  const s = String(category || '');
  if (s.indexOf('咖啡') >= 0) return '☕';
  if (s.indexOf('拍照') >= 0 || s.indexOf('地标') >= 0) return '📸';
  return '🍜';
}

function checkinProofIsImage(proof) {
  return /^data:image\//i.test(String(proof || ''));
}

function checkinProofIsLink(proof) {
  return /^https?:\/\//i.test(String(proof || ''));
}

// 成员筛选项：保留顶部 ONER全员 / 岳岳 / 木子洋 / 灵超 切换
function setCheckinMemberFilter(member) {
  checkinState.memberFilter = CHECKIN_MEMBERS.includes(member) ? member : 'ONER全员';
  renderCheckinSection();
}

function toggleCheckinForm() {
  checkinState.formOpen = !checkinState.formOpen;
  if (!checkinState.formOpen) {
    checkinState.members = ['ONER全员'];
    checkinState.category = CHECKIN_CATEGORIES[0];
    checkinState.proofData = '';
    checkinState.proofKb = 0;
    checkinState.flavorText = '';
    checkinState.editId = '';
    checkinState.draftName = '';
    checkinState.draftNote = '';
    checkinState.draftLink = '';
  }
  renderCheckinSection();
}

function updateCheckinFlavorDraft(value) {
  checkinState.flavorText = String(value || '').slice(0, 60);
}

function setCheckinCategory(category) {
  checkinState.category = CHECKIN_CATEGORIES.includes(category) ? category : CHECKIN_CATEGORIES[0];
  renderCheckinSection();
}

function toggleCheckinMember(member) {
  if (!CHECKIN_MEMBERS.includes(member)) return;
  if (member === 'ONER全员') {
    checkinState.members = ['ONER全员'];
  } else {
    const rest = checkinState.members.filter(m => m !== 'ONER全员');
    const next = rest.includes(member) ? rest.filter(m => m !== member) : rest.concat(member);
    checkinState.members = next.length ? next : ['ONER全员'];
  }
  renderCheckinSection();
}

async function handleCheckinImage(input) {
  const file = input && input.files && input.files[0];
  if (!file) return;
  try {
    showToast('🖼️ 正在压缩图片…');
    const out = await compressCheckinImage(file);
    checkinState.proofData = out.dataUrl;
    checkinState.proofKb = out.kb;
    renderCheckinSection();
    showToast(`✅ 已自动压缩至 ${out.kb} KB`);
  } catch (e) {
    toastError(`图片处理失败：${e.message}`);
  } finally {
    if (input) input.value = '';
  }
}

function clearCheckinProof() {
  checkinState.proofData = '';
  checkinState.proofKb = 0;
  renderCheckinSection();
}

const __checkinProofCache = new Map();
async function fetchCheckinProofData(spotId) {
  const id = String(spotId || '').trim();
  if (!id) return '';
  if (__checkinProofCache.has(id)) return __checkinProofCache.get(id);
  const task = (async () => {
    try {
      const data = await checkinRpc('get_public_checkin_spot', { p_id: id });
      const row = Array.isArray(data) ? data[0] : data;
      return row && row.proof_data ? String(row.proof_data) : '';
    } catch (e) {
      return '';
    }
  })();
  __checkinProofCache.set(id, task);
  return task;
}

async function loadCheckinSpots(city, force) {
  const c = String(city || '').trim();
  if (!c) return;
  force = Boolean(force);
  if (checkinState.loading) return;
  if (checkinState.loaded && !force && checkinState.city === c) return;
  const cacheKey = `${CHECKIN_SPOTS_CACHE_PREFIX}${c}`;
  if (force) publicDataCacheClear(cacheKey);
  const cached = !force ? publicDataCacheRead(cacheKey) : null;
  if (Array.isArray(cached)) {
    checkinState.city = c;
    checkinState.spots = cached.slice(0, CHECKIN_PAGE_SIZE_LIMIT);
    checkinState.failed = false;
    checkinState.loaded = true;
    checkinState.loading = false;
    renderCheckinSection();
    if (checkinIsAdmin()) await loadCheckinPending();
    return;
  }
  checkinState.city = c;
  checkinState.loading = true;
  checkinState.failed = false;
  renderCheckinSection();
  try {
    const data = await checkinRpc('get_approved_checkin_spots', { p_city: c });
    const list = (Array.isArray(data) ? data : []).slice(0, CHECKIN_PAGE_SIZE_LIMIT);
    checkinState.spots = list;
    publicDataCacheWrite(cacheKey, list);
    if (checkinIsAdmin()) await loadCheckinPending();
  } catch (e) {
    checkinState.failed = true;
    checkinState.spots = [];
  }
  checkinState.loading = false;
  checkinState.loaded = true;
  renderCheckinSection();
}

// 待审核队列：全站所有城市（不按当前场次筛选），管理员解锁即拉取
async function loadCheckinPending() {
  if (!checkinIsAdmin()) {
    checkinState.pending = [];
    checkinState.adminKeyStale = false;
    checkinState.pendingError = '';
    return;
  }
  if (checkinState.pendingLoading) return;
  const key = getCheckinAdminKey();
  if (!key) {
    checkinState.pending = [];
    checkinState.adminKeyStale = true;
    checkinState.pendingError = 'no-key';
    return;
  }
  checkinState.pendingLoading = true;
  try {
    const data = await checkinRpc('admin_get_pending_checkin_spots', { p_admin_key: key });
    checkinState.pending = Array.isArray(data) ? data : [];
    checkinState.adminKeyStale = false;
    checkinState.pendingError = '';
    // 有待审就直接展开，避免管理员以为“看不到投稿”
    if (checkinState.pending.length) checkinState.pendingOpen = true;
  } catch (e) {
    checkinState.pending = [];
    checkinState.adminKeyStale = isCheckinAuthError(e);
    checkinState.pendingError = checkinState.adminKeyStale ? 'auth' : 'failed';
    try {
      console.warn('[checkin] admin_get_pending_checkin_spots 失败', {
        status: e && e.status, code: e && e.code, detail: e && e.detail, message: e && e.message
      });
    } catch (err) { /* ignore */ }
  } finally {
    checkinState.pendingLoading = false;
    renderCheckinSection();
  }
}

// 解锁 / 锁定 / 打开弹窗后统一刷新：保证「先解锁再开弹窗」与「先开弹窗再解锁」都能看到队列
function refreshCheckinAdminState() {
  const modal = document.getElementById('checkin-modal');
  if (!modal || modal.classList.contains('hidden')) return;
  if (!checkinIsAdmin()) {
    checkinState.pending = [];
    checkinState.pendingOpen = false;
    checkinState.pendingError = '';
    renderCheckinSection();
    return;
  }
  renderCheckinSection();
  loadCheckinPending();
}

// 待审核区「重新输入口令」：一次弹框 → 写入全站统一通道 → 只重拉一次
async function retryCheckinAdminKey() {
  const key = promptCheckinAdminKey('请输入全站管理员密码（与顶部解锁使用同一个）：');
  if (!key) return;
  checkinState.adminKeyStale = false;
  await loadCheckinPending();
  if (checkinState.adminKeyStale) toastError('口令仍未通过校验，请确认与顶部解锁口令一致');
  else showToast('✅ 管理员口令已生效');
  renderCheckinSection();
}

async function submitCheckinSpot() {
  if (typeof window.onerlandReadOnlyGate === 'function' && window.onerlandReadOnlyGate('同款打卡发布')) return;
  const isAdmin = checkinIsAdmin();
  const cityEl = document.getElementById('ci-city');
  const nameEl = document.getElementById('ci-name');
  const noteEl = document.getElementById('ci-note');
  const flavorEl = document.getElementById('ci-flavors');
  const linkEl = document.getElementById('ci-link');
  const city = String((cityEl && cityEl.value) || checkinState.city || '').trim();
  const name = String((nameEl && nameEl.value) || '').trim();
  const note = String((noteEl && noteEl.value) || '').trim();
  const link = typeof normalizeMediaUrl === 'function'
    ? normalizeMediaUrl(linkEl && linkEl.value || '')
    : String((linkEl && linkEl.value) || '').trim();
  if (linkEl && link && linkEl.value !== link) linkEl.value = link;
  if (!city) return toastError('请填写所属城市');
  if (!name) return toastError('请填写具体餐厅 / 地标门店名');
  if (name.length > 30) return toastError('名称请控制在 30 字以内');
  if (note.length > 60) return toastError('备注请控制在 60 字以内');
  const flavors = checkinCategorySupportsFlavors(checkinState.category)
    ? checkinCleanFlavorTokens(flavorEl ? flavorEl.value : checkinState.flavorText)
    : [];
  const srcLink = (/^https?:\/\//i.test(link) ? link : '').replace(/\s+/g, '%20').replace(/\]/g, '%5D');
  const notePayload = [note, flavors.length ? `[[fav:${flavors.join('|')}]]` : '', srcLink ? `[[src:${srcLink}]]` : ''].filter(Boolean).join(' ');
  let proof = checkinState.proofData;
  if (link && !checkinProofIsLink(link)) return toastError('出处链接格式不正确，请填写有效网址');
  if (proof && !checkinProofIsImage(proof) && !checkinProofIsLink(proof)) return toastError('出处格式不正确');
  if (proof.length > 84 * 1024) return toastError('图片过大，请重新压缩后再提交');
  const deviceId = String(typeof getDeviceId === 'function' ? getDeviceId() : 'local-device');
  const btn = document.getElementById('ci-submit-btn');
  if (btn) { btn.disabled = true; btn.textContent = '⏳ 提交中…'; }
  const editingId = String(checkinState.editId || '');
  try {
    if (editingId) {
      await checkinAdminRpc('admin_update_checkin_spot', {
        p_id: editingId,
        p_city: city,
        p_members: checkinState.members,
        p_category: checkinState.category,
        p_spot_name: name,
        p_note: notePayload,
        p_proof_data: proof,
        p_admin_key: ''
      });
      showToast('✅ 已保存修改');
    } else if (isAdmin) {
      await checkinAdminRpc('admin_create_checkin_spot', {
        p_city: city,
        p_members: checkinState.members,
        p_category: checkinState.category,
        p_spot_name: name,
        p_note: notePayload,
        p_proof_data: proof,
        p_device_id: deviceId
      });
      showToast('✅ 已免审直发，立即公开展示');
    } else {
      await checkinRpc('submit_checkin_spot', {
        p_city: city,
        p_members: checkinState.members,
        p_category: checkinState.category,
        p_spot_name: name,
        p_note: notePayload,
        p_proof_data: proof,
        p_device_id: deviceId
      });
      showToast('🎉 投稿成功！审核通过后将在列表公开展示');
    }
    checkinState.formOpen = false;
    checkinState.proofData = '';
    checkinState.proofKb = 0;
    checkinState.members = ['ONER全员'];
    checkinState.category = CHECKIN_CATEGORIES[0];
    checkinState.flavorText = '';
    checkinState.editId = '';
    checkinState.draftName = '';
    checkinState.draftNote = '';
    checkinState.draftLink = '';
    await loadCheckinSpots(city, true);
    if (checkinIsAdmin()) await loadCheckinPending(true);
  } catch (e) {
    const msg = String(e && e.message || '');
    try {
      console.warn('[checkin] 投稿提交失败', {
        fn: isAdmin ? 'admin_create_checkin_spot' : 'submit_checkin_spot',
        status: e && e.status, code: e && e.code, detail: e && e.detail, message: msg
      });
    } catch (err) { /* ignore */ }
    if (msg === 'admin-key-cancelled') toastError('已取消：未提供有效的管理员口令');
    else if (isCheckinAuthError(e) || /Unauthorized/i.test(msg)) toastError('管理员口令未通过校验，请用顶部解锁的同一口令重试');
    else if (e && /note_too_long/.test(String(e.detail || '') + msg)) toastError('备注加出处链接后超出上限，请把备注精简到 20 字内再提交');
    else if (e && e.detail) toastError(`提交失败：${e.detail}（${e.status || 'RPC'}）`);
    else toastError(msg.indexOf('rpc-failed') >= 0 ? '提交失败：后台接口未就绪或已达投稿上限' : `提交失败：${msg}`);
    if (btn) { btn.disabled = false; btn.textContent = editingId ? '💾 保存修改' : (isAdmin ? '➕ 免审发布' : '📮 提交审核'); }
  }
}

async function openCheckinProof(spotId) {
  const spot = checkinState.spots.concat(checkinState.pending).find(sp => String(sp.id) === String(spotId));
  if (!spot) return;
  let proof = String(spot.proof_data || '');
  if (!proof && spot.has_proof) {
    proof = await fetchCheckinProofData(spot.id);
    if (proof) spot.proof_data = proof;
    else {
      toastError('出处图加载失败，请稍后再试');
      return;
    }
  }
  const link = checkinSourceUrl(spot);
  const caption = String(spot.spot_name || spot.brand || '同款出处');
  if (checkinProofIsImage(proof)) {
    openCheckinProofViewer(proof, caption, link);
  } else if (checkinProofIsLink(proof)) {
    window.open(proof, '_blank', 'noopener,noreferrer');
  } else if (link) {
    if (checkinSourceIsInternal(link)) location.href = link;
    else window.open(link, '_blank', 'noopener,noreferrer');
  } else {
    toastError('该打卡点暂无出处');
  }
}

// 出处大图灯箱：图下方直接给「看原帖 / 看原视频 / 站内查看」
function ensureCheckinProofViewer() {
  let box = document.getElementById('checkin-proof-viewer');
  if (box) return box;
  box = document.createElement('div');
  box.id = 'checkin-proof-viewer';
  box.className = 'checkin-proof-viewer hidden';
  box.innerHTML = `
    <div class="checkin-proof-stage" onclick="closeCheckinProofViewer()"></div>
    <figure class="checkin-proof-figure">
      <button type="button" class="checkin-proof-close" onclick="closeCheckinProofViewer()" aria-label="关闭">✕</button>
      <img id="checkin-proof-viewer-img" src="" alt="同款出处截图" />
      <figcaption class="checkin-proof-cap">
        <span id="checkin-proof-viewer-title">👀 同款出处</span>
        <a id="checkin-proof-viewer-link" class="checkin-proof-link hidden" href="#" target="_blank" rel="noopener noreferrer"></a>
      </figcaption>
    </figure>`;
  document.body.appendChild(box);
  document.addEventListener('keydown', ev => {
    if (ev.key === 'Escape') closeCheckinProofViewer();
  });
  return box;
}

function openCheckinProofViewer(src, caption, link) {
  if (!src) return;
  const box = ensureCheckinProofViewer();
  const img = document.getElementById('checkin-proof-viewer-img');
  const title = document.getElementById('checkin-proof-viewer-title');
  const linkEl = document.getElementById('checkin-proof-viewer-link');
  if (img) img.src = src;
  if (title) title.textContent = `👀 ${caption || '同款出处'}`;
  if (linkEl) {
    if (link) {
      linkEl.href = link;
      linkEl.textContent = checkinSourceLabel(link);
      const internal = checkinSourceIsInternal(link);
      if (internal) {
        linkEl.removeAttribute('target');
        linkEl.removeAttribute('rel');
      } else {
        linkEl.setAttribute('target', '_blank');
        linkEl.setAttribute('rel', 'noopener noreferrer');
      }
      linkEl.classList.remove('hidden');
    } else {
      linkEl.classList.add('hidden');
      linkEl.removeAttribute('href');
    }
  }
  box.classList.remove('hidden');
  document.body.classList.add('checkin-proof-open');
}

function closeCheckinProofViewer() {
  const box = document.getElementById('checkin-proof-viewer');
  if (!box || box.classList.contains('hidden')) return;
  box.classList.add('hidden');
  document.body.classList.remove('checkin-proof-open');
  const img = document.getElementById('checkin-proof-viewer-img');
  if (img) img.removeAttribute('src');
}

window.openCheckinProofViewer = openCheckinProofViewer;
window.closeCheckinProofViewer = closeCheckinProofViewer;

function toggleCheckinPending() {
  checkinState.pendingOpen = !checkinState.pendingOpen;
  renderCheckinSection();
}

async function adminReviewCheckin(spotId) {
  try {
    await checkinAdminRpc('admin_review_checkin_spot', { p_id: String(spotId), p_action: 'approve' });
    showToast('✅ 已通过并公开');
    await loadCheckinSpots(checkinState.city, true);
  } catch (e) {
    if (e && (e.message === 'admin-key-cancelled' || e.authFailed)) return toastError('已取消：未提供有效管理员口令');
    toastError('审核失败，请稍后重试');
  }
}

async function adminRejectCheckin(spotId) {
  try {
    await checkinAdminRpc('admin_review_checkin_spot', { p_id: String(spotId), p_action: 'reject' });
    checkinState.pending = checkinState.pending.filter(sp => String(sp.id) !== String(spotId));
    renderCheckinSection();
    showToast('🗑️ 已驳回并彻底删除');
  } catch (e) {
    if (e && (e.message === 'admin-key-cancelled' || e.authFailed)) return toastError('已取消：未提供有效管理员口令');
    toastError('驳回失败，请稍后重试');
  }
}

async function deleteApprovedCheckin(spotId) {
  try {
    await checkinAdminRpc('admin_review_checkin_spot', { p_id: String(spotId), p_action: 'delete' });
    publicDataCacheClear(`${CHECKIN_SPOTS_CACHE_PREFIX}${checkinState.city}`);
    checkinState.spots = checkinState.spots.filter(sp => String(sp.id) !== String(spotId));
    renderCheckinSection();
    showToast('🗑️ 已删除该打卡点');
  } catch (e) {
    if (e && (e.message === 'admin-key-cancelled' || e.authFailed)) return toastError('已取消：未提供有效管理员口令');
    toastError('删除失败，请稍后重试');
  }
}

function cleanCheckinShopName(item) {
  const raw = String((item && (item.spot_name || item.shop_name || item.name || item.title)) || '').trim();
  // 剥离前导 emoji / 图标 / 空白（兼容常见表情、ZWJ、变体选择符与代理对）
  const leadingEmoji = /^(?:[\s\u00A0\u200D\uFE0F\u20E3\u2190-\u21FF\u2300-\u27BF\u2900-\u297F\u2B00-\u2BFF]|[\uD800-\uDBFF][\uDC00-\uDFFF])+/;
  return raw.replace(leadingEmoji, '').trim();
}

function checkinShopSearchKeyword(city, shopName) {
  const c = String(city || '').trim();
  const name = String(shopName || '').trim();
  if (!name) return c;
  if (!c || name.includes(c)) return name;
  return `${c} ${name}`;
}

function checkinCategorySupportsFlavors(category) {
  return /^🍜|^☕/.test(String(category || '').trim());
}

function checkinCleanFlavorTokens(raw) {
  return String(raw || '')
    .split(/[,，、|\n]/)
    .map(v => v.replace(/[\r\n\t]/g, ' ').replace(/['"<>]/g, '').trim())
    .filter(Boolean)
    .map(v => v.slice(0, 12))
    .filter((v, i, arr) => arr.indexOf(v) === i)
    .slice(0, 3);
}

function checkinFlavorsFromSpot(sp) {
  const custom = [];
  const rawList = Array.isArray(sp && sp.flavor_tags) ? sp.flavor_tags : (Array.isArray(sp && sp.flavors) ? sp.flavors : []);
  rawList.forEach(v => custom.push(...checkinCleanFlavorTokens(v)));
  const note = String((sp && sp.note) || '');
  const marker = note.match(CHECKIN_FLAVOR_MARK_RE);
  if (marker && marker[1]) custom.push(...checkinCleanFlavorTokens(marker[1]));
  return CHECKIN_BASE_FLAVORS.concat(custom.filter(v => !CHECKIN_BASE_FLAVORS.includes(v)));
}

function checkinNoteText(sp) {
  return String((sp && sp.note) || '')
    .replace(CHECKIN_FLAVOR_MARK_RE, ' ')
    .replace(CHECKIN_SRC_MARK_RE, ' ')
    .trim();
}

// 出处链接：视频 / 原帖 / 站内页面，存在 note 的 [[src:…]] 标记里
function checkinSourceUrl(sp) {
  const m = String((sp && sp.note) || '').match(CHECKIN_SRC_MARK_RE);
  const url = m && m[1] ? String(m[1]).trim() : '';
  return /^https?:\/\//i.test(url) ? url : '';
}

function checkinSourceIsInternal(url) {
  try {
    const u = new URL(url);
    return u.origin === location.origin;
  } catch (e) { return false; }
}

function checkinSourceLabel(url) {
  if (checkinSourceIsInternal(url)) return '🎫 站内查看';
  if (/(bilibili\.com|b23\.tv|youtu\.be|youtube\.com|douyin\.com|kuaishou\.com|v\.qq\.com|ixigua\.com)/i.test(url)) return '▶️ 看原视频';
  return '🔗 看原帖';
}

function checkinSourceBtnHtml(sp) {
  const url = checkinSourceUrl(sp);
  if (!url) return '';
  const internal = checkinSourceIsInternal(url);
  return `<a class="checkin-mini-btn checkin-src-btn" href="${travelEsc(url)}" ${internal ? '' : 'target="_blank" rel="noopener noreferrer"'} onclick="event.stopPropagation()">${checkinSourceLabel(url)}</a>`;
}

function checkinFlavorLocalMap() {
  try {
    const raw = JSON.parse(localStorage.getItem(CHECKIN_FLAVOR_LOCAL_KEY) || '{}');
    return raw && typeof raw === 'object' ? raw : {};
  } catch (e) { return {}; }
}

function checkinFlavorLocalState(spotId) {
  const entry = checkinFlavorLocalMap()[String(spotId)] || {};
  return {
    counts: entry.counts && typeof entry.counts === 'object' ? entry.counts : {},
    myTags: Array.isArray(entry.myTags) ? entry.myTags : []
  };
}

function checkinFlavorStats(spotId) {
  const cached = checkinFlavorCache.get(String(spotId));
  if (cached) return cached;
  return checkinFlavorLocalState(spotId);
}

// 口味投票的展开状态：默认「没人投过」就全展示，一旦有票（含自己投过）就收成一行
const checkinFlavorExpanded = new Set();

function checkinFlavorBlockInner(spotId, flavors) {
  const stats = checkinFlavorStats(spotId);
  const counts = stats.counts || {};
  const myTags = Array.isArray(stats.myTags) ? stats.myTags : [];
  const total = flavors.reduce((sum, f) => sum + Math.max(0, Number(counts[f] || 0)), 0);
  const safeId = String(spotId).replace(/['"<>]/g, '');
  const hasVotes = total > 0 || myTags.length > 0;
  const expanded = checkinFlavorExpanded.has(String(spotId));
  const collapsed = hasVotes && !expanded;
  return `
    <div class="checkin-flavor-title">
      <span>🍽️ 同款口味投票</span>
      <span>${collapsed ? `<button type="button" class="checkin-flavor-more" onclick="toggleCheckinFlavorExpand('${safeId}')">展开 ▾</button>` : (hasVotes ? `<button type="button" class="checkin-flavor-more" onclick="toggleCheckinFlavorExpand('${safeId}')">收起 ▴</button>` : '点选，再点取消 · 同一设备限 1 票')}</span>
    </div>
    <div class="checkin-flavor-list${collapsed ? ' is-one-line' : ''}">
      ${flavors.map(flavor => {
        const count = Math.max(0, Number(counts[flavor] || 0));
        const pct = total ? Math.round(count / total * 100) : 0;
        const active = myTags.includes(flavor);
        const safeFlavor = String(flavor).replace(/['"<>]/g, '');
        return `<button type="button" class="checkin-flavor-pill ${active ? 'is-active' : ''}" aria-pressed="${active}" onclick="toggleCheckinFlavorVote('${safeId}','${safeFlavor}')">
          <span>${travelEsc(flavor)}</span><b>${count}</b><i style="--flavor-pct:${pct}%"></i>
        </button>`;
      }).join('')}
    </div>`;
}

function checkinFlavorBlockHtml(spotId, flavors) {
  checkinFlavorOptions.set(String(spotId), flavors);
  return `<div class="checkin-flavor-block" data-checkin-flavor-block="${travelEsc(spotId)}">${checkinFlavorBlockInner(spotId, flavors)}</div>`;
}

async function hydrateCheckinFlavors(root) {
  if (!root) return;
  const blocks = Array.from(root.querySelectorAll('[data-checkin-flavor-block]'));
  await Promise.all(blocks.map(async block => {
    const spotId = String(block.dataset.checkinFlavorBlock || '');
    const flavors = checkinFlavorOptions.get(spotId);
    if (!spotId || !flavors) return;
    if (typeof securityRpc !== 'function' || typeof getDeviceSignature !== 'function') return;
    try {
      const data = await securityRpc('get_security_votes', {
        p_show_id: `checkin-flavor:${spotId}`,
        p_hw_hash: getDeviceSignature(),
        p_venue: ''
      });
      const raw = data && (data.counts || data.tags) || {};
      const counts = {};
      Object.keys(raw).forEach(k => { counts[k] = Math.max(0, Number(raw[k] || 0)); });
      const myTags = Array.isArray(data && data.my_tags) ? data.my_tags.map(String) : [];
      checkinFlavorCache.set(spotId, { counts, myTags });
      if (block.isConnected) block.innerHTML = checkinFlavorBlockInner(spotId, flavors);
    } catch (e) { /* 保持本机轻量投票状态 */ }
  }));
}

function toggleCheckinFlavorExpand(spotId) {
  const id = String(spotId || '');
  if (checkinFlavorExpanded.has(id)) checkinFlavorExpanded.delete(id);
  else checkinFlavorExpanded.add(id);
  refreshCheckinFlavorBlock(id);
}
window.toggleCheckinFlavorExpand = toggleCheckinFlavorExpand;

function refreshCheckinFlavorBlock(spotId) {
  const box = document.getElementById('checkin-spots-box');
  if (!box) return;
  const block = Array.from(box.querySelectorAll('[data-checkin-flavor-block]'))
    .find(el => String(el.dataset.checkinFlavorBlock || '') === String(spotId));
  const flavors = checkinFlavorOptions.get(String(spotId));
  if (block && flavors) block.innerHTML = checkinFlavorBlockInner(spotId, flavors);
}

async function toggleCheckinFlavorVote(spotId, flavor) {
  const id = String(spotId || '');
  const label = String(flavor || '').replace(/['"<>]/g, '').trim();
  if (!id || !label) return;
  const current = checkinFlavorStats(id);
  const previous = Array.isArray(current.myTags) ? current.myTags.slice() : [];
  const active = previous.includes(label);
  const removed = active ? [label] : previous.filter(v => v !== label);
  const myTags = active ? [] : [label];
  const counts = Object.assign({}, current.counts || {});
  removed.forEach(tag => { counts[tag] = Math.max(0, Number(counts[tag] || 0) - 1); });
  if (!active) counts[label] = Math.max(0, Number(counts[label] || 0) + 1);
  checkinFlavorCache.set(id, { counts, myTags });
  try {
    const map = checkinFlavorLocalMap();
    map[id] = { counts, myTags };
    localStorage.setItem(CHECKIN_FLAVOR_LOCAL_KEY, JSON.stringify(map));
  } catch (e) { /* ignore */ }
  refreshCheckinFlavorBlock(id);
  if (typeof securityRpc !== 'function' || typeof getDeviceSignature !== 'function') return;
  try {
    for (const tag of removed) {
      await securityRpc('submit_security_vote', {
        p_show_id: `checkin-flavor:${id}`,
        p_tag: tag,
        p_hw_hash: getDeviceSignature(),
        p_venue: ''
      });
    }
    if (!active) {
      await securityRpc('submit_security_vote', {
        p_show_id: `checkin-flavor:${id}`,
        p_tag: label,
        p_hw_hash: getDeviceSignature(),
        p_venue: ''
      });
    }
    const data = await securityRpc('get_security_votes', {
      p_show_id: `checkin-flavor:${id}`,
      p_hw_hash: getDeviceSignature(),
      p_venue: ''
    });
    const raw = data && (data.counts || data.tags) || null;
    if (raw) {
      const serverCounts = {};
      Object.keys(raw).forEach(k => { serverCounts[k] = Math.max(0, Number(raw[k] || 0)); });
      const serverMy = Array.isArray(data.my_tags) ? data.my_tags.map(String) : myTags;
      checkinFlavorCache.set(id, { counts: serverCounts, myTags: serverMy });
      refreshCheckinFlavorBlock(id);
    }
  } catch (e) {
    if (typeof showToast === 'function') showToast('本机已记录这一票；云端同步稍后重试');
  }
}

function checkinRowsHtml(list, adminSide, city) {
  if (!list.length) return '';
  return list.map(sp => {
    const proof = String(sp.proof_data || '');
    const hasProof = Boolean(sp.has_proof) || checkinProofIsImage(proof) || checkinProofIsLink(proof);
    const members = checkinMembersText(sp.members);
    const cleanShopName = cleanCheckinShopName(sp);
    const shopKeyword = checkinShopSearchKeyword(city, cleanShopName);
    const noteText = checkinNoteText(sp);
    const flavorHtml = (sp.category && checkinCategorySupportsFlavors(sp.category))
      ? checkinFlavorBlockHtml(sp.id, checkinFlavorsFromSpot(sp))
      : '';
    const dianpingUrl = `https://m.dianping.com/shoplist/search?keyword=${encodeURIComponent(shopKeyword)}`;
    const mapArgs = `'${travelEsc(shopKeyword).replace(/'/g, "")}', '${travelEsc(String(city || '').trim()).replace(/'/g, "")}'`;
    const headActions = [
      cleanShopName ? `<button type="button" class="checkin-mini-btn checkin-shop-btn" title="大众点评搜同款" onclick="event.stopPropagation(); openThirdPartyApp('dianping://shoplist/search?keyword=${encodeURIComponent(shopKeyword)}', '${dianpingUrl}')">⭐ 点评</button>` : '',
      cleanShopName ? `<button type="button" class="checkin-mini-btn checkin-shop-btn" title="地图导航" onclick="event.stopPropagation(); openMapForPlace(${mapArgs})">🗺️ 地图</button>` : '',
      (hasProof || checkinSourceUrl(sp)) ? `<button type="button" class="checkin-mini-btn checkin-head-proof" title="查看出处" onclick="openCheckinProof('${travelEsc(sp.id)}')">👀 出处</button>` : '',
      adminSide === 'approved' ? `<button type="button" class="checkin-mini-btn checkin-head-edit" title="编辑" onclick="openCheckinEdit('${travelEsc(sp.id)}')">✏️</button>` : '',
      adminSide ? `<button type="button" class="checkin-mini-btn is-danger checkin-head-delete" title="${adminSide === 'pending' ? '驳回删除' : '删除'}" onclick="${adminSide === 'pending' ? 'adminRejectCheckin' : 'deleteApprovedCheckin'}('${travelEsc(sp.id)}')">🗑️</button>` : ''
    ].filter(Boolean).join('');
    return `
      <div class="checkin-row is-approved">
        <div class="checkin-card-head">
          <div class="checkin-name">${checkinCategoryIcon(sp.category)} ${travelEsc(cleanShopName || '未命名打卡点')}</div>
          <div class="checkin-head-acts">${headActions}</div>
        </div>
        <div class="checkin-tags">
          ${checkinMemberTagsHtml(sp.members)}
          <span class="checkin-tag">${travelEsc(sp.category || '🍜 餐厅美食')}</span>
        </div>
        ${noteText ? `<div class="checkin-note" title="${travelEsc(noteText)}">${travelEsc(noteText)}</div>` : ''}
        ${flavorHtml}
      </div>`;
  }).join('');
}

async function openCheckinEdit(spotId) {
  if (!checkinIsAdmin()) return toastError('请先解锁管理员口令后再编辑');
  const sp = checkinState.spots.concat(checkinState.pending).find(x => String(x.id) === String(spotId));
  if (!sp) return toastError('未找到这条打卡点，请刷新后重试');
  checkinState.editId = String(sp.id);
  checkinState.members = Array.isArray(sp.members) && sp.members.length ? sp.members.slice() : ['ONER全员'];
  checkinState.category = CHECKIN_CATEGORIES.includes(sp.category) ? sp.category : CHECKIN_CATEGORIES[0];
  let proof = String(sp.proof_data || '');
  if (!proof && sp.has_proof) proof = await fetchCheckinProofData(sp.id);
  checkinState.proofData = checkinProofIsImage(proof) ? proof : '';
  checkinState.proofKb = 0;
  checkinState.flavorText = (checkinFlavorsFromSpot(sp) || []).join(', ');
  checkinState.draftName = (typeof cleanCheckinShopName === 'function' ? cleanCheckinShopName(sp) : '') || String(sp.spot_name || '');
  checkinState.draftNote = checkinNoteText(sp) || '';
  checkinState.draftLink = checkinSourceUrl(sp) || (checkinProofIsLink(proof) ? proof : '');
  checkinState.formOpen = true;
  renderCheckinSection();
  setTimeout(() => {
    const el = document.getElementById('ci-name');
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.focus({ preventScroll: true });
  }, 90);
}
window.openCheckinEdit = openCheckinEdit;

function cancelCheckinEdit() {
  checkinState.editId = '';
  checkinState.draftName = '';
  checkinState.draftNote = '';
  checkinState.draftLink = '';
  checkinState.formOpen = false;
  checkinState.members = ['ONER全员'];
  checkinState.category = CHECKIN_CATEGORIES[0];
  checkinState.proofData = '';
  checkinState.proofKb = 0;
  checkinState.flavorText = '';
  renderCheckinSection();
}
window.cancelCheckinEdit = cancelCheckinEdit;

function buildCheckinFormHtml(isAdmin, city) {
  if (!checkinState.formOpen) return '';
  const proof = checkinState.proofData;
  const cats = CHECKIN_CATEGORIES.map(cat =>
    `<button type="button" class="checkin-chip ${checkinState.category === cat ? 'is-active' : ''}" onclick="setCheckinCategory('${travelEsc(cat)}')">${travelEsc(cat)}</button>`
  ).join('');
  const mems = CHECKIN_MEMBERS.map(m =>
    `<button type="button" class="checkin-chip ${checkinState.members.includes(m) ? 'is-active' : ''}" onclick="toggleCheckinMember('${travelEsc(m)}')">${travelEsc(m)}</button>`
  ).join('');
  return `
    <div class="checkin-form">
      ${checkinState.editId ? `<div class="checkin-form-edit-hint">✏️ 正在编辑已有打卡点，保存后立即更新（不会新增一条）</div>` : ''}
      <div class="checkin-form-row">
        <input id="ci-city" class="checkin-input" type="text" maxlength="12" value="${travelEsc(city)}" placeholder="所属城市" />
        <input id="ci-name" class="checkin-input" type="text" maxlength="30" value="${travelEsc(checkinState.draftName)}" placeholder="具体门店名（必填，30 字内，如：海底捞·朝阳大悦城店）" />
      </div>
      <div class="checkin-form-block">
        <div class="checkin-form-label">关联成员（可多选）</div>
        <div class="checkin-chip-row">${mems}</div>
      </div>
      <div class="checkin-form-block">
        <div class="checkin-form-label">分类</div>
        <div class="checkin-chip-row">${cats}</div>
      </div>
      <input id="ci-note" class="checkin-input" type="text" maxlength="60" value="${travelEsc(checkinState.draftNote)}" placeholder="备注说明（选填，60 字内，如：必点菜 / 拍照机位）" />
      ${checkinCategorySupportsFlavors(checkinState.category) ? `<input id="ci-flavors" class="checkin-input" type="text" maxlength="60" value="${travelEsc(checkinState.flavorText)}" oninput="updateCheckinFlavorDraft(this.value)" placeholder="推荐口味/单品投票项（选填，用逗号分隔，如：牛油微辣, 现炸酥肉）" />` : ''}
      <div class="checkin-proof-box">
        <label class="checkin-upload-btn">
          📷 上传同款出处截图（官方物料）
          <input type="file" accept="image/*" class="hidden" onchange="handleCheckinImage(this)" />
        </label>
        ${checkinState.proofKb ? `<span class="checkin-proof-tip">✅ 已自动压缩至 ${checkinState.proofKb} KB <button type="button" class="checkin-link-btn" onclick="clearCheckinProof()">移除</button></span>` : ''}
        ${proof && checkinProofIsImage(proof) ? `<img src="${proof}" alt="同款截图预览" class="checkin-proof-thumb" onclick="openCheckinProofPreview()" />` : ''}
      </div>
      <input id="ci-link" class="checkin-input" type="url" maxlength="300" value="${travelEsc(checkinState.draftLink)}" placeholder="出处视频 / 原帖 / 站内链接（选填，https:// 开头）" onblur="normalizeMediaUrlInput(this)" />
      <div class="checkin-form-actions">
        <button type="button" id="ci-submit-btn" class="checkin-submit" onclick="submitCheckinSpot()">${checkinState.editId ? '💾 保存修改' : (isAdmin ? '➕ 免审发布' : '📮 提交审核')}</button>
        ${checkinState.editId ? `<button type="button" class="checkin-cancel-btn" onclick="cancelCheckinEdit()">取消编辑</button>` : ''}
      </div>
    </div>`;
}

function openCheckinProofPreview() {
  if (checkinState.proofData && checkinProofIsImage(checkinState.proofData)) {
    openCheckinProofViewer(checkinState.proofData, '同款截图预览', '');
  }
}

function renderCheckinSection() {
  const box = document.getElementById('checkin-spots-box');
  if (!box) return;
  const isAdmin = checkinIsAdmin();
  const city = String(checkinState.city || box.dataset.city || '').trim();
  const spots = checkinState.spots;
  const visibleSpots = checkinFilteredSpots(spots);
  const memberFilter = String(checkinState.memberFilter || 'ONER全员');
  const filterLabel = ` · 仅 ${memberFilter}`;
  const pending = isAdmin ? checkinState.pending : [];
  const memberChips = CHECKIN_MEMBERS.map(m =>
    `<button type="button" class="checkin-chip ${checkinState.memberFilter === m ? 'is-active' : ''}" onclick="setCheckinMemberFilter('${travelEsc(m)}')">${travelEsc(m)}</button>`
  ).join('');

  box.innerHTML = `
    <div class="checkin-member-bar">
      <div class="checkin-member-title">🔍 成员同款检索</div>
      <div class="checkin-chip-row">${memberChips}</div>
    </div>

    <div class="checkin-list-head">
      <span>📍 ${travelEsc(city)} · 同款打卡 (${visibleSpots.length})${travelEsc(filterLabel)}</span>
    </div>
    ${checkinState.loading
      ? `<div class="checkin-empty">⏳ 正在加载同款打卡点…</div>`
      : visibleSpots.length
        ? `<div class="checkin-list">${checkinRowsHtml(visibleSpots, isAdmin ? 'approved' : '', city)}</div>`
        : `<div class="checkin-empty">${checkinState.failed ? '暂时无法加载打卡点，稍后再看看～' : (spots.length ? `没有「${travelEsc(memberFilter)}」标签的打卡，切换其他成员标签看看` : '还没有同款打卡点，欢迎下方投稿~')}</div>`}

    <button type="button" class="checkin-toggle-form" onclick="toggleCheckinForm()">
      ${checkinState.formOpen ? '✕ 收起表单' : (isAdmin ? '➕ 录入同款打卡点（免审直发）' : '➕ 投稿同款打卡点（需审核）')}
    </button>
    ${buildCheckinFormHtml(isAdmin, city)}

    ${isAdmin ? `
      <div class="checkin-admin">
        <button type="button" class="checkin-admin-head" onclick="toggleCheckinPending()">
          ⏳ 待审核同款投稿（${checkinState.pendingLoading ? '…' : pending.length} 条） <span>${checkinState.pendingOpen ? '▴' : '▾'}</span>
        </button>
        ${checkinState.adminKeyStale ? `<div class="checkin-empty">🔑 管理员口令未通过校验，<button type="button" class="checkin-link-btn" onclick="retryCheckinAdminKey()">点此重新输入</button></div>` : ''}
        ${(!checkinState.adminKeyStale && checkinState.pendingError === 'failed') ? `<div class="checkin-empty">⚠️ 待审核队列拉取失败，<button type="button" class="checkin-link-btn" onclick="loadCheckinPending()">点此重试</button></div>` : ''}
        ${checkinState.pendingOpen ? (pending.length
          ? `<div class="checkin-list">${pending.map(sp => `
              <div class="checkin-row is-pending">
                <div class="checkin-main">
                  <div class="checkin-name">${checkinCategoryIcon(sp.category)} ${travelEsc(sp.spot_name || '未命名')}</div>
                  <div class="checkin-tags">
                    ${checkinMemberTagsHtml(sp.members)}
                    <span class="checkin-tag">${travelEsc(sp.city || '')}</span>
                    <span class="checkin-tag">${travelEsc(sp.category || '')}</span>
                  </div>
                  ${checkinNoteText(sp) ? `<div class="checkin-note">${travelEsc(checkinNoteText(sp))}</div>` : ''}
                  ${checkinProofIsImage(String(sp.proof_data || '')) ? `<img src="${sp.proof_data}" class="checkin-proof-thumb" alt="待审核截图" onclick="openCheckinProof('${travelEsc(sp.id)}')" />` : ''}
                </div>
                <div class="checkin-side">
                  ${sp.proof_data ? `<button type="button" class="checkin-mini-btn" onclick="openCheckinProof('${travelEsc(sp.id)}')">👀 查看</button>` : ''}
                  ${checkinSourceBtnHtml(sp)}
                  <button type="button" class="checkin-mini-btn" onclick="openCheckinEdit('${travelEsc(sp.id)}')">✏️ 编辑</button>
                  <button type="button" class="checkin-mini-btn is-ok" onclick="adminReviewCheckin('${travelEsc(sp.id)}')">✅ 通过并公开</button>
                  <button type="button" class="checkin-mini-btn is-danger" onclick="adminRejectCheckin('${travelEsc(sp.id)}')">🗑️ 驳回删除</button>
                </div>
              </div>`).join('')}</div>`
          : `<div class="checkin-empty">暂无待审核投稿</div>`) : ''}
      </div>` : ''}
  `;
  void hydrateCheckinFlavors(box);
}

// 🍜 同款打卡独立弹窗：顶部三张官方/站外入口卡
function buildCheckinQuickLinks(city) {
  const c = String(city || '').trim() || '当地';
  const enc = encodeURIComponent;
  return [
    {
      label: '大众点评 · 城市必吃榜',
      icon: '🍽️',
      desc: `${c} 本地特色美食排行`,
      url: `https://www.dianping.com/search/keyword/0/0_${enc(`${c} 必吃榜`)}`,
      appUrl: `dianping://shoplist/search?keyword=${enc(`${c} 必吃榜`)}`
    },
    {
      label: '小红书 · 城市美食',
      icon: '📕',
      desc: `${c} 探店与排队攻略`,
      url: `https://www.bing.com/search?q=${enc(`site:xiaohongshu.com ${c} 必吃`)}`,
      appUrl: `XHS_SEARCH|${enc(`${c} 必吃`)}`
    }
  ];
}

// 城市美食直达卡：横排紧凑卡片（图标 + 标题 + 一行说明 + 箭头），避免大片留白
function checkinQuickCards(list) {
  return (list || []).map(item => {
    const inner = `
        <span class="cq-ico">${travelEsc(item.icon || '🔗')}</span>
        <span class="cq-text">
          <span class="cq-title">${travelEsc(item.label)}</span>
          <span class="cq-desc">${travelEsc(item.desc || '')}</span>
        </span>
        <span class="cq-arrow">↗</span>`;
    if (item.appUrl) {
      return `<button type="button" class="cq-card" onclick="openThirdPartyApp('${travelEsc(resolveAppScheme(item.appUrl))}', '${travelEsc(item.url)}')">${inner}</button>`;
    }
    return `<a class="cq-card" href="${travelEsc(item.url)}" target="_blank" rel="noopener noreferrer">${inner}</a>`;
  }).join('');
}

function buildHotelPanelHtml(show, city, venue) {
  const c = String(city || '').trim() || '当地';
  const v = String(venue || c).trim();
  const checkIn = String((show && show.date) || '').slice(0, 10);
  const checkOut = checkIn ? travelShiftDate(checkIn, 1) : '';
  const enc = encodeURIComponent;
  const dateQs = checkIn ? `&checkin=${checkIn}${checkOut ? `&checkout=${checkOut}` : ''}` : '';
  const items = [
    {
      label: `📍 ${v} 周边酒店`,
      desc: '按距离排序 · 已带入日期',
      url: `https://i.meituan.com/hotel/?cityName=${enc(c)}&keyword=${enc(v)}${dateQs}`,
      appUrl: `imeituan://www.meituan.com/search?q=${enc(`${v} 周边 酒店`)}`
    },
    {
      label: `🏨 ${c} 场馆周边 · 携程`,
      desc: '酒店列表 · 可按距离/价格筛',
      url: `https://m.ctrip.com/webapp/hotel/hotellist?cityName=${enc(c)}&keyword=${enc(v)}${checkIn ? `&checkin=${checkIn}` : ''}${checkOut ? `&checkout=${checkOut}` : ''}`,
      appUrl: `ctrip://wireless/hotel/hotellist?cityName=${enc(c)}&keyword=${enc(v)}${checkIn ? `&checkIn=${checkIn}` : ''}${checkOut ? `&checkOut=${checkOut}` : ''}`
    },
    {
      label: `🚇 ${c} 地铁沿线酒店`,
      desc: '通勤方便 · 散场好回',
      url: `https://i.meituan.com/hotel/?cityName=${enc(c)}&keyword=${enc(`${c} 地铁 酒店`)}${dateQs}`,
      appUrl: `imeituan://www.meituan.com/search?q=${enc(`${c} 地铁 酒店`)}`
    },
    {
      label: `🚄 ${c} 高铁站周边酒店`,
      desc: '返程方便 · 次日好赶车',
      url: `https://i.meituan.com/hotel/?cityName=${enc(c)}&keyword=${enc(`${c} 高铁站 酒店`)}${dateQs}`,
      appUrl: `imeituan://www.meituan.com/search?q=${enc(`${c} 高铁站 酒店`)}`
    }
  ];
  return `
    <div class="travel-hotel-block">
      <div class="travel-hotel-head">🧭 ${travelEsc(c)} · 住宿快捷搜索${checkIn ? ` · ${travelEsc(checkIn)} 入住` : ''}</div>
      <div class="travel-link-grid travel-hotel-landmarks">
        ${items.map(item => `
          <div class="travel-link-wrap">
            <button type="button" class="travel-link" onclick="openThirdPartyApp('${travelEsc(item.appUrl)}', '${travelEsc(item.url)}')">
              <span class="travel-link-label">${travelEsc(item.label)} <span class="travel-link-arrow">↗</span></span>
              <span class="travel-link-desc">${travelEsc(item.desc)}</span>
            </button>
          </div>`).join('')}
      </div>
    </div>
    <div class="travel-hotel-note">搜索词、城市与入住日期已预填，点进去由平台按距离与价格排序；本站不提供报价，也不参与任何交易。</div>
  `;
}

// 出行比价的分组数据：机票 / 高铁 / 同城交通 / 酒店
// 09087ba 重构酒店白名单时这个函数被误删，导致弹窗只剩顶部的地点与日期控件
function buildTravelGroups() {
  const show = travelHelperState.show || {};
  const dest = travelCityMeta(show.city);
  const origin = travelCityMeta(travelHelperState.origin);
  const originHubs = travelCityHubs(origin.city);
  const originPick = originHubs.find(h => h.id === travelHelperState.originHub) || null;
  const originRail = (originPick && originPick.kind === 'rail') ? originPick : (originHubs.find(h => h.kind === 'rail') || { name: origin.station || origin.city, iata: origin.iata || '' });
  const originAir = (originPick && originPick.kind === 'air') ? originPick : (originHubs.find(h => h.kind === 'air') || { name: origin.city, iata: origin.iata || '' });
  const venue = String(show.venue || dest.city || '').trim() || dest.city;
  const depart = travelHelperState.depart;
  const back = travelHelperState.ret;
  const enc = encodeURIComponent;
  const hubs = travelCityHubs(dest.city);
  const hub = selectedTravelHub(dest.city);
  const railHub = hub.kind === 'rail' ? hub : (hubs.find(h => h.kind === 'rail') || hub);
  const airHub = hub.kind === 'air' ? hub : (hubs.find(h => h.kind === 'air') || null);
  const flightToCode = hub.iata || dest.iata || '';
  const trainTo = railHub.name || dest.station || dest.city;
  const hubSuffix = hubs.length > 1 ? ` · ${hub.name}` : '';
  const flightParams = `fromCity=${enc(origin.city)}&toCity=${enc(dest.city)}&fromCode=${enc(originAir.iata || origin.iata || '')}&toCode=${enc(flightToCode)}&departDate=${enc(depart)}`;
  const trainParams = `fromStation=${enc(originRail.name || origin.station || origin.city)}&toStation=${enc(trainTo)}&trainDate=${enc(depart)}`;
  const keyword = `${origin.city} → ${dest.city}${hubSuffix}${depart || back ? ` ${depart || ''}${back ? `至${back}` : ''}` : ''}${venue ? ` ${venue}` : ''}`.trim();

  return {
    origin,
    dest,
    venue,
    keyword: keyword.replace(/\s+/g, ' '),
    groups: [
      {
        id: 'flights',
        icon: '✈️',
        title: '机票',
        hint: `${originAir.name || origin.city} → ${hub.kind === 'air' ? hub.name : (flightToCode || dest.city)}${depart ? ` · ${depart}` : ''}`,
        links: [
          { label: '携程机票 · 去程', appUrl: 'ctrip://', desc: `${origin.city} → ${dest.city}${depart ? ` · ${depart}` : ''}`, url: `https://m.ctrip.com/html5/flight/swift/index?dcity=${enc(origin.city)}&acity=${enc(dest.city)}${depart ? `&ddate=${enc(depart)}` : ''}` },
          ...(back ? [{ label: '携程机票 · 返程', appUrl: 'ctrip://', desc: `${dest.city} → ${origin.city} · ${back}`, url: `https://m.ctrip.com/html5/flight/swift/index?dcity=${enc(dest.city)}&acity=${enc(origin.city)}&ddate=${enc(back)}` }] : []),
          { label: '飞猪机票', appUrl: 'tbopen://m.taobao.com/tbopen/index.html', desc: '飞猪首页', url: 'https://www.fliggy.com/air/' }
        ]
      },
      {
        id: 'trains',
        icon: '🚄',
        title: '高铁',
        hint: `${originRail.name || origin.city} → ${trainTo}${depart ? ` · ${depart}` : ''}`,
        links: [
          { label: '携程火车票 · 去程', appUrl: 'ctrip://', desc: `${originRail.name || origin.city} → ${trainTo}${depart ? ` · ${depart}` : ''}`, url: `https://m.ctrip.com/webapp/train/list?${trainParams}` },
          ...(back ? [{ label: '携程火车票 · 返程', appUrl: 'ctrip://', desc: `${trainTo} → ${originRail.name || origin.city} · ${back}`, url: `https://m.ctrip.com/webapp/train/list?fromStation=${enc(trainTo)}&toStation=${enc(originRail.name || origin.city)}&trainDate=${enc(back)}` }] : []),
          { label: '铁路 12306 官方', desc: '官网首页', url: 'https://www.12306.cn/index/' }
        ]
      },
      {
        id: 'local',
        icon: '🚇',
        title: '同城交通',
        hint: `${venue} · 地铁 / 打车`,
        links: [
          ...(airHub ? [{
            label: `✈️ ${airHub.name} → 场馆`,
            desc: '落地后换乘方案',
            url: `https://api.map.baidu.com/direction?origin=${enc(airHub.name)}&destination=${enc(venue)}&region=${enc(dest.city)}&mode=transit&output=html&src=webapp.onerland.onerland`,
            appUrl: `baidumap://map/direction?origin=${enc(airHub.name)}&destination=${enc(venue)}&region=${enc(dest.city)}&mode=transit&src=onerland`
          }] : []),
          ...(railHub && railHub.kind === 'rail' ? [{
            label: `🚄 ${railHub.name} → 场馆`,
            desc: '出站后换乘方案',
            url: `https://api.map.baidu.com/direction?origin=${enc(railHub.name)}&destination=${enc(venue)}&region=${enc(dest.city)}&mode=transit&output=html&src=webapp.onerland.onerland`,
            appUrl: `baidumap://map/direction?origin=${enc(railHub.name)}&destination=${enc(venue)}&region=${enc(dest.city)}&mode=transit&src=onerland`
          }] : []),
          {
            label: '高德地图 · 路线 / 打车',
            desc: `${venue} · 地图 / 打车`,
            url: `https://uri.amap.com/search?keyword=${enc(venue)}&city=${enc(dest.city)}&src=onerland&callnative=1`,
            appUrl: `AMAP_POI|${enc(venue)}|${enc(dest.city)}`
          },
          {
            label: '百度地图 · 路线规划',
            desc: `${venue} · 公交 / 步行`,
            url: `https://api.map.baidu.com/direction?destination=${enc(venue)}&mode=transit&output=html&src=webapp.onerland.onerland`,
            appUrl: `baidumap://map/direction?destination=${enc(venue)}&mode=transit&src=onerland`
          }
        ]
      },
      {
        id: 'hotels',
        icon: '🏨',
        title: '酒店',
        hint: `${venue} 周边${show.date ? ` · ${String(show.date).slice(0, 10)} 入住` : ''}`,
        links: [],
        count: 4,
        copyLabel: '📋 一键复制住宿关键词',
        customHtml: buildHotelPanelHtml(show, dest.city, venue)
      }
    ]
  };
}

// 高德 App 的 scheme 分 iOS / Android 两套，统一在点击时按平台解析
// 支持 AMAP_POI|关键词|城市 这种带参形式，能直接落到那家店的 POI 页
function resolveAppScheme(scheme) {
  const raw = String(scheme || '');
  const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent);
  if (raw.startsWith('AMAP_POI|')) {
    const [, kw, city] = raw.split('|');
    const base = isIOS ? 'iosamap://poi' : 'androidamap://poi';
    return `${base}?sourceApplication=ONERLAND&keywords=${kw || ''}${city ? `&city=${city}` : ''}`;
  }
  if (raw === 'HIGHTECH') return isIOS ? 'iosamap://' : 'androidamap://';
  if (raw.startsWith('XHS_SEARCH|')) {
    const kw = raw.split('|')[1] || '';
    // iOS 直接给 scheme；安卓用 intent 指定包名，比裸 scheme 成功率高很多
    if (isIOS) return `xhsdiscover://search/result?keyword=${kw}`;
    return `intent://search/result?keyword=${kw}#Intent;scheme=xhsdiscover;package=com.xingin.xhs;end`;
  }
  return raw;
}
window.resolveAppScheme = resolveAppScheme;
// 📱 一键唤起 App：手机上装了就直接跳 App，唤不起来（或没装）1.4 秒后自动回退网页版
function openTravelApp(scheme, fallbackUrl) {
  if (!scheme) { if (fallbackUrl) window.open(fallbackUrl, '_blank', 'noopener'); return; }
  let left = false;
  const onHide = () => { left = true; };
  document.addEventListener('visibilitychange', onHide, { once: true });
  // 直接跳转比 iframe 更可靠（iOS 新版本会拦 iframe 里的自定义 scheme）
  try { window.location.href = scheme; } catch (e) {}
  setTimeout(() => {
    document.removeEventListener('visibilitychange', onHide);
    if (left || document.hidden) return;
    if (fallbackUrl) window.open(fallbackUrl, '_blank', 'noopener');
  }, 1400);
}
window.openTravelApp = openTravelApp;

// 第三方 App（大众点评 / 小红书等）：手机上先唤起 App，没装再开网页；
// 桌面端直接开网页，不做 1.4 秒等待
function openThirdPartyApp(scheme, fallbackUrl) {
  const mobile = /Android|iPhone|iPad|iPod|HarmonyOS|Mobile/i.test(navigator.userAgent);
  if (mobile && scheme) { openTravelApp(scheme, fallbackUrl); return; }
  if (fallbackUrl) window.open(fallbackUrl, '_blank', 'noopener');
}
window.openThirdPartyApp = openThirdPartyApp;


// 地图：一键进高德路线规划（终点已填好、起点为当前位置），唤起失败再回退搜索页
function openMapForPlace(name, city) {
  const n = String(name || '').trim();
  const c = String(city || '').trim();
  if (!n) return;
  const web = `https://api.map.baidu.com/place/search?query=${encodeURIComponent(n)}${c ? `&region=${encodeURIComponent(c)}` : ''}&output=html&src=onerland`;
  const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent);
  const dest = `dname=${encodeURIComponent(n)}${c ? `&dcity=${encodeURIComponent(c)}` : ''}`;
  // 路线规划：t=0 驾车；起点不传即「我的位置」
  const scheme = isIOS
    ? `iosamap://path?sourceApplication=ONERLAND&${dest}&dev=0&t=0`
    : `androidamap://route?sourceApplication=ONERLAND&${dest}&dev=0&m=0&t=0`;
  const mobile = /Android|iPhone|iPad|iPod|HarmonyOS|Mobile/i.test(navigator.userAgent);
  if (!mobile) { window.open(web, '_blank', 'noopener'); return; }
  openTravelApp(scheme, web);
}
window.openMapForPlace = openMapForPlace;

function travelLinkButtons(list) {
  const flat = [];
  (list || []).forEach(item => {
    flat.push(item);
    (item.extraLinks || []).forEach(x => flat.push({ label: x.platform, desc: '同关键词 · 平台搜索结果', url: x.url }));
  });
  return flat.map(item => {
    const inner = `
        <span class="travel-link-label">${travelEsc(item.label)} <span class="travel-link-arrow">↗</span></span>
        <span class="travel-link-desc">${travelEsc(item.desc)}</span>`;
    // 有 App 版本的入口，整张卡就是「App 优先、失败回网页」，不再单独挂网页版
    if (item.appUrl && !item.memberSearch) {
      return `
    <div class="travel-link-wrap">
      <button type="button" class="travel-link" onclick="openThirdPartyApp('${travelEsc(resolveAppScheme(item.appUrl))}', '${travelEsc(item.url)}')">${inner}
      </button>
    </div>`;
    }
    return `
    <div class="travel-link-wrap">
      <a class="travel-link" href="${travelEsc(item.url)}" ${item.memberSearch ? 'data-travel-member="1"' : ''} target="_blank" rel="noopener noreferrer">${inner}
      </a>
    </div>`;
  }).join('');
}

function ensureTravelModal() {
  let modal = document.getElementById('travel-helper-modal');
  if (modal) return modal;
  modal = document.createElement('div');
  modal.id = 'travel-helper-modal';
  modal.className = 'travel-modal hidden';
  modal.innerHTML = `
    <div class="travel-shell" role="dialog" aria-modal="true" aria-label="出行比价">
      <div class="travel-head">
        <div class="travel-title-wrap">
          <div class="travel-title">🚄 出行比价</div>
          <div class="travel-sub" id="travel-sub"></div>
        </div>
        <button type="button" class="travel-close" data-travel-close aria-label="关闭">✕</button>
      </div>
      <div class="travel-controls">
        <label class="travel-field">
          <span>出发城市</span>
          <select id="travel-origin" class="travel-select"></select>
        </label>
        <label class="travel-field" id="travel-origin-hub-field">
          <span>出发站点</span>
          <select id="travel-origin-hub" class="travel-select"></select>
        </label>
        <label class="travel-field">
          <span>去程日期</span>
          <input id="travel-depart" type="date" />
        </label>
        <label class="travel-field">
          <span>返程日期</span>
          <input id="travel-return" type="date" />
        </label>
      </div>
      <div class="travel-hot-cities" id="travel-hot-cities"></div>
      <div class="travel-origin-hubs" id="travel-origin-hubs"></div>
      <div class="travel-dest-hubs hidden" id="travel-dest-hubs"></div>
      <div class="travel-body" id="travel-body"></div>
      <div class="travel-foot">
        全部为官方/正规平台直达链接，新标签页打开；本站不参与任何交易。
      </div>
    </div>
  `;
  document.body.appendChild(modal);

  const originSelect = modal.querySelector('#travel-origin');
  TRAVEL_CITIES.forEach(c => {
    const opt = document.createElement('option');
    opt.value = c.city;
    opt.textContent = `${c.city}（${c.iata || '—'} · ${c.station || c.city}）`;
    originSelect.appendChild(opt);
  });

  const hotBox = modal.querySelector('#travel-hot-cities');
  hotBox.innerHTML = TRAVEL_HOT_CITIES.map(city =>
    `<button type="button" class="travel-hot-chip" data-hot-city="${travelEsc(city)}">${travelEsc(city)}</button>`
  ).join('');
  hotBox.addEventListener('click', event => {
    const chip = event.target.closest('[data-hot-city]');
    if (!chip) return;
    event.preventDefault();
    travelHelperState.origin = travelCityMeta(chip.dataset.hotCity).city;
    travelHelperState.originHub = '';
    setTravelOrigin(travelHelperState.origin);
    renderTravelHelper();
    loadTravelFlightPrices();
  });

  modal.addEventListener('click', event => {
    const destChip = event.target.closest('[data-dest-hub]');
    if (destChip) {
      event.preventDefault();
      event.stopPropagation();
      travelHelperState.destHub = destChip.dataset.destHub || '';
      renderTravelHelper();
      loadTravelFlightPrices();
      return;
    }
    if (event.target === modal || event.target.closest('[data-travel-close]')) {
      closeTravelHelper();
    }
  });

  const originHubSelect = modal.querySelector('#travel-origin-hub');
  if (originHubSelect) {
    originHubSelect.addEventListener('change', event => {
      travelHelperState.originHub = String(event.target.value || '');
      renderTravelHelper();
      loadTravelFlightPrices();
    });
  }
  originSelect.addEventListener('change', event => {
    const val = String(event.target.value || '').trim();
    const meta = travelCityMeta(val);
    travelHelperState.origin = meta.city;
    travelHelperState.originHub = '';
    setTravelOrigin(meta.city);
    renderTravelHelper();
  });
  modal.querySelector('#travel-depart').addEventListener('change', event => {
    travelHelperState.depart = event.target.value || travelHelperState.depart;
    renderTravelHelper();
    loadTravelFlightPrices();
  });
  modal.querySelector('#travel-return').addEventListener('change', event => {
    travelHelperState.ret = event.target.value || travelHelperState.ret;
  });

  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !modal.classList.contains('hidden')) closeTravelHelper();
  });
  return modal;
}

function renderTravelHelper() {
  const modal = ensureTravelModal();
  const show = travelHelperState.show || {};
  const data = buildTravelGroups();
  const sub = modal.querySelector('#travel-sub');
  const titleParts = [];
  const title = String(show.title || '').trim();
  const city = String(show.city || '').trim();
  if (title && title !== city) titleParts.push(title);
  if (city) titleParts.push(city);
  if (show.venue && show.venue !== city) titleParts.push(show.venue);
  const dateText = String(show.date || '').slice(0, 10);
  if (dateText) titleParts.push(dateText);
  sub.textContent = titleParts.join(' · ');

  // 出发城市下拉：选中状态要跟着状态走，否则点胶囊后框里还是旧城市
  const originSelectNow = modal.querySelector('#travel-origin');
  if (originSelectNow && originSelectNow.value !== data.origin.city) originSelectNow.value = data.origin.city;

  // 出发站点：只有多站点的城市才出现，用一个下拉替掉原来那排挤在一起的胶囊
  const originHubs = travelCityHubs(data.origin.city);
  const hubField = modal.querySelector('#travel-origin-hub-field');
  const hubSelect = modal.querySelector('#travel-origin-hub');
  if (hubField && hubSelect) {
    if (originHubs.length > 1) {
      const picked = travelHelperState.originHub || (originHubs.find(h => h.kind === 'rail') || originHubs[0]).id;
      hubSelect.innerHTML = originHubs.map(item =>
        `<option value="${travelEsc(item.id)}"${item.id === picked ? ' selected' : ''}>${travelEsc(item.name)}</option>`
      ).join('');
      hubField.classList.remove('hidden');
    } else {
      hubSelect.innerHTML = '';
      hubField.classList.add('hidden');
    }
  }

  const hubs = travelCityHubs(data.dest.city);
  const hub = selectedTravelHub(data.dest.city);
  const hubBox = modal.querySelector('#travel-dest-hubs');
  if (hubBox) {
    if (hubs.length > 1) {
      hubBox.classList.remove('hidden');
      hubBox.innerHTML = `
        <div class="travel-dest-head">
          <span>抵达站点</span>
          <em>切换后同步更新下方比价链接</em>
        </div>
        <div class="travel-dest-options">
          ${hubs.map(item => `
            <button type="button" class="travel-dest-chip ${item.kind === 'air' ? 'is-air' : 'is-rail'} ${item.id === hub.id ? 'is-active' : ''}" data-dest-hub="${travelEsc(item.id)}" title="${travelEsc(item.desc)}">
              <span>${travelEsc(item.name)}</span>
              <small>${travelEsc(item.desc)}</small>
            </button>`).join('')}
        </div>
      `;
    } else {
      hubBox.classList.add('hidden');
      hubBox.innerHTML = '';
    }
  }

  const body = modal.querySelector('#travel-body');
  body.innerHTML = data.groups.map(group => {
    const open = travelHelperState.openGroup === group.id;
    return `
      <section class="travel-group ${open ? 'is-open' : ''}" data-group="${group.id}">
        <button type="button" class="travel-group-head" aria-expanded="${open ? 'true' : 'false'}" onclick="toggleTravelGroup('${group.id}')">
          <span class="travel-group-icon">${travelEsc(group.icon)}</span>
          <span class="travel-group-title">${travelEsc(group.title)}</span>
          <span class="travel-group-hint">${travelEsc(group.hint)}</span>
          <span class="travel-group-count">${group.count != null ? group.count : group.links.length}</span>
          <span class="travel-group-chev">▾</span>
        </button>
        <div class="travel-group-panel ${open ? '' : 'hidden'}">
          <button type="button" class="travel-copy-btn" data-copy-key="${travelEsc(group.id)}">${travelEsc(group.copyLabel || '📋 一键复制行程关键词')}</button>
          ${group.customHtml || `<div class="travel-link-grid">${travelLinkButtons(group.links)}</div>`}
          ${group.extraHtml || ''}
          ${(group.links || []).some(l => l.extraLinks && l.extraLinks.length) ? `<div class="text-[10px] text-slate-400 px-1">同一住宿区也可切到：${[...new Set([].concat(...(group.links || []).map(l => (l.extraLinks || []).map(x => x.platform))))].join(' / ') || '—'} 搜索</div>` : ''}
        </div>
      </section>
    `;
  }).join('');
  body.querySelectorAll('[data-hotel-copy]').forEach(btn => {
    btn.addEventListener('click', ev => {
      ev.preventDefault();
      ev.stopPropagation();
      const name = btn.dataset.hotelCopy || '';
      if (!name) return;
      const done = () => showToast(`已复制关键词：${name}`);
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(name).then(done).catch(done);
      } else {
        done();
      }
    });
  });
  body.querySelectorAll('[data-copy-key]').forEach(btn => {
    btn.addEventListener('click', ev => {
      ev.preventDefault();
      ev.stopPropagation();
      copyTravelKeywords(btn.dataset.copyKey);
    });
  });

  const originSelectEl = modal.querySelector('#travel-origin');
  if (originSelectEl) originSelectEl.value = travelHelperState.origin;
  modal.querySelectorAll('[data-hot-city]').forEach(chip => {
    chip.classList.toggle('is-active', chip.dataset.hotCity === travelHelperState.origin);
  });
  modal.querySelector('#travel-depart').value = travelHelperState.depart;
  modal.querySelector('#travel-return').value = travelHelperState.ret;
}

// 手风琴：点开一个大类会收起其它大类（保持弹窗紧凑）
function toggleTravelGroup(id) {
  const next = travelHelperState.openGroup === id ? '' : id;
  travelHelperState.openGroup = next;
  const modal = document.getElementById('travel-helper-modal');
  if (!modal) return;
  modal.querySelectorAll('.travel-group').forEach(sec => {
    const on = sec.dataset.group === next;
    sec.classList.toggle('is-open', on);
    const head = sec.querySelector('.travel-group-head');
    if (head) head.setAttribute('aria-expanded', on ? 'true' : 'false');
    sec.querySelector('.travel-group-panel')?.classList.toggle('hidden', !on);
  });
}

// 复制行程关键词：优先 Clipboard API，失败退回 textarea 方案
function copyTravelKeywords(groupId) {
  const data = buildTravelGroups();
  const group = data.groups.find(g => g.id === groupId);
  let text = data.keyword;
  if (groupId === 'hotels') {
    const show = travelHelperState.show || {};
    const city = String(data.dest.city || show.city || '').trim();
    const venue = String(data.venue || show.venue || city).trim();
    const checkIn = String(show.date || '').slice(0, 10);
    text = `${city} ${venue} ${checkIn ? `${checkIn}入住 1晚` : '近期入住 1晚'}`.replace(/\s+/g, ' ').trim();
  } else if (group) {
    text = `${group.icon} ${group.title}：${data.keyword}`;
  }
  const done = () => showToast(`已复制：${text}`);
  const fallback = () => {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      if (ok) done(); else toastError('复制失败，请手动选择文字复制');
    } catch (e) {
      toastError('复制失败，请手动选择文字复制');
    }
  };
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(done).catch(fallback);
  } else {
    fallback();
  }
}

// 可选的官方公开数据参考价（未配置 Token 时完全跳过，不发任何请求）
async function loadTravelFlightPrices() {
  const slot = document.getElementById('travel-price-slot');
  if (!slot) return;
  if (!TRAVELPAYOUTS_TOKEN) { slot.innerHTML = ''; return; }
  const origin = travelCityMeta(travelHelperState.origin);
  const dest = travelCityMeta((travelHelperState.show || {}).city);
  const hub = selectedTravelHub(dest.city);
  if (!origin.iata || !hub.iata) { slot.innerHTML = ''; return; }
  slot.innerHTML = `<div class="travel-price-loading">⏳ 正在获取官方公开参考底价…</div>`;
  try {
    const url = `https://api.travelpayouts.com/aviasales/v3/prices_for_dates?origin=${origin.iata}&destination=${hub.iata}&departure_at=${travelHelperState.depart}&currency=cny&token=${encodeURIComponent(TRAVELPAYOUTS_TOKEN)}`;
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const rows = Array.isArray(data && data.data) ? data.data.slice(0, 3) : [];
    if (!rows.length) { slot.innerHTML = ''; return; }
    slot.innerHTML = `
      <div class="travel-price-list">
        ${rows.map(r => `
          <div class="travel-price-item">
            <span>${travelEsc(String(r.departure_at || '').slice(0, 10))}</span>
            <strong>¥${travelEsc(r.price || '—')}</strong>
            <span>${travelEsc(r.airline || '')}${r.flight_number ? ` ${travelEsc(r.flight_number)}` : ''}</span>
          </div>
        `).join('')}
      </div>
      <div class="travel-price-note">参考价来自 Travelpayouts 官方公开数据，最终以出票平台为准。</div>
    `;
  } catch (e) {
    slot.innerHTML = '';
  }
}

// ================= 🍜 同款打卡：独立弹窗（与出行比价同级） =================
function highlightCheckinMemberBar() {
  const bar = document.querySelector('#checkin-spots-box .checkin-member-bar');
  if (!bar) return;
  try { bar.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) { /* ignore */ }
  const first = bar.querySelector('.checkin-chip');
  if (first) first.classList.add('is-hint');
  setTimeout(() => { if (first) first.classList.remove('is-hint'); }, 1200);
}

function ensureCheckinModal() {
  let modal = document.getElementById('checkin-modal');
  if (modal) return modal;
  modal = document.createElement('div');
  modal.id = 'checkin-modal';
  modal.className = 'travel-modal checkin-modal hidden';
  modal.innerHTML = `
    <div class="travel-shell checkin-shell" role="dialog" aria-modal="true" aria-label="同款打卡">
      <div class="travel-head">
        <div class="travel-title-wrap">
          <div class="travel-title" id="checkin-title">🍜 同款打卡</div>
          <div class="travel-sub" id="checkin-sub"></div>
        </div>
        <button type="button" class="travel-close" data-checkin-close aria-label="关闭">✕</button>
      </div>
      <div class="travel-body checkin-modal-body" id="checkin-body">
        <div class="food-spot-box checkin-standalone-box" id="checkin-spots-box">
          <div class="checkin-empty">⏳ 正在加载同款打卡点…</div>
        </div>
        <div class="checkin-quick-foot">
          <div class="checkin-quick-head">🍜 城市美食 · 直达卡</div>
          <div class="travel-link-grid checkin-quick-links checkin-quick-links--duo" id="checkin-quick-links"></div>
        </div>
      </div>
      <div class="travel-foot">
        美食与打卡信息由站外平台提供，新标签页打开；同款投稿经审核后公开展示。
      </div>
    </div>
  `;
  document.body.appendChild(modal);

  modal.addEventListener('click', event => {
    if (event.target === modal || event.target.closest('[data-checkin-close]')) {
      closeCheckinHelper();
      return;
    }
    const memberLink = event.target.closest('[data-travel-member]');
    if (memberLink) {
      event.preventDefault();
      event.stopPropagation();
      highlightCheckinMemberBar();
    }
  });

  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !modal.classList.contains('hidden')) closeCheckinHelper();
  });
  return modal;
}

function renderCheckinHelper() {
  const modal = ensureCheckinModal();
  const show = checkinState.show || {};
  const city = String(checkinState.city || show.city || '').trim();
  const sub = modal.querySelector('#checkin-sub');
  const parts = [];
  if (city) parts.push(city);
  if (show.venue && show.venue !== city) parts.push(show.venue);
  const dateText = String(show.date || '').slice(0, 10);
  if (dateText) parts.push(dateText);
  parts.push('仅保存在本机浏览记录，投稿经审核后公开');
  if (sub) sub.textContent = parts.join(' · ');

  const titleEl = modal.querySelector('#checkin-title');
  if (titleEl) titleEl.textContent = city ? `🍜 同款打卡 · ${city}` : '🍜 同款打卡';

  const quick = modal.querySelector('#checkin-quick-links');
  if (quick) quick.innerHTML = checkinQuickCards(buildCheckinQuickLinks(city));

  const box = document.getElementById('checkin-spots-box');
  if (box) box.dataset.city = city;
  renderCheckinSection();
}

// 从演出标题 / 场馆里扒出“真城市名”（避免把巡演标题当成城市塞进检索词）
function checkinCityName(src) {
  const data = src || {};
  const explicit = String(data.city || '').trim();
  if (explicit && /^[\u4e00-\u9fa5]{2,6}$/.test(explicit) && travelCityMeta(explicit).city === explicit) return explicit;
  const text = `${explicit} ${data.title || ''} ${data.venue || ''}`.trim();
  if (typeof detectFootprintCity === 'function') {
    try {
      const hit = detectFootprintCity({ city: '', title: text, venue: data.venue || '' });
      if (hit && hit !== '未知城市') return hit;
    } catch (e) { /* ignore */ }
  }
  const stop = text.match(/([\u4e00-\u9fa5]{2,6})站/);
  if (stop) {
    const c = stop[1].replace(/[省市县区]$/g, '');
    if (c && !/收官|加场|返场|首站|最终|巡演|演出|音乐节|演唱会|开票|预售/.test(c)) return c;
  }
  const known = Object.keys(typeof CITY_TO_PROVINCE !== 'undefined' ? CITY_TO_PROVINCE : {})
    .sort((a, b) => b.length - a.length)
    .find(c => text.includes(c));
  return known || travelCityMeta(explicit).city || explicit;
}

function openCheckinHelper(show) {
  const src = show || {};
  const rawDate = String(src.date || src.show_date || '').slice(0, 10);
  const date = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : '';
  checkinState.show = {
    city: src.city || '',
    venue: src.venue || '',
    date,
    title: src.title || src.city || ''
  };
  const cityName = checkinCityName(src);
  checkinState.show.city = cityName;
  checkinState.city = cityName;
  checkinState.spots = [];
  checkinState.pending = [];
  checkinState.loaded = false;
  checkinState.loading = false;
  checkinState.failed = false;
  checkinState.formOpen = false;
  checkinState.pendingOpen = false;
  checkinState.proofData = '';
  checkinState.proofKb = 0;
  checkinState.members = ['ONER全员'];
  checkinState.category = CHECKIN_CATEGORIES[0];
  checkinState.memberFilter = 'ONER全员';

  const modal = ensureCheckinModal();
  modal.classList.remove('hidden');
  document.body.classList.add('checkin-modal-open');
  renderCheckinHelper();
  const body = modal.querySelector('#checkin-body');
  if (body) body.scrollTop = 0;
  loadCheckinSpots(checkinState.city, true);
  if (checkinIsAdmin()) loadCheckinPending();
}

function openCheckinFromButton(btn) {
  if (!btn) return;
  openCheckinHelper({
    city: btn.dataset.city || '',
    venue: btn.dataset.venue || '',
    date: btn.dataset.date || '',
    title: btn.dataset.title || ''
  });
}

function closeCheckinHelper() {
  const modal = document.getElementById('checkin-modal');
  if (modal) modal.classList.add('hidden');
  document.body.classList.remove('checkin-modal-open');
}

function openTravelHelper(show) {
  const src = show || {};
  const rawDate = String(src.date || src.show_date || '').slice(0, 10);
  // 只接受规范日期，避免脏数据把跳转参数带偏
  const date = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : '';
  travelHelperState.show = {
    city: src.city || '',
    venue: src.venue || '',
    date,
    title: src.title || src.city || ''
  };
  travelHelperState.origin = getTravelOrigin();
  travelHelperState.depart = date ? travelShiftDate(date, -1) : travelShiftDate('', 1);
  travelHelperState.ret = date ? travelShiftDate(date, 1) : travelShiftDate('', 2);

  travelHelperState.openGroup = '';
  travelHelperState.destHub = '';
  ensureTravelModal().classList.remove('hidden');
  document.body.classList.add('travel-modal-open');
  renderTravelHelper();
  loadTravelFlightPrices();
}

function openTravelHelperFromButton(btn) {
  if (!btn) return;
  openTravelHelper({
    city: btn.dataset.city || '',
    venue: btn.dataset.venue || '',
    date: btn.dataset.date || '',
    title: btn.dataset.title || ''
  });
}

function closeTravelHelper() {
  const modal = document.getElementById('travel-helper-modal');
  if (modal) modal.classList.add('hidden');
  document.body.classList.remove('travel-modal-open');
}

window.openCheckinHelper = openCheckinHelper;
window.openCheckinFromButton = openCheckinFromButton;
window.closeCheckinHelper = closeCheckinHelper;
window.openTravelHelper = openTravelHelper;
window.openTravelHelperFromButton = openTravelHelperFromButton;
window.closeTravelHelper = closeTravelHelper;
window.toggleTravelGroup = toggleTravelGroup;
window.copyTravelKeywords = copyTravelKeywords;
window.compressCheckinImage = compressCheckinImage;
window.toggleCheckinForm = toggleCheckinForm;
window.setCheckinCategory = setCheckinCategory;
window.toggleCheckinMember = toggleCheckinMember;
window.handleCheckinImage = handleCheckinImage;
window.clearCheckinProof = clearCheckinProof;
window.submitCheckinSpot = submitCheckinSpot;
window.openCheckinProof = openCheckinProof;
window.openCheckinProofPreview = openCheckinProofPreview;
window.setCheckinMemberFilter = setCheckinMemberFilter;
window.toggleCheckinPending = toggleCheckinPending;
window.adminReviewCheckin = adminReviewCheckin;
window.adminRejectCheckin = adminRejectCheckin;
window.deleteApprovedCheckin = deleteApprovedCheckin;
window.renderCheckinSection = renderCheckinSection;
window.retryCheckinAdminKey = retryCheckinAdminKey;
window.loadCheckinPending = loadCheckinPending;
window.refreshCheckinAdminState = refreshCheckinAdminState;
window.getCheckinAdminKey = getCheckinAdminKey;
window.toggleCheckinFlavorVote = toggleCheckinFlavorVote;
window.updateCheckinFlavorDraft = updateCheckinFlavorDraft;
