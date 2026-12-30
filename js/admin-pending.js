/* ================= 🛎️ 管理台待审核提醒 =================
   汇总：访客反馈 / 同款打卡投稿 / 物料投稿 / 商务投稿 / 脱敏票根复核
   入口：顶部 🛠️ 按钮红点 + 管理台顶部横幅。仅在管理员解锁后显示与请求。 */
(function () {
  const REFRESH_GAP = 45 * 1000;
  const state = {
    loading: false,
    at: 0,
    counts: { feedback: 0, checkin: 0, media: 0, endorsement: 0, proof: 0 },
    errors: 0,
    keyMissing: false,
    loaded: false
  };

  function unlocked() {
    return Boolean(window.AppState && (AppState.isAdminPasswordVerified || AppState.isAdmin));
  }

  function adminKey() {
    return typeof getStoredAdminPasscode === 'function' ? String(getStoredAdminPasscode() || '').trim() : '';
  }

  async function rpcList(fn, params) {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: { ...SB_HEADERS, 'Content-Type': 'application/json' },
      cache: 'no-store',
      body: JSON.stringify(params || {})
    });
    if (!res.ok) {
      const data = await res.json().catch(() => null);
      const error = new Error(`HTTP ${res.status}`);
      error.status = res.status;
      error.code = data && data.code;
      throw error;
    }
    const data = await res.json().catch(() => null);
    return Array.isArray(data) ? data : [];
  }

  // 队列对应的表 / RPC 还没建时，不应当成读取失败反复报警
  function isMissingQueue(err) {
    if (!err) return false;
    if (Number(err.status) === 404) return true;
    return err.code === 'PGRST202' || err.code === 'PGRST205';
  }

  async function fetchCounts() {
    const key = adminKey();
    if (!key) { state.keyMissing = true; return; }
    state.keyMissing = false;
    state.errors = 0;
    let proofHeaders = {};
    try { if (typeof getAdminRequestHeaders === 'function') proofHeaders = getAdminRequestHeaders(); } catch (e) { proofHeaders = {}; }
    const jobs = [
      { key: 'feedback', run: () => rpcList('admin_get_feedbacks', { p_admin_key: key }).then(list => {
        state.counts.feedback = list.filter(it => String((it && it.status) || 'new') !== 'resolved').length;
      }) },
      { key: 'checkin', run: () => rpcList('admin_get_pending_checkin_spots', { p_admin_key: key }).then(list => {
        state.counts.checkin = list.length;
      }) },
      { key: 'media', run: () => rpcList('admin_get_pending_media_submissions', { p_passcode: key }).then(list => {
        state.counts.media = list.length;
      }) },
      { key: 'endorsement', run: () => rpcList('admin_get_pending_endorsement_submissions', { p_passcode: key }).then(list => {
        state.counts.endorsement = list.length;
      }) },
      { key: 'proof', run: () => fetch('/api/admin?status=pending&limit=50', { headers: proofHeaders })
        .then(res => res.ok ? res.json() : null).then(data => {
        const rows = data && Array.isArray(data.data) ? data.data : [];
        state.counts.proof = rows.length;
      }) }
    ];
    const results = await Promise.allSettled(jobs.map(job => job.run()));
    results.forEach((result, index) => {
      if (result.status !== 'rejected') return;
      if (jobs[index].key === 'media' && isMissingQueue(result.reason)) return;
      state.errors += 1;
    });
  }

  function total() {
    const c = state.counts;
    return c.feedback + c.checkin + c.media + c.endorsement + c.proof;
  }

  function renderBadge() {
    const badge = document.getElementById('admin-pending-badge');
    const btn = document.getElementById('admin-console-entry');
    if (!badge || !btn) return;
    const n = total();
    const show = unlocked() && n > 0;
    badge.classList.toggle('hidden', !show);
    badge.textContent = n > 99 ? '99+' : String(n);
    btn.classList.toggle('has-admin-pending', show);
    btn.title = show
      ? `独立管理台 · 有 ${n} 条待审核`
      : '独立管理台：演出 / 物料 / 应援词 / 系统备份';
  }

  function chip(kind, label, count, onclick) {
    if (!count) return '';
    const tag = onclick ? 'button' : 'span';
    const attr = onclick ? ` type="button" onclick="${onclick}"` : '';
    return `<${tag}${attr} class="admin-pending-chip${onclick ? ' is-link' : ''}">${label} <b>${count}</b></${tag}>`;
  }

  function renderBanner() {
    const box = document.getElementById('admin-pending-banner');
    if (!box) return;
    if (!unlocked()) { box.classList.add('hidden'); box.innerHTML = ''; return; }
    if (state.keyMissing) {
      box.innerHTML = '<span class="admin-pending-title">⏳ 待审核</span><button type="button" class="admin-pending-chip is-link" onclick="openAdminUnlockModal()">🔑 重新输入口令</button>';
      box.classList.remove('hidden');
      return;
    }
    const c = state.counts;
    const n = total();
    if (!n && !state.errors) { box.classList.add('hidden'); box.innerHTML = ''; return; }
    const parts = [
      chip('feedback', '💬 反馈待处理', c.feedback, "openAdminFeedbackInbox()"),
      chip('checkin', '🍜 同款打卡', c.checkin, "jumpAdminPendingCheckin()"),
      chip('media', '🎬 物料投稿', c.media, "jumpAdminPendingMedia()"),
      chip('endorsement', '💼 商务投稿', c.endorsement, "jumpAdminPendingEndorsement()"),
      chip('proof', '🎟️ 票根复核', c.proof, "jumpAdminPendingProof()")
    ].filter(Boolean).join('');
    box.innerHTML = `<span class="admin-pending-title">⏳ 待审核 ${n} 条</span>${parts}${state.errors ? '<span class="admin-pending-warn">部分队列读取失败</span>' : ''}`;
    box.classList.remove('hidden');
  }

  function renderAll() {
    renderBadge();
    renderBanner();
  }

  async function refresh(options) {
    const opts = options || {};
    if (!unlocked()) { renderAll(); return; }
    if (state.loading) return;
    if (!opts.force && state.loaded && Date.now() - state.at < REFRESH_GAP) { renderAll(); return; }
    state.loading = true;
    try {
      await fetchCounts();
      state.at = Date.now();
      state.loaded = true;
    } catch (e) {
      state.errors += 1;
    } finally {
      state.loading = false;
      renderAll();
    }
  }

  window.refreshAdminPendingSummary = refresh;
  window.getAdminPendingCounts = function () {
    return Object.assign({}, state.counts);
  };

  window.jumpAdminPendingMedia = function () {
    if (typeof setAdminConsoleTab === 'function') setAdminConsoleTab('review');
    setTimeout(() => {
      const el = document.getElementById('admin-media-submissions') || document.getElementById('admin-media-submissions-list');
      if (el && el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      if (typeof loadMediaSubmissions === 'function') loadMediaSubmissions(true);
    }, 60);
  };

  window.jumpAdminPendingCheckin = function () {
    if (typeof openCheckinHelper !== 'function') return;
    openCheckinHelper({ city: '', title: '全站同款打卡' });
    setTimeout(() => {
      try {
        if (typeof checkinState !== 'undefined') checkinState.pendingOpen = true;
        if (typeof renderCheckinSection === 'function') renderCheckinSection();
      } catch (e) { /* ignore */ }
      if (typeof loadCheckinPending === 'function') loadCheckinPending();
      const el = document.querySelector('#checkin-modal .checkin-admin');
      if (el && el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 150);
  };

  window.jumpAdminPendingProof = function () {
    if (typeof setAdminConsoleTab === 'function') setAdminConsoleTab('shows');
    setTimeout(() => {
      const el = document.getElementById('admin-proof-queue');
      if (el && el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      if (typeof loadProofReviewQueue === 'function') loadProofReviewQueue('pending');
    }, 60);
  };

  window.jumpAdminPendingEndorsement = function () {
    if (typeof openBrandModal !== 'function') return;
    openBrandModal('all');
    setTimeout(() => {
      if (typeof loadEndorsementSubmissions === 'function') loadEndorsementSubmissions(true);
      const el = document.getElementById('endorsement-submission-title');
      if (el && el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 150);
  };

  document.addEventListener('DOMContentLoaded', () => {
    renderAll();
    setTimeout(() => refresh({ force: true }), 1200);
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && unlocked()) refresh({});
  });
  // 解锁 / 锁定后刷新
  setInterval(() => { if (unlocked()) refresh({}); }, 10 * 60 * 1000);
})();
