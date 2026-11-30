-- 商务档案：合作对象 ONER全员 → ONER（存量数据 + 校验约束 + RPC 校验文案）
begin;

update public.brand_endorsements set artist = 'ONER' where artist = 'ONER全员';
update public.oner_endorsement_submissions set artist = 'ONER' where artist = 'ONER全员';

alter table public.brand_endorsements alter column artist drop default;
alter table public.brand_endorsements alter column artist set default 'ONER';
alter table public.brand_endorsements drop constraint if exists brand_endorsements_artist_chk;
alter table public.brand_endorsements
  add constraint brand_endorsements_artist_chk
  check (artist in ('ONER', '岳岳', '木子洋', '灵超'));

alter table public.oner_endorsement_submissions alter column artist drop default;
alter table public.oner_endorsement_submissions alter column artist set default 'ONER';
alter table public.oner_endorsement_submissions drop constraint if exists oner_endorsement_submissions_artist_check;
alter table public.oner_endorsement_submissions
  add constraint oner_endorsement_submissions_artist_check
  check (artist in ('ONER', '岳岳', '木子洋', '灵超'));

-- 同步已部署 RPC 函数内的 'ONER全员' 字面量（校验白名单 / 默认值 / 提示文案）
do $$
declare r record; def text;
begin
  for r in
    select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and pg_get_functiondef(p.oid) like '%''ONER全员''%'
  loop
    def := pg_get_functiondef(r.oid);
    execute replace(def, '''ONER全员''', '''ONER''');
  end loop;
end $$;

commit;
