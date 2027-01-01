-- ============================================================
-- 2027-01-01 M01 管理员认证绕过修复（只涉及鉴权，不改表/数据）
-- 适用范围：换票拼房 / 出物 / 举报墙的 _show_demand_admin_ok、
--           _show_demand_gate、_show_out_gate。
-- 语义：
--   - 管理 RPC：无论 trial_open 是什么，都必须通过正确管理员口令。
--   - 公开 RPC：trial_open=true 保留访客试用；trial_open=false 必须正确口令。
-- 可重复执行；执行后通知 PostgREST 重载 schema 缓存。
-- ============================================================

begin;

create or replace function public._show_demand_admin_ok(p_admin_key text)
returns boolean
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  if public._feedback_admin_ok(p_admin_key) is not true then
    raise exception 'Unauthorized: invalid admin password' using errcode = '42501';
  end if;
  return true;
end $$;

revoke all on function public._show_demand_admin_ok(text) from public, anon, authenticated;

create or replace function public._show_demand_gate(p_admin_key text)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_open boolean := false;
begin
  select coalesce(trial_open, false) into v_open from public.show_demand_settings where id = 1;
  if v_open then return; end if;
  if public._feedback_admin_ok(p_admin_key) is not true then
    raise exception '换票拼房管理员试用中，暂未对访客开放' using errcode = '42501';
  end if;
end $$;

revoke all on function public._show_demand_gate(text) from public, anon, authenticated;

create or replace function public._show_out_gate(p_admin_key text)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_open boolean := false;
begin
  select coalesce(trial_open, false) into v_open from public.show_demand_settings where id = 1;
  if v_open then return; end if;
  if public._feedback_admin_ok(p_admin_key) is not true then
    raise exception '出物 / 举报墙管理员试用中，暂未对访客开放' using errcode = '42501';
  end if;
end $$;

revoke all on function public._show_out_gate(text) from public, anon, authenticated;

notify pgrst, 'reload schema';

commit;
