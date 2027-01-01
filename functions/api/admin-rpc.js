// Cloudflare Pages Function: /api/admin-rpc
// 18 个管理 RPC 的同源服务端代理（本地准备稿，未部署）。
//
// 设计边界：
//   - 仅接受 POST + application/json + 同源（Origin/Referer 校验）。
//   - 复用 /api/admin 的管理员会话校验：授权邮箱 Bearer 会话或 X-Admin-Token。
//   - 仅允许 18 个管理 RPC，按 18 个函数签名逐参数校验，拒绝未知参数与类型不符。
//   - 浏览器不得提交 p_admin_key；代理在服务端固定注入 ADMIN_PASSWORD，再由服务端调用 Supabase。
//   - 使用 service_role 调用 Supabase RPC；需要独立审批执行 service_role 显式 GRANT 迁移。
//   - 成功响应直接透传 RPC JSON；错误统一脱敏，不透传 details / hint / 数据库原始错误。
//   - 日志只记录时间、rpc 名、鉴权方式、状态码、耗时、请求来源；绝不记录请求体、口令、token、密钥。

import { authorizeRequest } from './admin.js';

const MAX_BODY_BYTES = 64 * 1024;
const AUTH_TIMEOUT_MS = 10 * 1000;
const UPSTREAM_TIMEOUT_MS = 15 * 1000;

const ENUM_TABS_SHOW_DEMAND = ['pending', 'approved', 'reported', 'rejected', 'all'];
const ENUM_TABS_OUT_ITEMS = ['pending', 'approved', 'reported', 'sold', 'rejected', 'all'];
const ENUM_TABS_WALL_ENTRIES = ['pending', 'published', 'removed', 'rejected', 'all'];
const ENUM_REVIEW_ACTION = ['approve', 'reject', 'hide'];
const ENUM_WALL_ACTION = ['publish', 'reject', 'remove'];
const ENUM_APPEAL_ACTION = ['remove', 'uphold'];

const RPC_SPECS = new Map([
  ['admin_get_feedbacks', {
    params: {},
  }],
  ['admin_mark_feedback_read', {
    params: { p_id: { type: 'text', required: true, max: 100 } },
  }],
  ['admin_delete_feedback', {
    params: { p_id: { type: 'text', required: true, max: 100 } },
  }],
  ['admin_reply_feedback', {
    params: {
      p_id: { type: 'text', required: true, max: 100 },
      p_reply: { type: 'text', required: true, max: 2000, allowEmpty: true },
    },
  }],
  ['admin_toggle_feedback_public', {
    params: {
      p_id: { type: 'text', required: true, max: 100 },
      p_is_public: { type: 'boolean', required: true },
    },
  }],
  ['admin_list_show_demands', {
    params: {
      p_tab: { type: 'text', optional: true, enum: ENUM_TABS_SHOW_DEMAND },
      p_limit: { type: 'integer', optional: true, min: 1, max: 300 },
    },
  }],
  ['admin_review_show_demand', {
    params: {
      p_id: { type: 'integer', required: true, min: 1 },
      p_action: { type: 'text', required: true, enum: ENUM_REVIEW_ACTION },
      p_reason: { type: 'text', optional: true, max: 300, allowEmpty: true },
    },
  }],
  ['admin_delete_show_demand', {
    params: { p_id: { type: 'integer', required: true, min: 1 } },
  }],
  ['admin_ban_show_demand_device', {
    params: {
      p_device_id: { type: 'text', required: true, max: 200 },
      p_reason: { type: 'text', optional: true, max: 300, allowEmpty: true },
    },
  }],
  ['admin_unban_show_demand_device', {
    params: { p_device_id: { type: 'text', required: true, max: 200 } },
  }],
  ['admin_set_show_demand_trial', {
    params: { p_open: { type: 'boolean', required: true } },
  }],
  ['admin_list_out_items', {
    params: {
      p_tab: { type: 'text', optional: true, enum: ENUM_TABS_OUT_ITEMS },
      p_limit: { type: 'integer', optional: true, min: 1, max: 300 },
    },
  }],
  ['admin_review_out_item', {
    params: {
      p_id: { type: 'integer', required: true, min: 1 },
      p_action: { type: 'text', required: true, enum: ENUM_REVIEW_ACTION },
      p_reason: { type: 'text', optional: true, max: 300, allowEmpty: true },
    },
  }],
  ['admin_delete_out_item', {
    params: { p_id: { type: 'integer', required: true, min: 1 } },
  }],
  ['admin_list_wall_entries', {
    params: {
      p_tab: { type: 'text', optional: true, enum: ENUM_TABS_WALL_ENTRIES },
      p_limit: { type: 'integer', optional: true, min: 1, max: 300 },
    },
  }],
  ['admin_review_wall_entry', {
    params: {
      p_id: { type: 'integer', required: true, min: 1 },
      p_action: { type: 'text', required: true, enum: ENUM_WALL_ACTION },
      p_note: { type: 'text', optional: true, max: 300, allowEmpty: true },
    },
  }],
  ['admin_list_wall_appeals', {
    params: {},
  }],
  ['admin_resolve_wall_appeal', {
    params: {
      p_id: { type: 'integer', required: true, min: 1 },
      p_action: { type: 'text', required: true, enum: ENUM_APPEAL_ACTION },
      p_reason: { type: 'text', optional: true, max: 300, allowEmpty: true },
    },
  }],
]);

export const ADMIN_RPC_WHITELIST = Object.freeze([...RPC_SPECS.keys()]);

function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...extraHeaders,
    },
  });
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isSameOrigin(request, requestUrl) {
  const expected = requestUrl.origin;
  const origin = request.headers.get('Origin');
  if (origin) return origin === expected;
  const referer = request.headers.get('Referer') || '';
  if (referer) {
    try { return new URL(referer).origin === expected; } catch (e) { return false; }
  }
  return false;
}

function isJsonContentType(value) {
  const mediaType = String(value || '').split(';', 1)[0].trim().toLowerCase();
  return mediaType === 'application/json';
}

function hasOnlyTopLevelFields(body) {
  for (const key of Object.keys(body)) {
    if (key !== 'rpc' && key !== 'params') return false;
  }
  return true;
}

async function cancelRequestBody(request) {
  try {
    const body = request && request.body;
    if (!body) return;
    if (typeof body.cancel === 'function') {
      await body.cancel();
      return;
    }
    if (typeof body.getReader === 'function') {
      const reader = body.getReader();
      try { await reader.cancel(); } catch (e) { /* ignore */ }
      try { reader.releaseLock(); } catch (e) { /* ignore */ }
    }
  } catch (e) { /* ignore */ }
}

async function readBodyWithLimit(request, maxBytes) {
  const contentLength = request.headers.get('Content-Length');
  if (contentLength != null) {
    const trimmedLength = contentLength.trim();
    if (!/^\d+$/.test(trimmedLength)) {
      await cancelRequestBody(request);
      return { ok: false, status: 400, code: 'invalid_content_length' };
    }
    if (Number(trimmedLength) > maxBytes) {
      await cancelRequestBody(request);
      return { ok: false, status: 413, code: 'body_size' };
    }
  }
  if (!request.body) return { ok: true, text: '' };

  let reader;
  try {
    reader = request.body.getReader();
  } catch (e) {
    return { ok: false, status: 400, code: 'body_read' };
  }
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const chunk = value instanceof Uint8Array ? value : new Uint8Array(value);
      total += chunk.byteLength;
      if (total > maxBytes) {
        try { await reader.cancel(); } catch (e) { /* ignore */ }
        try { reader.releaseLock(); } catch (e) { /* ignore */ }
        return { ok: false, status: 413, code: 'body_size' };
      }
      chunks.push(chunk);
    }
  } catch (e) {
    return { ok: false, status: 400, code: 'body_read' };
  }

  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    return { ok: true, text: new TextDecoder('utf-8').decode(bytes) };
  } catch (e) {
    return { ok: false, status: 400, code: 'body_read' };
  }
}

function withTimeout(promise, ms, onTimeout) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      try { if (typeof onTimeout === 'function') onTimeout(); } catch (e) { /* ignore */ }
      const err = new Error('timeout');
      err.name = 'TimeoutError';
      reject(err);
    }, ms);
  });
  return Promise.race([Promise.resolve(promise), timeout]).finally(() => clearTimeout(timer));
}

function normalizeEnum(value) {
  return String(value || '').trim().toLowerCase();
}

function validateValue(spec, value) {
  if (spec.type === 'boolean') {
    return typeof value === 'boolean' ? { ok: true, value } : { ok: false };
  }
  if (spec.type === 'integer') {
    let n;
    if (typeof value === 'number') n = value;
    else if (typeof value === 'string' && /^\d{1,18}$/.test(value.trim())) n = Number(value.trim());
    else return { ok: false };
    if (!Number.isSafeInteger(n)) return { ok: false };
    if (spec.min != null && n < spec.min) return { ok: false };
    if (spec.max != null && n > spec.max) return { ok: false };
    return { ok: true, value: n };
  }
  if (typeof value !== 'string') return { ok: false };
  const len = Array.from(value).length;
  if (!spec.allowEmpty && value.trim() === '') return { ok: false };
  if (spec.max != null && len > spec.max) return { ok: false };
  if (spec.enum) {
    const normalized = normalizeEnum(value);
    if (!spec.enum.includes(normalized)) return { ok: false };
    return { ok: true, value: normalized };
  }
  return { ok: true, value: spec.trim ? value.trim() : value };
}

// 返回 { ok, params, code }；code 仅内部用于日志，不返回给请求方。
function prepareParams(rpcName, rawParams, env) {
  const spec = RPC_SPECS.get(rpcName);
  if (!spec) return { ok: false, status: 400, code: 'unknown_rpc' };
  if (!isPlainObject(rawParams)) return { ok: false, status: 400, code: 'invalid_params' };

  // 浏览器端只允许提交业务参数；p_admin_key 必须由服务端从环境变量注入。
  if (Object.prototype.hasOwnProperty.call(rawParams, 'p_admin_key')) {
    return { ok: false, status: 400, code: 'client_admin_key_forbidden' };
  }
  const allowed = new Set(Object.keys(spec.params));
  for (const key of Object.keys(rawParams)) {
    if (!allowed.has(key)) return { ok: false, status: 400, code: 'unexpected_param' };
  }

  const out = {};
  for (const [key, paramSpec] of Object.entries(spec.params)) {
    if (!Object.prototype.hasOwnProperty.call(rawParams, key)) {
      if (paramSpec.required) return { ok: false, status: 400, code: 'missing_param' };
      continue;
    }
    const checked = validateValue(paramSpec, rawParams[key]);
    if (!checked.ok) return { ok: false, status: 400, code: 'invalid_param' };
    out[key] = checked.value;
  }

  if (typeof env.ADMIN_PASSWORD !== 'string' || env.ADMIN_PASSWORD.trim() === '') {
    return { ok: false, status: 500, code: 'missing_admin_password' };
  }
  out.p_admin_key = env.ADMIN_PASSWORD;
  return { ok: true, params: out };
}

function logAdminRpc(fields) {
  try {
    console.log(JSON.stringify({
      event: 'admin_rpc',
      ts: new Date().toISOString(),
      ...fields,
    }));
  } catch (e) { /* 日志失败不影响请求 */ }
}

function sanitizeUpstreamBody(rawText) {
  try {
    const parsed = rawText ? JSON.parse(rawText) : null;
    return parsed;
  } catch (e) {
    return undefined;
  }
}

function mapUpstreamError(status, body) {
  const code = body && typeof body === 'object' ? String(body.code || '') : '';
  // 数据库 SECURITY DEFINER 函数入口的 28000 表示代理注入口令与数据库 key_sha256 不一致，
  // 属于服务端配置问题，不是浏览器管理员会话失效，不能让前端清除有效令牌。
  if (code === '28000') {
    return { status: 502, body: { error: 'upstream admin config mismatch' } };
  }
  // 上游 403 / 42501 是函数 EXECUTE、RLS 或 service_role GRANT 等权限/配置问题。
  if (status === 403 || code === '42501') {
    return { status: 502, body: { error: 'upstream permission denied' } };
  }
  // 上游 401 是代理调用 Supabase 的 service_role 鉴权失败，不等同于管理员会话失效。
  if (status === 401) {
    return { status: 502, body: { error: 'upstream auth failed' } };
  }
  if (status === 404 || code === 'PGRST202' || code === '42883') {
    return { status: 404, body: { error: 'rpc unavailable' } };
  }
  if (status === 400 || status === 409 || status === 413 || status === 422) {
    return { status: status === 400 ? 400 : status, body: { error: 'request rejected' } };
  }
  if (status === 429) {
    return { status: 429, body: { error: 'too many requests' } };
  }
  return { status: 502, body: { error: 'upstream error' } };
}

export async function onRequest(context) {
  const { request, env } = context;
  const started = Date.now();
  const requestUrl = new URL(request.url);
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  const ua = String(request.headers.get('User-Agent') || '').slice(0, 160);
  let rpcName = '';
  let authVia = '';

  const finish = (response, logFields = {}) => {
    logAdminRpc({
      rpc: rpcName || null,
      via: authVia || null,
      status: response.status,
      ms: Date.now() - started,
      ip,
      ua,
      ...logFields,
    });
    return response;
  };

  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY || !env.ADMIN_PASSWORD) {
    return finish(json({ error: 'server not configured' }, 500), { reason: 'not_configured' });
  }
  if (request.method !== 'POST') {
    return finish(json({ error: 'method not allowed' }, 405, { Allow: 'POST' }), { reason: 'method' });
  }
  if (!isSameOrigin(request, requestUrl)) {
    return finish(json({ error: 'forbidden origin' }, 403), { reason: 'origin' });
  }
  if (!isJsonContentType(request.headers.get('Content-Type'))) {
    return finish(json({ error: 'unsupported media type' }, 415), { reason: 'content_type' });
  }

  let auth;
  const authController = new AbortController();
  try {
    auth = await withTimeout(
      authorizeRequest(env, request, authController.signal),
      AUTH_TIMEOUT_MS,
      () => authController.abort()
    );
  } catch (e) {
    return finish(json({ error: 'upstream unavailable' }, 502), { reason: 'auth_upstream' });
  }
  if (!auth || !auth.ok) {
    return finish(json(
      { error: auth && auth.status === 401 ? 'unauthorized' : 'forbidden' },
      auth && auth.status === 401 ? 401 : 403
    ), { reason: 'auth' });
  }
  authVia = auth.via || 'unknown';

  const bodyRead = await readBodyWithLimit(request, MAX_BODY_BYTES);
  if (!bodyRead.ok) {
    return finish(json({ error: bodyRead.status === 413 ? 'payload too large' : 'invalid body' }, bodyRead.status), {
      reason: bodyRead.code,
    });
  }

  let body;
  try {
    body = JSON.parse(bodyRead.text);
  } catch (e) {
    return finish(json({ error: 'invalid json' }, 400), { reason: 'json' });
  }
  if (!isPlainObject(body)) {
    return finish(json({ error: 'invalid json' }, 400), { reason: 'json_shape' });
  }
  if (!hasOnlyTopLevelFields(body)) {
    return finish(json({ error: 'invalid request' }, 400), { reason: 'top_level_fields' });
  }
  rpcName = typeof body.rpc === 'string' ? body.rpc.trim() : '';
  if (!RPC_SPECS.has(rpcName)) {
    return finish(json({ error: 'unknown rpc' }, 400), { reason: 'whitelist' });
  }

  const prepared = prepareParams(rpcName, body.params, env);
  if (!prepared.ok) {
    return finish(json({ error: 'invalid params' }, prepared.status), { reason: prepared.code });
  }

  const upstreamUrl = `${String(env.SUPABASE_URL).replace(/\/$/, '')}/rest/v1/rpc/${rpcName}`;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
  let upstream;
  let raw = '';
  try {
    upstream = await fetch(upstreamUrl, {
      method: 'POST',
      headers: {
        'apikey': env.SUPABASE_SERVICE_ROLE_KEY,
        'Authorization': `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(prepared.params),
      signal: controller.signal,
    });
    // 响应体读取仍在同一个 AbortController/15 秒超时保护内，避免上游先返回响应头再挂起响应体。
    raw = await upstream.text();
  } catch (e) {
    const timedOut = controller.signal.aborted || (e && (e.name === 'AbortError' || e.name === 'TimeoutError'));
    const logFields = { reason: timedOut ? 'timeout' : 'network' };
    if (upstream) logFields.upstreamStatus = upstream.status;
    return finish(json({ error: 'upstream unavailable' }, 502), logFields);
  } finally {
    clearTimeout(timeoutId);
  }
  const parsed = sanitizeUpstreamBody(raw);

  if (!upstream.ok) {
    const mapped = mapUpstreamError(upstream.status, parsed);
    return finish(json(mapped.body, mapped.status), {
      upstreamStatus: upstream.status,
      upstreamCode: parsed && typeof parsed === 'object' ? String(parsed.code || '').slice(0, 20) : '',
    });
  }
  if (parsed === undefined) {
    return finish(json({ error: 'invalid upstream response' }, 502), { reason: 'upstream_json' });
  }
  return finish(json(parsed, upstream.status || 200), { upstreamStatus: upstream.status || 200 });
}
