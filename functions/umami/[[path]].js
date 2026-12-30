// Cloudflare Pages Function: /umami/* 同源反代 Umami Cloud
// 只放行 tracker 脚本与上报接口，避免国内访客直连 cloud.umami.is / gateway.umami.is 被 DNS 污染或超时。
const UMAMI_HOST = 'cloud.umami.is';
const UMAMI_COLLECT_ORIGIN = 'https://gateway.umami.is';
const UMAMI_WEBSITE_ID = '1de23370-08ed-44e9-b4fa-57aa362c9c92';
const MAX_BODY_BYTES = 16384;
const SCRIPT_CACHE_TTL_SECONDS = 3600;

function nocacheResponse(body, status, contentType = 'text/plain; charset=utf-8') {
  return new Response(body, {
    status,
    headers: {
      'Content-Type': contentType,
      'Cache-Control': 'no-store',
    },
  });
}

async function handleScript(context, url) {
  const { request } = context;
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return nocacheResponse('Method Not Allowed', 405);
  }

  const edgeCache = (typeof caches !== 'undefined' && caches && caches.default) ? caches.default : null;
  const cacheKey = new Request(`${url.origin}/umami/script.js`);
  if (edgeCache) {
    try {
      const hit = await edgeCache.match(cacheKey);
      if (hit) return hit;
    } catch (e) { /* 缓存不可用时直接回源 */ }
  }

  let upstream;
  try {
    upstream = await fetch(`https://${UMAMI_HOST}/script.js`, {
      method: 'GET',
      headers: {
        'Accept': '*/*',
        'User-Agent': request.headers.get('User-Agent') || 'Mozilla/5.0',
      },
    });
  } catch (e) {
    return nocacheResponse('Bad Gateway', 502);
  }

  if (!upstream.ok) {
    return nocacheResponse('Bad Gateway', 502);
  }

  const headers = new Headers();
  headers.set('Content-Type', 'application/javascript; charset=utf-8');
  headers.set('Cache-Control', `public, max-age=${SCRIPT_CACHE_TTL_SECONDS}`);
  headers.set('X-Onerland-Proxy', 'umami');
  const response = new Response(request.method === 'HEAD' ? null : upstream.body, {
    status: 200,
    headers,
  });

  if (edgeCache && request.method === 'GET' && context.waitUntil) {
    context.waitUntil(edgeCache.put(cacheKey, response.clone()).catch(() => {}));
  }
  return response;
}

async function handleSend(request, url) {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
  }
  if (request.method !== 'POST') {
    return nocacheResponse('Method Not Allowed', 405);
  }

  let bodyText = '';
  try {
    bodyText = await request.text();
  } catch (e) {
    return nocacheResponse('Bad Request', 400);
  }
  if (bodyText.length > MAX_BODY_BYTES) {
    return nocacheResponse('Payload Too Large', 413);
  }
  try {
    const parsed = JSON.parse(bodyText);
    const website = parsed && parsed.payload && parsed.payload.website;
    if (website !== UMAMI_WEBSITE_ID) {
      return nocacheResponse('Forbidden Website', 403);
    }
  } catch (e) {
    return nocacheResponse('Bad Request', 400);
  }

  const headers = new Headers();
  const contentType = request.headers.get('Content-Type');
  if (contentType) headers.set('Content-Type', contentType);
  headers.set('Accept', request.headers.get('Accept') || '*/*');
  headers.set('User-Agent', request.headers.get('User-Agent') || 'Mozilla/5.0');
  const clientIp = request.headers.get('CF-Connecting-IP');
  if (clientIp) {
    headers.set('X-Forwarded-For', clientIp);
    headers.set('X-Real-IP', clientIp);
  }

  let upstream;
  try {
    upstream = await fetch(`${UMAMI_COLLECT_ORIGIN}/api/send${url.search}`, {
      method: 'POST',
      headers,
      body: bodyText,
    });
  } catch (e) {
    return nocacheResponse('Bad Gateway', 502);
  }

  const responseHeaders = new Headers(upstream.headers);
  responseHeaders.set('Cache-Control', 'no-store');
  responseHeaders.set('X-Onerland-Proxy', 'umami');
  return new Response(upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: responseHeaders,
  });
}

export async function onRequest(context) {
  const { request } = context;
  const url = new URL(request.url);
  const targetPath = url.pathname.replace(/^\/umami/, '') || '/';

  if (targetPath === '/script.js') return handleScript(context, url);
  if (targetPath === '/api/send') return handleSend(request, url);
  return nocacheResponse('Not Found', 404);
}
