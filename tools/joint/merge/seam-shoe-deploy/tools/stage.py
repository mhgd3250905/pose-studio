import os
import sys, requests, time
A=os.environ["CF_ACCOUNT_ID"]; API="https://api.cloudflare.com/client/v4"
for i in range(20):
  r=requests.get(f"{API}/accounts/{A}/pages/projects/pose-studio/deployments/{sys.argv[1]}").json()["result"]
  s=r["latest_stage"]; print(s["name"], s["status"], r["deployment_trigger"]["metadata"].get("branch"), r.get("aliases"))
  if s["name"]=="deploy" and s["status"] in ("success","failure"): break
  time.sleep(5)
