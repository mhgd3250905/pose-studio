#!/usr/bin/env bash
# 本地全套回归：bash tests/run-local.sh [站点目录=site] [输出目录=tests/out]
# 依次跑（一次只开一个浏览器，2 核 8G 机器也能跑完，约 30–60 分钟；滑条全扫最慢）。结果看各 .log 里的 PASS/FAIL。
set -u
cd "$(dirname "$0")/.."
[ -f tests/env.sh ] && source tests/env.sh
S="${1:-site}"; O="${2:-tests/out}"; mkdir -p "$O"
run() { local name="$1"; shift; echo "== $name"; node "$@" > "$O/$name.log" 2>&1; echo "   exit $? → $O/$name.log"; }
run smoke    tests/smoke.mjs   "$S" "$O/smoke"
run jointfab tests/jointfab.mjs "$S" "$O/jointfab"
run jointr1  tests/jointr1.mjs  "$S" "$O/jointr1"     # model-joint-r1：v6j 默认、切 V5、分享码互通
run full     tests/full.mjs    "$S" "$O/full"
run side1    tests/side.mjs    "$S" "$O/side" 1
run side2    tests/side.mjs    "$S" "$O/side" 2
run compat   tests/compat.mjs  "$O/compat" "$S"
run scen     tests/scen.mjs    "$O/scen" "$S"
run mobile-a tests/mobile.mjs  "$S" "$O/mobile" a
run mobile-b tests/mobile.mjs  "$S" "$O/mobile" b
# 悬停提示时序 t2 只认 URL：临时起一个静态服务
( cd "$S" && exec python3 -m http.server 8969 --bind 127.0.0.1 ) > /dev/null 2>&1 & HP=$!; sleep 2
run t2       tests/t2.mjs http://127.0.0.1:8969/ 400
kill $HP
[ "${SKIP_SLIDER:-0}" = 1 ] || bash tests/run-slider.sh "$S" "$O/slider" all
echo "汇总：PASS $(cat "$O"/*.log | grep -c '^PASS')  FAIL $(cat "$O"/*.log | grep -c '^FAIL')"
