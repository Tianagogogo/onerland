-- ============================================================
-- 2027-01-01 M01 Preview 只读核查脚本
-- 范围：五个反馈管理员 RPC、uuid 重载、实际定义与权限、
--       _feedback_admin_ok(text)、site_feedback 字段、
--       show_demand 管理员 RPC 与三个 helper。
-- 说明：
--   - 本文件全部为只读 SELECT / 系统目录查询，不调用业务 RPC，不修改数据库状态。
--   - 每个查询结果包含预期、异常判定及安全影响说明。
--   - 系统目录无法单独证明源码一致或认证语义正确时，明确标注“无法仅凭本查询验证”。
--   - 本轮只生成脚本，未连接 Preview/生产数据库，未执行任何查询。
-- ============================================================


-- ============================================================
-- 1) 五个反馈管理员 text 目标签名与 uuid 重载是否存在
-- ============================================================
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
),
resolved as (
  select e.signature,
         e.expected_class,
         e.expected_present,
         to_regprocedure(e.signature)::oid as resolved_oid
  from expected e
)
select r.signature as expected_signature,
       r.expected_class,
       r.expected_present,
       (r.resolved_oid is not null) as expected_object_exists,
       r.resolved_oid::oid as function_oid,
       case
         when r.expected_present and r.resolved_oid is null then 'ABNORMAL: expected object missing'
         when not r.expected_present and r.resolved_oid is not null then 'ABNORMAL: historical uuid overload still exists; review stale definition and ACL'
         when r.expected_present then 'OK: expected object exists'
         else 'OK: no uuid overload found'
       end as finding,
       case
         when r.expected_present then '预期存在目标 text 签名'
         else '按仓库最新迁移顺序 uuid 旧重载应不存在；如存在必须记录完整签名并复核'
       end as expected_result,
       case
         when r.expected_class = 'TARGET_TEXT' and r.resolved_oid is null
           then '目标签名缺失时认证修复未落到目标重载，管理 RPC 可能不可用或仍由历史重载提供服务。'
         when r.expected_class = 'UUID_OVERLOAD' and r.resolved_oid is not null
           then 'uuid 旧重载可能保留历史认证实现或历史 ACL，属于额外入口，必须复核完整定义及权限。'
         else '继续核对第 3、4、5 节的定义与权限；无法仅凭本查询验证函数体安全语义。'
       end as security_impact
  from resolved r
 order by r.expected_class, r.signature;


-- ============================================================
-- 2) 五个反馈管理员 RPC 的全部 public 重载清单（完整函数签名）
-- ============================================================
with expected(sig, signature_class) as (
  values
    ('public.admin_get_feedbacks(text)', 'TARGET_TEXT'),
    ('public.admin_mark_feedback_read(text,text)', 'TARGET_TEXT'),
    ('public.admin_delete_feedback(text,text)', 'TARGET_TEXT'),
    ('public.admin_reply_feedback(text,text,text)', 'TARGET_TEXT'),
    ('public.admin_toggle_feedback_public(text,text,boolean)', 'TARGET_TEXT'),
    ('public.admin_get_feedbacks(uuid)', 'UUID_OVERLOAD'),
    ('public.admin_mark_feedback_read(uuid,text)', 'UUID_OVERLOAD'),
    ('public.admin_delete_feedback(uuid,text)', 'UUID_OVERLOAD'),
    ('public.admin_reply_feedback(uuid,text,text)', 'UUID_OVERLOAD'),
    ('public.admin_toggle_feedback_public(uuid,text,boolean)', 'UUID_OVERLOAD')
),
exp as (
  select to_regprocedure(sig)::oid as oid, signature_class
  from expected
),
actual as (
  select p.oid,
         p.proname,
         p.oid::regprocedure::text as actual_signature,
         pg_get_function_identity_arguments(p.oid) as identity_args,
         pg_get_function_arguments(p.oid) as full_args,
         pg_get_function_result(p.oid) as result_type,
         e.signature_class
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  left join exp e on e.oid = p.oid
  where n.nspname = 'public'
    and p.proname in (
      'admin_get_feedbacks',
      'admin_mark_feedback_read',
      'admin_delete_feedback',
      'admin_reply_feedback',
      'admin_toggle_feedback_public'
    )
    and p.prokind = 'f'
)
select a.actual_signature,
       a.proname as function_name,
       a.identity_args,
       a.full_args,
       a.result_type,
       coalesce(a.signature_class, 'UNEXPECTED_OVERLOAD') as signature_class,
       case
         when a.signature_class is null then 'ABNORMAL: unexpected overload signature'
         else 'INFO: overload listed'
       end as finding,
       '预期仅列出目标 text 签名；任意额外 uuid 或其它签名均需逐项复核' as expected_result,
       '额外重载可能绕过目标修复或保留旧权限，必须结合第 3、4 节核对完整定义与 ACL。无法仅凭本查询验证认证语义。' as security_impact
  from actual a
 order by a.proname, a.identity_args;


-- ============================================================
-- 3) 五个反馈管理员 RPC 的完整函数定义与属性
-- ============================================================
with funcs as (
  select p.oid,
         p.oid::regprocedure::text as signature,
         pg_get_function_identity_arguments(p.oid) as identity_args,
         pg_get_function_arguments(p.oid) as full_args,
         pg_get_function_result(p.oid) as result_type,
         l.lanname as language_name,
         p.prosecdef,
         p.proconfig,
         (select cfg
            from unnest(coalesce(p.proconfig, '{}'::text[])) as cfg
           where cfg like 'search_path=%'
           limit 1) as search_path_setting,
         pg_get_userbyid(p.proowner) as owner_name,
         p.provolatile,
         p.proisstrict,
         p.proparallel,
         p.proleakproof,
         p.procost,
         p.prorows,
         p.proacl,
         p.proacl is null as proacl_is_null,
         p.prokind,
         p.pronargs,
         p.pronargdefaults
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  join pg_language l on l.oid = p.prolang
  where n.nspname = 'public'
    and p.proname in (
      'admin_get_feedbacks',
      'admin_mark_feedback_read',
      'admin_delete_feedback',
      'admin_reply_feedback',
      'admin_toggle_feedback_public'
    )
    and p.prokind = 'f'
)
select f.signature,
       f.identity_args,
       f.full_args,
       f.result_type,
       f.language_name,
       f.prosecdef as security_definer,
       f.proconfig as proconfig_array,
       f.search_path_setting,
       f.owner_name,
       f.provolatile,
       case f.provolatile
         when 'i' then 'IMMUTABLE'
         when 's' then 'STABLE'
         when 'v' then 'VOLATILE'
         else f.provolatile::text
       end as volatility,
       f.proisstrict as is_strict,
       f.proparallel,
       case f.proparallel
         when 's' then 'PARALLEL SAFE'
         when 'r' then 'PARALLEL RESTRICTED'
         when 'u' then 'PARALLEL UNSAFE'
         else f.proparallel::text
       end as parallel_safety,
       f.proleakproof as leakproof,
       f.procost as cost,
       f.prorows as rows_estimate,
       f.pronargs,
       f.pronargdefaults,
       f.proacl::text as proacl_raw,
       f.proacl_is_null,
       pg_get_functiondef(f.oid) as full_definition,
       case
         when not f.prosecdef then 'ABNORMAL: SECURITY DEFINER is false'
         when f.language_name <> 'plpgsql' then 'ABNORMAL: language is not plpgsql'
         when f.search_path_setting is distinct from 'search_path=public, extensions'
           then 'ABNORMAL: search_path is not fixed to public, extensions'
         when f.result_type <> 'jsonb' then 'ABNORMAL: return type is not jsonb'
         else 'INFO: definition and properties recorded; manually review full_definition'
       end as property_finding,
       '预期：text 目标存在、language=plpgsql、returns=jsonb、security_definer=true、search_path=public, extensions；owner/volatility/strict/parallel 记录实际值' as expected_result,
       '属性异常可能改变权限边界或执行行为；完整函数体及认证语义无法仅凭本查询验证，必须人工审查 full_definition。' as security_impact
  from funcs f
 order by f.signature;


-- ============================================================
-- 4) 五个反馈管理员 RPC 的实际权限（处理 NULL ACL 默认语义）
-- ============================================================
with funcs as (
  select p.oid,
         p.oid::regprocedure::text as signature,
         p.proname,
         p.proacl,
         p.proowner,
         coalesce(
           (
             p.oid = to_regprocedure('public.admin_get_feedbacks(text)')::oid
             or p.oid = to_regprocedure('public.admin_mark_feedback_read(text,text)')::oid
             or p.oid = to_regprocedure('public.admin_delete_feedback(text,text)')::oid
             or p.oid = to_regprocedure('public.admin_reply_feedback(text,text,text)')::oid
             or p.oid = to_regprocedure('public.admin_toggle_feedback_public(text,text,boolean)')::oid
           ),
           false
         ) as is_target_text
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
    and p.prokind = 'f'
),
perms as (
  select f.oid,
         f.signature,
         f.proname,
         f.is_target_text,
         f.proacl::text as proacl_raw,
         f.proacl is null as proacl_is_null,
         pg_get_userbyid(f.proowner) as owner_name,
         case
           when f.proacl is null then true
           else exists (
             select 1
             from aclexplode(coalesce(f.proacl, '{}'::aclitem[])) as a
             where a.grantee = 0
               and a.privilege_type = 'EXECUTE'
           )
         end as public_execute,
         coalesce(
           (select bool_or(has_function_privilege(r.oid, f.oid, 'EXECUTE'))
              from pg_roles r
             where r.rolname = 'anon'),
           null
         ) as anon_execute,
         coalesce(
           (select bool_or(has_function_privilege(r.oid, f.oid, 'EXECUTE'))
              from pg_roles r
             where r.rolname = 'authenticated'),
           null
         ) as authenticated_execute,
         coalesce(
           (select bool_or(has_function_privilege(r.oid, f.oid, 'EXECUTE'))
              from pg_roles r
             where r.rolname = 'service_role'),
           null
         ) as service_role_execute,
         coalesce(
           (select bool_or(a.grantee = f.proowner and a.privilege_type = 'EXECUTE')
              from aclexplode(coalesce(f.proacl, '{}'::aclitem[])) as a),
           false
         ) as owner_explicit_acl_execute,
         has_function_privilege(f.proowner, f.oid, 'EXECUTE') as owner_execute,
         (select count(*) from pg_roles r where r.rolname = 'anon') > 0 as anon_role_exists,
         (select count(*) from pg_roles r where r.rolname = 'authenticated') > 0 as authenticated_role_exists,
         (select count(*) from pg_roles r where r.rolname = 'service_role') > 0 as service_role_exists
  from funcs f
)
select p.signature,
       p.proname as function_name,
       p.is_target_text,
       p.proacl_raw,
       p.proacl_is_null,
       case
         when p.proacl_is_null
           then 'proacl NULL → PostgreSQL 默认函数 ACL 生效：默认授予 PUBLIC EXECUTE，同时 owner 拥有权限'
         else 'proacl 非 NULL：按数组实际条目解释，不应用默认 PUBLIC 推导'
       end as null_acl_semantics_note,
       p.public_execute,
       p.anon_execute,
       p.authenticated_execute,
       p.service_role_execute,
       p.owner_name,
       p.owner_explicit_acl_execute,
       p.owner_execute,
       p.anon_role_exists,
       p.authenticated_role_exists,
       p.service_role_exists,
       case
         when not p.is_target_text then 'INFO: non-target overload; review stale overload ACL'
         when p.proacl_is_null then 'ABNORMAL: proacl NULL means default PUBLIC EXECUTE applies'
         when p.public_execute then 'ABNORMAL: PUBLIC has EXECUTE on target text function'
         when p.anon_execute is null or not p.anon_execute
           then 'ABNORMAL: anon lacks EXECUTE or role missing'
         when p.authenticated_execute is null or not p.authenticated_execute
           then 'ABNORMAL: authenticated lacks EXECUTE or role missing'
         else 'OK: PUBLIC not executable; anon/authenticated executable as expected; inspect service_role and owner fields'
       end as finding,
       '目标 text 预期：PUBLIC=false、anon=true、authenticated=true；service_role 与 owner 必须记录实际值；NULL ACL 必须按默认 PUBLIC EXECUTE 解释，不得误判为无权限' as expected_result,
       'PUBLIC 或错误角色拥有 EXECUTE 会扩大管理 RPC 调用面；即使口令仍由服务端校验，异常 ACL 仍应修正。service_role/owner 实际权限记录实际值；无法仅凭本查询验证权限语义是否符合预期。' as security_impact
  from perms p
 order by p.signature;


-- ============================================================
-- 5) proacl / aclexplode 明细（NULL ACL 显式展开默认语义）
-- ============================================================
with funcs as (
  select p.oid,
         p.oid::regprocedure::text as signature,
         p.proacl,
         p.proowner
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
    and p.prokind = 'f'
),
explicit_acl as (
  select f.signature,
         '显式 proacl 条目' as acl_source,
         case a.grantee
           when 0 then 'PUBLIC'
           else pg_get_userbyid(a.grantee)
         end as grantee_name,
         pg_get_userbyid(a.grantor) as grantor_name,
         a.privilege_type,
         a.is_grantable
  from funcs f
  cross join lateral aclexplode(coalesce(f.proacl, '{}'::aclitem[])) as a
  where f.proacl is not null
),
implicit_acl as (
  select f.signature,
         'proacl NULL 默认：PUBLIC EXECUTE' as acl_source,
         'PUBLIC'::text as grantee_name,
         pg_get_userbyid(f.proowner) as grantor_name,
         'EXECUTE'::text as privilege_type,
         false as is_grantable
  from funcs f
  where f.proacl is null
  union all
  select f.signature,
         'proacl NULL 默认：owner 权限' as acl_source,
         pg_get_userbyid(f.proowner) as grantee_name,
         pg_get_userbyid(f.proowner) as grantor_name,
         'ALL（owner）'::text as privilege_type,
         false as is_grantable
  from funcs f
  where f.proacl is null
)
select signature,
       acl_source,
       grantee_name,
       grantor_name,
       privilege_type,
       is_grantable,
       '逐条核对 PUBLIC、anon、authenticated、service_role；NULL ACL 必须展开为默认 PUBLIC EXECUTE 而非空权限' as expected_result,
       case
         when acl_source like 'proacl NULL%' then 'ABNORMAL_WARN: proacl NULL 使用默认语义，需确认是否预期'
         when grantee_name in ('PUBLIC', 'anon', 'authenticated', 'service_role') and privilege_type = 'EXECUTE'
           then 'INFO: 记录实际 EXECUTE 条目'
         else 'INFO: 记录实际 ACL 条目'
       end as finding,
       '错误角色的 EXECUTE 会扩大调用面；默认 PUBLIC EXECUTE 尤其需要与目标 text 函数预期核对。无法仅凭本查询验证权限语义。' as security_impact
  from (
    select * from explicit_acl
    union all
    select * from implicit_acl
  ) acl_rows
 order by signature, acl_source, grantee_name, privilege_type;


-- ============================================================
-- 6) _feedback_admin_ok(text) 目标签名定义、属性、权限与行为标记
-- ============================================================
with target as (
  select to_regprocedure('public._feedback_admin_ok(text)')::oid as oid
),
helper as (
  select t.oid,
         case when t.oid is null then null else p.oid::regprocedure::text end as signature,
         case when t.oid is null then null else pg_get_function_identity_arguments(p.oid) end as identity_args,
         case when t.oid is null then null else pg_get_function_arguments(p.oid) end as full_args,
         case when t.oid is null then null else pg_get_function_result(p.oid) end as result_type,
         case when t.oid is null then null else l.lanname end as language_name,
         case when t.oid is null then null else p.prosecdef end as security_definer,
         case when t.oid is null then null else p.proconfig end as proconfig_array,
         case when t.oid is null then null else
           (select cfg
              from unnest(coalesce(p.proconfig, '{}'::text[])) as cfg
             where cfg like 'search_path=%'
             limit 1)
         end as search_path_setting,
         case when t.oid is null then null else pg_get_userbyid(p.proowner) end as owner_name,
         case when t.oid is null then null else p.provolatile end as provolatile,
         case when t.oid is null then null else p.proisstrict end as proisstrict,
         case when t.oid is null then null else p.proparallel end as proparallel,
         case when t.oid is null then null else p.proleakproof end as proleakproof,
         case when t.oid is null then null else p.procost end as procost,
         case when t.oid is null then null else p.prorows end as prorows,
         case when t.oid is null then null else p.proacl end as proacl,
         case when t.oid is null then null else p.proacl is null end as proacl_is_null,
         case when t.oid is null then null else pg_get_functiondef(p.oid) end as full_definition
  from target t
  left join pg_proc p on p.oid = t.oid
  left join pg_language l on l.oid = p.prolang
),
perms as (
  select h.*,
         case
           when h.oid is null then null
           when h.proacl is null then true
           else exists (
             select 1
             from aclexplode(coalesce(h.proacl, '{}'::aclitem[])) as a
             where a.grantee = 0
               and a.privilege_type = 'EXECUTE'
           )
         end as public_execute,
         coalesce(
           (select bool_or(has_function_privilege(r.oid, h.oid, 'EXECUTE'))
              from pg_roles r
             where r.rolname = 'anon' and h.oid is not null),
           null
         ) as anon_execute,
         coalesce(
           (select bool_or(has_function_privilege(r.oid, h.oid, 'EXECUTE'))
              from pg_roles r
             where r.rolname = 'authenticated' and h.oid is not null),
           null
         ) as authenticated_execute,
         coalesce(
           (select bool_or(has_function_privilege(r.oid, h.oid, 'EXECUTE'))
              from pg_roles r
             where r.rolname = 'service_role' and h.oid is not null),
           null
         ) as service_role_execute
  from helper h
)
select (h.oid is not null) as helper_exists,
       h.signature,
       h.identity_args,
       h.full_args,
       h.result_type,
       h.language_name,
       h.security_definer,
       h.proconfig_array,
       h.search_path_setting,
       h.owner_name,
       h.provolatile,
       case h.provolatile
         when 'i' then 'IMMUTABLE'
         when 's' then 'STABLE'
         when 'v' then 'VOLATILE'
         else h.provolatile::text
       end as volatility,
       h.proisstrict as is_strict,
       h.proparallel,
       case h.proparallel
         when 's' then 'PARALLEL SAFE'
         when 'r' then 'PARALLEL RESTRICTED'
         when 'u' then 'PARALLEL UNSAFE'
         else h.proparallel::text
       end as parallel_safety,
       h.proleakproof as leakproof,
       h.procost as cost,
       h.prorows as rows_estimate,
       h.proacl::text as proacl_raw,
       h.proacl_is_null,
       h.public_execute,
       h.anon_execute,
       h.authenticated_execute,
       h.service_role_execute,
       case
         when h.oid is null then null
         else has_function_privilege(
           (select p.proowner from pg_proc p where p.oid = h.oid),
           h.oid,
           'EXECUTE'
         )
       end as owner_execute,
       h.full_definition,
       case when h.oid is null then null
         else strpos(coalesce(h.full_definition, ''), 'p_admin_key is null or btrim(p_admin_key)') > 0
       end as marker_empty_key_short_circuit_text_present,
       case when h.oid is null then null
         else strpos(coalesce(h.full_definition, ''), 'return false') > 0
       end as marker_return_false_present,
       case when h.oid is null then null
         else strpos(coalesce(h.full_definition, ''), 'security_admin_config') > 0
       end as marker_security_admin_config_present,
       case when h.oid is null then null
         else strpos(coalesce(h.full_definition, ''), 'digest') > 0
          and strpos(coalesce(h.full_definition, ''), 'sha256') > 0
       end as marker_digest_sha256_present,
       case when h.oid is null then null
         else strpos(coalesce(h.full_definition, ''), '28000') > 0
       end as marker_errcode_28000_present,
       case
         when h.oid is null then 'ABNORMAL: _feedback_admin_ok(text) missing; all feedback/show_demand admin RPCs that depend on it cannot authenticate'
         when h.security_definer is not true then 'ABNORMAL: helper is not SECURITY DEFINER'
         when h.search_path_setting is distinct from 'search_path=public, extensions'
           then 'ABNORMAL: helper search_path is not fixed to public, extensions'
         when h.public_execute or h.anon_execute or h.authenticated_execute
           then 'ABNORMAL: helper is executable by PUBLIC/anon/authenticated'
         when h.result_type <> 'boolean' then 'ABNORMAL: helper return type is not boolean'
         else 'INFO: helper exists and properties recorded; compare full_definition with repo versions manually'
       end as finding,
       '预期存在 public._feedback_admin_ok(text)，returns boolean，SECURITY DEFINER=true，search_path=public, extensions；PUBLIC/anon/authenticated 默认不应有 EXECUTE；service_role/owner 记录实际值' as expected_result,
       '版本 A：空/NULL 口令直接 return false；错误口令返回 false；key_sha256 未配置抛异常。版本 B：空/NULL/错误口令抛 28000；key_sha256 未配置抛 28000；且没有空口令前置短路。无法仅凭本查询验证：必须将 full_definition 与仓库 sql/site_feedback.sql:61-79（版本 A）及 supabase/fix_feedback_admin_rpc.sql:54-80（版本 B）人工比对，并确认实际空口令、错误口令、未配置 hash 的处理行为。' as security_impact,
       '无法仅凭本查询验证仓库文本一致性；full_definition 为完整定义，请逐行对照仓库当前认可 helper 版本。' as repo_comparison_note
  from perms h;


-- ============================================================
-- 6b) _feedback_admin_ok 的全部 public 重载（防止遗漏其它签名）
-- ============================================================
select p.oid::regprocedure::text as actual_signature,
       pg_get_function_identity_arguments(p.oid) as identity_args,
       pg_get_function_arguments(p.oid) as full_args,
       pg_get_function_result(p.oid) as result_type,
       pg_get_userbyid(p.proowner) as owner_name,
       p.prosecdef as security_definer,
       p.proconfig as proconfig_array,
       p.proacl::text as proacl_raw,
       p.proacl is null as proacl_is_null,
       pg_get_functiondef(p.oid) as full_definition,
       case
         when p.oid = to_regprocedure('public._feedback_admin_ok(text)')::oid
           then 'INFO: expected text helper signature'
         else 'ABNORMAL: extra overload of _feedback_admin_ok; review definition and ACL'
       end as finding,
       '预期仅有 public._feedback_admin_ok(text)；额外重载需确认是否可被外部利用或改变认证行为' as expected_result,
       '额外重载可能提供旁路入口；完整定义需人工核对。无法仅凭本查询验证认证语义。' as security_impact
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public'
   and p.proname = '_feedback_admin_ok'
   and p.prokind = 'f'
 order by p.oid::regprocedure::text;


-- ============================================================
-- 6c) _feedback_admin_ok 的 proacl / aclexplode 明细（含 NULL 默认语义）
-- ============================================================
with funcs as (
  select p.oid,
         p.oid::regprocedure::text as signature,
         p.proacl,
         p.proowner
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.proname = '_feedback_admin_ok'
    and p.prokind = 'f'
),
explicit_acl as (
  select f.signature,
         '显式 proacl 条目' as acl_source,
         case a.grantee
           when 0 then 'PUBLIC'
           else pg_get_userbyid(a.grantee)
         end as grantee_name,
         pg_get_userbyid(a.grantor) as grantor_name,
         a.privilege_type,
         a.is_grantable
  from funcs f
  cross join lateral aclexplode(coalesce(f.proacl, '{}'::aclitem[])) as a
  where f.proacl is not null
),
implicit_acl as (
  select f.signature,
         'proacl NULL 默认：PUBLIC EXECUTE' as acl_source,
         'PUBLIC'::text as grantee_name,
         pg_get_userbyid(f.proowner) as grantor_name,
         'EXECUTE'::text as privilege_type,
         false as is_grantable
  from funcs f
  where f.proacl is null
  union all
  select f.signature,
         'proacl NULL 默认：owner 权限' as acl_source,
         pg_get_userbyid(f.proowner) as grantee_name,
         pg_get_userbyid(f.proowner) as grantor_name,
         'ALL（owner）'::text as privilege_type,
         false as is_grantable
  from funcs f
  where f.proacl is null
)
select signature,
       acl_source,
       grantee_name,
       grantor_name,
       privilege_type,
       is_grantable,
       '预期 helper 仅 owner/service_role 可控，PUBLIC/anon/authenticated 不应有 EXECUTE；NULL proacl 必须按默认 PUBLIC EXECUTE 解释' as expected_result,
       case
         when acl_source like 'proacl NULL%' then 'ABNORMAL_WARN: proacl NULL 使用默认 PUBLIC EXECUTE 语义'
         when grantee_name in ('PUBLIC', 'anon', 'authenticated') and privilege_type = 'EXECUTE'
           then 'ABNORMAL: helper 对 PUBLIC/anon/authenticated 暴露 EXECUTE'
         else 'INFO: 记录 helper 实际 ACL 条目'
       end as finding,
       'helper ACL 过宽会扩大认证入口；无法仅凭本查询验证认证语义与仓库版本一致性。' as security_impact
  from (
    select * from explicit_acl
    union all
    select * from implicit_acl
  ) acl_rows
 order by signature, acl_source, grantee_name, privilege_type;


-- ============================================================
-- 7) site_feedback 必需字段是否存在
-- ============================================================
with expected(column_name) as (
  values ('screenshot_url'), ('is_public_credit'), ('submitter_nickname')
),
tbl as (
  select c.oid
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public'
    and c.relname = 'site_feedback'
    and c.relkind in ('r', 'p')
  limit 1
)
select e.column_name,
       (t.oid is not null) as table_exists,
       (a.attname is not null) as column_exists,
       format_type(a.atttypid, a.atttypmod) as data_type,
       a.attnotnull as not_null,
       case when d.adbin is null then null else pg_get_expr(d.adbin, d.adrelid) end as default_expr,
       case
         when t.oid is null then 'ABNORMAL: public.site_feedback table missing'
         when a.attname is null then 'ABNORMAL: required column missing'
         else 'OK: column exists'
       end as finding,
       case e.column_name
         when 'screenshot_url' then '记录是否存在；当前最小修复迁移不再引用该字段，但历史版本或前端截图功能可能依赖'
         when 'is_public_credit' then '最新版反馈管理员函数引用该列，缺失会导致查询/更新运行时错误'
         when 'submitter_nickname' then 'admin_get_feedbacks 最新版引用该列，缺失会导致读取反馈运行时错误'
         else '记录实际结构'
       end as expected_result,
       case
         when t.oid is null then '缺少 site_feedback 表会导致所有反馈管理员 RPC 失败。'
         when a.attname is null and e.column_name in ('is_public_credit', 'submitter_nickname')
           then '缺少被函数直接引用的列会导致对应反馈管理员 RPC 报错，影响管理后台功能。'
         when a.attname is null and e.column_name = 'screenshot_url'
           then '当前最小迁移不直接依赖该列；若前端仍读取截图需另行确认兼容性。'
         else '字段存在；继续核对类型与默认值是否符合预期。无法仅凭本查询验证字段值语义。'
       end as security_impact
  from expected e
  left join tbl t on true
  left join pg_attribute a
    on a.attrelid = t.oid
   and a.attname = e.column_name
   and a.attnum > 0
   and not a.attisdropped
  left join pg_attrdef d
    on d.adrelid = a.attrelid
   and d.adnum = a.attnum
 order by e.column_name;


-- ============================================================
-- 8) show_demand 三个 helper 的存在、完整定义、属性与执行权限
-- ============================================================
with expected(signature) as (
  values
    ('public._show_demand_admin_ok(text)'),
    ('public._show_demand_gate(text)'),
    ('public._show_out_gate(text)')
),
target as (
  select e.signature as expected_signature,
         to_regprocedure(e.signature)::oid as oid
  from expected e
),
helper as (
  select t.expected_signature,
         t.oid,
         case when t.oid is null then null else p.oid::regprocedure::text end as signature,
         case when t.oid is null then null else pg_get_function_identity_arguments(p.oid) end as identity_args,
         case when t.oid is null then null else pg_get_function_arguments(p.oid) end as full_args,
         case when t.oid is null then null else pg_get_function_result(p.oid) end as result_type,
         case when t.oid is null then null else l.lanname end as language_name,
         case when t.oid is null then null else p.prosecdef end as security_definer,
         case when t.oid is null then null else p.proconfig end as proconfig_array,
         case when t.oid is null then null else
           (select cfg
              from unnest(coalesce(p.proconfig, '{}'::text[])) as cfg
             where cfg like 'search_path=%'
             limit 1)
         end as search_path_setting,
         case when t.oid is null then null else pg_get_userbyid(p.proowner) end as owner_name,
         case when t.oid is null then null else p.provolatile end as provolatile,
         case when t.oid is null then null else p.proisstrict end as proisstrict,
         case when t.oid is null then null else p.proparallel end as proparallel,
         case when t.oid is null then null else p.proleakproof end as proleakproof,
         case when t.oid is null then null else p.procost end as procost,
         case when t.oid is null then null else p.prorows end as prorows,
         case when t.oid is null then null else p.proacl end as proacl,
         case when t.oid is null then null else p.proacl is null end as proacl_is_null,
         case when t.oid is null then null else pg_get_functiondef(p.oid) end as full_definition
  from target t
  left join pg_proc p on p.oid = t.oid
  left join pg_language l on l.oid = p.prolang
),
perms as (
  select h.*,
         case
           when h.oid is null then null
           when h.proacl is null then true
           else exists (
             select 1
             from aclexplode(coalesce(h.proacl, '{}'::aclitem[])) as a
             where a.grantee = 0
               and a.privilege_type = 'EXECUTE'
           )
         end as public_execute,
         coalesce(
           (select bool_or(has_function_privilege(r.oid, h.oid, 'EXECUTE'))
              from pg_roles r
             where r.rolname = 'anon' and h.oid is not null),
           null
         ) as anon_execute,
         coalesce(
           (select bool_or(has_function_privilege(r.oid, h.oid, 'EXECUTE'))
              from pg_roles r
             where r.rolname = 'authenticated' and h.oid is not null),
           null
         ) as authenticated_execute,
         coalesce(
           (select bool_or(has_function_privilege(r.oid, h.oid, 'EXECUTE'))
              from pg_roles r
             where r.rolname = 'service_role' and h.oid is not null),
           null
         ) as service_role_execute
  from helper h
)
select h.expected_signature,
       (h.oid is not null) as helper_exists,
       h.signature,
       h.identity_args,
       h.full_args,
       h.result_type,
       h.language_name,
       h.security_definer,
       h.proconfig_array,
       h.search_path_setting,
       h.owner_name,
       h.provolatile,
       h.proisstrict as is_strict,
       h.proparallel,
       h.proleakproof as leakproof,
       h.procost as cost,
       h.prorows as rows_estimate,
       h.proacl::text as proacl_raw,
       h.proacl_is_null,
       h.public_execute,
       h.anon_execute,
       h.authenticated_execute,
       h.service_role_execute,
       case
         when h.oid is null then null
         else has_function_privilege(
           (select p.proowner from pg_proc p where p.oid = h.oid),
           h.oid,
           'EXECUTE'
         )
       end as owner_execute,
       h.full_definition,
       case
         when h.oid is null then 'ABNORMAL: show_demand helper missing; dependent public/admin RPCs fail'
         when h.security_definer is not true then 'ABNORMAL: helper is not SECURITY DEFINER'
         when h.search_path_setting is distinct from 'search_path=public, extensions'
           then 'ABNORMAL: helper search_path is not fixed to public, extensions'
         when h.public_execute or h.anon_execute or h.authenticated_execute
           then 'ABNORMAL: helper is executable by PUBLIC/anon/authenticated'
         else 'INFO: helper exists and properties recorded; manually review full_definition and service_role/owner'
       end as finding,
       '预期：三个 helper 均存在；SECURITY DEFINER=true；search_path=public, extensions；PUBLIC/anon/authenticated 无 EXECUTE；service_role/owner 记录实际值' as expected_result,
       'helper 是管理门禁的第二道防线：若 PUBLIC/anon/authenticated 可直接执行或属性异常，可能绕过/扩大调用面；认证语义及先鉴权后读写无法仅凭本查询验证，需人工检查完整定义。' as security_impact
  from perms h
 order by h.expected_signature;


-- ============================================================
-- 8b) show_demand 三个 helper 的预期 text 签名与全部重载识别
-- ============================================================
with expected(signature) as (
  values
    ('public._show_demand_admin_ok(text)'),
    ('public._show_demand_gate(text)'),
    ('public._show_out_gate(text)')
),
resolved as (
  select e.signature,
         to_regprocedure(e.signature)::oid as oid
  from expected e
),
actual as (
  select p.oid,
         p.proname,
         n.nspname,
         p.oid::regprocedure::text as actual_signature,
         pg_get_function_identity_arguments(p.oid) as identity_args,
         pg_get_function_arguments(p.oid) as full_args,
         pg_get_function_result(p.oid) as result_type,
         l.lanname as language_name,
         p.prosecdef,
         p.proconfig,
         (select cfg
            from unnest(coalesce(p.proconfig, '{}'::text[])) as cfg
           where cfg like 'search_path=%'
           limit 1) as search_path_setting,
         pg_get_userbyid(p.proowner) as owner_name,
         p.provolatile,
         p.proisstrict,
         p.proparallel,
         p.proleakproof,
         p.procost,
         p.prorows,
         p.proacl,
         p.proacl is null as proacl_is_null,
         pg_get_functiondef(p.oid) as full_definition
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  join pg_language l on l.oid = p.prolang
  where n.nspname = 'public'
    and p.prokind = 'f'
    and p.proname in ('_show_demand_admin_ok', '_show_demand_gate', '_show_out_gate')
),
candidate as (
  select r.signature as expected_signature,
         r.oid
  from resolved r
  union all
  select null::text as expected_signature,
         a.oid
  from actual a
  where a.oid not in (
    select r.oid
    from resolved r
    where r.oid is not null
  )
)
select c.expected_signature,
       a.oid::regprocedure::text as actual_signature,
       (a.oid is not null) as actual_object_exists,
       a.identity_args,
       a.full_args,
       a.result_type,
       a.language_name,
       a.prosecdef as security_definer,
       a.proconfig as proconfig_array,
       a.search_path_setting,
       a.owner_name,
       a.provolatile,
       case a.provolatile
         when 'i' then 'IMMUTABLE'
         when 's' then 'STABLE'
         when 'v' then 'VOLATILE'
         else a.provolatile::text
       end as volatility,
       a.proisstrict as is_strict,
       a.proparallel,
       case a.proparallel
         when 's' then 'PARALLEL SAFE'
         when 'r' then 'PARALLEL RESTRICTED'
         when 'u' then 'PARALLEL UNSAFE'
         else a.proparallel::text
       end as parallel_safety,
       a.proleakproof as leakproof,
       a.procost as cost,
       a.prorows as rows_estimate,
       a.proacl::text as proacl_raw,
       a.proacl_is_null,
       a.full_definition,
       case
         when c.expected_signature is not null and a.oid is null
           then 'ABNORMAL: expected text helper signature missing'
         when c.expected_signature is not null
          and a.oid = to_regprocedure(c.expected_signature)::oid
           then 'OK: expected text helper signature'
         when c.expected_signature is null and a.oid is not null
           then 'ABNORMAL: extra overload signature with unexpected parameter types'
         when c.expected_signature is not null and a.oid is not null
           then 'ABNORMAL: actual signature does not match expected text signature OID'
         else 'INFO: no helper function row'
       end as finding,
       '预期仅存在 text 签名的三个 public helper；通过 to_regprocedure()::oid 与实际函数 OID 精确比较，任何额外参数类型重载均标记 ABNORMAL' as expected_result,
       '额外重载可能成为旁路入口或改变认证行为；完整定义需人工核对，无法仅凭本查询验证认证语义。' as security_impact
  from candidate c
  left join actual a on a.oid = c.oid
 order by c.expected_signature nulls last, a.oid::regprocedure::text nulls last;


-- ============================================================
-- 9) show_demand 相关管理 RPC 的存在、完整定义、属性、认证守卫与权限
-- ============================================================
with expected_rpc(fn_name) as (
  values
    ('admin_list_show_demands'),
    ('admin_review_show_demand'),
    ('admin_delete_show_demand'),
    ('admin_ban_show_demand_device'),
    ('admin_unban_show_demand_device'),
    ('admin_set_show_demand_trial'),
    ('admin_list_out_items'),
    ('admin_review_out_item'),
    ('admin_delete_out_item'),
    ('admin_list_wall_entries'),
    ('admin_review_wall_entry'),
    ('admin_list_wall_appeals'),
    ('admin_resolve_wall_appeal')
),
actual as (
  select p.oid,
         p.proowner,
         p.proname,
         n.nspname,
         p.oid::regprocedure::text as actual_signature,
         pg_get_function_identity_arguments(p.oid) as identity_args,
         pg_get_function_arguments(p.oid) as full_args,
         pg_get_function_result(p.oid) as result_type,
         l.lanname as language_name,
         p.prosecdef,
         p.proconfig,
         (select cfg
            from unnest(coalesce(p.proconfig, '{}'::text[])) as cfg
           where cfg like 'search_path=%'
           limit 1) as search_path_setting,
         pg_get_userbyid(p.proowner) as owner_name,
         p.provolatile,
         p.proisstrict,
         p.proparallel,
         p.proleakproof,
         p.procost,
         p.prorows,
         p.proacl,
         p.proacl is null as proacl_is_null,
         pg_get_functiondef(p.oid) as full_definition
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  join pg_language l on l.oid = p.prolang
  where n.nspname = 'public'
    and p.prokind = 'f'
    and p.proname in (select fn_name from expected_rpc)
),
rpc_rows as (
  select e.fn_name as expected_function_name,
         a.*
  from expected_rpc e
  left join actual a on a.proname = e.fn_name
),
perms as (
  select r.*,
         case
           when r.oid is null then null
           when r.proacl is null then true
           else exists (
             select 1
             from aclexplode(coalesce(r.proacl, '{}'::aclitem[])) as a
             where a.grantee = 0
               and a.privilege_type = 'EXECUTE'
           )
         end as public_execute,
         coalesce(
           (select bool_or(has_function_privilege(role_row.oid, r.oid, 'EXECUTE'))
              from pg_roles role_row
             where role_row.rolname = 'anon' and r.oid is not null),
           null
         ) as anon_execute,
         coalesce(
           (select bool_or(has_function_privilege(role_row.oid, r.oid, 'EXECUTE'))
              from pg_roles role_row
             where role_row.rolname = 'authenticated' and r.oid is not null),
           null
         ) as authenticated_execute,
         coalesce(
           (select bool_or(has_function_privilege(role_row.oid, r.oid, 'EXECUTE'))
              from pg_roles role_row
             where role_row.rolname = 'service_role' and r.oid is not null),
           null
         ) as service_role_execute,
         case
           when r.oid is null then null
           else has_function_privilege(r.proowner, r.oid, 'EXECUTE')
         end as owner_execute,
         (select count(*) from pg_roles role_row where role_row.rolname = 'anon') > 0 as anon_role_exists,
         (select count(*) from pg_roles role_row where role_row.rolname = 'authenticated') > 0 as authenticated_role_exists,
         (select count(*) from pg_roles role_row where role_row.rolname = 'service_role') > 0 as service_role_exists,
         case
           when r.oid is null then 'N/A: function missing; ACL not applicable'
           when r.proacl is null then 'proacl NULL → PostgreSQL 默认函数 ACL 生效：PUBLIC 默认 EXECUTE；anon/authenticated/service_role 的有效权限由 has_function_privilege 计算（含角色继承与 PUBLIC）；owner 默认拥有权限'
           else 'proacl 非 NULL：按实际 ACL 解释；anon/authenticated/service_role 的有效权限由 has_function_privilege 计算（含角色继承与 PUBLIC）；owner 权限以 has_function_privilege 结果为准'
         end as null_acl_semantics_note,
         case
           when r.oid is null then 'N/A: function missing'
           when r.proacl is null then 'INFO: proacl NULL → 默认 PUBLIC EXECUTE；核对五类有效权限与仓库最新授权定义'
           else 'INFO: 已记录实际 ACL 与有效权限；逐项对照仓库最新授权定义；不得预设 service_role 或 owner 无权限'
         end as permission_finding
  from rpc_rows r
)
select r.expected_function_name,
       r.actual_signature,
       (r.oid is not null) as rpc_exists,
       r.identity_args,
       r.full_args,
       r.result_type,
       r.language_name,
       r.prosecdef as security_definer,
       r.proconfig as proconfig_array,
       r.search_path_setting,
       r.owner_name,
       r.provolatile,
       r.proisstrict as is_strict,
       r.proparallel,
       r.proleakproof as leakproof,
       r.procost as cost,
       r.prorows as rows_estimate,
       r.proacl::text as proacl_raw,
       r.proacl_is_null,
       r.null_acl_semantics_note,
       r.public_execute,
       r.anon_execute,
       r.authenticated_execute,
       r.service_role_execute,
       r.owner_execute,
       r.anon_role_exists,
       r.authenticated_role_exists,
       r.service_role_exists,
       r.permission_finding,
       case when r.oid is null then null
         else strpos(coalesce(r.full_definition, ''), 'perform public._show_demand_admin_ok(p_admin_key);') > 0
       end as calls_show_demand_admin_ok_helper,
       case when r.oid is null then null
         else strpos(coalesce(r.full_definition, ''), 'public._feedback_admin_ok(') > 0
       end as directly_calls_feedback_admin_ok,
       case when r.oid is null then null
         else strpos(coalesce(r.full_definition, ''), 'perform public._show_demand_gate(p_admin_key);') > 0
           or strpos(coalesce(r.full_definition, ''), 'perform public._show_out_gate(p_admin_key);') > 0
       end as references_public_trial_gate,
       r.full_definition,
       case
         when r.oid is null then 'ABNORMAL: show_demand admin RPC missing'
         when strpos(coalesce(r.full_definition, ''), 'perform public._show_demand_admin_ok(p_admin_key);') = 0
           then 'ABNORMAL: expected _show_demand_admin_ok helper reference absent; inspect full_definition'
         when strpos(coalesce(r.full_definition, ''), 'perform public._show_demand_gate(p_admin_key);') > 0
           or strpos(coalesce(r.full_definition, ''), 'perform public._show_out_gate(p_admin_key);') > 0
           then 'ABNORMAL: admin RPC references public trial gate; inspect full_definition'
         else 'INFO: expected helper reference marker found; manually verify guard is before data access and semantics are strict'
       end as finding,
       '预期：13 个 show_demand 管理 RPC 均存在，先调用严格管理员 helper，且不依赖 trial_open 公开门禁；记录实际签名权限状态并与仓库最新授权定义比对' as expected_result,
       '管理 RPC 若缺失严格门禁或错误依赖 trial_open，会开放管理操作；标记仅基于完整定义文本检索，无法仅凭本查询验证认证语义及调用顺序，必须人工审查 full_definition。' as security_impact,
       '不得预设 service_role 或 owner 无权限；请将本行实际 EXECUTE 状态与仓库最新授权定义（sql/20261230_show_demand.sql 中的授权/回收语句）比对；无法仅凭本查询验证仓库授权定义一致性。' as repo_grant_comparison_note
  from perms r
 order by r.expected_function_name, r.actual_signature;


-- ============================================================
-- 9b) 13 个 show_demand 管理 RPC 的 proacl / aclexplode 明细
-- ============================================================
with target_rpc(fn_name) as (
  values
    ('admin_list_show_demands'),
    ('admin_review_show_demand'),
    ('admin_delete_show_demand'),
    ('admin_ban_show_demand_device'),
    ('admin_unban_show_demand_device'),
    ('admin_set_show_demand_trial'),
    ('admin_list_out_items'),
    ('admin_review_out_item'),
    ('admin_delete_out_item'),
    ('admin_list_wall_entries'),
    ('admin_review_wall_entry'),
    ('admin_list_wall_appeals'),
    ('admin_resolve_wall_appeal')
),
actual as (
  select p.oid,
         p.proname,
         p.oid::regprocedure::text as signature,
         p.proacl,
         p.proowner
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.prokind = 'f'
    and p.proname in (select fn_name from target_rpc)
),
explicit_acl as (
  select a.signature,
         '显式 proacl 条目'::text as acl_source,
         case
           when ac.grantee = 0 then 'PUBLIC'::text
           else pg_get_userbyid(ac.grantee)::text
         end as grantee_name,
         pg_get_userbyid(ac.grantor)::text as grantor_name,
         ac.privilege_type::text as privilege_type,
         ac.is_grantable::boolean as is_grantable
  from actual a
  cross join lateral aclexplode(coalesce(a.proacl, '{}'::aclitem[])) as ac
  where a.proacl is not null
),
implicit_acl as (
  select a.signature,
         'proacl NULL 隐含默认：PUBLIC EXECUTE（非 aclexplode 实际条目）'::text as acl_source,
         'PUBLIC'::text as grantee_name,
         pg_get_userbyid(a.proowner)::text as grantor_name,
         'EXECUTE'::text as privilege_type,
         false::boolean as is_grantable
  from actual a
  where a.proacl is null
  union all
  select a.signature,
         'proacl NULL 隐含所有者权限：EXECUTE（owner；非 aclexplode 实际条目）'::text as acl_source,
         pg_get_userbyid(a.proowner)::text as grantee_name,
         pg_get_userbyid(a.proowner)::text as grantor_name,
         'EXECUTE（owner）'::text as privilege_type,
         null::boolean as is_grantable
  from actual a
  where a.proacl is null
)
select signature,
       acl_source,
       grantee_name,
       grantor_name,
       privilege_type,
       is_grantable,
       '逐条核对 13 个管理 RPC 每个实际签名的 aclexplode 明细；proacl IS NULL 时保留默认 PUBLIC EXECUTE，并单独展示隐含 owner EXECUTE（不是 proacl 实际 ACL 条目）' as expected_result,
       case
         when acl_source like 'proacl NULL 隐含所有者权限%' then 'INFO: 隐含所有者权限，不是 aclexplode 展开的真实 ACL 条目；is_grantable 为 NULL'
         when acl_source like 'proacl NULL%' then 'INFO: proacl NULL 默认 PUBLIC EXECUTE；不是 aclexplode 展开的真实 ACL 条目'
         else 'INFO: 记录 aclexplode 显式 ACL 条目；与仓库授权定义核对'
       end as finding,
       case
         when acl_source like 'proacl NULL 隐含所有者权限%'
           then '说明：is_grantable 输出 NULL，因为该行表示 PostgreSQL 隐含所有者 EXECUTE 权限，不是 proacl 中的 ACL 条目，不能用 false 表示所有者无授予权限能力。'
         when acl_source like 'proacl NULL%'
           then '说明：is_grantable 输出 false，因为该行表示 proacl IS NULL 时的默认 PUBLIC EXECUTE（非实际 proacl ACL 条目）。'
         else '说明：is_grantable 来自 aclexplode(proacl) 的实际 ACL 条目。'
       end as is_grantable_note,
       '实际权限以 has_function_privilege 有效权限与仓库最新授权定义比对为准；service_role/owner 不预设；无法仅凭本查询验证仓库授权一致性。' as security_impact
  from (
    select * from explicit_acl
    union all
    select * from implicit_acl
  ) acl_rows
 order by signature, acl_source, grantee_name, privilege_type;
