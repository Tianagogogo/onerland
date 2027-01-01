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

const env = {
  SUPABASE_URL: 'https://mock.supabase.invalid',
  SUPABASE_SERVICE_ROLE_KEY: 'service-key-SENTINEL',
  ADMIN_PASSWORD: 'db-admin-pass-SENTINEL',
  ADMIN_SESSION_SECRET: 'session-secret-SENTINEL',
  ADMIN_EMAIL: 'admin@example.com',
};
const b64url = (buf) => Buffer.from(buf).toString('base64url');
const now = Math.floor(Date.now() / 1000);
const payload = b64url(JSON.stringify({ v: 1, scope: 'admin', iat: now, exp: now + 3600 }));
const signature = crypto.createHmac('sha256', env.ADMIN_SESSION_SECRET).update(payload).digest('base64url');
const adminToken = `${payload}.${signature}`;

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

await check('whitelist_18', async () => {
  assert.equal(mod.ADMIN_RPC_WHITELIST.length, 18);
  assert.equal(new Set(mod.ADMIN_RPC_WHITELIST).size, 18);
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

await check('success_passthrough_and_server_injected_key', async () => {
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
  assert.equal(upstreamCalls[0].headers.Authorization, 'Bearer service-key-SENTINEL');
  const sent = JSON.parse(upstreamCalls[0].body);
  assert.equal(sent.p_tab, 'all');
  assert.equal(sent.p_limit, 50);
  assert.equal(sent.p_admin_key, env.ADMIN_PASSWORD);
});

await check('inject_env_admin_password', async () => {
  const r = await call({ body: { rpc: 'admin_get_feedbacks', params: {} } });
  assert.equal(r.status, 200);
  const sent = JSON.parse(upstreamCalls[0].body);
  assert.equal(sent.p_admin_key, env.ADMIN_PASSWORD);
});

await check('missing_admin_password_500', async () => {
  const noPassEnv = { ...env };
  delete noPassEnv.ADMIN_PASSWORD;
  const r = await call({
    body: { rpc: 'admin_get_feedbacks', params: {} },
    envOverride: noPassEnv,
  });
  assert.equal(r.status, 500);
  assert.deepEqual(r.body, { error: 'server not configured' });
  assert.equal(upstreamCalls.length, 0);
});

await check('all_18_rpcs_route_params_and_no_browser_key', async () => {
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
  };
  assert.deepEqual(Object.keys(samples).sort(), [...mod.ADMIN_RPC_WHITELIST].sort());
  for (const [rpc, params] of Object.entries(samples)) {
    upstreamCalls = [];
    const r = await call({ body: { rpc, params } });
    assert.equal(r.status, 200, `${rpc} status`);
    assert.equal(upstreamCalls.length, 1, `${rpc} upstream calls`);
    assert.ok(upstreamCalls[0].url.endsWith(`/rest/v1/rpc/${rpc}`), `${rpc} url`);
    const sent = JSON.parse(upstreamCalls[0].body);
    assert.equal(sent.p_admin_key, env.ADMIN_PASSWORD, `${rpc} server key`);
    assert.deepEqual(
      Object.keys(sent).filter(k => k !== 'p_admin_key').sort(),
      Object.keys(params).sort(),
      `${rpc} params`
    );
    assert.ok(!r.rawText.includes('SENTINEL'), `${rpc} response leak`);

    upstreamCalls = [];
    const rejected = await call({ body: { rpc, params: { ...params, p_admin_key: 'client-key-SENTINEL' } } });
    assert.equal(rejected.status, 400, `${rpc} rejects browser key`);
    assert.equal(upstreamCalls.length, 0, `${rpc} no upstream on browser key`);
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
});

await check('body_size_precheck_cancels_request_body', async () => {
  let cancelCalls = 0;
  const stream = new ReadableStream({
    pull() { return new Promise(() => {}); },
    cancel() { cancelCalls += 1; },
  });
  const req = makeRequest({
    headers: { 'Content-Length': String(70 * 1024) },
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
        '{"rpc":"admin_get_feedbacks","params":{},"pad":"' + 'x'.repeat(70000) + '"}'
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

await check('logs_never_contain_secrets_or_params', async () => {
  const joined = logs.join('\n');
  for (const forbidden of [
    'SENTINEL',
    'db-admin-pass',
    'service-key',
    'session-secret',
    'client-key',
    'user-token',
    'p_admin_key',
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
