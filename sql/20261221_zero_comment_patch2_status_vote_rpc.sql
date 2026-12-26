-- ============================================================
-- ONERLAND · 零公开留言功能补丁 2/3：现场状态灯投票 upsert RPC
-- 文件：sql/20261221_zero_comment_patch2_status_vote_rpc.sql
-- 前置：20261221_zero_comment_features.sql
-- 说明：仅允许 4 个固定维度 + 固定档位；同一 voter_hash 同场同维度改选走 upsert。
--       聚合读取继续用 get_show_status，不暴露 voter_hash。
-- 幂等：可重复执行。
-- ============================================================

create or replace function public.upsert_show_status_vote(
  p_show_id text,
  p_metric text,
  p_level text,
  p_voter_hash text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_show text := left(trim(coalesce(p_show_id, '')), 120);
  v_metric text := lower(trim(coalesce(p_metric, '')));
  v_level text := lower(trim(coalesce(p_level, '')));
  v_voter text := trim(coalesce(p_voter_hash, ''));
  v_ok boolean := false;
begin
  if v_show = '' then
    raise exception 'INVALID_SHOW_ID' using errcode = '22023';
  end if;
  if v_voter !~ '^[A-Za-z0-9_-]{8,64}$' then
    raise exception 'INVALID_VOTER_HASH' using errcode = '22023';
  end if;

  if (v_metric = 'queue' and v_level in ('smooth', 'medium', 'crowded'))
     or (v_metric = 'locker' and v_level in ('available', 'tight', 'full'))
     or (v_metric = 'merch' and v_level in ('stock', 'low', 'soldout'))
     or (v_metric = 'taxi' and v_level in ('easy', 'queue', 'crowded')) then
    v_ok := true;
  end if;
  if not v_ok then
    raise exception 'INVALID_STATUS_OPTION' using errcode = '22023';
  end if;

  insert into public.show_status_votes (show_id, metric, level, voter_hash, created_at)
  values (v_show, v_metric, v_level, v_voter, now())
  on conflict (show_id, metric, voter_hash)
  do update set level = excluded.level, created_at = now();
end;
$$;

revoke all on function public.upsert_show_status_vote(text, text, text, text) from public;
grant execute on function public.upsert_show_status_vote(text, text, text, text) to anon, authenticated;