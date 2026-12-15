@echo off
chcp 65001 >nul
setlocal
set "HERE=%~dp0"

where node >nul 2>nul
if not errorlevel 1 (
  node "%HERE%install.mjs" %*
  goto :done
)

set "EXE=%LOCALAPPDATA%\Programs\DeepSeek Harness\DeepSeek Harness.exe"
if exist "%EXE%" (
  echo [i] 没找到 Node.js，改用 DeepSeek Harness 自带运行时...
  set "ELECTRON_RUN_AS_NODE=1"
  "%EXE%" "%HERE%install.mjs" %*
  goto :done
)

echo [x] 没找到 Node.js，也没找到 DeepSeek Harness。
echo     先装 DSH（或 Node.js 18+），再双击本文件。

:done
if "%~1"=="" pause
