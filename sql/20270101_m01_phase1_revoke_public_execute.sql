-- ============================================================
-- 2027-01-01 M01 阶段 1：撤销 13 个 show_demand 管理 RPC 的 PUBLIC EXECUTE
-- 范围：
--   - 仅回收 PUBLIC 的 EXECUTE；不修改 anon / authenticated / owner 权限。
--   - 不修改函数定义、表结构与数据。
--   - 不执行任何 GRANT；service_role 显式授权见独立迁移文件。
-- 注意：
--   - 撤销 PUBLIC 后，service_role 对这 13 个 RPC 的有效 EXECUTE 变为 false
--     （service_role 无角色继承）；若 /api/admin-rpc 使用 service_role 调用，
--     必须另行审批并执行 service_role 显式 GRANT 迁移。
--   - 已在独立测试库验证，生产执行需另行审批。
-- ============================================================

begin;

revoke execute on function public.admin_ban_show_demand_device(text, text, text) from public;
revoke execute on function public.admin_delete_out_item(text, bigint) from public;
revoke execute on function public.admin_delete_show_demand(text, bigint) from public;
revoke execute on function public.admin_list_out_items(text, text, integer) from public;
revoke execute on function public.admin_list_show_demands(text, text, integer) from public;
revoke execute on function public.admin_list_wall_appeals(text) from public;
revoke execute on function public.admin_list_wall_entries(text, text, integer) from public;
revoke execute on function public.admin_resolve_wall_appeal(text, bigint, text, text) from public;
revoke execute on function public.admin_review_out_item(text, bigint, text, text) from public;
revoke execute on function public.admin_review_show_demand(text, bigint, text, text) from public;
revoke execute on function public.admin_review_wall_entry(text, bigint, text, text) from public;
revoke execute on function public.admin_set_show_demand_trial(text, boolean) from public;
revoke execute on function public.admin_unban_show_demand_device(text, text) from public;

notify pgrst, 'reload schema';

commit;
