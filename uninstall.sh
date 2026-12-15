#!/usr/bin/env bash
# 可乐破甲 · 便携卸载（macOS / Linux）
#
#   ./uninstall.sh                     # 从所有 profile 摘掉，保留插件目录
#   ./uninstall.sh --purge             # 连插件目录一起删
#   ./uninstall.sh --home "$HOME/.dsh-rc"
set -eu

DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
HOME_DIR="${HOME:-}"

have() { command -v "$1" >/dev/null 2>&1; }

if have node; then
  exec node "$DIR/uninstall.mjs" "$@"
fi

for candidate in \
  /opt/homebrew/bin/node \
  /usr/local/bin/node \
  "${HOME_DIR}/.volta/bin/node" \
  "${HOME_DIR}/.local/bin/node" \
  /usr/bin/node
do
  if [ -x "$candidate" ]; then
    exec "$candidate" "$DIR/uninstall.mjs" "$@"
  fi
done

for runtime_home in "${DSH_HOME:-}" "${HOME_DIR}/.dsh"; do
  [ -n "$runtime_home" ] || continue
  for node_bin in "$runtime_home"/dsh-runtimes/*/dependencies/node/bin/node; do
    if [ -x "$node_bin" ]; then
      exec "$node_bin" "$DIR/uninstall.mjs" "$@"
    fi
  done
done

for bundle in \
  "/Applications/DeepSeek Harness.app/Contents/MacOS/DeepSeek Harness" \
  "${HOME_DIR}/Applications/DeepSeek Harness.app/Contents/MacOS/DeepSeek Harness"
do
  if [ -x "$bundle" ]; then
    ELECTRON_RUN_AS_NODE=1 exec "$bundle" "$DIR/uninstall.mjs" "$@"
  fi
done

echo "[x] 没找到 node，也没找到 DeepSeek Harness。" >&2
exit 1
