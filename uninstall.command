#!/bin/bash
# 可乐破甲 · macOS 双击卸载
#
# 默认只从 profile 摘掉插件、保留插件目录（方便回滚）。
# 想连目录一起删：先跑一次本脚本，再在终端执行 ./uninstall.sh --purge
cd "$(dirname "$0")" || exit 1

echo "=================================="
echo "  可乐破甲 · macOS 卸载"
echo "=================================="
echo

# 同 install.command：执行位可能被 ZIP 丢掉，退回 bash 显式解释。
if [ -x ./uninstall.sh ]; then
  ./uninstall.sh "$@"
else
  bash ./uninstall.sh "$@"
fi
status=$?

echo
if [ $status -eq 0 ]; then
  echo "完成。完全退出 DSH（⌘Q）再重新打开。"
else
  echo "卸载未完成（退出码 $status）。把上面的输出发给我。"
fi
echo
if [ -t 0 ]; then
  read -n 1 -s -r -p "按任意键关闭这个窗口…"
  echo
fi
exit $status
