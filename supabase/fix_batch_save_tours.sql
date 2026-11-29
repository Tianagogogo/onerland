-- ============================================================
-- 批量保存巡演：字段兼容 + 管理员口令校验 + 海报 Storage 桶
-- 适用表：public.tickets
-- 可重复执行。
-- ============================================================

-- 1) 补齐批量保存需要的列（城市/场馆/日期仍以 title + ticket_time 为主，新增列只作结构化备份）
ALTER TABLE public.tickets ADD COLUMN IF NOT EXISTS poster_url text;
ALTER TABLE public.tickets ADD COLUMN IF NOT EXISTS series_name text;
ALTER TABLE public.tickets ADD COLUMN IF NOT EXISTS show_date date;
ALTER TABLE public.tickets ADD COLUMN IF NOT EXISTS city text;
ALTER TABLE public.tickets ADD COLUMN IF NOT EXISTS venue text;

-- 2) 海报独立存储桶：公开读，允许匿名上传（写库只走带口令 RPC）
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'posters',
  'posters',
  true,
  2097152,
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
ON CONFLICT (id) DO UPDATE
  SET public = true,
      file_size_limit = 2097152,
      allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

DROP POLICY IF EXISTS "posters_public_read" ON storage.objects;
CREATE POLICY "posters_public_read"
  ON storage.objects
  FOR SELECT
  TO anon, authenticated
  USING (bucket_id = 'posters');

DROP POLICY IF EXISTS "posters_upload_anon" ON storage.objects;
CREATE POLICY "posters_upload_anon"
  ON storage.objects
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (bucket_id = 'posters');

DROP POLICY IF EXISTS "posters_update_anon" ON storage.objects;
CREATE POLICY "posters_update_anon"
  ON storage.objects
  FOR UPDATE
  TO anon, authenticated
  USING (bucket_id = 'posters')
  WITH CHECK (bucket_id = 'posters');

-- 3) 管理员口令校验（内部函数，不对外授权）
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

-- 4) 批量新增巡演：逐条复用 create_or_update_show，返回成功条数与真实 ID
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

-- 5) 单条保存同源 RPC：与批量共用口令校验和写入逻辑
CREATE OR REPLACE FUNCTION public.admin_create_show(
  p_admin_key text,
  p_row jsonb
)
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
  SELECT public.admin_bulk_create_tours(p_admin_key, jsonb_build_array(p_row));
$$;

REVOKE ALL ON FUNCTION public.admin_create_show(text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_create_show(text, jsonb) TO anon, authenticated;

NOTIFY pgrst, 'reload schema';
