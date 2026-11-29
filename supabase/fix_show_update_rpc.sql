-- ============================================================
-- 修复并统一「管理员新增 / 更新演出」RPC
-- 适用表：public.tickets（ONERLAND 的演出与往日档案都存放在这里）
-- 兼容字段：title / ticket_time / platform / url，以及可选的
--           status / poster_url / time_range 列（未建列时自动跳过列写入，
--           状态、海报与时间范围仍会同步写入 platform 内的 META:/ARCHIVE: JSON）。
-- 可重复执行；执行后旧的同名重载会被替换，避免参数顺序不一致导致 400。
-- ============================================================

-- 1. 清掉历史同名重载，避免 PostgREST 选错函数
DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT p.oid::regprocedure AS sig
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public'
       AND p.proname IN ('admin_update_show', 'create_or_update_show')
  LOOP
    EXECUTE 'DROP FUNCTION ' || r.sig;
  END LOOP;
END
$$;

-- 2. 更新演出：所有可选参数都有默认值，旧调用只传部分参数也能执行
CREATE OR REPLACE FUNCTION public.admin_update_show(
  p_id text,
  p_title text DEFAULT NULL,
  p_ticket_time text DEFAULT NULL,
  p_platform text DEFAULT NULL,
  p_url text DEFAULT NULL,
  p_status text DEFAULT NULL,
  p_poster_url text DEFAULT NULL,
  p_time_range text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_platform text;
  v_prefix text := '';
  v_json_text text := '';
  v_meta jsonb := '{}'::jsonb;
  v_status text;
  v_sets text[] := '{}';
  v_has_status boolean := false;
  v_has_poster boolean := false;
  v_has_time_range boolean := false;
  v_meta_changed boolean := false;
  v_updated integer := 0;
  v_sql text;
BEGIN
  IF p_id IS NULL OR btrim(p_id) = '' THEN
    RAISE EXCEPTION 'p_id is required';
  END IF;

  -- 空日期 / 空 URL 统一视为未提供，避免 '' 触发类型转换 400
  p_title := nullif(btrim(coalesce(p_title, '')), '');
  p_ticket_time := nullif(btrim(coalesce(p_ticket_time, '')), '');
  p_url := nullif(btrim(coalesce(p_url, '')), '');
  p_poster_url := nullif(coalesce(p_poster_url, ''), '');
  p_time_range := nullif(btrim(coalesce(p_time_range, '')), '');

  SELECT platform INTO v_platform
    FROM public.tickets
   WHERE id::text = btrim(p_id)
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'show not found: %', p_id;
  END IF;

  -- 列是否存在：缺列时自动降级到 JSON 存储
  SELECT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'tickets' AND column_name = 'status'
  ) INTO v_has_status;
  SELECT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'tickets' AND column_name = 'poster_url'
  ) INTO v_has_poster;
  SELECT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'tickets' AND column_name = 'time_range'
  ) INTO v_has_time_range;

  IF p_status IS NOT NULL THEN
    v_status := lower(btrim(p_status));
    IF v_status = 'cancelled' THEN v_status := 'canceled'; END IF;
    IF v_status NOT IN ('scheduled', 'canceled', 'postponed') THEN v_status := 'scheduled'; END IF;
  END IF;

  -- 解析 platform 里的 JSON（优先使用调用方新传入的 platform）
  IF p_platform IS NOT NULL THEN
    v_json_text := p_platform;
  ELSE
    v_json_text := coalesce(v_platform, '');
  END IF;

  IF v_json_text LIKE 'ARCHIVE:%' THEN
    v_prefix := 'ARCHIVE:';
    v_json_text := substr(v_json_text, 9);
  ELSIF v_json_text LIKE 'META:%' THEN
    v_prefix := 'META:';
    v_json_text := substr(v_json_text, 6);
  ELSE
    v_prefix := '';
  END IF;

  BEGIN
    v_meta := CASE WHEN btrim(v_json_text) = '' THEN '{}'::jsonb ELSE v_json_text::jsonb END;
  EXCEPTION WHEN others THEN
    v_meta := '{}'::jsonb;
  END;
  IF jsonb_typeof(v_meta) <> 'object' THEN
    v_meta := '{}'::jsonb;
  END IF;

  IF p_platform IS NOT NULL THEN
    v_meta_changed := true;
  END IF;
  IF p_poster_url IS NOT NULL THEN
    v_meta := jsonb_set(v_meta, '{posterUrl}', to_jsonb(p_poster_url), true);
    v_meta_changed := true;
  END IF;
  IF v_status IS NOT NULL THEN
    v_meta := jsonb_set(v_meta, '{status}', to_jsonb(v_status), true);
    v_meta_changed := true;
  END IF;
  IF p_time_range IS NOT NULL THEN
    v_meta := jsonb_set(v_meta, '{time_range}', to_jsonb(p_time_range), true);
    v_meta_changed := true;
  END IF;

  IF p_title IS NOT NULL THEN
    v_sets := array_append(v_sets, format('title = %L', p_title));
  END IF;
  IF p_ticket_time IS NOT NULL THEN
    v_sets := array_append(v_sets, format('ticket_time = %L', p_ticket_time));
  END IF;
  IF p_url IS NOT NULL THEN
    v_sets := array_append(v_sets, format('url = %L', p_url));
  END IF;
  IF v_meta_changed THEN
    v_sets := array_append(v_sets, format('platform = %L', v_prefix || v_meta::text));
  END IF;
  IF v_has_status AND v_status IS NOT NULL THEN
    v_sets := array_append(v_sets, format('status = %L', v_status));
  END IF;
  IF v_has_poster AND p_poster_url IS NOT NULL THEN
    v_sets := array_append(v_sets, format('poster_url = %L', p_poster_url));
  END IF;
  IF v_has_time_range AND p_time_range IS NOT NULL THEN
    v_sets := array_append(v_sets, format('time_range = %L', p_time_range));
  END IF;

  IF array_length(v_sets, 1) IS NOT NULL THEN
    v_sql := 'UPDATE public.tickets SET ' || array_to_string(v_sets, ', ')
          || ' WHERE id::text = ' || quote_literal(btrim(p_id));
    EXECUTE v_sql;
    GET DIAGNOSTICS v_updated = ROW_COUNT;
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'id', btrim(p_id),
    'updated', v_updated,
    'status', v_status,
    'poster_url', p_poster_url,
    'time_range', p_time_range,
    'has_status_column', v_has_status,
    'has_poster_column', v_has_poster,
    'has_time_range_column', v_has_time_range
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_update_show(text, text, text, text, text, text, text, text) FROM PUBLIC;

-- 3. 新增或更新：p_id 为空时插入，否则转交更新
CREATE OR REPLACE FUNCTION public.create_or_update_show(
  p_id text DEFAULT NULL,
  p_title text DEFAULT NULL,
  p_ticket_time text DEFAULT NULL,
  p_platform text DEFAULT NULL,
  p_url text DEFAULT NULL,
  p_status text DEFAULT NULL,
  p_poster_url text DEFAULT NULL,
  p_time_range text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_status text;
  v_platform text;
  v_prefix text := '';
  v_json_text text := '';
  v_meta jsonb := '{}'::jsonb;
  v_cols text[] := '{}';
  v_vals text[] := '{}';
  v_has_status boolean := false;
  v_has_poster boolean := false;
  v_has_time_range boolean := false;
  v_new_id text;
  v_sql text;
BEGIN
  IF p_id IS NOT NULL AND btrim(p_id) <> '' THEN
    RETURN public.admin_update_show(p_id, p_title, p_ticket_time, p_platform, p_url, p_status, p_poster_url, p_time_range);
  END IF;

  p_title := nullif(btrim(coalesce(p_title, '')), '');
  IF p_title IS NULL THEN
    RAISE EXCEPTION 'p_title is required when p_id is empty';
  END IF;
  p_ticket_time := nullif(btrim(coalesce(p_ticket_time, '')), '');
  p_url := nullif(btrim(coalesce(p_url, '')), '');
  p_poster_url := nullif(coalesce(p_poster_url, ''), '');
  p_time_range := nullif(btrim(coalesce(p_time_range, '')), '');

  IF p_status IS NOT NULL THEN
    v_status := lower(btrim(p_status));
    IF v_status = 'cancelled' THEN v_status := 'canceled'; END IF;
    IF v_status NOT IN ('scheduled', 'canceled', 'postponed') THEN v_status := 'scheduled'; END IF;
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'tickets' AND column_name = 'status'
  ) INTO v_has_status;
  SELECT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'tickets' AND column_name = 'poster_url'
  ) INTO v_has_poster;
  SELECT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'tickets' AND column_name = 'time_range'
  ) INTO v_has_time_range;

  v_platform := nullif(btrim(coalesce(p_platform, '')), '');
  IF v_platform IS NOT NULL THEN
    v_json_text := v_platform;
    IF v_json_text LIKE 'ARCHIVE:%' THEN
      v_prefix := 'ARCHIVE:';
      v_json_text := substr(v_json_text, 9);
    ELSIF v_json_text LIKE 'META:%' THEN
      v_prefix := 'META:';
      v_json_text := substr(v_json_text, 6);
    END IF;
    BEGIN
      v_meta := CASE WHEN btrim(v_json_text) = '' THEN '{}'::jsonb ELSE v_json_text::jsonb END;
    EXCEPTION WHEN others THEN
      v_meta := '{}'::jsonb;
    END;
    IF jsonb_typeof(v_meta) <> 'object' THEN
      v_meta := '{}'::jsonb;
    END IF;
  END IF;

  IF v_status IS NOT NULL THEN
    v_meta := jsonb_set(v_meta, '{status}', to_jsonb(v_status), true);
  END IF;
  IF p_poster_url IS NOT NULL THEN
    v_meta := jsonb_set(v_meta, '{posterUrl}', to_jsonb(p_poster_url), true);
  END IF;
  IF p_time_range IS NOT NULL THEN
    v_meta := jsonb_set(v_meta, '{time_range}', to_jsonb(p_time_range), true);
  END IF;
  IF v_meta <> '{}'::jsonb THEN
    IF v_prefix = '' THEN v_prefix := 'META:'; END IF;
    v_platform := v_prefix || v_meta::text;
  END IF;

  v_cols := array['title'];
  v_vals := array[quote_literal(p_title)];
  IF p_ticket_time IS NOT NULL THEN
    v_cols := array_append(v_cols, 'ticket_time');
    v_vals := array_append(v_vals, quote_literal(p_ticket_time));
  END IF;
  IF v_platform IS NOT NULL THEN
    v_cols := array_append(v_cols, 'platform');
    v_vals := array_append(v_vals, quote_literal(v_platform));
  END IF;
  IF p_url IS NOT NULL THEN
    v_cols := array_append(v_cols, 'url');
    v_vals := array_append(v_vals, quote_literal(p_url));
  END IF;
  IF v_has_status AND v_status IS NOT NULL THEN
    v_cols := array_append(v_cols, 'status');
    v_vals := array_append(v_vals, quote_literal(v_status));
  END IF;
  IF v_has_poster AND p_poster_url IS NOT NULL THEN
    v_cols := array_append(v_cols, 'poster_url');
    v_vals := array_append(v_vals, quote_literal(p_poster_url));
  END IF;
  IF v_has_time_range AND p_time_range IS NOT NULL THEN
    v_cols := array_append(v_cols, 'time_range');
    v_vals := array_append(v_vals, quote_literal(p_time_range));
  END IF;

  v_sql := 'INSERT INTO public.tickets (' || array_to_string(v_cols, ', ') || ') VALUES ('
        || array_to_string(v_vals, ', ') || ') RETURNING id::text';
  EXECUTE v_sql INTO v_new_id;

  RETURN jsonb_build_object(
    'ok', true,
    'id', v_new_id,
    'created', true,
    'status', v_status,
    'poster_url', p_poster_url,
    'time_range', p_time_range
  );
END;
$$;

REVOKE ALL ON FUNCTION public.create_or_update_show(text, text, text, text, text, text, text, text) FROM PUBLIC;

-- 4. 仅服务端（service_role）可执行，绝不暴露给匿名访客
GRANT EXECUTE ON FUNCTION public.admin_update_show(text, text, text, text, text, text, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.create_or_update_show(text, text, text, text, text, text, text, text) TO service_role;
