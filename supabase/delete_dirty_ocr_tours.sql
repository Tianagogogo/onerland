-- ============================================================
-- 清理 OCR 识别产生的脏巡演记录（幂等，可重复执行）
-- 真实表：public.tickets
-- 标题编码：
--   近期演出：artist|city|venue|YYYY-MM-DD|slot
--   往日档案：ARCHIVE|artist|title|YYYY-MM-DD
-- ============================================================

DELETE FROM public.tickets AS t
WHERE btrim(coalesce(t.title, '')) = ''
   OR btrim(t.title) = '识别场次'
   OR split_part(t.title, '|', 2) = '识别场次'
   OR split_part(t.title, '|', 3) = '识别场次'
   OR (
        t.title LIKE '%场馆待补充%'
        AND (
          t.title LIKE '%2026-11-29%'
          OR (t.ticket_time IS NOT NULL AND t.ticket_time::date = DATE '2026-11-29')
        )
      );

-- ============================================================
-- 管理员删除巡演兼容 RPC
-- 主键在线上为 bigint；这里统一用 id::text 比较，兼容 bigint / uuid / text。
-- 未命中时返回 ok=false + not found，不再静默假成功。
-- ============================================================
CREATE OR REPLACE FUNCTION public.admin_delete_show(
  p_id text,
  p_admin_key text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_expected text := '';
  v_deleted integer := 0;
  v_id text := btrim(coalesce(p_id, ''));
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

  IF v_id = '' THEN
    RETURN jsonb_build_object('ok', false, 'deleted', 0, 'error', 'missing id');
  END IF;

  DELETE FROM public.tickets
   WHERE id::text = v_id;

  GET DIAGNOSTICS v_deleted = ROW_COUNT;

  IF v_deleted = 0 THEN
    RETURN jsonb_build_object(
      'ok', false,
      'deleted', 0,
      'id', v_id,
      'error', 'not found',
      'message', '未找到该场次，可能已被删除或 ID 不属于云端巡演记录'
    );
  END IF;

  RETURN jsonb_build_object('ok', true, 'deleted', v_deleted, 'id', v_id);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_delete_show(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_delete_show(text, text) TO anon, authenticated;

NOTIFY pgrst, 'reload schema';
