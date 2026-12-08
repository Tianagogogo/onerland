/* ================= 🛡️ ONERLAND 网络加固、熔断、IndexedDB 缓存与低成本观测 ================= */
(function () {
  const QUOTA_LOCK_KEY = 'onerland_sb_402_lock_until_v1';
  const QUOTA_LOCK_MS = 5 * 60 * 1000; // 402 熔断锁：5 分钟
  const DEFAULT_TIMEOUT_MS = 5000;     // 统一超时：5 秒
  const MAX_READ_RETRIES = 1;          // 幂等查询最多重试 1 次
  const OBS_STORAGE_KEY = 'onerland_obs_errors_v1';
  const OBS_MAX_ITEMS = 50;

  const IDB_NAME = 'onerland_shows_idb_v1';
  const IDB_VERSION = 1;
  const IDB_STORE = 'kv';

  const READ_ONLY_RPC_RE = /\/rest\/v1\/rpc\/(oner_public_shows|oner_public_show_detail|oner_public_show_images|oner_content_version|get_|fetch_|list_)/i;
  const SUPABASE_HOST_RE = /(?:supabase\.(?:co|in)\/|\/sb\/(?:rest|auth|storage)\/)/i;

  // ================= P3.1 前端低成本观测（仅收集业务异常，绝不收集隐私） =================
  function isDevEnv() {
    try {
      if (typeof location === 'undefined') return false;
      if (location.protocol === 'file:') return true;
      const host = String(location.hostname || '').toLowerCase();
      if (!host || host === 'localhost' || host === '127.0.0.1' || host === '0.0.0.0' || host === '[::1]') return true;
      if (host.endsWith('.local') || host.endsWith('.test') || host.endsWith('.localhost')) return true;
      if (typeof URLSearchParams !== 'undefined' && new URLSearchParams(location.search).get('debug') === '1') return true;
    } catch (e) { /* ignore */ }
    return false;
  }

  function sanitizeEndpoint(rawUrl) {
    const str = String(rawUrl || '');
    if (!str) return '';
    try {
      const base = (typeof location !== 'undefined' && location.origin && location.origin !== 'null')
        ? location.origin
        : 'https://onerland.local';
      const u = new URL(str, base);
      // 仅保留 host + pathname，剥离 query 与 token 等隐私参数
      return `${u.hostname}${u.pathname}`.slice(0, 140);
    } catch (e) {
      return str.split('?')[0].slice(0, 140);
    }
  }

  const obsBuffer = [];
  const OnerObserver = {
    isDev: isDevEnv,
    report(category, detail = {}) {
      const entry = {
        ts: new Date().toISOString(),
        cat: String(category || 'biz').slice(0, 32),
        code: String(detail.code || '').slice(0, 32),
        status: Number.isFinite(Number(detail.status)) ? Number(detail.status) : 0,
        method: String(detail.method || '').toUpperCase().slice(0, 8),
        endpoint: detail.url ? sanitizeEndpoint(detail.url) : String(detail.endpoint || '').slice(0, 140),
        op: String(detail.op || '').slice(0, 48),
        msg: String(detail.msg || detail.message || '').slice(0, 180)
      };
      obsBuffer.push(entry);
      if (obsBuffer.length > OBS_MAX_ITEMS) obsBuffer.shift();
      try {
        if (typeof sessionStorage !== 'undefined') {
          sessionStorage.setItem(OBS_STORAGE_KEY, JSON.stringify(obsBuffer.slice(-OBS_MAX_ITEMS)));
        }
      } catch (e) { /* 隐私模式忽略 */ }
      if (isDevEnv() && typeof console !== 'undefined' && console.warn) {
        console.warn(`[ONERLAND][${entry.cat}]`, entry);
      }
      return entry;
    },
    getRecent() {
      if (obsBuffer.length) return obsBuffer.slice();
      try {
        if (typeof sessionStorage !== 'undefined') {
          const saved = JSON.parse(sessionStorage.getItem(OBS_STORAGE_KEY) || '[]');
          return Array.isArray(saved) ? saved : [];
        }
      } catch (e) { /* ignore */ }
      return [];
    },
    clear() {
      obsBuffer.length = 0;
      try { if (typeof sessionStorage !== 'undefined') sessionStorage.removeItem(OBS_STORAGE_KEY); } catch (e) { /* ignore */ }
    }
  };
  window.OnerObserver = OnerObserver;

  // ================= P1.2 402 简易熔断（5 分钟 TTL 锁） =================
  let quotaLockUntilMem = 0;

  function readQuotaLockUntil() {
    let until = quotaLockUntilMem;
    try {
      if (typeof localStorage !== 'undefined') {
        const stored = Number(localStorage.getItem(QUOTA_LOCK_KEY) || 0);
        if (Number.isFinite(stored) && stored > until) until = stored;
      }
    } catch (e) { /* ignore */ }
    if (until && Date.now() >= until) {
      quotaLockUntilMem = 0;
      try { if (typeof localStorage !== 'undefined') localStorage.removeItem(QUOTA_LOCK_KEY); } catch (e) { /* ignore */ }
      try { if (typeof document !== 'undefined') document.documentElement.removeAttribute('data-supabase-quota-blocked'); } catch (e) { /* ignore */ }
      return 0;
    }
    return until;
  }

  function isSupabaseQuotaBlocked() {
    const blocked = readQuotaLockUntil() > Date.now();
    window.__SUPABASE_QUOTA_BLOCKED__ = blocked;
    return blocked;
  }

  function getSupabaseQuotaLockRemainingMs() {
    const until = readQuotaLockUntil();
    return until > Date.now() ? (until - Date.now()) : 0;
  }

  function markSupabaseQuotaBlocked(durationMs = QUOTA_LOCK_MS) {
    const ttl = Math.max(1000, Number(durationMs) || QUOTA_LOCK_MS);
    const until = Date.now() + ttl;
    quotaLockUntilMem = until;
    window.__SUPABASE_QUOTA_BLOCKED__ = true;
    try { if (typeof localStorage !== 'undefined') localStorage.setItem(QUOTA_LOCK_KEY, String(until)); } catch (e) { /* ignore */ }
    try { if (typeof document !== 'undefined') document.documentElement.setAttribute('data-supabase-quota-blocked', '1'); } catch (e) { /* ignore */ }
    OnerObserver.report('quota', { code: 'QUOTA_402_LOCK', status: 402, msg: `触发 402 熔断锁 ${Math.round(ttl / 1000)}s` });
    return until;
  }

  function clearSupabaseQuotaLock() {
    quotaLockUntilMem = 0;
    window.__SUPABASE_QUOTA_BLOCKED__ = false;
    try { if (typeof localStorage !== 'undefined') localStorage.removeItem(QUOTA_LOCK_KEY); } catch (e) { /* ignore */ }
    try { if (typeof sessionStorage !== 'undefined') sessionStorage.removeItem('onerland_supabase_quota_blocked_v1'); } catch (e) { /* ignore */ }
    try { if (typeof document !== 'undefined') document.documentElement.removeAttribute('data-supabase-quota-blocked'); } catch (e) { /* ignore */ }
  }

  function isSupabaseUrl(url) {
    const s = String(url || '');
    if (!s) return false;
    if (SUPABASE_HOST_RE.test(s)) return true;
    try {
      if (window.OnerSupabaseConfig && typeof window.OnerSupabaseConfig.getUrl === 'function') {
        const base = window.OnerSupabaseConfig.getUrl();
        if (base && s.indexOf(base) === 0) return true;
      }
    } catch (e) { /* ignore */ }
    return false;
  }

  function formatLockRemainingText() {
    const ms = getSupabaseQuotaLockRemainingMs();
    if (!ms) return '';
    const sec = Math.ceil(ms / 1000);
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return m > 0 ? `${m}分${String(s).padStart(2, '0')}秒` : `${s}秒`;
  }

  window.isSupabaseQuotaBlocked = isSupabaseQuotaBlocked;
  window.getSupabaseQuotaLockRemainingMs = getSupabaseQuotaLockRemainingMs;
  window.markSupabaseQuotaBlocked = markSupabaseQuotaBlocked;
  window.clearSupabaseQuotaLock = clearSupabaseQuotaLock;
  window.formatSupabaseQuotaLockRemaining = formatLockRemainingText;
  window.__SUPABASE_QUOTA_BLOCKED__ = isSupabaseQuotaBlocked();

  // ================= P0.2 错误分类与冷白银灰风格提示弹窗 =================
  function classifyHttpError(status, err, resourceName = '数据') {
    const code = err && err.code ? String(err.code) : '';
    const offline = code === 'OFFLINE' || (typeof navigator !== 'undefined' && navigator.onLine === false);
    const st = Number(status || (err && err.status) || 0);
    if (offline) {
      return {
        code: 'OFFLINE',
        status: 0,
        title: '无网络连接',
        message: '当前处于离线状态，无法连接云端，请检查网络后再试。'
      };
    }
    if (st === 402 || code === 'QUOTA_EXCEEDED') {
      const left = formatLockRemainingText();
      return {
        code: 'QUOTA_EXCEEDED',
        status: 402,
        title: '云端配额超限',
        message: left
          ? `云端配额暂时超限，已开启熔断保护（剩余约 ${left}），请稍后再试。`
          : '云端配额暂时超限，已开启 5 分钟保护，请稍后再试。'
      };
    }
    if (st === 403 || st === 401 || code === 'FORBIDDEN') {
      return {
        code: 'FORBIDDEN',
        status: st || 403,
        title: '权限不足',
        message: '当前权限不足或未登录，请登录后再试。'
      };
    }
    if (st === 404 || code === 'NOT_FOUND') {
      return {
        code: 'NOT_FOUND',
        status: 404,
        title: `暂无${resourceName}`,
        message: `该场次暂无${resourceName}。`
      };
    }
    if (code === 'TIMEOUT') {
      return {
        code: 'TIMEOUT',
        status: 0,
        title: '请求超时',
        message: `获取${resourceName}超时（8 秒），请稍后重试。`
      };
    }
    return {
      code: code || 'NETWORK_ERROR',
      status: st,
      title: `${resourceName}加载失败`,
      message: (err && err.message && !/^HTTP \d+$/.test(err.message)) ? err.message : `获取${resourceName}失败，请稍后重试。`
    };
  }
  window.isSupabaseUrl = isSupabaseUrl;
  window.classifyHttpError = classifyHttpError;

  function ensureStatusDialog() {
    if (typeof document === 'undefined') return null;
    let modal = document.getElementById('oner-status-dialog');
    if (modal) return modal;
    modal = document.createElement('div');
    modal.id = 'oner-status-dialog';
    modal.className = 'fixed inset-0 z-[90] hidden bg-slate-900/45 backdrop-blur-sm flex items-center justify-center p-4';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.onclick = (e) => { if (e.target === modal) closeStatusDialog(); };
    modal.innerHTML = `
      <div class="chronicle-card rounded-2xl max-w-sm w-full p-5 space-y-3 bg-white text-xs" style="background:linear-gradient(145deg,rgba(255,255,255,.97),rgba(235,240,247,.94));border:1px solid rgba(255,255,255,.95);box-shadow:0 18px 40px rgba(15,23,42,.16),inset 0 1px 0 rgba(255,255,255,.9);" onclick="event.stopPropagation()">
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-1.5 min-w-0">
            <span id="oner-status-dialog-icon" aria-hidden="true">ℹ️</span>
            <h3 id="oner-status-dialog-title" class="font-bold text-sm text-slate-900 truncate"></h3>
          </div>
          <button type="button" onclick="closeStatusDialog()" class="text-slate-400 hover:text-slate-800 px-1" aria-label="关闭">✕</button>
        </div>
        <p id="oner-status-dialog-msg" class="text-xs text-slate-600 leading-relaxed"></p>
        <div class="flex items-center justify-end gap-2 pt-1">
          <button type="button" id="oner-status-dialog-action" class="hidden px-3.5 py-1.5 rounded-lg liquid-silver-btn text-xs font-semibold"></button>
          <button type="button" onclick="closeStatusDialog()" class="tour-action-btn tour-action-btn--mini font-semibold">知道了</button>
        </div>
      </div>`;
    document.body.appendChild(modal);
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !modal.classList.contains('hidden')) closeStatusDialog();
    });
    return modal;
  }

  function closeStatusDialog() {
    const modal = typeof document !== 'undefined' ? document.getElementById('oner-status-dialog') : null;
    if (modal) modal.classList.add('hidden');
  }

  function showStatusDialog(title, message, options = {}) {
    const modal = ensureStatusDialog();
    if (!modal) {
      if (typeof showToast === 'function') showToast(`${title}：${message}`, 'error');
      return;
    }
    const iconMap = {
      OFFLINE: '📡',
      QUOTA_EXCEEDED: '⏸️',
      FORBIDDEN: '🔒',
      NOT_FOUND: '🗺️',
      TIMEOUT: '⏱️'
    };
    const iconEl = document.getElementById('oner-status-dialog-icon');
    const titleEl = document.getElementById('oner-status-dialog-title');
    const msgEl = document.getElementById('oner-status-dialog-msg');
    const actEl = document.getElementById('oner-status-dialog-action');
    if (iconEl) iconEl.textContent = options.icon || iconMap[options.code] || 'ℹ️';
    if (titleEl) titleEl.textContent = String(title || '提示');
    if (msgEl) msgEl.textContent = String(message || '');
    if (actEl) {
      if (options.actionLabel && typeof options.onAction === 'function') {
        actEl.textContent = options.actionLabel;
        actEl.classList.remove('hidden');
        actEl.onclick = () => {
          closeStatusDialog();
          try { options.onAction(); } catch (e) { /* ignore */ }
        };
      } else {
        actEl.classList.add('hidden');
        actEl.onclick = null;
      }
    }
    modal.classList.remove('hidden');
  }

  window.showStatusDialog = showStatusDialog;
  window.closeStatusDialog = closeStatusDialog;

  // ================= P1.1 统一 fetchWrapper（8s 超时 / 幂等查询最多重试 2 次 / 写操作禁止重试） =================
  const rawFetch = (typeof window !== 'undefined' && typeof window.fetch === 'function')
    ? window.fetch.bind(window)
    : (typeof fetch === 'function' ? fetch : null);

  function isIdempotentQuery(url, options) {
    if (options && options.idempotent === true) return true;
    if (options && options.idempotent === false) return false;
    const method = String((options && options.method) || 'GET').toUpperCase();
    if (method === 'GET' || method === 'HEAD') return true;
    if (method === 'POST' && READ_ONLY_RPC_RE.test(String(url || ''))) return true;
    return false;
  }

  function makeQuota402Response() {
    return new Response(JSON.stringify({ message: 'exceed_egress_quota', code: '402' }), {
      status: 402,
      statusText: 'Payment Required',
      headers: { 'Content-Type': 'application/json', 'X-Onerland-Circuit-Breaker': '1' }
    });
  }

  function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  async function fetchWrapper(input, options = {}) {
    const url = typeof input === 'string' ? input : (input && input.url) || '';
    const method = String(options.method || (input && input.method) || 'GET').toUpperCase();
    const timeoutMs = Math.max(1000, Number(options.timeoutMs) || DEFAULT_TIMEOUT_MS);
    const idempotent = isIdempotentQuery(url, options);
    const maxRetries = idempotent ? Math.min(MAX_READ_RETRIES, Math.max(0, options.retries != null ? Number(options.retries) : MAX_READ_RETRIES)) : 0;
    const targetingSb = isSupabaseUrl(url);

    // 1. 离线快速失败，不等 8s 超时
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      const err = new Error('当前无网络连接');
      err.code = 'OFFLINE';
      err.status = 0;
      OnerObserver.report('api', { code: 'OFFLINE', status: 0, method, url, msg: 'offline fast-fail' });
      throw err;
    }

    // 2. 402 熔断锁生效期间，禁止向 Supabase 发起任何请求
    if (targetingSb && isSupabaseQuotaBlocked()) {
      OnerObserver.report('quota', { code: 'QUOTA_LOCK_SKIP', status: 402, method, url, msg: 'blocked by 5m 402 lock' });
      if (options.returnResponseOnError) return makeQuota402Response();
      const err = new Error('云端配额超限');
      err.code = 'QUOTA_EXCEEDED';
      err.status = 402;
      throw err;
    }

    const fetchInit = Object.assign({}, options);
    delete fetchInit.timeoutMs;
    delete fetchInit.retries;
    delete fetchInit.idempotent;
    delete fetchInit.returnResponseOnError;

    let lastErr = null;
    for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
      const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
      let timedOut = false;
      const timer = ctrl ? setTimeout(() => { timedOut = true; ctrl.abort(); }, timeoutMs) : null;
      try {
        const res = await rawFetch(input, Object.assign({}, fetchInit, ctrl ? { signal: ctrl.signal } : {}));
        if (timer) clearTimeout(timer);

        if (res && res.status === 402 && targetingSb) {
          markSupabaseQuotaBlocked();
          OnerObserver.report('api', { code: 'QUOTA_EXCEEDED', status: 402, method, url, msg: 'HTTP 402' });
          return res;
        }
        if (res && (res.status === 401 || res.status === 403)) {
          OnerObserver.report('api', { code: 'FORBIDDEN', status: res.status, method, url, msg: `HTTP ${res.status}` });
          return res;
        }
        // 仅幂等查询在 5xx / 429 时允许重试；其余直接返回
        if (res && !res.ok && (res.status >= 500 || res.status === 429) && attempt < maxRetries) {
          OnerObserver.report('api', { code: `HTTP_${res.status}`, status: res.status, method, url, msg: `retry ${attempt + 1}/${maxRetries}` });
          await sleep(300 * (attempt + 1));
          continue;
        }
        if (res && !res.ok && res.status !== 404) {
          OnerObserver.report('api', { code: `HTTP_${res.status}`, status: res.status, method, url, msg: `HTTP ${res.status}` });
        }
        return res;
      } catch (e) {
        if (timer) clearTimeout(timer);
        const err = timedOut ? Object.assign(new Error('请求超时'), { code: 'TIMEOUT', status: 0 }) : e;
        if (!err.code && typeof navigator !== 'undefined' && navigator.onLine === false) {
          err.code = 'OFFLINE';
          err.status = 0;
        }
        lastErr = err;
        OnerObserver.report('api', {
          code: err.code || 'NETWORK_ERROR',
          status: err.status || 0,
          method,
          url,
          msg: attempt < maxRetries ? `retry ${attempt + 1}/${maxRetries}: ${err.message || ''}` : (err.message || 'fetch failed')
        });
        if (attempt < maxRetries && err.code !== 'OFFLINE') {
          await sleep(300 * (attempt + 1));
          continue;
        }
        throw err;
      }
    }
    throw lastErr || new Error('网络请求失败');
  }

  window.fetchWrapper = fetchWrapper;

  // 接管全局 window.fetch：所有直接调用 fetch(supabaseUrl) 的旧代码也受 5 分钟 402 熔断锁保护
  if (typeof window !== 'undefined' && rawFetch && !window.__supabaseQuotaGuardInstalled) {
    window.__supabaseQuotaGuardInstalled = true;
    window.fetch = async function guardedFetch(input, init) {
      const url = typeof input === 'string' ? input : (input && input.url) || '';
      if (isSupabaseUrl(url)) {
        if (isSupabaseQuotaBlocked()) {
          OnerObserver.report('quota', { code: 'QUOTA_LOCK_SKIP', status: 402, method: (init && init.method) || 'GET', url, msg: 'global fetch guard blocked' });
          return makeQuota402Response();
        }
        const res = await rawFetch(input, init);
        if (res && res.status === 402) markSupabaseQuotaBlocked();
        return res;
      }
      return rawFetch(input, init);
    };
  }

  // ================= P1.3 IndexedDB 演出与座位图缓存 =================
  let idbPromise = null;
  function openShowsIdb() {
    if (idbPromise) return idbPromise;
    idbPromise = new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') {
        reject(new Error('IndexedDB unavailable'));
        return;
      }
      const req = indexedDB.open(IDB_NAME, IDB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE, { keyPath: 'k' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('IndexedDB open failed'));
    }).catch(err => {
      idbPromise = null;
      OnerObserver.report('idb', { code: 'IDB_OPEN_ERR', op: 'open', msg: err && err.message });
      throw err;
    });
    return idbPromise;
  }

  async function idbGet(key) {
    try {
      const db = await openShowsIdb();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(IDB_STORE, 'readonly');
        const req = tx.objectStore(IDB_STORE).get(String(key));
        req.onsuccess = () => resolve(req.result ? req.result.v : null);
        req.onerror = () => reject(req.error);
      });
    } catch (err) {
      OnerObserver.report('idb', { code: 'IDB_READ_ERR', op: `get:${key}`, msg: err && err.message });
      return null;
    }
  }

  async function idbSet(key, value) {
    try {
      const db = await openShowsIdb();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).put({ k: String(key), v: value, updatedAt: Date.now() });
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      });
    } catch (err) {
      OnerObserver.report('idb', { code: 'IDB_WRITE_ERR', op: `set:${key}`, msg: err && err.message });
      return false;
    }
  }

  const OnerShowsIDB = {
    async getShows() {
      const data = await idbGet('shows_rows_v1');
      return Array.isArray(data) && data.length ? data : null;
    },
    async saveShows(rows) {
      if (!Array.isArray(rows) || !rows.length) return false;
      return idbSet('shows_rows_v1', rows);
    },
    async getSeatUrl(cloudId) {
      const id = String(cloudId == null ? '' : cloudId).trim();
      if (!id) return '';
      const val = await idbGet(`seat:${id}`);
      return typeof val === 'string' ? val.trim() : '';
    },
    async saveSeatUrl(cloudId, url) {
      const id = String(cloudId == null ? '' : cloudId).trim();
      const clean = String(url || '').trim();
      if (!id || !clean) return false;
      return idbSet(`seat:${id}`, clean);
    }
  };
  window.OnerShowsIDB = OnerShowsIDB;

  // ================= P2.2 图片上传格式与大小校验 =================
  const DEFAULT_ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
  const DEFAULT_ALLOWED_IMAGE_EXT_RE = /\.(jpe?g|png|webp|gif)$/i;

  function validateImageFile(file, options = {}) {
    if (!file) return { ok: false, reason: '请选择要上传的图片文件' };
    const allowedTypes = Array.isArray(options.allowedTypes) && options.allowedTypes.length
      ? options.allowedTypes
      : DEFAULT_ALLOWED_IMAGE_TYPES;
    const maxSizeMB = Number(options.maxSizeMB) > 0 ? Number(options.maxSizeMB) : 5;
    const maxBytes = maxSizeMB * 1024 * 1024;

    const mime = String(file.type || '').toLowerCase().trim();
    const name = String(file.name || '').trim();
    const typeOk = mime ? allowedTypes.includes(mime) : DEFAULT_ALLOWED_IMAGE_EXT_RE.test(name);
    if (!typeOk) {
      return { ok: false, reason: '仅支持 JPG / PNG / WebP / GIF 格式的图片' };
    }
    if (typeof file.size === 'number' && file.size > maxBytes) {
      return { ok: false, reason: `图片过大（最大支持 ${maxSizeMB}MB），请压缩后再上传` };
    }
    if (typeof file.size === 'number' && file.size === 0) {
      return { ok: false, reason: '图片文件为空，请重新选择' };
    }
    return { ok: true, reason: '' };
  }
  window.validateImageFile = validateImageFile;

  // ================= P2.1 登录态统一校验辅助 =================
  function hasAuthenticatedUserSession() {
    try {
      if (typeof getStoredSession === 'function') {
        const session = getStoredSession();
        if (session && session.access_token) return true;
      }
      if (typeof AppState !== 'undefined' && AppState && (AppState.accessToken || AppState.isAdmin)) {
        return true;
      }
    } catch (e) { /* ignore */ }
    return false;
  }
  window.hasAuthenticatedUserSession = hasAuthenticatedUserSession;
})();
