// S1 肩部修正形状驱动 corrS（2026-12-05，独立文件；node / 浏览器共用，与 CPU 扫描同一函数）
// 每侧上臂局部旋转 q（xxUpperArm.quaternion，父 = xxScapula）→ 上臂方向 d = q·d0（d0 = 上臂静止骨轴；绕骨轴的扭转不影响 d）：
//   抬起角 θ = acos(−d.y)（0 = 下垂贴体侧，90 = 水平，180 = 过顶）；平面角 φ = atan2(side·d.x, d.z)（0 = 正前，90 = 侧方，±180 = 正后，<0 = 越过中线交叉）。
// 权重 = 帐篷函数：θ 网格 th[]（首尾 = 极点：θ = 0 / 180 时 φ 无意义，极点结点不按 φ 拆分）× φ 网格 ph[]（周期 360°，结点间线性、首尾相接）
//   → 每个权重都是上臂方向的连续分段线性函数；所有权重之和 = 1（分区不缺不重）。不看姿势名、不查表、无开关。
// cfg = { th:[0, …, 180], ph:[…升序，跨度 < 360], sides:{left:{src, d0, side:1}, right:{…, side:−1}}, targets:[{side, ti, pj?}]（ti = 0 或 th.length−1 为极点，无 pj）}
const rot = (q, v) => { const [x, y, z, w] = q; const [vx, vy, vz] = v; const tx = 2 * (y * vz - z * vy), ty = 2 * (z * vx - x * vz), tz = 2 * (x * vy - y * vx);
  return [vx + w * tx + (y * tz - z * ty), vy + w * ty + (z * tx - x * tz), vz + w * tz + (x * ty - y * tx)]; };
// r0（可选）= 把静止骨轴 d0 转到正侧方 (side,0,0) 的固定旋转：静止 T 姿势恰好落在 θ = 90、φ = 90 结点（该结点形状为 0 → 静止/小角度逐位不变）
export function armTP(q, d0, side, r0) { let d = rot(q, d0); if (r0) d = rot(r0, d); const [dx, dy, dz] = d; const l = Math.hypot(dx, dy, dz) || 1;
  const th = Math.acos(Math.max(-1, Math.min(1, -dy / l))) * 180 / Math.PI; const ph = Math.atan2(side * dx / l, dz / l) * 180 / Math.PI; return [th, ph]; }
const tentS = (G, v) => { const n = G.length; v = Math.min(G[n - 1], Math.max(G[0], v)); const out = new Array(n).fill(0);
  for (let i = 0; i < n - 1; i++) if (v <= G[i + 1]) { const t = (v - G[i]) / (G[i + 1] - G[i]); out[i] = 1 - t; out[i + 1] = t; return out; } out[n - 1] = 1; return out; };
export function tentP(G, v) { const n = G.length; const out = new Array(n).fill(0); const w = x => ((x % 360) + 360) % 360; // 周期帐篷
  for (let i = 0; i < n; i++) { const a = G[i], b = i + 1 < n ? G[i + 1] : G[0] + 360; const span = b - a; const t = w(v - a) / span; if (w(v - a) <= span) { out[i] += 1 - t; out[(i + 1) % n] += t; return out; } } return out; }
export function corrWeightsS(cfg, Q) { const S = {}, nt = cfg.th.length;
  for (const [s, C] of Object.entries(cfg.sides)) { const [th, ph] = armTP(Q[C.src] || [0, 0, 0, 1], C.d0, C.side, C.r0); S[s] = { tt: tentS(cfg.th, th), tp: tentP(cfg.ph, ph), th, ph }; }
  return cfg.targets.map(t => { const s = S[t.side]; if (t.ti === 0 || t.ti === nt - 1) return s.tt[t.ti]; return s.tt[t.ti] * s.tp[t.pj]; }); }
