// M01 第二轮增量修复运行级测试（Node VM 沙箱 + mock fetch / localStorage）。
// 仅执行真实前端函数与逻辑，不连接数据库、不访问网络、不使用真实密钥。
// 运行：node scripts/test_m01_round2_runtime.mjs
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

function jsonResponse(status, data) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async json() { return data; },
  };
}

// ---------- 商务档案：同步丢图集/年份、旧分类、key 命中比较 ----------
function createBrandEnv({ store, remoteRows = [], rpcHandler, admin = true } = {}) {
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
    fetch: async () => { throw new Error('unexpected direct fetch in brand sync test'); },
    showToast: (msg) => calls.toasts.push(String(msg)),
    toastError: (msg) => calls.errors.push(String(msg)),
    toastInfo: (msg) => calls.toasts.push(String(msg)),
    publicDataCacheClear: () => {},
    publicDataCacheRead: () => null,
    publicDataCacheWrite: () => {},
    normalizeMediaUrl: (v) => String(v || ''),
    uploadInlineMediaIfNeeded: async (src) => { calls.uploads.push(String(src || '')); return String(src || ''); },
    adminProxyRpc: async (fn, params) => {
      const snapshot = JSON.parse(JSON.stringify(params || {}));
      calls.rpc.push({ fn, params: snapshot });
      return rpcHandler(fn, snapshot);
    },
  };
  sandbox.window = sandbox;
  const context = vm.createContext(sandbox);
  vm.runInContext(read('js/brand-ui.js'), context, { filename: 'js/brand-ui.js' });
  vm.runInContext(`brandIsAdmin = () => ${admin ? 'true' : 'false'};`, context);
  vm.runInContext('loadBrands = async () => {}; renderBrandPage = () => {}; brandLoadedRemote = true;', context);
  vm.runInContext(`brandRemoteRows = ${JSON.stringify(remoteRows)};`, context);
  return {
    storage, calls, context, sandbox,
    run: (code) => vm.runInContext(code, context),
    sync: () => vm.runInContext('syncLocalBrandsToCloud()', context),
  };
}

await check('brand_create_gallery_failure_persists_override_and_retry_updates_same_id', async () => {
  const galleryUrls = ['https://cdn.example/a.jpg', 'https://cdn.example/b.jpg'];
  let galleryShouldFail = true;
  const remoteRow = {
    id: '123e4567-e89b-42d3-a456-426614174000',
    brand_name: '品牌A', title: '品牌代言人', artist: 'ONER全员',
    is_active: true, announce_date: '2024-05-01', poster_url: galleryUrls[0],
    poster_urls: [], coop_year: null,
  };
  const env = createBrandEnv({
    store: {
      created: [{
        brand: '品牌A', title: '品牌代言人', category: 'ONER全员', isActive: true,
        announceDate: '2024-05-01', posterUrl: galleryUrls[0], posterUrls: galleryUrls, coopYear: '2024',
      }],
      overrides: {}, deleted: [],
    },
    remoteRows: [],
    rpcHandler: async (fn, params) => {
      if (fn === 'admin_create_brand_endorsement') return { ok: true, row: remoteRow };
      if (fn === 'admin_set_brand_gallery') {
        if (galleryShouldFail) {
          const err = new Error('gallery write failed');
          err.status = 502;
          err.code = 'upstream unavailable';
          throw err;
        }
        return { ok: true, row: { ...remoteRow, poster_urls: galleryUrls, poster_url: galleryUrls[0], coop_year: 2024 } };
      }
      if (fn === 'admin_update_brand_endorsement') {
        return { ok: true, row: { ...remoteRow, poster_urls: [], coop_year: null } };
      }
      throw new Error(`unexpected rpc ${fn}`);
    },
  });

  await env.sync();
  assert.deepEqual(env.calls.rpc.map(c => c.fn), ['admin_create_brand_endorsement', 'admin_set_brand_gallery']);
  assert.equal(env.calls.rpc[1].params.p_id, remoteRow.id);
  assert.deepEqual(env.calls.rpc[1].params.p_poster_urls, galleryUrls);
  assert.equal(env.calls.rpc[1].params.p_coop_year, 2024);

  let saved = env.storage.getJSON('onerland_brand_endorsements_v1');
  assert.equal(saved.created.length, 0);
  assert.ok(saved.overrides[remoteRow.id], 'gallery failure must move draft to overrides[remoteId]');
  assert.deepEqual(saved.overrides[remoteRow.id].posterUrls, galleryUrls);
  assert.equal(String(saved.overrides[remoteRow.id].coopYear), '2024');
  assert.match(env.calls.errors.join('\n'), /图集\/合作年份未写入/);

  // 第二次同步：按远端 ID 更新并重试图集，不得再次创建
  env.run(`brandRemoteRows = ${JSON.stringify([remoteRow])};`);
  env.calls.rpc.length = 0;
  env.calls.errors.length = 0;
  galleryShouldFail = false;
  await env.sync();
  assert.deepEqual(env.calls.rpc.map(c => c.fn), ['admin_update_brand_endorsement', 'admin_set_brand_gallery']);
  assert.equal(env.calls.rpc[0].params.p_id, remoteRow.id);
  assert.equal(env.calls.rpc[1].params.p_id, remoteRow.id);
  assert.deepEqual(env.calls.rpc[1].params.p_poster_urls, galleryUrls);
  assert.equal(env.calls.rpc[1].params.p_coop_year, 2024);
  assert.equal(env.storage.api.getItem('onerland_brand_endorsements_v1'), null);
});

await check('brand_legacy_category_preserved_and_blocked_without_cloud_calls', async () => {
  const remoteRow = {
    id: '123e4567-e89b-42d3-a456-426614174001', brand_name: '旧品牌', title: '大使',
    artist: '木子洋、灵超', is_active: true, announce_date: '2023-01-01', poster_urls: [], coop_year: null,
  };
  const env = createBrandEnv({
    store: {
      created: [
        { brand: '旧品牌', title: '大使', category: '木子洋、灵超', announceDate: '2023-01-01' },
        { brand: '新品牌', title: '挚友', category: '岳岳', announceDate: '' },
      ],
      overrides: {}, deleted: [],
    },
    remoteRows: [],
    rpcHandler: async (fn, params) => {
      if (fn === 'admin_import_brand_endorsements') return { ok: true, count: params.p_rows.length };
      throw new Error(`unexpected rpc ${fn}`);
    },
  });
  assert.equal(env.run('normalizeBrandRecord({ artist: "木子洋、灵超" }).category'), '木子洋、灵超');
  assert.equal(env.run('normalizeBrandRecord({ artist: "未知组合" }).category'), '未知组合');
  assert.equal(env.run('brandCloudRow({ brand: "x", title: "y", category: "木子洋、灵超" }).artist'), '木子洋、灵超');
  assert.equal(env.run('brandCategoryCloudSupported("木子洋、灵超")'), false);

  await env.sync();
  assert.deepEqual(env.calls.rpc.map(c => c.fn), ['admin_import_brand_endorsements']);
  assert.deepEqual(env.calls.rpc[0].params.p_rows.map(r => r.brand_name), ['新品牌']);
  const saved = env.storage.getJSON('onerland_brand_endorsements_v1');
  assert.equal(saved.created.length, 1);
  assert.equal(saved.created[0].brand, '旧品牌');
  assert.equal(saved.created[0].category, '木子洋、灵超');
  assert.match(env.calls.errors.join('\n'), /暂不支持写入云端/);
});

await check('brand_editor_blocks_legacy_category_before_gallery_upload_or_rpc', async () => {
  const env = createBrandEnv({ store: { created: [], overrides: {}, deleted: [] }, remoteRows: [] });
  env.run(`brandFormGallery = ['data:image/png;base64,AAAA'];`);
  env.sandbox.document.getElementById = (id) => {
    if (id === 'brand-form-name') return { value: '旧品牌', focus() {} };
    if (id === 'brand-form-title') return { value: '大使', focus() {} };
    if (id === 'brand-form-date') return { value: '2023-01-01' };
    if (id === 'brand-form-note') return { value: '' };
    if (id === 'brand-form-url') return { value: '' };
    if (id === 'brand-form-year') return { value: '' };
    return null;
  };
  env.sandbox.document.querySelector = (sel) => {
    if (sel.includes('brand-category')) return { value: '木子洋、灵超' };
    if (sel.includes('brand-status')) return { value: 'active' };
    return null;
  };
  await env.run('submitBrandEditor()');
  assert.equal(env.calls.rpc.length, 0);
  assert.match(env.calls.errors.join('\n'), /暂不支持写入云端/);
});

await check('brand_key_match_only_removes_draft_when_actual_gallery_and_year_equal', async () => {
  const urls = ['https://cdn.example/x.jpg', 'https://cdn.example/y.jpg'];
  const remoteEmpty = {
    id: '123e4567-e89b-42d3-a456-426614174002', brand_name: '品牌B', title: '挚友',
    artist: '岳岳', is_active: true, announce_date: '2024-03-03', poster_url: urls[0],
    poster_urls: [], coop_year: 2024,
  };
  const env = createBrandEnv({
    store: {
      created: [{ brand: '品牌B', title: '挚友', category: '岳岳', announceDate: '2024-03-03', posterUrls: urls, coopYear: '2024' }],
      overrides: {}, deleted: [],
    },
    remoteRows: [remoteEmpty],
    rpcHandler: async (fn) => {
      if (fn === 'admin_update_brand_endorsement') return { ok: true, row: remoteEmpty };
      if (fn === 'admin_set_brand_gallery') return { ok: true, row: { ...remoteEmpty, poster_urls: urls } };
      throw new Error(`unexpected rpc ${fn}`);
    },
  });
  await env.sync();
  assert.deepEqual(env.calls.rpc.map(c => c.fn), ['admin_update_brand_endorsement', 'admin_set_brand_gallery']);
  assert.equal(env.calls.rpc[0].params.p_id, remoteEmpty.id);
  assert.equal(env.storage.api.getItem('onerland_brand_endorsements_v1'), null);

  const remoteComplete = { ...remoteEmpty, poster_urls: urls };
  const env2 = createBrandEnv({
    store: {
      created: [{ brand: '品牌B', title: '挚友', category: '岳岳', announceDate: '2024-03-03', posterUrls: urls, coopYear: '2024' }],
      overrides: {}, deleted: [],
    },
    remoteRows: [remoteComplete],
    rpcHandler: async (fn) => { throw new Error(`unexpected rpc ${fn}`); },
  });
  await env2.sync();
  assert.equal(env2.calls.rpc.length, 0);
  assert.equal(env2.storage.api.getItem('onerland_brand_endorsements_v1'), null);
});

await check('brand_update_always_calls_gallery_even_when_gallery_and_year_empty', async () => {
  const remoteRow = {
    id: '123e4567-e89b-42d3-a456-426614174003', brand_name: '品牌C', title: '大使',
    artist: '灵超', is_active: true, announce_date: '2022-01-01', poster_url: 'https://cdn.example/old.jpg',
    poster_urls: ['https://cdn.example/old.jpg'], coop_year: 2022,
  };
  const env = createBrandEnv({
    store: {
      created: [],
      overrides: {
        [remoteRow.id]: { brand: '品牌C', title: '大使', category: '灵超', announceDate: '', posterUrls: [], coopYear: '' },
      },
      deleted: [],
    },
    remoteRows: [remoteRow],
    rpcHandler: async (fn) => {
      if (fn === 'admin_update_brand_endorsement') return { ok: true, row: remoteRow };
      if (fn === 'admin_set_brand_gallery') return { ok: true, row: { ...remoteRow, poster_urls: [], coop_year: 2022 } };
      throw new Error(`unexpected rpc ${fn}`);
    },
  });
  await env.sync();
  assert.deepEqual(env.calls.rpc.map(c => c.fn), ['admin_update_brand_endorsement', 'admin_set_brand_gallery']);
  assert.deepEqual(env.calls.rpc[1].params.p_poster_urls, []);
  assert.equal(env.calls.rpc[1].params.p_coop_year, null);
});

// ---------- 应援词：署名保留 / 显式清空 ----------
const chantSrc = read('js/chant-ui.js');
const chantEnd = chantSrc.indexOf('// ===== 1～5 星难度评价');
assert.ok(chantEnd > 0);
const chantBlock = chantSrc.slice(0, chantEnd);

function createChantEnv({ store, remoteSongs = [], rpcHandler } = {}) {
  const storage = makeStorage();
  if (store !== undefined) storage.setJSON('onerland_fan_chants_v1', store);
  const calls = { rpc: [], errors: [], toasts: [] };
  const sandbox = {
    console,
    localStorage: storage.api,
    document: {
      addEventListener: () => {},
      querySelector: () => null,
      getElementById: () => null,
    },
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
  vm.runInContext(chantBlock, context, { filename: 'js/chant-ui.js#sync' });
  vm.runInContext(`
    chantIsAdmin = () => true;
    adminProxyHasAuth = () => true;
    loadChantSongs = async () => {};
    renderChantPage = () => {};
  `, context);
  vm.runInContext(`chantRemoteSongs = ${JSON.stringify(remoteSongs)};`, context);
  return {
    storage, calls, context, sandbox,
    run: (code) => vm.runInContext(code, context),
    sync: () => vm.runInContext('syncLocalChantsToCloud()', context),
  };
}

await check('chant_sync_sends_trimmed_submitter_on_create', async () => {
  const env = createChantEnv({
    store: {
      created: [{ id: 'local-1', title: '歌名', category: 'ONER团歌', content: '正文', submitter_nickname: '  小明  ' }],
      overrides: {}, deleted: [],
    },
    rpcHandler: async (fn) => {
      if (fn === 'admin_create_fan_chant') return { ok: true, id: '123e4567-e89b-42d3-a456-426614174010', title: '歌名' };
      throw new Error(`unexpected rpc ${fn}`);
    },
  });
  await env.sync();
  assert.deepEqual(env.calls.rpc.map(c => c.fn), ['admin_create_fan_chant']);
  assert.equal(env.calls.rpc[0].params.p_submitter_nickname, '小明');
});

await check('chant_sync_preserves_remote_submitter_when_local_override_lacks_field', async () => {
  const remoteId = '123e4567-e89b-42d3-a456-426614174011';
  const env = createChantEnv({
    store: {
      created: [],
      overrides: { [remoteId]: { title: '新标题', category: 'ONER团歌', content: '新正文' } },
      deleted: [],
    },
    remoteSongs: [{ id: remoteId, title: '旧标题', category: 'ONER团歌', content: '旧正文', submitter_nickname: '云端署名' }],
    rpcHandler: async (fn) => {
      if (fn === 'admin_update_fan_chant') return { ok: true, id: remoteId };
      throw new Error(`unexpected rpc ${fn}`);
    },
  });
  await env.sync();
  assert.deepEqual(env.calls.rpc.map(c => c.fn), ['admin_update_fan_chant']);
  assert.equal(env.calls.rpc[0].params.p_submitter_nickname, '云端署名');
});

await check('chant_sync_explicit_empty_submitter_clears_signature', async () => {
  const remoteId = '123e4567-e89b-42d3-a456-426614174012';
  const env = createChantEnv({
    store: {
      created: [],
      overrides: { [remoteId]: { title: '新标题', category: 'ONER团歌', content: '新正文', submitter_nickname: '' } },
      deleted: [],
    },
    remoteSongs: [{ id: remoteId, title: '旧标题', category: 'ONER团歌', content: '旧正文', submitter_nickname: '云端署名' }],
    rpcHandler: async (fn) => {
      if (fn === 'admin_update_fan_chant') return { ok: true, id: remoteId };
      throw new Error(`unexpected rpc ${fn}`);
    },
  });
  await env.sync();
  assert.deepEqual(env.calls.rpc.map(c => c.fn), ['admin_update_fan_chant']);
  assert.equal(env.calls.rpc[0].params.p_submitter_nickname, null);
});

await check('chant_admin_write_omits_submitter_param_when_payload_lacks_field', async () => {
  const env = createChantEnv({
    store: { created: [], overrides: {}, deleted: [] },
    rpcHandler: async () => ({ ok: true }),
  });
  await env.run(`chantAdminWrite('createChant', '', { title: 't', category: 'ONER团歌', content: 'c' })`);
  assert.equal(env.calls.rpc.length, 1);
  assert.ok(!('p_submitter_nickname' in env.calls.rpc[0].params));
  await env.run(`chantAdminWrite('updateChant', '123e4567-e89b-42d3-a456-426614174013', { title: 't', category: 'ONER团歌', content: 'c', submitter_nickname: null })`);
  assert.equal(env.calls.rpc[1].params.p_submitter_nickname, null);
});

// ---------- adminApi 401/403 状态保留 + parser 识别 ----------
const adminUiSrc = read('js/admin-ui.js');
const adminApiStart = adminUiSrc.indexOf('function extractAdminApiErrorMessage');
const adminApiEnd = adminUiSrc.indexOf('// ================= 🚚 保存前把内嵌 Base64', adminApiStart);
assert.ok(adminApiStart > 0 && adminApiEnd > adminApiStart);
const adminApiBlock = adminUiSrc.slice(adminApiStart, adminApiEnd);

function createAdminApiEnv({ headers = {}, fetchResponse }) {
  const calls = { clearAdminToken: 0, syncAuthState: 0, unlock: 0 };
  const tokenState = { headers: { ...headers } };
  const sandbox = {
    console,
    normalizeTicketWritePayload: (p) => p,
    isCloudTicketId: () => true,
    getAdminRequestHeaders: () => ({ ...tokenState.headers }),
    clearAdminToken: () => { calls.clearAdminToken += 1; delete tokenState.headers['X-Admin-Token']; },
    syncAuthState: () => { calls.syncAuthState += 1; },
    openAdminUnlockModal: () => { calls.unlock += 1; },
    setTimeout: (fn) => fn(),
    fetch: async () => jsonResponse(fetchResponse.status, fetchResponse.body),
  };
  const context = vm.createContext(sandbox);
  vm.runInContext(adminApiBlock, context, { filename: 'js/admin-ui.js#adminApi' });
  return { calls, tokenState, api: { adminApi: (action, payload, id) => vm.runInContext(`adminApi(${JSON.stringify(action)}, ${JSON.stringify(payload || {})}, ${JSON.stringify(id || '')})`, context) } };
}

await check('admin_api_preserves_401_403_and_business_status', async () => {
  let env = createAdminApiEnv({
    headers: { 'X-Admin-Token': 'token-present', Authorization: 'Bearer user' },
    fetchResponse: { status: 401, body: { error: 'unauthorized' } },
  });
  await assert.rejects(() => env.api.adminApi('createTicket', {}), (err) => {
    assert.equal(err.status, 401);
    assert.equal(err.code, 'unauthorized');
    return true;
  });
  assert.equal(env.calls.clearAdminToken, 1);
  assert.equal(env.calls.syncAuthState, 1);
  assert.equal(env.calls.unlock, 1);

  env = createAdminApiEnv({
    headers: { 'X-Admin-Token': 'token-present', Authorization: 'Bearer user' },
    fetchResponse: { status: 403, body: { error: 'forbidden' } },
  });
  await assert.rejects(() => env.api.adminApi('createTicket', {}), (err) => {
    assert.equal(err.status, 403);
    assert.equal(err.code, 'forbidden');
    return true;
  });
  assert.equal(env.calls.clearAdminToken, 0);
  assert.equal(env.calls.syncAuthState, 0);
  assert.equal(env.calls.unlock, 0);

  env = createAdminApiEnv({
    headers: {},
    fetchResponse: { status: 200, body: { ok: true, data: {} } },
  });
  await assert.rejects(() => env.api.adminApi('createTicket', {}), (err) => {
    assert.equal(err.status, 401);
    assert.equal(err.code, 'unauthorized');
    return true;
  });

  env = createAdminApiEnv({
    headers: { 'X-Admin-Token': 'token-present' },
    fetchResponse: { status: 400, body: { error: 'bad request' } },
  });
  await assert.rejects(() => env.api.adminApi('createTicket', {}), (err) => {
    assert.equal(err.status, 400);
    assert.equal(err.code, 'bad request');
    return true;
  });
  assert.equal(env.calls.clearAdminToken, 0);
});

const parserSrc = read('js/parser.js');
const parserFnStart = parserSrc.indexOf('function isTourBatchAuthError');
const parserFnEnd = parserSrc.indexOf('function singleTicketPayloadFromBatch', parserFnStart);
assert.ok(parserFnStart > 0 && parserFnEnd > parserFnStart);
const parserFnBlock = parserSrc.slice(parserFnStart, parserFnEnd);
const parserCtx = vm.createContext({});
vm.runInContext(parserFnBlock, parserCtx);

await check('parser_auth_check_only_401_not_403_or_business_400', async () => {
  assert.equal(vm.runInContext('isTourBatchAuthError({ status: 401 })', parserCtx), true);
  assert.equal(vm.runInContext('isTourBatchAuthError({ status: 403 })', parserCtx), false);
  assert.equal(vm.runInContext('isTourBatchAuthError({ status: 403, code: "forbidden" })', parserCtx), false);
  assert.equal(vm.runInContext('isTourBatchAuthError({ status: 400, code: "bad request" })', parserCtx), false);
  assert.equal(vm.runInContext('isTourBatchAuthError({ status: 0, code: "timeout" })', parserCtx), false);
});

// ---------- store.js 管理员代理超时 / Token 保留 / 参数剥离 ----------
const storeSrc = read('js/store.js');
const storeStart = storeSrc.indexOf('// ===== 管理员 RPC 同源代理统一通道 =====');
const storeEnd = storeSrc.indexOf('// 🗑️ 管理员清空', storeStart);
assert.ok(storeStart > 0 && storeEnd > storeStart);
const storeBlock = storeSrc.slice(storeStart, storeEnd);

function createStoreProxyEnv({ fetchHandler, authHeaders = { 'X-Admin-Token': 'admin-token-SENTINEL' } }) {
  const calls = { fetch: [], clearFeedbackAdminKey: 0, clearAdminToken: 0, saveSession: [], syncAuthState: 0, unlock: 0 };
  const headersState = { headers: { ...authHeaders } };
  const sandbox = {
    console,
    AbortController,
    setTimeout: (fn) => globalThis.setTimeout(fn, 5),
    clearTimeout: (id) => globalThis.clearTimeout(id),
    fetch: async (url, init) => {
      calls.fetch.push({ url: String(url), init, body: init && init.body ? JSON.parse(init.body) : null });
      return fetchHandler(url, init);
    },
    getAdminRequestHeaders: () => ({ ...headersState.headers }),
    clearFeedbackAdminKey: () => { calls.clearFeedbackAdminKey += 1; },
    clearAdminToken: () => { calls.clearAdminToken += 1; delete headersState.headers['X-Admin-Token']; },
    saveSession: (s) => calls.saveSession.push(s),
    syncAuthState: () => { calls.syncAuthState += 1; },
    openAdminUnlockModal: () => { calls.unlock += 1; },
  };
  const context = vm.createContext(sandbox);
  vm.runInContext(storeBlock, context, { filename: 'js/store.js#admin-proxy' });
  return { calls, headersState, api: { adminProxyRpc: (fn, p) => vm.runInContext(`adminProxyRpc(${JSON.stringify(fn)}, ${JSON.stringify(p || {})})`, context) } };
}

await check('store_proxy_timeout_sets_timeout_code_and_keeps_token', async () => {
  const env = createStoreProxyEnv({
    fetchHandler: (url, init) => new Promise((_, reject) => {
      const onAbort = () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
      if (init.signal && init.signal.aborted) onAbort();
      else if (init.signal) init.signal.addEventListener('abort', onAbort, { once: true });
    }),
  });
  await assert.rejects(() => env.api.adminProxyRpc('admin_get_feedbacks', {}), (err) => {
    assert.equal(err.status, 0);
    assert.equal(err.code, 'timeout');
    return true;
  });
  assert.equal(env.calls.clearAdminToken, 0);
  assert.equal(env.calls.clearFeedbackAdminKey, 0);
  assert.equal(env.calls.syncAuthState, 0);
  assert.equal(env.calls.unlock, 0);
});

await check('store_proxy_403_502_network_do_not_clear_token', async () => {
  for (const handler of [
    async () => jsonResponse(403, { error: 'forbidden' }),
    async () => jsonResponse(502, { error: 'upstream unavailable' }),
    async () => { throw new Error('network down'); },
  ]) {
    const env = createStoreProxyEnv({ fetchHandler: handler });
    await assert.rejects(() => env.api.adminProxyRpc('admin_get_feedbacks', {}));
    assert.equal(env.calls.clearAdminToken, 0);
    assert.equal(env.calls.clearFeedbackAdminKey, 0);
    assert.equal(env.calls.unlock, 0);
  }
});

await check('store_proxy_strips_both_admin_key_and_passcode', async () => {
  const env = createStoreProxyEnv({
    fetchHandler: async () => jsonResponse(200, { ok: true }),
  });
  await env.api.adminProxyRpc('admin_get_pending_media_submissions', {
    p_admin_key: 'key-SENTINEL', p_passcode: 'pass-SENTINEL', p_keep: 'ok',
  });
  assert.deepEqual(env.calls.fetch[0].body.params, { p_keep: 'ok' });
});

await check('admin_rpc_proxy_uses_null_placeholder_without_admin_password', async () => {
  const proxySrc = read('functions/api/admin-rpc.js');
  assert.match(proxySrc, /const credentialName = spec\.credential \|\| 'p_admin_key';/);
  assert.match(proxySrc, /out\[credentialName\] = null;/);
  assert.doesNotMatch(proxySrc, /env\.ADMIN_PASSWORD/);
  assert.match(proxySrc, /env\.SUPABASE_SERVICE_ROLE_KEY/);
});

// ---------- 旧代理包装器防御性剥离 p_passcode 与超时 ----------
function extractBlock(src, startMarker, endMarker) {
  const start = src.indexOf(startMarker);
  const end = src.indexOf(endMarker, start);
  assert.ok(start >= 0 && end > start, `block not found: ${startMarker}`);
  return src.slice(start, end);
}

async function testLegacyWrapperTimeout({ file, startMarker, endMarker, fnName, callExpr }) {
  const block = extractBlock(read(file), startMarker, endMarker);
  const calls = { fetch: [] };
  const sandbox = {
    console,
    AbortController,
    setTimeout: (fn) => globalThis.setTimeout(fn, 5),
    clearTimeout: (id) => globalThis.clearTimeout(id),
    getAdminRequestHeaders: () => ({ 'X-Admin-Token': 'admin-token-SENTINEL' }),
    AppState: { adminToken: 'admin-token-SENTINEL' },
    fetch: async (url, init) => {
      calls.fetch.push({ url: String(url), init, body: init && init.body ? JSON.parse(init.body) : null });
      return new Promise((_, reject) => {
        const onAbort = () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
        if (init.signal && init.signal.aborted) onAbort();
        else if (init.signal) init.signal.addEventListener('abort', onAbort, { once: true });
      });
    },
  };
  const context = vm.createContext(sandbox);
  vm.runInContext(block, context, { filename: `${file}#legacy-proxy` });
  await assert.rejects(() => vm.runInContext(callExpr, context), (err) => {
    assert.equal(err.status, 0);
    assert.equal(err.code, 'timeout');
    return true;
  });
  assert.equal(calls.fetch.length, 1);
  assert.deepEqual(calls.fetch[0].body.params, { p_keep: 'ok' });
}

await check('feedback_proxy_timeout_and_strips_passcode', async () => {
  await testLegacyWrapperTimeout({
    file: 'js/feedback-ui.js',
    startMarker: 'const FEEDBACK_ADMIN_PROXY_TIMEOUT_MS',
    endMarker: '// 18 个管理 RPC 统一走同源',
    callExpr: 'feedbackAdminRpcOnce("admin_get_feedbacks", { p_admin_key: "k-SENTINEL", p_passcode: "p-SENTINEL", p_keep: "ok" })',
  });
});

await check('out_wall_proxy_timeout_and_strips_passcode', async () => {
  await testLegacyWrapperTimeout({
    file: 'js/out-wall.js',
    startMarker: 'const OW_ADMIN_PROXY_TIMEOUT_MS',
    endMarker: 'async function owAdminRpc',
    callExpr: 'owAdminProxyRpc("admin_list_out_items", { p_admin_key: "k-SENTINEL", p_passcode: "p-SENTINEL", p_keep: "ok" })',
  });
});

await check('show_demand_proxy_timeout_and_strips_passcode', async () => {
  await testLegacyWrapperTimeout({
    file: 'js/show-demand.js',
    startMarker: 'const SD_ADMIN_PROXY_TIMEOUT_MS',
    endMarker: '// ---------- 管理员审核台',
    callExpr: 'sdAdminProxyRpc("admin_list_show_demands", { p_admin_key: "k-SENTINEL", p_passcode: "p-SENTINEL", p_keep: "ok" })',
  });
});

await check('admin_pending_proxy_timeout_and_strips_passcode', async () => {
  const block = extractBlock(read('js/admin-pending.js'), 'const ADMIN_PENDING_PROXY_TIMEOUT_MS', '// 队列对应的表');
  const calls = { fetch: [] };
  const sandbox = {
    console,
    AbortController,
    setTimeout: (fn) => globalThis.setTimeout(fn, 5),
    clearTimeout: (id) => globalThis.clearTimeout(id),
    adminProxyHeaders: () => ({ 'Content-Type': 'application/json', 'X-Admin-Token': 'admin-token-SENTINEL' }),
    fetch: async (url, init) => {
      calls.fetch.push({ url: String(url), init, body: init && init.body ? JSON.parse(init.body) : null });
      return new Promise((_, reject) => {
        const onAbort = () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
        if (init.signal && init.signal.aborted) onAbort();
        else if (init.signal) init.signal.addEventListener('abort', onAbort, { once: true });
      });
    },
  };
  const context = vm.createContext(sandbox);
  vm.runInContext(block, context, { filename: 'js/admin-pending.js#proxy' });
  await assert.rejects(() => vm.runInContext('adminProxyRpc("admin_get_feedbacks", { p_admin_key: "k-SENTINEL", p_passcode: "p-SENTINEL", p_keep: "ok" })', context), (err) => {
    assert.equal(err.status, 0);
    assert.equal(err.code, 'timeout');
    return true;
  });
  assert.deepEqual(calls.fetch[0].body.params, { p_keep: 'ok' });
});

console.log(`PASS ${results.length}/${results.length}: ${results.join(', ')}`);
