/* 🏷️ 品牌认领：按穿着时间倒序的时间线
   数据源：./data/brand-recognitions.json（只收录品牌官方原帖 / 品牌官微认领，不混入代言表） */
(function () {
  'use strict';

  const BRAND_RECOG_URL = './data/brand-recognitions.json';
  const RECOG_MEMBERS = ['岳岳', '木子洋', '灵超'];
  const RECOG_CATEGORIES = ['服装', '帽饰', '珠宝配饰'];

  const brandRecogState = {
    rows: [],
    loaded: false,
    loading: false,
    error: '',
    member: 'all',
    brand: 'all',
    category: 'all'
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

  function allBrands() {
    const set = [];
    brandRecogState.rows.forEach(row => (row.items || []).forEach(it => {
      if (it.brand && !set.includes(it.brand)) set.push(it.brand);
    }));
    return set.sort((a, b) => a.localeCompare(b, 'zh-Hans-CN'));
  }

  function memberColor(member) {
    if (typeof brandCategoryColor === 'function') {
      try {
        const c = brandCategoryColor(member);
        if (c && c.bg) return c;
      } catch (e) { /* ignore */ }
    }
    return { bg: 'linear-gradient(135deg, #475569 0%, #334155 100%)', hex: '#475569' };
  }

  function matchesMember(row, member) {
    if (member === 'all') return true;
    return String(row.member || '').split(/[、,，/]/).some(part => part.trim() === member);
  }

  function filteredRows() {
    return brandRecogState.rows.filter(row => {
      if (!matchesMember(row, brandRecogState.member)) return false;
      if (brandRecogState.category !== 'all' && !(row.items || []).some(it => it.category === brandRecogState.category)) return false;
      if (brandRecogState.brand !== 'all' && !(row.items || []).some(it => it.brand === brandRecogState.brand)) return false;
      return true;
    });
  }

  function countByMember(member) {
    return brandRecogState.rows.filter(row => matchesMember(row, member)).length;
  }

  function countByCategory(category) {
    return brandRecogState.rows.filter(row => category === 'all' || (row.items || []).some(it => it.category === category)).length;
  }

  function loadBrandRecognitions(force) {
    if (brandRecogState.loading) return;
    if (brandRecogState.loaded && !force) return;
    brandRecogState.loading = true;
    brandRecogState.error = '';
    fetch(BRAND_RECOG_URL, { cache: 'no-store' })
      .then(res => {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then(list => {
        brandRecogState.rows = Array.isArray(list) ? list : [];
        brandRecogState.loaded = true;
      })
      .catch(err => {
        brandRecogState.error = '品牌认领读取失败：' + (err && err.message ? err.message : '请稍后重试');
      })
      .finally(() => {
        brandRecogState.loading = false;
        renderBrandRecognitionPage();
      });
  }

  function formatDate(date) {
    const raw = String(date || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return '日期待补';
    return raw.replace(/-/g, '.');
  }

  const eventMatchCache = new Map();

  function matchedShowForRow(row) {
    const key = `${row && row.event || ''}|${row && row.date || ''}`;
    if (eventMatchCache.has(key)) return eventMatchCache.get(key);
    let hit = null;
    try {
      if (typeof window.findShowForBrandEvent === 'function') {
        hit = window.findShowForBrandEvent(row && row.event, row && row.date);
      }
    } catch (e) { hit = null; }
    eventMatchCache.set(key, hit || null);
    return hit || null;
  }

  function openBrandRecogEvent(id) {
    const row = brandRecogState.rows.find(r => String(r.id) === String(id));
    if (!row || !row.event) return;
    if (typeof window.focusShowFromBrandEvent === 'function') {
      window.focusShowFromBrandEvent(row.event, row.date);
    }
  }

  function cardHtml(row) {
    const member = String(row.member || '');
    const color = memberColor(member);
    const items = (row.items || []).map(it => `<div class="brand-recog-item">
      <div class="brand-recog-item-head">
        <span class="brand-recog-brand">${esc(it.brand || '')}</span>
        <span class="brand-recog-cat">${esc(it.category || '')}</span>
      </div>
      <div class="brand-recog-garment">${esc(it.name || '')}</div>
    </div>`).join('');
    const validSources = (row.sources || []).map(src => ({ label: String(src && src.label || '来源'), url: safeUrl(src && src.url) })).filter(src => src.url);
    const labelTotals = {};
    validSources.forEach(src => { labelTotals[src.label] = (labelTotals[src.label] || 0) + 1; });
    const labelSeen = {};
    const sources = validSources.map(src => {
      labelSeen[src.label] = (labelSeen[src.label] || 0) + 1;
      const label = labelTotals[src.label] > 1 ? `${src.label} ${labelSeen[src.label]}` : src.label;
      return `<a class="brand-recog-source" href="${esc(src.url)}" target="_blank" rel="noopener noreferrer">${esc(label)}<span class="link-arrow">↗</span></a>`;
    }).join('<span class="brand-recog-source-sep" aria-hidden="true">·</span>');
    const eventMatched = Boolean(row.event && matchedShowForRow(row));
    const eventHtml = row.event
      ? (eventMatched
        ? `<button type="button" class="brand-recog-event brand-recog-event-link" title="在演出库查看这场" onclick="openBrandRecogEvent('${esc(row.id)}')">${esc(row.event)}<span class="brand-recog-event-arrow" aria-hidden="true">↗</span></button>`
        : `<span class="brand-recog-event">${esc(row.event)}</span>`)
      : '';
    return `<article class="brand-recog-card">
      <div class="brand-recog-rail">
        <span class="brand-recog-date">${esc(formatDate(row.date))}</span>
        <span class="brand-recog-dot" aria-hidden="true"></span>
      </div>
      <div class="brand-recog-content">
        <div class="brand-recog-top">
          <span class="brand-badge brand-recog-member" style="background:${esc(color.bg)}">${esc(member)}</span>
          ${eventHtml}
        </div>
        <div class="brand-recog-items">${items}</div>
        ${sources ? `<div class="brand-recog-sources"><span class="brand-recog-source-label">来源</span>${sources}</div>` : ''}
      </div>
    </article>`;
  }

  function renderBrandRecognitionPage() {
    const body = document.getElementById('brand-modal-body');
    if (!body) return;
    if (!brandRecogState.loaded && !brandRecogState.loading && !brandRecogState.error) {
      loadBrandRecognitions(false);
    }

    const seg = typeof brandViewSegHtml === 'function' ? brandViewSegHtml() : '';
    const brands = allBrands();
    if (brandRecogState.brand !== 'all' && !brands.includes(brandRecogState.brand)) brandRecogState.brand = 'all';

    const memberOptions = [{ key: 'all', label: '全部' }].concat(RECOG_MEMBERS.map(name => ({ key: name, label: name })));
    const categoryOptions = [{ key: 'all', label: '全部' }].concat(RECOG_CATEGORIES.map(name => ({ key: name, label: name })));

    let content = '';
    if (brandRecogState.loading && !brandRecogState.loaded) {
      content = '<div class="brand-empty">⏳ 正在读取品牌认领时间线…</div>';
    } else if (brandRecogState.error && !brandRecogState.loaded) {
      content = `<div class="brand-empty">${esc(brandRecogState.error)}<br><button type="button" class="brand-mini-btn" onclick="loadBrandRecognitions(true)">重新读取</button></div>`;
    } else {
      const rows = filteredRows();
      const totalItems = brandRecogState.rows.reduce((n, r) => n + (r.items || []).length, 0);
      content = `
        <div class="brand-recog-head">
          <span class="brand-recog-title">品牌认领</span>
          <span class="brand-recog-stat">${brandRecogState.rows.length} 条造型 · ${totalItems} 件单品 · ${brands.length} 个品牌</span>
        </div>
        <div class="brand-recog-filters">
          <div class="brand-filter-block">
            <span class="brand-filter-label">成员</span>
            <div class="brand-filter-row">
              ${memberOptions.map(opt => `<button type="button" class="brand-filter-chip ${brandRecogState.member === opt.key ? 'is-active' : ''}" onclick="setBrandRecogMember('${esc(opt.key)}')">${esc(opt.label)}<span class="brand-filter-count">${countByMember(opt.key)}</span></button>`).join('')}
            </div>
          </div>
          <div class="brand-recog-filter-grid">
            <div class="brand-filter-block">
              <span class="brand-filter-label">品类</span>
              <div class="brand-filter-row">
                ${categoryOptions.map(opt => `<button type="button" class="brand-filter-chip ${brandRecogState.category === opt.key ? 'is-active' : ''}" onclick="setBrandRecogCategory('${esc(opt.key)}')">${esc(opt.label)}<span class="brand-filter-count">${countByCategory(opt.key)}</span></button>`).join('')}
              </div>
            </div>
            <label class="brand-filter-block brand-recog-brand-filter">
              <span class="brand-filter-label">品牌</span>
              <select class="select-clean brand-recog-brand-select" onchange="setBrandRecogBrand(this.value)">
                <option value="all" ${brandRecogState.brand === 'all' ? 'selected' : ''}>全部品牌</option>
                ${brands.map(b => `<option value="${esc(b)}" ${brandRecogState.brand === b ? 'selected' : ''}>${esc(b)}</option>`).join('')}
              </select>
            </label>
          </div>
        </div>
        <div class="brand-recog-count">当前显示 ${rows.length} 条${rows.length !== brandRecogState.rows.length ? ` / 共 ${brandRecogState.rows.length} 条` : ''}</div>
        ${rows.length
          ? `<div class="brand-recog-timeline">${rows.map(cardHtml).join('')}</div>`
          : '<div class="brand-empty">当前筛选下没有品牌认领记录，换个成员、品类或品牌试试</div>'}
      `;
    }

    body.innerHTML = `${seg}<div class="brand-recog-wrap">${content}</div>`;
    try { if (typeof refreshSegmentedThumbs === 'function') setTimeout(refreshSegmentedThumbs, 30); } catch (e) { /* ignore */ }
  }

  function setBrandRecogMember(member) {
    brandRecogState.member = member === 'all' || RECOG_MEMBERS.includes(member) ? member : 'all';
    renderBrandRecognitionPage();
  }

  function setBrandRecogBrand(brand) {
    const next = String(brand || 'all');
    brandRecogState.brand = next === 'all' || allBrands().includes(next) ? next : 'all';
    renderBrandRecognitionPage();
  }

  function setBrandRecogCategory(category) {
    brandRecogState.category = category === 'all' || RECOG_CATEGORIES.includes(category) ? category : 'all';
    renderBrandRecognitionPage();
  }

  window.loadBrandRecognitions = loadBrandRecognitions;
  window.renderBrandRecognitionPage = renderBrandRecognitionPage;
  window.setBrandRecogMember = setBrandRecogMember;
  window.setBrandRecogBrand = setBrandRecogBrand;
  window.setBrandRecogCategory = setBrandRecogCategory;
  window.openBrandRecogEvent = openBrandRecogEvent;
})();
