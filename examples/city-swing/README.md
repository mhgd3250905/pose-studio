# Slipstream · 掠城

使用本项目的 site、Next 03 人体和服装资源、node_modules 内的 Playwright、Windows Chrome 与 PATH 内的 ffmpeg 和 ffprobe。本次使用 Node 24。示例目录未包含工作台和人物资产。

## 复现

在项目根目录的 PowerShell 中执行

    if (Test-Path out/swing-copy) { throw '请选择新的输出目录' }
    New-Item -ItemType Directory -Force -Path out | Out-Null
    Copy-Item -Recurse examples/city-swing out/swing-copy
    ./out/swing-copy/rebuild.ps1

脚本会重新生成副本目录内的同名影片、声音和诊断文件。Chrome 路径可通过 CHROMIUM_PATH 修改。先单独检查构图可执行 `node out/swing-copy/render.mjs check`。指定单帧可用 `node out/swing-copy/render.mjs hero 137`。渲染器在独立无头浏览器中把请求映射到本地 site 文件，额外导出采样、渲染和关节接口，仅在内存生效。浏览器和 GPU 版本可能影响细节。

## 编辑

- flight.json 是实际使用的 46 帧动作源，包含姿势、手型、表情、穿搭和动作时间。可以直接修改。poses.mjs 是生成器，运行会覆盖 flight.json 和首轮研究用的 study.json。
- pose-cli animate 对整段动作烘焙并输出 cli-flight.json。首轮分解图命令为 `node tools/pose-cli.mjs animate out/swing-copy/study.json --session city-swing-astra-13 --strip out/swing-copy/poses.png --cols 4 --ratio 1:1`。用完请执行 `node tools/pose-cli.mjs stop --session city-swing-astra-13`。
- scene.js 的 track 数组控制机位、视场角、滚转和跟拍偏移。path 与 anchor 用米和秒计算四次吊荡的圆弧和腾空抛物线，楼面固定锚点在左右交替的高塔上。三维城市、雾、材质及背景运动快门使用工作台内置的 Three.js。人物在本地原点用 Studio renderView 透明渲染，两层镜头使用相同投影和相对坐标。受力阶段按锚点方向微调上臂，再把实际手骨位置与锚点投影到画面，绘制有松弛、命中和回缩的丝线。采用运动学近似，未进行柔体、碰撞和测力仿真。CLI 限位诊断覆盖原始关键帧，不含后续的逐帧上臂修正。
- render.mjs 访问 Studio 的 agent.loadSequence 和 agentSampleSequenceTime。以 30 fps 输出 0 至 455 帧，末端 15.2 秒的关键帧仅用于插值。单独使用 CLI 只会重现人物动作和工作台参考机位。时间结构改变时需同步修改 scene.js、render.mjs 和 sound.mjs。
- sound.mjs 程序合成立体声风噪、发射、锚定、绷紧与掠过声音。finish.ps1 完成混流和验片图。成片为 Slipstream.mp4 。
