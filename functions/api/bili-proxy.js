// Cloudflare Pages Function: /api/bili-proxy
// 公开只读代理：解决浏览器直接请求 B 站收藏夹/合集接口的 CORS 限制。
// 仅允许公开收藏夹与合集，不携带任何账号 Cookie。

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

function json(data, status = 200, cache = 'no-store') {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': cache,
      ...CORS_HEADERS,
    },
  });
}

function jsonText(text, status = 200, cache = 'no-store') {
  return new Response(text, {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': cache,
      ...CORS_HEADERS,
    },
  });
}

function digits(value) {
  const text = String(value || '').trim();
  return /^\d+$/.test(text) ? text : '';
}

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

export async function onRequestGet(context) {
  const { request } = context;
  const url = new URL(request.url);
  const fid = digits(url.searchParams.get('fid') || url.searchParams.get('media_id'));
  const mid = digits(url.searchParams.get('mid'));
  const seasonId = digits(url.searchParams.get('season_id') || url.searchParams.get('sid'));
  const pn = Math.max(1, Number(digits(url.searchParams.get('pn')) || 1) || 1);

  let target = '';
  if (fid) {
    target = `https://api.bilibili.com/x/v3/fav/resource/list?media_id=${encodeURIComponent(fid)}&pn=${pn}&ps=20&platform=web`;
  } else if (mid && seasonId) {
    target = `https://api.bilibili.com/x/polymer/web-space/seasons_archives_list?mid=${encodeURIComponent(mid)}&season_id=${encodeURIComponent(seasonId)}&page_num=${pn}&page_size=100`;
  } else {
    return json({ code: -400, message: '需要 fid，或 mid + season_id' }, 400);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(target, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/124 Safari/537.36',
        'Referer': 'https://www.bilibili.com/',
        'Accept': 'application/json, text/plain, */*',
      },
    });
    const text = await res.text();
    if (!res.ok) return json({ code: -502, message: `B站接口 HTTP ${res.status}`, detail: text.slice(0, 300) }, 502);
    return jsonText(text, 200, 'public, max-age=60, s-maxage=120');
  } catch (e) {
    return json({ code: -504, message: 'B站接口请求超时或失败' }, 504);
  } finally {
    clearTimeout(timer);
  }
}
