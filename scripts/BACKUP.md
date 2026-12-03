# ONERLAND 云端备份

## 一次性准备

1. 打开 Supabase Dashboard → 项目 `xtgkepaqikpzvmpkoxsa` → Project Settings → API。
2. 复制 `service_role` 那一行的 secret（不是前端用的 anon key）。
3. 在仓库根目录执行：

```bash
cp .env.backup.example .env.backup
```

把 key 填进 `.env.backup`，然后收紧权限：

```bash
chmod 600 .env.backup
```

`.env.backup` 和 `backups/` 都已加入 `.gitignore`，不会推到 GitHub。

## 每次备份

```bash
cd /Users/yana/Projects/onerland
python3 scripts/backup_supabase.py --zip --keep 6
```

产物在 `backups/onerland_YYYYMMDD_HHMM/`：

- `db/<表名>.json`：所有可读表的完整数据
- `storage/<桶名>/<路径>`：Storage 里的海报、图片等文件
- `manifest.json`：每张表行数、每个桶文件数、错误清单

`--keep 6` 只保留最近 6 份（目录和对应 zip 一起清理）。

## 只想补某几张表

```bash
python3 scripts/backup_supabase.py --tables tickets,concert_buddies,site_feedback --skip-storage
```

## 恢复提醒

这是**数据导出**，不是可直接还原的 SQL 全量 dump：

- 表结构以仓库里的 `supabase/*.sql` 和 `sql/*.sql` 为准；
- `db/*.json` 需要按表重新导入（Supabase Dashboard 的 Table Editor 支持导入 CSV，或写一段脚本转成 insert）；
- `storage/` 里的文件需要重新上传到对应桶。

## 安全

备份里包含搭子联系方式、反馈、账号绑定等隐私数据。只放在自己的硬盘或加密盘里，不要上传网盘公开链接，也不要提交到 Git。
