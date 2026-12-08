// /sb 是 Supabase REST 的同源反代（前端 anon key 仍由 RLS 约束）。
// 收敛：只放行前端实际使用的 REST/Auth/Storage 前缀，CORS 限定本站，
// 并显式拒绝 /auth/v1/admin/* 等管理端点；不转发 service_role。

const SUPABASE_HOST = 'xtgkepaqikpzvmpkoxsa.supabase.co';
const ALLOWED_PREFIXES = ['/rest/v1/', '/auth/v1/', '/storage/v1/'];
const ALLOWED_EXACT = new Set(['/rest/v1', '/auth/v1', '/storage/v1']);
const BLOCKED_SUBSTR = ['/auth/v1/admin/'];
const ALLOWED_METHODS = new Set(['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']);
const ALLOWED_ORIGINS = new Set([
  'https://onerland.com',
  'https://www.onerland.com',
]);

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
    return new Response(JSON.stringify({ error: 'upstream unavailable' }), {
      status: 502,
      headers: { 'content-type': 'application/json', ...corsHeaders(origin) },
    });
  }

  const newHeaders = new Headers(resp.headers);
  newHeaders.delete('access-control-allow-origin');
  if (origin) newHeaders.set('Access-Control-Allow-Origin', origin);
  newHeaders.set('Vary', 'Origin');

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

  return new Response(resp.body, {
    status: resp.status,
    statusText: resp.statusText,
    headers: newHeaders,
  });
}
