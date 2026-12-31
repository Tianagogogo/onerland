#!/usr/bin/env python3
"""把本地 WebMoniter 抓到的微博/小红书/抖音新动态同步到封面墙「实时动态条」。
- Cookie 只留在本机 WebMoniter/config.yml 与 Docker，不进入本脚本或输出。
- 新动态进入 pending；管理员在封面墙点「确认入库」后由 /api/admin 移到 confirmed。
- 数据存 Supabase Storage 公开桶 media-live/feed.json（含 confirmed 与云端封面墙档案 archive），前端通过 /sb 读取；同时写仓库 data/live-feed.json 作离线兜底。
- 抖音开播提醒保留在实时动态条 pending（kind=live），只做开播提醒，不进入封面墙 confirmed/archive。
- B站动态不走本脚本：由 scripts/sync_bili_daily.py 直接写入「ONER小日常」，不进封面墙/实时动态条。
用法：python3 scripts/sync_live_feed.py [--dry-run] [--no-upload]
"""
import argparse, datetime, hashlib, json, os, re, sys, time, urllib.parse, urllib.request, urllib.error, sqlite3

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WM_DIR = os.path.join(os.path.dirname(ROOT), 'WebMoniter')
DB = os.path.join(WM_DIR, 'data', 'data.db')
ARCHIVE = os.path.join(ROOT, 'data', 'media-archive.json')
LOCAL_FEED = os.path.join(ROOT, 'data', 'live-feed.json')
FEEDS_FILE = os.path.join(ROOT, 'feeds_data.json')
ENV_FILE = os.path.join(ROOT, '.env.backup')
ENV_FILE_FALLBACK = os.path.join(os.path.dirname(ROOT), 'onerland', '.env.backup')
BUCKET = 'media-live'
TZ = datetime.timezone(datetime.timedelta(hours=8))

MEMBER_WEIBO = {'6524267181': 'oner', '6392771552': 'yue', '6400910760': 'yang', '6400910962': 'ling'}
MEMBER_XHS = {
    '64d9d216000000000100646b': 'oner',
    '5a5c65f811be106a7251d287': 'yue',
    '5a5c7e6111be1064506d7edf': 'yang',
    '5a5ca2e2e8ac2b239b29d3a6': 'ling',
}
MEMBER_DOUYIN = {
    'ONER_20180830_': 'oner',
    'YY_19920711': 'yue',
    'MZY_19940421': 'yang',
    'LC_20010109': 'ling',
}
XHS_NAMES = {
    '64d9d216000000000100646b': 'ONER',
    '5a5c65f811be106a7251d287': '岳岳pinkray',
    '5a5c7e6111be1064506d7edf': '木子洋Kwin',
    '5a5ca2e2e8ac2b239b29d3a6': '灵超DIDI',
}
WEIBO_NAMES = {
    '6524267181': 'ONER', '6392771552': '岳岳PINKRAY',
    '6400910760': '木子洋KWIN', '6400910962': '灵超DIDI',
}
WEIBO_AVATAR_DIR = {
    '6524267181': 'ONER', '6392771552': '岳岳PINKRAY',
    '6400910760': '木子洋KWIN', '6400910962': '灵超DIDI',
}


def load_env(path):
    env = {}
    if not os.path.exists(path) and os.path.exists(ENV_FILE_FALLBACK):
        path = ENV_FILE_FALLBACK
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
            return r.status, r.read(), dict(r.headers)
    except urllib.error.HTTPError as e:
        return e.code, e.read(), dict(e.headers)


def sb_headers(env, extra=None):
    h = {
        'apikey': env['SUPABASE_SERVICE_ROLE_KEY'],
        'Authorization': 'Bearer ' + env['SUPABASE_SERVICE_ROLE_KEY'],
    }
    if extra:
        h.update(extra)
    return h


def fetch_remote_feed(env):
    url = f"{env['SUPABASE_URL']}/storage/v1/object/public/{BUCKET}/feed.json?t={int(time.time())}"
    st, body, _ = sb_request(url)
    if st == 200:
        try:
            d = json.loads(body.decode('utf-8'))
            if isinstance(d, dict):
                return d
        except Exception:
            pass
    return {'version': 1, 'pending': [], 'confirmed': [], 'dismissed': []}


def upload_object(env, path, content, content_type='application/json', cache='60'):
    url = f"{env['SUPABASE_URL']}/storage/v1/object/{BUCKET}/{path}"
    h = sb_headers(env, {
        'Content-Type': content_type,
        'x-upsert': 'true',
        'Cache-Control': f'public, max-age={cache}',
    })
    st, body, _ = sb_request(url, 'POST', data=content, headers=h)
    if st not in (200, 201):
        print('upload failed', path, st, body[:200], file=sys.stderr)
        return False
    return True


def read_wm_cookie(section):
    """读取 WebMoniter/config.yml 指定分段的 cookie；只留在内存，不打印。"""
    cfg_path = os.path.join(WM_DIR, 'config.yml')
    try:
        text = open(cfg_path, encoding='utf-8').read()
        block = re.search(r'^' + re.escape(section) + r':\n(.*?)(?=^[a-zA-Z0-9_]+:|\Z)', text, re.M | re.S)
        if not block:
            return ''
        cm = re.search(r'^\s+cookie:\s*("(?:[^"\\]|\\.)*"|\'(?:[^\'\\]|\\.)*\'|.*)$', block.group(1), re.M)
        if not cm:
            return ''
        cookie = cm.group(1).strip()
        if cookie.startswith('"'):
            cookie = json.loads(cookie)
        elif cookie.startswith("'"):
            cookie = cookie[1:-1]
        return cookie
    except Exception:
        return ''


def fetch_xhs_cover(note_id):
    """尝试用本机 WebMoniter 的小红书 Cookie 读取笔记页 og:image；失败或登录页占位图返回空。"""
    cookie = read_wm_cookie('xhs')
    headers = {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'zh-CN,zh;q=0.9',
        'Referer': 'https://www.xiaohongshu.com/',
    }
    if cookie:
        headers['Cookie'] = cookie
    try:
        req = urllib.request.Request(f'https://www.xiaohongshu.com/explore/{note_id}', headers=headers)
        with urllib.request.urlopen(req, timeout=20) as r:
            html = r.read().decode('utf-8', 'replace')
        for pat in [
            r'<meta[^>]+property=["\']og:image["\'][^>]+content=["\']([^"\']+)',
            r'<meta[^>]+content=["\']([^"\']+)["\'][^>]+property=["\']og:image["\']',
            r'"urlDefault"\s*:\s*"([^"]+)"',
        ]:
            m = re.search(pat, html, re.I)
            if not m or not m.group(1):
                continue
            url = m.group(1).replace('&amp;', '&')
            if url.startswith('//'):
                url = 'https:' + url
            # 登录页/占位图，不能当笔记封面入库
            if 'picasso-static.xiaohongshu.com' in url or '/fe-platform/' in url:
                continue
            return url
    except Exception:
        pass
    return ''


def detect_image_type(raw):
    if raw.startswith(b'\x89PNG\r\n\x1a\n'):
        return 'image/png', '.png'
    if raw[:4] == b'RIFF' and raw[8:12] == b'WEBP':
        return 'image/webp', '.webp'
    if raw[:6] in (b'GIF87a', b'GIF89a'):
        return 'image/gif', '.gif'
    if raw[:3] == b'\xff\xd8\xff':
        return 'image/jpeg', '.jpg'
    if raw[4:12] == b'ftypavif':
        return 'image/avif', '.avif'
    return 'image/jpeg', '.jpg'


def weibo_cover_url_from_json(j):
    """从微博 status show JSON 里提取首图或视频封面。"""
    if not isinstance(j, dict):
        return ''
    root = j.get('data') if isinstance(j.get('data'), dict) else j
    for obj in (root, root.get('retweeted_status') if isinstance(root.get('retweeted_status'), dict) else {}):
        if not isinstance(obj, dict):
            continue
        for p in obj.get('pics') or []:
            if not isinstance(p, dict):
                continue
            val = ((p.get('large') or {}).get('url')
                   or (p.get('largest') or {}).get('url')
                   or p.get('url'))
            if val:
                return str(val).replace('&amp;', '&')
        pi = obj.get('page_info')
        if isinstance(pi, dict):
            pp = pi.get('page_pic')
            if isinstance(pp, dict) and pp.get('url'):
                return str(pp['url']).replace('&amp;', '&')
            if isinstance(pp, str) and pp:
                return pp.replace('&amp;', '&')
            media = pi.get('media_info') or {}
            if isinstance(media, dict):
                b64 = media.get('stream_url') or media.get('mp4_url') or ''
                # 视频 mp4 不能当图片；只取 page_pic
        mmi = obj.get('mix_media_info')
        if isinstance(mmi, dict):
            for item in mmi.get('items') or []:
                data = (item or {}).get('data') if isinstance(item, dict) else None
                if not isinstance(data, dict):
                    continue
                for key in ('media_info', 'pic_info'):
                    pass
                if data.get('url'):
                    return str(data['url']).replace('&amp;', '&')
                if data.get('large_url'):
                    return str(data['large_url']).replace('&amp;', '&')
    return ''


def fetch_weibo_cover_bytes(mid, uid=''):
    """微博封面补齐：优先 status show JSON 的 pics/page_pic，再退回单帖页 og:image。失败返回空。"""
    cookie = read_wm_cookie('weibo')
    ua = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
    referer = f'https://weibo.com/{uid}/{mid}' if uid else f'https://weibo.com/{mid}'
    json_headers = {
        'User-Agent': ua,
        'Accept': 'application/json, text/plain, */*',
        'Accept-Language': 'zh-CN,zh;q=0.9',
        'Referer': referer,
        'X-Requested-With': 'XMLHttpRequest',
        'MWeibo-Pwa': '1',
    }
    if cookie:
        json_headers['Cookie'] = cookie
    img_url = ''
    for url in [f'https://weibo.com/ajax/statuses/show?id={mid}', f'https://m.weibo.cn/statuses/show?id={mid}']:
        try:
            req = urllib.request.Request(url, headers=json_headers)
            with urllib.request.urlopen(req, timeout=20) as r:
                data = json.loads(r.read().decode('utf-8', 'replace'))
            img_url = weibo_cover_url_from_json(data)
            if img_url:
                break
        except Exception:
            continue
    if not img_url:
        try:
            html_headers = {'User-Agent': ua, 'Accept': 'text/html,*/*', 'Referer': 'https://weibo.com/'}
            if cookie:
                html_headers['Cookie'] = cookie
            req = urllib.request.Request(referer, headers=html_headers)
            with urllib.request.urlopen(req, timeout=20) as r:
                html = r.read().decode('utf-8', 'replace')
            for pat in [
                r'<meta[^>]+property=["\']og:image["\'][^>]+content=["\']([^"\']+)',
                r'<meta[^>]+content=["\']([^"\']+)["\'][^>]+property=["\']og:image["\']',
            ]:
                m = re.search(pat, html, re.I)
                if m and m.group(1) and 'default' not in m.group(1):
                    img_url = m.group(1).replace('&amp;', '&')
                    break
        except Exception:
            pass
    if not img_url:
        return b''
    if img_url.startswith('//'):
        img_url = 'https:' + img_url
    img_headers = {'User-Agent': ua, 'Referer': 'https://weibo.com/', 'Accept': 'image/avif,image/webp,image/*,*/*;q=0.8'}
    return download_url(img_url, img_headers)


def is_live_notice(item):
    if not isinstance(item, dict):
        return False
    return str(item.get('kind') or '').strip().lower() == 'live' or 'live.douyin.com' in str(item.get('url') or '').lower()


def download_url(url, headers=None):
    try:
        req = urllib.request.Request(url, headers=headers or {'User-Agent': 'Mozilla/5.0'})
        with urllib.request.urlopen(req, timeout=25) as r:
            if r.status != 200:
                return b''
            return r.read()
    except Exception:
        return b''


def ensure_bucket(env):
    url = f"{env['SUPABASE_URL']}/storage/v1/bucket"
    st, body, _ = sb_request(url, headers=sb_headers(env))
    if st == 200:
        try:
            if any(x.get('id') == BUCKET for x in json.loads(body)):
                return
        except Exception:
            pass
    payload = json.dumps({'id': BUCKET, 'name': BUCKET, 'public': True, 'file_size_limit': 5242880}).encode()
    sb_request(url, 'POST', data=payload, headers=sb_headers(env, {'Content-Type': 'application/json'}))


def norm_url(u):
    u = str(u or '').strip()
    u = re.sub(r'^https?://', '', u)
    u = re.sub(r'[?#].*$', '', u)
    return u.rstrip('/').lower()


def load_archive_keys():
    try:
        data = json.load(open(ARCHIVE, encoding='utf-8'))
        items = data.get('items') if isinstance(data, dict) else data
    except Exception:
        items = []
    urls, ids = set(), set()
    for it in items or []:
        if not isinstance(it, dict):
            continue
        if it.get('url'):
            urls.add(norm_url(it['url']))
        if it.get('id') is not None:
            ids.add(str(it['id']).lower())
    return urls, ids


def archive_has_item(keys, url, item_id, extra_tokens=()):
    urls, ids = keys
    if norm_url(url) in urls or str(item_id).lower() in ids:
        return True
    for t in extra_tokens:
        if not t:
            continue
        t = str(t).lower()
        if any(t in u for u in urls):
            return True
    return False


def clean_text(text, max_len=500):
    s = re.sub(r'\s+', ' ', str(text or '')).strip()
    return s[:max_len]



def compress_image(src_path):
    """用 macOS sips 压到适合封面的尺寸，返回 bytes；失败退回原文件。"""
    raw = open(src_path, 'rb').read()
    if len(raw) <= 2 * 1024 * 1024:
        return raw
    import subprocess, tempfile
    try:
        fd, out = tempfile.mkstemp(suffix='.jpg')
        os.close(fd)
        subprocess.run(['sips', '-Z', '1600', '-s', 'format', 'jpeg', '-s', 'formatOptions', '72', src_path, '--out', out],
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True, timeout=30)
        data = open(out, 'rb').read()
        os.unlink(out)
        return data if data else raw
    except Exception:
        return raw


def read_social_rss_candidates(env, upload, known_covers=None):
    known_covers = known_covers or {}
    """把每小时巡检写入 feeds_data.json 的 TikTok / Instagram 新帖转成待确认动态。"""
    out = []
    if not os.path.exists(FEEDS_FILE):
        return out
    try:
        payload = json.load(open(FEEDS_FILE, encoding='utf-8'))
    except Exception:
        return out
    artist_member = {'oner': 'oner', 'pinkray': 'yue', 'kwin': 'yang', 'didi': 'ling'}
    for post in (payload.get('posts') or []):
        if not isinstance(post, dict):
            continue
        pname = str(post.get('platformName') or '').strip().lower()
        if pname not in ('tiktok', 'instagram'):
            continue
        platform = pname
        link = str(post.get('link') or '').strip()
        if not link:
            continue
        member = artist_member.get(str(post.get('artistId') or '').lower(), '')
        if not member:
            continue
        token = ''
        if platform == 'tiktok':
            m = re.search(r'/video/(\d+)', link) or re.search(r'/(\d{15,20})(?:[/?]|$)', link)
            token = m.group(1) if m else hashlib.md5(link.encode()).hexdigest()[:16]
        else:
            m = re.search(r'instagram\.com/(?:p|reel)/([^/?#]+)', link)
            token = m.group(1) if m else hashlib.md5(link.encode()).hexdigest()[:16]
        ts = int(post.get('timestamp') or 0)
        if ts > 10 ** 12:
            ts = ts // 1000
        dt = datetime.datetime.fromtimestamp(ts, TZ) if ts else datetime.datetime.now(TZ)
        cover_url = str(known_covers.get(f'live-{platform}-{token}') or '')
        imgs = post.get('imgs') or []
        if not cover_url and upload and imgs:
            raw = download_url(imgs[0], {'User-Agent': 'Mozilla/5.0'})
            if raw:
                obj = f'covers/{platform}_{token}.jpg'
                if upload_object(env, obj, raw, 'image/jpeg', cache=604800):
                    cover_url = f"{env['SUPABASE_URL']}/storage/v1/object/public/{BUCKET}/{obj}"
        out.append({
            'id': f'live-{platform}-{token}',
            'platform': platform,
            'member': member,
            'members': [],
            'date': dt.strftime('%Y-%m-%d'),
            'desc': clean_text(post.get('text')),
            'source': str(post.get('artistName') or '') + ' · ' + str(post.get('platformName') or ''),
            'url': link,
            'cover': cover_url,
            'tags': [],
            'detected_at': dt.isoformat(),
            'kind': 'post',
        })
    return out


def read_candidates(env, upload, known_covers=None, live_ids=None):
    known_covers = known_covers or {}
    live_ids = live_ids or {}
    """返回候选动态（按平台顺序）。cover 上传成功时返回公开 URL。

    读库失败必须抛出并让本轮失败退出，保留现有 feed，由 LaunchAgent 下一轮重试；
    不允许吞掉异常当成 0 条候选。
    """
    candidates = []
    if not os.path.exists(DB):
        msg = f'WebMoniter DB not found: {DB}'
        print('[sync_live_feed] ' + msg, file=sys.stderr)
        raise RuntimeError(msg)

    def query_rows(con, sql, label):
        last_exc = None
        for attempt in range(2):
            try:
                return con.execute(sql).fetchall()
            except sqlite3.Error as exc:
                last_exc = exc
                print(
                    f'[sync_live_feed] 读库失败 label={label} attempt={attempt + 1}: {exc}',
                    file=sys.stderr,
                )
                if attempt == 0:
                    time.sleep(0.5)
        raise RuntimeError(f'WebMoniter 读库失败 {label}: {last_exc}')

    con = sqlite3.connect(f'file:{DB}?mode=ro', uri=True, timeout=10)
    con.row_factory = sqlite3.Row
    con.execute('PRAGMA busy_timeout=10000')
    # 微博
    rows = query_rows(con, 'select UID, 用户名, mid, 文本, 图片, published_at from weibo order by published_at desc', 'weibo')
    for row in rows:
        uid = str(row['UID'])
        mid = str(row['mid'])
        member = MEMBER_WEIBO.get(uid, '')
        if not member:
            continue
        imgs = []
        try:
            imgs = json.loads(row['图片'] or '[]')
        except Exception:
            pass
        cover_url = str(known_covers.get(f'live-weibo-{mid}') or '')
        if not cover_url and imgs:
            img_path = str(imgs[0] or '')
            rel = img_path.replace('/weibo_img/', '', 1).lstrip('/')
            local_img = os.path.join(WM_DIR, 'data', 'weibo', urllib.parse.unquote(rel))
            if os.path.exists(local_img):
                if upload:
                    obj = f"covers/weibo_{mid}.jpg"
                    ctype = 'image/png' if local_img.lower().endswith('.png') else 'image/jpeg'
                    if upload_object(env, obj, compress_image(local_img), ctype, cache=604800):
                        cover_url = f"{env['SUPABASE_URL']}/storage/v1/object/public/{BUCKET}/{obj}"
                else:
                    cover_url = ''
        # 本地 WebMoniter 没存图的微博（含纯文字/视频/转发帖），现抓一次封面兜底
        if not cover_url and upload:
            raw_cover = fetch_weibo_cover_bytes(mid, uid)
            if raw_cover:
                ctype, ext = detect_image_type(raw_cover)
                obj = f"covers/weibo_{mid}{ext}"
                if upload_object(env, obj, raw_cover, ctype, cache=604800):
                    cover_url = f"{env['SUPABASE_URL']}/storage/v1/object/public/{BUCKET}/{obj}"
        ts = float(row['published_at'] or 0)
        dt = datetime.datetime.fromtimestamp(ts, TZ)
        desc = clean_text(row['文本'])
        candidates.append({
            'id': f'live-weibo-{mid}',
            'platform': 'weibo',
            'member': member,
            'members': [],
            'date': dt.strftime('%Y-%m-%d'),
            'desc': desc,
            'source': WEIBO_NAMES.get(uid, row['用户名'] or ''),
            'url': f'https://weibo.com/{uid}/{mid}',
            'cover': cover_url,
            'tags': [],
            'detected_at': dt.isoformat(),
            'kind': 'post',
        })
    # 小红书
    rows = query_rows(con, 'select profile_id, user_name, latest_note_title, note_id from xhs', 'xhs')
    xhs_now = datetime.datetime.now(TZ)
    for row in rows:
        pid = str(row['profile_id'])
        nid = str(row['note_id'] or '')
        if not nid:
            continue
        member = MEMBER_XHS.get(pid, '')
        if not member:
            continue
        cover_url = str(known_covers.get(f'live-xhs-{nid}') or '')
        if not cover_url and upload:
            img_url = fetch_xhs_cover(nid)
            img = download_url(img_url, {'Referer': 'https://www.xiaohongshu.com/'}) if img_url else b''
            if img:
                ctype, ext = detect_image_type(img)
                obj = f'covers/xhs_{nid}{ext}'
                if upload_object(env, obj, img, ctype, cache=604800):
                    cover_url = f"{env['SUPABASE_URL']}/storage/v1/object/public/{BUCKET}/{obj}"
        candidates.append({
            'id': f'live-xhs-{nid}',
            'platform': 'xiaohongshu',
            'member': member,
            'members': [],
            'date': xhs_now.strftime('%Y-%m-%d'),
            'desc': clean_text(row['latest_note_title']),
            'source': XHS_NAMES.get(pid, row['user_name'] or ''),
            'url': f'https://www.xiaohongshu.com/explore/{nid}',
            'cover': cover_url,
            'tags': [],
            'detected_at': xhs_now.isoformat(),
            'kind': 'post',
        })
    # 抖音开播：保留为实时动态条的开播提醒（kind=live），不进入封面墙 confirmed/archive。
    rows = query_rows(con, 'select douyin_id, name, is_live from douyin', 'douyin')
    live_now = datetime.datetime.now(TZ)
    for row in rows:
        did = str(row['douyin_id'])
        if str(row['is_live']) != '1':
            continue
        member = MEMBER_DOUYIN.get(did, '')
        # 同一次开播沿用已有 pending 的 ID，避免每轮同步冒出新条；下播后旧条被清理，下次开播生成新 ID。
        lid = str(live_ids.get(did) or f"live-douyin-{did}-{live_now.strftime('%Y%m%d%H%M')}")
        candidates.append({
            'id': lid,
            'platform': 'douyin',
            'member': member,
            'members': [],
            'date': live_now.strftime('%Y-%m-%d'),
            'desc': f"{row['name'] or ''} 正在抖音开播",
            'source': row['name'] or '',
            'url': f'https://live.douyin.com/{urllib.parse.quote(did)}',
            'cover': '',
            'tags': [],
            'detected_at': live_now.isoformat(),
            'kind': 'live',
        })
    con.close()
    candidates.extend(read_social_rss_candidates(env, upload, known_covers))
    return candidates


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--dry-run', action='store_true')
    ap.add_argument('--no-upload', action='store_true')
    args = ap.parse_args()
    env = load_env(ENV_FILE)
    if 'SUPABASE_URL' not in env or 'SUPABASE_SERVICE_ROLE_KEY' not in env:
        print('missing Supabase env in', ENV_FILE, file=sys.stderr)
        return 2
    if not args.dry_run and not args.no_upload:
        ensure_bucket(env)
    feed = fetch_remote_feed(env) if not args.dry_run else (json.load(open(LOCAL_FEED, encoding='utf-8')) if os.path.exists(LOCAL_FEED) else {'version': 1, 'pending': [], 'confirmed': [], 'dismissed': []})
    feed.setdefault('version', 1)
    feed.setdefault('pending', [])
    feed.setdefault('confirmed', [])
    feed.setdefault('dismissed', [])
    feed.setdefault('archive', [])
    # pending 里的直播开播提醒保留；confirmed/archive 绝不能出现直播提醒（历史脏数据清理）
    feed['pending'] = [x for x in feed['pending'] if isinstance(x, dict)]
    feed['confirmed'] = [x for x in feed['confirmed'] if not is_live_notice(x)]
    feed['archive'] = [x for x in feed['archive'] if not is_live_notice(x)]
    # 修复 URL 字段，保持与现有封面墙一致
    old_pending = {str(x.get('id')): x for x in (feed.get('pending') or [])}
    keys = load_archive_keys()
    live_ids = {}
    for x in feed.get('pending') or []:
        if isinstance(x, dict) and is_live_notice(x):
            did = ''
            m = re.search(r'live\.douyin\.com/([^/?#]+)', str(x.get('url') or ''))
            if m:
                did = urllib.parse.unquote(m.group(1))
            if not did:
                m = re.search(r'^live-douyin-(.+?)-\d{12}$', str(x.get('id') or ''))
                if m:
                    did = m.group(1)
            if did:
                live_ids[did] = str(x.get('id'))
    known_covers = {}
    for key in ('pending', 'confirmed'):
        for x in feed.get(key) or []:
            if isinstance(x, dict) and x.get('id') and x.get('cover'):
                known_covers[str(x['id'])] = x['cover']
    for x in feed.get('archive') or []:
        if isinstance(x, dict) and x.get('from_live_id') and x.get('cover'):
            known_covers[str(x['from_live_id'])] = x['cover']
    try:
        candidates = read_candidates(env, upload=(not args.dry_run and not args.no_upload), known_covers=known_covers, live_ids=live_ids)
    except Exception as exc:
        print(f'[sync_live_feed] 读库失败，本轮保留远端 feed 不更新，下一轮重试: {exc}', file=sys.stderr)
        return 1
    blocked = set(str(x) for x in feed.get('dismissed', []))
    confirmed_ids = set(str(x.get('id')) for x in feed.get('confirmed', []))
    pending_by_id = {}
    # 已进入待确认队列的动态先保留：监控源临时不可用（如 Cookie 过期返回空行）时
    # 不把已有 pending 冲掉；待管理员确认或忽略后再移出。
    for cid, old in old_pending.items():
        # 直播提醒每轮按当前 is_live 重新生成；下播即从 pending 移除。
        if cid in blocked or cid in confirmed_ids or is_live_notice(old):
            continue
        token = old['url'].rsplit('/', 1)[-1] if old.get('platform') in ('xiaohongshu', 'weibo') else ''
        # 小红书最新笔记即使已在封面墙归档，也保留在实时动态条展示最新文案；
        # 其他平台仍按归档去重，避免旧帖反复冒泡。
        if old.get('platform') != 'xiaohongshu' and archive_has_item(keys, old.get('url'), cid, (token,) if token else ()):
            continue
        pending_by_id[cid] = old
    added = 0
    for c in candidates:
        cid = c['id']
        if cid in blocked or cid in confirmed_ids:
            continue
        token = c['url'].rsplit('/', 1)[-1] if c['platform'] in ('xiaohongshu', 'weibo') else ''
        if c['platform'] != 'xiaohongshu' and archive_has_item(keys, c['url'], cid, (token,) if token else ()):
            continue
        old = pending_by_id.get(cid) or old_pending.get(cid)
        if old:
            # 保留第一次发现时间与已有封面
            if not c.get('cover') and old.get('cover'):
                c['cover'] = old['cover']
            c['first_seen_at'] = old.get('first_seen_at') or old.get('detected_at') or c.get('detected_at')
        else:
            c['first_seen_at'] = c.get('detected_at')
            added += 1
        pending_by_id[cid] = c
    pending = list(pending_by_id.values())
    # 最近优先；同一轮发现的小红书按笔记 ID 倒序，保证动态条先显示最新一条；最多保留 30 条待确认
    def pending_sort_key(x):
        token = x.get('url', '').rsplit('/', 1)[-1] if x.get('platform') == 'xiaohongshu' else ''
        return (1 if is_live_notice(x) else 0, x.get('first_seen_at') or '', token)
    pending.sort(key=pending_sort_key, reverse=True)
    feed['pending'] = pending[:30]
    now = datetime.datetime.now(TZ).isoformat(timespec='seconds')
    feed['updated_at'] = now
    if args.dry_run:
        print(json.dumps({'candidates': len(candidates), 'pending': len(feed['pending']), 'added': added, 'updated_at': now}, ensure_ascii=False, indent=2))
        for x in feed['pending'][:10]:
            print(' -', x['platform'], x['date'], x['source'], x['desc'][:40], 'cover' if x.get('cover') else 'no-cover')
        return 0
    body = json.dumps(feed, ensure_ascii=False, indent=2).encode('utf-8')
    if not args.no_upload:
        if not upload_object(env, 'feed.json', body, 'application/json', cache=60):
            return 1
    # 同步写仓库离线兜底（浏览器拿不到远程时使用）
    os.makedirs(os.path.dirname(LOCAL_FEED), exist_ok=True)
    open(LOCAL_FEED, 'w', encoding='utf-8').write(body.decode('utf-8') + '\n')
    print(json.dumps({'ok': True, 'candidates': len(candidates), 'pending': len(feed['pending']), 'confirmed': len(feed['confirmed']), 'added': added, 'updated_at': now}, ensure_ascii=False))
    return 0


if __name__ == '__main__':
    sys.exit(main())
