// Cloudflare Pages Function: /api/admin
// 统一处理所有写操作（增删改），用 service_role key 绕过 RLS，
// 但在服务端严格校验请求者是否为管理员。
//
// 编辑权限与邮箱登录态解耦：满足任意一种即可——
//   1. 已登录的授权邮箱（ADMIN_EMAIL）
//   2. 已通过 ADMIN_PASSWORD 验证、持有短期管理令牌（X-Admin-Token）
//
// 需要的环境变量（Cloudflare Pages → Settings → Environment variables）：
//   SUPABASE_URL                你的 Supabase 项目 URL
//   SUPABASE_SERVICE_ROLE_KEY   service_role key（绝不能出现在前端）
//   ADMIN_EMAIL                 管理员邮箱，多个用逗号分隔
//   ADMIN_PASSWORD              管理员密码（可选；与 ADMIN_EMAIL 任一即可编辑）
//   ADMIN_SESSION_SECRET        管理令牌签名密钥（可选，建议配置）
//
// 前端调用方式：
//   授权邮箱：Authorization: Bearer <用户 access_token>
//   密码解锁：X-Admin-Token: <verifyPassword 返回的短期令牌>

const ALLOWED_ACTIONS = new Set([
  'createTicket',
  'updateTicket',
  'deleteTicket',
  'reviewProof',
  'createChant',
  'updateChant',
  'deleteChant',
  'createBrand',
  'updateBrand',
  'deleteBrand',
  'createOnerDaily',
  'updateOnerDailyCategory',
  'deleteOnerDaily',
  'deleteOnerDailyBatch',
  'listArchiveCategoryOverrides',
  'setArchiveCategoryOverrides',
  'deleteArchiveCategoryOverrides',
  'relocateTicketMedia',
  'relocateScheduleMedia',
  'uploadTicketMedia',
  'setTicketPosterThumb',
  'visitStats',
  'confirmLiveMedia',
  'dismissLiveMedia',
  'setLiveMediaCover',
]);

const REVIEW_STATUSES = new Set(['pending', 'approved', 'rejected']);
const SHOW_STATUS_VALUES = new Set(['scheduled', 'canceled', 'postponed']);
const ADMIN_TOKEN_TTL_SECONDS = 12 * 60 * 60;

// 演出状态白名单：缺省视为正常举行，非法值一律回落 scheduled，避免写入脏数据
function sanitizeShowStatus(value) {
  const v = String(value == null ? '' : value).trim().toLowerCase();
  if (v === 'cancelled') return 'canceled';
  return SHOW_STATUS_VALUES.has(v) ? v : 'scheduled';
}

function sanitizeTicketPayload(payload) {
  const out = { ...(payload && typeof payload === 'object' ? payload : {}) };
  if (Object.prototype.hasOwnProperty.call(out, 'status')) out.status = sanitizeShowStatus(out.status);
  return out;
}

// 应援词云端伴奏：公开桶只读，写入统一走 service_role。
const CHANT_AUDIO_BUCKET = 'chant-audio';
const CHANT_AUDIO_MAX_BYTES = 25 * 1024 * 1024;
const CHANT_AUDIO_MIME_TYPES = [
  'audio/mpeg',
  'audio/mp4',
  'audio/x-m4a',
  'audio/wav',
  'audio/x-wav',
  'audio/aac',
  'audio/ogg',
  'audio/flac',
];
const CHANT_AUDIO_EXT_MIME = {
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  wav: 'audio/wav',
  aac: 'audio/aac',
  ogg: 'audio/ogg',
  flac: 'audio/flac',
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    },
  });
}

// 📈 站点访问统计：读取 Cloudflare Web Analytics（RUM）汇总，仅管理员可见。
// 需要环境变量：CF_ANALYTICS_TOKEN（只读 Account Analytics 权限）、CF_ACCOUNT_ID。
// 不缓存访客明细，只返回今日与近 7 日的页浏览量 / 访客数。
async function handleVisitStats(env) {
  if (!env.CF_ANALYTICS_TOKEN || !env.CF_ACCOUNT_ID) {
    return json({ ok: true, data: { configured: false, error: 'missing CF_ANALYTICS_TOKEN / CF_ACCOUNT_ID' } });
  }

  const tz = 'Asia/Shanghai';
  const fmt = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(d);
  const now = new Date();
  const today = fmt(now);
  const weekAgo = fmt(new Date(now.getTime() - 6 * 86400000));
  const monthAgo = fmt(new Date(now.getTime() - 29 * 86400000));

  const query = `query($account:String!,$from:String!,$from30:String!,$to:String!){
    viewer { accounts(filter:{accountTag:$account}) {
      daily: rumPageloadEventsAdaptiveGroups(limit:100, filter:{date_geq:$from, date_leq:$to}, orderBy:[date_ASC]) {
        count
        sum { visits }
        dimensions { date }
      }
      monthly: rumPageloadEventsAdaptiveGroups(limit:31, filter:{date_geq:$from30, date_leq:$to}, orderBy:[date_ASC]) {
        count
        sum { visits }
        dimensions { date }
      }
      refs: rumPageloadEventsAdaptiveGroups(limit:10, filter:{date_geq:$from, date_leq:$to}, orderBy:[count_DESC]) {
        count
        dimensions { refererHost }
      }
      countries: rumPageloadEventsAdaptiveGroups(limit:8, filter:{date_geq:$from, date_leq:$to}, orderBy:[count_DESC]) {
        count
        dimensions { countryName }
      }
    } }
  }`;

  let res;
  try {
    res = await fetch('https://api.cloudflare.com/client/v4/graphql', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${env.CF_ANALYTICS_TOKEN}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ query, variables: { account: env.CF_ACCOUNT_ID, from: weekAgo, from30: monthAgo, to: today } }),
    });
  } catch (e) {
    return json({ ok: true, data: { configured: true, error: 'network' } });
  }

  if (!res.ok) {
    const detail = (await res.text()).slice(0, 300);
    return json({ ok: true, data: { configured: true, error: `cloudflare ${res.status}`, detail } });
  }

  const body = await res.json();
  const acct = (((body || {}).data || {}).viewer || {}).accounts?.[0] || {};
  const groups = acct.daily;
  if (!Array.isArray(groups)) {
    const msg = body && body.errors && body.errors[0] && body.errors[0].message;
    return json({ ok: true, data: { configured: true, error: msg || 'no data' } });
  }

  let pv = 0;
  let uv = 0;
  let todayPv = 0;
  let todayUv = 0;
  const daily = [];
  groups.forEach((g) => {
    const p = Number(g.count) || 0;
    const v = Number(g && g.sum && g.sum.visits) || 0;
    pv += p;
    uv += v;
    if (g && g.dimensions && g.dimensions.date === today) {
      todayPv = p;
      todayUv = v;
    }
    daily.push({ date: g && g.dimensions ? g.dimensions.date : '', pv: p, uv: v });
  });

  const monthGroups = acct.monthly;
  const monthly = Array.isArray(monthGroups) ? monthGroups.map((g) => ({
    date: g && g.dimensions ? g.dimensions.date : '',
    pv: Number(g && g.count) || 0,
    uv: Number(g && g.sum && g.sum.visits) || 0,
  })) : [];
  const monthPv = monthly.reduce((sum, d) => sum + d.pv, 0);
  const monthUv = monthly.reduce((sum, d) => sum + d.uv, 0);

  const referrers = (Array.isArray(acct.refs) ? acct.refs : []).map((g) => ({
    host: (g && g.dimensions && g.dimensions.refererHost) || '',
    pv: Number(g && g.count) || 0,
  })).filter((r) => r.pv > 0);

  const countries = (Array.isArray(acct.countries) ? acct.countries : []).map((g) => ({
    name: (g && g.dimensions && g.dimensions.countryName) || '未知',
    pv: Number(g && g.count) || 0,
  })).filter((r) => r.pv > 0);

  return json({ ok: true, data: { configured: true, today, todayPv, todayUv, weekPv: pv, weekUv: uv, monthPv, monthUv, daily, monthly, referrers, countries } });
}

function timingSafeEqual(a, b) {
  const left = String(a || '');
  const right = String(b || '');
  let diff = left.length ^ right.length;
  const len = Math.max(left.length, right.length);
  for (let i = 0; i < len; i++) {
    diff |= (left.charCodeAt(i) || 0) ^ (right.charCodeAt(i) || 0);
  }
  return diff === 0;
}

function base64UrlEncode(bytes) {
  let binary = '';
  bytes.forEach(byte => { binary += String.fromCharCode(byte); });
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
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

async function getHmacKey(env) {
  return crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(getTokenSecret(env)),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
}

async function issueAdminToken(env) {
  const now = Math.floor(Date.now() / 1000);
  const expiresAt = now + ADMIN_TOKEN_TTL_SECONDS;
  const payloadPart = base64UrlEncode(new TextEncoder().encode(JSON.stringify({
    v: 1,
    scope: 'admin',
    iat: now,
    exp: expiresAt,
  })));
  const key = await getHmacKey(env);
  const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payloadPart));
  return {
    token: `${payloadPart}.${base64UrlEncode(new Uint8Array(signature))}`,
    expiresAt,
  };
}

async function verifyAdminToken(env, token) {
  const parts = String(token || '').split('.');
  if (parts.length !== 2) return false;
  const [payloadPart, signaturePart] = parts;

  try {
    const key = await getHmacKey(env);
    const valid = await crypto.subtle.verify(
      'HMAC',
      key,
      base64UrlDecode(signaturePart),
      new TextEncoder().encode(payloadPart)
    );
    if (!valid) return false;

    const payload = JSON.parse(new TextDecoder().decode(base64UrlDecode(payloadPart)));
    return Boolean(
      payload &&
      payload.v === 1 &&
      payload.scope === 'admin' &&
      Number(payload.exp) > Math.floor(Date.now() / 1000)
    );
  } catch (e) {
    return false;
  }
}

// 用用户 token 向 Supabase Auth 换取用户信息，确认身份
async function resolveUser(env, authHeader, signal) {
  const token = (authHeader || '').replace(/^Bearer\s+/i, '').trim();
  if (!token) return null;

  const init = {
    headers: {
      'apikey': env.SUPABASE_SERVICE_ROLE_KEY,
      'Authorization': `Bearer ${token}`,
    },
  };
  if (signal) init.signal = signal;
  const res = await fetch(`${env.SUPABASE_URL}/auth/v1/user`, init);
  if (!res.ok) return null;
  const user = await res.json();
  return user && user.email ? user : null;
}

function isAdminEmail(env, email) {
  const list = (env.ADMIN_EMAIL || '')
    .split(',')
    .map(s => s.trim().toLowerCase())
    .filter(Boolean);
  return list.length > 0 && list.includes((email || '').trim().toLowerCase());
}

// 授权邮箱或管理员密码令牌，任意一种通过即可。
export async function authorizeRequest(env, request, signal) {
  const user = await resolveUser(env, request.headers.get('Authorization'), signal);
  if (user && isAdminEmail(env, user.email)) {
    return { ok: true, via: 'email' };
  }

  const adminToken = request.headers.get('X-Admin-Token') || '';
  if (adminToken && await verifyAdminToken(env, adminToken)) {
    return { ok: true, via: 'password' };
  }

  return { ok: false, status: user ? 403 : 401 };
}

// 管理员密码登录爆破防护（单 isolate 内存窗口；跨实例全局限制建议另配 Cloudflare WAF 速率规则）
const LOGIN_WINDOW_MS = 10 * 60 * 1000;
const LOGIN_MAX_FAILS = 8;
const LOGIN_LOCK_MS = 15 * 60 * 1000;
const loginFails = new Map();

function loginRateGate(ip) {
  const now = Date.now();
  const rec = loginFails.get(ip);
  if (rec && rec.lockedUntil > now) {
    return { ok: false, retryAfter: Math.ceil((rec.lockedUntil - now) / 1000) };
  }
  if (rec && now - rec.firstAt > LOGIN_WINDOW_MS) loginFails.delete(ip);
  return { ok: true };
}

function loginRecordFail(ip) {
  const now = Date.now();
  let rec = loginFails.get(ip);
  if (!rec || now - rec.firstAt > LOGIN_WINDOW_MS) {
    rec = { fails: 0, firstAt: now, lockedUntil: 0 };
    loginFails.set(ip, rec);
  }
  rec.fails += 1;
  if (rec.fails >= LOGIN_MAX_FAILS) rec.lockedUntil = now + LOGIN_LOCK_MS;
  if (loginFails.size > 5000) {
    const oldest = [...loginFails.entries()].sort((a, b) => a[1].firstAt - b[1].firstAt)[0];
    if (oldest) loginFails.delete(oldest[0]);
  }
}

function loginClear(ip) {
  loginFails.delete(ip);
}

async function handleVerifyPassword(env, password, ip) {
  const gate = loginRateGate(ip);
  if (!gate.ok) {
    return json({ error: 'too many attempts, try later', retry_after: gate.retryAfter }, 429);
  }
  if (!env.ADMIN_PASSWORD) {
    return json({ error: 'admin password not configured' }, 503);
  }
  if (!timingSafeEqual(password, env.ADMIN_PASSWORD)) {
    loginRecordFail(ip);
    return json({ error: 'invalid admin password' }, 403);
  }
  loginClear(ip);
  const issued = await issueAdminToken(env);
  return json({ ok: true, token: issued.token, expires_at: issued.expiresAt });
}

const CHANT_CATEGORIES = new Set(['ONER团歌', '岳岳', '木子洋', '灵超']);

function sanitizeChantPayload(payload) {
  const p = payload || {};
  const title = String(p.title || '').trim().slice(0, 60);
  const category = String(p.category || '').trim();
  const content = String(p.content || '').trim().slice(0, 12000);
  if (!title || !content || !CHANT_CATEGORIES.has(category)) {
    return null;
  }
  return {
    title,
    category,
    album: String(p.album || '').trim().slice(0, 80) || null,
    video_url: String(p.video_url || '').trim().slice(0, 400) || null,
    audio_url: String(p.audio_url || '').trim().slice(0, 600) || null,
    content,
  };
}

const BRAND_CATEGORIES = new Set(['ONER', 'ONER全员', '岳岳', '木子洋', '灵超']);

// 📺 ONER 小日常：只允许轻量字段，绝不接收 base64 图片
function sanitizeOnerDailyPayload(payload) {
  const p = payload || {};
  const title = String(p.title || '')
    .replace(/\s*[|｜]\s*https?:\/\/\S+.*$/i, '')
    .replace(/\s*https?:\/\/\S+.*$/i, '')
    .replace(/\s*BV[0-9A-Za-z]{10}.*$/i, '')
    .trim()
    .slice(0, 200);
  const bvid = String(p.bvid || '').match(/BV[0-9A-Za-z]{10}/);
  const episodeDate = String(p.episode_date || '').trim().slice(0, 10);
  if (!title || !bvid) return null;
  if (episodeDate && !/^\d{4}-\d{2}-\d{2}$/.test(episodeDate)) return null;
  return {
    category: String(p.category || 'ONER小日常').trim().slice(0, 40) || 'ONER小日常',
    title,
    bvid: bvid[0],
    page_num: Math.max(1, Number(p.page_num || 1) || 1),
    start_sec: Math.max(0, Number(p.start_sec || 0) || 0),
    episode_date: episodeDate || null,
    episode_note: String(p.episode_note || '').trim().slice(0, 120) || null,
    sort_order: Number(p.sort_order || 0) || 0,
  };
}

function sanitizeBrandPayload(payload) {
  const p = payload || {};
  const brandName = String(p.brand_name || p.brand || '').trim().slice(0, 60);
  const title = String(p.title || '').trim().slice(0, 40);
  const rawArtist = String(p.artist || p.category || '').trim();
  const artist = rawArtist === 'ONER全员' ? 'ONER' : rawArtist;
  const activeRaw = p.is_active;
  const isActive = !(activeRaw === false || activeRaw === 0 || activeRaw === 'false' || activeRaw === '0');
  const announceDate = String(p.announce_date || '').trim().slice(0, 10);
  const periodText = String(p.period_text || p.period || '').trim().slice(0, 60);
  const note = String(p.note || '').trim().slice(0, 300);
  const officialUrl = String(p.official_url || '').trim().slice(0, 400);
  if (!brandName || !title || !BRAND_CATEGORIES.has(artist)) return null;
  if (announceDate && !/^\d{4}-\d{2}-\d{2}$/.test(announceDate)) return null;
  if (officialUrl && !/^https?:\/\//i.test(officialUrl)) return null;
  return {
    brand_name: brandName,
    title,
    artist,
    is_active: isActive,
    announce_date: announceDate || null,
    period_text: periodText || null,
    note: note || null,
    official_url: officialUrl || null,
  };
}

function chantStorageHeaders(env, jsonBody) {
  const headers = {
    'apikey': env.SUPABASE_SERVICE_ROLE_KEY,
    'Authorization': `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
  };
  if (jsonBody) headers['Content-Type'] = 'application/json';
  return headers;
}

async function ensureChantAudioBucket(env) {
  const base = `${env.SUPABASE_URL}/storage/v1/bucket`;
  const bucketOptions = {
    public: true,
    file_size_limit: CHANT_AUDIO_MAX_BYTES,
    allowed_mime_types: CHANT_AUDIO_MIME_TYPES,
  };
  const check = await fetch(`${base}/${CHANT_AUDIO_BUCKET}`, {
    headers: chantStorageHeaders(env, false),
  });
  if (check.ok) {
    const patch = await fetch(`${base}/${CHANT_AUDIO_BUCKET}`, {
      method: 'PUT',
      headers: chantStorageHeaders(env, true),
      body: JSON.stringify(bucketOptions),
    });
    if (!patch.ok) {
      const text = await patch.text().catch(() => '');
      throw new Error(`更新音频桶失败：${text.slice(0, 240)}`);
    }
    return;
  }

  const create = await fetch(base, {
    method: 'POST',
    headers: chantStorageHeaders(env, true),
    body: JSON.stringify({
      id: CHANT_AUDIO_BUCKET,
      name: CHANT_AUDIO_BUCKET,
      ...bucketOptions,
    }),
  });
  if (create.ok || create.status === 409) return;
  const text = await create.text().catch(() => '');
  if (/already exists|duplicate/i.test(text)) return;
  throw new Error(`创建音频桶失败：${text.slice(0, 240)}`);
}


// ================= 🚚 把 tickets 里内嵌的 Base64 图片搬到 Storage =================
// 目的：platform 字段里塞了 Base64 海报，单次列表接口要吐 6MB，月度出站流量很快打满。
// 做法：图片字节不变，只上传到公开桶并用 URL 替换掉 data URL；分小批执行，避免超出 Workers 子请求上限。
const TICKET_MEDIA_BUCKET = 'ticket-media';
const TICKET_MEDIA_FIELDS = [
  'posterUrl', 'seatUrl', 'original_poster_url',
  'poster_url', 'poster', 'cover', 'cover_url', 'image'
];
const TICKET_MEDIA_EXT = {
  'image/jpeg': 'jpg', 'image/jpg': 'jpg', 'image/png': 'png',
  'image/webp': 'webp', 'image/gif': 'gif', 'image/avif': 'avif'
};
const TICKET_MEDIA_MIN_CHARS = 2000;

async function ensureTicketMediaBucket(env) {
  const base = `${env.SUPABASE_URL}/storage/v1/bucket`;
  const options = { public: true, file_size_limit: 10 * 1024 * 1024 };
  const check = await fetch(`${base}/${TICKET_MEDIA_BUCKET}`, { headers: chantStorageHeaders(env, false) });
  if (check.ok) return;
  const create = await fetch(base, {
    method: 'POST',
    headers: chantStorageHeaders(env, true),
    body: JSON.stringify({ id: TICKET_MEDIA_BUCKET, name: TICKET_MEDIA_BUCKET, ...options }),
  });
  if (create.ok || create.status === 409) return;
  const text = await create.text().catch(() => '');
  if (/already exists|duplicate/i.test(text)) return;
  throw new Error(`创建图片桶失败：${text.slice(0, 240)}`);
}

function parseMediaDataUrl(value) {
  const text = String(value || '');
  const match = text.match(/^data:(image\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+)$/i);
  if (!match) return null;
  const mime = match[1].toLowerCase();
  if (!TICKET_MEDIA_EXT[mime]) return null;
  try {
    const binary = atob(match[2].replace(/\s+/g, ''));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return { mime, bytes };
  } catch (e) {
    return null;
  }
}



// 把缩略图地址写回 platform.posterThumb（只动这一个键，其余字段原样保留）
async function handleSetTicketPosterThumb(env, payload, id) {
  const rowId = String((payload && payload.id) || id || '').trim();
  const thumbUrl = String((payload && payload.thumbUrl) || '').trim();
  if (!rowId) return json({ error: 'missing id' }, 400);
  if (!/^https?:\/\//i.test(thumbUrl)) return json({ error: 'thumbUrl 必须是 http 链接' }, 400);

  const rowRes = await fetch(
    `${env.SUPABASE_URL}/rest/v1/tickets?select=id,platform&id=eq.${encodeURIComponent(rowId)}&limit=1`,
    { headers: chantStorageHeaders(env, false) }
  );
  if (!rowRes.ok) {
    const text = await rowRes.text().catch(() => '');
    return json({ error: `读取场次失败：${text.slice(0, 200)}` }, rowRes.status);
  }
  const rows = await rowRes.json();
  const row = Array.isArray(rows) ? rows[0] : null;
  if (!row) return json({ error: 'not found' }, 404);

  const raw = String(row.platform || '');
  let prefix = '';
  if (raw.startsWith('ARCHIVE:')) prefix = 'ARCHIVE:';
  else if (raw.startsWith('META:')) prefix = 'META:';
  const bodyText = prefix ? raw.slice(prefix.length) : raw;
  let meta = null;
  try { meta = bodyText.trim().startsWith('{') ? JSON.parse(bodyText) : null; } catch (e) { meta = null; }
  if (!meta || typeof meta !== 'object' || Array.isArray(meta)) {
    return json({ error: '该场次 platform 不是可合并的 JSON' }, 422);
  }
  meta.posterThumb = thumbUrl;

  const patchRes = await fetch(
    `${env.SUPABASE_URL}/rest/v1/tickets?id=eq.${encodeURIComponent(rowId)}`,
    {
      method: 'PATCH',
      headers: { ...chantStorageHeaders(env, true), 'Prefer': 'return=minimal' },
      body: JSON.stringify({ platform: `${prefix}${JSON.stringify(meta)}` }),
    }
  );
  if (!patchRes.ok) {
    const text = await patchRes.text().catch(() => '');
    return json({ error: `写回失败：${text.slice(0, 200)}` }, patchRes.status);
  }
  return json({ ok: true, data: { id: rowId, thumbUrl } });
}

// 保存时把内嵌 Base64 图片直接落进云存储，返回值换成公开链接
async function handleUploadTicketMedia(env, payload) {
  const parsed = parseMediaDataUrl(payload && payload.dataUrl);
  if (!parsed) return json({ error: '仅支持图片的 base64 data URL' }, 400);
  if (parsed.bytes.length > 8 * 1024 * 1024) return json({ error: '图片不能超过 8MB' }, 413);
  try {
    await ensureTicketMediaBucket(env);
  } catch (e) {
    return json({ error: e.message || '图片桶初始化失败' }, 500);
  }
  const ext = TICKET_MEDIA_EXT[parsed.mime];
  const tag = String((payload && payload.name) || 'image').replace(/[^\w-]/g, '').slice(0, 20) || 'image';
  const objectPath = `uploads/${Date.now()}_${Math.random().toString(36).slice(2, 8)}_${tag}.${ext}`;
  const upload = await fetch(
    `${env.SUPABASE_URL}/storage/v1/object/${TICKET_MEDIA_BUCKET}/${objectPath}`,
    {
      method: 'POST',
      headers: {
        ...chantStorageHeaders(env, false),
        'Content-Type': parsed.mime,
        'x-upsert': 'true',
        'cache-control': 'public, max-age=31536000, immutable',
      },
      body: parsed.bytes,
    }
  );
  if (!upload.ok) {
    const text = await upload.text().catch(() => '');
    return json({ error: `图片上传失败：${text.slice(0, 200)}` }, upload.status);
  }
  return json({
    ok: true,
    data: {
      url: `${env.SUPABASE_URL}/storage/v1/object/public/${TICKET_MEDIA_BUCKET}/${objectPath}`,
      path: objectPath,
      bytes: parsed.bytes.length,
    },
  });
}

// 时间表 / 现场图同样是 base64 大户：逐张搬进云存储，换成公开链接，点开才会秒出
async function handleRelocateScheduleMedia(env, payload) {
  try {
    await ensureTicketMediaBucket(env);
  } catch (e) {
    return json({ error: e.message || '图片桶初始化失败' }, 500);
  }

  const cursor = Math.max(0, Number(payload && payload.cursor) || 0);
  const rowLimit = Math.min(20, Math.max(2, Number(payload && payload.rows) || 6));
  const uploadBudget = Math.min(12, Math.max(1, Number(payload && payload.batch) || 6));

  const rowsRes = await fetch(
    `${env.SUPABASE_URL}/rest/v1/tickets?select=id,platform&id=gt.${cursor}&order=id.asc&limit=${rowLimit}`,
    { headers: chantStorageHeaders(env, false) }
  );
  if (!rowsRes.ok) {
    const text = await rowsRes.text().catch(() => '');
    return json({ error: `读取场次失败：${text.slice(0, 200)}` }, rowsRes.status);
  }
  const rowsJson = await rowsRes.json();
  const list = Array.isArray(rowsJson) ? rowsJson : [];

  let scanned = 0;
  let moved = 0;
  let uploadedBytes = 0;
  let budgetLeft = uploadBudget;
  let hitBudgetMidRow = false;
  let lastDoneCursor = cursor;
  let cursorForNext = cursor;
  const failures = [];

  for (const row of list) {
    if (budgetLeft <= 0) break;
    scanned += 1;
    cursorForNext = Number(row.id) || cursorForNext;

    let prefix = '';
    const rawPlatform = String(row.platform || '');
    if (rawPlatform.startsWith('ARCHIVE:')) prefix = 'ARCHIVE:';
    else if (rawPlatform.startsWith('META:')) prefix = 'META:';
    const bodyText = prefix ? rawPlatform.slice(prefix.length) : rawPlatform;
    let meta = null;
    if (bodyText.trim().startsWith('{')) {
      try { meta = JSON.parse(bodyText); } catch (e) { meta = null; }
    }
    if (!meta || typeof meta !== 'object' || Array.isArray(meta)) {
      lastDoneCursor = Number(row.id) || lastDoneCursor;
      continue;
    }

    let changed = false;
    for (const field of ['scheduleImgs', 'viewImgs', 'merchBoothImgs', 'transportImgs', 'entryImgs']) {
      const arr = meta[field];
      if (!Array.isArray(arr) || !arr.length) continue;
      for (let i = 0; i < arr.length; i++) {
        const value = arr[i];
        if (typeof value !== 'string' || value.length < TICKET_MEDIA_MIN_CHARS) continue;
        if (/^https?:\/\//i.test(value)) continue;
        if (budgetLeft <= 0) { hitBudgetMidRow = true; break; }
        const parsed = parseMediaDataUrl(value);
        if (!parsed) continue;
        const ext = TICKET_MEDIA_EXT[parsed.mime];
        const objectPath = `tickets/${row.id}/${field}-${i}.${ext}`;
        const upload = await fetch(
          `${env.SUPABASE_URL}/storage/v1/object/${TICKET_MEDIA_BUCKET}/${objectPath}`,
          {
            method: 'POST',
            headers: {
              ...chantStorageHeaders(env, false),
              'Content-Type': parsed.mime,
              'x-upsert': 'true',
              'cache-control': 'public, max-age=31536000, immutable',
            },
            body: parsed.bytes,
          }
        );
        if (!upload.ok) {
          const text = await upload.text().catch(() => '');
          failures.push(`${row.id}/${field}[${i}]: ${text.slice(0, 100)}`);
          continue;
        }
        budgetLeft -= 1;
        moved += 1;
        uploadedBytes += parsed.bytes.length;
        arr[i] = `${env.SUPABASE_URL}/storage/v1/object/public/${TICKET_MEDIA_BUCKET}/${objectPath}`;
        changed = true;
      }
      if (hitBudgetMidRow) break;
    }

    if (changed) {
      const patchRes = await fetch(
        `${env.SUPABASE_URL}/rest/v1/tickets?id=eq.${encodeURIComponent(row.id)}`,
        {
          method: 'PATCH',
          headers: { ...chantStorageHeaders(env, true), 'Prefer': 'return=minimal' },
          body: JSON.stringify({ platform: `${prefix}${JSON.stringify(meta)}` }),
        }
      );
      if (!patchRes.ok) {
        const text = await patchRes.text().catch(() => '');
        failures.push(`写回 ${row.id} 失败: ${text.slice(0, 100)}`);
      }
    }

    if (hitBudgetMidRow) break;
    lastDoneCursor = Number(row.id) || lastDoneCursor;
  }

  return json({
    ok: true,
    data: {
      scanned,
      moved,
      uploadedKb: Math.round(uploadedBytes / 1024),
      nextCursor: lastDoneCursor || cursorForNext || cursor,
      remaining: hitBudgetMidRow || list.length >= rowLimit,
      failures: failures.slice(0, 5),
    },
  });
}

async function handleRelocateTicketMedia(env, payload) {
  try {
    await ensureTicketMediaBucket(env);
  } catch (e) {
    return json({ error: e.message || '图片桶初始化失败' }, 500);
  }

  const cursor = Math.max(0, Number(payload && payload.cursor) || 0);
  const rowLimit = Math.min(30, Math.max(3, Number(payload && payload.rows) || 12));
  const uploadBudget = Math.min(8, Math.max(1, Number(payload && payload.batch) || 5));

  const rowsRes = await fetch(
    `${env.SUPABASE_URL}/rest/v1/tickets?select=id,platform,original_poster_url&id=gt.${cursor}&order=id.asc&limit=${rowLimit}`,
    { headers: chantStorageHeaders(env, false) }
  );
  if (!rowsRes.ok) {
    const text = await rowsRes.text().catch(() => '');
    return json({ error: `读取场次失败：${text.slice(0, 200)}` }, rowsRes.status);
  }
  const rows = await rowsRes.json();
  const list = Array.isArray(rows) ? rows : [];

  let scanned = 0;
  let moved = 0;
  let uploadedBytes = 0;
  let nextCursor = cursor;
  let budgetLeft = uploadBudget;
  const failures = [];

  let lastDoneCursor = cursor;
  let hitBudgetMidRow = false;

  for (const row of list) {
    if (budgetLeft <= 0) break;
    scanned += 1;

    let prefix = '';
    let meta = null;
    const rawPlatform = String(row.platform || '');
    if (rawPlatform.startsWith('ARCHIVE:')) prefix = 'ARCHIVE:';
    else if (rawPlatform.startsWith('META:')) prefix = 'META:';
    const bodyText = prefix ? rawPlatform.slice(prefix.length) : rawPlatform;
    if (bodyText.trim().startsWith('{')) {
      try { meta = JSON.parse(bodyText); } catch (e) { meta = null; }
    }

    const patch = {};
    let changed = false;

    if (meta && typeof meta === 'object' && !Array.isArray(meta)) {
      for (const field of TICKET_MEDIA_FIELDS) {
        const value = meta[field];
        if (typeof value !== 'string' || value.length < TICKET_MEDIA_MIN_CHARS) continue;
        if (budgetLeft <= 0) { hitBudgetMidRow = true; break; }
        const parsed = parseMediaDataUrl(value);
        if (!parsed) continue;
        const ext = TICKET_MEDIA_EXT[parsed.mime];
        const objectPath = `tickets/${row.id}/${field}.${ext}`;
        const upload = await fetch(
          `${env.SUPABASE_URL}/storage/v1/object/${TICKET_MEDIA_BUCKET}/${objectPath}`,
          {
            method: 'POST',
            headers: {
              ...chantStorageHeaders(env, false),
              'Content-Type': parsed.mime,
              'x-upsert': 'true',
              'cache-control': 'public, max-age=31536000, immutable',
            },
            body: parsed.bytes,
          }
        );
        if (!upload.ok) {
          const text = await upload.text().catch(() => '');
          failures.push(`${row.id}/${field}: ${text.slice(0, 120)}`);
          continue;
        }
        budgetLeft -= 1;
        moved += 1;
        uploadedBytes += parsed.bytes.length;
        meta[field] = `${env.SUPABASE_URL}/storage/v1/object/public/${TICKET_MEDIA_BUCKET}/${objectPath}`;
        changed = true;
      }
      if (changed) patch.platform = `${prefix}${JSON.stringify(meta)}`;
    }

    const legacyPoster = row.original_poster_url;
    if (typeof legacyPoster === 'string' && budgetLeft > 0 && parseMediaDataUrl(legacyPoster)) {
      const parsed = parseMediaDataUrl(legacyPoster);
      const ext = TICKET_MEDIA_EXT[parsed.mime];
      const objectPath = `tickets/${row.id}/original_poster_url.${ext}`;
      const upload = await fetch(
        `${env.SUPABASE_URL}/storage/v1/object/${TICKET_MEDIA_BUCKET}/${objectPath}`,
        {
          method: 'POST',
          headers: {
            ...chantStorageHeaders(env, false),
            'Content-Type': parsed.mime,
            'x-upsert': 'true',
            'cache-control': 'public, max-age=31536000, immutable',
          },
          body: parsed.bytes,
        }
      );
      if (upload.ok) {
        budgetLeft -= 1;
        moved += 1;
        uploadedBytes += parsed.bytes.length;
        patch.original_poster_url = `${env.SUPABASE_URL}/storage/v1/object/public/${TICKET_MEDIA_BUCKET}/${objectPath}`;
      }
    }

    if (Object.keys(patch).length) {
      const patchRes = await fetch(
        `${env.SUPABASE_URL}/rest/v1/tickets?id=eq.${encodeURIComponent(row.id)}`,
        {
          method: 'PATCH',
          headers: { ...chantStorageHeaders(env, true), 'Prefer': 'return=minimal' },
          body: JSON.stringify(patch),
        }
      );
      if (!patchRes.ok) {
        const text = await patchRes.text().catch(() => '');
        failures.push(`写回 ${row.id} 失败: ${text.slice(0, 120)}`);
      }
    }

    if (hitBudgetMidRow) break;
    lastDoneCursor = Number(row.id) || lastDoneCursor;
  }

  nextCursor = lastDoneCursor;

  return json({
    ok: true,
    data: {
      scanned,
      moved,
      uploadedKb: Math.round(uploadedBytes / 1024),
      nextCursor,
      remaining: hitBudgetMidRow || list.length >= rowLimit,
      failures: failures.slice(0, 5),
    },
  });
}

function chantAudioFileMeta(file) {
  const name = String(file && file.name || '');
  const match = name.match(/\.([a-z0-9]+)$/i);
  const ext = String(match && match[1] || '').toLowerCase();
  const mime = CHANT_AUDIO_EXT_MIME[ext] ||
    (CHANT_AUDIO_MIME_TYPES.includes(String(file && file.type || '').toLowerCase())
      ? String(file.type).toLowerCase()
      : '');
  return { ext, mime };
}

function chantAudioSafeName(fileName) {
  const base = String(fileName || 'chant-audio')
    .replace(/\.[a-z0-9]+$/i, '')
    .normalize('NFKC')
    .replace(/[^\w\u4e00-\u9fa5-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  return base || 'chant-audio';
}

async function handleChantAudioUpload(env, request) {
  let form;
  try {
    form = await request.formData();
  } catch (e) {
    return json({ error: 'invalid audio form' }, 400);
  }
  const file = form.get('file');
  if (!file || typeof file === 'string' || !file.size) {
    return json({ error: '请选择音频文件' }, 400);
  }
  if (file.size > CHANT_AUDIO_MAX_BYTES) {
    return json({ error: '音频文件不能超过 25MB' }, 413);
  }
  const meta = chantAudioFileMeta(file);
  if (!meta.ext || !meta.mime) {
    return json({ error: '仅支持 MP3 / M4A / WAV / AAC / OGG / FLAC 音频' }, 415);
  }

  try {
    await ensureChantAudioBucket(env);
  } catch (e) {
    return json({ error: e.message || '音频桶初始化失败' }, 500);
  }

  const safeName = chantAudioSafeName(file.name);
  const objectPath = `chants/${Date.now()}_${safeName}.${meta.ext}`;
  const upload = await fetch(
    `${env.SUPABASE_URL}/storage/v1/object/${CHANT_AUDIO_BUCKET}/${objectPath}`,
    {
      method: 'POST',
      headers: {
        ...chantStorageHeaders(env, false),
        'Content-Type': meta.mime,
        'x-upsert': 'false',
        'cache-control': 'public, max-age=31536000, immutable',
      },
      body: await file.arrayBuffer(),
    }
  );
  if (!upload.ok) {
    const text = await upload.text().catch(() => '');
    return json({ error: `音频上传失败：${text.slice(0, 300)}` }, upload.status);
  }
  return json({
    ok: true,
    url: `${env.SUPABASE_URL}/storage/v1/object/public/${CHANT_AUDIO_BUCKET}/${objectPath}`,
    path: objectPath,
    bucket: CHANT_AUDIO_BUCKET,
  });
}


// ===== 封面墙「实时动态条」：管理员确认/忽略待入库动态 =====
// 数据存 Supabase Storage 公开桶 media-live/feed.json；写入用 service_role，前端只读公开对象。
const LIVE_MEDIA_BUCKET = 'media-live';
const LIVE_REQUIRED_FIELDS = [
  ['id', '帖子 ID'],
  ['platform', '平台'],
  ['date', '日期'],
  ['desc', '文案'],
  ['url', '原帖链接'],
  ['cover', '封面'],
];

function liveNoticeIsLive(item) {
  if (!item || typeof item !== 'object') return false;
  if (String(item.kind || '').trim().toLowerCase() === 'live') return true;
  return /live\.douyin\.com/i.test(String(item.url || ''));
}

function canonicalLivePostId(item) {
  const raw = String((item && (item.id || item.post_id)) || '').trim();
  if (!raw) return '';
  return raw.replace(/^live-(?:xiaohongshu|xhs|weibo|douyin|tiktok|instagram)-/i, '');
}

function canonicalLivePostUrl(value) {
  let s = String(value || '').trim();
  if (!s) return '';
  s = s.replace(/[?#].*$/, '').replace(/\/+$/, '').toLowerCase();
  let m = s.match(/xiaohongshu\.com\/(?:explore|discovery\/item)\/([a-z0-9]+)/);
  if (m) return `xhs:${m[1]}`;
  m = s.match(/weibo\.(?:com|cn)\/(?:\d+|u\/\d+)\/([a-z0-9]+)/);
  if (m) return `weibo:${m[1]}`;
  m = s.match(/douyin\.com\/video\/(\d+)/);
  if (m) return `douyin:${m[1]}`;
  m = s.match(/(?:tiktok\.com\/.*\/video\/|instagram\.com\/(?:p|reel)\/)([^/?#]+)/);
  if (m) return `social:${m[1]}`;
  return s;
}

function livePostKeys(item) {
  const keys = [];
  const cid = canonicalLivePostId(item);
  if (cid) keys.push(`id:${cid.toLowerCase()}`);
  const urlKey = canonicalLivePostUrl(item && item.url);
  if (urlKey) keys.push(`url:${urlKey}`);
  return keys;
}

function liveMissingFields(item) {
  return LIVE_REQUIRED_FIELDS.filter(([key]) => !String(item && item[key] != null ? item[key] : '').trim());
}

function liveArchiveRecord(item) {
  const cid = canonicalLivePostId(item);
  const members = Array.isArray(item && item.members)
    ? item.members.map(x => String(x || '').trim()).filter(Boolean)
    : [];
  const member = String((item && item.member) || '').trim();
  return {
    id: cid,
    platform: String((item && item.platform) || '').trim().toLowerCase(),
    member,
    members: members.length ? members : (member ? [member] : []),
    date: String((item && item.date) || '').slice(0, 10),
    desc: String((item && item.desc) || '').trim(),
    source: String((item && item.source) || '').trim(),
    url: String((item && item.url) || '').trim(),
    cover: String((item && item.cover) || '').trim(),
    tags: Array.isArray(item && item.tags) ? item.tags.map(x => String(x || '').trim()).filter(Boolean) : [],
    from_live_id: String((item && item.id) || '').trim(),
    archived_at: new Date().toISOString(),
  };
}

function mergeArchiveRecord(archive, item, skipIfExists) {
  const list = Array.isArray(archive) ? archive : [];
  const rec = liveArchiveRecord(item);
  if (!rec.id || !rec.url) return list;
  const keys = new Set(livePostKeys(rec));
  const existing = list.find(x => {
    if (!x || typeof x !== 'object') return false;
    return livePostKeys(x).some(k => keys.has(k));
  });
  if (existing) {
    // 已有档案记录只补空字段，不重复追加；保留第一次归档时间。
    if (!existing.cover && rec.cover) existing.cover = rec.cover;
    if (!existing.desc && rec.desc) existing.desc = rec.desc;
    if (!existing.source && rec.source) existing.source = rec.source;
    return list;
  }
  if (skipIfExists) return list;
  list.unshift(rec);
  return list;
}

async function readLiveMediaFeed(env) {
  const bucket = LIVE_MEDIA_BUCKET;
  const objectUrl = `${env.SUPABASE_URL}/storage/v1/object/${bucket}/feed.json`;
  const headers = {
    'apikey': env.SUPABASE_SERVICE_ROLE_KEY,
    'Authorization': `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
  };
  const readRes = await fetch(`${objectUrl}?t=${Date.now()}`, { headers });
  if (!readRes.ok) {
    return { error: json({ error: `feed read failed ${readRes.status}`, detail: (await readRes.text()).slice(0, 300) }, 500) };
  }
  let feed;
  try {
    feed = await readRes.json();
  } catch (e) {
    return { error: json({ error: 'invalid feed json' }, 500) };
  }
  feed.version = feed.version || 1;
  feed.pending = Array.isArray(feed.pending) ? feed.pending : [];
  feed.confirmed = Array.isArray(feed.confirmed) ? feed.confirmed : [];
  feed.dismissed = Array.isArray(feed.dismissed) ? feed.dismissed.map(String) : [];
  feed.archive = Array.isArray(feed.archive) ? feed.archive : [];
  // 直播开播提醒只留在实时动态条 pending；confirmed/archive 是封面墙档案，不接收直播提醒。
  feed.pending = feed.pending.filter(x => x && typeof x === 'object');
  feed.confirmed = feed.confirmed.filter(x => x && !liveNoticeIsLive(x));
  feed.archive = feed.archive.filter(x => x && !liveNoticeIsLive(x));
  return { feed, objectUrl, headers };
}

async function writeLiveMediaFeed(env, objectUrl, headers, feed) {
  feed.updated_at = new Date().toISOString();
  const body = JSON.stringify(feed);
  const writeRes = await fetch(objectUrl, {
    method: 'POST',
    headers: {
      ...headers,
      'Content-Type': 'application/json',
      'x-upsert': 'true',
      'Cache-Control': 'public, max-age=60',
    },
    body,
  });
  if (!writeRes.ok) {
    return json({ error: `feed write failed ${writeRes.status}`, detail: (await writeRes.text()).slice(0, 300) }, 500);
  }
  return null;
}

async function handleLiveMediaAction(env, action, payload = {}, id) {
  const itemId = String(id || payload.id || '').trim();
  if (!itemId) return json({ error: 'missing id' }, 400);
  const loaded = await readLiveMediaFeed(env);
  if (loaded.error) return loaded.error;
  const { feed, objectUrl, headers } = loaded;
  const idx = feed.pending.findIndex(x => x && String(x.id) === itemId);
  if (idx < 0) {
    // 幂等：可能已被其他标签页确认过
    const already = action === 'confirmLiveMedia'
      ? feed.confirmed.some(x => x && String(x.id) === itemId)
      : feed.dismissed.includes(itemId);
    if (already) return json({ ok: true, data: { feed, id: itemId, unchanged: true } });
    return json({ error: 'item not found in pending' }, 404);
  }
  const item = feed.pending[idx];
  if (action === 'confirmLiveMedia') {
    if (liveNoticeIsLive(item)) {
      return json({ error: '直播开播提醒不入封面墙，请忽略这条', code: 'live_not_archiveable' }, 422);
    }
    const missing = liveMissingFields(item);
    if (missing.length) {
      const labels = missing.map(([, label]) => label).join('、');
      return json({
        error: `缺少${labels}，不能入库`,
        message: `请先补全：${labels}`,
        code: 'missing_fields',
        fields: missing.map(([key]) => key),
      }, 422);
    }
    feed.pending.splice(idx, 1);
    const confirmedItem = {
      ...item,
      id: String(item.id || itemId),
      cover: String(item.cover || '').trim(),
      confirmed_at: new Date().toISOString(),
    };
    feed.confirmed = feed.confirmed.filter(x => x && String(x.id) !== confirmedItem.id);
    feed.confirmed.unshift(confirmedItem);
    feed.dismissed = feed.dismissed.filter(x => x !== confirmedItem.id);
    // 入库终点：写入云端封面墙档案；按原帖 ID / URL 去重。
    // 前端已加载静态档案，若原帖 ID 已存在会传 existing_archive=true，避免重复云端档案条目。
    feed.archive = mergeArchiveRecord(feed.archive, confirmedItem, payload && payload.existing_archive === true);
  } else {
    feed.pending.splice(idx, 1);
    if (!feed.dismissed.includes(itemId)) feed.dismissed.push(itemId);
    // 只保留最近 200 条已忽略记录
    if (feed.dismissed.length > 200) feed.dismissed = feed.dismissed.slice(-200);
  }
  const writeError = await writeLiveMediaFeed(env, objectUrl, headers, feed);
  if (writeError) return writeError;
  return json({ ok: true, data: { feed, id: itemId } });
}

// 管理员手动补/换动态封面：支持图片直链，或前端压缩后的 data URL 上传到 media-live/covers。
async function handleSetLiveMediaCover(env, payload = {}, id) {
  const itemId = String(id || payload.id || '').trim();
  if (!itemId) return json({ error: 'missing id' }, 400);
  const loaded = await readLiveMediaFeed(env);
  if (loaded.error) return loaded.error;
  const { feed, objectUrl, headers } = loaded;
  const findItem = () => {
    let it = feed.pending.find(x => x && String(x.id) === itemId);
    if (it) return it;
    it = feed.confirmed.find(x => x && String(x.id) === itemId);
    if (it) return it;
    return feed.archive.find(x => x && (String(x.id) === itemId || String(x.from_live_id || '') === itemId)) || null;
  };
  const item = findItem();
  if (!item) return json({ error: 'item not found' }, 404);
  if (liveNoticeIsLive(item)) {
    return json({ error: '直播开播提醒不需要封面，点卡片可直达直播间', code: 'live_not_archiveable' }, 422);
  }
  let coverUrl = String(payload.cover || '').trim();
  if (payload.dataUrl) {
    const parsed = parseMediaDataUrl(payload.dataUrl);
    if (!parsed) return json({ error: '图片格式不支持或 base64 无效（仅支持 JPG / PNG / WebP / GIF / AVIF）' }, 415);
    const maxBytes = 6 * 1024 * 1024;
    if (parsed.bytes.length > maxBytes) return json({ error: '封面图片不能超过 6MB' }, 413);
    const ext = TICKET_MEDIA_EXT[parsed.mime] || 'jpg';
    const safeId = (canonicalLivePostId(item) || itemId).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80) || 'cover';
    const objectPath = `covers/manual_${safeId}_${Date.now()}.${ext}`;
    const uploadRes = await fetch(
      `${env.SUPABASE_URL}/storage/v1/object/${LIVE_MEDIA_BUCKET}/${objectPath}`,
      {
        method: 'POST',
        headers: {
          'apikey': env.SUPABASE_SERVICE_ROLE_KEY,
          'Authorization': `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
          'Content-Type': parsed.mime,
          'x-upsert': 'false',
          'cache-control': 'public, max-age=31536000, immutable',
        },
        body: parsed.bytes,
      }
    );
    if (!uploadRes.ok) {
      const text = await uploadRes.text().catch(() => '');
      return json({ error: `封面上传失败：${text.slice(0, 200)}` }, uploadRes.status || 500);
    }
    coverUrl = `${env.SUPABASE_URL}/storage/v1/object/public/${LIVE_MEDIA_BUCKET}/${objectPath}`;
  }
  if (!/^https?:\/\//i.test(coverUrl)) {
    return json({ error: '请填写 http(s) 封面图片直链，或上传图片' }, 422);
  }
  item.cover = coverUrl;
  item.updated_at = new Date().toISOString();
  // 若该动态已在档案 / 已确认列表，同步更新档案封面的空值。
  const keys = new Set(livePostKeys(item));
  feed.confirmed.forEach(x => {
    if (x && livePostKeys(x).some(k => keys.has(k)) && !x.cover) x.cover = coverUrl;
  });
  feed.archive.forEach(x => {
    if (!x) return;
    const same = livePostKeys(x).some(k => keys.has(k))
      || (item.from_live_id && String(x.from_live_id || '') === String(item.from_live_id));
    if (same) x.cover = coverUrl;
  });
  const writeError = await writeLiveMediaFeed(env, objectUrl, headers, feed);
  if (writeError) return writeError;
  return json({ ok: true, data: { feed, id: itemId, cover: coverUrl } });
}

export async function onRequest(context) {
  const { request, env } = context;

  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    return json({ error: 'server not configured' }, 500);
  }

  const requestUrl = new URL(request.url);
  const queryAction = requestUrl.searchParams.get('action') || '';
  const contentType = String(request.headers.get('content-type') || '').toLowerCase();
  const isMultipart = contentType.includes('multipart/form-data');

  let body = null;
  if (request.method === 'POST' && !isMultipart) {
    try {
      body = await request.json();
    } catch (e) {
      return json({ error: 'invalid json' }, 400);
    }
    // 密码验证本身不需要任何既有登录态。
    if (body && body.action === 'verifyPassword') {
      return handleVerifyPassword(env, String(body.password || ''), request.headers.get('CF-Connecting-IP') || 'unknown');
    }
  }

  const auth = await authorizeRequest(env, request);
  if (!auth.ok) {
    return json(
      { error: auth.status === 401 ? 'unauthorized' : 'forbidden: not an admin' },
      auth.status
    );
  }

  // 音频文件走 multipart，不能先按 JSON 解析。
  if (request.method === 'POST' && isMultipart) {
    if (queryAction !== 'uploadChantAudio') {
      return json({ error: 'unknown upload action' }, 400);
    }
    // 零 Supabase Storage 出站流量：停用 chant-audio 上传，跟练改用 B站 / 网易云 / 本地音频。
    return json({ error: 'chant audio upload disabled' }, 410);
  }

  // GET：管理员列出待复核票根（RLS 对 anon 隐藏 pending，必须走 service_role）
  if (request.method === 'GET') {
    const url0 = new URL(request.url);
    const status = url0.searchParams.get('status') || 'pending';
    const limit = Math.min(Number(url0.searchParams.get('limit')) || 30, 100);
    const wantStatus = status === 'all' ? null : status;
    if (wantStatus && !REVIEW_STATUSES.has(wantStatus)) {
      return json({ error: 'invalid status' }, 400);
    }

    const qs = new URLSearchParams();
    qs.set('select', 'id,show_key,artist,city,show_date,seat_area,image_url,review_status,reviewer_note,created_at,reviewed_at');
    if (wantStatus) qs.set('review_status', `eq.${wantStatus}`);
    qs.set('order', 'created_at.desc');
    qs.set('limit', String(limit));

    const res = await fetch(`${env.SUPABASE_URL}/rest/v1/ticket_proofs?${qs.toString()}`, {
      headers: {
        'apikey': env.SUPABASE_SERVICE_ROLE_KEY,
        'Authorization': `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
      },
    });
    if (!res.ok) {
      return json({ error: `supabase ${res.status}`, detail: (await res.text()).slice(0, 500) }, res.status);
    }
    const rows = await res.json();

    // 桶是私有的，给每条记录签一个短期可读 URL，避免管理员看不到图
    const signed = await Promise.all(
      (Array.isArray(rows) ? rows : []).map(async (row) => {
        if (!row.image_url) return { ...row, signed_url: null };
        try {
          const sres = await fetch(
            `${env.SUPABASE_URL}/storage/v1/object/sign/ticket-proofs/${row.image_url}`,
            {
              method: 'POST',
              headers: {
                'apikey': env.SUPABASE_SERVICE_ROLE_KEY,
                'Authorization': `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({ expiresIn: 600 }),
            }
          );
          if (!sres.ok) return { ...row, signed_url: null };
          const sdata = await sres.json();
          const rel = sdata.signedURL || sdata.signedUrl || '';
          return {
            ...row,
            signed_url: rel ? `${env.SUPABASE_URL}/storage/v1${rel.startsWith('/') ? '' : '/'}${rel}` : null,
          };
        } catch (e) {
          return { ...row, signed_url: null };
        }
      })
    );

    return json({ ok: true, data: signed });
  }

  if (request.method !== 'POST') {
    return json({ error: 'method not allowed' }, 405);
  }

  const { action, payload = {}, id } = body || {};
  if (!ALLOWED_ACTIONS.has(action)) {
    return json({ error: `unknown action: ${action}` }, 400);
  }

  const svcHeaders = {
    'apikey': env.SUPABASE_SERVICE_ROLE_KEY,
    'Authorization': `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
    'Content-Type': 'application/json',
    'Prefer': 'return=representation',
  };

  if (action === 'visitStats') {
    return handleVisitStats(env);
  }

  if (action === 'confirmLiveMedia' || action === 'dismissLiveMedia') {
    return handleLiveMediaAction(env, action, payload, id);
  }

  if (action === 'setLiveMediaCover') {
    return handleSetLiveMediaCover(env, payload, id);
  }

  if (action === 'relocateTicketMedia') {
    return handleRelocateTicketMedia(env, payload);
  }

  if (action === 'relocateScheduleMedia') {
    return handleRelocateScheduleMedia(env, payload);
  }

  if (action === 'uploadTicketMedia') {
    return handleUploadTicketMedia(env, payload);
  }

  if (action === 'setTicketPosterThumb') {
    return handleSetTicketPosterThumb(env, payload, id);
  }

  let url;
  let method;
  let data;

  switch (action) {
    case 'createTicket':
      url = `${env.SUPABASE_URL}/rest/v1/tickets`;
      method = 'POST';
      data = sanitizeTicketPayload(payload);
      break;

    case 'updateTicket':
      if (!id) return json({ error: 'missing id' }, 400);
      url = `${env.SUPABASE_URL}/rest/v1/tickets?id=eq.${encodeURIComponent(id)}`;
      method = 'PATCH';
      data = sanitizeTicketPayload(payload);
      break;

    case 'deleteTicket':
      if (!id) return json({ error: 'missing id' }, 400);
      url = `${env.SUPABASE_URL}/rest/v1/tickets?id=eq.${encodeURIComponent(id)}`;
      method = 'DELETE';
      data = undefined;
      break;

    // 📣 应援宝典：云端应援词库（匿名只读，写操作仅管理员）
    case 'createChant':
      url = `${env.SUPABASE_URL}/rest/v1/fan_chants`;
      method = 'POST';
      data = sanitizeChantPayload(payload);
      if (!data) return json({ error: 'invalid chant payload' }, 400);
      break;

    case 'updateChant':
      if (!id) return json({ error: 'missing id' }, 400);
      url = `${env.SUPABASE_URL}/rest/v1/fan_chants?id=eq.${encodeURIComponent(id)}`;
      method = 'PATCH';
      data = sanitizeChantPayload(payload);
      if (!data) return json({ error: 'invalid chant payload' }, 400);
      break;

    case 'deleteChant':
      if (!id) return json({ error: 'missing id' }, 400);
      url = `${env.SUPABASE_URL}/rest/v1/fan_chants?id=eq.${encodeURIComponent(id)}`;
      method = 'DELETE';
      data = undefined;
      break;

    // 💼 商务档案：品牌代言 / 合作（匿名只读，写操作仅管理员）
    case 'createBrand':
      url = `${env.SUPABASE_URL}/rest/v1/brand_endorsements`;
      method = 'POST';
      data = sanitizeBrandPayload(payload);
      if (!data) return json({ error: 'invalid brand payload' }, 400);
      break;

    case 'updateBrand':
      if (!id) return json({ error: 'missing id' }, 400);
      url = `${env.SUPABASE_URL}/rest/v1/brand_endorsements?id=eq.${encodeURIComponent(id)}`;
      method = 'PATCH';
      data = sanitizeBrandPayload(payload);
      if (!data) return json({ error: 'invalid brand payload' }, 400);
      break;

    case 'deleteBrand':
      if (!id) return json({ error: 'missing id' }, 400);
      url = `${env.SUPABASE_URL}/rest/v1/brand_endorsements?id=eq.${encodeURIComponent(id)}`;
      method = 'DELETE';
      data = undefined;
      break;

    // 📺 ONER 小日常合集（匿名只读，写操作仅管理员）
    case 'createOnerDaily': {
      const row = sanitizeOnerDailyPayload(payload);
      if (!row) return json({ error: 'invalid oner daily payload' }, 400);
      // 统一走幂等 RPC：按 bvid + page_num + start_sec 更新或跳过重复
      url = `${env.SUPABASE_URL}/rest/v1/rpc/admin_upsert_oner_daily`;
      method = 'POST';
      data = { p_rows: [row] };
      break;
    }

    case 'updateOnerDailyCategory': {
      const ids = Array.isArray(payload && payload.ids)
        ? payload.ids.map(v => String(v)).filter(v => /^\d+$/.test(v)).map(Number)
        : [];
      const category = String((payload && payload.category) || '').trim().slice(0, 40);
      if (!ids.length || !category) return json({ error: 'invalid oner daily category payload' }, 400);
      url = `${env.SUPABASE_URL}/rest/v1/oner_daily_videos?id=in.(${ids.join(',')})`;
      method = 'PATCH';
      data = { category };
      break;
    }

    case 'deleteOnerDaily':
      if (!id) return json({ error: 'missing id' }, 400);
      url = `${env.SUPABASE_URL}/rest/v1/oner_daily_videos?id=eq.${encodeURIComponent(id)}`;
      method = 'DELETE';
      data = undefined;
      break;

    case 'deleteOnerDailyBatch': {
      const ids = Array.isArray(payload && payload.ids)
        ? payload.ids.map(v => String(v)).filter(v => /^\d+$/.test(v)).map(Number)
        : [];
      if (!ids.length) return json({ error: 'missing ids' }, 400);
      url = `${env.SUPABASE_URL}/rest/v1/rpc/admin_delete_oner_daily`;
      method = 'POST';
      data = { p_ids: ids };
      break;
    }

    // 物料合集 · 资源博静态视频手动分类覆盖（云端跨设备同步）
    case 'listArchiveCategoryOverrides':
      url = `${env.SUPABASE_URL}/rest/v1/rpc/admin_list_archive_category_overrides`;
      method = 'POST';
      data = {};
      break;

    case 'setArchiveCategoryOverrides': {
      const rows = Array.isArray(payload && payload.rows)
        ? payload.rows
            .map(row => ({
              row_id: String(row && row.row_id || '').trim().slice(0, 120),
              category: String(row && row.category || '').trim().slice(0, 40),
            }))
            .filter(row => row.row_id && row.category)
            .slice(0, 500)
        : [];
      if (!rows.length) return json({ error: 'missing rows' }, 400);
      url = `${env.SUPABASE_URL}/rest/v1/rpc/admin_set_archive_category_overrides`;
      method = 'POST';
      data = { p_rows: rows };
      break;
    }

    case 'deleteArchiveCategoryOverrides': {
      const ids = Array.isArray(payload && payload.ids)
        ? payload.ids.map(v => String(v || '').trim().slice(0, 120)).filter(Boolean).slice(0, 500)
        : [];
      if (!ids.length) return json({ error: 'missing ids' }, 400);
      url = `${env.SUPABASE_URL}/rest/v1/rpc/admin_delete_archive_category_overrides`;
      method = 'POST';
      data = { p_ids: ids };
      break;
    }

    // 票根复核：把 review_status 改成 approved / rejected / pending
    case 'reviewProof': {
      if (!id) return json({ error: 'missing id' }, 400);
      const status = String(payload.review_status || '').trim();
      if (!REVIEW_STATUSES.has(status)) {
        return json({ error: 'invalid review_status' }, 400);
      }
      url = `${env.SUPABASE_URL}/rest/v1/ticket_proofs?id=eq.${encodeURIComponent(id)}`;
      method = 'PATCH';
      data = {
        review_status: status,
        reviewer_note: payload.reviewer_note ? String(payload.reviewer_note).slice(0, 500) : null,
        reviewed_at: new Date().toISOString(),
      };
      break;
    }
  }

  const init = { method, headers: svcHeaders };
  const send = async bodyData => fetch(url, bodyData === undefined ? init : { ...init, body: JSON.stringify(bodyData) });

  let res = await send(data);
  let text = await res.text();

  // 兼容尚未执行 status 列迁移的库：列不存在时自动去掉 status 重试，状态仍保留在 platform JSON 内
  if (!res.ok && res.status === 400 && data && Object.prototype.hasOwnProperty.call(data, 'status')
      && /PGRST204|Could not find the 'status' column|column "status"|schema cache/i.test(text)) {
    const retryData = { ...data };
    delete retryData.status;
    res = await send(retryData);
    text = await res.text();
  }

  if (!res.ok) {
    return json({ error: `supabase ${res.status}`, detail: text.slice(0, 500) }, res.status);
  }

  let parsed = null;
  try { parsed = text ? JSON.parse(text) : null; } catch (e) { parsed = null; }

  // DELETE 未命中必须明确报错，不能把空结果包装成 ok:true 让前端误以为删除成功
  if (action === 'deleteTicket') {
    const deletedRows = Array.isArray(parsed) ? parsed : (parsed ? [parsed] : []);
    if (deletedRows.length === 0) {
      return json({
        error: 'not found',
        message: '未找到该场次，可能已被删除或 ID 不属于云端巡演记录',
      }, 404);
    }
  }

  return json({ ok: true, data: parsed });
}
