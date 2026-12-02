-- 🍜 同款打卡：放宽 note 上限（60 → 600），让出处链接标记能存下
-- 备注正文仍由前端限制 60 字，多出来的是隐藏标记 [[fav:…]] / [[src:…]]
-- 幂等，可反复执行


create or replace function public.submit_checkin_spot(
  p_city text,
  p_members text[],
  p_category text,
  p_spot_name text,
  p_note text,
  p_proof_data text,
  p_device_id text
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_city text := btrim(coalesce(p_city, ''));
  v_name text := btrim(coalesce(p_spot_name, ''));
  v_note text := btrim(coalesce(p_note, ''));
  v_cat  text := btrim(coalesce(p_category, ''));
  v_proof text := coalesce(p_proof_data, '');
  v_device text := btrim(coalesce(p_device_id, ''));
  v_members text[];
  v_recent int := 0;
  v_id uuid;
begin
  if v_city = '' then raise exception 'city_required' using errcode = '22023'; end if;
  if v_name = '' then raise exception 'spot_name_required' using errcode = '22023'; end if;
  if length(v_name) > 30 then raise exception 'spot_name_too_long' using errcode = '22023'; end if;
  if length(v_note) > 600 then raise exception 'note_too_long' using errcode = '22023'; end if;
  if length(v_proof) > 280000 then raise exception 'proof_too_large' using errcode = '22023'; end if;
  if v_proof <> '' and v_proof !~ '^(data:image/|https?://)' then
    raise exception 'proof_invalid' using errcode = '22023';
  end if;

  if v_cat = '' then v_cat := '🍜 餐厅美食'; end if;
  if v_cat not in ('🍜 餐厅美食', '☕ 咖啡甜品', '📸 拍照地标') then
    raise exception 'category_invalid' using errcode = '22023';
  end if;

  select coalesce(array_agg(distinct m), array['ONER全员']::text[])
    into v_members
  from unnest(coalesce(p_members, array['ONER全员']::text[])) as m
  where m in ('ONER全员', '岳岳', '木子洋', '灵超');

  if v_members is null or array_length(v_members, 1) is null then
    v_members := array['ONER全员']::text[];
  end if;

  if v_device <> '' then
    select count(*) into v_recent
    from public.city_checkin_spots
    where device_id = v_device
      and created_at > now() - interval '24 hours'
      and status in ('pending', 'approved');
    if v_recent >= 3 then
      raise exception 'rate_limited' using errcode = '22023';
    end if;
  end if;

  insert into public.city_checkin_spots
    (city, members, category, spot_name, note, proof_data, status, device_id)
  values
    (v_city, v_members, v_cat, v_name, v_note, v_proof, 'pending', v_device)
  returning id into v_id;

  return jsonb_build_object('ok', true, 'id', v_id, 'status', 'pending');
end;
$$;

create or replace function public.admin_create_checkin_spot(
  p_city text,
  p_members text[],
  p_category text,
  p_spot_name text,
  p_note text,
  p_proof_data text,
  p_device_id text,
  p_admin_key text
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_city text := btrim(coalesce(p_city, ''));
  v_name text := btrim(coalesce(p_spot_name, ''));
  v_note text := btrim(coalesce(p_note, ''));
  v_cat  text := btrim(coalesce(p_category, ''));
  v_proof text := coalesce(p_proof_data, '');
  v_device text := btrim(coalesce(p_device_id, ''));
  v_members text[];
  v_id uuid;
begin
  perform public._checkin_admin_ok(p_admin_key);

  if v_city = '' then raise exception 'city_required' using errcode = '22023'; end if;
  if v_name = '' then raise exception 'spot_name_required' using errcode = '22023'; end if;
  if length(v_name) > 30 then raise exception 'spot_name_too_long' using errcode = '22023'; end if;
  if length(v_note) > 600 then raise exception 'note_too_long' using errcode = '22023'; end if;
  if length(v_proof) > 280000 then raise exception 'proof_too_large' using errcode = '22023'; end if;
  if v_proof <> '' and v_proof !~ '^(data:image/|https?://)' then
    raise exception 'proof_invalid' using errcode = '22023';
  end if;

  if v_cat = '' then v_cat := '🍜 餐厅美食'; end if;
  if v_cat not in ('🍜 餐厅美食', '☕ 咖啡甜品', '📸 拍照地标') then
    raise exception 'category_invalid' using errcode = '22023';
  end if;

  select coalesce(array_agg(distinct m), array['ONER全员']::text[])
    into v_members
  from unnest(coalesce(p_members, array['ONER全员']::text[])) as m
  where m in ('ONER全员', '岳岳', '木子洋', '灵超');

  if v_members is null or array_length(v_members, 1) is null then
    v_members := array['ONER全员']::text[];
  end if;

  insert into public.city_checkin_spots
    (city, members, category, spot_name, note, proof_data, status, device_id)
  values
    (v_city, v_members, v_cat, v_name, v_note, v_proof, 'approved', v_device)
  returning id into v_id;

  return jsonb_build_object('ok', true, 'id', v_id, 'status', 'approved');
end;
$$;
