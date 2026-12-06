import os
import requests,sys
A=os.environ["CF_ACCOUNT_ID"]; P="pose-studio"
r=requests.get(f"https://api.cloudflare.com/client/v4/accounts/{A}/pages/projects/{P}/deployments",params={"per_page":int(sys.argv[1]) if len(sys.argv)>1 else 6},timeout=60).json()
for d in r["result"]:
  print(d["id"],d["deployment_trigger"]["metadata"]["branch"],d["url"],d["latest_stage"]["name"],d["latest_stage"]["status"],d.get("aliases"),d["created_on"])
