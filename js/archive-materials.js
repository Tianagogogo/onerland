/* 资源博内容并入物料页：只读静态数据，不写云端、不污染原有小日常数据 */
(function () {
  'use strict';

  const URLS = {
    resourceBili: './data/archive-resource-bili.json?v=20261231_1645',
    live: './data/archive-live.json?v=20261231_1738',
    bili: './data/archive-bili.json?v=20261231_1738',
    press: './data/press-archive.json?v=20261231_1805',
    dailyFallback: './assets/daily_fallback.json'
  };
  let cachePromise = null;

  function normTitle(value) {
    return String(value || '')
      .replace(/小日常一则|小日常/gi, '')
      .replace(/@?\s*qinsent/gi, '')
      .replace(/b站更新啦|b站更新|快去app内一键三连吧|一键三连/gi, '')
      .replace(/[^\u4e00-\u9fa50-9a-z]/gi, '')
      .toLowerCase();
  }

  function rawTitleKey(value) {
    return String(value || '').replace(/\s+/g, '').toLowerCase();
  }

  function bigramDice(a, b) {
    if (a === b) return 1;
    if (a.length < 2 || b.length < 2) return 0;
    const map = new Map();
    for (let i = 0; i < a.length - 1; i++) {
      const g = a.slice(i, i + 2);
      map.set(g, (map.get(g) || 0) + 1);
    }
    let hit = 0;
    for (let i = 0; i < b.length - 1; i++) {
      const g = b.slice(i, i + 2);
      const n = map.get(g) || 0;
      if (n > 0) {
        hit++;
        map.set(g, n - 1);
      }
    }
    return (2 * hit) / ((a.length - 1) + (b.length - 1));
  }

  function dayDiff(a, b) {
    const da = Date.parse(String(a || '').slice(0, 10));
    const db = Date.parse(String(b || '').slice(0, 10));
    if (!Number.isFinite(da) || !Number.isFinite(db)) return Infinity;
    return Math.abs(da - db) / 86400000;
  }

  const ALIAS_RULES = [
    [/六周年|出道六年/, /六周年|出道六年/, 7],
    [/中秋/, /中秋/, 7],
    [/水果捞/, /水果捞/, 7],
    [/罗蒙环球乐园/, /罗蒙环球乐园/, Infinity],
    [/太湖湾/, /太湖湾/, 7],
    [/木子洋.*生日快乐|生日快乐.*木子洋/, /木子洋.*生日快乐|生日快乐.*木子洋/, 7],
    [/方言/, /方言/, 7],
    [/国庆劳动/, /国庆劳动/, 7],
    [/椰壳粉/, /黑脸|椰壳粉/, 7]
  ];

  function titleInLibrary(titleText, date, refs) {
    const t = normTitle(titleText);
    if (!t) return false;
    for (const [srcRe, refRe, dayRange] of ALIAS_RULES) {
      if (!srcRe.test(t)) continue;
      const pool = dayRange === Infinity ? refs : refs.filter(ref => dayDiff(ref.episode_date, date) <= dayRange);
      if (pool.some(ref => refRe.test(normTitle(ref.title)))) return true;
    }
    if (t === 'mv更新') {
      return refs.some(ref => String(ref.category || '') === 'MV' && dayDiff(ref.episode_date, date) <= 1);
    }
    for (const ref of refs) {
      const bt = normTitle(ref.title);
      if (!bt) continue;
      if (bt === t) return true;
      if (Math.min(t.length, bt.length) >= 4 && (t.includes(bt) || bt.includes(t))) return true;
      if (bigramDice(t, bt) >= 0.78) return true;
    }
    return false;
  }

  function readJson(url) {
    return fetch(url, { cache: 'force-cache' })
      .then(res => {
        if (!res.ok) throw new Error(url + ' ' + res.status);
        return res.json();
      })
      .then(data => (Array.isArray(data) ? data : []));
  }

  function durationToSec(value) {
    const parts = String(value || '').trim().split(':').map(n => Number(n) || 0);
    if (!parts.length) return 0;
    return parts.reduce((sum, n) => sum * 60 + n, 0);
  }

  function loadArchiveRaw() {
    if (!cachePromise) {
      cachePromise = Promise.all([
        readJson(URLS.resourceBili),
        readJson(URLS.live),
        readJson(URLS.bili),
        readJson(URLS.press).catch(() => []),
        readJson(URLS.dailyFallback).catch(() => [])
      ]).then(([resourceBili, live, bili, press, dailyFallback]) => ({ resourceBili, live, bili, press, dailyFallback }));
    }
    return cachePromise;
  }

  window.mergeArchiveMaterialRows = async function (baseRows) {
    const base = Array.isArray(baseRows) ? baseRows : [];
    let raw;
    try {
      raw = await loadArchiveRaw();
    } catch (e) {
      console.warn('[archive-materials] 读取资源博物料失败:', e);
      return base;
    }

    const seenBvid = new Set();
    const seenTitle = new Set();
    const out = base.slice();
    const libraryRefs = base.concat(raw.dailyFallback || []);
    base.forEach(row => {
      const bvid = String(row && row.bvid || '').toUpperCase();
      if (bvid) seenBvid.add(bvid);
      const title = normTitle(row && row.title);
      if (title) seenTitle.add(title);
    });

    // 旧的「采访/节目」统一按内容拆为「采访/专访」与「节目/花絮」（妆造舞台照仍在媒体 / 平面）
    const resourceRows = raw.resourceBili.filter(row => row && row.status !== 'duplicate_media');
    const resourceWeiboIds = new Set();
    resourceRows.forEach(row => {
      const postId = String(row && row.weibo_post && row.weibo_post.post_id || '');
      if (postId) resourceWeiboIds.add(postId);
    });

    resourceRows.forEach(row => {
      const bvid = String(row.bvid || '').toUpperCase();
      if (!bvid || seenBvid.has(bvid)) return;
      seenBvid.add(bvid);
      const title = normTitle(row.title);
      if (title) seenTitle.add(title);
      let category = String(row.category || '日常短视频').trim() || '日常短视频';
      if (category === '采访/节目') category = '节目/花絮';
      out.push({
        id: row.id || 'rbili-' + row.bvid,
        category,
        title: String(row.title || ''),
        members: Array.isArray(row.members) ? row.members : [],
        bvid: row.bvid,
        page_num: 1,
        start_sec: 0,
        episode_date: row.date || '',
        episode_note: '',
        sort_order: 0,
        created_at: row.datetime || row.date || '',
        source: row.source_account || 'ONER-Only资源博',
        source_kind: 'bilibili',
        source_url: row.source_url || '',
        cover_url: row.cover || '',
        duration_sec: Number(row.duration_sec) || 0,
        static_import: true
      });
    });

    raw.live.forEach(row => {
      if (!row) return;
      const postId = (String(row.source_url || '').match(/detail\/(\d+)/) || [])[1] || '';
      if (postId && resourceWeiboIds.has(postId)) return;
      const title = normTitle(row.title);
      if (title && seenTitle.has(title)) return;
      if (title) seenTitle.add(title);
      out.push({
        id: row.id || 'live-' + postId,
        category: '直播录屏',
        title: String(row.title || ''),
        members: Array.isArray(row.members) ? row.members : [],
        bvid: '',
        page_num: 1,
        start_sec: 0,
        episode_date: row.date || '',
        episode_note: '',
        sort_order: 0,
        created_at: row.date || '',
        source: row.source_account || 'ONER-Only资源博',
        source_kind: 'weibo',
        source_url: row.source_url || '',
        video_url: row.video_url || '',
        cover_url: row.cover || '',
        duration_sec: 0,
        static_import: true
      });
    });

    raw.bili.forEach(row => {
      if (!row) return;
      const titleText = String(row.title || row.label || '');
      const title = normTitle(titleText);
      const titleKey = title || rawTitleKey(titleText);
      if (titleKey && seenTitle.has(titleKey)) return;
      if (titleInLibrary(titleText, row.date || '', libraryRefs)) return;
      // ONER 官号内容不入站；未匹配条目里只保留第三方官方账号的《向前冲》预告
      if (!/向前冲/.test(titleText)) return;
      if (titleKey) seenTitle.add(titleKey);
      out.push({
        id: row.id || 'bili-' + (row.date || ''),
        category: '官方 B 站',
        title: titleText,
        bvid: '',
        page_num: 1,
        start_sec: 0,
        episode_date: row.date || '',
        episode_note: '',
        sort_order: 0,
        created_at: row.date || '',
        source: row.source_account || 'ONER-Only资源博',
        source_kind: 'weibo',
        source_url: row.source_url || '',
        cover_url: row.cover || '',
        duration_sec: 0,
        static_import: true
      });
    });

    // 原媒体 / 平面的 38 条视频专访迁回物料合集，归入「采访/专访」
    (raw.press || []).forEach(row => {
      if (!row || String(row.type || '').trim() !== '视频专访') return;
      const titleText = String(row.title || row.label || '');
      const title = normTitle(titleText);
      if (title && seenTitle.has(title)) return;
      if (title) seenTitle.add(title);
      const sourceList = (Array.isArray(row.sources) ? row.sources : []).filter(item => item && item.url);
      const firstSource = sourceList[0] || {};
      const videoUrl = String(row.video_url || '').trim() || String(firstSource.url || '').trim();
      const sourceName = String(row.publication || firstSource.label || '媒体专访').trim();
      out.push({
        id: 'press-' + String(row.id || row.date || titleText).trim(),
        category: '采访/专访',
        title: titleText,
        members: Array.isArray(row.members) ? row.members : [],
        bvid: '',
        page_num: 1,
        start_sec: 0,
        episode_date: row.date || '',
        episode_note: '',
        sort_order: 0,
        created_at: row.date || '',
        source: sourceName,
        source_kind: 'press_video',
        source_url: String(firstSource.url || videoUrl || '').trim(),
        video_url: videoUrl,
        cover_url: row.cover_url || '',
        duration_sec: durationToSec(row.duration),
        static_import: true
      });
    });

    const categoryOrder = ['直播录屏', '日常短视频', '舞台现场', '音乐/翻唱', '影视短剧', '商务/品牌', '采访/专访', '节目/花絮', '官方 B 站'];
    const imported = out.slice(base.length).sort((a, b) => {
      const ai = categoryOrder.indexOf(a.category);
      const bi = categoryOrder.indexOf(b.category);
      const rank = (ai < 0 ? 99 : ai) - (bi < 0 ? 99 : bi);
      if (rank) return rank;
      return String(b.episode_date || '').localeCompare(String(a.episode_date || ''));
    });
    out.splice(base.length, imported.length, ...imported);
    return out;
  };
})();
