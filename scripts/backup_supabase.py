#!/usr/bin/env python3
"""ONERLAND 云端数据备份：Supabase 数据库表 + Storage 文件。

只依赖 Python 标准库。需要 Supabase 的 service_role key（不是前端用的 anon key）：
  Supabase Dashboard → Project Settings → API → service_role (secret)

用法：
  export SUPABASE_SERVICE_ROLE_KEY='eyJ...'
  python3 scripts/backup_supabase.py --zip --keep 6

也可以把 key 写进仓库根目录的 .env.backup（已加入 .gitignore）：
  SUPABASE_SERVICE_ROLE_KEY=eyJ...

默认输出到 backups/onerland_YYYYMMDD_HHMM/，并生成 manifest.json。
备份内含搭子联系方式、反馈、账号绑定等隐私数据，请只放在自己的硬盘里。
"""
from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_OUT = ROOT / "backups"
PAGE_SIZE = 1000
STORAGE_PAGE_SIZE = 100
TIMEOUT = 120

# OpenAPI 不可用时兜底；正常会从 /rest/v1/ 自动发现
FALLBACK_TABLES = [
    "tickets",
    "concert_buddies",
    "buddy_requests",
    "site_feedback",
    "ticket_proofs",
    "city_checkin_spots",
    "brand_endorsements",
    "oner_endorsement_submissions",
    "oner_media_submissions",
    "oner_media_tag_votes",
    "oner_daily_videos",
    "archive_category_overrides",
    "oner_site_meta",
    "oner_site_views",
    "oner_visitor_nicknames",
    "fan_chants",
    "fan_chant_ratings",
    "oner_fanchant_ratings",
    "show_security_votes",
    "show_ticket_seats",
    "user_ticket_wallets",
    "security_admin_config",
]


def log(msg: str) -> None:
    print(msg, flush=True)


def read_config_url() -> str:
    cfg = ROOT / "js" / "config.js"
    try:
        text = cfg.read_text(encoding="utf-8")
        m = re.search(r"const\s+SUPABASE_URL\s*=\s*'([^']+)'", text)
        if m:
            return m.group(1).rstrip("/")
    except OSError:
        pass
    return ""


def load_env_backup() -> None:
    """读取 .env.backup，不覆盖已经存在的环境变量。"""
    path = ROOT / ".env.backup"
    if not path.exists():
        return
    for raw in path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        key = key.strip()
        value = value.strip().strip("'").strip('"')
        if key and key not in os.environ:
            os.environ[key] = value


def http(
    url: str,
    *,
    method: str = "GET",
    headers: dict[str, str] | None = None,
    data: bytes | None = None,
) -> tuple[int, bytes, dict[str, str]]:
    req = urllib.request.Request(url, method=method, data=data, headers=headers or {})
    try:
        with urllib.request.urlopen(req, timeout=TIMEOUT) as resp:
            return resp.status, resp.read(), dict(resp.headers)
    except urllib.error.HTTPError as exc:
        return exc.code, exc.read(), dict(exc.headers or {})
    except urllib.error.URLError as exc:
        raise RuntimeError(f"网络错误：{exc.reason}") from exc


def auth_headers(key: str) -> dict[str, str]:
    return {"apikey": key, "Authorization": f"Bearer {key}"}


def discover_tables(base: str, headers: dict[str, str]) -> list[str]:
    status, body, _ = http(
        f"{base}/rest/v1/",
        headers={**headers, "Accept": "application/openapi+json"},
    )
    if status == 200:
        try:
            spec = json.loads(body)
            tables = [
                name
                for name in (spec.get("definitions") or {})
                if not name.startswith("pg_") and name != "spatial_ref_sys"
            ]
            if tables:
                return sorted(tables)
        except (ValueError, AttributeError):
            pass
    log("⚠️  未能从 OpenAPI 自动发现表，使用内置表清单")
    return FALLBACK_TABLES


def export_table(base: str, headers: dict[str, str], table: str) -> tuple[list[dict], str | None]:
    rows: list[dict] = []
    offset = 0
    order = "id.asc"
    quoted = urllib.parse.quote(table, safe="")
    while True:
        url = f"{base}/rest/v1/{quoted}?select=*&limit={PAGE_SIZE}&offset={offset}&order={order}"
        status, body, _ = http(url, headers=headers)
        if status == 400 and order:
            # 没有 id 列的表，退回无排序分页
            order = ""
            continue
        if status not in (200, 206):
            detail = body[:200].decode("utf-8", "replace")
            return [], f"{table}: HTTP {status} {detail}"
        try:
            batch = json.loads(body)
        except ValueError:
            return [], f"{table}: 返回内容不是 JSON"
        if not isinstance(batch, list):
            return [], f"{table}: 返回结构异常"
        rows.extend(batch)
        if len(batch) < PAGE_SIZE:
            break
        offset += PAGE_SIZE
        if offset >= 1_000_000:
            return rows, f"{table}: 超过 100 万行，已停止分页"
    return rows, None


def save_table(rows: list[dict], path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(
        json.dumps(rows, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )


def list_buckets(base: str, headers: dict[str, str]) -> list[str]:
    status, body, _ = http(f"{base}/storage/v1/bucket", headers=headers)
    if status != 200:
        detail = body[:200].decode("utf-8", "replace")
        raise RuntimeError(f"读取 Storage 桶失败：HTTP {status} {detail}")
    data = json.loads(body)
    return [b.get("name") or b.get("id") for b in data if (b.get("name") or b.get("id"))]


def list_objects(
    base: str,
    headers: dict[str, str],
    bucket: str,
    prefix: str = "",
    seen: set[str] | None = None,
) -> list[tuple[str, dict]]:
    seen = seen if seen is not None else set()
    if prefix in seen:
        return []
    seen.add(prefix)
    items: list[tuple[str, dict]] = []
    offset = 0
    bucket_q = urllib.parse.quote(bucket, safe="")
    while True:
        payload = json.dumps(
            {
                "prefix": prefix,
                "limit": STORAGE_PAGE_SIZE,
                "offset": offset,
                "sortBy": {"column": "name", "order": "asc"},
            }
        ).encode()
        status, body, _ = http(
            f"{base}/storage/v1/object/list/{bucket_q}",
            method="POST",
            headers={**headers, "Content-Type": "application/json"},
            data=payload,
        )
        if status != 200:
            detail = body[:200].decode("utf-8", "replace")
            raise RuntimeError(f"{bucket}/{prefix} 列表失败：HTTP {status} {detail}")
        batch = json.loads(body)
        if not isinstance(batch, list):
            raise RuntimeError(f"{bucket}/{prefix} 列表结构异常")
        for item in batch:
            name = str(item.get("name") or "")
            if not name:
                continue
            path = f"{prefix}{name}"
            is_folder = item.get("id") is None and not item.get("metadata")
            if is_folder:
                items.extend(list_objects(base, headers, bucket, f"{path}/", seen))
            else:
                items.append((path, item))
        if len(batch) < STORAGE_PAGE_SIZE:
            break
        offset += STORAGE_PAGE_SIZE
    return items


def safe_relative(path: str) -> Path:
    parts = [p for p in path.split("/") if p not in ("", ".", "..")]
    return Path(*parts)


def download_object(
    base: str,
    headers: dict[str, str],
    bucket: str,
    path: str,
    dest: Path,
) -> int:
    bucket_q = urllib.parse.quote(bucket, safe="")
    path_q = urllib.parse.quote(path, safe="/")
    status, body, _ = http(
        f"{base}/storage/v1/object/{bucket_q}/{path_q}",
        headers=headers,
    )
    if status not in (200, 206):
        detail = body[:200].decode("utf-8", "replace")
        raise RuntimeError(f"{bucket}/{path} 下载失败：HTTP {status} {detail}")
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_bytes(body)
    return len(body)


def prune_old(out_dir: Path, keep: int) -> None:
    if keep <= 0:
        return
    items = sorted(
        [p for p in out_dir.iterdir() if p.is_dir() and p.name.startswith("onerland_")],
        key=lambda p: p.stat().st_mtime,
        reverse=True,
    )
    for old in items[keep:]:
        shutil.rmtree(old, ignore_errors=True)
        archive = old.with_suffix(".zip")
        if archive.exists():
            archive.unlink(missing_ok=True)
        log(f"🗑️  已清理旧备份：{old.name}")


def main() -> int:
    load_env_backup()
    parser = argparse.ArgumentParser(description="备份 ONERLAND 的 Supabase 数据库与 Storage")
    parser.add_argument("--out", default=str(DEFAULT_OUT), help="备份根目录（默认 backups/）")
    parser.add_argument("--zip", action="store_true", help="备份完成后额外打包 zip")
    parser.add_argument("--keep", type=int, default=0, help="只保留最近 N 份备份（0 表示不清理）")
    parser.add_argument("--skip-db", action="store_true", help="不导出数据库表")
    parser.add_argument("--skip-storage", action="store_true", help="不下载 Storage 文件")
    parser.add_argument("--tables", default="", help="只导出指定表，逗号分隔（默认全部）")
    args = parser.parse_args()

    url = (os.environ.get("SUPABASE_URL") or read_config_url()).rstrip("/")
    key = os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "").strip()
    if not url:
        log("❌ 找不到 SUPABASE_URL（可写入 .env.backup）")
        return 1
    if not key:
        log("❌ 缺少 SUPABASE_SERVICE_ROLE_KEY")
        log("   到 Supabase Dashboard → Project Settings → API 复制 service_role key")
        log("   然后写入仓库根目录 .env.backup：SUPABASE_SERVICE_ROLE_KEY=eyJ...")
        return 1

    headers = auth_headers(key)
    stamp = datetime.now().strftime("%Y%m%d_%H%M")
    out_root = Path(args.out).expanduser().resolve()
    backup_dir = out_root / f"onerland_{stamp}"
    backup_dir.mkdir(parents=True, exist_ok=True)
    os.chmod(backup_dir, 0o700)
    manifest: dict = {
        "created_at": datetime.now().isoformat(timespec="seconds"),
        "supabase_url": url,
        "tables": {},
        "storage": {"buckets": {}, "files": 0, "bytes": 0},
        "errors": [],
    }

    log(f"📦 备份目录：{backup_dir}")
    start = time.time()

    if not args.skip_db:
        picked = [t.strip() for t in args.tables.split(",") if t.strip()]
        tables = picked or discover_tables(url, headers)
        log(f"🗂️  数据库表：{len(tables)} 个")
        for table in tables:
            log(f"   → {table}")
            try:
                rows, err = export_table(url, headers, table)
                if err:
                    manifest["errors"].append(err)
                    log(f"     ⚠️  {err}")
                    continue
                save_table(rows, backup_dir / "db" / f"{table}.json")
                manifest["tables"][table] = len(rows)
            except Exception as exc:  # noqa: BLE001
                manifest["errors"].append(f"{table}: {exc}")
                log(f"     ⚠️  {table}: {exc}")

    if not args.skip_storage:
        try:
            buckets = list_buckets(url, headers)
        except Exception as exc:  # noqa: BLE001
            manifest["errors"].append(f"storage: {exc}")
            log(f"⚠️  {exc}")
            buckets = []
        log(f"🪣 Storage 桶：{len(buckets)} 个")
        for bucket in buckets:
            log(f"   → {bucket}")
            count = 0
            size = 0
            try:
                objects = list_objects(url, headers, bucket)
                log(f"     文件 {len(objects)} 个")
                for path, _item in objects:
                    rel = safe_relative(path)
                    target = backup_dir / "storage" / bucket / rel
                    size += download_object(url, headers, bucket, path, target)
                    count += 1
                    if count % 50 == 0:
                        log(f"     已下载 {count}/{len(objects)}")
                manifest["storage"]["buckets"][bucket] = {"files": count, "bytes": size}
                manifest["storage"]["files"] += count
                manifest["storage"]["bytes"] += size
            except Exception as exc:  # noqa: BLE001
                manifest["errors"].append(f"storage/{bucket}: {exc}")
                log(f"     ⚠️  {exc}")

    manifest["elapsed_seconds"] = round(time.time() - start, 1)
    (backup_dir / "manifest.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )

    total_files = sum(1 for _ in backup_dir.rglob("*") if _.is_file())
    log("")
    log(f"✅ 完成：{total_files} 个文件，耗时 {manifest['elapsed_seconds']} 秒")
    log(f"   数据库表 {len(manifest['tables'])} 个，Storage 文件 {manifest['storage']['files']} 个")
    if manifest["errors"]:
        log(f"   ⚠️ 有 {len(manifest['errors'])} 个错误，详见 manifest.json")

    if args.zip:
        archive = shutil.make_archive(str(backup_dir), "zip", root_dir=backup_dir)
        os.chmod(archive, 0o600)
        log(f"🗜️ 已打包：{archive}")

    prune_old(out_root, args.keep)
    return 0 if not manifest["errors"] else 2


if __name__ == "__main__":
    sys.exit(main())
