#!/usr/bin/env python3
"""逐文件回读线上内容并与本地站点目录核对 md5。

用法：
    python3 tools/deploy/readback.py <站点目录> <基址> [--out report.txt]
    基址例：https://d9275ad2.pose-studio.pages.dev 或 https://joint.pose-studio.pages.dev

规则：index.html 从 "/" 读；_headers/_redirects/_routes.json 不作为文件回读（以响应头核对）；
每个请求带随机查询串绕过缓存。全部一致退出码 0，否则 1。
"""
import os, sys, hashlib, random
import requests

SKIP = {"_headers", "_redirects", "_routes.json"}


def main(argv):
    if len(argv) < 2:
        sys.exit(__doc__)
    D, B = argv[0], argv[1].rstrip("/")
    out = argv[argv.index("--out") + 1] if "--out" in argv else None
    ok, bad, lines = 0, 0, []
    rels = sorted(os.path.relpath(os.path.join(r, f), D).replace(os.sep, "/")
                  for r, _, fs in os.walk(D) for f in fs)
    for rel in rels:
        if rel in SKIP:
            continue
        local = hashlib.md5(open(os.path.join(D, rel), "rb").read()).hexdigest()
        url = f"{B}/" if rel == "index.html" else f"{B}/{rel}"
        try:
            resp = requests.get(url, params={"rb": random.randint(0, 1 << 30)}, timeout=120)
            remote = hashlib.md5(resp.content).hexdigest() if resp.ok else f"HTTP{resp.status_code}"
        except requests.RequestException as e:
            remote = f"ERR {type(e).__name__}"
        if remote == local:
            ok += 1
        else:
            bad += 1
            lines.append(f"MISMATCH {rel} local {local} remote {remote}")
    lines.append(f"ok {ok} bad {bad}")
    txt = "\n".join(lines) + "\n"
    print(txt, end="")
    if out:
        open(out, "w").write(txt)
    return 0 if bad == 0 else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
