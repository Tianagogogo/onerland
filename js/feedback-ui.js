// ================= 💬 帮助与反馈 / 📬 管理员反馈收件箱 =================
// 普通访客：只能匿名提交（RLS 仅允许 INSERT），前端不具备任何读取他人留言的能力。
// 管理员：密码解锁后通过安全 RPC（SECURITY DEFINER + 口令校验）拉取 / 删除留言。

const FEEDBACK_CATEGORIES = [
  { id: 'bug', label: '🐞 问题报错' },
  { id: 'idea', label: '💡 功能建议' },
  { id: 'info', label: '🎤 场次/信息纠错' }
];
const FEEDBACK_NICK_KEY = 'onerland_feedback_nick_v1';
const FEEDBACK_LAST_AT_KEY = 'onerland_feedback_last_at_v1';
const FEEDBACK_UNREAD_KEY = 'onerland_feedback_unread_v1';
const FEEDBACK_THROTTLE_MS = 30 * 1000;
const FEEDBACK_MAX_LEN = 500;

let feedbackState = { category: 'bug', submitting: false, inboxLoading: false, items: [], inboxTab: 'open', screenshotDataUrls: [] };

// 管理员处理反馈后，同时刷新旧版感谢墙与首页「💖 特别鸣谢」聚合卡片
function refreshFeedbackCreditsSurfaces() {
  if (typeof loadPublicThanksList === 'function') loadPublicThanksList();
  if (typeof loadContributorCredits === 'function') loadContributorCredits(true);
}

// 管理员两项预设回复（与后端白名单保持完全一致，改文案需同步 SQL 白名单）
const FEEDBACK_REPLY_PRESETS = [
  { key: 'done', icon: '✅', text: '已实现，感谢你的反馈🌸' },
  { key: 'later', icon: '🙏', text: '现阶段无法实现，感谢你的反馈🌸' }
];
// 本机提交过的反馈凭证（仅存本机，用于回看处理进度与站长回复）
const FEEDBACK_TOKENS_KEY = 'onerland_feedback_tokens_v1';

// ================= 🆕 更新日志（按天） =================
// 一天一条，同一天的改动往 items 里追加即可；date 用 YYYY-MM-DD，最新的放最前面
const RELEASE_NOTES = [
  {
    date: '2026-12-08',
    version: '1.0.2',
    tag: '✨ 体验更新',
    items: [
      '演出信息更完整：补全北京场交通、入场指南和福利入口，开票、二开、售罄状态更清楚，手机端操作也更顺手。',
      '歌单统计更准确：新增 12 月 5–6 日北京场歌单，优化安可、双人曲和稀有曲目计数，并支持按稀有/常唱排序。',
      '物料更好找：补充抖音、小红书、TikTok 封面与标签，新增微博历史内容检索、音乐档案跳转、备选篮、下拉刷新和“未看”筛选。',
      '修复筛选问题：cover 等自定义分类现在可以正常展示列表；同时修复封面误跳音乐档案、详情弹窗关闭按钮偏移等问题。',
      '相册批量导入更稳：每批最多 20 张，超过会提示分批且不会静默截断；解析和入库显示进度，单张超时或失败会跳过，存储空间不足时明确提示。云端额度受限或场次未加载时，会提示改用本机缓存和手动指定场次；手动选择场次后会自动补日期，已入库的未标日期照片也可在未归类分组里直接指定场次。场次选择改为年份筛选、搜索和多日展开的分级面板，年份栏固定不被压缩，不用再长距离滚动。',
      '应援词更实用：新增口令版，可只查看“要喊”的段落，并补充版权说明。',
      '打卡筛选更精准：同款打卡支持按成员筛选，卡片信息也更紧凑。',
      '打开更快、操作更顺：优化首屏加载和弱网体验，新增“装到桌面”指引；分段切换、滚动渐入、数字滚动等动效更自然。',
      '视觉细节统一：调整圆角、配色和正文字号，首页可直接进入物料墙，纪念日卡片可快速查看票根；足迹地图与档案间距更清晰，投稿入口并入物料切换栏，并修复手机搜索聚焦后页面异常放大的问题。',
      '交互反馈更自然：统一按钮和卡片的按压回弹，扩大图标与列表触控范围，底栏毛玻璃更轻透，弹层入场增加轻弹簧动画，键盘焦点也更清晰。'
    ]
  },
  {
    date: '2026-12-03',
    version: '1.0.1',
    tag: '🔐 账号与安全',
    items: [
      '账号登录：支持邮箱注册、登录、邮件确认与密码重置；登录后可绑定昵称。',
      '搭子权限：修改与删除改为账号归属校验，只有发布者本人可操作。',
      '联系方式：仅在对方同意后才会展示。',
      '历史认领：历史搭子帖支持 7 天内认领，认领后恢复管理权限。'
    ]
  }
];
const RELEASE_SEEN_KEY = 'onerland_release_seen_v1';
const RELEASE_LATEST = RELEASE_NOTES.length ? RELEASE_NOTES[0].date : '';

function releaseEscape(v) {
  return String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function releaseDateParts(date) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(date || ''));
  if (!m) return { md: releaseEscape(date || ''), y: '' };
  return { md: `${m[2]}-${m[3]}`, y: m[1] };
}

function releaseItemHtml(item) {
  const raw = String(item || '');
  const colonAt = raw.indexOf('：');
  if (colonAt <= 0) return releaseEscape(raw);
  const title = releaseEscape(raw.slice(0, colonAt));
  const body = releaseEscape(raw.slice(colonAt + 1));
  return `<strong class="font-semibold text-slate-900">${title}：</strong><span class="text-slate-600">${body}</span>`;
}

function releaseNotesHtml() {
  return RELEASE_NOTES.map((rel, idx) => {
    const d = releaseDateParts(rel.date);
    return `
    <div class="release-note-card rounded-xl border border-slate-200 bg-white p-3">
      <div class="flex items-center gap-2 flex-wrap pb-2 mb-2 border-b border-slate-100">
        <span class="px-2 py-0.5 rounded-md bg-slate-900 text-white text-[10px] font-bold">${d.md}</span>
        <span class="text-[10px] text-slate-400">${d.y}</span>
        ${rel.tag ? `<span class="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[10px] font-semibold">${releaseEscape(rel.tag)}</span>` : ''}
        ${idx === 0 ? '<span class="text-[10px] text-rose-500 font-semibold">最新</span>' : ''}
        ${rel.version ? `<span class="text-[10px] text-slate-300">v${releaseEscape(rel.version)}</span>` : ''}
      </div>
      <ul class="space-y-1.5 text-[11px] leading-relaxed">
        ${(rel.items || []).map(t => `<li class="flex gap-1.5"><span class="text-slate-300 leading-5">·</span><span>${releaseItemHtml(t)}</span></li>`).join('')}
      </ul>
    </div>
  `;
  }).join('');
}

function renderReleaseNotes() {
  const html = releaseNotesHtml();
  ['release-notes-list', 'release-notes-list-inline'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.innerHTML = html;
  });
  const verEl = document.getElementById('footer-release-version');
  if (verEl) verEl.textContent = RELEASE_LATEST ? releaseDateParts(RELEASE_LATEST).md : '更新日志';
}

function syncReleaseNotesBadge() {
  renderReleaseNotes();
  const dot = document.getElementById('footer-release-dot');
  if (!dot) return;
  let seen = '';
  try { seen = localStorage.getItem(RELEASE_SEEN_KEY) || ''; } catch (e) { seen = ''; }
  dot.classList.toggle('hidden', !RELEASE_LATEST || seen === RELEASE_LATEST);
}

function markReleaseNotesRead() {
  if (!RELEASE_LATEST) return;
  try { localStorage.setItem(RELEASE_SEEN_KEY, RELEASE_LATEST); } catch (e) { /* 隐私模式忽略 */ }
  const dot = document.getElementById('footer-release-dot');
  if (dot) dot.classList.add('hidden');
}

function openReleaseNotes() {
  renderReleaseNotes();
  const modal = document.getElementById('release-modal');
  if (modal) modal.classList.remove('hidden');
  markReleaseNotesRead();
}

function closeReleaseNotes() {
  const modal = document.getElementById('release-modal');
  if (modal) modal.classList.add('hidden');
}

function toggleReleaseNotesInline() {
  const list = document.getElementById('release-notes-list-inline');
  const btn = document.getElementById('release-inline-toggle');
  if (!list) return;
  const willOpen = list.classList.contains('hidden');
  list.classList.toggle('hidden', !willOpen);
  if (btn) {
    btn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
    btn.textContent = willOpen ? '收起 ▴' : '展开 ▾';
  }
  if (willOpen) markReleaseNotesRead();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', syncReleaseNotesBadge);
} else {
  syncReleaseNotesBadge();
}

// 🥚 木鱼连击彩蛋说明：直接读 js/woodfish-ui.js 动态生成的规则表与 js/store.js 的内置日期库，
// 避免「文案写死数字」与「配置改了文案没改」的脱节
const MOKUGYO_EGG_GUIDE = (() => {
  let eggs = [];
  let baselines = [];
  try {
    eggs = Array.isArray(window.MOKUGYO_EASTER_EGGS) ? window.MOKUGYO_EASTER_EGGS : [];
    if (typeof window.getBuiltinDateBaselines === 'function') {
      baselines = window.getBuiltinDateBaselines() || [];
    }
  } catch (e) {
    eggs = [];
    baselines = [];
  }
  const comboText = eggs
    .filter(egg => egg.kind === 'combo')
    .map(egg => `${egg.count} 次「${String(egg.text || '').replace(/^[^·]*·\s*/, '')}」`)
    .join('、');
  const anniversaryText = eggs
    .filter(egg => egg.kind !== 'combo')
    .map(egg => `${egg.count}（${egg.label || egg.date}）`)
    .join('、');
  const quoteText = eggs
    .filter(egg => Array.isArray(egg.quotes) && egg.quotes.length)
    .map(egg => `${egg.count}「${egg.label || egg.date}」${egg.quotes.length} 句`)
    .join('、');
  const baselineText = baselines
    .map(item => `${item.monthDay} ${item.title}`)
    .join(' / ');
  return { comboText, anniversaryText, quoteText, baselineText, count: eggs.length };
})();

// ❓ 使用帮助配置：按「首页 / 档案 / 足迹 / 卡册与账本 / 安装 / 身份与隐私」板块组织，日后增删改只改这里
// points 支持两种写法：字符串，或 { t: '加粗小标题', d: '详细说明' }
const HELP_GUIDE_ITEMS = [
  {
    id: 'home',
    icon: '🏠',
    title: '首页',
    subtitle: '时光提醒、纪念日与近期微时间轴',
    keywords: ['首页', '倒计时', '纪念日', '票根', '提醒', '时间轴'],
    actionLabel: '查看首页 →',
    actionFn: () => { if (typeof switchMainTab === 'function') switchMainTab('home'); },
    points: [
      { t: '🧰 纯工具模式（可分享给非粉朋友）', d: '顶部「🧰 纯工具模式 / ✨ 完整版」胶囊可随时切换，状态记在本机。纯工具模式会隐藏 ONER 时光提醒、明信片、应援宝典、物料库、商务档案与近期/往期演出列表，只留「🧰 工具首页 / 🎫 足迹」两栏，首页平铺通用观演工具箱：票夹与纪念票根、足迹地图、场馆与出行攻略、手持弹幕、账本与清单、今日黄历与站内小助手。观演足迹与票夹只提供手动填写演出名称 / 日期 / 城市 / 场馆，记录仅存本机，不读取也不关联任何 ONER 场次；悬浮木鱼保留基础敲击与通用祝福但不会触发粉丝彩蛋；手持弹幕换成中性配色与「输入你想展示的文字…」提示。直接把链接写成 `?mode=tools` 发给朋友即可自动进入纯工具模式，`?mode=full` 一键切回完整版。' },
      { t: '📱 手机端底部导航', d: '手机端底部导航是一条圆润胶囊轨道，同屏并列「🏠 首页 / 🏛️ 演出 / 📣 应援 / 🎬 物料 / 🎫 足迹」5 个标签（图标与文字都完整显示），无需左右滑动即可直接点按；未选中为融入槽内的浅灰标签，当前页面对应的标签会凸起成亮白胶囊并加粗，切换时平滑过渡，一眼就能看出自己在哪一页。' },
      { t: '✨ 自定义时光提醒', d: '点击顶部「昵称 / 对象 / 动作词」即可就地修改文案（手机端点开输入框改完点空白或按完成键即保存，和电脑端共用同一份设置，刷新后仍保留）；切换主推对象（ONER / 岳岳 / 木子洋 / 灵超）后，会同步联动足迹页的默认属性与应援色主题。「个人属性偏好设置」卡片现已隐藏不再占版面，属性模式与关注成员设置仍照常生效（主题配色、CP 双色、筛选逻辑不变）；点「关注成员」会即时记住选择：团粉模式可多选（至少留一位）、唯粉模式单选、CP / 双人偏好最多两位且不含 ONER，点到受限情况会给出简短提示，不会出现点了没反应。手机端点「管理 ›」弹窗里的输入框会占满一行、字号放大便于输入，不会超出屏幕。' },
      { t: '⏳ 见面与演出倒计时', d: '为未来演出点亮 `🎫 计划前往` 后，副标题自动切换为「距与 X 下次见面还有 X 天」；未点亮时客观显示「距 X 下一场演出还有 X 天」。' },
      { t: '🎂 关键纪念日管理', d: '底部可查看官方内置纪念日（支持单独删除或一键恢复全部），也可新增年度循环的自定义纪念日，统一显示「距 xxxxxx X 天」。底部倒计时默认显示「距 TA生日 142 天」这类文案，可在同一管理弹窗里把「倒计时后缀 / 事件词」改成「生日、出道日、回归日、巡演日、纪念日」等任意字样（最长 6 字），留空则只显示「距 TA 142 天」，点「↺ 恢复默认」即可还原；成员生日临近一周会出现生日周预热小字，当天显示专属祝福；相识天数逢整百 / 整千或周年时，会出现一行轻量纪念文案。站内还内置了日期基准库（万能人 2018-08-27、ONER出道纪念日 2018-08-30、岳岳 1992-07-11、木子洋 1994-04-21、灵超 2001-01-09），在「新增纪念日」处点对应小胶囊即可一键填入日期，仍可手动改成别的日期再保存。' },
      { t: '🎫 纪念票根生成器', d: '一键生成带场次、座位与专属应援色的纪念票根图片，并支持同步写入纪念日列表；可切换 `📖 观演手帐拼贴` 模式，制作观演手帐拼贴时可直接从足迹相册挑图和带入笔记（无需重复上传），也能本地补传现场图并合图保存。' },
      { t: '⏰ 多轮开票与抢票提醒', d: '演出详情页可查看官方一开 / 二开 / 三开全量倒计时；也可为任意场次添加仅本机生效的个人抢票闹钟，两者都支持导出 `.ics` 文件写入手机系统日历提醒。' },
{ t: '📋 粘贴开票文案自动识别', d: '管理演出表单的多轮开票区顶部新增「粘贴开票文案自动识别」框：把官宣开票微博 / 公告原文整段粘进去，点「✨ 识别并回填」，会自动解析预售、一开（正式开票）、二开、三开的时间并按演出年份补全为具体日期时间，写「待官宣」的轮次自动置为待官宣状态，同时带出大麦 / 猫眼 / 秀动 / 票星球 / 纷玩岛等售票平台，一键填进下方四行表单，识别后仍可手动微调，点「清空文案」可清掉粘贴内容。同城连开两场（文案含 Day1 / Day2 或两个演出日期）时会额外出现「填入第一场」「填入第二场」两个按钮，可分别回填对应场的预售与开票时间；直接点「✨ 识别并回填」则按时间先后依次排入预售 / 一开 / 二开 / 三开，并在平台栏标注场次（如「大麦 · 第1场 12-06」）互不覆盖。官方微博常见的「⏰ 预售时间：」分段写法（每行如「12月5日（周六）——11月16日13:14开票」，长破折号左边是演出日期、右边是开票月日时分）也能识别，配合「🎫购票平台：大麦｜猫眼｜携程」会把平台按「/」拼好；此时识别框下方会给「填入 12月5日场（11-16 13:14）」等按钮，点哪场就填哪场的预售时间与平台。也兼容 12.20 / 12-20、12点18分、全角数字与换行，文案里只有时间、没写「预售 / 一开」关键词时默认按一开起依次填入，识别后下方会显示「已识别并填入 X 轮开票」或「未检测到具体时间格式」。' },
      { t: '🗂️ 演出表单分类标签', d: '管理演出操作台顶部按功能拆成「基础与海报」「开票与抢票」「参演与导览」「场次列表管理」四个标签，横向切换只控制区块显隐，已填内容不会丢失；底部「☁️ 同步发布 / 🗑️ 删除该场次」按钮常驻可见。手机端标签栏可左右滑动、不会折行。点「☁️ 同步发布」时若缺演出标题、日期或场馆，会自动跳到对应标签并提示，不会静默无反应；保存成功会弹提示并刷新列表。保存过多轮开票的场次，在「演出」卡片的状态区会直接列出预售 / 一开 / 二开 / 三开的时间、状态与平台，未开始的那轮高亮并实时倒计时，已过去的轮次以银灰小标签留档。多日连开（写「2026-12-05 ~ 12-06」或识别出两场不同日期）时，卡片顶部日期栏显示为「2026-12-05 ~ 12-06（连开 2 场）」，并以最后一场结束时间判定是否归档。开票明细默认只显示当前最优先的 1 条（两场连开时并列显示两场各 1 条），其余轮次收进「展开全部 X 条 ▾ / 收起 ▴」；两场同为预售时都显示「预售」并用「第1场 12-05」「第2场 12-06」区分。' },
            { t: '📅 近期演出微时间轴', d: '只展示尚未开演与当天进行中的场次，已落幕的历史场次可在「🏛️ 演出」中回顾；按距现实时间由近到远排列；直接点击卡片上的演出日期或音乐节时间胶囊即可加入手机 / 电脑日历（有具体时段时精确到分钟，并提前 1 小时提醒），底部集成「交通、出行比价、同款打卡、安检体验、找搭子」五个快捷入口；标题右侧可进入今日黄历与签运、卡册与账本，「全部演出 ↗」固定在标题行最右侧（与标题、说明同处一容器，绝不再混入今日黄历/卡册工具组），手机端标题行独占整行、按钮始终贴右不换行；手机端有多场近期演出时，时间轴只完整展示 1 场（右侧露出下一场的边缘），下方显示「👈 左右滑动 · 1/N 👉」提示并随滑动实时更新当前场次，左右滑动即可查看其余场次；只有 1 场时不显示提示。' },
            { t: '⏳ 卡片开票状态与抢票倒计时', d: '每张微时间轴卡片都会在场馆地址行下方、票价行之后、「💺 查看座位图 / 🔭 视野 live」按钮组正上方显示一行紧凑的冷银灰开票状态栏：仍有未到点的开票轮次时，按「最新一轮优先」实时显示 `⏳ 距【二开】开票还有 X天 HH:MM:SS · 平台`（每秒刷新、精确到秒）；所有轮次都已开票时，改为显示最新一轮结果，如 `🎫 二开已售罄 · 距开演还有 X 天`（未售罄则显示「已开票」，开票信息缺失时显示「开票待官宣」）；倒计时到点会自动切换成已开票 / 已售罄状态，绝不出现负数倒计时。「演出 → 近期演出」卡片同样把票价与开票倒计时整体收在座位图按钮上方；手机端与电脑端均限制单行宽度，超出部分省略显示，不会撑破卡片或遮挡底部功能按钮。' }
    ]
  },
  {
    id: 'almanac',
    icon: '🧭',
    title: '今日黄历与签运',
    subtitle: '日期宜忌、出行提示、答案之书与灵感签',
    keywords: ['黄历', '签运', '运势', '今日', '宜忌', '出行', '答案之书', '灵感签', '抽签', '摇一摇'],
    actionLabel: '打开今日黄历 →',
    actionFn: () => { if (typeof openAlmanacModal === 'function') openAlmanacModal('almanac'); },
    points: [
      { t: '🧭 今日宜忌（点击日期卡片展开）', d: '在首页时间轴上方进入今日黄历，顶部日期卡片默认收起，只看「宜 N 项 · 忌 N 项」一行摘要；点日期卡片或下方提示条即可展开绿「宜」红「忌」标签组，再点一次收起。下方的纳音、建除、冲煞、吉神方位与彭祖百忌合并在同一张卡片里双列排布，更省滚动。' },
      { t: '🧭 吉日速查（择日筛选）', d: '黄历底部「🧭 吉日速查 · 择日筛选」默认收起，点开后可选宜出行、宜抢票、宜跨城奔现等条件，列出未来 45 天匹配的吉日；点任意吉日即可跳到那天查看完整黄历。' },
      { t: '📖 答案之书', d: '切到「📖 答案之书」标签，心中默念问题后点「📖 翻开答案」，随机翻出一句答案；想重新问，点底部「🔄 换个问题再翻一次」即可不限次重抽。' },
      { t: '🎋 今日灵感签', d: '切到「🎋 今日灵感签」标签，点「🎋 摇签 / 抽一签」或直接摇一摇手机即可抽签，得到签题、诗句与签解；想再抽，点底部「🔄 再抽一签」。手机端首次使用摇一摇时会弹出动作权限提示，允许后轻轻晃动即可抽签；不方便摇动时点按钮同样有效。' }
    ]
  },
  {
    id: 'assistant',
    icon: '🤖',
    title: '站内小助手',
    subtitle: '桌面右下角气泡，手机端从首页快捷工具或顶部图标打开',
    keywords: ['小助手', '助手', '检索', '搜索', '问答'],
    points: [
      { t: '💬 一键检索本站内容', d: '桌面端点击右下角 💬 气泡；手机端可从首页快捷工具区或首页 🤖 站内小助手入口打开。可直接点高频问题，或输入歌名、城市、年份、功能关键词，助手会在卡册账本、演出档案、应援宝典与使用指南中检索最多 3 条相关结果，也能查询巡演票价、开票时间和城市天气；输入「备忘 / 清单 / 行李 / 必带 / 准备」可直达观演备忘清单并查看当前完成进度；演出结果可一键直达大麦、猫眼、秀动、票星球搜索页。' }
    ]
  },
  {
    id: 'woodfish',
    icon: '🪵',
    title: '电子木鱼',
    subtitle: '轻敲击功德计数，连击有彩蛋，手机端长按进入设置',
    keywords: ['木鱼', '功德', '敲击', '音效', '设置', '长按', '彩蛋', '连击', '纪念日', '生日', '830', '827', '711', '421', '109'],
    actionLabel: '打开木鱼设置 →',
    actionFn: () => { if (typeof openWoodfish === 'function') openWoodfish(); },
    points: [
      { t: '👆 敲击与长按设置', d: '电脑端可直接点击右下角木鱼或右上角齿轮调整音效、文案与自动敲击；手机端齿轮已隐藏以减少误触，长按木鱼约半秒即可打开设置弹窗，短按仍只记录一次敲击。' },
      { t: '🖐 拖动与隐藏唤回', d: '按住木鱼拖动即可在屏幕内挪到顺手的位置，松手后会自动吸附在屏幕范围内并记住位置，下次打开仍在原处；拖动不会误触发敲击。想暂时收起木鱼时，点悬浮木鱼左上角「–」小按钮（贴边折叠），或在设置弹窗里点「🙈 隐藏悬浮木鱼」，左下角会出现「🐟 木鱼」小胶囊，点一下即可一键恢复展开。' },
      { t: '🥚 连击彩蛋：常规节点 + 纪念日语录池', d: `连续敲击（两次间隔 ≤1.2 秒）才累计连击：${MOKUGYO_EGG_GUIDE.comboText || '10 / 52 / 99 / 108 次'} 为常规节点；项目内置纪念日与成员生日会自动换算成连击数字——${MOKUGYO_EGG_GUIDE.anniversaryText || '由内置日期库自动生成'}。其中 109 灵超生日、421 木子洋生日、711 岳岳生日、830 ONER 出道纪念日各配专属多句语录池（${MOKUGYO_EGG_GUIDE.quoteText || '109 / 421 / 711 / 830'}），每次敲到对应次数都会随机抽一句展示，并联动该成员 / 组合应援色光效与飘字，同一数字每次可能不同；其余内置日期仍按原规则生成彩蛋。数字与名称来自 js/store.js 的内置日期基准库（${MOKUGYO_EGG_GUIDE.baselineText || '08-27 万能人 / 08-30 ONER出道纪念日 / 07-11 岳岳 / 04-21 木子洋 / 01-09 灵超'}），规则表由 js/woodfish-ui.js 的 MOKUGYO_COMBO_NODES、MOKUGYO_EASTER_EGGS 与语录池合并生成；「⚡ 自动连敲」不计入连击，避免刷屏。` }
    ]
  },
  {
    id: 'shows',
    icon: '🏛️',
    title: '演出',
    subtitle: '全量演出检索、专题聚合与参演指南',
    keywords: ['档案', '演出', '场次', '巡演', '音乐节', '专题', '近期', '往期', '自动归档', '按日期流转', '批量删除', '批量管理', '交通', '文旅', '票根福利', '景区', '酒店'],
    actionLabel: '查看演出 →',
    actionFn: () => { if (typeof switchMainTab === 'function') switchMainTab('shows'); },
    points: [
      { t: '🔍 多维筛选与专题聚合', d: '支持按艺人 / 成员筛选，也可按演唱会、音乐节、周年派对、见面会、晚会/歌会/其他分类胶囊查看；可按巡演专题（「极尽声色」、ChillParty、无限未来、「燃点」）或「音乐节合集」一键聚合查看全部历史与待开演场次，「2026 夏日八周年游园会」会归入周年派对专题并显示「🏛️ 专题页」入口；专题入口默认折叠在「🏛️ 往季巡演与音乐节专题合集」里，点「展开专题 ▾」即可选择；筛选只展示有内容的分类，不会点进空列表；手机端票价只有被截断时才需点开查看完整明细，完整显示时点卡片可直接进入详情。' },
      { t: '📄 单页浏览与翻页', d: '「演出」页顶部有两个并列标签：点「🎟️ 近期演出」看近期场次，点「🏛️ 往期演出」看历史档案（首页「全部演出 ↗」和空状态里的「浏览往期巡演档案 →」会自动切到往期）；顶部工具栏的「今日黄历与签运」「卡册与账本」保持同高胶囊，首页只在微时间轴标题行最右侧保留唯一一个「全部演出 ↗」，手机端与桌面端都贴最右、不换行，也不重复混入工具胶囊组。往季巡演与音乐节专题合集默认折叠成一条「🏛️ 往季巡演与音乐节专题合集」入口，位于「往期演出」顶部、筛选器上方，点「展开专题 ▾」后是各系列胶囊，点系列打开该专题档案弹窗。往日演出档案默认每页 8 场，其余收进后续页；列表底部有「上一页 / 当前页 / 下一页」分页条，点一下即可翻页并自动回到列表顶部。切换全部 / 演唱会 / 音乐节、年份或城市筛选时会自动回到第 1 页，城市自动去掉「市 / 站」等后缀（峨眉山市 → 峨眉山、襄阳市 → 襄阳），县级市场次不再落进「未知城市」；场次不超过 8 场时不显示分页条；已落幕的场次会自动归入演出页（若云端暂无归档记录，会从已落幕的演出记录自动补齐），若页面显示空列表，先看是否选到了没有场次的年份/城市（切回「全部」即可），仍为空就点页脚「刷新同步」重新拉取；确实没有任何内容时会显示「暂无已归档的往日场次」，并标出最近一次同步时间，旁边可一键「重新同步演出数据」，不会出现空白。' },
      { t: '🏛️ 空档期也能回顾', d: '没有待开演场次时，会提示「暂未官宣新场次」，点 `🏛️ 浏览往期巡演档案 →` 直接跳到历史场次与歌单。' },
      { t: '📴 静态只读兜底', d: '云端接口暂时不可用时，站点会自动读取本地静态演出快照，在演出页顶部显示「当前为静态只读模式」提示；抢票倒计时、演出时间轴、交通攻略与入场信息仍可查看，登录与互动提交暂停，本地票夹与足迹不受影响。' },
      { t: '🗓️ 近期 / 往期按演出日期自动流转', d: '排序与归属只看演出日期：优先取连开结束日（`endDate`），没有就用 `date` 的 `YYYY-MM-DD` 部分，与北京时间的今天比较——演出日期 ≥ 今天一律算「🎟️ 近期演出」，哪怕这条记录带着已结束 / 已落幕 / ARCHIVE 之类的旧标记；只有结束日早于今天才会落入「🏛️ 往期演出」。连开两天（如 12-05 ~ 12-06）在整个会期结束前都留在近期，不会演到一半就被搬进演出页；日期异常或缺失的记录也不会被静默丢掉。加载与同步时会自动把误标成已结束的未来场次校准回未开演状态并写回本地缓存，具备管理权限时连同云端状态一起修正。' },
      { t: '🏷️ 标题自动补全', d: '若历史场次标题只记了城市，系统会用巡演主题自动补全为「主题 · 城市站」，演出页与专题页均按完整标题展示。' },
      { t: '☑️ 批量管理演出', d: '解锁管理员权限后，列表顶部出现「☑️ 批量管理演出」：进入后每张演出卡片右上角都有「选择」复选框，云端场次与仅存在于本机的记录都可勾选，不再隐藏复选框；顶部可「全选当前列表 / 清空选择」，勾选后可批量移动分类、批量改名或「🗑️ 批量删除」。删除会逐条执行，云端记录调服务端删除接口、本机记录直接本地移除并加入删除黑名单（刷新后不复活），单条失败不影响其它场次，完成后提示成功与失败数量。' },
      { t: '🎫 计划前往与历史打卡', d: '未来场次可标记 `🎫 计划前往`（联动首页见面倒计时）；已落幕场次点击 `+ 足迹` 计入线下见面总场次。' },
      { t: '💺 座位图与视野参考', d: '即将开演的场馆卡片提供「查看座位图」与「视野 live ↗」外链跳转，方便选座前查看不同区域看主舞台的真实视角。完整票价（如 `💰 380/580/780/980/1180/1380`）与紧随其下的抢票倒计时 / 开票状态栏（`⏳ 距【二开】开票还有 …` 或 `🎫 二开已售罄 · 距开演还有 X 天`）统一排在场馆地址行下方、「查看座位图 / 视野 live」按钮组的正上方（票价在上、倒计时在下），桌面端与手机端位置一致；没有票价或没有开票数据时对应行不渲染，不留空白，超长内容自动省略为单行，不会撑破卡片或挤动按钮；两个按钮固定在两列等宽网格中（`💺 查看座位图` 左、`🔭 视野 live ↗` 右），平薄全圆角胶囊、互不重叠，图标与文字不会被裁切；往期演出卡片右侧的音乐节合集 / 出行比价 / 同款打卡 / 场馆体验也使用同款全圆角平薄胶囊。' },
      { t: '🚄 出行比价与同城导航', d: '点击 `🚄 出行比价` 可选出发城市（本地记忆）与往返日期，展开「机票 / 高铁 / 同城交通 / 酒店」四大分类直达正规平台（手机浏览器打开可唤醒对应 App），并支持一键复制行程关键词。' },
      { t: '🍜 同款打卡', d: '点击卡片上的 `🍜 同款打卡` 打开独立弹窗：顶部三张直达卡（大众点评必吃榜 / 小红书城市美食 / 小红书成员同款），成员分流检索一键拼 `岳岳 上海 同款 探店` 关键词；访客可投稿打卡点（截图自动压缩并上传云存储，先审后发），通过审核后显示 `👀 查看出处`；列表不再预载截图，点开单条出处时才加载大图灯箱。' },
      { t: '🛡️ 安检体验与 🤝 找搭子', d: '免票根即可参与安检严格度与长焦 / 翻包标签投票（同设备限 1 票，再点可取消），并记录仅本机可见的私人安检笔记；投票面板只在点开场馆 / 演出详情时加载，不会在列表初始化时批量请求。找搭子须双方互相申请并确认同意后才会解锁展示联系方式。' },
      { t: '🚇 场馆散场离线避堵卡', d: '演出详情页提供散场地铁避堵口、外围叫车定位点一键复制，并标注信源状态（`✅ 官方已确认` / `⏳ 待官宣`）；进场前打开一次即自动离线缓存，散场断网也能查看。' },
      { t: '🎟️ 场次限定福利', d: '站名旁带有「🎟️ 限定福利」高亮徽章的演出卡片，可直接点该徽章直达并展开底部福利详情（含文旅免票景区、合作酒店或本场专属礼遇），也可点击「🚇 交通」后在底部展开查看。' },
      { t: '🔄 改期轨迹标识', d: '系列专题档案与演出卡片会展示「已改期」印章、`🔄 已改期` 状态胶囊，并在日期下方保留「原定 XXXX-XX-XX」原定日期说明；胶囊文字被截断时，电脑端悬停（手机端点按）可浮层查看完整改期说明。在时间线卡片或系列专题（合集）档案里点开改期场次海报，都可用「改期前（原定）/ 改期后（最终）」切换对比；若没存初版海报，弹窗顶部会显示「原定 → 改期后」变更条幅。' },
      { t: '📍 场馆全称一键复制', d: '全站任意卡片或详情页点击场馆名称（或其后 `📋` 微图标）即可一键复制场馆全称；过长地址还会自动展开完整气泡并支持气泡内复制，短地址不会弹出多余气泡。' }
    ]
  },
  {
    id: 'brand',
    icon: '💼',
    title: '商务档案',
    subtitle: '代言与品牌合作记录、筛选与状态回顾',
    keywords: ['商务', '代言', '合作', '品牌', '官宣', '年份', '筛选'],
    actionLabel: '打开商务档案 →',
    actionFn: () => { if (typeof openBrandModal === 'function') openBrandModal(); },
    points: [
      { t: '📌 代言与合作记录', d: '在演出档案页进入商务档案，正在合作的商务置顶，历史合作按官宣时间倒序回顾，每张卡片标注合作状态与官宣日期；带商务海报的记录会在卡片左侧显示缩略图，点击可查看全屏大图。' },
      { t: '🔍 按状态 / 对象 / 年份筛选', d: '筛选卡片里可按合作状态、合作对象以及官宣年份三重条件联合筛选，胶囊右侧数字就是当前条件下的合作条数；手机端年份胶囊可左右滑动查看，点「全部」即可取消年份限定。' },
      { t: '↗ 官宣外链直达', d: '品牌名后带 ↗ 角标的记录可直接点击，跳转到官方旗舰店或官宣微博；没有角标的品牌名只作普通标题展示，不占额外行。若官宣链接已失效，系统会自动退回普通文本，管理员可在商务档案里点「🔍 检测链接有效性」手动复查。' },
      { t: '➕ 补充商务', d: '想补充遗漏的合作，点「➕ 补充商务」按固定格式提交合作名称、对象与官宣日期，也可选填海报图片链接或从本机选图（自动压缩，可预览/清除）；提交后由管理员审核，海报随通过的记录一起展示。' }
    ]
  },
  {
    id: 'daily',
    icon: '📺',
    title: 'ONER 物料',
    subtitle: '小日常、MV、练习室、舞台直拍与本地观看记录',
    keywords: ['物料', '视觉考古库', '封面', '素材', '剪辑', '备选篮', '标签', '小日常', 'MV', '练习室', '舞台直拍', '播放', '已看', '笔记'],
    actionLabel: '查看物料合集 →',
    actionFn: () => { if (typeof switchMainTab === 'function') switchMainTab('daily'); },
    points: [
      { t: '📄 单页浏览与翻页', d: '物料列表默认每页显示 10 条，超出部分收进后续页；列表底部显示「上一页 / 当前页 / 下一页」分页条，点一下即可翻页并自动回到列表顶部。切换分类、年份、热门看点、排序、「有笔记」或改搜索词时会自动回到第 1 页，结果不超过 10 条时不显示分页条。' },
      { t: '📱 手机端展开操作', d: '手机端物料卡片默认只显示日期与标题，点击标题行可展开播放、小窗预览、标记已看、笔记与看点按钮；已看或存有笔记的卡片会在标题旁显示小圆点提示。' },
      { t: '▶️ 播放与本机记录', d: '点击「直达B站」跳转观看，「小窗预览」可在页内查看片段；已看状态与个人笔记只保存在当前浏览器，不上传云端。' },
      { t: '🧭 筛选顺序与有笔记', d: '物料页自上而下依次为头部卡片、🏷️ 热门看点标签、排序与搜索及「📝 有笔记」同一行、分类胶囊、年份胶囊；手机上分类胶囊自动换行平铺，年份胶囊默认只占一行、其余年份折叠，点右侧「展开 ▾ / 收起 ▴」看全部年份（当前选中的年份若不在首行会自动展开，电脑端始终全部平铺）；点「📝 有笔记」只显示已记笔记的物料，括号内为全部观看笔记的总条数，写 / 改 / 删笔记后实时同步。' },
      { t: '📝 有笔记筛选：一屏看完全部观看笔记', d: '点一下「📝 有笔记( X )」胶囊激活筛选，列表会切成整页笔记视图：每条笔记直接展开显示完整正文，卡片自带「✏️ 编辑」与「🗑️ 删除笔记」，物料相关的笔记还能一键「▶️ 跳转重温」；未绑定具体物料的独立观看笔记会单独置顶成一组。顶部可切换排序（⏱ 最近更新 / 🆕 创建时间），右侧「📤 导出/恢复」可把全部笔记备份成 JSON、防止清理缓存丢失。再点一次胶囊回到全部物料列表。' },
      { t: '🖼️ 物料封面墙（按平台 / 关键词 / 画面标签搜物料 + 剪辑备选篮一键导出）', d: '物料页顶部可在 `📺 物料合集` 与 `🖼️ 物料封面墙` 之间切换。封面墙按年月倒序铺 3:4 封面，封面底部显示发布日期与原视频文案（最多 2 行），左上角标平台。顶部可按账号（全部 / ONER / 岳岳 / 木子洋 / 灵超）与平台（全部 / 抖音 / TikTok / 小红书 / Instagram；YouTube 已不展示）筛选，搜索框实时匹配原视频文案、日期与标签。标签栏默认只占一行展示 Top 12 高频画面标签（手机上可横向滑动），已选标签会自动置顶高亮；点末尾 `全部标签 ▾` 可展开完整标签区（内部滚动，不拉长页面），支持多选交集，「清空筛选」一键复位；平台下方还有年份胶囊（全部 / 各年份倒序，手机上单行横滑）。封面墙默认只铺最新 4 个月，主要月份默认只显示前 6 条（桌面 12 条），可点「展开本月剩余 X 条」或点月份标题折叠整月；列表底部有「加载更早月份（剩余 X 个月）」，滚到底会自动续载；页面向下滚过一屏后左下角会出现 `↑` 回顶部按钮。在 PWA / 添加到主屏幕里没有浏览器的刷新按钮：页面滚到最顶再继续下拉松手即可刷新（也可点封面墙右上角「🔄 刷新」）。点封面看大图详情（日期 / 账号 / 平台 / 完整文案 / 全部标签，点标签直接加入筛选），非小红书平台可直接跳原片，小红书另给「复制标题去小红书搜」防链接失效。卡片右上角「+」可把素材收进 `🧺 剪辑备选篮`（只存本机），支持逐条移除、清空与「一键复制素材清单」（`[日期] 文案摘要 - 链接`）。顶部「🕰️ 微博考古直达」里先选账号（ONER 官博 / 坤音娱乐 / 岳岳 / 木子洋 / 灵超），可选填关键词，点「🔎 直达主页检索」直接打开该艺人微博主页（电脑端带关键词会直接呈现主页内搜索结果；手机端微博会强制跳移动版，届时关键词已自动复制，点主页搜索框粘贴即可）；微博链接不支持预设月份，需要看某段时间就进主页后用页面里的「高级搜索」选时间；点「📋 复制关键词」可复制后手动粘贴，避免手机端跳微博 App 丢参数。顶部「🎵 音乐档案」按钮打开曲库视图，按 ONER 团歌 / 岳岳 / 木子洋 / 灵超分类，可搜歌名或应援词；每首可点「📣 应援词」直达应援宝典该曲，或点「🖼️ 查看相关物料」自动回到封面墙并按歌名筛选。反过来，物料详情里若标题或标签命中曲目/专辑名，会出现 🎵 联动胶囊，点一下即可定位到音乐档案对应曲目。' },
      { t: '➕ 投稿物料', d: '点击物料合集顶部右侧的「➕ 投稿物料」，按格式填写物料标题、日期与链接，即可补充遗漏的小日常、MV、练习室或舞台直拍，提交后经审核展示。' }
    ]
  },
  {
    id: 'footprint',
    icon: '🎫',
    title: '足迹与纪念票根',
    subtitle: '个人观演统计、属性同步、搭子纪念日与票根生成',
    keywords: ['足迹', '观演', '统计', '搭子', '纪念日', '票根', '地图', '省份', '航线', '相册', '照片', 'EXIF', '票夹', '大麦', '猫眼', '秀动', '坤音商城', '海报墙', 'OCR', '截图识别', '已观看', '待观看', '核销', '明信片统计', '票根墙长图', '导出长图', '票根模版', '登机牌', '热敏小票', '批量导入相册', '足迹入口', '下拉框裁切', '票夹表单', '档案手机排版', '现场相册墙', '记忆', '回忆录', '现场回忆', '回忆卡片', '生成回忆卡片', '海报气泡', '照片角标', '航线连线', '省份点亮', '三模式切换', '场馆城市识别', '未知城市', '日期匹配', '地图封面', '存入我的票夹', '同步点亮足迹', '同步记入账本', '跳过记账', '票夹列表', '票夹卡片', '卡片列表', '现场回忆直达', '跳转现场回忆', '一票一卡'],
    actionLabel: '查看足迹与票根 →',
    actionFn: () => { if (typeof switchMainTab === 'function') switchMainTab('footprint'); },
    points: [
      { t: '📊 线下见面总览与时间轴', d: '自动汇总你点亮的所有历史观演场次，完整记录每一场线下奔赴的日期、城市与场馆。' },
      { t: '🗺️ 足迹地图', d: '足迹页顶部汇总已点亮的省份与城市；手机端进入足迹页时地图默认展开，电脑端默认收起，各功能卡片都能点击标题栏自由展开或收起；地图展开后可查看完整省份地图、城市航线节点与省份切换标签，方便直接往下看足迹与票根工具。' },
      { t: '📷 批量导入演出相册（纯本地）', d: '足迹页顶部新增「📷 批量导入演出相册」：可一次多选手机 / 电脑里的照片，全部在浏览器本机处理，照片不会上传到任何服务器。站内会用 exifr 读取每张照片的拍摄时间（DateTimeOriginal）与 GPS，按 `YYYY-MM-DD` 与演出日期区间（含连开 `endDate`）自动归类到对应场次，弹窗先给出「已匹配到 X 场演出 · 共 Y 张照片」的分组预览；没有 EXIF 拍摄时间的照片（转发图、截图、从聊天保存的图）不会再拿文件修改时间冒充拍摄日，避免 5.16 的现场照被误判成今天并新建一场；这类照片会进入「未能识别」分组，可用分组标题右侧的「批量指定这一组场次」一次指派全部，也可逐张在下拉菜单里改，确认后一键入库。场次下拉已按「日期+标题+场馆」合并云端票与手动足迹，不会再出现两个一样的选项，压缩后的缩略图与所属场次存在浏览器 IndexedDB（不占 localStorage）。对应足迹卡片下方会出现冷白银灰「演出回忆相册墙」，点缩略图看大图灯箱、点右上角 ✕ 删除单张，照片总数会同步计入「✉️ 追星明信片」的统计。确认入库后会自动点亮对应城市足迹，并在足迹地图「🖼️ 海报气泡」里显示现场缩略图；地图没有点亮省份时，空状态也会直接引导从这个按钮导入。' },
      { t: '🎟️ 我的票夹（跨平台汇总）', d: '足迹页顶部「🎟️ 我的票夹」可录入各平台购票记录：选择关联的站内演出场次，点选购票平台胶囊（`坤音商城 / 大麦 / 猫眼 / 秀动 / 携程 / 其他`），填写座位信息与票面价格，并可上传票根或订单截图（本机 Canvas 压缩后存入 IndexedDB，不上传服务器）。「📋 我的票夹」列表已合并成一套统一的图文卡片（原来的清单 / 海报墙视图切换按钮已移除）：桌面按窗口宽度铺成多列网格、手机端收成紧凑的双栏 / 单栏，每张卡片左侧是票根缩略图（点开看大图），右侧是平台徽章、可切换的已观看 / 待观看状态、演出标题、日期 / 场馆 / 座位 / 票面价格，底部操作栏可编辑、删除，或点 `📖 现场回忆` 直达足迹页写这场的回忆；顶部「📸 导出票根墙长图」会把当前筛选结果导出为竖版 PNG 长图。' },
      { t: '🔍 订单截图 OCR 自动填表（纯本地）', d: '票夹录入区新增「🔍 上传订单/电子票截图自动识别」：把大麦 / 猫眼 / 秀动 / 坤音商城 / 携程的订单或电子票截图传进来，会先用站内 Tesseract 引擎（`chi_sim+eng`，未加载时自动引入）在浏览器本机做文字识别，全程不上传服务器——截图仅压缩后存入本机 IndexedDB 作为票根凭证。识别后按规则自动回填：平台关键词（坤音→坤音商城、大麦、猫眼、秀动、携程）、日期（`2026-12-05` 或 `12月05日`）或巡演 / 城市关键词（如「极尽声色」「北京」「西安」）匹配站内场次、`内场/看台/VIP + 区/排/座/号` 座位信息，以及 `¥ / 实付 / 票价` 后的金额；回填完成后会弹出轻量提示，所有字段仍可手动修改再保存。' },
      { t: '✓ 已观看 / ⏳ 待观看与足迹联动', d: '每张票根都带「已观看 / 待观看」状态：保存或 OCR 识别入库时按关联演出日期自动判定（演出日期已过默认已观看，未过默认待观看，演出当天算待观看），也可以在票夹卡片上的状态胶囊随时切换。票夹顶部有 `全部 / ⏳ 待观看 / ✓ 已观看` 三个筛选胶囊，并实时显示两类票的各自张数；已观看的票根在放大预览与导出长图里会盖上「已核销 / USED」拟物检票印章，待观看则显示「⏳ 待观看 · 距开演 X 天」。把某张票切到已观看且关联了站内演出时，会自动同步点亮该演出的「✓ 足迹」标记（不重复添加）。' },
      { t: '📬 明信片自动合并票夹已观看记录', d: '打开「✉️ 追星明信片」时会先读取一次本机票夹：周报 / 月报 / 年报里的「观演场次」「解锁城市」会把足迹已点亮的演出与票夹中 `已观看` 的票根合并统计，按 showId 或「演出标题 + 演出日期」严格去重，同一场不会被数两次；未观看票根不计入当期场次。同期已观看票根的票面价格会一并计入「为爱发电」总花销，右上角「🙈 隐藏金额」开启时数字统一显示为圆点。点「立即预览当期明信片」与「⬇️ 保存明信片长图」使用同一份合并后的数据。' },
      { t: '📸 按筛选导出票根墙长图', d: '「📸 导出票根墙长图」只导出当前筛选条件下的票根：先按顶部的 `全部 / ⏳ 待观看 / ✓ 已观看` 观看状态，再叠加购票平台胶囊筛选，画出来的张数、票面合计都与屏幕上一致。长图顶部标题会随筛选切换——已观看显示「ONERLAND 已观看纪念票根墙 · 共 X 场」、待观看显示「ONERLAND 待奔赴演出票根墙 · 共 X 场」、全部显示「ONERLAND 我的票根墙」，文件名同步为 `onerland-tickets-watched.png` / `onerland-tickets-upcoming.png` / `onerland-tickets-all.png`；当前筛选下一张票都没有时会提示「当前筛选下暂无可导出的票根」，不会生成空白长图。' },
      { t: '🎨 4 套票根模版一键切换', d: '「我的票夹」卡片列表顶部有「🎨 票根模版」胶囊栏，可在 4 套纯 CSS 模版间一键切换整套卡片与导出的风格：`液态银白灰`（默认，冷白银灰金属质感 + 压印边框）、`应援色高光`（随购票平台联动渐变副票 + 镭射高光边）、`热敏打印小票`（上下锯齿边 + 等宽点阵字 + 条形码编号的黑白手账风）、`跨城奔赴登机牌`（顶部航线标签 `出发地 → 演出城市`，点开大图后按「✈️ 航线」填写起终点，含竖向撕裂虚线与半圆切口）。所有模版都保留主副票半圆切口与撕裂虚线细节；单张票根还能在放大预览里单独指定模版，覆盖整墙默认。点「📸 导出票根墙长图」时，Canvas 会按当前模版与筛选条件逐张高清重绘，导出图与屏幕上所见一致。' },
      { t: '🎵 演出歌单库（2018-2026）', d: '「演出」页与「足迹」页顶部都有 `🎵 歌单库`：收录 2018-2026 年 196 场演出的现场歌单（共 208 首歌，数据来自站外的演出歌曲汇总表）。弹窗分三个 Tab：`📀 场次歌单` 按日期从近到远列出每场唱了哪些首，点任意一场看当天完整曲目（有嘉宾的场次会在标题行标注「嘉宾 XX」，安可曲目标为 `歌名（安可）`）；`🎤 我听过的歌` 用你本机已点亮的足迹去匹配歌单，自动算出你现场听过哪些歌、每首听过几次，还能勾「只看没听过的」查漏补缺；`📚 全部歌曲` 列出每首歌的史上演唱次数与最近一次演出。纯静态按需加载，进站不请求、不消耗数据库额度；足迹档案卡片上命中歌单时会多出一个 `🎵 歌单 N 首` 胶囊，点开就是那一场的曲目。' },
      { t: '🏅 现场曲目解锁 / 遗珠筛选与稀有现场角标', d: '「📚 全部歌曲」顶部有 `全部 / 已解锁 / 遗珠未听` 三个胶囊：`全部` 列出所有唱过的歌，`已解锁` 只看你现场听过的（正常高亮并显示听过次数），`遗珠未听` 只看往期唱过但你去的场次没撞上的歌（柔和置灰），演出前可以拿来许愿歌单；统计行只显示「已解锁 X / 总数 Y 首」。若某首歌全站只唱过 1～2 次、而你又恰好现场听过，歌名旁会出现冷白银灰的 `稀有现场` 微拟态角标，曲目统计、我听过的歌与单场歌单里都会显示。' },
      { t: '📣 歌单直达应援宝典', d: '歌单里每首歌若在「应援宝典」有对应曲目（按歌名匹配，忽略空格与中英文符号差异），歌名右侧会出现紧凑的 `练应援` 小按钮；点一下自动关掉歌单弹窗、切到「📣 应援」页并定位打开这首曲目的应援词与跟练视频，不用再自己搜歌名。' },
      { t: '🧭 足迹顶部工具栏入口位置', d: '进入「足迹」页后，标题下最右侧那一行就是工具入口区，从左到右依次是 `📷 批量导入演出相册`、`🎟️ 我的票夹`、`✉️ 追星明信片信箱`，最右边的 `🛠️ 系统与备份` 需要管理员口令解锁才显示，普通访客也能直接点用前三个。`📷 批量导入演出相册` 会打开照片多选框，纯本地读取拍摄时间与经纬度并自动归到对应场次；`🎟️ 我的票夹` 打开跨平台票夹面板（大麦 / 猫眼 / 秀动 / 坤音商城 / 携程 / 其他），可上传订单截图本地 OCR 自动填表、切换已观看 / 待观看、在统一的票夹图文卡片列表里按状态与平台筛选、切换 4 套票根模版，并按当前筛选导出票根墙长图。手机端这些按钮过窄会自动换行，不会溢出屏幕。' },
      { t: '📝 票夹表单填写说明', d: '「🎟️ 我的票夹」制作/录票表单第一排是 `选择关联演出场次` 与 `购票平台` 两个下拉框（坤音商城 / 大麦 / 猫眼 / 秀动 / 携程 / 其他），第二排起依次填 `座位信息`（如内场 B 区 3 排 12 号）、`票面价格`，再按需上传票根或订单截图。下拉框与输入框高度统一为 42px、文字垂直居中，不会再出现文字下半截被裁切；弹窗内容区最高 88vh，标题与关闭按钮始终完整可见，内容过多时在弹窗内部滚动而不裁掉顶部。手机端整张表单会自动叠成单列，各字段加高到 44px 更方便点选。' },
      { t: '📱 手机端档案卡片排版', d: '手机屏幕（宽度 ≤ 768px）下，演出页的演出卡片改成与首页微时间轴一致的紧凑双栏：左边小海报、右边只放艺人标签行、完整演出标题、日期、场馆、票价和单行开票倒计时，`✏️ 编辑` 收成右上角小圆图标不再挤占标题行。`开票轮次（二开 / 展开全部）` 折叠面板与 `💺 查看座位图 / 🔭 视野 live ↗` 按钮组会自动下移到海报下方的通栏区域，排在底部 6 个功能按钮上面，按钮等宽好按；电脑端宽屏仍保持原来的一行式布局不变。' },
      { t: '✂️ 往期海报构图云端同步', d: '往期演出卡片海报右上角的 ✂️ 可拖动焦点、调节缩放来重排构图；保存后构图参数会同步到云端，手机与其它设备下次拉取即按同一构图显示，不再只存在本机浏览器。此前只在电脑上调整过的构图，在开启管理模式后打开页面会自动静默补传一次；云端已有构图时以云端为准，不会覆盖。' },
      { t: '🎫 我的票夹（制票 + 录票 + 统一卡片列表）', d: '原来的「纪念票根生成器」已经并进「🎫 我的票夹」面板，足迹页顶部只保留 `🎫 我的票夹` 与 `📷 批量导入演出相册` 两个主按钮，每张观演足迹卡右上角还有直达的 `🎫 票根` 按钮。面板顶部只剩两个 Tab：`✨ 制作/录票`（已合并成一张统一表单：选场次或手填演出即生成 4 套模版复古纪念票，`🔍 上传订单/电子票截图自动识别` 本机 OCR 回填，购票渠道与票面价格选填；字段一改上方票根实时重绘。底部 `⬇️ 下载票根长图` 与 `📥 存入我的票夹` 并排，存入按钮旁有两个默认勾选的微拟态复选框 `同步点亮足迹` 与 `同步记入账本`：前者把这场写入足迹档案并刷新足迹地图（已点亮自动去重），后者在票价 > 0 时记入本机账本（按票夹记录去重，删票夹记录会同步撤掉这笔）；若票价为空或 <= 0 则跳过记账并在提示里注明「未填票价已跳过记账」）与 `📋 我的票夹`（统一图文卡片列表）。' },
      { t: '📋 票夹卡片列表与现场回忆直达', d: '「📋 我的票夹」列表已合并成一套统一的图文卡片：原来的 `📋 票夹清单` 与 `🧱 票根海报墙` 两个视图切换按钮已经去掉，现在只有这一种卡片列表——电脑端按窗口宽度自动铺成多列网格，手机端收成紧凑的双栏 / 单栏。每张卡片左侧（手机端在上方）是票根缩略图，点一下看票根大图灯箱；右侧依次是平台彩色徽章与可点击的「✓ 已观看 / ⏳ 待观看」状态胶囊、演出标题、`📅 日期` `📍 场馆` `💺 座位` `💰 票面价格` 四项信息，以及底部操作栏 `✏️ 编辑` / `📖 现场回忆` / `🗑️ 删除`。顶部统计（票面合计、实拍票根张数）、`全部 / ⏳ 待观看 / ✓ 已观看` 状态筛选与 `全部 / 坤音商城 / 大麦 / 猫眼 / 秀动 / 携程 / 其他` 平台筛选胶囊全部保留，筛完后卡片与统计同步更新。没上传实拍图时卡片会自动生成带演出标题、日期、平台与座位号的拟物电子票根封面，4 套票根模版照样生效。卡片操作栏里的冷白银灰小胶囊 `📖 现场回忆` 是一条直达链路：点击后会关掉票夹面板，自动切到「🎫 足迹」页并展开「足迹档案」，按 showKey（缺失时退回「日期 + 演出标题」「日期 + 城市」「日期」「场馆 + 标题」逐级匹配）找到这一场的足迹卡片——如果足迹档案里还没有这场，会用票夹里的演出标题、日期、场馆、座位静默补建一条；随后页面滚动到该卡片并短暂高亮，紧接着自动打开这场的 `📖 现场回忆` 编辑窗，直接就能写这场的故事。' },
      { t: '📸 按筛选导出票根长图', d: '「📸 导出票根长图」只导出当前筛选条件下的票根：先按顶部的 `全部 / ⏳ 待观看 / ✓ 已观看` 观看状态，再叠加购票平台胶囊筛选，画出来的张数、票面合计都与屏幕上一致。长图顶部标题会随筛选切换——已观看显示「ONERLAND 已观看纪念票根墙 · 共 X 场」、待观看显示「ONERLAND 待奔赴演出票根墙 · 共 X 场」、全部显示「ONERLAND 我的票根墙」，文件名同步为 `onerland-tickets-watched.png` / `onerland-tickets-upcoming.png` / `onerland-tickets-all.png`；当前筛选下一张票都没有时会提示「当前筛选下暂无可导出的票根」，不会生成空白长图。' },
      { t: '🖼️ 足迹地图海报气泡', d: '「足迹地图」右上角有 `🗺️ 省份点亮` / `✈️ 航线连线` / `🖼️ 海报气泡` 三个切换按钮，默认打开海报气泡：每个已点亮的演出会在对应城市坐标上立起一张竖版圆角白边海报卡（优先用该场本地相册的第一张现场照片，没有照片时用演出海报），正下方显示演出日期。卡片右上角是照片数量角标——本地 IndexedDB 里这场有几张照片就显示几个数字，没有照片则显示绿色 `✓`。同一城市多场会自动错开排布，鼠标悬停或点击会置顶放大；点击任意气泡直接弹出该场「📷 现场相册墙」灯箱，可左右翻看高清大图、删除单张、设为地图封面，也能一键跳去看这场票根。' },
      { t: '🧭 足迹地图三种视图与场馆归属修复', d: '「足迹地图」右上角固定三档切换：`🗺️ 省份点亮` 只看高亮省份，`✈️ 航线连线` 按演出日期先后画城市节点与虚线航线，`🖼️ 海报气泡` 在每个城市坐标立起白边海报卡（优先本地相册首图，其次演出海报）并带照片张数角标，点气泡直接看该场相册墙。数据源统一为「站内已点亮足迹 + 足迹档案里的手动足迹」，按 showKey 与「日期 + 场馆 / 标题」去重合并。场馆地标已补进城市识别字典（罗蒙环球乐园→宁波、黄龙体育中心→杭州、大草地音乐秀场→佛山、华熙 / 五棵松→北京、梅赛德斯→上海 等，其中「重庆华熙」会优先识别为重庆），历史上存成「未知城市」的足迹会在打开足迹页时自动重算城市与省份并写回本机，地图底部还会提示还有几场城市未识别——这类记录不再堆在地图正中间形成孤立红点。' },
      { t: '🔗 相册按日期强匹配足迹档案', d: '「足迹档案」每张卡片渲染时会异步调用 `getAlbumPhotosByShow(showKey, 日期)`：先按 showKey（含云端 id / albumKey 别名）精确匹配，再按照片拍摄日期前 10 位 `YYYY-MM-DD` 与足迹日期模糊匹配，两条路径命中的照片按 id 去重。只要张数大于 0，就会在「🤝 同行搭子」输入框下方直接渲染「📷 现场相册墙（共 X 张）」缩略图网格，点图看大图灯箱、点右上角 ✕ 删除单张、在灯箱里可「📌 设为地图封面」。批量导入相册确认入库后，若某个拍摄日期还没有对应足迹，会自动补写一条 `AppState.footprints` 记录（标题 / 场馆取自同场次演出或手动足迹）并立刻刷新足迹页与地图。' },
      { t: '📖 回忆录与现场回忆', d: '「🎫 足迹档案」标题栏右侧有冷白银灰微拟态按钮 `📖 回忆录 (X)`，X 是本机已写记忆的场次数；点击打开回忆录总览，按演出日期倒序列出每一场记忆的图文卡片（日期、城市场馆、现场首图、标题与完整正文），可直接「编辑」或点 `🖼️ 生成回忆卡片`。每张足迹档案的「📷 现场相册墙」底部和照片大图灯箱底部的按钮统一为 `✍️ 现场回忆`，写过之后变成 `📖 现场回忆`。编辑窗自动回显该场日期、城市、场馆与现场首图，填写「回忆标题（选填）」和「现场回忆正文」后保存到本机 `localStorage`（按 showKey 关联，不上传服务器）；相册墙下方随即显示标题与正文摘要。`🖼️ 生成回忆卡片` 是纯前端 Canvas，把现场首图、日期场馆和回忆正文合成复古银白灰纪念卡并导出 PNG，没有照片时也能用占位底生成。回忆可再次编辑或删除，即使没导入照片入口与摘要也保留。' },
      { t: '📌 本地照片直接上地图当封面', d: '「🖼️ 海报气泡」会先从本机 IndexedDB 读取全部演出照片，按 showId 以及「演出日期 + 标题/场馆」匹配站内演出与手动足迹；某场有本地照片时，气泡封面优先用该场现场照片缩略图（没有照片才回退官方海报），右上角数字角标就是这场实际照片总数。点气泡进入的全屏回忆相册灯箱里新增「📌 设为地图封面」，选哪张就立刻回写到地图气泡上（记录保存在本机）。用「📷 批量导入演出相册」确认入库后，地图会自动重绘，不需要刷新网页就能看到新导入的照片卡片。' },
      { t: '🎨 属性与应援色联动', d: '默认与首页「时光提醒」选择的人物及应援色保持一致，也支持在足迹页内独立切换属性；当两端设置不一致时，系统会弹出提醒供一键统一。' },
      { t: '🤝 同行搭子与 🎂 生成搭子纪念日', d: '添加或编辑足迹时可关联本机同场搭子昵称（仅存本机，不上传任何隐私联系方式）；已关联搭子的足迹支持一键 `🎂 生成搭子纪念日`，自动同步至首页时光提醒底部的倒计时。' },
      { t: '🧳 票根联动清单与账本', d: '纪念票根卡片可一键跳转观演备忘清单核对必带物品，或打开账本补记门票支出；场次名称、日期与场馆会自动带入本机记录。' }
    ]
  },
  {
    id: 'collection',
    icon: '🎒',
    title: '卡册与账本',
    subtitle: '小卡周边盘点、收支回血、观演备忘与出物清单',
    keywords: ['卡册', '账本', '周边', '小卡', '回血', '备份'],
    actionLabel: '打开卡册与账本 →',
    actionFn: () => { if (typeof openCollectionModal === 'function') openCollectionModal(); },
    points: [
      { t: '🎒 卡册与周边盘点箱', d: '支持按单人及双人属性（`洋岳` / `灵岳` / `洋灵`）归档小卡与周边，记录每件物品的入手价、数量与「🟢 在册 / 已售出」状态，售出时回填成交价即可自动回血记账。' },
      { t: '💰 隐藏私人账本', d: '汇总全部收支与当前持仓估值，可切换隐藏金额模式；账本与卡册均不公开、不上传云端。' },
      { t: '🧳 观演备忘清单', d: '在卡册与账本弹窗内切换到「观演备忘清单」，可选择关联演出场次并勾选必带物品；支持一键导入室内演唱会或户外音乐节模板、自定义增删待办、重置勾选状态。清单仅保存在本机浏览器，可随完整 JSON 导出恢复。' },
      { t: '🧩 九宫格求收 / 出物清单图', d: '一键生成九宫格拼图，直接发到超话 / 小红书求收或出物；手机端「出物说明 / 联系暗号」为紧凑单行输入，图中不包含任何收支与私人备注信息。' },
      { t: '📲 添加到手机桌面（一步直达）', d: '在手机浏览器打开 https://onerland.com/?open=binder（直达卡册）或 https://onerland.com/?open=ledger（直达账本），点浏览器菜单里的「添加到主屏幕」，就能像独立 App 一样从桌面直接打开；也可在卡册 / 账本顶部直接点「🔗 复制直达链接」获取当前页面的链接。' }
    ]
  },
  {
    id: 'chant',
    icon: '📣',
    title: '应援宝典',
    subtitle: '成员应援色标注、跟练视频与离线速查',
    keywords: ['应援', '宝典', '歌词', '口号', '曲目', '跟练', '弹幕', '灯牌', '手持弹幕', 'LED', '宝典入口', '标题栏'],
    actionLabel: '打开应援宝典 →',
    actionFn: () => { if (typeof switchMainTab === 'function') switchMainTab('chant'); },
    points: [
      { t: '📱 应援 → 手持弹幕', d: '在「📣 应援」页顶部点「📱 手持弹幕」即可进入全屏横屏灯牌：无论手机有没有开启系统自动旋转，画面都会用 90° 横屏铺满整块屏幕，超大号文字沿手机长边滚动，跑马灯 / 居中静止大字牌两种模式随时切换。轻点屏幕任意位置可呼出或收起底部半透明控制面板，里面能改自定义文字，点 ONER / 岳岳 / 木子洋 / 灵超 / 看这里 / 辛苦啦 快捷应援词，切换滚动速度（慢 / 中 / 快 / 静止）、字号大小与 LED 点阵纹理，点「✕ 退出灯牌」或按 Esc 关闭。打开期间会自动申请屏幕常亮，不支持的浏览器静默跳过，退出后自动释放。' },
      { t: '🎨 应援色预设与自由自定义字色 / 背景色', d: '颜色栏提供 4 个一键预设：ONER 团色（复古星曜红 + 粉蓝紫流光灯效）与岳岳 / 木子洋 / 灵超的专属应援色（自动复用 js/store.js 里定义的成员应援色），黑底高亮发光描边，暗场看台也看得清。预设末尾还有「🎨 自定义」：用两个取色器分别调字体色（决定霓虹发光色）与背景底色，想换什么色就换什么色，选到浅色底时描边会自动压暗以免糊掉。自定义的文字、颜色、字号与速度会自动记忆在本机浏览器，下次打开手持弹幕直接沿用上次的配置。' },
      { t: '📱 应援宝典标题栏的手持弹幕入口', d: '「📣 应援宝典」弹窗标题栏右侧、关闭 ✕ 左边有冷白银灰微拟态胶囊按钮「📱 手持弹幕」，点一下会自动收起宝典弹窗并直接复用应援页顶部那套全屏横屏灯牌，不用先关弹窗再找入口；手机端标题、按钮与关闭键保持同一行居中、不换行。' },
      { t: '🎨 歌词分区与应援色', d: '点开曲目即可查看完整歌词：中括号内的应援句会用红色加粗或团红渐变标出，岳岳 / 木子洋 / 灵超的唱段自动点亮各自应援色，多人合唱按人名分别上色。' },
      { t: '🎬 跟练与难度', d: '每首应援词配有应援口号与官方跟练视频，可跟着音乐逐句练习；也能给曲目打 1~5 星难度，方便按熟练度复习。' },
      { t: '🎧 折叠画面仅听声音', d: '跟练时点顶部「🎧 收起画面」只收起大画面，底部仍保留一条播放器控制栏，可直接暂停或拖动进度，声音与进度不会中断；再点同一个「📺 展开画面」按钮即可恢复画面并从当前进度接着播。' },
      { t: '📄 单页浏览与翻页', d: '曲目列表默认每页显示 8 首，其余收进后续页；底部出现「上一页 / 当前页 / 下一页」分页条，点一下就能翻页并自动回到列表顶部；筛选或搜索时会自动回到第 1 页，结果不超过 8 首时不显示分页条。' },
      { t: '🔍 搜索与离线速查', d: '支持按歌名、关键词、难度和专辑筛选曲目；点标题右侧的「⚡ 离线保存全部应援词」可一键缓存全部曲目，场馆断网时也能打开速查，个人打星与筛选偏好只保存在本机。' }
    ]
  },
  {
    id: 'install',
    icon: '📲',
    title: '添加到手机桌面（秒变独立 App）',
    subtitle: 'iPhone Safari / 安卓浏览器各一步到位',
    keywords: ['桌面', '主屏幕', '安装', '离线', 'App'],
    guideActionLabel: '🔄 重新显示桌面安装引导',
    guideActionFn: () => { if (typeof reopenInstallTipGuide === 'function') reopenInstallTipGuide(); },
    points: [
      { t: '🍎 iPhone（Safari）', d: '用 Safari 打开本站 → 点底部「分享」按钮（方框向上箭头）→ 找到「添加到主屏幕」→ 确认名称后点右上角「添加」。之后从桌面图标进入即为全屏独立窗口，没有浏览器地址栏。' },
      { t: '🤖 安卓（Chrome / Edge / 国产浏览器）', d: '点右上角「⋮」菜单 → 选择「添加到主屏幕」或「安装应用」→ 确认即可。部分机型会提示「创建快捷方式」，效果相同。' },
      { t: '💡 小提示', d: '添加后原有本地数据（足迹、计划前往、属性设置）都会保留；如果看不到图标，请确认没有使用无痕模式，并把页面完整加载一次。' }
    ]
  },
  {
    id: 'privacy',
    icon: '🔒',
    title: '身份与隐私',
    subtitle: '数据安全与留言反馈',
    keywords: ['隐私', '本地存储', '备份', '反馈', '留言'],
    points: [
      { t: '👤 免注册本地存储', d: '全站无需注册也能浏览与使用本地功能；昵称、足迹、计划前往、私人安检笔记、搭子备注、卡册账本与自定义抢票倒计时默认保存在当前浏览器的本地存储（`localStorage`）中。' },
      { t: '☁️ 登录后同步', d: '登录账号后，票夹文字与足迹文字会尝试同步到账号，换设备登录可恢复；票根图与本地照片仍只留在原设备。未登录、云端限流或接口失败时会自动跳过，不影响本机使用。' },
      { t: '💾 定期导出备份', d: '清理浏览器缓存或更换设备前，请先在「👤 我的身份」弹窗里导出本机 JSON 备份，换机后一键恢复即可找回全部个人数据。' },
      { t: '🌐 新域名与旧站搬家', d: '正式站已启用 `https://onerland.com`（`www` 会自动跳回主域名），`onerland.pages.dev` 暂时保留。浏览器按域名隔离本机数据，换域名后旧站的票夹、足迹、照片不会自动过去；在旧站底部提示条点「📦 导出并前往新站」会下载 `onerland-migration-*.json`，到新站按提示选择该文件即可恢复，全程只在本机处理。' },
      { t: '💬 隐私留言反馈', d: '任何使用问题、功能建议或演出场次纠错都可通过下方表单提交；所有反馈内容仅站长可见，访客之间互不可见。站长处理后可以在「📮 我的反馈进度」里看到文字回复；若已按反馈修复，重新提交前记得刷新页面。' }
    ]
  }
];

function getHelpGuideItems() {
  return HELP_GUIDE_ITEMS.map(item => ({
    ...item,
    keywords: Array.isArray(item.keywords) ? [...item.keywords] : [],
    points: Array.isArray(item.points) ? item.points.map(point => point && typeof point === 'object' ? { ...point } : point) : []
  }));
}

let helpGuideQuery = '';
let helpGuideExpanded = false;

function helpGuideTokens() {
  return String(helpGuideQuery || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
}

function helpGuideHighlight(escapedText) {
  const tokens = helpGuideTokens();
  if (!tokens.length) return escapedText;
  const pattern = tokens
    .slice()
    .sort((a, b) => b.length - a.length)
    .map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('|');
  if (!pattern) return escapedText;
  return String(escapedText || '').replace(new RegExp(`(${pattern})`, 'gi'), '<mark class="help-guide-hit">$1</mark>');
}

function helpGuideIsListVisible() {
  return helpGuideExpanded || helpGuideTokens().length > 0;
}

function syncHelpGuideListVisibility() {
  const box = document.getElementById('feedback-help-guide');
  const visible = helpGuideIsListVisible();
  if (box) box.classList.toggle('hidden', !visible);
  const toggle = document.getElementById('feedback-help-toggle');
  if (toggle) {
    const expanded = helpGuideExpanded || helpGuideTokens().length > 0;
    toggle.textContent = expanded ? '收起目录 ▴' : '展开全部目录 ▾';
    toggle.setAttribute('aria-expanded', expanded ? 'true' : 'false');
  }
  const empty = document.getElementById('help-guide-empty');
  if (empty && !visible) empty.classList.add('hidden');
}

function toggleHelpGuideList() {
  if (helpGuideTokens().length) {
    helpGuideQuery = '';
    const input = document.getElementById('feedback-help-search');
    if (input) input.value = '';
    helpGuideExpanded = true;
  } else {
    helpGuideExpanded = !helpGuideExpanded;
  }
  renderHelpGuide();
}

function renderHelpGuide() {
  const box = document.getElementById('feedback-help-guide');
  if (!box) return;
  const tokens = helpGuideTokens();
  const hit = text => helpGuideHighlight(escapeFeedbackText(text));
  const fmt = (text) => hit(text).replace(/`([^`]+)`/g, '<code class="help-guide-code">$1</code>');
  let matchedCount = 0;
  box.innerHTML = HELP_GUIDE_ITEMS.map(item => {
    const haystack = [item.title, item.subtitle, ...(item.keywords || []), ...(item.points || []).map(pt => pt && typeof pt === 'object' ? `${pt.t || ''} ${pt.d || ''}` : String(pt || ''))]
      .join(' ').toLowerCase();
    const matched = !tokens.length || tokens.every(token => haystack.includes(token));
    if (matched) matchedCount += 1;
    const open = Boolean(tokens.length) && matched;
    const points = (item.points || []).map(pt => {
      if (pt && typeof pt === 'object') {
        return `<li><strong class="help-guide-pt-title">${fmt(pt.t || '')}</strong><span class="help-guide-pt-sep">：</span><span class="help-guide-pt-desc">${fmt(pt.d || '')}</span></li>`;
      }
      return `<li><span class="help-guide-pt-desc">${fmt(pt || '')}</span></li>`;
    }).join('');
    return `
      <details class="help-guide-item"${open ? ' open' : ''}${matched ? '' : ' hidden'}>
        <summary class="help-guide-summary">
          <span class="help-guide-icon">${escapeFeedbackText(item.icon)}</span>
          <span class="help-guide-title">${hit(item.title)}</span>
          ${item.subtitle ? `<span class="help-guide-sub">${hit(item.subtitle)}</span>` : ''}
        </summary>
        <ul class="help-guide-points">${points}</ul>
        ${item.guideActionLabel ? `<div class="help-guide-actions"><button type="button" class="help-guide-action" onclick="if(typeof reopenInstallTipGuide==='function')reopenInstallTipGuide()">${escapeFeedbackText(item.guideActionLabel)}</button></div>` : ''}
      </details>
    `;
  }).join('');
  const empty = document.getElementById('help-guide-empty');
  if (empty) empty.classList.toggle('hidden', matchedCount > 0 || !tokens.length);
  const clearBtn = document.getElementById('feedback-help-search-clear');
  if (clearBtn) clearBtn.classList.toggle('hidden', !tokens.length);
  syncHelpGuideListVisibility();
}

function setHelpGuideQuery(value) {
  helpGuideQuery = String(value || '');
  renderHelpGuide();
}

function clearHelpGuideSearch() {
  helpGuideQuery = '';
  helpGuideExpanded = false;
  const input = document.getElementById('feedback-help-search');
  if (input) input.value = '';
  renderHelpGuide();
}

function resetHelpGuideSearch() {
  helpGuideQuery = '';
  const input = document.getElementById('feedback-help-search');
  if (input) input.value = '';
}

function feedbackCategoryLabel(id) {
  const hit = FEEDBACK_CATEGORIES.find(c => c.id === id);
  return hit ? hit.label : '💬 留言';
}

function getSavedFeedbackNick() {
  try { return String(localStorage.getItem(FEEDBACK_NICK_KEY) || ''); } catch (e) { return ''; }
}

function saveFeedbackNick(nick) {
  try {
    const v = String(nick || '').trim().slice(0, 16);
    if (v) localStorage.setItem(FEEDBACK_NICK_KEY, v);
    else localStorage.removeItem(FEEDBACK_NICK_KEY);
  } catch (e) { /* ignore */ }
}

// 是否已解锁管理员密码（复用站内统一标识）
function isFeedbackAdminUnlocked() {
  return typeof isSecurityAdminUnlocked === 'function'
    ? isSecurityAdminUnlocked()
    : Boolean(typeof AppState !== 'undefined' && (AppState.isAdminPasswordVerified || AppState.isAdmin));
}

// 页脚入口：📬 按钮与未读数角标只在管理员解锁后出现
function refreshFeedbackEntryPoints() {
  const inboxBtn = document.getElementById('footer-feedback-inbox-btn');
  if (!inboxBtn) return;
  const unlocked = isFeedbackAdminUnlocked();
  inboxBtn.classList.toggle('hidden', !unlocked);
  const badge = document.getElementById('footer-feedback-badge');
  if (badge) {
    let unread = 0;
    try { unread = Number(localStorage.getItem(FEEDBACK_UNREAD_KEY) || 0) || 0; } catch (e) { unread = 0; }
    if (unlocked && unread > 0) {
      badge.textContent = unread > 99 ? '99+' : String(unread);
      badge.classList.remove('hidden');
    } else {
      badge.classList.add('hidden');
    }
  }
}

function setFeedbackUnreadCache(n) {
  try { localStorage.setItem(FEEDBACK_UNREAD_KEY, String(Math.max(0, Number(n) || 0))); } catch (e) { /* ignore */ }
  refreshFeedbackEntryPoints();
}

function setFeedbackCategory(id) {
  feedbackState.category = FEEDBACK_CATEGORIES.some(c => c.id === id) ? id : 'bug';
  document.querySelectorAll('[data-fb-cat]').forEach(btn => {
    btn.classList.toggle('is-active', btn.dataset.fbCat === feedbackState.category);
    btn.setAttribute('aria-pressed', btn.dataset.fbCat === feedbackState.category ? 'true' : 'false');
  });
}

function updateFeedbackCounter() {
  const ta = document.getElementById('feedback-content');
  const counter = document.getElementById('feedback-counter');
  if (!ta || !counter) return;
  const len = String(ta.value || '').length;
  counter.textContent = `${len}/${FEEDBACK_MAX_LEN}`;
  counter.classList.toggle('is-over', len > FEEDBACK_MAX_LEN);
}

function feedbackScreenshotList() {
  return Array.isArray(feedbackState.screenshotDataUrls) ? feedbackState.screenshotDataUrls : [];
}

function renderFeedbackScreenshotPreview() {
  const box = document.getElementById('feedback-screenshot-preview');
  const wrap = document.getElementById('feedback-screenshot-preview-wrap');
  const list = feedbackScreenshotList();
  if (box) {
    box.innerHTML = list.map((src, i) => `<img src="${escapeFeedbackText(src)}" alt="反馈截图${i + 1}" loading="lazy" onclick="if(this.src && typeof openLightbox==='function') openLightbox(this.src, '反馈截图${i + 1}')" class="w-16 h-16 rounded-lg object-cover border border-slate-200 cursor-zoom-in bg-slate-50" />`).join('');
  }
  if (wrap) wrap.classList.toggle('hidden', !list.length);
}

function clearFeedbackScreenshot() {
  feedbackState.screenshotDataUrls = [];
  const input = document.getElementById('feedback-screenshot-input');
  if (input) input.value = '';
  renderFeedbackScreenshotPreview();
}
window.clearFeedbackScreenshot = clearFeedbackScreenshot;

async function compressFeedbackShot(file) {
  if (typeof compressImageToDataURL === 'function') {
    return compressImageToDataURL(file, 900, 0.78, 120 * 1024);
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const im = new Image();
      im.onload = () => {
        const maxEdge = 900;
        const ratio = Math.min(1, maxEdge / Math.max(im.width || 1, im.height || 1));
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(im.width * ratio));
        c.height = Math.max(1, Math.round(im.height * ratio));
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, c.width, c.height);
        ctx.drawImage(im, 0, 0, c.width, c.height);
        resolve(c.toDataURL('image/jpeg', 0.78));
      };
      im.onerror = reject;
      im.src = String(reader.result || '');
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

async function uploadFeedbackScreenshot(dataUrl, clientToken) {
  if (!/^data:image\//i.test(String(dataUrl || ''))) throw new Error('截图格式不正确');
  const blob = await (await fetch(dataUrl)).blob();
  const mime = blob.type || 'image/jpeg';
  const ext = (mime.split('/')[1] || 'jpg').replace('jpeg', 'jpg').replace('svg+xml', 'svg');
  const path = `${String(clientToken || 'anon').replace(/[^a-z0-9]/gi, '')}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const res = await fetch(`${SUPABASE_URL}/storage/v1/object/feedback-shots/${path}`, {
    method: 'POST',
    headers: Object.assign(
      typeof OnerSupabaseConfig !== 'undefined' ? OnerSupabaseConfig.getHeaders() : {},
      {
        'Content-Type': mime,
        'x-upsert': 'false',
        'cache-control': '31536000'
      }
    ),
    body: blob
  });
  if (!res.ok) {
    let detail = '';
    try { detail = (await res.text()).slice(0, 160); } catch (e) { detail = ''; }
    throw new Error(`截图上传失败 HTTP ${res.status}${detail ? `：${detail}` : ''}`);
  }
  return `${SUPABASE_URL}/storage/v1/object/public/feedback-shots/${path}`;
}

async function handleFeedbackScreenshotFile(event) {
  const files = Array.from((event && event.target && event.target.files) || []);
  if (!files.length) return;
  const images = files.filter(f => /^image\//i.test(f.type || ''));
  if (!images.length) {
    clearFeedbackScreenshot();
    return toastError('请选择图片格式的截图');
  }
  const MAX_SHOTS = 4;
  const picked = images.slice(0, MAX_SHOTS);
  if (images.length > MAX_SHOTS) toastError(`最多添加 ${MAX_SHOTS} 张截图，已保留前 ${MAX_SHOTS} 张`);
  try {
    const urls = [];
    for (const file of picked) {
      const dataUrl = await compressFeedbackShot(file);
      if (!dataUrl || !/^data:image\//i.test(dataUrl)) continue;
      urls.push(dataUrl);
    }
    if (!urls.length) throw new Error('图片读取失败');
    feedbackState.screenshotDataUrls = urls;
    renderFeedbackScreenshotPreview();
  } catch (e) {
    clearFeedbackScreenshot();
    toastError('截图读取失败，请换一张图片试试');
  }
}
window.handleFeedbackScreenshotFile = handleFeedbackScreenshotFile;

function openFeedbackModal() {
  const modal = document.getElementById('feedback-modal');
  if (!modal) return;
  const ta = document.getElementById('feedback-content');
  if (ta) ta.value = '';
  clearFeedbackScreenshot();
  const nick = document.getElementById('feedback-nick');
  if (nick) nick.value = (typeof getGuestNickname === 'function' ? getGuestNickname() : '') || getSavedFeedbackNick();
  resetHelpGuideSearch();
  helpGuideExpanded = false;
  renderHelpGuide();
  setFeedbackCategory(feedbackState.category);
  updateFeedbackCounter();
  loadMyFeedbackStatus();
  modal.classList.remove('hidden');
  setTimeout(() => ta && ta.focus(), 40);
}

function closeFeedbackModal() {
  document.getElementById('feedback-modal')?.classList.add('hidden');
  resetHelpGuideSearch();
  helpGuideExpanded = false;
}

function ensureFeedbackClientToken() {
  try {
    let t = localStorage.getItem(FEEDBACK_TOKENS_KEY + '_current') || '';
    if (!/^[a-z0-9]{16,40}$/.test(t)) {
      t = (Date.now().toString(36) + Math.random().toString(36).slice(2, 10)).slice(0, 32);
      localStorage.setItem(FEEDBACK_TOKENS_KEY + '_current', t);
    }
    return t;
  } catch (e) { return ''; }
}

function getMyFeedbackRecords() {
  try {
    const raw = JSON.parse(localStorage.getItem(FEEDBACK_TOKENS_KEY) || '[]');
    return Array.isArray(raw) ? raw.filter(r => r && r.token).slice(0, 20) : [];
  } catch (e) { return []; }
}

function saveMyFeedbackRecord(rec) {
  try {
    const list = getMyFeedbackRecords();
    list.unshift(rec);
    localStorage.setItem(FEEDBACK_TOKENS_KEY, JSON.stringify(list.slice(0, 20)));
  } catch (e) { /* ignore */ }
}

// 提交匿名反馈：纯 INSERT，前端不会也不应拿到任何 SELECT 能力
async function submitSiteFeedback() {
  if (!feedbackState.submitting && typeof window.onerlandReadOnlyGate === 'function' && window.onerlandReadOnlyGate('反馈提交')) return;
  if (feedbackState.submitting) return;
  const ta = document.getElementById('feedback-content');
  const nickEl = document.getElementById('feedback-nick');
  const content = String(ta && ta.value || '').trim();
  const submitter = typeof validateSubmitterNickname === 'function'
    ? validateSubmitterNickname(nickEl && nickEl.value || '')
    : { ok: true, nickname: String(nickEl && nickEl.value || '').trim().slice(0, 16) };
  if (!submitter.ok) {
    if (nickEl) nickEl.focus();
    return toastError(submitter.message);
  }
  const nickname = submitter.nickname;

  if (!content) return toastError('请先写点留言内容');
  if (content.length > FEEDBACK_MAX_LEN) return toastError(`留言最多 ${FEEDBACK_MAX_LEN} 字，请精简后再提交`);

  let lastAt = 0;
  try { lastAt = Number(localStorage.getItem(FEEDBACK_LAST_AT_KEY) || 0) || 0; } catch (e) { lastAt = 0; }
  const waitMs = FEEDBACK_THROTTLE_MS - (Date.now() - lastAt);
  if (waitMs > 0) return toastError(`提交太频繁，请 ${Math.ceil(waitMs / 1000)} 秒后再试`);

  const btn = document.getElementById('feedback-submit-btn');
  const oldText = btn ? btn.textContent : '';
  feedbackState.submitting = true;
  if (btn) { btn.disabled = true; btn.textContent = '提交中…'; }

  try {
    if (typeof SUPABASE_URL === 'undefined' || !SUPABASE_URL) throw new Error('留言服务还没准备好，请稍后再试');
    const payload = {
      category: feedbackState.category,
      content,
      nickname: nickname || null,
      submitter_nickname: nickname || null,
      page_url: String(location.pathname + location.hash).slice(0, 200),
      status: 'new'
    };
    // 本机凭证：用于提交后回看「站长回复」，不关联任何账号信息
    const clientToken = ensureFeedbackClientToken();
    const postFeedback = async (body) => {
      const res = await fetch(`${SUPABASE_URL}/rest/v1/site_feedback`, {
        method: 'POST',
        headers: { ...SB_HEADERS, 'Content-Type': 'application/json', 'Prefer': 'return=minimal' },
        body: JSON.stringify(body)
      });
      return res;
    };
    const shots = feedbackScreenshotList();
    let shotUrls = [];
    if (shots.length) {
      if (btn) btn.textContent = '上传截图中…';
      for (const shot of shots) shotUrls.push(await uploadFeedbackScreenshot(shot, clientToken));
      if (btn) btn.textContent = '提交中…';
    }
    const shotField = shotUrls.length === 1 ? shotUrls[0] : (shotUrls.length > 1 ? JSON.stringify(shotUrls) : '');
    const fullBody = {
      ...payload,
      client_token: clientToken,
      ...(shotField ? { screenshot_url: shotField } : {})
    };
    let res = await postFeedback(fullBody);
    if (!res.ok) {
      // 云端尚未执行升级 SQL（无 client_token 或 screenshot_url 列）时，逐级退回基础字段，保证提交不失败
      let raw = '';
      try { raw = await res.clone().text(); } catch (e) { raw = ''; }
      if (res.status === 400 && /screenshot_url/i.test(raw)) {
        res = await postFeedback({ ...payload, client_token: clientToken });
        if (!res.ok) {
          let raw2 = '';
          try { raw2 = await res.clone().text(); } catch (e) { raw2 = ''; }
          if (res.status === 400 && /client_token/i.test(raw2)) res = await postFeedback(payload);
        }
      } else if (res.status === 400 && /client_token/i.test(raw)) {
        res = await postFeedback(payload);
      }
    }
    if (!res.ok) {
      let raw = '';
      try { raw = await res.text(); } catch (e) { raw = ''; }
      let msg = `HTTP ${res.status}`;
      try {
        const info = raw ? JSON.parse(raw) : null;
        if (info && (info.message || info.details || info.hint)) {
          msg = [info.message, info.details, info.hint].filter(Boolean).join(' | ');
        }
      } catch (e) { /* 非 JSON 错误体 */ }
      throw new Error(msg);
    }
    try { localStorage.setItem(FEEDBACK_LAST_AT_KEY, String(Date.now())); } catch (e) { /* ignore */ }
    saveFeedbackNick(nickname);
    saveMyFeedbackRecord({
      token: clientToken,
      category: feedbackState.category,
      content: content.slice(0, 60),
      at: Date.now()
    });
    if (ta) ta.value = '';
    clearFeedbackScreenshot();
    updateFeedbackCounter();
    closeFeedbackModal();
    showToast('感谢反馈，管理员已收到！');
    showFeedbackThanksModal(nickname);
    loadPublicThanksList();
  } catch (e) {
    const msg = String(e && e.message || '');
    toastError(msg.indexOf('截图上传失败') >= 0 ? msg : '暂时没能提交成功，请稍后点击刷新重试');
  } finally {
    feedbackState.submitting = false;
    if (btn) { btn.disabled = false; btn.textContent = oldText || '提交反馈'; }
  }
}

// ---------- 管理员：反馈收件箱 ----------
function getFeedbackAdminKeyFromMemory() {
  if (typeof getStoredAdminPasscode === 'function') return getStoredAdminPasscode();
  return typeof getSecurityAdminKey === 'function' ? String(getSecurityAdminKey() || '').trim() : '';
}

function rememberFeedbackAdminKey(key) {
  if (typeof setStoredAdminPasscode === 'function') setStoredAdminPasscode(key);
  else if (typeof setSecurityAdminKey === 'function') setSecurityAdminKey(key);
}

function clearFeedbackAdminKey() {
  if (typeof clearStoredAdminPasscode === 'function') clearStoredAdminPasscode();
  else if (typeof setSecurityAdminKey === 'function') setSecurityAdminKey('');
}

function askFeedbackAdminKey(force) {
  const cached = force ? '' : getFeedbackAdminKeyFromMemory();
  if (cached) return cached;
  let typed = '';
  try { typed = window.prompt(force ? '管理员口令已失效，请重新输入：' : '请输入管理员密码以查看反馈箱：') || ''; } catch (e) { typed = ''; }
  typed = String(typed).trim();
  if (typed) rememberFeedbackAdminKey(typed);
  return typed;
}

function isFeedbackAdminAuthError(err) {
  const status = Number((err && err.status) || 0);
  const code = String((err && (err.code || (err.detail && err.detail.code))) || '');
  const message = String((err && err.message) || '');
  return status === 401 || status === 403 || code === '28000'
    || /28000|unauthorized|invalid admin|admin key/i.test(message);
}

async function feedbackAdminRpcOnce(fnName, params) {
  if (typeof securityRpc === 'function') return securityRpc(fnName, params);
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fnName}`, {
    method: 'POST',
    headers: { ...SB_HEADERS, 'Content-Type': 'application/json' },
    body: JSON.stringify(params || {})
  });
  if (!res.ok) {
    let raw = '';
    try { raw = await res.text(); } catch (e) { raw = ''; }
    let info = null;
    try { info = raw ? JSON.parse(raw) : null; } catch (e) { info = null; }
    const parts = [];
    if (info && info.message) parts.push(String(info.message).trim());
    if (info && info.details && String(info.details) !== String(info.message)) parts.push(String(info.details).trim());
    if (info && info.hint) parts.push(`hint: ${String(info.hint).trim()}`);
    if (info && info.code) parts.push(`code: ${info.code}`);
    const detail = parts.length ? parts.join(' | ') : (raw ? raw.slice(0, 240) : '请检查网络或数据库函数');
    const err = new Error(`操作失败：${detail}`);
    err.status = res.status;
    err.code = info && info.code;
    err.detail = info;
    throw err;
  }
  return res.json().catch(() => null);
}

// 反馈箱所有管理员操作统一在这里注入口令；口令失效时清空旧值并自动要求重输一次
async function feedbackAdminRpc(fnName, params) {
  let adminKey = getFeedbackAdminKeyFromMemory();
  if (!adminKey) adminKey = askFeedbackAdminKey(false);
  if (!adminKey) throw new Error('未填写管理员口令，已取消操作');
  const run = key => feedbackAdminRpcOnce(fnName, { ...(params || {}), p_admin_key: key });
  try {
    return await run(adminKey);
  } catch (err) {
    if (!isFeedbackAdminAuthError(err)) throw err;
    clearFeedbackAdminKey();
    const retyped = askFeedbackAdminKey(true);
    if (!retyped) throw new Error('管理员口令已失效，请重新输入后再试');
    return run(retyped);
  }
}

function feedbackShotUrls(raw) {
  const text = String(raw || '').trim();
  if (!text) return [];
  if (text.startsWith('[')) {
    try {
      const arr = JSON.parse(text);
      if (Array.isArray(arr)) return arr.filter(x => typeof x === 'string' && /^data:image\//i.test(x) || /^https?:\/\//i.test(String(x || ''))).map(String).slice(0, 4);
    } catch (e) { /* 旧版单图链接 */ }
  }
  return /^data:image\//i.test(text) || /^https?:\/\//i.test(text) ? [text] : [];
}

function escapeFeedbackText(v) {
  return String(v == null ? '' : v).replace(/[&<>"']/g, ch => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[ch]));
}

function formatFeedbackTime(v) {
  const d = new Date(v);
  if (isNaN(d.getTime())) return String(v || '');
  const pad = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

async function openAdminFeedbackInbox() {
  if (!isFeedbackAdminUnlocked()) return toastError('请先用管理员密码解锁');
  const modal = document.getElementById('feedback-inbox-modal');
  if (!modal) return;
  modal.classList.remove('hidden');
  await loadAdminFeedbacks();
}

async function loadAdminFeedbacks() {
  const box = document.getElementById('feedback-inbox-list');
  if (!box) return;
  if (feedbackState.inboxLoading) return;

  feedbackState.inboxLoading = true;
  box.innerHTML = `<div class="text-xs text-slate-400 py-4 text-center">正在读取…</div>`;
  try {
    const data = await feedbackAdminRpc('admin_get_feedbacks', {});
    const items = Array.isArray(data) ? data : (data && Array.isArray(data.items) ? data.items : []);
    feedbackState.items = items;
    setFeedbackUnreadCache(items.filter(it => String(it.status || 'new') === 'new').length);
    renderAdminFeedbackList(items);
  } catch (e) {
    box.innerHTML = `<div class="text-xs text-rose-500 py-4 text-center leading-relaxed">${escapeFeedbackText(e && e.message ? e.message : '读取失败')}</div>`;
  } finally {
    feedbackState.inboxLoading = false;
  }
}

function isFeedbackResolved(item) {
  return String((item && item.status) || 'new') === 'resolved';
}

function setFeedbackInboxTab(tab) {
  feedbackState.inboxTab = tab === 'resolved' ? 'resolved' : 'open';
  document.querySelectorAll('[data-fb-tab]').forEach(btn => {
    const on = btn.dataset.fbTab === feedbackState.inboxTab;
    btn.classList.toggle('is-active', on);
    btn.setAttribute('aria-selected', on ? 'true' : 'false');
  });
  renderAdminFeedbackList(feedbackState.items);
}

function renderAdminFeedbackTabs(items) {
  const box = document.getElementById('feedback-inbox-tabs');
  if (!box) return;
  const list = Array.isArray(items) ? items : [];
  const open = list.filter(it => !isFeedbackResolved(it)).length;
  const done = list.filter(isFeedbackResolved).length;
  const openBtn = box.querySelector('[data-fb-tab="open"]');
  const doneBtn = box.querySelector('[data-fb-tab="resolved"]');
  if (openBtn) openBtn.textContent = `🆕 未处理 (${open})`;
  if (doneBtn) doneBtn.textContent = `✅ 已处理 (${done})`;
  box.classList.remove('hidden');
}

// 管理员：读取本批次已复制的待处理反馈 ID
function readLastCopiedFeedbackIds() {
  let ids = Array.isArray(feedbackState.lastCopiedIds) ? feedbackState.lastCopiedIds : null;
  if (!ids) {
    try {
      const raw = sessionStorage.getItem('onerland_last_copied_feedback_ids');
      const parsed = raw ? JSON.parse(raw) : [];
      ids = Array.isArray(parsed) ? parsed.map(String) : [];
    } catch (e) { ids = []; }
  }
  return (ids || []).filter(Boolean);
}

function pendingBatchTargets() {
  const all = Array.isArray(feedbackState.items) ? feedbackState.items : [];
  const ids = new Set(readLastCopiedFeedbackIds());
  return all.filter(it => ids.has(String(it.id || '')) && !isFeedbackResolved(it));
}

function refreshPendingBatchButton() {
  const btn = document.getElementById('fb-batch-resolve-btn');
  if (!btn) return;
  const count = pendingBatchTargets().length;
  btn.disabled = count === 0;
  btn.classList.toggle('is-ready', count > 0);
  const num = btn.querySelector('[data-fb-batch-count]');
  if (num) num.textContent = count ? `(${count})` : '';
}

// 管理员：一键把本批次已复制且仍未处理的反馈标为已处理
async function batchResolveCopiedFeedback() {
  if (!isFeedbackAdminUnlocked()) return toastError('请先用管理员密码解锁');
  const targets = pendingBatchTargets();
  if (!targets.length) return showToast('当前没有可批量标记的已复制反馈');
  const btn = document.getElementById('fb-batch-resolve-btn');
  if (btn) btn.disabled = true;
  let ok = 0;
  for (const item of targets) {
    try {
      await feedbackAdminRpc('admin_mark_feedback_read', { p_id: String(item.id) });
      ok += 1;
    } catch (e) { /* 跳过失败条目，继续处理其余 */ }
  }
  feedbackState.lastCopiedIds = [];
  try { sessionStorage.removeItem('onerland_last_copied_feedback_ids'); } catch (e) { /* ignore */ }
  await loadAdminFeedbacks();
  refreshFeedbackCreditsSurfaces();
  showToast(ok ? `✅ 已将 ${ok} 条反馈标为已处理` : '批量标记失败，请稍后重试');
}
window.batchResolveCopiedFeedback = batchResolveCopiedFeedback;
window.refreshPendingBatchButton = refreshPendingBatchButton;

// 管理员：一键复制全部待处理反馈纯文本（含 iOS / 微信内置浏览器降级方案）
function copyPendingFeedbackSummary() {
  const all = Array.isArray(feedbackState.items) ? feedbackState.items : [];
  const pending = all.filter(it => !isFeedbackResolved(it));
  if (!pending.length) return showToast('当前暂无待处理反馈 ✨');
  const lines = [`【ONERLAND 访客待处理反馈汇总（共 ${pending.length} 条）】`];
  pending.forEach((item, idx) => {
    const cat = feedbackCategoryLabel(item.category) || '未分类';
    const time = formatFeedbackTime(item.created_at) || '时间未知';
    const body = String(item.content || '').replace(/\s+/g, ' ').trim() || '（无正文）';
    lines.push(`${idx + 1}. [${cat}] ${body}（提交时间：${time}）`);
  });
  const text = lines.join('\n');
  const copiedIds = pending.map(it => String(it.id || '')).filter(Boolean);
  feedbackState.lastCopiedIds = copiedIds;
  try { sessionStorage.setItem('onerland_last_copied_feedback_ids', JSON.stringify(copiedIds)); } catch (e) { /* ignore */ }
  const done = () => {
    showToast(`✅ 已复制 ${pending.length} 条待处理反馈，可直接粘贴发送`);
    if (typeof refreshPendingBatchButton === 'function') refreshPendingBatchButton();
  };
  const fallback = () => {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', 'readonly');
      ta.style.cssText = 'position:fixed;top:-1000px;left:-1000px;opacity:0;';
      document.body.appendChild(ta);
      ta.select();
      ta.setSelectionRange(0, text.length);
      const ok = document.execCommand('copy');
      ta.remove();
      if (ok) done(); else showToast('复制失败，请长按选择文本手动复制');
    } catch (e) {
      showToast('复制失败，请长按选择文本手动复制');
    }
  };
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(done).catch(fallback);
  } else {
    fallback();
  }
}
window.copyPendingFeedbackSummary = copyPendingFeedbackSummary;

const FEEDBACK_REPLY_MAX = 2000;

function autoGrowFeedbackReply(el) {
  if (!el) return;
  el.style.height = 'auto';
  el.style.height = `${Math.min(320, Math.max(96, el.scrollHeight))}px`;
  const count = el.parentElement && el.parentElement.querySelector('.fb-custom-reply-count');
  if (count) count.textContent = `${Array.from(el.value || '').length}/${FEEDBACK_REPLY_MAX}`;
}
window.autoGrowFeedbackReply = autoGrowFeedbackReply;

function feedbackReplyButtons(item) {
  const id = String(item.id || '');
  const current = String(item.admin_reply || '');
  return FEEDBACK_REPLY_PRESETS.map(p => `
    <button type="button" class="fb-reply-btn${current === p.text ? ' is-current' : ''}" title="${current === p.text ? '当前回复（点击可重复设置）' : '填入该预设回复并标记为已处理'}"
      onclick="replyFeedbackAsAdmin('${id}', '${p.text}')">${p.icon} ${p.text}</button>
  `).join('');
}

function feedbackShotExt(src) {
  const m = /^data:image\/([a-z0-9.+-]+)/i.exec(String(src || ''));
  if (!m) return 'jpg';
  const type = m[1].toLowerCase();
  if (type === 'jpeg') return 'jpg';
  return ['png', 'webp', 'gif', 'heic'].includes(type) ? type : 'jpg';
}

function feedbackCustomReplyEditor(item) {
  const id = String(item.id || '');
  const reply = String(item.admin_reply || '');
  return `
    <div class="fb-custom-reply">
      <textarea id="fb-reply-input-${id}" class="fb-custom-reply-input" maxlength="${FEEDBACK_REPLY_MAX}" rows="4"
        placeholder="输入回复内容，访客可在「我的反馈进度」里看到…"
        oninput="autoGrowFeedbackReply(this)">${escapeFeedbackText(reply)}</textarea>
      <div class="fb-custom-reply-actions">
        <button type="button" class="fb-reply-btn fb-reply-btn--primary" onclick="submitFeedbackCustomReply('${id}')">💬 发送回复</button>
        <span class="fb-custom-reply-hint">最多 ${FEEDBACK_REPLY_MAX} 字 · 发送后自动标记为已处理</span>
        <span class="fb-custom-reply-count" id="fb-reply-count-${id}">${Array.from(reply).length}/${FEEDBACK_REPLY_MAX}</span>
      </div>
    </div>`;
}

async function submitFeedbackCustomReply(id) {
  const input = document.getElementById(`fb-reply-input-${String(id)}`);
  const text = String(input && input.value ? input.value : '').trim();
  if (!text) return toastError('请先输入回复内容');
  if (Array.from(text).length > FEEDBACK_REPLY_MAX) return toastError(`回复最多 ${FEEDBACK_REPLY_MAX} 字`);
  await replyFeedbackAsAdmin(id, text);
}
window.submitFeedbackCustomReply = submitFeedbackCustomReply;

function renderAdminFeedbackList(items) {
  const box = document.getElementById('feedback-inbox-list');
  if (!box) return;
  const all = Array.isArray(items) ? items : [];
  renderAdminFeedbackTabs(all);
  if (typeof refreshPendingBatchButton === 'function') refreshPendingBatchButton();
  const tab = feedbackState.inboxTab === 'resolved' ? 'resolved' : 'open';
  const list = all.filter(it => (tab === 'resolved' ? isFeedbackResolved(it) : !isFeedbackResolved(it)));
  if (!list.length) {
    box.innerHTML = `<div class="text-xs text-slate-400 py-6 text-center">${tab === 'resolved' ? '还没有已处理的反馈 ✨' : '暂时没有待处理留言，辛苦啦 ✨'}</div>`;
    return;
  }
  box.innerHTML = list.map(item => {
    const id = String(item.id || '');
    const resolved = isFeedbackResolved(item);
    const isPublic = item.is_public !== false;
    const reply = String(item.admin_reply || '');
    return `
      <div class="feedback-inbox-item ${resolved ? 'is-read' : ''}">
        <div class="feedback-inbox-head">
          <span class="feedback-inbox-cat">${escapeFeedbackText(feedbackCategoryLabel(item.category))}</span>
          <span class="feedback-inbox-time">${escapeFeedbackText(formatFeedbackTime(item.created_at))}</span>
        </div>
        <div class="feedback-inbox-body">${escapeFeedbackText(item.content)}</div>
        ${feedbackShotUrls(item.screenshot_url).map((src, i) => `<div class="fb-inbox-shot"><img src="${escapeFeedbackText(src)}" alt="反馈截图${i + 1}" loading="lazy" onclick="if(typeof openLightbox==='function') openLightbox(this.src, '反馈截图${i + 1}')" class="max-h-36 rounded-lg border border-slate-200 cursor-zoom-in bg-slate-50" /><a class="fb-shot-download" href="${escapeFeedbackText(src)}" download="反馈截图-${escapeFeedbackText(String(item.id || 'feedback'))}-${i + 1}.${feedbackShotExt(src)}" title="下载这张截图" onclick="event.stopPropagation()">⬇️ 下载</a></div>`).join('')}
        <div class="feedback-inbox-meta">
          <span>🙋 ${escapeFeedbackText(item.nickname || '匿名访客')}</span>
          ${item.page_url ? `<span>🔗 ${escapeFeedbackText(item.page_url)}</span>` : ''}
          <span>${resolved ? '✅ 已处理' : '🆕 待处理'}</span>
        </div>
        ${resolved && reply ? `<div class="feedback-inbox-reply">💬 站长回复：${escapeFeedbackText(reply)}</div>` : ''}
        ${feedbackCustomReplyEditor(item)}
        <div class="feedback-inbox-actions">
          ${feedbackReplyButtons(item)}
          ${resolved ? `<button type="button" class="fb-reopen-btn" onclick="replyFeedbackAsAdmin('${id}', '')">↩️ 退回未处理</button>` : ''}
          <button type="button" class="fb-public-toggle ${isPublic ? '' : 'is-off'}" title="仅在公开鸣谢名单里隐藏该昵称，不删除留言" onclick="toggleFeedbackPublic('${id}', ${isPublic ? 'false' : 'true'})">🙈 ${isPublic ? '移出公开鸣谢' : '恢复公开鸣谢'}</button>
          <button type="button" class="feedback-del-btn" onclick="deleteFeedbackAsAdmin('${id}')">🗑️ 删除</button>
        </div>
      </div>
    `;
  }).join('');
}

// 管理员：写入回复（传空字符串 = 退回未处理；预设与自定义均可）
async function replyFeedbackAsAdmin(id, replyText) {
  const text = String(replyText || '').trim();
  if (Array.from(text).length > FEEDBACK_REPLY_MAX) return toastError(`回复最多 ${FEEDBACK_REPLY_MAX} 字`);
  try {
    await feedbackAdminRpc('admin_reply_feedback', {
      p_id: String(id),
      p_reply: text
    });
    showToast(text ? '已回复并标记为已处理' : '已退回未处理');
    await loadAdminFeedbacks();
    if (typeof window.refreshAdminPendingSummary === 'function') window.refreshAdminPendingSummary({ force: true });
    refreshFeedbackCreditsSurfaces();
  } catch (e) {
    toastError(`操作失败：${e && e.message ? e.message : '网络异常'}`);
  }
}

async function markFeedbackRead(id) {
  try {
    await feedbackAdminRpc('admin_mark_feedback_read', { p_id: String(id) });
    showToast('已标记为处理完成');
    await loadAdminFeedbacks();
    if (typeof window.refreshAdminPendingSummary === 'function') window.refreshAdminPendingSummary({ force: true });
    refreshFeedbackCreditsSurfaces();
  } catch (e) {
    toastError(`操作失败：${e && e.message ? e.message : '网络异常'}`);
  }
}

async function deleteFeedbackAsAdmin(id) {
  if (!window.confirm('确定要删除这条反馈吗？此操作不可恢复。')) return;
  try {
    await feedbackAdminRpc('admin_delete_feedback', { p_id: String(id) });
    showToast('已删除该条反馈');
    await loadAdminFeedbacks();
    refreshFeedbackCreditsSurfaces();
  } catch (e) {
    toastError(`删除失败：${e && e.message ? e.message : '网络异常'}`);
  }
}

// ---------- 💌 提交成功专属致谢弹窗（冷银白液态金属，3.5 秒后自动淡出） ----------
let __feedbackThanksTimer = null;
function closeFeedbackThanksModal() {
  const el = document.getElementById('feedback-thanks-modal');
  if (!el) return;
  el.classList.add('is-hiding');
  clearTimeout(__feedbackThanksTimer);
  setTimeout(() => el.remove(), 260);
}

function showFeedbackThanksModal(nickname) {
  document.getElementById('feedback-thanks-modal')?.remove();
  clearTimeout(__feedbackThanksTimer);
  const name = String(nickname || '').trim().slice(0, 30);
  const text = name
    ? `感谢「${escapeFeedbackText(name)}」的反馈与陪伴！你的留言已安全送达管理员，名字已加入共建感谢名单 ✨`
    : '感谢你的反馈与陪伴！你的留言已安全送达管理员 ✨';
  const modal = document.createElement('div');
  modal.id = 'feedback-thanks-modal';
  modal.className = 'fb-thanks-overlay';
  modal.innerHTML = `
    <div class="fb-thanks-card" role="dialog" aria-modal="true" aria-label="感谢支持">
      <button type="button" class="fb-thanks-close" aria-label="关闭" data-thanks-close>✕</button>
      <div class="fb-thanks-icon">💌</div>
      <div class="fb-thanks-title">感谢支持</div>
      <p class="fb-thanks-text">${text}</p>
      <div class="fb-thanks-foot">反馈正文仅管理员可见 · 访客之间互不可见</div>
    </div>
  `;
  document.body.appendChild(modal);
  modal.addEventListener('click', ev => {
    if (ev.target === modal || ev.target.closest('[data-thanks-close]')) closeFeedbackThanksModal();
  });
  __feedbackThanksTimer = setTimeout(closeFeedbackThanksModal, 3500);
}

// ---------- ✨ 共建感谢名单（公开只读 RPC，仅昵称/分类/时间，绝无正文） ----------
function thanksCategoryLabel(cat) {
  return feedbackCategoryLabel(cat);
}

function renderPublicThanksWall(items, anonCount) {
  const box = document.getElementById('feedback-thanks-wall');
  if (!box) return;
  const list = Array.isArray(items) ? items : [];
  const anon = Math.max(0, Number(anonCount) || 0);
  if (!list.length && !anon) {
    box.innerHTML = `<div class="fb-thanks-empty">还没有公开鸣谢记录，欢迎成为第一位共建伙伴 ✨</div>`;
    return;
  }
  const chips = list.slice(0, 30).map(it => `
    <span class="fb-thanks-chip" title="${escapeFeedbackText(it.created_at || '')}">
      @${escapeFeedbackText(it.nickname || '')}<span class="fb-thanks-chip-sep">·</span>${escapeFeedbackText(thanksCategoryLabel(it.category))}
    </span>
  `).join('');
  // 已有站长回复的建议：公开回显回复胶囊，让提建议的伙伴看到处理结果
  // 公开鸣谢墙只展示两句安全预设；自定义回复可能包含只对当事人说的内容，不公开
  const presetReplies = FEEDBACK_REPLY_PRESETS.map(p => p.text);
  const replied = list.filter(it => presetReplies.includes(String(it.admin_reply || '').trim())).slice(0, 12);
  const replyRows = replied.map(it => `
    <div class="fb-thanks-reply-row">
      <span class="fb-thanks-reply-who">@${escapeFeedbackText(it.nickname || '伙伴')}<span class="fb-thanks-chip-sep">·</span>${escapeFeedbackText(thanksCategoryLabel(it.category))}</span>
      <span class="fb-thanks-reply-pill">💬 站长回复：${escapeFeedbackText(it.admin_reply)}</span>
    </div>
  `).join('');
  box.innerHTML = `
    <div class="fb-thanks-chips">${chips || '<span class="fb-thanks-empty">暂无可展示的公开昵称</span>'}</div>
    ${anon > 0 ? `<div class="fb-thanks-anon">以及 ${anon} 位匿名伙伴的暖心建议</div>` : ''}
    ${replyRows ? `<div class="fb-thanks-replies">${replyRows}</div>` : ''}
  `;
}

// ---------- 📮 我的反馈进度（仅本机凭证查询，返回脱敏状态 + 站长回复） ----------
function renderMyFeedbackStatus(rows) {
  const sec = document.getElementById('feedback-mine-section');
  const box = document.getElementById('feedback-mine-list');
  if (!sec || !box) return;
  if (!rows || !rows.length) {
    sec.classList.add('hidden');
    box.innerHTML = '';
    return;
  }
  box.innerHTML = rows.map(r => {
    const reply = String(r.admin_reply || '').trim();
    const resolved = String(r.status || '') === 'resolved';
    return `
      <div class="fb-mine-item">
        <div class="fb-mine-head">
          <span>${escapeFeedbackText(thanksCategoryLabel(r.category))}</span>
          <span class="fb-mine-state ${resolved ? 'is-done' : ''}">${resolved ? '✅ 已处理' : '⏳ 待处理'}</span>
        </div>
        ${reply ? `<div class="fb-mine-reply">💬 站长回复：${escapeFeedbackText(reply)}</div>` : ''}
      </div>
    `;
  }).join('');
  sec.classList.remove('hidden');
}

async function loadMyFeedbackStatus() {
  const sec = document.getElementById('feedback-mine-section');
  const box = document.getElementById('feedback-mine-list');
  if (!sec || !box) return;
  const records = getMyFeedbackRecords();
  if (!records.length) return renderMyFeedbackStatus([]);
  const tokens = records.map(r => r.token).filter(Boolean);
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/get_my_feedback_status`, {
      method: 'POST',
      headers: { ...SB_HEADERS, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_tokens: tokens })
    });
    if (!res.ok) return renderMyFeedbackStatus([]);
    const data = await res.json();
    const rows = Array.isArray(data) ? data : (data && Array.isArray(data.items) ? data.items : []);
    renderMyFeedbackStatus(rows.slice(0, 20));
  } catch (e) {
    renderMyFeedbackStatus([]);
  }
}

// RPC 返回结构兼容解析：后端可能返回 直接数组 / {items} / {contributors} / {data}
function pickThanksPayload(data) {
  if (Array.isArray(data)) return { items: data, anonCount: 0 };
  if (!data || typeof data !== 'object') return { items: [], anonCount: 0 };
  const candidates = [data.items, data.contributors, data.data, data.list, data.thanks, data.rows];
  const items = candidates.find(v => Array.isArray(v)) || [];
  const anonRaw = data.anon_count != null ? data.anon_count
    : data.anonCount != null ? data.anonCount
    : data.anonymous_count != null ? data.anonymous_count : 0;
  return { items, anonCount: Number(anonRaw) || 0 };
}

// 依次尝试：直连 Supabase → 同源 /sb 反代（国内网络兜底）
function thanksRpcUrls() {
  const urls = [];
  if (typeof SUPABASE_URL !== 'undefined' && SUPABASE_URL) {
    urls.push(`${SUPABASE_URL}/rest/v1/rpc/get_public_thanks_list`);
  }
  urls.push('/sb/rest/v1/rpc/get_public_thanks_list');
  return urls.filter((u, i) => urls.indexOf(u) === i);
}

async function fetchThanksRpc(url) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { ...SB_HEADERS, 'Content-Type': 'application/json' },
    body: JSON.stringify({})
  });
  if (!res.ok) {
    const raw = await res.text().catch(() => '');
    let detail = '';
    try { const j = JSON.parse(raw); detail = j.message || j.hint || j.error || ''; } catch (e) { detail = String(raw || '').slice(0, 120); }
    throw new Error(`HTTP ${res.status}${detail ? ' · ' + detail : ''}`);
  }
  return res.json();
}

async function loadPublicThanksList() {
  const box = document.getElementById('feedback-thanks-wall');
  if (!box) return;
  if (!box.dataset.loaded) box.innerHTML = '<div class="fb-thanks-empty">正在加载鸣谢名单…</div>';
  const errors = [];
  for (const url of thanksRpcUrls()) {
    try {
      const data = await fetchThanksRpc(url);
      const payload = pickThanksPayload(data);
      // 昵称去重（保留最新一条的分类），按时间倒序，最多 30 位
      const seen = new Map();
      payload.items.forEach(it => {
        const name = String((it && it.nickname) || '').trim();
        if (!name) return;
        const ts = Date.parse((it && it.created_at) || '') || 0;
        const prev = seen.get(name);
        const reply = String((it && it.admin_reply) || '').trim();
        if (!prev || ts >= prev.ts) seen.set(name, { nickname: name, category: it.category, created_at: it.created_at, admin_reply: reply || (prev && prev.admin_reply) || '', ts });
        else if (reply && !prev.admin_reply) { prev.admin_reply = reply; seen.set(name, prev); }
      });
      const list = [...seen.values()].sort((a, b) => b.ts - a.ts);
      renderPublicThanksWall(list, payload.anonCount);
      box.dataset.loaded = '1';
      return;
    } catch (e) {
      errors.push(`${new URL(url, location.href).host}：${(e && e.message) || '网络异常'}`);
    }
  }
  box.innerHTML = `<div class="fb-thanks-empty">鸣谢名单暂不可用（${escapeFeedbackText(errors.join('；') || '未知错误')}）</div>`;
  box.dataset.loaded = '';
}

// 管理员：把某条反馈的昵称移出 / 恢复公开鸣谢
async function toggleFeedbackPublic(id, isPublic) {
  try {
    await feedbackAdminRpc('admin_toggle_feedback_public', {
      p_id: String(id),
      p_is_public: Boolean(isPublic)
    });
    showToast(isPublic ? '已恢复公开鸣谢' : '已移出公开鸣谢名单');
    await loadAdminFeedbacks();
    refreshFeedbackCreditsSurfaces();
  } catch (e) {
    toastError(`操作失败：${e && e.message ? e.message : '网络异常'}`);
  }
}


window.openFeedbackModal = openFeedbackModal;
window.closeFeedbackModal = closeFeedbackModal;
window.submitSiteFeedback = submitSiteFeedback;
window.setFeedbackCategory = setFeedbackCategory;
window.updateFeedbackCounter = updateFeedbackCounter;
window.openAdminFeedbackInbox = openAdminFeedbackInbox;
window.loadAdminFeedbacks = loadAdminFeedbacks;
window.markFeedbackRead = markFeedbackRead;
window.deleteFeedbackAsAdmin = deleteFeedbackAsAdmin;
window.refreshFeedbackEntryPoints = refreshFeedbackEntryPoints;
window.renderHelpGuide = renderHelpGuide;
window.toggleHelpGuideList = toggleHelpGuideList;
window.setHelpGuideQuery = setHelpGuideQuery;
window.clearHelpGuideSearch = clearHelpGuideSearch;
window.showFeedbackThanksModal = showFeedbackThanksModal;
window.closeFeedbackThanksModal = closeFeedbackThanksModal;
window.loadPublicThanksList = loadPublicThanksList;
window.toggleFeedbackPublic = toggleFeedbackPublic;
window.replyFeedbackAsAdmin = replyFeedbackAsAdmin;
window.setFeedbackInboxTab = setFeedbackInboxTab;
window.loadMyFeedbackStatus = loadMyFeedbackStatus;

document.addEventListener('DOMContentLoaded', () => {
  renderHelpGuide();
  loadPublicThanksList();
  refreshFeedbackEntryPoints();
  updateFeedbackCounter();
});
window.HELP_GUIDE_ITEMS = HELP_GUIDE_ITEMS;
window.getHelpGuideItems = getHelpGuideItems;
