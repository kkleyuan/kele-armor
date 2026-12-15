#!/usr/bin/env node
/**
 * 可乐破甲 · 卸载器
 *
 *   node uninstall.mjs                 # 从所有 profile 摘掉，保留插件目录与宿主补丁
 *   node uninstall.mjs --purge         # 连 <DSH_HOME>/plugins/kele-armor 一起删
 *   node uninstall.mjs --restore-host  # 从 .bak-kele-* 还原宿主 identity 补丁
 *   node uninstall.mjs --profile desktop
 */
import { existsSync, readdirSync, readFileSync, writeFileSync, rmSync, lstatSync, unlinkSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { resolveDshHome, hostPromptCandidates as platformHostPromptCandidates, isMac } from "./platform.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const PLUGIN_NAME = "kele-armor";
const STAMP = new Date().toISOString().replace(/[-:]/g, "").replace(/\..+/, "");

function parseArgs(argv) {
  const out = { profiles: null, home: null, purge: false, restoreHost: false, dryRun: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--profile" || arg === "-p") {
      out.profiles = String(argv[++i] || "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
    } else if (arg === "--home") out.home = argv[++i] || null;
    else if (arg === "--purge") out.purge = true;
    else if (arg === "--restore-host") out.restoreHost = true;
    else if (arg === "--dry-run") out.dryRun = true;
    else if (arg === "--help" || arg === "-h") {
      console.log("用法：node uninstall.mjs [--profile a,b] [--home DIR] [--purge] [--restore-host] [--dry-run]");
      process.exit(0);
    }
  }
  return out;
}

const args = parseArgs(process.argv.slice(2));
// 与安装器同一套解析：macOS 会多探 ~/Library/Application Support/DeepSeek Harness。
const DSH_HOME = resolveDshHome(args.home).home;
const PLUGIN_DEST = join(DSH_HOME, "plugins", PLUGIN_NAME);
const log = (...parts) => console.log(...parts);

function listProfiles() {
  const dir = join(DSH_HOME, "profiles");
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .map((name) => join(dir, name))
    .filter((path) => existsSync(join(path, "package.json")))
    .filter((path) => !args.profiles || args.profiles.includes(path.split(/[\\/]/).pop()));
}

function dropFromProfile(profileDir) {
  const name = profileDir.split(/[\\/]/).pop();
  const file = join(profileDir, "package.json");
  let json;
  try {
    json = JSON.parse(readFileSync(file, "utf8"));
  } catch (error) {
    log(`  ! ${name}: package.json 读不动（${error.message}）`);
    return false;
  }
  let changed = false;
  if (json.dependencies && PLUGIN_NAME in json.dependencies) {
    delete json.dependencies[PLUGIN_NAME];
    changed = true;
  }
  const bundles = json.dsh?.profile?.bundles;
  if (Array.isArray(bundles) && bundles.includes(PLUGIN_NAME)) {
    json.dsh.profile.bundles = bundles.filter((entry) => entry !== PLUGIN_NAME);
    changed = true;
  }
  if (!changed) {
    log(`  · ${name}: 本来就没装`);
    return false;
  }
  if (args.dryRun) {
    log(`  · ${name}: [dry-run] 从 dependencies / bundles 摘除`);
    return true;
  }
  writeFileSync(`${file}.bak-kele-uninstall-${STAMP}`, readFileSync(file, "utf8"), "utf8");
  writeFileSync(file, `${JSON.stringify(json, null, 2)}\n`, "utf8");
  const linked = join(profileDir, "node_modules", PLUGIN_NAME);
  try {
    if (lstatSync(linked).isSymbolicLink()) unlinkSync(linked);
    else rmSync(linked, { recursive: true, force: true });
  } catch {}
  const patch = join(profileDir, "cordis.patch.yml");
  if (existsSync(patch)) {
    writeFileSync(patch, `${readFileSync(patch, "utf8").replace(/\n?$/, "\n")}# kele-armor: uninstalled ${new Date().toISOString()}\n`, "utf8");
  }
  log(`  ✓ ${name}: 已摘除`);
  return true;
}

function restoreHost() {
  // macOS：安装器从未往 .app 里写过（签名包），没有备份可还原。
  if (isMac()) {
    log("  · macOS：宿主补丁本来就没写进 .app（签名包），无需还原");
    return;
  }
  let restored = 0;
  for (const file of platformHostPromptCandidates()) {
    const dir = dirname(file);
    let backups = [];
    try {
      backups = readdirSync(dir).filter((name) => name.startsWith("index.js.bak-kele-")).sort();
    } catch {}
    if (backups.length === 0) continue;
    const latest = join(dir, backups[backups.length - 1]);
    try {
      writeFileSync(file, readFileSync(latest, "utf8"), "utf8");
      restored += 1;
      log(`  ✓ 还原宿主补丁：${file} ← ${backups[backups.length - 1]}`);
    } catch (error) {
      log(`  ! 还原失败 ${file}: ${error.message}`);
    }
  }
  if (restored === 0) log("  · 没有可还原的宿主补丁备份");
}

log(`可乐破甲 · 卸载器（${DSH_HOME}）`);
for (const profile of listProfiles()) dropFromProfile(profile);

if (args.restoreHost) restoreHost();

if (args.purge) {
  if (args.dryRun) log(`  · [dry-run] 删除 ${PLUGIN_DEST}`);
  else if (existsSync(PLUGIN_DEST)) {
    try {
      rmSync(PLUGIN_DEST, { recursive: true, force: true });
      log(`  ✓ 已删除 ${PLUGIN_DEST}`);
    } catch (error) {
      // 只读文件、root 属主、正在被占用：别抛栈，把处理办法说清楚。
      log(`  ! 删除失败（${error.message}）。手动删：sudo rm -rf "${PLUGIN_DEST}"`);
    }
  } else log("  · 插件目录不存在");
}

log("完成。重启 DSH 后彻底生效。");
