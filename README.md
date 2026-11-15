# Pose Studio 姿势摆放

浏览器里给 3D 人体模型摆姿势、对照托马斯全旋等底版动画、生成分享码的纯静态网页工具（three.js r170，本地 vendor，无后端）。

本提交 = **v3r7 生产版**（2026-11-16 定版，https://pose.uuugk.win ，Cloudflare Pages 部署 dda405b3）：v3r3 模型 + 日漫 toon（粗色线描边、两阶平涂）+ 荧光火焰拖尾特效 fx.js + 托马斯全旋 flare-arm8legs + 刺猬头。

- `site/`：应用源码，可直接静态托管。本地运行：`python3 -m http.server 8000 -d site`
- `docs/v3r7/`：版本说明、资产、验收、清理记录；`docs/v3r5/`：上一定版
- `tools/decode.mjs`：分享码解码 `node tools/decode.mjs 'PS1.…'`
- `tools/pages_upload.py`：部署到 Cloudflare Pages（令牌与账号 ID 只走环境变量 CLOUDFLARE_API_TOKEN、CF_ACCOUNT_ID，不入库）
