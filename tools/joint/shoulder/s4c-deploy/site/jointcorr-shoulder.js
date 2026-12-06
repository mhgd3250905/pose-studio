// S2 肩部修正层 corrS（2026-12-05，独立文件；node / 浏览器共用，与 CPU 扫描同一函数，不依赖其他 jointcorr*）
// 每侧上臂局部旋转 q（xxUpperArm.quaternion，父 = xxScapula）分解为 摆动 + 扭转（扭转轴 = 上臂静止骨轴 d0）：
//   方向 d = r0·q·d0（r0 = 把 d0 转到正侧方 (side,0,0) 的固定旋转，静止姿势 = θ 90、φ 90）；
//   抬起角 θ = acos(−d.y)（0 = 下垂，90 = 水平，180 = 过顶）；平面角 φ = atan2(side·d.x, d.z)（0 = 正前，90 = 侧方，±180 = 正后，<0 = 越过中线）；
//   扭转 ψ = 2·atan2(q·d0, w)（w ≥ 0 半球）× side（两侧镜像同号）。
// 权重 = tent(th, θ)[ti] × tentP(ph, φ)[pj] × g(ψ)，三者都是连续分段线性函数：
//   th[0] = 0 为极点结点（φ 无意义，不按 φ 拆分）；th 末结点及之后（手臂抬起）没有形状 → 权重 0；φ 周期网格，首尾相接；
//   g(ψ) = clamp((tw[1] − |ψ − tw0|)/(tw[1] − tw[0]), 0, 1)（离中性扭转 tw0 越远越淡出；tw 缺省 = 不看扭转；tw0 = 结点形状所用的中性扭转，缺省 0）。
//   不看姿势名、不查表、无开关。
// cfg = { th:[0, …], ph:[…升序，跨度 < 360], tw?:[ψ0, ψ1], tw0?, sides:{left:{src, d0, r0, side:1}, right:{…, side:−1}}, targets:[{side, ti, pj?}] }
const rot = (q, v) => { const [x, y, z, w] = q; const [vx, vy, vz] = v; const tx = 2 * (y * vz - z * vy), ty = 2 * (z * vx - x * vz), tz = 2 * (x * vy - y * vx);
  return [vx + w * tx + (y * tz - z * ty), vy + w * ty + (z * tx - x * tz), vz + w * tz + (x * ty - y * tx)]; };
export function armSTP(q, d0, side, r0) { let d = rot(q, d0); if (r0) d = rot(r0, d); const [dx, dy, dz] = d; const l = Math.hypot(dx, dy, dz) || 1;
  const th = Math.acos(Math.max(-1, Math.min(1, -dy / l))) * 180 / Math.PI; const ph = Math.atan2(side * dx / l, dz / l) * 180 / Math.PI;
  const vl = Math.hypot(...d0) || 1; const sg = q[3] < 0 ? -1 : 1; const psi = side * 2 * Math.atan2(sg * (q[0] * d0[0] + q[1] * d0[1] + q[2] * d0[2]) / vl, sg * q[3]) * 180 / Math.PI;
  return [th, ph, psi]; }
const tentS = (G, v) => { const n = G.length; v = Math.min(G[n - 1], Math.max(G[0], v)); const out = new Array(n).fill(0);
  for (let i = 0; i < n - 1; i++) if (v <= G[i + 1]) { const t = (v - G[i]) / (G[i + 1] - G[i]); out[i] = 1 - t; out[i + 1] = t; return out; } out[n - 1] = 1; return out; };
const tentP = (G, v) => { const n = G.length; const out = new Array(n).fill(0); const w = x => ((x % 360) + 360) % 360;
  for (let i = 0; i < n; i++) { const a = G[i], b = i + 1 < n ? G[i + 1] : G[0] + 360; const span = b - a; if (w(v - a) <= span) { const t = w(v - a) / span; out[i] += 1 - t; out[(i + 1) % n] += t; return out; } } return out; };
export function corrWeightsS(cfg, Q) { const S = {};
  for (const [s, C] of Object.entries(cfg.sides)) { const [th, ph, psi] = armSTP(Q[C.src] || [0, 0, 0, 1], C.d0, C.side, C.r0);
    const g = cfg.tw ? Math.min(1, Math.max(0, (cfg.tw[1] - Math.abs(psi - (cfg.tw0 || 0))) / (cfg.tw[1] - cfg.tw[0]))) : 1; S[s] = { tt: tentS(cfg.th, th), tp: tentP(cfg.ph, ph), g }; }
  return cfg.targets.map(t => { const s = S[t.side]; return s.g * (t.pj == null ? s.tt[t.ti] : s.tt[t.ti] * s.tp[t.pj]); }); }
