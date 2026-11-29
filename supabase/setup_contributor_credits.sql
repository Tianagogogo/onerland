-- ONERLAND · 全站已审核投稿与反馈感谢名单
-- 幂等：可重复执行。缺少某张表时自动跳过，不影响其他表聚合。

-- ---------- 1) 安全补齐署名昵称字段 ----------
do $$
begin
  if to_regclass('public.oner_media_submissions') is not null then
    execute 'alter table public.oner_media_submissions add column if not exists submitter_nickname text';
  end if;
  if to_regclass('public.oner_endorsement_submissions') is not null then
    execute 'alter table public.oner_endorsement_submissions add column if not exists submitter_nickname text';
  end if;
  if to_regclass('public.ticket_proofs') is not null then
    execute 'alter table public.ticket_proofs add column if not exists submitter_nickname text';
  end if;
  if to_regclass('public.site_feedback') is not null then
    execute 'alter table public.site_feedback add column if not exists submitter_nickname text';
  end if;
  if to_regclass('public.fan_chants') is not null then
    execute 'alter table public.fan_chants add column if not exists submitter_nickname text';
    execute 'alter table public.fan_chants add column if not exists status text not null default ''approved''';
  end if;
end;
$$;

-- 访客投稿表使用列级 INSERT 权限，需补授新列
do $$
begin
  if to_regclass('public.oner_media_submissions') is not null then
    execute 'grant insert (submitter_nickname) on public.oner_media_submissions to anon, authenticated';
  end if;
  if to_regclass('public.oner_endorsement_submissions') is not null then
    execute 'grant insert (submitter_nickname) on public.oner_endorsement_submissions to anon, authenticated';
  end if;
  if to_regclass('public.ticket_proofs') is not null then
    execute 'grant insert (submitter_nickname) on public.ticket_proofs to anon, authenticated';
  end if;
  if to_regclass('public.site_feedback') is not null then
    execute 'grant insert (submitter_nickname) on public.site_feedback to anon, authenticated';
  end if;
end;
$$;

-- ---------- 2) 应援词管理 RPC 增加署名昵称参数（保留原有无口令写入校验） ----------
drop function if exists public.admin_create_fan_chant(text, text, text, text, text, text, text);
drop function if exists public.admin_create_fan_chant(text, text, text, text, text, text);
drop function if exists public.admin_update_fan_chant(text, uuid, text, text, text, text, text, text);
drop function if exists public.admin_update_fan_chant(text, uuid, text, text, text, text, text);

create or replace function public.admin_create_fan_chant(
  p_admin_key text,
  p_title     text,
  p_category  text,
  p_content   text,
  p_album     text default null,
  p_video_url text default null,
  p_audio_url text default null,
  p_submitter_nickname text default null
) returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_row public.fan_chants%rowtype;
  v_title text := btrim(coalesce(p_title, ''));
  v_category text := btrim(coalesce(p_category, ''));
  v_content text := btrim(coalesce(p_content, ''));
begin
  perform public._fan_chant_admin_ok(p_admin_key);

  if v_title = '' or v_content = '' then
    raise exception 'title and content are required' using errcode = '22023';
  end if;
  if v_category not in ('ONER团歌', '岳岳', '木子洋', '灵超') then
    raise exception 'invalid chant category' using errcode = '22023';
  end if;

  insert into public.fan_chants (title, category, album, video_url, audio_url, content, submitter_nickname, status)
  values (
    left(v_title, 60),
    v_category,
    nullif(left(btrim(coalesce(p_album, '')), 80), ''),
    nullif(left(btrim(coalesce(p_video_url, '')), 400), ''),
    nullif(left(btrim(coalesce(p_audio_url, '')), 600), ''),
    left(v_content, 12000),
    nullif(left(btrim(coalesce(p_submitter_nickname, '')), 16), ''),
    'approved'
  )
  returning * into v_row;

  return to_jsonb(v_row);
end;
$$;

create or replace function public.admin_update_fan_chant(
  p_admin_key text,
  p_id        uuid,
  p_title     text,
  p_category  text,
  p_content   text,
  p_album     text default null,
  p_video_url text default null,
  p_audio_url text default null,
  p_submitter_nickname text default null
) returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_row public.fan_chants%rowtype;
  v_title text := btrim(coalesce(p_title, ''));
  v_category text := btrim(coalesce(p_category, ''));
  v_content text := btrim(coalesce(p_content, ''));
begin
  perform public._fan_chant_admin_ok(p_admin_key);

  if p_id is null then
    raise exception 'missing chant id' using errcode = '22023';
  end if;
  if v_title = '' or v_content = '' then
    raise exception 'title and content are required' using errcode = '22023';
  end if;
  if v_category not in ('ONER团歌', '岳岳', '木子洋', '灵超') then
    raise exception 'invalid chant category' using errcode = '22023';
  end if;

  update public.fan_chants
     set title = left(v_title, 60),
         category = v_category,
         album = nullif(left(btrim(coalesce(p_album, '')), 80), ''),
         video_url = nullif(left(btrim(coalesce(p_video_url, '')), 400), ''),
         audio_url = nullif(left(btrim(coalesce(p_audio_url, '')), 600), ''),
         content = left(v_content, 12000),
         submitter_nickname = nullif(left(btrim(coalesce(p_submitter_nickname, '')), 16), '')
   where id = p_id
  returning * into v_row;

  if not found then
    raise exception 'chant not found' using errcode = 'P0002';
  end if;

  return to_jsonb(v_row);
end;
$$;

revoke all on function public.admin_create_fan_chant(text, text, text, text, text, text, text, text) from public, anon, authenticated;
revoke all on function public.admin_update_fan_chant(text, uuid, text, text, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.admin_create_fan_chant(text, text, text, text, text, text, text, text) to anon, authenticated;
grant execute on function public.admin_update_fan_chant(text, uuid, text, text, text, text, text, text, text) to anon, authenticated;

-- ---------- 3) 全站已审核投稿 / 反馈聚合 ----------
create or replace function public.get_approved_contributor_credits()
returns table(nickname text, contrib_count bigint)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_parts text[] := array[]::text[];
  v_sql text;
begin
  if to_regclass('public.oner_media_submissions') is not null then
    v_parts := array_append(v_parts, $part$
      select btrim(submitter_nickname) as nickname,
             1::bigint as contrib_count,
             coalesce(created_at, now()) as last_contrib_at
      from public.oner_media_submissions
      where status = 'approved'
        and coalesce(btrim(submitter_nickname), '') not in ('', '匿名', '匿名万能人', '匿名同好')
    $part$);
  end if;

  if to_regclass('public.oner_endorsement_submissions') is not null then
    v_parts := array_append(v_parts, $part$
      select btrim(submitter_nickname) as nickname,
             1::bigint as contrib_count,
             coalesce(created_at, now()) as last_contrib_at
      from public.oner_endorsement_submissions
      where status = 'approved'
        and coalesce(btrim(submitter_nickname), '') not in ('', '匿名', '匿名万能人', '匿名同好')
    $part$);
  end if;

  if to_regclass('public.ticket_proofs') is not null then
    v_parts := array_append(v_parts, $part$
      select btrim(submitter_nickname) as nickname,
             1::bigint as contrib_count,
             coalesce(created_at, now()) as last_contrib_at
      from public.ticket_proofs
      where review_status = 'approved'
        and coalesce(btrim(submitter_nickname), '') not in ('', '匿名', '匿名万能人', '匿名同好')
    $part$);
  end if;

  if to_regclass('public.fan_chants') is not null then
    v_parts := array_append(v_parts, $part$
      select btrim(submitter_nickname) as nickname,
             1::bigint as contrib_count,
             coalesce(created_at, now()) as last_contrib_at
      from public.fan_chants
      where coalesce(status, 'approved') = 'approved'
        and coalesce(btrim(submitter_nickname), '') not in ('', '匿名', '匿名万能人', '匿名同好')
    $part$);
  end if;

  if to_regclass('public.site_feedback') is not null then
    -- 反馈表历史状态为 new / read，read 视为管理员已处理通过
    v_parts := array_append(v_parts, $part$
      select coalesce(nullif(btrim(submitter_nickname), ''), btrim(nickname)) as nickname,
             1::bigint as contrib_count,
             coalesce(created_at, now()) as last_contrib_at
      from public.site_feedback
      where status in ('read', 'approved')
        and coalesce(nullif(btrim(submitter_nickname), ''), btrim(nickname), '') not in ('', '匿名', '匿名万能人', '匿名同好')
    $part$);
  end if;

  if coalesce(array_length(v_parts, 1), 0) = 0 then
    return;
  end if;

  v_sql := 'select s.nickname, sum(s.contrib_count)::bigint as contrib_count '
        || 'from (' || array_to_string(v_parts, ' union all ') || ') s '
        || 'where coalesce(s.nickname, '''') <> '''' '
        || 'group by s.nickname '
        || 'order by contrib_count desc, max(s.last_contrib_at) desc nulls last';

  return query execute v_sql;
end;
$$;

revoke all on function public.get_approved_contributor_credits() from public;
grant execute on function public.get_approved_contributor_credits() to anon, authenticated;

notify pgrst, 'reload schema';
