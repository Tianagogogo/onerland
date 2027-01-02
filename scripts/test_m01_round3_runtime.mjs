// M01 第三轮增量修复运行级测试（Node VM 沙箱 + mock fetch / localStorage）。
// 仅执行真实前端函数与静态 SQL/代理检查，不连接数据库、不访问网络、不使用真实密钥。
// 运行：node scripts/test_m01_round3_runtime.mjs
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const repo = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const read = (rel) => fs.readFileSync(path.join(repo, rel), 'utf8');

const results = [];
async function check(name, fn) {
  await fn();
  results.push(name);
}

function makeStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    map,
    api: {
      getItem: (key) => (map.has(String(key)) ? map.get(String(key)) : null),
      setItem: (key, value) => { map.set(String(key), String(value)); },
      removeItem: (key) => { map.delete(String(key)); },
      clear: () => map.clear(),
    },
    getJSON(key) {
      const raw = map.get(String(key));
      return raw == null ? null : JSON.parse(raw);
    },
    setJSON(key, value) {
      map.set(String(key), JSON.stringify(value));
    },
  };
}

function extractBlock(src, startMarker, endMarker) {
  const start = src.indexOf(startMarker);
  const end = src.indexOf(endMarker, start);
  assert.ok(start >= 0 && end > start, `block not found: ${startMarker}`);
  return src.slice(start, end);
}

function jsonResponse(status, data) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async json() { return data; },
  };
}

function textResponse(status, text) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async text() { return text; },
    async json() { return JSON.parse(text); },
  };
}

function hangingBodyResponse(status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async text() { return new Promise(() => {}); },
    async json() { return new Promise(() => {}); },
  };
}

// ================= A. 五个代理 helper 的响应体超时 / 解析异常 / Token 保护 =================
const storeSrc = read('js/store.js');
const storeBlock = extractBlock(storeSrc, '// ===== 管理员 RPC 同源代理统一通道 =====', '// 🗑️ 管理员清空');

function createStoreEnv(fetchHandler) {
  const calls = { clearFeedbackAdminKey: 0, clearAdminToken: 0, saveSession: 0, syncAuthState: 0, unlock: 0 };
  const sandbox = {
    console,
    AbortController,
    setTimeout: (fn) => globalThis.setTimeout(fn, 8),
    clearTimeout: (id) => globalThis.clearTimeout(id),
    fetch: async (url, init) => fetchHandler(String(url), init),
    getAdminRequestHeaders: () => ({ 'X-Admin-Token': 'token-SENTINEL' }),
    clearFeedbackAdminKey: () => { calls.clearFeedbackAdminKey += 1; },
    clearAdminToken: () => { calls.clearAdminToken += 1; },
    saveSession: () => { calls.saveSession += 1; },
    syncAuthState: () => { calls.syncAuthState += 1; },
    openAdminUnlockModal: () => { calls.unlock += 1; },
  };
  const context = vm.createContext(sandbox);
  vm.runInContext(storeBlock, context, { filename: 'js/store.js#round3' });
  return {
    calls,
    rpc: (fn, params) => vm.runInContext(`adminProxyRpc(${JSON.stringify(fn)}, ${JSON.stringify(params || {})})`, context),
  };
}

await check('store_proxy_body_hang_timeout_invalid_json_network_keep_token', async () => {
  const timeoutEnv = createStoreEnv(async () => hangingBodyResponse(200));
  await assert.rejects(() => timeoutEnv.rpc('admin_get_feedbacks', {}), (err) => {
    assert.equal(err.status, 0);
    assert.equal(err.code, 'timeout');
    return true;
  });
  assert.equal(timeoutEnv.calls.clearAdminToken, 0);
  assert.equal(timeoutEnv.calls.clearFeedbackAdminKey, 0);

  const invalidJsonEnv = createStoreEnv(async () => textResponse(200, '{bad json'));
  await assert.rejects(() => invalidJsonEnv.rpc('admin_get_feedbacks', {}), (err) => {
    assert.equal(err.status, 0);
    assert.equal(err.code, 'invalid_response');
    return true;
  });
  assert.equal(invalidJsonEnv.calls.clearAdminToken, 0);

  const networkEnv = createStoreEnv(async () => { throw new Error('network fake'); });
  await assert.rejects(() => networkEnv.rpc('admin_get_feedbacks', {}), (err) => {
    assert.equal(err.status, 0);
    assert.equal(err.code, 'network');
    return true;
  });
  assert.equal(networkEnv.calls.clearAdminToken, 0);

  const jsonOnlyHangEnv = createStoreEnv(async () => ({
    ok: true, status: 200, json() { return new Promise(() => {}); },
  }));
  await assert.rejects(() => jsonOnlyHangEnv.rpc('admin_get_feedbacks', {}), (err) => {
    assert.equal(err.status, 0);
    assert.equal(err.code, 'timeout');
    return true;
  });
  assert.equal(jsonOnlyHangEnv.calls.clearAdminToken, 0);
});

const fbBlock = extractBlock(read('js/feedback-ui.js'), 'function feedbackAdminErrorInfo', 'function escapeFeedbackText');

function createFeedbackEnv(fetchHandler) {
  const calls = { clearFeedbackAdminKey: 0, clearAdminToken: 0, saveSession: 0, syncAuthState: 0, unlock: 0 };
  const sandbox = {
    console,
    AbortController,
    setTimeout: (fn) => globalThis.setTimeout(fn, 8),
    clearTimeout: (id) => globalThis.clearTimeout(id),
    fetch: async (url, init) => fetchHandler(String(url), init),
    getAdminRequestHeaders: () => ({ 'X-Admin-Token': 'token-SENTINEL' }),
    AppState: { adminToken: 'token-SENTINEL', isAdminPasswordVerified: true },
    clearFeedbackAdminKey: () => { calls.clearFeedbackAdminKey += 1; },
    clearAdminToken: () => { calls.clearAdminToken += 1; },
    saveSession: () => { calls.saveSession += 1; },
    syncAuthState: () => { calls.syncAuthState += 1; },
    openAdminUnlockModal: () => { calls.unlock += 1; },
  };
  sandbox.window = sandbox;
  const context = vm.createContext(sandbox);
  vm.runInContext(fbBlock, context, { filename: 'js/feedback-ui.js#round3' });
  return {
    calls,
    rpc: (fn, params) => vm.runInContext(`feedbackAdminRpc(${JSON.stringify(fn)}, ${JSON.stringify(params || {})})`, context),
  };
}

await check('feedback_proxy_body_hang_timeout_and_invalid_json_keep_token', async () => {
  const timeoutEnv = createFeedbackEnv(async () => hangingBodyResponse(200));
  await assert.rejects(() => timeoutEnv.rpc('admin_get_feedbacks', {}), (err) => {
    assert.equal(err.status, 0);
    assert.equal(err.code, 'timeout');
    return true;
  });
  assert.equal(timeoutEnv.calls.clearAdminToken, 0);
  assert.equal(timeoutEnv.calls.clearFeedbackAdminKey, 0);

  const invalidEnv = createFeedbackEnv(async () => textResponse(200, 'not-json'));
  await assert.rejects(() => invalidEnv.rpc('admin_get_feedbacks', {}), (err) => {
    assert.equal(err.status, 0);
    assert.equal(err.code, 'invalid_response');
    return true;
  });
  assert.equal(invalidEnv.calls.clearAdminToken, 0);
  assert.equal(invalidEnv.calls.clearFeedbackAdminKey, 0);
});

async function testLegacyProxyBody({ file, startMarker, endMarker, sandboxExtras, callExpr }) {
  const block = extractBlock(read(file), startMarker, endMarker);
  const sandbox = Object.assign({
    console,
    AbortController,
    setTimeout: (fn) => globalThis.setTimeout(fn, 8),
    clearTimeout: (id) => globalThis.clearTimeout(id),
    getAdminRequestHeaders: () => ({ 'X-Admin-Token': 'token-SENTINEL' }),
    AppState: { adminToken: 'token-SENTINEL' },
  }, sandboxExtras);
  const context = vm.createContext(sandbox);
  vm.runInContext(block, context, { filename: `${file}#round3` });
  await assert.rejects(() => vm.runInContext(callExpr, context), (err) => {
    assert.equal(err.status, 0);
    assert.equal(err.code, 'timeout');
    return true;
  });
  sandbox.fetch = async () => textResponse(200, '{bad');
  await assert.rejects(() => vm.runInContext(callExpr, context), (err) => {
    assert.equal(err.status, 0);
    assert.equal(err.code, 'invalid_response');
    return true;
  });
}

await check('out_wall_proxy_body_hang_timeout_and_parse_error', async () => {
  await testLegacyProxyBody({
    file: 'js/out-wall.js',
    startMarker: 'const OW_ADMIN_PROXY_TIMEOUT_MS',
    endMarker: 'async function owAdminRpc',
    sandboxExtras: { fetch: async () => hangingBodyResponse(200) },
    callExpr: 'owAdminProxyRpc("admin_list_out_items", { p_keep: "ok" })',
  });
});

await check('show_demand_proxy_body_hang_timeout_and_parse_error', async () => {
  await testLegacyProxyBody({
    file: 'js/show-demand.js',
    startMarker: 'const SD_ADMIN_PROXY_TIMEOUT_MS',
    endMarker: '// ---------- 管理员审核台',
    sandboxExtras: { fetch: async () => hangingBodyResponse(200) },
    callExpr: 'sdAdminProxyRpc("admin_list_show_demands", { p_keep: "ok" })',
  });
});

const pendingSrc = read('js/admin-pending.js');
const pendingBlock = extractBlock(pendingSrc, 'const state = {', 'function total() {');

function createPendingEnv(fetchHandler) {
  const calls = { clearAdminToken: 0, clearFeedbackAdminKey: 0 };
  const sandbox = {
    console,
    AbortController,
    setTimeout: (fn) => globalThis.setTimeout(fn, 8),
    clearTimeout: (id) => globalThis.clearTimeout(id),
    fetch: async (url, init) => fetchHandler(String(url), init),
    getAdminRequestHeaders: () => ({ 'X-Admin-Token': 'token-SENTINEL' }),
    AppState: { adminToken: 'token-SENTINEL', isAdminPasswordVerified: true },
    clearAdminToken: () => { calls.clearAdminToken += 1; },
    clearFeedbackAdminKey: () => { calls.clearFeedbackAdminKey += 1; },
  };
  sandbox.window = sandbox;
  const context = vm.createContext(sandbox);
  vm.runInContext(pendingBlock, context, { filename: 'js/admin-pending.js#round3' });
  return {
    calls, context, sandbox,
    run: code => vm.runInContext(code, context),
  };
}

await check('admin_pending_proxy_and_proof_queue_body_timeout_then_parse_error_safe', async () => {
  const ordinaryEnv = createPendingEnv(async () => hangingBodyResponse(200));
  await assert.rejects(() => ordinaryEnv.run('adminProxyRpc("admin_get_feedbacks", {})'), (err) => {
    assert.equal(err.status, 0);
    assert.equal(err.code, 'timeout');
    return true;
  });
  assert.equal(ordinaryEnv.calls.clearAdminToken, 0);

  const env = createPendingEnv(async (url) => {
    if (url.startsWith('/api/admin?status=')) return hangingBodyResponse(200);
    return jsonResponse(200, []);
  });
  await env.run('fetchCounts()');
  const state = env.run('state');
  assert.equal(state.counts.proof, 0);
  assert.equal(state.errors, 1);
  assert.equal(state.authInvalid, false);
  assert.equal(env.calls.clearAdminToken, 0);

  const parseEnv = createPendingEnv(async (url) => {
    if (url.startsWith('/api/admin?status=')) return textResponse(200, '{bad');
    return jsonResponse(200, []);
  });
  await parseEnv.run('fetchCounts()');
  const parseState = parseEnv.run('state');
  assert.equal(parseState.counts.proof, 0);
  assert.equal(parseState.errors, 1);
  assert.equal(parseState.authInvalid, false);
  assert.equal(parseEnv.calls.clearAdminToken, 0);
});

// ================= B/C/E. 商务档案：完整字段比较、持久化失败中止、批量编辑守卫 =================
function createBrandEnv({ store, remoteRows = [], rpcHandler } = {}) {
  const storage = makeStorage();
  if (store !== undefined) storage.setJSON('onerland_brand_endorsements_v1', store);
  const calls = { rpc: [], toasts: [], errors: [], render: 0, uploads: [] };
  const sandbox = {
    console,
    TextEncoder,
    TextDecoder,
    setTimeout: (fn, ms, ...args) => globalThis.setTimeout(fn, ms, ...args),
    clearTimeout: (id) => globalThis.clearTimeout(id),
    AbortController,
    localStorage: storage.api,
    location: { hostname: '', search: '' },
    document: {
      addEventListener: () => {},
      removeEventListener: () => {},
      getElementById: () => null,
      querySelector: () => null,
      querySelectorAll: () => [],
      createElement: () => ({ classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } }, appendChild() {}, addEventListener() {}, remove() {}, querySelector() { return null; }, querySelectorAll() { return []; }, style: {} }),
      body: { appendChild() {} },
    },
    fetch: async () => { throw new Error('unexpected direct fetch in brand round3 test'); },
    showToast: (msg) => calls.toasts.push(String(msg)),
    toastError: (msg) => calls.errors.push(String(msg)),
    toastInfo: (msg) => calls.toasts.push(String(msg)),
    publicDataCacheClear: () => {},
    publicDataCacheRead: () => null,
    publicDataCacheWrite: () => {},
    normalizeMediaUrl: (v) => String(v || ''),
    uploadInlineMediaIfNeeded: async (src) => {
      calls.uploads.push(String(src || ''));
      if (/^data:image\//i.test(String(src || ''))) return `https://cdn.example/uploaded-${calls.uploads.length}.jpg`;
      return String(src || '');
    },
    adminProxyRpc: async (fn, params) => {
      const snapshot = JSON.parse(JSON.stringify(params || {}));
      calls.rpc.push({ fn, params: snapshot });
      return rpcHandler(fn, snapshot);
    },
  };
  sandbox.window = sandbox;
  const context = vm.createContext(sandbox);
  vm.runInContext(read('js/brand-ui.js'), context, { filename: 'js/brand-ui.js' });
  vm.runInContext('brandIsAdmin = () => true; loadBrands = async () => {}; renderBrandPage = () => {}; brandLoadedRemote = true;', context);
  vm.runInContext(`brandRemoteRows = ${JSON.stringify(remoteRows)};`, context);
  return {
    storage, calls, context, sandbox,
    run: (code) => vm.runInContext(code, context),
    sync: () => vm.runInContext('syncLocalBrandsToCloud()', context),
  };
}

await check('brand_remote_match_checks_all_fields_and_keeps_draft_on_mismatch', async () => {
  const urls = ['https://cdn.example/match.jpg'];
  const local = {
    brand: '品牌匹配', title: '品牌挚友', category: '岳岳', isActive: true,
    announceDate: '2024-01-02', period: '长期合作', note: '本地备注',
    officialUrl: 'https://local.example', posterUrl: urls[0], posterUrls: urls, coopYear: '2024',
  };
  const baseRemote = {
    id: '123e4567-e89b-42d3-a456-426614174100', brand_name: '品牌匹配', title: '品牌挚友',
    artist: '岳岳', is_active: true, announce_date: '2024-01-02', period_text: '长期合作',
    note: '本地备注', official_url: 'https://local.example', poster_url: urls[0],
    poster_urls: urls, coop_year: 2024,
  };
  const mismatches = [
    ['note', { ...baseRemote, note: '云端旧备注' }],
    ['officialUrl', { ...baseRemote, official_url: 'https://remote.example' }],
    ['isActive', { ...baseRemote, is_active: false }],
    ['category', { ...baseRemote, artist: '灵超' }],
    ['posterUrl', { ...baseRemote, poster_url: 'https://cdn.example/other.jpg' }],
    ['posterUrls', { ...baseRemote, poster_urls: ['https://cdn.example/other.jpg'] }],
  ];
  const env0 = createBrandEnv({ store: { created: [local], overrides: {}, deleted: [] }, remoteRows: [baseRemote], rpcHandler: async () => ({ ok: true, row: baseRemote }) });
  const matchCall = `${JSON.stringify({ raw: baseRemote })}`;
  const localJson = JSON.stringify(local);
  assert.equal(env0.run(`brandRemoteMatchesPrepared(${matchCall}, ${localJson})`), true);
  for (const [label, remote] of mismatches) {
    const env = createBrandEnv({
      store: { created: [local], overrides: {}, deleted: [] },
      remoteRows: [remote],
      rpcHandler: async () => { throw new Error('blocked update fake'); },
    });
    assert.equal(env.run(`brandRemoteMatchesPrepared(${JSON.stringify({ raw: remote })}, ${localJson})`), false, `${label} mismatch must not match`);
    const result = await env.sync();
    assert.equal(result.ok, false, `${label} mismatch sync should fail on blocked update`);
    assert.equal(env.calls.rpc[0].fn, 'admin_update_brand_endorsement', `${label} mismatch should enter update path`);
    const saved = env.storage.getJSON('onerland_brand_endorsements_v1');
    assert.equal(saved.created.length, 1, `${label} mismatch must keep local draft`);
  }
});

await check('brand_persist_setitem_failure_stops_create_gallery_and_keeps_draft', async () => {
  const urls = ['https://cdn.example/one.jpg', 'https://cdn.example/two.jpg'];
  const remoteRow = {
    id: '123e4567-e89b-42d3-a456-426614174101', brand_name: '品牌持久化', title: '大使',
    artist: '岳岳', is_active: true, announce_date: '2024-02-02', poster_url: urls[0],
    poster_urls: urls, coop_year: 2024,
  };
  const env = createBrandEnv({
    store: {
      created: [{ brand: '品牌持久化', title: '大使', category: '岳岳', announceDate: '2024-02-02', posterUrl: urls[0], posterUrls: urls, coopYear: '2024' }],
      overrides: {}, deleted: [],
    },
    remoteRows: [],
    rpcHandler: async (fn) => {
      if (fn === 'admin_create_brand_endorsement') return { ok: true, row: remoteRow };
      throw new Error(`unexpected rpc after persist failure ${fn}`);
    },
  });
  env.sandbox.localStorage.setItem = () => { throw new Error('QuotaExceeded fake'); };
  const result = await env.sync();
  assert.deepEqual(env.calls.rpc.map(c => c.fn), ['admin_create_brand_endorsement']);
  assert.equal(result.ok, false);
  assert.equal(result.persisted, false);
  assert.equal(env.run('brandLoadedRemote'), false);
  assert.equal(env.storage.getJSON('onerland_brand_endorsements_v1').created.length, 1);
  assert.match(env.calls.errors.join('\n'), /本地同步进度保存失败/);
});

await check('brand_persist_setitem_failure_on_update_stops_before_gallery_and_keeps_override', async () => {
  const remoteId = '123e4567-e89b-42d3-a456-426614174102';
  const remoteRow = {
    id: remoteId, brand_name: '品牌更新', title: '大使', artist: '灵超', is_active: true,
    announce_date: '2023-03-03', period_text: '长期合作', note: null, official_url: null,
    poster_url: 'https://cdn.example/old.jpg', poster_urls: ['https://cdn.example/old.jpg'], coop_year: 2023,
  };
  const env = createBrandEnv({
    store: {
      created: [],
      overrides: { [remoteId]: { brand: '品牌更新', title: '大使', category: '灵超', announceDate: '2023-03-03', period: '长期合作', posterUrl: 'https://cdn.example/new.jpg', posterUrls: ['https://cdn.example/new.jpg'], coopYear: '2024' } },
      deleted: [],
    },
    remoteRows: [remoteRow],
    rpcHandler: async (fn) => {
      if (fn === 'admin_update_brand_endorsement') return { ok: true, row: { ...remoteRow, poster_url: 'https://cdn.example/new.jpg' } };
      throw new Error(`unexpected rpc after persist failure ${fn}`);
    },
  });
  env.sandbox.localStorage.setItem = () => { throw new Error('QuotaExceeded update fake'); };
  const result = await env.sync();
  assert.deepEqual(env.calls.rpc.map(c => c.fn), ['admin_update_brand_endorsement']);
  assert.equal(result.ok, false);
  assert.equal(result.persisted, false);
  const saved = env.storage.getJSON('onerland_brand_endorsements_v1');
  assert.ok(saved.overrides[remoteId], 'update persist failure must keep override draft');
  assert.match(env.calls.errors.join('\n'), /本地同步进度保存失败/);
});

await check('brand_deleted_only_store_is_preserved_without_clear', async () => {
  const env = createBrandEnv({
    store: { created: [], overrides: {}, deleted: ['123e4567-e89b-42d3-a456-426614174103'] },
    remoteRows: [],
    rpcHandler: async () => { throw new Error('unexpected rpc for deleted only'); },
  });
  const result = await env.sync();
  assert.equal(result.ok, true);
  assert.equal(result.totalDone, 0);
  assert.equal(env.calls.rpc.length, 0);
  const saved = env.storage.getJSON('onerland_brand_endorsements_v1');
  assert.deepEqual(saved.deleted, ['123e4567-e89b-42d3-a456-426614174103']);
});

await check('brand_remote_read_failure_keeps_drafts_and_makes_no_writes', async () => {
  const env = createBrandEnv({
    store: {
      created: [{ brand: '远端失败品牌', title: '挚友', category: '岳岳', announceDate: '2024-04-04' }],
      overrides: {}, deleted: [],
    },
    remoteRows: [],
    rpcHandler: async (fn) => { throw new Error(`unexpected write ${fn}`); },
  });
  env.run('brandLoadedRemote = false; SUPABASE_URL = "https://example.test";');
  env.run('fetch = async () => { throw new Error("offline fake"); };');
  const result = await env.sync();
  assert.equal(result.ok, false);
  assert.equal(env.calls.rpc.length, 0);
  assert.equal(env.storage.getJSON('onerland_brand_endorsements_v1').created.length, 1);
  assert.match(env.calls.errors.join('\n'), /远端商务列表读取失败/);
});

await check('brand_batch_import_500_boundary_and_whole_batch_failure_preserves_drafts', async () => {
  const drafts = Array.from({ length: 501 }, (_, i) => ({
    brand: `批量品牌${i}`, title: '挚友', category: '岳岳', announceDate: '',
  }));
  const env = createBrandEnv({
    store: { created: drafts, overrides: {}, deleted: [] },
    remoteRows: [],
    rpcHandler: async (fn, params) => {
      if (fn === 'admin_import_brand_endorsements') return { ok: true, count: params.p_rows.length };
      throw new Error(`unexpected rpc ${fn}`);
    },
  });
  const result = await env.sync();
  assert.equal(result.ok, true);
  assert.deepEqual(env.calls.rpc.map(c => c.params.p_rows.length), [500, 1]);
  assert.equal(env.storage.api.getItem('onerland_brand_endorsements_v1'), null);

  const failEnv = createBrandEnv({
    store: {
      created: [
        { brand: '失败品牌A', title: '挚友', category: '岳岳', announceDate: '' },
        { brand: '失败品牌B', title: '挚友', category: '岳岳', announceDate: '' },
      ],
      overrides: {}, deleted: [],
    },
    remoteRows: [],
    rpcHandler: async (fn) => {
      if (fn === 'admin_import_brand_endorsements') throw new Error('batch failed fake');
      throw new Error(`unexpected rpc ${fn}`);
    },
  });
  const failResult = await failEnv.sync();
  assert.equal(failResult.ok, false);
  assert.equal(failEnv.storage.getJSON('onerland_brand_endorsements_v1').created.length, 2);
  assert.match(failEnv.calls.errors.join('\n'), /批量导入失败/);
});

await check('brand_batch_import_512k_body_limit_splits_and_keeps_each_chunk_under_limit', async () => {
  const longUrl = 'https://cdn.example/' + 'a'.repeat(9000) + '.jpg';
  const drafts = Array.from({ length: 60 }, (_, i) => ({
    brand: `大图品牌${i}`, title: '挚友', category: '岳岳', announceDate: '', posterUrl: longUrl,
  }));
  const env = createBrandEnv({
    store: { created: drafts, overrides: {}, deleted: [] },
    remoteRows: [],
    rpcHandler: async (fn, params) => {
      if (fn === 'admin_import_brand_endorsements') return { ok: true, count: params.p_rows.length };
      throw new Error(`unexpected rpc ${fn}`);
    },
  });
  const result = await env.sync();
  assert.equal(result.ok, true);
  assert.ok(env.calls.rpc.length >= 2, 'large rows must split into multiple batches');
  for (const call of env.calls.rpc) {
    assert.ok(call.params.p_rows.length <= 500);
    const bytes = new TextEncoder().encode(JSON.stringify({ rpc: call.fn, params: call.params })).length;
    assert.ok(bytes <= 512 * 1024, `batch body ${bytes} exceeds 512KiB`);
  }
  assert.equal(env.calls.rpc.reduce((sum, c) => sum + c.params.p_rows.length, 0), 60);
});

await check('brand_batch_edit_blocks_legacy_category_before_upload', async () => {
  const id = '123e4567-e89b-42d3-a456-426614174110';
  const row = {
    id, brand_name: '旧分类品牌', title: '大使', artist: '木子洋、灵超', is_active: true,
    announce_date: '2023-01-01', poster_url: 'data:image/png;base64,AAAA', poster_urls: ['data:image/png;base64,AAAA'], coop_year: 2023,
  };
  const env = createBrandEnv({
    store: { created: [], overrides: {}, deleted: [] },
    remoteRows: [row],
    rpcHandler: async (fn) => { throw new Error(`unexpected rpc ${fn}`); },
  });
  env.run(`brandState.batchSelected = [${JSON.stringify(id)}];`);
  env.sandbox.document.getElementById = (domId) => {
    if (domId === 'brand-batch-year') return { value: '2024' };
    if (domId === 'brand-batch-status') return { value: 'active' };
    if (domId === 'brand-batch-apply') return { disabled: false, textContent: '' };
    return null;
  };
  await env.run('applyBrandBatchEdit()');
  assert.equal(env.calls.uploads.length, 0);
  assert.equal(env.calls.rpc.length, 0);
  assert.match(env.calls.errors.join('\n'), /暂不支持写入云端/);
  assert.equal(env.run('getBrand(' + JSON.stringify(id) + ').category'), '木子洋、灵超');
});

await check('brand_batch_edit_allows_supported_category_and_runs_update_and_gallery', async () => {
  const id = '123e4567-e89b-42d3-a456-426614174111';
  const row = {
    id, brand_name: '合法分类品牌', title: '大使', artist: '岳岳', is_active: true,
    announce_date: '2024-01-01', poster_url: 'data:image/png;base64,AAAA', poster_urls: ['data:image/png;base64,AAAA'], coop_year: 2024,
  };
  const env = createBrandEnv({
    store: { created: [], overrides: {}, deleted: [] },
    remoteRows: [row],
    rpcHandler: async (fn) => {
      if (fn === 'admin_update_brand_endorsement') return { ok: true, row: { ...row, period_text: '长期合作' } };
      if (fn === 'admin_set_brand_gallery') return { ok: true, row: { ...row, poster_urls: ['https://cdn.example/uploaded-1.jpg'], coop_year: 2024 } };
      throw new Error(`unexpected rpc ${fn}`);
    },
  });
  env.run(`brandState.batchSelected = [${JSON.stringify(id)}];`);
  env.sandbox.document.getElementById = (domId) => {
    if (domId === 'brand-batch-year') return { value: '2024' };
    if (domId === 'brand-batch-status') return { value: 'active' };
    if (domId === 'brand-batch-apply') return { disabled: false, textContent: '' };
    return null;
  };
  await env.run('applyBrandBatchEdit()');
  assert.equal(env.calls.uploads.length, 1);
  assert.deepEqual(env.calls.rpc.map(c => c.fn), ['admin_update_brand_endorsement', 'admin_set_brand_gallery']);
});

// ================= D. 应援词署名与 SQL 签名 =================
const chantSrc = read('js/chant-ui.js');
const chantBlock = extractBlock(chantSrc, 'const CHANT_TABLE', '// ===== 1～5 星难度评价');

function createChantEnv({ store, remoteSongs = [], rpcHandler } = {}) {
  const storage = makeStorage();
  if (store !== undefined) storage.setJSON('onerland_fan_chants_v1', store);
  const calls = { rpc: [], errors: [], toasts: [] };
  const sandbox = {
    console,
    localStorage: storage.api,
    document: { addEventListener: () => {}, querySelector: () => null, getElementById: () => null },
    confirmModal: async () => true,
    showToast: (msg) => calls.toasts.push(String(msg)),
    toastError: (msg) => calls.errors.push(String(msg)),
    toastInfo: (msg) => calls.toasts.push(String(msg)),
    adminProxyRpc: async (fn, params) => {
      const snapshot = JSON.parse(JSON.stringify(params || {}));
      calls.rpc.push({ fn, params: snapshot });
      return rpcHandler(fn, snapshot);
    },
  };
  sandbox.window = sandbox;
  const context = vm.createContext(sandbox);
  vm.runInContext(chantBlock, context, { filename: 'js/chant-ui.js#round3' });
  vm.runInContext(`
    chantIsAdmin = () => true;
    adminProxyHasAuth = () => true;
    loadChantSongs = async () => {};
    renderChantPage = () => {};
    chantLoadedFromRemote = true;
  `, context);
  vm.runInContext(`chantRemoteSongs = ${JSON.stringify(remoteSongs)};`, context);
  return {
    storage, calls, context, sandbox,
    run: (code) => vm.runInContext(code, context),
    sync: () => vm.runInContext('syncLocalChantsToCloud()', context),
  };
}

await check('chant_admin_write_update_requires_explicit_submitter_flag', async () => {
  const env = createChantEnv({ store: { created: [], overrides: {}, deleted: [] }, rpcHandler: async () => ({ ok: true }) });
  const id = '123e4567-e89b-42d3-a456-426614174120';
  await env.run(`chantAdminWrite('updateChant', '${id}', { title: 't', category: 'ONER团歌', content: 'c' })`);
  assert.ok(!('p_submitter_nickname' in env.calls.rpc[0].params));
  assert.ok(!('p_update_submitter' in env.calls.rpc[0].params));
  await env.run(`chantAdminWrite('updateChant', '${id}', { title: 't', category: 'ONER团歌', content: 'c', submitter_nickname: null })`);
  assert.equal(env.calls.rpc[1].params.p_submitter_nickname, null);
  assert.equal(env.calls.rpc[1].params.p_update_submitter, true);
  await env.run(`chantAdminWrite('updateChant', '${id}', { title: 't', category: 'ONER团歌', content: 'c', submitter_nickname: ' 新署名 ' })`);
  assert.equal(env.calls.rpc[2].params.p_submitter_nickname, '新署名');
  assert.equal(env.calls.rpc[2].params.p_update_submitter, true);
  await env.run(`chantAdminWrite('createChant', '', { title: 't', category: 'ONER团歌', content: 'c' })`);
  assert.ok(!('p_submitter_nickname' in env.calls.rpc[3].params));
  assert.ok(!('p_update_submitter' in env.calls.rpc[3].params));
  await env.run(`chantAdminWrite('createChant', '', { title: 't', category: 'ONER团歌', content: 'c', submitter_nickname: '' })`);
  assert.equal(env.calls.rpc[4].params.p_submitter_nickname, null);
  assert.ok(!('p_update_submitter' in env.calls.rpc[4].params));
});

await check('chant_sync_uuid_override_missing_submitter_without_cache_stops_and_keeps_draft', async () => {
  const id = '123e4567-e89b-42d3-a456-426614174121';
  const env = createChantEnv({
    store: { created: [], overrides: { [id]: { title: '新标题', category: 'ONER团歌', content: '新正文' } }, deleted: [] },
    remoteSongs: [],
    rpcHandler: async (fn) => { throw new Error(`unexpected rpc ${fn}`); },
  });
  await env.sync();
  assert.equal(env.calls.rpc.length, 0);
  const saved = env.storage.getJSON('onerland_fan_chants_v1');
  assert.ok(saved.overrides[id]);
  assert.match(env.calls.errors.join('\n'), /缓存不可用/);
  assert.match(env.calls.errors.join('\n'), /保留本地草稿/);
});

await check('chant_sync_uuid_override_missing_submitter_with_remote_error_stops_and_keeps_draft', async () => {
  const id = '123e4567-e89b-42d3-a456-426614174122';
  const env = createChantEnv({
    store: { created: [], overrides: { [id]: { title: '新标题', category: 'ONER团歌', content: '新正文' } }, deleted: [] },
    remoteSongs: [{ id, title: '旧标题', category: 'ONER团歌', content: '旧正文', submitter_nickname: '云端署名' }],
    rpcHandler: async (fn) => { throw new Error(`unexpected rpc ${fn}`); },
  });
  env.run('chantLoadedFromRemote = false; chantState.error = "云端应援词读取失败";');
  await env.sync();
  assert.equal(env.calls.rpc.length, 0);
  assert.ok(env.storage.getJSON('onerland_fan_chants_v1').overrides[id]);
  assert.match(env.calls.errors.join('\n'), /云端应援词读取失败/);
});

await check('chant_sync_reliable_cache_sends_update_flag_with_existing_submitter', async () => {
  const id = '123e4567-e89b-42d3-a456-426614174123';
  const env = createChantEnv({
    store: { created: [], overrides: { [id]: { title: '新标题', category: 'ONER团歌', content: '新正文' } }, deleted: [] },
    remoteSongs: [{ id, title: '旧标题', category: 'ONER团歌', content: '旧正文', submitter_nickname: '云端署名' }],
    rpcHandler: async (fn) => {
      if (fn === 'admin_update_fan_chant') return { ok: true, id };
      throw new Error(`unexpected rpc ${fn}`);
    },
  });
  await env.sync();
  assert.deepEqual(env.calls.rpc.map(c => c.fn), ['admin_update_fan_chant']);
  assert.equal(env.calls.rpc[0].params.p_submitter_nickname, '云端署名');
  assert.equal(env.calls.rpc[0].params.p_update_submitter, true);
  const savedAfterChant = env.storage.getJSON('onerland_fan_chants_v1');
  assert.equal(savedAfterChant.overrides[id], undefined);
  assert.equal(savedAfterChant.created.length, 0);
});

await check('chant_sql_proxy_select_signature_static_checks', async () => {
  const sql = read('sql/fan_chants.sql');
  const sqlMirror = read('supabase/fan_chants.sql');
  assert.equal(sql, sqlMirror, 'sql/fan_chants.sql and supabase/fan_chants.sql must stay mirrored');
  assert.match(sql, /p_update_submitter boolean default false/);
  assert.match(sql, /when coalesce\(p_update_submitter, false\)/);
  assert.match(sql, /admin_update_fan_chant\(text, uuid, text, text, text, text, text, text, text, boolean\)/);
  assert.ok(!/revoke all on function public\.admin_update_fan_chant\(text, uuid, text, text, text, text, text, text, text\)/.test(sql));
  assert.ok(!/grant execute on function public\.admin_update_fan_chant\(text, uuid, text, text, text, text, text, text, text\)/.test(sql));
  const migration = read('sql/20270102_m01_round2_new19_service_role_grants.sql');
  assert.match(migration, /public\.admin_update_fan_chant\(text,uuid,text,text,text,text,text,text,text,boolean\)/);
  assert.match(migration, /revoke execute on function public\.admin_update_fan_chant\(text, uuid, text, text, text, text, text, text, text, boolean\) from public, anon, authenticated;/);
  assert.match(read('functions/api/admin-rpc.js'), /p_update_submitter: \{ type: 'boolean', optional: true, nullable: true \}/);
  assert.match(chantSrc, /const baseFields = 'id,title,category,album,video_url,content,created_at,submitter_nickname'/);
});

await check('admin_rpc_proxy_uses_service_role_and_null_credentials', async () => {
  const proxySrc = read('functions/api/admin-rpc.js');
  assert.match(proxySrc, /'Authorization': `Bearer \$\{env\.SUPABASE_SERVICE_ROLE_KEY\}`/);
  assert.match(proxySrc, /const credentialName = spec\.credential \|\| 'p_admin_key';/);
  assert.match(proxySrc, /out\[credentialName\] = null;/);
  assert.doesNotMatch(proxySrc, /env\.ADMIN_PASSWORD/);
  assert.match(proxySrc, /if \(!env\.SUPABASE_URL \|\| !env\.SUPABASE_SERVICE_ROLE_KEY\) \{/);
});

console.log(`PASS ${results.length}/${results.length}: ${results.join(', ')}`);
