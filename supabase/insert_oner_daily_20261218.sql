-- 2026-12-22 补录「ONER小日常」北京站上下集（B站：烤鸭集团）
insert into public.oner_daily_videos (category, title, bvid, page_num, start_sec, episode_date, episode_note, sort_order)
values
  ('ONER小日常', '「极尽声色」北京站（上）——七巡gogogo！', 'BV1k7mDzSEQG', 1, 0, '2026-12-16', null, 0),
  ('ONER小日常', '「极尽声色」北京站（下）——坚定地并肩走下去吧！', 'BV1PVUezGEwK', 1, 0, '2026-12-18', null, 0)
on conflict do nothing;
