// 应急下架开关的前端执行层
// 数据来自 /api/flags（CF Pages 环境变量 ONERLAND_FLAGS）
// 任何失败都静默忽略：站点照常运行（fail-open）

(function () {
  var NOTICE_TEXT = '该板块因版权沟通暂时下线，其余功能正常使用。';

  function hide(el) {
    if (el) el.classList.add('hidden');
  }

  function currentTab() {
    try {
      if (typeof window.chantStateActive === 'function') return window.chantStateActive();
    } catch (e) { /* ignore */ }
    var el = document.getElementById('view-chant-page');
    if (el && !el.classList.contains('hidden')) return 'chant';
    var dl = document.getElementById('view-daily-page');
    if (dl && !dl.classList.contains('hidden')) return 'daily';
    return '';
  }

  function apply(flags) {
    if (!flags) return;

    function down(tabKey, tabBtnId, pageId) {
      var wasHere = currentTab() === tabKey;
      hide(document.getElementById(tabBtnId));
      hide(document.getElementById(pageId));
      if (wasHere && typeof window.switchMainTab === 'function') {
        try { window.switchMainTab('home'); } catch (e) { /* ignore */ }
        if (typeof window.showToast === 'function') {
          try { window.showToast(NOTICE_TEXT, 'error'); } catch (e) { /* ignore */ }
        }
      }
    }

    if (flags.chant === false) down('chant', 'top-tab-chant', 'view-chant-page');
    if (flags.media === false) down('daily', 'top-tab-daily', 'view-daily-page');

    if (flags.audio === false) {
      document.body.classList.add('kill-audio');
      var embeds = document.querySelectorAll('.chant-practice-video-embed, #chant-practice-video-frame');
      for (var i = 0; i < embeds.length; i++) {
        embeds[i].setAttribute('hidden', 'hidden');
        embeds[i].removeAttribute('src');
      }
    }
  }

  function boot() {
    try {
      fetch('/api/flags', { cache: 'no-store' })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (j) { if (j && j.flags) apply(j.flags); })
        .catch(function () { /* fail-open */ });
    } catch (e) { /* fail-open */ }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
