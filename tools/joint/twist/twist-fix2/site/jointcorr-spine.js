// F1 脊柱屈伸修正层 corrSL / corrST（2026-12-05 spine-f1，独立文件；node / 浏览器共用，与 CPU 扫描同一函数，不依赖其他 jointcorr*）
// 驱动：一根脊柱骨（corrSL = spineLower，相对骨盆；corrST = torso，相对 spineUpper）的局部旋转 q，按页面滑块同一分解（three Euler 'XYZ' 主值）得 (ex 前屈/后伸, ey 扭转, ez 侧屈)（°）。
// 形状：结点网格上的 ANOVA 分解（每槽一个绑定空间 morph）：
//   kind 'xy'：结点 (x_i, y_j)（不含 (0,0)），权重 = tent_x(ex)[i] · tent_y(ey)[j]
//   kind 'xz'：结点 (x_i, z_k)（z ≠ 0），权重 = tent_x(ex)[i] · tent_z(ez)[k]
//   kind 'xyz'（角点，y ≠ 0 且 z ≠ 0）：槽 = T(x,y,z) − T(x,y,0) − T(x,0,z) + T(x,0,0)，权重 = tent_x[i] · tent_y[j] · tent_z[k]
//   三种槽合起来 = 网格上 T 的三线性插值（ANOVA 展开逐项相等）；角点槽缺省时退化为 T(ex,ey,0) + [T(ex,0,ez) − T(ex,0,0)]。结点上精确，结点间分段线性（连续），超出末结点夹在末结点。
//   kind 'hat'（层级加密结点）：权重 = hat(ex; hx) · hat(ey; hy) · hat(ez; hz)，hat(v; [l,c,r]) = 分段线性帽（l、r 处 0，c 处 1，区间外 0）；
//   槽 = T(结点) − 粗网格插值(结点)：加密帽在其他粗/细结点上为 0 → 粗结点上不变，加密结点上精确，处处连续。
// 连续性兜底：欧拉主值在 |ey|→90°、|ex|/|ez|→180° 处会跳，故全部权重再乘 fade = Π (1 − smoothstep(|e_a|; f0_a, f1_a))（限位外很远才起作用，跳变处权重已为 0）。
// 站姿 q = 单位 → (0,0,0) → 所有 tent 质量落在 0 结点，(0,0) 不建槽、xz 槽 z=0 不建 → 权重全 0（模型逐位等于底版）。不看姿势名、不查表、无开关。
// f1j：cfg.hipFade = { bones:[骨名…], a:[a0,a1] }（可选）：每根骨局部旋转总角 ang（°），权重再乘 Π (1 − smoothstep(ang; a0, a1))——连续、不看姿势名；cfg.sides 同时列这些骨（页面 corrUpdate 只把 sides 里的骨读进 Q）。缺省时与 f1h 逐位相同。
// cfg = { src, xs, ys, zs, fade:{x:[f0,f1], y:[..], z:[..]}, targets:[{kind:'xy'|'xz'|'xyz', i, j, k?, gain?, name}] }
export function eulerXYZ(q) { let [x, y, z, w] = q; const n = Math.hypot(x, y, z, w) || 1; x /= n; y /= n; z /= n; w /= n;
  const m11 = 1 - 2 * (y * y + z * z), m12 = 2 * (x * y - z * w), m13 = 2 * (x * z + y * w), m22 = 1 - 2 * (x * x + z * z), m23 = 2 * (y * z - x * w), m32 = 2 * (y * z + x * w), m33 = 1 - 2 * (x * x + y * y);
  const D = 180 / Math.PI; const ey = Math.asin(Math.max(-1, Math.min(1, m13)));
  if (Math.abs(m13) < 0.9999999) return [Math.atan2(-m23, m33) * D, ey * D, Math.atan2(-m12, m11) * D];
  return [Math.atan2(m32, m22) * D, ey * D, 0]; }
const tentW = (G, v) => { const n = G.length; const out = new Array(n).fill(0); if (v <= G[0]) { out[0] = 1; return out; } if (v >= G[n - 1]) { out[n - 1] = 1; return out; }
  for (let i = 0; i < n - 1; i++) if (v <= G[i + 1]) { const t = (v - G[i]) / (G[i + 1] - G[i]); out[i] = 1 - t; out[i + 1] = t; return out; } out[n - 1] = 1; return out; };
const hat = (v, h) => (v <= h[0] || v >= h[2]) ? (v === h[1] ? 1 : 0) : v <= h[1] ? (v - h[0]) / (h[1] - h[0]) : (h[2] - v) / (h[2] - h[1]);
const ss = x => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
export function corrWeightsSP(cfg, Q) { const e = eulerXYZ(Q[cfg.src] || [0, 0, 0, 1]); const F = cfg.fade || {};
  let fade = 1; ['x', 'y', 'z'].forEach((a, k) => { const f = F[a]; if (f) fade *= 1 - ss((Math.abs(e[k]) - f[0]) / (f[1] - f[0])); });
  if (cfg.hipFade) { const H = cfg.hipFade; for (const b of H.bones) { const q = Q[b]; if (!q) continue; const n = Math.hypot(q[0], q[1], q[2], q[3]) || 1; const ang = 2 * Math.acos(Math.min(1, Math.abs(q[3] / n))) * 180 / Math.PI; fade *= 1 - ss((ang - H.a[0]) / (H.a[1] - H.a[0])); } } // f1j：髋屈角渐退（结点目标按腿中立求得；髋 corr 起作用后不叠加）
  const tx = tentW(cfg.xs, e[0]), ty = tentW(cfg.ys, e[1]), tz = tentW(cfg.zs, e[2]);
  return cfg.targets.map(T => fade * (T.gain ?? 1) * (T.kind === 'hat' ? hat(e[0], T.hx) * hat(e[1], T.hy) * hat(e[2], T.hz) : tx[T.i] * (T.kind === 'xy' ? ty[T.j] : T.kind === 'xz' ? tz[T.j] : ty[T.j] * tz[T.k]))); }
