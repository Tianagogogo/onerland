/* 📰 媒体 / 平面档案
   数据源：./data/press-archive.json（只收录可溯源的杂志、画报、专访与电子刊） */
(function () {
  'use strict';

  const PRESS_DATA_URL = './data/press-archive.json';
  const PRESS_RESOURCE_BILI_URL = './data/archive-resource-bili.json';
  const PRESS_PHOTO_URL = './data/archive-photo.json';
  const PRESS_TYPES = ['杂志', '画报', '专访', '电子刊', '视频专访', '妆造舞台照'];
  const RESOURCE_ACCOUNT = 'ONER-Only资源博';
  const PRESS_MEMBERS = ['ONER', '岳岳', '木子洋', '灵超'];

  const pressArchiveState = {
    rows: [],
    loaded: false,
    loading: false,
    error: '',
    type: 'all',
    member: 'all',
    query: ''
  };

  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, ch => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[ch]));
  }

  function safeUrl(v) {
    const s = String(v || '').trim();
    return /^https?:\/\//i.test(s) ? s : '';
  }

  function formatDate(v) {
    const raw = String(v || '');
    const d = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (d) return `${d[1]}.${d[2]}.${d[3]}`;
    const m = raw.match(/^(\d{4})-(\d{2})/);
    return m ? `${m[1]}.${m[2]}` : raw;
  }

  function typeKey(row) {
    const t = String(row && row.type || '').trim();
    return t || '其他';
  }

  /* 从物料合集迁入的两类：采访/节目（并入视频专访）、妆造舞台照（图集） */
  function resourceBiliToPressRow(row) {
    const account = String(row.source_account || RESOURCE_ACCOUNT).trim() || RESOURCE_ACCOUNT;
    const url = safeUrl(row.source_url) || (row.bvid ? `https://www.bilibili.com/video/${row.bvid}` : '');
    const members = Array.isArray(row.members) && row.members.length ? row.members.map(v => String(v).trim()).filter(Boolean) : ['ONER'];
    const scope = members.length > 1 || members.includes('ONER') ? 'group' : 'personal';
    return {
      id: 'pr-rb-' + String(row.id || row.bvid || ''),
      title: String(row.title || ''),
      type: '视频专访',
      subtype: '采访 / 节目',
      publication: account,
      outlet_type: 'B站视频',
      platform: 'B站',
      duration: String(row.duration || ''),
      date: String(row.date || ''),
      scope,
      members,
      sources: url ? [{ label: `${account} · B站`, url, tier: '资源博' }] : [],
      cover_url: safeUrl(row.cover || ''),
      note: String(row.category || '').trim() === '采访/节目' ? '采访 / 节目' : '',
      video_url: url
    };
  }

  function photoToPressRow(row) {
    const photoId = String(row && row.id || '').trim();
    if (!photoId) return null;
    const members = Array.isArray(row.members) && row.members.length ? row.members.map(v => String(v).trim()).filter(Boolean) : ['ONER'];
    const picCount = Number(row.pic_count) || (Array.isArray(row.pics) ? row.pics.length : 0);
    const cover = safeUrl(row.cover) || safeUrl((Array.isArray(row.pics) && row.pics[0]) || '');
    const sourceUrl = safeUrl(row.source_url);
    return {
      id: 'pr-photo-' + photoId,
      photoId,
      title: String(row.title || '未命名图集'),
      type: '妆造舞台照',
      subtype: '图集',
      publication: RESOURCE_ACCOUNT,
      outlet_type: '微博图集',
      platform: '微博',
      date: String(row.date || ''),
      scope: String(row.scope || (members.length > 1 || members.includes('ONER') ? 'group' : 'personal')),
      members,
      sources: sourceUrl ? [{ label: `${RESOURCE_ACCOUNT} · 微博`, url: sourceUrl, tier: '资源博' }] : [],
      cover_url: cover,
      pic_count: picCount,
      note: picCount ? `${picCount} 图` : ''
    };
  }

  function fetchPressJson(url, optional) {
    return fetch(url, { cache: 'no-store' })
      .then(res => {
        if (!res.ok) throw new Error(url + ' ' + res.status);
        return res.json();
      })
      .catch(err => {
        if (!optional) throw err;
        console.warn('[press-archive] 附加数据读取失败:', url, err);
        return [];
      });
  }

  function allTypes() {
    const set = PRESS_TYPES.slice();
    pressArchiveState.rows.forEach(row => {
      const t = typeKey(row);
      if (t && !set.includes(t)) set.push(t);
    });
    return set;
  }

  function uniquePublications() {
    const set = [];
    pressArchiveState.rows.forEach(row => {
      const p = String(row.publication || '').trim();
      if (p && !set.includes(p)) set.push(p);
    });
    return set;
  }

  function matchesMember(row, member) {
    if (member === 'all') return true;
    const members = (row.members || []).map(name => String(name).trim());
    if (member === 'ONER') {
      return row.scope !== 'personal' || members.includes('ONER') || members.length > 1;
    }
    return members.includes(member);
  }

  function countsByType(type) {
    return pressArchiveState.rows.filter(row => type === 'all' || typeKey(row) === type).length;
  }

  function countsByMember(member) {
    return pressArchiveState.rows.filter(row => matchesMember(row, member)).length;
  }

  function filteredRows() {
    const q = String(pressArchiveState.query || '').trim().toLowerCase();
    return pressArchiveState.rows.filter(row => {
      if (pressArchiveState.type !== 'all' && typeKey(row) !== pressArchiveState.type) return false;
      if (!matchesMember(row, pressArchiveState.member)) return false;
      if (q) {
        const hay = [row.title, row.publication, row.outlet_type, row.platform, row.subtype, row.note, ...(row.members || [])].join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function sourcesHtml(row) {
    const sources = (row.sources || []).map(s => ({ label: String(s.label || '来源原文'), url: safeUrl(s.url), tier: String(s.tier || '') })).filter(s => s.url);
    if (!sources.length) return '';
    return `<div class="press-source-row"><span class="press-source-label">来源</span>${sources.map((s, index) => {
      const label = sources.length > 1 ? `${s.label} ${index + 1}` : s.label;
      return `<a class="press-source-link" href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(label)} ↗</a>${s.tier ? `<span class="press-source-tier">${esc(s.tier)}</span>` : ''}`;
    }).join('<span class="press-source-sep">·</span>')}</div>`;
  }

  function cardHtml(row) {
    const cover = safeUrl(row.cover_url);
    const people = (row.members || []).join(' / ') || 'ONER';
    const video = safeUrl(row.video_url);
    const isPhoto = typeKey(row) === '妆造舞台照' || !!row.photoId;
    const isVideo = !isPhoto && (typeKey(row) === '视频专访' || !!video);
    const meta = isPhoto
      ? [row.publication, row.subtype, row.pic_count ? `${row.pic_count} 图` : ''].filter(Boolean).join(' · ')
      : (isVideo
        ? [row.publication, row.outlet_type, row.platform ? `平台 ${row.platform}` : '', row.duration ? `时长 ${row.duration}` : ''].filter(Boolean).join(' · ')
        : [row.publication, row.subtype].filter(Boolean).join(' · '));
    return `<article class="press-card">
      ${cover ? `<div class="press-cover"><img src="${esc(cover)}" alt="${esc(row.title || '')}" loading="lazy" decoding="async" referrerpolicy="no-referrer"></div>` : ''}
      <div class="press-card-main">
        <div class="press-card-top">
          <span class="press-type press-type--${esc(typeKey(row))}">${esc(typeKey(row))}</span>
          <span class="press-date">${esc(formatDate(row.date))}</span>
        </div>
        <h3 class="press-title">${esc(row.title || '')}</h3>
        <div class="press-meta">${esc(meta)}</div>
        <div class="press-people">
          <span class="press-member">${esc(people)}</span>
          ${row.note ? `<span class="press-note">${esc(row.note)}</span>` : ''}
        </div>
        ${isPhoto && row.photoId ? `<div class="press-video-row"><button type="button" class="press-video-btn" onclick="openResourcePhoto('${esc(row.photoId)}')">查看图集${row.pic_count ? ` (${row.pic_count})` : ''}</button></div>` : ''}
        ${isVideo && video ? `<div class="press-video-row"><a class="press-video-btn" href="${esc(video)}" target="_blank" rel="noopener noreferrer">观看视频 ↗</a>${row.duration ? `<span class="press-video-duration">${esc(row.duration)}</span>` : ''}</div>` : ''}
        ${sourcesHtml(row)}
      </div>
    </article>`;
  }

  function renderPressArchive() {
    if (typeof canEditContent === 'function' && !canEditContent()) return;
    const host = document.getElementById('press-archive-root');
    if (!host) return;
    if (!pressArchiveState.loaded && !pressArchiveState.loading && !pressArchiveState.error) {
      loadPressArchive(false);
    }

    const types = allTypes();
    if (pressArchiveState.type !== 'all' && !types.includes(pressArchiveState.type)) pressArchiveState.type = 'all';
    if (pressArchiveState.member !== 'all' && !PRESS_MEMBERS.includes(pressArchiveState.member)) pressArchiveState.member = 'all';

    let content = '';
    if (pressArchiveState.loading && !pressArchiveState.loaded) {
      content = '<div class="press-empty">正在读取媒体 / 平面档案…</div>';
    } else if (pressArchiveState.error && !pressArchiveState.loaded) {
      content = `<div class="press-empty">${esc(pressArchiveState.error)}<br><button type="button" class="press-retry-btn" onclick="loadPressArchive(true)">重新读取</button></div>`;
    } else {
      const rows = filteredRows();
      const pubs = uniquePublications();
      content = `
        <div class="press-head">
          <span class="press-title-main">媒体 / 平面</span>
          <span class="press-stat">${pressArchiveState.rows.length} 条记录 · ${pubs.length} 个发布来源</span>
        </div>
        <div class="press-filters">
          <div class="press-filter-row">
            <span class="press-filter-label">类型</span>
            <div class="press-chip-row">
              <button type="button" class="press-chip ${pressArchiveState.type === 'all' ? 'is-active' : ''}" onclick="setPressArchiveType('all')">全部<span class="press-chip-count">${countsByType('all')}</span></button>
              ${types.map(t => `<button type="button" class="press-chip ${pressArchiveState.type === t ? 'is-active' : ''}" onclick="setPressArchiveType('${esc(t)}')">${esc(t)}<span class="press-chip-count">${countsByType(t)}</span></button>`).join('')}
            </div>
          </div>
          <div class="press-filter-row">
            <span class="press-filter-label">成员</span>
            <div class="press-chip-row">
              <button type="button" class="press-chip ${pressArchiveState.member === 'all' ? 'is-active' : ''}" onclick="setPressArchiveMember('all')">全部<span class="press-chip-count">${countsByMember('all')}</span></button>
              ${PRESS_MEMBERS.filter(m => countsByMember(m) > 0).map(m => `<button type="button" class="press-chip ${pressArchiveState.member === m ? 'is-active' : ''}" onclick="setPressArchiveMember('${esc(m)}')">${esc(m)}<span class="press-chip-count">${countsByMember(m)}</span></button>`).join('')}
            </div>
          </div>
          <label class="press-search">
            <span class="sr-only">搜索媒体 / 平面</span>
            <input type="search" class="press-search-input" placeholder="搜索刊物、标题或备注" value="${esc(pressArchiveState.query)}" oninput="handlePressArchiveSearch(this.value)">
          </label>
        </div>
        <div class="press-count">当前显示 ${rows.length} 条${rows.length !== pressArchiveState.rows.length ? ` / 共 ${pressArchiveState.rows.length} 条` : ''}</div>
        ${rows.length
          ? `<div class="press-grid">${rows.map(cardHtml).join('')}</div>`
          : '<div class="press-empty">当前筛选下没有记录，换个类型、成员或关键词试试</div>'}
      `;
    }
    host.innerHTML = `<div class="press-wrap">${content}</div>`;
  }

  function loadPressArchive(force) {
    if (pressArchiveState.loading) return;
    if (pressArchiveState.loaded && !force) return;
    pressArchiveState.loading = true;
    pressArchiveState.error = '';
    renderPressArchive();
    Promise.all([
      fetchPressJson(PRESS_DATA_URL, false),
      fetchPressJson(PRESS_RESOURCE_BILI_URL, true),
      fetchPressJson(PRESS_PHOTO_URL, true)
    ])
      .then(([pressData, resourceBili, photoData]) => {
        const pressRows = Array.isArray(pressData) ? pressData : [];
        const movedInterviews = (Array.isArray(resourceBili) ? resourceBili : [])
          .filter(row => row && String(row.category || '').trim() === '采访/节目' && row.status !== 'duplicate_media')
          .map(resourceBiliToPressRow);
        const photoRows = (Array.isArray(photoData) ? photoData : []).map(photoToPressRow).filter(Boolean);
        pressArchiveState.rows = pressRows.concat(movedInterviews, photoRows);
        pressArchiveState.rows.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
        pressArchiveState.loaded = true;
      })
      .catch(err => {
        pressArchiveState.error = '媒体 / 平面档案读取失败';
        console.error('[press-archive]', err);
      })
      .finally(() => {
        pressArchiveState.loading = false;
        renderPressArchive();
      });
  }

  function setPressArchiveType(type) {
    const next = String(type || 'all');
    pressArchiveState.type = next === 'all' || allTypes().includes(next) ? next : 'all';
    renderPressArchive();
  }

  function setPressArchiveMember(member) {
    const next = String(member || 'all');
    pressArchiveState.member = next === 'all' || PRESS_MEMBERS.includes(next) ? next : 'all';
    renderPressArchive();
  }

  function handlePressArchiveSearch(value) {
    pressArchiveState.query = String(value || '');
    renderPressArchive();
  }

  window.renderPressArchive = renderPressArchive;
  window.loadPressArchive = loadPressArchive;
  window.setPressArchiveType = setPressArchiveType;
  window.setPressArchiveMember = setPressArchiveMember;
  window.handlePressArchiveSearch = handlePressArchiveSearch;
})();
