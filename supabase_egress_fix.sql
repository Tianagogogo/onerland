-- ============================================================
-- ONERLAND Egress 紧急修复（Supabase 恢复额度后执行一次）
-- 目标：
-- 1) 列表 RPC 剔除 platform 里的 data:image Base64 内联图，只保留普通 URL
-- 2) 新增单场详情 RPC，完整海报只在用户点开时按需拉取
-- 3) 同款打卡公开列表不再返回 proof_data，仅返回 has_proof；详情单独取
-- 4) 创建反馈截图 Storage bucket（public 读，匿名只能上传）
-- ============================================================

-- ---------- 0) 通用：清理 JSON 里的 Base64 图片 ----------
create or replace function public.oner_clean_image_field(p_meta jsonb, p_key text)
returns jsonb
language sql
immutable
as $$
  select case
    when p_meta is null or not (p_meta ? p_key) then null
    when jsonb_typeof(p_meta->p_key) = 'string' then
      case
        when (p_meta->>p_key) ~* '^\s*data:image/' then 'null'::jsonb
        else p_meta->p_key
      end
    when jsonb_typeof(p_meta->p_key) = 'array' then
      coalesce((
        select jsonb_agg(x)
        from jsonb_array_elements(p_meta->p_key) x
        where not (
          jsonb_typeof(x) = 'string'
          and (x #>> '{}') ~* '^\s*data:image/'
        )
      ), '[]'::jsonb)
    else p_meta->p_key
  end
$$;

-- ---------- 1) 公开演出列表：短字段 + 去 Base64 + 强制 limit ----------
drop function if exists public.oner_public_shows();
create or replace function public.oner_public_shows(p_limit integer default 500)
returns table (payload jsonb)
language sql
stable
security definer
set search_path = public
as $$
  with base as (
    select
      t.id,
      t.title,
      t.ticket_time,
      t.url,
      t.status,
      coalesce(
        case
          when coalesce(t.platform, '') ~ '^\s*[\[{]'
            then t.platform::jsonb
          else nullif(regexp_replace(coalesce(t.platform, ''), '^\s*(ARCHIVE|META):\s*', ''), '')::jsonb
        end,
        '{}'::jsonb
      ) as meta
    from public.tickets t
  ),
  cleaned as (
    select
      b.id,
      b.title,
      b.ticket_time,
      b.url,
      b.status,
      (
        (b.meta - 'scheduleImgs' - 'viewImgs' - 'posterVersions' - 'archivePosters')
        || jsonb_build_object(
          'posterUrl', public.oner_clean_image_field(b.meta, 'posterUrl'),
          'poster_url', public.oner_clean_image_field(b.meta, 'poster_url'),
          'posterThumb', public.oner_clean_image_field(b.meta, 'posterThumb'),
          'poster_thumb', public.oner_clean_image_field(b.meta, 'poster_thumb'),
          'originalPosterUrl', public.oner_clean_image_field(b.meta, 'originalPosterUrl'),
          'original_poster_url', public.oner_clean_image_field(b.meta, 'original_poster_url'),
          'seatUrl', public.oner_clean_image_field(b.meta, 'seatUrl'),
          'seat_url', public.oner_clean_image_field(b.meta, 'seat_url'),
          'transportImgs', coalesce(public.oner_clean_image_field(b.meta, 'transportImgs'), '[]'::jsonb),
          'entryImgs', coalesce(public.oner_clean_image_field(b.meta, 'entryImgs'), '[]'::jsonb),
          'merchBoothImgs', coalesce(public.oner_clean_image_field(b.meta, 'merchBoothImgs'), '[]'::jsonb)
        )
      ) as meta
    from base b
  )
  select jsonb_build_object(
    'id', c.id,
    'title', c.title,
    'ticket_time', c.ticket_time,
    'url', c.url,
    'status', c.status,
    'platform', 'META:' || c.meta::text
  )
  from cleaned c
  order by c.ticket_time desc nulls last
  limit greatest(1, least(coalesce(p_limit, 500), 1000));
$$;

grant execute on function public.oner_public_shows(integer) to anon, authenticated;

-- ---------- 2) 单场详情：保留完整 platform，用户点开时按需单条拉取 ----------
create or replace function public.oner_public_show_detail(p_id bigint)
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
    'status', t.status,
    'platform', case
      when coalesce(t.platform, '') ~ '^\s*[\[{]' then 'META:' || t.platform
      when coalesce(t.platform, '') = '' then 'META:{}'
      else t.platform
    end
  )
  from public.tickets t
  where t.id = p_id
  limit 1;
$$;

grant execute on function public.oner_public_show_detail(bigint) to anon, authenticated;

-- ---------- 3) 同款打卡：公开列表移除 proof_data ----------
drop function if exists public.get_approved_checkin_spots(text);

create or replace function public.get_approved_checkin_spots(p_city text)
returns table (
  id uuid,
  city text,
  members text[],
  category text,
  spot_name text,
  note text,
  has_proof boolean,
  created_at timestamptz
)
language sql
security definer
set search_path = public
as $$
  select
    s.id,
    s.city,
    s.members,
    s.category,
    s.spot_name,
    s.note,
    (coalesce(s.proof_data, '') <> '') as has_proof,
    s.created_at
  from public.city_checkin_spots s
  where s.status = 'approved'
    and (p_city is null or btrim(p_city) = '' or s.city = btrim(p_city))
  order by s.created_at desc
  limit 200;
$$;

grant execute on function public.get_approved_checkin_spots(text) to anon, authenticated;

-- ---------- 4) 同款打卡详情：只在点开单条时取 proof_data ----------
create or replace function public.get_public_checkin_spot(p_id uuid)
returns table (proof_data text)
language sql
security definer
set search_path = public
as $$
  select s.proof_data
  from public.city_checkin_spots s
  where s.id = p_id
    and s.status = 'approved'
  limit 1;
$$;

grant execute on function public.get_public_checkin_spot(uuid) to anon, authenticated;

-- ---------- 5) 反馈截图 Storage：匿名只能上传，公开可读 ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'feedback-shots',
  'feedback-shots',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']::text[]
)
on conflict (id) do update
set public = true,
    file_size_limit = 5242880,
    allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp']::text[];

drop policy if exists feedback_shots_anon_insert on storage.objects;
create policy feedback_shots_anon_insert
on storage.objects for insert
to anon, authenticated
with check (bucket_id = 'feedback-shots');

drop policy if exists feedback_shots_public_read on storage.objects;
create policy feedback_shots_public_read
on storage.objects for select
to anon, authenticated
using (bucket_id = 'feedback-shots');

-- ---------- 6) 刷新 PostgREST schema 缓存 ----------
notify pgrst, 'reload schema';
