// 本地可执行逻辑测试（Node VM 沙箱）：验证 M01 前端鉴权错误分类与待办队列失效会话处理。
// 仅执行真实 JS 函数/脚本并 mock 浏览器与 fetch，不连接数据库、不访问网络；
// 不等同真实浏览器联调，也不能替代真实 Supabase / Cloudflare Preview 验收。
// 运行：node scripts/test_m01_admin_frontend_runtime.mjs
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const repo = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const read = (rel) => fs.readFileSync(path.join(repo, rel), 'utf8');

const fbSrc = read('js/feedback-ui.js');
const pendingSrc = read('js/admin-pending.js');

const fbStart = fbSrc.indexOf('function feedbackAdminErrorInfo');
const fbEnd = fbSrc.indexOf('function escapeFeedbackText', fbStart);
assert.ok(fbStart > 0 && fbEnd > fbStart, 'feedback-ui admin RPC block not found');
const fbBlock = fbSrc.slice(fbStart, fbEnd);

const results = [];
async function check(name, fn) {
  await fn();
  results.push(name);
}

function jsonResponse(status, data) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async json() { return data; },
  };
}

function createFeedbackEnv({ authHeaders = {}, appToken = '', fetchHandler }) {
  const calls = {
    fetch: [],
    clearFeedbackAdminKey: 0,
    clearAdminToken: 0,
    saveSession: [],
    syncAuthState: 0,
    openAdminUnlockModal: 0,
    events: [],
    syncSnapshots: [],
  };
  const state = { authHeaders: { ...authHeaders }, appToken };
  const sandbox = {
    console,
    fetch: async (url, init = {}) => {
      calls.fetch.push({ url: String(url), init });
      return fetchHandler(String(url), init);
    },
    getAdminRequestHeaders: () => ({ ...state.authHeaders }),
    AppState: { adminToken: state.appToken, isAdminPasswordVerified: Boolean(appToken) },
    clearFeedbackAdminKey: () => {
      calls.clearFeedbackAdminKey += 1;
      calls.events.push('clearFeedbackAdminKey');
      // 真实 clearFeedbackAdminKey 只清本地管理员口令，不清 Authorization。
    },
    clearAdminToken: () => {
      calls.clearAdminToken += 1;
      calls.events.push('clearAdminToken');
      delete state.authHeaders['X-Admin-Token'];
      state.appToken = '';
      sandbox.AppState.adminToken = '';
      sandbox.AppState.isAdminPasswordVerified = false;
    },
    saveSession: (session) => {
      calls.saveSession.push(session);
      calls.events.push('saveSession');
      // 真实 saveSession(null) 会移除 localStorage 会话，使 getAdminRequestHeaders 不再带 Authorization。
      if (session === null) delete state.authHeaders.Authorization;
    },
    syncAuthState: () => {
      calls.syncAuthState += 1;
      calls.events.push('syncAuthState');
      calls.syncSnapshots.push({
        authorization: Boolean(state.authHeaders.Authorization),
        adminToken: Boolean(state.authHeaders['X-Admin-Token'] || sandbox.AppState.adminToken),
      });
    },
    openAdminUnlockModal: () => {
      calls.openAdminUnlockModal += 1;
      calls.events.push('openAdminUnlockModal');
    },
  };
  sandbox.window = sandbox;
  const context = vm.createContext(sandbox);
  vm.runInContext(fbBlock, context, { filename: 'js/feedback-ui.js#admin-rpc' });
  const api = vm.runInContext(
    '({ feedbackAdminRpc, feedbackAdminRpcOnce, isFeedbackAdminAuthError, isFeedbackAdminForbiddenError, isFeedbackAdminUpstreamPermissionError, isFeedbackAdminOriginError, feedbackAdminErrorInfo })',
    context
  );
  return { sandbox, context, calls, state, api };
}

await check('feedback_proxy_401_clears_credentials_and_sanitizes_params', async () => {
  let sentBody = null;
  const env = createFeedbackEnv({
    authHeaders: { Authorization: 'Bearer user-token-SENTINEL', 'X-Admin-Token': 'admin-token-SENTINEL' },
    fetchHandler: async (url, init) => {
      assert.equal(url, '/api/admin-rpc');
      sentBody = JSON.parse(init.body);
      return jsonResponse(401, { error: 'unauthorized' });
    },
  });
  await assert.rejects(
    () => env.api.feedbackAdminRpc('admin_get_feedbacks', { p_admin_key: 'client-key-SENTINEL', extra: 'x' }),
    (err) => {
      assert.match(err.message, /管理员登录态已失效/);
      return true;
    }
  );
  assert.equal(sentBody.rpc, 'admin_get_feedbacks');
  assert.deepEqual(sentBody.params, { extra: 'x' });
  assert.ok(!('p_admin_key' in sentBody.params));
  assert.equal(env.calls.clearFeedbackAdminKey, 1);
  assert.equal(env.calls.clearAdminToken, 1);
  assert.deepEqual(env.calls.saveSession, [null]);
  assert.equal(env.state.authHeaders.Authorization, undefined);
  assert.deepEqual(env.calls.syncSnapshots, [{ authorization: false, adminToken: false }]);
  assert.deepEqual(env.calls.events, [
    'clearFeedbackAdminKey',
    'clearAdminToken',
    'saveSession',
    'syncAuthState',
    'openAdminUnlockModal',
  ]);
  assert.equal(env.calls.syncAuthState, 1);
  assert.equal(env.calls.openAdminUnlockModal, 1);

  const tokenOnly = createFeedbackEnv({
    authHeaders: { 'X-Admin-Token': 'admin-token-SENTINEL' },
    fetchHandler: async () => jsonResponse(401, { error: 'unauthorized' }),
  });
  await assert.rejects(
    () => tokenOnly.api.feedbackAdminRpc('admin_get_feedbacks', {}),
    (err) => {
      assert.match(err.message, /管理员登录态已失效/);
      return true;
    }
  );
  assert.equal(tokenOnly.calls.clearFeedbackAdminKey, 1);
  assert.equal(tokenOnly.calls.clearAdminToken, 1);
  assert.deepEqual(tokenOnly.calls.saveSession, []);
  assert.equal(tokenOnly.calls.syncAuthState, 1);
});

await check('feedback_upstream_permission_error_does_not_clear_token', async () => {
  const env = createFeedbackEnv({
    authHeaders: { 'X-Admin-Token': 'admin-token-SENTINEL' },
    fetchHandler: async () => jsonResponse(502, { error: 'upstream permission denied' }),
  });
  await assert.rejects(
    () => env.api.feedbackAdminRpc('admin_get_feedbacks', {}),
    (err) => {
      assert.match(err.message, /服务端权限配置异常/);
      assert.equal(err.status, 502);
      assert.equal(err.code, 'upstream permission denied');
      return true;
    }
  );
  assert.equal(env.calls.clearFeedbackAdminKey, 0);
  assert.equal(env.calls.clearAdminToken, 0);
  assert.deepEqual(env.calls.saveSession, []);
  assert.equal(env.calls.syncAuthState, 0);
  assert.equal(env.calls.openAdminUnlockModal, 0);
});

await check('feedback_origin_403_does_not_clear_token', async () => {
  const env = createFeedbackEnv({
    authHeaders: { 'X-Admin-Token': 'admin-token-SENTINEL' },
    fetchHandler: async () => jsonResponse(403, { error: 'forbidden origin' }),
  });
  await assert.rejects(
    () => env.api.feedbackAdminRpc('admin_get_feedbacks', {}),
    (err) => {
      assert.match(err.message, /请求来源校验失败/);
      assert.equal(err.status, 403);
      assert.equal(err.code, 'forbidden origin');
      return true;
    }
  );
  assert.equal(env.calls.clearFeedbackAdminKey, 0);
  assert.equal(env.calls.clearAdminToken, 0);
  assert.deepEqual(env.calls.saveSession, []);
  assert.equal(env.calls.syncAuthState, 0);
  assert.equal(env.calls.openAdminUnlockModal, 0);
});

await check('feedback_ordinary_403_does_not_clear_token', async () => {
  const env = createFeedbackEnv({
    authHeaders: { Authorization: 'Bearer user-token-SENTINEL' },
    fetchHandler: async () => jsonResponse(403, { error: 'forbidden' }),
  });
  await assert.rejects(
    () => env.api.feedbackAdminRpc('admin_get_feedbacks', {}),
    (err) => {
      assert.match(err.message, /当前账号无管理员权限/);
      assert.equal(err.status, 403);
      assert.equal(err.code, 'forbidden');
      return true;
    }
  );
  assert.equal(env.calls.clearFeedbackAdminKey, 0);
  assert.equal(env.calls.clearAdminToken, 0);
  assert.deepEqual(env.calls.saveSession, []);
  assert.equal(env.calls.syncAuthState, 0);
  assert.equal(env.calls.openAdminUnlockModal, 0);
});

await check('feedback_28000_and_config_mismatch_do_not_clear_token', async () => {
  for (const reply of [
    { status: 401, data: { error: '28000' } },
    { status: 502, data: { error: 'upstream admin config mismatch' } },
  ]) {
    const env = createFeedbackEnv({
      authHeaders: { 'X-Admin-Token': 'admin-token-SENTINEL' },
      fetchHandler: async () => jsonResponse(reply.status, reply.data),
    });
    await assert.rejects(
      () => env.api.feedbackAdminRpc('admin_get_feedbacks', {}),
      (err) => {
        assert.equal(err.message, reply.data.error);
        return true;
      }
    );
    assert.equal(env.calls.clearFeedbackAdminKey, 0);
    assert.equal(env.calls.clearAdminToken, 0);
    assert.deepEqual(env.calls.saveSession, []);
    assert.equal(env.calls.syncAuthState, 0);
    assert.equal(env.calls.openAdminUnlockModal, 0);
  }
});

await check('feedback_generic_error_has_no_duplicate_prefix', async () => {
  const env = createFeedbackEnv({
    authHeaders: { 'X-Admin-Token': 'admin-token-SENTINEL' },
    fetchHandler: async () => jsonResponse(400, { error: 'invalid request' }),
  });
  await assert.rejects(
    () => env.api.feedbackAdminRpc('admin_reply_feedback', { p_id: 'fb-1', p_reply: 'x' }),
    (err) => {
      assert.equal(err.message, 'invalid request');
      assert.ok(!err.message.startsWith('操作失败'));
      return true;
    }
  );
  assert.equal(env.calls.clearFeedbackAdminKey, 0);
});

function makePendingElement() {
  const classes = new Set();
  return {
    innerHTML: '',
    textContent: '',
    title: '',
    classList: {
      add(name) { classes.add(name); },
      remove(name) { classes.delete(name); },
      toggle(name, force) {
        if (force === undefined) {
          if (classes.has(name)) classes.delete(name); else classes.add(name);
        } else if (force) classes.add(name);
        else classes.delete(name);
      },
      contains(name) { return classes.has(name); },
    },
    scrollIntoView() {},
  };
}

function createPendingEnv({ fetchHandler, passcode = '', authHeaders = {}, appVerified = true } = {}) {
  const calls = {
    fetch: [],
    clearFeedbackAdminKey: 0,
    clearAdminToken: 0,
    saveSession: [],
    syncAuthState: 0,
    openAdminUnlockModal: 0,
  };
  const ui = { passcode, authHeaders: { ...authHeaders } };
  const appState = {
    isAdminPasswordVerified: appVerified,
    isAdmin: false,
    adminToken: '',
    adminTokenExpiresAt: 0,
  };
  const elements = {};
  const documentMock = {
    visibilityState: 'visible',
    _listeners: {},
    addEventListener(type, fn) { this._listeners[type] = fn; },
    getElementById(id) {
      if (!elements[id]) elements[id] = makePendingElement();
      return elements[id];
    },
    querySelector() { return null; },
  };
  const sandbox = {
    console,
    window: null,
    AppState: appState,
    SUPABASE_URL: 'https://supabase.test',
    SB_HEADERS: { apikey: 'anon-test-key' },
    document: documentMock,
    setTimeout: () => 0,
    setInterval: () => 1,
    getStoredAdminPasscode: () => ui.passcode,
    clearStoredAdminPasscode: () => { calls.clearFeedbackAdminKey += 1; ui.passcode = ''; },
    clearFeedbackAdminKey: () => { calls.clearFeedbackAdminKey += 1; ui.passcode = ''; },
    getAdminRequestHeaders: () => ({ ...ui.authHeaders }),
    clearAdminToken: () => {
      calls.clearAdminToken += 1;
      delete ui.authHeaders['X-Admin-Token'];
      appState.adminToken = '';
      appState.adminTokenExpiresAt = 0;
      appState.isAdminPasswordVerified = false;
    },
    saveSession: (session) => {
      calls.saveSession.push(session);
      if (session === null) delete ui.authHeaders.Authorization;
    },
    syncAuthState: () => { calls.syncAuthState += 1; },
    openAdminUnlockModal: () => { calls.openAdminUnlockModal += 1; },
    fetch: async (url, init = {}) => {
      calls.fetch.push({ url: String(url), init });
      return fetchHandler(String(url), init);
    },
  };
  sandbox.window = sandbox;
  const context = vm.createContext(sandbox);
  vm.runInContext(pendingSrc, context, { filename: 'js/admin-pending.js' });
  return {
    sandbox, context, calls, ui, appState, elements, documentMock,
    refresh: (opts) => sandbox.refreshAdminPendingSummary(opts),
    counts: () => ({ ...sandbox.getAdminPendingCounts() }),
  };
}

function fullQueueResponse(url) {
  if (url === '/api/admin-rpc') {
    return jsonResponse(200, [
      { id: 'fb-1', status: 'new' },
      { id: 'fb-2', status: 'resolved' },
      { id: 'fb-3', status: 'new' },
    ]);
  }
  if (url.includes('/rest/v1/rpc/admin_get_pending_checkin_spots')) return jsonResponse(200, [1, 2, 3]);
  if (url.includes('/rest/v1/rpc/admin_get_pending_media_submissions')) return jsonResponse(200, [1]);
  if (url.includes('/rest/v1/rpc/admin_get_pending_endorsement_submissions')) return jsonResponse(200, [1, 2, 3, 4]);
  if (url.startsWith('/api/admin?status=pending')) return jsonResponse(200, { data: [1, 2, 3, 4, 5] });
  throw new Error(`unexpected fetch: ${url}`);
}

await check('admin_pending_feedback_loads_with_session_without_local_passcode', async () => {
  let handler = fullQueueResponse;
  const env = createPendingEnv({
    authHeaders: { Authorization: 'Bearer user-token-SENTINEL' },
    passcode: '',
    fetchHandler: (url, init) => handler(url, init),
  });
  await env.refresh({ force: true });
  assert.deepEqual(env.calls.fetch.map(c => c.url), ['/api/admin-rpc']);
  assert.deepEqual(env.counts(), { feedback: 2, checkin: 0, media: 0, endorsement: 0, proof: 0 });
  const banner = env.elements['admin-pending-banner'];
  assert.ok(banner.innerHTML.includes('反馈待处理'));
  assert.ok(!banner.innerHTML.includes('部分队列读取失败'));
  assert.equal(env.elements['admin-pending-badge'].classList.contains('hidden'), false);
});

await check('admin_pending_proxy_401_clears_invalid_session_and_old_counts', async () => {
  let handler = fullQueueResponse;
  let envRef = null;
  const env = createPendingEnv({
    authHeaders: { Authorization: 'Bearer old-token-SENTINEL', 'X-Admin-Token': 'old-admin-token-SENTINEL' },
    passcode: 'local-pass-SENTINEL',
    fetchHandler: (url, init) => handler(url, init),
  });
  envRef = env;
  env.sandbox.syncAuthState = () => {
    env.calls.syncAuthState += 1;
    // 模拟 auth-ui 的 syncAuthState 触发 force 刷新，验证不会形成重入请求风暴。
    env.refresh({ force: true });
  };
  await env.refresh({ force: true });
  assert.deepEqual(env.counts(), { feedback: 2, checkin: 3, media: 1, endorsement: 4, proof: 5 });

  handler = (url) => {
    if (url === '/api/admin-rpc') return jsonResponse(401, { error: 'unauthorized' });
    return fullQueueResponse(url);
  };
  await env.refresh({ force: true });
  assert.deepEqual(env.counts(), { feedback: 0, checkin: 0, media: 0, endorsement: 0, proof: 0 });
  assert.equal(env.calls.clearFeedbackAdminKey, 1);
  assert.equal(env.calls.clearAdminToken, 1);
  assert.deepEqual(env.calls.saveSession, [null]);
  assert.equal(env.calls.syncAuthState, 1);
  const banner = env.elements['admin-pending-banner'];
  assert.ok(banner.innerHTML.includes('管理员登录态已失效'));
  assert.ok(banner.innerHTML.includes('重新解锁'));
  assert.ok(banner.innerHTML.includes('openAdminUnlockModal()'));
  assert.ok(!banner.innerHTML.includes('部分队列读取失败'));
  assert.equal(env.elements['admin-pending-badge'].classList.contains('hidden'), true);

  const fetchCountAfterFailure = env.calls.fetch.length;
  await env.refresh({ force: true });
  await env.refresh({ force: true });
  assert.equal(env.calls.fetch.length, fetchCountAfterFailure);

  env.appState.isAdminPasswordVerified = true;
  env.ui.authHeaders = { 'X-Admin-Token': 'new-admin-token-SENTINEL' };
  handler = (url) => {
    if (url === '/api/admin-rpc') return jsonResponse(200, [{ id: 'fb-9', status: 'new' }]);
    throw new Error(`unexpected fetch after unlock: ${url}`);
  };
  await env.refresh({ force: true });
  assert.deepEqual(env.counts(), { feedback: 1, checkin: 0, media: 0, endorsement: 0, proof: 0 });
  assert.equal(env.elements['admin-pending-banner'].innerHTML.includes('管理员登录态已失效'), false);
  assert.ok(env.elements['admin-pending-banner'].innerHTML.includes('反馈待处理'));
  assert.ok(env.calls.fetch.length > fetchCountAfterFailure);
});

await check('admin_pending_permission_errors_do_not_clear_tokens_or_counts', async () => {
  let handler = (url) => {
    if (url === '/api/admin-rpc') return jsonResponse(200, [{ id: 'fb-1', status: 'new' }, { id: 'fb-2', status: 'new' }]);
    throw new Error(`unexpected fetch: ${url}`);
  };
  const env = createPendingEnv({
    authHeaders: { Authorization: 'Bearer user-token-SENTINEL' },
    passcode: '',
    fetchHandler: (url, init) => handler(url, init),
  });
  await env.refresh({ force: true });
  assert.deepEqual(env.counts(), { feedback: 2, checkin: 0, media: 0, endorsement: 0, proof: 0 });

  for (const reply of [
    { status: 403, error: 'forbidden origin' },
    { status: 403, error: 'forbidden' },
    { status: 502, error: 'upstream permission denied' },
  ]) {
    handler = () => jsonResponse(reply.status, { error: reply.error });
    await env.refresh({ force: true });
    assert.deepEqual(env.counts(), { feedback: 2, checkin: 0, media: 0, endorsement: 0, proof: 0 });
    assert.equal(env.calls.clearFeedbackAdminKey, 0);
    assert.equal(env.calls.clearAdminToken, 0);
    assert.equal(env.calls.saveSession.length, 0);
    assert.equal(env.calls.syncAuthState, 0);
    const banner = env.elements['admin-pending-banner'];
    assert.ok(banner.innerHTML.includes('部分队列读取失败'));
    assert.ok(!banner.innerHTML.includes('管理员登录态已失效'));
  }
});

console.log(`PASS ${results.length}/${results.length}: ${results.join(', ')}`);
