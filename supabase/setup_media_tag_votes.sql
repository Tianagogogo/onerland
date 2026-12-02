-- ONERLAND · 物料看点标签热门度投票（幂等，可重复执行）
-- 在 Supabase SQL Editor 整段执行本文件。

begin;

create extension if not exists pgcrypto;

create table if not exists public.oner_media_tag_votes (
  id uuid primary key default gen_random_uuid(),
  video_id text not null,
  tag_key text not null,
  voter_hash text not null,
  created_at timestamptz not null default now(),
  constraint oner_media_tag_votes_video_tag_voter_key unique (video_id, tag_key, voter_hash)
);

create index if not exists oner_media_tag_votes_video_idx
  on public.oner_media_tag_votes (video_id);
create index if not exists oner_media_tag_votes_tag_idx
  on public.oner_media_tag_votes (tag_key);

alter table public.oner_media_tag_votes enable row level security;

drop policy if exists "oner_media_tag_votes_public_read" on public.oner_media_tag_votes;
create policy "oner_media_tag_votes_public_read"
  on public.oner_media_tag_votes
  for select
  to anon, authenticated
  using (true);

grant select on public.oner_media_tag_votes to anon, authenticated;
revoke insert, update, delete on public.oner_media_tag_votes from anon, authenticated;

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

create or replace function public.get_media_tag_stats()
returns table (video_id text, tag_key text, vote_count bigint)
language sql
stable
security definer
set search_path = public
as $$
  select v.video_id, v.tag_key, count(*)::bigint as vote_count
  from public.oner_media_tag_votes v
  group by v.video_id, v.tag_key
  order by count(*) desc, v.video_id asc, v.tag_key asc;
$$;

revoke all on function public.toggle_media_tag_vote(text, text, text) from public;
revoke all on function public.get_media_tag_stats() from public;
grant execute on function public.toggle_media_tag_vote(text, text, text) to anon, authenticated;
grant execute on function public.get_media_tag_stats() to anon, authenticated;

commit;
