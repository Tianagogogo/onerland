-- 单独更新单条演出记录的海报，避免整行回写造成并发覆盖与额外出站流量。
-- 兼容两种历史存储：tickets.poster_url 列（若存在）+ platform 内 META:/ARCHIVE: JSON 的 posterUrl。
-- 在 Supabase SQL Editor 执行一次即可。

CREATE OR REPLACE FUNCTION public.update_show_poster(
  p_show_id text,
  p_poster_url text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_platform text;
  v_prefix text := '';
  v_json_text text;
  v_meta jsonb;
  v_has_poster_column boolean := false;
  v_updated integer := 0;
BEGIN
  IF p_show_id IS NULL OR btrim(p_show_id) = '' THEN
    RAISE EXCEPTION 'p_show_id is required';
  END IF;

  SELECT platform
    INTO v_platform
    FROM public.tickets
   WHERE id::text = p_show_id
   LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'show not found: %', p_show_id;
  END IF;

  IF v_platform LIKE 'ARCHIVE:%' THEN
    v_prefix := 'ARCHIVE:';
    v_json_text := substr(v_platform, 9);
  ELSIF v_platform LIKE 'META:%' THEN
    v_prefix := 'META:';
    v_json_text := substr(v_platform, 6);
  ELSE
    v_json_text := coalesce(v_platform, '');
  END IF;

  BEGIN
    v_meta := CASE WHEN btrim(v_json_text) = '' THEN '{}'::jsonb ELSE v_json_text::jsonb END;
  EXCEPTION WHEN others THEN
    v_meta := '{}'::jsonb;
  END;

  IF jsonb_typeof(v_meta) <> 'object' THEN
    v_meta := '{}'::jsonb;
  END IF;

  v_meta := jsonb_set(v_meta, '{posterUrl}', to_jsonb(coalesce(p_poster_url, '')), true);

  SELECT EXISTS (
    SELECT 1
      FROM information_schema.columns
     WHERE table_schema = 'public'
       AND table_name = 'tickets'
       AND column_name = 'poster_url'
  ) INTO v_has_poster_column;

  IF v_has_poster_column THEN
    EXECUTE
      'UPDATE public.tickets SET poster_url = $1, platform = $2 WHERE id::text = $3'
      USING p_poster_url, v_prefix || v_meta::text, p_show_id;
  ELSE
    EXECUTE
      'UPDATE public.tickets SET platform = $1 WHERE id::text = $2'
      USING v_prefix || v_meta::text, p_show_id;
  END IF;

  GET DIAGNOSTICS v_updated = ROW_COUNT;

  RETURN jsonb_build_object(
    'ok', v_updated > 0,
    'id', p_show_id,
    'poster_url', p_poster_url,
    'poster_bytes', octet_length(coalesce(p_poster_url, '')),
    'has_poster_column', v_has_poster_column
  );
END;
$$;

REVOKE ALL ON FUNCTION public.update_show_poster(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_show_poster(text, text) TO service_role;
