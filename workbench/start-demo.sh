#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")/.."
for tool in python3 ffmpeg ffprobe; do
  command -v "$tool" >/dev/null || { echo "Missing $tool. See workbench/README.md." >&2; exit 1; }
done
envdir=workbench/.venv
if [[ ! -x "$envdir/bin/python" ]]; then
  python3 -m venv "$envdir"
fi
"$envdir/bin/python" -m pip install --disable-pip-version-check -r workbench/requirements.txt
demo="${CUT_DEMO_DATA:-$HOME/.local/share/cut-index-demo}"
"$envdir/bin/python" -m workbench.app --data "$demo" seed
port="${CUT_PORT:-7361}"
printf 'Open http://127.0.0.1:%s on this computer. Ctrl+C stops the desk.\n' "$port"
exec "$envdir/bin/python" -m workbench.app --data "$demo" serve --port "$port"
