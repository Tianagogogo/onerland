-- 演出时间表按需读取：列表接口为了省流量把 scheduleImgs / viewImgs 剔除了，
-- 这里提供一个按场次 id 单独取图的接口，前端点击「出场时间」时才调用。
-- 在 Supabase SQL Editor 执行一次即可（幂等）。

create or replace function public.oner_public_show_images(p_id bigint)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  raw text;
  body text;
  meta jsonb;
begin
  select coalesce(t.platform, '') into raw from public.tickets t where t.id = p_id;
  if coalesce(raw, '') = '' then
    return jsonb_build_object('scheduleImgs', '[]'::jsonb, 'viewImgs', '[]'::jsonb);
  end if;

  body := regexp_replace(raw, '^\s*(ARCHIVE|META):\s*', '');

  begin
    meta := body::jsonb;
  exception when others then
    return jsonb_build_object('scheduleImgs', '[]'::jsonb, 'viewImgs', '[]'::jsonb);
  end;

  if meta is null or jsonb_typeof(meta) <> 'object' then
    return jsonb_build_object('scheduleImgs', '[]'::jsonb, 'viewImgs', '[]'::jsonb);
  end if;

  return jsonb_build_object(
    'scheduleImgs', coalesce(meta -> 'scheduleImgs', '[]'::jsonb),
    'viewImgs', coalesce(meta -> 'viewImgs', '[]'::jsonb)
  );
end;
$$;

grant execute on function public.oner_public_show_images(bigint) to anon, authenticated;

notify pgrst, 'reload schema';
