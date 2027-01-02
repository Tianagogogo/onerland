// 本地静态验证：18 个管理 RPC 的代理白名单、前端切换路径与 SQL 迁移定义。
// 不连接数据库，不执行 SQL；不能替代真实数据库/线上验收。
// 运行：node scripts/test_m01_admin_frontend_switch.mjs
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';

const repo = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const read = (rel) => fs.readFileSync(path.join(repo, rel), 'utf8');

const NAMES_18 = [
  'admin_ban_show_demand_device',
  'admin_delete_feedback',
  'admin_delete_out_item',
  'admin_delete_show_demand',
  'admin_get_feedbacks',
  'admin_list_out_items',
  'admin_list_show_demands',
  'admin_list_wall_appeals',
  'admin_list_wall_entries',
  'admin_mark_feedback_read',
  'admin_reply_feedback',
  'admin_resolve_wall_appeal',
  'admin_review_out_item',
  'admin_review_show_demand',
  'admin_review_wall_entry',
  'admin_set_show_demand_trial',
  'admin_toggle_feedback_public',
  'admin_unban_show_demand_device',
];
const NAMES_19_NEW = [
  'admin_get_pending_checkin_spots',
  'admin_review_checkin_spot',
  'admin_create_checkin_spot',
  'admin_update_checkin_spot',
  'admin_create_fan_chant',
  'admin_update_fan_chant',
  'admin_delete_fan_chant',
  'admin_clear_security_votes',
  'admin_delete_ticket_seat',
  'admin_create_brand_endorsement',
  'admin_update_brand_endorsement',
  'admin_set_brand_endorsement_status',
  'admin_delete_brand_endorsement',
  'admin_import_brand_endorsements',
  'admin_set_brand_gallery',
  'admin_get_pending_endorsement_submissions',
  'admin_review_endorsement_submission',
  'admin_get_pending_media_submissions',
  'admin_review_media_submission',
];
const NAMES_37 = [...NAMES_18, ...NAMES_19_NEW];
const NAMES_13 = [
  'admin_ban_show_demand_device',
  'admin_delete_out_item',
  'admin_delete_show_demand',
  'admin_list_out_items',
  'admin_list_show_demands',
  'admin_list_wall_appeals',
  'admin_list_wall_entries',
  'admin_resolve_wall_appeal',
  'admin_review_out_item',
  'admin_review_show_demand',
  'admin_review_wall_entry',
  'admin_set_show_demand_trial',
  'admin_unban_show_demand_device',
];
const SIGS = {
  admin_get_feedbacks: 'text',
  admin_mark_feedback_read: 'text, text',
  admin_delete_feedback: 'text, text',
  admin_reply_feedback: 'text, text, text',
  admin_toggle_feedback_public: 'text, text, boolean',
  admin_list_show_demands: 'text, text, integer',
  admin_review_show_demand: 'text, bigint, text, text',
  admin_delete_show_demand: 'text, bigint',
  admin_ban_show_demand_device: 'text, text, text',
  admin_unban_show_demand_device: 'text, text',
  admin_set_show_demand_trial: 'text, boolean',
  admin_list_out_items: 'text, text, integer',
  admin_review_out_item: 'text, bigint, text, text',
  admin_delete_out_item: 'text, bigint',
  admin_list_wall_entries: 'text, text, integer',
  admin_review_wall_entry: 'text, bigint, text, text',
  admin_list_wall_appeals: 'text',
  admin_resolve_wall_appeal: 'text, bigint, text, text',
};
const normSig = (s) => s.replace(/\s+/g, ' ').trim();

const results = [];
function check(name, fn) {
  fn();
  results.push(name);
}

const adminRpcSrc = read('functions/api/admin-rpc.js');
const fbSrc = read('js/feedback-ui.js');
const owSrc = read('js/out-wall.js');
const sdSrc = read('js/show-demand.js');
const apSrc = read('js/admin-pending.js');

check('proxy_whitelist_matches_37', () => {
  const whitelist = [...adminRpcSrc.matchAll(/^\s*\['(admin_[a-z_]+)',\s*\{/gm)].map(m => m[1]);
  assert.equal(whitelist.length, 37);
  assert.equal(new Set(whitelist).size, 37);
  assert.deepEqual([...whitelist].sort(), [...NAMES_37].sort());
});

check('proxy_rejects_client_credentials_and_uses_null_placeholders', () => {
  assert.match(adminRpcSrc, /client_admin_key_forbidden/);
  assert.match(adminRpcSrc, /client_passcode_forbidden/);
  assert.match(adminRpcSrc, /const credentialName = spec\.credential \|\| 'p_admin_key';/);
  assert.match(adminRpcSrc, /out\[credentialName\] = null;/);
  assert.doesNotMatch(adminRpcSrc, /env\.ADMIN_PASSWORD/);
  assert.doesNotMatch(adminRpcSrc, /rawParams\.p_admin_key\s*;/);
  assert.doesNotMatch(adminRpcSrc, /ADMIN_PASSWORD[^\n]*console\.log/);
  assert.match(adminRpcSrc, /GLOBAL_MAX_BODY_BYTES = 1024 \* 1024/);
  assert.match(adminRpcSrc, /DEFAULT_RPC_MAX_BODY_BYTES = 64 \* 1024/);
  assert.match(adminRpcSrc, /CHECKIN_RPC_MAX_BODY_BYTES = 128 \* 1024/);
  assert.match(adminRpcSrc, /BRAND_RPC_MAX_BODY_BYTES = 256 \* 1024/);
  assert.match(adminRpcSrc, /BRAND_IMPORT_MAX_BODY_BYTES = 512 \* 1024/);
  assert.match(adminRpcSrc, /rpc_body_size/);
  assert.match(adminRpcSrc, /rpcName === 'admin_delete_ticket_seat' && code === 'P0001'/);
  assert.match(adminRpcSrc, /upstream admin config missing/);
});

check('phase1_revoke_exact_13_public_only', () => {
  const src = read('sql/20270101_m01_phase1_revoke_public_execute.sql');
  const rows = [...src.matchAll(/revoke execute on function public\.([a-z_]+)\(([^)]*)\) from public;/g)]
    .map(m => [m[1], normSig(m[2])]);
  assert.equal(rows.length, 13);
  assert.deepEqual(rows.map(r => r[0]).sort(), [...NAMES_13].sort());
  for (const [name, sig] of rows) assert.equal(sig, SIGS[name], `phase1 signature ${name}`);
  assert.doesNotMatch(src, /grant\s+execute/i);
  assert.doesNotMatch(src, /from\s+(anon|authenticated)/i);
  assert.doesNotMatch(src, /\b(trial_open|update|insert|delete)\b/i);
});

check('service_role_grants_exact_18', () => {
  const src = read('sql/20270101_m01_admin_rpc_service_role_grants.sql');
  const rows = [...src.matchAll(/grant execute on function public\.([a-z_]+)\(([^)]*)\) to service_role;/g)]
    .map(m => [m[1], normSig(m[2])]);
  assert.equal(rows.length, 18);
  assert.deepEqual(rows.map(r => r[0]).sort(), [...NAMES_18].sort());
  for (const [name, sig] of rows) assert.equal(sig, SIGS[name], `grant signature ${name}`);
  assert.doesNotMatch(src, /to\s+(public|anon|authenticated)/i);
  assert.doesNotMatch(src, /revoke\b/i);
});

check('screenshot_url_forward_migration_design', () => {
  const src = read('sql/20270101_m01_feedback_screenshot_url_fix.sql');
  const authFix = read('sql/20270101_m01_feedback_admin_auth_fix.sql');
  assert.match(src, /create or replace function public\.admin_get_feedbacks\(p_admin_key text\)/);
  assert.match(src, /public\._feedback_admin_ok\(p_admin_key\) is not true/);
  assert.match(src, /\bscreenshot_url\b/);
  assert.match(src, /revoke all on function public\.admin_get_feedbacks\(text\) from public, anon, authenticated;/);
  assert.match(src, /grant execute on function public\.admin_get_feedbacks\(text\) to anon, authenticated;/);
  assert.match(src, /notify pgrst, 'reload schema';/);
  assert.doesNotMatch(src, /\b(alter table|insert into|update|delete from)\b/i);
  assert.match(authFix, /\bscreenshot_url\b/);
});

check('feedback_ui_18_wrapper_uses_proxy_without_browser_key', () => {
  const start = fbSrc.indexOf('async function feedbackAdminRpcOnce');
  const end = fbSrc.indexOf('function feedbackShotUrls', start);
  assert.ok(start > 0 && end > start);
  const block = fbSrc.slice(start, end);
  assert.match(block, /(?:fetch|feedbackAdminProxyFetchWithTimeout)\('\/api\/admin-rpc'/);
  assert.match(block, /delete clean\.p_admin_key;/);
  assert.match(block, /delete clean\.p_passcode;/);
  assert.doesNotMatch(block, /\$\{SUPABASE_URL\}/);
  assert.doesNotMatch(block, /p_admin_key:\s*(key|adminKey)/);
  assert.doesNotMatch(block, /securityRpc\s*\(/);
});

check('out_wall_admin_wrapper_uses_proxy_without_browser_key', () => {
  const start = owSrc.indexOf('async function owAdminProxyRpc');
  const end = owSrc.indexOf('async function owLoadConfig', start);
  assert.ok(start > 0 && end > start);
  const block = owSrc.slice(start, end);
  assert.match(block, /owAdminProxyFetch\('\/api\/admin-rpc'/);
  assert.match(block, /delete clean\.p_admin_key;/);
  assert.match(block, /delete clean\.p_passcode;/);
  assert.doesNotMatch(block, /owRpcRaw\s*\(fnName/);
  assert.doesNotMatch(block, /p_admin_key:\s*key/);
});

check('show_demand_admin_wrapper_uses_proxy_without_browser_key', () => {
  const start = sdSrc.indexOf('async function sdAdminProxyRpc');
  const end = sdSrc.indexOf('function sdAdminSubtypeCount', start);
  assert.ok(start > 0 && end > start);
  const block = sdSrc.slice(start, end);
  assert.match(block, /sdAdminProxyFetch\('\/api\/admin-rpc'/);
  assert.match(block, /delete clean\.p_admin_key;/);
  assert.match(block, /delete clean\.p_passcode;/);
  assert.doesNotMatch(block, /sdRpcRaw\s*\(fnName/);
  assert.doesNotMatch(block, /p_admin_key:\s*key/);
});

check('admin_pending_all_queues_use_proxy', () => {
  const start = apSrc.indexOf('async function adminProxyRpc');
  const end = apSrc.indexOf('// 队列对应的表', start);
  assert.ok(start > 0 && end > start);
  const block = apSrc.slice(start, end);
  assert.match(block, /adminPendingProxyFetch\('\/api\/admin-rpc'/);
  assert.match(block, /delete clean\.p_admin_key;/);
  assert.match(block, /delete clean\.p_passcode;/);
  assert.ok(!apSrc.includes('rpcList('));
  assert.ok(!apSrc.includes('function adminKey('));
  assert.match(apSrc, /adminProxyRpc\('admin_get_feedbacks'/);
  assert.match(apSrc, /adminProxyRpc\('admin_get_pending_checkin_spots'/);
  assert.match(apSrc, /adminProxyRpc\('admin_get_pending_media_submissions'/);
  assert.match(apSrc, /adminProxyRpc\('admin_get_pending_endorsement_submissions'/);
  assert.match(apSrc, /adminPendingProxyFetch\('\/api\/admin\?status=pending&limit=50'/);
  assert.doesNotMatch(apSrc, /p_admin_key:\s*key/);
  assert.doesNotMatch(apSrc, /p_passcode:\s*key/);
  assert.match(apSrc, /if \(!hasProxyAuth\) \{ state\.keyMissing = true; return; \}/);
  assert.match(apSrc, /if \(isAdminProxyAuthError\(err\)\) \{/);
});

check('new_19_rpcs_migrated_to_same_origin_proxy', () => {
  const travel = read('js/travel-helper.js');
  const brand = read('js/brand-ui.js');
  const chant = read('js/chant-ui.js');
  const seat = read('js/ticket-seat-ui.js');
  const dailyUi = read('js/daily-ui.js');
  const dailyV2 = read('js/daily-v2.js');
  const store = read('js/store.js');
  const parser = read('js/parser.js');

  assert.match(travel, /async function checkinAdminRpc\(fnName, params\) \{[\s\S]*?return adminProxyRpc\(fnName, params \|\| \{\}\);/);
  assert.match(travel, /checkinAdminRpc\('admin_get_pending_checkin_spots', \{\}\)/);
  assert.match(travel, /checkinAdminRpc\('admin_update_checkin_spot'/);
  assert.match(travel, /checkinAdminRpc\('admin_create_checkin_spot'/);
  assert.match(travel, /checkinAdminRpc\('admin_review_checkin_spot'/);
  assert.ok(!travel.includes('p_admin_key'));
  assert.ok(!travel.includes('promptCheckinAdminKey'));
  assert.ok(!travel.includes('getCheckinAdminKey'));
  assert.ok(!travel.includes('admin-key-cancelled'));

  assert.match(brand, /async function brandAdminRpc\(fnName, params\) \{[\s\S]*?return adminProxyRpc\(fnName, params \|\| \{\}\);/);
  for (const fn of [
    'admin_update_brand_endorsement', 'admin_set_brand_gallery', 'admin_create_brand_endorsement',
    'admin_set_brand_endorsement_status', 'admin_delete_brand_endorsement', 'admin_import_brand_endorsements',
    'admin_get_pending_endorsement_submissions', 'admin_review_endorsement_submission',
  ]) assert.ok(brand.includes(fn), `brand-ui missing ${fn}`);
  assert.ok(!brand.includes('async function brandRpc('));
  assert.ok(!brand.includes('endorsementSubmissionRpc'));
  assert.ok(!brand.includes('endorsementAdminPasscode'));
  assert.ok(!brand.includes('p_admin_key'));
  assert.ok(!brand.includes('p_passcode'));
  assert.ok(!brand.includes('admin-key-cancelled'));
  assert.match(brand, /BRAND_GALLERY_MAX_COUNT = 9/);
  assert.match(brand, /BRAND_RPC_MAX_BODY_BYTES = 256 \* 1024/);
  assert.match(brand, /BRAND_IMPORT_MAX_BODY_BYTES = 512 \* 1024/);
  assert.match(brand, /async function brandPrepareGalleryForCloud/);
  assert.match(brand, /async function uploadBrandInlineImage/);

  assert.match(chant, /data = await adminProxyRpc\('admin_create_fan_chant', common\)/);
  assert.match(chant, /data = await adminProxyRpc\('admin_update_fan_chant'/);
  assert.match(chant, /data = await adminProxyRpc\('admin_delete_fan_chant'/);
  assert.ok(!chant.includes('chantResolveAdminKey'));
  assert.ok(!chant.includes('p_admin_key'));
  assert.ok(!chant.includes('runWriteWithSubmitterFallback'));
  assert.match(chant, /chantRpc\('get_fanchant_rating_stats'/);

  assert.match(seat, /await adminProxyRpc\('admin_delete_ticket_seat', \{ p_id: rowId \}\)/);
  assert.ok(!seat.includes('p_admin_key'));
  assert.ok(!seat.includes('function adminKey('));
  assert.match(seat, /seatRpc\('delete_own_ticket_seat'/);

  for (const src of [dailyUi, dailyV2]) {
    assert.match(src, /adminProxyRpc\('admin_get_pending_media_submissions', \{\}\)/);
    assert.match(src, /adminProxyRpc\('admin_review_media_submission'/);
    assert.ok(!src.includes('p_passcode'));
    assert.ok(!src.includes('mediaSubmissionAdminKey'));
  }
  assert.match(store, /async function adminProxyRpcOnce\(fnName, params\)/);
  assert.match(store, /key === 'p_admin_key' \|\| key === 'p_passcode'/);
  assert.match(store, /adminProxyRpc\('admin_clear_security_votes'/);
  assert.ok(!store.includes("window.prompt('请输入管理员密码以确认清空操作"));
  assert.ok(!parser.includes('admin_create_show'));
  assert.ok(!parser.includes('ensureTourBatchPasscode'));
  assert.ok(!parser.includes('p_admin_key'));
  assert.match(parser, /await adminApi\('createTicket', singlePayload\)/);
});

check('all_used_admin_rpc_call_sites_go_through_wrappers', () => {
  const files = [
    ['js/feedback-ui.js', /feedbackAdminRpc\(/],
    ['js/out-wall.js', /owAdminRpc\(/],
    ['js/show-demand.js', /sdAdminRpc\(/],
    ['js/admin-pending.js', /adminProxyRpc\(/],
  ];
  const used = new Set();
  for (const [file, wrapperRe] of files) {
    const lines = read(file).split('\n');
    lines.forEach((line, idx) => {
      const trimmed = line.trim();
      if (trimmed.startsWith('//') || trimmed.startsWith('*')) return;
      for (const name of NAMES_18) {
        if (!line.includes(name)) continue;
        if (name === 'admin_unban_show_demand_device') throw new Error(`${file}:${idx + 1} unexpected unban UI call`);
        if (!wrapperRe.test(line)) throw new Error(`${file}:${idx + 1} direct admin RPC call: ${line.trim()}`);
        used.add(name);
      }
    });
  }
  const expectedUsed = NAMES_18.filter(n => n !== 'admin_unban_show_demand_device');
  assert.deepEqual([...used].sort(), expectedUsed.sort());
  assert.ok(!read('js/admin-pending.js').includes('admin_unban_show_demand_device'));
});

check('public_visitor_calls_and_other_queues_preserved', () => {
  const publicShowDemand = [
    'list_show_demands', 'submit_show_demand', 'show_demand_contact_request',
    'list_show_demand_contacts', 'show_demand_respond_contact', 'show_demand_get_contact',
    'report_show_demand',
  ];
  for (const fn of publicShowDemand) assert.ok(sdSrc.includes(fn), `show-demand public RPC missing: ${fn}`);
  for (const fn of ['list_out_items', 'submit_out_item', 'mark_out_item_sold', 'report_out_item', 'list_wall_entries', 'submit_wall_entry', 'submit_wall_appeal']) {
    assert.ok(owSrc.includes(fn), `out-wall public RPC missing: ${fn}`);
  }
  assert.match(sdSrc, /async function sdCall\(fnName, params\)/);
  assert.match(owSrc, /async function owCall\(fnName, params\)/);
  assert.match(sdSrc, /async function sdCall[\s\S]*?return sdRpcRaw\(fnName, body\);/);
  assert.match(owSrc, /async function owCall[\s\S]*?return owRpcRaw\(fnName, body\);/);
  for (const fn of ['get_my_feedback_status', 'get_public_thanks_list']) {
    assert.ok(fbSrc.includes(fn), `feedback public RPC missing: ${fn}`);
  }
  assert.match(fbSrc, /fetch\(`\$\{SUPABASE_URL\}\/rest\/v1\/site_feedback`/);
  for (const fn of ['admin_get_pending_checkin_spots', 'admin_get_pending_media_submissions', 'admin_get_pending_endorsement_submissions']) {
    assert.ok(apSrc.includes(fn), `admin-pending other queue missing: ${fn}`);
  }
  assert.ok(sdSrc.includes('trial_open') && owSrc.includes('trial_open'));
});

check('new_migrations_do_not_change_trial_open_or_function_bodies', () => {
  for (const rel of [
    'sql/20270101_m01_phase1_revoke_public_execute.sql',
    'sql/20270101_m01_admin_rpc_service_role_grants.sql',
  ]) {
    const src = read(rel);
    assert.doesNotMatch(src, /trial_open/i, `${rel} unexpectedly mentions trial_open`);
    assert.doesNotMatch(src, /create\s+(or\s+replace\s+)?function/i, `${rel} unexpectedly defines function`);
  }
});

check('feedback_ui_distinguishes_401_403_and_origin_403', () => {
  const start = fbSrc.indexOf('function feedbackAdminErrorInfo');
  const end = fbSrc.indexOf('async function feedbackAdminRpcOnce', start);
  assert.ok(start > 0 && end > start);
  const helpers = fbSrc.slice(start, end);
  assert.match(helpers, /isFeedbackAdminOriginError/);
  assert.match(helpers, /isFeedbackAdminForbiddenError/);
  assert.doesNotMatch(helpers, /status === 401 \|\| status === 403/);
  assert.match(fbSrc, /if \(isFeedbackAdminOriginError\(err\)\)/);
  assert.match(fbSrc, /if \(isFeedbackAdminForbiddenError\(err\)\)/);
  assert.match(fbSrc, /请求来源校验失败/);
  assert.match(fbSrc, /当前账号无管理员权限/);
});

check('admin_rpc_proxy_has_body_timeout_and_strict_validation', () => {
  assert.match(adminRpcSrc, /readBodyWithLimit/);
  assert.match(adminRpcSrc, /AbortController/);
  assert.match(adminRpcSrc, /UPSTREAM_TIMEOUT_MS/);
  assert.match(adminRpcSrc, /withTimeout\(\s*authorizeRequest/);
  assert.match(adminRpcSrc, /mediaType === 'application\/json'/);
  assert.match(adminRpcSrc, /hasOnlyTopLevelFields/);
  assert.doesNotMatch(adminRpcSrc, /text\.length > MAX_BODY_BYTES/);
});


check('service_role_grants_exact_new19_revoke_and_grant', () => {
  const src = read('sql/20270102_m01_round2_new19_service_role_grants.sql');
  const revokes = [...src.matchAll(/revoke execute on function public\.([a-z_]+)\(([^)]*)\) from public, anon, authenticated;/g)]
    .map(m => [m[1], normSig(m[2])]);
  const grants = [...src.matchAll(/grant execute on function public\.([a-z_]+)\(([^)]*)\) to service_role;/g)]
    .map(m => [m[1], normSig(m[2])]);
  assert.equal(revokes.length, 19);
  assert.equal(grants.length, 19);
  assert.deepEqual(revokes.map(r => r[0]).sort(), [...NAMES_19_NEW].sort());
  assert.deepEqual(grants.map(r => r[0]).sort(), [...NAMES_19_NEW].sort());
  assert.deepEqual(revokes.map(r => r[0]).sort(), grants.map(r => r[0]).sort());
  for (const [name, sig] of revokes) {
    const expected = {
      admin_get_pending_checkin_spots: 'text',
      admin_review_checkin_spot: 'uuid, text, text',
      admin_create_checkin_spot: 'text, text[], text, text, text, text, text, text',
      admin_update_checkin_spot: 'uuid, text, text[], text, text, text, text, text',
      admin_create_fan_chant: 'text, text, text, text, text, text, text, text',
      admin_update_fan_chant: 'text, uuid, text, text, text, text, text, text, text, boolean',
      admin_delete_fan_chant: 'text, uuid',
      admin_clear_security_votes: 'text, text, text',
      admin_delete_ticket_seat: 'uuid, text',
      admin_create_brand_endorsement: 'text, text, text, text, boolean, text, text, text, date, text',
      admin_update_brand_endorsement: 'text, uuid, text, text, text, boolean, text, text, text, date, text',
      admin_set_brand_endorsement_status: 'text, uuid, boolean',
      admin_delete_brand_endorsement: 'text, uuid',
      admin_import_brand_endorsements: 'text, jsonb',
      admin_set_brand_gallery: 'text, uuid, jsonb, integer',
      admin_get_pending_endorsement_submissions: 'text',
      admin_review_endorsement_submission: 'text, uuid, text',
      admin_get_pending_media_submissions: 'text',
      admin_review_media_submission: 'text, uuid, text',
    }[name];
    assert.equal(sig, expected, `new19 signature ${name}`);
  }
  assert.match(src, /to_regprocedure\(v_sig\)/);
  assert.match(src, /v_oid is null/);
  assert.match(src, /has % overloads/);
  assert.match(src, /pg_roles where rolname = 'service_role'/);
  assert.doesNotMatch(src, /grant\s+execute[^\n]*\bto\s+(public|anon|authenticated)\b/i);
  assert.doesNotMatch(src, /create\s+(or\s+replace\s+)?function/i);
  assert.doesNotMatch(src, /\b(alter\s+table|insert\s+into|update\s+public|delete\s+from)\b/i);
});

console.log(`PASS ${results.length}/${results.length}: ${results.join(', ')}`);
