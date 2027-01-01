-- ============================================================
-- 2027-01-01 M01 反馈截图字段回归修复（独立前向迁移，仅设计稿，尚未执行）
-- 回归：
--   M01 反馈管理员认证修复（sql/20270101_m01_feedback_admin_auth_fix.sql）
--   重定义 admin_get_feedbacks(text) 时漏掉了 screenshot_url 列，
--   导致管理员反馈箱无法读取访客随反馈提交的截图。
-- 设计：
--   - 仅重定义 public.admin_get_feedbacks(text)，不改表、不改数据、不改其他 4 个反馈 RPC。
--   - 保留 M01 严格鉴权：public._feedback_admin_ok(p_admin_key) is not true 时抛 28000。
--   - 返回字段与当前 M01 修复版（sql/20270101_m01_feedback_admin_auth_fix.sql）完全一致，均包含 screenshot_url；
--     本文件保留为独立前向迁移，确保旧顺序重跑或历史库升级后仍恢复 screenshot_url。
--   - 不改 anon/authenticated GRANT，不新增 PUBLIC/GRANT，保持现有 ACL。
--   - 独立于阶段 1 的 show_demand PUBLIC 回收迁移；可重复执行。
-- 依赖：
--   - public.site_feedback.screenshot_url 列已存在（supabase/20261202_feedback_screenshot.sql）。
--   - public._feedback_admin_ok(text) 已是严格校验版本（M01 反馈认证修复基线）。
-- 说明：
--   - 本文件为待审批的前向迁移；尚未在任何数据库执行。
--   - 执行前应在测试库先做只读结构核对，并按授权顺序执行。
-- ============================================================

begin;

create or replace function public.admin_get_feedbacks(p_admin_key text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_items jsonb := '[]'::jsonb;
begin
  if public._feedback_admin_ok(p_admin_key) is not true then
    raise exception 'Unauthorized: invalid admin password' using errcode = '28000';
  end if;

  select coalesce(jsonb_agg(to_jsonb(f) order by f.created_at desc nulls last), '[]'::jsonb)
    into v_items
    from (
      select
        id,
        created_at,
        coalesce(nullif(btrim(category), ''), 'bug') as category,
        coalesce(content, '') as content,
        coalesce(nullif(btrim(submitter_nickname), ''), nullif(btrim(nickname), ''), '匿名访客') as nickname,
        submitter_nickname,
        page_url,
        coalesce(nullif(btrim(status), ''), 'new') as status,
        admin_reply,
        coalesce(is_public, is_public_credit, true) as is_public,
        screenshot_url
      from public.site_feedback
      order by created_at desc nulls last
      limit 500
    ) f;

  return v_items;
end;
$$;

revoke all on function public.admin_get_feedbacks(text) from public, anon, authenticated;
grant execute on function public.admin_get_feedbacks(text) to anon, authenticated;

notify pgrst, 'reload schema';

commit;
