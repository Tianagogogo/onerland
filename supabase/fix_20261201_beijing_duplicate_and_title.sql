-- ============================================================
-- 北京站数据清理：删除 2026-12-05 无海报的重复场次 + 修正标题
-- 现状：北京站同一场次被重复录入，一条带完整海报、一条海报为空；
--       且历史批量修复脚本把标题写成了「「极尽声色」巡回演唱会· · 北京站」（重复分隔符）。
-- 目标：只保留带海报的一条，标题统一为「「极尽声色」巡回演唱会·北京站」。
-- 全部语句可重复执行（幂等）。
-- 执行方式：Supabase Dashboard → SQL Editor 整段执行（需要 service_role 权限）。
--           前端 js/admin-ui.js 的 reconcilePosterlessDuplicateShows() 与
--           reconcileTourSeriesTitleTypos() 在管理员登录后也会做同样的自愈。
-- ============================================================

-- 0) 先看现状：北京站相关记录与海报有无
SELECT
  id,
  title,
  ticket_time,
  (platform ~ '"posterUrl"[[:space:]]*:[[:space:]]*"[^"]+') AS has_poster
FROM public.tickets
WHERE title ~ '北京站'
ORDER BY ticket_time NULLS LAST, id;

-- 1) 删除重复的空海报场次：同一日期 + 同一城市站 + 同一专题，
--    组内已存在带海报的记录时，删掉所有 posterUrl 为空 / 空字符串的重复项
DELETE FROM public.tickets AS t
USING public.tickets AS k
WHERE t.id <> k.id
  AND t.title LIKE 'ARCHIVE|%'
  AND k.title LIKE 'ARCHIVE|%'
  AND t.title ~ '(极尽声色|极致声色|极至声色|极尽生色)'
  AND k.title ~ '(极尽声色|极致声色|极至声色|极尽生色)'
  AND t.title ~ '北京站'
  AND k.title ~ '北京站'
  AND split_part(t.title, '|', 4) = split_part(k.title, '|', 4)
  AND split_part(t.title, '|', 4) = '2026-12-05'
  -- 同一天不同开场时间（如下午场 / 晚场）视为两场真实演出，绝不删除
  AND t.ticket_time::time = k.ticket_time::time
  AND t.platform !~ '"posterUrl"[[:space:]]*:[[:space:]]*"[^"]+'
  AND k.platform ~ '"posterUrl"[[:space:]]*:[[:space:]]*"https?://[^"]+';

-- 1b) 近期演出表（artist|city|venue|date|slot）同样处理
DELETE FROM public.tickets AS t
USING public.tickets AS k
WHERE t.id <> k.id
  AND t.title NOT LIKE 'ARCHIVE|%'
  AND k.title NOT LIKE 'ARCHIVE|%'
  AND t.title ~ '(极尽声色|极致声色|极至声色|极尽生色)'
  AND k.title ~ '(极尽声色|极致声色|极至声色|极尽生色)'
  AND t.title ~ '北京站'
  AND k.title ~ '北京站'
  AND split_part(t.title, '|', 4) = split_part(k.title, '|', 4)
  AND split_part(t.title, '|', 4) = '2026-12-05'
  -- 同一天不同开场时间（如下午场 / 晚场）视为两场真实演出，绝不删除
  AND t.ticket_time::time = k.ticket_time::time
  AND t.platform !~ '"posterUrl"[[:space:]]*:[[:space:]]*"[^"]+'
  AND k.platform ~ '"posterUrl"[[:space:]]*:[[:space:]]*"https?://[^"]+';

-- 2) 修正标题错字与重复分隔符：往日档案（ARCHIVE|artist|title|date）
UPDATE public.tickets
SET title = regexp_replace(
      regexp_replace(
        regexp_replace(title, '(极致声色|极至声色|极尽生色)', '极尽声色', 'g'),
        '([·・])[[:space:]]*[·・]+', '\1', 'g'
      ),
      '·[[:space:]]+', '·', 'g'
    )
WHERE title LIKE 'ARCHIVE|%'
  AND title ~ '(极尽声色|极致声色|极至声色|极尽生色)';

-- 2b) 近期演出（artist|city|venue|date|slot）
UPDATE public.tickets
SET title = regexp_replace(
      regexp_replace(
        regexp_replace(title, '(极致声色|极至声色|极尽生色)', '极尽声色', 'g'),
        '([·・])[[:space:]]*[·・]+', '\1', 'g'
      ),
      '·[[:space:]]+', '·', 'g'
    )
WHERE title NOT LIKE 'ARCHIVE|%'
  AND title ~ '(极尽声色|极致声色|极至声色|极尽生色)';

-- 3) 核对：北京站应只剩两条带海报记录，标题均为「「极尽声色」巡回演唱会·北京站」
SELECT
  id,
  title,
  ticket_time,
  (platform ~ '"posterUrl"[[:space:]]*:[[:space:]]*"[^"]+') AS has_poster
FROM public.tickets
WHERE title ~ '(极尽声色|极致声色|极至声色|极尽生色)'
ORDER BY ticket_time NULLS LAST, id;

NOTIFY pgrst, 'reload schema';
