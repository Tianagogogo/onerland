-- ONERLAND · 物料合集「静态/资源博视频手动分类」云端覆盖表
-- 幂等，可重复执行。只给 service_role（/api/admin）读写，游客与匿名均不可直接访问。
-- 执行后，管理员在物料合集给资源博静态视频改的分类会跨设备同步。

begin;

create table if not exists public.archive_category_overrides (
  row_id     text primary key,
  category   text not null,
  updated_at timestamptz not null default now()
);

alter table public.archive_category_overrides enable row level security;
revoke all on table public.archive_category_overrides from anon, authenticated;

create or replace function public.admin_list_archive_category_overrides()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    jsonb_agg(jsonb_build_object('row_id', row_id, 'category', category) order by row_id),
    '[]'::jsonb
  )
  from public.archive_category_overrides;
$$;

create or replace function public.admin_set_archive_category_overrides(p_rows jsonb)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  r jsonb;
  v_id text;
  v_category text;
  v_count integer := 0;
begin
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    return 0;
  end if;

  for r in select * from jsonb_array_elements(p_rows) loop
    v_id := btrim(coalesce(r->>'row_id', ''));
    v_category := left(btrim(coalesce(r->>'category', '')), 40);
    if v_id = '' or v_category = '' or length(v_id) > 120 then
      continue;
    end if;

    insert into public.archive_category_overrides (row_id, category, updated_at)
    values (v_id, v_category, now())
    on conflict (row_id) do update
      set category = excluded.category,
          updated_at = now();

    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$$;

create or replace function public.admin_delete_archive_category_overrides(p_ids text[])
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_deleted integer := 0;
begin
  if p_ids is null then
    return 0;
  end if;

  delete from public.archive_category_overrides
   where row_id = any(p_ids);
  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;

-- Supabase 会给新函数默认授予 anon/authenticated，必须显式一起收回
revoke all on function public.admin_list_archive_category_overrides() from public, anon, authenticated;
revoke all on function public.admin_set_archive_category_overrides(jsonb) from public, anon, authenticated;
revoke all on function public.admin_delete_archive_category_overrides(text[]) from public, anon, authenticated;

grant execute on function public.admin_list_archive_category_overrides() to service_role;
grant execute on function public.admin_set_archive_category_overrides(jsonb) to service_role;
grant execute on function public.admin_delete_archive_category_overrides(text[]) to service_role;

notify pgrst, 'reload schema';
notify pgrst, 'reload config';

commit;
