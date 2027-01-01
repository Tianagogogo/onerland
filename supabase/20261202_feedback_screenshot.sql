-- ============================================================
-- 🖼️ 反馈箱支持附带截图（仅管理员可见，访客仅可 INSERT）
-- 可重复执行，不影响历史反馈数据
-- ============================================================
alter table public.site_feedback
  add column if not exists screenshot_url text;

-- 放行 screenshot_url（压缩后 Base64 或图片链接，限制 ≤ 260KB）
drop policy if exists site_feedback_insert_only on public.site_feedback;
create policy site_feedback_insert_only on public.site_feedback
  for insert to anon, authenticated
  with check (
    char_length(btrim(content)) between 1 and 500
    and category in ('bug', 'idea', 'info')
    and coalesce(char_length(nickname), 0) <= 30
    and coalesce(char_length(submitter_nickname), 0) <= 16
    and coalesce(char_length(page_url), 0) <= 200
    and coalesce(char_length(screenshot_url), 0) <= 260000
    and status = 'new'
  );

-- 更新管理员读取反馈箱 RPC，返回 screenshot_url
drop function if exists public.admin_get_feedbacks(text);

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
