#!/usr/bin/env python3
"""一次性修复封面墙「实时动态条」历史空封面记录，并建立云端档案 overlay。

规则（用户 2026-12-31 裁决）：
1. 确认入库终点是封面墙档案 feed.archive，按原帖 ID / URL 去重；静态 media-archive.json 已有的原帖不重复建档。
2. confirmed 里空封面记录：先按原帖 ID/URL 从静态档案回填封面；再尝试微博/小红书现抓补齐；补不到的退回 pending，不静默删。
3. 抖音开播提醒（live.douyin.com / kind=live）保留在实时动态条 pending，只做开播提醒，不进封面墙 confirmed/archive。
4. 缺文案/日期/链接/封面的 confirmed 也退回 pending，等管理员补封面后再确认。

用法：
  python3 scripts/repair_live_feed_archive.py            # dry-run，只打报告不改远端
  python3 scripts/repair_live_feed_archive.py --apply    # 写回 Supabase feed.json 与 data/live-feed.json
"""
import argparse, datetime, json, os, re, sys, time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import sync_live_feed as slf

ARCHIVE = os.path.join(ROOT, 'data', 'media-archive.json')
FEED = os.path.join(ROOT, 'data', 'live-feed.json')
TZ = datetime.timezone(datetime.timedelta(hours=8))
REQUIRED = [('id', '帖子 ID'), ('platform', '平台'), ('date', '日期'), ('desc', '文案'), ('url', '原帖链接'), ('cover', '封面')]


def canonical_id(value):
    s = str(value or '').strip()
    return re.sub(r'^live-(?:xiaohongshu|xhs|weibo|douyin|tiktok|instagram)-', '', s, flags=re.I)


def canonical_url(value):
    s = str(value or '').strip()
    if not s:
        return ''
    s = re.sub(r'[?#].*$', '', s).rstrip('/').lower()
    m = re.search(r'xiaohongshu\.com/(?:explore|discovery/item)/([a-z0-9]+)', s)
    if m:
        return 'xhs:' + m.group(1)
    m = re.search(r'weibo\.(?:com|cn)/(?:\d+|u/\d+)/([a-z0-9]+)', s)
    if m:
        return 'weibo:' + m.group(1)
    m = re.search(r'douyin\.com/video/(\d+)', s)
    if m:
        return 'douyin:' + m.group(1)
    m = re.search(r'(?:tiktok\.com/.*/video/|instagram\.com/(?:p|reel)/)([^/?#]+)', s)
    if m:
        return 'social:' + m.group(1)
    return s


def item_keys(item):
    keys = []
    cid = canonical_id(item.get('id'))
    if cid:
        keys.append('id:' + cid.lower())
    uk = canonical_url(item.get('url'))
    if uk:
        keys.append('url:' + uk)
    return keys


def is_live_notice(item):
    if not isinstance(item, dict):
        return False
    return str(item.get('kind') or '').strip().lower() == 'live' or 'live.douyin.com' in str(item.get('url') or '').lower()


def cover_url_from_static(cover):
    c = str(cover or '').strip()
    if not c:
        return ''
    if re.match(r'^https?://', c, re.I):
        return c
    if c.startswith('//'):
        return 'https:' + c
    if c.startswith('assets/') or c.startswith('/'):
        return 'https://onerland.com/' + c.lstrip('/')
    return 'https://img.onerland.com/covers/' + c


def load_static_index():
    raw = json.load(open(ARCHIVE, encoding='utf-8'))
    items = raw.get('items') if isinstance(raw, dict) else raw
    by_key = {}
    for it in items or []:
        if not isinstance(it, dict):
            continue
        for k in item_keys(it):
            by_key.setdefault(k, it)
    return by_key, len(items or [])


def lookup_static(index, item):
    for k in item_keys(item):
        if k in index:
            return index[k]
    return None


def missing_labels(item):
    return [label for key, label in REQUIRED if not str(item.get(key) if item.get(key) is not None else '').strip()]


def platform_uid_from_url(url):
    m = re.search(r'weibo\.(?:com|cn)/(\d+)/(\d+)', str(url or ''))
    if m:
        return m.group(1), m.group(2)
    return '', ''


def try_fetch_cover(item, env, apply):
    """返回新封面 URL（apply=False 时返回 'DRY_FOUND' 仅表示抓到了图）。"""
    platform = str(item.get('platform') or '').lower()
    cid = canonical_id(item.get('id'))
    url = str(item.get('url') or '')
    if platform == 'weibo':
        uid, mid = platform_uid_from_url(url)
        mid = mid or cid
        raw = slf.fetch_weibo_cover_bytes(mid, uid)
        if not raw:
            return '', 'weibo_no_image_or_fetch_failed'
        if not apply:
            return 'DRY_FOUND', 'weibo_fetch_ok'
        ctype, ext = slf.detect_image_type(raw)
        obj = f'covers/weibo_{mid}{ext}'
        if not slf.upload_object(env, obj, raw, ctype, cache=604800):
            return '', 'weibo_upload_failed'
        return f"{env['SUPABASE_URL']}/storage/v1/object/public/{slf.BUCKET}/{obj}", 'weibo_fetched'
    if platform in ('xiaohongshu', 'xhs'):
        nid = cid
        img_url = slf.fetch_xhs_cover(nid)
        if not img_url:
            return '', 'xhs_cookie_expired_or_no_cover'
        raw = slf.download_url(img_url, {'Referer': 'https://www.xiaohongshu.com/'})
        if not raw:
            return '', 'xhs_image_download_failed'
        if not apply:
            return 'DRY_FOUND', 'xhs_fetch_ok'
        ctype, ext = slf.detect_image_type(raw)
        obj = f'covers/xhs_{nid}{ext}'
        if not slf.upload_object(env, obj, raw, ctype, cache=604800):
            return '', 'xhs_upload_failed'
        return f"{env['SUPABASE_URL']}/storage/v1/object/public/{slf.BUCKET}/{obj}", 'xhs_fetched'
    return '', 'no_fetcher_for_platform'


def archive_record(item):
    cid = canonical_id(item.get('id'))
    member = str(item.get('member') or '').strip()
    members = item.get('members') if isinstance(item.get('members'), list) else []
    members = [str(x).strip() for x in members if str(x).strip()]
    return {
        'id': cid,
        'platform': str(item.get('platform') or '').strip().lower(),
        'member': member,
        'members': members or ([member] if member else []),
        'date': str(item.get('date') or '')[:10],
        'desc': str(item.get('desc') or '').strip(),
        'source': str(item.get('source') or '').strip(),
        'url': str(item.get('url') or '').strip(),
        'cover': str(item.get('cover') or '').strip(),
        'tags': [str(x).strip() for x in (item.get('tags') or []) if str(x).strip()],
        'from_live_id': str(item.get('id') or '').strip(),
        'archived_at': datetime.datetime.now(TZ).isoformat(timespec='seconds'),
    }


def merge_archive(archive, item, static_index):
    """按原帖 ID / URL 去重；静态档案已存在则不再写入云端 archive。"""
    if lookup_static(static_index, item):
        return 'skipped_static_duplicate'
    rec = archive_record(item)
    keys = set(item_keys(rec))
    for x in archive:
        if not isinstance(x, dict):
            continue
        if keys & set(item_keys(x)):
            if not x.get('cover') and rec.get('cover'):
                x['cover'] = rec['cover']
            return 'deduped_existing_archive'
    archive.append(rec)
    return 'archived'


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--apply', action='store_true', help='真正写回远端 feed 与本地 data/live-feed.json（默认 dry-run）')
    args = ap.parse_args()
    env = slf.load_env(slf.ENV_FILE)
    if 'SUPABASE_URL' not in env or 'SUPABASE_SERVICE_ROLE_KEY' not in env:
        print('missing Supabase env', file=sys.stderr)
        return 2
    feed = slf.fetch_remote_feed(env)
    if not isinstance(feed, dict):
        print('remote feed invalid', file=sys.stderr)
        return 2
    static_index, static_count = load_static_index()
    feed.setdefault('version', 1)
    feed.setdefault('pending', [])
    feed.setdefault('confirmed', [])
    feed.setdefault('dismissed', [])
    feed.setdefault('archive', [])

    report = {
        'dry_run': not args.apply,
        'before': {
            'pending': len(feed.get('pending') or []),
            'confirmed': len(feed.get('confirmed') or []),
            'archive': len(feed.get('archive') or []),
        },
        'static_archive_count': static_count,
        'removed_live_notices': [],
        'recovered_from_static': [],
        'fetched_covers': [],
        'returned_to_pending': [],
        'archived': [],
        'archive_skipped_static_duplicate': [],
        'pending_kept': [],
    }

    # archive 先清理 live / 去重
    archive = []
    seen_archive = set()
    for x in feed.get('archive') or []:
        if not isinstance(x, dict):
            continue
        if is_live_notice(x):
            report['removed_live_notices'].append(x.get('id'))
            continue
        ks = set(item_keys(x))
        if ks and not (ks & seen_archive):
            archive.append(x)
            seen_archive |= ks

    # pending 保留（直播开播提醒留在实时动态条；普通动态去重）
    pending = []
    seen_pending = set()
    seen_live_pending = set()
    for x in feed.get('pending') or []:
        if not isinstance(x, dict) or not x.get('id'):
            continue
        if is_live_notice(x):
            lid = str(x.get('id'))
            if lid in seen_live_pending:
                continue
            pending.append(x)
            seen_live_pending.add(lid)
            continue
        ks = set(item_keys(x))
        if ks and (ks & seen_pending):
            continue
        pending.append(x)
        seen_pending |= ks
    # 先处理 confirmed
    confirmed = []
    for item in feed.get('confirmed') or []:
        if not isinstance(item, dict) or not item.get('id'):
            continue
        if is_live_notice(item):
            report['removed_live_notices'].append(item.get('id'))
            continue
        item = dict(item)
        if not str(item.get('cover') or '').strip():
            static_hit = lookup_static(static_index, item)
            static_cover = cover_url_from_static(static_hit.get('cover')) if static_hit else ''
            if static_cover:
                item['cover'] = static_cover
                item['cover_recovered_from'] = 'static_archive'
                report['recovered_from_static'].append({'id': item.get('id'), 'cover': static_cover, 'static_id': static_hit.get('id')})
            else:
                new_cover, note = try_fetch_cover(item, env, apply=args.apply)
                if new_cover and new_cover != 'DRY_FOUND':
                    item['cover'] = new_cover
                    report['fetched_covers'].append({'id': item.get('id'), 'cover': new_cover, 'source': note})
                elif new_cover == 'DRY_FOUND':
                    report['fetched_covers'].append({'id': item.get('id'), 'cover': 'DRY_FOUND', 'source': note})
        missing = missing_labels(item)
        if missing:
            item.pop('confirmed_at', None)
            item['returned_to_pending_reason'] = '缺少' + '、'.join(missing)
            if not (set(item_keys(item)) & seen_pending):
                pending.append(item)
                seen_pending |= set(item_keys(item))
            report['returned_to_pending'].append({'id': item.get('id'), 'missing': missing, 'platform': item.get('platform'), 'reason': item.get('returned_to_pending_reason')})
            continue
        # 验证通过：进入 confirmed，并写入云端 archive（静态已有则跳过）
        confirmed.append(item)
        if not args.apply and (str(item.get('cover')) == 'DRY_FOUND'):
            report['archive_skipped_static_duplicate'].append({'id': item.get('id'), 'reason': 'dry-run 抓到的封面尚未上传，暂不归档'})
            continue
        action = merge_archive(archive, item, static_index)
        if action == 'archived':
            report['archived'].append({'id': item.get('id'), 'canonical_id': canonical_id(item.get('id')), 'platform': item.get('platform')})
        elif action == 'skipped_static_duplicate':
            report['archive_skipped_static_duplicate'].append({'id': item.get('id'), 'canonical_id': canonical_id(item.get('id')), 'platform': item.get('platform')})

    # 新的 pending 排序（最近优先）
    pending.sort(key=lambda x: (str(x.get('first_seen_at') or x.get('detected_at') or ''), str(x.get('id') or '')), reverse=True)
    report['pending_kept'] = [{'id': x.get('id'), 'platform': x.get('platform'), 'has_cover': bool(x.get('cover'))} for x in pending]

    new_feed = dict(feed)
    new_feed['pending'] = pending
    new_feed['confirmed'] = confirmed
    new_feed['archive'] = archive
    new_feed['updated_at'] = datetime.datetime.now(TZ).isoformat(timespec='seconds')
    report['after'] = {'pending': len(pending), 'confirmed': len(confirmed), 'archive': len(archive)}

    if not args.apply:
        print(json.dumps(report, ensure_ascii=False, indent=2))
        return 0
    backup = f'/tmp/prod-live-feed-backup-{int(time.time())}.json'
    open(backup, 'w', encoding='utf-8').write(json.dumps(feed, ensure_ascii=False, indent=2) + '\n')
    body = json.dumps(new_feed, ensure_ascii=False, indent=2).encode('utf-8')
    if not slf.upload_object(env, 'feed.json', body, 'application/json', cache=60):
        print('upload feed.json failed', file=sys.stderr)
        return 1
    open(FEED, 'w', encoding='utf-8').write(body.decode('utf-8') + '\n')
    report['backup'] = backup
    print(json.dumps(report, ensure_ascii=False, indent=2))
    return 0


if __name__ == '__main__':
    sys.exit(main())
