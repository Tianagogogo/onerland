-- ONERLAND · 物料访客投稿待审队列
-- 幂等：可重复执行。执行前请确认 security_admin_config.key_sha256 已配置全站管理员口令哈希。

create extension if not exists pgcrypto with schema extensions;

create table if not exists public.oner_media_submissions (
  id uuid primary key default gen_random_uuid(),
  category text not null,
  title text not null,
  video_url text not null,
  bv_id text not null,
  episode_date date,
  submit_note text,
  submitter_nickname text,
  status text not null default 'pending',
  created_at timestamptz not null default now()
);

alter table public.oner_media_submissions add column if not exists category text;
alter table public.oner_media_submissions add column if not exists title text;
alter table public.oner_media_submissions add column if not exists video_url text;
alter table public.oner_media_submissions add column if not exists bv_id text;
alter table public.oner_media_submissions add column if not exists episode_date date;
alter table public.oner_media_submissions add column if not exists submit_note text;
alter table public.oner_media_submissions add column if not exists submitter_nickname text;
alter table public.oner_media_submissions add column if not exists status text default 'pending';
alter table public.oner_media_submissions add column if not exists created_at timestamptz default now();

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'oner_media_submissions_status_check'
      and conrelid = 'public.oner_media_submissions'::regclass
  ) then
    alter table public.oner_media_submissions
      add constraint oner_media_submissions_status_check
      check (status in ('pending', 'approved', 'rejected'));
  end if;
end;
$$;

create index if not exists oner_media_submissions_status_created_idx
  on public.oner_media_submissions (status, created_at desc);
create index if not exists oner_media_submissions_bvid_idx
  on public.oner_media_submissions (bv_id);

alter table public.oner_media_submissions enable row level security;

drop policy if exists "oner_media_submissions_public_insert" on public.oner_media_submissions;
create policy "oner_media_submissions_public_insert"
  on public.oner_media_submissions
  for insert
  to anon, authenticated
  with check (status = 'pending');

revoke all on table public.oner_media_submissions from anon, authenticated;
grant insert (category, title, video_url, bv_id, episode_date, submit_note, submitter_nickname, status)
  on public.oner_media_submissions to anon, authenticated;

create or replace function public._media_submission_admin_ok(p_passcode text)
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

revoke all on function public._media_submission_admin_ok(text) from public, anon, authenticated;

create or replace function public.admin_get_pending_media_submissions(p_passcode text)
returns table (
  id uuid,
  category text,
  title text,
  video_url text,
  bv_id text,
  episode_date date,
  submit_note text,
  status text,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  perform public._media_submission_admin_ok(p_passcode);
  return query
    select s.id, s.category, s.title, s.video_url, s.bv_id,
           s.episode_date, s.submit_note, s.status, s.created_at
      from public.oner_media_submissions s
     where s.status = 'pending'
     order by s.created_at desc, s.id desc;
end;
$$;

create or replace function public.admin_review_media_submission(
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
  v_sub public.oner_media_submissions%rowtype;
  v_action text := lower(btrim(coalesce(p_action, '')));
  v_bvid text;
  v_category text;
  v_existing_id bigint;
  v_title text;
begin
  perform public._media_submission_admin_ok(p_passcode);

  if v_action not in ('approve', 'reject') then
    raise exception 'invalid review action' using errcode = '22023';
  end if;

  select * into v_sub
    from public.oner_media_submissions s
   where s.id = p_id
     and s.status = 'pending'
   for update;

  if not found then
    raise exception 'pending submission not found' using errcode = 'P0002';
  end if;

  if v_action = 'reject' then
    update public.oner_media_submissions
       set status = 'rejected'
     where id = v_sub.id;
    return '{"result":"rejected"}';
  end if;

  v_bvid := upper((regexp_match(coalesce(v_sub.bv_id, v_sub.video_url, ''), 'BV[0-9A-Za-z]{10}', 'i'))[1]);
  v_title := left(coalesce(nullif(btrim(v_sub.title), ''), v_bvid), 200);
  if v_bvid is null or v_title is null then
    raise exception 'invalid bvid or title in submission' using errcode = '22023';
  end if;

  v_category := case btrim(coalesce(v_sub.category, ''))
    when 'MV' then 'MV'
    when '练习室' then '练习室'
    when '舞台直拍' then '舞台直拍'
    when '综艺访谈' then '综艺访谈'
    when 'Aner专题' then 'Aner专题'
    else 'ONER小日常'
  end;

  select d.id into v_existing_id
    from public.oner_daily_videos d
   where upper(coalesce(
           (regexp_match(btrim(coalesce(d.bvid, '')), 'BV[0-9A-Za-z]{10}', 'i'))[1],
           btrim(coalesce(d.bvid, ''))
         )) = v_bvid
   order by d.created_at desc nulls last, d.id desc
   limit 1;

  if found then
    update public.oner_media_submissions
       set status = 'approved'
     where id = v_sub.id;
    return '{"result":"duplicate"}';
  end if;

  insert into public.oner_daily_videos
    (category, title, bvid, page_num, start_sec, episode_date, episode_note, sort_order)
  values (
    v_category,
    v_title,
    v_bvid,
    1,
    0,
    v_sub.episode_date,
    left(coalesce(v_sub.submit_note, ''), 120),
    0
  );

  update public.oner_media_submissions
     set status = 'approved'
   where id = v_sub.id;

  return '{"result":"approved"}';
end;
$$;

revoke all on function public.admin_get_pending_media_submissions(text) from public;
revoke all on function public.admin_review_media_submission(text, uuid, text) from public;
grant execute on function public.admin_get_pending_media_submissions(text) to anon, authenticated;
grant execute on function public.admin_review_media_submission(text, uuid, text) to anon, authenticated;
