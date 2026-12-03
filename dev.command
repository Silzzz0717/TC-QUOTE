#!/bin/zsh
set -e
setopt NO_BG_NICE
cd "${0:A:h}"

codex_node="$HOME/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node"
if [[ -x /opt/homebrew/bin/node ]]; then
  node_bin=/opt/homebrew/bin/node
elif [[ -x /usr/local/bin/node ]]; then
  node_bin=/usr/local/bin/node
elif [[ -x "$codex_node" ]]; then
  node_bin="$codex_node"
elif command -v node >/dev/null 2>&1; then
  node_bin="$(command -v node)"
else
  echo '未找到 Node.js。请先安装 Node.js 24。' >&2
  exit 1
fi

if [[ ! -f node_modules/vite/bin/vite.js ]]; then
  echo '缺少项目依赖。请先安装依赖；详见 README.md。' >&2
  exit 1
fi

if [[ "${QUOTE_STUDIO_CHECK_ONLY:-}" == '1' ]]; then exit 0; fi

if lsof -nP -iTCP:8787 -sTCP:LISTEN >/dev/null 2>&1; then
  echo '已有本机报价服务运行。请先关闭原来的终端窗口，再双击 dev.command。' >&2
  exit 1
fi

"$node_bin" --watch server/start.mjs &
api_pid=$!
"$node_bin" node_modules/vite/bin/vite.js --config vite.config.mjs --host 127.0.0.1 --port 5173 --strictPort &
web_pid=$!

cleanup() {
  kill "$api_pid" "$web_pid" 2>/dev/null || true
  wait "$api_pid" "$web_pid" 2>/dev/null || true
}
trap cleanup EXIT INT TERM

ready=0
for attempt in {1..60}; do
  if curl -fsS http://127.0.0.1:5173/ >/dev/null 2>&1; then
    open http://127.0.0.1:5173/
    ready=1
    break
  fi
  if ! kill -0 "$api_pid" 2>/dev/null || ! kill -0 "$web_pid" 2>/dev/null; then
    echo '开发服务启动失败，请查看上方错误。' >&2
    exit 1
  fi
  sleep 0.25
done
if [[ "$ready" != '1' ]]; then
  echo '网页启动超时，请查看上方错误。' >&2
  exit 1
fi

wait "$web_pid"
