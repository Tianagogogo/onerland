#!/usr/bin/env node
/**
 * 生成 ONERLAND 演出日历订阅文件：data/shows-calendar.ics
 *
 * 规则：
 * - 读取 data/shows-fallback.json（与网站 / 安卓 / iOS 组件同一份数据源）
 * - 跳过 ARCHIVE| 历史档案与 canceled 场次
 * - 日期按 Asia/Shanghai 计算，仅保留今天及以后的场次
 * - 连开多天按开始日期输出全天事件；同场有 endDate 时覆盖到结束日次日
 *
 * 用法：
 *   node scripts/generate-shows-ics.mjs
 */

import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(import.meta.dirname, '..');
const SHOWS_FILE = path.join(ROOT, 'data/shows-fallback.json');
const ICS_FILE = path.join(ROOT, 'data/shows-calendar.ics');
const TZ_OFFSET_MS = 8 * 60 * 60 * 1000;

function pad2(n) {
  return String(n).padStart(2, '0');
}

function ymdParts(dateKey) {
  return dateKey.split('-').map(Number);
}

function dateKeyText(y, m, d) {
  return `${y}-${pad2(m)}-${pad2(d)}`;
}

function shanghaiToday(now) {
  const d = new Date(now.getTime() + TZ_OFFSET_MS);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate() };
}

function normalizeDate(raw) {
  const m = String(raw == null ? '' : raw).match(/(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})/);
  if (!m) return '';
  return dateKeyText(Number(m[1]), Number(m[2]), Number(m[3]));
}

function dateFromTitle(title) {
  const parts = String(title || '').split('|');
  for (let i = parts.length - 1; i >= 0; i--) {
    const date = normalizeDate(parts[i]);
    if (date) return date;
  }
  return '';
}

function parseMeta(platform) {
  const raw = String(platform || '');
  if (!raw.startsWith('META:')) return {};
  try {
    const meta = JSON.parse(raw.slice(5));
    return meta && typeof meta === 'object' ? meta : {};
  } catch (e) {
    return {};
  }
}

function stationTail(text) {
  const t = String(text || '').trim();
  const dot = Math.max(t.lastIndexOf('·'), t.lastIndexOf('•'));
  if (dot >= 0 && dot + 1 < t.length) {
    const tail = t.slice(dot + 1).trim();
    if (tail.endsWith('站')) return tail;
  }
  return '';
}

function stationFrom(theme, titleBody, city, venue) {
  const cityText = String(city || '').trim().replace(/市$/, '');
  return stationTail(theme)
    || stationTail(titleBody)
    || (cityText ? (cityText.endsWith('站') ? cityText : `${cityText}站`) : '')
    || String(venue || '').trim()
    || '演出';
}

function addDays(dateKey, days) {
  const [y, m, d] = ymdParts(dateKey);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dateKeyText(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

function compactDate(dateKey) {
  return dateKey.replace(/-/g, '');
}

function icsStamp(date) {
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

function icsEsc(value) {
  return String(value == null ? '' : value)
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

function foldLine(line) {
  if (Buffer.byteLength(line, 'utf8') <= 75) return line;
  const out = [];
  let current = '';
  let bytes = 0;
  for (const ch of line) {
    const size = Buffer.byteLength(ch, 'utf8');
    const limit = out.length === 0 ? 75 : 74;
    if (bytes + size > limit) {
      out.push(current);
      current = ` ${ch}`;
      bytes = 1 + size;
    } else {
      current += ch;
      bytes += size;
    }
  }
  if (current) out.push(current);
  return out.join('\r\n');
}

export function buildShowsCalendar(rows, now = new Date()) {
  const today = shanghaiToday(now);
  const todayKey = dateKeyText(today.y, today.m, today.d);
  const events = [];

  if (Array.isArray(rows)) {
    for (const row of rows) {
      if (!row || typeof row !== 'object') continue;
      const title = String(row.title || '').trim();
      if (title.startsWith('ARCHIVE|')) continue;
      const meta = parseMeta(row.platform);
      const status = String(meta.status || '').trim().toLowerCase();
      if (status === 'canceled' || status === 'cancelled') continue;

      const date = normalizeDate(meta.date) || dateFromTitle(title);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < todayKey) continue;

      const titleParts = title.split('|').map(part => part.trim());
      const artist = titleParts[0] || 'ONER';
      const titleBody = titleParts[1] || String(meta.theme || '').trim();
      const venue = String(meta.venue || titleParts[2] || '').trim();
      const city = String(meta.city || '').trim();
      const station = stationFrom(meta.theme, titleBody, city, venue);
      const endDateRaw = normalizeDate(meta.endDate);
      const endDate = endDateRaw && endDateRaw >= date ? endDateRaw : date;
      const uidSeed = row.id != null && String(row.id).trim()
        ? `show-${String(row.id).trim()}`
        : `show-${date}-${station}`;
      events.push({
        date,
        endDate,
        uid: `onerland-${uidSeed.replace(/[^a-zA-Z0-9_-]+/g, '-')}@onerland.com`,
        summary: `🎫 ONERLAND 演出：${artist} · ${station}`,
        location: venue || city || station,
        description: [
          `艺人：${artist}`,
          `场次：${titleBody || station}`,
          `日期：${date}${endDate !== date ? ` 至 ${endDate}` : ''}`,
          `地点：${venue || city || station}`,
          '',
          '详情与最新变动：https://onerland.com/?mode=full&go=shows'
        ].join('\n')
      });
    }
  }

  events.sort((a, b) => a.date.localeCompare(b.date) || a.uid.localeCompare(b.uid));
  const dtstamp = icsStamp(now);
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//ONERLAND//Shows Subscription//CN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:ONERLAND 演出日历',
    'X-WR-TIMEZONE:Asia/Shanghai',
    'X-PUBLISHED-TTL:PT6H',
    'REFRESH-INTERVAL;VALUE=DURATION:PT6H'
  ];

  for (const event of events) {
    lines.push(
      'BEGIN:VEVENT',
      `UID:${event.uid}`,
      `DTSTAMP:${dtstamp}`,
      `DTSTART;VALUE=DATE:${compactDate(event.date)}`,
      `DTEND;VALUE=DATE:${compactDate(addDays(event.endDate, 1))}`,
      `SUMMARY:${icsEsc(event.summary)}`,
      `LOCATION:${icsEsc(event.location)}`,
      `DESCRIPTION:${icsEsc(event.description)}`,
      'URL:https://onerland.com/?mode=full&go=shows',
      'STATUS:CONFIRMED',
      'TRANSP:TRANSPARENT',
      'BEGIN:VALARM',
      'TRIGGER:-P1D',
      'ACTION:DISPLAY',
      `DESCRIPTION:${icsEsc('明天就是演出啦，记得确认行程')}`,
      'END:VALARM',
      'END:VEVENT'
    );
  }

  lines.push('END:VCALENDAR');
  return lines.map(foldLine).join('\r\n') + '\r\n';
}

async function main() {
  const raw = await readFile(SHOWS_FILE, 'utf8');
  const rows = JSON.parse(raw);
  const ics = buildShowsCalendar(rows, new Date());
  await writeFile(ICS_FILE, ics);
  const count = (ics.match(/BEGIN:VEVENT/g) || []).length;
  console.log(`✓ 已生成 data/shows-calendar.ics（${count} 场待开演）`);
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  main().catch(err => {
    console.error(`✗ 生成日历失败：${err && err.message ? err.message : err}`);
    process.exit(1);
  });
}