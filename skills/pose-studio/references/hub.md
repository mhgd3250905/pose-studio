# 查找和复用 Pose Hub 素材

缺少动作或道具时，先看 `overview` 的集合、分类、数量和格式，再按用户描述找参考。优先读本机 `hub/catalog.json`，没有时自动验证签名频道，首次只取频道和目录。只有 `pull` 会取素材及其登记依赖。选新文件名输出，已有文件会拒绝覆盖。

```powershell
node tools/pose-cli.mjs hub overview
node tools/pose-cli.mjs hub browse animation
node tools/pose-cli.mjs hub browse --collection training --equipment dumbbell --muscle biceps --limit 5 --offset 0
node tools/pose-cli.mjs hub search "拿哑铃练二头"
node tools/pose-cli.mjs hub search "掌心相对" --editable true
node tools/pose-cli.mjs hub search "托马斯" --support 单手支撑
node tools/pose-cli.mjs hub search "45 cm 座高" --contact seat
node tools/pose-cli.mjs hub search "32 mm 握把"
node tools/pose-cli.mjs hub inspect h-db-hammer-curl
node tools/pose-cli.mjs hub related h-db-hammer-curl
node tools/pose-cli.mjs hub pull h-db-hammer-curl --format reference --out motion-ref.json
node tools/pose-cli.mjs hub pull h-db-hammer-curl --format animate --out curl.json
node tools/pose-cli.mjs animate curl.json --strip preview.png --no-daemon
node tools/pose-cli.mjs hub pull sanjiaocheng --format apply --out freeze.json
node tools/pose-cli.mjs hub pull ep948-studio --format world --out studio.json
$set = Get-Content -Raw -Encoding UTF8 studio.json | ConvertFrom-Json
($set.objects | Where-Object id -eq 'dark-chair').position = @(1.65,0,-1.15)
$set | ConvertTo-Json -Depth 50 | Set-Content -Encoding UTF8 side.json
node tools/pose-cli.mjs apply freeze.json --world side.json --out freeze.png --no-daemon
```

- 作品库按范围回存。`node tools/pose-cli.mjs studio` 在前台启动服务，打开它返回的本机链接，默认使用 8991 端口。普通保存只在当前浏览器。只有作者明确要求公开且本机有签名权限时才用 `studio --author`，在作品库逐项确认。不同端口的本地草稿独立。完整工程用 project 拉取，含 sequence 时可用 animate，单帧用 apply。固定 ID@版本和依赖后再复用。
- 《世间万物》里的 `sandwich-stack` 和 `ep948-studio` 可用 world 拉取，自动安装依赖。卫衣人物是静态展示模型。只读运动参考与可编辑时间轴分开，先取所需格式。离线素材包可解压到单独目录，再用 POSE_HUB 指向含 catalog.json 的 hub 子目录，恢复在线时取消该变量。
- 先看返回的 formats。reference 是建模源文本或运动轨迹，用于提取节奏、关节、支撑和道具约束。读取 roots、cues、sources 或 steps、phases、frames。禁止直接执行下载的脚本。手动适配 Next 03 后复核接触和限位。
- animate 是可改的时间轴，apply 是可编辑静态姿势。GLB 用 hub pull ID --format glb --out prop.glb，再用 import-glb prop.glb，取返回的 src 放入 world.objects。历史姿势可沿用原限位模式，别全局关闭限位。
- `items[].match` 给出匹配词和条件。按 `--type`、`--format`、`--collection`、`--loop true|false`、`--editable true|false`、`--contact` 组合过滤。可编辑表示有 Studio JSON，单独的模型或参考不算。尺寸用 `--width`、`--height`、`--depth`、`--seat-height 45cm`、`--grip-diameter 32mm`。无记录时不猜测实际尺寸或支撑，接触点仍需试摆。无命中时缩短关键词、换中英别名、去掉限制或看 related 中的变体。
- `search --id ID` 精确列出版本，`inspect ID` 和 `pull ID` 默认取目录中该 ID 的首版记录（新版排前）。复现时用 `ID@版本` 或 `--version 版本`，另加 `--sha256 目录指纹` 固定目录。记录返回的 `catalogSha256`、资产 `version`、文件 `sha256` 和依赖。GLB 依赖会自动校验并放入 props。仅有参考时说明需适配。
- 每次查看 `sourceMode` 和 `warning`。若为 fallback，说明本次使用上次有效目录。`network.requests` 和 `network.bytes` 记录实际请求与成功响应正文的读取字节。断网加 `--offline`，缺文件按报错中的指纹联网补取。没有可用目录仍可用 recipes。
- `POSE_HUB` 可优先指定本地素材目录或无凭据 HTTPS 根地址，`POSE_HUB_CACHE` 可指定缓存目录。手动固定用 `hub sync --sha256 目录指纹`，兼容旧版 catalog.json。签名服务运行 `hub sync` 恢复跟随频道。无需云端密钥。
