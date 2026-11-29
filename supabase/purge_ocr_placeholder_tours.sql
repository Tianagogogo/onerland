-- ============================================================
-- 物理清除 OCR 脏占位巡演记录（幂等，可重复执行）
-- 表：public.tickets
-- 标题编码：
--   近期演出：artist|city|venue|YYYY-MM-DD|slot
--   往日档案：ARCHIVE|artist|title|YYYY-MM-DD
-- 覆盖：标题为空 / 识别场次 / 场馆待补充 的 OCR 失败残留
-- ============================================================

BEGIN;

DELETE FROM public.tickets AS t
WHERE btrim(coalesce(t.title, '')) = ''
   OR btrim(t.title) = '识别场次'
   OR btrim(split_part(t.title, '|', 2)) = '识别场次'
   OR btrim(split_part(t.title, '|', 3)) = '识别场次'
   OR (
        t.title LIKE 'ARCHIVE|%'
        AND btrim(split_part(t.title, '|', 3)) IN ('识别场次', '待定场次')
      )
   OR (
        btrim(split_part(t.title, '|', 2)) = ''
        AND btrim(split_part(t.title, '|', 3)) IN ('场馆待补充', '场馆待定', '待补充场馆')
      );

COMMIT;

NOTIFY pgrst, 'reload schema';
