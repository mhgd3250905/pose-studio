# Pose Studio 4.7.0 · Windows x64 个人试用版

本页保留首轮实测。后续开发进度、范围变更与未完成事项统一更新到[素材库与独立工作站推进计划](HUB-PLAN.md)。

2026-12-13。Studio 使用本地 24b6a8b 加本次便携包改动，Hub 制作源为 95834141。现有 App 目录只提供训练 ID 范围，不改写任何渠道。Hub 继续维护制作源，Studio 维护消费端与当前试验用的导出工具，无需第三个仓库。

## 使用

解压整个目录。在目录中打开 PowerShell 使用 `./pose.cmd`。若需要在任意目录调用，双击 `install.cmd`，它会将解压目录加入用户 PATH，并把 Skill 复制到 Codex。存在同名技能或其他 pose 命令时会中止。此轮未在当前用户下注册。

```powershell
.\pose.cmd hub overview
.\pose.cmd hub browse animation
.\pose.cmd hub search "拿哑铃练二头"
.\pose.cmd hub search "哑铃弯局" --format animate
.\pose.cmd hub inspect h-db-hammer-curl
.\pose.cmd hub related h-db-hammer-curl
.\pose.cmd hub pull h-db-hammer-curl --format reference --out source.json
.\pose.cmd hub pull h-db-hammer-curl --format animate --out curl.json
.\pose.cmd animate curl.json --art cel-anime --strip check.png --mp4 curl.mp4 --no-daemon
.\pose.cmd hub pull air-chair-a --out air.json
.\pose.cmd apply air.json --out air.png --no-daemon
.\pose.cmd hub pull wood-chair --out chair.glb
.\pose.cmd import-glb chair.glb
```

超过一页的结果用 `--limit 20 --offset 20`。检索覆盖名称、别名、标签、部分动作提示、少量口语规则和近似拼写。没有命中时用更短的词或分类。模型导入后把返回的 object 放进 world.objects。便携版导入目录默认为当前 Windows 用户的 LocalAppData 下 PoseStudio/props。换机时还需带上引用的 GLB。

## 数据范围

- 601 个条目、603 个文件。587 个训练条目取自 Hub 制作文案及其建模脚本，部分有辅助源码。reference 供阅读，字段包括 roots、sources、cues，文件内脚本文本不自动执行。文案与标签来自指定提交，不能视为对应 App 历史母版的准确复现。运动参考和渲染外观分开版本管理。
- h-squat、h-db-hammer-curl 另有独立的 Next 03 时间轴。分别选用 legacy-fix-r1、legacy-fix-r2 的修订。原轨道在 reference 的 adaptation 内，保留 240 个采样与动作参数。可编辑动作经过手工适配，只验证了 22 个关键帧的接地、重心与限位，没有逐帧验证滑动。
- Air Chair A 使用 Studio 的宽分腿作品，保留原作品关闭限位的设置。重开后相对原分享码的最大关节位置误差约 0.66 mm。其他姿势不改限位。
- 托马斯为 9 步参考，首尾重复。Air Flare 为 r9g 主轨 661 帧。2000s 主线发布轨为 r29，共 914 帧，原 JSON 名称仍含早期 r22。未混入审核分支的其他候选。这三条不支持直接 animate。
- 10 件道具来自 EP948 v1.1.0，均通过 GLB 和哈希检查，木椅实测渲染。尚未导入《世间万物》本地 Blender 母版或用户私人作品。
- 本机测试隔离了开发目录、PATH 和浏览器缓存。未做全新机器安装、安装器注册、外部分发许可审查、云端发布、多人共享和作品回存。

## 维护与验证

先在 Studio 安装锁定的 Playwright 及其 Chromium，并备好 Windows x64 Node 和 FFmpeg。生产机器需要能用 tar 解开 Git 导出。按新的输出目录构建，既有目录不会覆盖。

```powershell
$hub = 'E:\AII-3D\3D-Pose-Hub'
node tools/hub-pilot/build.mjs $hub out/hub-pilot/personal-01 95834141
node tests/hub-pilot.mjs out/hub-pilot/personal-01
pwsh -NoProfile -File tools/package-windows.ps1 -HubDir out/hub-pilot/personal-01 -OutputDir out/windows/personal-01
pwsh -NoProfile -File tests/windows-portable.ps1 -Zip out/windows/personal-01/PoseStudio-4.7.0-win-x64.zip
```

源码 CLI 使用环境变量 POSE_HUB 选择包含 catalog.json 的文件夹。若改用 HTTPS 根地址，先执行 `pose hub sync --sha256 <可信目录指纹>`。随后按需获取 files 下的内容，校验字节和 SHA-256，`--offline` 只读缓存。测试用回环 HTTP 模拟远程目录，验证了只下载所选文件、损坏响应拒绝、断网重开、同名副本不覆盖。实际云端地址尚未配置。构建时不要把账户配置、令牌、本机凭据或浏览器个人资料放入分发包。
