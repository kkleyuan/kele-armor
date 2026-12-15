@echo off
chcp 65001 >nul
setlocal
set "HERE=%~dp0"
where node >nul 2>nul
if not errorlevel 1 (
  node "%HERE%uninstall.mjs" %*
  goto :done
)
set "EXE=%LOCALAPPDATA%\Programs\DeepSeek Harness\DeepSeek Harness.exe"
if exist "%EXE%" (
  set "ELECTRON_RUN_AS_NODE=1"
  "%EXE%" "%HERE%uninstall.mjs" %*
  goto :done
)
echo [x] 没找到可用的运行时。
:done
if "%~1"=="" pause
