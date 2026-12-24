#!/usr/bin/env python3
"""把分享链接（小红书 / 抖音）解析为物料封面墙条目并入库。

用法：
  python3 scripts/fetch_media_links.py <公开链接> [<公开链接> ...]

行为：
  - 每次只处理命令行传入的公开链接，不批量抓取、不需要登录；
  - 只收三人本人与 ONER 官方账号，其它账号明确报错且不写入；
  - 读取公开页预览图，把封面下载到 assets/covers/（优先转 webp）；
  - 按 id 去重后写入 data/media-archive.json；失败不写入并打印原因。
"""
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.request

UA_MOBILE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
OUT_DIR = os.path.join(ROOT, 'assets', 'covers')
ARCHIVE = os.path.join(ROOT, 'data', 'media-archive.json')
MAX_COVER_BYTES = 15 * 1024 * 1024

# 与 js/official-accounts.js 的白名单保持一致：三人本人 + ONER 官方
WHITELIST = {
    '灵超didi': 'ling', 'lingchaodidi': 'ling', 'didi_oner': 'ling', 'lingchao': 'ling',
    '岳岳pinkray': 'yue', 'pinkray': 'yue', 'pinkray_oner': 'yue', 'yueyue': 'yue',
    '木子洋kwin': 'yang', 'kwin': 'yang', 'kwin_oner': 'yang', 'muziyang': 'yang',
    'oner': 'oner', 'oner0830': 'oner', 'oner0830official': 'oner', 'oner_official': 'oner',
}
def norm(s):
    return re.sub(r'[\s_\-·.\(\)（）]+', '', str(s or '').lstrip('@')).lower()


def member_for(nick):
    return WHITELIST.get(norm(nick), '')


def request(url, referer='https://www.xiaohongshu.com/', timeout=25):
    req = urllib.request.Request(url, headers={
        'User-Agent': UA_MOBILE,
        'Referer': referer,
        'Accept': 'text/html,application/xhtml+xml,image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
    })
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.geturl(), r.read(), r.headers


def strip_tags(text):
    return re.sub(r'#([^#\[\]]+)\[话题\]#', r'#\1', text or '').strip()


def parse_xhs(url):
    eff, body, _ = request(url)
    html = body.decode('utf-8', 'ignore')
    m = re.search(r'window\.__INITIAL_STATE__\s*=\s*(\{.*?\})</script>', html, re.S)
    if not m:
        raise RuntimeError('公开页里没找到笔记数据（可能需要登录或链接失效）')
    data = json.loads(m.group(1).replace('undefined', 'null'))
    note_node = (data.get('noteData') or {}).get('data') or {}
    note = note_node.get('noteData') or {}
    if not note:
        raise RuntimeError('公开页里没有可读的笔记内容')
    id_m = re.search(r'/(?:item|explore)/([0-9a-f]{24})', eff) or re.search(r'/(?:item|explore)/([0-9a-f]{24})', url)
    if not id_m:
        raise RuntimeError('链接里找不到小红书笔记 id')
    imgs = note.get('imageList') or []
    cover = ''
    if imgs:
        cover = imgs[0].get('urlDefault') or imgs[0].get('url') or ''
        if not cover:
            infos = imgs[0].get('infoList') or []
            cover = next((x.get('url') for x in infos if isinstance(x, dict) and x.get('url')), '')
    if not cover:
        raise RuntimeError('公开页没有预览图')
    return {
        'id': id_m.group(1),
        'platform': 'xiaohongshu',
        'nick': ((note.get('user') or {}).get('nickname') or '').strip(),
        'desc': strip_tags(note.get('title') or '') or strip_tags(note.get('desc') or ''),
        'ts': int(note.get('time') or 0),
        'cover_url': cover,
    }


def parse_douyin(url):
    eff, body, _ = request(url, referer='https://www.douyin.com/')
    id_m = re.search(r'/video/(\d+)', eff) or re.search(r'/video/(\d+)', url)
    if not id_m:
        note_m = re.search(r'/note/(\d+)', eff) or re.search(r'/note/(\d+)', url)
        id_m = note_m
    if not id_m:
        raise RuntimeError('链接里找不到抖音作品 id')
    html = body.decode('utf-8', 'ignore')
    m = re.search(r'_ROUTER_DATA\s*=\s*(\{.*?\})</script>', html, re.S)
    desc, cover, nick, ts = '', '', '', 0
    if m:
        try:
            d = json.loads(m.group(1))
            loader = d.get('loaderData', {})
            for v in loader.values():
                if not isinstance(v, dict):
                    continue
                video_info = v.get('videoInfoRes')
                if not isinstance(video_info, dict):
                    continue
                item_list = video_info.get('item_list') or []
                if not item_list:
                    continue
                item = item_list[0]
                desc = strip_tags(item.get('desc') or '')
                nick = ((item.get('author') or {}).get('nickname') or '').strip()
                ts = int(item.get('create_time') or 0) * 1000
                images = item.get('images') or []
                if images and isinstance(images[0], dict):
                    cover = (images[0].get('url_list') or [''])[0]
                if not cover:
                    cover = ((item.get('video') or {}).get('cover') or {}).get('url_list', [''])[0]
                break
        except Exception:
            pass
    if not desc:
        m2 = re.search(r'<title>([^<]+)</title>', html)
        desc = m2.group(1).strip() if m2 else ''
    if not cover:
        m3 = re.search(r'<meta[^>]+property=["\']og:image["\'][^>]+content=["\']([^"\']+)', html, re.I)
        if not m3:
            m3 = re.search(r'<meta[^>]+content=["\']([^"\']+)["\'][^>]+property=["\']og:image["\']', html, re.I)
        cover = m3.group(1) if m3 else ''
    if not nick:
        m4 = re.search(r'<meta[^>]+name=["\']author["\'][^>]+content=["\']([^"\']+)', html, re.I)
        nick = m4.group(1).strip() if m4 else ''
    if not cover:
        raise RuntimeError('公开页没有预览图')
    return {
        'id': id_m.group(1),
        'platform': 'douyin',
        'nick': nick,
        'desc': desc,
        'ts': ts,
        'cover_url': cover,
    }


def download_cover(url, platform, member, item_id):
    os.makedirs(OUT_DIR, exist_ok=True)
    referer = 'https://www.douyin.com/' if platform == 'douyin' else 'https://www.xiaohongshu.com/'
    _, data, headers = request(url, referer=referer, timeout=35)
    if len(data) > MAX_COVER_BYTES:
        raise RuntimeError('预览图超过 15MB，已停止下载')
    ctype = (headers.get('Content-Type') or '').lower()
    if data[:2] != b'\xff\xd8' and not data.startswith(b'\x89PNG') and b'WEBP' not in data[:16] and 'image' not in ctype:
        raise RuntimeError('预览地址返回的不是图片')
    stem = f"{'dy' if platform == 'douyin' else 'xhs'}_{member}_{item_id}"
    ext = '.jpg' if data.startswith(b'\xff\xd8') else ('.png' if data.startswith(b'\x89PNG') else '.img')
    raw_path = os.path.join(OUT_DIR, stem + ext)
    with open(raw_path, 'wb') as f:
        f.write(data)
    if ext == '.img' and b'WEBP' in data[:16]:
        raw_path = os.path.join(OUT_DIR, stem + '.webp')
        os.replace(os.path.join(OUT_DIR, stem + '.img'), raw_path)
        return raw_path
    cwebp = shutil.which('cwebp')
    if cwebp and ext in ('.jpg', '.png'):
        webp_path = os.path.join(OUT_DIR, stem + '.webp')
        try:
            subprocess.run([cwebp, '-quiet', '-q', '82', raw_path, '-o', webp_path], check=True, timeout=30)
            if os.path.getsize(webp_path) > 0:
                os.remove(raw_path)
                return webp_path
        except Exception:
            if os.path.exists(webp_path):
                os.remove(webp_path)
    return raw_path


def main():
    urls = [u for u in sys.argv[1:] if u.strip()]
    if not urls:
        print('用法：python3 scripts/fetch_media_links.py <公开链接> [<公开链接> ...]', file=sys.stderr)
        return 2
    try:
        with open(ARCHIVE, encoding='utf-8') as f:
            archive = json.load(f)
        if isinstance(archive, dict) and isinstance(archive.get('items'), list):
            items = archive['items']
        elif isinstance(archive, list):
            items = archive
        else:
            raise RuntimeError('data/media-archive.json 格式不是列表')
    except Exception as e:
        print(f'❌ 读取物料索引失败：{e}', file=sys.stderr)
        return 1

    by_id = {str(x.get('id')): x for x in items if isinstance(x, dict) and x.get('id') is not None}
    changed = False
    failures = 0
    for url in urls:
        label = url[:80]
        try:
            if 'douyin.com' in url or 'iesdouyin.com' in url:
                rec = parse_douyin(url)
            elif 'xiaohongshu.com' in url or 'xhslink.com' in url:
                rec = parse_xhs(url)
            elif 'bilibili.com' in url or 'b23.tv' in url or 'bili2233.cn' in url:
                raise RuntimeError('B站只进 ONER 小日常，不进封面墙（请走小日常入库，勿写入 data/media-archive.json）')
            else:
                raise RuntimeError('只支持抖音 / 小红书公开链接')
            member = member_for(rec['nick'])
            if not member:
                raise RuntimeError(f"不是三人本人或 ONER 官方账号，未入库（识别到：{rec['nick'] or '未读到账号'}）")
            if not rec.get('cover_url'):
                raise RuntimeError('没有读到公开页预览图')
            cover_path = download_cover(rec['cover_url'], rec['platform'], member, rec['id'])
            cover_rel = os.path.relpath(cover_path, ROOT).replace(os.sep, '/')
            date = time.strftime('%Y-%m-%d', time.localtime((rec.get('ts') or time.time() * 1000) / 1000))
            existing = by_id.get(str(rec['id']))
            new_item = {
                'id': str(rec['id']),
                'platform': rec['platform'],
                'member': member,
                'members': [member],
                'date': date,
                'desc': (rec.get('desc') or '（公开页没有文案）')[:1000],
                'source': rec['nick'],
                'url': url,
                'cover': cover_rel,
                'tags': (existing or {}).get('tags') or [],
            }
            if existing:
                existing.update(new_item)
                action = '更新'
            else:
                items.append(new_item)
                by_id[new_item['id']] = new_item
                action = '新增'
            changed = True
            print(f'✅ {action} {rec["platform"]} / {member} / {date} / {rec["nick"]} / {cover_rel}')
        except Exception as e:
            failures += 1
            print(f'❌ {label} 解析失败：{e}', file=sys.stderr)

    if changed:
        tmp = ARCHIVE + '.tmp'
        with open(tmp, 'w', encoding='utf-8') as f:
            json.dump(items, f, ensure_ascii=False, indent=1)
        os.replace(tmp, ARCHIVE)
        print(f'已写入 {os.path.relpath(ARCHIVE, ROOT)}（共 {len(items)} 条）')
    return 1 if failures else 0


if __name__ == '__main__':
    sys.exit(main())
