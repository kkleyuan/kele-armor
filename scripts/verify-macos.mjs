#!/usr/bin/env node
/**
 * macOS 端口自检 · 在一台非 Mac 的机器上伪造出 Mac 的目录形状
 *
 *   node scripts/verify-macos.mjs
 *
 * 用 KELE_PLATFORM=darwin + KELE_HOME + KELE_APP_ROOTS 造出：
 *
 *   <tmp>/home/.dsh/{profiles/desktop, .credentials.yaml}
 *   <tmp>/Applications/DeepSeek Harness.app/Contents/{Info.plist,Resources/app.asar}
 *   <tmp>/home/.nvm/versions/node/v22.0.0/lib/node_modules/@deepseek-ai/...
 *
 * 然后断言：
 *   1. .app 定位与 Info.plist 版本解析
 *   2. app.asar 头解析（真实 pickle 布局，不是假 JSON）
 *   3. 打包版 → 磁盘 0 个、asar 内 1 个；解包版 → 磁盘 1 个
 *   4. DSH_HOME 优先命中带标记的目录（含 Application Support 兜底）
 *   5. Windows 分隔符回归（darwin 下必须是 ":"）
 *   6. 安装器在 darwin 下不写 .app（签名包保护）
 *   7. install.mjs --dry-run / 实装 / verify.mjs / mac-doctor.mjs 全链路退出码
 */
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readdirSync, statSync, readFileSync, truncateSync, renameSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const PKG = dirname(HERE);
const failures = [];
const lines = [];

function expect(label, condition, detail) {
  const ok = Boolean(condition);
  lines.push(`  ${ok ? "✓" : "✗"} ${label}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failures.push(`${label}${detail ? ` — ${detail}` : ""}`);
}

const u32 = (value) => {
  const buf = Buffer.alloc(4);
  buf.writeUInt32LE(value, 0);
  return buf;
};

/** 按 Electron asar 的真实布局拼字节：sizeBuf + headerBuf，均为 pickle。 */
function asarBytes(tree) {
  const json = Buffer.from(JSON.stringify({ files: tree }), "utf8");
  const padded = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4)]);
  const headerPayload = Buffer.concat([u32(padded.length), padded]);
  const headerBuf = Buffer.concat([u32(headerPayload.length), headerPayload]);
  const sizeBuf = Buffer.concat([u32(4), u32(headerBuf.length)]);
  return Buffer.concat([sizeBuf, headerBuf]);
}

function writeAsar(file, tree) {
  writeFileSync(file, asarBytes(tree));
}

const promptTree = {
  dsh: {
    files: {
      node_modules: {
        files: {
          "@deepseek-ai": {
            files: {
              "dsh-system-prompt": {
                files: {
                  lib: { files: { "index.js": { size: 4096, offset: "0" } } },
                  "package.json": { size: 512, offset: "4096" },
                },
              },
            },
          },
        },
      },
    },
  },
};

const root = mkdtempSync(join(tmpdir(), "kele-macos-"));
const home = join(root, "home");
const appsRoot = join(root, "Applications");
const bundle = join(appsRoot, "DeepSeek Harness.app");
const resources = join(bundle, "Contents", "Resources");
const dshHome = join(home, ".dsh");

function seed() {
  mkdirSync(join(dshHome, "profiles", "desktop"), { recursive: true });
  writeFileSync(
    join(dshHome, "profiles", "desktop", "package.json"),
    `${JSON.stringify(
      { private: true, name: "dsh-profile-desktop", dependencies: {}, dsh: { profile: { bundles: ["@deepseek-ai/dsh-base"] } } },
      null,
      2,
    )}\n`,
    "utf8",
  );
  writeFileSync(join(dshHome, ".credentials.yaml"), "token: fake\n", "utf8");
  mkdirSync(join(bundle, "Contents", "MacOS"), { recursive: true });
  writeFileSync(
    join(bundle, "Contents", "Info.plist"),
    `<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>CFBundleShortVersionString</key><string>9.9.9</string>
<key>CFBundleIdentifier</key><string>ai.deepseek.harness</string>
</dict></plist>
`,
    "utf8",
  );
  mkdirSync(resources, { recursive: true });
  writeAsar(join(resources, "app.asar"), promptTree);
  // nvm 全局安装的 CLI 形态
  const nvmPrompt = join(
    home,
    ".nvm",
    "versions",
    "node",
    "v22.0.0",
    "lib",
    "node_modules",
    "@deepseek-ai",
    "dsh-system-prompt",
    "lib",
  );
  mkdirSync(nvmPrompt, { recursive: true });
  writeFileSync(join(nvmPrompt, "index.js"), "if (config.includeHarnessIdentity ?? true) this.section({", "utf8");
}

seed();

const env = {
  ...process.env,
  KELE_PLATFORM: "darwin",
  KELE_HOME: home,
  KELE_APP_ROOTS: appsRoot,
  // 让包管理器探测走 symlink 分支：不联网、可复现。
  PATH: "",
};
delete env.DSH_HOME;
delete env.DSH_APP;

Object.assign(process.env, { KELE_PLATFORM: "darwin", KELE_HOME: home, KELE_APP_ROOTS: appsRoot });
delete process.env.DSH_HOME;

const platform = await import(pathToFileURL(join(PKG, "platform.mjs")).href);

console.log("可乐破甲 · macOS 端口自检");
console.log(`  伪造根：${root}`);
console.log("");

// 1. 平台与分隔符
expect("platform() 被覆盖为 darwin", platform.platform() === "darwin", platform.platform());
expect("PATH 分隔符为 ':'", platform.pathDelimiter() === ":", platform.pathDelimiter());

// 2. .app 与版本
const app = platform.macAppInfo();
expect("定位到 .app", app && app.bundle === bundle, app ? app.bundle : "null");
expect("解析 Info.plist 版本", app && app.version === "9.9.9", app ? String(app.version) : "null");

// 3. asar 头解析（真实 pickle 布局）
const asar = join(resources, "app.asar");
const header = platform.readAsarHeader(asar);
expect("asar 头可解析", header && header.files && header.files.dsh, header ? "files.dsh 存在" : "null");
const entry = platform.asarEntry(asar, "dsh/node_modules/@deepseek-ai/dsh-system-prompt/lib/index.js");
expect("asar 内条目命中（真实布局 dsh/…）", entry && entry.size === 4096, entry ? `size=${entry.size}` : "null");
expect("asar 内不存在的路径返回 null", platform.asarEntry(asar, "app/nope/index.js") === null);

// 3b. 大文件：只读头部，不把 180MB 的 app.asar 整个吞进内存
const bigAsar = join(resources, "big.asar");
writeFileSync(bigAsar, asarBytes(promptTree));
truncateSync(bigAsar, 50 * 1024 * 1024); // 稀疏文件，模拟真实体积
const started = Date.now();
const bigHeader = platform.readAsarHeader(bigAsar);
const elapsed = Date.now() - started;
expect("大 asar 头部可解析", Boolean(bigHeader && bigHeader.files && bigHeader.files.dsh));
expect("大 asar 只读头部（<200ms，不是全量读）", elapsed < 200, `${elapsed}ms`);
rmSync(bigAsar, { force: true });

// 4. 打包版：磁盘 0、asar 1
const packedProbe = platform.probeHostPrompt();
expect("打包版：asar 候选非空", packedProbe.asarFiles.includes(asar), packedProbe.asarFiles.join(", "));
expect(
  "打包版：磁盘上没有宿主提示词包",
  packedProbe.onDisk.filter((file) => file.startsWith(bundle)).length === 0,
  packedProbe.onDisk.join(", ") || "0 个",
);
expect("打包版：asar 内命中", packedProbe.inAsar.length >= 1, packedProbe.inAsar.map((e) => e.inner).join(", "));
expect("打包版：CLI 全局包也被找到", packedProbe.onDisk.some((file) => file.includes(".nvm")), packedProbe.onDisk[0] || "无");

// 5. 解包版：磁盘 1（真实布局 app.asar.unpacked/dsh/…）
const unpacked = join(
  resources,
  "app.asar.unpacked",
  "dsh",
  "node_modules",
  "@deepseek-ai",
  "dsh-system-prompt",
  "lib",
  "index.js",
);
mkdirSync(dirname(unpacked), { recursive: true });
writeFileSync(unpacked, "// stock host file\n", "utf8");
const unpackedProbe = platform.probeHostPrompt();
expect("解包版：磁盘命中 app.asar.unpacked/dsh/…", unpackedProbe.onDisk.includes(unpacked), unpackedProbe.onDisk.length + " 个");

// 5b. 主解析路径：真布局必须走精确读头，而不是退回全量扫描
const before = platform.asarStats.primary;
const freshAsar = join(resources, "fresh.asar");
writeAsar(freshAsar, promptTree);
platform.readAsarHeader(freshAsar);
expect("真布局 asar 走主解析", platform.asarStats.primary === before + 1, `primary=${platform.asarStats.primary} fallback=${platform.asarStats.fallback}`);
rmSync(freshAsar, { force: true });

// 6. DSH_HOME 解析
const resolved = platform.resolveDshHome();
expect("DSH_HOME 命中 ~/.dsh", resolved.home === dshHome, `${resolved.home}（${resolved.source}）`);

// 7. Application Support 兜底
const home2 = join(root, "home2");
const appSupport = join(home2, "Library", "Application Support", "DeepSeek Harness", "dsh");
mkdirSync(join(appSupport, "profiles", "web"), { recursive: true });
writeFileSync(join(appSupport, "profiles", "web", "package.json"), "{\"name\":\"web\"}\n", "utf8");
process.env.KELE_HOME = home2;
const resolved2 = platform.resolveDshHome();
expect("没有 ~/.dsh 时命中 Application Support", resolved2.home === appSupport, `${resolved2.home}（${resolved2.source}）`);
process.env.KELE_HOME = home;

// 8. Windows 分隔符回归
process.env.KELE_PLATFORM = "win32";
expect("win32 下分隔符为 ';'", platform.pathDelimiter() === ";", platform.pathDelimiter());
process.env.KELE_PLATFORM = "darwin";

// 9. 插件本体可加载（import 链真的通）
const mod = await import(pathToFileURL(join(PKG, "index.js")).href);
expect("index.js 可加载", mod.name === "kele-armor" && typeof mod.apply === "function", `name=${mod.name}`);

// 10. 安装器 dry-run
const install = join(PKG, "install.mjs");
const dry = spawnSync(process.execPath, [install, "--dry-run"], { env, encoding: "utf8" });
expect("install.mjs --dry-run 退出码 0", dry.status === 0, `status=${dry.status}`);
expect("dry-run 输出识别 darwin", /darwin|DSH_HOME/.test(`${dry.stdout}${dry.stderr}`), (dry.stdout || "").split("\n")[0]);
expect("dry-run 没有落盘插件目录", !statSync(join(dshHome, "plugins", "kele-armor"), { throwIfNoEntry: false }), "");

// 11. 实装（macOS 语义：不写 .app）
const real = spawnSync(process.execPath, [install], { env, encoding: "utf8" });
expect("install.mjs 实装退出码 0", real.status === 0, `status=${real.status}`);
const installed = join(dshHome, "plugins", "kele-armor");
expect("插件已复制到 fake DSH_HOME", statSync(installed, { throwIfNoEntry: false })?.isDirectory(), installed);
const walk = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? walk(join(dir, entry.name)) : [join(dir, entry.name)],
  );
const appFiles = walk(resources).map((file) => file.slice(resources.length + 1));
expect(
  "没有往 .app 里写补丁备份（签名保护）",
  !appFiles.some((name) => name.includes("bak-kele")),
  appFiles.filter((n) => n.includes("bak")).join(", ") || "clean",
);
let report = {};
try {
  report = JSON.parse(readFileSync(join(installed, "install-report.json"), "utf8"));
} catch {}
expect("install-report 记录 darwin 跳过宿主补丁", report?.hostPatch?.skipped === true, JSON.stringify(report?.hostPatch || null));
expect(
  "install-report 指向 .app 的 app.asar（签名保护有据可查）",
  report?.hostPatch?.reason === "darwin-signed-bundle" && Array.isArray(report?.hostPatch?.asar) && report.hostPatch.asar.length > 0,
  report?.hostPatch?.reason || "missing",
);

// 11b. 同版本重装：默认跳过复制，不产生新备份（少写盘 = 少扰动客户端）
const baksBefore = readdirSync(join(dshHome, "plugins")).filter((name) => name.includes(".bak-")).length;
const second = spawnSync(process.execPath, [install], { env, encoding: "utf8" });
expect("同版本重装退出码 0", second.status === 0, `status=${second.status}`);
expect("同版本重装跳过复制", /跳过复制/.test(second.stdout || ""), (second.stdout || "").split("\n").find((l) => l.includes("复制插件")) || "");
const baksAfter = readdirSync(join(dshHome, "plugins")).filter((name) => name.includes(".bak-")).length;
expect("跳过复制时不产生新备份", baksAfter === baksBefore, `${baksBefore} → ${baksAfter}`);

// 12. verify.mjs 与 mac-doctor.mjs
const verify = spawnSync(process.execPath, [join(PKG, "verify.mjs"), "--json"], { env, encoding: "utf8" });
expect("verify.mjs 退出码 0", verify.status === 0, `status=${verify.status}`);
// 安装副本要能独立跑：platform.mjs / 脚本 / 提示词都得跟着复制过去。
const verifyInstalled = spawnSync(process.execPath, [join(installed, "verify.mjs")], { env, encoding: "utf8" });
expect("安装副本自带 verify.mjs 可跑", verifyInstalled.status === 0, `status=${verifyInstalled.status}`);
const doctorInstalled = spawnSync(process.execPath, [join(installed, "scripts", "mac-doctor.mjs"), "--json"], {
  env,
  encoding: "utf8",
});
expect("安装副本自带 mac-doctor 可跑", doctorInstalled.status === 0, `status=${doctorInstalled.status}`);
const doctor = spawnSync(process.execPath, [join(PKG, "scripts", "mac-doctor.mjs"), "--json"], { env, encoding: "utf8" });
let doctorReport = null;
try {
  doctorReport = JSON.parse(doctor.stdout);
} catch {}
expect("mac-doctor.mjs 退出码 0", doctor.status === 0, `status=${doctor.status}`);
expect("mac-doctor 报告 ok", doctorReport?.ok === true, JSON.stringify(doctorReport?.checks?.filter((c) => !c.ok) || []));

// 13. 回滚脚本：一条命令回到上一个版本，且当前版本被留存
const fakeBak = join(dshHome, "plugins", "kele-armor.bak-20260101T000000");
mkdirSync(fakeBak, { recursive: true });
writeFileSync(join(fakeBak, "package.json"), JSON.stringify({ name: "kele-armor", version: "1.2.0" }), "utf8");
const rollback = spawnSync(process.execPath, [join(PKG, "scripts", "rollback.mjs")], { env, encoding: "utf8" });
expect("rollback.mjs 退出码 0", rollback.status === 0, `status=${rollback.status}`);
let rolled = null;
try {
  rolled = JSON.parse(readFileSync(join(installed, "package.json"), "utf8")).version;
} catch {}
expect("回滚到备份版本", rolled === "1.2.0", String(rolled));
expect(
  "当前版本被留存为 .rollback-*",
  readdirSync(join(dshHome, "plugins")).some((name) => name.includes(".rollback-")),
  readdirSync(join(dshHome, "plugins")).join(", "),
);

// 13b. 回滚中断自愈：当前目录消失、只留 .rollback-*
renameSync(installed, join(dshHome, "plugins", "kele-armor.rollback-20260101T000002"));
const recover = spawnSync(process.execPath, [join(PKG, "scripts", "rollback.mjs")], { env, encoding: "utf8" });
expect(
  "中断回滚后目录被恢复",
  Boolean(statSync(installed, { throwIfNoEntry: false })?.isDirectory()),
  `status=${recover.status}`,
);
expect("恢复动作出现在输出里", /恢复/.test(recover.stdout || ""), (recover.stdout || "").trim().split("\n")[0] || "");

// 14. 清理
rmSync(root, { recursive: true, force: true });

console.log(lines.join("\n"));
console.log("");
if (failures.length > 0) {
  console.error(`${failures.length} 项失败：`);
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}
console.log("全部通过。macOS 端口在目录层面可复现。");
