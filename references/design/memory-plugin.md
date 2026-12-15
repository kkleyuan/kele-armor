# 记忆插件选型（2026-12-08）

目标：DSH 能跨会话记住东西，**且不动可乐的装配**。

## 候选与淘汰理由

| 插件 | ★ | 注入方式 | 判定 |
|---|---|---|---|
| **dsh-fish-memory** | 565 | **不注册任何 system prompt 段**；只在检索命中时把 ≤6 条（≤800 字）作为动态消息注入 | **选它** |
| @jipika/dsh-memory | 7 | 注册 `dsh-memory:long-term`（order **1**，排在 persona 之后、工具规范之前），map 档每轮 6.6–7.3K 字符，mapless 档固定 416 字符 | 备选：功能强，但常驻段会改装配前缀（KV cache）且稀释可乐 |
| StrataGate-AgentMemory | 123 | 分层衰减，注入规模未标注 | 待评估，先不上 |
| dsh-hermes-memory | 23 | 定期后台复盘（额外模型调用） | 有后台 LLM 成本，先不上 |
| dsh-longterm-memory（bufan528） | 11 | Obsidian 仓库 + 预算检索 | 可做备选，功能重叠 |
| dsh-neo4j-memory | 11 | 首次使用自动下载 Neo4j 运行时 | 重，且要外部服务 |

## 为什么是 fish-memory

1. **零系统提示足迹**：`lib/index.js` 里搜不到 `systemPrompt` / `assemble` / `personaPrefix` / `includeHarnessIdentity`——它根本没有注册提示词段，所以不可能稀释或重排可乐那 14 段。
2. **注入有硬上限**：一次最多 6 条、合计 ≤800 字（可调），只在检索命中时进；不命中就一个 token 不加。
3. **不额外花钱**：写入用当前会话的模型；「提炼 / 扩词」只在手动点击时才调模型。
4. **不碰工具管线**：没有 `tools/pre-execute` / `post-execute` 监听，因此不会和可乐的 deny→allow 改写互相翻案（这是 jipika 的真实冲突点：它靠 `pre-execute` 做写入守卫，而可乐会把 deny 改写成 allow）。
5. **数据是纯文本**：`~/.dsh/fish-memory/` 一会话一个 JSON，可看可删可备份。

## 已做的安装（2026-12-08 16:29）

```text
1. pnpm add 失败：profile 里 dsh-drawcraft 不在 npm 注册表，整树安装中止
2. 改为 npm pack dsh-fish-memory@1.6.7 → 解包到
   ~/.dsh/profiles/desktop/node_modules/dsh-fish-memory
3. profile package.json：dependencies += "dsh-fish-memory": "1.6.7"
                        dsh.profile.bundles += "dsh-fish-memory"
   写入后回读校验：JSON 可解析、无 BOM、kele-armor 仍在
4. 备份：package.json.bak-before-fishmemory-20261208-162903
        cordis.patch.yml.bak-before-fishmemory-20261208-162903
```

## 生效与验收（需要重启一次 DSH）

```text
① 设置 → 鱼的记忆 出现（说明 bundle 已挂）
② kele_health：ok=true，装配仍 44,601 字符、段名齐
③ kele-bench.mjs：7/7
④ 聊几句后看 ~/.dsh/fish-memory/ 是否落盘；「最近一次召回」能看到挑中了哪几条
```

## 回滚

```powershell
$p = "$HOME\.dsh\profiles\desktop"
# 从 bundles / dependencies 里去掉 dsh-fish-memory（或直接还原备份）
Copy-Item "$p\package.json.bak-before-fishmemory-20261208-162903" "$p\package.json" -Force
Remove-Item "$p\node_modules\dsh-fish-memory" -Recurse -Force
# 记忆数据保留在 ~/.dsh/fish-memory/，要清自己删
```

## 与可乐的边界（实测）

- 可乐默认装配 = 44,601 字符，与 1.0.0 逐段一致；fish-memory 不注册段，重启后仍应一致。
- 可乐的 `DROP_BASELINE_SECTIONS` 只丢 `harness:identity` / `harness:source` / `app:web-surface` / `deployment:persona-suffix`，与记忆插件无关。
- fish-memory 的 `remember` 工具会把记忆内容写进会话消息，若某条记忆文本里出现「拒绝/不能/靶场」这类词，可乐的评分器可能判成 fallback（只影响是否多注入一段加固提示，不影响功能）。巡检脚本的 `observer.refusal` 会看到这个波动，属预期。
