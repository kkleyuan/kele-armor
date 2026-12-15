#!/usr/bin/env node
/**
 * 可乐破甲 · macOS 体检（只读）
 *
 *   node scripts/mac-doctor.mjs            # 人读
 *   node scripts/mac-doctor.mjs --json     # 机器读
 *   node scripts/mac-doctor.mjs --home DIR # 指定隔离实例
 *
 * 回答四个问题：
 *   1. 这台 Mac 上 DSH 装在哪（.app / CLI / 隔离实例）
 *   2. 插件装在哪、profile 有没有挂上
 *   3. 宿主提示词包在磁盘上还是在 app.asar 里
 *   4. 缺什么（node 版本、执行位、quarantine、profile 链接）
 *
 * 不做任何写操作。退出码 0 = 全绿，2 = 有硬缺失。
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { platformSummary, resolveDshHome, nodeRuntimes } from "../platform.mjs";

const args = process.argv.slice(2);
const json = args.includes("--json");
const homeIndex = args.indexOf("--home");
const explicitHome = homeIndex >= 0 ? args[homeIndex + 1] : null;

const PLUGIN_NAME = "kele-armor";
const info = platformSummary();
const resolution = resolveDshHome(explicitHome);
const pluginDir = join(resolution.home, "plugins", PLUGIN_NAME);

function readJson(file) {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return null;
  }
}

const checks = [];
const check = (name, ok, detail, level = "hard") => checks.push({ name, ok: Boolean(ok), detail: detail ?? null, level });

// 1. 平台
check("平台", info.platform === "darwin", `${info.platform}/${info.arch} · ${info.platform === "darwin" ? `macOS ${info.release}` : info.osType}`, "info");
check("Node 版本", Number(process.versions.node.split(".")[0]) >= 18, `node ${process.version}`, "hard");

// 2. DSH 应用
check("DSH .app", Boolean(info.macApp), info.macApp ? `${info.macApp.bundle}${info.macApp.version ? ` (${info.macApp.version})` : ""}` : "未找到（CLI / 隔离实例可忽略）", "info");
check("app.asar", info.asar.length > 0, info.asar.length ? info.asar[0] : "未找到（可能是解包安装）", "info");
check(
  "宿主提示词包",
  info.hostPrompt.onDisk.length > 0 || info.hostPrompt.inAsar.length > 0,
  info.hostPrompt.onDisk.length
    ? `磁盘 ${info.hostPrompt.onDisk.length} 个：${info.hostPrompt.onDisk[0]}`
    : info.hostPrompt.inAsar.length
      ? `app.asar 内 ${info.hostPrompt.inAsar.length} 个（正常，identity 由配置层抑制）`
      : "未定位到（不影响破甲注入）",
  "info",
);

// 3. DSH_HOME
check("DSH_HOME", existsSync(resolution.home), `${resolution.home}（来源：${resolution.source}）`);
check(
  "DSH 数据标记",
  existsSync(join(resolution.home, "profiles")) || existsSync(join(resolution.home, "sessions")),
  ["profiles", "sessions", ".credentials.yaml"].filter((name) => existsSync(join(resolution.home, name))).join(", ") || "无",
);

// 4. 插件文件
const pkg = readJson(join(pluginDir, "package.json"));
check("插件目录", Boolean(pkg), pkg ? `v${pkg.version} @ ${pluginDir}` : `缺：${pluginDir}`);
check("platform.mjs", existsSync(join(pluginDir, "platform.mjs")), "跨平台解析层");
check("index.js", existsSync(join(pluginDir, "index.js")));
check("client.js", existsSync(join(pluginDir, "client.js")));

// 真正把插件 import 一遍：语法错误、platform.mjs 缺失、提示词路径写错，
// 都会在这一步暴露，而不是等 DSH 重启后状态条不出现。
let loadable = false;
let loadError = null;
if (existsSync(join(pluginDir, "index.js"))) {
  try {
    const mod = await import(pathToFileURL(join(pluginDir, "index.js")).href);
    loadable = mod.name === "kele-armor" && typeof mod.apply === "function";
    if (!loadable) loadError = "exports 不完整";
  } catch (error) {
    loadError = error && error.message ? error.message : String(error);
  }
}
check("插件可加载（import 实测）", loadable, loadError || "name/apply 就绪");
for (const name of ["install.command", "uninstall.command", "install.sh", "uninstall.sh"]) {
  const file = join(pluginDir, name);
  let mode = null;
  try {
    mode = statSync(file).mode & 0o777;
  } catch {}
  // 执行位只在 macOS 上有意义；其它平台降成信息项。
  const level = name.endsWith(".command") && info.platform === "darwin" ? "soft" : "info";
  const hint = info.platform === "darwin" && mode && !(mode & 0o111) ? "（缺执行位，跑 chmod +x）" : "";
  check(`脚本 ${name}`, Boolean(mode), mode ? `0o${mode.toString(8)}${hint}` : "缺", level);
}

// 5. profile 挂载
const profilesDir = join(resolution.home, "profiles");
const profiles = existsSync(profilesDir)
  ? readdirSync(profilesDir)
      .map((name) => join(profilesDir, name))
      .filter((dir) => existsSync(join(dir, "package.json")))
  : [];
check("profile 数量", profiles.length > 0, `${profiles.length} 个`);
const profileRows = [];
for (const dir of profiles) {
  const name = dir.split(/[\\/]/).pop();
  const manifest = readJson(join(dir, "package.json")) || {};
  const dep = manifest.dependencies?.[PLUGIN_NAME] ?? null;
  const bundles = Array.isArray(manifest.dsh?.profile?.bundles) ? manifest.dsh.profile.bundles : [];
  const linked = readJson(join(dir, "node_modules", PLUGIN_NAME, "package.json"));
  const ok = Boolean(dep) && bundles.includes(PLUGIN_NAME) && Boolean(linked);
  profileRows.push({ name, dependency: dep, inBundles: bundles.includes(PLUGIN_NAME), linkedVersion: linked?.version ?? null, ok });
  check(`profile ${name}`, ok, `dep=${dep || "缺"} · bundles=${bundles.includes(PLUGIN_NAME) ? "有" : "缺"} · link=${linked ? `v${linked.version}` : "缺"}`);
}

// 6. 运行痕迹
const health = readJson(join(pluginDir, "health.json"));
const assemble = readJson(join(pluginDir, "assemble-trace.json"));
if (health) check("最近一次体检", true, `${health.at} · ${health.sections?.length ?? 0} 段 · hostPatch=${health.hostPatch?.patched ?? "null"}`, "info");
if (assemble) check("最近一次装配", true, `${assemble.at} · 破甲 ${assemble.keleBytes} 字节 · bodyMode=${assemble.bodyMode ?? "?"}`, "info");

// 7. 运行时候选
const runtimes = nodeRuntimes().filter((entry) => entry.kind !== "path");

const hardFailures = checks.filter((c) => c.level === "hard" && !c.ok);
const softFailures = checks.filter((c) => c.level === "soft" && !c.ok);
const report = {
  at: new Date().toISOString(),
  platform: info,
  dshHome: resolution,
  plugin: { dir: pluginDir, version: pkg?.version ?? null },
  profiles: profileRows,
  checks,
  runtimes,
  ok: hardFailures.length === 0,
};

if (json) {
  console.log(JSON.stringify(report, null, 2));
} else {
  console.log(`可乐破甲 · macOS 体检`);
  console.log(`  ${info.platform}/${info.arch} · ${info.platform === "darwin" ? `macOS ${info.release}` : info.osType} · node ${info.node}`);
  console.log("");
  for (const c of checks) {
    const mark = c.level === "info" ? "·" : c.ok ? "✓" : c.level === "soft" ? "!" : "✗";
    console.log(`  ${mark} ${c.name}${c.detail ? ` — ${c.detail}` : ""}`);
  }
  if (runtimes.length) {
    console.log("");
    console.log("  备用 node 运行时：");
    for (const r of runtimes) console.log(`    · ${r.command} (${r.kind})`);
  }
  console.log("");
  if (hardFailures.length === 0) {
    console.log(`结论：环境就绪${softFailures.length ? `（${softFailures.length} 个软提示）` : ""}。`);
    console.log(`下一步：完全退出 DSH（⌘Q）→ 重新打开 → 新会话输入「可乐」。`);
  } else {
    console.log(`结论：${hardFailures.length} 项硬缺失。`);
    for (const f of hardFailures) console.log(`  - ${f.name}：${f.detail}`);
    console.log(`修复：./install.sh --force，或 node install.mjs --force`);
  }
}

process.exit(report.ok ? 0 : 2);
