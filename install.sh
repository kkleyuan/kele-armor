#!/usr/bin/env bash
# 可乐破甲 · 便携安装（macOS / Linux）
#
#   ./install.sh                       # 装进默认 DSH_HOME
#   ./install.sh --profile desktop     # 只装指定 profile
#   ./install.sh --home "$HOME/.dsh-rc" --dry-run
#   DSH_HOME=/path/to/home ./install.sh
#
# 这个脚本只做一件事：找到一个能用的 node，然后把 install.mjs 原样交出去。
# 路径解析、profile 登记、macOS 收尾全部在 install.mjs 里，GUI 和终端行为一致。
set -eu

DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
HOME_DIR="${HOME:-}"

have() { command -v "$1" >/dev/null 2>&1; }

if have node; then
  exec node "$DIR/install.mjs" "$@"
fi

# 双击 .command 时 PATH 往往只有 /usr/bin:/bin:/usr/sbin:/sbin，
# Homebrew 的 node 不在里面。按 Apple Silicon → Intel → 版本管理器顺序找。
for candidate in \
  /opt/homebrew/bin/node \
  /usr/local/bin/node \
  "${HOME_DIR}/.volta/bin/node" \
  "${HOME_DIR}/.local/bin/node" \
  /usr/bin/node
do
  if [ -x "$candidate" ]; then
    echo "[i] PATH 里没有 node，改用 $candidate"
    exec "$candidate" "$DIR/install.mjs" "$@"
  fi
done

# DSH 桌面版把运行时装在 <DSH_HOME>/dsh-runtimes/<ver>/dependencies/node/bin/node。
# 这是最稳的兜底：不用 Electron、不碰 GUI、不需要用户装 node。
for runtime_home in "${DSH_HOME:-}" "${HOME_DIR}/.dsh"; do
  [ -n "$runtime_home" ] || continue
  for node_bin in "$runtime_home"/dsh-runtimes/*/dependencies/node/bin/node; do
    if [ -x "$node_bin" ]; then
      echo "[i] 复用 DSH 自带 node：$node_bin"
      exec "$node_bin" "$DIR/install.mjs" "$@"
    fi
  done
done

# 最后才用 Electron：某些签名包关掉了 RunAsNode fuse，这时它会拉起 GUI
# 而不是执行脚本，所以放在所有真 node 之后。
for bundle in \
  "/Applications/DeepSeek Harness.app/Contents/MacOS/DeepSeek Harness" \
  "${HOME_DIR}/Applications/DeepSeek Harness.app/Contents/MacOS/DeepSeek Harness"
do
  if [ -x "$bundle" ]; then
    echo "[i] 没找到 node，改用 DeepSeek Harness 自带运行时…"
    ELECTRON_RUN_AS_NODE=1 exec "$bundle" "$DIR/install.mjs" "$@"
  fi
done

echo "[x] 没找到 node，也没找到 DeepSeek Harness。" >&2
echo "    先装 Node.js 18+：brew install node" >&2
exit 1
