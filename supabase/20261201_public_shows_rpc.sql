-- 演出列表紧凑读取：剔除 platform 里体积巨大的 scheduleImgs / viewImgs，
-- 避免整表 7MB+ 响应导致浏览器长时间卡在「海报暂缺 / 演出现场」。
-- 在 Supabase SQL Editor 执行一次即可；前端未检测到该函数时会自动回退分页拉取。

create or replace function public.oner_public_shows()
returns table (payload jsonb)
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'id', t.id,
    'title', t.title,
    'ticket_time', t.ticket_time,
    'url', t.url,
    'platform', 'META:' || (
      (
        case
          when coalesce(t.platform, '') ~ '^\s*[\[{]'
            then t.platform
          else regexp_replace(coalesce(t.platform, ''), '^\s*(ARCHIVE|META):\s*', '')
        end
      )::jsonb
      - 'scheduleImgs'
      - 'viewImgs'
    )::text
  )
  from public.tickets t
  order by t.ticket_time desc nulls last;
$$;

grant execute on function public.oner_public_shows() to anon, authenticated;
