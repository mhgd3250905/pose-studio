#!/usr/bin/env bash
# Explicit, on-demand transient unit only. No enable, daemon-reload or gateway changes.
set -euo pipefail
umask 077
cd /opt/pose-studio
read -r release < selected-id
[[ "$release" =~ ^[0-9a-f]{64}$ ]]
unit=pose-studio-cn.service
mode=${1:-}
until_epoch=$(cat pilot-until)
[[ "$until_epoch" =~ ^[0-9]{10}$ ]]
seconds=$((until_epoch-$(date +%s)))
if ((seconds<60 || seconds>86400)); then echo '试用时间已结束或基线无效，需重新核查套餐。' >&2; exit 1; fi
if systemctl is-active --quiet "$unit"; then
  [[ "$mode" == connect && "$(systemctl show "$unit" -p Description --value)" == "Pose Studio private owner" ]] || exit 1
  exit 0
fi
props=()
while IFS= read -r line; do
  case "$line" in
    CPUWeight=*|CPUQuota=*|MemoryHigh=*|MemoryMax=*|MemorySwapMax=*|TasksMax=*|LimitNOFILE=*|LimitCORE=*|NoNewPrivileges=*|CapabilityBoundingSet=*|PrivateTmp=*|PrivateDevices=*|ProtectHome=*|ProtectSystem=*|ProtectControlGroups=*|ProtectKernelTunables=*|ProtectKernelModules=*|RestrictAddressFamilies=*|IPAddressDeny=*|IPAddressAllow=*|SocketBindDeny=*|SocketBindAllow=*|UMask=*|Nice=*) props+=(-p "$line");;
  esac
done < deploy/studio/pose-studio-cn.service
common=(--quiet --collect --unit="$unit" -p Type=exec -p DynamicUser=yes -p User=pose-studio-cn
  -p WorkingDirectory=/opt/pose-studio -p Restart=no -p TimeoutStopSec=8s -p KillMode=control-group)
runner=(/opt/pose-studio/runtime/bin/node --max-old-space-size=192 /opt/pose-studio/deploy/studio/private-runner.mjs)
case "$mode" in
  probe)
    systemd-run "${common[@]}" "${props[@]}" --description='Pose Studio private check' -p RuntimeDirectory=pose-studio-cn-check -p RuntimeDirectoryMode=0700 -p RuntimeMaxSec=420s "${runner[@]}" probe "$release"
    ;;
  connect)
    state=(-p StateDirectory=pose-studio-cn -p StateDirectoryMode=0700)
    if [[ ! -e /var/lib/pose-studio-cn/owner/cn.sqlite ]]; then
      [[ -t 0 && -t 1 ]] || { echo '需要交互终端创建站主账号。' >&2; exit 1; }
      systemd-run "${common[@]}" "${props[@]}" "${state[@]}" --description='Pose Studio private setup' --pty --wait -p RuntimeMaxSec=600s "${runner[@]}" setup "$release"
      for i in {1..30}; do
        [[ "$(systemctl show "$unit" -p LoadState --value)" == not-found ]] && break
        sleep 0.1
      done
    fi
    seconds=$((until_epoch-$(date +%s)))
    ((seconds>0 && seconds<=86400))
    systemd-run "${common[@]}" "${props[@]}" "${state[@]}" --description='Pose Studio private owner' -p RuntimeMaxSec="${seconds}s" "${runner[@]}" start "$release"
    ;;
  *) exit 2;;
esac
