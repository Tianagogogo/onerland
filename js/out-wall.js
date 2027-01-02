/* ================= 出物 / 举报墙 / 交易风险提醒（2026-12-30） =================
   - 出物：演出卡工具区新增入口；先审后发；只展示图 / 名称 / 成色 / 价格 / 闲鱼链接
   - 举报墙：只挂站内账号 + 三项证据；账号打码；被挂者可申诉
   - 交易前风险提醒：联系对方 / 跳转闲鱼前统一弹出
   - 管理员试用隔离：与换票拼房共用 show_demand_settings.trial_open 和 _show_demand_gate */
(function () {
  'use strict';

  const OW_RISK_RE = /(黄牛|代拍|代抢|加价|加价转让|求购黄牛|代抢收费|转让票|内部票|刷单|兼职|出票|收票|求购票|假货|高仿|仿品|二维码|引流|刷屏|https?:\/\/|www\.|1[3-9][0-9]{9}|微信号|加微信|加v|vx|wechat|手机号|电话联系|私下转账|定金)/i;
  const OW_OUT_CFG_KEY = 'onerland_out_wall_cfg_v1';
  const OW_COLLECTION_MAP_KEY = 'onerland_out_collection_map_v1';
  let owConfig = { trial_open: false, loaded: false };
  let owActivePanel = null;
  let owOutCtx = null;
  let owWallMode = 'list';
  let owAdminState = { outTab: 'pending', wallTab: 'pending', out: null, wall: null, appeals: null, loading: false, error: '' };

  function owEsc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  }
  function owAttr(v) { return owEsc(v).replace(/\r?\n/g, ' '); }
  function owToast(msg, isErr) {
    if (typeof showToast === 'function') { try { showToast(msg, isErr ? 'error' : undefined); return; } catch (e) { /* ignore */ } }
    if (isErr) console.warn(msg);
  }
  function owDeviceId() {
    try { return typeof getDeviceId === 'function' ? String(getDeviceId() || '') : ''; } catch (e) { return ''; }
  }
  function owAdminAllowed() {
    try {
      if (typeof homeV5AdminAllowed === 'function') return Boolean(homeV5AdminAllowed());
      if (typeof AppState !== 'undefined' && AppState) return Boolean(AppState.isAdmin || AppState.isAdminPasswordVerified || AppState.adminToken);
    } catch (e) { /* ignore */ }
    return false;
  }
  function owEntryAllowed() { return owAdminAllowed() || Boolean(owConfig.trial_open); }
  function owAdminKeyFromMemory() {
    try {
      if (typeof getFeedbackAdminKeyFromMemory === 'function') return String(getFeedbackAdminKeyFromMemory() || '').trim();
      if (typeof getStoredAdminPasscode === 'function') return String(getStoredAdminPasscode() || '').trim();
      if (typeof getSecurityAdminKey === 'function') return String(getSecurityAdminKey() || '').trim();
    } catch (e) { /* ignore */ }
    return '';
  }
  function owAskAdminKey(msg) {
    let typed = '';
    try { typed = window.prompt(msg || '请输入管理员密码：') || ''; } catch (e) { typed = ''; }
    const k = String(typed || '').trim();
    if (k) {
      try { if (typeof rememberFeedbackAdminKey === 'function') rememberFeedbackAdminKey(k); else if (typeof setSecurityAdminKey === 'function') setSecurityAdminKey(k); } catch (e) { /* ignore */ }
    }
    return k;
  }
  function owFriendlyError(e) {
    const raw = String((e && e.message) || e || '');
    const msg = raw.replace(/^操作失败：\s*/, '');
    if (/Could not find the function|PGRST202|schema cache|404/i.test(msg)) return '出物/举报墙后台尚未初始化，请先执行 SQL 补丁';
    if (/管理员试用中|暂未对访客开放/i.test(msg)) return '该功能正在管理员试用中，暂未对访客开放';
    if (/管理员|unauthorized|invalid admin|28000/i.test(msg)) return '管理员口令校验失败，请重新解锁';
    if (/不提供代抢|代抢/.test(msg)) return '本站不提供代抢 / 代拍，只能用自己的票互换；找票请走官方回流票或候补';
    if (/闲鱼链接/.test(msg)) return msg;
    if (/证据|失联/.test(msg)) return msg;
    if (/限制/.test(msg)) return msg;
    return msg || '操作失败，请稍后重试';
  }

  async function owRpcRaw(fnName, params) {
    if (typeof SUPABASE_URL === 'undefined' || !SUPABASE_URL) throw new Error('服务暂时不可用');
    const headers = typeof SB_HEADERS !== 'undefined' ? { ...SB_HEADERS, 'Content-Type': 'application/json' } : undefined;
    const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fnName}`, {
      method: 'POST',
      headers,
      body: JSON.stringify(params || {})
    });
    if (!res.ok) {
      let raw = '';
      try { raw = await res.text(); } catch (e) { raw = ''; }
      let info = null;
      try { info = raw ? JSON.parse(raw) : null; } catch (e) { info = null; }
      const parts = [];
      if (info && (info.message || info.error)) parts.push(String(info.message || info.error).trim());
      if (info && info.code) parts.push(`code: ${String(info.code).trim()}`);
      throw new Error(parts.length ? parts.join(' | ') : (raw ? raw.slice(0, 240) : `HTTP ${res.status}`));
    }
    return res.json().catch(() => null);
  }

  async function owCall(fnName, params) {
    const body = { ...(params || {}) };
    if (!owConfig.trial_open && owAdminAllowed()) {
      let key = owAdminKeyFromMemory();
      if (!key) key = owAskAdminKey('出物 / 举报墙管理员试用中，请输入管理员密码：');
      if (key) body.p_admin_key = key;
    }
    return owRpcRaw(fnName, body);
  }

  const OW_ADMIN_PROXY_TIMEOUT_MS = 30000;
  async function owAdminProxyFetch(url, options) {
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
      }, OW_ADMIN_PROXY_TIMEOUT_MS);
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

  async function owAdminProxyRpc(fnName, params) {
    const headers = { 'Content-Type': 'application/json' };
    try {
      if (typeof getAdminRequestHeaders === 'function') {
        const authHeaders = getAdminRequestHeaders() || {};
        if (authHeaders.Authorization) headers.Authorization = authHeaders.Authorization;
        if (authHeaders['X-Admin-Token']) headers['X-Admin-Token'] = authHeaders['X-Admin-Token'];
      }
    } catch (e) { /* ignore */ }
    if (!headers.Authorization && !headers['X-Admin-Token'] && typeof AppState !== 'undefined' && AppState && AppState.adminToken) {
      headers['X-Admin-Token'] = AppState.adminToken;
    }
    if (!headers.Authorization && !headers['X-Admin-Token']) {
      const missing = new Error('管理员登录态缺失，请先解锁管理员密码');
      missing.status = 401;
      missing.code = 'unauthorized';
      throw missing;
    }
    const clean = { ...(params || {}) };
    delete clean.p_admin_key;
    delete clean.p_passcode;
    const reply = await owAdminProxyFetch('/api/admin-rpc', {
      method: 'POST',
      headers,
      cache: 'no-store',
      body: JSON.stringify({ rpc: fnName, params: clean })
    });
    const res = reply.res;
    if (!res.ok) {
      const info = reply.info && typeof reply.info === 'object' ? reply.info : null;
      const err = new Error(info && info.error ? String(info.error) : `HTTP ${res.status}`);
      err.status = res.status;
      err.code = info && info.error;
      throw err;
    }
    if (reply.parseError) {
      const parseErr = new Error('管理员代理响应解析失败，请稍后重试');
      parseErr.status = 0;
      parseErr.code = 'invalid_response';
      throw parseErr;
    }
    return reply.info == null ? null : reply.info;
  }

  async function owAdminRpc(fnName, params) {
    if (typeof feedbackAdminRpc === 'function') return feedbackAdminRpc(fnName, params || {});
    return owAdminProxyRpc(fnName, params || {});
  }

  async function owLoadConfig() {
    try {
      const data = await owRpcRaw('get_show_demand_config', {});
      owConfig = { trial_open: Boolean(data && data.trial_open), loaded: true };
    } catch (e) {
      owConfig = { trial_open: false, loaded: true };
    }
    try { sessionStorage.setItem(OW_OUT_CFG_KEY, owConfig.trial_open ? '1' : '0'); } catch (e) { /* ignore */ }
    if (!owAdminAllowed() && owConfig.trial_open) {
      // 管理员把试用开关开放给访客后，无需重新发版即可出现出物 / 举报墙入口
      try {
        if (typeof renderTourCards === 'function') renderTourCards();
        if (typeof window.renderShowsV2TourCards === 'function' && typeof window.isShowsV2TrialEnabled === 'function' && window.isShowsV2TrialEnabled()) {
          window.renderShowsV2TourCards();
        }
      } catch (e) { /* ignore */ }
    }
    return owConfig;
  }

  function owShowWindow(info) {
    const date = String((info && info.date) || '').slice(0, 10);
    const m = date.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return null;
    const dayStart = new Date(`${date}T00:00:00+08:00`);
    if (isNaN(dayStart.getTime())) return null;
    const tm = String((info && info.time) || '').trim().match(/(\d{1,2}):(\d{2})/);
    const start = tm ? new Date(dayStart.getTime() + (Number(tm[1]) * 60 + Number(tm[2])) * 60000) : new Date(dayStart.getTime() + 24 * 3600 * 1000 - 1000);
    return { start };
  }
  function owCanUseShow(info) {
    if (!info || !info.id) return false;
    if (info.canceled || info.isArchive) return false;
    const w = owShowWindow(info);
    return Boolean(w && w.start.getTime() > Date.now());
  }

  function owIcon(kind) {
    if (kind === 'box') return '<svg class="sp-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 8 12 3 3 8l9 5 9-5Z"/><path d="M3 8v8l9 5 9-5V8"/><path d="M12 13v8"/></svg>';
    if (kind === 'shield') return '<svg class="sp-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3 5 6v6c0 4 3 7 7 9 4-2 7-5 7-9V6l-7-3Z"/><path d="M9 12l2 2 4-4"/></svg>';
    return '';
  }

  function owSkeleton(kind, n) {
    let html = '';
    for (let i = 0; i < (n || 3); i++) {
      if (kind === 'out') {
        html += `<div class="sd-card ow-item-card ow-skel-card"><div class="ow-item-media ow-skel-media"></div><div class="ow-item-body"><div class="ow-skel-line is-sm"></div><div class="ow-skel-line is-lg"></div><div class="ow-skel-line is-md"></div><div class="ow-skel-line is-price"></div></div></div>`;
      } else if (kind === 'wall') {
        html += `<div class="ow-wall-card ow-skel-card"><div class="ow-skel-line is-sm"></div><div class="ow-skel-line is-lg"></div><div class="ow-skel-line is-md"></div><div class="ow-skel-line is-sm"></div></div>`;
      } else {
        html += `<div class="sd-admin-card ow-skel-card"><div class="ow-skel-line is-sm"></div><div class="ow-skel-line is-md"></div><div class="ow-skel-line is-lg"></div><div class="ow-skel-line is-sm"></div></div>`;
      }
    }
    return html;
  }
  function owEmptyHtml(kind, text, actionHtml) {
    return `<div class="sd-empty sd-empty-state ow-empty"><span class="sd-empty-ic">${owIcon(kind === 'wall' ? 'shield' : 'box')}</span><span class="sd-empty-text">${owEsc(text)}</span>${actionHtml || ''}</div>`;
  }
  function owErrorHtml(text, retryAttr) {
    return `<div class="sd-empty is-error sd-empty-state ow-empty"><span class="sd-empty-ic">${owIcon('box')}</span><span class="sd-empty-text">${owEsc(text)}</span><button type="button" class="sd-btn sd-btn--ghost" ${retryAttr}>重试</button></div>`;
  }

  function owReadInfo(panel) {
    const d = panel.dataset || {};
    return {
      id: String(d.outShowId || ''),
      title: String(d.outShowTitle || ''),
      date: String(d.outShowDate || ''),
      time: String(d.outShowTime || ''),
      city: String(d.outCity || ''),
      venue: String(d.outVenue || '')
    };
  }
  function owInfoAttrs(info) {
    return [
      `data-out-show-id="${owAttr(info.id)}"`,
      `data-out-show-title="${owAttr(info.title)}"`,
      `data-out-show-date="${owAttr(info.date)}"`,
      `data-out-show-time="${owAttr(info.time)}"`,
      `data-out-city="${owAttr(info.city)}"`,
      `data-out-venue="${owAttr(info.venue)}"`
    ].join(' ');
  }

  window.outWallEntryAllowed = owEntryAllowed;
  window.outWallToolsHtml = function (info, prefix) {
    if (!owEntryAllowed() || !owCanUseShow(info)) return '';
    const p = String(prefix || '');
    return `<button type="button" class="sp-tool-btn" data-footer-tab="out" data-tour-toggle="${p}-out">${owIcon('box')}出物</button>`;
  };
  window.outWallPanelsHtml = function (info, prefix) {
    if (!owEntryAllowed() || !owCanUseShow(info)) return '';
    const p = String(prefix || '');
    return `<div id="${p}-out" data-drawer-inner data-footer-panel="out" data-out-panel ${owInfoAttrs(info)} class="hidden p-0 bg-transparent"></div>`;
  };

  function owState(panel) {
    if (!panel._owState) panel._owState = { tab: 'on', items: [], myItem: null, loading: false, error: '', seq: 0, loaded: false };
    return panel._owState;
  }
  function owPanelShell() {
    return `<div class="sd-panel ow-panel">
      <div class="sd-head">
        <div class="sd-head-copy">
          <div class="sd-title">周边出物</div>
          <div class="sd-sub">先审后发 · 点开去闲鱼沟通</div>
        </div>
        <div class="sd-head-actions">
          <button type="button" class="sd-head-wall-btn" data-wall-entry data-ow-wall-open>${owIcon('shield')}举报墙</button>
          <button type="button" class="sd-publish-btn" data-ow-action="publish">发布出物</button>
        </div>
      </div>
      <div class="sd-trial-tag${owConfig.trial_open ? ' hidden' : ''}" data-ow-trial-tag>管理员试用中 · 仅管理员可见与可用</div>
      <div class="ow-risk-tip">发布前需审核；跳转闲鱼前会先确认交易风险。</div>
      <div class="sd-seg nav-segment" role="tablist" aria-label="出物状态筛选">
        <button type="button" class="sd-seg-btn is-active" data-ow-tab="on">在售</button>
        <button type="button" class="sd-seg-btn" data-ow-tab="sold">已售</button>
        <button type="button" class="sd-seg-btn" data-ow-tab="all">全部</button>
      </div>
      <div class="sd-my" data-ow-my></div>
      <div class="sd-list" data-ow-list><div class="sd-empty">加载中…</div></div>
    </div>`;
  }

  function owOutSummary(my) {
    if (!my) return '';
    const status = my.status === 'pending' ? '待审核' : my.status === 'approved' ? '已通过' : my.status === 'sold' ? '已售出' : my.status === 'rejected' ? '已驳回' : my.status === 'hidden' ? '被举报待复核' : my.status;
    return `<div class="sd-my-card is-${owEsc(my.status || 'pending')}">
      <div class="sd-my-top"><span class="sd-badge">${owEsc(my.condition || '出物')}</span><span class="sd-status">${owEsc(status)}</span><button type="button" class="sd-mini-btn" data-ow-action="publish">编辑</button></div>
      <div class="sd-my-fields"><div class="sd-card-line">${owEsc(my.name || '')}</div><div class="sd-card-line">¥${owEsc(my.price == null ? '' : my.price)}${my.member ? ` · ${owEsc(my.member)}` : ''}</div></div>
      ${my.status === 'pending' ? '<div class="sd-tip">提交后管理员审核通过才会公开展示</div>' : ''}
      ${my.status === 'rejected' ? '<div class="sd-tip is-warn">已被驳回，可修改后重新提交</div>' : ''}
      ${my.status === 'approved' ? `<div class="sd-contact-actions"><button type="button" class="sd-btn sd-btn--ghost" data-ow-action="sold" data-item-id="${owEsc(my.id)}">标记已售出</button></div>` : ''}
    </div>`;
  }

  function owOutCards(panel, st) {
    if (st.error) return owErrorHtml(st.error, 'data-ow-action="retry"');
    if (st.loading && !st.items.length) return owSkeleton('out', 3);
    if (!st.items.length) {
      return st.tab === 'sold'
        ? owEmptyHtml('out', '还没有已售出的周边', '<button type="button" class="sd-btn sd-btn--ghost" data-ow-tab="on">看在售</button>')
        : owEmptyHtml('out', '本场还没有公开的周边出物', '<button type="button" class="sd-btn sd-btn--primary" data-ow-action="publish">发布第一件出物</button>');
    }
    return st.items.map(it => {
      const sold = it.status === 'sold';
      return `<div class="sd-card ow-item-card" data-ow-item-id="${owEsc(it.id)}">
        <div class="ow-item-media">${it.image_url ? `<img src="${owEsc(it.image_url)}" alt="${owEsc(it.name)}" loading="lazy">` : '<div class="ow-item-placeholder">实物图待补</div>'}</div>
        <div class="ow-item-body">
          <div class="sd-card-top"><span class="sd-badge">${sold ? '已售出' : '已审通过'}</span><span class="sd-card-time">${owEsc((it.created_at || '').slice(0, 10))}</span></div>
          <div class="ow-item-name">${owEsc(it.name)}</div>
          <div class="ow-item-meta"><span>${owEsc(it.condition || '成色未填')}</span>${it.member ? `<span>${owEsc(it.member)}</span>` : ''}</div>
          <div class="ow-item-price">¥${owEsc(it.price == null ? '' : it.price)}</div>
          ${it.note ? `<div class="sd-note">${owEsc(it.note)}</div>` : ''}
          <div class="sd-card-actions">
            ${sold ? '<button type="button" class="sd-btn sd-btn--ghost" disabled>已售出</button>' : `<button type="button" class="sd-btn sd-btn--primary" data-ow-action="xianyu" data-url="${owEsc(it.xianyu_url || '')}">去闲鱼沟通 ↗</button>`}
            <button type="button" class="sd-report-link" data-ow-action="report" data-item-id="${owEsc(it.id)}">举报</button>
          </div>
        </div>
      </div>`;
    }).join('');
  }

  function owRenderPanel(panel) {
    const st = owState(panel);
    if (!panel.querySelector('.ow-panel')) return;
    panel.querySelectorAll('[data-ow-tab]').forEach(btn => {
      const on = btn.getAttribute('data-ow-tab') === st.tab;
      btn.classList.toggle('is-active', on);
      btn.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    const pub = panel.querySelector('[data-ow-action="publish"]');
    if (pub) pub.textContent = st.myItem ? '编辑我的出物' : '发布出物';
    const tag = panel.querySelector('[data-ow-trial-tag]');
    if (tag) tag.classList.toggle('hidden', Boolean(owConfig.trial_open));
    const myBox = panel.querySelector('[data-ow-my]');
    if (myBox) myBox.innerHTML = owOutSummary(st.myItem);
    const list = panel.querySelector('[data-ow-list]');
    if (list) list.innerHTML = owOutCards(panel, st);
  }

  async function owLoadPanel(panel) {
    const info = owReadInfo(panel);
    const st = owState(panel);
    const seq = ++st.seq;
    if (!st.loaded) { st.loading = true; owRenderPanel(panel); }
    try {
      const data = await owCall('list_out_items', {
        p_show_id: info.id || '',
        p_tab: st.tab,
        p_device_id: owDeviceId()
      });
      if (seq !== st.seq) return;
      st.items = Array.isArray(data && data.items) ? data.items : [];
      st.myItem = data && data.my_item ? data.my_item : null;
      st.error = '';
      if (data && typeof data.trial_open === 'boolean') owConfig.trial_open = data.trial_open;
      st.loaded = true;
      st.loading = false;
      owRenderPanel(panel);
    } catch (e) {
      if (seq !== st.seq) return;
      st.error = owFriendlyError(e);
      st.loading = false;
      st.loaded = true;
      owRenderPanel(panel);
    }
  }

  window.outWallMount = function (panel) {
    if (!panel || !panel.dataset || panel.dataset.outPanel === undefined) return;
    if (panel.dataset.owBuilt !== '1') {
      panel.innerHTML = owPanelShell();
      panel.dataset.owBuilt = '1';
    }
    owActivePanel = panel;
    owLoadPanel(panel);
  };
  window.outWallUnmount = function () {
    owActivePanel = null;
  };

  // ---------- 出物发布 / 编辑 ----------
  function owEnsureOverlay(id) {
    let el = document.getElementById(id);
    if (el) return el;
    el = document.createElement('div');
    el.id = id;
    el.className = 'sd-overlay hidden';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    document.body.appendChild(el);
    el.addEventListener('click', ev => {
      if (ev.target === el || (ev.target.closest && ev.target.closest('[data-ow-close]'))) {
        const form = el.querySelector('form');
        if (form && form.dataset.submitting === '1') return;
        el.classList.add('hidden');
        el.innerHTML = '';
      }
    });
    return el;
  }
  function owOpenOverlay(el, html) {
    el.innerHTML = `<div class="sd-sheet">${html}</div>`;
    el.classList.remove('hidden');
  }
  function owCloseOverlays() {
    ['ow-out-modal', 'ow-report-modal', 'ow-wall-modal', 'ow-wall-form-modal', 'ow-appeal-modal', 'ow-risk-modal'].forEach(id => {
      const el = document.getElementById(id);
      if (el) { el.classList.add('hidden'); el.innerHTML = ''; }
    });
    owOutCtx = null;
  }

  function owCompressImage(file, maxSide) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('图片读取失败'));
      reader.onload = () => {
        const im = new Image();
        im.onload = () => {
          try {
            const max = maxSide || 1200;
            const scale = Math.min(1, max / Math.max(im.width || 1, im.height || 1));
            const w = Math.max(1, Math.round((im.width || 1) * scale));
            const h = Math.max(1, Math.round((im.height || 1) * scale));
            const c = document.createElement('canvas');
            c.width = w; c.height = h;
            const x = c.getContext('2d');
            x.drawImage(im, 0, 0, w, h);
            resolve(c.toDataURL('image/jpeg', 0.8));
          } catch (e) { reject(e); }
        };
        im.onerror = () => reject(new Error('图片加载失败'));
        im.src = String(reader.result || '');
      };
      reader.readAsDataURL(file);
    });
  }
  async function owUploadDataUrl(dataUrl, folder) {
    if (!/^data:image\//i.test(String(dataUrl || ''))) return dataUrl;
    const blob = await (await fetch(dataUrl)).blob();
    const mime = blob.type || 'image/jpeg';
    const ext = (mime.split('/')[1] || 'jpg').replace('jpeg', 'jpg');
    const path = `${String(folder || 'out').replace(/[^a-z0-9_-]/gi, '')}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
    const res = await fetch(`${SUPABASE_URL}/storage/v1/object/feedback-shots/${path}`, {
      method: 'POST',
      headers: Object.assign(
        typeof OnerSupabaseConfig !== 'undefined' ? OnerSupabaseConfig.getHeaders() : {},
        { 'Content-Type': mime, 'x-upsert': 'false', 'cache-control': '31536000' }
      ),
      body: blob
    });
    if (!res.ok) throw new Error('图片上传失败，请稍后重试');
    return `${SUPABASE_URL}/storage/v1/object/public/feedback-shots/${path}`;
  }
  async function owUploadCompressed(dataUrl, folder) {
    if (!dataUrl) return '';
    if (/^https?:\/\//i.test(dataUrl)) return dataUrl;
    return owUploadDataUrl(dataUrl, folder || 'out-items');
  }

  function owOpenOutForm(panel, prefill) {
    const info = panel && panel.dataset ? owReadInfo(panel) : { id: '', title: '卡包出物', date: '', time: '', city: '', venue: '' };
    const st = panel ? owState(panel) : null;
    const my = st && st.myItem ? st.myItem : null;
    const f = my || {};
    const pf = prefill || {};
    const member = pf.member || f.member || '';
    const image = pf.image || f.image_url || '';
    const name = pf.name || f.name || '';
    const price = pf.sellPrice != null ? pf.sellPrice : (f.price != null ? f.price : '');
    const condition = pf.condition || f.condition || '全新';
    const note = f.note || '';
    const xianyu = f.xianyu_url || '';
    const html = `<form class="sd-form ow-form" id="ow-out-form" novalidate>
      <div class="sd-sheet-head">
        <div><div class="sd-sheet-title">${my ? '编辑' : '发布'}出物</div><div class="sd-sheet-sub">${owEsc(info.title || '周边出物')} · 先审后发</div></div>
        <button type="button" class="sd-sheet-close" data-ow-close aria-label="关闭">✕</button>
      </div>
      <div class="sd-form-body">
        <div class="ow-prefill-card">
          <div class="ow-prefill-img" data-ow-img-preview>${image ? `<img src="${owEsc(image)}" alt="出物图">` : '<span>选择实物图</span>'}</div>
          <div class="ow-prefill-copy">
            <b>${owEsc(name || '从卡包选卡自动带入')}</b>
            <span>${owEsc(member ? `成员：${member}` : '名称 / 成员可手动补充')}</span>
            <label class="ow-upload-btn">选择图片<input type="file" accept="image/*" data-ow-image-file hidden /></label>
          </div>
        </div>
        <input type="hidden" name="image_url" value="${owAttr(image)}" />
        <label class="sd-field"><span>名称（必填）</span><input name="name" maxlength="60" required value="${owAttr(name)}" placeholder="例如：ONER 巡演 青岛场 小卡" /></label>
        <div class="sd-form-row">
          <label class="sd-field"><span>成员 / 款式（选填）</span><input name="member" maxlength="20" value="${owAttr(member)}" placeholder="例如：灵超 / 团款" /></label>
          <label class="sd-field"><span>成色（必填）</span><input name="condition" maxlength="20" required value="${owAttr(condition)}" placeholder="全新 / 九成新" /></label>
        </div>
        <div class="sd-form-row">
          <label class="sd-field"><span>价格（元，必填）</span><input name="price" type="number" min="0" max="99999" step="0.01" inputmode="decimal" required value="${owAttr(price)}" placeholder="例如 35" /></label>
          <label class="sd-field"><span>闲鱼商品链接（必填）</span><input name="xianyu_url" maxlength="300" required value="${owAttr(xianyu)}" placeholder="https://… 闲鱼商品页" /></label>
        </div>
        <label class="sd-field"><span>备注（选填，最多 100 字）</span><textarea name="note" maxlength="100" rows="2" placeholder="只写交易方式，不要写微信 / 手机号 / 私下转账">${owEsc(note)}</textarea></label>
        <div class="sd-publish-notice">
          <div><strong>审核红线：</strong>假货 / 高仿、诈骗链接、站外私下转账、微信手机号、二维码引流、重复刷屏、与本场无关。</div>
          <div><strong>交易原则：</strong>只放闲鱼担保链接；不要写微信或手机号，写了审核会退回。</div>
        </div>
        <div class="sd-form-error hidden" data-ow-form-error></div>
      </div>
      <div class="sd-sheet-foot">
        <button type="button" class="sd-btn sd-btn--ghost" data-ow-close>取消</button>
        <button type="submit" class="sd-btn sd-btn--primary">提交审核</button>
      </div>
    </form>`;
    owOutCtx = { panel, info, my, collectionItemId: pf.collectionItemId || '' };
    const overlay = owEnsureOverlay('ow-out-modal');
    owOpenOverlay(overlay, html);
    const form = overlay.querySelector('form');
    const fileInput = form.querySelector('[data-ow-image-file]');
    fileInput.addEventListener('change', async ev => {
      const file = ev.target.files && ev.target.files[0];
      if (!file) return;
      try {
        const dataUrl = await owCompressImage(file, 1200);
        form.querySelector('input[name="image_url"]').value = dataUrl;
        const prev = form.querySelector('[data-ow-img-preview]');
        if (prev) prev.innerHTML = `<img src="${dataUrl}" alt="出物图">`;
      } catch (e) { owToast('图片处理失败，请换一张试试', true); }
    });
    form.addEventListener('submit', owSubmitOutForm);
  }

  async function owSubmitOutForm(ev) {
    ev.preventDefault();
    const form = ev.currentTarget;
    if (form.dataset.submitting === '1' || !owOutCtx) return;
    const ctx = owOutCtx;
    const fd = new FormData(form);
    const name = String(fd.get('name') || '').trim();
    const member = String(fd.get('member') || '').trim();
    const condition = String(fd.get('condition') || '').trim();
    const priceRaw = String(fd.get('price') || '').trim();
    const price = Number(priceRaw);
    const xianyuUrl = String(fd.get('xianyu_url') || '').trim();
    const note = String(fd.get('note') || '').trim();
    const imageRaw = String(fd.get('image_url') || '').trim();
    const errBox = form.querySelector('[data-ow-form-error]');
    const showErr = msg => { if (errBox) { errBox.textContent = msg; errBox.classList.toggle('hidden', !msg); } };
    if (!name) { showErr('请填写周边名称'); return; }
    if (!condition) { showErr('请填写成色'); return; }
    if (priceRaw === '' || !Number.isFinite(price) || price < 0) { showErr('请填写正确的价格'); return; }
    if (!/^https:\/\//i.test(xianyuUrl) || !/^https:\/\/([a-z0-9-]+\.)*(goofish\.com|taobao\.com|tb\.cn)(\/|$)/i.test(xianyuUrl)) {
      showErr('请填写闲鱼商品链接（仅支持 goofish.com / taobao.com / tb.cn）'); return;
    }
    if (!imageRaw) { showErr('请上传一张周边实物图'); return; }
    if (OW_RISK_RE.test(`${note} ${name} ${member}`)) { showErr('内容包含违规词、联系方式、假货话术或站外引流，审核会退回，请修改后再提交'); return; }
    const info = ctx.info || {};
    const w = owShowWindow(info);
    if (info.id && (!w || w.start.getTime() <= Date.now())) { showErr('演出已开始或缺少有效场次，不能再发布出物'); return; }
    const submitBtn = form.querySelector('button[type="submit"]');
    const oldText = submitBtn ? submitBtn.textContent : '';
    form.dataset.submitting = '1';
    if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = '提交中…'; }
    showErr('');
    try {
      const imageUrl = await owUploadCompressed(imageRaw, 'out-items');
      const res = await owCall('submit_out_item', {
        p_item_id: ctx.my && ctx.my.id ? ctx.my.id : null,
        p_show_id: info.id || '',
        p_show_title: info.title || '',
        p_show_date: info.date || '',
        p_show_time: info.time || '',
        p_city: info.city || '',
        p_venue: info.venue || '',
        p_name: name,
        p_member: member,
        p_condition: condition,
        p_price: price,
        p_image_url: imageUrl,
        p_xianyu_url: xianyuUrl,
        p_note: note,
        p_device_id: owDeviceId()
      });
      const itemId = res && res.id ? String(res.id) : '';
      if (itemId && ctx.collectionItemId) {
        try {
          const map = JSON.parse(localStorage.getItem(OW_COLLECTION_MAP_KEY) || '{}') || {};
          map[itemId] = String(ctx.collectionItemId);
          localStorage.setItem(OW_COLLECTION_MAP_KEY, JSON.stringify(map));
        } catch (e) { /* ignore */ }
      }
      const overlay = document.getElementById('ow-out-modal');
      if (overlay) { overlay.classList.add('hidden'); overlay.innerHTML = ''; }
      owToast('已提交审核，管理员通过后才会公开展示');
      if (ctx.panel && ctx.panel.isConnected) { owState(ctx.panel).loaded = false; owLoadPanel(ctx.panel); }
    } catch (e) {
      showErr(owFriendlyError(e));
      if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = oldText || '提交审核'; }
      form.dataset.submitting = '0';
    } finally {
      if (form) form.dataset.submitting = '0';
      if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = oldText || '提交审核'; }
    }
  }

  window.openOutFromCollection = function (item) {
    if (!item) return;
    if (!owEntryAllowed()) { owToast('出物功能正在管理员试用中，暂未对访客开放', true); return; }
    const fakePanel = { dataset: { outShowId: '', outShowTitle: '卡包出物', outShowDate: '', outShowTime: '', outCity: '', outVenue: '' } };
    // 卡包出物不绑定具体演出场次，管理员审核后进入公共出物列表
    owOpenOutForm(fakePanel, {
      collectionItemId: String(item.id || ''),
      name: String(item.name || ''),
      member: String(item.member || ''),
      image: String(item.image || ''),
      sellPrice: item.sellPrice || '',
      condition: '全新'
    });
  };

  // ---------- 交易风险提醒 ----------
  window.openTradeRiskModal = function (opts) {
    const o = opts || {};
    const overlay = owEnsureOverlay('ow-risk-modal');
    const kind = o.kind === 'xianyu' ? '跳转闲鱼' : '联系对方';
    const html = `<div class="ow-risk-modal-inner" role="dialog" aria-label="交易风险提醒">
      <div class="ow-risk-head"><h3>交易前先看一眼</h3><p>${kind}前，请确认这四件事。</p></div>
      <div class="ow-risk-list">
        <div class="ow-risk-row"><i>1</i><span><b>走平台担保：</b>优先闲鱼等平台交易，不私下转账。</span></div>
        <div class="ow-risk-row"><i>2</i><span><b>核实票面 / 酒店：</b>看清票档、票面、入住信息再决定。</span></div>
        <div class="ow-risk-row"><i>3</i><span><b>保留证据：</b>聊天、转账、催告截图都留存，防失联。</span></div>
        <div class="ow-risk-row"><i>4</i><span><b>不付定金：</b>遇到加价、代抢收费、外链二维码直接举报。</span></div>
      </div>
      <div class="ow-risk-actions">
        <button type="button" class="sd-btn sd-btn--ghost" data-ow-close>取消</button>
        <button type="button" class="sd-btn sd-btn--primary" data-ow-risk-continue>我知道了，继续</button>
      </div>
      <button type="button" class="ow-risk-wall-link" data-ow-wall-open>查看举报墙 / 提交证据</button>
    </div>`;
    overlay.innerHTML = html;
    overlay.classList.remove('hidden');
    const close = () => { overlay.classList.add('hidden'); overlay.innerHTML = ''; };
    overlay.querySelector('[data-ow-close]').addEventListener('click', close);
    overlay.querySelector('[data-ow-risk-continue]').addEventListener('click', () => {
      close();
      if (typeof o.onConfirm === 'function') { try { o.onConfirm(); } catch (e) { /* ignore */ } }
    });
    overlay.querySelector('[data-ow-wall-open]').addEventListener('click', () => { close(); window.openWallModal(); });
  };

  // ---------- 举报墙 ----------
  function owWallEnsureModal() {
    let el = document.getElementById('ow-wall-modal');
    if (el) return el;
    el = document.createElement('div');
    el.id = 'ow-wall-modal';
    el.className = 'sd-overlay hidden';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    document.body.appendChild(el);
    el.addEventListener('click', ev => {
      if (ev.target === el || (ev.target.closest && ev.target.closest('[data-ow-wall-close]'))) {
        el.classList.add('hidden');
      }
    });
    return el;
  }
  function owWallEntryHtml(e) {
    const ev = Array.isArray(e.evidence_urls) ? e.evidence_urls : [];
    return `<div class="ow-wall-card" data-wall-id="${owEsc(e.id)}">
      <div class="ow-wall-top"><b>站内账号：${owEsc(e.nickname || '')}</b><span class="sd-badge">${e.status === 'published' ? '证据已核 · 已挂出' : owEsc(e.status)}</span></div>
      <div class="ow-mask">${owEsc(e.account_type || '账号')}：${owEsc(e.account_masked || '')}</div>
      <div class="ow-wall-desc">${owEsc(e.reason || '')}</div>
      <div class="ow-wall-loss">失联满 ${Number(e.days_missing) || 0} 天</div>
      <div class="ow-wall-evidence">
        ${ev.slice(0, 3).map((url, i) => `<a href="${owEsc(url)}" target="_blank" rel="noopener" class="ow-ev-thumb"><img src="${owEsc(url)}" alt="证据 ${i + 1}"><span>证据 ${i + 1}</span></a>`).join('')}
      </div>
      <div class="ow-wall-foot"><span>证据自动打码 · 不公开手机号 / 身份证 / 住址</span><button type="button" class="sd-report-link" data-ow-wall-appeal="${owEsc(e.id)}">被挂者申诉</button></div>
    </div>`;
  }
  async function owWallLoadList(silent) {
    const overlay = owWallEnsureModal();
    const head = `<div class="sd-sheet-head"><div><div class="sd-sheet-title">举报墙</div><div class="sd-sheet-sub">只挂站内账号 + 交易证据 · 证据缺一不挂</div></div><button type="button" class="sd-sheet-close" data-ow-wall-close aria-label="关闭">✕</button></div>`;
    if (!silent || !overlay.querySelector('.ow-wall-list')) {
      overlay.innerHTML = `<div class="sd-sheet ow-wall-sheet"><div class="ow-wall-body">${head}<div class="ow-wall-list">${owSkeleton('wall', 2)}</div></div></div>`;
    }
    overlay.classList.remove('hidden');
    try {
      const data = await owCall('list_wall_entries', {});
      const items = Array.isArray(data && data.items) ? data.items : [];
      const body = items.length
        ? items.map(owWallEntryHtml).join('')
        : owEmptyHtml('wall', '还没有已核实的避雷记录', '<button type="button" class="sd-btn sd-btn--primary" data-ow-wall-submit>提交第一份证据</button>');
      const wallActions = items.length
        ? `<div class="ow-wall-actions"><button type="button" class="sd-btn sd-btn--primary" data-ow-wall-submit>提交举报证据</button><button type="button" class="sd-btn sd-btn--ghost" data-ow-wall-refresh>刷新</button></div>`
        : '';
      overlay.innerHTML = `<div class="sd-sheet ow-wall-sheet">
        <div class="ow-wall-body">
          ${head}
          <div class="sd-privacy">账号自动打码；不公开手机号、身份证、住址。</div>
          <div class="ow-wall-list">${body}</div>
          ${wallActions}
        </div>
      </div>`;
    } catch (e) {
      overlay.innerHTML = `<div class="sd-sheet ow-wall-sheet"><div class="ow-wall-body">${head}${owErrorHtml(owFriendlyError(e), 'data-ow-wall-refresh')}<div class="ow-wall-actions"><button type="button" class="sd-btn sd-btn--ghost" data-ow-wall-close>关闭</button></div></div></div>`;
    }
  }

  async function owOpenWallForm() {
    const overlay = owWallEnsureModal();
    const html = `<div class="sd-sheet ow-wall-sheet"><form class="sd-form" id="ow-wall-form" novalidate>
      <div class="sd-sheet-head">
        <div><div class="sd-sheet-title">提交举报证据</div><div class="sd-sheet-sub">三项证据缺一不挂 · 系统自动打码</div></div>
        <button type="button" class="sd-sheet-close" data-ow-wall-close aria-label="关闭">✕</button>
      </div>
      <div class="sd-form-body">
        <div class="sd-form-row">
          <label class="sd-field"><span>站内昵称 / 账号</span><input name="nickname" maxlength="40" required placeholder="只填站内昵称" /></label>
          <label class="sd-field"><span>平台</span><select name="account_type"><option>微信号</option><option>QQ</option><option>闲鱼号</option></select></label>
        </div>
        <label class="sd-field"><span>对方账号（系统会自动打码，不完整公开）</span><input name="account_raw" maxlength="60" required placeholder="例如：wxid_xxxxxx82" /></label>
        <div class="sd-form-row">
          <label class="sd-field"><span>失联天数（必须满 7 天）</span><input name="days_missing" type="number" min="7" max="999" required placeholder="7" /></label>
          <label class="sd-field"><span>损失 / 情况</span><input name="reason" maxlength="120" required placeholder="例如：转账后失联，金额 300 元" /></label>
        </div>
        <div class="sd-field-label">三项证据（缺一不可，上传时自动模糊手机号 / 人脸）</div>
        <div class="ow-ev-uploads">
          <label class="ow-ev-upload"><span>1 转账记录</span><input type="file" accept="image/*" data-wall-ev="0" /></label>
          <label class="ow-ev-upload"><span>2 失联满七天截图</span><input type="file" accept="image/*" data-wall-ev="1" /></label>
          <label class="ow-ev-upload"><span>3 催告截图</span><input type="file" accept="image/*" data-wall-ev="2" /></label>
        </div>
        <label class="sd-field"><span>补充说明（选填，最多 200 字）</span><textarea name="description" maxlength="200" rows="2" placeholder="只写事实经过，不写手机号 / 身份证 / 住址"></textarea></label>
        <div class="sd-publish-notice"><div><strong>门槛：</strong>转账记录 + 失联满七天 + 催告截图，缺一不挂；仅几天没回不挂，防误伤。</div></div>
        <div class="sd-form-error hidden" data-wall-error></div>
      </div>
      <div class="sd-sheet-foot"><button type="button" class="sd-btn sd-btn--ghost" data-ow-wall-close>取消</button><button type="submit" class="sd-btn sd-btn--primary">提交举报</button></div>
    </form></div>`;
    overlay.innerHTML = html;
    overlay.classList.remove('hidden');
    const form = overlay.querySelector('form');
    const evData = [];
    form.querySelectorAll('[data-wall-ev]').forEach(inp => {
      inp.addEventListener('change', async ev => {
        const file = ev.target.files && ev.target.files[0];
        if (!file) return;
        try {
          const dataUrl = await owCompressImage(file, 900);
          evData[Number(inp.getAttribute('data-wall-ev'))] = await owUploadCompressed(dataUrl, 'wall-evidence');
          inp.parentElement.classList.add('is-ready');
          const lab = inp.parentElement.querySelector('span');
          if (lab) lab.textContent = '已上传（自动打码）';
        } catch (e) { owToast('证据图片处理失败，请重试', true); }
      });
    });
    form.addEventListener('submit', async ev => {
      ev.preventDefault();
      if (form.dataset.submitting === '1') return;
      const fd = new FormData(form);
      const err = form.querySelector('[data-wall-error]');
      const showErr = msg => { if (err) { err.textContent = msg; err.classList.toggle('hidden', !msg); } };
      const nickname = String(fd.get('nickname') || '').trim();
      const accountRaw = String(fd.get('account_raw') || '').trim();
      const days = Number(fd.get('days_missing') || 0);
      const reason = String(fd.get('reason') || '').trim();
      const description = String(fd.get('description') || '').trim();
      if (!nickname || accountRaw.length < 4) { showErr('请填写站内昵称和对方账号'); return; }
      if (!(days >= 7)) { showErr('失联必须满 7 天才能提交，仅几天没回不挂'); return; }
      if (!reason) { showErr('请填写损失 / 情况'); return; }
      if (evData.filter(Boolean).length < 3) { showErr('三项证据缺一不挂：转账记录、失联满七天截图、催告截图都要上传'); return; }
      if (OW_RISK_RE.test(description) && /(微信号|手机号|电话联系)/.test(description)) { showErr('补充说明不要写完整联系方式'); return; }
      console.log('wall submit', { nickname, accountRaw, days, reason, description, ev: evData });
      form.dataset.submitting = '1';
      const btn = form.querySelector('button[type="submit"]');
      if (btn) { btn.disabled = true; btn.textContent = '提交中…'; }
      try {
        // 证据上传发生在 change 时；这里传原账号给服务端自动打码，服务端不存明文
        await owCall('submit_wall_entry', {
          p_nickname: nickname,
          p_account_type: String(fd.get('account_type') || '微信号'),
          p_account_raw: accountRaw,
          p_reason: reason,
          p_description: description,
          p_evidence_urls: evData.filter(Boolean).slice(0, 3),
          p_days_missing: days,
          p_device_id: owDeviceId()
        });
        owToast('已提交举报，管理员核实后才会挂出');
        await owWallLoadList();
      } catch (e) {
        showErr(owFriendlyError(e));
        if (btn) { btn.disabled = false; btn.textContent = '提交举报'; }
      } finally { form.dataset.submitting = '0'; }
    });
  }

  async function owOpenAppealForm(entryId) {
    const overlay = owWallEnsureModal();
    overlay.innerHTML = `<div class="sd-sheet ow-wall-sheet"><form class="sd-form" id="ow-appeal-form" novalidate>
      <div class="sd-sheet-head"><div><div class="sd-sheet-title">被挂者申诉</div><div class="sd-sheet-sub">核实误挂会立即撤下并标注</div></div><button type="button" class="sd-sheet-close" data-ow-wall-close aria-label="关闭">✕</button></div>
      <div class="sd-form-body">
        <label class="sd-field"><span>申诉说明（必填）</span><textarea name="message" maxlength="300" rows="3" required placeholder="说明为什么是误挂，或提供补充证据说明"></textarea></label>
        <label class="sd-field"><span>联系账号（选填，仅管理员可见）</span><input name="contact" maxlength="80" placeholder="你的站内昵称或联系方式" /></label>
        <div class="sd-form-error hidden" data-appeal-error></div>
      </div>
      <div class="sd-sheet-foot"><button type="button" class="sd-btn sd-btn--ghost" data-ow-wall-close>取消</button><button type="submit" class="sd-btn sd-btn--primary">提交申诉</button></div>
    </form></div>`;
    overlay.classList.remove('hidden');
    const form = overlay.querySelector('form');
    form.addEventListener('submit', async ev => {
      ev.preventDefault();
      const fd = new FormData(form);
      const message = String(fd.get('message') || '').trim();
      const err = form.querySelector('[data-appeal-error]');
      if (message.length < 4) { if (err) { err.textContent = '请填写申诉说明'; err.classList.remove('hidden'); } return; }
      const btn = form.querySelector('button[type="submit"]');
      if (btn) btn.disabled = true;
      try {
        await owCall('submit_wall_appeal', {
          p_entry_id: Number(entryId),
          p_device_id: owDeviceId(),
          p_message: message,
          p_contact: String(fd.get('contact') || '').trim()
        });
        owToast('申诉已提交，管理员核实后会处理');
        await owWallLoadList();
      } catch (e) {
        if (err) { err.textContent = owFriendlyError(e); err.classList.remove('hidden'); }
        if (btn) btn.disabled = false;
      }
    });
  }

  window.openWallModal = function () {
    if (!owEntryAllowed()) { owToast('举报墙正在管理员试用中，暂未对访客开放', true); return; }
    owWallLoadList();
  };

  // ---------- 后台审核台 ----------
  function owAdminStatusLabel(status) {
    return ({ pending: '待审核', approved: '已通过', rejected: '已驳回', sold: '已售出', hidden: '被举报待复核', published: '已挂出', removed: '已撤下' })[status] || status || '';
  }
  function owAdminOutCard(item) {
    const fields = item.fields && typeof item.fields === 'object' ? item.fields : {};
    return `<div class="sd-admin-card ${item.status === 'hidden' ? 'is-hidden' : ''}">
      <div class="sd-admin-badges"><span class="sd-badge">出物 · ${owEsc(owAdminStatusLabel(item.status))}</span><span class="sd-time">${owEsc((item.created_at || '').slice(0, 16).replace('T', ' '))}</span></div>
      <div class="sd-admin-show">${owEsc(item.name || '')} · ¥${owEsc(item.price == null ? '' : item.price)}</div>
      <div class="sd-admin-contact">${owEsc(item.condition || '')}${item.member ? ` · ${owEsc(item.member)}` : ''} · ${owEsc(item.show_title || '卡包出物')}</div>
      ${item.image_url ? `<img class="ow-admin-thumb" src="${owEsc(item.image_url)}" alt="出物图">` : ''}
      <div class="sd-admin-contact">闲鱼：${owEsc(item.xianyu_url || '')}</div>
      ${item.note ? `<div class="sd-admin-note">备注：${owEsc(item.note)}</div>` : ''}
      <div class="sd-admin-owner">设备：${owEsc(String(item.owner_device_id || '').slice(0, 10))}…</div>
      <div class="sd-admin-actions">
        ${item.status === 'pending' ? `<button type="button" class="sd-btn sd-btn--primary" data-ow-admin="out-review" data-id="${owEsc(item.id)}" data-act="approve">通过</button><button type="button" class="sd-btn sd-btn--ghost" data-ow-admin="out-review" data-id="${owEsc(item.id)}" data-act="reject">驳回</button>` : ''}
        ${item.status !== 'hidden' && item.status !== 'rejected' ? `<button type="button" class="sd-btn sd-btn--ghost" data-ow-admin="out-review" data-id="${owEsc(item.id)}" data-act="hide">下架</button>` : ''}
        <button type="button" class="sd-btn sd-btn--ghost" data-ow-admin="out-delete" data-id="${owEsc(item.id)}">删除</button>
      </div>
    </div>`;
  }
  function owAdminWallCard(item) {
    const ev = Array.isArray(item.evidence_urls) ? item.evidence_urls : [];
    return `<div class="sd-admin-card ${item.status === 'removed' ? 'is-hidden' : ''}">
      <div class="sd-admin-badges"><span class="sd-badge">举报墙 · ${owEsc(owAdminStatusLabel(item.status))}</span><span class="sd-time">${owEsc((item.created_at || '').slice(0, 16).replace('T', ' '))}</span></div>
      <div class="sd-admin-show">${owEsc(item.nickname || '')} · ${owEsc(item.account_type || '')} ${owEsc(item.account_masked || '')}</div>
      <div class="sd-admin-contact">${owEsc(item.reason || '')}</div>
      <div class="sd-admin-note">失联 ${Number(item.days_missing) || 0} 天 · 证据 ${ev.length}/3</div>
      <div class="ow-admin-ev">${ev.map(u => `<img src="${owEsc(u)}" alt="证据">`).join('')}</div>
      ${item.description ? `<div class="sd-admin-note">${owEsc(item.description)}</div>` : ''}
      <div class="sd-admin-actions">
        ${item.status === 'pending' ? `<button type="button" class="sd-btn sd-btn--primary" data-ow-admin="wall-review" data-id="${owEsc(item.id)}" data-act="publish">核实挂出</button><button type="button" class="sd-btn sd-btn--ghost" data-ow-admin="wall-review" data-id="${owEsc(item.id)}" data-act="reject">证据不足退回</button>` : ''}
        ${item.status === 'published' ? `<button type="button" class="sd-btn sd-btn--ghost" data-ow-admin="wall-review" data-id="${owEsc(item.id)}" data-act="remove">核实误挂撤下</button>` : ''}
      </div>
    </div>`;
  }
  function owRenderAdminOut() {
    const root = document.getElementById('show-out-admin-root');
    if (!root) return;
    const data = owAdminState.out || {};
    const counts = data.counts || {};
    const tabs = [['pending', '待审核'], ['approved', '已通过'], ['reported', '被举报'], ['sold', '已售出'], ['rejected', '已驳回'], ['all', '全部']];
    const items = Array.isArray(data.items) ? data.items : [];
    root.innerHTML = `<div class="sd-admin">
      <div class="sd-admin-top"><div><div class="sd-admin-title">出物审核</div><div class="sd-admin-sub">先审后发；诈骗链接、假货、私下转账退回；售出 / 过期自动隐藏。</div></div>
        <div class="sd-admin-top-actions"><button type="button" class="sd-btn sd-btn--ghost" data-ow-admin="out-refresh">刷新</button></div></div>
      <div class="sd-admin-tabs nav-segment">${tabs.map(([k, label]) => `<button type="button" class="sd-seg-btn${owAdminState.outTab === k ? ' is-active' : ''}" data-ow-admin-tab="out" data-tab="${k}">${label} (${owEsc(counts[k] || 0)})</button>`).join('')}</div>
      <div class="sd-admin-list">${owAdminState.loading ? owSkeleton('admin', 3) : data.error ? owErrorHtml(data.error, 'data-ow-admin="out-refresh"') : items.length ? items.map(owAdminOutCard).join('') : owEmptyHtml('out', '当前分类没有出物', '<button type="button" class="sd-btn sd-btn--ghost" data-ow-admin="out-refresh">刷新</button>')}</div>
    </div>`;
  }
  function owRenderAdminWall() {
    const root = document.getElementById('show-wall-admin-root');
    if (!root) return;
    const data = owAdminState.wall || {};
    const appeals = owAdminState.appeals || [];
    const counts = data.counts || {};
    const tabs = [['pending', '待审核'], ['published', '已挂出'], ['removed', '已撤下'], ['rejected', '已退回'], ['all', '全部']];
    const items = Array.isArray(data.items) ? data.items : [];
    const appealsHtml = appeals.map(a => `<div class="sd-admin-card"><div class="sd-admin-badges"><span class="sd-badge">申诉 · ${owEsc(a.entry_nickname || '')}</span></div><div class="sd-admin-contact">申诉说明：${owEsc(a.message || '')}</div><div class="sd-admin-note">${owEsc(a.contact || '')}</div><div class="sd-admin-actions"><button type="button" class="sd-btn sd-btn--primary" data-ow-admin="appeal-resolve" data-id="${owEsc(a.id)}" data-act="remove">核实误挂撤下</button><button type="button" class="sd-btn sd-btn--ghost" data-ow-admin="appeal-resolve" data-id="${owEsc(a.id)}" data-act="uphold">维持挂出</button></div></div>`).join('');
    root.innerHTML = `<div class="sd-admin">
      <div class="sd-admin-top"><div><div class="sd-admin-title">举报墙审核</div><div class="sd-admin-sub">证据缺一不挂；账号自动打码；被挂者申诉核实误挂立即撤下并标注。</div></div>
        <div class="sd-admin-top-actions"><button type="button" class="sd-btn sd-btn--ghost" data-ow-admin="wall-refresh">刷新</button></div></div>
      <div class="sd-admin-tabs nav-segment">${tabs.map(([k, label]) => `<button type="button" class="sd-seg-btn${owAdminState.wallTab === k ? ' is-active' : ''}" data-ow-admin-tab="wall" data-tab="${k}">${label} (${owEsc(counts[k] || 0)})</button>`).join('')}</div>
      ${appeals.length ? `<div class="sd-admin-sub">待处理申诉</div><div class="sd-admin-list">${appealsHtml}</div>` : ''}
      <div class="sd-admin-list">${owAdminState.loading ? owSkeleton('admin', 3) : data.error ? owErrorHtml(data.error, 'data-ow-admin="wall-refresh"') : items.length ? items.map(owAdminWallCard).join('') : owEmptyHtml('wall', '当前分类没有举报记录', '<button type="button" class="sd-btn sd-btn--ghost" data-ow-admin="wall-refresh">刷新</button>')}</div>
    </div>`;
  }
  window.showOutAdminLoad = async function (tab) {
    if (tab) owAdminState.outTab = tab;
    owAdminState.loading = true;
    owRenderAdminOut();
    try {
      owAdminState.out = await owAdminRpc('admin_list_out_items', { p_tab: owAdminState.outTab, p_limit: 100 }) || {};
      const pending = Number((owAdminState.out.counts || {}).pending || 0);
      const btn = document.querySelector('#admin-console-tabs [data-admin-tab="out"]');
      if (btn) btn.innerHTML = `出物审核${pending ? ` <span class="admin-pending-badge">${pending}</span>` : ''}`;
    } catch (e) { owAdminState.out = { counts: {}, items: [], error: owFriendlyError(e) }; }
    owAdminState.loading = false;
    owRenderAdminOut();
  };
  window.showWallAdminLoad = async function (tab) {
    if (tab) owAdminState.wallTab = tab;
    owAdminState.loading = true;
    owRenderAdminWall();
    try {
      const [wall, appeals] = await Promise.all([
        owAdminRpc('admin_list_wall_entries', { p_tab: owAdminState.wallTab }),
        owAdminRpc('admin_list_wall_appeals', {}).catch(() => [])
      ]);
      owAdminState.wall = wall || {};
      owAdminState.appeals = Array.isArray(appeals) ? appeals : (appeals && Array.isArray(appeals.items) ? appeals.items : []);
      const pending = Number((owAdminState.wall.counts || {}).pending || 0);
      const btn = document.querySelector('#admin-console-tabs [data-admin-tab="wall"]');
      if (btn) btn.innerHTML = `举报墙审核${pending ? ` <span class="admin-pending-badge">${pending}</span>` : ''}`;
    } catch (e) { owAdminState.wall = { counts: {}, items: [], error: owFriendlyError(e) }; owAdminState.appeals = []; }
    owAdminState.loading = false;
    owRenderAdminWall();
  };

  async function owOnAdminClick(ev) {
    const tab = ev.target && ev.target.closest ? ev.target.closest('[data-ow-admin-tab]') : null;
    if (tab) {
      ev.preventDefault();
      const group = tab.getAttribute('data-ow-admin-tab');
      const val = tab.getAttribute('data-tab');
      if (group === 'out') window.showOutAdminLoad(val); else window.showWallAdminLoad(val);
      return;
    }
    const btn = ev.target && ev.target.closest ? ev.target.closest('[data-ow-admin]') : null;
    if (!btn) return;
    ev.preventDefault();
    const action = btn.getAttribute('data-ow-admin');
    const id = btn.getAttribute('data-id');
    const act = btn.getAttribute('data-act');
    if (action === 'out-refresh') return window.showOutAdminLoad();
    if (action === 'wall-refresh') return window.showWallAdminLoad();
    if (action === 'out-review' || action === 'wall-review') {
      let reason = '';
      if (act === 'reject' || act === 'hide' || act === 'remove') {
        try { reason = window.prompt(act === 'reject' ? '驳回原因（选填）：' : '处理原因（选填）：') || ''; } catch (e) { reason = ''; }
      }
      btn.disabled = true;
      try {
        if (action === 'out-review') await owAdminRpc('admin_review_out_item', { p_id: id, p_action: act, p_reason: reason });
        else await owAdminRpc('admin_review_wall_entry', { p_id: id, p_action: act, p_note: reason });
        owToast('已处理');
        if (action === 'out-review') window.showOutAdminLoad(); else window.showWallAdminLoad();
      } catch (e) { btn.disabled = false; owToast(owFriendlyError(e), true); }
      return;
    }
    if (action === 'out-delete') {
      try {
        if (typeof confirmModal === 'function') {
          const ok = await confirmModal('确认删除这条出物？删除后不可恢复。', { okText: '删除', danger: true });
          if (!ok) return;
        } else if (!window.confirm('确认删除这条出物？')) return;
        await owAdminRpc('admin_delete_out_item', { p_id: id });
        owToast('已删除');
        window.showOutAdminLoad();
      } catch (e) { owToast(owFriendlyError(e), true); }
      return;
    }
    if (action === 'appeal-resolve') {
      btn.disabled = true;
      try {
        await owAdminRpc('admin_resolve_wall_appeal', { p_id: id, p_action: act, p_reason: act === 'remove' ? '经核实误挂，已撤下并更正' : '' });
        owToast(act === 'remove' ? '已撤下并标注' : '已维持挂出');
        window.showWallAdminLoad();
      } catch (e) { btn.disabled = false; owToast(owFriendlyError(e), true); }
    }
  }

  async function owOnPanelClick(ev) {
    const tabBtn = ev.target && ev.target.closest ? ev.target.closest('[data-ow-tab]') : null;
    if (tabBtn) {
      const panel = tabBtn.closest('[data-out-panel]');
      if (!panel) return;
      ev.preventDefault();
      const st = owState(panel);
      const tab = tabBtn.getAttribute('data-ow-tab') || 'on';
      if (st.tab === tab) return;
      st.tab = tab; st.loaded = false; st.loading = true;
      owRenderPanel(panel);
      owLoadPanel(panel);
      return;
    }
    const btn = ev.target && ev.target.closest ? ev.target.closest('[data-ow-action]') : null;
    if (!btn) return;
    const panel = btn.closest('[data-out-panel]');
    if (!panel) return;
    const action = btn.getAttribute('data-ow-action');
    if (action === 'retry') {
      ev.preventDefault();
      const st = owState(panel);
      st.loaded = false;
      st.error = '';
      owLoadPanel(panel);
    } else if (action === 'publish') {
      ev.preventDefault();
      owOpenOutForm(panel);
    } else if (action === 'xianyu') {
      ev.preventDefault();
      const url = btn.getAttribute('data-url') || '';
      if (!url) return;
      const go = () => { try { window.open(url, '_blank', 'noopener'); } catch (e) { location.href = url; } };
      if (typeof window.openTradeRiskModal === 'function') window.openTradeRiskModal({ kind: 'xianyu', onConfirm: go }); else go();
    } else if (action === 'report') {
      ev.preventDefault();
      const itemId = btn.getAttribute('data-item-id');
      const reason = window.prompt('举报原因（选填）：', '疑似假货 / 诈骗 / 私下转账') || '';
      if (reason === null) return;
      btn.disabled = true;
      try {
        await owCall('report_out_item', { p_item_id: Number(itemId), p_device_id: owDeviceId(), p_reason: reason });
        owToast('已举报，该出物会先隐藏等待管理员复核');
        owLoadPanel(panel);
      } catch (e) { btn.disabled = false; owToast(owFriendlyError(e), true); }
    } else if (action === 'sold') {
      ev.preventDefault();
      const itemId = btn.getAttribute('data-item-id');
      btn.disabled = true;
      try {
        await owCall('mark_out_item_sold', { p_item_id: Number(itemId), p_device_id: owDeviceId() });
        try {
          const map = JSON.parse(localStorage.getItem(OW_COLLECTION_MAP_KEY) || '{}') || {};
          if (map[String(itemId)]) {
            window.dispatchEvent(new CustomEvent('onerland:out-sold', { detail: { collectionItemId: map[String(itemId)], outItemId: String(itemId) } }));
          }
        } catch (e) { /* ignore */ }
        owToast('已标记售出');
        owLoadPanel(panel);
      } catch (e) { btn.disabled = false; owToast(owFriendlyError(e), true); }
    }
  }

  window.openWallModalFromAnywhere = function () { window.openWallModal(); };

  function owSyncEntries() {
    document.querySelectorAll('[data-wall-entry]').forEach(el => {
      el.classList.toggle('hidden', !owEntryAllowed());
    });
  }
  window.outWallSyncEntries = owSyncEntries;

  function owInit() {
    try {
      const cached = sessionStorage.getItem(OW_OUT_CFG_KEY);
      owConfig.trial_open = cached === '1';
    } catch (e) { /* ignore */ }
    document.addEventListener('click', ev => {
      if (ev.target && ev.target.closest) {
        if (ev.target.closest('[data-ow-admin-tab], [data-ow-admin]')) { owOnAdminClick(ev); return; }
        if (ev.target.closest('[data-out-panel]')) { owOnPanelClick(ev); return; }
        if (ev.target.closest('[data-ow-wall-close]')) {
          const wal = document.getElementById('ow-wall-modal');
          if (wal) { wal.classList.add('hidden'); wal.innerHTML = ''; }
          return;
        }
        if (ev.target.closest('[data-ow-wall-submit]')) { ev.preventDefault(); owOpenWallForm(); return; }
        if (ev.target.closest('[data-ow-wall-refresh]')) { ev.preventDefault(); owWallLoadList(); return; }
        const appeal = ev.target.closest('[data-ow-wall-appeal]');
        if (appeal) { ev.preventDefault(); owOpenAppealForm(appeal.getAttribute('data-ow-wall-appeal')); return; }
        if (ev.target.closest('[data-ow-wall-open]')) { ev.preventDefault(); window.openWallModal(); return; }
      }
    });
    owLoadConfig().then(owSyncEntries);
    // 断线轮询兜底：出物面板 / 举报墙可见时 45 秒刷新一次（Realtime 之外的低成本刷新）
    setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      if (owActivePanel && owActivePanel.isConnected) owLoadPanel(owActivePanel);
      const wal = document.getElementById('ow-wall-modal');
      if (wal && !wal.classList.contains('hidden') && wal.querySelector('.ow-wall-list')) owWallLoadList(true);
    }, 45000);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', owInit);
  else owInit();
})();
