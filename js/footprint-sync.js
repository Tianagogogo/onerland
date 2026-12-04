/* ================= 🧭 足迹云同步（登录用户专属） =================
 * 目标：登录后手机与电脑共用同一份足迹文字数据，图片仍只在本机。
 * 前提：sql/20261204_user_footprints_cloud.sql 已执行。
 * 容错：未登录 / 表不存在 / 断网 / 402 一律静默跳过，绝不影响本机足迹。
 */
(function () {
  const TABLE = 'user_footprints';
  const TOMBSTONE_KEY = 'onerland_footprint_tombstones_v1';
  const TEXT_FIELDS = [
    'id', 'showKey', 'title', 'date', 'venue', 'city', 'artist',
    'createdAt', 'updatedAt', 'seatArea', 'venueScores', 'experienceNote',
    'ratedAt', 'noteUpdatedAt', 'securityLevel', 'securityDetail',
    'securityUpdatedAt', 'buddyName', 'buddyUpdatedAt'
  ];
  const MIN_INTERVAL = 30000;
  let syncing = false;
  let lastSyncAt = 0;
  let disabledUntil = 0;
  let syncTimer = null;

  function apiBase() {
    return typeof SUPABASE_URL !== 'undefined' ? SUPABASE_URL : '';
  }
  function anonKey() {
    return typeof OnerSupabaseConfig !== 'undefined' ? OnerSupabaseConfig.getKey() : '';
  }
  function accessToken() {
    try { return (typeof AppState !== 'undefined' && AppState.accessToken) || ''; }
    catch (e) { return ''; }
  }
  function signedIn() { return Boolean(accessToken() && apiBase() && anonKey()); }
  function headers(extra) {
    return Object.assign({
      apikey: anonKey(),
      Authorization: `Bearer ${accessToken()}`,
      'Content-Type': 'application/json'
    }, extra || {});
  }

  function localRecords() {
    try { return Array.isArray(AppState.footprints) ? AppState.footprints.filter(Boolean) : []; }
    catch (e) { return []; }
  }

  function parseTs(v) {
    if (typeof v === 'number' && Number.isFinite(v)) return v;
    const t = Date.parse(String(v || ''));
    return Number.isFinite(t) ? t : 0;
  }
  function localUpdatedAt(rec) {
    if (!rec) return 0;
    return Number(rec.updatedAtMs) || parseTs(rec.updatedAt) || parseTs(rec.createdAt) || 0;
  }

  function recordId(rec) {
    if (!rec) return '';
    const showKey = String(rec.showKey || '').trim();
    const date = String(rec.date || '').slice(0, 10);
    const fallbackKey = showKey || [String(rec.venue || '').trim(), String(rec.title || '').trim()].filter(Boolean).join('::');
    if (fallbackKey) return `${fallbackKey}::${date}`.slice(0, 200);
    return `local:${String(rec.id || rec.createdAt || date || 'unknown')}`.slice(0, 200);
  }

  function textPayload(rec) {
    const out = {};
    TEXT_FIELDS.forEach(key => {
      if (rec && rec[key] !== undefined && rec[key] !== null) out[key] = rec[key];
    });
    return out;
  }

  function buildRow(rec, deleted) {
    return {
      record_id: recordId(rec),
      payload: deleted ? {} : textPayload(rec),
      deleted: Boolean(deleted),
      client_updated_at: deleted ? Date.now() : localUpdatedAt(rec)
    };
  }

  function readTombstones() {
    try {
      const raw = JSON.parse(localStorage.getItem(TOMBSTONE_KEY) || '{}');
      return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    } catch (e) { return {}; }
  }
  function writeTombstones(map) {
    try { localStorage.setItem(TOMBSTONE_KEY, JSON.stringify(map || {})); } catch (e) { /* ignore */ }
  }
  function queueTombstone(rec) {
    const rid = recordId(rec);
    if (!rid) return;
    const map = readTombstones();
    map[rid] = { record_id: rid, client_updated_at: Date.now() };
    writeTombstones(map);
  }

  function writeLocal(list, source) {
    AppState.footprints = list;
    try { localStorage.setItem(LOCAL_KEYS.FOOTPRINTS, JSON.stringify(list)); } catch (e) { /* ignore */ }
    try { if (typeof renderFootprintPage === 'function') renderFootprintPage(); } catch (e) { /* ignore */ }
    try { if (typeof renderAnniversaryCard === 'function') renderAnniversaryCard(); } catch (e) { /* ignore */ }
    try { if (typeof renderUpcomingMiniTimeline === 'function') renderUpcomingMiniTimeline(); } catch (e) { /* ignore */ }
    try {
      document.dispatchEvent(new CustomEvent('onerland:footprints-change', { detail: { reason: 'cloud', source: source || 'cloud' } }));
    } catch (e) { /* ignore */ }
  }

  async function fetchCloud() {
    const res = await fetch(`${apiBase()}/rest/v1/${TABLE}?select=record_id,payload,deleted,client_updated_at&limit=500`, {
      headers: headers()
    });
    if (!res.ok) {
      if (res.status === 402) disabledUntil = Date.now() + 10 * 60 * 1000;
      else if (res.status === 404) disabledUntil = Date.now() + 60 * 60 * 1000;
      else if (res.status === 401 || res.status === 403) disabledUntil = Date.now() + 5 * 60 * 1000;
      const err = new Error(`HTTP ${res.status}`);
      err.status = res.status;
      throw err;
    }
    const data = await res.json();
    return Array.isArray(data) ? data : [];
  }

  async function upsertRows(rows) {
    if (!rows.length) return true;
    const res = await fetch(`${apiBase()}/rest/v1/${TABLE}?on_conflict=owner_uid,record_id`, {
      method: 'POST',
      headers: headers({ Prefer: 'resolution=merge-duplicates,return=minimal' }),
      body: JSON.stringify(rows)
    });
    if (!res.ok) {
      if (res.status === 402) disabledUntil = Date.now() + 10 * 60 * 1000;
      else if (res.status === 404) disabledUntil = Date.now() + 60 * 60 * 1000;
      else if (res.status === 401 || res.status === 403) disabledUntil = Date.now() + 5 * 60 * 1000;
      return false;
    }
    return true;
  }

  async function flushTombstones() {
    const map = readTombstones();
    const rows = Object.values(map).filter(x => x && x.record_id);
    if (!rows.length) return true;
    const ok = await upsertRows(rows.map(x => ({
      record_id: String(x.record_id).slice(0, 200),
      payload: {},
      deleted: true,
      client_updated_at: Number(x.client_updated_at) || Date.now()
    })));
    if (ok) writeTombstones({});
    return ok;
  }

  async function syncNow(options) {
    const force = Boolean(options && options.force);
    if (!signedIn()) return { ok: false, reason: 'anonymous' };
    if (Date.now() < disabledUntil) return { ok: false, reason: 'disabled' };
    if (syncing) return { ok: false, reason: 'busy' };
    if (!force && Date.now() - lastSyncAt < MIN_INTERVAL) return { ok: false, reason: 'throttled' };
    syncing = true;
    try {
      const tombstones = readTombstones();
      await flushTombstones();

      const cloudRows = await fetchCloud();
      const cloudMap = new Map();
      cloudRows.forEach(row => cloudMap.set(String(row.record_id), row));

      let local = localRecords().slice();
      let changed = false;
      for (const row of cloudRows) {
        const rid = String(row.record_id || '');
        if (!rid) continue;
        const tomb = tombstones[rid];
        const cloudTs = Number(row.client_updated_at || 0);
        if (tomb && Number(tomb.client_updated_at || 0) >= cloudTs) continue;
        const idx = local.findIndex(rec => recordId(rec) === rid);
        if (row.deleted) {
          if (idx >= 0 && cloudTs > localUpdatedAt(local[idx])) {
            local.splice(idx, 1);
            changed = true;
          }
          continue;
        }
        const payload = row.payload && typeof row.payload === 'object' ? row.payload : {};
        if (idx < 0) {
          local.push({ ...payload, updatedAtMs: cloudTs });
          changed = true;
        } else if (cloudTs > localUpdatedAt(local[idx])) {
          local[idx] = { ...local[idx], ...payload, updatedAtMs: cloudTs };
          changed = true;
        }
      }
      if (changed) writeLocal(local, 'cloud');

      const pushRows = [];
      localRecords().forEach(rec => {
        const rid = recordId(rec);
        if (!rid) return;
        const row = cloudMap.get(rid);
        const cloudTs = row ? Number(row.client_updated_at || 0) : -1;
        if (!row || localUpdatedAt(rec) > cloudTs) pushRows.push(buildRow(rec, false));
      });

      let pushed = 0;
      if (pushRows.length) {
        const okPush = await upsertRows(pushRows);
        if (okPush) pushed = pushRows.length;
      }
      lastSyncAt = Date.now();
      return { ok: true, pulled: cloudRows.length, pushed, localChanged: changed };
    } catch (e) {
      return { ok: false, reason: (e && e.message) || 'error' };
    } finally {
      syncing = false;
    }
  }

  function scheduleSync() {
    if (syncTimer) clearTimeout(syncTimer);
    syncTimer = setTimeout(() => {
      syncTimer = null;
      syncNow({ force: false }).catch(() => {});
    }, 1200);
  }

  function boot() {
    document.addEventListener('onerland:footprints-change', event => {
      const detail = event && event.detail ? event.detail : {};
      if (detail.source === 'cloud') return;
      if (Array.isArray(detail.deleted)) detail.deleted.forEach(queueTombstone);
      scheduleSync();
    });
    document.addEventListener('onerland:auth-change', () => {
      setTimeout(() => syncNow({ force: true }).catch(() => {}), 800);
    });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') syncNow({ force: false }).catch(() => {});
    });
    setTimeout(() => syncNow({ force: true }).catch(() => {}), 3000);
    setTimeout(() => syncNow({ force: false }).catch(() => {}), 12000);
  }

  window.syncFootprintsToCloud = syncNow;
  document.addEventListener('DOMContentLoaded', boot);
})();
