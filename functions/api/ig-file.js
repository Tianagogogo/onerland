// Cloudflare Pages Function: /api/ig-file
// IG 原图 / 高清版下载代理（访客可看可存）：
//   1) 只允许 ig/ 前缀下的归档文件，禁止路径穿越
//   2) 以同源附件形式返回，供「保存原图 / 保存高清版」触发浏览器下载
const PUBLIC_BASE = 'https://img.onerland.com/';
const KEY_RE = /^ig\/(?:(?:originals|display)\/[A-Za-z0-9_-]+\/[A-Za-z0-9._-]+|reels\/[A-Za-z0-9_-]+\.mp4)$/;

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

export async function onRequestGet(context) {
  const { request } = context;
  const url = new URL(request.url);
  const key = String(url.searchParams.get('key') || '').trim();
  if (!KEY_RE.test(key) || key.includes('..')) return json({ ok: false, error: '文件路径无效' }, 400);
  const download = url.searchParams.get('download') === '1';
  let upstream;
  try {
    upstream = await fetch(PUBLIC_BASE + key, { method: 'GET', cf: { cacheTtl: 86400 } });
  } catch (e) {
    return json({ ok: false, error: '归档文件暂时不可用' }, 502);
  }
  if (!upstream.ok) return json({ ok: false, error: `归档文件不存在（${upstream.status}）` }, upstream.status === 404 ? 404 : 502);
  const name = key.split('/').pop() || 'onerland-ig';
  const headers = new Headers();
  headers.set('Content-Type', upstream.headers.get('Content-Type') || 'application/octet-stream');
  const len = upstream.headers.get('Content-Length');
  if (len) headers.set('Content-Length', len);
  headers.set('Cache-Control', 'private, max-age=0, no-store');
  headers.set('Content-Disposition', `${download ? 'attachment' : 'inline'}; filename="${name.replace(/"/g, '')}"`);
  return new Response(upstream.body, { status: 200, headers });
}