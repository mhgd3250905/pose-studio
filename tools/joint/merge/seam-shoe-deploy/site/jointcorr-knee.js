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
