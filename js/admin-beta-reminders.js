/* ONERLAND 管理员试用 · 4 二次开票提醒（复用演出轮次；站内到点提醒 + 日历导出/订阅） */
(function () {
  'use strict';
  const SUBS_KEY = 'onerland_admin_beta_sale_subs_v1';
  const FIRED_KEY = 'onerland_admin_beta_sale_fired_v1';
  let timer = 0;

  function allowed() { return Boolean(window.AdminBeta && AdminBeta.isAllowed()); }
  function read(key, fallback) { try { const o = JSON.parse(localStorage.getItem(key) || 'null'); return o == null ? fallback : o; } catch (e) { return fallback; } }
  function write(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* ignore */ } }
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
  function parseSh(raw) {
    if (typeof window.parseLocalTime === 'function') return window.parseLocalTime(raw);
    const m = String(raw || '').match(/(\d{4})[-/](\d{1,2})[-/](\d{1,2})[ T](\d{1,2}):(\d{2})/);
    return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4] - 8, +m[5]) : NaN;
  }
  function shParts(ts) {
    const d = new Date(ts);
    const parts = new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(d);
    const get = t => (parts.find(p => p.type === t) || {}).value || '';
    return `${get('year')}-${get('month')}-${get('day')} ${get('hour')}:${get('minute')}`;
  }
  function roundName(r) {
    if (typeof window.saleRoundDisplayName === 'function') { try { return window.saleRoundDisplayName(r, 0); } catch (e) { /* ignore */ } }
    return r.displayName || r.round_name || r.name || '开票';
  }
  function statusOf(r) { return String(r && r.status || '').toLowerCase(); }
  function allFutureRounds(now) {
    const rows = [];
    const records = typeof window.getMergedShowRecords === 'function' ? window.getMergedShowRecords() : [];
    (records || []).forEach(entry => {
      const item = entry && entry.item;
      if (!item || entry.isArchive) return;
      let rounds = Array.isArray(item.rounds) ? item.rounds : [];
      if (!rounds.length && typeof window.getEventStatus === 'function') {
        try { rounds = (getEventStatus(item, now).allRounds || []).map(r => ({ sale_time: r.sale_time, round_name: r.round_name || r.displayName, displayName: r.displayName, platform: r.platform, status: r.status })); } catch (e) { rounds = []; }
      }
      rounds.forEach(r => {
        if (!r || !r.sale_time) return;
        const ts = parseSh(r.sale_time);
        if (!Number.isFinite(ts) || ts <= now) return;
        const st = statusOf(r);
        if (st === 'soldout' || st === 'pending' || st === 'open') return;
        const label = roundName(r);
        rows.push({ key: `${item.cloudId || item.city || item.title || ''}|${r.sale_time}|${label}`, cloudId: String(item.cloudId || ''), city: item.city || item.title || '', venue: item.venue || '', title: item.title || item.city || '', sale_time: String(r.sale_time), ts, label, platform: r.platform || '', status: st });
      });
    });
    return rows.sort((a, b) => a.ts - b.ts);
  }
  function subscribedMap() {
    const list = read(SUBS_KEY, []);
    return new Map((Array.isArray(list) ? list : []).map(x => [String(x.key), x]));
  }
  function toggleSub(row) {
    const map = subscribedMap();
    if (map.has(row.key)) map.delete(row.key);
    else map.set(row.key, { key: row.key, cloudId: row.cloudId, city: row.city, venue: row.venue, title: row.title, saleTime: row.sale_time, label: row.label, ts: row.ts, createdAt: Date.now() });
    write(SUBS_KEY, Array.from(map.values()));
  }
  function icsEsc(v) { return String(v == null ? '' : v).replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;'); }
  function icsStamp(ts) { return new Date(ts).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z'); }
  function buildIcs(rows) {
    const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//ONERLAND//Sale Reminder//CN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:ONERLAND 开票提醒'];
    rows.forEach(r => {
      const start = Math.floor(r.ts / 1000), end = start + 15 * 60;
      lines.push('BEGIN:VEVENT',
        `UID:${icsEsc(String(r.key).replace(/[^a-zA-Z0-9_-]+/g, '-'))}@onerland.pages.dev`,
        `DTSTAMP:${icsStamp(Date.now())}`,
        `DTSTART:${icsStamp(r.ts)}`,
        `DTEND:${icsStamp(r.ts + 15 * 60000)}`,
        `SUMMARY:${icsEsc(`🎫 ONERLAND${r.label}提醒：${r.city}`)}`,
        `LOCATION:${icsEsc(r.venue || r.city || '')}`,
        `DESCRIPTION:${icsEsc(`轮次：${r.label}\n开票时间：${shParts(r.ts)}（北京时间）\n平台：${r.platform || '以官宣为准'}\n地点：${r.venue || r.city || ''}`)}`,
        'BEGIN:VALARM', 'TRIGGER:-PT15M', 'ACTION:DISPLAY', `DESCRIPTION:${icsEsc('还有 15 分钟开票，提前登录准备')}`, 'END:VALARM',
        'BEGIN:VALARM', 'TRIGGER:-PT3M', 'ACTION:DISPLAY', `DESCRIPTION:${icsEsc('还有 3 分钟开票，准备刷新')}`, 'END:VALARM',
        'END:VEVENT');
    });
    lines.push('END:VCALENDAR');
    return lines.join('\r\n') + '\r\n';
  }
  function downloadIcs(rows) {
    const blob = new Blob([buildIcs(rows)], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `onerland-sale-reminders-${new Date().toISOString().slice(0, 10)}.ics`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }
  function fire(level, row, diff) {
    const mins = Math.ceil(diff / 60000);
    let text = '';
    if (level === '15') text = `⏰ 开票提醒：${row.city}「${row.label}」还有约 ${Math.max(1, mins)} 分钟（${shParts(row.ts)} 北京时间）`;
    else if (level === '3') text = `⏰ 马上开票：${row.city}「${row.label}」还有不到 3 分钟，准备刷新！`;
    else text = `🎫 开票时间到：${row.city}「${row.label}」现在开票（${shParts(row.ts)} 北京时间）`;
    if (window.AdminBeta) window.AdminBeta.toast(text, 'success');
    else if (typeof window.showToast === 'function') window.showToast(text, 'success');
  }
  function checkReminders() {
    if (!allowed()) return;
    const now = Date.now();
    const subs = Array.from(subscribedMap().values()).filter(r => Number.isFinite(Number(r.ts)) && Number(r.ts) > now - 6 * 3600000);
    if (!subs.length) return;
    const fired = read(FIRED_KEY, {}) || {};
    let changed = false;
    subs.forEach(r => {
      const ts = Number(r.ts), diff = ts - now;
      const levels = [['15', 15 * 60000], ['3', 3 * 60000], ['0', 0]];
      levels.forEach(([lv, lead]) => {
        const key = `${r.key}|${lv}`;
        if (fired[key]) return;
        const should = lv === '0' ? (diff <= 0 && diff > -6 * 3600000) : (diff <= lead && diff > 0);
        if (should) { fired[key] = now; changed = true; fire(lv, r, diff); }
      });
    });
    if (changed) write(FIRED_KEY, fired);
  }
  function ensureTimer() {
    if (timer) return;
    timer = setInterval(checkReminders, 20000);
  }
  function render(body, h) {
    if (!allowed()) { body.innerHTML = '<p class="ab-empty">仅管理员可用</p>'; return; }
    const now = Date.now();
    const rows = allFutureRounds(now);
    const subs = subscribedMap();
    const subRows = Array.from(subs.values()).sort((a, b) => Number(a.ts) - Number(b.ts));
    body.innerHTML = `<div class="ab-panel ab-rem-panel">
      <p class="ab-note">复用现有演出轮次（预售 / 一开 / 二开 / 三开等），按北京时间判断。站内提醒在页面打开时到点弹出；日历可单轮存系统日历，或导出全部订阅 .ics。不接入任何推送服务。</p>
      <div class="ab-rem-head">
        <h4>可设置的开票轮次（${rows.length}）</h4>
        <button type="button" class="ab-soft" id="ab-rem-export-all"${subRows.length ? '' : ' disabled'}>📅 导出已订阅日历 .ics（${subRows.length}）</button>
      </div>
      <div class="ab-rem-list">${rows.length ? rows.map(r => {
        const on = subs.has(r.key);
        return `<article class="ab-rem-item${on ? ' is-on' : ''}">
          <div class="ab-rem-main"><strong>${esc(r.city)} · ${esc(r.label)}</strong><span>${esc(shParts(r.ts))}（北京时间）${r.venue ? ' · ' + esc(r.venue) : ''}${r.platform ? ' · ' + esc(r.platform) : ''}</span></div>
          <div class="ab-rem-actions">
            <button type="button" class="ab-${on ? 'soft' : 'primary'}" data-rem-toggle="${esc(r.key)}">${on ? '✓ 已订阅站内' : '🔔 订阅站内'}</button>
            <button type="button" class="ab-soft" data-rem-ics="${esc(r.key)}">📅 单轮存日历</button>
          </div>
        </article>`;
      }).join('') : '<p class="ab-empty">暂无未来的开票轮次（待官宣 / 已售罄 / 已开票不列入）</p>'}</div>
      <p class="ab-note" id="ab-rem-status">已订阅 ${subRows.length} 轮；站内提醒已在本页每 20 秒检查一次，离开页面不会后台提醒。</p>
    </div>`;
    const rowMap = new Map(rows.map(r => [r.key, r]));
    body.querySelectorAll('[data-rem-toggle]').forEach(btn => btn.addEventListener('click', () => {
      const row = rowMap.get(btn.dataset.remToggle);
      if (!row) return;
      toggleSub(row);
      render(body, h);
      h.toast(subscribedMap().has(row.key) ? '已订阅站内开票提醒' : '已取消该轮提醒');
    }));
    body.querySelectorAll('[data-rem-ics]').forEach(btn => btn.addEventListener('click', () => {
      const row = rowMap.get(btn.dataset.remIcs);
      if (!row) return;
      try {
        if (typeof window.exportSaleRoundICS === 'function' && /^\d+$/.test(row.cloudId)) {
          window.exportSaleRoundICS(row.cloudId, row.sale_time);
          return;
        }
      } catch (e) { /* fallback */ }
      downloadIcs([row]);
      h.toast('已下载单轮日历文件，打开后可添加到系统日历');
    }));
    const exportBtn = body.querySelector('#ab-rem-export-all');
    if (exportBtn) exportBtn.addEventListener('click', () => {
      const list = Array.from(subscribedMap().values());
      if (!list.length) return h.errToast('请先订阅至少一轮');
      downloadIcs(list);
      h.toast('已导出订阅日历 .ics，可导入系统日历订阅');
    });
  }

  function injectHomeEntry() {
    const anchor = document.getElementById('home-timeline-block');
    let box = document.getElementById('admin-beta-reminder-entry');
    if (!window.AdminBeta || !allowed()) { if (box) box.remove(); return; }
    if (!anchor || !anchor.parentElement) return;
    if (!box) {
      box = document.createElement('div');
      box.id = 'admin-beta-reminder-entry';
      box.className = 'ab-rem-home-entry';
      box.innerHTML = '<button type="button" class="tour-action-btn tour-action-btn--mini ab-rem-home-btn">⏰ 开票 / 二开提醒设置（管理员试用）</button>';
      box.querySelector('button').addEventListener('click', () => AdminBeta.open('reminders'));
      anchor.insertAdjacentElement('afterend', box);
    }
  }

  if (window.AdminBeta) {
    AdminBeta.register({ id: 'reminders', label: '⏰ 二开提醒', render });
    document.addEventListener('DOMContentLoaded', () => { ensureTimer(); checkReminders(); injectHomeEntry(); });
    document.addEventListener('admin-beta-change', ev => { injectHomeEntry(); if (ev.detail && ev.detail.allowed) { ensureTimer(); checkReminders(); } });
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkReminders(); });
    window.AdminBetaSaleReminders = { checkNow: checkReminders, allFutureRounds, buildIcs: null };
  }
})();