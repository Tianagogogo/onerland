# 开发工具规则入口验证记录

- 验证日期：2027-01-01
- 验证仓库：`/Users/yana/ONERLAND/onerland-local`
- 主规则入口：根目录 `AGENTS.md`
- 安全政策：根目录 `SECURITY.md`
- 安全基线：`security/SECURITY_BASELINE.md`

## 分类口径

- **已确认自动读取**：工具官方文档明确说明会自动加载对应入口文件或目录，且本仓库入口文件的命名、位置和格式符合该机制。此分类表示“官方机制已确认”，不等于本机已启动该工具做端到端实测。
- **需要手动指定读取**：工具不会默认加载主规则，需要用户在设置中开启导入，或在对话中显式引用入口文件。
- **尚未实际验证**：没有足够官方依据或未在本机实际运行验证，不得宣称已兼容。

## 验证结果

| 工具 | 当前仓库入口 | 官方加载机制 | 分类 | 本机实测 | 备注 |
| --- | --- | --- | --- | --- | --- |
| Cursor | `AGENTS.md`、`.cursor/rules/00-onerland.mdc`；`.cursorrules` 仅旧版兼容 | 根目录及子目录 `AGENTS.md` 自动应用；`.cursor/rules/*.mdc` 中 `alwaysApply: true` 的规则始终纳入会话；`.cursorrules` 为旧机制，不作为新版自动兼容依据 | 已确认自动读取（官方文档） | 未运行 Cursor | 以 `AGENTS.md` 和 `.cursor/rules/00-onerland.mdc` 为准；`.cursorrules` 只是旧版兜底 |
| Claude Code | `CLAUDE.md`（通过 `@AGENTS.md` 导入主规则） | 项目根目录或 `.claude/CLAUDE.md` 自动加载；支持 `@path/to/import` 导入，官方建议用 `@AGENTS.md` 维持单一规则源 | 已确认自动读取（官方文档） | 未运行 Claude Code CLI | `CLAUDE.md` 已加入 `@AGENTS.md`；仍按入口提示读取 `SECURITY.md` 和基线 |
| Gemini CLI | `GEMINI.md`（通过 `@./AGENTS.md` 导入主规则） | 从工作目录及父目录到项目根自动加载 `GEMINI.md`；Memory Import Processor 支持 `@file.md` 导入 | 已确认自动读取（官方文档） | 未运行 Gemini CLI | 本机存在 `~/.gemini`，但未执行 CLI 端到端验证 |
| Google Antigravity | `AGENTS.md`，以及兼容入口 `GEMINI.md` | 工作区根目录及父目录的 `AGENTS.md`、`GEMINI.md` 无 frontmatter 即可始终生效；也支持 `.agents/rules/*.md`（需 frontmatter） | 已确认自动读取（官方文档） | 本机存在 Antigravity.app，但未启动实测 | Antigravity 会同时读取 `AGENTS.md` 与 `GEMINI.md`；`GEMINI.md` 只做指针，不复制正文 |
| GitHub Copilot | `.github/copilot-instructions.md` | 仓库级自定义指令位于 `.github/copilot-instructions.md`，官方文档说明会自动纳入仓库上下文；Copilot CLI 还支持 `@` 相对路径引用；不同 Copilot 产品对 `AGENTS.md` 支持范围不同 | 已确认自动读取入口（官方文档） | 未运行 Copilot | 入口文件会要求代理继续读取 `AGENTS.md`；正文自动展开程度取决于具体 Copilot 产品，不宣称全链路自动导入 |
| Trae | `.trae/rules/project_rules.md`（frontmatter `alwaysApply: true`） | `.trae/rules/` 目录会被递归读取，`alwaysApply: true` 的规则在所有 AI 对话中生效；`AGENTS.md`、`CLAUDE.md` 需在设置中开启“将 AGENTS.md / CLAUDE.md 包含在上下文中”导入开关 | 原生 `.trae/rules` 已确认自动读取（官方文档）；`AGENTS.md` 导入需要手动开启 | 本机存在 TRAE，但未启动实测 | 已为 `.trae/rules/project_rules.md` 添加 `alwaysApply: true`；Trae 中默认不把根目录 `AGENTS.md` 当作自动导入，需开启设置或依赖 `.trae/rules` 入口 |
| OpenAI Codex | `AGENTS.md` | Codex 会自动枚举 `~/.codex` 以及仓库根到当前目录的 `AGENTS.md` 并注入会话 | 已确认自动读取（官方文档） | 本机存在 `~/.codex`，但未运行 Codex CLI | 主规则直接生效，无需额外入口文件 |
| 豆包（当前本机 Agent 环境） | `AGENTS.md` | 当前环境未发现仓库根目录 `AGENTS.md` 自动注入；本轮由 Agent 主动读取并遵循 | 需要手动指定读取（当前本机环境实测） | 本机实测：无自动注入，需显式读文件 | 若后续豆包客户端提供项目规则自动加载机制，再重新验证 |
| `.cursorrules` 旧机制 | 根目录 `.cursorrules` | 仅作为旧版 Cursor 兼容指针保留；新版 Cursor 官方主推 `AGENTS.md` + `.cursor/rules/*.mdc` | 尚未实际验证（不作为自动兼容依据） | 未验证 | 已改为轻量指针，不维护第二份规则正文 |
| 其他未配置工具（如 Windsurf 等） | 无专用入口 | 未检查到本仓库专用规则入口 | 尚未实际验证 | 未验证 | 使用前需手动读取 `AGENTS.md`，或补充入口并重新验证 |

## 结论

1. 当前没有任何工具仅凭“仓库里存在入口文件”就被标记为已自动兼容。
2. 主规则统一落在根目录 `AGENTS.md`；`CLAUDE.md`、`GEMINI.md`、`.cursor/rules/00-onerland.mdc`、`.trae/rules/project_rules.md`、`.github/copilot-instructions.md` 和 `.cursorrules` 只做入口指引或官方导入。
3. 本记录中的“已确认自动读取”基于官方文档确认的加载机制；本机没有逐工具启动做端到端实测，后续如实际使用某工具，应补充该工具的实测结果，发现机制变化时同步更新本文件。

## 官方依据

- Cursor Rules（含 `AGENTS.md`、`.cursor/rules`、`CLAUDE.md`）：<https://cursor.com/docs/context/rules>、<https://cursor.com/help/customization/rules.md>
- Claude Code Memory（`CLAUDE.md` 自动加载与 `@` 导入）：<https://docs.claude.com/en/docs/claude-code/memory>
- Gemini CLI Context Files（`GEMINI.md` 自动加载与导入）：<https://google-gemini.github.io/gemini-cli/docs/cli/gemini-md.html>、<https://google-gemini.github.io/gemini-cli/docs/core/memport.html>
- Google Antigravity Rules（`AGENTS.md`/`GEMINI.md` 始终生效）：<https://antigravity.google/docs/rules/>
- GitHub Copilot 仓库自定义指令（`.github/copilot-instructions.md`）：<https://docs.github.com/en/copilot/how-tos/copilot-cli/customize-copilot/add-custom-instructions>、<https://docs.github.com/en/copilot/how-tos/copilot-cli/use-copilot-cli/overview>
- Trae 项目规则与 AGENTS.md 导入设置：<https://docs.trae.ai/ide/rules?_lang=zh>
- OpenAI Codex `AGENTS.md`：<https://learn.chatgpt.com/docs/agent-configuration/agents-md>、<https://developers.openai.com/api/docs/guides/latest-model?model=gpt-5.3-codex>
