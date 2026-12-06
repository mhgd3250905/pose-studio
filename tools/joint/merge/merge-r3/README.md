# merge-r3：第二轮扭转修复合并 → joint 预览 c887cb34（2026-12-07）

## 构成
- `site/` = `rom-r2/snap/site-final`（= 线上 84d2f2eb：生理限位 + 颈 nt1 + 躯干 st1；MD5SUMS 66/66 核对后用 cp 复制，无硬链接）
  + nt2（twist-audit/PATCH.md）：`jointtwist-neck.js` fdee5fb9 → **9313e2b46c135c46bc7ee6b375505516**
  + at1 + ft1b（twist-fix2/PATCH.md）：`jointfix.js` 71466642 → **3c536ed8ffbdc905facc7fada63623b6**、新增 `jointtwist-limb.js` **d70dbde26a42fea84e45eba2528526fb**、`wristfix-r3.js` be2e2b85 → **8356950370a6d2cbba5da1afa3134e71**、`model/coach-v6j.glb` b4f8812f → **9d2e74dbeb0e4418b2210374cfabf147**（先删旧 glb 再拷）。
- 与 `twist-fix2/site-ft1b` 对比：只差 rom 相关的 `app.js`、`index.html`、`style.css`、`mobile.js`、`rom.js`。`jointtwist-limb.js` 由 `jointfix.js` 静态 import，`app.js`/`index.html` 不用改（site-ft1b 相对 spine-twist/site-st 也没改这两个文件）。
- 页面版本串 `r3a+nt1+st1+nt2+at1+ft1b`，neckTwist.mode `cap2`，limbTwist.skeletons 2，wristfix rev `r3b+ft1`。
- 背景决定（主代理）：nt2 在旧 UI 颈 ±60 有 3 个轮廓尖点变差（生理限位 45 以内为 0，限位默认开时到不了 60），接受合入；躯干门 tf1、肩 sh1、膝屈 90 + 扭转不合。

## 测试（qa/tests/、qa/pagecheck/；断言未改）
| 测试 | 结果 | 基线（rom-r2 84d2f2eb） |
|---|---|---|
| stcheck（`tools/stcheck.mjs`，只把期望版本串改为新串，并加 cap2 / limbTwist 2 检查） | PASS：限位关转下身 ±30 φ = [±27.6, ±15.62]；开 → [7.36, 4.17]、腰椎 8°；errs [] | 同值 |
| rom.mjs 页面 | 17/17 | 17/17 |
| fullg（full + D4 守卫） | 44 项只挂 T2 hover tip（D4 兜底触发一次：toast 点击 8 s 超时 → element.click） | 43/44 只挂 T2 |
| jointr3 | ALL PASS | ALL PASS |
| jointr1 | 13/1，只挂「默认入口 = v6j（12 根肩髋辅助骨…）」 | 同 |
| smoke | errs [] | 同 |
| jointfab | 18/18 | 18/18 |
| side1 | 11/12，只挂 N8（lo 0.69004 mm / 0.05273°，v 23.1，与基线逐值相同；测试起点胸椎 (25,0,5) 超新限位，已判前提冲突） | 同 |
| side2 | 4/0 | 4/0 |
| 堆峰 ×3（`/`） | 42.2 / 43.9 / 38.8 MB，中位 **42.2 MB**；`?model=v3r3` 的 404 同基线 | 中位 47.3 |
| 页面 = CPU（足/前臂 12 姿势，`qa/pagecheck/pc-c.txt`） | 与 twist-fix2 `qa/pagecheck-ft1b.txt` 逐行相同：小腿 φ 页面 = CPU（10 / −10 / −3.52 / −0.3）；前臂门 1 / 0.661 / 0（直臂 / 屈 30 / 屈 90）；静止无偏移顶点 0.0000 mm（开哥 airchair 0.034 = 底版既有）；手位置差 0 | — |
| 页面 = CPU（颈 10 姿势，`qa/pagecheck/pc-nt2.txt`） | 颈 φ：颈 30/45/60 → −15，颈 −45 → 15，颈 45 + 头 −15 → −30，只转头 45 → 22.5，颈 45 + 点头 15 / 颈 45 + 头 45 → 0（= nt2 参考）；静止无偏移顶点 ≤ 0.0002 mm；errs [] | — |

## 部署
- `snap/site-final/`（67 文件）+ `snap/site-final.MD5SUMS`；`pages_upload.py snap/site-final pose-studio joint` → **c887cb34**（66 文件，新传 5）。
- 回读（`tools/readback.sh`，不一致 10 s 后重读最多 3 次）：joint 别名 66/66、c887cb34 部署域名 66/66，0 次重试，与快照逐文件一致（`qa/deploy/deploy-MD5SUMS`、`qa/deploy/c887cb34/`）；`x-robots-tag: noindex, nofollow`；robots.txt `Disallow: /`。
- 生产 pose.uuugk.win、v4、bboy 未动。

## 入库
- 仓库 model-joint-r1：站点 + 部署清单 + tests/rom.mjs、tools/joint 归档、文档三个提交（见 docs/joint-r3/REPORT-2026-12-07.md）。

## 工具
- `tools/run.sh`：rom-r2 run2.sh 派生（站点 = merge-r3/site，env 用 merge-a5f2，busy 锁，看门狗只杀自己的进程树，nice 19）。
- `tools/stcheck.mjs`、`tools/pc.sh`（twist-fix2 pagecheck，本地镜像，busy 锁）、`tools/readback.sh`、`tools/prep-repo.sh`、`tools/collect-r3.py`、`tools/mkdocs-r3.py`。
