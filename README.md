# 可乐破甲（kele-armor）1.4.0

DSH 提示词内核注入插件。同一份包，Windows / macOS / Linux 通用。

- **macOS**：看 [README-MACOS.md](README-MACOS.md)。双击 `install.command`，或 `./install.sh`。
- **Windows**：双击 `install.cmd`，或 `powershell -ExecutionPolicy Bypass -File install.ps1`。
- **Linux**：`./install.sh`。

装完完全退出 DSH 再打开。验证：

```bash
node verify.mjs                  # 安装完整性
node scripts/mac-doctor.mjs      # macOS 环境体检（其它平台也能跑，只是信息项不同）
node --test scripts/verify_plugin.mjs
node scripts/verify-macos.mjs    # macOS 目录形状回归（不需要真 Mac）
```

1.4.0 的改动集中在 `platform.mjs`：把 DSH 应用位置、`app.asar`、`DSH_HOME`、node 运行时的探测
从写死的 Windows 路径里拆出来，macOS 的 `.app` 与签名包保护（不写 `Contents/Resources`）由它负责。
插件本体（注入段、判拒投影、工具）没有行为变化。

许可证：CC-BY-NC-SA-4.0，见 [LICENSE](LICENSE)。
