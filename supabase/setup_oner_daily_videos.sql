-- ONERLAND · 「🎬 物料 / 📺 ONER 小日常」轻量视频合集
-- 可重复执行：全部使用 IF NOT EXISTS / CREATE OR REPLACE，不删除、不改动既有数据。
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

-- 管理员写入（幂等）：参数 p_rows 为 JSON 数组，每项字段与前端 payload 一一对应：
-- category / title / bvid / page_num / start_sec / episode_date / episode_note / sort_order
-- 按 BV 号全局定位：同一视频不论旧分类、分P或起始秒，统一合并到最新记录并移动到本次分类。
create or replace function public.admin_upsert_oner_daily(p_rows jsonb)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_changed integer := 0;
  v_existing_id bigint;
  r jsonb;
  v_bvid text;
  v_page_num integer;
  v_start_sec integer;
begin
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    return 0;
  end if;

  for r in select * from jsonb_array_elements(p_rows) loop
    -- BV 号大小写敏感：保留原始大小写，仅比较时统一 upper()
    v_bvid := (regexp_match(coalesce(r->>'bvid', ''), 'BV[0-9A-Za-z]{10}', 'i'))[1];
    if v_bvid is null then
      continue;
    end if;
    v_page_num := coalesce(nullif(r->>'page_num', '')::integer, 1);
    v_start_sec := coalesce(nullif(r->>'start_sec', '')::integer, 0);

    select d.id into v_existing_id
      from public.oner_daily_videos d
     where upper(coalesce(
             (regexp_match(btrim(coalesce(d.bvid, '')), 'BV[0-9A-Za-z]{10}', 'i'))[1],
             btrim(coalesce(d.bvid, ''))
           )) = upper(v_bvid)
     order by d.created_at desc nulls last, d.id desc
     limit 1;

    if found then
      delete from public.oner_daily_videos d
       where d.id <> v_existing_id
         and upper(coalesce(
               (regexp_match(btrim(coalesce(d.bvid, '')), 'BV[0-9A-Za-z]{10}', 'i'))[1],
               btrim(coalesce(d.bvid, ''))
             )) = upper(v_bvid);

      update public.oner_daily_videos d
         set category = coalesce(nullif(r->>'category', ''), 'ONER小日常'),
             title = coalesce(nullif(r->>'title', ''), d.title, '未命名小日常'),
             bvid = v_bvid,
             page_num = v_page_num,
             start_sec = v_start_sec,
             episode_date = coalesce(nullif(r->>'episode_date', '')::date, d.episode_date),
             episode_note = coalesce(nullif(r->>'episode_note', ''), d.episode_note),
             sort_order = coalesce(nullif(r->>'sort_order', '')::integer, d.sort_order, 0),
             created_at = now()
       where d.id = v_existing_id;
    else
      insert into public.oner_daily_videos
        (category, title, bvid, page_num, start_sec, episode_date, episode_note, sort_order)
      values (
        coalesce(nullif(r->>'category', ''), 'ONER小日常'),
        coalesce(nullif(r->>'title', ''), '未命名小日常'),
        v_bvid,
        v_page_num,
        v_start_sec,
        nullif(r->>'episode_date', '')::date,
        nullif(r->>'episode_note', ''),
        coalesce(nullif(r->>'sort_order', '')::integer, 0)
      );
    end if;

    v_changed := v_changed + 1;
  end loop;

  return v_changed;
end;
$$;

-- 管理员批量修改分类：支持 p_category 参数；旧 admin_upsert_oner_daily 保持兼容。
create or replace function public.admin_update_oner_daily_category(p_ids bigint[], p_category text)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer := 0;
  v_category text;
begin
  if p_ids is null or cardinality(p_ids) = 0 then
    return 0;
  end if;
  v_category := coalesce(nullif(trim(p_category), ''), 'ONER小日常');
  update public.oner_daily_videos
     set category = v_category
   where id = any(p_ids);
  get diagnostics v_count = row_count;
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
revoke all on function public.admin_update_oner_daily_category(bigint[], text) from public;
revoke all on function public.admin_delete_oner_daily(bigint[]) from public;
revoke all on function public.admin_dedupe_oner_daily() from public;
grant execute on function public.admin_upsert_oner_daily(jsonb) to service_role;
grant execute on function public.admin_update_oner_daily_category(bigint[], text) to service_role;
grant execute on function public.admin_delete_oner_daily(bigint[]) to service_role;
grant execute on function public.admin_dedupe_oner_daily() to service_role;
