-- ============================================================
-- 2027-01-01 M01 /api/admin-rpc 代理前置授权（设计稿，尚未执行）
-- 范围：
--   - 仅为 18 个管理 RPC 显式授予 service_role EXECUTE。
--   - 不回收 anon / authenticated 权限，不改函数定义、表与数据。
--   - 不新增 PUBLIC 权限。
-- 依赖：
--   - M01 阶段 1 已执行（13 个 show_demand 管理 RPC 已撤销 PUBLIC）；
--   - 5 个反馈管理 RPC 已不含 PUBLIC。
--   - service_role 无角色继承，必须显式 GRANT 才能在代理中以 service_role 调用。
-- 注意：
--   - 18 个 RPC 现有守卫仍要求 p_admin_key；代理调用时须传入有效管理员口令，
--     且日志不得输出口令或完整请求体。
--   - 本文件尚未在测试库或生产执行；生产执行需另行审批。
-- ============================================================

begin;

grant execute on function public.admin_get_feedbacks(text) to service_role;
grant execute on function public.admin_mark_feedback_read(text, text) to service_role;
grant execute on function public.admin_delete_feedback(text, text) to service_role;
grant execute on function public.admin_reply_feedback(text, text, text) to service_role;
grant execute on function public.admin_toggle_feedback_public(text, text, boolean) to service_role;

grant execute on function public.admin_list_show_demands(text, text, integer) to service_role;
grant execute on function public.admin_review_show_demand(text, bigint, text, text) to service_role;
grant execute on function public.admin_delete_show_demand(text, bigint) to service_role;
grant execute on function public.admin_ban_show_demand_device(text, text, text) to service_role;
grant execute on function public.admin_unban_show_demand_device(text, text) to service_role;
grant execute on function public.admin_set_show_demand_trial(text, boolean) to service_role;
grant execute on function public.admin_list_out_items(text, text, integer) to service_role;
grant execute on function public.admin_review_out_item(text, bigint, text, text) to service_role;
grant execute on function public.admin_delete_out_item(text, bigint) to service_role;
grant execute on function public.admin_list_wall_entries(text, text, integer) to service_role;
grant execute on function public.admin_review_wall_entry(text, bigint, text, text) to service_role;
grant execute on function public.admin_list_wall_appeals(text) to service_role;
grant execute on function public.admin_resolve_wall_appeal(text, bigint, text, text) to service_role;

notify pgrst, 'reload schema';

commit;
