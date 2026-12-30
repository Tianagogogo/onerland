function normalizeSeriesKey(rawTitle = '', savedTheme = '') {
  // theme 可能来自手工维护的数据（数字/对象等），统一转字符串，避免 .trim 抛错中断整页渲染。
  const rawBase = String(savedTheme || rawTitle || '').trim();
  const base = typeof fixShowTitleTypos === 'function' ? fixShowTitleTypos(rawBase) : rawBase;
  if (!base) return '';
  // 「极尽声色」巡演：只写系列名 / 写错字（极致声色 / 极至声色）的写法，统一归入标准巡演专题
  const jijin = jijinSeriesAlias(base);
  if (jijin) return jijin;
  if (/^chill\s*party/i.test(base)) return 'ChillParty 系列';
  const quoteSeries = base.match(/^([「《][^」》]+[」》]\s*(?:巡回演唱会|演唱会|巡演|音乐节|嘉年华|见面会|派对)?)/);
  if (quoteSeries) return quoteSeries[1].trim();
  const alphaPrefix = base.match(/^([A-Za-z]{3,20})(?:plus|\+|\s|·|-|_|$)/i);
  if (alphaPrefix) return `${alphaPrefix[1]} 系列`;
  // 合集式专题（如「无限未来·FutureX 2023春夏季全国巡演」）的 theme 往往不带“xx站”后缀，
  // 旧逻辑只认结尾带“站”的标题，导致整组合集在聚合页被漏掉；这里改为按首个分隔符取系列主体。
  const collectionHead = base.match(/^([^·\-—|]{2,16}?)\s*[·\-—|]\s*\S/);
  if (collectionHead) return collectionHead[1].trim();
  const dashMatch = base.match(/^([^·\-—|]+?)\s*[·\-—|]\s*.+站$/);
  if (dashMatch && dashMatch[1].trim().length >= 2) return dashMatch[1].trim();
  return '';
}

// 「极尽声色」巡演专题别名：错别字（极致声色 / 极至声色 / 极尽生色）与只写系列名的站次
// 全部归入同一巡演专题，避免北京站被拆成独立专题页。
const JIJIN_TOUR_SERIES_LABEL = '「极尽声色」巡回演唱会';
function jijinSeriesAlias(...values) {
  const text = values.filter(Boolean).join(' ').normalize('NFKC');
  return /极尽声色|极致声色|极至声色|极尽生色/i.test(text) ? JIJIN_TOUR_SERIES_LABEL : '';
}

// 「镜像环游记」系列别名：英文副标题与 OCR 常见错字统一归入同一专题。
const MIRROR_TOUR_SERIES_LABEL = '镜像环游记 (ONER CIRCUS SHOW)';
function mirrorTourSeriesAlias(...values) {
  const text = values.filter(Boolean).join(' ').normalize('NFKC');
  return /镜像环游记|镜象环游记|镜像寻游记|镜像导游记|oner\s*circus\s*show/i.test(text)
    ? MIRROR_TOUR_SERIES_LABEL
    : '';
}

// 专题归并键：忽略大小写、全半角、空白、+、连接符与书名号的写法差异，
// 让「CHILL PARTY PLUS+」「CHILL PARTY PLUS」这类同一系列的不同写法能被聚合到一起。
function canonicalSeriesKey(rawKey = '') {
  let text = String(rawKey || '');
  if (typeof text.normalize === 'function') text = text.normalize('NFKC');
  // 「极尽声色」及其错字写法统一收敛到同一归并键，保证聚合页只出现一个专题
  if (jijinSeriesAlias(text)) return '极尽声色巡回演唱会';
  if (mirrorTourSeriesAlias(text)) return '镜像环游记';
  return text.toLowerCase()
    .replace(/[\s+＋·\-—_|/\\]/g, '')
    .replace(/[「」《》]/g, '')
    .replace(/系列$/, '')
    .trim();
}

// 演出记录里用于推导专题的原始文本：往日档案看标题，近期场次看城市/标题。
function getShowSeriesLabel(item, isArchive) {
  return String((isArchive ? item.title : (item.city || item.title)) || '').trim();
}

// 统一入口：任意一条演出记录都能返回所属专题（合集）的归并键。
// theme 优先，theme 解析不出来时回退标题，避免单场/合集内演出在聚合页丢失。
function resolveShowSeriesKey(item, isArchive) {
  if (!item) return '';
  const label = getShowSeriesLabel(item, isArchive);
  const theme = String(item.theme || '').trim();
  const mirrorAlias = mirrorTourSeriesAlias(label, theme, item.title, item.city, item.series_name);
  if (mirrorAlias) return mirrorAlias;
  return normalizeSeriesKey(label, theme) ||
    normalizeSeriesKey(label, '') ||
    String(item.seriesKey || '').trim() ||
    normalizeSeriesKey('', theme) ||
    String(theme || '').trim();
}

function tourReschedulePillHtml(item) {
  const text = String(item && item.rescheduleHistoryText || '').replace(/[<>]/g, '').trim();
  if (!text) return '';
  return `<div class="tour-reschedule-row"><span class="tour-reschedule-pill" title="${text}">${text}</span></div>`;
}

// 🔄 已改期：原定日期说明行（紧凑浅灰微字，不撑高卡片网格）
function tourRescheduleOriginHtml(item) {
  if (typeof getShowRescheduleNote !== 'function') return '';
  const note = getShowRescheduleNote(item);
  if (!note) return '';
  const text = /^原定/.test(note) ? note : `原定 ${note}`;
  const safe = text.replace(/"/g, '&quot;');
  return `<div class="tour-reschedule-origin"><span class="tour-reschedule-origin-pill" title="${safe}">🕒 ${safe}</span></div>`;
}


function tourPosterHistoryButtonHtml(item, title, extraClass) {
  const versions = (Array.isArray(item && item.posterVersions) ? item.posterVersions : [])
    .filter(v => v && v.url)
    .map(v => ({ url: v.url, date: v.date || '', label: v.label || '' }));
  if (versions.length < 2) return '';
  const safeTitle = String(title || '').replace(/"/g, '&quot;').replace(/[<>]/g, '');
  const payload = encodeURIComponent(JSON.stringify(versions));
  const cls = extraClass || 'tour-action-btn tour-action-btn--mini';
  return `<button type="button" class="${cls}" data-poster-history="${payload}" data-poster-history-title="${safeTitle}" onclick="event.stopPropagation(); openTourPosterHistory(this)">🖼️ 历次海报 (${versions.length})</button>`;
}

function openTourPosterHistory(btn) {
  try {
    const raw = btn && btn.dataset ? btn.dataset.posterHistory : '';
    const versions = JSON.parse(decodeURIComponent(raw || ''));
    const urls = (Array.isArray(versions) ? versions : []).map(v => v && v.url).filter(Boolean);
    if (!urls.length) return;
    const title = String(btn.dataset.posterHistoryTitle || '该场演出').trim();
    if (typeof openLightboxGallery === 'function') openLightboxGallery(urls, 0, `${title} · 历次海报`);
  } catch (e) {
    if (typeof showToast === 'function') showToast('历次海报数据异常，请刷新后重试');
  }
}
window.openTourPosterHistory = openTourPosterHistory;

function listAllShowRecords() {
  if (typeof getMergedShowRecords === 'function') return getMergedShowRecords();
  const records = [];
  const visibleTickets = typeof filterVisibleShowRecords === 'function' ? filterVisibleShowRecords(AppState.cloudTickets) : (AppState.cloudTickets || []);
  const visibleArchives = typeof filterVisibleShowRecords === 'function' ? filterVisibleShowRecords(AppState.cloudArchives) : (AppState.cloudArchives || []);
  visibleTickets.forEach(item => records.push({ item, isArchive: false }));
  visibleArchives.forEach(item => records.push({ item, isArchive: true }));
  return records;
}

function isFestivalShow(item) {
  if (!item) return false;
  if (typeof getShowCategoryKey === 'function') return getShowCategoryKey(item) === 'festival';
  if (item.subType === 'festival' || item.type === 'festival' || item.category === 'festival') return true;
  const label = `${item.city || ''} ${item.title || ''} ${item.theme || ''}`;
  return /音乐节|嘉年华|music\s*fest/i.test(label);
}

// 统一取分类键：巡演 / 音乐节 / 周年派对 / 见面会 / 演唱会 / 其他
function resolveShowCategoryKey(item) {
  if (typeof getShowCategoryKey === 'function') return getShowCategoryKey(item);
  return isFestivalShow(item) ? 'festival' : 'tour';
}

function isSameSeries(item, isArchive, seriesKey) {
  const target = canonicalSeriesKey(seriesKey);
  if (!target) return false;
  return canonicalSeriesKey(resolveShowSeriesKey(item, isArchive)) === target;
}

function countSeriesShows(seriesKey) {
  if (!canonicalSeriesKey(seriesKey)) return 0;
  return listAllShowRecords()
    .filter(({ item, isArchive }) => isSameSeries(item, isArchive, seriesKey))
    .length;
}

// 演出日期时间排序键：优先使用档案里记录的精确开场时间，缺失时按当天 00:00 处理。
function getShowSortTimestamp(showDate, showTime) {
  const dateText = String(showDate || '').trim();
  if (!dateText) return NaN;
  if (showTime && !/\d{1,2}:\d{2}/.test(dateText)) {
    const withTime = parseLocalTime(`${dateText.slice(0, 10)} ${showTime}`);
    if (!isNaN(withTime)) return withTime;
  }
  return parseLocalTime(dateText);
}

// 统一的时间线排序：演出日期时间正序，同日多场按具体开场时间、再按记录 ID 次序。
function compareShowChronology(a, b) {
  const aTs = getShowSortTimestamp(a.showDate || a.date, a.showTime || a.time);
  const bTs = getShowSortTimestamp(b.showDate || b.date, b.showTime || b.time);
  const aValid = !isNaN(aTs);
  const bValid = !isNaN(bTs);
  if (aValid !== bValid) return aValid ? -1 : 1;
  if (aValid && bValid && aTs !== bTs) return aTs - bTs;
  const aId = Number(a.cloudId);
  const bId = Number(b.cloudId);
  if (Number.isFinite(aId) && Number.isFinite(bId) && aId !== bId) return aId - bId;
  return String(a.showDate || a.date || '').localeCompare(String(b.showDate || b.date || ''));
}


// ================= 全局标签切换 =================
// 高频来回切换时合并重复的全量渲染：页签内的增删改/同步都会自行 render，
// 这里只挡住 1.2s 内的重复进入，避免连续重建大量 DOM 与图片解码造成卡顿。
const tabRenderAt = {};
const TAB_RENDER_COALESCE_MS = 1200;
function shouldRenderTab(tabId) {
  const now = Date.now();
  if (tabRenderAt[tabId] && now - tabRenderAt[tabId] < TAB_RENDER_COALESCE_MS) return false;
  tabRenderAt[tabId] = now;
  return true;
}

function switchMainTab(tabId) {
  const inToolMode = document.body.classList.contains('tool-mode');
  // 🧰 纯工具模式独立三栏：首页（仪表盘）/ 工具（全量工具箱）/ 足迹
  if (inToolMode && tabId !== 'home' && tabId !== 'tools' && tabId !== 'footprint') {
    tabId = 'home';
  }
  const sections = {
    home: 'view-home-page',
    shows: 'view-shows-page',
    footprint: 'view-footprint-page',
    chant: 'view-chant-page',
    daily: 'view-daily-page'
  };
  if (inToolMode) sections.tools = 'view-tools-page';
  Object.entries(sections).forEach(([id, sel]) => {
    const el = document.getElementById(sel);
    if (el) el.classList.add('hidden');
    // 桌面顶部与移动端底部两套导航都同步激活态
    ['top', 'bottom'].forEach(prefix => {
      const btn = document.getElementById(`${prefix}-tab-${id}`);
      if (!btn) return;
      btn.classList.add('nav-pill');
      btn.classList.toggle('nav-pill-active', id === tabId);
      btn.classList.toggle('text-slate-600', id !== tabId);
      if (id === tabId) btn.classList.remove('text-slate-600');
    });
  });
  if (!inToolMode) {
    const toolsView = document.getElementById('view-tools-page');
    if (toolsView) toolsView.classList.add('hidden');
    ['top', 'bottom'].forEach(prefix => {
      const toolsTabBtn = document.getElementById(`${prefix}-tab-tools`);
      if (!toolsTabBtn) return;
      toolsTabBtn.classList.remove('nav-pill-active');
      toolsTabBtn.classList.add('text-slate-600');
    });
  }
  // 手机端底部导航为横向滑动轨道：切换时让激活按钮顺滑滚入可视区域
  if (window.matchMedia && window.matchMedia('(max-width: 639.98px)').matches) {
    const activeNavBtn = document.getElementById(`bottom-tab-${tabId}`);
    if (activeNavBtn && typeof activeNavBtn.scrollIntoView === 'function') {
      try {
        activeNavBtn.scrollIntoView({ behavior: 'smooth', inline: 'nearest', block: 'nearest' });
      } catch (e) { /* ignore */ }
    }
  }
  const target = document.getElementById(sections[tabId]);
  if (target) target.classList.remove('hidden');
  if (inToolMode && tabId === 'home' && typeof window.renderRecentTools === 'function') {
    try { window.renderRecentTools(); } catch (e) { /* ignore */ }
  }
  if (shouldRenderTab(tabId)) {
    if (tabId === 'home' && typeof renderHomeDashboard === 'function') renderHomeDashboard();
    if (tabId === 'shows') {
      if (typeof syncShowsV2Chrome === 'function') syncShowsV2Chrome();
      if (typeof renderTourCards === 'function') renderTourCards();
      if (typeof renderArchiveTimeline === 'function') renderArchiveTimeline();
      if (typeof showsV2HandleTabEnter === 'function' && typeof isShowsV2TrialEnabled === 'function' && isShowsV2TrialEnabled()) {
        showsV2HandleTabEnter();
      } else if (typeof setShowsArchiveTab === 'function') {
        setShowsArchiveTab(AppState.showsArchiveTab || 'upcoming');
      }
    }
    if (tabId === 'footprint' && typeof renderFootprintPage === 'function') renderFootprintPage();
    if (tabId === 'chant' && typeof renderChantPage === 'function') renderChantPage();
    if (tabId === 'daily' && typeof loadOnerDaily === 'function') loadOnerDaily();
  }
  if (tabId === 'footprint' && typeof mountFeatureTip === 'function') {
    setTimeout(() => {
      mountFeatureTip('footprints_tab', document.getElementById('local-fan-pref-box') || document.getElementById('view-footprint-page'));
      const canvas = document.getElementById('souvenir-ticket-canvas');
      const ticketCard = canvas && canvas.closest('.chronicle-card');
      if (ticketCard) mountFeatureTip('ticket_generator', ticketCard);
    }, 90);
  }
  if (tabId === 'footprint' && typeof checkFandomConflict === 'function') {
    setTimeout(() => { try { checkFandomConflict(); } catch (e) { /* ignore */ } }, 120);
  }
  // 首页 / 工具 / 足迹切换后统一回到页面顶部
  window.scrollTo({ top: 0, behavior: 'auto' });
}

// 档案页顶部并列切换：近期演出 / 往期演出
function setShowsArchiveTab(tab) {
  if (tab === 'screen' && !(typeof canEditContent === 'function' && canEditContent())) tab = 'upcoming';
  if (typeof window.setShowsV2Filter === 'function' && typeof window.isShowsV2TrialEnabled === 'function' && window.isShowsV2TrialEnabled()) {
    window.setShowsV2Filter(tab === 'past' ? 'ended' : (tab === 'screen' ? 'screen' : 'upcoming'));
    return;
  }
  const next = tab === 'past' ? 'past' : (tab === 'screen' ? 'screen' : 'upcoming');
  AppState.showsArchiveTab = next;
  const upPane = document.getElementById('shows-pane-upcoming');
  const pastPane = document.getElementById('shows-pane-past');
  const screenPane = document.getElementById('shows-pane-screen');
  if (upPane) upPane.classList.toggle('hidden', next !== 'upcoming');
  if (pastPane) pastPane.classList.toggle('hidden', next !== 'past');
  if (screenPane) screenPane.classList.toggle('hidden', next !== 'screen');
  [['upcoming', 'shows-seg-upcoming'], ['past', 'shows-seg-past'], ['screen', 'shows-seg-screen']].forEach(([key, id]) => {
    const btn = document.getElementById(id);
    if (!btn) return;
    const active = key === next;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-selected', active ? 'true' : 'false');
  });
  if (next === 'past') {
    if (typeof renderArchiveTimeline === 'function') renderArchiveTimeline();
  } else if (next === 'screen') {
    if (typeof renderScreenWorks === 'function') renderScreenWorks();
  } else if (typeof renderTourCards === 'function') {
    renderTourCards();
  }
  try { if (typeof refreshSegmentedThumbs === 'function') setTimeout(refreshSegmentedThumbs, 30); } catch (e) { /* ignore */ }
}
window.setShowsArchiveTab = setShowsArchiveTab;

// 任意入口直达「往期演出」标签
function openPastArchiveTab() {
  switchMainTab('shows');
  setShowsArchiveTab('past');
  window.setTimeout(() => {
    const target = document.getElementById('archive-timeline-list') || document.getElementById('view-shows-page');
    if (target && target.scrollIntoView) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, 120);
}
window.openPastArchiveTab = openPastArchiveTab;

// 空档期引导：一键跳到往期巡演档案
function goToPastArchive() {
  openPastArchiveTab();
}
window.goToPastArchive = goToPastArchive;

function assistantShowDate(item) {
  return String(item && (item.show_date || item.showDate || item.date || '') || '').slice(0, 10);
}

function assistantShowId(item) {
  return String(item && (item.cloudId || item.id) || '');
}

function assistantShowMatches(a, b) {
  if (!a || !b) return false;
  const aId = assistantShowId(a);
  const bId = assistantShowId(b);
  if (aId && bId && aId === bId) return true;
  const aDate = assistantShowDate(a);
  const bDate = assistantShowDate(b);
  const aCity = String(a.city || a.title || '').trim();
  const bCity = String(b.city || b.title || '').trim();
  return Boolean(aDate && bDate === aDate && aCity && bCity.includes(aCity));
}

function highlightAssistantCard(card) {
  if (!card) return;
  card.scrollIntoView({ behavior: 'smooth', block: 'center' });
  card.classList.add('assistant-focus-card');
  window.setTimeout(() => card.classList.remove('assistant-focus-card'), 2000);
}

function focusAssistantShowRecord(raw) {
  if (!raw) {
    if (typeof switchMainTab === 'function') switchMainTab('shows');
    return;
  }
  if (typeof switchMainTab === 'function') switchMainTab('shows');

  const ended = typeof isShowEnded === 'function' && isShowEnded(raw);
  const date = assistantShowDate(raw);
  const city = String(raw.city || raw.title || '').trim();
  const matchCard = card => {
    const cardId = String(card.dataset.showCard || card.dataset.batchCard || '');
    const rawId = assistantShowId(raw);
    if (rawId && cardId === rawId) return true;
    const text = card.textContent || '';
    return Boolean(city && text.includes(city) && date && text.includes(date));
  };

  if (!ended) {
    const prevArtist = AppState.activeArtistId;
    const prevPref = getFanPrefState();
    const prevSaved = localStorage.getItem('onerland_fan_pref_v1');
    AppState.activeArtistId = 'ALL';
    AppState.fanPref = { ...prevPref, biasType: 'group', biasMembers: [], autoFilterShows: false };
    localStorage.setItem('onerland_fan_pref_v1', JSON.stringify(AppState.fanPref));
    renderTourCards();
    AppState.activeArtistId = prevArtist;
    AppState.fanPref = prevPref;
    if (prevSaved == null) localStorage.removeItem('onerland_fan_pref_v1');
    else localStorage.setItem('onerland_fan_pref_v1', prevSaved);
    requestAnimationFrame(() => {
      const card = Array.from(document.querySelectorAll('#tour-grid [data-show-card], #tour-grid [data-batch-card]')).find(matchCard);
      highlightAssistantCard(card);
    });
    return;
  }

  const isCanceledOpt = (it) => (typeof isTourCancelled === 'function' ? isTourCancelled(it) : (typeof isShowCanceled === 'function' && isShowCanceled(it)));
  const archiveSource = getArchiveSourceList().filter(it => !isCanceledOpt(it));
  const matchedArchive = archiveSource.find(item => assistantShowMatches(raw, item))
    || archiveSource.find(item => String(getArchiveCity(item) || '').includes(city));
  AppState.activeArchiveType = 'ALL';
  AppState.activeArchiveYear = 'ALL';
  AppState.activeArchiveCity = matchedArchive ? getArchiveCity(matchedArchive) : (city || 'ALL');
  if (typeof setShowsArchiveTab === 'function') setShowsArchiveTab('past');
  renderArchiveTimeline();
  window.setTimeout(() => {
    const card = Array.from(document.querySelectorAll('#archive-timeline-list [data-show-card], #archive-timeline-list [data-batch-card]')).find(matchCard);
    highlightAssistantCard(card || document.getElementById('archive-timeline-list'));
  }, 160);
}
window.focusAssistantShowRecord = focusAssistantShowRecord;

// ================= 演出状态机 =================
// 统一计算单场演出的生命周期状态，避免各处零散 if/else 判断不一致。
// 返回 { status, saleTs, showTs, nextRound, futureRounds }
const SHOW_STATUS = {
  UPCOMING_SALE: 'UPCOMING_SALE',
  WAITING_SHOW: 'WAITING_SHOW',
  ONGOING: 'ONGOING',
  ENDED: 'ENDED'
};

// 安全解析日期字符串为时间戳。
// 约定：站点所有裸时间（"2026-12-14 13:14" / "2026-12-14T13:14" / "20261205 19:30"）
// 一律按北京时间（UTC+8）解读，不跟随访客设备时区；带显式偏移（+08:00 / Z）则按其自身偏移。
// 这样倒计时、开票状态切换与 .ics 日历提醒在任何时区都指向同一绝对时刻。
const SITE_TZ_OFFSET_MS = 8 * 60 * 60 * 1000;

function beijingTimeToTs(y, mo, d, h, mi) {
  return Date.UTC(y, mo - 1, d, h, mi, 0, 0) - SITE_TZ_OFFSET_MS;
}

function parseLocalTime(raw) {
  if (!raw) return NaN;
  const s = String(raw).trim();
  // ① 已带时区偏移：2026-12-14T13:14:00+08:00 / ...Z / ...+0800
  if (/(?:Z|[+-]\d{2}:?\d{2})$/i.test(s)) {
    let iso = s.replace(' ', 'T');
    if (/[+-]\d{4}$/.test(iso)) iso = iso.replace(/([+-]\d{2})(\d{2})$/, '$1:$2');
    const ts = new Date(iso).getTime();
    if (!isNaN(ts)) return ts;
  }
  const body = s.replace('T', ' ');
  // ② 统一走 store.js 的紧凑日期规范化，避免 new Date("20261205-20261206") 直接 Invalid Date。
  if (typeof normalizeShowDate === 'function') {
    const compact = normalizeShowDate(body);
    if (compact.standardized && compact.date) {
      const ymd = compact.date.match(/^(\d{4})-(\d{2})-(\d{2})$/);
      const hm = String(compact.time || '').match(/^(\d{1,2}):(\d{2})$/);
      if (ymd) {
        return beijingTimeToTs(Number(ymd[1]), Number(ymd[2]), Number(ymd[3]),
          Number(hm ? hm[1] : 0), Number(hm ? hm[2] : 0));
      }
    }
  }
  // ③ 范围日期取首日，兼容 "2026-12-05 ~ 12-06 (连演2天)" 等后台录入格式。
  const datePart = body.split(/\s*(?:~|～|至|到|—|–)\s*/)[0];
  const m = datePart.match(/^(\d{4})[-\/.年](\d{1,2})[-\/.月](\d{1,2})[日号]?(?:[ ](\d{1,2}):(\d{2}))?/);
  if (!m) return NaN;
  return beijingTimeToTs(Number(m[1]), Number(m[2]), Number(m[3]),
    Number(m[4] || 0), Number(m[5] || 0));
}

const SALE_ROUND_NAMES = ['一开', '二开', '三开'];

function normalizeSaleRoundStatus(raw) {
  const value = String(raw || '').trim().toLowerCase();
  if (['soldout', 'sold_out', 'sold-out', 'sold', '已售罄'].includes(value)) return 'soldout';
  if (['pending', 'tba', 'tbd', '待官宣', '未官宣'].includes(value)) return 'pending';
  if (['open', 'opened', 'onsale', '已开票', '已开售'].includes(value)) return 'open';
  if (['waiting', '待开票', '待售'].includes(value)) return 'waiting';
  if (['upcoming', 'not_started', '未开票'].includes(value)) return 'upcoming';
  return '';
}

function saleRoundDisplayName(round, index) {
  const name = String(round && round.round_name || '').trim();
  if (name === '预售' || SALE_ROUND_NAMES.includes(name)) return name;
  return SALE_ROUND_NAMES[index] || name || '开票';
}

// 场次标签：优先读 show_tag，兼容历史数据里「大麦 · 第1场 12-28」的写法
function saleRoundShowTag(round) {
  const raw = String(round && (round.show_tag || round.showTag) || '').trim();
  const m = raw.match(/^第\s*(\d+)\s*场/);
  if (m) return Number(m[1]) >= 2 ? '第2场' : '第1场';
  const platform = String(round && round.platform || '');
  const pm = platform.match(/(?:·\s*)?第\s*(\d+)\s*场(?:\s*\d{2}-\d{2})?\s*$/);
  if (pm) return Number(pm[1]) >= 2 ? '第2场' : '第1场';
  return '';
}

function saleRoundPlatformText(round) {
  return String(round && round.platform || '').replace(/\s*·?\s*第\s*\d+\s*场(?:\s*\d{2}-\d{2})?\s*$/, '').trim();
}

function getSaleRoundView(round, nextRound, now) {
  const status = normalizeSaleRoundStatus(round && round.status);
  if (status === 'soldout') return { label: '已售罄', tone: 'soldout', active: false };
  if (status === 'pending') return { label: '待官宣', tone: 'pending', active: false };
  if (status === 'open') return { label: '已开票', tone: 'past', active: false };
  const hasTs = !isNaN(round && round.ts);
  if (hasTs && round.ts <= now) return { label: '已开票', tone: 'past', active: false };
  if (hasTs && nextRound && nextRound.index === round.index) return { label: '倒计时中', tone: 'active', active: true };
  if (!hasTs) {
    if (status === 'upcoming') return { label: '未开票', tone: 'upcoming', active: false };
    return status === 'waiting'
      ? { label: '待开票', tone: 'upcoming', active: false }
      : { label: '待官宣', tone: 'pending', active: false };
  }
  return { label: status === 'waiting' ? '待开票' : '未开票', tone: 'upcoming', active: false };
}

// 开票明细统一按开票时间倒序：最新一轮（轮次越靠后）置顶，
// 同一轮次的两场连开（第 1 场 / 第 2 场）保持并列且按场次先后排列。
function saleRoundEntryTs(entry) {
  const ts = Number(entry && entry.ts);
  return isNaN(ts) ? -Infinity : ts;
}

// 同轮次（同名）多场并列展示；收起时优先展示最新一轮，其余历史轮次折叠
function groupSaleRoundRows(entries) {
  const list = (Array.isArray(entries) ? entries : []).filter(Boolean);
  const groups = [];
  list.forEach(entry => {
    const key = String(entry && entry.key || '开票');
    let group = groups.find(item => item.key === key);
    if (!group) {
      group = { key, items: [] };
      groups.push(group);
    }
    group.items.push(entry);
  });
  groups.forEach(group => {
    group.items.sort((a, b) => {
      const ta = saleRoundEntryTs(a);
      const tb = saleRoundEntryTs(b);
      if (ta !== tb) {
        const diff = ta - tb;
        if (!isNaN(diff)) return diff;
      }
      return (Number(a && a.index) || 0) - (Number(b && b.index) || 0);
    });
    group.ts = group.items.reduce((max, item) => Math.max(max, saleRoundEntryTs(item)), -Infinity);
  });
  groups.sort((a, b) => {
    const diff = b.ts - a.ts;
    return isNaN(diff) ? 0 : diff;
  });
  const rowsOf = (group) => group.items.map(item => item.html).join('');
  const total = list.length;
  if (groups.length <= 1) {
    return { primaryHtml: groups.length ? rowsOf(groups[0]) : '', extraHtml: '', total, folded: 0, split: false };
  }
  const primaryGroups = [groups[0]];
  // 倒计时中的轮次即使不是最新一轮也保持可见，避免收起后看不到开票倒计时
  const activeGroup = groups.find(group => group.items.some(item => item.active));
  if (activeGroup && !primaryGroups.includes(activeGroup)) primaryGroups.push(activeGroup);
  primaryGroups.sort((a, b) => {
    const diff = b.ts - a.ts;
    return isNaN(diff) ? 0 : diff;
  });
  const extraGroups = groups.filter(group => !primaryGroups.includes(group));
  return {
    primaryHtml: primaryGroups.map(rowsOf).join(''),
    extraHtml: extraGroups.map(rowsOf).join(''),
    total,
    folded: extraGroups.reduce((sum, group) => sum + group.items.length, 0),
    split: true
  };
}

// 开票时间文案：电脑端完整展示，手机端精简为 MM-DD HH:mm 省出宽度
function formatSaleRoundTimeParts(raw) {
  const text = String(raw == null ? '' : raw).trim();
  if (!text) return { full: '时间待官宣', short: '待官宣' };
  const normalized = text.replace('T', ' ').slice(0, 16);
  const m = normalized.match(/^(\d{4})-(\d{2})-(\d{2})(?:[ ](\d{2}:\d{2}))?$/);
  if (!m) return { full: normalized, short: normalized };
  const short = m[4] ? `${m[2]}-${m[3]} ${m[4]}` : `${m[2]}-${m[3]}`;
  return { full: normalized, short };
}

function saleRoundTimeHtml(raw) {
  const parts = formatSaleRoundTimeParts(raw);
  return `<span class="sale-round-time" title="${attrEsc(parts.full)}"><span class="sale-round-time-full">${attrEsc(parts.full)}</span><span class="sale-round-time-short">${attrEsc(parts.short)}</span></span>`;
}

function getEventStatus(item, now = Date.now()) {
  const rounds = Array.isArray(item.rounds) ? item.rounds : [];
  const allRounds = rounds.map((round, index) => ({
    ...round,
    index,
    ts: parseLocalTime(round.sale_time),
    status: normalizeSaleRoundStatus(round.status),
    displayName: saleRoundDisplayName(round, index)
  }));

  // 只保留合法且晚于当前时间、且未售罄 / 未待官宣 / 未标记已开票的开票轮次
  const futureRounds = allRounds
    .filter(r => !isNaN(r.ts) && r.ts > now && r.status !== 'soldout' && r.status !== 'pending' && r.status !== 'open')
    .sort((a, b) => a.ts - b.ts);

  // 最近一次已发生的开票时间（用于判断"是否已开票"）
  const pastRounds = allRounds
    .filter(r => !isNaN(r.ts) && r.ts <= now)
    .sort((a, b) => b.ts - a.ts);

  const showDateRaw = item.show_date || (item.ticket_time || '').slice(0, 10);
  const showTs = parseLocalTime(showDateRaw);
  const slotInfo = typeof getShowSlotState === 'function' ? getShowSlotState(item, new Date(now)) : null;

  // 只有进入演出结束日的后一天 00:00（北京时间）才算 ENDED；演出当天全天保持未落幕。
  const endDayIso = typeof getShowEndDay === 'function'
    ? getShowEndDay(showDateRaw)
    : '';
  const endDayTs = typeof endDayIso === 'string' && endDayIso
    ? parseLocalTime(endDayIso)
    : NaN;
  const showEndTs = !isNaN(endDayTs) ? endDayTs + 86400000 : NaN;

  let status;
  if (slotInfo && slotInfo.state === 'ENDED') {
    status = SHOW_STATUS.ENDED;
  } else if (slotInfo && (slotInfo.state === 'LIVE' || slotInfo.state === 'ENDED_TODAY')) {
    status = SHOW_STATUS.ONGOING;
  } else if (!isNaN(showEndTs) && now >= showEndTs) {
    status = SHOW_STATUS.ENDED;
  } else if (!isNaN(showTs) && now >= showTs) {
    status = SHOW_STATUS.ONGOING;
  } else if (futureRounds.length) {
    // 还有未来的开票轮次 → 待开票
    status = SHOW_STATUS.UPCOMING_SALE;
  } else if (pastRounds.length) {
    // 所有开票轮次都已过期，但演出还没开始 → 已开票待演出
    status = SHOW_STATUS.WAITING_SHOW;
  } else {
    // 完全没有开票数据：演出未开始，归为待演出（不能凭空造开票倒计时）
    status = SHOW_STATUS.WAITING_SHOW;
  }

  // 与 isShowEnded 对齐：日期只填了年月或状态已标落幕时，两处判定必须一致，
  // 否则会出现「近期列表不显示、往期档案也不显示」的场次。
  if (status !== SHOW_STATUS.ENDED && typeof isShowEnded === 'function' && isShowEnded(item)) {
    status = SHOW_STATUS.ENDED;
  }

  return {
    status,
    saleTs: futureRounds.length ? futureRounds[0].ts : NaN,
    showTs,
    showEndTs,
    futureRounds,
    allRounds,
    nextRound: futureRounds.length ? futureRounds[0] : null
  };
}

function ticketPlatformSearchKeyword(item) {
  const parts = [
    item && item.artist,
    item && item.title,
    item && item.city,
    item && item.venue,
    item && String(item.show_date || item.date || '').slice(0, 10)
  ].map(v => String(v || '').trim()).filter(Boolean);
  return [...new Set(parts)].join(' ');
}

function ticketPlatformLinks(item) {
  const keyword = encodeURIComponent(ticketPlatformSearchKeyword(item) || 'ONER');
  return [
    { name: '大麦', url: `https://search.damai.cn/search.htm?keyword=${keyword}` },
    { name: '猫眼', url: `https://www.maoyan.com/search?keyword=${keyword}` },
    { name: '秀动', url: `https://www.showstart.com/search?keyword=${keyword}` },
    { name: '票星球', url: `https://m.piaoxingqiu.com/search?keyword=${keyword}` }
  ];
}

function ticketPlatformPillsHtml(item, extraClass = '') {
  if (!item) return '';
  const official = String(item.url || item.source_url || item.ticket_url || '').trim();
  const pills = [];
  if (/^https?:\/\//i.test(official)) {
    pills.push(`<a class="ext-ticket-pill ${extraClass}" href="${showInfoEscape(official)}" target="_blank" rel="noopener noreferrer">官方直达 ↗</a>`);
  }
  ticketPlatformLinks(item).forEach(link => {
    pills.push(`<a class="ext-ticket-pill ${extraClass}" href="${showInfoEscape(link.url)}" target="_blank" rel="noopener noreferrer">${link.name} ↗</a>`);
  });
  return `<div class="ext-ticket-platforms ${extraClass}">${pills.join('')}</div>`;
}

function requestExternalToolJump(url, siteName, venueName = '', showItem = null) {
  AppState.pendingExternalUrl = url;
  if (showItem) AppState.pendingTicketItem = showItem;
  document.getElementById('ext-confirm-site').textContent = siteName;
  document.getElementById('ext-confirm-desc').textContent =
    `即将离开 ONERLAND 前往「${siteName}」检索${venueName ? `【${venueName}】` : ''}座位视野参考（非官方工具站）。请勿在外部页面泄露订单号或支付定金。`;
  const platformBox = document.getElementById('ext-ticket-platforms');
  if (platformBox) platformBox.innerHTML = ticketPlatformPillsHtml(AppState.pendingTicketItem || showItem);
  document.getElementById('external-jump-modal').classList.remove('hidden');
}

function confirmExternalToolJump() {
  const url = AppState.pendingExternalUrl;
  document.getElementById('external-jump-modal').classList.add('hidden');
  if (!url) return;
  // 小红书：手机上优先唤起 App 搜同样的关键词，没装再走网页
  try {
    if (typeof openThirdPartyApp === 'function' && /xiaohongshu\.com\/search_result/.test(url)) {
      const m = url.match(/[?&]keyword=([^&]+)/);
      if (m) {
        const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent);
        const scheme = isIOS
          ? `xhsdiscover://search/result?keyword=${m[1]}`
          : `intent://search/result?keyword=${m[1]}#Intent;scheme=xhsdiscover;package=com.xingin.xhs;end`;
        openThirdPartyApp(scheme, `https://www.bing.com/search?q=${encodeURIComponent(`site:xiaohongshu.com ${decodeURIComponent(m[1])}`)}`);
        return;
      }
    }
  } catch (e) {}
  const a = document.createElement('a');
  a.href = url;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

// ================= 演出卡片地图唤端菜单 =================
var showMapFallbackState = { timer: null, cleanup: null };

function attrEsc(v) {
  return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/['"<>]/g, '');
}

function textEsc(v) {
  return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function hasShowPerks(perks) {
  if (!perks || typeof perks !== 'object') return false;
  const spots = Array.isArray(perks.spots) ? perks.spots : [];
  const hotels = Array.isArray(perks.hotels) ? perks.hotels : [];
  const rules = Array.isArray(perks.rules) ? perks.rules : [];
  return !!(spots.length || hotels.length || rules.length || perks.note || perks.period);
}

function getPerksFoldTitle(perks) {
  if (!perks || typeof perks !== 'object') return '限定福利';
  if (perks.title && String(perks.title).trim()) return String(perks.title).trim();
  const spots = Array.isArray(perks.spots) ? perks.spots : [];
  const hotels = Array.isArray(perks.hotels) ? perks.hotels : [];
  const rules = Array.isArray(perks.rules) ? perks.rules : [];
  const probe = `${perks.note || ''} ${perks.period || ''} ${rules.join(' ')}`;
  if (spots.length || hotels.length || /文旅|景区|酒店|门票|住宿/.test(probe)) {
    return '票根文旅福利';
  }
  const fallbacks = ['本场限定礼遇', '场次专属福利', '观演限定权益', '本站特别福利'];
  let hash = 0;
  for (let i = 0; i < probe.length; i++) hash = ((hash << 5) - hash + probe.charCodeAt(i)) | 0;
  return fallbacks[Math.abs(hash) % fallbacks.length];
}

// 票根限定/文旅福利：独立弹窗内容
function buildPerksFoldHtml(perks) {
  if (!perks || typeof perks !== 'object') return '';
  const spots = Array.isArray(perks.spots) ? perks.spots : [];
  const hotels = Array.isArray(perks.hotels) ? perks.hotels : [];
  const rules = Array.isArray(perks.rules) ? perks.rules : [];
  const spotHtml = spots.map(s => `<li>${textEsc(s)}</li>`).join('');
  const hotelHtml = hotels.map(h => `<li><span class="perks-hotel-district">${textEsc(h.district || '')}</span><span class="perks-hotel-star">${textEsc(h.star || '')}</span><div>${textEsc(h.name || '')}</div><div class="perks-hotel-addr">${textEsc(h.address || '')}</div></li>`).join('');
  return `
  <div class="perks-body space-y-2.5">
    ${perks.period ? `<div class="perks-period">福利时间：${textEsc(perks.period)}</div>` : ''}
    ${perks.note ? `<div class="text-slate-700 leading-relaxed">${textEsc(perks.note)}</div>` : ''}
    ${rules.length ? `<ul class="perks-rules space-y-1">${rules.map(r => `<li>${textEsc(r)}</li>`).join('')}</ul>` : ''}
    ${spots.length ? `<details class="buddy-matched-fold perks-sub" open><summary class="buddy-matched-summary">免票景区清单<span class="buddy-matched-count">${spots.length}</span></summary><ul class="perks-list">${spotHtml}</ul></details>` : ''}
    ${hotels.length ? `<details class="buddy-matched-fold perks-sub"><summary class="buddy-matched-summary">专属合作酒店<span class="buddy-matched-count">${hotels.length}</span></summary><ul class="perks-list">${hotelHtml}</ul></details>` : ''}
    ${perks.source ? `<div class="perks-source">来源：${textEsc(perks.source)}</div>` : ''}
  </div>`;
}

function metaImgsOf(item, key) {
  return (Array.isArray(item && item[key]) ? item[key] : [])
    .map(src => String(src || '').trim())
    .filter(src => /^(https?:\/\/|\.?\/?assets\/|data:image\/)/i.test(src))
    .slice(0, 4);
}

function imgsStripHtml(imgs, variant, caption) {
  if (!Array.isArray(imgs) || !imgs.length) return '';
  const size = variant === 'archive' ? 'w-9 h-9' : (variant === 'guide' ? 'w-16 h-16' : 'w-10 h-10');
  const label = String(caption || '图片');
  return `<div class="booth-imgs-row flex items-center gap-1.5 flex-wrap mt-1">${imgs.map((src, i) => {
    const safeSrc = attrEsc(src);
    return `<img src="${safeSrc}" data-booth-src="${safeSrc}" alt="${label} ${i + 1}" title="点击查看${label}" loading="lazy" decoding="async" referrerpolicy="no-referrer" onclick="event.stopPropagation(); openLightbox(this.dataset.boothSrc, '${label}')" class="${size} rounded-lg object-cover border border-slate-200 bg-white cursor-zoom-in" onerror="this.style.display='none'" />`;
  }).join('')}</div>`;
}

function boothImgsOf(item) {
  return metaImgsOf(item, 'merchBoothImgs');
}

function boothImgsHtml(imgs, variant) {
  return imgsStripHtml(imgs, variant, '官方小卖部');
}


function decodeShowMapValue(value) {
  try {
    return decodeURIComponent(value || '');
  } catch (_) {
    return String(value || '');
  }
}

function closeShowMapMenus(except) {
  document.querySelectorAll('[data-show-map-menu]').forEach(menu => {
    if (menu !== except) {
      menu.classList.add('hidden');
      menu.parentElement?.querySelector('[data-map-trigger]')?.classList.remove('is-active');
    }
  });
}

function bindShowMapMenuDismiss() {
  if (bindShowMapMenuDismiss.bound) return;
  bindShowMapMenuDismiss.bound = true;
  document.addEventListener('click', event => {
    // 底部操作栏的地图按钮 / 地图菜单由单选状态机统一管理，避免刚打开又被这里关掉
    if (event.target.closest('[data-footer-tab="map"]')) return;
    if (event.target.closest('[data-footer-panel="map"]')) return;
    document.querySelectorAll('[data-show-map-menu]').forEach(menu => {
      if (!menu.contains(event.target)) {
        menu.classList.add('hidden');
        menu.parentElement?.querySelector('[data-map-trigger]')?.classList.remove('is-active');
      }
    });
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') closeShowMapMenus();
  });
  window.addEventListener('resize', () => closeShowMapMenus());
  window.addEventListener('scroll', () => closeShowMapMenus(), true);
}





// 🎫 计划前往：未来未开演场次的本机标记，不计入「已点亮线下 X 面」
function planShowKeyOf(cloudId, venue, title, date) {
  if (cloudId != null && cloudId !== '') return String(cloudId);
  const key = (typeof buildShowKey === 'function') ? buildShowKey(venue, title) : `${venue}::${title}`;
  return `${key}::${String(date || '').slice(0, 10)}`;
}

function togglePlannedShowFromCard(btn, key) {
  const on = togglePlannedShow(key);
  if (btn) {
    btn.classList.toggle('is-active', on);
    if (btn.classList.contains('v5-want-pill')) {
      btn.innerHTML = `${typeof homeV5PillIcon === 'function' ? homeV5PillIcon('heart') : ''}<span class="home-v5-pill-label">想去</span>`;
    } else {
      btn.textContent = on ? '✓ 计划前往' : '计划前往';
    }
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  }
  // 首页倒计时卡、首页微时间轴与档案卡共用同一份本机状态，立即联动刷新
  if (typeof renderAnniversaryCard === 'function') renderAnniversaryCard();
  if (typeof renderUpcomingMiniTimeline === 'function') renderUpcomingMiniTimeline();
  showToast(on ? '已加入「计划前往」，不计入已观演' : '已取消「计划前往」');
}

function calIcsStamp(d) {
  // DTSTAMP 使用 UTC；日程本体则按演出当地时区输出，避免客户端换算错位
  return d.toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
}

const SHOW_CAL_TZID = 'Asia/Shanghai';

function calIcsEsc(v) {
  return String(v == null ? '' : v)
    .replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

function calPad2(n) {
  return String(Math.max(0, Math.floor(Number(n) || 0))).padStart(2, '0');
}

function calShiftYmd(y, m, d, days) {
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return { y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate() };
}

function calDateKey(y, m, d) {
  return `${y}${calPad2(m)}${calPad2(d)}`;
}

function calLocalTimeStamp(y, m, d, minutes) {
  const dayOffset = Math.floor(minutes / 1440);
  const day = calShiftYmd(y, m, d, dayOffset);
  const mins = ((minutes % 1440) + 1440) % 1440;
  return `${calDateKey(day.y, day.m, day.d)}T${calPad2(Math.floor(mins / 60))}${calPad2(mins % 60)}00`;
}

// 解析音乐节时段：18:20-19:00 / 18:20~19:00 / 19:30 / 19:30 开场
function parseShowSlotRange(raw) {
  const text = String(raw == null ? '' : raw)
    .replace(/[：]/g, ':')
    .replace(/[–—−－﹣]/g, '-')
    .replace(/[～]/g, '~')
    .trim();
  if (!text) return null;
  const toMinutes = (h, m) => Number(h) * 60 + Number(m);
  const valid = (h, m) => Number(h) >= 0 && Number(h) <= 23 && Number(m) >= 0 && Number(m) <= 59;
  const range = text.match(/(\d{1,2}):(\d{2})\s*(?:-|~|至|到)\s*(?:次日\s*)?(\d{1,2}):(\d{2})/);
  if (range && valid(range[1], range[2]) && valid(range[3], range[4])) {
    const startMin = toMinutes(range[1], range[2]);
    let endMin = toMinutes(range[3], range[4]);
    if (endMin <= startMin) endMin += 1440;
    return { startMin, endMin, hasEnd: true, raw: `${calPad2(range[1])}:${range[2]}-${calPad2(range[3])}:${range[4]}` };
  }
  const single = text.match(/(\d{1,2}):(\d{2})/);
  if (single && valid(single[1], single[2])) {
    const startMin = toMinutes(single[1], single[2]);
    return { startMin, endMin: startMin + 120, hasEnd: false, raw: `${calPad2(single[1])}:${single[2]}` };
  }
  return null;
}

function showCalendarDateInfo(item) {
  const raw = String((item && (item.show_date || item.showDate || item.date || item.ticket_time)) || '').trim();
  const m = raw.match(/(\d{4})[-\/.年](\d{1,2})[-\/.月](\d{1,2})/);
  if (!m) return null;
  const afterDate = raw.slice((m.index || 0) + m[0].length);
  const inlineTime = afterDate.match(/(\d{1,2})[:：](\d{2})/);
  return {
    y: Number(m[1]),
    m: Number(m[2]),
    d: Number(m[3]),
    dateKey: `${m[1]}-${calPad2(m[2])}-${calPad2(m[3])}`,
    inlineTime: inlineTime ? `${calPad2(inlineTime[1])}:${inlineTime[2]}` : '',
    inlineTimeText: afterDate.replace(/^[\sT]+/, '').trim()
  };
}

function buildShowCalendarModel(item) {
  const date = showCalendarDateInfo(item);
  if (!date) return null;
  const timeText = item.slot || item.timeSlot || item.time_slot || item.schedule_time
    || item.stage_time || item.performance_time || item.show_time || item.showTime || item.time || date.inlineTimeText || date.inlineTime || '';
  const parsed = parseShowSlotRange(timeText);
  const title = String(item.city || item.title || item.venue || 'ONERLAND 演出');
  if (!parsed) {
    const next = calShiftYmd(date.y, date.m, date.d, 1);
    return {
      allDay: true,
      dateKey: calDateKey(date.y, date.m, date.d),
      endDateKey: calDateKey(next.y, next.m, next.d),
      timeLabel: '全天',
      label: '演出（全天）',
      summaryTitle: title
    };
  }
  return {
    allDay: false,
    start: calLocalTimeStamp(date.y, date.m, date.d, parsed.startMin),
    end: calLocalTimeStamp(date.y, date.m, date.d, parsed.endMin),
    dateKey: calDateKey(date.y, date.m, date.d),
    timeLabel: parsed.raw,
    label: `演出 ${parsed.raw}`,
    summaryTitle: title
  };
}

function buildShowCalendarICS(item, model) {
  if (!item || !model) return '';
  const summary = `ONERLAND提醒：${model.summaryTitle} - ${model.label}`;
  const uidSeed = String(`${item.cloudId || `${model.dateKey}-${item.venue || item.city || ''}`}${item._calendarDateOverride ? `-${item._calendarDateOverride}` : ''}`)
    .replace(/[^A-Za-z0-9_-]/g, '').slice(0, 80) || 'local';
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//ONERLAND//Calendar//CN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-TIMEZONE:${SHOW_CAL_TZID}`
  ];
  if (!model.allDay) {
    lines.push(
      'BEGIN:VTIMEZONE',
      `TZID:${SHOW_CAL_TZID}`,
      'BEGIN:STANDARD',
      'DTSTART:19700101T000000',
      'TZOFFSETFROM:+0800',
      'TZOFFSETTO:+0800',
      'TZNAME:CST',
      'END:STANDARD',
      'END:VTIMEZONE'
    );
  }
  lines.push(
    'BEGIN:VEVENT',
    `UID:onerland-${uidSeed}-show@onerland.pages.dev`,
    `DTSTAMP:${calIcsStamp(new Date())}`
  );
  if (model.allDay) {
    lines.push(`DTSTART;VALUE=DATE:${model.dateKey}`, `DTEND;VALUE=DATE:${model.endDateKey}`);
  } else {
    lines.push(`DTSTART;TZID=${SHOW_CAL_TZID}:${model.start}`, `DTEND;TZID=${SHOW_CAL_TZID}:${model.end}`);
  }
  lines.push(
    `SUMMARY:${calIcsEsc(summary)}`,
    `LOCATION:${calIcsEsc(item.venue || item.city || '')}`,
    `DESCRIPTION:${calIcsEsc(`艺人：${item.artist || ''}\n地点：${item.venue || ''}\n日期：${String(model.dateKey).replace(/(\d{4})(\d{2})(\d{2})/, '$1-$2-$3')}\n时段：${model.timeLabel}`)}`,
    'TRANSP:OPAQUE',
    'BEGIN:VALARM',
    'TRIGGER:-PT60M',
    'ACTION:DISPLAY',
    `DESCRIPTION:${calIcsEsc('还有 1 小时开场，记得准备出发')}`,
    'END:VALARM',
    'BEGIN:VALARM',
    'TRIGGER:-PT2H',
    'ACTION:DISPLAY',
    `DESCRIPTION:${calIcsEsc('还有 2 小时开场，出发啦！')}`,
    'END:VALARM',
    'BEGIN:VALARM',
    'TRIGGER:-P1D',
    'ACTION:DISPLAY',
    `DESCRIPTION:${calIcsEsc('明天就是演出啦，记得确认行程')}`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR'
  );
  return lines.join('\r\n') + '\r\n';
}

// 保留抢票提醒能力：mode=auto 时仍优先未来开票轮次；演出日历入口固定 mode=show
function buildShowICS(item, state, label, start, end) {
  const escIcs = calIcsEsc;
  const summary = `ONERLAND提醒：${item.city} - ${label}`;
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//ONERLAND//Calendar//CN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:onerland-${item.cloudId}-${label.indexOf('抢票') === 0 ? 'sale' : 'show'}@onerland.pages.dev`,
    `DTSTAMP:${calIcsStamp(new Date())}`,
    `DTSTART:${calIcsStamp(start)}`,
    `DTEND:${calIcsStamp(end)}`,
    `SUMMARY:${escIcs(summary)}`,
    `LOCATION:${escIcs(item.venue || item.city || '')}`,
    `DESCRIPTION:${escIcs(`艺人：${item.artist || ''}\n地点：${item.venue || ''}\n场次：${item.show_date || item.showDate || ''} ${item.show_time || item.showTime || ''}`)}`,
    'BEGIN:VALARM',
    'TRIGGER:-PT60M',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escIcs('还有 1 小时开始，记得准备')}`,
    'END:VALARM',
    'BEGIN:VALARM',
    'TRIGGER:-PT2H',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escIcs('还有 2 小时开始，准备出发')}`,
    'END:VALARM',
    'BEGIN:VALARM',
    'TRIGGER:-P1D',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escIcs('明天就是 ' + label + ' 啦，记得确认行程')}`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR'
  ];
  return lines.join('\r\n') + '\r\n';
}


function exportSaleRoundICS(cloudId, saleTime) {
  try {
    const item = findShowRecordById(cloudId);
    if (!item) return toastError('未找到该场次，无法生成开票提醒');
    const state = getEventStatus(item);
    const targetTs = parseLocalTime(saleTime);
    const round = state.allRounds.find(r => !isNaN(targetTs) && r.ts === targetTs)
      || (state.nextRound && String(state.nextRound.sale_time) === String(saleTime) ? state.nextRound : null);
    if (!round || isNaN(round.ts)) return toastError('该轮开票时间无效，无法生成提醒');
    if (round.status === 'soldout') return toastError('该轮已售罄，无需设置开票提醒');
    if (round.status === 'pending') return toastError('该轮开票时间待官宣，官宣后再来设置提醒吧');

    const summary = `ONERLAND开票提醒：${item.city || ''} - ${round.displayName || round.round_name || '开票'}`;
    const description = [
      `轮次：${round.displayName || round.round_name || '开票'}`,
      `开票时间：${formatSaleRoundTimeParts(round.sale_time).full}（北京时间）`,
      `购票平台：${round.platform || '大麦'}`,
      `地点：${item.venue || item.city || ''}`,
      '',
      '已设置开票前 15 分钟、开票前 3 分钟两次系统提醒。',
      '记得提前登录、核对实名信息并准备支付方式。'
    ].join('\n');
    const uid = String(`${item.cloudId || item.city || 'onerland'}-${round.displayName || round.round_name || 'round'}-${round.sale_time || ''}`)
      .replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || 'onerland-sale-round';
    // 关键：不再用 blob: 地址（iOS Safari 点了没反应），改走站内 /api/ics 真实日历响应
    const params = new URLSearchParams({
      summary,
      start: String(Math.floor(round.ts / 1000)),
      end: String(Math.floor(round.ts / 1000) + 15 * 60),
      loc: String(item.venue || item.city || ''),
      desc: description,
      uid
    });
    window.location.href = `/api/ics?${params.toString()}`;
    showToast(`正在打开系统日历：${round.displayName || '开票'}提醒（提前 15 / 3 分钟），点「添加」即可`);
    return 'system-calendar';
  } catch (e) {
    return toastError(`开票提醒生成失败：${e.message || '未知错误'}`);
  }
}

function findShowRecordById(cloudId) {
  const id = String(cloudId == null ? '' : cloudId).trim();
  if (!id) return null;
  const state = (typeof AppState !== 'undefined' && AppState) || {};
  const groups = [state.cloudTickets, state.cloudArchives, state.footprints];
  for (const list of groups) {
    if (!Array.isArray(list)) continue;
    const hit = list.find(item => String(item && (item.cloudId == null ? '' : item.cloudId)) === id
      || (item && item.id != null && `fp-${item.id}` === id));
    if (hit) return hit;
  }
  return null;
}

// 日期行与时间胶囊共用同一个日历入口
function handleShowCalendarClick(cloudId, fallbackItem, dateOverride) {
  try {
    return exportShowICS(cloudId, { mode: 'show', fallbackItem: fallbackItem || null, dateOverride: dateOverride || '' });
  } catch (e) {
    if (typeof toastError === 'function') toastError(`日历生成失败：${e.message || '未知错误'}`);
    return 'error';
  }
}

function exportShowICS(cloudId, options) {
  const opts = options || {};
  const foundItem = findShowRecordById(cloudId) || opts.fallbackItem || null;
  if (!foundItem) {
    if (typeof toastError === 'function') toastError('未找到该场次，无法生成日历');
    return 'missing';
  }
  // 展示层拆开的日次卡片：把日历日期钉在该场当天，而不是整段连开区间。
  const dateOverride = String(opts.dateOverride || '').slice(0, 10);
  const item = dateOverride
    ? {
        ...foundItem,
        date: dateOverride,
        show_date: dateOverride,
        showDate: dateOverride,
        endDate: dateOverride,
        end_date: dateOverride,
        rounds: [],
        _calendarDateOverride: dateOverride
      }
    : foundItem;

  let ics = '';
  let label = '';
  let isAllDay = false;
  if (opts.mode === 'show') {
    const model = buildShowCalendarModel(item);
    if (!model) {
      if (typeof toastError === 'function') toastError('该场次暂无可用日期，无法生成日历');
      return 'missing-date';
    }
    ics = buildShowCalendarICS(item, model);
    label = model.label;
    isAllDay = model.allDay;
  } else {
    const state = getEventStatus(item);
    const firstRound = state.nextRound;
    if (firstRound) {
      const start = new Date(firstRound.ts);
      const end = new Date(start.getTime() + 45 * 60000);
      label = `抢票(${firstRound.round_name || '开票'})`;
      ics = buildShowICS(item, state, label, start, end);
    } else {
      const model = buildShowCalendarModel(item);
      if (!model) {
        if (typeof toastError === 'function') toastError('该场次暂无精确时间，无法生成日历');
        return 'missing-time';
      }
      ics = buildShowCalendarICS(item, model);
      label = model.label;
      isAllDay = model.allDay;
    }
  }

  const ua = navigator.userAgent || '';
  // 微信 / 微博内置浏览器无法唤起系统日历，先给出明确的跳出路径
  if (/MicroMessenger|Weibo/i.test(ua)) {
    showToast('当前为微信/微博内置浏览器，无法直接唤起系统日历。请点击右上角「⋯」选择「在默认浏览器 / Safari 打开」，再点日期或时间胶囊即可一键加入系统日历');
    return 'inline-browser';
  }

  const safeBase = String(`${item.city || item.title || 'ONERLAND'}-${label}`)
    .replace(/[\\/:*?"<>|\r\n]/g, '-').replace(/\s+/g, ' ').trim().slice(0, 80) || 'ONERLAND-演出';
  const fileName = `${safeBase}.ics`;

  // 必须在点击事件的同步调用栈内生成 Blob 与 URL，避免 Safari 丢失用户手势
  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const isIOS = /iPhone|iPad|iPod/i.test(ua)
    || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1);

  if (isIOS) {
    // iOS Safari 直接打开 text/calendar Blob，会弹出原生「添加到日历」确认
    window.location.href = url;
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    showToast(isAllDay ? '正在打开系统日历：全天日程，请确认添加' : '正在打开系统日历，请确认添加并允许提醒');
    return 'system-calendar';
  }

  // 桌面端 / Android Chrome：标准 download 触发下载或交给系统日历接管
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.rel = 'noopener';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  showToast(isAllDay ? '已生成全天日程 .ics，打开即可导入系统日历' : '已生成日历文件 .ics，打开即可导入系统日历');
  return 'downloaded';
}

// ================= 1. 提交本机私人评语（默认仅自己可见） =================
function submitPrivateNoteForm(showKey, formPrefix, rerenderScope, venue, title, date, artist) {
  const input = document.getElementById(`${formPrefix}-priv-note`);
  const text = (input?.value || '').trim();
  if (!text) return toastError('请先填写你的私人观演评语');
  addPrivateShowNote(showKey, text);
  if (input) input.value = '';

  // 私人评语同步写入本机足迹记录：无条目则新建（自动点亮「+ 足迹」），有则覆盖更新
  const payload = {
    showKey,
    experienceNote: text,
    noteUpdatedAt: new Date().toLocaleString('zh-CN')
  };
  if (venue) payload.venue = venue;
  if (title) payload.title = title;
  if (date) payload.date = date;
  if (artist) payload.artist = artist;
  upsertFootprintEntry(payload);

  // 立即重绘：足迹页、纪念卡、首页时间轴与演出卡片（切过去就能看到）
  if (typeof renderFootprintPage === 'function') renderFootprintPage();
  if (typeof renderAnniversaryCard === 'function') renderAnniversaryCard();
  if (typeof renderUpcomingMiniTimeline === 'function') renderUpcomingMiniTimeline();
  if (rerenderScope === 'archive') renderArchiveTimeline();
  else renderTourCards();
  showToast('私人评语已保存，仅自己可见');
}

function removePrivateNoteItem(showKey, noteId, rerenderScope) {
  deletePrivateShowNote(showKey, noteId);
  if (rerenderScope === 'archive') renderArchiveTimeline();
  else renderTourCards();
}

// ================= 2. 脱敏票根核验（上传图片 → 等待审核通过 → 解锁评分） =================
// 只保留一个图片上传入口：没有图片就没有任何本地绕过通道。
async function handleTicketProofVerify(event, showKey, formPrefix, rerenderScope, ctx = {}) {
  const file = event?.target?.files?.[0] || null;
  if (event?.target) event.target.value = ''; // 允许重复选择同一张图
  if (!file) return;
  if (typeof window.hasAuthenticatedUserSession === 'function' && !window.hasAuthenticatedUserSession()) {
    if (typeof window.showStatusDialog === 'function') {
      window.showStatusDialog('需要登录', '上传脱敏票根核验需先登录账号，云端将同步执行 RLS 权限校验。', {
        code: 'FORBIDDEN',
        actionLabel: '去登录',
        onAction: () => { if (typeof window.openUserAuthModal === 'function') window.openUserAuthModal(); }
      });
    } else {
      toastError('请先登录账号后再上传票根');
    }
    return;
  }
  if (typeof window.validateImageFile === 'function') {
    const imgCheck = window.validateImageFile(file, { maxSizeMB: 5 });
    if (!imgCheck.ok) return toastError(imgCheck.reason);
  } else if (!/^image\//i.test(file.type || '')) {
    return toastError('请上传图片格式的脱敏票根');
  }
  const nickEl = document.getElementById(`${formPrefix}-proof-nickname`);
  const submitter = typeof validateSubmitterNickname === 'function'
    ? validateSubmitterNickname(nickEl ? nickEl.value : '')
    : { ok: true, nickname: String(nickEl ? nickEl.value : '').trim().slice(0, 16) };
  if (!submitter.ok) {
    if (nickEl) nickEl.focus();
    return toastError(submitter.message);
  }

  // 先写入「上传中」锁定态，避免等待期间被误认为已解锁
  markTicketProofSubmitted(showKey, { cloudStatus: 'uploading', fileName: file.name });
  refreshShowCardAfterProof(rerenderScope, ctx.drawerId);

  try {
    const info = await uploadTicketProofToCloud({
      showKey,
      artist: ctx.artist || null,
      city: ctx.city || ctx.venue || null,
      showDate: ctx.showDate || null,
      seatArea: null,
      file,
      submitterNickname: submitter.nickname
    });
    setProofCloudStatus(showKey, 'pending', {
      ...(info || {}),
      fileName: file.name,
      submittedAt: new Date().toLocaleString('zh-CN')
    });
    showToast('脱敏票根已提交，等待审核通过');
  } catch (e) {
    setProofCloudStatus(showKey, 'upload-failed', { fileName: file.name });
    toastError(`票根云端提交失败：${e.message}（评分仍保持锁定）`);
  }
  refreshShowCardAfterProof(rerenderScope, ctx.drawerId);
}

// 审核通过后自动刷新卡片，并保持用户正在查看的抽屉展开
function reopenVisibleTourDrawers(prefixes = []) {
  const openIds = Array.from(document.querySelectorAll('[id]'))
    .filter(el => el.id && prefixes.some(p => el.id.startsWith(p)) && !el.classList.contains('hidden'))
    .map(el => el.id);
  if (!openIds.length) return;
  const showsPage = document.getElementById('view-shows-page');
  if (showsPage && !showsPage.classList.contains('hidden')) renderTourCards();
  openIds.forEach(id => {
    document.getElementById(id)?.classList.remove('hidden');
    const btn = document.querySelector(`[data-tour-toggle="${id}"]`);
    if (btn) { btn.classList.add('is-active'); btn.setAttribute('aria-expanded', 'true'); }
  });
}

function refreshShowCardAfterProof(rerenderScope, drawerId) {
  if (rerenderScope === 'archive') renderArchiveTimeline();
  else renderTourCards();
  if (!drawerId) return;
  const panel = document.getElementById(drawerId);
  if (panel) panel.classList.remove('hidden');
  const btn = document.querySelector(`[data-tour-toggle="${drawerId}"]`);
  if (btn) {
    btn.classList.add('is-active');
    btn.setAttribute('aria-expanded', 'true');
  }
}

// ================= 3. 场馆体验保存（自动归档到我的足迹） =================
function readSelectLabel(formPrefix, key, fallback = '') {
  const el = document.getElementById(`${formPrefix}-${key}`);
  if (!el) return fallback;
  const opt = el.options?.[el.selectedIndex];
  return (opt?.textContent || el.value || fallback).trim();
}

function submitVenueExperienceForm(venueName, showKey, formPrefix, rerenderScope, ctx = {}) {
  if (!isShowTicketVerified(showKey)) {
    return toastError('本场脱敏票根尚未审核通过，评分入口保持锁定');
  }

  const objectiveScores = {
    seatArea: (document.getElementById(`${formPrefix}-seatarea`)?.value || '').trim(),
    queueTime: readSelectLabel(formPrefix, 'queue', '10-30分钟'),
    bagCheck: readSelectLabel(formPrefix, 'bag', '严格开包/查相机灯牌'),
    storageType: readSelectLabel(formPrefix, 'storage', '场馆自助寄存柜'),
    acLevel: readSelectLabel(formPrefix, 'ac', '体感适中'),
    seatSpacing: readSelectLabel(formPrefix, 'spacing', '常规间距'),
    viewQuality: readSelectLabel(formPrefix, 'view', '视角尚可'),
    showExperience: readSelectLabel(formPrefix, 'showexp', '声场/舞美正常'),
    experienceNote: (document.getElementById(`${formPrefix}-expnote`)?.value || '').trim()
  };

  try {
    addVerifiedVenueObjectiveScore(venueName, showKey, objectiveScores);

    // 保存即自动点亮「+ 足迹」，并把评分维度 / 座位大区 / 体验记录归档到对应场次
    upsertFootprintEntry({
      showKey,
      title: ctx.showTitle || '',
      date: ctx.showDate || '',
      venue: venueName,
      artist: ctx.artist || 'ONER',
      seatArea: objectiveScores.seatArea,
      venueScores: {
        安检排队: objectiveScores.queueTime,
        安检翻包: objectiveScores.bagCheck,
        寄存方式: objectiveScores.storageType,
        场馆空调: objectiveScores.acLevel,
        座位间距: objectiveScores.seatSpacing,
        视角体验: objectiveScores.viewQuality,
        演出体验: objectiveScores.showExperience
      },
      experienceNote: objectiveScores.experienceNote,
      ratedAt: new Date().toLocaleString('zh-CN')
    });

    if (typeof renderAnniversaryCard === 'function') renderAnniversaryCard();
    if (typeof renderFootprintPage === 'function' &&
        !document.getElementById('view-footprint-page')?.classList.contains('hidden')) {
      renderFootprintPage();
    }
    refreshShowCardAfterProof(rerenderScope, ctx.drawerId);
    showToast('已保存并归档到「我的足迹」（重复保存会覆盖更新）');
  } catch (e) {
    toastError(e.message);
  }
}

function renderDistTags(distList) {
  return (distList || [])
    .filter(d => d.count > 0)
    .map(d => `<span class="text-[11px] px-2 py-0.5 rounded bg-white border border-slate-300 text-slate-800">${d.label} <strong>${d.pct}%</strong> (${d.count})</span>`)
    .join('');
}

function buildProofUploadButtonHTML(showKey, formPrefix, rerenderScope, drawerId, ctx, label) {
  const safeShowKey = String(showKey).replace(/['"<>]/g, '');
  const safeVenue = String(ctx.venue || '').replace(/['"<>]/g, '');
  const safeTitle = String(ctx.showTitle || '').replace(/['"<>]/g, '');
  const safeDate = String(ctx.showDate || '').replace(/['"<>]/g, '');
  const safeArtist = String(ctx.artist || 'ONER').replace(/['"<>]/g, '');
  const safeDrawer = String(drawerId || '').replace(/['"<>]/g, '');
  return `
    <label class="tour-action-btn cursor-pointer max-w-full" style="max-width:100%">
      <span class="truncate">${label || '核验票根并解锁评分'}</span>
      <input type="file" accept="image/*" class="hidden"
        onchange="handleTicketProofVerify(event, '${safeShowKey}', '${formPrefix}', '${rerenderScope}', {venue:'${safeVenue}', city:'${safeVenue}', showTitle:'${safeTitle}', showDate:'${safeDate}', artist:'${safeArtist}', drawerId:'${safeDrawer}'})" />
    </label>
  `;
}

function escapeSecurityText(v) {
  return String(v == null ? '' : v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// 演出期间：点选安检严格程度即存本机并立即回显
function pickSecurityLevel(showKey, formPrefix, level) {
  const rec = saveSecurityExperience(showKey, { level });
  const box = document.getElementById(`${formPrefix}-sec-detail`)?.closest('.p-3');
  if (box) {
    box.querySelectorAll('button[onclick^="pickSecurityLevel"]').forEach(btn => {
      const isHit = btn.textContent.trim() === level;
      btn.classList.toggle('is-active', isHit);
    });
  }
  const status = document.getElementById(`${formPrefix}-sec-status`);
  if (status) status.textContent = rec ? `已保存 · ${rec.updatedAt}` : '尚未填写，选择等级或输入详情后自动保存';
  refreshFootprintAfterSecurity(showKey);
}

// 演出期间：自定义安检详情实时保存（每次输入即写 localStorage）
function updateSecurityDetail(showKey, formPrefix, value) {
  const rec = saveSecurityExperience(showKey, { detail: value });
  const status = document.getElementById(`${formPrefix}-sec-status`);
  if (status) status.textContent = rec ? `已保存 · ${rec.updatedAt}` : '尚未填写，选择等级或输入详情后自动保存';
}

function refreshFootprintAfterSecurity(showKey) {
  if (typeof renderFootprintPage === 'function') renderFootprintPage();
}

// ================= 安检体验：云端公共投票（匿名聚合，无自由文本） =================
function escapeVoteText(v) {
  return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

const __securityVoteInflight = new Set();
async function hydrateSecurityVoteBlocks() {
  // 只在用户真正打开了某个场馆/详情浮窗时加载，绝不在列表初始化时遍历所有卡片发请求。
  const modal = document.getElementById('show-feature-modal');
  if (!modal || modal.classList.contains('hidden')) return;
  if (window.isSupabaseQuotaBlocked && window.isSupabaseQuotaBlocked()) return;
  const hosts = Array.from(modal.querySelectorAll('[data-security-vote]'));
  for (const host of hosts) {
    if (host.dataset.hydrating === '1' || host.dataset.ready === '1') continue;
    const key = host.dataset.showKey;
    if (!key) continue;
    if (__securityVoteInflight.has(key)) continue;
    __securityVoteInflight.add(key);
    host.dataset.hydrating = '1';
    let stats;
    try {
      stats = await fetchSecurityTagStats(key, host.dataset.venue || '');
    } catch (e) {
      stats = null;
    } finally {
      __securityVoteInflight.delete(key);
    }
    host.dataset.hydrating = '0';
    if (!document.body.contains(host)) continue;
    renderSecurityVoteBlock(host, stats || { counts: {}, myTags: getMySecurityTags(key), degraded: true });
  }
}

// 简约标签投票面板：一行一个胶囊，带实时人数；选中即高亮描边
// 仅管理员密码解锁后才渲染清空入口（普通访客完全看不到）
function isSecurityAdminUnlocked() {
  return typeof AppState !== 'undefined' && Boolean(AppState.isAdminPasswordVerified || AppState.isAdmin);
}

function renderSecurityVoteBlock(host, stats) {
  const key = host.dataset.showKey;
  const venue = host.dataset.venue || '';
  const counts = (stats && stats.counts) || {};
  const venueCounts = (stats && stats.venueCounts) || {};
  const myTags = (stats && Array.isArray(stats.myTags) && stats.myTags.length)
    ? stats.myTags
    : (typeof getMySecurityTags === 'function' ? getMySecurityTags(key) : []);
  const safeKey = escapeVoteText(key);
  const safeVenue = escapeVoteText(venue);
  const total = (stats && stats.total) || 0;
  const venueTotal = (stats && stats.venueTotal) || 0;
  const meta = (window.SECURITY_TAG_META && window.SECURITY_TAG_META.length)
    ? window.SECURITY_TAG_META
    : (window.SECURITY_VOTE_TAGS || []).map(t => ({ tag: t, emoji: '•' }));

  const adminUnlocked = isSecurityAdminUnlocked();
  const chips = meta.map(({ tag, emoji }) => {
    const on = myTags.includes(tag);
    const n = counts[tag] || 0;
    return `
      <button type="button" data-vote-inner
        onclick="toggleSecurityVoteTag('${safeKey}', '${safeVenue}', '${escapeVoteText(tag)}', event)"
        class="security-tag-chip ${on ? 'is-active' : ''}" aria-pressed="${on}">
        <span class="security-tag-label">${on ? '✓ ' : ''}${emoji} ${tag}</span>
        <span class="security-tag-count">${n}</span>
        ${(adminUnlocked && n > 0) ? `<span class="security-tag-admin-x" role="button" tabindex="0" title="管理员：清零该标签" onclick="clearSecurityVotesAsAdmin('${safeKey}', '${escapeVoteText(tag)}', event)">×</span>` : ''}
      </button>
    `;
  }).join('');

  const venueRef = (!total && venueTotal) ? `
    <div class="security-venue-ref">同场馆历史场次参考：${meta
      .filter(({ tag }) => (venueCounts[tag] || 0) > 0)
      .map(({ tag, emoji }) => `${emoji}${tag} ${venueCounts[tag]}`)
      .join(' · ')}</div>
  ` : '';

  const degradedHtml = stats && stats.degraded ? `
    <div class="security-sql-hint text-[11px] text-slate-500">云端投票暂时没能连上，稍后刷新页面再试试；本机的安检笔记照常保存。</div>
  ` : '';

  host.dataset.ready = '1';
  host.innerHTML = `
    <div class="security-vote-panel">
      <div class="security-vote-head">
        <span class="security-vote-title">安检体验 · 一键标签投票</span>
        <span class="security-vote-actions">
          <span class="security-vote-total">本场 <strong>${total}</strong> 票</span>
          ${adminUnlocked ? `<button type="button" class="security-admin-clear" title="仅管理员可见：清空该场次全部安检投票" onclick="clearSecurityVotesAsAdmin('${safeKey}', '', event)">🗑️ 清空本场投票</button>` : ''}
        </span>
      </div>
      <div class="security-tag-grid">${chips}</div>
      ${venueRef}
      <div class="security-vote-foot">匿名统计；再次点击可取消，同一设备始终只算 1 票。</div>
      ${degradedHtml}
    </div>
  `;
}

// 管理员清空本场 / 单个标签：二次确认 → 调 RPC → 清零本地已选并刷新面板
async function clearSecurityVotesAsAdmin(showKey, tag, event) {
  if (event && event.stopPropagation) event.stopPropagation();
  if (!isSecurityAdminUnlocked()) return toastError('需要先用管理员密码解锁');
  const label = tag ? `「${tag}」该场次` : '该场次';
  const tip = tag
    ? `确定要清零${label}的投票数据吗？此操作不可恢复。`
    : '确定要清空该场次的全部安检投票数据吗？此操作不可恢复。';
  if (!await confirmModal(tip, { okText: "清空投票", danger: true })) return;
  const res = await adminClearSecurityVotes(showKey, tag || null);
  if (!res.ok) {
    if (!res.cancel) toastError(`清空失败：${res.error}`);
    return;
  }
  await refreshAllSecurityVoteHosts(showKey);
  showToast(tag ? `已清零「${tag}」的投票` : '已清空本场安检投票');
}

async function refreshAllSecurityVoteHosts(showKey) {
  if (window.isSupabaseQuotaBlocked && window.isSupabaseQuotaBlocked()) return;
  const modal = document.getElementById('show-feature-modal');
  if (!modal || modal.classList.contains('hidden')) return;
  const hosts = Array.from(modal.querySelectorAll('[data-security-vote]'))
    .filter(h => !showKey || h.dataset.showKey === showKey);
  for (const host of hosts) {
    host.dataset.ready = '0';
    let stats;
    try {
      stats = await fetchSecurityTagStats(host.dataset.showKey, host.dataset.venue || '');
    } catch (e) {
      stats = null;
    }
    renderSecurityVoteBlock(host, stats || { counts: {}, myTags: [], degraded: true });
  }
}

async function toggleSecurityVoteTag(showKey, venue, tag, event) {
  if (event && event.stopPropagation) event.stopPropagation();
  const res = await toggleSecurityTag(showKey, venue, tag);
  await refreshAllSecurityVoteHosts(showKey);
  if (res && res.ok === false && res.error) {
    console.warn('安检标签投票云端写入失败（已保留本机状态）:', res.error);
  }
}

// 兼容旧的回调名（旧 DOM 缓存 / 历史内联 onclick）
function castSecurityVoteLevel(showKey, venue, level, event) {
  if (event && event.stopPropagation) event.stopPropagation();
  const mapped = level === '宽松放行' ? '安检宽松' : '安检严格';
  return toggleSecurityVoteTag(showKey, venue, mapped, event);
}

function castSecurityVoteTag(showKey, venue, tag, event) {
  return toggleSecurityVoteTag(showKey, venue, tag, event);
}

window.toggleSecurityVoteTag = toggleSecurityVoteTag;
window.castSecurityVoteLevel = castSecurityVoteLevel;
window.castSecurityVoteTag = castSecurityVoteTag;
window.refreshAllSecurityVoteHosts = refreshAllSecurityVoteHosts;

function buildVenueExperienceDrawerHTML(venueName, drawerId, formPrefix, showTitle, rerenderScope, meta = {}) {
  const cleanVenue = normalizeVenueKey(venueName) || '未命名场馆';
  const showKey = buildShowKey(cleanVenue, showTitle);
  const safeShowKey = showKey.replace(/['"<>]/g, '');
  const safeVenueAttr = cleanVenue.replace(/['"<>]/g, '');

  const verified = isShowTicketVerified(showKey);
  const stats = computeVenueExperienceStats(cleanVenue);
  const privateNotes = getPrivateShowNotes(showKey);
  const cloudStatus = getProofCloudStatus(showKey);
  const proofRecord = getVerifiedTicketMap()[showKey] || {};

  // 已提交的场次每次展开都尝试向云端对齐一次复核结果（只会升级为 approved）
  if (cloudStatus === 'pending') syncMyProofStatus(showKey);

  const ctx = {
    venue: cleanVenue,
    city: meta.city || cleanVenue,
    showTitle: String(showTitle || ''),
    showDate: meta.showDate || '',
    artist: meta.artist || 'ONER',
    drawerId
  };

  const escAttr = v => String(v == null ? '' : v).replace(/['"<>]/g, '');
  const safeCtxVenue = escAttr(cleanVenue);
  const safeCtxTitle = escAttr(ctx.showTitle);
  const safeCtxDate = escAttr(ctx.showDate);
  const safeCtxArtist = escAttr(ctx.artist);

  // 演出尚未结束（含连开期间）走「安检体验」；末场次日零点起自动切换为「场馆体验」
  const dateRange = getShowDateRange(ctx.showDate);
  // 只有「待开演 / 正在演出」的巡演卡片才有安检体验阶段；往日档案固定为场馆体验
  const showRunning = rerenderScope === 'archive' ? false : isShowStillRunning(ctx.showDate);
  const securityRecord = getSecurityExperience(showKey);

  const publicStatsHtml = stats.unlocked
    ? `
      <div class="p-3 rounded-xl bg-white border border-slate-300 space-y-3">
        <div class="flex items-center justify-between flex-wrap gap-1">
          <span class="font-bold text-slate-900">公共场馆客观体验聚合（已核验 ${stats.total} 条样本）</span>
          <span class="text-[10px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-300 font-semibold">样本 ≥ 5 已解锁</span>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div class="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
            <div class="text-[11px] text-slate-500">翻包/严检比例</div>
            <div class="text-lg font-bold text-slate-900 mt-0.5">${stats.bagCheckPct}% <span class="text-xs font-normal text-slate-500">(${stats.bagCheckCount}/${stats.total} 场次反馈开包检查)</span></div>
          </div>
          <div class="p-2.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
            <div class="text-[11px] text-slate-500">寄存方式分布</div>
            <div class="flex flex-wrap gap-1">${renderDistTags(stats.storageDist)}</div>
          </div>
        </div>

        <div class="space-y-1.5">
          <div class="text-[11px] font-semibold text-slate-700">安检排队耗时分布：</div>
          ${stats.queueDist.map(q => `
            <div class="flex items-center gap-2 text-[11px]">
              <span class="w-20 text-slate-600 shrink-0">${q.label}</span>
              <div class="flex-1 h-2 rounded-full bg-slate-200 overflow-hidden">
                <div class="h-full rounded-full" style="width:${q.pct}%;background:var(--fan-theme-solid,#334155)"></div>
              </div>
              <span class="w-16 text-right font-mono text-slate-700 shrink-0">${q.pct}% (${q.count})</span>
            </div>
          `).join('')}
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1 border-t border-slate-100">
          <div class="p-2.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
            <div class="text-[11px] font-semibold text-slate-700">场馆空调体感分布</div>
            <div class="flex flex-wrap gap-1">${renderDistTags(stats.acDist)}</div>
          </div>
          <div class="p-2.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
            <div class="text-[11px] font-semibold text-slate-700">座位间距/站席拥挤分布</div>
            <div class="flex flex-wrap gap-1">${renderDistTags(stats.spacingDist)}</div>
          </div>
          <div class="p-2.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
            <div class="text-[11px] font-semibold text-slate-700">视角遮挡与视线分布</div>
            <div class="flex flex-wrap gap-1">${renderDistTags(stats.viewDist)}</div>
          </div>
          <div class="p-2.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
            <div class="text-[11px] font-semibold text-slate-700">演出体验（声场/舞美/散场）</div>
            <div class="flex flex-wrap gap-1">${renderDistTags(stats.showExpDist)}</div>
          </div>
        </div>
      </div>
    `
    : `
      <div class="p-3 rounded-xl bg-white border border-dashed border-slate-300 text-xs text-slate-600">
        <strong>${safeVenueAttr}</strong> 公共客观评分聚合待解锁：当前已收集 <strong>${stats.total} / 5</strong> 条已核验票根样本，还差 <strong>${stats.remaining}</strong> 条即可公开展示客观统计分布（仅统计选项，不包含文字评语）。
      </div>
    `;

  const securityPanelHtml = `
    <div class="p-3 rounded-xl bg-white border border-slate-200 space-y-2.5 security-panel">
      <div class="flex items-center justify-between flex-wrap gap-1">
        <span class="font-bold text-slate-900 flex items-center gap-1.5 flex-wrap">
          演出期间安检体验
          <span class="text-[10px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-300 font-semibold">免票根核验</span>
        </span>
        <span class="text-[11px] text-slate-400">云端全员共享 + 本机私人备忘</span>
      </div>
      <p class="text-[11px] text-slate-500 leading-relaxed">本场仍在演出期间（${dateRange.startDate || ctx.showDate}${dateRange.endDate && dateRange.endDate !== dateRange.startDate ? ` ~ ${dateRange.endDate}` : ''}）。公共区只做四档投票与合规标签统计；私人笔记在散场次日起自动归档到「场馆体验」与「我的足迹」。</p>

      <div data-security-vote data-show-key="${safeShowKey}" data-venue="${safeCtxVenue}">
        <div class="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-500">⏳ 正在同步全场安检投票…</div>
      </div>

      <div>
        <label class="text-[11px] text-slate-500 block mb-1">我的私人安检笔记（仅本机保存，不公开 · 散场后自动归档至我的足迹）</label>
        <textarea id="${formPrefix}-sec-detail" rows="3"
          oninput="updateSecurityDetail('${safeShowKey}', '${formPrefix}', this.value)"
          onblur="refreshFootprintAfterSecurity('${safeShowKey}')"
          placeholder="仅自己可见：如翻包细节、寄存位置、入场排队时长、和朋友碰面的经验…"
          class="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white">${escapeSecurityText(securityRecord && securityRecord.detail)}</textarea>
      </div>
      <div class="text-[11px] text-slate-400" id="${formPrefix}-sec-status">${securityRecord ? `已保存 · ${escapeSecurityText(securityRecord.updatedAt)}` : '尚未填写，输入后自动保存'}</div>
    </div>
  `;

  const securityArchiveHtml = `
    <div class="p-3 rounded-xl bg-white border border-slate-300 space-y-1.5 security-panel">
      <div class="flex items-center justify-between flex-wrap gap-1">
        <span class="font-bold text-slate-900">演出期间安检体验归档</span>
        <span class="text-[10px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-300 font-semibold">本机笔记 + 云端统计</span>
      </div>
      ${securityRecord ? `
        <div class="flex items-center gap-1.5 flex-wrap text-[11px]">
          <span class="text-slate-500">我的严格程度：</span>
          <span class="px-2 py-0.5 rounded bg-slate-50 border border-slate-200 font-semibold text-slate-800">${escapeSecurityText(securityRecord.level || '未选择')}</span>
        </div>
        ${securityRecord.detail
          ? `<p class="whitespace-pre-line text-[11px] text-slate-700">📝 ${escapeSecurityText(securityRecord.detail)}</p>`
          : `<p class="text-[11px] text-slate-400">未填写私人安检笔记。</p>`}
        ${securityRecord.updatedAt ? `<div class="text-[10px] text-slate-400">记录时间：${escapeSecurityText(securityRecord.updatedAt)}</div>` : ''}
      ` : `<p class="text-[11px] text-slate-400">本场演出期间未留下个人安检笔记，可参考下方云端统计。</p>`}
      <div data-security-vote data-show-key="${safeShowKey}" data-venue="${safeCtxVenue}" class="pt-1"></div>
    </div>
  `;

  const lockedPanelHtml = `
    <div class="p-3 rounded-xl bg-white border border-slate-200 space-y-2.5">
      <div class="font-bold text-slate-900 flex items-center gap-1.5 flex-wrap">
        🔒 公开发布客观体验评分需先上传脱敏票根并通过审核
      </div>
      <p class="text-[11px] text-slate-500 leading-relaxed">请先涂抹掉票根/订单截图上的<strong>订单号、条形码、二维码、姓名与身份证号</strong>，仅保留场次信息。提交后进入「等待审核通过」锁定状态，审核通过前不开放任何评分入口。</p>
      <label class="block text-[11px] text-slate-500">署名昵称（选填，审核通过后登上首页感谢名单）
        <input id="${formPrefix}-proof-nickname" type="text" maxlength="16" autocomplete="nickname" placeholder="不填则匿名，最多 16 字"
          value="${escapeSecurityText(typeof getGuestNickname === 'function' ? getGuestNickname() : '')}"
          class="mt-1 w-full px-2 py-1.5 rounded-lg border border-slate-300 bg-white" />
      </label>
      <div class="flex justify-start">
        ${buildProofUploadButtonHTML(showKey, formPrefix, rerenderScope, drawerId, ctx, cloudStatus ? '重新上传脱敏票根' : '核验票根并解锁评分')}
      </div>
      ${cloudStatus === 'uploading' ? `<div class="text-[11px] text-slate-600">⏳ 正在上传脱敏票根…</div>` : ''}
      ${cloudStatus === 'pending' ? `<div class="text-[11px] text-slate-600">⏳ 已提交，等待审核通过（${proofRecord.submittedAt || '刚刚'}）。审核通过后本卡片会自动解锁评分。</div>` : ''}
      ${cloudStatus === 'rejected' ? `<div class="text-[11px] text-rose-600">⚠️ 审核未通过，请重新上传更清晰的脱敏票根。</div>` : ''}
      ${cloudStatus === 'upload-failed' ? `<div class="text-[11px] text-slate-600">⚠️ 上传未成功，评分仍保持锁定，请重新上传。</div>` : ''}
    </div>
  `;

  const scoringPanelHtml = `
    <div class="p-3 rounded-xl bg-white border border-slate-200 space-y-2.5">
      <div class="flex items-center justify-between flex-wrap gap-1">
        <span class="font-bold text-slate-900 flex items-center gap-1.5 flex-wrap">
          ✅ 脱敏票根已通过审核 · 可发布客观体验评分
          <span class="text-[10px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-300 font-semibold" title="脱敏票根已通过审核">🛡️ 已核验票根</span>
        </span>
        <span class="text-[11px] text-slate-500">保存后自动归档到「我的足迹」</span>
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <div>
          <label class="text-[11px] text-slate-500 block mb-1">💺 座位大区</label>
          <input id="${formPrefix}-seatarea" type="text" placeholder="如：内场A区 / 看台203" value="${String(proofRecord.area || '').replace(/"/g, '&quot;')}" class="w-full px-2 py-1.5 rounded-lg border border-slate-300 bg-white" />
        </div>
        <div>
          <label class="text-[11px] text-slate-500 block mb-1">⏱️ 安检排队耗时</label>
          <select id="${formPrefix}-queue" class="w-full px-2 py-1.5 rounded-lg border border-slate-300 bg-white">
            <option value="10分钟内">10分钟内（极快）</option>
            <option value="10-30分钟" selected>10-30分钟（正常）</option>
            <option value="30-60分钟">30-60分钟（较慢）</option>
            <option value="60分钟以上">60分钟以上（拥堵）</option>
          </select>
        </div>
        <div>
          <label class="text-[11px] text-slate-500 block mb-1">🎒 安检翻包强度</label>
          <select id="${formPrefix}-bag" class="w-full px-2 py-1.5 rounded-lg border border-slate-300 bg-white">
            <option value="strict">严格开包/查相机灯牌</option>
            <option value="light">仅过机/简单目视检查</option>
          </select>
        </div>
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-4 gap-2">
        <div>
          <label class="text-[11px] text-slate-500 block mb-1">🛅 现场寄存方式</label>
          <select id="${formPrefix}-storage" class="w-full px-2 py-1.5 rounded-lg border border-slate-300 bg-white">
            <option value="场馆自助寄存柜">场馆自助寄存柜</option>
            <option value="现场人工寄存处">现场人工寄存处</option>
            <option value="附近地铁/商圈寄存">附近地铁/商圈寄存</option>
            <option value="无寄存点（需轻装）">无寄存点（需轻装）</option>
          </select>
        </div>
        <div>
          <label class="text-[11px] text-slate-500 block mb-1">❄️ 场馆空调</label>
          <select id="${formPrefix}-ac" class="w-full px-2 py-1.5 rounded-lg border border-slate-300 bg-white">
            <option value="冷气很足">冷气很足（建议薄外套）</option>
            <option value="体感适中" selected>体感适中</option>
            <option value="偏闷热">偏闷热/空调弱</option>
          </select>
        </div>
        <div>
          <label class="text-[11px] text-slate-500 block mb-1">💺 座位间距/站席</label>
          <select id="${formPrefix}-spacing" class="w-full px-2 py-1.5 rounded-lg border border-slate-300 bg-white">
            <option value="前后排宽敞">前后排宽敞</option>
            <option value="常规间距" selected>常规间距</option>
            <option value="偏窄/站席拥挤">偏窄/站席拥挤</option>
          </select>
        </div>
        <div>
          <label class="text-[11px] text-slate-500 block mb-1">🔭 视角体验</label>
          <select id="${formPrefix}-view" class="w-full px-2 py-1.5 rounded-lg border border-slate-300 bg-white">
            <option value="无遮挡/视线通透">无遮挡/视线通透</option>
            <option value="视角尚可" selected>视角尚可</option>
            <option value="有立柱/栏杆/控台遮挡">有立柱/栏杆/控台遮挡</option>
          </select>
        </div>
        <div>
          <label class="text-[11px] text-slate-500 block mb-1">🎤 演出体验</label>
          <select id="${formPrefix}-showexp" class="w-full px-2 py-1.5 rounded-lg border border-slate-300 bg-white">
            <option value="声场清晰·舞美到位">声场清晰·舞美到位</option>
            <option value="声场/舞美正常" selected>声场/舞美正常</option>
            <option value="回声重/散场拥堵">回声重/散场拥堵</option>
          </select>
        </div>
      </div>

      <div>
        <label class="text-[11px] text-slate-500 block mb-1">📝 本场个人体验记录（随评分一起归档到足迹）</label>
        <textarea id="${formPrefix}-expnote" rows="2" placeholder="本场最想记下的细节：视线、声场、散场、和谁一起…" class="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"></textarea>
      </div>

      <div class="flex justify-start">
        <button type="button"
          onclick="submitVenueExperienceForm('${safeVenueAttr}', '${safeShowKey}', '${formPrefix}', '${rerenderScope}', {showTitle:'${String(showTitle || '').replace(/['"<>]/g, '')}', showDate:'${String(meta.showDate || '').replace(/['"<>]/g, '')}', artist:'${String(meta.artist || 'ONER').replace(/['"<>]/g, '')}', drawerId:'${String(drawerId || '').replace(/['"<>]/g, '')}'})"
          class="tour-action-btn font-semibold">
          保存体验评分并归档到足迹
        </button>
      </div>
    </div>
  `;

  const privateNotesHtml = `
    <div class="p-3 rounded-xl bg-white border border-slate-200 space-y-2">
      <div class="flex items-center justify-between flex-wrap gap-1">
        <span class="font-bold text-slate-900">🔒 我的私人观演评语（默认仅自己本机可见）</span>
        <span class="text-[11px] text-slate-400">仅存当前浏览器 · 绝不公开发布</span>
      </div>
      <div class="flex gap-1.5 security-note-row" data-enter-scope>
        <input id="${formPrefix}-priv-note" type="text" placeholder="记录仅自己看的观演感受、座位号细节、舞台回忆..." class="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white security-note-input" />
        <button type="button" data-enter-submit onclick="submitPrivateNoteForm('${safeShowKey}', '${formPrefix}', '${rerenderScope}', '${safeCtxVenue}', '${safeCtxTitle}', '${safeCtxDate}', '${safeCtxArtist}')" class="tour-action-btn shrink-0 security-note-submit">仅自己保存</button>
      </div>
      ${privateNotes.length
        ? `<div class="space-y-1.5 pt-1">
            ${privateNotes.map(n => `
              <div class="p-2 rounded-lg bg-slate-50 border border-slate-200 flex items-start justify-between gap-2">
                <div class="min-w-0">
                  <p class="text-xs text-slate-800 break-words">${n.text}</p>
                  <span class="text-[10px] text-slate-400">🔒 仅自己可见 · ${n.createdAt}</span>
                </div>
                <button type="button" onclick="removePrivateNoteItem('${safeShowKey}', ${n.id}, '${rerenderScope}')" class="text-[11px] text-slate-500 hover:text-slate-900 hover:underline shrink-0">删除</button>
              </div>
            `).join('')}
          </div>`
        : `<div class="text-[11px] text-slate-400">暂无私人评语（你可以随时写下仅自己可见的观演手账）。</div>`
      }
    </div>
  `;

  // 散场次日起：本机私人安检笔记自动归档到「我的足迹」对应场次（已有条目则覆盖更新）
  if (!showRunning && securityRecord && (securityRecord.detail || securityRecord.level) && ctx.showDate) {
    try {
      upsertFootprintEntry({
        showKey,
        title: ctx.showTitle || '',
        date: ctx.showDate,
        venue: cleanVenue,
        artist: ctx.artist,
        securityLevel: securityRecord.level || '',
        securityDetail: securityRecord.detail || '',
        securityUpdatedAt: securityRecord.updatedAt || ''
      });
    } catch (e) { /* 归档失败不影响面板展示 */ }
  }

  return `
    <div id="${drawerId}" data-footer-panel="venue" class="hidden p-3.5 rounded-xl bg-slate-50 border border-slate-300 text-xs space-y-3">
      ${showRunning
        ? `${securityPanelHtml}${privateNotesHtml}`
        : `${securityArchiveHtml}${publicStatsHtml}${verified ? scoringPanelHtml : lockedPanelHtml}${privateNotesHtml}`}
    </div>
  `;
}


function renderThemeQuickBar() {
  const bar = document.getElementById('tour-themes-bar');
  if (!bar) return;
  const themeMap = new Map();
  let festCount = 0;

  listAllShowRecords().forEach(({ item, isArchive }) => {
    if (isFestivalShow(item)) { festCount++; return; }
    const seriesKey = resolveShowSeriesKey(item, isArchive);
    const canonKey = canonicalSeriesKey(seriesKey);
    if (!canonKey) return;
    const entry = themeMap.get(canonKey) || { label: seriesKey, count: 0 };
    entry.count += 1;
    themeMap.set(canonKey, entry);
  });

  const seriesBtns = [];
  themeMap.forEach(entry => {
    if (entry.count >= 2) {
      const safe = String(entry.label).replace(/['"<>"]/g, '');
      seriesBtns.push(`<button type="button" data-theme="${safe}" onclick="openSeriesModal(this.dataset.theme)" class="text-xs px-2.5 py-1 rounded-full liquid-silver-btn font-medium theme-series-btn">${safe}（${entry.count}场）↗</button>`);
    }
  });
  const festBtn = festCount > 0
    ? `<button type="button" onclick="openSeriesModal('__ALL_FESTIVALS__')" class="text-xs px-2.5 py-1 rounded-full liquid-silver-btn font-medium theme-fest-btn">音乐节合集（${festCount}场）↗</button>`
    : '';
  const allBtns = [...seriesBtns, festBtn].filter(Boolean);
  if (!allBtns.length) { bar.innerHTML = ''; return; }
  const totalSeries = seriesBtns.length + (festCount > 0 ? 1 : 0);
  bar.innerHTML = `
    <button type="button" class="theme-collapse-toggle" aria-expanded="false" onclick="toggleThemeSeriesCollapse(this)">
      <span class="theme-collapse-summary">🏛️ 往季巡演与音乐节专题合集（共 ${totalSeries} 个系列）</span>
      <span class="theme-collapse-action">展开专题 ▾</span>
    </button>
    <div class="theme-collapse-body">${allBtns.join('')}</div>
  `;
}

// 桌面端 / 手机端通用：巡演专题胶囊折叠
function toggleThemeSeriesCollapse(btn) {
  const bar = document.getElementById('tour-themes-bar');
  if (!bar) return;
  const expanded = bar.classList.toggle('is-collapsed-open');
  const toggle = btn || bar.querySelector('.theme-collapse-toggle');
  if (toggle) toggle.setAttribute('aria-expanded', expanded ? 'true' : 'false');
  const action = bar.querySelector('.theme-collapse-action');
  if (action) action.textContent = expanded ? '收起 ▴' : '展开专题 ▾';
}
window.toggleThemeSeriesCollapse = toggleThemeSeriesCollapse;

function openSeriesModal(themeKey) {
  const isAllFest = themeKey === '__ALL_FESTIVALS__';
  // 聚合查询统一走 canonicalSeriesKey 匹配，单场（无 theme）与合集内演出都不会再漏掉。
  const matchFn = (item, isArchive) => isAllFest
    ? isFestivalShow(item)
    : isSameSeries(item, isArchive, themeKey);

  const sourceRecords = typeof getMergedShowRecords === 'function'
    ? getMergedShowRecords()
    : [
        ...AppState.cloudTickets.map(item => ({ item, isArchive: false })),
        ...AppState.cloudArchives.map(item => ({ item, isArchive: true }))
      ];
  const ended = item => typeof isShowEnded === 'function' && isShowEnded(item);
  const upcoming = sourceRecords
    .filter(({ item, isArchive }) => !isArchive && !ended(item) && matchFn(item, false))
    .map(({ item: u }) => ({
      status: '待开演', title: u.city || u.title, date: u.show_date, cloudId: u.cloudId, venue: u.venue,
      posterUrl: u.posterUrl, originalPosterUrl: u.originalPosterUrl || '', posterVersions: u.posterVersions || [], archivePosters: u.archivePosters || [],
      rescheduleHistoryText: u.rescheduleHistoryText || '', artist: u.artist,
      theme: u.theme || '', city: u.city || '',
      canceled: typeof isTourCancelled === 'function' && isTourCancelled(u),
      postponed: typeof isShowPostponed === 'function' && isShowPostponed(u),
      rescheduled: typeof isShowRescheduled === 'function' && isShowRescheduled(u),
      rescheduleNote: typeof getShowRescheduleNote === 'function' ? getShowRescheduleNote(u) : '',
      statusNote: u.statusNote || u.status_note || u.cancelNote || u.cancel_note || ''
    }));
  const past = sourceRecords
    .filter(({ item, isArchive }) => (isArchive || ended(item)) && matchFn(item, isArchive))
    .map(({ item: p }) => ({
      status: '已落幕', title: p.title || p.city, date: p.showDate || p.show_date, showTime: p.showTime,
      cloudId: p.cloudId, venue: p.venue, posterUrl: p.posterUrl, originalPosterUrl: p.originalPosterUrl || '', posterVersions: p.posterVersions || [],
      archivePosters: p.archivePosters || [], rescheduleHistoryText: p.rescheduleHistoryText || '', artist: p.artist,
      theme: p.theme || '', city: p.city || '',
      canceled: typeof isTourCancelled === 'function' && isTourCancelled(p),
      postponed: typeof isShowPostponed === 'function' && isShowPostponed(p),
      rescheduled: typeof isShowRescheduled === 'function' && isShowRescheduled(p),
      rescheduleNote: typeof getShowRescheduleNote === 'function' ? getShowRescheduleNote(p) : '',
      statusNote: p.statusNote || p.status_note || p.cancelNote || p.cancel_note || ''
    }));
  const stops = [...upcoming, ...past].sort(compareShowChronology);

  document.getElementById('series-modal-title').textContent = isAllFest ? '全部音乐节时光纪念册' : `${themeKey} · 系列专题档案`;
  document.getElementById('series-modal-sub').textContent = `共自动聚合 ${stops.length} 场演出记录（同主题同城市多版海报已合并，点击海报可查看大图）`;
  document.getElementById('series-modal-body').innerHTML = `
    <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
      ${stops.map(s => {
        const displayTitle = typeof formatShowTitle === 'function' ? formatShowTitle(s, s.title) : s.title;
        const safeTitle = String(displayTitle || '').replace(/['"<>]/g, '');
        return `
          <div class="p-3 rounded-xl bg-white border border-slate-200 flex gap-3 text-xs">
            <div class="series-poster-box poster-square-box tour-poster-wrap shrink-0${s.canceled ? ' is-cancelled' : ''}">
              ${(typeof posterSrcFor === 'function' ? posterSrcFor(s, s.posterUrl) : s.posterUrl) ? `<img src="${(typeof posterSrcFor === 'function' ? posterSrcFor(s, s.posterUrl) : s.posterUrl)}" alt="${safeTitle}" data-cap="${safeTitle} · 海报" data-original-poster="${attrEsc(s.originalPosterUrl || '')}" data-reschedule-info="${attrEsc(typeof buildRescheduleInfoText === 'function' ? buildRescheduleInfoText(s) : '')}" ${(typeof posterAttrsFor === 'function' ? posterAttrsFor(s, s.posterUrl, stops.indexOf(s)) : posterImgAttrs(s.posterUrl, stops.indexOf(s)))} onload="this.classList.add(&#39;is-loaded&#39;)" onerror="handlePosterImageError(this)" onclick="event.stopPropagation(); openPosterLightbox(this.dataset.hdSrc || this.src, this.dataset.cap, this.dataset.originalPoster, undefined, this.dataset.rescheduleInfo)" class="cursor-zoom-in" />` : `<div class="w-full h-full flex items-center justify-center text-[10px] text-slate-400">ONER</div>`}
              ${s.canceled ? '<span class="poster-cancelled-stamp">已取消</span>' : (s.rescheduled ? '<span class="poster-rescheduled-stamp">已改期</span>' : '')}
            </div>
            <div class="min-w-0 flex-1 space-y-1">
              ${(() => {
                const saved = typeof findFootprintIndex === 'function' && findFootprintIndex({
                  showKey: typeof buildShowKey === 'function' ? buildShowKey(s.venue, safeTitle) : '',
                  title: safeTitle,
                  date: s.date,
                  venue: s.venue
                }) >= 0;
                return `<div class="series-card-top">
                  <span class="series-artist-badge text-[10px] px-1.5 py-0.5 rounded text-white font-semibold shrink-0" style="background:${(ARTIST_COLORS[s.artist] || ARTIST_COLORS['ONER']).bg}">${String(s.artist || 'ONER')}</span>
                  <div class="series-card-top-actions">
                    ${s.canceled
                      ? `<span class="tour-status-badge is-cancelled">🚫 已取消</span>`
                      : (s.rescheduled
                        ? `<span class="show-status-chip show-status-chip--rescheduled">🔄 已改期${s.status === '已落幕' ? ' · 已落幕' : ''}</span>`
                        : (s.postponed
                          ? `<span class="show-status-chip show-status-chip--postponed">⏳ 已延期</span>`
                          : `<span class="series-status-chip text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 shrink-0">${s.status}</span>`))}
                    ${s.canceled ? '' : `<button type="button" title="添加或查看该场足迹" onclick="event.stopPropagation(); recordFootprintFromShow('${safeTitle}', '${s.date}', '${String(s.venue || '').replace(/['"<>]/g, '')}', '${String(s.artist || 'ONER').replace(/['"<>]/g, '')}')" class="plan-chip footprint-chip ${saved ? 'is-active' : ''}">${saved ? '✓ 已点亮' : '+ 足迹'}</button>`}
                    ${typeof tourPosterHistoryButtonHtml === 'function' ? tourPosterHistoryButtonHtml(s, safeTitle, 'plan-chip') : ''}
                  </div>
                </div>`;
              })()}
              <span class="font-bold text-slate-900 block">${safeTitle}</span>
              <p class="text-slate-500">🗓️ ${s.date}${!s.canceled && s.showTime ? ` ${s.showTime}` : ''}</p>
              ${s.canceled && typeof getShowCancelNote === 'function' && getShowCancelNote(s) ? `<p class="show-cancel-note">📝 ${attrEsc(getShowCancelNote(s))}</p>` : ''}
              ${s.rescheduleNote ? `<div class="tour-reschedule-origin"><span class="tour-reschedule-origin-pill" title="${String(s.rescheduleNote).replace(/"/g, '&quot;')}">🕒 ${/^原定/.test(s.rescheduleNote) ? s.rescheduleNote : `原定 ${s.rescheduleNote}`}</span></div>` : ''}
              ${typeof tourReschedulePillHtml === 'function' ? tourReschedulePillHtml(s) : ''}
              ${s.venue ? `<p class="text-slate-500 truncate meta-expandable series-venue-row" data-full-text="${String(s.venue).replace(/"/g, '&quot;')}" title="${String(s.venue).replace(/"/g, '&quot;')}">📍 ${String(s.venue)}<span class="venue-copy-ico" aria-hidden="true">📋</span></p>` : ''}
            </div>
          </div>
        `;
      }).join('')}
    </div>
  `;
  document.getElementById('series-detail-modal').classList.remove('hidden');
}

// 专题档案弹窗：关闭时解除滚动锁定并恢复原位置
function closeSeriesModal() {
  const modal = document.getElementById('series-detail-modal');
  if (!modal || modal.classList.contains('hidden')) return;
  modal.classList.add('hidden');
  if (typeof window.syncBodyScrollLock === 'function') window.syncBodyScrollLock();
}
window.closeSeriesModal = closeSeriesModal;

document.addEventListener('keydown', e => {
  if (e.key === 'Escape') closeSeriesModal();
});

function syncOpenBuddyModalAfterPrefChange() {
  if (!featureModalCtx || !featureModalCtx.panel || featureModalCtx.panel.dataset.footerPanel !== 'buddy') return;
  const oldPanel = featureModalCtx.panel;
  const cloudId = String(oldPanel.dataset.buddyCard || '');
  const modal = document.getElementById('show-feature-modal');
  const body = modal && modal.querySelector('#feature-body');
  if (!cloudId || !body || (modal && modal.classList.contains('hidden'))) return;

  const savedPlatform = oldPanel.querySelector(`#buddy-platform-${cloudId}`)?.value || '';
  const savedContact = oldPanel.querySelector(`#buddy-contact-${cloudId}`)?.value || '';
  const savedMaterial = oldPanel.querySelector(`#buddy-material-${cloudId}`)?.value || '';

  const candidates = Array.from(document.querySelectorAll(`[data-buddy-card="${cloudId}"]`)).filter(el => el !== oldPanel && !body.contains(el));
  const freshPanel = candidates[0] || null;
  if (!freshPanel) return;

  if (featureModalCtx.observer) {
    try { featureModalCtx.observer.disconnect(); } catch (e) { /* ignore */ }
  }
  const prevScroll = body.scrollTop;
  const nextParent = freshPanel.parentNode;
  const nextAnchor = freshPanel.nextSibling;
  body.innerHTML = '';
  freshPanel.classList.remove('hidden');
  freshPanel.classList.add('feature-panel');
  body.appendChild(freshPanel);
  stripDuplicateFeatureHeading(freshPanel);
  featureModalCtx.panel = freshPanel;
  featureModalCtx.parent = nextParent;
  featureModalCtx.anchor = nextAnchor;
  try {
    const observer = new MutationObserver(() => stripDuplicateFeatureHeading(freshPanel));
    observer.observe(freshPanel, { childList: true, subtree: true });
    featureModalCtx.observer = observer;
  } catch (e) { /* ignore */ }

  const platEl = freshPanel.querySelector(`#buddy-platform-${cloudId}`);
  if (platEl && savedPlatform) platEl.value = savedPlatform;
  const contactEl = freshPanel.querySelector(`#buddy-contact-${cloudId}`);
  if (contactEl && savedContact) contactEl.value = savedContact;
  const matEl = freshPanel.querySelector(`#buddy-material-${cloudId}`);
  if (matEl && savedMaterial) matEl.value = savedMaterial;

  if (typeof renderBuddyPanel === 'function') renderBuddyPanel(cloudId);
  body.scrollTop = prevScroll;
}

function changeBuddyBiasMode(mode, event) {
  if (event && event.stopPropagation) event.stopPropagation();
  const patch = { biasType: mode };
  const cur = getFanPrefState();
  if (mode === 'solo') {
    if (cur.biasMembers.includes('ONER') || cur.biasMembers.length === 0) {
      patch.biasMembers = ['岳岳'];
    } else if (cur.biasMembers.length > 1) {
      patch.biasMembers = [cur.biasMembers[0]];
    }
  } else if (mode === 'cp') {
    let next = cur.biasMembers.filter(m => m !== 'ONER');
    if (next.length < 2) {
      if (next[0] === '灵超') next = ['木子洋', '灵超'];
      else if (next[0] === '岳岳') next = ['木子洋', '岳岳'];
      else next = ['木子洋', '岳岳'];
    }
    patch.biasMembers = next.slice(0, 2);
  } else if (mode === 'group') {
    patch.biasMembers = ['ONER'];
  }
  saveFanPrefState(patch);
  syncOpenBuddyModalAfterPrefChange();
}

function selectBuddyCpPair(m1, m2, event) {
  if (event && event.stopPropagation) event.stopPropagation();
  saveFanPrefState({ biasType: 'cp', biasMembers: [m1, m2] });
  syncOpenBuddyModalAfterPrefChange();
}
window.selectBuddyCpPair = selectBuddyCpPair;

function toggleBuddySoloMember(memberName, event) {
  if (event && event.stopPropagation) event.stopPropagation();
  const cur = getFanPrefState();
  let next = [...cur.biasMembers].filter(m => m !== 'ONER');
  const idx = next.indexOf(memberName);
  
  if (idx >= 0) {
    if (cur.biasType !== 'group' && next.length <= 1) return;
    next.splice(idx, 1);
  } else {
    if (cur.biasType === 'solo') {
      next = [memberName];
    } else if (cur.biasType === 'cp') {
      if (next.length >= 2) next.shift();
      next.push(memberName);
    } else {
      next.push(memberName);
    }
  }
  saveFanPrefState({ biasMembers: next });
  syncOpenBuddyModalAfterPrefChange();
}

// 预设搭子标签
const PRESET_BUDDY_TAGS = ['看台邻座', '内场同区', '散场拼车', '酒店拼房', '同城出发', '场馆外打卡', 'i人互拍', '一起喊应援', '🎁 互换物料'];
window.activeBuddyTagFilter = window.activeBuddyTagFilter || {};
if (!window.selectedBuddyTags) window.selectedBuddyTags = {};

function toggleBuddyPresetTag(cloudId, tag, event) {
  if (event && typeof event.stopPropagation === 'function') event.stopPropagation();
  if (event && event.preventDefault) event.preventDefault();
  if (!window.selectedBuddyTags[cloudId]) window.selectedBuddyTags[cloudId] = [];
  const tags = window.selectedBuddyTags[cloudId];
  const idx = tags.indexOf(tag);
  if (idx >= 0) tags.splice(idx, 1);
  else tags.push(tag);

  // 只更新当前这一组标签按钮，绝不触发整张卡片重绘（否则展开态会被重置）
  const trigger = event && (event.currentTarget || event.target);
  const host = trigger && trigger.closest ? trigger.closest('[data-buddy-tag-group]') : null;
  const on = tags.includes(tag);
  if (host) {
    host.querySelectorAll('[data-buddy-tag]').forEach(btn => {
      const isOn = tags.includes(btn.dataset.buddyTag);
      btn.classList.toggle('colored-pill', isOn);
      btn.classList.toggle('is-active', isOn);
      btn.style.background = isOn ? getBuddyTheme() : '';
      btn.setAttribute('aria-pressed', String(isOn));
    });
    const wrap = document.getElementById(`buddy-material-wrap-${cloudId}`);
    if (wrap) wrap.classList.toggle('hidden', !tags.includes('🎁 互换物料'));
    return;
  }
  // 没有事件上下文时的兜底：重绘但恢复展开态
  renderTourCards();
}

function getMergedBuddyEntries(cloudId) {
  const local = getBuddyListByShow(cloudId);
  const cloud = window.buddyCloudCache[cloudId] || [];
  const cloudIds = new Set(cloud.map(x => String(x.id)));
  return [...cloud, ...local.filter(x => !cloudIds.has(String(x.id)))];
}

function isBuddyOwner(entry) {
  const owner = String((entry && (entry.deviceId || entry.ownerId)) || '');
  return Boolean(owner) && owner === String(getDeviceId());
}

function escapeBuddyText(v) {
  return String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function renderBuddyContactRow(label, value) {
  if (!value) return '';
  const safe = escapeBuddyText(value);
  return `<div class="flex items-center gap-1.5 text-[10px] text-slate-600">
    <span class="shrink-0">${label}</span>
    <span class="font-mono break-all">${safe}</span>
    <button type="button" onclick="copyBuddyContact('${safe}', event)" class="tour-action-btn tour-action-btn--mini shrink-0">复制</button>
  </div>`;
}

function renderBuddyOwnerRequests(b) {
  const state = buddyStateFor(b.id);
  const reqs = state.ownerRequests || [];
  if (!reqs.length) return '';
  return `
    <div class="mt-1.5 pt-1.5 border-t border-slate-100 space-y-1.5">
      <div class="text-[10px] font-semibold text-slate-500">📨 收到的互换申请（${reqs.length}）</div>
      ${reqs.map(r => `
        <div class="p-2 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
          <div class="flex items-center justify-between gap-1.5">
            <span class="text-[10px] font-semibold text-slate-700">${escapeBuddyText(r.requesterNickname)}</span>
            <span class="text-[9px] text-slate-400">${escapeBuddyText(r.createdAt)}</span>
          </div>
          ${r.note ? `<div class="text-[10px] text-slate-500">备注：${escapeBuddyText(r.note)}</div>` : ''}
          ${r.status === 'accepted'
            ? `<div class="space-y-1 pt-0.5">
                 ${renderBuddyContactRow('对方：', r.contact || '对方未填写')}
                 ${renderBuddyContactRow('我的：', state.myContact || '')}
               </div>`
            : `<div class="flex items-center justify-between gap-1.5 pt-0.5">
                 <span class="text-[9px] text-slate-400">同意后才会互相展示联系方式</span>
                 <button type="button" onclick="acceptBuddyRequestUI('${b.id}', '${r.id}', event)" class="tour-action-btn tour-action-btn--mini shrink-0">✅ 同意并互换</button>
               </div>`}
        </div>
      `).join('')}
    </div>
  `;
}

// 按标签关键词匹配成员应援色：双人/CP 用双色渐变，单人用单人应援色，团粉用 ONER 红
function getBuddyLabelTheme(b) {
  const text = `${b.biasLabel || ''} ${(b.memberTags || []).join(' ')} ${b.fandomType || ''}`;
  const validMembers = ['岳岳', '木子洋', '灵超'];
  const picked = [];
  (Array.isArray(b.memberTags) ? b.memberTags : []).forEach(name => {
    if (validMembers.includes(name) && !picked.includes(name)) picked.push(name);
  });
  validMembers
    .map(name => ({ name, idx: text.indexOf(name) }))
    .filter(item => item.idx >= 0)
    .sort((a, b2) => a.idx - b2.idx)
    .forEach(item => {
      if (!picked.includes(item.name)) picked.push(item.name);
    });
  if (picked.length >= 2) {
    const c1 = typeof getMemberHex === 'function' ? getMemberHex(picked[0]) : '#9C73EF';
    const c2 = typeof getMemberHex === 'function' ? getMemberHex(picked[1]) : '#F90092';
    const bg = typeof buildCpGradient === 'function'
      ? buildCpGradient(picked[0], picked[1])
      : `linear-gradient(135deg, ${c1} 38%, ${c2} 62%)`;
    return { bg, solid: c1 };
  }
  if (picked.length === 1) {
    const m = picked[0];
    if (m === '灵超') return { bg: 'linear-gradient(135deg, #32B5E1 0%, #1D8FB8 100%)', solid: '#32B5E1' };
    if (m === '木子洋') return { bg: 'linear-gradient(135deg, #F90092 0%, #C20071 100%)', solid: '#F90092' };
    if (m === '岳岳') return { bg: 'linear-gradient(135deg, #9C73EF 0%, #7447D6 100%)', solid: '#9C73EF' };
  }
  if (text.includes('ONER') || text.includes('团粉')) {
    const oner = (typeof ARTIST_COLORS !== 'undefined' && ARTIST_COLORS['ONER']) || { bg: 'linear-gradient(135deg, #DD0514 0%, #8D0D0E 100%)', hex: '#DD0514' };
    return { bg: oner.bg, solid: oner.hex };
  }
  const fallback = b.theme || '#64748b';
  const solid = fallback.includes('gradient') ? (fallback.match(/#[A-Za-z0-9]{3,6}/)?.[0] || '#64748b') : fallback;
  return { bg: fallback, solid };
}

function renderBuddyEntryCard(cloudId, b, canManage) {
  const labelTheme = getBuddyLabelTheme(b);
  const bTheme = labelTheme.bg;
  const themeSolid = labelTheme.solid;
  const who = (b.nickname ? `${b.nickname} · ` : '') + (b.fandomType || '');
  const state = buddyStateFor(b.id);
  const myReq = state.myRequest;

  let actionHtml = '';
  if (canManage && b.isClaimed === false) {
    actionHtml = `
      <div class="flex flex-col items-end gap-1 shrink-0">
        <button type="button" onclick="claimBuddyOwnership('${cloudId}', '${b.id}', event)" class="tour-action-btn tour-action-btn--mini">认领</button>
        <span class="text-[10px] text-slate-400">旧帖·认领后可管理</span>
      </div>`;
  } else if (canManage) {
    actionHtml = `
      <div class="flex flex-col gap-1 shrink-0">
        <button type="button" onclick="withdrawBuddyIntent('${cloudId}', '${b.id}', event)" class="tour-action-btn tour-action-btn--mini">撤销</button>
        <button type="button" onclick="markBuddyFound('${cloudId}', '${b.id}', event)" class="tour-action-btn tour-action-btn--mini">已找到</button>
      </div>`;
  } else if (myReq && myReq.status === 'accepted') {
    actionHtml = `<div class="shrink-0">${renderBuddyContactRow('对方：', state.publisherContact || '')}</div>`;
  } else if (myReq && myReq.status === 'pending') {
    actionHtml = `<span class="text-[10px] text-slate-400 shrink-0">⏳ 等待对方同意</span>`;
  } else {
    actionHtml = `<button type="button" onclick="openBuddyRequestModal('${b.id}', '${cloudId}', event)" class="tour-action-btn tour-action-btn--mini shrink-0">👋 申请互换联系方式</button>`;
  }

  const adminDeleteBtn = (typeof AppState !== 'undefined' && AppState.isAdminPasswordVerified)
    ? `<button type="button" onclick="adminDeleteBuddyCard('${b.id}', '${cloudId}', event)"
         class="text-[10px] px-2 py-0.5 rounded-md bg-rose-600 text-white font-semibold shrink-0">管理员删除</button>`
    : '';

  return `
    <div class="p-2.5 rounded-xl bg-white border transition-all hover:shadow-md"
      style="border-color: ${themeSolid}22">
      <div class="flex items-start justify-between gap-2">
        <div class="space-y-1.5 min-w-0">
          <div class="flex items-center gap-1.5 flex-wrap">
            <span class="px-2 py-0.5 rounded-md text-white text-[10px] font-bold" style="background: ${bTheme}">${b.biasLabel}</span>
            ${(b.tags || []).map(tg => `
              <span class="px-2 py-0.5 rounded-full border border-slate-200 bg-slate-100/80 text-slate-600 text-[10px] font-medium">#${tg}</span>
            `).join('')}
            <span class="text-[10px] text-slate-400">${who}${who ? ' · ' : ''}${b.createdAt || ''}</span>
          </div>
        </div>
        ${actionHtml}
      </div>
      ${b.note ? `<p class="mt-1.5 text-[11px] leading-relaxed text-slate-600 break-words">💬 ${String(b.note).replace(/[<>]/g, '')}</p>` : ''}
      ${adminDeleteBtn ? `<div class="pt-1.5 flex justify-end">${adminDeleteBtn}</div>` : ''}
      ${canManage ? renderBuddyOwnerRequests(b) : ''}
    </div>
  `;
}

function getBuddyTagFilter(cloudId) {
  return (window.activeBuddyTagFilter && window.activeBuddyTagFilter[cloudId]) || 'all';
}

function setBuddyTagFilter(cloudId, tag, event) {
  if (event && event.stopPropagation) event.stopPropagation();
  window.activeBuddyTagFilter = window.activeBuddyTagFilter || {};
  window.activeBuddyTagFilter[cloudId] = tag || 'all';
  const host = document.querySelector(`[data-buddy-list="${cloudId}"]`);
  const panel = host && host.closest('[data-buddy-card]');
  if (panel) {
    panel.querySelectorAll('.buddy-filter-chip').forEach(chip => {
      const on = chip.textContent.trim() === (tag === 'all' ? '全部' : tag);
      chip.classList.toggle('is-active', on);
    });
  }
  renderBuddyPanel(cloudId);
}

// 对当前访客而言是否已匹配：我发出的申请被同意，或我发布的卡已有同意的申请
// 发布者若还有待处理申请，则继续留在主列表，方便先处理完再收起
function isBuddyMatchedForViewer(b) {
  const state = buddyStateFor(b.id);
  if (state.myRequest && state.myRequest.status === 'accepted') return true;
  if (isBuddyOwner(b)) {
    const reqs = state.ownerRequests || [];
    if (reqs.some(r => r.status === 'accepted')) {
      return !reqs.some(r => r.status === 'pending');
    }
  }
  return false;
}

function rememberBuddyMatchedFold(cloudId, open) {
  window.buddyMatchedFoldOpen = window.buddyMatchedFoldOpen || {};
  window.buddyMatchedFoldOpen[cloudId] = !!open;
}

function renderBuddyListHtml(cloudId) {
  const all = getMergedBuddyEntries(cloudId);
  const filter = getBuddyTagFilter(cloudId);
  const entries = filter === 'all' ? all : all.filter(b => (b.tags || []).includes(filter));
  if (!entries.length) {
    return `<div class="p-4 rounded-xl bg-white border border-dashed border-slate-300 text-[11px] text-slate-400 text-center">${all.length ? '本场暂时还没有这类意向，换个筛选看看～' : '选中上方预设标签，即可一键生成你的同场搭子卡片。'}</div>`;
  }
  const activeEntries = entries.filter(b => !isBuddyMatchedForViewer(b));
  const matchedEntries = entries.filter(b => isBuddyMatchedForViewer(b));
  const cardHtml = list => list.map(b => renderBuddyEntryCard(cloudId, b, isBuddyOwner(b))).join('');

  const activeHtml = activeEntries.length
    ? cardHtml(activeEntries)
    : `<div class="p-3 rounded-xl bg-white border border-dashed border-slate-300 text-[11px] text-slate-400 text-center">本场暂时没有进行中的搭子${matchedEntries.length ? '，已匹配的收在下方折叠区。' : '。'}</div>`;

  if (!matchedEntries.length) return activeHtml;

  const foldOpen = !!(window.buddyMatchedFoldOpen && window.buddyMatchedFoldOpen[cloudId]);
  const foldHtml = `
    <details class="buddy-matched-fold"${foldOpen ? ' open' : ''} ontoggle="rememberBuddyMatchedFold('${cloudId}', this.open)">
      <summary class="buddy-matched-summary">
        <span>🤝 已匹配的搭子</span>
        <span class="buddy-matched-count">${matchedEntries.length}</span>
        <span class="buddy-matched-hint">联系方式已互换 · 点开查看</span>
      </summary>
      <div class="space-y-1.5 pt-2">${cardHtml(matchedEntries)}</div>
    </details>`;
  return activeHtml + foldHtml;
}

function renderBuddyPanel(cloudId) {
  const host = document.querySelector(`[data-buddy-list="${cloudId}"]`);
  if (host) host.innerHTML = renderBuddyListHtml(cloudId);
  const count = document.querySelector(`[data-buddy-count="${cloudId}"]`);
  if (count) count.textContent = String(getMergedBuddyEntries(cloudId).length);
}

function resetBuddyTagButtons(cloudId) {
  const group = document.querySelector(`[data-buddy-card="${cloudId}"] [data-buddy-tag-group]`);
  if (!group) return;
  group.querySelectorAll('[data-buddy-tag]').forEach(btn => {
    btn.classList.remove('colored-pill', 'is-active');
    btn.style.background = '';
    btn.setAttribute('aria-pressed', 'false');
  });
}

async function loadBuddyRequestStates(cloudId) {
  const entries = getMergedBuddyEntries(cloudId).filter(b => !String(b.id).startsWith('tmp-'));
  for (const b of entries.slice(0, 30)) {
    if (isBuddyOwner(b)) {
      const reqs = await fetchBuddyRequests(b.id, b.deviceId || b.ownerId);
      if (reqs.some(r => r.status === 'accepted')) {
        const state = buddyStateFor(b.id);
        if (!state.myContact) state.myContact = await fetchBuddyContact(b.id);
      }
    } else {
      await fetchMyBuddyRequest(b.id);
    }
  }
}

async function refreshBuddyPanel(cloudId) {
  renderBuddyPanel(cloudId);
  const list = await fetchBuddyIntents(cloudId);
  if (list) {
    renderBuddyPanel(cloudId);
    await loadBuddyRequestStates(cloudId);
    renderBuddyPanel(cloudId);
  }
}

function openBuddyRequestModal(buddyId, eventId, event) {
  if (event && event.stopPropagation) event.stopPropagation();
  if (typeof openBuddyRequestDialog === 'function') {
    openBuddyRequestDialog(buddyId, eventId);
    return;
  }
  toastError('申请弹窗暂不可用，请刷新页面重试');
}

function openBuddyRequestDialog(buddyId, eventId) {
  window.buddyRequestTarget = { buddyId: String(buddyId), eventId: String(eventId) };
  const modal = document.getElementById('buddy-request-modal');
  if (!modal) { toastError('申请弹窗缺失，请刷新页面'); return; }
  modal.classList.remove('hidden');
  const note = document.getElementById('buddy-req-note');
  if (note) { note.value = ''; setTimeout(() => note.focus(), 30); }
  const contact = document.getElementById('buddy-req-contact');
  if (contact) contact.value = '';
}

async function submitBuddyRequestFromModal() {
  const target = window.buddyRequestTarget || {};
  if (!target.buddyId) return;
  if (typeof window.onerlandReadOnlyGate === 'function' && window.onerlandReadOnlyGate('找搭子')) return;
  if (typeof window.hasAuthenticatedUserSession === 'function' && !window.hasAuthenticatedUserSession()) {
    if (typeof window.showStatusDialog === 'function') {
      window.showStatusDialog('需要登录', '提交搭子互换申请需先登录账号，云端将同步执行 RLS 权限校验。', {
        code: 'FORBIDDEN',
        actionLabel: '去登录',
        onAction: () => { if (typeof window.openUserAuthModal === 'function') window.openUserAuthModal(); }
      });
    } else {
      toastError('请先登录账号后再申请搭子');
    }
    return;
  }
  const noteEl = document.getElementById('buddy-req-note');
  const contactEl = document.getElementById('buddy-req-contact');
  const note = (noteEl ? noteEl.value : '').trim();

  const entry = getMergedBuddyEntries(target.eventId).find(x => String(x.id) === String(target.buddyId));
  if (!entry) return toastError('该搭子信息已失效，请刷新后重试');

  // 同一设备对同一条搭子只能申请一次（先判重，再校验表单内容）
  const state = buddyStateFor(entry.id);
  if (state.myRequest && (state.myRequest.status === 'pending' || state.myRequest.status === 'accepted')) {
    return toastError('你已申请过该搭子，请等待对方处理，无需重复提交');
  }
  const fresh = await fetchMyBuddyRequest(entry.id);
  if (fresh && (fresh.status === 'pending' || fresh.status === 'accepted')) {
    return toastError('你已申请过该搭子，请等待对方处理，无需重复提交');
  }

  const cooldownKey = `request:${entry.id}`;
  const waitLeft = getBuddyCooldownLeft(cooldownKey);
  if (waitLeft > 0) return toastError(`申请太频繁，请 ${waitLeft} 秒后再试`);

  const platformEl = document.getElementById('buddy-req-platform');
  const platform = platformEl ? platformEl.value : '微信号';
  const accountId = (contactEl ? contactEl.value : '').trim().slice(0, 30);
  const check = validateBuddyContactInfo(accountId);
  if (!check.ok) return toastError(check.reason);
  const contact = `${platform}：${accountId}`;

  const res = await sendBuddyRequest(entry, note, contact, { eventId: target.eventId });
  if (!res.ok) {
    if (res.reason === 'self') return toastError('这是你自己发布的搭子信息');
    const detailLine = res.detail ? `\n具体原因：${res.detail}` : '';
    console.warn('[buddy_requests] 提交失败', res.detail || res.reason, res.sent);
    return toastError(`申请提交失败（${res.reason}）${detailLine}\n请检查 supabase 表字段后重试`, 5000);
  }
  markBuddyCooldown(cooldownKey);
  document.getElementById('buddy-request-modal')?.classList.add('hidden');
  if (noteEl) noteEl.value = '';
  if (contactEl) contactEl.value = '';
  renderBuddyPanel(target.eventId);
  showToast('申请已发送，等待对方同意');
}

async function adminDeleteBuddyCard(buddyId, eventId, event) {
  if (event && event.stopPropagation) event.stopPropagation();
  if (typeof AppState === 'undefined' || !AppState.isAdminPasswordVerified) {
    return toastError('需要先使用管理员密码解锁');
  }
  if (!await confirmModal('确认删除这条搭子信息？该操作对所有访客生效。', { okText: "删除", danger: true })) return;
  const res = await adminDeleteBuddyIntent(buddyId);
  if (!res.ok) {
    if (res.reason === 'forbidden') return toastError('需要先使用管理员密码解锁');
    return toastError(`删除失败（${res.reason}），可能受行级权限限制`);
  }
  window.buddyCloudCache[eventId] = (window.buddyCloudCache[eventId] || []).filter(x => String(x.id) !== String(buddyId));
  renderBuddyPanel(eventId);
  showToast('已删除该搭子信息');
}

async function acceptBuddyRequestUI(buddyId, requestId, event) {
  if (event && event.stopPropagation) event.stopPropagation();
  const res = await acceptBuddyRequest(buddyId, requestId);
  if (!res.ok) return toastError('同意失败，请稍后重试');
  const state = buddyStateFor(buddyId);
  await fetchBuddyRequests(buddyId, getDeviceId());
  if (!state.myContact) state.myContact = await fetchBuddyContact(buddyId);
  if (window.__buddyActiveEventId) renderBuddyPanel(window.__buddyActiveEventId);
  else renderTourCards();
  showToast('已同意，双方联系方式已互相解锁');
}

function copyBuddyContact(value, event) {
  if (event && event.stopPropagation) event.stopPropagation();
  const text = String(value || '').trim();
  if (!text) return;
  const done = () => showToast('已复制');
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(done).catch(() => toastError('复制失败，请手动长按复制'));
    return;
  }
  const tmp = document.createElement('textarea');
  tmp.value = text;
  document.body.appendChild(tmp);
  tmp.select();
  try { document.execCommand('copy'); done(); } catch (e) { toastError('复制失败，请手动复制'); }
  tmp.remove();
}

// 公开备注防泄露：11 位手机号 / 微信等敏感词 / 外链一律拦截
function findBuddyPublicNoteLeak(text) {
  const raw = String(text || '').trim();
  if (!raw) return '';
  const compact = raw.replace(/[\s\-_.]/g, '');
  if (/(?:\+?86)?1[3-9]\d{9}/.test(compact)) return '手机号';
  if (/\d{4,}[\s\-]?\d{4,}/.test(raw) && /\d{7,}/.test(compact)) return '连续数字';
  if (/(微信|weixin|wei\s*xin|v\s*信|威信|vx|wx|w\s*x|加v|扣扣|qq|v\s*:\s*|微信号)/i.test(raw)) return '联系方式字样';
  if (/(https?:\/\/|www\.|@[a-z0-9_]{2,})/i.test(raw)) return '网址或账号';
  return '';
}

async function saveLocalBuddyIntent(cloudId, showTitle, event) {
  if (event && event.stopPropagation) event.stopPropagation();
  if (typeof window.hasAuthenticatedUserSession === 'function' && !window.hasAuthenticatedUserSession()) {
    if (typeof window.showStatusDialog === 'function') {
      window.showStatusDialog('需要登录', '发布同场搭子意向需先登录账号，云端将同步执行 RLS 权限校验。', {
        code: 'FORBIDDEN',
        actionLabel: '去登录',
        onAction: () => { if (typeof window.openUserAuthModal === 'function') window.openUserAuthModal(); }
      });
    } else {
      toastError('请先登录账号后再发布搭子');
    }
    return;
  }

  // 同设备 60 秒冷却（先于其它校验，防止连点刷屏）
  const cooldownKey = `publish:${cloudId}`;
  const waitLeft = getBuddyCooldownLeft(cooldownKey);
  if (waitLeft > 0) return toastError(`发布太频繁，请 ${waitLeft} 秒后再试`);

  const tags = window.selectedBuddyTags[cloudId] || [];
  if (tags.length === 0) return toastError('请至少选中 1 个预设标签以发布搭子意向');

  const platformEl = document.getElementById(`buddy-platform-${cloudId}`);
  const contactInput = document.getElementById(`buddy-contact-${cloudId}`);
  const platform = platformEl ? platformEl.value : '小红书号';
  const accountId = (contactInput ? contactInput.value : '').trim().slice(0, 30);

  let contact = '';
  if (accountId) {
    const check = validateBuddyContactInfo(accountId);
    if (!check.ok) return toastError(check.reason);
    contact = `${platform}：${accountId}`;
  }

  // 公开同行宣言输入框已下线：公开备注固定为空，仅物料名称可写入
  let publicNote = '';
  if (tags.includes('🎁 互换物料')) {
    const matEl = document.getElementById(`buddy-material-${cloudId}`);
    const material = (matEl ? matEl.value : '').trim().replace(/\s+/g, ' ').slice(0, 24);
    if (!material) return toastError('勾选了「🎁 互换物料」，请填写要互换的物料名称');
    const matLeak = findBuddyPublicNoteLeak(material);
    if (matLeak) return toastError('物料名称里不要填写联系方式或链接哦～');
    publicNote = `🎁 互换物料：${material}${publicNote ? ` · ${publicNote}` : ''}`.slice(0, 90);
  }
  if (publicNote) {
    const leak = findBuddyPublicNoteLeak(publicNote);
    if (leak) {
      toastError('检测到备注中可能包含联系方式，为保护隐私，请将微信号填在下方专属加密栏中（仅双方同意后解锁），切勿写在公开备注里。', 5000);
      return;
    }
  }

  const pref = getFanPrefState();
  const theme = getBuddyTheme(pref);
  const memberTags = pref.biasType === 'solo' || pref.biasType === 'cp'
    ? (pref.biasMembers || []).filter(m => m !== 'ONER')
    : [];
  const fandomLabel = pref.biasType === 'solo' ? '唯粉' : pref.biasType === 'cp' ? 'CP偏好' : '团粉';
  const biasLabel = memberTags.length ? `${fandomLabel}(${memberTags.join('/')})` : fandomLabel;

  const entry = {
    showTitle,
    nickname: getGuestNickname(),
    fandomType: fandomLabel,
    memberTags,
    biasLabel,
    tags: [...tags],
    note: publicNote,
    contact,
    theme,
    createdAt: new Date().toLocaleDateString()
  };

  let published = false;
  try {
    const res = await publishBuddyIntent(cloudId, entry);
    if (res.ok && res.entry) {
      if (!window.buddyCloudCache[cloudId]) window.buddyCloudCache[cloudId] = [];
      window.buddyCloudCache[cloudId].unshift(res.entry);
      published = true;
    }
  } catch (e) { /* 云端不可用 → 本地兜底 */ }

  if (!published) {
    addBuddyEntryForShow(cloudId, { ...entry, ownerId: getDeviceId(), deviceId: getDeviceId() });
  }

  markBuddyCooldown(cooldownKey);
  window.selectedBuddyTags[cloudId] = [];
  resetBuddyTagButtons(cloudId);
  renderBuddyPanel(cloudId);
  if (contactInput) contactInput.value = '';
  showToast('搭子意向已发布');
}

async function withdrawBuddyIntent(cloudId, entryId, event) {
  if (event && event.stopPropagation) event.stopPropagation();
  const entry = getMergedBuddyEntries(cloudId).find(x => String(x.id) === String(entryId));
  if (!entry) return;
  if (!isBuddyOwner(entry)) {
    return toastError('只能撤销本机设备发布的搭子信息，无法删除他人记录');
  }
  const isCloud = !String(entryId).startsWith('tmp-') && !/^\d{13}$/.test(String(entryId));
  if (isCloud) {
    const res = await deleteBuddyIntent(cloudId, entryId, entry.deviceId || entry.ownerId);
    if (!res.ok && res.reason !== 'local-only') return toastError('撤销失败，请稍后重试');
    window.buddyCloudCache[cloudId] = (window.buddyCloudCache[cloudId] || []).filter(x => String(x.id) !== String(entryId));
  } else {
    deleteBuddyEntryForShow(cloudId, entryId);
  }
  renderBuddyPanel(cloudId);
}

async function markBuddyFound(cloudId, entryId, event) {
  if (event && event.stopPropagation) event.stopPropagation();
  const entry = getMergedBuddyEntries(cloudId).find(x => String(x.id) === String(entryId));
  if (!entry) return;
  if (!isBuddyOwner(entry)) {
    return toastError('只能标记本机设备发布的搭子信息为已找到');
  }
  const isCloud = !String(entryId).startsWith('tmp-') && !/^\d{13}$/.test(String(entryId));
  if (isCloud) {
    const res = await markBuddyIntentFound(cloudId, entryId, entry.deviceId || entry.ownerId, 'found');
    if (!res.ok && res.reason !== 'local-only') return toastError('操作失败，请稍后重试');
    window.buddyCloudCache[cloudId] = (window.buddyCloudCache[cloudId] || []).filter(x => String(x.id) !== String(entryId));
  } else {
    deleteBuddyEntryForShow(cloudId, entryId);
  }
  renderBuddyPanel(cloudId);
}

async function claimBuddyOwnership(cloudId, entryId, event) {
  if (event && event.stopPropagation) event.stopPropagation();
  const entry = getMergedBuddyEntries(cloudId).find(x => String(x.id) === String(entryId));
  if (!entry) return;
  let ok = false;
  try {
    ok = (await buddyRpc('claim_buddy_owner', { p_buddy_id: entryId, p_device_id: getDeviceId() })) === true;
  } catch (e) { ok = false; }
  if (!ok) return toastError('认领失败：该帖子已被认领，或已超过 7 天认领期');
  const hit = (window.buddyCloudCache[cloudId] || []).find(x => String(x.id) === String(entryId));
  if (hit) hit.isClaimed = true;
  renderBuddyPanel(cloudId);
  showToast('已认领，可管理这条搭子');
}

function removeLocalBuddyIntent(cloudId, entryId, event) {
  return withdrawBuddyIntent(cloudId, entryId, event);
}

// 搭子卡片配色与全站属性主题保持一致（CP 模式仅两位成员官方色）
function getBuddyTheme() {
  return getFanPrefThemeColor();
}

async function claimBuddyOwnership(cloudId, entryId, event) {
  if (event && event.stopPropagation) event.stopPropagation();
  const entry = getMergedBuddyEntries(cloudId).find(x => String(x.id) === String(entryId));
  if (!entry) return;
  let ok = false;
  try {
    ok = (await buddyRpc('claim_buddy_owner', { p_buddy_id: entryId, p_device_id: getDeviceId() })) === true;
  } catch (e) { ok = false; }
  if (!ok) return toastError('认领失败：该帖子已被认领，或已超过 7 天认领期');
  const hit = (window.buddyCloudCache[cloudId] || []).find(x => String(x.id) === String(entryId));
  if (hit) hit.isClaimed = true;
  renderBuddyPanel(cloudId);
  showToast('已认领，可管理这条搭子');
}

function removeLocalBuddyIntent(cloudId, entryId, event) {
  if (event && event.stopPropagation) event.stopPropagation();
  deleteBuddyEntryForShow(cloudId, entryId);
  renderTourCards();
}

// ================= 排练卡底部操作栏：严格单选互斥 =================
// activeFooterTab[cardKey] = 'traffic' | 'venue' | 'buddy' | 'calendar' | 'map' | null
if (!window.activeFooterTab) window.activeFooterTab = {};

function getFooterCardKey(card) {
  return card && card.dataset ? String(card.dataset.showCard || '') : '';
}

function clearFooterTabForCard(card, nextTab) {
  if (!card) return;
  card.querySelectorAll('[data-footer-panel]').forEach(panel => {
    if (panel.dataset.footerPanel !== nextTab) panel.classList.add('hidden');
  });
  card.querySelectorAll('[data-footer-tab]').forEach(btn => {
    if (btn.dataset.footerTab !== nextTab) {
      btn.classList.remove('is-active');
      btn.setAttribute('aria-expanded', 'false');
    }
  });
}

function syncOpenDrawerRegistryFromState() {
  if (!window.openTourDrawers) window.openTourDrawers = new Set();
  window.openTourDrawers.clear();
  Object.entries(window.activeFooterTab || {}).forEach(([cardKey, tab]) => {
    if (!tab || !['traffic', 'venue', 'buddy', 'seats', 'room', 'out'].includes(tab)) return;
    const card = document.querySelector(`[data-show-card="${cardKey}"]`);
    const panel = card && card.querySelector(`[data-footer-panel="${tab}"]`);
    if (panel && panel.id) window.openTourDrawers.add(panel.id);
  });
}

function setFooterTab(tab, trigger, event) {
  if (event && event.stopPropagation) event.stopPropagation();
  const card = trigger.closest('[data-show-card]');
  if (!card) return;
  const cardKey = getFooterCardKey(card);
  const current = window.activeFooterTab[cardKey] || null;

  // 再次点击当前已激活按钮 → 全部关闭，恢复冷银白液态金属态
  if (current === tab) {
    clearFooterTabForCard(card, null);
    window.activeFooterTab[cardKey] = null;
    syncOpenDrawerRegistryFromState();
    return;
  }

  // 先关掉同卡片内其余 4 个面板与高亮，保证同时只有 1 个亮起应援色
  clearFooterTabForCard(card, tab);
  const panel = card.querySelector(`[data-footer-panel="${tab}"]`);
  if (panel) panel.classList.remove('hidden');
  if (panel && typeof mountFeatureTip === 'function') {
    if (tab === 'seats') mountFeatureTip('ticket_stats', panel);
    if (tab === 'buddy') mountFeatureTip('buddy_match', panel);
    if (tab === 'venue') mountFeatureTip('security_check', panel);
  }
  trigger.classList.add('is-active');
  trigger.setAttribute('aria-expanded', 'true');
  window.activeFooterTab[cardKey] = tab;

  if (tab === 'calendar') {
    const cloudId = trigger.dataset.cloudId;
    const btn = card.querySelector('[data-footer-tab="calendar"]');
    if (cloudId && btn) btn.classList.add('is-active');
    if (cloudId && typeof exportShowICS === 'function') {
      try { exportShowICS(cloudId); } catch (e) { console.warn('日历生成失败', e); }
    }
  }
  if (tab === 'map') {
    bindShowMapMenuDismiss();
    closeShowMapMenus(panel);
  }
  if (tab === 'buddy') {
    const buddyCloudId = card.dataset.showCard;
    window.__buddyActiveEventId = buddyCloudId;
    if (buddyCloudId && typeof refreshBuddyPanel === 'function') refreshBuddyPanel(buddyCloudId);
  }
  if (tab === 'seats') {
    const seatEventId = card.dataset.showCard;
    if (seatEventId && typeof openTicketSeatPanel === 'function') openTicketSeatPanel(seatEventId);
  }
  syncOpenDrawerRegistryFromState();
}

function clearAllFooterTabs() {
  document.querySelectorAll('[data-show-card]').forEach(card => {
    clearFooterTabForCard(card, null);
  });
  Object.keys(window.activeFooterTab || {}).forEach(k => { window.activeFooterTab[k] = null; });
  syncOpenDrawerRegistryFromState();
}

function bindFooterTabs() {
  if (bindFooterTabs.bound) return;
  bindFooterTabs.bound = true;

  document.addEventListener('click', event => {
    const trigger = event.target.closest('[data-footer-tab]');
    if (trigger) {
      const tab = trigger.dataset.footerTab;
      if (MODAL_FOOTER_TABS.indexOf(tab) >= 0) {
        openCardFeatureModal(trigger, tab, event);
        return;
      }
      setFooterTab(tab, trigger, event);
      return;
    }
    // 点「知道了」或地图菜单项后收起
    if (event.target.closest('[data-footer-close]')) {
      clearAllFooterTabs();
      return;
    }
    // 面板内部交互不打断当前激活态
    if (event.target.closest('[data-footer-panel]')) return;
    // 其它普通抽屉按钮（如档案卡的场馆体验）不参与单选状态清理
    if (event.target.closest('[data-tour-toggle]')) return;
    // 点击页面空白处：清空所有卡片的激活态与弹窗
    clearAllFooterTabs();
  });

  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      closeShowMapMenus();
      clearAllFooterTabs();
    }
  });
}

// 重绘后恢复当前卡片的单选激活态（不重复触发日历下载）
function restoreFooterTabs() {
  Object.entries(window.activeFooterTab || {}).forEach(([cardKey, tab]) => {
    if (!tab || MODAL_FOOTER_TABS.indexOf(tab) >= 0) return;
    const card = document.querySelector(`[data-show-card="${cardKey}"]`);
    if (!card) return;
    const btn = card.querySelector(`[data-footer-tab="${tab}"]`);
    const panel = card.querySelector(`[data-footer-panel="${tab}"]`);
    if (btn) {
      btn.classList.add('is-active');
      btn.setAttribute('aria-expanded', 'true');
    }
    if (panel) panel.classList.remove('hidden');
  });
  syncOpenDrawerRegistryFromState();
}

// 所有抽屉的展开态保存在组件外层状态里：整卡重绘后依然稳稳停在当前面板
if (!window.openTourDrawers) window.openTourDrawers = new Set();

// ================= 统一居中功能浮窗：交通 / 安检 / 找搭子 / 抢票 =================
// 复用「出行比价 / 同款打卡」的 .travel-modal 外壳：毛玻璃遮罩 + 居中卡片 + × / Esc / 点遮罩关闭
const MODAL_DRAWER_PREFIXES = ['guide-drawer-', 'vexp-tour-drawer-', 'buddy-drawer-', 'seat-drawer-', 'perks-drawer-'];
const MODAL_FOOTER_TABS = ['traffic', 'venue', 'buddy', 'seats', 'perks', 'room', 'out'];
let featureModalCtx = null;

function ensureFeatureModal() {
  let modal = document.getElementById('show-feature-modal');
  if (modal) return modal;
  modal = document.createElement('div');
  modal.id = 'show-feature-modal';
  modal.className = 'travel-modal feature-modal hidden';
  modal.innerHTML = `
    <div class="travel-shell feature-shell" role="dialog" aria-modal="true" aria-label="演出功能浮窗">
      <div class="travel-head">
        <div class="travel-title-wrap">
          <div class="travel-title" id="feature-title"></div>
          <div class="travel-sub" id="feature-sub"></div>
        </div>
        <button type="button" class="travel-close" data-feature-close aria-label="关闭">✕</button>
      </div>
      <div class="travel-body feature-body" id="feature-body"></div>
    </div>
  `;
  document.body.appendChild(modal);
  modal.addEventListener('click', event => {
    if (event.target === modal || event.target.closest('[data-feature-close]')) closeShowFeatureModal();
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !modal.classList.contains('hidden')) closeShowFeatureModal();
  }, true);
  return modal;
}

function closeShowFeatureModal() {
  const modal = document.getElementById('show-feature-modal');
  const ctx = featureModalCtx;
  featureModalCtx = null;
  if (modal) modal.classList.add('hidden');
  document.body.classList.remove('feature-modal-open');
  if (typeof window.showDemandOnModalClose === 'function') { try { window.showDemandOnModalClose(); } catch (e) { /* ignore */ } }
  if (typeof window.outWallUnmount === 'function') { try { window.outWallUnmount(); } catch (e) { /* ignore */ } }
  if (ctx) {
    if (ctx.observer) {
      try { ctx.observer.disconnect(); } catch (e) { /* ignore */ }
    }
    if (ctx.button) {
      ctx.button.classList.remove('is-active');
      ctx.button.setAttribute('aria-expanded', 'false');
    }
    if (ctx.panel) {
      ctx.panel.classList.add('hidden');
      if (ctx.parent && ctx.parent.isConnected) {
        ctx.parent.insertBefore(ctx.panel, ctx.anchor && ctx.anchor.isConnected ? ctx.anchor : null);
      }
    }
  }
  const body = modal && modal.querySelector('#feature-body');
  if (body) body.innerHTML = '';
}

function openShowFeatureModal(opts) {
  const o = opts || {};
  const modal = ensureFeatureModal();
  if (featureModalCtx) closeShowFeatureModal();
  const body = modal.querySelector('#feature-body');
  const titleEl = modal.querySelector('#feature-title');
  const subEl = modal.querySelector('#feature-sub');
  if (titleEl) titleEl.textContent = o.title || '';
  if (subEl) subEl.textContent = o.sub || '';
  if (body) body.innerHTML = '';

  let panel = null;
  if (o.panel) {
    panel = o.panel;
    featureModalCtx = { panel, parent: panel.parentNode, anchor: panel.nextSibling, button: o.button || null };
    panel.classList.remove('hidden');
    panel.classList.add('feature-panel');
    if (body) body.appendChild(panel);
    stripDuplicateFeatureHeading(panel);
    // 面板内部提交后会局部重渲染，观察并持续隐藏重复标题
    try {
      const observer = new MutationObserver(() => stripDuplicateFeatureHeading(panel));
      observer.observe(panel, { childList: true, subtree: true });
      featureModalCtx.observer = observer;
    } catch (e) { /* ignore */ }
  } else {
    featureModalCtx = { button: o.button || null };
    if (body) body.innerHTML = `<div class="feature-html">${o.html || ''}</div>`;
  }

  modal.classList.remove('hidden');
  document.body.classList.add('feature-modal-open');
  if (body) body.scrollTop = 0;
  if (typeof o.onOpen === 'function') {
    requestAnimationFrame(() => { try { o.onOpen(); } catch (e) { /* ignore */ } });
  }
}

// 演出卡片：把原本卡片内展开的面板整体搬进浮窗（关闭后原样还回卡片并隐藏）
const DUP_HEADING_KEYS = ['交通与入场指南', '公共场馆客观体验', '同场观演搭子界面', '抢票与座位对照表', '场馆安检体验'];
// 面板内部自带的标题与浮窗标题重复，搬进浮窗后就地隐藏（只隐藏标题节点本身）
function stripDuplicateFeatureHeading(panel) {
  if (!panel) return;
  panel.querySelectorAll('.font-bold, .font-semibold').forEach(el => {
    const text = el.textContent || '';
    if (DUP_HEADING_KEYS.some(k => text.indexOf(k) >= 0)) el.classList.add('feature-dup-heading');
  });
}

function openCardFeatureModal(trigger, tab, event) {
  if (event) {
    if (event.stopPropagation) event.stopPropagation();
    if (event.preventDefault) event.preventDefault();
  }
  const card = trigger.closest('[data-show-card]');
  if (!card) return;
  const venue = card.dataset.showVenue || '';
  const titleEl = card.querySelector('.show-card-title');
  const showTitle = titleEl ? titleEl.textContent.replace(/\s+/g, ' ').trim() : '';
  const dateEl = card.querySelector('.meta-date-ics');
  const dateText = dateEl ? dateEl.textContent.replace(/^[^\d]*/, '').trim() : '';
  const panelId = trigger.dataset.tourToggle || '';
  const panel = panelId ? document.getElementById(panelId) : null;
  if (!panel) return toastError('内容还在加载，请稍后再点一次');

  const base = { traffic: '场馆交通指南', venue: '场馆安检体验', buddy: '同场观演找搭子', seats: '抢票与座位对照表', perks: (trigger.dataset.perksTitle || '场次限定福利'), room: '同场拼房', out: '周边出物' };
  let title = base[tab] || '演出功能';
  const anchor = (tab === 'buddy' || tab === 'seats' || tab === 'perks' || tab === 'room' || tab === 'out') ? (showTitle || venue) : venue;
  if (anchor) title += ` · ${anchor}`;
  const sub = [showTitle, dateText].filter(Boolean).join(' · ');

  openShowFeatureModal({
    title,
    sub,
    panel,
    button: trigger,
    onOpen: () => {
      if (tab === 'venue' && typeof hydrateSecurityVoteBlocks === 'function') hydrateSecurityVoteBlocks();
      if (tab === 'buddy') {
        const cid = card.dataset.showCard;
        window.__buddyActiveEventId = cid;
        if (cid && typeof refreshBuddyPanel === 'function') refreshBuddyPanel(String(cid));
      }
      if (tab === 'seats') {
        const seatHost = panel.querySelector('[data-seat-table-host]');
        let cid = seatHost ? String(seatHost.getAttribute('data-seat-table-host') || '') : '';
        if (!cid) cid = String(card.dataset.showCard || '').replace(/^sp-(?:up|next|arc)-/, '');
        if (cid && typeof openTicketSeatPanel === 'function') openTicketSeatPanel(String(cid));
      }
      if (tab === 'room' && typeof window.showDemandMount === 'function') {
        window.showDemandMount(panel);
      }
      if (tab === 'out' && typeof window.outWallMount === 'function') {
        window.outWallMount(panel);
      }
    }
  });
}

function toggleTourPanel(button, panelId, event) {
  if (event && typeof event.stopPropagation === 'function') event.stopPropagation();
  const panel = document.getElementById(panelId);
  if (!panel) return;
  const willOpen = panel.classList.contains('hidden');
  panel.classList.toggle('hidden', !willOpen);
  button.classList.toggle('is-active', willOpen);
  button.setAttribute('aria-expanded', String(willOpen));
  if (willOpen) window.openTourDrawers.add(panelId);
  else window.openTourDrawers.delete(panelId);
}

function restoreOpenTourDrawers() {
  if (!window.openTourDrawers || !window.openTourDrawers.size) return;
  window.openTourDrawers.forEach(id => {
    if (MODAL_DRAWER_PREFIXES.some(p => String(id).indexOf(p) === 0)) {
      window.openTourDrawers.delete(id);
      return;
    }
    const panel = document.getElementById(id);
    if (!panel) return;
    panel.classList.remove('hidden');
    const btn = document.querySelector(`[data-tour-toggle="${id}"]`);
    if (btn) {
      btn.classList.add('is-active');
      btn.setAttribute('aria-expanded', 'true');
    }
  });
}

function bindTourActionToggles() {
  if (bindTourActionToggles.bound) return;
  bindTourActionToggles.bound = true;
  document.addEventListener('click', event => {
    const button = event.target.closest('[data-tour-toggle]');
    if (!button) return;
    // 底部操作栏按钮统一走 setFooterTab 的严格单选逻辑
    if (button.dataset.footerTab) return;
    // 抽屉内部的二级标签 / 子菜单点击一律不参与“展开-收起”判定
    if (event.target.closest('[data-drawer-inner]')) return;
    toggleTourPanel(button, button.dataset.tourToggle, event);
  });
}

function renderTourCards() {
  bindTourActionToggles();
  bindFooterTabs();
  const container = document.getElementById('tour-grid');
  if (!container) return;

  if (typeof window.renderShowsV2TourCards === 'function' && typeof window.isShowsV2TrialEnabled === 'function' && window.isShowsV2TrialEnabled()) {
    bindFooterTabs();
    window.renderShowsV2TourCards();
    return;
  }

  const now = Date.now();
  const pref = getFanPrefState();
  const { autoFilterShows, biasType, biasMembers } = pref;

  const rawTicketList = typeof getMergedShowRecords === 'function'
    ? getMergedShowRecords().filter(entry => !entry.isArchive).map(entry => entry.item)
    : filterVisibleShowRecords(AppState.cloudTickets);
  const list = rawTicketList
    .filter(t => {
      // 艺人字段异常（空 / 未知）时按 ONER 处理，绝不因为字段缺失把整场演出过滤掉
      const artistKey = String(t.artist || '').trim() || 'ONER';
      if (AppState.activeArtistId !== 'ALL') {
        const meta = ARTIST_COLORS[artistKey];
        if (meta && meta.id !== AppState.activeArtistId) return false;
        if (!meta && artistKey !== 'ONER') return false;
      }
      if (autoFilterShows && biasType !== 'group' && biasMembers.length) {
        return biasMembers.includes(artistKey) || artistKey === 'ONER';
      }
      return true;
    })
    .map(item => {
      const state = getEventStatus(item, now);
      return {
        ...item,
        showState: state,
        activeRounds: state.futureRounds,
        nextSaleTs: isNaN(state.saleTs) ? Infinity : state.saleTs,
        sortKey: !isNaN(state.showTs) ? state.showTs : Infinity
      };
    })
    // 兜底：日期异常 / 为空的记录即使被判为落幕，也留在近期列表里，避免整张卡片凭空消失
    .filter(item => {
      if (item.showState.status !== SHOW_STATUS.ENDED) return true;
      if (typeof isShowEnded === 'function' && !isShowEnded(item)) return true;
      const range = typeof getShowRangeInfo === 'function' ? getShowRangeInfo(item) : { startDate: '' };
      return !range || !range.startDate;
    })
    .sort((a, b) => {
      // 待开票优先（有抢票紧迫感），其次按演出时间由近到远
      const aSale = a.showState.status === SHOW_STATUS.UPCOMING_SALE ? 0 : 1;
      const bSale = b.showState.status === SHOW_STATUS.UPCOMING_SALE ? 0 : 1;
      if (aSale !== bSale) return aSale - bSale;
      if (aSale === 0 && bSale === 0) return a.nextSaleTs - b.nextSaleTs;
      return a.sortKey - b.sortKey;
    });

  if (!list.length) {
    const loadErr = getShowLoadErrorText();
    container.innerHTML = loadErr
      ? `<div class="col-span-full text-xs text-rose-600 py-4">⚠️ 演出数据加载失败：${loadErr}。请点击页脚「刷新同步」重试。</div>`
      : `<div class="col-span-full show-empty-upcoming">
          <p class="show-empty-upcoming-text">暂未官宣新场次，静候下一次舞台相见</p>
          <button type="button" class="show-empty-archive-btn" onclick="goToPastArchive()">🏛️ 浏览往期巡演档案 →</button>
        </div>`;
    return;
  }

  container.innerHTML = list.map((item, idx) => {
    const badge = (ARTIST_COLORS[item.artist] || ARTIST_COLORS['ONER']).bg;
    const displayTicketTitle = typeof formatShowTitle === 'function' ? formatShowTitle(item, item.title || item.city) : (item.title || item.city);
    const safeCity = String(displayTicketTitle || '').replace(/['"<>]/g, '');
    // 提前声明，供下方「视野 live」按钮使用（原先在函数体中后段才声明，模板求值时触发 TDZ 报错，整页渲染中断）
    const safeCloudId = String(item.cloudId == null ? '' : item.cloudId).replace(/["'<>]/g, '');
    const cleanVenue = (item.venue || '').replace(/·/g, ' ').trim();
    const shiyeLiveUrl = `https://shijiao.xingpaste.com/?q=${encodeURIComponent(cleanVenue || safeCity)}`;
    const slotPopoverId = `tour-slot-pop-${item.cloudId || idx}`;
    const buddyEntries = getMergedBuddyEntries(item.cloudId);
    const safeBooth = String(item.merchBooth || '').replace(/['"<>]/g, '');
    const boothImgs = boothImgsOf(item);
    const transportImgs = metaImgsOf(item, 'transportImgs');
    const entryImgs = metaImgsOf(item, 'entryImgs');
    const safeEntryGuide = String(item.entryGuide || '').replace(/[<>]/g, '');
    const safeTransport = String(getShowTransport(item) || '').replace(/[<>]/g, '');
    const seatUrl = String(item.seatUrl || '').replace(/['"<>']/g, '');
    const st = item.showState;
    const isSale = st.status === SHOW_STATUS.UPCOMING_SALE;
    const isCanceled = typeof isTourCancelled === 'function' ? isTourCancelled(item) : (typeof isShowCanceled === 'function' && isShowCanceled(item));
    const isPostponed = typeof isShowPostponed === 'function' && isShowPostponed(item);
    const isRescheduled = typeof isShowRescheduled === 'function' && isShowRescheduled(item);
    const slotInfo = typeof getShowSlotState === 'function' ? getShowSlotState(item) : null;
    const isLiveNow = Boolean(slotInfo && slotInfo.isToday && slotInfo.state === 'LIVE');
    const isEndedToday = Boolean(slotInfo && slotInfo.isToday && slotInfo.state === 'ENDED_TODAY');
    const isTodayShow = Boolean(slotInfo && slotInfo.isToday);
    const slotRangeText = slotInfo && slotInfo.slot
      ? `${slotInfo.slot.startText}-${slotInfo.slot.endText}`
      : '';
    const lifecycleChip = isCanceled
      ? `<span class="tour-status-badge is-cancelled">🚫 已取消</span>`
      : isRescheduled
        ? `<span class="show-status-chip show-status-chip--rescheduled">🔄 已改期${(typeof isShowEnded === 'function' && isShowEnded(item)) ? ' · 已落幕' : ''}</span>`
        : isPostponed
          ? `<span class="show-status-chip show-status-chip--postponed">⏳ 已延期</span>`
          : '';
    const showKey = buildShowKey(cleanVenue || safeCity, safeCity);
    const footprintSaved = findFootprintIndex({
      showKey,
      title: safeCity,
      date: item.show_date,
      venue: cleanVenue
    }) >= 0;
    const isUpcomingShow = typeof isShowUpcomingOrToday === 'function' ? isShowUpcomingOrToday(item.show_date) : false;
    const planKey = planShowKeyOf(item.cloudId, cleanVenue || safeCity, safeCity, item.show_date);
    const plannedShow = isUpcomingShow && isShowPlanned(planKey);
    const ticketShowtimePillHtml = isCanceled ? '' : buildShowtimePillHtml(item.slot, item.scheduleImgs, { galleryId: `ticket-showtime-${idx}`, title: safeCity, showId: item.cloudId || item.id });
    const ticketPlanPillHtml = (isUpcomingShow && !isCanceled)
      ? `<button type="button" class="plan-chip tour-top-badge ${plannedShow ? 'is-active' : ''}" aria-pressed="${plannedShow ? 'true' : 'false'}" title="标记计划前往（不计入已观演场次）" onclick="event.stopPropagation(); togglePlannedShowFromCard(this, '${planKey.replace(/['"<>]/g, '')}')">${plannedShow ? '✓ 想去' : '+ 想去'}</button>`
      : '';
    const ticketFootprintPillHtml = isCanceled ? '' : `<button type="button" title="添加或查看该场足迹" onclick="event.stopPropagation(); recordFootprintFromShow('${safeCity}', '${item.show_date}', '${cleanVenue}', '${item.artist}')" class="plan-chip footprint-chip tour-top-badge ${footprintSaved ? 'is-active' : ''}">${footprintSaved ? '✓ 足迹' : '+ 足迹'}</button>`;
    const ticketEditTopHtml = canEditContent() ? `<button type="button" data-edit-show="${String(item.cloudId == null ? '' : item.cloudId).replace(/"/g, '&quot;')}" data-edit-kind="ticket" data-edit-title="${safeCity.replace(/"/g, '&quot;')}" data-edit-date="${String(item.show_date || '').slice(0, 10)}" class="plan-chip footprint-chip tour-top-badge card-edit-pill">✏️ 编辑</button>` : '';
    const ticketMetaRowHtml = ticketShowtimePillHtml ? `<div class="showtime-meta-row">${ticketShowtimePillHtml}</div>` : '';
    const ticketHasVenue = Boolean(cleanVenue) && !(typeof isVenueFreeShow === 'function' && isVenueFreeShow(item));
    const ticketCanShowLive = ticketHasVenue && isUpcomingShow && !isCanceled;
    const ticketSeatBtnHtml = (ticketHasVenue && !isCanceled && (ticketCanShowLive || seatUrl || item.hasSeatMap)) ? `<button type="button" onclick="openSeatMapForShow('${item.cloudId || ''}', this.dataset.seatUrl || '', '座位与视野', { venue: '${cleanVenue || safeCity}' })" data-seat-url="${typeof seatMapInlineUrl === 'function' ? seatMapInlineUrl(seatUrl) : seatUrl}" class="tour-action-btn tour-action-btn--mini card-venue-quick-mobile">查看座位与视野</button>` : '';
    const ticketMobileVenueActionsHtml = ticketSeatBtnHtml ? `<div class="card-venue-actions--mobile card-venue-actions--desktop"><div class="card-venue-quick-pair">${ticketSeatBtnHtml}</div></div>` : '';
    const ticketPriceText = String(item.prices || '').trim();
    const ticketPriceInline = (ticketPriceText && !ticketShowtimePillHtml && !(seatUrl || item.hasSeatMap)) ? `<p class="ticket-price-row meta-expandable text-[11px] text-slate-600" data-full-text="${attrEsc(ticketPriceText)}" title="${attrEsc(ticketPriceText)}">💰 ${ticketPriceText}</p>` : '';
    const ticketPriceDesktopExtra = (ticketPriceText && (ticketShowtimePillHtml || seatUrl || item.hasSeatMap)) ? `<p class="ticket-price-row ticket-price-row--desktop meta-expandable text-[11px] text-slate-600" data-full-text="${attrEsc(ticketPriceText)}" title="${attrEsc(ticketPriceText)}">💰 ${ticketPriceText}</p>` : '';
    const ticketSetlistPillHtml = isCanceled ? '' : (typeof window.setlistPillHtml === 'function'
      ? window.setlistPillHtml({ date: String(item.show_date || '').slice(0, 10), title: displayTicketTitle, city: item.city || '', venue: cleanVenue })
      : '');
    const ticketTopTagsHtml = `<div class="tour-top-tags${ticketEditTopHtml ? ' has-admin-edit' : ''}">${lifecycleChip}${ticketPlanPillHtml}${ticketFootprintPillHtml}${ticketSetlistPillHtml}${ticketEditTopHtml}</div>`;

    // 距离演出的天数按北京日历日计算，不按访客本地零点或毫秒向上取整
    const rawShowDate = item.show_date || item.ticket_time || item.date || item.showDate || '';
    const daysToShow = typeof showCalendarDiffDays === 'function'
      ? showCalendarDiffDays(rawShowDate, now)
      : (isNaN(st.showTs) ? null : Math.max(0, Math.ceil((st.showTs - now) / 86400000)));

    // 顶部状态徽章：当天时段优先于抢票/下一场，正在开演带脉冲高亮
    const statusBadge = isCanceled
      ? ''
      : isLiveNow
        ? `<span class="timeline-live-badge showtime-status-pill">🎤 正在开演</span>`
        : isEndedToday
          ? `<span class="text-[11px] px-2 py-0.5 rounded-full font-semibold bg-white/80 border border-slate-300 text-slate-600">✨ 今日已演</span>`
          : isTodayShow
            ? `<span class="text-[11px] px-2 py-0.5 rounded-full font-semibold bg-white/80 border border-slate-300 text-slate-700">🔥 今日开演</span>`
            : isSale
              ? `<span class="text-[11px] px-2 py-0.5 rounded-full font-semibold text-white" style="background:var(--fan-theme,#C8102E)">🔥 抢票预警</span>`
              : st.status === SHOW_STATUS.ONGOING
                ? `<span class="text-[11px] px-2 py-0.5 rounded-full font-semibold bg-white/80 border border-slate-300 text-slate-700 animate-pulse">🎤 Live 进行中</span>`
                : '';

    // 多轮开票：永久展示预售 / 一开 / 二开 / 三开全量状态，当前最近未开始轮次高亮倒计时
    const allSaleRounds = Array.isArray(st.allRounds) ? st.allRounds : [];
    const saleRoundRowList = allSaleRounds.map(r => {
      const view = getSaleRoundView(r, st.nextRound, now);
      const whenText = r.sale_time ? String(r.sale_time) : '';
      const platformText = saleRoundPlatformText(r) || '大麦';
      const showTag = saleRoundShowTag(r);
      const canCalendar = view.active && !isNaN(r.ts);
      return `
        <div class="countdown-round sale-round-row${view.active ? ' is-active' : ''}">
          <div class="sale-round-main">
            <span class="sale-round-name">${attrEsc(r.displayName)}</span>
            ${showTag ? `<span class="sale-round-tag">${attrEsc(showTag)}</span>` : ''}
            ${saleRoundTimeHtml(whenText)}
            <span class="sale-round-platform" title="${attrEsc(platformText)}">${attrEsc(platformText)}</span>
          </div>
          <div class="sale-round-side">
            ${canCalendar ? `<button type="button" class="sale-round-ics" title="存日历提醒" aria-label="存日历提醒" data-sale-time="${attrEsc(r.sale_time)}" onclick="event.stopPropagation(); exportSaleRoundICS('${safeCloudId}', this.getAttribute('data-sale-time'))">📅 <span class="sale-round-ics-text">存日历提醒</span></button>` : ''}
            ${view.active ? `<span class="sale-round-countdown"><span class="countdown-badge countdown-value font-mono font-bold" data-time="${attrEsc(r.sale_time)}"></span></span>` : ''}
          </div>
          <span class="sale-round-status is-${view.tone}">${view.label}</span>
        </div>`;
    });
    const saleRoundsFooter = st.status === SHOW_STATUS.ONGOING
      ? `<div class="sale-round-footer">🎤 正在开演 · Live 进行中</div>`
      : st.status === SHOW_STATUS.WAITING_SHOW
        ? `<div class="sale-round-footer">🎫 已开票 · 距开演还有 <strong class="countdown-value font-mono">${daysToShow === null ? '待定' : daysToShow}</strong> 天</div>`
        : '';
    const saleRowsGrouped = groupSaleRoundRows(allSaleRounds.map((r, i) => ({
      html: saleRoundRowList[i],
      key: r.displayName || '开票',
      ts: r.ts,
      index: i,
      active: getSaleRoundView(r, st.nextRound, now).active
    })));
    let saleRoundRowsHtml = saleRowsGrouped.primaryHtml;
    if (saleRowsGrouped.split) {
      saleRoundRowsHtml += `<div class="sale-rounds-more">${saleRowsGrouped.extraHtml}</div>`
        + `<button type="button" class="sale-rounds-toggle" aria-expanded="false" data-total="${saleRowsGrouped.folded}" onclick="event.stopPropagation(); toggleSaleRoundsPanel(this)">展开全部 ${saleRowsGrouped.folded} 条 ▾</button>`;
    }
    const saleRoundsPanelHtml = allSaleRounds.length
      ? `<div class="countdown-glass sale-rounds-panel p-2 space-y-1">${saleRoundRowsHtml}${saleRoundsFooter}</div>`
      : '';

    // 通透冷银灰玻璃条：倒计时数字用应援色
    const timePanel = isCanceled
      ? `<div class="countdown-glass px-3 py-2 flex items-center justify-between gap-2 text-xs">
            <span class="text-slate-600 font-medium">🚫 本场演出已取消</span>
            <span class="text-slate-500">开票与提醒已停止</span>
          </div>`
      : isTodayShow
      ? `<div class="countdown-glass px-3 py-2 flex items-center justify-between gap-2 text-xs">
            <span class="text-slate-700 font-medium">${isLiveNow ? '🎤 正在开演' : (isEndedToday ? '✨ 今日已演' : '🔥 今日开演')}${slotRangeText ? ` · ${slotRangeText}` : ''}</span>
            <span class="text-slate-500">${isLiveNow ? '现场进行中' : (isEndedToday ? '今日演出已结束' : '等待开场')}</span>
          </div>`
      : saleRoundsPanelHtml
      ? saleRoundsPanelHtml
      : st.status === SHOW_STATUS.ONGOING
        ? `<div class="countdown-glass px-3 py-2 flex items-center justify-between gap-2 text-xs">
            <span class="text-slate-700 font-medium">🎤 正在开演 · Live 进行中</span>
            <span class="countdown-value font-mono font-bold">${String(item.show_date || '').slice(11) || '进行中'}</span>
          </div>`
        : `<div class="countdown-glass px-3 py-2 flex items-center justify-between gap-2 text-xs">
            <span class="text-slate-600">🎫 已开票 · 筹备中</span>
            <span class="text-slate-500">距开演还有 <strong class="countdown-value font-mono">${daysToShow === null ? '待定' : daysToShow}</strong> 天</span>
          </div>`;

    const ticketPosterRaw = item.posterUrl || item.poster_url || item.poster || item.cover || item.image || '';
    const ticketPosterPs = (typeof posterSrcFor === 'function') ? posterSrcFor(item, ticketPosterRaw) : ticketPosterRaw;
    return `
      <div class="show-card relative p-4 rounded-2xl metal-card h-full flex flex-col gap-3 justify-between ${isCanceled ? 'show-card--canceled' : ''} ${isPostponed ? 'show-card--postponed' : ''}${(typeof adminBatchCardClass === 'function' ? adminBatchCardClass('ticket', item.cloudId) : '')}" data-batch-card="${String(item.cloudId == null ? '' : item.cloudId).replace(/"/g, '&quot;')}" data-show-card="${item.cloudId || idx}" data-show-venue="${String(cleanVenue || safeCity).replace(/"/g, '&quot;')}" style="--fan-theme:${getFanPrefThemeColor()}">
        ${(typeof adminBatchCheckboxHtml === 'function' ? adminBatchCheckboxHtml('ticket', item.cloudId) : '')}
        <div class="show-card-main flex gap-3.5">
          ${ticketPosterPs ? `<div class="w-24 poster-square-box tour-poster-wrap shrink-0${isCanceled ? ' is-cancelled' : ''}">
            <img src="${ticketPosterPs}" alt="${safeCity}" data-cap="${safeCity} · 演出海报" data-original-poster="${String(item.originalPosterUrl || '').replace(/"/g, '&quot;')}" data-reschedule-info="${attrEsc(typeof buildRescheduleInfoText === 'function' ? buildRescheduleInfoText(item) : '')}" ${(typeof posterAttrsFor === 'function') ? posterAttrsFor(item, ticketPosterRaw, idx) : posterImgAttrs(ticketPosterPs, idx)} onload="this.classList.add(&#39;is-loaded&#39;)" onerror="handlePosterImageError(this)" onclick="event.stopPropagation(); openPosterLightbox(this.dataset.hdSrc || this.src, this.dataset.cap, this.dataset.originalPoster, undefined, this.dataset.rescheduleInfo)" class="cursor-zoom-in" title="点击查看海报" />
            ${isCanceled ? '<span class="poster-cancelled-stamp">已取消</span>' : (isRescheduled ? '<span class="poster-rescheduled-stamp">已改期</span>' : '')}
          </div>` : ''}
          <div class="show-card-body flex-1 min-w-0 space-y-1.5">
            <div class="show-card-head">
              <div class="show-card-top-row${ticketEditTopHtml ? ' has-admin-edit' : ''}">
                ${(typeof adminBatchCheckboxHtml === 'function' ? adminBatchCheckboxHtml('ticket', item.cloudId) : '')}
                <span class="show-card-artist-badge text-[11px] px-2 py-0.5 rounded text-white font-semibold shrink-0" style="background:${badge}">${item.artist}</span>
                ${ticketTopTagsHtml}
                <div class="card-head-right">
                  ${statusBadge ? `<span class="show-card-status-wrap">${statusBadge}</span>` : ''}
                </div>
              </div>
              <div class="show-card-title-row">
                <h3 class="show-card-title title-clickable font-bold text-base text-slate-900 leading-snug break-words" role="button" tabindex="0" title="点击查看完整演出信息与添加提醒" data-show-info data-info-title="${attrEsc(safeCity)}" data-info-venue="${attrEsc(item.venue)}" data-info-price="${attrEsc(ticketPriceText)}" data-info-date="${attrEsc(item.show_date)}" data-info-slot="${attrEsc(item.slot)}" data-info-sale="${attrEsc(item.saleInfo || item.sale_note || '')}" data-info-cloud-id="${attrEsc(item.cloudId)}">${safeCity}<span class="title-chevron" aria-hidden="true">›</span></h3>
                ${(!isVenueFreeShow(item) && hasShowPerks(item.perks)) ? `<button type="button" data-footer-tab="perks" data-tour-toggle="perks-drawer-${idx}" data-perks-title="${attrEsc(getPerksFoldTitle(item.perks))}" class="perks-title-badge" aria-expanded="false">🎟️ 限定福利</button>` : ''}
              </div>
            </div>
            <div class="card-venue-meta">
              <div class="card-venue-meta-main">
                <p class="show-card-meta show-card-date-row text-xs text-slate-500">${isCanceled
                  ? `<span class="show-canceled-date">📅 ${attrEsc(showDateLabel(item, item.show_date))}</span>`
                  : `<button type="button" class="meta-date-ics" title="点击添加到日历提醒" onclick="event.stopPropagation(); handleShowCalendarClick('${String(item.cloudId == null ? '' : item.cloudId).replace(/["'<>]/g, '')}')">📅 ${attrEsc(showDateLabel(item, item.show_date))}</button>`}</p>
                ${typeof tourRescheduleOriginHtml === 'function' ? tourRescheduleOriginHtml(item) : ''}
                ${item.venue ? `<p class="show-card-venue meta-expandable text-xs text-slate-500" data-full-text="${attrEsc(item.venue)}" title="${attrEsc(item.venue)}">📍 ${attrEsc(item.venue)}<span class="venue-copy-ico" aria-hidden="true">📋</span></p>` : ''}
                ${ticketMetaRowHtml}
                ${ticketPriceInline}
                ${ticketPriceDesktopExtra}
              </div>
            </div>
            ${safeBooth ? `<p class="text-[11px] text-slate-500 truncate" title="${safeBooth}">🛍️ 官方小卖部：${safeBooth}</p>` : ''}
            ${boothImgsHtml(boothImgs)}
            ${item.rescheduleNote ? `<p class="text-[11px] text-amber-700">📝 改期记录：${item.rescheduleNote}</p>` : ''}
            ${isCanceled && typeof getShowCancelNote === 'function' && getShowCancelNote(item) ? `<p class="show-cancel-note">📝 ${attrEsc(getShowCancelNote(item))}</p>` : ''}
            ${typeof tourReschedulePillHtml === 'function' ? tourReschedulePillHtml(item) : ''}
            <div class="flex items-center gap-1.5 flex-wrap">
              ${item.originalPosterUrl ? `<button type="button" class="tour-action-btn tour-action-btn--mini" data-official-poster="${attrEsc((typeof posterSrcFor === 'function') ? posterSrcFor(item, item.posterUrl || '') : (item.posterUrl || ''))}" data-original-poster="${attrEsc(item.originalPosterUrl)}" data-reschedule-info="${attrEsc(typeof buildRescheduleInfoText === 'function' ? buildRescheduleInfoText(item) : '')}" data-poster-title="${attrEsc(safeCity)} · 演出海报" onclick="event.stopPropagation(); openPosterLightboxFromButton(this)">🖼️ 对比初版海报</button>` : ''}
              ${typeof tourPosterHistoryButtonHtml === 'function' ? tourPosterHistoryButtonHtml(item, safeCity) : ''}
            </div>
          </div>
        </div>
        ${timePanel ? `<div class="archive-full-countdown">${timePanel}</div>` : ''}
        ${ticketMobileVenueActionsHtml ? `<div class="archive-full-venue-bar">${ticketMobileVenueActionsHtml}</div>` : ''}

        <div class="tour-actions-row tour-actions-row--primary pt-2 border-t border-slate-200/70">
          ${!isVenueFreeShow(item) ? `<button type="button" data-footer-tab="traffic" data-tour-toggle="guide-drawer-${idx}" class="tour-action-btn" aria-expanded="false">🚇 交通</button>` : ''}
          ${isCanceled ? '' : `<button type="button" class="tour-action-btn" data-travel-btn data-city="${attrEsc(item.city || safeCity)}" data-venue="${attrEsc(cleanVenue || safeCity)}" data-date="${attrEsc(String(item.show_date || '').slice(0, 10))}" data-title="${attrEsc(safeCity)}" onclick="event.stopPropagation(); openTravelHelperFromButton(this)">🚄 出行比价</button>`}
        </div>
        ${isCanceled ? '' : `<details class="tour-more-tools">
          <summary>更多场次工具（同款打卡、场馆体验、找搭子、抢票统计）</summary>
          <div class="tour-actions-row tour-actions-row--more">
            ${!isVenueFreeShow(item) ? `<button type="button" class="tour-action-btn" data-checkin-btn data-city="${attrEsc(item.city || safeCity)}" data-venue="${attrEsc(cleanVenue || safeCity)}" data-date="${attrEsc(String(item.show_date || '').slice(0, 10))}" data-title="${attrEsc(safeCity)}" onclick="event.stopPropagation(); openCheckinFromButton(this)">🍜 同款打卡</button>` : ''}
            ${item.venue && !isVenueFreeShow(item) ? `<button type="button" data-footer-tab="venue" data-tour-toggle="vexp-tour-drawer-${idx}" class="tour-action-btn" aria-expanded="false">${isShowStillRunning(item.show_date) ? '🛡️ 安检体验' : '📊 场馆体验'}</button>` : ''}
            <button type="button" data-footer-tab="buddy" data-tour-toggle="buddy-drawer-${idx}" class="tour-action-btn" aria-expanded="false">🤝 找搭子</button>
            ${item.venue && !isVenueFreeShow(item) ? `<button type="button" data-footer-tab="seats" data-tour-toggle="seat-drawer-${idx}" class="tour-action-btn" aria-expanded="false">🎟️ 抢票统计</button>` : ''}
          </div>
        </details>`}

        <div id="seat-drawer-${idx}" data-footer-panel="seats" class="hidden p-3 rounded-xl bg-slate-50 border border-slate-200">
          <div data-seat-table-host="${item.cloudId || idx}"></div>
        </div>

        <div id="guide-drawer-${idx}" data-footer-panel="traffic" class="hidden p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700 space-y-2.5 leading-relaxed">
          <div class="space-y-1.5">
            <div class="font-bold text-slate-900">🚇 交通路线</div>
            <div class="whitespace-pre-line">${safeTransport}</div>
            ${imgsStripHtml(transportImgs, 'guide', '交通路线图')}
          </div>
          ${safeEntryGuide || entryImgs.length ? `<div class="space-y-1.5 p-2 rounded-lg bg-amber-50/70 border border-amber-200/70">
            <div class="font-bold text-slate-900">🎫 入场须知</div>
            ${safeEntryGuide ? `<div class="whitespace-pre-line">${safeEntryGuide}</div>` : ''}
            ${imgsStripHtml(entryImgs, 'guide', '入场指引图')}
          </div>` : ''}
          ${typeof buildExitGuideCard === 'function' ? buildExitGuideCard(item) : ''}
        </div>

        ${(!isVenueFreeShow(item) && hasShowPerks(item.perks)) ? `<div id="perks-drawer-${idx}" data-footer-panel="perks" class="hidden p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700 space-y-2.5 leading-relaxed">${buildPerksFoldHtml(item.perks)}</div>` : ''}

        ${item.venue ? buildVenueExperienceDrawerHTML(item.venue, `vexp-tour-drawer-${idx}`, `vexp-tour-${item.cloudId || idx}`, safeCity, 'ticket', { showDate: item.show_date, artist: item.artist, city: safeCity }) : ''}

        <div id="buddy-drawer-${idx}" data-drawer-inner data-footer-panel="buddy" data-buddy-card="${item.cloudId}" class="hidden p-3.5 rounded-xl bg-slate-50 border border-slate-300 text-xs space-y-3">
          <div class="flex items-center justify-between flex-wrap gap-1">
            <span class="font-bold text-slate-900">🤝 同场观演搭子界面 · ${safeCity}</span>
            <span class="text-[11px] text-slate-500">免注册一键发布 · 全站实时可见 · 严禁票务交易</span>
          </div>

          <div class="buddy-privacy-strip">🔒 隐私保护：微信号/手机号等联系方式默认加密隐藏，仅双方互相点击同意后才会解锁展示</div>

          <div class="p-2.5 rounded-lg bg-white border border-slate-200 space-y-2.5">
            <div class="flex items-center justify-between flex-wrap gap-1.5">
              <span class="font-semibold text-slate-700">我的属性：</span>
              <div class="inline-flex gap-1.5 flex-wrap">
                ${[['group', '团粉'], ['solo', '唯粉'], ['cp', 'CP偏好']].map(([val, label]) => {
                  const active = pref.biasType === val;
                  return `<button type="button" onclick="changeBuddyBiasMode('${val}', event)" class="buddy-choice-btn${active ? ' is-active' : ''}" aria-pressed="${active}">${label}</button>`;
                }).join('')}
              </div>
            </div>

            ${pref.biasType === 'solo' ? `
              <div class="flex items-center gap-1.5 flex-wrap">
                <span class="text-[11px] text-slate-500">选择成员：</span>
                ${['岳岳', '木子洋', '灵超'].map(m => {
                  const active = pref.biasMembers.includes(m);
                  const color = getMemberHex(m);
                  return `
                    <button type="button" onclick="toggleBuddySoloMember('${m}', event)"
                      class="buddy-choice-btn${active ? ' is-active' : ''}"
                      style="--choice-dot:${color};" aria-pressed="${active}">
                      <span class="buddy-choice-dot" aria-hidden="true"></span>${active ? '<span class="buddy-choice-check" aria-hidden="true">✓</span>' : ''}${m}
                    </button>
                  `;
                }).join('')}
              </div>
            ` : pref.biasType === 'cp' ? `
              <div class="flex items-center gap-1.5 flex-wrap">
                <span class="text-[11px] text-slate-500">选择组合：</span>
                ${[['洋岳', '木子洋', '岳岳'], ['洋灵', '木子洋', '灵超'], ['灵岳', '灵超', '岳岳']].map(([label, m1, m2]) => {
                  const active = pref.biasMembers.includes(m1) && pref.biasMembers.includes(m2);
                  const bg = typeof buildCpGradient === 'function' ? buildCpGradient(m1, m2) : `linear-gradient(135deg, ${getMemberHex(m1)} 38%, ${getMemberHex(m2)} 62%)`;
                  return `
                    <button type="button" onclick="selectBuddyCpPair('${m1}', '${m2}', event)"
                      class="buddy-choice-btn${active ? ' is-active' : ''}"
                      style="--choice-dot:${bg};" aria-pressed="${active}">
                      <span class="buddy-choice-dot" aria-hidden="true"></span>${active ? '<span class="buddy-choice-check" aria-hidden="true">✓</span>' : ''}${label}
                    </button>
                  `;
                }).join('')}
              </div>
            ` : ''}

            <div class="space-y-2 pt-1 border-t border-slate-100">
              <span class="text-[11px] font-semibold text-slate-700">我的观演需求（预设标签多选）：</span>
              <div class="flex flex-wrap gap-1.5" data-buddy-tag-group>
                ${PRESET_BUDDY_TAGS.map(tag => {
                  const selected = (window.selectedBuddyTags[item.cloudId] || []).includes(tag);
                  return `
                    <button type="button" data-buddy-tag="${tag}" aria-pressed="${selected}"
                      onclick="toggleBuddyPresetTag('${item.cloudId}', this.dataset.buddyTag, event)"
                      class="buddy-choice-btn${selected ? ' is-active' : ''}">
                      ${selected ? '<span class="buddy-choice-check" aria-hidden="true">✓</span>' : ''}${tag}
                    </button>
                  `;
                }).join('')}
              </div>
              <div id="buddy-material-wrap-${item.cloudId}" class="${(window.selectedBuddyTags[item.cloudId] || []).includes('🎁 互换物料') ? '' : 'hidden'} space-y-1">
                <input id="buddy-material-${item.cloudId}" type="text" maxlength="24" autocomplete="off"
                  placeholder="要互换的物料名称：小卡 / 透扇 / 手幅…"
                  class="buddy-material-input" />
              </div>
            </div>

            <div class="space-y-1 pt-1 border-t border-slate-100" data-enter-scope>
              <span class="text-[11px] font-semibold text-slate-700">联系方式（选填，仅双方同意后互换）：</span>
              <div class="buddy-contact-row">
                <select id="buddy-platform-${item.cloudId}" class="buddy-platform-select">
                  ${BUDDY_PLATFORMS.map(pf => `<option value="${pf}">${pf}</option>`).join('')}
                </select>
                <input id="buddy-contact-${item.cloudId}" type="text" maxlength="30" autocomplete="off"
                  placeholder="账号 ID（勿填手机号/网址）" class="buddy-contact-input" />
              </div>
              <p class="buddy-safety-hint">⚠️ 严禁填写手机号、身份证号或转账链接，线下见面请核对票根并注意安全</p>
            </div>
          </div>

          <button type="button" data-enter-submit onclick="saveLocalBuddyIntent('${item.cloudId}', '${safeCity}', event)"
            class="tour-action-btn w-full font-semibold">
            🚀 一键发布搭子意向
          </button>

          <div class="space-y-1.5 pt-1">
            <div class="text-[11px] font-semibold text-slate-600">📋 本场搭子动态（<span data-buddy-count="${item.cloudId}">${buddyEntries.length}</span>）：全站公开可见</div>
            <div class="flex items-center gap-1.5 flex-wrap pb-0.5">
              ${[['all', '全部'], ['🎁 互换物料', '🎁 互换物料']].map(([val, label]) => {
                const on = (window.activeBuddyTagFilter[item.cloudId] || 'all') === val;
                return `<button type="button" class="buddy-filter-chip ${on ? 'is-active' : ''}" onclick="setBuddyTagFilter('${item.cloudId}', '${val}', event)">${label}</button>`;
              }).join('')}
            </div>
            <div data-buddy-list="${item.cloudId}" class="space-y-1.5">${renderBuddyListHtml(item.cloudId)}</div>
          </div>
        </div>
      </div>
    `;
  }).join('');

  restoreOpenTourDrawers();
  restoreFooterTabs();
  updateCountdowns();

  // 档案页前 6 张海报：eager 预加载 + 点亮（缓存命中时 onload 可能不触发）
  if (typeof preloadPosterImages === 'function') {
    const urls = Array.from(document.querySelectorAll('#tour-grid .poster-square-box img, #archive-timeline-list .poster-square-box img'))
      .map(img => img.getAttribute('src'))
      .filter(Boolean);
    preloadPosterImages(urls, 6);
  }
  if (typeof ensurePosterImagesVisible === 'function') {
    [0, 80, 300, 900].forEach(ms => setTimeout(() => ensurePosterImagesVisible(), ms));
  }
}


// 卡片日期栏：多日连开显示区间与场次数
function showDateLabel(item, fallback) {
  let label = '';
  try {
    if (typeof formatShowDateRangeLabel === 'function') {
      label = formatShowDateRangeLabel(item, fallback) || '';
    }
  } catch (e) { /* ignore */ }
  if (!label) label = String(fallback == null ? '' : fallback);
  // 仅清理日期行中的默认 HH:MM，不影响 item.slot 的音乐节专属时间表。
  return isFestivalShow(item) ? label.replace(/\s+\d{1,2}:\d{2}(?=\s|$)/g, '').trim() : label;
}

// 档案卡片开票明细：展开 / 收起其余轮次
function toggleArchiveSaleRounds(btn) {
  const box = btn && btn.closest ? btn.closest('.archive-sale-rounds') : null;
  if (!box) return;
  const open = box.classList.toggle('is-open');
  btn.setAttribute('aria-expanded', String(open));
  const total = btn.dataset.total || '';
  btn.textContent = open ? '收起 ▴' : `展开全部 ${total} 条 ▾`;
}

// 近期卡片开票明细：展开 / 收起其余轮次
function toggleSaleRoundsPanel(btn) {
  const panel = btn && btn.closest ? btn.closest('.sale-rounds-panel') : null;
  if (!panel) return;
  const open = panel.classList.toggle('is-open');
  btn.setAttribute('aria-expanded', String(open));
  const total = btn.dataset.total || '';
  btn.textContent = open ? '收起 ▴' : `展开全部 ${total} 条 ▾`;
}

function updateCountdowns() {
  const now = Date.now();
  let needRefresh = false;
  let needTimelineRefresh = false;
  document.querySelectorAll('.countdown-badge').forEach(el => {
    const raw = el.getAttribute('data-time') || '';
    // 与卡片状态同源：裸时间按北京时间绝对化，带偏移按偏移解析
    const target = typeof parseLocalTime === 'function'
      ? parseLocalTime(raw)
      : new Date(raw.replace(/-/g, '/')).getTime();
    if (isNaN(target)) { el.textContent = ''; return; }
    const diff = target - now;
    if (diff <= 0) {
      // 到点即清空，绝不显示 0 / 负数倒计时；随后按新状态重渲染（切换为已开票 / 已售罄）
      el.textContent = '';
      el._rd = null;
      if (el.getAttribute('data-countdown-plain') === '1') needTimelineRefresh = true;
      else needRefresh = true;
      return;
    }
    const d = Math.floor(diff / 86400000);
    const h = Math.floor((diff % 86400000) / 3600000);
    const m = Math.floor((diff % 3600000) / 60000);
    const s = Math.floor((diff % 60000) / 1000);
    const hh = String(h).padStart(2, '0');
    const mm = String(m).padStart(2, '0');
    const ss = String(s).padStart(2, '0');
    // data-countdown-plain：首页微时间轴状态栏用「X天 HH:MM:SS」，不带「剩」字拼接
    const plain = el.getAttribute('data-countdown-plain') === '1';
    if (typeof window.renderRollingCountdown === 'function') {
      const sep = { t: 'text', v: ':' };
      const tokens = plain
        ? [{ t: 'num', v: String(d) }, { t: 'text', v: '天 ' },
           { t: 'num', v: hh }, sep, { t: 'num', v: mm }, sep, { t: 'num', v: ss }]
        : [{ t: 'text', v: '剩 ' }, { t: 'num', v: String(d) }, { t: 'text', v: '天' },
           { t: 'num', v: hh }, sep, { t: 'num', v: mm }, sep, { t: 'num', v: ss }];
      window.renderRollingCountdown(el, tokens);
    } else {
      el.textContent = plain ? `${d}天 ${hh}:${mm}:${ss}` : `剩 ${d}天${hh}:${mm}:${ss}`;
    }
  });
  if (needTimelineRefresh && typeof renderUpcomingMiniTimeline === 'function') renderUpcomingMiniTimeline();
  if (typeof window.updateShowsV2Countdowns === 'function') {
    try { window.updateShowsV2Countdowns(now); } catch (e) { /* ignore */ }
  }
  if (needRefresh) renderTourCards();
}

// ================= 城市提取（数据无独立 city 字段） =================
// 优先从「… · 城市站」标题中取城市，取不到再从场馆字符串中兜底归一化，
// 卡片上的具体场馆展示保持不变，仅筛选维度由场馆改为城市。
const UNKNOWN_CITY = '未知城市';
const KNOWN_CITY_NAMES = [
  '北京', '上海', '广州', '深圳', '杭州', '南京', '合肥', '西安', '成都', '重庆', '武汉', '长沙', '苏州', '天津', '郑州', '青岛', '厦门', '沈阳',
  '福州', '济南', '石家庄', '佛山', '大连', '海口', '聊城', '南宁', '昆明', '贵阳', '南昌', '太原', '兰州', '长春', '哈尔滨', '乌鲁木齐', '呼和浩特',
  '银川', '西宁', '拉萨', '宁波', '无锡', '常州', '温州', '珠海', '东莞', '中山', '惠州', '汕头', '泉州', '烟台', '潍坊', '临沂', '洛阳', '徐州',
  '保定', '唐山', '大庆', '吉林', '鞍山', '抚顺', '包头', '鄂尔多斯', '扬州', '镇江', '泰州', '盐城', '湖州', '嘉兴', '绍兴', '金华', '台州',
  '芜湖', '蚌埠', '安庆', '桂林', '柳州', '三亚', '绵阳', '德阳', '宜宾', '遵义', '大理', '丽江', '张家界', '宜昌', '襄阳', '荆州', '株洲',
  '湘潭', '衡阳', '岳阳', '常德', '赣州', '九江', '上饶', '景德镇', '莆田', '漳州', '龙岩', '香港', '澳门', '台北',
  '峨眉山', '宝鸡', '赤峰', '乌兰察布', '晋中', '平遥', '敦煌', '嘉峪关', '酒泉', '张掖', '天水', '汉中', '安康',
  '南充', '泸州', '乐山', '眉山', '雅安', '西昌', '六盘水', '安顺', '凯里', '都匀', '曲靖', '玉溪', '普洱', '保山',
  '荆门', '十堰', '孝感', '黄石', '咸宁', '鄂州', '随州', '恩施', '仙桃', '潜江', '天门'
];

// 归一化城市名：去掉省市县区等行政区后缀与省名前缀（北京市 → 北京，广东省佛山市 → 佛山）。
function normalizeCityName(raw) {
  let name = String(raw || '').trim();
  if (!name) return '';
  name = name.replace(/^(?:中国|中华人民共和国)/, '');
  // 「XX市站 / XX站」先剥掉车站后缀，避免把「站」带进城市选项
  name = name.replace(/站$/g, '').trim();
  const cityMatches = [...name.matchAll(/([\u4e00-\u9fa5]{2,6})市/g)];
  if (cityMatches.length) name = cityMatches[cityMatches.length - 1][1];
  name = name.replace(/^.*?(?:省|自治区)/, '');
  name = name.replace(/[省市县区]$/g, '').trim();
  // 县级市 / 地区后缀：峨眉山市 → 峨眉山，阿拉善盟 → 阿拉善
  return name.replace(/(?:市|盟|地区)$/g, '').trim();
}

// 显式 city 字段优先：兼容「峨眉山市」「襄阳市」「XX市站」等写法，过滤无效占位值。
function normalizedExplicitCity(raw) {
  const name = normalizeCityName(raw);
  if (!name || !/^[\u4e00-\u9fa5]{2,10}$/.test(name)) return '';
  if (/^(?:未知城市|未知|待定场次|待定|暂无|演出现场|场馆待定)$/.test(name)) return '';
  if (/收官|加场|返场|首站|最终|巡演|演出|音乐节|演唱会|开票|预售|派对|狂欢/.test(name)) return '';
  return name;
}

function extractCityFromVenue(venue) {
  const text = String(venue || '').trim();
  if (!text) return '';
  const cityMatches = [...text.matchAll(/([\u4e00-\u9fa5]{2,6})市/g)];
  if (cityMatches.length) {
    const city = normalizeCityName(cityMatches[cityMatches.length - 1][1]);
    if (city) return city;
  }
  // “合肥·奕空间”“聊城·高新区…”这类「城市·场馆」结构
  const headMatch = text.match(/^([\u4e00-\u9fa5]{2,4})\s*[·\-—|]/);
  if (headMatch) {
    const head = normalizeCityName(headMatch[1]);
    if (head && KNOWN_CITY_NAMES.includes(head)) return head;
  }
  return KNOWN_CITY_NAMES.find(city => text.includes(city)) || '';
}

function extractShowCity(item, isArchive) {
  if (!item) return '';
  // 1) 显式 city 最可靠（近期场次与元数据都可能直接写「峨眉山市」「襄阳」）
  const explicit = normalizedExplicitCity(item.city);
  if (explicit) return explicit;
  const label = String((isArchive ? item.title : (item.city || item.title)) || '');
  // 2) 标题里的「XX站 / XX市站」
  const stopMatches = [...label.matchAll(/([\u4e00-\u9fa5]{2,6})站/g)];
  for (let i = stopMatches.length - 1; i >= 0; i--) {
    const candidate = normalizeCityName(stopMatches[i][1]);
    if (!candidate) continue;
    if (/收官|加场|返场|首站|最终|巡演|演出|音乐节|演唱会|开票|预售/.test(candidate)) continue;
    return candidate;
  }
  // 3) 「ONER|城市|场馆|日期」竖线标题：第二段就是城市
  if (label.includes('|')) {
    const parts = label.split('|').map(part => part.trim());
    const cityPart = (parts[0] === 'ARCHIVE' || /^ONER|^岳岳$|^木子洋$|^灵超$/.test(parts[0])) ? parts[2] : parts[1];
    const fromParts = normalizedExplicitCity(cityPart);
    if (fromParts) return fromParts;
  }
  // 4) 场馆名兜底
  return extractCityFromVenue(item.venue);
}

function getArchiveCity(item) {
  return extractShowCity(item, true) || UNKNOWN_CITY;
}

// 年份与城市筛选选项都从现有往日演出数据中动态去重生成。
function getArchiveYear(item) {
  const dateText = String(item?.showDate || item?.show_date || item?.date || '');
  const match = dateText.match(/\b(20\d{2})\b/);
  if (match) return match[1];
  const explicit = String(item?.year || '').trim();
  return /^20\d{2}$/.test(explicit) ? explicit : '';
}

// 往日演出回顾数据源：ARCHIVE 记录 + 已落幕的演出记录（统一用 isShowEnded 判定）
// 修复：线上已显示「已落幕」但只存在 tickets 里的场次（如 2026-11-20 西安站）此前不会进档案
function getArchiveSourceList() {
  const archives = Array.isArray(AppState.cloudArchives) ? AppState.cloudArchives : [];
  const tickets = Array.isArray(AppState.cloudTickets) ? AppState.cloudTickets : [];
  const endedTickets = tickets
    .filter(t => typeof isShowEnded === 'function' ? isShowEnded(t) : false)
    .map(t => ({
      ...t,
      title: t.city || t.title || '',
      showDate: String(t.show_date || t.showDate || t.date || '').slice(0, 10),
      showTime: t.show_time || t.showTime || '',
      city: t.city || '',
      status: typeof isTourCancelled === 'function' && isTourCancelled(t)
        ? 'canceled'
        : (typeof isShowPostponed === 'function' && isShowPostponed(t) ? 'postponed' : '已落幕'),
      archivedFromTicket: true
    }));
  // 不再走语义合并（同城/同前缀会把多场档案误判为同一场），只按「云端 ID 或 场馆+日期+场次」硬去重
  const rawList = archives.concat(endedTickets);
  const seen = new Set();
  return rawList.filter(item => {
    if (!item) return false;
    const idKey = item.cloudId == null ? '' : String(item.cloudId).trim();
    const datePart = String(item.showDate || item.show_date || item.date || '').slice(0, 10);
    const venueKey = typeof buildShowKey === 'function'
      ? buildShowKey(item.venue || '', item.title || '')
      : `${item.venue || ''}|${item.title || ''}`;
    const timePart = String(item.showTime || item.show_time || '').trim();
    const key = idKey ? `id:${idKey}` : `${venueKey}|${datePart}|${timePart}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

// ================= 品牌认领活动 ↔ 演出库 / 足迹联动 =================
function brEventNorm(v) {
  return String(v == null ? '' : v).toLowerCase()
    .replace(/[\s·•・「」『』《》【】\[\]()（）\-—–_/\\|,，.。!！?？:：'"“”‘’+]/g, '');
}

function brEventLcs(a, b) {
  if (!a || !b) return 0;
  let best = 0;
  const prev = new Array(b.length + 1).fill(0);
  for (let i = 1; i <= a.length; i++) {
    let diag = 0;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j];
      if (a[i - 1] === b[j - 1]) {
        prev[j] = diag + 1;
        if (prev[j] > best) best = prev[j];
      } else {
        prev[j] = 0;
      }
      diag = tmp;
    }
  }
  return best;
}

const BR_EVENT_STOPS = [
  '巡回演唱会', '音乐嘉年华', '收官站', '特别站', '签售会', '活动造型', '日常造型',
  '同款造型', '同日活动', '独家专访', '音乐季', '音乐节', '巡回', '巡演', '演唱会',
  '认领帖', '拍摄', '直播', '活动', '造型', '加场', '专场', '站'
].sort((a, b) => b.length - a.length);

const BR_EXTRA_CITIES = [
  '北京', '上海', '广州', '深圳', '成都', '杭州', '南京', '武汉', '西安', '重庆', '天津', '青岛',
  '大连', '厦门', '长沙', '郑州', '合肥', '福州', '济南', '昆明', '贵阳', '南宁', '海口', '三亚',
  '太原', '石家庄', '沈阳', '长春', '哈尔滨', '呼和浩特', '银川', '兰州', '西宁', '乌鲁木齐',
  '南昌', '苏州', '无锡', '宁波', '佛山', '东莞', '珠海', '温州', '烟台', '威海', '包头', '赤峰',
  '东营', '唐山', '保定', '大同', '临汾', '洛阳', '宜昌', '襄阳', '柳州', '桂林', '绵阳', '宜宾'
];

function brParseShowRecord(item) {
  if (!item) return null;
  let rawTitle = String(item.title || item.name || item.city || '').trim();
  let title = rawTitle;
  if (rawTitle.includes('|')) {
    const parts = rawTitle.split('|');
    if (parts[0] === 'ARCHIVE') title = parts[2] || rawTitle;
    else if (parts.length >= 4) title = parts[1] || rawTitle;
  }
  let meta = {};
  const rawPlat = String(item.platform || '');
  const jsonStart = rawPlat.indexOf('{');
  if (jsonStart >= 0) {
    try { meta = JSON.parse(rawPlat.slice(jsonStart)) || {}; } catch (e) { meta = {}; }
  }
  const rawDate = item.showDate || item.show_date || item.date || item.ticket_time
    || (rawTitle.includes('|') ? (rawTitle.split('|')[3] || '') : '')
    || meta.date || '';
  const date = String(rawDate).slice(0, 10);
  let city = String(item.city || meta.city || '').trim();
  if (!city && typeof getArchiveCity === 'function') {
    try { city = String(getArchiveCity(item) || '').trim(); } catch (e) { city = ''; }
  }
  city = city.replace(/站$/, '').trim();
  if (city.includes('未知')) city = '';
  const theme = String(item.theme || meta.theme || '').trim();
  const venue = String(item.venue || meta.venue || '').trim();
  const cloudId = item.cloudId != null && String(item.cloudId).trim() !== ''
    ? String(item.cloudId).trim()
    : (item.id != null ? String(item.id).trim() : '');
  const cleanTitle = title.replace(/^ONER\s*[|\/]\s*/i, '').trim() || rawTitle;
  let displayTitle = cleanTitle;
  if (typeof formatShowTitle === 'function') {
    try {
      displayTitle = formatShowTitle({ ...item, title: cleanTitle, theme, city }, cleanTitle) || cleanTitle;
    } catch (e) { displayTitle = cleanTitle; }
  }
  return {
    title: displayTitle,
    rawTitle: cleanTitle,
    theme,
    venue,
    city,
    date,
    cloudId,
    raw: item
  };
}

function brCollectShowRecords() {
  const out = [];
  const seen = new Set();
  const add = (item) => {
    const rec = brParseShowRecord(item);
    if (!rec || !rec.title) return;
    const key = rec.cloudId ? `id:${rec.cloudId}` : `${rec.date}|${rec.title}|${rec.venue}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push(rec);
  };
  try {
    if (typeof getArchiveSourceList === 'function') getArchiveSourceList().forEach(add);
  } catch (e) { /* ignore */ }
  try {
    (Array.isArray(AppState.cloudTickets) ? AppState.cloudTickets : []).forEach(add);
  } catch (e) { /* ignore */ }
  return out;
}

function brPickShowByDate(cands, rowDate) {
  if (!cands.length) return null;
  if (cands.length === 1) return cands[0];
  let pool = cands.slice();
  if (rowDate) {
    const exact = pool.filter(x => x.date === rowDate);
    if (exact.length === 1) return exact[0];
    if (exact.length > 1) pool = exact;
    else {
      const before = pool.filter(x => x.date && x.date <= rowDate).sort((a, b) => b.date.localeCompare(a.date));
      if (before.length) return before[0];
      const after = pool.filter(x => x.date && x.date > rowDate).sort((a, b) => a.date.localeCompare(b.date));
      if (after.length) return after[0];
    }
  }
  const signatures = new Set(pool.map(x => `${brEventNorm(x.title)}|${brEventNorm(x.city)}`));
  if (signatures.size === 1) {
    return pool.slice().sort((a, b) => String(b.date).localeCompare(String(a.date)))[0];
  }
  return null;
}

function findShowForBrandEvent(eventName, rowDate) {
  const ev = String(eventName || '').trim();
  if (!ev) return null;
  const records = brCollectShowRecords();
  if (!records.length) return null;
  const evNorm = brEventNorm(ev);
  const cities = Array.from(new Set(
    records.map(r => brEventNorm(r.city)).concat(BR_EXTRA_CITIES.map(brEventNorm))
  )).filter(c => c.length >= 2).sort((a, b) => b.length - a.length);
  let rem = evNorm.split('oner').join('');
  cities.forEach(c => { if (rem.includes(c)) rem = rem.split(c).join(''); });
  BR_EVENT_STOPS.forEach(sw => { rem = rem.split(brEventNorm(sw)).join(''); });
  const rowDateNorm = /^\d{4}-\d{2}-\d{2}$/.test(String(rowDate || '')) ? String(rowDate).slice(0, 10) : '';
  const scored = records.map(rec => {
    const cityNorm = brEventNorm(rec.city);
    const cityHit = Boolean(cityNorm && evNorm.includes(cityNorm));
    const blob = brEventNorm([rec.title, rec.theme, rec.venue, rec.city].filter(Boolean).join(' '));
    const lcs = rem ? brEventLcs(rem, blob) : 0;
    return { ...rec, cityHit, lcs, blob };
  });
  const maxLcs = scored.reduce((m, x) => Math.max(m, x.lcs), 0);
  let picked = null;
  if (maxLcs >= 3) {
    let pool = scored.filter(x => x.lcs === maxLcs);
    if (pool.length > 1 && pool.some(x => x.cityHit)) {
      const cityPool = pool.filter(x => x.cityHit);
      if (cityPool.length) pool = cityPool;
    }
    picked = brPickShowByDate(pool, rowDateNorm);
  } else if (maxLcs === 2) {
    let pool = scored.filter(x => x.lcs === maxLcs);
    if (pool.length > 1 && pool.some(x => x.cityHit)) {
      const cityPool = pool.filter(x => x.cityHit);
      if (cityPool.length) pool = cityPool;
    }
    picked = brPickShowByDate(pool, rowDateNorm);
  } else if (!rem && rowDateNorm) {
    const pool = scored.filter(x => x.cityHit && x.date === rowDateNorm);
    if (pool.length === 1) picked = pool[0];
  }
  return picked;
}

function openShowInfoFromRecord(rec) {
  if (!rec) return;
  const tmp = document.createElement('div');
  tmp.dataset.infoTitle = rec.title || '';
  tmp.dataset.infoVenue = rec.venue || '';
  tmp.dataset.infoPrice = rec.price || '';
  tmp.dataset.infoDate = rec.date || '';
  tmp.dataset.infoSlot = rec.slot || '';
  tmp.dataset.infoSale = rec.sale || '';
  tmp.dataset.infoCloudId = rec.cloudId || '';
  tmp.dataset.infoCity = rec.city || '';
  if (typeof openShowInfoModal === 'function') openShowInfoModal(tmp);
}

function focusShowFromBrandEvent(eventName, rowDate) {
  const rec = findShowForBrandEvent(eventName, rowDate);
  if (!rec) {
    if (typeof showToast === 'function') showToast('演出库里暂时没找到这场');
    return false;
  }
  try { if (typeof closeBrandModal === 'function') closeBrandModal(); } catch (e) { /* ignore */ }
  try { if (typeof switchMainTab === 'function') switchMainTab('shows'); } catch (e) { /* ignore */ }
  try {
    const yearEl = document.getElementById('archive-year-filter');
    const cityEl = document.getElementById('archive-city-filter');
    if (yearEl) yearEl.value = 'all';
    if (cityEl) cityEl.value = 'all';
    if (typeof AppState !== 'undefined' && AppState) {
      AppState.activeArchiveType = 'ALL';
      AppState.activeArchiveYear = 'ALL';
      AppState.activeArchiveCity = 'ALL';
    }
    if (typeof resetArchivePage === 'function') resetArchivePage();
    if (typeof setShowsArchiveTab === 'function') setShowsArchiveTab('past');
    if (typeof renderArchiveTimeline === 'function') renderArchiveTimeline();
  } catch (e) { /* ignore */ }
  window.setTimeout(() => {
    try { openShowInfoFromRecord(rec); } catch (e) { /* ignore */ }
  }, 80);
  return true;
}

window.findShowForBrandEvent = findShowForBrandEvent;
window.focusShowFromBrandEvent = focusShowFromBrandEvent;

// 连开多日的档案：云端仍是一条记录，仅在展示层按日期拆成多张日次卡片。
// 每张卡片保留原 cloudId 供编辑/专题/场馆等共享能力使用，但用独立的 data-show-card 键避免面板串场。
function expandArchiveMultiDayItems(list) {
  const maxDays = 10;
  return (Array.isArray(list) ? list : []).flatMap(item => {
    if (!item || item._splitDay) return [item];
    // 音乐节本身依赖多日时间表，仍保持单张合集卡；只拆巡演/周年等连开场次。
    if (typeof isFestivalShow === 'function' && isFestivalShow(item)) return [item];
    const range = typeof getShowRangeInfo === 'function' ? getShowRangeInfo(item) : null;
    const days = (range && typeof buildShowDateSpan === 'function')
      ? buildShowDateSpan(range.startDate, range.endDate, maxDays + 1)
      : [];
    if (days.length < 2 || days.length > maxDays) return [item];
    const baseId = String(item.cloudId == null ? '' : item.cloudId).trim();
    const rounds = Array.isArray(item.rounds) ? item.rounds : [];
    const year = String(days[0] || '').slice(0, 4);
    const roundDay = (round) => {
      const direct = String(round && (round.show_date || round.showDate || round.date) || '').trim();
      if (/^\d{4}-\d{2}-\d{2}/.test(direct)) return direct.slice(0, 10);
      const tag = String(round && round.platform || '').match(/第\s*\d\s*场\s*(\d{2})-(\d{2})/);
      return tag ? `${year}-${tag[1]}-${tag[2]}` : '';
    };
    // 时间线按日期降序，日次卡片也保持降序（末场在上）；第 N 场仍按正序编号。
    return days.slice().reverse().map((day, idx) => {
      const dayIndex = days.length - 1 - idx;
      return {
        ...item,
        date: day,
        show_date: day,
        showDate: day,
        endDate: day,
        end_date: day,
        rounds: rounds.filter(round => {
          const rd = roundDay(round);
          return !rd || rd === day;
        }),
        _splitDay: day,
        _splitDayIndex: dayIndex,
        _splitTotal: days.length,
        _originShowDate: item.showDate || item.show_date || item.date || '',
        _originEndDate: item.endDate || item.end_date || '',
        _cardKey: idx === 0 ? (baseId || `split-${dayIndex}`) : `${baseId || 'split'}__d${idx + 1}`
      };
    });
  });
}

function updateArchiveFilterOptions() {
  const yearSel = document.getElementById('archive-year-filter');
  const archiveSource = getArchiveSourceList();
  if (typeof renderArchiveTypeFilterChips === 'function') renderArchiveTypeFilterChips();

  if (yearSel) {
    const current = yearSel.value || AppState.activeArchiveYear || 'ALL';
    const years = [...new Set(archiveSource.map(getArchiveYear).filter(Boolean))].sort((a, b) => Number(b) - Number(a));
    yearSel.innerHTML = `<option value="all">全部年份</option>` + years.map(y => `<option value="${y}">${y} 年</option>`).join('');
    yearSel.value = years.includes(current) ? current : 'all';
  }

  const citySel = document.getElementById('archive-city-filter');
  if (citySel) {
    const current = citySel.value || AppState.activeArchiveCity || 'ALL';
    const cityMap = new Map();
    archiveSource.forEach(a => {
      const city = getArchiveCity(a);
      const entry = cityMap.get(city) || { label: city, count: 0 };
      entry.count += 1;
      cityMap.set(city, entry);
    });
    const cities = [...cityMap.values()].sort((a, b) =>
      (b.count - a.count) || a.label.localeCompare(b.label, 'zh-Hans-CN')
    );
    citySel.innerHTML = `<option value="all">全部城市</option>` + cities.map(c => {
      const safe = String(c.label).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      return `<option value="${safe}" title="${safe}">${safe}（${c.count}场）</option>`;
    }).join('');
    const resolved = /^all$/i.test(current) || cityMap.has(String(current).trim()) ? current : 'all';
    citySel.value = resolved;
    AppState.activeArchiveCity = resolved;
  }
}

function updateArchiveYearOptions() {
  updateArchiveFilterOptions();
}

let archivePage = 1;
const ARCHIVE_PAGE_SIZE = 8;

function resetArchivePage() {
  archivePage = 1;
}
window.resetArchivePage = resetArchivePage;

function gotoArchivePage(page) {
  const next = Math.max(1, Math.floor(Number(page) || 1));
  if (next === archivePage) return;
  archivePage = next;
  renderArchiveTimeline();
  const anchor = document.getElementById('archive-timeline-list');
  if (anchor && typeof anchor.scrollIntoView === 'function') {
    try { anchor.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) { /* ignore */ }
  }
}
window.gotoArchivePage = gotoArchivePage;

function archivePagerHtml(page, total, count) {
  if (total <= 1) return '';
  const from = (page - 1) * ARCHIVE_PAGE_SIZE + 1;
  const to = Math.min(count, page * ARCHIVE_PAGE_SIZE);
  return `<div class="archive-pager">
    <div class="archive-pager-inner">
      <button type="button" class="archive-pager-btn" ${page <= 1 ? 'disabled' : ''} onclick="gotoArchivePage(${page - 1})">上一页</button>
      <span class="archive-pager-info">${page} / ${total}</span>
      <button type="button" class="archive-pager-btn" ${page >= total ? 'disabled' : ''} onclick="gotoArchivePage(${page + 1})">下一页</button>
    </div>
    <div class="archive-pager-hint">第 ${from}-${to} 场 / 共 ${count} 场</div>
  </div>`;
}

function normalizeArchiveTypeFilter(type) {
  const raw = String(type == null ? '' : type).trim();
  if (!raw || /^all$/i.test(raw)) return 'ALL';
  if (/^cancelled$/i.test(raw)) return 'CANCELLED';
  return typeof normalizeShowCategory === 'function' ? normalizeShowCategory(raw) : raw;
}

// 类型筛选胶囊按「实际存在的分类」动态渲染：巡演 / 音乐节 / 周年派对 / 见面会 / 演唱会 / 其他
function renderArchiveTypeFilterChips() {
  const box = document.getElementById('arc-type-filter');
  if (!box) return;
  const source = typeof filterVisibleShowRecords === 'function'
    ? filterVisibleShowRecords(getArchiveSourceList())
    : getArchiveSourceList();
  const nonCanceledSource = source.filter(it => !(typeof isTourCancelled === 'function' ? isTourCancelled(it) : (typeof isShowCanceled === 'function' && isShowCanceled(it))));
  const counts = new Map();
  nonCanceledSource.forEach(item => {
    const key = resolveShowCategoryKey(item);
    counts.set(key, (counts.get(key) || 0) + 1);
  });
  let active = normalizeArchiveTypeFilter(AppState.activeArchiveType);
  // 数据变化后当前分类可能已不存在：自动回到「全部」，避免筛出空列表
  if (active !== 'ALL' && active !== 'CANCELLED' && !counts.get(active)) {
    active = 'ALL';
    AppState.activeArchiveType = 'ALL';
  }
  const order = (typeof SHOW_CATEGORY_ORDER !== 'undefined' ? SHOW_CATEGORY_ORDER : ['tour', 'festival'])
    .filter(key => counts.get(key));
  const listed = new Set(order);
  counts.forEach((_, key) => { if (!listed.has(key)) order.push(key); });
  const canceledCount = source.length - nonCanceledSource.length;
  const chips = [{ key: 'ALL', label: '全部', count: nonCanceledSource.length }].concat(order.map(key => {
    const meta = typeof getShowCategoryMeta === 'function' ? getShowCategoryMeta(key) : { label: key, icon: '' };
    const label = `${meta.icon ? `${meta.icon} ` : ''}${meta.label || key}`;
    return { key, label, count: counts.get(key) || 0 };
  }));
  if (canceledCount > 0) {
    chips.push({ key: 'CANCELLED', label: '🚫 已取消', count: canceledCount });
  }
  box.innerHTML = chips.map(chip => `<button type="button" data-arc-type="${attrEsc(chip.key)}" onclick="setArchiveTypeFilter('${attrEsc(chip.key)}')" class="seg-btn${chip.key === active ? ' is-active' : ''}" aria-pressed="${chip.key === active ? 'true' : 'false'}">${attrEsc(chip.label)}<span class="arc-type-count">${chip.count}</span></button>`).join('');
  // 一行放不下时露出「更多」按钮，点开再折成多行，避免用户不知道右边还能滑
  requestAnimationFrame(() => syncArcTypeMoreBtn());
}

function syncArcTypeMoreBtn() {
  const box = document.getElementById('arc-type-filter');
  if (!box) return;
  // 横滑到尽头时移除右端渐隐；滚动监听只绑一次，rAF 节流
  const atEnd = box.scrollLeft + box.clientWidth >= box.scrollWidth - 2;
  box.classList.toggle('is-at-end', atEnd);
  if (!box.dataset.arcScrollBound) {
    box.dataset.arcScrollBound = '1';
    box.addEventListener('scroll', () => requestAnimationFrame(syncArcTypeMoreBtn), { passive: true });
  }
  const btn = document.getElementById('arc-type-more');
  if (!btn) return;
  const open = box.classList.contains('is-open');
  const overflow = box.scrollWidth > box.clientWidth + 2;
  btn.classList.toggle('hidden', !overflow && !open);
  btn.textContent = open ? '收起 ▴' : '更多 ▾';
  btn.setAttribute('aria-expanded', open ? 'true' : 'false');
}

function toggleArcTypeMore(btn) {
  const box = document.getElementById('arc-type-filter');
  if (!box) return;
  const open = box.classList.toggle('is-open');
  if (btn) {
    btn.textContent = open ? '收起 ▴' : '更多 ▾';
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
  }
}
window.toggleArcTypeMore = toggleArcTypeMore;
window.syncArcTypeMoreBtn = syncArcTypeMoreBtn;
window.renderArchiveTypeFilterChips = renderArchiveTypeFilterChips;

function setArchiveTypeFilter(type) {
  archivePage = 1;
  AppState.activeArchiveType = normalizeArchiveTypeFilter(type);
  renderArchiveTypeFilterChips();
  renderArchiveTimeline();
}
window.setArchiveTypeFilter = setArchiveTypeFilter;

// 数据加载失败时的可见提示（接口报错不能静默显示成“暂无演出”）。
function formatClockHm(ts) {
  const d = new Date(Number(ts) || 0);
  if (Number.isNaN(d.getTime())) return '';
  const pad = n => String(n).padStart(2, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function getShowLoadErrorText() {
  return String(AppState.showLoadError || '').replace(/[<>]/g, '').trim();
}

function renderArchiveTimeline() {
  const box = document.getElementById('archive-timeline-list');
  if (!box) return;
  try {
    renderArchiveTimelineBody(box);
  } catch (err) {
    if (window.console && console.warn) console.warn('[archive] 渲染失败', err);
    box.innerHTML = `<div class="text-xs text-rose-600 py-4">⚠️ 往日演出档案渲染出错，请刷新页面或点击页脚「刷新同步」重试。</div>`;
  }
}


function toggleCancelledArchiveList(btn) {
  const wrap = btn && btn.closest ? btn.closest('.cancelled-archive-collapse') : null;
  const body = wrap ? wrap.querySelector('.cancelled-archive-body') : null;
  const caret = btn ? btn.querySelector('.cancelled-archive-caret') : null;
  if (!body) return;
  const willOpen = body.classList.contains('hidden');
  body.classList.toggle('hidden', !willOpen);
  btn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
  if (caret) caret.textContent = willOpen ? '收起 ▴' : '展开查看 ▾';
}
window.toggleCancelledArchiveList = toggleCancelledArchiveList;

function renderArchiveTimelineBody(box) {
  updateArchiveFilterOptions();
  // 筛选默认值统一归一：'' / null / 'all' 一律视为「全部」，避免默认状态误过滤掉全部演出。
  const rawYear = document.getElementById('archive-year-filter')?.value;
  const rawCity = document.getElementById('archive-city-filter')?.value;
  let year = (!rawYear || /^all$/i.test(String(rawYear).trim())) ? 'ALL' : String(rawYear).trim();
  const city = (!rawCity || /^all$/i.test(String(rawCity).trim())) ? 'ALL' : String(rawCity).trim();
  AppState.activeArchiveCity = city;
  const archiveType = normalizeArchiveTypeFilter(AppState.activeArchiveType);
  const source = filterVisibleShowRecords(getArchiveSourceList());
  // 「全部」不做分类过滤；其余分类按分类键精确匹配，周年派对 / 见面会 / 演唱会等同样可筛
  const isCanceledShowItem = (it) => (typeof isTourCancelled === 'function' ? isTourCancelled(it) : (typeof isShowCanceled === 'function' && isShowCanceled(it)));
  const inType = (a) => {
    if (archiveType === 'CANCELLED') return isCanceledShowItem(a);
    if (isCanceledShowItem(a)) return false;
    return archiveType === 'ALL' || resolveShowCategoryKey(a) === archiveType;
  };

  // 切换分类后，如当前年份在新分类下无数据，自动回到「全部年份」
  if (year !== 'ALL' && !source.some(a => inType(a) && getArchiveYear(a) === year)) {
    year = 'ALL';
    AppState.activeArchiveYear = 'ALL';
    const yearEl = document.getElementById('archive-year-filter');
    if (yearEl) yearEl.value = 'all';
  }

  // 往日演出统一按演出日期时间正序排列，同日多场按开场时间、记录 ID 次级排序。
  const filtered = source
    .filter(a => {
      if (!inType(a)) return false;
      // 年份 / 城市识别不出来（日期或城市字段异常）时不做筛选丢弃，交给「全部」兜底渲染
      if (year !== 'ALL') {
        const archiveYear = getArchiveYear(a);
        if (archiveYear && archiveYear !== year) return false;
      }
      if (city !== 'ALL') {
        const archiveCity = getArchiveCity(a);
        if (archiveCity && archiveCity !== city) return false;
      }
      return true;
    })
    .sort((a, b) => compareShowChronology(b, a)); // 按演出日期降序：最新场次在最前

  if (!filtered.length) {
    const loadErr = getShowLoadErrorText();
    if (loadErr) {
      box.innerHTML = `<div class="text-xs text-rose-600 py-4">⚠️ 往日演出档案加载失败：${loadErr}。请点击页脚「刷新同步」重试。</div>`;
    } else if (!source.length) {
      const syncLabel = AppState.lastTourSyncAt
        ? `最近同步 ${formatClockHm(AppState.lastTourSyncAt)}`
        : '尚未完成同步';
      box.innerHTML = `<div class="archive-empty-state">
        <p class="text-sm text-slate-500">📭 暂无已落幕的往日场次</p>
        <p class="text-[11px] text-slate-400 mt-1">已落幕的场次会自动归入这里（${syncLabel}）。若确信有旧场次，多为数据尚未同步，可点下方重新同步。</p>
        <button type="button" class="tour-action-btn tour-action-btn--mini mt-2" onclick="loadTourData(true)">🔄 重新同步演出数据</button>
      </div>`;
    } else {
      box.innerHTML = `<div class="text-xs text-slate-400 py-4">暂无符合筛选条件的往日演出档案，可切换「全部年份 / 全部城市」再试。</div>`;
    }
    return;
  }

  const displayList = expandArchiveMultiDayItems(filtered);
  const totalPages = Math.max(1, Math.ceil(displayList.length / ARCHIVE_PAGE_SIZE));
  if (!Number.isFinite(archivePage) || archivePage < 1) archivePage = 1;
  if (archivePage > totalPages) archivePage = totalPages;
  const pageStart = (archivePage - 1) * ARCHIVE_PAGE_SIZE;
  const showList = displayList.slice(pageStart, pageStart + ARCHIVE_PAGE_SIZE);
  if (typeof window.renderShowsV2ArchiveTimelineBody === 'function' && typeof window.isShowsV2TrialEnabled === 'function' && window.isShowsV2TrialEnabled()) {
    window.renderShowsV2ArchiveTimelineBody(box, { showList, filtered, totalPages, archivePage, archiveType });
    return;
  }
  const buildArchiveCardHtml = (item, idx) => {
    const badge = (ARTIST_COLORS[item.artist] || ARTIST_COLORS['ONER']).bg;
    const displayArchiveTitle = typeof formatShowTitle === 'function' ? formatShowTitle(item, item.title) : item.title;
    const safeTitle = String(displayArchiveTitle || '').replace(/['"<>]/g, '');
    const slotPopoverId = `arc-slot-pop-${item.cloudId || idx}`;
    const safeBooth = String(item.merchBooth || '').replace(/['"<>]/g, '');
    const boothImgs = boothImgsOf(item);
    const isCanceled = typeof isTourCancelled === 'function' ? isTourCancelled(item) : (typeof isShowCanceled === 'function' && isShowCanceled(item));
    const isPostponed = typeof isShowPostponed === 'function' && isShowPostponed(item);
    const isRescheduled = typeof isShowRescheduled === 'function' && isShowRescheduled(item);
    const lifecycleChip = isCanceled
      ? `<span class="tour-status-badge is-cancelled">🚫 已取消</span>`
      : isRescheduled
        ? `<span class="show-status-chip show-status-chip--rescheduled">🔄 已改期${(typeof isShowEnded === 'function' && isShowEnded(item)) ? ' · 已落幕' : ''}</span>`
        : isPostponed
          ? `<span class="show-status-chip show-status-chip--postponed">⏳ 已延期</span>`
          : '';
    // 所属专题信息：优先展示数据里的专题名，回退到归一化后的专题键。
    const isFest = isFestivalShow(item);
    const seriesKey = resolveShowSeriesKey(item, true);
    const seriesCount = seriesKey ? countSeriesShows(seriesKey) : 0;
    const hasSeries = Boolean(seriesKey) && (isFest || seriesCount >= 2);
    const jumpTheme = isFest ? '__ALL_FESTIVALS__' : seriesKey;
    const safeJumpTheme = String(jumpTheme).replace(/['"<>]/g, '');
    const footprintSaved = findFootprintIndex({
      showKey: buildShowKey(item.venue, safeTitle),
      title: safeTitle,
      date: item.showDate,
      venue: item.venue
    }) >= 0;
    const venueStats = computeVenueExperienceStats(item.venue);
    const planChipHtml = (!isCanceled && (typeof isShowEnded === 'function' ? !isShowEnded(item) : (typeof isShowUpcomingOrToday === 'function' && isShowUpcomingOrToday(item.showDate))))
      ? (() => {
          const pk = planShowKeyOf(item.cloudId, item.venue, safeTitle, item.showDate).replace(/['"<>]/g, '');
          const on = isShowPlanned(pk);
          return `<button type="button" class="plan-chip tour-top-badge ${on ? 'is-active' : ''}" aria-pressed="${on ? 'true' : 'false'}" title="标记计划前往（不计入已观演场次）" onclick="event.stopPropagation(); togglePlannedShowFromCard(this, '${pk}')">${on ? '✓ 想去' : '+ 想去'}</button>`;
        })()
      : '';
    const footprintChipHtml = isCanceled ? '' : `<button type="button" title="添加或查看该场足迹" onclick="event.stopPropagation(); recordFootprintFromShow('${safeTitle}', '${item.showDate}', '${item.venue}', '${item.artist}')" class="plan-chip footprint-chip tour-top-badge ${footprintSaved ? 'is-active' : ''}">${footprintSaved ? '✓ 足迹' : '+ 足迹'}</button>`;
    const archiveShowtimePillHtml = isCanceled ? '' : buildShowtimePillHtml(item.slot, item.scheduleImgs, { galleryId: `archive-showtime-${idx}`, title: safeTitle, showId: item.cloudId || item.id });
    // 音乐节的日期行不重复展示默认开演钟点；下方专属时间表仍独立保留。
    const archiveClockTime = isFest ? '' : String(item.showTime || '').trim();
    const archiveCanEdit = canEditContent();
    // 与「+ 足迹」共用胶囊样式并紧跟其后，桌面与手机端保持一致。
    const archiveEditTopHtml = archiveCanEdit ? `<button type="button" data-edit-show="${String(item.cloudId == null ? '' : item.cloudId).replace(/"/g, '&quot;')}" data-edit-kind="archive" data-edit-title="${safeTitle.replace(/"/g, '&quot;')}" data-edit-date="${String(item._originShowDate || item.showDate || '').slice(0, 10)}" class="plan-chip footprint-chip tour-top-badge card-edit-pill">✏️ 编辑</button>` : '';
    const archiveMetaRowHtml = archiveShowtimePillHtml ? `<div class="showtime-meta-row">${archiveShowtimePillHtml}</div>` : '';
    // 多轮开票明细：保留真实轮次名（两场连开同为预售时都显示「预售」+场次标签）
    const archiveRoundsRaw = Array.isArray(item.rounds) ? item.rounds.filter(Boolean) : [];
    const archiveRoundList = archiveRoundsRaw.map((round, i) => ({
      ...round,
      index: i,
      ts: parseLocalTime(round.sale_time),
      status: normalizeSaleRoundStatus(round.status),
      roundLabel: saleRoundDisplayName(round, i),
      platformText: saleRoundPlatformText(round),
      showTag: saleRoundShowTag(round)
    }));
    const archiveNextRound = archiveRoundList
      .filter(r => !isNaN(r.ts) && r.ts > Date.now() && r.status !== 'soldout' && r.status !== 'pending' && r.status !== 'open')
      .sort((a, b) => a.ts - b.ts)[0] || null;
    const archiveRoundRows = archiveRoundList.map(r => {
      const view = getSaleRoundView(r, archiveNextRound, Date.now());
      const whenParts = formatSaleRoundTimeParts(r.sale_time);
      return `<div class="archive-sale-round is-${view.tone}${view.active ? ' is-active' : ''}">
        <span class="archive-sale-name">${attrEsc(r.roundLabel)}</span>
        ${r.showTag ? `<span class="archive-sale-tag">${attrEsc(r.showTag)}</span>` : ''}
        <span class="archive-sale-time" title="${attrEsc(whenParts.full)}"><span class="sale-round-time-full">${attrEsc(whenParts.full)}</span><span class="sale-round-time-short">${attrEsc(whenParts.short)}</span></span>
        ${r.platformText ? `<span class="archive-sale-plat" title="${attrEsc(r.platformText)}">${attrEsc(r.platformText)}</span>` : ''}
        ${view.active
          ? `<span class="countdown-badge archive-sale-countdown font-mono" data-time="${attrEsc(r.sale_time)}"></span>`
          : `<span class="archive-sale-status">${view.label}</span>`}
      </div>`;
    });
    let archiveSaleRoundsHtml = '';
    if (!isCanceled && archiveRoundRows.length) {
      const grouped = groupSaleRoundRows(archiveRoundList.map((r, i) => ({
        html: archiveRoundRows[i],
        key: r.roundLabel,
        ts: r.ts,
        index: i,
        active: getSaleRoundView(r, archiveNextRound, Date.now()).active
      })));
      archiveSaleRoundsHtml = grouped.split
        ? `<div class="archive-sale-rounds">
          ${grouped.primaryHtml}
          <div class="archive-sale-more">${grouped.extraHtml}</div>
          <button type="button" class="archive-sale-toggle" aria-expanded="false" data-total="${grouped.folded}" onclick="event.stopPropagation(); toggleArchiveSaleRounds(this)">展开全部 ${grouped.folded} 条 ▾</button>
        </div>`
        : `<div class="archive-sale-rounds">${grouped.primaryHtml}</div>`;
    }
    const archiveSetlistPillHtml = isCanceled ? '' : (typeof window.setlistPillHtml === 'function'
      ? window.setlistPillHtml({ date: String(item.showDate || '').slice(0, 10), title: item.title || safeTitle, city: item.city || '', venue: item.venue || '' })
      : '');
    const archiveTopTagsHtml = `<div class="tour-top-tags${archiveEditTopHtml ? ' has-admin-edit' : ''}">${lifecycleChip}${planChipHtml}${footprintChipHtml}${archiveSetlistPillHtml}${archiveEditTopHtml}</div>`;
    const archivePosterHistoryHtml = typeof tourPosterHistoryButtonHtml === 'function' ? tourPosterHistoryButtonHtml(item, safeTitle) : '';
    const archiveActionCount = [
      item.originalPosterUrl,
      archivePosterHistoryHtml,
      hasSeries,
      !isCanceled,
      true,
      true
    ].filter(Boolean).length;
    const archiveActionsClass = archiveActionCount === 4 ? ' is-four-actions' : '';
    const archivePrice = String(item.prices || item.price || '').trim();
    const archivePriceHtml = archivePrice ? `<p class="archive-price-row meta-expandable text-[11px] text-slate-600" data-full-text="${attrEsc(archivePrice)}" title="${attrEsc(archivePrice)}">💰 ${archivePrice}</p>` : '';
    const archiveSeatUrl = String(item.seatMapUrl || item.seat_url || item.seatUrl || '').trim();
    const archiveCloudId = String(item.cloudId == null ? '' : item.cloudId).replace(/['"<>]/g, '');
    const archiveCardKey = String(item._cardKey || archiveCloudId).replace(/['"<>]/g, '');
    const archiveSplitDayText = item._splitTotal > 1 ? ` · 第${item._splitDayIndex + 1}场` : '';
    const archiveCanShowLive = !isCanceled && typeof isShowUpcomingOrToday === 'function' && isShowUpcomingOrToday(item.showDate);
    const archiveVenueKnown = Boolean(item.venue) && String(item.venue).trim() !== '未知';
    const archiveHasVenue = archiveVenueKnown && !(typeof isVenueFreeShow === 'function' && isVenueFreeShow(item));
    const archiveSeatBtnHtml = (archiveHasVenue && !isCanceled && (archiveCanShowLive || archiveSeatUrl || item.hasSeatMap)) ? `<button type="button" onclick="event.stopPropagation(); openSeatMapForShow('${archiveCloudId}', this.dataset.seatUrl || '', '座位与视野', { venue: '${attrEsc(item.venue)}' })" data-seat-url="${attrEsc(typeof seatMapInlineUrl === 'function' ? seatMapInlineUrl(archiveSeatUrl) : archiveSeatUrl)}" class="tour-action-btn tour-action-btn--mini">查看座位与视野</button>` : '';
    const archiveVenueActionsHtml = archiveSeatBtnHtml ? `<div class="card-venue-actions--desktop"><div class="card-venue-quick-pair">${archiveSeatBtnHtml}</div></div>` : '';
    const archivePosterPs = (typeof posterSrcFor === 'function') ? posterSrcFor(item, item.posterUrl) : item.posterUrl;

    return `
      <div class="show-card archive-strip relative p-4 rounded-2xl metal-card space-y-3 ${isCanceled ? 'show-card--canceled' : ''} ${isPostponed ? 'show-card--postponed' : ''}${(typeof adminBatchCardClass === 'function' ? adminBatchCardClass('archive', item.cloudId) : '')}" data-show-card="${archiveCardKey}" data-batch-card="${String(item.cloudId == null ? '' : item.cloudId).replace(/"/g, '&quot;')}">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div class="archive-card-main flex items-center gap-3.5 min-w-0 w-full sm:w-auto sm:flex-1">
            ${archivePosterPs ? `<div class="w-16 poster-square-box tour-poster-wrap shrink-0${isCanceled ? ' is-cancelled' : ''}">
              ${(() => {
                const ps = archivePosterPs;
                const crop = resolveArchivePosterCrop(item);
                const cropKey = getArchivePosterCropKey(item);
                const cropStyle = `--poster-pos:${attrEsc(crop.position)};--poster-scale:${crop.scale};object-position:${attrEsc(crop.position)};transform:scale(${crop.scale});transform-origin:${attrEsc(crop.position)};`;
                const cropBtn = archiveCanEdit ? `<button type="button" class="archive-poster-crop-btn" title="调整构图（仅管理员/本机预览）" data-crop-key="${attrEsc(cropKey)}" data-crop-title="${attrEsc(safeTitle)}" data-crop-src="${attrEsc(ps)}" onclick="event.stopPropagation(); openArchivePosterCropModal(this)">✂️</button>` : '';
                return `<img src="${ps}" alt="${safeTitle}" data-crop-key="${attrEsc(cropKey)}" data-cap="${safeTitle} · 往日海报" data-original-poster="${String(item.originalPosterUrl || '').replace(/"/g, '&quot;')}" data-reschedule-info="${attrEsc(typeof buildRescheduleInfoText === 'function' ? buildRescheduleInfoText(item) : '')}" ${(typeof posterAttrsFor === 'function') ? posterAttrsFor(item, item.posterUrl, idx) : posterImgAttrs(ps, idx)} style="${cropStyle}" onload="this.classList.add(&#39;is-loaded&#39;)" onerror="handlePosterImageError(this)" onclick="event.stopPropagation(); openPosterLightbox(this.dataset.hdSrc || this.src, this.dataset.cap, this.dataset.originalPoster, undefined, this.dataset.rescheduleInfo)" class="cursor-zoom-in" title="点击查看海报" />${cropBtn}`;
              })()}
              ${isCanceled ? '<span class="poster-cancelled-stamp">已取消</span>' : (isRescheduled ? '<span class="poster-rescheduled-stamp">已改期</span>' : '')}
            </div>` : ''}
            <div class="min-w-0 flex-1 space-y-1 archive-strip-body">
              <div class="archive-title-row${archiveEditTopHtml ? ' has-admin-edit' : ''}">
                <div class="archive-head-left${archiveEditTopHtml ? ' has-admin-edit' : ''}">
                  ${(typeof adminBatchCheckboxHtml === 'function' ? adminBatchCheckboxHtml('archive', item.cloudId) : '')}
                  <span class="archive-artist-badge text-[10px] px-2 py-0.5 rounded text-white font-semibold shrink-0" style="background:${badge}">${item.artist}</span>
                  ${archiveTopTagsHtml}
                </div>
              </div>
              <span class="archive-strip-title title-clickable font-bold text-sm text-slate-900 leading-snug" role="button" tabindex="0" title="点击查看完整演出信息与添加提醒" data-show-info data-info-title="${attrEsc(safeTitle)}" data-info-venue="${attrEsc(item.venue)}" data-info-price="${attrEsc(archivePrice)}" data-info-date="${attrEsc(`${item.showDate || ''}${item.showTime ? ` ${item.showTime}` : ''}`)}" data-info-slot="${attrEsc(item.slot)}" data-info-sale="${attrEsc(item.saleInfo || item.sale_note || '')}" data-info-cloud-id="${attrEsc(item.cloudId)}">${safeTitle}<span class="title-chevron" aria-hidden="true">›</span></span>
              ${safeBooth ? `<p class="archive-booth-row text-[10px] text-slate-500" title="${safeBooth}">🛍️ 官方小卖部：${safeBooth}</p>` : ''}
              ${boothImgsHtml(boothImgs, 'archive')}
              <div class="card-venue-meta">
                <div class="card-venue-meta-main">
                  <p class="archive-date-row text-xs text-slate-500">${isCanceled                ? `<span class="show-canceled-date">📅 ${attrEsc(showDateLabel(item, item.showDate))}${attrEsc(archiveSplitDayText)}${archiveClockTime ? ` ${attrEsc(archiveClockTime)}` : ''}</span>`
                    : `<button type="button" class="archive-date-ics meta-date-ics" title="点击添加到日历提醒" onclick="event.stopPropagation(); handleShowCalendarClick('${String(item.cloudId == null ? '' : item.cloudId).replace(/['"<>]/g, '')}', null, '${String(item._splitDay || '').replace(/['<>]/g, '')}')">📅 ${attrEsc(showDateLabel(item, item.showDate))}${attrEsc(archiveSplitDayText)}${archiveClockTime ? ` ${attrEsc(archiveClockTime)}` : ''}</button>`}</p>
                  ${typeof tourRescheduleOriginHtml === 'function' ? tourRescheduleOriginHtml(item) : ''}
                  ${item.venue ? `<p class="archive-venue-row meta-expandable text-xs text-slate-500" data-full-text="${attrEsc(item.venue)}" title="${attrEsc(item.venue)}">📍 ${attrEsc(item.venue)}<span class="venue-copy-ico" aria-hidden="true">📋</span></p>` : ''}
                  ${archiveMetaRowHtml}
                  ${archivePriceHtml}
                  ${archiveVenueActionsHtml}
                </div>
              </div>
              ${archiveSaleRoundsHtml}
              ${item.rescheduleNote ? `<p class="text-[11px] text-amber-700">📝 改期记录：${item.rescheduleNote}</p>` : ''}
              ${isCanceled && typeof getShowCancelNote === 'function' && getShowCancelNote(item) ? `<p class="show-cancel-note">📝 ${attrEsc(getShowCancelNote(item))}</p>` : ''}
              ${typeof tourReschedulePillHtml === 'function' ? tourReschedulePillHtml(item) : ''}
            </div>
          </div>
          <div class="archive-actions-row${archiveActionsClass} flex items-center gap-1.5 flex-wrap justify-start sm:justify-end w-full sm:w-auto sm:shrink-0">
            ${item.originalPosterUrl ? `<button type="button" class="tour-action-btn tour-action-btn--mini" data-official-poster="${attrEsc((typeof posterSrcFor === 'function') ? posterSrcFor(item, item.posterUrl || '') : (item.posterUrl || ''))}" data-original-poster="${attrEsc(item.originalPosterUrl)}" data-reschedule-info="${attrEsc(typeof buildRescheduleInfoText === 'function' ? buildRescheduleInfoText(item) : '')}" data-poster-title="${attrEsc(safeTitle)} · 往日海报" onclick="event.stopPropagation(); openPosterLightboxFromButton(this)">🖼️ 初版海报</button>` : ''}
            ${archivePosterHistoryHtml}
            ${hasSeries ? `<button type="button" data-theme="${safeJumpTheme}" onclick="openSeriesModal(this.dataset.theme)" class="tour-action-btn tour-action-btn--mini font-medium">${isFest ? '🎪 音乐节合集' : `🏛️ 专题页${seriesCount > 1 ? ` (${seriesCount}场)` : ''}`} ↗</button>` : ''}
            ${(archiveHasVenue && !isCanceled) ? `<button type="button" class="tour-action-btn tour-action-btn--mini" data-travel-btn data-city="${attrEsc(getArchiveCity(item) || '')}" data-venue="${attrEsc(item.venue || '')}" data-date="${attrEsc(String(item.showDate || '').slice(0, 10))}" data-title="${attrEsc(safeTitle)}" onclick="event.stopPropagation(); openTravelHelperFromButton(this)">🚄 出行比价</button>` : ''}
            ${archiveHasVenue ? `<button type="button" class="tour-action-btn tour-action-btn--mini" data-checkin-btn data-city="${attrEsc(getArchiveCity(item) || '')}" data-venue="${attrEsc(item.venue || '')}" data-date="${attrEsc(String(item.showDate || '').slice(0, 10))}" data-title="${attrEsc(safeTitle)}" ${isCanceled ? 'disabled aria-disabled="true" hidden' : ''} onclick="event.stopPropagation(); openCheckinFromButton(this)">🍜 同款打卡</button>` : ''}
            ${(archiveHasVenue && !isVenueFreeShow(item)) ? `<button type="button" data-tour-toggle="vexp-arc-drawer-${idx}" class="tour-action-btn tour-action-btn--mini" ${isCanceled ? 'disabled aria-disabled="true" hidden' : ''}>📊 场馆体验<span class="hidden sm:inline text-[10px] opacity-70 ml-1">${venueStats.total}${venueStats.unlocked ? '' : '/5'}</span></button>` : ''}
          </div>
        </div>

        ${(archiveHasVenue && !isVenueFreeShow(item)) ? buildVenueExperienceDrawerHTML(item.venue, `vexp-arc-drawer-${idx}`, `vexp-arc-${item.cloudId || idx}`, safeTitle, 'archive', { showDate: item.showDate, artist: item.artist, city: getArchiveCity(item) }) : ''}
      </div>
    `;
  };


  const buildCancelledCompactRow = (item) => {
    const title = String(typeof formatShowTitle === 'function' ? formatShowTitle(item, item.title) : (item.title || item.city || '演出')).replace(/['"<>]/g, '');
    const date = String(item.showDate || '').slice(0, 10);
    const venue = String(item.venue || '').replace(/['"<>]/g, '');
    const cid = String(item.cloudId == null ? '' : item.cloudId).replace(/"/g, '&quot;');
    const rawPoster = item.posterUrl || item.poster_url || item.poster || '';
    const thumbSrc = typeof posterSrcFor === 'function' ? posterSrcFor(item, rawPoster) : rawPoster;
    const hdSrc = typeof posterHdSrcFor === 'function' ? posterHdSrcFor(item, rawPoster) : thumbSrc;
    const posterHtml = thumbSrc
      ? `<img src="${attrEsc(thumbSrc)}" alt="${attrEsc(title)}" referrerpolicy="no-referrer" loading="lazy" class="cancelled-compact-thumb" onclick="event.stopPropagation(); if(typeof openLightbox==='function') openLightbox('${attrEsc(hdSrc || thumbSrc)}', '${attrEsc(title)}')" onerror="this.style.display='none'" />`
      : '';
    const editBtn = canEditContent()
      ? `<button type="button" data-edit-show="${cid}" data-edit-kind="archive" data-edit-title="${title.replace(/"/g, '&quot;')}" data-edit-date="${date}" class="plan-chip footprint-chip tour-top-badge card-edit-pill">✏️ 编辑</button>`
      : '';
    return `<div class="cancelled-compact-row">
      ${posterHtml}
      <div class="cancelled-compact-main">
        <span class="tour-status-badge is-cancelled">🚫 已取消</span>
        <strong class="cancelled-compact-title">${title}</strong>
        <span class="cancelled-compact-meta">📅 ${date}${venue && venue !== '演出现场' ? ` · 📍 ${venue}` : ''}</span>
      </div>
      ${editBtn ? `<div class="cancelled-compact-actions">${editBtn}</div>` : ''}
    </div>`;
  };

  const html = archiveType === 'CANCELLED'
    ? `<div class="cancelled-archive-body" style="border-top:0;padding:0;">${showList.map(buildCancelledCompactRow).join('')}</div>`
    : showList.map((item, idx) => {
        try {
          return buildArchiveCardHtml(item, idx);
        } catch (err) {
          if (window.console && console.warn) console.warn('[archive] 卡片渲染降级', err);
          const fbTitle = String(item.title || item.city || '往日演出').replace(/['"<>]/g, '');
          const fbVenue = String(item.venue || '').replace(/['"<>]/g, '');
          const fbDate = String(item.showDate || '').slice(0, 10);
          return `<div class="show-card archive-strip relative p-4 rounded-2xl metal-card space-y-2">
            <p class="font-bold text-sm text-slate-900">${fbTitle}</p>
            <p class="text-xs text-slate-500">📅 ${fbDate}${fbVenue ? `　📍 ${fbVenue}` : ''}</p>
          </div>`;
        }
      }).join('');

  box.innerHTML = html + archivePagerHtml(archivePage, totalPages, filtered.length);

  // 结构已由模板保证：上层双栏 + 中间通栏（倒计时 / 座位按钮）+ 底部功能按钮

  try { restoreOpenTourDrawers(); } catch (e) { /* ignore */ }
}

const ARCHIVE_POSTER_CROP_KEY = 'onerland_archive_poster_crop_v1';
let archiveCropState = { key: '', title: '', src: '', x: 50, y: 50, scale: 1 };

function getArchivePosterCropKey(item) {
  if (!item) return '';
  if (item.cloudId != null && String(item.cloudId).trim() !== '') {
    return 'id:' + String(item.cloudId).trim();
  }
  return 'key:' + String(item.title || item.city || '').trim() + '|' + String(item.showDate || '').slice(0, 10);
}

function readArchivePosterCropOverrides() {
  try {
    const raw = localStorage.getItem(ARCHIVE_POSTER_CROP_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return (parsed && typeof parsed === 'object') ? parsed : {};
  } catch (e) {
    return {};
  }
}

function writeArchivePosterCropOverride(key, pos, scale) {
  if (!key) return;
  const map = readArchivePosterCropOverrides();
  map[key] = { posterPosition: pos, posterScale: scale };
  try { localStorage.setItem(ARCHIVE_POSTER_CROP_KEY, JSON.stringify(map)); } catch (e) { /* ignore */ }
}

function parsePosterPositionPercent(posStr) {
  const s = String(posStr || 'center').trim().toLowerCase();
  if (!s || s === 'center') return { x: 50, y: 50 };
  if (s === 'top') return { x: 50, y: 0 };
  if (s === 'bottom') return { x: 50, y: 100 };
  if (s === 'left') return { x: 0, y: 50 };
  if (s === 'right') return { x: 100, y: 50 };
  const parts = s.split(/\s+/);
  const toPct = (v, fb) => {
    if (!v) return fb;
    if (v === 'center') return 50;
    if (v === 'left' || v === 'top') return 0;
    if (v === 'right' || v === 'bottom') return 100;
    const n = parseFloat(v);
    return Number.isFinite(n) ? Math.max(0, Math.min(100, Math.round(n))) : fb;
  };
  return { x: toPct(parts[0], 50), y: toPct(parts[1] || parts[0], 50) };
}

function resolveArchivePosterCrop(item) {
  const key = getArchivePosterCropKey(item);
  const overrides = readArchivePosterCropOverrides();
  const ov = (key && overrides[key]) ? overrides[key] : null;
  // 云端构图优先：任何设备拉到的云端记录都直接生效；云端未设置时才回退本机旧预览。
  const cloudPos = String((item && item.posterPosition) || '').trim();
  let rawPos = 'center';
  let rawScale = 1;
  if (cloudPos) {
    rawPos = cloudPos;
    rawScale = item.posterScale;
  } else if (ov) {
    rawPos = ov.posterPosition || 'center';
    rawScale = ov.posterScale;
  }
  const numScale = Number(rawScale);
  const scale = (Number.isFinite(numScale) && numScale >= 0.5 && numScale <= 3) ? Math.round(numScale * 100) / 100 : 1;
  return { position: String(rawPos || 'center').trim() || 'center', scale };
}

function ensureArchivePosterCropModal() {
  let modal = document.getElementById('archive-poster-crop-modal');
  if (modal) return modal;
  modal = document.createElement('div');
  modal.id = 'archive-poster-crop-modal';
  modal.className = 'archive-crop-modal hidden';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.setAttribute('aria-label', '调整往期海报构图');
  modal.onclick = e => { if (e.target === modal) closeArchivePosterCropModal(); };
  modal.innerHTML = `<div class="archive-crop-dialog" onclick="event.stopPropagation()">
    <div class="archive-crop-head">
      <div>
        <strong>✂️ 调整往期海报构图</strong>
        <span id="archive-crop-title" class="archive-crop-subtitle"></span>
      </div>
      <button type="button" class="archive-crop-close" onclick="closeArchivePosterCropModal()" aria-label="关闭">✕</button>
    </div>
    <div class="archive-crop-body">
      <div class="archive-crop-stage-wrap">
        <div id="archive-crop-stage" class="archive-crop-stage" title="拖动调整构图焦点">
          <img id="archive-crop-preview-img" alt="构图预览" draggable="false" />
          <div class="archive-crop-grid" aria-hidden="true"></div>
        </div>
        <p class="archive-crop-hint">在竖图框内拖动或调节滑块，实时预览裁切焦点</p>
      </div>
      <div class="archive-crop-controls">
        <label class="archive-crop-field">
          <span>水平位置 X：<b id="archive-crop-x-val">50%</b></span>
          <input id="archive-crop-x" type="range" min="0" max="100" step="1" value="50" oninput="updateArchiveCropFromControls()" />
        </label>
        <label class="archive-crop-field">
          <span>垂直位置 Y：<b id="archive-crop-y-val">50%</b></span>
          <input id="archive-crop-y" type="range" min="0" max="100" step="1" value="50" oninput="updateArchiveCropFromControls()" />
        </label>
        <label class="archive-crop-field">
          <span>画面缩放：<b id="archive-crop-scale-val">1.00×</b></span>
          <input id="archive-crop-scale" type="range" min="1" max="2.2" step="0.05" value="1" oninput="updateArchiveCropFromControls()" />
        </label>
        <div class="archive-crop-code" id="archive-crop-code"></div>
      </div>
    </div>
    <div class="archive-crop-foot">
      <button type="button" class="tour-action-btn tour-action-btn--mini" onclick="resetArchivePosterCropDraft()">↺ 重置默认</button>
      <div class="archive-crop-foot-right">
        <button type="button" class="tour-action-btn tour-action-btn--mini" onclick="copyArchivePosterCropConfig()">📋 复制配置参数</button>
        <button type="button" class="tour-action-btn tour-action-btn--mini font-semibold" onclick="saveArchivePosterCropLocal()">💾 保存本机预览</button>
      </div>
    </div>
  </div>`;
  document.body.appendChild(modal);

  const stage = modal.querySelector('#archive-crop-stage');
  let drag = null;
  stage.addEventListener('pointerdown', e => {
    e.preventDefault();
    try { stage.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    drag = { startX: e.clientX, startY: e.clientY, origX: archiveCropState.x, origY: archiveCropState.y };
  });
  stage.addEventListener('pointermove', e => {
    if (!drag) return;
    const rect = stage.getBoundingClientRect();
    const dx = ((e.clientX - drag.startX) / Math.max(1, rect.width)) * 100;
    const dy = ((e.clientY - drag.startY) / Math.max(1, rect.height)) * 100;
    archiveCropState.x = Math.max(0, Math.min(100, Math.round(drag.origX - dx)));
    archiveCropState.y = Math.max(0, Math.min(100, Math.round(drag.origY - dy)));
    syncArchiveCropModalUI();
  });
  const endDrag = e => {
    if (!drag) return;
    drag = null;
    try { stage.releasePointerCapture(e.pointerId); } catch (err) { /* ignore */ }
  };
  stage.addEventListener('pointerup', endDrag);
  stage.addEventListener('pointercancel', endDrag);
  return modal;
}

function buildArchiveCropSnippet(x, y, scale) {
  const pos = `${x}% ${y}%`;
  const lines = [`"posterPosition": "${pos}"`];
  if (Math.abs(scale - 1) > 0.001) {
    lines.push(`"posterScale": ${Number(scale.toFixed(2))}`);
  }
  return lines.join(',\n');
}

function syncArchiveCropModalUI() {
  const xEl = document.getElementById('archive-crop-x');
  const yEl = document.getElementById('archive-crop-y');
  const sEl = document.getElementById('archive-crop-scale');
  const xVal = document.getElementById('archive-crop-x-val');
  const yVal = document.getElementById('archive-crop-y-val');
  const sVal = document.getElementById('archive-crop-scale-val');
  const img = document.getElementById('archive-crop-preview-img');
  const code = document.getElementById('archive-crop-code');
  const { x, y, scale } = archiveCropState;
  const pos = `${x}% ${y}%`;
  if (xEl) xEl.value = String(x);
  if (yEl) yEl.value = String(y);
  if (sEl) sEl.value = String(scale);
  if (xVal) xVal.textContent = `${x}%`;
  if (yVal) yVal.textContent = `${y}%`;
  if (sVal) sVal.textContent = `${scale.toFixed(2)}×`;
  if (img) {
    img.style.objectPosition = pos;
    img.style.transform = `scale(${scale})`;
    img.style.transformOrigin = pos;
  }
  if (code) code.textContent = buildArchiveCropSnippet(x, y, scale);
}

function updateArchiveCropFromControls() {
  const xEl = document.getElementById('archive-crop-x');
  const yEl = document.getElementById('archive-crop-y');
  const sEl = document.getElementById('archive-crop-scale');
  archiveCropState.x = Math.max(0, Math.min(100, Math.round(Number(xEl ? xEl.value : 50))));
  archiveCropState.y = Math.max(0, Math.min(100, Math.round(Number(yEl ? yEl.value : 50))));
  archiveCropState.scale = Math.max(1, Math.min(2.2, Math.round(Number(sEl ? sEl.value : 1) * 100) / 100));
  syncArchiveCropModalUI();
}
window.updateArchiveCropFromControls = updateArchiveCropFromControls;

function openArchivePosterCropModal(btn) {
  if (!btn || !canEditContent()) return;
  const key = String(btn.dataset.cropKey || '').trim();
  const title = String(btn.dataset.cropTitle || '往期演出').trim();
  const src = String(btn.dataset.cropSrc || '').trim();
  if (!key || !src) return;
  const wrap = btn.closest('.tour-poster-wrap');
  const cardImg = wrap ? wrap.querySelector('img') : null;
  const currentPos = cardImg ? (cardImg.style.getPropertyValue('--poster-pos') || cardImg.style.objectPosition || 'center') : 'center';
  const currentScale = cardImg ? (Number(cardImg.style.getPropertyValue('--poster-scale')) || 1) : 1;
  const parsed = parsePosterPositionPercent(currentPos);
  archiveCropState = {
    key,
    title,
    src,
    x: parsed.x,
    y: parsed.y,
    scale: (Number.isFinite(currentScale) && currentScale >= 1) ? Math.round(currentScale * 100) / 100 : 1
  };
  const modal = ensureArchivePosterCropModal();
  const titleEl = document.getElementById('archive-crop-title');
  const imgEl = document.getElementById('archive-crop-preview-img');
  if (titleEl) titleEl.textContent = title;
  if (imgEl) imgEl.src = src;
  syncArchiveCropModalUI();
  modal.classList.remove('hidden');
}
window.openArchivePosterCropModal = openArchivePosterCropModal;

function closeArchivePosterCropModal() {
  const modal = document.getElementById('archive-poster-crop-modal');
  if (modal) modal.classList.add('hidden');
}
window.closeArchivePosterCropModal = closeArchivePosterCropModal;

function resetArchivePosterCropDraft() {
  archiveCropState.x = 50;
  archiveCropState.y = 50;
  archiveCropState.scale = 1;
  syncArchiveCropModalUI();
}
window.resetArchivePosterCropDraft = resetArchivePosterCropDraft;

function copyArchivePosterCropConfig() {
  const text = buildArchiveCropSnippet(archiveCropState.x, archiveCropState.y, archiveCropState.scale);
  copyPlainTextToClipboard(text).then(ok => {
    if (ok && typeof showToast === 'function') showToast('✅ 已复制构图参数，可直接粘贴到数据配置');
    else if (!ok && typeof toastError === 'function') toastError('复制失败，请手动复制参数框内容');
  });
}
window.copyArchivePosterCropConfig = copyArchivePosterCropConfig;

function saveArchivePosterCropLocal() {
  const pos = `${archiveCropState.x}% ${archiveCropState.y}%`;
  const scale = archiveCropState.scale;
  writeArchivePosterCropOverride(archiveCropState.key, pos, scale);
  document.querySelectorAll('#archive-timeline-list img[data-crop-key]').forEach(img => {
    if (img.dataset.cropKey !== archiveCropState.key) return;
    img.style.setProperty('--poster-pos', pos);
    img.style.setProperty('--poster-scale', String(scale));
    img.style.objectPosition = pos;
    img.style.transform = `scale(${scale})`;
    img.style.transformOrigin = pos;
  });
  closeArchivePosterCropModal();
  // 管理员解锁时同步写云端：手机与其它设备拉取即生效
  const canCloud = typeof canEditContent === 'function' && canEditContent();
  const cloudKey = /^id:\d+$/.test(String(archiveCropState.key || ''));
  if (canCloud && cloudKey && typeof window.persistPosterCropToCloud === 'function') {
    window.persistPosterCropToCloud(archiveCropState.key, pos, scale).then(ok => {
      if (ok) {
        if (typeof showToast === 'function') showToast(`☁️ 已同步云端构图（${pos}）`);
        if (typeof renderShowViewsPreservingScroll === 'function') renderShowViewsPreservingScroll();
      } else if (typeof showToast === 'function') {
        showToast(`✅ 已保存本机构图（云端同步失败，可稍后重试）`);
      }
    }).catch(() => {
      if (typeof showToast === 'function') showToast('✅ 已保存本机构图（云端同步失败）');
    });
  } else if (typeof showToast === 'function') {
    showToast(`✅ 已保存本机预览构图（${pos}）`);
  }
}
window.saveArchivePosterCropLocal = saveArchivePosterCropLocal;

window.openShowFeatureModal = openShowFeatureModal;
window.closeShowFeatureModal = closeShowFeatureModal;
window.openCardFeatureModal = openCardFeatureModal;
window.exportShowICS = exportShowICS;
window.exportSaleRoundICS = exportSaleRoundICS;
window.handleShowCalendarClick = handleShowCalendarClick;

// ================= 📋 全站通用：一键复制场馆全称 =================
function copyPlainTextToClipboard(text) {
  const value = String(text || '');
  if (!value) return Promise.resolve(false);
  if (navigator.clipboard && navigator.clipboard.writeText) {
    return navigator.clipboard.writeText(value).then(() => true).catch(() => copyPlainTextFallback(value));
  }
  return Promise.resolve(copyPlainTextFallback(value));
}

function copyPlainTextFallback(value) {
  try {
    const ta = document.createElement('textarea');
    ta.value = value;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    ta.style.pointerEvents = 'none';
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, value.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch (e) {
    return false;
  }
}

// 任意卡片 / 详情页：点击场馆名称或 📋 微图标即可复制全称
function copyVenueName(venueText, triggerEl) {
  const text = String(venueText || (triggerEl && triggerEl.dataset ? triggerEl.dataset.venue || triggerEl.dataset.fullText : '') || '').trim();
  if (!text) return Promise.resolve(false);
  return copyPlainTextToClipboard(text).then(ok => {
    if (ok) {
      if (typeof showToast === 'function') showToast(`✅ 已复制场馆：${text}`);
    } else if (typeof toastError === 'function') {
      toastError('复制失败，请长按场馆名称手动复制');
    }
    return ok;
  });
}
window.copyVenueName = copyVenueName;

// 详情弹窗等非 data-full-text 节点：统一委托复制，阻止冒泡误触
document.addEventListener('click', function (event) {
  const el = event.target && event.target.closest ? event.target.closest('[data-copy-venue]') : null;
  if (!el) return;
  event.preventDefault();
  event.stopPropagation();
  copyVenueName(el.dataset.copyVenue || el.dataset.fullText || '', el);
}, true);

// ================= 💬 场馆地址 / 票价完整信息浮层 =================
(function initMetaFullTextPopover() {
  let popover = null;
  let activeEl = null;
  let hideTimer = 0;

  function ensurePopover() {
    if (popover && popover.isConnected) return popover;
    popover = document.createElement('div');
    popover.className = 'meta-popover';
    popover.setAttribute('role', 'tooltip');
    document.body.appendChild(popover);
    return popover;
  }

  function hidePopover() {
    window.clearTimeout(hideTimer);
    hideTimer = 0;
    activeEl = null;
    if (popover) popover.classList.remove('is-visible');
  }

  function scheduleHide() {
    window.clearTimeout(hideTimer);
    hideTimer = window.setTimeout(hidePopover, 110);
  }

  function isVenueEl(el) {
    return Boolean(el && el.classList && (el.classList.contains('timeline-meta-venue')
      || el.classList.contains('show-card-venue')
      || el.classList.contains('archive-venue-row')
      || el.classList.contains('series-venue-row')));
  }

  function showPopover(el) {
    if (!el || !el.isConnected) return;
    const fullText = String(el.dataset.fullText || '').trim();
    if (!fullText) return;
    const venue = isVenueEl(el);
    // 场馆地址仅在真实截断时弹出完整气泡，短地址不打扰
    if (venue && el.scrollWidth <= el.clientWidth + 1) {
      hidePopover();
      return;
    }
    window.clearTimeout(hideTimer);
    hideTimer = 0;
    activeEl = el;
    const tip = ensurePopover();
    if (venue) {
      tip.classList.add('is-copyable');
      tip.innerHTML = '';
      const line = document.createElement('div');
      line.className = 'meta-popover-line';
      line.textContent = fullText;
      const copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.className = 'meta-popover-copy';
      copyBtn.textContent = '📋 复制';
      copyBtn.setAttribute('aria-label', '一键复制完整场馆名称');
      copyBtn.addEventListener('click', event => {
        event.preventDefault();
        event.stopPropagation();
        copyVenueName(fullText, copyBtn);
        copyBtn.textContent = '✅ 已复制场馆名';
        copyBtn.classList.add('is-copied');
        window.clearTimeout(hideTimer);
        hideTimer = window.setTimeout(hidePopover, 1500);
      });
      tip.appendChild(line);
      tip.appendChild(copyBtn);
    } else {
      tip.classList.remove('is-copyable');
      tip.textContent = fullText;
    }
    tip.classList.add('is-visible');

    const rect = el.getBoundingClientRect();
    const gap = 8;
    const edge = 12;
    const tipWidth = tip.offsetWidth;
    const tipHeight = tip.offsetHeight;
    let left = rect.left + rect.width / 2 - tipWidth / 2;
    left = Math.max(edge, Math.min(left, window.innerWidth - tipWidth - edge));
    let top = rect.top - tipHeight - gap;
    if (top < edge) top = rect.bottom + gap;
    if (top + tipHeight > window.innerHeight - edge) {
      top = Math.max(edge, window.innerHeight - tipHeight - edge);
    }
    tip.style.left = `${Math.round(left)}px`;
    tip.style.top = `${Math.round(top)}px`;
  }

  document.addEventListener('click', function (event) {
    if (popover && event.target && popover.contains(event.target)) return;
    const target = event.target && event.target.closest ? event.target.closest('[data-full-text]') : null;
    if (target) {
      // 手机端票价：只有真实溢出截断时才拦截点击并弹完整浮窗，未截断则交给卡片默认点击
      const isPrice = target.classList.contains('ticket-price-row');
      const isNarrow = window.matchMedia && window.matchMedia('(max-width: 768px)').matches;
      if (isPrice && isNarrow && target.scrollWidth <= target.clientWidth + 1) return;
      event.preventDefault();
      event.stopPropagation();
      if (isVenueEl(target)) {
        // 无论长短：点击即复制全称；仅真实截断时才额外展开完整气泡
        copyVenueName(target.dataset.fullText || '', target);
        if (target.scrollWidth > target.clientWidth + 1) showPopover(target);
        return;
      }
      showPopover(target);
      return;
    }
    hidePopover();
  }, true);

  document.addEventListener('mouseover', function (event) {
    if (!window.matchMedia || !window.matchMedia('(hover: hover)').matches) return;
    const target = event.target && event.target.closest ? event.target.closest('[data-full-text]') : null;
    if (!target || target.contains(event.relatedTarget)) return;
    showPopover(target);
  });
  document.addEventListener('mouseout', function (event) {
    if (!window.matchMedia || !window.matchMedia('(hover: hover)').matches) return;
    const target = event.target && event.target.closest ? event.target.closest('[data-full-text]') : null;
    if (!target || target.contains(event.relatedTarget)) return;
    scheduleHide();
  });

  // 标记票价是否真实溢出，决定是否显示可点击提示
  function syncPriceOverflowState() {
    document.querySelectorAll('.ticket-price-row[data-full-text]').forEach(el => {
      el.classList.toggle('is-overflow', el.scrollWidth > el.clientWidth + 1);
    });
  }
  let priceSyncTimer = 0;
  const schedulePriceSync = () => {
    window.clearTimeout(priceSyncTimer);
    priceSyncTimer = window.setTimeout(syncPriceOverflowState, 80);
  };
  syncPriceOverflowState();
  window.addEventListener('resize', schedulePriceSync);
  if (typeof MutationObserver === 'function' && document.body) {
    new MutationObserver(schedulePriceSync).observe(document.body, { childList: true, subtree: true });
  }

  window.addEventListener('scroll', hidePopover, true);
  window.addEventListener('resize', hidePopover);
  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape') hidePopover();
  });
})();

// ================= 🎫 演出标题详情与首次轻提示 =================
function showInfoEscape(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function findFootprintForShowInfo(p) {
  const list = Array.isArray(AppState.footprints) ? AppState.footprints : [];
  if (!list.length) return null;
  const info = p || {};
  const date = String(info.date || '').slice(0, 10);
  const norm = s => String(s || '').replace(/\s+/g, '').toLowerCase();
  const title = norm(info.title);
  const venue = norm(info.venue);
  let hit = null;
  if (date) {
    hit = list.find(f => {
      if (String((f && f.date) || '').slice(0, 10) !== date) return false;
      const fTitle = norm(f.title);
      const fVenue = norm(f.venue);
      return (title && fTitle && (fTitle === title || fTitle.includes(title) || title.includes(fTitle)))
        || (venue && fVenue && fVenue === venue);
    });
  }
  if (!hit && date && title) {
    const city = norm(info.city);
    if (city) {
      hit = list.find(f => String((f && f.date) || '').slice(0, 10) === date && norm(f.city) && norm(f.city).includes(city));
    }
  }
  return hit || null;
}

function openShowInfoFootprint() {
  const p = window.__showInfoActive || {};
  const hit = findFootprintForShowInfo(p);
  if (!hit) {
    if (typeof showToast === 'function') showToast('足迹里还没有这场');
    return;
  }
  try { if (typeof closeShowFeatureModal === 'function') closeShowFeatureModal(); } catch (e) { /* ignore */ }
  window.setTimeout(() => {
    try {
      if (typeof window.fpJumpToLiveMemory === 'function') {
        window.fpJumpToLiveMemory({
          date: hit.date,
          title: hit.title,
          venue: hit.venue,
          city: hit.city,
          showKey: hit.showKey
        });
      }
    } catch (e) { /* ignore */ }
  }, 160);
}

function openShowInfoModal(titleEl) {
  if (!titleEl) return;
  const d = titleEl.dataset || {};
  const payload = {
    title: String(d.infoTitle || '').trim(),
    venue: String(d.infoVenue || '').trim(),
    city: String(d.infoCity || '').trim(),
    price: String(d.infoPrice || '').trim(),
    date: String(d.infoDate || '').trim(),
    slot: String(d.infoSlot || '').trim(),
    sale: String(d.infoSale || '').trim(),
    cloudId: String(d.infoCloudId || '').trim()
  };
  window.__showInfoActive = payload;
  const fpEntry = findFootprintForShowInfo(payload);
  const metaLine = [payload.date, payload.slot].filter(Boolean).join(' · ');
  const html = `
    <div class="show-info-detail">
      <div class="show-info-hero">
        <div class="show-info-kicker">ONERLAND · 完整演出信息</div>
        <div class="show-info-title">${showInfoEscape(payload.title || '演出详情')}</div>
      </div>
      <div class="show-info-list">
        <div class="show-info-row"><span>📅 演出日期</span><strong>${showInfoEscape(payload.date || '待公布')}</strong></div>
        ${payload.venue ? `<div class="show-info-row"><span>📍 完整场馆</span><strong class="show-info-venue-copy" data-copy-venue="${showInfoEscape(payload.venue)}" title="点击复制完整场馆名称">${showInfoEscape(payload.venue)}<span class="venue-copy-ico" aria-hidden="true">📋</span></strong></div>` : ''}
        <div class="show-info-row"><span>💰 完整票价</span><strong>${showInfoEscape(payload.price || '暂未公布')}</strong></div>
        <div class="show-info-row"><span>⏰ 演出时段</span><strong>${showInfoEscape(payload.slot || '待公布')}</strong></div>
        <div class="show-info-row"><span>🎟️ 开票信息</span><strong>${showInfoEscape(payload.sale || '以官方开票公告为准')}</strong></div>
      </div>
      ${fpEntry ? `<button type="button" class="show-info-calendar-btn show-info-footprint-btn" onclick="openShowInfoFootprint()">📍 查看我的足迹</button>` : ''}
      <button type="button" class="show-info-calendar-btn" onclick="exportShowInfoCalendar()">📅 添加日历提醒</button>
      <p class="show-info-hint">点击后生成标准 .ics 文件，可在手机或电脑系统日历中确认添加，并保留开演前提醒。</p>
    </div>`;
  if (typeof openShowFeatureModal === 'function') {
    openShowFeatureModal({
      title: '🎫 演出详情',
      sub: metaLine || '完整信息与日程提醒',
      html
    });
  }
}

function exportShowInfoCalendar() {
  const p = window.__showInfoActive || {};
  if (!p.title && !p.venue) return;
  const dateText = [p.date, p.slot].filter(Boolean).join(' ');
  const fallbackItem = {
    cloudId: p.cloudId || null,
    city: p.title || p.venue,
    title: p.title || p.venue,
    venue: p.venue || '',
    show_date: dateText,
    showDate: dateText,
    slot: p.slot || '',
    artist: 'ONER'
  };
  if (typeof exportShowICS === 'function') {
    exportShowICS(p.cloudId || null, { mode: 'show', fallbackItem });
  }
}

document.addEventListener('click', function (event) {
  if (event.target && event.target.closest && event.target.closest('.perks-title-badge')) return;
  const titleEl = event.target && event.target.closest ? event.target.closest('[data-show-info]') : null;
  if (!titleEl) return;
  event.preventDefault();
  event.stopPropagation();
  openShowInfoModal(titleEl);
}, true);

document.addEventListener('keydown', function (event) {
  const titleEl = event.target && event.target.closest ? event.target.closest('[data-show-info]') : null;
  if (!titleEl || (event.key !== 'Enter' && event.key !== ' ')) return;
  event.preventDefault();
  event.stopPropagation();
  openShowInfoModal(titleEl);
});

(function initTourTitleTip() {
  const KEY = 'onerland_tour_tip_seen';
  let attempts = 0;
  function alreadySeen() {
    try { return localStorage.getItem(KEY) === '1'; } catch (e) { return true; }
  }
  function markSeen() {
    try { localStorage.setItem(KEY, '1'); } catch (e) { /* ignore */ }
  }
  function showTip() {
    if (alreadySeen()) return;
    if (document.body.classList.contains('shows-v2-active')) return;
    if (!document.querySelector('[data-show-info]')) {
      attempts += 1;
      if (attempts <= 10) window.setTimeout(showTip, 700);
      return;
    }
    markSeen();
    const tip = document.createElement('div');
    tip.className = 'tour-title-tip';
    tip.textContent = '💡 点击演出标题可查看完整详情与添加日程提醒';
    document.body.appendChild(tip);
    requestAnimationFrame(() => requestAnimationFrame(() => tip.classList.add('is-visible')));
    window.setTimeout(() => {
      tip.classList.remove('is-visible');
      window.setTimeout(() => tip.remove(), 360);
    }, 3000);
  }
  const start = () => window.setTimeout(showTip, 900);
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start, { once: true });
  } else {
    start();
  }
})();

window.openShowInfoModal = openShowInfoModal;
window.exportShowInfoCalendar = exportShowInfoCalendar;
window.openShowInfoFootprint = openShowInfoFootprint;
window.ticketPlatformPillsHtml = ticketPlatformPillsHtml;
/* 歌单数据就绪后，补渲染演出卡片上的歌单胶囊 */
document.addEventListener('onerland:setlist-ready', () => {
  try {
    const grid = document.getElementById('tour-grid');
    if (grid && grid.children.length && typeof renderTourCards === 'function') renderTourCards();
    const arc = document.getElementById('archive-timeline-list');
    if (arc && arc.children.length && typeof renderArchiveTimeline === 'function') renderArchiveTimeline();
  } catch (e) { /* ignore */ }
});
