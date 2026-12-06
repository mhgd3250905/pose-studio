#!/usr/bin/env python3
"""把一个静态目录上传为 Cloudflare Pages 部署（Direct Upload，不需要 wrangler）。

所有账号信息只从环境变量读，脚本里不含任何真实值：
    CF_ACCOUNT_ID       Cloudflare 账号 ID
    CF_API_TOKEN        API 令牌（权限：Account → Cloudflare Pages → Edit）
                        若运行环境由出站代理注入凭据，可不设令牌并设 CF_AUTH_INJECTED=1
    CF_PAGES_PROJECT    Pages 项目名（本项目为 pose-studio）
    CF_PAGES_BRANCH     部署分支：预览用 joint / v4 / bboy …；生产 = main
    CF_I_MEAN_PRODUCTION=1  （或命令行 --i-mean-production）生产部署的显式确认

用法：
    python3 tools/deploy/pages_upload.py <站点目录> [--i-mean-production] [--json out.json]

输出：一行人读结果；--json 时把 API 返回的部署对象（id、url、aliases、latest_stage）写到文件。
安全约定：分支必填；main/production 必须显式确认，否则拒绝。
"""
import os, sys, json, base64, mimetypes

try:
    import blake3, requests
except ImportError:
    sys.exit("missing deps: pip install -r tools/deploy/requirements.txt")

API = os.environ.get("CF_API_BASE", "https://api.cloudflare.com/client/v4")


def env(name, required=True):
    v = os.environ.get(name, "").strip()
    if required and not v:
        sys.exit(f"environment variable {name} is not set")
    return v


def auth_headers():
    tok = env("CF_API_TOKEN", required=False)
    if tok:
        return {"Authorization": "Bearer " + tok}
    if os.environ.get("CF_AUTH_INJECTED") == "1":
        return {}
    sys.exit("set CF_API_TOKEN (or CF_AUTH_INJECTED=1 when a proxy injects credentials)")


def main(argv):
    args, json_out, i = [], None, 0
    while i < len(argv):
        a = argv[i]
        if a == "--json":
            json_out = argv[i + 1]; i += 2; continue
        if not a.startswith("--"):
            args.append(a)
        i += 1
    if len(args) != 1:
        sys.exit(__doc__)
    D = args[0]
    A, P, BR = env("CF_ACCOUNT_ID"), env("CF_PAGES_PROJECT"), env("CF_PAGES_BRANCH")
    prod_ok = "--i-mean-production" in argv or os.environ.get("CF_I_MEAN_PRODUCTION") == "1"
    if BR in ("main", "production") and not prod_ok:
        sys.exit("refusing production deploy without --i-mean-production / CF_I_MEAN_PRODUCTION=1")
    if not os.path.isfile(os.path.join(D, "index.html")):
        sys.exit(f"{D} has no index.html — wrong directory?")
    AUTH = auth_headers()

    r = requests.get(f"{API}/accounts/{A}/pages/projects/{P}/upload-token", headers=AUTH, timeout=60).json()
    if not r.get("success"):
        sys.exit(f"upload-token failed: {r.get('errors')}")
    H = {"Authorization": "Bearer " + r["result"]["jwt"]}

    files, special = {}, {}
    for root, _, fs in os.walk(D):
        for f in fs:
            p = os.path.join(root, f)
            rel = "/" + os.path.relpath(p, D).replace(os.sep, "/")
            if rel in ("/_headers", "/_redirects", "/_routes.json"):
                special[rel[1:]] = p
                continue
            b = base64.b64encode(open(p, "rb").read()).decode()
            ext = os.path.splitext(f)[1][1:]
            h = blake3.blake3((b + ext).encode()).hexdigest()[:32]
            files[rel] = (h, b, mimetypes.guess_type(f)[0] or "application/octet-stream")

    hashes = list({v[0] for v in files.values()})
    cm = requests.post(f"{API}/pages/assets/check-missing", headers=H, json={"hashes": hashes}, timeout=120).json()
    if not cm.get("success", True) and "result" not in cm:
        sys.exit(f"check-missing failed: {cm.get('errors')}")
    miss = set(cm["result"])
    batch, size = [], 0

    def flush():
        nonlocal batch, size
        if batch:
            rr = requests.post(f"{API}/pages/assets/upload", headers=H, json=batch, timeout=600).json()
            if not rr.get("success"):
                sys.exit(f"asset upload failed: {rr.get('errors')}")
        batch, size = [], 0

    seen = set()
    for rel, (h, b, ct) in files.items():
        if h in miss and h not in seen:
            seen.add(h)
            batch.append({"key": h, "value": b, "metadata": {"contentType": ct}, "base64": True})
            size += len(b)
            if size > 20_000_000 or len(batch) >= 500:
                flush()
    flush()
    requests.post(f"{API}/pages/assets/upsert-hashes", headers=H, json={"hashes": hashes}, timeout=120)

    manifest = {k: v[0] for k, v in files.items()}
    mf = {"manifest": (None, json.dumps(manifest)), "branch": (None, BR)}
    for k, p in special.items():
        mf[k] = (k, open(p, "rb"))
    r = requests.post(f"{API}/accounts/{A}/pages/projects/{P}/deployments", headers=AUTH, files=mf, timeout=300).json()
    res = r.get("result") or {}
    print(r.get("success"), r.get("errors"), res.get("url"), len(files) + len(special), "files,", len(miss), "uploaded")
    if json_out:
        json.dump(res, open(json_out, "w"), ensure_ascii=False, indent=1)
    return 0 if r.get("success") else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
