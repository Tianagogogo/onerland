#!/usr/bin/env python3
"""把 WebMoniter 抓到的 ONER 官方 B站新动态同步进 ONERLAND「ONER小日常」。

- 数据源：WebMoniter SQLite `data/data.db` 的 `bilibili_dynamic_items` 表（只读消费）。
- 去向：Supabase `oner_daily_videos`，走现有幂等 RPC `admin_upsert_oner_daily`。
- 红线：B站内容绝不写入封面墙 / 实时动态条（不碰 media-live/feed.json、media-archive.json）。
- 只有带 BV 号的视频动态才有小日常入口；纯图文动态标记跳过。
- 已在云端小日常里的 BV 不重复覆盖，保留管理员手工维护的信息。
- Cookie 只留在 WebMoniter 本机配置；本脚本只读 .env.backup 的 Supabase 配置，不打印密钥。

用法：python3 scripts/sync_bili_daily.py [--dry-run]
"""
import argparse
import datetime
import json
import os
import re
import sqlite3
import sys
import urllib.error
import urllib.parse
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WM_DIR = os.path.join(os.path.dirname(ROOT), 'WebMoniter')
DB = os.environ.get('BILI_WM_DB') or os.path.join(WM_DIR, 'data', 'data.db')
ENV_FILE = os.path.join(ROOT, '.env.backup')
TZ = datetime.timezone(datetime.timedelta(hours=8))
BVID_RE = re.compile(r'BV[0-9A-Za-z]{10}')
LOG_DIR = os.environ.get('ONERLAND_BILI_LOG_DIR') or os.path.expanduser('~/Library/Logs/ONERLAND')
LOG_FILE = os.path.join(LOG_DIR, 'bili-daily-sync.log')


def log(msg):
    line = '[%s] %s' % (datetime.datetime.now(TZ).strftime('%Y-%m-%d %H:%M:%S'), msg)
    print(line, flush=True)
    try:
        os.makedirs(LOG_DIR, exist_ok=True)
        with open(LOG_FILE, 'a', encoding='utf-8') as f:
            f.write(line + '\n')
    except Exception:
        pass


def load_env(path):
    env = {}
    if not os.path.exists(path):
        return env
    for line in open(path, encoding='utf-8'):
        line = line.strip()
        if not line or line.startswith('#') or '=' not in line:
            continue
        k, v = line.split('=', 1)
        env[k.strip()] = v.strip().strip('"').strip("'")
    return env


def sb_request(url, method='GET', data=None, headers=None, timeout=30):
    req = urllib.request.Request(url, data=data, method=method, headers=headers or {})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.status, r.read()
    except urllib.error.HTTPError as e:
        return e.code, e.read()


def clean_title(raw, bvid):
    title = str(raw or '').replace('\n', ' ').replace('\r', ' ').strip()
    title = re.sub(r'\s*[|｜]\s*https?://\S+.*$', '', title, flags=re.I)
    title = re.sub(r'\s*https?://\S+.*$', '', title, flags=re.I)
    title = re.sub(r'\s*BV[0-9A-Za-z]{10}.*$', '', title)
    title = re.sub(r'\s+', ' ', title).strip(' -—|｜')
    if not title or re.match(r'^https?://', title, flags=re.I):
        title = '小日常 ' + bvid
    return title[:200]


def fetch_existing_bvids(env):
    base = env['SUPABASE_URL'].rstrip('/')
    headers = {
        'apikey': env['SUPABASE_SERVICE_ROLE_KEY'],
        'Authorization': 'Bearer ' + env['SUPABASE_SERVICE_ROLE_KEY'],
    }
    query = urllib.parse.urlencode({
        'select': 'bvid',
        'bvid': 'not.is.null',
        'limit': '5000',
    })
    status, body = sb_request(base + '/rest/v1/oner_daily_videos?' + query, headers=headers)
    if status != 200:
        raise RuntimeError('读取小日常列表失败 HTTP %s: %s' % (status, body[:200]))
    rows = json.loads(body.decode('utf-8'))
    existing = set()
    for row in rows:
        m = BVID_RE.search(str((row or {}).get('bvid') or ''))
        if m:
            existing.add(m.group(0).upper())
    return existing


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--dry-run', action='store_true', help='只打印将同步哪些动态，不写云端和数据库')
    ap.add_argument('--limit', type=int, default=20, help='单次最多处理多少条待同步动态')
    args = ap.parse_args()

    if not os.path.exists(DB):
        print('WebMoniter DB not found:', DB, file=sys.stderr)
        return 2
    if not os.path.exists(ENV_FILE):
        print('missing env file:', ENV_FILE, file=sys.stderr)
        return 2
    env = load_env(ENV_FILE)
    if 'SUPABASE_URL' not in env or 'SUPABASE_SERVICE_ROLE_KEY' not in env:
        print('missing Supabase env in', ENV_FILE, file=sys.stderr)
        return 2

    con = sqlite3.connect(DB, timeout=30)
    con.row_factory = sqlite3.Row
    try:
        try:
            rows = con.execute(
                "SELECT uid, dynamic_id, uname, dynamic_type, bvid, title, text, url, pub_ts, first_seen_at "
                "FROM bilibili_dynamic_items "
                "WHERE is_new=1 AND imported=0 ORDER BY pub_ts ASC, first_seen_at ASC LIMIT ?",
                (max(1, args.limit),),
            ).fetchall()
        except sqlite3.OperationalError as e:
            if 'no such table' in str(e):
                return 0
            raise
        if not rows:
            return 0

        try:
            existing = fetch_existing_bvids(env)
        except Exception as e:
            print('读取云端小日常失败：', e, file=sys.stderr)
            return 1

        now = datetime.datetime.now(TZ).isoformat(timespec='seconds')
        imported = 0
        skipped = 0
        duplicated = 0
        failed = 0
        for row in rows:
            dynamic_id = str(row['dynamic_id'] or '')
            uname = str(row['uname'] or 'ONER')
            raw_title = row['title'] or row['text'] or ''
            m = BVID_RE.search(str(row['bvid'] or '')) or BVID_RE.search(raw_title) or BVID_RE.search(str(row['url'] or ''))
            if not m:
                skipped += 1
                log('[skip] 非视频动态（无 BV，不进小日常）dynamic=%s type=%s uname=%s url=%s title=%s' % (
                    dynamic_id, row['dynamic_type'] or '', uname, row['url'] or '', str(raw_title)[:120]))
                if not args.dry_run:
                    con.execute(
                        "UPDATE bilibili_dynamic_items SET imported=2 WHERE uid=? AND dynamic_id=?",
                        (row['uid'], dynamic_id),
                    )
                continue
            bvid = m.group(0)
            if bvid.upper() in existing:
                duplicated += 1
                log('[exists] BV 已在小日常，跳过: %s %s' % (bvid, clean_title(raw_title, bvid)[:40]))
                if not args.dry_run:
                    con.execute(
                        "UPDATE bilibili_dynamic_items SET imported=3 WHERE uid=? AND dynamic_id=?",
                        (row['uid'], dynamic_id),
                    )
                continue

            ts = float(row['pub_ts'] or 0)
            if ts <= 0:
                ts = float(row['first_seen_at'] or 0) or datetime.datetime.now(TZ).timestamp()
            if ts > 10 ** 12:
                ts = ts / 1000.0
            episode_date = datetime.datetime.fromtimestamp(ts, TZ).strftime('%Y-%m-%d')
            payload_row = {
                'category': 'ONER小日常',
                'title': clean_title(raw_title, bvid),
                'bvid': bvid,
                'page_num': 1,
                'start_sec': 0,
                'episode_date': episode_date,
                'sort_order': 0,
            }
            log('[new] %s %s | %s | %s' % (bvid, episode_date, uname, payload_row['title'][:50]))
            if args.dry_run:
                imported += 1
                continue
            base = env['SUPABASE_URL'].rstrip('/')
            headers = {
                'apikey': env['SUPABASE_SERVICE_ROLE_KEY'],
                'Authorization': 'Bearer ' + env['SUPABASE_SERVICE_ROLE_KEY'],
                'Content-Type': 'application/json',
            }
            body = json.dumps({'p_rows': [payload_row]}, ensure_ascii=False).encode('utf-8')
            status, resp = sb_request(base + '/rest/v1/rpc/admin_upsert_oner_daily', method='POST', data=body, headers=headers)
            if status not in (200, 201, 204):
                failed += 1
                log('[fail] BV %s 写入失败 HTTP %s: %s' % (bvid, status, resp[:200]))
                continue
            con.execute(
                "UPDATE bilibili_dynamic_items SET imported=1 WHERE uid=? AND dynamic_id=?",
                (row['uid'], dynamic_id),
            )
            existing.add(bvid.upper())
            imported += 1
        if not args.dry_run:
            con.commit()
        summary = {
            'ok': failed == 0,
            'time': now,
            'checked': len(rows),
            'imported': imported,
            'skipped_non_video': skipped,
            'already_exists': duplicated,
            'failed': failed,
        }
        log(json.dumps(summary, ensure_ascii=False))
        return 0 if failed == 0 else 1
    finally:
        con.close()


if __name__ == '__main__':
    sys.exit(main())