#!/bin/bash
# koma の core をそのまま写して 1 つのファイルにする（取り込みの道具は使わない）。--check は写しが古くないかだけ見る
set -euo pipefail
cd "$(dirname "$0")"
core="${KOMA:-../koma}/core/grid.js"
out=package/contents/code/main.js
new="$(printf '// build.sh が作る。直すのは src/ と koma の core/grid.js\n'; cat "$core" src/main.js src/fit.js src/link.js src/restore.js)"
if [ "${1:-}" = --check ]; then [ "$new" = "$(cat "$out")" ] && echo "写しは最新"; exit; fi
mkdir -p "$(dirname "$out")"; printf '%s\n' "$new" > "$out"
