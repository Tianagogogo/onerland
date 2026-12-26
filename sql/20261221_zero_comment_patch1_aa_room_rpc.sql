-- ============================================================
-- ONERLAND · 零公开留言功能补丁 1/3：演出小队房间读写 RPC
-- 文件：sql/20261221_zero_comment_patch1_aa_room_rpc.sql
-- 前置：20261221_zero_comment_features.sql
-- 说明：仅凭 6 位房间码访问单条记录；所有写操作走 security definer RPC，
--      不向匿名角色开放表遍历，不返回 edit_pin_hash。
-- 幂等：create or replace / 可重复执行。
-- ============================================================

create or replace function public.aa_room_get(p_room_code text)
returns table (
  room_code text,
  trip_nodes jsonb,
  checklist jsonb,
  has_pin boolean,
  updated_at timestamptz
)
language sql
security definer
set search_path = public
as $$
  select r.room_code,
         coalesce(r.trip_nodes, '[]'::jsonb) as trip_nodes,
         coalesce(r.checklist, '{}'::jsonb) as checklist,
         (coalesce(r.edit_pin_hash, '') <> '') as has_pin,
         r.updated_at
  from public.aa_rooms r
  where r.room_code = upper(trim(coalesce(p_room_code, '')))
    and upper(trim(coalesce(p_room_code, ''))) ~ '^[A-Z0-9]{6}$';
$$;

create or replace function public.aa_room_verify_pin(p_room_code text, p_pin_hash text)
returns boolean
language sql
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.aa_rooms r
    where r.room_code = upper(trim(coalesce(p_room_code, '')))
      and coalesce(r.edit_pin_hash, '') <> ''
      and r.edit_pin_hash = lower(trim(coalesce(p_pin_hash, '')))
  );
$$;

create or replace function public.aa_room_save(
  p_room_code text,
  p_trip_nodes jsonb default '[]'::jsonb,
  p_checklist jsonb default '{}'::jsonb,
  p_pin_hash text default null,
  p_old_pin_hash text default null
)
returns table (
  room_code text,
  trip_nodes jsonb,
  checklist jsonb,
  has_pin boolean,
  updated_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code text := upper(trim(coalesce(p_room_code, '')));
  v_nodes jsonb := coalesce(p_trip_nodes, '[]'::jsonb);
  v_check jsonb := coalesce(p_checklist, '{}'::jsonb);
  v_new text := nullif(lower(trim(coalesce(p_pin_hash, ''))), '');
  v_old text := nullif(lower(trim(coalesce(p_old_pin_hash, ''))), '');
  v_existing public.aa_rooms%rowtype;
  v_has boolean;
begin
  if v_code !~ '^[A-Z0-9]{6}$' then
    raise exception 'INVALID_ROOM_CODE' using errcode = '22023';
  end if;
  if jsonb_typeof(v_nodes) <> 'array' then
    raise exception 'INVALID_TRIP_NODES' using errcode = '22023';
  end if;
  if jsonb_array_length(v_nodes) > 40 then
    raise exception 'TRIP_NODES_TOO_MANY' using errcode = '22023';
  end if;
  if jsonb_typeof(v_check) <> 'object' then
    raise exception 'INVALID_CHECKLIST' using errcode = '22023';
  end if;
  if v_new is not null and v_new !~ '^[a-f0-9]{64}$' then
    raise exception 'INVALID_PIN_HASH' using errcode = '22023';
  end if;
  if v_old is not null and v_old !~ '^[a-f0-9]{64}$' then
    raise exception 'INVALID_PIN_HASH' using errcode = '22023';
  end if;
  if octet_length(v_nodes::text) + octet_length(v_check::text) > 131072 then
    raise exception 'PAYLOAD_TOO_LARGE' using errcode = '22023';
  end if;

  select r.* into v_existing
  from public.aa_rooms r
  where r.room_code = v_code
  for update;

  if not found then
    insert into public.aa_rooms (room_code, trip_nodes, checklist, edit_pin_hash, updated_at)
    values (v_code, v_nodes, v_check, v_new, now());
  else
    v_has := coalesce(v_existing.edit_pin_hash, '') <> '';
    if v_has then
      if v_old is null then
        if v_new is distinct from v_existing.edit_pin_hash then
          raise exception 'ROOM_PIN_REQUIRED' using errcode = 'P0001';
        end if;
      elsif v_old <> v_existing.edit_pin_hash then
        raise exception 'ROOM_PIN_MISMATCH' using errcode = 'P0001';
      end if;
    end if;

    update public.aa_rooms r
    set trip_nodes = v_nodes,
        checklist = v_check,
        edit_pin_hash = v_new,
        updated_at = now()
    where r.room_code = v_code;
  end if;

  return query
  select r.room_code,
         coalesce(r.trip_nodes, '[]'::jsonb),
         coalesce(r.checklist, '{}'::jsonb),
         (coalesce(r.edit_pin_hash, '') <> ''),
         r.updated_at
  from public.aa_rooms r
  where r.room_code = v_code;
end;
$$;

revoke all on function public.aa_room_get(text) from public;
revoke all on function public.aa_room_verify_pin(text, text) from public;
revoke all on function public.aa_room_save(text, jsonb, jsonb, text, text) from public;

grant execute on function public.aa_room_get(text) to anon, authenticated;
grant execute on function public.aa_room_verify_pin(text, text) to anon, authenticated;
grant execute on function public.aa_room_save(text, jsonb, jsonb, text, text) to anon, authenticated;