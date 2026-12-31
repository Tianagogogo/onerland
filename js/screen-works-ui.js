/* 🎬 影视资源：ONER 团体与成员参演的综艺 / 电视剧 / 电影 / 短剧
   独立于演出场次表，挂在作品页「作品」顶部分段下的「影视」Tab。数据源：./data/screen-works.json */
(function () {
  'use strict';

  const SCREEN_WORKS_URL = './data/screen-works.json';
  const SCREEN_TYPES = [
    { key: 'all', label: '全部' },
    { key: 'variety', label: '综艺' },
    { key: 'tv', label: '电视剧' },
    { key: 'movie', label: '电影' },
    { key: 'short', label: '短剧' }
  ];
  const SCREEN_MEMBERS = ['岳岳', '木子洋', '灵超'];
  const SCREEN_CATEGORY_LABEL = { variety: '综艺', tv: '电视剧', movie: '电影', short: '短剧' };

  const screenWorksState = {
    rows: [],
    loaded: false,
    loading: false,
    error: '',
    type: 'all',
    member: 'all'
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

  function byType(row) {
    return screenWorksState.type === 'all' || row.category === screenWorksState.type;
  }

  function matchesMember(row, member) {
    if (member === 'all') return true;
    if (member === 'group') return Boolean(row.group);
    if (row.group) return false;
    return Array.isArray(row.members) && row.members.includes(member);
  }

  function byMember(row) {
    return matchesMember(row, screenWorksState.member);
  }

  function filteredRows() {
    return screenWorksState.rows.filter(row => byType(row) && byMember(row));
  }

  function countForMember(member) {
    return screenWorksState.rows.filter(row => byType(row) && matchesMember(row, member)).length;
  }

  function loadScreenWorks(force) {
    if (screenWorksState.loading) return;
    if (screenWorksState.loaded && !force) return;
    screenWorksState.loading = true;
    screenWorksState.error = '';
    fetch(SCREEN_WORKS_URL, { cache: 'no-store' })
      .then(res => {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then(list => {
        screenWorksState.rows = Array.isArray(list) ? list : [];
        screenWorksState.loaded = true;
      })
      .catch(err => {
        screenWorksState.error = '影视资源读取失败：' + (err && err.message ? err.message : '请稍后重试');
      })
      .finally(() => {
        screenWorksState.loading = false;
        renderScreenWorks();
      });
  }

  function platformLabel(v) {
    const raw = String(v || '').trim().replace(/\s*搜索$/, '').replace(/\/$/, '');
    return raw || '平台待核实';
  }

  function cardHtml(row) {
    const url = safeUrl(row.url);
    const extras = (Array.isArray(row.extras) ? row.extras : []).map(safeUrl).filter(Boolean);
    const cat = String(row.category || 'variety');
    const pending = row.status === 'pending' || !url;
    return `<article class="film-card" data-film-id="${esc(row.id)}">
      <div class="film-card-top">
        <span class="film-cat film-cat--${esc(cat)}">${esc(SCREEN_CATEGORY_LABEL[cat] || '影视')}</span>
        <span class="film-year">${esc(row.year || '')}</span>
      </div>
      <h3 class="film-title">${esc(row.title || '')}</h3>
      <p class="film-part"><span class="film-part-label">参演</span>${esc(row.participants || '')}</p>
      ${extras.length ? `<div class="film-extras">
        <span class="film-extras-label">预告 / 花絮</span>
        ${extras.map((link, idx) => `<a class="film-extra-link" href="${esc(link)}" target="_blank" rel="noopener noreferrer">花絮 ${idx + 1}</a>`).join('')}
      </div>` : ''}
      <div class="film-card-foot">
        <span class="film-platform">${esc(platformLabel(row.platform))}</span>
        ${pending
          ? '<span class="film-link is-pending">直链待补</span>'
          : `<a class="film-link" href="${esc(url)}" target="_blank" rel="noopener noreferrer">去平台看<span class="link-arrow">↗</span></a>`}
      </div>
    </article>`;
  }

  function renderScreenWorks() {
    if (typeof canEditContent === 'function' && !canEditContent()) return;
    const pane = document.getElementById('shows-pane-screen');
    if (!pane) return;
    if (!screenWorksState.loaded && !screenWorksState.loading && !screenWorksState.error) {
      loadScreenWorks(false);
    }

    const typeSeg = document.getElementById('film-type-seg');
    if (typeSeg) {
      typeSeg.querySelectorAll('[data-film-type]').forEach(btn => {
        const active = btn.getAttribute('data-film-type') === screenWorksState.type;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-selected', active ? 'true' : 'false');
      });
    }

    const memberBox = document.getElementById('film-member-chips');
    if (memberBox) {
      const options = [{ key: 'all', label: '全部' }, { key: 'group', label: '团体' }].concat(SCREEN_MEMBERS.map(name => ({ key: name, label: name })));
      memberBox.innerHTML = options.map(opt => {
        const active = screenWorksState.member === opt.key;
        return `<button type="button" class="film-chip ${active ? 'is-active' : ''}" data-film-member="${esc(opt.key)}" onclick="setScreenWorkMember('${esc(opt.key)}')">${esc(opt.label)}<span class="film-chip-count">${countForMember(opt.key)}</span></button>`;
      }).join('');
    }

    const countEl = document.getElementById('film-count');
    const grid = document.getElementById('screen-works-grid');
    if (!grid) return;

    if (screenWorksState.loading && !screenWorksState.loaded) {
      if (countEl) countEl.textContent = '正在读取影视资源…';
      grid.innerHTML = '<div class="film-empty">⏳ 正在读取影视资源…</div>';
      return;
    }
    if (screenWorksState.error && !screenWorksState.loaded) {
      if (countEl) countEl.textContent = '';
      grid.innerHTML = `<div class="film-empty">${esc(screenWorksState.error)}<br><button type="button" class="film-retry-btn" onclick="loadScreenWorks(true)">重新读取</button></div>`;
      return;
    }

    const rows = filteredRows();
    if (countEl) {
      const suffix = (screenWorksState.type !== 'all' || screenWorksState.member !== 'all') ? ` · 共 ${screenWorksState.rows.length} 部` : '';
      countEl.textContent = `当前显示 ${rows.length} 部${suffix}`;
    }
    grid.innerHTML = rows.length
      ? rows.map(cardHtml).join('')
      : '<div class="film-empty">当前筛选下没有影视资源</div>';

    try { if (typeof refreshSegmentedThumbs === 'function') setTimeout(refreshSegmentedThumbs, 30); } catch (e) { /* ignore */ }
  }

  function setScreenWorkType(type) {
    const next = SCREEN_TYPES.some(t => t.key === type) ? type : 'all';
    screenWorksState.type = next;
    renderScreenWorks();
  }

  function setScreenWorkMember(member) {
    const next = member === 'all' || member === 'group' || SCREEN_MEMBERS.includes(member) ? member : 'all';
    screenWorksState.member = next;
    renderScreenWorks();
  }

  window.loadScreenWorks = loadScreenWorks;
  window.renderScreenWorks = renderScreenWorks;
  window.setScreenWorkType = setScreenWorkType;
  window.setScreenWorkMember = setScreenWorkMember;
})();
