# ONERLAND M01 迁移基线与 SHA 清单（2027-01-01 第三轮审查修正）

> 定位：ONERLAND 既有 M01 / P1-03 安全治理的本地正式代码基线，不是新的整改阶段，也不代表 M01 完成。
> 本轮约束：只做本地文件修改与本地离线测试；未连接任何数据库、未执行 SQL、未设置管理员哈希、未读取/输出生产密钥、未连接 Cloudflare 控制台、未修改生产、未提交、未 push、未部署；未修改或覆盖访客版 4 个未提交文件。

## 1. 主仓库基线与工作区状态

- 仓库路径：`/Users/yana/ONERLAND/onerland-local`
- 当前分支：`security-rules-baseline`
- 当前 HEAD：`605fe3ca6679df0e90ac7f327b1f9f709cd12d20`
- 远程跟踪 `origin/security-rules-baseline`：`605fe3ca6679df0e90ac7f327b1f9f709cd12d20`
- `origin/main`：`605fe3ca6679df0e90ac7f327b1f9f709cd12d20`
- 本地 `main`：`8751515384e6ce7f088ce8fbd0b27fedff59678a`（非当前分支，本轮未操作）
- 基线状态：M01 补丁仍全部处于工作区未提交状态，尚未进入当前分支提交或 `origin/main`；本轮按要求未 commit / push / merge。

### 工作区分类

**M01 正式代码（本轮整理范围）**

- 既有 M01 SQL 严格鉴权修改（已跟踪、未提交）：
  - `sql/site_feedback.sql`
  - `sql/site_feedback_public_thanks.sql`
  - `sql/20261128_feedback_reply.sql`
  - `sql/20261230_show_demand.sql`
  - `supabase/20261202_feedback_screenshot.sql`
  - `supabase/fix_feedback_admin_rpc.sql`
  - `supabase/fix_feedback_custom_reply.sql`
- M01 独立迁移/审计（未跟踪）：
  - `sql/20270101_m01_show_demand_admin_auth_fix.sql`
  - `sql/20270101_m01_feedback_admin_auth_fix.sql`
  - `sql/20270101_m01_preview_readonly_audit.sql`
  - `sql/20270101_m01_phase1_revoke_public_execute.sql`
  - `sql/20270101_m01_feedback_screenshot_url_fix.sql`
  - `sql/20270101_m01_admin_rpc_service_role_grants.sql`
- 代理与前端切换（本地已修改/新增）：
  - `functions/api/admin-rpc.js`（新增）
  - `functions/api/admin.js`（`authorizeRequest` 导出，并可选透传 `AbortSignal` 给 `resolveUser`）
  - `js/feedback-ui.js`（18 个管理 RPC 的统一代理封装与严格错误分类）
  - `js/out-wall.js`（管理员审核调用改走代理）
  - `js/show-demand.js`（管理员审核调用改走代理）
  - `js/admin-pending.js`（反馈待审核计数改走代理，并处理失效会话）
- 测试与基线：
  - `scripts/test_m01_admin_auth.py`
  - `scripts/test_m01_admin_rpc_proxy.mjs`
  - `scripts/test_m01_admin_frontend_switch.mjs`
  - `scripts/test_m01_admin_frontend_runtime.mjs`
  - `security/M01_MIGRATION_BASELINE.md`（本文件）
- 已在仓库基线、未修改：`supabase/fix_feedback_reply_length.sql`

**本轮（第三轮审查修正）修改文件**

1. `functions/api/admin.js`：`resolveUser(env, authHeader, signal)` 仅在传入 `signal` 时写入 `fetch` 的 `init.signal`；`authorizeRequest(env, request, signal)` 透传；`/api/admin` 原调用不传 signal，鉴权语义、token 格式与签发流程未变。
2. `functions/api/admin-rpc.js`：请求体预检早退（Content-Length 非法或超限）前取消/释放请求体；`withTimeout` 超时回调先执行 `onTimeout`（abort 底层 fetch）再 reject；鉴权 10 秒超时可真正取消上游 `/auth/v1/user` fetch；上游 15 秒超时覆盖 `fetch` 与响应体 `text()` 读取全过程；上游 403/42501/28000/401 改映射为独立 502 错误，不再冒充代理自身 401；响应体读取异常与网络异常统一安全 JSON。
3. `js/feedback-ui.js`：仅代理自身明确 401 认证失效才清理令牌/口令；Origin 403、普通 403、上游权限错误（`upstream permission denied`）、28000 与配置错误均不清令牌；移除 helper 预拼“操作失败：”导致的重复前缀。
4. `js/admin-pending.js`：反馈队列遇到代理明确 401 时标记管理员会话失效，清除失效代理会话凭据（本地口令、管理员令牌、存在 Authorization 时清理会话）、清零旧计数与错误、隐藏红点，并显示“管理员登录态已失效 + 重新解锁”提示；403/Origin/上游权限错误不清令牌、不清旧计数；其他队列仍只在本地口令存在时按原路径执行；通过凭据指纹避免失效后重复刷新请求风暴。
5. `sql/20270101_m01_feedback_screenshot_url_fix.sql`：修正头部滞后说明为“与当前 M01 修复版函数体一致，均包含 screenshot_url”；函数体未改，未执行 SQL。
6. `scripts/test_m01_admin_rpc_proxy.mjs`：更新上游错误映射断言并新增伪造小 Content-Length 流式超限取消、Content-Length 预检取消、请求体读取异常、空请求体、非法 Content-Length、上游 fetch 超时 abort、上游响应头先返回但响应体挂起超时、响应体读取异常、鉴权 fetch 超时 abort 等测试。
7. `scripts/test_m01_admin_frontend_switch.mjs`：适配 `withTimeout` 换行断言，仍为静态测试（15/15），不冒充运行时测试。
8. `scripts/test_m01_admin_frontend_runtime.mjs`（新增）：Node VM 沙箱执行 `feedback-ui.js` 管理 RPC 函数块与完整 `js/admin-pending.js`，mock fetch/DOM/全局辅助函数，覆盖代理 401、上游权限 502、Origin 403、普通 403、28000/配置错误、重复前缀、失效会话清计数/提示/重解锁/防风暴；不等同真实浏览器联调。
9. `security/M01_MIGRATION_BASELINE.md`：本文件。

**非 M01（严禁夹带 / 覆盖）**

- `index.html`、`sw.js`、`js/photo-studio.js`、`js/pure-tools.js`：此前访客版“现场修图 / 演出小队”未提交改动（当前版本号 `20270101_1950`、`CACHE_NAME=onerland-pwa-v1065`）。本轮未修改这 4 个文件，也未用它们做版本号 bump。修改前后 SHA-256 保持一致：
  - `index.html`：`73c282a23cec3aeda69045e146fd5b55316636daa35281a605f52a091d90b7d0`
  - `sw.js`：`13563fe7022854a62806f752590772904ac116ddea67872e8ca7633c86ae7399`
  - `js/photo-studio.js`：`d0bcbf0f7b020c0b15d56aa8e2ac3d9faa9e24a42000686b38a003502cac7f1e`
  - `js/pure-tools.js`：`37f21e783c1af8407738ffea9430338785f1256d6b45d0603f2753fa97ac8baa`
- 任务板仓库及其他工作区无关文件不在本轮范围。

## 2. 当前 M01 文件 SHA-256 清单

| 文件 | SHA-256 | 状态 / 用途 |
|---|---|---|
| `sql/site_feedback.sql` | `dc5ad307679cede1394f5c89b554ce2c83149f1a5fa7803e83607ee17de50819` | M01 严格鉴权基线修改 |
| `sql/site_feedback_public_thanks.sql` | `4f9ad71f41ee50fd1a6b3ed33387943a2db03f2fd049505fdaee1daf631466d7` | M01 严格鉴权基线修改 |
| `sql/20261128_feedback_reply.sql` | `76837a6e0d8e36570835114ee41a8d38634e6cae4fd8b6ab53a0608cfc9d58d4` | M01 严格鉴权基线修改 |
| `sql/20261230_show_demand.sql` | `22cc5ae74567e7a61643387f7d571705f840eaa3915d239259b2dad1b188370c` | M01 严格鉴权基线修改 |
| `supabase/20261202_feedback_screenshot.sql` | `733c1a506557a540a311a5cafa08f5db694e4804dc4f292673b08ec206c9c9d3` | M01 严格鉴权基线修改 |
| `supabase/fix_feedback_admin_rpc.sql` | `b8e7d6a96c3cbe5f49f1e80313ba0b38514dd5d9093ee7907877e6e93a55a7d7` | M01 严格鉴权基线修改 |
| `supabase/fix_feedback_custom_reply.sql` | `32c3527bee069b31be2564fc6aa2a0c81abc80f9f519ef87c47bfd5136c64d85` | M01 严格鉴权基线修改 |
| `supabase/fix_feedback_reply_length.sql` | `92cc6e799a949a187522c3c0822786198a0bd9e1b8be91016a453b63cead13b4` | 已在基线，未改 |
| `sql/20270101_m01_show_demand_admin_auth_fix.sql` | `62eb913db8d37ccb00cdc37a9941fa0bd5dcbf84d507bb48a3bb3db2da2b5645` | 13 个 show_demand 管理员鉴权修复 |
| `sql/20270101_m01_feedback_admin_auth_fix.sql` | `ba4efcea1bdc63c89c7e58152ebf35cdbaa4cb12267f8a966f1984b5447003a1` | 5 个反馈管理员鉴权修复（已包含 screenshot_url，防旧迁移重跑覆盖） |
| `sql/20270101_m01_preview_readonly_audit.sql` | `cda72cb10eaa8ce7b14ad5f3baa734acc76a2aac6fd87e7be7d5825882abfcfe` | 只读审计脚本 |
| `sql/20270101_m01_phase1_revoke_public_execute.sql` | `876635a4823f9cef3262b045435a2792780232452a37a5eb8c67bc7deed774b7` | 13 个 RPC 撤销 PUBLIC EXECUTE |
| `sql/20270101_m01_feedback_screenshot_url_fix.sql` | `044a341c018446622cf9b52ff4026252036b462f3322b80d670d054200eda60a` | 独立前向迁移，补回 screenshot_url |
| `sql/20270101_m01_admin_rpc_service_role_grants.sql` | `074657bfcad878a05cdb9204b64482571d131d88af9a731dea69923992cd39ae` | 18 个 RPC 授予 service_role EXECUTE |
| `functions/api/admin-rpc.js` | `e4d77126164bdf72dcd30f4ef03795ea2364469cf6d4e8f5c0642baad96c9a0a` | 18 RPC 同源代理（本地加固稿，未部署） |
| `functions/api/admin.js` | `e335ce2f97b8989b785e4b67b5a58771e862d8c86d2282ec9d6519a19cd1475b` | 导出 `authorizeRequest` 并支持可选 AbortSignal |
| `js/feedback-ui.js` | `ee280a730ed90b706bf5e65c22d54bb7048ddac65160054728cce6addc415b5b` | 18 RPC 管理代理入口；严格 401/403/origin 区分 |
| `js/out-wall.js` | `45e42f15dc1ad98c68b6b11e7545e52ca0b3d24fe68e79ae8f97a62c14b9f586` | 出物/举报墙管理员调用改走代理 |
| `js/show-demand.js` | `acfc4f132507ff578326d7ccb0ee698ebdd21bd727dbd93763e1120cd99d5c8f` | 换票拼房管理员调用改走代理 |
| `js/admin-pending.js` | `fa51bc807019a4b892dc62899bae13b96662a8c3c3a270b971733a8dc7d474a6` | 反馈待办计数走代理；失效会话清理、旧计数清零与重新解锁提示 |
| `scripts/test_m01_admin_auth.py` | `753bcd8920c23bd37cb79c040ded3d00177f15f0f15ac16e7139935733126f69` | 静态/内存测试（822/822） |
| `scripts/test_m01_admin_rpc_proxy.mjs` | `6d79bcc1fa02a47b3f47d503d2a94aae589ff3644150de570a00f9855b49e00f` | 代理离线测试（36/36） |
| `scripts/test_m01_admin_frontend_switch.mjs` | `7cb8dc88ec4eace82ba9b59aab95d5dcee827a3430dd0df2f016a1919b4bb533` | 前端切换/SQL 定义静态测试（15/15） |
| `scripts/test_m01_admin_frontend_runtime.mjs` | `3c3f3970b9555afaaaf33d449e49ff5ec79d30c32548c6eafaa37973b90aa494` | 前端 VM 沙箱可执行逻辑测试（9/9） |

## 3. SQL 迁移文件清单、执行状态与顺序

### 3.1 当前状态（按环境区分，避免把已执行/未执行混淆）

- **本轮（第三轮审查修正）未连接任何数据库、未执行任何 SQL**；以下“测试库阶段 1 已执行”为上一轮既有记录，本轮未重新连库验证；`service_role` GRANT、截图迁移、生产执行均仍未执行，需另行审批与只读验收。
- **独立测试库 `onerland-security-test`（Project ref `bicytyxvzdetoxxjmuro`，上一轮已发生的记录，本轮未连接）**
  - **阶段 1 已执行**：`sql/20270101_m01_phase1_revoke_public_execute.sql` 对 13 个 show_demand/出物/举报墙管理员 RPC 的 `REVOKE EXECUTE ... FROM PUBLIC` 已在测试库执行并做只读 ACL 验收；证据见 `M01_阶段1测试库ACL验收_20270101.json`（上一轮交付路径）。
  - ACL 验收事实：13 个 RPC 的 PUBLIC 由 true→false；anon/authenticated 仍为 true；service_role 由 true→false（尚未执行 GRANT）；属主仍可执行；5 个反馈 RPC 未被阶段 1 改动。
  - **阶段 1 的 13 条 REVOKE 是测试库已执行项，不得误报为“待执行/需重跑”。**
- **service_role EXECUTE 授权（18 个 RPC）**
  - `sql/20270101_m01_admin_rpc_service_role_grants.sql` **尚未在任何数据库正式执行**（此前仅做事务内预检后回滚，不构成执行）。必须在 `/api/admin-rpc` 上线前完成，否则 service_role 调用会失败。
- **anon / authenticated 权限**
  - **尚未撤销**：当前迁移方案只撤销 PUBLIC（13 个 RPC），18 个 RPC 对 anon/authenticated 的 EXECUTE 仍保留；不能对外宣称“浏览器已无数据库直调权限”。后续撤销需单独审批并同步迁移前端/H4 范围外路径。
- **生产环境**
  - 本轮未连接生产、未执行 SQL、未核实生产实时状态；上线前必须以只读审计确认生产实际签名、ACL 与旧重载，不得直接套用测试库状态。

### 3.2 后续审批后的执行顺序（生产或新测试库，均需另行审批）

1. **M01 严格鉴权基线/修复**
   - `sql/20270101_m01_show_demand_admin_auth_fix.sql`：13 个 show_demand/出物/举报墙管理员 RPC 的严格 `_show_demand_admin_ok` 鉴权修复；可重复执行。
   - `sql/20270101_m01_feedback_admin_auth_fix.sql`：5 个反馈管理员 RPC 的严格 `_feedback_admin_ok ... is not true` 修复；其中 `admin_get_feedbacks` 已包含 `screenshot_url`，重跑不会把截图字段覆盖掉；可重复执行。
2. **截图字段独立前向迁移**
   - `sql/20270101_m01_feedback_screenshot_url_fix.sql`：仅重定义 `admin_get_feedbacks(text)`，保留严格守卫并包含 `screenshot_url`；与第 1 步 `admin_get_feedbacks` 为同一最终字段口径，可重复执行；依赖 `site_feedback.screenshot_url` 列（`supabase/20261202_feedback_screenshot.sql`）已存在。
   - **防覆盖规则**：两处迁移均已包含 `screenshot_url`，即使旧顺序重跑第 1 步也不会退回缺字段版本；仍建议第 2 步作为独立最终迁移最后执行并在只读验收中核实返回字段。
3. **阶段 1：PUBLIC 权限清理（仅对尚未执行的环境）**
   - `sql/20270101_m01_phase1_revoke_public_execute.sql`：仅对 13 个 show_demand/出物/举报墙管理员 RPC 执行 `REVOKE EXECUTE ... FROM PUBLIC`，不影响 anon/authenticated 与函数定义。
   - 测试库已执行（见 3.1），生产执行等待单独审批；本次不重复列为测试库待办。
4. **service_role 显式授权（尚未执行）**
   - `sql/20270101_m01_admin_rpc_service_role_grants.sql`：对 18 个管理员 RPC 显式 `GRANT EXECUTE ... TO service_role`；必须在 `/api/admin-rpc` 上线前完成。
5. **部署 `/api/admin-rpc` 与前端切换**
   - 先部署 `functions/api/admin.js`（导出 `authorizeRequest`）与 `functions/api/admin-rpc.js`，确认环境变量 `SUPABASE_URL`、`SUPABASE_SERVICE_ROLE_KEY`、`ADMIN_PASSWORD`、`ADMIN_SESSION_SECRET`、`ADMIN_EMAIL` 已配置且 `ADMIN_PASSWORD` 与数据库 `security_admin_config.key_sha256` 对应的管理员口令一致；
   - 再发布前端 JS 改动，并为 M01 的 4 个 JS 做版本号 bump + Service Worker 缓存名 bump（见第 6 节；`index.html`/`sw.js` 本轮属于访客未提交文件，严禁本轮修改）。
6. **上线后只读验收（另行审批）**
   - 只读核对 18 个 RPC 的实际签名/ACL/旧 uuid 重载；
   - 验证 18 个 RPC 的 proxy 白名单、错误脱敏与日志；
   - 验证 `admin_get_feedbacks` 返回 `screenshot_url`；
   - 验证普通访客公开 RPC 与 `trial_open=false` 行为不变。

## 4. 截图字段恢复设计（防重跑覆盖）

- 历史回归：原 `sql/20270101_m01_feedback_admin_auth_fix.sql` 的 `admin_get_feedbacks(text)` 返回字段缺 `screenshot_url`，前端 `renderAdminFeedbackList()` 依赖该字段展示/下载截图。
- 本轮已修正：`sql/20270101_m01_feedback_admin_auth_fix.sql` 的 `admin_get_feedbacks` 已补回 `screenshot_url`，与 `sql/20270101_m01_feedback_screenshot_url_fix.sql` 的最终字段口径一致；因此任一迁移后重跑另一个都不会再丢 `screenshot_url`。
- 独立前向迁移 `sql/20270101_m01_feedback_screenshot_url_fix.sql`：
  - `CREATE OR REPLACE FUNCTION public.admin_get_feedbacks(p_admin_key text)`；
  - 保留 `if public._feedback_admin_ok(p_admin_key) is not true then raise exception ... using errcode = '28000'; end if;`；
  - 返回字段包含 `screenshot_url`，其他字段与语义不变；
  - 保留 `revoke all ... from public, anon, authenticated; grant execute ... to anon, authenticated;` 与 `notify pgrst, 'reload schema';`；
  - 不改表结构、不改数据、不改其他 4 个反馈 RPC。
- 验证状态：本地静态测试通过（含两个迁移均含 `screenshot_url` 断言），`scripts/test_m01_admin_auth.py` 的 822/822 项结果只代表静态解析/内存模拟；**本轮未连接数据库、未执行迁移，真实数据库编译与返回字段需后续审批验收**。

## 5. 反馈 RPC 历史 uuid 重载证据与只读核查（本轮不连库、不 DROP）

### 5.1 仓库证据

- 历史 uuid 签名定义：
  - `sql/site_feedback.sql:111`：`public.admin_mark_feedback_read(p_id uuid, p_admin_key text)`
  - `sql/site_feedback.sql:134`：`public.admin_delete_feedback(p_id uuid, p_admin_key text)`
  - `sql/20261128_feedback_reply.sql:29`：`public.admin_reply_feedback(p_id uuid, p_admin_key text, p_reply text)`
  - `sql/site_feedback_public_thanks.sql:64`：`public.admin_toggle_feedback_public(p_id uuid, p_admin_key text, p_is_public boolean)`
- 历史清理语句（旧迁移曾 DROP uuid 签名并新建 text 签名）：
  - `supabase/fix_feedback_admin_rpc.sql:127-128`（reply text/uuid）、`:177-178`（mark text/uuid）、`:216-217`（delete text/uuid）、`:252-253`（toggle text/uuid）
  - `supabase/fix_feedback_custom_reply.sql:9-10`（reply text/uuid）
  - `supabase/fix_feedback_reply_length.sql:8-9`（reply text/uuid）
- 当前 M01 迁移：
  - `sql/20270101_m01_feedback_admin_auth_fix.sql` 只 `CREATE OR REPLACE` text 签名（`admin_mark_feedback_read(text,text)`、`admin_delete_feedback(text,text)`、`admin_reply_feedback(text,text,text)`、`admin_toggle_feedback_public(text,text,boolean)`、`admin_get_feedbacks(text)`），**不含 DROP**；
  - `sql/20270101_m01_feedback_screenshot_url_fix.sql` 只重定义 `admin_get_feedbacks(text)`，**不含 DROP**；
  - `sql/20270101_m01_preview_readonly_audit.sql` 第 1 节（约 15-58 行）检查 text 目标签名与 uuid 旧重载；若 `to_regprocedure` 发现 uuid 重载仍存在，会标为 `ABNORMAL: historical uuid overload still exists; review stale definition and ACL`。
- 结论边界：旧文件内存在 DROP 仅说明历史迁移意图，**不能证明目标库当前没有 uuid 重载**；本轮未连接数据库，未新增任何 DROP 或破坏性迁移；需后续只读核查后再决定是否清理。

### 5.2 后续只读核查语句（仅 SELECT，不连库、不执行）

```sql
-- A. 精确检查 5 个反馈管理员目标签名及历史 uuid 重载是否存在
with expected(signature, expected_class, expected_present) as (
  values
    ('public.admin_get_feedbacks(text)', 'TARGET_TEXT', true),
    ('public.admin_mark_feedback_read(text,text)', 'TARGET_TEXT', true),
    ('public.admin_delete_feedback(text,text)', 'TARGET_TEXT', true),
    ('public.admin_reply_feedback(text,text,text)', 'TARGET_TEXT', true),
    ('public.admin_toggle_feedback_public(text,text,boolean)', 'TARGET_TEXT', true),
    ('public.admin_get_feedbacks(uuid)', 'UUID_OVERLOAD', false),
    ('public.admin_mark_feedback_read(uuid,text)', 'UUID_OVERLOAD', false),
    ('public.admin_delete_feedback(uuid,text)', 'UUID_OVERLOAD', false),
    ('public.admin_reply_feedback(uuid,text,text)', 'UUID_OVERLOAD', false),
    ('public.admin_toggle_feedback_public(uuid,text,boolean)', 'UUID_OVERLOAD', false)
)
select e.signature,
       e.expected_class,
       e.expected_present,
       to_regprocedure(e.signature) as resolved_function,
       case
         when e.expected_present and to_regprocedure(e.signature) is null then 'ABNORMAL: target missing'
         when not e.expected_present and to_regprocedure(e.signature) is not null then 'ABNORMAL: historical uuid overload exists'
         when e.expected_present then 'OK: target exists'
         else 'OK: no uuid overload'
       end as finding
from expected e
order by e.expected_class, e.signature;

-- B. 列出当前全部重载、完整参数签名、属主、定义与 ACL，逐项复核
select p.oid::regprocedure::text as signature,
       pg_get_function_result(p.oid) as returns,
       pg_get_userbyid(p.proowner) as owner,
       p.prosecdef as security_definer,
       p.proconfig as function_config,
       coalesce(p.proacl::text, '<default ACL>') as acl,
       has_function_privilege('anon', p.oid, 'EXECUTE') as anon_execute,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated_execute,
       has_function_privilege('service_role', p.oid, 'EXECUTE') as service_role_execute,
       p.prosrc as body
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in (
    'admin_get_feedbacks',
    'admin_mark_feedback_read',
    'admin_delete_feedback',
    'admin_reply_feedback',
    'admin_toggle_feedback_public'
  )
order by p.proname, pg_get_function_identity_arguments(p.oid);

-- C. 直接展开 ACL（确认 PUBLIC / anon / authenticated / service_role 的实际授权来源）
select p.oid::regprocedure::text as signature,
       coalesce(r.rolname, 'PUBLIC') as grantee,
       a.privilege_type,
       a.is_grantable
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
left join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a on true
left join pg_roles r on r.oid = a.grantee
where n.nspname = 'public'
  and p.proname in (
    'admin_get_feedbacks',
    'admin_mark_feedback_read',
    'admin_delete_feedback',
    'admin_reply_feedback',
    'admin_toggle_feedback_public'
  )
order by p.proname, signature, grantee, a.privilege_type;
```

## 6. M01 前端切换的版本号与 Service Worker 缓存联动清单（仅清单，本轮未改）

- 当前 `index.html` 所有静态资源均引用 `?v=20270101_1950`；M01 改动涉及的 4 个脚本均需在部署时统一替换为新版本号（建议使用比 `20270101_1950` 更新的同一时间戳，并与访客版改动合并时统一决定）：
  - `index.html:1882`：`./js/feedback-ui.js?v=20270101_1950`
  - `index.html:1885`：`./js/show-demand.js?v=20270101_1950`
  - `index.html:1886`：`./js/out-wall.js?v=20270101_1950`
  - `index.html:1889`：`./js/admin-pending.js?v=20270101_1950`
- 缓存头依据：`_headers` 对 `/js/*` 设置 `Cache-Control: public, max-age=31536000, immutable`；若不换 `?v=`，已缓存浏览器会长期继续使用旧的直连 Supabase 逻辑，因此 4 个脚本的 query 版本号必须变。
- Service Worker：
  - `sw.js:1`：当前 `const CACHE_NAME = 'onerland-pwa-v1065';`，部署时必须 bump 到新的唯一缓存名（如 `onerland-pwa-v1066`，以合并后确定的新版本为准）；`activate`（约 90-105 行）会删除非当前 `CACHE_NAME`/图片缓存的旧静态缓存。
  - `sw.js:34-36` 的 `STATIC_ASSETS` 已包含 `./js/feedback-ui.js`、`./js/show-demand.js`、`./js/out-wall.js`；**未包含 `./js/admin-pending.js`**（它由 `index.html` 外链加载并经 runtime cache 缓存，可随 SW 更新清缓存；是否加入预缓存可在访客版 `sw.js` 修改时一并决定）。
  - `sw.js` 的 `handleNavigation` 对 `/` 与 `/index.html` 缓存优先并后台刷新；`handleCachedAsset` 对 js/css 缓存优先并后台刷新。因此仅改 JS 内容而不 bump SW cache 名，可能继续返回旧 HTML/旧缓存脚本。
- 部署联动顺序（待审批，不在本轮执行）：
  1. 合并/归属确认访客版 `index.html`/`sw.js` 改动，避免覆盖 `js/photo-studio.js`、`js/pure-tools.js`；
  2. 统一更新 `index.html` 的 M01 4 个脚本 `?v=`（以及当次发布涉及的其它静态资源版本）；
  3. 同步 bump `sw.js` 的 `CACHE_NAME`（建议同时检查 `STATIC_ASSETS` 是否需要加入 `admin-pending.js`）；
  4. 部署后验证：线上 `GET /sw.js` 返回 `Cache-Control: no-cache`，新缓存名生效；抽查 4 个脚本 URL 的 `?v=` 为新值且响应内容为新逻辑；客户端首次加载可能仍由旧 SW 返回旧页一次，刷新/等待新 SW claim 后应切到新缓存；必要时清理 Cloudflare 缓存并核验。
- 本轮严格未修改 `index.html`、`sw.js`、`js/photo-studio.js`、`js/pure-tools.js`。

## 7. `/api/admin-rpc` 代理加固与前端行为修正

### 7.1 代理实现（`functions/api/admin-rpc.js`）

- 入口：仅 `POST` + 严格 `application/json`（仅接受 media type 为 `application/json`，允许 `; charset=...` 参数；`text/plain; application/json` 等拒绝 415）+ 同源（`Origin`，无则 `Referer`）；无 CORS 放行头。
- 请求体：先检查 `Content-Length`，非法值或超过 `64 * 1024` 字节时在早退返回前取消/释放请求体；随后通过 `request.body.getReader()` 流式累计**实际读取字节数**（不信任客户端 `Content-Length`），超过 `64 * 1024` 字节立即 `reader.cancel()`、释放锁并返回 413；读取异常返回安全 `400 invalid body`；空请求体返回 `400 invalid json`。
- 顶层字段：仅允许 `rpc` 与 `params`；出现任何额外顶层字段（如 `admin_key`）返回 400 `invalid request`，不触发上游 RPC。
- 鉴权与超时：
  - `/api/admin-rpc` 为 `authorizeRequest(env, request, authController.signal)` 包裹 10 秒 `withTimeout`；超时回调先 `authController.abort()`，底层 `/auth/v1/user` fetch 接收 `signal` 并在超时后真正中止；超时/网络异常统一返回 `502 {"error":"upstream unavailable"}`。
  - `functions/api/admin.js`：`resolveUser(env, authHeader, signal)` 仅在提供 `signal` 时写入 `fetch` 的 `init.signal`；`authorizeRequest(env, request, signal)` 透传；`/api/admin` 原调用不传 signal，原鉴权语义、token 格式与签发流程未改。
  - 上游 Supabase RPC `fetch` 与后续 `await upstream.text()` 读取响应体在同一个 `AbortController` 与 15 秒 timer 内；timer 在 fetch 前启动、`finally` 清理，超时 abort 可中断 fetch 或挂起的响应体读取，统一返回 `502 {"error":"upstream unavailable"}`；日志记 `reason: timeout|network` 与可选 `upstreamStatus`，不记录异常消息。
- 上游错误映射（不再把上游错误冒充为代理自身 401）：
  - 上游 `403` 或数据库错误码 `42501` → `502 {"error":"upstream permission denied"}`；
  - 数据库错误码 `28000`（函数入口管理员口令/哈希不匹配）→ `502 {"error":"upstream admin config mismatch"}`；
  - 上游 `401`（service_role 调 Supabase 失败）→ `502 {"error":"upstream auth failed"}`；
  - 404/PGRST202/42883 → 404 `rpc unavailable`；400/409/413/422 → 保留状态 `request rejected`；429 → 429 `too many requests`；其他 → 502 `upstream error`。
  - 代理自身管理员会话失效仍返回 `401 {"error":"unauthorized"}`；已认证但非管理员邮箱返回 `403 {"error":"forbidden"}`；同源校验失败返回 `403 {"error":"forbidden origin"}`。
- 白名单/参数：保留精确 18 个 RPC 及逐参数类型、必填、枚举、长度校验；客户端提交 `p_admin_key` 一律 400 `client_admin_key_forbidden`；服务端固定注入 `env.ADMIN_PASSWORD`；使用 `SUPABASE_SERVICE_ROLE_KEY` 调 Supabase REST RPC。
- 错误与日志：继续脱敏上游错误，不返回数据库 message/details/hint；日志仅记录时间、rpc、via、状态码、耗时、IP/UA、原因/上游状态码，不记录 body/params/token/口令/service_role key。
- 本地离线测试：`node scripts/test_m01_admin_rpc_proxy.mjs` → **36/36 通过**；覆盖伪造小 Content-Length 流式超限取消、超限预检取消、请求体读取异常、空请求体、非法 Content-Length、上游 fetch 超时 abort、上游响应头先返回但响应体挂起超时、响应体读取异常、鉴权 fetch 超时 abort、上游 403/42501/28000/401 映射等。该测试使用 Node mock fetch/Response 与缩短的 timer，不是真实 Cloudflare/Supabase 运行验收。

### 7.2 前端修正与 18 个 RPC 切换

- `js/admin-pending.js`：
  - `hasAdminProxyAuth()` / `proxyAuthFingerprint()` 只检查请求是否存在 `Authorization` 或 `X-Admin-Token` 会话头，**不等于判断会话有效**；会话有效性由 `/api/admin-rpc` 响应决定。无本地口令但存在会话头时，反馈队列可经代理加载；
  - 仅当反馈队列请求失败且 `Number(err.status) === 401` 时判定代理会话失效：`state.authInvalid=true`，清零全部旧计数/错误、重置 loaded/at，清除本地口令（`clearFeedbackAdminKey()` 优先）、`clearAdminToken()`，若本次带 `Authorization` 则 `saveSession(null)`，并调用 `syncAuthState()`；红点隐藏，横幅显示“管理员登录态已失效 + 重新解锁”按钮（`openAdminUnlockModal()`），不再只显示“部分队列读取失败”；
  - 失效后 `refresh()` 在无新的不同凭据指纹前不再发请求，避免重复刷新/请求风暴；重新解锁产生新凭据后 `force` 刷新恢复；
  - 403（Origin/普通/上游权限 502）不清除令牌、不清旧计数，仍显示部分队列读取失败；
  - 其他队列（同款打卡、物料投稿、商务投稿、脱敏票根）仍只在本地 `adminKey()` 存在时按原路径执行，不扩大范围。
- `js/feedback-ui.js`：
  - 仅当 `status === 401` 且 `code === 'unauthorized'`（或本地无会话缺省错误“管理员登录态缺失”）时判定管理员认证失效：清理管理员口令与 `clearAdminToken()`、同步状态、打开解锁弹窗；
  - 上游权限错误（代理 `502 upstream permission denied`）不清理令牌，抛出“服务端权限配置异常，暂时无法读取管理数据，请联系管理员检查数据库授权”；上游 28000/配置错误/上游 401 等也不会触发清令牌；
  - 403 普通非管理员不清理令牌，抛出“当前账号无管理员权限…”；403 `forbidden origin` 不清理令牌，抛出“请求来源校验失败，请刷新页面后重试”；
  - `feedbackAdminRpcOnce` 使用原始错误消息，helper 层不再预拼“操作失败：”，调用方仍只拼一次；
  - 18 个管理 RPC 仍经 `feedbackAdminRpcOnce` → `POST /api/admin-rpc`，请求体删除 `p_admin_key`，不再浏览器直传管理员明文口令到 Supabase。
- `js/out-wall.js` / `js/show-demand.js`：既有代理切换逻辑未改；管理员 RPC 走代理，公开/访客 RPC、`trial_open` 与 `owCall`/`sdCall` 原行为保留。
- 端到端 401/403 约定（静态与 VM mock 验证，待真实部署复核）：
  - 代理自身会话无效 → `401 unauthorized` → `feedback-ui` 清令牌并提示重新解锁；`admin-pending` 清旧计数并显示失效横幅/重新解锁；
  - Origin 校验失败 → `403 forbidden origin` → 前端提示来源校验失败，不清令牌/不清旧计数；
  - 已认证非管理员邮箱 → `403 forbidden` → 提示无管理员权限，不清令牌/不清旧计数；
  - 上游数据库权限/GRANT 问题 → `502 upstream permission denied` → 提示服务端权限配置异常，不清令牌；`admin-pending` 保留旧计数并标部分失败；
  - 上游管理员口令哈希不匹配 → `502 upstream admin config mismatch`，上游 service_role 401 → `502 upstream auth failed`，均不清令牌。
- 测试：
  - `node scripts/test_m01_admin_frontend_switch.mjs` → **15/15 通过**（静态源码/SQL 定义测试，不能替代运行时测试）；
  - `node scripts/test_m01_admin_frontend_runtime.mjs` → **9/9 通过**（Node VM 沙箱可执行逻辑测试：`feedback-ui.js` 管理 RPC 函数块 6 项 + `js/admin-pending.js` 3 项；mock 浏览器/DOM/fetch，不是真实浏览器联调，也不是数据库/Preview 验收）；
  - `python3 scripts/test_m01_admin_auth.py` → **822/822 通过**（静态解析与内存模拟，不是 DB/Preview 执行）；
  - `git diff --check` 无输出。

### 7.3 管理员令牌限流/撤销/TTL 加固方案（本轮仅方案，未实施）

**Cloudflare 能力只读核查结论**

- 仓库内未发现 `wrangler.toml` / `wrangler.jsonc` / `pages.toml` 或 D1 / Durable Objects 绑定配置；`package.json` 仅为 `{"name":"onerland","private":true}`。
- 唯一代码证据：`functions/api/likes.js` 通过 `kvOf(env)` 读取可选的 `env.LIKES || env.LIKES_KV`，无绑定则 `degraded:true` 降级；这说明项目曾为点赞功能预留 KV 绑定变量名，但**不能证明当前 Cloudflare Pages 生产项目实际已配置该 KV 绑定**。
- 本轮未连接 Cloudflare 控制台/API、未读取部署配置或凭据，未修改部署配置；因此不能确认存在可用的 KV、Durable Objects 或 D1 持久化能力。
- 现状：`functions/api/admin.js` 的 `ADMIN_TOKEN_TTL_SECONDS = 12 * 60 * 60`（12 小时），HMAC 无状态 bearer，payload 仅 `v/scope/iat/exp`，无 `jti`、无撤销、无单次消费；`loginFails` 是单 isolate 内存 Map，**不是全局限流**；`/api/admin-rpc` 本身无独立限流；Origin/Referer 只防浏览器跨站，不能防非浏览器伪造或重放。不得用单 Worker 内存计数器冒充可靠全局限流。

**待审批可实施方案**

1. **先做零基础设施的 TTL 收紧**：将管理员令牌 TTL 从 12 小时缩短到例如 1–2 小时（若管理员操作频繁可配合前端 401 自动引导重新解锁）；只减少重放窗口，不解决已泄露令牌立即撤销。需要修改 `functions/api/admin.js` 并回归 `/api/admin` 解锁/令牌测试，待确认后实施。
2. **令牌加 `jti` + 服务端撤销/会话状态**：
   - 签发时加入唯一 `jti`、`iat`、`exp`、`sub`（管理员标识）并保留 HMAC 校验；
   - 若确认有 Durable Object、D1 或既有 Supabase 数据库可用：使用强一致持久化存储记录签发/撤销状态（键含 `jti`、过期时间；logout 写撤销；鉴权时查撤销/版本；定期清理过期）；推荐用 Durable Object（按管理员 ID 聚合，强一致）或 D1/Supabase 表，而非 KV；
   - 若只确认有 KV：只能用于粗粒度限流/审计缓存（KV 最终一致，撤销存在传播延迟，不能宣称即时全局撤销）；专用 key 前缀，不复用 `like:` 数据；需先在 Pages Settings → Bindings 只读确认绑定是否存在，必要时另行审批新增绑定（不擅自新增收费服务/改部署配置）。
3. **全局限流**：
   - 首选 Cloudflare 控制台对 `/api/admin` 与 `/api/admin-rpc` 配置 WAF Rate limiting 规则（按 IP，可叠加路径/方法；例如登录尝试短窗口严格限制、管理 RPC 每 IP/令牌每分钟阈值），不依赖 Worker 内存；
   - 若后续确认 Durable Object/D1/Supabase 可用，再在服务端实现按 IP + `jti` 的令牌桶/固定窗口计数、429 与审计日志；单 Worker 内存 Map 仅可作为本实例短期辅助，不视为全局防护；
   - 密码登录已存在的单 isolate `loginFails` 保留为第一层辅助，但上线强度必须依赖 WAF/持久化层。
4. **其他配套**：轮换 `ADMIN_SESSION_SECRET` 作为应急全局失效手段（会使全部旧令牌失效，需评估）；日志补充异常 401/403/429 计数与告警但不记录 token；为 `/api/admin-rpc` 明确 401 清理令牌、403 不清理的前端约定（本轮已完成）。

## 8. 未解决 / 待确认事项

1. 本轮未连接任何数据库、未执行 SQL；生产或测试库的阶段 1 生产执行、service_role GRANT、`sql/20270101_m01_feedback_screenshot_url_fix.sql` 执行、uuid 重载清理均需另行审批与真实数据库只读核验；本地静态/内存/VM 沙箱 mock 测试不能替代真实数据库、浏览器与 Cloudflare Preview 验收。
2. 管理员令牌的限流、撤销与 TTL 收紧仅提出方案，未改代码/未改部署配置；Cloudflare 是否已配置 KV（`LIKES`/`LIKES_KV`）、D1、Durable Objects 需在控制台只读确认后再决策，不擅自新增收费服务。
3. `admin_unban_show_demand_device` 前端目前无 UI 调用入口，仅代理白名单支持。
4. 18 个 RPC 之外的既有管理员/公开试用 RPC（同款打卡、物料投稿、商务投稿、售票座位、安检投票、应援词、品牌等）仍可能由浏览器直接携带 `p_admin_key` 调用 Supabase；不在 H4/18 RPC 范围内，本轮未修改，需后续独立评估迁移。
5. anon/authenticated 对 18 个 RPC 的 EXECUTE 尚未撤销；是否需要撤销及如何同步迁移前端待后续审批。
6. `index.html` 版本号与 `sw.js` 缓存名 bump 尚未实施（文件属于访客未提交改动），部署前按第 6 节执行并验证。
7. 主仓库 M01 补丁仍无提交基线，需用户审阅后授权 commit/push；访客 4 文件必须继续隔离。
8. 上游响应体读取超时与 fetch abort 的离线测试依赖 mock Response 监听 `init.signal`；真实 Cloudflare Workers 中 abort 是否能及时中断上游响应体流需在部署前用 Preview/测试环境实测确认，不能仅凭本地 mock 宣称生产行为已验证。
9. `js/admin-pending.js` 仅根据反馈队列代理返回的 HTTP 401 判定会话失效并清理本地口令/令牌；离线验证覆盖了清除与重解锁流程，但真实页面中 `syncAuthState`、`openAdminUnlockModal` 与横幅/红点联动仍需浏览器联调确认。
10. `functions/api/admin.js` 已支持可选 `signal`，但 `/api/admin` 原路径未传入 signal（为保持原行为）；仅 `/api/admin-rpc` 的鉴权 fetch 可被 10 秒超时 abort。

## 9. 当前工作区冲突检查

- 与本轮 M01 修改同文件冲突的访客未提交文件：**无**。访客未提交文件为 `index.html`、`sw.js`、`js/photo-studio.js`、`js/pure-tools.js`；第三轮修改前后 SHA-256 一致，本轮未编辑、未覆盖：
  - `index.html`：`73c282a23cec3aeda69045e146fd5b55316636daa35281a605f52a091d90b7d0`
  - `sw.js`：`13563fe7022854a62806f752590772904ac116ddea67872e8ca7633c86ae7399`
  - `js/photo-studio.js`：`d0bcbf0f7b020c0b15d56aa8e2ac3d9faa9e24a42000686b38a003502cac7f1e`
  - `js/pure-tools.js`：`37f21e783c1af8407738ffea9430338785f1256d6b45d0603f2753fa97ac8baa`
- `git diff --cached --name-status` 为空（无暂存）；`git diff --check` 无输出；无新增提交。
- 当前工作区同时存在 M01 改动与访客 4 文件改动；后续提交必须按清单拆分，严禁夹带。
- 本轮未新增 commit、未 push、未部署、未修改生产。
