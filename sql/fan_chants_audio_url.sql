-- ============================================================
-- 📣 应援词典增量迁移：在线练习音源 audio_url
-- 在已部署过 fan_chants.sql 的 Supabase 项目执行一次；可重复运行。
-- 内容：
--   1) fan_chants 增加 audio_url text；
--   2) admin_create_fan_chant / admin_update_fan_chant 增加 p_audio_url；
--   3) 同步函数权限，并让 PostgREST 立即重载。
-- ============================================================
alter table public.fan_chants add column if not exists audio_url text;

-- 新增参数会改变函数签名，先移除旧重载，避免 PostgREST 命中旧函数。
drop function if exists public.admin_create_fan_chant(text, text, text, text, text, text);
drop function if exists public.admin_update_fan_chant(text, uuid, text, text, text, text, text);

create or replace function public.admin_create_fan_chant(
  p_admin_key text,
  p_title     text,
  p_category  text,
  p_content   text,
  p_album     text default null,
  p_video_url text default null,
  p_audio_url text default null
) returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_row public.fan_chants%rowtype;
  v_title text := btrim(coalesce(p_title, ''));
  v_category text := btrim(coalesce(p_category, ''));
  v_content text := btrim(coalesce(p_content, ''));
begin
  perform public._fan_chant_admin_ok(p_admin_key);

  if v_title = '' or v_content = '' then
    raise exception 'title and content are required' using errcode = '22023';
  end if;
  if v_category not in ('ONER团歌', '岳岳', '木子洋', '灵超') then
    raise exception 'invalid chant category' using errcode = '22023';
  end if;

  insert into public.fan_chants (title, category, album, video_url, audio_url, content)
  values (
    left(v_title, 60),
    v_category,
    nullif(left(btrim(coalesce(p_album, '')), 80), ''),
    nullif(left(btrim(coalesce(p_video_url, '')), 400), ''),
    nullif(left(btrim(coalesce(p_audio_url, '')), 600), ''),
    left(v_content, 12000)
  )
  returning * into v_row;

  return to_jsonb(v_row);
end;
$$;

create or replace function public.admin_update_fan_chant(
  p_admin_key text,
  p_id        uuid,
  p_title     text,
  p_category  text,
  p_content   text,
  p_album     text default null,
  p_video_url text default null,
  p_audio_url text default null
) returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_row public.fan_chants%rowtype;
  v_title text := btrim(coalesce(p_title, ''));
  v_category text := btrim(coalesce(p_category, ''));
  v_content text := btrim(coalesce(p_content, ''));
begin
  perform public._fan_chant_admin_ok(p_admin_key);

  if p_id is null then
    raise exception 'missing chant id' using errcode = '22023';
  end if;
  if v_title = '' or v_content = '' then
    raise exception 'title and content are required' using errcode = '22023';
  end if;
  if v_category not in ('ONER团歌', '岳岳', '木子洋', '灵超') then
    raise exception 'invalid chant category' using errcode = '22023';
  end if;

  update public.fan_chants
     set title = left(v_title, 60),
         category = v_category,
         album = nullif(left(btrim(coalesce(p_album, '')), 80), ''),
         video_url = nullif(left(btrim(coalesce(p_video_url, '')), 400), ''),
         audio_url = nullif(left(btrim(coalesce(p_audio_url, '')), 600), ''),
         content = left(v_content, 12000)
   where id = p_id
  returning * into v_row;

  if not found then
    raise exception 'chant not found' using errcode = 'P0002';
  end if;

  return to_jsonb(v_row);
end;
$$;

revoke all on function public.admin_create_fan_chant(text, text, text, text, text, text, text) from public;
revoke all on function public.admin_update_fan_chant(text, uuid, text, text, text, text, text, text) from public;
grant execute on function public.admin_create_fan_chant(text, text, text, text, text, text, text) to anon, authenticated;
grant execute on function public.admin_update_fan_chant(text, uuid, text, text, text, text, text, text) to anon, authenticated;

notify pgrst, 'reload schema';
