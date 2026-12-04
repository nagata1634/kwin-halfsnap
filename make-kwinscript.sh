#!/usr/bin/env bash
# Build halfsnap-<version>.kwinscript (zip) for the KDE Store / kpackagetool6 -i.
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
V="$(python3 -c 'import json,sys;print(json.load(open(sys.argv[1]))["KPlugin"]["Version"])' "$HERE/package/metadata.json")"
node "$HERE/build.mjs" >/dev/null && cp "$HERE/dist/readable.js" "$HERE/package/contents/code/main.js"
rm -f "$HERE/halfsnap-$V.kwinscript"
( cd "$HERE/package" && python3 -m zipfile -c "$HERE/halfsnap-$V.kwinscript" $(ls -A) )
echo "halfsnap-$V.kwinscript"
