# a5e-deploy（2026-12-05，未部署：full/jointfab 同一问题第二次失败即停）
site = seam-shoe-deploy/site（4015cf3c）只换 model/coach-v6j.glb → d178ef0b、jointfix.js → 8bac7914（diff -rq 只两项；与 armpit-a5/site 一致）。
builder 重放：node armpit-a5/tools/sa-corr.mjs seam-shoe-deploy/site/model/coach-v6j.glb(098b646d) armpit-a5/a5e.json → d178ef0b ✓。
页面=CPU：qa/pagecheck.txt，19 姿势（seam-shoe 15 + STAND + S-x0-y{-45,0,25}-z-67），衬衫/裤 minusREST 0（kaige 衬衫 0.034 mm 同底版），corrSA cpu−page 0，errs []。
测试（qa/tests/）：heap / 43.5→8.8 MB、morph 219；jointr3 17/17；jointr1 13/1（12 根辅助骨）；smoke errs 0；side1 12/0；side2 首轮 CRASH、重跑 4/0；
full 两次都在 D4 撤销 toast 点击超时 CRASH（10 项 0 挂）；jointfab 两次都在开局 isVisible('#modal') 30 s 超时 CRASH（0 项）。两轮负载都 ~3–4.3（spine-f2 子任务 CPU 占用），未能空闲重跑。
续跑：等全机空闲后 `tools/run.sh full jointfab`，过基线再部署（步骤见上级任务）；对比图任务 build/jobs-compare.json + tools/pshots.mjs 已备好未跑。
