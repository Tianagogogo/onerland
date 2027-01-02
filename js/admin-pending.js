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
    loaded: false,
    authInvalid: false,
    invalidAuthFingerprint: ''
  };

  function unlocked() {
    return Boolean(window.AppState && (AppState.isAdminPasswordVerified || AppState.isAdmin));
  }

  function adminProxyHeaders() {
    const headers = { 'Content-Type': 'application/json' };
    try {
      if (typeof getAdminRequestHeaders === 'function') {
        const authHeaders = getAdminRequestHeaders() || {};
        if (authHeaders.Authorization) headers.Authorization = authHeaders.Authorization;
        if (authHeaders['X-Admin-Token']) headers['X-Admin-Token'] = authHeaders['X-Admin-Token'];
      }
    } catch (e) { /* ignore */ }
    if (!headers.Authorization && !headers['X-Admin-Token'] && window.AppState && AppState.adminToken) {
      headers['X-Admin-Token'] = AppState.adminToken;
    }
    return headers;
  }

  function hasAdminProxyAuth() {
    const headers = adminProxyHeaders();
    return Boolean(headers.Authorization || headers['X-Admin-Token']);
  }

  // 仅用于识别代理返回的 401（管理员会话失效）；403/502 等权限或服务端错误不得清除令牌。
  function proxyAuthFingerprint() {
    const headers = adminProxyHeaders();
    if (!headers.Authorization && !headers['X-Admin-Token']) return '';
    return `${headers.Authorization || ''}|${headers['X-Admin-Token'] || ''}`;
  }

  function isAdminProxyAuthError(err) {
    return Boolean(err && Number(err.status) === 401);
  }

  function clearAllCounts() {
    Object.keys(state.counts).forEach(k => { state.counts[k] = 0; });
  }

  function markProxySessionInvalid(authFingerprint, hadAuthorization) {
    state.authInvalid = true;
    state.invalidAuthFingerprint = authFingerprint || '';
    state.keyMissing = false;
    state.errors = 0;
    state.loaded = false;
    state.at = 0;
    clearAllCounts();
    try {
      if (typeof clearFeedbackAdminKey === 'function') clearFeedbackAdminKey();
      else if (typeof clearStoredAdminPasscode === 'function') clearStoredAdminPasscode();
      else if (typeof setSecurityAdminKey === 'function') setSecurityAdminKey('');
    } catch (e) { /* ignore */ }
    try {
      if (typeof clearAdminToken === 'function') clearAdminToken();
      else if (window.AppState) {
        window.AppState.adminToken = '';
        window.AppState.adminTokenExpiresAt = 0;
        window.AppState.isAdminPasswordVerified = false;
      }
    } catch (e) { /* ignore */ }
    if (hadAuthorization) {
      try { if (typeof saveSession === 'function') saveSession(null); } catch (e) { /* ignore */ }
    }
    try { if (typeof syncAuthState === 'function') syncAuthState(); } catch (e) { /* ignore */ }
  }

  const ADMIN_PENDING_PROXY_TIMEOUT_MS = 30000;

  async function adminPendingProxyFetch(url, options) {
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    let timer = null;
    const timeoutPromise = typeof setTimeout === 'function'
      ? new Promise((_, reject) => {
      timer = setTimeout(() => {
        try { if (controller) controller.abort(); } catch (e) { /* ignore */ }
        const timeoutError = new Error('管理员代理请求超时，请稍后重试');
        timeoutError.status = 0;
        timeoutError.code = 'timeout';
        reject(timeoutError);
      }, ADMIN_PENDING_PROXY_TIMEOUT_MS);
    })
      : new Promise(() => {});
    try {
      const res = await Promise.race([
        fetch(url, Object.assign({}, options || {}, {
          signal: controller ? controller.signal : undefined
        })),
        timeoutPromise
      ]);
      let info = null;
      let parseError = null;
      if (res && typeof res.text === 'function') {
        const rawText = await Promise.race([res.text(), timeoutPromise]);
        if (rawText) {
          try { info = JSON.parse(rawText); } catch (e) { parseError = e; }
        }
      } else if (res && typeof res.json === 'function') {
        try {
          info = await Promise.race([res.json(), timeoutPromise]);
        } catch (e) {
          if (e && e.status === 0 && e.code === 'timeout') throw e;
          const timedOut = Boolean(controller && controller.signal.aborted)
            || Boolean(e && (e.name === 'AbortError' || e.name === 'TimeoutError'));
          if (timedOut) throw e;
          parseError = e;
        }
      }
      return { res, info, parseError };
    } catch (e) {
      if (e && e.status === 0 && e.code === 'timeout') throw e;
      const timedOut = Boolean(controller && controller.signal.aborted)
        || Boolean(e && (e.name === 'AbortError' || e.name === 'TimeoutError'));
      const err = new Error(timedOut ? '管理员代理请求超时，请稍后重试' : '网络请求失败，请检查网络后重试');
      err.status = 0;
      err.code = timedOut ? 'timeout' : 'network';
      throw err;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  function adminPendingParseError() {
    const err = new Error('管理员代理响应解析失败，请稍后重试');
    err.status = 0;
    err.code = 'invalid_response';
    return err;
  }

  async function adminProxyRpc(fn, params) {
    const headers = adminProxyHeaders();
    const clean = { ...(params || {}) };
    delete clean.p_admin_key;
    delete clean.p_passcode;
    const reply = await adminPendingProxyFetch('/api/admin-rpc', {
      method: 'POST',
      headers,
      cache: 'no-store',
      body: JSON.stringify({ rpc: fn, params: clean })
    });
    const res = reply.res;
    if (!res.ok) {
      const data = reply.info && typeof reply.info === 'object' ? reply.info : null;
      const error = new Error(`HTTP ${res.status}`);
      error.status = res.status;
      error.code = data && data.error;
      throw error;
    }
    if (reply.parseError) throw adminPendingParseError();
    const data = reply.info;
    return Array.isArray(data) ? data : (data == null ? [] : data);
  }

  // 队列对应的表 / RPC 还没建时，不应当成读取失败反复报警
  function isMissingQueue(err) {
    if (!err) return false;
    if (Number(err.status) === 404) return true;
    return err.code === 'PGRST202' || err.code === 'PGRST205';
  }

  async function fetchCounts() {
    const hasProxyAuth = hasAdminProxyAuth();
    if (!hasProxyAuth) { state.keyMissing = true; return; }
    state.keyMissing = false;
    state.errors = 0;
    const proxyHeadersSnapshot = adminProxyHeaders();
    const proxyAuthSnapshot = proxyAuthFingerprint();
    const jobs = [
      { key: 'feedback', run: () => adminProxyRpc('admin_get_feedbacks', {}).then(list => {
        const items = Array.isArray(list) ? list : [];
        state.counts.feedback = items.filter(it => String((it && it.status) || 'new') !== 'resolved').length;
      }) },
      { key: 'checkin', run: () => adminProxyRpc('admin_get_pending_checkin_spots', {}).then(list => {
        state.counts.checkin = Array.isArray(list) ? list.length : 0;
      }) },
      { key: 'media', run: () => adminProxyRpc('admin_get_pending_media_submissions', {}).then(list => {
        state.counts.media = Array.isArray(list) ? list.length : 0;
      }) },
      { key: 'endorsement', run: () => adminProxyRpc('admin_get_pending_endorsement_submissions', {}).then(list => {
        state.counts.endorsement = Array.isArray(list) ? list.length : 0;
      }) },
      { key: 'proof', run: () => adminPendingProxyFetch('/api/admin?status=pending&limit=50', { headers: proxyHeadersSnapshot })
        .then(reply => {
          const res = reply.res;
          if (!res.ok) {
            const data = reply.info && typeof reply.info === 'object' ? reply.info : null;
            const error = new Error(`HTTP ${res.status}`);
            error.status = res.status;
            error.code = data && data.error;
            throw error;
          }
          if (reply.parseError) throw adminPendingParseError();
          return reply.info;
        }).then(data => {
          const rows = data && Array.isArray(data.data) ? data.data : [];
          state.counts.proof = rows.length;
        }) }
    ];
    const results = await Promise.allSettled(jobs.map(job => job.run()));
    let proxyAuthFailed = false;
    results.forEach((result, index) => {
      if (result.status !== 'rejected') return;
      const err = result.reason;
      if (isAdminProxyAuthError(err)) {
        proxyAuthFailed = true;
        return;
      }
      if (jobs[index].key === 'media' && isMissingQueue(err)) return;
      state.errors += 1;
    });
    if (proxyAuthFailed) {
      markProxySessionInvalid(proxyAuthSnapshot, Boolean(proxyHeadersSnapshot.Authorization));
    }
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
    const show = !state.authInvalid && unlocked() && n > 0;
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
    if (state.authInvalid) {
      box.innerHTML = '<span class="admin-pending-title">⚠️ 管理员登录态已失效</span><button type="button" class="admin-pending-chip is-link" onclick="openAdminUnlockModal()">🔑 重新解锁</button>';
      box.classList.remove('hidden');
      return;
    }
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
    if (state.authInvalid) {
      const currentFingerprint = proxyAuthFingerprint();
      const hasNewCredentials = Boolean(currentFingerprint && currentFingerprint !== state.invalidAuthFingerprint);
      if (!opts.force || !hasNewCredentials) { renderAll(); return; }
      state.authInvalid = false;
      state.invalidAuthFingerprint = '';
    }
    if (!unlocked()) { renderAll(); return; }
    if (state.loading) return;
    if (!opts.force && state.loaded && Date.now() - state.at < REFRESH_GAP) { renderAll(); return; }
    state.loading = true;
    try {
      await fetchCounts();
      if (state.authInvalid) {
        state.at = 0;
        state.loaded = false;
      } else {
        state.at = Date.now();
        state.loaded = true;
      }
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
