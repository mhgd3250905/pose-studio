# 穿越画境 · Portal Run

成片 Portal-Run.mp4，12 秒，1920×1080，30 fps，H.264 + AAC。silent.mp4 是无声版本。review.png 是静帧预览。

## 在新目录复现

需要项目 Node 依赖与 Chrome、Python 3、Pillow、NumPy、FFmpeg。Windows Chrome 路径可通过 CHROMIUM_PATH 指定。请在项目根目录执行，避免与同名 CLI 会话并行。

~~~powershell
if (Test-Path out/run-copy) { throw '请选择新的输出目录' }
New-Item -ItemType Directory -Force -Path out | Out-Null
Copy-Item -Recurse examples/portal-run out/run-copy
Push-Location out/run-copy
try {
    ./render.ps1
    python layers.py
    python film.py preview
    python film.py
    python score.py
} finally { Pop-Location }
~~~

- 四份 JSON 可以单独用 pose-cli animate 打开，render.ps1 会依次渲染四份透明高清序列并生成诊断报告。每组共 21 帧，末帧与首帧重合，合成时只取 0–19。若要批量改动作，请编辑 pose.py，再用 python pose.py 重新生成四份 JSON，该命令将覆盖手改 JSON。
- sets.py 与 layers.py 绘制远景、中景和路面。film.py 负责平移、接地阴影、穿门遮挡与画风渐变，三次过门位于第 90、180、270 帧。仅修改合成时，保留四个序列目录和背景 PNG，直接运行最后三条命令。
- score.py 通过数值合成和弦、脚步、风与铃音，再与 silent.mp4 封装。没有外部音视频素材。
- CLI 负责固定侧机位的 3D 角色和四种画风，完整片子由脚本合成。单个 JSON 仅含跑步循环，无法在工作台内直接打开整条成片时间线。
