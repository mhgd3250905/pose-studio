/* jointtwist-limb.js（2026-12-06 twist-fix2 at1）：足自转（足绕小腿轴的扭转）分一部分给小腿——页面 jointfix.js 与 CPU lib/rig.mjs 共用同一函数。
 *  现状：Shin|Foot 权重带只有约 3 cm（踝），足绕小腿轴转 θ 时 θ 全压在这条窄带里（25° → 8.2 °/cm、环面积 0.95）。小腿骨权重整根均匀（无辅助骨），
 *    不改权重就没法只扭「小腿下段」；能做的是把一部分扭转经小腿代理骨挪到膝带（Thigh|Shin，约 5 cm）：小腿整段跟着转 φ，踝带只剩 θ − φ。
 *  做法：蒙皮里小腿骨换成同名代理骨（挂真小腿骨下、位置 0、局部 = R(a, φ)，a = 小腿静止轴），真骨不动 → 足、膝、髌骨、分享码、脚的位置都不变。
 *    θ = 足局部四元数按界面滑块同一分解（three Euler 'XYZ'）的 Y 分量 asin(2(xz + yw))（= 滑块「外展/内收」，对四元数处处连续，
 *      只屈伸/内外翻时恒为 0；加 1e-5 rad 连续软死区，同 jointtwist-spine.js）；t = 小腿局部四元数的同一 Y 分量（膝带原有扭转，滑块「小腿 Y」）。
 *    摆角（门用）= 骨 Y 轴经 q 后与 Y 的夹角（不含扭转；同 jointtwist-spine.js）。
 *    φ0 = share·θ；接收上限：膝带新扭转 |t + φ| ≤ max(|t|, ρ)；门 g = (1 − smoothstep(k0, k1, 屈膝摆角))·(1 − smoothstep(f0, f1, 踝摆角))——
 *    屈膝时膝带是弯的（再加扭转会压扁腘窝/膝前，审计 KN-f90-y35 已是 B 级），踝大幅屈伸时不动（可选，f1 = 0 关）。
 *    φ = g · clamp(φ0, −ρ' − t, ρ' − t)，ρ' = max(|t|, ρ)；θ = 0 或 g = 0 时 φ = 0 → 代理骨 = 单位、蒙皮逐位同底版。
 *  全部是 clamp/max/smoothstep 的连续组合；不看姿势名、不查表、无开关、不靠描边。
 *  cfg = model extras.jointFix.limbTwist：{ pairs:[{ src:'leftFoot', dst:'leftShin', axis:[ax,ay,az] }, …], share, rho, gateKnee:[k0,k1], gateAnkle?:[f0,f1] } */
const ss = u => { u = Math.min(1, Math.max(0, u)); return u * u * (3 - 2 * u); };
const EPS = 1e-5;
const twistY = q => { if (!q) return 0; const [x, y, z, w] = q; const n2 = x * x + y * y + z * z + w * w || 1; const t = Math.asin(Math.max(-1, Math.min(1, 2 * (x * z + y * w) / n2))); return t > EPS ? t - EPS : t < -EPS ? t + EPS : 0; };
const swingDeg = q => { if (!q) return 0; const [x, y, z, w] = q; const n2 = x * x + y * y + z * z + w * w || 1; const ry = 1 - 2 * (x * x + z * z) / n2; return Math.acos(Math.max(-1, Math.min(1, ry))) * 180 / Math.PI; };
export function limbTwistAngle(cfg, pair, qDst, qSrc) { // qDst = 小腿局部四元数，qSrc = 足局部四元数（[x,y,z,w]）→ φ（弧度，绕 pair.axis）
  const th = twistY(qSrc); if (th === 0) return 0; const D = Math.PI / 180;
  let g = 1 - ss((swingDeg(qDst) - cfg.gateKnee[0]) / (cfg.gateKnee[1] - cfg.gateKnee[0]));
  if (cfg.gateAnkle && cfg.gateAnkle[1] > 0) g *= 1 - ss((swingDeg(qSrc) - cfg.gateAnkle[0]) / (cfg.gateAnkle[1] - cfg.gateAnkle[0]));
  if (g === 0) return 0; const t = twistY(qDst); const R = Math.max(Math.abs(t), cfg.rho * D);
  return g * Math.min(Math.max(cfg.share * th, -R - t), R - t); }
