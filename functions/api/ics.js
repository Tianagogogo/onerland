// 📅 开票提醒 .ics 生成端点
// 为什么需要它：iOS Safari 无法直接打开前端生成的 blob: .ics（点击后什么都不发生），
// 换成一个真实响应头为 text/calendar 的地址，Safari 才会弹「添加到日历」。
export async function onRequestGet({ request }) {
  const u = new URL(request.url);
  const q = k => String(u.searchParams.get(k) || '').trim();
  const esc = v => String(v || '')
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
  const stamp = ts => new Date(ts * 1000).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

  const summary = q('summary') || 'ONERLAND 开票提醒';
  const start = Number(q('start')) || 0;
  if (!start) {
    return new Response('missing start', { status: 400, headers: { 'content-type': 'text/plain; charset=utf-8' } });
  }
  const end = Number(q('end')) || start + 15 * 60;
  const loc = q('loc');
  const desc = (q('desc') || '').replace(/\\n/g, '\n');
  const uid = (q('uid') || `onerland-${start}`).replace(/[^a-zA-Z0-9_-]+/g, '-') || 'onerland-reminder';

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//ONERLAND//Sale Round//CN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${uid}@onerland.pages.dev`,
    `DTSTAMP:${stamp(Math.floor(Date.now() / 1000))}`,
    `DTSTART:${stamp(start)}`,
    `DTEND:${stamp(end)}`,
    `SUMMARY:${esc(summary)}`,
    `LOCATION:${esc(loc)}`,
    `DESCRIPTION:${esc(desc)}`,
    'STATUS:CONFIRMED',
    'SEQUENCE:0',
    'BEGIN:VALARM',
    'TRIGGER:-PT15M',
    'ACTION:DISPLAY',
    `DESCRIPTION:${esc('还有 15 分钟开票，准备刷新')}`,
    'END:VALARM',
    'BEGIN:VALARM',
    'TRIGGER:-PT3M',
    'ACTION:DISPLAY',
    `DESCRIPTION:${esc('还有 3 分钟开票，马上开抢')}`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR'
  ];

  return new Response(lines.join('\r\n') + '\r\n', {
    headers: {
      'content-type': 'text/calendar; charset=utf-8',
      'content-disposition': 'inline; filename="onerland-reminder.ics"',
      'cache-control': 'no-store'
    }
  });
}
