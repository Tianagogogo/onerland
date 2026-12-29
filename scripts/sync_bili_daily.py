#!/usr/bin/env python3
"""把 WebMoniter 抓到的烤鸭集团 B站新投稿里属于 ONER 的视频同步进「ONER小日常」。

口径（2026-12-28 起）：
- 只消费 WebMoniter SQLite 里烤鸭集团 UID 172392717 的新动态；ONER 官号 670365731 只记录不写入。
- 判断顺序：标题或 tag 含 HIGH5 / BC221 / 坤音三代等其他艺人关键词的先排除跳过并记日志；
  否则 tag 含 ONER / 灵超 / 岳岳 / 木子洋 的视频自动进小日常。
- 标题/tag 判断不了的进待确认（imported=4），不自动写入；tag 取不到也进待确认。
- 专栏/纯图文等无 BV 动态跳过并记日志（imported=2）。
- 已在云端小日常里的 BV 跳过不覆盖（imported=3）；写入时使用 B站原发布日期。
- 红线：B站内容绝不写入封面墙 / 实时动态条（不碰 media-live/feed.json、media-archive.json）。
- Cookie 只留在 WebMoniter 本机配置；本脚本只读 .env.backup 的 Supabase 配置，不打印密钥。

imported 状态：0=待处理，1=已入小日常，2=非视频跳过，3=云端已有，4=待人工确认，5=其他艺人跳过。
用法：python3 scripts/sync_bili_daily.py [--dry-run]
"""
import argparse
import datetime
import gzip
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
KAOYA_UID = '172392717'
TAG_API = 'https://api.bilibili.com/x/tag/archive/tags?bvid='
VIEW_API = 'https://api.bilibili.com/x/web-interface/view?bvid='
COVERS_FILE = os.path.join(ROOT, 'assets', 'daily_covers.json')
TAG_USER_AGENT = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
ONER_TAG_TOKENS = ('ONER', '灵超', '岳岳', '木子洋')
OTHER_ARTIST_TAG_TOKENS = ('HIGH5', 'BC221', '坤音三代')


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


def _match_tokens(text, tokens):
    text = str(text or '').upper()
    return any(token.upper() in text for token in tokens)


def classify_video(title, tags):
    """判断归属：other=其他艺人跳过（标题/tag 优先排除），oner=进小日常，unknown=待确认。"""
    if _match_tokens(title, OTHER_ARTIST_TAG_TOKENS):
        return 'other'
    names = [str(t or '').strip() for t in (tags or []) if str(t or '').strip()]
    joined = ' '.join(names)
    if _match_tokens(joined, OTHER_ARTIST_TAG_TOKENS):
        return 'other'
    if _match_tokens(joined, ONER_TAG_TOKENS):
        return 'oner'
    return 'unknown'


def fetch_video_tags(bvid):
    """只读查询 B站视频 tag 列表；请求失败返回 None（进入待确认，不写入）。"""
    url = TAG_API + urllib.parse.quote(bvid)
    req = urllib.request.Request(url, headers={
        'User-Agent': TAG_USER_AGENT,
        'Referer': 'https://www.bilibili.com/video/' + bvid,
    })
    try:
        with urllib.request.urlopen(req, timeout=15) as r:
            payload = json.loads(r.read().decode('utf-8'))
        if payload.get('code') != 0:
            return None
        data = payload.get('data')
        if not isinstance(data, list):
            return None
        return [str(item.get('tag_name') or '').strip() for item in data if isinstance(item, dict) and item.get('tag_name')]
    except Exception:
        return None


def load_cover_meta():
    try:
        with open(COVERS_FILE, encoding='utf-8') as f:
            data = json.load(f)
        return data if isinstance(data, dict) else {}
    except Exception:
        return {}


def save_cover_meta(meta):
    try:
        os.makedirs(os.path.dirname(COVERS_FILE), exist_ok=True)
        with open(COVERS_FILE, 'w', encoding='utf-8') as f:
            json.dump(meta, f, ensure_ascii=False, indent=1, sort_keys=True)
    except Exception as e:
        log('[cover-write-failed] %s' % e)


def fetch_cover_meta(bvid):
    """从 B站公开视频页读取封面与时长；失败返回 None，不阻塞入库。"""
    bvid = str(bvid or '').strip()
    if not bvid:
        return None
    url = 'https://www.bilibili.com/video/' + urllib.parse.quote(bvid) + '/'
    req = urllib.request.Request(url, headers={
        'User-Agent': TAG_USER_AGENT,
        'Accept-Encoding': 'gzip',
        'Accept-Language': 'zh-CN,zh;q=0.9',
        'Referer': 'https://www.bilibili.com/',
    })
    try:
        with urllib.request.urlopen(req, timeout=15) as r:
            body = r.read()
            if r.headers.get('Content-Encoding') == 'gzip':
                body = gzip.decompress(body)
        txt = body.decode('utf-8', 'ignore')
        m = re.search(r'window\.__INITIAL_STATE__\s*=\s*(\{.*?\});\s*\(function', txt, re.S)
        if not m:
            return None
        data = json.loads(m.group(1).replace('undefined', 'null'))
        video = data.get('videoData') if isinstance(data, dict) else None
        if not isinstance(video, dict):
            return None
        cover = str(video.get('pic') or '').replace('http://', 'https://')
        if not cover.startswith('https://'):
            return None
        duration = int(video.get('duration') or 0)
        return {'cover': cover, 'duration': max(0, duration)}
    except Exception:
        return None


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
                "WHERE uid=? AND is_new=1 AND imported=0 ORDER BY pub_ts ASC, first_seen_at ASC LIMIT ?",
                (KAOYA_UID, max(1, args.limit)),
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
        skipped_other = 0
        pending_manual = 0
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

            title_text = clean_title(raw_title, bvid)
            if classify_video(title_text, None) == 'other':
                skipped_other += 1
                log('[skip] 标题含其他艺人关键词，先进小日常排除: BV=%s title=%s' % (bvid, title_text[:120]))
                if not args.dry_run:
                    con.execute(
                        "UPDATE bilibili_dynamic_items SET imported=5 WHERE uid=? AND dynamic_id=?",
                        (row['uid'], dynamic_id),
                    )
                continue

            tags = fetch_video_tags(bvid)
            if tags is None:
                pending_manual += 1
                log('[pending] 视频 tag 获取失败，待人工确认不写入: BV=%s title=%s uid=%s dynamic=%s' % (
                    bvid, title_text[:80], row['uid'], dynamic_id))
                if not args.dry_run:
                    con.execute(
                        "UPDATE bilibili_dynamic_items SET imported=4 WHERE uid=? AND dynamic_id=?",
                        (row['uid'], dynamic_id),
                    )
                continue
            decision = classify_video(title_text, tags)
            tag_text = ' / '.join(tags) if tags else '（无 tag）'
            if decision == 'other':
                skipped_other += 1
                log('[skip] 其他艺人关键词，不进小日常: BV=%s title=%s tags=%s' % (bvid, title_text[:80], tag_text))
                if not args.dry_run:
                    con.execute(
                        "UPDATE bilibili_dynamic_items SET imported=5 WHERE uid=? AND dynamic_id=?",
                        (row['uid'], dynamic_id),
                    )
                continue
            if decision == 'unknown':
                pending_manual += 1
                log('[pending] 标题/tag 无法判断归属，待人工确认不写入: BV=%s title=%s tags=%s' % (
                    bvid, title_text[:80], tag_text))
                if not args.dry_run:
                    con.execute(
                        "UPDATE bilibili_dynamic_items SET imported=4 WHERE uid=? AND dynamic_id=?",
                        (row['uid'], dynamic_id),
                    )
                continue
            log('[tag] ONER 归属确认: BV=%s title=%s tags=%s' % (bvid, title_text[:60], tag_text))

            ts = float(row['pub_ts'] or 0)
            if ts <= 0:
                ts = float(row['first_seen_at'] or 0) or datetime.datetime.now(TZ).timestamp()
            if ts > 10 ** 12:
                ts = ts / 1000.0
            episode_date = datetime.datetime.fromtimestamp(ts, TZ).strftime('%Y-%m-%d')
            cover_meta = None if args.dry_run else fetch_cover_meta(bvid)
            if cover_meta and not args.dry_run:
                covers = load_cover_meta()
                covers[bvid.upper()] = cover_meta
                save_cover_meta(covers)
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
            'skipped_other_artist': skipped_other,
            'pending_manual': pending_manual,
            'failed': failed,
        }
        log(json.dumps(summary, ensure_ascii=False))
        return 0 if failed == 0 else 1
    finally:
        con.close()


if __name__ == '__main__':
    sys.exit(main())