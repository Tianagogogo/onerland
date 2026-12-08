-- ============================================================
-- ONERLAND RLS / 匿名写入 实库核对（2026-12-26 额度恢复后只读执行）
-- 目的：静态代码无法证明线上策略，逐条核对“哪些表允许 anon 写、是否有 owner 约束”。
-- 全部为 SELECT，不修改数据；把结果贴回审计记录。
-- ============================================================

-- 1) 所有 public 表：是否启用 RLS、是否有 FORCE RLS
select n.nspname as schema_name,
       c.relname as table_name,
       c.relrowsecurity as rls_enabled,
       c.relforcerowsecurity as rls_forced
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
 where n.nspname = 'public' and c.relkind = 'r'
 order by c.relname;

-- 2) 每张表的策略：命令、角色、using/check 表达式（重点看 anon/authenticated 的 INSERT/UPDATE/DELETE）
select c.relname as table_name,
       p.polname as policy_name,
       case p.polcmd
         when 'r' then 'SELECT' when 'a' then 'INSERT' when 'w' then 'UPDATE'
         when 'd' then 'DELETE' when '*' then 'ALL' end as cmd,
       (select string_agg(r.rolname, ', ')
          from unnest(p.polroles) as oid
          join pg_roles r on r.oid = oid) as roles,
       pg_get_expr(p.polqual, p.polrelid) as using_expr,
       pg_get_expr(p.polwithcheck, p.polrelid) as with_check_expr
  from pg_policy p
  join pg_class c on c.oid = p.polrelid
  join pg_namespace n on n.oid = c.relnamespace
 where n.nspname = 'public'
 order by c.relname, p.polname;

-- 3) 直接授权给 anon/authenticated 的表权限（INSERT/UPDATE/DELETE/SELECT）
select c.relname as table_name,
       grantee,
       string_agg(privilege_type, ', ' order by privilege_type) as privileges
  from information_schema.role_table_grants
 where table_schema = 'public'
   and grantee in ('anon', 'authenticated')
 group by c.relname, grantee
 order by c.relname, grantee;

-- 4) 重点表是否存在（ticket_proofs / content_version / feedback / 投稿 / 搭子请求）
select table_name
  from information_schema.tables
 where table_schema = 'public'
   and table_name in (
     'ticket_proofs','site_feedback','oner_media_submissions',
     'oner_endorsement_submissions','oner_site_meta','content_version',
     'concert_buddies','buddy_requests','user_footprints','user_ticket_wallets'
   )
 order by table_name;

-- 5) 这些表上的触发器（确认限流/审计触发器是否已建）
select c.relname as table_name, t.tgname as trigger_name,
       pg_get_triggerdef(t.oid) as definition
  from pg_trigger t
  join pg_class c on c.oid = t.tgrelid
  join pg_namespace n on n.oid = c.relnamespace
 where n.nspname = 'public' and not t.tgisinternal
 order by c.relname, t.tgname;

-- 6) 对外 RPC：列出 public 下可被 anon 执行的函数（重点 admin_* / 投稿 / 反馈）
select p.proname as function_name,
       pg_get_function_identity_arguments(p.oid) as args,
       (select string_agg(r.rolname, ', ')
          from unnest(p.proacl) a
          join pg_roles r on r.oid = a.grantee) as granted_to
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public'
   and (p.proname like 'admin_%' or p.proname like '%submit%' or p.proname like '%feedback%'
        or p.proname like '%buddy%' or p.proname like '%ticket%')
 order by p.proname;

-- 7) Storage bucket 与策略（确认票根/截图桶是否公开可读、是否允许匿名上传）
select id, name, public, file_size_limit, allowed_mime_types
  from storage.buckets
 order by id;

select b.name as bucket, p.polname,
       case p.polcmd when 'r' then 'SELECT' when 'a' then 'INSERT'
         when 'w' then 'UPDATE' when 'd' then 'DELETE' when '*' then 'ALL' end as cmd,
       pg_get_expr(p.polqual, p.polrelid) as using_expr,
       pg_get_expr(p.polwithcheck, p.polrelid) as with_check_expr
  from storage.policies p
  join storage.buckets b on b.id = p.bucket_id
 order by b.name, p.polname;
