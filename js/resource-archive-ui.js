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
    products: './data/archive-products.json',
    photo: './data/archive-photo.json'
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
    data: { awards: [], timeline: [], official: [], merch: [], products: [], photo: [] },
    loaded: false,
    loading: false,
    error: '',
    filters: {
      awards: { type: 'all', member: 'all' },
      timeline: { category: 'all', member: 'all' },
      official: { type: 'all' },
      merch: { type: 'all', member: 'all' },
      products: { category: 'all' },
      live: { member: 'all' },
      photo: { tag: 'all' },
      bili: { tag: 'all' },
      resourceBili: { category: 'all', member: 'all' }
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

  function thumbUrl(v, kind) {
    const url = safeUrl(v);
    if (!url) return '';
    if (/sinaimg\.cn\//i.test(url)) {
      return url.replace(/\/(large|mw\d+|orj\d+|thumbnail)\//i, kind === 'album' ? '/mw1024/' : '/mw690/');
    }
    if (/hdslb\.com\//i.test(url) && !/@/.test(url)) {
      return url + (kind === 'album' ? '@720w_405h_1c.webp' : '@480w_270h_1c.webp');
    }
    return url;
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
    if (state.view === 'live') return '搜索直播标题或成员';
    if (state.view === 'photo') return '搜索活动、成员或年份';
    if (state.view === 'bili') return '搜索官方 B 站标题';
    if (state.view === 'resourceBili') return '搜索标题、分类、成员或 BV 号';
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
      row.category, row.price, row.index, row.bvid, row.source_account, row.label,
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

  function photoTag(row) {
    const t = String(row && row.title || '');
    if (/音乐节|音乐季/.test(t)) return '音乐节';
    if (/晚会|盛典|之夜|春晚|跨年/.test(t)) return '晚会/盛典';
    return '';
  }

  function biliKind(row) {
    const t = String(row && (row.title || row.label) || '');
    if (/花絮|幕后/.test(t)) return '花絮';
    if (/MV|mv|舞台|直拍|现场|Live|live/.test(t)) return '舞台 / MV';
    return '';
  }

  function resourceBiliBase() {
    return (state.data.resourceBili || []).filter(row => row && row.status !== 'duplicate_media');
  }

  function liveFiltered() {
    const f = state.filters.live;
    const q = state.query.trim().toLowerCase();
    return state.data.live.filter(row => matchesMember(row, f.member) && queryMatch(row, q))
      .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
  }

  function photoFiltered() {
    const f = state.filters.photo;
    const q = state.query.trim().toLowerCase();
    return state.data.photo.filter(row => {
      const tag = String(f.tag || 'all');
      if (tag !== 'all') {
        if (/^\d{4}$/.test(tag)) {
          if (String(row.date || '').slice(0, 4) !== tag) return false;
        } else if (photoTag(row) !== tag) return false;
      }
      return queryMatch(row, q);
    }).sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
  }

  function biliFiltered() {
    const f = state.filters.bili;
    const q = state.query.trim().toLowerCase();
    return state.data.bili.filter(row => {
      const tag = String(f.tag || 'all');
      if (tag !== 'all') {
        if (/^\d{4}$/.test(tag)) {
          if (String(row.date || '').slice(0, 4) !== tag) return false;
        } else if (biliKind(row) !== tag) return false;
      }
      return queryMatch(row, q);
    }).sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
  }

  function matchesResourceBiliMember(row, member) {
    if (member === 'all') return true;
    const names = membersOf(row).filter(name => name !== 'ONER');
    if (member === 'group') return names.length === 0;
    return names.includes(member);
  }

  function resourceBiliMemberOptions(rows, activeKey) {
    return MEMBERS.map(opt => ({
      key: opt.key,
      label: opt.label,
      count: rows.filter(row => matchesResourceBiliMember(row, opt.key)).length
    })).filter((opt, index) => index === 0 || opt.count > 0 || activeKey === opt.key);
  }

  function resourceBiliFiltered() {
    const f = state.filters.resourceBili;
    const q = state.query.trim().toLowerCase();
    return resourceBiliBase().filter(row => {
      if (f.category !== 'all' && String(row.category || '').trim() !== f.category) return false;
      if (!matchesResourceBiliMember(row, f.member)) return false;
      return queryMatch(row, q);
    }).sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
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
    const fl = state.filters.live;
    if (fl.member !== 'all' && !MEMBERS.some(o => o.key === fl.member)) fl.member = 'all';
    const fph = state.filters.photo;
    if (fph.tag !== 'all') {
      const tags = new Set();
      (d.photo || []).forEach(row => {
        tags.add(String(row.date || '').slice(0, 4));
        const tag = photoTag(row); if (tag) tags.add(tag);
      });
      if (!tags.has(fph.tag)) fph.tag = 'all';
    }
    const fb = state.filters.bili;
    if (fb.tag !== 'all') {
      const tags = new Set();
      (d.bili || []).forEach(row => {
        tags.add(String(row.date || '').slice(0, 4));
        const kind = biliKind(row); if (kind) tags.add(kind);
      });
      if (!tags.has(fb.tag)) fb.tag = 'all';
    }
    const fr = state.filters.resourceBili;
    if (fr.category !== 'all' && !uniqueTypes(resourceBiliBase(), 'category').includes(fr.category)) fr.category = 'all';
    if (fr.member !== 'all' && !MEMBERS.some(o => o.key === fr.member)) fr.member = 'all';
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

  function jsArg(v) {
    return String(v == null ? '' : v).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  }

  function chipRowHtml(options, active, handler) {
    return `<div class="resource-chip-row">${options.map(opt => {
      const key = String(opt.key);
      return `<button type="button" class="resource-chip ${active === key ? 'is-active' : ''}" onclick="${handler}('${esc(jsArg(key))}')">${esc(opt.label || key)}${opt.count != null ? `<span class="resource-chip-count">${opt.count}</span>` : ''}</button>`;
    }).join('')}</div>`;
  }

  function baseChipOptions(rows, activeKey, extra) {
    const opts = [{ key: 'all', label: '全部', count: rows.length }];
    const years = Array.from(new Set(rows.map(row => String(row.date || '').slice(0, 4)).filter(Boolean))).sort((a, b) => b.localeCompare(a));
    years.forEach(year => {
      opts.push({ key: year, label: year, count: rows.filter(row => String(row.date || '').slice(0, 4) === year).length });
    });
    (extra || []).forEach(item => {
      const count = rows.filter(item.match).length;
      if (count > 0 || activeKey === item.key) opts.push({ key: item.key, label: item.label, count });
    });
    return opts;
  }

  function liveHtml() {
    normalizeFilters();
    const all = state.data.live;
    const f = state.filters.live;
    const rows = liveFiltered();
    const memberOpts = memberOptions(all, f.member);
    const videoCount = all.filter(row => row && row.video_url).length;
    return `<div class="resource-section-head">
        <span class="resource-section-title">直播录屏</span>
        <span class="resource-section-stat">${all.length} 条 · ${videoCount} 条含微博视频</span>
      </div>
      ${chipRowHtml(memberOpts, f.member, 'setResourceLiveMember')}
      <p class="resource-hint">整理自 ONER-Only资源博；点击原帖跳转微博观看，视频链接以微博原帖为准。</p>
      <div class="resource-count">当前显示 ${rows.length} 条${rows.length !== all.length ? ' / 共 ' + all.length + ' 条' : ''}</div>
      ${rows.length ? `<div class="res-live-list">${rows.map(row => {
        const url = safeUrl(row.source_url);
        const members = memberLabel(row);
        const playback = row.video_url ? '直播回放' : '微博原帖';
        return `<article class="res-live-card">
          <span class="res-live-play" aria-hidden="true"></span>
          <div class="res-live-main">
            <div class="res-live-top">
              <span class="resource-badge resource-badge--soft">${esc(members)}</span>
              <span class="resource-date">${esc(formatDate(row.date))}</span>
            </div>
            <h3 class="res-live-title">${esc(row.title || '')}</h3>
            <div class="res-live-foot">
              ${url ? `<a class="res-live-link" href="${esc(url)}" target="_blank" rel="noopener noreferrer">ONER-Only资源博 ↗</a><span>·</span>` : ''}
              <span>${esc(playback)}</span>
            </div>
          </div>
        </article>`;
      }).join('')}</div>` : '<div class="resource-empty">当前筛选下没有直播录屏，换个成员或关键词试试</div>'}`;
  }

  function photoHtml() {
    normalizeFilters();
    const all = state.data.photo;
    const f = state.filters.photo;
    const rows = photoFiltered();
    const picTotal = all.reduce((sum, row) => sum + (Number(row.pic_count) || 0), 0);
    const tagOpts = baseChipOptions(all, f.tag, [
      { key: '音乐节', label: '音乐节', match: row => photoTag(row) === '音乐节' },
      { key: '晚会/盛典', label: '晚会/盛典', match: row => photoTag(row) === '晚会/盛典' }
    ]);
    return `<div class="resource-section-head">
        <span class="resource-section-title">官方妆造 / 舞台照片</span>
        <span class="resource-section-stat">${all.length} 组 · ${picTotal} 张</span>
      </div>
      ${chipRowHtml(tagOpts, f.tag, 'setResourcePhotoTag')}
      <p class="resource-hint">官方妆造与舞台返图，按活动日期归档；点击卡片查看整组图集。</p>
      <div class="resource-count">当前显示 ${rows.length} 组${rows.length !== all.length ? ' / 共 ' + all.length + ' 组' : ''}</div>
      ${rows.length ? `<div class="res-photo-grid">${rows.map(row => {
        const cover = thumbUrl(row.cover, 'thumb');
        const id = jsArg(row.id || '');
        return `<button type="button" class="res-photo-card" onclick="openResourcePhoto('${esc(id)}')">
          ${cover ? `<img src="${esc(cover)}" alt="${esc(row.title || '')}" loading="lazy" decoding="async" referrerpolicy="no-referrer">` : ''}
          <span class="res-photo-date">${esc(formatDate(row.date))}</span>
          <span class="res-photo-count">${Number(row.pic_count) || 0} 图</span>
          <span class="res-photo-shade"><span class="res-photo-title">${esc(row.title || '')}</span></span>
        </button>`;
      }).join('')}</div>` : '<div class="resource-empty">当前筛选下没有照片，换个年份、分类或关键词试试</div>'}`;
  }

  function biliHtml() {
    normalizeFilters();
    const all = state.data.bili;
    const f = state.filters.bili;
    const rows = biliFiltered();
    const tagOpts = baseChipOptions(all, f.tag, [
      { key: '花絮', label: '花絮', match: row => biliKind(row) === '花絮' },
      { key: '舞台 / MV', label: '舞台 / MV', match: row => biliKind(row) === '舞台 / MV' }
    ]);
    const space = safeUrl((all[0] || {}).platform_url) || 'https://space.bilibili.com/172392717/video';
    return `<div class="resource-section-head">
        <span class="resource-section-title">官方 B 站</span>
        <span class="resource-section-stat">${all.length} 条更新 · 坤音娱乐「烤鸭集团」</span>
      </div>
      ${chipRowHtml(tagOpts, f.tag, 'setResourceBiliTag')}
      <p class="resource-hint">整理自 ONER-Only资源博记录的官方 B 站更新；视频发布在「烤鸭集团」官方账号。</p>
      <div class="resource-count">当前显示 ${rows.length} 条${rows.length !== all.length ? ' / 共 ' + all.length + ' 条' : ''}</div>
      ${rows.length ? `<div class="res-bili-list">${rows.map(row => {
        const cover = thumbUrl(row.cover, 'thumb');
        const source = safeUrl(row.source_url);
        const title = row.title || row.label || '';
        return `<article class="res-bili-card">
          ${cover ? `<img class="res-bili-thumb" src="${esc(cover)}" alt="${esc(title)}" loading="lazy" decoding="async" referrerpolicy="no-referrer">` : '<div class="res-bili-thumb res-bili-thumb--empty" aria-hidden="true">B 站</div>'}
          <div class="res-bili-main">
            <h3 class="res-bili-title">${source ? `<a href="${esc(source)}" target="_blank" rel="noopener noreferrer">${esc(title)}</a>` : esc(title)}</h3>
            <div class="res-bili-meta">
              <span class="res-bili-dot">官方 B 站</span><span>·</span><span>${esc(formatDate(row.date))}</span>
              ${source ? `<a class="res-bili-source" href="${esc(source)}" target="_blank" rel="noopener noreferrer">ONER-Only资源博 ↗</a>` : ''}
            </div>
          </div>
        </article>`;
      }).join('')}</div>` : '<div class="resource-empty">当前筛选下没有官方 B 站更新，换个年份或分类试试</div>'}
      <a class="res-bili-cta" href="${esc(space)}" target="_blank" rel="noopener noreferrer">去官方 B 站空间 ↗</a>`;
  }

  function resourceBiliHtml() {
    normalizeFilters();
    const base = resourceBiliBase();
    const allTotal = state.data.resourceBili.length;
    const duplicateCount = Math.max(0, allTotal - base.length);
    const f = state.filters.resourceBili;
    const rows = resourceBiliFiltered();
    const cats = uniqueTypes(base, 'category');
    const catOpts = [{ key: 'all', label: '全部', count: base.length }].concat(cats.map(c => ({
      key: c, label: c, count: base.filter(row => String(row.category || '').trim() === c).length
    })));
    const memberOpts = resourceBiliMemberOptions(base, f.member);
    return `<div class="resource-section-head">
        <span class="resource-section-title">资源博 B 站</span>
        <span class="resource-section-stat">${base.length} 条独有投稿 · 已剔除 ${duplicateCount} 条重复</span>
      </div>
      <div class="resource-filter-lines">
        <div class="resource-filter-line"><span class="resource-filter-kicker">分类</span>${chipRowHtml(catOpts, f.category, 'setResourceBiliCategory')}</div>
        <div class="resource-filter-line"><span class="resource-filter-kicker">成员</span>${chipRowHtml(memberOpts, f.member, 'setResourceBiliMember')}</div>
      </div>
      <div class="resource-filters resource-filters--search">${searchBoxHtml()}</div>
      <p class="resource-hint">来源：ONER-Only资源博；仅收录与站内官方物料不重复的独有投稿，主链接为 B 站。</p>
      <div class="resource-count">当前显示 ${rows.length} 条${rows.length !== base.length ? ' / 共 ' + base.length + ' 条' : ''}</div>
      ${rows.length ? `<div class="res-rbili-grid">${rows.map(row => {
        const cover = thumbUrl(row.cover, 'thumb');
        const url = safeUrl(row.source_url);
        const weibo = row.weibo_post && safeUrl(row.weibo_post.url);
        const title = row.title || '';
        return `<article class="res-rbili-card">
          ${url ? `<a class="res-rbili-cover" href="${esc(url)}" target="_blank" rel="noopener noreferrer">` : '<div class="res-rbili-cover">'}
            ${cover ? `<img src="${esc(cover)}" alt="${esc(title)}" loading="lazy" decoding="async" referrerpolicy="no-referrer">` : '<span class="res-rbili-noimg">资源博 B 站</span>'}
            ${row.duration ? `<span class="res-rbili-duration">${esc(row.duration)}</span>` : ''}
            <span class="res-rbili-cat">${esc(row.category || '投稿')}</span>
          ${url ? '</a>' : '</div>'}
          <div class="res-rbili-body">
            <h3 class="res-rbili-title">${url ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(title)}</a>` : esc(title)}</h3>
            <div class="res-rbili-meta">
              <span class="resource-badge resource-badge--soft">${esc(memberLabel(row))}</span>
              <span class="resource-date">${esc(formatDate(row.date))}</span>
              ${row.play ? `<span class="res-rbili-stat">${esc(row.play)} 播放</span>` : ''}
            </div>
            <div class="res-rbili-foot">
              ${url ? `<a class="res-rbili-source" href="${esc(url)}" target="_blank" rel="noopener noreferrer">ONER-Only资源博 · B 站 ↗</a>` : '<span>ONER-Only资源博</span>'}
              ${weibo ? `<span>·</span><a class="res-rbili-weibo" href="${esc(weibo)}" target="_blank" rel="noopener noreferrer">微博备份 ↗</a>` : ''}
            </div>
          </div>
        </article>`;
      }).join('')}</div>` : '<div class="resource-empty">当前筛选下没有资源博投稿，换个分类、成员或关键词试试</div>'}`;
  }

  function ensurePhotoLightbox() {
    let box = document.getElementById('resource-photo-lightbox');
    if (box) return box;
    box = document.createElement('div');
    box.id = 'resource-photo-lightbox';
    box.className = 'resource-photo-lightbox hidden';
    box.innerHTML = '<div class="resource-photo-lightbox-panel" role="dialog" aria-modal="true" aria-label="资源照片图集"></div>';
    document.body.appendChild(box);
    box.addEventListener('click', event => {
      if (event.target === box || (event.target.closest && event.target.closest('[data-resource-photo-close]'))) closeResourcePhotoLightbox();
    });
    return box;
  }

  let photoDataPromise = null;
  function loadPhotoDataForLightbox() {
    if (Array.isArray(state.data.photo) && state.data.photo.length) return Promise.resolve(state.data.photo);
    if (!photoDataPromise) {
      photoDataPromise = fetch(DATA_URLS.photo, { cache: 'no-cache' })
        .then(res => { if (!res.ok) throw new Error('photo ' + res.status); return res.json(); })
        .then(data => {
          if (Array.isArray(data)) state.data.photo = data;
          return state.data.photo || [];
        })
        .catch(err => { console.error('[resource-photo]', err); return []; })
        .finally(() => { photoDataPromise = null; });
    }
    return photoDataPromise;
  }

  function openResourcePhoto(id) {
    const key = String(id || '');
    if (!key) return;
    loadPhotoDataForLightbox().then(list => {
      const row = (list || []).find(item => String(item.id || '') === key);
      if (row) showResourcePhotoLightbox(row);
    });
  }

  function showResourcePhotoLightbox(row) {
    const box = ensurePhotoLightbox();
    const panel = box.querySelector('.resource-photo-lightbox-panel');
    const pics = (row.pics && row.pics.length ? row.pics : (row.cover ? [row.cover] : [])).map(safeUrl).filter(Boolean);
    panel.innerHTML = `<div class="resource-photo-lightbox-head">
        <div>
          <div class="resource-photo-lightbox-title">${esc(row.title || '')}</div>
          <div class="resource-photo-lightbox-sub">${esc(formatDate(row.date))} · ${pics.length} 图${(safeUrl(row.original_url) || safeUrl(row.source_url)) ? ` · <a href="${esc(safeUrl(row.original_url) || safeUrl(row.source_url))}" target="_blank" rel="noopener noreferrer">ONER官博 ↗</a>` : ''}</div>
        </div>
        <button type="button" class="resource-photo-lightbox-close" data-resource-photo-close aria-label="关闭">✕</button>
      </div>
      <div class="resource-photo-album">${pics.map(url => `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer"><img src="${esc(thumbUrl(url, 'album'))}" alt="${esc(row.title || '')}" loading="lazy" decoding="async" referrerpolicy="no-referrer"></a>`).join('')}</div>`;
    box.classList.remove('hidden');
    document.body.classList.add('travel-modal-open');
  }

  function closeResourcePhotoLightbox() {
    const box = document.getElementById('resource-photo-lightbox');
    if (box) box.classList.add('hidden');
    const archive = document.getElementById('resource-archive-modal');
    if (!archive || archive.classList.contains('hidden')) document.body.classList.remove('travel-modal-open');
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
    } else if (state.view === 'live') {
      content = liveHtml();
    } else if (state.view === 'photo') {
      content = photoHtml();
    } else if (state.view === 'bili') {
      content = biliHtml();
    } else if (state.view === 'resourceBili') {
      content = resourceBiliHtml();
    } else {
      content = awardsHtml();
    }

    body.innerHTML = `${segHtml()}<div class="resource-wrap">${content}</div>`;
    const seg = body.querySelector('.resource-view-seg');
    const alignTab = () => {
      if (!seg) return;
      const activeTab = seg.querySelector('.is-active');
      if (!activeTab) return;
      const left = activeTab.offsetLeft;
      const right = left + activeTab.offsetWidth;
      if (left < seg.scrollLeft + 4 || right > seg.scrollLeft + seg.clientWidth - 4) {
        const center = left - (seg.clientWidth - activeTab.offsetWidth) / 2;
        const maxScroll = Math.max(0, seg.scrollWidth - seg.clientWidth);
        seg.scrollLeft = Math.max(0, Math.min(center, maxScroll));
      }
    };
    alignTab();
    window.setTimeout(alignTab, 60);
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
        <div class="travel-foot">所有条目均标注来源与证据档位。</div>
      </div>
    `;
    document.body.appendChild(modal);
    modal.addEventListener('click', event => {
      if (event.target === modal || event.target.closest('[data-resource-close]')) closeResourceArchive();
    });
    document.addEventListener('keydown', event => {
      if (event.key !== 'Escape' || modal.classList.contains('hidden')) return;
      const photoBox = document.getElementById('resource-photo-lightbox');
      if (photoBox && !photoBox.classList.contains('hidden')) {
        closeResourcePhotoLightbox();
        return;
      }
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
    closeResourcePhotoLightbox();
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
  window.setResourceLiveMember = v => updateFilter('live', 'member', v);
  window.setResourcePhotoTag = v => updateFilter('photo', 'tag', v);
  window.setResourceBiliTag = v => updateFilter('bili', 'tag', v);
  window.setResourceBiliCategory = v => updateFilter('resourceBili', 'category', v);
  window.setResourceBiliMember = v => updateFilter('resourceBili', 'member', v);
  window.openResourcePhoto = openResourcePhoto;
  window.closeResourcePhotoLightbox = closeResourcePhotoLightbox;
  document.addEventListener('onerland:auth-change', () => {
    if (!(typeof canEditContent === 'function' && canEditContent())) closeResourceArchive();
  });
})();
