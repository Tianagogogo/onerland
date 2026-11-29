-- ONERLAND · 物料重复记录清理（按 BV 号 / 归一化链接，仅保留最新新增记录）
-- 幂等：可重复执行。建议先在 Supabase SQL Editor 整段执行本文件。
-- 清理后同步升级 admin_upsert_oner_daily：同一 BV 自动合并旧分类记录并移动到最新位置。

begin;

with keyed as (
  select
    d.id,
    d.created_at,
    coalesce(
      nullif(upper((regexp_match(btrim(coalesce(d.bvid, '')), 'BV[0-9A-Za-z]{10}', 'i'))[1]), ''),
      nullif(lower(regexp_replace(split_part(btrim(coalesce(d.bvid, '')), '?', 1), '/+$', '')), '')
    ) as dedup_key
  from public.oner_daily_videos d
),
ranked as (
  select
    id,
    row_number() over (
      partition by dedup_key
      order by created_at desc nulls last, id desc
    ) as rn
  from keyed
  where dedup_key is not null and dedup_key <> ''
)
delete from public.oner_daily_videos t
using ranked r
where t.id = r.id
  and r.rn > 1;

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
    v_bvid := upper((regexp_match(coalesce(r->>'bvid', ''), 'BV[0-9A-Za-z]{10}', 'i'))[1]);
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
           )) = v_bvid
     order by d.created_at desc nulls last, d.id desc
     limit 1;

    if found then
      delete from public.oner_daily_videos d
       where d.id <> v_existing_id
         and upper(coalesce(
               (regexp_match(btrim(coalesce(d.bvid, '')), 'BV[0-9A-Za-z]{10}', 'i'))[1],
               btrim(coalesce(d.bvid, ''))
             )) = v_bvid;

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

revoke all on function public.admin_upsert_oner_daily(jsonb) from public;
grant execute on function public.admin_upsert_oner_daily(jsonb) to service_role;

select count(*)::bigint as remaining_media_count
from public.oner_daily_videos;

commit;
