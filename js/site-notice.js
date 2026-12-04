// ================= 服务状态公告（仅管理员可见，可关闭） =================
// 访客侧不显示；管理员解锁后进站显示，关闭仅对本次浏览生效。
const SITE_NOTICE = {
  id: 'quota-20261204',
  html: '<strong>原因：</strong>云端数据库本月额度已用尽，站点进入静态只读模式。<br><strong>仍可用：</strong>演出时间轴、抢票倒计时、交通与入场攻略、本地票夹、足迹、纪念日、本地票根。<br><strong>暂不可用：</strong>注册/登录、评论、同款打卡发布、找搭子、安检投票、反馈提交与云端审核。<br><strong>已注册用户：</strong>账号与此前已同步数据不会丢失；当前设备上的票夹与足迹请先保留，不要清理缓存或更换设备。恢复后直接登录即可。<br><strong>预计恢复：</strong>2026 年 12 月 26 日额度重置后，具体以实际恢复时间为准。'
};

let quotaNoticeClosed = false;

function isSiteNoticeAdmin() {
  try {
    if (typeof isFeedbackAdminUnlocked === 'function') return isFeedbackAdminUnlocked();
    return typeof AppState !== 'undefined'
      && Boolean(AppState.isAdminPasswordVerified || AppState.isAdmin);
  } catch (e) {
    return false;
  }
}

function dismissQuotaNotice() {
  quotaNoticeClosed = true;
  const el = document.getElementById('quota-notice');
  if (el) el.classList.add('hidden');
}
window.dismissQuotaNotice = dismissQuotaNotice;

function renderQuotaNotice() {
  const el = document.getElementById('quota-notice');
  if (!el) return;
  if (quotaNoticeClosed || !isSiteNoticeAdmin()) {
    el.classList.add('hidden');
    return;
  }
  const body = document.getElementById('quota-notice-body');
  if (body) body.innerHTML = SITE_NOTICE.html;
  el.classList.remove('hidden');
}
window.renderQuotaNotice = renderQuotaNotice;

document.addEventListener('DOMContentLoaded', () => {
  renderQuotaNotice();
  // 兼容旧缓存脚本可能延迟显示公告：再兜底隐藏访客侧
  setTimeout(renderQuotaNotice, 80);
  setTimeout(renderQuotaNotice, 800);
});
document.addEventListener('onerland:auth-change', renderQuotaNotice);
