-- ONERLAND · 首页「💖 特别鸣谢」万能兼容聚合
-- 不写死反馈 / 投稿表的昵称列名：运行时从 information_schema.columns 探测实际字段。
-- 可重复执行；执行末尾会直接返回聚合结果，便于确认「小可爱」是否出现。

create or replace function public.get_approved_contributor_credits()
returns table(nickname text, contrib_count bigint)
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_tables text[];
  v_table text;
  v_cols text[];
  v_nick_cols text[];
  v_nick_inner text;
  v_nick_expr text;
  v_time_col text;
  v_time_expr text;
  v_status_col text;
  v_public_col text;
  v_status_where text;
  v_part text;
  v_parts text[] := array[]::text[];
  v_sql text;
begin
  -- 反馈表 + 所有投稿类表；只处理基础表，避免误扫视图。
  select array_agg(distinct c.table_name::text order by c.table_name::text)
    into v_tables
    from information_schema.columns c
    join information_schema.tables t
      on t.table_schema = c.table_schema
     and t.table_name = c.table_name
     and t.table_type = 'BASE TABLE'
   where c.table_schema = 'public'
     and (
       c.table_name in ('oner_media_submissions', 'oner_endorsement_submissions', 'ticket_proofs', 'fan_chants', 'site_feedback')
       or c.table_name like '%submission%'
     )
     and c.column_name in ('submitter_nickname', 'nickname', 'user_name', 'author');

  foreach v_table in array coalesce(v_tables, array[]::text[]) loop
    select array_agg(column_name::text)
      into v_cols
      from information_schema.columns
     where table_schema = 'public' and table_name = v_table;

    select array_agg(col order by ord)
      into v_nick_cols
      from (
        select col, array_position(array['submitter_nickname', 'nickname', 'user_name', 'author'], col) as ord
          from unnest(array['submitter_nickname', 'nickname', 'user_name', 'author']) as col
         where col = any(v_cols)
      ) s;

    if coalesce(array_length(v_nick_cols, 1), 0) = 0 then
      continue;
    end if;

    select string_agg(format('nullif(btrim(%I), '''')', col), ', ')
      into v_nick_inner
      from unnest(v_nick_cols) as col;
    v_nick_expr := format('coalesce(%s)', v_nick_inner);

    select column_name::text
      into v_time_col
      from information_schema.columns
     where table_schema = 'public' and table_name = v_table
       and column_name = any(array['created_at', 'submitted_at', 'created', 'inserted_at'])
     order by array_position(array['created_at', 'submitted_at', 'created', 'inserted_at'], column_name)
     limit 1;
    v_time_expr := case when v_time_col is null then 'now()' else format('%I', v_time_col) end;

    v_status_col := null;
    v_public_col := null;
    v_status_where := null;

    if v_table = 'site_feedback' then
      select column_name::text into v_status_col
        from information_schema.columns
       where table_schema = 'public' and table_name = v_table
         and column_name = any(array['status', 'review_status', 'state'])
       order by array_position(array['status', 'review_status', 'state'], column_name)
       limit 1;

      select column_name::text into v_public_col
        from information_schema.columns
       where table_schema = 'public' and table_name = v_table
         and column_name = any(array['is_public', 'is_public_credit', 'show_in_credits', 'public_credit'])
       order by array_position(array['is_public', 'is_public_credit', 'show_in_credits', 'public_credit'], column_name)
       limit 1;

      if v_status_col is not null then
        v_status_where := format('%I in (%L, %L, %L, %L)', v_status_col, 'approved', 'resolved', 'done', 'read');
        if v_public_col is not null then
          v_status_where := v_status_where || format(' and coalesce(%I, true) is not false', v_public_col);
        end if;
      end if;
    elsif v_table = 'fan_chants' then
      select column_name::text into v_status_col
        from information_schema.columns
       where table_schema = 'public' and table_name = v_table
         and column_name = any(array['status', 'review_status', 'state'])
       order by array_position(array['status', 'review_status', 'state'], column_name)
       limit 1;
      if v_status_col is not null then
        v_status_where := format('coalesce(%I, %L) = %L', v_status_col, 'approved', 'approved');
      end if;
    else
      select column_name::text into v_status_col
        from information_schema.columns
       where table_schema = 'public' and table_name = v_table
         and column_name = any(array['status', 'review_status', 'state'])
       order by array_position(array['status', 'review_status', 'state'], column_name)
       limit 1;
      if v_status_col is not null then
        v_status_where := format('%I = %L', v_status_col, 'approved');
      end if;
    end if;

    if v_status_where is null then
      continue;
    end if;

    v_part := format(
      'select %s as nickname, 1::bigint as contrib_count, %s as last_contrib_at ' ||
      'from public.%I where %s ' ||
      'and coalesce(%s, '''') not in (%L, %L, %L, %L, %L)',
      v_nick_expr, v_time_expr, v_table, v_status_where, v_nick_expr,
      '', '匿名', '匿名小伙伴', '匿名万能人', '匿名同好'
    );
    v_parts := array_append(v_parts, v_part);
  end loop;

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
$fn$;

revoke all on function public.get_approved_contributor_credits() from public;
grant execute on function public.get_approved_contributor_credits() to anon, authenticated;

-- 直接在 Supabase 结果面板核对「小可爱」是否出现
select * from public.get_approved_contributor_credits();

notify pgrst, 'reload schema';
