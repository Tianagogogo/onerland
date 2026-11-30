/* ================= 🤖 ONERLAND 站内小助手（纯前端本地检索，无外部 API） ================= */
(function () {
  const $ = id => document.getElementById(id);
  const lastResults = [];

  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, ch => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[ch]));
  }

  function normalizeText(v) {
    return String(v || '').toLowerCase().replace(/\s+/g, '');
  }

  function tokenize(query) {
    const q = String(query || '').trim();
    if (!q) return [];
    const tokens = q.split(/[\s,，、/｜|]+/).map(t => t.trim()).filter(Boolean);
    return tokens.length ? tokens : [q];
  }

  function showPool() {
    const app = typeof AppState !== 'undefined' ? AppState : {};
    return [
      ...(app.cloudTickets || []),
      ...(app.cloudArchives || []),
      ...(Array.isArray(app.shows) ? app.shows : [])
    ];
  }

  function guideRecords() {
    const items = Array.isArray(window.HELP_GUIDE_ITEMS) ? window.HELP_GUIDE_ITEMS : [];
    return items.flatMap(item => (item.points || []).map(point => ({
      type: 'guide',
      title: `${item.icon || ''} ${point.t || item.title || '使用说明'}`.trim(),
      text: String(point.d || ''),
      meta: item.title || '使用指南',
      action() {
        if (typeof window.openFeedbackModal === 'function') window.openFeedbackModal();
      },
      actionLabel: '查看指南 →'
    })));
  }

  function saleSummary(item) {
    if (typeof getEventStatus !== 'function' || !item) return '';
    try {
      const status = getEventStatus(item);
      if (status.nextRound) {
        const diff = Math.max(0, Math.ceil((status.nextRound.ts - Date.now()) / 86400000));
        const time = String(status.nextRound.sale_time || '');
        return `距${status.nextRound.displayName || '开票'}还有 ${diff} 天${time ? `（${time}）` : ''}`;
      }
      if (status.status === 'WAITING_SHOW') return '已开票，待演出';
      if (status.status === 'UPCOMING_SALE') return '待开票';
    } catch (e) { /* ignore */ }
    return '';
  }

  function baseShowRecord(item) {
    const rawTitle = String(item.title || item.city || '未命名场次').trim();
    const date = String(item.show_date || item.date || '').trim();
    const city = String(item.city || '').trim();
    const venue = String(item.venue || '').trim();
    const series = String(item.theme || item.tour_name || item.series_name || '').trim();
    const price = String(item.prices || item.price || '').trim();
    const parts = [date, city, venue].filter(Boolean).join(' · ');
    const sale = saleSummary(item);
    const lines = [
      parts,
      `票价：${price || '暂未官宣票价'}`,
      sale ? `开票：${sale}` : ''
    ].filter(Boolean);
    return {
      type: 'show',
      title: rawTitle,
      text: lines.join('｜'),
      meta: series || '演出档案',
      raw: item,
      action() {
        if (typeof switchMainTab === 'function') switchMainTab('shows');
      },
      actionLabel: '去对应板块查看 →'
    };
  }

  function showRecords() {
    const seen = new Set();
    return showPool().map(item => {
      const rawTitle = String(item.title || item.city || '未命名场次').trim();
      const date = String(item.show_date || item.date || '').trim();
      const city = String(item.city || '').trim();
      const key = `${rawTitle}|${date}|${city}`;
      if (!rawTitle || seen.has(key)) return null;
      seen.add(key);
      return baseShowRecord(item);
    }).filter(Boolean);
  }

  function songRecords() {
    if (typeof window.getChantSongs !== 'function') return [];
    const songs = window.getChantSongs() || [];
    return songs.map(song => {
      const singers = Array.from(new Set((song.lines || []).flatMap(line => {
        const parts = line && line.singerParts && line.singerParts.length ? line.singerParts : (line.singer ? [line.singer] : []);
        return parts;
      }).filter(Boolean)));
      const snippet = (song.lines || []).map(line => line.text || '').find(text => text && text.trim()) || '';
      return {
        type: 'song',
        title: String(song.title || '未命名曲目'),
        text: `专辑：${song.album || '未标注'}｜成员：${singers.join(' / ') || 'ONER'}${snippet ? `｜${snippet.slice(0, 42)}` : ''}`,
        meta: `应援宝典 · ${song.category || ''}`,
        action() {
          if (typeof switchMainTab === 'function') switchMainTab('chant');
          if (typeof window.openChantSongAtVideo === 'function') window.openChantSongAtVideo(song.id);
        },
        actionLabel: '打开该曲应援词 →'
      };
    });
  }

  function scoreRecord(record, query, tokens) {
    const hay = normalizeText(`${record.title} ${record.text} ${record.meta}`);
    if (!tokens.length) return 1;
    let score = 0;
    tokens.forEach(token => {
      const tk = normalizeText(token);
      if (!tk) return;
      if (hay.includes(tk)) score += tk.length >= 3 ? 3 : 1;
    });
    if (hay.includes(normalizeText(query))) score += 5;
    return score;
  }

  function searchRecords(query) {
    const tokens = tokenize(query);
    return [...guideRecords(), ...showRecords(), ...songRecords()]
      .map(record => ({ record, score: scoreRecord(record, query, tokens) }))
      .filter(item => item.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 3)
      .map(item => item.record);
  }

  const TICKET_WORDS = ['票价', '多少钱', '档位', '开票', '抢票', '开售', '门票', '什么时候卖', '什么时候开售'];
  const WEATHER_WORDS = ['天气', '下雨', '穿什么', '气温', '预报', '天晴', '降雨', '冷不冷', '下雨吗'];

  function isTicketQuery(query) {
    return TICKET_WORDS.some(word => String(query || '').includes(word));
  }

  function isWeatherQuery(query) {
    return WEATHER_WORDS.some(word => String(query || '').includes(word));
  }

  function extractCity(query) {
    let city = String(query || '');
    WEATHER_WORDS.concat(['站', '城市', '怎么样', '吗', '呢', '情况']).forEach(word => {
      city = city.replace(word, '');
    });
    city = city.replace(/[^\u4e00-\u9fa5A-Za-z]/g, '');
    return city.length >= 2 ? city : '';
  }

  async function enrichShowWeather(records) {
    if (typeof window.fetchTourCityWeather !== 'function') return records;
    for (const record of records) {
      const item = record.raw || {};
      const city = String(item.city || '').trim();
      const date = String(item.show_date || item.date || '').trim();
      if (!city || !date) continue;
      try {
        const weather = await window.fetchTourCityWeather(city, date);
        if (weather) record.text += `｜当日天气：${weather}`;
      } catch (e) { /* ignore */ }
    }
    return records;
  }

  async function ticketRecords(query) {
    const tokens = tokenize(query);
    const records = showPool()
      .map(item => {
        const record = baseShowRecord(item);
        return { record, score: scoreRecord(record, query, tokens) };
      })
      .filter(item => item.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 3)
      .map(item => item.record);
    return enrichShowWeather(records);
  }

  function dressingHint(day) {
    if (!day) return '';
    const min = Number(day.min);
    const max = Number(day.max);
    const hints = [];
    if (Number.isFinite(min) && min < 10) hints.push('注意保暖，建议带外套');
    else if (Number.isFinite(min) && min < 20) hints.push('可备一件薄外套');
    else hints.push('适合轻薄衣物');
    if (String(day.text || '').includes('雨')) hints.push('记得带伞');
    return hints.join('，');
  }

  async function weatherRecords(query) {
    const city = extractCity(query);
    if (!city || typeof window.fetchCityForecast !== 'function') {
      return [{
        type: 'weather',
        title: '城市天气',
        text: '暂未获取到该城市天气，请确认城市名称后重试',
        meta: 'Open-Meteo 免费天气',
        action() {},
        actionLabel: ''
      }];
    }
    let forecast = null;
    try {
      forecast = await window.fetchCityForecast(city);
    } catch (e) {
      forecast = null;
    }
    if (!forecast) {
      return [{
        type: 'weather',
        title: `${city} 天气`,
        text: '暂未获取到该城市天气，请确认城市名称后重试',
        meta: 'Open-Meteo 免费天气',
        action() {},
        actionLabel: ''
      }];
    }
    const current = forecast.current || {};
    const dailyText = (forecast.daily || []).map(day =>
      `${day.date} ${day.text} ${Math.round(day.min)}~${Math.round(day.max)}°C`
    ).join('；');
    const upcoming = showPool().find(item => {
      const itemCity = String(item.city || '');
      const date = String(item.show_date || item.date || '');
      return itemCity.includes(city) && date && new Date(`${date.slice(0, 10)}T00:00:00`) >= new Date();
    });
    let showWeather = '';
    if (upcoming && typeof window.fetchTourCityWeather === 'function') {
      try {
        const w = await window.fetchTourCityWeather(String(upcoming.city), String(upcoming.show_date || upcoming.date || ''));
        if (w) showWeather = `｜${upcoming.show_date || upcoming.date} 演出当日：${w}`;
      } catch (e) { /* ignore */ }
    }
    return [{
      type: 'weather',
      title: `${forecast.name} 天气`,
      text: `当前：${current.text || ''} ${current.temp ?? ''}°C${current.wind ? `，${current.wind}` : ''}${dailyText ? `｜未来 3 天：${dailyText}` : ''}${showWeather}｜穿衣：${dressingHint((forecast.daily || [])[0])}`,
      meta: 'Open-Meteo 免费天气',
      action() {
        if (typeof switchMainTab === 'function') switchMainTab('shows');
      },
      actionLabel: '查看对应演出 →'
    }];
  }

  function appendMessage(role, html) {
    const box = $('assistant-messages');
    if (!box) return;
    const row = document.createElement('div');
    row.className = `assistant-msg assistant-msg--${role}`;
    row.innerHTML = html;
    box.appendChild(row);
    box.scrollTop = box.scrollHeight;
  }

  function cardHtml(record, index) {
    const action = record.actionLabel
      ? `<button type="button" class="assistant-card-action" onclick="assistantRunAction(${index})">${esc(record.actionLabel)}</button>`
      : '';
    const pills = record.type === 'show' && typeof window.ticketPlatformPillsHtml === 'function'
      ? window.ticketPlatformPillsHtml(record.raw, 'assistant-ticket-pills')
      : '';
    return `
      <div class="assistant-card">
        <div class="assistant-card-title">${esc(record.title)}</div>
        ${record.text ? `<div class="assistant-card-text">${esc(record.text)}</div>` : ''}
        <div class="assistant-card-meta">${esc(record.meta)}</div>
        ${action}
        ${pills}
      </div>`;
  }

  function renderResults(results) {
    lastResults.length = 0;
    if (!results.length) {
      appendMessage('bot', `<div class="assistant-fallback">暂未检索到相关记录，你可以试试输入歌名、城市名，或点击右上角「? 指南」查看完整说明~</div>`);
      return;
    }
    results.forEach(record => lastResults.push(record));
    appendMessage('bot', results.map(cardHtml).join(''));
  }

  async function ask(query) {
    const q = String(query || '').trim();
    if (!q) return;
    appendMessage('user', `<div class="assistant-bubble">${esc(q)}</div>`);
    if (isWeatherQuery(q)) {
      renderResults(await weatherRecords(q));
    } else if (isTicketQuery(q)) {
      renderResults(await ticketRecords(q));
    } else {
      renderResults(searchRecords(q));
    }
  }

  function openPanel() {
    const panel = $('assistant-panel');
    if (!panel) return;
    panel.classList.remove('hidden');
    const fab = $('assistant-fab');
    if (fab) fab.setAttribute('aria-expanded', 'true');
    setTimeout(() => { const input = $('assistant-input'); if (input) input.focus(); }, 80);
  }

  function closePanel() {
    const panel = $('assistant-panel');
    if (!panel) return;
    panel.classList.add('hidden');
    const fab = $('assistant-fab');
    if (fab) fab.setAttribute('aria-expanded', 'false');
  }

  function init() {
    const fab = $('assistant-fab');
    const panel = $('assistant-panel');
    const form = $('assistant-form');
    if (!fab || !panel || !form) return;

    fab.addEventListener('click', () => {
      if (panel.classList.contains('hidden')) openPanel(); else closePanel();
    });
    const closeBtn = $('assistant-close');
    if (closeBtn) closeBtn.addEventListener('click', closePanel);

    const welcome = `
      <div class="assistant-welcome">
        <div>你好，我是 ONERLAND 站内小助手 🤖</div>
        <div class="assistant-welcome-sub">可检索使用指南、演出票价与开票时间、城市天气和应援宝典，不会编造未收录信息。</div>
      </div>`;
    appendMessage('bot', welcome);

    const chips = [
      '📖 卡册怎么用？',
      '📱 怎么添加到手机桌面？',
      '🎤 怎么查歌曲应援词？',
      '🎫 近期演出票价与开票时间',
      '🌤️ 查巡演城市天气'
    ];
    const quick = $('assistant-quick');
    if (quick) {
      quick.innerHTML = chips.map(chip =>
        `<button type="button" class="assistant-chip" onclick="assistantAsk('${esc(chip)}')">${esc(chip)}</button>`
      ).join('');
    }

    form.addEventListener('submit', event => {
      event.preventDefault();
      const input = $('assistant-input');
      const value = input ? input.value.trim() : '';
      if (!value) return;
      if (input) input.value = '';
      ask(value);
    });
  }

  window.assistantAsk = ask;
  window.openAssistantPanel = openPanel;
  window.assistantRunAction = index => {
    const record = lastResults[index];
    if (!record || typeof record.action !== 'function') return;
    closePanel();
    record.action();
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
