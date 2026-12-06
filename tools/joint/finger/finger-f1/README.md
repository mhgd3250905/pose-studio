# finger-f1：手指关节体检（2026-12-06，只诊断）
底版 glb 1ec689a1（线上 joint 6bd86583；现网 d9275ad2 的 glb 2fb5df84 手部一致）。site → ../merge-a5f2/site 只读。没改模型、没部署、没提交。
结论与数字见 REPORT.md。续跑：tools/chain.sh（runner 每批前等 /tmp/pose-browser-test.busy 消失且 MemAvailable ≥ 2000 MB；node 用 nice 19；每批 12 个姿势后退出，不常驻）。
