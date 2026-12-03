#!/usr/bin/env bash
# UI 截图集：bash tests/run-shots.sh <站点目录或URL> <输出目录> <light|dark|light,dark> <部分...>（例：a b c）
set -u
cd "$(dirname "$0")/.."
[ -f tests/env.sh ] && source tests/env.sh
S=$1; O=$2; T=$3; shift 3; mkdir -p "$O"
for p in "$@"; do node tests/uishots.mjs "$S" "$O" "$T" "$p" >> "$O.log" 2>&1; done
echo DONE >> "$O.log"
