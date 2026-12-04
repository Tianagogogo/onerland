-- ============================================================
-- ONERLAND 足迹云同步（Supabase 恢复额度后执行一次）
-- 目标：登录用户把本机足迹同步到账号，跨设备可见
-- 说明：
--   1) 只同步文字与评分，不同步任何图片
--   2) 以 (owner_uid, record_id) 为主键，record_id 建议用「showKey::date」稳定键
--   3) RLS 仅允许本人读写；anon 无权限
-- ============================================================

create table if not exists public.user_footprints (
  owner_uid uuid not null default auth.uid(),
  record_id text not null,
  payload jsonb not null default '{}'::jsonb,
  deleted boolean not null default false,
  client_updated_at bigint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (owner_uid, record_id),
  constraint user_footprints_record_id_len check (char_length(record_id) between 1 and 200),
  constraint user_footprints_payload_object check (jsonb_typeof(payload) = 'object'),
  constraint user_footprints_no_inline_image check (payload::text !~* '"data:image/'),
  constraint user_footprints_payload_size check (pg_column_size(payload) < 65536)
);

comment on table public.user_footprints is '登录用户足迹云同步（仅文字/评分，不含图片）';
comment on column public.user_footprints.record_id is '稳定记录键，建议 showKey::date；不要用会变化的本地自增 id';
comment on column public.user_footprints.client_updated_at is '客户端更新时间毫秒值，用于双向合并';
comment on column public.user_footprints.deleted is '删除墓碑，true 时 payload 可为空对象';

alter table public.user_footprints enable row level security;

drop policy if exists user_footprints_owner_all on public.user_footprints;
create policy user_footprints_owner_all on public.user_footprints
for all
to authenticated
using (owner_uid = auth.uid())
with check (owner_uid = auth.uid());

revoke all on public.user_footprints from anon;
grant select, insert, update, delete on public.user_footprints to authenticated;

create index if not exists user_footprints_updated_idx
  on public.user_footprints (owner_uid, updated_at desc);

create or replace function public.touch_user_footprints_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_touch_user_footprints on public.user_footprints;
create trigger trg_touch_user_footprints
before update on public.user_footprints
for each row execute function public.touch_user_footprints_updated_at();

notify pgrst, 'reload schema';
