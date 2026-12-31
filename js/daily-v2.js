/* ================= 物料页 v2（管理员试用） =================
   - 访客仍走 js/daily-ui.js 旧版；本文件只在管理员态激活并接管物料页
   - 激活时把旧版 #view-daily-page 替换为模板中的新版结构，并导出新版函数
   - 访客不改变 DOM、不覆盖任何旧版全局函数 */
(function () {
  'use strict';

  function dailyV2AdminAllowed() {
    try {
      if (typeof homeV5AdminAllowed === 'function') return homeV5AdminAllowed();
      return Boolean(typeof AppState !== 'undefined' && AppState && (AppState.isAdmin || AppState.isAdminPasswordVerified));
    } catch (e) { return false; }
  }
  function dailyV2TrialStored() {
    try { return localStorage.getItem('onerland_daily_v2_admin_trial_v1'); } catch (e) { return ''; }
  }
  function dailyV2TrialEnabled() {
    if (!dailyV2AdminAllowed()) return false;
    try { if (typeof isToolMode === 'function' && isToolMode()) return false; } catch (e) { /* ignore */ }
    return dailyV2TrialStored() !== '0';
  }

  /* ================= 📺 ONER 小日常合集 =================
     轻量 B 站视频索引：只存 bvid / 分P / 起始秒 / 日期 / 备注，前端 10 分钟本地缓存，零图片 Egress。 */
  const ONER_DAILY_TABLE = 'oner_daily_videos';
  const ONER_DAILY_CACHE_KEY = 'onerland_oner_daily_cache_v1';
  const ONER_DAILY_CACHE_TTL = 10 * 60 * 1000;
  const ONER_DAILY_COVERS_URL = 'assets/daily_covers.json?v=20261229_0287';
  const ONER_DAILY_FAV_KEY = 'onerland_daily_favorites_v1';
  const ONER_DAILY_WATCH_KEY = 'onerland_oner_daily_watch_v1';
  const ONER_DAILY_LAST_KEY = 'onerland_oner_daily_last_v1';
  const ONER_DAILY_NOTES_KEY = 'onerland_media_notes_v1';
  // 独立观看笔记：未绑定具体物料的随手记（原「足迹 → 我的观看笔记合集」遗留数据，不自建存储、只读兼容）
  const ONER_DAILY_STANDALONE_KEY = 'onerland_footprint_notes_v1';
  const ONER_MEDIA_TAG_VOTES_KEY = 'onerland_media_tag_votes_v1';
  const ONER_MEDIA_VOTER_KEY = 'onerland_fanchant_voter_hash_v1';
  const ONER_MEDIA_TAG_STATS_TTL = 5 * 60 * 1000;

  const ONER_MEDIA_TAGS = [
    { key: 'must', label: '必看' },
    { key: 'highlight', label: '名场面' },
    { key: 'funny', label: '爆笑' },
    { key: 'dining', label: '下饭' },
    { key: 'behind', label: '幕后' },
    { key: 'heart', label: '暖心' }
  ];

  const ONER_DAILY_CHANNELS = [
    { key: 'all', label: '全部', value: '' },
    { key: 'daily', label: '小日常', value: 'ONER小日常', aliases: ['ONER小日常', '小日常', '日常', 'daily'] },
    { key: 'mv', label: 'MV', value: 'MV', aliases: ['MV', 'mv'] },
    { key: 'cover', label: 'cover', value: 'cover', aliases: ['cover', 'COVER', 'Cover', '翻唱'] },
    { key: 'concert', label: '演唱会', value: '演唱会', aliases: ['演唱会', '现场', 'concert', 'live'] },
    { key: 'photo', label: '妆造舞台照', value: '妆造舞台照', aliases: ['妆造舞台照', '妆造图', '舞台照'] }
  ];

  const DAILY_MEMBER_FILTERS = [
    { value: 'all', label: '全部' },
    { value: 'ONER', label: 'ONER' },
    { value: '岳岳', label: '岳岳' },
    { value: '木子洋', label: '木子洋' },
    { value: '灵超', label: '灵超' }
  ];
  const DAILY_SPECIFIC_MEMBERS = ['岳岳', '木子洋', '灵超'];

  const DAILY_CUSTOM_CHANNELS_KEY = 'onerland_daily_custom_channels_v1';
  const DAILY_CATEGORY_OVERRIDES_KEY = 'onerland_material_category_overrides_v1';
  const DAILY_CATEGORY_OVERRIDES_PENDING_KEY = 'onerland_material_category_override_pending_v1';
  const DAILY_CATEGORY_OVERRIDES_MIGRATED_KEY = 'onerland_material_category_overrides_cloud_migrated_v1';
  let materialCategoryOverridesMemo = null;
  let materialCategoryOverridesLoaded = false;
  let materialCategoryOverridesLoading = null;

  function readMaterialCategoryOverrides() {
    try {
      const raw = JSON.parse(localStorage.getItem(DAILY_CATEGORY_OVERRIDES_KEY) || '{}');
      return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    } catch (e) { return {}; }
  }

  function writeMaterialCategoryOverrides(map) {
    try {
      localStorage.setItem(DAILY_CATEGORY_OVERRIDES_KEY, JSON.stringify(map || {}));
      return true;
    } catch (e) { return false; }
  }

  function readPendingCategoryOverrides() {
    try {
      const raw = JSON.parse(localStorage.getItem(DAILY_CATEGORY_OVERRIDES_PENDING_KEY) || '{}');
      const set = raw && raw.set && typeof raw.set === 'object' && !Array.isArray(raw.set) ? raw.set : {};
      const del = raw && Array.isArray(raw.del) ? raw.del.map(String) : [];
      return { set, del: Array.from(new Set(del)) };
    } catch (e) { return { set: {}, del: [] }; }
  }

  function writePendingCategoryOverrides(pending) {
    try {
      localStorage.setItem(DAILY_CATEGORY_OVERRIDES_PENDING_KEY, JSON.stringify({
        set: pending && pending.set ? pending.set : {},
        del: pending && Array.isArray(pending.del) ? pending.del : []
      }));
      return true;
    } catch (e) { return false; }
  }

  function pendingCategoryOverrideCount(pending) {
    const p = pending || readPendingCategoryOverrides();
    return Object.keys(p.set || {}).length + (p.del || []).length;
  }

  function setLocalCategoryOverride(id, category) {
    const key = String(id || '').trim();
    if (!key) return null;
    const map = readMaterialCategoryOverrides();
    const pending = readPendingCategoryOverrides();
    const value = String(category || '').trim().slice(0, 40);
    if (value) {
      map[key] = value;
      pending.set[key] = value;
      pending.del = pending.del.filter(x => x !== key);
    } else {
      delete map[key];
      delete pending.set[key];
      if (!pending.del.includes(key)) pending.del.push(key);
    }
    if (!writeMaterialCategoryOverrides(map)) return null;
    writePendingCategoryOverrides(pending);
    materialCategoryOverridesMemo = map;
    return map;
  }

  function isCloudDailyRowId(id) {
    return /^\d+$/.test(String(id || '').trim());
  }

  async function fetchCloudMaterialCategoryOverrides() {
    if (typeof adminApi !== 'function') return null;
    try {
      const data = await adminApi('listArchiveCategoryOverrides', {});
      const list = Array.isArray(data) ? data : (data && Array.isArray(data.rows) ? data.rows : []);
      const map = {};
      list.forEach(item => {
        const id = String(item && (item.row_id || item.rowId) || '').trim();
        const category = String(item && item.category || '').trim().slice(0, 40);
        if (id && category) map[id] = category;
      });
      return map;
    } catch (e) {
      return null;
    }
  }

  async function flushPendingCategoryOverrides() {
    if (typeof adminApi !== 'function') return { ok: false, error: '管理接口未加载' };
    const pending = readPendingCategoryOverrides();
    const setRows = Object.entries(pending.set || {})
      .map(([rowId, category]) => ({ row_id: String(rowId).trim(), category: String(category || '').trim().slice(0, 40) }))
      .filter(row => row.row_id && row.category);
    const delIds = (pending.del || []).map(id => String(id || '').trim()).filter(Boolean);
    if (!setRows.length && !delIds.length) return { ok: true };
    try {
      if (setRows.length) await adminApi('setArchiveCategoryOverrides', { rows: setRows });
      if (delIds.length) await adminApi('deleteArchiveCategoryOverrides', { ids: delIds });
      const latest = readPendingCategoryOverrides();
      setRows.forEach(row => {
        if (latest.set[row.row_id] === row.category) delete latest.set[row.row_id];
      });
      delIds.forEach(id => {
        latest.del = latest.del.filter(x => x !== id);
      });
      writePendingCategoryOverrides(latest);
      return { ok: true };
    } catch (e) {
      return { ok: false, error: (e && e.message) ? e.message : '云端同步失败' };
    }
  }

  async function loadMaterialCategoryOverrides(force) {
    if (!force && materialCategoryOverridesLoaded) return materialCategoryOverridesMemo || {};
    if (!force && materialCategoryOverridesLoading) return materialCategoryOverridesLoading;
    const task = (async () => {
      const local = readMaterialCategoryOverrides();
      const cloud = await fetchCloudMaterialCategoryOverrides();
      if (!cloud) {
        materialCategoryOverridesMemo = local;
        materialCategoryOverridesLoaded = true;
        return local;
      }
      const pending = readPendingCategoryOverrides();
      const map = { ...cloud };
      // 旧版本只存在本机的分类：首次连上云端表时补传一次，避免升级后丢失
      try {
        if (localStorage.getItem(DAILY_CATEGORY_OVERRIDES_MIGRATED_KEY) !== '1') {
          Object.entries(local).forEach(([id, category]) => {
            const value = String(category || '').trim().slice(0, 40);
            if (!value) return;
            if (cloud[id] !== value && !pending.del.includes(id)) {
              map[id] = value;
              pending.set[id] = value;
            }
          });
          writePendingCategoryOverrides(pending);
          localStorage.setItem(DAILY_CATEGORY_OVERRIDES_MIGRATED_KEY, '1');
        }
      } catch (e) { /* ignore */ }
      Object.entries(pending.set || {}).forEach(([id, category]) => {
        const value = String(category || '').trim().slice(0, 40);
        if (value) map[id] = value;
      });
      (pending.del || []).forEach(id => { delete map[id]; });
      writeMaterialCategoryOverrides(map);
      materialCategoryOverridesMemo = map;
      materialCategoryOverridesLoaded = true;
      if (pendingCategoryOverrideCount()) {
        await flushPendingCategoryOverrides();
      }
      return map;
    })();
    materialCategoryOverridesLoading = task;
    try {
      return await task;
    } finally {
      if (materialCategoryOverridesLoading === task) materialCategoryOverridesLoading = null;
    }
  }

  function applyMaterialCategoryOverrides(rows, overrideMap) {
    const overrides = overrideMap || materialCategoryOverridesMemo || readMaterialCategoryOverrides();
    return (Array.isArray(rows) ? rows : []).map(row => {
      if (!row || isCloudDailyRowId(row.id)) return row;
      const id = String(row.id);
      const auto = String(row.category || '').trim() || '日常短视频';
      row.autoCategory = auto;
      const manual = String(overrides[id] || '').trim();
      if (manual && manual !== auto) {
        row.category = manual;
        row.manualCategory = true;
      } else {
        row.manualCategory = false;
      }
      return row;
    });
  }

  function readCustomDailyChannels() {
    try {
      const raw = JSON.parse(localStorage.getItem(DAILY_CUSTOM_CHANNELS_KEY) || '[]');
      return Array.isArray(raw) ? raw.map(s => String(s || '').trim()).filter(Boolean).slice(0, 30) : [];
    } catch (e) { return []; }
  }

  function writeCustomDailyChannels(list) {
    try { localStorage.setItem(DAILY_CUSTOM_CHANNELS_KEY, JSON.stringify(list.slice(0, 30))); } catch (e) {}
  }

  function isBuiltinDailyCategory(text) {
    const lower = String(text || '').trim().toLowerCase();
    if (!lower) return true;
    return ONER_DAILY_CHANNELS.some(item => item.key !== 'all'
      && (lower === String(item.value).toLowerCase() || item.aliases.some(alias => lower === String(alias).toLowerCase())));
  }

  function getOnerDailyChannels() {
    const list = ONER_DAILY_CHANNELS.slice();
    const seen = new Set(list.map(c => String(c.value || '').toLowerCase()));
    const addCustom = (name, fromLocal) => {
      const clean = String(name || '').trim().slice(0, 24);
      if (!clean || isBuiltinDailyCategory(clean)) return;
      const lower = clean.toLowerCase();
      if (seen.has(lower)) return;
      seen.add(lower);
      list.push({ key: `custom:${clean}`, label: clean, value: clean, aliases: [clean], custom: Boolean(fromLocal) });
    };
    readCustomDailyChannels().forEach(name => addCustom(name, true));
    if (typeof dailyState !== 'undefined' && Array.isArray(dailyState.rows)) {
      dailyState.rows.forEach(r => addCustom(r && r.category, false));
    }
    return list;
  }

  function getOnerMediaCategoryOptions() {
    return getOnerDailyChannels()
      .filter(channel => channel.key !== 'all')
      .map(channel => ({ key: channel.key, label: channel.label, value: channel.value }));
  }

  function dailyCategoryKey(category) {
    const text = String(category || '').trim();
    if (!text) return 'daily';
    const lower = text.toLowerCase();
    const matched = ONER_DAILY_CHANNELS.find(item => item.key !== 'all'
      && (lower === String(item.value).toLowerCase() || item.aliases.some(alias => lower === String(alias).toLowerCase())));
    if (matched) return matched.key;
    return `custom:${text}`;
  }

  const dailyState = {
    rows: [],
    year: 'all',
    month: 'all',
    searchComposing: false,
    sort: 'desc',
    query: '',
    loading: false,
    invalid: new Set(),
    previewId: '',
    notesOnly: false,
    unwatchedOnly: false,
    noteToolsOpen: false,
    noteEditId: '',
    // 📝 有笔记筛选：排序维度（updatedAt 最近更新 / createdAt 创建时间）
    noteSortBy: 'updatedAt',
    selected: new Set(),
    batchOpen: false,
    batchCategory: 'ONER小日常',
    catEditId: '',
    channel: 'all',
    member: 'all',
    catExpanded: false,
    tagFilter: '',
    tagFilterOpen: false,
    tagOpenId: '',
    rowOpenIds: new Set(),
    tagStats: {},
    covers: {},
    coversLoaded: false,
    favs: new Set(),
    page: 1
  };

  const DAILY_PAGE_SIZE = 12;

  function dailyEsc(v) {
    return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function dailyReadCache() {
    try {
      const parsed = JSON.parse(localStorage.getItem(ONER_DAILY_CACHE_KEY) || 'null');
      if (parsed && Array.isArray(parsed.rows) && Date.now() - Number(parsed.at || 0) < ONER_DAILY_CACHE_TTL) return parsed;
    } catch (e) { /* ignore */ }
    return null;
  }

  function dailyWriteCache(rows) {
    try { localStorage.setItem(ONER_DAILY_CACHE_KEY, JSON.stringify({ at: Date.now(), rows })); } catch (e) { /* ignore */ }
  }

  function dailyCleanTitle(raw) {
    return String(raw || '')
      .replace(/\s*[|｜]\s*https?:\/\/\S+.*$/i, '')
      .replace(/\s*https?:\/\/\S+.*$/i, '')
      .replace(/\s*BV[0-9A-Za-z]{10}.*$/i, '')
      .replace(/\s*[|｜]\s*$/g, '')
      .trim();
  }

  function dailyMemberFilterVisible(channelKey) {
    const key = String(channelKey == null ? dailyState.channel : channelKey);
    return key !== 'daily' && key !== 'mv';
  }

  function dailyNormalizeMembers(rawMembers, title) {
    const list = Array.isArray(rawMembers) ? rawMembers.map(v => String(v || '').trim()).filter(Boolean) : [];
    const specific = DAILY_SPECIFIC_MEMBERS.filter(name => list.includes(name));
    if (specific.length) return specific;
    const text = String(title || '');
    const fromTitle = DAILY_SPECIFIC_MEMBERS.filter(name => text.includes(name));
    if (fromTitle.length) return fromTitle;
    return ['ONER'];
  }

  function dailyRowMatchesMember(row, member) {
    if (!member || member === 'all') return true;
    const members = Array.isArray(row && row.members) && row.members.length
      ? row.members
      : dailyNormalizeMembers([], row && row.title);
    return members.includes(member);
  }

  function dailyNormalizeRow(row) {
    const title = dailyCleanTitle(row.title).slice(0, 200);
    let episodeDate = String(row.episode_date || '').trim().slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(episodeDate)) {
      const m = title.match(/(20\d{2})[-\/.年](\d{1,2})[-\/.月](\d{1,2})/);
      episodeDate = m ? `${m[1]}-${String(m[2]).padStart(2, '0')}-${String(m[3]).padStart(2, '0')}` : '';
    }
    const bvid = String(row.bvid || '').match(/BV[0-9A-Za-z]{10}/)?.[0] || '';
    const meta = (dailyState.covers && bvid && dailyState.covers[bvid.toUpperCase()]) || {};
    return {
      id: row.id,
      category: row.category || 'ONER小日常',
      title,
      rawTitle: String(row.title || '').trim(),
      members: dailyNormalizeMembers(row.members || row.member || row.artist, title),
      bvid,
      pageNum: Math.max(1, Number(row.page_num || 1) || 1),
      startSec: Math.max(0, Number(row.start_sec || 0) || 0),
      episodeDate,
      episodeNote: String(row.episode_note || '').trim(),
      sortOrder: Number(row.sort_order || 0) || 0,
      createdAt: row.created_at || '',
      videoUrl: String(row.video_url || row.videoUrl || '').trim(),
      cover: String(row.cover_url || row.cover || meta.cover || '').replace(/^http:\/\//i, 'https://').trim(),
      duration: Math.max(0, Number(row.duration_sec || row.duration || meta.duration || 0) || 0),
      source: String(row.source || '').trim(),
      sourceKind: String(row.source_kind || row.sourceKind || '').trim(),
      sourceUrl: String(row.source_url || row.sourceUrl || '').trim(),
      photoId: String(row.photo_id || row.photoId || '').trim(),
      picCount: Number(row.pic_count || row.picCount || 0) || 0
    };
  }

  async function dailyMergeArchiveRows(rows) {
    try {
      if (!(typeof canEditContent === 'function' && canEditContent())) return rows;
    } catch (e) { return rows; }
    if (typeof window.mergeArchiveMaterialRows !== 'function') return rows;
    try {
      const merged = await window.mergeArchiveMaterialRows(rows);
      const overrides = await loadMaterialCategoryOverrides();
      return applyMaterialCategoryOverrides(merged.map(row => row && row.static_import && !row.episodeDate ? dailyNormalizeRow(row) : row), overrides);
    } catch (e) { return rows; }
  }

  function dailyApplyCoverMeta(rows) {
    (Array.isArray(rows) ? rows : []).forEach(row => {
      const bvid = String(row && row.bvid || '').toUpperCase();
      const meta = bvid && dailyState.covers ? dailyState.covers[bvid] : null;
      if (meta && !row.cover && meta.cover) row.cover = String(meta.cover).replace(/^http:\/\//i, 'https://');
      if (meta && !row.duration && Number(meta.duration) > 0) row.duration = Number(meta.duration);
    });
    return rows;
  }

  async function loadDailyCoverMap() {
    if (dailyState.coversLoaded) return dailyState.covers;
    dailyState.coversLoaded = true;
    try {
      const res = await fetch(ONER_DAILY_COVERS_URL, { cache: 'force-cache' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = await res.json();
      if (data && typeof data === 'object' && !Array.isArray(data)) {
        dailyState.covers = data;
        dailyApplyCoverMeta(dailyState.rows);
        renderOnerDaily();
      }
    } catch (e) { /* 缺图时回到渐变占位，不阻塞列表 */ }
    return dailyState.covers;
  }

  function getMediaDedupKey(item) {
    if (!item || typeof item !== 'object') return '';
    const bvidText = String(item.bvid != null ? item.bvid : (item.bv != null ? item.bv : (item.video_bvid != null ? item.video_bvid : ''))).trim();
    const bvidMatch = bvidText.match(/BV[0-9A-Za-z]{10}/i);
    if (bvidMatch) return `bv:${bvidMatch[0].toUpperCase()}`;
    const urlText = String(item.video_url || item.videoUrl || item.url || item.link || '').trim();
    if (!urlText) return '';
    try {
      const parsed = new URL(urlText, location.href);
      return `url:${parsed.origin.toLowerCase()}${parsed.pathname.replace(/\/+$/, '').toLowerCase()}`;
    } catch (e) {
      return `url:${urlText.split('#')[0].split('?')[0].replace(/\/+$/, '').toLowerCase()}`;
    }
  }

  function dailyMediaRowIsNewer(a, b) {
    const ta = Date.parse(a && a.createdAt ? a.createdAt : '') || 0;
    const tb = Date.parse(b && b.createdAt ? b.createdAt : '') || 0;
    if (ta !== tb) return ta > tb;
    const sa = Number(a && a.sortOrder) || 0;
    const sb = Number(b && b.sortOrder) || 0;
    if (sa !== sb) return sa > sb;
    return (Number(a && a.id) || 0) > (Number(b && b.id) || 0);
  }

  function dailyDedupMediaRows(rows) {
    const kept = new Map();
    (Array.isArray(rows) ? rows : []).forEach(row => {
      const key = getMediaDedupKey(row) || `id:${String(row && row.id != null ? row.id : '')}`;
      const current = kept.get(key);
      if (!current || dailyMediaRowIsNewer(row, current)) kept.set(key, row);
    });
    return Array.from(kept.values());
  }

  /** 读取仓库内的物料静态快照（assets/daily_fallback.json，由每日同步脚本生成，只读） */
  async function dailyStaticSnapshotRead() {
    if (typeof fetch !== 'function') return null;
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), 4000) : null;
    try {
      const res = await fetch('assets/daily_fallback.json', {
        cache: 'force-cache',
        signal: controller ? controller.signal : undefined
      });
      if (timer) clearTimeout(timer);
      if (!res.ok) return null;
      const rows = await res.json();
      return Array.isArray(rows) ? rows : null;
    } catch (e) {
      if (timer) clearTimeout(timer);
      return null;
    }
  }

  async function loadOnerDaily(force) {
    if (!dailyState.coversLoaded) loadDailyCoverMap();
    if (!force) {
      const cached = dailyReadCache();
      if (cached) {
        dailyState.rows = dailyDedupMediaRows(cached.rows.map(dailyNormalizeRow));
        dailyState.rows = await dailyMergeArchiveRows(dailyState.rows);
        dailyApplyCoverMeta(dailyState.rows);
        renderOnerDaily();
        loadMediaTagStats(false);
        return;
      }
    }
    dailyState.loading = true;
    renderOnerDaily();
    // 先用仓库内静态快照铺一屏，云端慢/超时也不会空白等待
    if (!dailyState.rows.length) {
      try {
        const preSnapshot = await dailyStaticSnapshotRead();
        if (preSnapshot && preSnapshot.length) {
          dailyState.rows = dailyDedupMediaRows(preSnapshot.map(dailyNormalizeRow));
          dailyState.rows = await dailyMergeArchiveRows(dailyState.rows);
          dailyApplyCoverMeta(dailyState.rows);
          dailyState.loading = false;
          renderOnerDaily();
        }
      } catch (e) { /* ignore */ }
    }
    try {
      if (typeof SUPABASE_URL === 'undefined' || !SUPABASE_URL) throw new Error('未配置数据库');
      const url = `${SUPABASE_URL}/rest/v1/${ONER_DAILY_TABLE}?select=id,category,title,bvid,page_num,start_sec,episode_date,episode_note,sort_order,created_at&order=episode_date.desc.nullslast,id.desc`;
      const res = await fetch(url, { headers: SB_HEADERS, cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const rows = await res.json();
      dailyState.rows = dailyDedupMediaRows((Array.isArray(rows) ? rows : []).map(dailyNormalizeRow));
      dailyState.rows = await dailyMergeArchiveRows(dailyState.rows);
      dailyApplyCoverMeta(dailyState.rows);
      dailyWriteCache(rows);
    } catch (e) {
      console.warn('加载 ONER 小日常失败:', e);
      const cached = dailyReadCache();
      if (cached) {
        dailyState.rows = dailyDedupMediaRows(cached.rows.map(dailyNormalizeRow));
      } else {
        const snapshot = await dailyStaticSnapshotRead();
        dailyState.rows = snapshot && snapshot.length
          ? dailyDedupMediaRows(snapshot.map(dailyNormalizeRow))
          : [];
      }
      dailyState.rows = await dailyMergeArchiveRows(dailyState.rows);
      dailyApplyCoverMeta(dailyState.rows);
    } finally {
      dailyState.loading = false;
      renderOnerDaily();
      loadMediaTagStats(false);
    }
  }

  function dailyFilteredRows() {
    let rows = dailyState.rows.slice();
    const q = dailyState.query.trim().toLowerCase();
    if (dailyState.channel !== 'all') rows = rows.filter(r => dailyCategoryKey(r.category) === dailyState.channel);
    if (dailyMemberFilterVisible() && dailyState.member !== 'all') {
      rows = rows.filter(r => {
        const channelKey = dailyCategoryKey(r.category);
        if (channelKey === 'daily' || channelKey === 'mv') return false;
        return dailyRowMatchesMember(r, dailyState.member);
      });
    }
    if (dailyState.year !== 'all') {
      rows = rows.filter(r => String(r.episodeDate || '').slice(0, 4) === dailyState.year);
      if (dailyState.month !== 'all') {
        rows = rows.filter(r => dailyMonthKey(r.episodeDate) === `${dailyState.year}-${dailyState.month}`);
      }
    }
    if (dailyState.tagFilter) {
      rows = rows.filter(r => mediaTagCount(r.id, dailyState.tagFilter) > 0);
    }
    if (q) {
      const notes = dailyReadNotes();
      rows = rows.filter(r => {
        const noteText = dailyNoteText(notes[String(r.id)]);
        const tagText = ONER_MEDIA_TAGS
          .filter(tag => mediaTagCount(r.id, tag.key) > 0 || mediaTagVoted(r.id, tag.key))
          .map(tag => tag.label)
          .join(' ');
        return [r.title, r.episodeNote, dailyDateSearchText(r.episodeDate), noteText, tagText]
          .filter(value => value != null && value !== '')
          .join(' ')
          .toLowerCase()
          .includes(q);
      });
    }
    if (dailyState.notesOnly) {
      const notes = dailyReadNotes();
      rows = rows.filter(r => String(dailyNoteText(notes[String(r.id)]) || '').trim());
    }
    if (dailyState.unwatchedOnly) {
      const watch = dailyReadWatch();
      rows = rows.filter(r => !watch[String(r.id)]);
    }
    rows.sort((a, b) => {
      const da = a.episodeDate || '0000-00-00';
      const db = b.episodeDate || '0000-00-00';
      const diff = da.localeCompare(db);
      const finalDiff = diff !== 0 ? diff : (Number(a.id) - Number(b.id));
      if (dailyState.tagFilter) {
        const tagDiff = mediaTagCount(b.id, dailyState.tagFilter) - mediaTagCount(a.id, dailyState.tagFilter);
        if (tagDiff !== 0) return tagDiff;
      }
      return dailyState.sort === 'asc' ? finalDiff : -finalDiff;
    });
    return rows;
  }

  function dailyListEmptyHtml() {
    const hasQuery = Boolean(dailyState.query.trim());
    const hasFilter = hasQuery
      || dailyState.channel !== 'all'
      || (dailyMemberFilterVisible() && dailyState.member !== 'all')
      || dailyState.year !== 'all'
      || dailyState.month !== 'all'
      || Boolean(dailyState.tagFilter)
      || dailyState.unwatchedOnly;
    if (hasQuery) {
      return `<div class="daily-empty dt-empty">没有找到匹配的物料，换个关键词，或清除搜索和筛选后查看全部。<br>
        <button type="button" class="tour-action-btn tour-action-btn--mini" onclick="resetOnerDailyFilters()">清除搜索和筛选</button></div>`;
    }
    if (hasFilter) {
      return `<div class="daily-empty dt-empty">当前筛选下没有物料，试试清除全部筛选。<br>
        <button type="button" class="tour-action-btn tour-action-btn--mini" onclick="resetOnerDailyFilters()">清除全部筛选</button></div>`;
    }
    return `<div class="daily-empty dt-empty">还没有物料，去投稿或刷新合集吧。<br>
      <button type="button" class="tour-action-btn tour-action-btn--mini" onclick="openMediaSubmissionModal()">投稿物料</button></div>`;
  }

  function dailyMonthKey(date) {
    const match = String(date || '').match(/^(\d{4})-(\d{2})/);
    return match ? `${match[1]}-${match[2]}` : '';
  }

  function dailyDateSearchText(date) {
    const raw = String(date || '');
    const match = raw.match(/^(\d{4})-(\d{2})(?:-(\d{2}))?/);
    if (!match) return raw;
    const year = match[1];
    const month = Number(match[2]);
    const month2 = String(month).padStart(2, '0');
    const day = match[3] ? Number(match[3]) : 0;
    return [raw, `${year}年${month}月`, `${year}-${month2}`, `${year}/${month2}`, `${year}.${month2}`, `${year}年${month2}月`, day ? `${year}年${month}月${day}日` : '']
      .filter(Boolean)
      .join(' ');
  }

  function dailyYearCounts() {
    const counts = new Map();
    const rows = dailyState.channel === 'all'
      ? dailyState.rows
      : dailyState.rows.filter(r => dailyCategoryKey(r.category) === dailyState.channel);
    rows.forEach(r => {
      const y = String(r.episodeDate || '').slice(0, 4);
      if (y) counts.set(y, (counts.get(y) || 0) + 1);
    });
    return Array.from(counts.entries()).sort((a, b) => b[0].localeCompare(a[0]));
  }

  function dailyMonthCounts(year) {
    const counts = new Map();
    if (String(year || 'all') === 'all') return [];
    const rows = dailyState.channel === 'all'
      ? dailyState.rows
      : dailyState.rows.filter(r => dailyCategoryKey(r.category) === dailyState.channel);
    rows.forEach(r => {
      const date = String(r.episodeDate || '');
      if (date.slice(0, 4) !== String(year)) return;
      const match = date.match(/^\d{4}-(\d{2})/);
      if (!match) return;
      counts.set(match[1], (counts.get(match[1]) || 0) + 1);
    });
    return Array.from(counts.entries()).sort((a, b) => b[0].localeCompare(a[0]));
  }

  function dailyVideoUrl(row) {
    return `https://www.bilibili.com/video/${row.bvid}?p=${row.pageNum}&t=${row.startSec}`;
  }

  function dailyFormatDuration(seconds) {
    let sec = Math.max(0, Math.floor(Number(seconds) || 0));
    if (!sec) return '';
    const h = Math.floor(sec / 3600);
    sec %= 3600;
    const m = Math.floor(sec / 60);
    const ss = sec % 60;
    if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
    return `${m}:${String(ss).padStart(2, '0')}`;
  }

  function dailyReadFavs() {
    try {
      const raw = JSON.parse(localStorage.getItem(ONER_DAILY_FAV_KEY) || '[]');
      return new Set((Array.isArray(raw) ? raw : []).map(String));
    } catch (e) { return new Set(); }
  }

  function dailyFavSetEnsure() {
    if (!(dailyState.favs instanceof Set) || !dailyState.favs.size) dailyState.favs = dailyReadFavs();
    return dailyState.favs;
  }

  function dailyIsFav(id) {
    return dailyFavSetEnsure().has(String(id));
  }

  function dailyWriteFavs() {
    try { localStorage.setItem(ONER_DAILY_FAV_KEY, JSON.stringify(Array.from(dailyFavSetEnsure()))); } catch (e) { /* ignore */ }
  }

  function toggleDailyFav(id) {
    const key = String(id || '');
    if (!key) return;
    const favs = dailyFavSetEnsure();
    if (favs.has(key)) favs.delete(key);
    else favs.add(key);
    dailyWriteFavs();
    renderOnerDaily();
    if (typeof showToast === 'function') showToast(favs.has(key) ? '已收藏这条物料' : '已取消收藏');
  }

  function copyDailyLink(id) {
    const row = dailyRowById(id);
    if (!row || !row.bvid) return;
    const url = dailyVideoUrl(row);
    const done = () => { if (typeof showToast === 'function') showToast('已复制 B 站链接'); };
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).then(done).catch(() => dailyCopyFallback(url, done));
        return;
      }
    } catch (e) { /* fallback below */ }
    dailyCopyFallback(url, done);
  }

  function dailyCopyFallback(text, done) {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed'; ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
      if (typeof done === 'function') done();
    } catch (e) {
      if (typeof toastError === 'function') toastError('复制失败，请长按链接手动复制');
    }
  }

  function dailyEmbedUrl(row) {
    return `https://player.bilibili.com/player.html?bvid=${encodeURIComponent(row.bvid)}&p=${row.pageNum}&t=${row.startSec}&high_quality=1&danmaku=0&autoplay=0`;
  }

  function dailyReadWatch() {
    try { return JSON.parse(localStorage.getItem(ONER_DAILY_WATCH_KEY) || '{}') || {}; } catch (e) { return {}; }
  }


  function dailyToggleWatched(id) {
    const key = String(id);
    const row = dailyRowById(key);
    if (!row) return;
    const store = dailyReadWatch();
    const wasOpen = String(dailyState.previewId) === key;
    if (store[key]) {
      delete store[key];
      try { localStorage.setItem(ONER_DAILY_WATCH_KEY, JSON.stringify(store)); } catch (e) { /* ignore */ }
      try {
        const last = dailyLastWatched();
        if (last && String(last.id) === key) localStorage.removeItem(ONER_DAILY_LAST_KEY);
      } catch (e) { /* ignore */ }
    } else {
      store[key] = Date.now();
      try { localStorage.setItem(ONER_DAILY_WATCH_KEY, JSON.stringify(store)); } catch (e) { /* ignore */ }
      try { localStorage.setItem(ONER_DAILY_LAST_KEY, JSON.stringify({ id: row.id, title: row.title, date: row.episodeDate, at: Date.now() })); } catch (e) { /* ignore */ }
    }
    renderOnerDaily();
    if (wasOpen) toggleOnerDailyPreview(key);
  }

  function dailyLastWatched() {
    try { return JSON.parse(localStorage.getItem(ONER_DAILY_LAST_KEY) || 'null'); } catch (e) { return null; }
  }

  function dailyReadNotes() {
    try {
      const parsed = JSON.parse(localStorage.getItem(ONER_DAILY_NOTES_KEY) || '{}');
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch (e) { return {}; }
  }

  function dailyNoteText(note) {
    if (typeof note === 'string') return note;
    if (!note || typeof note !== 'object') return '';
    return String(note.text != null ? note.text : (note.content != null ? note.content : (note.note != null ? note.note : '')));
  }

  function dailyNoteContent(id) {
    return dailyNoteText(dailyReadNotes()[String(id)]);
  }

  function dailyNoteCount() {
    const notes = dailyReadNotes();
    const ids = new Set(Object.keys(notes).filter(id => String((notes[id] || {}).content || '').trim()));
    dailyReadStandaloneNotes().forEach(item => ids.add(`standalone:${item.id}`));
    return ids.size;
  }

  // ---------- 独立观看笔记（未绑定具体物料）----------
  // 只读兼容旧「足迹 → 我的观看笔记合集」遗留的本机数据：没有该键时自动为空，不会写入新存储。
  function dailyReadStandaloneNotes() {
    let parsed = null;
    try { parsed = JSON.parse(localStorage.getItem(ONER_DAILY_STANDALONE_KEY) || '{}'); } catch (e) { return []; }
    if (!parsed || typeof parsed !== 'object') return [];
    const list = Array.isArray(parsed) ? parsed : Object.keys(parsed).map(id => (Object.assign({ id }, parsed[id] || {})));
    const seen = new Set();
    return list
      .map((item, index) => {
        if (!item || typeof item !== 'object') return null;
        const content = String(item.content != null ? item.content : (item.text != null ? item.text : (item.note != null ? item.note : ''))).trim();
        if (!content) return null;
        const key = String(item.id != null ? item.id : `standalone-${index}`);
        if (seen.has(key)) return null;
        seen.add(key);
        return {
          id: key,
          content,
          title: String(item.title || '独立观看笔记').trim() || '独立观看笔记',
          episodeDate: String(item.episodeDate || item.date || '').slice(0, 10),
          category: String(item.category || '独立笔记'),
          updatedAt: Number(item.updatedAt || item.at || 0) || 0,
          createdAt: Number(item.createdAt || item.at || item.updatedAt || 0) || 0
        };
      })
      .filter(Boolean);
  }

  function dailyWriteStandaloneNotes(list) {
    let parsed = [];
    try { parsed = JSON.parse(localStorage.getItem(ONER_DAILY_STANDALONE_KEY) || '[]'); } catch (e) { parsed = []; }
    if (Array.isArray(parsed)) {
      try { localStorage.setItem(ONER_DAILY_STANDALONE_KEY, JSON.stringify(list)); } catch (e) { /* ignore */ }
      return;
    }
    const map = parsed && typeof parsed === 'object' ? Object.assign({}, parsed) : {};
    Object.keys(map).forEach(key => { delete map[key]; });
    list.forEach(item => { map[String(item.id)] = { content: item.content, title: item.title, episodeDate: item.episodeDate, updatedAt: item.updatedAt }; });
    try { localStorage.setItem(ONER_DAILY_STANDALONE_KEY, JSON.stringify(map)); } catch (e) { /* ignore */ }
  }

  // 有笔记筛选统一数据源：绑定物料的笔记 + 未绑定物料的独立笔记
  function dailyNoteItems() {
    const notes = dailyReadNotes();
    const rowMap = new Map(dailyState.rows.map(row => [String(row.id), row]));
    const items = [];
    Object.keys(notes).forEach(id => {
      const note = notes[id] || {};
      const content = String(dailyNoteText(note)).trim();
      if (!content) return;
      const row = rowMap.get(String(id));
      items.push({
        key: String(id),
        id: String(id),
        standalone: false,
        content,
        row: row || null,
        title: row ? row.title : '物料视频（信息待同步）',
        category: row ? (row.category || 'ONER小日常') : '物料',
        episodeDate: row ? (row.episodeDate || '') : '',
        updatedAt: Number(note.updatedAt || 0) || 0,
        createdAt: Number(note.createdAt || note.updatedAt || 0) || 0,
        missing: !row
      });
    });
    dailyReadStandaloneNotes().forEach(item => {
      items.push({
        key: `standalone:${item.id}`,
        id: item.id,
        standalone: true,
        content: item.content,
        row: null,
        title: item.title,
        category: item.category,
        episodeDate: item.episodeDate,
        updatedAt: item.updatedAt,
        createdAt: item.createdAt,
        missing: false
      });
    });
    return items;
  }

  function setOnerDailyNoteSort(by) {
    dailyState.noteSortBy = by === 'createdAt' ? 'createdAt' : 'updatedAt';
    renderOnerDaily();
  }

  function dailyDeleteNoteItem(key, standalone) {
    const id = String(key);
    let removed = null;
    if (standalone) {
      const all = dailyReadStandaloneNotes();
      removed = all.find(item => String(item.id) === id) || null;
      dailyWriteStandaloneNotes(all.filter(item => String(item.id) !== id));
    } else {
      const notes = dailyReadNotes();
      removed = notes[id] || null;
      delete notes[id];
      dailyWriteNotes(notes);
    }
    renderOnerDaily();
    if (!removed || typeof showToast !== 'function') return;
    showToast('已删除观看笔记', 'success', 6000, {
      label: '撤销',
      onClick: () => {
        if (standalone) {
          const cur = dailyReadStandaloneNotes();
          if (!cur.some(item => String(item.id) === id)) { cur.push(removed); dailyWriteStandaloneNotes(cur); }
        } else {
          const notes = dailyReadNotes();
          if (!notes[id]) { notes[id] = removed; dailyWriteNotes(notes); }
        }
        renderOnerDaily();
      }
    });
  }

  function dailyToggleNoteItemEditor(key) {
    dailyState.noteEditId = String(dailyState.noteEditId) === String(key) ? '' : String(key);
    renderOnerDaily();
    const safe = String(key).replace(/[^\w-]/g, '_');
    if (dailyState.noteEditId) {
      const input = document.getElementById(`daily-note-input-${safe}`);
      if (input) { try { input.focus(); } catch (e) { /* ignore */ } }
    }
  }

  function dailySaveStandaloneNoteInput(id, value) {
    const rest = dailyReadStandaloneNotes();
    const content = String(value || '');
    const found = rest.find(item => String(item.id) === String(id));
    if (found) {
      found.content = content;
      found.updatedAt = Date.now();
    } else if (content.trim()) {
      rest.push({ id: String(id), content, title: '独立观看笔记', category: '独立笔记', episodeDate: '', updatedAt: Date.now(), createdAt: Date.now() });
    }
    dailyWriteStandaloneNotes(rest.filter(item => String(item.content || '').trim()));
    const safe = String(id).replace(/[^\w-]/g, '_');
    const status = document.getElementById(`daily-note-status-${safe}`);
    if (status) status.textContent = '✓ 已自动存至本机';
    const count = document.getElementById('daily-notes-filter-count');
    if (count) count.textContent = String(dailyNoteCount());
  }

  function dailyNotesFilterSortHtml(count) {
    const by = dailyState.noteSortBy === 'createdAt' ? 'createdAt' : 'updatedAt';
    return `<div class="daily-notes-sort-bar">
      <span class="daily-notes-sort-label">📝 共 ${count} 条观看笔记</span>
      <div class="daily-notes-sort-group" role="group" aria-label="笔记排序">
        <button type="button" class="daily-notes-sort-btn${by === 'updatedAt' ? ' is-active' : ''}" aria-pressed="${by === 'updatedAt'}" onclick="setOnerDailyNoteSort('updatedAt')">⏱ 最近更新</button>
        <button type="button" class="daily-notes-sort-btn${by === 'createdAt' ? ' is-active' : ''}" aria-pressed="${by === 'createdAt'}" onclick="setOnerDailyNoteSort('createdAt')">🆕 创建时间</button>
      </div>
      <button type="button" class="daily-notes-sort-btn daily-notes-export-btn" onclick="openOnerDailyNotesTool()">📤 导出/恢复</button>
    </div>`;
  }

  // 有笔记筛选下：整条笔记正文直接展开，带编辑与删除
  function dailyNoteCardHtml(item) {
    const safe = String(item.key).replace(/[^\w-]/g, '_');
    const editing = String(dailyState.noteEditId) === String(item.key);
    const dateText = ts => {
      if (!ts) return '时间未知';
      const d = new Date(ts);
      if (Number.isNaN(d.getTime())) return '时间未知';
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    };
    const actions = item.standalone
      ? `<button type="button" class="tour-action-btn tour-action-btn--mini text-rose-600" onclick="dailyDeleteNoteItem('${dailyEsc(item.id)}', true)">🗑️ 删除笔记</button>`
      : `<button type="button" class="tour-action-btn tour-action-btn--mini" onclick="toggleOnerDailyPreview('${dailyEsc(item.id)}')">▶️ 跳转重温</button>
         <button type="button" class="tour-action-btn tour-action-btn--mini" onclick="dailyToggleNoteItemEditor('${dailyEsc(item.key)}')">✏️ 编辑</button>
         <button type="button" class="tour-action-btn tour-action-btn--mini text-rose-600" onclick="dailyDeleteNoteItem('${dailyEsc(item.key)}', false)">🗑️ 删除笔记</button>`;
    return `<article class="daily-note-card" data-note-key="${dailyEsc(item.key)}">
      <div class="daily-note-card-head">
        <span class="daily-note-card-cat">${item.standalone ? '📝' : '🎬'} ${dailyEsc(item.category)}</span>
        <span class="daily-note-card-title">${dailyEsc(item.title)}</span>
        <span class="daily-note-card-date">📅 ${dailyEsc(item.episodeDate || '日期待补')}</span>
        <span class="daily-note-card-time">${item.standalone ? '记录于' : '更新于'} ${dateText(item.updatedAt)}</span>
      </div>
      <p class="daily-note-card-body">${dailyEsc(item.content)}</p>
      ${editing ? `<div class="daily-note-editor" id="daily-note-editor-${safe}">
        <textarea id="daily-note-input-${safe}" rows="4" class="daily-note-textarea" oninput="dailySaveStandaloneNoteInput('${dailyEsc(item.id)}', this.value)">${dailyEsc(item.content)}</textarea>
        <div class="daily-note-foot">
          <span id="daily-note-status-${safe}" class="daily-note-status">✓ 已自动存至本机</span>
          <button type="button" class="tour-action-btn tour-action-btn--mini" onclick="dailyToggleNoteItemEditor('${dailyEsc(item.key)}')">完成</button>
        </div>
      </div>` : ''}
      <div class="daily-note-card-actions">${actions}</div>
      ${item.standalone ? '' : `<div class="daily-preview" id="daily-preview-${dailyEsc(item.id)}" hidden></div>`}
    </article>`;
  }

  function dailyWriteNotes(notes) {
    try { localStorage.setItem(ONER_DAILY_NOTES_KEY, JSON.stringify(notes)); return true; } catch (e) { return false; }
  }

  let mediaTagStatsPromise = null;
  let mediaTagStatsAt = 0;

  function mediaTagConfig(tagKey) {
    return ONER_MEDIA_TAGS.find(tag => tag.key === String(tagKey)) || null;
  }

  function mediaTagCount(videoId, tagKey) {
    const bucket = dailyState.tagStats[String(videoId)];
    return Number(bucket && bucket[String(tagKey)] || 0);
  }

  function mediaTagTotal(tagKey) {
    return Object.keys(dailyState.tagStats).reduce((sum, videoId) => sum + mediaTagCount(videoId, tagKey), 0);
  }

  function mediaTagHot(videoId, limit) {
    return ONER_MEDIA_TAGS
      .map((tag, index) => ({ ...tag, count: mediaTagCount(videoId, tag.key), index }))
      .filter(tag => tag.count > 0)
      .sort((a, b) => (b.count - a.count) || (a.index - b.index))
      .slice(0, Math.max(1, Number(limit) || 2));
  }

  function mediaTagUserVotes() {
    try {
      const parsed = JSON.parse(localStorage.getItem(ONER_MEDIA_TAG_VOTES_KEY) || '{}');
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch (e) { return {}; }
  }

  function mediaTagVoted(videoId, tagKey) {
    const bucket = mediaTagUserVotes()[String(videoId)];
    if (!bucket) return false;
    if (Array.isArray(bucket)) return bucket.includes(String(tagKey));
    return Boolean(bucket[String(tagKey)]);
  }

  function mediaTagSetVoted(videoId, tagKey, voted) {
    const id = String(videoId);
    const key = String(tagKey);
    const all = mediaTagUserVotes();
    const current = all[id];
    const bucket = current && typeof current === 'object' && !Array.isArray(current) ? { ...current } : {};
    if (voted) bucket[key] = true;
    else delete bucket[key];
    if (Object.keys(bucket).length) all[id] = bucket;
    else delete all[id];
    try { localStorage.setItem(ONER_MEDIA_TAG_VOTES_KEY, JSON.stringify(all)); } catch (e) { /* ignore */ }
  }

  function mediaTagVoterHash() {
    try {
      const saved = String(localStorage.getItem(ONER_MEDIA_VOTER_KEY) || '').trim();
      if (/^[a-f0-9]{32,64}$/i.test(saved)) return saved;
      let hash = '';
      if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
        const bytes = new Uint8Array(16);
        crypto.getRandomValues(bytes);
        hash = Array.from(bytes).map(byte => byte.toString(16).padStart(2, '0')).join('');
      } else {
        hash = `${Date.now().toString(16)}${Math.random().toString(16).slice(2)}`.padEnd(32, '0').slice(0, 32);
      }
      localStorage.setItem(ONER_MEDIA_VOTER_KEY, hash);
      return hash;
    } catch (e) {
      return `${Date.now().toString(16)}${Math.random().toString(16).slice(2)}`.padEnd(32, '0').slice(0, 32);
    }
  }

  async function mediaTagRpc(fnName, params) {
    if (typeof SUPABASE_URL === 'undefined' || !SUPABASE_URL) throw new Error('未配置数据库');
    const body = JSON.stringify(params || {});
    const urls = [`${SUPABASE_URL}/rest/v1/rpc/${fnName}`];
    try {
      if (location && location.origin && !/supabase\.co$/i.test(location.hostname)) {
        urls.push(`${location.origin}/sb/rest/v1/rpc/${fnName}`);
      }
    } catch (e) { /* ignore */ }
    let lastError = null;
    for (let i = 0; i < urls.length; i += 1) {
      try {
        const res = await fetch(urls[i], {
          method: 'POST',
          headers: { ...SB_HEADERS, 'Content-Type': 'application/json' },
          body
        });
        const raw = await res.text().catch(() => '');
        if (!res.ok) throw new Error(`HTTP ${res.status}${raw ? `：${raw.slice(0, 160)}` : ''}`);
        if (!raw) return null;
        try { return JSON.parse(raw); } catch (e) { return raw; }
      } catch (e) {
        lastError = e;
        // 只有网络层失败才尝试 /sb 代理；业务错误（如 SQL 报错）直接抛出
        if (e && /^HTTP /.test(String(e.message || ''))) throw e;
      }
    }
    throw lastError || new Error('看点同步失败');
  }

  async function loadMediaTagStats(force) {
    if (!force && mediaTagStatsAt && Date.now() - mediaTagStatsAt < ONER_MEDIA_TAG_STATS_TTL) return dailyState.tagStats;
    if (mediaTagStatsPromise && !force) return mediaTagStatsPromise;
    if (typeof SUPABASE_URL === 'undefined' || !SUPABASE_URL) return null;
    mediaTagStatsPromise = (async () => {
      try {
        const rows = await mediaTagRpc('get_media_tag_stats', {});
        const next = {};
        (Array.isArray(rows) ? rows : []).forEach(row => {
          const videoId = String(row && row.video_id || '');
          const tagKey = String(row && row.tag_key || '');
          const count = Number(row && row.vote_count);
          if (!videoId || !mediaTagConfig(tagKey) || !isFinite(count) || count <= 0) return;
          if (!next[videoId]) next[videoId] = {};
          next[videoId][tagKey] = count;
        });
        dailyState.tagStats = next;
        mediaTagStatsAt = Date.now();
        mediaTagStatsPromise = null;
        renderOnerDaily();
        return dailyState.tagStats;
      } catch (e) {
        mediaTagStatsPromise = null;
        return null;
      }
    })();
    return mediaTagStatsPromise;
  }

  async function toggleMediaTagVote(videoId, tagKey) {
    const id = String(videoId || '');
    const key = String(tagKey || '');
    if (!id || !mediaTagConfig(key)) return;
    const wasVoted = mediaTagVoted(id, key);
    const snapshot = { ...(dailyState.tagStats[id] || {}) };
    const bucket = { ...snapshot };
    const nextCount = Math.max(0, mediaTagCount(id, key) + (wasVoted ? -1 : 1));
    if (nextCount > 0) bucket[key] = nextCount;
    else delete bucket[key];
    if (Object.keys(bucket).length) dailyState.tagStats[id] = bucket;
    else delete dailyState.tagStats[id];
    mediaTagSetVoted(id, key, !wasVoted);
    renderOnerDaily();
    try {
      const rows = await mediaTagRpc('toggle_media_tag_vote', {
        p_video_id: id,
        p_tag_key: key,
        p_voter_hash: mediaTagVoterHash()
      });
      const fresh = {};
      (Array.isArray(rows) ? rows : []).forEach(row => {
        const tag = String(row && row.tag_key || '');
        const count = Number(row && row.vote_count);
        if (!mediaTagConfig(tag) || !isFinite(count) || count <= 0) return;
        fresh[tag] = count;
      });
      if (Object.keys(fresh).length) dailyState.tagStats[id] = fresh;
      else delete dailyState.tagStats[id];
      mediaTagStatsAt = Date.now();
      renderOnerDaily();
    } catch (e) {
      if (Object.keys(snapshot).length) dailyState.tagStats[id] = snapshot;
      else delete dailyState.tagStats[id];
      mediaTagSetVoted(id, key, wasVoted);
      renderOnerDaily();
      toastError(`标签同步失败：${e && e.message ? e.message : '未知错误'}`, 5200);
    }
  }

  function setMediaTagFilter(tagKey) {
    dailyState.page = 1;
    const key = String(tagKey || '');
    dailyState.tagFilter = dailyState.tagFilter === key ? '' : key;
    renderOnerDaily();
  }

  function toggleMediaTagFilterOpen() {
    dailyState.tagFilterOpen = !dailyState.tagFilterOpen;
    renderOnerDaily();
  }

  function openDailyRow(id) {
    const key = String(id || '');
    if (!key) return;
    dailyState.rowOpenIds = new Set([key]);
  }

  function toggleDailyRow(id) {
    const key = String(id || '');
    if (!key) return;
    const wasOpen = dailyState.rowOpenIds.has(key);
    dailyState.rowOpenIds = new Set(wasOpen ? [] : [key]);
    if (wasOpen) {
      if (dailyState.tagOpenId === key) dailyState.tagOpenId = '';
      if (dailyState.noteEditId === key) dailyState.noteEditId = '';
      if (dailyState.catEditId === key) dailyState.catEditId = '';
    }
    renderOnerDaily();
  }

  function toggleMediaTagPanel(videoId) {
    const id = String(videoId || '');
    dailyState.tagOpenId = dailyState.tagOpenId === id ? '' : id;
    if (dailyState.tagOpenId) {
      dailyState.rowOpenIds = new Set([id]);
      if (dailyState.noteEditId && dailyState.noteEditId !== id) dailyState.noteEditId = '';
    }
    renderOnerDaily();
  }

  function dailyTagFilterHtml() {
    const active = dailyState.tagFilter;
    const activeTag = ONER_MEDIA_TAGS.find(tag => tag.key === active);
    const summary = activeTag ? activeTag.label : '全部标签';
    const open = Boolean(dailyState.tagFilterOpen);
    return `<div class="dt-tag-filter${open ? ' is-open' : ''}">
      <button type="button" class="dt-tag-toggle${active ? ' is-active' : ''}" aria-expanded="${open}" onclick="toggleMediaTagFilterOpen()">
        <span>标签筛选 · ${dailyEsc(summary)}</span>
        <svg class="dt-chev" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
      </button>
      <div class="dt-tag-panel">
        ${ONER_MEDIA_TAGS.map(tag => `<button type="button" class="dt-tag-chip${active === tag.key ? ' is-active' : ''}" onclick="setMediaTagFilter('${tag.key}')">${dailyEsc(tag.label)}<span>${mediaTagTotal(tag.key)}</span></button>`).join('')}
        ${active ? `<button type="button" class="dt-tag-clear" onclick="setMediaTagFilter('')">清除</button>` : ''}
      </div>
    </div>`;
  }

  function dailyHotTagsHtml(videoId) {
    const tags = mediaTagHot(videoId, 2);
    if (!tags.length) return '';
    return `<span class="daily-hot-tags">${tags.map(tag => `<button type="button" class="dt-inline-tag" onclick="event.stopPropagation();setMediaTagFilter('${tag.key}')">${dailyEsc(tag.label)}<i>${tag.count}</i></button>`).join('')}</span>`;
  }

  function dailyTagPanelHtml(row) {
    const id = String(row.id);
    const open = dailyState.tagOpenId === id;
    return `<div class="daily-tag-panel" id="daily-tag-panel-${dailyEsc(id)}"${open ? '' : ' hidden'}>
      <span class="daily-tag-panel-tip">点亮看点标签，帮大家快速发现高光（再点取消）：</span>
      <div class="daily-tag-options">
        ${ONER_MEDIA_TAGS.map(tag => `<button type="button" class="daily-tag-chip${mediaTagVoted(id, tag.key) ? ' is-active' : ''}" onclick="toggleMediaTagVote('${dailyEsc(id)}', '${tag.key}')">${dailyEsc(tag.label)}<span class="daily-tag-chip-count">${mediaTagCount(id, tag.key)}</span></button>`).join('')}
      </div>
    </div>`;
  }

  function dailySaveNoteInput(id, value, scope) {
    const key = String(id);
    const notes = dailyReadNotes();
    const content = String(value || '');
    if (content.trim()) notes[key] = { content, updatedAt: Date.now() };
    else delete notes[key];
    const saved = dailyWriteNotes(notes);
    const suffix = scope === 'preview' ? '-preview' : '';
    const status = document.getElementById(`daily-note-status-${key}${suffix}`);
    if (status) status.textContent = saved ? '✓ 已自动存至本机' : '⚠️ 本机存储空间不足';
    const btn = document.getElementById(`daily-note-btn-${key}`);
    if (btn) {
      btn.textContent = content.trim() ? '📝 已记笔记' : '📝 笔记';
      btn.classList.toggle('is-active', Boolean(content.trim()));
    }
    const preview = document.getElementById(`daily-note-preview-${key}`);
    if (preview) {
      preview.textContent = content.trim() ? `📝 ${content.trim().slice(0, 80)}${content.trim().length > 80 ? '…' : ''}` : '';
      preview.hidden = !content.trim();
    }
    const count = document.getElementById('daily-notes-filter-count');
    if (count) count.textContent = String(dailyNoteCount());
  }

  function dailyToggleNoteEditor(id) {
    dailyState.noteEditId = String(dailyState.noteEditId) === String(id) ? '' : String(id);
    if (dailyState.noteEditId) openDailyRow(id);
    renderOnerDaily();
    if (dailyState.noteEditId) {
      const input = document.getElementById(`daily-note-input-${id}`);
      if (input) { input.focus(); input.setSelectionRange(input.value.length, input.value.length); }
    }
  }

  function dailyClearNote(id) {
    const key = String(id);
    const notes = dailyReadNotes();
    const removed = notes[key] || null;
    if (!removed) return;
    delete notes[key];
    dailyWriteNotes(notes);
    renderOnerDaily();
    if (typeof showToast !== 'function') return;
    showToast('已清空笔记内容', 'success', 6000, {
      label: '撤销',
      onClick: () => {
        const cur = dailyReadNotes();
        if (!cur[key]) { cur[key] = removed; dailyWriteNotes(cur); }
        renderOnerDaily();
      }
    });
  }

  function dailyNoteEditorHtml(row, scope) {
    const id = String(row.id);
    const suffix = scope === 'preview' ? '-preview' : '';
    const content = dailyNoteContent(id);
    return `<div class="daily-note-editor"${scope === 'preview' ? '' : (dailyState.noteEditId === id ? '' : ' hidden')} id="daily-note-editor-${id}${suffix}">
        <textarea id="daily-note-input-${id}${suffix}" rows="3" class="daily-note-textarea" placeholder="随手记高能时间点、观后感、想二刷的片段…" oninput="dailySaveNoteInput('${dailyEsc(id)}', this.value, '${scope || 'card'}')">${dailyEsc(content)}</textarea>
        <div class="daily-note-foot">
          <span id="daily-note-status-${id}${suffix}" class="daily-note-status">${content.trim() ? '✓ 已自动存至本机' : '自动保存至本机'}</span>
          <button type="button" class="tour-action-btn tour-action-btn--mini" onclick="dailyClearNote('${dailyEsc(id)}')">清空笔记</button>
        </div>
      </div>`;
  }

  function dailyCategoryEditorHtml(row) {
    const id = String(row.id);
    const open = dailyState.catEditId === id;
    const current = String(row.category || '').trim();
    const auto = String(row.autoCategory || '').trim();
    const names = [];
    const seen = new Set();
    const addName = value => {
      const text = String(value || '').trim();
      if (!text) return;
      const lower = text.toLowerCase();
      if (seen.has(lower)) return;
      seen.add(lower);
      names.push(text);
    };
    getOnerMediaCategoryOptions().forEach(item => addName(item.value));
    addName(auto);
    addName(current);
    return `<div class="daily-cat-editor" id="daily-cat-editor-${dailyEsc(id)}"${open ? '' : ' hidden'}>
      <div class="daily-cat-editor-head">
        <span class="daily-cat-editor-title">手动分类</span>
        <span class="daily-cat-editor-hint">${row.manualCategory && auto ? `当前为手动分类，自动分类是「${dailyEsc(auto)}」` : '输入或选择一个分类，保存后立即生效'}</span>
      </div>
      <div class="daily-cat-editor-row">
        <input id="daily-cat-input-${dailyEsc(id)}" class="daily-cat-input" type="text" value="${dailyEsc(current)}" list="daily-cat-suggestions-${dailyEsc(id)}" placeholder="输入或选择分类，如：采访/专访、节目/花絮" maxlength="24" autocomplete="off" onkeydown="if(event.key==='Enter'){event.preventDefault();saveDailyRowCategory('${dailyEsc(id)}');}" />
        <datalist id="daily-cat-suggestions-${dailyEsc(id)}">
          ${names.map(name => `<option value="${dailyEsc(name)}"></option>`).join('')}
        </datalist>
        <button type="button" class="daily-cat-save" onclick="saveDailyRowCategory('${dailyEsc(id)}')">保存分类</button>
      </div>
      <div class="daily-cat-editor-foot">
        ${row.manualCategory && !isCloudDailyRowId(id) ? `<button type="button" class="daily-cat-reset" onclick="resetDailyRowCategory('${dailyEsc(id)}')">恢复自动分类</button>` : ''}
        <button type="button" class="daily-cat-cancel" onclick="toggleDailyCategoryEditor('${dailyEsc(id)}')">取消</button>
      </div>
    </div>`;
  }

  function toggleDailyCategoryEditor(videoId) {
    const id = String(videoId || '');
    if (!id) return;
    dailyState.catEditId = dailyState.catEditId === id ? '' : id;
    if (dailyState.catEditId) openDailyRow(id);
    renderOnerDaily();
    if (dailyState.catEditId) {
      const editor = document.getElementById(`daily-cat-editor-${id}`);
      if (editor && typeof editor.scrollIntoView === 'function') {
        try { editor.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e) { /* ignore */ }
      }
      const input = document.getElementById(`daily-cat-input-${id}`);
      if (input) { input.focus({ preventScroll: true }); try { input.select(); } catch (e) { /* ignore */ } }
    }
  }

  async function saveDailyRowCategory(videoId, explicitValue) {
    if (typeof canEditContent === 'function' && !canEditContent()) return toastError('请先解锁管理员口令。');
    const id = String(videoId || '');
    const row = dailyRowById(id);
    if (!row) return toastError('找不到这条物料');
    const input = document.getElementById(`daily-cat-input-${id}`);
    const category = String(explicitValue != null ? explicitValue : (input ? input.value : '')).trim().slice(0, 40);
    if (!category) return toastError('请填写或选择分类');
    if (isCloudDailyRowId(id)) {
      if (category === String(row.category || '').trim()) {
        dailyState.catEditId = '';
        renderOnerDaily();
        return;
      }
      try {
        await adminApi('updateOnerDailyCategory', { ids: [id], category });
        dailyState.catEditId = '';
        await loadOnerDaily(true);
        showToast(`已改到「${category}」`);
      } catch (e) {
        toastError(`改分类失败：${e && e.message ? e.message : '未知错误'}`);
      }
      return;
    }
    const auto = String(row.autoCategory || row.category || '').trim();
    const nextValue = category === auto ? '' : category;
    if (!setLocalCategoryOverride(id, nextValue)) return toastError('本机存储不可用，分类没有保存成功');
    row.category = category === auto ? auto : category;
    row.manualCategory = category !== auto;
    dailyState.catEditId = '';
    renderOnerDaily();
    const baseMsg = category === auto ? `已恢复自动分类「${auto}」` : `已改到「${category}」`;
    const sync = await flushPendingCategoryOverrides();
    if (sync.ok) showToast(baseMsg);
    else toastError(`${baseMsg}，但云端同步失败：${sync.error}`);
  }

  async function resetDailyRowCategory(videoId) {
    if (typeof canEditContent === 'function' && !canEditContent()) return toastError('请先解锁管理员口令。');
    const id = String(videoId || '');
    const row = dailyRowById(id);
    if (!row || isCloudDailyRowId(id)) return;
    if (!setLocalCategoryOverride(id, '')) return toastError('本机存储不可用，恢复失败');
    const auto = String(row.autoCategory || row.category || '日常短视频');
    row.category = auto;
    row.manualCategory = false;
    dailyState.catEditId = '';
    renderOnerDaily();
    const sync = await flushPendingCategoryOverrides();
    if (sync.ok) showToast(`已恢复自动分类「${auto}」`);
    else toastError(`已恢复自动分类「${auto}」，但云端同步失败：${sync.error}`);
  }

  function openOnerDailyNotesTool() {
    const old = document.getElementById('daily-notes-tool');
    if (old) old.remove();
    const notes = dailyReadNotes();
    const json = JSON.stringify(notes, null, 2);
    const wrap = document.createElement('div');
    wrap.id = 'daily-notes-tool';
    wrap.className = 'fixed inset-0 z-[80] bg-slate-900/40 flex items-center justify-center p-4';
    wrap.innerHTML = `<div class="w-full max-w-lg rounded-2xl bg-white shadow-xl border border-slate-200 p-4 space-y-3">
        <div class="flex items-center justify-between">
          <div class="font-bold text-slate-800">📤 导出 / 恢复我的笔记</div>
          <button type="button" class="tour-action-btn tour-action-btn--mini" onclick="closeOnerDailyNotesTool()">✕ 关闭</button>
        </div>
        <p class="text-[11px] text-slate-500">笔记只存在当前浏览器；导出 JSON 可防清理缓存丢失，恢复时按更新时间合并。</p>
        <textarea id="daily-notes-json" rows="8" class="daily-note-textarea font-mono" placeholder="粘贴之前导出的备份文本后点恢复">${dailyEsc(json)}</textarea>
        <div class="flex items-center gap-2 flex-wrap">
          <button type="button" class="tour-action-btn tour-action-btn--mini font-semibold" onclick="exportOnerDailyNotes()">⬇️ 导出 JSON</button>
          <button type="button" class="tour-action-btn tour-action-btn--mini" onclick="importOnerDailyNotes()">⬆️ 从文本恢复</button>
          <span id="daily-notes-tool-status" class="text-[11px] text-slate-500"></span>
        </div>
      </div>`;
    wrap.addEventListener('click', event => { if (event.target === wrap) wrap.remove(); });
    document.body.appendChild(wrap);
  }

  function closeOnerDailyNotesTool() {
    const el = document.getElementById('daily-notes-tool');
    if (el) el.remove();
  }

  function exportOnerDailyNotes() {
    const notes = dailyReadNotes();
    const text = JSON.stringify(notes, null, 2);
    const date = new Date();
    const stamp = `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, '0')}${String(date.getDate()).padStart(2, '0')}`;
    const blob = new Blob([text], { type: 'application/json;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `onerland_my_notes_${stamp}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    const status = document.getElementById('daily-notes-tool-status');
    if (status) status.textContent = '✓ 已导出到下载文件夹';
  }

  function importOnerDailyNotes() {
    const area = document.getElementById('daily-notes-json');
    const status = document.getElementById('daily-notes-tool-status');
    let parsed = null;
    try { parsed = JSON.parse(String(area ? area.value : '') || '{}'); } catch (e) { parsed = null; }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      if (status) status.textContent = '⚠️ 备份内容格式不对';
      return;
    }
    const current = dailyReadNotes();
    let added = 0;
    let updated = 0;
    Object.keys(parsed).forEach(id => {
      const item = parsed[id];
      if (!item || typeof item !== 'object') return;
      const content = String(item.content || '').trim();
      if (!content) return;
      const incomingAt = Number(item.updatedAt || 0);
      const old = current[id];
      if (!old || !String(old.content || '').trim()) { current[id] = { content, updatedAt: incomingAt || Date.now() }; added += 1; }
      else if (incomingAt > Number(old.updatedAt || 0)) { current[id] = { content, updatedAt: incomingAt }; updated += 1; }
    });
    dailyWriteNotes(current);
    renderOnerDaily();
    if (status) status.textContent = `✓ 恢复完成：新增 ${added} 条，更新 ${updated} 条`;
  }

  function toggleOnerDailyNotesOnly() {
    dailyState.page = 1;
    dailyState.notesOnly = !dailyState.notesOnly;
    if (dailyState.notesOnly) dailyState.unwatchedOnly = false;
    dailyState.noteEditId = '';
    renderOnerDaily();
    if (dailyState.notesOnly) {
      const bar = document.querySelector('.daily-notes-sort-bar');
      if (bar && bar.scrollIntoView) {
        setTimeout(() => { try { bar.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) { /* ignore */ } }, 60);
      }
    }
  }

  function toggleOnerDailyUnwatchedOnly() {
    dailyState.page = 1;
    dailyState.unwatchedOnly = !dailyState.unwatchedOnly;
    if (dailyState.unwatchedOnly) dailyState.notesOnly = false;
    renderOnerDaily();
  }

  function toggleOnerDailyNoteTools() {
    dailyState.noteToolsOpen = !dailyState.noteToolsOpen;
    renderOnerDaily();
  }

  function dailyRowHeadKeydown(event, id) {
    if (!event) return;
    if (event.target && event.target.closest && event.target.closest('button,a,input')) return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      toggleDailyRow(id);
    }
  }

  function dailyThumbHtml(row) {
    const dur = dailyFormatDuration(row.duration);
    const cover = row.cover
      ? `<img src="${dailyEsc(row.cover)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.remove()" />`
      : '';
    return `<span class="dt-thumb${row.cover ? '' : ' is-missing'}" aria-hidden="true">
      <span class="dt-thumb-fallback"><span>${dailyEsc(row.source || 'B站')}</span></span>
      ${cover}
      ${dur ? `<span class="dt-duration">${dailyEsc(dur)}</span>` : ''}
    </span>`;
  }

  function dailyMaterialRowHtml(row, ctx) {
    const id = String(row.id);
    const watched = Boolean(ctx.watch[id]);
    const noteContent = String((ctx.notes[id] || {}).content || '').trim();
    const invalid = dailyState.invalid.has(id);
    const selected = dailyState.selected.has(id);
    const tagOpen = dailyState.tagOpenId === id;
    const rowOpen = dailyState.rowOpenIds.has(id);
    const fav = dailyIsFav(id);
    const categoryKey = dailyCategoryKey(row.category);
    const categoryText = mediaCategoryLabel(row.category);
    const isPhoto = row.sourceKind === 'photo';
    const photoArg = dailyEsc(row.photoId || id.replace(/^photo-/, ''));
    const videoUrl = isPhoto ? '' : (row.bvid ? dailyVideoUrl(row) : (row.sourceUrl || ''));
    const videoLabel = row.bvid ? '去 B 站看' : '看原帖';
    const catClass = categoryKey === 'daily' ? 'is-daily' : (categoryKey === 'mv' ? 'is-mv' : (categoryKey === 'cover' ? 'is-cover' : (categoryKey === 'concert' ? 'is-concert' : 'is-custom')));
    const dateText = row.episodeDate || '日期待补';
    return `<article class="dt-row${watched ? ' is-watched' : ''}${invalid ? ' is-invalid' : ''}${selected ? ' is-selected' : ''}${rowOpen ? ' is-row-open' : ''}" data-daily-id="${dailyEsc(id)}">
      ${ctx.isAdmin && dailyState.batchOpen ? `<label class="dt-check-wrap" title="选择这条物料"><input type="checkbox" class="daily-row-check" data-daily-select="${dailyEsc(id)}"${selected ? ' checked' : ''} onchange="toggleOnerDailySelection('${dailyEsc(id)}', this.checked)" aria-label="选择这条物料" /></label>` : ''}
      <div class="dt-row-head" role="button" tabindex="0" aria-expanded="${isPhoto ? 'false' : rowOpen}" aria-controls="daily-row-body-${dailyEsc(id)}" ${isPhoto ? `onclick="openResourcePhoto('${photoArg}')" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();openResourcePhoto('${photoArg}')}"` : `onclick="toggleDailyRow('${dailyEsc(id)}')" onkeydown="dailyRowHeadKeydown(event, '${dailyEsc(id)}')"`}>
        ${dailyThumbHtml(row)}
        <div class="dt-row-copy">
          <h3 class="dt-row-title">${dailyEsc(row.title)}</h3>
          <div class="dt-row-meta">
            <span class="dt-meta-date"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 11h18"/></svg>${dailyEsc(dateText)}</span>
            <span class="dt-meta-dot"></span>
            <span class="dt-meta-src">${dailyEsc(row.source || 'B站')}</span>
            ${watched && ctx.isAdmin ? `<span class="dt-meta-flag is-watched">已看</span>` : ''}
            ${noteContent ? `<span class="dt-meta-flag is-note">已记笔记</span>` : ''}
            ${ctx.isAdmin && row.manualCategory ? `<span class="dt-meta-flag is-manual">手动分类</span>` : ''}
            ${invalid ? `<span class="dt-meta-flag is-invalid">疑似失效</span>` : ''}
          </div>
          <div class="dt-row-tags">
            ${row.category !== row.source ? `<button type="button" class="dt-cat-tag ${catClass}" onclick="event.stopPropagation();setOnerDailyChannel('${dailyEsc(categoryKey)}')">${dailyEsc(categoryText)}</button>` : ''}
            ${isPhoto ? '' : dailyHotTagsHtml(id)}
          </div>
        </div>
        ${isPhoto ? `<button type="button" class="dt-row-bili" onclick="event.stopPropagation();openResourcePhoto('${photoArg}')">看 图集<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/></svg></button>` : (videoUrl ? `<a class="dt-row-bili" href="${dailyEsc(videoUrl)}" target="_blank" rel="noopener noreferrer" onclick="event.stopPropagation()">${videoLabel}<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 3h7v7M10 14 21 3M21 14v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5"/></svg></a>` : '')}
        <span class="dt-row-caret" aria-hidden="true">${isPhoto ? '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/></svg>' : '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>'}</span>
      </div>
      <div class="dt-row-body" id="daily-row-body-${dailyEsc(id)}"${rowOpen ? '' : ' hidden'}>
        ${isPhoto ? `<div class="dt-row-actions">
          <button type="button" class="dt-action dt-action--primary" onclick="openResourcePhoto('${photoArg}')">查看图集${row.picCount ? ` (${row.picCount})` : ''}</button>
          ${row.sourceUrl ? `<a class="dt-action" href="${dailyEsc(row.sourceUrl)}" target="_blank" rel="noopener noreferrer" onclick="event.stopPropagation()">看原帖</a>` : ''}
          <button type="button" class="dt-action" onclick="copyDailyLink('${dailyEsc(id)}')">复制链接</button>
          <button type="button" class="dt-action${fav ? ' is-active' : ''}" aria-pressed="${fav}" onclick="toggleDailyFav('${dailyEsc(id)}')">${fav ? '已收藏' : '收藏'}</button>
        </div>` : `<div class="dt-row-actions">
          ${watched && !ctx.isAdmin ? `<span class="dt-row-watched-flag">已看</span>` : ''}
          ${videoUrl ? `<a class="dt-action dt-action--primary" href="${dailyEsc(videoUrl)}" target="_blank" rel="noopener noreferrer" onclick="event.stopPropagation()">${videoLabel}<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 3h7v7M10 14 21 3M21 14v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5"/></svg></a>` : ''}
          <button type="button" class="dt-action" onclick="copyDailyLink('${dailyEsc(id)}')">复制链接</button>
          <button type="button" class="dt-action${fav ? ' is-active' : ''}" aria-pressed="${fav}" onclick="toggleDailyFav('${dailyEsc(id)}')">${fav ? '已收藏' : '收藏'}</button>
          <button type="button" class="dt-action${watched ? ' is-active' : ''}" onclick="dailyToggleWatched('${dailyEsc(id)}')">${watched ? '已看过' : '标记已看'}</button>
          <button type="button" class="dt-action${noteContent ? ' is-active' : ''}" onclick="dailyToggleNoteEditor('${dailyEsc(id)}')">${noteContent ? '编辑笔记' : '写笔记'}</button>
          <button type="button" class="dt-action${tagOpen ? ' is-active' : ''}" onclick="toggleMediaTagPanel('${dailyEsc(id)}')">点亮看点</button>
          ${ctx.isAdmin ? `<button type="button" class="dt-action${dailyState.catEditId === id ? ' is-active' : ''}" onclick="toggleDailyCategoryEditor('${dailyEsc(id)}')">改分类</button>` : ''}
          ${row.bvid ? `<button type="button" class="dt-action" onclick="toggleOnerDailyPreview('${dailyEsc(id)}')">小窗预览</button>` : ''}
        </div>
        ${ctx.isAdmin ? dailyCategoryEditorHtml(row) : ''}
        ${row.episodeNote ? `<p class="dt-row-note">${dailyEsc(row.episodeNote)}</p>` : ''}
        <div id="daily-note-preview-${dailyEsc(id)}" class="daily-note-preview"${noteContent ? '' : ' hidden'}>${noteContent ? `笔记：${dailyEsc(noteContent.slice(0, 120))}${noteContent.length > 120 ? '…' : ''}` : ''}</div>
        ${dailyNoteEditorHtml(row, 'card')}
        ${dailyTagPanelHtml(row)}
        <div class="daily-preview" id="daily-preview-${dailyEsc(id)}" hidden></div>`}
      </div>
    </article>`;
  }

  function renderOnerDaily() {
    const host = document.getElementById('oner-daily-root');
    if (!host) return;
    const allRows = dailyFilteredRows();
    const totalPages = Math.max(1, Math.ceil(allRows.length / DAILY_PAGE_SIZE));
    if (!Number.isFinite(dailyState.page) || dailyState.page < 1) dailyState.page = 1;
    if (dailyState.page > totalPages) dailyState.page = totalPages;
    const visibleEnd = dailyState.page * DAILY_PAGE_SIZE;
    const rows = allRows.slice(0, visibleEnd);
    const hasMore = rows.length < allRows.length;
    const years = dailyYearCounts();
    const watch = dailyReadWatch();
    const last = dailyLastWatched();
    const notes = dailyReadNotes();
    const noteCount = dailyNoteCount();
    const unwatchedCount = dailyState.rows.filter(r => !watch[String(r.id)]).length;
    const noteItems = dailyNoteItems();
    const notesOnly = Boolean(dailyState.notesOnly);
    const unwatchedOnly = Boolean(dailyState.unwatchedOnly);
    const standaloneNoteItems = noteItems.filter(item => item.standalone);
    const noteSortBy = dailyState.noteSortBy === 'createdAt' ? 'createdAt' : 'updatedAt';
    const mediaNoteItems = noteItems.filter(item => !item.standalone).sort((a, b) => {
      const av = Number(noteSortBy === 'createdAt' ? a.createdAt : a.updatedAt) || 0;
      const bv = Number(noteSortBy === 'createdAt' ? b.createdAt : b.updatedAt) || 0;
      if (av !== bv) return bv - av;
      const na = Number(a.id);
      const nb = Number(b.id);
      if (Number.isFinite(na) && Number.isFinite(nb) && na !== nb) return nb - na;
      return String(b.id).localeCompare(String(a.id));
    });
    if (notesOnly && dailyState.page !== 1) dailyState.page = 1;
    const isAdmin = typeof canEditContent === 'function' && canEditContent();
    const dailyHeaderActions = document.getElementById('daily-header-actions');
    if (dailyHeaderActions) {
      const activeDailySub = document.querySelector('#daily-subtabs [data-daily-subtab].is-active');
      const onMaterialsTab = !activeDailySub || activeDailySub.dataset.dailySubtab === 'materials';
      dailyHeaderActions.classList.toggle('hidden', !onMaterialsTab);
      dailyHeaderActions.innerHTML = `
        ${isAdmin ? `<button type="button" class="dt-head-btn daily-admin-only" onclick="loadOnerDaily(true)" title="刷新合集">刷新</button>` : ''}
        <button type="button" class="dt-head-btn dt-head-btn--primary daily-submit-entry" onclick="openMediaSubmissionModal()" title="投稿物料"><span class="dt-plus" aria-hidden="true">+</span>投稿物料</button>
      `;
    }
    const rowIdSet = new Set(dailyState.rows.map(r => String(r.id)));
    dailyState.selected.forEach(id => { if (!rowIdSet.has(String(id))) dailyState.selected.delete(id); });
    const allChannels = getOnerDailyChannels();
    const channelCount = channel => channel.key === 'all'
      ? dailyState.rows.length
      : dailyState.rows.filter(row => dailyCategoryKey(row.category) === channel.key).length;
    // 0 条分类不展示（演唱会、已迁出到媒体 / 平面的分类等）
    const visibleChannels = allChannels.filter(channel => channel.key === 'all' || channelCount(channel) > 0);
    // 手机端分类默认只占一行，折叠其余分类；当前选中分类始终保留在首行
    const collapseCats = visibleChannels.length > 4;
    const collapsedKeys = new Set(visibleChannels.slice(0, 3).map(channel => channel.key));
    if (collapseCats && dailyState.channel !== 'all' && !collapsedKeys.has(dailyState.channel)) {
      const replaceKey = Array.from(collapsedKeys).reverse().find(key => key !== 'all');
      if (replaceKey) collapsedKeys.delete(replaceKey);
      collapsedKeys.add(dailyState.channel);
    }
    // 复位失效分类（0 条分类不再展示）/年份；访客同样隐藏空年份
    {
      const currentChannel = allChannels.find(ch => ch.key === dailyState.channel);
      if (currentChannel && channelCount(currentChannel) === 0) {
        dailyState.channel = 'all';
      }
      if (!isAdmin) {
        if (dailyState.year !== 'all' && !years.some(([y, c]) => String(y) === String(dailyState.year) && c > 0)) {
          dailyState.year = 'all';
          dailyState.month = 'all';
        } else if (dailyState.month !== 'all') {
          const monthCount = dailyMonthCounts(dailyState.year).find(([m]) => String(m) === String(dailyState.month));
          if (!monthCount || Number(monthCount[1]) === 0) dailyState.month = 'all';
        }
      }
    }
    if (!dailyMemberFilterVisible()) dailyState.member = 'all';
    const showMemberFilter = dailyMemberFilterVisible();
    const memberChips = showMemberFilter
      ? DAILY_MEMBER_FILTERS.map(item => {
          const active = dailyState.member === item.value;
          return `<button type="button" class="dt-quick-chip dt-member-chip${active ? ' is-active' : ''}" aria-pressed="${active}" onclick="setOnerDailyMember('${dailyEsc(item.value)}')">${dailyEsc(item.label)}</button>`;
        }).join('')
      : '';
    const hiddenCatCount = collapseCats
      ? visibleChannels.filter(channel => !collapsedKeys.has(channel.key)).length
      : 0;
    const channelChips = visibleChannels.map(channel => {
      const count = channelCount(channel);
      const delBtn = (isAdmin && channel.custom && count === 0) ? `<span role="button" title="删除空标签" onclick="event.stopPropagation(); removeCustomOnerDailyChannel('${dailyEsc(channel.value)}')" class="dt-cat-del">×</span>` : '';
      const extraClass = collapseCats && !collapsedKeys.has(channel.key) ? ' dt-cat-extra' : '';
      return `<button type="button" class="nav-pill dt-cat-btn${extraClass}${dailyState.channel === channel.key ? ' nav-pill-active' : ''}" onclick="setOnerDailyChannel('${dailyEsc(channel.key)}')"><span class="dt-cat-label">${dailyEsc(channel.label)}</span><span class="dt-cat-count">${count}</span>${delBtn}</button>`;
    }).join('') + (collapseCats ? `<button type="button" class="nav-pill dt-cat-btn dt-cat-toggle" aria-expanded="${dailyState.catExpanded}" onclick="toggleOnerDailyCatExpand()"><span class="dt-cat-label">${dailyState.catExpanded ? '收起' : '更多'}</span><span class="dt-cat-count">${dailyState.catExpanded ? '▴' : '+' + hiddenCatCount}</span></button>` : '');
    const lastRow = last && dailyState.rows.find(r => String(r.id) === String(last.id));
    const yearOptions = [`<option value="all"${dailyState.year === 'all' ? ' selected' : ''}>全部年份 (${dailyState.rows.length})</option>`]
      .concat(years.filter(([year, count]) => isAdmin || count > 0)
        .map(([year, count]) => `<option value="${year}"${String(dailyState.year) === String(year) ? ' selected' : ''}>${year} (${count})</option>`))
      .join('');
    const months = dailyState.year === 'all' ? [] : dailyMonthCounts(dailyState.year);
    const monthTotal = months.reduce((sum, item) => sum + item[1], 0);
    const selectChevronSvg = `<svg class="dt-select-chevron" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>`;
    const monthOptions = dailyState.year === 'all' ? '' : `<span class="dt-select-wrap"><select class="dt-select" id="daily-month-select" aria-label="按月份筛选" onchange="setOnerDailyMonth(this.value)">
      <option value="all"${dailyState.month === 'all' ? ' selected' : ''}>全部月份 (${monthTotal})</option>
      ${months.filter(([month, count]) => isAdmin || count > 0).map(([month, count]) => `<option value="${month}"${String(dailyState.month) === String(month) ? ' selected' : ''}>${Number(month)}月 (${count})</option>`).join('')}
    </select>${selectChevronSvg}</span>`;
    const activeFilterCount = [
      dailyState.channel !== 'all',
      showMemberFilter && dailyState.member !== 'all',
      dailyState.year !== 'all',
      dailyState.month !== 'all',
      Boolean(dailyState.tagFilter),
      Boolean(dailyState.query.trim()),
      notesOnly,
      unwatchedOnly
    ].filter(Boolean).length;
    const catCols = Math.max(1, visibleChannels.length);
    const currentChannelObj = allChannels.find(ch => ch.key === dailyState.channel);
    const currentChannelLabel = currentChannelObj ? currentChannelObj.label : '全部';

    host.innerHTML = `
      <div class="dt-filter-card">
        <div class="dt-cat-seg nav-segment${dailyState.catExpanded ? ' is-expanded' : ''}" style="--dt-cat-cols:${catCols}" role="tablist" aria-label="物料分类">
          ${channelChips}
        </div>
        <div class="dt-controls">
          <div class="dt-search-wrap">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
            <input id="oner-daily-search" type="search" value="${dailyEsc(dailyState.query)}" placeholder="搜索标题 / 标签 / 日期" enterkeyhint="search" oninput="handleOnerDailySearchInput(event, this)" onkeydown="handleOnerDailySearchKeydown(event, this)" onblur="handleOnerDailySearchBlur(this)" oncompositionstart="handleOnerDailySearchCompositionStart()" oncompositionend="handleOnerDailySearchCompositionEnd(event, this)" class="daily-search dt-search" aria-label="搜索物料" />
          </div>
          <button type="button" class="dt-select-btn" onclick="toggleOnerDailySort()" title="切换排序">${dailyState.sort === 'desc' ? '最新在前' : '最早在前'}<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></button>
        </div>
        <div class="dt-subcontrols">
          <div class="dt-subcontrols-main">
            <div class="dt-selects">
              <span class="dt-select-wrap">
                <select class="dt-select" id="daily-year-select" aria-label="按年份筛选" onchange="setOnerDailyYear(this.value)">${yearOptions}</select>
                ${selectChevronSvg}
              </span>
              ${monthOptions}
            </div>
            <button type="button" class="dt-quick-chip${dailyState.notesOnly ? ' is-active' : ''}" aria-pressed="${dailyState.notesOnly}" onclick="toggleOnerDailyNotesOnly()">有笔记 <span>${noteCount}</span></button>
            <button type="button" class="dt-quick-chip${unwatchedOnly ? ' is-active' : ''}" aria-pressed="${unwatchedOnly}" onclick="toggleOnerDailyUnwatchedOnly()">未看 <span>${unwatchedCount}</span></button>
          </div>
          ${dailyTagFilterHtml()}
          ${activeFilterCount ? `<button type="button" class="dt-clear-all" onclick="resetOnerDailyFilters()">清空筛选 ${activeFilterCount}</button>` : ''}
        </div>
        ${showMemberFilter ? `<div class="dt-member-filter" role="group" aria-label="按成员筛选">
          <span class="dt-member-label">成员</span>
          ${memberChips}
        </div>` : ''}
        ${isAdmin ? `<div class="dt-batch-wrap${dailyState.batchOpen ? ' is-open' : ''}">
          <button type="button" class="dt-batch-toggle" aria-expanded="${dailyState.batchOpen}" onclick="toggleOnerDailyBatchBar()">
            <span>批量管理</span>
            <span class="dt-batch-toggle-meta">${dailyState.selected.size ? `已选 ${dailyState.selected.size} 条` : '管理员'}</span>
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
          </button>
          ${dailyState.batchOpen ? `<div class="dt-batch-bar">
            <button type="button" id="daily-select-all" class="dt-batch-btn" onclick="selectAllOnerDailyRows()">全选当前列表</button>
            <button type="button" class="dt-batch-btn" onclick="clearOnerDailySelection()">取消全选</button>
            <span id="daily-selected-count" class="dt-batch-count">已选 ${dailyState.selected.size} 条</span>
            <select id="daily-batch-category" class="dt-select" onchange="setOnerDailyBatchCategory(this.value)">
              ${getOnerMediaCategoryOptions().map(channel => `<option value="${dailyEsc(channel.value)}"${dailyState.batchCategory === channel.value ? ' selected' : ''}>${dailyEsc(channel.label)}</option>`).join('')}
            </select>
            <button type="button" class="dt-batch-btn" onclick="addCustomOnerDailyChannel()">新增分类</button>
            <button type="button" class="dt-batch-btn" onclick="moveSelectedOnerDailyCategory()">批量移动到分类</button>
            <button type="button" class="dt-batch-btn is-danger" onclick="deleteSelectedOnerDailyRows()">批量删除选中</button>
          </div>` : ''}
        </div>` : ''}
      </div>
      ${lastRow ? `<button type="button" class="dt-resume" onclick="resumeOnerDaily('${dailyEsc(lastRow.id)}')"><span class="dt-resume-label">上次看到</span><span class="dt-resume-text">${dailyEsc(lastRow.episodeDate || '日期待补')} · ${dailyEsc(lastRow.title)}</span><span class="dt-resume-go">继续</span></button>` : ''}
      ${dailyState.invalid.size ? `<p class="dt-invalid-tip">有 ${dailyState.invalid.size} 条视频疑似失效，已在列表中标记。</p>` : ''}
      ${notesOnly ? `<div class="dt-list-head"><div class="dt-list-count">观看笔记 · ${noteItems.length} 条</div>${dailyNotesFilterSortHtml(noteItems.length)}</div>
        <div class="daily-list is-notes-view dt-notes-view">
          ${noteItems.length
            ? `${standaloneNoteItems.length ? `<div class="daily-note-group-title">独立观看笔记</div>${standaloneNoteItems.map(dailyNoteCardHtml).join('')}` : ''}
               ${mediaNoteItems.length ? `<div class="daily-note-group-title">物料观看笔记</div>${mediaNoteItems.map(dailyNoteCardHtml).join('')}` : ''}`
            : (dailyState.loading && !dailyState.rows.length ? '' : `<div class="daily-notes-empty"><p>还没有本地观看笔记。展开物料条目，边看边记下高能时间点吧。</p><button type="button" class="tour-action-btn tour-action-btn--mini" onclick="toggleOnerDailyNotesOnly()">返回全部物料</button></div>`)}
        </div>` : `<div class="dt-list-head">
          <div class="dt-list-count">${dailyEsc(currentChannelLabel)} · <strong>${allRows.length}</strong> 条</div>
          <div class="dt-list-shown">${allRows.length ? `已显示 ${rows.length} 条` : ''}</div>
        </div>
        <div class="dt-list" role="list">
          ${dailyState.loading && !dailyState.rows.length ? '<div class="dt-loading">正在加载物料…</div>' : ''}
          ${!dailyState.loading && !rows.length ? dailyListEmptyHtml() : ''}
          ${rows.map(row => dailyMaterialRowHtml(row, { watch, notes, isAdmin })).join('')}
        </div>
        ${hasMore ? `<div class="dt-load-more" id="daily-load-sentinel"><button type="button" class="dt-load-btn" onclick="loadMoreOnerDaily()">加载更多</button><span>已显示 ${rows.length} / ${allRows.length}</span></div>`
          : (rows.length ? `<div class="dt-load-end">已显示全部 ${allRows.length} 条</div>` : '')}`}
    `;
    setupDailyYearRowCollapse();
    setupDailyInfiniteScroll();
    try { if (typeof window.refreshSegmentedThumbs === 'function') window.refreshSegmentedThumbs(); } catch (e) { /* ignore */ }
  }

  function loadMoreOnerDaily() {
    const allRows = dailyFilteredRows();
    const totalPages = Math.max(1, Math.ceil(allRows.length / DAILY_PAGE_SIZE));
    if (dailyState.page >= totalPages) return;
    dailyState.page += 1;
    renderOnerDaily();
  }

  let __dailyLoadMoreObserver = null;
  function setupDailyInfiniteScroll() {
    if (__dailyLoadMoreObserver) { try { __dailyLoadMoreObserver.disconnect(); } catch (e) { /* ignore */ } __dailyLoadMoreObserver = null; }
    if (typeof IntersectionObserver !== 'function') return;
    const sentinel = document.getElementById('daily-load-sentinel');
    if (!sentinel) return;
    __dailyLoadMoreObserver = new IntersectionObserver(entries => {
      if (!entries || !entries.some(entry => entry.isIntersecting)) return;
      if (dailyState.loading) return;
      const allRows = dailyFilteredRows();
      if (dailyState.page * DAILY_PAGE_SIZE < allRows.length) loadMoreOnerDaily();
    }, { rootMargin: '280px 0px' });
    __dailyLoadMoreObserver.observe(sentinel);
  }

  // 手机端年份筛选条：默认单行，超出部分折叠，可一键展开 / 收起（电脑端始终平铺）
  let dailyYearExpanded = false;

  function isDailyYearCollapseViewport() {
    try {
      return window.matchMedia('(max-width: 639.98px)').matches;
    } catch (e) {
      return window.innerWidth < 640;
    }
  }

  function setupDailyYearRowCollapse() {
    const row = document.getElementById('daily-year-row');
    const toggle = document.getElementById('daily-year-toggle');
    if (!row || !toggle) return;
    if (!isDailyYearCollapseViewport()) {
      row.classList.remove('is-collapsed');
      toggle.classList.add('hidden');
      return;
    }
    const chips = row.querySelectorAll('.daily-year-chip');
    if (!chips.length) { toggle.classList.add('hidden'); return; }
    const firstTop = chips[0].offsetTop;
    // 当前选中年份不在首行时自动展开，避免选中项被折叠遮住
    const active = row.querySelector('.daily-year-chip.is-active');
    if (active && active.offsetTop - firstTop > 6) dailyYearExpanded = true;
    row.classList.add('is-collapsed');
    const singleRow = chips[0].offsetHeight + 8;
    const needToggle = row.scrollHeight > singleRow;
    row.classList.toggle('is-collapsed', !dailyYearExpanded);
    toggle.classList.toggle('hidden', !needToggle);
    toggle.textContent = dailyYearExpanded ? '收起年份 ▴' : '展开年份 ▾';
    if (dailyYearExpanded && active) {
      try { active.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (e) { /* ignore */ }
    }
  }

  function toggleDailyYearExpand() {
    dailyYearExpanded = !dailyYearExpanded;
    const row = document.getElementById('daily-year-row');
    const toggle = document.getElementById('daily-year-toggle');
    if (row) row.classList.toggle('is-collapsed', !dailyYearExpanded);
    if (toggle) toggle.textContent = dailyYearExpanded ? '收起年份 ▴' : '展开年份 ▾';
  }


  function dailyPagerHtml(page, total, count) {
    if (total <= 1) return '';
    const from = (page - 1) * DAILY_PAGE_SIZE + 1;
    const to = Math.min(count, page * DAILY_PAGE_SIZE);
    return `<div class="daily-pager">
      <div class="daily-pager-inner">
        <button type="button" class="daily-pager-btn" ${page <= 1 ? 'disabled' : ''} onclick="gotoOnerDailyPage(${page - 1})">上一页</button>
        <span class="daily-pager-info">${page} / ${total}</span>
        <button type="button" class="daily-pager-btn" ${page >= total ? 'disabled' : ''} onclick="gotoOnerDailyPage(${page + 1})">下一页</button>
      </div>
      <div class="daily-pager-hint">第 ${from}-${to} 条 / 共 ${count} 条</div>
    </div>`;
  }

  function gotoOnerDailyPage(page) {
    const next = Math.max(1, Math.floor(Number(page) || 1));
    if (next === dailyState.page) return;
    dailyState.page = next;
    renderOnerDaily();
    const anchor = document.getElementById('oner-daily-root');
    if (anchor && typeof anchor.scrollIntoView === 'function') {
      try { anchor.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) { /* ignore */ }
    }
  }

  function setOnerDailyChannel(key) {
    dailyState.page = 1;
    // 自定义分类的 key 是 custom:<名称>，必须按当前完整分类列表校验，不能只认内置项
    const validKey = getOnerDailyChannels().some(channel => channel.key === key);
    dailyState.channel = validKey ? key : 'all';
    if (!dailyMemberFilterVisible(dailyState.channel)) dailyState.member = 'all';
    dailyState.month = 'all';
    renderOnerDaily();
  }

  function setOnerDailyMember(member) {
    const next = String(member || 'all');
    dailyState.page = 1;
    dailyState.member = DAILY_MEMBER_FILTERS.some(item => item.value === next) ? next : 'all';
    renderOnerDaily();
  }

  function toggleOnerDailyCatExpand() {
    dailyState.catExpanded = !dailyState.catExpanded;
    renderOnerDaily();
  }

  function setOnerDailyYear(year) {
    dailyState.page = 1;
    dailyState.year = String(year || 'all');
    dailyState.month = 'all';
    renderOnerDaily();
  }

  function setOnerDailyMonth(month) {
    if (dailyState.year === 'all') return;
    dailyState.page = 1;
    dailyState.month = String(month || 'all');
    renderOnerDaily();
  }

  // 一键清空搜索词与全部筛选（频道/年份/月份/标签/未看/有笔记），恢复完整列表
  function resetOnerDailyFilters() {
    dailyState.page = 1;
    dailyState.query = '';
    dailyState.channel = 'all';
    dailyState.member = 'all';
    dailyState.catExpanded = false;
    dailyState.year = 'all';
    dailyState.month = 'all';
    dailyState.tagFilter = '';
    dailyState.notesOnly = false;
    dailyState.unwatchedOnly = false;
    renderOnerDaily();
  }

  // 搜索：输入过程中绝不重绘（重绘会销毁输入框，手机端键盘会被收起、后续按键全部丢失）
  let __dailySearchTimer = 0;

  function applyOnerDailySearchValue(value) {
    const val = String(value || '');
    if (val === dailyState.query) return;
    setOnerDailyQuery(val);
  }

  function handleOnerDailySearchInput(e, input) {
    if (dailyState.searchComposing || (e && e.isComposing)) return;
    const val = input ? input.value : '';
    if (__dailySearchTimer) clearTimeout(__dailySearchTimer);
    // 只有已经离开输入框（比如点了别处）才允许延迟生效，避免边打字边重绘
    __dailySearchTimer = setTimeout(() => {
      __dailySearchTimer = 0;
      if (document.activeElement === input) return;
      applyOnerDailySearchValue(val);
    }, 400);
  }

  function handleOnerDailySearchKeydown(e, input) {
    if (!e || (e.key !== 'Enter' && e.keyCode !== 13)) return;
    e.preventDefault();
    e.stopPropagation();
    if (__dailySearchTimer) { clearTimeout(__dailySearchTimer); __dailySearchTimer = 0; }
    const val = input ? input.value : '';
    // 先收起键盘再重绘，否则 iOS 上输入框被替换后键盘会直接消失
    if (input && typeof input.blur === 'function') input.blur();
    applyOnerDailySearchValue(val);
  }

  function handleOnerDailySearchBlur(input) {
    if (__dailySearchTimer) { clearTimeout(__dailySearchTimer); __dailySearchTimer = 0; }
    applyOnerDailySearchValue(input ? input.value : '');
  }

  function handleOnerDailySearchCompositionStart() {
    dailyState.searchComposing = true;
  }

  function handleOnerDailySearchCompositionEnd(e, input) {
    dailyState.searchComposing = false;
    // 中文输入法选词结束后不立刻重绘，等回车或失焦再检索
    if (input && document.activeElement !== input) applyOnerDailySearchValue(input.value);
  }

  function setOnerDailyQuery(q) {
    dailyState.page = 1;
    dailyState.query = String(q || '');
    const active = document.activeElement;
    const pos = active && active.id === 'oner-daily-search' ? active.selectionStart : null;
    renderOnerDaily();
    if (pos != null) {
      const input = document.getElementById('oner-daily-search');
      if (input) { input.focus(); try { input.setSelectionRange(pos, pos); } catch (e) { /* ignore */ } }
    }
  }

  function toggleOnerDailySort() {
    dailyState.page = 1;
    dailyState.sort = dailyState.sort === 'desc' ? 'asc' : 'desc';
    renderOnerDaily();
  }

  function dailyUpdateSelectionUI() {
    const count = dailyState.selected.size;
    const countEl = document.getElementById('daily-selected-count');
    if (countEl) countEl.textContent = `已选 ${count} 条`;
    document.querySelectorAll('[data-daily-id]').forEach(article => {
      article.classList.toggle('is-selected', dailyState.selected.has(String(article.getAttribute('data-daily-id'))));
    });
    const visible = dailyFilteredRows();
    const allSelected = visible.length > 0 && visible.every(row => dailyState.selected.has(String(row.id)));
    const allBtn = document.getElementById('daily-select-all');
    if (allBtn) allBtn.classList.toggle('is-active', allSelected);
  }

  function toggleOnerDailySelection(id, checked) {
    const key = String(id);
    if (checked) dailyState.selected.add(key);
    else dailyState.selected.delete(key);
    dailyUpdateSelectionUI();
  }

  function toggleOnerDailyBatchBar() {
    dailyState.batchOpen = !dailyState.batchOpen;
    renderOnerDaily();
  }

  function selectAllOnerDailyRows() {
    dailyState.selected = new Set(dailyFilteredRows()
      .slice((dailyState.page - 1) * DAILY_PAGE_SIZE, dailyState.page * DAILY_PAGE_SIZE)
      .map(row => String(row.id)));
    renderOnerDaily();
  }

  function clearOnerDailySelection() {
    dailyState.selected.clear();
    renderOnerDaily();
  }

  function setOnerDailyBatchCategory(value) {
    const next = String(value || '').trim();
    if (getOnerMediaCategoryOptions().some(item => item.value === next)) dailyState.batchCategory = next;
  }

  function mediaCategoryLabel(value) {
    const matched = getOnerMediaCategoryOptions().find(item => item.value === String(value || '').trim());
    return matched ? matched.label : String(value || '').trim();
  }

  async function moveSelectedOnerDailyCategory() {
    if (typeof canEditContent === 'function' && !canEditContent()) return toastError('请先解锁管理员口令。');
    const ids = Array.from(dailyState.selected);
    if (!ids.length) return toastError('请先勾选要移动的物料');
    const select = document.getElementById('daily-batch-category');
    const category = String(select ? select.value : dailyState.batchCategory).trim();
    if (!category || !getOnerMediaCategoryOptions().some(item => item.value === category)) return toastError('请选择有效的目标分类');
    dailyState.batchCategory = category;
    const categoryLabel = mediaCategoryLabel(category);
    if (!await confirmModal(`确认把选中的 ${ids.length} 条物料移动到「${categoryLabel}」？`, { okText: "移动", danger: false })) return;
    dailySetImportStatus(`正在移动 ${ids.length} 条到「${categoryLabel}」…`);
    try {
      const cloudIds = ids.filter(id => isCloudDailyRowId(id));
      const staticIds = ids.filter(id => !isCloudDailyRowId(id));
      if (cloudIds.length) {
        await adminApi('updateOnerDailyCategory', { ids: cloudIds, category });
      }
      if (staticIds.length) {
        staticIds.forEach(id => {
          const row = dailyRowById(id);
          if (!row) return;
          const auto = String(row.autoCategory || row.category || '').trim();
          const nextValue = category === auto ? '' : category;
          if (!setLocalCategoryOverride(id, nextValue)) throw new Error('本机存储不可用');
          row.category = category === auto ? auto : category;
          row.manualCategory = category !== auto;
        });
      }
      dailyState.selected.clear();
      dailyState.catEditId = '';
      if (cloudIds.length) await loadOnerDaily(true);
      else renderOnerDaily();
      let sync = { ok: true };
      if (staticIds.length) sync = await flushPendingCategoryOverrides();
      const msg = `已将 ${ids.length} 条物料移动到「${categoryLabel}」`;
      if (!sync.ok) {
        dailySetImportStatus(`${msg}（仅本机，云端同步失败）`, 'error');
        toastError(`${msg}，但云端同步失败：${sync.error}`);
        return;
      }
      dailySetImportStatus(msg, 'ok');
      showToast(msg);
    } catch (e) {
      const errMsg = `批量移动失败：${e && e.message ? e.message : '未知错误'}`;
      dailySetImportStatus(errMsg, 'error');
      toastError(errMsg);
    }
  }

  async function deleteSelectedOnerDailyRows() {
    if (typeof canEditContent === 'function' && !canEditContent()) return toastError('请先解锁管理员口令。');
    const ids = Array.from(dailyState.selected);
    if (!ids.length) return toastError('请先勾选要删除的物料');
    if (!await confirmModal(`确认删除选中的 ${ids.length} 条物料？删除后不可恢复。`, { okText: "删除", danger: true })) return;
    dailySetImportStatus(`正在删除 ${ids.length} 条…`);
    try {
      await adminApi('deleteOnerDailyBatch', { ids });
      dailyState.selected.clear();
      await loadOnerDaily(true);
      const msg = `已删除 ${ids.length} 条物料`;
      dailySetImportStatus(msg, 'ok');
      showToast(msg);
    } catch (e) {
      const errMsg = `批量删除失败：${e && e.message ? e.message : '未知错误'}`;
      dailySetImportStatus(errMsg, 'error');
      toastError(errMsg);
    }
  }

  function addCustomOnerDailyChannel() {
    if (typeof canEditContent === 'function' && !canEditContent()) return toastError('请先解锁管理员口令。');
    const raw = prompt('请输入新的物料分类标签名称（如：团综 / 花絮 / 舞台Vlog）：');
    if (raw === null) return;
    const name = String(raw || '').trim().slice(0, 24);
    if (!name) return;
    const existing = getOnerMediaCategoryOptions().find(c => c.value.toLowerCase() === name.toLowerCase());
    if (existing) {
      dailyState.batchCategory = existing.value;
      renderOnerDaily();
      return;
    }
    const list = readCustomDailyChannels();
    list.push(name);
    writeCustomDailyChannels(list);
    dailyState.batchCategory = name;
    renderOnerDaily();
    showToast(`✅ 已添加分类「${name}」，勾选物料后可批量移入`);
  }

  function removeCustomOnerDailyChannel(name) {
    const list = readCustomDailyChannels().filter(x => x !== name);
    writeCustomDailyChannels(list);
    if (dailyState.channel === `custom:${name}`) dailyState.channel = 'all';
    if (dailyState.batchCategory === name) dailyState.batchCategory = 'ONER小日常';
    renderOnerDaily();
  }


  function dailyRowById(id) {
    return dailyState.rows.find(r => String(r.id) === String(id));
  }

  function openOnerDailyApp(id) {
    const row = dailyRowById(id);
    if (!row || !row.bvid) return;
    const fallback = dailyVideoUrl(row);
    const deep = `bilibili://video/${row.bvid}`;
    let leaveTimer = null;
    const onHide = () => {
      if (leaveTimer) clearTimeout(leaveTimer);
      document.removeEventListener('visibilitychange', onHide);
    };
    document.addEventListener('visibilitychange', onHide);
    try { window.location.href = deep; } catch (e) { /* ignore */ }
    leaveTimer = setTimeout(() => {
      if (document.hidden) return;
      window.open(fallback, '_blank', 'noopener');
    }, 1500);
    renderOnerDaily();
  }

  function dailyNextRow(id) {
    const rows = dailyFilteredRows();
    const idx = rows.findIndex(r => String(r.id) === String(id));
    return idx >= 0 && idx < rows.length - 1 ? rows[idx + 1] : null;
  }

  function dailyPreviewHtml(row) {
    return `<div class="daily-preview-head">
        <span>正在播放：${dailyEsc(row.title)}</span>
        <button type="button" class="tour-action-btn tour-action-btn--mini" onclick="toggleOnerDailyPreview('${dailyEsc(row.id)}')">✕ 收起</button>
      </div>
      <iframe src="${dailyEmbedUrl(row)}" width="100%" height="220" frameborder="no" scrolling="no" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen loading="lazy" title="${dailyEsc(row.title)}"></iframe>
      <div class="daily-preview-foot">
        <button type="button" class="tour-action-btn tour-action-btn--mini" onclick="playNextOnerDaily('${dailyEsc(row.id)}')">⏭️ 播放下一期</button>
        <button type="button" class="tour-action-btn tour-action-btn--mini${dailyReadWatch()[String(row.id)] ? ' is-active' : ''}" onclick="dailyToggleWatched('${dailyEsc(row.id)}')">${dailyReadWatch()[String(row.id)] ? '↩️ 取消已看' : '✅ 标为已看'}</button>
        <span class="text-[11px] text-slate-500">📝 边看边记</span>
      </div>
      ${dailyNoteEditorHtml(row, 'preview')}`;
  }

  function toggleOnerDailyPreview(id) {
    const row = dailyRowById(id);
    const box = document.getElementById(`daily-preview-${id}`);
    if (!row || !row.bvid || !box) return;
    if (dailyState.previewId === String(id) && !box.hidden) {
      box.hidden = true;
      box.innerHTML = '';
      dailyState.previewId = '';
      return;
    }
    document.querySelectorAll('.daily-preview').forEach(el => { el.hidden = true; el.innerHTML = ''; });
    dailyState.previewId = String(id);
    openDailyRow(id);
    renderOnerDaily();
    const newBox = document.getElementById(`daily-preview-${id}`);
    if (newBox) {
      newBox.hidden = false;
      newBox.innerHTML = dailyPreviewHtml(row);
      newBox.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }

  function playNextOnerDaily(id) {
    const next = dailyNextRow(id);
    if (!next) {
      if (typeof showToast === 'function') showToast('已经是当前筛选下的最后一期了');
      return;
    }
    toggleOnerDailyPreview(next.id);
  }

  function resumeOnerDaily(id) {
    const row = dailyRowById(id);
    if (!row) return;
    dailyState.year = 'all';
    dailyState.query = '';
    renderOnerDaily();
    toggleOnerDailyPreview(row.id);
  }

  // ================= 管理台：B 站合集导入 / 去重检测 =================
  function dailyParseBvid(text) {
    return String(text || '').match(/BV[0-9A-Za-z]{10}/)?.[0] || '';
  }

  function dailyExtractDate(text, fallbackTs) {
    const m = String(text || '').match(/(20\d{2})[-\/.年](\d{1,2})[-\/.月](\d{1,2})/);
    if (m) return `${m[1]}-${String(m[2]).padStart(2, '0')}-${String(m[3]).padStart(2, '0')}`;
    if (fallbackTs) {
      const d = new Date(Number(fallbackTs) * 1000);
      if (!Number.isNaN(d.getTime())) return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    }
    return '';
  }

  function dailyParsePastedText(text) {
    const rawText = String(text || '');
    const rows = rawText
      .split(/\r?\n/)
      .map(line => {
        const raw = line.trim();
        if (!raw) return null;
        const parts = raw.split('|').map(part => part.trim());
        let title = parts[0] || '';
        let url = '';
        let dateRaw = '';
        parts.slice(1).forEach(part => {
          if (!url && /https?:\/\/|BV[0-9A-Za-z]{10}/i.test(part)) url = part;
          else if (!dateRaw && /^20\d{2}[-/.年]\d{1,2}[-/.月]\d{1,2}/.test(part)) dateRaw = part;
        });
        if (!url) url = (raw.match(/https?:\/\/\S+|BV[0-9A-Za-z]{10}/i) || [])[0] || '';
        const bvid = dailyParseBvid(url) || dailyParseBvid(raw);
        title = dailyCleanTitle(String(title || '')
          .replace(/^【([^】]+)】.*$/s, '$1')
          .replace(/[-_—\s]*哔哩哔哩.*$/i, '')
          .trim());
        // 只有短链（b23.tv / bili2233.cn）时先保留，稍后统一解析出 BV
        if (!bvid && !/^https?:\/\//i.test(url)) return null;
        if (!title || /^https?:/i.test(title) || /^BV[0-9A-Za-z]{10}$/i.test(title)) title = bvid ? `小日常 ${bvid}` : '';
        let page = 1;
        let start = 0;
        try {
          const parsed = new URL((url.match(/https?:\/\/\S+/) || [])[0] || url);
          page = Math.max(1, Number(parsed.searchParams.get('p') || 1) || 1);
          const t = String(parsed.searchParams.get('t') || '');
          start = /^\d+$/.test(t) ? Number(t) : (t.split(':').reduce((acc, n) => acc * 60 + Number(n || 0), 0) || 0);
        } catch (e) { /* ignore */ }
        return { title, bvid, url: bvid ? '' : (url.match(/https?:\/\/\S+/) || [])[0] || url, page_num: page, start_sec: start, episode_date: dailyExtractDate(dateRaw || raw), episode_note: (title.match(/第?\s*(\d+)\s*期/) || [])[0] || '' };
      })
      .filter(Boolean);
    if (rows.length) return rows;

    // 降级：从整段收藏夹/网页复制文本里抓取所有 BV 号与相邻标题、日期
    const lines = rawText.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
    const seen = new Set();
    const loose = [];
    lines.forEach((line, index) => {
      const matches = line.match(/BV[0-9A-Za-z]{10}/g) || [];
      matches.forEach(bvid => {
        if (seen.has(bvid)) return;
        seen.add(bvid);
        let title = line
          .replace(/https?:\/\/\S+/g, ' ')
          .replace(/BV[0-9A-Za-z]{10}/g, ' ')
          .replace(/[|｜【】\[\]]/g, ' ')
          .replace(/\s+/g, ' ')
          .trim();
        let date = dailyExtractDate(line);
        if (!date || title.length < 2) {
          for (let offset = 1; offset <= 3; offset += 1) {
            const prev = lines[index - offset] || '';
            const next = lines[index + offset] || '';
            if (!date) date = dailyExtractDate(prev) || dailyExtractDate(next);
            if (title.length < 2) {
              const candidate = [prev, next].find(text => text && !/BV[0-9A-Za-z]{10}/.test(text) && !/^https?:/i.test(text));
              if (candidate) title = candidate.replace(/[|｜【】\[\]]/g, ' ').trim();
            }
          }
        }
        loose.push({
          title: title.slice(0, 200) || `小日常 ${bvid}`,
          bvid,
          page_num: 1,
          start_sec: 0,
          episode_date: date || '',
          episode_note: (title.match(/第?\s*(\d+)\s*期/) || [])[0] || ''
        });
      });
    });
    return loose;
  }

  function dailySetImportStatus(text, tone) {
    const el = document.getElementById('daily-import-status');
    if (!el) return;
    el.textContent = String(text || '');
    el.className = `text-[11px] ${tone === 'error' ? 'text-rose-600' : tone === 'ok' ? 'text-emerald-600' : 'text-slate-500'}`;
  }

  // ---------- B 站分享文案解析（手机端快速添加用） ----------
  function dailyParseShareText(text) {
    const src = String(text || '').replace(/\u00a0/g, ' ');
    const urlMatch = src.match(/https?:\/\/[^\s）)】」]+/i);
    const url = urlMatch ? urlMatch[0].replace(/[，。；、,;]+$/, '') : '';
    const bvid = dailyParseBvid(src);
    let title = '';
    const bracket = src.match(/【([^】]{2,200})】/);
    if (bracket) title = bracket[1];
    else {
      title = src
        .replace(/https?:\/\/[^\s）)】」]+/gi, ' ')
        .replace(/BV[0-9A-Za-z]{10}/g, ' ')
        .replace(/^[\s\-—|｜:：]+|[\s\-—|｜:：]+$/g, '');
    }
    title = String(title || '')
      .replace(/[-_—\s]*哔哩哔哩.*$/i, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 200);
    return { title, url, bvid, date: dailyExtractDate(src, '') };
  }

  async function dailyResolveBiliLink(rawUrl) {
    const res = await fetch(`/api/bili-proxy?url=${encodeURIComponent(rawUrl)}`, { cache: 'no-store' });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data || Number(data.code) !== 0 || !data.data || !data.data.bvid) {
      throw new Error((data && data.message) || `HTTP ${res.status}`);
    }
    return data.data;
  }

  // 把「只有短链、没有 BV」的行补全；解析失败的行直接丢弃并回报
  async function dailyResolvePendingRows(rows) {
    const out = [];
    const failed = [];
    for (let i = 0; i < rows.length; i += 1) {
      let item = rows[i];
      if (!item.bvid && item.url) {
        dailySetImportStatus(`正在解析短链 ${i + 1} / ${rows.length}…`);
        try {
          const hit = await dailyResolveBiliLink(item.url);
          item = Object.assign({}, item, {
            bvid: hit.bvid,
            title: item.title || dailyCleanTitle(hit.title || '') || `小日常 ${hit.bvid}`,
            episode_date: item.episode_date || hit.episode_date || ''
          });
        } catch (e) {
          failed.push(`${item.url}：${e && e.message ? e.message : '短链解析失败'}`);
          continue;
        }
      }
      if (item.bvid) out.push(item);
    }
    return { rows: out, failed };
  }

  // ---------- 手机端「快速添加一条」 ----------
  let dailyQuickAddTimer = 0;
  let dailyQuickAddBusy = false;

  function dailyQuickAddFill(data) {
    const fields = document.getElementById('daily-quick-fields');
    const titleEl = document.getElementById('daily-quick-title');
    const dateEl = document.getElementById('daily-quick-date');
    const bvidEl = document.getElementById('daily-quick-bvid');
    if (!fields || !titleEl || !dateEl || !bvidEl) return;
    titleEl.value = data.title || '';
    const now = new Date();
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    dateEl.value = data.episode_date || data.date || today;
    bvidEl.textContent = data.bvid || '未识别';
    fields.hidden = false;
    fields.dataset.bvid = data.bvid || '';
  }

  async function dailyQuickAddParse() {
    const input = document.getElementById('daily-quick-input');
    const hint = document.getElementById('daily-quick-hint');
    const fields = document.getElementById('daily-quick-fields');
    const bvidEl = document.getElementById('daily-quick-bvid');
    if (!input || !hint || !fields || !bvidEl) return;
    const raw = String(input.value || '').trim();
    if (!raw) { fields.hidden = true; hint.textContent = ''; return; }
    const parsed = dailyParseShareText(raw);
    let bvid = parsed.bvid;
    let title = parsed.title;
    let date = parsed.date;
    if (!bvid && parsed.url) {
      hint.textContent = '正在识别短链…';
      try {
        const hit = await dailyResolveBiliLink(parsed.url);
        bvid = hit.bvid;
        title = title || dailyCleanTitle(hit.title || '');
        date = date || hit.episode_date || '';
      } catch (e) {
        fields.hidden = true;
        hint.textContent = `⚠️ 短链识别失败：${e && e.message ? e.message : '网络错误'}，可粘贴完整视频链接`;
        return;
      }
    }
    if (!bvid) {
      fields.hidden = true;
      hint.textContent = '⚠️ 没识别到 BV 号，请粘贴 B 站分享文案、视频链接或 BV 号';
      return;
    }
    dailyQuickAddFill({ title: title || `小日常 ${bvid}`, episode_date: date, bvid });
    hint.textContent = `已识别 ${bvid}${date ? ` · ${date}` : ' · 日期可手动选'}`;
  }

  function dailyQuickAddInput() {
    clearTimeout(dailyQuickAddTimer);
    const hint = document.getElementById('daily-quick-hint');
    if (hint) hint.textContent = '识别中…';
    dailyQuickAddTimer = setTimeout(() => { dailyQuickAddParse(); }, 380);
  }

  async function dailyQuickAddSave() {
    if (typeof canEditContent === 'function' && !canEditContent()) return toastError('请先解锁管理员口令。');
    if (dailyQuickAddBusy) return;
    const fields = document.getElementById('daily-quick-fields');
    const titleEl = document.getElementById('daily-quick-title');
    const dateEl = document.getElementById('daily-quick-date');
    const bvid = fields ? String(fields.dataset.bvid || '') : '';
    const title = dailyCleanTitle(titleEl ? titleEl.value : '').slice(0, 200);
    if (!bvid) return toastError('还没识别到 BV 号');
    if (!title) return toastError('请填写视频标题');
    const categoryEl = document.getElementById('daily-import-category');
    const category = String(categoryEl ? categoryEl.value : 'ONER小日常').trim() || 'ONER小日常';
    dailyQuickAddBusy = true;
    const btn = document.getElementById('daily-quick-save');
    if (btn) { btn.disabled = true; btn.textContent = '正在入库…'; }
    try {
      await adminApi('createOnerDaily', {
        title,
        bvid,
        category,
        page_num: 1,
        start_sec: 0,
        episode_date: dateEl && dateEl.value ? dateEl.value : '',
        episode_note: ''
      });
      if (typeof showToast === 'function') showToast(`✅ 已加入《${title}》`);
      const input = document.getElementById('daily-quick-input');
      if (input) input.value = '';
      if (fields) { fields.hidden = true; fields.dataset.bvid = ''; }
      const hint = document.getElementById('daily-quick-hint');
      if (hint) hint.textContent = '已入库，可继续粘贴下一条。';
      await loadOnerDaily(true);
    } catch (e) {
      const hint = document.getElementById('daily-quick-hint');
      if (hint) hint.textContent = `⚠️ 入库失败：${e && e.message ? e.message : '网络错误'}`;
    } finally {
      dailyQuickAddBusy = false;
      if (btn) { btn.disabled = false; btn.textContent = '➕ 加入物料'; }
    }
  }

  async function importOnerDailyText() {
    if (typeof canEditContent === 'function' && !canEditContent()) return toastError('请先解锁管理员口令。');
    const ta = document.getElementById('daily-import-text');
    const parsedRows = dailyParsePastedText(ta ? ta.value : '');
    if (!parsedRows.length) return toastError('没有识别到有效的「标题 | B站链接」');
    const pending = parsedRows.some(row => !row.bvid);
    const resolved = pending ? await dailyResolvePendingRows(parsedRows) : { rows: parsedRows, failed: [] };
    if (!resolved.rows.length) {
      return toastError(`短链没能解析出 BV 号${resolved.failed.length ? `：${resolved.failed[0]}` : ''}`, 5000);
    }
    if (resolved.failed.length) {
      dailySetImportStatus(`有 ${resolved.failed.length} 条短链解析失败，已跳过：${resolved.failed[0]}`, 'error');
    }
    await dailyInsertRows(resolved.rows);
  }

  async function dailyInsertRows(rows) {
    dailySetImportStatus(`正在导入 ${rows.length} 条…`);
    const categoryEl = document.getElementById('daily-import-category');
    const importCategory = String(categoryEl ? categoryEl.value : 'ONER小日常').trim() || 'ONER小日常';
    let ok = 0;
    const failed = [];
    const batchSeen = new Set();
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const key = getMediaDedupKey(row);
      if (key && batchSeen.has(key)) continue;
      if (key) batchSeen.add(key);
      dailySetImportStatus(`正在导入第 ${i + 1} / ${rows.length} 条…`);
      try {
        await adminApi('createOnerDaily', { ...row, category: row.category || importCategory });
        ok += 1;
      } catch (e) {
        failed.push({ title: row.title, message: String(e && e.message ? e.message : '导入失败') });
      }
    }
    const firstReason = failed.length ? `（首条原因：${failed[0].title}：${failed[0].message.slice(0, 260)}）` : '';
    dailySetImportStatus(`完成：新增 ${ok} 条${failed.length ? `，失败 ${failed.length} 条${firstReason}` : ''}`, failed.length ? 'error' : 'ok');
    await loadOnerDaily(true);
  }

  function dailyParseFavMediaId(url) {
    const text = String(url || '').trim();
    if (!text) return '';
    let m = text.match(/[?&](?:fid|media_id)=(\d+)/i);
    if (m) return m[1];
    m = text.match(/medialist\/detail\/ml(\d+)/i);
    if (m) return m[1];
    m = text.match(/favlist\/(\d+)/i);
    return m ? m[1] : '';
  }

  async function dailyFetchBilibiliJson(targetUrl, sameOriginUrl) {
    const proxies = [
      sameOriginUrl,
      targetUrl,
      `https://api.allorigins.win/raw?url=${encodeURIComponent(targetUrl)}`,
      `https://corsproxy.io/?${encodeURIComponent(targetUrl)}`
    ].filter(Boolean);
    let lastError = null;
    for (let i = 0; i < proxies.length; i += 1) {
      try {
        const res = await fetch(proxies[i], { credentials: 'omit', cache: 'no-store' });
        const text = await res.text();
        let data = null;
        try { data = JSON.parse(text); } catch (e) { data = null; }
        if (!res.ok) {
          const detail = data && data.message ? ` code ${data.code || res.status}：${data.message}` : '';
          throw new Error(`HTTP ${res.status}${detail}`);
        }
        if (!data || typeof data !== 'object') throw new Error('返回的内容看不懂，稍后再试');
        return data;
      } catch (e) {
        lastError = e;
      }
    }
    throw new Error(`直连与公共 CORS 代理均失败：${lastError && lastError.message ? lastError.message : '网络错误'}`);
  }

  function dailyExplainBiliCode(code, message) {
    const n = Number(code);
    const raw = String(message || '').trim();
    if ([-403, -404, 72010017].includes(n)) {
      return `该收藏夹目前为私密状态或权限受限（code ${n}）。请先在 B 站把收藏夹设为公开，或点「📋 复制浏览器提取脚本」导入。`;
    }
    if ([-412, -352, -509].includes(n)) {
      return `B 站接口触发风控/限流（code ${n}）。请稍后重试，或改用「📋 复制浏览器提取脚本」导入。`;
    }
    return `B 站接口返回错误（code ${n}${raw ? `：${raw}` : ''}）。`;
  }

  async function fetchOnerFavoritesRows(mediaId) {
    const fid = String(mediaId || '').trim();
    if (!/^\d+$/.test(fid)) throw new Error('收藏夹 ID 无效');
    const rows = [];
    let page = 1;
    let hasMore = true;
    while (hasMore && page <= 50) {
      dailySetImportStatus(`收藏夹 ${fid}：正在拉取第 ${page} 页…`);
      const api = `https://api.bilibili.com/x/v3/fav/resource/list?media_id=${encodeURIComponent(fid)}&pn=${page}&ps=20&platform=web`;
      const proxyApi = `/api/bili-proxy?fid=${encodeURIComponent(fid)}&pn=${page}`;
      const data = await dailyFetchBilibiliJson(api, proxyApi);
      if (Number(data && data.code) !== 0) throw new Error(dailyExplainBiliCode(data && data.code, data && data.message));
      const info = (data && data.data) || {};
      const medias = Array.isArray(info.medias) ? info.medias : [];
      medias.forEach(item => {
        const bvid = dailyParseBvid(item && item.bvid);
        if (!bvid) return;
        // attr 第 0 位为失效/私有稿件标记
        if (Number(item.attr || 0) !== 0) return;
        rows.push({
          title: String(item.title || '').trim().slice(0, 200) || `小日常 ${bvid}`,
          bvid,
          page_num: Math.max(1, Number(item.page || 1) || 1),
          start_sec: 0,
          episode_date: dailyExtractDate(item.title, item.pubtime || item.fav_time),
          episode_note: (String(item.title || '').match(/第?\s*(\d+)\s*期/) || [])[0] || '',
          sort_order: 0
        });
      });
      hasMore = Boolean(info.has_more);
      page += 1;
      if (hasMore) await new Promise(resolve => setTimeout(resolve, 260));
    }
    if (!rows.length) throw new Error('收藏夹未返回可导入视频');
    return rows;
  }

  async function fetchOnerCollectionRows(mid, seasonId) {
    const rows = [];
    let page = 1;
    while (page <= 50) {
      dailySetImportStatus(`合集 ${seasonId}：正在拉取第 ${page} 页…`);
      const api = `https://api.bilibili.com/x/polymer/web-space/seasons_archives_list?mid=${encodeURIComponent(mid)}&season_id=${encodeURIComponent(seasonId)}&page_num=${page}&page_size=100`;
      const proxyApi = `/api/bili-proxy?mid=${encodeURIComponent(mid)}&season_id=${encodeURIComponent(seasonId)}&pn=${page}`;
      const data = await dailyFetchBilibiliJson(api, proxyApi);
      if (Number(data && data.code) !== 0) throw new Error(dailyExplainBiliCode(data && data.code, data && data.message));
      const archives = data && data.data && data.data.archives;
      const list = Array.isArray(archives) ? archives : [];
      list.forEach(item => {
        const bvid = dailyParseBvid(item && item.bvid);
        if (!bvid) return;
        rows.push({
          title: String(item.title || '').trim(),
          bvid,
          page_num: 1,
          start_sec: 0,
          episode_date: dailyExtractDate(item.title, item.pubdate),
          episode_note: ''
        });
      });
      if (list.length < 100) break;
      page += 1;
      await new Promise(resolve => setTimeout(resolve, 260));
    }
    if (!rows.length) throw new Error('接口未返回合集视频');
    return rows;
  }

  function copyOnerDailyExtractScript() {
    const lines = [
      '(async () => {',
      '  const m = location.search.match(/[?&]fid=([0-9]+)/) || location.pathname.match(/ml([0-9]+)/);',
      '  const fid = m && m[1];',
      '  if (!fid) { alert("请先打开 B 站收藏夹页面"); return; }',
      '  const rows = [];',
      '  for (let pn = 1; pn <= 50; pn++) {',
      '    const res = await fetch("https://api.bilibili.com/x/v3/fav/resource/list?media_id=" + fid + "&pn=" + pn + "&ps=20&platform=web", { credentials: "omit" });',
      '    const data = await res.json();',
      '    const list = (data.data && data.data.medias) || [];',
      '    list.forEach(x => { if (x.bvid && !x.attr) rows.push({ title: x.title, bvid: x.bvid }); });',
      '    if (!data.data || !data.data.has_more) break;',
      '    await new Promise(r => setTimeout(r, 500));',
      '  }',
      '  const text = rows.map(x => x.title + " | https://www.bilibili.com/video/" + x.bvid).join(String.fromCharCode(10));',
      '  console.log(text);',
      '  const oldBar = document.getElementById("__oner_copy_bar"); if (oldBar) oldBar.remove();',
      '  const bar = document.createElement("div");',
      '  bar.id = "__oner_copy_bar";',
      '  bar.style.cssText = "position:fixed;top:18px;left:50%;transform:translateX(-50%);z-index:2147483647;padding:10px 14px;border-radius:14px;background:rgba(15,23,42,.93);box-shadow:0 8px 30px rgba(0,0,0,.35);font-family:-apple-system,BlinkMacSystemFont,sans-serif;";',
      '  const btn = document.createElement("button");',
      '  btn.type = "button";',
      '  btn.textContent = "📋 点我一键复制全部 " + rows.length + " 条视频";',
      '  btn.style.cssText = "border:0;border-radius:10px;padding:10px 16px;background:#fff;color:#0f172a;font-size:14px;font-weight:700;cursor:pointer;white-space:nowrap;";',
      '  btn.onclick = async () => {',
      '    try {',
      '      await navigator.clipboard.writeText(text);',
      '      btn.textContent = "✅ 已复制 " + rows.length + " 条，可回管理台粘贴";',
      '      setTimeout(() => bar.remove(), 1200);',
      '    } catch (err) {',
      '      const ta = document.createElement("textarea");',
      '      ta.value = text;',
      '      ta.style.cssText = "position:fixed;left:-9999px;top:0;";',
      '      document.body.appendChild(ta);',
      '      ta.select();',
      '      const ok = document.execCommand("copy");',
      '      ta.remove();',
      '      if (ok) { btn.textContent = "✅ 已复制 " + rows.length + " 条"; setTimeout(() => bar.remove(), 1200); }',
      '      else { btn.textContent = "⚠️ 复制失败，请手动复制"; }',
      '    }',
      '  };',
      '  bar.appendChild(btn);',
      '  document.body.appendChild(bar);',
      '})();'
    ];
    const script = lines.join(String.fromCharCode(10));
    const done = () => dailySetImportStatus('✓ 提取脚本已复制，请到 B 站收藏夹页面 F12 Console 粘贴运行。', 'ok');
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(script).then(done).catch(() => {
        const ta = document.createElement('textarea');
        ta.value = script;
        document.body.appendChild(ta);
        ta.select();
        try { document.execCommand('copy'); done(); } catch (e) { dailySetImportStatus('复制失败，请手动复制控制台脚本。', 'error'); }
        ta.remove();
      });
      return;
    }
    const ta = document.createElement('textarea');
    ta.value = script;
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); done(); } catch (e) { dailySetImportStatus('复制失败，请手动复制控制台脚本。', 'error'); }
    ta.remove();
  }

  function dailyParseImportLinks(text) {
    const links = [];
    String(text || '').split(/\r?\n/).forEach(line => {
      const matches = line.match(/(?:https?:\/\/)?(?:www\.|space\.|m\.)?bilibili\.com\/\S+/gi) || [];
      matches.forEach(raw => {
        let url = raw.trim().replace(/[，,。；;）)】\]"']+$/g, '');
        if (!/^https?:\/\//i.test(url)) url = `https://${url}`;
        if (!/(favlist|fid=|media_id=|medialist|\/lists\/)/i.test(url)) return;
        if (!links.includes(url)) links.push(url);
      });
    });
    return links;
  }

  async function collectOnerRowsFromUrl(url) {
    const fid = dailyParseFavMediaId(url);
    if (fid) return fetchOnerFavoritesRows(fid);
    let mid = '';
    let seasonId = '';
    const parsed = new URL(url);
    mid = parsed.searchParams.get('mid') || '';
    seasonId = parsed.searchParams.get('season_id') || parsed.searchParams.get('sid') || '';
    const space = parsed.pathname.match(/space\/(\d+)/);
    if (!mid && space) mid = space[1];
    const listMatch = parsed.pathname.match(/\/lists\/(\d+)/);
    if (!seasonId && listMatch) seasonId = listMatch[1];
    if (!mid || !seasonId) throw new Error('链接缺少合集 mid / season_id');
    return fetchOnerCollectionRows(mid, seasonId);
  }

  let dailyPendingImportRows = [];

  function clearOnerDailyImportPreview() {
    dailyPendingImportRows = [];
    const box = document.getElementById('daily-import-preview');
    if (box) { box.hidden = true; box.innerHTML = ''; }
  }

  function dailyRenderImportPreview(rows) {
    dailyPendingImportRows = rows.slice();
    const box = document.getElementById('daily-import-preview');
    if (!box) return;
    const items = rows.slice(0, 40).map(row => `<li class="truncate">${dailyEsc(row.title)} <span class="text-slate-400">· ${dailyEsc(row.episode_date || '无日期')}</span></li>`).join('');
    box.innerHTML = `<div class="flex items-center justify-between gap-2 flex-wrap">
        <div class="font-bold text-slate-800">待确认导入 ${rows.length} 条</div>
        <div class="flex gap-2">
          <button type="button" class="tour-action-btn tour-action-btn--mini font-semibold" onclick="confirmOnerDailyImport()">✅ 确认入库</button>
          <button type="button" class="tour-action-btn tour-action-btn--mini" onclick="clearOnerDailyImportPreview()">取消</button>
        </div>
      </div>
      <ul class="list-disc pl-5 space-y-0.5 text-[11px] text-slate-600">${items}</ul>
      ${rows.length > 40 ? `<div class="text-[10px] text-slate-400">仅展示前 40 条，其余将在确认后一并导入。</div>` : ''}`;
    box.hidden = false;
  }

  async function confirmOnerDailyImport() {
    if (typeof canEditContent === 'function' && !canEditContent()) return toastError('请先解锁管理员口令。');
    if (!dailyPendingImportRows.length) return;
    const rows = dailyPendingImportRows.slice();
    await dailyInsertRows(rows);
    clearOnerDailyImportPreview();
  }

  async function importOnerDailyCollection() {
    if (typeof canEditContent === 'function' && !canEditContent()) return toastError('请先解锁管理员口令。');
    const input = document.getElementById('daily-collection-url');
    const textarea = document.getElementById('daily-import-text');
    const linkText = `${input ? input.value : ''}\n${textarea ? textarea.value : ''}`;
    const links = dailyParseImportLinks(linkText);
    if (!links.length) {
      const rows = dailyParsePastedText(textarea ? textarea.value : '');
      if (rows.length) {
        dailyRenderImportPreview(rows);
        dailySetImportStatus(`未找到收藏夹/合集链接，已从文本提取 ${rows.length} 条 BV，请确认入库。`, 'ok');
      } else {
        dailySetImportStatus('没有识别到收藏夹/合集链接；多行框内也没有可提取的 BV 号。', 'error');
      }
      return;
    }
    clearOnerDailyImportPreview();
    const all = [];
    const failed = [];
    for (let i = 0; i < links.length; i += 1) {
      dailySetImportStatus(`正在解析第 ${i + 1} / ${links.length} 个链接…`);
      try {
        const rows = await collectOnerRowsFromUrl(links[i]);
        all.push(...rows);
      } catch (e) {
        failed.push(`${links[i]}：${e && e.message ? e.message : '请求失败'}`);
      }
      if (i < links.length - 1) await new Promise(resolve => setTimeout(resolve, 500));
    }
    const seen = new Set();
    const merged = all.filter(row => {
      const key = getMediaDedupKey(row);
      if (key && seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    if (!merged.length) {
      const first = failed.length ? `首个失败原因：${failed[0]}` : '浏览器 CORS / 网络请求失败';
      dailySetImportStatus(`链接解析失败：${first}。可在收藏夹页面点「📋 复制浏览器提取脚本」或全选复制文字后粘贴导入。`, 'error');
      return;
    }
    dailyRenderImportPreview(merged);
    dailySetImportStatus(`已解析 ${links.length} 个链接，汇总 ${merged.length} 条${failed.length ? `，失败 ${failed.length} 个（首个失败：${failed[0]}）` : ''}，请确认入库。`, failed.length ? 'error' : 'ok');
  }

  let dailyCleanupPlan = { ids: [], duplicateIds: [], dirtyIds: [] };

  function dailyIsDirtyMediaTitle(raw) {
    const title = String(raw || '').trim();
    if (!title) return false;
    if (/\|\s*https?:\/\//i.test(title)) return true;
    if (/https?:\/\//i.test(title) && /BV[0-9A-Za-z]{10}/i.test(title)) return true;
    return /^[\d.]+万?\s+[\d.]+万?\s+\d{1,2}:\d{2}$/.test(title);
  }

  function dailyRenderCleanupPanel() {
    const box = document.getElementById('daily-cleanup-panel');
    if (!box) return;
    const dupCount = dailyCleanupPlan.duplicateIds.length;
    const dirtyCount = dailyCleanupPlan.dirtyIds.length;
    const total = dailyCleanupPlan.ids.length;
    if (!total) {
      box.hidden = false;
      box.className = 'p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-[11px] text-emerald-700';
      box.innerHTML = '✅ 未发现重复 BV 或播放量/网址脏标题记录。';
      return;
    }
    box.hidden = false;
    box.className = 'p-2.5 rounded-lg bg-rose-50 border border-rose-200 space-y-1.5';
    box.innerHTML = `<div class="font-bold text-rose-700">待清理 ${total} 条：重复 BV ${dupCount} 条 · 脏标题 ${dirtyCount} 条</div>
      <div class="text-[10.5px] text-rose-600 leading-relaxed">重复项会保留标题更完整或带播出日期的一条；播放量/时长标题与粘连网址标题将直接删除。</div>
      <button type="button" class="tour-action-btn tour-action-btn--mini text-rose-700 font-semibold" onclick="cleanOnerDailyIssues()">🗑️ 一键清理全部重复与脏数据</button>`;
  }

  async function cleanOnerDailyIssues() {
    if (typeof canEditContent === 'function' && !canEditContent()) return toastError('请先解锁管理员口令。');
    const ids = dailyCleanupPlan.ids.slice();
    if (!ids.length) return;
    if (!await confirmModal(`确认清理 ${ids.length} 条重复/脏数据？删除后不可恢复。`, { okText: "清空", danger: true })) return;
    dailySetImportStatus(`正在清理 ${ids.length} 条…`);
    let ok = 0;
    let failed = 0;
    for (const id of ids) {
      try {
        await adminApi('deleteOnerDaily', {}, id);
        ok += 1;
      } catch (e) { failed += 1; }
    }
    dailyCleanupPlan = { ids: [], duplicateIds: [], dirtyIds: [] };
    const box = document.getElementById('daily-cleanup-panel');
    if (box) { box.hidden = true; box.innerHTML = ''; }
    await loadOnerDaily(true);
    dailySetImportStatus(`清理完成：删除 ${ok} 条${failed ? `，失败 ${failed} 条` : ''}`, failed ? 'error' : 'ok');
  }

  async function scanOnerDailyIssues() {
    if (typeof canEditContent === 'function' && !canEditContent()) return toastError('请先解锁管理员口令。');
    if (!dailyState.rows.length) return showToast('当前没有可检查的视频', 'info');
    dailyCleanupPlan = { ids: [], duplicateIds: [], dirtyIds: [] };

    const groups = new Map();
    dailyState.rows.forEach(row => {
      const key = `${row.bvid}|${row.pageNum}|${row.startSec}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(row);
    });
    groups.forEach(list => {
      if (list.length < 2) return;
      const keeper = list.slice().sort((a, b) => {
        const aDate = a.episodeDate ? 1 : 0;
        const bDate = b.episodeDate ? 1 : 0;
        if (aDate !== bDate) return bDate - aDate;
        const aLen = String(dailyCleanTitle(a.rawTitle) || a.title || '').length;
        const bLen = String(dailyCleanTitle(b.rawTitle) || b.title || '').length;
        if (aLen !== bLen) return bLen - aLen;
        return Number(a.id) - Number(b.id);
      })[0];
      list.forEach(row => {
        if (String(row.id) !== String(keeper.id)) dailyCleanupPlan.duplicateIds.push(row.id);
      });
    });

    dailyState.rows.forEach(row => {
      if (dailyIsDirtyMediaTitle(row.rawTitle)) dailyCleanupPlan.dirtyIds.push(row.id);
    });

    dailyCleanupPlan.ids = Array.from(new Set([...dailyCleanupPlan.duplicateIds, ...dailyCleanupPlan.dirtyIds]));
    dailyRenderCleanupPanel();

    if (dailyCleanupPlan.ids.length) {
      dailySetImportStatus(`扫描完成：重复 BV ${dailyCleanupPlan.duplicateIds.length} 条，脏标题 ${dailyCleanupPlan.dirtyIds.length} 条，请一键清理。`, 'error');
      return;
    }

    dailySetImportStatus('未发现重复/脏标题，正在串行检查稿件有效性（节流 700ms/条）…');
    dailyState.invalid = new Set();
    for (const row of dailyState.rows.slice(0, 60)) {
      try {
        const res = await fetch(`https://api.bilibili.com/x/web-interface/view?bvid=${encodeURIComponent(row.bvid)}`, { credentials: 'omit' });
        if (res.ok) {
          const data = await res.json();
          if (data && Number(data.code) !== 0) dailyState.invalid.add(String(row.id));
        }
      } catch (e) {
        dailySetImportStatus('B 站接口被 CORS 拦截，无法自动检查失效稿件；重复/脏标题扫描已完成。', 'error');
        renderOnerDaily();
        return;
      }
      await new Promise(resolve => setTimeout(resolve, 700));
    }
    dailySetImportStatus(`检查完成：${dailyState.invalid.size} 条疑似失效`, dailyState.invalid.size ? 'error' : 'ok');
    renderOnerDaily();
  }

  // ================= 📦 全站数据备份 =================
  function exportOnerlandBackup(full) {
    const data = { local: {}, cached: {} };
    try {
      Object.keys(localStorage).forEach(key => {
        if (key.indexOf('onerland_') === 0) data.local[key] = localStorage.getItem(key);
      });
    } catch (e) { /* ignore */ }
    const strip = row => {
      if (full || !row || typeof row !== 'object') return row;
      const copy = { ...row };
      ['posterUrl', 'seatUrl', 'originalPosterUrl'].forEach(key => { if (key in copy) copy[key] = ''; });
      ['scheduleImgs', 'viewImgs', 'setlist'].forEach(key => { if (key in copy) copy[key] = []; });
      return copy;
    };
    data.cached.tickets = (AppState.cloudTickets || []).map(strip);
    data.cached.archives = (AppState.cloudArchives || []).map(strip);
    data.cached.onerDaily = dailyState.rows;
    const payload = {
      app: 'onerland',
      mode: full ? 'full' : 'lite',
      exportedAt: new Date().toISOString(),
      data
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    a.href = url;
    a.download = `onerland_backup_${stamp}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    if (typeof showToast === 'function') showToast(`✅ 已导出${full ? '全量含图' : '轻量结构'}备份`);
  }


  /* ================= ➕ 物料访客投稿 ================= */
  function mediaSubmissionExtractBvid(text) {
    const matched = String(text || '').match(/BV[0-9A-Za-z]{10}/);
    return matched ? matched[0] : '';
  }

  function mediaSubmissionUrl(bvid) {
    return `https://www.bilibili.com/video/${String(bvid || '').trim()}`;
  }

  function mediaSubmissionEnsureModal() {
    let modal = document.getElementById('media-submission-modal');
    if (modal) return modal;
    const categoryOptions = getOnerMediaCategoryOptions()
      .map(item => `<option value="${dailyEsc(item.value)}">${dailyEsc(item.label)}</option>`)
      .join('');
    document.body.insertAdjacentHTML('beforeend', `
      <div id="media-submission-modal" class="media-submit-overlay hidden" onclick="if(event.target===this)closeMediaSubmissionModal()">
        <div class="media-submit-card" role="dialog" aria-modal="true" aria-labelledby="media-submit-heading">
          <div class="media-submit-head">
            <div>
              <h3 id="media-submit-heading">🎬 补充物料投稿（固定格式）</h3>
              <p>提交后进入静默审核队列，通过后自动出现在物料列表。</p>
            </div>
            <button type="button" class="media-submit-close" onclick="closeMediaSubmissionModal()" aria-label="关闭投稿弹窗">✕</button>
          </div>
          <div class="media-submit-body">
            <label class="media-submit-field">
              <span>目标分类 <b>*</b></span>
              <select id="media-submit-category">${categoryOptions}</select>
            </label>
            <label class="media-submit-field">
              <span>B站链接 / BV号 <b>*</b></span>
              <input id="media-submit-link" type="text" autocomplete="off" placeholder="粘贴完整链接、手机分享短文或 BV 号" oninput="handleMediaSubmissionLinkInput(this, false)" onblur="handleMediaSubmissionLinkInput(this, true)" />
              <small id="media-submit-link-hint" class="media-submit-hint">支持分享短文中自动提取 BV 号。</small>
            </label>
            <label class="media-submit-field">
              <span>视频标题 <b>*</b></span>
              <input id="media-submit-title" type="text" maxlength="200" placeholder="例：251101 ONER《如果没有你》舞台直拍" />
            </label>
            <label class="media-submit-field">
              <span>署名昵称（选填，审核通过后登上首页感谢名单）</span>
              <input id="media-submit-nickname" type="text" maxlength="16" autocomplete="nickname" placeholder="不填则匿名，最多 16 字" />
            </label>
            <div class="media-submit-row">
              <label class="media-submit-field">
                <span>发布日期</span>
                <input id="media-submit-date" type="date" />
              </label>
              <label class="media-submit-field">
                <span>补充说明</span>
                <input id="media-submit-note" type="text" maxlength="40" placeholder="最多 40 字，选填" />
              </label>
            </div>
            <div class="media-submit-actions">
              <button type="button" class="tour-action-btn tour-action-btn--mini" onclick="closeMediaSubmissionModal()">取消</button>
              <button type="button" id="media-submit-submit" class="tour-action-btn tour-action-btn--mini media-submit-primary" onclick="submitMediaSubmission()">提交审核</button>
            </div>
          </div>
        </div>
      </div>`);
    return document.getElementById('media-submission-modal');
  }

  function openMediaSubmissionModal() {
    const modal = mediaSubmissionEnsureModal();
    if (!modal) return;
    modal.classList.remove('hidden');
    const nick = document.getElementById('media-submit-nickname');
    if (nick && !nick.value) nick.value = typeof getGuestNickname === 'function' ? getGuestNickname() : '';
    const link = document.getElementById('media-submit-link');
    if (link) setTimeout(() => link.focus(), 30);
  }

  function closeMediaSubmissionModal() {
    const modal = document.getElementById('media-submission-modal');
    if (modal) modal.classList.add('hidden');
  }

  function mediaSubmissionSetHint(text, tone) {
    const hint = document.getElementById('media-submit-link-hint');
    if (!hint) return;
    hint.textContent = String(text || '');
    hint.dataset.tone = tone || '';
  }

  function handleMediaSubmissionLinkInput(input, normalize) {
    if (!input) return;
    const bvid = mediaSubmissionExtractBvid(input.value);
    input.dataset.bvid = bvid;
    if (!bvid) {
      mediaSubmissionSetHint('暂未识别到 BV 号，可粘贴完整链接或手机分享短文。', 'warn');
      return;
    }
    if (normalize) input.value = mediaSubmissionUrl(bvid);
    const exists = dailyState.rows.some(row => getMediaDedupKey(row) === `bv:${bvid.toUpperCase()}`);
    if (exists) {
      mediaSubmissionSetHint('库里已有该视频，通过审核后将自动更新至所选新分类。', 'warn');
    } else {
      mediaSubmissionSetHint(`已识别 ${bvid}，提交后将生成标准 B 站链接。`, 'ok');
    }
  }

  function mediaSubmissionResetForm() {
    ['media-submit-link', 'media-submit-title', 'media-submit-date', 'media-submit-note'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.value = '';
    });
    const nick = document.getElementById('media-submit-nickname');
    if (nick) nick.value = typeof getGuestNickname === 'function' ? getGuestNickname() : '';
    const category = document.getElementById('media-submit-category');
    if (category) category.value = (getOnerMediaCategoryOptions()[0] || { value: 'ONER小日常' }).value;
    mediaSubmissionSetHint('支持分享短文中自动提取 BV 号。', '');
  }

  async function submitMediaSubmission() {
    if (typeof window.onerlandReadOnlyGate === 'function' && window.onerlandReadOnlyGate('物料投稿')) return;
    const categoryEl = document.getElementById('media-submit-category');
    const linkEl = document.getElementById('media-submit-link');
    const titleEl = document.getElementById('media-submit-title');
    const dateEl = document.getElementById('media-submit-date');
    const noteEl = document.getElementById('media-submit-note');
    const nickEl = document.getElementById('media-submit-nickname');
    const btn = document.getElementById('media-submit-submit');

    const category = String(categoryEl ? categoryEl.value : '').trim();
    if (!category || !getOnerMediaCategoryOptions().some(item => item.value === category)) return toastError('请选择目标分类');
    const bvid = mediaSubmissionExtractBvid(linkEl ? linkEl.value : '');
    if (!bvid) return toastError('请粘贴含 BV 号的 B 站链接或 BV 号');
    const title = String(titleEl ? titleEl.value : '').trim();
    if (!title) return toastError('请填写视频标题');
    const submitNote = String(noteEl ? noteEl.value : '').trim().slice(0, 40);
    const submitter = typeof validateSubmitterNickname === 'function'
      ? validateSubmitterNickname(nickEl ? nickEl.value : '')
      : { ok: true, nickname: '' };
    if (!submitter.ok) {
      if (typeof toastError === 'function') toastError(submitter.message);
      if (nickEl) nickEl.focus();
      return;
    }

    if (btn) { btn.disabled = true; btn.textContent = '提交中…'; }
    try {
      const payload = {
        category,
        title: title.slice(0, 200),
        video_url: mediaSubmissionUrl(bvid),
        bv_id: bvid,
        episode_date: dateEl && dateEl.value ? dateEl.value : null,
        submit_note: submitNote || null,
        submitter_nickname: submitter.nickname || null,
        status: 'pending'
      };
      const res = await fetch(`${SUPABASE_URL}/rest/v1/oner_media_submissions`, {
        method: 'POST',
        headers: { ...SB_HEADERS, Prefer: 'return=minimal' },
        cache: 'no-store',
        body: JSON.stringify(payload)
      });
      if (!res.ok) {
        let message = `HTTP ${res.status}`;
        try {
          const data = await res.json();
          message = data.message || data.hint || data.details || message;
        } catch (e) { /* ignore */ }
        throw new Error(message);
      }
      closeMediaSubmissionModal();
      mediaSubmissionResetForm();
      showToast('投稿成功！已进入管理员审核队列，审核通过后自动展示～');
      if (typeof AppState !== 'undefined' && AppState.isAdminPasswordVerified && typeof loadMediaSubmissions === 'function') loadMediaSubmissions(true);
    } catch (e) {
      if (typeof toastError === 'function') toastError(`投稿失败：${e && e.message ? e.message : '网络错误'}`);
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = '提交审核'; }
    }
  }


  const mediaSubmissionAdminState = {
    pending: [],
    loading: false,
    loaded: false,
    error: '',
    reviewing: ''
  };

  function mediaSubmissionAdminKey() {
    try {
      return typeof getSecurityAdminKey === 'function' ? String(getSecurityAdminKey() || '').trim() : '';
    } catch (e) {
      return '';
    }
  }

  function renderMediaSubmissions() {
    const list = document.getElementById('admin-media-submissions-list');
    const title = document.getElementById('admin-media-submissions-title');
    if (!list) return;
    const state = mediaSubmissionAdminState;
    if (title) title.textContent = `📬 待审核物料投稿（${state.pending.length} 条）`;

    if (state.loading && !state.pending.length) {
      list.innerHTML = '<div class="media-submission-admin-empty">⏳ 正在加载待审核投稿…</div>';
      return;
    }
    if (state.error === 'no-key') {
      list.innerHTML = '<div class="media-submission-admin-empty">🔑 请先用管理员口令解锁，解锁后会自动加载待审队列。</div>';
      return;
    }
    if (state.error) {
      list.innerHTML = `<div class="media-submission-admin-empty">⚠️ 待审核队列拉取失败：${dailyEsc(state.error)}<br><button type="button" class="media-submission-link-btn" onclick="loadMediaSubmissions(true)">点此重试</button></div>`;
      return;
    }
    if (!state.pending.length) {
      list.innerHTML = '<div class="media-submission-admin-empty">✅ 暂无待审核物料投稿。</div>';
      return;
    }

    list.innerHTML = state.pending.map(item => {
      const id = String(item.id || '');
      const raw = String(item.bv_id || item.video_url || '');
      const bvid = (raw.match(/BV[0-9A-Za-z]{10}/) || [''])[0];
      const url = bvid ? mediaSubmissionUrl(bvid) : String(item.video_url || '');
      const category = mediaCategoryLabel(item.category);
      const date = item.episode_date ? `${dailyEsc(item.episode_date)} · ` : '';
      const note = String(item.submit_note || '').trim();
      const busy = state.reviewing === id;
      return `<article class="media-submission-admin-item">
        <div class="media-submission-admin-meta"><span>${dailyEsc(category)}</span>${date}${dailyEsc(item.created_at ? String(item.created_at).slice(0, 10) : '')}</div>
        <div class="media-submission-admin-title">${dailyEsc(item.title || '未命名物料')}</div>
        <div class="media-submission-admin-link">${bvid ? `<a href="${dailyEsc(url)}" target="_blank" rel="noopener">🔗 ${dailyEsc(bvid)} 直达核验</a>` : '<span class="text-slate-400">未识别 BV 号</span>'}</div>
        ${note ? `<p class="media-submission-admin-note">📝 ${dailyEsc(note)}</p>` : ''}
        <div class="media-submission-admin-actions">
          <button type="button" class="tour-action-btn tour-action-btn--mini media-submit-primary" ${busy ? 'disabled' : ''} onclick="reviewMediaSubmission('${dailyEsc(id)}', 'approve')">✅ 通过并入库</button>
          <button type="button" class="tour-action-btn tour-action-btn--mini text-rose-600" ${busy ? 'disabled' : ''} onclick="reviewMediaSubmission('${dailyEsc(id)}', 'reject')">🗑️ 驳回</button>
        </div>
      </article>`;
    }).join('');
  }

  async function loadMediaSubmissions(force) {
    const list = document.getElementById('admin-media-submissions-list');
    if (!list) return;
    const state = mediaSubmissionAdminState;
    if (state.loading) return;
    if (!force && state.loaded) return;

    const passcode = mediaSubmissionAdminKey();
    if (!passcode) {
      state.pending = [];
      state.loaded = false;
      state.error = 'no-key';
      renderMediaSubmissions();
      return;
    }

    state.loading = true;
    state.error = '';
    renderMediaSubmissions();
    try {
      const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/admin_get_pending_media_submissions`, {
        method: 'POST',
        headers: SB_HEADERS,
        cache: 'no-store',
        body: JSON.stringify({ p_passcode: passcode })
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error((data && (data.message || data.hint || data.details)) || `HTTP ${res.status}`);
      }
      state.pending = Array.isArray(data) ? data : [];
      state.loaded = true;
    } catch (e) {
      state.pending = [];
      state.loaded = false;
      state.error = String(e && e.message ? e.message : '网络错误');
    } finally {
      state.loading = false;
      renderMediaSubmissions();
    }
  }

  function validateMediaSubmission(item) {
    const raw = String(item && (item.bv_id || item.video_url) || '').trim();
    const bvidMatch = raw.match(/BV[0-9A-Za-z]{10}/i);
    const bvid = bvidMatch ? bvidMatch[0].toUpperCase() : '';
    const title = String(item && item.title || '').trim().slice(0, 200);
    const rawCategory = String(item && item.category || '').trim();
    const category = rawCategory || 'ONER小日常';
    if (!bvid) return { ok: false, message: '链接中未识别到有效 BV 号，请核验后再入库' };
    if (!title) return { ok: false, message: '视频标题为空，请补充标题后再入库' };
    if (raw && !/^https?:\/\//i.test(raw) && !/^BV[0-9A-Za-z]{10}$/i.test(raw)) {
      return { ok: false, message: '链接格式无效，请粘贴完整 B 站链接或 BV 号' };
    }
    return { ok: true, bvid, title, category };
  }

  function parseMediaReviewResult(data, action) {
    if (data && typeof data === 'object' && data.result) return String(data.result);
    if (typeof data === 'string') {
      try {
        const parsed = JSON.parse(data);
        if (parsed && parsed.result) return String(parsed.result);
      } catch (e) { /* legacy plain-text response */ }
      if (data === 'approved' || data === 'rejected') return data;
    }
    return action === 'reject' ? 'rejected' : 'approved';
  }

  async function reviewMediaSubmission(id, action) {
    const passcode = mediaSubmissionAdminKey();
    if (!passcode) return toastError('请先用管理员口令解锁');
    if (!['approve', 'reject'].includes(action)) return;
    const item = mediaSubmissionAdminState.pending.find(entry => String(entry.id || '') === String(id || ''));
    if (action === 'approve') {
      const validation = validateMediaSubmission(item);
      if (!validation.ok) return toastError(validation.message);
    }
    if (mediaSubmissionAdminState.reviewing) return;
    mediaSubmissionAdminState.reviewing = String(id || '');
    renderMediaSubmissions();
    try {
      const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/admin_review_media_submission`, {
        method: 'POST',
        headers: SB_HEADERS,
        cache: 'no-store',
        body: JSON.stringify({ p_passcode: passcode, p_id: id, p_action: action })
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error((data && (data.message || data.hint || data.details)) || `HTTP ${res.status}`);
      }
      const result = parseMediaReviewResult(data, action);
      if (action === 'approve') {
        if (result === 'duplicate') {
          showToast('该视频已在物料库中，投稿已标记处理');
        } else {
          if (typeof showToast === 'function') showToast('✅ 已通过并写入物料列表');
        }
        await loadOnerDaily(true);
      } else if (typeof showToast === 'function') {
        showToast('🗑️ 已驳回该投稿');
      }
      await loadMediaSubmissions(true);
    } catch (e) {
      if (typeof toastError === 'function') toastError(`审核失败：${e && e.message ? e.message : '网络错误'}`);
    } finally {
      mediaSubmissionAdminState.reviewing = '';
      renderMediaSubmissions();
    }
  }





  function dailyV2ExportGlobals() {
    window.dailyToggleWatched = dailyToggleWatched;
    window.setOnerDailyNoteSort = setOnerDailyNoteSort;
    window.dailyDeleteNoteItem = dailyDeleteNoteItem;
    window.dailyToggleNoteItemEditor = dailyToggleNoteItemEditor;
    window.dailySaveStandaloneNoteInput = dailySaveStandaloneNoteInput;
    window.loadMoreOnerDaily = loadMoreOnerDaily;
    window.setupDailyYearRowCollapse = setupDailyYearRowCollapse;
    window.toggleDailyYearExpand = toggleDailyYearExpand;
    window.gotoOnerDailyPage = gotoOnerDailyPage;
    window.toggleOnerDailySelection = toggleOnerDailySelection;
    window.selectAllOnerDailyRows = selectAllOnerDailyRows;
    window.toggleOnerDailyBatchBar = toggleOnerDailyBatchBar;
    window.clearOnerDailySelection = clearOnerDailySelection;
    window.setOnerDailyBatchCategory = setOnerDailyBatchCategory;
    window.addCustomOnerDailyChannel = addCustomOnerDailyChannel;
    window.removeCustomOnerDailyChannel = removeCustomOnerDailyChannel;
    window.moveSelectedOnerDailyCategory = moveSelectedOnerDailyCategory;
    window.toggleDailyCategoryEditor = toggleDailyCategoryEditor;
    window.saveDailyRowCategory = saveDailyRowCategory;
    window.resetDailyRowCategory = resetDailyRowCategory;
    window.deleteSelectedOnerDailyRows = deleteSelectedOnerDailyRows;
    window.cleanOnerDailyIssues = cleanOnerDailyIssues;
    window.loadOnerDaily = loadOnerDaily;
    window.renderOnerDaily = renderOnerDaily;
    window.getOnerDailyRows = () => dailyState.rows.slice();
    window.loadMediaSubmissions = loadMediaSubmissions;
    window.reviewMediaSubmission = reviewMediaSubmission;
    window.openMediaSubmissionModal = openMediaSubmissionModal;
    window.closeMediaSubmissionModal = closeMediaSubmissionModal;
    window.handleMediaSubmissionLinkInput = handleMediaSubmissionLinkInput;
    window.submitMediaSubmission = submitMediaSubmission;
    window.getMediaDedupKey = getMediaDedupKey;
    window.setOnerDailyYear = setOnerDailyYear;
    window.setOnerDailyMonth = setOnerDailyMonth;
    window.handleOnerDailySearchInput = handleOnerDailySearchInput;
    window.handleOnerDailySearchKeydown = handleOnerDailySearchKeydown;
    window.handleOnerDailySearchBlur = handleOnerDailySearchBlur;
    window.handleOnerDailySearchCompositionStart = handleOnerDailySearchCompositionStart;
    window.handleOnerDailySearchCompositionEnd = handleOnerDailySearchCompositionEnd;
    window.setOnerDailyQuery = setOnerDailyQuery;
    window.resetOnerDailyFilters = resetOnerDailyFilters;
    window.toggleOnerDailySort = toggleOnerDailySort;
    window.openOnerDailyApp = openOnerDailyApp;
    window.toggleMediaTagPanel = toggleMediaTagPanel;
    window.toggleMediaTagVote = toggleMediaTagVote;
    window.setMediaTagFilter = setMediaTagFilter;
    window.toggleMediaTagFilterOpen = toggleMediaTagFilterOpen;
    window.toggleDailyRow = toggleDailyRow;
    window.toggleOnerDailyNoteTools = toggleOnerDailyNoteTools;
    window.toggleOnerDailyPreview = toggleOnerDailyPreview;
    window.playNextOnerDaily = playNextOnerDaily;
    window.resumeOnerDaily = resumeOnerDaily;
    window.importOnerDailyText = importOnerDailyText;
    window.importOnerDailyCollection = importOnerDailyCollection;
    window.confirmOnerDailyImport = confirmOnerDailyImport;
    window.clearOnerDailyImportPreview = clearOnerDailyImportPreview;
    window.dailySaveNoteInput = dailySaveNoteInput;
    window.dailyToggleNoteEditor = dailyToggleNoteEditor;
    window.dailyClearNote = dailyClearNote;
    window.toggleOnerDailyNotesOnly = toggleOnerDailyNotesOnly;
    window.openOnerDailyNotesTool = openOnerDailyNotesTool;
    window.closeOnerDailyNotesTool = closeOnerDailyNotesTool;
    window.exportOnerDailyNotes = exportOnerDailyNotes;
    window.importOnerDailyNotes = importOnerDailyNotes;
    window.copyOnerDailyExtractScript = copyOnerDailyExtractScript;
    window.scanOnerDailyIssues = scanOnerDailyIssues;
    window.exportOnerlandBackup = exportOnerlandBackup;
    window.copyDailyLink = copyDailyLink;
    window.dailyEsc = dailyEsc;
    window.dailyRowHeadKeydown = dailyRowHeadKeydown;
    window.setOnerDailyChannel = setOnerDailyChannel;
    window.setOnerDailyMember = setOnerDailyMember;
    window.toggleOnerDailyCatExpand = toggleOnerDailyCatExpand;
    window.toggleDailyFav = toggleDailyFav;
    window.toggleOnerDailyUnwatchedOnly = toggleOnerDailyUnwatchedOnly;
  }

  let dailyV2Activated = false;
  function activateDailyV2() {
    if (dailyV2Activated) return true;
    if (!dailyV2TrialEnabled()) return false;
    const section = document.getElementById('view-daily-page');
    const tpl = document.getElementById('daily-v2-page-template');
    if (!section || !tpl) return false;
    dailyV2Activated = true;
    window.__DAILY_V2_ACTIVE = true;
    const wasVisible = !section.classList.contains('hidden');
    section.className = (wasVisible ? '' : 'hidden ') + 'dt-page';
    section.innerHTML = tpl.innerHTML;
    dailyV2ExportGlobals();
    if (wasVisible) {
      try { loadOnerDaily(); } catch (e) { /* ignore */ }
    }
    return true;
  }

  document.addEventListener('DOMContentLoaded', () => {
    if (dailyV2TrialEnabled()) activateDailyV2();
  });
  document.addEventListener('click', event => {
    if (dailyV2Activated || !dailyV2TrialEnabled()) return;
    const target = event.target && event.target.closest
      ? event.target.closest('[onclick*="switchMainTab(\'daily\')"], #top-tab-daily, #bottom-tab-daily')
      : null;
    if (target) activateDailyV2();
  }, true);

  // 管理员态中途退出/锁定后：立刻回到访客旧版，避免同页残留新版结构
  const dailyV2LegacySyncAuthState = window.syncAuthState;
  if (typeof dailyV2LegacySyncAuthState === 'function') {
    window.syncAuthState = function () {
      const out = dailyV2LegacySyncAuthState.apply(this, arguments);
      try {
        if (window.__DAILY_V2_ACTIVE && !dailyV2TrialEnabled()) {
          window.location.reload();
          return out;
        }
        if (!dailyV2Activated && dailyV2TrialEnabled()) {
          const section = document.getElementById('view-daily-page');
          if (section && !section.classList.contains('hidden')) activateDailyV2();
        }
      } catch (e) { /* ignore */ }
      return out;
    };
  }

  window.isDailyV2TrialEnabled = dailyV2TrialEnabled;
  window.activateDailyV2 = activateDailyV2;
})();
