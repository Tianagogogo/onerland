// /sb 是 Supabase REST 的同源反代（前端 anon key 仍由 RLS 约束）。
// 收敛：只放行前端实际使用的 REST/Auth/Storage 前缀，CORS 限定本站，
// 并显式拒绝 /auth/v1/admin/* 等管理端点；不转发 service_role。
// 缓存：仅匿名共享请求可读取/写入公开存储对象与公开只读 RPC；
// 携带用户身份（非 anon Authorization、Cookie、X-Admin-Token）的请求全链路绕过共享缓存；
// REST GET 默认不进入共享缓存；上游 402/5xx 仅对已获准缓存的匿名公开请求回退旧缓存。

const SUPABASE_HOST = 'xtgkepaqikpzvmpkoxsa.supabase.co';
const ALLOWED_PREFIXES = ['/rest/v1/', '/auth/v1/', '/storage/v1/'];
const ALLOWED_EXACT = new Set(['/rest/v1', '/auth/v1', '/storage/v1']);
const BLOCKED_SUBSTR = ['/auth/v1/admin/'];
const ALLOWED_METHODS = new Set(['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']);
const ALLOWED_ORIGINS = new Set([
  'https://onerland.com',
  'https://www.onerland.com',
]);

// 只读 RPC 白名单：按数据变化频率分级缓存（公开数据，不含用户私有内容）
const RPC_TTL_MS = Object.freeze({
  oner_content_version: 60 * 1000,              // 版本探测 1 分钟，尽快感知后台更新
  oner_public_shows: 180 * 1000,                // 演出列表 3 分钟
  oner_public_show_detail: 180 * 1000,          // 演出详情 3 分钟
  oner_public_show_images: 180 * 1000,          // 场次图集 3 分钟
  get_public_thanks_list: 300 * 1000,           // 公开致谢墙 5 分钟
  get_approved_contributor_credits: 300 * 1000  // 鸣谢名单 5 分钟
});

const IMAGE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 公开图片 7 天
const CACHE_KEY_VERSION = 'v2';
const CACHE_HEADER_AT = 'x-onerland-cached-at';
const CACHE_HEADER_TTL = 'x-onerland-cache-ttl';

const edgeCache = (typeof caches !== 'undefined' && caches && caches.default) ? caches.default : null;

function isAllowedPath(pathname) {
  if (BLOCKED_SUBSTR.some((s) => pathname.includes(s))) return false;
  if (ALLOWED_EXACT.has(pathname)) return true;
  return ALLOWED_PREFIXES.some((p) => pathname.startsWith(p));
}

function allowedOrigin(request) {
  const origin = request.headers.get('Origin') || '';
  if (ALLOWED_ORIGINS.has(origin)) return origin;
  // 本地预览
  if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return origin;
  return null;
}

function corsHeaders(origin) {
  const h = {
    'Access-Control-Allow-Methods': 'GET,HEAD,POST,PUT,PATCH,DELETE,OPTIONS',
    'Access-Control-Allow-Headers':
      'apikey,authorization,content-type,x-client-info,x-supabase-auth,x-supabase-client-platform,x-supabase-client-version',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
  if (origin) h['Access-Control-Allow-Origin'] = origin;
  return h;
}

// 是否携带用户身份而不是站点匿名 apikey。用户态请求必须全链路绕过共享缓存。
function hasUserIdentity(request) {
  const headers = request.headers;
  const auth = String(headers.get('Authorization') || '').trim();
  const apikey = String(headers.get('apikey') || '').trim();
  if (auth) {
    const token = auth.replace(/^Bearer\s+/i, '').trim();
    if (!apikey || token !== apikey) return true;
  }
  if (headers.has('Cookie') || headers.has('X-Admin-Token')) return true;
  return false;
}

// 判断这次请求能否缓存：公开图片（GET/HEAD）+ 公开只读 RPC（POST）。
// 个人表 REST GET 与其他 REST GET 默认不缓存；如需新增，必须确认为公开数据并逐个核对无身份依赖。
function cachePolicy(targetPath, method) {
  if (targetPath.startsWith('/storage/v1/object/public/') && (method === 'GET' || method === 'HEAD')) {
    return { ttl: IMAGE_TTL_MS, kind: 'image' };
  }
  if (method === 'POST' && targetPath.startsWith('/rest/v1/rpc/')) {
    const name = targetPath.slice('/rest/v1/rpc/'.length).split('?')[0];
    if (Object.prototype.hasOwnProperty.call(RPC_TTL_MS, name)) {
      return { ttl: RPC_TTL_MS[name], kind: 'rpc' };
    }
    return null;
  }
  return null;
}

function cacheKeyFor(request, targetPath, bodyText) {
  const base = new URL(request.url);
  // Cache API 只接受 GET 作为 key，POST RPC 用合成 GET key + body 指纹
  const params = new URLSearchParams(base.search);
  params.set('__v', CACHE_KEY_VERSION);
  if (bodyText) {
    let hash = 0;
    for (let i = 0; i < bodyText.length; i += 1) {
      hash = ((hash << 5) - hash + bodyText.charCodeAt(i)) | 0;
    }
    params.set('__b', String(hash >>> 0));
  }
  return new Request(`${base.origin}${base.pathname}?${params.toString()}`, { method: 'GET' });
}

function withCacheMeta(resp, ttl) {
  const headers = new Headers(resp.headers);
  headers.set(CACHE_HEADER_AT, String(Date.now()));
  headers.set(CACHE_HEADER_TTL, String(ttl));
  headers.set('Cache-Control', 'public, max-age=0, must-revalidate');
  return { resp, headers };
}

function readCachedAt(resp) {
  const at = Number(resp.headers.get(CACHE_HEADER_AT) || 0);
  const ttl = Number(resp.headers.get(CACHE_HEADER_TTL) || 0);
  return { at, ttl, fresh: Boolean(at && ttl && (Date.now() - at) < ttl) };
}

function serve(resp, status, extraHeaders) {
  const headers = new Headers(resp.headers);
  headers.delete('cache-control');
  if (extraHeaders) {
    Object.entries(extraHeaders).forEach(([k, v]) => headers.set(k, v));
  }
  return new Response(resp.body, { status: status || resp.status, statusText: resp.statusText, headers });
}

export async function onRequest(context) {
  const { request } = context;
  const url = new URL(request.url);
  const targetPath = url.pathname.replace(/^\/sb/, '');
  const origin = allowedOrigin(request);

  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders(origin) });
  }

  if (!ALLOWED_METHODS.has(request.method) || !isAllowedPath(targetPath)) {
    return new Response(JSON.stringify({ error: 'not found' }), {
      status: 404,
      headers: { 'content-type': 'application/json', ...corsHeaders(origin) },
    });
  }

  const bodyText = (request.method === 'POST' || request.method === 'PUT' || request.method === 'PATCH')
    ? await request.clone().text().catch(() => '')
    : '';
  const userScoped = hasUserIdentity(request);
  const policy = userScoped ? null : cachePolicy(targetPath, request.method);
  const cacheKey = policy && edgeCache ? cacheKeyFor(request, targetPath, bodyText) : null;
  let stale = null;

  if (cacheKey) {
    try {
      const hit = await edgeCache.match(cacheKey);
      if (hit) {
        const meta = readCachedAt(hit);
        if (meta.fresh) {
          const headers = new Headers(hit.headers);
          if (origin) headers.set('Access-Control-Allow-Origin', origin);
          headers.set('Vary', 'Origin');
          headers.set('X-Onerland-Cache', 'HIT');
          return new Response(hit.body, { status: hit.status, statusText: hit.statusText, headers });
        }
        stale = hit;
      }
    } catch (e) { /* 缓存不可用时直接回源 */ }
  }

  const targetUrl = `https://${SUPABASE_HOST}${targetPath}${url.search}`;

  const headers = new Headers(request.headers);
  headers.set('Host', SUPABASE_HOST);
  headers.delete('cf-connecting-ip');
  headers.delete('cf-ipcountry');
  headers.delete('cf-ray');
  headers.delete('cf-visitor');

  const init = { method: request.method, headers };
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    init.body = request.body;
  }

  let resp;
  try {
    resp = await fetch(targetUrl, init);
  } catch (e) {
    if (stale) return serve(stale, stale.status, { 'X-Onerland-Cache': 'STALE-OFFLINE', 'Access-Control-Allow-Origin': origin || '' });
    return new Response(JSON.stringify({ error: 'upstream unavailable' }), {
      status: 502,
      headers: { 'content-type': 'application/json', ...corsHeaders(origin) },
    });
  }

  // 额度超限 / 上游 5xx：有旧缓存就先顶上，避免整站裂图与空白
  if ((resp.status === 402 || resp.status >= 500) && stale) {
    const headers = new Headers(stale.headers);
    if (origin) headers.set('Access-Control-Allow-Origin', origin);
    headers.set('Vary', 'Origin');
    headers.set('X-Onerland-Cache', 'STALE-ERROR');
    headers.set('X-Onerland-Quota-Alert', resp.status === 402 ? '402' : '5xx');
    return new Response(stale.body, { status: 200, headers });
  }

  const newHeaders = new Headers(resp.headers);
  newHeaders.delete('access-control-allow-origin');
  if (origin) newHeaders.set('Access-Control-Allow-Origin', origin);
  newHeaders.set('Vary', userScoped ? 'Authorization, Origin' : 'Origin');
  if (userScoped) newHeaders.set('Cache-Control', 'private, no-store');

  // P3.2 低成本观测：监控 402 配额超限，仅记录路径与方法（不记录任何用户隐私/Token）
  if (resp.status === 402) {
    newHeaders.set('X-Onerland-Quota-Alert', '402');
    console.warn(JSON.stringify({
      tag: 'ONERLAND_402',
      status: 402,
      method: request.method,
      path: targetPath,
    }));
  }

  // 成功响应写回边缘缓存（后台执行，不阻塞返回）
  if (cacheKey && resp.ok && resp.status === 200) {
    try {
      const payload = resp.clone();
      const stored = withCacheMeta({ headers: newHeaders }, policy.ttl);
      stored.headers.set('Cache-Control', `public, max-age=${Math.floor(policy.ttl / 1000)}`);
      const toStore = new Response(payload.body, { status: 200, headers: stored.headers });
      if (context.waitUntil) context.waitUntil(edgeCache.put(cacheKey, toStore).catch(() => {}));
    } catch (e) { /* 缓存写入失败不影响响应 */ }
  }

  newHeaders.set('X-Onerland-Cache', cacheKey ? 'MISS' : 'BYPASS');
  return new Response(resp.body, {
    status: resp.status,
    statusText: resp.statusText,
    headers: newHeaders,
  });
}
