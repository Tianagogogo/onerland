/* 🌱 商务档案 · 公益 / 大使
   数据源：./data/brand-welfare.json（只收录可溯源的公益机构公告 / 官方活动报道） */
(function () {
  'use strict';

  const WELFARE_DATA_URL = './data/brand-welfare.json';
  const WELFARE_MEMBERS = [
    { key: 'all', label: '全部' },
    { key: 'group', label: '团体' },
    { key: '岳岳', label: '岳岳' },
    { key: '木子洋', label: '木子洋' },
    { key: '灵超', label: '灵超' }
  ];
  const WELFARE_TYPES = ['公益大使', '公益项目', '公益参与'];

  const brandWelfareState = {
    rows: [],
    loaded: false,
    loading: false,
    error: '',
    member: 'all',
    type: 'all'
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

  function rowType(row) {
    return String(row && row.type || '公益参与').trim();
  }

  function rowMembers(row) {
    return Array.isArray(row && row.members) && row.members.length ? row.members : ['ONER'];
  }

  function memberLabel(row) {
    const members = rowMembers(row);
    if (row && row.scope === 'group' && (members.includes('ONER') || members.length > 1)) return '全员';
    return members.join(' / ');
  }

  function memberColor(row) {
    const colors = (typeof ARTIST_COLORS !== 'undefined' && ARTIST_COLORS) || {};
    const oner = colors['ONER'] || { bg: 'linear-gradient(135deg, #DD0514 0%, #8D0D0E 100%)', hex: '#DD0514' };
    if (row && row.scope === 'group') return { bg: oner.bg || oner.hex, hex: oner.hex || '#DD0514' };
    const names = rowMembers(row).filter(name => name && name !== 'ONER');
    if (!names.length) return { bg: oner.bg || oner.hex, hex: oner.hex || '#DD0514' };
    if (typeof brandCategoryColor === 'function') return brandCategoryColor(names.join('、'));
    const item = colors[names[0]] || oner;
    return { bg: item.bg || item.hex || oner.bg, hex: item.hex || oner.hex || '#DD0514' };
  }

  function matchesMember(row, member) {
    if (member === 'all') return true;
    const members = rowMembers(row).map(s => String(s).trim());
    if (member === 'group') return row.scope === 'group' || members.includes('ONER') || members.length > 1;
    return members.includes(member);
  }

  function countsByMember(member) {
    return brandWelfareState.rows.filter(row => matchesMember(row, member)).length;
  }

  function countsByType(type) {
    return brandWelfareState.rows.filter(row => type === 'all' || rowType(row) === type).length;
  }

  function allTypes() {
    const present = [];
    WELFARE_TYPES.forEach(t => {
      if (brandWelfareState.rows.some(row => rowType(row) === t)) present.push(t);
    });
    brandWelfareState.rows.forEach(row => {
      const t = rowType(row);
      if (t && !present.includes(t)) present.push(t);
    });
    return present;
  }

  function filteredRows() {
    return brandWelfareState.rows.filter(row => {
      if (!matchesMember(row, brandWelfareState.member)) return false;
      if (brandWelfareState.type !== 'all' && rowType(row) !== brandWelfareState.type) return false;
      return true;
    });
  }

  function sourcesHtml(row) {
    const sources = (row.sources || []).map(s => ({
      label: String(s.label || '来源原文'),
      url: safeUrl(s.url),
      tier: String(s.tier || '')
    })).filter(s => s.url);
    if (!sources.length) return '';
    return `<div class="welfare-sources"><span class="welfare-source-label">来源</span>${sources.map((s, index) => {
      const label = sources.length > 1 ? `${s.label} ${index + 1}` : s.label;
      return `<a class="welfare-source-link" href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(label)} ↗</a>${s.tier ? `<span class="welfare-source-tier">${esc(s.tier)}</span>` : ''}`;
    }).join('<span class="welfare-source-sep">·</span>')}</div>`;
  }

  function cardHtml(row) {
    const poster = safeUrl(row.poster_url);
    const period = String(row.period_text || '').trim();
    const color = memberColor(row);
    return `<article class="welfare-card">
      ${poster ? `<a class="welfare-poster" href="${esc(poster)}" target="_blank" rel="noopener noreferrer"><img src="${esc(poster)}" alt="${esc(row.title || '')}" loading="lazy" decoding="async"></a>` : ''}
      <div class="welfare-rail">
        <span class="welfare-date">${esc(formatDate(row.date))}</span>
        <span class="welfare-dot" aria-hidden="true" style="background:${esc(color.hex)};box-shadow:0 0 0 3px color-mix(in srgb, ${esc(color.hex)} 12%, transparent)"></span>
      </div>
      <div class="welfare-content">
        <div class="welfare-top">
          <span class="welfare-badge welfare-member" style="background:${esc(color.bg)}">${esc(memberLabel(row))}</span>
          <span class="welfare-badge welfare-type">${esc(rowType(row))}</span>
          ${period ? `<span class="welfare-period">${esc(period)}</span>` : ''}
        </div>
        <h3 class="welfare-title">${esc(row.title || '')}</h3>
        <div class="welfare-org">${esc(row.organization || '')}${row.role ? `<span class="welfare-role"> · ${esc(row.role)}</span>` : ''}</div>
        ${row.summary ? `<p class="welfare-summary">${esc(row.summary)}</p>` : ''}
        ${sourcesHtml(row)}
        ${row.note ? `<div class="welfare-note">${esc(row.note)}</div>` : ''}
      </div>
    </article>`;
  }

  function renderBrandWelfarePage() {
    const body = document.getElementById('brand-modal-body');
    if (!body) return;
    if (!brandWelfareState.loaded && !brandWelfareState.loading && !brandWelfareState.error) {
      loadBrandWelfare(false);
    }

    const seg = typeof brandViewSegHtml === 'function' ? brandViewSegHtml() : '';
    const types = allTypes();
    if (brandWelfareState.type !== 'all' && !types.includes(brandWelfareState.type)) brandWelfareState.type = 'all';
    if (brandWelfareState.member !== 'all' && !WELFARE_MEMBERS.some(o => o.key === brandWelfareState.member)) brandWelfareState.member = 'all';

    let content = '';
    if (brandWelfareState.loading && !brandWelfareState.loaded) {
      content = '<div class="brand-empty">正在读取公益 / 大使档案…</div>';
    } else if (brandWelfareState.error && !brandWelfareState.loaded) {
      content = `<div class="brand-empty">${esc(brandWelfareState.error)}<br><button type="button" class="brand-mini-btn" onclick="loadBrandWelfare(true)">重新读取</button></div>`;
    } else {
      const rows = filteredRows();
      content = `
        <div class="welfare-head">
          <span class="welfare-head-title">公益 / 大使</span>
          <span class="welfare-stat">${brandWelfareState.rows.length} 条记录 · ${brandWelfareState.rows.length ? allTypes().length : 0} 类</span>
        </div>
        <div class="welfare-filters">
          <div class="brand-filter-block">
            <span class="brand-filter-label">成员</span>
            <div class="brand-filter-row">
              ${WELFARE_MEMBERS.map(opt => `<button type="button" class="brand-filter-chip ${brandWelfareState.member === opt.key ? 'is-active' : ''}" onclick="setBrandWelfareMember('${esc(opt.key)}')">${esc(opt.label)}<span class="brand-filter-count">${countsByMember(opt.key)}</span></button>`).join('')}
            </div>
          </div>
          <div class="brand-filter-block">
            <span class="brand-filter-label">类型</span>
            <div class="brand-filter-row">
              <button type="button" class="brand-filter-chip ${brandWelfareState.type === 'all' ? 'is-active' : ''}" onclick="setBrandWelfareType('all')">全部<span class="brand-filter-count">${countsByType('all')}</span></button>
              ${types.map(t => `<button type="button" class="brand-filter-chip ${brandWelfareState.type === t ? 'is-active' : ''}" onclick="setBrandWelfareType('${esc(t)}')">${esc(t)}<span class="brand-filter-count">${countsByType(t)}</span></button>`).join('')}
            </div>
          </div>
        </div>
        <div class="welfare-count">当前显示 ${rows.length} 条${rows.length !== brandWelfareState.rows.length ? ` / 共 ${brandWelfareState.rows.length} 条` : ''}</div>
        ${rows.length
          ? `<div class="welfare-list">${rows.map(cardHtml).join('')}</div>`
          : '<div class="brand-empty">当前筛选下没有公益 / 大使记录，换个成员或类型试试</div>'}
      `;
    }

    body.innerHTML = `${seg}<div class="welfare-wrap">${content}</div>`;
    try { if (typeof refreshSegmentedThumbs === 'function') setTimeout(refreshSegmentedThumbs, 30); } catch (e) { /* ignore */ }
  }

  function loadBrandWelfare(force) {
    if (brandWelfareState.loading) return;
    if (brandWelfareState.loaded && !force) return;
    brandWelfareState.loading = true;
    brandWelfareState.error = '';
    renderBrandWelfarePage();
    fetch(WELFARE_DATA_URL, { cache: 'no-store' })
      .then(res => {
        if (!res.ok) throw new Error('读取失败');
        return res.json();
      })
      .then(data => {
        brandWelfareState.rows = Array.isArray(data) ? data : [];
        brandWelfareState.rows.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
        brandWelfareState.loaded = true;
      })
      .catch(err => {
        brandWelfareState.error = '公益 / 大使档案读取失败';
        console.error('[brand-welfare]', err);
      })
      .finally(() => {
        brandWelfareState.loading = false;
        renderBrandWelfarePage();
      });
  }

  function setBrandWelfareMember(member) {
    const key = String(member || 'all');
    brandWelfareState.member = WELFARE_MEMBERS.some(o => o.key === key) ? key : 'all';
    renderBrandWelfarePage();
  }

  function setBrandWelfareType(type) {
    const next = String(type || 'all');
    brandWelfareState.type = next === 'all' || allTypes().includes(next) ? next : 'all';
    renderBrandWelfarePage();
  }

  window.renderBrandWelfarePage = renderBrandWelfarePage;
  window.loadBrandWelfare = loadBrandWelfare;
  window.setBrandWelfareMember = setBrandWelfareMember;
  window.setBrandWelfareType = setBrandWelfareType;
})();
