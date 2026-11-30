/* ================= 🤖 ONERLAND 站内小助手（纯前端本地检索，无外部 API） ================= */
(function () {
  const $ = id => document.getElementById(id);
  const lastResults = [];

  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, ch => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[ch]));
  }

  function cleanAssistantText(v) {
    return esc(v).replace(/`/g, '').replace(/\*\*/g, '').replace(/\*/g, '');
  }

  function normalizeText(v) {
    return String(v || '').toLowerCase().replace(/`/g, '').replace(/\*\*/g, '').replace(/\*/g, '').replace(/\s+/g, '');
  }

  const ASSISTANT_STOP_WORDS = ['怎么', '如何', '哪里', '哪儿', '可以', '能够', '吗', '呢', '啊', '呀', '什么', '哪些', '有没有', '一下', '有', '近期', '最近', '全部', '与', '和', '及', '生成', '制作', '打开', '找', '我们', '这个', '那个', '查看', '查询', '怎么查', '的', '时间', '当天'];
  const CHANT_SUFFIX_WORDS = ['应援口号', '应援词', '怎么应援', '怎么喊', '分part', '应援', '口号', '歌词', '曲目', '歌曲', '歌'];

  function splitQueryWords(query) {
    let text = String(query || '').trim().toLowerCase();
    CHANT_SUFFIX_WORDS.concat(ASSISTANT_STOP_WORDS, TICKET_WORDS).forEach(word => {
      text = text.split(word).join(` ${word} `);
    });
    return text.split(/[`*《》？?！!，,、/｜|：:；;（）()\[\]「」“”‘’'’\s]+/)
      .map(t => t.trim())
      .filter(t => t && !ASSISTANT_STOP_WORDS.includes(t));
  }

  function stripQuerySuffix(query) {
    return splitQueryWords(query).join('').replace(/[`*《》？?！!，,、/｜|：:；;（）()\[\]「」“”‘’'’\s]/g, '');
  }

  function tokenize(query) {
    const tokens = splitQueryWords(query);
    return tokens.length ? tokens : [stripQuerySuffix(query)].filter(Boolean);
  }

  function showPool() {
    const app = (typeof window !== 'undefined' && window.AppState) || (typeof AppState !== 'undefined' ? AppState : {});
    return [
      ...(app.cloudTickets || []),
      ...(app.cloudArchives || []),
      ...(Array.isArray(app.shows) ? app.shows : [])
    ];
  }

  function guideItems() {
    if (typeof window.getHelpGuideItems === 'function') return window.getHelpGuideItems();
    return Array.isArray(window.HELP_GUIDE_ITEMS) ? window.HELP_GUIDE_ITEMS : [];
  }

  function openFeedbackGuide(guideId) {
    const item = guideItems().find(entry => entry.id === guideId);
    if (typeof window.openFeedbackModal === 'function') window.openFeedbackModal();
    if (item && typeof window.setHelpGuideQuery === 'function') window.setHelpGuideQuery(item.title || '');
  }

  function guideRecords() {
    return guideItems().flatMap(item => {
      const points = item.points || [];
      if (!points.length) {
        return [{
          type: 'guide',
          guideId: item.id || '',
          section: item.title || '使用指南',
          title: `${item.icon || ''} ${item.title || '使用说明'}`.trim(),
          text: String(item.subtitle || ''),
          meta: item.title || '使用指南',
          keywords: Array.isArray(item.keywords) ? item.keywords : [],
          action: item.actionFn || (() => openFeedbackGuide(item.id)),
          actionLabel: item.actionLabel || '查看完整指南 →'
        }];
      }
      return points.map(point => {
        const pointText = typeof point === 'string' ? { t: point, d: point } : (point || {});
        const actionFn = pointText.actionFn || item.actionFn;
        const actionLabel = pointText.actionLabel || item.actionLabel;
        return {
          type: 'guide',
          guideId: item.id || '',
          section: item.title || '使用指南',
          title: `${item.icon || ''} ${pointText.t || item.title || '使用说明'}`.trim(),
          text: String(pointText.d || item.subtitle || ''),
          meta: item.title || '使用指南',
          keywords: Array.isArray(item.keywords) ? item.keywords : [],
          action: actionFn || (() => openFeedbackGuide(item.id)),
          actionLabel: actionLabel || '查看完整指南 →'
        };
      });
    });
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
        if (typeof window.focusAssistantShowRecord === 'function') window.focusAssistantShowRecord(item);
        else if (typeof switchMainTab === 'function') switchMainTab('shows');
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

  function showDateText(item) {
    return String(item && (item.show_date || item.date || '') || '').slice(0, 10);
  }

  function showIsUpcoming(item) {
    const date = showDateText(item);
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
    return new Date(`${date}T00:00:00`) >= new Date();
  }

  function upcomingShow() {
    return showPool().find(item => showIsUpcoming(item)) || null;
  }

  async function ensureChantSongs() {
    if (typeof window.loadChantSongs === 'function') {
      try {
        await window.loadChantSongs(false);
      } catch (e) { /* keep local/offline fallback */ }
    }
  }

  // 成员项可能是字符串，也可能是 {name,type} 对象，统一取出可读名称，避免出现 [object Object]
  function memberDisplayName(item) {
    if (!item) return '';
    if (typeof item === 'string') return item.trim();
    if (typeof item === 'object') {
      return String(item.name || item.label || item.title || item.member || '').trim();
    }
    return String(item).trim();
  }

  function songRecords() {
    if (typeof window.getChantSongs !== 'function') return [];
    const songs = window.getChantSongs() || [];
    return songs.map(song => {
      const singers = Array.from(new Set((song.lines || []).flatMap(line => {
        const parts = line && line.singerParts && line.singerParts.length ? line.singerParts : (line.singer ? [line.singer] : []);
        return parts;
      }).map(memberDisplayName).filter(Boolean)));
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

  function chantSummaryRecords() {
    const songs = songRecords();
    const examples = songs.slice(0, 3).map(song => song.title).filter(Boolean).join('、') || '暂无收录曲目';
    const guide = guideRecords().filter(record => record.guideId === 'chant');
    const summary = {
      type: 'song-summary',
      title: '📣 应援宝典',
      text: `当前已收录 ${songs.length} 首应援曲目；热门示例：${examples}。点开曲目可查看歌词分区、成员唱段、跟练视频与难度评分。`,
      meta: '应援宝典 · 离线速查',
      action() {
        if (typeof switchMainTab === 'function') switchMainTab('chant');
      },
      actionLabel: '打开应援宝典 →'
    };
    return [...guide, summary].slice(0, 3);
  }

  async function ensureMediaRecords() {
    const tasks = [];
    if (typeof window.loadOnerDaily === 'function') tasks.push(Promise.resolve(window.loadOnerDaily(false)).catch(() => {}));
    if (typeof window.loadBrands === 'function') tasks.push(Promise.resolve(window.loadBrands(false)).catch(() => {}));
    await Promise.all(tasks);
  }

  function dailyRecords() {
    if (typeof window.getOnerDailyRows !== 'function') return [];
    const rows = window.getOnerDailyRows() || [];
    return rows.map(row => ({
      type: 'media',
      title: String(row.title || '未命名物料'),
      text: [row.episodeDate || '', row.category || '', row.episodeNote || ''].filter(Boolean).join('｜'),
      meta: 'ONER 物料合集',
      action() {
        if (typeof switchMainTab === 'function') switchMainTab('daily');
      },
      actionLabel: '查看物料合集 →'
    }));
  }

  function brandRecords() {
    if (typeof window.getBrands !== 'function') return [];
    const brands = window.getBrands() || [];
    return brands.map(item => ({
      type: 'brand',
      title: `${item.brand || '商务合作'}${item.title ? ` · ${item.title}` : ''}`.trim(),
      text: [item.category || '', item.announceDate || '', item.period || '', item.note || ''].filter(Boolean).join('｜'),
      meta: item.isActive ? '商务代言 · 合作中' : '商务代言档案',
      action() {
        if (typeof window.openBrandModal === 'function') window.openBrandModal();
      },
      actionLabel: '查看商务档案 →'
    }));
  }

  function scoreRecord(record, query, tokens) {
    const hay = normalizeText(`${record.title} ${record.text} ${record.meta} ${(record.keywords || []).join(' ')}`);
    const cleanQuery = stripQuerySuffix(query);
    if (!tokens.length) return 1;
    let score = 0;
    tokens.forEach(token => {
      const tk = normalizeText(token);
      if (!tk) return;
      if (hay.includes(tk)) score += tk.length >= 3 ? 3 : 1;
    });
    if (cleanQuery && hay.includes(cleanQuery)) score += 5;
    return score;
  }

  function recordHasContent(record) {
    if (!record) return false;
    return Boolean(String(record.title || '').trim() || String(record.text || '').trim());
  }

  function pickTopResults(scored) {
    const list = (scored || []).filter(item => item && item.score > 0 && recordHasContent(item.record));
    if (!list.length) return [];
    const sorted = list.slice().sort((a, b) => b.score - a.score);
    const best = sorted[0];
    const exact = sorted.length > 1 && sorted[1].score < best.score && best.score >= 5;
    return sorted.slice(0, exact ? 1 : 2).map(item => item.record);
  }

  async function searchRecords(rawQuery) {
    await Promise.all([ensureChantSongs(), ensureMediaRecords()]);
    const cleaned = (typeof effectiveQuery === 'function' ? effectiveQuery(rawQuery) : '') || String(rawQuery || '');
    const query = cleaned;
    const tokens = tokenize(query);
    return pickTopResults(
      [...guideRecords(), ...showRecords(), ...songRecords(), ...dailyRecords(), ...brandRecords()]
        .map(record => ({ record, score: scoreRecord(record, query, tokens) }))
    );
  }

  const TICKET_WORDS = ['票价', '多少钱', '档位', '开票', '抢票', '开售', '门票', '演出', '场次', '巡演', '演唱会', '什么时候卖', '什么时候开售'];
  const WEATHER_WORDS = ['天气', '温度', '气温', '下雨', '穿什么', '预报', '天晴', '降雨', '冷不冷', '下雨吗'];
  const CHANT_QUERY_WORDS = ['应援词', '应援口号', '应援', '口号', '歌词', '分part', '怎么喊', '怎么应援', '曲目', '歌曲', '歌'];
  const CHECKLIST_WORDS = ['备忘', '清单', '带什么', '行李', '必带', '准备'];

  // 常见引导问句（“怎么查歌曲应援词？”之类）只保留真正的检索词
  const GUIDE_NOISE_PATTERNS = [
    /怎么查(?:一下)?/g, /怎么查询/g, /怎么查看/g, /怎么找/g, /怎么用/g, /怎么添加/g, /怎么设置/g,
    /如何查(?:询|看)?/g, /如何用/g, /请问/g, /帮我查(?:一下)?/g, /我想查/g, /想看/g, /查一下/g,
    /有什么用/g, /咋查/g, /在哪(?:里)?看/g
  ];

  function stripGuidePhrases(query) {
    let text = String(query || '');
    GUIDE_NOISE_PATTERNS.forEach(pattern => { text = text.replace(pattern, ' '); });
    return text.replace(/[？?！!。，,、；;：:]+/g, ' ').replace(/\s+/g, ' ').trim();
  }

  function effectiveQuery(query) {
    const cleaned = stripGuidePhrases(query);
    return stripQuerySuffix(cleaned) ? cleaned : '';
  }

  function isChantQuery(query) {
    return CHANT_QUERY_WORDS.some(word => String(query || '').includes(word));
  }

  function isChecklistQuery(query) {
    return CHECKLIST_WORDS.some(word => String(query || '').includes(word));
  }

  function isTicketQuery(query) {
    return TICKET_WORDS.some(word => String(query || '').includes(word));
  }

  function isWeatherQuery(query) {
    return WEATHER_WORDS.some(word => String(query || '').includes(word));
  }

  function extractCity(query) {
    let city = String(query || '');
    WEATHER_WORDS.concat(['站', '城市', '当天', '会', '怎么样', '吗', '呢', '情况']).forEach(word => {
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
    const specificTokens = tokens.filter(token => !TICKET_WORDS.includes(normalizeText(token)));
    const scoredAll = showPool().map(item => {
      const record = baseShowRecord(item);
      return { record, item, score: scoreRecord(record, query, tokens) };
    });
    const matched = scoredAll.filter(entry => entry.score > 0 || query === '票价 开票 演出');
    const specificMatched = matched.filter(entry => specificTokens.some(token => {
      const hay = normalizeText(`${entry.record.title} ${entry.record.text} ${entry.record.meta}`);
      return hay.includes(normalizeText(token));
    }));
    const selected = specificTokens.length ? specificMatched : matched;
    const upcoming = selected.filter(entry => showIsUpcoming(entry.item));
    const source = upcoming.length ? upcoming : selected.slice().sort((a, b) => {
      const ad = showDateText(a.item);
      const bd = showDateText(b.item);
      return bd.localeCompare(ad);
    });
    const records = source.slice(0, 3).map(entry => entry.record);
    if (!upcoming.length && records.length) {
      records[0].text += '｜暂无待演场次，以下为最近一场档案';
    }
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
    let city = extractCity(query);
    if (!city) {
      const next = upcomingShow();
      city = next ? String(next.city || '').trim() : '';
    }
    if (!city || typeof window.fetchCityForecast !== 'function') {
      return [{
        type: 'weather',
        title: '城市天气',
        text: '请直接输入城市名+天气，例如：北京天气',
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
    const matchedShow = showPool().find(item => {
      const itemCity = String(item.city || item.title || '');
      return itemCity.includes(city);
    }) || null;
    let showWeather = '';
    if (matchedShow && typeof window.fetchTourCityWeather === 'function') {
      try {
        const w = await window.fetchTourCityWeather(String(matchedShow.city), String(matchedShow.show_date || matchedShow.date || ''));
        if (w) showWeather = `｜${matchedShow.show_date || matchedShow.date} 演出当日：${w}`;
      } catch (e) { /* ignore */ }
    }
    return [{
      type: 'weather',
      title: `${forecast.name} 天气`,
      text: `当前：${current.text || ''} ${current.temp ?? ''}°C${current.wind ? `，${current.wind}` : ''}${dailyText ? `｜未来 3 天：${dailyText}` : ''}${showWeather}｜穿衣：${dressingHint((forecast.daily || [])[0])}`,
      meta: 'Open-Meteo 免费天气',
      raw: matchedShow,
      action() {
        if (matchedShow && typeof window.focusAssistantShowRecord === 'function') window.focusAssistantShowRecord(matchedShow);
        else if (typeof switchMainTab === 'function') switchMainTab('shows');
      },
      actionLabel: '查看对应演出 →'
    }];
  }

  function appendMessage(role, html) {
    const box = $('assistant-messages');
    if (!box) return null;
    const row = document.createElement('div');
    row.className = `assistant-msg assistant-msg--${role}`;
    row.innerHTML = html;
    box.appendChild(row);
    box.scrollTop = box.scrollHeight;
    return row;
  }

  function cardHtml(record, index) {
    const action = record.actionLabel
      ? `<button type="button" class="assistant-card-action" onclick="assistantRunAction(${index})">${cleanAssistantText(record.actionLabel)}</button>`
      : '';
    const pills = record.type === 'show' && typeof window.ticketPlatformPillsHtml === 'function'
      ? window.ticketPlatformPillsHtml(record.raw, 'assistant-ticket-pills')
      : '';
    return `
      <div class="assistant-card">
        <div class="assistant-card-title">${cleanAssistantText(record.title)}</div>
        ${record.text ? `<div class="assistant-card-text">${cleanAssistantText(record.text)}</div>` : ''}
        <div class="assistant-card-meta">${cleanAssistantText(record.meta)}</div>
        ${action}
        ${pills}
      </div>`;
  }

  function renderResults(results) {
    lastResults.length = 0;
    const list = (Array.isArray(results) ? results : []).filter(recordHasContent).slice(0, 2);
    if (!list.length) {
      appendMessage('bot', `<div class="assistant-fallback">暂未检索到相关记录，你可以试试输入歌名、城市名，或点击右上角「? 指南」查看完整说明~</div>`);
      return;
    }
    list.forEach(record => lastResults.push(record));
    const row = appendMessage('bot', `<div class="assistant-cards">${list.map(cardHtml).join('')}</div>`);
    const box = $('assistant-messages');
    if (box && row) box.scrollTop = Math.max(0, row.offsetTop - box.offsetTop - 8);
  }

  function songSearchRecords(rawQuery) {
    const query = (typeof effectiveQuery === 'function' ? effectiveQuery(rawQuery) : '') || String(rawQuery || '');
    const tokens = tokenize(query);
    return pickTopResults(
      songRecords().map(record => ({ record, score: scoreRecord(record, query, tokens) }))
    );
  }

  async function runCommand(type, command) {
    const q = String(command || '').trim();
    if (type === 'ticket') return ticketRecords(q || '票价 开票 演出');
    if (type === 'weather') return weatherRecords(q);
    if (type === 'chant') {
      await ensureChantSongs();
      const chantQuery = effectiveQuery(q);
      const results = chantQuery ? songSearchRecords(chantQuery) : [];
      if (results && results.length) return results;
      return chantSummaryRecords();
    }
    if (type === 'collection') return searchRecords('卡册 账本');
    if (type === 'install') return searchRecords('桌面 添加 主屏幕 离线');
    if (type === 'checklist') return searchRecords('备忘 清单 带什么 行李 必带 准备');
    return searchRecords(q);
  }

  async function ask(query, command, type) {
    const q = String(query || '').trim();
    if (!q) return;
    appendMessage('user', `<div class="assistant-bubble">${esc(q)}</div>`);
    const cmdType = type || (isChecklistQuery(q) ? 'checklist' : (isWeatherQuery(q) ? 'weather' : (isTicketQuery(q) ? 'ticket' : (isChantQuery(q) ? 'chant' : ''))));
    const cmd = String(command || q).trim();
    let loadingRow = null;
    if (cmdType === 'chant' && typeof window.getChantSongs === 'function' && !window.getChantSongs().length) {
      loadingRow = appendMessage('bot', '<div class="assistant-fallback">正在检索应援曲库…</div>');
      await ensureChantSongs();
    }
    if (loadingRow) loadingRow.remove();
    if (cmdType === 'weather') {
      renderResults(await weatherRecords(cmd));
    } else if (cmdType === 'ticket') {
      renderResults(await ticketRecords(cmd));
    } else if (cmdType === 'chant' || cmdType === 'collection' || cmdType === 'install' || cmdType === 'checklist') {
      renderResults(await runCommand(cmdType, cmd));
    } else {
      renderResults(await searchRecords(cmd));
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
      { label: '📖 卡册怎么用？', command: '卡册 账本', type: 'collection' },
      { label: '📱 怎么添加到手机桌面？', command: '桌面 添加 主屏幕 离线', type: 'install' },
      { label: '🎤 怎么查歌曲应援词？', command: '应援宝典 应援词 曲目', type: 'chant' },
      { label: '🎫 近期演出票价与开票时间', command: '票价 开票 演出', type: 'ticket' },
      { label: '🌤️ 查巡演城市天气', command: '巡演城市天气', type: 'weather' }
    ];
    const quick = $('assistant-quick');
    if (quick) {
      quick.innerHTML = chips.map(chip =>
        `<button type="button" class="assistant-chip" onclick="assistantAsk('${esc(chip.label)}', '${esc(chip.command)}', '${esc(chip.type)}')">${esc(chip.label)}</button>`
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
