#!/usr/bin/env node
/**
 * 可乐破甲 · 一键回滚
 *
 * 安装器每次覆盖前都会把整个插件目录改名成
 *   <DSH_HOME>/plugins/kele-armor.bak-<时间戳>
 * 这个脚本把它换回来，一条命令回到上一个版本。
 *
 *   node scripts/rollback.mjs               # 回滚到最近一个备份
 *   node scripts/rollback.mjs --list        # 只列备份
 *   node scripts/rollback.mjs --to kele-armor.bak-20261208T115523
 *   node scripts/rollback.mjs --dry-run
 *   node scripts/rollback.mjs --home /path/to/.dsh
 *
 * 只动 <DSH_HOME>/plugins 下的目录与 profile 的 cordis.patch.yml 注释，
 * 不碰 DSH 客户端本体（.app / resources / app.asar）。
 */
import { existsSync, readdirSync, readFileSync, renameSync, writeFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { resolveDshHome } from "../platform.mjs";

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const value = (name) => {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] || null : null;
};

const PLUGIN_NAME = "kele-armor";
const STAMP = new Date().toISOString().replace(/[-:]/g, "").replace(/\..+/, "");
const resolution = resolveDshHome(value("--home"));
const pluginsDir = join(resolution.home, "plugins");
const current = join(pluginsDir, PLUGIN_NAME);
const log = (...parts) => console.log(...parts);

function readVersion(dir) {
  try {
    return JSON.parse(readFileSync(join(dir, "package.json"), "utf8")).version;
  } catch {
    return null;
  }
}

function listBackups() {
  if (!existsSync(pluginsDir)) return [];
  return readdirSync(pluginsDir)
    // 两种都算候选：.bak-* 是安装器留的旧版本，.rollback-* 是上一次回滚
    // 留存下来的版本——后者也要能切回去，否则「回滚的回滚」是一条死路。
    .filter((name) => name.startsWith(`${PLUGIN_NAME}.bak-`) || name.startsWith(`${PLUGIN_NAME}.rollback-`))
    .sort()
    .reverse()
    .map((name) => ({ name, dir: join(pluginsDir, name), version: readVersion(join(pluginsDir, name)) }));
}

let backups = listBackups();

// 上次回滚在两次 rename 之间被杀：当前目录没了、只留下 .rollback-*。
// 这种情况先把留存的那个换回来，避免「插件凭空消失」。
if (!existsSync(current)) {
  const parked = backups.filter((entry) => entry.name.startsWith(`${PLUGIN_NAME}.rollback-`));
  if (parked.length > 0) {
    try {
      renameSync(parked[0].dir, current);
      log(`  · 检测到上次回滚中断，已恢复 ${parked[0].name} → ${PLUGIN_NAME}`);
      backups = listBackups();
    } catch (error) {
      log(`  ! 恢复中断的回滚失败：${error.message}`);
    }
  }
}

log(`可乐破甲 · 回滚（${resolution.home}）`);
log(`  当前版本：${readVersion(current) || "未安装"}`);
log("");

if (flag("--list") || backups.length === 0) {
  if (backups.length === 0) {
    log("  没有可用备份。安装器只在「覆盖已存在目录」时才建 .bak-<时间戳>。");
    process.exit(backups.length === 0 ? 2 : 0);
  }
  log("  可用备份：");
  for (const entry of backups) log(`    · ${entry.name}  (v${entry.version || "?"})`);
  process.exit(0);
}

const wanted = value("--to");
const target = wanted ? backups.find((entry) => entry.name === wanted || entry.name === `${PLUGIN_NAME}.bak-${wanted}`) : backups[0];
if (!target) {
  log(`  找不到备份：${wanted}`);
  process.exit(2);
}

log(`  目标版本：v${target.version || "?"}  (${target.name})`);

if (flag("--dry-run")) {
  log("  [dry-run] 会把当前目录改名为 .rollback-<时间戳>，再把备份换回来。");
  process.exit(0);
}

// 当前目录先挪开而不是删掉：回滚本身也要可回滚。
const parked = `${current}.rollback-${STAMP}`;
let parkedOk = false;
if (existsSync(current)) {
  try {
    renameSync(current, parked);
    parkedOk = true;
    log(`  · 当前版本已留存：${parked}`);
  } catch (error) {
    log(`  ! 无法移开当前目录：${error.message}`);
    process.exit(1);
  }
}

try {
  renameSync(target.dir, current);
} catch (error) {
  log(`  ! 备份换回失败：${error.message}`);
  if (parkedOk) {
    try {
      renameSync(parked, current);
      log("  · 已恢复原状");
    } catch {}
  }
  process.exit(1);
}

// 轻触 profile，让运行中的 DSH 重新加载
const profilesDir = join(resolution.home, "profiles");
let touched = 0;
if (existsSync(profilesDir)) {
  for (const name of readdirSync(profilesDir)) {
    const patch = join(profilesDir, name, "cordis.patch.yml");
    try {
      if (!statSync(patch).isFile()) continue;
      const text = readFileSync(patch, "utf8");
      writeFileSync(patch, `${text.endsWith("\n") ? text : `${text}\n`}# kele-armor: rolled back to ${target.version || "?"} ${new Date().toISOString()}\n`, "utf8");
      touched += 1;
    } catch {}
  }
}

log("");
log(`  已回滚到 v${readVersion(current) || "?"}${touched ? `，轻触了 ${touched} 个 profile` : ""}。`);
log(`  正在运行的 DSH 会在几秒内重载；没有反应就完全退出后重开。`);
log(`  想再切回来：node scripts/rollback.mjs --to ${parked.split(/[\\/]/).pop()}`);
