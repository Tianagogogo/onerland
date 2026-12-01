-- 商务档案合作对象兼容：同时接受 ONER 与 ONER全员，避免前端/旧 RPC 任一侧校验失败
-- 可重复执行；不修改任何现有数据

alter table public.brand_endorsements
  drop constraint if exists brand_endorsements_artist_chk;

alter table public.brand_endorsements
  add constraint brand_endorsements_artist_chk
  check (artist in ('ONER', 'ONER全员', '岳岳', '木子洋', '灵超'));

alter table public.oner_endorsement_submissions
  drop constraint if exists oner_endorsement_submissions_artist_check;

alter table public.oner_endorsement_submissions
  add constraint oner_endorsement_submissions_artist_check
  check (artist in ('ONER', 'ONER全员', '岳岳', '木子洋', '灵超'));

notify pgrst, 'reload schema';
