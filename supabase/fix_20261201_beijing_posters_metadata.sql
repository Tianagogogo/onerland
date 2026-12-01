-- ============================================================
-- 紧急修复：「极尽声色」北京站 2026-12-05 / 12-06 标题、场馆、票价、海报
-- 背景：线上历史行把完整巡演名写进了 city 槽位，且 12-06 标题残留重复分隔符；
--       两条记录的海报虽仍在上传桶内，但前端记录曾短暂失去 posterUrl，显示为「海报暂缺」。
-- 目标：title 只保留标准站次标题，city 只保留「北京」，并回填场馆 / 票价 / 海报。
-- 幂等：重复执行结果一致；仅改这两条，不影响其它演出。
-- 执行：Supabase Dashboard → SQL Editor 整段执行。
-- ============================================================

-- 1) 2026-12-05 近期记录：城市槽位被写成完整巡演名，槽位为空
UPDATE public.tickets
SET
  title = 'ONER|北京|华熙生物·润百颜ECM中心|2026-12-05|19:30',
  platform = 'META:' || (
    COALESCE(NULLIF(regexp_replace(platform, '^(ARCHIVE|META):', ''), '')::jsonb, '{}'::jsonb)
    || jsonb_build_object(
      'city', '北京',
      'venue', '华熙生物·润百颜ECM中心',
      'theme', '「极尽声色」巡回演唱会',
      'category', 'tour',
      'subType', 'tour',
      'date', '2026-12-05',
      'slot', '19:30',
      'prices', '380/580/780/980/1180/1380',
      'posterUrl', 'https://xtgkepaqikpzvmpkoxsa.supabase.co/storage/v1/object/public/posters/shows/2026-12-05/1796056627428-bfsydz.jpg'
    )
  )::text
WHERE id = 132
  AND title ~ '(极尽声色|极致声色|极至声色|极尽生色)';

-- 2) 2026-12-06 档案记录：标题重复分隔符 + 元数据城市误写为纯城市名
UPDATE public.tickets
SET
  title = 'ARCHIVE|ONER|「极尽声色」巡回演唱会·北京站|2026-12-06',
  platform = 'ARCHIVE:' || (
    COALESCE(NULLIF(regexp_replace(platform, '^(ARCHIVE|META):', ''), '')::jsonb, '{}'::jsonb)
    || jsonb_build_object(
      'city', '北京',
      'venue', '华熙生物·润百颜ECM中心',
      'theme', '「极尽声色」巡回演唱会',
      'category', 'tour',
      'subType', 'tour',
      'date', '2026-12-06',
      'prices', '380/580/780/980/1180/1380',
      'posterUrl', 'https://xtgkepaqikpzvmpkoxsa.supabase.co/storage/v1/object/public/posters/shows/2026-12-06/1796056630671-ugmz6i.jpg'
    )
  )::text
WHERE id = 133
  AND title ~ '(极尽声色|极致声色|极至声色|极尽生色)';

-- 3) 核对：两场标题、城市、场馆、票价、海报齐全
SELECT
  id,
  title,
  ticket_time,
  (regexp_replace(platform, '^(ARCHIVE|META):', '')::jsonb ->> 'city') AS city,
  (regexp_replace(platform, '^(ARCHIVE|META):', '')::jsonb ->> 'venue') AS venue,
  (regexp_replace(platform, '^(ARCHIVE|META):', '')::jsonb ->> 'prices') AS prices,
  (regexp_replace(platform, '^(ARCHIVE|META):', '')::jsonb ->> 'posterUrl') AS poster
FROM public.tickets
WHERE id IN (132, 133)
ORDER BY id;

NOTIFY pgrst, 'reload schema';
