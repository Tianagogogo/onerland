-- 访问统计：区分「匿名 UV」与「登录 UV」
-- 登录用户的 visitor 以 a_ 开头（前端上报账号 SHA-256 哈希），匿名访客仍是 v_ 开头。
-- 只新增返回字段，不修改表结构；旧前端读取不到新字段时会自动回退显示总 UV。
-- 在 Supabase SQL Editor 执行一次即可。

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

grant execute on function public.oner_view_stats(int) to anon, authenticated;
