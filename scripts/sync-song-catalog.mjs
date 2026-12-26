#!/usr/bin/env node
/**
 * 想听歌单白名单同步脚本（唯一数据源：assets/setlists.json）
 * 用法：node scripts/sync-song-catalog.mjs
 * 产物：sql/20261226_song_catalog_sync.sql（再由管理员在 Supabase 执行）
 * 规则与 js/setlist-ui.js 的 setlistSongKey / setlistSongCategory 保持一致。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataPath = path.join(root, 'assets/setlists.json');
const outPath = path.join(root, 'sql/20261226_song_catalog_sync.sql');

function songKey(title) {
  const norm = String(title == null ? '' : title).replace(/\s+/g, ' ').trim();
  let h = 0x811c9dc5;
  for (let i = 0; i < norm.length; i++) {
    h ^= norm.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return 'song_' + h.toString(16).padStart(8, '0');
}

function songCategory(tag) {
  const t = String(tag || '').trim();
  if (!t || /^(团歌|族歌)/.test(t)) return 'group';
  if (/solo$/i.test(t)) return 'solo';
  if (/双人曲|x|跨代合作/i.test(t)) return 'duo';
  return 'group';
}

function sqlText(value) {
  return `'${String(value == null ? '' : value).replace(/'/g, "''")}'`;
}

const parsed = JSON.parse(fs.readFileSync(dataPath, 'utf8'));
const rawSongs = Array.isArray(parsed.songs) ? parsed.songs : [];
const keys = new Map();
const songs = [];
for (const raw of rawSongs) {
  const title = String(raw && raw.title || '').trim();
  if (!title) continue;
  const key = songKey(title);
  if (keys.has(key) && keys.get(key) !== title) {
    throw new Error(`曲目 key 冲突：${key} => ${keys.get(key)} / ${title}`);
  }
  if (keys.has(key)) continue;
  keys.set(key, title);
  const tag = String(raw.tag || '').trim();
  songs.push({ key, title, tag, category: songCategory(tag) });
}

const categoryCounts = { group: 0, solo: 0, duo: 0 };
songs.forEach(s => { categoryCounts[s.category] += 1; });

const values = songs.map(s =>
  `(${sqlText(s.key)}, ${sqlText(s.title)}, ${sqlText(s.tag)}, ${sqlText(s.category)}, true, now())`
).join(',\n');
const activeKeys = songs.map(s => sqlText(s.key)).join(', ');

const sql = `-- ============================================================
-- ONERLAND · 想听歌单曲库同步（自动生成，请勿手改）
-- 数据源：assets/setlists.json · songs（${songs.length} 首）
-- 生成脚本：node scripts/sync-song-catalog.mjs
-- 分类：团曲（ONER） ${categoryCounts.group} / 单人 ${categoryCounts.solo} / 双人 ${categoryCounts.duo}
-- 说明：这是想听歌单白名单唯一来源；曲库变更后重跑脚本并执行本文件。
-- 幂等：可重复执行。
-- ============================================================

begin;

create table if not exists public.show_song_catalog (
  song_key text primary key,
  title text not null,
  tag text not null default '',
  category text not null constraint ck_show_song_catalog_category check (category in ('group', 'solo', 'duo')),
  active boolean not null default true,
  updated_at timestamptz not null default now()
);

alter table public.show_song_catalog enable row level security;
revoke all on public.show_song_catalog from anon, authenticated;

insert into public.show_song_catalog (song_key, title, tag, category, active, updated_at) values
${values}
on conflict (song_key) do update
set title = excluded.title,
    tag = excluded.tag,
    category = excluded.category,
    active = true,
    updated_at = now();

update public.show_song_catalog
set active = false,
    updated_at = now()
where song_key not in (${activeKeys});

-- 清掉曲库已移除曲目的旧票，再收紧约束为 key 格式（白名单由 show_song_catalog + RPC 校验）
delete from public.show_song_votes v
where not exists (
  select 1 from public.show_song_catalog c
  where c.song_key = v.song_key and c.active = true
);

alter table public.show_song_votes drop constraint if exists ck_show_song_votes_song_key;
alter table public.show_song_votes
  add constraint ck_show_song_votes_song_key check (song_key ~ '^song_[0-9a-f]{8}$');

commit;
`;

fs.writeFileSync(outPath, sql);
console.log(`songs=${songs.length} group=${categoryCounts.group} solo=${categoryCounts.solo} duo=${categoryCounts.duo}`);
console.log(`wrote ${path.relative(root, outPath)}`);
