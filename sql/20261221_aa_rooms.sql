-- ============================================================
-- ONERLAND · 多人 AA 免登录共享账本（预备表结构）
-- 文件：sql/20261221_aa_rooms.sql
-- 说明：当前纯工具模式保持 AA_CLOUD_SYNC_ENABLED = false，不发起任何
--       Supabase 请求；本文件供云端额度恢复后由管理员手动执行。
-- 风格：轻量单表、不强制登录、仅凭 6 位房间短码定位单条记录。
-- ============================================================

create table if not exists public.aa_rooms (
  room_code   text primary key
              check (room_code ~ '^[A-Z0-9]{6}$'),
  title       text not null default 'AA 账本'
              check (char_length(title) between 1 and 60),
  data        jsonb not null default '{"members":[],"expenses":[]}'::jsonb,
  allow_edit  boolean not null default true,
  edit_pin    text,
  owner_id    uuid,
  updated_at  timestamptz not null default now()
);

comment on table public.aa_rooms is
  '多人 AA 免登录共享账本临时表：一条记录对应一个 6 位房间短码，不保存真名/手机号等敏感身份信息。';

comment on column public.aa_rooms.room_code is
  '6 位随机房间短码（大写字母与数字，作为主键与唯一访问凭据）。';

comment on column public.aa_rooms.title is
  '账本标题（例如：某站巡演 AA、聚餐 AA）。';

comment on column public.aa_rooms.data is
  '成员与消费明细 JSONB（建议结构：{"members":[],"expenses":[],"currency":"CNY"}）。'
  ' 注意限制单条体积：客户端建议 members 不超过 30 人、expenses 控制在合理条数，'
  ' 整条 data 控制在约 128KB 以内；后续 RPC 可增加 pg_column_size(data) <= 131072 校验，防止 JSON 膨胀。';

comment on column public.aa_rooms.allow_edit is
  '是否允许凭短码的成员补账：false 表示仅查看，true 表示允许成员补账（如有 edit_pin 仍需校验口令）。';

comment on column public.aa_rooms.edit_pin is
  '可选的 4 位编辑口令的哈希或校验字段（严禁明文存储；建议由 RPC 在服务端校验，不直接返回客户端）。';

comment on column public.aa_rooms.owner_id is
  '可选的已登录用户 UUID，仅供登录用户绑定账号后找回自己的临时账本；免登录创建时可为空。';

comment on column public.aa_rooms.updated_at is
  '最近更新时间；可用于定期清理超过 90 天未更新的临时账本。';

-- 便于后续按更新时间清理过期房间
create index if not exists aa_rooms_updated_at_idx
  on public.aa_rooms (updated_at);

-- 开启行级安全（RLS）。默认拒绝所有匿名/普通角色访问；
-- 注意：仅开启 RLS 但不创建宽松策略，才不会出现匿名遍历全表。
alter table public.aa_rooms enable row level security;

-- ============================================================
-- RLS 与访问控制说明（后续打通云端时务必遵守）
-- ============================================================
-- 1. 禁止匿名遍历列表：严禁对 anon / authenticated 开放无条件 SELECT
--    （例如禁止 `create policy ... for select using (true)`），也禁止提供
--    返回全表/范围列表的公开接口。客户端 SDK 的 `.select()` 即使不写过滤
--    条件也可能被改写，因此安全边界必须落在 RLS/RPC，而不是仅靠前端加 where。
--
-- 2. 后续打通时，仅允许凭准确的 6 位 room_code 读写单条记录：
--    - 推荐通过 security definer RPC（如 aa_room_get(p_room_code text)、
--      aa_room_upsert(...)）做服务端校验，校验短码格式与房间是否存在；
--    - 若使用直接 REST/RPC 访问，RLS 策略也必须强制「请求携带的短码
--      = room_code 列值」，例如从请求头/自定义 claim/函数参数读取短码并在
--      using / with check 中比较，不能只放行 `true`；
--    - allow_edit = false 时服务端拒绝补账写入；若设置了 edit_pin，
--      写入前在服务端校验哈希/校验字段，禁止把 edit_pin 返回给前端。
--
-- 3. 可定期清理超过 90 天未更新的临时账本（例如 pg_cron 定时或手动执行）：
--    delete from public.aa_rooms
--    where updated_at < now() - interval '90 days';
--
-- 4. 数据最小化：仅保存代号/昵称与 AA 消费明细，不采集真名、手机号、
--    支付账号等敏感信息；后续如需增加配额限制，可在 RPC 中限制单条体积与
--    单 IP 创建频率。
-- ============================================================