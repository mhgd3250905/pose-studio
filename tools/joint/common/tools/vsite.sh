#!/bin/bash
# vsite.sh <variant.glb> <dir>：临时站点（r3 site/ 软链，只换 coach-v6j.glb）
S=${PS_JOINT:?}/site; D=$2; rm -rf "$D"; mkdir -p "$D/model"
for f in "$S"/*; do b=$(basename "$f"); [ "$b" = model ] || ln -s "$f" "$D/$b"; done
for f in "$S"/model/*; do b=$(basename "$f"); [ "$b" = coach-v6j.glb ] || ln -s "$f" "$D/model/$b"; done
ln -s "$(readlink -f "$1")" "$D/model/coach-v6j.glb"
