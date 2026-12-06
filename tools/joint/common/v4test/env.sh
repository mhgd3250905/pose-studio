# 无头 Chromium 测试环境（原沙箱 v4test/env.sh 的脱敏版）。
# 需要：PS_FONTS_DIR（含 NotoSansSC 的字体目录）；可选 PS_CHROMELIBS（Chromium 运行库 usr/lib/<arch>）。
: "${PS_FONTS_DIR:?set PS_FONTS_DIR to a dir containing NotoSansSC fonts}"
_here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
export PS_FC_CACHE="${PS_FC_CACHE:-${TMPDIR:-/tmp}/ps-fccache}"
mkdir -p "$PS_FC_CACHE"
sed -e "s#@PS_FONTS_DIR@#${PS_FONTS_DIR}#" -e "s#@PS_FC_CACHE@#${PS_FC_CACHE}#" "$_here/fonts.conf.in" > "$PS_FC_CACHE/fonts.conf"
export FONTCONFIG_FILE="$PS_FC_CACHE/fonts.conf"
[ -n "${PS_CHROMELIBS:-}" ] && export LD_LIBRARY_PATH="${PS_CHROMELIBS}${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
true
