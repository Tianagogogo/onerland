// Supabase 配置收拢在闭包内，不暴露全局裸密钥变量（长期可无缝切到 '/sb' 反代）
const OnerSupabaseConfig = (() => {
  const _url = 'https://xtgkepaqikpzvmpkoxsa.supabase.co';
  const _anonKey = [
    'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9',
    'eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inh0Z2tlcGFxaWtwenZtcGtveHNhIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU2NzU1MDgsImV4cCI6MjExMTI1MTUwOH0',
    'dsY0P3S-alER-Dg9U_sdAvGR5aw90lrShn2vSLpm_4g'
  ].join('.');
  // 长期方案：外部图床上传接口（如 Cloudflare R2 Worker / 独立图床），配置后图片优先上传至外部图床以降低 Supabase 出网流量
  const _externalImageUploadUrl = '';
  // 线上走 /sb 同源反代（functions/sb：只读接口与公开图片带边缘缓存，402 时回退旧缓存），本地预览仍直连
  const _proxyHosts = ['onerland.com', 'www.onerland.com'];
  const useProxy = () => {
    try {
      return typeof location !== 'undefined' && _proxyHosts.indexOf(location.hostname) >= 0;
    } catch (e) {
      return false;
    }
  };
  return Object.freeze({
    getUrl: () => (useProxy() ? '/sb' : _url),
    getDirectUrl: () => _url,
    usesProxy: useProxy,
    getKey: () => _anonKey,
    getHeaders: (extra) => Object.assign({
      'apikey': _anonKey,
      'Authorization': `Bearer ${_anonKey}`,
      'Content-Type': 'application/json',
      'Prefer': 'return=representation'
    }, extra || {}),
    getAuthHeaders: (token, extra) => Object.assign({
      'apikey': _anonKey,
      'Content-Type': 'application/json'
    }, token ? { 'Authorization': `Bearer ${token}` } : {}, extra || {}),
    getExternalImageUploadUrl: () => _externalImageUploadUrl
  });
})();
const SUPABASE_URL = OnerSupabaseConfig.getUrl();
// 授权管理员邮箱：以此邮箱通过 Supabase OTP 登录后拥有编辑权限。
// 该登录态与「管理员密码」解锁态互相独立，满足任意一种即可编辑。
// 注意：此处仅为前端 UI 显示控制，真正的写权限由 functions/api/admin.js 校验。
const ADMIN_EMAIL = 'tanyan1997@gmail.com';
const GEMINI_KEY_STORAGE = 'onerland_gemini_api_key';

// 纯本地隐私存储键（绝不上云）
const LOCAL_KEYS = {
  ARTISTS: 'onerland_custom_artists_v3',
  FAN_PREF: 'onerland_local_fan_pref_v1',       // 属性偏好（唯粉/CP/团粉）
  FOOTPRINTS: 'onerland_local_footprints_v1',   // 个人观演足迹记录
  ANNIVERSARY: 'onerland_local_anniversary_v1', // 本地纪念日配置
  EXPERIENCES: 'onerland_local_venue_exp_v1'    // 本地私密场馆体验日记
};

const SB_HEADERS = Object.freeze(OnerSupabaseConfig.getHeaders());

const ARTIST_COLORS = {
  'ONER':     { id: 'oner',    hex: '#DD0514', bg: 'linear-gradient(135deg, #DD0514 0%, #8D0D0E 100%)' },
  '坤音娱乐': { id: 'qins',    hex: '#1E293B', bg: '#1E293B' },
  '岳岳':     { id: 'pinkray', hex: '#9C73EF', bg: '#9C73EF' },
  '木子洋':   { id: 'kwin',    hex: '#F90092', bg: '#F90092' },
  '灵超':     { id: 'didi',    hex: '#32B5E1', bg: '#32B5E1' }
};

const COLOR_METAL_DEFAULT = 'linear-gradient(135deg, #334155 0%, #0f172a 100%)';

const DEFAULT_ARTISTS = [
  { artistId: 'oner', artistName: 'ONER', badgeStyle: ARTIST_COLORS['ONER'].bg, accounts: [] },
  { artistId: 'qins', artistName: '坤音娱乐', badgeStyle: ARTIST_COLORS['坤音娱乐'].bg, accounts: [] },
  { artistId: 'pinkray', artistName: '岳岳', badgeStyle: ARTIST_COLORS['岳岳'].bg, accounts: [] },
  { artistId: 'kwin', artistName: '木子洋', badgeStyle: ARTIST_COLORS['木子洋'].bg, accounts: [] },
  { artistId: 'didi', artistName: '灵超', badgeStyle: ARTIST_COLORS['灵超'].bg, accounts: [] }
];

const VENUE_TRANSPORT_DB = [
  {
    keywords: ['少荃', '合肥'],
    routes: '🚇 地铁4号线「综保区站」B口出，步行约 8 分钟直达东广场；或「新海公园站」C口步行约 12 分钟\n🚄 合肥南站：地铁4号线直达综保区站（约 35 分钟）；合肥站：地铁3号线至方庙换4号线（约 45 分钟）\n✈️ 新桥国际机场：机场大巴至合肥南站转地铁4号线（约 70 分钟）\n🚗 自驾：场馆东门 P1 停车场，散场建议错峰 20 分钟离场'
  },
  {
    keywords: ['西安奥体', '奥体中心体育馆', '西安'],
    routes: '🚇 地铁14号线「奥体中心站」D口出，步行约 10 分钟至东广场安检口\n🚄 西安北站：地铁14号线直达奥体中心站（约 30 分钟）；西安站：地铁4号线至北客站换14号线（约 50 分钟）\n✈️ 咸阳国际机场：机场城际至北客站换14号线（约 60 分钟），或机场大巴至市区转地铁\n🚗 自驾：奥体中心地下停车场 P2/P3，演出日 16:00 前入场更顺畅'
  },
  {
    keywords: ['疆进酒', 'OMNI SPACE'],
    routes: '🚇 地铁8号线「天桥站」A口出站步行约4分钟（天桥艺术中心B1）'
  },
  {
    keywords: ['五棵松', '润百颜', '华熙', '北京'],
    routes: '🚇 地铁1号线「五棵松站」B1/B2 口出，步行约 2 分钟直达场馆西门\n🚄 北京西站：9号线至军事博物馆换1号线（约 25 分钟）；北京南站：4号线至西单换1号线（约 40 分钟）\n✈️ 首都机场：机场线至东直门换2号线、建国门换1号线（约 70 分钟）；大兴机场：大兴机场线至草桥换10号线、公主坟换1号线（约 75 分钟）\n🚗 自驾：华熙LIVE·五棵松地下停车场，演出日车位紧张，建议地铁前往'
  },
  { keywords: ['上海', '梅赛德斯', '万代南梦宫', '蜚声', '育音堂', '瓦肆'], routes: '🚇 梅奔8号线中华艺术宫站；万代南梦宫13号线江宁路站；蜚声8号线曲阜路站' },
  { keywords: ['广州', '宝能', '声音共和', '太空间'], routes: '🚇 宝能6/7号线萝岗站；太空间/声音共和8号线沙园站或凤凰新村站' },
  { keywords: ['深圳', '大运', '春茧', 'B10', 'HOU LIVE'], routes: '🚇 大运16号线大运中心站；HOU LIVE下沙店9号线B口；B10 2号线侨城北站' },
  { keywords: ['杭州', '奥体', '大麦66', 'CH8'], routes: '🚇 奥体6/7号线奥体中心站；大麦66 5号线杭氧站；CH8 5号线创景路站' },
  { keywords: ['成都', '东安湖', '凤凰山', '正火', '福馆'], routes: '🚇 凤凰山5号线杜家碾站；正火2号线洪河站；福馆1号线锦城广场站' }
];

const GENERIC_TRANSPORT_GUIDE = '🚇 优先地铁前往，出站后跟随场馆指引步行至安检口\n🚄 高铁抵达后建议预留 60 分钟市内通勤时间\n🛡️ 入场提示：提前 60–90 分钟到场核验身份证；禁止携带打火机、专业长焦相机及超尺寸灯牌\n📍 场馆信息待公布，具体路线以主办方最新公告为准';

// ===== 🚇 散场离线避堵指南：单文本按标签拆分，缺项自动回退通用建议 =====
const EXIT_GUIDE_FALLBACK = {
  metro: '优先跟随场馆指引前往最近地铁口；末班车与延时运营以当地地铁官方公告为准。',
  taxi: '步行约 500 米至外围主干道叫车，避开主出口人流与临时封路路段。',
  note: '提前约定同行集合点；大件行李寄存以场馆当日指引为准，散场勿在主出口停留。'
};

function exitGuideEsc(value) {
  return String(value == null ? '' : value).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}

function parseExitGuideSections(rawText) {
  const result = { metro: '', taxi: '', note: '' };
  let current = '';
  String(rawText || '').split(/\r?\n/).forEach(line => {
    const text = line.trim();
    if (!text) return;
    let match = text.match(/^(?:🚇\s*)?(?:地铁最优入口|地铁入口|地铁建议|地铁)\s*[：:]?\s*(.*)$/);
    if (match) {
      current = 'metro';
      if (match[1]) result.metro = [result.metro, match[1]].filter(Boolean).join(' ');
      return;
    }
    match = text.match(/^(?:🚕\s*)?(?:外围叫车|网约车|打车|叫车|出租)\s*[：:]?\s*(.*)$/);
    if (match) {
      current = 'taxi';
      if (match[1]) result.taxi = [result.taxi, match[1]].filter(Boolean).join(' ');
      return;
    }
    match = text.match(/^(?:⚠️?\s*)?(?:注意事项|防走散|注意|提醒|寄存)\s*[：:]?\s*(.*)$/);
    if (match) {
      current = 'note';
      if (match[1]) result.note = [result.note, match[1]].filter(Boolean).join(' ');
      return;
    }
    if (!current) current = 'metro';
    result[current] = [result[current], text].filter(Boolean).join(' ');
  });
  return result;
}

function resolveExitGuide(show) {
  const item = show || {};
  const customText = String(item.exitGuide || item.exit_guide || '').trim();
  const parsed = parseExitGuideSections(customText);
  return {
    hasCustom: Boolean(customText),
    metro: parsed.metro || EXIT_GUIDE_FALLBACK.metro,
    taxi: parsed.taxi || EXIT_GUIDE_FALLBACK.taxi,
    note: parsed.note || EXIT_GUIDE_FALLBACK.note
  };
}

function buildExitGuideCard(show) {
  const item = show || {};
  const guide = resolveExitGuide(item);
  if (!guide.hasCustom) return '';
  const taxiAttr = exitGuideEsc(guide.taxi);
  return `<section class="exit-guide-card" data-exit-guide>
    <div class="exit-guide-top">
      <div class="exit-guide-heading">
        <span class="exit-guide-kicker">POST-SHOW ESCAPE PLAN</span>
        <h4>🚇 散场离线避堵指南</h4>
        <span class="exit-guide-source">${guide.hasCustom ? '专属贴士' : '通用参考'}</span>
      </div>
      <span class="exit-guide-offline">⚡ 支持断网离线查看</span>
    </div>
    <div class="exit-guide-list">
      <div class="exit-guide-item">
        <span class="exit-guide-icon">🚇</span>
        <div><b>地铁最优入口 / 延时提醒</b><p>${exitGuideEsc(guide.metro)}</p></div>
      </div>
      <div class="exit-guide-item">
        <span class="exit-guide-icon">🚕</span>
        <div class="exit-guide-main"><b>外围推荐叫车定位点</b><p>${exitGuideEsc(guide.taxi)}</p></div>
        <button type="button" class="exit-guide-copy" data-exit-taxi="${taxiAttr}" onclick="copyExitTaxiPoint(this)">📋 复制定位名</button>
      </div>
      <div class="exit-guide-item">
        <span class="exit-guide-icon">⚠️</span>
        <div><b>散场防走散 / 寄存提示</b><p>${exitGuideEsc(guide.note)}</p></div>
      </div>
    </div>
  </section>`;
}

function copyExitTaxiPoint(button) {
  const text = String(button && button.getAttribute ? (button.getAttribute('data-exit-taxi') || '') : '').trim();
  if (!text) return;
  const done = () => { if (typeof showToast === 'function') showToast('叫车定位名已复制，可粘贴到打车软件'); };
  const fallback = () => {
    try {
      const area = document.createElement('textarea');
      area.value = text;
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      document.execCommand('copy');
      area.remove();
      done();
    } catch (e) {
      if (typeof toastError === 'function') toastError('复制失败，请手动选择定位名');
    }
  };
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(done).catch(fallback);
  } else {
    fallback();
  }
}

window.copyExitTaxiPoint = copyExitTaxiPoint;

// 场馆模糊匹配：合并场馆名与城市名，剔除「市/省」等干扰词后按关键词 includes 命中
function normalizeVenueText(...values) {
  return values
    .filter(Boolean)
    .join(' ')
    .replace(/[\s·・,，、/|()（）\[\]【】]/g, '')
    .replace(/[省市]/g, '')
    .toLowerCase();
}

function findPresetTransport(input) {
  let text = '';
  if (input && typeof input === 'object') {
    text = normalizeVenueText(input.venue, input.city, input.title);
  } else {
    text = normalizeVenueText(input);
  }
  if (!text) return '';
  const hit = VENUE_TRANSPORT_DB.find(item => item.keywords.some(kw => text.includes(normalizeVenueText(kw))));
  return hit ? hit.routes : '';
}

// 展示优先级：云端/管理员自定义 transport > 内置场馆词库 > 通用入场兜底
function getShowTransport(show) {
  if (!show) return GENERIC_TRANSPORT_GUIDE;
  const custom = String(show.transport || '').trim();
  if (custom) return custom;
  const preset = findPresetTransport({ venue: show.venue, city: show.city || show.title, title: show.title });
  return preset || GENERIC_TRANSPORT_GUIDE;
}

// 城市经纬度字典（用于本地观演连线轨迹地图）
const CITY_COORDS = {
  '北京': [116.40, 39.90], '上海': [121.47, 31.23], '广州': [113.26, 23.13],
  '深圳': [114.05, 22.54], '杭州': [120.15, 30.28], '南京': [118.79, 32.06],
  '合肥': [117.22, 31.82], '西安': [108.94, 34.34], '成都': [104.06, 30.67],
  '重庆': [106.55, 29.56], '武汉': [114.30, 30.59], '长沙': [112.93, 28.22],
  '苏州': [120.58, 31.30], '天津': [117.20, 39.08], '郑州': [113.62, 34.75],
  '青岛': [120.38, 36.06], '厦门': [118.08, 24.48], '沈阳': [123.43, 41.80],
  // 常见巡演 / 乐园地标所在城市补充（罗蒙环球乐园、黄龙体育中心、大草地音乐秀场等）
  '宁波': [121.54, 29.87], '佛山': [113.12, 23.02], '东莞': [113.75, 23.02],
  '珠海': [113.58, 22.27], '温州': [120.70, 28.00], '无锡': [120.31, 31.49],
  '常州': [119.97, 31.81], '济南': [117.12, 36.65], '福州': [119.30, 26.07],
  '南昌': [115.86, 28.68], '昆明': [102.72, 25.04], '贵阳': [106.63, 26.65],
  '南宁': [108.37, 22.82], '海口': [110.20, 20.04], '太原': [112.55, 37.87],
  '石家庄': [114.51, 38.04], '长春': [125.32, 43.82], '大连': [121.61, 38.91],
  '兰州': [103.83, 36.06], '哈尔滨': [126.53, 45.80], '义乌': [120.08, 29.31]
};

// ===== 全国主要地级市 → 所属省级行政区（用于中国地图省份点亮）=====
const CITY_TO_PROVINCE = {
  '北京': '北京', '上海': '上海', '天津': '天津', '重庆': '重庆',
  '石家庄': '河北', '唐山': '河北', '保定': '河北', '邯郸': '河北', '邢台': '河北', '沧州': '河北', '廊坊': '河北', '衡水': '河北', '张家口': '河北', '承德': '河北', '秦皇岛': '河北',
  '太原': '山西', '大同': '山西', '阳泉': '山西', '长治': '山西', '晋城': '山西', '朔州': '山西', '晋中': '山西', '运城': '山西', '忻州': '山西', '临汾': '山西', '吕梁': '山西',
  '呼和浩特': '内蒙古', '包头': '内蒙古', '鄂尔多斯': '内蒙古', '赤峰': '内蒙古', '通辽': '内蒙古', '呼伦贝尔': '内蒙古',
  '沈阳': '辽宁', '大连': '辽宁', '鞍山': '辽宁', '抚顺': '辽宁', '本溪': '辽宁', '丹东': '辽宁', '锦州': '辽宁', '营口': '辽宁', '盘锦': '辽宁',
  '长春': '吉林', '吉林': '吉林', '四平': '吉林', '延边': '吉林',
  '哈尔滨': '黑龙江', '齐齐哈尔': '黑龙江', '大庆': '黑龙江', '牡丹江': '黑龙江',
  '南京': '江苏', '苏州': '江苏', '无锡': '江苏', '常州': '江苏', '徐州': '江苏', '南通': '江苏', '扬州': '江苏', '镇江': '江苏', '泰州': '江苏', '盐城': '江苏', '连云港': '江苏', '淮安': '江苏', '宿迁': '江苏',
  '杭州': '浙江', '宁波': '浙江', '温州': '浙江', '嘉兴': '浙江', '湖州': '浙江', '绍兴': '浙江', '金华': '浙江', '台州': '浙江', '衢州': '浙江', '丽水': '浙江', '舟山': '浙江',
  '合肥': '安徽', '芜湖': '安徽', '蚌埠': '安徽', '安庆': '安徽', '马鞍山': '安徽', '阜阳': '安徽', '黄山': '安徽',
  '福州': '福建', '厦门': '福建', '泉州': '福建', '漳州': '福建', '莆田': '福建', '龙岩': '福建', '三明': '福建', '南平': '福建', '宁德': '福建',
  '南昌': '江西', '赣州': '江西', '九江': '江西', '上饶': '江西', '景德镇': '江西', '吉安': '江西', '宜春': '江西',
  '济南': '山东', '青岛': '山东', '烟台': '山东', '潍坊': '山东', '临沂': '山东', '淄博': '山东', '济宁': '山东', '泰安': '山东', '威海': '山东', '日照': '山东', '聊城': '山东', '德州': '山东', '滨州': '山东',
  '郑州': '河南', '洛阳': '河南', '开封': '河南', '新乡': '河南', '南阳': '河南', '许昌': '河南', '焦作': '河南', '安阳': '河南', '商丘': '河南',
  '武汉': '湖北', '宜昌': '湖北', '襄阳': '湖北', '荆州': '湖北', '黄石': '湖北', '十堰': '湖北',
  '长沙': '湖南', '株洲': '湖南', '湘潭': '湖南', '衡阳': '湖南', '岳阳': '湖南', '常德': '湖南', '张家界': '湖南', '郴州': '湖南',
  '广州': '广东', '深圳': '广东', '珠海': '广东', '佛山': '广东', '东莞': '广东', '中山': '广东', '惠州': '广东', '汕头': '广东', '江门': '广东', '湛江': '广东', '肇庆': '广东', '清远': '广东', '揭阳': '广东',
  '南宁': '广西', '桂林': '广西', '柳州': '广西', '北海': '广西',
  '海口': '海南', '三亚': '海南',
  '成都': '四川', '绵阳': '四川', '德阳': '四川', '宜宾': '四川', '乐山': '四川', '泸州': '四川', '南充': '四川',
  '贵阳': '贵州', '遵义': '贵州', '六盘水': '贵州',
  '昆明': '云南', '大理': '云南', '丽江': '云南', '曲靖': '云南',
  '拉萨': '西藏',
  '西安': '陕西', '咸阳': '陕西', '宝鸡': '陕西', '延安': '陕西',
  '兰州': '甘肃', '天水': '甘肃', '嘉峪关': '甘肃',
  '西宁': '青海', '银川': '宁夏', '乌鲁木齐': '新疆', '喀什': '新疆',
  '香港': '香港', '澳门': '澳门', '台北': '台湾', '高雄': '台湾', '台中': '台湾',
  // 县级市 / 新区补充（用于足迹地图按省兜底定位）
  '昆山': '江苏', '太仓': '江苏', '常熟': '江苏', '张家港': '江苏', '江阴': '江苏', '江宁': '江苏', '吴江': '江苏',
  '义乌': '浙江', '慈溪': '浙江', '余姚': '浙江', '诸暨': '浙江', '余杭': '浙江', '萧山': '浙江', '鄞州': '浙江',
  '顺德': '广东', '南海': '广东', '番禺': '广东', '花都': '广东', '宝安': '广东', '龙岗': '广东', '增城': '广东', '虎门': '广东',
  '浦东': '上海', '闵行': '上海', '嘉定': '上海', '松江': '上海', '青浦': '上海', '宝山': '上海',
  '朝阳': '北京', '海淀': '北京', '通州': '北京', '大兴': '北京',
  '滨海新区': '天津', '两江新区': '重庆', '天府新区': '四川', '雄安新区': '河北'
};

// 省份简称 → 矢量地图数据里的省级全名键
const PROVINCE_GEO_KEY = {
  '北京': '北京市', '天津': '天津市', '上海': '上海市', '重庆': '重庆市',
  '河北': '河北省', '山西': '山西省', '内蒙古': '内蒙古自治区', '辽宁': '辽宁省', '吉林': '吉林省', '黑龙江': '黑龙江省',
  '江苏': '江苏省', '浙江': '浙江省', '安徽': '安徽省', '福建': '福建省', '江西': '江西省', '山东': '山东省', '河南': '河南省',
  '湖北': '湖北省', '湖南': '湖南省', '广东': '广东省', '广西': '广西壮族自治区', '海南': '海南省',
  '四川': '四川省', '贵州': '贵州省', '云南': '云南省', '西藏': '西藏自治区', '陕西': '陕西省', '甘肃': '甘肃省',
  '青海': '青海省', '宁夏': '宁夏回族自治区', '新疆': '新疆维吾尔自治区', '台湾': '台湾省',
  '香港': '香港特别行政区', '澳门': '澳门特别行政区'
};

// 城市 → 省份简称（识别不到的返回空字符串，绝不回退成某个默认城市）
function getProvinceOfCity(city) {
  const name = String(city || '').replace(/[省市县区]/g, '').trim();
  if (!name) return '';
  if (CITY_TO_PROVINCE[name]) return CITY_TO_PROVINCE[name];
  // 兼容「广东佛山」「江苏省南京市」这类带前缀写法
  const tail = Object.keys(CITY_TO_PROVINCE).filter(c => name.includes(c)).sort((a, b) => b.length - a.length)[0];
  return tail ? CITY_TO_PROVINCE[tail] : '';
}

window.CITY_TO_PROVINCE = CITY_TO_PROVINCE;
window.PROVINCE_GEO_KEY = PROVINCE_GEO_KEY;
window.getProvinceOfCity = getProvinceOfCity;
