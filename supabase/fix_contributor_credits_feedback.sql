-- ONERLAND · 修复首页「💖 特别鸣谢」聚合
-- 兼容反馈表新旧昵称字段、resolved 状态与公开鸣谢开关；可重复执行。
-- 执行后「2026-11-28」提交且已标记「已实现」的反馈昵称会进入首页鸣谢。

-- ---------- 1) 反馈表字段兼容补齐 ----------
do $$
begin
  if to_regclass('public.site_feedback') is not null then
    execute 'alter table public.site_feedback add column if not exists submitter_nickname text';
    execute 'alter table public.site_feedback add column if not exists nickname text';
    execute 'alter table public.site_feedback add column if not exists status text default ''new''';
    execute 'alter table public.site_feedback add column if not exists is_public boolean default true';
    execute 'alter table public.site_feedback add column if not exists is_public_credit boolean';
    execute 'alter table public.site_feedback add column if not exists show_in_credits boolean';
    execute 'update public.site_feedback set is_public_credit = coalesce(is_public_credit, show_in_credits, is_public, true) where is_public_credit is null';
  end if;
end;
$$;

-- 其他投稿表沿用既有署名昵称字段，缺列时安全补齐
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
  if to_regclass('public.fan_chants') is not null then
    execute 'alter table public.fan_chants add column if not exists submitter_nickname text';
  end if;
end;
$$;

-- ---------- 2) 重建全站已审核投稿 / 反馈聚合 ----------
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
        and coalesce(btrim(submitter_nickname), '') not in ('', '匿名', '匿名小伙伴', '匿名万能人', '匿名同好')
    $part$);
  end if;

  if to_regclass('public.oner_endorsement_submissions') is not null then
    v_parts := array_append(v_parts, $part$
      select btrim(submitter_nickname) as nickname,
             1::bigint as contrib_count,
             coalesce(created_at, now()) as last_contrib_at
      from public.oner_endorsement_submissions
      where status = 'approved'
        and coalesce(btrim(submitter_nickname), '') not in ('', '匿名', '匿名小伙伴', '匿名万能人', '匿名同好')
    $part$);
  end if;

  if to_regclass('public.ticket_proofs') is not null then
    v_parts := array_append(v_parts, $part$
      select btrim(submitter_nickname) as nickname,
             1::bigint as contrib_count,
             coalesce(created_at, now()) as last_contrib_at
      from public.ticket_proofs
      where review_status = 'approved'
        and coalesce(btrim(submitter_nickname), '') not in ('', '匿名', '匿名小伙伴', '匿名万能人', '匿名同好')
    $part$);
  end if;

  if to_regclass('public.fan_chants') is not null then
    v_parts := array_append(v_parts, $part$
      select btrim(submitter_nickname) as nickname,
             1::bigint as contrib_count,
             coalesce(created_at, now()) as last_contrib_at
      from public.fan_chants
      where coalesce(status, 'approved') = 'approved'
        and coalesce(btrim(submitter_nickname), '') not in ('', '匿名', '匿名小伙伴', '匿名万能人', '匿名同好')
    $part$);
  end if;

  if to_regclass('public.site_feedback') is not null then
    -- 反馈表兼容：旧记录昵称可能在 nickname，新记录在 submitter_nickname。
    -- 已处理状态包含 approved / resolved / done，历史 read 也一并视为通过；
    -- 管理员点过「移出公开鸣谢」时 is_public_credit / show_in_credits / is_public 任一为 false 即隐藏。
    v_parts := array_append(v_parts, $part$
      select coalesce(nullif(btrim(submitter_nickname), ''), nullif(btrim(nickname), '')) as nickname,
             1::bigint as contrib_count,
             coalesce(created_at, now()) as last_contrib_at
      from public.site_feedback
      where status in ('approved', 'resolved', 'done', 'read')
        and coalesce(is_public_credit, show_in_credits, is_public, true) <> false
        and coalesce(nullif(btrim(submitter_nickname), ''), nullif(btrim(nickname), ''), '') not in ('', '匿名', '匿名小伙伴', '匿名万能人', '匿名同好')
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
