#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
ONERLAND · Instagram 原图 / 轮播 / Reels 归档流水线（仅 Instagram）

能力：
  1) scrape  按帖子短码抓取 Instagram 公开元数据（yt-dlp，带代理/限速）
  2) build   下载原图/轮播每张（不转码不压缩）→ 生成 WebP 展示版；
              Reels 下载最高清源 → H.264 1080 / CRF 27 / AAC 128k / faststart
  3) upload  上传到 R2（img.onerland.com，前缀 ig/），按大小跳过已存在对象
  4) verify  校验本地与 R2 对象数量/体积
  5) auto    扫描封面墙 + 已确认实时动态里的 IG 新帖，缺什么补什么（供定时任务）

约定：
  - 仅处理 Instagram，其他平台不动。
  - 原图保存原始字节；WebP 仅作为页面展示版。
  - Reels 单条转码后 > 15MB 仍照常入库，同时写入 over15 清单标记报告，不自动移除（DhAxoB9APTT 破例入库）。
  - 断点续跑：本地已有的原图/展示版/高清版会复用，R2 已有同大小对象跳过。
"""
from __future__ import annotations

import argparse
import base64
import datetime as dt
import fcntl
import hashlib
import hmac
import json
import os
import random
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor, as_completed

try:
    import requests
except Exception:  # pragma: no cover
    requests = None

try:
    from PIL import Image
except Exception:  # pragma: no cover
    Image = None

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WORK = os.environ.get('IG_ARCHIVE_WORK', os.path.expanduser('~/ONERLAND/media-tools/ig-archive'))
META_DIR = os.path.join(WORK, 'meta')
FILES_DIR = os.path.join(WORK, 'files')
ORIG_DIR = os.path.join(FILES_DIR, 'originals')
DISP_DIR = os.path.join(FILES_DIR, 'display')
REEL_DIR = os.path.join(FILES_DIR, 'reels')
TMP_DIR = os.path.join(WORK, 'tmp')
ARCHIVE_JSON = os.path.join(ROOT, 'data', 'media-archive.json')
LIVE_JSON = os.path.join(ROOT, 'data', 'live-feed.json')
IG_MEDIA_JSON = os.path.join(ROOT, 'data', 'ig-media.json')
MANIFEST_LOCK = os.path.join(WORK, 'manifest.lock')
REPORT_JSON = os.path.join(WORK, 'report.json')
FAIL_JSON = os.path.join(WORK, 'failures.json')
OVER15_JSON = os.path.join(WORK, 'over15.json')
R2_ENV = os.path.expanduser('~/.onerland_r2.env')
R2_PUBLIC_BASE = 'https://img.onerland.com/'
DEFAULT_PROXY = os.environ.get('IG_PROXY', 'http://127.0.0.1:7899')
REEL_MAX_BYTES = 15 * 1024 * 1024
CRF = '27'
WEBP_MAX_WIDTH = 1080
WEBP_QUALITY = '82'

for d in (META_DIR, ORIG_DIR, DISP_DIR, REEL_DIR, TMP_DIR):
    os.makedirs(d, exist_ok=True)

_print_lock = threading.Lock()


def log(msg):
    with _print_lock:
        print(f"{dt.datetime.now().strftime('%H:%M:%S')} {msg}", flush=True)


def load_json(path, default=None):
    try:
        with open(path, encoding='utf-8') as f:
            return json.load(f)
    except Exception:
        return default


def save_json_atomic(path, obj, indent=None):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = path + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as f:
        json.dump(obj, f, ensure_ascii=False, indent=indent)
    os.replace(tmp, path)


def with_lock(fn):
    os.makedirs(os.path.dirname(MANIFEST_LOCK), exist_ok=True)
    with open(MANIFEST_LOCK, 'w') as lf:
        fcntl.flock(lf, fcntl.LOCK_EX)
        try:
            return fn()
        finally:
            fcntl.flock(lf, fcntl.LOCK_UN)


def get_ig_items():
    data = load_json(ARCHIVE_JSON, [])
    items = data if isinstance(data, list) else (data.get('items') or [])
    out, seen = [], set()
    for it in items:
        if not isinstance(it, dict) or str(it.get('platform') or '').lower() != 'instagram':
            continue
        m = re.search(r'instagram\.com/(?:p|reel|reels|tv)/([^/?#]+)', str(it.get('url') or ''))
        pid = m.group(1) if m else str(it.get('id') or '')
        if not pid or pid in seen:
            continue
        seen.add(pid)
        out.append({'id': pid, 'member': it.get('member'), 'url': it.get('url') or f'https://www.instagram.com/p/{pid}/'})
    return out


def get_live_confirmed_ig(feed=None):
    # 本地 data/live-feed.json + Supabase 线上 media-live/feed.json 都看，confirmLiveMedia 后自动接上
    feeds = [feed] if isinstance(feed, dict) else []
    feeds.append(load_json(LIVE_JSON, {}) or {})
    out, seen = [], set()
    for fd in feeds:
        for it in ((fd or {}).get('confirmed') or []):
            if not isinstance(it, dict) or str(it.get('platform') or '').lower() != 'instagram':
                continue
            m = re.search(r'instagram\.com/(?:p|reel|reels|tv)/([^/?#]+)', str(it.get('url') or ''))
            if not m:
                continue
            pid = m.group(1)
            if pid in seen:
                continue
            seen.add(pid)
            out.append({'id': pid, 'member': it.get('member'), 'url': it.get('url')})
    return out


def fetch_remote_live_feed():
    url = 'https://xtgkepaqikpzvmpkoxsa.supabase.co/storage/v1/object/public/media-live/feed.json'
    try:
        req = urllib.request.Request(url + f'?t={int(time.time())}', headers={'User-Agent': 'ONERLAND-IG-Archive/1.0'})
        with urllib.request.urlopen(req, timeout=20) as resp:
            return json.loads(resp.read().decode('utf-8'))
    except Exception as e:
        log(f'remote live feed skip: {e}')
        return None


# ----------------------------- 元数据抓取 -----------------------------
def scrape_one(pid, proxy=DEFAULT_PROXY, retries=3):
    path = os.path.join(META_DIR, f'{pid}.json')
    existing = load_json(path)
    if isinstance(existing, dict) and existing.get('id') == pid:
        return existing
    url = f'https://www.instagram.com/p/{pid}/'
    last_err = ''
    for attempt in range(1, retries + 1):
        cmd = ['yt-dlp']
        if proxy:
            cmd += ['--proxy', proxy]
        cmd += ['--ignore-no-formats-error', '--dump-single-json', '--no-warnings', url]
        try:
            r = subprocess.run(cmd, capture_output=True, text=True, timeout=120)
        except subprocess.TimeoutExpired:
            last_err = 'timeout'
            time.sleep(12 * attempt)
            continue
        if r.returncode == 0 and r.stdout.strip():
            try:
                obj = json.loads(r.stdout)
                if obj.get('id') == pid:
                    save_json_atomic(path, obj)
                    return obj
            except Exception as e:
                last_err = f'json {e}'
        else:
            last_err = ((r.stderr or '').strip().splitlines() or [''])[-1][:160]
            if '429' in (r.stderr or '') or 'Too Many Requests' in (r.stderr or ''):
                time.sleep(60 * attempt)
            else:
                time.sleep(10 * attempt)
    raise RuntimeError(f'scrape failed: {last_err}')


# ----------------------------- 下载/转换 -----------------------------
def is_ig_url(url):
    return bool(re.search(r'(^|\.)(instagram\.com|cdninstagram\.com|fbcdn\.net)', url or ''))


def http_download(url, dest, proxy=None, headers=None, timeout=90, retries=4):
    if os.path.exists(dest) and os.path.getsize(dest) > 0:
        return dest
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    tmp = dest + '.part'
    hdrs = {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136.0.0.0 Safari/537.36',
        'Referer': 'https://www.instagram.com/',
        'Accept': '*/*',
    }
    if headers:
        hdrs.update(headers)
    last = None
    for attempt in range(1, retries + 1):
        try:
            if os.path.exists(tmp):
                os.unlink(tmp)
            cmd = ['curl', '-sS', '-L', '--fail', '--connect-timeout', '20', '--max-time', str(timeout), '-o', tmp]
            for k, v in hdrs.items():
                cmd += ['-H', f'{k}: {v}']
            if proxy and is_ig_url(url):
                cmd += ['-x', proxy]
            cmd.append(url)
            r = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout + 30)
            if r.returncode != 0:
                raise RuntimeError(f'curl rc={r.returncode} {(r.stderr or "").strip()[:200]}')
            if not os.path.exists(tmp) or os.path.getsize(tmp) <= 0:
                raise RuntimeError('empty body')
            os.replace(tmp, dest)
            return dest
        except Exception as e:
            last = e
            try:
                if os.path.exists(tmp):
                    os.unlink(tmp)
            except Exception:
                pass
            time.sleep(2 * attempt)
    raise RuntimeError(f'download failed: {last}')

def detect_image_ext(path):
    with open(path, 'rb') as f:
        head = f.read(16)
    if head.startswith(b'\xff\xd8\xff'):
        return 'jpg'
    if head.startswith(b'\x89PNG'):
        return 'png'
    if head[:4] == b'RIFF' and head[8:12] == b'WEBP':
        return 'webp'
    return 'jpg'


def image_dimensions(path):
    if Image is not None:
        with Image.open(path) as im:
            return im.size
    r = subprocess.run(['sips', '-g', 'pixelWidth', '-g', 'pixelHeight', path], capture_output=True, text=True)
    w = h = None
    for line in r.stdout.splitlines():
        if 'pixelWidth' in line:
            w = int(line.split(':')[-1].strip())
        if 'pixelHeight' in line:
            h = int(line.split(':')[-1].strip())
    return w or 0, h or 0


def make_webp(src, dst, max_width=WEBP_MAX_WIDTH):
    if os.path.exists(dst) and os.path.getsize(dst) > 0:
        return dst
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    w, h = image_dimensions(src)
    cmd = ['cwebp', '-quiet', '-q', WEBP_QUALITY, '-m', '4']
    if w and w > max_width:
        cmd += ['-resize', str(max_width), '0']
    cmd += [src, '-o', dst]
    subprocess.run(cmd, check=True, capture_output=True, text=True, timeout=120)
    return dst


def rel_key(path):
    # WORK/files/... -> ig/...
    rel = os.path.relpath(path, FILES_DIR).replace(os.sep, '/')
    return 'ig/' + rel


def pick_largest_thumb(entry):
    thumbs = entry.get('thumbnails') or []
    if not thumbs:
        return None
    # yt-dlp 已按小→大排序，最后一个即最高分辨率
    return thumbs[-1].get('url')


def classify_meta(meta):
    """返回 (kind, entries)：
    kind = 'carousel' | 'image' | 'reel'
    entries: 轮播/单图的媒体条目列表（已带 id/thumbnails/formats）
    """
    if meta.get('_type') == 'playlist':
        return 'carousel', list(meta.get('entries') or [])
    formats = meta.get('formats') or []
    if formats:
        return 'reel', [meta]
    return 'image', [meta]


def choose_reel_formats(meta):
    formats = meta.get('formats') or []
    vids = [f for f in formats if f.get('url') and (f.get('vcodec') not in (None, 'none')) and f.get('width')]
    auds = [f for f in formats if f.get('url') and (f.get('acodec') not in (None, 'none')) and (f.get('vcodec') in (None, 'none'))]
    prog = [f for f in formats if f.get('url') and f.get('vcodec') not in (None, 'none') and f.get('acodec') not in (None, 'none')]
    if not vids and prog:
        best = max(prog, key=lambda f: ((f.get('width') or 0) * (f.get('height') or 0), f.get('tbr') or 0))
        return best, None
    if not vids:
        # 无分辨率信息：选最大 tbr 的带画面格式
        anyv = [f for f in formats if f.get('url') and f.get('vcodec') not in (None, 'none')]
        if not anyv:
            raise RuntimeError('no video format')
        best = max(anyv, key=lambda f: (f.get('tbr') or 0))
        avail_a = [f for f in auds if f is not best]
        abest = max(avail_a, key=lambda f: (f.get('tbr') or 0)) if avail_a else None
        return best, abest
    best_v = max(vids, key=lambda f: ((f.get('width') or 0) * (f.get('height') or 0), f.get('tbr') or 0))
    if auds:
        best_a = max(auds, key=lambda f: (f.get('tbr') or 0, f.get('filesize') or 0))
    elif prog:
        best_a = max(prog, key=lambda f: (f.get('tbr') or 0))
    else:
        best_a = None
    return best_v, best_a


def ffprobe_info(path):
    r = subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height,duration,codec_name,profile', '-of', 'json', path], capture_output=True, text=True, timeout=30)
    try:
        j = json.loads(r.stdout or '{}')
        st = (j.get('streams') or [{}])[0]
        return st.get('width'), st.get('height'), st.get('codec_name'), st.get('profile')
    except Exception:
        return None, None, None, None


def transcode_reel(pid, meta, proxy):
    out = os.path.join(REEL_DIR, f'{pid}.mp4')
    if os.path.exists(out) and os.path.getsize(out) > 0:
        w, h, codec, _ = ffprobe_info(out)
        return out, w, h, codec, False
    vf, af = choose_reel_formats(meta)
    vpath = os.path.join(TMP_DIR, f'{pid}_v.bin')
    # Reels 源视频通常 5–40MB，经代理较慢，放宽超时避免下到一半被截断
    http_download(vf['url'], vpath, proxy=proxy, timeout=300, retries=3)
    apath = None
    if af is not None and af.get('url') != vf.get('url'):
        apath = os.path.join(TMP_DIR, f'{pid}_a.bin')
        http_download(af['url'], apath, proxy=proxy, timeout=180, retries=3)
    cmd = ['ffmpeg', '-y', '-hide_banner', '-loglevel', 'error', '-i', vpath]
    if apath:
        cmd += ['-i', apath, '-map', '0:v:0', '-map', '1:a:0']
    else:
        cmd += ['-map', '0:v:0', '-map', '0:a:0?']
    # 保持最高宽度上限 1080，不放大低分辨率源
    cmd += [
        '-vf', "scale='min(1080,iw)':-2:flags=lanczos",
        '-c:v', 'libx264', '-preset', 'slow', '-crf', CRF,
        '-pix_fmt', 'yuv420p', '-profile:v', 'high', '-level', '4.1',
        '-c:a', 'aac', '-b:a', '128k', '-ar', '44100', '-ac', '2',
        '-movflags', '+faststart', '-shortest', out,
    ]
    try:
        subprocess.run(cmd, check=True, capture_output=True, text=True, timeout=1800)
    except subprocess.CalledProcessError as e:
        tail = (e.stderr or '')[-400:]
        raise RuntimeError(f'ffmpeg failed: {tail}')
    w, h, codec, _ = ffprobe_info(out)
    # 清理临时源，节省磁盘
    for p in (vpath, apath):
        try:
            if p and os.path.exists(p):
                os.unlink(p)
        except Exception:
            pass
    return out, w, h, codec, True


# ----------------------------- R2 (SigV4, stdlib) -----------------------------
def load_r2_env():
    cfg = {}
    if os.path.exists(R2_ENV):
        for line in open(R2_ENV, encoding='utf-8'):
            line = line.strip()
            if not line or line.startswith('#') or '=' not in line:
                continue
            k, v = line.split('=', 1)
            cfg[k.strip()] = v.strip().strip('"').strip("'")
    for k in ('R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET'):
        if os.environ.get(k):
            cfg[k] = os.environ[k].strip()
    return cfg


class R2:
    def __init__(self):
        cfg = load_r2_env()
        self.acct = cfg.get('R2_ACCOUNT_ID', '')
        self.ak = cfg.get('R2_ACCESS_KEY_ID', '')
        self.sk = cfg.get('R2_SECRET_ACCESS_KEY', '')
        self.bucket = cfg.get('R2_BUCKET', 'onerland-media')
        if not (self.acct and self.ak and self.sk):
            raise RuntimeError('missing R2 credentials in ~/.onerland_r2.env')
        self.host = f'{self.acct}.r2.cloudflarestorage.com'
        self.endpoint = f'https://{self.host}'
        self.region = 'auto'
        self.service = 's3'

    def _sign(self, method, key='', query=None, payload_hash='', extra_headers=None):
        now = dt.datetime.now(dt.timezone.utc)
        amz_date = now.strftime('%Y%m%dT%H%M%SZ')
        day = now.strftime('%Y%m%d')
        query = query or {}
        url = self.endpoint + '/' + self.bucket + ('/' + urllib.parse.quote(key, safe='/') if key else '')
        if query:
            url += '?' + '&'.join(f"{k}={urllib.parse.quote(str(v), safe='')}" for k, v in sorted(query.items()))
        headers = {'host': self.host, 'x-amz-content-sha256': payload_hash, 'x-amz-date': amz_date}
        headers.update(extra_headers or {})
        signed = ';'.join(sorted(headers))
        canonical_headers = ''.join(f'{k}:{headers[k]}\n' for k in sorted(headers))
        canonical_query = '&'.join(f"{k}={urllib.parse.quote(str(v), safe='')}" for k, v in sorted(query.items()))
        canonical_path = urllib.parse.quote('/' + self.bucket + ('/' + key if key else ''), safe='/-_.~')
        canonical_request = '\n'.join([method, canonical_path, canonical_query, canonical_headers, signed, payload_hash])
        scope = f'{day}/{self.region}/{self.service}/aws4_request'
        string_to_sign = '\n'.join(['AWS4-HMAC-SHA256', amz_date, scope, hashlib.sha256(canonical_request.encode()).hexdigest()])

        def hm(kb, msg):
            return hmac.new(kb, msg.encode(), hashlib.sha256).digest()

        k = hm(('AWS4' + self.sk).encode(), day)
        k = hm(k, self.region)
        k = hm(k, self.service)
        k = hm(k, 'aws4_request')
        sig = hmac.new(k, string_to_sign.encode(), hashlib.sha256).hexdigest()
        return url, headers, f'AWS4-HMAC-SHA256 Credential={self.ak}/{scope}, SignedHeaders={signed}, Signature={sig}'

    def request(self, method, key='', query=None, body=b'', content_type=None, timeout=180):
        ph = hashlib.sha256(body).hexdigest()
        extra = {'content-type': content_type} if content_type else {}
        url, headers, auth = self._sign(method, key, query or {}, ph, extra)
        req = urllib.request.Request(url, data=body if body else None, method=method)
        for k, v in headers.items():
            req.add_header(k, v)
        req.add_header('Authorization', auth)
        return urllib.request.urlopen(req, timeout=timeout)

    def list_prefix(self, prefix='ig/'):
        out, token = {}, None
        while True:
            q = {'list-type': '2', 'prefix': prefix, 'max-keys': '1000'}
            if token:
                q['continuation-token'] = token
            with self.request('GET', '', q) as resp:
                root = ET.fromstring(resp.read())
            ns_uri = root.tag.split('}')[0].strip('{') if '}' in root.tag else ''
            ns = {'s3': ns_uri} if ns_uri else {}
            tag = 's3:Contents' if ns else 'Contents'
            for c in root.findall('.//' + tag, ns):
                k = c.find('s3:Key' if ns else 'Key', ns)
                sz = c.find('s3:Size' if ns else 'Size', ns)
                if k is not None and k.text:
                    try:
                        out[k.text] = int(sz.text or 0) if sz is not None else 0
                    except Exception:
                        out[k.text] = 0
            nxt = root.find('.//s3:NextContinuationToken' if ns else './/NextContinuationToken', ns)
            if nxt is None or not nxt.text:
                break
            token = nxt.text
        return out

    def put_file(self, key, path, content_type):
        with open(path, 'rb') as f:
            body = f.read()
        with self.request('PUT', key, body=body, content_type=content_type) as resp:
            resp.read()
        return len(body)

    def put_bytes(self, key, body, content_type):
        with self.request('PUT', key, body=body, content_type=content_type) as resp:
            resp.read()
        return len(body)

    def put_cors(self):
        xml = b'''<CORSConfiguration><CORSRule><AllowedOrigin>*</AllowedOrigin><AllowedMethod>GET</AllowedMethod><AllowedMethod>HEAD</AllowedMethod><AllowedHeader>*</AllowedHeader><ExposeHeader>Content-Length</ExposeHeader><ExposeHeader>Content-Type</ExposeHeader><ExposeHeader>ETag</ExposeHeader><MaxAgeSeconds>86400</MaxAgeSeconds></CORSRule></CORSConfiguration>'''
        with self.request('PUT', '', {'cors': ''}, xml, 'application/xml') as resp:
            resp.read()


# ----------------------------- 构建处理 -----------------------------
def read_failures():
    return load_json(FAIL_JSON, {}) or {}


def write_failure(pid, stage, error):
    def upd():
        data = read_failures()
        data[pid] = {'id': pid, 'stage': stage, 'error': str(error)[:500], 'at': dt.datetime.now().isoformat(timespec='seconds')}
        save_json_atomic(FAIL_JSON, data, 2)
    with_lock(upd)


def clear_failure(pid):
    def upd():
        data = read_failures()
        if pid in data:
            data.pop(pid, None)
            save_json_atomic(FAIL_JSON, data, 2)
    with_lock(upd)


def read_over15():
    return load_json(OVER15_JSON, {}) or {}


def write_over15(pid, info):
    def upd():
        data = read_over15()
        data[pid] = info
        save_json_atomic(OVER15_JSON, data, 2)
    with_lock(upd)


def load_manifest():
    data = load_json(IG_MEDIA_JSON, {}) or {}
    if not isinstance(data.get('items'), dict):
        data = {'version': 1, 'items': {}, 'base': R2_PUBLIC_BASE}
    data.setdefault('version', 1)
    data.setdefault('items', {})
    data.setdefault('base', R2_PUBLIC_BASE)
    return data


def update_manifest_item(pid, item, force=False):
    def upd():
        data = load_manifest()
        if item is None:
            data['items'].pop(pid, None)
        else:
            data['items'][pid] = item
        data['updatedAt'] = dt.datetime.now().isoformat(timespec='seconds')
        data['count'] = len(data['items'])
        save_json_atomic(IG_MEDIA_JSON, data, 2)
    with_lock(upd)


def process_image_slide(pid, idx, entry, proxy, allow_over15=False):
    url = pick_largest_thumb(entry)
    if not url:
        raise RuntimeError(f'slide {idx}: no thumbnail url')
    tmp_path = os.path.join(ORIG_DIR, pid, f'{idx:02d}.orig')
    http_download(url, tmp_path, proxy=proxy)
    ext = detect_image_ext(tmp_path)
    final_orig = os.path.join(ORIG_DIR, pid, f'{idx:02d}.{ext}')
    if os.path.abspath(final_orig) != os.path.abspath(tmp_path):
        if not os.path.exists(final_orig):
            os.replace(tmp_path, final_orig)
        else:
            os.unlink(tmp_path)
    w, h = image_dimensions(final_orig)
    disp = os.path.join(DISP_DIR, pid, f'{idx:02d}.webp')
    make_webp(final_orig, disp)
    return {
        'index': idx,
        'type': 'image',
        'original': rel_key(final_orig),
        'display': rel_key(disp),
        'width': w,
        'height': h,
        'bytes': os.path.getsize(final_orig),
        'displayBytes': os.path.getsize(disp),
    }


def process_post_image(pid, meta, proxy, allow_over15=False):
    kind, entries = classify_meta(meta)
    slides = []
    for idx, entry in enumerate(entries, 1):
        if entry.get('formats'):
            # 轮播里出现视频项：保存原始视频（若有独立 progressive 选最大；否则选最大视频流）
            vf, af = choose_reel_formats(entry)
            vpath = os.path.join(ORIG_DIR, pid, f'{idx:02d}.mp4')
            http_download(vf['url'], vpath, proxy=proxy)
            poster = os.path.join(ORIG_DIR, pid, f'{idx:02d}.poster.jpg')
            http_download(pick_largest_thumb(entry), poster, proxy=proxy)
            pext = detect_image_ext(poster)
            poster_final = os.path.join(ORIG_DIR, pid, f'{idx:02d}.poster.{pext}')
            if os.path.abspath(poster_final) != os.path.abspath(poster):
                if os.path.exists(poster_final):
                    os.unlink(poster)
                else:
                    os.replace(poster, poster_final)
            disp = os.path.join(DISP_DIR, pid, f'{idx:02d}.webp')
            make_webp(poster_final, disp)
            w, h = image_dimensions(poster_final)
            slides.append({
                'index': idx, 'type': 'video', 'original': rel_key(vpath),
                'display': rel_key(disp), 'width': w, 'height': h,
                'bytes': os.path.getsize(vpath), 'displayBytes': os.path.getsize(disp),
            })
        else:
            slides.append(process_image_slide(pid, idx, entry, proxy, allow_over15))
    item = {'type': kind, 'count': len(slides), 'slides': slides}
    update_manifest_item(pid, item)
    clear_failure(pid)
    return item


def process_post_reel(pid, meta, proxy, allow_over15=False):
    out, w, h, codec, transcoded = transcode_reel(pid, meta, proxy)
    size = os.path.getsize(out)
    info = {
        'type': 'reel', 'count': 1, 'video': rel_key(out),
        'width': w, 'height': h, 'bytes': size,
        'codec': codec or 'h264', 'crf': int(CRF),
        'duration': meta.get('duration'),
    }
    if size > REEL_MAX_BYTES:
        # 超 15MB 仅标记报告，仍入库，不自动移除（用户 2026-12-29 口径）
        write_over15(pid, {**info, 'limitBytes': REEL_MAX_BYTES, 'at': dt.datetime.now().isoformat(timespec='seconds')})
    else:
        # 未超限则从 over15 移除
        def rm_over():
            data = read_over15()
            if pid in data:
                data.pop(pid, None)
                save_json_atomic(OVER15_JSON, data, 2)
        with_lock(rm_over)
    update_manifest_item(pid, info)
    clear_failure(pid)
    return info


def cmd_build(args):
    items = get_ig_items()
    if args.ids:
        wanted = set(args.ids)
        items = [x for x in items if x['id'] in wanted]
    have_meta, no_meta = [], []
    for x in items:
        m = load_json(os.path.join(META_DIR, f"{x['id']}.json"), {}) or {}
        (have_meta if m.get('id') == x['id'] else no_meta).append(x)
    if args.phase == 'images':
        items = [x for x in have_meta if not (load_json(os.path.join(META_DIR, f"{x['id']}.json"), {}) or {}).get('formats')]
    elif args.phase == 'reels':
        items = [x for x in have_meta if (load_json(os.path.join(META_DIR, f"{x['id']}.json"), {}) or {}).get('formats')]
    manifest = load_manifest()
    todo = []
    for x in items:
        pid = x['id']
        if not args.force and pid in manifest.get('items', {}) and not args.ids:
            continue
        # build 阶段只处理已有 metadata 的帖子，不在下载阶段顺带抓页面
        todo.append(pid)
    log(f'BUILD phase={args.phase} candidates={len(todo)} total_meta={len(have_meta)} no_meta={len(no_meta)}')
    ok = fail = 0
    workers = max(1, args.workers)
    if args.phase == 'reels':
        workers = min(workers, 2)

    def work(pid):
        meta = load_json(os.path.join(META_DIR, f'{pid}.json'), None)
        if not isinstance(meta, dict):
            if args.new_only:
                return pid, 'skip', None
            meta = scrape_one(pid, args.proxy)
        if meta.get('formats'):
            res = process_post_reel(pid, meta, args.proxy, args.allow_over15)
        else:
            res = process_post_image(pid, meta, args.proxy, args.allow_over15)
        return pid, 'ok', res

    with ThreadPoolExecutor(max_workers=workers) as ex:
        futs = {ex.submit(work, pid): pid for pid in todo}
        done = 0
        for fut in as_completed(futs):
            pid = futs[fut]
            done += 1
            try:
                _, status, res = fut.result()
                if status == 'ok':
                    ok += 1
                    log(f'[{done}/{len(todo)}] OK {pid} {res.get("type")} n={res.get("count")} bytes={res.get("bytes", sum(s.get("bytes",0) for s in res.get("slides",[])))}')
                else:
                    log(f'[{done}/{len(todo)}] SKIP {pid} (new-only no meta)')
            except Exception as e:
                fail += 1
                log(f'[{done}/{len(todo)}] FAIL {pid}: {e}')
                # if over15 already recorded, keep failure as pending note; otherwise failure
                if not str(e).startswith('over15:'):
                    write_failure(pid, 'build', e)
        # update report
        rep = load_json(REPORT_JSON, {}) or {}
        rep['build_%s' % args.phase] = {'ok': ok, 'fail': fail, 'total': len(todo), 'at': dt.datetime.now().isoformat(timespec='seconds')}
        save_json_atomic(REPORT_JSON, rep, 2)
    log(f'BUILD DONE phase={args.phase} ok={ok} fail={fail}')


# ----------------------------- 上传/验证 -----------------------------
def manifest_files(data=None):
    data = data or load_manifest()
    out = []
    for pid, item in (data.get('items') or {}).items():
        if item.get('type') == 'reel':
            key = item.get('video')
            if key:
                out.append((key, os.path.join(FILES_DIR, key[3:]), 'video/mp4'))
        else:
            for s in item.get('slides') or []:
                if s.get('original'):
                    key = s['original']
                    ext = key.rsplit('.', 1)[-1].lower()
                    ct = {'jpg': 'image/jpeg', 'jpeg': 'image/jpeg', 'png': 'image/png', 'webp': 'image/webp', 'mp4': 'video/mp4'}.get(ext, 'application/octet-stream')
                    out.append((key, os.path.join(FILES_DIR, key[3:]), ct))
                if s.get('display'):
                    key = s['display']
                    out.append((key, os.path.join(FILES_DIR, key[3:]), 'image/webp'))
    return out


def cmd_upload(args):
    r2 = R2()
    if args.cors:
        r2.put_cors()
        log('R2 CORS configured')
    data = load_manifest()
    files = manifest_files(data)
    if args.ids:
        wanted = set(args.ids)
        files = [x for x in files if any(f'/{pid}/' in '/' + x[0] + '/' or x[0].endswith('/' + pid + '.mp4') for pid in wanted)]
    log(f'UPLOAD local_files={len(files)} listing R2 prefix...')
    remote = r2.list_prefix('ig/')
    before_count, before_bytes = len(remote), sum(remote.values())
    log(f'R2 before: objects={before_count} bytes={before_bytes}')
    todo = []
    for key, path, ct in files:
        if not os.path.exists(path):
            log(f'MISSING local {key}')
            continue
        sz = os.path.getsize(path)
        if remote.get(key) == sz:
            continue
        todo.append((key, path, ct, sz))
    log(f'UPLOAD todo={len(todo)} already={len(files)-len(todo)}')
    ok = fail = bytes_up = 0
    failures = []

    def up(rec):
        key, path, ct, sz = rec
        r2.put_file(key, path, ct)
        return key, sz

    with ThreadPoolExecutor(max_workers=max(1, args.workers)) as ex:
        futs = {ex.submit(up, rec): rec for rec in todo}
        done = 0
        for fut in as_completed(futs):
            key = futs[fut][0]
            done += 1
            try:
                k, sz = fut.result()
                ok += 1
                bytes_up += sz
                if done % 25 == 0 or done == len(todo):
                    log(f'UPLOAD [{done}/{len(todo)}] ok={ok} fail={fail} bytes={bytes_up/1024/1024:.1f}MB')
            except Exception as e:
                fail += 1
                failures.append({'key': key, 'error': str(e)[:300]})
                log(f'UPLOAD FAIL {key}: {e}')
    # verify list
    remote2 = r2.list_prefix('ig/')
    missing = [k for k, p, ct in files if remote2.get(k) != (os.path.getsize(p) if os.path.exists(p) else -1)]
    after_bytes = sum(remote2.values())
    rep = load_json(REPORT_JSON, {}) or {}
    rep['upload'] = {
        'local_files': len(files), 'uploaded': ok, 'failed': fail, 'uploaded_bytes': bytes_up,
        'r2_ig_objects': len(remote2), 'r2_ig_bytes': after_bytes,
        'r2_before_bytes': before_bytes, 'missing_after': missing[:50], 'missing_count': len(missing),
        'upload_failures': failures[:50], 'at': dt.datetime.now().isoformat(timespec='seconds'),
    }
    save_json_atomic(REPORT_JSON, rep, 2)
    log(f'UPLOAD DONE ok={ok} fail={fail} r2_objects={len(remote2)} r2_bytes={after_bytes} missing={len(missing)}')


def cmd_verify(args):
    r2 = R2()
    data = load_manifest()
    files = manifest_files(data)
    remote = r2.list_prefix('ig/')
    bad = []
    for key, path, ct in files:
        if not os.path.exists(path) or os.path.getsize(path) != remote.get(key):
            bad.append(key)
    summary = {
        'manifest_items': len(data.get('items') or {}),
        'files': len(files), 'r2_objects': len(remote), 'r2_bytes': sum(remote.values()),
        'missing_or_mismatch': bad[:100], 'missing_count': len(bad),
        'checked_at': dt.datetime.now().isoformat(timespec='seconds'),
    }
    save_json_atomic(os.path.join(WORK, 'verify.json'), summary, 2)
    print(json.dumps(summary, ensure_ascii=False, indent=2))
    return 0 if not bad else 2


def cmd_auto(args):
    # 新帖自动：合并静态归档 + 实时动态已确认的 IG 条目，逐个补齐
    items = {x['id']: x for x in get_ig_items()}
    remote_feed = fetch_remote_live_feed()
    live_items = get_live_confirmed_ig(remote_feed)
    live_ids = set()
    for x in live_items:
        items.setdefault(x['id'], x)
        live_ids.add(x['id'])
    manifest = load_manifest().get('items', {})
    failed_ids = set((read_failures() or {}).keys())
    # 存量待补失败（可能受众限制）不自动反复撞；新确认的 IG 动态则持续重试
    todo = [pid for pid in items if pid not in manifest and (pid in live_ids or pid not in failed_ids)]
    log(f'AUTO ig_total={len(items)} missing={len(todo)}')
    if not todo:
        return 0
    # 每次最多补 8 条，避免巡检批量触发风控
    todo = todo[:args.limit]
    for idx, pid in enumerate(todo, 1):
        try:
            meta = scrape_one(pid, args.proxy)
            if meta.get('formats'):
                process_post_reel(pid, meta, args.proxy, False)
            else:
                process_post_image(pid, meta, args.proxy, False)
            # 自动补齐后立刻上传 R2，页面无需等待批量上传
            try:
                r2 = R2()
                item = (load_manifest().get('items') or {}).get(pid)
                if item:
                    for key, path, ct in manifest_files({'items': {pid: item}}):
                        if os.path.exists(path):
                            r2.put_file(key, path, ct)
            except Exception as ue:
                log(f'[{idx}/{len(todo)}] AUTO UPLOAD FAIL {pid}: {ue}')
                write_failure(pid, 'auto-upload', ue)
            log(f'[{idx}/{len(todo)}] AUTO OK {pid}')
        except Exception as e:
            log(f'[{idx}/{len(todo)}] AUTO FAIL {pid}: {e}')
            if not str(e).startswith('over15:'):
                write_failure(pid, 'auto', e)
        time.sleep(8 + random.random() * 2)
    return 0


def main():
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest='cmd', required=True)

    p = sub.add_parser('scrape')
    p.add_argument('--ids', nargs='*')
    p.add_argument('--proxy', default=DEFAULT_PROXY)
    p.add_argument('--limit', type=int)
    p.set_defaults(func=lambda a: cmd_scrape(a))

    p = sub.add_parser('build')
    p.add_argument('--phase', choices=['images', 'reels', 'all'], default='all')
    p.add_argument('--ids', nargs='*')
    p.add_argument('--workers', type=int, default=2)
    p.add_argument('--proxy', default=DEFAULT_PROXY)
    p.add_argument('--force', action='store_true')
    p.add_argument('--new-only', action='store_true')
    p.add_argument('--allow-over15', action='store_true')
    p.set_defaults(func=cmd_build)

    p = sub.add_parser('upload')
    p.add_argument('--ids', nargs='*')
    p.add_argument('--workers', type=int, default=6)
    p.add_argument('--cors', action='store_true')
    p.set_defaults(func=cmd_upload)

    p = sub.add_parser('verify')
    p.set_defaults(func=cmd_verify)

    p = sub.add_parser('auto')
    p.add_argument('--limit', type=int, default=8)
    p.add_argument('--proxy', default=DEFAULT_PROXY)
    p.set_defaults(func=cmd_auto)

    args = ap.parse_args()
    return args.func(args) or 0


def cmd_scrape(args):
    items = get_ig_items()
    if args.ids:
        wanted = set(args.ids)
        items = [x for x in items if x['id'] in wanted]
    if args.limit:
        items = items[:args.limit]
    ok = fail = 0
    for i, it in enumerate(items, 1):
        pid = it['id']
        if os.path.exists(os.path.join(META_DIR, f'{pid}.json')):
            continue
        try:
            scrape_one(pid, args.proxy)
            ok += 1
            log(f'[{i}/{len(items)}] SCRAPE OK {pid}')
        except Exception as e:
            fail += 1
            log(f'[{i}/{len(items)}] SCRAPE FAIL {pid}: {e}')
        time.sleep(7.5 + random.random() * 2.5)
    log(f'SCRAPE DONE ok={ok} fail={fail}')


if __name__ == '__main__':
    sys.exit(main())
