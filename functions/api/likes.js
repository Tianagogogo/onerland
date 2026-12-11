// Cloudflare Pages Function: /api/likes
// 喜欢计数（无需登录）：GET 批量取计数，POST 点赞 / 取消。
// KV 绑定：在 Pages → Settings → Bindings 里加一个 KV namespace，变量名 LIKES。
//   GET  /api/likes?ids=id1,id2,...
//   POST /api/likes  { "id": "xxx", "action": "like" | "unlike" }
// 没有绑定 KV 时返回 degraded:true，前端自动降级为「本机计数」，不会报错或破图。

const KEY_PREFIX = 'like:';
const MAX_IDS = 120;
const RATE_LIMIT = 30;          // 每个 IP 每分钟最多写多少次
const RATE_WINDOW_SEC = 60;

function json(body, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: Object.assign({
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store'
    }, extraHeaders)
  });
}

function kvOf(env) {
  return (env && (env.LIKES || env.LIKES_KV)) || null;
}

function cleanId(raw) {
  const id = String(raw || '').trim();
  return /^[A-Za-z0-9_-]{1,64}$/.test(id) ? id : '';
}

function clientIp(request) {
  const h = request && request.headers;
  if (!h) return '0.0.0.0';
  return String(h.get('CF-Connecting-IP') || h.get('X-Forwarded-For') || '0.0.0.0').split(',')[0].trim();
}

async function rateLimited(kv, ip) {
  const bucket = Math.floor(Date.now() / 1000 / RATE_WINDOW_SEC);
  const key = `rl:${ip}:${bucket}`;
  const current = Number(await kv.get(key)) || 0;
  if (current >= RATE_LIMIT) return true;
  // KV 只做粗粒度限流：写失败时放行，不因为限流组件挂掉而挡住正常用户
  try {
    await kv.put(key, String(current + 1), { expirationTtl: RATE_WINDOW_SEC * 2 });
  } catch (e) { /* 忽略 */ }
  return false;
}

export async function onRequestOptions() {
  return new Response(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type'
    }
  });
}

export async function onRequestGet(context) {
  const url = new URL(context.request.url);
  const raw = String(url.searchParams.get('ids') || '');
  const ids = raw.split(',').map(cleanId).filter(Boolean).slice(0, MAX_IDS);
  const kv = kvOf(context.env);
  if (!kv) return json({ ok: true, degraded: true, counts: {} });
  if (!ids.length) return json({ ok: true, counts: {} });
  const counts = {};
  await Promise.all(ids.map(async (id) => {
    try {
      const value = await kv.get(KEY_PREFIX + id);
      counts[id] = Math.max(0, Number(value) || 0);
    } catch (e) {
      counts[id] = 0;
    }
  }));
  return json({ ok: true, counts });
}

export async function onRequestPost(context) {
  const kv = kvOf(context.env);
  if (!kv) return json({ ok: true, degraded: true });
  let payload = null;
  try { payload = await context.request.json(); } catch (e) { payload = null; }
  const id = cleanId(payload && payload.id);
  const action = String(payload && payload.action || 'like');
  if (!id) return json({ ok: false, error: 'bad_id' }, 400);
  if (action !== 'like' && action !== 'unlike') return json({ ok: false, error: 'bad_action' }, 400);
  if (await rateLimited(kv, clientIp(context.request))) return json({ ok: false, error: 'rate_limited' }, 429);

  const key = KEY_PREFIX + id;
  const current = Math.max(0, Number(await kv.get(key)) || 0);
  const next = action === 'like' ? current + 1 : Math.max(0, current - 1);
  try {
    await kv.put(key, String(next));
  } catch (e) {
    return json({ ok: false, error: 'kv_write_failed' }, 503);
  }
  return json({ ok: true, id, count: next });
}
