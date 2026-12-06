#!/usr/bin/env bash
# 用符号链接把 tools/joint/<部位>/<原目录名> 还原成原沙箱的扁平版本根 <PS_JOINT>/<原目录名>，
# 让脚本里的 ${PS_JOINT}/<原目录名>/… 路径能用。数据（候选 glb、site、qa、扫描输出）不在仓库，
# 从 Drive 存档（docs/ARTIFACTS.md）解包到同一根目录下即可叠加。
# 用法：tools/joint/mkroot.sh [目标目录，默认 $PS_JOINT]
# 注意：Node 默认按真实路径解析 import；跨目录相对 import 需 `node --preserve-symlinks --preserve-symlinks-main`。
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DST="${1:-${PS_JOINT:?set PS_JOINT or pass a dir}}"; mkdir -p "$DST"
for part in "$HERE"/*/; do
  p="$(basename "$part")"; [ "$p" = node_modules ] && continue
  for d in "$part"*/; do
    n="$(basename "$d")"; [ -e "$DST/$n" ] && { echo "skip existing $DST/$n"; continue; }
    if [ "$p" = common ] && [ "$n" = tools ]; then ln -s "$d" "$DST/tools"; continue; fi
    [ "$p" = common ] && continue
    ln -s "${d%/}" "$DST/$n"
  done
done
echo "flat root ready: $DST"
