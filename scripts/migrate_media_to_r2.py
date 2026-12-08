#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
ONERLAND 媒体桶从 Supabase Storage 搬迁到 Cloudflare R2（B 档迁移脚本）

用途
----
把 Supabase Storage 里的公开媒体（座位图 / 海报 / 音乐节时间表 / 现场图 / 应援词伴奏）
复制到 R2 的 img.onerland.com 自定义域，之后前端把地址映射到 R2，Supabase 出网流量即可归零。

安全约定
--------
- 只读 Supabase、只写 R2：绝不删除、不改写 Supabase 原始对象。
- 默认 dry-run，必须显式 --apply 才真正上传。
- 已存在同名对象默认跳过（--overwrite 才覆盖），可断点续跑。
- 每搬完一个对象都会写清单，进程中断后可继续。

依赖
----
    pip3 install boto3 requests

环境变量
--------
    SUPABASE_URL                 https://xxxx.supabase.co
    SUPABASE_SERVICE_ROLE_KEY    service_role key（仅本机使用，绝不写进前端）
    R2_ENDPOINT                  https://<accountid>.r2.cloudflarestorage.com
    R2_ACCESS_KEY_ID
    R2_SECRET_ACCESS_KEY
    R2_BUCKET                    默认 onerland-media
    R2_PUBLIC_BASE               默认 https://img.onerland.com

常用命令
--------
    # 1) 先看清单与体积，不产生任何写入
    python3 scripts/migrate_media_to_r2.py --buckets ticket-media,posters --dry-run

    # 2) 正式搬迁（可反复跑，已搬过的会跳过）
    python3 scripts/migrate_media_to_r2.py --buckets ticket-media,posters --apply

    # 3) 生成前端地址映射（Supabase 公开地址 -> R2 地址）
    python3 scripts/migrate_media_to_r2.py --buckets ticket-media,posters --apply --emit-map data/media-url-map.json
"""

import argparse
import json
import os
import sys
import time
from urllib.parse import quote

def require_requests():
    try:
        import requests  # noqa: F401
        return requests
    except ImportError:
        sys.exit("缺少依赖：pip3 install requests boto3")

DEFAULT_BUCKETS = ["ticket-media", "posters", "chant-audio", "ticket-proofs", "feedback-shots"]
MANIFEST_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "r2-media-manifest.json")
PAGE_LIMIT = 100


def env(name, default=""):
    value = os.environ.get(name, default)
    return value.strip()


def supabase_cfg():
    url = env("SUPABASE_URL")
    key = env("SUPABASE_SERVICE_ROLE_KEY") or env("SUPABASE_ANON_KEY")
    if not url or not key:
        sys.exit("请先设置 SUPABASE_URL 与 SUPABASE_SERVICE_ROLE_KEY（只读用途，仅本机）")
    return url.rstrip("/"), key


def r2_client():
    try:
        import boto3
        from botocore.config import Config
    except ImportError:
        sys.exit("缺少依赖：pip3 install boto3")
    endpoint = env("R2_ENDPOINT")
    ak = env("R2_ACCESS_KEY_ID")
    sk = env("R2_SECRET_ACCESS_KEY")
    if not (endpoint and ak and sk):
        sys.exit("请先设置 R2_ENDPOINT / R2_ACCESS_KEY_ID / R2_SECRET_ACCESS_KEY")
    return boto3.client(
        "s3",
        endpoint_url=endpoint,
        aws_access_key_id=ak,
        aws_secret_access_key=sk,
        region_name="auto",
        config=Config(signature_version="s3v4", retries={"max_attempts": 5, "mode": "standard"}),
    )


def sb_headers(key):
    return {"apikey": key, "Authorization": f"Bearer {key}"}


def list_objects(sb_url, key, bucket, prefix="", depth=0):
    requests = require_requests()
    """递归列出桶内所有对象（Supabase Storage list API 是分层目录式的）。"""
    out = []
    offset = 0
    while True:
        body = {"prefix": prefix, "limit": PAGE_LIMIT, "offset": offset, "sortBy": {"column": "name", "order": "asc"}}
        resp = requests.post(
            f"{sb_url}/storage/v1/object/list/{bucket}",
            headers={**sb_headers(key), "Content-Type": "application/json"},
            json=body,
            timeout=60,
        )
        if resp.status_code == 402:
            sys.exit("Supabase 返回 402（出网额度超限）：等项目恢复后再跑本脚本")
        if resp.status_code >= 400:
            print(f"  ! 列举失败 {bucket}/{prefix}: HTTP {resp.status_code} {resp.text[:160]}")
            return out
        page = resp.json() or []
        if not page:
            break
        for item in page:
            name = item.get("name") or ""
            full = f"{prefix}{name}"
            meta = item.get("metadata") or {}
            is_folder = item.get("id") is None and not meta.get("size")
            if is_folder and depth < 6:
                out.extend(list_objects(sb_url, key, bucket, full.rstrip("/") + "/", depth + 1))
            elif not is_folder:
                out.append({"path": full, "size": int(meta.get("size") or 0), "mime": meta.get("mimetype") or ""})
        if len(page) < PAGE_LIMIT:
            break
        offset += PAGE_LIMIT
    return out


def public_url(sb_url, bucket, path):
    return f"{sb_url}/storage/v1/object/public/{bucket}/{quote(path)}"


def load_manifest():
    if os.path.exists(MANIFEST_PATH):
        try:
            with open(MANIFEST_PATH, "r", encoding="utf-8") as fh:
                data = json.load(fh)
            if isinstance(data, dict) and isinstance(data.get("items"), dict):
                return data
        except Exception:
            pass
    return {"version": 1, "updatedAt": "", "items": {}}


def save_manifest(manifest):
    manifest["updatedAt"] = time.strftime("%Y-%m-%dT%H:%M:%S%z")
    tmp = MANIFEST_PATH + ".tmp"
    with open(tmp, "w", encoding="utf-8") as fh:
        json.dump(manifest, fh, ensure_ascii=False, indent=2)
    os.replace(tmp, MANIFEST_PATH)


def human(n):
    for unit in ("B", "KB", "MB", "GB"):
        if n < 1024 or unit == "GB":
            return f"{n:.1f}{unit}"
        n /= 1024.0
    return f"{n:.1f}GB"


def main():
    parser = argparse.ArgumentParser(description="Supabase Storage -> Cloudflare R2 媒体搬迁")
    parser.add_argument("--buckets", default=",".join(DEFAULT_BUCKETS), help="逗号分隔的桶名")
    parser.add_argument("--apply", action="store_true", help="真正执行上传（默认 dry-run）")
    parser.add_argument("--dry-run", action="store_true", help="只统计不写入（默认行为）")
    parser.add_argument("--overwrite", action="store_true", help="R2 已有同名对象时覆盖")
    parser.add_argument("--limit", type=int, default=0, help="每个桶最多处理多少个对象（调试用）")
    parser.add_argument("--emit-map", default="", help="输出 Supabase->R2 地址映射 JSON 的路径")
    args = parser.parse_args()

    requests = require_requests()
    apply_mode = bool(args.apply) and not args.dry_run
    buckets = [b.strip() for b in args.buckets.split(",") if b.strip()]
    sb_url, sb_key = supabase_cfg()
    public_base = env("R2_PUBLIC_BASE", "https://img.onerland.com").rstrip("/")
    r2_bucket = env("R2_BUCKET", "onerland-media")
    client = r2_client() if apply_mode else None

    manifest = load_manifest()
    summary = []
    url_map = {}

    for bucket in buckets:
        print(f"\n== {bucket} ==")
        objects = list_objects(sb_url, sb_key, bucket)
        if args.limit:
            objects = objects[: args.limit]
        total_bytes = sum(o["size"] for o in objects)
        print(f"  对象 {len(objects)} 个，共 {human(total_bytes)}")
        moved = skipped = failed = 0
        moved_bytes = 0

        for idx, obj in enumerate(objects, 1):
            src = public_url(sb_url, bucket, obj["path"])
            key = f"{bucket}/{obj['path']}"
            dst = f"{public_base}/{quote(key)}"
            url_map[src] = dst

            if not apply_mode:
                continue

            existing = manifest["items"].get(src)
            if existing and not args.overwrite:
                skipped += 1
                continue

            try:
                head = client.head_object(Bucket=r2_bucket, Key=key)
                if head and not args.overwrite:
                    manifest["items"][src] = {"key": key, "r2": dst, "size": obj["size"], "skipped": True}
                    skipped += 1
                    continue
            except Exception:
                pass

            try:
                resp = requests.get(src, timeout=120)
                if resp.status_code == 402:
                    sys.exit("Supabase 返回 402（出网额度超限）：等恢复后再跑")
                if resp.status_code >= 400:
                    print(f"  ! 下载失败 {src} -> HTTP {resp.status_code}")
                    failed += 1
                    continue
                client.put_object(
                    Bucket=r2_bucket,
                    Key=key,
                    Body=resp.content,
                    ContentType=obj["mime"] or "application/octet-stream",
                    CacheControl="public, max-age=604800",
                )
                manifest["items"][src] = {
                    "key": key,
                    "r2": dst,
                    "size": len(resp.content),
                    "mime": obj["mime"],
                    "migratedAt": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
                }
                moved += 1
                moved_bytes += len(resp.content)
                if moved % 20 == 0:
                    save_manifest(manifest)
                    print(f"  … {idx}/{len(objects)} 已搬 {moved} 个（{human(moved_bytes)}）")
            except Exception as exc:  # 单张失败不影响整体
                failed += 1
                print(f"  ! 失败 {obj['path']}: {exc}")

        if apply_mode:
            save_manifest(manifest)
        summary.append((bucket, len(objects), total_bytes, moved, skipped, failed))

    print("\n== 汇总 ==")
    for bucket, count, size, moved, skipped, failed in summary:
        mode = "已搬迁" if apply_mode else "待搬迁(dry-run)"
        print(f"  {bucket}: {mode} 对象 {count} / {human(size)}；成功 {moved}，跳过 {skipped}，失败 {failed}")
    print(f"\n清单：{MANIFEST_PATH}")

    if args.emit_map:
        os.makedirs(os.path.dirname(os.path.abspath(args.emit_map)) or ".", exist_ok=True)
        with open(args.emit_map, "w", encoding="utf-8") as fh:
            json.dump({"version": 1, "generatedAt": time.strftime("%Y-%m-%dT%H:%M:%S%z"), "map": url_map}, fh, ensure_ascii=False, indent=2)
        print(f"地址映射：{args.emit_map}（{len(url_map)} 条）")

    if not apply_mode:
        print("\n这是 dry-run：没有写入任何对象。确认无误后加 --apply 执行。")
    else:
        print("\n搬迁完成。前端切换步骤：\n"
              "  1) 用 --emit-map 生成的映射，或把 META 里的 Supabase 地址批量替换为 R2 地址；\n"
              "  2) 先在本地预览确认图片可开，再点发布；\n"
              "  3) 回滚：前端撤掉映射即可，Supabase 原对象从未被改动。")


if __name__ == "__main__":
    main()
