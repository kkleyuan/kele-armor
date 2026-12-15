#!/bin/bash
# 可乐破甲 · macOS 双击安装
#
# 双击运行即可。Finder 里的 PATH 很短（/usr/bin:/bin:/usr/sbin:/sbin），
# install.sh 会依次找 PATH → Homebrew → 版本管理器 → DSH 自带的 Electron。
cd "$(dirname "$0")" || exit 1

echo "=================================="
echo "  可乐破甲 · macOS 安装"
echo "=================================="
echo

# 从 ZIP 解压出来的文件常常没有执行位，install.sh 直接跑会 Permission denied。
# 这里先试可执行，不行就用 bash 显式解释一遍，避免「双击一闪而过」。
if [ -x ./install.sh ]; then
  ./install.sh "$@"
else
  bash ./install.sh "$@"
fi
status=$?

echo
if [ $status -eq 0 ]; then
  echo "完成。完全退出 DSH（⌘Q）再重新打开，新会话即生效。"
else
  echo "安装未完成（退出码 $status）。把上面的输出发给我。"
fi
echo
# 非交互调用（管道、CI）下 read 会直接 EOF，别让它吞掉退出码。
if [ -t 0 ]; then
  read -n 1 -s -r -p "按任意键关闭这个窗口…"
  echo
fi
exit $status
