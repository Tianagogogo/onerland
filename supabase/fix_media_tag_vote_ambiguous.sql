-- ============================================================
-- 修复「🔥 看点」标记失败：toggle_media_tag_vote 报
-- column reference "tag_key" is ambiguous (SQLSTATE 42702)
-- 原因：returns table 的 OUT 参数名与表字段同名，PL/pgSQL 解析歧义。
-- 处理：加 #variable_conflict use_column，并全程使用限定别名。
-- 幂等：可重复执行；签名不变，前端无需改动。
-- 执行：Supabase Dashboard → SQL Editor 整段执行。
-- ============================================================

begin;

create or replace function public.toggle_media_tag_vote(
  p_video_id text,
  p_tag_key text,
  p_voter_hash text
)
returns table (tag_key text, vote_count bigint)
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_video_id text := btrim(coalesce(p_video_id, ''));
  v_tag_key  text := btrim(coalesce(p_tag_key, ''));
  v_voter    text := btrim(coalesce(p_voter_hash, ''));
begin
  if v_video_id = '' then
    raise exception 'video_id is required';
  end if;
  if v_tag_key not in ('must', 'highlight', 'funny', 'dining', 'behind', 'heart') then
    raise exception 'invalid tag_key';
  end if;
  if v_voter = '' then
    raise exception 'voter_hash is required';
  end if;

  if exists (
    select 1 from public.oner_media_tag_votes v
    where v.video_id = v_video_id and v.tag_key = v_tag_key and v.voter_hash = v_voter
  ) then
    delete from public.oner_media_tag_votes v
    where v.video_id = v_video_id and v.tag_key = v_tag_key and v.voter_hash = v_voter;
  else
    insert into public.oner_media_tag_votes (video_id, tag_key, voter_hash)
    values (v_video_id, v_tag_key, v_voter)
    on conflict (video_id, tag_key, voter_hash) do nothing;
  end if;

  return query
    select v.tag_key::text, count(*)::bigint
    from public.oner_media_tag_votes v
    where v.video_id = v_video_id
    group by v.tag_key
    order by count(*) desc, v.tag_key asc;
end;
$$;

revoke all on function public.toggle_media_tag_vote(text, text, text) from public;
grant execute on function public.toggle_media_tag_vote(text, text, text) to anon, authenticated;

-- 自检：应返回该测试场次的标签计数（无记录时返回空数组，不报 42702）
select * from public.toggle_media_tag_vote('__selfcheck__', 'must', 'selfcheck0000000000000000000000');
select * from public.toggle_media_tag_vote('__selfcheck__', 'must', 'selfcheck0000000000000000000000');

commit;
