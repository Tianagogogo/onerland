-- ONERLAND · 站点访问统计（隐私最小化 · 幂等，可重复执行）
-- 在 Supabase SQL Editor 整段执行本文件即可。
-- 只存：栏目/事件名、来源域名、匿名访客随机 ID、时间。不存 IP、不存 UA、不存任何个人信息。

begin;

create table if not exists public.oner_site_views (
  id bigserial primary key,
  path text not null default 'home',
  event text not null default 'page_view',
  ref_host text,
  visitor text,
  created_at timestamptz not null default now()
);

create index if not exists oner_site_views_created_idx
  on public.oner_site_views (created_at desc);
create index if not exists oner_site_views_event_idx
  on public.oner_site_views (event);
create index if not exists oner_site_views_dedupe_idx
  on public.oner_site_views (visitor, path, event, created_at desc);

alter table public.oner_site_views enable row level security;
-- 表本身对前端完全不可读写，只允许通过下面的 RPC 写入 / 聚合读取
revoke all on public.oner_site_views from anon, authenticated;
revoke all on sequence public.oner_site_views_id_seq from anon, authenticated;

-- 写入：同一访客 30 分钟内的同一「栏目+事件」只记一次，避免刷新刷量
create or replace function public.oner_track_view(
  p_path text default 'home',
  p_event text default 'page_view',
  p_ref text default null,
  p_visitor text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_path text := left(coalesce(nullif(trim(p_path), ''), 'home'), 64);
  v_event text := left(coalesce(nullif(trim(p_event), ''), 'page_view'), 48);
  v_ref text := nullif(left(coalesce(nullif(trim(p_ref), ''), ''), 96), '');
  v_visitor text := nullif(left(coalesce(nullif(trim(p_visitor), ''), ''), 64), '');
  v_window interval := case when coalesce(p_event, '') = 'page_view'
                            then interval '30 minutes' else interval '10 seconds' end;
  v_exists int;
begin
  if v_visitor is not null then
    select 1 into v_exists
      from public.oner_site_views
     where visitor = v_visitor
       and path = v_path
       and event = v_event
       and created_at > now() - v_window
     limit 1;
    if v_exists is not null then
      return;
    end if;
  end if;

  insert into public.oner_site_views (path, event, ref_host, visitor)
  values (v_path, v_event, v_ref, v_visitor);
exception when others then
  -- 统计永不影响业务：写失败静默返回
  return;
end;
$$;

-- 读取：聚合数据（不返回任何单行明细，无法反推个人）
create or replace function public.oner_view_stats(p_days int default 7)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_days int := coalesce(p_days, 7);
  v_start timestamptz;
  v_result jsonb;
begin
  if v_days < 1 then v_days := 1; end if;
  if v_days > 90 then v_days := 90; end if;
  v_start := ((now() at time zone 'Asia/Shanghai')::date - (v_days - 1))::timestamp at time zone 'Asia/Shanghai';

  select jsonb_build_object(
    'days', v_days,
    'generated_at', now(),
    'total_pv', (select count(*) from public.oner_site_views),
    'total_uv', (select count(distinct visitor) from public.oner_site_views where visitor is not null),
    'total_login_uv', (select count(distinct visitor) from public.oner_site_views
                        where visitor is not null and left(visitor, 2) = 'a_'),
    'total_anon_uv', (select count(distinct visitor) from public.oner_site_views
                       where visitor is not null and left(visitor, 2) <> 'a_'),
    'today_pv', (select count(*) from public.oner_site_views
                  where (created_at at time zone 'Asia/Shanghai')::date = (now() at time zone 'Asia/Shanghai')::date),
    'today_uv', (select count(distinct visitor) from public.oner_site_views
                  where visitor is not null
                    and (created_at at time zone 'Asia/Shanghai')::date = (now() at time zone 'Asia/Shanghai')::date),
    'today_login_uv', (select count(distinct visitor) from public.oner_site_views
                        where visitor is not null and left(visitor, 2) = 'a_'
                          and (created_at at time zone 'Asia/Shanghai')::date = (now() at time zone 'Asia/Shanghai')::date),
    'today_anon_uv', (select count(distinct visitor) from public.oner_site_views
                       where visitor is not null and left(visitor, 2) <> 'a_'
                         and (created_at at time zone 'Asia/Shanghai')::date = (now() at time zone 'Asia/Shanghai')::date),
    'range_pv', (select count(*) from public.oner_site_views where created_at >= v_start),
    'range_uv', (select count(distinct visitor) from public.oner_site_views
                  where visitor is not null and created_at >= v_start),
    'range_login_uv', (select count(distinct visitor) from public.oner_site_views
                        where visitor is not null and left(visitor, 2) = 'a_' and created_at >= v_start),
    'range_anon_uv', (select count(distinct visitor) from public.oner_site_views
                       where visitor is not null and left(visitor, 2) <> 'a_' and created_at >= v_start),
    'daily', coalesce((
      select jsonb_agg(jsonb_build_object(
        'day', d, 'pv', pv, 'uv', uv, 'login_uv', login_uv, 'anon_uv', anon_uv
      ) order by d)
      from (
        select (g.day)::date as d,
               (select count(*) from public.oner_site_views v
                 where (v.created_at at time zone 'Asia/Shanghai')::date = g.day) as pv,
               (select count(distinct v.visitor) from public.oner_site_views v
                 where v.visitor is not null
                   and (v.created_at at time zone 'Asia/Shanghai')::date = g.day) as uv,
               (select count(distinct v.visitor) from public.oner_site_views v
                 where v.visitor is not null and left(v.visitor, 2) = 'a_'
                   and (v.created_at at time zone 'Asia/Shanghai')::date = g.day) as login_uv,
               (select count(distinct v.visitor) from public.oner_site_views v
                 where v.visitor is not null and left(v.visitor, 2) <> 'a_'
                   and (v.created_at at time zone 'Asia/Shanghai')::date = g.day) as anon_uv
        from generate_series((now() at time zone 'Asia/Shanghai')::date - (v_days - 1),
                             (now() at time zone 'Asia/Shanghai')::date,
                             interval '1 day') as g(day)
      ) t
    ), '[]'::jsonb),
    'top_pages', coalesce((
      select jsonb_agg(jsonb_build_object('key', path, 'pv', pv, 'uv', uv) order by pv desc)
      from (
        select path, count(*) as pv, count(distinct visitor) as uv
        from public.oner_site_views
        where created_at >= v_start and event = 'page_view'
        group by path
        order by pv desc
        limit 8
      ) t
    ), '[]'::jsonb),
    'top_events', coalesce((
      select jsonb_agg(jsonb_build_object('key', event, 'pv', pv) order by pv desc)
      from (
        select event, count(*) as pv
        from public.oner_site_views
        where created_at >= v_start and event <> 'page_view'
        group by event
        order by pv desc
        limit 8
      ) t
    ), '[]'::jsonb),
    'top_refs', coalesce((
      select jsonb_agg(jsonb_build_object('key', ref_host, 'pv', pv) order by pv desc)
      from (
        select coalesce(ref_host, '直接访问') as ref_host, count(*) as pv
        from public.oner_site_views
        where created_at >= v_start
        group by 1
        order by pv desc
        limit 6
      ) t
    ), '[]'::jsonb)
  ) into v_result;

  return v_result;
end;
$$;

grant execute on function public.oner_track_view(text, text, text, text) to anon, authenticated;
grant execute on function public.oner_view_stats(int) to anon, authenticated;

commit;
