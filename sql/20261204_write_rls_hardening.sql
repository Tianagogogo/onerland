-- ============================================================
-- 2026-12-04 P2.1 写操作 RLS 二次拦截加固（幂等可重复执行）
-- 覆盖：concert_buddies / buddy_requests / ticket_proofs
-- 原则：未登录（anon / auth.uid() is null）禁止写入，登录态（authenticated）放行；
--       保留现有公开只读（SELECT）策略不变。
-- ============================================================

-- 1) concert_buddies：禁止匿名 INSERT，要求 authenticated + auth.uid() is not null
do $$
declare p record;
begin
  if to_regclass('public.concert_buddies') is not null then
    execute 'alter table public.concert_buddies enable row level security';
    for p in
      select policyname from pg_policies
       where schemaname = 'public'
         and tablename = 'concert_buddies'
         and cmd = 'INSERT'
    loop
      execute format('drop policy %I on public.concert_buddies', p.policyname);
    end loop;
    execute $pol$
      create policy "concert_buddies_insert_authenticated"
        on public.concert_buddies for insert to authenticated
        with check (auth.uid() is not null)
    $pol$;
  end if;
end $$;

-- 2) buddy_requests：禁止匿名 INSERT，要求 authenticated + auth.uid() is not null
do $$
declare p record;
begin
  if to_regclass('public.buddy_requests') is not null then
    execute 'alter table public.buddy_requests enable row level security';
    for p in
      select policyname from pg_policies
       where schemaname = 'public'
         and tablename = 'buddy_requests'
         and cmd = 'INSERT'
    loop
      execute format('drop policy %I on public.buddy_requests', p.policyname);
    end loop;
    execute $pol$
      create policy "buddy_requests_insert_authenticated"
        on public.buddy_requests for insert to authenticated
        with check (auth.uid() is not null)
    $pol$;
  end if;
end $$;

-- 3) ticket_proofs：禁止匿名 INSERT，要求 authenticated + auth.uid() is not null
do $$
declare p record;
begin
  if to_regclass('public.ticket_proofs') is not null then
    execute 'alter table public.ticket_proofs enable row level security';
    for p in
      select policyname from pg_policies
       where schemaname = 'public'
         and tablename = 'ticket_proofs'
         and cmd = 'INSERT'
    loop
      execute format('drop policy %I on public.ticket_proofs', p.policyname);
    end loop;
    execute $pol$
      create policy "ticket_proofs_insert_authenticated"
        on public.ticket_proofs for insert to authenticated
        with check (auth.uid() is not null)
    $pol$;
  end if;
end $$;
