-- ONERLAND · 商务档案访客投稿待审队列
-- 幂等：可重复执行。依赖全站统一管理员口令哈希 security_admin_config.key_sha256。

create extension if not exists pgcrypto with schema extensions;

create table if not exists public.oner_endorsement_submissions (
  id uuid primary key default gen_random_uuid(),
  artist text not null,
  brand_name text not null,
  title_role text not null,
  announce_date date not null,
  ref_url text,
  submit_note text,
  submitter_nickname text,
  status text not null default 'pending',
  created_at timestamptz not null default now()
);

alter table public.oner_endorsement_submissions add column if not exists artist text;
alter table public.oner_endorsement_submissions add column if not exists brand_name text;
alter table public.oner_endorsement_submissions add column if not exists title_role text;
alter table public.oner_endorsement_submissions add column if not exists announce_date date;
alter table public.oner_endorsement_submissions add column if not exists ref_url text;
alter table public.oner_endorsement_submissions add column if not exists submit_note text;
alter table public.oner_endorsement_submissions add column if not exists submitter_nickname text;
alter table public.oner_endorsement_submissions add column if not exists status text default 'pending';
alter table public.oner_endorsement_submissions add column if not exists created_at timestamptz default now();

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'oner_endorsement_submissions_status_check'
      and conrelid = 'public.oner_endorsement_submissions'::regclass
  ) then
    alter table public.oner_endorsement_submissions
      add constraint oner_endorsement_submissions_status_check
      check (status in ('pending', 'approved', 'rejected'));
  end if;
  if not exists (
    select 1 from pg_constraint
    where conname = 'oner_endorsement_submissions_artist_check'
      and conrelid = 'public.oner_endorsement_submissions'::regclass
  ) then
    alter table public.oner_endorsement_submissions
      add constraint oner_endorsement_submissions_artist_check
      check (artist in ('ONER', 'ONER全员', '岳岳', '木子洋', '灵超'));
  end if;
end;
$$;

create index if not exists oner_endorsement_submissions_status_created_idx
  on public.oner_endorsement_submissions (status, created_at desc);
create index if not exists oner_endorsement_submissions_brand_idx
  on public.oner_endorsement_submissions (brand_name);

alter table public.oner_endorsement_submissions enable row level security;

drop policy if exists "oner_endorsement_submissions_public_insert" on public.oner_endorsement_submissions;
create policy "oner_endorsement_submissions_public_insert"
  on public.oner_endorsement_submissions
  for insert
  to anon, authenticated
  with check (status = 'pending');

revoke all on table public.oner_endorsement_submissions from anon, authenticated;
grant insert (artist, brand_name, title_role, announce_date, ref_url, submit_note, submitter_nickname, status)
  on public.oner_endorsement_submissions to anon, authenticated;

create or replace function public._endorsement_submission_admin_ok(p_passcode text)
returns boolean
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_expected text := '';
begin
  select coalesce(key_sha256, '') into v_expected
    from public.security_admin_config
   where id = 1;
  v_expected := lower(btrim(coalesce(v_expected, '')));

  if v_expected = '' then
    raise exception 'Admin key hash not configured' using errcode = '28000';
  end if;
  if encode(digest(coalesce(btrim(p_passcode), ''), 'sha256'), 'hex') <> v_expected then
    raise exception 'Unauthorized: invalid admin password' using errcode = '28000';
  end if;
  return true;
end;
$$;

revoke all on function public._endorsement_submission_admin_ok(text) from public, anon, authenticated;

create or replace function public.admin_get_pending_endorsement_submissions(p_passcode text)
returns table (
  id uuid,
  artist text,
  brand_name text,
  title_role text,
  announce_date date,
  ref_url text,
  submit_note text,
  status text,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  perform public._endorsement_submission_admin_ok(p_passcode);
  return query
    select s.id, s.artist, s.brand_name, s.title_role, s.announce_date,
           s.ref_url, s.submit_note, s.status, s.created_at
      from public.oner_endorsement_submissions s
     where s.status = 'pending'
     order by s.created_at desc, s.id desc;
end;
$$;

create or replace function public.admin_review_endorsement_submission(
  p_passcode text,
  p_id uuid,
  p_action text
)
returns text
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_sub public.oner_endorsement_submissions%rowtype;
  v_action text := lower(btrim(coalesce(p_action, '')));
  v_existing_id uuid;
  v_artist text;
  v_brand text;
  v_title_role text;
begin
  perform public._endorsement_submission_admin_ok(p_passcode);

  if v_action not in ('approve', 'reject') then
    raise exception 'invalid review action' using errcode = '22023';
  end if;

  select * into v_sub
    from public.oner_endorsement_submissions s
   where s.id = p_id
     and s.status = 'pending'
   for update;

  if not found then
    raise exception 'pending submission not found' using errcode = 'P0002';
  end if;

  if v_action = 'reject' then
    update public.oner_endorsement_submissions
       set status = 'rejected'
     where id = v_sub.id;
    return 'rejected';
  end if;

  v_artist := case btrim(coalesce(v_sub.artist, ''))
    when '岳岳' then '岳岳'
    when '木子洋' then '木子洋'
    when '灵超' then '灵超'
    else 'ONER'
  end;
  v_brand := left(nullif(btrim(v_sub.brand_name), ''), 80);
  if v_brand is null then
    raise exception 'brand_name is required' using errcode = '22023';
  end if;
  v_title_role := left(coalesce(nullif(btrim(v_sub.title_role), ''), '商务推广/单品合作'), 40);

  select b.id into v_existing_id
    from public.brand_endorsements b
   where lower(btrim(coalesce(b.artist, ''))) = lower(v_artist)
     and lower(btrim(coalesce(b.brand_name, ''))) = lower(v_brand)
   order by b.updated_at desc nulls last, b.created_at desc nulls last, b.id desc
   limit 1
   for update;

  if found then
    delete from public.brand_endorsements b
     where b.id <> v_existing_id
       and lower(btrim(coalesce(b.artist, ''))) = lower(v_artist)
       and lower(btrim(coalesce(b.brand_name, ''))) = lower(v_brand);

    update public.brand_endorsements b
       set brand_name = v_brand,
           artist = v_artist,
           title = v_title_role,
           announce_date = v_sub.announce_date,
           official_url = coalesce(nullif(btrim(v_sub.ref_url), ''), b.official_url),
           note = coalesce(nullif(btrim(v_sub.submit_note), ''), b.note),
           is_active = true,
           updated_at = now()
     where b.id = v_existing_id;
  else
    insert into public.brand_endorsements
      (brand_name, artist, title, announce_date, official_url, note, is_active, period_text)
    values (
      v_brand,
      v_artist,
      v_title_role,
      v_sub.announce_date,
      nullif(btrim(v_sub.ref_url), ''),
      nullif(btrim(v_sub.submit_note), ''),
      true,
      null
    );
  end if;

  update public.oner_endorsement_submissions
     set status = 'approved'
   where id = v_sub.id;

  return 'approved';
end;
$$;

revoke all on function public.admin_get_pending_endorsement_submissions(text) from public;
revoke all on function public.admin_review_endorsement_submission(text, uuid, text) from public;
grant execute on function public.admin_get_pending_endorsement_submissions(text) to anon, authenticated;
grant execute on function public.admin_review_endorsement_submission(text, uuid, text) to anon, authenticated;
