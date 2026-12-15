# 可乐破甲 · 便携安装（PowerShell）
#   .\install.ps1                  装进所有 profile
#   .\install.ps1 -Profile desktop 只装 desktop
#   .\install.ps1 -DryRun          只打印计划
param(
  [string]$Profile = "",
  [string]$Home = "",
  [switch]$DryRun,
  [switch]$NoHostPatch,
  [switch]$Force
)

$ErrorActionPreference = "Stop"
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$argv = @()

if ($Profile) { $argv += @("--profile", $Profile) }
if ($Home) { $argv += @("--home", $Home) }
if ($DryRun) { $argv += "--dry-run" }
if ($NoHostPatch) { $argv += "--no-host-patch" }
if ($Force) { $argv += "--force" }

$node = Get-Command node -ErrorAction SilentlyContinue
if ($node) {
  & $node.Source (Join-Path $here "install.mjs") @argv
  exit $LASTEXITCODE
}

$exe = Join-Path $env:LOCALAPPDATA "Programs\DeepSeek Harness\DeepSeek Harness.exe"
if (Test-Path $exe) {
  Write-Host "[i] 没找到 Node.js，改用 DeepSeek Harness 自带运行时..."
  $env:ELECTRON_RUN_AS_NODE = "1"
  & $exe (Join-Path $here "install.mjs") @argv
  exit $LASTEXITCODE
}

Write-Host "[x] 没找到 Node.js，也没找到 DeepSeek Harness。" -ForegroundColor Red
Write-Host "    先装 DSH（或 Node.js 18+），再运行本脚本。"
exit 1
