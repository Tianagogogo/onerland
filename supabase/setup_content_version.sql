-- ONERLAND · 内容版本号（让访客回访时不必重复拉整张演出列表）
-- 原理：tickets 表有任何增删改，版本号 +1；前端先查版本号（约 200 字节），
--       版本没变就直接用本地缓存，变了才重新拉列表。
-- 幂等，可重复执行。

begin;

-- 1) 版本表
create table if not exists public.oner_site_meta (
  key        text primary key,
  value      bigint not null default 0,
  updated_at timestamptz not null default now()
);

insert into public.oner_site_meta (key, value)
values ('tickets_version', 1)
on conflict (key) do nothing;

-- 2) 版本自增（statement 级触发，批量写也只 +1）
create or replace function public.oner_bump_tickets_version()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.oner_site_meta (key, value, updated_at)
  values ('tickets_version', 1, now())
  on conflict (key) do update
    set value = public.oner_site_meta.value + 1,
        updated_at = now();
  return null;
end;
$$;

drop trigger if exists trg_tickets_version on public.tickets;
create trigger trg_tickets_version
after insert or update or delete on public.tickets
for each statement execute function public.oner_bump_tickets_version();

-- 3) 只读版本接口（匿名可调用）
create or replace function public.oner_content_version()
returns bigint
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select value from public.oner_site_meta where key = 'tickets_version'), 0);
$$;

grant execute on function public.oner_content_version() to anon, authenticated;

-- 4) 表本身不给匿名直接访问
revoke all on public.oner_site_meta from anon, authenticated;

notify pgrst, 'reload schema';

commit;
