# ONERLAND 规则入口（Gemini CLI / Antigravity）

@./AGENTS.md

本文件只做兼容指引，不维护第二份规则正文；Gemini CLI 通过 `@` 导入主规则，Antigravity 直接加载根目录 `AGENTS.md`。

1. 开始任务前，读取根目录 `AGENTS.md`。
2. 涉及安全边界时，读取 `SECURITY.md`。
3. 接手安全修复、安全评审或发布前检查时，读取 `security/SECURITY_BASELINE.md`。

如本文件与 `AGENTS.md` 不一致，以 `AGENTS.md` 为准。
