/* 🗂️ 资源档案：奖项认证 / 时间线 / 官方入口 / 联名限定 / 周边商品
   数据源：data/archive-awards.json / archive-timeline.json / archive-official.json / archive-merch.json / archive-products.json
   所有条目均展示来源与证据档位；品牌限定周边与团体官方周边分类型呈现。 */
(function () {
  'use strict';

  const DATA_URLS = {
    awards: './data/archive-awards.json',
    timeline: './data/archive-timeline.json',
    official: './data/archive-official.json',
    merch: './data/archive-merch.json',
    products: './data/archive-products.json'
  };
  const VIEWS = [
    { key: 'awards', label: '奖项认证' },
    { key: 'timeline', label: '时间线' },
    { key: 'official', label: '官方入口' },
    { key: 'merch', label: '联名 / 限定' },
    { key: 'products', label: '周边商品' }
  ];
  const MEMBERS = [
    { key: 'all', label: '全部' },
    { key: 'group', label: '团体' },
    { key: '岳岳', label: '岳岳' },
    { key: '木子洋', label: '木子洋' },
    { key: '灵超', label: '灵超' }
  ];

  const state = {
    view: 'awards',
    data: { awards: [], timeline: [], official: [], merch: [], products: [] },
    loaded: false,
    loading: false,
    error: '',
    filters: {
      awards: { type: 'all', member: 'all' },
      timeline: { category: 'all', member: 'all' },
      official: { type: 'all' },
      merch: { type: 'all', member: 'all' },
      products: { category: 'all' }
    },
    query: '',
    searchFocus: false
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
    if (d) return d[1] + '.' + d[2] + '.' + d[3];
    const m = raw.match(/^(\d{4})-(\d{2})/);
    return m ? m[1] + '.' + m[2] : raw;
  }

  function membersOf(row) {
    return Array.isArray(row && row.members) && row.members.length ? row.members : ['ONER'];
  }

  function memberLabel(row) {
    return membersOf(row).join(' / ');
  }

  function matchesMember(row, member) {
    if (member === 'all') return true;
    const list = membersOf(row).map(s => String(s).trim());
    if (member === 'group') return row.scope === 'group' || list.includes('ONER') || list.length > 1;
    return list.includes(member);
  }

  function sourcesHtml(row) {
    const sources = (row.sources || []).map(s => ({
      label: String(s.label || '来源原文'),
      url: safeUrl(s.url),
      tier: String(s.tier || '')
    })).filter(s => s.url);
    if (!sources.length) return '';
    return `<div class="resource-sources"><span class="resource-source-label">来源</span>${sources.map((s, index) => {
      const label = sources.length > 1 ? s.label + ' ' + (index + 1) : s.label;
      return `<a class="resource-source-link" href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(label)} ↗</a>${s.tier ? `<span class="resource-source-tier">${esc(s.tier)}</span>` : ''}`;
    }).join('<span class="resource-source-sep">·</span>')}</div>`;
  }

  function uniqueTypes(rows, key) {
    const out = [];
    rows.forEach(row => {
      const t = String((key ? row[key] : row.type) || '').trim();
      if (t && !out.includes(t)) out.push(t);
    });
    return out;
  }

  function segHtml() {
    return `<div class="nav-segment resource-view-seg" role="tablist" aria-label="资源档案视图">
      ${VIEWS.map(v => `<button type="button" role="tab" aria-selected="${state.view === v.key ? 'true' : 'false'}" class="nav-pill ${state.view === v.key ? 'is-active' : ''}" onclick="setResourceArchiveView('${v.key}')">${esc(v.label)}</button>`).join('')}
    </div>`;
  }

  function searchPlaceholder() {
    if (state.view === 'awards') return '搜索奖项、主办方或成员';
    if (state.view === 'timeline') return '搜索事件、成员或备注';
    if (state.view === 'official') return '搜索账号、平台或说明';
    if (state.view === 'products') return '搜索商品名称、分类、价格或编号';
    return '搜索周边、品牌或备注';
  }

  function searchBoxHtml() {
    return `<label class="resource-search">
      <span class="sr-only">搜索资源档案</span>
      <input type="search" class="resource-search-input" placeholder="${esc(searchPlaceholder())}" value="${esc(state.query)}" oninput="handleResourceArchiveSearch(this.value)">
    </label>`;
  }

  function filterBlock(label, options, active, handler) {
    return `<div class="brand-filter-block">
      <span class="brand-filter-label">${esc(label)}</span>
      <div class="brand-filter-row">
        ${options.map(opt => `<button type="button" class="brand-filter-chip ${active === opt.key ? 'is-active' : ''}" onclick="${handler}('${esc(opt.key)}')">${esc(opt.label)}<span class="brand-filter-count">${opt.count}</span></button>`).join('')}
      </div>
    </div>`;
  }

  function memberOptions(rows, activeKey) {
    return MEMBERS.map(opt => ({
      key: opt.key,
      label: opt.label,
      count: rows.filter(row => matchesMember(row, opt.key)).length
    })).filter((opt, index) => index === 0 || opt.count > 0);
  }

  function typeOptions(rows, key, activeKey) {
    const types = uniqueTypes(rows, key);
    return [{ key: 'all', label: '全部', count: rows.length }].concat(types.map(t => ({
      key: t,
      label: t,
      count: rows.filter(row => String((key ? row[key] : row.type) || '').trim() === t).length
    }))).filter(opt => opt.key === activeKey || opt.count > 0);
  }

  function queryMatch(row, q) {
    if (!q) return true;
    const hay = [
      row.title, row.award, row.organization, row.type, row.category,
      row.name, row.platform, row.description, row.summary, row.note,
      row.category, row.price, row.index,
      ...(row.members || [])
    ].join(' ').toLowerCase();
    return hay.includes(q);
  }

  function awardsFiltered() {
    const f = state.filters.awards;
    const q = state.query.trim().toLowerCase();
    return state.data.awards.filter(row => {
      if (f.type !== 'all' && String(row.type || '').trim() !== f.type) return false;
      if (!matchesMember(row, f.member)) return false;
      return queryMatch(row, q);
    }).sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
  }

  function timelineFiltered() {
    const f = state.filters.timeline;
    const q = state.query.trim().toLowerCase();
    return state.data.timeline.filter(row => {
      if (f.category !== 'all' && String(row.category || '').trim() !== f.category) return false;
      if (!matchesMember(row, f.member)) return false;
      return queryMatch(row, q);
    }).sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
  }

  function officialFiltered() {
    const f = state.filters.official;
    const q = state.query.trim().toLowerCase();
    return state.data.official.filter(row => {
      if (f.type !== 'all' && String(row.type || '').trim() !== f.type) return false;
      return queryMatch(row, q);
    });
  }

  function merchFiltered() {
    const f = state.filters.merch;
    const q = state.query.trim().toLowerCase();
    return state.data.merch.filter(row => {
      if (f.type !== 'all' && String(row.type || '').trim() !== f.type) return false;
      if (!matchesMember(row, f.member)) return false;
      return queryMatch(row, q);
    }).sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
  }

  function productsFiltered() {
    const f = state.filters.products;
    const q = state.query.trim().toLowerCase();
    return state.data.products.filter(row => {
      if (f.category !== 'all' && String(row.category || '').trim() !== f.category) return false;
      return queryMatch(row, q);
    });
  }

  function normalizeFilters() {
    const d = state.data;
    const fa = state.filters.awards;
    if (fa.type !== 'all' && !uniqueTypes(d.awards).includes(fa.type)) fa.type = 'all';
    if (fa.member !== 'all' && !MEMBERS.some(o => o.key === fa.member)) fa.member = 'all';
    const ft = state.filters.timeline;
    if (ft.category !== 'all' && !uniqueTypes(d.timeline, 'category').includes(ft.category)) ft.category = 'all';
    if (ft.member !== 'all' && !MEMBERS.some(o => o.key === ft.member)) ft.member = 'all';
    const fo = state.filters.official;
    if (fo.type !== 'all' && !uniqueTypes(d.official).includes(fo.type)) fo.type = 'all';
    const fm = state.filters.merch;
    if (fm.type !== 'all' && !uniqueTypes(d.merch).includes(fm.type)) fm.type = 'all';
    if (fm.member !== 'all' && !MEMBERS.some(o => o.key === fm.member)) fm.member = 'all';
    const fp = state.filters.products;
    if (fp.category !== 'all' && !uniqueTypes(d.products, 'category').includes(fp.category)) fp.category = 'all';
  }

  function awardsHtml() {
    normalizeFilters();
    const all = state.data.awards;
    const f = state.filters.awards;
    const rows = awardsFiltered();
    const memberOpts = memberOptions(all, f.member);
    const typeOpts = typeOptions(all, 'type', f.type);
    return `<div class="resource-section-head">
        <span class="resource-section-title">奖项 / 榜单 / 认证</span>
        <span class="resource-section-stat">${all.length} 条记录 · ${uniqueTypes(all).length} 类</span>
      </div>
      <div class="resource-filters">
        ${filterBlock('类型', typeOpts, f.type, 'setResourceAwardType')}
        ${filterBlock('成员', memberOpts, f.member, 'setResourceAwardMember')}
        ${searchBoxHtml()}
      </div>
      <div class="resource-count">当前显示 ${rows.length} 条${rows.length !== all.length ? ' / 共 ' + all.length + ' 条' : ''}</div>
      ${rows.length ? `<div class="resource-grid">${rows.map(row => {
        const sources = sourcesHtml(row);
        return `<article class="resource-card award-card">
          <div class="resource-card-top">
            <span class="resource-badge resource-badge--${esc(row.type || '其他')}">${esc(row.type || '荣誉')}</span>
            <span class="resource-date">${esc(formatDate(row.date))}</span>
          </div>
          <h3 class="resource-title">${esc(row.title || '')}</h3>
          <div class="resource-award">${esc(row.award || '')}</div>
          <div class="resource-org">${esc(row.organization || '')}</div>
          ${row.summary ? `<p class="resource-summary">${esc(row.summary)}</p>` : ''}
          <div class="resource-meta-line">
            <span class="resource-member">${esc(memberLabel(row))}</span>
            ${row.note ? `<span class="resource-note">${esc(row.note)}</span>` : ''}
          </div>
          ${sources}
        </article>`;
      }).join('')}</div>` : '<div class="resource-empty">当前筛选下没有奖项记录，换个类型、成员或关键词试试</div>'}`;
  }

  function timelineHtml() {
    normalizeFilters();
    const all = state.data.timeline;
    const f = state.filters.timeline;
    const rows = timelineFiltered();
    const memberOpts = memberOptions(all, f.member);
    const catOpts = typeOptions(all, 'category', f.category);
    return `<div class="resource-section-head">
        <span class="resource-section-title">时间线 / 大事记</span>
        <span class="resource-section-stat">${all.length} 条记录 · ${formatDate((all.slice().sort((a, b) => String(a.date).localeCompare(String(b.date)))[0] || {}).date)} – ${formatDate((all.slice().sort((a, b) => String(b.date).localeCompare(String(a.date)))[0] || {}).date)}</span>
      </div>
      <div class="resource-filters">
        ${filterBlock('分类', catOpts, f.category, 'setResourceTimelineCategory')}
        ${filterBlock('成员', memberOpts, f.member, 'setResourceTimelineMember')}
        ${searchBoxHtml()}
      </div>
      <div class="resource-count">当前显示 ${rows.length} 条${rows.length !== all.length ? ' / 共 ' + all.length + ' 条' : ''}</div>
      ${rows.length ? `<div class="res-timeline-list">${rows.map(row => {
        const sources = sourcesHtml(row);
        return `<article class="res-timeline-item">
          <div class="res-timeline-rail">
            <span class="res-timeline-date">${esc(formatDate(row.date))}</span>
            <span class="res-timeline-dot" aria-hidden="true"></span>
          </div>
          <div class="res-timeline-card">
            <div class="resource-card-top">
              <span class="resource-badge resource-badge--soft">${esc(row.category || '事件')}</span>
              <span class="resource-member">${esc(memberLabel(row))}</span>
            </div>
            <h3 class="resource-title">${esc(row.title || '')}</h3>
            ${row.summary ? `<p class="resource-summary">${esc(row.summary)}</p>` : ''}
            ${sources}
            ${row.note ? `<div class="resource-note resource-note--block">${esc(row.note)}</div>` : ''}
          </div>
        </article>`;
      }).join('')}</div>` : '<div class="resource-empty">当前筛选下没有时间线记录，换个分类、成员或关键词试试</div>'}`;
  }

  function officialHtml() {
    normalizeFilters();
    const all = state.data.official;
    const f = state.filters.official;
    const rows = officialFiltered();
    const typeOpts = typeOptions(all, 'type', f.type);
    return `<div class="resource-section-head">
        <span class="resource-section-title">官方账号 / 平台入口</span>
        <span class="resource-section-stat">${all.length} 个入口 · ${uniqueTypes(all).length} 类</span>
      </div>
      <div class="resource-filters">
        ${filterBlock('类型', typeOpts, f.type, 'setResourceOfficialType')}
        ${searchBoxHtml()}
      </div>
      <div class="resource-count">当前显示 ${rows.length} 条${rows.length !== all.length ? ' / 共 ' + all.length + ' 条' : ''}</div>
      ${rows.length ? `<div class="resource-grid resource-grid--official">${rows.map(row => {
        const url = safeUrl(row.url);
        const sources = sourcesHtml(row);
        return `<article class="resource-card official-card">
          <div class="resource-card-top">
            <span class="resource-badge resource-badge--platform">${esc(row.platform || '平台')}</span>
            <span class="resource-official-type">${esc(row.type || '')}</span>
          </div>
          <h3 class="resource-title">${esc(row.name || '')}</h3>
          <div class="resource-meta-line">
            <span class="resource-member">${esc(memberLabel(row))}</span>
          </div>
          ${row.description ? `<p class="resource-summary">${esc(row.description)}</p>` : ''}
          ${url
            ? `<a class="resource-visit-btn" href="${esc(url)}" target="_blank" rel="noopener noreferrer">打开主页 ↗</a>`
            : '<span class="resource-visit-note">微信内搜索小程序进入</span>'}
          ${sources}
          ${row.note ? `<div class="resource-note resource-note--block">${esc(row.note)}</div>` : ''}
        </article>`;
      }).join('')}</div>` : '<div class="resource-empty">当前筛选下没有官方入口，换个类型或关键词试试</div>'}`;
  }

  function merchHtml() {
    normalizeFilters();
    const all = state.data.merch;
    const f = state.filters.merch;
    const rows = merchFiltered();
    const memberOpts = memberOptions(all, f.member);
    const typeOpts = typeOptions(all, 'type', f.type);
    return `<div class="resource-section-head">
        <span class="resource-section-title">联名 / 限定</span>
        <span class="resource-section-stat">${all.length} 条记录 · ${uniqueTypes(all).length} 类</span>
      </div>
      <div class="resource-filters">
        ${filterBlock('类型', typeOpts, f.type, 'setResourceMerchType')}
        ${filterBlock('成员', memberOpts, f.member, 'setResourceMerchMember')}
        ${searchBoxHtml()}
      </div>
      <div class="resource-count">当前显示 ${rows.length} 条${rows.length !== all.length ? ' / 共 ' + all.length + ' 条' : ''}</div>
      ${rows.length ? `<div class="resource-grid">${rows.map(row => {
        const sources = sourcesHtml(row);
        return `<article class="resource-card merch-card">
          <div class="resource-card-top">
            <span class="resource-badge resource-badge--${esc(row.type || '其他')}">${esc(row.type || '周边')}</span>
            <span class="resource-date">${esc(formatDate(row.date))}</span>
          </div>
          <h3 class="resource-title">${esc(row.title || '')}</h3>
          <div class="resource-org">${esc(row.organization || '')}</div>
          ${row.summary ? `<p class="resource-summary">${esc(row.summary)}</p>` : ''}
          <div class="resource-meta-line">
            <span class="resource-member">${esc(memberLabel(row))}</span>
            ${row.note ? `<span class="resource-note">${esc(row.note)}</span>` : ''}
          </div>
          ${sources}
        </article>`;
      }).join('')}</div>` : '<div class="resource-empty">当前筛选下没有周边记录，换个类型、成员或关键词试试</div>'}`;
  }

  function productsHtml() {
    normalizeFilters();
    const all = state.data.products;
    const f = state.filters.products;
    const rows = productsFiltered();
    const catOpts = typeOptions(all, 'category', f.category);
    return `<div class="resource-section-head">
        <span class="resource-section-title">坤音商城周边</span>
        <span class="resource-section-stat">${all.length} 件商品 · ${uniqueTypes(all, 'category').length} 类</span>
      </div>
      <div class="resource-filters">
        ${filterBlock('分类', catOpts, f.category, 'setResourceProductCategory')}
        ${searchBoxHtml()}
      </div>
      <div class="resource-count">当前显示 ${rows.length} 件${rows.length !== all.length ? ' / 共 ' + all.length + ' 件' : ''}</div>
      ${rows.length ? `<div class="resource-product-grid">${rows.map(row => {
        const image = safeUrl(row.image);
        return `<article class="resource-product-card">
          <div class="resource-product-thumb">
            ${image ? `<img src="${esc(image)}" alt="${esc(row.name || '')}" loading="lazy" decoding="async">` : ''}
          </div>
          <div class="resource-product-body">
            <div class="resource-product-top">
              <span class="resource-product-cat">${esc(row.category || '周边')}</span>
            </div>
            <h3 class="resource-product-name">${esc(row.name || '')}</h3>
            <div class="resource-product-price">¥${esc(row.price || '')}</div>
          </div>
        </article>`;
      }).join('')}</div>`
      : '<div class="resource-empty">当前筛选下没有周边商品，换个分类或关键词试试</div>'}
      <div class="resource-products-disclaimer" id="resource-foot-disclaimer">非官方粉丝整理，数据来源坤音商城，价格以小程序为准</div>`;
  }

  function renderResourceArchive() {
    const body = document.getElementById('resource-archive-body');
    if (!body) return;
    if (!state.loaded && !state.loading && !state.error) loadResourceArchive(false);

    let content = '';
    if (state.loading && !state.loaded) {
      content = '<div class="resource-empty">正在读取资源档案…</div>';
    } else if (state.error && !state.loaded) {
      content = `<div class="resource-empty">${esc(state.error)}<br><button type="button" class="resource-retry-btn" onclick="loadResourceArchive(true)">重新读取</button></div>`;
    } else if (state.view === 'timeline') {
      content = timelineHtml();
    } else if (state.view === 'official') {
      content = officialHtml();
    } else if (state.view === 'merch') {
      content = merchHtml();
    } else if (state.view === 'products') {
      content = productsHtml();
    } else {
      content = awardsHtml();
    }

    body.innerHTML = `${segHtml()}<div class="resource-wrap">${content}</div>`;
    if (state.searchFocus) {
      state.searchFocus = false;
      const input = body.querySelector('.resource-search-input');
      if (input) {
        input.focus();
        try { input.setSelectionRange(input.value.length, input.value.length); } catch (e) { /* ignore */ }
      }
    }
    try { if (typeof refreshSegmentedThumbs === 'function') setTimeout(refreshSegmentedThumbs, 30); } catch (e) { /* ignore */ }
  }

  function loadResourceArchive(force) {
    if (state.loading) return;
    if (state.loaded && !force) return;
    state.loading = true;
    state.error = '';
    renderResourceArchive();
    const keys = Object.keys(DATA_URLS);
    Promise.all(keys.map(key => fetch(DATA_URLS[key], { cache: 'no-store' }).then(res => {
      if (!res.ok) throw new Error(key + ' 读取失败');
      return res.json();
    }).then(data => [key, Array.isArray(data) ? data : []])))
      .then(pairs => {
        pairs.forEach(pair => { state.data[pair[0]] = pair[1]; });
        state.loaded = true;
      })
      .catch(err => {
        state.error = '资源档案读取失败';
        console.error('[resource-archive]', err);
      })
      .finally(() => {
        state.loading = false;
        renderResourceArchive();
      });
  }

  function ensureResourceModal() {
    let modal = document.getElementById('resource-archive-modal');
    if (modal) return modal;
    modal = document.createElement('div');
    modal.id = 'resource-archive-modal';
    modal.className = 'travel-modal brand-modal resource-modal hidden';
    modal.innerHTML = `
      <div class="travel-shell brand-shell resource-shell" role="dialog" aria-modal="true" aria-label="资源档案">
        <div class="travel-head">
          <div class="travel-title-wrap">
            <div class="travel-title">资源档案</div>
            <div class="travel-sub">奖项认证 · 时间线 · 官方入口 · 联名限定 · 周边商品</div>
          </div>
          <button type="button" class="travel-close" data-resource-close aria-label="关闭">✕</button>
        </div>
        <div class="travel-body brand-modal-body" id="resource-archive-body"></div>
        <div class="travel-foot">所有条目均标注来源与证据档位；品牌限定周边属于品牌合作物料，与团体官方周边分类型呈现。</div>
      </div>
    `;
    document.body.appendChild(modal);
    modal.addEventListener('click', event => {
      if (event.target === modal || event.target.closest('[data-resource-close]')) closeResourceArchive();
    });
    document.addEventListener('keydown', event => {
      if (event.key !== 'Escape' || modal.classList.contains('hidden')) return;
      if (document.getElementById('chant-image-modal')) return;
      closeResourceArchive();
    }, true);
    return modal;
  }

  function openResourceArchive(view) {
    if (!(typeof canEditContent === 'function' && canEditContent())) return;
    const modal = ensureResourceModal();
    if (VIEWS.some(v => v.key === view)) state.view = view;
    state.query = '';
    modal.classList.remove('hidden');
    document.body.classList.add('travel-modal-open');
    renderResourceArchive();
    loadResourceArchive(false);
    const body = modal.querySelector('#resource-archive-body');
    if (body) body.scrollTop = 0;
  }

  function closeResourceArchive() {
    const modal = document.getElementById('resource-archive-modal');
    if (modal) modal.classList.add('hidden');
    if (!document.querySelector('.travel-modal:not(.hidden)')) {
      document.body.classList.remove('travel-modal-open');
    }
  }

  function setResourceArchiveView(view) {
    if (!VIEWS.some(v => v.key === view)) return;
    state.view = view;
    state.query = '';
    renderResourceArchive();
    const body = document.getElementById('resource-archive-body');
    if (body) body.scrollTop = 0;
  }

  function handleResourceArchiveSearch(value) {
    state.query = String(value || '');
    state.searchFocus = true;
    renderResourceArchive();
  }

  function updateFilter(section, key, value) {
    const f = state.filters[section];
    if (!f || !(key in f)) return;
    f[key] = value;
    state.query = '';
    renderResourceArchive();
  }

  window.renderResourceArchive = renderResourceArchive;
  window.loadResourceArchive = loadResourceArchive;
  window.openResourceArchive = openResourceArchive;
  window.closeResourceArchive = closeResourceArchive;
  window.setResourceArchiveView = setResourceArchiveView;
  window.handleResourceArchiveSearch = handleResourceArchiveSearch;
  window.setResourceAwardType = v => updateFilter('awards', 'type', v);
  window.setResourceAwardMember = v => updateFilter('awards', 'member', v);
  window.setResourceTimelineCategory = v => updateFilter('timeline', 'category', v);
  window.setResourceTimelineMember = v => updateFilter('timeline', 'member', v);
  window.setResourceOfficialType = v => updateFilter('official', 'type', v);
  window.setResourceMerchType = v => updateFilter('merch', 'type', v);
  window.setResourceMerchMember = v => updateFilter('merch', 'member', v);
  window.setResourceProductCategory = v => updateFilter('products', 'category', v);
  document.addEventListener('onerland:auth-change', () => {
    if (!(typeof canEditContent === 'function' && canEditContent())) closeResourceArchive();
  });
})();
