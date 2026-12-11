# Joint Axes, Euler Signs & Framing Guide

## Coordinate System & Euler Order
- **World axes**: `+X` = model's left (viewer's left when facing back; viewer's **right** when model faces front!), `+Y` = up, `+Z` = front (character faces `+Z`). Units = meters.
- **Joint rotation**: Local Euler **`XYZ`** (`THREE.Euler(rx, ry, rz, 'XYZ')`), measured in **degrees**, relative to **T-pose (`0, 0, 0`)**.
- **Left vs Right Mirror Rule**: For mirrored limb joints (`rightScapula`, `rightUpperArm`, `rightForearm`, `rightHand`, `rightThigh`, `rightShin`, `rightFoot`), **X keeps the same sign** as `left*`, while **Y and Z flip sign** (`[x, -y, -z]`).

---

## Crucial Rule When Starting From `bboy-stand` (Lowered Arms)
Because rotation order is intrinsic `XYZ` (`Rx * Ry * Rz`):
- In **T-pose** (`z = 0`), the arm points out along `±X`: `Ry` swings the arm forward/back horizontally, `Rx` twists the arm, and `Rz` lifts/lowers it.
- In **`bboy-stand`** (`leftUpperArm.z = -78°`, `rightUpperArm.z = +78°`), the arm already hangs down along `-Y`! Once `z ≈ ±78°`:
  - **`Rx < 0` swings BOTH left and right arms FORWARD (`+Z`)** (pointing/waving/punching in front of the chest)!
  - **`Rx > 0` swings the lowered arm BACKWARD (`-Z`)**.
  - **`Rz` closer to `0°`** raises the arm **out to the side** (e.g., `z = -25°` left / `+25°` right = high lateral raise; `z = +40°` left / `-40°` right = raised overhead!).
  - **`Ry`** twists around the vertical/hanging axis (`leftUpperArm` / `rightUpperArm` yaw).

Tip: For raising a hand **forward-and-up** (like waving or saluting), combine **`Rx` negative (`-70` to `-115`)** with moderate **`Rz` toward `0` or overhead**! Always check `inspect.png` to confirm the exact 3D silhouette.

---

## Complete 22-Joint Signed Axis Reference

### Trunk & Head
| Joint ID | Name | `[+X / -X]` | `[+Y / -Y]` | `[+Z / -Z]` | Physiological Range (`guard` / `strict` ref) |
|---|---|---|---|---|---|
| `pelvis` | 骨盆（整体） | 前倾(+) / 后仰(-) | 左转(+) / 右转(-) | 右侧倾(+) / 左侧倾(-) | unlimited (root) |
| `spineLower` | 腰椎 | 前屈(+) / 后伸(-) | 左转(+) / 右转(-) | 右侧屈(+) / 左侧屈(-) | X `[-30,50]`, Y `[-30,30]`, Z `[-25,25]` |
| `spineUpper` | 胸椎下段 | 前屈(+) / 后伸(-) | 左转(+) / 右转(-) | 右侧屈(+) / 左侧屈(-) | X `[-20,35]`, Y `[-30,30]`, Z `[-20,20]` |
| `torso` | 胸廓 | 前屈(+) / 后伸(-) | 左转(+) / 右转(-) | 右侧屈(+) / 左侧屈(-) | X `[-20,30]`, Y `[-25,25]`, Z `[-20,20]` |
| `neck` | 颈 | 低头(+) / 仰头(-) | 左转(+) / 右转(-) | 右侧歪(+) / 左侧歪(-) | X `[-45,50]`, Y `[-60,60]`, Z `[-35,35]` |
| `head` | 头 | 点头(+) / 仰(-) | 左转(+) / 右转(-) | 右侧歪(+) / 左侧歪(-) | X `[-30,30]`, Y `[-30,30]`, Z `[-20,20]` |

### Arms (Note Y & Z Mirroring!)
| Joint ID | Name | `[+X / -X]` | `[+Y / -Y]` | `[+Z / -Z]` | Reference Limits |
|---|---|---|---|---|---|
| `leftScapula` | 左肩胛 | 轴转 | 前伸(-) / 后缩(+) | 耸肩(+) / 下沉(-) | X `[-15,15]`, Y `[-25,20]`, Z `[-15,30]` |
| `rightScapula` | 右肩胛 | 轴转 | 前伸(+) / 后缩(-) | 耸肩(-) / 下沉(+) | X `[-15,15]`, Y `[-20,25]`, Z `[-30,15]` |
| `leftUpperArm` | 左肩 | 内旋(+) / 外旋(-) *(z=0时)* | 前屈(-) / 后伸(+) | 上举(+) / 放下(-) | X `[-90,90]`, Y `[-135,50]`, Z `[-100,100]` |
| `rightUpperArm` | 右肩 | 内旋(+) / 外旋(-) *(z=0时)* | 前屈(+) / 后伸(-) | 上举(-) / 放下(+) | X `[-90,90]`, Y `[-50,135]`, Z `[-100,100]` |
| `leftForearm` | 左肘 | 旋前(+) / 旋后(-) | **屈肘(-)** / 过伸(+) | 侧偏 | X `[-90,90]`, Y `[-150,0]`, Z `[-10,10]` |
| `rightForearm` | 右肘 | 旋前(+) / 旋后(-) | **屈肘(+)** / 过伸(-) | 侧偏 | X `[-90,90]`, Y `[0,150]`, Z `[-10,10]` |
| `leftHand` | 左腕/手 | 旋前(+) / 旋后(-) | 尺偏(+) / 桡偏(-) | 背伸(+) / 掌屈(-) | X `[-25,25]`, Y `[-35,30]`, Z `[-75,75]` |
| `rightHand` | 右腕/手 | 旋前(+) / 旋后(-) | 尺偏(-) / 桡偏(+) | 背伸(-) / 掌屈(+) | X `[-25,25]`, Y `[-30,35]`, Z `[-75,75]` |

### Legs & Feet
| Joint ID | Name | `[+X / -X]` | `[+Y / -Y]` | `[+Z / -Z]` | Reference Limits |
|---|---|---|---|---|---|
| `leftThigh` | 左髋 | **屈髋(-)** / 后伸(+) | 外旋(+) / 内旋(-) | 外展(+) / 内收(-) | X `[-125,30]`, Y `[-40,45]`, Z `[-30,50]` |
| `rightThigh` | 右髋 | **屈髋(-)** / 后伸(+) | 外旋(-) / 内旋(+) | 外展(-) / 内收(+) | X `[-125,30]`, Y `[-45,40]`, Z `[-50,30]` |
| `leftShin` | 左膝 | **屈膝(+)** / 反折(-) | 外旋(+) / 内旋(-) | 外翻(+) / 内翻(-) | X `[0,150]`, Y `[-10,10]`, Z `[-5,5]` |
| `rightShin` | 右膝 | **屈膝(+)** / 反折(-) | 外旋(-) / 内旋(+) | 外翻(-) / 内翻(+) | X `[0,150]`, Y `[-10,10]`, Z `[-5,5]` |
| `leftFoot` | 左踝 | 背屈(-) / 跖屈(+) | 外展(+) / 内收(-) | 外翻(+) / 内翻(-) | X `[-25,50]`, Y `[-30,30]`, Z `[-25,25]` |
| `rightFoot` | 右踝 | 背屈(-) / 跖屈(+) | 外展(-) / 内收(+) | 外翻(-) / 内翻(-) | X `[-25,50]`, Y `[-30,30]`, Z `[-25,25]` |
| `leftToe` / `rightToe` | 前脚掌 | **上翘(-) / 下扣(+)** *(hinge: X only)* | — | — | X `[-45,25]` |

---

## Quick Camera Framing Cheatsheet
- **Full-body 3/4 dynamic**: `camera: { view: "q34" }`
- **Hero low-angle** (looks taller / dramatic): `camera: { view: "q34", orbit: [10, -14], zoom: 1.1 }`
- **Upper-body portrait** (shows comic facial expression clearly): `camera: { view: "front", orbit: [-18, 4], pan: [0, 0.22], zoom: 1.75 }`
- **Grounded wide stance / Breaking freeze**: `camera: { view: "video", orbit: [0, 4], zoom: 1.05 }`
