// Cloudflare Pages Function: /api/admin-rpc
// 37 个管理 RPC 的同源服务端代理（本地准备稿，未部署）。
//
// 设计边界：
//   - 仅接受 POST + application/json + 同源（Origin/Referer 校验）。
//   - 复用 /api/admin 的管理员会话校验：授权邮箱 Bearer 会话或 X-Admin-Token。
//   - 仅允许 37 个管理 RPC，按函数签名逐参数校验，拒绝未知参数与类型不符。
//   - 浏览器不得提交 p_admin_key 或 p_passcode；代理不注入 ADMIN_PASSWORD，仅按旧 RPC 签名将凭据参数置 null。
//   - 请求体：全局硬上限 1 MiB，默认 64 KiB；打卡创建/更新 128 KiB，商务创建/更新/图集 256 KiB，
//     商务批量导入 512 KiB。按原始 UTF-8 字节数判断，有/无 Content-Length 均覆盖。
//   - 使用 service_role 调用 Supabase RPC；需要独立审批执行 service_role 显式 GRANT 迁移。
//   - 调用前校验 SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY 的项目 ref 与 service_role 声明一致，
//     并锁定 M01 测试版 Preview 目标为 bicytyxvzdetoxxjmuro；仅做格式/声明一致性检查，
//     JWT 签名真实性仍由 Supabase 负责验证。
//   - 成功响应直接透传 RPC JSON；错误统一脱敏，不透传 details / hint / 数据库原始错误。
//   - 日志只记录时间、rpc 名、鉴权方式、状态码、耗时、请求来源；绝不记录请求体、口令、token、密钥。

import { authorizeRequest } from './admin.js';

const GLOBAL_MAX_BODY_BYTES = 1024 * 1024;
const DEFAULT_RPC_MAX_BODY_BYTES = 64 * 1024;
const CHECKIN_RPC_MAX_BODY_BYTES = 128 * 1024;
const BRAND_RPC_MAX_BODY_BYTES = 256 * 1024;
const BRAND_IMPORT_MAX_BODY_BYTES = 512 * 1024;
const AUTH_TIMEOUT_MS = 10 * 1000;
const UPSTREAM_TIMEOUT_MS = 15 * 1000;

// M01 测试版 Preview 只允许连接测试项目；合并到生产前必须撤销或调整该锁定。
const M01_PREVIEW_SUPABASE_REF = 'bicytyxvzdetoxxjmuro';
const SUPABASE_PROJECT_HOST_RE = /^([a-z0-9]{20})\.supabase\.co$/;
const JWT_PART_RE = /^[A-Za-z0-9_-]+$/;

function parseSupabaseProjectRef(rawUrl) {
  if (typeof rawUrl !== 'string' || rawUrl.trim() === '') return null;
  let url;
  try {
    url = new URL(rawUrl.trim());
  } catch (e) {
    return null;
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
  if ((url.pathname !== '/' && url.pathname !== '') || url.search || url.hash) return null;
  const match = SUPABASE_PROJECT_HOST_RE.exec(url.hostname);
  return match ? match[1] : null;
}

// 仅解码 JWT header/payload 以做声明一致性预检，不验证签名，也不得把解码结果当作身份凭证。
function decodeJwtPart(part) {
  try {
    const base64 = part.replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const binary = atob(padded);
    const bytes = Uint8Array.from(binary, (ch) => ch.charCodeAt(0));
    const parsed = JSON.parse(new TextDecoder().decode(bytes));
    return isPlainObject(parsed) ? parsed : null;
  } catch (e) {
    return null;
  }
}

function parseServiceRoleJwtClaims(rawToken) {
  if (typeof rawToken !== 'string') return null;
  const token = rawToken.trim();
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 3 || parts.some((part) => !part || !JWT_PART_RE.test(part))) return null;
  const header = decodeJwtPart(parts[0]);
  const payload = decodeJwtPart(parts[1]);
  if (!header || typeof header.alg !== 'string' || !header.alg) return null;
  if (!payload) return null;
  return payload;
}

function resolveSupabaseRuntimeConfig(env) {
  if (!env || typeof env.SUPABASE_URL !== 'string' || typeof env.SUPABASE_SERVICE_ROLE_KEY !== 'string') {
    return { ok: false, reason: 'not_configured' };
  }
  if (!env.SUPABASE_URL.trim() || !env.SUPABASE_SERVICE_ROLE_KEY.trim()) {
    return { ok: false, reason: 'not_configured' };
  }
  const urlRef = parseSupabaseProjectRef(env.SUPABASE_URL);
  if (!urlRef) return { ok: false, reason: 'invalid_supabase_url' };
  if (urlRef !== M01_PREVIEW_SUPABASE_REF) return { ok: false, reason: 'unexpected_project_ref' };
  const payload = parseServiceRoleJwtClaims(env.SUPABASE_SERVICE_ROLE_KEY);
  if (!payload) return { ok: false, reason: 'invalid_service_role_key' };
  if (payload.role !== 'service_role') return { ok: false, reason: 'service_role_mismatch' };
  if (typeof payload.ref !== 'string' || !payload.ref) return { ok: false, reason: 'missing_key_ref' };
  if (payload.ref !== urlRef) return { ok: false, reason: 'project_ref_mismatch' };
  return {
    ok: true,
    ref: urlRef,
    url: `https://${urlRef}.supabase.co`,
    serviceRoleKey: env.SUPABASE_SERVICE_ROLE_KEY.trim(),
  };
}

const ENUM_TABS_SHOW_DEMAND = ['pending', 'approved', 'reported', 'rejected', 'all'];
const ENUM_TABS_OUT_ITEMS = ['pending', 'approved', 'reported', 'sold', 'rejected', 'all'];
const ENUM_TABS_WALL_ENTRIES = ['pending', 'published', 'removed', 'rejected', 'all'];
const ENUM_REVIEW_ACTION = ['approve', 'reject', 'hide'];
const ENUM_WALL_ACTION = ['publish', 'reject', 'remove'];
const ENUM_APPEAL_ACTION = ['remove', 'uphold'];
const ENUM_CHECKIN_MEMBERS = ['ONER全员', '岳岳', '木子洋', '灵超'];
const ENUM_CHECKIN_CATEGORIES = ['', '🍜 餐厅美食', '☕ 咖啡甜品', '📸 拍照地标'];
const ENUM_CHECKIN_REVIEW_ACTION = ['approve', 'reject', 'delete'];
const ENUM_CHANT_CATEGORIES = ['ONER团歌', '岳岳', '木子洋', '灵超'];
const ENUM_BRAND_ARTISTS = ['', 'ONER', 'ONER全员', '岳岳', '木子洋', '灵超'];
const ENUM_SUBMISSION_ACTIONS = ['approve', 'reject'];
const CHECKIN_PROOF_RE = /^(?:data:image\/|https?:\/\/)/i;
const BRAND_IMAGE_URL_RE = /^(?:https?:\/\/|data:image\/(?:png|jpe?g|webp|gif);base64,)/i;

// 只透传明确列出的业务错误文本；忽略上游 details / hint / 原始 message 的其余内容。
// SQLSTATE 限定为 22023（参数/业务校验）与 P0002（记录不存在），未知错误一律保持通用 400。
const SAFE_BUSINESS_ERROR_STATES = new Set(['22023', 'P0002']);
const SAFE_BUSINESS_ERROR_MESSAGES = new Set([
  // 同款打卡
  'id_required', 'city_required', 'spot_name_required', 'spot_name_too_long',
  'note_too_long', 'proof_too_large', 'proof_invalid', 'category_invalid',
  'rate_limited', 'not_found', 'action_invalid', 'spot_not_found',
  // 应援词
  'title and content are required', 'invalid chant category', 'missing chant id',
  'chant not found', 'rating must be between 0 and 5',
  // 投稿审核 / 反馈 / 安检清空
  'invalid review action', 'pending submission not found',
  'invalid bvid or title in submission', 'brand_name is required',
  'missing feedback id', 'feedback not found',
  'feedback reply too long (max 2000)', 'Missing show id',
  // 商务静态业务提示
  '品牌名称不能为空', '合作对象只能是 ONER全员 / 岳岳 / 木子洋 / 灵超',
  '官方链接需以 http:// 或 https:// 开头', '海报需为图片链接或有效图片数据',
  '缺少商务记录 id', '商务记录不存在或已被删除',
  '批量导入数据必须是 JSON 数组', '批量导入中存在品牌名称为空的记录',
  '批量导入中存在非法海报数据', '图集需为数组', '图集元素需为图片链接',
  '图集需为图片链接或有效图片数据',
]);

const CHECKIN_SPOT_COMMON_PARAMS = {
  p_city: { type: 'text', required: true, max: 100, trim: true },
  p_members: { type: 'text_array', required: true, nullable: true, maxItems: 4, itemMax: 10, itemEnum: ENUM_CHECKIN_MEMBERS },
  p_category: { type: 'text', required: true, allowEmpty: true, enum: ENUM_CHECKIN_CATEGORIES, enumCaseSensitive: true },
  p_spot_name: { type: 'text', required: true, max: 30, trim: true },
  p_note: { type: 'text', required: true, allowEmpty: true, max: 600 },
  p_proof_data: { type: 'text', required: true, allowEmpty: true, max: 280000, trim: true, pattern: CHECKIN_PROOF_RE },
};

const CHANT_COMMON_PARAMS = {
  p_title: { type: 'text', required: true, max: 60, trim: true },
  p_category: { type: 'text', required: true, enum: ENUM_CHANT_CATEGORIES, enumCaseSensitive: true },
  p_content: { type: 'text', required: true, max: 12000, trim: true },
  p_album: { type: 'text', optional: true, nullable: true, max: 80, allowEmpty: true, emptyAsNull: true, trim: true },
  p_video_url: { type: 'text', optional: true, nullable: true, max: 400, allowEmpty: true, emptyAsNull: true, trim: true },
  p_audio_url: { type: 'text', optional: true, nullable: true, max: 600, allowEmpty: true, emptyAsNull: true, trim: true },
  p_submitter_nickname: { type: 'text', optional: true, nullable: true, max: 16, allowEmpty: true, emptyAsNull: true, trim: true },
};

const BRAND_COMMON_PARAMS = {
  p_brand_name: { type: 'text', required: true, max: 60, trim: true },
  p_title: { type: 'text', optional: true, nullable: true, max: 40, allowEmpty: true, emptyAsNull: true, trim: true },
  p_artist: { type: 'text', optional: true, nullable: true, allowEmpty: true, emptyAsNull: true, enum: ENUM_BRAND_ARTISTS, enumCaseSensitive: true },
  p_is_active: { type: 'boolean', optional: true, nullable: true },
  p_period_text: { type: 'text', optional: true, nullable: true, max: 60, allowEmpty: true, emptyAsNull: true, trim: true },
  p_note: { type: 'text', optional: true, nullable: true, max: 300, allowEmpty: true, emptyAsNull: true, trim: true },
  p_official_url: { type: 'text', optional: true, nullable: true, max: 400, allowEmpty: true, emptyAsNull: true, trim: true, pattern: /^https?:\/\//i },
  p_announce_date: { type: 'date', optional: true, nullable: true, emptyAsNull: true },
  p_poster_url: { type: 'text', optional: true, nullable: true, max: 280000, allowEmpty: true, emptyAsNull: true, trim: true, pattern: BRAND_IMAGE_URL_RE },
};

const BRAND_ROW_FIELDS = {
  brand_name: { type: 'text', required: true, max: 60, trim: true },
  title: { type: 'text', optional: true, nullable: true, max: 40, allowEmpty: true, emptyAsNull: true, trim: true },
  artist: { type: 'text', optional: true, nullable: true, allowEmpty: true, emptyAsNull: true, enum: ENUM_BRAND_ARTISTS, enumCaseSensitive: true },
  is_active: { type: 'boolean', optional: true, nullable: true },
  period_text: { type: 'text', optional: true, nullable: true, max: 60, allowEmpty: true, emptyAsNull: true, trim: true },
  note: { type: 'text', optional: true, nullable: true, max: 300, allowEmpty: true, emptyAsNull: true, trim: true },
  official_url: { type: 'text', optional: true, nullable: true, max: 400, allowEmpty: true, emptyAsNull: true, trim: true, pattern: /^https?:\/\//i },
  announce_date: { type: 'date', optional: true, nullable: true, emptyAsNull: true },
  poster_url: { type: 'text', optional: true, nullable: true, max: 280000, allowEmpty: true, emptyAsNull: true, trim: true, pattern: BRAND_IMAGE_URL_RE },
};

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
  ['admin_get_pending_checkin_spots', {
    params: {},
  }],
  ['admin_review_checkin_spot', {
    params: {
      p_id: { type: 'uuid', required: true },
      p_action: { type: 'text', required: true, enum: ENUM_CHECKIN_REVIEW_ACTION },
    },
  }],
  ['admin_create_checkin_spot', {
    maxBodyBytes: CHECKIN_RPC_MAX_BODY_BYTES,
    params: {
      ...CHECKIN_SPOT_COMMON_PARAMS,
      p_device_id: { type: 'text', required: true, allowEmpty: true, max: 200, trim: true },
    },
  }],
  ['admin_update_checkin_spot', {
    maxBodyBytes: CHECKIN_RPC_MAX_BODY_BYTES,
    params: {
      p_id: { type: 'uuid', required: true },
      ...CHECKIN_SPOT_COMMON_PARAMS,
    },
  }],
  ['admin_create_fan_chant', {
    params: CHANT_COMMON_PARAMS,
  }],
  ['admin_update_fan_chant', {
    params: {
      p_id: { type: 'uuid', required: true },
      ...CHANT_COMMON_PARAMS,
      p_update_submitter: { type: 'boolean', optional: true, nullable: true },
    },
  }],
  ['admin_delete_fan_chant', {
    params: { p_id: { type: 'uuid', required: true } },
  }],
  ['admin_clear_security_votes', {
    params: {
      p_show_id: { type: 'text', required: true, max: 300, trim: true },
      p_tag: { type: 'text', optional: true, nullable: true, max: 100, allowEmpty: true, emptyAsNull: true, trim: true },
    },
  }],
  ['admin_delete_ticket_seat', {
    params: { p_id: { type: 'uuid', required: true } },
  }],
  ['admin_create_brand_endorsement', {
    maxBodyBytes: BRAND_RPC_MAX_BODY_BYTES,
    params: BRAND_COMMON_PARAMS,
  }],
  ['admin_update_brand_endorsement', {
    maxBodyBytes: BRAND_RPC_MAX_BODY_BYTES,
    params: {
      p_id: { type: 'uuid', required: true },
      ...BRAND_COMMON_PARAMS,
    },
  }],
  ['admin_set_brand_endorsement_status', {
    params: {
      p_id: { type: 'uuid', required: true },
      p_is_active: { type: 'boolean', required: true },
    },
  }],
  ['admin_delete_brand_endorsement', {
    params: { p_id: { type: 'uuid', required: true } },
  }],
  ['admin_import_brand_endorsements', {
    maxBodyBytes: BRAND_IMPORT_MAX_BODY_BYTES,
    params: { p_rows: { type: 'brand_rows', required: true } },
  }],
  ['admin_set_brand_gallery', {
    maxBodyBytes: BRAND_RPC_MAX_BODY_BYTES,
    params: {
      p_id: { type: 'uuid', required: true },
      p_poster_urls: { type: 'text_array', optional: true, nullable: true, maxItems: 9, itemMax: 280000, itemPattern: BRAND_IMAGE_URL_RE },
      p_coop_year: { type: 'integer', optional: true, nullable: true, min: 2000, max: 2099, emptyAsNull: true },
    },
  }],
  ['admin_get_pending_endorsement_submissions', {
    credential: 'p_passcode',
    params: {},
  }],
  ['admin_review_endorsement_submission', {
    credential: 'p_passcode',
    params: {
      p_id: { type: 'uuid', required: true },
      p_action: { type: 'text', required: true, enum: ENUM_SUBMISSION_ACTIONS },
    },
  }],
  ['admin_get_pending_media_submissions', {
    credential: 'p_passcode',
    params: {},
  }],
  ['admin_review_media_submission', {
    credential: 'p_passcode',
    params: {
      p_id: { type: 'uuid', required: true },
      p_action: { type: 'text', required: true, enum: ENUM_SUBMISSION_ACTIONS },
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
  if (!request.body) return { ok: true, text: '', bytes: 0 };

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
    return { ok: true, text: new TextDecoder('utf-8').decode(bytes), bytes: total };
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

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isValidDateString(raw) {
  const text = String(raw || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const [year, month, day] = text.split('-').map(Number);
  if (year < 1900 || year > 2100) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year
    && date.getUTCMonth() === month - 1
    && date.getUTCDate() === day;
}

function validateTextArray(spec, value) {
  if (!Array.isArray(value)) return { ok: false };
  if (spec.maxItems != null && value.length > spec.maxItems) return { ok: false };
  const out = [];
  for (const raw of value) {
    if (typeof raw !== 'string') return { ok: false };
    const text = raw.trim();
    if (!text) return { ok: false };
    if (spec.itemMax != null && Array.from(text).length > spec.itemMax) return { ok: false };
    if (spec.itemEnum && !spec.itemEnum.includes(text)) return { ok: false };
    if (spec.itemPattern && !spec.itemPattern.test(text)) return { ok: false };
    out.push(text);
  }
  return { ok: true, value: out };
}

function validateBrandImportRows(value) {
  if (!Array.isArray(value)) return { ok: false };
  if (value.length > 500) return { ok: false };
  const out = [];
  for (const row of value) {
    if (!isPlainObject(row)) return { ok: false };
    for (const key of Object.keys(row)) {
      if (!Object.prototype.hasOwnProperty.call(BRAND_ROW_FIELDS, key)) return { ok: false };
    }
    const normalized = {};
    for (const [key, fieldSpec] of Object.entries(BRAND_ROW_FIELDS)) {
      if (!Object.prototype.hasOwnProperty.call(row, key)) {
        if (fieldSpec.required) return { ok: false };
        continue;
      }
      const checked = validateValue(fieldSpec, row[key]);
      if (!checked.ok) return { ok: false };
      normalized[key] = checked.value;
    }
    out.push(normalized);
  }
  return { ok: true, value: out };
}

function validateValue(spec, value) {
  if (value === null) return spec.nullable ? { ok: true, value: null } : { ok: false };
  if (spec.emptyAsNull && typeof value === 'string' && value.trim() === '') {
    return spec.nullable ? { ok: true, value: null } : { ok: false };
  }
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
  if (spec.type === 'date') {
    if (typeof value !== 'string') return { ok: false };
    const text = value.trim();
    if (!isValidDateString(text)) return { ok: false };
    return { ok: true, value: text };
  }
  if (spec.type === 'uuid') {
    if (typeof value !== 'string') return { ok: false };
    const text = value.trim();
    if (!UUID_RE.test(text)) return { ok: false };
    return { ok: true, value: text.toLowerCase() };
  }
  if (spec.type === 'text_array') return validateTextArray(spec, value);
  if (spec.type === 'brand_rows') return validateBrandImportRows(value);
  if (typeof value !== 'string') return { ok: false };
  const text = spec.trim ? value.trim() : value;
  const len = Array.from(text).length;
  if (!spec.allowEmpty && text.trim() === '') return { ok: false };
  if (spec.max != null && len > spec.max) return { ok: false };
  if (spec.pattern && text !== '' && !spec.pattern.test(text)) return { ok: false };
  if (spec.enum) {
    const candidate = spec.enumCaseSensitive ? text.trim() : normalizeEnum(text);
    if (!spec.enum.includes(candidate)) return { ok: false };
    return { ok: true, value: candidate };
  }
  return { ok: true, value: text };
}

// 返回 { ok, params, code }；code 仅内部用于日志，不返回给请求方。
function prepareParams(rpcName, rawParams) {
  const spec = RPC_SPECS.get(rpcName);
  if (!spec) return { ok: false, status: 400, code: 'unknown_rpc' };
  if (!isPlainObject(rawParams)) return { ok: false, status: 400, code: 'invalid_params' };

  // 浏览器端只允许提交业务参数；旧 RPC 的凭据参数仅由服务端以 null 占位，实际认证依赖 service_role JWT。
  if (Object.prototype.hasOwnProperty.call(rawParams, 'p_admin_key')) {
    return { ok: false, status: 400, code: 'client_admin_key_forbidden' };
  }
  if (Object.prototype.hasOwnProperty.call(rawParams, 'p_passcode')) {
    return { ok: false, status: 400, code: 'client_passcode_forbidden' };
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

  const credentialName = spec.credential || 'p_admin_key';
  out[credentialName] = null;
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

function mapUpstreamError(status, body, rpcName = '') {
  const code = body && typeof body === 'object' ? String(body.code || '') : '';
  const message = body && typeof body === 'object' ? String(body.message || '').trim() : '';
  // 仅对 admin_delete_ticket_seat 的已知 P0001 文本做窄范围配置/权限分类；
  // 其他管理员 RPC 的 P0001 保持普通 400，不误判为管理员配置错误。
  if (rpcName === 'admin_delete_ticket_seat' && code === 'P0001') {
    if (message === 'Unauthorized') {
      return { status: 502, body: { error: 'upstream admin config mismatch' } };
    }
    if (message === 'security_admin_config 未初始化，请先执行安检投票管理员口令 SQL') {
      return { status: 502, body: { error: 'upstream admin config missing' } };
    }
    return { status: 400, body: { error: 'request rejected' } };
  }
  // 保留旧数据库错误码 28000 的脱敏映射（例如历史版本管理员凭据配置错误），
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
    const safeBusinessError = SAFE_BUSINESS_ERROR_STATES.has(code)
      && SAFE_BUSINESS_ERROR_MESSAGES.has(message)
      ? message
      : '';
    return {
      status: status === 400 ? 400 : status,
      body: { error: safeBusinessError || 'request rejected' },
    };
  }
  if (status === 429) {
    return { status: 429, body: { error: 'too many requests' } };
  }
  return { status: 502, body: { error: 'upstream error' } };
}

export async function onRequest(context) {
  let { request, env } = context;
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

  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    return finish(json({ error: 'server not configured' }, 500), { reason: 'not_configured' });
  }
  const supabaseConfig = resolveSupabaseRuntimeConfig(env);
  if (!supabaseConfig.ok) {
    return finish(json({ error: 'server not configured' }, 500), { reason: supabaseConfig.reason });
  }
  env = {
    ...env,
    SUPABASE_URL: supabaseConfig.url,
    SUPABASE_SERVICE_ROLE_KEY: supabaseConfig.serviceRoleKey,
  };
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

  const bodyRead = await readBodyWithLimit(request, GLOBAL_MAX_BODY_BYTES);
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
  const rpcSpec = RPC_SPECS.get(rpcName);
  if (!rpcSpec) {
    return finish(json({ error: 'unknown rpc' }, 400), { reason: 'whitelist' });
  }
  const rpcBodyLimit = rpcSpec.maxBodyBytes || DEFAULT_RPC_MAX_BODY_BYTES;
  if (bodyRead.bytes > rpcBodyLimit) {
    return finish(json({ error: 'payload too large' }, 413), { reason: 'rpc_body_size' });
  }

  const prepared = prepareParams(rpcName, body.params);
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
    const mapped = mapUpstreamError(upstream.status, parsed, rpcName);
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
