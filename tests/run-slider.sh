#!/usr/bin/env bash
# 滑块回归：bash tests/run-slider.sh <站点目录或URL> <输出前缀> [sweep|btn|all]
# sweep = 手机触摸 + 电脑鼠标，全关节×三轴，限位开/关；btn = 手机数值框/拖动精度 + 电脑 −/+ 按钮。一次一个浏览器，依次跑。
set -u
cd "$(dirname "$0")/.."
[ -f tests/env.sh ] && source tests/env.sh
T="$1"; O="$2"; W="${3:-all}"; mkdir -p "$(dirname "$O")"
if [ "$W" != btn ]; then
  for m in touch mouse; do
    node tests/slider.mjs "$T" "$O" $m all on 40 > "$O-$m-on.log" 2>&1
    node tests/slider.mjs "$T" "$O" $m all off 40 > "$O-$m-off.log" 2>&1
  done
fi
if [ "$W" != sweep ]; then
  node tests/slider.mjs "$T" "$O" btn all both > "$O-btn.log" 2>&1
  node tests/slider.mjs "$T" "$O" btnd all both > "$O-btnd.log" 2>&1
fi
echo DONE
