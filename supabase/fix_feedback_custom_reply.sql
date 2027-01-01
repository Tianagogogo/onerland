-- ============================================================
-- 反馈支持「管理员自定义回复」
-- 原 admin_reply_feedback 只允许两句预设文案；改为允许最多 500 字自由回复。
-- 签名不变，前端调用无需改动；执行一次即可，可重复执行。
-- 执行：Supabase Dashboard → SQL Editor 整段执行。
-- ============================================================
begin;

drop function if exists public.admin_reply_feedback(text, text, text);
drop function if exists public.admin_reply_feedback(uuid, text, text);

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

  if char_length(v_reply) > 500 then
    raise exception 'feedback reply too long (max 500)' using errcode = '22023';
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

commit;
