-- ============================================================
-- 2026-12-03 搭子帖子归属改造：device_id → auth.uid()（含 7 天认领窗口）
-- 执行顺序：整段执行一次即可。前端已做兼容，先跑 SQL 或先发前端都不会白屏。
-- ============================================================

-- ---------- 1. 归属字段 ----------
alter table public.concert_buddies add column if not exists owner_uid uuid;
alter table public.concert_buddies alter column owner_uid set default auth.uid();

create index if not exists concert_buddies_owner_uid_idx
  on public.concert_buddies (owner_uid);

-- ---------- 2. 改/删：只认 owner_uid，不再认 device_id ----------
do $$
declare p record;
begin
  for p in
    select policyname from pg_policies
     where schemaname = 'public'
       and tablename = 'concert_buddies'
       and cmd in ('UPDATE', 'DELETE')
  loop
    execute format('drop policy %I on public.concert_buddies', p.policyname);
  end loop;
end $$;

create policy "concert_buddies_update_owner"
  on public.concert_buddies for update to anon, authenticated
  using (owner_uid is not null and owner_uid = auth.uid())
  with check (owner_uid = auth.uid());

create policy "concert_buddies_delete_owner"
  on public.concert_buddies for delete to anon, authenticated
  using (owner_uid is not null and owner_uid = auth.uid());

-- ---------- 3. 公开视图补 is_claimed ----------
create or replace view public.concert_buddies_public as
select id, event_id, device_id, nickname, fandom_type, member_tags, need_tags,
       status, created_at,
       (owner_uid is not null) as is_claimed
  from public.concert_buddies;

grant select on public.concert_buddies_public to anon, authenticated;
grant select (id, event_id, device_id, nickname, fandom_type, member_tags,
              need_tags, status, created_at)
  on public.concert_buddies to anon, authenticated;

-- ---------- 4. 7 天认领窗口 ----------
create or replace function public.claim_buddy_owner(p_buddy_id text, p_device_id text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    return false;
  end if;

  update public.concert_buddies
     set owner_uid = auth.uid()
   where id::text = p_buddy_id
     and owner_uid is null
     and device_id = p_device_id
     and created_at > now() - interval '7 days';

  return found;
end;
$$;

grant execute on function public.claim_buddy_owner(text, text) to anon, authenticated;

-- ---------- 5. 申请同意：优先 owner_uid，兼容未认领旧帖 ----------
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
    select 1 from public.concert_buddies cb
     where cb.id::text = p_buddy_id
       and (
         (cb.owner_uid is not null and cb.owner_uid = auth.uid())
         or (cb.owner_uid is null and cb.device_id = p_owner_device_id)
       )
  ) then
    return false;
  end if;

  update public.buddy_requests
     set status = 'accepted'
   where id::text = p_request_id and buddy_id::text = p_buddy_id;

  return found;
end;
$$;

grant execute on function public.accept_buddy_request(text, text, text) to anon, authenticated;
