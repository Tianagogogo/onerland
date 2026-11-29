/* ================= 🔮 ONER 答案之书 & 灵感签筒 ================= */
const ORACLE_ANSWERS = [
  '抢票这件事，先把闹钟、观演人和付款方式准备好，剩下的交给欧气。',
  '你等的回流票，可能就在你准备放弃前的第五分钟出现。',
  '别急着收灯牌，真正的返场常常发生在你以为结束之后。',
  '今天的运势偏向勇敢开口，想问的话就去问，别让猜测消耗你。',
  '先去现场，再谈值不值得。有些心动只能在灯海里确认。',
  '你不需要每件事都做到满分，能站上自己的舞台就已经很亮。',
  '这题没有标准答案，但一直让你反复想起的，就是方向。',
  '把“我不行”改成“我先试试”，好运会更愿意接住你。',
  '今天适合清理一个拖了很久的小任务，完成后你会轻很多。',
  '别把别人的进度当成自己的倒计时，你的场次还没到而已。',
  '如果心里已经有答案，你需要的不是占卜，是一次坚定的确认。',
  '去见想见的人，去听想听的歌，生活需要一些主动制造的高光。',
  '这次适合稳一点：先确认信息，再付款，再开心。',
  '你担心的坏结果大概率不会发生，别提前为它排练情绪。',
  '今天的能量在“行动”里，不在“反复权衡”里。',
  '有人会看见你的努力，只是回音比掌声慢一点。',
  '把喜欢变成补给，不要变成审判自己的尺子。',
  '今天适合早睡。舞台再亮，也需要一个电量充足的你。',
  '如果一段关系让你一直紧绷，先退回自己的安全距离。',
  '答案是：可以期待，但不必把全部情绪押在一个结果上。',
  '你正在走出低谷，只是过程不像视频剪辑那样有转场提示。',
  '今天的好运藏在细节里：一条消息、一个链接、一次顺手的刷新。',
  '不要因为一次没抢到，就否定自己所有的热爱。',
  '先做能让你恢复能量的事，难题会在你状态变好之后变小。',
  '你值得被认真回应，也值得拥有不需要反复证明的关系。',
  '今天的建议是少解释，多行动。结果会替你说话。',
  '如果必须二选一，选那个让你更自由、更舒展的。',
  '别怕开场前的紧张，那说明你真的在乎。',
  '今天适合把“再看看”改成“就现在”，机会不喜欢等太久。',
  '你已经在路上了，别用终点的高度否定此刻的每一步。',
  '允许自己暂时没有答案，空白也是下一段旋律的前奏。',
  '这次会有惊无险，记得把重要信息再核对一遍。',
  '把注意力从“别人怎么想”回来，你会立刻轻松一半。',
  '今天适合听一首很久没听的歌，找回最初喜欢的心情。',
  '不必强行合群，同频的人会在一首歌的时间里认出你。',
  '你现在的坚持，会在某个普通的晚上突然有了意义。',
  '答案是慢一点。越快越乱的时候，越要给自己留一口气。',
  '今天适合说一句真话，哪怕声音不大。',
  '别把一次失误放大成整个自己，你还有很多次返场。',
  '有些好运不是没来，是在等你把位置腾出来。',
  '你不需要成为谁的标准答案，你可以做自己的限定舞台。',
  '今天适合给自己花一点小钱，买一份具体而微的快乐。',
  '如果累了就休息，暂停不是退出，是给下一段副歌蓄力。',
  '这次勇敢一点。你回头会发现，最难的是按下开始键。',
  '答案正在靠近你，保持手机有电、心里有余地。'
];
const ORACLE_LOTS = [
  { rank: '上上签 · 欧气满满', verse: '所念有回响，所盼皆到场。', yi: '刷新回流票 / 提前整理观演装备', ji: '手忙脚乱 / 临场改计划', song: '九天狂龙' },
  { rank: '能量签 · 舞台燃炸', verse: '灯一亮，你就有把普通日子点燃的力量。', yi: '大声跟唱 / 做一件蓄谋已久的事', ji: '自我怀疑 / 缩在角落', song: '过敏' },
  { rank: '心动签 · 灯海相逢', verse: '会在对的节拍里，遇见同频的人。', yi: '主动打招呼 / 交换一句喜欢', ji: '过度揣测 / 把心意藏太久', song: '会不会' },
  { rank: '顺遂签 · 万事有解', verse: '绕一点路没关系，最后都会抵达。', yi: '整理待办 / 先做最小的一步', ji: '反复内耗 / 急着证明', song: '无我' },
  { rank: '贵人签 · 同担相助', verse: '今天会有人递来一把恰好需要的伞。', yi: '接受帮助 / 说一声谢谢', ji: '逞强 / 独自硬扛', song: '炫实' },
  { rank: '破雾签 · 心结松开', verse: '看不清的时候，先往前走两步。', yi: '出门散步 / 听一首老歌', ji: '翻旧账 / 深夜做决定', song: '恶浪' },
  { rank: '锦鲤签 · 好运排队', verse: '好消息会一件接一件地来。', yi: '检查消息 / 把握第二次机会', ji: '错过提醒 / 拖延回复', song: '凶猛' },
  { rank: '定心签 · 稳住能赢', verse: '不慌的人，最后往往拿到更好的牌。', yi: '深呼吸 / 核对关键信息', ji: '冲动消费 / 被节奏带着跑', song: 'Attack' },
  { rank: '出发签 · 去见想见', verse: '想见的人，别只留在收藏夹里。', yi: '订票 / 规划路线', ji: '犹豫不决 / 等一个完美时机', song: '艳' },
  { rank: '收获签 · 努力有回音', verse: '你默默做过的功课，会在今天派上用场。', yi: '复盘 / 展示你的准备', ji: '临时抱佛脚 / 低估自己', song: '舞会' },
  { rank: '温柔签 · 先抱抱自己', verse: '你也是需要被好好照顾的人。', yi: '早睡 / 吃一顿热饭', ji: '苛责自己 / 过度共情', song: '告别昨天的我' },
  { rank: '重启签 · 明天更亮', verse: '今天翻篇，明天重新开场。', yi: '清理桌面 / 放下一个执念', ji: '反复回想 / 和自己较劲', song: '镜象马戏团' }
];
const oracleState = { open: false, mode: 'answer', answer: '', lastAnswer: -1, lot: null, lastLot: -1 };

function oracleEsc(value) {
  return String(value == null ? '' : value).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}
function oracleRandomIndex(length, last) {
  if (length <= 1) return 0;
  let index = Math.floor(Math.random() * length);
  if (index === last) index = (index + 1 + Math.floor(Math.random() * (length - 1))) % length;
  return index;
}
function oraclePickAnswer() {
  const index = oracleRandomIndex(ORACLE_ANSWERS.length, oracleState.lastAnswer);
  oracleState.lastAnswer = index;
  oracleState.answer = ORACLE_ANSWERS[index];
  renderOracleBody();
}
function oraclePickLot() {
  const index = oracleRandomIndex(ORACLE_LOTS.length, oracleState.lastLot);
  oracleState.lastLot = index;
  oracleState.lot = ORACLE_LOTS[index];
  renderOracleBody();
}
function oracleTabButton(mode, label) {
  return `<button type="button" class="almanac-tab ${oracleState.mode === mode ? 'is-active' : ''}" data-oracle-mode="${mode}" onclick="switchOracleMode('${mode}')">${label}</button>`;
}
function renderOracleAnswer() {
  if (!oracleState.answer) {
    return `<div class="almanac-draw-card oracle-draw-card">
      <div class="almanac-draw-eyebrow">🔮 ONER 答案之书</div>
      <p class="oracle-prompt">心中默念你的问题，点击翻开答案。</p>
      <div class="oracle-book-visual" aria-hidden="true"><span>ONER</span><strong>答案之书</strong></div>
      <button type="button" class="oracle-primary-btn" onclick="oraclePickAnswer()">📖 翻开答案</button>
    </div>`;
  }
  return `<div class="almanac-draw-card oracle-draw-card oracle-answer-card">
    <div class="almanac-draw-eyebrow">🔮 ONER 答案之书</div>
    <p class="almanac-answer-text oracle-answer-text">“${oracleEsc(oracleState.answer)}”</p>
    <div class="oracle-actions">
      <button type="button" class="oracle-primary-btn" onclick="oraclePickAnswer()">再问一次</button>
      <button type="button" class="oracle-ghost-btn" onclick="copyOracleAnswer()">📋 复制答案</button>
    </div>
    <p class="almanac-draw-tip">答案只负责点亮一个方向，决定仍然在你手里。</p>
  </div>`;
}
function renderOracleLot() {
  if (!oracleState.lot) {
    return `<div class="almanac-draw-card oracle-draw-card">
      <div class="almanac-draw-eyebrow">🎋 ONER 灵感签筒</div>
      <p class="oracle-prompt">闭眼三秒，想想今天最需要的一股能量。</p>
      <div class="oracle-tube" aria-hidden="true"><span>签</span><i>✦</i><i>✦</i><i>✦</i></div>
      <button type="button" class="oracle-primary-btn" onclick="oraclePickLot()">🎋 摇一摇 / 抽取今日签</button>
    </div>`;
  }
  const lot = oracleState.lot;
  return `<div class="almanac-draw-card oracle-draw-card oracle-lot-card">
    <div class="oracle-lot-rank">${oracleEsc(lot.rank)}</div>
    <p class="almanac-inspiration-verse oracle-lot-verse">${oracleEsc(lot.verse)}</p>
    <div class="oracle-lot-tips">
      <div><span>宜</span><strong>${oracleEsc(lot.yi)}</strong></div>
      <div><span>忌</span><strong>${oracleEsc(lot.ji)}</strong></div>
    </div>
    <div class="oracle-song">🎧 今日推荐曲目：<strong>${oracleEsc(lot.song)}</strong></div>
    <div class="oracle-actions">
      <button type="button" class="oracle-primary-btn" onclick="oraclePickLot()">再抽一签</button>
      <button type="button" class="oracle-ghost-btn" onclick="copyOracleLot()">📋 复制签文分享</button>
    </div>
  </div>`;
}
function renderOracleBody() {
  const body = document.getElementById('oracle-body');
  if (!body) return;
  body.innerHTML = oracleState.mode === 'lot' ? renderOracleLot() : renderOracleAnswer();
}
function switchOracleMode(mode) {
  oracleState.mode = mode === 'lot' ? 'lot' : 'answer';
  document.querySelectorAll('[data-oracle-mode]').forEach(btn => {
    btn.classList.toggle('is-active', btn.dataset.oracleMode === oracleState.mode);
  });
  renderOracleBody();
}
function openOracleModal(mode) {
  const modal = document.getElementById('oracle-modal');
  if (!modal) return;
  oracleState.open = true;
  modal.classList.remove('hidden');
  modal.setAttribute('aria-hidden', 'false');
  switchOracleMode(mode || oracleState.mode || 'answer');
}
function closeOracleModal() {
  const modal = document.getElementById('oracle-modal');
  if (!modal) return;
  oracleState.open = false;
  modal.classList.add('hidden');
  modal.setAttribute('aria-hidden', 'true');
}
async function oracleWriteClipboard(text, successText) {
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
    if (typeof showToast === 'function') showToast(successText || '已复制');
  } catch (e) {
    if (typeof toastError === 'function') toastError('复制失败，请手动选择文本');
  }
}
function copyOracleAnswer() {
  if (!oracleState.answer) return;
  oracleWriteClipboard(`🔮 ONER 答案之书\n\n“${oracleState.answer}”\n\n—— 把喜欢变成补给，继续走自己的路。`, '已复制答案');
}
function copyOracleLot() {
  const lot = oracleState.lot;
  if (!lot) return;
  oracleWriteClipboard([
    `🎋 ONER 灵感签 · ${lot.rank}`,
    lot.verse,
    `宜：${lot.yi}`,
    `忌：${lot.ji}`,
    `🎧 今日推荐曲目：${lot.song}`,
    '—— 愿今天的你，也有舞台灯亮的能量。'
  ].join('\n'), '已复制签文');
}
document.addEventListener('keydown', event => {
  if (event.key === 'Escape') closeOracleModal();
});
window.openOracleModal = openOracleModal;
window.closeOracleModal = closeOracleModal;
window.switchOracleMode = switchOracleMode;
window.oraclePickAnswer = oraclePickAnswer;
window.oraclePickLot = oraclePickLot;
window.copyOracleAnswer = copyOracleAnswer;
window.copyOracleLot = copyOracleLot;
