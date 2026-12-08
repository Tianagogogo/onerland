-- ============================================================
-- ONERLAND 反馈匿名写入限流（2026-12-26 额度恢复后执行一次）
-- 背景：site_feedback 对 anon 开放 INSERT，代码层无服务端频率限制，
-- 存在刷库/耗 Egress 风险。本迁移：
--   1) 记录提交者真实出口 IP（CF-Connecting-IP，回退 X-Real-IP / XFF）
--   2) 同一 IP 每小时最多 10 条（NAT/校园网共享 IP 下仍偏宽松）
-- 说明：
--   - 触发器为 SECURITY DEFINER，计数不受 anon RLS 影响；只存 IP，不存正文。
--   - 若站点已有 public.security_client_ip()，本文件会复用同名逻辑但不依赖它。
--   - 执行后可用 anon key 连发 11 条验证第 11 条返回 22023 / rate_limited。
-- ============================================================

alter table public.site_feedback
  add column if not exists client_ip inet;

create or replace function public.feedback_client_ip()
returns text
language plpgsql
stable
as $$
declare
  hdr json;
  ip  text;
begin
  begin
    hdr := coalesce(current_setting('request.headers', true), '{}')::json;
  exception when others then
    hdr := '{}'::json;
  end;

  ip := coalesce(hdr->>'cf-connecting-ip', '');
  if ip = '' then ip := coalesce(hdr->>'x-real-ip', ''); end if;
  if ip = '' then ip := split_part(coalesce(hdr->>'x-forwarded-for', ''), ',', 1); end if;
  ip := btrim(ip);
  if ip = '' then ip := '0.0.0.0'; end if;
  return ip;
end;
$$;

create or replace function public.site_feedback_rate_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ip   inet;
  v_count int;
begin
  begin
    v_ip := public.feedback_client_ip()::inet;
  exception when others then
    v_ip := null;
  end;

  new.client_ip := v_ip;

  if v_ip is not null then
    select count(*)
      into v_count
      from public.site_feedback
     where client_ip = v_ip
       and created_at > now() - interval '1 hour';

    if v_count >= 10 then
      raise exception 'rate_limited: too many feedback submissions'
        using errcode = '22023';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_site_feedback_rate_limit on public.site_feedback;
create trigger trg_site_feedback_rate_limit
  before insert on public.site_feedback
  for each row execute function public.site_feedback_rate_limit();

-- 可选：按 IP 清理 90 天前的 IP 记录（正文保留，仅去标识），需要时手动执行：
-- update public.site_feedback set client_ip = null
--  where created_at < now() - interval '90 days' and client_ip is not null;
