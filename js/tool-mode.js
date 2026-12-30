/* ================= 🧰 通用纯工具模式 =================
 * 面向非粉丝朋友：隐藏 ONER 艺人内容，只保留通用观演工具。
 * 状态仅存本机 localStorage（onerland_tool_mode），支持 ?mode=tools / ?mode=full 分享。
 */
(function () {
  const MODE_KEY = 'onerland_tool_mode';
  const VENUE_KEY = 'onerland_tool_venues_v1';
  let toolVenueRows = [];

  function isToolMode() {
    return document.body.classList.contains('tool-mode');
  }

  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, ch => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[ch]));
  }

  function readCustomVenues() {
    try {
      const list = JSON.parse(localStorage.getItem(VENUE_KEY) || '[]');
      return Array.isArray(list) ? list.filter(x => x && x.city && x.venue) : [];
    } catch (e) { return []; }
  }

  function writeCustomVenues(list) {
    try { localStorage.setItem(VENUE_KEY, JSON.stringify(list.slice(0, 200))); } catch (e) { /* ignore */ }
  }

  let cachedTourJsonVenues = [];
  let tourJsonFetched = false;
  function ensureTourJsonVenues() {
    if (tourJsonFetched) return;
    tourJsonFetched = true;
    try {
      fetch('./tour_data.json', { cache: 'force-cache' })
        .then(r => r.ok ? r.json() : [])
        .then(list => {
          if (Array.isArray(list)) {
            cachedTourJsonVenues = list;
            if (isToolMode()) renderToolVenueList();
          }
        })
        .catch(() => {});
    } catch (e) { /* ignore */ }
  }

  function collectToolVenues() {
    ensureTourJsonVenues();
    const map = new Map();
    const add = (city, venue) => {
      const c = String(city || '').replace(/\s+/g, ' ').trim();
      const v = String(venue || '').replace(/\s+/g, ' ').trim();
      if (!v || /待定|未知|演出现场/.test(v)) return;
      const key = `${c}|${v}`;
      if (!map.has(key)) map.set(key, { city: c || '未标注城市', venue: v });
    };
    const state = window.AppState || {};
    [].concat(
      state.cloudTickets || [],
      state.cloudArchives || [],
      state.tickets || [],
      state.shows || [],
      state.footprints || [],
      cachedTourJsonVenues || []
    ).forEach(item => {
      if (!item) return;
      add(item.city || '', item.venue || '');
    });
    if (Array.isArray(window.VENUE_CITY_LANDMARKS)) {
      window.VENUE_CITY_LANDMARKS.forEach(pair => {
        if (Array.isArray(pair) && pair[0] && pair[1]) {
          add(pair[1], pair[0]);
        }
      });
    }
    readCustomVenues().forEach(x => add(x.city, x.venue));
    return Array.from(map.values()).sort((a, b) => `${a.city}${a.venue}`.localeCompare(`${b.city}${b.venue}`, 'zh-Hans-CN'));
  }

  function renderToolVenueList(query) {
    const box = document.getElementById('tool-venue-list');
    if (!box) return;
    const q = String(query == null ? (document.getElementById('tool-venue-search') || {}).value || '' : query).trim().toLowerCase();
    const all = collectToolVenues();
    const rows = q ? all.filter(x => `${x.city}${x.venue}`.toLowerCase().includes(q)) : all;
    toolVenueRows = rows.slice(0, 500);
    if (!toolVenueRows.length) {
      box.innerHTML = '<p class="tool-venue-empty">没有匹配的场馆，试试换关键词，或在上方直接输入城市与场馆名称。</p>';
      return;
    }
    box.innerHTML = toolVenueRows.map((row, idx) => `
      <div class="tool-venue-row" data-venue-index="${idx}">
        <div class="tool-venue-row-main">
          <span class="tool-venue-name" title="${esc(row.venue)}">${esc(row.venue)}</span>
          <span class="tool-venue-city">${esc(row.city)}</span>
        </div>
        <div class="tool-venue-actions">
          <button type="button" onclick="toolVenueTravel(${idx})">🚇 交通 / 比价</button>
          <button type="button" onclick="toolVenueWeather(${idx}, this)">🌤️ 查天气</button>
          <button type="button" onclick="toolVenueLive(${idx})">🔭 视野 live ↗</button>
          <button type="button" onclick="toolVenueExperience(${idx}, this)">🛡️ 安检 / 场馆体验</button>
        </div>
        <div class="tool-venue-weather text-[11px] text-slate-600 mt-1.5 hidden"></div>
        <div class="tool-venue-exp" data-drawer-inner></div>
      </div>`).join('');
  }

  function toolVenueTravel(idx) {
    const row = toolVenueRows[idx];
    if (!row) return;
    if (typeof openTravelHelper === 'function') {
      openTravelHelper({ city: row.city, venue: row.venue, date: '', title: row.venue });
    }
  }

  function toolVenueLive(idx) {
    const row = toolVenueRows[idx];
    if (!row) return;
    // 与完整版一致：走同一个非官方座位视野工具站
    const url = `https://shijiao.xingpaste.com/?q=${encodeURIComponent(row.venue || row.city)}`;
    if (typeof requestExternalToolJump === 'function') {
      requestExternalToolJump(url, '视野 live（非官方座位视野工具站）', row.venue, null);
    } else {
      window.open(url, '_blank', 'noopener');
    }
  }

  async function toolVenueWeather(idx, btn) {
    const row = toolVenueRows[idx];
    const host = btn && btn.closest ? btn.closest('.tool-venue-row') : null;
    const slot = host ? host.querySelector('.tool-venue-weather') : null;
    if (!row || !slot) return;
    const city = (row.city && row.city !== '未标注城市') ? row.city : row.venue;
    slot.classList.remove('hidden');
    slot.textContent = `⏳ 正在查询 ${city} 天气…`;
    const creditHtml = '<a class="tool-venue-weather-credit" href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">Weather data by Open-Meteo.com</a>';
    try {
      let res = null;
      let text = '';
      if (typeof window.fetchCityForecast === 'function') {
        try { res = await window.fetchCityForecast(city); } catch (e) { res = null; }
      }
      if (res && res.current) {
        const cur = res.current;
        const today = Array.isArray(res.daily) && res.daily[0] ? res.daily[0] : null;
        text = `${cur.text || ''} ${Math.round(Number(cur.temp))}°C`.trim();
        if (cur.wind) text += ` · ${cur.wind}`;
        if (today) text += ` · 今日 ${today.text} ${Math.round(today.min)}~${Math.round(today.max)}°C`;
      }
      // 兜底：按当前天气查询（城市定位失败时也不至于空白）
      if (!text && typeof window.fetchTourCityWeather === 'function') {
        try { text = (await window.fetchTourCityWeather(city, '')) || ''; } catch (e) { text = ''; }
      }
      if (text) {
        slot.innerHTML = `<span class="tool-venue-weather-text">🌤️ ${esc(city)}：${esc(text)}</span>${creditHtml}`;
      } else {
        slot.textContent = `暂未获取到 ${city} 的天气数据，请稍后再试（可检查网络后重新点击）`;
      }
    } catch (e) {
      slot.textContent = `天气查询失败，请稍后重试`;
    }
  }

  function toolVenueExperience(idx, btn) {
    const row = toolVenueRows[idx];
    const host = btn && btn.closest ? btn.closest('.tool-venue-row') : null;
    if (!row || !host) return;
    const slot = host.querySelector('.tool-venue-exp');
    if (!slot) return;
    const drawerId = `tool-venue-exp-${idx}`;
    if (!slot.dataset.built) {
      if (typeof buildVenueExperienceDrawerHTML !== 'function') {
        if (typeof showToast === 'function') showToast('场馆体验模块还在加载，请稍后再试');
        return;
      }
      slot.innerHTML = buildVenueExperienceDrawerHTML(row.venue, drawerId, `tool-venue-${idx}`, row.venue, 'tool', { city: row.city, showDate: '', artist: '观演' });
      slot.dataset.built = '1';
    }
    const drawer = document.getElementById(drawerId);
    if (drawer) drawer.classList.toggle('hidden');
  }

  function addToolVenue() {
    const cityEl = document.getElementById('tool-venue-city');
    const nameEl = document.getElementById('tool-venue-name');
    const city = String(cityEl ? cityEl.value : '').trim();
    const venue = String(nameEl ? nameEl.value : '').trim();
    if (!venue) {
      if (typeof showToast === 'function') showToast('请先填写场馆名称');
      return;
    }
    const list = readCustomVenues();
    const exists = list.some(x => x.city === (city || '未标注城市') && x.venue === venue);
    if (!exists) {
      list.unshift({ city: city || '未标注城市', venue });
      writeCustomVenues(list);
    }
    const newCity = city || '未标注城市';
    if (nameEl) nameEl.value = '';
    if (cityEl) cityEl.value = '';
    renderToolVenueList('');
    const venueModal = document.getElementById('tool-venue-panel');
    const venueBody = venueModal ? venueModal.querySelector('.pt-body') : null;
    if (venueBody) venueBody.scrollTo({ top: venueBody.scrollHeight, behavior: 'smooth' });
    if (typeof showToast === 'function') showToast('✅ 已加入场馆清单');
    // 加入后立刻查天气，省得再点一次
    const idx = toolVenueRows.findIndex(x => x.city === newCity && x.venue === venue);
    if (idx >= 0) {
      const rowEl = document.querySelector(`.tool-venue-row[data-venue-index="${idx}"]`);
      const btn = rowEl ? rowEl.querySelector('button') : null;
      toolVenueWeather(idx, btn);
    }
  }

  function toolModeToggleVenues(forceOpen) {
    if (!isToolMode()) return;
    if (typeof switchMainTab === 'function') switchMainTab('tools');
    const panel = document.getElementById('tool-venue-panel');
    if (!panel) return;
    const willOpen = typeof forceOpen === 'boolean' ? forceOpen : panel.classList.contains('hidden');
    panel.classList.toggle('hidden', !willOpen);
    document.body.classList.toggle('pt-modal-open', willOpen);
    if (willOpen) {
      renderToolVenueList('');
      const body = panel.querySelector('.pt-body');
      if (body) body.scrollTop = 0;
    }
  }
  function toolModeScrollToVenues() {
    toolModeToggleVenues();
  }

  const TOOL_MODE_ICON = '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 12h18M10 12v2h4v-2"/>';
  const FULL_MODE_ICON = '<circle cx="12" cy="12" r="6.4"/><ellipse cx="12" cy="12" rx="10" ry="4.1" transform="rotate(-24 12 12)"/><path d="M9.2 5.6l1.3 2.2"/><circle cx="18.7" cy="6.9" r="1" fill="currentColor" stroke="none"/>';

  function syncModeChrome() {
    const toggle = document.getElementById('tool-mode-toggle');
    if (toggle) {
      const on = isToolMode();
      toggle.classList.toggle('is-on', on);
      toggle.setAttribute('aria-pressed', on ? 'true' : 'false');
      const label = toggle.querySelector('.tool-mode-toggle-label');
      if (label) label.textContent = on ? '完整版' : '纯工具模式';
      const icon = toggle.querySelector('.tool-mode-svg');
      const iconKey = on ? 'full' : 'tool';
      if (icon && icon.dataset.modeIcon !== iconKey) {
        icon.dataset.modeIcon = iconKey;
        icon.innerHTML = on ? FULL_MODE_ICON : TOOL_MODE_ICON;
      }
      toggle.title = on ? '切回完整粉丝版' : '切换到通用纯工具模式';
    }
  }

  function applyToolMode(on, opts) {
    const options = opts || {};
    const next = Boolean(on);
    document.body.classList.toggle('tool-mode', next);
    try { localStorage.setItem(MODE_KEY, next ? '1' : '0'); } catch (e) { /* ignore */ }
    syncModeChrome();
    if (next) {
      ['top', 'bottom'].forEach(prefix => {
        const toolsTabBtn = document.getElementById(`${prefix}-tab-tools`);
        if (toolsTabBtn) {
          toolsTabBtn.classList.remove('nav-pill-active');
          toolsTabBtn.classList.add('text-slate-600');
        }
      });
      if (typeof switchMainTab === 'function' && !options.silent) {
        const currentShows = document.getElementById('view-shows-page');
        const currentChant = document.getElementById('view-chant-page');
        const currentDaily = document.getElementById('view-daily-page');
        if ((currentShows && !currentShows.classList.contains('hidden'))
          || (currentChant && !currentChant.classList.contains('hidden'))
          || (currentDaily && !currentDaily.classList.contains('hidden'))) {
          switchMainTab('home');
        }
      }
      renderToolVenueList('');
      if (typeof window.renderRecentTools === 'function') {
        try { window.renderRecentTools(); } catch (e) { /* ignore */ }
      }
    } else {
      const toolsView = document.getElementById('view-tools-page');
      if (toolsView && !toolsView.classList.contains('hidden') && typeof switchMainTab === 'function' && !options.silent) {
        switchMainTab('home');
      }
    }
    if (typeof window.renderHomeDashboard === 'function' && !options.silent) {
      try { window.renderHomeDashboard(); } catch (e) { /* ignore */ }
    }
  }

  function toggleToolMode() {
    applyToolMode(!isToolMode());
  }

  window.isToolMode = isToolMode;
  window.toggleToolMode = toggleToolMode;
  window.applyToolMode = applyToolMode;
  window.renderToolVenueList = renderToolVenueList;
  window.addToolVenue = addToolVenue;

  function toggleToolAccordion(btn, key) {
    const item = btn && btn.closest ? btn.closest('.tool-acc-item') : null;
    const body = item ? item.querySelector('.tool-acc-body') : null;
    if (!item || !body) return;
    const willOpen = body.classList.contains('hidden');
    body.classList.toggle('hidden', !willOpen);
    btn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
    const caret = btn.querySelector('.tool-acc-caret');
    if (caret) caret.textContent = willOpen ? '▴' : '▾';
    if (willOpen && key === 'venues') renderToolVenueList();
  }
  window.toggleToolAccordion = toggleToolAccordion;

  window.toolModeToggleVenues = toolModeToggleVenues;
  window.toolModeScrollToVenues = toolModeScrollToVenues;
  window.toolVenueTravel = toolVenueTravel;
  window.toolVenueLive = toolVenueLive;
  window.toolVenueWeather = toolVenueWeather;
  window.toolVenueExperience = toolVenueExperience;

  function boot() {
    syncModeChrome();
    if (isToolMode()) {
      renderToolVenueList('');
      const activeHidden = ['view-shows-page', 'view-chant-page', 'view-daily-page'].some(id => {
        const el = document.getElementById(id);
        return el && !el.classList.contains('hidden');
      });
      if (activeHidden && typeof switchMainTab === 'function') switchMainTab('home');
    }
    const search = document.getElementById('tool-venue-search');
    if (search && !search.dataset.bound) {
      search.dataset.bound = '1';
      search.addEventListener('input', () => renderToolVenueList(search.value));
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
  window.addEventListener('load', () => {
    syncModeChrome();
    if (isToolMode()) setTimeout(() => renderToolVenueList(''), 1200);
  });
})();
