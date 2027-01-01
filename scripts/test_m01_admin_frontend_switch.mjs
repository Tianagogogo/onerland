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

check('proxy_whitelist_matches_18', () => {
  const whitelist = [...adminRpcSrc.matchAll(/^\s*\['(admin_[a-z_]+)',\s*\{/gm)].map(m => m[1]);
  assert.equal(whitelist.length, 18);
  assert.deepEqual([...whitelist].sort(), [...NAMES_18].sort());
});

check('proxy_rejects_client_key_and_injects_server_key', () => {
  assert.match(adminRpcSrc, /client_admin_key_forbidden/);
  assert.match(adminRpcSrc, /out\.p_admin_key = env\.ADMIN_PASSWORD;/);
  assert.doesNotMatch(adminRpcSrc, /rawParams\.p_admin_key\s*;/);
  assert.doesNotMatch(adminRpcSrc, /ADMIN_PASSWORD[^\n]*console\.log/);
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
  assert.match(block, /fetch\('\/api\/admin-rpc'/);
  assert.match(block, /delete clean\.p_admin_key;/);
  assert.doesNotMatch(block, /\$\{SUPABASE_URL\}/);
  assert.doesNotMatch(block, /p_admin_key:\s*(key|adminKey)/);
  assert.doesNotMatch(block, /securityRpc\s*\(/);
});

check('out_wall_admin_wrapper_uses_proxy_without_browser_key', () => {
  const start = owSrc.indexOf('async function owAdminProxyRpc');
  const end = owSrc.indexOf('async function owLoadConfig', start);
  assert.ok(start > 0 && end > start);
  const block = owSrc.slice(start, end);
  assert.match(block, /fetch\('\/api\/admin-rpc'/);
  assert.match(block, /delete clean\.p_admin_key;/);
  assert.doesNotMatch(block, /owRpcRaw\s*\(fnName/);
  assert.doesNotMatch(block, /p_admin_key:\s*key/);
});

check('show_demand_admin_wrapper_uses_proxy_without_browser_key', () => {
  const start = sdSrc.indexOf('async function sdAdminProxyRpc');
  const end = sdSrc.indexOf('function sdAdminSubtypeCount', start);
  assert.ok(start > 0 && end > start);
  const block = sdSrc.slice(start, end);
  assert.match(block, /fetch\('\/api\/admin-rpc'/);
  assert.match(block, /delete clean\.p_admin_key;/);
  assert.doesNotMatch(block, /sdRpcRaw\s*\(fnName/);
  assert.doesNotMatch(block, /p_admin_key:\s*key/);
});

check('admin_pending_feedback_uses_proxy', () => {
  const start = apSrc.indexOf('async function adminProxyRpc');
  const end = apSrc.indexOf('// 队列对应的表', start);
  assert.ok(start > 0 && end > start);
  const block = apSrc.slice(start, end);
  assert.match(block, /fetch\('\/api\/admin-rpc'/);
  assert.match(block, /delete clean\.p_admin_key;/);
  assert.match(apSrc, /adminProxyRpc\('admin_get_feedbacks'/);
  assert.doesNotMatch(apSrc, /rpcList\('admin_get_feedbacks'/);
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

check('admin_pending_feedback_accepts_session_without_local_key', () => {
  assert.match(apSrc, /function hasAdminProxyAuth\(\)/);
  assert.match(apSrc, /if \(!key && !hasProxyAuth\) \{ state\.keyMissing = true; return; \}/);
  assert.match(apSrc, /if \(hasProxyAuth \|\| key\) \{/);
  assert.match(apSrc, /if \(key\) \{\s*jobs\.push\(/);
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

console.log(`PASS ${results.length}/${results.length}: ${results.join(', ')}`);
