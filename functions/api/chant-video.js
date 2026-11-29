// Cloudflare Pages Function: /api/chant-video
// 公开只读：把 B 站视频链接（含 b23.tv 短链）解析成 BV 号，供应援宝典内嵌官方播放器。
// 仅允许 B 站域名，不代理视频内容。

const BVID_RE = /BV[0-9A-Za-z]{10}/;
const ALLOWED_HOST_RE = /(^|\.)(bilibili\.com|b23\.tv)$/i;

function json(data, status = 200, cache = 'no-store') {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': cache,
    },
  });
}

function extractBvid(raw) {
  const match = String(raw || '').match(BVID_RE);
  return match ? match[0] : '';
}

export async function onRequest(context) {
  const { request } = context;
  if (request.method !== 'GET') return json({ error: 'method not allowed' }, 405);

  const url = new URL(request.url);
  const target = String(url.searchParams.get('url') || '').trim();
  if (!/^https?:\/\//i.test(target)) return json({ error: 'missing url' }, 400);

  let parsed;
  try {
    parsed = new URL(target);
  } catch (e) {
    return json({ error: 'invalid url' }, 400);
  }
  if (!ALLOWED_HOST_RE.test(parsed.hostname)) {
    return json({ error: 'only bilibili links are allowed' }, 400);
  }

  const direct = extractBvid(target);
  if (direct) return json({ ok: true, bvid: direct }, 200, 'public, max-age=86400, s-maxage=604800');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  try {
    const res = await fetch(target, {
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/124 Safari/537.36',
        'Referer': 'https://www.bilibili.com/',
      },
    });
    const bvid = extractBvid(res.url);
    if (bvid) return json({ ok: true, bvid }, 200, 'public, max-age=86400, s-maxage=604800');
    return json({ error: '没有解析到 BV 号' }, 404);
  } catch (e) {
    return json({ error: 'B站视频解析超时或失败' }, 502);
  } finally {
    clearTimeout(timer);
  }
}
