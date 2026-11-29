-- ============================================================
-- 2022「镜象环游记 (ONER CIRCUS SHOW)」标题精准清洗
-- 表结构：public.tickets.title 为文本编码
--   近期演出：artist|city|venue|YYYY-MM-DD|slot
--   往日档案：ARCHIVE|artist|title|YYYY-MM-DD
-- 仅处理 2022 年记录，可重复执行。
-- ============================================================

-- 1) 往日档案：纯城市名（厦门 / 厦门站）→ 标准巡演名
UPDATE public.tickets AS t
SET title = regexp_replace(
      t.title,
      '^(ARCHIVE\|[^|]*\|)[^|]*\|',
      E'\\1镜象环游记 (ONER CIRCUS SHOW) · '
        || regexp_replace(split_part(t.title, '|', 3), '站$', '')
        || '站|'
    )
WHERE t.title LIKE 'ARCHIVE|%'
  AND split_part(t.title, '|', 3) ~ '^[一-龥]{2,6}站?$'
  AND (
    (t.ticket_time >= '2022-01-01' AND t.ticket_time < '2023-01-01')
    OR t.title ~ '2022-'
  );

-- 2) 近期演出：纯城市名（厦门 / 厦门站）→ 标准巡演名
UPDATE public.tickets AS t
SET title = regexp_replace(
      t.title,
      '^([^|]*)\|[^|]*\|',
      E'\\1|镜象环游记 (ONER CIRCUS SHOW) · '
        || regexp_replace(split_part(t.title, '|', 2), '站$', '')
        || '站|'
    )
WHERE t.title NOT LIKE 'ARCHIVE|%'
  AND array_length(string_to_array(t.title, '|'), 1) >= 4
  AND split_part(t.title, '|', 2) ~ '^[一-龥]{2,6}站?$'
  AND (
    (t.ticket_time >= '2022-01-01' AND t.ticket_time < '2023-01-01')
    OR t.title ~ '2022-'
  );

-- 3) 往日档案：镜像寻游记 / 镜象寻游记 / 镜像巡游记 / 镜象巡游记 / 镜像环游记 → 标准巡演名
UPDATE public.tickets AS t
SET title = regexp_replace(
      t.title,
      '^(ARCHIVE\|[^|]*\|)[^|]*\|',
      E'\\1镜象环游记 (ONER CIRCUS SHOW) · '
        || regexp_replace(
             btrim(regexp_replace(split_part(t.title, '|', 3), '^.*[·・][[:space:]]*', '')),
             '站$', ''
           )
        || '站|'
    )
WHERE t.title LIKE 'ARCHIVE|%'
  AND split_part(t.title, '|', 3) ~ '(镜像|镜象).*(寻游|巡游|环游)'
  AND split_part(t.title, '|', 3) ~ '[·・]'
  AND (
    (t.ticket_time >= '2022-01-01' AND t.ticket_time < '2023-01-01')
    OR t.title ~ '2022-'
  );

-- 4) 近期演出：旧巡演名 / 错别字 → 标准巡演名
UPDATE public.tickets AS t
SET title = regexp_replace(
      t.title,
      '^([^|]*)\|[^|]*\|',
      E'\\1|镜象环游记 (ONER CIRCUS SHOW) · '
        || regexp_replace(
             btrim(regexp_replace(split_part(t.title, '|', 2), '^.*[·・][[:space:]]*', '')),
             '站$', ''
           )
        || '站|'
    )
WHERE t.title NOT LIKE 'ARCHIVE|%'
  AND array_length(string_to_array(t.title, '|'), 1) >= 4
  AND split_part(t.title, '|', 2) ~ '(镜像|镜象).*(寻游|巡游|环游)'
  AND split_part(t.title, '|', 2) ~ '[·・]'
  AND (
    (t.ticket_time >= '2022-01-01' AND t.ticket_time < '2023-01-01')
    OR t.title ~ '2022-'
  );

-- 5) 预览：执行后直接在 Supabase 结果面板核对全部 2022 镜象环游记场次
SELECT
  id,
  title,
  ticket_time
FROM public.tickets
WHERE position('镜象环游记 (ONER CIRCUS SHOW)' in title) > 0
  AND (
    (ticket_time >= '2022-01-01' AND ticket_time < '2023-01-01')
    OR title ~ '2022-'
  )
ORDER BY ticket_time NULLS LAST, id;

NOTIFY pgrst, 'reload schema';
