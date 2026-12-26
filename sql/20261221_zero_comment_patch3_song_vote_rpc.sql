-- ============================================================
-- ONERLAND · 零公开留言功能补丁 3/3：想听歌单投票切换 RPC
-- 文件：sql/20261221_zero_comment_patch3_song_vote_rpc.sql
-- 前置：20261221_zero_comment_features.sql
-- 说明：白名单不再硬编码，改由 public.show_song_catalog（由 assets/setlists.json 同步生成）校验；
--       同一 voter_hash 同场只保留 1 首：点同一首=取消，点另一首=改票（先删旧票再写新票）。
--       聚合读取继续用 get_show_song_votes，不暴露 voter_hash。
-- 幂等：可重复执行。
-- ============================================================

create or replace function public.toggle_show_song_vote(
  p_show_id text,
  p_song_key text,
  p_voter_hash text
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_show text := left(trim(coalesce(p_show_id, '')), 120);
  v_song text := lower(trim(coalesce(p_song_key, '')));
  v_voter text := trim(coalesce(p_voter_hash, ''));
  v_existing integer := 0;
begin
  if v_show = '' then
    raise exception 'INVALID_SHOW_ID' using errcode = '22023';
  end if;
  if v_voter !~ '^[A-Za-z0-9_-]{8,64}$' then
    raise exception 'INVALID_VOTER_HASH' using errcode = '22023';
  end if;
  if v_song !~ '^song_[0-9a-f]{8}$' then
    raise exception 'INVALID_SONG_KEY' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.show_song_catalog c
    where c.song_key = v_song and c.active = true
  ) then
    raise exception 'INVALID_SONG_KEY' using errcode = '22023';
  end if;

  select count(*) into v_existing
  from public.show_song_votes
  where show_id = v_show and song_key = v_song and voter_hash = v_voter;

  if v_existing > 0 then
    delete from public.show_song_votes
    where show_id = v_show and song_key = v_song and voter_hash = v_voter;
    return false;
  end if;

  delete from public.show_song_votes
  where show_id = v_show and voter_hash = v_voter;

  insert into public.show_song_votes (show_id, song_key, voter_hash, created_at)
  values (v_show, v_song, v_voter, now())
  on conflict (show_id, song_key, voter_hash)
  do update set created_at = now();

  return true;
end;
$$;

revoke all on function public.toggle_show_song_vote(text, text, text) from public;
grant execute on function public.toggle_show_song_vote(text, text, text) to anon, authenticated;