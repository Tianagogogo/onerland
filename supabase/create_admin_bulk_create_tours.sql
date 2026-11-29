-- 批量新增演出 RPC（备用迁移）
-- 依赖：public.security_admin_config、public.create_or_update_show(...)、public.tickets
-- 前端在函数缺失时会自动回退到单条新增接口；需要批量 RPC 时在 SQL Editor 执行本文件。

-- 管理员口令校验（内部函数，不对外授权）
CREATE OR REPLACE FUNCTION public._tours_admin_ok(p_admin_key text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_expected text := '';
BEGIN
  SELECT lower(btrim(coalesce(key_sha256, '')))
    INTO v_expected
    FROM public.security_admin_config
   WHERE id = 1;

  IF v_expected = '' THEN
    RAISE EXCEPTION 'Admin key hash not configured; run the security_admin_config update in fan_chants.sql'
      USING ERRCODE = '28000';
  END IF;

  IF encode(digest(btrim(coalesce(p_admin_key, '')), 'sha256'), 'hex') <> v_expected THEN
    RAISE EXCEPTION 'Unauthorized: invalid admin password' USING ERRCODE = '28000';
  END IF;

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public._tours_admin_ok(text) FROM PUBLIC;

CREATE OR REPLACE FUNCTION public.admin_bulk_create_tours(
  p_admin_key text,
  p_rows jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_item jsonb;
  v_created jsonb;
  v_id text;
  v_show_date date;
  v_count integer := 0;
  v_rows jsonb := '[]'::jsonb;
BEGIN
  PERFORM public._tours_admin_ok(p_admin_key);

  IF p_rows IS NULL OR jsonb_typeof(p_rows) <> 'array' THEN
    RAISE EXCEPTION 'p_rows must be a json array';
  END IF;

  IF to_regprocedure('public.create_or_update_show(text,text,text,text,text,text,text,text)') IS NULL THEN
    RAISE EXCEPTION 'create_or_update_show is missing; run supabase/fix_show_update_rpc.sql first';
  END IF;

  FOR v_item IN SELECT value FROM jsonb_array_elements(p_rows)
  LOOP
    IF btrim(coalesce(v_item->>'title', '')) = '' THEN
      CONTINUE;
    END IF;

    v_created := public.create_or_update_show(
      NULL,
      v_item->>'title',
      NULLIF(btrim(coalesce(v_item->>'ticket_time', '')), ''),
      NULLIF(btrim(coalesce(v_item->>'platform', '')), ''),
      NULLIF(btrim(coalesce(v_item->>'url', '')), ''),
      COALESCE(NULLIF(btrim(coalesce(v_item->>'status', '')), ''), 'scheduled'),
      NULLIF(btrim(coalesce(v_item->>'poster_url', '')), ''),
      NULL
    );

    v_id := v_created->>'id';
    IF v_id IS NULL OR btrim(v_id) = '' THEN
      RAISE EXCEPTION 'create_or_update_show returned no id';
    END IF;

    v_show_date := NULL;
    IF coalesce(v_item->>'show_date', '') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN
      v_show_date := (v_item->>'show_date')::date;
    END IF;

    UPDATE public.tickets
       SET city = NULLIF(btrim(coalesce(v_item->>'city', '')), ''),
           venue = NULLIF(btrim(coalesce(v_item->>'venue', '')), ''),
           series_name = NULLIF(btrim(coalesce(v_item->>'series_name', '')), ''),
           show_date = v_show_date
     WHERE id::text = btrim(v_id);

    v_count := v_count + 1;
    v_rows := v_rows || jsonb_build_array(jsonb_build_object(
      'id', v_id,
      'title', v_item->>'title'
    ));
  END LOOP;

  RETURN jsonb_build_object('ok', true, 'count', v_count, 'rows', v_rows);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_bulk_create_tours(text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_bulk_create_tours(text, jsonb) TO anon, authenticated;

NOTIFY pgrst, 'reload schema';
