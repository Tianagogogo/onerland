// ================= 用户认证（Supabase 邮箱 + 密码，注册/登录二合一） =================
// 依赖 config.js 提供的 SUPABASE_URL / SUPABASE_ANON_KEY / ADMIN_EMAIL

const AUTH_STORAGE_KEY = 'onerland_auth_session_v1';
const ADMIN_TOKEN_STORAGE_KEY = 'onerland_admin_token_v1';

function getStoredSession() {
  try {
    const raw = localStorage.getItem(AUTH_STORAGE_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw);
    if (!s || !s.access_token) return null;
    // 提前 60 秒视为过期，避免边界失败
    if (s.expires_at && Date.now() > (s.expires_at - 60) * 1000) return null;
    return s;
  } catch (e) {
    return null;
  }
}

function saveSession(session) {
  if (!session) {
    localStorage.removeItem(AUTH_STORAGE_KEY);
    return;
  }
  localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(session));
}

function isAdminEmail(email) {
  const list = String(typeof ADMIN_EMAIL !== 'undefined' ? ADMIN_EMAIL : '')
    .split(',')
    .map(s => s.trim().toLowerCase())
    .filter(Boolean);
  return list.length > 0 && list.includes((email || '').trim().toLowerCase());
}

// 管理员密码解锁态独立于邮箱会话：只保存服务端签发的短期令牌，不保存明文密码。
function getStoredAdminToken() {
  try {
    // 兼容旧版会话级缓存：命中一次后迁移到 localStorage，之后刷新/重开浏览器免重复输入。
    const legacy = sessionStorage.getItem(ADMIN_TOKEN_STORAGE_KEY);
    if (legacy && !localStorage.getItem(ADMIN_TOKEN_STORAGE_KEY)) {
      localStorage.setItem(ADMIN_TOKEN_STORAGE_KEY, legacy);
    }
    if (legacy) sessionStorage.removeItem(ADMIN_TOKEN_STORAGE_KEY);
    const raw = localStorage.getItem(ADMIN_TOKEN_STORAGE_KEY);
    if (!raw) return '';
    const token = JSON.parse(raw);
    if (!token || !token.value) return '';
    if (!token.expires_at || token.expires_at * 1000 <= Date.now()) {
      localStorage.removeItem(ADMIN_TOKEN_STORAGE_KEY);
      return '';
    }
    return token.value;
  } catch (e) {
    return '';
  }
}

function saveAdminToken(value, expiresAt) {
  const token = {
    value,
    expires_at: Number(expiresAt) || (Math.floor(Date.now() / 1000) + 12 * 3600)
  };
  localStorage.setItem(ADMIN_TOKEN_STORAGE_KEY, JSON.stringify(token));
  AppState.adminToken = token.value;
  AppState.adminTokenExpiresAt = token.expires_at;
  AppState.isAdminPasswordVerified = true;
}

function clearAdminToken() {
  localStorage.removeItem(ADMIN_TOKEN_STORAGE_KEY);
  AppState.adminToken = '';
  AppState.adminTokenExpiresAt = 0;
  AppState.isAdminPasswordVerified = false;
}

function syncAdminUnlockState() {
  const token = getStoredAdminToken();
  AppState.adminToken = token;
  AppState.isAdminPasswordVerified = Boolean(token);
}

// 根据当前会话同步邮箱授权态、密码解锁态与界面
function syncAuthState() {
  const session = getStoredSession();
  const email = session && session.user ? session.user.email : '';
  AppState.authEmail = email || '';
  AppState.isAdmin = Boolean(email) && isAdminEmail(email);
  AppState.accessToken = session ? session.access_token : '';
  syncAdminUnlockState();

  // 顶部按钮：仅展示本机昵称与解锁态，不再暴露邮箱信息。
  const nickname = typeof getGuestNickname === 'function' ? getGuestNickname() : '';
  const unlocked = Boolean(AppState.isAdminPasswordVerified || AppState.isAdmin);
  const topBtn = document.getElementById('user-auth-btn');
  if (topBtn) {
    topBtn.textContent = nickname ? `👤 ${nickname}` : '👤 登录';
    if (unlocked) {
      // 管理态角标：仅一个微小 🔓，不新增可见入口
      const badge = document.createElement('span');
      badge.className = 'admin-state-badge';
      badge.textContent = '🔓';
      badge.setAttribute('aria-label', '管理模式已开启');
      badge.title = '管理模式已开启';
      topBtn.appendChild(badge);
    }
  }

  syncMobileMoreMenuState();

  // 退出管理模式：仅管理态下出现在身份弹窗内，未解锁时完全隐形
  const exitRow = document.getElementById('admin-exit-row');
  if (exitRow) {
    exitRow.classList.toggle('hidden', !unlocked);
  }

  // 弹窗内状态文案
  const statusEl = document.getElementById('auth-current-status');
  if (statusEl) {
    statusEl.textContent = AppState.isAdminPasswordVerified
      ? '管理员密码已解锁：当前可编辑演出与档案。前台搭子等功能无需登录即可使用。'
      : '免注册即可浏览与发布搭子。昵称会做全站唯一性与敏感词校验，用于搭子卡片署名。';
  }

  // 账号登录区：已登录显示邮箱与退出，未登录显示输入框
  const loggedOutBox = document.getElementById('auth-logged-out');
  const loggedInBox = document.getElementById('auth-logged-in');
  const accountEmailEl = document.getElementById('auth-account-email');
  const accountBadge = document.getElementById('auth-account-badge');
  if (loggedOutBox) loggedOutBox.classList.toggle('hidden', Boolean(email));
  if (loggedInBox) loggedInBox.classList.toggle('hidden', !email);
  if (accountEmailEl) accountEmailEl.textContent = email || '';
  if (accountBadge) accountBadge.classList.toggle('hidden', !email);

  // 管理员的批量瘦身工具：仅在管理弹窗内部、解锁后可见
  const posterShrinkBtn = document.getElementById('adm-poster-shrink-btn');
  const canUseAdminTools = Boolean(AppState.isAdminPasswordVerified || AppState.isAdmin);
  if (posterShrinkBtn) posterShrinkBtn.classList.toggle('hidden', !canUseAdminTools);
  const mediaMigrateBtn = document.getElementById('adm-media-migrate-btn');
  if (mediaMigrateBtn) mediaMigrateBtn.classList.toggle('hidden', !canUseAdminTools);
  const thumbGenBtn = document.getElementById('adm-thumb-gen-btn');
  if (thumbGenBtn) thumbGenBtn.classList.toggle('hidden', !canUseAdminTools);
  const schedMigrateBtn = document.getElementById('adm-sched-migrate-btn');
  if (schedMigrateBtn) schedMigrateBtn.classList.toggle('hidden', !canUseAdminTools);
  // ☑️ 批量管理演出：仅解锁后显示，锁定后自动退出并清除选择
  if (typeof updateAdminBatchVisibility === 'function') updateAdminBatchVisibility();

  // 本机昵称与设备标识（不依赖邮箱，不阻塞任何前台功能）
  const nicknameInput = document.getElementById('guest-nickname-input');
  if (nicknameInput && document.activeElement !== nicknameInput) {
    nicknameInput.value = nickname || '';
  }
  const deviceHint = document.getElementById('guest-device-hint');
  if (deviceHint) {
    const deviceId = typeof getDeviceId === 'function' ? getDeviceId() : '';
    deviceHint.textContent = `本机设备标识：${deviceId.slice(0, 8)}…（仅用于允许你撤销自己发布的搭子，不会公开展示）`;
  }

  // 管理员解锁/锁定后，刷新物料列表以同步批量管理工具栏
  if (typeof renderOnerDaily === 'function' && document.getElementById('oner-daily-root')?.childElementCount) {
    renderOnerDaily();
  }

  if (typeof renderTourCards === 'function') renderTourCards();
  if (typeof renderArchiveTimeline === 'function') renderArchiveTimeline();
  if (typeof updateAuthButtonUI === 'function') updateAuthButtonUI();
  // 💬 页脚「📬 查看反馈箱」入口只在管理员密码解锁后出现
  if (typeof refreshFeedbackEntryPoints === 'function') refreshFeedbackEntryPoints();

  // 🍜 同款打卡：解锁 / 锁定后立即刷新待审核队列（弹窗开着也能即时出现）
  try { if (typeof refreshCheckinAdminState === 'function') refreshCheckinAdminState(); } catch (e) { /* ignore */ }
  // 🧪 零公开留言功能入口：仅管理员模式可见，切换时即时刷新显隐
  try { if (typeof window.refreshZeroCommentAdminEntries === 'function') window.refreshZeroCommentAdminEntries(); } catch (e) { /* ignore */ }
  // 🔐 本批次新增功能入口：仅管理员模式可见，切换时即时刷新显隐
  try { if (typeof window.refreshAdminOnlyBatchFeatures === 'function') window.refreshAdminOnlyBatchFeatures(); } catch (e) { /* ignore */ }
  // 📣 应援宝典：解锁 / 锁定后立即刷新管理按钮（浮窗开着也能即时出现或收起）
  try {
    const chantModal = document.getElementById('chant-dict-modal');
    const chantView = document.getElementById('view-chant-page');
    const chantVisible = (chantModal && !chantModal.classList.contains('hidden'))
      || (chantView && !chantView.classList.contains('hidden'));
    if (chantVisible && typeof renderChantPage === 'function') renderChantPage();
    if (typeof renderAdminChantBatchPanel === 'function') renderAdminChantBatchPanel();
    // 若此前降级到只读静态备份，解锁管理员后强制回读云端，避免一直卡在「备份不可用」
    if (canUseAdminTools && typeof loadChantSongs === 'function'
      && (typeof chantState !== 'undefined' && chantState.error)) {
      loadChantSongs(true);
    }
  } catch (e) { /* ignore */ }
  // 💼 商务档案：解锁 / 锁定后立即刷新新增与卡片管理按钮
  try {
    const brandModal = document.getElementById('brand-modal');
    if (brandModal && !brandModal.classList.contains('hidden') && typeof renderBrandPage === 'function') renderBrandPage();
  } catch (e) { /* ignore */ }
  syncContextAdminButtons();
  // 🛎️ 解锁后刷新管理台待审核提醒（访客反馈 / 打卡 / 物料 / 商务 / 票根）
  if (typeof window.refreshAdminPendingSummary === 'function') {
    try { window.refreshAdminPendingSummary({ force: true }); } catch (e) { /* ignore */ }
  }
  try {
    document.dispatchEvent(new CustomEvent('onerland:auth-change', {
      detail: { email: email || '', signedIn: Boolean(email) }
    }));
  } catch (e) { /* ignore */ }
}

function syncContextAdminButtons() {
  const unlocked = Boolean(AppState.isAdminPasswordVerified || AppState.isAdmin);
  document.querySelectorAll('[data-admin-context]').forEach(btn => {
    btn.classList.toggle('is-unlocked', unlocked);
    btn.setAttribute('aria-label', `${unlocked ? '打开' : '验证管理员口令后打开'}${btn.textContent.trim()}`);
  });
  // 顶栏统一管理台入口：页面里的快捷按钮靠 CSS 隐藏，顶栏按钮被 header 的 flex 规则覆盖，这里显式控制
  const headerEntry = document.getElementById('admin-console-entry');
  if (headerEntry) headerEntry.style.display = unlocked ? '' : 'none';
  const mobileAdmin = document.getElementById('mobile-more-admin');
  if (mobileAdmin) {
    mobileAdmin.hidden = !unlocked;
    mobileAdmin.classList.toggle('hidden', !unlocked);
  }
}

function syncMobileMoreMenuState() {
  const loginItem = document.getElementById('mobile-more-login');
  if (loginItem) loginItem.textContent = AppState && AppState.authEmail ? '账号' : '登录';
  const snowItem = document.getElementById('mobile-more-snow');
  if (snowItem) {
    const snowBtn = document.getElementById('snow-toggle-btn');
    const on = Boolean(snowBtn && (snowBtn.classList.contains('is-on') || snowBtn.getAttribute('aria-pressed') === 'true'));
    snowItem.textContent = on ? '飘雪 · 开' : '飘雪 · 关';
    snowItem.setAttribute('aria-checked', on ? 'true' : 'false');
  }
}

function toggleMobileMoreMenu(event) {
  if (event) event.stopPropagation();
  const menu = document.getElementById('mobile-more-menu');
  const btn = document.getElementById('mobile-more-btn');
  if (!menu) return;
  const willOpen = menu.classList.contains('hidden');
  if (willOpen) syncMobileMoreMenuState();
  menu.classList.toggle('hidden', !willOpen);
  if (btn) btn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
}

function closeMobileMoreMenu() {
  const menu = document.getElementById('mobile-more-menu');
  const btn = document.getElementById('mobile-more-btn');
  if (menu) menu.classList.add('hidden');
  if (btn) btn.setAttribute('aria-expanded', 'false');
}

function toggleSnowFromMobileMenu(event) {
  if (event) event.stopPropagation();
  if (typeof window.toggleSnow === 'function') window.toggleSnow();
  syncMobileMoreMenuState();
  closeMobileMoreMenu();
}

window.syncMobileMoreMenuState = syncMobileMoreMenuState;
window.toggleMobileMoreMenu = toggleMobileMoreMenu;
window.closeMobileMoreMenu = closeMobileMoreMenu;
window.toggleSnowFromMobileMenu = toggleSnowFromMobileMenu;

document.addEventListener('click', event => {
  const menu = document.getElementById('mobile-more-menu');
  if (!menu || menu.classList.contains('hidden')) return;
  const target = event.target;
  if (target && target.closest && (target.closest('#mobile-more-btn') || target.closest('#mobile-more-menu'))) return;
  closeMobileMoreMenu();
});

function setGuestNicknameHint(message, tone) {
  const hint = document.getElementById('guest-nickname-hint');
  if (!hint) return;
  hint.textContent = message || '1～16 字，不能占用官方或艺人保留词。';
  hint.dataset.tone = tone || 'muted';
}

function handleGuestNicknameInput(input) {
  const raw = input ? input.value : '';
  if (!raw.trim()) {
    setGuestNicknameHint('', 'muted');
    return;
  }
  const check = typeof validateVisitorNicknameLocal === 'function'
    ? validateVisitorNicknameLocal(raw)
    : { ok: true };
  setGuestNicknameHint(check.ok ? '' : check.message, check.ok ? 'muted' : 'error');
}

function claimWithTimeout(name, hash, ms) {
  const timeout = new Promise(resolve => {
    window.setTimeout(() => resolve({ __timeout: true }), ms || 6000);
  });
  return Promise.race([
    claimVisitorNickname(name, hash),
    timeout
  ]).then(data => ({ ok: true, data })).catch(error => ({ ok: false, error }));
}

// 云端可用时补登记待同步昵称；成功清标记，重名则提示用户改名
async function flushPendingGuestNickname(opts) {
  const options = opts || {};
  if (typeof isGuestNicknamePending !== 'function' || !isGuestNicknamePending()) return false;
  const name = getGuestNickname();
  if (!name) { setGuestNicknamePending(false); return false; }
  const check = typeof validateVisitorNicknameLocal === 'function' ? validateVisitorNicknameLocal(name) : { ok: true };
  if (!check.ok) return false;

  const result = await claimWithTimeout(check.nickname, getVisitorHash(), 6000);
  if (!result.ok || result.data.__timeout) return false;   // 云端仍不可用，继续保留标记
  const data = result.data;
  if (data && data.ok === true) {
    saveGuestNickname(data.nickname || check.nickname);
    setGuestNicknamePending(false);
    syncAuthState();
    if (options.toast && typeof showToast === 'function') showToast(`☁️ 昵称已同步到全站：${getGuestNickname()}`);
    return true;
  }
  const message = (data && data.message) || '昵称已被占用，请重新设置';
  setGuestNicknamePending(false);
  if (typeof showToast === 'function') showToast(`⚠️ ${message}`);
  return false;
}

async function saveGuestNicknameFromModal() {
  const input = document.getElementById('guest-nickname-input');
  const btn = document.getElementById('guest-nickname-save-btn');
  const raw = input ? input.value : '';

  // 清空昵称仍保留原有匿名访客能力，不走云端占坑
  if (!String(raw || '').trim()) {
    const cleared = saveGuestNickname('');
    if (input) input.value = cleared;
    setGuestNicknameHint('', 'muted');
    syncAuthState();
    closeModalWithToast('user-auth-modal', '已清空昵称，将以匿名访客身份展示');
    return;
  }

  const check = typeof validateVisitorNicknameLocal === 'function'
    ? validateVisitorNicknameLocal(raw)
    : { ok: false, message: '昵称校验暂不可用，请刷新页面后重试' };
  if (!check.ok) {
    setGuestNicknameHint(check.message, 'error');
    if (input) input.focus();
    return;
  }

  // 先落本机：云端额度超限 / 网络异常时也不丢掉用户设置
  const previous = getGuestNickname();
  const savedName = saveGuestNickname(check.nickname);
  setGuestNicknamePending(true);
  if (input) input.value = savedName;
  syncAuthState();
  closeModalWithToast('user-auth-modal', `昵称已保存：${savedName}`);

  if (btn) { btn.disabled = true; btn.textContent = '同步中…'; }
  try {
    const result = await claimWithTimeout(savedName, getVisitorHash(), 6000);
    if (!result.ok || result.data.__timeout) {
      // 云端暂时不可用：保留本机昵称与待同步标记
      return;
    }
    const data = result.data;
    if (data && data.ok === true) {
      const finalName = saveGuestNickname(data.nickname || savedName);
      setGuestNicknamePending(false);
      if (input) input.value = finalName;
      syncAuthState();
      if (typeof showToast === 'function') showToast(`☁️ 昵称已同步到全站：${finalName}`);
      return;
    }
    // 云端明确拒绝（重名 / 敏感词）：回滚到原昵称并提示
    const message = (data && data.message) || '昵称已被占用，请换一个';
    saveGuestNickname(previous);
    setGuestNicknamePending(false);
    if (input) input.value = previous;
    syncAuthState();
    if (typeof showToast === 'function') showToast(`⚠️ ${message}`);
  } catch (e) {
    // 异常保持本机昵称，等下次进站自动补同步
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = '保存昵称'; }
  }
}

function openUserAuthModal() {
  const modal = document.getElementById('user-auth-modal');
  if (!modal) return;
  syncAuthState();
  setGuestNicknameHint('', 'muted');
  document.getElementById('admin-unlock-modal')?.classList.add('hidden');
  modal.classList.remove('hidden');
}

let pendingAdminConsoleTarget = '';
let pendingAdminConsoleOptions = {};

function openAdminUnlockModal() {
  syncAuthState();
  document.getElementById('user-auth-modal')?.classList.add('hidden');
  const modal = document.getElementById('admin-unlock-modal');
  if (!modal) return;
  const input = document.getElementById('admin-password-input');
  if (input) input.value = '';
  modal.classList.remove('hidden');
  setTimeout(() => input?.focus(), 50);
}

async function verifyAdminPassword() {
  const input = document.getElementById('admin-password-input');
  const password = input ? input.value : '';
  if (!password) return toastError('请输入管理员密码');

  const btn = document.querySelector('#admin-unlock-modal button[onclick="verifyAdminPassword()"]');
  const oldText = btn ? btn.textContent : '';
  if (btn) { btn.disabled = true; btn.textContent = '验证中…'; }

  try {
    const res = await fetch('/api/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'verifyPassword', password })
    });
    let data = null;
    try { data = await res.json(); } catch (e) { data = null; }
    if (!res.ok || !data || !data.ok || !data.token) {
      throw new Error((data && (data.error || data.detail)) || `HTTP ${res.status}`);
    }
    saveAdminToken(data.token, data.expires_at);
    // 全站统一：解锁时把同一口令写入安全口令通道，供安检投票 / 反馈箱 / 同款打卡等 RPC 直接复用
    try { if (typeof setSecurityAdminKey === 'function') setSecurityAdminKey(password); } catch (e) { /* ignore */ }
    if (input) input.value = '';
    document.getElementById('admin-unlock-modal')?.classList.add('hidden');
    syncAuthState();
    showToast('管理员密码解锁成功');
    const target = pendingAdminConsoleTarget;
    const options = pendingAdminConsoleOptions;
    pendingAdminConsoleTarget = '';
    pendingAdminConsoleOptions = {};
    openAdminConsole(target, options);
  } catch (e) {
    // 校验失败：立即回滚可能已提前置位的管理员状态标志，保持弹窗打开与输入不丢失
    try { clearAdminToken(); } catch (_) { /* ignore */ }
    try { if (typeof setSecurityAdminKey === 'function') setSecurityAdminKey(''); } catch (_) { /* ignore */ }
    try { if (typeof AppState !== 'undefined') AppState.isAdminPasswordVerified = false; } catch (_) { /* ignore */ }
    try { if (typeof syncAuthState === 'function') syncAuthState(); } catch (_) { /* ignore */ }
    toastError(`管理员密码验证失败：${e.message}`);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = oldText || '验证解锁'; }
  }
}

async function lockAdminPassword(skipConfirm) {
  if (!getStoredAdminToken()) {
    showToast('当前没有已解锁的管理员密码状态。', "error", 3600);
    return;
  }
  if (!skipConfirm && !await confirmModal('确认锁定管理员密码解锁态？授权邮箱登录态不会受影响。', { okText: "锁定", danger: false })) return;
  clearAdminToken();
  try { if (typeof setSecurityAdminKey === 'function') setSecurityAdminKey(''); } catch (e) { /* ignore */ }
  document.getElementById('hidden-admin-modal')?.classList.add('hidden');
  document.getElementById('admin-unlock-modal')?.classList.add('hidden');
  syncAuthState();
  showToast('已锁定管理员密码解锁态');
}

// 管理接口统一请求头：邮箱会话与管理员密码令牌互相独立，可同时携带。
function getAdminRequestHeaders() {
  const headers = { 'Content-Type': 'application/json' };
  const session = getStoredSession();
  if (session && session.access_token) {
    headers.Authorization = `Bearer ${session.access_token}`;
  }
  const adminToken = getStoredAdminToken();
  if (adminToken) {
    headers['X-Admin-Token'] = adminToken;
  }
  return headers;
}

// Supabase 认证错误 → 清晰中文提示
function translateAuthError(raw, status) {
  const msg = String(raw || '').toLowerCase();
  if (msg.includes('invalid login credentials') || msg.includes('invalid_grant')) return '邮箱或密码不正确，请检查后重试。';
  if (msg.includes('email not confirmed')) return '该邮箱还没完成验证，先去邮箱里点开验证链接，再回来登录即可。';
  if (msg.includes('user already registered') || msg.includes('already been registered')) return '该邮箱已注册，请直接点「登录」。';
  if (msg.includes('password should be at least')) return '密码太短，至少需要 6 位字符。';
  if (msg.includes('weak password') || msg.includes('weak_password')) return '密码强度过低，请换用更复杂的密码。';
  if (msg.includes('unable to validate email') || msg.includes('invalid email') || msg.includes('email address is invalid')) return '邮箱格式不正确，请重新输入。';
  if (msg.includes('rate limit') || msg.includes('too many requests') || status === 429) return '尝试过于频繁，请稍等 1 分钟再试。';
  if (msg.includes('signup') && msg.includes('disabled')) return '当前项目已关闭邮箱注册，请联系管理员。';
  if (status === 0 || msg.includes('failed to fetch') || msg.includes('networkerror')) return '网络连接失败，请检查网络后重试。';
  if (status >= 500) return '服务端暂时不可用，请稍后再试。';
  return `操作失败：${raw || `HTTP ${status}`}`;
}

function readAuthCredentials() {
  const emailInput = document.getElementById('auth-email-input');
  const passwordInput = document.getElementById('auth-password-input');
  const email = (emailInput ? emailInput.value : '').trim().toLowerCase();
  const password = passwordInput ? passwordInput.value : '';
  if (!email) { showToast('请先输入邮箱地址', "error", 3600); return null; }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { showToast('邮箱格式不正确，请重新输入', "error", 3600); return null; }
  if (!password) { showToast('请输入密码', "error", 3600); return null; }
  if (password.length < 6) { showToast('密码至少需要 6 位字符', "error", 3600); return null; }
  return { email, password, passwordInput };
}

function setAuthBusy(btn, busy, busyText, idleText) {
  if (!btn) return;
  btn.disabled = busy;
  btn.textContent = busy ? busyText : (idleText || btn.textContent);
}

function handleAuthSuccess(data, email, successText) {
  saveSession({
    access_token: data.access_token,
    refresh_token: data.refresh_token,
    expires_at: data.expires_at || (Math.floor(Date.now() / 1000) + (data.expires_in || 3600)),
    user: data.user || { email }
  });
  AppState.pendingAuthEmail = '';
  const passwordInput = document.getElementById('auth-password-input');
  if (passwordInput) passwordInput.value = '';
  syncAuthState();
  syncNicknameWithAccount({ toast: true });
  const modal = document.getElementById('user-auth-modal');
  if (modal) modal.classList.add('hidden');
  showToast(successText);
}

// 登录：POST /auth/v1/token?grant_type=password（等价 signInWithPassword）
async function signInWithPassword() {
  const cred = readAuthCredentials();
  if (!cred) return;
  if (typeof window.onerlandReadOnlyGate === 'function' && window.onerlandReadOnlyGate('登录')) return;
  const btn = document.querySelector('#user-auth-modal button[onclick="signInWithPassword()"]');
  setAuthBusy(btn, true, '登录中…');
  try {
    const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: { 'apikey': (typeof OnerSupabaseConfig !== 'undefined' ? OnerSupabaseConfig.getKey() : ''), 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: cred.email, password: cred.password })
    });
    if (!res.ok) {
      let detail = `HTTP ${res.status}`;
      try {
        const err = await res.json();
        detail = err.msg || err.error_description || err.message || err.error || detail;
      } catch (e) { /* 忽略非 JSON 响应 */ }
      throw new Error(translateAuthError(detail, res.status));
    }
    const data = await res.json();
    handleAuthSuccess(data, cred.email, isAdminEmail(cred.email) ? '管理员登录成功' : '登录成功');
  } catch (e) {
    showToast(`登录失败：${e.message}`, "error", 3600);
  } finally {
    setAuthBusy(btn, false, '', '登录');
  }
}

// 注册：POST /auth/v1/signup（配合后台关闭 Confirm email 实现免验证直接登录）
// 已入库但前端未拿到 session 时，立刻用密码登录兜底，避免误报「该邮箱已注册」
async function postPasswordLogin(email, password) {
  try {
    const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: { 'apikey': (typeof OnerSupabaseConfig !== 'undefined' ? OnerSupabaseConfig.getKey() : ''), 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password })
    });
    let data = null;
    try { data = await res.json(); } catch (e) { data = null; }
    if (res.ok && data && data.access_token) return { ok: true, data };
    const detail = (data && (data.msg || data.error_description || data.message || data.error)) || `HTTP ${res.status}`;
    return { ok: false, status: res.status, detail };
  } catch (e) {
    return { ok: false, status: 0, detail: e.message || '网络异常' };
  }
}

async function signUpThenAutoLogin(email, password) {
  const res = await fetch(`${SUPABASE_URL}/auth/v1/signup`, {
    method: 'POST',
    headers: { 'apikey': (typeof OnerSupabaseConfig !== 'undefined' ? OnerSupabaseConfig.getKey() : ''), 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password })
  });
  let data = null;
  try { data = await res.json(); } catch (e) { data = null; }

  if (!res.ok) {
    const detail = (data && (data.msg || data.error_description || data.message || data.error)) || `HTTP ${res.status}`;
    const alreadyRegistered = /already\s*(been\s*)?registered|user_already_exists|email\s*exists/i.test(String(detail));
    if (!alreadyRegistered) {
      return { ok: false, stage: 'signup', message: translateAuthError(detail, res.status) };
    }
    // 该邮箱已入库：不再误报，直接尝试密码登录
    const existingLogin = await postPasswordLogin(email, password);
    if (existingLogin.ok) return { ok: true, stage: 'login', data: existingLogin.data };
    return { ok: false, stage: 'login', existing: true, message: '该邮箱已注册且密码不匹配，请核对密码后点「登录」。' };
  }

  // 注册请求已成功（入库）：有 session 直接登录
  if (data && data.access_token) return { ok: true, stage: 'signup', data };

  // 无 session（或 identities 为空，说明该邮箱此前已存在）→ 立刻密码登录兜底
  const existing = Boolean(data && data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0);
  const loginResult = await postPasswordLogin(email, password);
  if (loginResult.ok) return { ok: true, stage: 'login', data: loginResult.data };
  // 开启了「Confirm email」时：注册已入库但还不能登录，提示去邮箱点确认链接
  if (/not\s*confirmed/i.test(String(loginResult.detail || ''))) {
    return {
      ok: false,
      stage: 'verify',
      message: `注册成功，确认邮件已发送到 ${email}，点开邮件里的链接后再回来登录（没收到先看垃圾箱）。`
    };
  }
  return {
    ok: false,
    stage: 'login',
    existing,
    message: existing
      ? '该邮箱已注册且密码不匹配，请核对密码后点「登录」。'
      : translateAuthError(loginResult.detail, loginResult.status)
  };
}

async function signUpWithPassword() {
  const cred = readAuthCredentials();
  if (!cred) return;
  if (typeof window.onerlandReadOnlyGate === 'function' && window.onerlandReadOnlyGate('注册')) return;
  const btn = document.querySelector('#user-auth-modal button[onclick="signUpWithPassword()"]');
  setAuthBusy(btn, true, '注册中…');
  try {
    const result = await signUpThenAutoLogin(cred.email, cred.password);
    if (result.ok) {
      handleAuthSuccess(result.data, cred.email, isAdminEmail(cred.email) ? '注册成功，已自动登录（管理员）' : '注册成功，已自动登录');
      return;
    }
    if (result.stage === 'signup') {
      showToast(`注册失败：${result.message}`, "error", 3600);
      return;
    }
    if (result.stage === 'verify') {
      setAccountHint(result.message);
      showToast(result.message, "info", 3600);
      return;
    }
    showToast(result.message, "info", 3600);
  } catch (e) {
    showToast(`注册失败：${e.message || '网络异常，请稍后重试'}`, "error", 3600);
  } finally {
    setAuthBusy(btn, false, '', '注册并登录');
  }
}


// 读取登录态用的请求头（写操作请走服务端校验，见 functions/rpc）
function getAuthHeaders() {
  const session = getStoredSession();
  if (!session) return SB_HEADERS;
  return {
    'apikey': (typeof OnerSupabaseConfig !== 'undefined' ? OnerSupabaseConfig.getKey() : ''),
    'Authorization': `Bearer ${session.access_token}`,
    'Content-Type': 'application/json',
    'Prefer': 'return=representation'
  };
}

// 隐形管理员入口：1.5 秒内连点「👤 我的身份（免注册）」标题 5 次
let identityTitleTapCount = 0;
let identityTitleTapTimer = null;

function handleIdentityTitleTap() {
  identityTitleTapCount += 1;
  if (identityTitleTapTimer) clearTimeout(identityTitleTapTimer);
  identityTitleTapTimer = setTimeout(() => {
    identityTitleTapCount = 0;
    identityTitleTapTimer = null;
  }, 1500);

  if (identityTitleTapCount >= 5) {
    identityTitleTapCount = 0;
    clearTimeout(identityTitleTapTimer);
    identityTitleTapTimer = null;
    openAdminUnlockModal();
  }
}

// 隐藏管理员入口：连点页面标题 7 次
let secretTapCount = 0;
let secretTapTimer = null;

function handleSecretTitleTap() {
  secretTapCount += 1;
  if (secretTapTimer) clearTimeout(secretTapTimer);
  secretTapTimer = setTimeout(() => { secretTapCount = 0; }, 1500);

  if (secretTapCount >= 7) {
    secretTapCount = 0;
    clearTimeout(secretTapTimer);
    openHiddenAdminDrawer();
  }
}

function normalizeAdminConsoleTarget(tab) {
  const key = String(tab || '').trim().toLowerCase();
  const aliases = {
    shows: 'shows', show: 'shows', tours: 'shows', tour: 'shows', tickets: 'shows',
    media: 'media', daily: 'media', videos: 'media',
    review: 'review', demand: 'review', out: 'review', wall: 'review',
    chant: 'chant', chants: 'chant', fanchants: 'chant', fanchant: 'chant',
    system: 'system', backup: 'system', settings: 'system'
  };
  return aliases[key] || '';
}

function syncDailyAdminImportCategory(options) {
  const select = document.getElementById('daily-import-category');
  if (!select) return;
  let category = String(options && options.category ? options.category : '').trim();
  if (!category && typeof dailyState !== 'undefined' && typeof ONER_DAILY_CHANNELS !== 'undefined') {
    const channel = ONER_DAILY_CHANNELS.find(item => item.key === dailyState.channel);
    if (channel && channel.key !== 'all') category = channel.value;
  }
  if (!category) return;
  const exists = Array.from(select.options).some(option => option.value === category);
  if (!exists) {
    const option = document.createElement('option');
    option.value = category;
    option.textContent = category;
    select.appendChild(option);
  }
  select.value = category;
}

function openAdminConsole(targetTab, contextOptions) {
  const modal = document.getElementById('hidden-admin-modal');
  if (!modal) return;
  const target = normalizeAdminConsoleTarget(targetTab);
  const options = contextOptions && typeof contextOptions === 'object' ? contextOptions : {};
  syncAuthState();
  if (!canEditContent()) {
    pendingAdminConsoleTarget = target;
    pendingAdminConsoleOptions = options;
    openAdminUnlockModal();
    return;
  }
  document.getElementById('admin-unlock-modal')?.classList.add('hidden');
  modal.classList.remove('hidden');
  if (target && typeof setAdminConsoleTab === 'function') setAdminConsoleTab(target);
  else if (typeof restoreAdminConsoleTab === 'function') restoreAdminConsoleTab();
  if (target === 'media') syncDailyAdminImportCategory(options);
  if (target === 'chant' && typeof renderChantPage === 'function') renderChantPage();
  if (typeof renderAdminChantBatchPanel === 'function') renderAdminChantBatchPanel();
  if (typeof renderAdminTodoQueue === 'function') renderAdminTodoQueue();
  if (typeof renderAdminScheduleThumbs === 'function') renderAdminScheduleThumbs();
  if (typeof updateAiKeyStatusUI === 'function') updateAiKeyStatusUI();
  // 打开管理台时自动拉一次待复核票根
  if (typeof loadProofReviewQueue === 'function') loadProofReviewQueue('pending');
  if (typeof window.refreshAdminPendingSummary === 'function') window.refreshAdminPendingSummary({ force: true });
}

function openHiddenAdminDrawer(targetTab, contextOptions) {
  openAdminConsole(targetTab, contextOptions);
}

// 登录后同步昵称：本机昵称先挂到账号，账号已有昵称则回填到本机
let nicknameAccountSyncing = false;
async function syncNicknameWithAccount(options) {
  const opts = options || {};
  if (nicknameAccountSyncing) return;
  if (typeof getStoredSession !== 'function' || !getStoredSession()) return;
  if (typeof getAccountKey !== 'function' || !getAccountKey()) return;
  if (typeof bindVisitorNicknameAccount !== 'function' || typeof fetchVisitorNickname !== 'function') return;
  nicknameAccountSyncing = true;
  try {
    const local = typeof getGuestNickname === 'function' ? String(getGuestNickname() || '').trim() : '';
    if (local) {
      try { await bindVisitorNicknameAccount(getVisitorHash()); } catch (e) { /* 绑定失败不阻塞 */ }
    }
    const remote = await fetchVisitorNickname(getVisitorHash());
    const cloudName = String((remote && remote.nickname) || '').trim();
    if (!cloudName) return;
    // 账号为准：本机先绑定账号，再回填账号最新昵称，保证多设备最终一致
    if (cloudName && cloudName !== local) {
      saveGuestNickname(cloudName);
      syncAuthState();
      const input = document.getElementById('guest-nickname-input');
      if (input && document.activeElement !== input) input.value = cloudName;
      if (opts.toast && typeof showToast === 'function') showToast(`☁️ 已同步账号昵称：${cloudName}`);
    }
  } catch (e) {
    /* 同步失败静默，不影响登录与前台功能 */
  } finally {
    nicknameAccountSyncing = false;
  }
}
window.syncNicknameWithAccount = syncNicknameWithAccount;

// 启动时恢复登录态
document.addEventListener('DOMContentLoaded', () => {
  syncAuthState();
});

// ================= 账号登录增强：会话续期 / 找回密码 / 退出登录 =================
// 说明：access_token 默认 1 小时过期，没有续期的话用户每小时都要重新登录。
// 这里用 refresh_token 静默续期，登录一次即可长期保持。
function getRawStoredSession() {
  try {
    const raw = localStorage.getItem(AUTH_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (e) { return null; }
}

async function refreshSessionIfNeeded(force) {
  const session = getRawStoredSession();
  if (!session || !session.refresh_token) return null;
  const expiresAt = Number(session.expires_at || 0);
  const expiringSoon = !expiresAt || Date.now() > (expiresAt - 120) * 1000;
  if (!force && !expiringSoon) return getStoredSession();
  try {
    const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=refresh_token`, {
      method: 'POST',
      headers: { 'apikey': (typeof OnerSupabaseConfig !== 'undefined' ? OnerSupabaseConfig.getKey() : ''), 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: session.refresh_token })
    });
    if (!res.ok) {
      // refresh_token 失效（过期/被吊销）：清理本地会话，回到未登录
      saveSession(null);
      syncAuthState();
      return null;
    }
    const data = await res.json();
    if (!data || !data.access_token) {
      saveSession(null);
      syncAuthState();
      return null;
    }
    saveSession({
      access_token: data.access_token,
      refresh_token: data.refresh_token || session.refresh_token,
      expires_at: data.expires_at || (Math.floor(Date.now() / 1000) + (data.expires_in || 3600)),
      user: data.user || session.user
    });
    syncAuthState();
    return getStoredSession();
  } catch (e) {
    return getStoredSession();
  }
}
window.refreshSessionIfNeeded = refreshSessionIfNeeded;

function setAccountHint(message, tone) {
  const el = document.getElementById('auth-account-hint');
  if (!el) return;
  el.textContent = message || '';
  el.className = tone === 'error'
    ? 'text-[11px] text-rose-500 leading-relaxed text-right'
    : 'text-[11px] text-slate-400 leading-relaxed text-right';
}

async function sendPasswordResetEmail() {
  const emailInput = document.getElementById('auth-email-input');
  const email = (emailInput ? emailInput.value : '').trim().toLowerCase();
  if (!email) { setAccountHint('先填邮箱再点忘记密码', 'error'); return; }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { setAccountHint('邮箱格式不正确', 'error'); return; }
  setAccountHint('发送中…');
  try {
    const res = await fetch(`${SUPABASE_URL}/auth/v1/recover`, {
      method: 'POST',
      headers: { 'apikey': (typeof OnerSupabaseConfig !== 'undefined' ? OnerSupabaseConfig.getKey() : ''), 'Content-Type': 'application/json' },
      body: JSON.stringify({ email })
    });
    if (!res.ok) {
      let detail = `HTTP ${res.status}`;
      try { const err = await res.json(); detail = err.msg || err.error_description || err.message || detail; } catch (e) { /* ignore */ }
      throw new Error(translateAuthError(detail, res.status));
    }
    setAccountHint('重置邮件已发送，请查收（含垃圾箱），点链接重设密码后回来登录');
  } catch (e) {
    setAccountHint(e.message || '发送失败，请稍后再试', 'error');
  }
}
window.sendPasswordResetEmail = sendPasswordResetEmail;

async function signOutAccount() {
  const session = getRawStoredSession();
  saveSession(null);
  clearAdminToken();
  syncAuthState();
  setAccountHint('已退出登录，本机数据不受影响');
  if (!session || !session.access_token) return;
  try {
    // 让服务端吊销该会话，避免 token 泄漏后仍可用
    await fetch(`${SUPABASE_URL}/auth/v1/logout`, {
      method: 'POST',
      headers: {
        'apikey': (typeof OnerSupabaseConfig !== 'undefined' ? OnerSupabaseConfig.getKey() : ''),
        'Authorization': `Bearer ${session.access_token}`,
        'Content-Type': 'application/json'
      }
    });
  } catch (e) { /* 网络异常时本地已退出，忽略 */ }
}
window.signOutAccount = signOutAccount;

// 启动时先续期再渲染，避免「一小时后打开页面显示未登录」
document.addEventListener('DOMContentLoaded', () => {
  refreshSessionIfNeeded().finally(() => {
    syncAuthState();
    syncNicknameWithAccount({ toast: false });
  });
});
// 页面回到前台时补一次续期（手机切后台很久再切回来）
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') refreshSessionIfNeeded();
});

// ================= 邮件链接落地：确认邮箱 / 重置密码 =================
// Supabase 会把 token 放在 location.hash 里带回站点：
//   重置密码 type=recovery → 弹「设置新密码」
//   确认邮箱 type=signup / email_change → 直接建立会话并登录
function parseAuthHash() {
  const raw = String(typeof location !== 'undefined' ? location.hash : '').replace(/^#/, '');
  if (!raw) return null;
  const params = new URLSearchParams(raw);
  const errDesc = params.get('error_description') || params.get('error');
  if (errDesc && !params.get('access_token')) return { error: errDesc.replace(/\+/g, ' ') };
  const accessToken = params.get('access_token');
  if (!accessToken) return null;
  return {
    access_token: accessToken,
    refresh_token: params.get('refresh_token') || '',
    expires_in: Number(params.get('expires_in') || 3600),
    type: String(params.get('type') || '').toLowerCase()
  };
}

function clearAuthHash() {
  try {
    const clean = location.pathname + (location.search || '');
    history.replaceState(null, '', clean);
  } catch (e) { /* ignore */ }
}

function openPasswordResetModal() {
  const modal = document.getElementById('password-reset-modal');
  if (!modal) return;
  modal.classList.remove('hidden');
  const input = document.getElementById('reset-password-input');
  if (input) { input.value = ''; setTimeout(() => input.focus(), 60); }
  const confirmInput = document.getElementById('reset-password-confirm');
  if (confirmInput) confirmInput.value = '';
  const hint = document.getElementById('reset-password-hint');
  if (hint) hint.textContent = '';
}

function closePasswordResetModal() {
  document.getElementById('password-reset-modal')?.classList.add('hidden');
}
window.closePasswordResetModal = closePasswordResetModal;

async function submitNewPassword() {
  const pwd = document.getElementById('reset-password-input');
  const confirmEl = document.getElementById('reset-password-confirm');
  const hint = document.getElementById('reset-password-hint');
  const value = pwd ? pwd.value : '';
  const again = confirmEl ? confirmEl.value : '';
  const say = (msg, tone) => {
    if (!hint) return;
    hint.textContent = msg;
    hint.className = tone === 'error'
      ? 'text-[11px] text-rose-500 leading-relaxed'
      : 'text-[11px] text-emerald-600 leading-relaxed';
  };
  if (value.length < 6) { say('密码至少需要 6 位字符', 'error'); return; }
  if (value !== again) { say('两次输入的密码不一致', 'error'); return; }
  const session = getStoredSession() || getRawStoredSession();
  if (!session || !session.access_token) { say('登录凭证已失效，请重新点一次邮件里的链接', 'error'); return; }
  say('保存中…');
  try {
    const res = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
      method: 'PUT',
      headers: {
        'apikey': (typeof OnerSupabaseConfig !== 'undefined' ? OnerSupabaseConfig.getKey() : ''),
        'Authorization': `Bearer ${session.access_token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ password: value })
    });
    if (!res.ok) {
      let detail = `HTTP ${res.status}`;
      try { const err = await res.json(); detail = err.msg || err.message || err.error_description || detail; } catch (e) { /* ignore */ }
      throw new Error(translateAuthError(detail, res.status));
    }
    closePasswordResetModal();
    syncAuthState();
    if (typeof showToast === 'function') showToast('密码已更新，已自动登录');
    else showToast('密码已更新，已自动登录', "success", 3600);
  } catch (e) {
    say(e.message || '保存失败，请重试', 'error');
  }
}
window.submitNewPassword = submitNewPassword;

async function handleAuthRedirect() {
  // 新版邮件模板可能用 ?token_hash=...&type=recovery 的形式（不带 hash token）
  const search = new URLSearchParams(location.search || '');
  const tokenHash = search.get('token_hash');
  if (tokenHash) {
    const type = String(search.get('type') || 'recovery').toLowerCase();
    try {
      const res = await fetch(`${SUPABASE_URL}/auth/v1/verify`, {
        method: 'POST',
        headers: { 'apikey': (typeof OnerSupabaseConfig !== 'undefined' ? OnerSupabaseConfig.getKey() : ''), 'Content-Type': 'application/json' },
        body: JSON.stringify({ type, token_hash: tokenHash })
      });
      if (res.ok) {
        const data = await res.json();
        if (data && data.access_token) {
          saveSession({
            access_token: data.access_token,
            refresh_token: data.refresh_token || '',
            expires_at: data.expires_at || (Math.floor(Date.now() / 1000) + (data.expires_in || 3600)),
            user: data.user || {}
          });
          clearAuthHash();
          if (type === 'recovery') { openPasswordResetModal(); return true; }
          syncAuthState();
          if (typeof showToast === 'function') showToast('邮箱验证成功，已自动登录');
          return true;
        }
      }
    } catch (e) { /* 落到下方 hash 逻辑或保持原状 */ }
  }
  const parsed = parseAuthHash();
  if (!parsed) return false;
  if (parsed.error) {
    clearAuthHash();
    if (/expired|invalid/i.test(parsed.error)) {
      if (typeof showToast === 'function') showToast('链接已失效，请重新发送一封重置邮件');
    }
    return false;
  }
  saveSession({
    access_token: parsed.access_token,
    refresh_token: parsed.refresh_token,
    expires_at: Math.floor(Date.now() / 1000) + (parsed.expires_in || 3600),
    user: getRawStoredSession()?.user || {}
  });
  // 拿到 token 后补一次用户信息（hash 里通常没有 email）
  try {
    const res = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
      headers: { 'apikey': (typeof OnerSupabaseConfig !== 'undefined' ? OnerSupabaseConfig.getKey() : ''), 'Authorization': `Bearer ${parsed.access_token}` }
    });
    if (res.ok) {
      const user = await res.json();
      const s = getRawStoredSession();
      if (s && user) { s.user = user; saveSession(s); }
    }
  } catch (e) { /* ignore */ }
  clearAuthHash();
  if (parsed.type === 'recovery') {
    openPasswordResetModal();
    return true;
  }
  // 确认邮箱 / 换绑邮箱：直接建立登录态
  syncAuthState();
  if (typeof showToast === 'function') showToast('邮箱验证成功，已自动登录');
  return true;
}
window.handleAuthRedirect = handleAuthRedirect;

document.addEventListener('DOMContentLoaded', () => {
  handleAuthRedirect();
});

// 昵称补同步：进站或恢复联网后静默把本机待同步昵称登记到云端
(function scheduleGuestNicknameFlush() {
  let running = false;
  function run(delay) {
    window.setTimeout(async () => {
      if (running) return;
      running = true;
      try { await flushPendingGuestNickname({ toast: false }); } catch (e) { /* ignore */ }
      running = false;
    }, delay || 0);
  }
  window.flushPendingGuestNickname = flushPendingGuestNickname;
  window.addEventListener('online', () => run(1500));
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => run(3000));
  } else {
    run(3000);
  }
})();
