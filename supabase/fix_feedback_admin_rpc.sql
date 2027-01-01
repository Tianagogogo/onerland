-- ONERLAND · 反馈箱管理员 RPC 幂等修复
-- 适用：site_feedback 表字段缺失 / 管理员口令 RPC 报错 / 反馈处理后首页鸣谢不刷新。
-- 可重复执行；不会删除历史反馈。

create extension if not exists pgcrypto with schema extensions;

-- ---------- 1) 反馈表字段安全补齐 ----------
create table if not exists public.site_feedback (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  category text default 'bug',
  content text not null default '',
  nickname text,
  submitter_nickname text,
  page_url text,
  status text not null default 'new',
  admin_reply text,
  is_public boolean not null default true,
  client_token text
);

alter table public.site_feedback add column if not exists created_at timestamptz not null default now();
alter table public.site_feedback add column if not exists category text default 'bug';
alter table public.site_feedback add column if not exists content text;
alter table public.site_feedback add column if not exists nickname text;
alter table public.site_feedback add column if not exists submitter_nickname text;
alter table public.site_feedback add column if not exists page_url text;
alter table public.site_feedback add column if not exists status text default 'new';
alter table public.site_feedback add column if not exists admin_reply text;
alter table public.site_feedback add column if not exists is_public boolean default true;
alter table public.site_feedback add column if not exists is_public_credit boolean;
alter table public.site_feedback add column if not exists client_token text;

update public.site_feedback
   set status = 'new'
 where status is null or btrim(status) = '';

update public.site_feedback
   set is_public = true
 where is_public is null;

update public.site_feedback
   set is_public_credit = coalesce(is_public, true)
 where is_public_credit is null;

create index if not exists site_feedback_created_at_idx on public.site_feedback (created_at desc);
create index if not exists site_feedback_status_idx on public.site_feedback (status);
create index if not exists site_feedback_client_token_idx on public.site_feedback (client_token);

-- 兼容历史状态：read / approved 均视为已处理；resolved 为新前端标准状态。
-- 不强行改写历史状态，避免影响旧数据审计。

-- ---------- 2) 全站管理员口令校验（内部函数，不对外授权） ----------
create or replace function public._feedback_admin_ok(p_admin_key text)
returns boolean
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_expected text := '';
begin
  select coalesce(key_sha256, '') into v_expected
    from public.security_admin_config
   where id = 1;

  v_expected := lower(btrim(coalesce(v_expected, '')));

  if v_expected = '' then
    raise exception 'Admin key hash not configured; run the security_admin_config update in fan_chants.sql'
      using errcode = '28000';
  end if;

  if encode(digest(coalesce(btrim(p_admin_key), ''), 'sha256'), 'hex') <> v_expected then
    raise exception 'Unauthorized: invalid admin password' using errcode = '28000';
  end if;

  return true;
end;
$$;

revoke all on function public._feedback_admin_ok(text) from public, anon, authenticated;

-- ---------- 3) 管理员读取反馈箱 ----------
drop function if exists public.admin_get_feedbacks(text);

create or replace function public.admin_get_feedbacks(p_admin_key text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_items jsonb := '[]'::jsonb;
begin
  if public._feedback_admin_ok(p_admin_key) is not true then
    raise exception 'Unauthorized: invalid admin password' using errcode = '28000';
  end if;

  select coalesce(jsonb_agg(to_jsonb(f) order by f.created_at desc nulls last), '[]'::jsonb)
    into v_items
    from (
      select
        id,
        created_at,
        coalesce(nullif(btrim(category), ''), 'bug') as category,
        coalesce(content, '') as content,
        coalesce(nullif(btrim(submitter_nickname), ''), nullif(btrim(nickname), ''), '匿名访客') as nickname,
        submitter_nickname,
        page_url,
        coalesce(nullif(btrim(status), ''), 'new') as status,
        admin_reply,
        coalesce(is_public, is_public_credit, true) as is_public
      from public.site_feedback
      order by created_at desc nulls last
      limit 500
    ) f;

  return v_items;
end;
$$;

revoke all on function public.admin_get_feedbacks(text) from public, anon, authenticated;
grant execute on function public.admin_get_feedbacks(text) to anon, authenticated;

-- ---------- 4) 管理员自定义回复（最多 500 字） / 退回未处理 ----------
drop function if exists public.admin_reply_feedback(text, text, text);
drop function if exists public.admin_reply_feedback(uuid, text, text);

create or replace function public.admin_reply_feedback(
  p_id text,
  p_admin_key text,
  p_reply text
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_reply text := btrim(coalesce(p_reply, ''));
  v_id text;
  v_status text;
begin
  if public._feedback_admin_ok(p_admin_key) is not true then
    raise exception 'Unauthorized: invalid admin password' using errcode = '28000';
  end if;

  if btrim(coalesce(p_id, '')) = '' then
    raise exception 'missing feedback id' using errcode = '22023';
  end if;

  if char_length(v_reply) > 500 then
    raise exception 'feedback reply too long (max 500)' using errcode = '22023';
  end if;

  update public.site_feedback
     set admin_reply = nullif(v_reply, ''),
         status = case when v_reply = '' then 'new' else 'resolved' end,
         is_public = coalesce(is_public, is_public_credit, true),
         is_public_credit = coalesce(is_public, is_public_credit, true)
   where id::text = btrim(p_id)
   returning id::text, status into v_id, v_status;

  if v_id is null then
    raise exception 'feedback not found' using errcode = 'P0002';
  end if;

  return jsonb_build_object('ok', true, 'id', v_id, 'status', v_status);
end;
$$;

revoke all on function public.admin_reply_feedback(text, text, text) from public, anon, authenticated;
grant execute on function public.admin_reply_feedback(text, text, text) to anon, authenticated;

-- ---------- 5) 管理员标记已处理 ----------
drop function if exists public.admin_mark_feedback_read(text, text);
drop function if exists public.admin_mark_feedback_read(uuid, text);

create or replace function public.admin_mark_feedback_read(p_id text, p_admin_key text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_id text;
begin
  if public._feedback_admin_ok(p_admin_key) is not true then
    raise exception 'Unauthorized: invalid admin password' using errcode = '28000';
  end if;

  if btrim(coalesce(p_id, '')) = '' then
    raise exception 'missing feedback id' using errcode = '22023';
  end if;

  update public.site_feedback
     set status = 'resolved',
         is_public = coalesce(is_public, is_public_credit, true),
         is_public_credit = coalesce(is_public, is_public_credit, true)
   where id::text = btrim(p_id)
   returning id::text into v_id;

  if v_id is null then
    raise exception 'feedback not found' using errcode = 'P0002';
  end if;

  return jsonb_build_object('ok', true, 'id', v_id, 'status', 'resolved');
end;
$$;

revoke all on function public.admin_mark_feedback_read(text, text) from public, anon, authenticated;
grant execute on function public.admin_mark_feedback_read(text, text) to anon, authenticated;

-- ---------- 6) 管理员删除反馈 ----------
drop function if exists public.admin_delete_feedback(text, text);
drop function if exists public.admin_delete_feedback(uuid, text);

create or replace function public.admin_delete_feedback(p_id text, p_admin_key text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_id text;
begin
  if public._feedback_admin_ok(p_admin_key) is not true then
    raise exception 'Unauthorized: invalid admin password' using errcode = '28000';
  end if;

  if btrim(coalesce(p_id, '')) = '' then
    raise exception 'missing feedback id' using errcode = '22023';
  end if;

  delete from public.site_feedback
   where id::text = btrim(p_id)
   returning id::text into v_id;

  if v_id is null then
    raise exception 'feedback not found' using errcode = 'P0002';
  end if;

  return jsonb_build_object('ok', true, 'id', v_id);
end;
$$;

revoke all on function public.admin_delete_feedback(text, text) from public, anon, authenticated;
grant execute on function public.admin_delete_feedback(text, text) to anon, authenticated;

-- ---------- 7) 管理员移出 / 恢复公开鸣谢 ----------
drop function if exists public.admin_toggle_feedback_public(text, text, boolean);
drop function if exists public.admin_toggle_feedback_public(uuid, text, boolean);

create or replace function public.admin_toggle_feedback_public(
  p_id text,
  p_admin_key text,
  p_is_public boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_id text;
begin
  if public._feedback_admin_ok(p_admin_key) is not true then
    raise exception 'Unauthorized: invalid admin password' using errcode = '28000';
  end if;

  if btrim(coalesce(p_id, '')) = '' then
    raise exception 'missing feedback id' using errcode = '22023';
  end if;

  update public.site_feedback
     set is_public = coalesce(p_is_public, true),
         is_public_credit = coalesce(p_is_public, true)
   where id::text = btrim(p_id)
   returning id::text into v_id;

  if v_id is null then
    raise exception 'feedback not found' using errcode = 'P0002';
  end if;

  return jsonb_build_object('ok', true, 'id', v_id, 'is_public', coalesce(p_is_public, true));
end;
$$;

revoke all on function public.admin_toggle_feedback_public(text, text, boolean) from public, anon, authenticated;
grant execute on function public.admin_toggle_feedback_public(text, text, boolean) to anon, authenticated;

-- ---------- 8) 首页公开鸣谢名单 ----------
drop function if exists public.get_public_thanks_list();

create or replace function public.get_public_thanks_list()
returns jsonb
language sql
security definer
set search_path = public, extensions
as $$
  with visible as (
    select
      coalesce(nullif(btrim(submitter_nickname), ''), nullif(btrim(nickname), ''), '') as nickname,
      coalesce(nullif(btrim(category), ''), 'feedback') as category,
      created_at,
      admin_reply
    from public.site_feedback
    where coalesce(is_public, is_public_credit, true) = true
      and lower(coalesce(status, 'new')) in ('read', 'approved', 'resolved', 'done')
  ),
  named as (
    select * from visible
    where nickname not in ('', '匿名', '匿名访客', '匿名万能人', '匿名同好')
  )
  select jsonb_build_object(
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'nickname', nickname,
        'category', category,
        'created_at', created_at,
        'admin_reply', admin_reply
      ) order by created_at desc nulls last)
      from (select * from named order by created_at desc nulls last limit 50) x
    ), '[]'::jsonb),
    'anon_count', (select count(*) from visible where nickname = '')
  );
$$;

revoke all on function public.get_public_thanks_list() from public;
grant execute on function public.get_public_thanks_list() to anon, authenticated;

-- ---------- 9) 本机反馈凭证查询处理进度 ----------
drop function if exists public.get_my_feedback_status(text[]);

create or replace function public.get_my_feedback_status(p_tokens text[])
returns jsonb
language sql
security definer
set search_path = public, extensions
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'status', coalesce(nullif(btrim(status), ''), 'new'),
    'admin_reply', admin_reply,
    'category', coalesce(nullif(btrim(category), ''), 'feedback'),
    'created_at', created_at
  ) order by created_at desc nulls last), '[]'::jsonb)
  from (
    select status, admin_reply, category, created_at
    from public.site_feedback
    where client_token is not null
      and client_token = any(coalesce(p_tokens, array[]::text[]))
    order by created_at desc nulls last
    limit 20
  ) f;
$$;

revoke all on function public.get_my_feedback_status(text[]) from public;
grant execute on function public.get_my_feedback_status(text[]) to anon, authenticated;

-- ---------- 10) 刷新 PostgREST 缓存 ----------
notify pgrst, 'reload schema';
