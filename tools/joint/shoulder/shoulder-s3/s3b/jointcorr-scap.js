// S3 肩部附加修正层（2026-12-05，独立文件；node / 浏览器共用，与 CPU 扫描同一函数）
// ① corrS3（上臂方向驱动，扩到 θ ≥ 50 前方）：corrWeightsS3 —— 同 jointcorr-shoulder.js 的 θ/φ 分解（armSTP），再乘扭转 ψ 的分段线性帐篷（非周期，网格两端结点无形状，
//    ψ 在 ±180 处的跳变落在权重 0 区）。权重 = tent(th, θ)[ti] × tentP(ph, φ)[pj] × tent(ps, ψ)[k]。cfg = { th, ph, ps, sides:{left:{src,d0,r0,side}}, targets:[{side,ti,pj,k}] }
// ② corrP（肩胛驱动）：每侧肩胛局部旋转 q（xxScapula.quaternion，父 = torso）作用在侧向单位向量 u = (side,0,0) 上：d = q·u；
//    前伸角 p = atan2(d.z, side·d.x)（+ = 往前；左肩胛 −Y、右肩胛 +Y 都是前伸），上提角 e = asin(d.y)（+ = 耸肩）。d 只在 d = −u（转 180°，不可达）处奇异。
//    权重：目标带 pi 取 tent(pg, p)[pi]，带 ei 取 tent(eg, e)[ei]，两者都带取乘积（分段线性，网格两端外按端点保持）；p = e = 0 结点无形状 → 肩胛不动时权重全 0。
//    cfg = { pg, eg, sides:{left:{src, side:1}, right:{src, side:−1}}, targets:[{side, pi?, ei?}] }
// 不看姿势名、不查表、无开关。
import { armSTP } from './jointcorr-shoulder.js';
const rot = (q, v) => { const [x, y, z, w] = q; const [vx, vy, vz] = v; const tx = 2 * (y * vz - z * vy), ty = 2 * (z * vx - x * vz), tz = 2 * (x * vy - y * vx);
  return [vx + w * tx + (y * tz - z * ty), vy + w * ty + (z * tx - x * tz), vz + w * tz + (x * ty - y * tx)]; };
export function scapPE(q, side) { const [dx, dy, dz] = rot(q, [side, 0, 0]); const l = Math.hypot(dx, dy, dz) || 1;
  return [Math.atan2(dz / l, side * dx / l) * 180 / Math.PI, Math.asin(Math.max(-1, Math.min(1, dy / l))) * 180 / Math.PI]; }
const tentS = (G, v) => { const n = G.length; v = Math.min(G[n - 1], Math.max(G[0], v)); const out = new Array(n).fill(0);
  for (let i = 0; i < n - 1; i++) if (v <= G[i + 1]) { const t = (v - G[i]) / (G[i + 1] - G[i]); out[i] = 1 - t; out[i + 1] = t; return out; } out[n - 1] = 1; return out; };
const tentP = (G, v) => { const n = G.length; const out = new Array(n).fill(0); const w = x => ((x % 360) + 360) % 360;
  for (let i = 0; i < n; i++) { const a = G[i], b = i + 1 < n ? G[i + 1] : G[0] + 360; const span = b - a; if (w(v - a) <= span) { const t = w(v - a) / span; out[i] += 1 - t; out[(i + 1) % n] += t; return out; } } return out; };
export function corrWeightsS3(cfg, Q) { const S = {};
  for (const [s, C] of Object.entries(cfg.sides)) { const [th, ph, psi] = armSTP(Q[C.src] || [0, 0, 0, 1], C.d0, C.side, C.r0); S[s] = { tt: tentS(cfg.th, th), tp: tentP(cfg.ph, ph), ts: tentS(cfg.ps, psi) }; }
  return cfg.targets.map(t => { const s = S[t.side]; return s.tt[t.ti] * s.tp[t.pj] * s.ts[t.k]; }); }
export function corrWeightsP(cfg, Q) { const S = {};
  for (const [s, C] of Object.entries(cfg.sides)) { const [p, e] = scapPE(Q[C.src] || [0, 0, 0, 1], C.side); S[s] = { tp: tentS(cfg.pg, p), te: tentS(cfg.eg, e) }; }
  return cfg.targets.map(t => (t.pi != null ? S[t.side].tp[t.pi] : 1) * (t.ei != null ? S[t.side].te[t.ei] : 1)); }
