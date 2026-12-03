-- 修复：小日常批量导入把 BV 号整体转大写，导致 B 站链接 404
-- 背景：BV 号大小写敏感（BV1iVkCzrEoN ≠ BV1IVKCZREON），RPC 里不应 upper() 后再落库。
-- 在 Supabase Dashboard → SQL Editor 整段执行即可，幂等。

-- 1) 修正已被写成大写的这条记录（《哥仨在佛山认识了新朋友～》）
update public.oner_daily_videos
   set bvid = 'BV1iVkCzrEoN'
 where bvid = 'BV1IVKCZREON';

-- 2) 重建 upsert：入库保留原始大小写，查重时仍按大小写不敏感比较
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

revoke all on function public.admin_upsert_oner_daily(jsonb) from public;
grant execute on function public.admin_upsert_oner_daily(jsonb) to service_role;
