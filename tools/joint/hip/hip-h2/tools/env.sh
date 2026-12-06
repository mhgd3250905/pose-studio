source ${PS_V4TEST:?}/env.sh
export CHROME=${PS_CHROME:?} CHROMIUM_PATH=${PS_CHROME:?} GL=swiftshader
# 等待全机无其他无头 Chromium、内存 ≥2GB
waitfree() { while pgrep -x chrome >/dev/null; do sleep 15; done; while [ $(awk '/MemAvailable/{print int($2/1024)}' /proc/meminfo) -lt 2048 ]; do sleep 30; done; }
