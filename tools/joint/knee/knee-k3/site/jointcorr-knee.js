// K1 膝部修正形状驱动（2026-12-04，独立文件，不依赖 jointcorr.js；node / 浏览器共用）
// 每侧小腿局部旋转 q（Shin 骨 quaternion）→ 屈膝角 e = ∠(a, q·a)，a = 小腿静止骨轴（膝→踝，骨局部 = 世界静止方向，因 Shin 静止旋转为单位）。
//   绕骨轴的扭转（小腿内外旋）不改变 e；e 只取决于小腿相对大腿的摆角 → 修正形状是屈膝角的连续函数。
// 权重 = tent(flex, e)[fi]（双线性帐篷 = 分段线性、连续；先夹到网格范围）；flex[0] 结点形状恒为 0 → e ≤ flex[0] 时权重全 0，模型逐位不变。
//   可选 rot 网格（cfg.rot，小腿扭转角 ψ = swing-twist 分解里绕 a 的 twist，× 每侧 sg（左 −1、右 +1）使两侧外旋 = 脚尖朝外为正）：权重再 × tent(rot, ψ)[rj]。
// cfg = { flex:[e0..], rot?:[...], sides:{left:{src:'leftShin', a:[..], sg:1}, right:{...}}, targets:[{side, fi, rj?}] }
const tentK = (G, v) => { const n = G.length; v = Math.min(G[n - 1], Math.max(G[0], v)); const out = new Array(n).fill(0);
  for (let i = 0; i < n - 1; i++) if (v <= G[i + 1]) { const t = (v - G[i]) / (G[i + 1] - G[i]); out[i] = 1 - t; out[i + 1] = t; return out; } out[n - 1] = 1; return out; };
export function kneeEP(q, a) { const [x, y, z, w0] = q; const [vx, vy, vz] = a;
  const tx = 2 * (y * vz - z * vy), ty = 2 * (z * vx - x * vz), tz = 2 * (x * vy - y * vx);
  const dx = vx + w0 * tx + (y * tz - z * ty), dy = vy + w0 * ty + (z * tx - x * tz), dz = vz + w0 * tz + (x * ty - y * tx); const l = Math.hypot(dx, dy, dz) || 1;
  const e = Math.acos(Math.max(-1, Math.min(1, (dx * vx + dy * vy + dz * vz) / l))) * 180 / Math.PI;
  const sg = w0 < 0 ? -1 : 1; const psi = 2 * Math.atan2(sg * (x * vx + y * vy + z * vz), sg * w0) * 180 / Math.PI; // 扭转角（swing-twist 的 twist，绕 a）
  return [e, psi]; }
export function corrWeightsK(cfg, Q) { const S = {};
  for (const [s, C] of Object.entries(cfg.sides)) { const [e, p0] = kneeEP(Q[C.src] || [0, 0, 0, 1], C.a); const p = (C.sg || 1) * p0; S[s] = { te: tentK(cfg.flex, e), tr: cfg.rot ? tentK(cfg.rot, p) : null, e, p }; }
  return cfg.targets.map(t => { const s = S[t.side]; return s.te[t.fi] * (s.tr ? s.tr[t.rj] : 1); }); }
// K3（2026-12-06 knee-k3）：corrKX 驱动（深屈 165–180 追加层）。小腿局部旋转 q 的 XYZ 欧拉分解（同界面的「屈/旋」两轴）：
//   屈 α = atan2(2(wx − yz), 1 − 2(x² + y²))，取 |α| ∈ [0, 180]（过 ±180 连续；kneeEP 的 e 在扭转时到不了 180、且过最大值后回落，不能当深屈参数）；
//   扭转 β = asin(2(xz + wy))（绕小腿自身轴，在屈 180 处不奇异；corrK 的 swing-twist ψ 在 e→180 时发散到 ±180）。
//   目标槽（tw 'beta'）：权重 = tent(flex, |α|)[fi] × tent(rotB, sgB·β)[rj]；flex[0] 结点恒 0 → |α| ≤ flex[0] 时全 0（模型逐位不变）。
//   抵消槽（tw 'psi'，cum）：权重 = (1 − tent(flex, |α|)[0]) × tent(flexK, e)[fK] × tent(rot, sg·ψ)[rj] = 新层份额 s × corrK 自身 165 档权重
//   侧摆渐退（cfg.gz = [g0, g1]）：γ = 欧拉 z = atan2(2(wz − xy), 1 − 2(y² + z²))，目标槽与抵消槽都 × tent([g0, g1], |γ|)[0]（|γ| ≤ g0 全权、≥ g1 为 0 = 退回 corrK）；cfg.gb = [b0, b1] 同法按 |β|（扭转超出 rotB 网格 ±30 时退回）。
//   扭转分摊槽（tw 'psiK'）：权重 = tent(flexK, e)[fi] × tent(rot, sg·ψ)[rj] = corrK 自身该结点的权重（数据 = 新结点形状 − 原槽，等于替换该结点形状）。
//     → 与目标槽合起来：corrK 165 档贡献按 (1 − s) 渐退、目标形状按 s 渐入（数据 = −corrK 165 档原槽）。全是关节角的连续函数，不看姿势名。
export function kneeAB(q) { const [x, y, z, w] = q; return [Math.abs(Math.atan2(2 * (w * x - y * z), 1 - 2 * (x * x + y * y))) * 180 / Math.PI, Math.asin(Math.max(-1, Math.min(1, 2 * (x * z + w * y)))) * 180 / Math.PI, Math.atan2(2 * (w * z - x * y), 1 - 2 * (y * y + z * z)) * 180 / Math.PI]; }
export function corrWeightsKX(cfg, Q) { const S = {};
  for (const [s, C] of Object.entries(cfg.sides)) { const q = Q[C.src] || [0, 0, 0, 1]; const [e, p0] = kneeEP(q, C.a); const [al, be, ga] = kneeAB(q); const gz = (cfg.gz ? tentK(cfg.gz, Math.abs(ga))[0] : 1) * (cfg.gb ? tentK(cfg.gb, Math.abs(be))[0] : 1); /* γ = 欧拉 z（小腿侧摆）：结点只在 γ = 0 上求，|γ| 从 gz[0] 到 gz[1] 整层（含抵消槽）线性退回 corrK；|β| 超出 rotB 网格时同样按 gb 退回 */
    S[s] = { gz, ta: tentK(cfg.flex, al), tK: tentK(cfg.flexK, e), tk: tentK(cfg.flexK, e)[cfg.fK], tp: tentK(cfg.rot, (C.sg || 1) * p0), tb: tentK(cfg.rotB, (C.sgB || 1) * be) }; }
  return cfg.targets.map(t => { const s = S[t.side]; return t.tw === 'psiK' ? s.tK[t.fi] * s.tp[t.rj] : t.tw === 'psi' ? s.gz * (1 - s.ta[0]) * s.tk * s.tp[t.rj] : s.gz * s.ta[t.fi] * s.tb[t.rj]; }); }
