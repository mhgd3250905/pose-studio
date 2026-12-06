# tools/joint 运行环境示例：复制为 env.sh（已被 .gitignore 忽略的位置，如仓库外）后按本机修改，再 `source`。
# 归档时把原开发沙箱里写死的绝对路径统一换成了下列环境变量（sh 里是 ${VAR:?}，JS 里是 process.env.VAR，Python 里是 os.environ['VAR']）。

# 原版本根目录（扁平布局：<PS_JOINT>/<原目录名>/…）。用 tools/joint/mkroot.sh 生成符号链接农场即可：
export PS_JOINT="${PS_JOINT:-$HOME/pose-joint-root}"
# 仓库根
export PS_REPO="${PS_REPO:-$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)}"
# 原沙箱工作目录（引用 versions/v5-2026-11-18、versions/model-joint-r1-2026-12-03 等旧版本目录时用；需从 Drive 存档恢复）
export PS_WORK="${PS_WORK:-$HOME/pose-work}"
# 含 three@0.170.0、playwright@1.48.2、meshoptimizer 的 node_modules（见 tools/joint/package.json）
export PS_NODE_MODULES="${PS_NODE_MODULES:-$PS_REPO/tools/joint/node_modules}"
# 无头 Chromium（playwright chromium-1140）可执行文件
export PS_CHROME="${PS_CHROME:-$HOME/.cache/ms-playwright/chromium-1140/chrome-linux/chrome}"
export CHROME="$PS_CHROME" CHROMIUM_PATH="$PS_CHROME" GL="${GL:-swiftshader}"
# 浏览器测试环境（字体）：tools/joint/common/v4test/env.sh
export PS_V4TEST="${PS_V4TEST:-$PS_REPO/tools/joint/common/v4test}"
export PS_FONTS_DIR="${PS_FONTS_DIR:-/usr/share/fonts/opentype/noto}"   # 需含 NotoSansSC.ttf
# 可选：Chromium 运行库目录、sysroot、其它旧归档
export PS_CHROMELIBS="${PS_CHROMELIBS:-}"
export PS_SYSROOT="${PS_SYSROOT:-/}"
export PS_ARCHIVE="${PS_ARCHIVE:-$HOME/pose-archive}"
export PS_WS="${PS_WS:-$HOME}"

# 资源守护（与 docs/RUNBOOK.md 一致）：等待无其他无头 Chromium、可用内存 ≥ 2 GB
waitfree() { while pgrep -x chrome >/dev/null; do sleep 15; done; while [ "$(awk '/MemAvailable/{print int($2/1024)}' /proc/meminfo)" -lt 2048 ]; do sleep 30; done; }
