-- ============================================================
-- 2026-12-03 暴露面收紧 · 补丁
-- 问题：线上 buddy_requests.buddy_id 实际是 text，而函数参数写成 uuid，
--       触发 42883 operator does not exist: text = uuid。
-- 处理：参数统一改 text，函数内部一律用 ::text 比较。
-- 用法：整段在 Supabase SQL Editor 执行。
-- ============================================================

drop function if exists public.get_buddy_contact(uuid, text);
drop function if exists public.list_buddy_requests(uuid, text);
drop function if exists public.get_my_buddy_request(uuid, text);
drop function if exists public.accept_buddy_request(uuid, uuid, text);

-- ---------- 取联系方式：必须存在 accepted 申请 ----------
create or replace function public.get_buddy_contact(p_buddy_id text, p_device_id text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare v_contact text;
begin
  if p_buddy_id is null or btrim(p_buddy_id) = '' then return ''; end if;
  if p_device_id is null or btrim(p_device_id) = '' then return ''; end if;

  if not exists (
    select 1 from public.buddy_requests
     where buddy_id::text = p_buddy_id
       and sender_device_id = p_device_id
       and status = 'accepted'
  ) then
    return '';
  end if;

  select coalesce(contact_info, '') into v_contact
    from public.concert_buddies where id::text = p_buddy_id;
  return coalesce(v_contact, '');
end;
$$;

-- ---------- 发布者拉取收到的申请 ----------
create or replace function public.list_buddy_requests(p_buddy_id text, p_owner_device_id text)
returns table (
  id uuid, buddy_id text, note text, contact text, contact_type text,
  sender_device_id text, sender_contact text, sender_nickname text,
  status text, created_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (
    select 1 from public.concert_buddies
     where id::text = p_buddy_id and device_id = p_owner_device_id
  ) then
    return;
  end if;

  return query
    select r.id, r.buddy_id::text, r.note, r.contact, r.contact_type,
           r.sender_device_id, r.sender_contact, r.sender_nickname,
           r.status, r.created_at
      from public.buddy_requests r
     where r.buddy_id::text = p_buddy_id
     order by r.created_at desc
     limit 30;
end;
$$;

-- ---------- 申请者查自己那条 ----------
create or replace function public.get_my_buddy_request(p_buddy_id text, p_device_id text)
returns table (
  id uuid, buddy_id text, note text, contact text, contact_type text,
  sender_device_id text, sender_contact text, sender_nickname text,
  status text, created_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
begin
  return query
    select r.id, r.buddy_id::text, r.note, r.contact, r.contact_type,
           r.sender_device_id, r.sender_contact, r.sender_nickname,
           r.status, r.created_at
      from public.buddy_requests r
     where r.buddy_id::text = p_buddy_id
       and r.sender_device_id = p_device_id
     order by r.created_at desc
     limit 1;
end;
$$;

-- ---------- 发布者同意申请（校验归属） ----------
create or replace function public.accept_buddy_request(
  p_request_id text, p_buddy_id text, p_owner_device_id text
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (
    select 1 from public.concert_buddies
     where id::text = p_buddy_id and device_id = p_owner_device_id
  ) then
    return false;
  end if;

  update public.buddy_requests
     set status = 'accepted'
   where id::text = p_request_id and buddy_id::text = p_buddy_id;

  return found;
end;
$$;

grant execute on function public.get_buddy_contact(text, text) to anon, authenticated;
grant execute on function public.list_buddy_requests(text, text) to anon, authenticated;
grant execute on function public.get_my_buddy_request(text, text) to anon, authenticated;
grant execute on function public.accept_buddy_request(text, text, text) to anon, authenticated;

-- ---------- 列级授权：发布搭子后要回读 id，但不能碰 contact_info ----------
grant select (id, event_id, device_id, nickname, fandom_type, member_tags,
              need_tags, status, created_at)
  on public.concert_buddies to anon, authenticated;

-- buddy_requests 保持整表不可读（前端提交已改为 return=minimal，不回读）

