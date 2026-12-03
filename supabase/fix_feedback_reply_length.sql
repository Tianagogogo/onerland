-- 反馈站长回复：上限 500 → 2000 字
-- 背景：访客反馈往往需要逐条解释，500 字常常写不下；
-- 前端已同步加长输入框并实时计数，这里只放宽后端校验。
-- 签名不变，前端无需改动；可重复执行。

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
as $feedback_reply$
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
$feedback_reply$;

revoke all on function public.admin_reply_feedback(text, text, text) from public, anon, authenticated;
grant execute on function public.admin_reply_feedback(text, text, text) to anon, authenticated;

commit;
