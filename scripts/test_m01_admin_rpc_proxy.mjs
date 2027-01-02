// 本地离线性验证 /api/admin-rpc 代理（不连接真实 Supabase/生产）。
// 运行：node scripts/test_m01_admin_rpc_proxy.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';

const repo = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'm01-admin-rpc-test-'));
fs.mkdirSync(path.join(tmp, 'functions/api'), { recursive: true });
for (const name of ['admin.js', 'admin-rpc.js']) {
  fs.copyFileSync(path.join(repo, 'functions/api', name), path.join(tmp, 'functions/api', name));
}
fs.writeFileSync(path.join(tmp, 'package.json'), JSON.stringify({ type: 'module' }));
const mod = await import(pathToFileURL(path.join(tmp, 'functions/api/admin-rpc.js')).href + `?t=${Date.now()}`);

const TEST_PROJECT_REF = 'bicytyxvzdetoxxjmuro';
const b64url = (buf) => Buffer.from(buf).toString('base64url');
const now = Math.floor(Date.now() / 1000);
const jwtHeader = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
const makeServiceJwt = (claims) => `${jwtHeader}.${b64url(JSON.stringify(claims))}.sig-service-key-SENTINEL`;
const serviceRoleJwt = makeServiceJwt({
  role: 'service_role',
  ref: TEST_PROJECT_REF,
  iat: now - 60,
  exp: now + 3600,
  jti: 'service-key-SENTINEL',
});
const env = {
  SUPABASE_URL: `https://${TEST_PROJECT_REF}.supabase.co`,
  SUPABASE_SERVICE_ROLE_KEY: serviceRoleJwt,
  ADMIN_PASSWORD: 'db-admin-pass-SENTINEL',
  ADMIN_SESSION_SECRET: 'session-secret-SENTINEL',
  ADMIN_EMAIL: 'admin@example.com',
};
const payload = b64url(JSON.stringify({ v: 1, scope: 'admin', iat: now, exp: now + 3600 }));
const signature = crypto.createHmac('sha256', env.ADMIN_SESSION_SECRET).update(payload).digest('base64url');
const adminToken = `${payload}.${signature}`;
const wrongPayload = b64url(JSON.stringify({ v: 1, scope: 'admin', iat: now, exp: now + 3600 }));
const wrongSignature = crypto.createHmac('sha256', 'wrong-session-secret').update(wrongPayload).digest('base64url');
const wrongToken = `${wrongPayload}.${wrongSignature}`;
const expiredPayload = b64url(JSON.stringify({ v: 1, scope: 'admin', iat: now - 7200, exp: now - 3600 }));
const expiredSignature = crypto.createHmac('sha256', env.ADMIN_SESSION_SECRET).update(expiredPayload).digest('base64url');
const expiredToken = `${expiredPayload}.${expiredSignature}`;

const logs = [];
const origLog = console.log;
console.log = (...args) => { logs.push(args.map(String).join(' ')); };

let upstreamCalls = [];
let upstreamHandler = async () => new Response(JSON.stringify({ ok: true }), { status: 200 });
let authNetworkError = false;
let authHandler = null;
globalThis.fetch = async (url, init = {}) => {
  const u = String(url);
  upstreamCalls.push({ url: u, method: init.method, headers: init.headers, body: init.body, signal: init.signal });
  if (u.includes('/auth/v1/user')) {
    if (authNetworkError) throw new Error('auth network includes secret-key-SENTINEL');
    if (authHandler) return authHandler(u, init);
    const auth = String((init.headers && init.headers.Authorization) || '');
    if (auth.includes('user-token-SENTINEL')) {
      return new Response(JSON.stringify({ email: 'admin@example.com' }), { status: 200 });
    }
    if (auth.includes('nonadmin-token-SENTINEL')) {
      return new Response(JSON.stringify({ email: 'someone@example.com' }), { status: 200 });
    }
    return new Response('{}', { status: 401 });
  }
  return upstreamHandler(url, init);
};

async function invoke(request, envOverride) {
  const res = await mod.onRequest({ request, env: envOverride || env });
  let parsed = null;
  const text = await res.text();
  try { parsed = JSON.parse(text); } catch (e) { parsed = text; }
  return { status: res.status, body: parsed, headers: res.headers, rawText: text };
}

function makeRequest({ method = 'POST', headers = {}, body } = {}) {
  const h = {
    'Content-Type': 'application/json',
    'Origin': 'https://example.test',
    'CF-Connecting-IP': '203.0.113.9',
    'User-Agent': 'm01-proxy-test',
    'X-Admin-Token': adminToken,
    ...headers,
  };
  const init = { method, headers: h };
  if (body !== undefined) {
    init.body = body;
    if (body instanceof ReadableStream) init.duplex = 'half';
  }
  return new Request('https://example.test/api/admin-rpc', init);
}

async function call({
  method = 'POST',
  origin = 'https://example.test',
  token = adminToken,
  bearer = '',
  body,
  envOverride,
  contentType = 'application/json',
  headersExtra = {},
  noBody = false,
} = {}) {
  const headers = {
    'Content-Type': contentType,
    'CF-Connecting-IP': '203.0.113.9',
    'User-Agent': 'm01-proxy-test',
    ...headersExtra,
  };
  if (origin) headers.Origin = origin;
  if (token) headers['X-Admin-Token'] = token;
  if (bearer) headers.Authorization = `Bearer ${bearer}`;
  let requestBody;
  if (method === 'POST' && !noBody) {
    requestBody = typeof body === 'string' ? body : JSON.stringify(body ?? {});
  }
  const request = new Request('https://example.test/api/admin-rpc', {
    method,
    headers,
    body: requestBody,
  });
  return invoke(request, envOverride);
}

const realSetTimeout = globalThis.setTimeout;
const realClearTimeout = globalThis.clearTimeout;

function withDeadline(promise, ms, label = 'offline test deadline exceeded') {
  return new Promise((resolve, reject) => {
    const timer = realSetTimeout(() => reject(new Error(label)), ms);
    Promise.resolve(promise).then(
      value => { realClearTimeout(timer); resolve(value); },
      err => { realClearTimeout(timer); reject(err); }
    );
  });
}

async function withShortTimeouts(fn) {
  globalThis.setTimeout = (cb, ms, ...args) => {
    const shortened = ms === 10000 ? 25 : (ms === 15000 ? 35 : ms);
    return realSetTimeout(cb, shortened, ...args);
  };
  try {
    return await withDeadline(fn(), 1000);
  } finally {
    globalThis.setTimeout = realSetTimeout;
  }
}

const results = [];
async function check(name, fn) {
  upstreamCalls = [];
  authNetworkError = false;
  authHandler = null;
  upstreamHandler = async () => new Response(JSON.stringify([{ id: 1 }]), { status: 200 });
  await fn();
  results.push(name);
}

await check('whitelist_37', async () => {
  assert.equal(mod.ADMIN_RPC_WHITELIST.length, 37);
  assert.equal(new Set(mod.ADMIN_RPC_WHITELIST).size, 37);
});

await check('method_405', async () => {
  const r = await call({ method: 'GET', body: null });
  assert.equal(r.status, 405);
});

await check('cross_origin_403', async () => {
  const r = await call({ origin: 'https://evil.example', body: { rpc: 'admin_get_feedbacks', params: {} } });
  assert.equal(r.status, 403);
  assert.equal(upstreamCalls.length, 0);
});

await check('missing_auth_401', async () => {
  const r = await call({ token: '', body: { rpc: 'admin_get_feedbacks', params: {} } });
  assert.equal(r.status, 401);
  assert.deepEqual(r.body, { error: 'unauthorized' });
  assert.equal(upstreamCalls.length, 0);
});

await check('wrong_token_401', async () => {
  const r = await call({ token: wrongToken, body: { rpc: 'admin_get_feedbacks', params: {} } });
  assert.equal(r.status, 401);
  assert.deepEqual(r.body, { error: 'unauthorized' });
  assert.equal(upstreamCalls.length, 0);
});

await check('expired_token_401', async () => {
  const r = await call({ token: expiredToken, body: { rpc: 'admin_get_feedbacks', params: {} } });
  assert.equal(r.status, 401);
  assert.deepEqual(r.body, { error: 'unauthorized' });
  assert.equal(upstreamCalls.length, 0);
});

await check('unknown_rpc_400', async () => {
  const r = await call({ body: { rpc: 'admin_exec_sql', params: {} } });
  assert.equal(r.status, 400);
  assert.equal(r.body.error, 'unknown rpc');
  assert.equal(upstreamCalls.length, 0);
});

await check('client_admin_key_forbidden_400', async () => {
  const r = await call({
    body: { rpc: 'admin_get_feedbacks', params: { p_admin_key: 'client-key-SENTINEL' } },
  });
  assert.equal(r.status, 400);
  assert.deepEqual(r.body, { error: 'invalid params' });
  assert.equal(upstreamCalls.length, 0);
  assert.ok(!r.rawText.includes('SENTINEL'));
});

await check('client_passcode_forbidden_400', async () => {
  const r = await call({
    body: { rpc: 'admin_get_pending_media_submissions', params: { p_passcode: 'client-pass-SENTINEL' } },
  });
  assert.equal(r.status, 400);
  assert.deepEqual(r.body, { error: 'invalid params' });
  assert.equal(upstreamCalls.length, 0);
  assert.ok(!r.rawText.includes('SENTINEL'));
});

await check('unknown_param_400', async () => {
  const r = await call({ body: { rpc: 'admin_get_feedbacks', params: { evil: 'x' } } });
  assert.equal(r.status, 400);
  assert.equal(r.body.error, 'invalid params');
  assert.equal(upstreamCalls.length, 0);
});

await check('invalid_enum_400', async () => {
  const r = await call({ body: { rpc: 'admin_list_show_demands', params: { p_tab: 'drop table' } } });
  assert.equal(r.status, 400);
  assert.equal(upstreamCalls.length, 0);
});

await check('missing_required_param_400', async () => {
  const r = await call({ body: { rpc: 'admin_review_show_demand', params: { p_id: 1 } } });
  assert.equal(r.status, 400);
  assert.equal(upstreamCalls.length, 0);
});

await check('success_passthrough_and_server_null_credential', async () => {
  const r = await call({
    body: {
      rpc: 'admin_list_show_demands',
      params: { p_tab: 'ALL', p_limit: '50' },
    },
  });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, [{ id: 1 }]);
  assert.ok(!r.rawText.includes('SENTINEL'));
  assert.equal(upstreamCalls.length, 1);
  assert.ok(upstreamCalls[0].signal instanceof AbortSignal);
  assert.match(upstreamCalls[0].url, /\/rest\/v1\/rpc\/admin_list_show_demands$/);
  assert.equal(upstreamCalls[0].headers['Authorization'], `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`);
  const sent = JSON.parse(upstreamCalls[0].body);
  assert.equal(sent.p_tab, 'all');
  assert.equal(sent.p_limit, 50);
  assert.equal(sent.p_admin_key, null);
  assert.ok(!upstreamCalls[0].body.includes(env.ADMIN_PASSWORD));
});

await check('inject_null_admin_key_and_passcode_without_admin_password_env', async () => {
  const noPassEnv = { ...env };
  delete noPassEnv.ADMIN_PASSWORD;
  for (const [rpc, credential] of [
    ['admin_get_feedbacks', 'p_admin_key'],
    ['admin_get_pending_endorsement_submissions', 'p_passcode'],
  ]) {
    upstreamCalls = [];
    const r = await call({ body: { rpc, params: {} }, envOverride: noPassEnv });
    assert.equal(r.status, 200, `${rpc} status ${r.rawText}`);
    assert.equal(upstreamCalls.length, 1);
    const sent = JSON.parse(upstreamCalls[0].body);
    assert.equal(sent[credential], null, `${rpc} ${credential} must be null`);
    assert.ok(!upstreamCalls[0].body.includes('db-admin-pass-SENTINEL'));
    assert.ok(!r.rawText.includes('SENTINEL'));
  }
});

await check('missing_supabase_config_500', async () => {
  for (const missingKey of ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY']) {
    upstreamCalls = [];
    const brokenEnv = { ...env };
    delete brokenEnv[missingKey];
    const r = await call({
      body: { rpc: 'admin_get_feedbacks', params: {} },
      envOverride: brokenEnv,
    });
    assert.equal(r.status, 500, missingKey);
    assert.deepEqual(r.body, { error: 'server not configured' });
    assert.equal(upstreamCalls.length, 0);
  }
  for (const emptyKey of ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY']) {
    upstreamCalls = [];
    const emptyEnv = { ...env, [emptyKey]: '   ' };
    const r = await call({
      body: { rpc: 'admin_get_feedbacks', params: {} },
      envOverride: emptyEnv,
    });
    assert.equal(r.status, 500, emptyKey);
    assert.deepEqual(r.body, { error: 'server not configured' });
    assert.equal(upstreamCalls.length, 0);
  }
});

await check('supabase_runtime_target_guard', async () => {
  // 合法组合：URL ref 与 JWT ref 均为测试项目，允许通过配置守卫。
  {
    upstreamCalls = [];
    const r = await call({ body: { rpc: 'admin_get_feedbacks', params: {} } });
    assert.equal(r.status, 200);
    assert.equal(upstreamCalls.length, 1);
    assert.match(upstreamCalls[0].url, new RegExp(`^https://${TEST_PROJECT_REF}\\.supabase\\.co/rest/v1/rpc/admin_get_feedbacks$`));
    assert.equal(upstreamCalls[0].headers['apikey'], env.SUPABASE_SERVICE_ROLE_KEY);
    assert.equal(upstreamCalls[0].headers['Authorization'], `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`);
    assert.ok(!r.rawText.includes('service-key-SENTINEL'));
    assert.ok(!r.rawText.includes(env.SUPABASE_SERVICE_ROLE_KEY));
  }
  {
    upstreamCalls = [];
    const r = await call({
      body: { rpc: 'admin_get_feedbacks', params: {} },
      envOverride: { ...env, SUPABASE_URL: `https://${TEST_PROJECT_REF}.supabase.co/` },
    });
    assert.equal(r.status, 200);
    assert.equal(upstreamCalls.length, 1);
    assert.match(upstreamCalls[0].url, new RegExp(`^https://${TEST_PROJECT_REF}\\.supabase\\.co/rest/v1/rpc/admin_get_feedbacks$`));
    assert.match(String(upstreamCalls[0].headers.Authorization), /^Bearer /);
  }

  const failureCases = [];
  const badUrl = (name, url) => failureCases.push([name, { ...env, SUPABASE_URL: url }]);
  const badJwt = (name, token) => failureCases.push([name, { ...env, SUPABASE_SERVICE_ROLE_KEY: token }]);

  // URL 格式错误 / 非测试项目 / 非法路径或协议。
  badUrl('url_invalid', 'not-a-url');
  badUrl('url_http', `http://${TEST_PROJECT_REF}.supabase.co`);
  badUrl('url_other_host', 'https://example.com');
  badUrl('url_extra_path', `https://${TEST_PROJECT_REF}.supabase.co/rest/v1`);
  badUrl('url_other_project', 'https://abcdefghijklmnopqrst.supabase.co');
  failureCases.push(['url_and_jwt_other_project_consistent', {
    ...env,
    SUPABASE_URL: 'https://abcdefghijklmnopqrst.supabase.co',
    SUPABASE_SERVICE_ROLE_KEY: makeServiceJwt({ role: 'service_role', ref: 'abcdefghijklmnopqrst' }),
  }]);

  // URL 与 JWT ref 不一致（URL 为测试项目，JWT 为另一个合法长度 ref）。
  badJwt('jwt_ref_mismatch', makeServiceJwt({ role: 'service_role', ref: 'abcdefghijklmnopqrst' }));
  // JWT role 不是 service_role。
  badJwt('jwt_role_not_service', makeServiceJwt({ role: 'anon', ref: TEST_PROJECT_REF }));
  badJwt('jwt_role_authenticated', makeServiceJwt({ role: 'authenticated', ref: TEST_PROJECT_REF }));
  // JWT 缺少 ref。
  badJwt('jwt_missing_ref', makeServiceJwt({ role: 'service_role' }));
  badJwt('jwt_empty_ref', makeServiceJwt({ role: 'service_role', ref: '' }));
  badJwt('jwt_non_string_ref', makeServiceJwt({ role: 'service_role', ref: [TEST_PROJECT_REF] }));
  // JWT 格式错误。
  badJwt('jwt_malformed', 'not-a-jwt');
  badJwt('jwt_two_parts', `${jwtHeader}.${b64url(JSON.stringify({ role: 'service_role', ref: TEST_PROJECT_REF }))}`);
  badJwt('jwt_bad_payload_base64', `${jwtHeader}.%%%.signature`);
  badJwt('jwt_bad_header_json', `${b64url('not-json')}.${b64url(JSON.stringify({ role: 'service_role', ref: TEST_PROJECT_REF }))}.signature`);

  for (const [name, badEnv] of failureCases) {
    upstreamCalls = [];
    const r = await call({
      body: { rpc: 'admin_get_feedbacks', params: {} },
      envOverride: badEnv,
    });
    assert.equal(r.status, 500, `${name} status=${r.status}`);
    assert.deepEqual(r.body, { error: 'server not configured' }, name);
    assert.equal(upstreamCalls.length, 0, `${name} must not call Supabase`);
    assert.ok(!r.rawText.includes('SENTINEL'), `${name} response leak`);
    assert.ok(!r.rawText.includes(env.SUPABASE_SERVICE_ROLE_KEY.split('.')[1]), `${name} jwt payload leak`);
  }
});

await check('all_37_rpcs_route_params_and_no_browser_key', async () => {
  const sampleUuid = '123e4567-e89b-42d3-a456-426614174000';
  const checkinBase = {
    p_city: '上海',
    p_members: ['ONER全员'],
    p_category: '🍜 餐厅美食',
    p_spot_name: '测试餐厅',
    p_note: '',
    p_proof_data: 'https://example.test/proof.jpg',
  };
  const chantBase = {
    p_title: '测试应援词',
    p_category: 'ONER团歌',
    p_content: '测试正文',
    p_album: null,
    p_video_url: null,
    p_audio_url: null,
    p_submitter_nickname: null,
  };
  const brandBase = {
    p_brand_name: '测试品牌',
    p_title: '品牌挚友',
    p_artist: 'ONER全员',
    p_is_active: true,
    p_period_text: null,
    p_note: null,
    p_official_url: 'https://example.test/official',
    p_announce_date: '2027-01-02',
    p_poster_url: 'https://example.test/poster.jpg',
  };
  const samples = {
    admin_get_feedbacks: {},
    admin_mark_feedback_read: { p_id: 'fb-1' },
    admin_delete_feedback: { p_id: 'fb-1' },
    admin_reply_feedback: { p_id: 'fb-1', p_reply: 'ok' },
    admin_toggle_feedback_public: { p_id: 'fb-1', p_is_public: true },
    admin_list_show_demands: { p_tab: 'pending', p_limit: 100 },
    admin_review_show_demand: { p_id: 1, p_action: 'approve', p_reason: '' },
    admin_delete_show_demand: { p_id: 1 },
    admin_ban_show_demand_device: { p_device_id: 'dev-1', p_reason: 'x' },
    admin_unban_show_demand_device: { p_device_id: 'dev-1' },
    admin_set_show_demand_trial: { p_open: false },
    admin_list_out_items: { p_tab: 'pending', p_limit: 100 },
    admin_review_out_item: { p_id: 1, p_action: 'hide', p_reason: 'x' },
    admin_delete_out_item: { p_id: 1 },
    admin_list_wall_entries: { p_tab: 'pending', p_limit: 100 },
    admin_review_wall_entry: { p_id: 1, p_action: 'publish', p_note: '' },
    admin_list_wall_appeals: {},
    admin_resolve_wall_appeal: { p_id: 1, p_action: 'remove', p_reason: 'x' },
    admin_get_pending_checkin_spots: {},
    admin_review_checkin_spot: { p_id: sampleUuid, p_action: 'approve' },
    admin_create_checkin_spot: { ...checkinBase, p_device_id: 'dev-1' },
    admin_update_checkin_spot: { p_id: sampleUuid, ...checkinBase },
    admin_create_fan_chant: chantBase,
    admin_update_fan_chant: { p_id: sampleUuid, ...chantBase, p_update_submitter: true },
    admin_delete_fan_chant: { p_id: sampleUuid },
    admin_clear_security_votes: { p_show_id: 'show-1', p_tag: null },
    admin_delete_ticket_seat: { p_id: sampleUuid },
    admin_create_brand_endorsement: brandBase,
    admin_update_brand_endorsement: { p_id: sampleUuid, ...brandBase },
    admin_set_brand_endorsement_status: { p_id: sampleUuid, p_is_active: false },
    admin_delete_brand_endorsement: { p_id: sampleUuid },
    admin_import_brand_endorsements: {
      p_rows: [{
        brand_name: '测试品牌',
        title: '品牌挚友',
        artist: 'ONER全员',
        is_active: true,
        period_text: null,
        note: null,
        official_url: 'https://example.test/official',
        announce_date: '2027-01-02',
        poster_url: 'https://example.test/poster.jpg',
      }],
    },
    admin_set_brand_gallery: {
      p_id: sampleUuid,
      p_poster_urls: ['https://example.test/a.jpg'],
      p_coop_year: 2027,
    },
    admin_get_pending_endorsement_submissions: {},
    admin_review_endorsement_submission: { p_id: sampleUuid, p_action: 'approve' },
    admin_get_pending_media_submissions: {},
    admin_review_media_submission: { p_id: sampleUuid, p_action: 'reject' },
  };
  const passcodeRpcs = new Set([
    'admin_get_pending_endorsement_submissions',
    'admin_review_endorsement_submission',
    'admin_get_pending_media_submissions',
    'admin_review_media_submission',
  ]);
  assert.deepEqual(Object.keys(samples).sort(), [...mod.ADMIN_RPC_WHITELIST].sort());
  for (const [rpc, params] of Object.entries(samples)) {
    upstreamCalls = [];
    const r = await call({ body: { rpc, params } });
    assert.equal(r.status, 200, `${rpc} status ${r.rawText}`);
    assert.equal(upstreamCalls.length, 1, `${rpc} upstream calls`);
    assert.ok(upstreamCalls[0].url.endsWith(`/rest/v1/rpc/${rpc}`), `${rpc} url`);
    const sent = JSON.parse(upstreamCalls[0].body);
    const credential = passcodeRpcs.has(rpc) ? 'p_passcode' : 'p_admin_key';
    const otherCredential = credential === 'p_passcode' ? 'p_admin_key' : 'p_passcode';
    assert.equal(sent[credential], null, `${rpc} server ${credential} must be null`);
    assert.ok(!upstreamCalls[0].body.includes('db-admin-pass-SENTINEL'), `${rpc} must not send ADMIN_PASSWORD`);
    assert.equal(Object.prototype.hasOwnProperty.call(sent, otherCredential), false, `${rpc} no ${otherCredential}`);
    assert.deepEqual(
      Object.keys(sent).filter(k => k !== credential).sort(),
      Object.keys(params).sort(),
      `${rpc} params`
    );
    assert.ok(!r.rawText.includes('SENTINEL'), `${rpc} response leak`);

    for (const forbiddenKey of ['p_admin_key', 'p_passcode']) {
      upstreamCalls = [];
      const rejected = await call({ body: { rpc, params: { ...params, [forbiddenKey]: 'client-key-SENTINEL' } } });
      assert.equal(rejected.status, 400, `${rpc} rejects browser ${forbiddenKey}`);
      assert.equal(upstreamCalls.length, 0, `${rpc} no upstream on browser ${forbiddenKey}`);
      assert.ok(!rejected.rawText.includes('SENTINEL'), `${rpc} reject leak`);
    }
  }
});

await check('new_rpc_validation_edges', async () => {
  const sampleUuid = '123e4567-e89b-42d3-a456-426614174000';
  const invalidCases = [
    ['admin_review_checkin_spot', { p_id: 'not-a-uuid', p_action: 'approve' }],
    ['admin_review_checkin_spot', { p_id: sampleUuid, p_action: 'invalid' }],
    ['admin_create_checkin_spot', { p_city: '上海', p_members: ['非法成员'], p_category: '🍜 餐厅美食', p_spot_name: '店', p_note: '', p_proof_data: 'https://example.test/a.jpg', p_device_id: 'd' }],
    ['admin_create_checkin_spot', { p_city: '上海', p_members: ['ONER全员'], p_category: 'invalid', p_spot_name: '店', p_note: '', p_proof_data: 'https://example.test/a.jpg', p_device_id: 'd' }],
    ['admin_create_checkin_spot', { p_city: '上海', p_members: ['ONER全员'], p_category: '🍜 餐厅美食', p_spot_name: '店', p_note: 'x'.repeat(601), p_proof_data: 'https://example.test/a.jpg', p_device_id: 'd' }],
    ['admin_create_fan_chant', { p_title: 'a', p_category: 'ONER全员', p_content: 'x' }],
    ['admin_create_fan_chant', { p_title: 'a', p_category: 'ONER团歌', p_content: 'x', p_update_submitter: true }],
    ['admin_update_fan_chant', { p_id: sampleUuid, p_title: 'a', p_category: 'ONER团歌', p_content: 'x', p_update_submitter: 'yes' }],
    ['admin_create_fan_chant', { p_title: 'a', p_category: 'ONER团歌', p_content: 'x'.repeat(12001) }],
    ['admin_create_brand_endorsement', { p_brand_name: 'a', p_artist: '木子洋、灵超' }],
    ['admin_create_brand_endorsement', { p_brand_name: 'a', p_official_url: 'ftp://example.test' }],
    ['admin_create_brand_endorsement', { p_brand_name: 'a', p_announce_date: '2027-02-30' }],
    ['admin_create_brand_endorsement', { p_brand_name: 'a', p_poster_url: 'javascript:alert(1)' }],
    ['admin_import_brand_endorsements', { p_rows: [{ brand_name: 'a', extra: 'x' }] }],
    ['admin_set_brand_gallery', { p_id: sampleUuid, p_poster_urls: Array.from({ length: 10 }, () => 'https://example.test/a.jpg') }],
    ['admin_set_brand_gallery', { p_id: sampleUuid, p_coop_year: 1999 }],
    ['admin_review_media_submission', { p_id: sampleUuid, p_action: 'delete' }],
  ];
  for (const [rpc, params] of invalidCases) {
    upstreamCalls = [];
    const r = await call({ body: { rpc, params } });
    assert.equal(r.status, 400, `${rpc} should reject ${JSON.stringify(params).slice(0, 120)}`);
    assert.equal(upstreamCalls.length, 0);
    assert.ok(!r.rawText.includes('SENTINEL'));
  }

  // 大小写敏感枚举与真实日期应被正常接受
  const okCases = [
    ['admin_create_checkin_spot', { p_city: '上海', p_members: ['ONER全员'], p_category: '☕ 咖啡甜品', p_spot_name: '店', p_note: '', p_proof_data: 'https://example.test/a.jpg', p_device_id: 'd' }],
    ['admin_create_fan_chant', { p_title: 'a', p_category: 'ONER团歌', p_content: 'x', p_album: '', p_video_url: '', p_audio_url: '', p_submitter_nickname: '' }],
    ['admin_update_fan_chant', { p_id: sampleUuid, p_title: 'a', p_category: 'ONER团歌', p_content: 'x', p_submitter_nickname: '', p_update_submitter: true }],
    ['admin_create_brand_endorsement', { p_brand_name: 'a', p_artist: 'ONER全员', p_announce_date: '2024-02-29', p_poster_url: 'data:image/png;base64,AAAA' }],
    ['admin_set_brand_gallery', { p_id: sampleUuid, p_poster_urls: [], p_coop_year: null }],
  ];
  for (const [rpc, params] of okCases) {
    upstreamCalls = [];
    const r = await call({ body: { rpc, params } });
    assert.equal(r.status, 200, `${rpc} should accept valid case ${r.rawText}`);
    assert.equal(upstreamCalls.length, 1);
  }
});

await check('feedback_params_validate', async () => {
  const r = await call({
    body: { rpc: 'admin_reply_feedback', params: { p_id: 'fb-1', p_reply: 'x'.repeat(2001) } },
  });
  assert.equal(r.status, 400);
  const r2 = await call({
    body: { rpc: 'admin_reply_feedback', params: { p_id: 'fb-1', p_reply: 'x'.repeat(2000) } },
  });
  assert.equal(r2.status, 200);
});

await check('upstream_400_error_sanitized', async () => {
  upstreamHandler = async () => new Response(JSON.stringify({
    message: 'relation "secret_table" does not exist; pass db-admin-pass-SENTINEL',
    details: 'DETAIL-SENSITIVE service-key-SENTINEL',
    hint: 'HINT-SENSITIVE',
    code: 'P0001',
  }), { status: 400 });
  const r = await call({ body: { rpc: 'admin_list_out_items', params: {} } });
  assert.equal(r.status, 400);
  assert.deepEqual(r.body, { error: 'request rejected' });
  assert.ok(!r.rawText.includes('SENTINEL'));
  assert.ok(!r.rawText.includes('secret_table'));
});

await check('safe_business_error_whitelist_passthrough', async () => {
  const uuid = '123e4567-e89b-42d3-a456-426614174000';
  // 精确命中业务码 + 22023 时保留安全业务文本
  upstreamHandler = async () => new Response(JSON.stringify({
    message: 'note_too_long', details: 'DETAIL-SENSITIVE', hint: 'HINT-SENSITIVE', code: '22023',
  }), { status: 400 });
  let r = await call({
    body: {
      rpc: 'admin_update_checkin_spot',
      params: {
        p_id: uuid, p_city: '上海', p_members: ['ONER全员'], p_category: '🍜 餐厅美食',
        p_spot_name: '测试店', p_note: '长文本', p_proof_data: '',
      },
    },
  });
  assert.equal(r.status, 400);
  assert.deepEqual(r.body, { error: 'note_too_long' });
  assert.ok(!r.rawText.includes('SENSITIVE'));

  // P0002 的固定业务文本允许透传
  upstreamHandler = async () => new Response(JSON.stringify({
    message: 'pending submission not found', details: 'DETAIL-SENSITIVE', code: 'P0002',
  }), { status: 400 });
  r = await call({
    body: {
      rpc: 'admin_review_endorsement_submission',
      params: { p_id: uuid, p_action: 'approve' },
    },
  });
  assert.equal(r.status, 400);
  assert.deepEqual(r.body, { error: 'pending submission not found' });

  // 文本命中但 SQLSTATE 不是受控业务码，仍不回显
  upstreamHandler = async () => new Response(JSON.stringify({
    message: 'note_too_long', code: 'P0001',
  }), { status: 400 });
  r = await call({
    body: {
      rpc: 'admin_update_checkin_spot',
      params: {
        p_id: uuid, p_city: '上海', p_members: ['ONER全员'], p_category: '🍜 餐厅美食',
        p_spot_name: '测试店', p_note: '长文本', p_proof_data: '',
      },
    },
  });
  assert.equal(r.status, 400);
  assert.deepEqual(r.body, { error: 'request rejected' });

  // 动态拼接/含敏感信息的文本绝不透传
  upstreamHandler = async () => new Response(JSON.stringify({
    message: 'note_too_long; relation secret_table does not exist', code: '22023',
  }), { status: 400 });
  r = await call({
    body: {
      rpc: 'admin_update_checkin_spot',
      params: {
        p_id: uuid, p_city: '上海', p_members: ['ONER全员'], p_category: '🍜 餐厅美食',
        p_spot_name: '测试店', p_note: '长文本', p_proof_data: '',
      },
    },
  });
  assert.equal(r.status, 400);
  assert.deepEqual(r.body, { error: 'request rejected' });
  assert.ok(!r.rawText.includes('secret_table'));
});

await check('upstream_403_permission_denied_not_401', async () => {
  upstreamHandler = async () => new Response(JSON.stringify({
    message: 'permission denied for function admin_get_feedbacks; DETAIL-SENSITIVE',
    details: 'DETAIL-SENSITIVE service-key-SENTINEL',
    hint: 'HINT-SENSITIVE',
    code: '42501',
  }), { status: 403 });
  const r = await call({ body: { rpc: 'admin_get_feedbacks', params: {} } });
  assert.equal(r.status, 502);
  assert.deepEqual(r.body, { error: 'upstream permission denied' });
  assert.ok(!r.rawText.includes('SENTINEL'));
  assert.ok(!r.rawText.includes('secret'));
});

await check('upstream_42501_permission_denied_not_401', async () => {
  upstreamHandler = async () => new Response(JSON.stringify({
    message: 'permission denied for table site_feedback',
    code: '42501',
  }), { status: 400 });
  const r = await call({ body: { rpc: 'admin_get_feedbacks', params: {} } });
  assert.equal(r.status, 502);
  assert.deepEqual(r.body, { error: 'upstream permission denied' });
});

await check('upstream_28000_admin_config_mismatch_not_401', async () => {
  upstreamHandler = async () => new Response(JSON.stringify({
    message: 'Unauthorized: invalid admin password',
    details: 'DETAIL-SENSITIVE',
    code: '28000',
  }), { status: 400 });
  const r = await call({ body: { rpc: 'admin_get_feedbacks', params: {} } });
  assert.equal(r.status, 502);
  assert.deepEqual(r.body, { error: 'upstream admin config mismatch' });
  assert.ok(!r.rawText.includes('SENTINEL'));
  assert.ok(!r.rawText.includes('Unauthorized'));
});

await check('upstream_401_service_auth_failed_not_admin_401', async () => {
  upstreamHandler = async () => new Response(JSON.stringify({
    message: 'Invalid API key service-key-SENTINEL',
    code: 'PGRST301',
  }), { status: 401 });
  const r = await call({ body: { rpc: 'admin_get_feedbacks', params: {} } });
  assert.equal(r.status, 502);
  assert.deepEqual(r.body, { error: 'upstream auth failed' });
  assert.ok(!r.rawText.includes('SENTINEL'));
});

await check('upstream_network_502', async () => {
  upstreamHandler = async () => { throw new Error('network includes secret-key-SENTINEL'); };
  const r = await call({ body: { rpc: 'admin_get_feedbacks', params: {} } });
  assert.equal(r.status, 502);
  assert.deepEqual(r.body, { error: 'upstream unavailable' });
});

await check('email_session_auth', async () => {
  const r = await call({
    token: '',
    bearer: 'user-token-SENTINEL',
    body: { rpc: 'admin_get_feedbacks', params: {} },
  });
  assert.equal(r.status, 200);
  const authCall = upstreamCalls.find(x => x.url.includes('/auth/v1/user'));
  assert.ok(authCall);
  assert.equal(authCall.headers.Authorization, 'Bearer user-token-SENTINEL');
  const rpcCall = upstreamCalls.find(x => x.url.includes('/rest/v1/rpc/admin_get_feedbacks'));
  assert.ok(rpcCall);
  const successLog = logs[logs.length - 1];
  assert.ok(successLog.includes('"via":"email"'));
});

await check('nonadmin_email_403', async () => {
  const r = await call({
    token: '',
    bearer: 'nonadmin-token-SENTINEL',
    body: { rpc: 'admin_get_feedbacks', params: {} },
  });
  assert.equal(r.status, 403);
});

await check('strict_content_type_415', async () => {
  const r = await call({
    contentType: 'text/plain; application/json',
    body: { rpc: 'admin_get_feedbacks', params: {} },
  });
  assert.equal(r.status, 415);
  assert.deepEqual(r.body, { error: 'unsupported media type' });
  assert.equal(upstreamCalls.length, 0);
});

await check('reject_extra_top_level_field_400', async () => {
  const r = await call({
    body: { rpc: 'admin_get_feedbacks', params: {}, admin_key: 'client-key-SENTINEL' },
  });
  assert.equal(r.status, 400);
  assert.deepEqual(r.body, { error: 'invalid request' });
  assert.equal(upstreamCalls.length, 0);
  assert.ok(!r.rawText.includes('SENTINEL'));
});

await check('body_size_limit_413', async () => {
  const huge = JSON.stringify({
    rpc: 'admin_reply_feedback',
    params: { p_id: 'fb-1', p_reply: 'x'.repeat(70000) },
  });
  assert.ok(Buffer.byteLength(huge, 'utf8') > 64 * 1024);
  const r = await call({ body: huge });
  assert.equal(r.status, 413);
  assert.deepEqual(r.body, { error: 'payload too large' });
  assert.equal(upstreamCalls.length, 0);
  assert.ok(logs[logs.length - 1].includes('"reason":"rpc_body_size"'));
});

await check('rpc_body_limits_per_rpc', async () => {
  const sampleUuid = '123e4567-e89b-42d3-a456-426614174000';
  // 打卡：128 KiB 上限，约 110 KiB 证明图应通过，>128 KiB 应 413
  const checkinPass = JSON.stringify({
    rpc: 'admin_create_checkin_spot',
    params: {
      p_city: '上海', p_members: ['ONER全员'], p_category: '🍜 餐厅美食',
      p_spot_name: '店', p_note: '', p_proof_data: 'data:image/jpeg;base64,' + 'A'.repeat(110000),
      p_device_id: 'd',
    },
  });
  let r = await call({ body: checkinPass });
  assert.equal(r.status, 200);
  assert.ok(Buffer.byteLength(checkinPass, 'utf8') < 128 * 1024);
  const checkinFail = JSON.stringify({
    rpc: 'admin_create_checkin_spot',
    params: {
      p_city: '上海', p_members: ['ONER全员'], p_category: '🍜 餐厅美食',
      p_spot_name: '店', p_note: '', p_proof_data: 'data:image/jpeg;base64,' + 'A'.repeat(140000),
      p_device_id: 'd',
    },
  });
  upstreamCalls = [];
  r = await call({ body: checkinFail });
  assert.equal(r.status, 413);
  assert.equal(upstreamCalls.length, 0);

  // 商务创建/图集：256 KiB 上限
  const brandPass = JSON.stringify({
    rpc: 'admin_create_brand_endorsement',
    params: { p_brand_name: '品牌', p_poster_url: 'data:image/png;base64,' + 'A'.repeat(200000) },
  });
  r = await call({ body: brandPass });
  assert.equal(r.status, 200);
  const brandFail = JSON.stringify({
    rpc: 'admin_create_brand_endorsement',
    params: { p_brand_name: '品牌', p_poster_url: 'data:image/png;base64,' + 'A'.repeat(270000) },
  });
  upstreamCalls = [];
  r = await call({ body: brandFail });
  assert.equal(r.status, 413);
  assert.equal(upstreamCalls.length, 0);

  // 商务批量导入：512 KiB 上限
  const row = poster => ({
    brand_name: '品牌', title: '头衔', artist: 'ONER全员', is_active: true,
    official_url: 'https://example.test', announce_date: '2027-01-02', poster_url: poster,
  });
  const importPass = JSON.stringify({
    rpc: 'admin_import_brand_endorsements',
    params: { p_rows: [row('data:image/png;base64,' + 'A'.repeat(240000)), row('https://example.test/p.jpg')] },
  });
  r = await call({ body: importPass });
  assert.equal(r.status, 200);
  const importFail = JSON.stringify({
    rpc: 'admin_import_brand_endorsements',
    params: { p_rows: [row('data:image/png;base64,' + 'A'.repeat(270000)), row('data:image/png;base64,' + 'A'.repeat(270000))] },
  });
  assert.ok(Buffer.byteLength(importFail, 'utf8') > 512 * 1024);
  upstreamCalls = [];
  r = await call({ body: importFail });
  assert.equal(r.status, 413);
  assert.equal(upstreamCalls.length, 0);
});

await check('body_size_precheck_cancels_request_body', async () => {
  let cancelCalls = 0;
  const stream = new ReadableStream({
    pull() { return new Promise(() => {}); },
    cancel() { cancelCalls += 1; },
  });
  const req = makeRequest({
    headers: { 'Content-Length': String(1024 * 1024 + 1) },
    body: stream,
  });
  const r = await invoke(req);
  assert.equal(r.status, 413);
  assert.deepEqual(r.body, { error: 'payload too large' });
  assert.equal(cancelCalls, 1);
  assert.equal(upstreamCalls.length, 0);
});

await check('forged_small_content_length_stream_over_limit_cancels', async () => {
  let cancelCalls = 0;
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode(
        '{"rpc":"admin_get_feedbacks","params":{},"pad":"' + 'x'.repeat(1024 * 1024 + 100) + '"}'
      ));
    },
    cancel() { cancelCalls += 1; },
  });
  const req = makeRequest({
    headers: { 'Content-Length': '10' },
    body: stream,
  });
  assert.equal(req.headers.get('Content-Length'), '10');
  const r = await invoke(req);
  assert.equal(r.status, 413);
  assert.deepEqual(r.body, { error: 'payload too large' });
  assert.equal(cancelCalls, 1);
  assert.equal(upstreamCalls.length, 0);
});

await check('stream_without_content_length_per_rpc_limit', async () => {
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode(JSON.stringify({
        rpc: 'admin_reply_feedback',
        params: { p_id: 'fb-1', p_reply: 'x'.repeat(70000) },
      })));
      controller.close();
    },
  });
  const req = makeRequest({ body: stream });
  assert.equal(req.headers.get('Content-Length'), null);
  const r = await invoke(req);
  assert.equal(r.status, 413);
  assert.deepEqual(r.body, { error: 'payload too large' });
  assert.equal(upstreamCalls.length, 0);
});

await check('request_body_read_error_safe_json_400', async () => {
  const stream = new ReadableStream({
    pull(controller) { controller.error(new Error('body read failed SENTINEL')); },
  });
  const req = makeRequest({ body: stream });
  const r = await invoke(req);
  assert.equal(r.status, 400);
  assert.deepEqual(r.body, { error: 'invalid body' });
  assert.ok(!r.rawText.includes('SENTINEL'));
  assert.equal(upstreamCalls.length, 0);
});

await check('empty_body_400_invalid_json', async () => {
  const r = await call({ noBody: true });
  assert.equal(r.status, 400);
  assert.deepEqual(r.body, { error: 'invalid json' });
  assert.equal(upstreamCalls.length, 0);
});

await check('invalid_content_length_400', async () => {
  let cancelCalls = 0;
  const stream = new ReadableStream({
    pull() { return new Promise(() => {}); },
    cancel() { cancelCalls += 1; },
  });
  const req = makeRequest({
    headers: { 'Content-Length': '12x' },
    body: stream,
  });
  const r = await invoke(req);
  assert.equal(r.status, 400);
  assert.deepEqual(r.body, { error: 'invalid body' });
  assert.equal(cancelCalls, 1);
  assert.equal(upstreamCalls.length, 0);
});

await check('upstream_fetch_aborted_on_timeout', async () => {
  let seenSignal = null;
  let aborted = false;
  upstreamHandler = (url, init) => {
    seenSignal = init.signal;
    return new Promise((_, reject) => {
      const onAbort = () => {
        aborted = true;
        reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
      };
      if (init.signal.aborted) onAbort();
      else init.signal.addEventListener('abort', onAbort, { once: true });
    });
  };
  const r = await withShortTimeouts(() => call({
    body: { rpc: 'admin_get_feedbacks', params: {} },
  }));
  assert.equal(r.status, 502);
  assert.deepEqual(r.body, { error: 'upstream unavailable' });
  assert.ok(seenSignal instanceof AbortSignal);
  assert.equal(seenSignal.aborted, true);
  assert.equal(aborted, true);
  assert.ok(logs[logs.length - 1].includes('"reason":"timeout"'));
});

await check('upstream_body_hang_timeout_aborts_and_returns_safe_json', async () => {
  let seenSignal = null;
  upstreamHandler = (url, init) => {
    seenSignal = init.signal;
    const response = {
      ok: true,
      status: 200,
      text: () => new Promise((_, reject) => {
        const onAbort = () => reject(Object.assign(new Error('body aborted SENTINEL'), { name: 'AbortError' }));
        if (init.signal.aborted) onAbort();
        else init.signal.addEventListener('abort', onAbort, { once: true });
      }),
    };
    return Promise.resolve(response);
  };
  const r = await withShortTimeouts(() => call({
    body: { rpc: 'admin_get_feedbacks', params: {} },
  }));
  assert.equal(r.status, 502);
  assert.deepEqual(r.body, { error: 'upstream unavailable' });
  assert.ok(!r.rawText.includes('SENTINEL'));
  assert.ok(seenSignal instanceof AbortSignal);
  assert.equal(seenSignal.aborted, true);
  assert.ok(logs[logs.length - 1].includes('"reason":"timeout"'));
});

await check('upstream_body_read_error_safe_json_502', async () => {
  upstreamHandler = async () => ({
    ok: true,
    status: 200,
    text: async () => { throw new Error('body read failed SENTINEL'); },
  });
  const r = await call({ body: { rpc: 'admin_get_feedbacks', params: {} } });
  assert.equal(r.status, 502);
  assert.deepEqual(r.body, { error: 'upstream unavailable' });
  assert.ok(!r.rawText.includes('SENTINEL'));
  assert.ok(logs[logs.length - 1].includes('"reason":"network"'));
});

await check('auth_fetch_aborted_on_timeout', async () => {
  let seenSignal = null;
  authHandler = (url, init) => {
    seenSignal = init.signal;
    return new Promise((_, reject) => {
      const onAbort = () => reject(Object.assign(new Error('auth aborted SENTINEL'), { name: 'AbortError' }));
      if (init.signal && init.signal.aborted) onAbort();
      else if (init.signal) init.signal.addEventListener('abort', onAbort, { once: true });
    });
  };
  const r = await withShortTimeouts(() => call({
    token: '',
    bearer: 'user-token-SENTINEL',
    body: { rpc: 'admin_get_feedbacks', params: {} },
  }));
  assert.equal(r.status, 502);
  assert.deepEqual(r.body, { error: 'upstream unavailable' });
  assert.ok(seenSignal instanceof AbortSignal);
  assert.equal(seenSignal.aborted, true);
  assert.ok(!r.rawText.includes('SENTINEL'));
});

await check('auth_network_exception_safe_json_502', async () => {
  authNetworkError = true;
  const r = await call({
    token: '',
    bearer: 'user-token-SENTINEL',
    body: { rpc: 'admin_get_feedbacks', params: {} },
  });
  assert.equal(r.status, 502);
  assert.deepEqual(r.body, { error: 'upstream unavailable' });
  assert.ok(!r.rawText.includes('SENTINEL'));
});

await check('delete_ticket_seat_p0001_narrow_mapping', async () => {
  const sampleUuid = '123e4567-e89b-42d3-a456-426614174000';
  // Unauthorized -> 受控 502
  upstreamHandler = async () => new Response(JSON.stringify({
    message: 'Unauthorized', code: 'P0001', details: 'SENSITIVE',
  }), { status: 400 });
  let r = await call({ body: { rpc: 'admin_delete_ticket_seat', params: { p_id: sampleUuid } } });
  assert.equal(r.status, 502);
  assert.deepEqual(r.body, { error: 'upstream admin config mismatch' });
  assert.ok(!r.rawText.includes('SENSITIVE'));

  // security_admin_config 未初始化 -> 受控 502
  upstreamHandler = async () => new Response(JSON.stringify({
    message: 'security_admin_config 未初始化，请先执行安检投票管理员口令 SQL', code: 'P0001',
  }), { status: 400 });
  r = await call({ body: { rpc: 'admin_delete_ticket_seat', params: { p_id: sampleUuid } } });
  assert.equal(r.status, 502);
  assert.deepEqual(r.body, { error: 'upstream admin config missing' });

  // 其他 P0001 仍是 400，不泄露原始 message
  upstreamHandler = async () => new Response(JSON.stringify({
    message: 'some other database error SENSITIVE', code: 'P0001',
  }), { status: 400 });
  r = await call({ body: { rpc: 'admin_delete_ticket_seat', params: { p_id: sampleUuid } } });
  assert.equal(r.status, 400);
  assert.deepEqual(r.body, { error: 'request rejected' });
  assert.ok(!r.rawText.includes('SENSITIVE'));

  // 其他 RPC 的 P0001 Unauthorized 不得误判为管理员配置 502
  upstreamHandler = async () => new Response(JSON.stringify({
    message: 'Unauthorized', code: 'P0001',
  }), { status: 400 });
  r = await call({ body: { rpc: 'admin_get_feedbacks', params: {} } });
  assert.equal(r.status, 400);
  assert.deepEqual(r.body, { error: 'request rejected' });
});

await check('logs_never_contain_secrets_or_params', async () => {
  const joined = logs.join('\n');
  assert.ok(!joined.includes(env.SUPABASE_SERVICE_ROLE_KEY), 'log leaked full service role key');
  assert.ok(!joined.includes(env.SUPABASE_SERVICE_ROLE_KEY.split('.')[1]), 'log leaked service role jwt payload');
  assert.ok(!joined.includes(adminToken), 'log leaked admin token');
  for (const forbidden of [
    'SENTINEL',
    'db-admin-pass',
    'service-key',
    'session-secret',
    'client-key',
    'client-pass',
    'user-token',
    'p_admin_key',
    'p_passcode',
    'secret_table',
    'DETAIL-SENSITIVE',
    'HINT-SENSITIVE',
  ]) {
    assert.ok(!joined.includes(forbidden), `log leaked: ${forbidden}`);
  }
});

console.log = origLog;
fs.rmSync(tmp, { recursive: true, force: true });
console.log(`PASS ${results.length}/${results.length}: ${results.join(', ')}`);
