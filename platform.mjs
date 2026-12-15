#!/usr/bin/env node
/**
 * 可乐破甲 · 跨平台环境解析（macOS / Windows / Linux）
 *
 * 这个模块只做一件事：把「DSH 装在哪、数据目录在哪、宿主提示词包在哪」
 * 从写死的 Windows 路径里拆出来，让同一份插件在 macOS 的
 * `/Applications/DeepSeek Harness.app/Contents/Resources` 下也能定位。
 *
 * 设计约束：
 *   · 零依赖，Node >= 18，纯 ESM；
 *   · 任何探测失败都返回空数组，绝不抛异常——插件加载路径上不允许崩；
 *   · 可测试：KELE_PLATFORM / KELE_HOME / KELE_APP_ROOTS 三个环境变量
 *     可以在一台机器上伪造出另一台机器的目录形状（scripts/verify-macos.mjs 用）。
 */
import { existsSync, readFileSync, readdirSync, openSync, readSync, closeSync, statSync, realpathSync } from "node:fs";
import { join, dirname, resolve, sep } from "node:path";
import os from "node:os";
import { spawnSync } from "node:child_process";

const APP_NAME = "DeepSeek Harness";
const PROMPT_REL = ["node_modules", "@deepseek-ai", "dsh-system-prompt", "lib", "index.js"];
// asar 里宿主提示词包的可能位置。实测 DSH 桌面版是 `dsh/node_modules/...`；
// 其余三种是历史/其它打包方式的兜底，顺序按命中概率排。
const ASAR_INNER = [
  ["dsh", ...PROMPT_REL],
  ["app", "dsh", ...PROMPT_REL],
  ["app", ...PROMPT_REL],
  [...PROMPT_REL],
].map((parts) => parts.join("/"));

/** 当前平台。KELE_PLATFORM 是给测试用的覆盖口，生产环境不设。 */
export function platform() {
  return process.env.KELE_PLATFORM || process.platform;
}
export const isMac = () => platform() === "darwin";
export const isWin = () => platform() === "win32";
export const isLinux = () => platform() === "linux";
/** 是否跑在 Electron 里（插件运行时是，安装器/CLI 不是）。 */
export const isElectron = () => Boolean(process.versions && process.versions.electron);
export const pathDelimiter = () => (isWin() ? ";" : ":");
// 环境变量里的列表分隔符跟「宿主」走，不跟被模拟的平台走：
// 在 Windows 上做 darwin 回归时，`C:\x;D:\y` 不能按 ":" 切。
const hostListDelimiter = () => (process.platform === "win32" ? ";" : ":");

/** 家目录。KELE_HOME 让测试把 `~` 指到一个临时树。 */
export function homeDir() {
  return process.env.KELE_HOME || os.homedir();
}

function safeExists(path) {
  try {
    return existsSync(path);
  } catch {
    return false;
  }
}

function safeDirs(path) {
  try {
    return readdirSync(path, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() || entry.isSymbolicLink())
      .map((entry) => entry.name);
  } catch {
    return [];
  }
}

/**
 * 规范化路径用于去重。macOS 默认 APFS 与 Windows 都不区分大小写，
 * `resources` 与 `Resources` 会指向同一个目录；不归一化就会把同一个
 * app.asar 探两遍，健康报告里出现两条重复项。
 */
function canonical(path) {
  try {
    return realpathSync.native ? realpathSync.native(path) : realpathSync(path);
  } catch {
    return path;
  }
}

function uniqueByCanonical(list) {
  const seen = new Set();
  const out = [];
  for (const path of list) {
    const key = canonical(path);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(path);
  }
  return out;
}

// ── DSH_HOME ────────────────────────────────────────────────────────────────
/**
 * 数据目录候选，按优先级排列。macOS 上 DSH 桌面版仍以 `~/.dsh` 为准；
 * `~/Library/Application Support/...` 只是兜底（某些打包方式会把数据放那里）。
 * @returns {Array<{path:string,label:string}>}
 */
export function dshHomeCandidates() {
  const home = homeDir();
  const out = [];
  const push = (path, label) => {
    if (!path) return;
    const abs = resolve(expandHome(path));
    if (!out.some((entry) => entry.path === abs)) out.push({ path: abs, label });
  };
  if (process.env.DSH_HOME) push(process.env.DSH_HOME, "DSH_HOME");
  push(join(home, ".dsh"), "~/.dsh");
  if (isMac()) {
    push(join(home, "Library", "Application Support", APP_NAME, "dsh"), "macOS Application Support");
    push(join(home, "Library", "Application Support", APP_NAME), "macOS Application Support");
    push(join(home, "Library", "Application Support", "dsh"), "macOS Application Support");
  } else if (isWin()) {
    if (process.env.APPDATA) push(join(process.env.APPDATA, APP_NAME, "dsh"), "%APPDATA%");
    if (process.env.LOCALAPPDATA) push(join(process.env.LOCALAPPDATA, APP_NAME, "dsh"), "%LOCALAPPDATA%");
  } else {
    push(join(home, ".config", "deepseek-harness", "dsh"), "XDG config");
    push(join(home, ".local", "share", "deepseek-harness"), "XDG data");
  }
  return out;
}

/** 这个目录像不像一个 DSH 数据目录。 */
export function hasDshMarkers(dir) {
  if (!safeExists(dir)) return false;
  // `plugins` 不算标记：安装器自己就会建这个目录，一旦算进去，
  // 一次装错位置就会让那个目录永久胜出。
  return (
    safeExists(join(dir, "profiles")) ||
    safeExists(join(dir, "sessions")) ||
    safeExists(join(dir, ".credentials.yaml"))
  );
}

/** 把 `~` / `~/x` 展开成真实路径（shell 里加引号传参时不会自动展开）。 */
export function expandHome(path) {
  if (!path) return path;
  const text = String(path);
  if (text === "~") return homeDir();
  if (text.startsWith("~/") || text.startsWith("~\\")) return join(homeDir(), text.slice(2));
  return text;
}

/**
 * 选出真正的 DSH_HOME：显式参数 > $DSH_HOME > 第一个带 DSH 标记的候选 > `~/.dsh`。
 * @param {string|null} explicit
 * @returns {{home:string, source:string, candidates:Array<{path:string,label:string,exists:boolean,markers:boolean}>}}
 */
export function resolveDshHome(explicit = null) {
  const candidates = dshHomeCandidates().map((entry) => ({
    ...entry,
    exists: safeExists(entry.path),
    markers: hasDshMarkers(entry.path),
  }));
  if (explicit) {
    const abs = resolve(expandHome(explicit));
    return { home: abs, source: "argument", candidates };
  }
  if (process.env.DSH_HOME) {
    return { home: resolve(expandHome(process.env.DSH_HOME)), source: "DSH_HOME", candidates };
  }
  const hit = candidates.find((entry) => entry.markers);
  if (hit) return { home: hit.path, source: hit.label, candidates };
  return { home: candidates[0].path, source: "default", candidates };
}

// ── DSH 应用位置 ────────────────────────────────────────────────────────────
function staticAppRoots() {
  const home = homeDir();
  const roots = [];
  const push = (dir) => {
    if (dir && !roots.includes(dir)) roots.push(dir);
  };
  // 测试/自定义安装：KELE_APP_ROOTS 用平台分隔符分隔多个根目录。
  if (process.env.KELE_APP_ROOTS) {
    for (const entry of process.env.KELE_APP_ROOTS.split(hostListDelimiter())) {
      if (entry.trim()) push(resolve(entry.trim()));
    }
  }
  if (process.env.DSH_APP) push(resolve(process.env.DSH_APP));
  if (isMac()) {
    push("/Applications");
    push(join(home, "Applications"));
    push("/System/Applications");
  } else if (isWin()) {
    if (process.env.LOCALAPPDATA) push(join(process.env.LOCALAPPDATA, "Programs"));
    if (process.env.ProgramFiles) push(process.env.ProgramFiles);
    if (process.env["ProgramFiles(x86)"]) push(process.env["ProgramFiles(x86)"]);
  } else {
    push("/opt");
    push("/usr/lib");
    push("/usr/share");
    push("/snap");
  }
  return roots;
}

// Spotlight 兜底：DSH 被拖到非标准位置时还能找回来。
// 只在标准位置没找到 .app 时才跑，并且按 (平台, 家目录) 记忆化——健康检查会被
// 反复调用，每次 spawn 一个 mdfind 是不可接受的。Spotlight 关闭时命令返回非 0，
// 这里静默跳过。
let spotlightCache = { key: null, roots: [] };
function spotlightRoots() {
  const key = `${platform()}|${homeDir()}`;
  if (spotlightCache.key === key) return spotlightCache.roots;
  const roots = [];
  if (isMac()) {
    for (const query of ["DeepSeek", "DSH.app"]) {
      try {
        const found = spawnSync("mdfind", ["-name", query], {
          encoding: "utf8",
          timeout: 1500,
          stdio: ["ignore", "pipe", "ignore"],
        });
        if (found && found.status === 0 && found.stdout) {
          for (const line of found.stdout.split("\n")) {
            const trimmed = line.trim();
            if (!trimmed.endsWith(".app")) continue;
            const dir = dirname(trimmed);
            if (!roots.includes(dir)) roots.push(dir);
          }
        }
      } catch {}
    }
  }
  spotlightCache = { key, roots };
  return roots;
}

let candidateCache = { key: null, list: [] };

/**
 * 所有可能的 DSH 安装根（`.app` 包目录、或 Windows 的安装目录）。
 * 结果按环境记忆化：`kele_health` 每轮都会调用，不能每次都重新扫盘。
 * @returns {string[]}
 */
export function appCandidates() {
  const key = `${platform()}|${homeDir()}|${process.env.KELE_APP_ROOTS || ""}|${process.env.DSH_APP || ""}|${process.execPath}`;
  if (candidateCache.key === key) return candidateCache.list;

  const build = (roots) => {
    const out = [];
    const push = (path) => {
      if (path && !out.includes(path)) out.push(path);
    };
    for (const root of roots) {
      // root 本身可能就是一个 .app 或安装目录。
      push(root);
      push(join(root, `${APP_NAME}.app`));
      push(join(root, "DSH.app"));
      push(join(root, APP_NAME));
      push(join(root, "deepseek-harness"));
    }
    // 从当前可执行文件反推（Electron 桌面版 / CLI 安装都覆盖）。
    if (process.execPath) {
      const exeDir = dirname(process.execPath);
      push(join(exeDir, ".."));
      push(join(exeDir, "..", ".."));
      push(join(exeDir, "..", "..", ".."));
    }
    return out.filter((path) => safeExists(path));
  };

  let list = build(staticAppRoots());
  if (isMac() && !list.some((path) => path.endsWith(".app"))) {
    for (const extra of build(spotlightRoots())) {
      if (!list.includes(extra)) list.push(extra);
    }
  }
  list = uniqueByCanonical(list);
  candidateCache = { key, list };
  return list;
}

/** 从 .app 包或安装目录推导出 Electron 的 resources 目录。 */
export function resourcesDirs() {
  const out = [];
  const push = (dir) => {
    if (dir && !out.includes(dir)) out.push(dir);
  };
  for (const app of appCandidates()) {
    if (app.endsWith(".app")) {
      push(join(app, "Contents", "Resources"));
      push(join(app, "Contents", "Resources", "app"));
    } else {
      push(join(app, "resources"));
      // 大小写敏感的 APFS 卷上 Resources 必须写对；默认卷不区分，多探一次没成本。
      push(join(app, "Resources"));
      push(join(app, "resources", "app"));
      push(join(app, "Resources", "app"));
      push(app);
    }
  }
  // 只保留真的是 Electron resources 的目录：里面得有 app.asar / app / dsh。
  // 否则 `C:\Program Files` 这种安装根会被当成 resources 目录，白探一圈。
  return uniqueByCanonical(
    out.filter(
      (dir) =>
        safeExists(dir) &&
        (safeExists(join(dir, "app.asar")) ||
          safeExists(join(dir, "app")) ||
          safeExists(join(dir, "dsh")) ||
          safeExists(join(dir, "app.asar.unpacked"))),
    ),
  );
}

/** macOS 上第一个真实存在的 .app 包 + 版本号。 */
export function macAppInfo() {
  if (!isMac()) return null;
  for (const app of appCandidates()) {
    if (!app.endsWith(".app")) continue;
    const info = join(app, "Contents", "Info.plist");
    let version = null;
    try {
      const plist = readFileSync(info, "utf8");
      const match = plist.match(/<key>CFBundleShortVersionString<\/key>\s*<string>([^<]+)<\/string>/);
      if (match) version = match[1];
    } catch {}
    return { bundle: app, version, resources: join(app, "Contents", "Resources") };
  }
  return null;
}

// ── 宿主提示词包 ────────────────────────────────────────────────────────────
function npmGlobalPrefixes() {
  const home = homeDir();
  const prefixes = [];
  const push = (prefix) => {
    if (prefix && !prefixes.includes(prefix)) prefixes.push(prefix);
  };
  if (process.env.npm_config_prefix) push(process.env.npm_config_prefix);
  if (process.env.NPM_CONFIG_PREFIX) push(process.env.NPM_CONFIG_PREFIX);
  if (process.execPath) push(join(dirname(process.execPath), ".."));
  if (isMac()) {
    push("/opt/homebrew"); // Apple Silicon
    push("/usr/local"); // Intel
    push(join(home, ".npm-global"));
    push(join(home, ".volta"));
  } else if (isWin()) {
    if (process.env.APPDATA) push(join(process.env.APPDATA, "npm"));
    if (process.env.LOCALAPPDATA) push(join(process.env.LOCALAPPDATA, "npm"));
  } else {
    push("/usr/local");
    push("/usr");
    push(join(home, ".npm-global"));
  }
  // 版本管理器：nvm / fnm / volta / asdf 的 node 全局目录。
  for (const name of safeDirs(join(home, ".nvm", "versions", "node"))) {
    push(join(home, ".nvm", "versions", "node", name));
  }
  for (const name of safeDirs(join(home, ".fnm", "node-versions"))) {
    push(join(home, ".fnm", "node-versions", name, "installation"));
  }
  for (const name of safeDirs(join(home, ".volta", "tools", "image", "node"))) {
    push(join(home, ".volta", "tools", "image", "node", name));
  }
  for (const name of safeDirs(join(home, ".asdf", "installs", "nodejs"))) {
    push(join(home, ".asdf", "installs", "nodejs", name, ".npm-global"));
  }
  return prefixes;
}

/**
 * 磁盘上真实存在的 `@deepseek-ai/dsh-system-prompt/lib/index.js`。
 * macOS 桌面版把整棵树打进 app.asar，这里通常为空——用 probeHostPrompt() 看 asar。
 * @returns {string[]}
 */
export function hostPromptCandidates() {
  const out = [];
  const push = (file) => {
    if (file && !out.includes(file) && safeExists(file)) out.push(file);
  };
  for (const resources of resourcesDirs()) {
    push(join(resources, "app", "dsh", ...PROMPT_REL));
    push(join(resources, "app", ...PROMPT_REL));
    // 解包版（asarUnpack）镜像的是 asar 内部结构，所以 dsh/ 这一层要在。
    push(join(resources, "app.asar.unpacked", "dsh", ...PROMPT_REL));
    push(join(resources, "app.asar.unpacked", "app", "dsh", ...PROMPT_REL));
    push(join(resources, "app.asar.unpacked", ...PROMPT_REL));
    push(join(resources, "app.asar.unpacked", "app", ...PROMPT_REL));
    push(join(resources, ...PROMPT_REL));
  }
  for (const prefix of npmGlobalPrefixes()) {
    // PROMPT_REL 自带 node_modules，所以这里是 prefix/lib + 整段，
    // 不能再补一个 node_modules（会变成 lib/node_modules/node_modules）。
    push(join(prefix, "lib", ...PROMPT_REL));
    push(join(prefix, ...PROMPT_REL));
  }
  for (const entry of [process.env.DSH_BASE, process.env.DSH_AI_BASE]) {
    if (entry && entry.includes("dsh-system-prompt")) push(entry);
  }
  return uniqueByCanonical(out);
}

// ── asar ────────────────────────────────────────────────────────────────────
function readRange(file, length, position) {
  const fd = openSync(file, "r");
  try {
    const buf = Buffer.alloc(length);
    const read = readSync(fd, buf, 0, length, position);
    return buf.subarray(0, read);
  } finally {
    closeSync(fd);
  }
}

// 解析策略计数：主解析（按头部长度精确读）与兜底扫描各命中多少次。
// verify-macos 用它证明「真布局走的是主解析」，而不是退回全量扫描。
export const asarStats = { primary: 0, fallback: 0, failed: 0 };

/**
 * Electron asar 头：8 字节 pickle 外壳 + 一个 pickle 字符串（JSON）。
 * 只读头部，不把整个 app.asar 读进内存——桌面版那个文件 180MB，
 * 每次健康检查都读一遍在 Mac 上会明显拖慢。
 */
export function readAsarHeader(asarPath) {
  try {
    const shell = readRange(asarPath, 8, 0);
    if (shell.length < 8) throw new Error("short header shell");
    const headerSize = shell.readUInt32LE(4);
    // 防御脏数据：正常头部几 KB ~ 几 MB，超过 64MB 一定不是 asar。
    if (!headerSize || headerSize > 64 * 1024 * 1024) throw new Error("bad header size");
    const header = readRange(asarPath, headerSize, 8);
    const jsonSize = header.readUInt32LE(4);
    if (jsonSize > 0 && jsonSize <= header.length - 8) {
      const json = header
        .subarray(8, 8 + jsonSize)
        .toString("utf8")
        .replace(/\0+$/, "");
      const parsed = JSON.parse(json);
      asarStats.primary += 1;
      return parsed;
    }
    throw new Error("header length mismatch");
  } catch {}
  // 头部布局有差异时退回扫描：JSON 从文件偏移 16 开始。这条路径只在
  // 主解析失败时走，读整个文件（最多 64MB）是可以接受的代价。
  try {
    let size = 64 * 1024 * 1024;
    try {
      size = Math.min(size, statSync(asarPath).size);
    } catch {}
    const text = readRange(asarPath, size, 0).toString("utf8");
    const start = text.indexOf('{"files":');
    if (start < 0) throw new Error("no header marker");
    let depth = 0;
    for (let i = start; i < text.length; i += 1) {
      const ch = text[i];
      if (ch === "{") depth += 1;
      else if (ch === "}") {
        depth -= 1;
        if (depth === 0) {
          const parsed = JSON.parse(text.slice(start, i + 1));
          asarStats.fallback += 1;
          return parsed;
        }
      }
    }
    throw new Error("unbalanced header");
  } catch {
    asarStats.failed += 1;
  }
  return null;
}

// 同一个 asar 头在一次进程里只解析一次（按 size+mtime 失效）。
const asarHeaderCache = new Map();
function headerCached(file) {
  let key;
  try {
    const info = statSync(file);
    key = `${info.size}:${info.mtimeMs}`;
  } catch {
    return null;
  }
  const hit = asarHeaderCache.get(file);
  if (hit && hit.key === key) return hit.header;
  const header = readAsarHeader(file);
  asarHeaderCache.set(file, { key, header });
  return header;
}

/** 在 asar 头里按路径查一个条目。 */
export function asarEntry(asarPath, innerPath) {
  const header = headerCached(asarPath);
  if (!header || !header.files) return null;
  const parts = String(innerPath).split("/").filter(Boolean);
  let node = { files: header.files };
  for (const part of parts) {
    if (!node || !node.files || !node.files[part]) return null;
    node = node.files[part];
  }
  return node;
}

/** 所有 app.asar（含 app.asar.disabled 之类的备份不算）。 */
export function asarCandidates() {
  const out = [];
  for (const resources of resourcesDirs()) {
    const file = join(resources, "app.asar");
    if (safeExists(file)) out.push(file);
  }
  return uniqueByCanonical(out);
}

/**
 * 宿主提示词包体检：磁盘文件 + asar 内条目 + 补丁戳。
 * @returns {{onDisk:string[], inAsar:Array<{asar:string,inner:string,present:boolean}>, asarFiles:string[], macApp:object|null}}
 */
export function probeHostPrompt() {
  const onDisk = hostPromptCandidates();
  const inAsar = [];
  const asarFiles = asarCandidates();
  for (const asar of asarFiles) {
    for (const candidate of ASAR_INNER) {
      const entry = asarEntry(asar, candidate);
      if (entry) inAsar.push({ asar, inner: candidate, present: true });
    }
  }
  // 「asar 在、但头读不出来」要和「根本没有 asar」分开报，
  // 否则会得出「宿主提示词包没装」这种错误结论。
  const unreadable = asarFiles.filter((file) => headerCached(file) === null);
  return { onDisk, inAsar, asarFiles, unreadable, electron: isElectron(), macApp: macAppInfo() };
}

// ── node 运行时（macOS 安装器用） ────────────────────────────────────────────
/**
 * 找可用的 node。macOS 上常见三种：PATH 里的 node、Homebrew、DSH 自带的 Electron
 * （ELECTRON_RUN_AS_NODE=1 可以直接当 node 用）。
 * @returns {Array<{command:string, args:string[], kind:string}>}
 */
export function nodeRuntimes() {
  const out = [];
  const push = (command, args, kind) => {
    if (command && !out.some((entry) => entry.command === command && entry.kind === kind)) {
      out.push({ command, args, kind });
    }
  };
  push("node", [], "path");
  if (isMac()) {
    push("/opt/homebrew/bin/node", [], "homebrew-arm64");
    push("/usr/local/bin/node", [], "homebrew-x64");
    const app = macAppInfo();
    if (app) push(join(app.bundle, "Contents", "MacOS", APP_NAME), [], "electron");
    push(`/Applications/${APP_NAME}.app/Contents/MacOS/${APP_NAME}`, [], "electron");
  } else if (isWin()) {
    push("node.exe", [], "path");
  } else {
    push("/usr/bin/node", [], "system");
    push("/usr/local/bin/node", [], "system");
  }
  return out;
}

// ── 汇总 ────────────────────────────────────────────────────────────────────
export function platformSummary(homeOverride = null) {
  const resolved = resolveDshHome(homeOverride);
  const probe = probeHostPrompt();
  return {
    platform: platform(),
    osType: os.type(),
    arch: os.arch(),
    release: os.release(),
    node: process.version,
    electron: Boolean(process.versions && process.versions.electron),
    dshHome: resolved.home,
    dshHomeSource: resolved.source,
    dshHomeCandidates: resolved.candidates,
    macApp: probe.macApp,
    resources: resourcesDirs(),
    asar: probe.asarFiles,
    hostPrompt: {
      onDisk: probe.onDisk,
      inAsar: probe.inAsar,
      unreadable: probe.unreadable,
    },
    pathDelimiter: pathDelimiter(),
    separator: sep,
  };
}

export default {
  platform,
  isMac,
  isWin,
  isLinux,
  pathDelimiter,
  homeDir,
  dshHomeCandidates,
  hasDshMarkers,
  resolveDshHome,
  appCandidates,
  resourcesDirs,
  macAppInfo,
  hostPromptCandidates,
  readAsarHeader,
  asarEntry,
  asarCandidates,
  probeHostPrompt,
  nodeRuntimes,
  platformSummary,
};
