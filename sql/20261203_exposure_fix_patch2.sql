-- ============================================================
-- 2026-12-03 暴露面收紧 · 补丁 2
-- 问题：list_buddy_requests 里 RETURNS TABLE(id ...) 的输出列名与
--       concert_buddies.id 冲突，报 42702 column reference "id" is ambiguous。
-- 处理：归属校验的列全部加表名限定。
-- 用法：整段执行一次即可。
-- ============================================================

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
    select 1 from public.concert_buddies cb
     where cb.id::text = p_buddy_id
       and cb.device_id = p_owner_device_id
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

grant execute on function public.list_buddy_requests(text, text) to anon, authenticated;
