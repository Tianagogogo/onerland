-- ============================================================
-- 2027-01-01 M01 反馈管理员 RPC 独立修复迁移（只涉及鉴权，不改表/数据）
-- 覆盖历史确认存在 perform 忽略返回值的 5 个完整签名：
--   1) admin_get_feedbacks(text)
--   2) admin_mark_feedback_read(text, text)
--   3) admin_delete_feedback(text, text)
--   4) admin_reply_feedback(text, text, text)
--   5) admin_toggle_feedback_public(text, text, boolean)
-- 语义：
--   - 每个函数入口先执行 public._feedback_admin_ok(p_admin_key) is not true 严格校验。
--   - admin_get_feedbacks 保留 screenshot_url 字段，避免重跑本迁移覆盖独立前向迁移的截图字段修复。
--   - 保留原参数、返回类型 jsonb、业务逻辑及 anon/authenticated GRANT。
--   - 不 drop 函数、不改表、不改历史数据、不扩大权限；可重复执行。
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

create or replace function public.admin_mark_feedback_read(p_id text, p_admin_key text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_id text;
begin
  if public._feedback_admin_ok(p_admin_key) is not true then
    raise exception 'Unauthorized: invalid admin password' using errcode = '28000';
  end if;

  if btrim(coalesce(p_id, '')) = '' then
    raise exception 'missing feedback id' using errcode = '22023';
  end if;

  update public.site_feedback
     set status = 'resolved',
         is_public = coalesce(is_public, is_public_credit, true),
         is_public_credit = coalesce(is_public, is_public_credit, true)
   where id::text = btrim(p_id)
   returning id::text into v_id;

  if v_id is null then
    raise exception 'feedback not found' using errcode = 'P0002';
  end if;

  return jsonb_build_object('ok', true, 'id', v_id, 'status', 'resolved');
end;
$$;

revoke all on function public.admin_mark_feedback_read(text, text) from public, anon, authenticated;
grant execute on function public.admin_mark_feedback_read(text, text) to anon, authenticated;

create or replace function public.admin_delete_feedback(p_id text, p_admin_key text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_id text;
begin
  if public._feedback_admin_ok(p_admin_key) is not true then
    raise exception 'Unauthorized: invalid admin password' using errcode = '28000';
  end if;

  if btrim(coalesce(p_id, '')) = '' then
    raise exception 'missing feedback id' using errcode = '22023';
  end if;

  delete from public.site_feedback
   where id::text = btrim(p_id)
   returning id::text into v_id;

  if v_id is null then
    raise exception 'feedback not found' using errcode = 'P0002';
  end if;

  return jsonb_build_object('ok', true, 'id', v_id);
end;
$$;

revoke all on function public.admin_delete_feedback(text, text) from public, anon, authenticated;
grant execute on function public.admin_delete_feedback(text, text) to anon, authenticated;

create or replace function public.admin_reply_feedback(
  p_id text,
  p_admin_key text,
  p_reply text
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_reply text := btrim(coalesce(p_reply, ''));
  v_id text;
  v_status text;
begin
  if public._feedback_admin_ok(p_admin_key) is not true then
    raise exception 'Unauthorized: invalid admin password' using errcode = '28000';
  end if;

  if btrim(coalesce(p_id, '')) = '' then
    raise exception 'missing feedback id' using errcode = '22023';
  end if;

  if char_length(v_reply) > 2000 then
    raise exception 'feedback reply too long (max 2000)' using errcode = '22023';
  end if;

  update public.site_feedback
     set admin_reply = nullif(v_reply, ''),
         status = case when v_reply = '' then 'new' else 'resolved' end,
         is_public = coalesce(is_public, is_public_credit, true),
         is_public_credit = coalesce(is_public, is_public_credit, true)
   where id::text = btrim(p_id)
   returning id::text, status into v_id, v_status;

  if v_id is null then
    raise exception 'feedback not found' using errcode = 'P0002';
  end if;

  return jsonb_build_object('ok', true, 'id', v_id, 'status', v_status);
end;
$$;

revoke all on function public.admin_reply_feedback(text, text, text) from public, anon, authenticated;
grant execute on function public.admin_reply_feedback(text, text, text) to anon, authenticated;

create or replace function public.admin_toggle_feedback_public(
  p_id text,
  p_admin_key text,
  p_is_public boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_id text;
begin
  if public._feedback_admin_ok(p_admin_key) is not true then
    raise exception 'Unauthorized: invalid admin password' using errcode = '28000';
  end if;

  if btrim(coalesce(p_id, '')) = '' then
    raise exception 'missing feedback id' using errcode = '22023';
  end if;

  update public.site_feedback
     set is_public = coalesce(p_is_public, true),
         is_public_credit = coalesce(p_is_public, true)
   where id::text = btrim(p_id)
   returning id::text into v_id;

  if v_id is null then
    raise exception 'feedback not found' using errcode = 'P0002';
  end if;

  return jsonb_build_object('ok', true, 'id', v_id, 'is_public', coalesce(p_is_public, true));
end;
$$;

revoke all on function public.admin_toggle_feedback_public(text, text, boolean) from public, anon, authenticated;
grant execute on function public.admin_toggle_feedback_public(text, text, boolean) to anon, authenticated;

notify pgrst, 'reload schema';

commit;
