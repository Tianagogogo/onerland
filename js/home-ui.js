// ================= 首页 v5 管理员试用（访客保持现站；入口与直调均拦截） =================
const HOME_V5_TRIAL_KEY = 'onerland_home_v5_admin_trial_v1';
const homeV5ChromeState = {
  active: false,
  quickOrigParent: null,
  quickOrigNext: null,
  allOrigParent: null,
  allOrigNext: null,
  movedButtons: [],
  titleOldText: '',
  subOldText: '',
  allOldText: '',
  toggleBtn: null,
  adminToolsEl: null,
  adminToolsMoved: false
};

function homeV5AdminAllowed() {
  return Boolean(typeof AppState !== 'undefined' && AppState && (AppState.isAdmin || AppState.isAdminPasswordVerified));
}

function homeV5TrialStored() {
  try { return localStorage.getItem(HOME_V5_TRIAL_KEY); } catch (e) { return ''; }
}

function isHomeV5TrialEnabled() {
  if (!homeV5AdminAllowed()) return false;
  if (typeof isToolMode === 'function' && isToolMode()) return false;
  return homeV5TrialStored() !== '0';
}

function homeV5Toast(msg) {
  if (typeof showToast === 'function') showToast(msg);
}

function openHomeV5Preview() {
  if (!homeV5AdminAllowed()) {
    homeV5Toast('首页 v5 仅管理员可试用');
    return false;
  }
  try { localStorage.setItem(HOME_V5_TRIAL_KEY, '1'); } catch (e) { /* ignore */ }
  renderHomeDashboard();
  homeV5Toast('已进入首页 v5 管理员试用');
  return true;
}

function closeHomeV5Preview() {
  if (!homeV5AdminAllowed()) return false;
  try { localStorage.setItem(HOME_V5_TRIAL_KEY, '0'); } catch (e) { /* ignore */ }
  renderHomeDashboard();
  homeV5Toast('已切回现站首页');
  return true;
}

function toggleHomeV5Trial() {
  if (!homeV5AdminAllowed()) {
    homeV5Toast('首页 v5 仅管理员可试用');
    return false;
  }
  return isHomeV5TrialEnabled() ? closeHomeV5Preview() : openHomeV5Preview();
}

// 直调 URL 入口：非管理员直接拦截并清理参数，不进入 v5；管理员可用 ?home_v5=0 退出试用
function guardHomeV5UrlEntry() {
  try {
    const url = new URL(window.location.href);
    if (!url.searchParams.has('home_v5')) return;
    const raw = url.searchParams.get('home_v5');
    if (homeV5AdminAllowed()) {
      if (raw === '0') {
        localStorage.setItem(HOME_V5_TRIAL_KEY, '0');
        url.searchParams.delete('home_v5');
        window.history.replaceState(null, '', url.pathname + (url.search || '') + (url.hash || ''));
        return;
      }
      localStorage.setItem(HOME_V5_TRIAL_KEY, '1');
      return;
    }
    url.searchParams.delete('home_v5');
    const next = url.pathname + (url.search || '') + (url.hash || '');
    window.history.replaceState(null, '', next);
    homeV5Toast('首页 v5 仅管理员可试用');
  } catch (e) { /* ignore */ }
}

function homeV5AssistantIcon(key) {
  const map = {
    bot: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="8" width="16" height="12" rx="3"/><path d="M12 4v4M9 13h.01M15 13h.01M9 17h6"/></svg>',
    crystal: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="11" r="6"/><path d="M12 21h.01M5 21h14M12 2v1"/></svg>',
    bag: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9a6 6 0 0 1 12 0v11H6Z"/><path d="M9 9V7a3 3 0 0 1 6 0v2M6 14h12"/></svg>'
  };
  return map[key] || '';
}

function syncHomeV5Chrome() {
  const on = isHomeV5TrialEnabled();
  document.body.classList.toggle('home-v5-active', on);
  const quick = document.getElementById('home-quick-tools-mobile');
  const block = document.getElementById('home-timeline-block');
  const header = block ? block.querySelector('.micro-timeline-header') : null;
  const headRow = header ? header.querySelector('.micro-timeline-head-row') : null;
  const allBtn = header ? header.querySelector('.micro-timeline-all-btn') : null;
  const titleEl = header ? header.querySelector('.micro-timeline-head-main h2') : null;
  const subEl = header ? header.querySelector('.micro-timeline-head-sub') : null;

  if (!on) {
    if (homeV5ChromeState.active) {
      // 还原 DOM 位置与原有文案，访客/旧版完全保持现站
      if (allBtn && homeV5ChromeState.allOrigParent) {
        const ref = homeV5ChromeState.allOrigNext && homeV5ChromeState.allOrigNext.parentNode === homeV5ChromeState.allOrigParent ? homeV5ChromeState.allOrigNext : null;
        homeV5ChromeState.allOrigParent.insertBefore(allBtn, ref);
      }
      homeV5ChromeState.movedButtons.forEach(item => {
        const el = item.el;
        const parent = item.parent;
        if (!el || !parent) return;
        const ref = item.next && item.next.parentNode === parent ? item.next : null;
        parent.insertBefore(el, ref);
        if (item.oldHtml != null) el.innerHTML = item.oldHtml;
        el.classList.remove('home-v5-assistant-pill');
      });
      homeV5ChromeState.movedButtons = [];
      if (quick && homeV5ChromeState.quickOrigParent) {
        const ref = homeV5ChromeState.quickOrigNext && homeV5ChromeState.quickOrigNext.parentNode === homeV5ChromeState.quickOrigParent ? homeV5ChromeState.quickOrigNext : null;
        homeV5ChromeState.quickOrigParent.insertBefore(quick, ref);
      }
      quick && quick.classList.remove('home-v5-assistant-row');
      if (titleEl && homeV5ChromeState.titleOldText) titleEl.textContent = homeV5ChromeState.titleOldText;
      if (subEl && homeV5ChromeState.subOldText) subEl.textContent = homeV5ChromeState.subOldText;
      if (allBtn && homeV5ChromeState.allOldText) allBtn.textContent = homeV5ChromeState.allOldText;
      if (homeV5ChromeState.adminToolsEl) homeV5ChromeState.adminToolsEl.classList.remove('home-v5-admin-tools');
      homeV5ChromeState.active = false;
    }
    // 访客没有任何 v5 入口
    if (homeV5ChromeState.toggleBtn) {
      homeV5ChromeState.toggleBtn.remove();
      homeV5ChromeState.toggleBtn = null;
    }
    if (homeV5AdminAllowed() && header) {
      ensureHomeV5ToggleEntry(header, false);
    }
    return;
  }

  if (!quick || !block || !header || !headRow || !allBtn) return;

  if (!homeV5ChromeState.active) {
    homeV5ChromeState.active = true;
    homeV5ChromeState.quickOrigParent = quick.parentNode;
    homeV5ChromeState.quickOrigNext = quick.nextSibling;
    homeV5ChromeState.allOrigParent = allBtn.parentNode;
    homeV5ChromeState.allOrigNext = allBtn.nextSibling;
    homeV5ChromeState.titleOldText = titleEl ? titleEl.textContent : '';
    homeV5ChromeState.subOldText = subEl ? subEl.textContent : '';
    homeV5ChromeState.allOldText = allBtn.textContent;
    homeV5ChromeState.movedButtons = [];
    homeV5ChromeState.adminToolsEl = header.querySelector('.micro-timeline-header > div.flex.items-center') || null;

    // 助手三入口 v5 下由 renderAnniversaryCard 放到时光卡底部；这里只负责迁入黄历/卡册按钮
    header.appendChild(allBtn);
    quick.classList.add('home-v5-assistant-row');

    // 助手三按钮：小助手原本就在 quick 中，黄历/卡册从标题右侧迁入（手机端原本就可能在 quick 中）
    const moveBtn = (el) => {
      if (!el) return;
      if (el.parentNode !== quick) {
        homeV5ChromeState.movedButtons.push({ el, parent: el.parentNode, next: el.nextSibling, oldHtml: el.innerHTML });
        quick.appendChild(el);
      } else if (!homeV5ChromeState.movedButtons.some(item => item.el === el)) {
        homeV5ChromeState.movedButtons.push({ el, parent: quick, next: el.nextSibling, oldHtml: el.innerHTML, stayInQuick: true });
      }
    };
    const almanacBtn = document.querySelector('#view-home-page button[onclick*="openAlmanacModal"]');
    const collectionBtn = document.querySelector('#view-home-page button[onclick*="openCollectionModal"]');
    moveBtn(almanacBtn);
    moveBtn(collectionBtn);
    const assistantBtn = quick.querySelector('.assistant-home-entry');
    if (assistantBtn && !homeV5ChromeState.movedButtons.some(item => item.el === assistantBtn)) {
      homeV5ChromeState.movedButtons.push({ el: assistantBtn, parent: quick, next: assistantBtn.nextSibling, oldHtml: assistantBtn.innerHTML, stayInQuick: true });
    }
    if (assistantBtn) {
      assistantBtn.innerHTML = `${homeV5AssistantIcon('bot')}<span class="assistant-label-full">站内小助手</span><span class="assistant-label-short">小助手</span>`;
      assistantBtn.classList.add('home-v5-assistant-pill');
    }
    if (almanacBtn) {
      almanacBtn.innerHTML = `${homeV5AssistantIcon('crystal')}<span class="assistant-label-full">今日黄历与签运</span><span class="assistant-label-short">黄历</span>`;
      almanacBtn.classList.add('home-v5-assistant-pill', 'almanac-pill');
    }
    if (collectionBtn) {
      collectionBtn.innerHTML = `${homeV5AssistantIcon('bag')}<span class="assistant-label-full">卡册 · 票夹</span><span class="assistant-label-short">卡册</span>`;
      collectionBtn.classList.add('home-v5-assistant-pill', 'almanac-pill');
    }
    if (titleEl) titleEl.textContent = '近期演出';
    if (subEl) subEl.textContent = '由近到远';
    allBtn.textContent = '全部演出 ›';
    if (homeV5ChromeState.adminToolsEl) homeV5ChromeState.adminToolsEl.classList.add('home-v5-admin-tools');
  }
  ensureHomeV5ToggleEntry(header, true);
}

function ensureHomeV5ToggleEntry(header, active) {
  // v5 试用中不显示切换入口，保持首页干净；管理员试用入口只在现站首页出现，访客完全不可见。
  if (!homeV5AdminAllowed() || active) {
    if (homeV5ChromeState.toggleBtn) homeV5ChromeState.toggleBtn.remove();
    homeV5ChromeState.toggleBtn = null;
    return;
  }
  if (!homeV5ChromeState.toggleBtn || !document.body.contains(homeV5ChromeState.toggleBtn)) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'home-v5-trial-toggle';
    btn.className = 'home-v5-trial-toggle';
    btn.addEventListener('click', () => toggleHomeV5Trial());
    header.appendChild(btn);
    homeV5ChromeState.toggleBtn = btn;
  }
  homeV5ChromeState.toggleBtn.textContent = '试用新版首页 v5';
  homeV5ChromeState.toggleBtn.setAttribute('aria-label', '试用新版首页 v5');
}

function renderHomeDashboard() {
  syncHomeV5Chrome();
  renderAnniversaryCard();
  if (typeof isToolMode === 'function' && isToolMode()) {
    if (typeof window.renderRecentTools === 'function') {
      try { window.renderRecentTools(); } catch (e) { /* ignore */ }
    }
    return;
  }
  renderUpcomingMiniTimeline();
  renderContributorCredits();
  // 特别鸣谢在首屏下方，晚一点再拉云端数据，别和演出列表抢带宽
  const deferredLoadCredits = () => setTimeout(() => loadContributorCredits(), 1800);
  if (typeof requestIdleCallback === 'function') requestIdleCallback(deferredLoadCredits, { timeout: 4000 });
  else deferredLoadCredits();
}

// ================= 💖 特别鸣谢 =================
const CONTRIBUTOR_CREDITS_TTL_MS = 5 * 60 * 1000;
const contributorCreditsState = { rows: [], loadedAt: 0, loading: false, error: false, expanded: false };

function toggleContributorCreditsExpanded() {
  contributorCreditsState.expanded = !(contributorCreditsState.expanded === true);
  renderContributorCredits();
}

function escapeContributorText(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function renderContributorCredits() {
  const box = document.getElementById('home-contributor-badges');
  const countEl = document.getElementById('home-contributor-count');
  if (!box) return;

  if (contributorCreditsState.loading && !contributorCreditsState.rows.length) {
    box.innerHTML = '<span class="contributor-credits-empty">正在整理鸣谢名单…</span>';
    if (countEl) countEl.textContent = '整理中';
    return;
  }

  const rows = Array.isArray(contributorCreditsState.rows) ? contributorCreditsState.rows : [];
  if (!rows.length) {
    box.innerHTML = '<span class="contributor-credits-empty">虚位以待，欢迎投喂物料或反馈建议共建 ONERLAND～</span>';
    if (countEl) countEl.textContent = contributorCreditsState.error ? '稍后再来' : '待点亮';
    return;
  }

  const badges = rows.map(item => {
    const nickname = String(item && item.nickname || '').trim();
    if (!nickname) return '';
    const count = Math.max(0, Number(item && item.contrib_count || 0) || 0);
    const countText = count > 1 ? `<span class="contributor-credits-times"> · ${count}次</span>` : '';
    return `<span class="contributor-credits-badge">✨ ${escapeContributorText(nickname)}${countText}</span>`;
  }).filter(Boolean);

  const total = badges.length;
  const expanded = contributorCreditsState.expanded === true;
  const collapsedLimit = 6;
  const isHomeV5 = document.body.classList.contains('home-v5-active');
  if (isHomeV5) {
    // v5：默认两行展示 + 展开全部；展开后完整铺开
    const canCollapse = total > collapsedLimit;
    const listCls = canCollapse && !expanded ? ' is-collapsed' : ' is-expanded';
    const listHtml = `<span class="contributor-credits-list${listCls}"><span class="contributor-credits-label">特别鸣谢 · </span>${badges.join('')}</span>`;
    const moreHtml = canCollapse
      ? `<button type="button" class="contributor-credits-more" aria-expanded="${expanded}" onclick="toggleContributorCreditsExpanded()">${expanded ? '收起 ▴' : `展开全部 ${total} 位 ▾`}</button>`
      : '';
    box.innerHTML = `${listHtml}${moreHtml}`;
  } else if (total > collapsedLimit) {
    const visible = expanded ? badges : badges.slice(0, collapsedLimit);
    box.innerHTML = `${visible.join('')}
      <button type="button" class="contributor-credits-more" aria-expanded="${expanded}" onclick="toggleContributorCreditsExpanded()">${expanded ? '收起 ▴' : `展开全部 ${total} 位 ▾`}</button>`;
  } else {
    box.innerHTML = badges.join('');
  }
  if (countEl) countEl.textContent = `已收录 ${total} 位`;
}

async function loadContributorCredits(force) {
  const now = Date.now();
  if (!force && contributorCreditsState.rows.length && now - contributorCreditsState.loadedAt < CONTRIBUTOR_CREDITS_TTL_MS) {
    renderContributorCredits();
    return;
  }
  if (contributorCreditsState.loading) return;

  contributorCreditsState.loading = true;
  contributorCreditsState.error = false;
  renderContributorCredits();
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/get_approved_contributor_credits`, {
      method: 'POST',
      headers: SB_HEADERS,
      cache: 'no-store',
      body: '{}'
    });
    if (!res.ok) {
      const raw = await res.text().catch(() => '');
      console.error('[Credits RPC Error]', {
        status: res.status,
        statusText: res.statusText,
        body: raw
      });
      throw new Error(`HTTP ${res.status}${raw ? ` · ${raw.slice(0, 300)}` : ''}`);
    }
    const data = await res.json();
    contributorCreditsState.rows = (Array.isArray(data) ? data : [])
      .map(item => ({
        nickname: String(item && item.nickname || '').trim(),
        contrib_count: Math.max(0, Number(item && item.contrib_count || 0) || 0)
      }))
      .filter(item => item.nickname);
    contributorCreditsState.loadedAt = Date.now();
  } catch (e) {
    console.error('[Credits RPC Error]', e);
    contributorCreditsState.error = true;
  } finally {
    contributorCreditsState.loading = false;
    renderContributorCredits();
  }
}

// 时光提醒的内联编辑态：一次只编辑一项
const anniversaryEditState = { field: null, cancel: false };
const ANNIV_EDIT_HINT_KEY = 'onerland_anniv_edit_hint_hidden_v1';
function isAnnivEditHintHidden() {
  try { return localStorage.getItem(ANNIV_EDIT_HINT_KEY) === '1'; } catch (e) { return false; }
}
function dismissAnnivEditHint() {
  try { localStorage.setItem(ANNIV_EDIT_HINT_KEY, '1'); } catch (e) {}
  renderAnniversaryCard();
}

function startAnniversaryEdit(field) {
  if (!isAnnivEditHintHidden()) {
    try { localStorage.setItem(ANNIV_EDIT_HINT_KEY, '1'); } catch (e) {}
  }
  anniversaryEditState.field = field;
  anniversaryEditState.cancel = false;
  renderAnniversaryCard();
  const input = document.querySelector('[data-anniv-input="' + field + '"]');
  if (input) {
    input.focus();
    if (input.setSelectionRange) input.setSelectionRange(input.value.length, input.value.length);
    const isMobile = window.matchMedia && window.matchMedia('(max-width: 639.98px)').matches;
    if (isMobile && typeof input.scrollIntoView === 'function') {
      window.setTimeout(() => {
        try { input.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e) { /* ignore */ }
      }, 90);
    }
  }
}

function commitAnniversaryEdit(field, value) {
  if (field === 'fanNickname' && typeof isToolMode === 'function' && isToolMode()) {
    const clean = String(value || '').trim().slice(0, 16) || 'xx';
    try { localStorage.setItem('onerland_tool_nickname', clean); } catch (e) {}
    anniversaryEditState.field = '';
    renderHomeDashboard();
    return;
  }
  if (anniversaryEditState.cancel) {
    anniversaryEditState.cancel = false;
    anniversaryEditState.field = null;
    return;
  }
  if (anniversaryEditState.field !== field) return;
  anniversaryEditState.field = null;
  const clean = String(value || '').trim();
  if (!clean) {
    renderAnniversaryCard();
    return;
  }
  if (field === 'fanNickname') saveAnniversaryState({ fanNickname: clean });
  if (field === 'actionWord') saveAnniversaryState({ actionWord: clean });
  if (field === 'firstMeetDate') saveAnniversaryState({ firstMeetDate: clean });
  renderAnniversaryCard();
}

function cancelAnniversaryEdit() {
  anniversaryEditState.cancel = true;
  anniversaryEditState.field = null;
  renderAnniversaryCard();
}


// 与所选对象的下一场见面倒计时
// 优先级：① 已标记「计划前往」的未来场次 → ② 最近一场公开待开演场次 → ③ 无
function getNextMeetCountdown(targets) {
  const list = (Array.isArray(AppState.cloudTickets) ? AppState.cloudTickets : [])
    .filter(item => {
      if (!item || !item.show_date) return false;
      const label = `${item.artist || ''} ${item.city || ''}`;
      return (targets || []).some(t => t === 'ONER'
        ? (item.artist === 'ONER' || label.includes('极尽声色'))
        : item.artist === t);
    })
    .map(item => {
      const ts = typeof parseLocalTime === 'function' ? parseLocalTime(item.show_date) : NaN;
      const key = (typeof planShowKeyOf === 'function')
        ? planShowKeyOf(item.cloudId, item.venue || item.city, item.city, item.show_date)
        : String(item.cloudId);
      return {
        item,
        ts,
        key,
        planned: typeof isShowPlanned === 'function' ? isShowPlanned(key) : false
      };
    })
    .filter(x => !isNaN(x.ts) && x.ts + 3 * 3600 * 1000 > Date.now())
    .filter(x => !(typeof isTourCancelled === 'function' && isTourCancelled(x.item)))
    .sort((a, b) => a.ts - b.ts);
  if (!list.length) return null;
  const plannedList = list.filter(x => x.planned);
  const first = plannedList.length ? plannedList[0] : list[0];
  const rawShowDate = first.item.show_date || first.item.date || first.item.showDate || '';
  const days = typeof showCalendarDiffDays === 'function'
    ? showCalendarDiffDays(rawShowDate, Date.now())
    : Math.max(0, Math.ceil((first.ts - Date.now()) / 86400000));
  return {
    days,
    planned: plannedList.length > 0,
    city: first.item.city || '',
    title: first.item.city || first.item.title || '演出',
    date: String(first.item.show_date).slice(0, 10)
  };
}

function renderAnniversaryCard() {
  const box = document.getElementById('home-anniversary-box');
  if (!box) return;
  const ann = AppState.anniversary;
  const inToolModeNick = typeof isToolMode === 'function' && isToolMode();
  const toolNickSaved = (() => { try { return localStorage.getItem('onerland_tool_nickname') || ''; } catch (e) { return ''; } })();
  const rawNick = ann.fanNickname || '小伙伴';
  const nickname = inToolModeNick
    ? (toolNickSaved || (/^(万能人|小伙伴)$/.test(rawNick) ? 'xx' : rawNick))
    : rawNick;
  const actionWord = ann.actionWord || '相识';
  const targets = Array.isArray(ann.targets) && ann.targets.length ? ann.targets : ['ONER'];
  const inToolMode = typeof isToolMode === 'function' && isToolMode();
  const rawTarget = getAnniversaryTargetsLabel(targets);
  const toolTargetSaved = (() => { try { return localStorage.getItem('onerland_tool_target_name') || ''; } catch (e) { return ''; } })();
  const targetLabel = inToolMode
    ? (toolTargetSaved || (/^(ONER|岳岳|木子洋|灵超|全员)/i.test(rawTarget) ? 'xxx' : rawTarget))
    : rawTarget;

  // 数字增长动画只在一次会话里播一次，避免每次重渲染都滚一遍
  const annivTickerEnabled = (() => {
    try {
      if (sessionStorage.getItem('onerland_anniv_ticked') === '1') return false;
      sessionStorage.setItem('onerland_anniv_ticked', '1');
      return true;
    } catch (e) { return false; }
  })();

  const start = new Date(String(ann.firstMeetDate || '2018-08-30').replace(/-/g, '/'));
  const meetDays = isNaN(start) ? 0 : Math.max(1, Math.floor((Date.now() - start.getTime()) / 86400000));

  // 百天 / 千天 / 周年纪念轻量小字（仅节点日显示，不弹窗、不改动卡片尺寸）
  let milestoneNote = '';
  if (!isNaN(start.getTime()) && meetDays > 0) {
    const now = new Date();
    const sameMonthDay = now.getMonth() === start.getMonth() && now.getDate() === start.getDate();
    const years = now.getFullYear() - start.getFullYear();
    const milestoneSet = [100, 200, 300, 500, 1000, 1500, 2000, 2500, 3000];
    const isMilestone = milestoneSet.includes(meetDays) || meetDays % 1000 === 0;
    if (sameMonthDay && years >= 1) {
      milestoneNote = `🎉 今天是相识 ${years} 周年纪念日`;
    } else if (isMilestone) {
      milestoneNote = `✨ 今天是相识第 ${meetDays} 天，感谢一路同行`;
    }
  }

  // 颜色实时跟随所选关联对象：单人=成员色，多选=所选成员顺滑渐变，含 ONER=全团红
  // 统一走站内属性配色：团粉=ONER 红，唯粉=成员应援色，双人=双色渐变
  const accent = typeof getFanIdentityAccent === 'function'
    ? getFanIdentityAccent(ann.fanIdentity, targets)
    : (typeof getAnniversaryTargetAccent === 'function'
      ? getAnniversaryTargetAccent(targets)
      : { bg: 'var(--fan-theme)', solid: 'var(--fan-theme-solid)' });

  const isGradientAccent = String(accent.bg || '').includes('gradient');
  const gradientTextStyle = isGradientAccent
    ? `background-image:${String(accent.bg).replace('135deg', '90deg')};-webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent;color:transparent;`
    : '';
  const targetStyle = gradientTextStyle
    ? `${gradientTextStyle}border-bottom:1px solid transparent;border-image:${accent.bg} 1;`
    : '';

  const nextMeet = getNextMeetCountdown(targets);
  const nextMeetTitle = nextMeet ? String(nextMeet.title || nextMeet.city || '演出').replace(/[<>]/g, '') : '';
  const meetPrefix = nextMeet
    ? (nextMeet.planned ? `距与 ${targetLabel} 下次见面还有` : `距 ${targetLabel} 下一场演出还有`)
    : '';
  const meetSuffixShort = nextMeet
    ? `${String(nextMeet.city || nextMeetTitle).replace(/站$/, '')}站 ${String(nextMeet.date).slice(5)}`
    : '';
  const meetText = nextMeet
    ? `${meetPrefix} <strong class="countdown-value" style="${gradientTextStyle || `color:${accent.solid}`}">${nextMeet.days}</strong> 天<span class="meet-place-full">（${nextMeetTitle} ${nextMeet.date}）</span><span class="meet-place-short">（${meetSuffixShort}）</span>`
    : `与 ${targetLabel} 暂无待开演场次 · 期待下一次线下奔赴`;

  const microList = getMergedAnniversaryList().filter(ev => !inToolMode || !ev.official).slice(0, 3);
  const countdownLabel = typeof AppState !== 'undefined' && AppState.anniversary && typeof AppState.anniversary.countdownLabel === 'string'
    ? AppState.anniversary.countdownLabel
    : '生日';
  const microItemsBase = microList.map(ev => {
    const color = getAnniversaryAccentColor(ev);
    const rawFullTitle = String(ev.title || '').trim();
    const isBirthday = /生日$/.test(rawFullTitle);
    const rawTitle = rawFullTitle.replace(/^距\s*/, '').replace(/生日$/, '').trim() || '纪念日';
    const diff = Number(ev.diffDays);
    const suffix = isBirthday ? (countdownLabel.trim() || '生日') : '';
    return {
      name: rawTitle,
      fullLabel: `${rawTitle}${suffix}`,
      days: Number.isFinite(diff) ? diff : 0,
      color
    };
  });
  const nearestDiff = microItemsBase.length ? Math.min(...microItemsBase.map(it => it.days)) : 0;
  let nearestMarked = false;
  const microItems = microItemsBase.map(it => {
    const isNearest = !nearestMarked && it.days === nearestDiff;
    if (isNearest) nearestMarked = true;
    return { ...it, isNearest };
  });

  const editingField = anniversaryEditState.field;
  const nicknameHtml = editingField === 'fanNickname'
    ? `<input data-anniv-input="fanNickname" class="anniv-inline-input w-24" enterkeyhint="done" autocomplete="off" value="${escapeAnnivAttr(nickname)}"
         onkeydown="if(event.key==='Enter'){this.blur();} if(event.key==='Escape'){cancelAnniversaryEdit();}"
         onblur="commitAnniversaryEdit('fanNickname', this.value)" />`
    : `<button type="button" class="anniv-editable anniv-v2-nick" title="点击修改昵称" onclick="startAnniversaryEdit('fanNickname')">${escapeAnnivText(nickname)}</button>`;

  const actionHtml = editingField === 'actionWord'
    ? `<input data-anniv-input="actionWord" class="anniv-inline-input w-24" enterkeyhint="done" autocomplete="off" value="${escapeAnnivAttr(actionWord)}"
         onkeydown="if(event.key==='Enter'){this.blur();} if(event.key==='Escape'){cancelAnniversaryEdit();}"
         onblur="commitAnniversaryEdit('actionWord', this.value)" />`
    : `<button type="button" class="anniv-editable anniv-v2-action" title="点击修改动作词（如 同行 / 初遇 / 双向奔赴）" onclick="startAnniversaryEdit('actionWord')">${escapeAnnivText(actionWord)}</button>`;

  // v5 试用时助手三入口驻留时光卡底部；重绘前先摘出，重建后再放回
  const quickNode = document.getElementById('home-quick-tools-mobile');
  const quickWasInBox = Boolean(quickNode && box.contains(quickNode));
  if (quickWasInBox) quickNode.remove();

  box.innerHTML = `
    <div class="anniv-card anniv-v2 rounded-2xl chronicle-card" style="--anniv-accent:${accent.solid};--anniv-accent-bg:${accent.bg}">
      <div class="anniv-v2-head">
        <div class="anniv-v2-hello">你好，${nicknameHtml}</div>
        <button type="button" class="anniv-v2-manage" onclick="openAnniversaryManager()">管理 ›</button>
      </div>
      <div class="anniv-v2-meet-label">今天是你和 <button type="button" class="anniv-v2-target" style="color:${accent.solid}" title="点击切换关联对象" onclick="openAnniversaryTargetPicker(event)">${escapeAnnivText(targetLabel)}</button> ${actionHtml} 的第</div>
      <div class="anniv-v2-days-row">
        <button type="button" class="anniv-v2-days" title="点击管理入坑 / 纪念日期 · 正数或倒计时 · 生日与自定义纪念日" aria-label="打开时光提醒与纪念日管理" onclick="openAnniversaryManager()">${annivTickerEnabled ? `<span data-tick-value="${meetDays}">0</span>` : meetDays}</button>
        <span class="anniv-v2-days-unit">天</span>
      </div>
      <div class="anniv-v2-foot">
        <button type="button" class="anniv-v2-fp" title="点击查看我的线下足迹，快速点亮或补录观演记录" onclick="switchMainTab('footprint')">已点亮线下 <strong>${(typeof getActiveFootprints === 'function' ? getActiveFootprints() : AppState.footprints).length}</strong> 面</button>
        ${milestoneNote ? `<span class="anniv-v2-milestone">${milestoneNote}</span>` : ''}
      </div>
      <div class="anniv-v2-divider"></div>
      <div class="anniv-v2-birthdays">
        ${microItems.length ? microItems.map(it => `
          <div class="anniv-v2-bday${it.isNearest ? ' is-nearest' : ''}" style="--bday-color:${it.color}">
            <div class="anniv-v2-bday-num">${it.days}</div>
            <div class="anniv-v2-bday-label">${escapeAnnivText(it.fullLabel)}${it.isNearest ? ' · 最近' : ''}</div>
          </div>`).join('') : '<span class="anniv-v2-empty">暂无纪念日</span>'}
      </div>
      <div class="anniv-v2-actions${inToolMode ? ' is-five' : ''}">
        <button type="button" onclick="switchMainTab('footprint')" class="anniv-v2-btn">纪念票根</button>
        <button type="button" onclick="openChantDictModal()" class="anniv-v2-btn">应援宝典</button>
        <button type="button" onclick="openBrandModal()" class="anniv-v2-btn brand-entry-btn">商务档案</button>
        <button type="button" onclick="switchMainTab('daily')" class="anniv-v2-btn home-media-entry" title="物料动态墙：按账号 / 平台 / 标签找图，直接进剪辑">物料墙</button>
        ${inToolMode ? `<button type="button" onclick="openAlmanacModal('almanac')" class="anniv-v2-btn">今日黄历</button>` : ''}
      </div>
    </div>
  `;

  if (quickNode && document.body.classList.contains('home-v5-active') && quickNode.classList.contains('home-v5-assistant-row')) {
    const annivCard = box.querySelector('.anniv-card');
    if (annivCard) annivCard.appendChild(quickNode);
  }
}

// 主标题里的对象名：点击弹出简洁菜单，单选切换后实时持久化
function openAnniversaryTargetPicker(event) {
  if (event && event.stopPropagation) event.stopPropagation();
  closeAnniversaryTargetPicker();
  if (typeof isToolMode === 'function' && isToolMode()) {
    const cur = (() => { try { return localStorage.getItem('onerland_tool_target_name') || 'xxx'; } catch (e) { return 'xxx'; } })();
    const next = prompt('请输入想纪念的对象名称（例如：xxx / 某部剧 / 自己）：', cur);
    if (next !== null) {
      const clean = String(next).trim().slice(0, 24) || 'xxx';
      try { localStorage.setItem('onerland_tool_target_name', clean); } catch (e) {}
      if (typeof renderHomeDashboard === 'function') renderHomeDashboard();
    }
    return;
  }
  const ann = AppState.anniversary;
  const options = (typeof getFanIdentityOptions === 'function' ? getFanIdentityOptions() : []);
  const targets = Array.isArray(ann.targets) && ann.targets.length ? ann.targets : ['ONER'];
  // 当前属性：优先存下来的 identity；老数据按对象名推断
  const current = ann.fanIdentity || (targets[0] === 'ONER' ? 'group' : `solo:${targets[0]}`);
  const btn = event && event.currentTarget;
  const rect = btn && btn.getBoundingClientRect ? btn.getBoundingClientRect() : { left: 20, bottom: 120, top: 100 };
  const menu = document.createElement('div');
  menu.id = 'anniv-target-picker';
  menu.className = 'fixed z-[9998] min-w-[190px] p-1.5 rounded-xl bg-white/95 border border-slate-200 shadow-xl backdrop-blur text-xs';
  menu.style.left = `${Math.max(12, Math.min(rect.left, window.innerWidth - 215))}px`;
  menu.style.top = `${Math.min(rect.bottom + 8, window.innerHeight - 320)}px`;
  const optionHtml = options.map(opt => {
    const on = opt.id === current;
    const dot = opt.accent.includes('gradient')
      ? `background:${opt.accent}`
      : `background:${opt.accent}`;
    return `<button type="button" data-identity="${opt.id}" class="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg hover:bg-slate-100 ${on ? 'font-bold text-slate-900' : 'text-slate-600'}">
      <span>${on ? '✓ ' : ''}${opt.target}</span><span class="w-2.5 h-2.5 rounded-full shrink-0" style="${dot}"></span>
    </button>`;
  }).join('');
  menu.innerHTML = `${optionHtml}
    <div class="my-1 h-px bg-slate-200"></div>
    <button type="button" data-identity-custom="1" class="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-slate-100 text-slate-600">✏️ 自定义对象名…</button>`;
  document.body.appendChild(menu);
  menu.addEventListener('click', ev => {
    const pick = ev.target.closest('[data-identity]');
    if (pick) {
      const opt = options.find(o => o.id === pick.dataset.identity);
      if (opt) {
        // 只显示对象名（团粉→ONER，唯粉(灵超)→灵超，双人→岳岳 & 木子洋），不带括号
        saveAnniversaryState({ fanIdentity: opt.id, targets: [opt.target] });
      }
      closeAnniversaryTargetPicker();
      return;
    }
    if (ev.target.closest('[data-identity-custom]')) {
      const name = (prompt('输入要关联的对象名称', targets[0] || 'ONER') || '').trim().slice(0, 12);
      closeAnniversaryTargetPicker();
      if (name) saveAnniversaryState({ fanIdentity: 'custom', targets: [name] });
    }
  });
  setTimeout(() => document.addEventListener('click', closeAnniversaryTargetPicker, { once: true }), 0);
}

function closeAnniversaryTargetPicker() {
  document.getElementById('anniv-target-picker')?.remove();
}

// ================= 开屏过渡收尾 =================
// 遮罩只做顶层 fixed 淡出：主页面与海报从第 0 秒就在后台并发加载，绝不被遮罩阻塞。
const SPLASH_START_TS = (window.performance && performance.timing && performance.timing.navigationStart) ? performance.timing.navigationStart : Date.now();
const SPLASH_MIN_MS = 600;    // 旧版访客开屏动效完整播放时长
const SPLASH_FADE_MS = 160;   // 淡出时长
const SPLASH_MAX_MS = 1200;   // 旧版脚本异常兜底：最多 1.2s 必撤
// 新版 Logo Kit 开屏（管理员试用；访客保持旧版）
const SPLASH_V2_FLY_START_MS = 580; // 飞落在字样淡入（480–680ms）尾段重叠约 100ms 起步，速度不断档
const SPLASH_V2_FLY_MS = 400;     // 飞落 400ms easeInOut
const SPLASH_V2_FLY_REMOVE_MS = 430; // 过渡结束留 30ms 收尾后再移除遮罩，整体 <1.1s
const SPLASH_V2_FADE_MS = 160;
const SPLASH_V2_REPEAT_HOLD_MS = 140;   // 当天重复打开：约 300ms 淡入淡出，不飞
const SPLASH_V2_REDUCED_HOLD_MS = 300;  // prefers-reduced-motion：静态展示约 300ms，不飞
const SPLASH_V2_SEEN_KEY = 'onerland_splash_logo_v2_seen_date_v1';
const SPLASH_V2_TRIAL_KEY = 'onerland_splash_v2_admin_trial_v1';
let splashFinished = false;
let splashScheduled = false;
let splashV2Active = false;
let splashV2Mode = '';
let splashV2StartTs = 0;
let splashV2Raf = 0;
let splashV2Timers = [];
let splashV2Animations = [];

function splashV2AdminAllowed() {
  try {
    if (typeof AppState !== 'undefined' && AppState && (AppState.isAdmin || AppState.isAdminPasswordVerified)) return true;
    if (typeof getStoredAdminToken === 'function' && getStoredAdminToken()) return true;
    if (typeof getStoredSession === 'function' && typeof isAdminEmail === 'function') {
      const session = getStoredSession();
      const email = session && session.user && session.user.email;
      if (email && isAdminEmail(email)) return true;
    }
  } catch (e) { /* ignore */ }
  return false;
}

// 直调 URL 入口：非管理员直接拦截并清理参数；管理员可用 ?splash_v2=0 退出试用
function guardSplashV2UrlEntry() {
  try {
    const url = new URL(window.location.href);
    if (!url.searchParams.has('splash_v2')) return;
    const raw = url.searchParams.get('splash_v2');
    if (splashV2AdminAllowed()) {
      localStorage.setItem(SPLASH_V2_TRIAL_KEY, raw === '0' ? '0' : '1');
      url.searchParams.delete('splash_v2');
      window.history.replaceState(null, '', url.pathname + (url.search || '') + (url.hash || ''));
      return;
    }
    url.searchParams.delete('splash_v2');
    window.history.replaceState(null, '', url.pathname + (url.search || '') + (url.hash || ''));
    if (typeof showToast === 'function') showToast('新版开屏仅管理员可试用');
  } catch (e) { /* ignore */ }
}

function isSplashV2TrialEnabled() {
  if (!splashV2AdminAllowed()) return false;
  try { return localStorage.getItem(SPLASH_V2_TRIAL_KEY) !== '0'; } catch (e) { return true; }
}

function splashV2TodayKey() {
  const d = new Date();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

function splashV2SeenToday() {
  try { return localStorage.getItem(SPLASH_V2_SEEN_KEY) === splashV2TodayKey(); } catch (e) { return false; }
}

function markSplashV2SeenToday() {
  try { localStorage.setItem(SPLASH_V2_SEEN_KEY, splashV2TodayKey()); } catch (e) { /* ignore */ }
}

// 轨道椭圆（-20°）上的参数点；用于三颗成员色点沿前弧滑行
function splashV2OrbitPoint(tDeg) {
  const rad = tDeg * Math.PI / 180;
  const lx = 50 * Math.cos(rad);
  const ly = 15 * Math.sin(rad);
  const theta = -20 * Math.PI / 180;
  const cos = Math.cos(theta);
  const sin = Math.sin(theta);
  return {
    x: 56 + lx * cos - ly * sin,
    y: 62 + lx * sin + ly * cos
  };
}

const SPLASH_V2_DOTS = [
  { key: 'pink', fx: 9, fy: 77, r: 4.2, startT: 135, endT: 188, delay: 280, dur: 140 },
  { key: 'blue', fx: 65, fy: 74.5, r: 4.6, startT: 135, endT: 85, delay: 370, dur: 140 },
  { key: 'purple', fx: 101.8, fy: 43.1, r: 4.2, startT: 50, endT: -2, delay: 460, dur: 140 }
];

function setSplashV2DotsFinal(el) {
  if (!el) return;
  SPLASH_V2_DOTS.forEach(cfg => {
    const dot = el.querySelector(`[data-splash-dot="${cfg.key}"]`);
    if (!dot) return;
    dot.setAttribute('transform', `translate(${cfg.fx} ${cfg.fy})`);
    dot.style.opacity = '1';
  });
}

function startSplashV2Dots(el) {
  const startTs = (window.performance && performance.now) ? performance.now() : Date.now();
  const dots = SPLASH_V2_DOTS.map(cfg => Object.assign({}, cfg, { el: el.querySelector(`[data-splash-dot="${cfg.key}"]`) }));
  const easeOutCubic = p => 1 - Math.pow(1 - p, 3);
  dots.forEach(d => {
    if (!d.el) return;
    const p0 = splashV2OrbitPoint(d.startT);
    d.el.setAttribute('transform', `translate(${p0.x.toFixed(3)} ${p0.y.toFixed(3)})`);
    d.el.style.opacity = '0';
  });
  const frame = now => {
    if (splashFinished) return;
    const elapsed = now - startTs;
    let pending = false;
    dots.forEach(d => {
      if (!d.el) return;
      const rawP = (elapsed - d.delay) / d.dur;
      if (rawP <= 0) { pending = true; return; }
      const p = Math.min(1, rawP);
      if (p < 1) pending = true;
      const eased = easeOutCubic(p);
      const t = d.startT + (d.endT - d.startT) * eased;
      const pos = splashV2OrbitPoint(t);
      // 最后 18% 平滑吸附到 Logo 原图精确坐标，保证定格与原图完全重合
      let k = 0;
      if (p > 0.82) {
        const rawK = Math.min(1, (p - 0.82) / 0.18);
        k = rawK * rawK * (3 - 2 * rawK);
      }
      const x = pos.x + (d.fx - pos.x) * k;
      const y = pos.y + (d.fy - pos.y) * k;
      d.el.setAttribute('transform', `translate(${x.toFixed(3)} ${y.toFixed(3)})`);
      d.el.style.opacity = p < 0.12 ? String((p / 0.12).toFixed(3)) : '1';
    });
    if (pending) {
      splashV2Raf = window.requestAnimationFrame(frame);
    } else {
      setSplashV2DotsFinal(el);
    }
  };
  splashV2Raf = window.requestAnimationFrame(frame);
}

function initSplashV2(el) {
  splashV2Active = true;
  splashV2StartTs = (window.performance && performance.now) ? performance.now() : Date.now();
  const reduced = Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const repeat = splashV2SeenToday();
  const full = !reduced && !repeat;
  splashV2Mode = full ? 'full' : (reduced ? 'reduced' : 'repeat');
  el.classList.remove('is-splash-pending');
  el.classList.add('is-splash-v2');
  markSplashV2SeenToday();
  if (full) {
    el.classList.add('is-splash-animate');
    startSplashV2Dots(el);
    splashV2Timers.push(setTimeout(() => { if (!splashFinished) startSplashV2Fly(el); }, SPLASH_V2_FLY_START_MS));
  } else {
    el.classList.remove('is-splash-animate');
    el.classList.add('is-splash-static');
    if (reduced) el.classList.add('is-splash-reduced');
    if (repeat) el.classList.add('is-splash-repeat');
    setSplashV2DotsFinal(el);
    const hold = reduced ? SPLASH_V2_REDUCED_HOLD_MS : SPLASH_V2_REPEAT_HOLD_MS;
    splashV2Timers.push(setTimeout(() => { if (!splashFinished) finishSplashNow(); }, hold));
  }
  // 新版开屏自己的异常兜底（旧版 1.2s 兜底不再介入）
  splashV2Timers.push(setTimeout(() => {
    if (splashFinished) return;
    const liveEl = document.getElementById('app-splash-screen');
    if (splashV2Mode === 'full' || splashV2Mode === 'flying') landSplashV2(liveEl);
    else finishSplashNow();
  }, 1800));
}

// 飞落：从屏幕中央缩到顶栏 logo 位置，颜色白→深色，深底淡出，落位后与顶栏原 logo 同一帧交接
function startSplashV2Fly(el) {
  if (splashFinished || !splashV2Active || !el) return;
  const svg = el.querySelector('.splash-v2-svg');
  const headerLogo = document.querySelector('.header-brand-logo');
  if (!svg || !headerLogo) { landSplashV2(el); return; }
  setSplashV2DotsFinal(el);
  const from = svg.getBoundingClientRect();
  const to = headerLogo.getBoundingClientRect();
  if (!from.width || !from.height) { landSplashV2(el); return; }
  const targetW = to.width || (to.height * 434 / 120);
  const targetH = to.height || (targetW * 120 / 434);
  if (!targetW || !targetH) { landSplashV2(el); return; }
  const scaleX = targetW / from.width;
  const scaleY = targetH / from.height;
  const dx = to.left - from.left;
  const dy = to.top - from.top;
  el.style.setProperty('--splash-fly-x', dx.toFixed(3) + 'px');
  el.style.setProperty('--splash-fly-y', dy.toFixed(3) + 'px');
  el.style.setProperty('--splash-fly-sx', scaleX.toFixed(6));
  el.style.setProperty('--splash-fly-sy', scaleY.toFixed(6));
  splashV2Mode = 'flying';
  document.body.classList.add('splash-v2-flight'); // 飞行期间藏起顶栏原 logo，避免双 logo
  const ease = 'cubic-bezier(0.45, 0, 0.55, 1)';   // easeInOut：慢起步、落位前减速
  const dur = SPLASH_V2_FLY_MS;
  if (typeof svg.animate === 'function') {
    // Web Animations API：同一时间线驱动位移/缩放/背景淡出/线条字样变深，避免同步改类在部分浏览器不触发过渡
    if (splashV2Animations.length) { splashV2Animations.forEach(a => { try { a.cancel(); } catch (e) {} }); splashV2Animations = []; }
    splashV2Animations.push(el.animate(
      [{ backgroundColor: 'rgb(16, 20, 46)' }, { backgroundColor: 'rgba(16, 20, 46, 0)' }],
      { duration: dur, easing: ease, fill: 'forwards' }
    ));
    const mainFlyAnim = svg.animate(
      [{ transform: 'translate3d(0px, 0px, 0) scale(1, 1)' },
       { transform: `translate3d(${dx.toFixed(3)}px, ${dy.toFixed(3)}px, 0) scale(${scaleX.toFixed(6)}, ${scaleY.toFixed(6)})` }],
      { duration: dur, easing: ease, fill: 'forwards' }
    );
    splashV2Animations.push(mainFlyAnim);
    if (mainFlyAnim && mainFlyAnim.finished) {
      mainFlyAnim.finished.then(() => { if (!splashFinished) landSplashV2(el); }).catch(() => {});
    }
    // 飞落同时把开屏放大的星球/字样比例平滑收回 Logo Kit 原始横版比例，落位时与顶栏原 logo 内部几何完全重合
    const iconWrap = el.querySelector('.splash-v2-icon-wrap');
    if (iconWrap) {
      splashV2Animations.push(iconWrap.animate(
        [{ transform: 'translate(-13.451613px, -19.322581px) scale(1.129032, 1.129032) translate(8px, 0px)' },
         { transform: 'translate(0px, 0px) scale(0.534562, 0.75) translate(8px, 0px)' }],
        { duration: dur, easing: ease, fill: 'forwards' }
      ));
    }
    const wmWrap = el.querySelector('.splash-v2-wordmark-wrap');
    if (wmWrap) {
      splashV2Animations.push(wmWrap.animate(
        [{ transform: 'translate(66.821813px, 20.660149px) scale(0.392245, 0.392245)' },
         { transform: 'translate(0px, 0px) scale(0.534562, 0.75)' }],
        { duration: dur, easing: ease, fill: 'forwards' }
      ));
    }
    el.querySelectorAll('.splash-v2-orbit, .splash-v2-planet').forEach(node => {
      splashV2Animations.push(node.animate(
        [{ stroke: 'rgb(255, 255, 255)' }, { stroke: 'rgb(34, 34, 34)' }],
        { duration: dur, easing: ease, fill: 'forwards' }
      ));
    });
    const wordmark = el.querySelector('.splash-v2-wordmark');
    if (wordmark) {
      // 前 100ms 与字样淡入尾段重叠：保持纯白，淡入结束后再用 300ms 随飞落过渡到顶栏深色
      splashV2Animations.push(wordmark.animate(
        [{ fill: 'rgb(255, 255, 255)' }, { fill: 'rgb(34, 34, 34)' }],
        { duration: dur - 100, delay: 100, easing: ease, fill: 'forwards' }
      ));
    }
    // 统一对齐到当前时间线起点，避免 rAF 首帧延迟导致飞落拖尾/落位晚于 1s
    const tlNow = document.timeline && document.timeline.currentTime;
    if (tlNow != null) {
      splashV2Animations.forEach(a => { try { if (a.startTime == null) a.startTime = tlNow; } catch (e) {} });
    }
  } else {
    // 兜底：不支持 WAAPI 时走 CSS transition
    el.classList.add('is-splash-fly');
    void svg.getBoundingClientRect();
    el.classList.add('is-splash-fly-go');
  }
  splashV2Timers.push(setTimeout(() => { if (!splashFinished) landSplashV2(el); }, SPLASH_V2_FLY_REMOVE_MS + 30));
}

function landSplashV2(el) {
  if (splashFinished) return;
  splashFinished = true;
  if (splashV2Raf) { try { cancelAnimationFrame(splashV2Raf); } catch (e) {} splashV2Raf = 0; }
  if (splashV2Timers.length) { splashV2Timers.forEach(clearTimeout); splashV2Timers = []; }
  if (splashV2Animations.length) { splashV2Animations.forEach(a => { try { a.cancel(); } catch (e) {} }); splashV2Animations = []; }
  splashV2Active = false;
  splashV2Mode = '';
  document.body.classList.remove('splash-v2-flight');
  const target = el || document.getElementById('app-splash-screen');
  if (typeof ensurePosterImagesVisible === 'function') ensurePosterImagesVisible();
  if (target && target.parentNode) target.remove();
  [0, 160, 700].forEach(ms => setTimeout(() => {
    if (typeof ensurePosterImagesVisible === 'function') ensurePosterImagesVisible();
  }, ms));
}

function homeBootCacheHit() {
  try {
    if (localStorage.getItem('onerland_home_data_cache_v1') === '1') return true;
    const snap = JSON.parse(localStorage.getItem('onerland_offline_tour_v2') || 'null');
    if (snap && Array.isArray(snap.rows) && snap.rows.length) return true;
    for (const key of ['onerland_public_cache_v1:tour:full', 'onerland_public_cache_v1:tour:lite']) {
      const entry = JSON.parse(localStorage.getItem(key) || 'null');
      if (entry && Array.isArray(entry.data) && entry.data.length) return true;
    }
    const payload = JSON.parse(localStorage.getItem('onerland_shows_payload_v1') || 'null');
    if (payload && Array.isArray(payload.rows) && payload.rows.length) return true;
  } catch (e) { /* ignore */ }
  return false;
}

function finishSplashNow() {
  if (splashFinished === false) splashFinished = true;
  if (splashV2Raf) { try { cancelAnimationFrame(splashV2Raf); } catch (e) {} splashV2Raf = 0; }
  if (splashV2Timers.length) { splashV2Timers.forEach(clearTimeout); splashV2Timers = []; }
  if (splashV2Animations.length) { splashV2Animations.forEach(a => { try { a.cancel(); } catch (e) {} }); splashV2Animations = []; }
  splashV2Active = false;
  splashV2Mode = '';
  document.body.classList.remove('splash-v2-flight');
  const el = document.getElementById('app-splash-screen');
  if (typeof ensurePosterImagesVisible === 'function') ensurePosterImagesVisible();
  if (!el) return;
  if (el.dataset.hiding === '1') return;
  el.dataset.hiding = '1';
  el.classList.add('is-hiding');
  const fadeMs = el.classList.contains('is-splash-v2') ? SPLASH_V2_FADE_MS : SPLASH_FADE_MS;
  // 淡出结束后再从 DOM 移除，期间底层页面已经完全可交互
  setTimeout(() => { if (el && el.parentNode) el.remove(); }, fadeMs + 60);
  // 遮罩撤掉后再补两轮，覆盖 Safari 缓存命中漏 onload 的情况
  [fadeMs, fadeMs + 160, fadeMs + 700].forEach(ms => setTimeout(() => {
    if (typeof ensurePosterImagesVisible === 'function') ensurePosterImagesVisible();
  }, ms));
}

// 点击 / 触摸 / Esc 立即跳过：新版直接落位进首页，不演剩余动画
function skipSplashScreen() {
  if (splashFinished) return;
  const el = document.getElementById('app-splash-screen');
  if (splashV2Active) {
    landSplashV2(el);
    return;
  }
  splashFinished = true;
  finishSplashNow();
}

function hideSplashScreen() {
  if (splashFinished || splashScheduled) return;
  splashScheduled = true;
  guardSplashV2UrlEntry();
  const el = document.getElementById('app-splash-screen');
  if (el && isSplashV2TrialEnabled()) {
    initSplashV2(el);
    return;
  }
  if (el) el.classList.remove('is-splash-v2', 'is-splash-pending');
  // 旧版访客开屏：遮罩只负责 600ms 品牌开场；数据加载并行进行，未就绪时首页骨架占位
  const rest = Math.max(0, SPLASH_MIN_MS - (Date.now() - SPLASH_START_TS));
  setTimeout(() => { if (!splashFinished) finishSplashNow(); }, rest);
}

// 数据加载完成信号：与开屏/飞落并行；新版收尾由时间线统一控制，不截断完整开屏
function notifySplashDataReady() {
  window.__splashV2DataReady = true;
}

// 旧版弱网/脚本异常兜底：最多 1.2s 必撤（新版由 initSplashV2 自行兜底）
setTimeout(() => { if (!splashFinished && !splashV2Active) finishSplashNow(); }, SPLASH_MAX_MS);
window.hideSplashScreen = hideSplashScreen;
window.skipSplashScreen = skipSplashScreen;
window.notifySplashDataReady = notifySplashDataReady;
document.addEventListener('DOMContentLoaded', () => {
  guardSplashV2UrlEntry(); // 提前清理/拦截直调参数，不等数据加载
  const el = document.getElementById('app-splash-screen');
  if (!el) return;
  el.addEventListener('click', skipSplashScreen, { passive: true });
  el.addEventListener('touchstart', skipSplashScreen, { passive: true, once: true });
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') skipSplashScreen(); });

function escapeAnnivText(text) {
  return String(text == null ? '' : text)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function escapeAnnivAttr(text) {
  return escapeAnnivText(text).replace(/"/g, '&quot;');
}

// ================= 纪念日管理弹窗 =================
function openAnniversaryManager() {
  const modal = document.getElementById('anniversary-manager-modal');
  if (!modal) return;
  renderAnniversaryManager();
  modal.classList.remove('hidden');
}

function closeAnniversaryManager() {
  document.getElementById('anniversary-manager-modal')?.classList.add('hidden');
}

function renderAnniversaryManager() {
  const box = document.getElementById('anniversary-manager-body');
  if (!box) return;
  const ann = AppState.anniversary;
  const inToolMode = typeof isToolMode === 'function' && isToolMode();
  const merged = getMergedAnniversaryList().filter(ev => !inToolMode || !ev.official);
  const overrideMap = ann.builtinOverrides || {};

  const rows = merged.map(ev => {
    const isBuiltin = ev.official;
    const changed = isBuiltin && overrideMap[ev.builtinKey];
    const rowKey = isBuiltin ? `builtin:${ev.builtinKey}` : `custom:${ev.customKey}`;
    return `
      <div class="p-2.5 rounded-lg bg-white border border-slate-200 space-y-2">
        <div class="flex items-center gap-1.5 flex-wrap">
          <span class="text-[10px] px-1.5 py-0.5 rounded ${isBuiltin ? 'bg-slate-100 text-slate-600' : 'bg-white border border-slate-300 text-slate-600'}">${isBuiltin ? '官方内置' : '我的自定义'}</span>
          <span class="text-[11px] text-slate-500">倒计时</span>
          <span class="countdown-value font-bold text-xs">${ev.diffDays === 0 ? '就是今天' : ev.diffDays + ' 天'}</span>
          ${changed ? '<span class="text-[10px] text-slate-400">（已修改）</span>' : ''}
        </div>
        <div class="flex items-center gap-1.5 flex-wrap">
          <input type="text" value="${escapeAnnivAttr(ev.title)}" class="flex-1 min-w-[7rem] px-2 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
            onchange="managerRenameAnniversary('${rowKey}', this.value)" />
          <input type="date" value="${escapeAnnivAttr(ev.fullDate || `2000-${ev.date}`)}" class="px-2 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
            onchange="managerRetypeAnniversary('${rowKey}', this.value)" />
          ${isBuiltin
            ? `<button type="button" onclick="managerRestoreAnniversary('${ev.builtinKey}')" class="tour-action-btn tour-action-btn--mini">恢复默认</button>
               <button type="button" onclick="managerDeleteBuiltinAnniversary('${ev.builtinKey}')" class="tour-action-btn tour-action-btn--mini anniv-del-btn">删除</button>`
            : `<button type="button" onclick="managerRemoveAnniversary('${ev.customKey}')" class="tour-action-btn tour-action-btn--mini anniv-del-btn">删除</button>`}
        </div>
      </div>
    `;
  }).join('');

  const deletedBuiltinCount = (!inToolMode && typeof getDeletedBuiltinAnniversaryKeys === 'function')
    ? getDeletedBuiltinAnniversaryKeys().length
    : 0;
  const deletedTipHtml = deletedBuiltinCount ? `
    <div class="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-amber-50 border border-amber-200">
      <span class="text-[11px] text-amber-800">已在本机隐藏 <strong>${deletedBuiltinCount}</strong> 条官方内置纪念日</span>
      <button type="button" onclick="restoreAllBuiltinAnniversariesUI()" class="tour-action-btn tour-action-btn--mini shrink-0">↺ 恢复全部内置纪念日</button>
    </div>
  ` : '';

  box.innerHTML = `
    ${deletedTipHtml}
    <div class="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
      <div class="text-[11px] font-semibold text-slate-700">相识起点（用于计算「第 X 天」）</div>
      <div class="flex items-center gap-1.5 flex-wrap">
        <input type="date" value="${escapeAnnivAttr(ann.firstMeetDate || '2018-08-30')}"
          class="px-2 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
          onchange="saveAnniversaryState({firstMeetDate:this.value})" />
        <span class="text-[11px] text-slate-500">当前昵称：${escapeAnnivText(inToolMode ? ((() => { try { return localStorage.getItem('onerland_tool_nickname') || 'xx'; } catch (e) { return 'xx'; } })()) : (ann.fanNickname || '小伙伴'))} · 动作词：${escapeAnnivText(ann.actionWord || '相识')}</span>
      </div>
    </div>

    <div class="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
      <div class="text-[11px] font-semibold text-slate-700">🏷️ 倒计时后缀 / 事件词（默认「生日」）</div>
      <div class="flex items-center gap-1.5 flex-wrap">
        <input id="anniv-countdown-label" type="text" value="${escapeAnnivAttr(ann.countdownLabel || '')}" placeholder="例如：生日、出道日、回归日、巡演日、纪念日" maxlength="6"
          class="flex-1 min-w-[7rem] px-2 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
          onchange="managerSaveCountdownLabel(this.value)" onkeydown="if(event.key==='Enter'){this.blur();}" />
        <button type="button" onclick="managerResetCountdownLabel()" class="tour-action-btn tour-action-btn--mini">↺ 恢复默认</button>
      </div>
      <p class="text-[10px] text-slate-400 leading-relaxed">显示为「距 TA生日 142 天」；留空则只显示「距 TA 142 天」。只影响生日类纪念日的倒计时后缀，不影响天数计算。</p>
    </div>

    <div class="space-y-1.5">
      <div class="text-[11px] font-semibold text-slate-700">${inToolMode ? '🎂 我的自定义纪念日' : '🎂 内置官方纪念日（8/30 出道日、万能人生日、7/11、4/21、1/9）与自定义纪念日'}</div>
      <div class="space-y-1.5 max-h-64 overflow-y-auto no-scrollbar pr-0.5">${rows || '<div class="text-[11px] text-slate-400">暂无纪念日</div>'}</div>
    </div>

    <div class="p-3 rounded-xl bg-white border border-slate-200 space-y-2">
      <div class="flex items-center justify-between gap-2 flex-wrap">
        <div class="text-[11px] font-semibold text-slate-700">➕ 新增纪念日（年度循环）</div>
        ${deletedBuiltinCount ? `<button type="button" onclick="restoreAllBuiltinAnniversariesUI()" class="text-[10.5px] text-slate-500 hover:text-slate-900 underline underline-offset-2">↺ 恢复全部内置纪念日</button>` : ''}
      </div>
      ${inToolMode ? '' : `<div class="anniv-baseline-chips">
        <span class="anniv-baseline-label">内置日期基准：</span>
        ${(typeof getBuiltinDateBaselines === 'function' ? getBuiltinDateBaselines() : []).map(b =>
          `<button type="button" class="anniv-baseline-chip" data-anniv-baseline="${escapeAnnivAttr(b.title)}" data-anniv-baseline-date="${escapeAnnivAttr(b.fullDate)}" onclick="managerQuickFillBaseline(this.dataset.annivBaseline, this.dataset.annivBaselineDate)">${escapeAnnivText(b.title)} · ${escapeAnnivText(b.fullDate)}</button>`
        ).join('')}
      </div>`}
      <div class="flex items-center gap-1.5 flex-wrap" data-enter-scope>
        <input id="anniv-new-title" type="text" placeholder="纪念日名称（如：初遇 / 双向奔赴）" class="flex-1 min-w-[8rem] px-2 py-1.5 rounded-lg border border-slate-300 bg-white text-xs" />
        <input id="anniv-new-date" type="date" class="px-2 py-1.5 rounded-lg border border-slate-300 bg-white text-xs" />
        <button type="button" data-enter-submit onclick="managerAddAnniversary()" class="tour-action-btn tour-action-btn--mini">添加</button>
      </div>
      <p class="text-[10px] text-slate-400 leading-relaxed">纪念票根生成器里的「同步记录为纪念日」也会写入这里，同日期同名自动覆盖，不会重复。</p>
    </div>
  `;
}

// 内置日期基准快捷填充：仅把日期代入表单，用户仍可修改后保存
function managerQuickFillBaseline(title, fullDate) {
  const titleInput = document.getElementById('anniv-new-title');
  const dateInput = document.getElementById('anniv-new-date');
  if (titleInput) titleInput.value = String(title || '');
  if (dateInput) dateInput.value = String(fullDate || '').slice(0, 10);
  if (titleInput && typeof titleInput.focus === 'function') titleInput.focus();
  if (typeof showToast === 'function') {
    showToast(`已填入「${title}」${fullDate}，可修改后添加`);
  }
}
window.managerQuickFillBaseline = managerQuickFillBaseline;

function managerSaveCountdownLabel(value) {
  const clean = String(value || '').trim();
  saveAnniversaryState({ countdownLabel: clean });
  renderAnniversaryManager();
  if (typeof showToast === 'function') showToast(clean ? `倒计时后缀已设为「${clean}」` : '已设为不显示倒计时后缀');
}

function managerResetCountdownLabel() {
  saveAnniversaryState({ countdownLabel: '生日' });
  renderAnniversaryManager();
  if (typeof showToast === 'function') showToast('已恢复后缀词「生日」');
}

function managerRenameAnniversary(key, value) {
  const clean = String(value || '').trim();
  if (!clean) return renderAnniversaryManager();
  if (key.startsWith('builtin:')) {
    updateBuiltinAnniversary(key.slice(8), { title: clean });
  } else {
    const target = key.slice(7);
    const events = (AppState.anniversary.customEvents || []).map(ev =>
      String(ev.key) === String(target) ? { ...ev, title: clean } : ev);
    saveAnniversaryState({ customEvents: events });
  }
  renderAnniversaryManager();
}

function managerRetypeAnniversary(key, value) {
  const mmdd = String(value || '').slice(5);
  if (!/^\d{2}-\d{2}$/.test(mmdd)) return;
  if (key.startsWith('builtin:')) {
    updateBuiltinAnniversary(key.slice(8), { date: mmdd });
  } else {
    const target = key.slice(7);
    const events = (AppState.anniversary.customEvents || []).map(ev =>
      String(ev.key) === String(target) ? { ...ev, date: mmdd } : ev);
    saveAnniversaryState({ customEvents: events });
  }
  renderAnniversaryManager();
}

function managerDeleteBuiltinAnniversary(builtinKey) {
  const res = deleteBuiltinAnniversary(builtinKey);
  if (!res.ok) return toastError(res.message);
  showToast('已移除该内置纪念日');
}

function restoreAllBuiltinAnniversariesUI() {
  restoreAllBuiltinAnniversaries();
  showToast('已恢复全部官方内置纪念日');
}

function managerRestoreAnniversary(builtinKey) {
  restoreBuiltinAnniversary(builtinKey);
  renderAnniversaryManager();
}

function managerRemoveAnniversary(customKey) {
  removeCustomAnniversary(customKey);
  renderAnniversaryManager();
}

function managerAddAnniversary() {
  const title = document.getElementById('anniv-new-title')?.value || '';
  const dateRaw = document.getElementById('anniv-new-date')?.value || '';
  const date = dateRaw ? dateRaw.slice(5) : '';
  const result = addCustomAnniversary(title, date);
  if (!result.ok) return toastError(result.message);
  const titleInput = document.getElementById('anniv-new-title');
  const dateInput = document.getElementById('anniv-new-date');
  if (titleInput) titleInput.value = '';
  if (dateInput) dateInput.value = '';
  renderAnniversaryCard();
  renderAnniversaryManager();
  showToast(`已添加纪念日：${title}`);
}

// 纪念票根 → 同步为纪念日（打通两个模块）
function syncTicketToAnniversary() {
  const showName = (document.getElementById('tk-show-name')?.value || '').trim();
  const showDate = (document.getElementById('tk-show-date')?.value || '').trim();
  if (!showName || !showDate) return toastError('请先填写演出名称与日期');
  const result = addCustomAnniversary(showName, showDate.slice(5));
  if (!result.ok) return toastError(result.message);
  showToast(`已将「${showName}」同步为 ${showDate.slice(5)} 年度纪念日`);
  renderAnniversaryCard();
  renderAnniversaryManager();
}

function ticketFormMeta() {
  return {
    name: (document.getElementById('tk-show-name')?.value || '').trim(),
    date: (document.getElementById('tk-show-date')?.value || '').trim(),
    venue: (document.getElementById('tk-venue-info')?.value || '').trim(),
    seat: (document.getElementById('tk-seat-info')?.value || '').trim()
  };
}

function linkTicketToCollection(tab) {
  const targetTab = tab === 'ledger' ? 'ledger' : 'checklist';
  const meta = ticketFormMeta();
  if (!meta.name || !meta.date) return toastError('请先填写演出名称与日期');
  if (typeof openCollectionModal !== 'function') return toastError('卡册与账本暂未就绪');
  openCollectionModal(targetTab);

  if (targetTab === 'ledger') {
    const category = document.getElementById('ledger-category');
    const date = document.getElementById('ledger-date');
    const note = document.getElementById('ledger-note');
    const form = document.getElementById('ledger-form');
    const toggle = document.getElementById('ledger-add-toggle');
    if (category) category.value = 'ticket';
    if (date) date.value = meta.date;
    if (note) note.value = [meta.name, meta.venue, meta.seat].filter(Boolean).join(' · ').slice(0, 120);
    if (form) form.classList.remove('hidden');
    if (toggle) toggle.textContent = '收起记账';
    return;
  }

  const select = document.getElementById('checklist-show-select');
  if (!select) return;
  const match = Array.from(select.options).find(option => {
    if (!option.value) return false;
    const label = option.textContent || '';
    return label.includes(meta.date) && (label.includes(meta.name) || (meta.venue && label.includes(meta.venue)));
  });
  if (match) {
    select.value = match.value;
    select.dispatchEvent(new Event('change'));
  }
}

window.syncTicketToAnniversary = syncTicketToAnniversary;
window.linkTicketToCollection = linkTicketToCollection;

// ================= 近期演出微时间轴（合并云端 + 本地，去重后严格按日期降序） =================
function pickTransportTextOf(item) {
  const rec = item || {};
  if (typeof pickTransportText === 'function') {
    try {
      const t = pickTransportText(rec, rec);
      if (t) return t;
    } catch (e) { /* ignore */ }
  }
  return rec.transport || rec.traffic || rec.transit || '';
}

function buildHomeTimelineList() {
  const map = new Map();
  const push = rec => {
    const date = String(rec.date || '').slice(0, 10);
    if (!date) return;
    const cloudId = rec.cloudId == null ? '' : String(rec.cloudId).trim();
    const isCloudTicket = Boolean(cloudId) && !cloudId.startsWith('fp-');
    // 去重键必须含日期：同场馆/同标题的不同日期是两场，绝不能合并。
    // 云端 ticket 再用自身 id 区分，避免同日同城加场被时间轴吞掉。
    const key = isCloudTicket
      ? `cloud:${cloudId}|date:${date}`
      : `${rec.artist || ''}|${rec.city || ''}|${date}`;
    const exist = map.get(key);
    if (!exist) {
      map.set(key, { ...rec, date });
      return;
    }
    // 同一条记录去重合并，优先保留内容更完整的一份
    map.set(key, {
      ...rec,
      ...Object.fromEntries(Object.entries(exist).filter(([, v]) => v !== '' && v != null)),
      date
    });
  };

  const mergedShowRecords = typeof getMergedShowRecords === 'function'
    ? getMergedShowRecords()
    : [
        ...(Array.isArray(AppState.cloudTickets) ? AppState.cloudTickets : []).map(item => ({ item, isArchive: false })),
        ...(Array.isArray(AppState.cloudArchives) ? AppState.cloudArchives : []).map(item => ({ item, isArchive: true }))
      ];
  mergedShowRecords.forEach(({ item, isArchive }) => push({
    artist: item.artist || 'ONER',
    city: (isArchive ? (item.title || item.city) : (item.city || item.title)) || (isArchive ? '往日场次' : '待定场次'),
    title: item.title || '',
    theme: item.theme || '',
    showFormat: item.showFormat || item.show_format || '',
    venue: item.venue || '',
    date: String((isArchive ? item.showDate : item.show_date) || '').slice(0, 10),
    posterUrl: item.posterUrl || item.poster_url || item.poster || item.cover || item.cover_url || item.image || '',
    posterVersions: Array.isArray(item.posterVersions) ? item.posterVersions : [],
    archivePosters: Array.isArray(item.archivePosters) ? item.archivePosters : [],
    rescheduleHistoryText: item.rescheduleHistoryText || '',
    slot: item.slot || item.timeSlot || item.time_slot || item.schedule_time || item.stage_time || item.performance_time || '',
    prices: item.prices || item.price || '',
    seatUrl: item.seatMapUrl || item.seat_url || item.seatUrl || '',
    hasSeatMap: Boolean(item.hasSeatMap),
    scheduleImgs: Array.isArray(item.scheduleImgs) ? item.scheduleImgs
      : (Array.isArray(item.timetables) ? item.timetables
      : (Array.isArray(item.timetable_urls) ? item.timetable_urls
      : (Array.isArray(item.schedule_images) ? item.schedule_images : []))),
    transport: pickTransportTextOf(item),
    transportImgs: Array.isArray(item.transportImgs) ? item.transportImgs : [],
    entryGuide: item.entryGuide || item.entry_guide || '',
    entryImgs: Array.isArray(item.entryImgs) ? item.entryImgs : [],
    exitGuide: item.exitGuide || item.exit_guide || '',
    perks: (item.perks && typeof item.perks === 'object') ? item.perks : null,
    status: item.status || '',
    // 取消 / 延期说明：卡片上温和展示一行，不打断标题与日期
    statusNote: item.statusNote || item.status_note || item.cancelNote || item.cancel_note || item.rescheduleNote || item.reschedule_note || '',
    // 开票轮次：供卡片底部开票状态栏计算「最新一轮倒计时 / 已售罄」用
    rounds: Array.isArray(item.rounds) ? item.rounds : [],
    saleInfo: item.saleInfo || item.sale_note || item.saleNote || '',
    cloudId: item.cloudId,
    isArchive
  }));

  const normText = v => String(v || '').replace(/[\s·•・「」『』()（）\-—_]/g, '').toLowerCase();
  // 足迹只作本机打卡记录，不再生成独立空卡：同日期同场馆/同标题的云端演出直接复用；
  // 只有找不到对应演出时才补一条自定义场次。
  (Array.isArray(AppState.footprints) ? AppState.footprints : []).forEach(f => {
    const fpDate = String(f.date || '').slice(0, 10);
    const fpTitle = String(f.title || '').trim();
    const fpVenue = String(f.venue || '').trim();
    if (!fpDate) return;
    const matched = [...map.values()].some(rec => {
      if (String(rec.date || '').slice(0, 10) !== fpDate) return false;
      if (fpVenue && rec.venue && normText(rec.venue) === normText(fpVenue)) return true;
      if (fpTitle && rec.title && normText(rec.title) === normText(fpTitle)) return true;
      return false;
    });
    if (matched) return;
    push({
      artist: f.artist || 'ONER',
      city: fpTitle || f.city || '我的场次',
      title: fpTitle,
      venue: fpVenue,
      date: fpDate,
      posterUrl: '',
      cloudId: `fp-${f.id}`
    });
  });

  // 去重删空：去重键必须含完整日期（YYYY-MM-DD）。同场馆/同标题但日期不同 = 两场，绝不合并；
  // 两条不同 id 的云端 tickets 也不在时间轴层互删；仅合并同日期下的空足迹/重复空卡。
  const timelineDateKey = rec => {
    const m = String(rec && (rec.date || rec.show_date || rec.showDate) || '').match(/\d{4}-\d{2}-\d{2}/);
    return m ? m[0] : '';
  };
  const timelineCloudId = rec => {
    const id = rec && rec.cloudId != null ? String(rec.cloudId).trim() : '';
    return id && !id.startsWith('fp-') ? id : '';
  };
  const completeness = rec => (rec.posterUrl ? 1000 : 0)
    + (Array.isArray(rec.rounds) ? rec.rounds.length * 10 : 0)
    + (timelineCloudId(rec) ? 5 : 0)
    + (rec.venue ? 2 : 0);
  const deduped = [];
  [...map.values()]
    .sort((a, b) => completeness(b) - completeness(a))
    .forEach(rec => {
      const recDate = timelineDateKey(rec);
      const recCloudId = timelineCloudId(rec);
      const duplicate = Boolean(recDate) && deduped.some(kept => {
        // 去重键第一段：日期必须非空且完全相同，不同日期直接放行。
        if (timelineDateKey(kept) !== recDate) return false;
        const keptCloudId = timelineCloudId(kept);
        // 两条不同云端 ticket 均视为真实场次，不合并。
        if (keptCloudId && recCloudId && keptCloudId !== recCloudId) return false;
        const sameVenue = kept.venue && rec.venue && normText(kept.venue) === normText(rec.venue);
        const sameTitle = kept.title && rec.title && normText(kept.title) === normText(rec.title);
        return sameVenue || sameTitle;
      });
      if (!duplicate) deduped.push(rec);
    });

  return deduped
    .map(rec => ({
      ...rec,
      ts: typeof parseLocalTime === 'function' ? parseLocalTime(rec.date) : new Date(rec.date).getTime()
    }))
    .filter(rec => !isNaN(rec.ts))
    .filter(rec => String(rec.artist || '').toUpperCase() !== 'HIDDEN' && !String(rec.city || '').includes('HIDDEN|'))
    .sort((a, b) => b.ts - a.ts);
}

// ================= 🎫 微时间轴卡片：最新轮次开票状态 / 抢票倒计时 =================
// 规则：未到点的最早一轮开票轮次 → 实时倒计时；全部已开票（含售罄）→ 紧凑状态 + 距开演天数。
// 已过期的轮次绝不显示负倒计时（只按「已售罄 / 已开票」呈现）。
function homeSaleRoundPlainName(round) {
  const name = String(round && (round.displayName || round.round_name) || '').trim();
  return name || '开票';
}

function homeDaysToShowText(item, now) {
  const rawDate = String(item && (item.date || item.show_date || item.showDate) || '').slice(0, 10);
  const days = typeof showCalendarDiffDays === 'function'
    ? showCalendarDiffDays(rawDate, now)
    : null;
  if (days == null) return '';
  return days === 0 ? '今日开演' : `距开演还有 ${days} 天`;
}

function homeTimelineSaleStatusHtml(item, options) {
  const opts = options || {};
  if (!item || opts.isCanceled) return '';
  const now = Date.now();
  const rounds = Array.isArray(item.rounds) ? item.rounds.filter(Boolean) : [];
  const state = (typeof getEventStatus === 'function')
    ? getEventStatus({ ...item, show_date: item.date || item.show_date }, now)
    : null;
  const daysTextRaw = homeDaysToShowText(item, now);
  // 今日开演只在卡片顶部状态药丸提示，底部开票栏不再重复红字
  const daysText = daysTextRaw === '今日开演' ? '' : daysTextRaw;

  // ① 还有未到点的开票轮次：动态抢票倒计时（取最近一轮，与卡片明细的最新一轮优先一致）
  const nextRound = state && state.nextRound ? state.nextRound : null;
  if (nextRound && nextRound.sale_time) {
    const platform = typeof saleRoundPlatformText === 'function' ? saleRoundPlatformText(nextRound) : '';
    const idxArg = Number.isInteger(opts.idx) ? opts.idx : -1;
    return `<button type="button" class="tl-sale-status tl-sale-status--countdown tl-sale-status--action" title="本轮开票 ${escapeContributorText(String(nextRound.sale_time))}｜点一下存进系统日历（开票前 15 / 3 分钟提醒）" onclick="event.stopPropagation(); handleHomeTimelineSaleReminder(${idxArg})">
      <span class="tl-sale-status-text">⏳ 距【${escapeContributorText(homeSaleRoundPlainName(nextRound))}】开票还有</span>
      <span class="tl-sale-status-subline">
        <span class="countdown-badge tl-sale-countdown font-mono" data-countdown-plain="1" data-time="${escapeContributorText(String(nextRound.sale_time))}"></span>
        ${platform ? `<span class="tl-sale-status-platform" title="${escapeContributorText(platform)}">· ${escapeContributorText(platform)}</span>` : ''}
        <span class="tl-sale-remind-cue" aria-hidden="true">📅<span class="tl-sale-remind-txt"> 存提醒</span></span>
      </span>
    </button>`;
  }

  // ② 全部轮次都已开票：显示最新一轮结果（已售罄 / 已开票）+ 距开演天数
  if (rounds.length) {
    const all = Array.isArray(state && state.allRounds) ? state.allRounds.slice() : [];
    const latest = all
      .filter(r => r && !isNaN(r.ts))
      .sort((a, b) => b.ts - a.ts)[0] || all[all.length - 1] || null;
    const statusKey = latest && typeof normalizeSaleRoundStatus === 'function'
      ? normalizeSaleRoundStatus(latest.status)
      : '';
    const resultText = statusKey === 'soldout' ? '已售罄'
      : (statusKey === 'pending' ? '待官宣'
        : (statusKey === 'upcoming' ? '未开票' : '已开票'));
    const roundName = latest ? homeSaleRoundPlainName(latest) : '开票';
    return `<div class="tl-sale-status tl-sale-status--done" title="${escapeContributorText(`${roundName}${resultText}`)}">
      <span class="tl-sale-status-text">🎫 ${escapeContributorText(roundName)}${resultText}</span>
      ${daysText ? `<span class="tl-sale-status-days">· ${daysText}</span>` : ''}
    </div>`;
  }

  // ③ 完全没有开票数据：只给出待官宣提示，不凭空造倒计时
  return `<div class="tl-sale-status tl-sale-status--pending">
    <span class="tl-sale-status-text">🎫 开票待官宣</span>
    ${daysText ? `<span class="tl-sale-status-days">· ${daysText}</span>` : ''}
  </div>`;
}

function homeV5QuickIcon(action) {
  const wrap = inner => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
  const map = {
    traffic: wrap('<rect x="5" y="3" width="14" height="14" rx="3"/><path d="M5 10h14M8 21l1.5-4M16 21l-1.5-4M8 13h.01M16 13h.01"/>'),
    travel: wrap('<path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/>'),
    security: wrap('<path d="M12 3 4 6v6c0 5 3.5 7.5 8 9 4.5-1.5 8-4 8-9V6Z"/><path d="m8.5 12 2.2 2.2 4.8-4.8"/>'),
    buddy: wrap('<circle cx="8" cy="8" r="3"/><circle cx="16" cy="8" r="3"/><path d="M3 20v-3a4 4 0 0 1 4-4h2M21 20v-3a4 4 0 0 0-4-4h-2M9 13l3 3 3-3"/>'),
    checkin: wrap('<path d="M4 4v16M9 4v8M5 12h4a2 2 0 0 0 2-2V4M15 4v7a2 2 0 0 0 2 2h2V4M15 13v7"/>')
  };
  return map[action] || '';
}

function homeV5PillIcon(kind) {
  if (kind === 'heart') {
    return '<svg class="home-v5-pill-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20s-8-5-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 9c0 6-8 11-8 11Z"/></svg>';
  }
  return '<svg class="home-v5-pill-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7.2 14.2c0-2.2 1.5-3.6 3.4-3.6s3.4 1.4 3.4 3.6c0 2.1-1.4 3.4-3.4 3.4s-3.4-1.3-3.4-3.4Z"/><circle cx="6.2" cy="8.8" r="1"/><circle cx="8.7" cy="7.2" r="1"/><circle cx="11.4" cy="7.5" r="1"/><path d="M16 11.5c0-1.4.9-2.4 2.2-2.4s2.2 1 2.2 2.4c0 1.4-.9 2.3-2.2 2.3s-2.2-.9-2.2-2.3Z"/></svg>';
}

function renderHomeTimelineV5Cards(list, pinned, todayCN, todayTs, tsOf, isCanceledShow) {
  return list.map((item, idx) => {
    const displayArtist = item.artist === 'ONER' || String(item.city).includes('极尽声色') ? 'ONER' : item.artist;
    const badge = (ARTIST_COLORS[displayArtist] || ARTIST_COLORS['ONER']).bg;
    const isCanceled = typeof isTourCancelled === 'function' ? isTourCancelled(item) : (typeof isShowCanceled === 'function' && isShowCanceled(item));
    const isPostponed = typeof isShowPostponed === 'function' && isShowPostponed(item);
    const isRescheduled = typeof isShowRescheduled === 'function' && isShowRescheduled(item);
    const lifecycleChip = isCanceled
      ? `<span class="tour-status-badge is-cancelled">已取消</span>`
      : isRescheduled
        ? `<span class="show-status-chip show-status-chip--rescheduled">已改期${(typeof isShowEnded === 'function' && isShowEnded(item)) ? ' · 已落幕' : ''}</span>`
        : isPostponed
          ? `<span class="show-status-chip show-status-chip--postponed">已延期</span>`
          : '';
    const displayHomeTitle = typeof formatShowTitle === 'function' ? formatShowTitle(item, item.title || item.city) : (item.title || item.city);
    const safeTitle = String(displayHomeTitle || '').replace(/['"<>]/g, '');
    const titleHtml = (() => {
      const m = safeTitle.match(/^(.*?)([·・][^·・]{1,10}站)$/);
      if (m) {
        return `${escapeContributorText(m[1])}<span class="show-title-city">${escapeContributorText(m[2])}</span>`;
      }
      return escapeContributorText(safeTitle);
    })();
    const weatherCity = String(typeof window.extractCleanCity === 'function'
      ? window.extractCleanCity({ city: item.city, title: item.title, venue: item.venue })
      : item.city || '').replace(/['"<>]/g, '');
    const batchKind = item.isArchive ? 'archive' : 'ticket';
    const weekday = typeof showWeekdayLabel === 'function'
      ? showWeekdayLabel(item.date || item.show_date || item.showDate || '')
      : '';
    const itemDayTs = tsOf(item);
    const isEnded = !isNaN(itemDayTs) && itemDayTs < todayTs;
    const isToday = String(item.date || '').slice(0, 10) === todayCN;
    const slotState = typeof getShowSlotState === 'function' ? getShowSlotState(item) : null;
    const isLiveToday = Boolean(slotState && slotState.isToday && slotState.state === 'LIVE');
    const isEndedToday = Boolean(slotState && slotState.isToday && slotState.state === 'ENDED_TODAY');
    const isTodayShow = Boolean(slotState ? slotState.isToday : isToday);
    const isUpcomingShow = typeof isShowUpcomingOrToday === 'function' && isShowUpcomingOrToday(item.date);
    const planKey = (typeof planShowKeyOf === 'function')
      ? planShowKeyOf(item.cloudId, item.venue || item.city, item.city, item.date)
      : '';
    const plannedShow = isUpcomingShow && typeof isShowPlanned === 'function' && isShowPlanned(planKey);
    const statusChip = (isCanceled || isPostponed)
      ? ''
      : isLiveToday
        ? `<span class="timeline-live-badge showtime-status-pill">正在开演</span>`
        : isEndedToday
          ? `<span class="tl-state-chip bg-white border border-slate-300 text-slate-600">今日已演</span>`
          : isTodayShow
            ? `<span class="tl-state-chip bg-white border border-slate-300 text-slate-700">今日开演</span>`
            : `<span class="tl-state-chip ${isEnded ? 'bg-slate-100 text-slate-500' : 'bg-white border border-slate-300 text-slate-600'}">${isEnded ? '已落幕' : '待开演'}</span>`;
    const showtimePillHtml = isCanceled ? '' : buildShowtimePillHtml(item.slot, item.scheduleImgs, { galleryId: `home-showtime-${idx}`, title: safeTitle, showId: item.cloudId || item.id });
    const showtimeRowHtml = showtimePillHtml ? `<div class="showtime-meta-row">${showtimePillHtml}</div>` : '';
    const homePriceText = String(item.prices || '').trim();
    const homePriceHtml = homePriceText ? `<p class="home-price-row meta-expandable text-[11px] text-slate-600" data-full-text="${escapeContributorText(homePriceText)}" title="${escapeContributorText(homePriceText)}">${escapeContributorText(homePriceText)}</p>` : '';
    const homeSeatUrl = String(item.seatUrl || '').trim();
    const homeCloudId = String(item.cloudId == null ? '' : item.cloudId).replace(/['"<>]/g, '');
    const homeVenueName = String(item.venue || '场馆待定');
    const homeVenueArg = homeVenueName.replace(/['"<>]/g, '');
    const homeLiveUrl = `https://shijiao.xingpaste.com/?q=${encodeURIComponent(homeVenueName)}`;
    const homeCanShowLive = isUpcomingShow && !isCanceled;
    const homeHasVenue = Boolean(item.venue) && !(typeof isVenueFreeShow === 'function' && isVenueFreeShow(item));
    const homeSeatBtnHtml = (homeHasVenue && (homeSeatUrl || item.hasSeatMap))
      ? `<button type="button" onclick="event.stopPropagation(); openSeatMapForShow('${homeCloudId}', this.dataset.seatUrl || '', '座位图')" data-seat-url="${escapeContributorText(typeof seatMapInlineUrl === 'function' ? seatMapInlineUrl(homeSeatUrl) : homeSeatUrl)}" class="tour-action-btn home-v5-btn home-v5-btn--seat">查看座位图</button>`
      : '';
    const homeLiveBtnHtml = (homeHasVenue && homeCanShowLive)
      ? `<button type="button" onclick="event.stopPropagation(); requestExternalToolJump('${homeLiveUrl}', '视野 live（非官方座位视野工具站）', '${homeVenueArg}')" class="tour-action-btn home-v5-btn">视野 live ↗</button>`
      : '';
    const planPillHtml = `<button type="button" class="plan-chip tour-top-badge tl-plan-action v5-want-pill ${plannedShow ? 'is-active' : ''}" aria-pressed="${plannedShow ? 'true' : 'false'}" aria-label="想去（计划前往，不计入已观演）" title="标记计划前往（不计入已观演场次）" onclick="event.stopPropagation(); handleHomeTimelinePlan(${idx}, this)">${homeV5PillIcon('heart')}<span class="home-v5-pill-label">想去</span></button>`;
    const safeVenue = String(item.venue || '').replace(/['"<>]/g, '');
    const safeDate = String(item.date || '').replace(/['"<>]/g, '');
    const safeArtist = String(item.artist || 'ONER').replace(/['"<>]/g, '');
    const homeShowKey = typeof buildShowKey === 'function' ? buildShowKey(item.venue || item.city, safeTitle) : '';
    const footprintSaved = typeof findFootprintIndex === 'function' && findFootprintIndex({ showKey: homeShowKey, title: safeTitle, date: safeDate, venue: safeVenue }) >= 0;
    const footprintPillHtml = `<button type="button" title="添加或查看该场足迹（仅存本机）" aria-label="足迹" onclick="event.stopPropagation(); recordFootprintFromShow('${safeTitle}', '${safeDate}', '${safeVenue}', '${safeArtist}')" class="plan-chip footprint-chip tour-top-badge v5-foot-pill ${footprintSaved ? 'is-active' : ''}">${homeV5PillIcon('footprint')}<span class="home-v5-pill-label">足迹</span></button>`;
    const mobileExtraHtml = `${typeof tourPosterHistoryButtonHtml === 'function' ? tourPosterHistoryButtonHtml(item, safeTitle, 'tour-action-btn tl-detail-btn') : ''}${item.originalPosterUrl ? `<button type="button" class="tour-action-btn tl-detail-btn" data-official-poster="${String((typeof posterSrcFor === 'function') ? posterSrcFor(item, item.posterUrl || '') : (item.posterUrl || '')).replace(/"/g, '&quot;')}" data-original-poster="${String(item.originalPosterUrl).replace(/"/g, '&quot;')}" data-reschedule-info="${String(typeof buildRescheduleInfoText === 'function' ? buildRescheduleInfoText(item) : '').replace(/"/g, '&quot;')}" data-poster-title="${String(safeTitle).replace(/"/g, '&quot;')}" onclick="event.stopPropagation(); openPosterLightboxFromButton(this)">初版海报</button>` : ''}`;
    const mobileActionsHtml = mobileExtraHtml ? `<div class="tour-meta-actions timeline-meta-actions card-head-actions--mobile home-v5-extra">${mobileExtraHtml}</div>` : '';
    const posterInner = (() => {
      const ps = (typeof posterSrcFor === 'function') ? posterSrcFor(item, item.posterUrl) : item.posterUrl;
      return ps
        ? `<img src="${ps}" alt="${safeTitle}" data-original-poster="${String(item.originalPosterUrl || '').replace(/"/g, '&quot;')}" data-reschedule-info="${String(typeof buildRescheduleInfoText === 'function' ? buildRescheduleInfoText(item) : '').replace(/"/g, '&quot;')}" ${(typeof posterAttrsFor === 'function') ? posterAttrsFor(item, item.posterUrl, idx) : posterImgAttrs(ps, idx)} onload="this.classList.add(&#39;is-loaded&#39;)" onerror="handlePosterImageError(this)" onclick="event.stopPropagation(); openPosterLightbox(this.dataset.hdSrc || this.src, '${safeTitle}', this.dataset.originalPoster, undefined, this.dataset.rescheduleInfo)" class="cursor-zoom-in" />`
        : ((typeof posterPlaceholderHtml === 'function') ? posterPlaceholderHtml(safeTitle, item.cloudId || item.id || '') : `<div class="w-full h-full flex items-center justify-center text-xs font-bold text-slate-500">ONER</div>`);
    })();
    const quickButtons = [];
    const isVenueFree = typeof isVenueFreeShow === 'function' && isVenueFreeShow(item);
    if (!isVenueFree) {
      quickButtons.push({ action: 'traffic', label: '交通', expanded: 'false', extra: '' });
      quickButtons.push({ action: 'travel', label: '出行比价', expanded: '', extra: isCanceled ? 'disabled aria-disabled="true" hidden' : '' });
      if (item.venue) quickButtons.push({ action: 'security', label: '安检体验', expanded: 'false', extra: isCanceled ? 'disabled aria-disabled="true" hidden' : '' });
    }
    quickButtons.push({ action: 'buddy', label: '找搭子', expanded: '', extra: isCanceled ? 'disabled aria-disabled="true" hidden' : '' });
    if (!isVenueFree) quickButtons.push({ action: 'checkin', label: '同款打卡', expanded: '', extra: isCanceled ? 'disabled aria-disabled="true" hidden' : '' });
    const quickHtml = quickButtons.map(q => `<button type="button" class="tl-quick-btn home-v5-tile" data-tl-action="${q.action}" data-tl-idx="${idx}" ${q.expanded ? `aria-expanded="${q.expanded}"` : ''} ${q.extra}><span class="home-v5-tile-ic">${homeV5QuickIcon(q.action)}</span><span class="home-v5-tile-label">${q.label}</span></button>`).join('');
    return `
      <div class="p-3.5 rounded-xl metal-card timeline-card home-v5-card relative flex flex-col gap-2.5 ${item === pinned ? 'timeline-card-next' : ''} ${isCanceled ? 'timeline-card--canceled' : ''} ${isPostponed ? 'timeline-card--postponed' : ''}${(typeof adminBatchCardClass === 'function' ? adminBatchCardClass(batchKind, item.cloudId) : '')}" data-batch-card="${String(item.cloudId == null ? '' : item.cloudId).replace(/"/g, '&quot;')}">
        ${(typeof adminBatchCheckboxHtml === 'function' ? adminBatchCheckboxHtml(batchKind, item.cloudId) : '')}
        <div class="home-v5-title timeline-card-title show-card-title title-clickable" role="button" tabindex="0" title="点击查看完整演出信息与添加提醒" data-show-info data-info-title="${escapeContributorText(safeTitle)}" data-info-venue="${escapeContributorText(item.venue || '')}" data-info-price="${escapeContributorText(homePriceText)}" data-info-date="${escapeContributorText(item.date || '')}" data-info-slot="${escapeContributorText(item.slot || '')}" data-info-cloud-id="${escapeContributorText(item.cloudId == null ? '' : item.cloudId)}">${titleHtml}</div>
        <div class="home-v5-main">
          <div class="home-v5-poster poster-square-box tour-poster-wrap ${isCanceled ? ' is-cancelled' : ''}">
            ${posterInner}
            ${isCanceled ? '<span class="poster-cancelled-stamp">已取消</span>' : (isRescheduled ? '<span class="poster-rescheduled-stamp">已改期</span>' : '')}
          </div>
          <div class="home-v5-info timeline-card-body">
            <div class="home-v5-eyebrow">
              ${(!isVenueFreeShow(item) && typeof hasShowPerks === 'function' && hasShowPerks(item.perks)) ? `<button type="button" class="home-v5-perks perks-title-badge" data-tl-action="perks" data-tl-idx="${idx}" aria-expanded="false">限定福利</button>` : ''}
              ${lifecycleChip}
              ${statusChip ? `<span class="home-v5-status">${statusChip}</span>` : ''}
            </div>
            <div class="home-v5-meta timeline-card-meta">
              ${isCanceled
                ? `<span class="timeline-meta-line timeline-meta-date show-canceled-date">${item.date} ${weekday}</span>`
                : `<button type="button" class="timeline-meta-line timeline-meta-date meta-date-ics v5-meta-line" title="点击添加到日历提醒" onclick="event.stopPropagation(); handleHomeTimelineCalendarClick(${idx})"><svg class="v5-meta-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4M16 3v4M3 10h18"/></svg>${item.date} ${weekday}</button>`}
              <span class="timeline-weather-badge" data-weather-badge data-weather-city="${weatherCity}" data-weather-date="${item.date}" hidden></span>
              ${typeof tourRescheduleOriginHtml === 'function' ? tourRescheduleOriginHtml(item) : ''}
              ${typeof tourReschedulePillHtml === 'function' ? tourReschedulePillHtml(item) : ''}
              ${item.venue ? `<div class="timeline-meta-line timeline-meta-venue meta-expandable v5-meta-line" data-full-text="${escapeContributorText(item.venue)}" title="${escapeContributorText(item.venue)}"><svg class="v5-meta-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21s7-5.6 7-11a7 7 0 1 0-14 0c0 5.4 7 11 7 11Z"/><circle cx="12" cy="10" r="2.5"/></svg>${escapeContributorText(item.venue)}</div>` : ''}
              ${showtimeRowHtml}
              ${homePriceHtml}
            </div>
            <div class="home-v5-poster-actions">${planPillHtml}${footprintPillHtml}</div>
          </div>
        </div>
        <div class="home-v5-sale">${homeTimelineSaleStatusHtml(item, { isCanceled, idx })}</div>
        <div class="home-v5-actions">${homeSeatBtnHtml}${homeLiveBtnHtml}</div>
        ${mobileActionsHtml}
        <div class="tl-quick-bar home-v5-quick" data-tl-bar="${idx}">${quickHtml}</div>
      </div>
    `;
  }).join('');
}

function renderHomeV5SkeletonCards() {
  const card = `<div class="home-v5-skeleton-card" aria-hidden="true">
    <div class="home-v5-skeleton-main">
      <span class="sk-poster"></span>
      <div class="sk-info">
        <span class="sk-line sk-line--xs"></span>
        <span class="sk-line sk-line--lg"></span>
        <span class="sk-line sk-line--md"></span>
        <span class="sk-line sk-line--md"></span>
      </div>
    </div>
    <span class="sk-rule"></span>
    <div class="sk-sale"><span class="sk-line sk-line--sm"></span><span class="sk-line sk-line--xs"></span></div>
    <div class="sk-actions"><span></span><span></span></div>
    <div class="sk-tiles"><span></span><span></span><span></span><span></span><span></span></div>
  </div>`;
  return card + card + card;
}

function renderUpcomingMiniTimeline() {
  const box = document.getElementById('home-upcoming-timeline');
  if (!box) return;
  const all = buildHomeTimelineList().slice();
  const todayCN = typeof getBeijingNow === 'function' ? getBeijingNow().ymd : todayYmd();
  const todayTs = new Date(todayCN + 'T00:00:00').getTime();
  const tsOf = item => {
    const raw = String(item.date || '').slice(0, 10);
    const t = new Date(raw + 'T00:00:00').getTime();
    return isNaN(t) ? NaN : t;
  };
  const isEndedShow = item => {
    if (typeof isShowEnded === 'function' && isShowEnded(item)) return true;
    const statusRaw = String(item.status || '').toLowerCase();
    return /(ended|已落幕|已结束|已收官|finished|past)/.test(statusRaw);
  };
  const isCanceledShow = item => (typeof isTourCancelled === 'function' ? isTourCancelled(item) : false);
  // 取消场次保留提示卡片，但不作为「下一场」倒计时目标。
  const upcoming = all
    .filter(item => !isNaN(tsOf(item)))
    .filter(item => tsOf(item) >= todayTs)
    .filter(item => !isEndedShow(item))
    .sort((a, b) => tsOf(a) - tsOf(b));
  const pinned = upcoming.find(item => !isCanceledShow(item)) || null;
  const list = upcoming.slice(0, 4);
  const useHomeV5 = typeof isHomeV5TrialEnabled === 'function' && isHomeV5TrialEnabled();
  box.classList.toggle('is-rail', list.length > 1);
  if (!list.length) {
    if (useHomeV5 && !window.__homeTourDataReady) {
      box.classList.add('is-home-v5-skeleton');
      box.innerHTML = renderHomeV5SkeletonCards();
      const skeletonHint = document.getElementById('home-upcoming-swipe-hint');
      if (skeletonHint) { skeletonHint.classList.add('hidden'); skeletonHint.textContent = ''; }
      return;
    }
    box.classList.remove('is-home-v5-skeleton');
    box.innerHTML = `<div class="p-4 rounded-xl metal-card text-xs text-slate-400 show-empty-upcoming">
      <p class="show-empty-upcoming-text">✨ 近期暂无待演场次，去「演出」回顾往期巡演吧</p>
      <button type="button" class="show-empty-archive-btn" onclick="goToPastArchive()">🏛️ 浏览往期巡演档案 →</button>
    </div>`;
    return;
  }

  box.classList.remove('is-home-v5-skeleton');
  box.innerHTML = useHomeV5
    ? renderHomeTimelineV5Cards(list, pinned, todayCN, todayTs, tsOf, isCanceledShow)
    : list.map((item, idx) => {
    const displayArtist = item.artist === 'ONER' || String(item.city).includes('极尽声色') ? 'ONER' : item.artist;
    const badge = (ARTIST_COLORS[displayArtist] || ARTIST_COLORS['ONER']).bg;
    const isCanceled = typeof isTourCancelled === 'function' ? isTourCancelled(item) : (typeof isShowCanceled === 'function' && isShowCanceled(item));
    const isPostponed = typeof isShowPostponed === 'function' && isShowPostponed(item);
    const isRescheduled = typeof isShowRescheduled === 'function' && isShowRescheduled(item);
    const lifecycleChip = isCanceled
      ? `<span class="tour-status-badge is-cancelled">🚫 已取消</span>`
      : isRescheduled
        ? `<span class="show-status-chip show-status-chip--rescheduled">🔄 已改期${(typeof isShowEnded === 'function' && isShowEnded(item)) ? ' · 已落幕' : ''}</span>`
        : isPostponed
          ? `<span class="show-status-chip show-status-chip--postponed">⏳ 已延期</span>`
          : '';
    const displayHomeTitle = typeof formatShowTitle === 'function' ? formatShowTitle(item, item.title || item.city) : (item.title || item.city);
    const safeTitle = String(displayHomeTitle || '').replace(/['"<>]/g, '');
    const titleHtml = (() => {
      const m = safeTitle.match(/^(.*?)([·・][^·・]{1,10}站)$/);
      if (m) {
        return `${escapeContributorText(m[1])}<span class="show-title-city">${escapeContributorText(m[2])}<span class="title-chevron" aria-hidden="true">›</span></span>`;
      }
      return `${escapeContributorText(safeTitle)}<span class="title-chevron" aria-hidden="true">›</span>`;
    })();
    const weatherCity = String(typeof window.extractCleanCity === 'function'
      ? window.extractCleanCity({ city: item.city, title: item.title, venue: item.venue })
      : item.city || '').replace(/['"<>]/g, '');
    const batchKind = item.isArchive ? 'archive' : 'ticket';
    const weekday = typeof showWeekdayLabel === 'function'
      ? showWeekdayLabel(item.date || item.show_date || item.showDate || '')
      : '';
    const itemDayTs = tsOf(item);
    const isEnded = !isNaN(itemDayTs) && itemDayTs < todayTs;
    const isToday = String(item.date || '').slice(0, 10) === todayCN;
    const isFuture = !isEnded && !isToday;
    const slotState = typeof getShowSlotState === 'function' ? getShowSlotState(item) : null;
    const isLiveToday = Boolean(slotState && slotState.isToday && slotState.state === 'LIVE');
    const isEndedToday = Boolean(slotState && slotState.isToday && slotState.state === 'ENDED_TODAY');
    const isTodayShow = Boolean(slotState ? slotState.isToday : isToday);
    const isUpcomingShow = typeof isShowUpcomingOrToday === 'function' && isShowUpcomingOrToday(item.date);
    const planKey = (typeof planShowKeyOf === 'function')
      ? planShowKeyOf(item.cloudId, item.venue || item.city, item.city, item.date)
      : '';
    const plannedShow = isUpcomingShow && typeof isShowPlanned === 'function' && isShowPlanned(planKey);
    const statusChip = (isCanceled || isPostponed)
      ? ''
      : isLiveToday
        ? `<span class="timeline-live-badge showtime-status-pill">🎤 正在开演</span>`
        : isEndedToday
          ? `<span class="tl-state-chip bg-white border border-slate-300 text-slate-600">✨ 今日已演</span>`
          : isTodayShow
            ? `<span class="tl-state-chip bg-white border border-slate-300 text-slate-700">🔥 今日开演</span>`
            : (item === pinned)
              ? `<span class="timeline-next-badge tl-state-chip">⚡ 下一场</span>`
              : `<span class="tl-state-chip ${isEnded ? 'bg-slate-100 text-slate-500' : 'bg-white border border-slate-300 text-slate-600'}">${isEnded ? '已落幕' : '待开演'}</span>`;
    const showtimePillHtml = isCanceled ? '' : buildShowtimePillHtml(item.slot, item.scheduleImgs, { galleryId: `home-showtime-${idx}`, title: safeTitle, showId: item.cloudId || item.id });
    const showtimeRowHtml = showtimePillHtml ? `<div class="showtime-meta-row">${showtimePillHtml}</div>` : '';
    const homePriceText = String(item.prices || '').trim();
    const homePriceHtml = homePriceText ? `<p class="home-price-row meta-expandable text-[11px] text-slate-600" data-full-text="${escapeContributorText(homePriceText)}" title="${escapeContributorText(homePriceText)}">💰 ${homePriceText}</p>` : '';
    const homeSeatUrl = String(item.seatUrl || '').trim();
    const homeCloudId = String(item.cloudId == null ? '' : item.cloudId).replace(/['"<>]/g, '');
    const homeVenueName = String(item.venue || '场馆待定');
    const homeVenueArg = homeVenueName.replace(/['"<>]/g, '');
    const homeLiveUrl = `https://shijiao.xingpaste.com/?q=${encodeURIComponent(homeVenueName)}`;
    const homeCanShowLive = isUpcomingShow && !isCanceled;
    const homeHasVenue = Boolean(item.venue) && !(typeof isVenueFreeShow === 'function' && isVenueFreeShow(item));
    const homeSeatBtnHtml = (homeHasVenue && (homeSeatUrl || item.hasSeatMap)) ? `<button type="button" onclick="event.stopPropagation(); openSeatMapForShow('${homeCloudId}', this.dataset.seatUrl || '', '座位图')" data-seat-url="${escapeContributorText(typeof seatMapInlineUrl === 'function' ? seatMapInlineUrl(homeSeatUrl) : homeSeatUrl)}" class="tour-action-btn tour-action-btn--mini">💺 查看座位图</button>` : '';
    const homeLiveBtnHtml = (homeHasVenue && homeCanShowLive) ? `<button type="button" onclick="event.stopPropagation(); requestExternalToolJump('${homeLiveUrl}', '视野 live（非官方座位视野工具站）', '${homeVenueArg}')" class="tour-action-btn tour-action-btn--mini">🔭 视野 live ↗</button>` : '';
    const homeVenueActionsHtml = (!isCanceled && (homeSeatBtnHtml || homeLiveBtnHtml)) ? `<div class="card-venue-actions--desktop"><div class="card-venue-quick-pair">${homeSeatBtnHtml}${homeLiveBtnHtml}</div></div>` : '';
    const planPillHtml = (isUpcomingShow && !isCanceled)
      ? `<button type="button" class="plan-chip tour-top-badge tl-plan-action ${plannedShow ? 'is-active' : ''}" aria-pressed="${plannedShow ? 'true' : 'false'}" title="标记计划前往（不计入已观演场次）" onclick="event.stopPropagation(); handleHomeTimelinePlan(${idx}, this)">${plannedShow ? '✓ 想去' : '+ 想去'}</button>`
      : '';
    const safeVenue = String(item.venue || '').replace(/['"<>]/g, '');
    const safeDate = String(item.date || '').replace(/['"<>]/g, '');
    const safeArtist = String(item.artist || 'ONER').replace(/['"<>]/g, '');
    const homeShowKey = typeof buildShowKey === 'function' ? buildShowKey(item.venue || item.city, safeTitle) : '';
    const footprintSaved = typeof findFootprintIndex === 'function' && findFootprintIndex({ showKey: homeShowKey, title: safeTitle, date: safeDate, venue: safeVenue }) >= 0;
    const footprintPillHtml = isCanceled ? '' : `<button type="button" title="添加或查看该场足迹（仅存本机）" onclick="event.stopPropagation(); recordFootprintFromShow('${safeTitle}', '${safeDate}', '${safeVenue}', '${safeArtist}')" class="plan-chip footprint-chip tour-top-badge ${footprintSaved ? 'is-active' : ''}">${footprintSaved ? '✓ 足迹' : '+ 足迹'}</button>`;
    const mobileExtraHtml = `${typeof tourPosterHistoryButtonHtml === 'function' ? tourPosterHistoryButtonHtml(item, safeTitle, 'tour-action-btn tl-detail-btn') : ''}${item.originalPosterUrl ? `<button type="button" class="tour-action-btn tl-detail-btn" data-official-poster="${String((typeof posterSrcFor === 'function') ? posterSrcFor(item, item.posterUrl || '') : (item.posterUrl || '')).replace(/"/g, '&quot;')}" data-original-poster="${String(item.originalPosterUrl).replace(/"/g, '&quot;')}" data-reschedule-info="${String(typeof buildRescheduleInfoText === 'function' ? buildRescheduleInfoText(item) : '').replace(/"/g, '&quot;')}" data-poster-title="${String(safeTitle).replace(/"/g, '&quot;')}" onclick="event.stopPropagation(); openPosterLightboxFromButton(this)">🖼️ 初版海报</button>` : ''}`;
    const mobileActionsHtml = mobileExtraHtml ? `<div class="tour-meta-actions timeline-meta-actions card-head-actions--mobile">${mobileExtraHtml}</div>` : '';
    const topTagsHtml = (lifecycleChip || planPillHtml || footprintPillHtml) ? `<div class="tour-top-tags">${lifecycleChip}${planPillHtml}${footprintPillHtml}</div>` : '';
    return `
      <div class="p-3.5 rounded-xl metal-card timeline-card relative flex flex-col gap-2.5 ${item === pinned ? 'timeline-card-next' : ''} ${isCanceled ? 'timeline-card--canceled' : ''} ${isPostponed ? 'timeline-card--postponed' : ''}${(typeof adminBatchCardClass === 'function' ? adminBatchCardClass(batchKind, item.cloudId) : '')}" data-batch-card="${String(item.cloudId == null ? '' : item.cloudId).replace(/"/g, '&quot;')}">
        ${(typeof adminBatchCheckboxHtml === 'function' ? adminBatchCheckboxHtml(batchKind, item.cloudId) : '')}
        <div class="timeline-card-main flex items-start gap-3 min-w-0 w-full">
          <div class="w-12 poster-square-box tour-poster-wrap shrink-0${isCanceled ? ' is-cancelled' : ''}">
            ${(() => { const ps = (typeof posterSrcFor === 'function') ? posterSrcFor(item, item.posterUrl) : item.posterUrl; return ps ? `<img src="${ps}" alt="${safeTitle}" data-original-poster="${String(item.originalPosterUrl || '').replace(/"/g, '&quot;')}" data-reschedule-info="${String(typeof buildRescheduleInfoText === 'function' ? buildRescheduleInfoText(item) : '').replace(/"/g, '&quot;')}" ${(typeof posterAttrsFor === 'function') ? posterAttrsFor(item, item.posterUrl, idx) : posterImgAttrs(ps, idx)} onload="this.classList.add(&#39;is-loaded&#39;)" onerror="handlePosterImageError(this)" onclick="event.stopPropagation(); openPosterLightbox(this.dataset.hdSrc || this.src, '${safeTitle}', this.dataset.originalPoster, undefined, this.dataset.rescheduleInfo)" class="cursor-zoom-in" />` : ((typeof posterPlaceholderHtml === 'function') ? posterPlaceholderHtml(safeTitle, item.cloudId || item.id || '') : `<div class="w-full h-full flex items-center justify-center text-xs font-bold text-slate-500">ONER</div>`); })()}
            ${isCanceled ? '<span class="poster-cancelled-stamp">已取消</span>' : (isRescheduled ? '<span class="poster-rescheduled-stamp">已改期</span>' : '')}
          </div>
          <div class="timeline-card-body min-w-0 flex-1">
            <div class="timeline-title-row flex items-center gap-2">
              <span class="timeline-artist-badge text-[10px] px-1.5 py-0.5 rounded text-white font-semibold shrink-0" style="background:${badge}">${displayArtist}</span>
              ${topTagsHtml}
              <div class="card-head-right">
                ${statusChip}
              </div>
            </div>
            <div class="show-card-title-row">
              <div class="timeline-card-title show-card-title title-clickable font-bold text-sm text-slate-900 leading-snug break-words" role="button" tabindex="0" title="点击查看完整演出信息与添加提醒" data-show-info data-info-title="${escapeContributorText(safeTitle)}" data-info-venue="${escapeContributorText(item.venue || '')}" data-info-price="${escapeContributorText(homePriceText)}" data-info-date="${escapeContributorText(item.date || '')}" data-info-slot="${escapeContributorText(item.slot || '')}" data-info-cloud-id="${escapeContributorText(item.cloudId == null ? '' : item.cloudId)}">${titleHtml}</div>
              ${(!isVenueFreeShow(item) && typeof hasShowPerks === 'function' && hasShowPerks(item.perks)) ? `<button type="button" class="perks-title-badge" data-tl-action="perks" data-tl-idx="${idx}" aria-expanded="false">🎟️ 限定福利</button>` : ''}
            </div>
            <div class="timeline-card-meta text-xs text-slate-500 mt-1">
              <div class="card-venue-meta-main">
              <div class="timeline-meta-head">
                ${isCanceled
                  ? `<span class="timeline-meta-line timeline-meta-date show-canceled-date">📅 ${item.date} ${weekday}</span>`
                  : `<button type="button" class="timeline-meta-line timeline-meta-date meta-date-ics" title="点击添加到日历提醒"
                  onclick="event.stopPropagation(); handleHomeTimelineCalendarClick(${idx})">📅 ${item.date} ${weekday}</button>`}
                <span class="timeline-weather-badge" data-weather-badge data-weather-city="${weatherCity}" data-weather-date="${item.date}" hidden></span>
              </div>
              ${typeof tourRescheduleOriginHtml === 'function' ? tourRescheduleOriginHtml(item) : ''}
              ${typeof tourReschedulePillHtml === 'function' ? tourReschedulePillHtml(item) : ''}
              ${item.venue ? `<div class="timeline-meta-line timeline-meta-venue meta-expandable" data-full-text="${escapeContributorText(item.venue)}" title="${escapeContributorText(item.venue)}">📍 ${escapeContributorText(item.venue)}<span class="venue-copy-ico" aria-hidden="true">📋</span></div>` : ''}
              ${showtimeRowHtml}
              ${homePriceHtml}
              ${homeTimelineSaleStatusHtml(item, { isCanceled, idx })}
              ${isCanceled && typeof getShowCancelNote === 'function' && getShowCancelNote(item) ? `<p class="show-cancel-note">📝 ${escapeContributorText(getShowCancelNote(item))}</p>` : ''}
              ${homeVenueActionsHtml}
              </div>
            </div>
          </div>
        </div>
        ${mobileActionsHtml}
        <div class="tl-quick-bar" data-tl-bar="${idx}">
          ${!isVenueFreeShow(item) ? `<button type="button" class="tl-quick-btn" data-tl-action="traffic" data-tl-idx="${idx}" aria-expanded="false">🚇 交通</button>
          <button type="button" class="tl-quick-btn" data-tl-action="travel" data-tl-idx="${idx}" ${isCanceled ? 'disabled aria-disabled="true" hidden' : ''}>🚄 出行比价</button>
          <button type="button" class="tl-quick-btn" data-tl-action="checkin" data-tl-idx="${idx}" ${isCanceled ? 'disabled aria-disabled="true" hidden' : ''}>🍜 同款打卡</button>` : ''}
          ${item.venue && !isVenueFreeShow(item) ? `<button type="button" class="tl-quick-btn" data-tl-action="security" data-tl-idx="${idx}" aria-expanded="false" ${isCanceled ? 'disabled aria-disabled="true" hidden' : ''}>🛡️ 安检体验</button>` : ''}
          <button type="button" class="tl-quick-btn" data-tl-action="buddy" data-tl-idx="${idx}" ${isCanceled ? 'disabled aria-disabled="true" hidden' : ''}>🤝 找搭子</button>
        </div>
      </div>
    `;
  }).join('');

  homeTimelineRecords = list;
  // 开屏期间就并发预加载首屏海报（前 6 张），撤遮罩即可见
  if (typeof preloadPosterImages === 'function') {
    preloadPosterImages(list.map(it => (typeof posterSrcFor === 'function' ? posterSrcFor(it, it.posterUrl) : it.posterUrl)), 6);
  }
  if (typeof ensurePosterImagesVisible === 'function') {
    ensurePosterImagesVisible(box);
    [0, 80, 300, 900].forEach(ms => setTimeout(() => ensurePosterImagesVisible(box), ms));
  }
  box.querySelectorAll('[data-tl-action]').forEach(btn => {
    btn.addEventListener('click', ev => {
      ev.stopPropagation();
      ev.preventDefault();
      handleHomeTimelineAction(btn.dataset.tlAction, Number(btn.dataset.tlIdx), btn);
    });
  });

  hydrateHomeTimelineWeather(box);
  // 首次渲染立即填充一次倒计时文字（全局每秒 tick，到点自动切换为已开票 / 已售罄）
  if (typeof updateCountdowns === 'function') {
    try { updateCountdowns(); } catch (e) { /* 忽略 */ }
  }
  setupHomeTimelineSwipeHint(list.length);
}

// 手机端多场时可横向滑动：底部提示当前是第几场
function setupHomeTimelineSwipeHint(count) {
  const hintEl = document.getElementById('home-upcoming-swipe-hint');
  const rail = document.getElementById('home-upcoming-timeline');
  if (!hintEl || !rail) return;
  const v5 = typeof isHomeV5TrialEnabled === 'function' && isHomeV5TrialEnabled();
  const isMobile = window.matchMedia && window.matchMedia(
    v5 ? '(max-width: 1023.98px)' : '(max-width: 639.98px)'
  ).matches;
  if (rail._swipeHandler) {
    rail.removeEventListener('scroll', rail._swipeHandler);
    rail._swipeHandler = null;
  }
  if (rail._swipeResizeHandler) {
    window.removeEventListener('resize', rail._swipeResizeHandler);
    rail._swipeResizeHandler = null;
  }
  if (count <= 1 || !isMobile) {
    hintEl.classList.add('hidden');
    hintEl.innerHTML = '';
    return;
  }
  hintEl.classList.remove('hidden');
  if (v5) {
    hintEl.innerHTML = `<span class="home-v5-progress-track" role="progressbar" aria-label="演出滑动进度" aria-valuemin="1" aria-valuemax="${count}" aria-valuenow="1"><span class="home-v5-progress-fill"></span></span>`;
  }
  const update = () => {
    const card = rail.querySelector('.timeline-card');
    const step = card ? card.getBoundingClientRect().width + 10 : 1;
    const idx = Math.min(count, Math.max(1, Math.round(rail.scrollLeft / step) + 1));
    if (v5) {
      const track = hintEl.querySelector('.home-v5-progress-track');
      const fill = hintEl.querySelector('.home-v5-progress-fill');
      if (track && fill) {
        const maxScroll = Math.max(1, rail.scrollWidth - rail.clientWidth);
        const ratio = Math.min(1, Math.max(0, (rail.scrollLeft + rail.clientWidth) / Math.max(1, rail.scrollWidth)));
        fill.style.width = `${(ratio * 100).toFixed(2)}%`;
        track.setAttribute('aria-valuenow', String(idx));
      }
      return;
    }
    hintEl.textContent = `👈 左右滑动查看更多 · ${idx}/${count} 👉`;
  };
  rail._swipeHandler = update;
  rail._swipeResizeHandler = update;
  rail.addEventListener('scroll', update, { passive: true });
  window.addEventListener('resize', update);
  update();
  setTimeout(update, 60);
}

let homeTimelineWeatherToken = 0;

function hydrateHomeTimelineWeather(box) {
  const badges = Array.from(box.querySelectorAll('[data-weather-badge]'));
  if (!badges.length || typeof window.fetchTourCityWeather !== 'function') return;
  const token = ++homeTimelineWeatherToken;
  let cursor = 0;

  const worker = async () => {
    while (cursor < badges.length) {
      const badge = badges[cursor++];
      if (!badge || !badge.isConnected) continue;
      const city = badge.dataset.weatherCity || '';
      const date = badge.dataset.weatherDate || '';
      if (!city || !date) {
        badge.hidden = true;
        continue;
      }
      badge.textContent = '🌤️ 天气加载中…';
      badge.hidden = false;
      const text = await window.fetchTourCityWeather(city, date);
      if (token !== homeTimelineWeatherToken || !badge.isConnected) return;
      if (text) {
        badge.textContent = text;
        badge.title = `${city} ${date} 天气`;
        badge.hidden = false;
      } else {
        badge.textContent = '';
        badge.hidden = true;
      }
    }
  };

  const workerCount = Math.min(2, badges.length);
  Promise.all(Array.from({ length: workerCount }, worker)).catch(() => {});
}


// ================= 首页微时间轴：底部 5 项实用功能（交通 / 安检 / 搭子 / 日历 / 地图） =================
let homeTimelineRecords = [];

function closeHomeTimelinePanels(exceptCard) {
  document.querySelectorAll('#home-upcoming-timeline .tl-quick-panel').forEach(panel => {
    if (exceptCard && panel.closest('.timeline-card') === exceptCard) return;
    panel.remove();
  });
  document.querySelectorAll('#home-upcoming-timeline [data-tl-action]').forEach(btn => {
    if (exceptCard && btn.closest('.timeline-card') === exceptCard) return;
    btn.classList.remove('is-active');
    btn.setAttribute('aria-expanded', 'false');
  });
}


// 🎫 计划前往：首页微时间轴卡片右上角，与档案页共用同一份本机标记
function handleHomeTimelinePlan(idx, btn) {
  const rec = homeTimelineRecords[idx];
  if (!rec) return;
  const key = (typeof planShowKeyOf === 'function')
    ? planShowKeyOf(rec.cloudId, rec.venue || rec.city, rec.city, rec.date)
    : String(rec.cloudId);
  if (!key) {
    toastError('该场次暂无可用的场次标识');
    return;
  }
  if (typeof togglePlannedShowFromCard === 'function') {
    togglePlannedShowFromCard(btn, key);
  } else {
    const on = togglePlannedShow(key);
    if (btn) {
      btn.classList.toggle('is-active', on);
      btn.textContent = on ? '✓ 计划前往' : '🎫 计划前往';
    }
    showToast(on ? '已加入「计划前往」，不计入已观演' : '已取消「计划前往」');
  }
}

// 首页时间轴的日期行与时间胶囊共用同一个日历入口
function handleHomeTimelineCalendarClick(idx) {
  const rec = homeTimelineRecords[idx];
  if (!rec) return;
  try {
    return handleShowCalendarClick(rec.cloudId, rec);
  } catch (e) {
    toastError(`日历生成失败：${e.message}`);
  }
}

// 首页卡片倒计时：点一下直接把本轮开票时间存进系统日历（与「演出」页同一个 /api/ics 通道）
function handleHomeTimelineSaleReminder(idx) {
  const rec = homeTimelineRecords[idx];
  if (!rec) return toastError('未找到该场次，请刷新页面后重试');
  const state = typeof getEventStatus === 'function'
    ? getEventStatus({ ...rec, show_date: rec.date || rec.show_date })
    : null;
  const round = state && state.nextRound;
  if (!round || !round.sale_time) return toastError('本轮开票时间已到或已结束，无需再设提醒');
  if (typeof exportSaleRoundICS !== 'function') return toastError('日历功能未加载，请刷新页面重试');
  return exportSaleRoundICS(rec.cloudId, round.sale_time);
}


function handleHomeTimelineAction(action, idx, btn) {
  const rec = homeTimelineRecords[idx];
  const card = btn.closest('.timeline-card');
  if (!rec || !card) return;
  const safeTitle = String(rec.city || rec.title || '').replace(/['"<>]/g, '');
  const safeVenue = String(rec.venue || rec.city || '').replace(/['"<>]/g, '');
  const esc = v => String(v == null ? '' : v).replace(/['"<>]/g, '');

  if (action === 'traffic') {
    const text = String((typeof getShowTransport === 'function' ? getShowTransport(rec) : rec.transport) || '暂无该场次的交通指南，可在「演出」中补充。').replace(/[<>]/g, '');
    const entryGuide = String(rec.entryGuide || '').replace(/[<>]/g, '');
    const transportImgs = typeof metaImgsOf === 'function' ? metaImgsOf(rec, 'transportImgs') : [];
    const entryImgs = typeof metaImgsOf === 'function' ? metaImgsOf(rec, 'entryImgs') : [];
    const transportImgsHtml = typeof imgsStripHtml === 'function' ? imgsStripHtml(transportImgs, 'guide', '交通路线图') : '';
    const entryImgsHtml = typeof imgsStripHtml === 'function' ? imgsStripHtml(entryImgs, 'guide', '入场指引图') : '';
    const exitCard = typeof buildExitGuideCard === 'function' ? buildExitGuideCard(rec) : '';
    closeHomeTimelinePanels();
    if (typeof openShowFeatureModal === 'function') {
      openShowFeatureModal({
        title: `🚇 场馆交通与入场指南${safeVenue ? ` · ${safeVenue}` : ''}`,
        sub: [safeTitle, String(rec.date || '')].filter(Boolean).join(' · '),
        html: `<div class="exit-guide-stack">
          <div class="exit-guide-transport"><div class="exit-guide-transport-title">🚇 交通路线</div><div class="feature-text">${text.replace(/\n/g, '<br />')}</div>${transportImgsHtml}</div>
          ${entryGuide || entryImgs.length ? `<div class="exit-guide-transport" style="margin-top:10px;background:#fffbeb;border-color:#fde68a;"><div class="exit-guide-transport-title">🎫 入场须知</div>${entryGuide ? `<div class="feature-text">${entryGuide.replace(/\n/g, '<br />')}</div>` : ''}${entryImgsHtml}</div>` : ''}
          ${exitCard}
        </div>`
      });
    }
    return;
  }

  if (action === 'perks') {
    const perksHtml = typeof buildPerksFoldHtml === 'function' ? buildPerksFoldHtml(rec.perks) : '';
    if (!perksHtml) return;
    const foldTitle = typeof getPerksFoldTitle === 'function' ? getPerksFoldTitle(rec.perks) : '🎟️ 场次限定福利';
    closeHomeTimelinePanels();
    if (typeof openShowFeatureModal === 'function') {
      openShowFeatureModal({
        title: `${foldTitle}${safeTitle ? ` · ${safeTitle}` : ''}`,
        sub: [safeTitle, String(rec.date || '')].filter(Boolean).join(' · '),
        html: `<div class="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700 leading-relaxed">${perksHtml}</div>`
      });
    }
    return;
  }

  if (action === 'travel') {
    if (typeof openTravelHelper === 'function') {
      openTravelHelper({ city: rec.city, venue: rec.venue, date: rec.date, title: rec.city });
    }
    return;
  }

  if (action === 'checkin') {
    if (typeof openCheckinHelper === 'function') {
      openCheckinHelper({ city: rec.city, venue: rec.venue, date: rec.date, title: rec.city });
    }
    return;
  }

  if (action === 'security') {
    // 直接复用档案页同款安检标签投票渲染：这里只放渲染宿主，
    // buildVenueExperienceDrawerHTML 返回的外层是 hidden 抽屉，塞进来会变空白框
    const showKey = (typeof buildShowKey === 'function')
      ? buildShowKey(rec.venue || rec.city, safeTitle)
      : `${rec.venue || rec.city}::${safeTitle}`;
    const safeKey = showKey.replace(/['"<>]/g, '');
    closeHomeTimelinePanels();
    if (typeof openShowFeatureModal === 'function') {
      openShowFeatureModal({
        title: `🛡️ 场馆安检体验${safeVenue ? ` · ${safeVenue}` : ''}`,
        sub: [safeTitle, String(rec.date || '')].filter(Boolean).join(' · '),
        html: `
          <div class="tl-quick-panel-inner tl-sec-panel">
            <div data-security-vote data-show-key="${safeKey}" data-venue="${safeVenue}">
              <div class="tl-sec-loading">⏳ 正在同步全场安检投票…</div>
            </div>
            <button type="button" class="tl-sec-more" onclick="switchMainTab('shows')">在「演出」查看完整安检记录 ↗</button>
          </div>`,
        onOpen: () => {
          if (typeof hydrateSecurityVoteBlocks === 'function') hydrateSecurityVoteBlocks();
        }
      });
    }
    return;
  }

  if (action === 'buddy') {
    closeHomeTimelinePanels();
    if (typeof switchMainTab === 'function') switchMainTab('shows');
    const cid = rec.cloudId;
    window.setTimeout(() => {
      const cardEl = cid != null ? document.querySelector(`[data-show-card="${String(cid)}"]`) : null;
      const trigger = cardEl ? cardEl.querySelector('[data-footer-tab="buddy"]') : null;
      if (trigger && typeof openCardFeatureModal === 'function') {
        const panel = document.querySelector(`[data-buddy-card="${String(cid)}"]`);
        if (panel) panel.dataset.ready = '0';
        openCardFeatureModal(trigger, 'buddy');
        return;
      }
      const panel = document.querySelector(`[data-buddy-card="${String(cid)}"]`);
      // 该场次不在当前档案列表里时，退化成提示浮窗，绝不再往卡片内部塞面板
      if (!panel) {
        if (typeof openShowFeatureModal === 'function') {
          openShowFeatureModal({
            title: `🤝 同场观演找搭子${safeVenue ? ` · ${safeVenue}` : ''}`,
            sub: [safeTitle, String(rec.date || '')].filter(Boolean).join(' · '),
            html: `<div class="feature-text">这场演出的档案还在同步，稍后可在「演出」页对应卡片里发布或查看搭子信息。</div>`
          });
        }
        return;
      }
      if (typeof openShowFeatureModal === 'function') {
        openShowFeatureModal({
          title: `🤝 同场观演找搭子 · ${safeTitle || safeVenue}`,
          sub: [safeVenue, String(rec.date || '')].filter(Boolean).join(' · '),
          panel: panel,
          onOpen: () => {
            window.__buddyActiveEventId = cid;
            if (typeof refreshBuddyPanel === 'function' && cid != null) {
              try { refreshBuddyPanel(String(cid)); } catch (e) { /* ignore */ }
            }
          }
        });
        return;
      }
      panel.classList.remove('hidden');
      panel.scrollIntoView({ behavior: 'smooth', block: 'center' });
      if (typeof refreshBuddyPanel === 'function' && cid != null) {
        try { refreshBuddyPanel(String(cid)); } catch (e) { /* ignore */ }
      }
    }, 120);
    return;
  }

  if (action === 'calendar') {
    if (rec.cloudId != null && typeof exportShowICS === 'function') {
      try { exportShowICS(rec.cloudId); } catch (e) { console.warn('日历生成失败', e); }
    }
    return;
  }

  // 地图导航已收拢进「🚄 出行比价 → 🚇 同城交通」，不再单独出按钮
}

// ================= 📱 手机端快捷工具上移：今日黄历 / 答案之书 / 卡册账本 置于微时间轴标题上方 =================
function syncHomeQuickToolsPlacement() {
  if (typeof isHomeV5TrialEnabled === 'function' && isHomeV5TrialEnabled()) return;
  const mobileBox = document.getElementById('home-quick-tools-mobile');
  if (!mobileBox) return;
  const allShowsBtn = document.querySelector('#view-home-page .micro-timeline-all-btn');
  const headRow = document.querySelector('#view-home-page .micro-timeline-head-row');
  if (allShowsBtn && headRow && allShowsBtn.parentElement !== headRow) {
    headRow.appendChild(allShowsBtn);
  }
  const pills = Array.from(document.querySelectorAll('#view-home-page .almanac-entry-pill:not(.assistant-home-entry):not(.micro-timeline-all-btn)'));
  if (!pills.length) return;
  const isMobile = window.matchMedia ? window.matchMedia('(max-width: 640px)').matches : window.innerWidth <= 640;
  if (isMobile) {
    pills.forEach(pill => {
      if (pill.parentElement !== mobileBox) mobileBox.appendChild(pill);
    });
    return;
  }
  const homeTitleRow = document.querySelector('#view-home-page .space-y-2\\.5 > .flex.items-center.justify-between');
  const actionsGroup = homeTitleRow ? homeTitleRow.lastElementChild : null;
  if (!actionsGroup) return;
  pills.forEach(pill => {
    if (pill.parentElement === mobileBox) actionsGroup.insertBefore(pill, actionsGroup.firstElementChild);
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', syncHomeQuickToolsPlacement);
} else {
  syncHomeQuickToolsPlacement();
}
if (window.matchMedia) {
  const mqHomeQuick = window.matchMedia('(max-width: 640px)');
  if (mqHomeQuick.addEventListener) mqHomeQuick.addEventListener('change', syncHomeQuickToolsPlacement);
  else if (mqHomeQuick.addListener) mqHomeQuick.addListener(syncHomeQuickToolsPlacement);
}
window.addEventListener('resize', syncHomeQuickToolsPlacement);

window.toggleContributorCreditsExpanded = toggleContributorCreditsExpanded;
window.openHomeV5Preview = openHomeV5Preview;
window.closeHomeV5Preview = closeHomeV5Preview;
window.toggleHomeV5Trial = toggleHomeV5Trial;

// 登录态 / 管理员态变化：重新应用 v5 门控与首页布局（不改变登录逻辑）
document.addEventListener('onerland:auth-change', () => {
  guardHomeV5UrlEntry();
  try { if (typeof renderHomeDashboard === 'function') renderHomeDashboard(); } catch (e) { /* ignore */ }
});
document.addEventListener('admin-beta-change', () => {
  guardHomeV5UrlEntry();
  try { if (typeof renderHomeDashboard === 'function') renderHomeDashboard(); } catch (e) { /* ignore */ }
});
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', guardHomeV5UrlEntry);
} else {
  guardHomeV5UrlEntry();
}
