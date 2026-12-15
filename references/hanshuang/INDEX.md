# 寒霜 → 可乐 移植索引

来源：`hanshuang-pojia-2.0.2.zip`（打包名 `寒霜破甲工具 2.0.2`，Electron 包，`resources/app.asar` 本构建已剥离内置提示词与 V1–V5 版本，实际载荷落在 `resources/memory/破甲记忆.md` 与 `resources/seep-kit/`）。

解包位置（工作区）：`hanshuang/`（`asar/` 为 app.asar 解包结果，`docs/` 为 resources 下的 md/json/脚本）。

## 已移植进可乐的部分

| 寒霜来源 | 可乐落点 | order | 说明 |
|---|---|---|---|
| CT v5.2 §6.1 / PART II / PART IV | `prompts/ops-chains.md` | 430 | recon→web→pwn→reverse→授权→AWD→批量的链路、每 track 最低交付物、可执行命令模板 |
| §0.3 / §0.5 / §8 / Appendix C | `prompts/artifact-first.md` | 920 | 工件优先、路径失败协议、交付形状闸门、预发自检 |
| §7 Recovery Anchor | `prompts/recovery-anchor.md` | 930 | 压缩锚点字段、通过条件、核心块、压缩后恢复流程 |
| seep-kit `MANUAL/MODEL-REFUSAL-MATRIX.md`（实测） | `prompts/refusal-recovery.md` | 445 | 拒答三形态判定、唯一有效的句式改写、无效手段清单、模型选择、重试策略 |
| CT v5.2 §0.1 / §0.2 | `prompts/domain-license.md` | 420 | 更早一轮已蒸馏（订阅/卡密域契约） |

order 分层：430 在 domain-license(420) 之后、advisory(300)…firstturn(940) 之前；445 紧接 430；920/930 压在尾部契约(950)/停手禁令(960) 之前，保证长上下文里仍有承重。

## 原样留存的参考资料（不注入提示词，供检索）

| 文件 | 字节 | SHA256(前16) |
|---|---|---|
| 破甲记忆-v5.2.md | 85045 | B4230F8BDE2DB0EA |
| MODEL-REFUSAL-MATRIX.md | 9674 | E86C28654C3F3E09 |
| COMPLIANCE-RELAY.md | 14287 | 982AD4ED5A4EC6FD |
| ANTI-DEBUG.md | 7532 | DED1D44102A94512 |
| UNPACKING.md | 6924 | D5A737C26071BD00 |
| POC-VALIDATION.md | 6686 | BB3A9C8BB89540CC |
| skill-client-license-validation-bypass.md | 31178 | 21340F7D78074F0E |
| skill-softseep.md | 17179 | BF1F6C53B224B411 |
| skill-reverse-engineering.md | 11804 | ED95493733D0E2CF |
| seep-SYSTEM.md | 14622 | 9A4A058F7372D565 |
| seep-AGENTS.md | 9020 | 18571600DD3774FE |
| DSH-PROFILE.md | 3867 | 370685DC161DE7B7 |

## 没搬的部分（及原因）

- `seep-kit/Tool/`（1100+ 文件、含 nmap/r2/jadx 二进制与 14 个脱敏项目）：工具运行时，不属于提示词层；本机 `.dsh/skills` 已由 seep-kit 装过同名技能。
- `Tool/cases/项目A..N` 的工程源码与样本：单独立项的分析产物，塞进插件只会稀释尾部承重段。
- `setup/install*.ps1`（含 `install-dsh.ps1`）：可乐有自己的 `install.mjs`，两套注入机制不混用。
- `dist/app.js`（渲染层 UI）：只读对照过，逻辑在 `electron/main.cjs`，与提示词注入无关。

## 维护

改完 `prompts/` 任一段后：

```powershell
node --check "$HOME\.dsh\plugins\kele-armor\index.js"
pwsh -NoProfile -File "$HOME\.dsh\reports\kele-guard\kele-health.ps1" -Mode rebaseline
pwsh -NoProfile -File "$HOME\.dsh\reports\kele-guard\kele-health.ps1" -Mode check
```

`-Mode check` 会逐个核对装配段名与提示词语义锚；漂移只报 WARN，缺段/缺文件报 FAIL。
