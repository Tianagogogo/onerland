/* ================= 🎟️ 票夹云同步（登录用户专属） =================
 * 目标：登录后手机与电脑共用同一份票夹（只同步文字字段，图片仍只在本机）。
 * 前提：sql/20261203_ticket_wallet_cloud.sql 已执行，表 public.user_ticket_wallets 存在。
 * 策略：拉取云端 → 按 client_updated_at 逐条比较 → 本地较新才回写云端；墓碑优先。
 * 容错：未登录 / 表不存在 / 断网 / 接口 402 一律静默跳过，绝不影响本机票夹使用。
 */
(function () {
  const TABLE = 'user_ticket_wallets';
  const TEXT_FIELDS = ['id', 'showKey', 'showTitle', 'showDate', 'venue', 'platform', 'seat', 'price', 'watched', 'createdAt'];
  const IMAGE_FIELDS = ['thumb', 'full', 'ticketImage'];
  let syncing = false;
  let lastSyncAt = 0;
  let disabled = false;

  function apiBase() {
    return typeof SUPABASE_URL !== 'undefined' ? SUPABASE_URL : '';
  }
  function anonKey() {
    return typeof OnerSupabaseConfig !== 'undefined' ? OnerSupabaseConfig.getKey() : '';
  }
  function accessToken() {
    try {
      return (typeof AppState !== 'undefined' && AppState.accessToken) || '';
    } catch (e) { return ''; }
  }
  function signedIn() { return Boolean(accessToken() && apiBase() && anonKey()); }

  function headers(extra) {
    return Object.assign({
      'apikey': anonKey(),
      'Authorization': `Bearer ${accessToken()}`,
      'Content-Type': 'application/json'
    }, extra || {});
  }

  function localUpdatedAt(rec) {
    return Number((rec && (rec.updatedAt || rec.createdAt)) || 0);
  }

  // 只上传文字字段，图片字段一律剥离，避免把 base64 大图塞进数据库
  function pickText(rec) {
    const out = {};
    TEXT_FIELDS.forEach(k => { if (rec && rec[k] !== undefined && rec[k] !== null) out[k] = rec[k]; });
    return out;
  }

  function localRecords() {
    try { return (typeof window.getTicketWalletRecords === 'function' ? window.getTicketWalletRecords() : []) || []; }
    catch (e) { return []; }
  }
  async function putLocal(rec) {
    if (typeof window.putTicketWalletRecord !== 'function') return;
    await window.putTicketWalletRecord(rec);
  }
  async function deleteLocal(id) {
    if (typeof window.deleteTicketWalletRecordRaw === 'function') return window.deleteTicketWalletRecordRaw(id);
  }
  async function refreshCache() {
    try { if (typeof window.refreshTicketWalletCache === 'function') await window.refreshTicketWalletCache(); } catch (e) { /* ignore */ }
    try { if (typeof window.renderTicketWallet === 'function') window.renderTicketWallet(); } catch (e) { /* ignore */ }
  }

  async function fetchCloud() {
    const res = await fetch(`${apiBase()}/rest/v1/${TABLE}?select=record_id,payload,deleted,client_updated_at&limit=1000`, {
      headers: headers()
    });
    if (!res.ok) {
      // 404 = 表还没建；401/403 = 未授权；402 = 额度受限；都当作「暂不同步」
      if (res.status === 404 || res.status === 401 || res.status === 403 || res.status === 402) disabled = true;
      const err = new Error(`HTTP ${res.status}`);
      err.status = res.status;
      throw err;
    }
    return (await res.json()) || [];
  }

  function buildRow(rec, deleted) {
    return {
      record_id: String(rec.id),
      payload: deleted ? {} : pickText(rec),
      deleted: Boolean(deleted),
      client_updated_at: deleted ? Date.now() : localUpdatedAt(rec)
    };
  }

  async function upsertRows(rows) {
    if (!rows.length) return true;
    const res = await fetch(`${apiBase()}/rest/v1/${TABLE}?on_conflict=owner_uid,record_id`, {
      method: 'POST',
      headers: headers({ 'Prefer': 'resolution=merge-duplicates,return=minimal' }),
      body: JSON.stringify(rows)
    });
    return res.ok;
  }

  // 双向同步：先拉云端合并到本地，再把本地较新的写回云端
  async function syncNow(options) {
    const force = Boolean(options && options.force);
    if (disabled) return { ok: false, reason: 'disabled' };
    if (!signedIn()) return { ok: false, reason: 'anonymous' };
    if (syncing) return { ok: false, reason: 'busy' };
    if (!force && Date.now() - lastSyncAt < 60000) return { ok: false, reason: 'throttled' };
    syncing = true;
    try {
      const cloudRows = await fetchCloud();
      const cloudMap = new Map();
      cloudRows.forEach(row => cloudMap.set(String(row.record_id), row));

      let localChanged = false;
      const local = localRecords();
      const localMap = new Map(local.map(r => [String(r.id), r]));

      // ① 云端 → 本地
      for (const row of cloudRows) {
        const id = String(row.record_id);
        const mine = localMap.get(id);
        const cloudTs = Number(row.client_updated_at || 0);
        if (row.deleted) {
          if (mine && cloudTs > localUpdatedAt(mine)) { await deleteLocal(id); localChanged = true; }
          continue;
        }
        const payload = row.payload || {};
        if (!mine) {
          const restored = Object.assign({}, payload, { id: payload.id || id, updatedAt: cloudTs });
          await putLocal(restored);
          localChanged = true;
          continue;
        }
        if (cloudTs > localUpdatedAt(mine)) {
          // 云端更新：覆盖文字字段，保留本机图片
          const merged = Object.assign({}, mine, payload, { updatedAt: cloudTs });
          IMAGE_FIELDS.forEach(k => { if (mine[k]) merged[k] = mine[k]; });
          await putLocal(merged);
          localChanged = true;
        }
      }
      if (localChanged) await refreshCache();

      // ② 本地 → 云端（只推比云端新的，或云端还没有的）
      const pushRows = [];
      localRecords().forEach(rec => {
        const id = String(rec.id);
        const row = cloudMap.get(id);
        const cloudTs = row ? Number(row.client_updated_at || 0) : -1;
        if (!row || localUpdatedAt(rec) > cloudTs) pushRows.push(buildRow(rec, false));
      });
      let pushed = 0;
      if (pushRows.length) {
        const okPush = await upsertRows(pushRows);
        if (!okPush) {
          // 单批失败时逐条重试，避免一条脏数据拖累全部
          for (const row of pushRows) {
            try { if (await upsertRows([row])) pushed += 1; } catch (e) { /* ignore */ }
          }
        } else {
          pushed = pushRows.length;
        }
      }
      lastSyncAt = Date.now();
      return { ok: true, pulled: cloudRows.length, pushed, localChanged };
    } catch (e) {
      if (e && e.status === 404) disabled = true;
      return { ok: false, reason: (e && e.message) || 'error' };
    } finally {
      syncing = false;
    }
  }

  async function sendTombstone(id) {
    if (disabled || !signedIn() || !id) return false;
    try {
      const res = await fetch(`${apiBase()}/rest/v1/${TABLE}?on_conflict=owner_uid,record_id`, {
        method: 'POST',
        headers: headers({ 'Prefer': 'resolution=merge-duplicates,return=minimal' }),
        body: JSON.stringify([{ record_id: String(id), payload: {}, deleted: true, client_updated_at: Date.now() }])
      });
      return res.ok;
    } catch (e) { return false; }
  }

  // 钩子：保存后 / 删除后自动同步
  function hookTicketWallet() {
    if (window.__ticketWalletSyncHooked) return;
    window.__ticketWalletSyncHooked = true;

    const origSave = window.saveTicketWalletRecord;
    if (typeof origSave === 'function') {
      window.saveTicketWalletRecord = async function () {
        const result = await origSave.apply(this, arguments);
        syncNow({ force: true });
        return result;
      };
    }
    const origDelete = window.deleteTicketWalletRecord;
    if (typeof origDelete === 'function') {
      window.deleteTicketWalletRecord = async function (id) {
        const result = await origDelete.apply(this, arguments);
        if (id) await sendTombstone(id);
        syncNow({ force: true });
        return result;
      };
    }
    // 打开票夹时同步一次
    const origOpen = window.openTicketWallet;
    if (typeof origOpen === 'function') {
      window.openTicketWallet = function () {
        const r = origOpen.apply(this, arguments);
        syncNow({ force: true });
        return r;
      };
    }
  }

  window.syncTicketWalletToCloud = syncNow;

  function boot() {
    hookTicketWallet();
    // 登录态可能晚于脚本加载（续期是异步的），这里延后一段时间再试
    const trySync = () => syncNow({ force: true }).catch(() => {});
    setTimeout(trySync, 3000);
    setTimeout(trySync, 12000);
  }

  document.addEventListener('DOMContentLoaded', boot);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') syncNow({ force: false });
  });
})();

/* ================= 💾 票夹本地备份（含票根图，不经过服务器） =================
 * 用途：换手机 / 换电脑时把整份票夹搬过去。
 * 内容：全部文字字段 + 票根图（base64），导出成一个 .json 存到本机。
 * 风险：文件里含票根图与场次信息，请不要发给别人或上传到公开网盘。
 */
function ticketWalletBackupFileName() {
  const d = new Date();
  const pad = n => String(n).padStart(2, '0');
  return `onerland-ticket-wallet-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}.json`;
}

function exportTicketWalletBackup() {
  const records = (typeof window.getTicketWalletRecords === 'function' ? window.getTicketWalletRecords() : []) || [];
  if (!records.length) {
    if (typeof showToast === 'function') showToast('票夹还是空的，没有可备份的内容');
    return;
  }
  const payload = {
    app: 'onerland',
    kind: 'ticket-wallet',
    schema: 1,
    exportedAt: new Date().toISOString(),
    count: records.length,
    records
  };
  try {
    const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = ticketWalletBackupFileName();
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    const mb = (blob.size / 1048576).toFixed(1);
    if (typeof showToast === 'function') showToast(`已导出 ${records.length} 张票 · ${mb}MB，文件在下载目录`);
  } catch (e) {
    showToast('导出失败：' + (e && e.message ? e.message : '未知错误'), "error", 3600);
  }
}
window.exportTicketWalletBackup = exportTicketWalletBackup;

function triggerTicketWalletBackupImport() {
  const input = document.getElementById('ticket-wallet-backup-input');
  if (!input) return;
  input.value = '';
  input.click();
}

async function importTicketWalletBackupFile(file) {
  if (!file) return;
  let payload = null;
  try {
    payload = JSON.parse(await file.text());
  } catch (e) {
    showToast('❌ 文件解析失败，请选择由票夹「备份票夹」导出的 .json 文件', "error", 3600);
    return;
  }
  if (!payload || payload.kind !== 'ticket-wallet' || !Array.isArray(payload.records) || !payload.records.length) {
    showToast('❌ 这不是票夹备份文件', "error", 3600);
    return;
  }
  const local = (typeof window.getTicketWalletRecords === 'function' ? window.getTicketWalletRecords() : []) || [];
  const localMap = new Map(local.map(r => [String(r.id), r]));
  let added = 0;
  let updated = 0;
  let skipped = 0;
  const stamp = v => Number((v && (v.updatedAt || v.createdAt)) || 0);
  if (!await confirmModal(`将导入 ${payload.records.length} 张票（含票根图）。\n同名记录以时间较新的为准，本地多出来的记录不会被删。继续吗？`, { okText: "导入", danger: false })) return;
  for (const rec of payload.records) {
    if (!rec || !rec.id) { skipped += 1; continue; }
    const mine = localMap.get(String(rec.id));
    if (!mine) {
      await window.putTicketWalletRecord(rec);
      added += 1;
    } else if (stamp(rec) > stamp(mine)) {
      // 以导入文件为准，但保留本机已有的图（若文件里没有）
      const merged = Object.assign({}, mine, rec);
      ['thumb', 'full', 'ticketImage'].forEach(k => { if (!rec[k] && mine[k]) merged[k] = mine[k]; });
      await window.putTicketWalletRecord(merged);
      updated += 1;
    } else {
      skipped += 1;
    }
  }
  try { if (typeof window.refreshTicketWalletCache === 'function') await window.refreshTicketWalletCache(); } catch (e) { /* ignore */ }
  try { if (typeof window.renderTicketWallet === 'function') window.renderTicketWallet(); } catch (e) { /* ignore */ }
  if (typeof showToast === 'function') showToast(`票夹恢复完成：新增 ${added} · 更新 ${updated} · 跳过 ${skipped}`);
  // 恢复后顺手往云端同步一次文字部分
  syncNow({ force: true });
}
window.importTicketWalletBackupFile = importTicketWalletBackupFile;
window.triggerTicketWalletBackupImport = triggerTicketWalletBackupImport;

/* ================= 📦 收藏 + 票夹统一备份（本机文件，不上传） =================
 * 一个 JSON 同时带走：卡册、账本、观演清单、票夹（含票根图）。
 * 兼容旧格式：onerland-local-backup（卡册/账本/清单）、kind=ticket-wallet（票夹）、
 * 早期直接以 items 为根对象的卡册备份，以及新版 full-backup。
 * 导入前先完整解析和校验，确认后才写入；写入异常会回滚已改的本地项。
 */
(function () {
  const KEYS = ['onerland_collection_v1', 'onerland_ledger_v1', 'onerland_checklist_v1'];
  const NAMES = {
    onerland_collection_v1: '卡册与周边',
    onerland_ledger_v1: '追星账本',
    onerland_checklist_v1: '观演备忘清单'
  };
  function backupAdminAllowed() {
    return Boolean(window.AppState && (AppState.isAdminPasswordVerified || AppState.isAdmin));
  }
  function syncBackupAdminVisibility() {
    const allowed = backupAdminAllowed();
    ['onerland-full-export-btn', 'onerland-full-import-btn'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.classList.toggle('hidden', !allowed);
    });
  }
  window.refreshFullBackupAdminVisibility = syncBackupAdminVisibility;
  function pad(n) { return String(n).padStart(2, '0'); }
  function today() { const d = new Date(); return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`; }
  function readRaw(key) { try { return window.localStorage.getItem(key); } catch (e) { return null; } }
  function parseJson(raw) { try { return JSON.parse(raw); } catch (e) { return null; } }
  function download(blob, name) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }
  function validLocalValue(key, value) {
    if (!value || typeof value !== 'object') return false;
    const list = key === 'onerland_ledger_v1' ? value.entries : value.items;
    return Array.isArray(list);
  }
  function normalizeBackupPayload(payload) {
    if (!payload || typeof payload !== 'object') return null;
    const local = {};
    let wallet = [];
    const pickLocal = (key, value) => {
      if (!KEYS.includes(key) || value == null) return true;
      if (!validLocalValue(key, value)) return false;
      local[key] = value;
      return true;
    };
    // 新版统一备份（也兼容里面残留的旧 guide 字段：直接忽略）
    if (payload.kind === 'full-backup' && payload.local && typeof payload.local === 'object') {
      for (const key of Object.keys(payload.local)) {
        if (!pickLocal(key, payload.local[key])) return null;
      }
      wallet = Array.isArray(payload.wallet) ? payload.wallet : (Array.isArray(payload.records) ? payload.records : []);
      return { local, wallet, source: 'full-backup' };
    }
    // 旧版卡册与账本备份：format=onerland-local-backup / {collection,ledger,checklist} / 根 items
    if (payload.format === 'onerland-local-backup' || payload.collection || Array.isArray(payload.items)) {
      if (payload.collection != null) {
        if (!pickLocal('onerland_collection_v1', payload.collection)) return null;
      } else if (Array.isArray(payload.items)) {
        if (!pickLocal('onerland_collection_v1', payload)) return null;
      }
      if (payload.ledger != null && !pickLocal('onerland_ledger_v1', payload.ledger)) return null;
      if (payload.checklist != null && !pickLocal('onerland_checklist_v1', payload.checklist)) return null;
      if (Array.isArray(payload.records)) wallet = payload.records;
      if (!Object.keys(local).length && !wallet.length) return null;
      return { local, wallet, source: 'legacy-collection' };
    }
    // 旧版票夹备份：kind=ticket-wallet + records
    if (payload.kind === 'ticket-wallet' || Array.isArray(payload.records)) {
      wallet = Array.isArray(payload.records) ? payload.records : [];
      if (!wallet.length) return null;
      return { local, wallet, source: 'legacy-wallet' };
    }
    return null;
  }
  async function exportAllBackup() {
    if (!backupAdminAllowed()) { if (typeof showToast === 'function') showToast('请先用管理员密码解锁', 'error', 3000); return; }
    const records = (typeof window.getTicketWalletRecords === 'function' ? window.getTicketWalletRecords() : []) || [];
    const local = {};
    KEYS.forEach(key => {
      const raw = readRaw(key);
      if (raw) { const parsed = parseJson(raw); if (parsed) local[key] = parsed; }
    });
    if (!Object.keys(local).length && !records.length) {
      if (typeof showToast === 'function') showToast('本机还没有可导出的收藏或票夹内容');
      return;
    }
    const payload = {
      app: 'onerland',
      kind: 'full-backup',
      schema: 1,
      exportedAt: new Date().toISOString(),
      counts: {
        collection: local.onerland_collection_v1 ? (local.onerland_collection_v1.items || []).length : 0,
        ledger: local.onerland_ledger_v1 ? (local.onerland_ledger_v1.entries || []).length : 0,
        checklist: local.onerland_checklist_v1 ? (local.onerland_checklist_v1.items || []).length : 0,
        wallet: records.length
      },
      local,
      wallet: records
    };
    try {
      const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
      download(blob, `ONERLAND收藏与票夹完整备份_${today()}.json`);
      if (typeof showToast === 'function') showToast(`已导出：票夹 ${records.length} 张，收藏/账本/清单一并带走`);
    } catch (e) {
      if (typeof showToast === 'function') showToast('导出失败，请重试', 'error', 3600);
    }
  }
  async function importAllBackupFile(file) {
    if (!file) return;
    if (!backupAdminAllowed()) { if (typeof showToast === 'function') showToast('请先用管理员密码解锁', 'error', 3000); return; }
    let payload = null;
    try { payload = JSON.parse(await file.text()); }
    catch (e) {
      if (typeof showToast === 'function') showToast('文件打不开或不是有效备份，现有数据没有改动', 'error', 3600);
      return;
    }
    const parsed = normalizeBackupPayload(payload);
    if (!parsed) {
      if (typeof showToast === 'function') showToast('这不是 ONERLAND 可识别的备份文件（支持新版完整备份、旧版卡册备份和旧版票夹备份），现有数据没有改动', 'error', 4200);
      return;
    }
    const localIncoming = parsed.local;
    const walletIncoming = (parsed.wallet || []).filter(r => r && r.id);
    if (!Object.keys(localIncoming).length && !walletIncoming.length) {
      if (typeof showToast === 'function') showToast('备份里没有可恢复的内容，现有数据没有改动', 'error', 3600);
      return;
    }
    const lines = Object.keys(localIncoming).map(key => {
      const n = (localIncoming[key].items || localIncoming[key].entries || []).length;
      return `${NAMES[key]} ${n} 条`;
    });
    if (walletIncoming.length) lines.push(`票夹 ${walletIncoming.length} 张`);
    const ok = typeof confirmModal === 'function'
      ? await confirmModal(`将用备份覆盖本机的：${lines.join('、')}。\n确认继续？`, { okText: '覆盖恢复', danger: true })
      : window.confirm(`将用备份覆盖本机的：${lines.join('、')}。确认继续？`);
    if (!ok) return;
    const oldLocal = {};
    KEYS.forEach(key => { oldLocal[key] = readRaw(key); });
    const touchedWallet = [];
    try {
      for (const key of Object.keys(localIncoming)) {
        window.localStorage.setItem(key, JSON.stringify(localIncoming[key]));
      }
      if (typeof window.putTicketWalletRecord === 'function') {
        for (const rec of walletIncoming) {
          touchedWallet.push(String(rec.id));
          await window.putTicketWalletRecord(rec);
        }
      }
      if (typeof window.refreshTicketWalletCache === 'function') await window.refreshTicketWalletCache();
      if (typeof window.reloadCollectionLocalData === 'function') window.reloadCollectionLocalData();
      if (typeof window.renderTicketWallet === 'function') { try { window.renderTicketWallet(); } catch (e) {} }
      if (typeof showToast === 'function') showToast('全部备份已恢复：收藏、账本、清单和票夹');
    } catch (e) {
      try {
        Object.keys(localIncoming).forEach(key => {
          if (oldLocal[key] == null) window.localStorage.removeItem(key);
          else window.localStorage.setItem(key, oldLocal[key]);
        });
      } catch (err) { /* ignore */ }
      try {
        if (typeof window.refreshTicketWalletCache === 'function') await window.refreshTicketWalletCache();
        if (typeof window.reloadCollectionLocalData === 'function') window.reloadCollectionLocalData();
      } catch (err) { /* ignore */ }
      if (typeof showToast === 'function') showToast('导入失败，已恢复导入前的数据', 'error', 3600);
    }
  }
  window.exportOnelandFullBackup = exportAllBackup;
  window.importOnelandFullBackupFile = importAllBackupFile;
  window.normalizeOnelandBackupPayload = normalizeBackupPayload;
  document.addEventListener('DOMContentLoaded', () => {
    const exportBtn = document.getElementById('onerland-full-export-btn');
    const importBtn = document.getElementById('onerland-full-import-btn');
    const input = document.getElementById('onerland-full-import-input');
    syncBackupAdminVisibility();
    if (exportBtn) exportBtn.addEventListener('click', exportAllBackup);
    if (importBtn && input) {
      importBtn.addEventListener('click', () => { input.value = ''; input.click(); });
      input.addEventListener('change', () => {
        const file = input.files && input.files[0];
        input.value = '';
        if (file) importAllBackupFile(file);
      });
    }
  });
})();
