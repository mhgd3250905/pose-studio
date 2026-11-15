#!/usr/bin/env python3
"""把一个静态目录直接上传为 Cloudflare Pages 部署（Direct Upload，不需要 wrangler）。

用法：
    export CLOUDFLARE_API_TOKEN=<你的-Cloudflare-API-令牌>   # 需要 Account → Cloudflare Pages → Edit 权限
    export CF_ACCOUNT_ID=<你的-Cloudflare-账号-ID>
    pip install requests blake3
    python3 tools/pages_upload.py site pose-studio v4                         # 预览分支 v4
    python3 tools/pages_upload.py site pose-studio main --i-mean-production   # 生产（pose.uuugk.win），须开哥同意

安全约定：分支参数必填；main/production（生产）必须额外带 --i-mean-production。
脚本本身不含任何密钥，令牌与账号 ID 只从环境变量读。
"""
import os, sys, json, base64, mimetypes
import blake3, requests

if len(sys.argv) < 4:
    sys.exit("usage: pages_upload.py <dir> <project> <branch> [--i-mean-production]")
D, P, BR = sys.argv[1], sys.argv[2], sys.argv[3]
if BR in ("main", "production") and "--i-mean-production" not in sys.argv:
    sys.exit("refusing production deploy without --i-mean-production")
TOKEN = os.environ.get("CLOUDFLARE_API_TOKEN"); A = os.environ.get("CF_ACCOUNT_ID")
if not TOKEN or not A:
    sys.exit("set CLOUDFLARE_API_TOKEN and CF_ACCOUNT_ID")
API = "https://api.cloudflare.com/client/v4"
AUTH = {"Authorization": "Bearer " + TOKEN}

r = requests.get(f"{API}/accounts/{A}/pages/projects/{P}/upload-token", headers=AUTH).json()
if not r.get("success"):
    sys.exit(f"upload-token failed: {r.get('errors')}")
H = {"Authorization": "Bearer " + r["result"]["jwt"]}

files, special = {}, {}
for root, _, fs in os.walk(D):
    for f in fs:
        p = os.path.join(root, f); rel = "/" + os.path.relpath(p, D).replace(os.sep, "/")
        if rel in ("/_headers", "/_redirects", "/_routes.json"):
            special[rel[1:]] = p; continue
        b = base64.b64encode(open(p, "rb").read()).decode()
        ext = os.path.splitext(f)[1][1:]
        h = blake3.blake3((b + ext).encode()).hexdigest()[:32]
        files[rel] = (h, b, mimetypes.guess_type(f)[0] or "application/octet-stream")

hashes = list({v[0] for v in files.values()})
miss = set(requests.post(f"{API}/pages/assets/check-missing", headers=H, json={"hashes": hashes}).json()["result"])
batch, size = [], 0
def flush():
    global batch, size
    if batch:
        rr = requests.post(f"{API}/pages/assets/upload", headers=H, json=batch).json(); assert rr["success"], rr
    batch, size = [], 0
seen = set()
for rel, (h, b, ct) in files.items():
    if h in miss and h not in seen:
        seen.add(h); batch.append({"key": h, "value": b, "metadata": {"contentType": ct}, "base64": True}); size += len(b)
        if size > 20_000_000 or len(batch) >= 500: flush()
flush()
requests.post(f"{API}/pages/assets/upsert-hashes", headers=H, json={"hashes": hashes})

manifest = {k: v[0] for k, v in files.items()}
mf = {"manifest": (None, json.dumps(manifest)), "branch": (None, BR)}
for k, p in special.items(): mf[k] = (k, open(p, "rb"))
r = requests.post(f"{API}/accounts/{A}/pages/projects/{P}/deployments", headers=AUTH, files=mf).json()
print(r["success"], r.get("errors"), (r.get("result") or {}).get("url"), len(files), "files,", len(miss), "uploaded")
