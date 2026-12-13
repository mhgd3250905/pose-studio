# Windows x64 个人预览版 · 2026-12-13

> 本页对应固定的预览 02 分发包。已配置[本机开发版](WORKBENCH.md#本机开发版与独立分发)的作者可跳过注册，直接用解压目录内的 `.\pose.cmd` 复查分发包。全局 `pose` 继续使用开发目录。

第一次使用请解压整个 PoseStudio 压缩包到固定的可写目录。运行 `install.cmd` 注册当前用户的 CLI 和 Codex Skill，重开终端与 Codex。也可直接在解压目录用 `.\pose.cmd` 代替下文的 `pose`。无需签名凭据即可检索、拉取、编辑和本机出片。两个源码仓库、系统 Node、Chrome 和 FFmpeg 都不需要另装。

## 十分钟试用

以下命令在新的可写目录运行。重复拉取时请换输出名，已有文件不会覆盖。

```powershell
pose doctor
pose hub overview
pose hub browse --collection training --equipment dumbbell --muscle biceps --limit 5
pose hub search "拿哑铃练二头"
pose hub inspect h-db-hammer-curl
pose hub pull h-db-hammer-curl --format animate --out curl.json
pose animate curl.json --mp4 curl.mp4 --fps 12 --no-daemon
pose hub pull h-squat --format reference --out squat-ref.json
pose hub pull sanjiaocheng --format apply --out freeze.json
pose apply freeze.json --out freeze.png --no-daemon
pose hub search "32 mm 握把"
pose hub pull sandwich-stack --format world --out sandwich.json
pose studio
```

- 不知道库里有什么时，从 overview 看分类与集合，再按类型、器械、肌群、支撑、尺寸和可编辑性缩小范围。用 related 找相近素材。搜索结果会给出匹配理由，较宽的同义或错字匹配仍要核对动作。
- 先看可用格式。reference 供 Agent 读建模脚本、节奏、关节或支撑数据，不能自动执行。animate 为时间轴，apply 为静态姿势。对已经编辑的人物，用 patch 加载仅姿势内容。world 可配合 `--world` 加载，依赖模型会一同取回。物品和人物的默认原点可能相同，先检查位置。Skill 有移动座椅的示例。
- `pose hub search --id h-squat` 可查版本，`pose hub pull h-squat@vdb8b0a8dbeb94a8f --format animate --out old.json` 取原版。复现作品请记录 catalogSha256、ID@版本与文件指纹。
- 只用过的项目可以用 `--offline` 重开。首次使用完全离线时，解压附加包到单独目录，把 `$env:POSE_HUB` 设为里面含 catalog.json 的 hub 文件夹绝对路径，用 `pose doctor --offline` 自检。取消这个临时设置后再 `pose hub sync` 恢复在线更新。不要把附加包放进在线版本目录，否则内置快照优先。

## 保存自己的作品

在工作台打开「作品库 → 保存到 Pose Hub」。选当前姿势、双手手型、造型、物品、场景与灯光、静态机位、运镜、动画或完整工程。只选当前帧时不带服装和机位。要继续编辑动作、镜头和场景，请存完整工程。可以新建或在自己的已有作品上存新版本。

普通模式保存在当前浏览器的当前网址，端口不同不共享这份记录。它与原姿势库备份分开。作者在已配置的 Windows 用户下运行 `pose studio --author --port 8991`，打开终端给出的本机地址。先看名称、标签、范围和预览，确实要公开时点「保存并公开发布」并确认。成功以资产 ID 和版本回执为准。中断后在本机列表重试，冲突先取回云端新版或另存。用完可在启动终端按 Ctrl+C 关闭。

另一端用 `pose hub search "木椅旁的哑铃弯举"` 找到示例，按 project 取回。带 sequence 的工程可直接传给 animate。作者工作台可从云端列表重新打开自存作品不同版本。仅在本机保存的内容不会自动出现在另一台机器。

## 范围与实测

本轮 651 个不同 ID、655 条版本记录，含 587 项训练动作、3 项专项动画、14 项姿势、44 件物品、2 套场景和 1 项完整工程。训练动作均提供建模参考，深蹲与双哑铃锤式弯举另有适配时间轴。姿势含 8 个托马斯步骤参考和 6 个有 apply 的 ID。模型保真、碰撞和专项参考详见[物品](HUB-THINGS.md)与[姿势](HUB-POSES.md)。

| 2026-12-13 可复核项 | 实际结果 |
|---|---|
| Windows 包 | 本机中文路径，隔离开发 PATH、浏览器缓存，PNG、MP4 和自检通过。安装注册用隔离用户目录和 PATH 模拟，未改实际全局配置 |
| 空缓存同步与离线 | 先取频道和目录，按需取参考、时间轴、木椅共 3 份素材，含元数据合计 1,077,098 字节。12 fps MP4 为 166,075 字节。离线重取无请求，缺件被拒 |
| 七组搜索 | 哑铃弯举、哑铃弯局、拿哑铃练二头、掌心相对、托马斯、45 cm 座高、32 mm 握把分别命中 9、9、7、4、10、2、1 条。错字与口语首条均为锤式弯举。标准弯举需按 ID 选 h-db-curl |
| 组合与重开 | 三明治 19 个部件可单独取用。23 个对象的场景保存后冷启动重开，PNG 逐字节相同。卫衣模型首次超时后重试通过，客户端文件超时改到 120 秒 |
| 回存 | 桌面与手机模拟视口覆盖九种范围。真实公开预览库只用测试姿势和带 GLB、动作与运镜的完整工程各两版往返。第二客户端重取、回读旧版、重试去重、并发冲突保护均通过 |
| 兼容 | 9 个 CLI 配方及 Agent 序列回归通过。工作台打开旧 Air Chair PS1 和托马斯 PSK1，后者载入 22 个关键帧键并跳转到第 40 帧。PSK1 需对应动画底版，不能用静态 apply 导入 |
| 网络 | 默认服务地址在上海两次 12 秒超时。独立绑定 `posehub-preview.uuugk.win` 的 530,443 字节目录在上海、硅谷实测均为 HTTP 200，单次为 4.142 秒、0.117 秒。两处仅发出读请求。客户端连接异常可改用该绑定，验签失败不换源。作者写入仍用原预览入口 |

## 版本、恢复与维护

Studio 本地归档标签为 `pose-studio-v4.7.0-hub-preview-02`，基线为 `pose-studio-v4.7.0`（`24b6a8b`），Hub 来源为 `95834141`。标签包含源码、Skill、打包工具、测试与文档。安装包和离线素材另存，按下表校验。未切换正式前端或既有 App。

| 对象 | 字节数或说明 | SHA-256 |
|---|---|---|
| PoseStudio-4.7.0-win-x64.zip | 411,614,026 · cloud-preview-02 | `fe306d70d86a8c2f2eacba2a73697d3c3f655a64713fc118278a50f49b03c011` |
| 包内 SKILL.md | 个人预览 02 | `56bd068863d10e494a946a3cd6fe1195fc35ca6b146865ad9eed42c29f9c79eb` |
| PoseHub-offline-8aa44e37.zip | 19,690,832 · 661 个去重文件共 39,713,724 字节，另附目录 | `658b9ac24b94a163929fa01437e64ae6bd5ce84d86b50ad84d4915f002c75590` |
| 目录 | 预览频道本轮终点 | `8aa44e3744e2d507557151b65eb0adfb89f48e55dbcfc3049ce2bcdcc066ff33` |
| Worker | pose-studio-hub-preview | `57cf7daab23895ca8405b148f3d66fa6ad39e6a19b7ae7033fafc0307b0c0412` |

1. 使用 `Get-FileHash` 对照压缩包。升级解压到新目录再运行 install.cmd，保留旧目录。回退时用旧目录注册，或直接使用旧版 pose.cmd。卸载注册用对应版本 uninstall.cmd，保留工程、模型与缓存。
2. 单机先用离线副本或按 `--sha256` 固定已知目录。在发布端先核准当前指纹、回读目标目录与文件，再以当前指纹为前提切换签名指针。发生 409 需重新对账，禁止把新增作品丢掉。小样与 601 项目录做过切换、回退与恢复。已公开的旧文件仍可按指纹访问。
3. 隔离的同名 R2 存储与 Worker 由当前账号维护。作者签名由 Windows 本机保护，网页和分发包只需公开验签信息。部署授权与内容签名分开，部署授权到期前在账号侧轮换并复测读写。签名密钥轮换需同步客户端和 Worker 的信任配置，尚未演练。不要把私钥随包发放。
4. [发行计划](HUB-PLAN.md)保留待办。整库备份工具 `tools/hub-service/backup.mjs` 校验当前签名和指定目录指纹、逐文件核验后生成新目录。尚未做干净新机、长期计费、灾备全量重建及对外分发条件验收。正式发布前仍需作者决定。
