# joint-k1b

> 部位：knee｜状态：已部署 → 过程版｜部署：12e94f0c（#34）
> 摘要：e1a + k1b 合并部署目录
> 脚本与参数：`tools/joint/knee/joint-k1b/`（数据与候选 glb 在 Drive 存档，见 `docs/ARTIFACTS.md`）
> 以下为原版本目录 README / REPORT / progress 原文汇总（沙箱绝对路径已换成 `$PS_*` 环境变量名）。


---

## 原文：README.md

### joint-k1b：肘 E1 e1a + 膝 K1 k1b 上 joint 预览（2026-12-04 23:46 CST）
- site/ = 仓库 model-joint-r1 @ 90eb2b5（wb3）+ knee-k1/k1b 的 coach-v6j.glb 94547d22、jointfix.js 041cd529、jointcorr.js 288bd782、jointcorr-knee.js 23d09bca（app.js/index.html 未改，按 k1b README §4）。与仓库提交 f78851c 的 site/ 逐字节相同；deploy-MD5SUMS 58 个文件。
- 测试（tools/run.sh，单浏览器顺序，端口 8960–8964，断言未改）：jointr3 17/17；jointr1 13/1（12 根辅助骨，同 wb3 逐条）；smoke 0 错；jointfab 18/18；side 12+4；full 43/44（只挂 T2，同 wb3 逐条，一次跑完）。
- heapcheck（tools/heapcheck.mjs，qa/tests/heap-*.log）：k1b / wb3 峰值 MB：默认 47.5/46.5，?model=v5 69.8/60.3，?model=v3r3 9.4/9.5，?ssol=0 37.9/41.2；morph 78（皮肤 30 + 裤子 48）vs wb3 18；无新控制台错误（v3r3 anim 404 两版同有）。
- 部署 12e94f0c（joint，deploy success）；57 个可读文件 md5 回读一致，_headers 生效（X-Robots-Tag）。
