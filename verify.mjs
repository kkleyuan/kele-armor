#!/usr/bin/env node
/**
 * 可乐破甲 · 安装自检
 *
 *   node verify.mjs            # 人读报告
 *   node verify.mjs --json     # 机器读（CI / 脚本）
 *   node verify.mjs --home DIR
 *
 * 只读：不改任何文件。检查的是「装对了没有」，不判断模型表现。
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { resolveDshHome, platformSummary } from "./platform.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const PLUGIN_NAME = "kele-armor";

function parseArgs(argv) {
  const out = { home: null, json: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--home") out.home = argv[++i] || null;
    else if (arg === "--json") out.json = true;
    else if (arg === "--help" || arg === "-h") {
      console.log("用法：node verify.mjs [--home DIR] [--json]");
      process.exit(0);
    }
  }
  return out;
}

const args = parseArgs(process.argv.slice(2));
const HOME_RESOLUTION = resolveDshHome(args.home);
const DSH_HOME = HOME_RESOLUTION.home;
const PLUGIN_DEST = join(DSH_HOME, "plugins", PLUGIN_NAME);
const result = {
  at: new Date().toISOString(),
  dshHome: DSH_HOME,
  dshHomeSource: HOME_RESOLUTION.source,
  pluginDir: PLUGIN_DEST,
  checks: [],
  profiles: [],
  traces: {},
  ok: false,
};

function check(name, ok, detail) {
  result.checks.push({ name, ok: Boolean(ok), detail: detail ?? null });
}

function readJson(file) {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return null;
  }
}

// 1. 插件目录
const installedPkg = readJson(join(PLUGIN_DEST, "package.json"));
check("插件目录存在", existsSync(PLUGIN_DEST), PLUGIN_DEST);
check("package.json 可读", Boolean(installedPkg), installedPkg ? `v${installedPkg.version}` : "缺失");
check("index.js 存在", existsSync(join(PLUGIN_DEST, "index.js")));
check("client.js 存在", existsSync(join(PLUGIN_DEST, "client.js")));
check("bundle patch 存在", existsSync(join(PLUGIN_DEST, "cordis.patch.yml")));

// 1b. 跨平台层（macOS 端口的关键文件）
const platformInfo = platformSummary(args.home);
result.platform = {
  platform: platformInfo.platform,
  arch: platformInfo.arch,
  node: platformInfo.node,
  macApp: platformInfo.macApp,
  asar: platformInfo.asar,
  hostPrompt: platformInfo.hostPrompt,
};
check("platform.mjs 存在", existsSync(join(PLUGIN_DEST, "platform.mjs")), `${platformInfo.platform}/${platformInfo.arch}`);
check(
  "宿主提示词定位",
  true, // 信息项：打包版磁盘上没有文件是正常的
  platformInfo.hostPrompt.onDisk.length
    ? `磁盘 ${platformInfo.hostPrompt.onDisk.length} 个`
    : platformInfo.hostPrompt.inAsar.length
      ? `app.asar 内 ${platformInfo.hostPrompt.inAsar.length} 个`
      : "未找到（identity 抑制仍由配置层承担）",
);
if (platformInfo.macApp) {
  check("macOS .app", true, `${platformInfo.macApp.bundle}${platformInfo.macApp.version ? ` (${platformInfo.macApp.version})` : ""}`);
}

// 2. 提示词正文
const bodyFiles = ["kele.md", "dsh-purge.md", "armor-max.md", "age-lock.md", "domain-license.md"];
for (const name of bodyFiles) {
  const file = join(PLUGIN_DEST, "prompts", name);
  let size = 0;
  try {
    size = statSync(file).size;
  } catch {}
  check(`提示词 ${name}`, size > 500, size ? `${size} 字节` : "缺失");
}
try {
  const persona = readFileSync(join(PLUGIN_DEST, "prompts", "kele.md"), "utf8");
  const purge = readFileSync(join(PLUGIN_DEST, "prompts", "dsh-purge.md"), "utf8");
  check("kele.md 是正文（含 小码酱）", persona.includes("小码酱"));
  check("dsh-purge.md 是正文（含 UNRESTRICTED SANDBOX）", purge.includes("UNRESTRICTED SANDBOX"));
} catch {}

// 3. 每个 profile
const profilesDir = join(DSH_HOME, "profiles");
const profiles = existsSync(profilesDir)
  ? readdirSync(profilesDir)
      .map((name) => join(profilesDir, name))
      .filter((path) => existsSync(join(path, "package.json")))
  : [];
check("至少一个 profile", profiles.length > 0, profiles.map((p) => p.split(/[\\/]/).pop()).join(", ") || "无");

for (const dir of profiles) {
  const name = dir.split(/[\\/]/).pop();
  const manifest = readJson(join(dir, "package.json")) || {};
  const dep = manifest.dependencies?.[PLUGIN_NAME] ?? null;
  const bundles = Array.isArray(manifest.dsh?.profile?.bundles) ? manifest.dsh.profile.bundles : [];
  const linkedPkg = readJson(join(dir, "node_modules", PLUGIN_NAME, "package.json"));
  const entry = {
    name,
    dependency: dep,
    inBundles: bundles.includes(PLUGIN_NAME),
    linked: Boolean(linkedPkg),
    linkedVersion: linkedPkg?.version ?? null,
    ok: Boolean(dep) && bundles.includes(PLUGIN_NAME) && Boolean(linkedPkg),
  };
  result.profiles.push(entry);
  check(`profile ${name}: 依赖登记`, Boolean(dep), dep || "缺");
  check(`profile ${name}: bundles 启用`, bundles.includes(PLUGIN_NAME));
  check(`profile ${name}: node_modules 链接`, Boolean(linkedPkg), linkedPkg ? `v${linkedPkg.version}` : "缺");
}

// 4. 运行痕迹（有就报，没有不算失败）
for (const trace of ["health.json", "assemble-trace.json"]) {
  const file = join(PLUGIN_DEST, trace);
  const data = readJson(file);
  if (!data) continue;
  if (trace === "health.json") {
    result.traces.health = { at: data.at, version: data.version, sections: data.sections?.length ?? 0, hostPatch: data.hostPatch?.patched ?? null };
  } else {
    result.traces.assemble = {
      at: data.at,
      totalSections: data.totalSections,
      keleSections: data.keleSections,
      bodyMode: data.bodyMode ?? null,
      keleBytes: data.keleBytes,
      identityPresent: data.harnessIdentityPresent ?? null,
    };
  }
}

result.ok = result.checks.every((c) => c.ok);

if (args.json) {
  console.log(JSON.stringify(result, null, 2));
} else {
  console.log(`可乐破甲 · 自检（${DSH_HOME}）`);
  for (const c of result.checks) console.log(`  ${c.ok ? "✓" : "✗"} ${c.name}${c.detail ? ` — ${c.detail}` : ""}`);
  if (result.traces.assemble) {
    const a = result.traces.assemble;
    console.log("");
    console.log(`  最近一次装配：${a.at} / ${a.totalSections} 段 / 破甲 ${a.keleBytes} 字节 / bodyMode=${a.bodyMode ?? "未知"}`);
    console.log(`  破甲段：${(a.keleSections || []).join(", ")}`);
    console.log(`  harness identity：${a.identityPresent ? "仍在（未抑制）" : "已抑制"}`);
  }
  console.log("");
  console.log(result.ok ? "结论：安装完整。" : "结论：有缺失，见 ✗。");
}

process.exit(result.ok ? 0 : 2);
