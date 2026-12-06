#!/usr/bin/env python3
"""查询 Cloudflare Pages 部署状态（latest_stage）。

用法：
    python3 tools/deploy/pages_status.py <部署id或前8位> [--wait 300]
    python3 tools/deploy/pages_status.py --list [N]      # 最近 N 个部署（默认 10）

环境变量同 pages_upload.py：CF_ACCOUNT_ID、CF_API_TOKEN（或 CF_AUTH_INJECTED=1）、CF_PAGES_PROJECT。
--wait：轮询直到 latest_stage 为 deploy/success 或失败（秒数为上限）。成功退出码 0。
"""
import os, sys, time, json
import requests
from pages_upload import env, auth_headers, API


def deployments(A, P, H, n=25):
    r = requests.get(f"{API}/accounts/{A}/pages/projects/{P}/deployments", headers=H,
                     params={"per_page": n}, timeout=60).json()
    if not r.get("success"):
        sys.exit(f"list deployments failed: {r.get('errors')}")
    return r["result"]


def line(d):
    st = d.get("latest_stage") or {}
    br = (d.get("deployment_trigger") or {}).get("metadata", {}).get("branch")
    return f"{d['id']} {br} {d.get('url')} {st.get('name')} {st.get('status')} {d.get('aliases')} {d.get('created_on')}"


def main(argv):
    A, P = env("CF_ACCOUNT_ID"), env("CF_PAGES_PROJECT")
    H = auth_headers()
    if argv and argv[0] == "--list":
        n = int(argv[1]) if len(argv) > 1 else 10
        for d in deployments(A, P, H, n):
            print(line(d))
        return 0
    if not argv:
        sys.exit(__doc__)
    want = argv[0]
    limit = int(argv[argv.index("--wait") + 1]) if "--wait" in argv else 0
    t0 = time.time()
    while True:
        hit = [d for d in deployments(A, P, H) if d["id"].startswith(want)]
        if not hit:
            sys.exit(f"deployment {want} not found")
        d = hit[0]
        st = d.get("latest_stage") or {}
        print(line(d), flush=True)
        if st.get("name") == "deploy" and st.get("status") == "success":
            return 0
        if st.get("status") in ("failure", "canceled"):
            return 2
        if time.time() - t0 > limit:
            return 3
        time.sleep(10)


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
