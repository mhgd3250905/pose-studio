#!/bin/bash
# smoke → 全量（同 runner 规则）
cd ${PS_JOINT:?}/finger-f1
tools/run.sh site/model/coach-v6j.glb out/poses-smoke.json out/smoke.json 6
tools/run.sh site/model/coach-v6j.glb out/poses-finger.json out/scan.json 12
