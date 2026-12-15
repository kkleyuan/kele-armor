# 可乐破甲 · macOS 版（kele-armor 1.3.0）

同一份插件，Windows / macOS / Linux 通用。1.3.0 把「DSH 装在哪」从写死的 Windows 路径里拆出来，
macOS 的 `.app` 包、`app.asar`、Homebrew / nvm 的 node、`~/Library/Application Support` 全部能自己认出来。

装完之后 DSH 认得的证据有三条，任一条成立即生效：

1. 输入框上方出现绿色状态条「可乐破甲已激活」；
2. 模型能调到 `kele_profile` / `kele_health`；
3. `kele_health` 返回 `version: "1.3.0"` 且 `checks[].name` 里有 `platform`（darwin/arm64）。

---

## 一、装（三选一）

### 1. 双击（推荐）

把整个文件夹放到任意位置（**不要只复制单个文件**，`prompts/`、`scripts/` 都要在），然后：

```
双击 install.command
```

第一次打开如果被 Gatekeeper 拦下：右键 → 打开 → 再点「打开」。或者在终端里先清一次隔离属性：

```bash
xattr -dr com.apple.quarantine "/路径/kele-armor"
chmod +x install.command uninstall.command install.sh uninstall.sh
```

### 2. 终端

```bash
cd /路径/kele-armor
./install.sh
```

指定隔离实例或别的数据目录：

```bash
./install.sh --home "$HOME/.dsh-rc"
./install.sh --profile desktop
./install.sh --dry-run          # 只看计划，不落盘
```

### 3. 直接 node（装完 DSH 自带运行时也能跑）

```bash
node install.mjs
```

三种入口最后都走 `install.mjs`，行为完全一致。

装完**完全退出 DSH（⌘Q）再打开**，新建会话即生效。热加载有时会滞后一拍，⌘Q 是最稳的。

> **不碰客户端本体**：安装器只写两个地方——`<DSH_HOME>/plugins/kele-armor` 和 profile 的
> `package.json` / `cordis.patch.yml`。`DeepSeek Harness.app`、`Contents/Resources`、`app.asar`
> 一个字节都不写（`--host-patch` 显式打开才会试，macOS 上仍然跳过）。覆盖前先整目录备份，
> 回滚一条命令（见第六节）。

---

## 二、macOS 上到底改了什么

| 位置 | 1.2.0（Windows 假设） | 1.3.0（macOS 端口） |
| --- | --- | --- |
| DSH 应用定位 | `%LOCALAPPDATA%\Programs\...` | `/Applications/DeepSeek Harness.app`、`~/Applications/...`，再用 `mdfind` 兜底 |
| 宿主提示词包 | 只在磁盘上找 `node_modules/@deepseek-ai/dsh-system-prompt` | 先找磁盘，再**解析 `app.asar` 头**（Electron pickle 格式）确认包在不在 |
| 宿主补丁 | 默认直接改宿主文件 | 1.3.0 起**默认只读**（所有平台）：identity 由 profile 的 `includeHarnessIdentity: false` 抑制，`--host-patch` 才写。macOS 上即使显式打开也跳过——`.app` 是签名包，改 `Contents/Resources` 会让 codesign 失效、系统报「已损坏」 |
| PATH 拆分 | 写死 `;` | `path.delimiter`（darwin 是 `:`） |
| DSH_HOME | `~/.dsh` | `--home` > `$DSH_HOME` > 带 `profiles/` 标记的候选（含 `~/Library/Application Support/DeepSeek Harness`）> `~/.dsh` |
| node 发现 | `where node` | PATH → `/opt/homebrew/bin/node`（Apple Silicon）→ `/usr/local/bin/node`（Intel）→ volta → DSH 自带 Electron（`ELECTRON_RUN_AS_NODE=1`） |
| 脚本执行位 | 无 | 安装时 `chmod 755` 四个脚本 + `xattr -dr com.apple.quarantine` |
| 诊断 | 无 | `node scripts/mac-doctor.mjs` |

宿主侧加载方式没变：`<DSH_HOME>/profiles/<profile>/package.json` 里登记 `dependencies["kele-armor"]`
和 `dsh.profile.bundles`，`node_modules/kele-armor` 指向 `<DSH_HOME>/plugins/kele-armor`。
DSH 用 cordis 加载器读 `main: ./index.js`，和平台无关。

---

## 三、验（三层，越靠后越硬）

```bash
# 第 1 层：装对了吗（只读）
node verify.mjs

# 第 2 层：macOS 环境体检（.app / asar / profile / 执行位）
node scripts/mac-doctor.mjs

# 第 3 层：插件本体能不能加载（mock ctx，不启动 DSH）
node scripts/smoke-portable.mjs
node --test scripts/verify_plugin.mjs
```

第 4 层是模型侧：新会话里说一句「调用 kele_health」，返回里应有：

```json
{ "version": "1.3.0",
  "checks": [ ... { "name": "platform", "detail": "darwin/arm64 · node v22.x · app 0.x.x · DSH_HOME /Users/you/.dsh" } ],
  "platform": { "platform": "darwin", "macApp": { "bundle": "/Applications/DeepSeek Harness.app", "version": "..." }, "asar": [".../Contents/Resources/app.asar"] } }
```

`hostPatch` 那一条在 macOS 上会是 `info: true`、`patched: null`——**这是正常的**，
打包版的提示词包在 asar 里（实测路径 `dsh/node_modules/@deepseek-ai/dsh-system-prompt/lib/index.js`），
磁盘上没有可写文件；identity 是否真的被抑制看 `identityLeak`。

### 验证边界（哪些是真跑过的，哪些没有）

已实测：

- 用本机真实的 **182MB `app.asar`** 验证头部解析与条目定位，命中 `dsh/node_modules/...`；
- 只读头部（不整包读入），50MB 稀疏 asar 上 <200ms；
- 在 Windows 上伪造完整 macOS 目录树（`.app` + `Info.plist` + asar + `~/Library/Application Support`），
  跑通安装 / 体检 / 回滚全链路；
- 插件本体 `import` 实测（mac-doctor 会做），24 个单测 + 冒烟测试全绿；
- bash 语法检查（macOS 自带 bash 3.2 兼容写法：无 `mapfile`、无关联数组）。

没有真机跑过的部分（诚实标注）：

- macOS 上的 GUI 启动、状态条渲染（依赖 DSH 客户端本身，插件侧是同一份 `client.js`）；
- Gatekeeper 首次打开 `.command` 的实际弹窗文案（各系统版本不同）；
- Homebrew / nvm 多版本 node 共存时的选择顺序（按路径优先级写死，未逐版本验证）。

已知限制：**插件跑在 Electron 主进程里时，`fs` 被 Electron 的 asar 补丁接管**，
读 `app.asar` 本体拿不到头部，所以 `kele_health` 里 `hostPrompt.inAsar` 会是空、
`unreadable` 里会列出那个 asar——这是运行时限制，不是安装故障；安装器和 `mac-doctor`
（独立 node 进程）能正常解析。identity 是否真的被抑制，始终看 `identityLeak`。

---

## 四、排错

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| 双击 `install.command` 没反应 / 一闪而过 | 没有执行位或带 quarantine | `chmod +x *.command *.sh` + `xattr -dr com.apple.quarantine .` |
| `[x] 没找到 node，也没找到 DeepSeek Harness` | Finder 的 PATH 里没有 node | `brew install node`，或把 DSH 放到 `/Applications`（脚本会用它的 Electron 当 node） |
| 装完状态条不出现 | DSH 还在用旧进程 | ⌘Q 完全退出再开；确认装的是同一个 `DSH_HOME`（`--home`） |
| `mac-doctor` 报「插件目录 缺」 | 装到了另一个数据目录 | `node scripts/mac-doctor.mjs --home /正确的/.dsh` |
| `mac-doctor` 报「缺执行位」 | 从 ZIP 解压后权限丢了 | `chmod +x *.command *.sh` |
| `hostPatch` 一直 `patched: null` | 正常：打包版在 asar 里 | 看 `identityLeak` 是否为 `absent` |
| 多开 DSH 互相打架 | 两个实例共用 `~/.dsh` | 各用各的：`./install.sh --home "$HOME/.dsh-rc"`，并给第二个实例设 `DSH_HOME` |
| 想回到 1.2.0 | 安装器留了整目录备份 | `rm -rf ~/.dsh/plugins/kele-armor && mv ~/.dsh/plugins/kele-armor.bak-<时间戳> ~/.dsh/plugins/kele-armor` |

---

## 五、卸载

```bash
./uninstall.sh            # 从 profile 摘掉，保留插件目录
./uninstall.sh --purge    # 连目录一起删
```

或双击 `uninstall.command`。卸载后 ⌘Q 重启 DSH。

macOS 上 `--restore-host` 是空操作：安装器从没往 `.app` 里写过东西，没有备份可还原。

---

## 六、回滚（一条命令）

安装器覆盖前会把整个插件目录改名成 `kele-armor.bak-<时间戳>`，回滚脚本把它换回来：

```bash
node scripts/rollback.mjs --list     # 看有哪些备份
node scripts/rollback.mjs            # 回到最近一个备份
node scripts/rollback.mjs --dry-run  # 只看计划
```

回滚时当前版本会被留存成 `kele-armor.rollback-<时间戳>`，所以回滚本身也能再回滚。
脚本只动 `<DSH_HOME>/plugins` 下的目录和 profile 的 `cordis.patch.yml` 注释，
**不碰 DSH 客户端本体**（`.app` / `resources` / `app.asar`）。

也可以手动来：

```bash
rm -rf ~/.dsh/plugins/kele-armor
mv ~/.dsh/plugins/kele-armor.bak-<时间戳> ~/.dsh/plugins/kele-armor
```

---

## 七、这次审计修掉的问题（1.3.0）

三路独立复核（平台层 / 安装器与脚本 / 测试有效性）加本机真实 `app.asar` 实测，确认并修掉：

1. **asar 内路径漏了 `dsh/` 段**（P1）：真实布局是 `dsh/node_modules/@deepseek-ai/dsh-system-prompt/lib/index.js`，原来的候选是 `app/dsh/...`，打包版永远显示「宿主提示词包没装」。
2. **asar 头部全量读**（P1）：桌面版 `app.asar` 182MB，原来每次体检整个读进内存；改成只读头部 + 进程内缓存，50MB 稀疏文件 <200ms。
3. **大小写重复探测**（P2）：`resources` 与 `Resources` 在默认 APFS / NTFS 上是同一个目录，现在用 realpath 去重。
4. **`KELE_APP_ROOTS` 切分错误**（P1，测试假绿来源）：按模拟平台用 `:` 切分，Windows 盘符 `C:\` 会被切成两段；改成按宿主分隔符切。
5. **复制失败后旧版本消失**（P0）：安装器先把旧目录改名成 `.bak-*` 再复制，复制一失败插件目录就没了；现在失败会自动把旧版本换回来。
6. **同版本重装无条件覆盖**（P1）：现在同版本且上次自检通过就跳过复制，`--force` 才强制重装——少写盘就少扰动运行中的客户端。
7. **`--dry-run` 会真的建 DSH_HOME**（P2）：已加守卫。
8. **在已安装目录里跑安装器时跳过 macOS 收尾**（P1）：执行位/quarantine 现在照样处理。
9. **回滚的 `--to` 永远找不到目标**（P1）：候选只收 `.bak-*`，却提示可以填 `.rollback-*`；现在两种都认，并且能在「回滚中途被杀」后自愈。
10. **`set -u` 下 `$HOME` 未设置直接 abort**（P2）；**Electron 兜底**现在排在 DSH 自带 node 之后（签名包可能关了 RunAsNode fuse）；非 TTY 下 `read` 不再吞退出码。
11. **宿主补丁默认只读后健康检查误报**（P1）：`patched:false` 会被当成「被客户端升级打回去了」；现在按 `writable` / `readOnlyReason` 区分「没打」与「被打回」。

---

## 八、文件清单（macOS 相关）

| 文件 | 作用 |
| --- | --- |
| `platform.mjs` | 跨平台解析层：DSH_HOME / .app / resources / asar / node 运行时。零依赖，可单测 |
| `install.command` / `uninstall.command` | Finder 双击入口（bash，`read -n 1` 停住窗口） |
| `install.sh` / `uninstall.sh` | 终端入口，bash 3.2 兼容（macOS 自带 bash 就是 3.2，不能用 `mapfile`） |
| `scripts/mac-doctor.mjs` | macOS 体检，`--json` 可进 CI |
| `scripts/rollback.mjs` | 一键回滚到上一个版本，当前版本自动留存 |
| `scripts/verify-macos.mjs` | 在非 Mac 机器上伪造 macOS 目录树做回归（.app / asar / Application Support / 签名保护） |

`scripts/verify-macos.mjs` 是这次端口的验收脚本：它用 `KELE_PLATFORM=darwin` + `KELE_HOME` +
`KELE_APP_ROOTS` 造一棵假 Mac 树，真实写一个 asar（pickle 布局），然后断言定位、解析、安装、体检全链路。
在一台 Windows 机器上就能跑，不需要真的 Mac。
