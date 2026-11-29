-- ONERLAND · 应援词全站难度星级（幂等，可重复执行）
-- 在 Supabase SQL Editor 整段执行本文件。

begin;

create extension if not exists pgcrypto;

create table if not exists public.oner_fanchant_ratings (
  id uuid primary key default gen_random_uuid(),
  fanchant_id text not null,
  voter_hash text not null,
  score int not null check (score between 1 and 5),
  updated_at timestamptz not null default now(),
  constraint oner_fanchant_ratings_fanchant_voter_key unique (fanchant_id, voter_hash)
);

create index if not exists oner_fanchant_ratings_fanchant_idx
  on public.oner_fanchant_ratings (fanchant_id);

alter table public.oner_fanchant_ratings enable row level security;

drop policy if exists "oner_fanchant_ratings_public_read" on public.oner_fanchant_ratings;
create policy "oner_fanchant_ratings_public_read"
  on public.oner_fanchant_ratings
  for select
  to anon, authenticated
  using (true);

grant select on public.oner_fanchant_ratings to anon, authenticated;
revoke insert, update, delete on public.oner_fanchant_ratings from anon, authenticated;

create or replace function public.submit_fanchant_rating(
  p_fanchant_id text,
  p_voter_hash text,
  p_score int
)
returns table (avg_score numeric, rating_count bigint)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_avg numeric;
  v_count bigint;
begin
  if nullif(btrim(p_fanchant_id), '') is null then
    raise exception 'fanchant_id is required';
  end if;
  if nullif(btrim(p_voter_hash), '') is null then
    raise exception 'voter_hash is required';
  end if;
  if p_score is null or p_score < 1 or p_score > 5 then
    raise exception 'score must be between 1 and 5';
  end if;

  insert into public.oner_fanchant_ratings (fanchant_id, voter_hash, score, updated_at)
  values (btrim(p_fanchant_id), btrim(p_voter_hash), p_score, now())
  on conflict (fanchant_id, voter_hash)
  do update set score = excluded.score, updated_at = now();

  select round(coalesce(avg(r.score), 0)::numeric, 1), count(*)::bigint
    into v_avg, v_count
  from public.oner_fanchant_ratings r
  where r.fanchant_id = btrim(p_fanchant_id);

  return query select v_avg, v_count;
end;
$$;

create or replace function public.get_fanchant_rating_stats()
returns table (fanchant_id text, avg_score numeric, rating_count bigint)
language sql
stable
security definer
set search_path = public
as $$
  select r.fanchant_id,
         round(avg(r.score)::numeric, 1) as avg_score,
         count(*)::bigint as rating_count
  from public.oner_fanchant_ratings r
  group by r.fanchant_id;
$$;

revoke all on function public.submit_fanchant_rating(text, text, int) from public;
revoke all on function public.get_fanchant_rating_stats() from public;
grant execute on function public.submit_fanchant_rating(text, text, int) to anon, authenticated;
grant execute on function public.get_fanchant_rating_stats() to anon, authenticated;

commit;
