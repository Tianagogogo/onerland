-- ONERLAND · 「📺 ONER 小日常」轻量视频合集
-- 可重复执行：全部使用 IF NOT EXISTS，不删除、不改动既有数据。
-- 设计原则：只存 B 站 bvid / 分P / 起始秒 / 日期与备注，严禁存储 Base64 图片，保持零 Egress 负担。

create table if not exists public.oner_daily_videos (
  id bigserial primary key,
  category text default 'ONER小日常',
  title text not null,
  bvid text not null,
  page_num integer default 1,
  start_sec integer default 0,
  episode_date date,
  episode_note text,
  sort_order integer default 0,
  created_at timestamptz default now()
);

alter table public.oner_daily_videos add column if not exists category text default 'ONER小日常';
alter table public.oner_daily_videos add column if not exists title text;
alter table public.oner_daily_videos add column if not exists bvid text;
alter table public.oner_daily_videos add column if not exists page_num integer default 1;
alter table public.oner_daily_videos add column if not exists start_sec integer default 0;
alter table public.oner_daily_videos add column if not exists episode_date date;
alter table public.oner_daily_videos add column if not exists episode_note text;
alter table public.oner_daily_videos add column if not exists sort_order integer default 0;
alter table public.oner_daily_videos add column if not exists created_at timestamptz default now();

create index if not exists oner_daily_videos_date_idx on public.oner_daily_videos (episode_date desc);
create index if not exists oner_daily_videos_key_idx on public.oner_daily_videos (bvid, page_num, start_sec);

alter table public.oner_daily_videos enable row level security;

drop policy if exists "oner_daily_public_read" on public.oner_daily_videos;
create policy "oner_daily_public_read" on public.oner_daily_videos
  for select using (true);

-- 管理员批量导入（幂等）：按 bvid + page_num + start_sec 合并，已存在则更新标题/日期/备注
create or replace function public.admin_upsert_oner_daily(p_rows jsonb)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer := 0;
  r jsonb;
begin
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    return 0;
  end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    insert into public.oner_daily_videos
      (category, title, bvid, page_num, start_sec, episode_date, episode_note, sort_order)
    select
      coalesce(nullif(r->>'category', ''), 'ONER小日常'),
      coalesce(nullif(r->>'title', ''), '未命名小日常'),
      nullif(r->>'bvid', ''),
      coalesce(nullif(r->>'page_num', '')::integer, 1),
      coalesce(nullif(r->>'start_sec', '')::integer, 0),
      nullif(r->>'episode_date', '')::date,
      nullif(r->>'episode_note', ''),
      coalesce(nullif(r->>'sort_order', '')::integer, 0)
    where nullif(r->>'bvid', '') is not null
      and not exists (
        select 1 from public.oner_daily_videos d
        where d.bvid = nullif(r->>'bvid', '')
          and coalesce(d.page_num, 1) = coalesce(nullif(r->>'page_num', '')::integer, 1)
          and coalesce(d.start_sec, 0) = coalesce(nullif(r->>'start_sec', '')::integer, 0)
      );
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

-- 管理员删除（按 id 数组）
create or replace function public.admin_delete_oner_daily(p_ids bigint[])
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer := 0;
begin
  delete from public.oner_daily_videos where id = any(p_ids);
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- 重复条目清理：同 bvid + page_num + start_sec 仅保留 id 最小的一条
create or replace function public.admin_dedupe_oner_daily()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer := 0;
begin
  with ranked as (
    select id, row_number() over (
      partition by bvid, coalesce(page_num, 1), coalesce(start_sec, 0)
      order by id asc
    ) as rn
    from public.oner_daily_videos
  )
  delete from public.oner_daily_videos t
  using ranked r
  where t.id = r.id and r.rn > 1;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- 仅允许 service_role 调用管理 RPC，匿名/登录用户只能 SELECT。
revoke all on function public.admin_upsert_oner_daily(jsonb) from public;
revoke all on function public.admin_delete_oner_daily(bigint[]) from public;
revoke all on function public.admin_dedupe_oner_daily() from public;
grant execute on function public.admin_upsert_oner_daily(jsonb) to service_role;
grant execute on function public.admin_delete_oner_daily(bigint[]) to service_role;
grant execute on function public.admin_dedupe_oner_daily() to service_role;
