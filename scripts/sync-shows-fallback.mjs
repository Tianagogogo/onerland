#!/usr/bin/env node
/**
 * 静态兜底快照同步脚本（演出 / 应援词 / 物料）
 *
 * 作用：把线上 Supabase 的只读数据导出成仓库内的 JSON 快照，
 *      用于「Supabase 限流或挂掉时站点仍可浏览」的降级兜底：
 *        oner_public_shows  → data/shows-fallback.json
 *        fan_chants         → assets/chants_fallback.json
 *        oner_daily_videos  → assets/daily_fallback.json
 *        oner_public_shows  → data/shows-calendar.ics（日历订阅）
 *      前端只在实时请求失败时才去取快照，正常访问不会多消耗流量。
 *
 * 用法：
 *   node scripts/sync-shows-fallback.mjs            # 导出 + 升版本 + 提交 + 推送
 *   node scripts/sync-shows-fallback.mjs --no-push  # 只导出 + 升版本 + 提交
 *   node scripts/sync-shows-fallback.mjs --dry      # 只导出，不改版本不提交
 *
 * 什么时候跑：每次演出信息有增删改（新增场次、改场馆/日期/海报）之后跑一次，
 * 否则兜底快照会停留在旧数据上。纯浏览不受影响，只影响云端挂掉时的降级内容。
 */

import { readFile, writeFile } from 'node:fs/promises';
import { execSync } from 'node:child_process';
import path from 'node:path';
import { buildShowsCalendar } from './generate-shows-ics.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT_FILE = path.join(ROOT, 'data/shows-fallback.json');
const CHANT_OUT_FILE = path.join(ROOT, 'assets/chants_fallback.json');
const DAILY_OUT_FILE = path.join(ROOT, 'assets/daily_fallback.json');
const ICS_OUT_FILE = path.join(ROOT, 'data/shows-calendar.ics');
const INDEX_FILE = path.join(ROOT, 'index.html');
const SW_FILE = path.join(ROOT, 'sw.js');

const argv = process.argv.slice(2);
const NO_PUSH = argv.includes('--no-push');
const DRY = argv.includes('--dry');

function log(msg) { console.log(msg); }
function fail(msg) { console.error(`✗ ${msg}`); process.exit(1); }

/** 从 js/config.js 读取 Supabase 地址与 anon key（前端公开凭据，只读权限足够导数据） */
async function readSupabaseConfig() {
  const cfg = await readFile(path.join(ROOT, 'js/config.js'), 'utf8');
  const url = (cfg.match(/https:\/\/[a-z0-9]+\.supabase\.co/) || [])[0];
  const key = (cfg.match(/eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/) || [])[0];
  if (!url || !key) fail('js/config.js 里找不到 Supabase URL 或 anon key');
  return { url, key };
}

/** 拉取线上演出数据，解包 payload 字段 */
async function fetchShows(url, key) {
  const res = await fetch(`${url}/rest/v1/rpc/oner_public_shows`, {
    method: 'POST',
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json'
    },
    body: '{}'
  });
  if (!res.ok) fail(`拉取失败：HTTP ${res.status}（若返回 402，说明 Supabase 已因超额限流，等额度重置后再跑）`);
  const data = await res.json();
  const rows = (Array.isArray(data) ? data : [])
    .map(item => (item && item.payload) ? item.payload : item)
    .filter(item => item && item.id != null);
  if (!rows.length) fail('拉取结果为空，未覆盖旧快照（避免把兜底清空）');
  return rows;
}

/** 通用表读取：只读 anon key 拿全表，失败返回 null（不覆盖旧快照） */
async function fetchTable(url, key, table, select, order) {
  const build = fields => `${url}/rest/v1/${table}?select=${fields}&order=${order}`;
  let res = await fetch(build(select), { headers: { apikey: key, Authorization: `Bearer ${key}` } });
  if (!res.ok) {
    const raw = await res.text().catch(() => '');
    // 兼容旧库缺列：去掉报错里提到的列再试一次
    const m = raw.match(/column\s+"?([a-z_]+)"?\s+does not exist/i);
    if (m && select.includes(m[1])) {
      const narrow = select.split(',').filter(f => f !== m[1]).join(',');
      res = await fetch(build(narrow), { headers: { apikey: key, Authorization: `Bearer ${key}` } });
    }
    if (!res.ok) {
      log(`⚠ ${table} 拉取失败：HTTP ${res.status}（保留旧快照）`);
      return null;
    }
  }
  const rows = await res.json().catch(() => null);
  if (!Array.isArray(rows) || !rows.length) {
    log(`⚠ ${table} 拉取结果为空（保留旧快照）`);
    return null;
  }
  return rows;
}

/** 生成下一个构建版本号：取当前最大时间戳与当前时间中较大的一个，保证单调递增 */
async function nextVersionStamp() {
  const html = await readFile(INDEX_FILE, 'utf8');
  const stamps = [...html.matchAll(/v=(\d{8})_(\d{4})/g)].map(m => `${m[1]}_${m[2]}`).sort();
  const prev = stamps.length ? stamps[stamps.length - 1] : '20000101_0000';
  const now = new Date();
  const pad = n => String(n).padStart(2, '0');
  const cur = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}`;
  if (cur > prev) return { from: prev, to: cur };
  // 本地时钟落后于上一次发布时，在旧版本上加一分钟
  const [d, t] = prev.split('_');
  const dt = new Date(
    Number(d.slice(0, 4)), Number(d.slice(4, 6)) - 1, Number(d.slice(6, 8)),
    Number(t.slice(0, 2)), Number(t.slice(2, 4)) + 1
  );
  const to = `${dt.getFullYear()}${pad(dt.getMonth() + 1)}${pad(dt.getDate())}_${pad(dt.getHours())}${pad(dt.getMinutes())}`;
  return { from: prev, to };
}

async function bumpVersions(stamp) {
  const html = await readFile(INDEX_FILE, 'utf8');
  await writeFile(INDEX_FILE, html.replaceAll(`v=${stamp.from}`, `v=${stamp.to}`));

  const sw = await readFile(SW_FILE, 'utf8');
  const m = sw.match(/onerland-pwa-v(\d+)/);
  if (!m) fail('sw.js 里找不到 CACHE_NAME 版本号');
  const next = `onerland-pwa-v${Number(m[1]) + 1}`;
  await writeFile(SW_FILE, sw.replace(`onerland-pwa-v${m[1]}`, next));
  return next;
}

function sh(cmd) {
  return execSync(cmd, { cwd: ROOT, stdio: 'pipe' }).toString().trim();
}

(async () => {
  const { url, key } = await readSupabaseConfig();

  log(`→ 拉取 ${url} 演出数据…`);
  const rows = await fetchShows(url, key);

  log('→ 拉取应援词 / 物料数据…');
  const chants = await fetchTable(
    url, key, 'fan_chants',
    'id,title,category,album,video_url,content,created_at,audio_url',
    'created_at.asc'
  );
  const dailies = await fetchTable(
    url, key, 'oner_daily_videos',
    'id,category,title,bvid,page_num,start_sec,episode_date,episode_note,sort_order,created_at',
    'episode_date.desc.nullslast,id.desc'
  );

  const json = JSON.stringify(rows);
  const chantJson = chants ? JSON.stringify(chants) : null;
  const dailyJson = dailies ? JSON.stringify(dailies) : null;
  const icsText = buildShowsCalendar(rows, new Date());

  let changed = 0;
  const writeIfChanged = async (file, data, label, count, unit) => {
    if (data == null) return;
    const prevRaw = await readFile(file, 'utf8').catch(() => '');
    let prevJson = '';
    try { prevJson = prevRaw ? JSON.stringify(JSON.parse(prevRaw)) : ''; } catch (e) { prevJson = ''; }
    if (!argv.includes('--force') && prevJson === data) {
      log(`✓ ${label} 无变化`);
      return;
    }
    await writeFile(file, data);
    changed += 1;
    const kb = (Buffer.byteLength(data) / 1024).toFixed(1);
    log(`✓ 已写入 ${path.relative(ROOT, file)}：${count} ${unit}，${kb} KB`);
  };

  const writeTextIfChanged = async (file, text, label, count, unit) => {
    const prevRaw = await readFile(file, 'utf8').catch(() => '');
    if (!argv.includes('--force') && prevRaw === text) {
      log(`✓ ${label} 无变化`);
      return;
    }
    await writeFile(file, text);
    changed += 1;
    const kb = (Buffer.byteLength(text) / 1024).toFixed(1);
    log(`✓ 已写入 ${path.relative(ROOT, file)}：${count} ${unit}，${kb} KB`);
  };

  await writeIfChanged(OUT_FILE, json, '演出', rows.length, '场');
  await writeIfChanged(CHANT_OUT_FILE, chantJson, '应援词', chants ? chants.length : 0, '首');
  await writeIfChanged(DAILY_OUT_FILE, dailyJson, '物料', dailies ? dailies.length : 0, '条');
  await writeTextIfChanged(ICS_OUT_FILE, icsText, '演出日历', (icsText.match(/BEGIN:VEVENT/g) || []).length, '场');

  if (!changed) {
    log('✓ 快照与演出日历均无变化，跳过（不升版本、不产生提交）');
    return;
  }

  if (DRY) {
    log('（--dry：未升版本、未提交）');
    return;
  }

  const stamp = await nextVersionStamp();
  const swVersion = await bumpVersions(stamp);
  log(`✓ 版本号 ${stamp.from} → ${stamp.to}，SW ${swVersion}`);

  sh('git add -A');
  const msg = `chore: 同步静态兜底快照与演出日历（演出 ${rows.length} 场${chants ? ` / 应援词 ${chants.length} 首` : ''}${dailies ? ` / 物料 ${dailies.length} 条` : ''}）`;
  sh(`git commit -q -m "${msg}"`);
  log(`✓ 已提交：${sh('git log --oneline -1')}`);

  if (NO_PUSH) {
    log('（--no-push：未推送，手动执行 git push origin main）');
    return;
  }
  try {
    sh('git push origin main 2>&1');
    log('✓ 已推送到 main，Cloudflare Pages 约 45 秒后生效');
  } catch (e) {
    const out = String((e.stdout || '') + (e.stderr || ''));
    if (out.includes('rejected') || out.includes('non-fast-forward')) {
      log('⚠ 远端有新提交（通常是自动数据更新），正在 rebase 后重推…');
      sh('git pull --rebase origin main');
      sh('git push origin main 2>&1');
      log('✓ rebase 后推送成功');
    } else {
      fail(`推送失败：${out.slice(0, 300)}`);
    }
  }
})();
