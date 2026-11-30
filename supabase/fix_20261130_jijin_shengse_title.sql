-- ============================================================
-- 「极尽声色」巡演：北京站标题错字 & 命名统一
-- 背景：OCR / 手工录入把系列名写成「极致声色」，且只写「极致声色 · 北京站」，
--       与「「极尽声色」巡回演唱会·西安站」命名不一致，被拆成独立专题。
-- 表结构：public.tickets.title
--   近期演出：artist|city|venue|YYYY-MM-DD|slot
--   往日档案：ARCHIVE|artist|title|YYYY-MM-DD
-- 目标：统一为「「极尽声色」巡回演唱会·北京站」，meta.theme 统一为「「极尽声色」巡回演唱会」。
-- 全部语句可重复执行（幂等）。
-- 执行方式：Supabase Dashboard → SQL Editor 整段执行（需要 service_role 权限）。
--           前端 js/admin-ui.js 的 reconcileTourSeriesTitleTypos() 在管理员登录后也会做同样的自愈。
-- ============================================================

-- 1) 往日档案（ARCHIVE|artist|title|date）：站次式标题 → 标准巡演全名
WITH s AS (
  SELECT
    id,
    string_to_array(title, '|') AS p
  FROM public.tickets
  WHERE title LIKE 'ARCHIVE|%'
    AND array_length(string_to_array(title, '|'), 1) = 4
)
UPDATE public.tickets AS t
SET title = s.p[1] || '|' || s.p[2] || '|「极尽声色」巡回演唱会·'
          || regexp_replace(
               regexp_replace(
                 s.p[3],
                 '^[^|]*?[「《]?\s*(?:极致声色|极至声色|极尽生色|极尽声色)\s*[」》]?\s*(?:巡回演唱会)?\s*[·・\-—]?\s*',
                 ''
               ),
               '\s*站$', ''
             )
          || '站|' || s.p[4]
FROM s
WHERE t.id = s.id
  AND s.p[3] ~ '声色'
  AND s.p[3] ~ '站'
  AND (s.p[3] ~ '(极致声色|极至声色|极尽生色)' OR s.p[3] !~ '巡回演唱会');

-- 2) 近期演出（artist|city|venue|date|slot）：站次式城市 → 标准巡演全名
WITH s AS (
  SELECT
    id,
    string_to_array(title, '|') AS p
  FROM public.tickets
  WHERE title NOT LIKE 'ARCHIVE|%'
    AND array_length(string_to_array(title, '|'), 1) = 5
)
UPDATE public.tickets AS t
SET title = s.p[1] || '|「极尽声色」巡回演唱会·'
          || regexp_replace(
               regexp_replace(
                 s.p[2],
                 '^[^|]*?[「《]?\s*(?:极致声色|极至声色|极尽生色|极尽声色)\s*[」》]?\s*(?:巡回演唱会)?\s*[·・\-—]?\s*',
                 ''
               ),
               '\s*站$', ''
             )
          || '站|' || s.p[3] || '|' || s.p[4] || '|' || s.p[5]
FROM s
WHERE t.id = s.id
  AND s.p[2] ~ '声色'
  AND s.p[2] ~ '站'
  AND (s.p[2] ~ '(极致声色|极至声色|极尽生色)' OR s.p[2] !~ '巡回演唱会');

-- 3) platform 内的 meta：theme / series_name 统一为「「极尽声色」巡回演唱会」
--    用文本替换而不是 jsonb 重写，避免历史脏 JSON 导致整条语句报错，其余字段保持原样
UPDATE public.tickets
SET platform = regexp_replace(
      platform,
      '("(?:theme|series_name)"[[:space:]]*:[[:space:]]*")[^"]*?(?:极致声色|极至声色|极尽生色)[^"]*?(")',
      E'\\1「极尽声色」巡回演唱会\\2',
      'g'
    )
WHERE position('声色' IN platform) > 0
  AND platform ~ '"(?:theme|series_name)"[[:space:]]*:[[:space:]]*"[^"]*?(?:极致声色|极至声色|极尽生色)[^"]*?"';

-- 3b) platform 内的 city：只把错字换成正确写法，不改动站次信息
UPDATE public.tickets
SET platform = regexp_replace(platform, '(极致声色|极至声色|极尽生色)', '极尽声色', 'g')
WHERE position('声色' IN platform) > 0
  AND platform ~ '(极致声色|极至声色|极尽生色)';

-- 4) 核对：北京站两条记录应与西安/合肥站同样命名，theme 指向同一巡演专题
SELECT
  id,
  title,
  ticket_time
FROM public.tickets
WHERE position('声色' IN title) > 0
ORDER BY ticket_time NULLS LAST, id;

NOTIFY pgrst, 'reload schema';
