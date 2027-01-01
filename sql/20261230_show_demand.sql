-- ============================================================
-- 2026-12-30 换票 / 拼房（同场需求模块）
-- 管理员试用先行：show_demand_settings.trial_open 默认 false，
-- 公开 RPC 在未开放时只允许持有管理员口令的请求通过，访客直调会被拒绝。
-- 公开表 show_demand_posts 不含任何联系方式 / owner_device_id；
-- 联系方式只存在 show_demand_private，仅通过安全 RPC 在双方同意后返回。
-- 执行方式：Supabase SQL Editor 整段执行；可重复执行。
-- ============================================================

create table if not exists public.show_demand_settings (
  id int primary key default 1 check (id = 1),
  trial_open boolean not null default false,
  updated_at timestamptz not null default now()
);
insert into public.show_demand_settings (id, trial_open) values (1, false)
on conflict (id) do nothing;

create table if not exists public.show_demand_posts (
  id bigserial primary key,
  show_id text not null,
  show_title text not null default '',
  show_date text not null default '',
  show_start_at timestamptz,
  show_end_at timestamptz,
  city text not null default '',
  venue text not null default '',
  kind text not null check (kind in ('swap', 'room')),
  subtype text not null,
  fields jsonb not null default '{}'::jsonb,
  note text not null default '',
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'hidden')),
  report_count int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  reviewed_at timestamptz
);
create index if not exists show_demand_posts_show_idx on public.show_demand_posts (show_id, kind, status, created_at desc);
create index if not exists show_demand_posts_status_idx on public.show_demand_posts (status, created_at desc);

create table if not exists public.show_demand_private (
  post_id bigint primary key references public.show_demand_posts(id) on delete cascade,
  show_id text not null,
  kind text not null check (kind in ('swap', 'room')),
  owner_device_id text not null,
  contact_type text not null default '微信号',
  contact_value text not null,
  admin_note text not null default ''
);
create unique index if not exists show_demand_private_owner_unique
  on public.show_demand_private (show_id, kind, owner_device_id);
create index if not exists show_demand_private_owner_idx
  on public.show_demand_private (owner_device_id, show_id);

create table if not exists public.show_demand_contacts (
  id bigserial primary key,
  post_id bigint not null references public.show_demand_posts(id) on delete cascade,
  requester_device_id text not null,
  requester_note text not null default '',
  contact_type text not null default '微信号',
  contact_value text not null,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'rejected')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (post_id, requester_device_id)
);
create index if not exists show_demand_contacts_post_idx on public.show_demand_contacts (post_id, status);

create table if not exists public.show_demand_reports (
  id bigserial primary key,
  post_id bigint not null references public.show_demand_posts(id) on delete cascade,
  reporter_device_id text not null,
  reason text not null default '',
  created_at timestamptz not null default now(),
  unique (post_id, reporter_device_id)
);

create table if not exists public.show_demand_bans (
  device_id text primary key,
  reason text not null default '',
  created_at timestamptz not null default now()
);

-- 公开表允许匿名读取，但 RLS 仅放开「审核通过且未过期」；所有写操作只走安全 RPC
alter table public.show_demand_posts enable row level security;
alter table public.show_demand_private enable row level security;
alter table public.show_demand_contacts enable row level security;
alter table public.show_demand_reports enable row level security;
alter table public.show_demand_bans enable row level security;
alter table public.show_demand_settings enable row level security;

revoke all on public.show_demand_posts from public, anon, authenticated;
revoke all on public.show_demand_private from public, anon, authenticated;
revoke all on public.show_demand_contacts from public, anon, authenticated;
revoke all on public.show_demand_reports from public, anon, authenticated;
revoke all on public.show_demand_bans from public, anon, authenticated;
revoke all on public.show_demand_settings from public, anon, authenticated;
grant select on public.show_demand_posts to anon, authenticated;

drop policy if exists show_demand_posts_public_read on public.show_demand_posts;
create policy show_demand_posts_public_read on public.show_demand_posts
  for select to anon, authenticated
  using (status = 'approved' and (show_end_at is null or show_end_at >= now()));

-- 让 Supabase Realtime 能广播审核通过的公开行（客户端只把事件当刷新信号，不直接信任载荷）
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
       where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'show_demand_posts'
    ) then
      alter publication supabase_realtime add table public.show_demand_posts;
    end if;
  end if;
end $$;

-- ---------- 内部工具 ----------
create or replace function public._show_demand_admin_ok(p_admin_key text)
returns boolean
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  if public._feedback_admin_ok(p_admin_key) is not true then
    raise exception 'Unauthorized: invalid admin password' using errcode = '42501';
  end if;
  return true;
end $$;
revoke all on function public._show_demand_admin_ok(text) from public, anon, authenticated;

create or replace function public._show_demand_gate(p_admin_key text)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_open boolean := false;
begin
  select coalesce(trial_open, false) into v_open from public.show_demand_settings where id = 1;
  if v_open then return; end if;
  if public._feedback_admin_ok(p_admin_key) is not true then
    raise exception '换票拼房管理员试用中，暂未对访客开放' using errcode = '42501';
  end if;
end $$;
revoke all on function public._show_demand_gate(text) from public, anon, authenticated;

create or replace function public._show_demand_clean(p_text text, p_max int)
returns text
language sql
immutable
as $$
  select left(btrim(regexp_replace(coalesce(p_text, ''), '[[:cntrl:]]', '', 'g')), greatest(1, coalesce(p_max, 200)));
$$;

create or replace function public._show_demand_risk(p_text text)
returns boolean
language sql
immutable
as $$
  select coalesce(p_text, '') ~* '(黄牛|代拍|代抢|加价|加价转让|求购黄牛|代抢收费|转让票|内部票|刷单|兼职|出票|收票|求购票|二维码|引流|刷屏|https?://|www\.|1[3-9][0-9]{9}|微信号|加微信|加v|vx|wechat|手机号|电话联系)';
$$;

create or replace function public._show_demand_trial_open()
returns boolean
language sql
security definer
set search_path = public
as $$
  select coalesce((select trial_open from public.show_demand_settings where id = 1), false);
$$;
revoke all on function public._show_demand_trial_open() from public, anon, authenticated;

create or replace function public.get_show_demand_config()
returns jsonb
language sql
security definer
set search_path = public
as $$
  select jsonb_build_object('trial_open', public._show_demand_trial_open());
$$;
grant execute on function public.get_show_demand_config() to anon, authenticated;

-- ---------- 公开列表 ----------
drop function if exists public.list_show_demands(text, text, text, text, text, int, int);
create or replace function public.list_show_demands(
  p_show_id text,
  p_kind text,
  p_subtype text default 'all',
  p_device_id text default '',
  p_admin_key text default null,
  p_limit int default 30,
  p_offset int default 0
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_items jsonb := '[]'::jsonb;
  v_my jsonb := null;
  v_total int := 0;
  v_trial boolean := public._show_demand_trial_open();
  v_limit int := greatest(1, least(coalesce(p_limit, 30), 100));
  v_offset int := greatest(0, coalesce(p_offset, 0));
  v_device text := btrim(coalesce(p_device_id, ''));
  v_subtype text := nullif(btrim(coalesce(p_subtype, '')), '');
begin
  perform public._show_demand_gate(p_admin_key);

  if p_kind is null or p_kind not in ('swap', 'room') then
    raise exception '无效的需求类型' using errcode = '22023';
  end if;

  select count(*) into v_total
    from public.show_demand_posts p
    join public.show_demand_private pr on pr.post_id = p.id
   where p.show_id = p_show_id
     and p.kind = p_kind
     and p.status = 'approved'
     and (p.show_end_at is null or p.show_end_at >= now())
     and (v_subtype is null or v_subtype = 'all' or p.subtype = v_subtype)
     and (v_device = '' or pr.owner_device_id <> v_device);

  select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at desc), '[]'::jsonb) into v_items
    from (
      select p.id, p.show_id, p.show_title, p.show_date, p.show_start_at, p.show_end_at,
             p.city, p.venue, p.kind, p.subtype, p.fields, p.note, p.status,
             p.report_count, p.created_at, p.updated_at,
             coalesce((
               select c.status from public.show_demand_contacts c
                where c.post_id = p.id and c.requester_device_id = v_device
                order by c.updated_at desc limit 1
             ), '') as my_request_status
        from public.show_demand_posts p
        join public.show_demand_private pr on pr.post_id = p.id
       where p.show_id = p_show_id
         and p.kind = p_kind
         and p.status = 'approved'
         and (p.show_end_at is null or p.show_end_at >= now())
         and (v_subtype is null or v_subtype = 'all' or p.subtype = v_subtype)
         and (v_device = '' or pr.owner_device_id <> v_device)
       order by p.created_at desc
       limit v_limit offset v_offset
    ) t;

  if v_device <> '' then
    select jsonb_build_object(
      'id', p.id, 'show_id', p.show_id, 'show_title', p.show_title, 'show_date', p.show_date,
      'show_start_at', p.show_start_at, 'show_end_at', p.show_end_at, 'city', p.city, 'venue', p.venue,
      'kind', p.kind, 'subtype', p.subtype, 'fields', p.fields, 'note', p.note, 'status', p.status,
      'created_at', p.created_at, 'updated_at', p.updated_at,
      'expired', (p.show_end_at is not null and p.show_end_at < now()),
      'contact_type', pr.contact_type, 'contact_value', pr.contact_value
    ) into v_my
      from public.show_demand_posts p
      join public.show_demand_private pr on pr.post_id = p.id
     where p.show_id = p_show_id and p.kind = p_kind and pr.owner_device_id = v_device
     limit 1;
  end if;

  return jsonb_build_object(
    'trial_open', v_trial,
    'total', v_total,
    'items', v_items,
    'my_post', v_my
  );
end $$;
grant execute on function public.list_show_demands(text, text, text, text, text, int, int) to anon, authenticated;

-- ---------- 发布 / 编辑 ----------
drop function if exists public.submit_show_demand(text, text, text, timestamptz, timestamptz, text, text, jsonb, text, text, text, text, text, bigint, text);
drop function if exists public.submit_show_demand(text, text, text, timestamptz, timestamptz, text, text, jsonb, text, text, text, text, text, text, bigint, text);
create or replace function public.submit_show_demand(
  p_show_id text,
  p_show_title text,
  p_show_date text,
  p_show_start_at timestamptz,
  p_show_end_at timestamptz,
  p_kind text,
  p_subtype text,
  p_fields jsonb,
  p_note text,
  p_contact_type text,
  p_contact_value text,
  p_device_id text,
  p_city text default '',
  p_venue text default '',
  p_existing_id bigint default null,
  p_admin_key text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_id bigint;
  v_sid text := btrim(coalesce(p_show_id, ''));
  v_device text := btrim(coalesce(p_device_id, ''));
  v_fields jsonb := coalesce(p_fields, '{}'::jsonb);
  v_note text := public._show_demand_clean(p_note, 200);
  v_contact_type text := public._show_demand_clean(p_contact_type, 20);
  v_contact_value text := public._show_demand_clean(p_contact_value, 80);
  v_start timestamptz := p_show_start_at;
  v_end timestamptz := p_show_end_at;
  v_fields_text text := coalesce(p_fields::text, '');
  v_owner text;
  v_existing_show text;
  v_existing_kind text;
begin
  perform public._show_demand_gate(p_admin_key);

  if v_sid = '' then raise exception '缺少场次信息' using errcode = '22023'; end if;
  if length(v_device) < 6 then raise exception '缺少设备标识，请刷新页面后重试' using errcode = '22023'; end if;
  if p_kind is null or p_kind not in ('swap', 'room') then raise exception '无效的需求类型' using errcode = '22023'; end if;
  if p_kind = 'swap' and coalesce(p_subtype, '') not in ('out', 'in') then raise exception '请选择换票类型' using errcode = '22023'; end if;
  if p_kind = 'room' and coalesce(p_subtype, '') not in ('have', 'seek') then raise exception '请选择拼房类型' using errcode = '22023'; end if;
  if jsonb_typeof(v_fields) <> 'object' then raise exception '需求内容格式不正确' using errcode = '22023'; end if;
  if pg_column_size(v_fields) > 4096 then raise exception '需求内容过长' using errcode = '22023'; end if;

  if p_kind = 'swap' then
    if btrim(coalesce(v_fields->>'have_tier', '')) = '' or btrim(coalesce(v_fields->>'want_tier', '')) = '' then
      raise exception '请填写现有票档和想换到的票档/区域' using errcode = '22023';
    end if;
  else
    if btrim(coalesce(v_fields->>'area', '')) = '' then
      raise exception '请填写片区或地标附近' using errcode = '22023';
    end if;
  end if;

  if v_contact_type = '' then raise exception '请选择联系方式类型' using errcode = '22023'; end if;
  if length(v_contact_value) < 2 then raise exception '请填写联系方式' using errcode = '22023'; end if;
  if v_contact_value ~* '(https?://|www\.|1[3-9][0-9]{9})' then
    raise exception '联系方式请填写账号 ID，不要填写手机号或网址' using errcode = '22023';
  end if;
  if public._show_demand_risk(v_note) or public._show_demand_risk(v_fields_text) then
    raise exception '备注或需求内容包含联系方式、站外引流或违规词，审核会退回，请修改后再提交' using errcode = '22023';
  end if;
  if p_kind = 'room' and (coalesce(v_note, '') || ' ' || coalesce(v_fields->>'area', '')) ~* '(酒店|宾馆|民宿|公寓|房号|房间号)' then
    raise exception '拼房公开内容只写到片区或地标附近，不要写酒店名或房号，可在私下联系时说' using errcode = '22023';
  end if;

  if exists (select 1 from public.show_demand_bans where device_id = v_device) then
    raise exception '该账号已被限制发布换票拼房需求' using errcode = '42501';
  end if;

  if v_start is null then
    begin
      v_start := (p_show_date::date + time '23:59:59') at time zone 'Asia/Shanghai';
    exception when others then
      raise exception '缺少有效的演出开始时间' using errcode = '22023';
    end;
  end if;
  if v_end is null then v_end := v_start + interval '4 hours'; end if;
  if v_start <= now() then
    raise exception '演出已开始，不能再发布换票或拼房需求' using errcode = '22023';
  end if;

  if p_existing_id is not null then
    select pr.owner_device_id, p.show_id, p.kind
      into v_owner, v_existing_show, v_existing_kind
      from public.show_demand_posts p
      join public.show_demand_private pr on pr.post_id = p.id
     where p.id = p_existing_id;
    if v_owner is null or v_owner <> v_device or v_existing_show <> v_sid or v_existing_kind <> p_kind then
      raise exception '只能编辑自己在本场发布的同类需求' using errcode = '42501';
    end if;
    v_id := p_existing_id;
    update public.show_demand_posts
       set show_title = public._show_demand_clean(p_show_title, 120),
           show_date = public._show_demand_clean(p_show_date, 20),
           show_start_at = v_start,
           show_end_at = v_end,
           city = public._show_demand_clean(p_city, 40),
           venue = public._show_demand_clean(p_venue, 80),
           subtype = p_subtype,
           fields = v_fields,
           note = v_note,
           status = 'pending',
           report_count = 0,
           updated_at = now(),
           reviewed_at = null
     where id = v_id;
    update public.show_demand_private
       set contact_type = v_contact_type,
           contact_value = v_contact_value,
           admin_note = ''
     where post_id = v_id;
  else
    if exists (
      select 1 from public.show_demand_private
       where show_id = v_sid and kind = p_kind and owner_device_id = v_device
    ) then
      raise exception 'ALREADY_EXISTS: 本场已发布过同类需求，请直接编辑已有需求' using errcode = '23505';
    end if;

    insert into public.show_demand_posts (
      show_id, show_title, show_date, show_start_at, show_end_at, city, venue,
      kind, subtype, fields, note, status
    ) values (
      v_sid, public._show_demand_clean(p_show_title, 120), public._show_demand_clean(p_show_date, 20),
      v_start, v_end, public._show_demand_clean(p_city, 40), public._show_demand_clean(p_venue, 80),
      p_kind, p_subtype, v_fields, v_note, 'pending'
    ) returning id into v_id;

    insert into public.show_demand_private (
      post_id, show_id, kind, owner_device_id, contact_type, contact_value
    ) values (v_id, v_sid, p_kind, v_device, v_contact_type, v_contact_value);
  end if;

  return jsonb_build_object('ok', true, 'id', v_id, 'status', 'pending');
end $$;
grant execute on function public.submit_show_demand(text, text, text, timestamptz, timestamptz, text, text, jsonb, text, text, text, text, text, text, bigint, text) to anon, authenticated;

-- ---------- 双方同意互看联系方式 ----------
drop function if exists public.show_demand_contact_request(bigint, text, text, text, text, text);
create or replace function public.show_demand_contact_request(
  p_post_id bigint,
  p_device_id text,
  p_contact_type text,
  p_contact_value text,
  p_message text default '',
  p_admin_key text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_device text := btrim(coalesce(p_device_id, ''));
  v_post record;
  v_owner text;
  v_msg text := public._show_demand_clean(p_message, 80);
  v_ct text := public._show_demand_clean(p_contact_type, 20);
  v_cv text := public._show_demand_clean(p_contact_value, 80);
  v_row public.show_demand_contacts;
begin
  perform public._show_demand_gate(p_admin_key);
  if auth.uid() is null then raise exception '请先登录后联系' using errcode = '42501'; end if;
  if v_device = '' then raise exception '缺少设备标识' using errcode = '22023'; end if;
  if exists (select 1 from public.show_demand_bans where device_id = v_device) then
    raise exception '该账号已被限制联系' using errcode = '42501';
  end if;
  if v_ct = '' or length(v_cv) < 2 then raise exception '请填写你的联系方式' using errcode = '22023'; end if;
  if v_cv ~* '(https?://|www\.|1[3-9][0-9]{9})' then
    raise exception '联系方式请填写账号 ID，不要填写手机号或网址' using errcode = '22023';
  end if;
  if public._show_demand_risk(v_msg) then
    raise exception '附言包含联系方式、站外引流或违规词，请修改后再提交' using errcode = '22023';
  end if;

  select p.id, p.status, p.show_end_at into v_post
    from public.show_demand_posts p where p.id = p_post_id;
  if v_post.id is null then raise exception '需求不存在或已下架' using errcode = '22023'; end if;
  if v_post.status <> 'approved' or (v_post.show_end_at is not null and v_post.show_end_at < now()) then
    raise exception '该需求已不可联系' using errcode = '22023';
  end if;
  select owner_device_id into v_owner from public.show_demand_private where post_id = p_post_id;
  if v_owner is null then raise exception '需求不存在' using errcode = '22023'; end if;
  if v_owner = v_device then raise exception '不能联系自己发布的需求' using errcode = '22023'; end if;

  insert into public.show_demand_contacts (
    post_id, requester_device_id, requester_note, contact_type, contact_value, status
  ) values (p_post_id, v_device, v_msg, v_ct, v_cv, 'pending')
  on conflict (post_id, requester_device_id) do update
    set requester_note = excluded.requester_note,
        contact_type = excluded.contact_type,
        contact_value = excluded.contact_value,
        status = case when public.show_demand_contacts.status = 'accepted' then 'accepted' else 'pending' end,
        updated_at = now()
  returning * into v_row;

  return jsonb_build_object('ok', true, 'id', v_row.id, 'status', v_row.status);
end $$;
grant execute on function public.show_demand_contact_request(bigint, text, text, text, text, text) to anon, authenticated;

drop function if exists public.list_show_demand_contacts(text, text, text);
create or replace function public.list_show_demand_contacts(
  p_show_id text,
  p_device_id text,
  p_admin_key text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_device text := btrim(coalesce(p_device_id, ''));
  v_in jsonb := '[]'::jsonb;
  v_out jsonb := '[]'::jsonb;
begin
  perform public._show_demand_gate(p_admin_key);
  if v_device = '' then return jsonb_build_object('incoming', '[]'::jsonb, 'outgoing', '[]'::jsonb); end if;

  select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc), '[]'::jsonb) into v_in
    from (
      select c.id as request_id, c.post_id, p.kind as post_kind, p.subtype as post_subtype,
             p.note as post_note, p.status as post_status, c.requester_note, c.status,
             c.created_at, c.updated_at,
             case when c.status = 'accepted' then c.contact_type else '' end as contact_type,
             case when c.status = 'accepted' then c.contact_value else '' end as contact_value
        from public.show_demand_contacts c
        join public.show_demand_posts p on p.id = c.post_id
        join public.show_demand_private pr on pr.post_id = p.id
       where pr.owner_device_id = v_device
         and p.show_id = p_show_id
         and p.status = 'approved'
         and (p.show_end_at is null or p.show_end_at >= now())
    ) x;

  select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc), '[]'::jsonb) into v_out
    from (
      select c.id as request_id, c.post_id, p.kind as post_kind, p.subtype as post_subtype,
             p.note as post_note, p.status as post_status, c.requester_note, c.status,
             c.created_at, c.updated_at,
             case when c.status = 'accepted' then pr.contact_type else '' end as contact_type,
             case when c.status = 'accepted' then pr.contact_value else '' end as contact_value
        from public.show_demand_contacts c
        join public.show_demand_posts p on p.id = c.post_id
        join public.show_demand_private pr on pr.post_id = p.id
       where c.requester_device_id = v_device
         and p.show_id = p_show_id
         and p.status = 'approved'
         and (p.show_end_at is null or p.show_end_at >= now())
    ) x;

  return jsonb_build_object('incoming', v_in, 'outgoing', v_out);
end $$;
grant execute on function public.list_show_demand_contacts(text, text, text) to anon, authenticated;

drop function if exists public.show_demand_respond_contact(bigint, text, boolean, text);
create or replace function public.show_demand_respond_contact(
  p_request_id bigint,
  p_device_id text,
  p_accept boolean,
  p_admin_key text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_device text := btrim(coalesce(p_device_id, ''));
  v_ok boolean := false;
begin
  perform public._show_demand_gate(p_admin_key);
  update public.show_demand_contacts c
     set status = case when coalesce(p_accept, false) then 'accepted' else 'rejected' end,
         updated_at = now()
   where c.id = p_request_id
     and exists (
       select 1 from public.show_demand_posts p
       join public.show_demand_private pr on pr.post_id = p.id
       where p.id = c.post_id and pr.owner_device_id = v_device
     );
  v_ok := found;
  if not v_ok then raise exception '只能处理自己需求收到的联系申请' using errcode = '42501'; end if;
  return jsonb_build_object('ok', true, 'status', case when coalesce(p_accept, false) then 'accepted' else 'rejected' end);
end $$;
grant execute on function public.show_demand_respond_contact(bigint, text, boolean, text) to anon, authenticated;

drop function if exists public.show_demand_get_contact(bigint, text, text);
create or replace function public.show_demand_get_contact(
  p_post_id bigint,
  p_device_id text,
  p_admin_key text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_device text := btrim(coalesce(p_device_id, ''));
  v_post record;
  v_pr record;
  v_requester record;
begin
  perform public._show_demand_gate(p_admin_key);
  if auth.uid() is null then raise exception '请先登录后联系' using errcode = '42501'; end if;
  select p.id, p.status, p.show_end_at into v_post from public.show_demand_posts p where p.id = p_post_id;
  if v_post.id is null or v_post.status <> 'approved' or (v_post.show_end_at is not null and v_post.show_end_at < now()) then
    raise exception '该需求已不可查看联系方式' using errcode = '22023';
  end if;
  select * into v_pr from public.show_demand_private where post_id = p_post_id;
  if v_pr.owner_device_id = v_device then
    return jsonb_build_object('ok', true, 'contact_type', v_pr.contact_type, 'contact_value', v_pr.contact_value);
  end if;
  select * into v_requester from public.show_demand_contacts
   where post_id = p_post_id and requester_device_id = v_device and status = 'accepted' limit 1;
  if v_requester.id is null then
    raise exception '双方同意后才能查看联系方式' using errcode = '42501';
  end if;
  return jsonb_build_object('ok', true, 'contact_type', v_pr.contact_type, 'contact_value', v_pr.contact_value);
end $$;
grant execute on function public.show_demand_get_contact(bigint, text, text) to anon, authenticated;

drop function if exists public.report_show_demand(bigint, text, text, text);
create or replace function public.report_show_demand(
  p_post_id bigint,
  p_device_id text,
  p_reason text default '',
  p_admin_key text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_device text := btrim(coalesce(p_device_id, ''));
  v_reason text := public._show_demand_clean(p_reason, 120);
  v_inserted int := 0;
begin
  perform public._show_demand_gate(p_admin_key);
  if v_device = '' then raise exception '缺少设备标识' using errcode = '22023'; end if;
  if not exists (select 1 from public.show_demand_posts where id = p_post_id) then
    raise exception '需求不存在' using errcode = '22023';
  end if;
  insert into public.show_demand_reports (post_id, reporter_device_id, reason)
  values (p_post_id, v_device, v_reason)
  on conflict (post_id, reporter_device_id) do nothing;
  get diagnostics v_inserted = row_count;
  update public.show_demand_posts
     set status = case when status = 'rejected' then 'rejected' else 'hidden' end,
         report_count = report_count + case when v_inserted > 0 then 1 else 0 end,
         updated_at = now()
   where id = p_post_id;
  return jsonb_build_object('ok', true);
end $$;
grant execute on function public.report_show_demand(bigint, text, text, text) to anon, authenticated;

-- ---------- 管理员审核台 ----------
drop function if exists public.admin_list_show_demands(text, text, int);
create or replace function public.admin_list_show_demands(
  p_admin_key text,
  p_tab text default 'pending',
  p_limit int default 100
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_tab text := coalesce(nullif(btrim(p_tab), ''), 'pending');
  v_items jsonb := '[]'::jsonb;
  v_counts jsonb := '{}'::jsonb;
  v_limit int := greatest(1, least(coalesce(p_limit, 100), 300));
begin
  perform public._show_demand_admin_ok(p_admin_key);

  select jsonb_build_object(
    'pending', count(*) filter (where status = 'pending'),
    'approved', count(*) filter (where status = 'approved'),
    'reported', count(*) filter (where status = 'hidden'),
    'rejected', count(*) filter (where status = 'rejected'),
    'all', count(*)
  ) into v_counts from public.show_demand_posts;

  select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at desc), '[]'::jsonb) into v_items
    from (
      select p.id, p.show_id, p.show_title, p.show_date, p.show_start_at, p.show_end_at,
             p.city, p.venue, p.kind, p.subtype, p.fields, p.note, p.status, p.report_count,
             p.created_at, p.updated_at, p.reviewed_at,
             pr.owner_device_id, pr.contact_type, pr.contact_value, pr.admin_note,
             coalesce((
               select jsonb_agg(jsonb_build_object('reason', r.reason, 'device', r.reporter_device_id, 'created_at', r.created_at) order by r.created_at desc)
                 from public.show_demand_reports r where r.post_id = p.id
             ), '[]'::jsonb) as reports
        from public.show_demand_posts p
        join public.show_demand_private pr on pr.post_id = p.id
       where v_tab = 'all'
          or (v_tab = 'pending' and p.status = 'pending')
          or (v_tab = 'approved' and p.status = 'approved')
          or (v_tab = 'reported' and p.status = 'hidden')
          or (v_tab = 'rejected' and p.status = 'rejected')
       order by p.created_at desc
       limit v_limit
    ) t;

  return jsonb_build_object(
    'trial_open', public._show_demand_trial_open(),
    'counts', v_counts,
    'items', v_items
  );
end $$;
grant execute on function public.admin_list_show_demands(text, text, int) to anon, authenticated;

drop function if exists public.admin_review_show_demand(text, bigint, text, text);
create or replace function public.admin_review_show_demand(
  p_admin_key text,
  p_id bigint,
  p_action text,
  p_reason text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_action text := lower(btrim(coalesce(p_action, '')));
  v_reason text := public._show_demand_clean(p_reason, 200);
  v_status text;
begin
  perform public._show_demand_admin_ok(p_admin_key);
  if v_action not in ('approve', 'reject', 'hide') then
    raise exception '无效的审核操作' using errcode = '22023';
  end if;
  v_status := case v_action when 'approve' then 'approved' when 'reject' then 'rejected' else 'hidden' end;
  update public.show_demand_posts
     set status = v_status,
         reviewed_at = now(),
         updated_at = now(),
         report_count = case when v_action = 'approve' then 0 else report_count end
   where id = p_id;
  if not found then raise exception '需求不存在' using errcode = '22023'; end if;
  update public.show_demand_private set admin_note = v_reason where post_id = p_id;
  return jsonb_build_object('ok', true, 'status', v_status);
end $$;
grant execute on function public.admin_review_show_demand(text, bigint, text, text) to anon, authenticated;

drop function if exists public.admin_delete_show_demand(text, bigint);
create or replace function public.admin_delete_show_demand(p_admin_key text, p_id bigint)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  perform public._show_demand_admin_ok(p_admin_key);
  delete from public.show_demand_posts where id = p_id;
  return jsonb_build_object('ok', true);
end $$;
grant execute on function public.admin_delete_show_demand(text, bigint) to anon, authenticated;

drop function if exists public.admin_ban_show_demand_device(text, text, text);
create or replace function public.admin_ban_show_demand_device(
  p_admin_key text,
  p_device_id text,
  p_reason text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_device text := btrim(coalesce(p_device_id, ''));
begin
  perform public._show_demand_admin_ok(p_admin_key);
  if v_device = '' then raise exception '缺少设备标识' using errcode = '22023'; end if;
  insert into public.show_demand_bans (device_id, reason)
  values (v_device, public._show_demand_clean(p_reason, 200))
  on conflict (device_id) do update set reason = excluded.reason, created_at = now();
  update public.show_demand_posts p
     set status = case when p.status = 'rejected' then 'rejected' else 'hidden' end,
         updated_at = now()
   where p.status in ('pending', 'approved')
     and p.id in (select pr.post_id from public.show_demand_private pr where pr.owner_device_id = v_device);
  return jsonb_build_object('ok', true);
end $$;
grant execute on function public.admin_ban_show_demand_device(text, text, text) to anon, authenticated;

drop function if exists public.admin_unban_show_demand_device(text, text);
create or replace function public.admin_unban_show_demand_device(p_admin_key text, p_device_id text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  perform public._show_demand_admin_ok(p_admin_key);
  delete from public.show_demand_bans where device_id = p_device_id;
  return jsonb_build_object('ok', true);
end $$;
grant execute on function public.admin_unban_show_demand_device(text, text) to anon, authenticated;

drop function if exists public.admin_set_show_demand_trial(text, boolean);
create or replace function public.admin_set_show_demand_trial(p_admin_key text, p_open boolean)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  perform public._show_demand_admin_ok(p_admin_key);
  insert into public.show_demand_settings (id, trial_open, updated_at)
  values (1, coalesce(p_open, false), now())
  on conflict (id) do update set trial_open = excluded.trial_open, updated_at = now();
  return jsonb_build_object('ok', true, 'trial_open', coalesce(p_open, false));
end $$;
grant execute on function public.admin_set_show_demand_trial(text, boolean) to anon, authenticated;
-- ============================================================
-- 2026-12-30 追加：出物板块 / 举报墙 / 交易风险提醒
-- 复用 show_demand_settings.trial_open 管理员试用开关与 _show_demand_gate 门禁。
-- 出物：先审后发；站内不交易；只存闲鱼链接；售出 / 过期自动隐藏。
-- 举报墙：只挂站内账号 + 三项证据；账号只存打码值；被挂者可申诉。
-- ============================================================

create table if not exists public.show_out_items (
  id bigserial primary key,
  show_id text not null default '',
  show_title text not null default '',
  show_date text not null default '',
  show_start_at timestamptz,
  city text not null default '',
  venue text not null default '',
  name text not null default '',
  member text not null default '',
  condition text not null default '',
  price numeric(10,2) not null default 0 check (price >= 0 and price <= 99999),
  image_url text not null default '',
  xianyu_url text not null default '',
  note text not null default '',
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'sold', 'hidden')),
  report_count int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  reviewed_at timestamptz,
  owner_device_id text not null
);
create index if not exists show_out_items_show_idx on public.show_out_items (show_id, status, created_at desc);
create index if not exists show_out_items_status_idx on public.show_out_items (status, created_at desc);
create unique index if not exists show_out_items_owner_show_unique
  on public.show_out_items (show_id, owner_device_id)
  where show_id <> '';

create table if not exists public.show_out_reports (
  id bigserial primary key,
  item_id bigint not null references public.show_out_items(id) on delete cascade,
  reporter_device_id text not null,
  reason text not null default '',
  created_at timestamptz not null default now(),
  unique (item_id, reporter_device_id)
);

create table if not exists public.show_wall_entries (
  id bigserial primary key,
  nickname text not null default '',
  account_type text not null default '微信号',
  account_masked text not null default '',
  reason text not null default '',
  description text not null default '',
  evidence_urls jsonb not null default '[]'::jsonb,
  days_missing int not null default 0,
  status text not null default 'pending' check (status in ('pending', 'published', 'removed', 'rejected')),
  admin_note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  reviewed_at timestamptz,
  owner_device_id text not null default ''
);
create index if not exists show_wall_entries_status_idx on public.show_wall_entries (status, created_at desc);

create table if not exists public.show_wall_appeals (
  id bigserial primary key,
  entry_id bigint not null references public.show_wall_entries(id) on delete cascade,
  message text not null default '',
  contact text not null default '',
  owner_device_id text not null default '',
  status text not null default 'pending' check (status in ('pending', 'removed', 'uphold')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);
create index if not exists show_wall_appeals_entry_idx on public.show_wall_appeals (entry_id, status);

alter table public.show_out_items enable row level security;
alter table public.show_out_reports enable row level security;
alter table public.show_wall_entries enable row level security;
alter table public.show_wall_appeals enable row level security;
revoke all on public.show_out_items from public, anon, authenticated;
revoke all on public.show_out_reports from public, anon, authenticated;
revoke all on public.show_wall_entries from public, anon, authenticated;
revoke all on public.show_wall_appeals from public, anon, authenticated;

-- Realtime 广播（客户端只当刷新信号）
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
       where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'show_out_items'
    ) then
      alter publication supabase_realtime add table public.show_out_items;
    end if;
    if not exists (
      select 1 from pg_publication_tables
       where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'show_wall_entries'
    ) then
      alter publication supabase_realtime add table public.show_wall_entries;
    end if;
  end if;
end $$;

-- ---------- 内部工具：出物 / 举报墙 ----------
create or replace function public._show_out_gate(p_admin_key text)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_open boolean := false;
begin
  select coalesce(trial_open, false) into v_open from public.show_demand_settings where id = 1;
  if v_open then return; end if;
  if public._feedback_admin_ok(p_admin_key) is not true then
    raise exception '出物 / 举报墙管理员试用中，暂未对访客开放' using errcode = '42501';
  end if;
end $$;
revoke all on function public._show_out_gate(text) from public, anon, authenticated;

create or replace function public._show_out_mask_account(p_raw text)
returns text
language plpgsql
immutable
as $$
declare
  v_raw text := regexp_replace(btrim(coalesce(p_raw, '')), '\s+', '', 'g');
  v_len int := char_length(regexp_replace(btrim(coalesce(p_raw, '')), '\s+', '', 'g'));
begin
  if v_len <= 0 then return '***'; end if;
  if v_len <= 2 then return repeat('*', greatest(2, v_len)); end if;
  if v_len <= 4 then return left(v_raw, 1) || repeat('*', v_len - 2) || right(v_raw, 1); end if;
  return left(v_raw, 2) || repeat('*', least(6, v_len - 4)) || right(v_raw, 2);
end $$;
revoke all on function public._show_out_mask_account(text) from public, anon, authenticated;

create or replace function public._show_out_parse_start(p_date text, p_time text)
returns timestamptz
language plpgsql
immutable
as $$
declare
  v_date text := btrim(coalesce(p_date, ''));
  v_time text := btrim(coalesce(p_time, ''));
  v_hm text := '';
begin
  if v_date !~ '^\d{4}-\d{2}-\d{2}$' then return null; end if;
  if v_time ~ '^\d{1,2}:\d{2}' then
    v_hm := lpad(split_part(v_time, ':', 1), 2, '0') || ':' || split_part(v_time, ':', 2);
  else
    v_hm := '23:59';
  end if;
  begin
    return (v_date || ' ' || v_hm)::timestamp at time zone 'Asia/Shanghai';
  exception when others then
    return null;
  end;
end $$;
revoke all on function public._show_out_parse_start(text, text) from public, anon, authenticated;

-- ---------- 出物公开 RPC ----------
drop function if exists public.list_out_items(text, text, text, text);
create or replace function public.list_out_items(
  p_show_id text default '',
  p_tab text default 'on',
  p_device_id text default '',
  p_admin_key text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_show text := btrim(coalesce(p_show_id, ''));
  v_tab text := coalesce(nullif(btrim(p_tab), ''), 'on');
  v_device text := btrim(coalesce(p_device_id, ''));
  v_items jsonb := '[]'::jsonb;
  v_my jsonb := null;
begin
  perform public._show_out_gate(p_admin_key);

  if v_tab not in ('on', 'sold', 'all') then v_tab := 'on'; end if;

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', t.id, 'show_id', t.show_id, 'show_title', t.show_title,
           'name', t.name, 'member', t.member, 'condition', t.condition,
           'price', t.price, 'image_url', t.image_url, 'xianyu_url', t.xianyu_url,
           'note', t.note, 'status', t.status, 'created_at', t.created_at
         ) order by t.created_at desc), '[]'::jsonb)
    into v_items
    from (
      select i.*
        from public.show_out_items i
       where (v_show = '' or i.show_id = v_show or i.show_id = '')
         and (i.show_start_at is null or i.show_start_at > now())
         and (v_device = '' or i.owner_device_id <> v_device)
         and (
           (v_tab = 'on' and i.status = 'approved')
           or (v_tab = 'sold' and i.status = 'sold')
           or (v_tab = 'all' and i.status in ('approved', 'sold'))
         )
       order by (i.show_id = v_show) desc, i.created_at desc
       limit 60
    ) t;

  select jsonb_build_object(
           'id', m.id, 'show_id', m.show_id, 'show_title', m.show_title,
           'name', m.name, 'member', m.member, 'condition', m.condition,
           'price', m.price, 'image_url', m.image_url, 'xianyu_url', m.xianyu_url,
           'note', m.note, 'status', m.status, 'created_at', m.created_at
         )
    into v_my
    from public.show_out_items m
   where v_device <> ''
     and m.owner_device_id = v_device
     and (v_show = '' or m.show_id = v_show or m.show_id = '')
   order by (m.show_id = v_show) desc, m.created_at desc
   limit 1;

  return jsonb_build_object('trial_open', public._show_demand_trial_open(), 'items', v_items, 'my_item', v_my);
end $$;
grant execute on function public.list_out_items(text, text, text, text) to anon, authenticated;

drop function if exists public.submit_out_item(bigint, text, text, text, text, text, text, text, text, text, numeric, text, text, text, text, text);
create or replace function public.submit_out_item(
  p_item_id bigint default null,
  p_show_id text default '',
  p_show_title text default '',
  p_show_date text default '',
  p_show_time text default '',
  p_city text default '',
  p_venue text default '',
  p_name text default '',
  p_member text default '',
  p_condition text default '',
  p_price numeric default 0,
  p_image_url text default '',
  p_xianyu_url text default '',
  p_note text default '',
  p_device_id text default '',
  p_admin_key text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_show text := public._show_demand_clean(p_show_id, 120);
  v_show_title text := public._show_demand_clean(p_show_title, 120);
  v_show_date text := public._show_demand_clean(p_show_date, 20);
  v_time text := public._show_demand_clean(p_show_time, 30);
  v_city text := public._show_demand_clean(p_city, 40);
  v_venue text := public._show_demand_clean(p_venue, 120);
  v_name text := public._show_demand_clean(p_name, 60);
  v_member text := public._show_demand_clean(p_member, 30);
  v_condition text := public._show_demand_clean(p_condition, 30);
  v_image text := btrim(coalesce(p_image_url, ''));
  v_url text := btrim(coalesce(p_xianyu_url, ''));
  v_note text := public._show_demand_clean(p_note, 200);
  v_device text := btrim(coalesce(p_device_id, ''));
  v_price numeric := round(coalesce(p_price, -1), 2);
  v_start timestamptz;
  v_id bigint;
  v_existing public.show_out_items%rowtype;
begin
  perform public._show_out_gate(p_admin_key);

  if v_device = '' then raise exception '缺少设备标识，请刷新页面后重试' using errcode = '22023'; end if;
  if exists (select 1 from public.show_demand_bans where device_id = v_device) then
    raise exception '该设备因违规已被限制发布，请联系管理员' using errcode = '42501';
  end if;
  if v_name = '' then raise exception '请填写周边名称' using errcode = '22023'; end if;
  if v_condition = '' then raise exception '请填写成色' using errcode = '22023'; end if;
  if v_price < 0 or v_price > 99999 then raise exception '价格无效' using errcode = '22023'; end if;
  if v_image !~* '^https?://' then raise exception '请上传一张周边实物图' using errcode = '22023'; end if;
  if v_url !~* '^https://([a-z0-9-]+\.)*(goofish\.com|taobao\.com|tb\.cn)(/|$)' then
    raise exception '闲鱼链接无效：仅支持 https 的 goofish.com / taobao.com / tb.cn 链接' using errcode = '22023';
  end if;
  if public._show_demand_risk(v_name) or public._show_demand_risk(v_member) or public._show_demand_risk(v_note) or
     (v_name || v_member || v_condition || v_note) ~* '(假货|高仿|仿品|私下转账|定金|微信|手机号|二维码|刷单|代拍|代抢|代抢收费)' then
    raise exception '内容包含违规词、联系方式、假货话术或站外引流，请修改后再提交' using errcode = '22023';
  end if;

  if v_show <> '' then
    v_start := public._show_out_parse_start(v_show_date, v_time);
    if v_start is null then raise exception '缺少有效演出日期，不能发布出物' using errcode = '22023'; end if;
    if v_start <= now() then raise exception '演出已开始或已结束，不能再发布出物' using errcode = '22023'; end if;
  else
    v_start := null;
  end if;

  if p_item_id is not null then
    select * into v_existing from public.show_out_items where id = p_item_id for update;
    if not found then raise exception '出物条目不存在' using errcode = '22023'; end if;
    if v_existing.owner_device_id <> v_device then raise exception '只能编辑自己的出物' using errcode = '42501'; end if;
    if v_existing.status not in ('pending', 'rejected', 'approved') then
      raise exception '已售出或被下架的出物不能再编辑' using errcode = '22023';
    end if;
    update public.show_out_items
       set show_id = v_show, show_title = v_show_title, show_date = v_show_date, show_start_at = v_start,
           city = v_city, venue = v_venue, name = v_name, member = v_member, condition = v_condition,
           price = v_price, image_url = v_image, xianyu_url = v_url, note = v_note,
           status = 'pending', report_count = 0, reviewed_at = null, updated_at = now()
     where id = p_item_id
     returning id into v_id;
    return jsonb_build_object('ok', true, 'id', v_id);
  end if;

  if v_show <> '' then
    select * into v_existing from public.show_out_items
     where show_id = v_show and owner_device_id = v_device
     limit 1;
    if found then
      raise exception '本场你已发布过出物，请编辑原条目' using errcode = '23505';
    end if;
  end if;

  insert into public.show_out_items (
    show_id, show_title, show_date, show_start_at, city, venue,
    name, member, condition, price, image_url, xianyu_url, note, status, owner_device_id
  ) values (
    v_show, v_show_title, v_show_date, v_start, v_city, v_venue,
    v_name, v_member, v_condition, v_price, v_image, v_url, v_note, 'pending', v_device
  ) returning id into v_id;

  return jsonb_build_object('ok', true, 'id', v_id);
end $$;
grant execute on function public.submit_out_item(bigint, text, text, text, text, text, text, text, text, text, numeric, text, text, text, text, text) to anon, authenticated;

drop function if exists public.mark_out_item_sold(bigint, text, text);
create or replace function public.mark_out_item_sold(
  p_item_id bigint,
  p_device_id text default '',
  p_admin_key text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  perform public._show_out_gate(p_admin_key);
  update public.show_out_items
     set status = 'sold', updated_at = now()
   where id = p_item_id
     and owner_device_id = btrim(coalesce(p_device_id, ''))
     and status = 'approved';
  if not found then raise exception '找不到可标记售出的出物' using errcode = '22023'; end if;
  return jsonb_build_object('ok', true);
end $$;
grant execute on function public.mark_out_item_sold(bigint, text, text) to anon, authenticated;

drop function if exists public.report_out_item(bigint, text, text, text);
create or replace function public.report_out_item(
  p_item_id bigint,
  p_device_id text default '',
  p_reason text default '',
  p_admin_key text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_device text := btrim(coalesce(p_device_id, ''));
  v_reason text := public._show_demand_clean(p_reason, 200);
begin
  perform public._show_out_gate(p_admin_key);
  if v_device = '' then raise exception '缺少设备标识，请刷新页面后重试' using errcode = '22023'; end if;
  if not exists (select 1 from public.show_out_items where id = p_item_id) then
    raise exception '出物条目不存在' using errcode = '22023';
  end if;
  insert into public.show_out_reports (item_id, reporter_device_id, reason)
  values (p_item_id, v_device, v_reason)
  on conflict (item_id, reporter_device_id) do update set reason = excluded.reason, created_at = now();
  update public.show_out_items
     set report_count = report_count + 1,
         status = case when status in ('approved', 'pending') then 'hidden' else status end,
         updated_at = now()
   where id = p_item_id;
  return jsonb_build_object('ok', true);
end $$;
grant execute on function public.report_out_item(bigint, text, text, text) to anon, authenticated;

-- ---------- 举报墙公开 RPC ----------
drop function if exists public.list_wall_entries(text);
create or replace function public.list_wall_entries(p_admin_key text default null)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_items jsonb := '[]'::jsonb;
begin
  perform public._show_out_gate(p_admin_key);
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', e.id, 'nickname', e.nickname, 'account_type', e.account_type,
           'account_masked', e.account_masked, 'reason', e.reason,
           'description', e.description, 'evidence_urls', e.evidence_urls,
           'days_missing', e.days_missing, 'status', e.status,
           'admin_note', e.admin_note, 'created_at', e.created_at
         ) order by e.created_at desc), '[]'::jsonb)
    into v_items
    from public.show_wall_entries e
   where e.status = 'published';
  return jsonb_build_object('items', v_items);
end $$;
grant execute on function public.list_wall_entries(text) to anon, authenticated;

drop function if exists public.submit_wall_entry(text, text, text, text, text, jsonb, int, text, text);
create or replace function public.submit_wall_entry(
  p_nickname text default '',
  p_account_type text default '微信号',
  p_account_raw text default '',
  p_reason text default '',
  p_description text default '',
  p_evidence_urls jsonb default '[]'::jsonb,
  p_days_missing int default 0,
  p_device_id text default '',
  p_admin_key text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_nickname text := public._show_demand_clean(p_nickname, 40);
  v_type text := public._show_demand_clean(p_account_type, 20);
  v_raw text := regexp_replace(btrim(coalesce(p_account_raw, '')), '\s+', '', 'g');
  v_masked text;
  v_reason text := public._show_demand_clean(p_reason, 200);
  v_desc text := public._show_demand_clean(p_description, 500);
  v_ev jsonb := coalesce(p_evidence_urls, '[]'::jsonb);
  v_ev_count int := 0;
  v_device text := btrim(coalesce(p_device_id, ''));
  v_id bigint;
  v_url text;
begin
  perform public._show_out_gate(p_admin_key);

  if v_device = '' then raise exception '缺少设备标识，请刷新页面后重试' using errcode = '22023'; end if;
  if exists (select 1 from public.show_demand_bans where device_id = v_device) then
    raise exception '该设备因违规已被限制发布，请联系管理员' using errcode = '42501';
  end if;
  if v_nickname = '' then raise exception '请填写站内昵称 / 账号' using errcode = '22023'; end if;
  if v_type not in ('微信号', 'QQ', '闲鱼号') then v_type := '微信号'; end if;
  if char_length(v_raw) < 4 then raise exception '请填写对方完整账号（系统会自动打码）' using errcode = '22023'; end if;
  if coalesce(p_days_missing, 0) < 7 then
    raise exception '证据门槛：失联必须满 7 天才能提交，仅几天没回不挂' using errcode = '22023';
  end if;
  if v_reason = '' then raise exception '请填写损失 / 情况' using errcode = '22023'; end if;
  if jsonb_typeof(v_ev) <> 'array' or jsonb_array_length(v_ev) < 3 then
    raise exception '证据门槛：转账记录、失联满七天截图、催告截图三项缺一不挂' using errcode = '22023';
  end if;
  for v_url in select jsonb_array_elements_text(v_ev) loop
    if v_url !~* '^https?://' then
      raise exception '证据图片链接无效，请重新上传' using errcode = '22023';
    end if;
    v_ev_count := v_ev_count + 1;
  end loop;
  if v_ev_count < 3 then
    raise exception '证据门槛：转账记录、失联满七天截图、催告截图三项缺一不挂' using errcode = '22023';
  end if;
  if (v_reason || v_desc) ~* '(1[3-9][0-9]{9}|\d{17}[\dXx]|身份证号|家庭住址)' then
    raise exception '内容不能包含手机号、身份证号或住址' using errcode = '22023';
  end if;

  v_masked := public._show_out_mask_account(v_raw);
  if exists (
    select 1 from public.show_wall_entries
     where owner_device_id = v_device and account_masked = v_masked and status in ('pending', 'published')
  ) then
    raise exception '同一账号你已提交过举报，等待管理员审核即可' using errcode = '23505';
  end if;

  insert into public.show_wall_entries (
    nickname, account_type, account_masked, reason, description,
    evidence_urls, days_missing, status, owner_device_id
  ) values (
    v_nickname, v_type, v_masked, v_reason, v_desc,
    v_ev, greatest(7, least(coalesce(p_days_missing, 7), 999)), 'pending', v_device
  ) returning id into v_id;

  return jsonb_build_object('ok', true, 'id', v_id);
end $$;
grant execute on function public.submit_wall_entry(text, text, text, text, text, jsonb, int, text, text) to anon, authenticated;

drop function if exists public.submit_wall_appeal(bigint, text, text, text, text);
create or replace function public.submit_wall_appeal(
  p_entry_id bigint,
  p_device_id text default '',
  p_message text default '',
  p_contact text default '',
  p_admin_key text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_msg text := public._show_demand_clean(p_message, 600);
  v_contact text := public._show_demand_clean(p_contact, 120);
  v_device text := btrim(coalesce(p_device_id, ''));
  v_id bigint;
begin
  perform public._show_out_gate(p_admin_key);
  if char_length(v_msg) < 4 then raise exception '请填写申诉说明' using errcode = '22023'; end if;
  if not exists (select 1 from public.show_wall_entries where id = p_entry_id and status = 'published') then
    raise exception '该举报记录不存在或已撤下' using errcode = '22023';
  end if;
  if exists (select 1 from public.show_wall_appeals where entry_id = p_entry_id and owner_device_id = v_device and status = 'pending') then
    raise exception '你已提交过申诉，等待管理员核实即可' using errcode = '23505';
  end if;
  insert into public.show_wall_appeals (entry_id, message, contact, owner_device_id, status)
  values (p_entry_id, v_msg, v_contact, v_device, 'pending')
  returning id into v_id;
  return jsonb_build_object('ok', true, 'id', v_id);
end $$;
grant execute on function public.submit_wall_appeal(bigint, text, text, text, text) to anon, authenticated;

-- ---------- 后台审核 RPC：出物 ----------
drop function if exists public.admin_list_out_items(text, text, int);
create or replace function public.admin_list_out_items(
  p_admin_key text,
  p_tab text default 'pending',
  p_limit int default 100
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_tab text := coalesce(nullif(btrim(p_tab), ''), 'pending');
  v_items jsonb := '[]'::jsonb;
  v_counts jsonb := '{}'::jsonb;
  v_limit int := greatest(1, least(coalesce(p_limit, 100), 300));
begin
  perform public._show_demand_admin_ok(p_admin_key);

  select jsonb_build_object(
    'pending', count(*) filter (where status = 'pending'),
    'approved', count(*) filter (where status = 'approved'),
    'reported', count(*) filter (where status = 'hidden'),
    'sold', count(*) filter (where status = 'sold'),
    'rejected', count(*) filter (where status = 'rejected'),
    'all', count(*)
  ) into v_counts from public.show_out_items;

  select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at desc), '[]'::jsonb) into v_items
    from (
      select i.id, i.show_id, i.show_title, i.show_date, i.show_start_at, i.city, i.venue,
             i.name, i.member, i.condition, i.price, i.image_url, i.xianyu_url, i.note,
             i.status, i.report_count, i.created_at, i.updated_at, i.reviewed_at, i.owner_device_id
        from public.show_out_items i
       where v_tab = 'all'
          or (v_tab = 'pending' and i.status = 'pending')
          or (v_tab = 'approved' and i.status = 'approved')
          or (v_tab = 'reported' and i.status = 'hidden')
          or (v_tab = 'sold' and i.status = 'sold')
          or (v_tab = 'rejected' and i.status = 'rejected')
       order by i.created_at desc
       limit v_limit
    ) t;

  return jsonb_build_object('trial_open', public._show_demand_trial_open(), 'counts', v_counts, 'items', v_items);
end $$;
grant execute on function public.admin_list_out_items(text, text, int) to anon, authenticated;

drop function if exists public.admin_review_out_item(text, bigint, text, text);
create or replace function public.admin_review_out_item(
  p_admin_key text,
  p_id bigint,
  p_action text,
  p_reason text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_action text := lower(btrim(coalesce(p_action, '')));
  v_status text;
begin
  perform public._show_demand_admin_ok(p_admin_key);
  if v_action not in ('approve', 'reject', 'hide') then
    raise exception '无效的审核操作' using errcode = '22023';
  end if;
  v_status := case v_action when 'approve' then 'approved' when 'reject' then 'rejected' else 'hidden' end;
  update public.show_out_items
     set status = v_status,
         reviewed_at = now(),
         updated_at = now(),
         report_count = case when v_action = 'approve' then 0 else report_count end
   where id = p_id;
  if not found then raise exception '出物条目不存在' using errcode = '22023'; end if;
  return jsonb_build_object('ok', true, 'status', v_status);
end $$;
grant execute on function public.admin_review_out_item(text, bigint, text, text) to anon, authenticated;

drop function if exists public.admin_delete_out_item(text, bigint);
create or replace function public.admin_delete_out_item(p_admin_key text, p_id bigint)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  perform public._show_demand_admin_ok(p_admin_key);
  delete from public.show_out_items where id = p_id;
  return jsonb_build_object('ok', true);
end $$;
grant execute on function public.admin_delete_out_item(text, bigint) to anon, authenticated;

-- ---------- 后台审核 RPC：举报墙 ----------
drop function if exists public.admin_list_wall_entries(text, text, int);
create or replace function public.admin_list_wall_entries(
  p_admin_key text,
  p_tab text default 'pending',
  p_limit int default 100
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_tab text := coalesce(nullif(btrim(p_tab), ''), 'pending');
  v_items jsonb := '[]'::jsonb;
  v_counts jsonb := '{}'::jsonb;
  v_limit int := greatest(1, least(coalesce(p_limit, 100), 300));
begin
  perform public._show_demand_admin_ok(p_admin_key);

  select jsonb_build_object(
    'pending', count(*) filter (where status = 'pending'),
    'published', count(*) filter (where status = 'published'),
    'removed', count(*) filter (where status = 'removed'),
    'rejected', count(*) filter (where status = 'rejected'),
    'all', count(*)
  ) into v_counts from public.show_wall_entries;

  select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at desc), '[]'::jsonb) into v_items
    from (
      select e.id, e.nickname, e.account_type, e.account_masked, e.reason, e.description,
             e.evidence_urls, e.days_missing, e.status, e.admin_note,
             e.created_at, e.updated_at, e.reviewed_at, e.owner_device_id
        from public.show_wall_entries e
       where v_tab = 'all'
          or (v_tab = 'pending' and e.status = 'pending')
          or (v_tab = 'published' and e.status = 'published')
          or (v_tab = 'removed' and e.status = 'removed')
          or (v_tab = 'rejected' and e.status = 'rejected')
       order by e.created_at desc
       limit v_limit
    ) t;

  return jsonb_build_object('trial_open', public._show_demand_trial_open(), 'counts', v_counts, 'items', v_items);
end $$;
grant execute on function public.admin_list_wall_entries(text, text, int) to anon, authenticated;

drop function if exists public.admin_review_wall_entry(text, bigint, text, text);
create or replace function public.admin_review_wall_entry(
  p_admin_key text,
  p_id bigint,
  p_action text,
  p_note text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_action text := lower(btrim(coalesce(p_action, '')));
  v_status text;
  v_note text := public._show_demand_clean(p_note, 300);
begin
  perform public._show_demand_admin_ok(p_admin_key);
  if v_action not in ('publish', 'reject', 'remove') then
    raise exception '无效的审核操作' using errcode = '22023';
  end if;
  v_status := case v_action when 'publish' then 'published' when 'reject' then 'rejected' else 'removed' end;
  update public.show_wall_entries
     set status = v_status,
         admin_note = case when v_action = 'remove' and v_note = '' then '管理员核实后撤下' else v_note end,
         reviewed_at = now(),
         updated_at = now()
   where id = p_id;
  if not found then raise exception '举报记录不存在' using errcode = '22023'; end if;
  return jsonb_build_object('ok', true, 'status', v_status);
end $$;
grant execute on function public.admin_review_wall_entry(text, bigint, text, text) to anon, authenticated;

drop function if exists public.admin_list_wall_appeals(text);
create or replace function public.admin_list_wall_appeals(p_admin_key text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_items jsonb := '[]'::jsonb;
begin
  perform public._show_demand_admin_ok(p_admin_key);
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', a.id, 'entry_id', a.entry_id, 'message', a.message, 'contact', a.contact,
           'status', a.status, 'created_at', a.created_at,
           'entry_nickname', e.nickname, 'entry_account', e.account_masked,
           'entry_status', e.status
         ) order by a.created_at desc), '[]'::jsonb)
    into v_items
    from public.show_wall_appeals a
    join public.show_wall_entries e on e.id = a.entry_id
   where a.status = 'pending';
  return v_items;
end $$;
grant execute on function public.admin_list_wall_appeals(text) to anon, authenticated;

drop function if exists public.admin_resolve_wall_appeal(text, bigint, text, text);
create or replace function public.admin_resolve_wall_appeal(
  p_admin_key text,
  p_id bigint,
  p_action text,
  p_reason text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_action text := lower(btrim(coalesce(p_action, '')));
  v_entry_id bigint;
  v_note text := public._show_demand_clean(p_reason, 300);
begin
  perform public._show_demand_admin_ok(p_admin_key);
  if v_action not in ('remove', 'uphold') then
    raise exception '无效的申诉处理操作' using errcode = '22023';
  end if;
  select entry_id into v_entry_id from public.show_wall_appeals where id = p_id and status = 'pending' for update;
  if not found then raise exception '申诉记录不存在或已处理' using errcode = '22023'; end if;
  update public.show_wall_appeals
     set status = case when v_action = 'remove' then 'removed' else 'uphold' end,
         resolved_at = now()
   where id = p_id;
  if v_action = 'remove' then
    update public.show_wall_entries
       set status = 'removed',
           admin_note = case when v_note = '' then '经核实误挂，已撤下并更正' else v_note end,
           updated_at = now()
     where id = v_entry_id;
  end if;
  return jsonb_build_object('ok', true);
end $$;
grant execute on function public.admin_resolve_wall_appeal(text, bigint, text, text) to anon, authenticated;
