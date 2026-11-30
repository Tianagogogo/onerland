/* ================= ✉️ ONERLAND 追星明信片 · 信箱与定期派件 =================
   全部数据来自本机已有足迹 / 卡册账本 / 物料观看 / 电子木鱼记录，不新增云端存储。 */
(function () {
  const RECEIPT_KEY = 'onerland_postcard_receipts_v1';
  const PRIVACY_KEY = 'onerland_postcard_hide_amounts_v1';
  const COLLECTION_KEY = 'onerland_collection_v1';
  const LEDGER_KEY = 'onerland_ledger_v1';
  const WATCH_KEY = 'onerland_oner_daily_watch_v1';
  const WOODFISH_KEY = 'onerland_woodfish_count_v1';

  const MODAL = () => document.getElementById('postcard-modal');
  const BODY = () => document.getElementById('postcard-modal-body');
  const REMINDER = () => document.getElementById('postcard-reminder');

  const state = {
    tab: 'week',
    key: '',
    hideAmounts: (() => { try { return localStorage.getItem(PRIVACY_KEY) === '1'; } catch (e) { return false; } })(),
    reminderShown: false
  };

  function readJson(key, fallback) {
    try {
      const value = JSON.parse(localStorage.getItem(key) || 'null');
      return value && typeof value === 'object' ? value : fallback;
    } catch (e) { return fallback; }
  }
  function writeJson(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* 隐私模式忽略 */ }
  }
  function pad(n) { return String(n).padStart(2, '0'); }
  function iso(d) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
  function dayStart(d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
  function addDays(d, n) { return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n); }
  function tsOf(s) {
    const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return NaN;
    return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime();
  }
  function inRange(value, period) {
    const ts = typeof value === 'number' ? value : tsOf(value);
    if (!Number.isFinite(ts)) return false;
    const from = tsOf(period.start);
    const to = addDays(new Date(tsOf(period.end)), 1).getTime();
    return ts >= from && ts < to;
  }

  // ISO 周：周一为一周起点，周号按 ISO-8601 规则
  function isoWeekParts(date) {
    const d = dayStart(date);
    const day = d.getDay() || 7;
    const monday = addDays(d, 1 - day);
    const thursday = addDays(monday, 3);
    const year = thursday.getFullYear();
    const jan4 = new Date(year, 0, 4);
    const jan4Monday = addDays(jan4, 1 - (jan4.getDay() || 7));
    const week = Math.round((monday - jan4Monday) / 604800000) + 1;
    return { monday, sunday: addDays(monday, 6), year, week };
  }

  function periodFor(type, date) {
    const now = date || new Date();
    if (type === 'week') {
      const w = isoWeekParts(now);
      return {
        type, key: `${w.year}-W${pad(w.week)}`,
        label: `${w.year} 年第 ${w.week} 周`,
        stamp: `${w.year}-W${pad(w.week)}`,
        start: iso(w.monday), end: iso(w.sunday)
      };
    }
    if (type === 'month') {
      const y = now.getFullYear();
      const m = now.getMonth();
      return {
        type, key: `${y}-${pad(m + 1)}`,
        label: `${y} 年 ${m + 1} 月`,
        stamp: `${y}-${pad(m + 1)}`,
        start: iso(new Date(y, m, 1)), end: iso(new Date(y, m + 1, 0))
      };
    }
    const y = now.getFullYear();
    return {
      type, key: String(y), label: `${y} 年度`,
      stamp: String(y), start: `${y}-01-01`, end: `${y}-12-31`
    };
  }

  // 到点判定：周日 20:00 后派上周 / 当周周报；每月 1 日派上月月报；12-31 起或 1 月派年报
  function duePeriods(now = new Date()) {
    const out = [];
    const w = isoWeekParts(now);
    const sunday20 = new Date(w.sunday.getFullYear(), w.sunday.getMonth(), w.sunday.getDate(), 20, 0, 0);
    out.push(periodFor('week', now.getTime() >= sunday20.getTime() ? now : addDays(w.monday, -1)));
    if (now.getDate() === 1) {
      out.push(periodFor('month', new Date(now.getFullYear(), now.getMonth() - 1, 1)));
    }
    if ((now.getMonth() === 11 && now.getDate() >= 31) || now.getMonth() === 0) {
      out.push(periodFor('year', now.getMonth() === 0 ? new Date(now.getFullYear() - 1, 6, 1) : now));
    }
    return out;
  }

  function recentPeriods(type, count) {
    const now = new Date();
    const list = [];
    if (type === 'week') {
      const w = isoWeekParts(now);
      const base = now.getTime() >= new Date(w.sunday.getFullYear(), w.sunday.getMonth(), w.sunday.getDate(), 20, 0, 0).getTime()
        ? w.monday : addDays(w.monday, -7);
      for (let i = 0; i < count; i += 1) list.push(periodFor('week', addDays(base, -7 * i)));
    } else if (type === 'month') {
      for (let i = 0; i < count; i += 1) list.push(periodFor('month', new Date(now.getFullYear(), now.getMonth() - 1 - i, 1)));
    } else {
      for (let i = 0; i < Math.min(count, 8); i += 1) list.push(periodFor('year', new Date(now.getFullYear() - i, 6, 1)));
    }
    return list;
  }

  // ================= 数据聚合 =================
  function collectStats(period) {
    const footprints = Array.isArray(AppState.footprints) ? AppState.footprints : [];
    const shows = (Array.isArray(AppState.cloudTickets) ? AppState.cloudTickets : [])
      .concat(Array.isArray(AppState.cloudArchives) ? AppState.cloudArchives : []);
    const fpDate = fp => {
      if (fp.date || fp.showDate) return fp.date || fp.showDate;
      try {
        const ts = Number(fp.createdAt);
        if (Number.isFinite(ts) && ts > 0) return new Date(ts).toISOString().slice(0, 10);
      } catch (e) { /* ignore */ }
      return '';
    };
    const visits = footprints.filter(fp => inRange(fpDate(fp), period));
    const cities = [...new Set(visits.map(fp => String(fp.city || '').trim()).filter(Boolean))];
    const distribution = { tour: 0, festival: 0, anniversary: 0, other: 0 };
    visits.forEach(fp => {
      const text = [fp.title, fp.city, fp.venue].filter(Boolean).join(' ');
      const matched = shows.find(s => String(s.showKey || '') === String(fp.showKey || '') && fp.showKey
        || (String(s.city || '') === String(fp.city || '') && String(s.show_date || s.showDate || '').slice(0, 10) === String(fp.date || '')));
      let key = matched && typeof getShowCategoryKey === 'function'
        ? getShowCategoryKey(matched)
        : (typeof detectShowCategoryFromText === 'function' ? detectShowCategoryFromText(text) : '');
      if (!key || !distribution[key]) key = 'other';
      distribution[key] += 1;
    });

    const cards = readJson(COLLECTION_KEY, { items: [] });
    const newCards = (Array.isArray(cards.items) ? cards.items : []).filter(item => inRange(Number(item.createdAt) || 0, period));
    const cardCount = newCards.reduce((sum, item) => sum + Math.max(1, Number(item.qty) || 1), 0);

    const ledger = readJson(LEDGER_KEY, { entries: [] });
    let expense = 0;
    (Array.isArray(ledger.entries) ? ledger.entries : []).forEach(entry => {
      if (!inRange(entry.date, period) || entry.type === 'income') return;
      expense += Number(entry.amount) || 0;
    });
    newCards.forEach(item => { expense += (Number(item.buyPrice) || 0) * (Number(item.acquiredQty || item.qty) || 0); });

    const watch = readJson(WATCH_KEY, {});
    const watched = Object.keys(watch).filter(id => inRange(Number(watch[id]), period)).length;
    let merit = 0;
    try { merit = Number.parseInt(localStorage.getItem(WOODFISH_KEY) || '0', 10) || 0; } catch (e) { /* ignore */ }

    return { visits: visits.length, cities, distribution, cardCount, expense, watched, merit };
  }

  function titleFor(stats, type) {
    if (!stats.visits) return '云追星也在场';
    if (stats.visits >= 6) return '巡演特种兵 · 满格出动';
    if (stats.visits >= 3) return '奔赴现场 · 一路生花';
    if (stats.distribution.festival >= 1) return '音乐节常驻 · 自由随风';
    if (type === 'year') return '年度追星家 · 步步有回响';
    return '温柔赴约 · 每次都值得';
  }
  function messageFor(stats, type) {
    const scope = type === 'week' ? '这一周' : (type === 'month' ? '这一个月' : '这一年');
    const cityText = stats.cities.length ? `走过 ${stats.cities.slice(0, 3).join(' · ')}${stats.cities.length > 3 ? ' 等' : ''}` : '把心动存进日常';
    return `${scope}${cityText}，看了 ${stats.visits} 场演出，收下 ${stats.cardCount} 张小卡。愿下一程仍有灯海与回应。`;
  }
  function money(value) { return `¥${Number(value || 0).toLocaleString('zh-CN')}`; }
  function fanColor() {
    try {
      if (typeof getMemberHex === 'function') {
        const hex = getMemberHex('ONER');
        if (/^#[0-9a-f]{3,8}$/i.test(String(hex || ''))) return hex;
      }
      if (typeof ARTIST_COLORS !== 'undefined' && ARTIST_COLORS.ONER && ARTIST_COLORS.ONER.hex) return ARTIST_COLORS.ONER.hex;
    } catch (e) { /* ignore */ }
    return '#DD0514';
  }

  // ================= 派件与未读 =================
  function receipts() { return readJson(RECEIPT_KEY, {}); }
  function saveReceipts(value) { writeJson(RECEIPT_KEY, value); }
  function refreshUnreadDots() {
    const pending = Object.keys(receipts()).some(key => {
      const r = receipts()[key];
      return r && r.deliveredAt && !r.remindedAt;
    });
    ['postcard-unread-dot', 'postcard-unread-dot-footprint'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.classList.toggle('hidden', !pending);
    });
    return pending;
  }

  function ensureDelivery(autoPop) {
    const all = receipts();
    const due = duePeriods();
    let changed = false;
    due.forEach(period => {
      if (all[period.key]) return;
      all[period.key] = { deliveredAt: Date.now(), remindedAt: 0, type: period.type, label: period.label };
      changed = true;
    });
    if (changed) saveReceipts(all);
    const pendingKey = Object.keys(all).find(key => all[key] && all[key].deliveredAt && !all[key].remindedAt);
    refreshUnreadDots();
    const modalEl = MODAL();
    const modalClosed = !modalEl || modalEl.classList.contains('hidden');
    if (autoPop && pendingKey && !state.reminderShown && modalClosed) {
      state.reminderShown = true;
      const meta = all[pendingKey];
      const period = meta.type === 'week'
        ? recentPeriods('week', 1).find(p => p.key === pendingKey)
        : (meta.type === 'month' ? recentPeriods('month', 1).find(p => p.key === pendingKey) : null);
      setTimeout(() => openPostcardReminder(period || { type: meta.type, key: pendingKey, label: meta.label, stamp: pendingKey }), 600);
    }
    return all;
  }

  // ================= 弹窗 =================
  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  }

  function statsHtml(stats) {
    const amount = state.hideAmounts ? '<span class="postcard-private">••••</span>' : money(stats.expense);
    return `<div class="postcard-stat-grid">
      <div><b>${stats.visits}</b><span>观演场次</span></div>
      <div><b>${stats.cities.length}</b><span>解锁城市</span></div>
      <div><b>${stats.cardCount}</b><span>新增小卡</span></div>
      <div><b>${stats.watched}</b><span>物料观看</span></div>
      <div><b>${stats.merit}</b><span>累计功德</span></div>
      <div><b>${amount}</b><span>周期花销</span></div>
    </div>`;
  }

  function cardHtml(period, stats) {
    const color = fanColor();
    const dist = stats.distribution || {};
    return `<div class="postcard-paper" style="--postcard-accent:${esc(color)}">
      <div class="postcard-paper-top">
        <div class="postcard-postmark"><strong>ONERLAND POST</strong><span>${esc(period.stamp || period.key)}</span></div>
        <div class="postcard-wax" title="粉籍应援色火漆">✦</div>
      </div>
      <div class="postcard-heading">${esc(titleFor(stats, period.type))}</div>
      <div class="postcard-period">${esc(period.label)} · ${esc(period.start)} — ${esc(period.end)}</div>
      <p class="postcard-message">${esc(messageFor(stats, period.type))}</p>
      ${statsHtml(stats)}
      <div class="postcard-distribution">🎤 巡演 ${dist.tour || 0} · 🎪 音乐节 ${dist.festival || 0} · 🎂 周年派对 ${dist.anniversary || 0} · ✨ 其他 ${dist.other || 0}</div>
      <div class="postcard-paper-foot">ONERLAND · 追星明信片 · 本机生成</div>
    </div>`;
  }

  function renderMailbox() {
    const body = BODY();
    if (!body) return;
    const periods = recentPeriods(state.tab, 12);
    const all = receipts();
    const tabs = [['week', '🗓️ 周报'], ['month', '📅 月报'], ['year', '🎆 年报']];
    const list = periods.map(period => {
      const stats = collectStats(period);
      const receipt = all[period.key];
      const unread = receipt && receipt.deliveredAt && !receipt.remindedAt;
      return `<button type="button" class="postcard-list-item${state.key === period.key ? ' is-active' : ''}" onclick="openPostcardPeriod('${esc(period.type)}','${esc(period.key)}')">
        <span class="postcard-list-stamp">${esc(period.stamp || period.key)}</span>
        <span class="postcard-list-label">${esc(period.label)}${unread ? ' <i class="postcard-mini-dot"></i>' : ''}</span>
        <span class="postcard-list-meta">${stats.visits} 场 · ${stats.cities.length} 城</span>
      </button>`;
    }).join('');
    let detail = '';
    const selected = periods.find(p => p.key === state.key);
    if (selected) {
      detail = `${cardHtml(selected, collectStats(selected))}
        <div class="postcard-detail-actions">
          <button type="button" class="tour-action-btn" onclick="togglePostcardAmounts()">${state.hideAmounts ? '👁️ 显示金额' : '🙈 隐藏金额'}</button>
          <button type="button" class="tour-action-btn" onclick="downloadPostcardImage('${esc(selected.type)}','${esc(selected.key)}')">⬇️ 保存明信片长图</button>
        </div>`;
    } else {
      detail = '<div class="postcard-empty">点击左侧邮戳，拆开这一期的明信片 ✉️</div>';
    }
    body.innerHTML = `<div class="postcard-tabs">${tabs.map(([key, label]) => `<button type="button" class="postcard-tab${state.tab === key ? ' is-active' : ''}" onclick="setPostcardTab('${key}')">${label}</button>`).join('')}</div>
      <div class="postcard-mailbox-layout"><div class="postcard-list">${list}</div><div class="postcard-detail">${detail}</div></div>`;
  }

  function openPostcardMailbox() {
    const modal = MODAL();
    if (!modal) return;
    modal.classList.remove('hidden');
    state.key = '';
    renderMailbox();
  }
  function closePostcardModal() {
    const modal = MODAL();
    if (modal) modal.classList.add('hidden');
  }
  function setPostcardTab(type) {
    state.tab = ['week', 'month', 'year'].includes(type) ? type : 'week';
    state.key = '';
    renderMailbox();
  }
  function openPostcardPeriod(type, key) {
    const period = recentPeriods(type, 12).find(p => p.key === key);
    if (!period) return;
    state.tab = type;
    state.key = key;
    const all = receipts();
    if (!all[key]) all[key] = { deliveredAt: Date.now(), remindedAt: Date.now(), type, label: period.label };
    else if (!all[key].remindedAt) all[key].remindedAt = Date.now();
    saveReceipts(all);
    refreshUnreadDots();
    renderMailbox();
  }
  function togglePostcardAmounts() {
    state.hideAmounts = !state.hideAmounts;
    try { localStorage.setItem(PRIVACY_KEY, state.hideAmounts ? '1' : '0'); } catch (e) { /* ignore */ }
    renderMailbox();
  }

  function openPostcardReminder(period) {
    const wrap = REMINDER();
    const host = document.getElementById('postcard-reminder-envelope');
    if (!wrap || !host) return;
    const stats = collectStats(period);
    host.innerHTML = `<div class="postcard-reminder-card" style="--postcard-accent:${esc(fanColor())}">
      <div class="postcard-reminder-seal">✦</div>
      <div class="postcard-reminder-kicker">✉️ 新明信片送达 · ${esc(period.stamp || period.key)}</div>
      <h4>${esc(titleFor(stats, period.type))}</h4>
      <p>${esc(messageFor(stats, period.type))}</p>
      <div class="postcard-reminder-actions">
        <button type="button" class="tour-action-btn" onclick="closePostcardReminder()">稍后再拆</button>
        <button type="button" class="tour-action-btn" onclick="openPostcardFromReminder('${esc(period.type)}','${esc(period.key)}')">拆开看看 →</button>
      </div>
    </div>`;
    wrap.classList.remove('hidden');
    const all = receipts();
    if (all[period.key]) all[period.key].remindedAt = Date.now();
    saveReceipts(all);
    refreshUnreadDots();
  }
  function closePostcardReminder() {
    const wrap = REMINDER();
    if (wrap) wrap.classList.add('hidden');
  }
  function openPostcardFromReminder(type, key) {
    closePostcardReminder();
    openPostcardMailbox();
    setPostcardTab(type);
    openPostcardPeriod(type, key);
  }

  // ================= 高清竖版长图导出（3:4，纯 Canvas 绘制，不读取任何图片文件） =================
  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
  function wrapText(ctx, text, x, y, maxWidth, lineHeight, maxLines) {
    const chars = String(text || '').split('');
    let line = '';
    let lines = 0;
    for (let i = 0; i < chars.length; i += 1) {
      const test = line + chars[i];
      if (ctx.measureText(test).width > maxWidth && line) {
        ctx.fillText(line, x, y);
        y += lineHeight;
        lines += 1;
        line = chars[i];
        if (lines >= maxLines - 1) break;
      } else {
        line = test;
      }
    }
    if (line && lines < maxLines) ctx.fillText(line, x, y);
  }

  function downloadPostcardImage(type, key) {
    const period = recentPeriods(type, 12).find(p => p.key === key);
    if (!period) return;
    const stats = collectStats(period);
    const W = 900;
    const H = 1200;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    const color = fanColor();

    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#f8fafc');
    bg.addColorStop(0.55, '#e8edf3');
    bg.addColorStop(1, '#cbd5e1');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    ctx.save();
    ctx.shadowColor = 'rgba(71,85,105,0.28)';
    ctx.shadowBlur = 42;
    ctx.shadowOffsetY = 18;
    const paper = ctx.createLinearGradient(0, 70, W, H - 70);
    paper.addColorStop(0, '#ffffff');
    paper.addColorStop(1, '#f1f5f9');
    ctx.fillStyle = paper;
    roundRect(ctx, 52, 54, W - 104, H - 108, 32);
    ctx.fill();
    ctx.restore();

    ctx.strokeStyle = 'rgba(148,163,184,0.55)';
    ctx.lineWidth = 2;
    roundRect(ctx, 78, 80, W - 156, H - 160, 22);
    ctx.stroke();

    // 邮戳
    ctx.fillStyle = '#475569';
    ctx.font = 'bold 27px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText('ONERLAND POST', 110, 150);
    ctx.fillStyle = '#64748b';
    ctx.font = '20px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText(period.stamp || period.key, 112, 182);
    ctx.setLineDash([8, 7]);
    roundRect(ctx, 96, 116, 330, 88, 12);
    ctx.stroke();
    ctx.setLineDash([]);

    // 火漆印章
    ctx.save();
    ctx.shadowColor = color;
    ctx.shadowBlur = 24;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(W - 158, 162, 52, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 36px serif';
    ctx.textAlign = 'center';
    ctx.fillText('✦', W - 158, 175);
    ctx.textAlign = 'left';

    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 48px -apple-system, BlinkMacSystemFont, sans-serif';
    wrapText(ctx, titleFor(stats, period.type), 110, 282, W - 220, 62, 2);
    ctx.fillStyle = '#64748b';
    ctx.font = '22px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText(`${period.label} · ${period.start} — ${period.end}`, 112, 400);

    ctx.strokeStyle = color;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(110, 430);
    ctx.lineTo(238, 430);
    ctx.stroke();

    ctx.fillStyle = '#334155';
    ctx.font = '25px -apple-system, BlinkMacSystemFont, sans-serif';
    wrapText(ctx, messageFor(stats, period.type), 112, 490, W - 224, 42, 4);

    const rows = [
      ['🎤 观演场次', String(stats.visits)],
      ['📍 解锁城市', String(stats.cities.length)],
      ['🃏 新增小卡', String(stats.cardCount)],
      ['📺 物料观看', String(stats.watched)],
      ['🪵 累计功德', String(stats.merit)],
      ['💰 周期花销', state.hideAmounts ? '••••' : money(stats.expense)]
    ];
    rows.forEach((row, i) => {
      const y = 690 + i * 66;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(226,232,240,0.82)' : 'rgba(248,250,252,0.9)';
      roundRect(ctx, 108, y - 34, W - 216, 54, 14);
      ctx.fill();
      ctx.fillStyle = '#475569';
      ctx.font = '23px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.fillText(row[0], 132, y + 2);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 25px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.fillText(row[1], W - 136, y + 2);
      ctx.textAlign = 'left';
    });

    ctx.fillStyle = '#94a3b8';
    ctx.font = '20px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText('ONERLAND · 每一段追星时光都值得被寄出', 112, H - 116);

    try {
      canvas.toBlob(blob => {
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `ONERLAND-明信片-${period.key}.png`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
        if (typeof showToast === 'function') showToast('✅ 明信片长图已保存到本地');
      }, 'image/png');
    } catch (e) {
      if (typeof showToast === 'function') showToast('⚠️ 长图生成失败，请重试');
    }
  }

  // ================= 指南同步 =================
  function registerGuide() {
    const items = window.HELP_GUIDE_ITEMS || (typeof HELP_GUIDE_ITEMS !== 'undefined' ? HELP_GUIDE_ITEMS : null);
    if (!Array.isArray(items) || items.some(item => item && item.id === 'postcard')) return;
    items.push({
      id: 'postcard',
      icon: '✉️',
      title: '追星明信片',
      subtitle: '每周日 20:00 / 每月 1 日 / 12 月 31 日起自动派件',
      keywords: ['明信片', '信箱', '周报', '月报', '年报', '邮戳', '火漆', '长图', '隐藏金额'],
      points: [
        { t: '✉️ 自动派件与未读提醒', d: '周报在每周日 20:00 起（或下周首次打开页面时）派件，月报在每月 1 日首次打开时派上月，年报从 12 月 31 日起或次年 1 月首次打开时派发。到点后会显示带红点的「✉️ 明信片」入口并弹出一次拆信浮窗，关闭即标记本期已提醒，不重复打扰。' },
        { t: '📬 信箱与隐私', d: '「🎫 足迹」页顶部或首页右上角的「✉️ 追星明信片」都可打开信箱，切换周报 / 月报 / 年报查看当期与历史明信片；周期花销可点「🙈 隐藏金额」切换为圆点，设置只存本机。' },
        { t: '🎨 明信片内容与长图', d: '冷白银灰微拟态纸张，右上角带 ONERLAND POST 邮戳（如 2026-W48 / 2026-11）与粉籍应援色火漆印章；自动汇总该周期足迹场次与城市、巡演/音乐节/周年派对分布、新增小卡与花销、物料观看条数、电子木鱼累计功德，并生成专属称号与寄语。点「⬇️ 保存明信片长图」在本机生成 3:4 高清竖版 PNG，不上传服务器。' }
      ]
    });
    if (typeof renderHelpGuide === 'function') renderHelpGuide();
  }

  // 全局入口
  window.openPostcardMailbox = openPostcardMailbox;
  window.closePostcardModal = closePostcardModal;
  window.setPostcardTab = setPostcardTab;
  window.openPostcardPeriod = openPostcardPeriod;
  window.togglePostcardAmounts = togglePostcardAmounts;
  window.downloadPostcardImage = downloadPostcardImage;
  window.openPostcardReminder = openPostcardReminder;
  window.closePostcardReminder = closePostcardReminder;
  window.openPostcardFromReminder = openPostcardFromReminder;
  window.ensurePostcardDelivery = ensureDelivery;

  function boot() {
    registerGuide();
    setTimeout(() => { try { ensureDelivery(true); } catch (e) { /* ignore */ } }, 900);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
