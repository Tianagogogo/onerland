-- 🍜 同款打卡：管理员编辑已有打卡点（幂等）
-- 与 admin_create_checkin_spot 同一套校验；status 不变，不会把已通过的记录打回待审核
create or replace function public.admin_update_checkin_spot(
  p_id uuid,
  p_city text,
  p_members text[],
  p_category text,
  p_spot_name text,
  p_note text,
  p_proof_data text,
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
  v_members text[];
begin
  perform public._checkin_admin_ok(p_admin_key);

  if p_id is null then raise exception 'id_required' using errcode = '22023'; end if;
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

  update public.city_checkin_spots
     set city = v_city,
         members = v_members,
         category = v_cat,
         spot_name = v_name,
         note = v_note,
         proof_data = v_proof
   where id = p_id;

  if not found then raise exception 'spot_not_found' using errcode = '22023'; end if;

  return jsonb_build_object('ok', true, 'id', p_id);
end;
$$;
