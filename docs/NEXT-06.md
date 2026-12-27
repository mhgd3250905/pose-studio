# Next 06 运动展示

**从「造型 → 人物角色 → Next 06」进入。** 默认角色仍是 03。06 适合运动科普、连续皮肤的近景和已配准的全身动作。角色使用本机模型，没有上传或在线下载步骤。

[CLI 与可编辑参数](../skills/pose-studio/references/next06.md)　·　[One Drawing 建模手册](ONE-DRAWING.md)　·　[工作台](WORKBENCH.md)

## 造型和渲染

用 `node tools/studio-server.mjs site 8989` 启动本机工作台。已在其他端口启动时替换链接端口即可。

| 入口 | 可调整内容 |
|---|---|
| [运动黄人 · 原材质](http://127.0.0.1:8989/?studio=next&char=next06&variant=yellow&style06=original) | 肤色、短裤、饰条、鞋色、眼神、倾角和开合。短裤印号 06，球鞋露踝，头型、服装和鞋型固定。 |
| [运动黄人 · 日漫线影](http://127.0.0.1:8989/?studio=next&char=next06&variant=yellow&style06=court-ink) | 同一黄人、同一套配色和动作。胸骨与腹肌用断线，肩头、胸下和肋侧用暖色阴影。线影随蒙皮变形。 |
| [黑衣战神](http://127.0.0.1:8989/?studio=next&char=next06&variant=black) | 保留模型原材质和造型，可以改动作、镜头、场景和标注。 |

黄人可在角色面板切换渲染方式。「恢复默认」还原材质、眼神和配色。换到黑衣再回来，仍保留黄人上次的选择。用「GLB 动画与摆姿」单独核对模型原始网格、骨架和动画。此页不包含工作台额外绘制的线影。

## 动作和编辑

在角色面板点「六步」或「托马斯」。暂停后可以换角色对照同一帧。点「复制单帧」回工作台摆姿或保存。分享码保留校准片段的采样时刻，接收者也需要同一套本机素材。

| 片段 | Studio 关键帧 | 动画时长 | 重点复核 |
|---|---|---|---|
| 六步 `SixStep` | 75 帧，30 fps | 2.50 秒 | 低位后撑、掌根、鞋底、换撑 |
| 托马斯全旋 `Flare` | 162 帧，120 fps | 1.35 秒 | 单手支撑、髋部与肩部、头尾接续 |

- 两个 GLB 各自带有经过调整的动画，包含辅助骨和接触细节。动作库中的帧数不含循环重复端点。GLB 的部分鞋部轨道有更密的采样，独立预览页的步进帧数可能不同。
- 原样回放、换镜头、换画风或改变成片帧率都能沿用校准。若只微调序列中某个关节的旋转，保留顶层 `next06Clip` 和原时间戳。06 会把修改叠加在原来的骨骼动画上。改动肩、髋或支撑关节后仍要复查掌根和鞋底。
- 重新编排节奏、手型、骨盆位移、贴地设置或改用其他动作时，在副本中移除旧标记。改过的序列和脱离片段手动摆的姿势由 22 个关节驱动 114 骨模型，手指细节和落地点需要重新核对。
- 工作台载入已求解的 03/04 序列时，关闭「载入时覆盖造型」可保留选中的 06。新 MotionLab 包在 06 面板沿用 03 骨架求解。工作台出片用「导出当前镜头成片」，自动导出上限 60 fps。CLI 可保留 120 fps。
- CLI 直接运行 `node tools/pose-cli.mjs animate --clip SixStep --art court-ink --strip out/06/six.png --spec-out out/06/six.json --no-daemon`。换角色和微调示例见 [06 操作指南](../skills/pose-studio/references/next06.md)。

## 本机素材

**迁移已有版本**时复制 `site/props/next06.json` 和它的 `models.yellow`、`models.black` 指向的两份 GLB，保留文件名和相对路径。核对通过即可使用，无须重新拟合。独立预览还需要 `glb-pose-next06-yellow.json` 和 `glb-pose.json` 两个入口文件。模型、序列和工程与公开代码分开保存。

```powershell
node tools/prepare-next06.mjs --check
npm run test:next06
```

`--check` 只读。核对 GLB 长度与 SHA256 文件名、内嵌资源、角色材质、114 个关节、38 个辅助骨、两段动作的采样和时长以及索引的关键帧时间。完整渲染测试要求有 Chrome 或 Playwright Chromium 和本机素材。无模型的检出仍可运行缺件、参数与失败路径测试，输出会标明跳过的部分。

**仅在重建索引时**运行 `node tools/prepare-next06.mjs`。它会写入 `next06.json`，先留存旧版本。默认目录为 `site/props`。显式设置 `POSE_STUDIO_PROPS_DIR` 时，准备脚本使用该目录，CLI 及 `pose studio` 优先从该目录读取索引和模型。普通静态站点仍从 `site/props` 读取。

- 准备上述两个入口文件。每个 `src` 都是 `props/<SHA256>.glb`，分别指向带有两段动画的黄人和黑衣角色。不要把未适配的原始模型当作动作版。
- 保留 `pose-library/展示动作/六步-Next04-V14/styled-六步-V14.json` 和 `pose-library/展示动作/标准Flare-Next04/styled-标准Flare.json`。两份文件提供可编辑的 Studio 关键帧。
- 改动作需要同步更新两份 GLB 和对应的 Studio 序列，再生成索引。结构检查无法证明内容一致，按同一时刻逐帧对照两个角色并检查支撑。
