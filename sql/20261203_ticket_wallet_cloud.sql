-- 🎟️ 票夹云同步：登录用户把票夹（文字字段）存到云端，手机电脑共用同一份
-- 说明：
--   1. 只存文字字段（场次、平台、座位、票价、状态），截图/票根图仍只留在本机，避免图片出站流量
--   2. 以 (owner_uid, record_id) 为主键，同一场同一张票在两台设备上不会重复
--   3. deleted 为墓碑标记：一台设备删除后，另一台同步时也会删掉，不会“复活”
--   4. client_updated_at 是客户端时间戳（毫秒），用于判定哪边更新，避免旧数据覆盖新数据
--   5. 未登录访客完全没有权限，票夹继续纯本机运行

create table if not exists public.user_ticket_wallets (
  owner_uid uuid not null default auth.uid(),
  record_id text not null,
  payload jsonb not null default '{}'::jsonb,
  deleted boolean not null default false,
  client_updated_at bigint not null default 0,
  updated_at timestamptz not null default now(),
  primary key (owner_uid, record_id)
);

comment on table public.user_ticket_wallets is '登录用户票夹云同步（仅文字字段，不含图片）';

alter table public.user_ticket_wallets enable row level security;

-- 只允许本人读写本人的行
drop policy if exists user_ticket_wallets_owner_all on public.user_ticket_wallets;
create policy user_ticket_wallets_owner_all on public.user_ticket_wallets
  for all
  using (owner_uid = auth.uid())
  with check (owner_uid = auth.uid());

-- 干净授权：匿名角色一律不给权限
revoke all on public.user_ticket_wallets from anon;
grant select, insert, update, delete on public.user_ticket_wallets to authenticated;

-- 同步查询走 (owner_uid) 前缀索引即可，主键已覆盖；补充 updated_at 便于排查
create index if not exists user_ticket_wallets_updated_idx
  on public.user_ticket_wallets (owner_uid, updated_at desc);

-- updated_at 自动维护
create or replace function public.touch_user_ticket_wallets()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_touch_user_ticket_wallets on public.user_ticket_wallets;
create trigger trg_touch_user_ticket_wallets
  before update on public.user_ticket_wallets
  for each row execute function public.touch_user_ticket_wallets();
