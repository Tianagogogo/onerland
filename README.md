# onerland

## 常用维护脚本

### 同步演出静态兜底快照

站点在 Supabase 请求失败时会回退读取 `assets/shows_fallback.json`，保证「只能看不能写」而不是白屏。快照不会自动更新，**每次演出信息有增删改之后跑一次**：

```bash
node scripts/sync-shows-fallback.mjs            # 导出 + 升版本 + 提交 + 推送
node scripts/sync-shows-fallback.mjs --no-push  # 导出 + 升版本 + 提交，不推送
node scripts/sync-shows-fallback.mjs --dry      # 只导出，不动版本、不提交
```

脚本会自动读取 `js/config.js` 里的 Supabase 地址与 anon key，拉取 `oner_public_shows`，写回快照文件，然后递增 `index.html` 的 `?v=` 与 `sw.js` 的 `CACHE_NAME`，提交并推送；遇到远端自动数据提交导致推送被拒时会自动 rebase 重推。

若返回 `HTTP 402`，说明 Supabase 因超额被限流，等额度重置（每月 26 日）后再跑。
