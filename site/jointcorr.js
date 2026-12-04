// C2 修正形变驱动（姿势空间修正形状 PSD）：与 site/jointfix.js 同一公式（纯数组，node / 浏览器共用）
// 每侧髋：大腿方向 d = q · d0（d0 = 静止骨轴，扭转不影响 d）；球坐标 屈 f = atan2(d.z, −d.y)、展 a = asin(side · d.x)（左 +1 / 右 −1，内收为负）
//   = 扫描姿势 H1/H2/H3 的 (f, a) 定义。f < −90 时 +360（f 在 (−90, 270] 上连续，接缝在大腿朝正后上方，那里所有形状为 0）。
// 修正形状挂在 (f, a) 网格结点上，权重 = 双线性帐篷函数（夹到网格范围）→ 每个权重都是 (f, a) 的连续分段线性函数。
//   a 网格最后一行是「极点」结点（a = 90°，大腿正侧平举，f 无意义）：它不按 f 拆分，靠近极点时 f 方向的权重随 a 帐篷函数连续让给它 → 极点处也连续。
//   内收方向的极点（a → −90°）用渐退 g = 1 − smoothstep((−a − 60)/25) 收到 0。
//   f 网格首尾结点（f ≤ f0、f ≥ fEnd）的形状恒为 0 → 常规站姿/小角度权重全 0，模型逐位不变。
export function legFA(q, d0, side) { // q = [x,y,z,w]
  const [x, y, z, w] = q; const [vx, vy, vz] = d0; // d = q v q*
  const tx = 2 * (y * vz - z * vy), ty = 2 * (z * vx - x * vz), tz = 2 * (x * vy - y * vx);
  const dx = vx + w * tx + (y * tz - z * ty), dy = vy + w * ty + (z * tx - x * tz), dz = vz + w * tz + (x * ty - y * tx); const l = Math.hypot(dx, dy, dz) || 1;
  let f = Math.atan2(dz / l, -dy / l) * 180 / Math.PI; if (f < -90) f += 360; const a = Math.asin(Math.max(-1, Math.min(1, side * dx / l))) * 180 / Math.PI; return [f, a];
}
export function tent(G, v) { const n = G.length; v = Math.min(G[n - 1], Math.max(G[0], v)); const out = new Array(n).fill(0);
  for (let i = 0; i < n - 1; i++) if (v <= G[i + 1]) { const t = (v - G[i]) / (G[i + 1] - G[i]); out[i] = 1 - t; out[i + 1] = t; return out; } out[n - 1] = 1; return out; }
const ss = x => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
// cfg = { flex:[f0..fEnd], abd:[...,90(极点)], pole:bool, sides:{left:{src,d0,side}, right:{...}}, targets:[{side, fi, ai}]（ai = abd.length−1 且 pole 时为极点，fi 忽略） }
export function corrWeights(cfg, Q) {
  const S = {}; for (const [s, C] of Object.entries(cfg.sides)) { const [f, a] = legFA(Q[C.src] || [0, 0, 0, 1], C.d0, C.side); const g = 1 - ss((-a - 60) / 25); S[s] = { tf: tent(cfg.flex, f), ta: tent(cfg.abd, a), g, f, a }; }
  const na = cfg.abd.length;
  // 组合形状 P_i（对称两腿结点 i 上的残差 = 对称解 − 左单腿解 − 右单腿解）：权重 = ½(wL_i·ΣwR + wR_i·ΣwL)，Σw = 该侧所有非零结点权重之和（连续）。
  //   两腿同在结点 i → 1；一腿伸直（Σw = 0）→ 0；两腿在不同结点 → 各取一半；结点之间按帐篷函数插值（∑_i 权重 = ΣwL·ΣwR，分区不缺不重）。
  const wn = (s, fi, ai) => (cfg.pole && ai === na - 1) ? s.ta[ai] * s.g : s.tf[fi] * s.ta[ai] * s.g;
  const sum = {}; for (const k of ['left', 'right']) sum[k] = cfg.targets.filter(t => t.side === k).reduce((q, t) => q + wn(S[k], t.fi, t.ai), 0);
  //   pairL / pairR（组合形状按 x 拆成左右两半）：左半权重 = wL_i·ΣwR，右半 = wR_i·ΣwL —— 两腿在不同结点时各侧用本侧结点的组合形状。
  return cfg.targets.map(t => { if (t.side === 'pairL') return wn(S.left, t.fi, t.ai) * sum.right; if (t.side === 'pairR') return wn(S.right, t.fi, t.ai) * sum.left;
    if (t.side === 'pair') { const l = wn(S.left, t.fi, t.ai), r = wn(S.right, t.fi, t.ai);
      // 两腿姿态差衰减（可选 cfg.pairDiff = [展差 d0, d1, 屈差 e0, e1]）：组合形状来自对称两腿，两腿差得越多越不适用 → 按 |aL−aR|、|fL−fR| 连续减弱
      const pd = cfg.pairDiff ? (1 - ss((Math.abs(S.left.a - S.right.a) - cfg.pairDiff[0]) / (cfg.pairDiff[1] - cfg.pairDiff[0]))) * (1 - ss((Math.abs(S.left.f - S.right.f) - cfg.pairDiff[2]) / (cfg.pairDiff[3] - cfg.pairDiff[2]))) : 1;
      return pd * (cfg.pairMode === 'prod' ? l * r : 0.5 * (l * sum.right + r * sum.left)); }
    const s = S[t.side];
    // 对侧内收衰减（可选 cfg.oppAdd = [α, a0, a1]）：对侧腿内收越多（a_opp 从 −a0 到 −a1），本侧单腿形状按 1 − α·smoothstep 连续减弱（两腿交叉接触区不让单腿形状推进去）
    const o = t.side === 'left' ? 'right' : 'left';
    let oa = cfg.oppAdd ? 1 - cfg.oppAdd[0] * ss((-S[o].a - cfg.oppAdd[1]) / (cfg.oppAdd[2] - cfg.oppAdd[1])) : 1;
    // 对侧外展衰减（可选 cfg.oppAbd = [β, a0, a1]）：单腿形状是在对侧腿伸直时求的；对侧腿外展（a_opp 从 a0 到 a1）而又没进组合形状的范围（Σw_opp 小）时，
    //   按 1 − β·smoothstep·(1 − Σw_opp) 连续减弱。两腿都在网格内（Σw_opp = 1）时不衰减 → 对称结点仍精确。
    if (cfg.oppAbd) oa *= 1 - cfg.oppAbd[0] * ss((S[o].a - cfg.oppAbd[1]) / (cfg.oppAbd[2] - cfg.oppAbd[1])) * (1 - Math.min(1, sum[o])); if (cfg.pole && t.ai === na - 1) return s.ta[t.ai] * s.g * oa; return s.tf[t.fi] * s.ta[t.ai] * s.g * oa; });
}
// (f, a) → 大腿方向（静止骨轴为 −y 时）；关键姿势构造用
export function faDir(f, a, side) { const r = Math.PI / 180; return [side * Math.sin(a * r), -Math.cos(a * r) * Math.cos(f * r), Math.cos(a * r) * Math.sin(f * r)]; }
// ---- E1 肘部修正形状（2026-12-04）：每侧前臂局部旋转 q → 屈肘角 e = ∠(a, q·a)（a = 前臂静止骨轴，扭转不影响 e），
//   可选旋前旋后 φ（× 每侧 sg：左 +1、右 −1，使两侧同号 = 界面「肘·旋前/旋后」值） = q 绕 ah（a 去掉肘铰链 y 分量）的扭转角（= wristfix-r3 的 φ，连续展开前的主值）。
//   权重 = 帐篷函数 tent(flex, e)[fi]（× tent(phi, φ)[pj]，有 phi 网格时）→ e（、φ）的连续分段线性函数；flex[0] 结点形状恒为 0（e ≤ flex[0] 时权重全 0，模型逐位不变）。
// cfg = { flex:[e0..], phi?:[...], sides:{left:{src, a}, right:{...}}, targets:[{side, fi, pj?}] }
export function elbowEP(q, a) { const [x, y, z, w0] = q; const [vx, vy, vz] = a;
  const tx = 2 * (y * vz - z * vy), ty = 2 * (z * vx - x * vz), tz = 2 * (x * vy - y * vx);
  const dx = vx + w0 * tx + (y * tz - z * ty), dy = vy + w0 * ty + (z * tx - x * tz), dz = vz + w0 * tz + (x * ty - y * tx); const l = Math.hypot(dx, dy, dz) || 1;
  const e = Math.acos(Math.max(-1, Math.min(1, (dx * vx + dy * vy + dz * vz) / l))) * 180 / Math.PI;
  const hl = Math.hypot(vx, vz) || 1, hx = vx / hl, hz = vz / hl; const sg = w0 < 0 ? -1 : 1; const phi = 2 * Math.atan2(sg * (x * hx + z * hz), sg * w0) * 180 / Math.PI;
  return [e, phi]; }
export function corrWeightsE(cfg, Q) { const S = {};
  for (const [s, C] of Object.entries(cfg.sides)) { const [e, p0] = elbowEP(Q[C.src] || [0, 0, 0, 1], C.a); const p = (C.sg || 1) * p0; /* φ 按侧取号：右臂 ah ≈ −x，原始 φ 与界面值反号 */ S[s] = { te: tent(cfg.flex, e), tp: cfg.phi ? tent(cfg.phi, p) : null, e, p }; }
  return cfg.targets.map(t => { const s = S[t.side]; return s.te[t.fi] * (s.tp ? s.tp[t.pj] : 1); }); }
