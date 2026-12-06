/* jointtwist-spine.js（2026-12-06 spine-twist 候选）：躯干轴向扭转沿脊柱链分摊——页面 jointfix.js 与 CPU lib/rig.mjs 共用同一函数。
 *  扭转量：各脊柱骨（腰椎 spineLower / 胸椎下段 spineUpper / 胸廓 torso）局部四元数按界面滑块同一分解（three Euler 'XYZ'）的 Y 分量
 *    t = asin(clamp(2(xz + yw)/|q|²))：对四元数处处连续（±q 同值）；只动屈伸/侧屈（滑块「扭转」= 0）时恒为 0。
 *  三条权重带（相对骨盆的累计扭转差）：腰带（骨盆|腰椎，约 5 cm，裤腰/衬衫下摆）= C_L；腰椎|胸椎下段 = C_U − C_L；胸椎下段|胸廓 = T − C_U。
 *    C_L = t_L，C_U = t_L + t_U，T = t_L + t_U + t_T。底版每根骨的扭转全压在自己那条带里（「转下身」转骨盆 = 全压在最窄的腰带）。
 *  做法：蒙皮里把腰椎、胸椎下段换成同名代理骨（挂真骨下、位置 0、局部 = R(axis, φ)；q·R(Y, φ) = 摆动·扭转(τ+φ)，只改扭转），
 *    让这两处的累计扭转 S_L、S_U 从 C_L、C_U 朝目标 share·T 挪：φ_L = S_L − C_L，φ_U = S_U − C_U。胸廓（肩胛/手臂/颈挂在上面）与骨盆不动 → 两端严格不变。
 *    share = 生理分配累计比例（腰 8 : 下胸 15 : 胸廓 25 → 8/48、23/48）：按生理比例转的姿势 φ = 0；集中在一根骨上的扭转摊到整条链。
 *  约束（全部是 clamp/max 的连续组合）：
 *    ① cap：只把扭转往上挪——|累计| 朝目标减小、不越过 0：Δ ∈ [min(0, −C), max(0, −C)]；
 *    ② 接收上限：每条带新扭转差 ≤ max(该带原扭转差, ρ)，ρ = [ρ1 腰椎|胸椎下段, ρ2 胸椎下段|胸廓]（°）：上面的带只收到它自己生理范围的量，已经扭够的带不再加（大 T 时截面不再变差）；
 *    ③ 腰带不增：S_L 夹在 [min(0, C_L), max(0, C_L)]；
 *    ④ 摆角门 g = 1 − smoothstep(g0, g1, Σ 三骨摆角°)：屈伸/侧屈大时整体连续退到底版（弯着的带再挪扭转会压扁凹侧——sns111 实测）。
 *  不看姿势名、不查表、无开关；全部 t = 0 或 g = 0 时 φ = 0，代理骨 = 单位，蒙皮逐位同底版。
 *  cfg = model extras.jointFix.spineTwist：{ bones:['spineLower','spineUpper','torso'], axis:[0,1,0], share:[s_L, s_U], rho:[ρ1, ρ2], gate:[g0, g1] } */
const EPS = 1e-5; // 软死区（弧度，≈0.0006°）：t' = sign(t)·max(0, |t| − EPS)，连续；吃掉四元数 6 位小数取整带来的 ~1e-7 伪扭转，滑块「扭转」= 0 的姿势逐位不变
export const twistY = q => { if (!q) return 0; const [x, y, z, w] = q; const n2 = x * x + y * y + z * z + w * w || 1; const t = Math.asin(Math.max(-1, Math.min(1, 2 * (x * z + y * w) / n2))); return t > EPS ? t - EPS : t < -EPS ? t + EPS : 0; };
const swingDeg = q => { if (!q) return 0; const [x, y, z, w] = q; const n2 = x * x + y * y + z * z + w * w || 1; const ry = 1 - 2 * (x * x + z * z) / n2; return Math.acos(Math.max(-1, Math.min(1, ry))) * 180 / Math.PI; }; // 骨 Y 轴经 q 后与 Y 的夹角（不含扭转）
const ss = u => { u = Math.min(1, Math.max(0, u)); return u * u * (3 - 2 * u); };
const cl = (v, a, b) => Math.min(Math.max(v, a), b);
export function spineTwistAngles(cfg, Q) { // Q: { 骨名: [x,y,z,w] }（局部）→ [φ_L, φ_U]（弧度，绕 cfg.axis）
  const [bL, bU, bT] = cfg.bones; const tL = twistY(Q[bL]), tU = twistY(Q[bU]), tT = twistY(Q[bT]); if (tL === 0 && tU === 0 && tT === 0) return [0, 0];
  const T = tL + tU + tT, CL = tL, CU = tL + tU; const D = Math.PI / 180;
  let g = 1; if (cfg.gate) { const s = swingDeg(Q[bL]) + swingDeg(Q[bU]) + swingDeg(Q[bT]); g = 1 - ss((s - cfg.gate[0]) / (cfg.gate[1] - cfg.gate[0])); } if (g === 0) return [0, 0];
  const capMove = (c, s) => c + cl(g * (s * T - c), Math.min(0, -c), Math.max(0, -c));                    // ①
  let SU = capMove(CU, cfg.share[1]), SL = capMove(CL, cfg.share[0]);
  if (cfg.rho) { const M2 = Math.max(Math.abs(tT), cfg.rho[1] * D); SU = cl(SU, T - M2, T + M2);           // ② 胸椎下段|胸廓 带
    const M1 = Math.max(Math.abs(tU), cfg.rho[0] * D); SL = cl(SL, SU - M1, SU + M1); }                    // ② 腰椎|胸椎下段 带
  SL = cl(SL, Math.min(0, CL), Math.max(0, CL));                                                          // ③
  return [SL - CL, SU - CU]; }
