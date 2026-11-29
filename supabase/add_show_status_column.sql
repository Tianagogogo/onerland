-- 演出状态字段（增量脚本，可重复执行）
-- 说明：ONERLAND 的演出 / 往日档案统一存放在 public.tickets 表。
-- scheduled = 正常举行（默认），canceled = 已取消，postponed = 已延期。

alter table public.tickets
  add column if not exists status text not null default 'scheduled';

-- 兼容历史脏值：先归一化再挂约束
update public.tickets
   set status = 'scheduled'
 where status is null
    or status not in ('scheduled', 'canceled', 'postponed');

alter table public.tickets
  drop constraint if exists tickets_status_check;

alter table public.tickets
  add constraint tickets_status_check
  check (status in ('scheduled', 'canceled', 'postponed'));

create index if not exists tickets_status_idx on public.tickets (status);

comment on column public.tickets.status is '演出状态：scheduled 正常举行 / canceled 已取消 / postponed 已延期';

-- 匿名只读端需要能读到该列（若项目使用表级 SELECT 授权，本句可安全跳过）
grant select (status) on public.tickets to anon, authenticated;
