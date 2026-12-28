// Cloudflare Pages Function: /api/ig-file
// 管理员试用的 IG 原图 / 高清版下载代理：
//   1) 校验管理员身份（授权邮箱 Bearer 或管理员密码 X-Admin-Token，与 /api/admin 一致）
//   2) 只允许 ig/ 前缀下的归档文件，禁止路径穿越
//   3) 以同源附件形式返回，供「保存原图 / 保存高清版」触发浏览器下载
const PUBLIC_BASE = 'https://img.onerland.com/';
const KEY_RE = /^ig\/(?:(?:originals|display)\/[A-Za-z0-9_-]+\/[A-Za-z0-9._-]+|reels\/[A-Za-z0-9_-]+\.mp4)$/;

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

function base64UrlDecode(text) {
  const padded = String(text || '').replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(padded + '='.repeat((4 - padded.length % 4) % 4));
  return Uint8Array.from(binary, ch => ch.charCodeAt(0));
}

function getTokenSecret(env) {
  return env.ADMIN_SESSION_SECRET ||
    `${env.ADMIN_PASSWORD || ''}:${env.SUPABASE_SERVICE_ROLE_KEY || ''}:onerland-admin`;
}

async function verifyAdminToken(env, token) {
  const parts = String(token || '').split('.');
  if (parts.length !== 2) return false;
  const [payloadPart, signaturePart] = parts;
  try {
    const key = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(getTokenSecret(env)),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['verify']
    );
    const valid = await crypto.subtle.verify('HMAC', key, base64UrlDecode(signaturePart), new TextEncoder().encode(payloadPart));
    if (!valid) return false;
    const payload = JSON.parse(new TextDecoder().decode(base64UrlDecode(payloadPart)));
    return Boolean(payload && payload.v === 1 && payload.scope === 'admin' && Number(payload.exp) > Math.floor(Date.now() / 1000));
  } catch (e) {
    return false;
  }
}

async function resolveUser(env, authHeader) {
  const token = (authHeader || '').replace(/^Bearer\s+/i, '').trim();
  if (!token) return null;
  const res = await fetch(`${env.SUPABASE_URL}/auth/v1/user`, {
    headers: { 'apikey': env.SUPABASE_SERVICE_ROLE_KEY, 'Authorization': `Bearer ${token}` },
  });
  if (!res.ok) return null;
  const user = await res.json();
  return user && user.email ? user : null;
}

function isAdminEmail(env, email) {
  const list = (env.ADMIN_EMAIL || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
  return list.length > 0 && list.includes((email || '').trim().toLowerCase());
}

async function authorize(env, request) {
  const user = await resolveUser(env, request.headers.get('Authorization'));
  if (user && isAdminEmail(env, user.email)) return true;
  const adminToken = request.headers.get('X-Admin-Token') || '';
  if (adminToken && await verifyAdminToken(env, adminToken)) return true;
  return false;
}

export async function onRequestGet(context) {
  const { request, env } = context;
  if (!(await authorize(env, request))) {
    return json({ ok: false, error: '仅管理员可查看 / 保存（试用中）' }, 403);
  }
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
