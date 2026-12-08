function renderHomeDashboard() {
  renderAnniversaryCard();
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
    box.innerHTML = '<span class="contributor-credits-empty">虚位以待，欢迎投喂物料或反馈建议一起共建 ONERLAND～</span>';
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
  if (total > collapsedLimit) {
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

function startAnniversaryEdit(field) {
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

// 关联对象：单选或多选（ONER / 岳岳 / 木子洋 / 灵超）
function toggleAnniversaryTarget(member) {
  const cur = Array.isArray(AppState.anniversary.targets) ? [...AppState.anniversary.targets] : [];
  const idx = cur.indexOf(member);
  let next;
  if (idx >= 0) {
    if (cur.length <= 1) return; // 至少保留一个对象
    next = cur.filter(m => m !== member);
  } else {
    next = ANNIVERSARY_TARGET_OPTIONS.filter(m => cur.includes(m) || m === member);
  }
  saveAnniversaryState({ targets: next });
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
  const days = Math.max(0, Math.ceil((first.ts - Date.now()) / 86400000));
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
  // 紧凑单一文案：距{人名}{后缀} {天数} · …天（数字保留各自高亮色）
  const countdownLabel = typeof AppState !== 'undefined' && AppState.anniversary && typeof AppState.anniversary.countdownLabel === 'string'
    ? AppState.anniversary.countdownLabel
    : '生日';
  const microItems = microList.map(ev => {
    const color = getAnniversaryAccentColor(ev);
    const rawFullTitle = String(ev.title || '').trim();
    const isBirthday = /生日$/.test(rawFullTitle);
    const rawTitle = rawFullTitle.replace(/^距\s*/, '').replace(/生日$/, '').trim();
    const diff = Number(ev.diffDays);
    return {
      name: rawTitle || '纪念日',
      label: isBirthday ? countdownLabel.trim() : '',
      days: Number.isFinite(diff) ? diff : 0,
      color
    };
  });
  const microTitle = microItems.map(it => `距${it.name}${it.label || ''} ${it.days} 天`).join(' · ');
  const microHtml = microItems.length
    ? `<span class="anniv-day-item anniv-day-item--compact" title="${escapeAnnivAttr(microTitle)}"><span class="anniv-day-prefix">距</span>${microItems.map(it =>
        `${escapeAnnivText(it.name)}${it.label ? `<span class="anniv-day-label">${escapeAnnivText(it.label)}</span>` : ''} <strong class="anniv-days" style="color:${it.color}">${it.days}</strong>`
      ).join(' <span class="anniv-day-sep">·</span> ')}<span class="anniv-day-suffix">天</span></span>`
    : '<span class="text-[11px] text-slate-400">暂无纪念日</span>';

  const editingField = anniversaryEditState.field;
  const nicknameHtml = editingField === 'fanNickname'
    ? `<input data-anniv-input="fanNickname" class="anniv-inline-input w-24" enterkeyhint="done" autocomplete="off" value="${escapeAnnivAttr(nickname)}"
         onkeydown="if(event.key==='Enter'){this.blur();} if(event.key==='Escape'){cancelAnniversaryEdit();}"
         onblur="commitAnniversaryEdit('fanNickname', this.value)" />`
    : `<button type="button" class="anniv-editable" title="点击修改昵称" onclick="startAnniversaryEdit('fanNickname')">${escapeAnnivText(nickname)}</button>`;

  const actionHtml = editingField === 'actionWord'
    ? `<input data-anniv-input="actionWord" class="anniv-inline-input w-24" enterkeyhint="done" autocomplete="off" value="${escapeAnnivAttr(actionWord)}"
         onkeydown="if(event.key==='Enter'){this.blur();} if(event.key==='Escape'){cancelAnniversaryEdit();}"
         onblur="commitAnniversaryEdit('actionWord', this.value)" />`
    : `<button type="button" class="anniv-editable" title="点击修改动作词（如 同行 / 初遇 / 双向奔赴）" onclick="startAnniversaryEdit('actionWord')">${escapeAnnivText(actionWord)}</button>`;

  box.innerHTML = `
    <div class="anniv-card p-4 sm:p-5 rounded-2xl chronicle-card space-y-3" style="--anniv-accent:${accent.solid};--anniv-accent-bg:${accent.bg}">
      <div class="flex items-start justify-between gap-3 flex-wrap">
        <div class="space-y-1.5 min-w-0">
          <div class="anniv-greeting flex items-center gap-2 text-xs text-slate-500 flex-wrap">
            <span class="theme-pill" style="background:${accent.bg}">✨ 时光提醒</span>
            <span class="inline-flex items-center gap-1">你好，${nicknameHtml}</span>
            <span class="text-[10px] text-slate-400">（点击昵称 / 对象 / 动作词可改）</span>
          </div>
          <div class="anniv-main-line text-base sm:text-lg font-bold text-slate-900 leading-relaxed">
            与 <button type="button" class="anniv-editable anniv-target-btn" title="点击切换关联对象"
              style="${targetStyle}"
              onclick="openAnniversaryTargetPicker(event)">${escapeAnnivText(targetLabel)}</button>
            ${actionHtml}
            的第 <button type="button" class="anniv-hot-number"
              style="${gradientTextStyle || `color:${accent.solid}`}"
              title="点击管理入坑 / 纪念日期 · 正数或倒计时 · 生日与自定义纪念日"
              aria-label="打开时光提醒与纪念日管理"
              onclick="openAnniversaryManager()">${annivTickerEnabled ? `<span data-tick-value="${meetDays}">0</span>` : meetDays}</button> 天
            <span class="text-slate-400">·</span>
            已点亮线下 <button type="button" class="anniv-hot-number"
              style="${gradientTextStyle || `color:${accent.solid}`}"
              title="点击查看我的线下足迹，快速点亮或补录观演记录"
              aria-label="打开我的线下足迹"
              onclick="switchMainTab('footprint')">${(typeof getActiveFootprints === 'function' ? getActiveFootprints() : AppState.footprints).length}</button> 面
          </div>
          ${milestoneNote ? `<p class="anniv-milestone-line text-[10px] text-slate-400">${milestoneNote}</p>` : ''}
          <p class="anniv-meet-line text-xs text-slate-600">${meetText}</p>
        </div>
        <div class="anniv-shortcuts flex items-center gap-1.5 shrink-0 flex-wrap">
          <button type="button" onclick="switchMainTab('footprint')" class="tour-action-btn tour-action-btn--mini">🎫 纪念票根</button>
          ${inToolMode ? `<button type="button" onclick="openAlmanacModal('almanac')" class="tour-action-btn tour-action-btn--mini">🔮 今日黄历与签运</button>` : ''}
          <button type="button" onclick="openChantDictModal()" class="tour-action-btn tour-action-btn--mini">📣 应援宝典</button>
          <button type="button" onclick="openBrandModal()" class="tour-action-btn tour-action-btn--mini brand-entry-btn">💼 商务档案</button>
          <button type="button" onclick="switchMainTab('daily')" class="tour-action-btn tour-action-btn--mini home-media-entry" title="物料封面墙：按账号 / 平台 / 标签找图，直接进剪辑">🎬 物料墙</button>
        </div>
      </div>

      <button type="button" onclick="openAnniversaryManager()"
        class="anniv-bottom-bar w-full flex flex-wrap items-center gap-x-2 gap-y-1 pt-2.5 border-t border-slate-300/60 text-left hover:opacity-80 transition-opacity">
        <span class="anniv-day-strip flex flex-wrap sm:flex-nowrap items-center gap-x-2 gap-y-1 overflow-x-auto flex-1 min-w-0 basis-full sm:basis-auto">${microHtml}</span>
        <span class="anniv-manage-link shrink-0 text-[11px] text-slate-400 w-full text-right sm:w-auto">管理 ›</span>
      </button>
    </div>
  `;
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
const SPLASH_MIN_MS = 1250;   // 品牌动效完整播放时长（自页面打开计约 1.25s）
const SPLASH_FADE_MS = 400;   // 淡出时长
const SPLASH_MAX_MS = 4000;   // 弱网兜底：最多 4s 必撤
let splashFinished = false;
let splashScheduled = false;

function finishSplashNow() {
  if (splashFinished === false) splashFinished = true;
  const el = document.getElementById('app-splash-screen');
  if (typeof ensurePosterImagesVisible === 'function') ensurePosterImagesVisible();
  if (!el) return;
  if (el.dataset.hiding === '1') return;
  el.dataset.hiding = '1';
  el.classList.add('is-hiding');
  // 淡出结束后再从 DOM 移除，期间底层页面已经完全可交互
  setTimeout(() => { if (el && el.parentNode) el.remove(); }, SPLASH_FADE_MS + 60);
  // 遮罩撤掉后再补两轮，覆盖 Safari 缓存命中漏 onload 的情况
  [SPLASH_FADE_MS, SPLASH_FADE_MS + 160, SPLASH_FADE_MS + 700].forEach(ms => setTimeout(() => {
    if (typeof ensurePosterImagesVisible === 'function') ensurePosterImagesVisible();
  }, ms));
}

// 点击 / 触摸 / Esc 立即跳过（提前淡出，不硬切）
function skipSplashScreen() {
  if (splashFinished) return;
  splashFinished = true;
  finishSplashNow();
}

function hideSplashScreen() {
  if (splashFinished || splashScheduled) return;
  splashScheduled = true;
  // 遮罩只负责品牌开场：固定播放 1.3s 后淡出，数据与海报在底层并行加载，绝不互相拖累
  const rest = Math.max(0, SPLASH_MIN_MS - (Date.now() - SPLASH_START_TS));
  setTimeout(() => { if (!splashFinished) finishSplashNow(); }, rest);
}

// 弱网/脚本异常兜底：最多 4s 必撤
setTimeout(() => { if (!splashFinished) finishSplashNow(); }, SPLASH_MIN_MS);
window.hideSplashScreen = hideSplashScreen;
window.skipSplashScreen = skipSplashScreen;
document.addEventListener('DOMContentLoaded', () => {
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
    const key = `${rec.artist || ''}|${rec.city || ''}|${date}`;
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

  (Array.isArray(AppState.footprints) ? AppState.footprints : []).forEach(f => push({
    artist: f.artist || 'ONER',
    city: f.title || f.city || '我的场次',
    venue: f.venue || '',
    date: String(f.date || '').slice(0, 10),
    posterUrl: '',
    cloudId: `fp-${f.id}`
  }));

  return [...map.values()]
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
  const parsed = typeof parseLocalTime === 'function' ? parseLocalTime(String(item && (item.date || item.show_date) || '').slice(0, 10)) : NaN;
  if (isNaN(parsed)) return '';
  const dayStart = new Date(now);
  dayStart.setHours(0, 0, 0, 0);
  const days = Math.ceil((parsed - dayStart.getTime()) / 86400000);
  if (!isFinite(days) || days < 0) return '';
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
  const daysText = homeDaysToShowText(item, now);

  // ① 还有未到点的开票轮次：动态抢票倒计时（取最近一轮，与卡片明细的最新一轮优先一致）
  const nextRound = state && state.nextRound ? state.nextRound : null;
  if (nextRound && nextRound.sale_time) {
    const platform = typeof saleRoundPlatformText === 'function' ? saleRoundPlatformText(nextRound) : '';
    const idxArg = Number.isInteger(opts.idx) ? opts.idx : -1;
    return `<button type="button" class="tl-sale-status tl-sale-status--countdown tl-sale-status--action" title="本轮开票 ${escapeContributorText(String(nextRound.sale_time))}｜点一下存进系统日历（开票前 15 / 3 分钟提醒）" onclick="event.stopPropagation(); handleHomeTimelineSaleReminder(${idxArg})">
      <span class="tl-sale-status-text">⏳ 距【${escapeContributorText(homeSaleRoundPlainName(nextRound))}】开票还有</span>
      <span class="countdown-badge tl-sale-countdown font-mono" data-countdown-plain="1" data-time="${escapeContributorText(String(nextRound.sale_time))}"></span>
      ${platform ? `<span class="tl-sale-status-platform" title="${escapeContributorText(platform)}">· ${escapeContributorText(platform)}</span>` : ''}
      <span class="tl-sale-remind-cue" aria-hidden="true">📅<span class="tl-sale-remind-txt"> 存提醒</span></span>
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
    const resultText = statusKey === 'soldout' ? '已售罄' : (statusKey === 'pending' ? '待官宣' : '已开票');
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
  // 手机端：多于 1 场时改为横向滑动轨道，首屏只完整展示 1 场
  box.classList.toggle('is-rail', list.length > 1);
  if (!list.length) {
    box.innerHTML = `<div class="p-4 rounded-xl metal-card text-xs text-slate-400 show-empty-upcoming">
      <p class="show-empty-upcoming-text">✨ 近期暂无待演场次，去「演出」回顾往期巡演吧</p>
      <button type="button" class="show-empty-archive-btn" onclick="goToPastArchive()">🏛️ 浏览往期巡演档案 →</button>
    </div>`;
    return;
  }

  box.innerHTML = list.map((item, idx) => {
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
    const weatherCity = String(typeof window.extractCleanCity === 'function'
      ? window.extractCleanCity({ city: item.city, title: item.title, venue: item.venue })
      : item.city || '').replace(/['"<>]/g, '');
    const batchKind = item.isArchive ? 'archive' : 'ticket';
    const weekday = isNaN(item.ts) ? '' : ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][new Date(item.ts).getDay()];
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
              <div class="timeline-card-title show-card-title title-clickable font-bold text-sm text-slate-900 leading-snug break-words" role="button" tabindex="0" title="点击查看完整演出信息与添加提醒" data-show-info data-info-title="${escapeContributorText(safeTitle)}" data-info-venue="${escapeContributorText(item.venue || '')}" data-info-price="${escapeContributorText(homePriceText)}" data-info-date="${escapeContributorText(item.date || '')}" data-info-slot="${escapeContributorText(item.slot || '')}" data-info-cloud-id="${escapeContributorText(item.cloudId == null ? '' : item.cloudId)}">${safeTitle}<span class="title-chevron" aria-hidden="true">›</span></div>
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
  const isMobile = window.matchMedia && window.matchMedia('(max-width: 639.98px)').matches;
  if (rail._swipeHandler) {
    rail.removeEventListener('scroll', rail._swipeHandler);
    rail._swipeHandler = null;
  }
  if (count <= 1 || !isMobile) {
    hintEl.classList.add('hidden');
    hintEl.textContent = '';
    return;
  }
  hintEl.classList.remove('hidden');
  const update = () => {
    const card = rail.querySelector('.timeline-card');
    const step = card ? card.getBoundingClientRect().width + 8 : 1;
    const idx = Math.min(count, Math.max(1, Math.round(rail.scrollLeft / step) + 1));
    hintEl.textContent = `👈 左右滑动查看更多 · ${idx}/${count} 👉`;
  };
  rail._swipeHandler = update;
  rail.addEventListener('scroll', update, { passive: true });
  update();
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

function toggleHomeTimelinePanel(card, action, html) {
  const existing = card.querySelector('.tl-quick-panel');
  const sameAction = existing && existing.dataset.tlPanel === action;
  closeHomeTimelinePanels(card);
  const btn = card.querySelector(`[data-tl-action="${action}"]`);
  if (existing) existing.remove();
  if (sameAction) {
    if (btn) { btn.classList.remove('is-active'); btn.setAttribute('aria-expanded', 'false'); }
    return;
  }
  const holder = document.createElement('div');
  holder.className = 'tl-quick-panel';
  holder.dataset.tlPanel = action;
  holder.innerHTML = html;
  card.appendChild(holder);
  if (btn) { btn.classList.add('is-active'); btn.setAttribute('aria-expanded', 'true'); }
  if (action === 'security' && typeof hydrateSecurityVoteBlocks === 'function') {
    try { hydrateSecurityVoteBlocks(); } catch (e) { /* ignore */ }
  }
  if (action === 'map' && typeof bindShowMapMenuDismiss === 'function') bindShowMapMenuDismiss();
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

function handleHomeTimelineDateClick(idx) {
  return handleHomeTimelineCalendarClick(idx);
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
