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

  function showRecords() {
    const app = typeof AppState !== 'undefined' ? AppState : {};
    const pool = [
      ...(app.cloudTickets || []),
      ...(app.cloudArchives || []),
      ...(Array.isArray(app.shows) ? app.shows : [])
    ];
    const seen = new Set();
    return pool.map(item => {
      const rawTitle = String(item.title || item.city || '未命名场次').trim();
      const date = String(item.show_date || item.date || '').trim();
      const city = String(item.city || '').trim();
      const venue = String(item.venue || '').trim();
      const series = String(item.theme || item.tour_name || item.series_name || '').trim();
      const key = `${rawTitle}|${date}|${city}`;
      if (!rawTitle || seen.has(key)) return null;
      seen.add(key);
      return {
        type: 'show',
        title: rawTitle,
        text: [date, city, venue].filter(Boolean).join(' · '),
        meta: series || '演出档案',
        action() {
          if (typeof switchMainTab === 'function') switchMainTab('shows');
        },
        actionLabel: '去对应板块查看 →'
      };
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
    const records = [...guideRecords(), ...showRecords(), ...songRecords()];
    return records
      .map(record => ({ record, score: scoreRecord(record, query, tokens) }))
      .filter(item => item.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 3)
      .map(item => item.record);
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
    return `
      <div class="assistant-card">
        <div class="assistant-card-title">${esc(record.title)}</div>
        ${record.text ? `<div class="assistant-card-text">${esc(record.text)}</div>` : ''}
        <div class="assistant-card-meta">${esc(record.meta)}</div>
        <button type="button" class="assistant-card-action" onclick="assistantRunAction(${index})">${esc(record.actionLabel)}</button>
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

  function ask(query) {
    const q = String(query || '').trim();
    if (!q) return;
    appendMessage('user', `<div class="assistant-bubble">${esc(q)}</div>`);
    renderResults(searchRecords(q));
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
        <div class="assistant-welcome-sub">可检索本站使用指南、演出档案与应援宝典，不会编造未收录信息。</div>
      </div>`;
    appendMessage('bot', welcome);

    const chips = [
      '📖 卡册怎么用？',
      '📱 怎么添加到手机桌面？',
      '🎤 怎么查歌曲应援词？',
      '🎫 最近有哪些演出？'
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
