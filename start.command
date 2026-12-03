#!/bin/zsh
set -e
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

if [[ "${QUOTE_STUDIO_CHECK_ONLY:-}" != '1' ]] && curl -fsS http://127.0.0.1:8787/ 2>/dev/null | /usr/bin/grep -q 'TC International Logistics'; then
  open http://127.0.0.1:8787/
  exit 0
fi

"$node_bin" node_modules/vite/bin/vite.js build --config vite.config.mjs
if [[ "${QUOTE_STUDIO_CHECK_ONLY:-}" == '1' ]]; then exit 0; fi
QUOTE_STUDIO_OPEN_BROWSER=1 "$node_bin" server/start.mjs
