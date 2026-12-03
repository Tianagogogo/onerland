// ================= 📈 站点访问统计（自建 · 隐私最小化） =================
// 写入：oner_track_view(path, event, ref, visitor) —— 只记栏目/事件/来源域名/匿名随机 ID/时间
// 读取：oner_view_stats(days) —— 只返回聚合结果，不返回任何明细
// 建表脚本：supabase/setup_site_views.sql（在 Supabase SQL Editor 执行一次即可）

(function () {
  const VISITOR_KEY = 'onerland_visitor_v1';
  const PANEL_ID = 'analytics-panel';
  const LABELS = {
    home: '首页', shows: '演出', chant: '应援', daily: '物料', footprint: '足迹', stats: '数据面板',
    page_view: '页面浏览',
    travel_open: '出行比价', checkin_open: '同款打卡', venue_exp_open: '场馆体验',
    buddy_open: '找搭子', seat_open: '抢票统计', traffic_open: '交通指南',
    poster_open: '海报大图', ticket_gen: '票夹生成', almanac_open: '今日黄历'
  };

  // 仅管理员（授权邮箱登录 或 管理员密码解锁，任一即可）才能看统计
  function adminGate() {
    try {
      return (typeof canEditContent === 'function') ? Boolean(canEditContent()) : false;
    } catch (e) { return false; }
  }

  function visitorId() {
    try {
      let id = localStorage.getItem(VISITOR_KEY);
      if (!id) {
        id = 'v_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
        localStorage.setItem(VISITOR_KEY, id);
      }
      return id;
    } catch (e) { return null; }
  }

  // 登录用户单独用账号哈希上报，后台才能区分「匿名 UV」和「登录 UV」
  const ACCOUNT_PREFIX = 'a_';
  let accountVisitorCache = { account: '', id: '' };

  function fallbackHash(text) {
    let h = 2166136261;
    for (let i = 0; i < text.length; i += 1) {
      h ^= text.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(16).padStart(8, '0') + text.length.toString(16);
  }

  async function accountVisitorId(accountKey) {
    if (accountVisitorCache.account === accountKey && accountVisitorCache.id) {
      return accountVisitorCache.id;
    }
    let hash = '';
    try {
      const bytes = new TextEncoder().encode('onerland|' + accountKey);
      const digest = await crypto.subtle.digest('SHA-256', bytes);
      hash = Array.from(new Uint8Array(digest))
        .slice(0, 16)
        .map(b => b.toString(16).padStart(2, '0'))
        .join('');
    } catch (e) {
      hash = fallbackHash('onerland|' + accountKey);
    }
    const id = ACCOUNT_PREFIX + hash;
    accountVisitorCache = { account: accountKey, id };
    return id;
  }

  async function visitorForTrack() {
    try {
      const accountKey = (typeof getAccountKey === 'function') ? getAccountKey() : '';
      if (accountKey) return await accountVisitorId(accountKey);
    } catch (e) { /* 登录态读取失败就退回匿名 */ }
    return visitorId();
  }

  function currentTab() {
    const active = document.querySelector('#top-tab-home.nav-pill-active, [id^="top-tab-"].nav-pill-active');
    if (active) return (active.id || '').replace('top-tab-', '');
    return 'home';
  }

  function apiBase() {
    return (typeof SUPABASE_URL === 'string' && SUPABASE_URL) ? SUPABASE_URL : '';
  }

  async function rpc(name, body) {
    const base = apiBase();
    if (!base) throw new Error('no supabase');
    const ctrl = (typeof AbortController === 'function') ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), 8000) : null;
    try {
      const res = await fetch(`${base}/rest/v1/rpc/${name}`, {
        method: 'POST',
        headers: (typeof SB_HEADERS !== 'undefined') ? SB_HEADERS : { 'Content-Type': 'application/json' },
        body: JSON.stringify(body || {}),
        signal: ctrl ? ctrl.signal : undefined
      });
      if (!res.ok) throw new Error(`${name} ${res.status}`);
      const text = await res.text();
      return text ? JSON.parse(text) : null;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  // 同一会话内同一事件 10 秒只报一次，减少无效请求
  const lastSent = new Map();
  // 本机/局域网预览、以及管理员自己解锁后的浏览，一律不计入统计
  function shouldSkipTrack() {
    try {
      if (location.protocol === 'file:') return true;
      const host = String(location.hostname || '').toLowerCase();
      if (!host || host === 'localhost' || host === '127.0.0.1' || host === '0.0.0.0' || host === '[::1]') return true;
      if (host.endsWith('.local') || host.endsWith('.test') || host.endsWith('.localhost')) return true;
      if (/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host)) return true;
      if (adminGate()) return true;
    } catch (e) { /* 判断失败就按正常统计处理 */ }
    return false;
  }

  function track(event, path) {
    try {
      if (shouldSkipTrack()) return;
      const p = String(path || currentTab()).slice(0, 64);
      const e = String(event || 'page_view').slice(0, 48);
      const key = p + '|' + e;
      const now = Date.now();
      if (now - (lastSent.get(key) || 0) < 10000) return;
      lastSent.set(key, now);
      let ref = '';
      try { ref = document.referrer ? new URL(document.referrer).hostname : ''; } catch (err) { ref = ''; }
      visitorForTrack()
        .then(visitor => rpc('oner_track_view', { p_path: p, p_event: e, p_ref: ref, p_visitor: visitor }))
        .catch(() => {});
    } catch (e) { /* 统计永不影响页面 */ }
  }
  window.trackSiteEvent = track;

  // ---------- 埋点：栏目切换 + 卡片快捷入口 ----------
  function hookTabSwitch() {
    if (typeof window.switchMainTab !== 'function' || window.switchMainTab.__tracked) return;
    const original = window.switchMainTab;
    const wrapped = function (tabId) {
      const out = original.apply(this, arguments);
      track('page_view', tabId);
      return out;
    };
    wrapped.__tracked = true;
    window.switchMainTab = wrapped;
  }

  const CLICK_MAP = [
    ['[data-travel-btn]', 'travel_open'],
    ['[data-checkin-btn]', 'checkin_open'],
    ['[data-tl-action="travel"]', 'travel_open'],
    ['[data-tl-action="checkin"]', 'checkin_open'],
    ['[data-tl-action="traffic"]', 'traffic_open'],
    ['[data-tour-toggle^="vexp-"]', 'venue_exp_open'],
    ['[data-tour-toggle^="buddy-"]', 'buddy_open'],
    ['[data-footer-tab="venue"]', 'venue_exp_open'],
    ['[data-footer-tab="buddy"]', 'buddy_open'],
    ['[data-footer-tab="seats"]', 'seat_open'],
    ['[data-footer-tab="traffic"]', 'traffic_open'],
    ['[data-poster-history]', 'poster_open'],
    ['.poster-square-box img', 'poster_open']
  ];

  document.addEventListener('click', (ev) => {
    const target = ev.target;
    if (!target || !target.closest) return;
    for (const [sel, name] of CLICK_MAP) {
      const hit = target.closest(sel);
      if (hit) { track(name); return; }
    }
  }, true);

  // ---------- 面板 ----------
  function fmt(n) { return (Number(n) || 0).toLocaleString('zh-CN'); }
  function label(key) { return LABELS[key] || key; }

  function barChart(daily) {
    const rows = Array.isArray(daily) ? daily : [];
    const max = Math.max(1, ...rows.map(r => Number(r.pv) || 0));
    return `<div class="an-chart">${rows.map(r => {
      const h = Math.max(3, Math.round((Number(r.pv) || 0) / max * 100));
      const d = String(r.day || '').slice(5);
      const split = r.login_uv != null
        ? ` · 登录 UV ${r.login_uv} · 匿名 UV ${r.anon_uv}`
        : '';
      return `<div class="an-bar-wrap" title="${r.day} · PV ${r.pv} · UV ${r.uv}${split}">
        <span class="an-bar-value">${r.pv}</span>
        <div class="an-bar" style="height:${h}%"></div>
        <span class="an-bar-day">${d}</span>
      </div>`;
    }).join('')}</div>`;
  }

  function rankList(list, keyName, withUv) {
    const rows = Array.isArray(list) ? list : [];
    if (!rows.length) return '<p class="an-empty">暂无数据</p>';
    const max = Math.max(1, ...rows.map(r => Number(r.pv) || 0));
    return `<ul class="an-rank">${rows.map((r, i) => {
      const w = Math.max(4, Math.round((Number(r.pv) || 0) / max * 100));
      return `<li>
        <span class="an-rank-no">${i + 1}</span>
        <span class="an-rank-label" title="${r.key}">${label(r.key)}</span>
        <span class="an-rank-track"><i style="width:${w}%"></i></span>
        <span class="an-rank-num">${fmt(r.pv)}${withUv && r.uv != null ? ` <em>/${fmt(r.uv)}人</em>` : ''}</span>
      </li>`;
    }).join('')}</ul>`;
  }

  function ensurePanel() {
    let el = document.getElementById(PANEL_ID);
    if (el) return el;
    el = document.createElement('div');
    el.id = PANEL_ID;
    el.className = 'fixed inset-0 z-[70] hidden bg-slate-900/40 backdrop-blur-sm p-3 sm:p-6 flex items-start sm:items-center justify-center';
    el.onclick = (ev) => { if (ev.target === el) closeAnalyticsPanel(); };
    el.innerHTML = `<div class="chronicle-card bg-white rounded-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
      <div class="an-head">
        <div>
          <h3>📈 访问统计</h3>
          <p>只看聚合数据：栏目/功能点击、来源域名。不记录 IP；登录用户仅上报不可逆账号哈希。</p>
        </div>
        <div class="an-head-actions">
          <button type="button" class="tour-action-btn" data-an-range="7" onclick="loadAnalytics(7)">近 7 天</button>
          <button type="button" class="tour-action-btn" data-an-range="30" onclick="loadAnalytics(30)">近 30 天</button>
          <button type="button" class="an-close" onclick="closeAnalyticsPanel()" aria-label="关闭">×</button>
        </div>
      </div>
      <div id="an-body" class="an-body"><p class="an-empty">加载中…</p></div>
    </div>`;
    document.body.appendChild(el);
    return el;
  }

  function kpiCard(title, pv, uv, loginUv, anonUv) {
    const split = (loginUv != null || anonUv != null)
      ? `匿名 ${fmt(anonUv || 0)} · 登录 ${fmt(loginUv || 0)}`
      : `独立访客 ${fmt(uv)}`;
    return `<div class="an-kpi">
      <span class="an-kpi-title">${title}</span>
      <strong class="an-kpi-num">${fmt(pv)}</strong>
      <span class="an-kpi-sub">${split}</span>
    </div>`;
  }

  function render(data) {
    const body = document.getElementById('an-body');
    if (!body) return;
    if (!data) {
      body.innerHTML = '<p class="an-empty">还没有统计数据，先从下方入口逛两下试试～</p>';
      return;
    }
    body.innerHTML = `
      <div class="an-kpi-grid">
        ${kpiCard('今日', data.today_pv, data.today_uv, data.today_login_uv, data.today_anon_uv)}
        ${kpiCard(`近 ${data.days} 天`, data.range_pv, data.range_uv, data.range_login_uv, data.range_anon_uv)}
        ${kpiCard('累计', data.total_pv, data.total_uv, data.total_login_uv, data.total_anon_uv)}
      </div>
      <p class="an-note">匿名 UV 按浏览器去重；登录 UV 按账号哈希去重，跨设备算同一人。登录前后会各计一次。</p>
      <section class="an-block">
        <h4>每日访问趋势</h4>
        ${barChart(data.daily)}
      </section>
      <div class="an-two-col">
        <section class="an-block">
          <h4>热门栏目</h4>
          ${rankList(data.top_pages, 'path', true)}
        </section>
        <section class="an-block">
          <h4>功能点击</h4>
          ${rankList(data.top_events, 'event', false)}
        </section>
      </div>
      <section class="an-block">
        <h4>访问来源</h4>
        ${rankList(data.top_refs, 'ref', false)}
      </section>`;
  }

  window.loadAnalytics = async function (days) {
    const body = document.getElementById('an-body');
    if (body) body.innerHTML = '<p class="an-empty">加载中…</p>';
    document.querySelectorAll('[data-an-range]').forEach(b => {
      b.classList.toggle('is-active', Number(b.dataset.anRange) === Number(days || 7));
    });
    try {
      const data = await rpc('oner_view_stats', { p_days: Number(days) || 7 });
      render(data);
    } catch (e) {
      if (body) body.innerHTML = `<p class="an-empty an-error">统计表还没建好。<br>请在 Supabase → SQL Editor 执行 <code>supabase/setup_site_views.sql</code>，然后刷新本页。</p>`;
    }
  };

  window.openAnalyticsPanel = function (days) {
    if (!adminGate()) {
      if (typeof showToast === 'function') showToast('访问统计仅管理员可见', 'error');
      return;
    }
    const el = ensurePanel();
    el.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
    loadAnalytics(days || 7);
  };

  window.closeAnalyticsPanel = function () {
    const el = document.getElementById(PANEL_ID);
    if (el) el.classList.add('hidden');
    document.body.style.overflow = '';
  };

  // ---------- 入口按钮 ----------
  function mountEntry() {
    if (!adminGate()) {
      const stale = document.getElementById('analytics-entry-btn');
      if (stale) stale.remove();
      return;
    }
    const actions = document.querySelector('.header-actions');
    if (!actions || document.getElementById('analytics-entry-btn')) return;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'analytics-entry-btn';
    btn.className = 'tour-action-btn header-unified-btn';
    btn.title = '访问统计（仅管理员可见）';
    btn.setAttribute('aria-label', '访问统计');
    btn.textContent = '📈 数据';
    btn.onclick = () => window.openAnalyticsPanel(7);
    actions.appendChild(btn);
  }

  function watchAuthState() {
    const btn = document.getElementById('user-auth-btn');
    if (btn && typeof MutationObserver === 'function') {
      try {
        new MutationObserver(() => mountEntry())
          .observe(btn, { childList: true, characterData: true, subtree: true, attributes: true });
      } catch (e) { /* ignore */ }
    }
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') mountEntry();
    });
    if (typeof window.updateAuthButtonUI === 'function' && !window.updateAuthButtonUI.__anWrapped) {
      const original = window.updateAuthButtonUI;
      const wrapped = function () {
        const out = original.apply(this, arguments);
        mountEntry();
        return out;
      };
      wrapped.__anWrapped = true;
      window.updateAuthButtonUI = wrapped;
    }
  }

  function boot() {
    hookTabSwitch();
    mountEntry();
    watchAuthState();
    track('page_view', currentTab());
    if (location.hash === '#stats') window.openAnalyticsPanel(7);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
  window.addEventListener('load', () => { hookTabSwitch(); mountEntry(); });
})();
