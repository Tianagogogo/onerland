#!/usr/bin/env python3
# 把分享链接（小红书 / 抖音）解析为物料封面墙条目：抓标题、作者、日期、首图封面。
# 用法：python3 scripts/fetch_media_links.py <url> [<url> ...]
import re, json, sys, os, time, urllib.request

UA_MOBILE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'
OUT_DIR = os.path.join(os.path.dirname(__file__), '..', 'assets', 'covers')


def get(url, timeout=25):
    req = urllib.request.Request(url, headers={'User-Agent': UA_MOBILE, 'Referer': 'https://www.xiaohongshu.com/'})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.geturl(), r.read()


def strip_tags(text):
    return re.sub(r'#([^#\[\]]+)\[话题\]#', r'#\1', text or '').strip()


def xhs(url):
    eff, body = get(url)
    html = body.decode('utf-8', 'ignore')
    m = re.search(r'window\.__INITIAL_STATE__\s*=\s*(\{.*?\})</script>', html, re.S)
    if not m:
        raise RuntimeError('no __INITIAL_STATE__')
    data = json.loads(m.group(1).replace('undefined', 'null'))
    note = data['noteData']['data']['noteData']
    note_id = re.search(r'/(?:item|explore)/([0-9a-f]{24})', eff).group(1)
    imgs = note.get('imageList') or []
    cover_url = imgs[0].get('urlDefault') or imgs[0].get('url') if imgs else ''
    return {
        'id': note_id,
        'platform': 'xiaohongshu',
        'nick': note.get('user', {}).get('nickname', ''),
        'title': strip_tags(note.get('title') or ''),
        'desc': strip_tags(note.get('desc') or ''),
        'ts': int(note.get('time') or 0),
        'cover_url': cover_url,
    }


def douyin(url):
    eff, body = get(url)
    vid = re.search(r'/video/(\d+)', eff).group(1)
    html = body.decode('utf-8', 'ignore')
    m = re.search(r'_ROUTER_DATA\s*=\s*(\{.*?\})</script>', html, re.S)
    desc, cover, nick, ts = '', '', '', 0
    if m:
        try:
            d = json.loads(m.group(1))
            loader = d.get('loaderData', {})
            for k, v in loader.items():
                item = (v or {}).get('videoInfoRes', {}).get('item_list', [None])[0] if isinstance(v, dict) else None
                if item:
                    desc = strip_tags(item.get('desc') or '')
                    nick = (item.get('author') or {}).get('nickname', '')
                    ts = int(item.get('create_time') or 0) * 1000
                    cover = ((item.get('video') or {}).get('cover') or {}).get('url_list', [''])[0]
                    break
        except Exception:
            pass
    if not desc:
        m2 = re.search(r'<title>([^<]+)</title>', html)
        desc = m2.group(1).strip() if m2 else ''
    return {'id': vid, 'platform': 'douyin', 'nick': nick, 'title': '', 'desc': desc, 'ts': ts, 'cover_url': cover}


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    out = []
    for url in sys.argv[1:]:
        rec = douyin(url) if 'douyin' in url else xhs(url)
        rec['date'] = time.strftime('%Y-%m-%d', time.localtime((rec['ts'] or time.time() * 1000) / 1000))
        out.append(rec)
        print(json.dumps(rec, ensure_ascii=False))
    with open(os.path.join(OUT_DIR, 'last_fetch.json'), 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, indent=1)


if __name__ == '__main__':
    main()
