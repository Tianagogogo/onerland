# ONERLAND 安全基线

## 基线信息

- 审查基准：`main@a2d43faab5de3f8444c6fc22a679c8e4e1f9d80e`（报告简称 `a2d43fa`）
- 审查仓库：`Tianagogogo/onerland`
- 线上域名：`https://onerland.com`
- 当前核对基准：`main@be8681a4`（2027-01-01 核对；`a2d43fa..be8681a4` 仅改动 `feeds_data.json`、`tour_data.json`，提交为“自动更新动态与巡演信息”，未发现后续安全修复）
- 当前阶段：第一阶段，仅建立规则体系和安全基线，不修复业务漏洞
- 文件定位复核：2027-01-01 对照 `main@be8681a4` 复核 P1-10、P1-12、P2-02、P2-06、P2-08 的 SQL、函数与调用链；所有问题仍保持“未修复”状态
- 关联规则：`AGENTS.md`、`SECURITY.md`
- 审查状态：三轮源码审查完成，本文件中所有问题均尚未执行修复
- 重要说明：不能把源码风险直接表述为线上已经发生漏洞或安全事故；生产状态必须单独核验

## 状态总览

| 类别 | 数量 | 未修复 | 已修复 | 说明 |
| --- | ---: | ---: | ---: | --- |
| P1 | 12 | 12 | 0 | 含 P1-01 至 P1-10、P1-11/P1-12 两项匿名接口滥用风险 |
| P2 | 10 | 10 | 0 | P2-01 至 P2-10 |
| 其他建议加固项 | 4 | 4 | 0 | G-01 至 G-04，未评级 |

本阶段未修改网站业务代码、数据库、Storage 或生产配置，未部署。所有修复 commit 均为空，所有关联 SQL 迁移均未执行。

## P1 清单

### P1-01 内部文件被生产域名公开访问

- 证据等级：线上访问已验证
- 涉及文件/位置：根目录 `AGENTS.md`、`README.md`、`supabase_egress_fix.sql`、`.env.backup.example`、`index.html7Slslx`、`sql/20261230_show_demand.sql`、`scripts/BACKUP.md`、`.cursor/skills/onerland-batch-dev/SKILL.md`，以及 Cloudflare Pages 实际发布目录和构建发布配置
- 修复状态：未修复
- 修复 commit：—
- 关联 SQL/迁移：尚未新增；生产部署 SHA 和发布目录待核实
- 生产核验状态：用户已确认上述路径可从生产域名访问；Cloudflare 生产部署 SHA 与发布目录配置待核实
- 验收要点：建立生产发布白名单或独立公开构建目录，只发布访客需要的 HTML/CSS/JS/图片/公开数据及必要静态资源；SQL、备份脚本、开发文档、内部配置、旧页面副本、开发工具目录不得进入生产产物；不得仅靠无限 URL 黑名单；不得盲目排除所有 JSON；重新检查被公开文件是否包含需要轮换的真实凭据
- 当前风险/备注：`.env.backup.example` 当前检查为占位配置，不能误报为实际 Service Role Key 泄露

### P1-02 Supabase 同源代理共享缓存可能跨用户泄露个人数据

- 证据等级：源码已确认，生产复现待核实
- 涉及文件：`functions/sb/[[path]].js`、`js/config.js`、`js/footprint-sync.js`、`js/ticket-wallet-sync.js`、`sql/20261204_user_footprints_cloud.sql`、`sql/20261203_ticket_wallet_cloud.sql`
- 修复状态：未修复
- 修复 commit：—
- 关联 SQL/迁移：尚未新增
- 生产核验状态：待核实；需要在生产或隔离测试环境用两个独立账号复现
- 验收要点：所有带用户 Authorization 的 REST 请求绕过共享边缘缓存；个人/账号/用户私有 RPC 不进入公共缓存；只对白名单确认的公开数据启用缓存；不得仅把用户 ID 加入缓存键；检查缓存命中、过期缓存和上游异常 stale fallback
- 当前风险/备注：个人足迹和票夹读取携带用户 Access Token，数据表通过 RLS `owner_uid=auth.uid()` 限制；不同用户相同查询 URL 可能命中同一份共享缓存

### P1-03 Buddy 所有权依赖公开 device_id

- 证据等级：源码已确认，生产状态待核实
- 涉及文件：`sql/buddy_requests.sql`、`sql/20261203_exposure_fix.sql`、`sql/20261203_buddy_owner_uid.sql`、`sql/20261204_write_rls_hardening.sql`、`sql/20261128_ticket_seat_sheet.sql`、`sql/20261230_show_demand.sql`、`js/store.js`、`js/ticket-seat-ui.js`、`js/show-demand.js`、`js/out-wall.js`
- 修复状态：未修复
- 修复 commit：—
- 关联 SQL/迁移：尚未新增
- 生产核验状态：待核实（现有 RLS、RPC 参数、历史匿名数据状态均需核实）
- 验收要点：所有登录用户所有权判断统一基于服务端可信 `auth.uid()`；不得将公开可见或客户端提交的 `device_id` 当作身份凭证；旧匿名数据重新设计可验证的认领机制，不能登录即任意认领；匿名保留功能使用独立、不可公开读取的安全凭证；覆盖 Buddy、座位登记、换票需求、转赠、售出等相关 RPC
- 当前风险/备注：涉及 `list_buddy_requests()` 的 `p_owner_device_id` 查询、`claim_buddy_owner()` 未证明原发布者、`accept_buddy_request()` 旧数据 `owner_uid IS NULL` 的 device_id 回退授权、`get_show_ticket_seats()` 公开返回 device_id、座位登记更新/删除、`show_demand_respond_contact()`、`show_demand_get_contact()`、需求帖子编辑/售出；`getDeviceId()` 在 localStorage 不可用时退回固定值 `device-fallback`

### P1-04 版权应急开关失效时默认放行

- 证据等级：源码已确认
- 涉及文件：`js/kill-switch.js`、`functions/api/flags.js`
- 修复状态：未修复
- 修复 commit：—
- 关联 SQL/迁移：无
- 生产核验状态：待核实（生产配置、线上行为、已打开页面刷新行为）
- 验收要点：对版权受控内容采用 fail-closed；配置读取失败、缺失、JSON 解析错误、接口超时按关闭处理；严格校验配置；已打开页面定期刷新或提供可靠主动失效机制；缩短紧急下架生效时间；不能因此导致整站不可访问
- 当前风险/备注：`/api/flags` 配置读取或解析失败默认全部启用，前端读取失败也保留板块可见状态，已打开页面没有持续检查

### P1-05 举报墙图片只压缩，没有真正打码

- 证据等级：源码已确认，Storage 生产配置待核实
- 涉及文件：`js/out-wall.js`、Supabase `feedback-shots` 公共存储桶
- 修复状态：未修复
- 修复 commit：—
- 关联 SQL/迁移：尚未新增（需核实并可能调整 Storage 策略）
- 生产核验状态：待核实（`feedback-shots` 生产桶权限、历史公开对象、历史图片是否含未打码敏感信息）
- 验收要点：真正实现并验证打码前，禁止未经处理的证据图公开展示；去掉虚假“自动打码”承诺；实现可靠遮挡/模糊处理并经实际图像验证；评估历史图片；核实生产桶权限和现有公开对象；确保不能通过原图 URL 绕过
- 当前风险/备注：`owCompressImage()` 只做缩放和 JPEG 压缩，没有真正模糊或遮挡手机号、头像、姓名、账号等内容；上传界面承诺自动打码

### P1-06 Buddy 公共卡片存储型 XSS

- 证据等级：源码调用链已确认，生产执行未复现
- 涉及文件：`js/store.js`、`js/shows-ui.js`、`sql/20261203_exposure_fix.sql`、`sql/20261204_write_rls_hardening.sql`
- 修复状态：未修复
- 修复 commit：—
- 关联 SQL/迁移：尚未新增（需同步检查数据库字段约束）
- 生产核验状态：待实测；生产是否受影响待核实
- 验收要点：所有纯文本使用 `textContent` 或统一上下文安全转义；HTML 属性、URL、文本节点分别正确处理；禁止将访客输入直接拼进 HTML 或 inline JavaScript；检查昵称、粉丝类型、标签、备注和联系信息所有输出位置
- 当前风险/备注：`renderBuddyEntryCard()` 通过 `innerHTML` 插入访客可提交字段，`escapeBuddyText()` 未覆盖所有动态字段

### P1-07 海报存储桶允许匿名上传和覆盖

- 证据等级：SQL 源码已确认，生产策略是否生效待核实
- 涉及文件：`supabase/fix_batch_save_tours.sql`、`js/poster-local.js`、`functions/api/admin.js`，Supabase `posters` 存储桶
- 修复状态：未修复
- 修复 commit：—
- 关联 SQL/迁移：尚未新增；需要核实并调整 `posters` Storage 策略
- 生产核验状态：待核实（`posters` 桶策略是否已在生产生效、历史存储对象）
- 验收要点：撤销不必要的匿名 INSERT 和 UPDATE；保留业务需要的公开 SELECT；上传统一走已验证管理员身份的服务端管理接口；检查历史存储对象和其他策略，确认旧策略没有被后续迁移重新打开
- 当前风险/备注：`posters_upload_anon` 和 `posters_update_anon` 允许 anon/authenticated 对 `posters` 桶执行 INSERT/UPDATE，未限制对象所有权或路径

### P1-08 打卡审核队列图片属性注入

- 证据等级：源码已确认，生产利用未复现
- 涉及文件：`sql/20261128_city_checkin_spots.sql`、`js/travel-helper.js`
- 修复状态：未修复
- 修复 commit：—
- 关联 SQL/迁移：尚未新增（需增加字段/格式约束并核对迁移）
- 生产核验状态：待实测；管理员审核页面行为待核实
- 验收要点：严格验证图片 URL 或 Data URL；优先采用受控图片上传，不接受任意 HTML 属性内容；限制协议和来源；审核页面使用安全 DOM API 创建图片元素
- 当前风险/备注：匿名投稿 `proof_data` 仅简单前缀判断后直接插入审核页面图片 `src` 属性

### P1-09 打卡自定义标签通过 HTML 实体绕过过滤

- 证据等级：源码已确认，生产利用未复现
- 涉及文件：`js/travel-helper.js`
- 修复状态：未修复
- 修复 commit：—
- 关联 SQL/迁移：无
- 生产核验状态：待实测；生产利用情况待核实
- 验收要点：删除依赖 inline `onclick` 拼接参数的实现；改为 `data-*` 属性和独立事件监听器；所有标签文本采用安全 DOM API 或上下文转义；不依赖黑名单字符过滤作为 XSS 防护
- 当前风险/备注：`CHECKIN_FLAVOR_MARK_RE` 提取 `[[fav:...]]`，`checkinCleanFlavorTokens()` 仅过滤部分字符，浏览器解码 HTML 实体后可能逃逸

### P1-10 票根审核队列存储型 XSS

- 证据等级：源码已确认，生产利用未复现
- 涉及文件与 SQL：`sql/ticket_proofs.sql`（创建 `public.ticket_proofs`，定义 `show_key text not null`、`seat_area text`，无长度/字符约束；初始策略含 `proofs_insert_anon`）、`sql/20261204_write_rls_hardening.sql`（将 INSERT 策略收紧为 `ticket_proofs_insert_authenticated`，未增加字段约束）、`supabase/setup_contributor_credits.sql` 与 `supabase/fix_contributor_credits_feedback.sql`（仅补 `submitter_nickname` 列及授权）、`js/store.js`（客户端 POST `/rest/v1/ticket_proofs` 提交 `show_key`、`seat_area`）、`functions/api/admin.js`（GET 管理员票根队列，service_role 查询并返回 `show_key`、`seat_area` 等字段）、`js/admin-ui.js`（`loadProofReviewQueue()` 用 `innerHTML` 拼接 `p.show_key`、`p.seat_area`）
- 定位修正：原审查报告列出的 `sql/20261128_city_checkin_spots.sql` 经检索不含 `ticket_proofs`；票根表及策略实际位于 `sql/ticket_proofs.sql` 及上述后续迁移。当前未发现任何迁移为 `show_key`、`seat_area` 增加长度或字符约束
- 修复状态：未修复
- 修复 commit：—
- 关联 SQL/迁移：尚未新增（需服务端字段长度和字符约束）；当前相关基线脚本见上
- 生产核验状态：待实测；需通过直接 API 提交恶意测试值验证管理员审核页
- 验收要点：服务端增加字段长度和字符约束；前端使用 `textContent` 或安全转义；逐项检查审核队列所有访客可控字段；不能只限制正常前端表单输入
- 当前风险/备注：客户端提交的 `show_key`、`seat_area` 文本进入管理员审核队列后被直接插入 `innerHTML`；`sql/20261204_write_rls_hardening.sql` 只收紧了 INSERT 身份要求，没有限制字段内容

### P1-11 匿名举报可以直接隐藏换票需求

- 证据等级：源码已确认，生产状态待核实
- 涉及文件：`sql/20261230_show_demand.sql`；涉及 `report_show_demand()`、`report_out_item()`
- 修复状态：未修复
- 修复 commit：—
- 关联 SQL/迁移：尚未新增
- 生产核验状态：待核实；必须查询生产 `show_demand_settings.trial_open` 当前实际值，迁移默认值不能代表线上状态
- 验收要点：增加服务端可信举报身份或可靠频率限制；不允许单次未经审核的匿名举报直接隐藏正常帖子；使用举报阈值、审核队列或其他可追溯机制；防止通过更换 device_id 重复举报
- 当前风险/备注：允许匿名调用，举报者身份依赖客户端 `device_id`，单次举报即可将内容设为 `hidden`

### P1-12 打卡投稿次数限制可通过伪造 device_id 绕过

- 证据等级：源码已确认，生产状态待核实
- 涉及文件、函数与调用链：`sql/20261128_city_checkin_spots.sql` 定义并授权 `public.submit_checkin_spot(p_city, p_members, p_category, p_spot_name, p_note, p_proof_data, p_device_id)` 给 anon/authenticated；最新重定义为 `sql/20261202_checkin_note_limit.sql`。函数内仅在 `v_device <> ''` 时按 `public.city_checkin_spots.device_id` 统计 24 小时内 `pending`/`approved` 记录，达到 3 条抛出 `rate_limited`；`v_device = ''` 时直接跳过限流。客户端 `js/travel-helper.js` 调用 `getDeviceId()` 并以 `p_device_id` 传给 `submit_checkin_spot`；`getDeviceId()` 定义在 `js/store.js`，读取 `localStorage` 的 `onerland_device_id_v1`，异常时退回固定值 `device-fallback`
- 修复状态：未修复
- 修复 commit：—
- 关联 SQL/迁移：尚未新增
- 生产核验状态：待核实；现有数据库限制与生产实际调用行为待验证
- 验收要点：不能把客户端 `device_id` 当作唯一可信的反滥用身份；结合服务端速率限制、账号身份或其他可信机制；限制单 IP/单会话/单账号异常提交频率；防止恶意请求造成数据库和存储资源消耗
- 当前风险/备注：限流依赖客户端可任意清空或更换的 `device_id`，且空 `device_id` 直接绕过；`device-fallback` 还会造成多个异常客户端身份碰撞

## P2 清单

### P2-01 访客昵称身份可以被冒用

- 证据等级：源码已确认
- 涉及文件：`supabase/setup_fanchant_ratings.sql`、`supabase/fix_visitor_nickname_account.sql`、`js/chant-ui.js`、`js/store.js`
- 修复状态：未修复
- 修复 commit：—
- 关联 SQL/迁移：尚未新增
- 生产核验状态：待核实（公开评分数据、RPC 权限和历史昵称绑定数据）
- 验收要点：不向公开读取接口返回可用于冒用身份的 `voter_hash`；`account_key` 必须从可信认证上下文获取；不允许通过传入他人 `visitor_hash` 绑定身份；重新检查昵称认领与迁移逻辑
- 当前风险/备注：公开评分数据包含 `voter_hash` 且与旧键存在复用关系；`claim_visitor_nickname()`、`bind_visitor_nickname_account()` 接受客户端提供的 `visitor_hash` 和 `account_key`

### P2-02 举报墙公开接口返回 admin_note

- 证据等级：源码已确认
- 涉及文件、函数与调用链：`sql/20261230_show_demand.sql` 中 `public.show_wall_entries.admin_note` 字段，以及公开 RPC `public.list_wall_entries(p_admin_key text default null)`；该函数授权给 anon/authenticated，并在返回的 `jsonb_build_object` 中包含 `'admin_note', e.admin_note`。前端 `js/out-wall.js` 的 `owWallLoadList()` 调用 `owCall('list_wall_entries', {})` 加载公开举报墙列表
- 修复状态：未修复
- 修复 commit：—
- 关联 SQL/迁移：尚未新增
- 生产核验状态：待核实（公开 RPC 实际返回字段）
- 验收要点：公开接口只返回访客需要看到的字段；管理员备注仅允许经过管理员授权的接口读取
- 当前风险/备注：公开列表接口包含内部审核备注字段；前端当前未展示该字段并不影响接口已返回数据

### P2-03 管理员密码防爆破依赖单实例内存

- 证据等级：源码已确认
- 涉及文件：`functions/api/admin.js`
- 修复状态：未修复
- 修复 commit：—
- 关联 SQL/迁移：无
- 生产核验状态：待核实（Cloudflare WAF 或等效全局限流是否存在）
- 验收要点：使用跨实例共享的速率限制，或配置 Cloudflare WAF/等效全局限制；保留现有 timing-safe 比较；不得把单实例内存限制当成全局保护
- 当前风险/备注：密码错误计数保存在 Worker 单实例内存 Map 中，不同实例之间不共享

### P2-04 前端公开管理员邮箱

- 证据等级：源码已确认
- 涉及文件：`js/config.js`
- 修复状态：未修复
- 修复 commit：—
- 关联 SQL/迁移：无
- 生产核验状态：待核实（线上前端配置是否已暴露）
- 验收要点：移除前端不必要的管理员身份配置，管理员权限完全由服务端判断
- 当前风险/备注：`ADMIN_EMAIL` 暴露在前端；当前未确认可直接导致后台越权，因为服务端仍有独立身份验证

### P2-05 匿名上传票根证明图片可能造成存储资源滥用

- 证据等级：SQL 源码已确认，生产 Storage 策略待核实
- 涉及文件：`sql/ticket_proofs.sql`、`sql/20261204_write_rls_hardening.sql`，`ticket-proofs` Storage 桶和 `storage.objects` 策略
- 修复状态：未修复
- 修复 commit：—
- 关联 SQL/迁移：尚未新增
- 生产核验状态：待核实（`proofs_upload_anon` 是否生效、桶配置、孤立对象）
- 验收要点：检查生产 Storage 策略；限制文件大小、MIME 类型、对象路径和上传主体；清理无法关联有效业务记录的孤立对象；前端 5MB 限制和压缩不能代替服务端限制
- 当前风险/备注：票根记录匿名 INSERT 后来被收紧，但 Storage 上传策略仍可能允许匿名上传对象

### P2-06 用户投稿字段缺少完整数据库约束

- 证据等级：源码已确认，生产约束待核实
- 涉及文件、函数与调用链：
  - 媒体投稿：`supabase/setup_media_submissions.sql` 创建 `public.oner_media_submissions`（`category`、`title`、`video_url`、`bv_id`、`episode_date`、`submit_note`、`submitter_nickname` 等字段仅少量类型/状态约束，无完整长度、格式、数量限制），`oner_media_submissions_public_insert` 允许 anon/authenticated 直接 INSERT 且只校验 `status = 'pending'`，并授权列级 INSERT；`supabase/setup_contributor_credits.sql` 追加 `submitter_nickname` 列授权。前端 `js/daily-v2.js` 的 `submitMediaSubmission()` 与旧版 `js/daily-ui.js` 的 `submitMediaSubmission()` 直接 POST `/rest/v1/oner_media_submissions`（仅前端截断/校验）
  - 商务投稿（与报告“商家推荐”对应的已确认匿名投稿入口为商务档案投稿，是否另有独立“商家推荐”表待定位）：`supabase/setup_endorsement_submissions.sql` 创建 `public.oner_endorsement_submissions`，`oner_endorsement_submissions_public_insert` 允许 anon/authenticated 直接 INSERT 且只校验 `status = 'pending'`，`artist` 仅有取值检查；`supabase/20261201_brand_poster.sql` 增加 `poster_url` 并授权列级 INSERT；`js/brand-ui.js` 的 `submitEndorsementSubmission()` 直接 POST `/rest/v1/oner_endorsement_submissions`（仅前端校验/截断）
  - 独立“商家推荐”表/入口：**待定位**（当前仓库未检索到同名表或 RPC，不将其强行等同于商务档案投稿）
- 修复状态：未修复
- 修复 commit：—
- 关联 SQL/迁移：尚未新增
- 生产核验状态：待核实（相关表字段长度、格式、枚举、数量限制和匿名提交频率控制）
- 验收要点：数据库增加合理的长度、格式、枚举和数量限制；对匿名提交增加服务端速率控制；不能只依赖前端长度和频率限制
- 当前风险/备注：直接 REST/RPC 请求可绕过前端限制向公开 INSERT 表写入超长或异常字段；报告所称“商家推荐”独立入口待定位

### P2-07 Like 取消点赞可能重复扣减计数

- 证据等级：源码已确认
- 涉及文件：`functions/api/likes.js`
- 修复状态：未修复
- 修复 commit：—
- 关联 SQL/迁移：尚未新增（需要可靠的点赞关系记录/表结构确认）
- 生产核验状态：待核实（生产是否出现计数异常）
- 验收要点：建立可靠的点赞关系记录，只有存在对应关系时才能删除关系并扣减计数
- 当前风险/备注：unlike 操作没有充分证明调用者此前确实点赞，重复调用可能造成计数错误

### P2-08 多类投票身份由客户端提交

- 证据等级：源码已确认
- 涉及文件、函数与调用链：
  - 现场状态灯：`sql/20261221_zero_comment_features.sql` 创建 `public.show_status_votes`（含 `voter_hash` 唯一约束）；`sql/20261221_zero_comment_patch2_status_vote_rpc.sql` 定义 `public.upsert_show_status_vote(p_show_id text, p_metric text, p_level text, p_voter_hash text)` 并授权 anon/authenticated；前端 `js/pure-tools.js` 的 `zeroVoterHash()`（读取 `getVisitorHash()` / `onerland_visitor_hash_v1`，否则本地随机生成）作为 `p_voter_hash` 传给 `upsert_show_status_vote`
  - 歌曲投票：`sql/20261221_zero_comment_features.sql` 创建 `public.show_song_votes`（含 `voter_hash` 唯一约束）；`sql/20261221_zero_comment_patch3_song_vote_rpc.sql` 定义 `public.toggle_show_song_vote(p_show_id text, p_song_key text, p_voter_hash text)` 并授权 anon/authenticated；前端 `js/pure-tools.js` 的 `toggle_show_song_vote` 调用使用 `zeroVoterHash()`
  - 媒体标签投票：`supabase/setup_media_tag_votes.sql` 创建 `public.oner_media_tag_votes` 与 `public.toggle_media_tag_vote(...)`；`supabase/fix_media_tag_vote_ambiguous.sql` 为最新函数定义（`p_video_id text, p_tag_key text, p_voter_hash text`）并授权 anon/authenticated；前端 `js/daily-v2.js` 的 `mediaTagVoterHash()`（读取 `onerland_fanchant_voter_hash_v1`）传给 `toggle_media_tag_vote`，旧版 `js/daily-ui.js` 的 `mediaTagVoterHash()` 同样提交 `p_voter_hash`
  - 粉丝团打分相关客户端 `voter_hash` 归属 P2-01，不在此重复登记
- 修复状态：未修复
- 修复 commit：—
- 关联 SQL/迁移：尚未新增
- 生产核验状态：待核实（所有投票表与 RPC 的真实身份来源）
- 验收要点：核对所有投票表和 RPC 的身份来源，防止客户端伪造多个 `voter_hash` 身份
- 当前风险/备注：上述 RPC 均信任客户端传入的 `p_voter_hash`，只能做非空/格式检查，无法证明身份唯一性；可通过本地存储清空或伪造新值重复投票

### P2-09 旧 SQL 脚本可能重新开放匿名权限

- 证据等级：源码已确认，生产是否误执行待核实
- 涉及文件：`sql/buddy_requests.sql`、`sql/fan_chant_ratings.sql`、`sql/security_votes.sql` 及后续 exposure fix / write hardening 迁移
- 修复状态：未修复
- 修复 commit：—
- 关联 SQL/迁移：需要标记历史脚本为 deprecated，建立唯一迁移执行顺序
- 生产核验状态：待核实（生产实际迁移历史与当前权限基线）
- 验收要点：明确标记历史脚本为 deprecated；建立唯一、明确的迁移执行顺序；不得将旧建表脚本当作当前生产权限基线；对所有迁移做权限差异检查
- 当前风险/备注：旧脚本包含较宽泛的匿名读写策略，后续脚本虽收紧，但旧文件仍可能被误执行

### P2-10 生产 RLS 审计 SQL 不完整

- 证据等级：源码已确认
- 涉及文件：`sql/20261226_rls_audit.sql`
- 修复状态：未修复
- 修复 commit：—
- 关联 SQL/迁移：此前已准备七项只读审计查询，但尚未由用户在生产数据库执行
- 生产核验状态：待核实（生产 RLS、RPC EXECUTE 权限、Storage 策略和默认 ACL 尚未实际审计）
- 验收要点：覆盖所有公开函数的实际执行权限、PUBLIC/anon/authenticated 函数 ACL、默认函数权限、表/视图权限和 RLS 状态、RLS policy、Storage bucket 配置、`storage.objects` 策略和默认 ACL
- 当前风险/备注：现有函数权限查询可能漏掉 PUBLIC 角色权限，也未充分处理 `proacl IS NULL` 时的默认权限

## 其他建议加固项

### G-01 安全响应头

- 证据等级：建议加固
- 涉及文件：`_headers`
- 修复状态：未实施
- 修复 commit：—
- 生产核验状态：待核实线上响应头
- 验收要点：检查并补齐 Content-Security-Policy（先兼容性测试）、Strict-Transport-Security、X-Content-Type-Options、Referrer-Policy、Permissions-Policy；不得直接上线未经测试的严格 CSP

### G-02 GitHub Actions 第三方 Action 固定完整 commit SHA

- 证据等级：建议加固
- 涉及文件：`.github/workflows/android-shell.yml`、`.github/workflows/sync_shows_fallback.yml`、`.github/workflows/update_tour.yml`
- 修复状态：未实施
- 修复 commit：—
- 生产核验状态：待核实
- 验收要点：将第三方 Action 固定到审核过的完整 commit SHA，并定期更新；当前工作流仍使用 `actions/checkout@v4`、`actions/setup-java@v4`、`gradle/actions/setup-gradle@v4`、`actions/upload-artifact@v4`、`actions/setup-node@v4`、`actions/setup-python@v5` 等版本标签

### G-03 统计页面 refererHost 输出统一转义

- 证据等级：建议加固
- 涉及文件：`js/admin-ui.js`
- 修复状态：未修复
- 修复 commit：—
- 生产核验状态：尚未确认可利用
- 验收要点：Cloudflare Analytics 的 `refererHost` 用于 HTML 文本和 `title` 属性时统一安全转义

### G-04 前端本地数据与 inline handler 清理

- 证据等级：建议加固
- 涉及文件：本地票夹、相册等模块中动态值拼接 inline JavaScript 的位置
- 修复状态：未修复
- 修复 commit：—
- 生产核验状态：当前未确认存在跨用户攻击链，不得与已确认的公共存储型 XSS 混为一谈
- 验收要点：逐步清理动态值拼接 inline handler 的写法，改用安全 DOM API 和事件监听器

## 报告建议的修复批次

1. 第一批：优先阻断高风险数据暴露
   - P1-01 内部文件公开访问
   - P1-02 Supabase 用户数据共享缓存
   - P1-03 device_id 所有权漏洞
   - P1-05 举报墙图片未真正打码
   - P1-07 海报桶匿名覆盖
2. 第二批：修复脚本注入
   - P1-06 Buddy 公共卡片 XSS
   - P1-08 打卡审核图片属性注入
   - P1-09 打卡标签实体绕过
   - P1-10 票根审核队列 XSS
3. 第三批：修复业务滥用与版权应急机制
   - P1-04 版权应急开关 fail-open
   - P1-11 匿名举报隐藏帖子
   - P1-12 投稿次数限制绕过
4. 第四批：P2 和安全加固
   - P2-01 至 P2-10，以及 G-01 至 G-04

## 明确未完成的生产核验

以下事项不能仅凭源码审查得出生产结论：

1. Cloudflare Production 实际部署 SHA 是否等于 `a2d43fa`（当前 `origin/main` 为 `be8681a4`，但是否已部署待核实）；
2. 相关 SQL 迁移是否已在生产数据库执行；
3. `show_demand_settings.trial_open` 当前真实值；
4. `posters`、`feedback-shots`、`ticket-proofs` 等 Storage 桶的生产配置；
5. 生产环境中实际生效的 RLS、RPC EXECUTE 权限和 Storage 策略；
6. 已上传举报墙图片是否存在未打码敏感信息；
7. 生产环境是否已经出现相关攻击或数据泄露。

## 基线维护记录

| 日期 | 变更 | 说明 |
| --- | --- | --- |
| 2027-01-01 | 建立安全基线 | 第一阶段仅建立 `AGENTS.md`、`SECURITY.md`、`security/SECURITY_BASELINE.md` 及工具适配入口；未修复业务漏洞、未修改业务代码、数据库、Storage 或生产配置，未部署 |
| 2027-01-01 | 复核文件定位 | 复核 P1-10 票根 SQL 关联，补充 P1-12、P2-02、P2-06、P2-08 的文件、函数与调用链；P2-06 独立“商家推荐”入口标记为待定位；所有问题保持未修复 |
