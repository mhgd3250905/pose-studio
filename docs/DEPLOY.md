# 部署（Cloudflare Pages）

本页仅用于静态站。上海站主私有试用使用独立服务和 SSH 连接，操作及截止时间见[上海部署记录](STUDIO-DEPLOY.md)。不要用下文的 Pages 上传或回滚步骤处理账号、作品库和私有服务。

现有部署记录未登记本地 V4 主线发布到 Pages。Pages 的 `v4` 分支名沿用自早期预览，不能据此判断部署内容。发布状态按[版本总索引](VERSIONS.md)中的部署号核对。

站点是纯静态目录 `site/`，用 Cloudflare Pages「Direct Upload」部署，不需要 wrangler。工具在 `tools/deploy/`：

| 文件 | 作用 |
|---|---|
| `pages_upload.py` | 上传目录为一次 Pages 部署（blake3 内容寻址，只传缺的文件），输出部署 id/url，`--json` 写部署对象 |
| `pages_status.py` | 查部署 `latest_stage`（`--wait` 轮询到 `deploy success`）；`--list N` 列最近部署 |
| `readback.py` | 逐文件从线上回读、与本地目录比 md5（`index.html` 从 `/` 读，`_headers` 不回读） |
| `deploy.sh` | 包装：本地 md5 → 上传 → latest_stage → 部署号域名与分支别名各回读一遍 → 写 `deploy-MD5SUMS` → 检查 `X-Robots-Tag: noindex` 与 `robots.txt` 的 `Disallow: /` |
| `requirements.txt` | `requests`、`blake3`（沙箱实际版本） |

> 旧脚本 `tools/pages_upload.py`（位置参数 `<dir> <project> <branch>`）保留未删，新部署一律用 `tools/deploy/`。

## 环境变量（仓库里不含任何真实值）

| 变量 | 说明 |
|---|---|
| `CF_ACCOUNT_ID` | Cloudflare 账号 ID |
| `CF_API_TOKEN` | API 令牌，权限 Account → Cloudflare Pages → Edit。出站代理注入凭据的环境可不设，改设 `CF_AUTH_INJECTED=1` |
| `CF_PAGES_PROJECT` | Pages 项目名：`pose-studio` |
| `CF_PAGES_BRANCH` | 部署分支：预览 `joint`（关节优化）、`v4`（工具版）、`bboy`；生产 `main` |
| `CF_I_MEAN_PRODUCTION=1` | 或 `--i-mean-production`：生产部署的显式确认，缺了脚本拒绝 |
| `PYTHON`、`STAGE_WAIT`、`CF_PAGES_DOMAIN`、`ALLOW_INDEX` | 可选：解释器、轮询上限秒数（默认 300）、域名（默认 pages.dev）、生产不要求 noindex 时置 1 |

把它们放在本地 `.env`（已在 `.gitignore`）里 `source`，不要写进仓库。

## 步骤（预览分支）

```bash
pip install -r tools/deploy/requirements.txt
source .env                      # CF_ACCOUNT_ID / CF_API_TOKEN / CF_PAGES_PROJECT=pose-studio
export CF_PAGES_BRANCH=joint
tools/deploy/deploy.sh site --expect deploy/md5/<上一版>.MD5SUMS --out /tmp/deploy-joint   # --expect 可选：先核对本地目录
```

成功标准（全部满足才算部署完成，退出码 0）：
1. `pages_status.py`：`latest_stage = deploy / success`。
2. `readback-<部署号前8位>.txt` 与 `readback-<分支>.txt` 都是 `ok N bad 0`，N = 站点文件数（不含 `_headers`；d9275ad2 为 62，c887cb34 为 66）。
3. 部署号域名与分支别名的 `X-Robots-Tag` 含 `noindex`（来自 `site/_headers`），`robots.txt` 含 `Disallow: /`。
4. 把报告目录里的 `deploy-MD5SUMS` 存到 `deploy/md5/<部署号前8位>-<版本>.MD5SUMS`，在 `docs/VERSIONS.md` 与 `docs/CHANGELOG.md` 登记部署号。

只核对、不上传（例如复查线上某个部署）：

```bash
tools/deploy/deploy.sh site --verify-only d9275ad2 --out /tmp/verify
```

（2026-12-06 用此命令复查 joint d9275ad2：latest_stage deploy success，部署号域名与 joint 别名各 62/62 一致，noindex/robots 通过，生成的 deploy-MD5SUMS 与 `deploy/md5/d9275ad2-ol-s4c.MD5SUMS` 逐行相同。）

## 预览分支与生产

| | 预览 | 生产 |
|---|---|---|
| 分支 | `joint`、`v4`、`bboy`、`v3r7` … | `main` |
| 访问 | `https://<分支>.pose-studio.pages.dev`、`https://<部署号>.pose-studio.pages.dev` | `https://pose.uuugk.win`（自定义域名）与 `https://pose-studio.pages.dev` |
| 谁能放行 | 按本次明确授权的目标执行 | **必须开哥同意**；脚本要求显式确认 |
| 历史快照（2026-12-10） | joint = c887cb34；v4 = 7d995509；bboy = 5539574c | 生产 = r4（ae74e1ae，main 055da45）；上一版 r3m（089ce487）为回滚点 |

所有站点都带 `noindex`（`site/_headers`）和 `robots.txt Disallow: /`，预览与生产都不让搜索引擎收录。

## 回滚

Pages 每次部署都保留；回滚 = 让分支（或生产）重新指向旧部署，有两种做法：

1. **Dashboard / API rollback（首选，生产）**：Cloudflare Pages → 项目 → Deployments → 选旧部署 → Rollback。等价 API：`POST /accounts/$CF_ACCOUNT_ID/pages/projects/$CF_PAGES_PROJECT/deployments/<旧部署id>/rollback`（只对生产分支有效）。
2. **重新上传旧目录（预览分支也适用）**：把目标提交的 `site/` 或对应存档提取到独立空目录，保留工作区。按目标部署的校验清单逐文件核对后，用 `tools/deploy/deploy.sh` 从该目录部署到已获授权的分支。

回滚后同样跑回读与 noindex 检查。生产回滚属于生产部署，须先经开哥同意。各版本部署号与 md5 见 `docs/VERSIONS.md`。
