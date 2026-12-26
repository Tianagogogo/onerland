// ================= 站点临时公告（进站即见的顶部横幅，可折叠 / 可关闭） =================
// 关闭仅对本次会话生效；换 id 即视为新公告，会重新提示。
const SITE_NOTICE = {
  enabled: false, // 2026-12-26 Supabase 已恢复，撤下首页临时公告；再遇云端故障可改回 true
  id: 'quota-20261204',
  restoreAt: '2026-12-26T00:00:00+08:00',
  title: '站点临时公告 · 云端额度恢复中',
  reason: '云端数据库本月免费额度已用尽，站点自动进入静态只读模式（页面照常能看，只是写不进去）。',
  ok: ['演出时间轴', '抢票倒计时', '交通与入场攻略', '本地票夹', '足迹', '纪念日', '本地票根'],
  off: ['注册 / 登录', '评论', '同款打卡发布', '找搭子', '安检投票', '反馈提交', '云端审核'],
  keep: '已注册账号和此前同步过的数据都不会丢。当前设备上的票夹、足迹请先保留，不要清理缓存或更换设备；恢复后直接登录即可。'
};

const NOTICE_CLOSED_KEY = 'onerland_site_notice_closed';

let quotaNoticeClosed = false;

function quotaNoticeRestoreText() {
  const target = new Date(SITE_NOTICE.restoreAt).getTime();
  if (!Number.isFinite(target)) return '恢复时间以实际为准';
  const days = Math.ceil((target - Date.now()) / 86400000);
  if (days > 1) return `预计 ${days} 天后恢复`;
  if (days === 1) return '预计明天恢复';
  if (days === 0) return '预计今天恢复';
  return '额度预计已重置，等待生效';
}

function quotaNoticeHtml() {
  const chip = (list, cls) => list.map(t => `<span class="site-notice-chip ${cls}">${t}</span>`).join('');
  return `
    <div class="site-notice-block">
      <p class="site-notice-label">原因</p>
      <p class="site-notice-text">${SITE_NOTICE.reason}</p>
    </div>
    <div class="site-notice-grid">
      <div class="site-notice-block">
        <p class="site-notice-label site-notice-label--ok">仍可用</p>
        <div class="site-notice-chips">${chip(SITE_NOTICE.ok, 'is-ok')}</div>
      </div>
      <div class="site-notice-block">
        <p class="site-notice-label site-notice-label--off">暂不可用</p>
        <div class="site-notice-chips">${chip(SITE_NOTICE.off, 'is-off')}</div>
      </div>
    </div>
    <div class="site-notice-block">
      <p class="site-notice-label">你的数据</p>
      <p class="site-notice-text">${SITE_NOTICE.keep}</p>
    </div>
    <p class="site-notice-foot">预计恢复：2026 年 12 月 26 日额度重置后，具体以实际恢复时间为准。</p>
  `;
}

function renderQuotaNotice() {
  const el = document.getElementById('quota-notice');
  if (!el) return;
  if (!SITE_NOTICE.enabled) {
    el.classList.add('hidden');
    return;
  }
  try {
    if (sessionStorage.getItem(NOTICE_CLOSED_KEY) === SITE_NOTICE.id) quotaNoticeClosed = true;
  } catch (e) {}
  if (quotaNoticeClosed) {
    el.classList.add('hidden');
    return;
  }
  const titleEl = el.querySelector('.site-notice-title');
  if (titleEl) titleEl.textContent = SITE_NOTICE.title;
  const cd = document.getElementById('quota-notice-countdown');
  if (cd) cd.textContent = quotaNoticeRestoreText();
  const body = document.getElementById('quota-notice-body');
  if (body && !body.dataset.filled) {
    body.innerHTML = quotaNoticeHtml();
    body.dataset.filled = '1';
  }
  el.classList.remove('hidden');
  // 进站时闪一次高亮，之后静止
  el.classList.add('is-fresh');
  window.setTimeout(() => el.classList.remove('is-fresh'), 4200);
  // 每个会话首访自动展开详情 4 秒，让人不用点也能看到内容
  const peekKey = 'onerland_site_notice_peeked';
  let peeked = false;
  try { peeked = sessionStorage.getItem(peekKey) === SITE_NOTICE.id; } catch (e) {}
  if (!peeked) {
    try { sessionStorage.setItem(peekKey, SITE_NOTICE.id); } catch (e) {}
    const bodyEl = document.getElementById('quota-notice-body');
    if (bodyEl && bodyEl.classList.contains('hidden')) toggleQuotaNoticeDetail();
    window.setTimeout(() => {
      const b = document.getElementById('quota-notice-body');
      if (b && !b.classList.contains('hidden') && !el.dataset.userToggled) toggleQuotaNoticeDetail();
    }, 4200);
  }
}
window.renderQuotaNotice = renderQuotaNotice;

function toggleQuotaNoticeDetail(event) {
  const el = document.getElementById('quota-notice');
  const body = document.getElementById('quota-notice-body');
  if (!el || !body) return;
  if (event && event.type === 'click') el.dataset.userToggled = '1';
  const open = body.classList.toggle('hidden') === false;
  el.classList.toggle('is-open', open);
  const head = el.querySelector('.site-notice-head');
  if (head) head.setAttribute('aria-expanded', open ? 'true' : 'false');
  const toggle = el.querySelector('.site-notice-toggle');
  if (toggle) toggle.textContent = open ? '收起' : '详情';
}
window.toggleQuotaNoticeDetail = toggleQuotaNoticeDetail;

function dismissQuotaNotice() {
  quotaNoticeClosed = true;
  try { sessionStorage.setItem(NOTICE_CLOSED_KEY, SITE_NOTICE.id); } catch (e) {}
  const el = document.getElementById('quota-notice');
  if (el) el.classList.add('hidden');
}
window.dismissQuotaNotice = dismissQuotaNotice;

document.addEventListener('DOMContentLoaded', renderQuotaNotice);
document.addEventListener('onerland:auth-change', renderQuotaNotice);

// ================= 只读模式：点到云端写入功能时的即时提示 =================
// 2026-12-26 Supabase 已恢复，关闭只读拦截；再遇云端故障时把 READ_ONLY_MODE 改回 true。
const READ_ONLY_MODE = false;

function ensureNoticeToast() {
  let el = document.getElementById('site-notice-toast');
  if (el) return el;
  el = document.createElement('div');
  el.id = 'site-notice-toast';
  el.className = 'site-notice-toast';
  el.setAttribute('role', 'status');
  el.setAttribute('aria-live', 'polite');
  el.addEventListener('click', () => {
    const bar = document.getElementById('quota-notice');
    const body = document.getElementById('quota-notice-body');
    if (bar && body && body.classList.contains('hidden')) toggleQuotaNoticeDetail();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });
  document.body.appendChild(el);
  return el;
}

function noticeBlocked(action) {
  const el = ensureNoticeToast();
  const label = String(action || '该功能').trim();
  el.innerHTML = `<span class="site-notice-toast-dot" aria-hidden="true"></span>`
    + `<span><strong>${label}暂不可用</strong> · 云端额度恢复中${quotaNoticeRestoreText() ? '（' + quotaNoticeRestoreText() + '）' : ''}`
    + `<em>点此查看说明</em></span>`;
  el.classList.add('is-show');
  window.clearTimeout(noticeBlocked._t);
  noticeBlocked._t = window.setTimeout(() => el.classList.remove('is-show'), 2800);
}
window.noticeBlocked = noticeBlocked;

// 返回值 true 表示已拦截，调用方直接 return
function onerlandReadOnlyGate(action) {
  if (!READ_ONLY_MODE) return false;
  noticeBlocked(action);
  return true;
}
window.onerlandReadOnlyGate = onerlandReadOnlyGate;
