/* ================= 📅 今日黄历 / 答案之书 / 今日灵感签 =================
   纯前端离线：农历换算使用浏览器内置 Chinese Calendar，节气与干支由本地算法计算。 */
const ALMANAC_STEMS = '甲乙丙丁戊己庚辛壬癸'.split('');
const ALMANAC_BRANCHES = '子丑寅卯辰巳午未申酉戌亥'.split('');
const ALMANAC_ZODIAC = '鼠牛虎兔龙蛇马羊猴鸡狗猪'.split('');
const ALMANAC_MONTH_NAMES = ['正月', '二月', '三月', '四月', '五月', '六月', '七月', '八月', '九月', '十月', '冬月', '腊月'];
const ALMANAC_DAY_NAMES = [
  '初一', '初二', '初三', '初四', '初五', '初六', '初七', '初八', '初九', '初十',
  '十一', '十二', '十三', '十四', '十五', '十六', '十七', '十八', '十九', '二十',
  '廿一', '廿二', '廿三', '廿四', '廿五', '廿六', '廿七', '廿八', '廿九', '三十'
];
const ALMANAC_WEEKDAYS = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
const ALMANAC_TERM_NAMES = ['小寒', '大寒', '立春', '雨水', '惊蛰', '春分', '清明', '谷雨', '立夏', '小满', '芒种', '夏至', '小暑', '大暑', '立秋', '处暑', '白露', '秋分', '寒露', '霜降', '立冬', '小雪', '大雪', '冬至'];
const ALMANAC_TERM_INFO = [0, 21208, 42467, 63836, 85337, 107014, 128867, 150921, 173149, 195551, 218072, 240693, 263343, 285989, 308563, 331033, 353350, 375494, 397447, 419210, 440795, 462224, 483532, 504758];
const ALMANAC_NAYIN = [
  '海中金', '炉中火', '大林木', '路旁土', '剑锋金', '山头火', '涧下水', '城头土', '白蜡金', '杨柳木',
  '泉中水', '屋上土', '霹雳火', '松柏木', '长流水', '沙中金', '山下火', '平地木', '壁上土', '金箔金',
  '覆灯火', '天河水', '大驿土', '钗钏金', '桑柘木', '大溪水', '沙中土', '天上火', '石榴木', '大海水'
];
const ALMANAC_BUILD_TABLE = {
  '建': { yi: ['出行', '会友', '祈福', '纳财', '开市', '订盟'], ji: ['动土', '破土', '安葬', '词讼'] },
  '除': { yi: ['沐浴', '理发', '扫舍', '求医', '祈福', '会友'], ji: ['开市', '远行', '置产'] },
  '满': { yi: ['祈福', '纳财', '开市', '交易', '会友', '订盟'], ji: ['安葬', '动土', '词讼'] },
  '平': { yi: ['修造', '安床', '交易', '会友', '出行', '纳财'], ji: ['破土', '安葬', '远行'] },
  '定': { yi: ['订盟', '会友', '祈福', '安床', '开市', '纳财'], ji: ['词讼', '出行', '移徙'] },
  '执': { yi: ['修造', '栽种', '安床', '订盟', '交易', '捕捉'], ji: ['开市', '移徙', '出行'] },
  '破': { yi: ['求医', '破屋', '坏垣', '沐浴'], ji: ['嫁娶', '开市', '动土', '安葬', '远行'] },
  '危': { yi: ['安床', '祈福', '沐浴', '理发', '交易'], ji: ['登高', '出行', '动土', '安葬'] },
  '成': { yi: ['开市', '交易', '纳财', '订盟', '移徙', '修造'], ji: ['词讼', '破土', '安葬'] },
  '收': { yi: ['纳财', '交易', '订盟', '栽种', '沐浴', '会友'], ji: ['开市', '安葬', '出行'] },
  '开': { yi: ['开市', '交易', '出行', '祈福', '纳财', '订盟', '移徙', '修造'], ji: ['安葬', '动土', '词讼'] },
  '闭': { yi: ['安床', '修造', '补垣', '沐浴', '纳财'], ji: ['开市', '出行', '开仓', '词讼'] }
};
const ALMANAC_ELEMENT_ACTIONS = {
  '甲': ['栽种', '出行'], '乙': ['栽种', '会友'], '丙': ['祈福', '会友'], '丁': ['祈福', '交易'],
  '戊': ['纳财', '修造'], '己': ['纳财', '安床'], '庚': ['订盟', '修造'], '辛': ['订盟', '交易'],
  '壬': ['出行', '沐浴'], '癸': ['沐浴', '会友']
};
const ALMANAC_FORTUNE_DIRECTIONS = {
  wealth: { '甲': '东北', '乙': '东北', '丙': '西南', '丁': '西南', '戊': '正北', '己': '正北', '庚': '正东', '辛': '正东', '壬': '正南', '癸': '正南' },
  joy: { '甲': '东北', '乙': '西北', '丙': '西南', '丁': '正南', '戊': '东南', '己': '东北', '庚': '西北', '辛': '西南', '壬': '正南', '癸': '东南' },
  fortune: { '甲': '东南', '乙': '东南', '丙': '正东', '丁': '正东', '戊': '正北', '己': '正南', '庚': '西南', '辛': '西南', '壬': '西北', '癸': '正西' }
};
const ALMANAC_ANSWER_BOOK = [
  '答案就在你已经开始行动的那条路上。',
  '不必急着证明，时间会替你说明。',
  '先照顾好自己，再去回应世界。',
  '你担心的那件事，正在悄悄变好。',
  '顺其自然，不等于放弃选择。',
  '把复杂的问题，交给明天清醒的你。',
  '值得的事情，通常需要多等一会儿。',
  '允许自己慢一点，答案不会过期。',
  '与其反复猜测，不如直接问一次。',
  '此刻适合收尾，而不是重新开始。',
  '你比自己想象中更接近答案。',
  '放下不属于你的期待，路会轻很多。',
  '先完成，再完美；先出发，再校准。',
  '沉默不是退让，是在保存力量。',
  '这一次，相信第一直觉。',
  '把注意力放回能控制的部分。',
  '有些门没有锁，只是你还没伸手。',
  '真正的转机，来自一次坦诚的沟通。',
  '不必和所有人解释你的选择。',
  '今天适合做一件小而确定的事。',
  '你正在成为更完整的自己。',
  '别用别人的速度，衡量自己的进度。',
  '答案会来，但先允许问题存在。',
  '向前一步，风景就会换一帧。'
];
const ALMANAC_INSPIRATIONS = [
  { title: '云开见月', verse: '云散月明谁点缀，天容海色本澄清。', note: '迷雾正在退场，适合把心里的结慢慢解开。' },
  { title: '向阳而生', verse: '草木有本心，何求美人折。', note: '守住自己的节奏，不必借别人的光证明盛开。' },
  { title: '静水流深', verse: '行到水穷处，坐看云起时。', note: '停下来不是停滞，是在等新的路径出现。' },
  { title: '小满即安', verse: '花未全开月未圆，半山微醉尽余欢。', note: '留一点空白，日子反而更有回甘。' },
  { title: '长风万里', verse: '长风破浪会有时，直挂云帆济沧海。', note: '先备好帆，风来的时候你才接得住。' },
  { title: '春山可望', verse: '平芜尽处是春山，行人更在春山外。', note: '你惦念的结果，正在更远一点的地方等你。' },
  { title: '心有灵犀', verse: '身无彩凤双飞翼，心有灵犀一点通。', note: '真诚的联结不需要用力，懂的人自然会懂。' },
  { title: '一蓑烟雨', verse: '竹杖芒鞋轻胜马，谁怕？一蓑烟雨任平生。', note: '轻装上路，风雨也只是沿途的布景。' },
  { title: '星河长明', verse: '醉后不知天在水，满船清梦压星河。', note: '保护好你的热爱，它会替你照亮难走的路。' },
  { title: '且听风吟', verse: '枕上诗书闲处好，门前风景雨来佳。', note: '今天适合慢一点，听见生活细小的回音。' },
  { title: '拾光而行', verse: '及时当勉励，岁月不待人。', note: '不必等万事俱备，先迈出眼前这一小步。' },
  { title: '岁岁常欢', verse: '愿得长如此，年年物候新。', note: '平常日子里的安稳，就是很好的福气。' }
];

const almanacState = { date: new Date(), tab: 'almanac', auspiciousFilter: '出行', yijiOpen: false, auspiciousOpen: false, answerDrawn: false, answerIndex: -1, answerFlipping: false, answerBusy: false, signDrawn: false, signIndex: -1, signShaking: false, signBusy: false };
const ALMANAC_AUSPICIOUS_FILTERS = [
  { key: '出行', label: '🧭 宜出行', terms: ['出行'] },
  { key: '抢票', label: '🎟️ 宜抢票', terms: ['纳财', '交易', '开市'] },
  { key: '跨城', label: '✈️ 宜跨城奔现', terms: ['出行', '远行'] },
  { key: '见面', label: '🎤 宜线下见面', terms: ['会友', '会亲友', '祈福'] },
  { key: '周边', label: '📦 宜拆专收周边', terms: ['纳采', '开光', '开市'] },
  { key: '会友', label: '宜会友', terms: ['会友', '会亲友'] },
  { key: '开市', label: '宜开市', terms: ['开市'] }
];

function almanacPad(n) { return String(n).padStart(2, '0'); }
function almanacKeyOf(date) {
  return `${date.getFullYear()}-${almanacPad(date.getMonth() + 1)}-${almanacPad(date.getDate())}`;
}
function almanacDateAtNoon(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12, 0, 0, 0);
}
function almanacEscape(value) {
  return String(value == null ? '' : value).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}
function almanacStemIndex(stem) { return Math.max(0, ALMANAC_STEMS.indexOf(stem)); }
function almanacBranchIndex(branch) { return Math.max(0, ALMANAC_BRANCHES.indexOf(branch)); }
function almanacGanzhiFromIndex(index) {
  const i = ((Number(index) || 0) % 60 + 60) % 60;
  return ALMANAC_STEMS[i % 10] + ALMANAC_BRANCHES[i % 12];
}
function almanacDayGanzhi(date) {
  const base = Date.UTC(1984, 1, 2);
  const target = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  const diff = Math.round((target - base) / 86400000);
  return almanacGanzhiFromIndex(2 + diff);
}
function almanacTermDate(year, index) {
  const ms = 31556925974.7 * (year - 1900) + ALMANAC_TERM_INFO[index] * 60000 + Date.UTC(1900, 0, 6, 2, 5);
  const d = new Date(ms);
  return { year: d.getUTCFullYear(), month: d.getUTCMonth(), day: d.getUTCDate() };
}
function almanacSolarTermOn(date) {
  const y = date.getFullYear();
  const m = date.getMonth();
  const d = date.getDate();
  for (let i = 0; i < 24; i += 1) {
    const t = almanacTermDate(y, i);
    if (t.year === y && t.month === m && t.day === d) return ALMANAC_TERM_NAMES[i];
  }
  return '';
}
function almanacLunarInfo(date) {
  try {
    const fmt = new Intl.DateTimeFormat('zh-CN-u-ca-chinese', {
      year: 'numeric', month: 'long', day: 'numeric', timeZone: 'Asia/Shanghai'
    });
    const parts = fmt.formatToParts(date);
    const get = type => (parts.find(p => p.type === type) || {}).value || '';
    const year = Number(get('relatedYear')) || Number(String(get('year')).replace(/[^\d]/g, '')) || date.getFullYear();
    let monthText = get('month') || '';
    const leap = /闰/.test(monthText);
    monthText = monthText.replace(/闰/g, '');
    let monthNum = ALMANAC_MONTH_NAMES.indexOf(monthText) + 1;
    if (!monthNum) monthNum = Number(monthText.replace(/[^\d]/g, '')) || 1;
    const dayNum = Math.min(30, Math.max(1, Number(get('day')) || 1));
    const yearName = get('yearName') || almanacGanzhiFromIndex(year - 4);
    return {
      year,
      yearName,
      zodiac: ALMANAC_ZODIAC[almanacBranchIndex(yearName.slice(-1))],
      month: monthNum,
      monthName: `${leap ? '闰' : ''}${ALMANAC_MONTH_NAMES[Math.max(0, monthNum - 1)] || monthText}`,
      day: dayNum,
      dayName: ALMANAC_DAY_NAMES[dayNum - 1] || `第${dayNum}天`,
      text: `${leap ? '闰' : ''}${ALMANAC_MONTH_NAMES[Math.max(0, monthNum - 1)] || monthText}${ALMANAC_DAY_NAMES[dayNum - 1] || ''}`
    };
  } catch (e) {
    return { year: date.getFullYear(), yearName: '', zodiac: '', month: 1, monthName: '', day: 1, dayName: '', text: '农历换算不可用' };
  }
}
function almanacSolarMonthInfo(date) {
  const y = date.getFullYear();
  const target = Date.UTC(y, date.getMonth(), date.getDate());
  const current = [];
  for (let i = 0; i <= 22; i += 2) {
    const t = almanacTermDate(y, i);
    current.push({ index: i, time: Date.UTC(t.year, t.month, t.day) });
  }
  let picked = null;
  current.forEach(item => { if (item.time <= target) picked = item; });
  let branchIndex;
  if (picked) {
    branchIndex = (picked.index / 2 + 1) % 12;
  } else {
    const prev = almanacTermDate(y - 1, 22);
    branchIndex = 0;
    picked = { index: 22, time: Date.UTC(prev.year, prev.month, prev.day) };
  }
  const lichun = almanacTermDate(y, 2);
  const beforeLichun = target < Date.UTC(lichun.year, lichun.month, lichun.day);
  const solarYear = beforeLichun ? y - 1 : y;
  const yearStem = ALMANAC_STEMS[((solarYear - 4) % 10 + 10) % 10];
  const monthNumber = (branchIndex - 2 + 12) % 12 + 1;
  const firstStemIndex = (almanacStemIndex(yearStem) * 2 + 2) % 10;
  const monthStem = ALMANAC_STEMS[(firstStemIndex + monthNumber - 1) % 10];
  return {
    branchIndex,
    branch: ALMANAC_BRANCHES[branchIndex],
    ganzhi: `${monthStem}${ALMANAC_BRANCHES[branchIndex]}`,
    solarYear
  };
}
function almanacBuildInfo(dayGanzhi, monthBranchIndex) {
  const dayBranch = dayGanzhi.slice(-1);
  const offset = (almanacBranchIndex(dayBranch) - monthBranchIndex + 12) % 12;
  const names = ['建', '除', '满', '平', '定', '执', '破', '危', '成', '收', '开', '闭'];
  return { name: names[offset], offset };
}
function almanacYiJi(dayGanzhi, buildName, dayIndex) {
  const base = ALMANAC_BUILD_TABLE[buildName] || ALMANAC_BUILD_TABLE['平'];
  const stem = dayGanzhi.slice(0, 1);
  const extra = ALMANAC_ELEMENT_ACTIONS[stem] || [];
  const rotate = arr => {
    if (!arr.length) return [];
    const shift = dayIndex % arr.length;
    return arr.slice(shift).concat(arr.slice(0, shift));
  };
  const yi = Array.from(new Set(rotate(base.yi).concat(extra))).slice(0, 6);
  const ji = Array.from(new Set(rotate(base.ji))).slice(0, 5);
  return { yi, ji };
}
function almanacClash(dayGanzhi) {
  const branch = dayGanzhi.slice(-1);
  const opposite = ALMANAC_BRANCHES[(almanacBranchIndex(branch) + 6) % 12];
  const shaMap = {
    '申': '南', '子': '南', '辰': '南',
    '寅': '北', '午': '北', '戌': '北',
    '亥': '西', '卯': '西', '未': '西',
    '巳': '东', '酉': '东', '丑': '东'
  };
  return `冲${ALMANAC_ZODIAC[almanacBranchIndex(opposite)]} 煞${shaMap[branch] || '南'}`;
}
function almanacDayNumber(date) {
  return Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000);
}
function almanacOfficialData(date) {
  const root = typeof window !== 'undefined' ? window : globalThis;
  if (!root.Solar || typeof root.Solar.fromYmd !== 'function') return null;
  try {
    const solar = root.Solar.fromYmd(date.getFullYear(), date.getMonth() + 1, date.getDate());
    const lunar = solar.getLunar();
    const festivals = [];
    [lunar.getFestivals(), lunar.getOtherFestivals(), solar.getFestivals()].forEach(list => {
      (list || []).forEach(name => { if (name && !festivals.includes(name)) festivals.push(name); });
    });
    const chongDesc = lunar.getDayChongDesc() || '';
    const chongMatch = chongDesc.match(/([\u4e00-\u9fa5])$/);
    const chong = chongMatch ? chongMatch[1] : (lunar.getDayChongShengXiao() || '');
    const sha = lunar.getDaySha() || '';
    const monthName = `${lunar.getMonthInChinese()}月`;
    return {
      date,
      dateKey: almanacKeyOf(date),
      weekday: ALMANAC_WEEKDAYS[date.getDay()],
      official: true,
      lunar: {
        year: lunar.getYear(),
        yearName: lunar.getYearInGanZhi(),
        zodiac: lunar.getYearShengXiao(),
        month: lunar.getMonth(),
        monthName,
        day: lunar.getDay(),
        dayName: lunar.getDayInChinese(),
        text: `${monthName}${lunar.getDayInChinese()}`
      },
      term: lunar.getJieQi() || '',
      festivals,
      dayGanzhi: lunar.getDayInGanZhi(),
      monthGanzhi: lunar.getMonthInGanZhi(),
      yearGanzhi: lunar.getYearInGanZhi(),
      zodiac: lunar.getYearShengXiao(),
      nayin: lunar.getDayNaYin(),
      buildName: lunar.getZhiXing(),
      yi: lunar.getDayYi() || [],
      ji: lunar.getDayJi() || [],
      wealth: lunar.getDayPositionCaiDesc(),
      joy: lunar.getDayPositionXiDesc(),
      fortune: lunar.getDayPositionFuDesc(),
      clash: `冲${chong} 煞${sha}`,
      chongDesc,
      pengzu: [lunar.getPengZuGan(), lunar.getPengZuZhi()].filter(Boolean).join(' · ')
    };
  } catch (e) {
    return null;
  }
}
function almanacBuildData(date) {
  const official = almanacOfficialData(date);
  if (official) return official;
  const lunar = almanacLunarInfo(date);
  const dayGanzhi = almanacDayGanzhi(date);
  const dayIndex = ((almanacDayNumber(date) % 60) + 60) % 60;
  const monthInfo = almanacSolarMonthInfo(date);
  const build = almanacBuildInfo(dayGanzhi, monthInfo.branchIndex);
  const yiJi = almanacYiJi(dayGanzhi, build.name, dayIndex);
  const stem = dayGanzhi.slice(0, 1);
  return {
    date,
    dateKey: almanacKeyOf(date),
    weekday: ALMANAC_WEEKDAYS[date.getDay()],
    lunar,
    term: almanacSolarTermOn(date),
    festivals: [],
    official: false,
    dayGanzhi,
    monthGanzhi: monthInfo.ganzhi,
    yearGanzhi: lunar.yearName || almanacGanzhiFromIndex(lunar.year - 4),
    zodiac: lunar.zodiac || ALMANAC_ZODIAC[almanacBranchIndex((lunar.yearName || '').slice(-1))],
    nayin: ALMANAC_NAYIN[Math.floor(dayIndex / 2) % 30],
    buildName: build.name,
    yi: yiJi.yi,
    ji: yiJi.ji,
    wealth: ALMANAC_FORTUNE_DIRECTIONS.wealth[stem] || '正南',
    joy: ALMANAC_FORTUNE_DIRECTIONS.joy[stem] || '东南',
    fortune: ALMANAC_FORTUNE_DIRECTIONS.fortune[stem] || '正东',
    clash: almanacClash(dayGanzhi),
    pengzu: ''
  };
}
function almanacCopyText(data) {
  return [
    `📅 ${data.date.getFullYear()}年${data.date.getMonth() + 1}月${data.date.getDate()}日 ${data.weekday}`,
    `农历：${data.yearGanzhi}年（${data.zodiac}） ${data.lunar.text}${data.term ? ` · ${data.term}` : ''}${data.festivals && data.festivals.length ? ` · ${data.festivals.join('、')}` : ''}`,
    `干支：${data.yearGanzhi}年 ${data.monthGanzhi}月 ${data.dayGanzhi}日`,
    `纳音：${data.nayin}`,
    `宜：${data.yi.join('、')}`,
    `忌：${data.ji.join('、')}`,
    `吉神方位：财神 ${data.wealth} · 喜神 ${data.joy} · 福神 ${data.fortune}`,
    `今日冲煞：${data.clash}`,
    ...(data.pengzu ? [`彭祖百忌：${data.pengzu}`] : [])
  ].join('\n');
}
function almanacTabButton(tab, label) {
  return `<button type="button" class="almanac-tab ${almanacState.tab === tab ? 'is-active' : ''}" onclick="switchAlmanacTab('${tab}')">${label}</button>`;
}
function almanacVibrate(pattern) {
  try { if (navigator && typeof navigator.vibrate === 'function') navigator.vibrate(pattern); } catch (e) { /* 忽略不支持 */ }
}
function renderAlmanacAnswer() {
  const drawn = almanacState.answerDrawn && almanacState.answerIndex >= 0;
  if (!drawn) {
    return `<div class="almanac-draw-card almanac-book-cover " onclick="drawAlmanacAnswer()" role="button" tabindex="0">
      <div class="almanac-draw-eyebrow">📖 答案之书</div>
      <div class="almanac-book-face">
        <div class="almanac-book-icon">📖</div>
        <p class="almanac-draw-tip">心中默念你的问题，点击翻开答案</p>
      </div>
      <button type="button" class="almanac-draw-btn" onclick="event.stopPropagation();drawAlmanacAnswer()">📖 翻开答案</button>
    </div>`;
  }
  const answer = ALMANAC_ANSWER_BOOK[almanacState.answerIndex] || ALMANAC_ANSWER_BOOK[0];
  return `<div class="almanac-draw-card is-drawn ">
    <div class="almanac-draw-eyebrow">📖 答案之书 · 第 ${almanacState.answerIndex + 1} 页</div>
    <p class="almanac-answer-text">“${almanacEscape(answer)}”</p>
    <p class="almanac-draw-tip">把答案读三遍，再去面对那个问题。</p>
    <button type="button" class="almanac-draw-btn is-ghost" onclick="drawAlmanacAnswer()">🔄 换个问题再翻一次</button>
  </div>`;
}
function almanacGuardOnce(fn) {
  let done = false;
  return function () {
    if (done) return;
    done = true;
    fn();
  };
}

// 轻量 GPU 动画：先移除类 → 强制重排 → 再挂类；animationend 与硬超时双重收尾
function almanacRunAnim(el, cls, fallbackMs, done) {
  const finish = almanacGuardOnce(() => {
    if (el) {
      el.classList.remove(cls);
      el.removeEventListener('animationend', onEnd);
      el.style.transform = 'none';
      el.style.opacity = '1';
    }
    done();
  });
  function onEnd(event) {
    if (event && event.target && event.target !== el) return;
    finish();
  }
  if (!el) { finish(); return; }
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
  el.addEventListener('animationend', onEnd);
  window.setTimeout(finish, fallbackMs);
}

function almanacActiveDrawCard() {
  return document.querySelector('#almanac-body .almanac-draw-card');
}

function drawAlmanacAnswer() {
  if (almanacState.answerBusy) return;
  if (almanacState.answerTimer) { window.clearTimeout(almanacState.answerTimer); almanacState.answerTimer = null; }
  almanacState.answerBusy = true;
  almanacState.answerFlipping = false;
  almanacState.answerIndex = Math.floor(Math.random() * ALMANAC_ANSWER_BOOK.length);
  almanacState.answerDrawn = false;
  almanacVibrate(18);
  renderAlmanacBody();
  const card = almanacActiveDrawCard();
  if (card) { card.classList.remove('is-flipping', 'is-drawn'); void card.offsetWidth; }
  window.requestAnimationFrame(() => {
    almanacRunAnim(almanacActiveDrawCard(), 'is-flipping', 650, () => {
      almanacState.answerFlipping = false;
      almanacState.answerDrawn = true;
      almanacState.answerBusy = false;
      almanacState.answerTimer = null;
      renderAlmanacBody();
    });
  });
}
function renderAlmanacInspiration() {
  const drawn = almanacState.signDrawn && almanacState.signIndex >= 0;
  if (!drawn) {
    return `<div class="almanac-draw-card almanac-sign-tube " onclick="drawAlmanacSign()" role="button" tabindex="0">
      <div class="almanac-draw-eyebrow">🎋 今日灵感签</div>
      <div class="almanac-sign-tube-body">
        <div class="almanac-sign-sticks"><span></span><span></span><span></span><span></span><span></span></div>
        <p class="almanac-draw-tip">摇一摇手机，或点击下方按钮抽取灵签</p>
      </div>
      <button type="button" class="almanac-draw-btn" onclick="event.stopPropagation();drawAlmanacSign()">🎋 摇签 / 抽一签</button>
    </div>`;
  }
  const item = ALMANAC_INSPIRATIONS[almanacState.signIndex] || ALMANAC_INSPIRATIONS[0];
  return `<div class="almanac-draw-card is-drawn is-sign ">
    <div class="almanac-draw-eyebrow">🎋 灵感签 · 第 ${almanacState.signIndex + 1} 签</div>
    <h3 class="almanac-inspiration-title">${almanacEscape(item.title)}</h3>
    <p class="almanac-inspiration-verse">${almanacEscape(item.verse)}</p>
    <p class="almanac-draw-tip">${almanacEscape(item.note)}</p>
    <button type="button" class="almanac-draw-btn is-ghost" onclick="drawAlmanacSign()">🔄 再抽一签</button>
  </div>`;
}
function drawAlmanacSign() {
  if (almanacState.signBusy) return;
  if (almanacState.signTimer) { window.clearTimeout(almanacState.signTimer); almanacState.signTimer = null; }
  almanacState.signBusy = true;
  almanacState.signShaking = false;
  almanacState.signIndex = Math.floor(Math.random() * ALMANAC_INSPIRATIONS.length);
  almanacState.signDrawn = false;
  almanacVibrate([14, 40, 18]);
  renderAlmanacBody();
  window.requestAnimationFrame(() => {
    almanacRunAnim(almanacActiveDrawCard(), 'is-shaking', 650, () => {
      almanacState.signShaking = false;
      almanacState.signDrawn = true;
      almanacState.signBusy = false;
      almanacState.signTimer = null;
      renderAlmanacBody();
      const resultCard = almanacActiveDrawCard();
      if (resultCard) {
        almanacRunAnim(resultCard, 'is-popping', 650, () => { /* 终态已由 CSS 静态样式保证 */ });
      }
    });
  });
}
function requestAlmanacMotionPermission() {
  try {
    if (typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function') {
      return DeviceMotionEvent.requestPermission().then(state => state === 'granted').catch(() => false);
    }
  } catch (e) { /* 桌面端直接忽略 */ }
  return Promise.resolve(true);
}
function almanacHandleMotion(event) {
  if (!almanacState || almanacState.tab !== 'inspiration') return;
  if (almanacState.signBusy || almanacState.signShaking) return;
  const modal = document.getElementById('almanac-modal');
  if (!modal || modal.classList.contains('hidden')) return;
  const acc = event && event.accelerationIncludingGravity;
  if (!acc) return;
  const magnitude = Math.abs(Number(acc.x) || 0) + Math.abs(Number(acc.y) || 0) + Math.abs(Number(acc.z) || 0);
  const now = Date.now();
  if (magnitude < 34) return;
  if (almanacState.lastShakeAt && now - almanacState.lastShakeAt < 1200) return;
  almanacState.lastShakeAt = now;
  drawAlmanacSign();
}
function almanacAuspiciousFind(filterKey) {
  const config = ALMANAC_AUSPICIOUS_FILTERS.find(item => item.key === filterKey) || ALMANAC_AUSPICIOUS_FILTERS[0];
  const items = [];
  const base = almanacState.date;
  for (let offset = 0; offset < 45 && items.length < 5; offset += 1) {
    const date = new Date(base.getFullYear(), base.getMonth(), base.getDate() + offset, 12);
    const data = almanacBuildData(date);
    const yi = data.yi || [];
    const ji = data.ji || [];
    const hits = [];
    yi.forEach(word => {
      if (config.terms.some(term => word === term || word.includes(term)) && !hits.includes(word)) hits.push(word);
    });
    const hasJi = ji.some(word => config.terms.some(term => word === term || word.includes(term)));
    if (hits.length && !hasJi) items.push({ data, hits });
  }
  return items;
}
function renderAlmanacAuspicious() {
  const current = ALMANAC_AUSPICIOUS_FILTERS.some(item => item.key === almanacState.auspiciousFilter) ? almanacState.auspiciousFilter : '出行';
  const items = almanacAuspiciousFind(current);
  const open = !!almanacState.auspiciousOpen;
  return `<section class="almanac-auspicious ${open ? 'is-open' : ''}">
    <button type="button" class="almanac-auspicious-toggle" onclick="toggleAlmanacAuspicious()" aria-expanded="${open ? 'true' : 'false'}">
      <span class="almanac-auspicious-toggle-text">🧭 吉日速查 · 择日筛选</span>
      <span class="almanac-auspicious-toggle-arrow">${open ? '▴' : '▾'}</span>
    </button>
    <div class="almanac-auspicious-body">
      <div class="almanac-auspicious-head">
        <div>
          <strong class="almanac-auspicious-title">🧭 近期吉日速查</strong>
          <span class="almanac-auspicious-sub">从所选日期起 · 未来 45 天</span>
        </div>
        <div class="almanac-auspicious-filters">
          ${ALMANAC_AUSPICIOUS_FILTERS.map(item => `<button type="button" class="almanac-auspicious-filter ${item.key === current ? 'is-active' : ''}" onclick="almanacAuspiciousFilterSet('${item.key}')">${item.label}</button>`).join('')}
        </div>
      </div>
      <div class="almanac-auspicious-list">
        ${items.length ? items.map(({ data: item, hits }) => {
          const weekday = '周' + '日一二三四五六'[item.date.getDay()];
          const weekend = item.date.getDay() === 0 || item.date.getDay() === 6;
          return `<button type="button" class="almanac-auspicious-pill" onclick="almanacPickDate('${item.dateKey}')" title="查看 ${item.dateKey} 完整黄历">
            <span class="almanac-auspicious-pill-date">${almanacPad(item.date.getMonth() + 1)}-${almanacPad(item.date.getDate())} ${weekday} · 农历${almanacEscape(item.lunar.dayName)}</span>
            <span class="almanac-auspicious-hit">宜${almanacEscape(hits.slice(0, 2).join('·'))}</span>
            ${weekend ? '<span class="almanac-auspicious-dot" title="周末" aria-label="周末"></span>' : ''}
          </button>`;
        }).join('') : '<div class="almanac-auspicious-empty">未来 45 天内暂无匹配吉日，换个关键词看看。</div>'}
      </div>
      <div class="almanac-auspicious-tip">点击吉日，可直接查看当日完整干支、宜忌与方位。</div>
    </div>
  </section>`;
}
function toggleAlmanacAuspicious() {
  almanacState.auspiciousOpen = !almanacState.auspiciousOpen;
  renderAlmanacBody();
}
function toggleAlmanacYiji() {
  almanacState.yijiOpen = !almanacState.yijiOpen;
  renderAlmanacBody();
}
function almanacAuspiciousFilterSet(key) {
  almanacState.auspiciousFilter = ALMANAC_AUSPICIOUS_FILTERS.some(item => item.key === key) ? key : '出行';
  renderAlmanacBody();
}
function renderAlmanacCalendar() {
  const data = almanacBuildData(almanacState.date);
  return `<div class="almanac-calendar">
    <div class="almanac-date-nav">
      <button type="button" class="almanac-nav-btn" onclick="almanacShift(-1)">‹ 前一天</button>
      <button type="button" class="almanac-nav-btn is-today" onclick="almanacToday()">今天</button>
      <button type="button" class="almanac-nav-btn" onclick="almanacShift(1)">后一天 ›</button>
      <input type="date" class="almanac-date-input" aria-label="选择黄历日期" min="1900-01-01" max="2100-12-31" value="${data.dateKey}" onchange="almanacPickDate(this.value)">
    </div>
    <div class="almanac-head-card ${almanacState.yijiOpen ? 'is-open' : ''}">
      <div class="almanac-head almanac-head-clickable" onclick="toggleAlmanacYiji()" role="button" tabindex="0" aria-expanded="${almanacState.yijiOpen ? 'true' : 'false'}">
        <div class="almanac-solar-date">${data.date.getFullYear()}年${data.date.getMonth() + 1}月${data.date.getDate()}日</div>
        <div class="almanac-weekday">${data.weekday}</div>
        <div class="almanac-lunar-date">农历 ${almanacEscape(data.yearGanzhi)}年（${almanacEscape(data.zodiac)}）${almanacEscape(data.lunar.text)}</div>
        <div class="almanac-ganzhi">${almanacEscape(data.yearGanzhi)}年 · ${almanacEscape(data.monthGanzhi)}月 · ${almanacEscape(data.dayGanzhi)}日</div>
        <div class="almanac-badges">
          ${data.term ? `<div class="almanac-term-pill">🌿 今日节气 · ${almanacEscape(data.term)}</div>` : ''}
          ${data.festivals && data.festivals.length ? data.festivals.map(name => `<div class="almanac-festival-pill">🏮 ${almanacEscape(name)}</div>`).join('') : ''}
        </div>
      </div>
      <button type="button" class="almanac-yiji-trigger" onclick="toggleAlmanacYiji()" aria-expanded="${almanacState.yijiOpen ? 'true' : 'false'}">
        <span class="almanac-yiji-trigger-counts">🟢 宜 ${data.yi.length} 项 · 🔴 忌 ${data.ji.length} 项</span>
        <span class="almanac-yiji-trigger-hint">点击查看今日宜忌 ${almanacState.yijiOpen ? '▴' : '▾'}</span>
      </button>
      <div class="almanac-yiji-collapse ${almanacState.yijiOpen ? 'is-open' : ''}">
        <div class="almanac-yiji-grid">
          <div class="almanac-yiji-card is-yi"><div class="almanac-yiji-title">宜</div><div class="almanac-yiji-tags">${data.yi.map(v => `<span>${almanacEscape(v)}</span>`).join('')}</div></div>
          <div class="almanac-yiji-card is-ji"><div class="almanac-yiji-title">忌</div><div class="almanac-yiji-tags">${data.ji.map(v => `<span>${almanacEscape(v)}</span>`).join('')}</div></div>
        </div>
      </div>
    </div>
    <div class="almanac-info-grid">
      <div><span>日五行纳音</span><strong>${almanacEscape(data.nayin)}</strong></div>
      <div><span>建除十二神</span><strong>${almanacEscape(data.buildName)}日</strong></div>
      <div><span>今日冲煞</span><strong>${almanacEscape(data.clash)}</strong></div>
      <div><span>吉神方位</span><strong>财神 ${almanacEscape(data.wealth)} · 喜神 ${almanacEscape(data.joy)} · 福神 ${almanacEscape(data.fortune)}</strong></div>
      ${data.pengzu ? `<div class="is-wide"><span>彭祖百忌</span><strong>${almanacEscape(data.pengzu)}</strong></div>` : ''}
    </div>
    ${renderAlmanacAuspicious()}
    <button type="button" class="almanac-copy-btn" onclick="copyAlmanacToday()">📋 复制今日黄历</button>
    <div class="almanac-source-note">${data.official ? '权威历法数据 · lunar-javascript' : '离线兼容历法 · 本地降级'}</div>
  </div>`;
}
function renderAlmanacBody() {
  const body = document.getElementById('almanac-body');
  if (!body) return;
  body.innerHTML = almanacState.tab === 'answer'
    ? renderAlmanacAnswer()
    : (almanacState.tab === 'inspiration' ? renderAlmanacInspiration() : renderAlmanacCalendar());
}
function switchAlmanacTab(tab) {
  almanacState.tab = ['answer', 'inspiration', 'almanac'].includes(tab) ? tab : 'almanac';
  document.querySelectorAll('[data-almanac-tab]').forEach(btn => {
    btn.classList.toggle('is-active', btn.dataset.almanacTab === almanacState.tab);
  });
  if (almanacState.tab === 'inspiration') requestAlmanacMotionPermission();
  renderAlmanacBody();
}
// 黄历库按需加载：95KB 的农历库不参与首屏，点开黄历才拉
function ensureLunarLibrary() {
  if (typeof window.Lunar !== 'undefined') return Promise.resolve(true);
  if (window.__lunarPromise) return window.__lunarPromise;
  window.__lunarPromise = new Promise(resolve => {
    const script = document.createElement('script');
    script.src = './js/vendor/lunar.min.js?v=20261208_1583';
    script.async = true;
    script.onload = () => resolve(typeof window.Lunar !== 'undefined');
    script.onerror = () => resolve(false);
    document.head.appendChild(script);
  });
  return window.__lunarPromise;
}

function openAlmanacModal(tab) {
  const modal = document.getElementById('almanac-modal');
  if (!modal) return;
  almanacState.date = almanacDateAtNoon(almanacState.date || new Date());
  modal.classList.remove('hidden');
  modal.setAttribute('aria-hidden', 'false');
  if (typeof window.Lunar === 'undefined') {
    const body = document.getElementById('almanac-body');
    if (body) body.innerHTML = '<div class="ma-empty" style="padding:24px;text-align:center">⏳ 正在载入黄历…</div>';
    ensureLunarLibrary().then(ok => {
      if (!ok || modal.classList.contains('hidden')) return;
      switchAlmanacTab(tab || almanacState.tab || 'almanac');
    });
    return;
  }
  switchAlmanacTab(tab || almanacState.tab || 'almanac');
}
function closeAlmanacModal() {
  const modal = document.getElementById('almanac-modal');
  if (!modal) return;
  modal.classList.add('hidden');
  modal.setAttribute('aria-hidden', 'true');
}
function almanacSetDate(date) {
  const year = date.getFullYear();
  if (year < 1900 || year > 2100) {
    if (typeof showToast === 'function') showToast('黄历支持 1900–2100 年');
    return;
  }
  almanacState.date = almanacDateAtNoon(date);
  if (almanacState.tab !== 'almanac') switchAlmanacTab('almanac');
  else renderAlmanacBody();
}
function almanacShift(days) {
  const next = new Date(almanacState.date.getFullYear(), almanacState.date.getMonth(), almanacState.date.getDate() + Number(days || 0), 12);
  almanacSetDate(next);
}
function almanacToday() {
  almanacSetDate(new Date());
}
function almanacPickDate(value) {
  const parts = String(value || '').split('-').map(Number);
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) return;
  almanacSetDate(new Date(parts[0], parts[1] - 1, parts[2], 12));
}
async function copyAlmanacToday() {
  const text = almanacCopyText(almanacBuildData(almanacState.date));
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) await navigator.clipboard.writeText(text);
    else {
      const area = document.createElement('textarea');
      area.value = text;
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      document.execCommand('copy');
      area.remove();
    }
    if (typeof showToast === 'function') showToast('已复制今日黄历');
  } catch (e) {
    if (typeof toastError === 'function') toastError('复制失败，请手动选择文本');
  }
}
document.addEventListener('keydown', event => {
  if (event.key === 'Escape') closeAlmanacModal();
});
window.openAlmanacModal = openAlmanacModal;
window.closeAlmanacModal = closeAlmanacModal;
window.switchAlmanacTab = switchAlmanacTab;
window.almanacShift = almanacShift;
window.almanacToday = almanacToday;
window.almanacPickDate = almanacPickDate;
window.almanacAuspiciousFilterSet = almanacAuspiciousFilterSet;
window.copyAlmanacToday = copyAlmanacToday;
window.drawAlmanacAnswer = drawAlmanacAnswer;
window.drawAlmanacSign = drawAlmanacSign;
window.toggleAlmanacYiji = toggleAlmanacYiji;
window.toggleAlmanacAuspicious = toggleAlmanacAuspicious;

if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('devicemotion', almanacHandleMotion, { passive: true });
}
