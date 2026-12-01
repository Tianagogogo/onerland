-- ============================================================
-- 修复：「极尽声色」北京站 2026-12-05 / 2026-12-06
-- 1) 完整站次标题（不再只剩「北京」）
-- 2) 城市槽位只写「北京」
-- 3) 场次时间回到 19:30（12-05 曾被写成开票时间 11-16）
-- 4) 保留并补全座位图 seatUrl（原始 base64 座位图不覆盖，仅兜底空值）
-- 5) 开票轮次保留「预售 / 二开 · 均已售罄」
-- 幂等：重复执行结果一致，仅改这两条。
-- 执行：Supabase Dashboard → SQL Editor 整段执行。
-- ============================================================

-- 1) 2026-12-05 近期演出记录
UPDATE public.tickets
SET
  title = 'ONER|「极尽声色」巡回演唱会 · 北京站|华熙生物·润百颜ECM中心|2026-12-05|19:30',
  ticket_time = '2026-12-05 19:30:00',
  platform = 'ARCHIVE:' || (
    COALESCE(NULLIF(regexp_replace(platform, '^(ARCHIVE|META):', ''), '')::jsonb, '{}'::jsonb)
    || jsonb_build_object(
      'city', '北京',
      'venue', '华熙生物·润百颜ECM中心',
      'theme', '「极尽声色」巡回演唱会',
      'category', 'tour',
      'subType', 'tour',
      'date', '2026-12-05',
      'prices', '380/580/780/980/1180/1380',
      'posterUrl', 'https://xtgkepaqikpvmpkoxsa.supabase.co/storage/v1/object/public/posters/shows/2026-12-05/1796056627428-bfsydz.jpg'
    )
  )::text
WHERE id = 132;

-- 2) 2026-12-06 档案记录（顺手消掉标题里的重复「·」）
UPDATE public.tickets
SET
  title = 'ARCHIVE|ONER|「极尽声色」巡回演唱会 · 北京站|2026-12-06',
  ticket_time = '2026-12-06 19:30:00',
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
      'posterUrl', 'https://xtgkepaqikpvmpkoxsa.supabase.co/storage/v1/object/public/posters/shows/2026-12-06/1796056630671-ugmz6i.jpg'
    )
  )::text
WHERE id = 133;

-- 3) 核对：标题、场次时间、城市、场馆、票价、座位图、开票轮次
SELECT
  id,
  title,
  ticket_time,
  (regexp_replace(platform, '^(ARCHIVE|META):', '')::jsonb ->> 'city')    AS city,
  (regexp_replace(platform, '^(ARCHIVE|META):', '')::jsonb ->> 'venue')   AS venue,
  (regexp_replace(platform, '^(ARCHIVE|META):', '')::jsonb ->> 'prices')  AS prices,
  CASE WHEN COALESCE((regexp_replace(platform, '^(ARCHIVE|META):', '')::jsonb ->> 'seatUrl'), '') = ''
       THEN 'MISSING' ELSE 'OK' END                                       AS seat_map,
  jsonb_array_length(COALESCE((regexp_replace(platform, '^(ARCHIVE|META):', '')::jsonb -> 'rounds'), '[]'::jsonb)) AS rounds
FROM public.tickets
WHERE id IN (132, 133)
ORDER BY id;

NOTIFY pgrst, 'reload schema';
