-- ONERLAND 商务档案：多图图集 + 合作年份
-- 在 Supabase SQL Editor 完整执行一次，可重复运行。

alter table public.brand_endorsements
  add column if not exists poster_urls jsonb not null default '[]'::jsonb;
alter table public.brand_endorsements
  add column if not exists coop_year integer;

comment on column public.brand_endorsements.poster_urls is '商务图集：图片链接数组，第一张为封面';
comment on column public.brand_endorsements.coop_year is '合作年份，用于顶部年份筛选';

-- 单独写入图集与年份（不动其它字段），避免改动已有创建/编辑函数签名
create or replace function public.admin_set_brand_gallery(
  p_admin_key   text,
  p_id          uuid,
  p_poster_urls jsonb default null,
  p_coop_year   integer default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_row public.brand_endorsements%rowtype;
  v_urls jsonb;
  v_item jsonb;
begin
  if not public._brand_admin_ok(p_admin_key) then
    raise exception '管理员口令校验失败，请确认与全站解锁口令一致' using errcode = '42501';
  end if;
  if p_id is null then
    raise exception '缺少商务记录 id' using errcode = '22023';
  end if;

  v_urls := coalesce(p_poster_urls, '[]'::jsonb);
  if jsonb_typeof(v_urls) <> 'array' then
    raise exception '图集需为数组' using errcode = '22023';
  end if;
  for v_item in select * from jsonb_array_elements(v_urls) loop
    if jsonb_typeof(v_item) <> 'string' then
      raise exception '图集元素需为图片链接' using errcode = '22023';
    end if;
    if (v_item #>> '{}') !~* '^https?://'
       and (v_item #>> '{}') !~* '^data:image/(png|jpe?g|webp|gif);base64,' then
      raise exception '图集需为图片链接或有效图片数据' using errcode = '22023';
    end if;
  end loop;

  update public.brand_endorsements
     set poster_urls = v_urls,
         poster_url  = coalesce(nullif(v_urls->>0, ''), poster_url),
         coop_year   = coalesce(p_coop_year, coop_year),
         updated_at  = now()
   where id = p_id
  returning * into v_row;

  if v_row.id is null then
    raise exception '商务记录不存在或已被删除' using errcode = 'P0002';
  end if;

  return jsonb_build_object('ok', true, 'row', to_jsonb(v_row));
end;
$$;

grant execute on function public.admin_set_brand_gallery(text, uuid, jsonb, integer) to anon, authenticated;
