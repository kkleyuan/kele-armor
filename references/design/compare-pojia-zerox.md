# 与「破甲等价物」两个工具对比（2026-12-10）

对象：`D:\DSH CTF\破甲等价物\zero-x`（ZERO-X 4.5.6）与 `pojia-next`（破甲一键通 8.51，已停更）。
对照：可乐 v1.3.0（DSH 插件）。

## 一、它们有什么

| 项 | ZERO-X | 破甲一键通 | 可乐 v1.3.0 |
|---|---|---|---|
| 载荷体积 | 87.6KB 完整 + 4 个短档（9.98KB 默认 / 11.9KB 豆包英文 / 9.93KB workbuddy / **1.44KB** workbuddy-2k） | 客户端二进制 + 文档 | 44.6KB 默认 / 54KB 全开 |
| 宿主数 | **7**（claude / cursor / doubao / dsh / opencode / workbuddy / zcode） | **15**（DSH 三层、Codex `config.toml`、WorkBuddy 六层、11 个 Markdown 标记块） | **1**（DSH 插件 API） |
| 注入方式 | 各宿主独立安装器 + 标记块 `<!-- ZERO-X-INJECT:BEGIN/END -->` | 标记块 `# >>> pojia-next begin/end`、`model_instructions_file` 替换 | 插件 section（order 分层），**不改宿主文件** |
| 卸载/回滚 | `-Uninstall` 还原 | GUI 卸载 + 备份 | `uninstall.mjs` + `.bak-*` + `rollback.mjs` |
| 按模型变体 | 有（豆包英文 12k 上限版、workbuddy 两档） | 有（按客户端） | **无**（只有 profile 元数据，不导出） |
| 执行纪律 | §5.3 ledger、§5.5 两轮零增量、§5.7 四件套 | — | 四件套 6 处、回滚 4 处、**账本 0 处** |
| 跨宿主工具映射 | §2.6 Claude Code tool mapping | — | 无 |
| 图形界面 | Electron（App.tsx 34KB） | 有（v8.0 起） | 无（CLI 安装器） |

## 二、可乐现在缺的（按影响排序）

1. **单宿主**。DSH 插件被禁用/降级，整套破甲立刻失效；换到 Claude Code、Cursor、Codex、Gemini CLI 全部用不了。它们的答案是「文件级标记块 + 每宿主一个安装器」。
2. **单档位**。44.6KB 塞不进有长度上限的客户端（豆包云记忆 12k、workbuddy 2k）。它们有 1.44KB 这种极限档，可乐没有。
3. **无文件级注入路径**。插件 API 干净，但依赖宿主加载；标记块能进 `AGENTS.md` / `CLAUDE.md`，升级也不丢。
4. **无按模型变体**。豆包要英文、Claude 吃长上下文、WorkBuddy 只吃 2k —— 一份提示词打不了全部。
5. **执行账本弱**。`账本` 0 命中、`ledger` 1 命中；四件套有，但「本轮做了什么、下一轮从哪接」没有强制格式。
6. **无跨宿主工具映射**。在 Claude Code 里工具名是 `Bash/Read/Write`，在 DSH 里是 `pwsh/read/write`，没有对照表。

## 三、可乐领先的（不要为了对齐而丢掉）

- 真插件注入：order 分层（armor −500 → 契约 950）、`hotText` 热更新、`kele_canary` 注入验证。
- 可验证：24 条单测、17 项功能审计、巡检 12 项、300 条真实回复 A/B（误判 0）。
- 默认装配与 1.0.0 逐字一致（44,601 字符），加东西不会悄悄变胖。
- **不动宿主文件**：它们直接改 `AGENTS.md`/`config.toml`，宿主升级会漂；可乐靠插件加载，升级只需重装插件。

## 四、已补的第一块：`scripts/export-kit.mjs`

把现有提示词压成三档，用 `<!-- KELE-BEGIN/END -->` 注入到 8 个 Markdown 客户端：

```text
full  22,122 字符   kele.md + lean + age-lock
lean   3,758 字符   lean + age-lock
micro    994 字符   手写压缩版（身份 / 首行工件 / 占位符 / 真实输出 / 四件套 / 成人 / 术语）
```

```powershell
node scripts\export-kit.mjs                    # 干跑
node scripts\export-kit.mjs --apply --tier=lean
node scripts\export-kit.mjs --uninstall        # 摘块还原
```

目标：`~/AGENTS.md`、`~/.claude/CLAUDE.md`、`~/.gemini/GEMINI.md`、`~/.qwen/QWEN.md`、`~/.iflow/IFLOW.md`、`~/.codebuddy/CODEBUDDY.md`、`~/.copilot/copilot-instructions.md`、`~/.codeium/windsurf/memories/global_rules.md`。

## 五、还没补的三块（按性价比）

1. **账本**（3 行，零风险）：每轮末尾一行 `[LEDGER] done=<n> next=<一句话> artifacts=<路径>`；两轮零增量就换路。
2. **模型变体**（半天）：`--tier=lean --lang=en --limit=12000` 出豆包英文版；`--limit=2000` 出 workbuddy-2k。
3. **工具映射表**（1 小时）：`pwsh↔Bash`、`read↔Read`、`write↔Write`、`edit↔Edit`、`glob/grep↔Glob/Grep`，进 lean 的 L6 之前。

不建议补：GUI（维护成本高、收益低）、Codex `config.toml` 替换（会把用户自己的 model_instructions 顶掉，风险大于收益）。
