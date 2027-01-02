/* ================= 换票 / 拼房（同场需求模块，2026-12-30） =================
   - 入口只挂在具体演出卡工具区，未开演且未取消的场次显示
   - 管理员试用先行：入口/面板/接口默认只对管理员开放；访客直调公开 RPC 会被拒绝
   - 先审后发：公开列表只返回 approved；未审/已拒绝在访客端完全不可见
   - 联系方式只存后台，双方同意后才互看；公开列表不带任何联系方式
   - 所有写操作走 Supabase 安全 RPC；公开表启用 RLS 只读 approved；实时订阅 + 轮询回退 */
(function () {
  'use strict';

  const SD_CFG_KEY = 'onerland_show_demand_cfg_v1';
  const SD_RISK_RE = /(黄牛|代拍|代抢|加价|加价转让|求购黄牛|代抢收费|转让票|内部票|刷单|兼职|出票|收票|求购票|二维码|引流|刷屏|https?:\/\/|www\.|1[3-9][0-9]{9}|微信号|加微信|加v|vx|wechat|手机号|电话联系)/i;
  const SD_CONTACT_TYPES = ['微信号', '微博ID', '小红书号', 'QQ'];
  const SD_SUBTYPE_LABEL = {
    swap: { out: '想换出', in: '想换入' },
    room: { have: '已有房找拼', seek: '没订房一起订' }
  };
  const SD_STATUS_LABEL = {
    pending: '待审核',
    approved: '已通过',
    rejected: '已驳回',
    hidden: '被举报待复核'
  };
  const SD_PANEL_TITLE = { swap: '换票', room: '拼房' };
  const SD_PANEL_SUB = {
    swap: '只换不卖 · 先审后发',
    room: '不公开酒店名房号 · 先审后发'
  };

  let sdConfig = { trial_open: false, loaded: false };
  let sdActivePanel = null;
  let sdFormCtx = null;
  let sdContactCtx = null;
  let sdReportCtx = null;
  let sdAdminState = { tab: 'pending', data: null, loading: false, error: '' };

  function sdEsc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, ch => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[ch]));
  }
  function sdAttr(v) { return sdEsc(v).replace(/\r?\n/g, ' '); }
  function sdToast(msg, isErr) {
    if (typeof showToast === 'function') { try { showToast(msg, isErr ? 'error' : undefined); return; } catch (e) { /* ignore */ } }
    if (isErr) console.warn(msg);
  }
  function sdDeviceId() {
    try { return typeof getDeviceId === 'function' ? String(getDeviceId() || '') : ''; } catch (e) { return ''; }
  }
  function sdIsLoggedIn() {
    try {
      if (typeof AppState !== 'undefined' && AppState && AppState.authEmail) return true;
      if (typeof getStoredSession === 'function') {
        const s = getStoredSession();
        if (s && s.access_token) return true;
      }
    } catch (e) { /* ignore */ }
    return false;
  }
  function sdRequireLogin() {
    if (sdIsLoggedIn()) return true;
    sdToast('请先登录后再联系', true);
    try { if (typeof openUserAuthModal === 'function') openUserAuthModal(); } catch (e) { /* ignore */ }
    return false;
  }
  function sdAdminAllowed() {
    try {
      if (typeof homeV5AdminAllowed === 'function') return Boolean(homeV5AdminAllowed());
      if (typeof AppState !== 'undefined' && AppState) return Boolean(AppState.isAdmin || AppState.isAdminPasswordVerified || AppState.adminToken);
    } catch (e) { /* ignore */ }
    return false;
  }
  function sdEntryAllowed() { return sdAdminAllowed() || Boolean(sdConfig.trial_open); }
  function sdAdminKeyFromMemory() {
    try {
      if (typeof getFeedbackAdminKeyFromMemory === 'function') return String(getFeedbackAdminKeyFromMemory() || '').trim();
      if (typeof getStoredAdminPasscode === 'function') return String(getStoredAdminPasscode() || '').trim();
      if (typeof getSecurityAdminKey === 'function') return String(getSecurityAdminKey() || '').trim();
    } catch (e) { /* ignore */ }
    return '';
  }
  function sdRememberAdminKey(key) {
    const k = String(key || '').trim();
    if (!k) return '';
    try {
      if (typeof rememberFeedbackAdminKey === 'function') rememberFeedbackAdminKey(k);
      else if (typeof setSecurityAdminKey === 'function') setSecurityAdminKey(k);
    } catch (e) { /* ignore */ }
    return k;
  }
  function sdAskAdminKey(msg) {
    let typed = '';
    try { typed = window.prompt(msg || '请输入管理员密码：') || ''; } catch (e) { typed = ''; }
    return sdRememberAdminKey(typed);
  }
  function sdEnsureAdminKey(force) {
    const cached = force ? '' : sdAdminKeyFromMemory();
    if (cached) return cached;
    return sdAskAdminKey(force ? '管理员口令已失效，请重新输入管理员密码：' : '换票拼房管理员试用中，请输入管理员密码：');
  }

  function sdFriendlyError(e) {
    const raw = String((e && e.message) || e || '');
    const msg = raw.replace(/^操作失败：\s*/, '');
    if (/Could not find the function|PGRST202|schema cache|404/i.test(msg)) return '换票拼房后台尚未初始化，请先执行 SQL 补丁';
    if (/ALREADY_EXISTS|已发布过同类需求/i.test(msg)) return '本场已发布过同类需求，请直接编辑已有需求';
    if (/管理员试用中|暂未对访客开放/i.test(msg)) return '换票拼房正在管理员试用中，暂未对访客开放';
    if (/请先登录后联系/.test(msg)) return '请先登录后再联系';
    if (/管理员|unauthorized|invalid admin|28000/i.test(msg)) return '管理员口令校验失败，请重新解锁';
    if (/演出已开始/.test(msg)) return '演出已开始，不能再发布换票或拼房需求';
    if (/限制发布|限制联系/.test(msg)) return '该账号已被限制使用换票拼房';
    if (/联系人|联系方式|手机号|网址|违规词|站外引流/.test(msg)) return msg;
    return msg || '操作失败，请稍后重试';
  }

  async function sdRpcRaw(fnName, params) {
    if (typeof SUPABASE_URL === 'undefined' || !SUPABASE_URL) throw new Error('服务暂时不可用');
    const headers = typeof SB_HEADERS !== 'undefined' ? { ...SB_HEADERS, 'Content-Type': 'application/json' } : undefined;
    if (headers && (fnName === 'show_demand_contact_request' || fnName === 'show_demand_get_contact')) {
      try {
        const session = typeof getStoredSession === 'function' ? getStoredSession() : null;
        if (session && session.access_token) headers.Authorization = `Bearer ${session.access_token}`;
      } catch (e) { /* ignore */ }
    }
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
      if (info && info.details) parts.push(String(info.details).trim());
      if (info && info.hint) parts.push(`hint: ${String(info.hint).trim()}`);
      if (info && info.code) parts.push(`code: ${String(info.code).trim()}`);
      const err = new Error(parts.length ? parts.join(' | ') : (raw ? raw.slice(0, 240) : `HTTP ${res.status}`));
      err.status = res.status;
      err.code = info && info.code;
      throw err;
    }
    return res.json().catch(() => null);
  }

  // 公开 RPC：管理员试用期间自动附带管理员口令；访客没有口令时不会附带，服务端会拦截
  async function sdCall(fnName, params) {
    const body = { ...(params || {}) };
    if (!sdConfig.trial_open && sdAdminAllowed()) {
      const key = sdEnsureAdminKey(false);
      if (key) body.p_admin_key = key;
    }
    return sdRpcRaw(fnName, body);
  }

  async function sdLoadConfig() {
    try {
      const data = await sdRpcRaw('get_show_demand_config', {});
      sdConfig = { trial_open: Boolean(data && data.trial_open), loaded: true };
    } catch (e) {
      sdConfig = { trial_open: false, loaded: true };
    }
    try { sessionStorage.setItem(SD_CFG_KEY, sdConfig.trial_open ? '1' : '0'); } catch (e) { /* ignore */ }
    if (!sdAdminAllowed() && sdConfig.trial_open) {
      // 管理员之后把功能开放给访客时，首页/演出页无需重新发版即可出现入口
      try { if (typeof renderTourCards === 'function') renderTourCards(); } catch (e) { /* ignore */ }
    }
    return sdConfig;
  }

  // ---------- 演出时间窗口（全部按上海时区计算） ----------
  function sdShowWindow(info) {
    const date = String((info && info.date) || '').slice(0, 10);
    const m = date.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return null;
    const dayStart = new Date(`${date}T00:00:00+08:00`);
    if (isNaN(dayStart.getTime())) return null;
    const tm = String((info && info.time) || '').trim().match(/(\d{1,2}):(\d{2})/);
    let start, end;
    if (tm) {
      start = new Date(dayStart.getTime() + (Number(tm[1]) * 60 + Number(tm[2])) * 60000);
      end = new Date(start.getTime() + 4 * 3600 * 1000);
    } else {
      // 只有日期没有开场时间：当天 23:59:59 前都算未开演，次日 0 点过期
      start = new Date(dayStart.getTime() + 24 * 3600 * 1000 - 1000);
      end = new Date(dayStart.getTime() + 24 * 3600 * 1000);
    }
    return { start, end, startIso: start.toISOString(), endIso: end.toISOString() };
  }
  function sdCanUseShow(info) {
    if (!info || !info.id) return false;
    if (info.canceled || info.isArchive) return false;
    const w = sdShowWindow(info);
    if (!w) return false;
    return w.start.getTime() > Date.now();
  }

  function sdSwapIcon() {
    return '<svg class="sp-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h13l-3-3M20 16H7l3 3"/></svg>';
  }
  function sdRoomIcon() {
    return '<svg class="sp-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 18v-6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v6M3 18h18M6 10V7a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v3M7 18v2M17 18v2"/></svg>';
  }

  window.showDemandEntryAllowed = sdEntryAllowed;

  window.showDemandToolsHtml = function (info, prefix) {
    if (!sdEntryAllowed() || !sdCanUseShow(info)) return '';
    const p = String(prefix || '');
    // 换票并入座位统计，不再占演出卡工具入口；这里只保留拼房
    return `<button type="button" class="sp-tool-btn" data-footer-tab="room" data-tour-toggle="${p}-room">${sdRoomIcon()}拼房</button>`;
  };

  function sdPanelAttrs(info) {
    return [
      `data-demand-show-id="${sdAttr(info.id)}"`,
      `data-demand-show-title="${sdAttr(info.title)}"`,
      `data-demand-show-date="${sdAttr(info.date)}"`,
      `data-demand-show-time="${sdAttr(info.time)}"`,
      `data-demand-city="${sdAttr(info.city)}"`,
      `data-demand-venue="${sdAttr(info.venue)}"`
    ].join(' ');
  }

  window.showDemandPanelsHtml = function (info, prefix) {
    if (!sdEntryAllowed() || !sdCanUseShow(info)) return '';
    const p = String(prefix || '');
    return `<div id="${p}-room" data-drawer-inner data-footer-panel="room" data-demand-panel="room" ${sdPanelAttrs(info)} class="hidden p-0 bg-transparent"></div>`;
  };

  // 换票并入抢票与座位对照表：由座位统计面板创建宿主并调用
  window.showSwapMountHost = function (host, info) {
    if (!host || !sdEntryAllowed() || !sdCanUseShow(info)) return false;
    let panel = host.querySelector('[data-demand-panel="swap"]');
    if (!panel) {
      panel = document.createElement('div');
      panel.className = 'sd-embedded-panel';
      panel.dataset.demandPanel = 'swap';
      panel.dataset.demandEmbedded = '1';
      host.appendChild(panel);
    }
    panel.dataset.demandShowId = String(info.id || '');
    panel.dataset.demandShowTitle = String(info.title || '');
    panel.dataset.demandShowDate = String(info.date || '');
    panel.dataset.demandShowTime = String(info.time || '');
    panel.dataset.demandCity = String(info.city || '');
    panel.dataset.demandVenue = String(info.venue || '');
    window.showDemandMount(panel);
    return true;
  };

  function sdReadInfo(panel) {
    const d = panel.dataset || {};
    return {
      id: String(d.demandShowId || ''),
      title: String(d.demandShowTitle || ''),
      date: String(d.demandShowDate || ''),
      time: String(d.demandShowTime || ''),
      city: String(d.demandCity || ''),
      venue: String(d.demandVenue || '')
    };
  }

  function sdPanelShell(kind, embedded) {
    const isSwap = kind === 'swap';
    const filters = isSwap
      ? [['all', '全部'], ['out', '想换出'], ['in', '想换入']]
      : [['all', '全部'], ['have', '已有房找拼'], ['seek', '没订房一起订']];
    return `<div class="sd-panel${embedded ? ' sd-panel--embedded' : ''}" data-sd-kind="${sdAttr(kind)}">
      <div class="sd-head">
        <div class="sd-head-copy">
          <div class="sd-title">${embedded ? '同场换票标记' : sdPanelTitle(kind)}</div>
          <div class="sd-sub">${embedded ? '看清哪区想换哪区 · 先审后发' : sdEsc(SD_PANEL_SUB[kind])}</div>
        </div>
        <button type="button" class="sd-publish-btn" data-sd-action="publish">发布需求</button>
      </div>
      <div class="sd-trial-tag${sdConfig.trial_open ? ' hidden' : ''}" data-sd-trial-tag>管理员试用中 · 仅管理员可见与可用</div>
      <div class="sd-privacy">联系方式仅双方同意后互看。</div>
      <div class="sd-seg nav-segment" role="tablist" aria-label="${sdPanelTitle(kind)}类型筛选">
        ${filters.map(([v, label]) => `<button type="button" class="sd-seg-btn${v === 'all' ? ' is-active' : ''}" data-sd-action="filter" data-sd-subtype="${v}">${sdEsc(label)}</button>`).join('')}
      </div>
      <div class="sd-my" data-sd-my></div>
      <div class="sd-contacts" data-sd-contacts></div>
      <div class="sd-list" data-sd-list><div class="sd-empty">加载中…</div></div>
      <button type="button" class="sd-more-btn hidden" data-sd-action="more">加载更多</button>
    </div>`;
  }
  function sdPanelTitle(kind) { return SD_PANEL_TITLE[kind] || '同场需求'; }

  function sdIconSvg(kind) {
    if (kind === 'room') return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 20V9l9-5 9 5v11"/><path d="M9 20v-6h6v6"/></svg>';
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h11l4 4-4 4H4z"/><path d="M8 12h4"/></svg>';
  }
  function sdSkeletonHtml(n, variant) {
    let html = '';
    for (let i = 0; i < (n || 3); i++) {
      html += variant === 'admin'
        ? '<div class="sd-admin-card sd-skel-card"><div class="sd-skel-line is-sm"></div><div class="sd-skel-line is-lg"></div><div class="sd-skel-line is-md"></div><div class="sd-skel-line is-sm"></div></div>'
        : '<div class="sd-card sd-skel-card"><div class="sd-skel-line is-sm"></div><div class="sd-skel-line is-md"></div><div class="sd-skel-line is-lg"></div><div class="sd-skel-line is-sm"></div></div>';
    }
    return html;
  }
  function sdEmptyHtml(kind, text, actionHtml) {
    return `<div class="sd-empty sd-empty-state"><span class="sd-empty-ic">${sdIconSvg(kind)}</span><span class="sd-empty-text">${sdEsc(text)}</span>${actionHtml || ''}</div>`;
  }

  function sdPanelFor(el) {
    return el && el.closest ? el.closest('[data-demand-panel]') : null;
  }
  function sdState(panel) {
    if (!panel._sdState) {
      panel._sdState = {
        filter: 'all', items: [], total: 0, myPost: null,
        contacts: { incoming: [], outgoing: [] }, loading: false, seq: 0,
        error: '', contactView: {}
      };
    }
    return panel._sdState;
  }

  function sdSubtypeLabel(kind, subtype) {
    return (SD_SUBTYPE_LABEL[kind] && SD_SUBTYPE_LABEL[kind][subtype]) || subtype || '';
  }
  function sdStatusLabel(status, expired) {
    if (expired) return '已过期';
    return SD_STATUS_LABEL[status] || status || '';
  }
  function sdStatusClass(status, expired) {
    if (expired) return 'is-expired';
    return `is-${status || 'pending'}`;
  }

  function sdFmtTime(v) {
    const d = new Date(v);
    if (isNaN(d.getTime())) return '';
    const p = n => String(n).padStart(2, '0');
    return `${d.getMonth() + 1}月${d.getDate()}日 ${p(d.getHours())}:${p(d.getMinutes())}`;
  }
  function sdFieldSummary(kind, subtype, fields) {
    const f = fields && typeof fields === 'object' ? fields : {};
    const lines = [];
    if (kind === 'swap') {
      const have = `${f.have_tier || '未填票档'}${f.have_area ? ` · ${f.have_area}` : ''} × ${f.have_count || 1} 张`;
      const want = `${f.want_tier || '未填目标'}${f.want_area ? ` · ${f.want_area}` : ''} × ${f.want_count || 1} 张`;
      lines.push(`现有票：${have}`);
      lines.push(`想换到：${want}`);
      if (f.price_note) lines.push(String(f.price_note));
    } else {
      if (f.checkin || f.checkout) lines.push(`入住—离店：${f.checkin || '待定'} 至 ${f.checkout || '待定'}`);
      lines.push(`区域：${f.area || '未填'}`);
      if (f.people_needed) lines.push(`还缺 ${f.people_needed} 人`);
      const bmin = f.budget_min === 0 || f.budget_min ? Number(f.budget_min) : null;
      const bmax = f.budget_max === 0 || f.budget_max ? Number(f.budget_max) : null;
      if (bmin !== null || bmax !== null) {
        const lo = bmin !== null ? `¥${bmin}` : '不限';
        const hi = bmax !== null ? `¥${bmax}` : '不限';
        lines.push(`人均预算：${lo} – ${hi}`);
      } else {
        lines.push('人均预算：待商量');
      }
    }
    return lines.map(line => `<div class="sd-card-line">${sdEsc(line)}</div>`).join('');
  }

  function sdMyPostHtml(kind, post) {
    if (!post) return '';
    const expired = post.expired || (post.show_end_at && new Date(post.show_end_at).getTime() < Date.now());
    return `<div class="sd-my-card ${sdStatusClass(post.status, expired)}">
      <div class="sd-my-top">
        <span class="sd-badge">${sdEsc(sdSubtypeLabel(kind, post.subtype))}</span>
        <span class="sd-status ${sdStatusClass(post.status, expired)}">${sdEsc(sdStatusLabel(post.status, expired))}</span>
        <button type="button" class="sd-mini-btn" data-sd-action="publish">编辑</button>
      </div>
      <div class="sd-my-fields">${sdFieldSummary(kind, post.subtype, post.fields)}</div>
      ${post.note ? `<div class="sd-note">${sdEsc(post.note)}</div>` : ''}
      ${post.status === 'rejected' ? `<div class="sd-tip is-warn">已被驳回，可修改后重新提交审核</div>` : ''}
      ${post.status === 'pending' ? `<div class="sd-tip">已提交，管理员审核通过后才会公开展示</div>` : ''}
      ${post.status === 'hidden' ? `<div class="sd-tip is-warn">被举报后已暂时隐藏，等待管理员复核</div>` : ''}
    </div>`;
  }

  function sdContactsHtml(kind, contacts) {
    const inc = Array.isArray(contacts && contacts.incoming) ? contacts.incoming : [];
    const out = Array.isArray(contacts && contacts.outgoing) ? contacts.outgoing : [];
    if (!inc.length && !out.length) return '';
    const pendingCount = inc.filter(c => c.status === 'pending').length;
    const rows = [];
    inc.forEach(c => {
      const stLabel = c.status === 'accepted' ? '已同意 · 双方可互看联系方式' : c.status === 'rejected' ? '已婉拒' : '等待你确认';
      const contact = c.status === 'accepted' && c.contact_value
        ? `<div class="sd-contact-reveal">对方联系方式：${sdEsc(c.contact_type)} · <strong>${sdEsc(c.contact_value)}</strong></div>` : '';
      const actions = c.status === 'pending'
        ? `<div class="sd-contact-actions"><button type="button" class="sd-btn sd-btn--primary" data-sd-action="respond" data-request-id="${sdEsc(c.request_id)}" data-accept="1">同意</button><button type="button" class="sd-btn sd-btn--ghost" data-sd-action="respond" data-request-id="${sdEsc(c.request_id)}" data-accept="0">婉拒</button></div>` : '';
      rows.push(`<div class="sd-contact-row is-incoming">
        <div class="sd-contact-head"><span class="sd-contact-tag">有人想联系你</span><span class="sd-contact-state">${sdEsc(stLabel)}</span></div>
        <div class="sd-contact-meta">你的「${sdEsc(sdSubtypeLabel(kind, c.post_subtype))}」需求${c.post_note ? ` · ${sdEsc(String(c.post_note).slice(0, 40))}` : ''}</div>
        ${c.requester_note ? `<div class="sd-contact-msg">对方附言：${sdEsc(c.requester_note)}</div>` : ''}
        ${contact}${actions}
      </div>`);
    });
    out.forEach(c => {
      const stLabel = c.status === 'accepted' ? '对方已同意 · 已解锁联系方式' : c.status === 'rejected' ? '对方未同意' : '等待对方同意';
      const contact = c.status === 'accepted' && c.contact_value
        ? `<div class="sd-contact-reveal">对方联系方式：${sdEsc(c.contact_type)} · <strong>${sdEsc(c.contact_value)}</strong></div>` : '';
      rows.push(`<div class="sd-contact-row is-outgoing">
        <div class="sd-contact-head"><span class="sd-contact-tag">我发出的联系申请</span><span class="sd-contact-state">${sdEsc(stLabel)}</span></div>
        <div class="sd-contact-meta">对方「${sdEsc(sdSubtypeLabel(kind, c.post_subtype))}」需求${c.post_note ? ` · ${sdEsc(String(c.post_note).slice(0, 40))}` : ''}</div>
        ${contact}
      </div>`);
    });
    return `<div class="sd-contacts-box">
      <div class="sd-contacts-title">联系申请${pendingCount ? `<span class="sd-count-dot">${pendingCount}</span>` : ''}</div>
      ${rows.join('')}
    </div>`;
  }

  function sdPublicCardsHtml(panel, kind, st) {
    if (st.error && !st.items.length) return `<div class="sd-empty is-error sd-empty-state"><span class="sd-empty-ic">${sdIconSvg(kind)}</span><span class="sd-empty-text">${sdEsc(st.error)}</span><button type="button" class="sd-btn sd-btn--ghost" data-sd-action="retry">重试</button></div>`;
    if (st.loading && !st.items.length) return sdSkeletonHtml(3);
    if (!st.items.length) {
      return sdEmptyHtml(kind, `本场还没有公开的${sdPanelTitle(kind)}需求`, `<button type="button" class="sd-btn sd-btn--primary" data-sd-action="publish">发布${kind === 'swap' ? '换票' : '拼房'}需求</button>`);
    }
    return st.items.map(p => {
      const reqState = String(p.my_request_status || '');
      const contact = st.contactView && st.contactView[p.id];
      let contactBtn;
      if (reqState === 'pending') contactBtn = `<button type="button" class="sd-btn sd-btn--ghost" disabled>已申请 · 等对方同意</button>`;
      else if (reqState === 'accepted') contactBtn = `<button type="button" class="sd-btn sd-btn--primary" data-sd-action="show-contact" data-post-id="${sdEsc(p.id)}">查看联系方式</button>`;
      else contactBtn = `<button type="button" class="sd-btn sd-btn--primary" data-sd-action="contact" data-post-id="${sdEsc(p.id)}">${reqState === 'rejected' ? '再次申请' : '想联系'}</button>`;
      return `<div class="sd-card" data-sd-post-id="${sdEsc(p.id)}">
        <div class="sd-card-top">
          <span class="sd-badge">${sdEsc(sdSubtypeLabel(kind, p.subtype))}</span>
          <span class="sd-card-time">${sdEsc(sdFmtTime(p.created_at))}</span>
        </div>
        <div class="sd-card-fields">${sdFieldSummary(kind, p.subtype, p.fields)}</div>
        ${p.note ? `<div class="sd-note">${sdEsc(p.note)}</div>` : ''}
        ${contact ? `<div class="sd-contact-reveal">对方联系方式：${sdEsc(contact.contact_type)} · <strong>${sdEsc(contact.contact_value)}</strong></div>` : ''}
        <div class="sd-card-actions">
          ${contactBtn}
          <button type="button" class="sd-report-link" data-sd-action="report" data-post-id="${sdEsc(p.id)}">举报</button>
        </div>
      </div>`;
    }).join('');
  }

  function sdRenderPanel(panel) {
    const kind = panel.dataset.demandPanel;
    const st = sdState(panel);
    if (!panel.querySelector('.sd-panel')) return;
    panel.querySelectorAll('[data-sd-action="filter"]').forEach(btn => {
      const on = btn.getAttribute('data-sd-subtype') === st.filter;
      btn.classList.toggle('is-active', on);
      btn.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    const publishBtn = panel.querySelector('.sd-publish-btn');
    if (publishBtn) publishBtn.textContent = st.myPost ? '编辑我的需求' : '发布需求';
    const trialTag = panel.querySelector('[data-sd-trial-tag]');
    if (trialTag) trialTag.classList.toggle('hidden', Boolean(sdConfig.trial_open));
    const myBox = panel.querySelector('[data-sd-my]');
    if (myBox) myBox.innerHTML = sdMyPostHtml(kind, st.myPost);
    const contactsBox = panel.querySelector('[data-sd-contacts]');
    if (contactsBox) contactsBox.innerHTML = sdContactsHtml(kind, st.contacts);
    const listBox = panel.querySelector('[data-sd-list]');
    if (listBox) listBox.innerHTML = sdPublicCardsHtml(panel, kind, st);
    const moreBtn = panel.querySelector('[data-sd-action="more"]');
    if (moreBtn) moreBtn.classList.toggle('hidden', st.items.length >= st.total || Boolean(st.error));
    try { if (typeof window.refreshSegmentedThumbs === 'function') window.refreshSegmentedThumbs(); } catch (e) { /* ignore */ }
  }

  async function sdLoadPanel(panel, opts) {
    const o = opts || {};
    const info = sdReadInfo(panel);
    const kind = panel.dataset.demandPanel;
    const st = sdState(panel);
    if (!info.id || !kind) return;
    const seq = ++st.seq;
    if (!o.silent) { st.error = ''; st.loading = true; sdRenderPanel(panel); }
    const offset = o.more ? st.items.length : 0;
    const params = {
      p_show_id: info.id,
      p_kind: kind,
      p_subtype: st.filter || 'all',
      p_device_id: sdDeviceId(),
      p_limit: 30,
      p_offset: offset
    };
    try {
      const data = await sdCall('list_show_demands', params);
      let contacts = { incoming: [], outgoing: [] };
      try {
        contacts = await sdCall('list_show_demand_contacts', { p_show_id: info.id, p_device_id: sdDeviceId() }) || contacts;
      } catch (e) { /* 联系申请读取失败不遮挡公开列表 */ }
      if (seq !== st.seq) return;
      const items = Array.isArray(data && data.items) ? data.items : [];
      st.items = o.more ? st.items.concat(items) : items;
      st.total = Number(data && data.total) || st.items.length;
      st.myPost = data && data.my_post ? data.my_post : null;
      st.contacts = contacts;
      st.error = '';
      st.loading = false;
      if (data && typeof data.trial_open === 'boolean') sdConfig.trial_open = data.trial_open;
      sdRenderPanel(panel);
    } catch (e) {
      if (seq !== st.seq) return;
      st.error = sdFriendlyError(e);
      st.loading = false;
      sdRenderPanel(panel);
    }
  }

  function sdStopChannels(panel) {
    if (!panel) return;
    if (panel._sdTimer) { clearInterval(panel._sdTimer); panel._sdTimer = null; }
    if (panel._sdReloadTimer) { clearTimeout(panel._sdReloadTimer); panel._sdReloadTimer = null; }
    if (panel._sdWsRetry) { clearTimeout(panel._sdWsRetry); panel._sdWsRetry = null; }
    if (panel._sdWs) {
      const ws = panel._sdWs;
      panel._sdWs = null;
      try { ws.onclose = null; ws.close(); } catch (e) { /* ignore */ }
    }
  }

  function sdScheduleReload(panel) {
    if (!panel || sdActivePanel !== panel) return;
    if (panel._sdReloadTimer) clearTimeout(panel._sdReloadTimer);
    panel._sdReloadTimer = setTimeout(() => {
      panel._sdReloadTimer = null;
      if (sdActivePanel === panel) sdLoadPanel(panel, { silent: true });
    }, 350);
  }

  function sdStartRealtime(panel) {
    if (!panel || panel._sdWs) return;
    let conf = null;
    try { conf = typeof OnerSupabaseConfig !== 'undefined' ? OnerSupabaseConfig : null; } catch (e) { conf = null; }
    if (!conf || typeof WebSocket !== 'function') return;
    const base = conf.getDirectUrl ? conf.getDirectUrl() : SUPABASE_URL;
    const key = conf.getKey ? conf.getKey() : '';
    if (!base || !key) return;
    const showId = sdReadInfo(panel).id;
    if (!showId) return;
    let ws;
    try {
      ws = new WebSocket(`${String(base).replace(/^http/, 'ws')}/realtime/v1/websocket?apikey=${encodeURIComponent(key)}&vsn=1.0.0`);
    } catch (e) { return; }
    panel._sdWs = ws;
    ws.onopen = () => {
      try {
        ws.send(JSON.stringify({
          topic: `realtime:public:show_demand_posts:show_id=eq.${showId}`,
          event: 'phx_join',
          payload: { config: { broadcast: { ack: false }, presence: { key: '' }, postgres_changes: [{ event: '*', schema: 'public', table: 'show_demand_posts', filter: `show_id=eq.${showId}` }] } },
          ref: '1',
          join_ref: '1'
        }));
      } catch (e) { /* ignore */ }
    };
    ws.onmessage = ev => {
      let msg = null;
      try { msg = JSON.parse(ev.data); } catch (e) { msg = null; }
      if (!msg) return;
      if (msg.event === 'postgres_changes') sdScheduleReload(panel);
    };
    ws.onclose = () => {
      if (panel._sdWs !== ws) return;
      panel._sdWs = null;
      if (sdActivePanel === panel) {
        panel._sdWsRetry = setTimeout(() => {
          panel._sdWsRetry = null;
          if (sdActivePanel === panel) sdStartRealtime(panel);
        }, 5000);
      }
    };
    ws.onerror = () => { try { ws.close(); } catch (e) { /* ignore */ } };
  }

  window.showDemandMount = function (panel) {
    if (!panel || !panel.dataset || !panel.dataset.demandPanel) return;
    const kind = panel.dataset.demandPanel;
    if (panel.dataset.sdBuilt !== '1') {
      panel.innerHTML = sdPanelShell(kind, panel.dataset.demandEmbedded === '1');
      panel.dataset.sdBuilt = '1';
    }
    if (sdActivePanel && sdActivePanel !== panel) sdStopChannels(sdActivePanel);
    sdActivePanel = panel;
    sdStopChannels(panel);
    sdLoadPanel(panel, { reset: true });
    sdStartRealtime(panel);
    panel._sdTimer = setInterval(() => {
      if (sdActivePanel === panel && !document.hidden) sdLoadPanel(panel, { silent: true });
    }, 15000);
  };

  window.showDemandOnModalClose = window.showDemandUnmount = function () {
    if (sdActivePanel) {
      sdStopChannels(sdActivePanel);
      sdActivePanel = null;
    }
    sdCloseModals();
  };

  // ---------- 底部弹窗通用 ----------
  function sdEnsureOverlay(id) {
    let el = document.getElementById(id);
    if (el) return el;
    el = document.createElement('div');
    el.id = id;
    el.className = 'sd-overlay hidden';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    document.body.appendChild(el);
    el.addEventListener('click', ev => {
      if (ev.target === el || (ev.target.closest && ev.target.closest('[data-sd-modal-close]'))) {
        const form = el.querySelector('form');
        if (form && form.dataset.submitting === '1') return;
        sdCloseModal(el);
      }
    });
    return el;
  }
  function sdCloseModal(el) {
    if (!el) return;
    el.classList.add('hidden');
    el.innerHTML = '';
  }
  function sdCloseModals() {
    sdCloseModal(document.getElementById('sd-form-modal'));
    sdCloseModal(document.getElementById('sd-contact-modal'));
    sdCloseModal(document.getElementById('sd-report-modal'));
    sdFormCtx = null; sdContactCtx = null; sdReportCtx = null;
  }
  function sdOpenOverlay(el, html) {
    el.innerHTML = `<div class="sd-sheet">${html}</div>`;
    el.classList.remove('hidden');
    setTimeout(() => {
      const first = el.querySelector('input:not([type="hidden"]), textarea, select');
      if (first && !('ontouchstart' in window)) { try { first.focus(); } catch (e) { /* ignore */ } }
    }, 60);
  }
  function sdAddDays(dateStr, days) {
    const m = String(dateStr || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return dateStr || '';
    const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + days));
    const p = n => String(n).padStart(2, '0');
    return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}`;
  }

  function sdOpenFormModal(panel) {
    const kind = panel.dataset.demandPanel;
    const info = sdReadInfo(panel);
    const st = sdState(panel);
    const my = st.myPost;
    const f = (my && my.fields) || {};
    const isSwap = kind === 'swap';
    let subtype = my && my.subtype ? my.subtype : (st.filter !== 'all' ? st.filter : (isSwap ? 'out' : 'have'));
    const showDate = String(info.date || '').slice(0, 10);
    const checkin = f.checkin || showDate;
    const checkout = f.checkout || sdAddDays(showDate, 1);
    const contactType = (my && my.contact_type) || '微信号';
    const contactValue = (my && my.contact_value) || '';
    const subtypeOptions = isSwap ? [['out', '想换出'], ['in', '想换入']] : [['have', '已有房找拼'], ['seek', '没订房一起订']];
    const contactSelect = `<option value="">请选择</option>` + SD_CONTACT_TYPES.map(t => `<option value="${sdEsc(t)}"${t === contactType ? ' selected' : ''}>${sdEsc(t)}</option>`).join('');
    const subtypeHtml = subtypeOptions.map(([v, label]) =>
      `<button type="button" class="sd-choice-btn${v === subtype ? ' is-active' : ''}" data-sd-form-subtype="${v}" aria-pressed="${v === subtype}">${label}</button>`).join('');
    const swapFields = `<div class="sd-form-row">
        <label class="sd-field"><span>现有票档</span><input name="have_tier" maxlength="40" required placeholder="例如：内场 A 区" value="${sdAttr(f.have_tier || '')}" /></label>
        <label class="sd-field"><span>区域 / 排（选填）</span><input name="have_area" maxlength="30" placeholder="例如：5 排" value="${sdAttr(f.have_area || '')}" /></label>
        <label class="sd-field sd-field--sm"><span>张数</span><select name="have_count">${[1, 2, 3, 4].map(n => `<option value="${n}"${Number(f.have_count || 1) === n ? ' selected' : ''}>${n} 张</option>`).join('')}</select></label>
      </div>
      <div class="sd-form-row">
        <label class="sd-field"><span>想换到票档</span><input name="want_tier" maxlength="40" required placeholder="例如：看台 B 区" value="${sdAttr(f.want_tier || '')}" /></label>
        <label class="sd-field"><span>区域（选填）</span><input name="want_area" maxlength="30" placeholder="例如：前排中间" value="${sdAttr(f.want_area || '')}" /></label>
        <label class="sd-field sd-field--sm"><span>张数</span><select name="want_count">${[1, 2, 3, 4].map(n => `<option value="${n}"${Number(f.want_count || 1) === n ? ' selected' : ''}>${n} 张</option>`).join('')}</select></label>
      </div>
      <label class="sd-check"><input type="checkbox" name="price_note"${f.price_note ? ' checked' : ''} /><span>可补差价按票面差（只写规则，不写金额）</span></label>
      <div class="sd-form-hint">只换不卖，不出现价格加价字段；具体差价私下按票面核对。</div>`;
    const roomFields = `<div class="sd-form-row">
        <label class="sd-field"><span>入住日期</span><input type="date" name="checkin" value="${sdAttr(checkin)}" /></label>
        <label class="sd-field"><span>离店日期</span><input type="date" name="checkout" value="${sdAttr(checkout)}" /></label>
      </div>
      <div class="sd-form-row">
        <label class="sd-field"><span>片区 / 地标附近</span><input name="area" maxlength="40" required placeholder="例如：场馆东门 / 地铁口附近" value="${sdAttr(f.area || '')}" /></label>
        <label class="sd-field sd-field--sm"><span>还缺几人</span><select name="people_needed">${[1, 2, 3, 4].map(n => `<option value="${n}"${Number(f.people_needed || 1) === n ? ' selected' : ''}>${n} 人</option>`).join('')}</select></label>
      </div>
      <div class="sd-form-row">
        <label class="sd-field"><span>人均预算下限（元，选填）</span><input type="number" min="0" step="1" inputmode="numeric" name="budget_min" placeholder="例如 150" value="${f.budget_min === 0 || f.budget_min ? sdAttr(f.budget_min) : ''}" /></label>
        <label class="sd-field"><span>人均预算上限（元，选填）</span><input type="number" min="0" step="1" inputmode="numeric" name="budget_max" placeholder="例如 300" value="${f.budget_max === 0 || f.budget_max ? sdAttr(f.budget_max) : ''}" /></label>
      </div>
      <div class="sd-form-hint">公开只写到片区或地标附近；已有房的酒店名、房号只在私下联系时说，不填在备注里。</div>`;
    const html = `<form class="sd-form" id="sd-publish-form" novalidate>
      <div class="sd-sheet-head">
        <div>
          <div class="sd-sheet-title">${my ? '编辑' : '发布'}${sdPanelTitle(kind)}需求</div>
          <div class="sd-sheet-sub">${sdEsc(info.title || '')} · ${sdEsc(showDate)}</div>
        </div>
        <button type="button" class="sd-sheet-close" data-sd-modal-close aria-label="关闭">✕</button>
      </div>
      <div class="sd-form-body">
        <div class="sd-field-label">需求类型</div>
        <div class="sd-choices" data-sd-subtype-group>${subtypeHtml}</div>
        <input type="hidden" name="subtype" value="${sdAttr(subtype)}" />
        ${isSwap ? swapFields : roomFields}
        <label class="sd-field"><span>${isSwap ? '备注（选填，最多 200 字）' : '偏好 / 备注（选填，最多 200 字）'}</span><textarea name="note" maxlength="200" rows="2" placeholder="${isSwap ? '写清可接受的换票范围；不要写手机号、微信号、酒店名或房号' : '作息、是否介意拼床等偏好；不强制填性别；不要写手机号、微信号、酒店名或房号'}">${sdEsc((my && my.note) || '')}</textarea></label>
        <div class="sd-contact-fields">
          <div class="sd-field-label">联系方式（仅提交到后台，不公开展示）</div>
          <div class="sd-form-row">
            <label class="sd-field sd-field--sm"><span>方式</span><select name="contact_type">${contactSelect}</select></label>
            <label class="sd-field"><span>账号 ID</span><input name="contact_value" maxlength="80" required autocomplete="off" placeholder="例如：你的微信号 / 微博 ID" value="${sdAttr(contactValue)}" /></label>
          </div>
          <div class="sd-form-hint">请勿填写手机号、身份证号、转账链接；审核通过后也只有同意联系的人能看到。</div>
        </div>
        <div class="sd-publish-notice">
          <div><strong>发布须知：</strong>不要在备注里写手机号、微信号、酒店房号，写了审核会退回。</div>
          <div><strong>审核红线：</strong>加价转让、求购黄牛票、代抢收费、留外链二维码引流、重复刷屏、与本场无关。</div>
          <div><strong>不提供代抢：</strong>本站不支持代抢 / 代拍，只能用自己的票互换；找票请走官方回流票或候补。</div>
        </div>
        <div class="sd-form-error hidden" data-sd-form-error></div>
      </div>
      <div class="sd-sheet-foot">
        <button type="button" class="sd-btn sd-btn--ghost" data-sd-modal-close>取消</button>
        <button type="submit" class="sd-btn sd-btn--primary">提交审核</button>
      </div>
    </form>`;
    sdFormCtx = { panel, kind, info, subtype };
    const overlay = sdEnsureOverlay('sd-form-modal');
    sdOpenOverlay(overlay, html);
    const form = overlay.querySelector('form');
    form.addEventListener('click', ev => {
      const btn = ev.target.closest ? ev.target.closest('[data-sd-form-subtype]') : null;
      if (!btn) return;
      ev.preventDefault();
      const val = btn.getAttribute('data-sd-form-subtype');
      sdFormCtx.subtype = val;
      form.querySelector('input[name="subtype"]').value = val;
      form.querySelectorAll('[data-sd-form-subtype]').forEach(b => {
        const on = b === btn;
        b.classList.toggle('is-active', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
    });
    form.addEventListener('submit', sdSubmitPublishForm);
  }

  function sdShowFormError(msg) {
    const box = document.querySelector('#sd-form-modal [data-sd-form-error]');
    if (!box) return;
    box.textContent = msg || '';
    box.classList.toggle('hidden', !msg);
  }

  async function sdSubmitPublishForm(ev) {
    ev.preventDefault();
    const form = ev.currentTarget;
    if (form.dataset.submitting === '1' || !sdFormCtx) return;
    const ctx = sdFormCtx;
    const info = ctx.info;
    const kind = ctx.kind;
    const fd = new FormData(form);
    const subtype = ctx.subtype || String(fd.get('subtype') || '');
    const note = String(fd.get('note') || '').trim();
    const contactType = String(fd.get('contact_type') || '').trim();
    const contactValue = String(fd.get('contact_value') || '').trim();
    const w = sdShowWindow(info);
    if (!w || w.start.getTime() <= Date.now()) {
      sdShowFormError('演出已开始或缺少有效开场时间，不能再发布');
      return;
    }
    if (note.length > 200) { sdShowFormError('备注最多 200 字'); return; }
    if (!contactType) { sdShowFormError('请选择联系方式类型'); return; }
    if (contactValue.length < 2) { sdShowFormError('请填写联系方式账号 ID'); return; }
    if (/1[3-9]\d{9}|https?:\/\/|www\./i.test(contactValue)) { sdShowFormError('联系方式请填写账号 ID，不要填写手机号或网址'); return; }
    let fields;
    if (kind === 'swap') {
      const haveTier = String(fd.get('have_tier') || '').trim();
      const wantTier = String(fd.get('want_tier') || '').trim();
      if (!haveTier || !wantTier) { sdShowFormError('请填写现有票档和想换到的票档/区域'); return; }
      fields = {
        have_tier: haveTier,
        have_area: String(fd.get('have_area') || '').trim(),
        have_count: Math.min(4, Math.max(1, Number(fd.get('have_count')) || 1)),
        want_tier: wantTier,
        want_area: String(fd.get('want_area') || '').trim(),
        want_count: Math.min(4, Math.max(1, Number(fd.get('want_count')) || 1)),
        price_note: fd.get('price_note') ? '可补差价按票面差' : ''
      };
    } else {
      const area = String(fd.get('area') || '').trim();
      if (!area) { sdShowFormError('请填写片区或地标附近'); return; }
      const checkin = String(fd.get('checkin') || '').trim();
      const checkout = String(fd.get('checkout') || '').trim();
      if (checkin && checkout && checkin > checkout) { sdShowFormError('离店日期不能早于入住日期'); return; }
      const bminRaw = String(fd.get('budget_min') || '').trim();
      const bmaxRaw = String(fd.get('budget_max') || '').trim();
      const bmin = bminRaw === '' ? null : Math.max(0, Number(bminRaw) || 0);
      const bmax = bmaxRaw === '' ? null : Math.max(0, Number(bmaxRaw) || 0);
      if (bmin !== null && bmax !== null && bmax < bmin) { sdShowFormError('预算上限不能低于下限'); return; }
      fields = {
        checkin, checkout, area,
        people_needed: Math.min(4, Math.max(1, Number(fd.get('people_needed')) || 1)),
        budget_min: bmin, budget_max: bmax
      };
    }
    const riskText = [note, JSON.stringify(fields)].join(' ');
    if (SD_RISK_RE.test(riskText)) {
      sdShowFormError('备注或需求内容包含联系方式、站外引流或违规词，审核会退回，请修改后再提交');
      return;
    }
    if (kind === 'room' && /(酒店|宾馆|民宿|公寓|房号|房间号)/.test(`${note} ${fields.area || ''}`)) {
      sdShowFormError('拼房公开内容只写到片区或地标附近，不要写酒店名或房号，可在私下联系时说');
      return;
    }
    const payload = {
      p_show_id: info.id,
      p_show_title: info.title || '',
      p_show_date: info.date || '',
      p_show_start_at: w.startIso,
      p_show_end_at: w.endIso,
      p_kind: kind,
      p_subtype: subtype,
      p_fields: fields,
      p_note: note,
      p_contact_type: contactType,
      p_contact_value: contactValue,
      p_device_id: sdDeviceId(),
      p_city: info.city || '',
      p_venue: info.venue || '',
      p_existing_id: ctx.panel._sdState && ctx.panel._sdState.myPost ? ctx.panel._sdState.myPost.id : null
    };
    const submitBtn = form.querySelector('button[type="submit"]');
    const oldText = submitBtn ? submitBtn.textContent : '';
    form.dataset.submitting = '1';
    if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = '提交中…'; }
    sdShowFormError('');
    try {
      await sdCall('submit_show_demand', payload);
      sdCloseModal(document.getElementById('sd-form-modal'));
      sdToast('已提交审核，管理员通过后才会公开展示');
      const panel = ctx.panel;
      const st = panel && panel._sdState;
      if (st) { st.filter = 'all'; }
      if (panel && panel.isConnected) sdLoadPanel(panel, { reset: true });
    } catch (e) {
      sdShowFormError(sdFriendlyError(e));
    } finally {
      form.dataset.submitting = '0';
      if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = oldText || '提交审核'; }
    }
  }

  function sdFindPost(panel, postId) {
    const st = panel && panel._sdState;
    return (st && st.items || []).find(p => String(p.id) === String(postId)) || null;
  }
  function sdPostSummary(panel, post) {
    const kind = panel.dataset.demandPanel;
    return `<div class="sd-target-card">
      <div class="sd-card-top"><span class="sd-badge">${sdEsc(sdSubtypeLabel(kind, post.subtype))}</span></div>
      <div class="sd-card-fields">${sdFieldSummary(kind, post.subtype, post.fields)}</div>
      ${post.note ? `<div class="sd-note">${sdEsc(post.note)}</div>` : ''}
    </div>`;
  }

  function sdOpenContactModal(panel, postId) {
    if (!sdRequireLogin()) return;
    const post = sdFindPost(panel, postId);
    if (!post) return;
    const options = SD_CONTACT_TYPES.map(t => `<option value="${sdEsc(t)}">${sdEsc(t)}</option>`).join('');
    const html = `<form class="sd-form" id="sd-contact-form" novalidate>
      <div class="sd-sheet-head">
        <div><div class="sd-sheet-title">想联系对方</div><div class="sd-sheet-sub">对方同意后，双方才互看联系方式</div></div>
        <button type="button" class="sd-sheet-close" data-sd-modal-close aria-label="关闭">✕</button>
      </div>
      <div class="sd-form-body">
        ${sdPostSummary(panel, post)}
        <div class="sd-form-hint">先留下你的联系方式，对方同意后才会把对方的联系方式展示给你；对方不同意时双方都看不到。</div>
        <div class="sd-form-row">
          <label class="sd-field sd-field--sm"><span>你的联系方式</span><select name="contact_type">${options}</select></label>
          <label class="sd-field"><span>账号 ID</span><input name="contact_value" maxlength="80" required autocomplete="off" placeholder="例如：你的微信号 / 微博 ID" /></label>
        </div>
        <label class="sd-field"><span>附言（选填，最多 80 字）</span><input name="message" maxlength="80" placeholder="例如：想按票面差补差价换同区" /></label>
        <div class="sd-form-error hidden" data-sd-form-error></div>
      </div>
      <div class="sd-sheet-foot">
        <button type="button" class="sd-btn sd-btn--ghost" data-sd-modal-close>取消</button>
        <button type="submit" class="sd-btn sd-btn--primary">发送联系申请</button>
      </div>
    </form>`;
    sdContactCtx = { panel, post };
    const overlay = sdEnsureOverlay('sd-contact-modal');
    sdOpenOverlay(overlay, html);
    overlay.querySelector('form').addEventListener('submit', sdSubmitContactForm);
  }

  async function sdSubmitContactForm(ev) {
    ev.preventDefault();
    const form = ev.currentTarget;
    if (form.dataset.submitting === '1' || !sdContactCtx) return;
    const ctx = sdContactCtx;
    const fd = new FormData(form);
    const contactType = String(fd.get('contact_type') || '').trim();
    const contactValue = String(fd.get('contact_value') || '').trim();
    const message = String(fd.get('message') || '').trim();
    const errBox = form.querySelector('[data-sd-form-error]');
    const showErr = msg => { if (errBox) { errBox.textContent = msg; errBox.classList.toggle('hidden', !msg); } };
    if (contactValue.length < 2) { showErr('请填写你的联系方式账号 ID'); return; }
    if (/1[3-9]\d{9}|https?:\/\/|www\./i.test(contactValue)) { showErr('联系方式请填写账号 ID，不要填写手机号或网址'); return; }
    if (SD_RISK_RE.test(message)) { showErr('附言包含联系方式、站外引流或违规词，请修改后再提交'); return; }
    form.dataset.submitting = '1';
    const btn = form.querySelector('button[type="submit"]');
    const oldText = btn ? btn.textContent : '';
    if (btn) { btn.disabled = true; btn.textContent = '发送中…'; }
    showErr('');
    try {
      await sdCall('show_demand_contact_request', {
        p_post_id: ctx.post.id,
        p_device_id: sdDeviceId(),
        p_contact_type: contactType,
        p_contact_value: contactValue,
        p_message: message
      });
      sdCloseModal(document.getElementById('sd-contact-modal'));
      sdToast('已发送联系申请，对方同意后双方互看联系方式');
      const panel = ctx.panel;
      if (panel && panel.isConnected) sdLoadPanel(panel, { silent: true });
    } catch (e) {
      showErr(sdFriendlyError(e));
    } finally {
      form.dataset.submitting = '0';
      if (btn) { btn.disabled = false; btn.textContent = oldText || '发送联系申请'; }
    }
  }

  function sdOpenReportModal(panel, postId) {
    const post = sdFindPost(panel, postId);
    if (!post) return;
    const reasons = ['疑似加价 / 黄牛', '代抢收费', '外链 / 二维码引流', '重复刷屏', '与本场无关', '其他'];
    const html = `<form class="sd-form" id="sd-report-form" novalidate>
      <div class="sd-sheet-head">
        <div><div class="sd-sheet-title">举报这条需求</div><div class="sd-sheet-sub">举报后该需求会先隐藏，等待管理员复核</div></div>
        <button type="button" class="sd-sheet-close" data-sd-modal-close aria-label="关闭">✕</button>
      </div>
      <div class="sd-form-body">
        ${sdPostSummary(panel, post)}
        <div class="sd-field-label">举报原因</div>
        <div class="sd-choices" data-sd-report-reasons>
          ${reasons.map((r, i) => `<button type="button" class="sd-choice-btn${i === 0 ? ' is-active' : ''}" data-sd-report-reason="${sdAttr(r)}" aria-pressed="${i === 0}">${sdEsc(r)}</button>`).join('')}
        </div>
        <input type="hidden" name="reason" value="${sdAttr(reasons[0])}" />
        <label class="sd-field"><span>补充说明（选填，最多 120 字）</span><textarea name="detail" maxlength="120" rows="2" placeholder="可补充具体情况，方便管理员复核"></textarea></label>
        <div class="sd-form-error hidden" data-sd-form-error></div>
      </div>
      <div class="sd-sheet-foot">
        <button type="button" class="sd-btn sd-btn--ghost" data-sd-modal-close>取消</button>
        <button type="submit" class="sd-btn sd-btn--danger">提交举报</button>
      </div>
    </form>`;
    sdReportCtx = { panel, post };
    const overlay = sdEnsureOverlay('sd-report-modal');
    sdOpenOverlay(overlay, html);
    const form = overlay.querySelector('form');
    form.addEventListener('click', ev => {
      const btn = ev.target.closest ? ev.target.closest('[data-sd-report-reason]') : null;
      if (!btn) return;
      ev.preventDefault();
      form.querySelector('input[name="reason"]').value = btn.getAttribute('data-sd-report-reason');
      form.querySelectorAll('[data-sd-report-reason]').forEach(b => {
        const on = b === btn;
        b.classList.toggle('is-active', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
    });
    form.addEventListener('submit', sdSubmitReportForm);
  }

  async function sdSubmitReportForm(ev) {
    ev.preventDefault();
    const form = ev.currentTarget;
    if (form.dataset.submitting === '1' || !sdReportCtx) return;
    const ctx = sdReportCtx;
    const fd = new FormData(form);
    const reason = String(fd.get('reason') || '').trim();
    const detail = String(fd.get('detail') || '').trim();
    const fullReason = detail ? `${reason}：${detail}` : reason;
    const errBox = form.querySelector('[data-sd-form-error]');
    const showErr = msg => { if (errBox) { errBox.textContent = msg; errBox.classList.toggle('hidden', !msg); } };
    form.dataset.submitting = '1';
    const btn = form.querySelector('button[type="submit"]');
    const oldText = btn ? btn.textContent : '';
    if (btn) { btn.disabled = true; btn.textContent = '提交中…'; }
    showErr('');
    try {
      await sdCall('report_show_demand', { p_post_id: ctx.post.id, p_device_id: sdDeviceId(), p_reason: fullReason });
      sdCloseModal(document.getElementById('sd-report-modal'));
      sdToast('已举报并隐藏，等待管理员复核');
      const panel = ctx.panel;
      if (panel && panel.isConnected) sdLoadPanel(panel, { silent: true });
    } catch (e) {
      showErr(sdFriendlyError(e));
    } finally {
      form.dataset.submitting = '0';
      if (btn) { btn.disabled = false; btn.textContent = oldText || '提交举报'; }
    }
  }

  // ---------- 面板交互（全局委托） ----------
  async function sdOnActionClick(ev) {
    const btn = ev.target && ev.target.closest ? ev.target.closest('[data-sd-action]') : null;
    if (!btn) return;
    const panel = sdPanelFor(btn);
    if (!panel) return;
    const action = btn.getAttribute('data-sd-action');
    if (action === 'publish') {
      ev.preventDefault();
      sdOpenFormModal(panel);
    } else if (action === 'retry') {
      ev.preventDefault();
      const st = sdState(panel);
      st.error = '';
      st.loading = true;
      sdRenderPanel(panel);
      sdLoadPanel(panel);
    } else if (action === 'filter') {
      ev.preventDefault();
      const st = sdState(panel);
      const val = btn.getAttribute('data-sd-subtype') || 'all';
      if (st.filter === val) return;
      st.filter = val;
      st.items = [];
      st.total = 0;
      st.contactView = {};
      sdRenderPanel(panel);
      sdLoadPanel(panel, { reset: true });
    } else if (action === 'more') {
      ev.preventDefault();
      sdLoadPanel(panel, { more: true, silent: true });
    } else if (action === 'contact') {
      ev.preventDefault();
      if (!sdRequireLogin()) return;
      const postId = btn.getAttribute('data-post-id');
      const go = () => sdOpenContactModal(panel, postId);
      if (typeof window.openTradeRiskModal === 'function') window.openTradeRiskModal({ kind: 'contact', onConfirm: go });
      else go();
    } else if (action === 'report') {
      ev.preventDefault();
      sdOpenReportModal(panel, btn.getAttribute('data-post-id'));
    } else if (action === 'show-contact') {
      ev.preventDefault();
      if (!sdRequireLogin()) return;
      const postId = btn.getAttribute('data-post-id');
      try {
        const data = await sdCall('show_demand_get_contact', { p_post_id: postId, p_device_id: sdDeviceId() });
        const st = sdState(panel);
        st.contactView = st.contactView || {};
        st.contactView[postId] = data || {};
        sdRenderPanel(panel);
      } catch (e) {
        sdToast(sdFriendlyError(e), true);
      }
    } else if (action === 'respond') {
      ev.preventDefault();
      const reqId = btn.getAttribute('data-request-id');
      const accept = btn.getAttribute('data-accept') === '1';
      const old = btn.textContent;
      btn.disabled = true;
      try {
        await sdCall('show_demand_respond_contact', { p_request_id: reqId, p_device_id: sdDeviceId(), p_accept: accept });
        sdToast(accept ? '已同意，双方现在可以互看联系方式' : '已婉拒该联系申请');
        if (panel.isConnected) sdLoadPanel(panel, { silent: true });
      } catch (e) {
        btn.disabled = false;
        btn.textContent = old;
        sdToast(sdFriendlyError(e), true);
      }
    }
  }

  const SD_ADMIN_PROXY_TIMEOUT_MS = 30000;
  async function sdAdminProxyFetch(url, options) {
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
      }, SD_ADMIN_PROXY_TIMEOUT_MS);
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

  async function sdAdminProxyRpc(fnName, params) {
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
    const reply = await sdAdminProxyFetch('/api/admin-rpc', {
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

  // ---------- 管理员审核台 ----------
  async function sdAdminRpc(fnName, params) {
    if (typeof feedbackAdminRpc === 'function') return feedbackAdminRpc(fnName, params || {});
    return sdAdminProxyRpc(fnName, params || {});
  }

  function sdAdminSubtypeCount(counts, tab) {
    if (!counts) return 0;
    return Number(counts[tab] || 0);
  }

  function sdAdminCardHtml(kind, p) {
    const reports = Array.isArray(p.reports) ? p.reports : [];
    const status = String(p.status || 'pending');
    const expired = p.show_end_at && new Date(p.show_end_at).getTime() < Date.now();
    const actions = [];
    if (status === 'pending' || status === 'hidden' || status === 'rejected') {
      actions.push(`<button type="button" class="sd-btn sd-btn--primary" data-sd-admin-action="review" data-id="${sdEsc(p.id)}" data-act="approve">${status === 'rejected' ? '改判通过' : '通过'}</button>`);
    }
    if (status === 'pending' || status === 'hidden') {
      actions.push(`<button type="button" class="sd-btn sd-btn--ghost" data-sd-admin-action="review" data-id="${sdEsc(p.id)}" data-act="reject">驳回</button>`);
    }
    if (status === 'approved') {
      actions.push(`<button type="button" class="sd-btn sd-btn--ghost" data-sd-admin-action="review" data-id="${sdEsc(p.id)}" data-act="hide">下架</button>`);
    }
    actions.push(`<button type="button" class="sd-btn sd-btn--ghost" data-sd-admin-action="ban" data-device="${sdAttr(p.owner_device_id || '')}">封禁发布</button>`);
    actions.push(`<button type="button" class="sd-btn sd-btn--danger" data-sd-admin-action="delete" data-id="${sdEsc(p.id)}">删除</button>`);
    return `<div class="sd-admin-card is-${sdEsc(status)}">
      <div class="sd-admin-card-top">
        <div class="sd-admin-badges">
          <span class="sd-status ${sdStatusClass(status, false)}">${sdEsc(sdStatusLabel(status, false))}${expired ? ' · 已过期' : ''}</span>
          <span class="sd-badge">${sdEsc(sdPanelTitle(kind))} · ${sdEsc(sdSubtypeLabel(kind, p.subtype))}</span>
        </div>
        <span class="sd-card-time">${sdEsc(sdFmtTime(p.created_at))}</span>
      </div>
      <div class="sd-admin-show">${sdEsc(p.show_title || '')}${p.show_date ? ` · ${sdEsc(p.show_date)}` : ''}${p.city ? ` · ${sdEsc(p.city)}` : ''}${p.venue ? ` · ${sdEsc(p.venue)}` : ''}</div>
      <div class="sd-card-fields">${sdFieldSummary(kind, p.subtype, p.fields)}</div>
      ${p.note ? `<div class="sd-note">${sdEsc(p.note)}</div>` : ''}
      <div class="sd-admin-contact">联系方式（仅后台）：${sdEsc(p.contact_type || '')} · <strong>${sdEsc(p.contact_value || '')}</strong></div>
      <div class="sd-admin-owner">发布设备：${sdEsc(String(p.owner_device_id || '').slice(0, 14))}…</div>
      ${reports.length ? `<div class="sd-admin-reports">被举报 ${reports.length} 次：${reports.map(r => sdEsc(r.reason || '未填原因')).join('；')}</div>` : ''}
      ${p.admin_note ? `<div class="sd-admin-note">审核备注：${sdEsc(p.admin_note)}</div>` : ''}
      <div class="sd-admin-actions">${actions.join('')}</div>
    </div>`;
  }

  function sdRenderAdmin() {
    const root = document.getElementById('show-demand-admin-root');
    if (!root) return;
    const st = sdAdminState;
    const data = st.data || {};
    const counts = data.counts || {};
    const trialOpen = Boolean(data.trial_open);
    const tabs = [['pending', '待审核'], ['approved', '已通过'], ['reported', '被举报'], ['rejected', '已驳回'], ['all', '全部']];
    const items = Array.isArray(data.items) ? data.items : [];
    const body = st.loading && !data.items
      ? sdSkeletonHtml(3, 'admin')
      : st.error
        ? `<div class="sd-empty is-error sd-empty-state"><span class="sd-empty-ic">${sdIconSvg('swap')}</span><span class="sd-empty-text">${sdEsc(st.error)}</span><button type="button" class="sd-btn sd-btn--ghost" data-sd-admin-action="refresh">重试</button></div>`
        : !items.length
          ? sdEmptyHtml('swap', '当前分类没有需求', '<button type="button" class="sd-btn sd-btn--ghost" data-sd-admin-action="refresh">刷新</button>')
          : items.map(p => sdAdminCardHtml(p.kind || 'swap', p)).join('');
    root.innerHTML = `<div class="sd-admin">
      <div class="sd-admin-top">
        <div>
          <div class="sd-admin-title">换票拼房审核</div>
          <div class="sd-admin-sub">先审后发；被举报需求自动隐藏待复核；未通过的前端完全不可见。审核红线：加价转让、求购黄牛票、代抢收费、外链二维码引流、重复刷屏、与本场无关。</div>
        </div>
        <div class="sd-admin-top-actions">
          <span class="sd-trial-state ${trialOpen ? 'is-open' : ''}">${trialOpen ? '访客开放中' : '管理员试用中'}</span>
          <button type="button" class="sd-btn ${trialOpen ? 'sd-btn--ghost' : 'sd-btn--primary'}" data-sd-admin-action="toggle-trial" data-open="${trialOpen ? '0' : '1'}">${trialOpen ? '关闭访客入口' : '开放给访客'}</button>
          <button type="button" class="sd-btn sd-btn--ghost" data-sd-admin-action="refresh">刷新</button>
        </div>
      </div>
      <div class="sd-admin-tabs nav-segment" role="tablist" aria-label="换票拼房审核分类">
        ${tabs.map(([tab, label]) => `<button type="button" class="sd-seg-btn${st.tab === tab ? ' is-active' : ''}" data-sd-admin-tab="${tab}" role="tab" aria-selected="${st.tab === tab}">${label} (${sdAdminSubtypeCount(counts, tab)})</button>`).join('')}
      </div>
      <div class="sd-admin-list">${body}</div>
    </div>`;
    try { if (typeof window.refreshSegmentedThumbs === 'function') window.refreshSegmentedThumbs(); } catch (e) { /* ignore */ }
  }

  window.showDemandAdminLoad = async function (tab) {
    if (tab) sdAdminState.tab = tab;
    sdAdminState.loading = true;
    sdAdminState.error = '';
    sdRenderAdmin();
    try {
      const data = await sdAdminRpc('admin_list_show_demands', { p_tab: sdAdminState.tab, p_limit: 100 });
      sdAdminState.data = data || { counts: {}, items: [] };
      if (typeof data.trial_open === 'boolean') sdConfig.trial_open = data.trial_open;
      const pending = Number((sdAdminState.data.counts || {}).pending || 0);
      const tabBtn = document.querySelector('#admin-console-tabs [data-admin-tab="demand"]');
      if (tabBtn) tabBtn.innerHTML = `换票拼房审核${pending ? ` <span class="admin-pending-badge">${pending}</span>` : ''}`;
    } catch (e) {
      sdAdminState.error = sdFriendlyError(e);
    } finally {
      sdAdminState.loading = false;
      sdRenderAdmin();
    }
  };

  async function sdOnAdminClick(ev) {
    const tabBtn = ev.target && ev.target.closest ? ev.target.closest('[data-sd-admin-tab]') : null;
    if (tabBtn) {
      ev.preventDefault();
      window.showDemandAdminLoad(tabBtn.getAttribute('data-sd-admin-tab'));
      return;
    }
    const btn = ev.target && ev.target.closest ? ev.target.closest('[data-sd-admin-action]') : null;
    if (!btn) return;
    ev.preventDefault();
    const action = btn.getAttribute('data-sd-admin-action');
    if (action === 'refresh') {
      window.showDemandAdminLoad();
    } else if (action === 'toggle-trial') {
      const willOpen = btn.getAttribute('data-open') === '1';
      const ok = await sdConfirm(willOpen ? '开放后访客将看到换票拼房入口并可使用。确认开放？' : '关闭后访客入口隐藏，接口也会拦截访客请求。确认关闭？', willOpen ? '开放给访客' : '关闭访客入口');
      if (!ok) return;
      btn.disabled = true;
      try {
        const res = await sdAdminRpc('admin_set_show_demand_trial', { p_open: willOpen });
        sdConfig.trial_open = Boolean(res && res.trial_open);
        sdToast(willOpen ? '已开放给访客' : '已切回管理员试用');
        if (sdAdminState.data) sdAdminState.data.trial_open = sdConfig.trial_open;
        sdRenderAdmin();
        try { if (typeof renderTourCards === 'function') renderTourCards(); } catch (e) { /* ignore */ }
      } catch (e) {
        btn.disabled = false;
        sdToast(sdFriendlyError(e), true);
      }
    } else if (action === 'review') {
      const id = btn.getAttribute('data-id');
      const act = btn.getAttribute('data-act');
      let reason = '';
      if (act === 'reject' || act === 'hide') {
        try { reason = window.prompt(act === 'reject' ? '驳回原因（选填）：' : '下架原因（选填）：') || ''; } catch (e) { reason = ''; }
      }
      btn.disabled = true;
      try {
        await sdAdminRpc('admin_review_show_demand', { p_id: id, p_action: act, p_reason: reason });
        sdToast(act === 'approve' ? '已通过，公开列表会实时出现' : act === 'reject' ? '已驳回' : '已下架');
        window.showDemandAdminLoad();
      } catch (e) {
        btn.disabled = false;
        sdToast(sdFriendlyError(e), true);
      }
    } else if (action === 'delete') {
      const id = btn.getAttribute('data-id');
      const ok = await sdConfirm('确认删除这条需求？删除后不可恢复。', '删除');
      if (!ok) return;
      btn.disabled = true;
      try {
        await sdAdminRpc('admin_delete_show_demand', { p_id: id });
        sdToast('已删除');
        window.showDemandAdminLoad();
      } catch (e) {
        btn.disabled = false;
        sdToast(sdFriendlyError(e), true);
      }
    } else if (action === 'ban') {
      const device = btn.getAttribute('data-device');
      if (!device) return;
      const ok = await sdConfirm('确认封禁该账号发布换票拼房，并下架其当前需求？', '封禁发布');
      if (!ok) return;
      btn.disabled = true;
      try {
        await sdAdminRpc('admin_ban_show_demand_device', { p_device_id: device, p_reason: '管理员审核封禁' });
        const rows = (sdAdminState.data && sdAdminState.data.items) || [];
        rows.filter(r => String(r.owner_device_id) === String(device)).forEach(() => {});
        sdToast('已封禁该账号发布');
        window.showDemandAdminLoad();
      } catch (e) {
        btn.disabled = false;
        sdToast(sdFriendlyError(e), true);
      }
    }
  }

  function sdConfirm(message, okText) {
    return new Promise(resolve => {
      try {
        if (typeof confirmModal === 'function') {
          Promise.resolve(confirmModal(message, { okText: okText || '确认', danger: false })).then(v => resolve(Boolean(v))).catch(() => resolve(false));
          return;
        }
      } catch (e) { /* ignore */ }
      try { resolve(Boolean(window.confirm(message))); } catch (e) { resolve(false); }
    });
  }

  function sdInit() {
    document.addEventListener('click', ev => {
      if (ev.target.closest && ev.target.closest('[data-sd-admin-tab], [data-sd-admin-action]')) {
        sdOnAdminClick(ev);
        return;
      }
      if (ev.target.closest && ev.target.closest('[data-sd-action]')) {
        sdOnActionClick(ev);
      }
    });
    sdLoadConfig();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', sdInit);
  else sdInit();
})();