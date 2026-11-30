let footprintNoteSortBy = 'updatedAt';
let footprintNoteSortOrder = 'desc';
let footprintNotesLoading = false;
let footprintNotesLoadTried = false;

function footprintReadMediaNotes() {
  try {
    const parsed = JSON.parse(localStorage.getItem('onerland_media_notes_v1') || '{}');
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch (e) { return {}; }
}

function footprintMediaRows() {
  if (typeof dailyState !== 'undefined' && Array.isArray(dailyState.rows) && dailyState.rows.length) return dailyState.rows;
  try {
    const cached = JSON.parse(localStorage.getItem('onerland_oner_daily_cache_v1') || 'null');
    if (cached && Array.isArray(cached.rows)) {
      return cached.rows.map(row => ({
        id: row.id,
        category: row.category || 'ONER小日常',
        title: row.title || '',
        episodeDate: String(row.episode_date || '').slice(0, 10),
        bvid: row.bvid || '',
        pageNum: Number(row.page_num || 1) || 1,
        startSec: Number(row.start_sec || 0) || 0
      }));
    }
  } catch (e) { /* ignore */ }
  return [];
}

function setFootprintNoteSort(by, order) {
  if (by) footprintNoteSortBy = by === 'episodeDate' ? 'episodeDate' : 'updatedAt';
  if (order) footprintNoteSortOrder = order === 'asc' ? 'asc' : 'desc';
  renderFootprintNotes();
}

function deleteFootprintMediaNote(id) {
  if (!confirm('确定删除这条本地观看笔记？')) return;
  const notes = footprintReadMediaNotes();
  delete notes[String(id)];
  try { localStorage.setItem('onerland_media_notes_v1', JSON.stringify(notes)); } catch (e) { /* ignore */ }
  renderFootprintNotes();
  if (typeof renderOnerDaily === 'function') renderOnerDaily();
}

function jumpFootprintMediaNote(id) {
  const key = String(id);
  const go = () => {
    if (typeof switchMainTab === 'function') switchMainTab('daily');
    if (typeof dailyState !== 'undefined') {
      dailyState.year = 'all';
      dailyState.query = '';
      dailyState.notesOnly = false;
    }
    if (typeof renderOnerDaily === 'function') renderOnerDaily();
    setTimeout(() => {
      if (typeof toggleOnerDailyPreview === 'function') toggleOnerDailyPreview(key);
    }, 260);
  };
  const missing = !footprintMediaRows().some(row => String(row.id) === key);
  if (missing && typeof loadOnerDaily === 'function') {
    Promise.resolve(loadOnerDaily(true)).then(go).catch(go);
  } else {
    go();
  }
}

function renderFootprintNotes() {
  const box = document.getElementById('footprint-notes-box');
  if (!box) return;
  const notes = footprintReadMediaNotes();
  const rows = footprintMediaRows();
  const rowMap = new Map(rows.map(row => [String(row.id), row]));
  const items = Object.keys(notes)
    .map(id => {
      const note = notes[id] || {};
      const content = String(note.content || '').trim();
      if (!content) return null;
      const row = rowMap.get(String(id));
      return {
        id,
        content,
        updatedAt: Number(note.updatedAt || 0),
        title: row ? row.title : '物料视频（视频信息待加载）',
        category: row ? (row.category || 'ONER小日常') : '物料',
        episodeDate: row ? (row.episodeDate || '') : '',
        missing: !row
      };
    })
    .filter(Boolean)
    .sort((a, b) => {
      const av = footprintNoteSortBy === 'episodeDate' ? (a.episodeDate || '0000-00-00') : a.updatedAt;
      const bv = footprintNoteSortBy === 'episodeDate' ? (b.episodeDate || '0000-00-00') : b.updatedAt;
      const diff = typeof av === 'string' ? av.localeCompare(bv) : (av - bv);
      return footprintNoteSortOrder === 'asc' ? diff : -diff;
    });

  const dateText = ts => {
    if (!ts) return '时间未知';
    const d = new Date(ts);
    if (Number.isNaN(d.getTime())) return '时间未知';
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };

  box.innerHTML = `<div class="p-4 sm:p-5 rounded-2xl metal-card space-y-3${fpSectionOpen.notes ? '' : ' fp-card-collapsed'}">
      ${fpCollapseHead(fpSectionOpen.notes, `📝 我的观看笔记合集（${items.length} 条）`, items.length ? '本机保存 · 共 ' + items.length + ' 条' : '暂无笔记', "toggleFpSection('notes')")}
      <div class="fp-collapse-body"${fpSectionOpen.notes ? '' : ' hidden'}>
      <div class="flex items-center justify-between flex-wrap gap-2">
        <p class="text-[11px] text-slate-500">仅保存在本机浏览器，不占云端流量。</p>
        <button type="button" class="tour-action-btn tour-action-btn--mini" onclick="event.stopPropagation();openOnerDailyNotesTool()">📤 导出/恢复笔记</button>
      </div>
      <div class="flex items-center gap-1.5 flex-wrap">
        <button type="button" class="tour-action-btn tour-action-btn--mini${footprintNoteSortBy === 'updatedAt' ? ' is-active' : ''}" onclick="setFootprintNoteSort('updatedAt')">⏱ 按记录时间</button>
        <button type="button" class="tour-action-btn tour-action-btn--mini${footprintNoteSortBy === 'episodeDate' ? ' is-active' : ''}" onclick="setFootprintNoteSort('episodeDate')">📅 按播出日期</button>
        <button type="button" class="tour-action-btn tour-action-btn--mini" onclick="setFootprintNoteSort(null, '${footprintNoteSortOrder === 'desc' ? 'asc' : 'desc'}')">${footprintNoteSortOrder === 'desc' ? '⬇️ 最新记录在前' : '⬆️ 最早记录在前'}</button>
      </div>
      ${items.length ? `<div class="space-y-2">${items.map(item => `<div class="px-3 py-2.5 rounded-xl bg-white border border-slate-200 space-y-1.5">
        <div class="flex items-center gap-2 flex-wrap text-[11px]">
          <span class="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-semibold">🎬 ${dailyEsc(item.category)}</span>
          <span class="font-bold text-slate-900 truncate">${dailyEsc(item.title)}</span>
          <span class="text-slate-400">📅 ${dailyEsc(item.episodeDate || '日期待补')}</span>
          <span class="text-slate-400 ml-auto">记录于 ${dateText(item.updatedAt)}</span>
        </div>
        <p class="text-xs text-slate-600 leading-relaxed whitespace-pre-wrap break-words">${dailyEsc(item.content)}</p>
        <div class="flex items-center gap-1.5 flex-wrap">
          <button type="button" class="tour-action-btn tour-action-btn--mini" onclick="jumpFootprintMediaNote('${dailyEsc(item.id)}')">▶️ 跳转重温</button>
          <button type="button" class="tour-action-btn tour-action-btn--mini text-rose-600" onclick="deleteFootprintMediaNote('${dailyEsc(item.id)}')">🗑️ 删除笔记</button>
        </div>
      </div>`).join('')}</div>` : `<div class="px-3 py-6 rounded-xl bg-white/70 border border-dashed border-slate-300 text-center space-y-2">
        <p class="text-xs text-slate-500">还没有本地观看笔记。去「🎬 物料」点开视频，边看边记下高能时间点吧～</p>
        <button type="button" class="tour-action-btn tour-action-btn--mini" onclick="switchMainTab('daily')">🎬 去物料页写笔记</button>
      </div>`}
      </div>
    </div>`;

  if (!rows.length && items.length && !footprintNotesLoading && !footprintNotesLoadTried && typeof loadOnerDaily === 'function') {
    footprintNotesLoading = true;
    footprintNotesLoadTried = true;
    Promise.resolve(loadOnerDaily()).then(() => {
      footprintNotesLoading = false;
      renderFootprintNotes();
    }).catch(() => { footprintNotesLoading = false; });
  }
}

// 足迹页折叠状态：所有功能卡片默认收起，仅保留单行标题栏
const fpSectionOpen = { pref: false, map: false, archive: false, notes: false };

// 手机端默认展开「中国足迹点亮地图」，电脑端保持收起
try {
  if (window.matchMedia && window.matchMedia('(max-width: 639.98px)').matches) {
    fpSectionOpen.map = true;
    window.__fpMapOpen = true;
  }
} catch (e) { /* ignore */ }

function toggleFpStaticSection(key) {
  const k = String(key || '');
  const map = {
    ticket: ['ticket-generator-body', 'ticket-generator-head']
  };
  const conf = map[k];
  if (!conf) return;
  const body = document.getElementById(conf[0]);
  const head = document.getElementById(conf[1]);
  if (!body) return;
  const open = body.hasAttribute('hidden');
  if (open) body.removeAttribute('hidden'); else body.setAttribute('hidden', '');
  if (head) {
    const caret = head.querySelector('.fp-collapse-caret');
    if (caret) caret.textContent = open ? '▴' : '▾';
    head.classList.toggle('is-open', open);
    const card = head.closest('.chronicle-card');
    if (card) card.classList.toggle('fp-card-collapsed', !open);
  }
  if (k === 'map' && open) {
    window.setTimeout(() => { try { window.dispatchEvent(new Event('resize')); } catch (e) { /* ignore */ } }, 120);
  }
}
window.toggleFpStaticSection = toggleFpStaticSection;

function toggleFpSection(key) {
  const k = String(key || '');
  if (!(k in fpSectionOpen)) return;
  fpSectionOpen[k] = !(fpSectionOpen[k] === true);
  if (k === 'pref') renderLocalFanPrefBox();
  if (k === 'map' || k === 'archive') renderFootprintMapAndList();
  if (k === 'notes') renderFootprintNotes();
  if (k === 'map' && fpSectionOpen.map) {
    window.setTimeout(() => {
      try { window.dispatchEvent(new Event('resize')); } catch (e) { /* ignore */ }
    }, 120);
  }
}
window.toggleFpSection = toggleFpSection;

function fpCollapseHead(open, titleHtml, metaHtml, handler, actionsHtml) {
  return `<div class="fp-collapse-head${open ? ' is-open' : ''}" role="button" tabindex="0" aria-expanded="${open ? 'true' : 'false'}" onclick="${handler}">
    <h3 class="fp-collapse-title">${titleHtml}</h3>
    <span class="fp-collapse-actions">
      ${actionsHtml || ''}
      <span class="fp-collapse-meta">${metaHtml || ''}</span>
      <span class="fp-collapse-caret">${open ? '▴' : '▾'}</span>
    </span>
  </div>`;
}

function renderFootprintPage() {
  renderLocalFanPrefBox();
  renderFootprintMapAndList();
  renderFootprintNotes();
  refreshTicketShowOptions();
  renderTicketCanvasPreview();
  syncFootprintVisualTheme();
}

// 同步足迹模块的视觉主题（与全局应援色共用同一套 CSS 变量）
function syncFootprintVisualTheme() {
  syncGlobalFanTheme();
}

// 1. 属性绝对本地化设置器（零上传、零统计、零公开）
function renderLocalFanPrefBox() {
  const box = document.getElementById('local-fan-pref-box');
  if (!box) return;
  // 「个人属性偏好设置」卡片改为前台不展示：仅隐藏 UI，配色/模式/关注成员逻辑全部照旧运行
  box.classList.add('hidden');
  box.setAttribute('aria-hidden', 'true');
  box.innerHTML = '';
  return;
  const { biasType, autoFilterShows } = AppState.fanPref;
  // 防御：历史数据里 biasMembers 可能缺失或非数组，统一兜底，避免整个面板渲染中断
  const biasMembers = Array.isArray(AppState.fanPref.biasMembers) ? AppState.fanPref.biasMembers : [];

  // 唯粉模式仅显示三人，其他模式显示全员
  const allMembers = ['ONER', '岳岳', '木子洋', '灵超'];
  const displayMembers = biasType === 'solo'
    ? ['岳岳', '木子洋', '灵超']
    : allMembers;

  const biasLabel = biasType === 'solo' ? '唯粉模式' : (biasType === 'cp' ? 'CP / 双人偏好' : '团粉 / 家族粉');
  const memberCount = Array.isArray(biasMembers) ? biasMembers.length : 0;
  const prefSummary = `${biasLabel}${memberCount ? ` · 关注 ${memberCount} 位` : ''}${autoFilterShows ? ' · 仅看关注' : ''}`;
  box.innerHTML = `
    <div class="p-4 sm:p-5 rounded-2xl metal-card space-y-4 relative z-10${fpSectionOpen.pref ? '' : ' fp-card-collapsed'}">
      ${fpCollapseHead(fpSectionOpen.pref, '🛡️ 个人属性偏好设置', prefSummary, "toggleFpSection('pref')")}
      <div class="fp-collapse-body"${fpSectionOpen.pref ? '' : ' hidden'}>
      <div class="fan-pref-head flex items-center justify-between flex-wrap gap-2">
        <div>
          <p class="text-[11px] text-slate-500 mt-0.5">100% 仅存本机浏览器 · 服务器零存储、零统计、不对外展示，杜绝拉踩引战。CP 模式仅使用所选两位成员的官方应援色。</p>
        </div>
        <label class="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 cursor-pointer">
          <input type="checkbox" ${autoFilterShows ? 'checked' : ''} onchange="updateFanPref('autoFilterShows', this.checked)" />
          演出库仅看关注成员
        </label>
      </div>

      <div class="space-y-3.5">
        <div class="flex items-center gap-2 flex-wrap text-xs">
          <span class="text-slate-500 w-16 shrink-0">属性模式：</span>
          <div class="flex items-center gap-1.5 flex-wrap">
            ${[['group', '团粉 / 家族粉'], ['solo', '唯粉模式'], ['cp', 'CP / 双人偏好']].map(([val, label]) => {
              const active = biasType === val;
              return `
                <button type="button" onclick="updateFanPref('biasType', '${val}')"
                  class="tour-action-btn tour-action-btn--mini ${active ? 'footprint-active-btn' : ''}">
                  ${label}
                </button>
              `;
            }).join('')}
          </div>
        </div>

        <div class="flex items-center gap-2 flex-wrap text-xs">
          <span class="text-slate-500 w-16 shrink-0">关注成员：</span>
          <div class="flex items-center gap-1.5 flex-wrap">
            ${displayMembers.map(m => {
              const active = biasMembers.includes(m);
              const colorInfo = ARTIST_COLORS[m] || ARTIST_COLORS['ONER'];
              const style = active ? `background: ${colorInfo.bg || colorInfo.hex};` : '';
              return `
                <button type="button" onclick="toggleBiasMember('${m}')"
                  style="${style}"
                  class="tour-action-btn tour-action-btn--mini font-medium ${active ? 'colored-pill' : ''}">
                  ${active ? '✓ ' : ''}${m}
                </button>
              `;
            }).join('')}
          </div>
        </div>
      </div>
      </div>
    </div>
  `;
}

function updateFanPref(key, val) {
  const patch = { [key]: val };
  if (key === 'biasType') {
    if (!Array.isArray(AppState.fanPref.biasMembers)) AppState.fanPref.biasMembers = [];
    // 逻辑联动：切换模式时修正成员选择
    if (val === 'solo') {
      if (AppState.fanPref.biasMembers.includes('ONER') || AppState.fanPref.biasMembers.length === 0) {
        patch.biasMembers = ['岳岳'];
      } else if (AppState.fanPref.biasMembers.length > 1) {
        patch.biasMembers = [AppState.fanPref.biasMembers[0]];
      }
    } else if (val === 'cp') {
      // CP 模式：最多 2 位，且排除 ONER（只用成员官方双色）
      let next = AppState.fanPref.biasMembers.filter(m => m !== 'ONER');
      if (next.length === 0) next = ['岳岳', '木子洋'];
      patch.biasMembers = next.slice(0, 2);
    } else if (val === 'group') {
      if (AppState.fanPref.biasMembers.length === 0) patch.biasMembers = ['ONER'];
    }
  }
  saveFanPrefState(patch);
  renderFootprintPage();
  if (key === 'biasType' && patch.biasMembers) {
    const label = val === 'solo' ? '唯粉模式' : (val === 'cp' ? 'CP / 双人偏好' : '团粉 / 家族粉');
    if (typeof showToast === 'function') {
      showToast(`已切换为${label}，关注成员：${patch.biasMembers.join(' & ')}`);
    }
  }
}

function toggleBiasMember(member) {
  const biasType = AppState.fanPref.biasType || 'group';
  let nextMembers = Array.isArray(AppState.fanPref.biasMembers)
    ? [...AppState.fanPref.biasMembers]
    : [];
  const idx = nextMembers.indexOf(member);
  const notify = message => {
    if (typeof showToast === 'function') showToast(message);
  };

  if (idx >= 0) {
    // 至少保留一位成员，避免「一个都没选中」看起来像点不动
    if (nextMembers.length <= 1) {
      notify('至少保留一位关注成员，可先点其它成员再换');
      renderFootprintPage();
      return;
    }
    nextMembers.splice(idx, 1);
  } else {
    if (biasType === 'solo') {
      nextMembers = [member];
    } else if (biasType === 'cp') {
      if (member === 'ONER') {
        notify('CP / 双人偏好请选择两位成员（ONER 为团队身份）');
        renderFootprintPage();
        return;
      }
      nextMembers = nextMembers.filter(m => m !== 'ONER');
      if (nextMembers.length >= 2) nextMembers.shift();
      nextMembers.push(member);
    } else {
      nextMembers.push(member);
    }
  }

  if (!nextMembers.length) nextMembers = ['ONER'];
  saveFanPrefState({ biasMembers: nextMembers });
  renderFootprintPage();
  const label = biasType === 'solo' ? '唯粉模式' : (biasType === 'cp' ? 'CP / 双人偏好' : '团粉 / 家族粉');
  notify(`已更新关注成员：${nextMembers.join(' & ')}（${label}）`);
}

// 暴露函数到全局，确保 HTML onclick 能触发
window.updateFanPref = updateFanPref;
window.toggleBiasMember = toggleBiasMember;
window.renderFootprintPage = renderFootprintPage;


// 🗺️ 中国省级行政区点亮地图（矢量轮廓 · 主推应援色高亮）
function getFootprintProvinceStats(list) {
  const stats = {};
  (list || []).forEach(f => {
    const province = typeof getProvinceOfCity === 'function' ? getProvinceOfCity(f.city) : '';
    if (!province) return;
    if (!stats[province]) stats[province] = { province, cities: new Set(), shows: [] };
    if (f.city) stats[province].cities.add(String(f.city));
    stats[province].shows.push(f);
  });
  return stats;
}

// 🗺️ 城市 → 中国省级 SVG 地图坐标（viewBox 1000×979，以省质心为锚点推算）
const CITY_SVG_COORDS = {
  '北京': [696, 320], '天津': [714, 337], '上海': [781, 499], '重庆': [557, 526],
  '石家庄': [665, 345], '唐山': [700, 335], '保定': [676, 335], '秦皇岛': [715, 320],
  '太原': [640, 360], '大同': [630, 320], '呼和浩特': [645, 295], '包头': [615, 285],
  '沈阳': [800, 285], '大连': [790, 330], '长春': [845, 230], '哈尔滨': [865, 175],
  '南京': [740, 470], '苏州': [763, 481], '无锡': [759, 477], '常州': [755, 469],
  '徐州': [715, 430], '南通': [762, 455], '扬州': [748, 458],
  '杭州': [785, 525], '宁波': [800, 535], '温州': [775, 570], '嘉兴': [790, 510],
  '合肥': [710, 485], '芜湖': [729, 497], '蚌埠': [712, 455],
  '福州': [736, 598], '厦门': [716, 636], '泉州': [720, 615],
  '南昌': [684, 569], '赣州': [660, 615], '九江': [683, 545],
  '济南': [720, 390], '青岛': [795, 405], '烟台': [812, 370], '聊城': [700, 395],
  '潍坊': [770, 385], '临沂': [730, 420],
  '郑州': [660, 430], '洛阳': [630, 425], '开封': [670, 435],
  '武汉': [655, 505], '宜昌': [600, 505], '襄阳': [615, 460],
  '长沙': [630, 565], '株洲': [635, 580], '衡阳': [620, 600],
  '广州': [646, 659], '深圳': [659, 673], '佛山': [640, 660], '东莞': [654, 661],
  '珠海': [648, 678], '中山': [645, 668], '惠州': [672, 665], '汕头': [690, 680],
  '南宁': [565, 675], '桂林': [590, 640], '柳州': [575, 650],
  '海口': [653, 845], '三亚': [640, 880],
  '成都': [482, 507], '绵阳': [475, 470], '德阳': [478, 486],
  '贵阳': [548, 575], '遵义': [555, 545],
  '昆明': [470, 620], '大理': [445, 620], '丽江': [440, 595],
  '拉萨': [256, 505],
  '西安': [573, 420], '咸阳': [569, 420], '宝鸡': [545, 415],
  '兰州': [480, 395], '天水': [510, 410], '嘉峪关': [390, 340],
  '西宁': [450, 400], '银川': [535, 375],
  '乌鲁木齐': [280, 255], '喀什': [150, 320],
  '香港': [661, 662], '澳门': [651, 665], '台北': [790, 625], '高雄': [780, 655]
};

// 兜底：未收录城市按所属省份质心定位；再兜底到全国中心点，绝不让坐标变成 NaN
function citySvgPoint(city) {
  const name = String(city || '').trim();
  const hit = CITY_SVG_COORDS[name];
  if (hit && Number.isFinite(hit[0]) && Number.isFinite(hit[1])) return [hit[0], hit[1]];
  const province = typeof getProvinceOfCity === 'function' ? getProvinceOfCity(name) : '';
  const geoName = province && typeof PROVINCE_GEO_KEY !== 'undefined' ? PROVINCE_GEO_KEY[province] : '';
  const geo = geoName && window.CHINA_PROVINCE_MAP && window.CHINA_PROVINCE_MAP.provinces
    ? window.CHINA_PROVINCE_MAP.provinces[geoName] : null;
  if (geo && Number.isFinite(geo.cx) && Number.isFinite(geo.cy)) return [geo.cx, geo.cy];
  return [500, 490];
}

// 按演出日期升序排列、去掉相邻同城，得到奔赴顺序
function buildFootprintRoutePoints(list) {
  const sorted = (list || []).slice().sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
  const points = [];
  sorted.forEach(f => {
    // 城市未识别的不参与连线，避免航线被拉回地图正中间
    if (fpIsUnknownCity(f.city)) return;
    if (typeof getProvinceOfCity === 'function' && !getProvinceOfCity(f.city)) return;
    const xy = citySvgPoint(f.city);
    if (!xy || !Number.isFinite(xy[0]) || !Number.isFinite(xy[1])) return;
    const city = String(f.city || '').trim();
    const prev = points[points.length - 1];
    if (prev && prev.city === city) return;
    if (prev && Math.abs(prev.x - xy[0]) < 0.5 && Math.abs(prev.y - xy[1]) < 0.5) return;
    points.push({ city, x: xy[0], y: xy[1] });
  });
  return points;
}

// 二次贝塞尔曲线航线：每段坐标都做有限值校验，避免 3+ 城市时整条线消失
function buildRoutePathD(points) {
  if (!Array.isArray(points) || points.length < 2) return '';
  const cmds = [];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const x1 = Number(a.x), y1 = Number(a.y), x2 = Number(b.x), y2 = Number(b.y);
    if (![x1, y1, x2, y2].every(Number.isFinite)) continue;
    const dx = x2 - x1, dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    if (!Number.isFinite(len) || len < 0.5) continue;
    const off = Math.min(34, len * 0.18);
    const cx = ((x1 + x2) / 2) - (dy / len) * off;
    const cy = ((y1 + y2) / 2) + (dx / len) * off;
    cmds.push(`M ${x1.toFixed(1)},${y1.toFixed(1)} Q ${cx.toFixed(1)},${cy.toFixed(1)} ${x2.toFixed(1)},${y2.toFixed(1)}`);
  }
  return cmds.join(' ');
}

function toggleFootprintCityLabels() {
  window.__fpShowCityLabels = window.__fpShowCityLabels === false;
  renderFootprintMapAndList();
}

window.toggleFootprintCityLabels = toggleFootprintCityLabels;

// ================= 🏟️ 场馆地标 → 城市 / 省份映射 =================
// 字典主体在 store.js（window.VENUE_CITY_LANDMARKS），这里不再重复声明同名全局变量，
// 只在 store.js 未加载时补一份最小兜底，避免两个脚本重复声明 const 报错。
const FP_VENUE_LANDMARK_FALLBACK = [
  ['罗蒙环球乐园', '宁波'], ['罗蒙', '宁波'],
  ['黄龙体育中心', '杭州'], ['杭州奥体', '杭州'],
  ['大草地音乐秀场', '佛山'], ['佛山世纪莲', '佛山'],
  ['梅赛德斯', '上海'], ['奔驰文化中心', '上海'],
  ['重庆华熙', '重庆'], ['华熙live', '北京'], ['华熙LIVE', '北京'], ['华熙', '北京'], ['五棵松', '北京']];

if (typeof window.cityFromVenueLandmark !== 'function') {
  window.cityFromVenueLandmark = function (text) {
    const raw = String(text || '').toLowerCase();
    if (!raw.trim()) return '';
    const list = (Array.isArray(window.VENUE_CITY_LANDMARKS) && window.VENUE_CITY_LANDMARKS.length)
      ? window.VENUE_CITY_LANDMARKS
      : FP_VENUE_LANDMARK_FALLBACK;
    const hit = list.find(([kw]) => raw.indexOf(String(kw).toLowerCase()) >= 0);
    return hit ? hit[1] : '';
  };
}

function fpCityFromLandmark(text) {
  const fn = window.cityFromVenueLandmark;
  if (typeof fn !== 'function') return '';
  try { return fn(text) || ''; } catch (e) { return ''; }
}
window.fpCityFromLandmark = fpCityFromLandmark;

// 包一层：先按地标场馆识别，再走原有识别逻辑
(function patchFootprintCityDetect() {
  if (window.__fpCityDetectPatched) return;
  window.__fpCityDetectPatched = true;
  const originalDetect = typeof window.detectFootprintCity === 'function' ? window.detectFootprintCity : null;
  window.detectFootprintCity = function (payload) {
    const data = payload || {};
    const byLandmark = fpCityFromLandmark(`${data.venue || ''} ${data.title || ''}`);
    if (byLandmark) return byLandmark;
    if (originalDetect) {
      try { return originalDetect(data); } catch (e) { /* 回退 */ }
    }
    return String(data.city || '').trim();
  };
  const originalExtract = typeof window.extractCityFromVenue === 'function' ? window.extractCityFromVenue : null;
  window.extractCityFromVenue = function (venue) {
    const byLandmark = fpCityFromLandmark(venue);
    if (byLandmark) return byLandmark;
    return originalExtract ? originalExtract(venue) : '';
  };
})();

// 读取旧数据时自动重算「未知城市」足迹的城市 / 省份归属，并写回 localStorage
let footprintCityRepairDone = false;

function fpIsUnknownCity(city) {
  if (typeof window.isUnknownFootprintCity === 'function') return window.isUnknownFootprintCity(city);
  const name = String(city == null ? '' : city).trim();
  return !name || /^(未知城市|未知|待定|暂无|undefined|null)$/.test(name);
}
window.fpIsUnknownCity = fpIsUnknownCity;

function repairUnknownFootprintCities(options = {}) {
  const list = Array.isArray(AppState.footprints) ? AppState.footprints : [];
  if (!list.length) {
    footprintCityRepairDone = true;
    return 0;
  }
  let fixed = 0;
  const next = list.map(f => {
    if (!f) return f;
    const current = String(f.city || '').trim();
    if (current && !fpIsUnknownCity(current)) return f;
    const city = (typeof window.detectFootprintCity === 'function')
      ? window.detectFootprintCity({ city: '', title: f.title, venue: f.venue })
      : fpCityFromLandmark(`${f.venue || ''} ${f.title || ''}`);
    if (!city || fpIsUnknownCity(city)) return f;
    fixed += 1;
    return { ...f, city, cityRepairedAt: new Date().toLocaleString('zh-CN') };
  });
  if (fixed) {
    AppState.footprints = next;
    try {
      const key = (typeof LOCAL_KEYS !== 'undefined' && LOCAL_KEYS.FOOTPRINTS) || 'onerland_local_footprints_v1';
      localStorage.setItem(key, JSON.stringify(next));
    } catch (e) { /* 写回失败不影响页面渲染 */ }
    if (!options.silent && typeof showToast === 'function') {
      showToast(`🧭 已自动修正 ${fixed} 条足迹的城市归属`);
    }
  }
  footprintCityRepairDone = true;
  return fixed;
}
window.repairUnknownFootprintCities = repairUnknownFootprintCities;

// 初始化：进入站点即静默修正历史「未知城市」足迹（写回 localStorage），避免地图中央出现孤立红点
(function initFootprintCityRepair() {
  const run = () => {
    try { repairUnknownFootprintCities({ silent: true }); } catch (e) { /* ignore */ }
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run, { once: true });
  else setTimeout(run, 0);
})();

// ================= 🖼️ 足迹地图：海报卡片气泡 =================
// 相册照片缓存（由 window.getAlbumPhotosByShow 预载）：showKey / `日期|标题` → { count, thumb, photos }
window.__fpAlbumPhotoMap = window.__fpAlbumPhotoMap || {};

function footprintPhotoCacheKeys(f) {
  const keys = [];
  if (!f) return keys;
  const showKey = String(f.showKey || '');
  if (showKey) keys.push(showKey);
  const date = String(f.date || '').slice(0, 10);
  const title = String(f.title || '');
  if (date) keys.push(`${date}|${title}`);
  return keys;
}
window.footprintPhotoCacheKeys = footprintPhotoCacheKeys;

function footprintAlbumInfo(f) {
  const cache = window.__fpAlbumPhotoMap || {};
  const keys = footprintPhotoCacheKeys(f);
  for (let i = 0; i < keys.length; i++) {
    const hit = cache[keys[i]];
    if (hit && hit.count) return hit;
  }
  // 回退：photo-album 建立的 showId 索引
  const idx = window.photoAlbumShowIndex || {};
  for (let i = 0; i < keys.length; i++) {
    if (idx[keys[i]]) return idx[keys[i]];
  }
  return null;
}

// 预载：按 showKey 精确 + 日期强匹配，一次性把每场照片张数 / 首图写进缓存
let fpAlbumPreloadToken = 0;
function fpReadPinCoverMap() {
  try { return JSON.parse(localStorage.getItem('onerland_fp_pin_cover_v1') || '{}') || {}; } catch (e) { return {}; }
}
async function preloadFootprintAlbumPhotoMap(list) {
  if (typeof window.getAlbumPhotosByShow !== 'function') return window.__fpAlbumPhotoMap || {};
  const token = ++fpAlbumPreloadToken;
  const cache = {};
  const covers = fpReadPinCoverMap();
  const rows = Array.isArray(list) ? list : [];
  for (let i = 0; i < rows.length; i++) {
    const f = rows[i];
    if (!f) continue;
    let photos = [];
    try { photos = await window.getAlbumPhotosByShow(f.showKey, f.date); } catch (e) { photos = []; }
    if (!photos || !photos.length) continue;
    const keys = footprintPhotoCacheKeys(f);
    const coverId = keys.map(k => covers[k]).find(Boolean) || '';
    const coverPhoto = (coverId && photos.find(p => String(p.id) === String(coverId))) || photos[0];
    const info = {
      count: photos.length,
      thumb: coverPhoto.thumb || coverPhoto.full || '',
      coverId: coverPhoto.id,
      photos
    };
    keys.forEach(k => { cache[k] = info; });
  }
  if (token !== fpAlbumPreloadToken) return window.__fpAlbumPhotoMap || {};
  window.__fpAlbumPhotoMap = cache;
  try { refreshFootprintMapPinBadges(); } catch (e) { /* ignore */ }
  try { hydrateFootprintAlbumWallsByDate(rows); } catch (e) { /* ignore */ }
  return cache;
}
window.preloadFootprintAlbumPhotoMap = preloadFootprintAlbumPhotoMap;

function footprintPosterOf(f) {
  try {
    const title = String((f && f.title) || '');
    const date = String((f && f.date) || '').slice(0, 10);
    const rows = []
      .concat(Array.isArray(AppState.cloudTickets) ? AppState.cloudTickets : [])
      .concat(Array.isArray(AppState.cloudArchives) ? AppState.cloudArchives : []);
    const hit = rows.find(r => {
      const t = String(r.title || r.city || '');
      const d = String(r.show_date || r.showDate || r.date || '').slice(0, 10);
      return t && title && (t === title || t.indexOf(title) >= 0 || title.indexOf(t) >= 0) && (!date || !d || d === date);
    }) || rows.find(r => String(r.title || r.city || '') === title);
    if (!hit) return '';
    const raw = hit.posterUrl || hit.poster_url || hit.poster || '';
    if (!raw) return '';
    return typeof posterSrcFor === 'function' ? posterSrcFor(hit, raw) : raw;
  } catch (e) { return ''; }
}

function buildFootprintMapPins(list) {
  const items = [];
  (list || []).forEach(f => {
    if (!f) return;
    // 城市没识别出来的一律不落点：避免全部堆在地图正中间的「未知城市」红点
    if (typeof fpIsUnknownCity === 'function' && fpIsUnknownCity(f.city)) return;
    const province = typeof getProvinceOfCity === 'function' ? getProvinceOfCity(f.city) : '';
    if (!province) return;
    const xy = typeof citySvgPoint === 'function' ? citySvgPoint(f.city) : null;
    if (!xy || !Number.isFinite(xy[0]) || !Number.isFinite(xy[1])) return;
    items.push({ f, x: xy[0], y: xy[1] });
  });
  if (!items.length) return '';
  items.sort((a, b) => String(a.f.date || '').localeCompare(String(b.f.date || '')));
  const citySeen = {};
  const W = 58, H = 96;
  const html = items.map(it => {
    const f = it.f;
    const city = String(f.city || '');
    const n = (citySeen[city] = (citySeen[city] || 0) + 1) - 1;
    const dx = ((n % 3) - 1) * 24;
    const dy = -Math.floor(n / 3) * 18;
    const info = footprintAlbumInfo(f);
    // 封面优先：本地现场照片首图 → 演出海报 → 占位
    const poster = (info && info.thumb) || footprintPosterOf(f);
    const count = info && info.count ? info.count : 0;
    const key = String(f.showKey || `${String(f.date || '').slice(0, 10)}|${f.title || ''}`);
    const label = String(f.title || '这场演出').replace(/'/g, '&#39;');
    const keyAttr = key.replace(/'/g, '&#39;');
    const imgHtml = poster
      ? `<img src="${escapeTicketHtml(poster)}" alt="${escapeTicketHtml(f.title || '演出海报')}" loading="lazy" onerror="this.style.display='none'" />`
      : `<span class="fp-pin-blank">🎤</span>`;
    return `<foreignObject class="fp-map-pin" data-pin-key="${escapeTicketHtml(key)}" data-pin-date="${escapeTicketHtml(String(f.date || '').slice(0, 10))}" x="${(it.x + dx - W / 2).toFixed(1)}" y="${(it.y + dy - H + 6).toFixed(1)}" width="${W}" height="${H}" style="overflow:visible">
      <div xmlns="http://www.w3.org/1999/xhtml" class="fp-pin" data-pin-key="${escapeTicketHtml(key)}" onpointerenter="raiseFootprintMapPin(this)" onclick="event.stopPropagation(); openShowMemoryWall('${keyAttr}','${label}','${escapeTicketHtml(String(f.date || '').slice(0, 10))}')" title="${escapeTicketHtml(`${f.title || ''} · ${String(f.date || '').slice(0, 10)}`)}">
        <span class="fp-pin-card">${imgHtml}<span class="fp-pin-badge${count ? '' : ' is-check'}">${count || '✓'}</span></span>
        <span class="fp-pin-tip"></span>
        <span class="fp-pin-date">${escapeTicketHtml(String(f.date || '').slice(0, 10))}</span>
      </div>
    </foreignObject>`;
  }).join('');
  return `<g id="fp-pin-layer" class="fp-pin-layer">${html}</g>`;
}

function raiseFootprintMapPin(el) {
  const fo = el && el.closest ? el.closest('foreignObject') : null;
  const layer = document.getElementById('fp-pin-layer');
  if (!fo || !layer) return;
  if (layer.lastElementChild !== fo) layer.appendChild(fo);
}
window.raiseFootprintMapPin = raiseFootprintMapPin;

function refreshFootprintMapPinBadges() {
  const cache = window.__fpAlbumPhotoMap || {};
  const index = window.photoAlbumShowIndex || {};
  document.querySelectorAll('.fp-map-pin[data-pin-key]').forEach(fo => {
    const key = fo.dataset.pinKey;
    const date = fo.dataset.pinDate || '';
    const info = cache[key] || index[key] || (date ? Object.keys(cache).filter(k => k.indexOf(`${date}|`) === 0).map(k => cache[k])[0] : null);
    const badge = fo.querySelector('.fp-pin-badge');
    if (!badge) return;
    const count = info && info.count ? info.count : 0;
    badge.textContent = count || '✓';
    badge.classList.toggle('is-check', !count);
    const thumb = info && info.thumb ? info.thumb : '';
    const img = fo.querySelector('.fp-pin-card img');
    if (thumb) {
      if (img) {
        if (img.getAttribute('src') !== thumb) img.setAttribute('src', thumb);
        if (!img.getAttribute('data-local-photo')) {
          img.setAttribute('data-local-photo', '1');
          img.setAttribute('alt', '演出现场照片');
        }
      } else {
        const card = fo.querySelector('.fp-pin-card');
        if (card) card.insertAdjacentHTML('afterbegin', `<img src="${escapeTicketHtml(thumb)}" data-local-photo="1" alt="演出现场照片" />`);
        const blank = fo.querySelector('.fp-pin-blank');
        if (blank) blank.remove();
      }
    }
  });
}
window.refreshFootprintMapPinBadges = refreshFootprintMapPinBadges;

function setFootprintMapPinMode(mode) {
  window.__fpMapMode = ['province', 'route', 'pin'].indexOf(mode) >= 0 ? mode : 'pin';
  window.__fpMapPinMode = window.__fpMapMode === 'pin';
  renderFootprintMapAndList();
}
window.setFootprintMapPinMode = setFootprintMapPinMode;

// 档案卡片下方的「📷 现场相册墙」：按 showKey + YYYY-MM-DD 强匹配 IndexedDB 照片
let fpAlbumWallToken = 0;
async function hydrateFootprintAlbumWallsByDate(list) {
  const walls = Array.from(document.querySelectorAll('.fp-album-wall[data-album-date]'));
  if (!walls.length) return;
  const token = ++fpAlbumWallToken;
  const rows = Array.isArray(list) ? list : [];
  const rowOfWall = wall => rows.find(f => {
    const key = String(wall.dataset.albumShow || '');
    const date = String(wall.dataset.albumDate || '').slice(0, 10);
    if (!f) return false;
    const fKey = String(f.showKey || `${String(f.date || '').slice(0, 10)}|${f.title || ''}`);
    return (key && fKey === key) || (date && String(f.date || '').slice(0, 10) === date && String(f.title || '') === String(wall.dataset.albumTitle || f.title || ''));
  }) || rows.find(f => String(f.date || '').slice(0, 10) === String(wall.dataset.albumDate || '').slice(0, 10));

  for (const wall of walls) {
    const showKey = String(wall.dataset.albumShow || '');
    const date = String(wall.dataset.albumDate || '').slice(0, 10);
    if (!showKey && !date) continue;
    let photos = [];
    try { photos = await window.getAlbumPhotosByShow(showKey, date); } catch (e) { photos = []; }
    if (token !== fpAlbumWallToken) return;
    const row = rowOfWall(wall) || {};
    if (!photos || !photos.length) {
      wall.innerHTML = '';
      wall.classList.add('hidden');
      continue;
    }
    const label = String(row.title || wall.dataset.albumTitle || '这场演出');
    const keyArg = (showKey || `${date}|${label}`).replace(/'/g, '&#39;');
    const labelArg = label.replace(/'/g, '&#39;');
    wall.classList.remove('hidden');
    wall.innerHTML = `<div class="fp-album-head">
        <span>📷 现场相册墙（共 ${photos.length} 张）</span>
        <button type="button" class="fp-album-more" onclick="event.stopPropagation(); openShowMemoryWall('${keyArg}','${labelArg}','${escapeTicketHtml(date)}')">看大图 ›</button>
      </div>
      <div class="fp-album-thumbs fp-album-grid">
        ${photos.map(p => `<button type="button" class="fp-album-thumb" title="点击查看大图" onclick="event.stopPropagation(); openShowMemoryWall('${keyArg}','${labelArg}','${escapeTicketHtml(date)}')">
          <img src="${escapeTicketHtml(p.thumb || p.full || '')}" alt="演出现场照片" loading="lazy" />
          <span class="fp-album-del" role="button" tabindex="0" title="删除这张照片" onclick="event.stopPropagation(); deleteFootprintPhoto('${escapeTicketHtml(p.id)}')">✕</span>
        </button>`).join('')}
      </div>`;
  }
}
window.hydrateFootprintAlbumWallsByDate = hydrateFootprintAlbumWallsByDate;

function renderChinaProvinceMap(list) {
  const map = window.CHINA_PROVINCE_MAP;
  if (!map || !map.provinces) return '';
  const stats = getFootprintProvinceStats(list);
  const litProvinces = Object.keys(stats);
  const citySet = new Set();
  (list || []).forEach(f => {
    if (!f || fpIsUnknownCity(f.city)) return;
    const province = typeof getProvinceOfCity === 'function' ? getProvinceOfCity(f.city) : '';
    if (province) citySet.add(String(f.city));
  });
  const themeC1 = (getComputedStyle(document.documentElement).getPropertyValue('--footprint-theme-solid').trim()) || '#C8102E';
  const rcPair = typeof getFanThemeHexes === 'function' ? getFanThemeHexes() : [themeC1, themeC1];
  const routeGradientEnd = rcPair[1] || themeC1;
  const routePoints = buildFootprintRoutePoints(list);
  const routeD = buildRoutePathD(routePoints);
  const showCityLabels = window.__fpShowCityLabels !== false;
  const routeLayer = routePoints.length ? `
    <g class="footprint-route-layer" style="pointer-events:none">
      ${routeD ? `<path d="${routeD}" fill="none" stroke="url(#fp-route-grad)" stroke-width="2.6" stroke-linecap="round" stroke-dasharray="7 5" opacity="0.95">
        <animate attributeName="stroke-dashoffset" from="24" to="0" dur="1.6s" repeatCount="indefinite" />
      </path>` : ''}
      ${routePoints.map((p, i) => `
        <g>
          <circle cx="${p.x}" cy="${p.y}" r="8" fill="${themeC1}" opacity="0.16" />
          <circle cx="${p.x}" cy="${p.y}" r="5.6" fill="#ffffff" opacity="0.95" />
          <circle cx="${p.x}" cy="${p.y}" r="3.6" fill="url(#fp-route-grad)" />
          ${showCityLabels ? `<text x="${p.x}" y="${p.y - 11}" text-anchor="middle" font-size="11" font-weight="700"
            fill="#0f172a" stroke="#ffffff" stroke-width="2.6" style="paint-order:stroke">${escapeTicketHtml(p.city)}</text>` : ''}
          <title>${escapeTicketHtml(p.city)} · 第 ${i + 1} 站</title>
        </g>
      `).join('')}
    </g>` : '';

  const paths = Object.entries(map.provinces).map(([geoName, geo]) => {
    const short = Object.keys(PROVINCE_GEO_KEY).find(k => PROVINCE_GEO_KEY[k] === geoName) || geoName;
    const st = stats[short];
    const lit = Boolean(st);
    return `<path d="${geo.d}" data-province="${short}"
      fill="${lit ? 'url(#fp-province-lit)' : '#eef2f7'}"
      stroke="${lit ? themeC1 : '#cfd8e3'}" stroke-width="${lit ? 1.1 : 0.6}"
      style="cursor:${lit ? 'pointer' : 'default'};transition:fill .2s ease"
      ${lit ? `onclick="showProvinceFootprints('${short}')"` : ''}><title>${short}${lit ? ` · 已点亮 ${st.cities.size} 座城市 / ${st.shows.length} 场` : ''}</title></path>`;
  }).join('');

  const mapMode = ['province', 'route', 'pin'].indexOf(window.__fpMapMode) >= 0 ? window.__fpMapMode : 'pin';
  const pinMode = mapMode === 'pin';
  const routeMode = mapMode === 'route';
  const pinLayer = pinMode ? buildFootprintMapPins(list) : '';
  // 气泡数量 / 城市未识别数量（未识别的绝不落在地图正中间）
  const pinCount = (list || []).filter(f => f && !fpIsUnknownCity(f.city)
    && (typeof getProvinceOfCity === 'function' ? getProvinceOfCity(f.city) : '')).length;
  const unknownCount = (list || []).filter(f => f && fpIsUnknownCity(f.city)).length;

  const active = window.__fpActiveProvince || '';
  const activeShows = active && stats[active] ? stats[active].shows : [];

  const mapOpen = fpSectionOpen.map === true;
  return `
    <div class="p-4 sm:p-5 rounded-2xl metal-card space-y-3 ${mapOpen ? 'is-map-open' : 'fp-card-collapsed'}" id="footprint-china-map-card">
      <div class="fp-collapse-head footprint-map-head${mapOpen ? ' is-open' : ''}" role="button" tabindex="0" aria-expanded="${mapOpen ? 'true' : 'false'}" onclick="toggleFootprintMap()">
        <h3 class="fp-collapse-title footprint-map-title">🗺️ 中国足迹点亮地图</h3>
        <span class="fp-collapse-actions">
          <span class="fp-map-mode-switch" role="group" aria-label="足迹地图视图切换">
            <button type="button" class="fp-map-mode-btn ${mapMode === 'province' ? 'is-active' : ''}" aria-pressed="${mapMode === 'province'}" title="只看已点亮的省份高亮" onclick="event.stopPropagation(); setFootprintMapPinMode('province')">🗺️ 省份点亮</button>
            <button type="button" class="fp-map-mode-btn ${mapMode === 'route' ? 'is-active' : ''}" aria-pressed="${mapMode === 'route'}" title="按演出日期先后连线城市" onclick="event.stopPropagation(); setFootprintMapPinMode('route')">✈️ 航线连线</button>
            <button type="button" class="fp-map-mode-btn ${mapMode === 'pin' ? 'is-active' : ''}" aria-pressed="${mapMode === 'pin'}" title="每个城市坐标立起现场照片气泡" onclick="event.stopPropagation(); setFootprintMapPinMode('pin')">🖼️ 海报气泡</button>
          </span>
          <span class="fp-collapse-meta footprint-map-stat" style="color:${themeC1}">已点亮 ${litProvinces.length} 省 ${citySet.size} 市</span>
          <span class="fp-collapse-caret footprint-map-caret">${mapOpen ? '▴' : '▾'}</span>
        </span>
      </div>
      <div class="footprint-map-body ${mapOpen ? 'is-open' : ''}">
      <div class="footprint-map-frame w-full rounded-xl border border-slate-200 bg-gradient-to-br from-slate-50 to-slate-100 p-2 flex justify-center">
        <svg viewBox="0 0 ${map.width} ${map.height}" preserveAspectRatio="xMidYMid meet" class="footprint-map-canvas w-full h-full" role="img" aria-label="中国省份足迹点亮地图与个人奔赴航线">
          <defs>
            <linearGradient id="fp-province-lit" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stop-color="${themeC1}" stop-opacity="0.92" />
              <stop offset="100%" stop-color="${themeC1}" stop-opacity="0.55" />
            </linearGradient>
            <linearGradient id="fp-route-grad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stop-color="${themeC1}" />
              <stop offset="100%" stop-color="${routeGradientEnd}" />
            </linearGradient>
          </defs>
          ${paths}
          ${routeMode ? routeLayer : ''}
          ${pinLayer}
        </svg>
      </div>
      <div class="flex items-center justify-between gap-2 flex-wrap">
        <span class="text-[10px] text-slate-400">${mapMode === 'route'
          ? `✈️ 航线按演出日期先后连接，共 ${routePoints.length} 个城市节点`
          : (mapMode === 'pin'
            ? `🖼️ 每个已点亮城市立一张现场照片气泡，点开即看该场相册（共 ${pinCount} 张气泡）`
            : `🗺️ 只高亮去过的省份，共 ${litProvinces.length} 省`)}${unknownCount ? ` · ⚠️ ${unknownCount} 场城市未识别（不在地图落点）` : ''}</span>
        <button type="button" class="text-[10px] text-slate-500 underline" onclick="toggleFootprintCityLabels()">${showCityLabels ? '🙈 隐藏城市名' : '👁️ 显示城市名'}</button>
      </div>
      <div class="flex items-center gap-1.5 flex-wrap">
        ${litProvinces.length
          ? litProvinces.map(p => `<button type="button" class="fp-province-chip ${active === p ? 'is-active' : ''}" onclick="showProvinceFootprints('${p}')">${p} · ${stats[p].shows.length} 场</button>`).join('')
          : `<span class="text-[11px] text-slate-400">还没有点亮任何省份，去「档案」点卡片上的「+ 足迹」记录第一场吧～</span>`}
      </div>
      ${active && activeShows.length ? `
        <div class="space-y-1.5 pt-1 border-t border-slate-200/70">
          <div class="flex items-center justify-between">
            <span class="text-[11px] font-semibold text-slate-700">📍 ${active} · 去过的演出（${activeShows.length}）</span>
            <button type="button" class="text-[10px] text-slate-400 underline" onclick="showProvinceFootprints('')">收起</button>
          </div>
          ${activeShows.map(f => `
            <div class="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-[11px] flex items-center justify-between gap-2">
              <span class="truncate font-semibold text-slate-800">${escapeTicketHtml(f.title || '未命名场次')}</span>
              <span class="text-slate-400 shrink-0">${escapeTicketHtml(String(f.date || '').slice(0, 10))} · ${escapeTicketHtml(f.city || '')}</span>
            </div>
          `).join('')}
        </div>` : ''}
      </div>
    </div>
  `;
}

function toggleFootprintMap() {
  fpSectionOpen.map = !(fpSectionOpen.map === true);
  window.__fpMapOpen = fpSectionOpen.map;
  renderFootprintMapAndList();
  if (fpSectionOpen.map) {
    window.setTimeout(() => {
      try { window.dispatchEvent(new Event('resize')); } catch (e) { /* ignore */ }
      if (typeof renderTicketCanvasPreview === 'function') { try { renderTicketCanvasPreview(); } catch (e) { /* ignore */ } }
    }, 280);
  }
}
window.toggleFootprintMap = toggleFootprintMap;

// 手机端：整条标题栏单行点击即展开/收起地图（电脑端保持原样）
function handleFootprintMapHeadClick(event) {
  if (typeof window === 'undefined' || !window.matchMedia) return;
  if (window.matchMedia('(min-width: 640px)').matches) return;
  if (event && event.target && event.target.closest && event.target.closest('button')) return;
  toggleFootprintMap();
}
window.handleFootprintMapHeadClick = handleFootprintMapHeadClick;

function showProvinceFootprints(province) {
  window.__fpActiveProvince = String(province || '');
  renderFootprintMapAndList();
}

// 2. 观演足迹记录与 SVG 连线轨迹图
function recordFootprintFromShow(title, date, venue, artist = 'ONER') {
  // 新增足迹前先做一次首页对象 ⇄ 足迹属性的一致性检测（本会话已选「保持各自独立」则跳过）
  if (typeof checkFandomConflict === 'function') {
    try { checkFandomConflict(); } catch (e) { /* ignore */ }
  }
  const showKey = buildShowKey(venue, title);
  const existed = findFootprintIndex({ showKey, title, date, venue }) >= 0;
  upsertFootprintEntry({ showKey, title, date, venue, artist });
  showToast(existed
    ? `「${title}」的足迹已更新（共 ${AppState.footprints.length} 面）`
    : `已将「${title}」记入本机观演足迹（第 ${AppState.footprints.length} 面）`);
  // 预填「添加足迹 / 票根」表单，方便补录座位并可直接打卡
  try { prefillFootprintComposer(title, date, venue); } catch (e) { /* ignore */ }
  renderAnniversaryCard();
  renderUpcomingMiniTimeline();
  if (!document.getElementById('view-footprint-page')?.classList.contains('hidden')) renderFootprintPage();
  if (typeof renderTourCards === 'function' && !document.getElementById('view-shows-page')?.classList.contains('hidden')) {
    renderTourCards();
  }
}

// 本机搭子列表里可以一键点选的昵称（只读昵称，不涉及任何联系方式）
function getBuddyNicknameSuggestions() {
  const names = [];
  const push = v => {
    const n = String(v || '').trim();
    if (n && !names.includes(n)) names.push(n);
  };
  try {
    Object.values(window.buddyCloudCache || {}).forEach(list => {
      (Array.isArray(list) ? list : []).forEach(entry => {
        if (!entry || typeof isBuddyOwner !== 'function' || isBuddyOwner(entry)) return;
        push(entry.nickname);
      });
    });
  } catch (e) { /* ignore */ }
  return names;
}

// 足迹档案标题栏「+ 添加足迹」：展开票根 / 添加足迹表单并直接落到输入框
function openQuickAddFootprint() {
  const body = document.getElementById('ticket-generator-body');
  if (body && body.hasAttribute('hidden')) {
    try { toggleFpStaticSection('ticket'); } catch (e) { body.removeAttribute('hidden'); }
  }
  const nameEl = document.getElementById('tk-show-name');
  const hasDraft = Boolean(nameEl && String(nameEl.value || '').trim());
  if (!hasDraft && typeof prefillFootprintComposer === 'function') {
    // 空表单：复用现成的手动添加流程（清空 + 平滑滚动）
    prefillFootprintComposer('', '', '');
  }
  if (nameEl) {
    // 已填了一半时不覆盖用户内容，只把光标放进去
    try { nameEl.focus({ preventScroll: true }); } catch (e) { try { nameEl.focus(); } catch (e2) { /* ignore */ } }
    if (hasDraft && nameEl.scrollIntoView) {
      setTimeout(() => { try { nameEl.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) { /* ignore */ } }, 120);
    }
  }
  if (typeof showToast === 'function') showToast('填写演出名称 / 日期 / 场馆即可补录这场足迹');
}
window.openQuickAddFootprint = openQuickAddFootprint;

// 打开并预填「添加足迹」表单（演出名称 / 日期 / 场馆），手机端也直接可用
function prefillFootprintComposer(title, date, venue) {
  const page = document.getElementById('view-footprint-page');
  const onFootprintPage = page && !page.classList.contains('hidden');
  if (!onFootprintPage && typeof switchMainTab === 'function') switchMainTab('footprint');
  const d = String(date || '').slice(0, 10);
  const setVal = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };
  setVal('tk-show-name', String(title || ''));
  setVal('tk-show-date', d);
  setVal('tk-venue-info', String(venue || ''));
  setVal('tk-seat-info', '');
  if (typeof refreshTicketShowOptions === 'function') refreshTicketShowOptions();
  const sel = document.getElementById('tk-show-pick');
  if (sel && Array.isArray(ticketShowRecords)) {
    const i = ticketShowRecords.findIndex(r => r.name === String(title || '') && (!d || r.date === d));
    if (i >= 0) sel.value = String(i);
  }
  if (typeof renderTicketCanvasPreview === 'function') renderTicketCanvasPreview();
  const target = document.getElementById('tk-show-name');
  if (target && target.scrollIntoView) {
    setTimeout(() => { try { target.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) { /* ignore */ } }, 140);
  }
}

function saveFootprintBuddy(id, name) {
  const res = typeof updateFootprintBuddy === 'function' ? updateFootprintBuddy(id, name) : { ok: false };
  if (!res.ok) return toastError('保存同行搭子失败');
  showToast(name ? '已记录同行搭子（仅本机）' : '已清空同行搭子');
  renderFootprintMapAndList();
  if (typeof renderAnniversaryCard === 'function') renderAnniversaryCard();
}

// 🎂 一键把「与XX线下同行纪念」写入自定义纪念日（同日期同名自动覆盖）
function createBuddyAnniversary(id) {
  const entry = (AppState.footprints || []).find(f => String(f.id) === String(id));
  const buddy = String(entry && entry.buddyName || '').trim();
  if (!buddy) return toastError('请先填写同行搭子昵称');
  const showDate = String(entry.date || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(showDate)) return toastError('该足迹缺少有效演出日期');
  const title = `与${buddy}线下同行纪念`;
  const res = addCustomAnniversary(title, showDate.slice(5));
  if (!res || res.ok === false) return toastError((res && res.message) || '生成失败');
  showToast(`已生成「${title}」纪念日`);
  if (typeof renderAnniversaryCard === 'function') renderAnniversaryCard();
  if (typeof renderAnniversaryManager === 'function' &&
      !document.getElementById('anniversary-manager-modal')?.classList.contains('hidden')) {
    renderAnniversaryManager();
  }
}

function removeFootprint(id) {
  const before = (Array.isArray(AppState.footprints) ? AppState.footprints : []).length;
  AppState.footprints = (Array.isArray(AppState.footprints) ? AppState.footprints : [])
    .filter(f => String(f.id) !== String(id));
  if (AppState.footprints.length === before) {
    if (typeof toastError === 'function') toastError('这条足迹来自票夹「已观看」，请到票夹里取消已观看后再移除');
    return;
  }
  localStorage.setItem(LOCAL_KEYS.FOOTPRINTS, JSON.stringify(AppState.footprints));
  renderFootprintPage();
  renderAnniversaryCard();
  renderUpcomingMiniTimeline();
}

// ================= 🗂️ 地图 / 档案统一数据源 =================
function fpNormalizeText(value) {
  return String(value == null ? '' : value)
    .toLowerCase()
    .replace(/[\s·•\-—_/\\()（）【】\[\]「」]/g, '');
}

// 站内已点亮（票夹里明确标记「已观看」的场次）→ 统一成足迹结构，本地足迹缺失时兜底补进来
function getStationLitFootprints() {
  const out = [];
  let records = [];
  try {
    records = typeof window.getTicketWalletRecords === 'function' ? window.getTicketWalletRecords() : [];
  } catch (e) { records = []; }
  (records || []).forEach(r => {
    if (!r || r.watched !== true) return;
    const date = String(r.showDate || r.show_date || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
    const title = String(r.showTitle || r.title || '').trim();
    if (!title) return;
    const venue = String(r.venue || '');
    out.push({
      id: `station-${r.id || `${date}-${title}`}`,
      title,
      date,
      venue,
      artist: 'ONER',
      city: (typeof window.detectFootprintCity === 'function'
        ? window.detectFootprintCity({ city: '', title, venue })
        : '') || '',
      showKey: typeof buildShowKey === 'function' ? buildShowKey(venue, title) : '',
      stationLit: true
    });
  });
  return out;
}
window.getStationLitFootprints = getStationLitFootprints;

// 「站内已点亮足迹」+「我的观演足迹档案」（含手动添加的宁波罗蒙环球乐园等）去重合并
function getUnifiedFootprintList() {
  const base = (typeof getActiveFootprints === 'function')
    ? getActiveFootprints()
    : (Array.isArray(AppState.footprints) ? AppState.footprints.slice() : []);
  const merged = base.slice();
  const seen = new Set();
  const mark = f => {
    const date = String(f && f.date || '').slice(0, 10);
    const venue = fpNormalizeText(f && f.venue);
    const title = fpNormalizeText(f && f.title);
    if (f && f.showKey) seen.add(`k:${String(f.showKey)}`);
    if (date && venue) seen.add(`v:${date}|${venue}`);
    if (date && title) seen.add(`t:${date}|${title}`);
  };
  base.forEach(mark);
  getStationLitFootprints().forEach(f => {
    const date = String(f.date || '').slice(0, 10);
    const venue = fpNormalizeText(f.venue);
    const title = fpNormalizeText(f.title);
    if ((f.showKey && seen.has(`k:${f.showKey}`))
      || (date && venue && seen.has(`v:${date}|${venue}`))
      || (date && title && seen.has(`t:${date}|${title}`))) return;
    mark(f);
    merged.push(f);
  });
  return merged;
}
window.getUnifiedFootprintList = getUnifiedFootprintList;

function renderFootprintMapAndList() {
  try {
    if (!footprintCityRepairDone && typeof repairUnknownFootprintCities === 'function') {
      const fixed = repairUnknownFootprintCities();
      if (fixed) window.__fpCityRepaired = true;
    }
  } catch (e) { /* 修复失败不影响渲染 */ }
  const box = document.getElementById('footprint-map-box');
  if (!box) return;
  const list = typeof getUnifiedFootprintList === 'function'
    ? getUnifiedFootprintList()
    : (typeof getActiveFootprints === 'function' ? getActiveFootprints() : AppState.footprints);

  const themeSolid = getComputedStyle(document.documentElement).getPropertyValue('--footprint-theme-solid').trim() || '#C8102E';

  box.innerHTML = `
    ${renderChinaProvinceMap(list)}
    <div class="p-4 sm:p-5 rounded-2xl metal-card space-y-3${fpSectionOpen.archive ? '' : ' fp-card-collapsed'}">
      ${fpCollapseHead(fpSectionOpen.archive, `🎫 我的观演足迹档案（已点亮 ${list.length} 场）`, list.length ? '本机存档 · 共 ' + list.length + ' 场' : '暂无记录', "toggleFpSection('archive')", `<button type="button" class="fp-quick-add-btn" title="手动补录一场历史演出" onclick="event.stopPropagation(); openQuickAddFootprint()">+ 添加足迹</button>`)}
      <div class="fp-collapse-body"${fpSectionOpen.archive ? '' : ' hidden'}>
      <p class="footprint-archive-note">仅保存在本机</p>
      <div class="space-y-1.5 max-h-72 overflow-y-auto no-scrollbar">
        ${list.map((f, idx) => {
          const mColor = ARTIST_COLORS[f.artist]?.hex || themeSolid;
          const scoreEntries = Object.entries(f.venueScores || {});
          const secRec = getSecurityExperience(f.showKey) || (f.securityLevel || f.securityDetail ? {
            level: f.securityLevel || '',
            detail: f.securityDetail || '',
            updatedAt: f.securityUpdatedAt || ''
          } : null);
          return `
            <div class="px-3 py-2 rounded-lg bg-white border border-slate-200 hover:footprint-active-border transition-colors space-y-1.5">
              <div class="flex items-center justify-between gap-2 text-xs">
                <div class="truncate flex items-center gap-2 min-w-0">
                  <span class="w-2 h-2 rounded-full shrink-0" style="background:${mColor}"></span>
                  <span class="font-bold text-slate-900 truncate">第 ${list.length - idx} 面 · ${f.title}</span>
                  <span class="text-slate-400 shrink-0">${f.date} · ${f.venue}</span>
                </div>
                <div class="flex items-center gap-1 shrink-0">
                  <button type="button" onclick="openTicketWallet()" class="tour-action-btn tour-action-btn--mini" title="查看 / 录入这场演出的纪念票根">🎟️ 票根</button>
                  <button type="button" onclick="removeFootprint('${escapeTicketHtml(String(f.id == null ? '' : f.id))}')" class="tour-action-btn tour-action-btn--mini">移除</button>
                </div>
              </div>
              <div class="fp-buddy-row">
                <span class="shrink-0">🤝 同行搭子</span>
                ${f.buddyName ? `<span class="fp-buddy-tag">${escapeTicketHtml(f.buddyName)}</span>` : ''}
                <input type="text" maxlength="20" value="${escapeTicketHtml(f.buddyName || '')}"
                  placeholder="选填，仅存本机" onchange="saveFootprintBuddy('${escapeTicketHtml(String(f.id == null ? '' : f.id))}', this.value)" />
                ${getBuddyNicknameSuggestions().filter(n => n !== f.buddyName).slice(0, 3).map(n =>
                  `<button type="button" class="fp-buddy-chip" onclick="saveFootprintBuddy('${escapeTicketHtml(String(f.id == null ? '' : f.id))}', '${escapeTicketHtml(n).replace(/'/g, "&#39;")}')">${escapeTicketHtml(n)}</button>`
                ).join('')}
                ${f.buddyName ? `<button type="button" class="tour-action-btn tour-action-btn--mini shrink-0" title="写入自定义纪念日（同名同日自动覆盖）" onclick="createBuddyAnniversary('${escapeTicketHtml(String(f.id == null ? '' : f.id))}')">🎂 生成搭子纪念日</button>` : ''}
              </div>
              <div class="fp-album-wall hidden" data-album-show="${escapeTicketHtml(f.showKey || `${f.date || ''}|${f.title || ''}`)}" data-album-date="${escapeTicketHtml(String(f.date || '').slice(0, 10))}" data-album-title="${escapeTicketHtml(f.title || '')}"></div>
              ${(f.seatArea || scoreEntries.length || f.experienceNote) ? `
                <details class="text-[11px] text-slate-600">
                  <summary class="cursor-pointer text-slate-500 select-none">🏟️ 场馆体验归档（${f.seatArea ? f.seatArea + ' · ' : ''}${scoreEntries.length} 项维度${f.experienceNote ? ' · 含体验记录' : ''}）</summary>
                  <div class="mt-1.5 space-y-1.5">
                    ${f.seatArea ? `<div>💺 座位大区：<strong class="text-slate-800">${f.seatArea}</strong></div>` : ''}
                    ${scoreEntries.length ? `<div class="flex flex-wrap gap-1">
                        ${scoreEntries.map(([k, v]) => `<span class="px-1.5 py-0.5 rounded bg-slate-50 border border-slate-200">${k}：${v}</span>`).join('')}
                      </div>` : ''}
                    ${f.experienceNote ? `<p class="whitespace-pre-line text-slate-700">📝 ${f.experienceNote}</p>` : ''}
                    ${f.ratedAt ? `<div class="text-[10px] text-slate-400">归档时间：${f.ratedAt}</div>` : ''}
                    ${f.noteUpdatedAt ? `<div class="text-[10px] text-slate-400">评语更新：${f.noteUpdatedAt}</div>` : ''}
                  </div>
                </details>
              ` : ''}
              ${secRec ? `
                <details class="text-[11px] text-slate-600">
                  <summary class="cursor-pointer text-slate-500 select-none">🛡️ 演出期间安检体验归档（${secRec.level || '已记录细节'}）</summary>
                  <div class="mt-1.5 space-y-1">
                    <div>🔍 严格程度：<strong class="text-slate-800">${secRec.level || '未选择'}</strong></div>
                    ${secRec.detail ? `<p class="whitespace-pre-line text-slate-700">📝 ${secRec.detail}</p>` : ''}
                    ${secRec.updatedAt ? `<div class="text-[10px] text-slate-400">记录时间：${secRec.updatedAt}</div>` : ''}
                  </div>
                </details>
              ` : ''}
            </div>
          `;
        }).join('')}
      </div>
      </div>
    </div>
  `;
  // 地图气泡 + 档案相册墙：按 showKey 精确 + 日期强匹配读取 IndexedDB 照片（异步，不阻塞列表渲染）
  if (typeof preloadFootprintAlbumPhotoMap === 'function') {
    setTimeout(() => { try { preloadFootprintAlbumPhotoMap(list); } catch (e) { /* ignore */ } }, 0);
  }
  if (typeof refreshPhotoAlbumMapIndex === 'function') {
    setTimeout(() => { try { refreshPhotoAlbumMapIndex(); } catch (e) { /* ignore */ } }, 0);
  }
  if (typeof hydrateFootprintAlbumWallsByDate === 'function') {
    setTimeout(() => { try { hydrateFootprintAlbumWallsByDate(list); } catch (e) { /* ignore */ } }, 0);
  }
}

// 3. 纯前端 Canvas 纪念票根生成器（统一复古液态银白灰拟物质感，不取海报/属性色）
let ticketShowRecords = [];

function escapeTicketHtml(text) {
  return String(text == null ? '' : text)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function refreshTicketShowOptions() {
  const sel = document.getElementById('tk-show-pick');
  if (!sel) return;
  const records = [];
  const seen = new Set();
  const add = rec => {
    const name = String(rec.name || '').trim();
    if (!name) return;
    const key = `${name}|${String(rec.date || '').slice(0, 10)}`;
    if (seen.has(key)) return;
    seen.add(key);
    records.push({ ...rec, name, date: String(rec.date || '').slice(0, 10) });
  };

  (AppState.cloudTickets || []).forEach(t => add({ name: t.city, date: t.show_date, venue: t.venue || '' }));
  (AppState.cloudArchives || []).forEach(a => add({ name: a.title, date: a.showDate, venue: a.venue || '' }));
  (AppState.footprints || []).forEach(f => add({ name: f.title, date: f.date, venue: f.venue || '' }));

  const current = sel.value;
  ticketShowRecords = records;
  sel.innerHTML = `<option value="">选择场次自动带入</option>` +
    records.map((rec, i) => `<option value="${i}">${escapeTicketHtml(rec.name)}${rec.date ? ` · ${rec.date}` : ''}</option>`).join('');
  sel.value = current && records[Number(current)] ? current : '';
}

function applyTicketShowPick(value) {
  const rec = ticketShowRecords[Number(value)];
  if (!rec) return;
  const nameInput = document.getElementById('tk-show-name');
  const dateInput = document.getElementById('tk-show-date');
  const venueInput = document.getElementById('tk-venue-info');
  if (nameInput) nameInput.value = rec.name;
  if (dateInput && rec.date) dateInput.value = rec.date;
  if (venueInput && rec.venue) venueInput.value = rec.venue;
  renderTicketCanvasPreview();
}

function handleTicketFieldInput() {
  renderTicketCanvasPreview();
}

let ticketMode = 'classic';
let journalPhotos = [];
const journalSelectedStickers = new Set();
const TICKET_STICKER_COLORS = {
  '✨ 全开麦神级现场': '#DD0514',
  '😭 哭到隐形眼镜移位': '#9C73EF',
  '🔥 宇宙蹦迪现场': '#F90092',
  '💫 双向奔赴': '#32B5E1',
  '🎫 圆满解锁': '#10B981'
};

function switchTicketMode(mode) {
  ticketMode = mode === 'journal' ? 'journal' : 'classic';
  document.querySelectorAll('[data-ticket-mode]').forEach(btn => {
    const active = btn.dataset.ticketMode === ticketMode;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-selected', active ? 'true' : 'false');
  });
  const fields = document.getElementById('ticket-journal-fields');
  if (fields) fields.classList.toggle('hidden', ticketMode !== 'journal');
  const saveBtn = document.getElementById('ticket-save-btn');
  if (saveBtn) saveBtn.textContent = ticketMode === 'journal' ? '⬇️ 保存手帐长图 PNG' : '⬇️ 保存纪念票根 PNG';
  const canvas = document.getElementById('souvenir-ticket-canvas');
  if (canvas) canvas.setAttribute('aria-label', ticketMode === 'journal' ? '观演手帐拼贴长图预览' : '经典纪念票根预览');
  renderTicketJournalPhotos();
  renderTicketCanvasPreview();
}

function toggleTicketSticker(button) {
  if (!button) return;
  const label = button.dataset.sticker || '';
  if (!label) return;
  if (journalSelectedStickers.has(label)) journalSelectedStickers.delete(label);
  else journalSelectedStickers.add(label);
  const active = journalSelectedStickers.has(label);
  button.classList.toggle('is-active', active);
  button.setAttribute('aria-pressed', active ? 'true' : 'false');
  renderTicketCanvasPreview();
}

function renderTicketJournalPhotos() {
  const box = document.getElementById('tk-journal-photo-preview');
  if (!box) return;
  if (!journalPhotos.length) {
    box.innerHTML = `<div class="ticket-photo-empty"><strong>📷 现场神图待补</strong><span>上传 1～2 张，长图会自动做胶带拼贴</span></div>`;
    return;
  }
  box.innerHTML = journalPhotos.map((photo, index) => `
    <figure class="ticket-photo-item">
      <img src="${escapeTicketHtml(photo.src)}" alt="现场神图 ${index + 1}">
      <button type="button" class="ticket-photo-remove" onclick="removeTicketJournalPhoto(${index})" aria-label="移除现场神图 ${index + 1}">✕</button>
    </figure>
  `).join('');
}

function prepareTicketJournalPhoto(file) {
  return new Promise(resolve => {
    if (!file || !/^image\//i.test(String(file.type || ''))) return resolve(null);
    const reader = new FileReader();
    reader.onerror = () => resolve(null);
    reader.onload = () => {
      const raw = String(reader.result || '');
      if (!raw) return resolve(null);
      const image = new Image();
      image.onerror = () => resolve(null);
      image.onload = () => {
        const maxSide = 1400;
        const iw = image.naturalWidth || image.width;
        const ih = image.naturalHeight || image.height;
        const scale = Math.min(1, maxSide / Math.max(iw || 1, ih || 1));
        if (scale >= 1) return resolve({ src: raw, img: image });
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(iw * scale));
        canvas.height = Math.max(1, Math.round(ih * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) return resolve({ src: raw, img: image });
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
        let compressed = raw;
        try { compressed = canvas.toDataURL('image/jpeg', 0.86); } catch (e) { compressed = raw; }
        const out = new Image();
        out.onload = () => resolve({ src: compressed, img: out });
        out.onerror = () => resolve({ src: raw, img: image });
        out.src = compressed;
      };
      image.src = raw;
    };
    reader.readAsDataURL(file);
  });
}

async function handleTicketPhotoFiles(input) {
  if (!input) return;
  const files = Array.from(input.files || []).filter(file => /^image\//i.test(String(file.type || '')));
  input.value = '';
  if (!files.length) return;
  const slots = Math.max(0, 2 - journalPhotos.length);
  if (!slots) {
    toastError('最多上传 2 张现场神图，可先移除一张再选');
    return;
  }
  if (files.length > slots) toastError(`最多 2 张，本次仅保留前 ${slots} 张`);
  for (const file of files.slice(0, slots)) {
    const photo = await prepareTicketJournalPhoto(file);
    if (photo) journalPhotos.push(photo);
  }
  renderTicketJournalPhotos();
  renderTicketCanvasPreview();
}

function removeTicketJournalPhoto(index) {
  const i = Number(index);
  if (!Number.isInteger(i) || i < 0 || i >= journalPhotos.length) return;
  journalPhotos.splice(i, 1);
  renderTicketJournalPhotos();
  renderTicketCanvasPreview();
}

// ---- 复古液态银白灰拟物质感（固定配色，不随海报 / 属性变化） ----
const TICKET_SILVER = {
  top: '#F8FAFC',
  mid: '#E2E8F0',
  bottom: '#CBD5E1',
  ink: '#0F172A',
  subInk: 'rgba(15, 23, 42, 0.66)',
  faintInk: 'rgba(15, 23, 42, 0.42)',
  hairline: 'rgba(148, 163, 184, 0.55)',
  perforation: 'rgba(100, 116, 139, 0.45)'
};

function drawRoundRectPath(ctx, x, y, w, h, r) {
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') ctx.roundRect(x, y, w, h, r);
  else ctx.rect(x, y, w, h);
}

function renderTicketCanvasPreview() {
  const canvas = document.getElementById('souvenir-ticket-canvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  try {
    paintSouvenirTicket(canvas, ctx);
  } catch (e) {
    console.warn('票根绘制失败：', e);
  }
  // Safari：容器不可见时绘制的画布可能为空白，等布局完成后再补一次
  if (!canvas.offsetWidth && !canvas.__ticketRetryScheduled) {
    canvas.__ticketRetryScheduled = true;
    requestAnimationFrame(() => {
      canvas.__ticketRetryScheduled = false;
      if (canvas.offsetWidth) { try { paintSouvenirTicket(canvas, ctx); } catch (e) { /* ignore */ } }
    });
  }
}

function paintSouvenirTicket(canvas, ctx) {
  if (ticketMode === 'journal') {
    paintTicketJournal(canvas, ctx);
    return;
  }
  // 逻辑坐标 760×384，实际按 2 倍像素绘制，保证导出 PNG 高清
  const W = 760;
  const H = 384;
  const DPR = 2;
  canvas.width = W * DPR;
  canvas.height = H * DPR;
  if (ctx.setTransform) ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  else if (ctx.scale) ctx.scale(DPR, DPR);

  const showName = document.getElementById('tk-show-name')?.value.trim() || 'ONER「极尽声色」巡回演唱会';
  const showDate = document.getElementById('tk-show-date')?.value || new Date().toISOString().slice(0, 10);
  const seatInfo = document.getElementById('tk-seat-info')?.value.trim() || '内场 · 黄金记忆区';
  const venueText = document.getElementById('tk-venue-info')?.value.trim() || '';

  const start = new Date(String(AppState.anniversary.firstMeetDate || '2018-08-30').replace(/-/g, '/'));
  const showTs = new Date(showDate.replace(/-/g, '/')).getTime();
  const meetDays = isNaN(start) || isNaN(showTs) ? 1 : Math.max(1, Math.floor((showTs - start.getTime()) / 86400000));
  const faceCount = Math.max(1, (typeof getActiveFootprints === 'function' ? getActiveFootprints() : AppState.footprints).length);
  const dateCode = showDate.replace(/-/g, '');
  const serial = `NO. ${dateCode}-ONER`;

  const P = TICKET_SILVER;
  ctx.clearRect(0, 0, W, H);
  ctx.textAlign = 'left';

  // ---------- 票体几何：主券 72% + 副券 28% ----------
  const bodyX = 12, bodyY = 12, bodyW = W - 24, bodyH = H - 24;
  const cutX = bodyX + Math.round(bodyW * 0.72);
  const radius = 22;
  const padX = 24;

  // 底板：145deg 冷银白灰渐变
  const grad = ctx.createLinearGradient(bodyX, bodyY, bodyX + bodyW * 0.86, bodyY + bodyH);
  grad.addColorStop(0, P.top);
  grad.addColorStop(0.52, P.mid);
  grad.addColorStop(1, P.bottom);
  drawRoundRectPath(ctx, bodyX, bodyY, bodyW, bodyH, radius);
  ctx.fillStyle = grad;
  ctx.fill();

  ctx.save();
  drawRoundRectPath(ctx, bodyX, bodyY, bodyW, bodyH, radius);
  ctx.clip();

  // 液态金属高光
  const sheen = ctx.createLinearGradient(0, bodyY, 0, bodyY + bodyH * 0.52);
  sheen.addColorStop(0, 'rgba(255,255,255,0.95)');
  sheen.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = sheen;
  ctx.fillRect(bodyX, bodyY, bodyW, bodyH * 0.52);

  // 拉丝金属细纹
  ctx.strokeStyle = 'rgba(255,255,255,0.24)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 26; i++) {
    const y = bodyY + 10 + i * (bodyH / 26);
    ctx.beginPath();
    ctx.moveTo(bodyX + 8, y);
    ctx.lineTo(bodyX + bodyW - 8, y + 1.5);
    ctx.stroke();
  }

  // 底部内侧压暗，做出纸张厚度
  const shade = ctx.createLinearGradient(0, bodyY + bodyH - 46, 0, bodyY + bodyH);
  shade.addColorStop(0, 'rgba(148,163,184,0)');
  shade.addColorStop(1, 'rgba(100,116,139,0.22)');
  ctx.fillStyle = shade;
  ctx.fillRect(bodyX, bodyY + bodyH - 46, bodyW, 46);

  // 防伪细密点阵（保持低对比）
  ctx.save();
  ctx.globalAlpha = 0.08;
  ctx.fillStyle = '#64748B';
  for (let x = bodyX + 16; x < bodyX + bodyW - 16; x += 9) {
    for (let y = bodyY + 12; y < bodyY + bodyH - 12; y += 9) {
      if ((x + y) % 27 === 0) ctx.fillRect(x, y, 1.2, 1.2);
    }
  }
  ctx.restore();

  // 主券右下角极淡水印（不穿过正文）
  ctx.save();
  ctx.globalAlpha = 0.04;
  ctx.fillStyle = '#0F172A';
  ctx.font = 'bold 58px "PingFang SC","Noto Sans SC","Source Han Sans SC",sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText('ONERLAND', cutX - 32, bodyY + bodyH - 68);
  ctx.restore();

  ctx.restore();

  // 外圈描边：内白边 + 冷灰发丝线
  drawRoundRectPath(ctx, bodyX + 1, bodyY + 1, bodyW - 2, bodyH - 2, radius - 1);
  ctx.strokeStyle = 'rgba(255,255,255,0.92)';
  ctx.lineWidth = 2;
  ctx.stroke();
  drawRoundRectPath(ctx, bodyX + 0.5, bodyY + 0.5, bodyW - 1, bodyH - 1, radius);
  ctx.strokeStyle = P.hairline;
  ctx.lineWidth = 1;
  ctx.stroke();

  // ---------- 主副券交界的半圆物理缺口（单一干净缺口，无多余描边） ----------
  const notchR = 11;
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  [bodyY, bodyY + bodyH].forEach(cy => {
    ctx.beginPath();
    ctx.arc(cutX, cy, notchR, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.restore();

  // 打孔虚线撕裂线（1.5px）
  ctx.save();
  ctx.strokeStyle = 'rgba(100,116,139,0.55)';
  ctx.setLineDash([7, 7]);
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(cutX, bodyY + notchR + 6);
  ctx.lineTo(cutX, bodyY + bodyH - notchR - 6);
  ctx.stroke();
  ctx.restore();

  // ---------- 主券：三段式（顶部眉题 / 中部主视觉居中 / 底部页脚） ----------
  const padMainX = 32, padMainY = 28;
  const mainX = bodyX + padMainX;
  const mainRight = cutX - padMainX;

  // ① 顶部眉题区
  const headerY = bodyY + padMainY + 12;
  ctx.textAlign = 'left';
  ctx.fillStyle = P.faintInk;
  ctx.font = '12.5px "PingFang SC","Noto Sans SC","Source Han Sans SC",sans-serif';
  ctx.fillText('ONERLAND · 个人非商业观演纪念票根', mainX, headerY);
  ctx.textAlign = 'right';
  ctx.font = '11.5px "SFMono-Regular",Menlo,Consolas,monospace';
  ctx.fillText(serial, mainRight, headerY);
  ctx.textAlign = 'left';

  // ② 中部核心视觉区：在眉题与页脚之间垂直居中
  const footerY = bodyY + bodyH - padMainY;
  const regionTop = headerY + 22;
  const regionBottom = footerY - 30;
  // 段落间距：标题下 14px；日期行下 24px + 20px 内边距后接虚线分隔；高光下 12px
  const titleLH = 30 * 1.3;
  const sessionLH = 16 * 1.3;
  const highlightLH = 16 * 1.3;
  const noteLH = 14 * 1.6;
  const blockH = titleLH + 14 + sessionLH + 24 + 20 + highlightLH + 12 + noteLH;
  const blockTop = regionTop + Math.max(0, (regionBottom - regionTop - blockH) / 2);

  const titleBase = blockTop + 30 * 0.82;
  const sessionBase = blockTop + titleLH + 14 + 16 * 0.82;
  const dividerY = blockTop + titleLH + 14 + sessionLH + 24;
  const highlightBase = dividerY + 20 + 16 * 0.82;
  const noteBase = dividerY + 20 + highlightLH + 12 + 14 * 0.9;

  // 演出主标题：30px / 800 / 字距 0.5px
  ctx.fillStyle = P.ink;
  ctx.font = '800 30px "PingFang SC","Noto Sans SC","Source Han Sans SC",sans-serif';
  const titleGap = 0.5;
  const titleText = showName.length > 15 ? `${showName.slice(0, 14)}…` : showName;
  let titleCursor = mainX;
  Array.from(titleText).forEach(ch => {
    ctx.fillText(ch, titleCursor, titleBase);
    titleCursor += ctx.measureText(ch).width + titleGap;
  });

  // 观演日期与位置：16px / 500 / #334155
  ctx.fillStyle = '#334155';
  ctx.font = '500 16px "PingFang SC","Noto Sans SC","Source Han Sans SC",sans-serif';
  ctx.fillText(`观演日期：${showDate}  |  位置：${seatInfo}`, mainX, sessionBase);

  // 极浅虚线分隔（核心信息块 ↔ 纪念寄语块）
  ctx.save();
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.12)';
  ctx.lineWidth = 1;
  ctx.setLineDash([5, 5]);
  ctx.beginPath();
  ctx.moveTo(mainX, dividerY);
  ctx.lineTo(mainRight, dividerY);
  ctx.stroke();
  ctx.restore();

  // 纪念高光：16px 加粗
  ctx.fillStyle = P.ink;
  ctx.font = '800 16px "PingFang SC","Noto Sans SC","Source Han Sans SC",sans-serif';
  ctx.fillText(`✨ 相识第 ${meetDays} 天 · 线下奔赴第 ${faceCount} 面`, mainX, highlightBase);

  // 观演寄语：14px / 行高 1.6
  ctx.fillStyle = 'rgba(15,23,42,0.5)';
  ctx.font = '14px "PingFang SC","Noto Sans SC","Source Han Sans SC",sans-serif';
  ctx.fillText('观演寄语：愿每一次奔赴，都被认真记住。', mainX, noteBase);

  // ③ 底部页脚区
  ctx.fillStyle = P.faintInk;
  ctx.font = '11px "PingFang SC","Noto Sans SC","Source Han Sans SC",sans-serif';
  ctx.fillText('非商业粉丝个人纪念生成 · 仅供个人留念严禁售卖', mainX, footerY);

  if (venueText) {
    ctx.textAlign = 'right';
    ctx.font = '11px "PingFang SC","Noto Sans SC","Source Han Sans SC",sans-serif';
    ctx.fillText(`场馆：${venueText.slice(0, 18)}`, mainRight, footerY);
    ctx.textAlign = 'left';
  }

  // ---------- 副券存根：垂直居中三段式，零重叠 ----------
  const stubCenter = cutX + (bodyX + bodyW - cutX) / 2;
  ctx.textAlign = 'center';

  // ① 副券存根
  ctx.fillStyle = P.subInk;
  ctx.font = 'bold 13.5px "PingFang SC","Noto Sans SC","Source Han Sans SC",sans-serif';
  ctx.fillText('副券存根', stubCenter, bodyY + 48);

  // ② 日期简码
  ctx.fillStyle = P.ink;
  ctx.font = 'bold 22px "SFMono-Regular",Menlo,Consolas,monospace';
  ctx.fillText(dateCode.slice(2), stubCenter, bodyY + 128);

  // ③ 留念印章
  const stampY = bodyY + 210;
  ctx.save();
  ctx.strokeStyle = 'rgba(15,23,42,0.42)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(stubCenter, stampY, 30, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(stubCenter, stampY, 24, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = 'rgba(15,23,42,0.55)';
  ctx.font = 'bold 14px "PingFang SC","Noto Sans SC","Source Han Sans SC",sans-serif';
  ctx.fillText('留念', stubCenter, stampY + 1);
  ctx.font = '8.5px "PingFang SC","Noto Sans SC","Source Han Sans SC",sans-serif';
  ctx.fillText('MEMORY', stubCenter, stampY + 15);
  ctx.restore();

  // ④ 底部条形码
  const barTop = bodyY + bodyH - 70;
  const barW = 120;
  const barX = stubCenter - barW / 2;
  ctx.fillStyle = P.ink;
  let seed = dateCode.split('').reduce((a, c) => a + Number(c), 0) || 7;
  let cursor = barX;
  while (cursor < barX + barW) {
    seed = (seed * 9301 + 49297) % 233280;
    const w = 1 + (seed % 3);
    ctx.fillRect(cursor, barTop, w, 26);
    cursor += w + 1 + (seed % 2);
  }
  ctx.font = '9px "SFMono-Regular",Menlo,Consolas,monospace';
  ctx.fillStyle = P.faintInk;
  ctx.fillText(dateCode, stubCenter, barTop + 38);
  ctx.textAlign = 'left';
}

function ticketHexToRgba(hex, alpha) {
  const raw = String(hex || '').replace('#', '');
  const full = raw.length === 3 ? raw.split('').map(ch => ch + ch).join('') : raw;
  const value = parseInt(full, 16);
  if (!Number.isFinite(value) || full.length !== 6) return `rgba(100,116,139,${alpha})`;
  return `rgba(${(value >> 16) & 255},${(value >> 8) & 255},${value & 255},${alpha})`;
}

function wrapJournalText(ctx, text, maxWidth, maxLines) {
  const chars = Array.from(String(text || '').replace(/\s+/g, ' ').trim());
  const lines = [];
  let index = 0;
  while (index < chars.length && lines.length < maxLines) {
    let line = '';
    while (index < chars.length) {
      const next = line + chars[index];
      if (line && ctx.measureText(next).width > maxWidth) break;
      line = next;
      index += 1;
    }
    lines.push(line);
  }
  if (index < chars.length && lines.length) {
    let last = lines[lines.length - 1];
    while (last && ctx.measureText(`${last}…`).width > maxWidth) last = last.slice(0, -1);
    lines[lines.length - 1] = `${last}…`;
  }
  return lines;
}

function drawJournalImageCover(ctx, image, x, y, w, h) {
  const iw = image.naturalWidth || image.width;
  const ih = image.naturalHeight || image.height;
  if (!iw || !ih) return;
  const scale = Math.max(w / iw, h / ih);
  const sw = w / scale;
  const sh = h / scale;
  const sx = (iw - sw) / 2;
  const sy = (ih - sh) / 2;
  ctx.drawImage(image, sx, sy, sw, sh, x, y, w, h);
}

function drawJournalBarcode(ctx, text, x, y, w, h) {
  let seed = String(text || 'ONERLAND').split('').reduce((sum, ch) => sum + ch.charCodeAt(0), 0) || 7;
  let cursor = x;
  ctx.save();
  ctx.fillStyle = 'rgba(15,23,42,0.78)';
  while (cursor < x + w) {
    seed = (seed * 9301 + 49297) % 233280;
    const barW = 1 + (seed % 3);
    ctx.fillRect(cursor, y, barW, h);
    cursor += barW + 1 + (seed % 2);
  }
  ctx.restore();
}

function drawJournalPhotoCard(ctx, photo, x, y, w, h, index) {
  ctx.save();
  ctx.shadowColor = 'rgba(15,23,42,0.16)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 8;
  drawRoundRectPath(ctx, x, y, w, h, 22);
  ctx.fillStyle = 'rgba(255,255,255,0.94)';
  ctx.fill();
  ctx.restore();

  const innerX = x + 9;
  const innerY = y + 9;
  const innerW = w - 18;
  const innerH = h - 18;
  ctx.save();
  drawRoundRectPath(ctx, innerX, innerY, innerW, innerH, 17);
  ctx.clip();
  if (photo && photo.img) {
    drawJournalImageCover(ctx, photo.img, innerX, innerY, innerW, innerH);
  } else {
    const empty = ctx.createLinearGradient(innerX, innerY, innerX + innerW, innerY + innerH);
    empty.addColorStop(0, '#f8fafc');
    empty.addColorStop(1, '#e5ebf3');
    ctx.fillStyle = empty;
    ctx.fillRect(innerX, innerY, innerW, innerH);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '34px "PingFang SC","Microsoft YaHei",sans-serif';
    ctx.fillText('📷', innerX + innerW / 2, innerY + innerH / 2 - 14);
    ctx.fillStyle = 'rgba(100,116,139,0.62)';
    ctx.font = '700 12px "PingFang SC","Microsoft YaHei",sans-serif';
    ctx.fillText(`现场神图 0${index + 1} 待补`, innerX + innerW / 2, innerY + innerH / 2 + 24);
  }
  ctx.restore();

  ctx.save();
  drawRoundRectPath(ctx, x, y, w, h, 22);
  ctx.strokeStyle = 'rgba(255,255,255,0.98)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();

  ctx.save();
  ctx.fillStyle = 'rgba(255,255,255,0.58)';
  ctx.strokeStyle = 'rgba(148,163,184,0.22)';
  ctx.lineWidth = 1;
  [[x + 26, y + 5, -0.18], [x + w - 26, y + 5, 0.18]].forEach(([cx, cy, rot]) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    ctx.fillRect(-34, -8, 68, 19);
    ctx.strokeRect(-34, -8, 68, 19);
    ctx.restore();
  });
  ctx.restore();
}

function drawJournalStickerChips(ctx, labels, x, y, maxWidth) {
  const items = Array.isArray(labels) ? labels : [];
  if (!items.length) {
    ctx.save();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(100,116,139,0.55)';
    ctx.font = '700 12px "PingFang SC","Microsoft YaHei",sans-serif';
    ctx.fillText('尚未选择情绪印章 · 可在上方点选', x, y + 16);
    ctx.restore();
    return y + 34;
  }
  ctx.save();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = '800 13px "PingFang SC","Microsoft YaHei",sans-serif';
  let cx = x;
  let cy = y;
  const chipH = 34;
  items.forEach(label => {
    const textW = ctx.measureText(label).width;
    const chipW = Math.min(maxWidth, textW + 40);
    if (cx > x && cx + chipW > x + maxWidth) {
      cx = x;
      cy += chipH + 8;
    }
    const color = TICKET_STICKER_COLORS[label] || '#64748B';
    drawRoundRectPath(ctx, cx, cy, chipW, chipH, chipH / 2);
    ctx.fillStyle = ticketHexToRgba(color, 0.12);
    ctx.fill();
    ctx.strokeStyle = ticketHexToRgba(color, 0.55);
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx + 14, cy + chipH / 2, 4, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.fillStyle = '#334155';
    ctx.fillText(label, cx + 24, cy + chipH / 2 + 0.5, chipW - 30);
    cx += chipW + 8;
  });
  ctx.restore();
  return cy + chipH;
}

function paintTicketJournal(canvas, ctx) {
  const W = 760;
  const H = 1180;
  const DPR = 2;
  canvas.width = W * DPR;
  canvas.height = H * DPR;
  if (ctx.setTransform) ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  else if (ctx.scale) ctx.scale(DPR, DPR);

  const showName = document.getElementById('tk-show-name')?.value.trim() || 'ONER「极尽声色」巡回演唱会';
  const showDate = document.getElementById('tk-show-date')?.value || new Date().toISOString().slice(0, 10);
  const seatInfo = document.getElementById('tk-seat-info')?.value.trim() || '内场 · 黄金记忆区';
  const venueText = document.getElementById('tk-venue-info')?.value.trim() || '场馆待补';
  const mood = document.getElementById('tk-journal-mood')?.value.trim() || '灯亮起的那一秒，终于和耳机里的人站在同一片星海里。';
  const dateCode = String(showDate).replace(/-/g, '');
  const dateLabel = String(showDate).replace(/-/g, '.') || '日期待补';
  const photos = journalPhotos.slice(0, 2);
  const stickers = Array.from(journalSelectedStickers).slice(0, 5);

  ctx.clearRect(0, 0, W, H);
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#f8fafc');
  bg.addColorStop(0.55, '#e6edf5');
  bg.addColorStop(1, '#cbd5e1');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  const glow = ctx.createRadialGradient(118, 22, 0, 118, 22, 520);
  glow.addColorStop(0, 'rgba(255,255,255,0.95)');
  glow.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, 580);

  const px = 20, py = 20, pw = W - 40, ph = H - 40;
  ctx.save();
  ctx.shadowColor = 'rgba(15,23,42,0.2)';
  ctx.shadowBlur = 28;
  ctx.shadowOffsetY = 12;
  drawRoundRectPath(ctx, px, py, pw, ph, 30);
  ctx.fillStyle = '#f8fafc';
  ctx.fill();
  ctx.restore();

  ctx.save();
  drawRoundRectPath(ctx, px, py, pw, ph, 30);
  ctx.clip();
  const paper = ctx.createLinearGradient(px, py, px + pw, py + ph);
  paper.addColorStop(0, '#ffffff');
  paper.addColorStop(0.42, '#eef3f8');
  paper.addColorStop(1, '#d9e2ec');
  ctx.fillStyle = paper;
  ctx.fillRect(px, py, pw, ph);
  const sheen = ctx.createLinearGradient(px, py, px, py + 340);
  sheen.addColorStop(0, 'rgba(255,255,255,0.96)');
  sheen.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = sheen;
  ctx.fillRect(px, py, pw, 340);
  ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 30; i++) {
    const y = py + 16 + i * 7.2;
    ctx.beginPath();
    ctx.moveTo(px + 8, y);
    ctx.lineTo(px + pw - 8, y + 1.2);
    ctx.stroke();
  }
  ctx.globalAlpha = 0.06;
  ctx.fillStyle = '#64748B';
  for (let gx = px + 12; gx < px + pw - 12; gx += 11) {
    for (let gy = py + 12; gy < py + ph - 12; gy += 11) {
      if ((gx + gy) % 29 === 0) ctx.fillRect(gx, gy, 1.1, 1.1);
    }
  }
  ctx.globalAlpha = 1;
  ctx.restore();

  ctx.save();
  drawRoundRectPath(ctx, px + 1, py + 1, pw - 2, ph - 2, 29);
  ctx.strokeStyle = 'rgba(255,255,255,0.92)';
  ctx.lineWidth = 2;
  ctx.stroke();
  drawRoundRectPath(ctx, px + 0.5, py + 0.5, pw - 1, ph - 1, 30);
  ctx.strokeStyle = 'rgba(148,163,184,0.34)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();

  const left = 56;
  const contentW = 648;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = 'rgba(15,23,42,0.42)';
  ctx.font = '700 12px "SFMono-Regular",Menlo,Consolas,monospace';
  ctx.fillText('ONERLAND · LIVE JOURNAL / 观演手帐', left, 62);

  ctx.fillStyle = '#0f172a';
  ctx.font = '900 34px "PingFang SC","Noto Sans SC","Source Han Sans SC",sans-serif';
  const titleLines = wrapJournalText(ctx, showName, contentW, 2);
  titleLines.forEach((line, index) => ctx.fillText(line, left, 96 + index * 44));
  const titleBottom = 96 + titleLines.length * 44;

  const capsuleY = titleBottom + 10;
  const capsuleText = `${dateLabel} · 观演纪念`;
  ctx.font = '800 15px "PingFang SC","Microsoft YaHei",sans-serif';
  const capsuleW = Math.min(470, ctx.measureText(capsuleText).width + 36);
  drawRoundRectPath(ctx, left, capsuleY, capsuleW, 36, 18);
  ctx.fillStyle = 'rgba(255,255,255,0.82)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(148,163,184,0.45)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = '#334155';
  ctx.textBaseline = 'middle';
  ctx.fillText(capsuleText, left + 18, capsuleY + 18);
  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(15,23,42,0.4)';
  ctx.font = '600 10px "SFMono-Regular",Menlo,Consolas,monospace';
  ctx.fillText(`NO. ${dateCode}-JOURNAL`, left + contentW, capsuleY + 18);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  const photoY = Math.max(232, titleBottom + 86);
  const photoH = 330;
  if (!photos.length) {
    drawRoundRectPath(ctx, left, photoY, contentW, photoH, 22);
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.fill();
    ctx.setLineDash([9, 8]);
    ctx.strokeStyle = 'rgba(148,163,184,0.62)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(100,116,139,0.7)';
    ctx.font = '36px "PingFang SC","Microsoft YaHei",sans-serif';
    ctx.fillText('📷', left + contentW / 2, photoY + photoH / 2 - 30);
    ctx.font = '800 15px "PingFang SC","Microsoft YaHei",sans-serif';
    ctx.fillText('现场神图待补', left + contentW / 2, photoY + photoH / 2 + 24);
    ctx.font = '600 11px "PingFang SC","Microsoft YaHei",sans-serif';
    ctx.fillStyle = 'rgba(100,116,139,0.55)';
    ctx.fillText('上传 1～2 张照片后，这里会自动生成胶带拼贴', left + contentW / 2, photoY + photoH / 2 + 50);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
  } else if (photos.length === 1) {
    drawJournalPhotoCard(ctx, photos[0], left, photoY, contentW, photoH, 0);
  } else {
    const gap = 16;
    const cardW = (contentW - gap) / 2;
    drawJournalPhotoCard(ctx, photos[0], left, photoY, cardW, photoH, 0);
    drawJournalPhotoCard(ctx, photos[1], left + cardW + gap, photoY, cardW, photoH, 1);
  }

  const stickerY = photoY + photoH + 26;
  ctx.fillStyle = 'rgba(15,23,42,0.38)';
  ctx.font = '700 10px "SFMono-Regular",Menlo,Consolas,monospace';
  ctx.fillText('MOOD STAMPS / 情绪印章', left, stickerY);
  const stickerEnd = drawJournalStickerChips(ctx, stickers, left, stickerY + 12, contentW);

  const ticketY = Math.min(760, Math.max(718, stickerEnd + 20));
  const tx = 44;
  const tw = 672;
  const th = 336;
  ctx.save();
  ctx.shadowColor = 'rgba(15,23,42,0.18)';
  ctx.shadowBlur = 20;
  ctx.shadowOffsetY = 9;
  drawRoundRectPath(ctx, tx, ticketY, tw, th, 22);
  ctx.fillStyle = '#edf2f7';
  ctx.fill();
  ctx.restore();

  ctx.save();
  drawRoundRectPath(ctx, tx, ticketY, tw, th, 22);
  ctx.clip();
  const stubBg = ctx.createLinearGradient(tx, ticketY, tx + tw, ticketY + th);
  stubBg.addColorStop(0, '#fbfdff');
  stubBg.addColorStop(0.55, '#e7edf4');
  stubBg.addColorStop(1, '#d2dce7');
  ctx.fillStyle = stubBg;
  ctx.fillRect(tx, ticketY, tw, th);
  ctx.strokeStyle = 'rgba(255,255,255,0.26)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 17; i++) {
    const y = ticketY + 10 + i * 19;
    ctx.beginPath();
    ctx.moveTo(tx + 6, y);
    ctx.lineTo(tx + tw - 6, y + 1);
    ctx.stroke();
  }
  ctx.restore();

  ctx.save();
  drawRoundRectPath(ctx, tx, ticketY, tw, th, 22);
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = 2;
  ctx.stroke();
  drawRoundRectPath(ctx, tx + 0.5, ticketY + 0.5, tw - 1, th - 1, 22);
  ctx.strokeStyle = 'rgba(148,163,184,0.5)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();

  const cutX = tx + 176;
  ctx.save();
  ctx.strokeStyle = 'rgba(100,116,139,0.52)';
  ctx.setLineDash([7, 7]);
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(cutX, ticketY + 14);
  ctx.lineTo(cutX, ticketY + th - 14);
  ctx.stroke();
  ctx.restore();

  const stubCx = tx + 88;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = 'rgba(15,23,42,0.44)';
  ctx.font = '700 9px "SFMono-Regular",Menlo,Consolas,monospace';
  ctx.fillText('ONERLAND', stubCx, ticketY + 34);
  ctx.fillStyle = '#0f172a';
  ctx.font = '900 17px "PingFang SC","Microsoft YaHei",sans-serif';
  ctx.fillText('ADMIT ONE', stubCx, ticketY + 62);
  ctx.fillStyle = 'rgba(15,23,42,0.58)';
  ctx.font = '700 10px "SFMono-Regular",Menlo,Consolas,monospace';
  ctx.fillText('观演存根 / STUB', stubCx, ticketY + 82);
  ctx.fillStyle = '#0f172a';
  ctx.font = '800 24px "SFMono-Regular",Menlo,Consolas,monospace';
  ctx.fillText(dateCode.slice(2), stubCx, ticketY + 124);
  drawJournalBarcode(ctx, dateCode, tx + 24, ticketY + 238, 128, 30);
  ctx.fillStyle = 'rgba(15,23,42,0.42)';
  ctx.font = '600 8.5px "SFMono-Regular",Menlo,Consolas,monospace';
  ctx.fillText(`NO. ${dateCode}-ONER`, stubCx, ticketY + 288);

  const rx = cutX + 30;
  const rightW = tx + tw - rx - 26;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = 'rgba(15,23,42,0.42)';
  ctx.font = '700 9.5px "SFMono-Regular",Menlo,Consolas,monospace';
  ctx.fillText('VENUE / 场馆存根', rx, ticketY + 34);
  ctx.fillStyle = '#0f172a';
  ctx.font = '900 20px "PingFang SC","Microsoft YaHei",sans-serif';
  ctx.fillText(wrapJournalText(ctx, venueText, rightW, 1)[0] || '场馆待补', rx, ticketY + 62);
  ctx.fillStyle = '#475569';
  ctx.font = '700 12.5px "PingFang SC","Microsoft YaHei",sans-serif';
  ctx.fillText(`座位 / 位置：${seatInfo}`.slice(0, 42), rx, ticketY + 86);

  ctx.save();
  ctx.strokeStyle = 'rgba(15,23,42,0.13)';
  ctx.setLineDash([5, 5]);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(rx, ticketY + 104);
  ctx.lineTo(rx + rightW, ticketY + 104);
  ctx.stroke();
  ctx.restore();

  ctx.fillStyle = 'rgba(15,23,42,0.42)';
  ctx.font = '700 9.5px "SFMono-Regular",Menlo,Consolas,monospace';
  ctx.fillText('HANDWRITTEN NOTE / 观演手帐', rx, ticketY + 126);
  ctx.fillStyle = '#334155';
  ctx.font = '700 18px "Kaiti SC","STKaiti","KaiTi","PingFang SC",sans-serif';
  const moodLines = wrapJournalText(ctx, mood, rightW, 3);
  moodLines.forEach((line, index) => ctx.fillText(line, rx, ticketY + 158 + index * 29));

  ctx.fillStyle = 'rgba(15,23,42,0.32)';
  ctx.font = '600 9px "PingFang SC","Microsoft YaHei",sans-serif';
  ctx.fillText('非商业粉丝个人观演手帐 · 仅供留念严禁售卖', rx, ticketY + th - 16);

  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(15,23,42,0.34)';
  ctx.font = '700 10.5px "PingFang SC","Microsoft YaHei",sans-serif';
  ctx.fillText('把这一晚，贴进永远 · ONERLAND LIVE JOURNAL', W / 2, H - 30);
  ctx.textAlign = 'left';
}

function ticketCanvasDataUrl() {
  const canvas = document.getElementById('souvenir-ticket-canvas');
  if (!canvas) return '';
  if (!canvas.width || !canvas.height) {
    try { renderTicketCanvasPreview(); } catch (e) { /* ignore */ }
  }
  try {
    return canvas.toDataURL('image/png');
  } catch (e) {
    // Safari：画布偶发被判定为不安全时，重绘一次再导出
    try {
      paintSouvenirTicket(canvas, canvas.getContext('2d'));
      return canvas.toDataURL('image/png');
    } catch (e2) {
      return '';
    }
  }
}

function dataUrlToFile(dataUrl, fileName) {
  try {
    const parts = String(dataUrl).split(',');
    const mime = (parts[0].match(/:(.*?);/) || [])[1] || 'image/png';
    const bin = atob(parts[1] || '');
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new File([bytes], fileName, { type: mime });
  } catch (e) { return null; }
}

function closeTicketSaveModal() {
  const el = document.getElementById('ticket-save-modal');
  if (!el) return;
  el.classList.add('is-hiding');
  setTimeout(() => el.remove(), 200);
}

function openTicketSaveModal(dataUrl) {
  document.getElementById('ticket-save-modal')?.remove();
  const isJournal = ticketMode === 'journal';
  window.__ticketSaveMode = isJournal ? 'journal' : 'classic';
  const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const canShareFiles = typeof navigator.canShare === 'function' && typeof File === 'function';
  const modal = document.createElement('div');
  modal.id = 'ticket-save-modal';
  modal.className = 'ticket-save-overlay';
  modal.innerHTML = `
    <div class="ticket-save-card" role="dialog" aria-modal="true" aria-label="${isJournal ? '观演手帐长图已生成' : '纪念票根已生成'}">
      <button type="button" class="ticket-save-close" aria-label="关闭" onclick="closeTicketSaveModal()">✕</button>
      <div class="ticket-save-title">${isJournal ? '📖 观演手帐长图已生成' : '🎟️ 专属纪念票根已生成'}</div>
      <div class="ticket-save-imgbox">
        <img src="${dataUrl}" alt="${isJournal ? 'ONERLAND 观演手帐长图' : 'ONERLAND 纪念票根'}" style="width:100%;border-radius:14px;-webkit-touch-callout:default;display:block" />
      </div>
      ${isIOS
        ? `<p class="ticket-save-hint">📱 Safari 存图提示：长按上方${isJournal ? '手帐长图' : '票根图片'}，点击「存储到“照片”」即可高清保存至手机相册</p>`
        : `<p class="ticket-save-hint">💻 若未自动下载，可在图片上右键「将图像存储为…」，或直接拖拽到桌面保存</p>`}
      <div class="ticket-save-actions">
        ${canShareFiles ? `<button type="button" class="ticket-save-share" onclick="shareTicketImage()">📤 唤起系统分享 / 存相册</button>` : ''}
        <button type="button" class="ticket-save-done" onclick="closeTicketSaveModal()">完成</button>
      </div>
    </div>
  `;
  modal.addEventListener('click', ev => { if (ev.target === modal) closeTicketSaveModal(); });
  document.body.appendChild(modal);
  window.__ticketSaveDataUrl = dataUrl;
}

async function shareTicketImage() {
  const dataUrl = window.__ticketSaveDataUrl;
  if (!dataUrl) return;
  const isJournal = window.__ticketSaveMode === 'journal';
  const fileName = `ONERLAND-${isJournal ? '观演手帐' : '纪念票根'}-${Date.now()}.png`;
  const file = dataUrlToFile(dataUrl, fileName);
  if (!file || typeof navigator.share !== 'function') {
    return toastError('当前浏览器不支持直接分享，请长按图片保存');
  }
  try {
    if (typeof navigator.canShare === 'function' && !navigator.canShare({ files: [file] })) {
      return toastError('当前浏览器不支持分享图片，请长按图片保存');
    }
    await navigator.share({ files: [file], title: isJournal ? 'ONERLAND 观演手帐' : 'ONERLAND 纪念票根' });
  } catch (e) {
    if (e && e.name === 'AbortError') return;
    toastError('分享未完成，可长按图片保存');
  }
}

function downloadSouvenirTicket() {
  const canvas = document.getElementById('souvenir-ticket-canvas');
  if (!canvas) return;
  const dataUrl = ticketCanvasDataUrl();
  if (!dataUrl) {
    toastError('生成失败，请刷新页面后重试');
    return;
  }
  // 1) 常规浏览器：尝试 <a download>（Safari 可能忽略 download 属性，故必须保留弹窗兜底）
  const isJournal = ticketMode === 'journal';
  try {
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `ONERLAND-${isJournal ? '观演手帐' : '纪念票根'}-${Date.now()}.png`;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
  } catch (e) { /* Safari 不支持时静默失败 */ }
  // 2) 所有环境都弹出存图弹窗（长按存图 / 右键存储 / 系统分享）
  openTicketSaveModal(dataUrl);
}

window.renderTicketCanvasPreview = renderTicketCanvasPreview;
window.downloadSouvenirTicket = downloadSouvenirTicket;
window.openTicketSaveModal = openTicketSaveModal;
window.closeTicketSaveModal = closeTicketSaveModal;
window.shareTicketImage = shareTicketImage;
window.switchTicketMode = switchTicketMode;
window.toggleTicketSticker = toggleTicketSticker;
window.handleTicketPhotoFiles = handleTicketPhotoFiles;
window.removeTicketJournalPhoto = removeTicketJournalPhoto;
