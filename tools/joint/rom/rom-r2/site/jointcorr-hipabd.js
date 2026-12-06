// H1 髋外上侧凹陷修正形状驱动（2026-12-05，独立文件；node / 浏览器共用，不依赖其他 jointcorr*）
// 每侧大腿局部旋转 q（Thigh 骨 quaternion，相对骨盆）分解为 摆动 + 扭转（swing-twist，扭转轴 = 静止骨轴 d0）：
//   摆动方向 d = q·d0 → (屈 f, 展 a) = jointcorr.js legFA 同一定义（f 正 = 前屈、负 = 后伸；a 正 = 外展）；
//   扭转 ψ = 2·atan2(q·d0, w)（× 每侧 sg，左 +1、右 −1，两侧镜像同号）。
// 权重 = 三个帐篷函数之积（分段线性、连续；先夹到网格范围）：
//   tent(abd, a)[ai] × tent(flex, f)[fi] × tent(rot, ψ)[rj]；abd 末结点 = 极点（a = 90°，大腿正侧平举，f 无意义）不按 f 拆分。
//   网格首结点（a = 0、f = flex[0]、ψ = rot[0]）与末结点（f = flex[末]、ψ = rot[末]）的形状恒为 0：
//   不外展（a ≤ 0）、屈/伸超出网格、|ψ| ≥ rot 端点时权重全 0 → 常规站姿/内收/纯屈伸模型逐位不变；ψ 在 ±180° 接缝处为 0，连续。
// cfg = { abd:[0, a1, …, 90], pole:true, flex:[f0, …, fEnd], rot?:[ψ0, …, ψEnd], sides:{left:{src:'leftThigh', d0:[…], side:1, sg:1}, right:{…}}, targets:[{side, ai, fi, rj?}] }
const tentA = (G, v) => { const n = G.length; v = Math.min(G[n - 1], Math.max(G[0], v)); const out = new Array(n).fill(0);
  for (let i = 0; i < n - 1; i++) if (v <= G[i + 1]) { const t = (v - G[i]) / (G[i + 1] - G[i]); out[i] = 1 - t; out[i + 1] = t; return out; } out[n - 1] = 1; return out; };
export function hipSwingTwist(q, d0, side) { const [x, y, z, w0] = q; const [vx, vy, vz] = d0;
  const tx = 2 * (y * vz - z * vy), ty = 2 * (z * vx - x * vz), tz = 2 * (x * vy - y * vx);
  const dx = vx + w0 * tx + (y * tz - z * ty), dy = vy + w0 * ty + (z * tx - x * tz), dz = vz + w0 * tz + (x * ty - y * tx); const l = Math.hypot(dx, dy, dz) || 1;
  let f = Math.atan2(dz / l, -dy / l) * 180 / Math.PI; if (f < -90) f += 360; const a = Math.asin(Math.max(-1, Math.min(1, side * dx / l))) * 180 / Math.PI;
  const vl = Math.hypot(vx, vy, vz) || 1; const sg = w0 < 0 ? -1 : 1; const psi = 2 * Math.atan2(sg * (x * vx + y * vy + z * vz) / vl, sg * w0) * 180 / Math.PI;
  return [f, a, psi]; }
export function corrWeightsA(cfg, Q) { const S = {}; const na = cfg.abd.length;
  for (const [s, C] of Object.entries(cfg.sides)) { const [f, a, p0] = hipSwingTwist(Q[C.src] || [0, 0, 0, 1], C.d0, C.side); const p = (C.sg || 1) * p0;
    S[s] = { ta: tentA(cfg.abd, a), tf: tentA(cfg.flex, f), tr: cfg.rot ? tentA(cfg.rot, p) : null, f, a, p }; }
  return cfg.targets.map(t => { const s = S[t.side]; const r = s.tr ? s.tr[t.rj] : 1; return (cfg.pole && t.ai === na - 1) ? s.ta[t.ai] * r : s.ta[t.ai] * s.tf[t.fi] * r; }); }
