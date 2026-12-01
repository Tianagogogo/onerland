-- ONERLAND · 修复「商务档案」保存失败：artist 校验规则与线上旧约束不一致
-- 症状：更新/新增商务合作时报
--   new row for relation "brand_endorsements" violates check constraint "brand_endorsements_artist_check"
-- 原因：线上还残留旧约束（名字是 *_artist_check，只认「ONER全员」），
--       而 20261130 的迁移只删了 *_artist_chk（名字不同，没删到）。
-- 本脚本按「名字模糊匹配」把所有 artist 相关 check 约束删掉，再统一重建为同时接受 ONER 与 ONER全员。
-- 幂等，可重复执行。

begin;

-- 1) 商务档案主表
do $$
declare c record;
begin
  for c in
    select conname
    from pg_constraint
    where conrelid = 'public.brand_endorsements'::regclass
      and contype = 'c'
      and conname ilike '%artist%'
  loop
    execute format('alter table public.brand_endorsements drop constraint %I', c.conname);
  end loop;
end $$;

alter table public.brand_endorsements
  add constraint brand_endorsements_artist_ok
  check (artist is null or artist in ('ONER', 'ONER全员', '岳岳', '木子洋', '灵超'));

-- 2) 粉丝投稿表（同一套取值）
do $$
declare c record;
begin
  for c in
    select conname
    from pg_constraint
    where conrelid = 'public.oner_endorsement_submissions'::regclass
      and contype = 'c'
      and conname ilike '%artist%'
  loop
    execute format('alter table public.oner_endorsement_submissions drop constraint %I', c.conname);
  end loop;
end $$;

alter table public.oner_endorsement_submissions
  add constraint oner_endorsement_submissions_artist_ok
  check (artist is null or artist in ('ONER', 'ONER全员', '岳岳', '木子洋', '灵超'));

notify pgrst, 'reload schema';

commit;
