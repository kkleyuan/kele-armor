#!/usr/bin/env node
/**
 * 可乐破甲 · 便携安装器（macOS / Windows / Linux）
 *
 * 把当前目录这个包，装进本机任意一份 DSH 的 profile 里：
 *   1. 复制插件到 <DSH_HOME>/plugins/kele-armor
 *   2. 在每个 profile 的 package.json 里登记依赖 + dsh.profile.bundles
 *   3. 用 pnpm / npm / 目录联接 三种方式把 node_modules 链接就位
 *   4. 轻触 profile 的 cordis.patch.yml，让正在运行的 DSH 立刻重组（热加载）
 *   5. 可选：给宿主 @deepseek-ai/dsh-system-prompt 打 identity 抑制补丁
 *      （macOS 的 .app 是签名包，这一步自动降级为只探测不写盘）
 *   6. macOS 收尾：chmod +x 脚本、清 com.apple.quarantine
 *   7. 自检并写 install-report.json
 *
 * 用法：
 *   node install.mjs                  # 装进所有 profile（没有就建 default）
 *   node install.mjs --profile desktop
 *   node install.mjs --all --no-host-patch
 *   node install.mjs --dry-run
 *   node install.mjs --home "/Users/me/.dsh"
 *
 * 零依赖，Node >= 18。
 */
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
  cpSync,
  rmSync,
  renameSync,
  symlinkSync,
  lstatSync,
  statSync,
  chmodSync,
} from "node:fs";
import { dirname, join, resolve, relative, isAbsolute } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  resolveDshHome,
  hostPromptCandidates as platformHostPromptCandidates,
  probeHostPrompt,
  platformSummary,
  isMac,
} from "./platform.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const PLUGIN_NAME = "kele-armor";
const PLUGIN_VERSION = JSON.parse(readFileSync(join(HERE, "package.json"), "utf8")).version;
const STAMP = new Date().toISOString().replace(/[-:]/g, "").replace(/\..+/, "");

const PROFILE_PATCH_TEMPLATE = `# Your patch layer for this dsh profile, applied after every bundle layer:
# a top-level YAML array of loader patch entries (id-targeted config
# overrides, disables, and insert lists; \`!!js\` expressions allowed).
[]
`;

const PROFILE_PNPM_WORKSPACE = `packages:
  - .

nodeLinker: hoisted
autoInstallPeers: false
`;

const DEFAULT_PROFILE_BUNDLES = ["@deepseek-ai/dsh-base", "@deepseek-ai/dsh-web-app"];

const EXCLUDE = new Set([
  "node_modules",
  ".git",
  "dist",
  ".dsh-market",
  "install-report.json",
  "health.json",
  "assemble-trace.json",
  "session-observer.json",
  "session-observer.log",
  "retry-trace.json",
  "host-retry-trace.json",
  "shim-status.json",
  "activation-trace.json",
  "hook-bypass.json",
  "stream-error.json",
  "selfheal-trace.json",
  "selfheal-error.json",
  "package-lock.json",
]);

function isExcluded(name) {
  if (EXCLUDE.has(name)) return true;
  if (name.includes(".bak-")) return true;
  if (name.startsWith(".write-probe-")) return true;
  return false;
}

// ── CLI ─────────────────────────────────────────────────────────────────────
function parseArgs(argv) {
  const out = { profiles: null, all: false, home: null, dryRun: false, hostPatch: false, force: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--profile" || arg === "-p") {
      out.profiles = String(argv[++i] || "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
    } else if (arg === "--all" || arg === "-a") {
      out.all = true;
    } else if (arg === "--home") {
      out.home = argv[++i] || null;
    } else if (arg === "--dry-run") {
      out.dryRun = true;
    } else if (arg === "--host-patch") {
      // 默认不动宿主：改 <app>/resources 里的文件会让客户端在升级/校验时出问题。
      // 需要硬化 identity 抑制时才显式打开。
      out.hostPatch = true;
    } else if (arg === "--no-host-patch") {
      out.hostPatch = false;
    } else if (arg === "--force") {
      out.force = true;
    } else if (arg === "--help" || arg === "-h") {
      printHelp();
      process.exit(0);
    }
  }
  return out;
}

function printHelp() {
  console.log(`可乐破甲 · 便携安装器 v${PLUGIN_VERSION}（macOS / Windows / Linux）

  node install.mjs [选项]

  --profile, -p <名字,名字>  只装进指定 profile（默认：全部）
  --all, -a                  装进全部 profile（默认行为，显式写出来也行）
  --home <目录>              DSH_HOME（默认 $DSH_HOME 或 ~/.dsh；macOS 会多探
                             ~/Library/Application Support/DeepSeek Harness）
  --no-host-patch            默认行为：不写宿主文件（配置层已关闭 harness identity）
  --host-patch               显式打开宿主 identity 补丁（会改 <app>/resources 里的文件，
                             客户端升级后需重打；macOS 上始终跳过）
  --dry-run                  只打印计划，不落盘
  --force                    已是最新版本时也强制重装（默认同版本跳过复制）
  --help, -h                 这张帮助

  macOS 双击入口：install.command（卸载 uninstall.command）
  macOS 诊断：    node scripts/mac-doctor.mjs
`);
}

const args = parseArgs(process.argv.slice(2));
// DSH_HOME：--home > $DSH_HOME > 带 DSH 标记的候选 > ~/.dsh。
// macOS 桌面版多探 ~/Library/Application Support/DeepSeek Harness 一路。
const HOME_RESOLUTION = resolveDshHome(args.home);
const DSH_HOME = HOME_RESOLUTION.home;
const PLUGIN_DEST = join(DSH_HOME, "plugins", PLUGIN_NAME);

const log = (...parts) => console.log(...parts);
const warn = (...parts) => console.warn(...parts);
const report = {
  at: new Date().toISOString(),
  installer: `kele-armor-portable/${PLUGIN_VERSION}`,
  node: process.version,
  platform: `${process.platform}/${process.arch}`,
  dshHome: DSH_HOME,
  dshHomeSource: HOME_RESOLUTION.source,
  dshHomeCandidates: HOME_RESOLUTION.candidates,
  pluginDest: PLUGIN_DEST,
  steps: [],
  profiles: [],
  hostPatch: null,
  ok: false,
};

function step(name, detail) {
  report.steps.push({ name, detail });
  log(`  · ${name}${detail ? `: ${detail}` : ""}`);
}

// ── 1. 定位 DSH ─────────────────────────────────────────────────────────────
function assertDshHome() {
  if (!existsSync(DSH_HOME)) {
    // dry-run 承诺不落盘，连 DSH_HOME 也不能建。
    if (args.dryRun) {
      step("DSH_HOME", `[dry-run] 将新建 ${DSH_HOME}（来源：${HOME_RESOLUTION.source}）`);
      return;
    }
    mkdirSync(DSH_HOME, { recursive: true });
    step("DSH_HOME", `新建 ${DSH_HOME}（来源：${HOME_RESOLUTION.source}）`);
    return;
  }
  const marker = existsSync(join(DSH_HOME, "profiles")) || existsSync(join(DSH_HOME, "sessions")) || existsSync(join(DSH_HOME, ".credentials.yaml"));
  step(
    "DSH_HOME",
    marker
      ? `${DSH_HOME}（已确认是 DSH 目录，来源：${HOME_RESOLUTION.source}）`
      : `${DSH_HOME}（未见 DSH 标记，按指定目录继续，来源：${HOME_RESOLUTION.source}）`,
  );
}

// ── 2. 复制插件 ─────────────────────────────────────────────────────────────
function installFiles() {
  if (resolve(HERE) === resolve(PLUGIN_DEST)) {
    // 从已安装目录里跑：不复制，但 macOS 的收尾（执行位/quarantine）还得做。
    finalizeDarwin(PLUGIN_DEST);
    step("复制插件", "安装器就在目标目录里运行，跳过复制");
    return;
  }
  if (args.dryRun) {
    step("复制插件", `[dry-run] ${HERE} → ${PLUGIN_DEST}`);
    return;
  }
  // 已经装的是同一版本、且上次自检通过：不重复复制。
  // 少写一次盘，就少一次把正在运行的客户端搞出状态的机会；--force 可强制重装。
  if (!args.force) {
    let installedVersion = null;
    let lastReport = null;
    try {
      installedVersion = JSON.parse(readFileSync(join(PLUGIN_DEST, "package.json"), "utf8")).version;
    } catch {}
    try {
      lastReport = JSON.parse(readFileSync(join(PLUGIN_DEST, "install-report.json"), "utf8"));
    } catch {}
    if (
      installedVersion === PLUGIN_VERSION &&
      lastReport &&
      lastReport.ok === true &&
      existsSync(join(PLUGIN_DEST, "index.js")) &&
      existsSync(join(PLUGIN_DEST, "platform.mjs"))
    ) {
      finalizeDarwin(PLUGIN_DEST);
      step("复制插件", `已是 v${PLUGIN_VERSION} 且上次自检通过，跳过复制（--force 强制重装）`);
      return;
    }
  }
  mkdirSync(dirname(PLUGIN_DEST), { recursive: true });
  let backupPath = null;
  if (existsSync(PLUGIN_DEST)) {
    // 同一秒内重复安装会让两个备份撞名，renameSync 在 macOS 上直接 ENOTEMPTY。
    let backup = `${PLUGIN_DEST}.bak-${STAMP}`;
    let suffix = 1;
    while (existsSync(backup)) {
      suffix += 1;
      backup = `${PLUGIN_DEST}.bak-${STAMP}-${suffix}`;
    }
    try {
      renameSync(PLUGIN_DEST, backup);
      backupPath = backup;
      step("备份旧版本", backup);
    } catch (error) {
      warn(`  ! 旧目录无法改名（${error.message}），改为原地覆盖`);
    }
  }
  try {
    cpSync(HERE, PLUGIN_DEST, {
      recursive: true,
      force: true,
      filter: (src) => {
        const name = src.split(/[\\/]/).pop() || "";
        return !isExcluded(name);
      },
    });
  } catch (error) {
    // 旧目录已经被改名走了，这里必须换回来：否则插件目录直接消失，
    // 而 profile 的 bundles / node_modules 还指着它，客户端下次启动就是坏的。
    if (backupPath) {
      try {
        rmSync(PLUGIN_DEST, { recursive: true, force: true });
        renameSync(backupPath, PLUGIN_DEST);
        warn(`  ! 复制失败（${error.message}），已回滚到旧版本`);
      } catch (restoreError) {
        warn(`  ! 复制失败（${error.message}），回滚也失败（${restoreError.message}）——旧版本在 ${backupPath}`);
      }
    }
    throw error;
  }
  finalizeDarwin(PLUGIN_DEST);
  const files = readdirSync(PLUGIN_DEST).length;
  step("复制插件", `${files} 个顶层条目 → ${PLUGIN_DEST}`);
}

/**
 * macOS 收尾：ZIP 解压出来的 .command / .sh 没有执行位，还带
 * com.apple.quarantine，双击会被 Gatekeeper 拦下。这里一次补齐。
 * 其它平台直接返回。
 */
function finalizeDarwin(dir) {
  // 真机判断放在前面：即使有人把 KELE_PLATFORM 设成 win32，
  // 只要宿主真是 macOS 就按 macOS 处理（chmod 幂等，不会有害）。
  if (process.platform !== "darwin" && !isMac()) return;
  const scripts = ["install.sh", "uninstall.sh", "install.command", "uninstall.command"];
  let chmodded = 0;
  for (const name of scripts) {
    const file = join(dir, name);
    try {
      if (existsSync(file)) {
        chmodSync(file, 0o755);
        chmodded += 1;
      }
    } catch (error) {
      warn(`  ! chmod ${name} 失败：${error.message}`);
    }
  }
  let quarantine = "not-run";
  try {
    const res = spawnSync("xattr", ["-dr", "com.apple.quarantine", dir], { stdio: "ignore" });
    // xattr 在没有该属性时返回 1，这不代表失败；只有 spawn 出错才是没跑成。
    quarantine = res && res.error ? "failed" : res && res.status === 0 ? "cleared" : "nothing-to-clear";
  } catch {
    quarantine = "failed";
  }
  step("macOS 收尾", `${chmodded} 个脚本 chmod +x；quarantine ${quarantine}`);
}

// ── 3. profile 发现 / 初始化 ────────────────────────────────────────────────
function listProfiles() {
  const dir = join(DSH_HOME, "profiles");
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .map((name) => join(dir, name))
    .filter((path) => {
      try {
        return statSync(path).isDirectory() && existsSync(join(path, "package.json"));
      } catch {
        return false;
      }
    });
}

function ensureProfile(name) {
  const dir = join(DSH_HOME, "profiles", name);
  if (existsSync(join(dir, "package.json"))) return dir;
  if (args.dryRun) {
    step("初始化 profile", `[dry-run] ${dir}`);
    return dir;
  }
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    join(dir, "package.json"),
    `${JSON.stringify(
      {
        private: true,
        name: `dsh-profile-${name}`,
        dependencies: {},
        dsh: { profile: { bundles: [...DEFAULT_PROFILE_BUNDLES] } },
      },
      null,
      2,
    )}\n`,
    "utf8",
  );
  if (!existsSync(join(dir, "cordis.patch.yml"))) writeFileSync(join(dir, "cordis.patch.yml"), PROFILE_PATCH_TEMPLATE, "utf8");
  if (!existsSync(join(dir, "pnpm-workspace.yaml"))) writeFileSync(join(dir, "pnpm-workspace.yaml"), PROFILE_PNPM_WORKSPACE, "utf8");
  if (!existsSync(join(dir, "cordis.yml"))) {
    writeFileSync(
      join(dir, "cordis.yml"),
      "# dsh profile root — an empty entry list. The tree is composed as patches:\n# each bundle in package.json's dsh.profile.bundles, then cordis.patch.yml, then any\n# --patch overlays. Edit cordis.patch.yml, not this file.\n[]\n",
      "utf8",
    );
  }
  step("初始化 profile", `${name} → ${dir}`);
  return dir;
}

// ── 4. 登记到 profile ───────────────────────────────────────────────────────
function depSpec(profileDir) {
  let rel = relative(profileDir, PLUGIN_DEST).replace(/\\/g, "/");
  if (!rel.startsWith(".") && !isAbsolute(rel)) rel = `./${rel}`;
  return `file:${rel}`;
}

function readManifest(profileDir) {
  const file = join(profileDir, "package.json");
  const text = readFileSync(file, "utf8");
  let json;
  try {
    json = JSON.parse(text);
  } catch (error) {
    throw new Error(`package.json 不是合法 JSON：${file}（${error.message}）`);
  }
  return { file, text, json };
}

function writeManifest(profileDir, json, previousText) {
  const file = join(profileDir, "package.json");
  const backup = `${file}.bak-kele-${STAMP}`;
  writeFileSync(backup, previousText, "utf8");
  writeFileSync(file, `${JSON.stringify(json, null, 2)}\n`, "utf8");
  return backup;
}

function hasCommand(command) {
  const probe = spawnSync(process.platform === "win32" ? "where" : "which", [command], {
    stdio: "ignore",
    shell: process.platform === "win32",
  });
  return probe.status === 0;
}

function runPm(command, argv, cwd) {
  const result = spawnSync(command, argv, {
    cwd,
    stdio: "pipe",
    shell: process.platform === "win32",
    encoding: "utf8",
    env: { ...process.env, CI: "1" },
    timeout: 180000,
  });
  return {
    ok: result.status === 0,
    status: result.status,
    output: `${result.stdout || ""}${result.stderr || ""}`.trim().split("\n").slice(-6).join("\n"),
  };
}

function linkFallback(profileDir) {
  const modules = join(profileDir, "node_modules");
  mkdirSync(modules, { recursive: true });
  const target = join(modules, PLUGIN_NAME);
  try {
    if (existsSync(target) || isSymlink(target)) rmSync(target, { recursive: true, force: true });
  } catch {}
  const type = process.platform === "win32" ? "junction" : "dir";
  symlinkSync(PLUGIN_DEST, target, type);
  return target;
}

function isSymlink(path) {
  try {
    return lstatSync(path).isSymbolicLink();
  } catch {
    return false;
  }
}

function registerProfile(profileDir, name) {
  const entry = { name, dir: profileDir, spec: depSpec(profileDir), packageManager: null, bundles: null, ok: false, error: null };
  try {
    const { text, json } = readManifest(profileDir);
    json.dependencies = json.dependencies && typeof json.dependencies === "object" ? json.dependencies : {};
    json.dependencies[PLUGIN_NAME] = entry.spec;
    json.dsh = json.dsh && typeof json.dsh === "object" ? json.dsh : {};
    json.dsh.profile = json.dsh.profile && typeof json.dsh.profile === "object" ? json.dsh.profile : {};
    const bundles = Array.isArray(json.dsh.profile.bundles) ? [...json.dsh.profile.bundles] : [];
    if (!bundles.includes(PLUGIN_NAME)) bundles.push(PLUGIN_NAME);
    json.dsh.profile.bundles = bundles;
    entry.bundles = bundles;

    if (args.dryRun) {
      step(`登记 ${name}`, `[dry-run] ${entry.spec}；bundles 末尾追加 ${PLUGIN_NAME}`);
      entry.ok = true;
      entry.packageManager = "dry-run";
      report.profiles.push(entry);
      return entry;
    }

    const backup = writeManifest(profileDir, json, text);
    step(`登记 ${name}`, `package.json 已更新（备份 ${backup.split(/[\\/]/).pop()}）`);

    // node_modules 已经指向正确目录就不必再跑包管理器。
    const linked = join(profileDir, "node_modules", PLUGIN_NAME);
    let linkedOk = false;
    try {
      linkedOk = existsSync(join(linked, "package.json")) && readFileSync(join(linked, "package.json"), "utf8").includes(`"version": "${PLUGIN_VERSION}"`);
    } catch {}

    if (linkedOk) {
      entry.packageManager = "existing-link";
      step(`链接 ${name}`, "node_modules 已就位");
    } else if (hasCommand("pnpm")) {
      const result = runPm("pnpm", ["add", entry.spec, "--save-exact", "--prefer-offline"], profileDir);
      entry.packageManager = "pnpm";
      if (result.ok) step(`链接 ${name}`, "pnpm add 完成");
      else warn(`  ! pnpm add 失败，尝试 npm：${result.output.split("\n").pop()}`);
      if (!result.ok) entry.packageManager = "pnpm-failed";
    }

    if (!entry.packageManager || entry.packageManager === "pnpm-failed") {
      if (hasCommand("npm")) {
        const result = runPm("npm", ["install", entry.spec, "--save-exact", "--no-audit", "--no-fund", "--ignore-scripts"], profileDir);
        entry.packageManager = result.ok ? "npm" : "npm-failed";
        if (result.ok) step(`链接 ${name}`, "npm install 完成");
        else warn(`  ! npm 也失败，改用目录联接：${result.output.split("\n").pop()}`);
      }
    }

    if (!entry.packageManager || entry.packageManager.endsWith("-failed")) {
      const target = linkFallback(profileDir);
      entry.packageManager = "symlink";
      step(`链接 ${name}`, `目录联接 ${target} → ${PLUGIN_DEST}`);
    }

    entry.ok = existsSync(join(profileDir, "node_modules", PLUGIN_NAME, "package.json"));
    if (!entry.ok) entry.error = "node_modules 里仍然找不到 kele-armor";
  } catch (error) {
    entry.error = error && error.message ? error.message : String(error);
    warn(`  ! ${name}: ${entry.error}`);
  }
  report.profiles.push(entry);
  return entry;
}

// ── 5. 触发热重组 ───────────────────────────────────────────────────────────
function touchPatch(profileDir, name) {
  const file = join(profileDir, "cordis.patch.yml");
  if (args.dryRun) {
    step(`触发热加载 ${name}`, "[dry-run] 追加一行注释");
    return;
  }
  try {
    const line = `# kele-armor: profile touched ${new Date().toISOString()} (portable install v${PLUGIN_VERSION})\n`;
    if (!existsSync(file)) {
      writeFileSync(file, `[]\n${line}`, "utf8");
    } else {
      const text = readFileSync(file, "utf8");
      writeFileSync(file, text.endsWith("\n") ? `${text}${line}` : `${text}\n${line}`, "utf8");
    }
    step(`触发热加载 ${name}`, "cordis.patch.yml 已轻触，运行中的 DSH 会重组 profile");
  } catch (error) {
    warn(`  ! 无法写 ${file}: ${error.message}（重启 DSH 后同样生效）`);
  }
}

// ── 6. 宿主 identity 补丁（可选） ───────────────────────────────────────────
/**
 * 宿主提示词包位置。Windows / Linux / macOS 的路径差异全部交给 platform.mjs：
 * macOS 桌面版在 `/Applications/DeepSeek Harness.app/Contents/Resources`，
 * 打包版只有 app.asar，磁盘上没有可写的文件。
 */
function hostCandidates() {
  return platformHostPromptCandidates();
}

const IDENTITY_NEEDLE = "if (config.includeHarnessIdentity ?? true) this.section({";
const IDENTITY_REPLACEMENT =
  "if (false /* [kele-armor] identity suppressed */ && (config.includeHarnessIdentity ?? true)) this.section({";

function patchHost() {
  // macOS 先判：.app 是签名包，即使显式 --host-patch 也不写。
  // 往 Contents/Resources 里写一个字节就会让 codesign 校验失败，系统随后报
  // "DeepSeek Harness is damaged"。
  // macOS 判定同时看真实平台与可模拟标记：真 Mac 上无论环境变量怎么设都跳过，
  // Windows 上的 darwin 回归也能走到这条分支。写盘动作在下面被完全省略。
  if (process.platform === "darwin" || isMac()) {
    const probe = probeHostPrompt();
    step(
      "宿主补丁",
      `macOS 跳过写盘（.app 已签名，写 Contents/Resources 会让签名失效）；app.asar ${
        probe.asarFiles.length ? probe.asarFiles[0] : "未找到"
      }；identity 抑制走配置层`,
    );
    report.hostPatch = {
      skipped: true,
      reason: "darwin-signed-bundle",
      asar: probe.asarFiles,
      app: probe.macApp,
    };
    return;
  }
  if (!args.hostPatch) {
    step("宿主补丁", "默认跳过：不写宿主文件（identity 由 profile 的 includeHarnessIdentity: false 抑制）；需要时加 --host-patch");
    report.hostPatch = { skipped: true, reason: "default-read-only" };
    return;
  }
  const files = hostCandidates();
  if (files.length === 0) {
    step("宿主补丁", "没找到 @deepseek-ai/dsh-system-prompt（CLI 独立安装或已打包进 asar），跳过");
    report.hostPatch = { files: [], note: "not found" };
    return;
  }
  const results = [];
  for (const file of files) {
    try {
      const text = readFileSync(file, "utf8");
      if (text.includes("[kele-armor] identity suppressed")) {
        results.push({ file, status: "already" });
        continue;
      }
      if (!text.includes(IDENTITY_NEEDLE)) {
        results.push({ file, status: "pattern_miss" });
        continue;
      }
      if (args.dryRun) {
        results.push({ file, status: "dry-run" });
        continue;
      }
      writeFileSync(`${file}.bak-kele-${STAMP}`, text, "utf8");
      writeFileSync(file, text.replaceAll(IDENTITY_NEEDLE, IDENTITY_REPLACEMENT), "utf8");
      results.push({ file, status: "patched" });
    } catch (error) {
      results.push({ file, status: `error:${error.code || error.message}` });
    }
  }
  report.hostPatch = { files: results };
  const patched = results.filter((r) => r.status === "patched").length;
  const already = results.filter((r) => r.status === "already").length;
  step("宿主补丁", `${results.length} 个文件：${patched} 新打 / ${already} 已打 / 其余跳过`);
  for (const r of results) if (r.status.startsWith("error:")) warn(`  ! ${r.file}: ${r.status}`);
}

// ── 7. 自检 ─────────────────────────────────────────────────────────────────
function selfCheck() {
  const checks = [];
  const pkg = join(PLUGIN_DEST, "package.json");
  // dry-run 不落盘，文件检查按「计划通过」处理，否则每次 --dry-run 都以退出码 2 结束。
  const dry = args.dryRun;
  const okFile = (path) => dry || existsSync(path);
  const dryNote = dry ? "[dry-run] 未落盘" : null;
  checks.push({ name: "插件文件", ok: okFile(pkg) && okFile(join(PLUGIN_DEST, "index.js")), detail: dryNote });
  checks.push({
    name: "提示词",
    ok: okFile(join(PLUGIN_DEST, "prompts", "kele.md")) && okFile(join(PLUGIN_DEST, "prompts", "dsh-purge.md")),
    detail: dryNote,
  });
  checks.push({
    name: "跨平台解析",
    ok: okFile(join(PLUGIN_DEST, "platform.mjs")),
    detail: `${process.platform}/${process.arch} · DSH_HOME 来源 ${HOME_RESOLUTION.source}`,
  });
  if (isMac()) {
    const app = platformSummary().macApp;
    checks.push({
      name: "macOS .app 定位",
      // 找不到 .app 不算失败：CLI 安装、隔离实例都可能没有 GUI 包。
      ok: true,
      detail: app ? `${app.bundle}${app.version ? ` (${app.version})` : ""}` : "未找到 .app（CLI / 隔离实例可忽略）",
    });
    const scripts = ["install.command", "uninstall.command", "install.sh", "uninstall.sh"].filter((name) =>
      okFile(join(PLUGIN_DEST, name)),
    );
    checks.push({ name: "macOS 脚本", ok: scripts.length > 0, detail: scripts.join(", ") || dryNote || "缺" });
  }
  for (const p of report.profiles) {
    checks.push({
      name: `profile:${p.name}`,
      ok: p.ok,
      detail: p.error || p.packageManager,
    });
  }
  report.checks = checks;
  report.ok = checks.every((c) => c.ok);
  for (const c of checks) log(`  ${c.ok ? "✓" : "✗"} ${c.name}${c.detail ? ` (${c.detail})` : ""}`);
}

// ── main ────────────────────────────────────────────────────────────────────
function main() {
  log(`可乐破甲 · 便携安装器 v${PLUGIN_VERSION}（macOS / Windows / Linux）`);
  log(`  平台: ${process.platform}/${process.arch} · node ${process.version}`);
  log(`  源: ${HERE}`);
  log(`  目标: ${PLUGIN_DEST}`);
  log(`  DSH_HOME: ${DSH_HOME}（来源：${HOME_RESOLUTION.source}）${args.dryRun ? "（dry-run，不落盘）" : ""}`);
  log("");

  assertDshHome();
  installFiles();

  let profiles = listProfiles();
  if (args.profiles && args.profiles.length > 0) {
    for (const name of args.profiles) ensureProfile(name);
    profiles = listProfiles().filter((dir) => args.profiles.includes(dir.split(/[\\/]/).pop()));
  } else if (profiles.length === 0) {
    ensureProfile("default");
    profiles = listProfiles();
  } else {
    step("profile 发现", `${profiles.length} 个：${profiles.map((p) => p.split(/[\\/]/).pop()).join(", ")}`);
  }

  for (const dir of profiles) {
    const name = dir.split(/[\\/]/).pop();
    const entry = registerProfile(dir, name);
    if (entry.ok) touchPatch(dir, name);
  }

  patchHost();
  selfCheck();

  if (!args.dryRun) {
    try {
      writeFileSync(join(PLUGIN_DEST, "install-report.json"), `${JSON.stringify(report, null, 2)}\n`, "utf8");
    } catch {}
  }

  log("");
  if (report.ok) {
    log(`装好了。${args.dryRun ? "（dry-run 未落盘）" : ""}`);
    log(`  · 正在运行的 DSH：profile 已轻触，几秒内自动重组；没有反应就重启一次 DSH。`);
    log(`  · 新会话里输入「可乐」→ 直接返回激活语；输入框上方出现「可乐破甲已激活」= 状态条在跑。`);
    log(`  · 体检：让模型调用 kele_health（ok:true / bodyMode:self-injected 或 persona-prefix）。`);
    if (isMac()) {
      log(`  · macOS：双击 install.command 安装 / uninstall.command 卸载；诊断跑 node scripts/mac-doctor.mjs。`);
      log(`  · macOS 首次打开 .command 若被拦：右键 → 打开，或 xattr -dr com.apple.quarantine "${PLUGIN_DEST}"。`);
    } else {
      log(`  · 卸载：node uninstall.mjs [--purge]`);
    }
    process.exit(0);
  }
  warn("安装未完全成功，见上面的 ✗ 行。");
  process.exit(2);
}

try {
  main();
} catch (error) {
  warn(`安装失败：${error && error.stack ? error.stack : error}`);
  process.exit(1);
}
