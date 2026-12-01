-- ONERLAND 商务海报：主表、访客投稿、管理员 RPC 与审核入库
-- 在 Supabase SQL Editor 完整执行一次；保留既有记录与权限模型。

alter table public.brand_endorsements
  add column if not exists poster_url text;
alter table public.oner_endorsement_submissions
  add column if not exists poster_url text;

comment on column public.brand_endorsements.poster_url is '商务海报 / 宣传图：http(s) 链接或压缩后的 data:image base64';
comment on column public.oner_endorsement_submissions.poster_url is '访客投稿商务海报，审核通过后写入商务主表';

grant insert (artist, brand_name, title_role, announce_date, ref_url, poster_url, submit_note, submitter_nickname, status)
  on public.oner_endorsement_submissions to anon, authenticated;

-- 新增商务合作（追加 poster_url 参数，移除旧签名避免 PostgREST 重载歧义）
drop function if exists public.admin_create_brand_endorsement(text, text, text, text, boolean, text, text, text, date);
create function public.admin_create_brand_endorsement(
  p_admin_key text,
  p_brand_name text,
  p_title text default null,
  p_artist text default 'ONER',
  p_is_active boolean default true,
  p_period_text text default null,
  p_note text default null,
  p_official_url text default null,
  p_announce_date date default null,
  p_poster_url text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_row public.brand_endorsements%rowtype;
  v_artist text;
  v_url text;
  v_poster text;
begin
  if not public._brand_admin_ok(p_admin_key) then
    raise exception '管理员口令校验失败，请确认与全站解锁口令一致' using errcode = '42501';
  end if;
  if btrim(coalesce(p_brand_name, '')) = '' then
    raise exception '品牌名称不能为空' using errcode = '22023';
  end if;
  v_artist := coalesce(nullif(btrim(coalesce(p_artist, '')), ''), 'ONER');
  if v_artist not in ('ONER', 'ONER全员', '岳岳', '木子洋', '灵超') then
    raise exception '合作对象只能是 ONER全员 / 岳岳 / 木子洋 / 灵超' using errcode = '22023';
  end if;
  v_url := nullif(btrim(coalesce(p_official_url, '')), '');
  if v_url is not null and v_url !~* '^https?://' then
    raise exception '官方链接需以 http:// 或 https:// 开头' using errcode = '22023';
  end if;
  v_poster := nullif(btrim(coalesce(p_poster_url, '')), '');
  if v_poster is not null
     and v_poster !~* '^https?://'
     and v_poster !~* '^data:image/(png|jpe?g|webp|gif);base64,' then
    raise exception '海报需为图片链接或有效图片数据' using errcode = '22023';
  end if;
  insert into public.brand_endorsements (
    brand_name, title, artist, is_active, period_text, note,
    official_url, announce_date, poster_url
  ) values (
    btrim(p_brand_name),
    nullif(btrim(coalesce(p_title, '')), ''),
    v_artist,
    coalesce(p_is_active, true),
    nullif(btrim(coalesce(p_period_text, '')), ''),
    nullif(btrim(coalesce(p_note, '')), ''),
    v_url,
    p_announce_date,
    v_poster
  )
  returning * into v_row;
  return jsonb_build_object('ok', true, 'row', to_jsonb(v_row));
end;
$$;

-- 编辑商务合作
drop function if exists public.admin_update_brand_endorsement(text, uuid, text, text, text, boolean, text, text, text, date);
create function public.admin_update_brand_endorsement(
  p_admin_key text,
  p_id uuid,
  p_brand_name text,
  p_title text default null,
  p_artist text default 'ONER',
  p_is_active boolean default true,
  p_period_text text default null,
  p_note text default null,
  p_official_url text default null,
  p_announce_date date default null,
  p_poster_url text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_row public.brand_endorsements%rowtype;
  v_artist text;
  v_url text;
  v_poster text;
begin
  if not public._brand_admin_ok(p_admin_key) then
    raise exception '管理员口令校验失败，请确认与全站解锁口令一致' using errcode = '42501';
  end if;
  if p_id is null then
    raise exception '缺少商务记录 id' using errcode = '22023';
  end if;
  if btrim(coalesce(p_brand_name, '')) = '' then
    raise exception '品牌名称不能为空' using errcode = '22023';
  end if;
  v_artist := coalesce(nullif(btrim(coalesce(p_artist, '')), ''), 'ONER');
  if v_artist not in ('ONER', 'ONER全员', '岳岳', '木子洋', '灵超') then
    raise exception '合作对象只能是 ONER全员 / 岳岳 / 木子洋 / 灵超' using errcode = '22023';
  end if;
  v_url := nullif(btrim(coalesce(p_official_url, '')), '');
  if v_url is not null and v_url !~* '^https?://' then
    raise exception '官方链接需以 http:// 或 https:// 开头' using errcode = '22023';
  end if;
  v_poster := nullif(btrim(coalesce(p_poster_url, '')), '');
  if v_poster is not null
     and v_poster !~* '^https?://'
     and v_poster !~* '^data:image/(png|jpe?g|webp|gif);base64,' then
    raise exception '海报需为图片链接或有效图片数据' using errcode = '22023';
  end if;
  update public.brand_endorsements
     set brand_name = btrim(p_brand_name),
         title = nullif(btrim(coalesce(p_title, '')), ''),
         artist = v_artist,
         is_active = coalesce(p_is_active, true),
         period_text = nullif(btrim(coalesce(p_period_text, '')), ''),
         note = nullif(btrim(coalesce(p_note, '')), ''),
         official_url = v_url,
         announce_date = p_announce_date,
         poster_url = v_poster,
         updated_at = now()
   where id = p_id
  returning * into v_row;
  if v_row.id is null then
    raise exception '商务记录不存在或已被删除' using errcode = 'P0002';
  end if;
  return jsonb_build_object('ok', true, 'row', to_jsonb(v_row));
end;
$$;

-- 本机历史草稿批量上云
create or replace function public.admin_import_brand_endorsements(
  p_admin_key text,
  p_rows jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_item jsonb;
  v_row public.brand_endorsements%rowtype;
  v_artist text;
  v_url text;
  v_poster text;
  v_count integer := 0;
begin
  if not public._brand_admin_ok(p_admin_key) then
    raise exception '管理员口令校验失败，请确认与全站解锁口令一致' using errcode = '42501';
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    raise exception '批量导入数据必须是 JSON 数组' using errcode = '22023';
  end if;
  for v_item in select value from jsonb_array_elements(p_rows)
  loop
    if btrim(coalesce(v_item->>'brand_name', '')) = '' then
      raise exception '批量导入中存在品牌名称为空的记录' using errcode = '22023';
    end if;
    v_artist := coalesce(nullif(btrim(coalesce(v_item->>'artist', '')), ''), 'ONER');
    if v_artist not in ('ONER', 'ONER全员', '岳岳', '木子洋', '灵超') then
      raise exception '批量导入中存在非法合作对象：%', v_artist using errcode = '22023';
    end if;
    v_url := nullif(btrim(coalesce(v_item->>'official_url', '')), '');
    if v_url is not null and v_url !~* '^https?://' then
      raise exception '批量导入中存在非法官方链接：%', v_url using errcode = '22023';
    end if;
    v_poster := nullif(btrim(coalesce(v_item->>'poster_url', '')), '');
    if v_poster is not null
       and v_poster !~* '^https?://'
       and v_poster !~* '^data:image/(png|jpe?g|webp|gif);base64,' then
      raise exception '批量导入中存在非法海报数据' using errcode = '22023';
    end if;
    insert into public.brand_endorsements (
      brand_name, title, artist, is_active, period_text, note,
      official_url, announce_date, poster_url
    ) values (
      btrim(v_item->>'brand_name'),
      nullif(btrim(coalesce(v_item->>'title', '')), ''),
      v_artist,
      coalesce((v_item->>'is_active')::boolean, true),
      nullif(btrim(coalesce(v_item->>'period_text', '')), ''),
      nullif(btrim(coalesce(v_item->>'note', '')), ''),
      v_url,
      nullif(v_item->>'announce_date', '')::date,
      v_poster
    )
    returning * into v_row;
    v_count := v_count + 1;
  end loop;
  return jsonb_build_object('ok', true, 'count', v_count);
end;
$$;

-- 待审队列返回海报
drop function if exists public.admin_get_pending_endorsement_submissions(text);
create function public.admin_get_pending_endorsement_submissions(p_passcode text)
returns table (
  id uuid,
  artist text,
  brand_name text,
  title_role text,
  announce_date date,
  ref_url text,
  poster_url text,
  submit_note text,
  submitter_nickname text,
  status text,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  perform public._endorsement_submission_admin_ok(p_passcode);
  return query
    select s.id, s.artist, s.brand_name, s.title_role, s.announce_date,
           s.ref_url, s.poster_url, s.submit_note, s.submitter_nickname,
           s.status, s.created_at
      from public.oner_endorsement_submissions s
     where s.status = 'pending'
     order by s.created_at desc, s.id desc;
end;
$$;

-- 审核通过时海报同步入库；空投稿海报不会清除已有海报
create or replace function public.admin_review_endorsement_submission(
  p_passcode text,
  p_id uuid,
  p_action text
)
returns text
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_sub public.oner_endorsement_submissions%rowtype;
  v_action text := lower(btrim(coalesce(p_action, '')));
  v_existing_id uuid;
  v_artist text;
  v_brand text;
  v_title_role text;
begin
  perform public._endorsement_submission_admin_ok(p_passcode);
  if v_action not in ('approve', 'reject') then
    raise exception 'invalid review action' using errcode = '22023';
  end if;
  select * into v_sub
    from public.oner_endorsement_submissions s
   where s.id = p_id and s.status = 'pending'
   for update;
  if not found then
    raise exception 'pending submission not found' using errcode = 'P0002';
  end if;
  if v_action = 'reject' then
    update public.oner_endorsement_submissions
       set status = 'rejected'
     where id = v_sub.id;
    return 'rejected';
  end if;
  v_artist := case btrim(coalesce(v_sub.artist, ''))
    when '岳岳' then '岳岳'
    when '木子洋' then '木子洋'
    when '灵超' then '灵超'
    else 'ONER'
  end;
  v_brand := left(nullif(btrim(v_sub.brand_name), ''), 80);
  if v_brand is null then
    raise exception 'brand_name is required' using errcode = '22023';
  end if;
  v_title_role := left(coalesce(nullif(btrim(v_sub.title_role), ''), '商务推广/单品合作'), 40);
  select b.id into v_existing_id
    from public.brand_endorsements b
   where lower(btrim(coalesce(b.artist, ''))) = lower(v_artist)
     and lower(btrim(coalesce(b.brand_name, ''))) = lower(v_brand)
   order by b.updated_at desc nulls last, b.created_at desc nulls last, b.id desc
   limit 1
   for update;
  if found then
    delete from public.brand_endorsements b
     where b.id <> v_existing_id
       and lower(btrim(coalesce(b.artist, ''))) = lower(v_artist)
       and lower(btrim(coalesce(b.brand_name, ''))) = lower(v_brand);
    update public.brand_endorsements b
       set brand_name = v_brand,
           artist = v_artist,
           title = v_title_role,
           announce_date = v_sub.announce_date,
           official_url = coalesce(nullif(btrim(v_sub.ref_url), ''), b.official_url),
           poster_url = coalesce(nullif(btrim(v_sub.poster_url), ''), b.poster_url),
           note = coalesce(nullif(btrim(v_sub.submit_note), ''), b.note),
           is_active = true,
           updated_at = now()
     where b.id = v_existing_id;
  else
    insert into public.brand_endorsements (
      brand_name, artist, title, announce_date, official_url,
      poster_url, note, is_active, period_text
    ) values (
      v_brand, v_artist, v_title_role, v_sub.announce_date,
      nullif(btrim(v_sub.ref_url), ''),
      nullif(btrim(v_sub.poster_url), ''),
      nullif(btrim(v_sub.submit_note), ''),
      true, null
    );
  end if;
  update public.oner_endorsement_submissions
     set status = 'approved'
   where id = v_sub.id;
  return 'approved';
end;
$$;

revoke all on function public.admin_create_brand_endorsement(text, text, text, text, boolean, text, text, text, date, text) from public;
revoke all on function public.admin_update_brand_endorsement(text, uuid, text, text, text, boolean, text, text, text, date, text) from public;
revoke all on function public.admin_import_brand_endorsements(text, jsonb) from public;
revoke all on function public.admin_get_pending_endorsement_submissions(text) from public;
revoke all on function public.admin_review_endorsement_submission(text, uuid, text) from public;

grant execute on function public.admin_create_brand_endorsement(text, text, text, text, boolean, text, text, text, date, text) to anon, authenticated;
grant execute on function public.admin_update_brand_endorsement(text, uuid, text, text, text, boolean, text, text, text, date, text) to anon, authenticated;
grant execute on function public.admin_import_brand_endorsements(text, jsonb) to anon, authenticated;
grant execute on function public.admin_get_pending_endorsement_submissions(text) to anon, authenticated;
grant execute on function public.admin_review_endorsement_submission(text, uuid, text) to anon, authenticated;
