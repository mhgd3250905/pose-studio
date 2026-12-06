#!/usr/bin/env bash
# Pose Studio 部署包装：上传 → 查 latest_stage → 逐文件回读 md5 → 写 deploy-MD5SUMS → 检查 noindex / robots.txt
#
# 用法：
#   tools/deploy/deploy.sh <站点目录> [--out <报告目录>] [--expect <MD5SUMS>] [--i-mean-production]
#   tools/deploy/deploy.sh <站点目录> --verify-only <部署id> [--out <报告目录>]   # 不上传，只核对已有部署
#
# 环境变量（见 docs/DEPLOY.md）：CF_ACCOUNT_ID、CF_API_TOKEN（或 CF_AUTH_INJECTED=1）、
#   CF_PAGES_PROJECT（pose-studio）、CF_PAGES_BRANCH（joint / v4 / bboy …；生产 main）、
#   可选 PYTHON（默认 python3）、CF_PAGES_DOMAIN（默认 pages.dev）、ALLOW_INDEX=1（生产不要求 noindex 时用）。
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PY="${PYTHON:-python3}"
SITE="${1:?usage: deploy.sh <site-dir> [...]}"; shift
OUT="" EXPECT="" VERIFY_ID="" PROD=""
while [ $# -gt 0 ]; do
  case "$1" in
    --out) OUT="$2"; shift 2;;
    --expect) EXPECT="$2"; shift 2;;
    --verify-only) VERIFY_ID="$2"; shift 2;;
    --i-mean-production) PROD="--i-mean-production"; shift;;
    *) echo "unknown arg $1" >&2; exit 64;;
  esac
done
: "${CF_ACCOUNT_ID:?}" "${CF_PAGES_PROJECT:?}" "${CF_PAGES_BRANCH:?}"
DOMAIN="${CF_PAGES_DOMAIN:-pages.dev}"
OUT="${OUT:-$(pwd)/deploy-report-$(date +%Y%m%d-%H%M%S)}"; mkdir -p "$OUT"
SITE="$(cd "$SITE" && pwd)"
log(){ echo "[$(date '+%F %T %Z')] $*" | tee -a "$OUT/deploy.log"; }

# 0. 本地核对
( cd "$SITE" && find . -type f ! -name _headers ! -name _redirects ! -name _routes.json | sed 's|^\./||' | sort | xargs -d '\n' md5sum ) > "$OUT/deploy-MD5SUMS"
log "local files: $(wc -l < "$OUT/deploy-MD5SUMS") (excluding _headers)"
if [ -n "$EXPECT" ]; then
  ( cd "$SITE" && md5sum -c --quiet "$EXPECT" ) && log "expect MD5SUMS ok: $EXPECT" || { log "local site does not match $EXPECT"; exit 1; }
fi

# 1. 上传
if [ -z "$VERIFY_ID" ]; then
  log "upload $SITE -> project $CF_PAGES_PROJECT branch $CF_PAGES_BRANCH"
  "$PY" "$HERE/pages_upload.py" "$SITE" --json "$OUT/deployment.json" $PROD | tee -a "$OUT/deploy.log"
  VERIFY_ID="$("$PY" -c 'import json,sys;print(json.load(open(sys.argv[1]))["id"])' "$OUT/deployment.json")"
fi
SHORT="${VERIFY_ID:0:8}"
log "deployment $VERIFY_ID"

# 2. latest_stage
( cd "$HERE" && "$PY" pages_status.py "$VERIFY_ID" --wait "${STAGE_WAIT:-300}" ) | tee -a "$OUT/deploy.log"

# 3. 逐文件回读（部署号域名 + 分支别名；生产分支别名即生产域名，另行回读）
BASE_ID="https://${SHORT}.${CF_PAGES_PROJECT}.${DOMAIN}"
"$PY" "$HERE/readback.py" "$SITE" "$BASE_ID" --out "$OUT/readback-${SHORT}.txt" | tail -1 | sed "s|^|readback $SHORT: |" | tee -a "$OUT/deploy.log"
if [ "$CF_PAGES_BRANCH" != "main" ] && [ "$CF_PAGES_BRANCH" != "production" ]; then
  BASE_BR="https://${CF_PAGES_BRANCH}.${CF_PAGES_PROJECT}.${DOMAIN}"
  "$PY" "$HERE/readback.py" "$SITE" "$BASE_BR" --out "$OUT/readback-${CF_PAGES_BRANCH}.txt" | tail -1 | sed "s|^|readback $CF_PAGES_BRANCH: |" | tee -a "$OUT/deploy.log"
else
  BASE_BR="https://${CF_PAGES_PROJECT}.${DOMAIN}"
fi

# 4. noindex 与 robots.txt
RC=0
for B in "$BASE_ID" "$BASE_BR"; do
  XR="$(curl -sI --max-time 60 "$B/" | tr -d '\r' | awk -F': ' 'tolower($1)=="x-robots-tag"{print $2}')"
  RB="$(curl -s --max-time 60 "$B/robots.txt?rb=$RANDOM" | tr -d '\r')"
  log "$B x-robots-tag: ${XR:-<none>}"
  if [[ "$XR" != *noindex* ]] && [ "${ALLOW_INDEX:-0}" != 1 ]; then log "FAIL: noindex missing on $B"; RC=1; fi
  if ! grep -qx 'Disallow: /' <<<"$RB" && [ "${ALLOW_INDEX:-0}" != 1 ]; then log "FAIL: robots.txt lacks 'Disallow: /' on $B"; RC=1; fi
done
grep -q '^ok [0-9]* bad 0$' "$OUT/readback-${SHORT}.txt" || RC=1
log "done rc=$RC; report dir $OUT (deploy-MD5SUMS, readback-*.txt, deploy.log)"
exit $RC
