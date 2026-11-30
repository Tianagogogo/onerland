-- 改期场次：可选记录改期前（原定）海报地址
-- 前端同时兼容 platform JSON 内的 original_poster_url，本列用于后续独立查询/排序；重复执行安全。
alter table if exists public.tickets
  add column if not exists original_poster_url text;

comment on column public.tickets.original_poster_url is '改期场次的初版（原定）海报地址，可为空';
