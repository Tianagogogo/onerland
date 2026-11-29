-- 访客昵称全局防重名 + 敏感词 / 官方冒充词拦截
-- 可重复执行（幂等）

create table if not exists public.oner_visitor_nicknames (
  visitor_hash text primary key,
  nickname text not null,
  nickname_lower text not null unique,
  updated_at timestamptz not null default now()
);

alter table public.oner_visitor_nicknames enable row level security;

-- 匿名用户不能直接读写昵称表，统一走下方安全 RPC
revoke all on table public.oner_visitor_nicknames from anon, authenticated;
revoke all on table public.oner_visitor_nicknames from public;

create or replace function public.claim_visitor_nickname(
  p_nickname text,
  p_visitor_hash text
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
begin
  -- 基础访客标识校验
  v_hash := btrim(coalesce(p_visitor_hash, ''));
  if char_length(v_hash) < 8 then
    return jsonb_build_object(
      'ok', false,
      'message', '访客标识无效，请刷新页面后重试',
      'nickname', null
    );
  end if;

  -- 去除首尾空白，拦截换行 / 制表符等控制字符
  if p_nickname is null or p_nickname ~ '[[:cntrl:]]' then
    return jsonb_build_object(
      'ok', false,
      'message', '昵称需为 1～16 个字符，请勿输入换行或控制符号',
      'nickname', null
    );
  end if;

  v_nick := btrim(regexp_replace(coalesce(p_nickname, ''), '^[[:space:]]+|[[:space:]]+$', '', 'g'));

  if char_length(v_nick) < 1 or char_length(v_nick) > 16 then
    return jsonb_build_object(
      'ok', false,
      'message', '昵称需为 1～16 个字符',
      'nickname', null
    );
  end if;

  -- 归一化：去掉空格、点号、横杠等干扰后再做敏感词匹配
  v_compact := lower(regexp_replace(v_nick, '[[:space:].·•_\-—－]+', '', 'g'));
  v_nick_lower := lower(v_nick);

  -- 冒充官方 / 艺人本人及工作人员保留词
  if v_compact ~ '(官方|管理员|客服|版主|超话主持|工作室|官微|admin|administrator|oner|坤音|岳岳|木子洋|灵超|岳明辉|李振洋|李英超|pinkray|kwin|didi)' then
    return jsonb_build_object(
      'ok', false,
      'message', '昵称包含敏感词或官方/艺人保留词，请修改后再试',
      'nickname', null
    );
  end if;

  -- 引流广告 / 交易类词汇
  if v_compact ~ '(加微信|加v|vx|代购|出售|收购|私聊|扫码|二维码|兼职|返利|博彩|赌博|贷款|发票|办证|刷单|推广|广告|加群|qq群|点击链接)' then
    return jsonb_build_object(
      'ok', false,
      'message', '昵称包含敏感词或官方/艺人保留词，请修改后再试',
      'nickname', null
    );
  end if;

  -- 低俗辱骂类词汇
  if v_compact ~ '(傻逼|煞笔|智障|脑残|贱人|婊子|去死|死全家|色情|约炮|裸聊|操你|滚蛋)' then
    return jsonb_build_object(
      'ok', false,
      'message', '昵称包含敏感词或官方/艺人保留词，请修改后再试',
      'nickname', null
    );
  end if;

  -- 通用违禁表述
  if v_compact ~ '(反动|颠覆国家|分裂国家|恐怖主义|邪教|政治敏感)' then
    return jsonb_build_object(
      'ok', false,
      'message', '昵称包含敏感词或官方/艺人保留词，请修改后再试',
      'nickname', null
    );
  end if;

  -- 全局防重名：同一访客可以保留 / 修改自己的昵称，其他访客不可重复
  if exists (
    select 1
    from public.oner_visitor_nicknames n
    where n.nickname_lower = v_nick_lower
      and n.visitor_hash <> v_hash
  ) then
    return jsonb_build_object(
      'ok', false,
      'message', '该昵称已被其他万能人使用，换一个吧～',
      'nickname', null
    );
  end if;

  begin
    insert into public.oner_visitor_nicknames (visitor_hash, nickname, nickname_lower, updated_at)
    values (v_hash, v_nick, v_nick_lower, now())
    on conflict (visitor_hash) do update
      set nickname = excluded.nickname,
          nickname_lower = excluded.nickname_lower,
          updated_at = now();
  exception
    when unique_violation then
      return jsonb_build_object(
        'ok', false,
        'message', '该昵称已被其他万能人使用，换一个吧～',
        'nickname', null
      );
  end;

  return jsonb_build_object(
    'ok', true,
    'message', '昵称保存成功',
    'nickname', v_nick
  );
end;
$$;

grant execute on function public.claim_visitor_nickname(text, text) to anon, authenticated;

notify pgrst, 'reload schema';
