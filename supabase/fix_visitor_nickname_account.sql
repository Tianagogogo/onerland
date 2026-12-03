-- 访客昵称绑定登录账号：同一账号在手机 / 电脑共用同一个昵称
-- 背景：昵称原先只按设备 hash 占坑，换设备登录后既读不到原昵称，也因全局查重被判「已被使用」
-- 可重复执行（幂等）

-- 1) 昵称表增加账号归属列
alter table public.oner_visitor_nicknames
  add column if not exists account_key text;

-- 2) 去掉「一个昵称只能有一行」的硬唯一约束：
--    同一账号的多台设备会各留一行同昵称，改由 RPC 按「账号归属」判重
alter table public.oner_visitor_nicknames
  drop constraint if exists oner_visitor_nicknames_nickname_lower_key;

do $$
declare
  r record;
begin
  for r in
    select conname
      from pg_constraint
     where conrelid = 'public.oner_visitor_nicknames'::regclass
       and contype = 'u'
       and pg_get_constraintdef(oid) like '%(nickname_lower)%'
  loop
    execute format('alter table public.oner_visitor_nicknames drop constraint %I', r.conname);
  end loop;
end $$;

drop index if exists public.oner_visitor_nicknames_nickname_lower_key;

create index if not exists oner_visitor_nicknames_lower_idx
  on public.oner_visitor_nicknames (nickname_lower);

create index if not exists oner_visitor_nicknames_account_idx
  on public.oner_visitor_nicknames (account_key);

-- 3) 认领昵称：带账号时按账号判重，同账号跨设备可复用同一昵称
create or replace function public.claim_visitor_nickname(
  p_nickname text,
  p_visitor_hash text,
  p_account_key text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_nick text;
  v_nick_lower text;
  v_compact text;
  v_hash text;
  v_account text;
  v_owner text;
begin
  v_hash := btrim(coalesce(p_visitor_hash, ''));
  if char_length(v_hash) < 8 then
    return jsonb_build_object('ok', false, 'message', '访客标识无效，请刷新页面后重试', 'nickname', null);
  end if;

  if p_nickname is null or p_nickname ~ '[[:cntrl:]]' then
    return jsonb_build_object('ok', false, 'message', '昵称需为 1～16 个字符，请勿输入换行或控制符号', 'nickname', null);
  end if;

  v_nick := btrim(regexp_replace(coalesce(p_nickname, ''), '^[[:space:]]+|[[:space:]]+$', '', 'g'));
  if char_length(v_nick) < 1 or char_length(v_nick) > 16 then
    return jsonb_build_object('ok', false, 'message', '昵称需为 1～16 个字符', 'nickname', null);
  end if;

  v_compact := lower(regexp_replace(v_nick, '[[:space:].·•_\-—－]+', '', 'g'));
  v_nick_lower := lower(v_nick);

  if v_compact ~ '(官方|管理员|客服|版主|超话主持|工作室|官微|admin|administrator|oner|坤音|岳岳|木子洋|灵超|岳明辉|李振洋|李英超|pinkray|kwin|didi)' then
    return jsonb_build_object('ok', false, 'message', '昵称包含敏感词或官方/艺人保留词，请修改后再试', 'nickname', null);
  end if;

  if v_compact ~ '(加微信|加v|vx|代购|出售|收购|私聊|扫码|二维码|兼职|返利|博彩|赌博|贷款|发票|办证|刷单|推广|广告|加群|qq群|点击链接)' then
    return jsonb_build_object('ok', false, 'message', '昵称包含敏感词或官方/艺人保留词，请修改后再试', 'nickname', null);
  end if;

  if v_compact ~ '(傻逼|煞笔|智障|脑残|贱人|婊子|去死|死全家|色情|约炮|裸聊|操你|滚蛋)' then
    return jsonb_build_object('ok', false, 'message', '昵称包含敏感词或官方/艺人保留词，请修改后再试', 'nickname', null);
  end if;

  if v_compact ~ '(反动|颠覆国家|分裂国家|恐怖主义|邪教|政治敏感)' then
    return jsonb_build_object('ok', false, 'message', '昵称包含敏感词或官方/艺人保留词，请修改后再试', 'nickname', null);
  end if;

  v_account := btrim(coalesce(p_account_key, ''));
  v_owner := case when v_account <> '' then 'a:' || v_account else 'v:' || v_hash end;

  -- 全局防重名：同账号（任意设备）或同设备可复用；其他归属不可占用
  if exists (
    select 1
    from public.oner_visitor_nicknames n
    where n.nickname_lower = v_nick_lower
      and (case when coalesce(n.account_key, '') <> '' then 'a:' || n.account_key else 'v:' || n.visitor_hash end) <> v_owner
  ) then
    return jsonb_build_object(
      'ok', false,
      'message', '该昵称已被其他万能人使用；若这是你自己的昵称，请在原设备登录并刷新一次，再回来同步～',
      'nickname', null
    );
  end if;

  insert into public.oner_visitor_nicknames (visitor_hash, nickname, nickname_lower, account_key, updated_at)
  values (v_hash, v_nick, v_nick_lower, nullif(v_account, ''), now())
  on conflict (visitor_hash) do update
    set nickname = excluded.nickname,
        nickname_lower = excluded.nickname_lower,
        account_key = coalesce(excluded.account_key, public.oner_visitor_nicknames.account_key),
        updated_at = now();

  return jsonb_build_object('ok', true, 'message', '昵称保存成功', 'nickname', v_nick);
end;
$$;

grant execute on function public.claim_visitor_nickname(text, text, text) to anon, authenticated;

-- 2 参数旧签名保留，避免旧缓存页面调用报错
create or replace function public.claim_visitor_nickname(
  p_nickname text,
  p_visitor_hash text
)
returns jsonb
language sql
security definer
set search_path = public
as $$ select public.claim_visitor_nickname(p_nickname, p_visitor_hash, ''); $$;

grant execute on function public.claim_visitor_nickname(text, text) to anon, authenticated;

-- 4) 把当前设备已占用的昵称挂到登录账号上（登录时调用）
create or replace function public.bind_visitor_nickname_account(
  p_visitor_hash text,
  p_account_key text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_hash text := btrim(coalesce(p_visitor_hash, ''));
  v_account text := btrim(coalesce(p_account_key, ''));
begin
  if char_length(v_hash) < 8 or v_account = '' then
    return jsonb_build_object('ok', false, 'message', '参数无效');
  end if;
  update public.oner_visitor_nicknames
     set account_key = v_account,
         updated_at = now()
   where visitor_hash = v_hash;
  return jsonb_build_object('ok', true);
end;
$$;

grant execute on function public.bind_visitor_nickname_account(text, text) to anon, authenticated;

-- 5) 读取账号昵称：同账号任意设备的昵称优先，其次当前设备
create or replace function public.fetch_visitor_nickname(
  p_visitor_hash text,
  p_account_key text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_hash text := btrim(coalesce(p_visitor_hash, ''));
  v_account text := btrim(coalesce(p_account_key, ''));
  v_nick text;
begin
  select n.nickname into v_nick
    from public.oner_visitor_nicknames n
   where (v_account <> '' and n.account_key = v_account)
      or (v_hash <> '' and n.visitor_hash = v_hash)
   order by (case when v_account <> '' and n.account_key = v_account then 1 else 0 end) desc,
            n.updated_at desc
   limit 1;

  if v_nick is null then
    return jsonb_build_object('ok', false, 'nickname', null);
  end if;
  return jsonb_build_object('ok', true, 'nickname', v_nick);
end;
$$;

grant execute on function public.fetch_visitor_nickname(text, text) to anon, authenticated;

notify pgrst, 'reload schema';
