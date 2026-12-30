/* 作品页：一级导航「演出」管理员试用升级为「作品」，顶部切换 演出 / 影视
   影视条目走独立数据 data/screen-works.json，不混入演出表；访客保持原演出页。 */
(function () {
  'use strict';

  const WorksState = { mode: 'shows' };

  function canUseWorksScreen() {
    return typeof canEditContent === 'function' ? canEditContent() : false;
  }

  function updateWorksButtons(mode) {
    document.querySelectorAll('.works-mode-btn').forEach(btn => {
      const active = btn.dataset.worksMode === mode;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    try { if (typeof refreshSegmentedThumbs === 'function') setTimeout(refreshSegmentedThumbs, 30); } catch (e) { /* ignore */ }
  }

  function syncWorksAdminChrome() {
    const on = canUseWorksScreen();
    document.querySelectorAll('.tab-label-shows').forEach(el => { el.textContent = on ? '作品' : '演出'; });
    const title = document.getElementById('shows-page-title');
    if (title) title.textContent = on ? '作品' : '演出';
    if (!on && WorksState.mode === 'screen') {
      WorksState.mode = 'shows';
      if (document.body) document.body.classList.remove('works-screen-active');
      const pane = document.getElementById('shows-pane-screen');
      if (pane) pane.classList.add('hidden');
      updateWorksButtons('shows');
    }
  }

  function renderWorksShowsMode() {
    if (typeof isShowsV2TrialEnabled === 'function' && isShowsV2TrialEnabled() && typeof applyShowsV2Filter === 'function') {
      const saved = (typeof AppState !== 'undefined' && AppState.showsV2Filter && AppState.showsV2Filter !== 'screen') ? AppState.showsV2Filter : 'all';
      applyShowsV2Filter(saved);
    } else if (typeof setShowsArchiveTab === 'function') {
      setShowsArchiveTab(typeof AppState !== 'undefined' && AppState.showsArchiveTab === 'past' ? 'past' : 'upcoming');
    }
  }

  function setWorksMode(mode) {
    const next = mode === 'screen' && canUseWorksScreen() ? 'screen' : 'shows';
    WorksState.mode = next;
    if (typeof AppState !== 'undefined') AppState.worksMode = next;
    if (document.body) document.body.classList.toggle('works-screen-active', next === 'screen');
    updateWorksButtons(next);
    const screenPane = document.getElementById('shows-pane-screen');
    if (screenPane) screenPane.classList.toggle('hidden', next !== 'screen');
    if (next === 'screen') {
      if (typeof renderScreenWorks === 'function') renderScreenWorks();
    } else {
      renderWorksShowsMode();
    }
  }

  function resetWorksModeForEntry() {
    WorksState.mode = 'shows';
    if (typeof AppState !== 'undefined') AppState.worksMode = 'shows';
    if (document.body) document.body.classList.remove('works-screen-active');
    const screenPane = document.getElementById('shows-pane-screen');
    if (screenPane) screenPane.classList.add('hidden');
    updateWorksButtons('shows');
  }

  window.setWorksMode = setWorksMode;
  window.syncWorksAdminChrome = syncWorksAdminChrome;
  window.resetWorksModeForEntry = resetWorksModeForEntry;
  document.addEventListener('onerland:auth-change', syncWorksAdminChrome);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', syncWorksAdminChrome);
  else syncWorksAdminChrome();
})();
