-- ============================================================
-- 2026-12-03 公开数据暴露面收紧
-- 背景：anon key 在前端公开，任何人对 Supabase REST 的访问等价于“匿名用户”。
--       实测发现 concert_buddies.contact_info、buddy_requests 全表、
--       show_security_votes 裸表均可被匿名批量读取。
-- 用法：分阶段执行。阶段一可立即执行且不需要改前端；
--       阶段二需要同步修改 js/store.js 后才能执行，否则相关功能会 401。
-- ============================================================


-- ============================================================
-- 阶段一：立即止血（不改前端，安全可执行）
-- ============================================================

-- 1. 安检投票：前端本来就走 RPC（security definer），裸表权限收掉不影响功能
drop policy if exists "show_security_votes read"   on public.show_security_votes;
drop policy if exists "show_security_votes insert" on public.show_security_votes;
drop policy if exists "show_security_votes delete" on public.show_security_votes;
revoke select, insert, update, delete on public.show_security_votes from anon, authenticated;

-- 2. 搭子申请：禁止匿名改状态 / 删除（同意操作改走阶段二的 RPC）
--    注意：执行后 acceptBuddyRequest 的 PATCH 会失败，需先上线阶段二前端
-- drop policy if exists "buddy_requests_update_anon" on public.buddy_requests;
-- revoke update, delete on public.buddy_requests from anon, authenticated;


-- ============================================================
-- 阶段二：配合前端改造后执行
-- ============================================================

-- ---------- 2.1 搭子主表：views 去掉 contact_info，联系方式改按需 RPC 取 ----------
create or replace view public.concert_buddies_public as
select id, event_id, device_id, nickname, fandom_type, member_tags, need_tags, status, created_at
  from public.concert_buddies;

grant select on public.concert_buddies_public to anon, authenticated;

-- 撤销对原表的匿名读取，只留视图
revoke select on public.concert_buddies from anon, authenticated;

-- 取联系方式：必须存在一条 accepted 申请，且申请人是当前设备
create or replace function public.get_buddy_contact(p_buddy_id uuid, p_device_id text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare v_contact text;
begin
  if p_device_id is null or btrim(p_device_id) = '' then return ''; end if;

  if not exists (
    select 1 from public.buddy_requests
     where buddy_id = p_buddy_id
       and sender_device_id = p_device_id
       and status = 'accepted'
  ) then
    return '';
  end if;

  select coalesce(contact_info, '') into v_contact
    from public.concert_buddies where id = p_buddy_id;
  return coalesce(v_contact, '');
end;
$$;

grant execute on function public.get_buddy_contact(uuid, text) to anon, authenticated;

-- ---------- 2.2 搭子申请：读 / 改 全部走 RPC ----------
revoke select, update, delete on public.buddy_requests from anon, authenticated;

-- 发布者拉取自己收到的申请（校验 concert_buddies.device_id）
create or replace function public.list_buddy_requests(p_buddy_id uuid, p_owner_device_id text)
returns table (
  id uuid, buddy_id uuid, note text, contact text, contact_type text,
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
     where concert_buddies.id = p_buddy_id and device_id = p_owner_device_id
  ) then
    return;
  end if;

  return query
    select r.id, r.buddy_id, r.note, r.contact, r.contact_type,
           r.sender_device_id, r.sender_contact, r.sender_nickname,
           r.status, r.created_at
      from public.buddy_requests r
     where r.buddy_id = p_buddy_id
     order by r.created_at desc
     limit 30;
end;
$$;

-- 申请者查自己那条
create or replace function public.get_my_buddy_request(p_buddy_id uuid, p_device_id text)
returns table (
  id uuid, buddy_id uuid, note text, contact text, contact_type text,
  sender_device_id text, sender_contact text, sender_nickname text,
  status text, created_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
begin
  return query
    select r.id, r.buddy_id, r.note, r.contact, r.contact_type,
           r.sender_device_id, r.sender_contact, r.sender_nickname,
           r.status, r.created_at
      from public.buddy_requests r
     where r.buddy_id = p_buddy_id
       and r.sender_device_id = p_device_id
     order by r.created_at desc
     limit 1;
end;
$$;

-- 发布者同意申请（校验归属，避免匿名改他人状态）
create or replace function public.accept_buddy_request(
  p_request_id uuid, p_buddy_id uuid, p_owner_device_id text
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (
    select 1 from public.concert_buddies
     where concert_buddies.id = p_buddy_id and device_id = p_owner_device_id
  ) then
    return false;
  end if;

  update public.buddy_requests
     set status = 'accepted'
   where id = p_request_id and buddy_id = p_buddy_id;

  return found;
end;
$$;

grant execute on function public.list_buddy_requests(uuid, text) to anon, authenticated;
grant execute on function public.get_my_buddy_request(uuid, text) to anon, authenticated;
grant execute on function public.accept_buddy_request(uuid, uuid, text) to anon, authenticated;


-- ============================================================
-- 自检：执行后应全部返回 401（除 concert_buddies_public 视图）
-- ============================================================
-- select * from public.concert_buddies limit 1;            -- 应拒绝
-- select * from public.concert_buddies_public limit 1;     -- 应放行
-- select * from public.buddy_requests limit 1;             -- 应拒绝
-- select * from public.show_security_votes limit 1;        -- 应拒绝
